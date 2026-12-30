// Natural-language helpers shared by the worker and the browser.
// The fallback parser is deterministic and works without Gemini. Gemini, when
// configured, only extracts the same structured fields; every journey number
// still comes from the route engine.
import { PROFILES, STOPS, stopById } from '../data'
import type { Priority, ProfileId } from '../data'
import { fmtMin, toMin } from '../lib/engine'
import type { Lang, TimeMode } from '../lib/engine'

export type ApiLang = Lang | 'kn'

/** Detect English, Hindi, Marathi, or Kannada from user input text. */
export function detectLanguage(text: string): ApiLang {
  if (/[\u0C80-\u0CFF]/.test(text)) return 'kn'
  if (/[\u0900-\u097F]/.test(text)) {
    if (/आहे|नाही|माझ्या|जाणे|पोहोच|कमी|स्वस्त|भाडे|वेळ|वाजता|पासून|पर्यंत/.test(text)) return 'mr'
    return 'hi'
  }
  if (/\b(mujhe|jaana|jana|chahiye|sasta|rupaye|kam|baje|se|tak|kaise|kitna)\b/i.test(text)) return 'hi'
  if (/\b(mala|jayche|pahije|swasta|rupaye|kami|vajta|pasun|paryant)\b/i.test(text)) return 'mr'
  return 'en'
}

export type ParsedRequest = {
  fromId?: string
  toId?: string
  time?: string
  timeMode?: TimeMode
  profile?: ProfileId
  priority?: Priority
  budget?: number | null
  maxWalk?: number
}

export type ParseResult = { parsed: ParsedRequest; missing: ('from' | 'to')[] }

const PROFILE_IDS: ProfileId[] = PROFILES.map((p) => p.id)
const PRIORITIES: Priority[] = ['balanced', 'cheapest', 'fastest', 'less_walking', 'fewest_transfers']

export function normalizeTime(h: number, m: number, suffix: string | undefined): string | undefined {
  if (!Number.isFinite(h) || h < 0 || h > 23 || m < 0 || m > 59) return undefined
  const sfx = (suffix ?? '').toLowerCase()
  let hour = h
  if (/^(pm|p\.m\.)$/.test(sfx) && hour < 12) hour += 12
  else if (/^(am|a\.m\.)$/.test(sfx) && hour === 12) hour = 0
  else if (/बजे|वाजता/.test(sfx)) {
    if (hour <= 5) hour += 12
  }
  if (hour < 0 || hour > 23) return undefined
  return fmtMin(hour * 60 + m)
}

/** Find stop ids mentioned in free text, in the order they appear. */
export function matchPlaces(text: string): string[] {
  const lower = text.toLowerCase()
  const found: { id: string; at: number }[] = []
  for (const stop of STOPS) {
    const needles = [stop.name, stop.id.replace(/_/g, ' '), ...stop.aliases, stop.nameHi]
      .map((n) => n.toLowerCase())
      .filter((n) => n.length >= 3)
    let at = -1
    for (const n of needles) {
      const i = lower.indexOf(n)
      if (i >= 0 && (at === -1 || i < at)) at = i
    }
    if (at >= 0) found.push({ id: stop.id, at })
  }
  found.sort((a, b) => a.at - b.at)
  return found.map((f) => f.id)
}

export function parseNaturalRequest(text: string): ParseResult {
  const lower = text.toLowerCase()
  const parsed: ParsedRequest = {}

  const places = matchPlaces(text)
  if (places.length >= 2) {
    parsed.fromId = places[0]
    parsed.toId = places[1]
  } else if (places.length === 1) {
    const first = places[0]
    const before = lower.slice(0, Math.max(0, lower.indexOf(first) - 1))
    void before
    const hasFromWord = /(?:^|\s)(from|se)(?:\s|$)|से\s|पासून/.test(lower)
    const hasToWord = /(?:^|\s)(to|tak|reach|arrive|going|go)(?:\s|$)|तक|पर्यंत|जाना|जाणे|पहुंच|पोहोच/.test(lower)
    if (hasFromWord && !hasToWord) parsed.fromId = first
    else parsed.toId = first
  }

  // Profile (EN / HI / MR / KN)
  if (/wheel\s?chair|wheelchair|divyang|disabled|व्हीलचेयर|चाक|दिव्यांग|अपंग|ವೀಲ್\s?ಚೇರ್|ದಿವ್ಯಾಂಗ/i.test(lower)) parsed.profile = 'wheelchair'
  else if (/elder|elderly|old age|senior|grand|वृद्ध|ज्येष्ठ|वयोवृद्ध|आजोबा|आजी|ಹಿರಿಯ|ವೃದ್ಧ/i.test(lower)) parsed.profile = 'elderly'
  else if (/student|college|scholar|exam|विद्यार्थी|स्टुडंट|परीक्षा|विद्यार्थ्य|ವಿದ್ಯಾರ್ಥಿ|ಕಾಲೇಜು/i.test(lower)) parsed.profile = 'student'
  else if (/new (to|in)|newcomer|first time|tourist|unfamiliar|नवीन|पर्यटक|पहिल्यांदा|ಹೊಸ|ಪ್ರವಾಸಿ/i.test(lower)) parsed.profile = 'newcomer'

  // Priority (EN / HI / MR / KN)
  if (/cheap|low cost|lowest fare|सस्त|कम पैसे|कमी खर्च|स्वस्त|ಅಗ್ಗ|ಕಡಿಮೆ ವೆಚ್ಚ/i.test(lower)) parsed.priority = 'cheapest'
  else if (/fast|quick|जल्द|जलद|लवकर|ವೇಗ|ಬೇಗ/i.test(lower)) parsed.priority = 'fastest'
  else if (/less walk|less walking|kam walk|कम चल|कमी चाल|कम पैदल|ಕಡಿಮೆ ನಡಿಗೆ/i.test(lower)) parsed.priority = 'less_walking'
  else if (/fewer transfer|less transfer|कम बदल|कमी बदल|ಕಡಿಮೆ ಬದಲಾವಣೆ/i.test(lower)) parsed.priority = 'fewest_transfers'

  // Budget in rupees
  const budgetPatterns = [
    /(?:₹|rs\.?|inr|rupees?)\s*(\d{2,4})/i,
    /(\d{2,4})\s*(?:rupaye|rupees?|rs\.?|₹)/i,
    /(?:budget|बजट|बजेट)[^\d]{0,14}(\d{2,4})/i,
    /(\d{2,4})[^\d]{0,14}(?:budget|बजट|बजेट)/i,
  ]
  let budgetNumber: number | undefined
  for (const re of budgetPatterns) {
    const m = lower.match(re)
    if (m) {
      budgetNumber = Number(m[1])
      if (budgetNumber >= 5 && budgetNumber <= 2000) parsed.budget = budgetNumber
      break
    }
  }

  // Maximum walking distance in metres
  const walkPatterns = [
    /(?:walk|walking|चल|पैदल|चाल)[^\d]{0,18}(\d{2,4})\s*(?:m|metres?|meters?|मीटर|मी)?/i,
    /(\d{2,4})\s*(?:m\b|metres?|meters?|मीटर|मी\b)/i,
  ]
  for (const re of walkPatterns) {
    const m = lower.match(re)
    if (!m) continue
    const n = Number(m[1])
    if (n === budgetNumber) continue
    if (n >= 20 && n <= 3000) {
      parsed.maxWalk = n
      break
    }
  }

  // Time
  const tm = lower.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.|बजे|वाजता)/i) ?? lower.match(/\b(\d{1,2}):(\d{2})\b/)
  if (tm) {
    const h = Number(tm[1])
    const m = tm[2] ? Number(tm[2]) : 0
    const suffix = tm[3]
    const time = normalizeTime(h, m, suffix)
    if (time) parsed.time = time
  }
  if (/(arrive|reach|before|by)\b|पहुंच|पोहोच|पहुँच|पर्यंत|समय पर/i.test(lower)) parsed.timeMode = 'arrive'
  else if (parsed.time) parsed.timeMode = 'leave'

  const missing: ('from' | 'to')[] = []
  if (!parsed.fromId) missing.push('from')
  if (!parsed.toId) missing.push('to')
  return { parsed, missing }
}

/** Validate and clean a parsed object from Gemini. Unknown places are dropped. */
export function validateParsed(raw: unknown): ParsedRequest {
  const out: ParsedRequest = {}
  if (!raw || typeof raw !== 'object') return out
  const r = raw as Record<string, unknown>
  const place = (v: unknown): string | undefined => {
    if (typeof v !== 'string' || !v.trim()) return undefined
    const trimmed = v.trim()
    if (stopById.has(trimmed)) return trimmed
    const hit = matchPlaces(trimmed)[0]
    return hit
  }
  out.fromId = place(r.from ?? r.fromId)
  out.toId = place(r.to ?? r.toId)
  if (typeof r.time === 'string' && /^\d{1,2}:\d{2}$/.test(r.time.trim())) {
    const t = toMin(r.time.trim())
    if (r.time.trim().includes(':') && t >= 0) out.time = fmtMin(t)
  }
  if (r.timeMode === 'arrive' || r.timeMode === 'leave') out.timeMode = r.timeMode
  if (typeof r.profile === 'string' && (PROFILE_IDS as string[]).includes(r.profile)) out.profile = r.profile as ProfileId
  if (typeof r.priority === 'string' && (PRIORITIES as string[]).includes(r.priority)) out.priority = r.priority as Priority
  const budget = Number(r.budget)
  if (Number.isFinite(budget) && budget >= 5 && budget <= 2000) out.budget = budget
  const maxWalk = Number(r.max_walk ?? r.maxWalk)
  if (Number.isFinite(maxWalk) && maxWalk >= 20 && maxWalk <= 3000) out.maxWalk = Math.round(maxWalk)
  if (!out.fromId) delete out.fromId
  if (!out.toId) delete out.toId
  return out
}

export type ExplainData = {
  profile: ProfileId
  fromName: string
  toName: string
  best: { minutes: number; fare: number; walking: number; transfers: number; depart: string; arrive: string; wheelchair: string; demo: boolean }
  next?: { minutes: number; fare: number; walking: number; transfers: number }
  budget?: number | null
  maxWalk: number
  closest?: { minutes: number; fare: number; walking: number }
  failureReasons?: { budget: boolean; walking: boolean }
}

/** Deterministic explanation built only from numbers the route engine returned. */
export function templateExplain(lang: Lang, d: ExplainData): string {
  const b = d.best
  if (d.closest) {
    const reasons: string[] = []
    if (d.failureReasons?.budget) reasons.push(lang === 'en' ? 'budget' : lang === 'hi' ? 'बजट' : 'बजेट')
    if (d.failureReasons?.walking) reasons.push(lang === 'en' ? 'walking limit' : lang === 'hi' ? 'चलने की सीमा' : 'चालण्याची मर्यादा')
    if (lang === 'en') {
      return `No journey fits your ${reasons.join(' and ') || 'limits'} at this time. The closest option takes ${d.closest.minutes} minutes and costs ₹${d.closest.fare}, with ${d.closest.walking} m of walking.`
    }
    if (lang === 'hi') {
      return `इस समय आपकी ${reasons.join(' और ') || 'सीमाओं'} में कोई यात्रा नहीं मिली। सबसे नज़दीकी विकल्प ${d.closest.minutes} मिनट लेता है, किराया ₹${d.closest.fare} है और ${d.closest.walking} मीटर चलना है।`
    }
    return `या वेळी तुमच्या ${reasons.join(' आणि ') || 'मर्यादां'}मध्ये कोणताही प्रवास नाही. जवळचा पर्याय ${d.closest.minutes} मिनिटे घेतो, भाडे ₹${d.closest.fare} आहे आणि ${d.closest.walking} मीटर चालावे लागते.`
  }

  const factsEn = `The journey takes about ${b.minutes} minutes, costs ₹${b.fare}, needs ${b.walking} m of walking and ${b.transfers} transfer${b.transfers === 1 ? '' : 's'}.`
  const factsHi = `यात्रा लगभग ${b.minutes} मिनट लेती है, किराया ₹${b.fare} है, ${b.walking} मीटर चलना है और ${b.transfers} बदलाव ${b.transfers === 1 ? 'है' : 'हैं'}।`
  const factsMr = `प्रवास सुमारे ${b.minutes} मिनिटे घेतो, भाडे ₹${b.fare} आहे, ${b.walking} मीटर चालावे लागते आणि ${b.transfers} बदल ${b.transfers === 1 ? 'आहे' : 'आहेत'}.`

  if (lang === 'en') {
    let why = ''
    if (d.next) {
      const parts: string[] = []
      if (d.next.fare > b.fare) parts.push(`₹${d.next.fare - b.fare} cheaper than the next option`)
      if (d.next.minutes > b.minutes) parts.push(`${d.next.minutes - b.minutes} minutes faster`)
      if (d.next.walking > b.walking) parts.push(`${d.next.walking - b.walking} m less walking`)
      if (d.next.transfers > b.transfers) parts.push(`${d.next.transfers - b.transfers} fewer transfer${d.next.transfers - b.transfers === 1 ? '' : 's'}`)
      why = parts.length ? ` It is ${parts.join(', ')}.` : ' It is the best match for your preferences.'
    }
    const budgetNote = d.budget ? ` It fits your ₹${d.budget} budget.` : ''
    const walkNote = ` It fits your ${d.maxWalk} m walking limit.`
    const accessNote = b.wheelchair === 'yes' ? ' Wheelchair access is confirmed in the demo data.' : b.wheelchair === 'no' ? ' This option includes a stop or bus that is not wheelchair accessible.' : ' Wheelchair access is not confirmed for part of this journey. Please check before you travel.'
    const demoNote = b.demo ? ' This uses demo data, so confirm timings locally.' : ''
    return `${factsEn}${why}${budgetNote}${walkNote}${accessNote}${demoNote}`
  }
  if (lang === 'hi') {
    let why = ''
    if (d.next) {
      const parts: string[] = []
      if (d.next.fare > b.fare) parts.push(`अगले विकल्प से ₹${d.next.fare - b.fare} सस्ती`)
      if (d.next.minutes > b.minutes) parts.push(`${d.next.minutes - b.minutes} मिनट तेज़`)
      if (d.next.walking > b.walking) parts.push(`${d.next.walking - b.walking} मीटर कम चलना`)
      if (d.next.transfers > b.transfers) parts.push(`${d.next.transfers - b.transfers} कम बदलाव`)
      why = parts.length ? ` यह ${parts.join(', ')} है।` : ' यह आपकी पसंद के लिए सबसे अच्छा है।'
    }
    const budgetNote = d.budget ? ` यह आपके ₹${d.budget} बजट में है।` : ''
    const walkNote = ` यह आपकी ${d.maxWalk} मीटर चलने की सीमा में है।`
    const accessNote = b.wheelchair === 'yes' ? ' डेमो डेटा में व्हीलचेयर पहुँच की पुष्टि है।' : b.wheelchair === 'no' ? ' इस विकल्प में एक स्टॉप या बस व्हीलचेयर के लिए सुलभ नहीं है।' : ' इस यात्रा के कुछ हिस्से में व्हीलचेयर पहुँच की पुष्टि नहीं है। यात्रा से पहले जाँच करें।'
    const demoNote = b.demo ? ' यह डेमो डेटा है, समय स्थानीय रूप से जाँचें।' : ''
    return `${factsHi}${why}${budgetNote}${walkNote}${accessNote}${demoNote}`
  }
  let why = ''
  if (d.next) {
    const parts: string[] = []
    if (d.next.fare > b.fare) parts.push(`पुढील पर्यायापेक्षा ₹${d.next.fare - b.fare} स्वस्त`)
    if (d.next.minutes > b.minutes) parts.push(`${d.next.minutes - b.minutes} मिनिटे जलद`)
    if (d.next.walking > b.walking) parts.push(`${d.next.walking - b.walking} मीटर कमी चाल`)
    if (d.next.transfers > b.transfers) parts.push(`${d.next.transfers - b.transfers} कमी बदल`)
    why = parts.length ? ` हा प्रवास ${parts.join(', ')} आहे.` : ' तुमच्या पसंतीसाठी हा सर्वोत्तम आहे.'
  }
  const budgetNote = d.budget ? ` हा तुमच्या ₹${d.budget} बजेटमध्ये आहे.` : ''
  const walkNote = ` हा तुमच्या ${d.maxWalk} मीटर चालण्याच्या मर्यादेत आहे.`
  const accessNote = b.wheelchair === 'yes' ? ' डेमो डेटामध्ये व्हीलचेअर प्रवेशाची खात्री आहे.' : b.wheelchair === 'no' ? ' या पर्यायात एक थांबा किंवा बस व्हीलचेअरसाठी सुलभ नाही.' : ' या प्रवासाच्या काही भागात व्हीलचेअर प्रवेशाची खात्री नाही. प्रवासापूर्वी तपासा.'
  const demoNote = b.demo ? ' हा डेमो डेटा आहे, वेळा स्थानिक पातळीवर तपासा.' : ''
  return `${factsMr}${why}${budgetNote}${walkNote}${accessNote}${demoNote}`
}

/** Kannada deterministic explanation built only from route engine numbers. */
export function templateExplainKn(d: ExplainData): string {
  const b = d.best
  if (d.closest) {
    const reasons: string[] = []
    if (d.failureReasons?.budget) reasons.push('ಬಜೆಟ್')
    if (d.failureReasons?.walking) reasons.push('ನಡಿಗೆಯ ಮಿತಿ')
    return `ಈ ಸಮಯದಲ್ಲಿ ನಿಮ್ಮ ${reasons.join(' ಮತ್ತು ') || 'ಮಿತಿಗಳ'} ಒಳಗೆ ಯಾವುದೇ ಪ್ರಯಾಣ ಲಭ್ಯವಿಲ್ಲ. ಹತ್ತಿರದ ಆಯ್ಕೆ ${d.closest.minutes} ನಿಮಿಷ ತೆಗೆದುಕೊಳ್ಳುತ್ತದೆ, ದರ ₹${d.closest.fare} ಮತ್ತು ${d.closest.walking} ಮೀಟರ್ ನಡಿಗೆ ಇದೆ.`
  }
  const facts = `ಈ ಪ್ರಯಾಣಕ್ಕೆ ಸುಮಾರು ${b.minutes} ನಿಮಿಷ ಬೇಕಾಗುತ್ತದೆ, ದರ ₹${b.fare}, ${b.walking} ಮೀಟರ್ ನಡಿಗೆ ಮತ್ತು ${b.transfers} ಬದಲಾವಣೆ${b.transfers === 1 ? '' : 'ಗಳು'} ಇವೆ.`
  const access =
    b.wheelchair === 'yes'
      ? ' ಡೆಮೊ ಡೇಟಾದಲ್ಲಿ ವೀಲ್‌ಚೇರ್ ಪ್ರವೇಶ ದೃಢೀಕರಿಸಲಾಗಿದೆ.'
      : b.wheelchair === 'no'
        ? ' ಈ ಆಯ್ಕೆಯಲ್ಲಿ ಒಂದು ನಿಲ್ದಾಣ ಅಥವಾ ಬಸ್ ವೀಲ್‌ಚೇರ್‌ಗೆ ಸೂಕ್ತವಲ್ಲ.'
        : ' ಈ ಪ್ರಯಾಣದ ಭಾಗಕ್ಕೆ ವೀಲ್‌ಚೇರ್ ಪ್ರವೇಶ ದೃಢೀಕರಿಸಲಾಗಿಲ್ಲ. ದಯವಿಟ್ಟು ಮುಂಚಿತವಾಗಿ ಪರಿಶೀಲಿಸಿ.'
  const demo = b.demo ? ' ಇದು ಡೆಮೊ ಡೇಟಾ ಆಗಿರುವುದರಿಂದ ಸಮಯವನ್ನು ಸ್ಥಳೀಯವಾಗಿ ಖಚಿತಪಡಿಸಿಕೊಳ್ಳಿ.' : ''
  return `${facts}${access}${demo}`
}

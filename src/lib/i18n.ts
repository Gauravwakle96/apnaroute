// Tiny translation table for the ApnaRoute interface. English, Hindi and
// Marathi. Stop names are translated in the stop data.
import type { Lang } from './engine'

export const LANGS: { id: Lang; label: string }[] = [
  { id: 'en', label: 'English' },
  { id: 'hi', label: 'हिंदी' },
  { id: 'mr', label: 'मराठी' },
]

type Row = [en: string, hi: string, mr: string]

const STR: Record<string, Row> = {
  'nav.plan': ['Plan journey', 'यात्रा योजना', 'प्रवास नियोजन'],
  'nav.saved': ['Saved', 'सहेजी गई', 'जतन केलेले'],
  'nav.feedback': ['Report an issue', 'समस्या बताएं', 'अडचण नोंदवा'],
  'nav.admin': ['Admin', 'प्रशासन', 'प्रशासन'],
  'nav.data': ['Data & method', 'डेटा और तरीका', 'डेटा व पद्धत'],
  'nav.access': ['Accessibility', 'सुगमता', 'सुलभता'],

  'common.demoBanner': [
    'Demo data: stops, routes, fares, timings and accessibility are samples for this prototype. They are not verified.',
    'डेमो डेटा: स्टॉप, रूट, किराया, समय और सुगमता इस प्रोटोटाइप के नमूने हैं। ये सत्यापित नहीं हैं।',
    'डेमो डेटा: थांबे, मार्ग, भाडे, वेळा आणि सुलभता हे या प्रोटोटाइपसाठीचे नमुने आहेत. ते सत्यापित नाहीत.',
  ],
  'common.language': ['Language', 'भाषा', 'भाषा'],
  'common.largeText': ['Large text', 'बड़ा टेक्स्ट', 'मोठा मजकूर'],
  'common.highContrast': ['High contrast', 'हाई कॉन्ट्रास्ट', 'हाय कॉन्ट्रास्ट'],
  'common.close': ['Close', 'बंद करें', 'बंद करा'],
  'common.cancel': ['Cancel', 'रद्द करें', 'रद्द करा'],
  'common.viewData': ['See data & method', 'डेटा और तरीका देखें', 'डेटा व पद्धत पहा'],

  'hero.badge': ['Inclusive urban mobility · Chhatrapati Sambhajinagar', 'समावेशी शहरी गतिशीलता · छत्रपति संभाजीनगर', 'समावेशक शहरी वाहतूक · छत्रपती संभाजीनगर'],
  'hero.title': ['The best route depends on who is travelling.', 'सबसे अच्छा रूट इस पर निर्भर है कि कौन यात्रा कर रहा है।', 'सर्वोत्तम मार्ग कोण प्रवास करत आहे यावर अवलंबून असतो.'],
  'hero.lead': [
    'ApnaRoute compares buses, autos and walking for your time, budget, walking distance and accessibility needs — and explains why it recommends a journey.',
    'अपना रूट आपके समय, बजट, चलने की दूरी और सुगमता की ज़रूरतों के अनुसार बस, ऑटो और पैदल विकल्पों की तुलना करता है — और बताता है कि कौन सी यात्रा क्यों सुझाई गई।',
    'अपना रूट तुमच्या वेळ, बजेट, चालण्याचे अंतर आणि सुलभतेनुसार बस, ऑटो आणि पायी पर्यायांची तुलना करते — आणि प्रवास का सुचवला हे सांगते.',
  ],

  'form.title': ['Plan your journey', 'अपनी यात्रा योजना बनाएं', 'तुमचा प्रवास नियोजित करा'],
  'form.from': ['From', 'कहाँ से', 'कुठून'],
  'form.to': ['To', 'कहाँ तक', 'कुठे'],
  'form.swap': ['Swap start and destination', 'शुरू और गंतव्य बदलें', 'सुरुवात आणि गंतव्य बदला'],
  'form.timeMode': ['Time type', 'समय प्रकार', 'वेळेचा प्रकार'],
  'form.leave': ['Leave at', 'प्रस्थान समय', 'निघण्याची वेळ'],
  'form.arrive': ['Arrive by', 'पहुँचने का समय', 'पोहोचण्याची वेळ'],
  'form.date': ['Demo service day: weekday schedule', 'डेमो सेवा दिवस: कार्यदिवस समय-सारणी', 'डेमो सेवा दिवस: कामकाजाच्या दिवशीची वेळापत्रक'],
  'form.profile': ['Who is travelling?', 'यात्री कौन है?', 'प्रवासी कोण आहे?'],
  'form.budget': ['Budget (₹, optional)', 'बजट (₹, वैकल्पिक)', 'बजेट (₹, ऐच्छिक)'],
  'form.budgetHint': ['Leave empty for no limit', 'सीमा नहीं चाहिए तो खाली छोड़ें', 'मर्यादा नको असल्यास रिकामे ठेवा'],
  'form.maxWalk': ['Maximum walking (metres)', 'अधिकतम चलना (मीटर)', 'जास्तीत जास्त चालणे (मीटर)'],
  'form.priority': ['Prefer', 'प्राथमिकता', 'पसंती'],
  'form.find': ['Find journeys', 'यात्राएं खोजें', 'प्रवास शोधा'],
  'form.noSame': ['Choose two different places.', 'दो अलग जगह चुनें।', 'दोन वेगळी ठिकाणे निवडा.'],

  'profile.student': ['Student', 'विद्यार्थी', 'विद्यार्थी'],
  'profile.elderly': ['Elderly citizen', 'वरिष्ठ नागरिक', 'ज्येष्ठ नागरिक'],
  'profile.wheelchair': ['Wheelchair user', 'व्हीलचेयर उपयोगकर्ता', 'व्हीलचेअर वापरकर्ता'],
  'profile.newcomer': ['New to the city', 'शहर में नए', 'शहरात नवीन'],
  'profile.general': ['Everyday commuter', 'रोज का यात्री', 'दैनंदिन प्रवासी'],
  'profile.student.hint': ['Lower fare first, then time', 'पहले कम किराया, फिर समय', 'आधी कमी भाडे, मग वेळ'],
  'profile.elderly.hint': ['Less walking, fewer transfers, then time', 'कम चलना, कम बदलाव, फिर समय', 'कमी चाल, कमी बदल, मग वेळ'],
  'profile.wheelchair.hint': ['Verified access first, then transfers and walking', 'पहले सत्यापित सुगमता, फिर बदलाव और चलना', 'आधी सत्यापित सुलभता, मग बदल व चाल'],
  'profile.newcomer.hint': ['Fewest legs, landmarks, then time', 'सबसे कम चरण, लैंडमार्क, फिर समय', 'सर्वात कमी टप्पे, खूणा, मग वेळ'],
  'profile.general.hint': ['Fastest, then fewer transfers', 'सबसे तेज़, फिर कम बदलाव', 'सर्वात जलद, मग कमी बदल'],

  'priority.balanced': ['Profile default', 'प्रोफ़ाइल अनुसार', 'प्रोफाइलनुसार'],
  'priority.cheapest': ['Cheapest', 'सबसे सस्ता', 'सर्वात स्वस्त'],
  'priority.fastest': ['Fastest', 'सबसे तेज़', 'सर्वात जलद'],
  'priority.less_walking': ['Less walking', 'कम चलना', 'कमी चालणे'],
  'priority.fewest_transfers': ['Fewer transfers', 'कम बदलाव', 'कमी बदल'],

  'assistant.title': ['Ask in your own words', 'अपने शब्दों में पूछें', 'तुमच्या शब्दांत विचारा'],
  'assistant.placeholder': [
    'Example: I am a student. I need to reach Railway Station before 9 AM. My budget is ₹20 and I can walk at most 300 metres.',
    'उदाहरण: मैं विद्यार्थी हूँ। मुझे 9 बजे तक रेलवे स्टेशन पहुँचना है। बजट ₹20 है और मैं 300 मीटर तक चल सकता हूँ।',
    'उदाहरण: मी विद्यार्थी आहे. मला 9 वाजता रेल्वे स्टेशनला पोहोचायचे आहे. बजेट ₹20 आहे आणि मी 300 मीटर चालू शकतो.',
  ],
  'assistant.button': ['Understand & find', 'समझें और खोजें', 'समजून शोधा'],
  'assistant.thinking': ['Understanding your request…', 'आपका अनुरोध समझ रहे हैं…', 'तुमची विनंती समजत आहे…'],
  'assistant.source.gemini': ['Understood by Gemini', 'Gemini ने समझा', 'Gemini ने समजले'],
  'assistant.source.fallback': ['Understood by the built-in parser (Gemini not used)', 'बिल्ट-इन पार्सर ने समझा (Gemini उपलब्ध नहीं)', 'बिल्ट-इन पार्सरने समजले (Gemini वापरले नाही)'],
  'assistant.askFrom': ['Which place should the journey start from?', 'यात्रा कहाँ से शुरू होगी?', 'प्रवास कुठून सुरू होईल?'],
  'assistant.askTo': ['Where do you want to go?', 'आपको कहाँ जाना है?', 'तुम्हाला कुठे जायचे आहे?'],
  'assistant.failed': ['Could not understand that request. Please use the form below.', 'अनुरोध समझ नहीं आया। कृपया नीचे फ़ॉर्म भरें।', 'विनंती समजली नाही. कृपया खालील फॉर्म वापरा.'],
  'assistant.examples': ['Try an example', 'उदाहरण आज़माएं', 'उदाहरण वापरा'],
  'assistant.ex1': ['Student, to Railway Station by 9 AM, budget ₹20, walk up to 300 m', 'विद्यार्थी, 9 बजे तक रेलवे स्टेशन, बजट ₹20, 300 मीटर तक चलना', 'विद्यार्थी, 9 वाजता रेल्वे स्टेशन, बजेट ₹20, 300 मीटर चाल'],
  'assistant.ex2': ['Elderly, from CBS to MGM Hospital, less walking', 'वरिष्ठ नागरिक, सीबीएस से एमजीएम अस्पताल, कम चलना', 'ज्येष्ठ नागरिक, सीबीएस ते एमजीएम रुग्णालय, कमी चाल'],
  'assistant.ex3': ['Wheelchair user, from Railway Station to MIT College', 'व्हीलचेयर उपयोगकर्ता, रेलवे स्टेशन से एमआईटी कॉलेज', 'व्हीलचेअर वापरकर्ता, रेल्वे स्टेशन ते एमआयटी कॉलेज'],

  'results.title': ['Recommended journeys', 'सुझाई गई यात्राएं', 'सुचवलेले प्रवास'],
  'results.subtitle': ['Ranked for you', 'आपके लिए क्रमबद्ध', 'तुमच्यासाठी क्रमवार'],
  'results.none': ['No journeys found', 'कोई यात्रा नहीं मिली', 'कोणताही प्रवास सापडला नाही'],
  'results.best': ['Best match', 'सबसे उपयुक्त', 'सर्वोत्तम'],
  'results.why': ['Why this route?', 'यह रूट क्यों?', 'हा मार्ग का?'],
  'results.steps': ['Step by step', 'कदम दर कदम', 'टप्प्याटप्प्याने'],
  'results.map': ['Journey map (schematic)', 'यात्रा नक्शा (योजनाबद्ध)', 'प्रवास नकाशा (योजनाबद्ध)'],
  'results.failTitle': ['No option fits every limit', 'हर सीमा में कोई विकल्प नहीं', 'प्रत्येक मर्यादेत कोणताही पर्याय नाही'],
  'results.failBudget': ['{n} option(s) went over your budget', '{n} विकल्प आपके बजट से ज़्यादा थे', '{n} पर्याय तुमच्या बजेटपेक्षा जास्त होते'],
  'results.failWalk': ['{n} option(s) went over your walking limit', '{n} विकल्प आपकी चलने की सीमा से ज़्यादा थे', '{n} पर्याय तुमच्या चालण्याच्या मर्यादेपेक्षा जास्त होते'],
  'results.failService': ['{n} option(s) have no service at this time', '{n} विकल्प इस समय उपलब्ध नहीं हैं', '{n} पर्याय या वेळी उपलब्ध नाहीत'],
  'results.closest': ['Closest option (over a limit)', 'सबसे नज़दीकी विकल्प (सीमा से बाहर)', 'जवळचा पर्याय (मर्यादेबाहेर)'],
  'results.recommended': ['Recommended', 'सुझाया गया', 'सुचवलेला'],
  'results.option': ['Option', 'विकल्प', 'पर्याय'],
  'results.min': ['min', 'मिनट', 'मिनिटे'],
  'results.fare': ['Fare', 'किराया', 'भाडे'],
  'results.walk': ['Walking', 'चलना', 'चालणे'],
  'results.transfers': ['Transfers', 'बदलाव', 'बदल'],
  'results.wait': ['Wait', 'प्रतीक्षा', 'प्रतीक्षा'],
  'results.leaveAt': ['Leave about', 'प्रस्थान लगभग', 'निघा सुमारे'],
  'results.arriveAt': ['Arrive about', 'पहुँच लगभग', 'पोहोचा सुमारे'],
  'results.direct': ['Direct', 'सीधी', 'थेट'],
  'results.demo': ['Demo data', 'डेमो डेटा', 'डेमो डेटा'],
  'results.estimated': ['Estimates', 'अनुमान', 'अंदाज'],
  'results.accessYes': ['Access: confirmed (demo)', 'सुगमता: पुष्ट (डेमो)', 'सुलभता: खात्री (डेमो)'],
  'results.accessUnknown': ['Access: not confirmed', 'सुगमता: अपुष्ट', 'सुलभता: अखात्री'],
  'results.accessNo': ['Access: not accessible', 'सुगमता: सुलभ नहीं', 'सुलभता: सुलभ नाही'],
  'results.accessWarnUnknown': [
    'Wheelchair access is not confirmed for part of this journey. Please check with the bus operator or stop staff before you travel.',
    'इस यात्रा के कुछ हिस्से में व्हीलचेयर सुगमता की पुष्टि नहीं है। यात्रा से पहले बस ऑपरेटर या स्टॉप स्टाफ से जाँच करें।',
    'या प्रवासाच्या काही भागात व्हीलचेअर सुलभतेची खात्री नाही. प्रवासापूर्वी बस ऑपरेटर किंवा थांब्यावरील कर्मचाऱ्यांकडे तपासा.',
  ],
  'results.accessWarnNo': [
    'This journey uses a stop or bus that is marked not wheelchair accessible in the demo data.',
    'इस यात्रा में एक स्टॉप या बस है जो डेमो डेटा में व्हीलचेयर के लिए सुलभ नहीं है।',
    'या प्रवासात डेमो डेटामध्ये व्हीलचेअरसाठी सुलभ नसलेला थांबा किंवा बस आहे.',
  ],
  'results.autoNote': ['Auto fare and time are estimates.', 'ऑटो किराया और समय अनुमान हैं।', 'ऑटो भाडे व वेळ अंदाज आहेत.'],
  'results.save': ['Save journey', 'यात्रा सहेजें', 'प्रवास जतन करा'],
  'results.saved': ['Saved', 'सहेजा गया', 'जतन केले'],
  'results.share': ['Copy summary', 'सारांश कॉपी करें', 'सारांश कॉपी करा'],
  'results.copied': ['Journey summary copied', 'यात्रा सारांश कॉपी हुआ', 'प्रवास सारांश कॉपी झाला'],
  'results.explainBy': ['Explained by Gemini', 'Gemini द्वारा समझाया', 'Gemini ने स्पष्ट केले'],
  'results.explainTemplate': ['Explained from engine results', 'इंजन परिणामों से समझाया', 'इंजिन निकालांवरून स्पष्ट केले'],
  'results.edit': ['Change a requirement and find again', 'कोई शर्त बदलें और फिर खोजें', 'अट बदला आणि पुन्हा शोधा'],
  'results.showing': ['Showing {n} of {m} valid options', '{m} में से {n} विकल्प दिखाए गए', '{m} पैकी {n} पर्याय दाखवले'],

  'leg.walk': ['Walk {m} m to {stop}', '{stop} तक {m} मीटर पैदल चलें', '{stop} पर्यंत {m} मीटर चाला'],
  'leg.bus': ['Take {route} from {from} to {to} ({min} min, ₹{fare})', '{from} से {route} लें और {to} पर उतरें ({min} मिनट, ₹{fare})', '{from} वरून {route} घ्या आणि {to} येथे उतरा ({min} मिनिटे, ₹{fare})'],
  'leg.auto': ['Take an auto from {from} to {to} ({min} min, ₹{fare}; estimate)', '{from} से {to} तक ऑटो लें ({min} मिनट, ₹{fare}; अनुमान)', '{from} वरून {to} पर्यंत ऑटो घ्या ({min} मिनिटे, ₹{fare}; अंदाज)'],
  'leg.wait': ['Wait about {min} min for the bus', 'बस के लिए लगभग {min} मिनट रुकें', 'बससाठी सुमारे {min} मिनिटे थांबा'],
  'leg.startAt': ['Start at {time} from {stop}', '{time} बजे {stop} से शुरू करें', '{time} वाजता {stop} येथून सुरू करा'],
  'leg.arriveAt': ['Arrive at {time} at {stop}', '{time} बजे {stop} पहुँचें', '{time} वाजता {stop} येथे पोहोचा'],

  'why.cheaper': ['₹{n} cheaper than the next option', 'अगले विकल्प से ₹{n} सस्ता', 'पुढील पर्यायापेक्षा ₹{n} स्वस्त'],
  'why.faster': ['{n} min faster than the next option', 'अगले विकल्प से {n} मिनट तेज़', 'पुढील पर्यायापेक्षा {n} मिनिटे जलद'],
  'why.lessWalk': ['{n} m less walking than the next option', 'अगले विकल्प से {n} मीटर कम चलना', 'पुढील पर्यायापेक्षा {n} मीटर कमी चाल'],
  'why.fewerTransfers': ['{n} fewer transfer(s) than the next option', 'अगले विकल्प से {n} कम बदलाव', 'पुढील पर्यायापेक्षा {n} कमी बदल'],
  'why.only': ['Only option that fits your limits', 'आपकी सीमाओं में आने वाला एकमात्र विकल्प', 'तुमच्या मर्यादेत बसणारा एकमेव पर्याय'],
  'why.fits': ['Fits your budget and walking limit', 'आपके बजट और चलने की सीमा में है', 'तुमच्या बजेट व चालण्याच्या मर्यादेत आहे'],
  'why.bestFor': ['Best match for your preferences', 'आपकी पसंद के लिए सबसे उपयुक्त', 'तुमच्या पसंतीसाठी सर्वोत्तम'],
  'why.verified': ['Verified wheelchair access (demo data)', 'सत्यापित व्हीलचेयर सुगमता (डेमो डेटा)', 'सत्यापित व्हीलचेअर सुलभता (डेमो डेटा)'],

  'footer.about': [
    'An inclusive, AI-assisted journey planner for Chhatrapati Sambhajinagar. It compares time, cost, walking, transfers and accessibility, and it tells you how far to trust each piece of data.',
    'छत्रपति संभाजीनगर के लिए एक समावेशी, AI-सहायित यात्रा योजनाकार। यह समय, खर्च, चलने, बदलाव और सुगमता की तुलना करता है, और बताता है कि हर जानकारी पर कितना भरोसा करें।',
    'छत्रपती संभाजीनगरसाठी समावेशक, AI-सहाय्यित प्रवास नियोजक. हे वेळ, खर्च, चालणे, बदल आणि सुलभता यांची तुलना करते, आणि प्रत्येक माहितीवर किती विश्वास ठेवावा हे सांगते.',
  ],
  'footer.links': ['Explore', 'खोजें', 'पहा'],
  'footer.privacy': ['Feedback and saved journeys stay in this browser only.', 'फ़ीडबैक और सहेजी यात्राएं केवल इस ब्राउज़र में रहती हैं।', 'अभिप्राय आणि जतन केलेले प्रवास फक्त या ब्राउझरमध्ये राहतात.'],
  'footer.demoNote': ['Prototype for AI Build Day 2026. Demo data only.', 'AI Build Day 2026 के लिए प्रोटोटाइप। केवल डेमो डेटा।', 'AI Build Day 2026 साठी प्रोटोटाइप. फक्त डेमो डेटा.'],
}

export function t(lang: Lang, key: string, vars?: Record<string, string | number>): string {
  const row = STR[key]
  const idx = lang === 'en' ? 0 : lang === 'hi' ? 1 : 2
  let text = row ? row[idx] : key
  if (vars) for (const [k, v] of Object.entries(vars)) text = text.split(`{${k}}`).join(String(v))
  return text
}

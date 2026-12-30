// Automated verification suite for ApnaRoute data integrity, language detection,
// NL parsing (EN/HI/MR/KN), and backend API coverage.
// Run with: node scripts/test-backend.mjs
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

const root = process.cwd()
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8')

const results = []
function test(name, fn) {
  try {
    fn()
    results.push({ name, ok: true })
  } catch (err) {
    results.push({ name, ok: false, err: err?.message || String(err) })
  }
}

const stopsSrc = read('src/data/stops.ts')
const routesSrc = read('src/data/routes.ts')
const workerSrc = read('src/worker/index.ts')
const nlparseSrc = read('src/shared/nlparse.ts')

// Extract stop IDs from stops.ts helper calls: s('id', 'name', ...)
const stopIds = [...stopsSrc.matchAll(/\bs\(\s*'([^']+)'/g)].map((m) => m[1])
const stopIdSet = new Set(stopIds)

// Extract route blocks and stop references
const routeIds = [...routesSrc.matchAll(/id:\s*'(r\d+)'/g)].map((m) => m[1])
const routeStopRefs = [...routesSrc.matchAll(/stopId:\s*'([^']+)'/g)].map((m) => m[1])

test('stops: dataset non-empty and IDs unique', () => {
  assert.ok(stopIds.length >= 20, `Expected >=20 stops, got ${stopIds.length}`)
  assert.equal(stopIds.length, stopIdSet.size, 'Duplicate stop IDs found in src/data/stops.ts')
})

test('routes: dataset non-empty and IDs unique', () => {
  assert.ok(routeIds.length >= 5, `Expected >=5 routes, got ${routeIds.length}`)
  assert.equal(routeIds.length, new Set(routeIds).size, 'Duplicate route IDs found in src/data/routes.ts')
})

test('routes: all stopId references exist in stops.ts', () => {
  const missing = routeStopRefs.filter((id) => !stopIdSet.has(id))
  assert.deepEqual(missing, [], `Routes reference unknown stopIds: ${missing.join(', ')}`)
})

test('worker: exposes all required REST API endpoints', () => {
  const endpoints = [
    '/api/health',
    '/api/status',
    '/api/stops',
    '/api/routes',
    '/api/schedules',
    '/api/routes/plan',
    '/api/routes/compare',
    '/api/accessibility/check',
    '/api/journey/progress',
    '/api/journey/replan',
    '/api/ai/chat',
    '/api/parse',
    '/api/explain',
    '/api/feedback',
    '/api/admin/feedback',
    '/api/admin/feedback/:reference/verify',
    '/api/admin/audit',
    '/api/admin/data-quality',
    '/api/analytics/summary',
  ]
  for (const ep of endpoints) {
    assert.ok(workerSrc.includes(`'${ep}'`), `Missing worker endpoint: ${ep}`)
  }
})

test('worker: declares all 8 Gemini function-calling tools', () => {
  const tools = [
    'search_routes',
    'compare_routes',
    'calculate_fare',
    'get_schedules',
    'check_accessibility',
    'replan_journey',
    'get_journey_progress',
    'explain_journey',
  ]
  for (const t of tools) {
    assert.ok(workerSrc.includes(`name: '${t}'`), `Missing Gemini tool declaration: ${t}`)
  }
})

test('worker: implements rate limiting, retry, data trust, audit log, and admin auth', () => {
  assert.ok(workerSrc.includes('checkRateLimit'), 'Missing rate limiter')
  assert.ok(workerSrc.includes('fetchGeminiWithRetry'), 'Missing Gemini retry wrapper')
  assert.ok(workerSrc.includes('dataTrust'), 'Missing data trust layer')
  assert.ok(workerSrc.includes('logAudit'), 'Missing admin audit logger')
  assert.ok(workerSrc.includes('tagCategories'), 'Missing route category tagger')
  assert.ok(workerSrc.includes('checkAdminAuth'), 'Missing admin auth guard')
  assert.ok(workerSrc.includes('timingSafeEqualStr'), 'Missing constant-time key comparison')
  assert.ok(workerSrc.includes('429'), 'Missing 429 Too Many Requests handling')
  assert.ok(workerSrc.includes("vehicleGpsConnected: false"), 'Must distinguish user GPS from vehicle GPS')
})

test('worker: unknown accessibility is never treated as wheelchair-safe', () => {
  assert.ok(workerSrc.includes("isWheelchairSafe: overall === 'verified'"), 'Strict accessibility invariant missing')
})

test('nlparse: supports English, Hindi, Marathi, and Kannada', () => {
  assert.ok(nlparseSrc.includes("export type ApiLang = Lang | 'kn'"), 'Missing Kannada ApiLang')
  assert.ok(nlparseSrc.includes('export function detectLanguage'), 'Missing detectLanguage helper')
  assert.ok(nlparseSrc.includes('export function templateExplainKn'), 'Missing Kannada templateExplainKn')
  assert.ok(nlparseSrc.includes('ವೀಲ್'), 'Missing Kannada wheelchair keyword')
  assert.ok(nlparseSrc.includes('ಕಡಿಮೆ ನಡಿಗೆ'), 'Missing Kannada less-walking keyword')
})

test('frontend: PWA manifest, service worker, voice helper, and Leaflet OSM map exist', () => {
  assert.ok(fs.existsSync(path.join(root, 'public/manifest.webmanifest')), 'Missing manifest.webmanifest')
  assert.ok(fs.existsSync(path.join(root, 'public/sw.js')), 'Missing service worker sw.js')
  assert.ok(fs.existsSync(path.join(root, 'src/lib/voice.ts')), 'Missing voice helper src/lib/voice.ts')
  const mapSrc = read('src/components/JourneyMap.tsx')
  assert.ok(mapSrc.includes('tile.openstreetmap.org'), 'Missing OpenStreetMap tile layer in JourneyMap.tsx')
  assert.ok(mapSrc.includes('Switch to schematic'), 'Missing offline schematic fallback toggle')
  const indexHtml = read('index.html')
  assert.ok(indexHtml.includes('manifest.webmanifest'), 'Manifest not linked in index.html')
  assert.ok(indexHtml.includes('/sw.js'), 'Service worker not registered in index.html')
})

test('frontend: voice input wired in Planner and spoken audio wired in Results', () => {
  const plannerSrc = read('src/pages/Planner.tsx')
  const resultsSrc = read('src/components/Results.tsx')
  assert.ok(plannerSrc.includes('listenOnce'), 'Planner missing voice listenOnce integration')
  assert.ok(plannerSrc.includes('isVoiceInputSupported'), 'Planner missing voice capability check')
  assert.ok(resultsSrc.includes('speakText'), 'Results missing spoken instructions speakText integration')
  assert.ok(resultsSrc.includes('stopSpeaking'), 'Results missing stopSpeaking cleanup')
})

test('frontend: live GPS journey tracker and adaptive replan wired in Results', () => {
  assert.ok(fs.existsSync(path.join(root, 'src/components/LiveJourneyTracker.tsx')), 'Missing LiveJourneyTracker.tsx')
  const trackerSrc = read('src/components/LiveJourneyTracker.tsx')
  assert.ok(trackerSrc.includes('/api/journey/progress'), 'Tracker missing progress API integration')
  assert.ok(trackerSrc.includes('/api/journey/replan'), 'Tracker missing replan API integration')
  assert.ok(trackerSrc.includes('Vehicle GPS not connected'), 'Tracker must clearly distinguish user vs vehicle GPS')
  const resultsSrc = read('src/components/Results.tsx')
  assert.ok(resultsSrc.includes('<LiveJourneyTracker'), 'Results missing LiveJourneyTracker mount')
})

test('frontend: floating AiCopilot and Admin live backend panels wired', () => {
  assert.ok(fs.existsSync(path.join(root, 'src/components/AiCopilot.tsx')), 'Missing AiCopilot.tsx')
  const copilotSrc = read('src/components/AiCopilot.tsx')
  assert.ok(copilotSrc.includes('/api/ai/chat'), 'AiCopilot missing /api/ai/chat integration')
  const appSrc = read('src/App.tsx')
  assert.ok(appSrc.includes('<AiCopilot'), 'App.tsx missing AiCopilot mount')
  const adminSrc = read('src/pages/Admin.tsx')
  assert.ok(adminSrc.includes('/api/admin/data-quality'), 'Admin missing data-quality panel')
  assert.ok(adminSrc.includes('/api/analytics/summary'), 'Admin missing analytics panel')
  assert.ok(adminSrc.includes('/api/admin/audit'), 'Admin missing audit log panel')
})

test('db & docs: D1/SQLite migration schema and demo script exist', () => {
  assert.ok(fs.existsSync(path.join(root, 'migrations/0001_init.sql')), 'Missing migrations/0001_init.sql')
  const sql = read('migrations/0001_init.sql')
  for (const tbl of ['stops', 'routes', 'route_stops', 'feedback_reports', 'audit_log', 'analytics_events']) {
    assert.ok(sql.includes(`CREATE TABLE IF NOT EXISTS ${tbl}`), `Missing table ${tbl} in migration`)
  }
  assert.ok(sql.includes("'unknown'"), 'Migration missing unknown accessibility CHECK constraint')
  assert.ok(fs.existsSync(path.join(root, 'DEMO_SCENARIOS.md')), 'Missing DEMO_SCENARIOS.md')
})

test('accessibility: temporary mobility presets and visual-alerts note exist', () => {
  const accSrc = read('src/pages/Accessibility.tsx')
  assert.ok(accSrc.includes('No medical information is collected'), 'Missing privacy-safe temporary mobility note')
  assert.ok(accSrc.includes('Reduced walking (200 m)'), 'Missing reduced walking preset')
  assert.ok(accSrc.includes('Heavy luggage (250 m)'), 'Missing heavy luggage preset')
  assert.ok(accSrc.includes('hearing-impaired commuters'), 'Missing hearing-impaired visual alerts note')
})

test('frontend: 3-commuter side-by-side comparison card wired in Planner', () => {
  assert.ok(fs.existsSync(path.join(root, 'src/components/CommuterCompare.tsx')), 'Missing CommuterCompare.tsx')
  const cmpSrc = read('src/components/CommuterCompare.tsx')
  assert.ok(cmpSrc.includes('/api/routes/compare'), 'CommuterCompare missing /api/routes/compare integration')
  assert.ok(cmpSrc.includes('UNKNOWN / NOT VERIFIED'), 'CommuterCompare missing strict unknown accessibility label')
  const plannerSrc = read('src/pages/Planner.tsx')
  assert.ok(plannerSrc.includes('<CommuterCompare'), 'Planner missing CommuterCompare mount')
})

const failed = results.filter((r) => !r.ok)
for (const r of results) {
  console.log(`${r.ok ? 'PASS' : 'FAIL'} - ${r.name}${r.ok ? '' : `: ${r.err}`}`)
}
console.log(`\nSummary: ${results.length - failed.length}/${results.length} passed`)
if (failed.length > 0) process.exit(1)

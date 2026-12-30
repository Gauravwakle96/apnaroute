// Planner, keyword parsing, validation and storage checks (no dependencies).
// Run: node tests/check-planner.mjs
import { readFileSync } from "node:fs";
import vm from "node:vm";

const root = new URL("../", import.meta.url);
let failures = 0;
let passed = 0;

function check(condition, message) {
  if (condition) passed += 1;
  else {
    failures += 1;
    console.error("FAIL: " + message);
  }
}

function loadScript(file, globalName) {
  const code = readFileSync(new URL(file, root), "utf8");
  const sandbox = { window: {} };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  return sandbox.window[globalName];
}

const data = loadScript("js/data.js", "APNAROUTE_DATA");
const PLANNER = loadScript("js/planner.js", "APNAROUTE_PLANNER");
const STORE = loadScript("js/store.js", "APNAROUTE_STORE");

function fakeStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    _map: map
  };
}

const base = { time: "09:00", budget: null, maxWalk: null };

/* ---------- Time helpers ---------- */
check(PLANNER.timeToMinutes("09:30") === 570, "09:30 is 570 minutes");
check(PLANNER.timeToMinutes("23:59") === 1439, "23:59 is 1439 minutes");
check(PLANNER.timeToMinutes("24:00") === null, "24:00 is rejected");
check(PLANNER.timeToMinutes("9") === null, "bare hour is rejected");
check(PLANNER.minutesToTime(570) === "09:30", "570 minutes is 09:30");
check(PLANNER.minutesToTime(1440 + 65) === "01:05", "minutes wrap at midnight");

/* ---------- Student, Elderly, Wheelchair give different results ---------- */
const route = { from: "railway_station", to: "nandanvan", time: "09:00", budget: null };
const student = PLANNER.plan(data, { ...route, profile: "student", maxWalk: data.profiles.student.defaultMaxWalk });
const elderly = PLANNER.plan(data, { ...route, profile: "elderly", maxWalk: data.profiles.elderly.defaultMaxWalk });
const wheelchair = PLANNER.plan(data, { ...route, profile: "wheelchair", maxWalk: data.profiles.wheelchair.defaultMaxWalk });
const tourist = PLANNER.plan(data, { ...route, profile: "tourist", maxWalk: data.profiles.tourist.defaultMaxWalk });

check(student.status === "ok" && student.options[0].option.id === "t4a", "Student top option is t4a (got " + (student.options[0] && student.options[0].option.id) + ")");
check(elderly.status === "ok" && elderly.options[0].option.id === "t4b", "Elderly top option is t4b (got " + (elderly.options[0] && elderly.options[0].option.id) + ")");
check(wheelchair.status === "ok" && wheelchair.options[0].option.id === "t4c", "Wheelchair top option is t4c (got " + (wheelchair.options[0] && wheelchair.options[0].option.id) + ")");
check(tourist.status === "ok" && tourist.options.length > 0, "Tourist profile gets options");
check(new Set([student.options[0].option.id, elderly.options[0].option.id, wheelchair.options[0].option.id]).size === 3, "the three profiles give three different top options");

/* ---------- Ranking rules ---------- */
for (const result of [student, elderly, wheelchair, tourist]) {
  const ids = result.options.map((e) => e.option.id);
  check(result.options.length <= 3, "at most 3 options are shown");
  check(new Set(ids).size === ids.length, "options are not repeated");
  result.options.forEach((e, i) => {
    check(e.rank === i + 1, "option " + e.option.id + " has rank " + (i + 1));
    check(e.tags.includes("recommended") === (i === 0), "only the top option is tagged recommended");
    check(Array.isArray(e.why) && e.why.length > 0, "option " + e.option.id + " has a why reason");
    check(e.overBudget === false && e.overWalk === false && e.overService === false, "shown option " + e.option.id + " fits all limits");
    check(/^\d{2}:\d{2}$/.test(e.depart) && /^\d{2}:\d{2}$/.test(e.arrive), "option " + e.option.id + " has departure and arrival times");
  });
}

/* Wheelchair: walking limit of 100 m leaves only the accessible option. */
check(wheelchair.options.every((e) => e.option.walkingMeters <= 100), "Wheelchair options stay within 100 m walking");
check(wheelchair.options[0].option.wheelchair === "yes", "Wheelchair top option has verified access");
check(wheelchair.options[0].why.some((r) => r.code === "verified_access"), "verified access is stated in the reason");

/* Wheelchair never gets an option that is not marked accessible in the data. */
const wcRoute = PLANNER.plan(data, { from: "railway_station", to: "mit_college", time: "09:00", profile: "wheelchair", maxWalk: 100, budget: null });
check(wcRoute.status === "ok" && wcRoute.options.every((e) => e.option.id === "t1c"), "Wheelchair on railway->MIT gets only the 0 m walk option (t1c)");
check(wcRoute.options.every((e) => e.option.wheelchair !== "yes"), "t1c access stays unknown, not marked accessible");
const wcT3 = PLANNER.plan(data, { from: "railway_station", to: "city_chowk", time: "09:00", profile: "wheelchair", maxWalk: 100, budget: null });
check(wcT3.status === "ok" && wcT3.options.every((e) => e.option.wheelchair === "no"), "t3 options are never shown as accessible");
for (const trip of data.trips) {
  for (const profileId of PLANNER.PROFILE_IDS) {
    const r = PLANNER.plan(data, { from: trip.from, to: trip.to, time: "10:00", profile: profileId, maxWalk: 100000, budget: null });
    for (const e of r.options) {
      if (e.option.wheelchair === "unknown") check(!e.tags.includes("accessible"), "unknown access is never tagged accessible");
    }
  }
}

/* Highlights only point at shown valid options. */
check(student.highlights && ["cheapest", "fastest", "leastWalking"].every((k) => student.highlights[k] && student.highlights[k].id), "highlights are present");

/* ---------- Low budget shows which limit failed and the closest option ---------- */
const lowBudget = PLANNER.plan(data, { from: "railway_station", to: "nandanvan", time: "09:00", profile: "student", budget: 10, maxWalk: 1000 });
check(lowBudget.status === "failure", "budget 10 on t4 fails");
check(lowBudget.failure && lowBudget.failure.budgetOver === 3, "all 3 options are over budget");
check(lowBudget.failure && lowBudget.failure.walkingOver === 0 && lowBudget.failure.serviceOver === 0, "only the budget limit failed");
check(lowBudget.failure.closest && lowBudget.failure.closest.option.id === "t4a", "closest option is the cheapest (t4a)");
check(lowBudget.failure.closest.tags.includes("closest"), "closest option has the closest tag");
check(lowBudget.options.length === 0, "no options are listed when nothing fits");

/* Low walking fails on its own. */
const lowWalk = PLANNER.plan(data, { from: "railway_station", to: "nandanvan", time: "09:00", profile: "student", budget: null, maxWalk: 50 });
check(lowWalk.status === "ok" && lowWalk.options.every((e) => e.option.walkingMeters <= 50), "walk limit 50 m keeps only 0 m walk options");
const noWalk = PLANNER.plan(data, { from: "railway_station", to: "city_chowk", time: "09:00", profile: "student", budget: null, maxWalk: 0 });
check(noWalk.status === "ok" && noWalk.options.length === 1 && noWalk.options[0].option.id === "t3a", "t3 with 0 m walk keeps only the 0 m walk option (t3a)");
const overWalk = PLANNER.plan(data, { from: "railway_station", to: "nandanvan", time: "09:00", profile: "student", budget: 10, maxWalk: 300 });
check(overWalk.status === "failure" && overWalk.failure.budgetOver === 3 && overWalk.failure.walkingOver === 1, "t4 with budget 10 and walk 300 counts both failed limits");
check(overWalk.failure.closest.option.id === "t4b", "closest option breaks the tie by the smallest gap (t4b)");

/* Service hours failure. */
const late = PLANNER.plan(data, { from: "railway_station", to: "nandanvan", time: "23:30", profile: "student", budget: null, maxWalk: 1000 });
check(late.status === "failure" && late.failure.serviceOver > 0, "late night plan fails on service hours");
check(late.failure.closest && late.failure.closest.overService === true, "closest option explains the service gap");

/* A trip before the first service waits for the first service instead of failing. */
const early = PLANNER.plan(data, { from: "railway_station", to: "nandanvan", time: "04:30", profile: "student", budget: null, maxWalk: 1000 });
check(early.status === "ok", "very early time uses the first service");
check(early.options.every((e) => e.depart >= e.option.firstService), "departure is not before first service");

/* Next departure follows the frequency grid. */
const opt = data.trips.find((t) => t.id === "t4").options[0];
const nd = PLANNER.nextDeparture(opt, PLANNER.timeToMinutes(opt.firstService));
check(nd && PLANNER.minutesToTime(nd.depart) === opt.firstService, "next departure at first service is the first service");
check(PLANNER.nextDeparture(opt, PLANNER.timeToMinutes(opt.lastService) + 1) === null, "no departure after last service");

/* ---------- Edge inputs ---------- */
check(PLANNER.plan(data, { from: "", to: "nandanvan", time: "09:00", profile: "student" }).status === "missing", "missing From is reported");
check(PLANNER.plan(data, { from: "railway_station", to: "railway_station", time: "09:00", profile: "student" }).status === "same", "same From and To is reported");
check(PLANNER.plan(data, { from: "railway_station", to: "nandanvan", time: "bad", profile: "student" }).status === "bad-time", "bad time is reported");
check(PLANNER.plan(data, { from: "railway_station", to: "cbs", time: "09:00", profile: "student" }).status === "no-trip", "pair without demo data is reported");
check(PLANNER.plan(data, { from: "railway_station", to: "nandanvan", time: "09:00", profile: "nobody", maxWalk: null }).options.length > 0, "unknown profile falls back safely");
check(PLANNER.plan(data, { from: "cbs", to: "airport", time: "10:00", profile: "student", budget: 100, maxWalk: 2000 }).options.length === 3, "generous limits show all 3 options");

/* Follow-up priority changes the order without changing the limits. */
const cheaper = PLANNER.plan(data, { from: "railway_station", to: "nandanvan", time: "09:00", profile: "elderly", maxWalk: 300, budget: null, priority: "fare" });
const faster = PLANNER.plan(data, { from: "railway_station", to: "nandanvan", time: "09:00", profile: "elderly", maxWalk: 300, budget: null, priority: "time" });
check(cheaper.options[0].option.id === "t4b" && faster.options[0].option.id === "t4b", "elderly with 300 m walk still starts at t4b");
const touristFast = PLANNER.plan(data, { from: "railway_station", to: "nandanvan", time: "09:00", profile: "tourist", maxWalk: 500, budget: null, priority: "time" });
check(touristFast.options[0].option.id === "t4b", "priority time puts the fastest valid option first (t4b)");
const touristFare = PLANNER.plan(data, { from: "railway_station", to: "nandanvan", time: "09:00", profile: "tourist", maxWalk: 500, budget: null, priority: "fare" });
check(touristFare.options[0].option.id === "t4b", "with 500 m walk only 0 m walk options fit");

/* ---------- Keyword parsing (EN / HI / MR) ---------- */
const k1 = PLANNER.parseKeywords("Student, Railway Station to MIT College, budget 20", data).fields;
check(k1.from === "railway_station" && k1.to === "mit_college", "EN keywords find From and To");
check(k1.profile === "student" && k1.budget === 20, "EN keywords find profile and budget");

const k2 = PLANNER.parseKeywords("Elderly, Railway Station to Nandanvan, 9:30 am, walk 200 m", data).fields;
check(k2.profile === "elderly" && k2.time === "09:30", "EN keywords find elderly and 9:30 am");
check(k2.maxWalk === 200, "EN keywords find max walking");

const k3 = PLANNER.parseKeywords("छात्र, रेलवे स्टेशन से सिडको, बजट 20, सुबह 9:00", data).fields;
check(k3.from === "railway_station" && k3.to === "cidco", "HI keywords find From and To");
check(k3.profile === "student" && k3.budget === 20 && k3.time === "09:00", "HI keywords find profile, budget and time");

const k4 = PLANNER.parseKeywords("विद्यार्थी, रेल्वे ते नंदनवन, कमी चाल, 10 वाजता", data).fields;
check(k4.from === "railway_station" && k4.to === "nandanvan", "MR keywords find From and To");
check(k4.profile === "student" && k4.priority === "walking" && k4.time === "10:00", "MR keywords find profile, priority and time");

const k5 = PLANNER.parseKeywords("sasta wala dikhao", data).fields;
check(k5.priority === "fare", "follow-up 'sasta' asks for cheaper");
check(PLANNER.parseKeywords("kam paidal", data).fields.priority === "walking", "follow-up 'kam paidal' asks for less walking");
check(PLANNER.parseKeywords("faster", data).fields.priority === "time", "follow-up 'faster' asks for time");
check(PLANNER.parseKeywords("take me to Nandanvan", data).fields.to === "nandanvan", "single stop after 'to' goes to To");
check(PLANNER.parseKeywords("from Railway Station", data).fields.from === "railway_station", "single stop after 'from' goes to From");
check(PLANNER.parseKeywords("hello there", data).fields.from === null, "text without a stop fills nothing");
check(PLANNER.parseKeywords("wheelchair, MGM Hospital to Airport, budget ₹50", data).fields.profile === "wheelchair", "wheelchair keyword works");
check(PLANNER.parseKeywords("9.30 to Nandanvan", data).fields.time === "09:30", "9.30 is read as 09:30");
check(PLANNER.parseKeywords("5 pm to Nandanvan", data).fields.time === "17:00", "5 pm is read as 17:00");

/* ---------- Text cleaning and AI validation ---------- */
check(PLANNER.sanitizeText("Call 9876543210 or mail a@b.com to Nandanvan") === "Call or mail to Nandanvan", "phone and e-mail are stripped");
check(PLANNER.sanitizeText("x".repeat(500)).length === 300, "text is cut at 300 characters");
const cleaned = PLANNER.validateAiFields({ from: "railway_station", to: "nandanvan", time: "9:05", profile: "elderly", budget: "30", max_walk: 250, priority: "fare" }, data);
check(cleaned.from === "railway_station" && cleaned.to === "nandanvan", "AI stops must exist in the data");
check(cleaned.time === "09:05", "AI time is normalised");
check(cleaned.profile === "elderly" && cleaned.budget === 30 && cleaned.maxWalk === 250 && cleaned.priority === "fare", "AI values are kept when valid");
const rejected = PLANNER.validateAiFields({ from: "moon_base", to: 42, time: "25:99", profile: "pilot", budget: -5, max_walk: "far", priority: "teleport" }, data);
check(Object.keys(rejected).every((k) => rejected[k] === null), "AI values outside the data are rejected");
check(Object.keys(PLANNER.validateAiFields(null, data)).every((k) => PLANNER.validateAiFields(null, data)[k] === null), "empty AI result gives empty fields");

/* ---------- Storage ---------- */
const storage = fakeStorage();
const today = new Date(2026, 11, 30);
const id1 = STORE.newId("AR-T", today);
const id2 = STORE.newId("AR-T", today);
check(/^AR-T-20261230-[A-Z2-9]{4}$/.test(id1), "ticket id format is AR-T-YYYYMMDD-XXXX (got " + id1 + ")");
check(id1 !== id2, "two ids are different");
check(STORE.newId("AR-F", today).startsWith("AR-F-20261230-"), "feedback id prefix works");

check(STORE.getList("tickets", storage).length === 0, "empty storage gives an empty list");
STORE.setList("tickets", [{ id: id1, status: "not_started" }], storage);
STORE.setList("passes", [{ id: "AR-P-1" }], storage);
STORE.setList("completed", [{ optionId: "t1a" }], storage);
STORE.setList("feedback", [{ id: "AR-F-1" }], storage);
STORE.setActive({ ticketId: id1, stepIndex: 1, sim: 0.4 }, storage);
storage.setItem(STORE.KEYS.settings, JSON.stringify({ lang: "hi", largeText: true, highContrast: false }));

check(STORE.getList("tickets", storage)[0].id === id1, "tickets are saved");
check(STORE.getActive(storage).stepIndex === 1, "active journey is saved");
STORE.clearMyData(storage);
check(STORE.getList("tickets", storage).length === 0, "clear removes tickets");
check(STORE.getList("passes", storage).length === 0, "clear removes passes");
check(STORE.getList("completed", storage).length === 0, "clear removes completed journeys");
check(STORE.getList("feedback", storage).length === 0, "clear removes feedback");
check(STORE.getActive(storage) === null, "clear removes the active journey");
check(storage.getItem(STORE.KEYS.settings) !== null, "clear keeps display settings");

const broken = { getItem: () => "{not json", setItem: () => { throw new Error("quota"); }, removeItem: () => {} };
check(STORE.getList("tickets", broken).length === 0, "broken storage returns an empty list");
check(STORE.setList("tickets", [], broken) === false, "failed save returns false");
check(STORE.getActive(broken) === null, "broken active journey returns null");

if (failures > 0) {
  console.error(failures + " check(s) failed.");
  process.exit(1);
}
console.log("Planner OK: " + passed + " checks passed.");

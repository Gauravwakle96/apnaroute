// Data and page checks for the ApnaRoute static app (no dependencies).
// Run: node tests/check-data.mjs
import { readFileSync } from "node:fs";
import vm from "node:vm";

const root = new URL("../", import.meta.url);
let failures = 0;

function check(condition, message) {
  if (!condition) {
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
const i18n = loadScript("js/i18n.js", "APNAROUTE_I18N");
const html = readFileSync(new URL("index.html", root), "utf8");
const appJs = readFileSync(new URL("js/app.js", root), "utf8");

const hhmm = (s) => typeof s === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
const minutes = (s) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
const dataFieldsOk = (record) => {
  if (record.dataType === "demo") return true;
  return record.dataType === "real" && typeof record.source === "string" && record.source.length > 0 && typeof record.checkedOn === "string" && record.checkedOn.length > 0;
};

check(!!data, "data.js sets window.APNAROUTE_DATA");
check(!!i18n, "i18n.js sets window.APNAROUTE_I18N");

if (data && i18n) {
  // Stops
  check(data.stops.length === 25, "there are 25 stops (got " + data.stops.length + ")");
  const stopIds = new Set();
  for (const stop of data.stops) {
    check(typeof stop.id === "string" && stop.id.length > 0, "stop has an id");
    check(!stopIds.has(stop.id), "stop id is unique: " + stop.id);
    stopIds.add(stop.id);
    for (const field of ["name", "nameHi", "nameMr", "landmark", "wheelchair", "dataType"]) {
      check(typeof stop[field] === "string" && stop[field].length > 0, stop.id + " has " + field);
    }
    check(["yes", "no", "unknown"].includes(stop.wheelchair), stop.id + " wheelchair value is valid");
    check(Array.isArray(stop.timetable) && stop.timetable.length > 0, stop.id + " has a timetable");
    for (const entry of stop.timetable || []) {
      check(["bus", "shared_auto"].includes(entry.mode), stop.id + " timetable mode is valid");
      check(hhmm(entry.first) && hhmm(entry.last) && minutes(entry.last) > minutes(entry.first), stop.id + " timetable times are valid");
      check(entry.everyMin > 0, stop.id + " timetable frequency is positive");
      check(!!entry.route, stop.id + " timetable has a route");
      check(dataFieldsOk(entry), stop.id + " timetable entry follows data rules");
    }
    check(dataFieldsOk(stop), stop.id + " follows data rules");
  }
  check(data.stops.some((s) => s.wheelchair === "yes") && data.stops.some((s) => s.wheelchair === "no") && data.stops.some((s) => s.wheelchair === "unknown"), "wheelchair has yes, no and unknown values");

  // Profiles
  const profileIds = ["student", "elderly", "wheelchair", "tourist"];
  for (const id of profileIds) {
    const p = data.profiles[id];
    check(!!p, "profile exists: " + id);
    if (p) {
      check(p.defaultMaxWalk === { student: 1000, elderly: 300, wheelchair: 100, tourist: 500 }[id], id + " default walking limit is right");
      check(Array.isArray(p.ranking) && p.ranking.length >= 2, id + " has a ranking");
    }
  }

  // Trips
  check(data.trips.length === 6, "there are 6 trips (got " + data.trips.length + ")");
  const tripPairs = new Set();
  const optionIds = new Set();
  let optionCount = 0;
  for (const trip of data.trips) {
    check(stopIds.has(trip.from), trip.id + " from stop exists");
    check(stopIds.has(trip.to), trip.id + " to stop exists");
    check(trip.from !== trip.to, trip.id + " from and to are different");
    const pairKey = [trip.from, trip.to].sort().join("|");
    check(!tripPairs.has(pairKey), "trip pair is unique: " + trip.id);
    tripPairs.add(pairKey);
    check(dataFieldsOk(trip), trip.id + " follows data rules");
    check(Array.isArray(trip.options) && trip.options.length === 3, trip.id + " has 3 options");
    for (const option of trip.options || []) {
      optionCount += 1;
      const label = trip.id + "/" + option.id;
      check(!optionIds.has(option.id), "option id is unique: " + option.id);
      optionIds.add(option.id);
      check(Array.isArray(option.modes) && option.modes.length > 0, label + " has modes");
      check(Array.isArray(option.legs) && option.legs.length > 0, label + " has legs");
      check(Array.isArray(option.directions) && option.directions.length > 0, label + " has directions");
      check(["yes", "no", "unknown"].includes(option.wheelchair), label + " wheelchair is valid");
      check(["Low", "Medium", "High"].includes(option.crowd), label + " crowd is valid");
      check(hhmm(option.firstService) && hhmm(option.lastService) && minutes(option.lastService) > minutes(option.firstService), label + " service hours are valid");
      check(option.frequencyMin > 0, label + " frequency is positive");
      check(dataFieldsOk(option), label + " follows data rules");
      let legMinutes = 0, fare = 0, walkMeters = 0, services = 0;
      for (const leg of option.legs || []) {
        check(["walk", "bus", "shared_auto"].includes(leg.mode), label + " leg mode is valid");
        check(stopIds.has(leg.from) && stopIds.has(leg.to), label + " leg stops exist");
        check(leg.from !== leg.to, label + " leg has two different stops");
        check(Number.isFinite(leg.minutes) && leg.minutes > 0, label + " leg minutes are positive");
        legMinutes += leg.minutes;
        if (leg.mode === "walk") {
          check(Number.isFinite(leg.meters) && leg.meters > 0, label + " walk leg has meters");
          check(leg.meters <= 1000, label + " walk leg is at most 1000 m");
          walkMeters += leg.meters;
        } else {
          services += 1;
          check(typeof leg.route === "string" && leg.route.length > 0, label + " ride leg has a route");
          check(Number.isFinite(leg.fare) && leg.fare >= 0, label + " ride leg has a fare");
          fare += leg.fare;
        }
      }
      check(legMinutes === option.minutes, label + " minutes equal the sum of leg minutes");
      check(fare === option.fare, label + " fare equals the sum of leg fares");
      check(walkMeters === option.walkingMeters, label + " walking metres equal the sum of walk legs");
      check(option.transfers === Math.max(0, services - 1), label + " transfers match the number of services");
      check((option.modes || []).slice().sort().join(",") === (option.legs || []).map((l) => l.mode).sort().join(","), label + " modes match the legs");
      if (option.wheelchair === "yes") {
        check(!(option.legs || []).some((l) => l.mode === "walk" && l.meters > 100) && !(option.legs || []).some((l) => l.mode === "shared_auto"), label + " accessible option has no long walk or shared auto");
      }
      check((option.directions || []).join(" ").length > 20, label + " directions have text");
    }
  }
  check(optionCount === 18, "there are 18 journey options (got " + optionCount + ")");
  const demoOptions = data.trips.flatMap((trip) => trip.options).filter((o) => o.dataType === "demo").length;
  check(demoOptions === optionCount, "all options are demo data for now");
  check(data.meta && /^\d{4}-\d{2}-\d{2}$/.test(data.meta.dataLastChecked), "meta.dataLastChecked is a date");
  check(Array.isArray(data.emergency) && data.emergency.length === 4, "four emergency numbers are listed");
  check(["112", "108", "1098", "181"].every((n) => data.emergency.some((e) => e.number === n)), "emergency numbers are 112, 108, 1098, 181");

  // Record counts used on the home screen
  check(html.includes('id="stat-stops"') && html.includes('id="stat-trips"') && html.includes('id="stat-options"'), "home screen has data summary cells");

  // i18n keys match across languages
  const enKeys = Object.keys(i18n.en).sort();
  for (const lang of ["hi", "mr"]) {
    const keys = Object.keys(i18n[lang]).sort();
    check(keys.join("|") === enKeys.join("|"), lang + " has the same keys as English");
    for (const key of keys) {
      check(typeof i18n[lang][key] === "string" && i18n[lang][key].length > 0, lang + "." + key + " is not empty");
    }
  }

  // Every data-i18n key in the HTML exists in English
  const usedKeys = new Set();
  for (const match of html.matchAll(/data-i18n(?:-aria|-placeholder)?="([^"]+)"/g)) usedKeys.add(match[1]);
  for (const key of usedKeys) check(Object.prototype.hasOwnProperty.call(i18n.en, key), "i18n.en has key: " + key);

  // Every literal t("key") used by app.js exists in English
  for (const match of appJs.matchAll(/\bt\("([^"]+)"/g)) {
    const key = match[1];
    if (key.endsWith(".")) {
      check(Object.keys(i18n.en).some((k) => k.startsWith(key)), "i18n.en has keys for prefix used by app.js: " + key);
    } else {
      check(Object.prototype.hasOwnProperty.call(i18n.en, key), "i18n.en has key used by app.js: " + key);
    }
  }
  for (const key of Object.keys(i18n.en)) {
    const vars = Array.from(i18n.en[key].matchAll(/\{(\w+)\}/g)).map((m) => m[1]).sort();
    for (const lang of ["hi", "mr"]) {
      const got = Array.from(i18n[lang][key].matchAll(/\{(\w+)\}/g)).map((m) => m[1]).sort();
      check(got.join(",") === vars.join(","), lang + "." + key + " has the same placeholders as English");
    }
  }

  // Every literal element id used by app.js exists in the HTML
  const htmlIds = new Set(Array.from(html.matchAll(/\bid="([^"]+)"/g)).map((m) => m[1]));
  for (const match of appJs.matchAll(/\$\("([^"]+)"\)/g)) {
    check(htmlIds.has(match[1]), "index.html has element id: " + match[1]);
  }
  for (const view of ["plan", "trips", "help", "feedback"]) {
    check(htmlIds.has("view-" + view), "index.html has view-" + view);
  }
  // No remote scripts; page must open from file://
  check(!/<script[^>]+src="https?:/i.test(html), "no remote script tags");
  check(!/<(?:script|link)[^>]+(?:src|href)="\/(?!\/)/.test(html), "asset paths are relative, not root-absolute");
}

if (failures > 0) {
  console.error(failures + " check(s) failed.");
  process.exit(1);
}
console.log("Data OK: " + data.stops.length + " stops, " + data.trips.length + " trips, " + data.trips.reduce((n, t) => n + t.options.length, 0) + " options. i18n keys match. Page ids match.");

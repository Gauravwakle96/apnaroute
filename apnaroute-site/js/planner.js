/* ApnaRoute planner and text parsing (pure functions, no DOM, no network).
 * The planner only filters and ranks the hand-written demo options in data.js.
 * Keyword matching works in English, Hindi and Marathi. Gemini results pass
 * through validateAiFields(), which accepts only known stop ids and values.
 */
(function () {
  "use strict";

  var PRIORITIES = ["fare", "walking", "time"];
  var PROFILE_IDS = ["student", "elderly", "wheelchair", "tourist"];

  function pad2(n) {
    return (n < 10 ? "0" : "") + n;
  }

  function timeToMinutes(hhmm) {
    if (typeof hhmm !== "string") return null;
    var m = hhmm.trim().match(/^(\d{1,2}):(\d{2})$/);
    if (!m) return null;
    var h = Number(m[1]), mi = Number(m[2]);
    if (h > 23 || mi > 59) return null;
    return h * 60 + mi;
  }

  function minutesToTime(total) {
    var t = ((Math.round(total) % 1440) + 1440) % 1440;
    return pad2(Math.floor(t / 60)) + ":" + pad2(t % 60);
  }

  function findStop(data, id) {
    for (var i = 0; i < data.stops.length; i++) {
      if (data.stops[i].id === id) return data.stops[i];
    }
    return null;
  }

  function findTrip(data, fromId, toId) {
    for (var i = 0; i < data.trips.length; i++) {
      if (data.trips[i].from === fromId && data.trips[i].to === toId) return data.trips[i];
    }
    return null;
  }

  /* Next service on the frequency grid from the first service. Estimated. */
  function nextDeparture(option, leaveMinutes) {
    var first = timeToMinutes(option.firstService);
    var last = timeToMinutes(option.lastService);
    if (first === null || last === null || !(option.frequencyMin > 0)) return null;
    if (leaveMinutes > last) return null;
    var start = Math.max(leaveMinutes, first);
    var steps = Math.ceil((start - first) / option.frequencyMin);
    var depart = first + steps * option.frequencyMin;
    if (depart > last) return null;
    return { depart: depart, arrive: depart + option.minutes };
  }

  /* How far a time is from the option's service hours (0 when it runs). */
  function serviceGap(option, leaveMinutes) {
    var first = timeToMinutes(option.firstService);
    var last = timeToMinutes(option.lastService);
    if (first === null || last === null) return 600;
    if (leaveMinutes < first) return first - leaveMinutes;
    if (leaveMinutes > last) return leaveMinutes - last;
    var next = nextDeparture(option, leaveMinutes);
    if (!next) return 60;
    return 0;
  }

  function env(option, leaveMinutes, budget, maxWalk) {
    var service = nextDeparture(option, leaveMinutes);
    var overBudget = budget !== null && option.fare > budget;
    var overWalk = option.walkingMeters > maxWalk;
    var overService = !service;
    return {
      option: option,
      depart: service ? minutesToTime(service.depart) : null,
      arrive: service ? minutesToTime(service.arrive) : null,
      minutes: option.minutes,
      overBudget: overBudget,
      overWalk: overWalk,
      overService: overService,
      overBudgetBy: overBudget ? Math.round((option.fare - budget) * 100) / 100 : 0,
      overWalkBy: overWalk ? option.walkingMeters - maxWalk : 0,
      serviceGap: overService ? serviceGap(option, leaveMinutes) : 0,
      tags: [],
      why: []
    };
  }

  var RANK_KEYS = {
    fare: function (e) { return e.option.fare; },
    time: function (e) { return e.option.minutes; },
    walking: function (e) { return e.option.walkingMeters; },
    transfers: function (e) { return e.option.transfers; },
    legs: function (e) { return e.option.legs.length; },
    wheelchair: function (e) {
      return e.option.wheelchair === "yes" ? 0 : e.option.wheelchair === "unknown" ? 1 : 2;
    }
  };

  function compareRanked(a, b, ranking) {
    for (var i = 0; i < ranking.length; i++) {
      var key = RANK_KEYS[ranking[i]];
      if (!key) continue;
      var diff = key(a) - key(b);
      if (diff !== 0) return diff;
    }
    return (a.option.minutes - b.option.minutes) ||
      (a.option.fare - b.option.fare) ||
      (a.option.walkingMeters - b.option.walkingMeters) ||
      a.option.id.localeCompare(b.option.id);
  }

  function buildRanking(profile, priority) {
    var ranking = profile.ranking.slice();
    if (priority && PRIORITIES.indexOf(priority) !== -1) {
      var at = ranking.indexOf(priority);
      if (at !== -1) ranking.splice(at, 1);
      ranking.unshift(priority);
    }
    return ranking;
  }

  function whyReasons(current, next, index, totalValid) {
    var out = [];
    if (next) {
      var c = current.option, n = next.option;
      if (n.fare > c.fare) out.push({ code: "cheaper", n: Math.round((n.fare - c.fare) * 100) / 100 });
      if (n.minutes > c.minutes) out.push({ code: "faster", n: n.minutes - c.minutes });
      if (n.walkingMeters > c.walkingMeters) out.push({ code: "less_walking", n: n.walkingMeters - c.walkingMeters });
      if (n.transfers > c.transfers) out.push({ code: "fewer_transfers", n: n.transfers - c.transfers });
    }
    if (current.option.wheelchair === "yes") out.push({ code: "verified_access" });
    if (!out.length) {
      if (index === 0) out.push({ code: totalValid <= 1 ? "only_option" : "best_for_profile" });
      else out.push({ code: "fits_limits" });
    }
    return out;
  }

  function failureReasons(e) {
    var out = [];
    if (e.overBudget) out.push({ code: "over_budget", n: e.overBudgetBy });
    if (e.overWalk) out.push({ code: "over_walk", n: e.overWalkBy });
    if (e.overService) out.push({ code: "outside_service" });
    return out;
  }

  function penalty(e) {
    var count = (e.overBudget ? 1 : 0) + (e.overWalk ? 1 : 0) + (e.overService ? 1 : 0);
    return count * 100000 + e.overWalkBy + e.overBudgetBy * 10 + e.serviceGap * 5;
  }

  /* Main planner entry. form = {from, to, time, profile, budget, maxWalk, priority}. */
  function plan(data, form) {
    form = form || {};
    var result = {
      status: "missing", missing: [], trip: null, options: [], totalOptions: 0, totalValid: 0,
      highlights: null, failure: null, request: null
    };
    if (!form.from || !findStop(data, form.from)) result.missing.push("from");
    if (!form.to || !findStop(data, form.to)) result.missing.push("to");
    if (result.missing.length) return result;
    if (form.from === form.to) {
      result.status = "same";
      return result;
    }
    var timeMin = timeToMinutes(form.time);
    if (timeMin === null) {
      result.status = "bad-time";
      return result;
    }
    var profileId = data.profiles[form.profile] ? form.profile : "student";
    var profile = data.profiles[profileId];
    var maxWalk = (typeof form.maxWalk === "number" && isFinite(form.maxWalk) && form.maxWalk >= 0)
      ? form.maxWalk : profile.defaultMaxWalk;
    var budget = null;
    if (form.budget !== null && form.budget !== undefined && form.budget !== "") {
      var b = Number(form.budget);
      if (isFinite(b) && b >= 0) budget = b;
    }
    var priority = PRIORITIES.indexOf(form.priority) !== -1 ? form.priority : null;
    result.request = {
      from: form.from, to: form.to, time: minutesToTime(timeMin), profile: profileId,
      budget: budget, maxWalk: maxWalk, priority: priority
    };
    var trip = findTrip(data, form.from, form.to);
    if (!trip) {
      result.status = "no-trip";
      return result;
    }
    result.trip = trip;
    result.totalOptions = trip.options.length;
    var ranking = buildRanking(profile, priority);
    var evaluated = trip.options.map(function (option) {
      return env(option, timeMin, budget, maxWalk);
    });
    var valid = evaluated.filter(function (e) { return !e.overBudget && !e.overWalk && !e.overService; });
    result.totalValid = valid.length;

    if (!valid.length) {
      var byPenalty = evaluated.slice().sort(function (a, b) {
        return penalty(a) - penalty(b) || a.option.minutes - b.option.minutes;
      });
      var closest = byPenalty[0];
      closest.tags = ["closest"];
      closest.why = failureReasons(closest);
      result.status = "failure";
      result.failure = {
        budgetOver: evaluated.filter(function (e) { return e.overBudget; }).length,
        walkingOver: evaluated.filter(function (e) { return e.overWalk; }).length,
        serviceOver: evaluated.filter(function (e) { return e.overService; }).length,
        budget: budget,
        maxWalk: maxWalk,
        time: minutesToTime(timeMin),
        closest: closest
      };
      return result;
    }

    valid.sort(function (a, b) { return compareRanked(a, b, ranking); });
    valid.forEach(function (e, i) { e.rank = i + 1; });

    var cheapest = valid.slice().sort(function (a, b) {
      return (a.option.fare - b.option.fare) || (a.option.minutes - b.option.minutes) || a.option.id.localeCompare(b.option.id);
    })[0];
    var fastest = valid.slice().sort(function (a, b) {
      return (a.option.minutes - b.option.minutes) || (a.option.fare - b.option.fare) || a.option.id.localeCompare(b.option.id);
    })[0];
    var leastWalking = valid.slice().sort(function (a, b) {
      return (a.option.walkingMeters - b.option.walkingMeters) || (a.option.minutes - b.option.minutes) || a.option.id.localeCompare(b.option.id);
    })[0];
    result.highlights = {
      cheapest: { id: cheapest.option.id, fare: cheapest.option.fare, minutes: cheapest.option.minutes },
      fastest: { id: fastest.option.id, minutes: fastest.option.minutes, fare: fastest.option.fare },
      leastWalking: { id: leastWalking.option.id, walkingMeters: leastWalking.option.walkingMeters }
    };

    var top = valid.slice(0, 3);
    top.forEach(function (e, index) {
      if (index === 0) e.tags.push("recommended");
      if (e.option.id === cheapest.option.id) e.tags.push("cheapest");
      if (e.option.id === fastest.option.id) e.tags.push("fastest");
      if (e.option.id === leastWalking.option.id) e.tags.push("least_walking");
      e.why = whyReasons(e, top[index + 1] || null, index, valid.length);
    });
    result.status = "ok";
    result.options = top;
    return result;
  }

  /* Remove e-mail addresses and long digit runs before any text leaves the page. */
  function sanitizeText(text) {
    return String(text || "")
      .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, " ")
      .replace(/\+?\d[\d\s-]{7,}\d/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 300);
  }

  var PROFILE_WORDS = {
    student: ["student", "students", "studying", "school", "college student", "छात्र", "छात्रा", "विद्यार्थी", "विद्यार्थिनी"],
    elderly: ["elderly", "senior", "senior citizen", "old person", "aged", "बुज़ुर्ग", "बुजुर्ग", "वृद्ध", "ज्येष्ठ", "ज्येष्ठ नागरिक"],
    wheelchair: ["wheelchair", "wheel chair", "divyang", "disabled", "व्हीलचेयर", "व्हीलचेअर", "दिव्यांग"],
    tourist: ["tourist", "visitor", "new to city", "newcomer", "new to the city", "पर्यटक", "नए", "नवीन"]
  };

  function firstWordMatch(lower, words) {
    for (var i = 0; i < words.length; i++) {
      if (lower.indexOf(words[i]) !== -1) return words[i];
    }
    return null;
  }

  function parseKeywords(text, data) {
    var lower = String(text || "").toLowerCase();
    var fields = { from: null, to: null, time: null, profile: null, budget: null, maxWalk: null, priority: null };

    // Stops and aliases (English, Hindi, Marathi).
    var matches = [];
    data.stops.forEach(function (stop) {
      var names = [stop.name, stop.nameHi, stop.nameMr].concat(stop.aliases || []);
      var best = -1;
      names.forEach(function (name) {
        if (!name) return;
        var at = lower.indexOf(name.toLowerCase());
        if (at !== -1 && (best === -1 || at < best)) best = at;
      });
      if (best !== -1) matches.push({ id: stop.id, index: best });
    });
    matches.sort(function (a, b) { return a.index - b.index; });
    var seen = {};
    var ordered = [];
    matches.forEach(function (m) {
      if (!seen[m.id]) { seen[m.id] = true; ordered.push(m); }
    });
    if (ordered.length >= 2) {
      fields.from = ordered[0].id;
      fields.to = ordered[1].id;
    } else if (ordered.length === 1) {
      var single = ordered[0].id;
      var hasTo = /(\bto\b|\breach\b|\bjaana\b|\bjana\b|\bjayche\b|\bjaycha\b|जाना|जाने|जायचे|जायचं|जाण्यासाठी|पोहोच|\btak\b|तक|पर्यंत)/.test(lower);
      var hasFrom = /(\bfrom\b|\bse\b|से |पासून|कडून|\bते\b)/.test(lower);
      if (hasTo && !hasFrom) fields.to = single;
      else if (hasFrom && !hasTo) fields.from = single;
      else fields.to = single;
    }

    // Profile.
    for (var p = 0; p < PROFILE_IDS.length; p++) {
      if (firstWordMatch(lower, PROFILE_WORDS[PROFILE_IDS[p]])) {
        fields.profile = PROFILE_IDS[p];
        break;
      }
    }

    // Time: 09:00, 9.30, 9 am, 5 pm, 9 बजे, 9 वाजता.
    var tm = lower.match(/\b(\d{1,2})[:.](\d{2})\s*(am|pm|a\.m\.|p\.m\.)?/);
    if (tm) {
      var h = Number(tm[1]), mi = Number(tm[2]);
      var ap = tm[3] ? tm[3].replace(/\./g, "") : "";
      if (h <= 23 && mi <= 59) {
        if (ap === "pm" && h < 12) h += 12;
        if (ap === "am" && h === 12) h = 0;
        fields.time = pad2(h) + ":" + pad2(mi);
      }
    } else {
      tm = lower.match(/\b(\d{1,2})\s*(am|pm)\b/);
      if (tm) {
        var h2 = Number(tm[1]);
        if (h2 <= 12) {
          if (tm[2] === "pm" && h2 < 12) h2 += 12;
          if (tm[2] === "am" && h2 === 12) h2 = 0;
          fields.time = pad2(h2) + ":00";
        }
      } else {
        tm = lower.match(/\b(\d{1,2})\s*(?:बजे|वाजता|o'?clock)(?![\u0900-\u097F])/);
        if (tm) {
          var h3 = Number(tm[1]);
          if (h3 <= 23) {
            if (h3 >= 1 && h3 <= 6) h3 += 12;
            fields.time = pad2(h3) + ":00";
          }
        }
      }
    }

    // Budget.
    var bm = lower.match(/(?:₹|rs\.?\s*|inr\s*|rupees?\s*|budget\s*(?:is|of|=|:)?\s*|बजट\s*(?:है)?\s*|बजेट\s*)\s*(\d+(?:\.\d+)?)/);
    if (!bm) bm = lower.match(/(\d+(?:\.\d+)?)\s*(?:₹|rs\.?\b|rupees?\b|रुपये|रुपय|रु\.?\b)/);
    if (bm) fields.budget = Number(bm[1]);

    // Maximum walking.
    var wm = lower.match(/(\d{2,4})\s*(?:m\b|metres?\b|meters?\b|मीटर|\bमी\b)/);
    if (!wm) wm = lower.match(/(?:walk|paidal|पैदल|चलना|चल सकता|चालणे|चालू शकतो)[^0-9]{0,18}(\d{2,4})/);
    if (wm) fields.maxWalk = Number(wm[1]);

    // Follow-up preferences: "less walking", "cheaper", "faster" (3 languages).
    if (/(less walk|less walking|walk less|less walk|kam paidal|kam chal|कम पैदल|कम चलना|कम चल|पैदल कम|कमी चाल|कमी पायी|पायी कम)/.test(lower)) {
      fields.priority = "walking";
    } else if (/(cheaper|cheap|sasta|saste|sasti|kam paisa|सस्ता|सस्ते|स्वस्त|कम किराया|किराया कम|कमी भाडे|भाडे कम)/.test(lower)) {
      fields.priority = "fare";
    } else if (/(faster|fast|jaldi|quick|जल्दी|जल्द|तेज़|त्वरित|वेगाने|लवकर)/.test(lower)) {
      fields.priority = "time";
    }

    return { fields: fields };
  }

  /* Validate fields that came from Gemini (or any outside source). */
  function validateAiFields(raw, data) {
    var fields = { from: null, to: null, time: null, profile: null, budget: null, maxWalk: null, priority: null };
    if (!raw || typeof raw !== "object") return fields;
    if (typeof raw.from === "string" && findStop(data, raw.from)) fields.from = raw.from;
    if (typeof raw.to === "string" && findStop(data, raw.to)) fields.to = raw.to;
    if (typeof raw.time === "string") {
      var m = raw.time.trim().match(/^(\d{1,2}):(\d{2})$/);
      if (m && Number(m[1]) <= 23 && Number(m[2]) <= 59) fields.time = pad2(Number(m[1])) + ":" + m[2];
    }
    if (typeof raw.profile === "string" && data.profiles[raw.profile]) fields.profile = raw.profile;
    var b = raw.budget;
    if (b !== null && b !== undefined && b !== "" && isFinite(Number(b)) && Number(b) >= 0) fields.budget = Number(b);
    var w = raw.max_walk !== undefined && raw.max_walk !== null ? raw.max_walk : raw.maxWalk;
    if (w !== null && w !== undefined && w !== "" && isFinite(Number(w)) && Number(w) >= 0) fields.maxWalk = Number(w);
    if (typeof raw.priority === "string" && PRIORITIES.indexOf(raw.priority) !== -1) fields.priority = raw.priority;
    return fields;
  }

  window.APNAROUTE_PLANNER = {
    PRIORITIES: PRIORITIES,
    PROFILE_IDS: PROFILE_IDS,
    timeToMinutes: timeToMinutes,
    minutesToTime: minutesToTime,
    findStop: findStop,
    findTrip: findTrip,
    nextDeparture: nextDeparture,
    plan: plan,
    parseKeywords: parseKeywords,
    validateAiFields: validateAiFields,
    sanitizeText: sanitizeText
  };
})();

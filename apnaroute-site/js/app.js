/* ApnaRoute front end: plan, book (demo), travel, feedback, My Trips, help.
 * Plain JavaScript. No libraries. All user records stay in this browser.
 */
(function () {
  "use strict";

  var DATA = window.APNAROUTE_DATA;
  var I18N = window.APNAROUTE_I18N;
  var PLANNER = window.APNAROUTE_PLANNER;
  var STORE = window.APNAROUTE_STORE;
  if (!DATA || !I18N || !PLANNER || !STORE) return;

  var STORAGE_KEY = STORE.KEYS.settings;
  var LANGS = ["en", "hi", "mr"];
  var VIEWS = ["plan", "travel", "trips", "help", "feedback"];
  var PRIORITY_LABEL = { walking: "priorityWalking", fare: "priorityFare", time: "priorityTime" };
  var REASON_LABEL = {
    over_budget: "overBudgetTag",
    over_walk: "overWalkTag",
    outside_service: "outsideServiceTag"
  };
  var BUS_SVG = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><rect x="3" y="4" width="18" height="13" rx="2" fill="currentColor"></rect><rect x="6" y="7" width="5" height="4" fill="#ffffff"></rect><rect x="13" y="7" width="5" height="4" fill="#ffffff"></rect><circle cx="7" cy="19" r="2" fill="currentColor"></circle><circle cx="17" cy="19" r="2" fill="currentColor"></circle></svg>';

  var settings = loadSettings();
  var state = {
    planResult: null,
    nlInfo: null,
    priority: null,
    selectedOptionId: null,
    lastTicketId: null,
    lastFeedback: null,
    completion: null,
    travelTimer: null,
    travelSim: 0
  };

  function $(id) {
    return document.getElementById(id);
  }
  function byId(id) {
    return document.getElementById(id);
  }
  function pad2(n) {
    return (n < 10 ? "0" : "") + n;
  }
  function esc(value) {
    return String(value === null || value === undefined ? "" : value)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  /* ---------- Settings and language ---------- */

  function loadSettings() {
    var defaults = { lang: "en", largeText: false, highContrast: false };
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaults;
      var saved = JSON.parse(raw);
      if (LANGS.indexOf(saved.lang) === -1) saved.lang = defaults.lang;
      return { lang: saved.lang, largeText: !!saved.largeText, highContrast: !!saved.highContrast };
    } catch (err) {
      return defaults;
    }
  }

  function saveSettings() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch (err) {
      /* Storage can be blocked. The page still works for this view. */
    }
  }

  function lookup(dict, key) {
    if (!dict) return undefined;
    if (Object.prototype.hasOwnProperty.call(dict, key) && typeof dict[key] === "string") return dict[key];
    return key.split(".").reduce(function (obj, part) {
      return obj && Object.prototype.hasOwnProperty.call(obj, part) ? obj[part] : undefined;
    }, dict);
  }

  function t(key, vars) {
    var value = lookup(I18N[settings.lang], key);
    if (typeof value !== "string") value = lookup(I18N.en, key);
    if (typeof value !== "string") return key;
    if (vars) {
      Object.keys(vars).forEach(function (name) {
        value = value.split("{" + name + "}").join(String(vars[name]));
      });
    }
    return value;
  }

  function locale() {
    if (settings.lang === "hi") return "hi-IN";
    if (settings.lang === "mr") return "mr-IN";
    return "en-IN";
  }

  function formatDateTime(iso) {
    try {
      return new Date(iso).toLocaleString(locale(), { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
    } catch (err) {
      return String(iso || "").slice(0, 16).replace("T", " ");
    }
  }

  function formatDateOnly(value) {
    try {
      var d = value instanceof Date ? value : new Date(String(value) + "T00:00:00");
      return d.toLocaleDateString(locale(), { day: "2-digit", month: "short", year: "numeric" });
    } catch (err) {
      return String(value);
    }
  }

  function isoDate(d) {
    return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
  }

  function addDays(d, days) {
    var x = new Date(d.getTime());
    x.setDate(x.getDate() + days);
    return x;
  }

  /* ---------- Data lookups and labels ---------- */

  function stopName(stop) {
    if (!stop) return "";
    if (settings.lang === "hi" && stop.nameHi) return stop.nameHi;
    if (settings.lang === "mr" && stop.nameMr) return stop.nameMr;
    return stop.name;
  }

  function stopNameById(id) {
    return stopName(PLANNER.findStop(DATA, id)) || String(id);
  }

  function areaName(area) {
    if (!area) return "";
    if (settings.lang === "hi" && area.nameHi) return area.nameHi;
    if (settings.lang === "mr" && area.nameMr) return area.nameMr;
    return area.name;
  }

  function wheelchairText(value) {
    if (value === "yes") return t("wcYes");
    if (value === "no") return t("wcNo");
    return t("wcUnknown");
  }

  function wheelchairTag(value) {
    if (value === "yes") return '<span class="tag tag-ok">' + esc(t("tagAccessible")) + "</span>";
    if (value === "no") return '<span class="tag tag-no">' + esc(t("tagNotAccessible")) + "</span>";
    return '<span class="tag tag-warn">' + esc(t("tagAccessUnknown")) + "</span>";
  }

  function crowdText(crowd) {
    if (crowd === "Low") return t("crowdLow");
    if (crowd === "High") return t("crowdHigh");
    return t("crowdMedium");
  }

  function demoTagHtml() {
    return '<span class="tag tag-demo">' + esc(t("demoTag")) + "</span>";
  }

  function modeSummary(option) {
    var parts = [];
    option.legs.forEach(function (leg) {
      if (leg.mode === "walk") parts.push(t("modeWalk"));
      else if (leg.mode === "bus") parts.push(leg.route + " " + t("modeBus"));
      else if (leg.mode === "shared_auto") parts.push(leg.route + " " + t("modeAuto"));
    });
    return parts.join(" + ");
  }

  function legsSummary(option) {
    return option.legs.map(function (leg) {
      if (leg.mode === "walk") {
        return t("legWalk", { m: leg.meters, n: leg.minutes });
      }
      var key = leg.mode === "bus" ? "legRideBus" : "legRideAuto";
      return t(key, { route: leg.route, from: stopNameById(leg.from), to: stopNameById(leg.to), n: leg.minutes, f: leg.fare });
    });
  }

  function reasonText(reason) {
    if (REASON_LABEL[reason.code]) return t(REASON_LABEL[reason.code], { n: reason.n });
    return t("reason." + reason.code, { n: reason.n });
  }

  function findOptionContext(optionId) {
    for (var i = 0; i < DATA.trips.length; i++) {
      var trip = DATA.trips[i];
      for (var j = 0; j < trip.options.length; j++) {
        if (trip.options[j].id === optionId) return { trip: trip, option: trip.options[j] };
      }
    }
    return null;
  }

  function findTicket(id) {
    var list = STORE.getList("tickets");
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  /* ---------- Static controls: toggles, language, selects ---------- */

  function populateStops() {
    [$("from"), $("to")].forEach(function (select) {
      var current = select.value;
      select.innerHTML = "";
      var placeholder = document.createElement("option");
      placeholder.value = "";
      placeholder.textContent = t("chooseStop");
      select.appendChild(placeholder);
      DATA.stops.forEach(function (stop) {
        var opt = document.createElement("option");
        opt.value = stop.id;
        opt.textContent = stop.name;
        select.appendChild(opt);
      });
      select.value = current;
    });
  }

  function populateProfiles() {
    var select = $("profile");
    var current = select.value;
    select.innerHTML = "";
    Object.keys(DATA.profiles).forEach(function (id) {
      var opt = document.createElement("option");
      opt.value = id;
      opt.textContent = t("profiles." + id);
      select.appendChild(opt);
    });
    select.value = current && DATA.profiles[current] ? current : "student";
  }

  function updateProfileHint() {
    var profile = DATA.profiles[$("profile").value];
    if (!profile) return;
    $("profile-hint").textContent = t("profileHint", { m: profile.defaultMaxWalk });
  }

  function onProfileChange() {
    var profile = DATA.profiles[$("profile").value];
    if (!profile) return;
    $("max-walk").value = String(profile.defaultMaxWalk);
    updateProfileHint();
  }

  function populateAreas() {
    var select = $("area-select");
    var current = select.value;
    select.innerHTML = "";
    DATA.areas.forEach(function (area) {
      var opt = document.createElement("option");
      opt.value = area.id;
      opt.textContent = areaName(area);
      select.appendChild(opt);
    });
    if (current && DATA.areas.some(function (a) { return a.id === current; })) select.value = current;
  }

  function applyLanguage() {
    document.documentElement.lang = settings.lang;
    document.title = t("pageTitle");
    document.querySelectorAll("[data-i18n]").forEach(function (el) {
      el.textContent = t(el.getAttribute("data-i18n"));
    });
    document.querySelectorAll("[data-i18n-aria]").forEach(function (el) {
      el.setAttribute("aria-label", t(el.getAttribute("data-i18n-aria")));
    });
    document.querySelectorAll("[data-i18n-placeholder]").forEach(function (el) {
      el.setAttribute("placeholder", t(el.getAttribute("data-i18n-placeholder")));
    });
    document.querySelectorAll(".lang-btn").forEach(function (btn) {
      btn.setAttribute("aria-pressed", btn.getAttribute("data-lang") === settings.lang ? "true" : "false");
    });
    populateStops();
    populateProfiles();
    populateAreas();
    updateProfileHint();
    updatePriorityNote();
    renderAreaStops();
    renderResults();
    renderBooking();
    renderTicket();
    populateFeedbackTrips();
    if (state.lastFeedback) renderConfirmation(state.lastFeedback.record, state.lastFeedback.danger);
    renderTrips();
    var currentView = viewFromHash();
    if (currentView === "travel") {
      if (state.completion) renderCompletion();
      else renderTravel();
    }
  }

  function applyDisplay() {
    var root = document.documentElement;
    root.classList.toggle("large-text", settings.largeText);
    root.classList.toggle("high-contrast", settings.highContrast);
    $("btn-large-text").setAttribute("aria-pressed", settings.largeText ? "true" : "false");
    $("btn-contrast").setAttribute("aria-pressed", settings.highContrast ? "true" : "false");
  }

  /* ---------- Form messages ---------- */

  function clearMessages() {
    ["form-error", "form-status"].forEach(function (id) {
      var el = $(id);
      el.hidden = true;
      el.textContent = "";
    });
  }

  function showError(message, field) {
    var box = $("form-error");
    $("form-status").hidden = true;
    box.textContent = message;
    box.hidden = false;
    if (field && field.focus) field.focus();
  }

  function showStatus(message) {
    var box = $("form-status");
    $("form-error").hidden = true;
    box.textContent = message;
    box.hidden = false;
  }

  /* ---------- Natural-language input: Gemini with keyword fallback ---------- */

  function currentFormValues() {
    return {
      from: $("from").value || null,
      to: $("to").value || null,
      time: $("time").value || null,
      profile: $("profile").value || null,
      budget: $("budget").value.trim() === "" ? null : Number($("budget").value),
      max_walk: $("max-walk").value.trim() === "" ? null : Number($("max-walk").value),
      priority: state.priority
    };
  }

  function allFieldsNull(fields) {
    return Object.keys(fields).every(function (k) { return fields[k] === null || fields[k] === undefined; });
  }

  function keywordParse(text) {
    return { fields: PLANNER.parseKeywords(text, DATA).fields, source: "keywords" };
  }

  function requestGeminiParse(text) {
    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, 13500);
    return fetch("/api/understand", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: text, current: currentFormValues() }),
      signal: controller.signal
    }).then(function (res) {
      clearTimeout(timer);
      if (!res.ok) throw new Error("bad status");
      return res.json();
    }).then(function (json) {
      if (!json || !json.ok || !json.data) throw new Error("no data");
      // Keyword matches are exact and win; Gemini fills the fields that keywords missed.
      var ai = PLANNER.validateAiFields(json.data, DATA);
      var kw = keywordParse(text).fields;
      var fields = {};
      var aiUsed = false;
      Object.keys(ai).forEach(function (key) {
        if (kw[key] !== null && kw[key] !== undefined) fields[key] = kw[key];
        else if (ai[key] !== null && ai[key] !== undefined) { fields[key] = ai[key]; aiUsed = true; }
        else fields[key] = null;
      });
      if (aiUsed) return { fields: fields, source: "gemini" };
      if (!allFieldsNull(fields)) return { fields: fields, source: "keywords" };
      return { fields: fields, source: "keywords" };
    }).catch(function (err) {
      clearTimeout(timer);
      return keywordParse(text);
    });
  }

  function parseText(text) {
    var sanitized = PLANNER.sanitizeText(text);
    var httpPage = window.location.protocol === "http:" || window.location.protocol === "https:";
    if (!httpPage || typeof fetch !== "function" || typeof AbortController !== "function") {
      return Promise.resolve(keywordParse(sanitized));
    }
    return requestGeminiParse(sanitized);
  }

  function updatePriorityNote() {
    var note = $("priority-note");
    if (!state.priority) {
      note.hidden = true;
      $("priority-text").textContent = "";
      return;
    }
    note.hidden = false;
    $("priority-text").textContent = t(PRIORITY_LABEL[state.priority]);
  }

  function applyParsed(fields, source) {
    var filled = [];
    if (fields.from && PLANNER.findStop(DATA, fields.from)) {
      $("from").value = fields.from;
      filled.push(t("from") + ": " + stopNameById(fields.from));
    }
    if (fields.to && PLANNER.findStop(DATA, fields.to)) {
      $("to").value = fields.to;
      filled.push(t("to") + ": " + stopNameById(fields.to));
    }
    if (fields.profile && DATA.profiles[fields.profile]) {
      $("profile").value = fields.profile;
      if (fields.maxWalk === null || fields.maxWalk === undefined) {
        $("max-walk").value = String(DATA.profiles[fields.profile].defaultMaxWalk);
      }
      updateProfileHint();
      filled.push(t("profiles." + fields.profile));
    }
    if (fields.time) {
      $("time").value = fields.time;
      filled.push(t("time") + ": " + fields.time);
    }
    if (fields.budget !== null && fields.budget !== undefined) {
      $("budget").value = String(fields.budget);
      filled.push(t("budgetShort") + ": ₹" + fields.budget);
    }
    if (fields.maxWalk !== null && fields.maxWalk !== undefined) {
      $("max-walk").value = String(fields.maxWalk);
      filled.push(t("maxWalkShort") + ": " + fields.maxWalk + " m");
    }
    state.priority = fields.priority || null;
    if (state.priority) filled.push(t(PRIORITY_LABEL[state.priority]));
    updatePriorityNote();
    state.nlInfo = filled.length ? { source: source, filled: filled } : null;
  }

  function nlNoteHtml() {
    if (!state.nlInfo) return "";
    var text = state.nlInfo.source === "gemini" ? t("nlSourceGemini") : t("nlSourceKeywords");
    if (state.nlInfo.filled.length) text += " " + t("nlUnderstood") + " " + state.nlInfo.filled.join(", ") + ".";
    return '<p class="note nl-note">' + esc(text) + "</p>";
  }

  /* ---------- Plan results ---------- */

  function readForm() {
    var from = $("from"), to = $("to"), time = $("time"), maxWalk = $("max-walk"), budget = $("budget");
    if (!from.value) { showError(t("errFrom"), from); return null; }
    if (!to.value) { showError(t("errTo"), to); return null; }
    if (from.value === to.value) { showError(t("errSame"), to); return null; }
    if (PLANNER.timeToMinutes(time.value) === null) { showError(t("errTime"), time); return null; }
    var walkValue = maxWalk.value.trim() === "" ? 0 : Number(maxWalk.value);
    if (!isFinite(walkValue) || walkValue < 0) { showError(t("errWalk"), maxWalk); return null; }
    var budgetValue = null;
    if (budget.value.trim() !== "") {
      budgetValue = Number(budget.value);
      if (!isFinite(budgetValue) || budgetValue < 0) { showError(t("errBudget"), budget); return null; }
    }
    return {
      from: from.value, to: to.value, time: time.value, profile: $("profile").value,
      budget: budgetValue, maxWalk: walkValue, priority: state.priority
    };
  }

  function submitPlan(options) {
    options = options || {};
    clearMessages();
    var form = readForm();
    if (!form) {
      state.planResult = null;
      state.selectedOptionId = null;
      state.lastTicketId = null;
      renderResults();
      renderBooking();
      renderTicket();
      return;
    }
    state.planResult = PLANNER.plan(DATA, form);
    state.selectedOptionId = null;
    state.lastTicketId = null;
    renderResults();
    renderBooking();
    renderTicket();
    if (options.focus !== false) {
      var target = byId("results").querySelector("h2");
      if (target) {
        target.setAttribute("tabindex", "-1");
        target.focus();
      }
      if (byId("results").scrollIntoView) byId("results").scrollIntoView({ block: "start" });
    }
  }

  function onPlanSubmit(event) {
    event.preventDefault();
    clearMessages();
    var text = $("nl-text").value.trim();
    if (!text) {
      state.priority = null;
      state.nlInfo = null;
      updatePriorityNote();
      submitPlan();
      return;
    }
    var box = $("form-status");
    box.textContent = t("nlChecking");
    box.hidden = false;
    parseText(text).then(function (parsed) {
      clearMessages();
      applyParsed(parsed.fields, parsed.source);
      var any = !allFieldsNull(parsed.fields);
      if (any && !state.nlInfo) state.nlInfo = { source: parsed.source, filled: [] };
      submitPlan({ focus: true });
      if (!any && byId("form-error").hidden) showStatus(t("nlNone"));
    });
  }

  function cardHtml(entry, opts) {
    opts = opts || {};
    var option = entry.option;
    var r = state.planResult;
    var fromId = r.request ? r.request.from : r.trip.from;
    var toId = r.request ? r.request.to : r.trip.to;
    var closest = entry.tags.indexOf("closest") !== -1;
    var title = closest ? t("closestOption") : t("optionLabel", { n: entry.rank || 1 }) + ": " + modeSummary(option);
    var tags = demoTagHtml();
    if (entry.tags.indexOf("recommended") !== -1) tags += '<span class="tag tag-plain">' + esc(t("tagRecommended")) + "</span>";
    if (entry.tags.indexOf("cheapest") !== -1) tags += '<span class="tag tag-plain">' + esc(t("tagCheapest")) + "</span>";
    if (entry.tags.indexOf("fastest") !== -1) tags += '<span class="tag tag-plain">' + esc(t("tagFastest")) + "</span>";
    if (entry.tags.indexOf("least_walking") !== -1) tags += '<span class="tag tag-plain">' + esc(t("tagLeastWalking")) + "</span>";
    tags += wheelchairTag(option.wheelchair);
    if (closest) {
      if (entry.overBudget) tags += '<span class="tag tag-no">' + esc(t("overBudgetTag", { n: entry.overBudgetBy })) + "</span>";
      if (entry.overWalk) tags += '<span class="tag tag-no">' + esc(t("overWalkTag", { n: entry.overWalkBy })) + "</span>";
      if (entry.overService) tags += '<span class="tag tag-no">' + esc(t("outsideServiceTag")) + "</span>";
    }
    var timeValue;
    if (entry.overService) {
      timeValue = esc(t("timeMinValue", { n: option.minutes })) + " (" + esc(t("outsideServiceTag")) + ")";
    } else {
      timeValue = esc(t("timeMinValue", { n: option.minutes })) + " (" + esc(t("timeRange", { dep: entry.depart, arr: entry.arrive })) + ")";
    }
    var whyList = entry.why.map(function (reason) {
      return "<li>" + esc(reasonText(reason)) + "</li>";
    }).join("");
    var directions = option.directions.map(function (step) { return "<li>" + esc(step) + "</li>"; }).join("");
    var legs = legsSummary(option).map(function (line) { return "<li>" + esc(line) + "</li>"; }).join("");
    var selected = state.selectedOptionId === option.id;
    return '<article class="result-card' + (selected ? " is-selected" : "") + '" aria-labelledby="opt-' + esc(option.id) + '-title">' +
      '<div class="card-head"><h3 id="opt-' + esc(option.id) + '-title">' + esc(title) + "</h3></div>" +
      '<div class="tag-list">' + tags + "</div>" +
      '<dl class="facts">' +
      "<div><dt>" + esc(t("factTime")) + "</dt><dd>" + timeValue + "</dd></div>" +
      "<div><dt>" + esc(t("factFare")) + "</dt><dd>₹" + esc(option.fare) + "</dd></div>" +
      "<div><dt>" + esc(t("factWalking")) + "</dt><dd>" + esc(t("walkingValue", { m: option.walkingMeters })) + "</dd></div>" +
      "<div><dt>" + esc(t("factTransfers")) + "</dt><dd>" + esc(option.transfers) + "</dd></div>" +
      "<div><dt>" + esc(t("factCrowd")) + "</dt><dd>" + esc(crowdText(option.crowd)) + "</dd></div>" +
      "<div><dt>" + esc(t("factWheelchair")) + "</dt><dd>" + esc(wheelchairText(option.wheelchair)) + "</dd></div>" +
      "</dl>" +
      '<div class="why"><strong>' + esc(t("whyLabel")) + "</strong><ul>" + whyList + "</ul></div>" +
      "<details><summary>" + esc(t("detailsSummary")) + '</summary><ol class="directions">' + directions +
      '</ol><ul class="leg-list">' + legs + "</ul></details>" +
      '<button type="button" class="btn ' + (selected ? "btn-secondary" : "btn-primary") + ' select-option" data-option-id="' + esc(option.id) + '" aria-pressed="' + (selected ? "true" : "false") + '">' +
      esc(selected ? t("selectedLabel") : t("selectJourney")) + "</button>" +
      "</article>";
  }

  function renderResults() {
    var root = $("results");
    var r = state.planResult;
    if (!r) {
      root.innerHTML = "";
      return;
    }
    if (r.status === "missing" || r.status === "same" || r.status === "bad-time") {
      root.innerHTML = "";
      return;
    }
    if (r.status === "no-trip") {
      var choices = DATA.trips.map(function (trip) {
        return '<button type="button" class="btn btn-secondary btn-small trip-choice" data-trip-from="' + esc(trip.from) + '" data-trip-to="' + esc(trip.to) + '">' +
          esc(stopNameById(trip.from) + " → " + stopNameById(trip.to)) + "</button>";
      }).join("");
      root.innerHTML = '<div class="panel info-panel">' +
        '<h2 tabindex="-1">' + esc(t("tripNotFoundHeading")) + "</h2>" +
        "<p>" + esc(t("tripNotFoundText")) + "</p>" +
        '<div class="trip-choices">' + choices + "</div></div>" +
        nlNoteHtml();
      return;
    }
    var fromName = stopNameById(r.request.from);
    var toName = stopNameById(r.request.to);
    if (r.status === "failure") {
      var f = r.failure;
      var lines = [];
      if (f.budgetOver > 0) lines.push("<li>" + esc(t("failureBudgetLine", { n: f.budgetOver })) + "</li>");
      if (f.walkingOver > 0) lines.push("<li>" + esc(t("failureWalkLine", { n: f.walkingOver })) + "</li>");
      if (f.serviceOver > 0) lines.push("<li>" + esc(t("failureServiceLine", { n: f.serviceOver })) + "</li>");
      root.innerHTML = nlNoteHtml() +
        '<div class="failure-panel">' +
        '<h2 tabindex="-1">' + esc(t("failureHeading")) + "</h2>" +
        "<p>" + esc(t("resultsFor", { from: fromName, to: toName })) + " " + esc(t("time")) + ": " + esc(r.request.time) + "</p>" +
        "<ul>" + lines.join("") + "</ul></div>" +
        cardHtml(f.closest, { closest: true }) +
        '<p class="note">' + esc(t("estimateNote")) + "</p>";
      return;
    }
    var cards = r.options.map(function (entry) { return cardHtml(entry, {}); }).join("");
    root.innerHTML = '<div class="results-head"><h2 tabindex="-1">' + esc(t("resultsHeading")) + "</h2>" + demoTagHtml() + "</div>" +
      '<p class="results-meta">' + esc(t("resultsFor", { from: fromName, to: toName })) + " " +
      esc(t("resultsCount", { shown: r.options.length, valid: r.totalValid })) + " " +
      esc(t("time")) + ": " + esc(r.request.time) + "</p>" +
      nlNoteHtml() + cards +
      '<p class="note">' + esc(t("estimateNote")) + "</p>";
  }

  function findEntry(optionId) {
    var r = state.planResult;
    if (!r) return null;
    var i;
    for (i = 0; i < r.options.length; i++) if (r.options[i].option.id === optionId) return r.options[i];
    if (r.failure && r.failure.closest && r.failure.closest.option.id === optionId) return r.failure.closest;
    return null;
  }

  function onResultsClick(event) {
    var tripBtn = event.target.closest ? event.target.closest(".trip-choice") : null;
    if (tripBtn) {
      $("from").value = tripBtn.getAttribute("data-trip-from");
      $("to").value = tripBtn.getAttribute("data-trip-to");
      submitPlan();
      return;
    }
    var btn = event.target.closest ? event.target.closest(".select-option") : null;
    if (!btn) return;
    state.selectedOptionId = btn.getAttribute("data-option-id");
    state.lastTicketId = null;
    renderResults();
    renderBooking();
    renderTicket();
    var heading = byId("book-heading");
    if (heading) {
      heading.focus();
      if (heading.scrollIntoView) heading.scrollIntoView({ block: "start" });
    }
  }

  /* ---------- Booking (demo ticket and demo pass) ---------- */

  function renderBooking() {
    var root = $("booking");
    root.innerHTML = "";
    if (!state.selectedOptionId || !state.planResult || !state.planResult.trip) return;
    var entry = findEntry(state.selectedOptionId);
    if (!entry) return;
    var option = entry.option;
    var r = state.planResult;
    var passengers = "";
    for (var n = 1; n <= 6; n++) passengers += '<option value="' + n + '">' + n + "</option>";
    root.innerHTML = '<section class="book-panel" aria-labelledby="book-heading">' +
      '<h2 id="book-heading" tabindex="-1">' + esc(t("bookHeading")) + "</h2>" +
      "<p>" + esc(t("bookIntro")) + "</p>" +
      '<p><strong>' + esc(stopNameById(r.request.from) + " → " + stopNameById(r.request.to)) + "</strong> · " +
      esc(modeSummary(option)) + " · " + esc(t("timeMinValue", { n: option.minutes })) + " · ₹" + esc(option.fare) + "</p>" +
      '<div class="book-row">' +
      '<div class="field"><label for="passengers">' + esc(t("passengers")) + '</label><select id="passengers">' + passengers + "</select></div>" +
      '<p class="total-line"><strong>' + esc(t("totalFare")) + ': ₹<span id="booking-total">' + esc(option.fare) + "</span></strong></p>" +
      "</div>" +
      '<p class="note">' + esc(t("noPaymentNote")) + "</p>" +
      '<button type="button" class="btn btn-primary" id="create-ticket">' + esc(t("createTicket")) + "</button>" +
      "</section>";
  }

  function onBookingChange(event) {
    if (event.target && event.target.id === "passengers") {
      var entry = findEntry(state.selectedOptionId);
      if (!entry) return;
      var total = Number(event.target.value) * entry.option.fare;
      var totalEl = byId("booking-total");
      if (totalEl) totalEl.textContent = String(total);
    }
  }

  function onBookingClick(event) {
    if (event.target && event.target.id === "create-ticket") createTicket();
  }

  function createTicket() {
    var r = state.planResult;
    var entry = findEntry(state.selectedOptionId);
    if (!r || !r.trip || !entry) return;
    var option = entry.option;
    var select = byId("passengers");
    var count = select ? Number(select.value) : 1;
    if (!(count >= 1 && count <= 6)) count = 1;
    var now = new Date();
    var ticket = {
      id: STORE.newId("AR-T", now),
      optionId: option.id,
      tripId: r.trip.id,
      fromId: r.trip.from,
      toId: r.trip.to,
      passengers: count,
      unitFare: option.fare,
      totalFare: option.fare * count,
      minutes: option.minutes,
      depart: entry.depart || null,
      arrive: entry.arrive || null,
      createdAt: now.toISOString(),
      status: "not_started"
    };
    var tickets = STORE.getList("tickets");
    tickets.unshift(ticket);
    STORE.setList("tickets", tickets);
    state.lastTicketId = ticket.id;
    renderTicket();
    var heading = byId("ticket-heading");
    if (heading) {
      heading.focus();
      if (heading.scrollIntoView) heading.scrollIntoView({ block: "start" });
    }
  }

  function passValidityText(pass) {
    if (pass.type === "monthly") {
      return t("passValidMonthly", { date: formatDateOnly(pass.validFrom), until: formatDateOnly(pass.validTo) });
    }
    return t("passValidDaily", { date: formatDateOnly(pass.validFrom) });
  }

  function passesForTicket(ticketId) {
    return STORE.getList("passes").filter(function (p) { return p.ticketId === ticketId; });
  }

  function passCardHtml(pass) {
    var ctx = findOptionContext(pass.optionId);
    var journey = ctx ? stopNameById(ctx.trip.from) + " → " + stopNameById(ctx.trip.to) + " (" + modeSummary(ctx.option) + ")" : pass.optionId;
    return '<div class="record-card pass-card">' +
      '<h3 tabindex="-1" class="pass-title">' + esc(t("demoPassHeading")) + " · " + esc(pass.id) + "</h3>" +
      '<div class="tag-list">' + demoTagHtml() + "</div>" +
      '<div class="watermark">' + esc(t("watermark")) + "</div>" +
      '<dl class="facts">' +
      "<div><dt>" + esc(t("passId")) + "</dt><dd>" + esc(pass.id) + "</dd></div>" +
      "<div><dt>" + esc(t("passTypeLabel")) + "</dt><dd>" + esc(pass.type === "monthly" ? t("passMonthly") : t("passDaily")) + "</dd></div>" +
      "<div><dt>" + esc(t("passValid")) + "</dt><dd>" + esc(passValidityText(pass)) + "</dd></div>" +
      "<div><dt>" + esc(t("ticketJourney")) + "</dt><dd>" + esc(journey) + "</dd></div>" +
      "</dl>" +
      '<p class="note">' + esc(t("passNote")) + "</p>" +
      "</div>";
  }

  function ticketCardHtml(ticket) {
    var ctx = findOptionContext(ticket.optionId);
    var fromName = stopNameById(ticket.fromId);
    var toName = stopNameById(ticket.toId);
    var journeyText = fromName + " → " + toName + (ctx ? " (" + modeSummary(ctx.option) + ")" : "");
    return '<div class="ticket-card">' +
      '<h3 id="ticket-heading" tabindex="-1">' + esc(t("ticketHeading")) + " · " + esc(ticket.id) + "</h3>" +
      '<div class="tag-list">' + demoTagHtml() + '<span class="tag tag-plain">' + esc(t("ticketStatusNotStarted")) + "</span></div>" +
      '<div class="watermark">' + esc(t("watermark")) + "</div>" +
      '<dl class="facts">' +
      "<div><dt>" + esc(t("ticketId")) + "</dt><dd>" + esc(ticket.id) + "</dd></div>" +
      "<div><dt>" + esc(t("ticketJourney")) + "</dt><dd>" + esc(journeyText) + "</dd></div>" +
      "<div><dt>" + esc(t("ticketPassengers")) + "</dt><dd>" + esc(ticket.passengers) + "</dd></div>" +
      "<div><dt>" + esc(t("ticketTotal")) + "</dt><dd>₹" + esc(ticket.totalFare) + "</dd></div>" +
      "<div><dt>" + esc(t("ticketDateTime")) + "</dt><dd>" + esc(formatDateTime(ticket.createdAt)) + "</dd></div>" +
      "</dl>" +
      '<p class="note">' + esc(t("ticketNote")) + "</p>" +
      '<div class="ticket-actions">' +
      '<button type="button" class="btn btn-primary start-journey" data-ticket-id="' + esc(ticket.id) + '">' + esc(t("startJourney")) + "</button>" +
      '<a class="btn btn-secondary" href="#/trips">' + esc(t("goMyTrips")) + "</a>" +
      "</div>" +
      '<div class="pass-row">' +
      '<div class="field"><label for="pass-type">' + esc(t("passType")) + '</label><select id="pass-type"><option value="daily">' + esc(t("passDaily")) + '</option><option value="monthly">' + esc(t("passMonthly")) + "</option></select></div>" +
      '<button type="button" class="btn btn-secondary" id="create-pass">' + esc(t("createPass")) + "</button>" +
      "</div>" +
      '<p class="note">' + esc(t("demoPassIntro")) + "</p>" +
      "</div>";
  }

  function renderTicket() {
    var root = $("ticket");
    root.innerHTML = "";
    if (!state.lastTicketId) return;
    var ticket = findTicket(state.lastTicketId);
    if (!ticket) return;
    var passes = passesForTicket(ticket.id);
    root.innerHTML = '<section class="ticket-wrap" aria-label="' + esc(t("ticketHeading")) + '">' +
      ticketCardHtml(ticket) +
      passes.map(passCardHtml).join("") +
      "</section>";
  }

  function onTicketClick(event) {
    var target = event.target;
    if (!target) return;
    if (target.closest && target.closest(".start-journey")) {
      var btn = target.closest(".start-journey");
      startTravel(btn.getAttribute("data-ticket-id"));
      return;
    }
    if (target.id === "create-pass") {
      var ticket = findTicket(state.lastTicketId);
      if (!ticket) return;
      var select = byId("pass-type");
      var type = select && select.value === "monthly" ? "monthly" : "daily";
      var now = new Date();
      var pass = {
        id: STORE.newId("AR-P", now),
        ticketId: ticket.id,
        optionId: ticket.optionId,
        type: type,
        validFrom: isoDate(now),
        validTo: isoDate(type === "monthly" ? addDays(now, 30) : now),
        createdAt: now.toISOString()
      };
      var passes = STORE.getList("passes");
      passes.unshift(pass);
      STORE.setList("passes", passes);
      renderTicket();
      var cards = byId("ticket").querySelectorAll(".pass-title");
      if (cards.length) {
        var first = cards[0];
        first.setAttribute("tabindex", "-1");
        first.focus();
      }
    }
  }

  /* ---------- Travel: steps, simulated tracking, share, emergency ---------- */

  function travelStops(option) {
    var stops = [];
    option.legs.forEach(function (leg) {
      if (!stops.length) stops.push(leg.from);
      else if (stops[stops.length - 1] !== leg.from) stops.push(leg.from);
      if (stops[stops.length - 1] !== leg.to) stops.push(leg.to);
    });
    return stops;
  }

  function stopPosition(frac) {
    return 8 + frac * 84;
  }

  function mapsUrl(stopId) {
    var stop = PLANNER.findStop(DATA, stopId);
    var query = (stop ? stop.name : stopId) + ", Chhatrapati Sambhajinagar, Maharashtra";
    return "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(query);
  }

  function shareText(ticket, option) {
    return t("shareText", {
      from: stopNameById(ticket.fromId), to: stopNameById(ticket.toId),
      ticket: ticket.id, fare: "₹" + ticket.totalFare, arrive: ticket.arrive || "-"
    });
  }

  function emergencyPanelHtml(id, hidden) {
    var links = DATA.emergency.map(function (item) {
      return '<a class="emergency-call" href="tel:' + esc(item.number) + '"><span class="emergency-number">' + esc(item.number) +
        "</span> <span>" + esc(t(item.labelKey)) + "</span></a>";
    }).join("");
    return '<div' + (id ? ' id="' + esc(id) + '"' : "") + ' class="panel emergency-panel"' + (hidden ? " hidden" : "") + ">" +
      "<h2>" + esc(t("emergencyHeading")) + "</h2>" +
      "<p>" + esc(t("emergencyNote")) + "</p>" +
      '<div class="emergency-links">' + links + "</div></div>";
  }

  function startTravel(ticketId) {
    var ticket = findTicket(ticketId);
    if (!ticket) return;
    var ctx = findOptionContext(ticket.optionId);
    if (!ctx) return;
    var totalSteps = ctx.option.directions.length;
    var existing = STORE.getActive();
    var same = existing && existing.ticketId === ticketId;
    var stepIndex = same ? Math.min(existing.stepIndex || 0, totalSteps - 1) : 0;
    var active = {
      ticketId: ticketId, optionId: ticket.optionId, tripId: ticket.tripId,
      stepIndex: stepIndex, sim: same ? Math.min(existing.sim || 0, 1) : 0, startedAt: same ? existing.startedAt : new Date().toISOString()
    };
    STORE.setActive(active);
    state.travelSim = active.sim;
    state.completion = null;
    if (ticket.status !== "completed") {
      ticket.status = "in_progress";
      var tickets = STORE.getList("tickets").map(function (item) { return item.id === ticket.id ? ticket : item; });
      STORE.setList("tickets", tickets);
    }
    if (window.location.hash === "#/travel") renderTravel();
    else window.location.hash = "#/travel";
  }

  function activeContext() {
    var active = STORE.getActive();
    if (!active) return null;
    var ticket = findTicket(active.ticketId);
    if (!ticket) return null;
    var ctx = findOptionContext(active.optionId || ticket.optionId);
    if (!ctx) return null;
    return { active: active, ticket: ticket, option: ctx.option, trip: ctx.trip };
  }

  function stopTravelTimer() {
    if (state.travelTimer) {
      clearInterval(state.travelTimer);
      state.travelTimer = null;
    }
  }

  function startTravelTimer() {
    stopTravelTimer();
    state.travelTimer = setInterval(tickTravel, 1500);
  }

  function tickTravel() {
    if (viewFromHash() !== "travel") {
      stopTravelTimer();
      return;
    }
    var data = activeContext();
    if (!data) {
      stopTravelTimer();
      return;
    }
    var option = data.option;
    var steps = option.directions.length;
    var stepIndex = Math.min(data.active.stepIndex || 0, steps - 1);
    var cap = (stepIndex + 1) / steps;
    var sim = Math.min(cap, (typeof state.travelSim === "number" ? state.travelSim : 0) + 0.03);
    state.travelSim = sim;
    data.active.sim = sim;
    STORE.setActive(data.active);
    updateTrackDom(data, sim);
  }

  function nextStopAt(stops, sim) {
    if (stops.length <= 1) return stops[0];
    return stops[Math.min(stops.length - 1, Math.floor(sim * (stops.length - 1)) + 1)];
  }

  function etaAt(option, sim) {
    return Math.max(0, Math.ceil(option.minutes * (1 - sim)));
  }

  function updateTrackDom(data, sim) {
    var stops = travelStops(data.option);
    var bus = byId("track-bus");
    var fill = byId("track-fill");
    var nextEl = byId("next-stop");
    var etaEl = byId("eta-left");
    if (bus) bus.style.left = stopPosition(sim) + "%";
    if (fill) fill.style.width = (sim * 84) + "%";
    if (nextEl) nextEl.textContent = stopNameById(nextStopAt(stops, sim));
    if (etaEl) etaEl.textContent = t("etaValue", { n: etaAt(data.option, sim) });
  }

  function renderTravel() {
    var root = $("travel-root");
    var data = activeContext();
    if (!data) {
      root.innerHTML = '<h1 id="travel-heading" tabindex="-1">' + esc(t("travelHeading")) + "</h1>" +
        '<p class="panel">' + esc(t("travelNoJourney")) + "</p>" +
        '<p><a class="btn btn-primary" href="#/plan">' + esc(t("backHome")) + "</a></p>";
      stopTravelTimer();
      return;
    }
    var option = data.option;
    var ticket = data.ticket;
    var steps = option.directions.length;
    var stepIndex = Math.min(data.active.stepIndex || 0, steps - 1);
    var sim = Math.min(Math.max(typeof state.travelSim === "number" ? state.travelSim : 0, stepIndex / steps), 1);
    state.travelSim = sim;
    var stops = travelStops(option);
    var n = stops.length;
    var frac = n > 1 ? (sim * (n - 1)) : 0;
    var nextIdx = Math.min(n - 1, Math.floor(frac) + 1);
    var nextStop = stops[nextIdx];
    var eta = etaAt(option, sim);
    var share = shareText(ticket, option);
    var waUrl = "https://wa.me/?text=" + encodeURIComponent(share);
    var maps = mapsUrl(ticket.toId);
    var dots = stops.map(function (id, i) {
      var left = stopPosition(n > 1 ? i / (n - 1) : 0);
      return '<li style="left:' + left + '%"><span class="track-dot"></span><span class="track-label">' + esc(stopNameById(id)) + "</span></li>";
    }).join("");
    root.innerHTML =
      '<h1 id="travel-heading" tabindex="-1">' + esc(t("travelHeading")) + " " + demoTagHtml() + "</h1>" +
      '<div class="travel-summary">' +
      "<p><strong>" + esc(stopNameById(ticket.fromId) + " → " + stopNameById(ticket.toId)) + "</strong></p>" +
      "<p>" + esc(modeSummary(option)) + " · " + esc(t("timeMinValue", { n: option.minutes })) + " · ₹" + esc(ticket.totalFare) +
      " · " + esc(t("ticketId")) + ": " + esc(ticket.id) + "</p>" +
      '<div class="watermark">' + esc(t("watermark")) + "</div>" +
      "</div>" +
      '<section class="step-card" aria-labelledby="step-heading">' +
      '<h2 id="step-heading" tabindex="-1">' + esc(t("stepOf", { current: stepIndex + 1, total: steps })) + "</h2>" +
      '<div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="' + steps + '" aria-valuenow="' + stepIndex + '" aria-label="' + esc(t("progressLabel")) + '">' +
      '<div class="progress-bar" id="progress-bar" style="width:' + Math.round(stepIndex / steps * 100) + '%"></div></div>' +
      '<p class="step-text">' + esc(option.directions[stepIndex]) + "</p>" +
      '<div class="step-meta">' +
      '<p><span class="label">' + esc(t("nextStop")) + '</span><span id="next-stop">' + esc(stopNameById(nextStop)) + "</span></p>" +
      '<p><span class="label">' + esc(t("etaLeft")) + '</span><span id="eta-left">' + esc(t("etaValue", { n: eta })) + "</span></p>" +
      "</div>" +
      '<button type="button" class="btn btn-primary" id="step-done">' + esc(stepIndex === steps - 1 ? t("finishJourney") : t("done")) + "</button>" +
      "</section>" +
      '<section class="track-panel" aria-labelledby="track-heading">' +
      '<div class="track-head"><h2 id="track-heading">' + esc(t("simulatedHeading")) + '</h2><span class="tag tag-warn">' + esc(t("simulatedLabel")) + "</span></div>" +
      '<p class="note">' + esc(t("simulatedNote")) + "</p>" +
      '<div class="track-scroll"><div class="track-inner" style="min-width:' + Math.max(1, n) * 7.5 + 'rem">' +
      '<div class="track-line"></div>' +
      '<div class="track-fill" id="track-fill" style="width:' + (sim * 84) + '%"></div>' +
      '<div class="track-bus" id="track-bus" style="left:' + stopPosition(sim) + '%" role="img" aria-label="' + esc(t("simulatedBus")) + '">' + BUS_SVG + "</div>" +
      '<ul class="track-stops">' + dots + "</ul>" +
      "</div></div>" +
      "</section>" +
      '<p class="travel-links"><a class="btn btn-secondary" href="' + esc(maps) + '" target="_blank" rel="noopener">' + esc(t("openMaps")) + "</a></p>" +
      emergencyPanelHtml("travel-emergency", true) +
      '<div class="travel-actions" role="group" aria-label="' + esc(t("travelActionsLabel")) + '">' +
      '<a class="btn btn-primary" href="' + esc(waUrl) + '" target="_blank" rel="noopener">' + esc(t("shareTrip")) + "</a>" +
      '<button type="button" class="btn btn-secondary" id="copy-trip">' + esc(t("copyTrip")) + "</button>" +
      '<button type="button" class="btn btn-emergency" id="toggle-emergency" aria-expanded="false" aria-controls="travel-emergency">' + esc(t("emergency")) + "</button>" +
      '<a class="btn btn-secondary" href="#/feedback?trip=' + encodeURIComponent(ticket.id) + '">' + esc(t("reportProblem")) + "</a>" +
      "</div>" +
      '<p class="note">' + esc(t("shareNote")) + '</p><p class="note" id="copy-status" role="status"></p>';
    var shareEl = byId("travel-root");
    shareEl.setAttribute("data-share-text", share);
    startTravelTimer();
  }

  function onTravelClick(event) {
    var target = event.target;
    if (!target) return;
    if (target.id === "step-done" || (target.closest && target.closest("#step-done"))) {
      onStepDone();
      return;
    }
    if (target.id === "toggle-emergency") {
      var panel = byId("travel-emergency");
      if (!panel) return;
      var open = panel.hidden;
      panel.hidden = !open;
      target.setAttribute("aria-expanded", open ? "true" : "false");
      if (open) {
        var first = panel.querySelector("a");
        if (first) first.focus();
      }
      return;
    }
    if (target.id === "copy-trip") {
      var root = byId("travel-root");
      var text = (root && root.getAttribute("data-share-text")) || "";
      var status = byId("copy-status");
      if (!status) return;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () {
          status.textContent = t("copied");
        }).catch(function () {
          status.textContent = t("copyFailed");
        });
      } else {
        status.textContent = t("copyFailed");
      }
    }
  }

  function onStepDone() {
    var data = activeContext();
    if (!data) return;
    var option = data.option;
    var steps = option.directions.length;
    var nextIndex = (data.active.stepIndex || 0) + 1;
    if (nextIndex >= steps) {
      finishJourney(data);
      return;
    }
    data.active.stepIndex = nextIndex;
    data.active.sim = Math.max(data.active.sim || 0, nextIndex / steps, state.travelSim || 0);
    state.travelSim = data.active.sim;
    STORE.setActive(data.active);
    renderTravel();
    var heading = byId("step-heading");
    if (heading) {
      heading.setAttribute("tabindex", "-1");
      heading.focus();
    }
  }

  function finishJourney(data) {
    stopTravelTimer();
    var now = new Date();
    var ticket = data.ticket;
    var tickets = STORE.getList("tickets").map(function (item) {
      if (item.id !== ticket.id) return item;
      var copy = {};
      Object.keys(item).forEach(function (k) { copy[k] = item[k]; });
      copy.status = "completed";
      return copy;
    });
    STORE.setList("tickets", tickets);
    var completed = STORE.getList("completed");
    completed.unshift({
      ticketId: ticket.id, optionId: ticket.optionId, tripId: ticket.tripId,
      fromId: ticket.fromId, toId: ticket.toId, completedAt: now.toISOString(), rating: null
    });
    STORE.setList("completed", completed);
    STORE.clearActive();
    state.completion = { ticketId: ticket.id, optionId: ticket.optionId, fromId: ticket.fromId, toId: ticket.toId };
    renderCompletion();
    var heading = byId("complete-heading");
    if (heading) {
      heading.focus();
      if (heading.scrollIntoView) heading.scrollIntoView({ block: "start" });
    }
  }

  function renderCompletion() {
    var root = $("travel-root");
    var c = state.completion;
    if (!c) return;
    var ctx = findOptionContext(c.optionId);
    root.innerHTML = '<div class="panel confirmation" aria-labelledby="complete-heading">' +
      '<h1 id="complete-heading" tabindex="-1">' + esc(t("tripCompleteHeading")) + "</h1>" +
      "<p><strong>" + esc(stopNameById(c.fromId) + " → " + stopNameById(c.toId)) + "</strong>" + (ctx ? " · " + esc(modeSummary(ctx.option)) : "") + "</p>" +
      "<p>" + esc(t("tripCompleteText")) + "</p>" +
      '<div class="ticket-actions">' +
      '<a class="btn btn-primary" href="#/feedback?trip=' + encodeURIComponent(c.ticketId) + '">' + esc(t("rateAndFeedback")) + "</a>" +
      '<a class="btn btn-secondary" href="#/plan">' + esc(t("planAnother")) + "</a>" +
      '<a class="btn btn-secondary" href="#/trips">' + esc(t("goMyTrips")) + "</a>" +
      "</div></div>";
  }

  /* ---------- Feedback ---------- */

  function populateFeedbackTrips() {
    var select = $("fb-trip");
    if (!select) return;
    var current = select.value;
    select.innerHTML = "";
    var none = document.createElement("option");
    none.value = "";
    none.textContent = t("fbTripNone");
    select.appendChild(none);
    STORE.getList("tickets").forEach(function (ticket) {
      var opt = document.createElement("option");
      opt.value = ticket.id;
      opt.textContent = ticket.id + " — " + stopNameById(ticket.fromId) + " → " + stopNameById(ticket.toId) + " (" + formatDateTime(ticket.createdAt) + ")";
      select.appendChild(opt);
    });
    if (current && Array.prototype.some.call(select.options, function (o) { return o.value === current; })) select.value = current;
  }

  function selectedFeedbackType() {
    var checked = document.querySelector('#feedback-form input[name="fb-type"]:checked');
    return checked ? checked.value : "feedback";
  }

  function selectedRating() {
    var checked = document.querySelector('#feedback-form input[name="fb-rating"]:checked');
    return checked && checked.value ? Number(checked.value) : null;
  }

  var DANGER_WORDS = /(danger|unsafe|not safe|assault|harass|attack|threat|stalk|molest|rape|robbery|snatch|emergency|help me|छेड़|खतरा|हमला|धमकी|असुरक्षित|सुरक्षित नहीं|धोका|हल्ला|लूट|छेडछाड|मारपीट|खून)/i;

  function feedbackDangerState() {
    var message = ($("fb-message").value || "") + " " + ($("fb-lost").value || "");
    var category = $("fb-category").value;
    return category === "safety" || DANGER_WORDS.test(message);
  }

  function updateFeedbackExtras() {
    var type = selectedFeedbackType();
    var lostField = $("fb-lost-field");
    if (type === "lost") lostField.hidden = false;
    else {
      lostField.hidden = true;
      $("fb-lost").value = "";
    }
    var danger = feedbackDangerState();
    $("fb-emergency").classList.toggle("is-danger", danger);
    $("fb-danger-note").hidden = !danger;
  }

  function onFeedbackInput() {
    updateFeedbackExtras();
  }

  function onFeedbackSubmit(event) {
    event.preventDefault();
    var error = $("fb-error");
    error.hidden = true;
    error.textContent = "";
    var category = $("fb-category").value;
    var message = $("fb-message").value.trim();
    if (!category) {
      error.textContent = t("errCategory");
      error.hidden = false;
      $("fb-category").focus();
      return;
    }
    if (message.length < 3) {
      error.textContent = t("errMessage");
      error.hidden = false;
      $("fb-message").focus();
      return;
    }
    var danger = feedbackDangerState();
    var type = selectedFeedbackType();
    var now = new Date();
    var record = {
      id: STORE.newId("AR-F", now),
      type: type,
      category: category,
      rating: selectedRating(),
      message: message,
      lostDetails: type === "lost" ? ($("fb-lost").value.trim() || "") : "",
      ticketId: $("fb-trip").value || null,
      createdAt: now.toISOString()
    };
    var list = STORE.getList("feedback");
    list.unshift(record);
    STORE.setList("feedback", list);
    if (record.rating !== null && record.ticketId) {
      var completed = STORE.getList("completed").map(function (item) {
        if (item.ticketId !== record.ticketId) return item;
        var copy = {};
        Object.keys(item).forEach(function (k) { copy[k] = item[k]; });
        copy.rating = record.rating;
        return copy;
      });
      STORE.setList("completed", completed);
    }
    state.lastFeedback = { record: record, danger: danger };
    renderConfirmation(record, danger);
    populateFeedbackTrips();
    renderTrips();
    // Reset the form for the next entry.
    document.querySelector('#feedback-form input[name="fb-type"][value="feedback"]').checked = true;
    document.querySelector('#feedback-form input[name="fb-rating"][value=""]').checked = true;
    $("fb-category").value = "";
    $("fb-message").value = "";
    $("fb-lost").value = "";
    $("fb-trip").value = "";
    updateFeedbackExtras();
    var box = $("fb-confirmation");
    var heading = box.querySelector("h2");
    if (heading) {
      heading.setAttribute("tabindex", "-1");
      heading.focus();
      if (box.scrollIntoView) box.scrollIntoView({ block: "start" });
    }
  }

  function renderConfirmation(record, danger) {
    var box = $("fb-confirmation");
    if (!record) {
      box.innerHTML = "";
      return;
    }
    var typeLabel = { feedback: "typeFeedback", complaint: "typeComplaint", suggestion: "typeSuggestion", lost: "typeLost" }[record.type] || "typeFeedback";
    box.innerHTML = '<div class="panel confirmation" role="status">' +
      "<h2>" + esc(t("fbSavedHeading")) + "</h2>" +
      "<p><strong>" + esc(t("fbReference")) + ':</strong> <span class="ref-id">' + esc(record.id) + "</span></p>" +
      "<p>" + esc(t("fbSavedNote")) + "</p>" +
      "<p>" + esc(t(typeLabel)) + (record.rating !== null ? " · " + esc(t("feedbackRating", { n: record.rating })) : "") + "</p>" +
      (danger ? "<p class=\"danger-note\">" + esc(t("dangerCallFirst")) + "</p>" + '<div class="emergency-links">' + DATA.emergency.map(function (item) {
        return '<a class="emergency-call" href="tel:' + esc(item.number) + '"><span class="emergency-number">' + esc(item.number) + "</span> <span>" + esc(t(item.labelKey)) + "</span></a>";
      }).join("") + "</div>" : "") +
      '<div class="ticket-actions"><a class="btn btn-secondary" href="#/trips">' + esc(t("openTrips")) + "</a></div>" +
      "</div>";
  }

  /* ---------- My Trips ---------- */

  var STATUS_LABEL = { not_started: "ticketStatusNotStarted", in_progress: "ticketStatusInProgress", completed: "ticketStatusCompleted" };
  var TYPE_LABEL = { feedback: "typeFeedback", complaint: "typeComplaint", suggestion: "typeSuggestion", lost: "typeLost" };
  var CATEGORY_LABEL = { late_bus: "catLate", driver_behaviour: "catDriver", wrong_fare: "catFare", accessibility: "catAccess", safety: "catSafety", other: "catOther" };

  function emptyHtml(key) {
    return '<p class="empty-state">' + esc(t(key)) + "</p>";
  }

  function tripsTicketHtml(ticket) {
    var ctx = findOptionContext(ticket.optionId);
    var journey = stopNameById(ticket.fromId) + " → " + stopNameById(ticket.toId) + (ctx ? " (" + modeSummary(ctx.option) + ")" : "");
    var statusKey = STATUS_LABEL[ticket.status] || "ticketStatusNotStarted";
    return '<div class="record-card">' +
      "<h3>Ticket " + esc(ticket.id) + "</h3>" +
      '<div class="tag-list">' + demoTagHtml() + '<span class="tag tag-plain">' + esc(t(statusKey)) + "</span></div>" +
      "<p>" + esc(journey) + "</p>" +
      "<p>" + esc(t("ticketPassengers")) + ": " + esc(ticket.passengers) + " · " + esc(t("ticketTotal")) + ": ₹" + esc(ticket.totalFare) +
      " · " + esc(formatDateTime(ticket.createdAt)) + "</p>" +
      '<div class="watermark">' + esc(t("watermark")) + "</div>" +
      (ticket.status !== "completed"
        ? '<div class="record-actions"><button type="button" class="btn btn-primary btn-small start-journey" data-ticket-id="' + esc(ticket.id) + '">' + esc(t("openJourney")) + "</button></div>"
        : "") +
      "</div>";
  }

  function tripsPassHtml(pass) {
    var ctx = findOptionContext(pass.optionId);
    var journey = ctx ? stopNameById(ctx.trip.from) + " → " + stopNameById(ctx.trip.to) : "";
    return '<div class="record-card">' +
      "<h3>" + esc(t("demoPassHeading")) + " " + esc(pass.id) + "</h3>" +
      '<div class="tag-list">' + demoTagHtml() + '<span class="tag tag-plain">' + esc(pass.type === "monthly" ? t("passMonthly") : t("passDaily")) + "</span></div>" +
      "<p>" + esc(journey) + "</p>" +
      "<p>" + esc(passValidityText(pass)) + "</p>" +
      '<div class="watermark">' + esc(t("watermark")) + "</div>" +
      "</div>";
  }

  function tripsCompletedHtml(item) {
    var ctx = findOptionContext(item.optionId);
    var journey = stopNameById(item.fromId) + " → " + stopNameById(item.toId) + (ctx ? " (" + modeSummary(ctx.option) + ")" : "");
    return '<div class="record-card">' +
      "<h3>" + esc(journey) + "</h3>" +
      '<div class="tag-list">' + demoTagHtml() + "</div>" +
      "<p>" + esc(t("completedOn", { date: formatDateTime(item.completedAt) })) + "</p>" +
      "<p>" + esc(t("ticketId")) + ": " + esc(item.ticketId) + (item.rating !== null && item.rating !== undefined ? " · " + esc(t("feedbackRating", { n: item.rating })) : "") + "</p>" +
      "</div>";
  }

  function tripsFeedbackHtml(record) {
    var typeKey = TYPE_LABEL[record.type] || "typeFeedback";
    var catKey = CATEGORY_LABEL[record.category] || "catOther";
    return '<div class="record-card">' +
      "<h3>" + esc(t("fbReference")) + ": " + esc(record.id) + "</h3>" +
      '<div class="tag-list"><span class="tag tag-plain">' + esc(t(typeKey)) + '</span><span class="tag tag-plain">' + esc(t(catKey)) + "</span>" +
      (record.rating !== null && record.rating !== undefined ? '<span class="tag tag-plain">' + esc(t("feedbackRating", { n: record.rating })) + "</span>" : "") + "</div>" +
      "<p>" + esc(record.message) + "</p>" +
      (record.lostDetails ? "<p><strong>" + esc(t("fbLostDetails")) + ":</strong> " + esc(record.lostDetails) + "</p>" : "") +
      "<p>" + esc(formatDateTime(record.createdAt)) + (record.ticketId ? " · " + esc(t("ticketId")) + ": " + esc(record.ticketId) : "") + "</p>" +
      '<p class="note">' + esc(t("fbSavedNote")) + "</p>" +
      "</div>";
  }

  function renderTrips() {
    var tickets = STORE.getList("tickets");
    var passes = STORE.getList("passes");
    var completed = STORE.getList("completed");
    var feedback = STORE.getList("feedback");
    $("trips-tickets").innerHTML = tickets.length ? tickets.map(tripsTicketHtml).join("") : emptyHtml("tripsEmptyTickets");
    $("trips-passes").innerHTML = passes.length ? passes.map(tripsPassHtml).join("") : emptyHtml("tripsEmptyPasses");
    $("trips-completed").innerHTML = completed.length ? completed.map(tripsCompletedHtml).join("") : emptyHtml("tripsEmptyCompleted");
    $("trips-feedback").innerHTML = feedback.length ? feedback.map(tripsFeedbackHtml).join("") : emptyHtml("tripsEmptyFeedback");
  }

  function onTripsClick(event) {
    var target = event.target;
    if (!target) return;
    if (target.id === "clear-data") {
      if (!window.confirm(t("clearConfirm"))) return;
      STORE.clearMyData();
      stopTravelTimer();
      state.planResult = null;
      state.selectedOptionId = null;
      state.lastTicketId = null;
      state.nlInfo = null;
      state.priority = null;
      state.lastFeedback = null;
      state.completion = null;
      state.travelSim = 0;
      updatePriorityNote();
      renderResults();
      renderBooking();
      renderTicket();
      populateFeedbackTrips();
      renderTrips();
      $("fb-confirmation").innerHTML = "";
      var status = $("trips-status");
      status.textContent = t("dataCleared");
      status.hidden = false;
      return;
    }
    var journeyBtn = target.closest ? target.closest(".start-journey") : null;
    if (journeyBtn) startTravel(journeyBtn.getAttribute("data-ticket-id"));
  }

  /* ---------- Nearby stops ---------- */

  function renderAreaStops() {
    var select = $("area-select");
    var root = $("area-stops");
    if (!select || !root) return;
    var area = null;
    for (var i = 0; i < DATA.areas.length; i++) if (DATA.areas[i].id === select.value) area = DATA.areas[i];
    if (!area) area = DATA.areas[0];
    if (!area) {
      root.innerHTML = "";
      return;
    }
    var rows = area.stopIds.map(function (id) {
      var stop = PLANNER.findStop(DATA, id);
      if (!stop) return "";
      var timetable = stop.timetable.length ? "<ul class=\"timetable-list\">" + stop.timetable.map(function (entry) {
        return "<li>" + esc(t("timetableEntry", {
          route: entry.route, mode: entry.mode === "bus" ? t("modeBus") : t("modeAuto"),
          first: entry.first, last: entry.last, n: entry.everyMin
        })) + "</li>";
      }).join("") + "</ul>" : esc(t("timetableNone"));
      var dataTag = stop.dataType === "demo" ? demoTagHtml() : '<span class="tag tag-plain">' + esc(t("tagReal")) + "</span>";
      return "<tr><th scope=\"row\">" + esc(stopName(stop)) + "</th><td>" + esc(stop.landmark) + "</td><td>" + esc(wheelchairText(stop.wheelchair)) + "</td><td>" + timetable + "</td><td>" + dataTag + "</td></tr>";
    }).join("");
    root.innerHTML = '<div class="table-wrap"><table class="data-table">' +
      "<thead><tr>" +
      '<th scope="col">' + esc(t("thStop")) + "</th>" +
      '<th scope="col">' + esc(t("thLandmark")) + "</th>" +
      '<th scope="col">' + esc(t("thWheelchair")) + "</th>" +
      '<th scope="col">' + esc(t("thTimetable")) + "</th>" +
      '<th scope="col">' + esc(t("thData")) + "</th>" +
      "</tr></thead><tbody>" + rows + "</tbody></table></div>";
  }

  /* ---------- Routing ---------- */

  function viewFromHash() {
    var hash = window.location.hash || "#/plan";
    var name = hash.replace(/^#\/?/, "").split("?")[0];
    return VIEWS.indexOf(name) === -1 ? "plan" : name;
  }

  function queryFromHash(name) {
    var hash = window.location.hash || "";
    var at = hash.indexOf("?");
    if (at === -1) return null;
    var parts = hash.slice(at + 1).split("&");
    for (var i = 0; i < parts.length; i++) {
      var kv = parts[i].split("=");
      if (decodeURIComponent(kv[0]) === name) return decodeURIComponent(kv[1] || "");
    }
    return null;
  }

  function showView(name, moveFocus) {
    VIEWS.forEach(function (view) {
      var el = $("view-" + view);
      if (el) el.hidden = view !== name;
    });
    document.querySelectorAll(".nav-link").forEach(function (link) {
      var view = link.getAttribute("data-view");
      var current = view === name || (name === "travel" && view === "plan");
      if (current) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
    if (name !== "travel") {
      stopTravelTimer();
      state.completion = null;
    }
    if (name === "travel") {
      if (state.completion) renderCompletion();
      else renderTravel();
    }
    if (name === "trips") {
      $("trips-status").hidden = true;
      renderTrips();
    }
    if (name === "feedback") {
      populateFeedbackTrips();
      var trip = queryFromHash("trip");
      if (trip) {
        $("fb-trip").value = trip;
        var exists = Array.prototype.some.call($("fb-trip").options, function (o) { return o.value === trip; });
        if (!exists) $("fb-trip").value = "";
      }
      updateFeedbackExtras();
    }
    if (moveFocus) {
      clearMessages();
      var heading = $("view-" + name) ? $("view-" + name).querySelector("h1") : null;
      if (heading) heading.focus();
      window.scrollTo(0, 0);
    }
  }

  /* ---------- Startup ---------- */

  function fillStaticData() {
    var optionCount = DATA.trips.reduce(function (total, trip) { return total + trip.options.length; }, 0);
    $("stat-stops").textContent = String(DATA.stops.length);
    $("stat-trips").textContent = String(DATA.trips.length);
    $("stat-options").textContent = String(optionCount);
    $("stat-checked").textContent = DATA.meta.dataLastChecked;
    $("footer-date").textContent = DATA.meta.dataLastChecked;
  }

  function bindEvents() {
    $("btn-large-text").addEventListener("click", function () {
      settings.largeText = !settings.largeText;
      saveSettings();
      applyDisplay();
    });
    $("btn-contrast").addEventListener("click", function () {
      settings.highContrast = !settings.highContrast;
      saveSettings();
      applyDisplay();
    });
    document.querySelectorAll(".lang-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        settings.lang = btn.getAttribute("data-lang");
        saveSettings();
        applyLanguage();
      });
    });
    $("profile").addEventListener("change", onProfileChange);
    $("plan-form").addEventListener("submit", onPlanSubmit);
    $("clear-priority").addEventListener("click", function () {
      state.priority = null;
      updatePriorityNote();
      if (state.planResult) submitPlan({ focus: false });
    });
    $("results").addEventListener("click", onResultsClick);
    $("booking").addEventListener("click", onBookingClick);
    $("booking").addEventListener("change", onBookingChange);
    $("ticket").addEventListener("click", onTicketClick);
    $("area-select").addEventListener("change", renderAreaStops);
    $("travel-root").addEventListener("click", onTravelClick);
    $("view-trips").addEventListener("click", onTripsClick);
    $("feedback-form").addEventListener("submit", onFeedbackSubmit);
    $("feedback-form").addEventListener("change", onFeedbackInput);
    $("feedback-form").addEventListener("input", onFeedbackInput);
    window.addEventListener("hashchange", function () {
      showView(viewFromHash(), true);
    });
  }

  fillStaticData();
  bindEvents();
  applyLanguage();
  applyDisplay();
  showView(viewFromHash(), false);
  $("max-walk").value = String(DATA.profiles[$("profile").value].defaultMaxWalk);
})();

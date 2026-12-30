/* ApnaRoute local storage helpers (tickets, passes, completed journeys,
 * feedback, active travel). Everything stays in this browser.
 */
(function () {
  "use strict";

  var KEYS = {
    settings: "apnaroute.settings.v1",
    tickets: "apnaroute.tickets.v1",
    passes: "apnaroute.passes.v1",
    completed: "apnaroute.completed.v1",
    feedback: "apnaroute.feedback.v1",
    active: "apnaroute.active-travel.v1"
  };

  function getStorage(fake) {
    if (fake) return fake;
    try {
      return window.localStorage;
    } catch (err) {
      return null;
    }
  }

  function getList(name, fake) {
    try {
      var st = getStorage(fake);
      if (!st) return [];
      var raw = st.getItem(KEYS[name]);
      if (!raw) return [];
      var value = JSON.parse(raw);
      return Array.isArray(value) ? value : [];
    } catch (err) {
      return [];
    }
  }

  function setList(name, list, fake) {
    try {
      var st = getStorage(fake);
      if (!st) return false;
      st.setItem(KEYS[name], JSON.stringify(list));
      return true;
    } catch (err) {
      return false;
    }
  }

  function getActive(fake) {
    try {
      var st = getStorage(fake);
      if (!st) return null;
      var raw = st.getItem(KEYS.active);
      if (!raw) return null;
      var value = JSON.parse(raw);
      return value && typeof value === "object" ? value : null;
    } catch (err) {
      return null;
    }
  }

  function setActive(value, fake) {
    try {
      var st = getStorage(fake);
      if (!st) return false;
      st.setItem(KEYS.active, JSON.stringify(value));
      return true;
    } catch (err) {
      return false;
    }
  }

  function clearActive(fake) {
    try {
      var st = getStorage(fake);
      if (!st) return false;
      st.removeItem(KEYS.active);
      return true;
    } catch (err) {
      return false;
    }
  }

  /* Clear tickets, passes, completed journeys, feedback and the active journey.
   * Display settings stay. */
  function clearMyData(fake) {
    try {
      var st = getStorage(fake);
      if (!st) return false;
      ["tickets", "passes", "completed", "feedback", "active"].forEach(function (name) {
        st.removeItem(KEYS[name]);
      });
      return true;
    } catch (err) {
      return false;
    }
  }

  function pad2(n) {
    return (n < 10 ? "0" : "") + n;
  }

  /* Readable reference IDs such as AR-T-20261230-K7M2. */
  function newId(prefix, now) {
    var d = now instanceof Date ? now : new Date();
    var day = String(d.getFullYear()) + pad2(d.getMonth() + 1) + pad2(d.getDate());
    var chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    var rand = "";
    for (var i = 0; i < 4; i++) rand += chars.charAt(Math.floor(Math.random() * chars.length));
    return prefix + "-" + day + "-" + rand;
  }

  window.APNAROUTE_STORE = {
    KEYS: KEYS,
    getList: getList,
    setList: setList,
    getActive: getActive,
    setActive: setActive,
    clearActive: clearActive,
    clearMyData: clearMyData,
    newId: newId
  };
})();

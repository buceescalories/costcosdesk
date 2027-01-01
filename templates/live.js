// Live parts of the homepage: open or closed now, days left on the current
// savings, the next closed day, recent recalls and the membership slider.
// Hours and the holiday calendar come from tools.js, so the homepage and the
// guide tools can never disagree.

var LIVE_DAY = 86400000;

// Hours for one day in minutes after midnight. null = closed all day,
// "unpublished" = a short day whose hours Costco has not published.
// store: one warehouse's own week from warehouse-hours.json, or nothing for
// the usual U.S. hours. "none" = the warehouse does not have that service.
function liveHours(kind, ms, store) {
  var c = classifyHolidayDate(ms);
  var dow = holidayDateParts(ms).dow;
  if (store && !store[kind === "warehouse" ? "gold" : kind]) return "none";
  if (c.kind === "closed") return null;
  if (store && c.kind !== "short") {
    var own = store[kind === "warehouse" ? "gold" : kind][dow];
    if (!own) return null;
    var early = kind === "warehouse" && store.exec && store.exec[dow];
    return { open: own[0], close: own[1], executive: early && early[0] < own[0] ? early[0] : undefined };
  }
  if (kind === "pharmacy") {
    if (dow === 0) return null;
    if (c.kind === "short") return "unpublished";
    return dow === 6 ? { open: 540, close: 1080, late: 1140 } : { open: 540, close: 1140, late: 1230 };
  }
  if (c.kind === "short") {
    if (!c.confirmed) return "unpublished";
    var eve = c.name === "Christmas Eve";
    return kind === "gas" ? { open: 360, close: eve ? 1080 : 1140 } : { open: 600, close: eve ? 1020 : 1080 };
  }
  if (kind === "gas") return gasHoursForDow(dow);
  var h = warehouseHoursForDow(dow);
  return { open: h.open, close: h.close, executive: 540 };
}

function liveClock(min) { return formatMinutes(min).replace(":00", ""); }

function liveWait(min) {
  var h = Math.floor(min / 60), m = min % 60;
  return (h ? h + " h" + (m ? " " : "") : "") + (m || !h ? m + " min" : "");
}

function liveNextOpen(kind, ms, store) {
  for (var i = 1; i < 9; i++) {
    var h = liveHours(kind, ms + i * LIVE_DAY, store);
    if (!h) continue;
    var day = i === 1 ? "tomorrow" : HOLIDAY_WEEKDAYS[holidayDateParts(ms + i * LIVE_DAY).dow];
    return h === "unpublished" ? "Opens " + day + " on short hours" : "Opens " + day + " at " + liveClock(h.open);
  }
  return "";
}

// kind: "warehouse", "gas" or "pharmacy". ms: the local date as UTC midnight.
// min: minutes after local midnight. state: open, soon, some, closed, check.
function liveStatus(kind, ms, min, store) {
  var c = classifyHolidayDate(ms);
  var h = liveHours(kind, ms, store);
  if (h === "none") return { state: "none", label: kind === "gas" ? "No gas station" : "No pharmacy", detail: "" };
  if (h === null) {
    return { state: "closed", label: "Closed today", detail: (c.kind === "closed" ? c.name + ". " : "") + liveNextOpen(kind, ms, store) };
  }
  if (h === "unpublished") return { state: "check", label: "Short day", detail: c.name + ". Check your warehouse page" };
  if (min < h.open) {
    if (h.executive && min >= h.executive) {
      return { state: "some", label: "Executive hour", detail: "Opens to all members at " + liveClock(h.open) };
    }
    return { state: "closed", label: "Closed now", detail: "Opens today at " + liveClock(h.open) };
  }
  if (min < h.close) {
    var left = h.close - min;
    return left <= 60
      ? { state: "soon", label: "Closing soon", detail: (h.late ? "Most close in " : "Closes in ") + liveWait(left) + (h.late ? ", some at " + liveClock(h.late) : "") }
      : { state: "open", label: "Open now", detail: h.late ? "Most close at " + liveClock(h.close) + ", some at " + liveClock(h.late) : "Closes at " + liveClock(h.close) + ", in " + liveWait(left) };
  }
  if (h.late && min < h.late) return { state: "some", label: "Some open", detail: "Many closed at " + liveClock(h.close) + ". Others stay open to " + liveClock(h.late) };
  return { state: "closed", label: "Closed now", detail: liveNextOpen(kind, ms, store) };
}

// Parts of the 4 AM to 11 PM day bar, as [left, width] in percent.
function liveBar(kind, ms, min, store) {
  var h = liveHours(kind, ms, store);
  var at = function (m) { return Math.max(0, Math.min(100, (m - 240) / 11.4)); };
  var part = function (from, to) { return [at(from), at(to) - at(from)]; };
  var known = h && typeof h === "object";
  return {
    exec: known && h.executive ? part(h.executive, h.open) : null,
    open: known ? part(h.open, h.close) : null,
    now: min >= 240 && min <= 1380 ? [at(min), null] : null
  };
}

// The next day every warehouse is closed, today not counted.
function liveNextClosure(ms) {
  for (var i = 1; i < 370; i++) {
    var c = classifyHolidayDate(ms + i * LIVE_DAY);
    if (c.kind === "closed") return { name: c.name, ms: ms + i * LIVE_DAY, days: i };
  }
  return null;
}

// "upcoming", "on" or "ended", and the days left after today.
function liveDeals(from, to, ms) {
  var left = Math.round((parseHolidayDate(to) - ms) / LIVE_DAY);
  return { state: ms < parseHolidayDate(from) ? "upcoming" : left < 0 ? "ended" : "on", left: left };
}

// Executive against Gold Star for a month's spending that earns the reward.
function liveMembership(monthly) {
  var reward = Math.min(monthly * 12 * 0.02, 1250);
  return { reward: reward, gain: reward - 65 };
}

// Date and minutes now in a time zone.
function liveNow(zone, now) {
  var p = {};
  new Intl.DateTimeFormat("en-US", { timeZone: zone, year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", hourCycle: "h23" })
    .formatToParts(now).forEach(function (x) { p[x.type] = +x.value; });
  return { ms: Date.UTC(p.year, p.month - 1, p.day), min: p.hour * 60 + p.minute };
}

// The visitor's U.S. time zone, or Eastern for visitors outside the U.S.
function liveZone(own, zones, now) {
  if (zones.indexOf(own) !== -1) return own;
  if (!/^(America|US)\/|^Pacific\/Honolulu$/.test(own || "")) return zones[0];
  var mine = liveNow(own, now);
  for (var i = 0; i < zones.length; i++) {
    var z = liveNow(zones[i], now);
    if (z.ms === mine.ms && z.min === mine.min) return zones[i];
  }
  return zones[0];
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { liveStatus: liveStatus, liveHours: liveHours, liveBar: liveBar, liveNextClosure: liveNextClosure, liveDeals: liveDeals, liveMembership: liveMembership, liveNow: liveNow, liveZone: liveZone };
}

if (typeof document !== "undefined" && document.getElementById("live-state")) (function () {
  var all = function (q) { return Array.prototype.slice.call(document.querySelectorAll(q)); };
  var set = function (name, text) {
    all('[data-live="' + name + '"]').forEach(function (el) { if (el.textContent !== text) el.textContent = text; });
  };
  var shortDate = function (ms) { var p = holidayDateParts(ms); return HOLIDAY_MONTHS[p.month] + " " + p.day; };
  var days = function (n) { return n + (n === 1 ? " day" : " days"); };

  // Ticker: a second copy makes the loop seamless.
  var ticker = document.querySelector(".ticker");
  var track = ticker.querySelector(".ticker-track");
  var list = track.querySelector("ul");
  function copyList() {
    var old = track.querySelector("[aria-hidden]");
    if (old) old.remove();
    var copy = list.cloneNode(true);
    copy.setAttribute("aria-hidden", "true");
    copy.querySelectorAll("a").forEach(function (a) { a.tabIndex = -1; });
    track.appendChild(copy);
    track.style.animationDuration = Math.round(list.scrollWidth / 55) + "s";
  }
  var pause = ticker.querySelector("button");
  pause.addEventListener("click", function () {
    var stopped = ticker.classList.toggle("paused");
    pause.textContent = stopped ? "Play" : "Pause";
  });

  // Open or closed now.
  var ZONES = ["America/New_York", "America/Chicago", "America/Denver", "America/Phoenix", "America/Los_Angeles", "America/Anchorage", "Pacific/Honolulu"];
  var usualZone = liveZone(Intl.DateTimeFormat().resolvedOptions().timeZone, ZONES, new Date());
  var stateSelect = document.getElementById("live-state");
  var storeSelect = document.getElementById("live-store");
  var link = document.getElementById("live-link");
  var data = null, store = null;
  function remember(value) { try { value ? localStorage.setItem("warehouse", value) : localStorage.removeItem("warehouse"); } catch (e) {} }
  function recall() { try { return localStorage.getItem("warehouse") || ""; } catch (e) { return ""; } }
  var deals = document.getElementById("deals");
  function draw() {
    var clock = new Date();
    var zone = store ? store.zone : usualZone;
    var now = liveNow(zone, clock);
    ["warehouse", "gas", "pharmacy"].forEach(function (kind) {
      var s = liveStatus(kind, now.ms, now.min, store);
      set(kind + "-label", s.label);
      set(kind + "-detail", s.detail);
      all('[data-state="' + kind + '"]').forEach(function (el) { el.setAttribute("data-is", s.state); });
      var bar = liveBar(kind, now.ms, now.min, store);
      all('[data-day="' + kind + '"]').forEach(function (day) {
        day.classList.toggle("day-none", !bar.open);
        Object.keys(bar).forEach(function (name) {
          var el = day.querySelector(".day-" + name);
          if (!el) return;
          el.style.display = bar[name] ? "block" : "none";
          if (bar[name]) { el.style.left = bar[name][0] + "%"; if (bar[name][1] !== null) el.style.width = bar[name][1] + "%"; }
        });
      });
    });
    set("time", HOLIDAY_WEEKDAYS[holidayDateParts(now.ms).dow] + ", " + shortDate(now.ms) + ", " + formatMinutes(now.min) + " "
      + clock.toLocaleTimeString("en-US", { timeZone: zone, timeZoneName: "short" }).split(" ").pop());
    set("store", store ? store.name : "Warehouses");
    var next = liveNextClosure(now.ms);
    set("closure", next.name + ", " + shortDate(next.ms) + " (in " + days(next.days) + ")");
    var d = liveDeals(deals.dataset.from, deals.dataset.to, now.ms);
    var end = shortDate(parseHolidayDate(deals.dataset.to));
    deals.classList.toggle("ended", d.state === "ended");
    set("deals-title", d.state === "on" ? "On sale at Costco now" : "Costco savings");
    all(".ticker-deals").forEach(function (el) { el.style.display = d.state === "ended" ? "none" : ""; });
    set("deals", d.state === "ended" ? "This sale ended " + end
      : d.state === "upcoming" ? "Starts " + shortDate(parseHolidayDate(deals.dataset.from))
      : d.left === 0 ? "Last day today" : days(d.left) + " left, ends " + end);
  }
  // Pick a warehouse: its own hours, and its own clock.
  function choose(page) {
    var rows = data && data.states[stateSelect.value] || [];
    var row = rows.filter(function (r) { return r[1] === page; })[0];
    store = row ? storeFromData(data, row) : null;
    storeSelect.value = row ? page : "";
    remember(row ? stateSelect.value + "|" + page : "");
    set("note", store ? "Its own hours, read from Costco.com " + holidayLongDate(parseHolidayDate(data.checked)).replace(/^\w+, /, "") + "." : "Usual U.S. hours.");
    link.href = store ? "https://www.costco.com/w/-/" + store.page : "/costco-hours/";
    link.textContent = store ? "Costco page" : "All store hours";
    if (store) link.rel = "nofollow noopener"; else link.removeAttribute("rel");
    draw();
  }
  function fillStores(page) {
    var state = stateSelect.value;
    storeSelect.disabled = true;
    storeSelect.textContent = "";
    storeSelect.add(new Option(state ? "Loading\u2026" : "Your warehouse", ""));
    if (!state) { choose(""); return; }
    (data ? Promise.resolve(data) : fetch("/warehouse-hours.json").then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })).then(function (d) {
      data = d;
      if (stateSelect.value !== state) return;
      storeSelect.textContent = "";
      storeSelect.add(new Option("Choose a warehouse", ""));
      (d.states[state] || []).forEach(function (r) { storeSelect.add(new Option(r[0], r[1])); });
      storeSelect.disabled = false;
      choose(page || "");
    }).catch(function () {
      choose("");
      storeSelect.options[0].textContent = "Did not load";
      set("note", "List did not load, so these are usual U.S. hours. Pick the state again.");
    });
  }
  stateSelect.addEventListener("change", function () { fillStores(""); });
  storeSelect.addEventListener("change", function () { choose(storeSelect.value); });
  draw();
  var saved = recall().split("|");
  stateSelect.value = saved[0];
  if (stateSelect.value) fillStores(saved[1]); else stateSelect.value = "";
  copyList();
  ticker.classList.add("ready");
  setInterval(draw, 15000);
  // Phones pause timers in the background, so refresh when the page is back.
  document.addEventListener("visibilitychange", function () { if (!document.hidden) draw(); });

  // Recalls: replace the built-in list with the latest one.
  function loadRecalls() {
    fetch("/api/recalls").then(function (r) { return r.ok ? r.json() : null; }).then(function (data) {
      if (!data || !data.recalls.length) return;
      var ul = document.getElementById("recall-list");
      ul.textContent = "";
      data.recalls.slice(0, 3).forEach(function (r) {
        var li = document.createElement("li"), time = document.createElement("time"), a = document.createElement("a");
        time.dateTime = r.date;
        time.textContent = shortDate(parseHolidayDate(r.date));
        a.href = r.url;
        a.rel = "nofollow noopener";
        a.textContent = r.title;
        li.appendChild(time);
        li.appendChild(a);
        ul.appendChild(li);
      });
      set("recall", data.recalls[0].title);
      set("recall-checked", "Updated " + shortDate(Date.parse(data.checked)));
      copyList();
    }).catch(function () {});
  }
  loadRecalls();
  setInterval(loadRecalls, 3600000);

  // Gold Star or Executive.
  var range = document.getElementById("spend");
  var money = function (n) { return "$" + n.toLocaleString("en-US", { maximumFractionDigits: 0 }); };
  function compare() {
    var m = liveMembership(+range.value);
    var gain = Math.round(m.gain);
    set("spend", money(+range.value));
    set("reward", money(m.reward));
    set("net", m.gain > 65 ? money(Math.round(m.gain) - 65) + " ahead" : money(65 - Math.round(m.gain)));
    document.querySelector(".tier-gold").classList.toggle("is-pick", gain < 0);
    document.querySelector(".tier-exec").classList.toggle("is-pick", gain > 0);
    set("pick", gain > 0 ? "Executive leaves you " + money(gain) + " a year ahead."
      : gain < 0 ? "Gold Star is " + money(-gain) + " a year cheaper." : "It is even. Either one works.");
  }
  range.addEventListener("input", compare);
  compare();
})();

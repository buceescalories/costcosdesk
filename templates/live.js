// Live parts of the homepage: open or closed now, days left on the current
// savings, the next closed day, recent recalls and the membership slider.
// Hours and the holiday calendar come from tools.js, so the homepage and the
// guide tools can never disagree.

var LIVE_DAY = 86400000;

// Hours for one day in minutes after midnight. null = closed all day,
// "unpublished" = a short day whose hours Costco has not published.
function liveHours(kind, ms) {
  var c = classifyHolidayDate(ms);
  var dow = holidayDateParts(ms).dow;
  if (c.kind === "closed") return null;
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

function liveNextOpen(kind, ms) {
  for (var i = 1; i < 9; i++) {
    var h = liveHours(kind, ms + i * LIVE_DAY);
    if (!h) continue;
    var day = i === 1 ? "tomorrow" : HOLIDAY_WEEKDAYS[holidayDateParts(ms + i * LIVE_DAY).dow];
    return h === "unpublished" ? "Opens " + day + " on short hours" : "Opens " + day + " at " + liveClock(h.open);
  }
  return "";
}

// kind: "warehouse", "gas" or "pharmacy". ms: the local date as UTC midnight.
// min: minutes after local midnight. state: open, soon, some, closed, check.
function liveStatus(kind, ms, min) {
  var c = classifyHolidayDate(ms);
  var h = liveHours(kind, ms);
  if (h === null) {
    return { state: "closed", label: "Closed today", detail: (c.kind === "closed" ? c.name + ". " : "") + liveNextOpen(kind, ms) };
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
      ? { state: "soon", label: "Closing soon", detail: "Closes in " + liveWait(left) }
      : { state: "open", label: "Open now", detail: "Closes at " + liveClock(h.close) + ", in " + liveWait(left) };
  }
  if (h.late && min < h.late) return { state: "some", label: "Some open", detail: "Many closed at " + liveClock(h.close) + ". Others stay open to " + liveClock(h.late) };
  return { state: "closed", label: "Closed now", detail: liveNextOpen(kind, ms) };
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
  module.exports = { liveStatus: liveStatus, liveNextClosure: liveNextClosure, liveDeals: liveDeals, liveMembership: liveMembership, liveNow: liveNow, liveZone: liveZone };
}

if (typeof document !== "undefined" && document.getElementById("live-zone")) (function () {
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
  var select = document.getElementById("live-zone");
  var zones = Array.prototype.map.call(select.options, function (o) { return o.value; });
  select.value = liveZone(Intl.DateTimeFormat().resolvedOptions().timeZone, zones, new Date());
  var deals = document.getElementById("deals");
  function draw() {
    var now = liveNow(select.value, new Date());
    ["warehouse", "gas", "pharmacy"].forEach(function (kind) {
      var s = liveStatus(kind, now.ms, now.min);
      set(kind + "-label", s.label);
      set(kind + "-detail", s.detail);
      all('[data-state="' + kind + '"]').forEach(function (el) { el.setAttribute("data-is", s.state); });
    });
    set("time", HOLIDAY_WEEKDAYS[holidayDateParts(now.ms).dow] + ", " + shortDate(now.ms) + ", " + formatMinutes(now.min));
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
  select.addEventListener("change", draw);
  draw();
  copyList();
  ticker.classList.add("ready");
  setInterval(draw, 15000);

  // Recalls: replace the built-in list with the latest one.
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

  // Gold Star or Executive.
  var range = document.getElementById("spend");
  var money = function (n) { return "$" + n.toLocaleString("en-US", { maximumFractionDigits: 0 }); };
  function compare() {
    var m = liveMembership(+range.value);
    var gain = Math.round(m.gain);
    set("spend", money(+range.value));
    set("reward", money(m.reward));
    set("pick", gain > 0 ? "Executive leaves you " + money(gain) + " a year ahead."
      : gain < 0 ? "Gold Star is " + money(-gain) + " a year cheaper." : "It is even. Either one works.");
  }
  range.addEventListener("input", compare);
  compare();
})();

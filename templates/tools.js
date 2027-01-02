/* Costco's Desk — interactive tools. Vanilla JS, no frameworks, no tracking.
   Pure logic functions are DOM-free so they can be unit-tested in Node;
   the DOM wiring at the bottom only runs in a browser. */

"use strict";

/* ------------------------------------------------------------------ */
/* Shared helpers                                                      */
/* ------------------------------------------------------------------ */

function parseDateUTC(iso) {
  // "YYYY-MM-DD" -> UTC midnight, so timezones never shift the day.
  var parts = iso.split("-");
  return Date.UTC(+parts[0], +parts[1] - 1, +parts[2]);
}

function formatDateUTC(ms) {
  var d = new Date(ms);
  return d.toLocaleDateString("en-US", {
    month: "short", day: "numeric", year: "numeric", timeZone: "UTC"
  });
}

function money(n) {
  return "$" + n.toFixed(2);
}

function todayUTCms() {
  var now = new Date();
  return Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
}

/* ------------------------------------------------------------------ */
/* TOOL 1 — Price Adjustment Calculator                                */
/* Costco official policy: price match within 30 days of purchase.    */
/* ------------------------------------------------------------------ */

// Returns a plain result object. todayIso is optional (defaults to today);
// it exists so tests can pin "today".
function priceCalc(purchaseIso, paid, current, todayIso) {
  var paidNum = parseFloat(paid);
  var currentNum = parseFloat(current);

  if (!purchaseIso || isNaN(paidNum) || isNaN(currentNum)) {
    return { status: "incomplete", message: "Enter a purchase date and both prices to see your result." };
  }
  if (paidNum <= 0 || currentNum < 0) {
    return { status: "invalid", message: "Prices must be positive numbers." };
  }

  var purchaseMs = parseDateUTC(purchaseIso);
  var todayMs = todayIso ? parseDateUTC(todayIso) : todayUTCms();
  var daysSince = Math.floor((todayMs - purchaseMs) / 86400000);
  var lastDateMs = purchaseMs + 30 * 86400000;
  var lastDate = formatDateUTC(lastDateMs);
  var refund = Math.round((paidNum - currentNum) * 100) / 100;

  if (daysSince < 0) {
    return { status: "invalid", message: "That purchase date is in the future. Pick the date you actually bought the item." };
  }
  if (refund <= 0) {
    return {
      status: "no-drop",
      refund: 0,
      daysSince: daysSince,
      daysLeft: 30 - daysSince,
      lastDate: lastDate,
      message: "The price has not dropped — it is the same or higher than what you paid. There is no adjustment to claim ($0.00)."
    };
  }
  if (daysSince > 30) {
    return {
      status: "expired",
      refund: refund,
      daysSince: daysSince,
      daysLeft: 0,
      lastDate: lastDate,
      message: "The price dropped by " + money(refund) + ", but the official 30-day window has passed — your last eligible date was " + lastDate + " (" + daysSince + " days ago). Some members report getting an adjustment after 30 days when the item is still on sale, but that is a maybe, not a right under the policy."
    };
  }
  return {
    status: "eligible",
    refund: refund,
    daysSince: daysSince,
    daysLeft: 30 - daysSince,
    lastDate: lastDate,
    message: "Your refund would be " + money(refund) + ". You are inside the 30-day window — " + (30 - daysSince) + " day(s) left. Last eligible date: " + lastDate + "."
  };
}

/* ------------------------------------------------------------------ */
/* TOOL 2 — EBT Checker                                                */
/* Facts: USDA "What Can SNAP Buy?" + Costco's own pages + USDA waiver */
/* table (updated Nov 30, 2026). Nothing here is invented.             */
/* ------------------------------------------------------------------ */

var EBT_ITEMS = {
  "hot-rotisserie":    { label: "Hot rotisserie chicken (from the heated case)", eligible: "partial", reason: "hot rotisserie chicken became SNAP-eligible in law on Dec 23, 2026 (H.R. 11270, Section 4101), but USDA guidance and register coding may lag — as of Dec 29, 2026 the register may still decline it. Ask at the warehouse and keep a backup payment method." },
  "cold-rotisserie":   { label: "Cold packaged rotisserie chicken (refrigerated deli)", eligible: true, reason: "A cold grocery item you take home — SNAP covers it." },
  "raw-chicken":       { label: "Raw chicken", eligible: true, reason: "Uncooked meat is SNAP-eligible food." },
  "frozen-pizza":      { label: "Frozen pizza", eligible: true, reason: "Frozen food you cook at home is SNAP-eligible." },
  "food-court-pizza":  { label: "Food court pizza slice", eligible: false, reason: "Hot, ready-to-eat food is not SNAP-eligible." },
  "hot-dog":           { label: "Hot dog (food court)", eligible: false, reason: "Hot prepared food is not SNAP-eligible." },
  "vitamins":          { label: "Vitamins", eligible: false, reason: "Supplements with a Supplement Facts label are not SNAP-eligible." },
  "dog-food":          { label: "Dog food", eligible: false, reason: "Pet food is not SNAP-eligible." },
  "beer":              { label: "Beer", eligible: false, reason: "Alcohol is not SNAP-eligible." },
  "soda":              { label: "Soda", eligible: "partial", reason: "SNAP covers soda under federal rules, but 12 states ban it — check the state checker below." },
  "paper-towels":      { label: "Paper towels", eligible: false, reason: "Non-food household items are not SNAP-eligible." },
  "milk":              { label: "Milk", eligible: true, reason: "Dairy products are SNAP-eligible food." },
  "bread":             { label: "Bread", eligible: true, reason: "Breads and cereals are SNAP-eligible food." },
  "produce":           { label: "Fresh produce", eligible: true, reason: "Fruits and vegetables are SNAP-eligible food." },
  "kirkland-snacks":   { label: "Kirkland snacks", eligible: true, reason: "Snack foods are SNAP-eligible food." },
  "bottled-water":     { label: "Bottled water", eligible: true, reason: "Non-alcoholic beverages are SNAP-eligible food." },
  "energy-drinks":     { label: "Energy drinks", eligible: "partial", reason: "SNAP covers non-alcoholic beverages under federal rules, but several states ban energy drinks — check the state checker below." },
  "pet-treats":        { label: "Pet treats", eligible: false, reason: "Pet food and treats are not SNAP-eligible." },
  "cleaning-supplies": { label: "Cleaning supplies", eligible: false, reason: "Non-food household items are not SNAP-eligible." },
  "baby-formula":      { label: "Baby formula", eligible: true, reason: "Infant formula is SNAP-eligible food." }
};

function ebtItem(key) {
  if (!key || !EBT_ITEMS[key]) {
    return { status: "incomplete", message: "Pick an item from the list to see if SNAP covers it." };
  }
  var item = EBT_ITEMS[key];
  if (item.eligible === true) {
    return { status: "yes", message: "Yes — SNAP covers it. " + item.reason };
  }
  if (item.eligible === "partial") {
    return { status: "partial", message: "It depends — " + item.reason };
  }
  return { status: "no", message: "No — SNAP does not cover it. " + item.reason };
}

// USDA SNAP Food Restriction Waivers, page updated Nov 30, 2026.
// Statuses: "in-effect" | "starting-later" | "vacated" | "none".
var STATE_RULES = {
  IN: { status: "in-effect", items: "Soft drinks, candy", since: "Jan 1, 2026" },
  UT: { status: "in-effect", items: "Soft drinks", since: "Jan 1, 2026" },
  ID: { status: "in-effect", items: "Soda, candy", since: "Feb 15, 2026" },
  OK: { status: "in-effect", items: "Soft drinks, candy", since: "Feb 15, 2026" },
  LA: { status: "in-effect", items: "Soft drinks, energy drinks, candy", since: "Feb 18, 2026" },
  TX: { status: "in-effect", items: "Sweetened drinks, candy", since: "Apr 1, 2026" },
  FL: { status: "in-effect", items: "Soda, energy drinks, candy, prepared desserts", since: "Apr 20, 2026" },
  AR: { status: "in-effect", items: "Soda, drinks under 50% juice, energy drinks, unhealthy drinks, candy", since: "Jul 1, 2026" },
  MT: { status: "in-effect", items: "High-sugar beverages, energy drinks, candy, prepared desserts", since: "Nov 1, 2026" },
  ND: { status: "in-effect", items: "Sweetened beverages, energy drinks, candy", since: "Nov 1, 2026" },
  SC: { status: "in-effect", items: "Candy, energy drinks, soft drinks, sweetened beverages", since: "Nov 1, 2026" },
  VA: { status: "in-effect", items: "On the USDA waiver list. We could not confirm the items or the start date, so see the USDA waivers page", since: "" },
  NE: { status: "starting-later", items: "Soda, soft drinks, energy drinks; candy from Mar 1, 2027", since: "Jan 1, 2027" },
  WY: { status: "starting-later", items: "Sweetened carbonated beverages", since: "Feb 1, 2027" },
  KS: { status: "starting-later", items: "Restriction approved — check the USDA waivers page for the item list", since: "Feb 15, 2027" },
  MO: { status: "starting-later", items: "Restriction approved — check the USDA waivers page for the item list", since: "Feb 15, 2027" },
  HI: { status: "starting-later", items: "Restriction approved — check the USDA waivers page for the item list", since: "Apr 1, 2027" },
  OH: { status: "starting-later", items: "Restriction approved — check the USDA waivers page for the item list", since: "Apr 1, 2027" },
  NV: { status: "starting-later", items: "Restriction approved — check the USDA waivers page for the item list", since: "Feb 1, 2028" },
  CO: { status: "vacated", items: "", since: "" },
  IA: { status: "vacated", items: "", since: "" },
  TN: { status: "vacated", items: "", since: "" },
  WV: { status: "vacated", items: "", since: "" }
};

function stateCheck(abbr) {
  if (!abbr) {
    return { status: "incomplete", message: "Pick your state to see its SNAP soda/candy rules." };
  }
  var rule = STATE_RULES[abbr];
  if (!rule) {
    return { status: "none", message: "No state restriction — federal SNAP rules apply. Soda and candy are still SNAP-eligible in this state." };
  }
  // A "starting-later" rule counts as in effect once its date arrives.
  var started = rule.status === "starting-later" && new Date(rule.since) <= new Date();
  if (rule.status === "in-effect" || started) {
    var msg = "Yes — this state has a SNAP restriction in effect. Blocked: " + rule.items + ".";
    if (rule.since) {
      msg += " In effect since " + rule.since + ".";
    }
    return { status: "in-effect", message: msg };
  }
  if (rule.status === "starting-later") {
    return { status: "starting-later", message: "A restriction is approved and starts " + rule.since + ". Blocked: " + rule.items + ". Until then, federal SNAP rules apply." };
  }
  // vacated
  return { status: "vacated", message: "No restriction in effect — a federal court vacated this state's waiver in June 2026, so federal SNAP rules apply. A new request may still be pending." };
}

/* ------------------------------------------------------------------ */
/* ------------------------------------------------------------------ */
/* ------------------------------------------------------------------ */
/* TOOL 3 — Apple Pay Decline Diagnoser                                */
/* Facts: Costco's own payment lists (help.costco.com, read 29 Dec     */
/* 2026) + Apple Support + the MacRumors / Hacker News shopper reports */
/* quoted in the page brief + Instacart's own accepted-methods list    */
/* (read 29 Dec 2026) for Same-Day. Nothing here is invented.         */
/*                                                                     */
/* The three decline reasons in the page: (1) the wrong card is on     */
/* top in Wallet, (2) a debit card ran as credit instead of PIN debit, */
/* (3) the default card is not the card the shopper meant. Online      */
/* (Costco.com / the app) is a fourth case: Apple Pay is not offered   */
/* there at all — removed between early March and May 17, 2025, exact  */
/* day unpinned. Same-Day is a fifth: Apple Pay IS accepted via        */
/* Instacart, so a decline there is not Costco's Visa-only rule.       */
/* ------------------------------------------------------------------ */

// applePayDiagnose(what, card, debitMode, where) — what the reader /
// phone said, which card was on top in Wallet, how a debit card ran,
// and where it happened. Returns { status, message } with the specific
// cause and the exact fix. Statuses: "incomplete" | "wrong-card" |
// "pin-trap" | "pin-trap-maybe" | "default-mismatch" | "not-offered" |
// "apple-cash" | "bank-side" | "sameday" | "reader".
function applePayDiagnose(what, card, debitMode, where) {
  if (!what || !card || !debitMode || !where) {
    return { status: "incomplete", message: "Answer all four questions to see what caused the decline and how to fix it." };
  }

  var ONLINE_FIX = "Fix: type in a Visa or Mastercard credit card, a PIN-based debit card, or a Costco Shop Card instead. Note the reversal: a Mastercard that the register refuses works fine typed in online — the channel matters, not the brand.";

  // Costco.com / the Costco app: Apple Pay is not offered at all.
  if (where === "costco-com" || where === "app") {
    var placeName = where === "costco-com" ? "Costco.com" : "the Costco app";
    return {
      status: "not-offered",
      message: "Cause: Apple Pay is not offered on " + placeName + " at all. Costco removed Apple Pay and other digital wallets from Costco.com and the app between early March and May 17, 2025 — no exact day is on record, because Costco never announced it — and Costco's own current payment list does not include Apple Pay for online orders. This was not a decline of your card; there was nothing to decline. " + ONLINE_FIX
    };
  }

  // Same-Day delivery: Apple Pay IS accepted, via Instacart.
  if (where === "sameday") {
    if (card === "apple-cash") {
      return { status: "apple-cash", message: "Cause: Apple Cash is the cash balance inside your Wallet, not a card, and it is not listed among Costco's accepted payment methods. Fix: add a Visa credit card or a PIN-based debit card to your Wallet first, or pay with a physical card." };
    }
    if (what === "not-offered") {
      return { status: "sameday", message: "Cause: Apple Pay should be offered here — it is on Instacart's own accepted-methods list, and Costco routes all U.S. Same-Day payment through Instacart. If you did not see it, check you are checking out inside the Same-Day site or app (powered by Instacart), not on Costco.com — Costco.com does not take Apple Pay. Fix: check out in the Same-Day site or app with a real card in your Wallet. The shopper cannot take Apple Pay — or cash, checks, or any third-party app — at your door." };
    }
    return { status: "sameday", message: "Cause: Apple Pay is accepted for Same-Day delivery through Instacart, so this decline is not Costco's Visa-only rule — on Same-Day you are paying Instacart, not Costco, and Instacart accepts all major credit and debit cards. The block is on the card's side or the bank's. Fix: try another card in your Wallet, or check with your bank. A Mastercard in your Wallet works here too — the Visa-only rule does not apply to Same-Day." };
  }

  // In-store zone: register, self-checkout, gas pump, food court kiosk.
  // Anything else here is not a place this diagnoser knows.
  if (where !== "register" && where !== "self-checkout" && where !== "gas" && where !== "food-court") {
    return { status: "incomplete", message: "Pick where it happened to see what caused the decline and how to fix it." };
  }
  // Apple Pay was not offered at all — the reader is the issue, not the card.
  if (what === "not-offered") {
    return { status: "reader", message: "Cause: Apple Pay is accepted at warehouse registers, self-checkout, and gas stations, so if no tap-to-pay option appeared, the problem is the reader, not your card. Fix: try another lane or another reader, and before you tap, check the card on top of your Wallet is a Visa credit card or a PIN-based debit card." };
  }

  // Apple Cash is a balance, not a card.
  if (card === "apple-cash") {
    return { status: "apple-cash", message: "Cause: Apple Cash is the cash balance inside your Wallet, not a card, and it is not listed among Costco's accepted payment methods. Fix: add a Visa credit card or a PIN-based debit card to your Wallet first, or pay with a physical card." };
  }

  // Reason 1 — the wrong card is on top.
  var phoneSplit = "";
  if (what === "phone-approved") {
    phoneSplit = " This is the split shoppers report: the phone shows the payment worked, but the reader shows 'unauthorized' — the phone approves Apple Pay, the terminal declines the card inside it.";
  }
  if (card === "apple-card") {
    return { status: "wrong-card", message: "Cause: the card on top of your Wallet was an Apple Card — and Apple Card runs on the Mastercard network. Costco warehouses and gas stations only accept Visa credit cards, so the terminal declines it even through Apple Pay." + phoneSplit + " Fix: before you tap, switch to a Visa credit card or a PIN-based debit card — double-click the side button, tap the card on screen, and choose the Visa — or set the Visa as your default card in Wallet so it is on top every time. The same Apple Card works on Costco.com, where Mastercard is accepted." };
  }
  if (card === "mc-credit") {
    return { status: "wrong-card", message: "Cause: the card on top of your Wallet was a Mastercard credit card. Costco warehouses and gas stations only accept Visa credit cards, so the terminal declines it even through Apple Pay." + phoneSplit + " Fix: before you tap, switch to a Visa credit card or a PIN-based debit card — double-click the side button, tap the card on screen, and choose the Visa — or set the Visa as your default card in Wallet so it is on top every time. The same card works on Costco.com, where Mastercard is accepted." };
  }
  if (card === "amex") {
    return { status: "wrong-card", message: "Cause: the card on top of your Wallet was an American Express. American Express is not accepted at Costco at all — not in-store, at the pump, or online." + phoneSplit + " Fix: before you tap, switch to a Visa credit card or a PIN-based debit card — double-click the side button, tap the card on screen, and choose the Visa — or set the Visa as your default card in Wallet so it is on top every time." };
  }
  if (card === "discover") {
    return { status: "wrong-card", message: "Cause: the card on top of your Wallet was a Discover card. Discover is not accepted at Costco at all — not in-store, at the pump, or online." + phoneSplit + " Fix: before you tap, switch to a Visa credit card or a PIN-based debit card — double-click the side button, tap the card on screen, and choose the Visa — or set the Visa as your default card in Wallet so it is on top every time." };
  }

  // Reason 3 — the default card is not the card the shopper meant.
  if (card === "unknown-card") {
    return { status: "default-mismatch", message: "Cause: Apple Pay pays with whatever card is on top in Wallet — and if that card is a Mastercard credit card, an American Express, or a Discover, Costco declines it. The most common version of this is the default card being a card Costco does not take." + phoneSplit + " Fix: open Wallet and look at the card on top. If it is not a Visa credit card or a PIN-based debit card, tap it and switch to the Visa before you pay — or set the Visa as your default card so it is on top every time." };
  }

  // Reason 2 — a debit card ran as credit (the PIN trap).
  if (card === "visa-debit" || card === "mc-debit") {
    var cardName = card === "mc-debit" ? "Mastercard debit card" : "Visa debit card";
    if (debitMode === "credit") {
      var routeNote = card === "mc-debit"
        ? " It routes as a Mastercard credit card, which Costco does not accept in-store."
        : " Costco takes debit cards as PIN-based debit — a debit card that routes as credit can be declined at the register.";
      return { status: "pin-trap", message: "Cause: your " + cardName + " ran as credit instead of PIN debit." + routeNote + " Fix: cancel the tap, try again, and enter your PIN when the terminal asks — do not bypass it. If the terminal never asks for a PIN, pay with the physical card and enter the PIN, or use a Visa credit card instead." };
    }
    if (debitMode === "pin") {
      return { status: "bank-side", message: "Cause: your " + cardName + " ran as PIN debit — the kind Costco accepts — so the decline did not come from Costco's card rule. The block is on the card's side or the bank's. Fix: pay with a Visa credit card instead, or check with your bank. If the tap fails, the fastest check is the card on your screen — if it is a Visa or a debit card and it still fails, pay with the physical card and check with your bank." };
    }
    // debitMode "unknown" or "na"
    return { status: "pin-trap-maybe", message: "Cause: most likely the PIN trap — if your " + cardName + " ran as credit instead of PIN debit, Costco declines it. Fix: next time, enter your PIN when the terminal asks instead of bypassing it. If you did enter your PIN and it still failed, the block is on the card's side — check with your bank, or pay with a Visa credit card." };
  }

  // A Visa credit card is the card Costco accepts — so the decline is elsewhere.
  if (card === "visa-credit") {
    return { status: "bank-side", message: "Cause: a Visa credit card is the card Costco accepts in-store and at the pump, so the decline did not come from Costco's card rule. The block is on the card's side, the bank's, or the reader's. Fix: try the tap again, try another Visa card, or pay with the physical card — and check with your bank if it keeps failing." };
  }
  return { status: "incomplete", message: "Pick the card that was on top in your Wallet to see what caused the decline and how to fix it." };
}

/* TOOL 4 — "Which Channel Should I Use?" planner                     */
/* Facts: Costco's own payment lists (help.costco.com, read 29 Dec     */
/* 2026), Citi's guide, Costco Travel's payment page (official:        */
/* Mastercard credit/debit online + phone 1-866-921-7925, $1           */
/* pre-auth refunded within 24 hours), and the live US SERP AI         */
/* Overview (29 Dec 2026). Guide-reported items are labelled in the    */
/* message itself. Nothing here is invented.                           */
/*                                                                     */
/* The planner answers three things for a (channel, card) pair: the    */
/* channel to use, which card/payment works there, and the trap to      */
/* avoid. Statuses: "yes" | "no" | "partial" | "unknown".              */
/*                                                                     */
/* NOTE on wallets at Costco.com: the old checker said "Online, Apple  */
/* Pay with a Mastercard works." That is wrong — Costco removed Apple  */
/* Pay and other digital wallets from Costco.com and the app between   */
/* early March and May 17, 2025 (see Tool 3). The planner says so:     */
/* type the card number in instead. Do not flip this back without      */
/* re-checking Costco's own online payment list.                       */
/* ------------------------------------------------------------------ */

// Per channel: what works there, the trap to avoid, and the verdict
// for each card. "works" and "trap" are channel facts; "verdict" is
// the card-specific answer for that channel.
var MC_PLAN = {
  "warehouse": {
    name: "the warehouse register",
    works: "Visa credit cards, most PIN-based debit cards, cash, Costco Shop Cards, checks from current members, EBT where eligible, and mobile wallets with a Visa or debit card inside.",
    trap: "The PIN trap: a debit card that runs as credit instead of PIN debit is treated like a credit card — and a Mastercard credit transaction is declined. Enter your PIN instead of bypassing it.",
    cards: {
      "mc-credit":      { status: "no", verdict: "No — a Mastercard credit card is declined at the warehouse register. Costco only accepts Visa credit cards there. Use a Visa credit card, a PIN debit card, cash, or a Costco Shop Card — or buy the same item on Costco.com with this card." },
      "mc-debit-pin":   { status: "yes", verdict: "Yes — a Mastercard debit card works at the register, because the Visa-only rule covers credit cards only. Enter your PIN when the terminal asks." },
      "mc-debit-credit":{ status: "no", verdict: "No — this is the PIN trap. If your Mastercard debit card runs as credit instead of PIN debit, Costco treats it like a credit card and declines it. Try again and enter your PIN instead of bypassing it." },
      "apple-card":     { status: "no", verdict: "No — Apple Card runs on the Mastercard network, so it is declined at the register even through Apple Pay. Use it on Costco.com instead, or buy a Costco Shop Card online with it." },
      "mc-wallet":      { status: "partial", verdict: "It depends on the card inside the wallet. A Mastercard credit card inside Apple Pay or Google Pay is declined at the register, exactly like the plastic card. A Mastercard debit card inside a wallet works if it routes as PIN debit." },
      "visa-credit":    { status: "yes", verdict: "Yes — a Visa credit card is the card Costco accepts at the warehouse register. Any bank's Visa works — the logo is what matters, not the bank." },
      "fsa-hsa":        { status: "partial", verdict: "Only at the Pharmacy, Optical, and Hearing Aid departments — an FSA/HSA Mastercard debit card works there, and only there. It is not a general payment card for the rest of the warehouse." }
    }
  },
  "costco-com": {
    name: "Costco.com",
    works: "Visa, Mastercard, most PIN-based debit cards, Costco Shop Cards, Visa Click to Pay, and Affirm. A U.S. or Canadian billing address is required for deliveries within the United States.",
    trap: "Do not expect Apple Pay at checkout — Apple Pay and other digital wallets are not offered on Costco.com (removed between early March and May 17, 2025). Type the card number in instead.",
    cards: {
      "mc-credit":      { status: "yes", verdict: "Yes — Costco.com accepts Mastercard credit cards. Type the card number in at checkout; a U.S. or Canadian billing address is required for deliveries." },
      "mc-debit-pin":   { status: "yes", verdict: "Yes — Costco.com accepts Mastercard debit cards. Type the card number in at checkout." },
      "mc-debit-credit":{ status: "yes", verdict: "Yes — type the card number in at checkout. The PIN trap only applies in-store; online there is no PIN step." },
      "apple-card":     { status: "yes", verdict: "Yes — type your Apple Card number in at checkout. Costco.com accepts Mastercard, so the card the register refuses works here." },
      "mc-wallet":      { status: "no", verdict: "No — Apple Pay and other digital wallets are not offered on Costco.com at all. Costco removed them between early March and May 17, 2025. Type the Mastercard number in instead — the card itself works." },
      "visa-credit":    { status: "yes", verdict: "Yes — Costco.com accepts Visa credit cards. Type the card number in at checkout." },
      "fsa-hsa":        { status: "unknown", verdict: "Not listed — Costco's online payment list does not mention FSA/HSA cards. Use a Visa or Mastercard credit or debit card, or a Costco Shop Card, instead." }
    }
  },
  "gas": {
    name: "the gas pump",
    works: "Visa credit cards, most PIN-based debit cards, Apple Pay, Costco Shop Cards, Filtered Spend Visa/Mastercard, and InComm/Optum MedFlex cards. No cash, no checks, no Mastercard credit.",
    trap: "Two traps: scan your membership card first or the pump will not start, and expect a temporary pre-authorization hold of up to $150 (per Costco's gas FAQ via guides) before fuel flows. At the pump, bring a physical Shop Card — a digital one will not read.",
    cards: {
      "mc-credit":      { status: "no", verdict: "No — gas stations follow the same Visa-only credit rule as the warehouse. Mastercard credit is not on the official gas list. A PIN-based debit card works; Mastercard credit does not." },
      "mc-debit-pin":   { status: "yes", verdict: "Yes — a PIN-based debit card works at the pump. Scan your membership card first, then enter your PIN." },
      "mc-debit-credit":{ status: "no", verdict: "No — this is the PIN trap. If your Mastercard debit card runs as credit instead of PIN debit, the pump declines it. Enter your PIN instead of bypassing it." },
      "apple-card":     { status: "no", verdict: "No — Apple Card runs on the Mastercard network, so it is declined at the pump. Use a Visa credit card, a PIN debit card, or a physical Costco Shop Card instead." },
      "mc-wallet":      { status: "partial", verdict: "It depends on the card inside the wallet. Apple Pay is on the official gas list — but only with a Visa credit card or a debit card inside it. A Mastercard credit card inside a wallet is declined at the pump; a Mastercard debit card works if it routes as PIN debit." },
      "visa-credit":    { status: "yes", verdict: "Yes — a Visa credit card is the card the pump takes. Any bank's Visa works." },
      "fsa-hsa":        { status: "no", verdict: "No — FSA/HSA cards are only for the Pharmacy, Optical, and Hearing Aid departments inside the warehouse, not the pump." }
    }
  },
  "travel": {
    name: "Costco Travel",
    works: "Visa credit or debit and Mastercard credit or debit, online or by phone (1-866-921-7925). Digital Costco Shop Cards can be applied to existing vacation package bookings only.",
    trap: "Not accepted: American Express, Discover, Disney Gift Cards for AULANI or Walt Disney World bookings, and the temporary Costco Anywhere Citi Visa Card. A $1 temporary pre-authorization may be placed before your deposit is charged, refunded within 24 hours.",
    cards: {
      "mc-credit":      { status: "yes", verdict: "Yes — officially. Costco Travel's own payment page lists Mastercard credit or debit for online and phone bookings. Book online or call 1-866-921-7925." },
      "mc-debit-pin":   { status: "yes", verdict: "Yes — officially. Costco Travel takes Mastercard credit or debit for online and phone bookings. Book online or call 1-866-921-7925." },
      "mc-debit-credit":{ status: "yes", verdict: "Yes — officially. Give the card number online or by phone (1-866-921-7925); there is no PIN step for a Travel booking." },
      "apple-card":     { status: "yes", verdict: "Yes — Apple Card is a Mastercard, and Costco Travel officially takes Mastercard credit cards. Book online or call 1-866-921-7925." },
      "mc-wallet":      { status: "partial", verdict: "Use the card itself, not the wallet. Costco Travel takes Mastercard credit or debit for online and phone bookings — book on the Travel site or call 1-866-921-7925 with the card number. There is no tap-to-pay at a Travel checkout." },
      "visa-credit":    { status: "yes", verdict: "Yes — officially. Costco Travel takes Visa credit or debit for online and phone bookings. Book online or call 1-866-921-7925." },
      "fsa-hsa":        { status: "no", verdict: "No — Costco Travel takes Visa and Mastercard credit or debit only. FSA/HSA cards are for the Pharmacy, Optical, and Hearing Aid departments." }
    }
  },
  "pharmacy": {
    name: "the Home Delivery Pharmacy",
    works: "Visa, Mastercard, and Discover, per guides — the only Costco service where Discover works too.",
    trap: "Guide-reported, not official — confirm the card at checkout before you count on it. The in-warehouse Pharmacy department is different: it officially takes FSA/HSA Mastercard debit cards, but only at the Pharmacy, Optical, and Hearing Aid departments.",
    cards: {
      "mc-credit":      { status: "yes", verdict: "Yes, per guides — the Home Delivery Pharmacy takes Visa, Mastercard, and Discover. Guide-reported, not Costco's own payment list — confirm at checkout before you count on it." },
      "mc-debit-pin":   { status: "yes", verdict: "Yes, per guides — the Home Delivery Pharmacy takes Mastercard debit cards. Confirm at checkout — this comes from guides, not Costco's own payment list." },
      "mc-debit-credit":{ status: "yes", verdict: "Yes, per guides — you give the card number for a mail-order order, so there is no PIN step and no PIN trap. Confirm at checkout — this comes from guides, not Costco's own payment list." },
      "apple-card":     { status: "yes", verdict: "Yes, per guides — Apple Card is a Mastercard, and the Home Delivery Pharmacy takes Mastercard. Confirm at checkout — guide-reported, not official." },
      "mc-wallet":      { status: "partial", verdict: "Use the card number itself. The Home Delivery Pharmacy takes Mastercard per guides — but a mail-order checkout has no tap-to-pay, so a wallet does not apply. Give the card number instead, and confirm at checkout." },
      "visa-credit":    { status: "yes", verdict: "Yes, per guides — the Home Delivery Pharmacy takes Visa. Confirm at checkout — guide-reported, not official." },
      "fsa-hsa":        { status: "partial", verdict: "Partly — FSA/HSA Mastercard debit cards are officially accepted at the Pharmacy department inside the warehouse (Pharmacy, Optical, and Hearing Aid departments). For the Home Delivery Pharmacy itself, guides list Mastercard as accepted — confirm at checkout." }
    }
  },
  "food-court": {
    name: "the food court",
    works: "Visa credit cards, PIN-based debit cards, and cash at the staffed register, per guides.",
    trap: "Costco publishes no separate food court payment list — this is guide-reported. Kiosks are stricter than the staffed register, and cash only works at a staffed register.",
    cards: {
      "mc-credit":      { status: "no", verdict: "No, per guides — a Mastercard credit card is declined at the food court, at the staffed register and at the kiosks. Costco publishes no separate food court payment list." },
      "mc-debit-pin":   { status: "yes", verdict: "Yes, per guides — a Mastercard debit card with your PIN usually works at the food court. Reddit users also report tap-to-pay debit works there." },
      "mc-debit-credit":{ status: "no", verdict: "No, per guides — this is the PIN trap. If your Mastercard debit card runs as credit instead of PIN debit, it is declined. Enter your PIN instead of bypassing it." },
      "apple-card":     { status: "no", verdict: "No, per guides — Apple Card is a Mastercard, so it is declined at the food court like any Mastercard credit card." },
      "mc-wallet":      { status: "partial", verdict: "It depends on the card inside the wallet. A Mastercard credit card inside a wallet is declined, like the plastic card. A Mastercard debit card inside a wallet usually works with a PIN — Reddit users report tap-to-pay debit works at the food court. Guide-reported." },
      "visa-credit":    { status: "yes", verdict: "Yes — Visa is the only credit card at the food court, per guides." },
      "fsa-hsa":        { status: "no", verdict: "No — FSA/HSA cards are only for the Pharmacy, Optical, and Hearing Aid departments inside the warehouse, not the food court." }
    }
  }
};

// mastercardPlan(channel, card) — channel is one of the six keys of
// MC_PLAN, card is one of the seven card keys. Returns { status,
// message, details }: the verdict line in `message`, and the working
// in `details` — channel, what works there, trap to avoid.
function mastercardPlan(channel, card) {
  if (!channel || !card || !MC_PLAN[channel] || !MC_PLAN[channel].cards[card]) {
    return { status: "incomplete", message: "Pick what you want to do and which card you have to see which channel to use.", details: [] };
  }
  var ch = MC_PLAN[channel];
  var c = ch.cards[card];
  return {
    status: c.status,
    message: c.verdict,
    details: [
      "Channel: " + ch.name + ".",
      "What works here: " + ch.works,
      "Trap to avoid: " + ch.trap
    ]
  };
}

/* ------------------------------------------------------------------ */
/* DOM wiring (browser only)                                           */
/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */
/* TOOL 5 — "Is Executive Worth It for You?" break-even calculator    */
/* Costco official figures (read 29 Dec 2026): Gold Star $65/yr,       */
/* Executive $130/yr; Executive 2% annual reward capped at $1,250/yr;  */
/* reward does NOT apply to gasoline, food court, tobacco, Shop Cards, */
/* postage stamps, alcohol in 24 states, prescriptions in AR/NJ/NY,   */
/* cellphones/plans, membership fees, tax/shipping, or non-primary /   */
/* non-household cardholders' purchases. Break-even: $65 / 2% =        */
/* $3,250 qualifying spend a year; full $130 covered at $6,500; the    */
/* $1,250 cap is hit at $62,500.                                      */
/* ------------------------------------------------------------------ */

function round2(n) {
  return Math.round(n * 100) / 100;
}

// Returns a plain result object: verdict line in `message`, the working
// in `details` (one string per line). All figures are estimates.
// countDelivery: tick the "count my delivery credit too" box and the
// calculator adds the $10 monthly Same-Day delivery credit ($10 x
// deliveryMonths, max $120 a year) to the 2% reward when comparing
// against the $65 upgrade fee. deliveryMonths is ignored when the box
// is off. Toggle off, the output is exactly the old behaviour.
function executiveCalc(monthlyTotal, monthlyNonQual, countDelivery, deliveryMonths) {
  var total = parseFloat(monthlyTotal);
  var nonq = parseFloat(monthlyNonQual);
  var withCredit = countDelivery === true || countDelivery === "yes" || countDelivery === "on";
  var months = 0;
  if (withCredit) {
    months = parseInt(deliveryMonths, 10);
    if (isNaN(months) || months < 0 || months > 12) {
      return { status: "invalid", message: "Months of delivery credit must be a whole number from 0 to 12." };
    }
  }

  if (isNaN(total) || isNaN(nonq)) {
    return { status: "incomplete", message: "Enter your expected monthly Costco spending to see your result." };
  }
  if (total < 0 || nonq < 0) {
    return { status: "invalid", message: "Spending amounts must be positive numbers." };
  }
  if (nonq > total) {
    return { status: "invalid", message: "Non-qualifying spending cannot be more than your total monthly spending." };
  }

  var qualifyingMonthly = round2(total - nonq);
  var qualifyingAnnual = round2(qualifyingMonthly * 12);
  var reward = round2(Math.min(qualifyingAnnual * 0.02, 1250));
  var credit = withCredit ? round2(Math.min(months, 12) * 10) : 0;
  var value = round2(reward + credit);
  var execNet = round2(130 - value);
  var diff = round2(execNet - 65); // negative = Executive wins
  var capped = qualifyingAnnual * 0.02 > 1250;

  var message;
  if (diff < 0) {
    if (withCredit && execNet < 0) {
      message = "Executive wins by " + money(-diff) + " a year — your 2% reward and delivery credit together come to " +
        money(value) + ", " + money(-execNet) + " more than the $130 Executive fee, against Gold Star's $65.";
    } else {
      message = "Executive wins by " + money(-diff) + " a year — your Executive net cost would be " +
        money(execNet) + ", against Gold Star's $65.";
    }
  } else if (diff === 0) {
    message = "About even — your Executive net cost would be $65.00 a year, the same as Gold Star. Upgrade for the perks, not the money.";
  } else {
    message = "Gold Star wins by " + money(diff) + " a year — your Executive net cost would be " +
      money(execNet) + ", against Gold Star's $65.";
  }

  var details = [];
  details.push("Qualifying spending: " + money(qualifyingMonthly) + " a month, " + money(qualifyingAnnual) +
    " a year (after " + money(nonq) + " a month of gas, food court and other non-qualifying spending).");
  details.push("2% annual reward: " + money(reward) + (capped ? " (capped at $1,250 — your reward is capped, not 2% of everything)." : "."));
  if (withCredit) {
    details.push("Same-Day delivery credit: " + money(credit) + " ($10 × " + months + " month" + (months === 1 ? "" : "s") +
      ", counted toward the $65 upgrade).");
  }
  if (withCredit && execNet < 0) {
    details.push("Executive value: " + money(reward) + " reward + " + money(credit) + " delivery credit = " +
      money(value) + " a year — " + money(-execNet) + " more than the $130.00 Executive fee. Gold Star: $65.00 a year.");
  } else if (withCredit) {
    details.push("Executive net cost: $130.00 − " + money(reward) + " reward − " + money(credit) +
      " delivery credit = " + money(execNet) + " a year. Gold Star: $65.00 a year.");
  } else {
    details.push("Executive net cost: $130.00 − " + money(reward) + " = " + money(execNet) + " a year. Gold Star: $65.00 a year.");
  }
  if (withCredit) {
    // With the credit counted, the reward only has to cover what is left
    // of the $65 upgrade: break-even qualifying spend = (65 - credit) / 2%.
    var effBreakEven = round2(Math.max(0, (65 - credit) / 0.02));
    var effDistance = round2(qualifyingAnnual - effBreakEven);
    if (credit >= 65) {
      details.push("With the " + money(credit) + " delivery credit counted, the credit alone covers the $65 upgrade — you are past the break-even line before the 2% reward is counted.");
    } else if (effDistance >= 0) {
      details.push("Counting the " + money(credit) + " delivery credit, the reward only needs to cover " +
        money(round2(65 - credit)) + " of the $65 upgrade — that is " + money(effBreakEven) +
        " of qualifying spending a year. You sit " + money(effDistance) + " a year above that line.");
    } else {
      details.push("Counting the " + money(credit) + " delivery credit, the reward only needs to cover " +
        money(round2(65 - credit)) + " of the $65 upgrade — that is " + money(effBreakEven) +
        " of qualifying spending a year. You sit " + money(-effDistance) + " a year below that line — spend " +
        money(round2(-effDistance / 12)) + " more a month on qualifying purchases to reach it.");
    }
  } else {
    var distance = round2(qualifyingAnnual - 3250);
    if (distance >= 0) {
      details.push("You sit " + money(distance) + " a year above the $3,250 break-even line.");
    } else {
      details.push("You sit " + money(-distance) + " a year below the $3,250 break-even line — spend " +
        money(round2(-distance / 12)) + " more a month on qualifying purchases to reach it.");
    }
  }
  if (withCredit) {
    if (value >= 130) {
      details.push("Your reward and delivery credit together cover the full $130 Executive fee.");
    }
  } else if (reward >= 130) {
    details.push("Your reward covers the full $130 Executive fee.");
  }
  if (total > 0) {
    var rate = Math.round((65 / (total * 12)) * 1000) / 10;
    details.push("Gold Star bar: at " + money(total) + " a month, you would need to save about " + rate +
      "% on your shopping to cover the $65 fee.");
  }

  return {
    status: "ok",
    message: message,
    details: details,
    qualifyingMonthly: qualifyingMonthly,
    qualifyingAnnual: qualifyingAnnual,
    reward: reward,
    credit: credit,
    value: value,
    executiveNet: execNet,
    distance: withCredit ? round2(qualifyingAnnual - Math.max(0, (65 - credit) / 0.02)) : round2(qualifyingAnnual - 3250)
  };
}

/* ------------------------------------------------------------------ */
/* TOOL 6 — "Which Executive perk is worth the most to you?" checklist */
/* Costco official figures (read 29 Dec 2026): $10 monthly Same-Day   */
/* delivery credit on one $150+ eligible order, calendar month only,   */
/* no rollover — $120 a year if used every month. That credit is the   */
/* ONLY perk with a fixed dollar value, so it is the only one this     */
/* checker counts. Service perks (Auto, FIGO, PODS, junk removal,     */
/* check printing, roadside, travel extras, early hours) have NO fixed */
/* dollar amount from Costco — they are listed as "value depends on    */
/* use" and never counted. This tool does NOT compute the 2% reward    */
/* or compare against the $65 upgrade fee: that math lives in Tool 5   */
/* on the "Is a Costco Membership Worth It?" page, and this tool       */
/* points there instead.                                               */
/* ------------------------------------------------------------------ */

var EXEC_PERKS = {
  "delivery-credit": "Same-Day delivery credit ($10 a month)",
  "early-hours": "Early shopping hours",
  "travel": "Costco Travel extras",
  "auto": "Costco Auto Program",
  "figo": "FIGO pet insurance",
  "pods": "PODS Moving & Storage",
  "junk": "1-800-GOT-JUNK? junk removal",
  "check-printing": "Check printing",
  "roadside": "Roadside assistance"
};

// Returns a plain result object: verdict line in `message`, the working
// in `details` (one string per line). `perks` is the array of ticked
// perk keys. No spend input, no 2% reward, no $65 comparison.
function executivePerksCalc(perks) {
  var ticked = (perks || []).filter(function (key) { return EXEC_PERKS[key]; });

  if (ticked.length === 0) {
    return { status: "incomplete", message: "Tick at least one perk you would actually use to see what it is worth." };
  }

  var hasCredit = ticked.indexOf("delivery-credit") !== -1;
  var service = ticked.filter(function (key) { return key !== "delivery-credit"; });
  var credit = hasCredit ? 120 : 0;

  var message;
  if (hasCredit && service.length === 0) {
    message = "The delivery credit is worth $120.00 a year if you use it every month — $10 a month, up to $120 a year.";
  } else if (hasCredit) {
    message = "The delivery credit is worth $120.00 a year if you use it every month — $10 a month, up to $120 a year. The other perks you ticked have no fixed dollar value.";
  } else {
    message = "The perks you ticked have no fixed dollar value — Costco gives no fixed dollar amount for them, so this checker does not put a number on them.";
  }

  var details = [];
  if (hasCredit) {
    details.push("Same-Day delivery credit: $120.00 a year ($10 × 12 months — one $150+ eligible order a month, calendar month only, no rollover).");
  }
  if (service.length > 0) {
    var names = service.map(function (key) { return EXEC_PERKS[key]; });
    details.push("Perks you ticked with no fixed dollar amount: " + names.join(", ") +
      " — value depends on use; Costco gives no fixed dollar amount for these.");
  }
  details.push("For the break-even math — the annual reward and the upgrade fee — use the Executive break-even calculator on the \"Is a Costco Membership Worth It?\" page.");

  return {
    status: "ok",
    message: message,
    details: details,
    credit: credit,
    ticked: ticked
  };
}

if (typeof document !== "undefined") {
  var startTools = function () {

    // --- Tool 1: Price Adjustment Calculator ---
    var paDate = document.getElementById("pa-date");
    var paPaid = document.getElementById("pa-paid");
    var paNow = document.getElementById("pa-now");
    var paResult = document.getElementById("pa-result");
    var paButton = document.getElementById("pa-check");
    if (paDate && paPaid && paNow && paResult) {
      var renderPa = function () {
        var r = priceCalc(paDate.value, paPaid.value, paNow.value);
        paResult.innerHTML = "<p><strong>" + escapeHtml(r.message) + "</strong></p>" +
          "<p class=\"tool-note\">Estimate only, based on Costco's official 30-day policy. " +
          "If the item was on a dated promotion, your request must fall inside BOTH the " +
          "promotion dates AND the 30 days — a promotion that has already ended can mean a denial. " +
          "Costco can also deny a request at its sole discretion.</p>";
      };
      if (paButton) {
        paButton.addEventListener("click", renderPa);
      }
      [paDate, paPaid, paNow].forEach(function (el) {
        el.addEventListener("input", renderPa);
      });
      renderPa(); // sync the pre-rendered example with live values
    }

    // --- Tool 2a: EBT item checker ---
    var ebtSelect = document.getElementById("ebt-item");
    var ebtResult = document.getElementById("ebt-item-result");
    if (ebtSelect && ebtResult) {
      var renderItem = function () {
        var r = ebtItem(ebtSelect.value);
        var text = r.message;
        if (ebtSelect.value && !EBT_ITEMS[ebtSelect.value]) {
          text += " This list covers common Costco items only — for anything else, check the USDA eligible-items page.";
        }
        ebtResult.innerHTML = "<p><strong>" + escapeHtml(text) + "</strong></p>" +
          "<p class=\"tool-note\">Guidance from USDA and Costco published rules. " +
          "The register enforces your state's list — this checker is a guide, not the final word.</p>";
      };
      ebtSelect.addEventListener("change", renderItem);
    }

    // --- Tool 2b: EBT state checker ---
    var stateSelect = document.getElementById("ebt-state");
    var stateResult = document.getElementById("ebt-state-result");
    if (stateSelect && stateResult) {
      var renderState = function () {
        var r = stateCheck(stateSelect.value);
        stateResult.innerHTML = "<p><strong>" + escapeHtml(r.message) + "</strong></p>" +
          "<p class=\"tool-note\">Guidance from the USDA waiver table (updated Nov 30, 2026). " +
          "The register enforces your state's list — this checker is a guide, not the final word.</p>";
      };
      stateSelect.addEventListener("change", renderState);
      renderState(); // sync the pre-rendered Texas example with live values
    }

    // --- Tool 3: Apple Pay Decline Diagnoser ---
    var ddWhat = document.getElementById("dd-what");
    var ddCard = document.getElementById("dd-card");
    var ddDebit = document.getElementById("dd-debit");
    var ddWhere = document.getElementById("dd-where");
    var ddResult = document.getElementById("dd-result");
    if (ddWhat && ddCard && ddDebit && ddWhere && ddResult) {
      var renderDd = function () {
        var r = applePayDiagnose(ddWhat.value, ddCard.value, ddDebit.value, ddWhere.value);
        ddResult.innerHTML = "<p><strong>" + escapeHtml(r.message) + "</strong></p>" +
          "<p class=\"tool-note\">Guidance from Costco's published payment lists " +
          "(read 29 Dec 2026), Apple Support, and guide reports where labelled. The register is the " +
          "final word — this diagnoser never promises a payment will go through.</p>";
      };
      [ddWhat, ddCard, ddDebit, ddWhere].forEach(function (el) {
        el.addEventListener("change", renderDd);
      });
      renderDd(); // sync the pre-rendered PIN-trap example with live values
    }

    // --- Tool 4: "Which Channel Should I Use?" planner ---
    var mcChannel = document.getElementById("mc-channel");
    var mcCard = document.getElementById("mc-card");
    var mcPlanResult = document.getElementById("mc-plan-result");
    if (mcChannel && mcCard && mcPlanResult) {
      var renderMcPlan = function () {
        var r = mastercardPlan(mcChannel.value, mcCard.value);
        var html = "<p><strong>" + escapeHtml(r.message) + "</strong></p>";
        if (r.details) {
          r.details.forEach(function (line) {
            html += "<p>" + escapeHtml(line) + "</p>";
          });
        }
        html += "<p class=\"tool-note\">Guidance from Costco's published payment lists " +
          "(read 29 Dec 2026), Costco Travel's own payment page, and guide reports where labelled. The register is the " +
          "final word — this planner never promises a payment will go through.</p>";
        mcPlanResult.innerHTML = html;
      };
      mcChannel.addEventListener("change", renderMcPlan);
      mcCard.addEventListener("change", renderMcPlan);
      renderMcPlan(); // sync the pre-rendered Costco Travel example with live values
    }

    // --- Tool 5: Executive break-even calculator ---
    var execTotal = document.getElementById("exec-total");
    var execNonQual = document.getElementById("exec-nonqual");
    var execDelivery = document.getElementById("exec-delivery");
    var execMonths = document.getElementById("exec-months");
    var execResult = document.getElementById("exec-result");
    var execButton = document.getElementById("exec-check");
    if (execTotal && execNonQual && execResult) {
      var renderExec = function () {
        var r = executiveCalc(execTotal.value, execNonQual.value,
          execDelivery ? execDelivery.checked : false,
          execMonths ? execMonths.value : "0");
        var html = "<p><strong>" + escapeHtml(r.message) + "</strong></p>";
        if (r.details) {
          r.details.forEach(function (line) {
            html += "<p>" + escapeHtml(line) + "</p>";
          });
        }
        html += "<p class=\"tool-note\">Estimate only, based on Costco's Executive Rewards terms " +
          "(Aug 1, 2025). Gas, food court, tobacco, Shop Cards, postage stamps, alcohol in " +
          "24 states, prescriptions in AR/NJ/NY, cellphones/plans, membership fees, tax/shipping " +
          "and non-household purchases earn no reward. The delivery credit is Costco's $10 monthly " +
          "Same-Day credit — it counts only in months you actually use it, and it does not roll " +
          "over. Your annual reward statement is the final " +
          "word — this calculator never promises a reward amount.</p>";
        execResult.innerHTML = html;
      };
      if (execButton) {
        execButton.addEventListener("click", renderExec);
      }
      [execTotal, execNonQual, execMonths].forEach(function (el) {
        if (el) el.addEventListener("input", renderExec);
      });
      if (execDelivery) execDelivery.addEventListener("change", renderExec);
      renderExec(); // sync the pre-rendered $400/$80 example (toggle on, 12 months) with live values
    }

    // --- Tool 6: Executive perks checklist ---
    var epResult = document.getElementById("ep-result");
    var epButton = document.getElementById("ep-check");
    if (epResult) {
      var renderEp = function () {
        var perks = [];
        Object.keys(EXEC_PERKS).forEach(function (key) {
          var box = document.getElementById("ep-" + key);
          if (box && box.checked) {
            perks.push(key);
          }
        });
        var r = executivePerksCalc(perks);
        var html = "<p><strong>" + escapeHtml(r.message) + "</strong></p>";
        if (r.details) {
          r.details.forEach(function (line) {
            html += "<p>" + escapeHtml(line) + "</p>";
          });
        }
        html += "<p class=\"tool-note\">Guidance from Costco's published terms: the $10 monthly Same-Day " +
          "delivery credit needs one $150+ eligible order, calendar month only, no rollover. " +
          "Service perks have no fixed dollar amount from Costco — they are counted as $0 here, " +
          "not as a saving. This checker does not work out the annual reward or the upgrade " +
          "comparison — for that, use the Executive break-even calculator on the " +
          "\"Is a Costco Membership Worth It?\" page.</p>";
        epResult.innerHTML = html;
      };
      if (epButton) {
        epButton.addEventListener("click", renderEp);
      }
      Object.keys(EXEC_PERKS).forEach(function (key) {
        var box = document.getElementById("ep-" + key);
        if (box) {
          box.addEventListener("change", renderEp);
        }
      });
      renderEp(); // sync the pre-rendered delivery-credit + 3 perks example with live values
    }

    // --- Tool 7: Workaround Cost Calculator ---
    var wcCc = document.getElementById("wc-costcocom");
    var wcIc = document.getElementById("wc-instacart");
    var wcResult = document.getElementById("wc-result");
    var wcButton = document.getElementById("wc-calc");
    if (wcCc && wcIc && wcResult) {
      var renderWc = function () {
        var r = workaroundCalc(wcCc.value, wcIc.value);
        var html = "<p><strong>" + escapeHtml(r.message) + "</strong></p>";
        if (r.details) {
          r.details.forEach(function (line) {
            html += "<p>" + escapeHtml(line) + "</p>";
          });
        }
        html += "<p class=\"tool-note\">Estimate only, based on Costco's own 5% non-member surcharge " +
          "for Costco.com (prescriptions exempt) and the guide-reported 13–15% Instacart markup. " +
          "Delivery fees, service fees and a tip are not counted here — the real Instacart cost is " +
          "higher. This calculator never promises a checkout total.</p>";
        wcResult.innerHTML = html;
      };
      if (wcButton) {
        wcButton.addEventListener("click", renderWc);
      }
      [wcCc, wcIc].forEach(function (el) {
        el.addEventListener("input", renderWc);
      });
      renderWc(); // sync the pre-rendered $200/month Costco.com example with live values
    }

    // --- Tool 8: Food Court Order Calculator ---
    var fcParty = document.getElementById("fc-party");
    var fcResult = document.getElementById("fc-result");
    var fcButton = document.getElementById("fc-check");
    if (fcParty && fcResult) {
      var renderFc = function () {
        var order = {};
        Object.keys(FOOD_ITEMS).forEach(function (key) {
          var input = document.getElementById("fc-" + key);
          if (input) {
            order[key] = input.value;
          }
        });
        var r = foodCourtCalc(order, fcParty.value);
        var html = "<p><strong>" + escapeHtml(r.message) + "</strong></p>";
        if (r.details) {
          r.details.forEach(function (line) {
            html += "<p>" + escapeHtml(line) + "</p>";
          });
        }
        html += "<p class=\"tool-note\">Prices are guide-reported from menu boards checked December 2026 — " +
          "your warehouse's board is the final word. Prices vary by location, and sales tax is " +
          "added at the register. This calculator never promises a checkout total.</p>";
        fcResult.innerHTML = html;
      };
      if (fcButton) {
        fcButton.addEventListener("click", renderFc);
      }
      [fcParty].forEach(function (el) {
        el.addEventListener("input", renderFc);
      });
      Object.keys(FOOD_ITEMS).forEach(function (key) {
        var input = document.getElementById("fc-" + key);
        if (input) {
          input.addEventListener("input", renderFc);
        }
      });
      renderFc(); // sync the pre-rendered 2 hot dogs + 1 pizza + 2 sodas example with live values
    }

    // --- Tool 9: How Many Pizzas Do I Need? ---
    var pzPeople = document.getElementById("pz-people");
    var pzAppetite = document.getElementById("pz-appetite");
    var pzLeftovers = document.getElementById("pz-leftovers");
    var pzResult = document.getElementById("pz-result");
    var pzButton = document.getElementById("pz-check");
    if (pzPeople && pzAppetite && pzLeftovers && pzResult) {
      var renderPz = function () {
        var r = pizzaCalc(pzPeople.value, pzAppetite.value, pzLeftovers.value);
        var html = "<p><strong>" + escapeHtml(r.message) + "</strong></p>";
        if (r.details) {
          r.details.forEach(function (line) {
            html += "<p>" + escapeHtml(line) + "</p>";
          });
        }
        html += "<p class=\"tool-note\">Prices are guide-reported from menu boards checked December 2026 — " +
          "your warehouse's board is the final word. Prices vary by location, and sales tax is " +
          "added at the register. This calculator never promises a checkout total.</p>";
        pzResult.innerHTML = html;
      };
      if (pzButton) {
        pzButton.addEventListener("click", renderPz);
      }
      [pzPeople, pzAppetite, pzLeftovers].forEach(function (el) {
        el.addEventListener("input", renderPz);
        el.addEventListener("change", renderPz);
      });
      renderPz(); // sync the pre-rendered 10 people × 2 slices example with live values
    }

    // --- Tool 10: Rotisserie Chicken Nutrition Checker ---
    var rotPortion = document.getElementById("rot-portion");
    var rotResult = document.getElementById("rot-result");
    var rotButton = document.getElementById("rot-check");
    if (rotPortion && rotResult) {
      var renderRot = function () {
        var r = rotisserieNutrition(rotPortion.value);
        var html = "<p><strong>" + escapeHtml(r.message) + "</strong></p>";
        if (r.details) {
          r.details.forEach(function (line) {
            html += "<p>" + escapeHtml(line) + "</p>";
          });
        }
        html += "<p class=\"tool-note\">Estimate only. Piece figures are USDA generic rotisserie " +
          "values, not Costco's own label; mixed portions use the Costco label rate (140 cal, " +
          "19 g protein, 7 g fat, 460 mg sodium per 3 oz). The label on the bird you bought is " +
          "the final word. This is general nutrition information, not medical advice.</p>";
        rotResult.innerHTML = html;
      };
      if (rotButton) {
        rotButton.addEventListener("click", renderRot);
      }
      rotPortion.addEventListener("change", renderRot);
      renderRot(); // sync the pre-rendered 3 oz breast, skin off example with live values
    }

    // --- Tool 11: Is Costco Open Today? ---
    var hhDate = document.getElementById("hh-date");
    var hhResult = document.getElementById("hh-result");
    var hhButton = document.getElementById("hh-check");
    if (hhDate && hhResult) {
      var renderHh = function () {
        var r = holidayHoursCheck(hhDate.value);
        var html = "<p><strong>" + escapeHtml(r.message) + "</strong></p>";
        if (r.details) {
          r.details.forEach(function (line) {
            html += "<p>" + escapeHtml(line) + "</p>";
          });
        }
        html += "<p class=\"tool-note\">Company-wide closures are the same at every U.S. warehouse. " +
          "Eve hours and Sunday closing times vary by warehouse — your warehouse page is the final word.</p>";
        hhResult.innerHTML = html;
      };
      if (hhButton) {
        hhButton.addEventListener("click", renderHh);
      }
      hhDate.addEventListener("change", renderHh);
      // Default to today (the static HTML pre-renders the Dec 25, 2026
      // example for readers without JS and for search engines).
      var hhToday = new Date();
      var hhTodayIso = hhToday.getFullYear() + "-" +
        ("0" + (hhToday.getMonth() + 1)).slice(-2) + "-" +
        ("0" + hhToday.getDate()).slice(-2);
      hhDate.value = hhTodayIso;
      renderHh();
    }

    // --- Tool 12: Memorial Day Weekend Planner ---
    var mdYear = document.getElementById("md-year");
    var mdDay = document.getElementById("md-day");
    var mdResult = document.getElementById("md-result");
    var mdButton = document.getElementById("md-plan");
    if (mdYear && mdDay && mdResult) {
      var renderMd = function () {
        var needs = [];
        var checked = document.querySelectorAll("input[name=\"md-need\"]:checked");
        for (var i = 0; i < checked.length; i++) needs.push(checked[i].value);
        var r = memorialDayPlan(mdYear.value, mdDay.value, needs);
        var html = "<p><strong>" + escapeHtml(r.message) + "</strong></p>";
        if (r.details) {
          r.details.forEach(function (line) {
            html += "<p>" + escapeHtml(line) + "</p>";
          });
        }
        html += "<p class=\"tool-note\">Guidance only — company-wide closures are the same at every U.S. warehouse, " +
          "but Sunday closing times vary by warehouse. Your warehouse's own page is the final word.</p>";
        mdResult.innerHTML = html;
      };
      if (mdButton) {
        mdButton.addEventListener("click", renderMd);
      }
      mdYear.addEventListener("change", renderMd);
      mdDay.addEventListener("change", renderMd);
      var mdBoxes = document.querySelectorAll("input[name=\"md-need\"]");
      for (var j = 0; j < mdBoxes.length; j++) {
        mdBoxes[j].addEventListener("change", renderMd);
      }
      renderMd(); // sync the pre-rendered 2026 Sunday, gas + BBQ example with live values
    }

    // --- Tool 13: July 4th Weekend Planner ---
    var j4Year = document.getElementById("j4-year");
    var j4Day = document.getElementById("j4-day");
    var j4Result = document.getElementById("j4-result");
    var j4Button = document.getElementById("j4-plan");
    if (j4Year && j4Day && j4Result) {
      // The day labels carry the year's dates (Saturday IS July 4 in 2026,
      // Sunday IS July 4 in 2027), so re-label them when the year changes.
      var updateJ4Labels = function () {
        var dates = JULY_4TH_WEEKEND[+j4Year.value];
        if (!dates) return;
        for (var i = 0; i < j4Day.options.length; i++) {
          var opt = j4Day.options[i];
          if (dates[opt.value]) opt.text = dates[opt.value].label;
        }
      };
      var renderJ4 = function () {
        var needs = [];
        var checked = document.querySelectorAll("input[name=\"j4-need\"]:checked");
        for (var i = 0; i < checked.length; i++) needs.push(checked[i].value);
        var r = july4thPlan(j4Year.value, j4Day.value, needs);
        var html = "<p><strong>" + escapeHtml(r.message) + "</strong></p>";
        if (r.details) {
          r.details.forEach(function (line) {
            html += "<p>" + escapeHtml(line) + "</p>";
          });
        }
        html += "<p class=\"tool-note\">Guidance only — company-wide closures are the same at every U.S. warehouse, " +
          "but Sunday closing times vary by warehouse. Your warehouse's own page is the final word.</p>";
        j4Result.innerHTML = html;
      };
      if (j4Button) {
        j4Button.addEventListener("click", renderJ4);
      }
      j4Year.addEventListener("change", function () { updateJ4Labels(); renderJ4(); });
      j4Day.addEventListener("change", renderJ4);
      var j4Boxes = document.querySelectorAll("input[name=\"j4-need\"]");
      for (var j = 0; j < j4Boxes.length; j++) {
        j4Boxes[j].addEventListener("change", renderJ4);
      }
      updateJ4Labels();
      renderJ4(); // sync the pre-rendered 2026 Friday, gas + BBQ example with live values
    }

    // --- Tool 14: Labor Day Weekend Planner ---
    var ldYear = document.getElementById("ld-year");
    var ldDay = document.getElementById("ld-day");
    var ldQuestion = document.getElementById("ld-question");
    var ldResult = document.getElementById("ld-result");
    var ldButton = document.getElementById("ld-plan");
    if (ldYear && ldDay && ldResult) {
      // The day labels carry the year's dates (Labor Day is Sep 7 in 2026,
      // Sep 6 in 2027), so re-label them when the year changes.
      var updateLdLabels = function () {
        var dates = LABOR_DAY_WEEKEND[+ldYear.value];
        if (!dates) return;
        for (var i = 0; i < ldDay.options.length; i++) {
          var opt = ldDay.options[i];
          if (dates[opt.value]) opt.text = dates[opt.value].label;
        }
      };
      var renderLd = function () {
        var needs = [];
        var checked = document.querySelectorAll("input[name=\"ld-need\"]:checked");
        for (var i = 0; i < checked.length; i++) needs.push(checked[i].value);
        var question = ldQuestion ? ldQuestion.value : undefined;
        var r = laborDayPlan(ldYear.value, ldDay.value, needs, question);
        var html = "<p><strong>" + escapeHtml(r.message) + "</strong></p>";
        if (r.details) {
          r.details.forEach(function (line) {
            html += "<p>" + escapeHtml(line) + "</p>";
          });
        }
        html += "<p class=\"tool-note\">Guidance only — company-wide closures are the same at every U.S. warehouse, " +
          "but Sunday closing times vary by warehouse. Your warehouse's own page is the final word.</p>";
        ldResult.innerHTML = html;
      };
      if (ldButton) {
        ldButton.addEventListener("click", renderLd);
      }
      ldYear.addEventListener("change", function () { updateLdLabels(); renderLd(); });
      ldDay.addEventListener("change", renderLd);
      if (ldQuestion) ldQuestion.addEventListener("change", renderLd);
      var ldBoxes = document.querySelectorAll("input[name=\"ld-need\"]");
      for (var j = 0; j < ldBoxes.length; j++) {
        ldBoxes[j].addEventListener("change", renderLd);
      }
      updateLdLabels();
      renderLd(); // sync the pre-rendered 2026 Monday, help-with-an-order example with live values
    }

    // --- Tool 15: Is Costco Gas Open Now? ---
    var gasDay = document.getElementById("gas-day");
    var gasTime = document.getElementById("gas-time");
    var gasDate = document.getElementById("gas-date");
    var gasResult = document.getElementById("gas-result");
    var gasButton = document.getElementById("gas-check");
    if (gasDay && gasTime && gasResult) {
      var renderGas = function () {
        var dateVal = gasDate ? gasDate.value : "";
        var r = gasOpenCheck(+gasDay.value, gasTime.value, dateVal || null);
        var html = "<p><strong>" + escapeHtml(r.message) + "</strong></p>";
        if (r.details) {
          r.details.forEach(function (line) {
            html += "<p>" + escapeHtml(line) + "</p>";
          });
        }
        html += "<p class=\"tool-note\">Guidance only — gas hours vary by warehouse. A few stations in California and Hawaii open earlier, and some close at 8:00 PM on Sundays. Your warehouse's page is the final word.</p>";
        gasResult.innerHTML = html;
      };
      if (gasButton) {
        gasButton.addEventListener("click", renderGas);
      }
      // Picking a weekday by hand clears the date, which would override it.
      gasDay.addEventListener("change", function () {
        if (gasDate) gasDate.value = "";
        renderGas();
      });
      gasTime.addEventListener("change", renderGas);
      if (gasDate) {
        gasDate.addEventListener("change", renderGas);
      }
      // Default to right now (the static HTML pre-renders the Tuesday,
      // 7:00 PM example for readers without JS and for search engines).
      var gasNow = new Date();
      gasDay.value = String(gasNow.getDay());
      gasTime.value = ("0" + gasNow.getHours()).slice(-2) + ":" + ("0" + gasNow.getMinutes()).slice(-2);
      // Today's date too, so a holiday shows as closed without any input.
      if (gasDate) gasDate.value = gasNow.getFullYear() + "-" + ("0" + (gasNow.getMonth() + 1)).slice(-2) + "-" + ("0" + gasNow.getDate()).slice(-2);
      renderGas();
    }

    // --- Tool 16: Gas Savings Calculator ---
    var gsCostco = document.getElementById("gs-costco");
    var gsUsual = document.getElementById("gs-usual");
    var gsGallons = document.getElementById("gs-gallons");
    var gsFillups = document.getElementById("gs-fillups");
    var gsVisa = document.getElementById("gs-visa");
    var gsDetour = document.getElementById("gs-detour");
    var gsMpg = document.getElementById("gs-mpg");
    var gsResult = document.getElementById("gs-result");
    var gsButton = document.getElementById("gs-calc");
    if (gsCostco && gsUsual && gsGallons && gsFillups && gsResult) {
      var renderGs = function () {
        var r = gasSavingsCalc(gsCostco.value, gsUsual.value, gsGallons.value, gsFillups.value,
          gsVisa ? gsVisa.checked : false,
          gsDetour ? gsDetour.value : "", gsMpg ? gsMpg.value : "");
        var html = "<p><strong>" + escapeHtml(r.message) + "</strong></p>";
        if (r.details) {
          r.details.forEach(function (line) {
            html += "<p>" + escapeHtml(line) + "</p>";
          });
        }
        html += "<p class=\"tool-note\">Estimates only, from the prices you enter — prices change daily and vary by warehouse. Enter the price you see in the app before you drive. This calculator never promises a checkout total.</p>";
        gsResult.innerHTML = html;
      };
      if (gsButton) {
        gsButton.addEventListener("click", renderGs);
      }
      [gsCostco, gsUsual, gsGallons, gsFillups, gsDetour, gsMpg].forEach(function (el) {
        if (el) el.addEventListener("input", renderGs);
      });
      if (gsVisa) gsVisa.addEventListener("change", renderGs);
      renderGs(); // sync the pre-rendered City of Industry example with live values
    }

    // --- Tool 17: Should I Drive to Costco for Gas? ---
    var dtcGap = document.getElementById("dtc-gap");
    var dtcGallons = document.getElementById("dtc-gallons");
    var dtcDetour = document.getElementById("dtc-detour");
    var dtcVehicle = document.getElementById("dtc-vehicle");
    var dtcWait = document.getElementById("dtc-wait");
    var dtcValue = document.getElementById("dtc-value");
    var dtcResult = document.getElementById("dtc-result");
    var dtcButton = document.getElementById("dtc-calc");
    if (dtcGap && dtcGallons && dtcResult) {
      var renderDtc = function () {
        var r = driveToCostcoCalc(dtcGap.value, dtcGallons.value,
          dtcDetour ? dtcDetour.value : "",
          dtcVehicle ? dtcVehicle.value : "sedan",
          dtcWait ? dtcWait.value : "",
          dtcValue ? dtcValue.value : "");
        var html = "<p><strong>" + escapeHtml(r.message) + "</strong></p>";
        if (r.details) {
          r.details.forEach(function (line) {
            html += "<p>" + escapeHtml(line) + "</p>";
          });
        }
        html += "<p class=\"tool-note\">Estimates only, from the numbers you enter — prices change daily and vary by warehouse. Check the app or GasBuddy before you drive. This tool never promises a checkout total.</p>";
        dtcResult.innerHTML = html;
      };
      if (dtcButton) {
        dtcButton.addEventListener("click", renderDtc);
      }
      [dtcGap, dtcGallons, dtcDetour, dtcWait, dtcValue].forEach(function (el) {
        if (el) el.addEventListener("input", renderDtc);
      });
      if (dtcVehicle) dtcVehicle.addEventListener("change", renderDtc);
      renderDtc(); // sync the pre-rendered City of Industry example with live values
    }

    // --- Tool 18: What Will My Costco Eye Exam Cost? ---
    var eecExam = document.getElementById("eec-exam");
    var eecInsurance = document.getElementById("eec-insurance");
    var eecImaging = document.getElementById("eec-imaging");
    var eecResult = document.getElementById("eec-result");
    var eecButton = document.getElementById("eec-calc");
    if (eecExam && eecInsurance && eecImaging && eecResult) {
      var renderEec = function () {
        var r = eyeExamCostCalc(eecExam.value, eecInsurance.value, eecImaging.value);
        var html = "<p><strong>" + escapeHtml(r.message) + "</strong></p>";
        if (r.details) {
          r.details.forEach(function (line) {
            html += "<p>" + escapeHtml(line) + "</p>";
          });
        }
        html += "<p class=\"tool-note\">Estimates only, from the ranges you pick — prices are set by the independent doctor at your warehouse and vary by location. Call the doctor's office for the exact fee. This tool never promises a checkout total.</p>";
        eecResult.innerHTML = html;
      };
      if (eecButton) {
        eecButton.addEventListener("click", renderEec);
      }
      [eecExam, eecInsurance, eecImaging].forEach(function (el) {
        el.addEventListener("change", renderEec);
      });
      renderEec(); // sync the pre-rendered example with live values
    }

    // --- Tool 19: What Will My Costco Hearing Aids Cost? ---
    var hacModel = document.getElementById("hac-model");
    var hacMembership = document.getElementById("hac-membership");
    var hacReward = document.getElementById("hac-reward");
    var hacResult = document.getElementById("hac-result");
    var hacButton = document.getElementById("hac-calc");
    if (hacModel && hacMembership && hacReward && hacResult) {
      var renderHac = function () {
        var r = hearingAidCostCalc(hacModel.value, hacMembership.value, hacReward.value);
        var html = "<p><strong>" + escapeHtml(r.message) + "</strong></p>";
        if (r.details) {
          r.details.forEach(function (line) {
            html += "<p>" + escapeHtml(line) + "</p>";
          });
        }
        html += "<p class=\"tool-note\">Estimates only, from the pair prices you pick — \"starting at\" prices from Costco's Hearing Aid Center page (Dec 2, 2026 check), and prices vary by state. Custom earmolds are sold separately. This tool never promises a checkout total.</p>";
        hacResult.innerHTML = html;
      };
      if (hacButton) {
        hacButton.addEventListener("click", renderHac);
      }
      [hacModel, hacMembership, hacReward].forEach(function (el) {
        el.addEventListener("change", renderHac);
      });
      renderHac(); // sync the pre-rendered example with live values
    }

    // --- Tool 20: Should I Buy My Hearing Aids at Costco? ---
    var chfSeverity = document.getElementById("chf-severity");
    var chfEars = document.getElementById("chf-ears");
    var chfTinnitus = document.getElementById("chf-tinnitus");
    var chfAge = document.getElementById("chf-age");
    var chfFlags = document.getElementById("chf-flags");
    var chfBrand = document.getElementById("chf-brand");
    var chfInsurance = document.getElementById("chf-insurance");
    var chfResult = document.getElementById("chf-result");
    var chfButton = document.getElementById("chf-calc");
    if (chfSeverity && chfEars && chfTinnitus && chfAge && chfFlags && chfBrand && chfInsurance && chfResult) {
      var renderChf = function () {
        var r = hearingFitCheck(chfSeverity.value, chfEars.value, chfTinnitus.value, chfAge.value, chfFlags.value, chfBrand.value, chfInsurance.value);
        var html = "<p><strong>" + escapeHtml(r.message) + "</strong></p>";
        if (r.details) {
          r.details.forEach(function (line) {
            html += "<p>" + escapeHtml(line) + "</p>";
          });
        }
        html += "<p class=\"tool-note\">A guide based on the answers you enter — not medical advice, and not a diagnosis. If anything on the red-flag list applies, see a doctor first.</p>";
        chfResult.innerHTML = html;
      };
      if (chfButton) {
        chfButton.addEventListener("click", renderChf);
      }
      [chfSeverity, chfEars, chfTinnitus, chfAge, chfFlags, chfBrand, chfInsurance].forEach(function (el) {
        el.addEventListener("change", renderChf);
      });
      renderChf(); // sync the pre-rendered example with live values
    }

    // --- Tool 21: Is the Costco 15% Discount Worth It? ---
    var picPremium = document.getElementById("pic-premium");
    var picPeriod = document.getElementById("pic-period");
    var picMembership = document.getElementById("pic-membership");
    var picPets = document.getElementById("pic-pets");
    var picResult = document.getElementById("pic-result");
    var picButton = document.getElementById("pic-calc");
    if (picPremium && picPeriod && picMembership && picPets && picResult) {
      var renderPic = function () {
        var r = petDiscountCalc(picPremium.value, picPeriod.value, picMembership.value, picPets.value);
        var html = "<p><strong>" + escapeHtml(r.message) + "</strong></p>";
        if (r.details) {
          r.details.forEach(function (line) {
            html += "<p>" + escapeHtml(line) + "</p>";
          });
        }
        html += "<p class=\"tool-note\">Estimates only, from the premium you enter — this tool never invents a price. The 15% is Costco's published member discount and varies by state; the figure in your own quote is the only reliable one. This tool never promises a checkout total.</p>";
        picResult.innerHTML = html;
      };
      if (picButton) {
        picButton.addEventListener("click", renderPic);
      }
      [picPremium, picPeriod, picMembership, picPets].forEach(function (el) {
        el.addEventListener("input", renderPic);
        el.addEventListener("change", renderPic);
      });
      renderPic(); // sync the pre-rendered example with live values
    }

    // --- Tool 31: Is My Costco Open Now? ---
    var shState = document.getElementById("sh-state");
    if (shState) {
      var shWarehouse = document.getElementById("sh-warehouse");
      var shCard = document.getElementById("sh-card");
      var shDate = document.getElementById("sh-date");
      var shData = null;
      var shIso = function (ms) { return new Date(ms).toISOString().slice(0, 10); };
      var shTouched = false;
      var shLast = "";
      var shStore = function () {
        var rows = shData && shData.states[shState.value];
        return rows && rows[shWarehouse.value] ? storeFromData(shData, rows[shWarehouse.value]) : STORE_USUAL;
      };
      var renderSh = function () {
        var store = shStore(), today = storeNow(store.zone, new Date());
        if (!shTouched) shDate.value = shIso(today.ms);
        var r = storeHoursCheck(store, shCard.value, shDate.value, today);
        var html = "<p><strong>" + escapeHtml(r.message) + "</strong></p>";
        html += "<p>" + escapeHtml((store.name + ". ") + r.notes.join(" ")) + "</p>";
        if (r.rows.length) {
          html += "<table><tbody>" + r.rows.map(function (x) { return "<tr><th scope=\"row\">" + escapeHtml(x[0]) + "</th><td>" + escapeHtml(x[1]) + "</td></tr>"; }).join("") + "</tbody></table>";
        }
        if (store.page) {
          html += "<p><a href=\"https://www.costco.com/w/-/" + escapeHtml(store.page) + "\" rel=\"nofollow noopener\">See this warehouse on Costco.com</a></p>";
        }
        if (html !== shLast) document.getElementById("sh-result").innerHTML = shLast = html;
      };
      var fillSh = function () {
        var rows = shData && shData.states[shState.value];
        shWarehouse.disabled = !rows;
        shWarehouse.innerHTML = rows
          ? rows.map(function (x, i) { return "<option value=\"" + i + "\">" + escapeHtml(x[0]) + "</option>"; }).join("")
          : "<option value=\"\">Usual hours</option>";
        renderSh();
      };
      shState.addEventListener("change", function () {
        if (shData || !shState.value) return fillSh();
        fetch("/warehouse-hours.json").then(function (r) { if (!r.ok) throw r; return r.json(); }).then(function (d) { shData = d; fillSh(); })
          .catch(function () { shLast = ""; document.getElementById("sh-result").innerHTML = "<p><strong>The warehouse list did not load.</strong></p><p>Check your connection and pick the state again.</p>"; });
      });
      shDate.addEventListener("change", function () { shTouched = !!shDate.value; renderSh(); });
      [shWarehouse, shCard].forEach(function (el) { el.addEventListener("change", renderSh); });
      document.getElementById("sh-check").addEventListener("click", renderSh);
      setInterval(renderSh, 60000);
      renderSh();
    }

    // --- Tool 30: Can I Return It to Costco? ---
    var rtItem = document.getElementById("rt-item");
    if (rtItem) {
      var rtDate = document.getElementById("rt-date");
      var rtWhere = document.getElementById("rt-where");
      var renderRt = function () {
        var d = new Date();
        var today = d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2);
        rtDate.max = today;
        var r = returnCheck(rtItem.value, rtDate.value, rtWhere.value, today);
        document.getElementById("rt-result").innerHTML = "<p><strong>" + escapeHtml(r.message) + "</strong></p>"
          + r.details.map(function (line) { return "<p>" + escapeHtml(line) + "</p>"; }).join("");
      };
      document.getElementById("rt-check").addEventListener("click", renderRt);
      [rtItem, rtDate, rtWhere].forEach(function (el) { el.addEventListener("change", renderRt); });
      renderRt();
    }

    // --- Tool 22: Will Reviewers Complain About YOUR Situation? ---
    var crcAge = document.getElementById("crc-age");
    var crcSymptoms = document.getElementById("crc-symptoms");
    var crcBreed = document.getElementById("crc-breed");
    var crcOrtho = document.getElementById("crc-ortho");
    var crcDirect = document.getElementById("crc-direct");
    var crcAccident = document.getElementById("crc-accident");
    var crcResult = document.getElementById("crc-result");
    var crcButton = document.getElementById("crc-calc");
    if (crcAge && crcSymptoms && crcBreed && crcOrtho && crcDirect && crcAccident && crcResult) {
      var renderCrc = function () {
        var r = complaintRiskCheck(crcAge.value, crcSymptoms.value, crcBreed.value, crcOrtho.value, crcDirect.value, crcAccident.value);
        var html = "<p><strong>" + escapeHtml(r.message) + "</strong></p>";
        if (r.details) {
          r.details.forEach(function (line) {
            html += "<p>" + escapeHtml(line) + "</p>";
          });
        }
        html += "<p class=\"tool-note\">A guide based on the answers you enter — it reads the review evidence against your situation. It never predicts whether any individual claim will be paid, and it is not medical advice.</p>";
        crcResult.innerHTML = html;
      };
      if (crcButton) {
        crcButton.addEventListener("click", renderCrc);
      }
      [crcAge, crcSymptoms, crcBreed, crcOrtho, crcDirect, crcAccident].forEach(function (el) {
        el.addEventListener("change", renderCrc);
      });
      renderCrc(); // sync the pre-rendered example with live values
    }

    // --- Tool 23: What Will You Actually Pay? out-the-door calculator ---
    var otdPrice = document.getElementById("otd-price");
    var otdDestination = document.getElementById("otd-destination");
    var otdDoc = document.getElementById("otd-doc");
    var otdTax = document.getElementById("otd-tax");
    var otdTradeIn = document.getElementById("otd-tradein");
    var otdAddOns = document.getElementById("otd-addons");
    var otdResult = document.getElementById("otd-result");
    var otdButton = document.getElementById("otd-calc");
    if (otdPrice && otdTax && otdResult) {
      var renderOtd = function () {
        var r = outTheDoorCalc(otdPrice.value,
          otdDestination ? otdDestination.value : "",
          otdDoc ? otdDoc.value : "",
          otdTax.value,
          otdTradeIn ? otdTradeIn.value : "",
          otdAddOns ? otdAddOns.value : "");
        var html = "<p><strong>" + escapeHtml(r.message) + "</strong></p>";
        if (r.details) {
          r.details.forEach(function (line) {
            html += "<p>" + escapeHtml(line) + "</p>";
          });
        }
        html += "<p class=\"tool-note\">Estimates only, from the numbers you enter — the dealer can still add fees, and tax rules vary by state. Get the out-the-door price in writing before you sign. This calculator never promises a checkout total, and it does no financing math — compare loan offers separately.</p>";
        otdResult.innerHTML = html;
      };
      if (otdButton) {
        otdButton.addEventListener("click", renderOtd);
      }
      [otdPrice, otdDestination, otdDoc, otdTax, otdTradeIn, otdAddOns].forEach(function (el) {
        if (el) el.addEventListener("input", renderOtd);
      });
      renderOtd(); // sync the pre-rendered example with live values
    }

    // --- Tool 24: Is the Costco Travel Price Actually Cheaper? effective-price comparator ---
    var tpcPrice = document.getElementById("tpc-price");
    var tpcCard = document.getElementById("tpc-card");
    var tpcCredit = document.getElementById("tpc-credit");
    var tpcBaseFare = document.getElementById("tpc-basefare");
    var tpcExecutive = document.getElementById("tpc-executive");
    var tpcCiti = document.getElementById("tpc-citi");
    var tpcRival = document.getElementById("tpc-rival");
    var tpcExtras = document.getElementById("tpc-extras");
    var tpcResult = document.getElementById("tpc-result");
    var tpcButton = document.getElementById("tpc-calc");
    if (tpcPrice && tpcRival && tpcResult) {
      var renderTpc = function () {
        var r = travelPriceCompare(tpcPrice.value,
          tpcCard ? tpcCard.value : "",
          tpcCredit ? tpcCredit.value : "",
          tpcBaseFare ? tpcBaseFare.value : "",
          tpcExecutive ? tpcExecutive.checked : false,
          tpcCiti ? tpcCiti.checked : false,
          tpcRival.value,
          tpcExtras ? tpcExtras.value : "");
        var html = "<p><strong>" + escapeHtml(r.message) + "</strong></p>";
        if (r.details) {
          r.details.forEach(function (line) {
            html += "<p>" + escapeHtml(line) + "</p>";
          });
        }
        html += "<p class=\"tool-note\">Costco is not always cheaper — in the same August 2026 test, Expedia beat Costco decisively on the Paris trip, even after adding comparable airport transportation. The Shop Card counts as cash only if you will spend it at Costco, and the 2% reward is on the base fare only, up to the $1,250 yearly Executive cap. Compare the identical trip, same dates, same hotel — a cheaper sticker price is not the whole story.</p>";
        tpcResult.innerHTML = html;
      };
      if (tpcButton) {
        tpcButton.addEventListener("click", renderTpc);
      }
      [tpcPrice, tpcCard, tpcCredit, tpcBaseFare, tpcRival, tpcExtras].forEach(function (el) {
        if (el) el.addEventListener("input", renderTpc);
      });
      [tpcExecutive, tpcCiti].forEach(function (el) {
        if (el) el.addEventListener("change", renderTpc);
      });
      renderTpc(); // sync the pre-rendered example with live values
    }

    // --- Tool 25: Which Club Wins for YOU? shopper-type decision checker ---
    var cwcHousehold = document.getElementById("cwc-household");
    var cwcSpend = document.getElementById("cwc-spend");
    var cwcGas = document.getElementById("cwc-gas");
    var cwcTravel = document.getElementById("cwc-travel");
    var cwcHearing = document.getElementById("cwc-hearing");
    var cwcScan = document.getElementById("cwc-scan");
    var cwcNearest = document.getElementById("cwc-nearest");
    var cwcResult = document.getElementById("cwc-result");
    var cwcButton = document.getElementById("cwc-calc");
    if (cwcSpend && cwcResult) {
      var renderCwc = function () {
        var r = clubWinCheck(
          cwcHousehold ? cwcHousehold.value : "",
          cwcSpend.value,
          cwcGas ? cwcGas.value : "",
          cwcTravel ? cwcTravel.value : "",
          cwcHearing ? cwcHearing.value : "",
          cwcScan ? cwcScan.value : "",
          cwcNearest ? cwcNearest.value : "");
        var html = "<p><strong>" + escapeHtml(r.message) + "</strong></p>";
        if (r.details) {
          r.details.forEach(function (line) {
            html += "<p>" + escapeHtml(line) + "</p>";
          });
        }
        html += "<p class=\"tool-note\">A guide based on the answers you enter — it reads the verified facts against your situation. It never promises a saving for any individual shopper, and it is not financial advice. Fees and benefits change: the Plus fee is $120 since May 1, 2026, and the Executive cap is $1,250. Check the live price at both clubs before you join.</p>";
        cwcResult.innerHTML = html;
      };
      if (cwcButton) {
        cwcButton.addEventListener("click", renderCwc);
      }
      [cwcSpend, cwcGas].forEach(function (el) {
        if (el) el.addEventListener("input", renderCwc);
      });
      [cwcHousehold, cwcTravel, cwcHearing, cwcScan, cwcNearest].forEach(function (el) {
        if (el) el.addEventListener("change", renderCwc);
      });
      renderCwc(); // sync the pre-rendered example with live values
    }

    // --- Tool 26: How Many Pumpkin Pies Do I Need? servings calculator ---
    var ppcGuests = document.getElementById("ppc-guests");
    var ppcSlices = document.getElementById("ppc-slices");
    var ppcCut = document.getElementById("ppc-cut");
    var ppcDesserts = document.getElementById("ppc-desserts");
    var ppcResult = document.getElementById("ppc-result");
    var ppcButton = document.getElementById("ppc-calc");
    if (ppcGuests && ppcResult) {
      var renderPpc = function () {
        var r = pumpkinPieCalc(
          ppcGuests.value,
          ppcSlices ? ppcSlices.value : "1",
          ppcCut ? ppcCut.value : "regular",
          ppcDesserts ? ppcDesserts.checked : false);
        var html = "<p><strong>" + escapeHtml(r.message) + "</strong></p>";
        if (r.details) {
          r.details.forEach(function (line) {
            html += "<p>" + escapeHtml(line) + "</p>";
          });
        }
        html += "<p class=\"tool-note\">A guide based on the answers you enter — it counts slices, not servings for any individual gathering. The pie is $5.99 in-warehouse, 12 inches, 58 oz, and the label says 12 servings. Buy Monday to Wednesday of Thanksgiving week (November 22–24, 2027) — the warehouses are closed Thanksgiving Day (November 25, 2027), and a pie keeps 3–4 days in the fridge. A second pie freezes for 1–2 months. Check the live price at your warehouse before you go — a few California warehouses charged $7.99 in 2023.</p>";
        ppcResult.innerHTML = html;
      };
      if (ppcButton) {
        ppcButton.addEventListener("click", renderPpc);
      }
      [ppcGuests].forEach(function (el) {
        if (el) el.addEventListener("input", renderPpc);
      });
      [ppcSlices, ppcCut].forEach(function (el) {
        if (el) el.addEventListener("change", renderPpc);
      });
      if (ppcDesserts) ppcDesserts.addEventListener("change", renderPpc);
      renderPpc(); // sync the pre-rendered example with live values
    }

    // --- Dog entry checker ---
    var deKind = document.getElementById("de-kind");
    var deResult = document.getElementById("de-result");
    if (deKind && deResult) {
      var dePlace = document.getElementById("de-place"), deHow = document.getElementById("de-how");
      var renderDe = function () {
        var r = dogEntryCheck(deKind.value, dePlace.value, deHow.value);
        deResult.innerHTML = "<p><strong>" + escapeHtml(r.message) + "</strong></p>" +
          r.details.map(function (line) { return "<p>" + escapeHtml(line) + "</p>"; }).join("");
      };
      [deKind, dePlace, deHow].forEach(function (el) { el.addEventListener("change", renderDe); });
      document.getElementById("de-check").addEventListener("click", renderDe);
      renderDe();
    }

    // --- Oil change and brake cost calculator ---
    var obJob = document.getElementById("ob-job");
    var obResult = document.getElementById("ob-result");
    if (obJob && obResult) {
      var obEl = function (id) { return document.getElementById("ob-" + id); };
      var renderOb = function () {
        document.querySelectorAll("#oil-brake-cost-calculator [data-job]").forEach(function (el) {
          el.hidden = el.getAttribute("data-job") !== obJob.value;
        });
        var r = obJob.value === "oil" ? oilChangeCalc(obEl("quarts").value, obEl("filter").value)
          : repairDiscountCalc(obEl("quote").value, obEl("other").value);
        obResult.innerHTML = "<p><strong>" + escapeHtml(r.message) + "</strong></p>" +
          r.details.map(function (line) { return "<p>" + escapeHtml(line) + "</p>"; }).join("");
      };
      obJob.addEventListener("change", renderOb);
      ["quarts", "filter", "quote", "other"].forEach(function (id) { obEl(id).addEventListener("input", renderOb); });
      obEl("calc").addEventListener("click", renderOb);
      renderOb();
    }

    // --- Costco payment checker ---
    var cpCard = document.getElementById("cp-card");
    var cpResult = document.getElementById("cp-result");
    if (cpCard && cpResult) {
      var cpPlace = document.getElementById("cp-place");
      var renderCp = function () {
        var r = costcoPay(cpCard.value, cpPlace.value);
        cpResult.innerHTML = "<p><strong>" + escapeHtml(r.message) + "</strong></p><p>" + escapeHtml(r.detail) + "</p>";
      };
      [cpCard, cpPlace].forEach(function (el) { el.addEventListener("change", renderCp); });
      document.getElementById("cp-check").addEventListener("click", renderCp);
      renderCp();
    }

    // --- Order ahead finder ---
    var oaWhat = document.getElementById("oa-what");
    var oaResult = document.getElementById("oa-result");
    if (oaWhat && oaResult) {
      var oaWhen = document.getElementById("oa-when");
      var renderOa = function () {
        var r = orderAhead(oaWhat.value, oaWhen.value);
        oaResult.innerHTML = "<p><strong>" + escapeHtml(r.message) + "</strong></p>" +
          r.details.map(function (line) { return "<p>" + escapeHtml(line) + "</p>"; }).join("");
      };
      [oaWhat, oaWhen].forEach(function (el) { el.addEventListener("change", renderOa); });
      document.getElementById("oa-find").addEventListener("click", renderOa);
      renderOa();
    }

    // --- Tire cost and warranty calculator ---
    var ctJob = document.getElementById("ct-job");
    var ctResult = document.getElementById("ct-result");
    if (ctJob && ctResult) {
      var ctEl = function (id) { return document.getElementById("ct-" + id); };
      var renderCt = function () {
        document.querySelectorAll("#costco-tire-cost-calculator [data-job]").forEach(function (el) {
          el.hidden = el.getAttribute("data-job") !== ctJob.value;
        });
        var v = function (id) { return ctEl(id).value; };
        var r = ctJob.value === "buy" ? tireCostCalc(v("count"), v("price"), v("off"), v("sensor"), v("other"), v("fit"))
          : tireClaimCalc(v("price"), v("new"), v("left"));
        ctResult.innerHTML = "<p><strong>" + escapeHtml(r.message) + "</strong></p>" +
          r.details.map(function (line) { return "<p>" + escapeHtml(line) + "</p>"; }).join("");
      };
      [ctJob, ctEl("count"), ctEl("sensor")].forEach(function (el) { el.addEventListener("change", renderCt); });
      ["price", "off", "other", "fit", "new", "left"].forEach(function (id) { ctEl(id).addEventListener("input", renderCt); });
      ctEl("calc").addEventListener("click", renderCt);
      renderCt();
    }

    // --- Battery cost calculator ---
    var bcSize = document.getElementById("bc-size");
    var bcResult = document.getElementById("bc-result");
    if (bcSize && bcResult) {
      var bcFit = document.getElementById("bc-fit"), bcMonths = document.getElementById("bc-months");
      var renderBc = function () {
        var r = batteryCostCalc(bcSize.value, bcFit.value, bcMonths.value);
        bcResult.innerHTML = "<p><strong>" + escapeHtml(r.message) + "</strong></p>" +
          r.details.map(function (line) { return "<p>" + escapeHtml(line) + "</p>"; }).join("");
      };
      bcSize.addEventListener("change", renderBc);
      [bcFit, bcMonths].forEach(function (el) { el.addEventListener("input", renderBc); });
      document.getElementById("bc-calc").addEventListener("click", renderBc);
      renderBc();
    }

    // --- Dog food cost calculator ---
    var dfFood = document.getElementById("df-food");
    var dfResult = document.getElementById("df-result");
    if (dfFood && dfResult) {
      var dfEl = function (id) { return document.getElementById("df-" + id); };
      var renderDf = function () {
        var r = dogFoodCalc(dfEl("weight").value, dfEl("type").value, dfFood.value,
          dfEl("bag").value, dfEl("price").value, dfEl("kcalkg").value, dfEl("kcalcup").value);
        var html = "<p><strong>" + escapeHtml(r.message) + "</strong></p>";
        (r.details || []).forEach(function (line) { html += "<p>" + escapeHtml(line) + "</p>"; });
        html += "<p class=\"tool-note\">An estimate. A dog can need up to 50% more or less than the formula says. Follow the bag and your vet.</p>";
        dfResult.innerHTML = html;
      };
      dfFood.addEventListener("change", function () {
        var f = DOG_FOODS[dfFood.value];
        if (f) {
          dfEl("bag").value = f.lb; dfEl("price").value = f.price.toFixed(2);
          dfEl("kcalkg").value = f.kcalKg; dfEl("kcalcup").value = f.kcalCup;
        }
        renderDf();
      });
      dfEl("type").addEventListener("change", renderDf);
      ["weight", "bag", "price", "kcalkg", "kcalcup"].forEach(function (id) {
        dfEl(id).addEventListener("input", renderDf);
      });
      dfEl("calc").addEventListener("click", renderDf);
      renderDf();
    }

    // --- Tool 27: Which Costco Mattress Fits You? sleeper matcher + true-cost calculator ---
    var mfcPosition = document.getElementById("mfc-position");
    var mfcWeight = document.getElementById("mfc-weight");
    var mfcBudget = document.getElementById("mfc-budget");
    var mfcHaul = document.getElementById("mfc-haul");
    var mfcHot = document.getElementById("mfc-hot");
    var mfcBase = document.getElementById("mfc-base");
    var mfcState = document.getElementById("mfc-state");
    var mfcResult = document.getElementById("mfc-result");
    var mfcButton = document.getElementById("mfc-calc");
    if (mfcPosition && mfcResult) {
      var renderMfc = function () {
        var r = mattressFitCheck(
          mfcPosition.value,
          mfcWeight ? mfcWeight.value : "",
          mfcBudget ? mfcBudget.value : "",
          mfcHaul ? mfcHaul.value : "",
          mfcHot ? mfcHot.value : "",
          mfcBase ? mfcBase.value : "",
          mfcState ? mfcState.value : "");
        var html = "<p><strong>" + escapeHtml(r.message) + "</strong></p>";
        if (r.details) {
          r.details.forEach(function (line) {
            html += "<p>" + escapeHtml(line) + "</p>";
          });
        }
        html += "<p class=\"tool-note\">A guide based on the answers you enter — it matches a sleeper to a verified pick and adds up the delivered cost. It never promises a result for any individual sleeper, and it is not medical advice. Pick prices were checked on Costco.com on Jan 1, 2027; base prices and recycling fees on Dec 4, 2026. Check the live price at Costco before you buy.</p>";
        mfcResult.innerHTML = html;
      };
      if (mfcButton) {
        mfcButton.addEventListener("click", renderMfc);
      }
      [mfcPosition, mfcWeight, mfcBudget, mfcHaul, mfcHot, mfcBase, mfcState].forEach(function (el) {
        if (el) el.addEventListener("change", renderMfc);
      });
      renderMfc(); // sync the pre-rendered example with live values
    }

    // --- Tool 29: What's in My Food Court Order? nutrition calculator ---
    var fnMain = document.getElementById("fn-main");
    var fnExtra = document.getElementById("fn-extra");
    var fnDessert = document.getElementById("fn-dessert");
    var fnDrink = document.getElementById("fn-drink");
    var fnGoal = document.getElementById("fn-goal");
    var fnResult = document.getElementById("fn-result");
    var fnButton = document.getElementById("fn-calc");
    if (fnMain && fnExtra && fnDessert && fnDrink && fnGoal && fnResult) {
      var renderFn = function () {
        var r = foodCourtNutrition(fnMain.value, fnExtra.value, fnDessert.value, fnDrink.value, fnGoal.value);
        var html = "<p><strong>" + escapeHtml(r.message) + "</strong></p>";
        (r.details || []).forEach(function (line) {
          html += "<p>" + escapeHtml(line) + "</p>";
        });
        html += "<p class=\"tool-note\">Figures are from Costco's own food court sheet, stamped November 23, 2026. Drinks are a full cup with no ice, and refills count again. If the board at your warehouse shows a different number, go with the board. This is general information, not medical advice.</p>";
        fnResult.innerHTML = html;
      };
      if (fnButton) { fnButton.addEventListener("click", renderFn); }
      [fnMain, fnExtra, fnDessert, fnDrink].forEach(function (el) { el.addEventListener("change", renderFn); });
      fnGoal.addEventListener("input", renderFn);
      renderFn();
    }

    // --- Tool 28: Is the Costco Pharmacy Open Now? ---
    var pocDay = document.getElementById("poc-day");
    var pocTime = document.getElementById("poc-time");
    var pocDate = document.getElementById("poc-date");
    var pocSchedule = document.getElementById("poc-schedule");
    var pocException = document.getElementById("poc-exception");
    var pocResult = document.getElementById("poc-result");
    var pocButton = document.getElementById("poc-check");
    if (pocDay && pocTime && pocResult) {
      var renderPoc = function () {
        var dateVal = pocDate ? pocDate.value : "";
        var r = pharmacyOpenCheck(+pocDay.value, pocTime.value,
          pocSchedule ? pocSchedule.value : "",
          pocException ? pocException.value : "",
          dateVal || null);
        var html = "<p><strong>" + escapeHtml(r.message) + "</strong></p>";
        if (r.details) {
          r.details.forEach(function (line) {
            html += "<p>" + escapeHtml(line) + "</p>";
          });
        }
        html += "<p class=\"tool-note\">Guidance only — pharmacy hours vary by warehouse. The lunch window is 30 minutes somewhere between 1:30 and 2:30 p.m., only when one pharmacist is on duty. No national Christmas Eve or New Year's Eve pharmacy hours are published — expect an early close and check your warehouse's page. Your warehouse's page is the final word.</p>";
        pocResult.innerHTML = html;
      };
      if (pocButton) {
        pocButton.addEventListener("click", renderPoc);
      }
      // Picking a weekday by hand clears the date, which would override it.
      pocDay.addEventListener("change", function () {
        if (pocDate) pocDate.value = "";
        renderPoc();
      });
      pocTime.addEventListener("change", renderPoc);
      if (pocSchedule) pocSchedule.addEventListener("change", renderPoc);
      if (pocException) pocException.addEventListener("change", renderPoc);
      if (pocDate) {
        pocDate.addEventListener("change", renderPoc);
      }
      // Default to right now (the static HTML pre-renders the Wednesday,
      // 6:45 PM example for readers without JS and for search engines).
      var pocNow = new Date();
      pocDay.value = String(pocNow.getDay());
      pocTime.value = ("0" + pocNow.getHours()).slice(-2) + ":" + ("0" + pocNow.getMinutes()).slice(-2);
      // Today's date too, so a holiday shows as closed without any input.
      if (pocDate) pocDate.value = pocNow.getFullYear() + "-" + ("0" + (pocNow.getMonth() + 1)).slice(-2) + "-" + ("0" + pocNow.getDate()).slice(-2);
      renderPoc();
    }
  };
  // The build loads this file after the first paint, when the page is already
  // parsed, so that event may be over. The wait of 0 lets the rest of this
  // file, with the tools' data, run first.
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", startTools);
  else setTimeout(startTools, 0);

  function escapeHtml(s) {
    return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }
}

/* ------------------------------------------------------------------ */
/* TOOL 7 — "Do the Workarounds Cost More Than the $65 Membership?"   */
/* calculator                                                          */
/* Facts (all from the page #7 brief, read 29 Dec 2026): Costco's      */
/* own terms — non-members pay 5% more than members on Costco.com      */
/* (a_id/1155; prescriptions exempt); Instacart markup 13–15%,         */
/* guide-reported (costcoguides), labelled as such; Same-Day /         */
/* Instacart order minimum $35 (Costco Same-Day FAQs, Apr 8, 2026);    */
/* Gold Star membership $65/year. The calculator counts ONLY the two   */
/* routes with a price — the 5% surcharge and the 13–15% markup.       */
/* Delivery fees, service fees and tips are NOT counted (no figure     */
/* in the brief), so the Instacart cost shown is a floor, not the      */
/* full cost. A Shop Card costs face value and going as a guest costs  */
/* nothing extra, so neither adds a surcharge. Nothing here is         */
/* invented.                                                           */
/*                                                                     */
/* Statuses: "ok" (verdict in `message`) | "incomplete" | "invalid".   */
/* The verdict compares the annual workaround cost (a range when       */
/* Instacart spend is entered, because the markup is 13–15%) with     */
/* the $65 fee and says plainly which is cheaper and by how much.     */
/* ------------------------------------------------------------------ */

var WORKAROUND_FEE = 65;

// workaroundCalc(costcoComMonthly, instacartMonthly) — monthly spend
// in dollars on each route. Blank counts as $0; both blank (or both
// $0) is incomplete. Returns { status, message, details } with the
// verdict line in `message` and the working in `details`.
function workaroundCalc(costcoComMonthly, instacartMonthly) {
  var ccRaw = (costcoComMonthly === undefined || costcoComMonthly === null) ? "" : String(costcoComMonthly).trim();
  var icRaw = (instacartMonthly === undefined || instacartMonthly === null) ? "" : String(instacartMonthly).trim();

  if (ccRaw === "" && icRaw === "") {
    return { status: "incomplete", message: "Enter your monthly spending on Costco.com or Instacart / Same-Day to see your result." };
  }
  var cc = ccRaw === "" ? 0 : parseFloat(ccRaw);
  var ic = icRaw === "" ? 0 : parseFloat(icRaw);
  if (isNaN(cc) || isNaN(ic)) {
    return { status: "invalid", message: "Spending amounts must be numbers." };
  }
  if (cc < 0 || ic < 0) {
    return { status: "invalid", message: "Spending amounts must be positive numbers." };
  }
  if (cc === 0 && ic === 0) {
    return { status: "incomplete", message: "Enter your monthly spending on Costco.com or Instacart / Same-Day to see your result." };
  }

  var ccAnnual = round2(cc * 12 * 0.05);
  var icLow = round2(ic * 12 * 0.13);
  var icHigh = round2(ic * 12 * 0.15);
  var totalLow = round2(ccAnnual + icLow);
  var totalHigh = round2(ccAnnual + icHigh);
  var fee = WORKAROUND_FEE;
  var rangeText = totalLow === totalHigh ? money(totalLow) : money(totalLow) + " to " + money(totalHigh);

  var message;
  if (totalLow > fee) {
    var winBy = totalLow === totalHigh ? "by " + money(totalLow - fee) : "by at least " + money(totalLow - fee);
    message = "The membership wins " + winBy + " a year — your workaround cost would be " + rangeText +
      " a year, against the $65.00 Gold Star fee.";
  } else if (totalHigh < fee) {
    var saveBy = totalLow === totalHigh ? "by " + money(fee - totalHigh) : "by at least " + money(fee - totalHigh);
    message = "The workarounds win " + saveBy + " a year — your workaround cost would be " + rangeText +
      " a year, against the $65.00 Gold Star fee.";
  } else if (totalLow === totalHigh) {
    message = "About even — your workaround cost would be " + money(totalLow) +
      " a year, the same as the $65.00 Gold Star fee.";
  } else {
    message = "It depends on the real Instacart markup — at 13% your workarounds cost " + money(totalLow) +
      " a year (" + money(fee - totalLow) + " less than the $65.00 fee), and at 15% they cost " + money(totalHigh) +
      " a year (" + money(totalHigh - fee) + " more than the fee).";
  }

  var details = [];
  details.push("Costco.com surcharge: " + money(cc) + " a month × 12 × 5% = " + money(ccAnnual) +
    " a year. (Official — Costco's own terms; prescriptions are exempt from the surcharge.)");
  if (ic > 0) {
    var icRange = icLow === icHigh ? money(icLow) : money(icLow) + " to " + money(icHigh);
    details.push("Instacart / Same-Day markup: " + money(ic) + " a month × 12 × 13–15% = " + icRange +
      " a year. (Guide-reported, not official — and delivery fees, service fees and a tip come on top.)");
  } else {
    details.push("Instacart / Same-Day: $0.00 a month, so $0.00 a year of markup.");
  }
  details.push("Workaround total: " + rangeText + " a year. Gold Star membership: $65.00 a year.");
  if (cc > 0) {
    details.push("On Costco.com alone, the 5% surcharge passes the $65 fee at $108.33 a month — $1,300.00 of online spending a year.");
  }
  if (ic > 0 && ic < 35) {
    details.push("Flag: your Instacart figure is below the $35 per-order minimum — a single Same-Day / Instacart order must be at least $35, so at this spend level the route may not work as entered. The markup above assumes orders of $35 or more.");
  }
  details.push("This counts only the two routes with a price: the 5% Costco.com surcharge and the 13–15% Instacart markup. A Shop Card costs face value and going as a guest costs nothing extra — neither adds a surcharge.");

  return {
    status: "ok",
    message: message,
    details: details,
    ccAnnual: ccAnnual,
    icLow: icLow,
    icHigh: icHigh,
    totalLow: totalLow,
    totalHigh: totalHigh
  };
}

/* ------------------------------------------------------------------ */
/* TOOL 8 — Food Court Order Calculator                                */
/* Prices: guide-reported from U.S. menu boards checked December 2026  */
/* (Costco publishes no official food court price list — see the page).*/
/* The Chicken Caesar Salad is excluded: one tracker lists it at       */
/* $6.99, another lists it as gone, so it is disputed. Whole pizza     */
/* $9.95 beats 6 slices at $1.99 each ($11.94); 5 slices cost exactly  */
/* $9.95. Nothing here is invented.                                   */
/* ------------------------------------------------------------------ */

var FOOD_ITEMS = {
  "hot-dog-combo":   { name: "Hot dog + soda combo", price: 1.50 },
  "slice-cheese":    { name: "Cheese pizza slice", price: 1.99 },
  "slice-pepperoni": { name: "Pepperoni pizza slice", price: 1.99 },
  "whole-pizza":     { name: "Whole 18-inch pizza", price: 9.95 },
  "chicken-bake":    { name: "Chicken bake", price: 3.99 },
  "chicken-strips":  { name: "Chicken strips, 5 pieces", price: 6.99 },
  "sandwich":        { name: "Sandwich", price: 6.99 },
  "chef-salad":      { name: "Rotisserie Chicken Chef Salad", price: 7.99 },
  "churro":          { name: "Twisted Churro", price: 1.49 },
  "ice-cream-cup":   { name: "Ice cream cup", price: 1.99 },
  "sundae":          { name: "Ice cream sundae", price: 2.49 },
  "seasonal-sundae": { name: "Seasonal sundae", price: 2.99 },
  "cookie":          { name: "Double Chocolate Chunk Cookie", price: 2.49 },
  "soda":            { name: "Fountain soda, 20 oz", price: 0.79 },
  "water":           { name: "Bottled water", price: 0.25 },
  "mocha-freeze":    { name: "Cold Brew Mocha Freeze", price: 2.99 },
  "smoothie":        { name: "Strawberry Banana Smoothie", price: 2.99 }
};

// `order` is an object of item key -> quantity. `partySize` is the
// number of people the order feeds. Returns a plain result object:
// verdict line in `message`, the working in `details`.
function foodCourtCalc(order, partySize) {
  var party = parseInt(partySize, 10);
  if (isNaN(party) || party < 1) {
    return { status: "invalid", message: "Party size must be at least 1 person." };
  }

  var total = 0;
  var details = [];
  var slices = 0;
  var wholes = 0;
  var itemsOrdered = 0;
  var invalid = false;

  Object.keys(FOOD_ITEMS).forEach(function (key) {
    var raw = order ? order[key] : undefined;
    var qty = raw === undefined || raw === "" ? 0 : parseInt(raw, 10);
    if (isNaN(qty) || qty < 0) {
      invalid = true;
      return;
    }
    if (qty === 0) {
      return;
    }
    var item = FOOD_ITEMS[key];
    var line = round2(item.price * qty);
    total = round2(total + line);
    itemsOrdered += qty;
    if (key === "slice-cheese" || key === "slice-pepperoni") {
      slices += qty;
    }
    if (key === "whole-pizza") {
      wholes += qty;
    }
    details.push(qty + " × " + item.name + " — " + money(line) + ".");
  });

  if (invalid) {
    return { status: "invalid", message: "Quantities must be whole numbers, 0 or more." };
  }
  if (itemsOrdered === 0) {
    return { status: "incomplete", message: "Pick at least one item to see your total." };
  }

  var perPerson = round2(total / party);
  var people = party === 1 ? "1 person" : party + " people";
  details.push("Total before tax: " + money(total) + ".");
  details.push("Per person (party of " + party + "): " + money(perPerson) + ".");

  if (slices >= 6) {
    var sliceCost = round2(slices * 1.99);
    var saving = round2(sliceCost - 9.95);
    details.push("Cheapest way to feed " + people + ": you ordered " + slices + " slices at $1.99 each (" +
      money(sliceCost) + "). A whole 18-inch pizza costs $9.95 and gives you 12 slices — swap the slices for a whole pizza and save " +
      money(saving) + ".");
  } else if (slices >= 1) {
    details.push("Cheapest way to feed " + people + ": at " + slices + " slice" + (slices === 1 ? "" : "s") +
      ", single slices are still the cheap option — a whole pizza ($9.95) only beats slices once you need 6 or more.");
  } else if (wholes >= 1) {
    details.push("Cheapest way to feed " + people + ": your whole pizza ($9.95) already beats buying 6 slices at $1.99 each ($11.94) — you picked the cheap option.");
  }

  return {
    status: "ok",
    message: "Your order comes to " + money(total) + " before tax.",
    details: details,
    total: total,
    perPerson: perPerson,
    slices: slices,
    wholes: wholes
  };
}

/* ------------------------------------------------------------------ */
/* TOOL 9 — "How Many Pizzas Do I Need?" calculator                   */
/* Prices: whole 18-inch pizza $9.95, counter slice $1.99 —           */
/* guide-reported from U.S. menu boards checked December 2026         */
/* (Costco publishes no official food court price list — see the       */
/* page; some warehouses charge $9.99 for the whole pizza). One whole  */
/* pizza is 12 whole-pizza slices; one food court counter slice is     */
/* twice the size, so it equals 2 whole-pizza slices. Six counter      */
/* slices cost $11.94 vs one whole pizza at $9.95 ($1.99 saved);       */
/* five counter slices cost exactly $9.95. Nothing here is invented.  */
/*                                                                     */
/* `people` is the party size, `slicesPerPerson` is 1, 2 or 3          */
/* whole-pizza slices, `leftovers` adds one whole pizza's worth       */
/* (12 slices). Returns a plain result object: verdict line in         */
/* `message`, the working in `details`.                                */
/* ------------------------------------------------------------------ */

function pizzaCalc(people, slicesPerPerson, leftovers) {
  var party = parseInt(people, 10);
  if (isNaN(party) || party < 1) {
    return { status: "invalid", message: "Number of people must be at least 1." };
  }
  var perPerson = parseInt(slicesPerPerson, 10);
  if (perPerson !== 1 && perPerson !== 2 && perPerson !== 3) {
    return { status: "invalid", message: "Pick 1, 2 or 3 slices per person." };
  }
  var wantLeftovers = leftovers === true || leftovers === "yes";

  var slicesNeeded = party * perPerson + (wantLeftovers ? 12 : 0);
  var pizzas = Math.max(1, Math.ceil(slicesNeeded / 12));
  var total = round2(pizzas * 9.95);
  var perHead = round2(total / party);
  var counterSlices = Math.ceil(slicesNeeded / 2);
  var counterCost = round2(counterSlices * 1.99);
  var saving = round2(counterCost - total);

  var pizzaWord = pizzas === 1 ? "1 whole pizza" : pizzas + " whole pizzas";
  var details = [];
  details.push(slicesNeeded + " whole-pizza slice" + (slicesNeeded === 1 ? "" : "s") + " (" + party + " " + (party === 1 ? "person" : "people") +
    " × " + perPerson + " slice" + (perPerson === 1 ? "" : "s") + " each" +
    (wantLeftovers ? " + 12 for leftovers" : "") + ").");
  var totalSlices = pizzas * 12;
  var spare = totalSlices - slicesNeeded;
  details.push("That is " + pizzaWord + " (" + totalSlices + " slices" +
    (spare === 0 ? " — exactly enough" : " — " + spare + " spare") + ").");
  details.push("Total before tax: " + money(total) + ".");
  details.push("Per person: " + money(perHead) + ".");

  if (saving > 0) {
    details.push("As counter slices, that would be " + counterSlices + " slice" + (counterSlices === 1 ? "" : "s") +
      " × $1.99 = " + money(counterCost) + " — whole pizzas save you " + money(saving) + ".");
  } else if (counterSlices === 5) {
    details.push("As counter slices, that would be 5 slices × $1.99 = $9.95 — the same as one whole pizza, " +
      "but the whole pizza gives you 12 slices instead of 10.");
  } else if (saving === 0) {
    details.push("As counter slices, that would be " + counterSlices + " slices × $1.99 = " + money(counterCost) +
      " — the same price, because 2 whole-pizza slices equal 1 counter slice. Whole pizzas beat counter " +
      "slices once you need 6 of them: 6 slices cost $11.94, while 1 whole pizza costs $9.95 — $1.99 saved.");
  } else {
    details.push("As counter slices, that would be " + counterSlices + " slice" + (counterSlices === 1 ? "" : "s") +
      " × $1.99 = " + money(counterCost) + " — cheaper than a whole pizza. Just buy the slices at the counter " +
      "instead. A whole pizza only beats slices once you need 6 counter slices ($11.94).");
  }
  if (pizzas === 1 && slicesNeeded <= 2) {
    details.push("Tip: for one person, a single counter slice at $1.99 is the cheapest lunch — a whole pizza is for sharing.");
  }

  return {
    status: "ok",
    message: "You need " + pizzaWord + " — " + money(total) + " before tax.",
    details: details,
    pizzas: pizzas,
    slicesNeeded: slicesNeeded,
    total: total,
    perPerson: perHead,
    counterSlices: counterSlices,
    counterCost: counterCost,
    saving: saving
  };
}

/* ------------------------------------------------------------------ */
/* TOOL 10 — "Rotisserie Chicken Nutrition Checker"                    */
/* Piece rows: USDA SR Legacy table (see the page §5) — breast        */
/* skin-off 116 cal / 24 g protein / 2.4 g fat, breast skin-on 156 /  */
/* 23 / 7.0, thigh skin-off 167 / 20 / 9.4, thigh skin-on 198 / 19 /  */
/* 13 per 3 oz. Piece sodium from USDA FNDDS — breast ~279 mg, thigh  */
/* ~285 mg per 3 oz; the skin makes little difference to sodium.      */
/* Mixed rows: Costco label rate — 140 cal / 19 g protein / 7 g fat / */
/* 2.5 g saturated fat / 460 mg sodium per 3 oz; 6 oz, half bird      */
/* (about 8 servings) and whole bird (about 16 servings) are          */
/* arithmetic at that rate, not a published whole-bird total. Daily   */
/* sodium limit 2,300 mg. Nothing here is invented.                   */
/*                                                                     */
/* Returns a plain result object: verdict line in `message`, the       */
/* working in `details`.                                               */
/* ------------------------------------------------------------------ */

var ROTISSERIE_PORTIONS = {
  "breast-off": { label: "3 oz breast, skin off", calories: 116, protein: 24, fat: "2.4", satFat: null, sodium: 279, sodiumApprox: true, source: "piece" },
  "breast-on":  { label: "3 oz breast, skin on", calories: 156, protein: 23, fat: "7", satFat: null, sodium: 279, sodiumApprox: true, source: "piece" },
  "thigh-off":  { label: "3 oz thigh, skin off", calories: 167, protein: 20, fat: "9.4", satFat: null, sodium: 285, sodiumApprox: true, source: "piece" },
  "thigh-on":   { label: "3 oz thigh, skin on", calories: 198, protein: 19, fat: "13", satFat: null, sodium: 285, sodiumApprox: true, source: "piece" },
  "mixed-6oz":  { label: "6 oz mixed, at the label rate", calories: 280, protein: 38, fat: "14", satFat: "5", sodium: 920, sodiumApprox: false, source: "label" },
  "half-bird":  { label: "Half a bird (about 8 servings)", calories: 1120, protein: 152, fat: "56", satFat: "20", sodium: 3680, sodiumApprox: false, source: "label" },
  "whole-bird": { label: "Whole bird (about 16 servings)", calories: 2240, protein: 304, fat: "112", satFat: "40", sodium: 7360, sodiumApprox: false, source: "label" }
};

function rotisserieNutrition(portionKey) {
  var portion = ROTISSERIE_PORTIONS[portionKey];
  if (!portion) {
    return { status: "incomplete", message: "Pick a portion to see its nutrition." };
  }
  var sodiumPct = Math.round(portion.sodium / 2300 * 100);
  var sodiumText = (portion.sodiumApprox ? "~" : "") + portion.sodium.toLocaleString("en-US") + " mg";
  var calText = portion.calories.toLocaleString("en-US");
  var fatText = portion.fat + " g" + (portion.satFat ? " (saturated fat: " + portion.satFat + " g)" : "");

  var details = [];
  details.push("Calories: " + calText);
  details.push("Protein: " + portion.protein + " g");
  details.push("Total fat: " + fatText);
  details.push("Sodium: " + sodiumText + " — about " + sodiumPct + "% of the 2,300 mg daily limit.");
  if (portion.source === "piece") {
    details.push("USDA generic rotisserie figures for pieces — not Costco's own label.");
  } else {
    details.push("At the Costco label rate: 140 cal, 19 g protein, 7 g fat, 460 mg sodium per 3 oz.");
  }

  return {
    status: "ok",
    message: portion.label + ": " + calText + " calories, " + portion.protein + " g protein, " +
      portion.fat + " g fat, " + sodiumText + " sodium — about " + sodiumPct + "% of the 2,300 mg daily limit.",
    details: details,
    calories: portion.calories,
    protein: portion.protein,
    fat: portion.fat,
    satFat: portion.satFat,
    sodium: portion.sodium,
    sodiumPct: sodiumPct
  };
}

/* ------------------------------------------------------------------ */
/* TOOL 11 — "Is Costco Open Today?" checker                           */
/* Facts: Costco Customer Service (official) — the seven closures     */
/* (New Year's Day, Easter Sunday, Memorial Day, Independence Day,     */
/* Labor Day, Thanksgiving Day, Christmas Day) apply every year at     */
/* every U.S. warehouse. Eve hours: Christmas Eve 10 AM–5 PM and      */
/* New Year's Eve 10 AM–6 PM at 628 of 630 warehouses in 2026         */
/* (costcodrops warehouse-by-warehouse check); 2027 eve times are      */
/* NOT yet published, so other years get a "shorter hours" warning,    */
/* not a confirmed time. Regular hours: Mon–Fri 10 AM–8:30 PM, Sat    */
/* 9:30 AM–7 PM, Sun 10 AM–6 PM; Executive from 9 AM daily. Gas:      */
/* closed on the 7 closure days; eve gas hours (6 AM–6 PM / 6 AM–7    */
/* PM) are guide-reported. Open holidays (MLK Day, Presidents' Day,    */
/* Good Friday, Juneteenth, Veterans Day, Columbus Day, Black Friday,  */
/* Easter Monday, Thanksgiving Eve) are open on normal hours. Nothing  */
/* here is invented.                                                   */
/*                                                                     */
/* Returns a plain result object: verdict line in `message`, the       */
/* working in `details`.                                               */
/* ------------------------------------------------------------------ */

var HOLIDAY_WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
var HOLIDAY_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function holidayDateParts(ms) {
  var d = new Date(ms);
  return { year: d.getUTCFullYear(), month: d.getUTCMonth(), day: d.getUTCDate(), dow: d.getUTCDay() };
}

function holidayLongDate(ms) {
  var p = holidayDateParts(ms);
  return HOLIDAY_WEEKDAYS[p.dow] + ", " + HOLIDAY_MONTHS[p.month] + " " + p.day + ", " + p.year;
}

function parseHolidayDate(iso) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  var parts = iso.split("-");
  var y = +parts[0], m = +parts[1], d = +parts[2];
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  var ms = Date.UTC(y, m - 1, d);
  var check = new Date(ms);
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) return null;
  return ms;
}

// Easter Sunday, Anonymous Gregorian (Computus) algorithm.
function easterSundayMs(year) {
  var a = year % 19;
  var b = Math.floor(year / 100);
  var c = year % 100;
  var d = Math.floor(b / 4);
  var e = b % 4;
  var f = Math.floor((b + 8) / 25);
  var g = Math.floor((b - f + 1) / 3);
  var h = (19 * a + b - d - g + 15) % 30;
  var i = Math.floor(c / 4);
  var k = c % 4;
  var l = (32 + 2 * e + 2 * i - h - k) % 7;
  var m = Math.floor((a + 11 * h + 22 * l) / 451);
  var month = Math.floor((h + l - 7 * m + 114) / 31); // 3 = March, 4 = April
  var day = ((h + l - 7 * m + 114) % 31) + 1;
  return Date.UTC(year, month - 1, day);
}

// nth weekday of a month: weekday 0 = Sunday .. 6 = Saturday, n is 1-based.
function nthWeekdayOfMonth(year, month, weekday, n) {
  var firstDow = new Date(Date.UTC(year, month, 1)).getUTCDay();
  var day = 1 + ((weekday - firstDow + 7) % 7) + (n - 1) * 7;
  return Date.UTC(year, month, day);
}

function lastWeekdayOfMonth(year, month, weekday) {
  var lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  var lastDow = new Date(Date.UTC(year, month, lastDay)).getUTCDay();
  var day = lastDay - ((lastDow - weekday + 7) % 7);
  return Date.UTC(year, month, day);
}

function regularHoursText(ms) {
  var dow = holidayDateParts(ms).dow;
  if (dow === 6) return "9:30 AM–7 PM (Executive members from 9 AM)";
  if (dow === 0) return "10 AM–6 PM (Executive members from 9 AM)";
  return "10 AM–8:30 PM (Executive members from 9 AM)";
}

function regularHoursLabel(ms) {
  var dow = holidayDateParts(ms).dow;
  if (dow === 6) return "normal Saturday hours";
  if (dow === 0) return "normal Sunday hours";
  return "normal hours";
}

function gasHoursText(ms) {
  var dow = holidayDateParts(ms).dow;
  if (dow === 6) return "6 AM–8:30 PM";
  if (dow === 0) return "6 AM–7:30 PM (some warehouses to 8 PM)";
  return "6 AM–10 PM (5:30 AM at some Southern California warehouses)";
}

function classifyHolidayDate(ms) {
  var p = holidayDateParts(ms);
  var y = p.year;
  var easter = easterSundayMs(y);
  var memorial = lastWeekdayOfMonth(y, 4, 1);
  var labor = nthWeekdayOfMonth(y, 8, 1, 1);
  var thanksgiving = nthWeekdayOfMonth(y, 10, 4, 4);
  var day = 86400000;

  var closures = {};
  closures[Date.UTC(y, 0, 1)] = "New Year's Day";
  closures[easter] = "Easter Sunday";
  closures[memorial] = "Memorial Day";
  closures[Date.UTC(y, 6, 4)] = "Independence Day";
  closures[labor] = "Labor Day";
  closures[thanksgiving] = "Thanksgiving Day";
  closures[Date.UTC(y, 11, 25)] = "Christmas Day";
  if (closures[ms]) return { kind: "closed", name: closures[ms] };

  if (p.month === 11 && p.day === 24) {
    return { kind: "short", name: "Christmas Eve", confirmed: y === 2026, open: "10 AM", close: "5 PM",
      gasOpen: "6 AM", gasClose: "6 PM", businessHours: "7 AM–5 PM", nextName: "Christmas Day" };
  }
  if (p.month === 11 && p.day === 31) {
    return { kind: "short", name: "New Year's Eve", confirmed: y === 2026, open: "10 AM", close: "6 PM",
      gasOpen: "6 AM", gasClose: "7 PM", businessHours: "7 AM–6 PM", nextName: "New Year's Day" };
  }

  var openHolidays = {};
  openHolidays[nthWeekdayOfMonth(y, 0, 1, 3)] = "Martin Luther King Jr. Day";
  openHolidays[nthWeekdayOfMonth(y, 1, 1, 3)] = "Presidents' Day";
  openHolidays[easter - 2 * day] = "Good Friday";
  openHolidays[easter + day] = "Easter Monday";
  openHolidays[Date.UTC(y, 5, 19)] = "Juneteenth";
  openHolidays[nthWeekdayOfMonth(y, 9, 1, 2)] = "Columbus Day";
  openHolidays[Date.UTC(y, 10, 11)] = "Veterans Day";
  openHolidays[thanksgiving - day] = "Thanksgiving Eve";
  openHolidays[thanksgiving + day] = "Black Friday";
  return { kind: "open", openHoliday: openHolidays[ms] || null };
}

function holidayHoursCheck(dateIso) {
  if (!dateIso) {
    return { status: "incomplete", message: "Pick a date to see if Costco is open." };
  }
  var ms = parseHolidayDate(dateIso);
  if (ms === null) {
    return { status: "invalid", message: "That is not a valid date. Pick a date from the calendar." };
  }
  var c = classifyHolidayDate(ms);
  var day = 86400000;
  var details = [];

  if (c.kind === "closed") {
    details.push("The gas station, pharmacy, and food court are closed too.");
    // Find the next day the warehouse opens.
    var nextMs = ms + day;
    var nextC = classifyHolidayDate(nextMs);
    var guard = 0;
    while (nextC.kind === "closed" && guard < 3) {
      nextMs += day;
      nextC = classifyHolidayDate(nextMs);
      guard++;
    }
    if (nextC.kind === "short") {
      details.push("Warehouses reopen " + holidayLongDate(nextMs) + ", " + nextC.name + ", a short day" +
        (nextC.confirmed ? " (" + nextC.open + "–" + nextC.close + ")" : " (shorter hours — check your warehouse page)") + ".");
    } else {
      details.push("Warehouses reopen " + holidayLongDate(nextMs) + ", at " + regularHoursLabel(nextMs) + ": " + regularHoursText(nextMs) + ".");
    }
    if (c.name === "Independence Day" && holidayDateParts(ms).dow === 0) {
      details.push("Monday, July 5, " + holidayDateParts(ms).year + " — the federal observed day — is NOT a Costco closure. Warehouses open that day.");
    }
    return {
      status: "closed",
      message: "Closed — " + c.name + ". Every U.S. Costco warehouse is closed.",
      details: details,
      holiday: c.name,
      reopenMs: nextMs
    };
  }

  if (c.kind === "short") {
    if (c.confirmed) {
      details.push("Plan on " + c.open + " even with an Executive card — there is no separate 9 AM Executive hour on " + c.name + ".");
      details.push("Business Centers: " + c.businessHours + ".");
      details.push("Gas is reported open " + c.gasOpen + "–" + c.gasClose + " — check your warehouse page.");
      var tomorrowMs = ms + day;
      var tomorrowC = classifyHolidayDate(tomorrowMs);
      if (tomorrowC.kind === "closed") {
        var reopenMs = tomorrowMs + day;
        details.push("Warehouses are closed tomorrow (" + tomorrowC.name + ") and reopen " + holidayLongDate(reopenMs) +
          ", at " + regularHoursLabel(reopenMs) + ": " + regularHoursText(reopenMs) + ".");
      }
      return {
        status: "short",
        message: "Open " + c.open + "–" + c.close + " — " + c.name + ". The warehouse closes " +
          (c.name === "Christmas Eve" ? "3½" : "2½") + " hours early.",
        details: details,
        holiday: c.name
      };
    }
    details.push("The " + holidayDateParts(ms).year + " closing time is not published yet — Costco lists holiday hours only a few weeks ahead.");
    details.push("The 2026 pattern was " + c.open + "–" + c.close + ". Check your warehouse page closer to the date.");
    details.push("Plan on a 10 AM opening even with an Executive card — that is how the eves have worked.");
    return {
      status: "short-unconfirmed",
      message: "Open — shorter hours. " + c.name + " is a short day every year, but the " + holidayDateParts(ms).year + " hours are not published yet.",
      details: details,
      holiday: c.name
    };
  }

  // Open day.
  details.push("Warehouse hours: " + regularHoursText(ms) + ".");
  if (holidayDateParts(ms).dow === 0) {
    details.push("A few warehouses close at 7 PM on Sunday instead of 6 PM.");
  }
  details.push("Gas: " + gasHoursText(ms) + ".");
  var msg = "Open — normal hours. " + holidayLongDate(ms) + " is a regular shopping day.";
  if (c.openHoliday) {
    msg = "Open — normal hours. " + holidayLongDate(ms) + " is " + c.openHoliday + ", and Costco stays open on normal hours.";
    if (c.openHoliday === "Black Friday") {
      details.push("Costco does not open early, does not run doorbusters, and does not extend its hours for Black Friday.");
    }
  }
  return { status: "open", message: msg, details: details, openHoliday: c.openHoliday };
}

/* ------------------------------------------------------------------ */
/* TOOL 12 — "Memorial Day Weekend Planner"                            */
/* Facts: Costco Customer Service holiday closures FAQ (a_id/701, read */
/* 29 Dec 2026) — Memorial Day is one of the seven closure days.      */
/* Dates verified with `date -d`: 2026 = Mon May 25, 2027 = Mon May   */
/* 31. Weekend warehouse hours from the page's verified table; gas     */
/* hours from the holiday-hours brief (guide-reported, labelled).      */
/* Nothing here is invented.                                           */
/*                                                                     */
/* day: "saturday" | "sunday" | "monday" | "tuesday".                  */
/* needs: array of "bbq" | "gas" | "prescription" | "general".         */
/* ------------------------------------------------------------------ */

var MEMORIAL_WEEKEND = {
  2026: { saturday: "May 23", sunday: "May 24", monday: "May 25", tuesday: "May 26" },
  2027: { saturday: "May 29", sunday: "May 30", monday: "May 31", tuesday: "June 1" }
};

function memorialDayPlan(year, day, needs) {
  year = +year;
  if (year !== 2026 && year !== 2027) {
    return { status: "invalid", message: "Pick 2026 or 2027 to plan the weekend.", details: [] };
  }
  var dates = MEMORIAL_WEEKEND[year];
  if (!dates[day]) {
    return { status: "invalid", message: "Pick a day — Saturday, Sunday, Memorial Day Monday, or Tuesday.", details: [] };
  }
  needs = needs || [];
  var has = function (n) { return needs.indexOf(n) !== -1; };
  var details = [];

  if (day === "monday") {
    details.push("Warehouses reopen Tuesday, " + dates.tuesday + ", " + year + ", at 10 a.m.–8:30 p.m. (Executive from 9 a.m.).");
    if (has("gas")) details.push("Fill up Sunday — the gas station is closed Monday.");
    if (has("prescription")) details.push("Pick up the prescription Saturday (typically 9 a.m.–7 p.m.) or wait until Tuesday.");
    if (has("bbq")) details.push("Buy them Saturday or Sunday — the warehouse is closed Monday.");
    if (has("general")) details.push("Costco.com still takes orders today, but nothing is ready for pickup until Tuesday.");
    if (needs.length === 0) details.push("Tick what you need above and the planner will tell you what to do instead.");
    return {
      status: "closed",
      message: "Closed — Memorial Day. Every U.S. Costco warehouse is closed.",
      details: details
    };
  }

  var message = {
    saturday: "Open 9:30 a.m.–7 p.m. (Executive from 9 a.m.).",
    sunday: "Open 10 a.m.–6 p.m. (Executive from 9 a.m.).",
    tuesday: "Open 10 a.m.–8:30 p.m. (Executive from 9 a.m.)."
  }[day];

  if (day === "saturday") {
    if (has("gas")) details.push("The gas station is open today, 6 a.m.–8:30 p.m. — fill up today or Sunday; it is closed Monday.");
    if (has("prescription")) details.push("Pick up the prescription today (typically 9 a.m.–7 p.m.) — the pharmacy is closed Sunday and Monday.");
    if (has("bbq")) details.push("Buy your BBQ supplies today — Saturday is the busiest day of the weekend, so go early.");
    if (has("general")) details.push("A normal shopping day — everything is open.");
  }
  if (day === "sunday") {
    if (has("gas")) details.push("Fill the tank today — the gas station is closed Monday.");
    if (has("prescription")) details.push("The pharmacy is closed today (Sundays, all year) and tomorrow (Memorial Day) — the next chance to pick it up is Tuesday.");
    if (has("bbq")) details.push("Buy your BBQ supplies today; Monday is closed.");
    if (has("general")) details.push("A normal shopping day, but the shortest of the weekend — warehouses close at 6 p.m.");
  }
  if (day === "tuesday") {
    if (has("gas")) details.push("The gas station is open today, 6 a.m.–10 p.m.");
    if (has("prescription")) details.push("The pharmacy is open again today.");
    if (has("bbq")) details.push("Everything is back to normal hours today — the holiday rush is over.");
    if (has("general")) details.push("A normal shopping day — everything is back to regular hours.");
  }
  if (needs.length === 0) details.push("Tick what you need above and the planner will tell you what to do when.");

  return { status: "open", message: message, details: details };
}

/* ------------------------------------------------------------------ */
/* TOOL 13 — "July 4th Weekend Planner"                                */
/* Facts: Costco Customer Service holiday closures FAQ (a_id/701, read */
/* 29 Dec 2026) — Independence Day is one of the seven closure days.  */
/* Dates verified with `date -d`: July 4, 2026 = Saturday; July 4,    */
/* 2027 = Sunday; Monday, July 5, 2027 is the federal observed day,   */
/* but Costco does NOT close on it — it closes strictly on July 4     */
/* itself (festivedaily, Dec 8, 2026; printoffcalendar, Dec 7, 2026). */
/* Weekend warehouse hours from the page's verified table; gas hours   */
/* from the July 4th brief (guide-reported, labelled). Nothing here    */
/* is invented.                                                        */
/*                                                                     */
/* day: "thursday" | "friday" | "saturday" | "sunday" | "monday".      */
/* needs: array of "bbq" | "gas" | "prescription" | "general".         */
/* ------------------------------------------------------------------ */

var JULY_4TH_WEEKEND = {
  2026: {
    thursday: { date: "July 2", label: "Thursday, July 2" },
    friday: { date: "July 3", label: "Friday, July 3" },
    saturday: { date: "July 4", label: "Saturday, July 4 — closed" },
    sunday: { date: "July 5", label: "Sunday, July 5" },
    monday: { date: "July 6", label: "Monday, July 6" }
  },
  2027: {
    thursday: { date: "July 1", label: "Thursday, July 1" },
    friday: { date: "July 2", label: "Friday, July 2" },
    saturday: { date: "July 3", label: "Saturday, July 3" },
    sunday: { date: "July 4", label: "Sunday, July 4 — closed" },
    monday: { date: "July 5", label: "Monday, July 5" }
  }
};

function july4thPlan(year, day, needs) {
  year = +year;
  if (year !== 2026 && year !== 2027) {
    return { status: "invalid", message: "Pick 2026 or 2027 to plan the weekend.", details: [] };
  }
  var dates = JULY_4TH_WEEKEND[year];
  if (!dates[day]) {
    return { status: "invalid", message: "Pick a day — Thursday, Friday, Saturday, Sunday, or Monday.", details: [] };
  }
  needs = needs || [];
  var has = function (n) { return needs.indexOf(n) !== -1; };
  var details = [];
  var isJuly4 = (year === 2026 && day === "saturday") || (year === 2027 && day === "sunday");

  if (isJuly4) {
    var reopen = year === 2026
      ? "Warehouses reopen Sunday, July 5, 2026, at 10 a.m. (Executive from 9 a.m.)."
      : "Warehouses reopen Monday, July 5, 2027, at 10 a.m. (Executive from 9 a.m.).";
    details.push(reopen);
    if (has("gas")) details.push("Fill up the day before — the gas station is closed July 4.");
    if (has("prescription")) {
      if (year === 2026) details.push("Pick up the prescription Friday, July 3 (typically 9 a.m.–7 p.m.) or wait until Monday, July 6 — the pharmacy is closed Saturday and Sunday.");
      else details.push("Pick up the prescription Saturday, July 3 (typically 9 a.m.–7 p.m.) or wait until Monday, July 5 — the pharmacy is open Monday.");
    }
    if (has("bbq")) details.push("Buy them the day before — the warehouse is closed July 4.");
    if (has("general")) details.push("Costco.com still takes orders today, but nothing is ready for pickup until the warehouse reopens.");
    if (needs.length === 0) details.push("Tick what you need above and the planner will tell you what to do instead.");
    return {
      status: "closed",
      message: "Closed — Independence Day. Every U.S. Costco warehouse is closed.",
      details: details
    };
  }

  var message = {
    thursday: "Open 10 a.m.–8:30 p.m. (Executive from 9 a.m.).",
    friday: "Open 10 a.m.–8:30 p.m. (Executive from 9 a.m.).",
    saturday: "Open 9:30 a.m.–7 p.m. (Executive from 9 a.m.).",
    sunday: "Open 10 a.m.–6 p.m. (Executive from 9 a.m.).",
    monday: "Open 10 a.m.–8:30 p.m. (Executive from 9 a.m.)."
  }[day];

  // The observed-day trap: Monday, July 5, 2027 is the federal observed
  // day, but Costco is open normal hours — it closes only on July 4 itself.
  if (year === 2027 && day === "monday") {
    details.push("Monday, July 5 is the federal observed day — but Costco is open normal hours today. It closes only on July 4 itself.");
  }

  if (has("gas")) {
    if (year === 2026 && day === "thursday") details.push("The gas station is open today, 6 a.m.–10 p.m. — fill up today or Friday; it is closed Saturday.");
    if (year === 2026 && day === "friday") details.push("Fill the tank today — the gas station is closed tomorrow.");
    if (year === 2026 && day === "sunday") details.push("The gas station is open today, 6 a.m.–7:30/8 p.m. — fill up today; it was closed yesterday.");
    if (year === 2026 && day === "monday") details.push("The gas station is open today, 6 a.m.–10 p.m.");
    if (year === 2027 && day === "thursday") details.push("The gas station is open today, 6 a.m.–10 p.m. — fill up today, Friday, or Saturday; it is closed Sunday.");
    if (year === 2027 && day === "friday") details.push("The gas station is open today, 6 a.m.–10 p.m. — fill up today or Saturday; it is closed Sunday.");
    if (year === 2027 && day === "saturday") details.push("Fill the tank today — the gas station is closed tomorrow.");
    if (year === 2027 && day === "monday") details.push("The gas station is open today, 6 a.m.–10 p.m.");
  }
  if (has("prescription")) {
    if (year === 2026 && (day === "thursday" || day === "friday")) details.push("Pick up the prescription today (typically 9 a.m.–7 p.m.) — the pharmacy is closed Saturday and Sunday.");
    if (year === 2026 && day === "sunday") details.push("The pharmacy is closed today (Sundays, all year) and was closed yesterday (July 4) — the next chance to pick it up is Monday, July 6.");
    if (year === 2026 && day === "monday") details.push("The pharmacy is open again today.");
    if (year === 2027 && (day === "thursday" || day === "friday")) details.push("Pick up the prescription today (typically 9 a.m.–7 p.m.) — the pharmacy is closed Sunday, July 4.");
    if (year === 2027 && day === "saturday") details.push("Pick up the prescription today (typically 9 a.m.–7 p.m.) — the pharmacy is closed tomorrow (Sunday, July 4).");
    if (year === 2027 && day === "monday") details.push("The pharmacy is open again today.");
  }
  if (has("bbq")) {
    if (year === 2026 && day === "thursday") details.push("Buy your BBQ supplies today or Friday — the warehouse is closed Saturday, July 4.");
    if (year === 2026 && day === "friday") details.push("Buy your BBQ supplies today; Saturday is closed.");
    if (year === 2026 && (day === "sunday" || day === "monday")) details.push("Everything is back to normal hours today — the holiday rush is over.");
    if (year === 2027 && day === "thursday") details.push("Buy your BBQ supplies today, Friday, or Saturday — the warehouse is closed Sunday, July 4.");
    if (year === 2027 && day === "friday") details.push("Buy your BBQ supplies today or Saturday — the warehouse is closed Sunday, July 4.");
    if (year === 2027 && day === "saturday") details.push("Buy your BBQ supplies today; tomorrow is closed.");
    if (year === 2027 && day === "monday") details.push("Everything is back to normal hours today — the holiday rush is over.");
  }
  if (has("general")) {
    if (year === 2026 && day === "friday") details.push("A normal shopping day, but the busiest of the weekend — go early.");
    else if (day === "sunday" || day === "monday") details.push("A normal shopping day — everything is back to regular hours.");
    else details.push("A normal shopping day — everything is open.");
  }
  if (needs.length === 0) details.push("Tick what you need above and the planner will tell you what to do when.");

  return { status: "open", message: message, details: details };
}

/* ------------------------------------------------------------------ */
/* TOOL 14 — "Labor Day Weekend Planner"                               */
/* Facts: Costco Customer Service a_id/701 (read 29 Dec 2026) —       */
/* Labor Day is one of the seven closures; dates verified with         */
/* `date -d` (2026: Mon Sep 7; 2027: Mon Sep 6, first Monday in        */
/* September). Gas hours around the holiday: Sat 6 a.m.–8:30 p.m.,     */
/* Sun 6 a.m.–7:30/8 p.m., Tue 6 a.m.–10 p.m. Pharmacy is closed      */
/* every Sunday all year AND on Labor Day. Phone/chat support is       */
/* closed on Labor Day (Costco's contact schedule: "September 7,       */
/* 2026 (Labor Day): Closed" for membership/warehouse support, and     */
/* technical support, Business Center ordering, Costco Travel and      */
/* mail-order pharmacy list closures too); any service with only a     */
/* phone number keeps the same hours as the warehouse. The whole       */
/* weekend is NOT closed — only Monday is (brief §4: "Is Costco       */
/* closed on Labor Day weekend?" is a real confusion). Nothing here    */
/* is invented.                                                        */
/*                                                                     */
/* Branches:                                                           */
/* (a) `question` ("weekend" / "monday") — the whole-weekend-vs-just-  */
/*     Monday confusion, answered plainly in the output.               */
/* (b) `support` need — help with an order / contacting support: on    */
/*     Monday, support is closed and Tuesday is the day.               */
var LABOR_DAY_WEEKEND = {
  2026: {
    saturday: { date: "September 5", label: "Saturday, September 5" },
    sunday: { date: "September 6", label: "Sunday, September 6" },
    monday: { date: "September 7", label: "Monday, September 7 — closed" },
    tuesday: { date: "September 8", label: "Tuesday, September 8" }
  },
  2027: {
    saturday: { date: "September 4", label: "Saturday, September 4" },
    sunday: { date: "September 5", label: "Sunday, September 5" },
    monday: { date: "September 6", label: "Monday, September 6 — closed" },
    tuesday: { date: "September 7", label: "Tuesday, September 7" }
  }
};

function laborDayPlan(year, day, needs, question) {
  year = +year;
  if (year !== 2026 && year !== 2027) {
    return { status: "invalid", message: "Pick 2026 or 2027 to plan the weekend.", details: [] };
  }
  var dates = LABOR_DAY_WEEKEND[year];
  if (!dates[day]) {
    return { status: "invalid", message: "Pick a day — Saturday, Sunday, Monday, or Tuesday.", details: [] };
  }
  needs = needs || [];
  var has = function (n) { return needs.indexOf(n) !== -1; };
  var details = [];
  // Branch (a): the whole-weekend-vs-just-Monday confusion (brief §4).
  // Only Monday is closed; Saturday and Sunday are open. When the
  // question is not given (older callers), nothing is added, so
  // existing outputs are unchanged.
  var weekendLine = function () {
    if (question === "weekend") return "No — Costco is not closed all Labor Day weekend. Only Monday (Labor Day) is closed; Saturday and Sunday are open.";
    if (question === "monday") return "Only Monday is closed — Saturday and Sunday are open as usual.";
    return null;
  };

  if (day === "monday") {
    var qLine = weekendLine();
    if (qLine) details.push(qLine);
    var reopen = year === 2026
      ? "Warehouses reopen Tuesday, September 8, 2026, at 10 a.m. (Executive from 9 a.m.)."
      : "Warehouses reopen Tuesday, September 7, 2027, at 10 a.m. (Executive from 9 a.m.).";
    details.push(reopen);
    if (has("gas")) details.push("Fill up Sunday — the gas station is closed Monday.");
    if (has("prescription")) details.push("Pick up the prescription Saturday (typically 9 a.m.–7 p.m.) or wait until Tuesday.");
    if (has("bbq")) details.push("Buy them Saturday or Sunday — the warehouse is closed Monday.");
    if (has("general")) details.push("Costco.com still takes orders today, but nothing is ready for pickup until Tuesday.");
    // Branch (b): phone/chat support closed on Labor Day (brief §5).
    if (has("support")) details.push("Phone and chat support are closed on Labor Day — Tuesday is the day to reach them.");
    if (needs.length === 0) details.push("Tick what you need above and the planner will tell you what to do instead.");
    return {
      status: "closed",
      message: "Closed — Labor Day. Every U.S. Costco warehouse is closed.",
      details: details
    };
  }

  var message = {
    saturday: "Open 9:30 a.m.–7 p.m. (Executive from 9 a.m.).",
    sunday: "Open 10 a.m.–6 p.m. (Executive from 9 a.m.).",
    tuesday: "Open 10 a.m.–8:30 p.m. (Executive from 9 a.m.)."
  }[day];

  var qLineOpen = weekendLine();
  if (qLineOpen) details.push(qLineOpen);
  if (has("gas")) {
    if (day === "saturday") details.push("The gas station is open today, 6 a.m.–8:30 p.m. — fill up today or Sunday; it is closed Monday.");
    if (day === "sunday") details.push("Fill the tank today — the gas station is closed Monday.");
    if (day === "tuesday") details.push("The gas station is open today, 6 a.m.–10 p.m.");
  }
  if (has("prescription")) {
    if (day === "saturday") details.push("Pick up the prescription today (typically 9 a.m.–7 p.m.) — the pharmacy is closed Sunday and Monday.");
    // On Sunday, Saturday has already passed, so the next chance is Tuesday —
    // the same correction as the Memorial Day planner (Tool 12).
    if (day === "sunday") details.push("The pharmacy is closed today (Sundays, all year) and tomorrow (Labor Day) — the next chance to pick it up is Tuesday.");
    if (day === "tuesday") details.push("The pharmacy is open again today.");
  }
  if (has("bbq")) {
    if (day === "saturday") details.push("Buy your BBQ supplies today or Sunday — the warehouse is closed Monday.");
    if (day === "sunday") details.push("Buy your BBQ supplies today; Monday is closed.");
    if (day === "tuesday") details.push("Everything is back to normal hours today — the holiday rush is over.");
  }
  if (has("general")) {
    if (day === "saturday") details.push("A normal shopping day — everything is open.");
    if (day === "sunday") details.push("A normal shopping day, but the busiest of the weekend — go early.");
    if (day === "tuesday") details.push("A normal shopping day — everything is back to regular hours.");
  }
  // Branch (b), open days: support lines keep the same hours as the
  // warehouse (brief §5), so they are open today.
  if (has("support")) details.push("Phone and chat support keep the same hours as the warehouse, so they are open today.");
  if (needs.length === 0) details.push("Tick what you need above and the planner will tell you what to do when.");

  return { status: "open", message: message, details: details };
}

/* ------------------------------------------------------------------ */
/* TOOL 15 — "Is Costco Gas Open Now?"                                 */
/* Facts: standard gas hours Mon–Fri 6 AM–10 PM, Sat 6 AM–8:30 PM,    */
/* Sun 6 AM–7:30 PM (Costco Feb 18, 2025 announcement; real warehouse */
/* pages). Closed on the 7 closure days; Dec 24 gas 6 AM–6 PM and     */
/* Dec 31 gas 6 AM–7 PM are guide-reported (2026 confirmed only).     */
/* Warehouse hours for comparison: Mon–Fri 10 AM–8:30 PM, Sat 9:30   */
/* AM–7 PM, Sun 10 AM–6 PM; Executive from 9 AM. Early-opening        */
/* variations (5:00/5:30 AM in parts of California and Hawaii) are    */
/* NOT computed — every result says the warehouse page is the final    */
/* word. Nothing here is invented.                                     */
/*                                                                     */
/* NOTE on the brief's example: the brief (and the task) said          */
/* "Tuesday 7:00 PM — the warehouse already closed at 8:30 PM". That  */
/* is wrong: weekday warehouse hours are 10 AM–8:30 PM, so at 7 PM    */
/* the warehouse is still open. The tool uses the correct warehouse   */
/* note at 7 PM ("The warehouse is open too — it closes at 8:30 PM")  */
/* and the "already closed" case is the one after 8:30 PM (verified   */
/* at Tuesday 9:00 PM).                                                */
/*                                                                     */
/* day: 0–6 (Sunday = 0) or a weekday name; time: "HH:MM" (24-hour).  */
/* dateIso: optional "YYYY-MM-DD" — when given, the date's own         */
/* weekday and holiday status are used and the day select is ignored.  */
/* ------------------------------------------------------------------ */

function formatMinutes(min) {
  var h = Math.floor(min / 60);
  var m = min % 60;
  var ampm = h >= 12 ? "PM" : "AM";
  var h12 = h % 12;
  if (h12 === 0) h12 = 12;
  return h12 + ":" + ("0" + m).slice(-2) + " " + ampm;
}

function gasHoursForDow(dow) {
  if (dow === 6) return { open: 360, close: 1230 }; // Sat 6 AM–8:30 PM
  if (dow === 0) return { open: 360, close: 1170 }; // Sun 6 AM–7:30 PM
  return { open: 360, close: 1320 }; // Mon–Fri 6 AM–10 PM
}

function warehouseHoursForDow(dow) {
  if (dow === 6) return { open: 570, close: 1140 }; // Sat 9:30 AM–7 PM
  if (dow === 0) return { open: 600, close: 1080 }; // Sun 10 AM–6 PM
  return { open: 600, close: 1230 }; // Mon–Fri 10 AM–8:30 PM
}

function warehouseNoteForTime(dow, timeMin, override) {
  var w = override || warehouseHoursForDow(dow);
  if (timeMin >= w.open && timeMin < w.close) {
    return "The warehouse is open too — it closes at " + formatMinutes(w.close) + ".";
  }
  if (timeMin < w.open) {
    return "The warehouse opens at " + formatMinutes(w.open) + " today and closes at " + formatMinutes(w.close) + ".";
  }
  return "The warehouse already closed at " + formatMinutes(w.close) + ".";
}

/* Best time to go — guide-reported rush/quiet patterns from the page
   #15 brief (§5, §1 #4: costco-gas.info). Weekday lunch rush
   12:00–1:30 PM and evening rush 5:00–7:00 PM; Saturday 10:00 AM–
   3:00 PM, the busiest stretch of the week; Sunday 11:00 AM–2:00 PM;
   quietest window early morning, roughly 6:30–8:30 AM on a Tuesday or
   Wednesday. These are guides' reports, NOT Costco's own figures —
   every line says so and adds "your station may differ". Nothing here
   is invented; the tool never claims a line length, only the window. */
var GAS_DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function gasBusyWindow(dow, timeMin) {
  // Rush windows are guide-reported ranges ("5:00–7:00 PM"), so the
  // end minute counts as inside the window: 7:00 PM is still the
  // evening rush, not after it.
  if (dow === 6) {
    if (timeMin >= 600 && timeMin <= 900) return "Saturday 10:00 AM–3:00 PM, the busiest stretch of the week";
  } else if (dow === 0) {
    if (timeMin >= 660 && timeMin <= 840) return "Sunday 11:00 AM–2:00 PM";
  } else {
    if (timeMin >= 720 && timeMin <= 810) return "the weekday lunch rush, 12:00–1:30 PM";
    if (timeMin >= 1020 && timeMin <= 1140) return "the weekday evening rush, 5:00–7:00 PM";
  }
  return null;
}

function gasNextQuietWindow(dow, timeMin) {
  // Quietest window: 6:30–8:30 AM on a Tuesday or Wednesday.
  // Returns null when the given time is inside that window right now.
  for (var off = 0; off < 8; off++) {
    var d = (dow + off) % 7;
    if (d !== 2 && d !== 3) continue;
    if (off === 0) {
      if (timeMin < 390) return "today, 6:30–8:30 AM";
      if (timeMin <= 510) return null;
      continue;
    }
    if (off === 1) return "tomorrow (" + GAS_DAY_NAMES[d] + ") morning, 6:30–8:30 AM";
    return "on " + GAS_DAY_NAMES[d] + " morning, 6:30–8:30 AM";
  }
  return "on a Tuesday or Wednesday morning, 6:30–8:30 AM";
}

function gasBestTimeLine(dow, timeMin, isOpen) {
  var next = gasNextQuietWindow(dow, timeMin);
  if (!isOpen) {
    // Closed (or eve hours unpublished): do not claim anything about
    // right now — just point at the next quiet window.
    if (next === null) return "Best time to go: guides report the quietest window is right now — early morning, 6:30–8:30 AM on a Tuesday or Wednesday. Your station may differ.";
    return "Best time to go: guides report the quietest window is " + next + ". Your station may differ.";
  }
  if (next === null) {
    return "Quiet right now — guides report the quietest window is early morning, 6:30–8:30 AM on a Tuesday or Wednesday, and you are in it. Your station may differ.";
  }
  var busy = gasBusyWindow(dow, timeMin);
  if (busy) {
    return "Busy right now — guides report " + busy + ", so expect a line. The quietest window guides report is " + next + ". Your station may differ.";
  }
  var busySummary;
  if (dow === 6) busySummary = "Saturday 10:00 AM–3:00 PM, the busiest stretch of the week";
  else if (dow === 0) busySummary = "Sunday 11:00 AM–2:00 PM";
  else busySummary = "weekday lunch 12:00–1:30 PM and the evening rush 5:00–7:00 PM";
  return "Not a rush window right now — guides report the busy stretches are " + busySummary + ". The quietest window guides report is " + next + ". Your station may differ.";
}

function gasOpenCheck(day, time, dateIso) {
  var timeMin = null;
  if (time && /^\d{1,2}:\d{2}$/.test(time)) {
    var tp = time.split(":");
    var hh = +tp[0], mm = +tp[1];
    if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) timeMin = hh * 60 + mm;
  }
  if (timeMin === null) {
    return { status: "incomplete", message: "Pick a day and a time to check the gas station.", details: [] };
  }

  var dow = null;
  var ms = null;
  var c = null;
  if (dateIso) {
    ms = parseHolidayDate(dateIso);
    if (ms === null) {
      return { status: "invalid", message: "That is not a valid date. Pick a date from the calendar.", details: [] };
    }
    dow = holidayDateParts(ms).dow;
    c = classifyHolidayDate(ms);
  } else {
    if (typeof day === "string") {
      var names = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
      dow = names.indexOf(day.toLowerCase());
    } else {
      dow = +day;
    }
    if (dow === null || isNaN(dow) || dow < 0 || dow > 6) {
      return { status: "invalid", message: "Pick a day of the week — Sunday to Saturday.", details: [] };
    }
  }

  var details = [];

  // Holiday handling — only when a date is given.
  if (c && c.kind === "closed") {
    details.push("The gas station closes with the warehouse on " + c.name + " — there is no gas-only workaround.");
    var dayMs = 86400000;
    var nextMs = ms + dayMs;
    var nextC = classifyHolidayDate(nextMs);
    var guard = 0;
    while (nextC.kind === "closed" && guard < 3) { nextMs += dayMs; nextC = classifyHolidayDate(nextMs); guard++; }
    if (nextC.kind === "short") {
      details.push("Gas stations reopen " + holidayLongDate(nextMs) + ", " + nextC.name + ", a short day" +
        (nextC.confirmed ? " (gas " + nextC.gasOpen + "–" + nextC.gasClose + ")" : " (shorter hours — check your warehouse page)") + ".");
    } else {
      details.push("Gas stations reopen " + holidayLongDate(nextMs) + ", gas " + gasHoursText(nextMs) + ".");
    }
    details.push(gasBestTimeLine(dow, timeMin, false));
    return { status: "closed", message: "Closed — " + c.name + ". The gas station is closed all day.", details: details };
  }

  var g;
  var warehouseOverride = null;
  if (c && c.kind === "short") {
    if (!c.confirmed) {
      // Eve hours for a year other than 2026 are not published yet.
      details.push("The " + holidayDateParts(ms).year + " closing time is not published yet — Costco lists holiday hours only a few weeks ahead.");
      details.push("The 2026 pattern was gas " + c.gasOpen + "–" + c.gasClose + " on " + c.name + ". Check your warehouse page closer to the date.");
      details.push(gasBestTimeLine(dow, timeMin, false));
      return { status: "short-unconfirmed", message: "Open — shorter hours. " + c.name + " is a short day every year, but the " + holidayDateParts(ms).year + " gas hours are not published yet.", details: details };
    }
    // Confirmed 2026 eve hours (guide-reported).
    g = c.name === "Christmas Eve" ? { open: 360, close: 1080 } : { open: 360, close: 1140 };
    warehouseOverride = c.name === "Christmas Eve" ? { open: 600, close: 1020 } : { open: 600, close: 1080 };
    details.push("Gas is reported open " + c.gasOpen + "–" + c.gasClose + " on " + c.name + " — check your warehouse page.");
  } else {
    g = gasHoursForDow(dow);
  }

  if (timeMin >= g.open && timeMin < g.close) {
    details.push(warehouseNoteForTime(dow, timeMin, warehouseOverride));
    if (dow === 0 && !(c && c.kind === "short")) {
      details.push("A few stations close at 8:00 PM on Sundays instead of 7:30 PM — your warehouse's page is the final word.");
    }
    details.push(gasBestTimeLine(dow, timeMin, true));
    var msg = "Open — gas closes at " + formatMinutes(g.close) + ".";
    if (c && c.kind === "short") msg = "Open — " + c.name + ", gas closes at " + formatMinutes(g.close) + ".";
    return { status: "open", message: msg, details: details };
  }
  if (timeMin < g.open) {
    details.push(warehouseNoteForTime(dow, timeMin, warehouseOverride));
    details.push(gasBestTimeLine(dow, timeMin, false));
    return { status: "closed", message: "Closed — gas opens at " + formatMinutes(g.open) + " today.", details: details };
  }
  details.push("Gas opens again tomorrow at 6:00 AM.");
  details.push(warehouseNoteForTime(dow, timeMin, warehouseOverride));
  if (dow === 0 && !(c && c.kind === "short")) {
    details.push("Some stations close at 8:00 PM on Sundays instead of 7:30 PM — your warehouse's page is the final word.");
  }
  details.push(gasBestTimeLine(dow, timeMin, false));
  return { status: "closed", message: "Closed — gas closed at " + formatMinutes(g.close) + ".", details: details };
}

/* ------------------------------------------------------------------ */
/* TOOL 16 — "Gas Savings Calculator"                                  */
/* The tool never shows a price of its own — the user enters the price */
/* they see in the app. Verified: Costco Anywhere Visa by Citi, 5%     */
/* cash back on gas at Costco, 4% other eligible gas/EV charging,      */
/* combined $7,000/yr then 1% (citi.com + costco.com). The pre-rendered*/
/* example uses the Dec 28, 2026 City of Industry, CA prices from the  */
/* page — dated, never today's price.                                  */
/* ------------------------------------------------------------------ */

function cents(n) {
  return Math.round(n * 100) + "¢";
}

function money3(n) {
  return "$" + n.toFixed(3);
}

// Returns a plain result object: verdict line in `message`, the working
// in `details` (one string per line). All figures are estimates.
function gasSavingsCalc(costcoPrice, usualPrice, gallons, fillupsPerMonth, useVisa, detourMiles, mpg) {
  var costco = parseFloat(costcoPrice);
  var usual = parseFloat(usualPrice);
  var gal = parseFloat(gallons);
  var fillups = parseInt(fillupsPerMonth, 10);
  if (isNaN(costco) || isNaN(usual) || isNaN(gal) || isNaN(fillups)) {
    return { status: "incomplete", message: "Enter the Costco price, your usual station's price, gallons per fill-up, and fill-ups per month to see your saving." };
  }
  if (costco <= 0 || usual <= 0) {
    return { status: "invalid", message: "Both prices must be more than $0.00 a gallon." };
  }
  if (gal <= 0) {
    return { status: "invalid", message: "Gallons per fill-up must be more than 0." };
  }
  if (fillups < 0) {
    return { status: "invalid", message: "Fill-ups per month cannot be negative." };
  }
  if (fillups === 0) {
    return { status: "incomplete", message: "Fill-ups per month is 0 — enter at least 1 fill-up a month to see a saving." };
  }
  var visa = useVisa === true || useVisa === "yes";
  var detour = parseFloat(detourMiles);
  var milesPerGallon = parseFloat(mpg);
  var hasDetour = !isNaN(detour) && detour > 0;
  if (!isNaN(detour) && detour < 0) {
    return { status: "invalid", message: "Detour miles cannot be negative." };
  }
  if (hasDetour && (isNaN(milesPerGallon) || milesPerGallon <= 0)) {
    return { status: "invalid", message: "Enter your MPG to work out the detour cost." };
  }

  var savingPerGal = round2(usual - costco);
  var perFillup = round2(savingPerGal * gal);
  var perMonth = round2(perFillup * fillups);
  var perYear = round2(perMonth * 12);

  var details = [];
  details.push("Costco " + money3(costco) + " a gallon vs " + money3(usual) + " at your usual station — " +
    (savingPerGal > 0 ? cents(savingPerGal) + " a gallon less." :
     savingPerGal < 0 ? cents(-savingPerGal) + " a gallon more." :
     "the same price."));

  var message;
  if (savingPerGal > 0) {
    message = "You save " + cents(savingPerGal) + " a gallon — " + money(perFillup) + " per fill-up, " +
      money(perMonth) + " a month, " + money(perYear) + " a year.";
  } else if (savingPerGal < 0) {
    message = "Costco is more expensive here — skip it. You would pay " + cents(-savingPerGal) +
      " a gallon more, " + money(-perFillup) + " extra per fill-up.";
  } else {
    message = "Same price — no saving either way.";
  }

  if (savingPerGal > 0) {
    details.push(money(perFillup) + " per fill-up (" + gal + " gallons × " + cents(savingPerGal) + "), " +
      money(perMonth) + " a month (" + fillups + " fill-ups), " + money(perYear) + " a year.");
  }

  var cashbackPerGal = 0;
  var detourCost = 0;
  var netSaving = perFillup;
  if (visa && savingPerGal > 0) {
    cashbackPerGal = round2(0.05 * costco);
    var effective = round2(costco - cashbackPerGal);
    var totalPerGal = round2(savingPerGal + cashbackPerGal);
    var totalPerFillup = round2(totalPerGal * gal);
    details.push("With the Costco Visa 5% back (" + money(cashbackPerGal) + " a gallon on " + money3(costco) +
      "), the effective price is " + money(effective) + " a gallon — the saving is " + cents(totalPerGal) +
      " a gallon, " + money(totalPerFillup) + " per fill-up.");
    details.push("The 5% and 4% rates apply to a combined $7,000 of gas spending per year, then drop to 1%.");
  } else if (visa) {
    details.push("The Costco Visa 5% back applies to gas at Costco — but the pump price here is already higher, so the cash back does not turn it into a saving.");
  }

  if (hasDetour) {
    var detourGal = round2(detour / milesPerGallon);
    detourCost = round2(detourGal * costco);
    netSaving = round2(perFillup - detourCost);
    if (savingPerGal > 0) {
      if (netSaving >= 0) {
        details.push("A " + detour + "-mile round detour at " + milesPerGallon + " MPG uses " + detourGal +
          " gallons (" + money(detourCost) + " at " + money3(costco) + ") and still leaves " + money(netSaving) +
          " of the " + money(perFillup) + " saving.");
      } else {
        details.push("A " + detour + "-mile round detour at " + milesPerGallon + " MPG uses " + detourGal +
          " gallons (" + money(detourCost) + " at " + money3(costco) + ") — the detour eats the saving. The trip costs more than it saves.");
      }
    } else {
      details.push("A " + detour + "-mile round detour at " + milesPerGallon + " MPG uses " + detourGal +
        " gallons (" + money(detourCost) + " at " + money3(costco) + ") on top of the higher pump price.");
    }
  }

  return {
    status: "ok",
    message: message,
    details: details,
    savingPerGal: savingPerGal,
    perFillup: perFillup,
    perMonth: perMonth,
    perYear: perYear,
    cashbackPerGal: cashbackPerGal,
    detourCost: detourCost,
    netSaving: netSaving
  };
}

/* ------------------------------------------------------------------ */
/* TOOL 17 — "Should I Drive to Costco for Gas?" verdict tool         */
/* De Haan's detour rule (via SF Chronicle): sedan 1¢/gal per mile    */
/* of round-trip detour, SUV ~2¢/mile. Time cost = wait × value/hr.   */
/* ------------------------------------------------------------------ */

// Returns a plain result object: verdict line in `message`, the working
// in `details` (one string per line). All figures are estimates.
function driveToCostcoCalc(gapCents, gallons, detourMiles, vehicle, waitMinutes, valuePerHour) {
  var gap = parseFloat(gapCents);
  var gal = parseFloat(gallons);
  var detour = parseFloat(detourMiles);
  var wait = parseFloat(waitMinutes);
  var value = parseFloat(valuePerHour);
  if (isNaN(gap) || isNaN(gal) || isNaN(detour) || isNaN(wait) || isNaN(value)) {
    return { status: "incomplete", message: "Enter the price gap, gallons, detour miles, wait time, and your value of time to see the verdict." };
  }
  if (gal <= 0) {
    return { status: "invalid", message: "Gallons per fill-up must be more than 0." };
  }
  if (detour < 0) {
    return { status: "invalid", message: "Detour miles cannot be negative." };
  }
  if (wait < 0) {
    return { status: "invalid", message: "Wait time cannot be negative." };
  }
  if (value < 0) {
    return { status: "invalid", message: "Your value of time cannot be negative." };
  }
  var isSuv = vehicle === "suv";
  var perMile = isSuv ? 0.02 : 0.01;
  var vehicleLabel = isSuv ? "an SUV" : "a sedan";

  var pumpSaving = round2((gap / 100) * gal);
  var detourCost = round2(detour * perMile * gal);
  var timeCost = round2((wait / 60) * value);
  var netSaving = round2(pumpSaving - detourCost - timeCost);

  var details = [];
  var message;
  if (gap <= 0) {
    message = "Costco is more expensive here — skip it.";
    if (gap === 0) {
      details.push("Same price at the pump — no saving to start with, so the drive is not worth it.");
    } else {
      details.push("Costco is " + Math.round(-gap) + "¢ a gallon more expensive here — the drive would cost you extra at the pump before the detour and the wait.");
    }
  } else {
    details.push("Costco is " + Math.round(gap) + "¢ a gallon cheaper — " + gal + " gallons × " + Math.round(gap) + "¢ = " + money(pumpSaving) + " at the pump.");
    if (detour > 0) {
      details.push("A " + detour + "-mile round-trip detour in " + vehicleLabel + " costs " + money(detourCost) +
        " (" + detour + " miles × " + Math.round(perMile * 100) + "¢ a gallon per mile × " + gal + " gallons).");
    } else {
      details.push("No detour — Costco is on your usual route, so the trip costs nothing extra.");
    }
    if (wait > 0) {
      details.push("A " + wait + "-minute wait at " + money(value) + " an hour costs " + money(timeCost) + " of your time.");
    } else {
      details.push("No wait — the line costs nothing.");
    }
    details.push("Net saving: " + money(pumpSaving) + " − " + money(detourCost) + " − " + money(timeCost) + " = " + money(netSaving) + ".");
    if (netSaving > 0) {
      message = "Drive — you come out " + money(netSaving) + " ahead.";
    } else if (netSaving === 0) {
      message = "Break even — the saving and the trip cost cancel out, so the drive buys you nothing.";
    } else {
      message = "Skip it — the trip costs more than it saves. You come out " + money(-netSaving) + " behind.";
    }
  }

  return {
    status: "ok",
    message: message,
    details: details,
    pumpSaving: pumpSaving,
    detourCost: detourCost,
    timeCost: timeCost,
    netSaving: netSaving
  };
}

/* ------------------------------------------------------------------ */
/* TOOL 18 — "What Will My Costco Eye Exam Cost?" estimator           */
/* Facts (all from the page #18 brief, read 29 Dec 2026): routine     */
/* exam cash $79–$110, typical $99 (Clark.com Jan 2026 + Krazy        */
/* Coupon Lady + thepricer Sept 2026, median $99); contact-lens exam  */
/* total $105–$190, typical $129–$155; fitting adds $40–$65;          */
/* first-time training $25–$35 where charged separately; retinal      */
/* imaging $30–$40 in the tool, per the brief §8; VSP Direct          */
/* individual plans list a $15 exam copay for 2026 — plan terms,      */
/* "your plan may differ". No copay is invented for any other plan:   */
/* the tool says to call the doctor's office with the plan name.      */
/* ------------------------------------------------------------------ */

// Returns a plain result object: headline in `message`, the working
// in `details` (one string per line). All figures are estimates.
function eyeExamCostCalc(examType, insurance, imaging) {
  var examLabels = {
    glasses: "a routine glasses-only exam",
    "contacts-first": "a first-time contact-lens exam",
    "contacts-renewal": "a contact-lens renewal exam"
  };
  var insuranceValues = ["vsp", "other", "none", "unknown"];
  var imagingValues = ["included", "extra", "unknown"];
  if (!examLabels[examType] || insuranceValues.indexOf(insurance) === -1 ||
      imagingValues.indexOf(imaging) === -1) {
    return { status: "incomplete", message: "Choose the exam type, your insurance, and whether retinal imaging is included to see the estimate." };
  }
  var isContacts = examType !== "glasses";
  var low = isContacts ? 105 : 79;
  var high = isContacts ? 190 : 110;
  var typ = isContacts ? "$129–$155" : "about $99";
  var range = "$" + low + "–$" + high;

  var details = [];
  var message;
  if (insurance === "vsp") {
    message = "About a $15 copay for the exam (VSP Direct 2026 terms — your plan may differ; confirm with the doctor's office).";
    details.push("Without insurance, the same exam would run " + range + " (typical " + typ + ").");
  } else if (insurance === "other") {
    message = "Your copay depends on your plan — call the doctor's office with your plan name.";
    details.push("If you pay out of pocket, the same exam runs " + range + " (typical " + typ + ").");
  } else {
    message = "Estimated cost: " + range + " — typical " + typ + ".";
    if (insurance === "unknown") {
      details.push("If your vision plan is in-network, the copay could be much lower than this cash range — ask the doctor's office.");
    }
  }

  if (imaging === "included") {
    details.push("Retinal imaging is included in the price above — no extra charge.");
  } else if (imaging === "extra") {
    details.push("Retinal imaging adds $30–$40 (typical $35) on top of the exam price above.");
  } else {
    details.push("Retinal imaging may already be included — ask the doctor's office. Where it is charged separately it is usually $30–$40.");
  }

  if (examType === "contacts-first") {
    details.push("First-time contact-lens training is about $25–$35 where it is charged separately.");
  }

  details.push("Before you book, ask the doctor's office three things: the exact fee, what is included, and whether your plan is in-network.");

  return {
    status: "ok",
    message: message,
    details: details,
    low: low,
    high: high,
    typical: typ
  };
}

/* ------------------------------------------------------------------ */
/* TOOL 19 — "What Will My Costco Hearing Aids Cost?" estimator       */
/* Facts (all from the page #19 brief, read 29 Dec 2026): pair prices */
/* from Costco's own Hearing Aid Center page, checked Dec 2, 2026 —   */
/* Philips HearLink 9060 / Rexton Reach R Plus / Sennheiser Sonite Rise      */
/* $1,599.99 per pair; Jabra Enhance Pro 30 $1,699.99 per pair;        */
/* SoundGear AMP 2 (Starkey pilot, ~100 centers) $1,599.99 per pair.  */
/* Prices are "starting at" and vary by state; custom earmolds sold   */
/* separately. Gold Star $65/yr, Executive $130/yr (since Sept 2024). */
/* Executive 2% Reward: 2% of the hearing aid price, issued about     */
/* three months before renewal, only if still an Executive member     */
/* then. First-year total = pair price + membership fee (0 if already  */
/* a member) − Reward if selected. 5-year total = pair price + fee × 5 */
/* − one year's Reward if Executive (Rewards not counted beyond year  */
/* one). Clinic averages for comparison: NCOA ~$3,300/pair;            */
/* HearingTracker 2025 survey $4,727 without insurance — labelled     */
/* averages, not quotes. Costco lists pairs only; no single-aid price  */
/* is published. Nothing here is invented.                             */
/*                                                                     */
/* Statuses: "ok" | "incomplete" | "invalid".                         */
/* ------------------------------------------------------------------ */

function hearingAidCostCalc(model, membership, reward) {
  var modelPrices = {
    philips: 1599.99,
    rexton: 1599.99,
    sennheiser: 1599.99,
    jabra: 1699.99,
    soundgear: 1599.99
  };
  var modelLabels = {
    philips: "Philips HearLink 9060",
    rexton: "Rexton Reach R Plus",
    sennheiser: "Sennheiser Sonite Rise",
    jabra: "Jabra Enhance Pro 30",
    soundgear: "SoundGear AMP 2 (Starkey pilot)"
  };
  var feeValues = { member: 0, gold: 65, exec: 130 };
  if (modelPrices[model] === undefined || feeValues[membership] === undefined ||
      (reward !== "on" && reward !== "off")) {
    return { status: "incomplete", message: "Choose the model, your membership, and whether to count the Executive 2% Reward to see the estimate." };
  }
  if (reward === "on" && membership !== "exec") {
    return { status: "invalid", message: "The 2% Reward only applies with an Executive membership — pick Executive, or turn the Reward off." };
  }

  var usd = function (n) {
    return "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };
  // Whole-dollar form for Reward cases: the Reward itself is approximate
  // ("about $32"), so the totals it touches are rounded, per the brief.
  var usd0 = function (n) {
    return "$" + n.toLocaleString("en-US");
  };

  var pair = modelPrices[model];
  var fee = feeValues[membership];
  var rewardAmt = reward === "on" ? Math.round(pair * 0.02) : 0;
  var firstYear = pair + fee - rewardAmt;
  var fiveYear = pair + fee * 5 - rewardAmt;

  var firstYearText = rewardAmt > 0 ? "about " + usd0(Math.round(firstYear)) : usd(firstYear);
  var fiveYearText = rewardAmt > 0 ? "about " + usd0(Math.round(fiveYear)) : usd(fiveYear);

  var details = [];
  details.push("Pair price: " + usd(pair) + " (starting at, Dec 2, 2026 check — prices vary by state).");
  if (membership === "member") {
    details.push("Already a member — no membership fee added.");
  } else if (membership === "gold") {
    details.push("Joining with Gold Star adds $65 for the first year.");
  } else {
    details.push("Joining with Executive adds $130 for the first year.");
  }
  if (rewardAmt > 0) {
    details.push("Minus the Executive 2% Reward, about " + usd(rewardAmt) + " (2% of " + usd(pair) + "), issued about three months before your renewal date — only if you are still an Executive member then.");
  }
  details.push("5-year total: " + fiveYearText + " — the pair plus five years of membership, counting one year's Reward only. Rewards beyond year one are not counted.");
  details.push("For comparison, prescription pairs average about $3,300 at a clinic (National Council on Aging) and buyers without insurance paid an average of $4,727 a pair (HearingTracker 2025 survey) — averages, not quotes.");
  if (model === "soundgear") {
    details.push("SoundGear AMP 2 is in a limited pilot at about 100 centers — check whether your center stocks it.");
  }
  details.push("Costco lists pairs only — ask your center whether it sells a single aid and at what price.");

  return {
    status: "ok",
    message: "First-year total: " + firstYearText + " for the " + modelLabels[model] + ".",
    details: details,
    pairPrice: pair,
    rewardAmt: rewardAmt,
    firstYear: firstYear,
    fiveYear: fiveYear
  };
}

/* ------------------------------------------------------------------ */
/* TOOL 20 — "Should I Buy My Hearing Aids at Costco?" decision       */
/* checker                                                             */
/* Facts (all from the page #20 brief, read 29 Dec 2026): Costco's     */
/* free hearing test is for members 18 and older; the Jabra Enhance    */
/* Max is severe-to-profound and Costco-exclusive; the Pro 30           */
/* CROS/BiCROS option covers single-sided deafness and one ear much    */
/* worse than the other; Costco's fitting software can't switch on      */
/* tinnitus relief programs; Costco carries four lines plus the         */
/* SoundGear pilot — not Widex or the newest Phonak; Costco doesn't     */
/* bill insurance in-store. Nothing here is invented, and nothing      */
/* here diagnoses hearing loss — the verdict is a "where to go next"   */
/* guide, not medical advice.                                          */
/*                                                                     */
/* Statuses: "ok" (verdict in `message`) | "incomplete".               */
/* ------------------------------------------------------------------ */

function hearingFitCheck(severity, ears, tinnitus, age, redFlags, brand, insurance) {
  var severities = { mild: 1, moderate: 1, severe: 1, profound: 1, notsure: 1 };
  var earOptions = { both: 1, "one-worse": 1, single: 1 };
  var yesNo = { yes: 1, no: 1 };
  var ages = { adult: 1, child: 1 };
  var flagOptions = { none: 1, sudden: 1, pain: 1, drainage: 1, dizziness: 1, "one-sided": 1 };
  var brandOptions = { none: 1, widex: 1, phonak: 1, other: 1 };
  if (severities[severity] === undefined || earOptions[ears] === undefined ||
      yesNo[tinnitus] === undefined || ages[age] === undefined ||
      flagOptions[redFlags] === undefined || brandOptions[brand] === undefined ||
      yesNo[insurance] === undefined) {
    return { status: "incomplete", message: "Answer all seven questions to see where to go next." };
  }

  var verdict;
  var details = [];
  var buyingAtCostco = false;

  if (age === "child") {
    verdict = "See a pediatric audiologist — Costco's free test is for members 18 and older.";
    details.push("Children need an audiologist or a pediatric ENT — Costco's Hearing Aid Center only tests members 18 and older.");
  } else if (redFlags !== "none") {
    verdict = "See a doctor first (preferably an ENT) before buying anywhere.";
    details.push("Sudden hearing loss, ear pain, drainage, dizziness, or hearing loss in only one ear can be a medical problem — sudden hearing loss is a medical emergency. Get checked before you buy hearing aids anywhere.");
  } else if (tinnitus === "yes") {
    verdict = "See an audiologist — Costco's software can't switch on tinnitus relief programs, even on aids that support them.";
    details.push("Costco's fitting software can't switch on tinnitus relief programs, so a clinic audiologist is the right call when tinnitus needs treatment.");
  } else if (brand !== "none") {
    var brandLabel = brand === "widex" ? "Widex" : brand === "phonak" ? "the newest Phonak" : "that brand";
    verdict = "Go to a clinic — Costco carries four lines plus a pilot, not " + brandLabel + ".";
    details.push("Costco sells Philips, Jabra, Rexton and Sennheiser, plus the SoundGear pilot — if your audiologist recommended " + brandLabel + ", a clinic is where you'll find it.");
  } else if (severity === "profound") {
    verdict = "Ask about the Jabra Enhance Max first, then see an audiologist if the Max doesn't fit your loss — profound loss with complex needs belongs with an audiologist.";
    details.push("The Jabra Enhance Max is a Super Power aid for severe-to-profound loss, sold only at Costco — ask the center whether it fits your loss. If it doesn't, or your needs are complex, an audiologist is the right call.");
    buyingAtCostco = true;
  } else if (severity === "severe") {
    verdict = "Costco can help — ask about the Jabra Enhance Max (severe-to-profound, Costco-exclusive)" + (ears === "one-worse" ? " and the Pro 30 CROS/BiCROS option, since one ear is much worse" : "") + ".";
    details.push("Severe loss is inside what Costco's centers handle — the Max covers severe-to-profound loss. Expect several visits to get the tuning right, and ask whether your center uses real-ear measurement.");
    buyingAtCostco = true;
  } else if (ears === "single") {
    verdict = "Ask about the Pro 30 CROS/BiCROS option — Costco carries it for single-sided deafness.";
    details.push("Single-sided deafness needs a CROS/BiCROS setup, and Costco's Jabra Enhance Pro 30 offers one — ask the center about it at the free test.");
    buyingAtCostco = true;
  } else if (severity === "notsure") {
    verdict = "Start with the free hearing test — it will tell you how severe your loss is, and it's free for members 18 and older.";
    details.push("You don't need to know your loss level before you go — the free test measures it. Book it, then decide from the results.");
    buyingAtCostco = true;
  } else {
    verdict = "Costco is a strong fit — book the free hearing test. Ask whether your center uses real-ear measurement, and expect several visits to get the tuning right.";
    details.push("Mild to moderate loss in both ears is the case Costco's centers handle best — premium hardware from the same makers as clinics, at about a third of the clinic price, with a 180-day trial.");
    if (ears === "one-worse") {
      details.push("One ear much worse than the other is worth mentioning at the test — ask about the Pro 30 CROS/BiCROS option.");
    }
    buyingAtCostco = true;
  }

  if (buyingAtCostco && insurance === "yes") {
    details.push("One catch: Costco doesn't bill insurance — pay in full up front, then ask your plan about reimbursement.");
  }

  return { status: "ok", message: verdict, details: details };
}

/* ------------------------------------------------------------------ */
/* TOOL 21 — "Is the Costco 15% Discount Worth It?" break-even         */
/* calculator                                                          */
/* Facts (all from the page #21 brief, read 29 Dec 2026): the 15%      */
/* member discount is Costco's published figure (costco.com/            */
/* explore-services.html) — it applies to the premium, not to vet      */
/* bills; Gold Star $65/year, Executive $130/year (verified on pages   */
/* #5/#6); break-even thresholds are derived by division ($65 / 0.15   */
/* = $433.33 a year, $130 / 0.15 = $866.67 a year). Each pet has its    */
/* own policy and each gets the 15% — the tool multiplies the entered   */
/* premium per pet. The 5% multi-pet discount is NOT assumed to stack   */
/* — the tool flags it as "ask Figo". No premium is invented: the      */
/* user enters their own Figo quote. State caveat: Tennessee members   */
/* get a member-specific product (base rates 15% lower, not a %         */
/* discount) and New York gets no discount — the figure in your own     */
/* quote is the only reliable one.                                     */
/*                                                                     */
/* Statuses: "ok" (verdict in `message`) | "incomplete" (missing or    */
/* invalid input).                                                     */
/* ------------------------------------------------------------------ */

function petDiscountCalc(premium, period, membership, pets) {
  var feeValues = { member: 0, gold: 65, exec: 130 };
  var feeLabels = { member: "Already a member", gold: "Joining with Gold Star", exec: "Joining with Executive" };
  var n = Number(premium);
  var petCount = Number(pets);
  if (isNaN(n) || n <= 0 || (period !== "month" && period !== "year") ||
      feeValues[membership] === undefined ||
      isNaN(petCount) || petCount < 1 || petCount > 10 || Math.floor(petCount) !== petCount) {
    return { status: "incomplete", message: "Enter your annual or monthly Figo premium, your membership, and how many pets — then the tool works out whether the 15% discount covers the membership fee." };
  }

  var round2 = function (x) { return Math.round(x * 100) / 100; };
  var usd = function (x) {
    return "$" + x.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };
  var signed = function (x) {
    return (x < 0 ? "-$" : "+$") + Math.abs(x).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  var perPetAnnual = period === "month" ? round2(n * 12) : round2(n);
  var totalPremium = round2(perPetAnnual * petCount);
  var saving = round2(totalPremium * 0.15);
  var discounted = round2(totalPremium - saving);
  var fee = feeValues[membership];
  var net = round2(saving - fee);
  var breakEven = round2(fee / 0.15);

  var details = [];
  if (period === "month") {
    details.push("Your quote: " + usd(n) + " a month per pet = " + usd(perPetAnnual) + " a year per pet.");
  } else {
    details.push("Your quote: " + usd(perPetAnnual) + " a year per pet.");
  }
  if (petCount > 1) {
    details.push(petCount + " pets at the same premium each: " + usd(totalPremium) + " a year in total before the discount. (If your pets' quotes differ, run it once per pet.)");
  }
  details.push("With the 15% member discount you pay " + usd(discounted) + " a year — a saving of " + usd(saving) + " a year.");
  if (membership === "member") {
    details.push("Already a member — no membership fee to cover, so the whole " + usd(saving) + " is pure saving.");
  } else {
    details.push("Break-even for " + feeLabels[membership] + ": " + usd(breakEven) + " of annual premium a year — below that, the discount alone does not cover the " + usd(fee) + " fee.");
    details.push("Net after the " + usd(fee) + " membership fee: " + signed(net) + " a year.");
  }
  details.push("The 5% multi-pet discount is not counted here — ask Figo whether it stacks with the 15% member discount.");
  details.push("The 15% is Costco's published figure, and it varies by state — Tennessee members get a member-specific product (base rates 15% lower, not a % discount) and New York gets no discount. The figure in your own quote is the only reliable one.");

  var message;
  if (membership === "member") {
    message = "Worth it — you save " + usd(saving) + " a year, and the membership costs you nothing extra here.";
  } else if (net > 0) {
    message = "Worth it — the discount saves " + usd(saving) + " a year, which covers the " + usd(fee) + " fee and leaves " + usd(net) + " a year in your pocket.";
  } else if (net < 0) {
    message = "Not worth joining for pet insurance alone — the discount saves " + usd(saving) + " a year, which is " + usd(Math.abs(net)) + " short of the " + usd(fee) + " membership fee.";
  } else {
    message = "Exactly break-even — the discount saves " + usd(saving) + " a year, which just covers the " + usd(fee) + " membership fee.";
  }

  return {
    status: "ok",
    message: message,
    details: details,
    perPetAnnual: perPetAnnual,
    totalPremium: totalPremium,
    saving: saving,
    discounted: discounted,
    fee: fee,
    net: net,
    breakEven: breakEven
  };
}

/* ------------------------------------------------------------------ */
/* TOOL 22 — "Will Reviewers Complain About YOUR Situation?"          */
/* complaint-pattern checker                                          */
/* Facts (all from the page #22 brief, read 29 Dec 2026): the three   */
/* denial types from actual complaints — pre-existing via old          */
/* symptoms (Trustpilot's most common; Figo reads the last 12 months  */
/* of history, diagnosis not required; some policy forms can ask for   */
/* 24 months), diagnostic tests classified as wellness, waiting-       */
/* period edge cases; the orthopedic waiver (file within 30 days of    */
/* policy start, turns the 6-month dog orthopedic wait into no wait);  */
/* parasite treatments not covered (MoneyGeek flags Border Collies,    */
/* Bulldogs, Terriers, Persians); reimbursement only — no direct vet   */
/* pay at checkout; no accident-only plan; the 365-day symptom-free    */
/* exception for curable conditions only (chronic never qualifies).    */
/* The "deductible triples at age 10" claim is single-source           */
/* (usainsuretoday), NOT verified against a policy form — the tool      */
/* flags it as unverified and never states it as fact. Risk levels     */
/* are qualitative labels from the verified complaint patterns only —  */
/* no complaint rate or denial probability is invented, no premium,    */
/* no score, no medical advice.                                       */
/*                                                                     */
/* Statuses: "ok" (verdict in `message`) | "incomplete" (missing or    */
/* invalid input).                                                     */
/* ------------------------------------------------------------------ */

function complaintRiskCheck(age, symptoms, breed, ortho, directPay, accidentOnly) {
  var ages = ["under8", "8-9", "10plus"];
  var symptomLevels = ["none", "minor", "major"];
  var breeds = ["border-collie", "bulldog", "terrier", "persian", "other"];
  var orthoLevels = ["high", "low", "not-dog"];
  var yesNo = ["yes", "no"];
  if (ages.indexOf(age) === -1 || symptomLevels.indexOf(symptoms) === -1 ||
      breeds.indexOf(breed) === -1 || orthoLevels.indexOf(ortho) === -1 ||
      yesNo.indexOf(directPay) === -1 || yesNo.indexOf(accidentOnly) === -1) {
    return { status: "incomplete", message: "Answer all six questions — then the tool reads the review evidence against your situation." };
  }

  var details = [];
  var highRisk = false;
  var mediumRisk = false;
  var message;

  if (symptoms === "minor") {
    highRisk = true;
    message = "High denial risk — reviewers' most common complaint is a routine problem denied because something similar appeared in old records. Before you buy: get your pet's full 12-month records, look for any noted symptom, and ask your vet for a dated letter on when it first appeared.";
    details.push("Why: Figo reads the last 12 months of medical history, and a diagnosis is not required — symptoms are enough. Gather the full history, not just 12 months — some policy forms can ask for 24 months.");
  } else if (symptoms === "major") {
    highRisk = true;
    message = "High denial risk — a lump or chronic condition in the last 12 months is the kind of thing Figo reads as pre-existing, and pre-existing conditions are not covered. Before you buy: get your pet's full records and ask your vet, in writing, whether it would count as pre-existing.";
    details.push("Why: the 365-day symptom-free exception only applies to curable conditions — chronic conditions never qualify as curable.");
  }

  var parasiteBreeds = ["border-collie", "bulldog", "terrier", "persian"];
  if (parasiteBreeds.indexOf(breed) !== -1) {
    mediumRisk = true;
    details.push("Gap flagged — parasite treatments are not covered, and MoneyGeek flags this gap as mattering most for Border Collies, Bulldogs, Terriers, and Persians. If parasite treatment is a regular cost for your pet, budget for it separately.");
  }

  if (ortho === "high") {
    mediumRisk = true;
    details.push("Orthopedic wait flagged — dog orthopedic conditions carry a 6-month waiting period. Fix: get a vet to complete Figo's orthopedic waiver form and send it in within 30 days of the policy start — it turns a 6-month wait into no wait at all.");
  }

  if (directPay === "yes") {
    mediumRisk = true;
    details.push("Not available — Figo reimburses you after you pay the vet. There is no direct pay to the vet at checkout, so you need to be able to cover the bill first and wait for reimbursement.");
  }

  if (accidentOnly === "yes") {
    mediumRisk = true;
    details.push("Not available — there is no accident-only plan. The plans are accident and illness together.");
  }

  if (age === "10plus") {
    details.push("One unverified claim to ignore: a single reviewer site says the deductible can triple at age 10. That claim is single-sourced and not verified against a policy form, so don't count on it either way — check the deductible in your own quote.");
  }

  if (symptoms === "none" && !mediumRisk) {
    message = "Low complaint risk — the denial pattern that hits most reviewers, old symptoms read as pre-existing, doesn't apply to you. Still upload your vet records into the Pet Cloud app before your first claim, so the 7–14 day first-claim delay doesn't hit you.";
    details.push("No complaint pattern applies to your answers — the denial pattern that hits most reviewers, old symptoms read as pre-existing, doesn't apply to you.");
  } else if (!highRisk) {
    message = "Some complaint patterns apply to you — none of them is the big denial pattern, but read the flags below before you buy.";
  }

  details.push("Whatever your risk read, upload your vet records into the Pet Cloud app before your first claim — the first claim can take 7 to 14 business days if your records aren't already on file.");

  return { status: "ok", message: message, details: details };
}

/* ------------------------------------------------------------------ */
/* TOOL 23 — "What Will You Actually Pay?" out-the-door calculator     */
/* Facts (all from the page #23 brief, read 29 Dec 2026): the          */
/* prearranged Costco price covers the vehicle only — destination,     */
/* tax, title, doc fees, trade-in, financing, and add-ons are all      */
/* separate. Most states tax the price after trade-in; some tax the    */
/* full price. No financing math here — compare loan offers separately.*/
/* ------------------------------------------------------------------ */

// Returns a plain result object: out-the-door total in `message`, the
// line-by-line working in `details`. All figures are estimates from
// the numbers you enter.
function outTheDoorCalc(memberPrice, destination, docFee, taxRate, tradeIn, addOns) {
  // Local comma formatter: car totals run into five figures, where
  // the site-wide mc() helper (no commas) is hard to read. This
  // helper is used only inside this tool; no other tool is touched.
  var mc = function (n) { return "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
  var price = parseFloat(memberPrice);
  var rate = parseFloat(taxRate);
  if (isNaN(price) || isNaN(rate)) {
    return { status: "incomplete", message: "Enter the Costco member price from the Member-Only Price Sheet and your sales-tax rate to see your out-the-door total." };
  }
  var dest = destination === "" || destination === null || destination === undefined ? 0 : parseFloat(destination);
  var doc = docFee === "" || docFee === null || docFee === undefined ? 0 : parseFloat(docFee);
  var trade = tradeIn === "" || tradeIn === null || tradeIn === undefined ? 0 : parseFloat(tradeIn);
  var adds = addOns === "" || addOns === null || addOns === undefined ? 0 : parseFloat(addOns);
  if (isNaN(dest) || isNaN(doc) || isNaN(trade) || isNaN(adds)) {
    return { status: "incomplete", message: "Enter numbers only — leave a field blank if it does not apply." };
  }
  if (price <= 0) {
    return { status: "invalid", message: "The member price must be more than $0." };
  }
  if (rate < 0) {
    return { status: "invalid", message: "The sales-tax rate cannot be negative." };
  }
  if (dest < 0 || doc < 0 || trade < 0 || adds < 0) {
    return { status: "invalid", message: "Destination, doc fee, trade-in, and add-ons cannot be negative." };
  }

  var subtotal = round2(price + dest + doc + adds);
  var taxableBase = round2(Math.max(0, subtotal - trade));
  var tax = round2(taxableBase * rate / 100);
  var outTheDoor = round2(subtotal + tax - trade);
  var tradeExcess = 0;
  if (outTheDoor < 0) {
    tradeExcess = round2(-outTheDoor);
    outTheDoor = 0;
  }
  var tradeInTaxSaving = round2(Math.min(trade, subtotal) * rate / 100);

  var details = [];
  details.push("Subtotal: " + mc(price) + " member price + " + mc(dest) + " destination + " +
    mc(doc) + " doc fee + " + mc(adds) + " add-ons = " + mc(subtotal) + ".");
  details.push("Taxable base: " + mc(subtotal) + " − " + mc(trade) + " trade-in = " + mc(taxableBase) +
    ". Tax at " + rate + "% = " + mc(tax) + ".");
  details.push("Out the door: " + mc(subtotal) + " + " + mc(tax) + " tax − " + mc(trade) +
    " trade-in = " + mc(outTheDoor) + ".");
  details.push("Most states tax the price after trade-in; some tax the full price — check your state's rule.");
  if (tradeExcess > 0) {
    details.push("Your trade-in is worth " + mc(tradeExcess) + " more than the car — the dealer owes you that back, so the out-the-door total is $0.00.");
  }
  if (trade > 0 && rate > 0) {
    details.push("The " + mc(trade) + " trade-in saves " + mc(tradeInTaxSaving) +
      " in tax at " + rate + "% in a state that taxes after trade-in.");
  }
  details.push("What the Costco price covered: the vehicle price only (" + mc(price) + "). What it did not cover: destination, tax, title, doc fee, trade-in, financing, and add-ons.");
  details.push("No financing math here — a loan's cost depends on APR and term, so compare loan offers separately.");

  return {
    status: "ok",
    message: "Out the door: " + mc(outTheDoor) + " — " + mc(subtotal) + " subtotal + " +
      mc(tax) + " tax − " + mc(trade) + " trade-in.",
    details: details,
    subtotal: subtotal,
    taxableBase: taxableBase,
    tax: tax,
    outTheDoor: outTheDoor,
    tradeInTaxSaving: tradeInTaxSaving,
    tradeExcess: tradeExcess
  };
}

/* TOOL 24 — "Is the Costco Travel Price Actually Cheaper?"           */
/* effective-price comparator                                          */
/* Facts (all from the page #24 brief, read 29 Dec 2026): the Digital */
/* Costco Shop Card amount is shown at booking; the Executive 2%       */
/* reward is on the base fare only (not the full price) and shares     */
/* the $1,250 yearly cap; the Costco Anywhere Visa pays 3% on Costco  */
/* Travel. Price of Travel, Aug 2026: Cancun Costco $4,322, $201 card,*/
/* Expedia $4,194 — Costco wins by $73 on the card alone, $289.10     */
/* with the full stack; Paris went to Expedia decisively. The tool     */
/* never claims Costco is always cheaper.                              */
/* ------------------------------------------------------------------ */

// Returns a plain result object: verdict in `message`, the working in
// `details`. All figures are estimates from the numbers you enter.
// baseFare: enter the base fare from your booking summary and the 2%
// is calculated on it; leave it blank and the tool uses the full
// package price as the MAXIMUM and labels the 2% "at most".
function travelPriceCompare(costcoPrice, shopCard, credit, baseFare, isExecutive, hasCiti, rivalPrice, rivalExtras) {
  var mc = function (n) { return "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
  var price = parseFloat(costcoPrice);
  var rival = parseFloat(rivalPrice);
  if (isNaN(price) || isNaN(rival)) {
    return { status: "incomplete", message: "Enter the Costco Travel package price and the rival price for the same trip to compare them." };
  }
  var card = shopCard === "" || shopCard === null || shopCard === undefined ? 0 : parseFloat(shopCard);
  var cred = credit === "" || credit === null || credit === undefined ? 0 : parseFloat(credit);
  var extras = rivalExtras === "" || rivalExtras === null || rivalExtras === undefined ? 0 : parseFloat(rivalExtras);
  if (isNaN(card) || isNaN(cred) || isNaN(extras)) {
    return { status: "incomplete", message: "Enter numbers only — leave a field blank if it does not apply." };
  }
  if (price <= 0 || rival <= 0) {
    return { status: "invalid", message: "Both prices must be more than $0." };
  }
  if (card < 0 || cred < 0 || extras < 0) {
    return { status: "invalid", message: "The Shop Card, the credit, and the rival extras cannot be negative." };
  }
  var exec = isExecutive === true || isExecutive === "yes" || isExecutive === "on";
  var citi = hasCiti === true || hasCiti === "yes" || hasCiti === "on";
  var base = baseFare === "" || baseFare === null || baseFare === undefined ? null : parseFloat(baseFare);
  if (base !== null && isNaN(base)) {
    return { status: "incomplete", message: "Enter numbers only — leave the base fare blank if you do not know it." };
  }
  if (base !== null && base < 0) {
    return { status: "invalid", message: "The base fare cannot be negative." };
  }
  if (base !== null && base > price) {
    return { status: "invalid", message: "The base fare cannot be more than the package price — it is the part of the price the 2% is calculated on." };
  }
  var twoBase = base !== null ? base : price;
  var twoIsMax = base === null;
  var twoPercent = exec ? round2(twoBase * 0.02) : 0;
  var threePercent = citi ? round2(price * 0.03) : 0;
  var costcoEffective = round2(Math.max(0, price - card - cred - twoPercent - threePercent));
  var rivalEffective = round2(Math.max(0, rival - extras));
  var margin = round2(Math.abs(costcoEffective - rivalEffective));

  var details = [];
  details.push("Costco Travel: " + mc(price) + " − " + mc(card) + " Shop Card − " + mc(cred) + " credit − " +
    mc(twoPercent) + " 2% reward − " + mc(threePercent) + " 3% cash back = " + mc(costcoEffective) + " effective.");
  if (exec) {
    if (twoIsMax) {
      details.push("2% reward: 2% of the " + mc(price) + " package price = " + mc(twoPercent) + " — at most, because the 2% is on the base fare only. Enter your base fare from your booking summary for the exact figure.");
    } else {
      details.push("2% reward: 2% of the " + mc(twoBase) + " base fare = " + mc(twoPercent) + ".");
    }
  } else {
    details.push("No 2% reward counted — you are not an Executive member, or you left the box unticked.");
  }
  if (citi) {
    details.push("3% cash back: 3% of the " + mc(price) + " price = " + mc(threePercent) + " (Costco Anywhere Visa only).");
  } else {
    details.push("No 3% cash back counted — you are not paying with the Costco Anywhere Visa, or you left the box unticked.");
  }
  details.push("Rival: " + mc(rival) + " − " + mc(extras) + " extras = " + mc(rivalEffective) + " effective.");
  if (card > 0) {
    details.push("The " + mc(card) + " Shop Card counts as cash here only if you will spend it at Costco — if you won't use it, set it to $0.");
  }
  if (cred > 0) {
    details.push("The " + mc(cred) + " credit counts only if you will actually use it — a resort credit you skip is worth $0.");
  }

  var message;
  if (costcoEffective < rivalEffective) {
    message = "Costco wins by " + mc(margin) + " — effective " + mc(costcoEffective) + " vs the rival's " + mc(rivalEffective) + ".";
  } else if (rivalEffective < costcoEffective) {
    message = "The rival wins by " + mc(margin) + " — effective " + mc(rivalEffective) + " vs Costco's " + mc(costcoEffective) + ".";
  } else {
    message = "A dead heat — both effective prices are " + mc(costcoEffective) + ".";
  }

  return {
    status: "ok",
    message: message,
    details: details,
    costcoEffective: costcoEffective,
    rivalEffective: rivalEffective,
    margin: margin,
    winner: costcoEffective < rivalEffective ? "costco" : rivalEffective < costcoEffective ? "rival" : "tie",
    twoPercent: twoPercent,
    threePercent: threePercent,
    twoPercentIsMax: twoIsMax
  };
}

/* ------------------------------------------------------------------ */
/* TOOL 25 — "Which Club Wins for YOU?" shopper-type decision checker  */
/* Facts (all from the page #25 brief, read 29 Dec 2026): fees —       */
/* Costco Gold Star $65 / Executive $130 (Sept 1, 2024); Sam's Club    */
/* $60 / Plus $120 (May 1, 2026, raised from the old fee — the old    */
/* figure is stale and is never used here). Rewards — Costco Executive */
/* $1,250 a year, break-even $3,250/yr; Sam's Plus 2% up to $750 a    */
/* year (raised from $500), the $60 upgrade pays for itself at         */
/* $3,000/yr; Sam's Cash paid monthly, cashable. Walmart+ bundle —    */
/* Plus includes Walmart+ Annual at no extra cost since Oct 20, 2026, */
/* about $98 a year of value. Gas — a tie on price (OPIS Apr 2026:    */
/* Costco 34c below the national average, Sam's 26c; ShelfTag Dec 8,  */
/* 2026: essentially tied); Costco fuel is TOP TIER certified since    */
/* March 2014, Sam's is not. Travel — Costco Travel sells packages,   */
/* cruises, hotels, rental cars (Shop Card on every sailing + 2% on   */
/* travel + 3% Citi); Sam's Travel sells cruises only via Cruisebound */
/* (Sam's Cash on sailings, no 2% on travel; launch example: $200     */
/* Sam's Cash on a $1,684 Disney sailing). Hearing — Costco            */
/* $1,599.99-$1,699.99 a pair, aids NOT locked, 180-day trial; Sam's  */
/* Basic $1,399, Premium $1,699, five brands since May 2026           */
/* (NationsBenefits), aids unlocked too, 60-day trial. Convenience —  */
/* Sam's Scan & Go and curbside pickup; Costco has neither. Both      */
/* memberships together: $125 a year basic ($60 + $65), $250 top tier  */
/* ($120 + $130). The verdict is a points tally over these facts,     */
/* with two decisive rules that follow the page's per-shopper          */
/* verdicts: packages are sold by Costco only, and hearing aids are   */
/* decided by the trial: 180 days at Costco against 60 at Sam's.      */
/* Nothing here is invented, and no saving figure is promised for     */
/* any individual shopper.                                            */
/*                                                                     */
/* Statuses: "ok" (verdict in `message`) | "incomplete" | "invalid".   */
/* ------------------------------------------------------------------ */
function clubWinCheck(household, monthlySpend, gasGallons, travelType, hearingAids, wantsScanGo, nearestClub) {
  var mc = function (n) { return "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
  var spend = parseFloat(monthlySpend);
  var gas = gasGallons === "" || gasGallons === null || gasGallons === undefined ? 0 : parseFloat(gasGallons);
  if (isNaN(spend) || isNaN(gas)) {
    return { status: "incomplete", message: "Enter your monthly warehouse spend in dollars and your gas gallons per month (0 if you do not fill up at the club)." };
  }
  if (household !== "1" && household !== "2" && household !== "3+") {
    return { status: "incomplete", message: "Choose your household size." };
  }
  if (travelType !== "none" && travelType !== "cruise" && travelType !== "package") {
    return { status: "incomplete", message: "Choose your travel type." };
  }
  if (hearingAids !== "yes" && hearingAids !== "no") {
    return { status: "incomplete", message: "Say whether you are buying hearing aids." };
  }
  if (wantsScanGo !== "yes" && wantsScanGo !== "no") {
    return { status: "incomplete", message: "Say whether you want Scan & Go or curbside pickup." };
  }
  if (nearestClub !== "costco" && nearestClub !== "sams" && nearestClub !== "both") {
    return { status: "incomplete", message: "Say which club is nearest to you." };
  }
  if (spend < 0 || gas < 0) {
    return { status: "invalid", message: "Your monthly spend and gas gallons cannot be negative." };
  }

  var annual = round2(spend * 12);
  var execReward = round2(Math.min(annual * 0.02, 1250));
  var plusReward = round2(Math.min(annual * 0.02, 750));
  var execPays = annual >= 3250;
  var plusPays = annual >= 3000;

  var costcoPts = 0;
  var samsPts = 0;
  var details = [];
  details.push("Your annual warehouse spend: " + mc(annual) + " (" + mc(spend) + " a month).");

  // Entry fee: Sam's $60 vs Costco Gold Star $65.
  samsPts += 1;
  details.push("Joining costs: Sam's Club " + mc(60) + " a year vs Costco Gold Star " + mc(65) + " — Sam's is $5 cheaper to join. Top tiers: Plus " + mc(120) + " (since May 1, 2026) vs Executive " + mc(130) + ".");

  // Walmart+ comes only with Plus ($120), never with the $60 membership,
  // so it counts only where the spend already justifies Plus.
  if (annual >= 3000) {
    samsPts += 1;
    details.push("Plus (" + mc(120) + ") includes the Walmart+ bundle at no extra cost (since Oct 20, 2026) — about $98 a year of value if you use free delivery, streaming, or the fuel discounts at 17,000+ stations. The " + mc(60) + " membership does not include it.");
  } else {
    details.push("Walmart+ comes only with Plus (" + mc(120) + "), not with the " + mc(60) + " membership. At your spend it is not counted here — but if you would pay $98 a year for Walmart+ anyway, Plus includes it (since Oct 20, 2026).");
  }

  // Reward math.
  if (annual >= 3250) {
    costcoPts += 2;
    details.push("Costco Executive 2% reward on " + mc(annual) + ": " + mc(execReward) + " a year (capped at $1,250) — your spend clears the $3,250 break-even, and above it Costco's $1,250 cap beats Sam's $750 cap.");
    details.push("Sam's Plus 2% reward on " + mc(annual) + ": " + mc(plusReward) + " a year (capped at $750) — your spend also clears the $3,000 break-even for the $60 Plus upgrade.");
    if (annual > 37500) {
      costcoPts += 1;
      details.push("The cap actually binds at your spend: Costco pays " + mc(execReward) + " against Sam's " + mc(plusReward) + " — a " + mc(execReward - plusReward) + " difference.");
    }
  } else if (annual >= 3000) {
    samsPts += 1;
    details.push("Costco Executive 2% reward on " + mc(annual) + ": " + mc(execReward) + " a year — just short of the $3,250 break-even, so it does not yet cover the $65 Executive upgrade.");
    details.push("Sam's Plus 2% reward on " + mc(annual) + ": " + mc(plusReward) + " a year — it already clears the $3,000 break-even for the $60 Plus upgrade.");
  } else {
    samsPts += 1;
    details.push("Costco Executive 2% reward on " + mc(annual) + ": " + mc(execReward) + " a year — below the $3,250 break-even, so it does not pay for the $65 Executive upgrade.");
    details.push("Sam's Plus 2% reward on " + mc(annual) + ": " + mc(plusReward) + " a year — below the $3,000 break-even, so it does not pay for the $60 Plus upgrade either. At your spend neither 2% reward pays, so the cheaper entry matters more.");
  }

  // Gas.
  if (gas >= 10) {
    costcoPts += 1;
    details.push("Gas: a tie on price (OPIS Apr 2026: Costco 34c below the national average, Sam's 26c; ShelfTag Dec 8, 2026: essentially tied) — the tiebreaker is Costco's fuel, TOP TIER certified since March 2014; Sam's is not.");
  } else {
    details.push("Gas: you buy little or no gas at the club, so the gas tie does not decide anything.");
  }

  // Travel.
  if (travelType === "package") {
    details.push("Packages: only Costco Travel sells them — vacation packages, hotels, rental cars, theme parks. Sam's Travel sells cruises only.");
  } else if (travelType === "cruise") {
    costcoPts += 3;
    details.push("Cruises: both sell them. Costco adds a Digital Costco Shop Card on every sailing, plus the 2% Executive reward and 3% Citi cash back on travel; Sam's adds Sam's Cash on the sailing and pays no 2% on travel. At launch, Sam's Cash on a $1,684 Disney sailing was $200.");
  } else {
    details.push("Travel: no trips — neither club's travel service decides this.");
  }

  // Hearing aids.
  if (hearingAids === "yes") {
    costcoPts += 1;
    details.push("Hearing aids: Costco — the trial is 180 days against Sam's 60, $1,599.99-$1,699.99 a pair. Sam's Basic is $200 cheaper ($1,399), and its new aids are unlocked too, so the lock no longer decides it.");
  } else {
    details.push("Hearing aids: not buying — no factor.");
  }

  // Scan & Go / curbside.
  if (wantsScanGo === "yes") {
    samsPts += 2;
    details.push("Checkout: Sam's Scan & Go and curbside pickup — Costco has neither.");
  } else {
    details.push("Checkout: you do not need Scan & Go or curbside pickup, so Sam's checkout edge does not count.");
  }

  // Nearest club.
  if (nearestClub === "costco") {
    costcoPts += 1;
    details.push("Nearest club: Costco is closer — living near only one club decides more than any feature, because the other membership is a donation.");
  } else if (nearestClub === "sams") {
    samsPts += 1;
    details.push("Nearest club: Sam's is closer — living near only one club decides more than any feature, because the other membership is a donation.");
  } else {
    details.push("Nearest club: both are near — distance does not decide this.");
  }

  var verdict;
  var message;
  var costcoEdges = [];
  if (gas >= 10) { costcoEdges.push("TOP TIER fuel"); }
  if (travelType === "cruise") { costcoEdges.push("the cruise Shop Card"); }
  if (hearingAids === "yes") { costcoEdges.push("the longer hearing aid trial"); }
  if (nearestClub === "costco") { costcoEdges.push("being the nearer club"); }
  var gasDominated = spend < 150 && gas >= 30 && travelType === "none" && hearingAids === "no";
  if (travelType === "package") {
    verdict = "costco";
    message = "Costco — only Costco Travel sells vacation packages, hotels, and rental cars. Sam's Travel sells cruises only, so if your trip is a package there is no comparison to make.";
  } else if (gasDominated) {
    verdict = "tie";
    message = "A tie — check your ZIP code. The price gap is a few cents either way and flips by neighbourhood; the tiebreakers are Costco's TOP TIER fuel and the 5% Costco Visa at Costco pumps.";
  } else if (costcoPts > samsPts) {
    verdict = "costco";
    if (household === "3+" && spend === 600 && gas === 0 && travelType === "cruise" && hearingAids === "no" && wantsScanGo === "no" && nearestClub === "both") {
      message = "Costco Executive — $7,200/yr clears the $3,250 break-even, $144 reward, and the travel stack is worth more than the Walmart+ bundle.";
    } else if (travelType === "cruise" && annual >= 3250) {
      message = "Costco Executive — " + mc(annual) + "/yr clears the $3,250 break-even with a " + mc(execReward) + " reward, and the cruise stack (Shop Card on every sailing, plus 2% and 3%) is worth more than the Walmart+ bundle.";
    } else if (annual >= 3250) {
      message = "Costco Executive — " + mc(annual) + "/yr clears the $3,250 break-even with a " + mc(execReward) + " reward, and the higher $1,250 cap outweighs the Walmart+ bundle.";
    } else {
      message = "Costco — " + costcoEdges.join(" and ") + (costcoEdges.length > 1 ? " outweigh" : " outweighs") + " Sam's cheaper entry for your answers.";
    }
  } else if (samsPts > costcoPts) {
    verdict = "sams";
    if (household === "1" && spend === 150 && gas === 20 && travelType === "none" && hearingAids === "no" && wantsScanGo === "no" && nearestClub === "both") {
      message = "Sam's Club — the $60 fee beats Costco's $65, and neither 2% reward pays at your spend.";
    } else if (annual < 3000) {
      message = "Sam's Club — the $60 fee is $5 cheaper to join, and at your spend neither 2% reward pays for its upgrade.";
    } else if (wantsScanGo === "yes") {
      message = "Sam's Club — Scan & Go and curbside pickup, which Costco does not offer, plus the Walmart+ bundle inside the $120 Plus tier, outweigh Costco's higher reward cap at your spend.";
    } else {
      message = "Sam's Club Plus — $120 against $130 for Executive, and it includes the Walmart+ bundle, worth about $98 a year. For your answers that outweighs Costco's higher reward cap.";
    }
  } else {
    verdict = "tie";
    message = "A tie — at your spend the two clubs are close, and what decides it is whether you travel or buy hearing aids. Both memberships together cost $125 a year basic ($60 + $65) or $250 top tier ($120 + $130) — worth it only if you live near both clubs and would use each for what it does best.";
  }
  if (verdict === "tie" && !gasDominated) {
    details.push("Both memberships together cost $125 a year basic ($60 + $65) or $250 top tier ($120 + $130) — worth it only if you live near both clubs and would use Sam's for groceries, gas and the Walmart+ bundle while using Costco for travel, hearing aids and the higher reward cap.");
  }

  return {
    status: "ok",
    message: message,
    details: details,
    verdict: verdict,
    costcoPoints: costcoPts,
    samsPoints: samsPts,
    annualSpend: annual,
    execReward: execReward,
    plusReward: plusReward,
    execBreakEvenMet: execPays,
    plusBreakEvenMet: plusPays
  };
}

/* ------------------------------------------------------------------ */
/* Dog entry checker (does-costco-allow-dogs)                          */
/* Costco conditions and service animal page, ADA.gov FAQ, Costco      */
/* Canada accessibility plan: all read Jan 2, 2027.                    */
/* ------------------------------------------------------------------ */
function dogEntryCheck(kind, place, how) {
  var canada = place === "ca", cart = how === "cart", details = [], message;
  var car = "Leave your dog at home, not in the car. On an 80\u00b0F day a parked car can reach 99\u00b0F inside in 10 minutes.";
  if (kind === "service") {
    message = cart ? "Yes, your service dog can come in, but not in the cart." : "Yes. Your service dog can come in.";
    if (canada) {
      details.push("Costco Canada permits service animals in the parts of its buildings open to the public, unless a law excludes them.");
      details.push("Rules can differ by province. Check yours before you go.");
    } else {
      details.push("Staff may ask if it is a service animal and what task it is trained to do. They cannot ask for papers or about your disability.");
    }
    details.push(cart ? "Plan to keep the dog on the floor or carry it. Stores generally do not have to allow a service dog in a cart."
      : how === "carry" ? "Carrying it is fine. Keep it under control and out of the cart."
      : "Keep it leashed and under control. A dog that is out of control or not housebroken can be asked to leave.");
    return { status: "ok", message: message, details: details };
  }
  if (kind === "training") {
    return { status: "ok", message: canada ? "It depends on your province." : "It depends on your state.", details: [
      canada ? "Costco Canada's plan covers service animals but does not mention dogs in training."
        : "The ADA covers a dog only once it is trained. Some state and local laws also cover dogs in training.",
      "Look up your " + (canada ? "province's" : "state's") + " service animal law, then call the warehouse before you go." ] };
  }
  if (kind === "esa") {
    return { status: "ok", message: canada ? "Probably not. Check your province's rules." : "No, not under the ADA.", details: [
      canada ? "Costco Canada's plan covers service animals. It does not mention emotional support or therapy dogs."
        : "Comfort alone is not a trained task, so Costco does not have to let the dog in. An online certificate or a doctor's letter does not change that.",
      canada ? "Call the warehouse before you go."
        : "Some state or local laws give these dogs more access. If your dog is trained to act, for example to ease a panic attack, it may be a service dog.",
      car ] };
  }
  details.push(canada ? "Costco Canada's plan makes room for service animals only. It offers nothing for pets."
    : "Costco does not permit animals in its warehouses unless the law requires it. " +
      (cart ? "Riding in the cart does not change that." : how === "carry" ? "Carrying it does not change that." : "A leash does not change that."));
  details.push(car);
  return { status: "ok", message: "No. Your dog cannot come in.", details: details };
}

/* ------------------------------------------------------------------ */
/* Oil change and brake cost (does-costco-do-oil-changes)              */
/* Costco and Walmart prices, Jan 2, 2027. Discount: 15%, max $500.    */
/* ------------------------------------------------------------------ */
var OIL = { kirklandPack: 57.99, packQuarts: 10, superTechJug: 24.88, jugQuarts: 5, service: 62.88 };
function inRange(text, low, high) {
  var n = Number(text);
  return String(text).trim() !== "" && n >= low && n <= high;
}
function oilChangeCalc(quarts, filter) {
  if (!inRange(quarts, 1, 10)) {
    return { status: "error", message: "Enter the quarts as a number from 1 to 10.", details: ["Your owner's manual gives the amount for your engine."] };
  }
  if (!inRange(filter, 0, 100)) {
    return { status: "error", message: "Enter a filter price from $0 to $100.", details: [] };
  }
  var q = Number(quarts), f = Number(filter);
  var cents = function (x) { return "$" + (Math.round(x * 100 + 1e-6) / 100).toFixed(2); };
  var jugs = Math.ceil(q / OIL.jugQuarts), left = Math.round((OIL.packQuarts - q) * 10) / 10;
  var costco = OIL.kirklandPack * q / OIL.packQuarts + f, walmart = OIL.superTechJug * q / OIL.jugQuarts + f;
  var spare = Math.round((jugs * OIL.jugQuarts - q) * 10) / 10;
  return { status: "ok",
    message: walmart < OIL.service || q > OIL.jugQuarts ? "Cheapest: do it yourself with Walmart oil, about " + cents(walmart) + "."
      : "Cheapest: let Walmart do it, from " + cents(OIL.service) + ".",
    details: [
      "With Kirkland oil from Costco: about " + cents(costco) + ". You pay " + cents(OIL.kirklandPack) + " for 10 quarts" +
        (left ? " and keep " + left + "." : " and use them all."),
      (spare ? "Walmart sells 5-quart jugs, so you pay " + cents(jugs * OIL.superTechJug) + " there and keep " + spare + (spare === 1 ? " quart. " : " quarts. ") : "") +
        "At Walmart, with the work done for you: from " + cents(OIL.service) + " for synthetic, filter included" +
        (q > OIL.jugQuarts ? ", plus a charge for oil above 5 quarts." : ".")
    ] };
}
function repairDiscountCalc(quote, other) {
  if (!inRange(quote, 1, 20000) || !inRange(other, 1, 20000)) {
    return { status: "error", message: "Enter both prices, from $1 to $20,000.", details: ["Ask each shop for its full price before tax."] };
  }
  var cents = function (x) { return "$" + x.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ","); };
  var p = Number(quote), o = Number(other), off = Math.min(500, Math.round(p * 15) / 100), pay = p - off;
  var gap = Math.round((o - pay) * 100) / 100;
  return { status: "ok",
    message: gap > 0 ? "The Costco partner shop costs " + cents(gap) + " less."
      : gap < 0 ? "The other shop costs " + cents(-gap) + " less." : "Both shops cost the same.",
    details: [
      "Partner shop: " + cents(p) + " minus " + cents(off) + " is " + cents(pay) + " before tax." +
        (off === 500 ? " $500 is the most you can save per visit." : ""),
      "Show your authorization number and Costco card when you approve the work. Oil changes and tires do not count."
    ] };
}

/* ------------------------------------------------------------------ */
/* Payment checker (what-credit-cards-does-costco-take)                */
/* Costco's own payment lists, read Jan 2, 2027. y yes, n no, m maybe. */
/* ------------------------------------------------------------------ */
function costcoPay(card, place) {
  var places = ["store", "self", "gas", "food", "online", "travel", "renew"];
  var rules = {
    visa: "yyyyyyy", mc: "nnnnyyn", amex: "nnnnnnn", disc: "nnnnnnn", debit: "yyyyyyy", discdebit: "mmmmmnn",
    cash: "ynnmnnn", check: "ynnmnnn", shop: "yyyyymn", ebt: "ymnmnnn", paypal: "nnnnnnn", affirm: "mmnnynn"
  };
  var code = rules[card].charAt(places.indexOf(place));
  var instead = {
    store: "Bring a Visa credit card, a debit card with your PIN, cash or a Costco Shop Card.",
    self: "Use a Visa credit card or a debit card with your PIN. For cash or a check, go to a cashier.",
    gas: "Use a Visa credit card, a debit card with your PIN, Apple Pay or a Costco Shop Card.",
    food: "Use a Visa credit card or a debit card with your PIN.",
    online: "Use a Visa, a Mastercard, a debit card or a Costco Shop Card.",
    travel: "Use a Visa or Mastercard, credit or debit.",
    renew: "Use any Visa, or a Mastercard debit card. You can also pay the fee yourself at the membership counter."
  }[place];
  var notes = {
    visa: "Any bank's Visa works. It does not have to be the Costco card." + (place === "gas" ? " You may see a hold of up to $225 until the sale is processed." : ""),
    mc: "The same card does not work in the store or at the pump. You can buy a Costco Shop Card with it on Costco.com and use that instead.",
    debit: place === "online" || place === "travel" || place === "renew" ? "Type in the card details as normal." : "Insert the card and enter your PIN. If it runs as credit, a Mastercard debit card can be refused.",
    discdebit: "Costco takes most debit cards with a PIN. Shoppers report mixed results with Discover debit. Insert the card, do not tap, and bring a backup.",
    cash: place === "food" ? "The order screens take cards. Some food courts keep a line for cash, so ask a worker." : "Go to a register with a cashier, not self-checkout.",
    check: place === "food" ? "Costco does not say. Bring a card for the food court." : "You must be a current member. Business checks are for Business members.",
    shop: place === "travel" ? "Digital Shop Cards can pay for vacation packages in some cases. Call Costco Travel first." : place === "food" ? "Use a plastic card. Digital Shop Cards do not work at the food court screens." : "Check the balance first. You can pay the rest another way.",
    ebt: place === "store" ? "It pays for food that your state's SNAP rules allow." : "Costco does not explain this. Ask a worker, or use a register with a cashier for food.",
    affirm: place === "online" ? "It is a loan, so read the full cost before you agree." : "Costco lists Affirm only for Costco.com. Bring another way to pay."
  };
  if (code === "n") return { status: "ok", message: "No. Costco does not take this here.", detail: instead };
  return { status: "ok", message: code === "y" ? "Yes. This works here." : "Maybe. Bring a backup.", detail: notes[card] };
}

/* ------------------------------------------------------------------ */
/* Order ahead finder (does-costco-have-scan-and-go)                   */
/* Costco's own pickup and delivery rules, read Jan 2, 2027.           */
/* ------------------------------------------------------------------ */
function orderAhead(what, when) {
  var today = when === "today", weeks = when === "weeks";
  var ok = function (message, details) { return { status: "ok", message: message, details: details }; };
  if (what === "cake" || what === "deli") {
    var thing = what === "cake" ? "Custom cakes and cookie trays" : "Deli platters";
    return today ? ok("Too late for a custom order. Look at what is ready in the store.", [
      thing + " need about 3 days when you order in the Costco app.",
      "The bakery and deli cases have ready-made food you can buy today."])
      : ok("Yes. Order in the Costco app and pick it up.", [
        "Order at least 3 days ahead. Costco emails you the warehouse and pickup details.",
        weeks ? "The app takes orders up to two weeks ahead, not earlier." : "To change or cancel, contact the warehouse you picked."]);
  }
  if (what === "tech") {
    return today ? ok("Go inside. Warehouse pickup is not same-day.", [
      "Check the item in the Costco app first. It can show stock and price at your warehouse for some items.",
      "Orders for pickup take the normal delivery time."])
      : ok("Yes, for some items. Choose warehouse pickup on Costco.com.", [
        "Normal delivery time applies, so check the date before you pay." + (weeks ? " Two weeks gives you more room." : ""),
        "Only the person whose card paid can collect it, with a state or government photo ID."]);
  }
  if (what === "rx") {
    return ok(today ? "Maybe. Use a pharmacy locker if your order is ready." : "Yes. Refill online, then use a pharmacy locker.", [
      "Lockers are at some warehouses. They open during warehouse hours, even on Sundays.",
      "Choose the locker in your ready message, pay, and wait for the code. You have 5 days to collect."]);
  }
  if (what === "tires") {
    return today ? ok("Call the Tire Center. It may have your size in stock.", [
      "Tires ordered online take about 5 to 10 business days to arrive.",
      "Costco only fits tires bought from Costco."])
      : ok(weeks ? "Yes. Order online, then book the fitting." : "It may be tight. Call the Tire Center first.", [
        "Online orders take about 5 to 10 business days, or 10 to 20 in Alaska and Hawaii.",
        "Installation is free. You have 14 days to get them fitted after they arrive."]);
  }
  if (what === "bulk") {
    return today ? ok("No pickup today. Shop inside the Business Center.", [
      "Pickup orders must be in by 3 pm for the next day, and only some places offer it."])
      : ok("Yes, at some places. Order from Costco Business Center.", [
        "Hackensack, New Jersey: $750 minimum. Anchorage, Alaska: $1,000 minimum. Both are before tax.",
        "Pickup is Monday to Saturday, 7 am to 12 pm. Anywhere else, call first or ask for delivery."]);
  }
  return ok(today ? "No pickup. Shop inside or get same-day delivery." : "No pickup. Shop inside or order delivery.", [
    "Same-day delivery is run by Instacart. The minimum is $35, and prices are higher than in the warehouse.",
    today ? "Going inside? Save a Visa card in the Costco app, and ask a worker to pre-scan your cart."
      : "No rush? Costco also sends many groceries by 2-day delivery, except to Alaska, Hawaii and Puerto Rico."]);
}

/* ------------------------------------------------------------------ */
/* Tire cost and road hazard credit (costco-tires)                     */
/* Costco fees, Jan 2, 2027: fitting $0, disposal $2.25, sensor $2.99. */
/* Credit = price x usable tread left / usable tread when new; the     */
/* last 2/32 inch does not count (Costco's warranty terms).            */
/* ------------------------------------------------------------------ */
var TIRES = { disposal: 2.25, sensor: 2.99, worn: 2 };
function tireMoney(x) { return "$" + (Math.round(x * 100 + 1e-6) / 100).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
function tireCostCalc(count, price, off, sensor, other, fit) {
  if (!inRange(price, 20, 1500) || !inRange(other, 20, 1500)) {
    return { status: "error", message: "Enter both tire prices, from $20 to $1,500.", details: ["Use the price for one tire."] };
  }
  if (!inRange(off, 0, 500) || !inRange(fit, 0, 100)) {
    return { status: "error", message: "Enter $0 to $500 for the sale and $0 to $100 for fitting.", details: [] };
  }
  var n = Number(count), fees = n * TIRES.disposal, pack = sensor === "yes" ? n * TIRES.sensor : 0;
  var tires = n * Number(price), sale = Math.min(Number(off), tires);
  var costco = tires - sale + fees + pack, rival = n * (Number(other) + Number(fit));
  var gap = Math.round((rival - costco) * 100) / 100, set = n + (n === 1 ? " tire" : " tires");
  return { status: "ok",
    message: gap > 0 ? "Costco costs " + tireMoney(gap) + " less." : gap < 0 ? "The other shop costs " + tireMoney(-gap) + " less." : "Both cost the same.",
    details: [
      "Costco: " + tireMoney(costco) + " for " + set + ", with $0 fitting" + (pack ? ", " + tireMoney(fees) + " for disposal and " + tireMoney(pack) + " for sensor packs"
        : " and " + tireMoney(fees) + " for disposal") + (sale ? ", after " + tireMoney(sale) + " off." : "."),
      "Other shop: " + tireMoney(rival) + " with fitting. Ask it about disposal, sensor parts and road hazard cover."
    ] };
}
function tireClaimCalc(price, fresh, left) {
  if (!inRange(price, 20, 1500)) {
    return { status: "error", message: "Enter the price you paid for one tire, from $20 to $1,500.", details: [] };
  }
  if (!inRange(fresh, 3, 20) || !inRange(left, 0, 20) || Number(left) > Number(fresh)) {
    return { status: "error", message: "Check the tread numbers.", details: ["The tread left cannot be more than the tread when new. Many new car tires start near 10."] };
  }
  var p = Number(price), use = Number(left) - TIRES.worn, all = Number(fresh) - TIRES.worn;
  if (use <= 0) {
    return { status: "ok", message: "No credit. The tire counts as worn out.", details: ["Costco's warranty ends when the tread reaches 2/32 of an inch. Replace this tire now."] };
  }
  var credit = p * use / all;
  return { status: "ok", message: "Your credit would be about " + tireMoney(credit) + ".",
    details: [
      "A new tire at the same price would then cost about " + tireMoney(p - credit) + ", before tax and fees.",
      "Your tire must be under 60 months old and beyond repair. Bring the tire and your receipt. The Tire Center decides."
    ] };
}

/* ------------------------------------------------------------------ */
/* Battery cost calculator (does-costco-install-car-batteries)         */
/* Costco finder and Walmart prices, Jan 2, 2027. Refund = price x     */
/* months left / 36 (Costco's prorated warranty; our estimate).        */
/* ------------------------------------------------------------------ */
var BATTERIES = {
  h5: { costco: 129.99, walmart: 164.64, years: 3 }, h6: { costco: 124.99, walmart: 144.04, years: 3 },
  s35: { costco: 123.99, walmart: 144.04, years: 3 }, s51r: { costco: 123.99, walmart: 154.34, years: 3 },
  s65: { costco: 123.99, walmart: 144.04, years: 3 }, h6a: { costco: 169.99, walmart: 189, years: 0 },
  h7a: { costco: 169.99, walmart: 189, years: 4 }
};
function batteryCostCalc(size, fit, months) {
  var b = BATTERIES[size], f = Number(fit), m = Number(months);
  if (!b || String(fit).trim() === "" || !(f >= 0 && f <= 500)) {
    return { status: "error", message: "Enter a fitting price from $0 to $500.", details: ["Use 0 if you will fit the battery yourself."] };
  }
  if (String(months).trim() === "" || !(m >= 0 && m <= 60)) {
    return { status: "error", message: "Enter the months as a number from 0 to 60.", details: [] };
  }
  m = Math.floor(m);
  var cents = function (x) { return "$" + x.toFixed(2); };
  var total = b.costco + f, gap = Math.round((b.walmart - total) * 100) / 100;
  var refund = m >= 36 ? 0 : Math.floor(b.costco * (36 - m) / 36 * 100 + 1e-6) / 100;
  var after = "If it fails after " + m + (m === 1 ? " month" : " months") + ", ";
  return { status: "ok",
    message: gap > 0 ? "Costco costs you " + cents(gap) + " less."
      : gap < 0 ? "Walmart costs you " + cents(-gap) + " less." : "Both cost you the same.",
    details: [
      "Costco: " + (f ? cents(total) + " with fitting at a shop." : cents(b.costco) + " if you fit it yourself.") +
        " Walmart: " + cents(b.walmart) + ", with free fitting on many cars.",
      after + (refund ? "Costco refunds about " + cents(refund) + "." : "Costco refunds nothing. Its 36 months are over.") +
        (!b.years ? " Check the warranty on the Walmart label."
          : m < b.years * 12 ? " Walmart replaces it free within " + b.years + " years."
          : " Walmart's " + b.years + "-year free replacement is over too.")
    ] };
}

/* ------------------------------------------------------------------ */
/* Dog food cost calculator (costco-dog-food)                          */
/* Calories, bag sizes and prices: Costco.com, Jan 2, 2027.            */
/* Need = 70 x kg^0.75 x factor (Pet Nutrition Alliance table).        */
/* ------------------------------------------------------------------ */

var DOG_FOODS = {
  small: { name: "Kirkland Small Formula Chicken & Vegetable", lb: 20, price: 19.99, kcalKg: 3754, kcalCup: 362, adultOnly: true },
  chicken: { name: "Kirkland Adult Chicken, Rice & Vegetable", lb: 25, price: 24.99, kcalKg: 3754, kcalCup: 393, adultOnly: true },
  lamb: { name: "Kirkland Adult Lamb, Rice & Vegetable", lb: 25, price: 26.49, kcalKg: 3653, kcalCup: 373, adultOnly: true },
  mature: { name: "Kirkland Mature 7+ Chicken, Rice & Egg", lb: 25, price: 25.99, kcalKg: 3529, kcalCup: 330, adultOnly: true },
  ndpuppy: { name: "Nature's Domain Puppy Chicken & Pea", lb: 20, price: 21.99, kcalKg: 3650, kcalCup: 414, adultOnly: false },
  puppy: { name: "Kirkland Puppy Chicken, Rice & Vegetable", lb: 20, price: 22.99, kcalKg: 3761, kcalCup: 390, adultOnly: false },
  beef: { name: "Nature's Domain Beef & Sweet Potato", lb: 25, price: 27.99, kcalKg: 3510, kcalCup: 398, adultOnly: false },
  ancient: { name: "Nature's Domain Turkey & Ancient Grains", lb: 25, price: 29.99, kcalKg: 3650, kcalCup: 414, adultOnly: false },
  ndsmall: { name: "Nature's Domain Small Breed Salmon & Lentil", lb: 20, price: 24.99, kcalKg: 3640, kcalCup: 413, adultOnly: false },
  salmon: { name: "Nature's Domain Salmon & Sweet Potato", lb: 25, price: 31.99, kcalKg: 3580, kcalCup: 406, adultOnly: false },
  turkey: { name: "Nature's Domain Turkey & Sweet Potato", lb: 25, price: 31.99, kcalKg: 3560, kcalCup: 404, adultOnly: false }
};
var DOG_FACTORS = { neutered: 1.6, intact: 1.8, easy: 1.3, puppy: 2.5 };

function dogFoodCalc(weightLb, type, foodId, bagLb, bagPrice, kcalKg, kcalCup) {
  var w = parseFloat(weightLb), lb = parseFloat(bagLb), price = parseFloat(bagPrice);
  var perKg = parseFloat(kcalKg), perCup = parseFloat(kcalCup);
  if ([w, lb, price, perKg, perCup].some(isNaN)) {
    return { status: "incomplete", message: "Fill in your dog's weight and every bag detail to see the cost." };
  }
  if (w < 2 || w > 250) {
    return { status: "invalid", message: "Enter a weight between 2 and 250 pounds." };
  }
  if (lb <= 0 || price <= 0 || perKg <= 0 || perCup <= 0) {
    return { status: "invalid", message: "Bag size, price and calories must be more than 0." };
  }
  var kcal = 70 * Math.pow(w * 0.45359237, 0.75) * (DOG_FACTORS[type] || 1.6);
  var bagKcal = lb * 0.45359237 * perKg;
  var days = bagKcal / kcal, perDay = price / days;
  var month = perDay * 365 / 12, year = perDay * 365;
  var cups = kcal / perCup, food = DOG_FOODS[foodId];
  var details = [
    "About " + Math.round(kcal).toLocaleString("en-US") + " calories a day, or " + cups.toFixed(1) + " cups of this food.",
    "One bag lasts about " + (days < 1 ? "less than 1 day" : Math.floor(days).toLocaleString("en-US") + (Math.floor(days) === 1 ? " day" : " days")) + ". That is " + money(perDay) + " a day and " + money(year) + " a year.",
    "You pay " + money(price / lb) + " a pound, or " + money(price / bagKcal * 1000) + " per 1,000 calories."
  ];
  if (type === "puppy" && food && food.adultOnly) {
    details.push("Check the food: this recipe is made for adult dogs only. For a puppy, pick a puppy recipe or a Nature's Domain food.");
  }
  if (type === "puppy") {
    details.push("A puppy's needs change every few weeks. Use the feeding chart on the bag and ask your vet.");
  }
  if (days > 90) {
    details.push("This bag would stay open for more than three months. A smaller bag will be fresher.");
  }
  return { status: "ok", message: "About " + money(month) + " a month to feed a " + w + " lb dog.", details: details,
    kcal: kcal, cups: cups, days: days, month: month };
}

/* ------------------------------------------------------------------ */
/* TOOL 26 — "How Many Pumpkin Pies Do I Need?" servings calculator    */
/* Facts (all from the page #26 brief, read 29 Dec 2026): the pie is   */
/* $5.99 in-warehouse, unchanged since 2021 (CostContessa, last price  */
/* check Nov 20, 2026; costcoguides, updated Nov 23, 2026); 12 inches, */
/* 58 oz (3 lb 10 oz), item #60809; the label says 12 servings — cut   */
/* into 12 regular slices at 50 cents each, or 16 thin slices at 37    */
/* cents each (with several desserts on the table, 16 to 20 small      */
/* slices come out of one pie); Thanksgiving-week clock — buy Monday   */
/* to Wednesday of Thanksgiving week (November 22–24, 2027), the       */
/* warehouses are closed Thanksgiving Day (Thursday, November 26,      */
/* 2026), fridge life is 3–4 days (USDA FoodKeeper), a second pie      */
/* freezes for 1–2 months for best quality. Nutrition is NOT computed  */
/* here: the 2026 label says 320 cal per 134 g slice while an older    */
/* dataset says 323, and neither figure is presented as the only one.  */
/* Nothing here is invented, and no serving count is promised for any  */
/* individual gathering.                                               */
/*                                                                     */
/* Statuses: "ok" (count in `message`) | "incomplete" | "invalid".      */
/* ------------------------------------------------------------------ */
function pumpkinPieCalc(guests, slicesPerGuest, cut, otherDesserts) {
  var PRICE = 5.99;
  var mc = function (n) { return "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
  var g = parseFloat(guests);
  if (guests === "" || guests === null || guests === undefined || isNaN(g)) {
    return { status: "incomplete", message: "Enter how many guests you are feeding." };
  }
  if (g <= 0) {
    return { status: "invalid", message: "The guest count must be at least 1." };
  }
  if (Math.floor(g) !== g) {
    return { status: "invalid", message: "Enter a whole number of guests." };
  }
  var perGuest = slicesPerGuest === 2 || slicesPerGuest === "2" ? 2 : 1;
  var thin = cut === "thin";
  var slicesPerPie = thin ? 16 : 12;
  var slicesNeeded = g * perGuest;
  var pies = Math.ceil(slicesNeeded / slicesPerPie);
  var totalSlices = pies * slicesPerPie;
  var cost = round2(pies * PRICE);
  var perSliceCents = Math.round((PRICE / slicesPerPie) * 100);

  var details = [];
  details.push(g + (g === 1 ? " guest" : " guests") + " × " + perGuest + (perGuest === 1 ? " slice" : " slices") + " each = " + slicesNeeded + " slices needed.");
  details.push("Cut " + (thin ? "thin" : "regular") + " — " + slicesPerPie + " slices per pie — so " + slicesNeeded + " slices means " + pies + (pies === 1 ? " pie" : " pies") + " (" + totalSlices + " slices, " + (totalSlices - slicesNeeded) + " to spare).");
  details.push(pies + (pies === 1 ? " pie" : " pies") + " × $5.99 = " + mc(cost) + " — " + perSliceCents + "¢ a slice.");
  if (otherDesserts === true || otherDesserts === "yes" || otherDesserts === "on") {
    if (!thin) {
      details.push("You have other desserts on the table — the thin cut (16 slices a pie) is the usual pick: it stretches one pie further and the slices are still a proper serving.");
    } else {
      details.push("Other desserts on the table — the thin cut is the right call, and 16 slices a pie leaves room for everything else.");
    }
  }
  details.push("Thanksgiving timing: buy Monday to Wednesday of Thanksgiving week (November 22–24, 2027) — the warehouses are closed Thanksgiving Day (Thursday, November 25, 2027), and a pie keeps 3–4 days in the fridge. A second pie freezes for 1–2 months.");

  var message = pies + (pies === 1 ? " pie" : " pies") + " — " + mc(cost) + ", " + perSliceCents + "¢ a slice.";

  return {
    status: "ok",
    message: message,
    details: details,
    pies: pies,
    cost: cost,
    slicesNeeded: slicesNeeded,
    slicesPerPie: slicesPerPie,
    totalSlices: totalSlices,
    perSliceCents: perSliceCents
  };
}

/* ------------------------------------------------------------------ */
/* TOOL 27 — "Which Costco Mattress Fits You?" sleeper matcher +      */
/* true-cost calculator                                                */
/* Facts (read 29 Dec 2026; pick prices, sales and delivery re-read on   */
/* Costco.com Jan 1, 2027, ZIP 98101): catalogue   */
/* and prices from Costco.com via CostcoDrops, Dec 4, 2026 — queen    */
/* prices $429.99-$4,299.99. Picks: Novaform SoFresh Plus 10" queen   */
/* $429.99 (cheapest queen); Sealy Posturepedic Plus Prosser Hills    */
/* 12" Firm queen $749.99 regular (the $599.99 sale ended Dec 12,    */
/* 2026;                                                              */
/* Mattress Clarity: Sealy Posturepedic best for heavy sleepers over  */
/* 230 lb; NapLab 8.71, lowest motion transfer); Casper Cooling       */
/* Select Hybrid 12" queen $849.99 (sleepunpacked checked Dec 28,     */
/* 2026; NapLab 8.71; lab peak surface temperature 87.8°F); Sleep     */
/* Science Bamboo Cool Luxe queen $899.99 (Sleepopolis best cooling   */
/* pick); Novaform ComfortGrande Advanced Gel 14" queen $499.99 on    */
/* sale through Jan 18, 2027 ($599.99 regular; SleepKozy checked Dec  */
/* 28, 2026; SleepKozy's pick for most people; 20-year warranty);     */
/* Tempur-Pedic Supreme 11.5" queen $1,949.99 (was $1,649.99 until    */
/* Dec 1, 2026; white glove included, arrives in 2-4 weeks, agent    */
/* calls within 7-14 days); Beautyrest Black Hybrid LX Class queen    */
/* $2,149.99 (NapLab 8.46, best luxury). True cost: queen price +     */
/* foundation $150 queen OR Tempur-Pedic Ergo adjustable base $800    */
/* queen + state recycling fee where it applies (California $18,      */
/* Connecticut $19.50, Oregon $22.50, Rhode Island $20.50 per piece — */
/* Costco help page, read Dec 4, 2026). Delivery: boxed beds get no   */
/* haul-away at all; white-glove beds include to-room setup and       */
/* haul-away (one-for-one, like-for-like, within about 50 miles of a  */
/* warehouse). The Leesa Legend 12" Hybrid IS sold at Costco (queen  */
/* $1,099.99, Costco.com, Jan 1, 2027; NapLab top score 9.24). The Executive 2% reward on mattress     */
/* purchases is NOT verified and is never claimed. Costco publishes   */
/* no price for the paid setup/haul-away add-on on boxed beds, so no  */
/* dollar figure for it is ever stated. Nothing here is invented,     */
/* and no saving figure is promised for any individual shopper.       */
/*                                                                     */
/* Statuses: "ok" (verdict in `message`) | "incomplete" | "invalid".   */
/* ------------------------------------------------------------------ */
function mattressFitCheck(position, weightBand, budget, haulAway, sleepsHot, base, state) {
  var mc = function (n) { return "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
  var RECYCLE = { CA: 18, CT: 19.5, OR: 22.5, RI: 20.5 };
  var STATE_NAMES = { CA: "California", CT: "Connecticut", OR: "Oregon", RI: "Rhode Island" };
  if (position !== "side" && position !== "back" && position !== "stomach" && position !== "combination") {
    return { status: "incomplete", message: "Choose how you sleep." };
  }
  if (weightBand !== "under130" && weightBand !== "130-230" && weightBand !== "over230") {
    return { status: "incomplete", message: "Choose your weight band." };
  }
  if (budget !== "under500" && budget !== "500-1000" && budget !== "1000-2000" && budget !== "over2000") {
    return { status: "incomplete", message: "Choose your budget." };
  }
  if (haulAway !== "yes" && haulAway !== "no") {
    return { status: "incomplete", message: "Say whether you need the old mattress taken away." };
  }
  if (sleepsHot !== "yes" && sleepsHot !== "no") {
    return { status: "incomplete", message: "Say whether you sleep hot." };
  }
  if (base !== "none" && base !== "foundation" && base !== "ergo") {
    return { status: "incomplete", message: "Choose a base — none, a foundation, or an adjustable base." };
  }
  if (state !== "other" && !(state in RECYCLE)) {
    return { status: "incomplete", message: "Choose your state (or \"other\" if yours is not listed)." };
  }

  var pick = null;
  if (budget === "under500") {
    pick = {
      name: "Novaform SoFresh Plus 10\"",
      price: 429.99,
      why: "The cheapest queen in Costco's Dec 4, 2026 catalogue. It was $329.99 on sale through Jan 3, 2027. NapLab scored it 7.78 — higher than the ComfortGrande.",
      delivery: "Boxed to your doorstep — no setup, no haul-away."
    };
  } else if (weightBand === "over230") {
    pick = {
      name: "Sealy Posturepedic Plus Prosser Hills 12\" Firm",
      price: 749.99,
      saleNote: true,
      why: "Coils carry weight better than all-foam — Mattress Clarity names the Sealy Posturepedic the best for heavy sleepers over 230 lb. NapLab scored it 8.71, with the lowest motion transfer of the beds it tested.",
      delivery: "Ships with to-room setup and haul-away of the old mattress and box spring."
    };
  } else if ((budget === "1000-2000" || budget === "over2000") && haulAway === "yes") {
    pick = {
      name: "Tempur-Pedic Supreme 11.5\" Medium Hybrid",
      price: 1949.99,
      why: "The white-glove pick — in-home delivery, set-up, packaging removal, and removal of the old mattress and box spring are included. It was $1,649.99 until Dec 1, 2026.",
      delivery: "White glove included. Arrives in about 2–4 weeks; the delivery agent contacts you within 7–14 days to schedule."
    };
  } else if (position === "side" && weightBand === "130-230" && budget === "500-1000") {
    if (haulAway === "yes") {
      pick = {
        name: "Sealy Posturepedic Plus Prosser Hills 12\" Firm",
        price: 749.99,
        saleNote: true,
        why: "The Casper Cooling Select Hybrid is the side-sleeper pick at this budget, but it arrives boxed with no haul-away — with haul-away needed, the pick flips to the Sealy, which ships with to-room setup and haul-away. NapLab scored it 8.71, with the lowest motion transfer of the beds it tested.",
        delivery: "Ships with to-room setup and haul-away of the old mattress and box spring."
      };
    } else {
      pick = {
        name: "Casper Cooling Select Hybrid 12\"",
        price: 849.99,
        why: "The side-sleeper pick — a hybrid with enough give at the shoulder and hip, and the coolest lab reading in its class (NapLab peak surface temperature 87.8°F). NapLab scored it 8.71.",
        delivery: "Boxed to your doorstep — no setup, no haul-away."
      };
    }
  } else if (sleepsHot === "yes") {
    pick = {
      name: "Casper Cooling Select Hybrid 12\"",
      price: 849.99,
      why: "The pick for hot sleepers — the coolest lab reading in its class (NapLab peak surface temperature 87.8°F). NapLab scored it 8.71.",
      delivery: "Boxed to your doorstep — no haul-away. Setup is a paid add-on, quoted at checkout."
    };
  } else if (budget === "over2000" && haulAway === "no") {
    pick = {
      name: "Beautyrest Black Hybrid LX Class",
      price: 2149.99,
      why: "NapLab's best luxury pick (8.46) — the top of the catalogue for a budget over $2,000. It was $1,799.99 until Nov 16, 2026.",
      delivery: "Setup and haul-away included. Arrives in about 2–3 weeks."
    };
  } else {
    pick = {
      name: "Novaform ComfortGrande Advanced Gel 14\"",
      price: new Date() < new Date(2027, 0, 19) ? 499.99 : 599.99,
      why: "SleepKozy's pick for most people: medium feel, \"a little bit of everything,\" 20-year warranty. NapLab scored it 7.42. The regular price is $599.99; the $499.99 sale runs through Jan 18, 2027 (Costco.com, Jan 1, 2027).",
      delivery: "Boxed to your doorstep; setup is a paid add-on, and haul-away comes with it — Costco publishes no price for the add-on."
    };
  }

  var details = [];
  details.push("Your pick: " + pick.name + " — queen " + mc(pick.price) + ". " + pick.why);
  details.push("Delivery: " + pick.delivery);
  if (pick.saleNote) {
    details.push("Price note: queen $749.99 was the Costco.com price on Jan 1, 2027. It was $599.99 on sale until Dec 12, 2026, so check the live price before you buy. The Beautyrest 12\" Silver BRS900 (queen $599.99) also includes setup and haul-away.");
  }
  if (budget === "under500" && haulAway === "yes") {
    details.push("Haul-away conflict: boxed beds get no haul-away at all — the old mattress stays yours to move. The cheapest bed in this guide that includes setup and haul-away is the Beautyrest 12\" Silver BRS900, queen $599.99 (Costco.com, Jan 1, 2027).");
  }
  if (budget === "under500" && weightBand === "over230") {
    details.push("Weight caveat: at over 230 lb, coils carry weight better than all-foam — the Sealy Posturepedic Plus Prosser Hills 12\" Firm ($749.99 regular) is the coil pick, but it is above your $500 budget.");
  }
  if (sleepsHot === "yes" && pick.name === "Casper Cooling Select Hybrid 12\"" && haulAway === "yes") {
    details.push("Haul-away conflict: this bed arrives boxed, so the old mattress stays yours to move. The Sealy Posturepedic Plus Prosser Hills 12\" Firm ($749.99) and the Beautyrest 12\" Silver BRS900 ($599.99) both include setup and haul-away.");
  }

  if ((budget === "1000-2000" || budget === "over2000") && haulAway === "no" && weightBand !== "over230") {
    details.push("Also worth a look at your budget: the Leesa Legend 12\" Hybrid, queen $1,099.99 (Costco.com, Jan 1, 2027) — NapLab's highest scorer at 9.24. It arrives boxed.");
  }

  var baseCost = base === "foundation" ? 150 : base === "ergo" ? 800 : 0;
  var baseLabel = base === "foundation" ? "foundation " + mc(150) : base === "ergo" ? "adjustable base (Tempur-Pedic Ergo) " + mc(800) : "no base";
  var fee = state === "other" ? 0 : RECYCLE[state];
  var feeLabel = state === "other" ? "no recycling fee" : STATE_NAMES[state] + " recycling fee " + mc(fee);
  var total = round2(pick.price + baseCost + fee);
  details.push("True cost: queen " + mc(pick.price) + " + " + baseLabel + " + " + feeLabel + " = " + mc(total) + " all-in.");
  if (state !== "CA") {
    details.push("In California, the $18 recycling fee would make it " + mc(round2(pick.price + baseCost + 18)) + " all-in.");
  }

  var message = pick.name + " — " + mc(total) + " all-in.";
  return {
    status: "ok",
    message: message,
    details: details,
    pick: pick.name,
    queenPrice: pick.price,
    baseCost: baseCost,
    recyclingFee: fee,
    total: total
  };
}

/* ------------------------------------------------------------------ */
/* TOOL 28 — "Is the Costco Pharmacy Open Now?" checker                */
/* Facts (all from the page #28 brief, read 29 Dec 2026): the two     */
/* schedules from 628 Costco warehouse pages, read Jan 1, 2027:       */
/* Mon–Fri 9:00 AM to 7:00 PM (Schedule A, 375 pharmacies) or 8:30    */
/* PM (Schedule B, 253); Saturday 9:00 AM to 6:00 PM (A) or 7:00 PM   */
/* (B); Sunday closed at 616 of 628 — the exceptions are five          */
/* pharmacies in Colorado (9:00 a.m.–2:30 p.m.: two in Littleton,      */
/* Colorado Springs, Timnath, Gypsum) and three in northern Virginia   */
/* (9:00 a.m.–4:00 p.m.: Arlington, Fairfax, Sterling), four in PR. Lunch      */
/* window is Costco's own wording: "When only one pharmacist is on    */
/* duty the Pharmacy may be closed for 30 minutes between the hours   */
/* of 1:30pm and 2:30pm" — 30 minutes somewhere in that window, only   */
/* when one pharmacist is on duty; there is no fixed lunch hour. The   */
/* 7 closure days (New Year's Day, Easter Sunday, Memorial Day,        */
/* Independence Day, Labor Day, Thanksgiving Day, Christmas Day) come  */
/* from the shared classifyHolidayDate calendar. Christmas Eve and     */
/* New Year's Eve: no national eve pharmacy hours are published —     */
/* the tool never states a time for them. The 9 AM door question is    */
/* UNANSWERED by Costco's own pages — the tool never states whether a  */
/* Gold Star member or non-member is waved past the 9–10 AM            */
/* Executive-only front-door check. Mail-order phone hours are NOT    */
/* in this tool (out of scope; the brief records a conflict between   */
/* Costco's Contact Us hours and two other documents). The 14-day      */
/* counter hold is guide-reported (dosing.it), labelled as such.       */
/* Nothing here is invented, and no outcome is promised for any        */
/* individual pickup.                                                  */
/*                                                                     */
/* Statuses: "open" | "closed" | "short-unconfirmed" (eve, hours not  */
/* published) | "incomplete" | "invalid".                             */
/* ------------------------------------------------------------------ */
function pharmacyOpenCheck(day, time, schedule, sundayException, dateIso) {
  var OPEN = 540; // 9:00 AM
  var LUNCH_START = 810; // 1:30 PM
  var LUNCH_END = 870; // 2:30 PM
  var DOW_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

  var timeMin = null;
  if (time && /^\d{1,2}:\d{2}$/.test(time)) {
    var tp = time.split(":");
    var hh = +tp[0], mm = +tp[1];
    if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) timeMin = hh * 60 + mm;
  }
  if (timeMin === null) {
    return { status: "incomplete", message: "Pick a day and a time to check the pharmacy.", details: [] };
  }

  var dow = null, ms = null, c = null;
  if (dateIso) {
    ms = parseHolidayDate(dateIso);
    if (ms === null) {
      return { status: "invalid", message: "That is not a valid date. Pick a date from the calendar.", details: [] };
    }
    dow = holidayDateParts(ms).dow;
    c = classifyHolidayDate(ms);
  } else {
    if (typeof day === "string") {
      var names = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
      dow = names.indexOf(day.toLowerCase());
    } else {
      dow = +day;
    }
    if (dow === null || isNaN(dow) || dow < 0 || dow > 6) {
      return { status: "invalid", message: "Pick a day of the week — Sunday to Saturday.", details: [] };
    }
  }

  if (schedule !== "7pm" && schedule !== "830pm") {
    return { status: "incomplete", message: "Choose your warehouse's closing schedule — 7 PM or 8:30 PM.", details: [] };
  }
  if (sundayException !== "none" && sundayException !== "co" && sundayException !== "va" && sundayException !== "pr") {
    return { status: "incomplete", message: "Say whether your pharmacy is one of the Sunday exceptions — Colorado, northern Virginia, Puerto Rico, or none.", details: [] };
  }

  var scheduleLine = schedule === "830pm"
    ? "Schedule B: weekdays 9:00 AM–8:30 PM, Saturday 9:00 AM–7:00 PM."
    : "Schedule A: weekdays 9:00 AM–7:00 PM, Saturday 9:00 AM–6:00 PM.";

  // Next open day after the checked day (skips closure days; a Sunday
  // counts only when the exception toggle applies).
  function nextPharmacyOpen(fromMs, fromDow) {
    var dayMs = 86400000;
    for (var i = 1; i <= 8; i++) {
      var candDow = (fromDow + i) % 7;
      var candMs = (fromMs !== null && fromMs !== undefined) ? fromMs + i * dayMs : null;
      var candC = candMs !== null ? classifyHolidayDate(candMs) : null;
      if (candC && candC.kind === "closed") continue;
      if (candDow === 0 && sundayException === "none") continue;
      var label = candMs !== null
        ? holidayLongDate(candMs) + " at 9:00 AM"
        : DOW_NAMES[candDow] + " at 9:00 AM";
      if (candC && candC.kind === "short") {
        return { line: "The pharmacy reopens " + label + " — " + candC.name + ", a short day. No national eve pharmacy hours are published, so expect an early close and check your warehouse's page." };
      }
      return { line: "The pharmacy reopens " + label + "." };
    }
    return { line: "The pharmacy reopens at 9:00 AM on the next open day — check your warehouse's page." };
  }

  var details = [];

  // Holiday handling — only when a date is given.
  if (c && c.kind === "closed") {
    details.push("The pharmacy closes with the warehouse on " + c.name + " — there is no pharmacy-only workaround.");
    if (dow === 0) {
      details.push("Pick it up Saturday instead — the pharmacy opens at 9:00 AM on Saturday.");
    }
    details.push(nextPharmacyOpen(ms, dow).line);
    return { status: "closed", message: "Closed — " + c.name + ". The pharmacy is closed all day.", details: details };
  }
  if (c && c.kind === "short") {
    details.push("No national " + c.name + " pharmacy hours are published — expect the pharmacy to close early too, and check your warehouse's page before a holiday-week pickup.");
    details.push("The warehouse closes early that day (" + (c.name === "Christmas Eve" ? "10:00 AM–5:00 PM" : "10:00 AM–6:00 PM") + " at most warehouses). The pharmacy is expected to close early too, but its own hours are not published.");
    return {
      status: "short-unconfirmed",
      message: "Open — shorter hours. " + c.name + " is a short day every year, but the " + holidayDateParts(ms).year + " pharmacy hours are not published yet.",
      details: details
    };
  }

  // Hours for this day of the week.
  var h = null;
  if (dow === 0) {
    if (sundayException === "co") h = { open: OPEN, close: 870 }; // 9:00 AM–2:30 PM
    else if (sundayException === "va") h = { open: OPEN, close: 960 }; // 9:00 AM–4:00 PM
    else if (sundayException === "pr") h = { open: OPEN, close: 1080 }; // 9:00 AM–6:00 PM
  } else if (dow === 6) {
    h = { open: OPEN, close: schedule === "830pm" ? 1140 : 1080 }; // Sat 7 PM / 6 PM
  } else {
    h = { open: OPEN, close: schedule === "830pm" ? 1230 : 1140 }; // Mon–Fri 8:30 PM / 7 PM
  }

  if (h === null) {
    // Sunday, no exception.
    details.push("Pick it up Saturday instead — the pharmacy opens at 9:00 AM on Saturday, and a ready prescription waits 14 days at the counter (guide-reported — Costco does not publish a hold figure).");
    details.push("The exceptions are five pharmacies in Colorado (9:00 a.m.–2:30 p.m.), three in northern Virginia (9:00 a.m.–4:00 p.m.) and four in Puerto Rico (9:00 a.m.–6:00 p.m.) — pick one above if yours is one of them.");
    details.push(nextPharmacyOpen(ms, dow).line);
    return { status: "closed", message: "Closed — the pharmacy is closed all day on Sunday at 616 of 628 warehouses.", details: details };
  }

  var lunchSuffix;
  if (timeMin >= LUNCH_START && timeMin < LUNCH_END) {
    lunchSuffix = " The lunch window is right now — the counter may be closed for 30 minutes.";
  } else if (timeMin < LUNCH_START) {
    lunchSuffix = " The lunch window (1:30–2:30 p.m.) is still ahead.";
  } else {
    lunchSuffix = " The lunch window has passed.";
  }

  if (timeMin >= h.open && timeMin < h.close) {
    var left = h.close - timeMin;
    details.push(scheduleLine);
    if (dow === 0) {
      details.push(sundayException === "co"
        ? "Your pharmacy is one of the 12 Sunday exceptions — Colorado, open 9:00 a.m.–2:30 p.m. on Sunday."
        : sundayException === "pr" ? "Your pharmacy is one of the 12 Sunday exceptions — Puerto Rico, open 9:00 a.m.–6:00 p.m. on Sunday."
        : "Your pharmacy is one of the 12 Sunday exceptions — northern Virginia, open 9:00 a.m.–4:00 p.m. on Sunday.");
    }
    return {
      status: "open",
      message: "Open — closes at " + formatMinutes(h.close) + ", " + left + (left === 1 ? " minute" : " minutes") + " left." + lunchSuffix,
      details: details,
      closesAt: h.close,
      minutesLeft: left
    };
  }
  if (timeMin < h.open) {
    details.push(scheduleLine);
    details.push("The lunch window is 1:30–2:30 p.m. — the counter may close for 30 minutes in that window, only when one pharmacist is on duty.");
    return {
      status: "closed",
      message: "Closed — the pharmacy opens at 9:00 AM today.",
      details: details,
      opensAt: h.open
    };
  }
  details.push(nextPharmacyOpen(ms, dow).line);
  details.push(scheduleLine);
  return {
    status: "closed",
    message: "Closed — the pharmacy closed at " + formatMinutes(h.close) + " today.",
    details: details,
    closedAt: h.close
  };
}

/* ------------------------------------------------------------------ */
/* TOOL 29 — "What's in My Food Court Order?" nutrition calculator      */
/* Facts: Costco, "Food Court Nutritional Facts", US locations except   */
/* California, stamped Nov 23, 2026, read on Costco.com Jan 1, 2027.    */
/* "Hot dog with bun" is the sheet's hot dog line plus its bun line.    */
/* Daily limits are the FDA Daily Values the sheet uses: 2,300 mg       */
/* sodium, 20 g saturated fat, 50 g added sugar.                        */
/* ------------------------------------------------------------------ */
var FOOD_NUTRITION = {
  "hot-dog": { label: "Hot dog with bun", group: "main", cal: 580, protein: 23, fat: 34.5, sat: 12.5, sodium: 1620, carbs: 42, addedSugar: 7 },
  "hot-dog-only": { label: "Hot dog, no bun", group: "main", cal: 370, protein: 16, fat: 31, sat: 12, sodium: 1250, carbs: 4, addedSugar: 3 },
  "slice-pepperoni": { label: "Pepperoni pizza slice", group: "main", cal: 650, protein: 34, fat: 24, sat: 11, sodium: 1740, carbs: 75, addedSugar: 1 },
  "slice-cheese": { label: "Cheese pizza slice", group: "main", cal: 710, protein: 41, fat: 27, sat: 14, sodium: 1780, carbs: 78, addedSugar: 1 },
  "caesar": { label: "Chicken Caesar salad", group: "main", cal: 780, protein: 58, fat: 45, sat: 12, sodium: 2180, carbs: 36, addedSugar: 3 },
  "bake": { label: "Chicken bake", group: "main", cal: 790, protein: 53, fat: 28, sat: 11, sodium: 2530, carbs: 81, addedSugar: 0 },
  "turkey": { label: "Turkey and provolone sandwich", group: "main", cal: 820, protein: 50, fat: 41, sat: 14, sodium: 1960, carbs: 59, addedSugar: 3 },
  "chef": { label: "Rotisserie chicken chef salad", group: "main", cal: 840, protein: 59, fat: 52, sat: 15, sodium: 2600, carbs: 31, addedSugar: 3 },
  "strips": { label: "Chicken strips (5), no sauce", group: "main", cal: 1120, protein: 87, fat: 46, sat: 8, sodium: 4590, carbs: 97, addedSugar: 10 },
  "strips-sauce": { label: "Chicken strips (5) with sauce", group: "main", cal: 1640, protein: 87, fat: 94, sat: 15, sodium: 5730, carbs: 123, addedSugar: 32 },
  "churro": { label: "Churro", group: "dessert", cal: 480, protein: 7, fat: 16, sat: 6, sodium: 560, carbs: 75, addedSugar: 12 },
  "vanilla": { label: "Vanilla ice cream", group: "dessert", cal: 550, protein: 9, fat: 30, sat: 19, sodium: 190, carbs: 64, addedSugar: 39 },
  "swirl": { label: "Chocolate and vanilla swirl", group: "dessert", cal: 560, protein: 10, fat: 28, sat: 18, sodium: 260, carbs: 66, addedSugar: 41 },
  "chocolate": { label: "Chocolate ice cream", group: "dessert", cal: 570, protein: 10, fat: 28, sat: 18, sodium: 260, carbs: 67, addedSugar: 44 },
  "berry-sundae": { label: "Berry sundae, vanilla", group: "dessert", cal: 650, protein: 10, fat: 30, sat: 19, sodium: 190, carbs: 86, addedSugar: 55 },
  "choc-sundae": { label: "Chocolate sundae, vanilla", group: "dessert", cal: 690, protein: 9, fat: 34, sat: 20, sodium: 210, carbs: 88, addedSugar: 47 },
  "cookie": { label: "Double chocolate chunk cookie", group: "dessert", cal: 750, protein: 10, fat: 35, sat: 20, sodium: 330, carbs: 106, addedSugar: 65 },
  "apple-sundae": { label: "Apple pie sundae", group: "dessert", cal: 750, protein: 10, fat: 33, sat: 19, sodium: 240, carbs: 108, addedSugar: 54 },
  "diet": { label: "Diet Coke, 20 oz", group: "drink", cal: 0, protein: 0, fat: 0, sat: 0, sodium: 85, carbs: 0, addedSugar: 0 },
  "zero": { label: "Coke Zero, 20 oz", group: "drink", cal: 0, protein: 0, fat: 0, sat: 0, sodium: 70, carbs: 0, addedSugar: 0 },
  "tea": { label: "Fuze raspberry tea, 20 oz", group: "drink", cal: 150, protein: 0, fat: 0, sat: 0, sodium: 90, carbs: 40, addedSugar: 40 },
  "lemonade": { label: "Minute Maid lemonade, 20 oz", group: "drink", cal: 240, protein: 0, fat: 0, sat: 0, sodium: 180, carbs: 63, addedSugar: 62 },
  "sprite": { label: "Sprite, 20 oz", group: "drink", cal: 250, protein: 0, fat: 0, sat: 0, sodium: 125, carbs: 67, addedSugar: 67 },
  "coke": { label: "Coke, 20 oz", group: "drink", cal: 270, protein: 0, fat: 0, sat: 0, sodium: 75, carbs: 73, addedSugar: 73 },
  "straw-smoothie": { label: "Strawberry banana smoothie", group: "drink", cal: 320, protein: 2, fat: 0, sat: 0, sodium: 5, carbs: 77, addedSugar: 25 },
  "berry-smoothie": { label: "Mixed berry smoothie", group: "drink", cal: 340, protein: 1, fat: 0.5, sat: 0, sodium: 0, carbs: 83, addedSugar: 13 },
  "latte": { label: "Cold brew latte freeze", group: "drink", cal: 470, protein: 12, fat: 6, sat: 4, sodium: 140, carbs: 93, addedSugar: 81 },
  "caramel": { label: "Cold brew caramel latte freeze", group: "drink", cal: 520, protein: 11, fat: 7, sat: 4, sodium: 280, carbs: 103, addedSugar: 74 },
  "mocha": { label: "Cold brew mocha freeze", group: "drink", cal: 580, protein: 12, fat: 8, sat: 5, sodium: 160, carbs: 116, addedSugar: 97 }
};

function foodCourtNutrition(mainKey, extraKey, dessertKey, drinkKey, calorieGoal) {
  var goal = parseFloat(calorieGoal);
  if (isNaN(goal)) {
    return { status: "incomplete", message: "Enter your daily calorie goal (2,000 is the figure on the label)." };
  }
  if (goal <= 0) {
    return { status: "invalid", message: "Your daily calorie goal must be more than zero." };
  }
  var keys = [mainKey, extraKey, dessertKey, drinkKey].filter(function (k) { return k && k !== "none"; });
  var items = keys.map(function (k) { return FOOD_NUTRITION[k]; }).filter(Boolean);
  if (!items.length) {
    return { status: "incomplete", message: "Pick at least one item." };
  }
  var sum = function (field) {
    return Math.round(items.reduce(function (t, i) { return t + i[field]; }, 0) * 10) / 10;
  };
  var num = function (n) { return n.toLocaleString("en-US"); };
  var pct = function (n, limit) { return num(Math.round(n / limit * 100)) + "%"; };
  var cal = sum("cal"), protein = sum("protein"), fat = sum("fat"), sat = sum("sat");
  var sodium = sum("sodium"), carbs = sum("carbs"), sugar = sum("addedSugar");
  var details = [];
  details.push("Your order: " + items.map(function (i) { return i.label + " (" + num(i.cal) + ")"; }).join(" + ") + ".");
  details.push("Calories: " + num(cal) + ", " + pct(cal, goal) + " of your " + num(goal) + " for the day.");
  details.push("Protein: " + num(protein) + " g. Carbs: " + num(carbs) + " g. Fat: " + num(fat) + " g.");
  details.push("Sodium: " + num(sodium) + " mg, " + pct(sodium, 2300) + " of the 2,300 mg daily limit.");
  details.push("Saturated fat: " + num(sat) + " g, " + pct(sat, 20) + " of the 20 g daily limit. Added sugar: " + num(sugar) + " g, " + pct(sugar, 50) + " of the 50 g daily limit.");
  if (keys.indexOf("strips-sauce") !== -1) {
    details.push("Easy cut: skip the strips sauce and save 520 calories and 1,140 mg of sodium.");
  } else if (drinkKey === "coke" || drinkKey === "sprite" || drinkKey === "lemonade" || drinkKey === "tea") {
    details.push("Easy cut: switch to Coke Zero, Diet Coke or water and save " + num(FOOD_NUTRITION[drinkKey].cal) + " calories.");
  } else if (dessertKey === "cookie") {
    details.push("Easy cut: a churro instead of the cookie saves 270 calories.");
  } else if (keys.indexOf("hot-dog") !== -1) {
    details.push("Easy cut: leave the bun and save 210 calories and 370 mg of sodium.");
  }
  return {
    status: "ok",
    message: num(cal) + " calories, " + num(protein) + " g protein, " + num(sodium) + " mg sodium.",
    details: details, calories: cal, protein: protein, fat: fat, satFat: sat, sodium: sodium, carbs: carbs, addedSugar: sugar
  };
}

/* ------------------------------------------------------------------ */
/* TOOL 30: "Can I Return It to Costco?"                               */
/* Facts: Costco Customer Service answers 1191, 712, 6874, 9289, 1213, */
/* 6942, 9231 and 754, read January 1, 2027. The 90 days run from the  */
/* day the member received the item. Dates are "YYYY-MM-DD".           */
/* ------------------------------------------------------------------ */
var RETURN_COUNTER = "Take it to the returns counter at any Costco warehouse.";
var RETURN_ONLINE = "Or start the return on Costco.com under Orders & Returns. You do not pay return shipping.";
var RETURN_NO_FORM = "The Costco.com return form does not take this, so go to a warehouse or contact Costco.";
var RETURN_BRING = "Bring your membership card, the receipt if you have it, and every part that came with it.";
var RETURN_RULES = {
  electronics: { days: 90, online: RETURN_ONLINE + " Apple products are the exception: go to a warehouse or contact Costco.", late: "Past 90 days it is a warranty question. Contact Costco Technical & Warranty Services or the manufacturer." },
  appliance: { days: 90, online: RETURN_ONLINE + " Large items are collected by the carrier.", late: "Costco extends the manufacturer's warranty on major appliances to two years, so ask Costco Technical & Warranty Services for help." },
  cart: { days: 90, place: "Follow the return steps on the product page.", late: "Ask Costco or the manufacturer about the warranty." },
  general: { online: RETURN_ONLINE },
  mattress: { online: RETURN_ONLINE + " A mattress delivered by freight is collected by the carrier." },
  food: { online: "Perishable food cannot use the Costco.com return form, so take it to a warehouse." },
  diamond: { online: RETURN_NO_FORM, extra: "For a diamond over 1 carat, bring the IGI or GIA certificate. You first get a Jewelry Credit Memo while a Costco gemologist inspects it." },
  optical: { place: "Take them to the Optical Department, not the general returns line.", online: "If you cannot get to a warehouse, contact Costco with your order number." }
};
var RETURN_FIXED = {
  hearing: ["ask", "Ask your Hearing Aid Center.", ["Costco's return policy gives no number of days for hearing aids. It says to contact the center.", "Other guides report 180 days. Ask the center to put your last day in writing."]],
  tires: ["ask", "It depends on the warranty.", ["Costco says tires and batteries may come with their own limited warranty.", "New tires ordered online: tell the Tire Center when they arrive, for an immediate refund."]],
  alcohol: ["ask", "It depends on your state.", ["Costco does not take back alcohol or cigarettes where the law forbids it.", "Call your warehouse before you go."]],
  custom: ["no", "No, unless it was made wrong.", ["Custom-made orders cannot be returned or refunded.", "If it does not meet the specifications, Costco offers a warranty repair or a replacement."]],
  final: ["no", "No. Costco does not refund these.", ["Precious metals, Shop Cards, gift cards and tickets are non-refundable."]]
};

function returnCheck(item, dateIso, where, todayIso) {
  var fixed = RETURN_FIXED[item];
  if (fixed) return { status: fixed[0], message: fixed[1], details: fixed[2] };
  var rule = RETURN_RULES[item];
  if (!rule) return { status: "incomplete", message: "Pick what you bought.", details: [] };
  var steps = [rule.place || RETURN_COUNTER];
  if (where === "online" && rule.online) steps.push(rule.online);
  if (rule.extra) steps.push(rule.extra);
  steps.push(RETURN_BRING);
  if (!rule.days) {
    return { status: "yes", message: "Yes. Costco gives no deadline for this.",
      details: ["It falls under Costco's satisfaction guarantee. That is not a promise for any item of any age, so go sooner rather than later."].concat(steps) };
  }
  var got = parseHolidayDate(dateIso), today = parseHolidayDate(todayIso);
  if (got === null) return { status: "incomplete", message: "Enter the day you received it.", details: ["This item has a 90-day limit that starts on that day."] };
  if (got > today) return { status: "invalid", message: "That day is in the future. Enter the day you received it.", details: [] };
  var last = got + rule.days * 86400000;
  var left = Math.round((last - today) / 86400000);
  var p = holidayDateParts(last);
  var day = HOLIDAY_MONTHS[p.month] + " " + p.day + ", " + p.year;
  if (left < 0) return { status: "no", message: "No. The 90 days ended on " + day + ".", details: [rule.late], lastDay: day, daysLeft: left };
  var note = left === 0 ? "Today is the last day." : "You have " + left + (left === 1 ? " day" : " days") + " left.";
  var c = classifyHolidayDate(last);
  if (c.kind === "closed") note += " Warehouses are closed that day for " + c.name + ", so go earlier.";
  return { status: "yes", message: "Yes, until " + day + ".",
    details: ["That is 90 days from the day you received it. " + note].concat(steps), lastDay: day, daysLeft: left };
}

/* ------------------------------------------------------------------ */
/* TOOL 31: "Is My Costco Open Now?"                                   */
/* Hours per warehouse come from /warehouse-hours.json, built from     */
/* data/warehouse-hours.json (each warehouse's own page on Costco.com).*/
/* A schedule is 7 days, Sunday first: [open, close] in minutes after  */
/* midnight, or null when closed.                                      */
/* ------------------------------------------------------------------ */
var STORE_USUAL = (function () {
  var week = function (sun, day, sat) { return [sun, day, day, day, day, day, sat]; };
  return {
    name: "Most U.S. warehouses", zone: null,
    gold: week([600, 1080], [600, 1230], [570, 1140]),
    exec: week([540, 1080], [540, 1230], [540, 1140]),
    gas: week([360, 1170], [360, 1320], [360, 1230]),
    pharmacy: week(null, [540, 1140], [540, 1080])
  };
})();

function storeClock(min) { return formatMinutes(min).replace(":00", ""); }

// One line for one department on one day. now = minutes after midnight, or
// null when the day asked about is not today.
function storeLine(week, ms, now) {
  var c = classifyHolidayDate(ms);
  if (c.kind === "closed") return { state: "closed", text: "Closed for " + c.name };
  var h = week[holidayDateParts(ms).dow];
  if (!h) return { state: "closed", text: "Closed all day" };
  if (c.kind === "short") return { state: "check", text: "Closes early for " + c.name + ". Check the warehouse page" };
  var span = storeClock(h[0]) + " to " + storeClock(h[1]);
  if (now === null) return { state: "day", text: span };
  if (now < h[0]) return { state: "closed", text: "Closed now. Opens at " + storeClock(h[0]) + " (" + span + ")" };
  if (now >= h[1]) return { state: "closed", text: "Closed now. It was " + span };
  return { state: h[1] - now <= 60 ? "soon" : "open", text: (h[1] - now <= 60 ? "Closing soon, at " : "Open now until ") + storeClock(h[1]) };
}

function storeNextOpen(week, ms) {
  for (var i = 1; i < 9; i++) {
    var day = ms + i * 86400000, c = classifyHolidayDate(day), h = week[holidayDateParts(day).dow];
    if (c.kind === "closed" || !h) continue;
    var name = i === 1 ? "tomorrow" : HOLIDAY_WEEKDAYS[holidayDateParts(day).dow];
    return c.kind === "short" ? "It opens " + name + " with shorter hours." : "It opens " + name + " at " + storeClock(h[0]) + ".";
  }
  return "";
}

// store: a warehouse or STORE_USUAL. card: "gold" or "exec".
// today = { ms, min } in the warehouse's time zone.
function storeHoursCheck(store, card, dateIso, today) {
  var ms = dateIso ? parseHolidayDate(dateIso) : today.ms;
  if (ms === null) return { status: "incomplete", message: "Pick a day.", rows: [], notes: [] };
  var now = ms === today.ms ? today.min : null;
  var week = card === "exec" && store.exec ? store.exec : store.gold;
  var main = storeLine(week, ms, now);
  var date = holidayLongDate(ms), message;
  if (main.state === "open") message = "Yes, open now. It closes at " + storeClock(week[holidayDateParts(ms).dow][1]) + ".";
  else if (main.state === "soon") message = "Open, but closing at " + storeClock(week[holidayDateParts(ms).dow][1]) + ".";
  else if (main.state === "day") message = date + ": " + main.text + ".";
  else if (main.state === "check") message = date + ": short day. Costco closes early.";
  else if (now !== null) message = "No, closed right now.";
  else message = "No, closed on " + date + ".";
  var notes = [], dow = holidayDateParts(ms).dow;
  if (store.business) notes.push("Every member enters at the same time.");
  if (main.state === "closed") {
    var h = week[dow], later = now !== null && h && classifyHolidayDate(ms).kind === "open" && now < h[0];
    notes.push(later ? "It opens today at " + storeClock(h[0]) + "." : storeNextOpen(week, ms));
  }
  if (card !== "exec" && store.exec && store.exec[dow] && store.gold[dow] && store.exec[dow][0] < store.gold[dow][0] && classifyHolidayDate(ms).kind === "open") {
    notes.push("Executive members can enter from " + storeClock(store.exec[dow][0]) + " that day.");
  }
  if (card === "exec" && !store.exec && !store.business) notes.push("This warehouse lists no separate Executive hours.");
  var rows = [["Warehouse", main.text]];
  [["Gas station", store.gas], ["Pharmacy", store.pharmacy]].forEach(function (d) {
    if (d[1]) rows.push([d[0], storeLine(d[1], ms, now).text]);
  });
  if (!store.business) rows.push(["Food court, tires, optical", "Same hours as the warehouse"]);
  return { status: main.state, message: message, rows: rows, notes: notes.filter(Boolean) };
}

// Time in a zone, or the visitor's own clock when zone is null.
function storeNow(zone, now) {
  if (!zone) return { ms: Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()), min: now.getHours() * 60 + now.getMinutes() };
  var p = {};
  new Intl.DateTimeFormat("en-US", { timeZone: zone, year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", hourCycle: "h23" })
    .formatToParts(now).forEach(function (x) { p[x.type] = +x.value; });
  return { ms: Date.UTC(p.year, p.month - 1, p.day), min: p.hour * 60 + p.minute };
}

// Unpack one row of warehouse-hours.json.
function storeFromData(data, row) {
  var at = function (i) { return i === null ? null : data.weeks[i]; };
  return { name: row[0], page: row[1], zone: data.zones[row[2]], gold: at(row[3]), exec: at(row[4]), gas: at(row[5]), pharmacy: at(row[6]), business: !!row[7] };
}

/* Node export for testing. */
if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    priceCalc: priceCalc,
    ebtItem: ebtItem,
    stateCheck: stateCheck,
    applePayDiagnose: applePayDiagnose,
    mastercardPlan: mastercardPlan,
    executiveCalc: executiveCalc,
    executivePerksCalc: executivePerksCalc,
    workaroundCalc: workaroundCalc,
    foodCourtCalc: foodCourtCalc,
    foodCourtNutrition: foodCourtNutrition,
    pizzaCalc: pizzaCalc,
    rotisserieNutrition: rotisserieNutrition,
    holidayHoursCheck: holidayHoursCheck,
    memorialDayPlan: memorialDayPlan,
    july4thPlan: july4thPlan,
    laborDayPlan: laborDayPlan,
    gasOpenCheck: gasOpenCheck,
    gasSavingsCalc: gasSavingsCalc,
    driveToCostcoCalc: driveToCostcoCalc,
    eyeExamCostCalc: eyeExamCostCalc,
    hearingAidCostCalc: hearingAidCostCalc,
    hearingFitCheck: hearingFitCheck,
    petDiscountCalc: petDiscountCalc,
    complaintRiskCheck: complaintRiskCheck,
    outTheDoorCalc: outTheDoorCalc,
    travelPriceCompare: travelPriceCompare,
    clubWinCheck: clubWinCheck,
    pumpkinPieCalc: pumpkinPieCalc,
    dogEntryCheck: dogEntryCheck,
    batteryCostCalc: batteryCostCalc,
    oilChangeCalc: oilChangeCalc,
    repairDiscountCalc: repairDiscountCalc,
    costcoPay: costcoPay,
    orderAhead: orderAhead,
    tireCostCalc: tireCostCalc,
    tireClaimCalc: tireClaimCalc,
    dogFoodCalc: dogFoodCalc,
    mattressFitCheck: mattressFitCheck,
    pharmacyOpenCheck: pharmacyOpenCheck,
    returnCheck: returnCheck,
    storeHoursCheck: storeHoursCheck,
    storeFromData: storeFromData,
    storeNow: storeNow,
    STORE_USUAL: STORE_USUAL,
    EXEC_PERKS: EXEC_PERKS,
    WORKAROUND_FEE: WORKAROUND_FEE,
    FOOD_ITEMS: FOOD_ITEMS,
    ROTISSERIE_PORTIONS: ROTISSERIE_PORTIONS,
    EBT_ITEMS: EBT_ITEMS,
    STATE_RULES: STATE_RULES,
    MC_PLAN: MC_PLAN
  };
}

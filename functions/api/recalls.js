// Recalls of products sold at Costco, for the homepage. Reads the U.S.
// Consumer Product Safety Commission's public recall service and keeps the
// answer for six hours. The homepage shows its built-in list if this fails.

import { notify } from "./indexnow.js";

const SOURCE = "https://www.saferproducts.gov/RestWebServices/Recall?format=json&Retailer=Costco&RecallDateStart=";
const KEEP_SECONDS = 6 * 60 * 60;

export function pick(list) {
  return (Array.isArray(list) ? list : [])
    .filter(r => r && r.Title && /^\d{4}-\d{2}-\d{2}/.test(r.RecallDate || "")
      && /^https:\/\/(www\.)?cpsc\.gov\//.test(r.URL || ""))
    .map(r => ({ date: r.RecallDate.slice(0, 10), title: String(r.Title).trim(), url: r.URL }))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
    .slice(0, 4);
}

function json(body, status, seconds) {
  return new Response(JSON.stringify(body), {
    status: status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": seconds ? "public, max-age=" + seconds : "no-store",
      "X-Robots-Tag": "noindex"
    }
  });
}

export async function onRequestGet({ request, env, waitUntil }) {
  // Every homepage visit calls this, so it also sends any waiting page list to Bing.
  waitUntil(notify(request, env).catch(() => {}));
  const key = new Request(new URL("/api/recalls", request.url));
  const saved = await caches.default.match(key);
  if (saved) return saved;
  try {
    const since = new Date(Date.now() - 180 * 86400000).toISOString().slice(0, 10);
    const answer = await fetch(SOURCE + since, { signal: AbortSignal.timeout(8000) });
    if (!answer.ok) throw new Error("status " + answer.status);
    const recalls = pick(await answer.json());
    if (!recalls.length) throw new Error("empty list");
    const response = json({ checked: new Date().toISOString(), recalls: recalls }, 200, KEEP_SECONDS);
    waitUntil(caches.default.put(key, response.clone()));
    return response;
  } catch (e) {
    return json({ recalls: [] }, 502, 0);
  }
}

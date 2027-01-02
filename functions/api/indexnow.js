// Tells Bing and the other IndexNow engines which pages the newest build
// changed. build.py writes the list to /indexnow.json. It is sent for a day after
// a build, once per Cloudflare location: on a homepage visit, or when this
// address is opened.
// Only the live domain sends. Google does not use IndexNow.

const HOST = "costcosdesk.com";
const ENDPOINT = "https://api.indexnow.org/indexnow";
const MAX_AGE = 86400;

// The list to send, or null when there is nothing (left) to send.
export function toSend(list, now) {
  const urls = ((list && list.urls) || []).filter(u => String(u).startsWith("https://" + HOST + "/"));
  if (!urls.length || !/^[0-9a-f]{32}$/.test(list.key || "")) return null;
  if (now / 1000 - list.built > MAX_AGE) return null;
  return { host: HOST, key: list.key, keyLocation: "https://" + HOST + "/" + list.key + ".txt", urlList: urls.slice(0, 1000) };
}

export async function notify(request, env) {
  if (new URL(request.url).hostname !== HOST) return { status: "not the live site" };
  const file = await env.ASSETS.fetch(new URL("/indexnow.json", request.url));
  if (!file.ok) return { status: "no list" };
  const list = await file.json();
  const body = toSend(list, Date.now());
  if (!body) return { status: "nothing to send", built: list.built };
  const mark = new Request("https://" + HOST + "/api/indexnow?built=" + list.built);
  const done = await caches.default.match(mark);
  if (done) return done.json();
  const answer = await fetch(ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8000)
  });
  const result = { status: answer.ok ? "sent" : "refused", code: answer.status, built: list.built, sent: new Date().toISOString(), urls: body.urlList };
  // A refused list is tried again after ten minutes, a sent one is not.
  await caches.default.put(mark, new Response(JSON.stringify(result), {
    headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=" + (answer.ok ? MAX_AGE : 600) }
  }));
  return result;
}

export async function onRequestGet({ request, env }) {
  let result;
  try { result = await notify(request, env); } catch (e) { result = { status: "failed", error: String(e) }; }
  return new Response(JSON.stringify(result, null, 1), {
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" }
  });
}

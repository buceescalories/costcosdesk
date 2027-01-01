// Email updates: the sign-up form above the footer and the removal form on
// /email-updates/ both post here. Runs as a Cloudflare Pages Function.
// Addresses go into the D1 database bound to this project as SUBSCRIBERS.
// Only the address and the date are stored: no IP address, no page history.

const PAGE = "/email-updates/";
const MARKER = "<!-- updates-status -->";
const DAILY_LIMIT = 300; // new sign-ups a day, so a bot cannot fill the list

const TABLE = "CREATE TABLE IF NOT EXISTS subscribers (email TEXT PRIMARY KEY, created_at TEXT NOT NULL)";

// Answer with the normal site page, with one message at the top of it.
async function page(env, request, status, message) {
  const asset = await env.ASSETS.fetch(new URL(PAGE, request.url));
  const html = (await asset.text()).replace(
    MARKER, '<p class="updates-status" role="status"><strong>' + message + "</strong></p>");
  return new Response(html, {
    status: status,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" }
  });
}

export function cleanEmail(value) {
  const email = String(value || "").trim().toLowerCase();
  if (email.length > 254) return "";
  return /^[^\s@<>"'(),:;\\]{1,64}@([a-z0-9](-*[a-z0-9])*\.)+[a-z][a-z0-9-]*[a-z0-9]$/.test(email) ? email : "";
}

export async function onRequestPost({ request, env }) {
  // Only forms on this site may post here.
  if (request.headers.get("Origin") !== new URL(request.url).origin) {
    return page(env, request, 403, "Please use the form on this site.");
  }
  let form;
  try {
    form = await request.formData();
  } catch (e) {
    return page(env, request, 400, "That did not arrive properly. Please try again.");
  }
  const removing = form.get("action") === "remove";
  const done = removing
    ? "Done. If that address was on our list, it has been deleted."
    : "You are on the list. Thanks for signing up.";
  // People never see the "website" field. Bots fill it in.
  if (form.get("website")) return page(env, request, 200, done);

  const email = cleanEmail(form.get("email"));
  if (!email) return page(env, request, 400, "That email address does not look right. Please check it and try again.");

  try {
    await env.SUBSCRIBERS.prepare(TABLE).run();
    if (removing) {
      await env.SUBSCRIBERS.prepare("DELETE FROM subscribers WHERE email = ?").bind(email).run();
    } else {
      const now = new Date().toISOString();
      const today = await env.SUBSCRIBERS.prepare("SELECT COUNT(*) AS n FROM subscribers WHERE created_at >= ?")
        .bind(now.slice(0, 10)).first();
      if (today.n >= DAILY_LIMIT) {
        return page(env, request, 503, "We cannot take more sign-ups today. Please try again tomorrow.");
      }
      // Signing up twice is fine and changes nothing.
      await env.SUBSCRIBERS.prepare("INSERT OR IGNORE INTO subscribers (email, created_at) VALUES (?, ?)")
        .bind(email, now).run();
    }
  } catch (e) {
    console.error("email updates:", e.message);
    return page(env, request, 500, "Something went wrong and nothing was saved. Please try again later.");
  }
  return page(env, request, 200, done);
}

// Anyone opening the address directly gets the page instead of an error.
export function onRequestGet({ request }) {
  return Response.redirect(new URL(PAGE, request.url).href, 302);
}

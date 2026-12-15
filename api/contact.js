// Contact box: emails a visitor's message to the site owner through Resend.
// Vercel environment variables (never in this repo, which is public):
//   RESEND_API_KEY  a Resend key with sending access only
//   CONTACT_TO      the inbox that receives the messages
//   CONTACT_FROM    optional sender; the default only delivers to the Resend account's own address
// Vercel applies a changed variable only to new deployments: publish again after editing one.
const LIMITS = { name: 100, email: 200, message: 5000 };
const WINDOW_MS = 10 * 60 * 1000, MAX_PER_WINDOW = 4;
const recent = new Map(); // ip -> send times; per server instance, so a brake on floods rather than a guarantee

function tooMany(ip) {
  const now = Date.now();
  if (recent.size > 5000) recent.clear();
  const times = (recent.get(ip) || []).filter((t) => now - t < WINDOW_MS);
  if (times.length >= MAX_PER_WINDOW) return true;
  times.push(now);
  recent.set(ip, times);
  return false;
}
// a message that was not delivered does not count toward the limit
function giveBack(ip) { const times = recent.get(ip); if (times) times.pop(); }

const oneLine = (s) => s.replace(/[\u0000-\u001f\u007f]+/g, " ").trim();

module.exports = async function handler(req, res) {
  const reply = (status, error) => res.status(status).json(error ? { ok: false, error } : { ok: true });
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") { res.setHeader("Allow", "POST"); return reply(405, "Use the contact box on the site."); }

  // only this site's own pages may post here
  let sameSite = false;
  try { sameSite = new URL(req.headers.origin).host === req.headers.host; } catch (e) { /* missing or bad Origin */ }
  if (!sameSite) return reply(403, "Use the contact box on the site.");

  let body;
  try { body = req.body; } catch (e) { return reply(400, "That message could not be read. Please try again."); }
  if (!body || typeof body !== "object") return reply(400, "That message could not be read. Please try again.");
  const text = (k) => (typeof body[k] === "string" ? body[k].trim() : "");

  if (text("website")) return reply(200); // hidden field: only bots fill it in

  const name = oneLine(text("name")), visitor = text("email"), message = text("message");
  if (!message) return reply(400, "Please write a message first.");
  if (!/^[^\s@<>,;:"()]+@[^\s@<>,;:"()]+\.[^\s@<>,;:"()]+$/.test(visitor)) return reply(400, "Please check your email address, so we can reply.");
  if (name.length > LIMITS.name || visitor.length > LIMITS.email || message.length > LIMITS.message) return reply(400, "That message is too long. Please shorten it.");

  const key = (process.env.RESEND_API_KEY || "").trim(), to = (process.env.CONTACT_TO || "").trim();
  if (!key || !to) { console.error("contact: RESEND_API_KEY or CONTACT_TO is not set"); return reply(503, "Messages can't be sent right now. Please try again later."); }

  const ip = String(req.headers["x-real-ip"] || req.headers["x-forwarded-for"] || "").split(",")[0].trim();
  if (tooMany(ip)) return reply(429, "That's a few messages in a row. Please wait ten minutes and try again.");

  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: process.env.CONTACT_FROM || "Website contact box <onboarding@resend.dev>",
        to: [to],
        reply_to: visitor,
        subject: "Website message from " + (name || visitor),
        text: message + "\n\n--\nFrom: " + (name ? name + " <" + visitor + ">" : visitor) + "\nSent from the contact box. Reply to this email to answer them.",
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (r.ok) return reply(200);
    const err = await r.json().catch(() => ({}));
    // a short code only: err.message can contain the inbox address
    const about = /only send testing emails/i.test(err.message) ? "recipient-not-account-owner" : /api key/i.test(err.message) ? "api-key" : /not verified/i.test(err.message) ? "sender-domain" : "other";
    const code = [r.status, String(err.name || "unknown").replace(/\W/g, ""), about].join(" ");
    console.error("contact: Resend answered", code);
    res.setHeader("X-Contact-Error", code);
  } catch (e) {
    console.error("contact: could not reach Resend:", e.name);
    res.setHeader("X-Contact-Error", "request-failed " + String(e.name).replace(/\W/g, ""));
  }
  giveBack(ip);
  return reply(502, "Your message didn't go through. Please try again in a minute.");
};

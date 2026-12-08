// Lead capture for CPC Direct — IdeaForge submissions and product waitlist.
//
// Why this exists: both forms used to POST straight to Google Apps Script with
// mode:'no-cors', which makes the response opaque. Every error was swallowed and
// the page showed "success" regardless — so if the script was down, redeployed
// to a new /exec URL, or erroring, leads vanished silently and nothing anywhere
// said so. Routing through here gives real status codes, an honest message to
// the visitor, and a second place the lead lands.
//
// Two sinks, both best-effort, and we succeed if EITHER works:
//   1) the existing Apps Script / Google Sheet (unchanged workflow), and
//   2) an email via Resend, so a Google-side outage can never lose a lead.
// Only if BOTH fail does the visitor see an error — and then they still have
// their text on screen to retry, rather than a false confirmation.
//
// POST { type, ...fields } -> { ok, sheet, email }
// GET  -> { configured }
//
// Env: SHEET_WEBHOOK_URL (optional — overrides the built-in Apps Script URL, so
//      a redeploy that changes the /exec URL is a config change, not a code
//      change), RESEND_API_KEY + LEAD_NOTIFY_EMAIL (or SUPPORT_NOTIFY_EMAIL),
//      optional SUPPORT_FROM_EMAIL.

module.exports.config = { maxDuration: 30 };

const FALLBACK_SHEET = 'https://script.google.com/macros/s/AKfycbwGjO_HZRxeSJSiUBpVd_Xv6rjkpkSgrllQUZex1o0mgFiTvW4IHC7CjH0hGaKR1hCacg/exec';

// Fields we accept, per lead type. Anything else is ignored.
const FIELDS = {
  ideaforge: ['sector', 'name', 'email', 'phone', 'country', 'ideaName', 'problem', 'customer', 'stage', 'need', 'extra'],
  waitlist: ['name', 'email', 'product'],
};

const LABELS = {
  ideaName: 'Idea', problem: 'Problem it solves', customer: 'Who it is for',
  stage: 'Stage', need: 'What they need', extra: 'Anything else',
};

function clean(v, max) {
  return String(v == null ? '' : v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').slice(0, max).trim();
}

module.exports = async (req, res) => {
  if (req.method === 'GET') {
    res.status(200).json({
      configured: true,
      sheet: !!(process.env.SHEET_WEBHOOK_URL || FALLBACK_SHEET),
      email: !!(process.env.RESEND_API_KEY && (process.env.LEAD_NOTIFY_EMAIL || process.env.SUPPORT_NOTIFY_EMAIL)),
    });
    return;
  }
  if (req.method !== 'POST') { res.status(405).json({ ok: false, error: 'Method not allowed.' }); return; }

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (_) { body = {}; } }
  body = body || {};

  const type = FIELDS[body.type] ? body.type : 'ideaforge';
  const lead = {};
  FIELDS[type].forEach((k) => { lead[k] = clean(body[k], k === 'name' || k === 'email' ? 200 : 4000); });

  // The only hard requirements — everything else is the form's business.
  if (!lead.name || !lead.email) { res.status(400).json({ ok: false, error: 'Please give your name and email.' }); return; }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lead.email)) { res.status(400).json({ ok: false, error: 'That email address does not look right.' }); return; }

  const stamp = new Date().toISOString();

  // ---- 1) Apps Script / Google Sheet (form-encoded, as doPost expects) ----
  let sheetOk = false, sheetStatus = null;
  const sheetUrl = process.env.SHEET_WEBHOOK_URL || FALLBACK_SHEET;
  try {
    const form = new URLSearchParams();
    form.set('type', type);
    Object.keys(lead).forEach((k) => form.set(k, lead[k]));
    form.set('date', stamp);
    const r = await fetch(sheetUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
      redirect: 'follow',          // Apps Script 302s to script.googleusercontent.com
    });
    sheetStatus = r.status;
    // A 200 is not proof. Apps Script answers with {"status":"success"} when it
    // has actually written the row, so require that rather than trusting the
    // HTTP code — otherwise a script that errors internally still reads as OK.
    let bodyText = '';
    try { bodyText = (await r.text()).slice(0, 500); } catch (_) {}
    sheetOk = r.ok && /"status"\s*:\s*"success"/i.test(bodyText);
    if (r.ok && !sheetOk) sheetStatus = `200 but unexpected reply: ${bodyText.slice(0, 120) || '(empty)'}`;
  } catch (e) {
    sheetStatus = 'network error';
  }

  // ---- 2) Email backstop (Resend) ----
  let mailOk = false;
  const rk = process.env.RESEND_API_KEY;
  const to = (process.env.LEAD_NOTIFY_EMAIL || process.env.SUPPORT_NOTIFY_EMAIL || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (rk && to.length) {
    const title = type === 'waitlist'
      ? `Waitlist — ${lead.product || 'product'} — ${lead.name}`
      : `Enquiry${lead.sector ? ' — ' + lead.sector : ''} — ${lead.name}`;
    let text = `NEW LEAD (${type})\n\nName: ${lead.name}\nEmail: ${lead.email}\n`;
    if (lead.sector) text += `Sector: ${lead.sector}\n`;
    if (lead.phone) text += `Phone: ${lead.phone}\n`;
    if (lead.country) text += `Country: ${lead.country}\n`;
    if (lead.product) text += `Product: ${lead.product}\n`;
    Object.keys(LABELS).forEach((k) => { if (lead[k]) text += `\n${LABELS[k]}:\n${lead[k]}\n`; });
    text += `\nReceived: ${stamp}\n`;
    text += sheetOk
      ? `\nAlso saved to the Google Sheet.`
      : `\n⚠ The Google Sheet did NOT accept this lead (${sheetStatus}). This email is the only copy — save it.`;
    try {
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${rk}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: process.env.SUPPORT_FROM_EMAIL || 'CPC Direct Leads <onboarding@resend.dev>',
          to,
          subject: title,
          reply_to: lead.email,
          text,
        }),
      });
      mailOk = r.ok;
    } catch (_) {}
  }

  if (!sheetOk && !mailOk) {
    res.status(502).json({ ok: false, sheet: false, email: false, error: 'We could not save your details just now. Please try again, or email questions@cpc-direct.com.' });
    return;
  }
  res.status(200).json({ ok: true, sheet: sheetOk, email: mailOk });
};

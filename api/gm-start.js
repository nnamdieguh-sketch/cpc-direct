// Called once when an applicant opens the GM questions. Notes the time and the
// device (see _gm-devices.js). It always gives the same answer, so nobody can use
// it to find out whether someone has applied.
const { recordStart } = require('./_gm-devices.js');

module.exports = async (req, res) => {
  if (req.method !== 'POST') { res.status(405).json({ ok: false }); return; }
  let origin = '';
  try { origin = new URL(req.headers.origin || '').host; } catch (_) {}
  if (!origin || origin !== req.headers.host) { res.status(403).json({ ok: false }); return; }
  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (_) { body = {}; } }
  body = body || {};
  try {
    const ok = await recordStart(String(body.contact || '').slice(0, 160), String(body.name || '').slice(0, 120), body.device, req.headers['user-agent']);
    if (!ok) console.error('gm-start: not recorded');
  } catch (_) { console.error('gm-start: not recorded'); }
  res.status(200).json({ ok: true });
};

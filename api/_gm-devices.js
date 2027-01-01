// Which devices opened the GM questions, and when. Shared by gm-start.js (writes
// one record when the questions are opened) and gm-apply.js (reads them when the
// application arrives, so the founder's email can show time taken and devices).
//
// Records live in Mission Control's private database (gm_starts), written and
// read by the same courier login as support-ticket.js. The contact detail is
// never stored: only a keyed hash of it, which is enough to match two devices.
// Env: VITE_MC_REPORTER_PW or MC_REPORTER_PW. Everything here fails quietly:
// an applicant is never blocked because this record couldn't be made.
const crypto = require('crypto');

const MC = { apiKey: 'AIzaSyC4Nvccvaj5AhOMU64oW5R0L-T67Q-1OLw', projectId: 'mission-control-cbe50' };
const DOCS = `projects/${MC.projectId}/databases/(default)/documents`;
const API = `https://firestore.googleapis.com/v1/${DOCS}`;

function courier() {
  return {
    email: process.env.VITE_MC_REPORTER_EMAIL || process.env.MC_REPORTER_EMAIL || 'apps-reporter@cpc-direct.com',
    password: process.env.VITE_MC_REPORTER_PW || process.env.MC_REPORTER_PW || '',
  };
}

const quick = () => ({ signal: AbortSignal.timeout(6000) });

async function signIn() {
  const { email, password } = courier();
  if (!password) return null;
  const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${MC.apiKey}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, returnSecureToken: true }), ...quick(),
  });
  const a = await r.json();
  return (a && a.idToken) || null;
}

// The same person types +234 803…, 0803… or a capital letter: treat them alike.
function whoIs(contact) {
  const c = String(contact || '').trim().toLowerCase();
  const digits = c.replace(/\D/g, '');
  const key = c.includes('@') ? c.replace(/\s/g, '') : (digits.length >= 7 ? digits.slice(-10) : '');
  if (!key) return '';
  return crypto.createHmac('sha256', courier().password || 'none').update('gm:' + key).digest('hex').slice(0, 32);
}

const goodDevice = (d) => (/^[a-f0-9]{32}$/.test(String(d || '')) ? String(d) : '');

// "Android phone, Chrome": enough for a person to recognise, nothing more.
function kindOf(ua) {
  const u = String(ua || '');
  const dev = /iPhone/.test(u) ? 'iPhone' : /iPad/.test(u) ? 'iPad'
    : /Android/.test(u) ? (/Mobile/.test(u) ? 'Android phone' : 'Android tablet')
      : /CrOS/.test(u) ? 'Chromebook' : /Windows/.test(u) ? 'Windows computer'
        : /Macintosh/.test(u) ? 'Mac' : /Linux/.test(u) ? 'Linux computer' : 'Unknown device';
  const br = /Edg/.test(u) ? 'Edge' : /OPR|Opera/.test(u) ? 'Opera' : /SamsungBrowser/.test(u) ? 'Samsung browser'
    : /Firefox|FxiOS/.test(u) ? 'Firefox' : /Chrome|CriOS/.test(u) ? 'Chrome' : /Safari/.test(u) ? 'Safari' : 'unknown browser';
  return `${dev}, ${br}`;
}

// One record per person per device. A second visit from the same device changes nothing.
async function recordStart(contact, device, ua) {
  const who = whoIs(contact), dev = goodDevice(device);
  if (!who || !dev) return false;
  const token = await signIn();
  if (!token) return false;
  const r = await fetch(`${API}:commit`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ writes: [{
      update: {
        name: `${DOCS}/gm_starts/${who}_${dev}`,
        fields: { who: { stringValue: who }, device: { stringValue: dev }, kind: { stringValue: kindOf(ua) } },
      },
      currentDocument: { exists: false },
      updateTransforms: [{ fieldPath: 'startedAt', setToServerValue: 'REQUEST_TIME' }],
    }] }), ...quick(),
  });
  return r.ok || r.status === 409;
}

// Every device that opened the questions for this person, oldest first. null = couldn't check.
async function devicesFor(contacts) {
  const whos = [...new Set(contacts.map(whoIs).filter(Boolean))];
  if (!whos.length) return null;
  const token = await signIn();
  if (!token) return null;
  const r = await fetch(`${API}:runQuery`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ structuredQuery: {
      from: [{ collectionId: 'gm_starts' }],
      where: { fieldFilter: { field: { fieldPath: 'who' }, op: 'IN', value: { arrayValue: { values: whos.map((w) => ({ stringValue: w })) } } } },
      limit: 50,
    } }), ...quick(),
  });
  if (!r.ok) return null;
  const byDevice = {};
  (await r.json()).forEach((x) => {
    const f = x.document && x.document.fields;
    if (!f || !f.startedAt) return;
    const d = { device: f.device.stringValue, kind: f.kind.stringValue, at: Date.parse(f.startedAt.timestampValue) };
    if (!byDevice[d.device] || d.at < byDevice[d.device].at) byDevice[d.device] = d;
  });
  return Object.values(byDevice).sort((a, b) => a.at - b.at);
}

module.exports = { recordStart, devicesFor, whoIs, kindOf, goodDevice };

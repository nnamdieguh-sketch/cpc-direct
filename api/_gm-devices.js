// Which devices opened the GM questions, and when. Shared by gm-start.js (writes
// one record when the questions are opened) and gm-apply.js (reads them when the
// application arrives, so the founder's email can show time taken and devices).
//
// Records live in Mission Control's private database (gm_starts), written and
// read by the same courier login as support-ticket.js. The name and contact
// detail are never stored: only keyed hashes, which are enough to match two devices.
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

// Each word of the name, hashed on its own, so "Ngozi Okafor", "OKAFOR Ngozi" and
// "Mrs Ngozi A. Okafor" can be seen as the same name.
const TITLES = new Set(['mr', 'mrs', 'ms', 'miss', 'dr', 'chief', 'engr', 'barr', 'prof', 'alhaji', 'alhaja', 'hajia', 'hajiya', 'pastor', 'rev', 'sir', 'madam']);
function nameWords(name) {
  const words = String(name || '').normalize('NFD').replace(/[\u0300-\u036f'’`]/g, '').toLowerCase()
    .split(/[^a-z]+/).filter((w) => w.length > 1 && !TITLES.has(w));
  return [...new Set(words)].slice(0, 6)
    .map((w) => crypto.createHmac('sha256', courier().password || 'none').update('gm-name:' + w).digest('hex').slice(0, 16));
}
// Two names in common, or the same single name when that is all either one gave.
function sameName(a, b) {
  const both = a.filter((w) => b.includes(w)).length;
  return both >= 2 || (both === 1 && a.length === 1 && b.length === 1);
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
async function recordStart(contact, name, device, ua) {
  const who = whoIs(contact), dev = goodDevice(device);
  if (!who || !dev) return false;
  const token = await signIn();
  if (!token) return false;
  const r = await fetch(`${API}:commit`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ writes: [{
      update: {
        name: `${DOCS}/gm_starts/${who}_${dev}`,
        fields: { who: { stringValue: who }, device: { stringValue: dev }, kind: { stringValue: kindOf(ua) },
          names: { arrayValue: { values: nameWords(name).map((w) => ({ stringValue: w })) } } },
      },
      currentDocument: { exists: false },
      updateTransforms: [{ fieldPath: 'startedAt', setToServerValue: 'REQUEST_TIME' }],
    }] }), ...quick(),
  });
  return r.ok || r.status === 409;
}

// Every device that opened the questions for this person, oldest first. null = couldn't check.
// by: 'contact' when the contact detail matches, 'name' when only the name does.
async function devicesFor(contacts, names) {
  const whos = [...new Set(contacts.map(whoIs).filter(Boolean))];
  const people = names.map(nameWords).filter((n) => n.length);
  const words = [...new Set(people.flat())];
  if (!whos.length && !words.length) return null;
  const token = await signIn();
  if (!token) return null;
  const find = async (field, op, values) => {
    if (!values.length) return [];
    const r = await fetch(`${API}:runQuery`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ structuredQuery: {
        from: [{ collectionId: 'gm_starts' }],
        where: { fieldFilter: { field: { fieldPath: field }, op, value: { arrayValue: { values: values.map((v) => ({ stringValue: v })) } } } },
        limit: 500,
      } }), ...quick(),
    });
    if (!r.ok) throw new Error('query');
    return (await r.json()).map((x) => x.document && x.document.fields).filter((f) => f && f.startedAt);
  };
  const [byContact, byName] = await Promise.all([find('who', 'IN', whos), find('names', 'ARRAY_CONTAINS_ANY', words)]);
  const found = {};
  const add = (f, by) => {
    const d = { device: f.device.stringValue, kind: f.kind.stringValue, at: Date.parse(f.startedAt.timestampValue), by };
    const old = found[d.device];
    if (!old) found[d.device] = d;
    else if (old.by === by) old.at = Math.min(old.at, d.at);
  };
  byContact.forEach((f) => add(f, 'contact'));
  byName.forEach((f) => {
    const theirs = ((f.names.arrayValue || {}).values || []).map((v) => v.stringValue);
    if (people.some((n) => sameName(n, theirs))) add(f, 'name');
  });
  return Object.values(found).sort((a, b) => a.at - b.at);
}

module.exports = { recordStart, devicesFor, nameWords, sameName, kindOf, goodDevice };

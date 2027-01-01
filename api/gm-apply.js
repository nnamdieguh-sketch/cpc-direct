// General Manager application intake for CPC Direct.
// Everything happens on the site: the page collects the candidate's details,
// written answers and an in-browser voice recording, then this function runs an
// automated first-pass review on the written answers and emails the founder the
// full submission — with a verdict and the voice clip attached. Server-side
// only (Vercel). Reuses ANTHROPIC_API_KEY + RESEND_API_KEY. Fails safe.
//
// The verdict is computed here from the scored dimensions (deterministic), NOT
// taken from the model's own say-so — so it always tracks the scores.
//
// POST { name, age, location, contact, links, finance, fibrex, x1/x_recent/x_excite/
//        x_forward/x3/x_news/x_news_take, s1..s3, q2..q6, q8, audio(base64), cv(base64) } -> { ok }
// GET  -> { configured }
//
// Env: MC_REPORTER_PW (time and devices), ANTHROPIC_API_KEY (review), RESEND_API_KEY + GM_NOTIFY_EMAIL
//      (or SUPPORT_NOTIFY_EMAIL) for the email, optional SUPPORT_FROM_EMAIL.

module.exports.config = { maxDuration: 60 };

const { devicesFor, goodDevice, kindOf } = require('./_gm-devices.js');

const MODEL = 'claude-opus-4-8'; // deep first-pass; hiring is low-volume, high-stakes

const RUBRIC = `You are the automated first-pass reviewer for the General Manager role at CPC Direct in Abuja, Nigeria. CPC Direct builds and runs its own apps (Taxplify, Legaltice, Native Platter, DidiCommune), builds for other businesses, and works with Access Emerging Markets. The General Manager runs all of it from home with a small team and good software, aims to cover costs by month 6 and make a profit by month 9, and is the face of the company.

WHO WE ARE LOOKING FOR: a SIMPLIFIER first, and a DREAMER. Someone who takes something complicated and makes it so plain that a market trader gets it at once, and who can picture how separate apps come together to solve one person's real problems. They must also finish things and understand money, at least at a basic level. Accounting experience is a plus, never a requirement.

Score the WRITTEN answers only. A separate voice recording is marked by a person: do NOT comment on speech or accent. Score each dimension 1-10 and be FAIR and encouraging: 5 is acceptable, 6-7 good, 8 very good, 9-10 outstanding. Only an empty, off-topic or generic answer scores 1-3.
SHORT IS NOT A FAULT: the answer boxes are small on purpose (300 to 600 characters), so nobody can say everything. Reward people who say a lot in few words, and never complain that an answer is brief. Plain words, small mistakes and lack of experience must never cost marks. We ask for plain English: a little Pidgin neither gains nor loses marks. Business jargon, buzzwords and academic padding DO cost marks under Simplicity, however polished. The "about you" answers are context only.

- Simplicity: the heaviest mark. Would the woman in Wuse Market understand the first answer straight away, and could she repeat it to a friend? Does it say what the apps do FOR her rather than what the company is? Is it still accurate? Is the "Cut it" answer a real simplification, with a reason that starts from the user? Is the rest of the application plain and easy to follow? (Explain it, Cut it, Tell a friend, and all)
- Vision: can they SEE it? Is the person in the story real and specific, and do the apps work together around that person's week rather than being listed one by one? Are the ideas original and useful, even if unfinished? A bold idea that fits beats a safe common one. (Picture it, Cut it, Your first 90 days)
- Commercial: on the break-even question, do they see that only N200,000 of each N500,000 sale is left after delivery? One sale a month only covers the costs; profit starts with the second. Accept "one" or "two" when the reasoning is sound, and value the reasoning over the number. Are their improvements concrete? (Do the sums)
- Ownership: would they drive and FINISH things with nobody watching? The month-four answer is the tell: do they act, choose and decide, or wait? Dreaming without doing scores low here. (You are in charge, You worked it out yourself)
- Strategy: is the 90-day plan clear and realistic, and do they say what they would leave for later? (Your first 90 days)
- Learning: a specific tool they really taught themselves, and how. Specific and modest beats a list of names. Mark down any sign of someone who thinks they know it all. (Something new you learned)
- Drive: curiosity and working things out without instructions. (You worked it out yourself)

Then judge AUTHENTICITY: whether this reads like the candidate's own work. Candidates have 48 hours, and we ASK them to take a full day to think away from the form. So a long time is normal, and so is pasting in notes they wrote elsewhere: neither is a concern by itself, and neither is finishing quickly. Real concerns are in the words: generic essay-speak that never touches THIS business, or answers that contradict each other. Say plainly if nothing concerns you; most applicants are honest.

Finally write two sharp, simple questions the founder should ask this person live. At least one must ask them to make something simpler on the spot.

Write the notes in plain, short sentences with no jargon. Call each answer by its name, for example "Tell a friend". Never use codes or numbers for the questions.

Reply in EXACTLY this plain-text format, nothing else, no markdown, no verdict line:
SCORES: Simplicity _/10 · Vision _/10 · Commercial _/10 · Ownership _/10 · Strategy _/10 · Learning _/10 · Drive _/10
NOTES: <2-3 candid sentences on the strongest and weakest parts>
AUTHENTICITY: <one line — either "nothing of concern" or the specific thing that gives you pause>
ASK LIVE:
1) <question>
2) <question>`;

async function review(app) {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return null;
  const content = `Candidate: ${app.name || '—'} (${app.location || '—'})
Contact: ${app.contact || '—'} · Links: ${app.links || '—'}
Accounting or finance background: ${app.finance || '—'}

A LITTLE ABOUT THEM (context only, do not score — use to shape the live questions):
Draws them to the role: ${app.x1 || '—'}
This past year (study/work, formal or not) + what they like/dislike: ${app.x_recent || '—'}
Excites them beyond money: ${app.x_excite || '—'}
Looking forward to: ${app.x_forward || '—'}
Proud of (not on a CV): ${app.x3 || '—'}
Latest Nigerian news that caught their eye: ${app.x_news || '—'}
Their take on it (if it touches our space): ${app.x_news_take || '—'}

WRITTEN TASK (score this):
Explain it — CPC Direct, to a woman who sells tomatoes in Wuse Market (two or three short sentences, 300 characters at most):
${app.s1 || '—'}

Picture it — One week in one Nigerian's life, with the apps working together:
${app.s2 || '—'}

Cut it — What they would remove, join together or rename, and why:
${app.s3 || '—'}

Your first 90 days — path to profit (target: break even by month 6, profit by month 9):
${app.q2 || '—'}

You worked it out yourself — A time they figured something out alone or led without a playbook:
${app.q3 || '—'}

Do the sums — Break-even (sells for N500,000, costs N300,000 to deliver, N200,000/month overhead — how many a month before a profit, and what would they change?):
${app.q4 || '—'}

You are in charge — Month four, sales behind plan, founder unreachable for two weeks — what do they get on with?:
${app.q5 || '—'}

Tell a friend — Telling a friend in Abuja about something they love (persuasion in their own voice):
${app.q6 || '—'}

Something new you learned — The last new tool they taught themselves, and how they went about learning it:
${app.q8 || '—'}

COMPLETION SIGNALS (context for AUTHENTICITY only — never score these):
Time from starting to sending, including breaks: ${howLong(app.minutes)}
Fields pasted into rather than typed: ${app.pastedList || 'none detected'}`;
  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({
        model: MODEL, max_tokens: 700,
        system: [{ type: 'text', text: RUBRIC, cache_control: { type: 'ephemeral' } }],
        messages: [{ role: 'user', content }],
      }),
    });
    const d = await r.json();
    return (d && d.content && d.content[0] && d.content[0].text) || null;
  } catch (_) { return null; }
}

// Pull the scores out of the model text and derive the verdict ourselves,
// so a low-scoring application can never come back "ADVANCE".
function scoreOf(txt, label) {
  const m = txt.match(new RegExp(label + '[^0-9]{0,6}([0-9]{1,2})', 'i'));
  if (!m) return null;
  const n = parseInt(m[1], 10);
  return isNaN(n) ? null : Math.max(0, Math.min(10, n));
}
// The written mark is out of 60: simplicity 20, vision 15, money and ownership
// 7.5 each, the rest 10. The other 40 belong to the voice recording, which a
// person marks. Someone must be simple, and at least sound on money and on
// finishing things, before the suggestion is ADVANCE.
const WEIGHTS = { Simplicity: 4, Vision: 3, Commercial: 1.5, Ownership: 1.5, Strategy: 1, Learning: 0.5, Drive: 0.5 };
// People have 48 hours, so show hours, not minutes.
function howLong(m) {
  if (m === null) return 'unknown';
  if (m < 90) return m + ' minutes';
  return Math.round(m / 60) + ' hours';
}

// Time taken and devices, for the founder's email only. Uses the first time any of
// their devices opened the questions, so starting again elsewhere doesn't reset it.
// A match on the name alone is shown but doesn't change the time, because two
// different applicants can share a name.
const LIMIT_MIN = 49 * 60; // 48 hours plus the last hour the page allows
function wat(ms) {
  return new Date(ms).toLocaleString('en-GB', { timeZone: 'Africa/Lagos', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true });
}
function timing(list, mine, ownMinutes, now) {
  const mins = (d) => Math.round((now - d.at) / 60000);
  const sure = (list || []).filter((d) => d.by === 'contact' || d.device === mine.device);
  const maybe = (list || []).filter((d) => !sure.includes(d));
  const took = Math.max(sure.length ? mins(sure[0]) : -1, ownMinutes === null ? -1 : ownMinutes);
  const over = took > LIMIT_MIN;
  let t = `TIME TAKEN: ${took < 0 ? 'unknown' : howLong(took)}${over ? ' (MORE THAN THE 48 HOURS ALLOWED)' : ''}\n`;
  if (took >= 0) t += `Opened the questions: ${wat(now - took * 60000)}. Sent: ${wat(now)} (Nigerian time)\n`;
  if (!list) return { text: t + `DEVICES: couldn't be checked this time. Sent from: ${mine.kind}\n\n`, tag: over ? ' — OVER TIME' : '' };
  const all = sure.some((d) => d.device === mine.device) ? sure : sure.concat([{ device: mine.device, kind: mine.kind, at: null }]);
  t += all.length === 1 ? `DEVICES: 1 (${all[0].kind})\n`
    : `DEVICES: ${all.length} (two browsers on one phone or computer also count as two)\n`
      + all.map((d, i) => `  ${i + 1}. ${d.kind}. ${d.at ? 'Opened the questions ' + wat(d.at) : 'Opening time not recorded'}${d.device === mine.device ? '. Sent from this one' : ''}\n`).join('');
  if (maybe.length) {
    t += `SAME NAME, DIFFERENT CONTACT DETAIL: ${maybe.length} other device${maybe.length > 1 ? 's' : ''}\n`
      + maybe.map((d) => `  - ${d.kind}. Opened the questions ${wat(d.at)}\n`).join('')
      + `  This may be the same person, or someone else with the same name. Please ask.`
      + `${mins(maybe[0]) > took ? ` If it is the same person, they took ${howLong(mins(maybe[0]))}.` : ''}\n`;
  }
  const tag = (all.length > 1 ? ` — ${all.length} DEVICES` : '') + (maybe.length ? ' — SAME NAME ON ANOTHER DEVICE' : '') + (over ? ' — OVER TIME' : '');
  return { text: t + '\n', tag };
}

// Look at the file itself, not the name or type the browser gives it.
function kindOfFile(b64) {
  const b = Buffer.from(String(b64).slice(0, 64), 'base64');
  const hex = b.toString('hex'), txt = b.toString('latin1');
  if (txt.startsWith('ID3') || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)) return ['mp3', 'audio/mpeg'];
  if (hex.startsWith('1a45dfa3')) return ['webm', 'audio/webm'];
  if (txt.slice(4, 8) === 'ftyp') return ['m4a', 'audio/mp4'];
  if (txt.startsWith('OggS')) return ['ogg', 'audio/ogg'];
  if (txt.startsWith('%PDF')) return ['pdf', 'application/pdf'];
  if (hex.startsWith('504b0304')) return ['docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'];
  if (hex.startsWith('d0cf11e0')) return ['doc', 'application/msword'];
  return null;
}

function grade(txt) {
  if (!txt) return null;
  const s = {
    Simplicity: scoreOf(txt, 'Simplicity'), Vision: scoreOf(txt, 'Vision'),
    Commercial: scoreOf(txt, 'Commercial'), Ownership: scoreOf(txt, 'Ownership'),
    Strategy: scoreOf(txt, 'Strategy'), Learning: scoreOf(txt, 'Learning'), Drive: scoreOf(txt, 'Drive'),
  };
  const vals = Object.keys(s).map((k) => s[k]).filter((v) => v !== null);
  if (vals.length < 7) return null;
  const avg = Object.keys(WEIGHTS).reduce((a, k) => a + s[k] * WEIGHTS[k], 0) / 12;
  const min = Math.min.apply(null, vals);
  let verdict = 'MAYBE';
  if (avg >= 6 && s.Simplicity >= 6 && s.Commercial >= 5 && s.Ownership >= 5) verdict = 'ADVANCE';
  else if (avg < 4) verdict = 'WEAK';
  return { scores: s, avg: avg.toFixed(1), written: Math.round(avg * 6), min, verdict };
}

module.exports = async (req, res) => {
  if (req.method === 'GET') {
    res.status(200).json({ configured: !!(process.env.ANTHROPIC_API_KEY && process.env.RESEND_API_KEY && (process.env.GM_NOTIFY_EMAIL || process.env.SUPPORT_NOTIFY_EMAIL)) });
    return;
  }
  if (req.method !== 'POST') { res.status(405).json({ ok: false }); return; }

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (_) { body = {}; } }
  body = body || {};
  const app = {
    name: String(body.name || '').slice(0, 120),
    age: String(body.age || '').slice(0, 12),
    location: String(body.location || '').slice(0, 140),
    contact: String(body.contact || '').slice(0, 160),
    links: String(body.links || '').slice(0, 500),
    finance: String(body.finance || '').slice(0, 400),
    fibrex: String(body.fibrex || '').slice(0, 60), // for the founder only, never sent to the reviewer
    x1: String(body.x1 || '').slice(0, 3000),
    x_recent: String(body.x_recent || '').slice(0, 3000),
    x_excite: String(body.x_excite || '').slice(0, 3000),
    x_forward: String(body.x_forward || '').slice(0, 3000),
    x3: String(body.x3 || '').slice(0, 3000),
    x_news: String(body.x_news || '').slice(0, 3000),
    x_news_take: String(body.x_news_take || '').slice(0, 3000),
    s1: String(body.s1 || '').slice(0, 400),
    s2: String(body.s2 || '').slice(0, 3000),
    s3: String(body.s3 || '').slice(0, 2000),
    q2: String(body.q2 || '').slice(0, 5000),
    q3: String(body.q3 || '').slice(0, 5000),
    q4: String(body.q4 || '').slice(0, 4000),
    q5: String(body.q5 || '').slice(0, 4000),
    q6: String(body.q6 || '').slice(0, 4000),
    q8: String(body.q8 || '').slice(0, 4000),
    voicePrompt: String(body.voicePrompt || '').slice(0, 400),
  };
  // Light completion signals (disclosed in the page's terms). A signal for the
  // founder and for the AUTHENTICITY note — never part of the score.
  const sig = (body && typeof body.signals === 'object' && body.signals) || {};
  app.minutes = (typeof sig.minutes === 'number' && isFinite(sig.minutes)) ? Math.max(0, Math.round(sig.minutes)) : null;
  const pastedArr = Array.isArray(sig.pasted) ? sig.pasted.filter((x) => typeof x === 'string').slice(0, 30) : [];
  app.pastedList = pastedArr.length ? pastedArr.join(', ') : '';

  if (!app.name || !app.contact || !app.s1 || !app.q2) { res.status(400).json({ ok: false, error: 'Some answers are missing. If this page has been open for a while, please refresh it and check every question.' }); return; }

  const cv = typeof body.cv === 'string' ? body.cv : '';
  const cvKind = cv ? kindOfFile(cv) : null;
  if (!cv) { res.status(400).json({ ok: false, error: 'Please go back and add your CV. If you can’t see a place for it, refresh this page. Your typed answers are saved.' }); return; }
  if (!cvKind || !['pdf', 'docx', 'doc'].includes(cvKind[0]) || cv.length > 2900000) {
    res.status(400).json({ ok: false, error: 'We couldn’t use your CV file. Please go back, and choose a PDF or Word file up to 2 MB.' }); return;
  }

  const rk = process.env.RESEND_API_KEY;
  const to = (process.env.GM_NOTIFY_EMAIL || process.env.SUPPORT_NOTIFY_EMAIL || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!rk || !to.length) { res.status(200).json({ ok: false, notConfigured: true, error: 'The applications inbox isn’t set up yet.' }); return; }

  const mine = { device: goodDevice(sig.device), kind: kindOf(req.headers && req.headers['user-agent']) };
  const sentAt = Date.now();
  const [raw, list] = await Promise.all([
    review(app),
    devicesFor([app.contact, String(sig.startContact || '').slice(0, 160)], [app.name, String(sig.startName || '').slice(0, 120)]).catch(() => null),
  ]);
  const time = timing(list, mine, app.minutes, sentAt);
  const g = grade(raw);
  const tag = (g ? ' — ' + g.verdict : '') + time.tag;

  let reviewBlock;
  if (g) {
    reviewBlock = `— AUTOMATED FIRST-PASS REVIEW —\n`
      + `Suggestion: ${g.verdict === 'WEAK' ? 'WEAK ON PAPER — listen to the voice before deciding' : g.verdict}\n`
      + `Written answers: ${g.written}/60 (simplicity counts most, then vision)\n`
      + `Voice: ___/40 — you mark this after listening: their ideas /15, simple and easy to follow /15, confidence /10\n`
      + `Scores: ${Object.keys(g.scores).map((k) => `${k} ${g.scores[k]}/10`).join(' · ')}\n\n`
      + `${raw}\n\n`;
  } else if (raw) {
    reviewBlock = `— AUTOMATED FIRST-PASS REVIEW —\n${raw}\n\n(Verdict not computed — scores couldn't be read; judge the notes above.)\n\n`;
  } else {
    reviewBlock = `(Automated first-pass review unavailable for this one — review the answers below directly.)\n\n`;
  }

  const attachments = [];
  const safe = (app.name.replace(/[^a-z0-9]+/gi, '-') || 'candidate').toLowerCase();
  const audioTooBig = !!(body.audio && typeof body.audio === 'string' && body.audio.length >= 3400000);
  if (body.audio && typeof body.audio === 'string' && !audioTooBig) {
    const k = kindOfFile(body.audio) || ['webm', 'audio/webm'];
    attachments.push({ filename: `voice-${safe}.${k[0]}`, content: body.audio, content_type: k[1] });
  }
  const voiceSent = attachments.length > 0;
  attachments.push({ filename: `cv-${safe}.${cvKind[0]}`, content: cv, content_type: cvKind[1] });

  const text = `NEW GENERAL MANAGER APPLICATION\n\n`
    + `MTN FibreX at home: ${app.fibrex || 'not answered'}\nCV: attached\n\n`
    + time.text
    + reviewBlock
    + `— CANDIDATE —\nName: ${app.name}\nAge range: ${app.age || '—'}\nLocation: ${app.location || '—'}\nContact: ${app.contact}\nLinks: ${app.links || '—'}\nAccounting or finance: ${app.finance || '—'}\n\n`
    + `— A LITTLE ABOUT THEM —\nWhat draws them to the role:\n${app.x1 || '—'}\n\nThis past year (study/work + likes/dislikes):\n${app.x_recent || '—'}\n\nExcites them beyond money:\n${app.x_excite || '—'}\n\nLooking forward to:\n${app.x_forward || '—'}\n\nProud of (not on a CV):\n${app.x3 || '—'}\n\nLatest Nigerian news that caught their eye:\n${app.x_news || '—'}\n\nTheir take on it:\n${app.x_news_take || '—'}\n\n`
    + `— MAKE IT SIMPLE —\nExplain it (CPC Direct, to a woman in Wuse Market):\n${app.s1}\n\nPicture it (one week in one Nigerian's life, with our apps):\n${app.s2 || '—'}\n\nCut it (what they would remove, join or rename):\n${app.s3 || '—'}\n\nYour first 90 days:\n${app.q2}\n\n`
    + `— RUNNING THE BUSINESS —\nDo the sums (one sale covers our costs, profit starts with the second):\n${app.q4 || '—'}\n\nYou are in charge (month four, founder unreachable):\n${app.q5 || '—'}\n\nTell a friend (about something they love):\n${app.q6 || '—'}\n\nYou worked it out yourself:\n${app.q3 || '—'}\n\nSomething new you learned:\n${app.q8 || '—'}\n\n`
    + `— HOW IT WAS COMPLETED —\nPasted rather than typed: ${app.pastedList || 'none detected'}\n\n`
    + (voiceSent
        ? `Their voice recording is attached to this email. Tap it to listen.\nThey were asked to say their full name and today's date, then: ${app.voicePrompt || '(prompt not recorded)'}`
        : (audioTooBig
            ? `THEY DID RECORD A VOICE PITCH, but the file was too large to attach. Ask them for it directly — do not read this as a skipped recording.`
            : `No voice pitch was recorded.`));

  // Send as careers@cpc-direct.com. That only works once cpc-direct.com is a
  // verified domain in Resend — until then Resend rejects it, so fall back to
  // the shared sender rather than lose someone's application.
  const FROM_PRIMARY = process.env.SUPPORT_FROM_EMAIL || 'CPC Direct Careers <careers@cpc-direct.com>';
  const FROM_FALLBACK = 'CPC Direct Careers <onboarding@resend.dev>';
  const send = (from) => fetch('https://api.resend.com/emails', {
    method: 'POST', headers: { Authorization: `Bearer ${rk}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from,
      to,
      subject: `GM application — ${app.name}${tag}`,
      reply_to: /@/.test(app.contact) ? app.contact : undefined,
      text,
      attachments,
    }),
  });

  try {
    let r = await send(FROM_PRIMARY);
    let usedFallback = false;
    if (!r.ok && FROM_PRIMARY !== FROM_FALLBACK) {
      r = await send(FROM_FALLBACK);
      usedFallback = r.ok;
    }
    res.status(200).json({ ok: r.ok, fallbackSender: usedFallback });
  } catch (e) {
    res.status(200).json({ ok: false, error: 'Could not submit right now.' });
  }
};

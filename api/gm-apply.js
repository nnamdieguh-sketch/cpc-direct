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
//        x_forward/x3/x_news/x_news_take, q1..q9, audio(base64) } -> { ok }
// GET  -> { configured }
//
// Env: ANTHROPIC_API_KEY (review), RESEND_API_KEY + GM_NOTIFY_EMAIL
//      (or SUPPORT_NOTIFY_EMAIL) for the email, optional SUPPORT_FROM_EMAIL.

module.exports.config = { maxDuration: 60 };

const MODEL = 'claude-opus-4-8'; // deep first-pass; hiring is low-volume, high-stakes

const RUBRIC = `You are the automated first-pass reviewer for the General Manager role at CPC Direct, a digital business-development company based in Abuja, Nigeria (it builds ventures and delivers digital services — automation, product build, advisory — including work with Access Emerging Markets). The General Manager runs the day-to-day of every CPC Direct app and service, aims to break even by month 6 and make a profit by month 9, runs a lean systems-driven operation (much of the routine work is handled by software rather than people), builds a small team behind them, works from home, and is the confident, articulate face of the company. The founder intends to step back over about two years.

This is an important hire, and we do not want to miss someone with real promise. Score the WRITTEN answers only. A separate voice recording lets the founder judge diction — do NOT comment on speech or accent. Score each dimension 1-10 and be FAIR and encouraging: 5 is an acceptable answer, 6-7 is good, 8 is very good, 9-10 is outstanding. Give credit for sound thinking even when it is roughly put, and for original ideas even when they are unfinished. Do not mark down for imperfect English, short answers that make their point, or a lack of formal experience. Only an empty, off-topic or generic answer scores 1-3. The "about you" answers are context only; score the task questions.
- Ideas: how original, useful and practical their ideas are, anywhere in the application. One good idea that fits THIS business is worth more than a list of common ones. This dimension carries the most weight, so read every answer for it. (Q1, Q2, Q4, Q9 and the rest)
- Strategy: clarity and realism of the growth / first-90-days plan, and prioritisation — including what they would deliberately NOT do. (Q2)
- Business: grasp of what a digital business-development company does and where the opportunity is. On the events question, did they clearly go and LOOK at AEM's Events Portal, or answer in generalities that could have been written without opening it? A specific, grounded view — including what worries them — scores well; vague enthusiasm does not. (Q1, Q9)
- Commercial: revenue instinct. On the break-even question, do they reason in MARGIN (only N200,000 of each N500,000 sale is left after delivery) or fixate on the top line? One sale a month only covers the costs; profit starts with the second. Accept "one" or "two" when the reasoning is sound, and value the reasoning over the number. Are their improvement ideas concrete — raise price, cut delivery cost, recurring retainers — or vague ("more marketing")? Does the "tell a friend" answer actually persuade? An accounting or finance background is a plus here, never a requirement. (Q4, Q6)
- Ownership: would they drive things with nobody watching? The month-four answer is the tell — do they act, prioritise and decide, or wait for the founder? On the first hire, they were told nothing about who we would pick, so the choice is entirely theirs — judge the REASONING: is the role they choose the one that would actually unblock this business, and do they have a sensible way to find and judge that person? (Q5, Q7)
- Learning: can they teach themselves, and are they coachable? Look for a specific tool they actually picked up, a real reason for picking it up, and a concrete account of HOW they learned it. Reward curiosity, resourcefulness and comfort with software. Someone modest and specific scores well; someone who name-drops tools without saying what they did with them does not. Penalise any hint that they already know everything and would be hard to teach — this person will be trained. (Q8)
- Writing: clarity, structure and professionalism of their written English.
- Drive: initiative, curiosity and evidence of figuring things out or leading without a playbook. (Q3)

Then judge AUTHENTICITY — whether this reads like the candidate's own work. You are given light signals: how long they spent on the form and which fields were pasted into rather than typed. Weigh them sensibly: pasting one link or re-pasting their own draft means nothing, and a slow, thoughtful applicant is a good sign, not a suspicious one. Real concerns look like generic essay-speak that never touches the specifics of THIS business, answers that contradict each other, polish that does not match the rest of the application, or several long answers pasted in within a very short total time. Say plainly if nothing concerns you — most applicants are honest.

Finally write two sharp, specific questions the founder should ask this person live.

Reply in EXACTLY this plain-text format, nothing else, no markdown, no verdict line:
SCORES: Ideas _/10 · Strategy _/10 · Business _/10 · Commercial _/10 · Ownership _/10 · Learning _/10 · Writing _/10 · Drive _/10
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
Q1 — What CPC Direct does (apps and services) + the biggest opportunity to grow it:
${app.q1 || '—'}

Q2 — First 90 days / path to profit (target: break even by month 6, profit by month 9):
${app.q2 || '—'}

Q3 — A time they figured something out alone or led without a playbook:
${app.q3 || '—'}

Q4 — Break-even (sells for N500,000, costs N300,000 to deliver, N200,000/month overhead — how many a month before a profit, and what would they change?):
${app.q4 || '—'}

Q5 — Month four, sales behind plan, founder unreachable for two weeks — what do they get on with?:
${app.q5 || '—'}

Q6 — Telling a friend in Abuja about something they love (persuasion in their own voice):
${app.q6 || '—'}

Q7 — Their first hire — what role, and how they would find and choose them:
${app.q7 || '—'}

Q8 — The last new tool they taught themselves, and how they went about learning it:
${app.q8 || '—'}

Q9 — Running trade shows and events online (after looking at AEM's Events Portal): the opportunity, and what worries them:
${app.q9 || '—'}

COMPLETION SIGNALS (context for AUTHENTICITY only — never score these):
Time spent on the form: ${app.minutes === null ? 'unknown' : app.minutes + ' minutes'}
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

// Pull the four scores out of the model text and derive the verdict ourselves,
// so a low-scoring application can never come back "ADVANCE".
function scoreOf(txt, label) {
  const m = txt.match(new RegExp(label + '[^0-9]{0,6}([0-9]{1,2})', 'i'));
  if (!m) return null;
  const n = parseInt(m[1], 10);
  return isNaN(n) ? null : Math.max(0, Math.min(10, n));
}
// The written mark is out of 60, with ideas counting most. The other 40 belong
// to the voice recording, which a person marks after listening. The bar is
// lenient, but someone with neither ideas nor money sense is not sent forward.
const WEIGHTS = { Ideas: 4, Commercial: 2, Ownership: 2, Strategy: 1, Business: 1, Learning: 1, Writing: 0.5, Drive: 0.5 };
function grade(txt) {
  if (!txt) return null;
  const s = {
    Ideas: scoreOf(txt, 'Ideas'),
    Strategy: scoreOf(txt, 'Strategy'), Business: scoreOf(txt, 'Business'),
    Commercial: scoreOf(txt, 'Commercial'), Ownership: scoreOf(txt, 'Ownership'),
    Learning: scoreOf(txt, 'Learning'), Writing: scoreOf(txt, 'Writing'), Drive: scoreOf(txt, 'Drive'),
  };
  const vals = Object.keys(s).map((k) => s[k]).filter((v) => v !== null);
  if (vals.length < 8) return null;
  const avg = Object.keys(WEIGHTS).reduce((a, k) => a + s[k] * WEIGHTS[k], 0) / 12;
  const min = Math.min.apply(null, vals);
  let verdict = 'MAYBE';
  if (avg >= 6 && s.Ideas >= 6 && s.Commercial >= 5) verdict = 'ADVANCE';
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
    q1: String(body.q1 || '').slice(0, 5000),
    q2: String(body.q2 || '').slice(0, 5000),
    q3: String(body.q3 || '').slice(0, 5000),
    q4: String(body.q4 || '').slice(0, 4000),
    q5: String(body.q5 || '').slice(0, 4000),
    q6: String(body.q6 || '').slice(0, 4000),
    q7: String(body.q7 || '').slice(0, 4000),
    q8: String(body.q8 || '').slice(0, 4000),
    q9: String(body.q9 || '').slice(0, 4000),
    voicePrompt: String(body.voicePrompt || '').slice(0, 400),
  };
  // Light completion signals (disclosed in the page's terms). A signal for the
  // founder and for the AUTHENTICITY note — never part of the score.
  const sig = (body && typeof body.signals === 'object' && body.signals) || {};
  app.minutes = (typeof sig.minutes === 'number' && isFinite(sig.minutes)) ? Math.max(0, Math.round(sig.minutes)) : null;
  const pastedArr = Array.isArray(sig.pasted) ? sig.pasted.filter((x) => typeof x === 'string').slice(0, 30) : [];
  app.pastedList = pastedArr.length ? pastedArr.join(', ') : '';
  // Hard flag: several long answers pasted in, in implausibly little time.
  const taskPasted = pastedArr.filter((f) => /^(q[1-8])$/.test(f)).length;
  app.rushFlag = (app.minutes !== null && app.minutes < 8 && taskPasted >= 3);

  if (!app.name || !app.contact || !app.q1 || !app.q2) { res.status(400).json({ ok: false, error: 'Missing required fields.' }); return; }

  const rk = process.env.RESEND_API_KEY;
  const to = (process.env.GM_NOTIFY_EMAIL || process.env.SUPPORT_NOTIFY_EMAIL || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!rk || !to.length) { res.status(200).json({ ok: false, notConfigured: true, error: 'The applications inbox isn’t set up yet.' }); return; }

  const raw = await review(app);
  const g = grade(raw);
  if (g && app.rushFlag && g.verdict === 'ADVANCE') { g.verdict = 'MAYBE'; g.downgraded = true; }
  const tag = g ? ' — ' + g.verdict : '';

  let reviewBlock;
  if (g) {
    reviewBlock = `— AUTOMATED FIRST-PASS REVIEW —\n`
      + `Suggestion: ${g.verdict === 'WEAK' ? 'WEAK ON PAPER — listen to the voice before deciding' : g.verdict}\n`
      + `Written answers: ${g.written}/60 (ideas count most)\n`
      + `Voice: ___/40 — you mark this after listening: their ideas /15, clear speech /15, confidence /10\n`
      + `Scores: Ideas ${g.scores.Ideas}/10 · Strategy ${g.scores.Strategy}/10 · Business ${g.scores.Business}/10 · Commercial ${g.scores.Commercial}/10 · Ownership ${g.scores.Ownership}/10 · Learning ${g.scores.Learning}/10 · Writing ${g.scores.Writing}/10 · Drive ${g.scores.Drive}/10\n\n`
      + `${raw}\n\n`
      + (g.downgraded ? `[Held back from ADVANCE: several long answers were pasted in within a very short time. Scores were strong — worth a look, but verify it is their own work.]\n\n` : '');
  } else if (raw) {
    reviewBlock = `— AUTOMATED FIRST-PASS REVIEW —\n${raw}\n\n(Verdict not computed — scores couldn't be read; judge the notes above.)\n\n`;
  } else {
    reviewBlock = `(Automated first-pass review unavailable for this one — review the answers below directly.)\n\n`;
  }

  const attachments = [];
  const audioTooBig = !!(body.audio && typeof body.audio === 'string' && body.audio.length >= 3400000);
  if (body.audio && typeof body.audio === 'string' && !audioTooBig) {
    const safe = (app.name.replace(/[^a-z0-9]+/gi, '-') || 'candidate').toLowerCase();
    attachments.push({ filename: 'voice-pitch-' + safe + '.webm', content: body.audio });
  }

  const text = `NEW GENERAL MANAGER APPLICATION\n\n`
    + `MTN FibreX at home: ${app.fibrex || 'not answered'}\n\n`
    + reviewBlock
    + `— CANDIDATE —\nName: ${app.name}\nAge range: ${app.age || '—'}\nLocation: ${app.location || '—'}\nContact: ${app.contact}\nLinks: ${app.links || '—'}\nAccounting or finance: ${app.finance || '—'}\n\n`
    + `— A LITTLE ABOUT THEM —\nWhat draws them to the role:\n${app.x1 || '—'}\n\nThis past year (study/work + likes/dislikes):\n${app.x_recent || '—'}\n\nExcites them beyond money:\n${app.x_excite || '—'}\n\nLooking forward to:\n${app.x_forward || '—'}\n\nProud of (not on a CV):\n${app.x3 || '—'}\n\nLatest Nigerian news that caught their eye:\n${app.x_news || '—'}\n\nTheir take on it:\n${app.x_news_take || '—'}\n\n`
    + `— WRITTEN TASK —\nQ1 (CPC Direct + opportunity):\n${app.q1}\n\nQ2 (first 90 days / path to profit):\n${app.q2}\n\nQ3 (figured-it-out / led-without-a-playbook):\n${app.q3 || '—'}\n\nQ4 (events online — did they actually look at the Events Portal?):\n${app.q9 || '—'}\n\n`
    + `— RUNNING THE BUSINESS —\nBreak-even (one sale covers the costs, profit starts with the second; look for margin thinking):\n${app.q4 || '—'}\n\nMonth four, founder unreachable:\n${app.q5 || '—'}\n\nTelling a friend about something they love:\n${app.q6 || '—'}\n\nTheir first hire:\n${app.q7 || '—'}\n\nLast tool they taught themselves:\n${app.q8 || '—'}\n\n`
    + `— HOW IT WAS COMPLETED —\nTime on the form: ${app.minutes === null ? 'unknown' : app.minutes + ' minutes'}\nPasted rather than typed: ${app.pastedList || 'none detected'}\n\n`
    + (attachments.length
        ? `A voice pitch is attached to this email.\nThey were asked to say their full name and today's date, then: ${app.voicePrompt || '(prompt not recorded)'}`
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

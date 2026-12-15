import { configured, rpc, stateLoop, el, SHAPES, icon, fmt, imgSize, stripes, store, timeLeft, setupMissing } from './core.js';

const app = document.getElementById('app');
if (!configured) { setupMissing(app); throw new Error('config ontbreekt'); }

// ?preview=1: alleen meekijken (vanuit de bediening), zonder mee te spelen
const PREVIEW = new URLSearchParams(location.search).has('preview');
if (PREVIEW) document.body.classList.add('preview');
let token = PREVIEW ? 'preview' : store('wb.token');
let S = null;              // laatste stand
let viewKey = '';
let local = null;          // { q, choice?, value? } antwoord dat net verstuurd is
let timeUpShown = false;
let goneNote = false;
let payNote = false;       // "betalen lukte nog niet" net aangetikt
let raf = 0;
let holdTimer = 0;
let hideScore = false;      // score even verbergen zolang de telefoon op het scherm wacht         // telefoon wacht even op het grote scherm (podium, connectie)
let leave = false;          // paneel 'Kan je toch niet mee?' staat open
// ?ticket=CODE: ticket dat Bart klaarzette, of dat een collega aan je overdraagt
let claim = (() => {
  const c = new URLSearchParams(location.search).get('ticket');
  return c && !PREVIEW ? { code: c.trim(), info: null } : null;
})();
if (claim) rpc('ticket_info', { p_code: claim.code })
  .then((i) => { claim.info = i; }, () => { claim.info = { ok: false }; })
  .finally(() => { viewKey = ''; render(); });

const loop = stateLoop({
  fetch: () => rpc('get_state', { p_token: PREVIEW ? null : token || null }),
  onState: (s, err) => {
    if (err && !s) return renderOffline();
    if (PREVIEW && s) {
      // meekijken vanaf de bediening: een voorbeeldspeler die het goed had
      s.me = { name: 'Voorbeeld', score: 0, rank: Math.max(1, Math.round((s.players || 2) / 2)), pos: 1 };
      if (s.q && s.reveal) Object.assign(s.me, { answer: { choice: (s.reveal.correct || [0])[0], value: s.reveal.correct_num }, points: 900, score: 900 });
    }
    S = s;
    render();
  },
  intervalFor: (s) => {
    if (!s) return 3000;
    if (s.kind === 'question') return 3000;
    return 4000;
  },
});

/* ---------- helpers ---------- */
function toast(msg) {
  document.querySelector('.toast')?.remove();
  const t = el('div', { class: 'toast', role: 'status', text: msg });
  document.body.append(t);
  setTimeout(() => t.remove(), 3800);
}
function top(s) {
  const me = s?.me;
  return [
    el('header', { class: 'ph-top' },
      el('span', { class: 'who', text: me ? me.name : 'Kerstquiz' }),
      me ? el('span', { class: 'pts', 'data-bind': 'score', text: hideScore ? '…' : `${fmt(me.score)} pt` }) : null),
    stripes(),
  ];
}
function screen(s, ...main) {
  app.replaceChildren(...top(s), el('main', { class: 'ph-main' }, ...main));
}
const center = (...kids) => el('div', { class: 'ph-center' }, ...kids);
// Laat eerst het grote scherm de uitslag vertellen; de telefoon volgt een paar seconden later.
function holdUntil(s, sec, wait, real) {
  const now = (s.elapsed || 0) + (performance.now() - (s._at || performance.now())) / 1000;
  const left = sec - now;
  if (left <= 0) { hideScore = false; return real(s); }
  hideScore = true;
  wait(s);
  const key = viewKey;
  holdTimer = setTimeout(() => { if (viewKey === key) { hideScore = false; real(S); } }, left * 1000);
}
const lookUp = (s, title) => screen(s, center(
  el('h1', { class: 'ph-title', text: title }),
  el('p', { class: 'ph-lead', text: 'Kijk naar het grote scherm.' }),
  el('div', { class: 'dots', 'aria-hidden': 'true' }, el('i'), el('i'), el('i'))));
const playersText = (n) => (n === 1 ? '1 collega doet mee' : `${n} collega's doen mee`);
const playersLine = (s) => el('p', { class: 'muted', 'data-bind': 'players', text: playersText(s.players) });

function keyFor(s) {
  if (!token) return `join:${s?.kind === 'signup' ? `signup:${s.spots.taken >= s.spots.max ? 'full' : 'open'}` : 'quiz'}`;
  if (!s.me) return 'gone';
  const k = s.kind;
  if (k === 'question') {
    const answered = !!s.me.answer || (local && local.q === s.q.idx);
    return `q:${s.step}:${answered ? 1 : 0}`;
  }
  if (k === 'signup') {
    const su = s.me.signup;
    return `s:${su ? su.status + su.pos + (su.paid ? 'p' : '') + (su.paid_self ? 'z' : '') + (su.pay_started ? 'b' : '') + (su.notice || '') + (su.pay_left == null ? '' : 't') + (su.transfer_code || '') + su.full_name : `no${s.me.handed_to || ''}`}:${s.spots.taken >= s.spots.max ? 'full' : 'open'}:${s.spots.waiting ? 'w' : ''}:${JSON.stringify(s.me.links || null)}:${payNote ? 'n' : ''}:${leave ? 'l' : ''}`;
  }
  if (k === 'connection_reveal') return `cr:${s.step}:${JSON.stringify(s.me.conn || null)}`;
  return `${k}:${s.step}`;
}

/* ---------- render ---------- */
function render() {
  if (token && S && !S.me) {
    // speler bestaat niet meer (verwijderd of quiz opnieuw gestart)
    token = store('wb.token', null);
    goneNote = true;
  }
  if (claim) {
    const k = `claim:${claim.info ? claim.info.ok : 'load'}:${S?.me?.signup ? S.me.signup.full_name : ''}`;
    if (k !== viewKey) { viewKey = k; drawClaim(); }
    return;
  }
  const key = keyFor(S);
  if (key !== viewKey) {
    viewKey = key;
    timeUpShown = false;
    cancelAnimationFrame(raf);
    clearTimeout(holdTimer);
    hideScore = false;
    draw();
  } else update();
  updateConn();
}

function update() {
  if (!S) return;
  app.querySelectorAll('[data-bind="players"]').forEach((n) => (n.textContent = playersText(S.players)));
  if (S.me && !hideScore) app.querySelectorAll('[data-bind="score"]').forEach((n) => (n.textContent = `${fmt(S.me.score)} pt`));
  if (S.spots) {
    const t = spotsText(S);
    app.querySelectorAll('[data-bind="left"]').forEach((n) => { n.textContent = t.num; n.classList.toggle('full', t.full); });
    app.querySelectorAll('[data-bind="leftlbl"]').forEach((n) => (n.textContent = t.lead));
    app.querySelectorAll('[data-bind="queue"]').forEach((n) => { n.textContent = t.note; n.hidden = !t.note; });
    paintSeats(app.querySelector('.seatbar'), S.spots);
    app.querySelectorAll('[data-bind="who"]').forEach((n) => fillWho(n, S.signups));
  }
  tickPayTimer();
}

function draw() {
  const s = S;
  if (!token) return s?.kind === 'signup' ? drawSignup(s) : drawJoin(s);
  switch (s.kind) {
    case 'cover': return screen(s, center(
      el('h1', { class: 'ph-title', text: 'Fijne feestdagen!' }),
      el('p', { class: 'ph-lead', text: 'Je doet mee. Kijk naar het grote scherm; zodra de quiz begint, zie je het hier vanzelf.' })));
    case 'lobby': return screen(s, center(
      el('h1', { class: 'ph-title', text: 'Je doet mee!' }),
      el('p', { class: 'ph-lead', text: 'Kijk naar het grote scherm, we beginnen zo.' }),
      playersLine(s)));
    case 'round_intro': return screen(s, center(
      el('h1', { class: 'ph-title', text: s.label }),
      el('p', { class: 'ph-lead', text: s.sub || '' })));
    case 'video': return lookUp(s, 'Kijk mee!');
    case 'question': return drawQuestion(s);
    case 'answer': return drawAnswer(s);
    case 'leaderboard': return drawBoard(s);
    case 'connection': return drawConnCloud(s);
    case 'connection_reveal': return drawConnReveal(s);
    case 'podium': return drawPodium(s);
    case 'announce': return drawAnnounce(s);
    case 'signup': return drawSignup(s);
    default: return screen(s, center(el('p', { text: 'Even geduld…' })));
  }
}

function renderOffline() {
  if (app.querySelector('[data-offline]')) return;
  app.replaceChildren(el('main', { class: 'ph-main', 'data-offline': '' }, center(
    el('h1', { class: 'ph-title', text: 'Verbinden…' }),
    el('p', { class: 'muted', text: 'Geen verbinding met de quiz. Controleer je wifi of 4G; dit scherm probeert het vanzelf opnieuw.' }))));
  viewKey = 'offline';
}

/* ---------- meedoen ---------- */
function drawJoin(s) {
  const input = el('input', { id: 'nm', name: 'nm', maxlength: 24, autocomplete: 'nickname', enterkeyhint: 'go', required: true, value: store('wb.name') || '' });
  const btn = el('button', { class: 'btn', type: 'submit', text: 'Doe mee' });
  const form = el('form', { class: 'field', onsubmit: async (e) => {
    e.preventDefault();
    const name = input.value.trim();
    if (!name) return input.focus();
    btn.disabled = true;
    try {
      const r = await rpc('join_game', { p_name: name });
      token = store('wb.token', r.token);
      store('wb.name', name);
      goneNote = false;
      viewKey = '';
      loop.refresh();
    } catch (err) {
      toast(err.message);
      btn.disabled = false;
    }
  } }, el('label', { for: 'nm', text: 'Hoe heet je?' }), input, btn);

  app.replaceChildren(el('main', { class: 'ph-main' },
    el('div', { class: 'ph-hero' }, el('h1', { text: 'Kerstquiz' }), stripes()),
    goneNote ? el('p', { text: 'Je speelt niet meer mee: de quiz is opnieuw gestart of je naam is weggehaald. Kies een (nieuwe) naam om mee te doen.' }) : null,
    el('p', { class: 'ph-lead', text: 'Twintig vragen, één winnaar. Hoe sneller je het goede antwoord geeft, hoe meer punten.' }),
    form,
    el('p', { class: 'muted', text: 'Een bijnaam mag. De quizmaster kan namen weghalen.' })));
  if (!input.value) setTimeout(() => input.focus(), 200);
}

/* ---------- vraag ---------- */
function drawQuestion(s) {
  const q = s.q;
  const mine = s.me.answer || (local && local.q === q.idx ? local : null);
  const meta = el('div', { class: 'q-meta' },
    el('span', { text: q.practice ? 'Oefenvraag' : `Vraag ${q.num} van ${q.total}` }),
    el('span', { class: 'sec', 'data-bind': 'sec', text: Math.ceil(timeLeft(s)) }));
  const bar = el('div', { class: 'timebar' }, el('div', { 'data-bind': 'bar' }));
  const kids = [meta, bar, el('p', { class: 'q-text', text: q.text })];
  if (q.image) kids.push(el('img', { class: 'q-img', src: imgSize(q.image, 900), alt: '', loading: 'eager' }));
  if (q.video) kids.push(el('p', { class: 'look-up', text: 'Kijk naar het filmpje op het grote scherm.' }));
  else if (q.images?.length) kids.push(el('p', { class: 'look-up', text: "Kijk naar de foto's op het grote scherm." }));

  if (q.kind === 'estimate') {
    if (mine) kids.push(waitBox(`Jouw schatting: ${q.unit ? q.unit + ' ' : ''}${fmt(mine.value)}`));
    else {
      const inp = el('input', { id: 'est', type: 'number', inputmode: 'decimal', step: 'any', min: 0, placeholder: '0', required: true });
      const btn = el('button', { class: 'btn', type: 'submit', text: 'Verstuur schatting' });
      kids.push(el('form', { class: 'field', 'data-answer': '', onsubmit: (e) => {
        e.preventDefault();
        const v = parseFloat(String(inp.value).replace(',', '.'));
        if (!Number.isFinite(v)) return inp.focus();
        send(q.idx, { value: v });
      } }, el('label', { for: 'est', text: 'Jouw schatting' }),
        el('div', { class: 'estimate' }, q.unit ? el('span', { class: 'unit', text: q.unit }) : null, inp), btn));
    }
  } else {
    if (mine) {
      // Gekozen: de gekleurde knoppen verdwijnen, zodat niemand op een ander scherm kan afkijken
      kids.push(el('div', { class: 'picked', 'data-answer': '' },
        el('span', { class: 'lbl', text: 'Jouw antwoord' }),
        el('p', { class: 'ans', text: q.options[mine.choice] ?? '' })));
      kids.push(waitBox('Antwoord binnen. Wacht op de rest…'));
    } else {
      kids.push(el('div', { class: 'opts', 'data-answer': '' },
        q.options.map((o, i) => el('button', {
          class: `opt c${i}`, type: 'button',
          'aria-label': `${SHAPES[i]}: ${o}`,
          onclick: () => send(q.idx, { choice: i }),
        }, icon(i), el('span', { text: o })))));
    }
  }
  screen(s, ...kids);
  tick();
}

function waitBox(text) {
  return el('p', { class: 'waiting', role: 'status' }, el('span', { class: 'dot', 'aria-hidden': 'true' }), text);
}

function tick() {
  cancelAnimationFrame(raf);
  const step = () => {
    if (!S || S.kind !== 'question') return;
    const left = timeLeft(S);
    const sec = app.querySelector('[data-bind="sec"]');
    const bar = app.querySelector('[data-bind="bar"]');
    if (sec) sec.textContent = Math.ceil(left);
    if (bar) bar.style.transform = `scaleX(${S.q.duration ? left / S.q.duration : 0})`;
    const answered = !!S.me?.answer || (local && local.q === S.q.idx);
    if (left <= 0 && !answered && !timeUpShown) {
      timeUpShown = true;
      const box = app.querySelector('[data-answer]');
      if (box) box.replaceWith(el('p', { class: 'ph-lead', role: 'status', text: 'Tijd is om! Kijk naar het grote scherm.' }));
    }
    raf = requestAnimationFrame(step);
  };
  step();
}

async function send(qIdx, payload) {
  if (local && local.q === qIdx) return;
  local = { q: qIdx, ...payload };
  viewKey = '';
  render();
  if (navigator.vibrate) navigator.vibrate(30);
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const r = await rpc('submit_answer', { p_token: token, p_q: qIdx, p_choice: payload.choice ?? null, p_value: payload.value ?? null });
      if (!r.ok && r.reason !== 'Je had al geantwoord') toast(r.reason);
      return;
    } catch (e) {
      if (attempt === 2) {
        local = null; viewKey = ''; render();
        toast('Versturen lukte niet. Probeer het nog een keer.');
      } else await new Promise((res) => setTimeout(res, 400 * (attempt + 1)));
    }
  }
}

/* ---------- antwoord ---------- */
// Bij een uitgestelde onthulling (filmpje speelt eerst verder) wacht de telefoon op het grote scherm.
function drawAnswer(s) {
  const d = Number(s.reveal?.delay || 0);
  if (d > 0) return holdUntil(s, d, (x) => lookUp(x, 'Wat gebeurde er?'), drawAnswerNow);
  return drawAnswerNow(s);
}
function drawAnswerNow(s) {
  const q = s.q, r = s.reveal, me = s.me;
  const ans = me.answer;
  const pts = me.points || 0;
  let cls, title;
  if (!ans) { cls = 'none'; title = 'Geen antwoord'; }
  else if (q.kind === 'estimate') { cls = pts > 0 ? 'good' : 'bad'; title = pts >= 900 ? 'Raak!' : pts > 0 ? 'In de buurt' : 'Ver mis'; }
  else if (r.correct.includes(ans.choice)) { cls = 'good'; title = 'Goed!'; }
  else { cls = 'bad'; title = 'Helaas'; }

  const correctText = q.kind === 'estimate'
    ? `Het antwoord: ${q.unit ? q.unit + ' ' : ''}${fmt(r.correct_num)}${ans ? ` · jij zei ${fmt(ans.value)}` : ''}`
    : r.correct.length === q.options.length ? 'Alle antwoorden waren goed.' : `Goed antwoord: ${r.correct.map((i) => q.options[i]).join(' / ')}`;

  screen(s,
    el('section', { class: `verdict ${cls}` },
      el('h1', { text: title }),
      q.practice ? el('p', { text: 'Oefenvraag, telt niet mee.' }) : el('span', { class: 'plus', text: `+${fmt(pts)}` })),
    cls !== 'good' || q.kind === 'estimate' ? el('p', { class: 'correct-was', text: correctText }) : null,
    r.explanation ? el('p', { class: 'explain', text: r.explanation }) : null,
    r.image ? el('img', { class: 'q-img', src: imgSize(r.image, 900), alt: '' }) : null,
    q.practice ? null : el('p', { class: 'muted', text: `Totaal ${fmt(me.score)} punten` }));
  local = null;
}

/* ---------- stand ---------- */
function drawBoard(s) {
  screen(s,
    el('section', { class: 'rankcard' },
      el('p', { class: 'muted', text: s.label }),
      el('span', { class: 'big-num', text: `${s.me.rank}e` }),
      el('p', { class: 'ph-lead', text: `van ${s.players}, met ${fmt(s.me.score)} punten` })),
    topList(s.top.slice(0, 5), s.me));
}
function topList(list, me) {
  return el('ol', { class: 'toplist' }, list.map((t) => el('li', { class: me && t.name === me.name && t.score === me.score ? 'me' : '' },
    el('span', { class: 'n', text: t.rank }), el('span', { class: 'nm', text: t.name }), el('span', { class: 's', text: fmt(t.score) }))));
}

/* ---------- connectie van ronde 1 ---------- */
function drawConnCloud(s) {
  screen(s, center(
    el('h1', { class: 'ph-title', text: 'Zie jij de connectie?' }),
    el('p', { class: 'ph-lead', text: 'Wat verbindt deze tien antwoorden?' }),
    el('ul', { class: 'conn-words' }, s.words.map((w) => el('li', { text: w.word })))));
}

function drawConnReveal(s) {
  const at = 0.4 + (s.words ? s.words.length : 10) * 0.7 + 0.3 + 1.5;
  holdUntil(s, at, (x) => lookUp(x, 'Wat is de connectie?'), drawConnRevealNow);
}
function drawConnRevealNow(s) {
  const mine = s.me.conn;
  const ans = s.answer || '';
  let cls, title, sub;
  if (mine && mine.correct) {
    cls = 'good'; title = 'Goed gezien!';
    sub = mine.at_q === 0 ? `Je wist het al vóór de eerste vraag. Knap.` : mine.at_q > 10 ? `Op het nippertje, bij de woordwolk.` : `Je had het al bij vraag ${mine.at_q}.`;
  } else if (mine) {
    cls = 'bad'; title = 'Helaas';
    sub = `Je gokte ‘${mine.guess}’. Het was ${ans}.`;
  } else {
    cls = 'none'; title = ans;
    sub = 'Je hebt niet gegokt. Volgende keer durven!';
  }
  screen(s,
    el('section', { class: `verdict ${cls}` },
      el('h1', { text: title }),
      mine && mine.correct ? el('span', { class: 'plus', text: `+${fmt(mine.bonus)} bonus` }) : null),
    el('p', { class: 'correct-was', text: sub }),
    el('p', { class: 'muted', text: `Kijk op het grote scherm hoe alle tien antwoorden met ${ans} te maken hebben.` }));
}

const conn = { bar: null, sheet: null, draft: '', sending: false };
function updateConn() {
  const s = S;
  const show = !!(token && s && s.me && s.conn && s.conn.open);
  document.body.classList.toggle('has-conn', show);
  if (!show) {
    conn.bar?.remove(); conn.bar = null;
    closeSheet();
    return;
  }
  if (!conn.bar) {
    conn.bar = el('div', { class: 'conn-bar' });
    document.body.append(conn.bar);
  }
  const mine = s.me.conn;
  const key = mine ? `g:${mine.guess}:${mine.at_q}:${s.kind === 'connection'}` : `w:${s.conn.worth}`;
  if (conn.sheet) updateSheetWorth();
  if (conn.bar.dataset.k === key) return;
  conn.bar.dataset.k = key;
  if (mine) {
    const when = mine.at_q === 0 ? 'nog vóór de eerste vraag' : mine.at_q > 10 ? 'bij de woordwolk' : `bij vraag ${mine.at_q}`;
    conn.bar.replaceChildren(el('div', { class: 'conn-mine', role: 'status' },
      el('span', {}, 'Jouw connectie: ', el('b', { text: mine.guess })),
      el('small', { text: `Gegokt ${when}. ${s.kind === 'connection' ? 'De onthulling komt zo.' : 'Na vraag 10 hoor je of je gelijk had.'}` })));
    closeSheet();
  } else {
    conn.bar.replaceChildren(el('button', { class: 'conn-btn', type: 'button', onclick: openSheet },
      el('span', { text: 'Ik weet de connectie!' }),
      el('small', { text: `Nu ${fmt(s.conn.worth)} punten waard` })));
  }
}

function updateSheetWorth() {
  const n = conn.sheet?.querySelector('[data-bind="worth"]');
  if (!n || !S?.conn) return;
  n.textContent = S.kind === 'connection'
    ? 'Laatste kans: een goede gok is nu nog 100 punten waard.'
    : `Een goede gok is nu ${fmt(S.conn.worth)} punten waard. Na elke vraag wordt dat 200 minder.`;
}

function openSheet() {
  if (conn.sheet) return;
  const input = el('input', { id: 'cg', maxlength: 40, autocomplete: 'off', autocapitalize: 'words', enterkeyhint: 'send', required: true, value: conn.draft, oninput: (e) => (conn.draft = e.target.value) });
  const btn = el('button', { class: 'btn', type: 'submit', text: 'Leg mijn gok vast' });
  const form = el('form', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'cg-t', onsubmit: async (e) => {
    e.preventDefault();
    const guess = input.value.trim();
    if (guess.length < 2) return input.focus();
    if (conn.sending) return;
    conn.sending = true; btn.disabled = true;
    try {
      const r = await rpc('guess_connection', { p_token: token, p_guess: guess });
      if (r.ok) { conn.draft = ''; closeSheet(); toast('Je gok staat vast. Na vraag 10 weet je meer.'); }
      else { toast(r.reason); closeSheet(); }
      loop.refresh();
    } catch (err) {
      toast(err.message);
      btn.disabled = false;
    }
    conn.sending = false;
  } },
    el('h2', { id: 'cg-t', text: 'Wat is de connectie?' }),
    el('p', { text: 'Wat verbindt de goede antwoorden van deze ronde? Je hebt één gok. Of je gelijk hebt, hoor je pas na vraag 10.' }),
    el('div', { class: 'field' }, el('label', { for: 'cg', text: 'Jouw gok' }), input),
    el('p', { class: 'muted', 'data-bind': 'worth' }),
    btn,
    el('button', { class: 'btn ghost', type: 'button', onclick: closeSheet, text: 'Toch nog niet' }));
  conn.sheet = el('div', { class: 'sheet-bg', onclick: (e) => { if (e.target === conn.sheet) closeSheet(); } }, form);
  conn.sheet.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet(); });
  document.body.append(conn.sheet);
  updateSheetWorth();
  setTimeout(() => input.focus(), 60);
}
function closeSheet() {
  if (!conn.sheet) return;
  conn.sheet.remove(); conn.sheet = null;
  conn.bar?.querySelector('button')?.focus();
}

function drawPodium(s) {
  // Het scherm onthult de winnaar na 7,3 s; de telefoons volgen 2 s later
  holdUntil(s, 9.3, (x) => lookUp(x, 'En de winnaar is…'), drawPodiumNow);
}
function drawPodiumNow(s) {
  const r = s.me.rank;
  const msg = r === 1 ? 'Je hebt gewonnen!' : r <= 3 ? `Je staat op het podium: ${r}e!` : `Je bent ${r}e geworden`;
  screen(s, center(
    el('h1', { class: 'ph-title', text: msg }),
    el('p', { class: 'ph-lead', text: `${fmt(s.me.score)} punten, van de ${s.players} spelers.` }),
    el('p', { class: 'muted', text: 'Blijf kijken: er komt nog één ding…' })));
}

/* ---------- onthulling & inschrijven ---------- */
function posterBits(a) {
  return el('section', { class: 'mini-poster' },
    a.edition ? el('p', { class: 'ed', text: a.edition }) : null,
    el('h1', { text: a.kicker }), el('div', { class: 'yr', text: a.year }),
    el('p', { class: 'dates', text: a.dates }),
    a.short ? el('p', { class: 'short', text: a.short }) : el('ul', {}, a.lines.map((l) => el('li', { text: l }))));
}
const depositSticker = (a, cls = '') => (a && a.deposit
  ? el('div', { class: `sticker tape deposit ${cls}` }, el('small', { text: 'Aanbetaling' }), el('b', { text: a.deposit }))
  : null);

function drawAnnounce(s) {
  screen(s, posterBits(s.announce), el('p', { class: 'ph-lead', text: 'De inschrijving gaat zo open. Houd je telefoon bij de hand.' }));
}

// Drie statussen in de rij. Elke plek in de rij telt als bezet; wie niet op tijd betaalt, sluit achteraan aan.
const STATUS = { q: 'In de rij', p: 'Pinpas halen', d: 'Ich bin dabei!' };
function spotsText(s) {
  const sp = s.spots, left = Math.max(0, sp.max - sp.taken);
  const su = s.me?.signup;
  if (sp.paid >= sp.max) return { num: 'Vol!', full: true, lead: `alle ${sp.max} plekken zijn betaald`, note: '' };
  const note = left === 0 && !(su && su.status === 'in')
    ? 'Alle plekken zijn bezet. Wie niet op tijd betaalt, sluit achteraan aan; dan schuift de wachtlijst op volgorde door.' : '';
  return { num: left, full: false, lead: `van de ${sp.max} plekken nog vrij`, note };
}
const legend = () => el('p', { class: 'legend' },
  el('span', {}, el('i', { class: 'q' }), STATUS.q), el('span', {}, el('i', { class: 'on' }), STATUS.p), el('span', {}, el('i', { class: 'paid' }), STATUS.d));
function fillWho(box, list) {
  if (!box) return;
  const items = list || [];
  box.replaceChildren(...items.map((x) => el('span', { class: `chip ${x.s}`, title: STATUS[x.s], text: x.n })));
  box.closest('.who')?.toggleAttribute('hidden', !items.length);
}
function spotsBox(s) {
  const t = spotsText(s);
  const bar = el('div', { class: 'seatbar', style: `--max:${s.spots.max}` }, Array.from({ length: s.spots.max }, () => el('i')));
  paintSeats(bar, s.spots);
  const who = el('div', { class: 'who-list', 'data-bind': 'who' });
  const box = el('section', { class: 'spots' },
    el('div', { class: 'row' }, el('span', { class: `big-num${t.full ? ' full' : ''}`, 'data-bind': 'left', text: t.num }),
      el('span', { class: 'ph-lead', 'data-bind': 'leftlbl', text: t.lead })),
    bar, legend(),
    el('p', { class: 'queue-note', 'data-bind': 'queue', hidden: !t.note, text: t.note }),
    el('div', { class: 'who' }, el('h3', { text: 'Wie gaan er mee?' }), who));
  fillWho(who, s.signups);
  return box;
}
// Groen = Ich bin dabei!, goud = Pinpas halen, ijsblauw = In de rij, donker = nog vrij
function paintSeats(bar, sp) {
  if (!bar) return;
  const pay = sp.paid + sp.pending;
  bar.querySelectorAll('i').forEach((n, i) => {
    n.classList.toggle('paid', i < sp.paid);
    n.classList.toggle('on', i >= sp.paid && i < pay);
    n.classList.toggle('q', i >= pay && i < sp.taken);
  });
}

// Aftelklok voor de betaling (seconden komen van de server, de telefoon telt zelf verder)
let timerRefreshed = 0;
function payLeft() {
  const su = S?.me?.signup;
  if (!su || su.pay_left == null || su.paid) return null;
  return Math.max(0, su.pay_left - (performance.now() - S._at) / 1000);
}
function tickPayTimer() {
  const box = app.querySelector('[data-bind="paytimer"]');
  if (!box) return;
  const left = payLeft();
  if (left == null) return;
  const m = Math.floor(left / 60), sec = Math.floor(left % 60);
  box.querySelector('b').textContent = left > 0 ? `${m}:${String(sec).padStart(2, '0')}` : '0:00';
  box.querySelector('.pay-lbl').textContent = left > 0 ? 'om te betalen' : 'Tijd om…';
  const total = (S.spots?.minutes || 3) * 60;
  box.querySelector('.fill').style.width = `${Math.min(100, (left / total) * 100)}%`;
  box.classList.toggle('urgent', left < 60);
  if (left <= 0 && performance.now() - timerRefreshed > 3000) { timerRefreshed = performance.now(); loop.refresh(); }
}
setInterval(tickPayTimer, 1000);
function payTimer(s) {
  const min = s.spots?.minutes || 3;
  return el('section', { class: 'paytimer', 'data-bind': 'paytimer', role: 'timer' },
    el('p', { class: 'pay-clock' }, el('b', { text: `${min}:00` }), ' ', el('span', { class: 'pay-lbl', text: 'om te betalen' })),
    el('div', { class: 'track', 'aria-hidden': 'true' }, el('i', { class: 'fill' })),
    el('p', { class: 'small', text: 'Niet op tijd betaald? Dan sluit je weer achteraan in de rij.' }));
}

function termsBox(a = S?.announce || {}) {
  return el('section', { class: 'terms' },
    el('b', { text: a.terms_title || 'Betaald is definitief' }),
    el('p', { text: a.terms || '' }));
}

function drawSignup(s) {
  const su = s.me?.signup;
  if (su) return drawPass(s, su);
  const typed = app.querySelector('#fn')?.value || '';   // wat al getypt was niet kwijtraken bij 'rij vol'
  const hadFocus = document.activeElement?.id === 'fn';
  const full = s.spots.taken >= s.spots.max;   // alle plekken bezet: je komt op de wachtlijst
  const nameIn = el('input', { id: 'fn', maxlength: 60, autocomplete: 'name', required: true, placeholder: 'Voor- en achternaam' });
  const btn = el('button', { class: 'btn pink', type: 'submit', text: full ? 'Zet me op de wachtlijst' : 'Reserveer mijn plek' });
  const form = el('form', { class: 'field', style: 'gap:14px', onsubmit: async (e) => {
    e.preventDefault();
    const name = nameIn.value.trim();
    if (name.length < 2 || !name.includes(' ')) { toast('Vul je voor- én achternaam in.'); return nameIn.focus(); }
    btn.disabled = true;
    try {
      if (!token) {
        const r = await rpc('join_game', { p_name: name.slice(0, 24) });
        token = store('wb.token', r.token);
      }
      await rpc('sign_up', { p_token: token, p_full_name: name });
      viewKey = '';
      loop.refresh();
    } catch (err) {
      toast(err.message);
      btn.disabled = false;
    }
  } },
    el('div', { class: 'field' }, el('label', { for: 'fn', text: 'Weet je al zeker dat je meegaat? Vul dan hieronder je naam in!' }), nameIn),
    full ? el('p', { class: 'note', text: `Alle ${s.spots.max} plekken zijn bezet, dus je komt op de wachtlijst. Betaalt iemand niet op tijd, dan schuif je door.` }) : null,
    termsBox(),
    btn);

  leave = false;
  const kids = [
    s.me?.handed_to ? el('p', { class: 'note', role: 'status', text: `Je ticket is overgedragen aan ${s.me.handed_to}. Wil je toch weer mee? Schrijf je hieronder opnieuw in.` }) : null,
    el('div', { class: 'sticker tape open-now', role: 'status', text: 'Inschrijving geopend!' }),
    el('div', { class: 'poster-wrap' }, posterBits(s.announce), depositSticker(s.announce)),
    spotsBox(s)].filter(Boolean);
  kids.push(form);
  if (token) screen(s, ...kids);
  else app.replaceChildren(el('main', { class: 'ph-main' }, ...kids));
  if (typed) nameIn.value = typed;
  else if (s.me?.name && s.me.name.includes(' ')) nameIn.value = s.me.name;
  if (hadFocus) nameIn.focus();
}

function drawPass(s, su) {
  const isIn = su.status === 'in';
  const paid = !!su.paid;
  const L = s.me.links || {};
  const link = (url, label, sub) => url
    ? el('a', { class: 'btn', href: url, target: '_blank', rel: 'noopener' }, label)
    : el('button', { class: 'btn ghost', disabled: true }, label, el('small', { text: sub }));
  const statusText = paid ? `${STATUS.d} Betaald, je plek is definitief`
    : isIn ? (su.pay_started ? `${STATUS.p}: bezig met betalen` : `${STATUS.q}: nog niet betaald`) : 'Op de wachtlijst';
  const pass = el('section', { class: `pass${isIn || paid ? '' : ' wait'}${paid ? ' paid' : isIn && su.pay_started ? ' paying' : ''}` },
    stripes(),
    el('div', { class: 'pass-body' },
      el('div', { class: 'pass-head' },
        el('h2', {}, `Skipas`, el('br'), `${s.announce.kicker} ${s.announce.year}`),
        el('div', { class: 'plek' }, el('span', { class: 'big-num', text: isIn ? su.pos : `#${su.pos - s.spots.max}` }), isIn ? 'plek' : 'wachtlijst')),
      el('p', { class: 'pass-name', text: su.full_name }),
      el('div', { class: 'pass-grid' },
        el('span', {}, 'Wanneer', el('b', { text: s.announce.dates })),
        el('span', {}, 'Status', el('b', { class: 'pass-status', text: statusText }))),
      el('div', { class: 'pass-code', 'aria-hidden': 'true' })),
    paid ? el('span', { class: 'stamp', 'aria-hidden': 'true', text: 'Dabei!' }) : isIn ? depositSticker(s.announce, 'on-pass') : null);

  const kids = [];
  if (paid) {
    kids.push(el('h1', { class: 'ph-title', text: 'Je gaat mee!' }), pass,
      el('p', { text: 'Kom erbij in de WhatsApp-groep en handig: check alvast in bij de WieBetaaltWat-lijst.' }),
      el('div', { class: 'links' },
        link(L.whatsapp, 'Word lid van de WhatsApp-groep', 'link volgt'),
        link(L.wbw, 'Open de WieBetaaltWat-lijst', 'link volgt'),
        L.house ? el('a', { class: 'btn house', href: L.house, target: '_blank', rel: 'noopener' }, 'Bekijk het huis') : null));
    if (!L.whatsapp || !L.wbw) kids.push(el('p', { class: 'muted', text: 'Nog niet alle links staan klaar. Bewaar deze pagina, ze verschijnen hier vanzelf.' }));
    kids.push(termsBox());
    if (su.paid_self) kids.push(el('button', { class: 'linkish', type: 'button', onclick: () => setPaid(false), text: 'Per ongeluk getikt? Zet terug op niet betaald' }));
  } else if (isIn) {
    const clicked = !!su.pay_started;
    kids.push(el('h1', { class: 'ph-title', text: 'Je plek is gereserveerd' }), pass);
    if (su.notice === 'renewed') kids.push(el('p', { class: 'note', role: 'status', text: `Je tijd was om, maar er staat niemand op de wachtlijst. Je hebt opnieuw ${s.spots.minutes || 3} minuten.` }));
    if (su.pay_left != null && L.pay) kids.push(payTimer(s));
    if (!L.pay) {
      kids.push(el('p', { text: 'De betaallink staat nog niet klaar. Bewaar deze pagina, hij verschijnt hier vanzelf.' }),
        el('div', { class: 'links' }, link(null, 'Betaal de aanbetaling', 'betaallink volgt')));
    } else if (!clicked) {
      kids.push(el('p', { text: `Betaal nu de aanbetaling${s.announce.deposit ? ` van ${s.announce.deposit}` : ''} om je plek definitief te maken.` }),
        el('div', { class: 'links' }, el('a', { class: 'btn pink', href: L.pay, target: '_blank', rel: 'noopener', onclick: () => {
          payNote = false;
          startPayment(true);
        } }, 'Betaal de aanbetaling')));
      if (payNote) kids.push(el('p', { class: 'note', role: 'status', text: 'Geen probleem: probeer het nog een keer zolang de tijd loopt.' }));
    } else {
      kids.push(el('section', { class: 'paycheck' },
        el('h2', { text: 'Is het gelukt?' }),
        el('p', { text: 'Tik op ‘Ik heb betaald!’ zodra je aanbetaling rond is.' }),
        el('button', { class: 'btn', type: 'button', onclick: (e) => setPaid(true, e.currentTarget) }, 'Ik heb betaald!'),
        el('button', { class: 'btn ghost', type: 'button', onclick: () => { payNote = true; startPayment(false); } }, 'Betalen lukte nog niet'),
        el('a', { class: 'linkish', href: L.pay, target: '_blank', rel: 'noopener', text: 'Open de betaallink opnieuw' })));
    }
    kids.push(termsBox());
  } else {
    kids.push(el('h1', { class: 'ph-title', text: 'Je staat op de wachtlijst' }), pass);
    if (su.notice === 'moved') kids.push(el('p', { class: 'note warn', role: 'status', text: `Je ${s.spots.minutes || 3} minuten waren om, dus je bent achteraan aangesloten. Je staat nu op plek ${su.wait_pos} van de wachtlijst. Toch al betaald? Laat het Bart even weten.` }));
    kids.push(el('p', { text: `${su.notice === 'moved' ? '' : `Je bent nummer ${su.wait_pos} op de wachtlijst. `}Betaalt iemand niet op tijd of valt iemand af, dan schuif je automatisch door. Dan verschijnt hier de betaallink en heb je ${s.spots.minutes || 3} minuten om te betalen.` }));
  }
  kids.push(leaveBox(s, su));
  kids.push(spotsBox(s));
  screen(s, ...kids);
}

/* ---------- kan je toch niet mee? ---------- */
const ticketUrl = (code) => new URL(`./?ticket=${code}`, location.href).href;
function twoTap(label, armed, fn, cls = 'btn ghost') {
  let t = 0;
  const b = el('button', { class: cls, type: 'button', text: label, onclick: async () => {
    if (!b.classList.contains('armed')) {
      b.classList.add('armed'); b.textContent = armed;
      t = setTimeout(() => { b.classList.remove('armed'); b.textContent = label; }, 4000);
      return;
    }
    clearTimeout(t);
    b.disabled = true;
    await fn();
    b.disabled = false;
  } });
  return b;
}
function leaveBox(s, su) {
  const deposit = s.announce?.deposit || 'de aanbetaling';
  if (su.transfer_code) {
    const url = ticketUrl(su.transfer_code);
    const msg = `Hoi! Ik kan helaas niet mee naar Winterberg. Wil jij mijn ticket overnemen? Open deze link, dan neem je mijn plek en de aanbetaling (${deposit}) over:`;
    return el('section', { class: 'paycheck leave' },
      el('h2', { text: 'Je ticket ligt klaar' }),
      el('p', { text: 'Stuur deze link naar de collega die je plek overneemt. Zodra die het ticket aanneemt, verdwijnt het van deze telefoon.' }),
      el('p', { class: 'small', text: `Je collega neemt je plek en je betaalde aanbetaling over. Regel die ${deposit} even samen.` }),
      el('a', { class: 'btn', href: `https://wa.me/?text=${encodeURIComponent(`${msg} ${url}`)}`, target: '_blank', rel: 'noopener' }, 'Stuur via WhatsApp'),
      el('button', { class: 'btn ghost', type: 'button', onclick: () => copy(url) }, 'Kopieer de link'),
      el('button', { class: 'linkish', type: 'button', onclick: () => transfer(false), text: 'Toch zelf mee? Trek de link in' }));
  }
  if (!leave) {
    return el('button', { class: 'linkish', type: 'button', onclick: () => { leave = true; viewKey = ''; render(); }, text: 'Kan je toch niet mee?' });
  }
  const waiting = s.spots?.waiting || 0;
  const kids = [el('h2', { text: 'Kan je toch niet mee?' })];
  if (!su.paid) {
    kids.push(el('p', { text: su.status === 'in'
      ? `Meld je af, dan komt je plek vrij${waiting ? ' en schuift de eerste van de wachtlijst door' : ''}.`
      : 'Meld je af, dan haal je je naam van de wachtlijst.' }),
      twoTap('Meld me af', 'Tik nogmaals om je af te melden', cancel));
  } else if (waiting) {
    kids.push(el('p', { text: `Er staan collega's op de wachtlijst; die gaan voor. Meld je je af, dan gaat je plek naar de eerste wachtende. Neemt die je plek over en betaalt die, dan krijg je ${deposit} terug van Bart.` }),
      twoTap('Meld me af', 'Tik nogmaals om je af te melden', cancel));
  } else {
    kids.push(el('p', { text: `Er staat niemand op de wachtlijst. Geef je ticket aan een collega: die neemt je plek en je aanbetaling over (regel de ${deposit} samen).` }),
      el('button', { class: 'btn', type: 'button', onclick: () => transfer(true) }, 'Geef mijn ticket aan een collega'),
      el('p', { class: 'small', text: 'Lukt dat niet? Je kunt je ook zonder opvolger afmelden; dan gelden de voorwaarden hieronder.' }),
      twoTap('Afmelden zonder opvolger', 'Tik nogmaals om je af te melden', cancel));
  }
  kids.push(el('button', { class: 'linkish', type: 'button', onclick: () => { leave = false; viewKey = ''; render(); }, text: 'Toch wel, ik ga mee' }));
  return el('section', { class: 'paycheck leave' }, ...kids);
}
async function copy(url) {
  try { await navigator.clipboard.writeText(url); toast('Link gekopieerd'); } catch { toast(url); }
}
async function transfer(start) {
  try { await rpc('start_transfer', { p_token: token, p_start: start }); leave = false; } catch (err) { toast(err.message); }
  viewKey = '';
  loop.refresh();
}
async function cancel() {
  try { await rpc('cancel_signup', { p_token: token }); leave = false; toast('Je bent afgemeld'); } catch (err) { toast(err.message); }
  viewKey = '';
  loop.refresh();
}

/* ---------- ticket via een link ---------- */
function drawClaim() {
  const i = claim.info;
  const done = () => { history.replaceState(null, '', location.pathname); claim = null; viewKey = ''; render(); };
  const page = (...kids) => app.replaceChildren(el('main', { class: 'ph-main' },
    el('div', { class: 'ph-hero' }, el('h1', { text: 'Skipas' }), stripes()), ...kids));
  if (!i) return page(center(el('p', { text: 'Ticket ophalen…' })));
  if (!i.ok) {
    return page(el('h2', { class: 'ph-title', text: 'Deze link werkt niet meer' }),
      el('p', { text: 'Het ticket is al overgenomen of de link is ingetrokken. Vraag degene die je de link stuurde.' }),
      el('button', { class: 'btn ghost', type: 'button', onclick: done, text: 'Verder' }));
  }
  const self = i.by === 'self';
  const mine = S?.me?.signup;
  const card = el('section', { class: 'pass claim' }, stripes(), el('div', { class: 'pass-body' },
    el('p', { class: 'small', text: self ? 'Ticket van' : 'Ticket voor' }),
    el('p', { class: 'pass-name', text: i.name }),
    el('p', { class: 'small', text: i.paid ? 'Aanbetaling betaald' : 'Aanbetaling nog niet betaald' })));
  if (mine && mine.full_name !== i.name) {
    return page(card, el('p', { class: 'note warn', text: `Op deze telefoon staat al een ticket (${mine.full_name}). Open de link op de telefoon van degene die het ticket krijgt.` }),
      el('button', { class: 'btn ghost', type: 'button', onclick: done, text: 'Naar mijn skipas' }));
  }
  if (self && i.blocked) {
    return page(card, el('p', { class: 'note warn', text: `Er staan inmiddels collega's op de wachtlijst; die gaan voor. Overdragen kan daarom niet meer. Laat ${i.name.split(' ')[0]} het even weten.` }),
      el('button', { class: 'btn ghost', type: 'button', onclick: done, text: 'Verder' }));
  }
  const nameIn = self ? el('input', { id: 'cn', maxlength: 60, autocomplete: 'name', required: true, placeholder: 'Voor- en achternaam' }) : null;
  const btn = el('button', { class: 'btn pink', type: 'submit', text: self ? 'Neem het ticket over' : 'Zet op deze telefoon' });
  const form = el('form', { class: 'field', style: 'gap:14px', onsubmit: async (e) => {
    e.preventDefault();
    const name = self ? nameIn.value.trim() : i.name;
    if (self && (name.length < 2 || !name.includes(' '))) { toast('Vul je voor- én achternaam in.'); return nameIn.focus(); }
    btn.disabled = true;
    try {
      if (!token) {
        const r = await rpc('join_game', { p_name: name.split(' ')[0].slice(0, 24) });
        token = store('wb.token', r.token);
      }
      await rpc('claim_ticket', { p_token: token, p_code: claim.code, p_full_name: self ? name : null });
      if (navigator.vibrate) navigator.vibrate([30, 60, 30]);
      toast('Het ticket staat op je telefoon');
      done();
      loop.refresh();
    } catch (err) {
      toast(err.message);
      btn.disabled = false;
    }
  } },
    self ? el('div', { class: 'field' }, el('label', { for: 'cn', text: 'Vul je eigen voor- en achternaam in' }), nameIn) : null,
    btn);
  page(el('h2', { class: 'ph-title', text: self ? 'Je krijgt een ticket!' : 'Je ticket staat klaar' }),
    el('p', { class: 'ph-lead', text: self
      ? `${i.name} kan niet mee naar Winterberg en geeft het ticket aan jou. Je neemt de plek${i.paid ? ' en de betaalde aanbetaling' : ''} over; regel dat even samen.`
      : 'Bart heeft je ingeschreven voor Winterberg. Zet je skipas op deze telefoon; daarna vind je hier alles voor het weekend.' }),
    card, form);
  if (self) setTimeout(() => nameIn.focus(), 200);
}

async function startPayment(start) {
  try {
    await rpc('start_payment', { p_token: token, p_start: start });
  } catch (err) { toast(err.message); }
  viewKey = '';
  loop.refresh();
}

async function setPaid(paid, btn) {
  if (btn) btn.disabled = true;
  try {
    await rpc('mark_paid', { p_token: token, p_paid: paid });
    payNote = false;
    if (paid && navigator.vibrate) navigator.vibrate([30, 60, 30]);
    viewKey = '';
    loop.refresh();
  } catch (err) {
    toast(err.message);
    if (btn) btn.disabled = false;
  }
}

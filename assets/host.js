import { configured, rpc, stateLoop, el, fmt, store, timeLeft, setupMissing } from './core.js';

const app = document.getElementById('app');
if (!configured) { setupMissing(app); throw new Error('config ontbreekt'); }

let pin = store('wb.pin');
let S = null, loop = null, autoFor = null, busy = false;
let auto = store('wb.auto') !== '0';
const ui = {};

if (!pin) drawLogin(); else start();

/* ---------- inloggen ---------- */
function drawLogin(msg) {
  const input = el('input', { id: 'pin', type: 'password', inputmode: 'numeric', autocomplete: 'current-password', required: true });
  const btn = el('button', { class: 'btn', type: 'submit', text: 'Inloggen' });
  app.replaceChildren(
    el('h1', { text: 'Bediening' }),
    el('form', { class: 'card field', onsubmit: async (e) => {
      e.preventDefault();
      btn.disabled = true;
      try {
        await rpc('host_state', { p_pin: input.value.trim() });
        pin = store('wb.pin', input.value.trim());
        start();
      } catch (err) {
        btn.disabled = false;
        drawLogin(err.message);
      }
    } }, el('label', { for: 'pin', text: 'Pincode van de quizmaster' }), input, btn,
      msg ? el('p', { style: 'color:var(--pink)', text: msg }) : null));
  input.focus();
}

/* ---------- opbouw ---------- */
function start() {
  build();
  loop = stateLoop({
    fetch: () => rpc('host_state', { p_pin: pin }),
    onState: (s, err) => {
      if (err) {
        if (err.code === '28000') { pin = store('wb.pin', null); return drawLogin('Pincode klopt niet meer, log opnieuw in.'); }
        ui.status.textContent = 'Geen verbinding, opnieuw proberen…';
        return;
      }
      ui.status.textContent = '';
      S = s;
      update();
    },
    intervalFor: (s) => (s && s.kind === 'question' ? 800 : 1500),
  });
  setInterval(checkAuto, 300);
}

function build() {
  ui.kind = el('div', { class: 'kind', text: '…' });
  ui.txt = el('p', { class: 'txt' });
  ui.stats = el('div', { class: 'stats' });
  ui.next = el('button', { class: 'btn next', type: 'button', onclick: () => go(+1) });
  ui.back = el('button', { class: 'btn ghost back', type: 'button', onclick: () => go(-1), text: '‹ Vorige' });
  ui.status = el('p', { class: 'muted', role: 'status' });
  ui.autoBox = el('input', { type: 'checkbox', id: 'auto', checked: auto, onchange: (e) => { auto = e.target.checked; store('wb.auto', auto ? '1' : '0'); } });

  ui.pay = el('input', { id: 'pay', type: 'url', placeholder: 'https://tikkie.me/…' });
  ui.wa = el('input', { id: 'wa', type: 'url', placeholder: 'https://chat.whatsapp.com/…' });
  ui.wbw = el('input', { id: 'wbw', type: 'url', placeholder: 'https://www.wiebetaaltwat.nl/…' });
  ui.max = el('input', { id: 'max', type: 'number', min: 1, max: 200 });
  ui.minutes = el('input', { id: 'minutes', type: 'number', min: 1, max: 1440 });
  ui.house = el('input', { id: 'house', type: 'url', placeholder: 'https://www.airbnb.nl/rooms/…' });
  ui.signups = el('div', { class: 'list' });
  ui.signupSum = el('summary');
  ui.players = el('div', { class: 'list' });
  ui.playerSum = el('summary');
  ui.guesses = el('div', { class: 'list' });
  ui.guessSum = el('summary');
  ui.jump = el('select', { id: 'jump', 'aria-label': 'Kies een stap', onchange: () => { ui.jumpChosen = ui.jump.value; jumpState(); } });
  ui.jumpBtn = el('button', { class: 'btn ghost', type: 'button', disabled: true, onclick: jump, text: 'Ga naar deze stap' });

  const fld = (id, label, input) => el('div', { class: 'field' }, el('label', { for: id, text: label }), input);

  // Iemand toevoegen, bijvoorbeeld wie via een Tikkie buiten het systeem om heeft betaald
  ui.addName = el('input', { id: 'an', maxlength: 60, autocomplete: 'off', placeholder: 'Voor- en achternaam', oninput: addPreview });
  ui.addSki = el('select', { id: 'as' },
    el('option', { value: '', text: 'Weet nog niet' }), el('option', { value: 'true', text: 'Gaat skiën' }), el('option', { value: 'false', text: 'Gaat niet skiën' }));
  ui.addAfter = el('select', { id: 'aa', onchange: addPreview });
  ui.addPaid = el('input', { type: 'checkbox', id: 'apd', checked: true, onchange: addPreview });
  ui.addNote = el('p', { class: 'muted', role: 'status' });
  ui.addBtn = el('button', { class: 'btn ghost', type: 'button', text: 'Iemand toevoegen', onclick: () => toggleAdd(true) });
  ui.addForm = el('form', { class: 'su-add', hidden: true, onsubmit: addSignup },
    fld('an', 'Naam', ui.addName), fld('aa', 'Plek in de rij', ui.addAfter), fld('as', 'Skiën', ui.addSki),
    el('label', { class: 'switch', for: 'apd' }, ui.addPaid, 'Heeft al betaald (bijv. via een Tikkie)'),
    ui.addNote,
    el('div', { class: 'row2' },
      el('button', { class: 'btn', type: 'submit', text: 'Toevoegen' }),
      el('button', { class: 'btn ghost', type: 'button', text: 'Annuleren', onclick: () => toggleAdd(false) })));

  // Meekijken: het grote scherm en een deelnemerstelefoon, verkleind (alleen kijken, niet aantikken)
  ui.previewBox = el('input', { type: 'checkbox', id: 'pv', checked: showPreview(), onchange: (e) => { store('wb.preview', e.target.checked ? '1' : '0'); placePreviews(); } });
  ui.previews = el('aside', { class: 'previews', 'aria-label': 'Voorbeeld van de schermen' },
    el('figure', { class: 'pv-screen' }, el('div', { class: 'pv-frame' }), el('figcaption', { text: 'Groot scherm' })),
    el('figure', { class: 'pv-phone' }, el('div', { class: 'pv-frame' }), el('figcaption', { text: 'Telefoon deelnemer' })));

  const main = el('div', { class: 'col-main' },
    el('h1', { text: 'Bediening' }),
    el('nav', { class: 'links-nav' },
      el('a', { href: 'scherm.html', target: '_blank', text: 'Groot scherm openen' }),
      el('a', { href: './', target: '_blank', text: 'Telefoonpagina' }),
      el('label', { class: 'switch small', for: 'pv' }, ui.previewBox, 'Meekijken')),
    el('section', { class: 'card' },
      el('div', { class: 'now' }, ui.kind, ui.txt), ui.stats,
      el('div', { class: 'nav-row' }, ui.back, ui.next),
      el('label', { class: 'switch', for: 'auto' }, ui.autoBox, 'Antwoord automatisch tonen als de tijd om is of iedereen heeft geantwoord'),
      ui.status),
    el('details', {}, ui.signupSum, el('div', { style: 'display:grid;gap:10px' },
      el('div', { class: 'row2' }, ui.addBtn, el('button', { class: 'btn ghost', type: 'button', onclick: copyList, text: 'Kopieer lijst' })),
      el('button', { class: 'btn ghost', type: 'button', onclick: (e) => makeFlyer(e.currentTarget), text: 'Download flyer (A4, pdf)' }),
      ui.addForm, ui.signups)),
    el('details', {}, el('summary', { text: 'Links en aantal plekken' }),
      el('form', { style: 'display:grid;gap:12px', onsubmit: saveSettings },
        fld('pay', 'Betaallink', ui.pay), fld('wa', 'WhatsApp-groep', ui.wa), fld('wbw', 'WieBetaaltWat', ui.wbw),
        fld('house', 'Het huis (Airbnb)', ui.house),
        fld('max', 'Aantal plekken', ui.max), fld('minutes', 'Minuten om te betalen', ui.minutes),
        el('button', { class: 'btn', type: 'submit', text: 'Opslaan' }),
        el('p', { class: 'muted', text: 'Wie een plek in de rij heeft, ziet de betaallink en een aftelklok. Wie niet op tijd op "Ik heb betaald!" tikt, sluit achteraan aan als er iemand op de wachtlijst staat. Na betalen verschijnen de WhatsApp-groep, WieBetaaltWat en het huis. Bij Inschrijvingen zie je wie zelf "betaald" meldde en kun je iemand ook zelf op betaald of niet betaald zetten. Lege links tonen "link volgt".' }))),
    el('details', {}, ui.guessSum, ui.guesses),
    el('details', {}, ui.playerSum, ui.players),
    el('details', {}, el('summary', { text: 'Naar een andere stap' }),
      el('div', { style: 'display:grid;gap:10px' }, ui.jump, ui.jumpBtn)),
    el('details', { class: 'danger' }, el('summary', { text: 'Opnieuw beginnen' }),
      el('div', { style: 'display:grid;gap:10px' },
        confirmBtn('Quiz opnieuw beginnen (spelers blijven)', 'Tik nogmaals: alle antwoorden wissen', () => reset('quiz')),
        confirmBtn('Alles wissen na het testen', 'Tik nogmaals: spelers, antwoorden en inschrijvingen wissen', () => reset('all')),
        el('p', { class: 'muted', text: 'Tik twee keer om te bevestigen. Alles wissen haalt ook spelers en inschrijvingen weg. Doe dit vóór de borrel, niet erna.' }),
        el('button', { class: 'btn ghost', type: 'button', onclick: () => { store('wb.pin', null); location.reload(); }, text: 'Uitloggen' }))));
  app.replaceChildren(el('div', { class: 'host-grid' }, main, ui.previews));
  placePreviews();
}

/* ---------- meekijken ---------- */
function showPreview() {
  const v = store('wb.preview');
  return v ? v === '1' : window.matchMedia('(min-width: 900px)').matches;
}
function placePreviews() {
  const on = showPreview();
  ui.previews.hidden = !on;
  document.body.classList.toggle('with-preview', on);
  const [scr, ph] = ui.previews.querySelectorAll('.pv-frame');
  if (!on) { scr.replaceChildren(); ph.replaceChildren(); return; }
  if (!scr.firstChild) scr.append(el('iframe', { src: 'scherm.html?preview=1', title: 'Groot scherm', tabindex: '-1', width: 1600, height: 900 }));
  if (!ph.firstChild) ph.append(el('iframe', { src: './?preview=1', title: 'Telefoon deelnemer', tabindex: '-1', width: 390, height: 800 }));
  if (!ui.ro) { ui.ro = new ResizeObserver(() => fitPreviews()); ui.ro.observe(ui.previews); }
  fitPreviews();
}
function fitPreviews() {
  ui.previews?.querySelectorAll('.pv-frame').forEach((box) => {
    const f = box.firstChild;
    if (!f) return;
    const k = box.clientWidth / Number(f.getAttribute('width'));
    f.style.transform = `scale(${k})`;
    box.style.height = `${Number(f.getAttribute('height')) * k}px`;
  });
}
window.addEventListener('resize', () => fitPreviews());

/* Knop die je twee keer moet aantikken (werkt ook waar pop-ups geblokkeerd zijn) */
function confirmBtn(label, armedLabel, fn, cls = 'btn') {
  let timer = 0;
  const b = el('button', { class: cls, type: 'button', text: label, onclick: async () => {
    if (!b.classList.contains('armed')) {
      b.classList.add('armed');
      b.textContent = typeof armedLabel === 'function' ? armedLabel() : armedLabel;
      timer = setTimeout(disarm, 4000);
      return;
    }
    disarm();
    b.disabled = true;
    const err = await fn();
    b.disabled = false;
    if (!b.isConnected) return;
    b.textContent = err ? `Mislukt: ${err}` : 'Gelukt ✓';
    timer = setTimeout(disarm, err ? 6000 : 2500);
  } });
  const disarm = () => { clearTimeout(timer); b.classList.remove('armed'); b.textContent = label; };
  return b;
}

/* ---------- stappen ---------- */
function qNumbers() {
  const map = {};
  let n = 0;
  for (const st of S.all_steps) if (st.kind === 'question') map[st.q_idx] = st.q_idx === 0 ? 'oefen' : ++n;
  return map;
}
function stepName(st) {
  if (!st) return 'Einde';
  const nums = qNumbers();
  const n = nums[st.q_idx];
  switch (st.kind) {
    case 'cover': return 'Wachtscherm (sneeuwpop)';
    case 'lobby': return 'Lobby: spelers doen mee';
    case 'video': return `Filmpje bij vraag ${n}`;
    case 'question': return n === 'oefen' ? 'Oefenvraag' : `Vraag ${n}`;
    case 'answer': return n === 'oefen' ? 'Antwoord oefenvraag' : `Antwoord vraag ${n}`;
    case 'leaderboard': return st.label || 'Tussenstand';
    case 'round_intro': return `${st.label}: intro`;
    case 'connection': return 'Connectie: woordwolk (laatste kans)';
    case 'connection_reveal': return 'Connectie onthullen';
    case 'podium': return 'Podium met de winnaar';
    case 'announce': return 'De grote onthulling';
    case 'signup': return 'Inschrijving openen';
    default: return st.kind;
  }
}

async function go(delta) {
  if (!S || busy) return;
  const to = S.step + delta;
  if (to < 0 || to >= S.all_steps.length) return;
  busy = true;
  try {
    await rpc('host_goto', { p_pin: pin, p_from: S.step, p_to: to });
  } catch (e) { ui.status.textContent = e.message; }
  busy = false;
  loop.refresh();
}

function checkAuto() {
  if (!S || !auto || S.kind !== 'question' || busy) return;
  const done = timeLeft(S) <= 0 || (S.players > 0 && S.answered >= S.players);
  if (done && autoFor !== S.step) {
    autoFor = S.step;
    const at = S.step;
    setTimeout(() => { if (S && S.step === at && S.kind === 'question') go(+1); }, 1500);
  }
  if (S.kind === 'question') {
    const t = ui.stats.querySelector('[data-t]');
    if (t) t.textContent = Math.ceil(timeLeft(S));
  }
}

/* ---------- bijwerken ---------- */
let lastLists = '', settingsFilled = false;
function update() {
  const s = S;
  const cur = s.all_steps[s.step];
  const nxt = s.all_steps[s.step + 1];
  ui.kind.textContent = stepName(cur);
  ui.txt.textContent = s.q && (s.kind === 'question' || s.kind === 'answer') ? s.q.text : `Stap ${s.step + 1} van ${s.all_steps.length}`;

  const stat = (v, l, attr) => el('span', {}, el('b', { ...(attr || {}), text: v }), l);
  const st = [stat(s.players, 'spelers')];
  if (s.kind === 'question') st.push(stat(`${s.answered}`, `van ${s.players} geantwoord`), stat(Math.ceil(timeLeft(s)), 'sec over', { 'data-t': '' }));
  if (s.kind === 'answer') st.push(stat(`${s.answered}`, 'antwoorden'));
  if (s.conn && (s.conn.open || s.kind === 'connection_reveal')) st.push(stat(s.conn.guesses, 'connectie-gokken'));
  const taken = s.signup_list.filter((x) => !x.removed).length;
  const paidN = s.signup_list.filter((x) => !x.removed && x.paid).length;
  const max = Number(s.settings.max_spots || 29);
  if (s.kind === 'signup' || s.kind === 'announce') {
    const sp = s.spots || { paid: paidN, pending: 0, waiting: 0 };
    st.push(stat(`${sp.paid}/${max}`, 'Ich bin dabei!'), stat(sp.pending, 'Pinpas halen'), stat(sp.queued ?? 0, 'In de rij'));
    if (sp.waiting) st.push(stat(sp.waiting, 'wachtlijst'));
  }
  ui.stats.replaceChildren(...st);

  ui.next.textContent = nxt ? `Volgende: ${stepName(nxt)}` : 'Klaar: de inschrijving staat open';
  ui.next.disabled = !nxt;
  ui.back.disabled = s.step === 0;

  if (!settingsFilled) {
    ui.pay.value = s.settings.pay_url || ''; ui.wa.value = s.settings.whatsapp_url || '';
    ui.wbw.value = s.settings.wbw_url || ''; ui.max.value = max;
    ui.minutes.value = s.settings.pay_minutes || 3; ui.house.value = s.settings.house_url || '';
    ui.jump.replaceChildren(...s.all_steps.map((x) => el('option', { value: x.idx, text: `${x.idx + 1}. ${stepName(x)}` })));
    settingsFilled = true;
  }
  // Gekozen stap blijft staan tot je op "Ga naar deze stap" tikt; daarna volgt de lijst weer de huidige stap
  if (ui.jumpChosen == null || Number(ui.jumpChosen) === s.step) { ui.jumpChosen = null; ui.jump.value = String(s.step); }
  jumpState();

  // de aftelklok telt niet mee, anders bouwt de lijst elke seconde opnieuw op (en vergeet hij een half bevestigde knop)
  const listsKey = JSON.stringify([s.signup_list.map((x) => ({ ...x, pay_left: x.pay_left == null })), s.guess_list,
    s.player_list.map((p) => [p.id, p.removed, p.score])]);
  const clock = (sec) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
  const extra = (x) => [x.manual ? 'handmatig toegevoegd' : '', !x.is_host && !x.phone ? 'nog niet op een telefoon' : '',
    x.claim_code ? (x.claim_by === 'self' ? 'overdracht klaargezet door deelnemer' : 'link voor de telefoon klaargezet') : ''].filter(Boolean).join(' · ');
  const state = (x) => x.removed
    ? (x.cancelled ? `zelf afgemeld${x.paid ? '; had betaald: aanbetaling terug als iemand de plek overneemt' : ''}` : 'verwijderd')
    : [baseState(x), extra(x)].filter(Boolean).join(' · ');
  const baseState = (x) => x.is_host ? (x.paid ? 'organisator, Ich bin dabei!' : 'organisator, komt zo binnen')
    : x.paid ? (x.paid_self ? 'Ich bin dabei! (zelf gemeld)' : 'Ich bin dabei!')
    : x.pos == null ? 'komt zo binnen'
    : x.pos > max ? (x.moved ? 'wachtlijst (tijd was om)' : 'wachtlijst')
    : `${x.pay_started ? 'Pinpas halen (op de betaallink getikt)' : 'In de rij'}${x.pay_left != null ? `, nog ${clock(x.pay_left)}` : ''}`;
  if (listsKey !== lastLists) {
    lastLists = listsKey;
    ui.signupSum.textContent = `Inschrijvingen (${taken}${taken > max ? `, waarvan ${taken - max} wachtlijst` : ''}, ${paidN} betaald)`;
    if (edit && !s.signup_list.some((x) => x.id === edit.id && !x.removed)) edit = null;
    const focused = document.activeElement?.hasAttribute?.('data-edit');
    ui.signups.replaceChildren(...(s.signup_list.length ? s.signup_list.flatMap((x) => [el('div', { class: `item su${x.removed ? ' off' : ''}${x.pos > max ? ' wait' : ''}${x.pay_started && !x.paid ? ' busy' : ''}` },
      el('span', { class: 'pos', text: x.removed ? '–' : x.pos > max ? `w${x.pos - max}` : x.pos }),
      el('span', { class: 'grow' }, x.full_name,
        x.prev_names?.length ? el('span', { class: 'was', text: ` (was ${x.prev_names[x.prev_names.length - 1]})` }) : null,
        el('small', { 'data-sid': x.id, text: state(x) })),
      x.removed ? null : el('button', { type: 'button', onclick: () => toggleEdit(x), text: edit?.id === x.id ? 'Sluit' : 'Wijzig' }),
      x.removed ? null : x.paid
        ? confirmBtn('Betaald ✓', 'Zet op niet betaald?', () => setPaid(x), 'paid')
        : el('button', { type: 'button', onclick: () => setPaid(x), text: 'Markeer betaald' }),
      x.removed ? el('button', { type: 'button', onclick: () => setSignup(x), text: 'Zet terug' })
        : confirmBtn('Verwijder', 'Zeker? Wachtlijst schuift door', () => setSignup(x), 'del')),
      edit?.id === x.id ? editPanel(x) : null].filter(Boolean))
      : [el('p', { class: 'muted', text: 'Nog niemand ingeschreven.' })]));
    if (focused) { const n = ui.signups.querySelector('[data-edit]'); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } }
    if (edit?.scroll) { edit.scroll = false; ui.signups.querySelector('.su-edit')?.scrollIntoView({ block: 'nearest' }); }
    if (!ui.addForm.hidden) { fillAfter(); addPreview(); }
    const gl = s.guess_list || [];
    ui.guessSum.textContent = `Connectie-gokken (${gl.length}${gl.length ? `, ${gl.filter((g) => g.correct).length} goed` : ''})`;
    ui.guesses.replaceChildren(...(gl.length ? gl.map((g) => el('div', { class: `item${g.correct ? ' ok' : ''}` },
      el('span', { class: 'pos', text: g.at_q > 10 ? 'wolk' : `v${g.at_q}` }),
      el('span', { class: 'grow' }, el('b', { text: g.name }), ` ${g.guess}`),
      el('span', { class: 'muted', text: g.correct ? 'goed' : 'fout' })))
      : [el('p', { class: 'muted', text: 'Nog niemand heeft gegokt. Dat kan tijdens ronde 1 met de knop ‘Ik weet de connectie!’.' })]));
    ui.playerSum.textContent = `Spelers (${s.player_list.filter((p) => !p.removed).length})`;
    ui.players.replaceChildren(...s.player_list.map((p) => el('div', { class: `item${p.removed ? ' off' : ''}` },
      el('span', { class: 'grow', text: p.name }), el('span', { class: 'muted', text: fmt(p.score) }),
      el('button', { type: 'button', onclick: () => setPlayer(p), text: p.removed ? 'Zet terug' : 'Verwijder' }))));
  }
  for (const x of s.signup_list) {
    const n = ui.signups.querySelector(`[data-sid="${x.id}"]`);
    if (n) n.textContent = state(x);
  }
}

/* ---------- flyer (A4, pdf) met de stand van nu ---------- */
const STICKER = 'Bij een lange wachtlijst zal er eventueel gekeken worden naar een extra huis';
const loadScript = (src) => new Promise((ok, fail) => {
  if (document.querySelector(`script[src="${src}"]`)) return ok();
  const n = document.createElement('script');
  n.src = src; n.onload = ok; n.onerror = () => fail(new Error(`${src} laden lukte niet`));
  document.head.append(n);
});
async function makeFlyer(btn) {
  const label = btn.textContent;
  btn.disabled = true;
  btn.textContent = 'Flyer maken…';
  try {
    await Promise.all([loadScript('assets/vendor/jspdf.umd.min.js'), loadScript('assets/vendor/qrcode.js')]);
    const [{ buildFlyer }, { default: fonts }] = await Promise.all([import('./flyer.js'), import('./vendor/flyer-fonts.js')]);
    const s = await rpc('host_state', { p_pin: pin });   // altijd de stand van dit moment
    const doc = buildFlyer({ jsPDF: window.jspdf.jsPDF, fonts, qrcode: window.qrcode, data: {
      announce: s.announce || {}, max: Number(s.settings.max_spots || 29),
      list: s.signup_list.filter((x) => !x.removed && x.pos != null),
      url: new URL('.', location.href).href, stamp: new Date(), sticker: STICKER } });
    const d = new Date(), p2 = (v) => String(v).padStart(2, '0');
    doc.save(`Winterberg-flyer-${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}.pdf`);
    ui.status.textContent = 'Flyer gedownload';
  } catch (e) {
    ui.status.textContent = `Flyer maken lukte niet: ${e.message}`;
  }
  btn.disabled = false;
  btn.textContent = label;
}

/* ---------- inschrijvingen corrigeren ---------- */
let edit = null;   // { id, value }: open bewerkpaneel bij één inschrijving
const ticketUrl = (code) => new URL(`./?ticket=${code}`, location.href).href;
function toggleEdit(x) {
  edit = edit?.id === x.id ? null : { id: x.id, value: null, after: undefined, scroll: true };
  lastLists = '';
  update();
}
function editPanel(x) {
  const inp = el('input', { 'data-edit': '', maxlength: 60, value: edit.value ?? x.full_name, 'aria-label': 'Voor- en achternaam',
    oninput: (e) => { edit.value = e.target.value; } });
  const kids = [el('form', { class: 'su-name', onsubmit: async (e) => {
    e.preventDefault();
    const err = await act(() => rpc('host_rename_signup', { p_pin: pin, p_id: x.id, p_full_name: inp.value }), 'Naam opgeslagen');
    if (!err) edit.value = null;
  } }, inp, el('button', { class: 'btn', type: 'submit', text: 'Opslaan' }))];
  if (x.prev_names?.length) kids.push(el('p', { class: 'muted', text: `Eerdere namen: ${x.prev_names.join(', ')}` }));
  if (!x.is_host) kids.push(moveBox(x));
  if (!x.is_host) {
    kids.push(el('p', { class: 'muted', text: `${x.phone ? 'Staat op een telefoon.' : 'Staat nog niet op een telefoon.'}${
      x.claim_by === 'self' ? ' De deelnemer heeft een overdracht klaargezet.' : ''}` }));
    if (x.claim_code) kids.push(linkBox(ticketUrl(x.claim_code), x));
    else kids.push(el('button', { class: 'btn ghost', type: 'button',
      text: x.phone ? 'Link om het ticket naar een andere telefoon te zetten' : 'Maak een link voor de telefoon',
      onclick: () => act(() => rpc('host_claim_link', { p_pin: pin, p_id: x.id })) }));
  }
  return el('div', { class: 'su-edit' }, ...kids);
}
// Andere plek in de rij of op de wachtlijst, met vooraf wat dat voor anderen betekent
function moveBox(x) {
  const list = liveList();
  const i = list.findIndex((y) => y.id === x.id);
  const prevId = i > 0 ? String(list[i - 1].id) : '';
  if (edit.after === undefined) edit.after = prevId;
  const note = el('p', { class: 'muted', role: 'status' });
  const btn = el('button', { class: 'btn ghost', type: 'button', text: 'Verplaats', onclick: async () => {
    const err = await act(() => rpc('host_move_signup', { p_pin: pin, p_id: x.id, p_after: edit.after === '' ? null : Number(edit.after) }), 'Verplaatst');
    if (!err) edit.after = undefined;
  } });
  const show = () => {
    const same = edit.after === prevId || (edit.after === '' && i === list.length - 1);
    note.textContent = same ? 'Staat al op deze plek.' : placeText(list, x, edit.after);
    btn.disabled = same;
  };
  const sel = el('select', { 'aria-label': 'Plek in de rij', onchange: (e) => { edit.after = e.target.value; show(); } },
    el('option', { value: '', text: 'Achteraan' }),
    ...list.filter((y) => y.id !== x.id).map((y) => el('option', { value: String(y.id), text: `Direct achter ${posLabel(y)}. ${y.full_name}` })));
  sel.value = edit.after;
  show();
  return el('div', { class: 'su-move' }, el('b', { text: 'Plek in de rij' }), el('div', { class: 'su-name' }, sel, btn), note);
}
const posLabel = (y) => { const max = Number(S?.settings.max_spots || 29); return y.pos > max ? `w${y.pos - max}` : y.pos; };
// Waar komt iemand terecht als hij direct achter afterId komt ('' = achteraan), en wie schuift er daardoor?
function placeText(list, item, afterId) {
  const max = Number(S?.settings.max_spots || 29);
  const rest = list.filter((y) => y.id !== item.id);
  const at = afterId === '' ? rest.length : rest.findIndex((y) => String(y.id) === afterId) + 1;
  const next = [...rest.slice(0, at), item, ...rest.slice(at)];
  const inBefore = new Set(list.slice(0, max).map((y) => y.id));
  const inAfter = new Set(next.slice(0, max).map((y) => y.id));
  const pos = at + 1;
  const name = item.full_name || 'De nieuwe persoon';
  const out = next.filter((y) => y.id !== item.id && inBefore.has(y.id) && !inAfter.has(y.id));
  const got = next.filter((y) => y.id !== item.id && !inBefore.has(y.id) && inAfter.has(y.id));
  const names = (arr) => arr.map((y) => `${y.full_name}${y.paid ? ' (heeft al betaald)' : ''}`).join(', ');
  let t = pos > max ? `${name} komt op de wachtlijst (plek ${pos - max}).` : `${name} komt op plek ${pos}.`;
  if (out.length) t += ` Daardoor schuift ${names(out)} naar de wachtlijst.`;
  if (got.length) t += ` Daardoor krijgt ${got.map((y) => y.full_name).join(', ')} een plek (met de betaallink).`;
  return t;
}
function linkBox(url, x) {
  const msg = `Hoi ${x.full_name.split(' ')[0]}, je ticket voor Winterberg staat klaar. Open deze link op je telefoon:`;
  return el('div', { class: 'su-link' },
    el('input', { readonly: true, value: url, 'aria-label': 'Link voor de telefoon', onfocus: (e) => e.target.select() }),
    el('div', { class: 'row2' },
      el('button', { class: 'btn ghost', type: 'button', text: 'Kopieer link', onclick: async () => {
        try { await navigator.clipboard.writeText(url); ui.status.textContent = 'Link gekopieerd'; } catch { ui.status.textContent = url; }
      } }),
      el('a', { class: 'btn ghost', href: `https://wa.me/?text=${encodeURIComponent(`${msg} ${url}`)}`, target: '_blank', rel: 'noopener', text: 'Via WhatsApp' })));
}
const liveList = () => (S?.signup_list || []).filter((x) => !x.removed && x.pos != null);
function toggleAdd(on) {
  ui.addForm.hidden = !on;
  ui.addBtn.hidden = on;
  if (on) { fillAfter(); addPreview(); setTimeout(() => ui.addName.focus(), 50); } else ui.addName.value = '';
}
function fillAfter() {
  const keep = ui.addAfter.value;
  const max = Number(S?.settings.max_spots || 29);
  ui.addAfter.replaceChildren(el('option', { value: '', text: 'Achteraan' }),
    ...liveList().map((x) => el('option', { value: String(x.id), text: `Direct achter ${posLabel(x)}. ${x.full_name}` })));
  if ([...ui.addAfter.options].some((o) => o.value === keep)) ui.addAfter.value = keep;
}
// Laat vooraf zien waar de nieuwe persoon komt en wie er eventueel naar de wachtlijst schuift
function addPreview() {
  if (!S || ui.addForm.hidden) return;
  const t = placeText(liveList(), { id: 'nieuw', full_name: ui.addName.value.trim() }, ui.addAfter.value);
  ui.addNote.textContent = t.includes('naar de wachtlijst.') ? `${t} Wil je dat niet, verhoog dan eerst het aantal plekken.` : t;
}
async function addSignup(e) {
  e.preventDefault();
  const v = ui.addSki.value;
  let res = null;
  const err = await act(async () => {
    res = await rpc('host_add_signup', { p_pin: pin, p_full_name: ui.addName.value, p_skier: v === '' ? null : v === 'true',
      p_paid: ui.addPaid.checked, p_after: ui.addAfter.value ? Number(ui.addAfter.value) : null });
  }, 'Toegevoegd. Maak hieronder een link om het ticket op de telefoon te zetten.');
  if (!err && res) { toggleAdd(false); edit = { id: res.id, value: null, scroll: true }; lastLists = ''; }
}

/* ---------- acties ---------- */
async function setSignup(x) {
  await act(() => rpc('host_set_signup', { p_pin: pin, p_id: x.id, p_removed: !x.removed }));
}
async function setPaid(x) {
  await act(() => rpc('host_set_paid', { p_pin: pin, p_id: x.id, p_paid: !x.paid }));
}
async function setPlayer(p) {
  await act(() => rpc('host_set_player', { p_pin: pin, p_id: p.id, p_removed: !p.removed }));
}
async function saveSettings(e) {
  e.preventDefault();
  await act(() => rpc('host_set_settings', { p_pin: pin, p_pay: ui.pay.value, p_whatsapp: ui.wa.value, p_wbw: ui.wbw.value,
    p_max: Number(ui.max.value), p_minutes: Number(ui.minutes.value) || 3, p_house: ui.house.value }), 'Opgeslagen');
}
function jumpState() {
  const to = Number(ui.jump.value);
  ui.jumpBtn.disabled = !S || !Number.isFinite(to) || to === S.step;
}
async function jump() {
  const to = Number(ui.jump.value);
  if (!Number.isFinite(to) || to === S.step) return;
  ui.jumpBtn.disabled = true;
  const err = await act(() => rpc('host_goto', { p_pin: pin, p_from: S.step, p_to: to }));
  if (!err) ui.jumpChosen = null;
}
async function reset(scope) {
  await act(() => rpc('host_reset', { p_pin: pin, p_scope: scope }),
    scope === 'all' ? 'Alles gewist. De quiz staat weer op het wachtscherm.' : 'Antwoorden gewist. De quiz staat weer op het wachtscherm.');
}
async function act(fn, okMsg) {
  let err = null;
  try { await fn(); if (okMsg) ui.status.textContent = okMsg; }
  catch (e) { err = e.message; ui.status.textContent = e.message; }
  loop.refresh();
  return err;
}
async function copyList() {
  const max = Number(S.settings.max_spots || 29);
  const rows = S.signup_list.filter((x) => !x.removed).map((x) => `${x.pos}. ${x.full_name}${x.paid ? ' (betaald)' : ''}${x.pos > max ? ' – wachtlijst' : ''}`);
  try { await navigator.clipboard.writeText(rows.join('\n')); ui.status.textContent = 'Lijst gekopieerd'; }
  catch { ui.status.textContent = rows.join(' · '); }
}

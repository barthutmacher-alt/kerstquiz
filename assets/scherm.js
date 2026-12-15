import { configured, rpc, stateLoop, el, icon, fmt, stripes, timeLeft, setupMissing, reducedMotion } from './core.js';
import { sound } from './sound.js';
import { mountDecor, snowCanvas } from './decor.js';
import { confettiShow } from './confetti.js';
import { buildCover } from './cover.js';

const app = document.getElementById('app');
if (!configured) { setupMissing(app); throw new Error('config ontbreekt'); }

const joinUrl = new URL('.', location.href).href;
const joinShort = joinUrl.replace(/^https?:\/\//, '').replace(/\/$/, '');
let S = null, viewKey = '', raf = 0, timers = [], lastTickSec = null, stopConfetti = null, stopCover = null;

mountDecor();
// Geluid staat standaard aan; de browser laat het pas klinken na één klik of toets ergens op de pagina.
const soundBtn = el('button', { class: 'sound-btn', type: 'button', onclick: () => {
  if (sound.on && !sound.live) return setTimeout(soundLabel, 300);   // deze klik zet het geluid vrij
  sound.toggle();
  soundLabel();
} });
function soundLabel() {
  soundBtn.textContent = !sound.on ? 'Geluid aan' : sound.live ? 'Geluid uit' : 'Klik ergens om het geluid te starten';
  soundBtn.classList.toggle('waiting', sound.on && !sound.live);
}
sound.onUnlock(soundLabel);
setTimeout(soundLabel, 500);
if (new URLSearchParams(location.search).has('preview')) sound.disable();
else document.body.append(soundBtn);
soundLabel();

stateLoop({
  fetch: () => rpc('get_state', { p_token: null, p_screen: true }),
  onState: (s) => {
    if (!s) return;
    S = s;
    render();
  },
  intervalFor: (s) => (!s ? 3000 : s.kind === 'question' || s.kind === 'lobby' ? 1000 : s.kind === 'signup' ? 2000 : 3000),
});

/* ---------- opbouw ---------- */
const qrSvg = (url) => {
  const q = window.qrcode(0, 'M');
  q.addData(url);
  q.make();
  const box = el('div', { class: 'qr', role: 'img', 'aria-label': `QR-code naar ${url}` });
  box.innerHTML = q.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
  return box;
};
const joinMini = (cls = 'join-mini') => el('div', { class: cls },
  el('p', {}, el('b', { text: 'Later binnen?' }), 'Scan en doe mee'), qrSvg(joinUrl));

function frame(main, { qr = true, top = true } = {}) {
  const s = S;
  const meta = el('div', { class: 'meta' },
    s.q && !s.q.practice && (s.kind === 'question' || s.kind === 'answer') ? el('span', {}, 'Vraag ', el('b', { text: s.q.num }), ` van ${s.q.total}`) : null,
    s.conn && s.conn.open ? el('span', {}, el('b', { 'data-bind': 'guesses', text: s.conn.guesses }), ' gokken op de connectie') : null,
    null);
  app.classList.toggle('bare', !top);
  app.replaceChildren(...[
    top ? el('header', { class: 'sc-top' }, el('span', { class: 'brand', text: 'Kerstquiz' }), stripes(), meta, qr ? joinMini() : null) : null,
    el('main', { class: 'sc-main' }, main)].filter(Boolean));
}

function later(ms, fn) { timers.push(setTimeout(fn, Math.max(0, ms))); }

function render() {
  const key = `${S.kind}:${S.step}`;
  if (key !== viewKey) {
    viewKey = key;
    timers.forEach(clearTimeout); timers = [];
    cancelAnimationFrame(raf);
    if (stopConfetti) { stopConfetti(); stopConfetti = null; }
    if (stopCover) { stopCover(); stopCover = null; }
    document.querySelector('.searchlights')?.remove();
    document.body.classList.toggle('kind-signup', S.kind === 'signup');
    document.body.dataset.kind = S.kind;
    snowCanvas.density = S.kind === 'announce' || S.kind === 'signup' ? 220 : S.kind === 'podium' || S.kind === 'cover' ? 120 : 70;
    draw();
  } else update();
}

function update() {
  app.querySelectorAll('[data-bind="players"]').forEach((n) => (n.textContent = S.players));
  app.querySelectorAll('[data-bind="answered"]').forEach((n) => (n.textContent = S.answered ?? 0));
  app.querySelectorAll('[data-bind="guesses"]').forEach((n) => (n.textContent = S.conn?.guesses ?? 0));
  if (S.kind === 'lobby') fillChips(app.querySelector('.chips'), S.names || [], 60);
  if (S.kind === 'signup') updateSignup();
}

function draw() {
  const s = S;
  switch (s.kind) {
    case 'cover': return drawCover();
    case 'lobby': return drawLobby(s);
    case 'round_intro': return frame(el('div', { class: 'sc-fill intro' }, el('h1', { text: s.label }), stripes(), el('p', { text: s.sub || '' })));
    case 'video': return drawVideoIntro(s);
    case 'question': return drawQuestion(s);
    case 'answer': return drawAnswer(s);
    case 'leaderboard': return drawBoard(s);
    case 'connection': return drawConnCloud(s);
    case 'connection_reveal': return drawConnReveal(s);
    case 'podium': return drawPodium(s);
    case 'announce': return drawAnnounce(s);
    case 'signup': return drawSignup(s);
    default: return frame(el('div', { class: 'sc-fill' }, el('h1', { text: 'Even geduld…' })));
  }
}

/* ---------- wachtscherm ---------- */
function drawCover() {
  const c = buildCover();
  stopCover = c.stop;
  app.classList.add('bare');
  app.replaceChildren(c.el);
}

/* ---------- lobby ---------- */
function fillChips(box, names, max) {
  if (!box) return;
  const have = new Set([...box.children].map((c) => c.dataset.k));
  const list = names.slice(0, max);
  const keys = list.map((n, i) => `${n}#${list.length - i}`);
  if (keys.length === have.size && keys.every((k) => have.has(k))) return;
  box.replaceChildren(...list.map((n, i) => el('span', { dataset: { k: keys[i] }, text: n })));
}

function drawLobby(s) {
  const chips = el('div', { class: 'chips', 'aria-live': 'polite' });
  frame(el('div', { class: 'lobby' },
    el('div', {}, qrSvg(joinUrl), el('p', { class: 'scan', text: 'Scan de code en doe mee' })),
    el('div', { class: 'count' },
      el('span', { class: 'big-num', 'data-bind': 'players', text: s.players }),
      el('p', { text: "collega's doen mee." }),
      chips)), { qr: false });
  fillChips(chips, s.names || [], 60);
}

/* ---------- vraag ---------- */
function clock(s) {
  const R = 46, C = 2 * Math.PI * R;
  const ring = el('div', { class: 'clock' });
  ring.innerHTML = `<svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="${R}" fill="none" stroke="#22525B" stroke-width="8"/><circle data-ring cx="50" cy="50" r="${R}" fill="none" stroke="#F6C445" stroke-width="8" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="0"/></svg>`;
  ring.append(el('span', { class: 'big-num', 'data-bind': 'sec', text: Math.ceil(timeLeft(s)) }),
    el('span', { class: 'lbl' }, el('b', { 'data-bind': 'answered', text: s.answered ?? 0 }), ` / `, el('span', { 'data-bind': 'players', text: s.players }), ' geantwoord'));
  ring._C = C;
  return ring;
}

function qHead(s, media, withClock) {
  const q = s.q;
  return el('div', { class: `qhead${media ? ' has-img' : ''}` },
    el('p', { class: 'qt' }, q.practice ? el('small', { text: 'Oefenvraag, telt niet mee' }) : null, q.text),
    media ? (q.image_credit && media.tagName === 'IMG'
      ? el('div', { class: 'qimg has-credit' }, media, el('span', { class: 'credit', text: q.image_credit }))
      : el('div', { class: 'qimg' }, media)) : null,
    withClock ? clock(s) : el('div'));
}

/* Beeld bij de vraag: foto, of een filmpje dat tijdens de vraag bevriest en bij het antwoord doorspeelt */
function media(s, phase) {
  const q = s.q;
  if (phase === 'answer' && s.reveal.images?.length) return cropGrid(s.reveal.images);
  if (q.video && q.video_mode === 'intro') return phase === 'question' ? stillEl(q) : videoEl(q, 'answer', s);
  if (q.video) return videoEl(q, phase, s);
  if (q.images?.length && !(phase === 'answer' && s.reveal.image)) return qSlides(q.images);
  const image = phase === 'answer' ? (s.reveal.image || q.image) : q.image;
  return image ? el('img', { src: image, alt: '' }) : null;
}

/* Wisselende foto's bij een vraag */
function qSlides(urls) {
  const box = el('div', { class: 'qslides' }, urls.map((u, i) => el('img', { src: u, alt: '', class: i ? '' : 'on' })));
  let n = 0;
  const tick = () => {
    if (!box.isConnected) return;
    const imgs = box.querySelectorAll('img');
    imgs[n % imgs.length].classList.remove('on');
    n++;
    imgs[n % imgs.length].classList.add('on');
    later(2600, tick);
  };
  later(2600, tick);
  return box;
}

/* Foto's bij het antwoord, elk uitgesneden tot het stuk dat ertoe doet */
function cropGrid(list) {
  return el('div', { class: `cropgrid n${list.length}` }, list.map((x, i) => {
    const [x0, y0, x1, y1] = x.crop || [0, 0, 1, 1];
    const cw = x1 - x0, ch = y1 - y0;
    const img = el('img', { src: x.url, alt: '' });
    img.style.cssText = `width:${100 / cw}%;height:${100 / ch}%;left:${(-x0 / cw) * 100}%;top:${(-y0 / ch) * 100}%`;
    const box = el('div', { class: 'crop' }, img);
    const ar = ((x.ratio || 1) * cw) / ch;
    box.style.aspectRatio = String(ar);
    box.style.width = `min(100%, ${(list.length > 2 ? 12.5 : 26) * ar}vw)`;
    box.style.animationDelay = `${0.35 + i * 0.45}s`;
    return box;
  }));
}

/* Stilstaand beeld van het filmpje op het moment dat het bevroor */
function stillEl(q) {
  const v = el('video', { playsinline: true, preload: 'auto', muted: true, poster: q.video.replace(/=m\d+$/, '=w1600-h1200') });
  v.muted = true;
  v.addEventListener('loadedmetadata', () => { v.currentTime = Number(q.video_at || 0); }, { once: true });
  v.src = q.video;
  return v;
}

function videoEl(q, phase, s) {
  const poster = q.video.replace(/=m\d+$/, '=w1600-h1200');
  const at = Number(q.video_at || 0);
  const v = el('video', { playsinline: true, preload: 'auto', poster });
  v.muted = !sound.live;
  v.addEventListener('error', () => v.replaceWith(el('img', { src: poster, alt: '' })), { once: true });
  const play = () => v.play().catch(() => { v.muted = true; v.play().catch(() => {}); });
  v.addEventListener('loadedmetadata', () => {
    if (phase === 'question') {
      // Scherm net herladen midden in de vraag? Dan meteen het bevroren beeld.
      if ((s.elapsed || 0) > at + 1.5) { v.currentTime = at; return; }
      play();
      const watch = () => {
        if (!v.isConnected) return;
        if (v.currentTime >= at) { v.pause(); v.currentTime = at; return; }
        requestAnimationFrame(watch);
      };
      requestAnimationFrame(watch);
    } else if (q.video_mode === 'reveal') {
      play();
    } else {
      v.addEventListener('seeked', play, { once: true });
      v.currentTime = at;
    }
  }, { once: true });
  v.src = q.video;
  return v;
}

function tiles(q, reveal) {
  const max = reveal ? Math.max(1, ...reveal.dist) : 1;
  return el('div', { class: `tiles${reveal ? ' revealed' : ''}` }, q.options.map((o, i) => {
    const right = reveal && reveal.correct.includes(i);
    const t = el('div', { class: `tile c${i}${reveal ? (right ? ' right' : ' wrong') : ''}` },
      icon(i),
      el('span', { text: o }),
      reveal ? el('span', { class: 'cnt', text: reveal.dist[i] }) : el('span'),
      reveal ? el('span', { class: 'bar' }) : null);
    if (reveal) requestAnimationFrame(() => requestAnimationFrame(() => { t.querySelector('.bar').style.width = `${(reveal.dist[i] / max) * 100}%`; }));
    return t;
  }));
}

/* Filmpje zo groot mogelijk in zijn vak, zonder zwarte randen */
function fitVideo(v) {
  const fit = () => {
    const box = v.parentElement;
    if (!box || !v.videoWidth) return;
    const ar = v.videoWidth / v.videoHeight;
    const W = box.clientWidth, H = box.clientHeight;
    const w = Math.min(W, H * ar);
    v.style.width = `${w}px`; v.style.height = `${w / ar}px`;
  };
  v.addEventListener('loadedmetadata', () => {
    fit();
    if (v.parentElement && window.ResizeObserver) new ResizeObserver(fit).observe(v.parentElement);
  });
  return v;
}

/* Eerst alleen het filmpje, groot; het bevriest op het spannende moment */
function drawVideoIntro(s) {
  const v = fitVideo(videoEl(s.q, 'question', s));
  frame(el('div', { class: 'vid-only' }, v), { qr: false, top: false });
}

function drawQuestion(s) {
  const q = s.q;
  const body = q.kind === 'estimate'
    ? el('p', { class: 'est-wait', text: `Typ je schatting op je telefoon${q.unit ? ` (in ${q.unit})` : ''}. Wie er het dichtst bij zit, krijgt de meeste punten.` })
    : tiles(q, null);
  const m = media(s, 'question');
  frame(el('div', { class: `qwrap${m ? ' has-img' : ''}` }, qHead(s, m, true), body));
  if ((s.elapsed || 0) < 2) sound.whoosh();
  lastTickSec = null;
  const ring = app.querySelector('.clock');
  const circle = app.querySelector('[data-ring]');
  const step = () => {
    if (!S || S.kind !== 'question') return;
    const left = timeLeft(S);
    const sec = Math.ceil(left);
    const secEl = app.querySelector('[data-bind="sec"]');
    if (secEl) secEl.textContent = sec;
    if (circle) circle.setAttribute('stroke-dashoffset', String(ring._C * (1 - left / S.q.duration)));
    ring?.classList.toggle('done', left <= 0);
    if (sec !== lastTickSec) {
      if (sec <= 5 && sec > 0) sound.tick();
      if (sec === 0 && lastTickSec !== null) sound.buzz();
      lastTickSec = sec;
    }
    raf = requestAnimationFrame(step);
  };
  step();
}

function drawAnswer(s) {
  const q = s.q, r = s.reveal;
  if (q.video && q.video_mode) return drawVideoAnswer(s);
  const m = media(s, 'answer');
  let body;
  if (q.kind === 'estimate') {
    body = el('div', { class: 'est' },
      el('div', {}, el('div', { class: 'ans', text: `${q.unit ? q.unit + ' ' : ''}${fmt(r.correct_num)}` })),
      el('div', {},
        el('p', { class: 'muted', text: 'Het dichtst bij:' }),
        el('ol', {}, r.closest.map((c, i) => el('li', {}, el('b', { text: `${i + 1}.` }), `${c.name}: ${q.unit ? q.unit + ' ' : ''}${fmt(c.value)}`))),
        r.avg !== null ? el('p', { class: 'avg', text: `Gemiddelde schatting: ${q.unit ? q.unit + ' ' : ''}${fmt(r.avg)}` }) : null,
        r.explanation ? el('p', { class: 'explain-sc', text: r.explanation }) : null));
  } else {
    body = el('div', {}, tiles(q, r), r.explanation ? el('p', { class: 'explain-sc', text: r.explanation }) : null);
  }
  if (q.layout === 'photo' && m && q.kind !== 'estimate') {
    return frame(el('div', { class: 'pa' },
      el('div', { class: 'pa-side' }, el('p', { class: 'qt', text: q.text }), body),
      el('div', { class: 'pa-img' }, m)));
  }
  frame(el('div', { class: `qwrap${m ? ' has-img' : ''}` }, qHead(s, m, false), body));
  sound.ding();
}

/* Antwoord bij een filmpje: het filmpje groot, de antwoorden ernaast. Bij een uitgestelde onthulling
   (reveal_delay) blijft het goede antwoord verborgen tot het filmpje klaar is. */
function drawVideoAnswer(s) {
  const q = s.q, r = s.reveal;
  const v = fitVideo(videoEl(q, 'answer', s));
  const side = el('div', { class: 'va-side' });
  const portrait = q.video_mode === 'reveal';
  frame(el('div', { class: `va${portrait ? ' portrait' : ''}` }, el('div', { class: 'va-vid' }, v), side));
  const showTiles = (revealed) => {
    side.replaceChildren(...[
      el('p', { class: 'qt', text: q.text }),
      tiles(q, revealed ? r : null),
      revealed && r.explanation ? el('p', { class: 'explain-sc', text: r.explanation }) : null].filter(Boolean));
  };
  const delay = Number(r.delay || 0);
  const left = delay - (s.elapsed || 0);
  if (left > 0.3) {
    showTiles(false);
    let done = false;
    const go = () => { if (done || !side.isConnected) return; done = true; showTiles(true); sound.ding(); };
    v.addEventListener('ended', go, { once: true });
    later(left * 1000, go);
  } else {
    showTiles(true);
    sound.ding();
  }
}

/* ---------- stand ---------- */
function drawBoard(s) {
  frame(el('div', { class: 'sc-fill' }, el('div', { class: 'board' },
    el('h2', { text: s.label }),
    s.top.slice(0, 5).map((t) => el('div', { class: 'row' },
      el('span', { class: 'n', text: t.rank }), el('span', { class: 'nm', text: t.name }), el('span', { class: 's', text: fmt(t.score) }))),
    s.top.length === 0 ? el('p', { class: 'muted', text: 'Nog niemand heeft punten.' }) : null)));
  sound.podiumStep();
}

/* ---------- de connectie van ronde 1 ---------- */
// Vaste plekken rond het midden (x%, y%). De langste woorden krijgen de plekken boven en onder.
const SPOTS = [[50, 11], [50, 80], [19, 13], [81, 13], [21, 79], [79, 79], [11, 37], [89, 37], [11, 59], [89, 59]];
const TILT = [-1.5, 1, 1.5, -1, -.8, 1.8, .8, -1.8, 1.2, -.8];
const SIZE = [1.08, 1, .96, 1.05, .98, 1.02, .95, 1, 1.06, .97];

function placeWords(words) {
  const order = words.map((w, i) => i).sort((a, b) => words[b].word.length - words[a].word.length);
  const spotOf = [];
  order.forEach((wi, k) => { spotOf[wi] = SPOTS[k]; });
  return words.map((w, i) => ({ ...w, i, x: spotOf[i][0], y: spotOf[i][1] }));
}

function drawConnCloud(s) {
  const placed = placeWords(s.words);
  frame(el('div', { class: 'conn-sc' },
    placed.map((w) => el('div', { class: 'cw', style: `left:${w.x}%;top:${w.y}%;--tilt:${TILT[w.i]}deg;--sz:${SIZE[w.i]};animation-delay:${0.3 + w.i * 0.32}s` },
      el('span', { class: 'word', text: w.word }))),
    el('div', { class: 'conn-mid ask' },
      el('p', { class: 'q', text: 'Wat verbindt deze tien antwoorden?' }),
      el('p', { class: 'sub' }, 'Laatste kans op je telefoon, nog 100 punten. ', el('b', { 'data-bind': 'guesses', text: s.conn ? s.conn.guesses : 0 }), ' gokken tot nu toe.'))));
  sound.whoosh();
}

function drawConnReveal(s) {
  const placed = placeWords(s.words);
  const step = reducedMotion() ? 0.05 : 0.7;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 100 100');
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('class', 'conn-lines');
  svg.setAttribute('aria-hidden', 'true');
  placed.forEach((w, k) => {
    const ln = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    ln.setAttribute('x1', w.x); ln.setAttribute('y1', w.y); ln.setAttribute('x2', 50); ln.setAttribute('y2', 50);
    ln.setAttribute('pathLength', '1');
    ln.setAttribute('style', `animation-delay:${0.4 + k * step}s`);
    svg.append(ln);
  });
  const ans = (s.answer || '').toUpperCase();
  const done = 0.4 + placed.length * step + 0.3;      // trap 1: het woord valt
  const stage2 = done + 3.6;                          // trap 2: de snelste drie vallen in
  const cs = s.conn_stats || {};
  const top = cs.top || [];
  const when = (q) => (q === 0 ? 'nog vóór vraag 1' : q > 10 ? 'bij de woordwolk' : `bij vraag ${q}`);
  const board = el('section', { class: 'conn-top', 'aria-live': 'polite' },
    el('h2', { text: top.length ? 'Het snelst gezien' : 'Niemand zag het' }),
    top.length
      ? el('ol', {}, top.map((t, i) => el('li', { class: `r${i + 1}`, style: `animation-delay:${0.5 + (top.length - 1 - i) * 0.55}s` },
          el('span', { class: 'n', text: i + 1 }),
          el('span', { class: 'nm', text: t.name }),
          el('span', { class: 'at', text: when(t.at_q) }),
          el('span', { class: 'b', text: `+${fmt(t.bonus)}` }))))
      : el('p', { class: 'none', text: 'Dan was het een goede ronde.' }),
    el('p', { class: 'foot', text: `${cs.right || 0} van de ${cs.guessed || 0} gokkers hadden het goed.` }));
  const sc = el('div', { class: 'conn-sc reveal' }, svg,
    placed.map((w, k) => el('div', { class: 'cw shown', style: `left:${w.x}%;top:${w.y}%;--tilt:${TILT[w.i]}deg;--sz:${SIZE[w.i]}` },
      el('span', { class: 'word', text: w.word }),
      w.link ? el('span', { class: 'link', style: `animation-delay:${0.6 + k * step}s`, text: w.link }) : null)),
    el('div', { class: 'conn-mid' },
      el('div', { class: 'conn-word', 'aria-label': ans }, [...ans].map((ch, i) => el('span', { style: `animation-delay:${done + i * 0.08}s`, text: ch })))),
    board);
  frame(sc, { qr: false });
  const t0 = (s.elapsed || 0) * 1000;
  later(done * 1000 - t0, () => { sound.reveal(); searchlights(); });
  later(stage2 * 1000 - t0, () => { sc.classList.add('stage2'); sound.whoosh(); });
  top.forEach((t, i) => later((stage2 + 0.5 + (top.length - 1 - i) * 0.55) * 1000 - t0, () => sound.podiumStep()));
}

/* Zoeklichten die vanachter de bergen de lucht in zwaaien (in plaats van confetti) */
function searchlights() {
  if (document.querySelector('.searchlights')) return;
  const box = el('div', { class: 'searchlights', 'aria-hidden': 'true' },
    [12, 33, 67, 88].map((x, i) => el('i', { style: `left:${x}%;--d:${6 + i * 1.3}s;--from:${i % 2 ? 24 : -24}deg;--to:${i % 2 ? -14 : 14}deg;animation-delay:${i * -1.7}s` })));
  const hills = document.querySelector('.mountains');
  if (hills) hills.before(box); else document.body.prepend(box);
}

/* ---------- podium ---------- */
function drawPodium(s) {
  const [a, b, c] = s.top;
  const pod = (p, cls, n) => el('div', { class: `pod ${cls}` },
    el('span', { class: 'nm', text: p ? p.name : '—' }),
    el('span', { class: 'sc', text: p ? `${fmt(p.score)} punten` : '' }),
    el('div', { class: 'block', text: n }));
  const p1 = pod(a, 'p1', 1), p2 = pod(b, 'p2', 2), p3 = pod(c, 'p3', 3);
  const drum = el('p', { class: 'drum', text: 'En de winnaar van de kerstquiz is…' });
  frame(el('div', { class: 'sc-fill', style: 'position:relative' }, drum, el('div', { class: 'podium' }, p2, p1, p3)), { qr: false });
  const t0 = (s.elapsed || 0) * 1000;
  later(1500 - t0, () => { p3.classList.add('show'); sound.podiumStep(); });
  later(3500 - t0, () => { p2.classList.add('show'); sound.podiumStep(); });
  later(4200 - t0, () => sound.drumroll(3));
  later(7300 - t0, () => {
    p1.classList.add('show');
    drum.textContent = 'Gefeliciteerd!';
    sound.fanfare();
    stopConfetti = confettiShow({ duration: 5000, bursts: [0, 700, 1500], amount: 0.65 });
  });
}

/* ---------- de grote onthulling ---------- */
function drawAnnounce(s) {
  const a = s.announce;
  const poster = el('div', { class: 'poster' },
    el('div', { class: 'kicker', 'aria-label': a.kicker }, [...a.kicker].map((ch, i) => el('span', { style: `animation-delay:${0.2 + i * 0.09}s`, text: ch }))),
    el('div', { class: 'row2' }, el('span', { class: 'yr', text: a.year }), stripes(), a.edition ? el('span', { class: 'ed', text: a.edition }) : null),
    el('div', { class: 'details' },
      el('p', { class: 'dates', text: a.dates }),
      el('ul', {}, a.lines.map((l) => el('li', { text: l })))),
    el('div', { class: 'cta-row' }, el('p', { class: 'cta', text: a.cta }), el('div', { class: 'sticker tape full', text: a.full_sticker || 'Vol = vol!' })),
    el('div', { class: 'sticker round spots' }, el('small', { text: 'max.' }), el('b', { text: s.spots ? s.spots.max : 29 }), el('small', { text: 'plekken' })));
  app.replaceChildren(el('div', { class: 'reveal-sc' }, poster), joinMini('corner-qr'));
  const t0 = (s.elapsed || 0) * 1000;
  later(1300 - t0, () => { sound.jingle(); stopConfetti = confettiShow({ duration: 5000, bursts: [0, 800, 1700], amount: 0.65 }); });
  later(3600 - t0, () => sound.podiumStep());
  later(4300 - t0, () => sound.podiumStep());
}

/* ---------- inschrijving ---------- */
const STATUS = { q: 'In de rij', p: 'Pinpas halen', d: 'Ich bin dabei!' };
function drawSignup(s) {
  const a = s.announce;
  frame(el('div', { class: 'enroll' },
    el('div', { class: 'left' },
      el('div', { class: 'head' },
        el('div', {},
          el('h2', { text: `${a.kicker} ${a.year}` }),
          el('p', { class: 'sub', text: a.dates }),
          shortLine(a))),
      el('div', { class: 'leftrow' },
        el('span', { class: 'big-num', 'data-bind': 'left', text: '' }),
        el('span', { class: 'lbl', 'data-bind': 'leftlbl', text: '' })),
      el('p', { class: 'lbl-note', 'data-bind': 'fullnote', hidden: true, text: 'Nieuwe aanmeldingen komen op de wachtlijst.' }),
      el('p', { class: 'legend' },
        el('span', {}, el('i', { class: 'q' }), STATUS.q), el('span', {}, el('i', { class: 'on' }), STATUS.p),
        el('span', {}, el('i', { class: 'paid' }), STATUS.d)),
      el('div', { class: 'who' }, el('h3', { text: 'Wie gaan er mee?' }), el('div', { class: 'names' })),
      el('div', { class: 'who wait', hidden: true },
        el('h3', {}, 'Wachtlijst ', el('span', { 'data-bind': 'wlcount' })), el('div', { class: 'names wl' })),
      // Aanmelden, en terugkijken: op dezelfde telefoon opent de code je skipas
      el('div', { class: 'signup-qr' },
        qrSvg(joinUrl),
        el('div', {},
          el('h3', { text: 'Aanmelden' }),
          el('p', { text: 'Scan de code met je telefoon.' }),
          el('p', { class: 'small', text: 'Al aangemeld? Scan opnieuw met dezelfde telefoon: dan zie je je ticket en alle info, en kun je je aanmelding overdragen.' }))),
      a.terms ? el('p', { class: 'terms-small', text: a.terms }) : null),
    el('div', { class: 'slidecol' }, slideshow())), { qr: false, top: false });
  seen.clear();
  updateSignup();
}

/* "Zelfde huis, ± € 270 all-in (niet-skiër ± € 80 minder), aanbetaling € 45", netjes afgebroken */
function shortLine(a) {
  const parts = (a.short || '').split(/(?=\()/);   // het deel tussen haakjes blijft bij elkaar
  const kids = parts.map((t, i) => el('span', { class: i ? 'nw' : '', text: t + (i < parts.length - 1 ? ' ' : '') }));
  if (a.deposit) kids.push(', ', el('span', { class: 'nw', text: `aanbetaling ${a.deposit}` }));
  return el('p', { class: 'short' }, ...kids);
}

/* Diavoorstelling met alle foto's uit het album, in willekeurige volgorde */
let slideList = null;
async function loadSlides() {
  if (slideList) return slideList;
  try {
    const list = await rpc('get_slides');
    slideList = list.map((t) => `https://lh3.googleusercontent.com/pw/${t}=w1600-h1200`);
    for (let i = slideList.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [slideList[i], slideList[j]] = [slideList[j], slideList[i]]; }
  } catch { slideList = []; }
  return slideList;
}
function slideshow() {
  const a = el('img', { alt: '' }), b = el('img', { alt: '' });
  const box = el('figure', { class: 'slides' }, el('div', { class: 'frame' }, a, b));
  let n = 0, front = a, back = b, misses = 0;
  const next = (list) => {
    if (!box.isConnected || !list.length || misses > 8) return;
    const url = list[n++ % list.length];
    back.onload = () => {
      misses = 0;
      back.classList.add('on'); front.classList.remove('on');
      [front, back] = [back, front];
      later(5200, () => next(list));
    };
    back.onerror = () => { misses++; later(200, () => next(list)); };
    back.src = url;
  };
  loadSlides().then((list) => { box.hidden = !list.length; next(list); });
  return box;
}

const seen = new Map();   // laatst getoonde status per naam, om een wissel even te laten oppoppen
function updateSignup() {
  const s = S;
  const sp = s.spots;
  const left = Math.max(0, sp.max - sp.taken);
  const big = app.querySelector('[data-bind="left"]');
  if (!big) return;
  const done = sp.paid >= sp.max;
  big.textContent = done ? 'Vol!' : left;
  big.classList.toggle('full', done);
  app.querySelector('[data-bind="leftlbl"]').textContent = done ? `Alle ${sp.max} zijn dabei!`
    : left === 1 ? 'plek over' : 'plekken over';
  app.querySelector('[data-bind="fullnote"]').hidden = done || left > 0;
  // Iedereen in de rij met naam, in volgorde van binnenkomst. Een nieuwe naam of statuswissel popt even op.
  const box = app.querySelector('.names:not(.wl)');
  const list = s.signups || [];
  const key = list.map((x) => x.n + x.s).join('|');
  if (box && box.dataset.k !== key) {
    box.dataset.k = key;
    const count = {};
    box.replaceChildren(...list.map((x) => {
      const id = `${x.n}#${(count[x.n] = (count[x.n] || 0) + 1)}`;
      const changed = seen.get(id) !== x.s;
      seen.set(id, x.s);
      return el('span', { class: `chip ${x.s}${changed ? ' pop' : ''}`, text: x.n });
    }));
    box.closest('.who').hidden = !list.length;
  }
  // Wachtlijst als apart blok onder de namen; bij veel namen worden de bolletjes iets kleiner
  const wl = s.waitlist || [];
  app.querySelector('.enroll .left')?.classList.toggle('many', list.length + wl.length > 36);
  const wbox = app.querySelector('.names.wl');
  const wkey = wl.map((x) => x.n).join('|');
  if (wbox && wbox.dataset.k !== wkey) {
    const before = new Set((wbox.dataset.k || '').split('|'));
    wbox.dataset.k = wkey;
    wbox.replaceChildren(...wl.map((x) => el('span', { class: `chip w${before.has(x.n) ? '' : ' pop'}`, text: x.n })));
    wbox.closest('.who').hidden = !wl.length;
    app.querySelector('[data-bind="wlcount"]').textContent = wl.length ? `(${wl.length})` : '';
  }
}

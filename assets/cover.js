// Wachtscherm voor het grote scherm: een sneeuwpop met bril wijst met een aanwijsstok de lichtletters aan,
// regel voor regel kleiner zoals bij een oogtest, en knipoogt bij de kleinste regel.
// Alle beweging zit in CSS (transform en opacity), zodat het de computer weinig moeite kost.

const NS = 'http://www.w3.org/2000/svg';
const svgEl = (tag, attrs = {}) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); return n; };

/* ---------- 5x7 lichtjeslettertype (alleen de letters die we nodig hebben) ---------- */
const GLYPHS = {
  A: '01110 10001 10001 11111 10001 10001 10001', B: '11110 10001 10001 11110 10001 10001 11110',
  D: '11110 10001 10001 10001 10001 10001 11110', E: '11111 10000 10000 11110 10000 10000 11111',
  F: '11111 10000 10000 11110 10000 10000 10000', G: '01110 10001 10000 10111 10001 10001 01111',
  H: '10001 10001 10001 11111 10001 10001 10001', I: '01110 00100 00100 00100 00100 00100 01110',
  J: '00111 00010 00010 00010 00010 10010 01100', K: '10001 10010 10100 11000 10100 10010 10001',
  L: '10000 10000 10000 10000 10000 10000 11111', N: '10001 11001 10101 10011 10001 10001 10001',
  O: '01110 10001 10001 10001 10001 10001 01110', R: '11110 10001 10001 11110 10100 10010 10001',
  S: '01111 10000 10000 01110 00001 00001 11110', T: '11111 00100 00100 00100 00100 00100 00100',
  U: '10001 10001 10001 10001 10001 10001 01110',
};

function bulbs(text) {
  const dots = []; let x = 0;
  for (const ch of text) {
    if (ch === ' ' || !GLYPHS[ch]) { x += 3; continue; }
    GLYPHS[ch].split(' ').forEach((row, y) => [...row].forEach((b, c) => { if (b === '1') dots.push([x + c + 0.5, y + 0.5]); }));
    x += 6;
  }
  return { dots, cols: x - 1 };
}

function lightRow(text, pitchVw, cls) {
  const { dots, cols } = bulbs(text);
  const row = document.createElement('div');
  row.className = `lrow ${cls}`;
  row.style.width = `${cols * pitchVw}vw`;
  row.style.height = `${7 * pitchVw}vw`;
  const vb = `0 0 ${cols} 7`;
  // gloed: één keer vervaagd getekend, daarna alleen nog doorzichtigheid
  const glow = svgEl('svg', { viewBox: vb, class: 'glow', 'aria-hidden': 'true' });
  glow.innerHTML = `<defs><filter id="cv-g-${cls}" x="-2" y="-2" width="${cols + 4}" height="11" filterUnits="userSpaceOnUse"><feGaussianBlur stdDeviation=".5"/></filter></defs>`;
  const gg = svgEl('g', { fill: '#F6C445', filter: `url(#cv-g-${cls})` });
  dots.forEach(([cx, cy]) => gg.append(svgEl('circle', { cx, cy, r: 0.62 })));
  glow.append(gg);
  row.append(glow);
  // de lampjes zelf, in drie groepen die om de beurt twinkelen
  for (let k = 0; k < 3; k++) {
    const s = svgEl('svg', { viewBox: vb, class: `tw t${k}`, 'aria-hidden': 'true' });
    dots.forEach(([cx, cy], i) => { if (i % 3 === k) s.append(svgEl('circle', { cx, cy, r: 0.34, fill: 'url(#cv-bulb)' })); });
    row.append(s);
  }
  return row;
}

/* ---------- sneeuwpop, aanwijsstok en sneeuwheuvel ---------- */
const SNOWMAN = `<svg viewBox="0 0 300 520" aria-hidden="true">
  <defs>
    <radialGradient id="cv-ball" cx=".36" cy=".3" r=".8"><stop offset="0" stop-color="#FFFFFF"/><stop offset=".55" stop-color="#EEF5F8"/><stop offset="1" stop-color="#BFD5DF"/></radialGradient>
    <radialGradient id="cv-lens" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#DDF3FA" stop-opacity=".55"/><stop offset="1" stop-color="#A9D6E5" stop-opacity=".18"/></radialGradient>
  </defs>
  <ellipse cx="150" cy="508" rx="122" ry="12" fill="#0B2230" opacity=".25"/>
  <g stroke="#5B3A24" stroke-linecap="round" fill="none">
    <path d="M84 238 L20 172" stroke-width="7"/><path d="M44 196 L18 200" stroke-width="5"/><path d="M34 186 L30 160" stroke-width="5"/>
  </g>
  <circle cx="150" cy="404" r="108" fill="url(#cv-ball)"/>
  <circle cx="150" cy="246" r="80" fill="url(#cv-ball)"/>
  <g fill="#1B2730"><circle cx="150" cy="224" r="6.5"/><circle cx="150" cy="252" r="6.5"/><circle cx="150" cy="280" r="6.5"/></g>
  <circle cx="150" cy="120" r="60" fill="url(#cv-ball)"/>
  <path d="M92 166 Q150 194 208 166 L211 186 Q150 214 89 186 Z" fill="#E0313F"/>
  <path d="M100 176 Q150 200 200 176" stroke="#F4F8FB" stroke-width="4" fill="none" stroke-dasharray="10 8"/>
  <path d="M176 186 L198 254 L176 258 L162 190 Z" fill="#C8202E"/>
  <g stroke="#F4F8FB" stroke-width="3.5"><path d="M181 212 L195 209"/><path d="M186 228 L198 226"/></g>
  <g stroke="#E0313F" stroke-width="3" stroke-linecap="round"><path d="M180 257 L179 268"/><path d="M188 256 L188 267"/><path d="M196 255 L197 265"/></g>
  <g transform="rotate(-9 150 80)">
    <path d="M94 98 C92 34 208 34 206 98 Z" fill="#E0313F"/>
    <path d="M110 60 L190 60" stroke="#C8202E" stroke-width="5"/><path d="M100 78 L200 78" stroke="#C8202E" stroke-width="5"/>
    <rect x="88" y="88" width="124" height="22" rx="11" fill="#F4F8FB"/>
    <circle cx="150" cy="44" r="17" fill="#F4F8FB"/>
  </g>
  <circle cx="130" cy="122" r="5.5" fill="#1B2730"/>
  <circle class="wink" cx="170" cy="122" r="5.5" fill="#1B2730"/>
  <g stroke="#1E2A33" stroke-width="4.5" fill="url(#cv-lens)"><circle cx="130" cy="122" r="17"/><circle cx="170" cy="122" r="17"/></g>
  <g stroke="#1E2A33" stroke-width="4" fill="none" stroke-linecap="round">
    <path d="M147 120 Q150 114 153 120"/><path d="M113 118 L94 112"/><path d="M187 118 L206 112"/>
  </g>
  <g stroke="#FFFFFF" stroke-width="2.6" fill="none" stroke-linecap="round" opacity=".85">
    <path d="M119 116 A12 12 0 0 1 128 109"/><path d="M159 116 A12 12 0 0 1 168 109"/>
  </g>
  <path d="M150 134 L204 146 L150 148 Z" fill="#F08A24"/>
  <g stroke="#C86A12" stroke-width="2" stroke-linecap="round"><path d="M166 138 L168 145"/><path d="M182 141 L184 146"/></g>
  <g fill="#1B2730"><circle cx="128" cy="154" r="2.8"/><circle cx="137" cy="160" r="2.8"/><circle cx="148" cy="163" r="2.8"/><circle cx="159" cy="162" r="2.8"/><circle cx="169" cy="157" r="2.8"/></g>
</svg>`;
const SHOULDER = [222, 238];   // waar de stok uit het lijf komt (in sneeuwpop-coördinaten)

const POINTER = `<svg viewBox="0 0 300 14" preserveAspectRatio="none" aria-hidden="true">
  <path d="M0 2.5 L286 5 L286 9 L0 11.5 Z" fill="#B07A45"/><path d="M0 2.5 L286 5 L286 6.2 L0 5 Z" fill="#D29A62"/>
  <rect x="284" y="4.2" width="16" height="5.6" rx="2.8" fill="#E0313F"/></svg>`;

const DRIFT = `<svg viewBox="0 0 580 170" preserveAspectRatio="none" aria-hidden="true">
  <defs><linearGradient id="cv-drift" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F4F8FB"/><stop offset="1" stop-color="#BFD5DF"/></linearGradient></defs>
  <path d="M0 170 L0 70 C60 40 140 30 230 46 C320 62 400 70 470 104 C520 128 560 150 580 170 Z" fill="url(#cv-drift)"/></svg>`;

const BULB_DEFS = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
  <radialGradient id="cv-bulb" cx=".4" cy=".35" r=".7"><stop offset="0" stop-color="#FFFDF2"/><stop offset=".45" stop-color="#FFE9A6"/>
  <stop offset=".85" stop-color="#F6C445"/><stop offset="1" stop-color="#D99A1E"/></radialGradient></defs></svg>`;

/** Bouwt het wachtscherm. Geeft het element terug en een functie om op te ruimen. */
export function buildCover() {
  const cover = document.createElement('div');
  cover.className = 'cover';
  cover.setAttribute('role', 'img');
  cover.setAttribute('aria-label', 'Een sneeuwpop met bril wijst met een aanwijsstok de lichtletters aan: Fijne feestdagen, Kerstborrel Oogheelkunde');
  cover.innerHTML = BULB_DEFS;
  const drift = document.createElement('div'); drift.className = 'drift'; drift.innerHTML = DRIFT;
  const pointer = document.createElement('div'); pointer.className = 'pointer'; pointer.innerHTML = POINTER;
  const man = document.createElement('div'); man.className = 'snowman'; man.innerHTML = SNOWMAN;
  const signs = document.createElement('div'); signs.className = 'signs';
  const rows = [lightRow('FIJNE', 1.5, 'r1'), lightRow('FEESTDAGEN', 0.84, 'r2'), lightRow('KERSTBORREL OOGHEELKUNDE', 0.36, 'r3')];
  signs.append(...rows);
  cover.append(drift, pointer, man, signs);   // stok achter de sneeuwpop, zodat hij uit het lijf lijkt te komen

  // stok richten op het begin van elke regel (opnieuw bij een ander schermformaat)
  const aim = () => {
    if (!cover.isConnected) return;
    const m = man.getBoundingClientRect();
    const k = m.width / 300;
    const sx = m.left + SHOULDER[0] * k, sy = m.top + SHOULDER[1] * k;
    const targets = rows.map((r) => { const b = r.getBoundingClientRect(); return [b.left - innerWidth * 0.012, b.top + b.height / 2]; });
    const len = Math.hypot(targets[1][0] - sx, targets[1][1] - sy);
    const thick = 14 * k * 0.9;
    Object.assign(pointer.style, { left: `${sx}px`, top: `${sy - thick / 2}px`, width: `${len}px`, height: `${thick}px` });
    pointer.style.setProperty('--a0', '38deg');
    pointer.style.setProperty('--s0', '.62');
    targets.forEach(([tx, ty], i) => {
      pointer.style.setProperty(`--a${i + 1}`, `${(Math.atan2(ty - sy, tx - sx) * 180) / Math.PI}deg`);
      pointer.style.setProperty(`--s${i + 1}`, `${Math.hypot(tx - sx, ty - sy) / len}`);
    });
  };
  // Pas richten als het in beeld staat (afmetingen bekend)
  requestAnimationFrame(aim);
  addEventListener('resize', aim);
  return { el: cover, stop: () => removeEventListener('resize', aim) };
}

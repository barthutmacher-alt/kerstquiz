// A4-flyer (pdf) van de inschrijving: zelfde stijl als het grote scherm, zonder diavoorstelling.
// Wordt in de bediening gemaakt met de stand van dat moment, dus na elke wijziging kun je een nieuwe printen.

const C = {
  night: '#0B2230', ink: '#0B1A20', snow: '#F4F8FB', ice: '#A9D6E5', gold: '#F6C445', green: '#2FB36B', red: '#E0313F',
  teal: '#1B4E54', tealDark: '#123B3F', tree: '#0C2D30',
};
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const PT = 0.3528;   // 1 pt in mm

/** Korte namen zoals op het scherm: voornaam, en bij dubbele voornamen "Joyce U." */
export function flyerNames(list) {
  const first = (n) => n.trim().split(/\s+/)[0];
  const count = {};
  list.forEach((x) => { const f = first(x.full_name).toLowerCase(); count[f] = (count[f] || 0) + 1; });
  return list.map((x) => {
    const parts = x.full_name.trim().split(/\s+/);
    const f = parts[0];
    return count[f.toLowerCase()] > 1 && parts.length > 1 ? `${f} ${parts[parts.length - 1][0].toUpperCase()}.` : f;
  });
}

/**
 * @param {object} o
 * @param {Function} o.jsPDF   constructor
 * @param {object} o.fonts     { 'Rubik-400': base64, ... }
 * @param {Function} o.qrcode  qrcode-generator
 * @param {object} o.data      { announce, max, list: [{ full_name, pos, paid, pay_started }], url, stamp: Date }
 */
export function buildFlyer({ jsPDF, fonts, qrcode, data }) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  for (const [k, b64] of Object.entries(fonts)) {
    doc.addFileToVFS(`${k}.ttf`, b64);
    doc.addFont(`${k}.ttf`, k, 'normal');
  }
  const W = 210, H = 297, X = 16, CW = W - 2 * X;
  const a = data.announce || {};
  const max = data.max;
  const list = data.list;
  const names = flyerNames(list);
  const inList = [], wait = [];
  list.forEach((x, i) => (x.pos <= max ? inList : wait).push({ n: names[i], s: x.paid ? 'd' : x.pay_started ? 'p' : 'q' }));
  const paid = inList.filter((x) => x.s === 'd').length;
  const left = Math.max(0, max - inList.length);
  const done = paid >= max;

  const fill = (hex) => doc.setFillColor(...rgb(hex));
  const stroke = (hex) => doc.setDrawColor(...rgb(hex));
  const color = (hex) => doc.setTextColor(...rgb(hex));
  const font = (f, size, hex) => { doc.setFont(f, 'normal'); doc.setFontSize(size); if (hex) color(hex); };
  const alpha = (o) => doc.setGState(new doc.GState({ opacity: o, 'stroke-opacity': o }));
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

  /* ---------- achtergrond: winternacht ---------- */
  const top = rgb('#0A1C28'), bot = rgb('#0E3534');
  for (let i = 0; i < 90; i++) {
    const t = i / 89;
    doc.setFillColor(...top.map((v, k) => Math.round(v + (bot[k] - v) * t)));
    doc.rect(0, (H / 90) * i, W, H / 90 + 0.4, 'F');
  }
  const keep = [[0, 0, W, 17]];   // plekken waar geen sneeuwvlok over de tekst mag vallen

  /* ---------- kerstlampjes bovenaan ---------- */
  const bulbs = ['#E0313F', '#F6C445', '#2FB36B', '#6CCFF6'];
  stroke('#3E6670'); doc.setLineWidth(0.35);
  const span = 26, y0 = 7;
  for (let x = 6; x < W - 6; x += span) {
    const pts = [];
    for (let k = 0; k <= 12; k++) { const t = k / 12; pts.push([x + span * t, y0 + 4 * Math.sin(Math.PI * t)]); }
    for (let k = 1; k < pts.length; k++) doc.line(pts[k - 1][0], pts[k - 1][1], pts[k][0], pts[k][1]);
    [0.25, 0.5, 0.75].forEach((t, j) => {
      const bx = x + span * t, by = y0 + 4 * Math.sin(Math.PI * t);
      const c = bulbs[(Math.round(x / span) * 3 + j) % 4];
      fill(c); alpha(0.22); doc.circle(bx, by + 3.2, 3.2, 'F');
      alpha(1); fill('#5B7A82'); doc.rect(bx - 0.7, by, 1.4, 1.4, 'F');
      fill(c); doc.ellipse(bx, by + 3.1, 1.25, 1.85, 'F');
    });
  }

  /* ---------- bergen onderaan ---------- */
  const ridge = (base, peaks, col) => {
    fill(col);
    const pts = [[0, H], [0, base]];
    peaks.forEach(([px, ph]) => pts.push([px, base - ph]));
    pts.push([W, base], [W, H]);
    doc.lines(pts.slice(1).map((p, i) => [p[0] - pts[i][0], p[1] - pts[i][1]]), pts[0][0], pts[0][1], [1, 1], 'F', true);
  };
  const back = [[0, 4], [28, 22], [55, 8], [86, 26], [112, 10], [140, 24], [168, 9], [194, 20], [210, 12]];
  ridge(H - 18, back, C.teal);
  fill(C.snow);
  back.filter(([, ph]) => ph > 18).forEach(([px, ph]) => {
    const yy = H - 18 - ph;
    doc.triangle(px, yy, px - 3.2, yy + 3.6, px + 3.2, yy + 3.6, 'F');
  });
  ridge(H - 9, [[0, 2], [40, 7], [80, 3], [120, 8], [160, 3], [200, 7], [210, 4]], C.tealDark);
  fill(C.tree);
  for (let x = 4; x < W; x += 5 + rnd() * 6) {
    const th = 4 + rnd() * 5, yy = H - 7 - rnd() * 3;
    doc.triangle(x, yy - th, x - th * 0.32, yy, x + th * 0.32, yy, 'F');
  }

  // Schuine gele sticker (zoals 'Inschrijving geopend!' op de telefoon), midden op (cx, cy), deg graden met de klok mee
  function sticker(text, cx, cy, deg) {
    const size = 16, lh = size * PT * 1.02, padX = 4.2, padY = 3.4;
    font('Shoulders-900', size);
    const lines = doc.splitTextToSize(text, 58);
    const tw = Math.max(...lines.map((l) => doc.getTextWidth(l)));
    const w = tw + 2 * padX, h = lines.length * lh + 2 * padY;
    const th = (deg * Math.PI) / 180, cos = Math.cos(th), sin = Math.sin(th);
    const at = (lx, ly) => [cx + lx * cos - ly * sin, cy + lx * sin + ly * cos];
    const poly = (dx, dy, hex, o) => {
      const pts = [at(-w / 2, -h / 2), at(w / 2, -h / 2), at(w / 2, h / 2), at(-w / 2, h / 2)].map(([px, py]) => [px + dx, py + dy]);
      fill(hex); alpha(o);
      doc.lines(pts.slice(1).map((pt, i) => [pt[0] - pts[i][0], pt[1] - pts[i][1]]), pts[0][0], pts[0][1], [1, 1], 'F', true);
    };
    const corners = [at(-w / 2, -h / 2), at(w / 2, -h / 2), at(w / 2, h / 2), at(-w / 2, h / 2)];
    const xs = corners.map((c) => c[0]), ys = corners.map((c) => c[1]);
    keep.push([Math.min(...xs) - 1, Math.min(...ys) - 1, Math.max(...xs) - Math.min(...xs) + 3, Math.max(...ys) - Math.min(...ys) + 3]);
    poly(0.8, 1.4, '#000000', 0.35);   // schaduw
    poly(0, 0, C.gold, 1);
    alpha(1);
    font('Shoulders-900', size, C.night);
    lines.forEach((l, i) => {
      const [px, py] = at(-doc.getTextWidth(l) / 2, -h / 2 + padY + (i + 0.78) * lh);
      doc.text(l, px, py, { angle: -deg });
    });
  }

  /* ---------- kop ---------- */
  let y = 24;
  let ts = 66;
  const title = `${a.kicker || 'Winterberg'} ${a.year || ''}`.trim();
  font('Shoulders-900', ts, C.snow);
  while (doc.getTextWidth(title) > CW && ts > 30) { ts -= 2; doc.setFontSize(ts); }
  y += ts * PT * 0.74;
  doc.text(title, X, y);
  y += 8.5;
  font('Rubik-500', 16, C.snow);
  doc.text(a.dates || '', X, y);
  y += 7.5;
  font('Rubik-700', 12.5, C.gold);
  const short = `${a.short || ''}${a.deposit ? `, aanbetaling ${a.deposit}` : ''}`;
  const sl = doc.splitTextToSize(short, CW);
  doc.text(sl, X, y, { lineHeightFactor: 1.3 });
  y += sl.length * 12.5 * PT * 1.3 + 9;
  keep.push([X - 2, 18, CW + 4, y - 18]);

  /* ---------- plekken ---------- */
  const big = done ? 'Vol!' : String(left);
  font('Shoulders-900', 58, done ? C.red : C.gold);
  y += 58 * PT * 0.72;
  doc.text(big, X, y);
  const bw = doc.getTextWidth(big);
  font('Rubik-500', 18, C.snow);
  doc.text(done ? `Alle ${max} zijn dabei!` : left === 1 ? 'plek over' : 'plekken over', X + bw + 4, y);
  if (data.sticker) sticker(data.sticker, X + CW - 33, y - 7, 5);
  y += 3;
  if (!done && left === 0) {
    y += 6;
    font('Rubik-700', 12, C.gold);
    doc.text('Nieuwe aanmeldingen komen op de wachtlijst.', X, y);
  }
  // uitleg van de kleuren
  y += 8;
  font('Rubik-400', 11, C.ice);
  let lx = X;
  [['q', 'In de rij'], ['p', 'Pinpas halen'], ['d', 'Ich bin dabei!']].forEach(([s, t]) => {
    fill(s === 'd' ? C.green : s === 'p' ? C.gold : C.ice);
    doc.roundedRect(lx, y - 2.9, 4.6, 3.2, 0.6, 0.6, 'F');
    doc.text(t, lx + 6.2, y);
    lx += 6.2 + doc.getTextWidth(t) + 7;
  });
  y += 4;
  keep.push([X - 2, y - 40, CW * 0.62, 40]);

  /* ---------- onderkant: QR-code en voorwaarden (vaste plek) ---------- */
  const termsW = CW, padT = 4.2;
  font('Rubik-400', 9.6);
  const termLines = a.terms ? doc.splitTextToSize(a.terms, termsW - 2 * padT) : [];
  const termsH = termLines.length ? termLines.length * 9.6 * PT * 1.42 + 2 * padT - 1 : 0;
  const termsTop = H - 14 - termsH;
  const qrSize = 44;
  const qrTop = termsTop - 7 - qrSize;

  /* ---------- namen, met de wachtlijst apart ---------- */
  const layoutChips = (items, size, x0, yStart, dry) => {
    const h = size * PT * 1.95, pad = size * PT * 0.85, gap = 1.9;
    let cx = x0, cy = yStart;
    doc.setFont('Rubik-700', 'normal'); doc.setFontSize(size);
    for (const it of items) {
      const w = doc.getTextWidth(it.n) + 2 * pad;
      if (cx + w > X + CW + 0.1) { cx = x0; cy += h + gap; }
      if (!dry) {
        if (it.s === 'd' || it.s === 'p') { fill(it.s === 'd' ? C.green : C.gold); doc.roundedRect(cx, cy, w, h, h / 2, h / 2, 'F'); color(C.ink); }
        else {
          doc.setLineWidth(0.38); stroke(C.ice);
          if (it.s === 'w') alpha(0.55);
          doc.roundedRect(cx, cy, w, h, h / 2, h / 2, 'S');
          alpha(1);
          color(it.s === 'w' ? C.ice : C.snow);
        }
        doc.text(it.n, cx + pad, cy + h / 2 + size * PT * 0.36);
      }
      cx += w + gap;
    }
    return items.length ? cy + h : yStart;
  };
  const block = (size, dry) => {
    let yy = y + 6;
    if (!dry) { font('Rubik-500', 12, C.ice); doc.text('Wie gaan er mee?', X, yy); }
    yy = layoutChips(inList, size, X, yy + 3, dry);
    if (wait.length) {
      yy += 8;
      if (!dry) {
        font('Rubik-500', 12, C.ice); doc.text('Wachtlijst ', X, yy);
        const ww = doc.getTextWidth('Wachtlijst ');
        font('Rubik-700', 12, C.snow); doc.text(`(${wait.length})`, X + ww, yy);
      }
      yy = layoutChips(wait.map((x) => ({ n: x.n, s: 'w' })), size, X, yy + 3, dry);
    }
    return yy;
  };
  // kleinere bolletjes als het anders niet past
  let cs = 14;
  while (cs > 6.5 && block(cs, true) > qrTop - 6) cs -= 0.5;
  if (inList.length) keep.push([X - 2, y, CW + 4, block(cs, false) - y + 2]);
  keep.push([X - 2, qrTop - 2, CW + 4, qrSize + 4]);
  if (termsH) keep.push([X - 1, termsTop - 1, CW + 2, termsH + 2]);
  keep.push([W - X - 70, H - 10, 70, 8]);

  /* QR-code met uitleg */
  fill('#FFFFFF');
  doc.roundedRect(X, qrTop, qrSize, qrSize, 3, 3, 'F');
  const q = qrcode(0, 'M');
  q.addData(data.url);
  q.make();
  const n = q.getModuleCount(), m = 3.2, cell = (qrSize - 2 * m) / n;
  fill('#0B1A20');
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) if (q.isDark(r, c)) doc.rect(X + m + c * cell, qrTop + m + r * cell, cell + 0.02, cell + 0.02, 'F');
  }
  const tx = X + qrSize + 7, tw = CW - qrSize - 7;
  let ty = qrTop + 11;
  font('Shoulders-900', 36, C.gold);
  doc.text('Aanmelden', tx, ty);
  ty += 8;
  font('Rubik-700', 13, C.snow);
  doc.text('Scan de code met je telefoon.', tx, ty);
  ty += 6.5;
  font('Rubik-400', 10.5, C.ice);
  const expl = doc.splitTextToSize('Al aangemeld? Scan opnieuw met dezelfde telefoon: dan zie je je ticket en alle info, en kun je je aanmelding overdragen.', tw);
  doc.text(expl, tx, ty, { lineHeightFactor: 1.35 });
  ty += expl.length * 10.5 * PT * 1.35 + 2.5;
  font('Rubik-400', 9, C.snow);
  alpha(0.75);
  doc.text(doc.splitTextToSize(data.url.replace(/^https?:\/\//, '').replace(/\/$/, ''), tw), tx, ty);
  alpha(1);

  /* voorwaarden in een licht kader */
  if (termLines.length) {
    fill(C.snow); alpha(0.13);
    doc.roundedRect(X, termsTop, termsW, termsH, 3, 3, 'F');
    alpha(0.3); stroke(C.snow); doc.setLineWidth(0.3);
    doc.roundedRect(X, termsTop, termsW, termsH, 3, 3, 'S');
    alpha(1);
    font('Rubik-400', 9.6, C.snow);
    doc.text(termLines, X + padT, termsTop + padT + 9.6 * PT * 0.8, { lineHeightFactor: 1.42 });
  }

  /* stand van */
  const d = data.stamp || new Date();
  const stamp = d.toLocaleString('nl-NL', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  font('Rubik-400', 8, C.ice);
  alpha(0.8);
  doc.text(`Stand van ${stamp}`, W - X, H - 5, { align: 'right' });
  alpha(1);

  // sneeuw, maar niet over de tekst
  fill(C.snow);
  const free = (px, py) => !keep.some(([kx, ky, kw, kh]) => px > kx - 1 && px < kx + kw + 1 && py > ky - 1 && py < ky + kh + 1);
  for (let i = 0, made = 0; i < 600 && made < 120; i++) {
    const px = rnd() * W, py = rnd() * (H - 20), r = 0.25 + rnd() * 0.6, o = 0.25 + rnd() * 0.5;
    if (!free(px, py)) continue;
    alpha(o);
    doc.circle(px, py, r, 'F');
    made++;
  }
  alpha(1);

  doc.setProperties({ title: `${title}: inschrijving`, subject: 'Flyer inschrijving', creator: 'Kerstquiz' });
  return doc;
}

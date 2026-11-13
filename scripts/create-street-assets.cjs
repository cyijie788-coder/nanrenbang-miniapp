// Editable, reproducible cover artwork. These extend the existing native SVG set.
const fs = require('node:fs');
const path = require('node:path');
const { Resvg } = require('@resvg/resvg-js');
const root = path.join(__dirname, '..');
const out = path.join(root, 'miniprogram/assets');
const sources = path.join(root, 'design-assets');
const archive = path.join(sources, 'original-covers');
fs.mkdirSync(archive, { recursive: true });
for (const name of ['dice', 'truth', 'promptwheel', 'wheel', 'king', 'seven', 'undercover', 'hero']) {
  for (const extension of ['png', 'svg']) {
    const original = path.join(extension === 'png' ? out : sources, `${name}.${extension}`);
    const backup = path.join(archive, `${name}.${extension}`);
    if (fs.existsSync(original) && !fs.existsSync(backup)) fs.copyFileSync(original, backup);
  }
}
const P = { lime: '#d7fa38', red: '#ff503c', pink: '#fa76ac', violet: '#a590ff', blue: '#62d3f0', cream: '#eee9d8', black: '#11120f' };
const defs = `<defs><linearGradient id="chrome" x1="0" x2="1" y1="0" y2=".2"><stop stop-color="#464942"/><stop offset=".2" stop-color="#f2f3dc"/><stop offset=".29" stop-color="#939788"/><stop offset=".54" stop-color="#f5f6e5"/><stop offset=".72" stop-color="#69705e"/><stop offset=".89" stop-color="#e8ecd9"/><stop offset="1" stop-color="#4d5545"/></linearGradient><linearGradient id="cup" x1="0" x2="1"><stop stop-color="#10110f"/><stop offset=".2" stop-color="#393b34"/><stop offset=".48" stop-color="#181b16"/><stop offset=".74" stop-color="#10120f"/><stop offset="1" stop-color="#44483b"/></linearGradient><pattern id="halftone" width="9" height="9" patternUnits="userSpaceOnUse"><circle cx="3" cy="3" r="1.5" fill="#f4f1dd" fill-opacity=".16"/></pattern><pattern id="leather" width="7" height="7" patternUnits="userSpaceOnUse"><path d="M1 2L3 1M4 5L6 4" stroke="#a1a88f" stroke-opacity=".12" stroke-width=".8"/></pattern><filter id="shadow" x="-40%" y="-40%" width="180%" height="200%"><feDropShadow dx="3" dy="10" stdDeviation="5" flood-color="#000" flood-opacity=".65"/></filter></defs>`;
function write(name, body, width = 500, height = 330, scale = 1.5) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${defs}${body}</svg>`;
  fs.writeFileSync(path.join(sources, `${name}.svg`), svg);
  fs.writeFileSync(path.join(out, `${name}.png`), new Resvg(svg, { fitTo: { mode: 'width', value: width * scale } }).render().asPng());
}
function flecks(seed, color = '#ecebd4', count = 54) {
  let state = seed;
  const random = () => { state = (state * 1664525 + 1013904223) >>> 0; return state / 4294967296; };
  return Array.from({ length: count }, () => {
    const x = random() * 500, y = random() * 330, w = random() * 6 + 1;
    return `<path d="M${x.toFixed(1)} ${y.toFixed(1)}l${w.toFixed(1)} -.8" stroke="${color}" stroke-width="${(.3 + random()).toFixed(1)}" opacity="${(.12 + random() * .3).toFixed(2)}"/>`;
  }).join('');
}
function burst(x, y, r, color) {
  const points = Array.from({ length: 20 }, (_, i) => {
    const angle = i * Math.PI / 10, radius = i % 2 ? r * .52 : r;
    return `${(x + Math.cos(angle) * radius).toFixed(1)},${(y + Math.sin(angle) * radius).toFixed(1)}`;
  }).join(' ');
  return `<polygon points="${points}" fill="${color}"/>`;
}
function tag(text, x, y, color, angle = -7) {
  text = text.replace(/&/g, '&amp;');
  return `<g transform="translate(${x} ${y}) rotate(${angle})"><path d="M0 4L91 0L95 26L4 30L-2 20Z" fill="${color}"/><text x="45" y="20" text-anchor="middle" font-family="Arial,sans-serif" font-weight="900" font-size="12" letter-spacing="1" fill="#11120f">${text}</text></g>`;
}
function inkWord(text, color, size = 93) {
  return `<g transform="translate(29 105) rotate(-8)"><text x="5" y="${size + 7}" font-family="Impact,Arial Black,Arial,sans-serif" font-size="${size}" font-weight="900" font-style="italic" letter-spacing="-6" fill="#000" stroke="#000" stroke-width="8">${text}</text><text y="${size}" font-family="Impact,Arial Black,Arial,sans-serif" font-size="${size}" font-weight="900" font-style="italic" letter-spacing="-6" fill="${color}" stroke="${color}" stroke-width="2">${text}</text></g>`;
}
function frame(word, color, number, art, label, wordSize = 93) {
  return `<rect width="500" height="330" fill="#11120f"/><path d="M235 -30L518 12L485 353L232 327L288 175Z" fill="${color}"/><path d="M280 0L256 72L282 79L240 160L260 176L226 260L243 330" stroke="#050604" stroke-width="8" fill="none"/><path d="M0 294L500 255V330H0Z" fill="#090a07"/><rect x="305" y="15" width="193" height="260" fill="url(#halftone)"/><path d="M15 249Q110 205 218 226M30 258Q120 222 220 242" stroke="${color}" stroke-width="6" fill="none"/>${inkWord(word, color, wordSize)}${art}${tag(label, 24, 276, P.cream)}<text x="467" y="306" text-anchor="end" fill="${color}" font-family="Arial,sans-serif" font-size="17" font-weight="800">VOL. 0${number}</text><path d="M40 46l13 -6m-6 -6l5 13M461 61l16 -8m-10 -5l7 17" stroke="${P.cream}" stroke-width="2"/>${flecks(number * 19 + 5)}`;
}
function die(x, y, s, angle, value, color = P.cream) {
  const pips = { 3: [[30, 30], [55, 55], [80, 80]], 5: [[30, 30], [80, 30], [55, 55], [30, 80], [80, 80]] }[value];
  return `<g transform="translate(${x} ${y}) rotate(${angle} 60 60) scale(${s})" filter="url(#shadow)"><path d="M12 14L32 0H115L104 14V112L125 96V10L114 0" fill="#737866" stroke="#11120f" stroke-width="3"/><rect x="5" y="11" width="102" height="106" rx="14" fill="${color}" stroke="#11120f" stroke-width="4"/><path d="M18 19H91" stroke="#fff" stroke-opacity=".65" stroke-width="2"/>${pips.map(([cx, cy]) => `<circle cx="${cx}" cy="${cy + 8}" r="8" fill="#171b12"/>`).join('')}</g>`;
}
function cup(x = 0, y = 0, scale = 1, angle = 0) {
  return `<g transform="translate(${x} ${y}) rotate(${angle} 180 220) scale(${scale})" filter="url(#shadow)"><path d="M87 100Q180 52 273 100L322 344Q180 414 38 344Z" fill="url(#cup)" stroke="#787f68" stroke-width="2"/><path d="M87 100Q180 52 273 100L322 344Q180 414 38 344Z" fill="url(#leather)"/><path d="M99 108L57 331M261 109L302 330" stroke="#88916b" stroke-width="1.5" stroke-dasharray="3 5" opacity=".65"/><ellipse cx="180" cy="98" rx="92" ry="29" fill="#383d30" stroke="url(#chrome)" stroke-width="6"/><ellipse cx="180" cy="94" rx="86" ry="25" fill="#42493b"/><ellipse cx="180" cy="91" rx="67" ry="17" fill="#4a5142"/><path d="M124 91Q180 72 235 92" fill="none" stroke="#767f68" stroke-opacity=".45" stroke-width="1.5"/><path d="M67 314Q180 355 294 314" fill="none" stroke="#d3f53b" stroke-width="2" opacity=".6"/><path d="M38 339Q180 411 322 339L323 351Q180 420 37 351Z" fill="url(#chrome)"/><path d="M40 339Q180 407 320 339" fill="none" stroke="#c4cbbb" stroke-width="3"/><g transform="rotate(-7 180 220)"><path d="M116 167L246 177L231 253L111 243Z" fill="${P.lime}"/><text x="177" y="231" text-anchor="middle" font-family="Impact,Arial Black,Arial,sans-serif" font-size="70" font-weight="900" font-style="italic" letter-spacing="-8" fill="#14170f">05</text><text x="179" y="281" text-anchor="middle" font-family="Arial,sans-serif" font-size="15" font-weight="800" letter-spacing="2" fill="#c9d3b3">MEN’S CLUB</text></g><path d="M127 132l45 -3m30 2l25 3M80 285l20 -3m162 -137l8 35" stroke="#fff" stroke-opacity=".12" stroke-width="2"/></g>`;
}
function record(x, y, scale = 1, pointer = false) {
  return `<g transform="translate(${x} ${y}) scale(${scale})" filter="url(#shadow)"><circle r="110" fill="#151714" stroke="${P.cream}" stroke-width="5"/>${[98, 89, 80, 71, 62, 54].map(r => `<circle r="${r}" fill="none" stroke="#b4bba3" stroke-width="1.2" opacity=".35"/>`).join('')}<path d="M-77 -70A105 105 0 0 1 32 -99M-33 99A105 105 0 0 1 -97 38" fill="none" stroke="#ffffff65" stroke-width="8"/><circle r="37" fill="${P.red}" stroke="#11120f" stroke-width="3"/><circle r="7" fill="${P.cream}"/>${pointer ? `<path d="M-15 -128H15L0 -88Z" fill="${P.cream}" stroke="#11120f" stroke-width="3"/>` : ''}</g>`;
}
write('dice-cup', cup(), 360, 430, 1.7);
write('dice', frame('DICE', P.lime, 1, cup(224, -6, .73, -12) + die(276, 184, .8, 12, 5), 'SHAKE IT', 92));
write('promptwheel', frame('SPIN', P.red, 2, record(361, 168, .95, true) + burst(437, 250, 34, P.lime), 'SPIN & MATCH', 91));
const cards = `<g transform="translate(286 73) rotate(12 70 95)" filter="url(#shadow)"><rect x="-30" y="15" width="130" height="178" rx="5" transform="rotate(-23 35 105)" fill="${P.cream}" stroke="#11120f" stroke-width="5"/><rect width="130" height="178" rx="5" fill="#131510" stroke="${P.cream}" stroke-width="5"/><path d="M29 66Q25 31 55 41Q83 15 99 48Q109 75 61 107Z" fill="${P.pink}"/><path d="M69 112L47 151H74L58 171L99 134H75L91 112Z" fill="${P.cream}"/></g>`;
write('truth', frame('TRUTH', P.pink, 3, cards, 'TELL IT REAL', 72));
write('wheel', frame('PICK', P.blue, 4, record(358, 169, 1, true) + `<path d="M352 139L376 149L361 160L371 185L358 190L347 167L333 176Z" fill="${P.cream}" stroke="#11120f" stroke-width="3"/>`, 'WHO’S NEXT', 93));
const crown = `<g transform="translate(271 92) rotate(12 95 80)" filter="url(#shadow)"><path d="M0 37L44 81L95 6L142 81L193 37L177 175Q93 198 17 175Z" fill="${P.cream}" stroke="#11120f" stroke-width="6"/><path d="M25 153Q95 169 171 152" stroke="#11120f" stroke-width="7"/><path d="M95 80L112 108L95 138L78 108Z" fill="${P.violet}" stroke="#11120f" stroke-width="4"/>${[[0, 31], [95, 0], [193, 31]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="12" fill="${P.violet}" stroke="#11120f" stroke-width="5"/>`).join('')}</g>`;
write('king', frame('KING', P.violet, 5, crown + burst(441, 262, 24, P.cream), 'RUN THE ROOM', 89));
write('seven', frame('NO.', P.blue, 6, `<g transform="translate(275 62) rotate(11 93 112)" filter="url(#shadow)"><path d="M0 0H178L192 12V222L178 234H0Z" fill="#0b0c09" stroke="${P.cream}" stroke-width="5"/><text x="88" y="186" text-anchor="middle" font-family="Impact,Arial Black,Arial,sans-serif" font-size="216" font-weight="900" font-style="italic" fill="${P.cream}">7</text><path d="M8 108L169 98" stroke="${P.red}" stroke-width="11"/></g>`, 'DON’T SAY IT', 107));
const spy = `<g transform="translate(265 65) rotate(-7 102 114)" filter="url(#shadow)"><path d="M28 76L46 5L104 27L160 5L180 79Z" fill="#0e100c" stroke="${P.cream}" stroke-width="5"/><path d="M4 78Q104 52 207 79L216 108Q103 87 -3 109Z" fill="${P.cream}" stroke="#11120f" stroke-width="5"/><path d="M16 123Q104 98 194 123L184 193Q164 222 126 190L104 169L81 190Q41 221 24 191Z" fill="${P.cream}" stroke="#11120f" stroke-width="5"/><path d="M39 147Q66 131 87 149L76 170L46 163ZM123 149Q146 131 171 146L165 164L135 170Z" fill="#11120f"/></g>`;
write('undercover', frame('SPY', P.red, 7, spy, 'TRUST NO ONE', 103));
const pencil = `<g transform="translate(321 50) rotate(25 45 110)" filter="url(#shadow)"><path d="M17 36H82V207L50 265L17 207Z" fill="${P.cream}" stroke="#11120f" stroke-width="5"/><path d="M17 36H82V67H17Z" fill="${P.red}"/><path d="M29 78V202M66 78V202" stroke="${P.pink}" stroke-width="8"/><path d="M34 236L50 265L66 236Z" fill="#171a12"/></g><path d="M261 263Q285 213 305 257T366 255" fill="none" stroke="${P.cream}" stroke-width="10"/>`;
write('draw', frame('DRAW', P.pink, 8, pencil, 'MAKE IT ART', 79));
const sharkFace = `<path d="M43 166Q69 66 204 88L253 16L285 87Q425 66 463 166L452 250Q250 211 48 250Z" fill="#80adba" stroke="#172e35" stroke-width="7"/><path d="M55 212Q250 259 450 212L451 260Q250 282 49 260Z" fill="${P.cream}" stroke="#173039" stroke-width="5"/><path d="M127 148L176 158M323 158L373 148" stroke="#18313a" stroke-width="13" stroke-linecap="round"/><circle cx="156" cy="176" r="12" fill="#13272c"/><circle cx="344" cy="176" r="12" fill="#13272c"/><circle cx="160" cy="172" r="3" fill="#fff"/><circle cx="348" cy="172" r="3" fill="#fff"/><path d="M209 221Q250 211 291 221" fill="none" stroke="#24444a" stroke-width="5"/><path d="M75 165l-9 30m22 -26l-8 29m331 -33l9 30m-22 -26l8 29" stroke="#3e7384" stroke-width="5"/>`;
write('shark-face', sharkFace, 500, 300, 1.5);
write('shark', frame('BITE', P.blue, 9, `<g transform="translate(225 63) rotate(11 130 100) scale(.55)">${sharkFace}</g><path d="M314 255l23 -34l21 35l22 -30l15 37" fill="none" stroke="${P.cream}" stroke-width="6"/>`, 'WATCH OUT', 96));
const fingertips = `<g transform="translate(240 39) rotate(10 120 120)" fill="#14170e" stroke="${P.cream}" stroke-width="5"><path d="M30 173V80Q30 45 60 45T90 80V173"/><path d="M99 180V42Q99 9 129 9T159 42V180"/><path d="M169 194V91Q169 57 198 57T227 91V194"/><path d="M30 170Q127 231 227 191L207 262H65Z"/><circle cx="60" cy="104" r="19" fill="${P.lime}"/><circle cx="129" cy="68" r="19" fill="${P.violet}"/><circle cx="198" cy="121" r="19" fill="${P.red}"/></g>`;
write('finger', frame('TOUCH', P.violet, 10, fingertips, 'FINGERS DOWN', 70));
if ((fs.existsSync(path.join(out, 'hero-hiphop.jpg')) || fs.existsSync(path.join(out, 'crew-beach.jpg'))) && fs.existsSync(path.join(out, 'hero.png'))) fs.unlinkSync(path.join(out, 'hero.png'));
console.log('Created ten street poster covers, a leather dice cup and shark artwork.');

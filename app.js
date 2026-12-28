'use strict';
// The screen. kit.js supplies $, el, t, num, download, onFiles, seal, recall and remember; read.js and plate.js do the work.
const S = { files: [], own: [], problems: [], now: 0, sheet: 0, shape: recall('shape', 'long'), decimal: recall('decimal'), picked: null, note: '' };
let rows = [], out = [], marks = new Map(); // the tidy rows, the table that is saved, and which cells of the sheet were used
const COLORS = 8;
const colorOf = (f, b) => f.values.indexOf(b) % COLORS + 1;
const colName = (c) => (c < 26 ? '' : String.fromCharCode(64 + Math.floor(c / 26))) + String.fromCharCode(65 + c % 26);
const file = () => S.files[S.now];
const decimal = () => S.decimal ?? lang;
const show = (v) => (typeof v === 'number' ? (decimal() === 'nl' ? String(v).replace('.', ',') : String(v)) : v ?? '');

// ---------- a large table of which only the visible part is drawn ----------
// at(r, c) gives { text, cls }; pick(r, c) runs after a click.
function makeGrid(box, pick) {
  const H = 25, G = 52;
  let data = { rows: 0, widths: [], head: () => '', at: () => ({ text: '' }) }, lefts = [0];
  const corner = el('div', { className: 'corner' }), head = el('div', { className: 'heads' }), top = el('div', { className: 'top' }, corner, head);
  const gutter = el('div', { className: 'gutter' }), cells = el('div', { className: 'cells' }), body = el('div', { className: 'body' }, gutter, cells);
  box.replaceChildren(top, body);
  const place = (e, x, y, w) => { e.style.cssText = `left:${x}px;top:${y}px;width:${w}px`; return e; };
  function draw() {
    const x0 = box.scrollLeft, x1 = x0 + box.clientWidth, r0 = Math.max(0, Math.floor(box.scrollTop / H) - 4), r1 = Math.min(data.rows, Math.ceil((box.scrollTop + box.clientHeight) / H) + 4);
    let c0 = 0;
    while (c0 < data.widths.length && lefts[c0 + 1] < x0) c0++;
    let c1 = c0;
    while (c1 < data.widths.length && lefts[c1] < x1) c1++;
    const h = [], g = [], k = [];
    for (let c = c0; c < c1; c++) h.push(place(el('div', { textContent: data.head(c), title: data.head(c) }), lefts[c], 0, data.widths[c]));
    for (let r = r0; r < r1; r++) {
      g.push(place(el('div', { textContent: r + 1 }), 0, r * H, G));
      for (let c = c0; c < c1; c++) {
        const v = data.at(r, c);
        if (v.text === '' && !v.cls) continue;
        const e = place(el('div', { textContent: v.text, className: v.cls ?? '' }), lefts[c], r * H, data.widths[c]);
        if (String(v.text).length * 7 > data.widths[c]) e.title = v.text;
        e.dataset.r = r; e.dataset.c = c;
        k.push(e);
      }
    }
    head.replaceChildren(...h); gutter.replaceChildren(...g); cells.replaceChildren(...k);
  }
  let waiting = false;
  const later = () => { if (!waiting) { waiting = true; requestAnimationFrame(() => { waiting = false; draw(); }); } };
  box.addEventListener('scroll', later);
  new ResizeObserver(later).observe(box);
  cells.onclick = (e) => { const d = e.target.dataset; if (d.r) pick(Number(d.r), Number(d.c)); };
  return {
    set(next, keep) {
      data = next;
      lefts = [0];
      for (const w of data.widths) lefts.push(lefts.at(-1) + w);
      const wide = lefts.at(-1), high = data.rows * H;
      for (const e of [head, cells]) e.style.width = `${wide}px`;
      for (const e of [top, body]) e.style.width = `${wide + G}px`;
      cells.style.height = gutter.style.height = `${high}px`;
      if (!keep) box.scrollTo(0, 0);
      draw();
    },
    to(r, c) { // brings a cell into view
      const x = lefts[c] ?? 0, y = r * H, w = data.widths[c] ?? 0;
      if (y < box.scrollTop || y + H * 2 > box.scrollTop + box.clientHeight - H) box.scrollTop = y - box.clientHeight / 3;
      if (x < box.scrollLeft || x + w > box.scrollLeft + box.clientWidth - G) box.scrollLeft = Math.max(0, x - box.clientWidth / 3);
      draw();
    },
    draw,
  };
}
// Wide enough for nine in ten cells, so that one long line at the top of an export doesn't push the plate away.
const widthsOf = (n, cell, head, most, part = 0.9) => Array.from({ length: n }, (_, c) => {
  const all = [];
  for (let r = 0; r < most; r++) { const k = String(cell(r, c)).length; if (k) all.push(k); }
  return Math.min(210, Math.max(44, Math.max(String(head(c)).length * 1.12, all.sort((a, b) => a - b)[Math.floor((all.length - 1) * part)] ?? 0) * 8 + 19));
});
const source = makeGrid($('source'), (r, c) => { const m = marks.get(r * 16384 + c); if (m?.v) choose({ f: file(), b: m.b, v: m.v }, true); });
const table = makeGrid($('table'), (r, c) => { const x = out.from(r + 1, c); if (x) choose(x.src); });

// ---------- a value and its cell in the file ----------
function choose(src, fromFile) {
  S.picked = src;
  S.note = '';
  const i = S.files.indexOf(src.f);
  if (i !== S.now || src.b.sheetIndex !== S.sheet) { S.now = i; S.sheet = src.b.sheetIndex; renderFound(); renderSource(); }
  source.draw();
  if (!fromFile) source.to(src.v.r, src.v.c);
  table.draw();
  if (fromFile) for (let r = 1; r < out.length; r++) for (let c = S.shape === 'long' ? out[0].length - 1 : 0; c < out[0].length; c++) if (out.from(r, c)?.src.v === src.v) { table.to(r - 1, S.shape === 'long' ? out[0].indexOf(TEXT[lang].heads.value) : c); r = out.length; break; }
  renderPicked();
}
function renderPicked() {
  const p = S.picked;
  if (S.note || !p) { $('picked').textContent = S.note || (out.length > 1 ? t('pick') : t('empty')); return; }
  const value = Plate.readingOf(p.b, p.v), many = p.f.sheets.length > 1;
  $('picked').textContent = t(many ? 'pickedSheet' : 'picked', { well: Plate.wellName(p.v.row, p.v.col), name: p.b.label || t('unnamed'), value: value === null ? t('nothing', { flag: p.v.flag }) : show(value), cell: colName(p.v.c) + (p.v.r + 1), file: p.f.name, sheet: p.f.sheets[p.b.sheetIndex].name });
}

// ---------- left: what was found ----------
function plateMap(b, color) { // one dot per well; the darker, the higher the mean of that well
  const wells = new Map();
  for (const v of b.values) { const id = v.row * 48 + v.col, w = wells.get(id) ?? [0, 0]; if (v.value !== null) { w[0] += v.value; w[1]++; } wells.set(id, w); }
  const h = [...wells.keys()].reduce((a, id) => Math.max(a, Math.floor(id / 48) + 1), 0), w = [...wells.keys()].reduce((a, id) => Math.max(a, id % 48 + 1), 0);
  const [R, C] = [[8, 12], [16, 24], [32, 48]].find(([y, x]) => h <= y && w <= x), means = [...wells.values()].filter((x) => x[1]).map((x) => x[0] / x[1]), lo = means.reduce((a, x) => Math.min(a, x), Infinity), hi = means.reduce((a, x) => Math.max(a, x), -Infinity);
  const map = el('canvas', { className: 'map', width: 144, height: 96 }), g = map.getContext('2d'), s = 144 / C, css = getComputedStyle(document.documentElement);
  const paint = css.getPropertyValue(`--dot${color}`), rim = css.getPropertyValue('--rim');
  map.setAttribute('aria-hidden', 'true');
  for (let y = 0; y < R; y++) for (let x = 0; x < C; x++) {
    const v = wells.get(y * 48 + x);
    g.beginPath(); g.arc(s * (x + 0.5), s * (y + 0.5), s * 0.38, 0, 7);
    if (v?.[1]) { g.globalAlpha = 0.12 + 0.88 * (hi > lo ? (v[0] / v[1] - lo) / (hi - lo) : 1); g.fillStyle = paint; g.fill(); g.globalAlpha = 1; }
    if (v || C < 48) { g.strokeStyle = v ? paint : rim; g.lineWidth = v ? 1.2 : 0.7; g.stroke(); }
  }
  return map;
}
function describe(b) {
  const n = new Set(b.values.map((v) => v.row * 48 + v.col)).size, times = new Set(b.values.map((v) => v.time ?? v.cycle)).size, waves = new Set(b.values.map((v) => v.nm)).size;
  const light = b.nm ? `${b.nm} nm` : b.ex ? `${b.ex}/${b.em} nm` : '';
  return [t(waves > 1 ? 'wellsWaves' : times > 1 ? 'wellsTimes' : 'wells', { n: num(n), m: num(waves > 1 ? waves : times) }), light, t(b.calculated ? 'calculated' : 'raw')].filter(Boolean).join(', ');
}
function renderFound() {
  const f = file();
  $('tabs').hidden = S.files.length < 2;
  $('tabs').setAttribute('aria-label', t('files'));
  $('tabs').replaceChildren(...S.files.map((x, i) => {
    const open = el('button', { type: 'button', textContent: x.name, onclick: () => { S.now = i; S.sheet = x.values[0]?.sheetIndex ?? 0; renderFound(); renderSource(); } });
    open.setAttribute('aria-pressed', i === S.now);
    const gone = el('button', { type: 'button', className: 'x', textContent: '×', onclick: () => { S.files.splice(i, 1); S.now = 0; S.sheet = S.files[0].values[0]?.sheetIndex ?? 0; if (S.picked?.f === x) S.picked = null; renderAll(); } });
    gone.setAttribute('aria-label', t('remove', { name: x.name }));
    return el('span', {}, open, gone);
  }));
  $('device').textContent = [S.files.length < 2 ? f.name : '', f.about.device, f.about.date].filter(Boolean).join(', ');
  $('warnings').replaceChildren(...f.warnings.filter((w) => w.code !== 'thousandfold').map((w) => el('li', {}, t(`w_${w.code}`, w))));
  $('blocks').replaceChildren(...f.values.map((b) => {
    const color = colorOf(f, b), name = el('input', { type: 'text', value: b.label, placeholder: t('unnamed'), spellcheck: false, onchange: () => { b.label = name.value.trim(); renderTable(true); } });
    name.setAttribute('aria-label', t('measureName'));
    const on = el('input', { type: 'checkbox', checked: b.include, onchange: () => { b.include = on.checked; item.classList.toggle('off', !b.include); renderTable(); renderSource(true); } });
    on.setAttribute('aria-label', `${t('include')}: ${b.label || t('unnamed')}`);
    const map = el('button', { type: 'button', className: 'jump', title: t('show'), onclick: () => { S.sheet = b.sheetIndex; renderSource(); source.to(b.rect.r0, b.rect.c0); } }, plateMap(b, color));
    map.setAttribute('aria-label', `${t('show')}: ${b.label || t('unnamed')}`);
    const item = el('li', { className: `m${color}${b.include ? '' : ' off'}` }, map, el('div', {}, el('div', { className: 'name' }, on, name), el('p', {}, describe(b))));
    if (b.copyOf) item.lastChild.append(el('p', { className: 'dim' }, t('copyOf')));
    if (b.thousand) {
      const fix = el('input', { type: 'checkbox', checked: b.repair, onchange: () => { b.repair = fix.checked; renderTable(); renderPicked(); } });
      item.append(el('div', { className: 'alarm' }, el('p', {}, t('w_thousandfold', { text: b.label || t('unnamed'), count: num(b.thousand) })), el('label', { className: 'check' }, fix, t('repair'))));
    }
    return item;
  }));
  $('layouts').replaceChildren(...f.layouts.map((l) => el('li', {}, t('layoutFound', { what: t(`f_${l.layout}`), n: num(l.cells.length) }))), ...S.own.map((l, i) => {
    const gone = el('button', { type: 'button', className: 'x', textContent: '×', onclick: () => { S.own.splice(i, 1); renderFound(); renderTable(); } });
    gone.setAttribute('aria-label', t('remove', { name: t(`f_${l.layout}`) }));
    return el('li', {}, t('layoutOwn', { what: t(`f_${l.layout}`), n: num(l.cells.length) }) + (l.plate ? ` (${l.plate})` : ''), gone);
  }));
}

// ---------- middle: the file as it is, with the used cells marked ----------
function renderSource(keep) {
  const f = file(), sheet = f.sheets[S.sheet];
  $('sheetPick').hidden = f.sheets.length < 2;
  $('sheet').replaceChildren(...f.sheets.map((s, i) => el('option', { value: i, selected: i === S.sheet }, s.name)));
  marks = new Map();
  for (const l of f.layouts) if (l.sheetIndex === S.sheet) for (const x of l.cells) marks.set(x.r * 16384 + x.c, { cls: 'text' });
  for (const b of f.values) if (b.sheetIndex === S.sheet) for (const v of b.values) marks.set(v.r * 16384 + v.c, { cls: `m${colorOf(f, b)}${b.include ? '' : ' off'}`, b, v });
  const longest = {}; // the measurements themselves always fit
  for (const k of marks.keys()) { const c = k % 16384; longest[c] = Math.max(longest[c] ?? 0, String(sheet.rows[Math.floor(k / 16384)][c]).length); }
  const wide = sheet.rows.reduce((a, r) => Math.max(a, r.length), 1), cell = (r, c) => sheet.rows[r]?.[c] ?? '';
  source.set({ rows: sheet.rows.length, widths: widthsOf(wide, cell, colName, Math.min(sheet.rows.length, 120), 0.7).map((w, c) => Math.min(130, Math.max(w, (longest[c] ?? 0) * 8.7 + 19))), head: colName,
    at: (r, c) => { const m = marks.get(r * 16384 + c); return { text: cell(r, c), cls: (m?.cls ?? '') + (S.picked && m?.v === S.picked.v ? ' here' : '') }; } }, keep);
}

// ---------- right: the tidy table ----------
function renderTable(keep) {
  rows = Plate.tidy(S.files, S.own, TEXT[lang].words);
  out = rows.length ? Plate.table(rows, S.shape, TEXT[lang].heads) : Object.assign([[]], { from: () => null });
  const head = out[0], valueCol = S.shape === 'long' ? head.indexOf(TEXT[lang].heads.value) : -1;
  $('size').textContent = rows.length ? t('size', { rows: num(out.length - 1), cols: num(head.length) }) + (out.clash ? `. ${t('clash')}` : '') : '';
  $('save').disabled = $('copy').disabled = !rows.length;
  table.set({ rows: out.length - 1, widths: widthsOf(head.length, (r, c) => show(out[r + 1]?.[c]), (c) => head[c], Math.min(out.length - 1, 120), 1), head: (c) => head[c],
    at: (r, c) => {
      const v = out[r + 1][c], x = c === valueCol || (S.shape !== 'long' && v !== '') ? out.from(r + 1, c) : null, isValue = x && (c === valueCol || head[c] === x.well || String(head[c]).startsWith(x.measurement));
      const row = S.picked && (S.shape === 'long' ? out.from(r + 1, c)?.src.v === S.picked.v : isValue && x.src.v === S.picked.v);
      return { text: show(v), cls: (typeof v === 'number' ? 'num' : '') + (isValue ? ` m${colorOf(x.src.f, x.src.b)}` : '') + (row ? ' here' : '') };
    } }, keep);
  renderPicked();
}

function renderAll() {
  $('start').hidden = !!S.files.length;
  $('work').hidden = !S.files.length;
  $('clear').disabled = !S.files.length && !S.problems.length;
  $('problems').hidden = !S.problems.length;
  $('problems').replaceChildren(...S.problems.map(([k, v]) => el('li', {}, t(k, v))));
  for (const [id, list, now] of [['shape', ['long', 'measurements', 'wells'], S.shape], ['decimal', ['nl', 'en'], decimal()]]) $(id).replaceChildren(...list.map((x) => el('option', { value: x, selected: x === now }, t(`${id}_${x}`))));
  if (!S.files.length) return renderStart();
  renderFound();
  renderSource();
  renderTable();
}
const render = renderAll; // kit.js calls render() at the start and after a change of language

// ---------- the start screen shows the example ----------
function renderStart() {
  const f = Plate.parse(Read.text(Example.files[0].text), Example.files[0].name), sheet = f.sheets[0].rows, b = f.values[0], from = b.rect.r0;
  const used = new Map(f.values.flatMap((x) => x.values.map((v) => [v.r * 99 + v.c, `m${colorOf(f, x)}`])));
  $('demoBefore').replaceChildren(...sheet.slice(from, from + 7).map((r, i) => el('tr', {}, ...[0, 1, 2, 3, 4, 5].map((c) => el('td', { className: used.get((from + i) * 99 + c) ?? '' }, r[c] ?? '')))));
  const h = TEXT[lang].heads, list = Plate.tidy([f], [], TEXT[lang].words).filter((r) => r.well === 'A1' || r.well === 'A2' || r.well === 'A3').sort((x, y) => x.column - y.column);
  $('demoAfter').replaceChildren(el('tr', {}, ...['well', 'sample', 'conc', 'measurement', 'value'].map((k) => el('th', {}, h[k]))),
    ...list.map((r) => el('tr', {}, ...['well', 'sample', 'conc', 'measurement', 'value'].map((k) => el('td', { className: k === 'value' ? `m${colorOf(f, r.src.b)}` : '' }, show(r[k]))))));
}

// ---------- opening, saving, copying ----------
async function open(list) {
  S.problems = [];
  for (const { name, bytes } of list) {
    try {
      const f = Plate.parse(await Read.sheets(bytes), name);
      if (f.values.length) S.files.push(f); else S.problems.push(['noWells', { name }]);
    } catch (e) { if (!e.code) console.error(e); S.problems.push([['broken', 'notExcel', 'emptyFile', 'oldExcel', 'xml', 'binary'].includes(e.code) ? `e_${e.code}` : 'e_other', { name }]); }
  }
  if (S.files.length) { S.picked = null; S.now = Math.min(S.now, S.files.length - 1); S.sheet = file().values[0].sheetIndex; }
  renderAll();
  const first = file()?.values[0];
  if (first) source.to(first.rect.r0, first.rect.c0);
}
$('example').onclick = () => open(Example.files.map((f) => ({ name: f.name, bytes: new TextEncoder().encode(f.text) })));
$('sheet').onchange = () => { S.sheet = Number($('sheet').value); renderSource(); };
$('shape').onchange = () => { S.shape = $('shape').value; remember('shape', S.shape); renderTable(); };
$('decimal').onchange = () => { S.decimal = $('decimal').value; remember('decimal', S.decimal); renderTable(true); };
$('save').onclick = () => download(t('outFile'), Kit.toCsv(out, decimal()));
$('copy').onclick = async () => {
  const text = out.map((r) => r.map((v) => (typeof v === 'number' ? show(v) : /^[=+@]/.test(v) ? `'${v}` : String(v).replace(/[\t\r\n]/g, ' '))).join('\t')).join('\r\n');
  try { await navigator.clipboard.writeText(text); S.note = t('copied', { rows: num(out.length - 1) }); } catch { S.note = t('copyFail'); }
  renderPicked();
};
$('table').onkeydown = (e) => { // arrow up and down go from value to value
  if (!['ArrowDown', 'ArrowUp'].includes(e.key) || S.shape !== 'long' || out.length < 2) return;
  e.preventDefault();
  const i = S.picked ? rows.findIndex((r) => r.src.v === S.picked.v) : -1, next = Math.min(rows.length - 1, Math.max(0, i + (e.key === 'ArrowDown' ? 1 : -1)));
  choose(rows[next].src);
  table.to(next, 0);
};

// ---------- a plate layout from the clipboard ----------
const layoutNow = () => ($('layoutText').value.trim() ? Plate.layoutFrom($('layoutText').value) : null);
$('names').onclick = () => {
  $('layoutText').value = '';
  $('layoutText').setAttribute('aria-label', t('layoutText'));
  $('layoutState').textContent = '';
  $('layoutAdd').disabled = true;
  $('layoutField').replaceChildren(...['sample', 'group', 'conc', 'dilution'].map((k) => el('option', { value: k }, t(`f_${k}`))));
  const plates = [...new Set(S.files.flatMap((f) => f.values.map((b) => b.plate)))].filter(Boolean);
  $('layoutPlate').replaceChildren(el('option', { value: '' }, t('layoutAll')), ...plates.map((p) => el('option', { value: p }, p)));
  $('layoutBox').showModal();
};
$('layoutText').oninput = () => {
  seal();
  const l = layoutNow(), sorted = l?.cells.toSorted((a, b) => a.row - b.row || a.col - b.col);
  $('layoutAdd').disabled = !l;
  $('layoutState').textContent = l ? t('layoutRead', { n: num(l.cells.length), a: Plate.wellName(sorted[0].row, sorted[0].col), b: Plate.wellName(sorted.at(-1).row, sorted.at(-1).col) }) : $('layoutText').value.trim() ? t('layoutBad') : '';
};
$('layoutAdd').onclick = () => { S.own.unshift({ ...layoutNow(), layout: $('layoutField').value, plate: $('layoutPlate').value }); $('layoutBox').close(); renderFound(); renderTable(); };
$('layoutCancel').onclick = () => $('layoutBox').close();

onFiles(async (list) => open(await Promise.all(list.map(async (f) => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) })))));
$('theme').addEventListener('change', () => { if (S.files.length) renderFound(); });
start();

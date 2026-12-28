// node --test    (only invented data)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const zlib = require('node:zlib');
const { execFileSync } = require('node:child_process');
const TOOL = require('./tool.js');
for (const f of ['kit-text', 'kit', 'read', 'plate', 'example', 'text']) require(`./${f}.js`);
const read = (f) => fs.readFileSync(`${__dirname}/${f}`, 'utf8');

const parse = (text, name = 'x.txt') => Plate.parse(Read.text(text), name);
const value = (f, block, well, more = {}) => f.values[block].values.filter((v) => Plate.wellName(v.row, v.col) === well && Object.entries(more).every(([k, x]) => v[k] === x)).map((v) => v.value ?? v.flag);
const letters = [...'ABCDEFGH'];
const grid = (f) => ['\t' + [...Array(12)].map((_, c) => c + 1).join('\t'), ...letters.map((l, r) => l + '\t' + [...Array(12)].map((_, c) => f(r, c)).join('\t'))].join('\n');

// An .xlsx is a zip with XML; this makes a small one, compressed like Excel does.
function xlsx(sheets) {
  const cell = (v, r, c) => (v === '' ? '' : typeof v === 'number' ? `<c r="${String.fromCharCode(65 + c)}${r + 1}"><v>${v}</v></c>` : v.date ? `<c r="${String.fromCharCode(65 + c)}${r + 1}" s="1"><v>${v.date}</v></c>` : `<c r="${String.fromCharCode(65 + c)}${r + 1}" t="inlineStr"><is><t>${v.replace(/&/g, '&amp;')}</t></is></c>`);
  const files = { 'xl/workbook.xml': `<workbook xmlns:r="x"><sheets>${sheets.map((s, i) => `<sheet name="${s.name}" sheetId="${i + 1}" r:id="r${i + 1}"/>`).join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<Relationships>${sheets.map((_, i) => `<Relationship Id="r${i + 1}" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}</Relationships>`,
    'xl/styles.xml': '<styleSheet><cellXfs><xf numFmtId="0"/><xf numFmtId="21"/></cellXfs></styleSheet>' };
  sheets.forEach((s, i) => { files[`xl/worksheets/sheet${i + 1}.xml`] = `<worksheet><sheetData>${s.rows.map((r, y) => `<row r="${y + 1}">${r.map((v, x) => cell(v, y, x)).join('')}</row>`).join('')}</sheetData></worksheet>`; });
  const parts = [], list = [];
  let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const body = zlib.deflateRawSync(text), h = Buffer.alloc(30), d = Buffer.alloc(46);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(8, 8); h.writeUInt32LE(body.length, 18); h.writeUInt16LE(name.length, 26);
    d.writeUInt32LE(0x02014b50, 0); d.writeUInt16LE(8, 10); d.writeUInt32LE(body.length, 20); d.writeUInt16LE(name.length, 28); d.writeUInt32LE(at, 42);
    parts.push(h, Buffer.from(name), body); list.push(d, Buffer.from(name));
    at += 30 + name.length + body.length;
  }
  const end = Buffer.alloc(22), dir = Buffer.concat(list);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(files).length, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(at, 16);
  return new Uint8Array(Buffer.concat([...parts, dir, end]));
}

test('the example: a Gen5 plate with a layout', () => {
  const f = parse(Example.files[0].text, 'elisa');
  assert.deepEqual([f.vendor, f.about.device, f.about.date], ['Gen5', 'Epoch 2', '14-9-2026 10:42:05']);
  assert.deepEqual(f.values.map((b) => [b.label, b.values.length, b.calculated, b.nm]), [['OD:450', 96, false, 450], ['[Concentration]', 96, true, null]]);
  const rows = Plate.tidy([f]), row = (w, kind) => rows.find((r) => r.well === w && r.kind === kind);
  assert.equal(rows.length, 192);
  assert.deepEqual([row('B2', 'raw').sample, row('B2', 'raw').conc, row('H1', 'raw').sample], ['STD2', '250', 'BLK']);
  assert.deepEqual([row('G6', 'raw').value, row('G6', 'raw').remark], [null, 'OVRFLW']);
  for (const r of rows) { // every value can be found again in the cell it is said to come from
    const cell = f.sheets[r.src.b.sheetIndex].rows[r.src.v.r][r.src.v.c];
    assert.ok(r.value === null ? cell === r.remark : Number(cell) === r.value);
  }
});

test('the example: a Tecan growth curve with decimal commas', () => {
  const f = parse(Example.files[1].text), [b] = f.values;
  assert.deepEqual([f.vendor, b.values.length, b.nm, b.type, b.label], ['Tecan', 600, 600, 'absorbance', 'OD600']);
  const last = b.values.filter((v) => v.row === 3 && v.col === 5).at(-1);
  assert.deepEqual([last.time, last.cycle], [28800, 25]);
  assert.ok(last.value > 0 && last.value < 0.2 && last.temp > 36 && last.temp < 38);
});

test('a well list, wells in the heading, and split row and column', () => {
  const list = parse('Well;Content;Raw Data (485/520)\nA01;Blank;12\nA02;Sample X1;3400\nB01;Sample X2;>65000\n');
  assert.deepEqual([value(list, 0, 'A2')[0], value(list, 0, 'B1')[0], list.values[0].ex, list.values[0].em], [3400, '>65000', 485, 520]);
  assert.equal(Plate.tidy([list])[1].sample, 'Sample X1');
  const across = parse('Time [min],A1,A2\n0,0.1,0.2\n1.5,0.3,0.4\n');
  assert.deepEqual(value(across, 0, 'A2', { time: 90 }), [0.4]);
  const split = parse('Well Row,Well Col,Absorbance\nA,1,0.5\nH,12,0.7\n');
  assert.deepEqual(value(split, 0, 'H12'), [0.7]);
});

test('Gen5 rows below each other: a value is never moved to another plate row', () => {
  // 55 and 54 next to each other once looked like the numbers above a plate, and the rows below were lost.
  const f = parse(`Reader Type:\tSynergy\nResults\n\t1\t2\t3\nA\t0.1\t0.2\t0.3\tOD:600\n\t55\t54\t53\tGFP:485,528\nB\t0.4\t0.5\t0.6\tOD:600\n\t1\t2\t3\tGFP:485,528\n`);
  assert.deepEqual([value(f, 0, 'B3')[0], value(f, 1, 'A1')[0], value(f, 1, 'B3')[0]], [0.6, 55, 3]);
});

test('the fit of a standard curve is not a plate, although its heading R2 looks like a well', () => {
  const f = parse(`Reader Type:\tEpoch\n${grid((r, c) => (r + c / 10).toFixed(3))}\n\nCurve Name\tCurve Formula\tA\tB\tR2\nStdCurve\tY=A*X+B\t0.02\t0.05\t0.998\n`);
  assert.deepEqual([f.values.length, f.layouts.length, f.warnings.length], [1, 0, 0]);
});

test('SoftMax Pro: several wavelengths below each other', () => {
  const head = 'Plate:\tP1\t1.3\tTimeFormat\tEndpoint\tAbsorbance\tRaw\tFALSE\t1\t\t\t\t\t\t2\t450 650 \t1\t12\t96';
  const f = parse(`##BLOCKS= 1\n${head}\n\tTemperature(C)\tA1\tA2\n\t25\t1.5\t1.6\n\n\t25\t0.05\t0.06\n\n~End\n`);
  assert.deepEqual(f.values.map((b) => [b.nm, b.values.map((v) => v.value)]), [[450, [1.5, 1.6]], [650, [0.05, 0.06]]]);
});

test('xlsx: text, numbers, times and several sheets', async () => {
  const bytes = xlsx([{ name: 'Plaat & co', rows: [['', 1, 2, 3], ['A', 0.5, '0,25', 'OVER'], ['B', 1, 2, 3]] }, { name: 'Kinetiek', rows: [['Time', 'A1', 'A2'], [{ date: 0.25 }, 7, 8]] }]);
  const f = Plate.parse(await Read.sheets(bytes));
  assert.deepEqual([value(f, 0, 'A1')[0], value(f, 0, 'A2')[0], value(f, 0, 'A3')[0]], [0.5, 0.25, 'OVER']);
  assert.deepEqual(value(f, 1, 'A2', { time: 21600 }), [8]);
  await assert.rejects(Read.sheets(bytes.slice(0, 200)), { code: 'broken' });
  await assert.rejects(Read.sheets(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])), { code: 'oldExcel' });
  await assert.rejects(Read.sheets(new Uint8Array()), { code: 'emptyFile' });
});

test('values that Excel made 1000 times larger are noticed, and only changed when asked', async () => {
  const f = Plate.parse(await Read.sheets(xlsx([{ name: 'x', rows: [['', 1, 2, 3], ['A', '0.809', 1060, '0.900'], ['B', '0.700', 2017, '0.300']] }])));
  assert.equal(f.warnings[0].code, 'thousandfold');
  const a2 = () => Plate.tidy([f]).find((r) => r.well === 'A2');
  assert.equal(a2().value, 1060);
  f.values[0].repair = true;
  assert.deepEqual([a2().value, a2().remark], [1.06, 'was 1060']);
  const counts = Plate.parse(await Read.sheets(xlsx([{ name: 'x', rows: [['', 1, 2, 3], ['A', 809, 1060, 900], ['B', 700, 2017, 300]] }])));
  assert.equal(counts.warnings.length, 0);
});

test('the same plate twice is taken once; equal numbers at another wavelength stay', () => {
  const p = grid((r, c) => r * 12 + c);
  assert.deepEqual(parse(`Raw Data (450)\n${p}\n\nRaw Data (450)\n${p}\n`).values.map((b) => b.include), [true, false]);
  assert.deepEqual(parse(`Raw Data (450)\n${p}\n\nRaw Data (620)\n${p}\n`).values.map((b) => b.include), [true, true]);
});

test('text files: encodings, quotes and separators', async () => {
  const text = 'Well\tMonster é\nA1\t0,5\n', wide = Buffer.from('\uFEFF' + text, 'utf16le');
  for (const bytes of [Buffer.from(text), wide, Buffer.from(text, 'latin1')]) assert.deepEqual((await Read.sheets(new Uint8Array(bytes)))[0].rows.slice(0, 2), [['Well', 'Monster é'], ['A1', '0,5']]);
  assert.deepEqual(Read.text('a,"x, ""y""",="007"\n1,2,3\n')[0].rows[0], ['a', 'x, "y"', '007']);
});

test('own plate layouts: grid, list and bare table', () => {
  const at = (l, w) => l.cells.find((x) => Plate.wellName(x.row, x.col) === w)?.text;
  assert.equal(at(Plate.layoutFrom('\t1\t2\nA\tblanco\tm1\nB\tm2\tm3'), 'B2'), 'm3');
  assert.equal(at(Plate.layoutFrom('Well\tNaam\nA1\tblanco\nC12\tm9'), 'C12'), 'm9');
  assert.equal(at(Plate.layoutFrom('blanco\tm1\nm2\tm3'), 'B1'), 'm2');
  const f = parse(Example.files[0].text), own = { ...Plate.layoutFrom('A1\tkater'), plate: '' }, rows = Plate.tidy([f], [own]);
  assert.deepEqual([rows.find((r) => r.well === 'A1').sample, rows.find((r) => r.well === 'A2').sample], ['kater', 'STD1']);
});

test('a pasted grid with names that look like wells, such as S1', () => {
  const got = (text) => Object.fromEntries(Plate.layoutFrom(text).cells.map((x) => [Plate.wellName(x.row, x.col), x.text]));
  assert.deepEqual(got('S1\tS1\tM1\nS2\tS2\tM2\nB\tB\tB1'), { A1: 'S1', A2: 'S1', A3: 'M1', B1: 'S2', B2: 'S2', B3: 'M2', C1: 'B', C2: 'B', C3: 'B1' });
  assert.deepEqual(got('S1\tS2\tS3\nS4\tS5\tS6'), { A1: 'S1', A2: 'S2', A3: 'S3', B1: 'S4', B2: 'S5', B3: 'S6' });
  assert.deepEqual(got('S1\tblanco\nS2\tcontrole'), { A1: 'S1', A2: 'blanco', B1: 'S2', B2: 'controle' });
  assert.deepEqual(got('M1\tM1\nB\tB'), { A1: 'M1', A2: 'M1', B1: 'B', B2: 'B' });
  assert.deepEqual(got('M1\tx\nM1\ty'), { A1: 'M1', A2: 'x', B1: 'M1', B2: 'y' });
  // lists stay lists, also when the names look like wells
  assert.deepEqual(got('A1\tS1\nA2\tS1\nB1\tM1'), { A1: 'S1', A2: 'S1', B1: 'M1' });
  assert.deepEqual(got('A1\tm1\t10\t10\nA2\tm2\t5\t10'), { A1: 'm1', A2: 'm2' });
  assert.deepEqual(got('Well\tNaam\tPlaat\nS1\tm1\tP2\nT1\tm2\tP2'), { S1: 'm1', T1: 'm2' });
  assert.deepEqual(got('\t1\t2\nA\tS1\tS1\nB\tM1\tM1'), { A1: 'S1', A2: 'S1', B1: 'M1', B2: 'M1' });
});

test('the three shapes hold the same values and know where each came from', () => {
  const rows = Plate.tidy(Example.files.map((f) => parse(f.text, f.name))), heads = TEXT.en.heads, sum = (list) => list.reduce((a, v) => a + (typeof v === 'number' ? v : 0), 0);
  const total = sum(rows.map((r) => r.value));
  for (const shape of ['long', 'measurements', 'wells']) {
    const t = Plate.table(rows, shape, heads);
    let got = 0;
    if (shape === 'long') got = sum(t.slice(1).map((r) => r[t[0].indexOf('value')]));
    else for (let i = 1; i < t.length; i++) for (let c = 0; c < t[0].length; c++) { const r = t.from(i, c); if (t[0][c] === (shape === 'wells' ? r.well : r.measurement) && t[i][c] !== '') { assert.equal(t[i][c], r.value ?? r.remark); got += r.value ?? 0; } }
    assert.ok(Math.abs(got - total) < 1e-6, shape);
    assert.equal(t.clash, 0);
  }
});

test('times and wells', () => {
  assert.deepEqual(['0:30', '01:00:05', '1.02:00:00', '2 min 5 s', '15s', ''].map((x) => Plate.seconds(x)), [30, 3605, 93600, 125, 15, null]);
  assert.deepEqual(['A1', 'P24', 'AF48', 'A 01', 'I13', 'Q', 'A0', 'A49'].map((w) => { const x = Plate.wellOf(w); return x && Plate.wellName(x.row, x.col); }), ['A1', 'P24', 'AF48', 'A1', 'I13', null, null, null]);
});

test('every warning and error has a text', () => {
  for (const [, k] of read('plate.js').matchAll(/code: '(\w+)'/g)) assert.ok(`w_${k}` in TEXT.nl, k);
  for (const [, k] of read('read.js').matchAll(/fail\('(\w+)'\)/g)) assert.ok(`e_${k}` in TEXT.nl, k);
});

// ---------- the same in every tool: keep these ----------

test('tables: separators, quotes and numbers', () => {
  assert.deepEqual(Kit.parseCsv('\uFEFFa;b\r\n"x;1";"say ""hi"""\r\n\r\n'), [['a', 'b'], ['x;1', 'say "hi"']]);
  assert.deepEqual(Kit.parseCsv('a,b\n1,\n'), [['a', 'b'], ['1', '']]);
  assert.deepEqual(['12,4', '1.234,5', '1,234.5', '1.234.567', '-0.5', '1e-3', 'A1', '', '1,2,3'].map(Kit.number), [12.4, 1234.5, 1234.5, 1234567, -0.5, 0.001, null, null, null]);
  assert.equal(Kit.toCsv([['a;b', 1.5, '=1+1', '-3', null]], 'nl'), `\uFEFF"a;b";1,5;'=1+1;-3;\r\n`);
  assert.ok(Kit.isNewer('1.10.0', '1.9.3') && !Kit.isNewer('1.0.0', '1.0.0') && !Kit.isNewer('0.9.9', '1.0.0'));
});

test('Dutch and English have the same texts, and every text that is used exists', () => {
  const gaps = (s) => [...JSON.stringify(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
  for (const T of [TEXT, KIT_TEXT]) {
    assert.deepEqual(Object.keys(T.nl).sort(), Object.keys(T.en).sort());
    for (const k of Object.keys(T.nl)) {
      assert.deepEqual(gaps(T.nl[k]), gaps(T.en[k]), k);
      assert.equal(Array.isArray(T.nl[k]) && T.nl[k].length, Array.isArray(T.en[k]) && T.en[k].length, k);
    }
  }
  const source = read('index.html') + read('app.js') + read('kit.js');
  for (const [, k] of source.matchAll(/(?:data-t="|\bt\(')(\w+)["']/g)) if (!k.endsWith('_')) assert.ok(k in TEXT.nl || k in KIT_TEXT.nl, k);
});

test('every element that the code asks for is on the page', () => {
  const html = read('index.html');
  for (const [, id] of (read('app.js') + read('kit.js')).matchAll(/\$\('([\w-]+)'\)/g)) assert.ok(html.includes(`id="${id}"`), id);
});

test('the build is one file that loads nothing from elsewhere', () => {
  execFileSync(process.execPath, [`${__dirname}/build.js`]);
  const html = read(`dist/${TOOL.file}`);
  assert.match(html, /Content-Security-Policy" content="default-src 'none'/);
  assert.doesNotMatch(html, /<script[^>]+src=|<link[^>]+href="(?!data:)|@import/);
});

'use strict';
// Finds the plates in the cells of an export and makes one row per value. No screen here, so that test.js can run it.
const Plate = (() => {
  // ---------- cells ----------
  const blank = (v) => v === undefined || v === null || v === '' || (typeof v === 'string' && !v.trim());
  const str = (v) => (blank(v) ? '' : String(v).trim());
  const number = (v) => (typeof v === 'number' ? v : blank(v) ? null : Kit.number(v));
  const letters = (i) => (i < 26 ? String.fromCharCode(65 + i) : 'A' + String.fromCharCode(39 + i)); // 26 is AA, for 1536 wells
  function rowIndex(v) { // A..Z, AA..AF; BMG writes a..f for AA..AF
    const s = typeof v === 'string' ? v.trim() : '';
    if (/^[A-Z]$/.test(s)) return s.charCodeAt(0) - 65;
    if (/^[a-f]$/.test(s)) return s.charCodeAt(0) - 97 + 26;
    return /^A[A-F]$/.test(s) ? s.charCodeAt(1) - 65 + 26 : -1;
  }
  function wellOf(v) { // 'A1', 'A01', 'A 1' or 'Sample 1 (A01)' becomes { row, col, name }
    if (typeof v !== 'string') return null;
    const m = v.trim().match(/^([A-Z]|[a-f]|A[A-F]) ?(\d{1,2})$/) ?? v.trim().match(/^(?:(.+?)\s*)\(([A-Z]|A[A-F])(\d{1,2})\)$/)?.toSpliced(1, 1);
    if (!m) return null;
    const row = rowIndex(m[1]), col = Number(m[2]) - 1;
    if (row < 0 || col < 0 || col > 47) return null;
    return { row, col, name: v.includes('(') ? v.trim().replace(/\s*\([^()]*\)$/, '') : '' };
  }
  const wellName = (row, col) => letters(row) + (col + 1);
  // What a reader writes instead of a number, such as OVRFLW or >4.000. The text is kept as a remark.
  const FLAG = /^(\W+|n\/?a|nan|n\.?d\.?|(ov|un)(er|r)\w*|over ?range|sat\w*|mask\w*|inval\w*|err\w*|excl\w*|out of.*|empty|missing|low|high|\*.*\*|[<>≤≥]\s*-?[\d.,]+.*|#\w.*|no ?(sum|read|value).*|path\?)$/i;
  function reading(v) {
    if (blank(v)) return null;
    const n = number(v);
    if (n !== null) return Number.isFinite(n) ? { value: n, flag: '' } : null;
    const s = str(v), star = s.match(/^\*(.+)\*$/), inner = star && number(star[1]); // Gen5 marks a masked well with stars
    if (star && inner !== null) return { value: inner, flag: s };
    return /^-+$/.test(s) ? null : { value: null, flag: s };
  }
  const isFlag = (s) => FLAG.test(s);

  // ---------- times ----------
  const UNIT = { ms: 0.001, s: 1, m: 60, h: 3600 };
  function unitOf(s) {
    const m = str(s).match(/[[(_/ ](ms|msec|s|sec\w*|m|min\w*|h|hr|hours?|uur|std)\.?[\])]?$/i);
    return m ? UNIT[m[1].toLowerCase() === 'ms' || /^msec/i.test(m[1]) ? 'ms' : /^s(ec|$)/i.test(m[1]) ? 's' : /^m/i.test(m[1]) ? 'm' : 'h'] : null;
  }
  function seconds(v, unit = 1) {
    if (blank(v)) return null;
    const n = number(v);
    if (n !== null) return round(n * unit);
    const s = str(v);
    let m = s.match(/^(?:(\d+)[. ])?(\d+):(\d{2}):(\d{2}(?:[.,]\d+)?)$/);
    if (m) return round(Number(m[1] ?? 0) * 86400 + m[2] * 3600 + m[3] * 60 + Number(m[4].replace(',', '.')));
    m = s.match(/^(\d+):(\d{2}(?:[.,]\d+)?)$/);
    if (m) return round(m[1] * 60 + Number(m[2].replace(',', '.')));
    m = s.match(/^(?:(\d+)\s*h)?\s*(?:(\d+)\s*min)?\s*(?:([\d.,]+)\s*s)?$/);
    return m && m[0].trim() ? round((m[1] ?? 0) * 3600 + (m[2] ?? 0) * 60 + (m[3] ? number(m[3]) : 0)) : null;
  }
  const p2 = (n) => String(n).padStart(2, '0');
  const round = (n) => Math.round(n * 1e4) / 1e4;

  // ---------- what a heading means ----------
  function keyOf(v) {
    const s = str(v);
    if (!s) return null;
    if (/^(avg\.?\s*|measurement\s*|kinetic\s*)?(time|zeit|tijd|elapsed)(?!r)/i.test(s) && !/date/i.test(s)) return 'time';
    if (/^(temp|chamber temp)/i.test(s) || /^T(°|º|�|\?|\s)/.test(s)) return 'temp';
    if (/^(cycle|zyklus|cyclus|reading|iteration|repeat)\b(?! ?time)/i.test(s)) return 'cycle';
    if (/^(wavel|wellenl|golflengte|\[nm\]$)/i.test(s)) return 'nm';
    if (/^(content|sample( ?(name|id))?|well id|sample type|id|monster(naam)?|naam|name|inhoud)$/i.test(s)) return 'sample';
    if (/^(standard )?conc(entration)?s?\b(?!.*original)/i.test(s) && !/^conc\w*$/i.test(s)) return 'conc';
    if (/^dilutions?( factor)?$/i.test(s)) return 'dilution';
    if (/^group$/i.test(s)) return 'group';
    if (/^plate( ?(id|name|number|nr\.?|barcode))?$|^barcode$/i.test(s)) return 'plate';
    return null;
  }
  const LAYOUT = [[/^(\d+\.\s*)?(plate ?)?(layout|platemap|plate map|plaatindeling)\b|^(well id|sample|samples|monster|content)$/i, 'sample'],
    [/^conc\/dil$|^(\d+\.\s*)?standard conc/i, 'conc'], [/^(\d+\.\s*)?dilution/i, 'dilution']];
  const layoutField = (s) => LAYOUT.find(([re]) => re.test(str(s)))?.[1] ?? null;
  const CALCULATED = /blank|^count$|correct|mean|average|\bavg|\bst\.?d|\bsd\b|\bcv|conc|ratio|reduced|\bmax\b|\bmin\b|slope|calc|\bfit|normali|subtract|pathlength|\blag\b|r-?sq|crosstalk|factor|purity|^\[.*\]$|result$/i;
  const TYPES = [[/polari[sz]/i, 'fluorescence polarization'], [/time.?resolved|\bh?trf\b/i, 'time-resolved fluorescence'], [/fluor|\bfi\b|\brfu\b/i, 'fluorescence'], [/lumi|\brlu\b|\blum\b/i, 'luminescence'],
    [/absor|extin[ck]|\babs\b|photometric|\bod_?\d{3}|\bod\b|^a\d{3}\b/i, 'absorbance'], [/alpha/i, 'alphascreen']];
  const typeOf = (s) => TYPES.find(([re]) => re.test(str(s)))?.[1] ?? null;
  const okNm = (n) => n >= 190 && n <= 1100;
  function opticsOf(label) { // wavelengths that are part of a name: 'Raw Data (580/620)', 'GFP:485,528', '260:280', 'OD600'
    const s = str(label).replace(/ \[(test|ref)\]$/i, '');
    let m = s.match(/(?<!\d)(\d{3})(?:[/-]\d{1,2}(?:\.\d)?)?\s*[,/ ]\s*(\d{3})(?:[/-]\d{1,2}(?:\.\d)?)?(?![\d%])/);
    if (m && okNm(+m[1]) && okNm(+m[2]) && !/ratio/i.test(s)) return { ex: +m[1], em: +m[2] };
    m = s.match(/:\s*(\d{3,4})(?:\s*nm)?\s*\]?$/) ?? s.match(/^(\d{3,4})(\s*nm)?$/) ?? s.match(/(?<!\d)(\d{3,4})\s*nm/i) ?? s.match(/@\s*(\d{3})(?!\d)/) ?? s.match(/\((\d{3})(?:\s\d)?\)/) ?? s.match(/\[(\d{3})\]$/) ?? s.match(/^blank (\d{3})$/i)
      ?? s.match(/\b(?:A|OD|Abs(?:orbance)?)[:_ ]?(\d{3})(?!\d)/i);
    return m && okNm(+m[1]) ? { nm: +m[1] } : {};
  }

  // ---------- one sheet ----------
  function scan(sheet, file) {
    const rows = sheet.rows, at = (r, c) => rows[r]?.[c], blocks = [], warnings = [];
    const st = { plate: '', type: null, sections: [], step: '', reads: [], temps: [], stamps: [] }; // what the lines so far have said
    const used = (r) => (rows[r] ?? []).reduce((a, v, c) => { if (!blank(v)) a.push(c); return a; }, []);
    const emptyRow = (r) => !rows[r] || rows[r].every(blank);
    let ctx = []; // rows since the last block
    let last = 0; // the first row after the last block

    // ----- lines between the plates -----
    function line(r) {
      const cs = used(r);
      if (!cs.length) return;
      const a = str(at(r, cs[0])), b = cs.length > 1 ? at(r, cs[1]) : '', alone = cs.length === 1;
      ctx.push({ r, a, b, alone, n: cs.length });
      let m;
      if (stamp(a)) { st.stamps.push(stamp(a)); ctx.pop(); return; }
      if (/^plate number$/i.test(a) && !blank(b)) { st.plate = str(b); st.reads = []; st.type = null; }
      else if ((m = a.match(/^Plate:\s*(\d+) - Wavelength:\s*(\d+)/i))) { st.plate = `Plate ${m[1]}`; st.sections = [{ nm: +m[2], type: 'absorbance' }]; }
      else if (/^barcode:?$/i.test(a) && file.vendor === 'Kaleido' && !blank(b)) st.plate = str(b);
      else if (file.vendor === 'Kaleido' && (m = a.match(/^Barcode:\s*(\S.*)$/i))) st.plate = m[1];
      // Tecan: every measurement has its own list of settings
      if (/^(mode|modus)$/i.test(a) && typeOf(b)) st.sections.push({ type: typeOf(b), r });
      const sec = st.sections.at(-1);
      if (sec && !blank(b)) {
        if (/^(name|naam)$/i.test(a) && sec.r !== undefined) sec.name = str(b);
        if (/^(measurement )?(wavelength|wellenl.nge)$/i.test(a)) sec.nm = number(b);
        if (/^(excitation wavelength|exzitationswellenl.nge|anregungswellenl.nge)/i.test(a)) sec.ex = number(b);
        if (/^emission(s)?[ ]?(wavelength|wellenl.nge)/i.test(a)) sec.em = number(b);
      }
      if ((m = a.match(/^label:\s*(.+)$/i))) st.label = m[1];
      if ((m = a.match(/^wavelength:\s*(\d+)/i))) st.nm = +m[1];
      if (/^(actual )?temperature:?$/i.test(a) && number(b) !== null) st.temps.push(number(b));
      // Gen5: the procedure names the reads
      if (/^read$/i.test(a) && !blank(b)) st.reads.push({ name: typeOf(b) && /endpoint|spectrum|kinetic|scan/i.test(str(b)) ? '' : str(b), type: typeOf(b), waves: [] });
      else if (st.reads.length && alone) {
        const read = st.reads.at(-1);
        if (/(endpoint|spectrum|scan)$/i.test(a) && typeOf(a)) read.type = typeOf(a);
        if ((m = a.match(/^wavelengths:\s*(.+)$/i))) read.waves.push(...m[1].match(/\d+/g).map(Number));
      }
      if (alone && typeOf(a) && !/^(raw|label|name|\d)/i.test(a) && a.length < 40) st.type = typeOf(a);
      if (/^measurement type:?$/i.test(a)) st.type = typeOf(b) ?? st.type;
    }
    const stamp = (s) => s.match(/\/\s*([\d.,]+)\s*sec\s*\/\s*([\d.,]+)\s*°C/); // Magellan lists the moments above the wells
    const SKIP = /^(\W+$|results?|layout|raw data(?!.*\d)|start time|startzeit|end ?time|endzeit|temperature|actual temp|.*temperature:|time \d+ \(|procedure|plate ?\d*$|measurement results|autoloading|date\b|foo$)/i;
    // The name above a plate: 'Raw Data (450)', 'Results for ABS mono 1', 'OD600:600'
    function title() {
      for (const l of ctx) if (/^results? for\b/i.test(l.a)) return (l.a.length > 13 ? l.a.replace(/^results? for\s*/i, '') : str(l.b)) || '';
      const own = ctx.filter((l) => l.alone && !SKIP.test(l.a) && l.a.length <= 80);
      const near = own.at(-1);
      if (file.vendor === 'Tecan') { // a loose line right above the table, otherwise the name in the settings
        const end = ctx.at(-1);
        if (end?.alone && !SKIP.test(end.a) && !/^\w+:$/.test(end.a)) return end.a;
        return st.sections.at(-1)?.name ?? st.label ?? '';
      }
      if (near && ctx.filter((l) => l.r > near.r && l.n > 1 && !SKIP.test(l.a)).length > 2) return '';
      return (near?.a ?? '').replace(/^\d+\.\s+/, '');
    }
    function when() { // the time of a plate that was read several times
      for (const l of ctx.toReversed()) {
        let m = l.a.match(/time\s+(\d+)\s*\(([\d:.,]+)\)/i);
        if (m) return { cycle: +m[1], time: seconds(m[2]) };
        m = l.a.match(/^iteration:?\s*(\d+)/i) ?? (/^iteration:?$/i.test(l.a) ? [0, l.b] : null);
        if (m) return { cycle: Number(m[1]) };
      }
      return {};
    }
    const oneTemp = () => { const t = ctx.filter((l) => /^(actual )?temperature:?$/i.test(l.a)).map((l) => number(l.b)); return t.length && t.every((x) => x === t[0]) ? t[0] : null; };

    // ----- a finished table -----
    // series: [{ label, cells: [{ row, col, v, r, c, time, temp, cycle, nm, name, plate }] }]
    function add(kind, rect, series, more = {}) {
      const heading = more.title ?? title(), plate = more.plate ?? st.plate, base = { sheet: sheet.name, sheetIndex: file.sheets.indexOf(sheet), rect, kind, plate };
      let found = 0;
      series.forEach((s, k) => {
        const filled = s.cells.filter((x) => !blank(x.v));
        if (!filled.length) return;
        const name = str(s.label) || heading;
        const clock = filled.every((x) => /^\d+:\d{2}:\d{2}([.,]\d+)?$/.test(str(x.v)) || isFlag(str(x.v))); // a time as a result, such as Gen5's 'Lagtime'
        const texts = clock ? 0 : filled.filter((x) => reading(x.v)?.value == null && !isFlag(str(x.v))).length;
        let field = s.field ?? (s.label ? layoutField(s.label) : null) ?? (texts > 0 || !s.label ? layoutField(heading) : null);
        if (field === 'sample' && !texts && !/^(well id|sample|content)/i.test(name) && !/layout|map/i.test(name)) field = null;
        if (!field && texts > filled.length / 2) field = k === 0 || kind !== 'plate' ? 'sample' : ['sample', 'group', 'conc'][Math.min(k, 2)];
        if (field) {
          const cells = filled.filter((x) => !/^[-–?\s]+$/.test(str(x.v)));
          if (cells.length) { blocks.push({ ...base, layout: field, label: name, cells: cells.map((x) => ({ row: x.row, col: x.col, text: str(x.v), r: x.r, c: x.c, plate: x.plate })) }); found++; }
          return;
        }
        const values = [];
        for (const x of filled) {
          let v = reading(x.v);
          if (clock && v && v.value === null && !isFlag(v.flag)) v = { value: seconds(x.v), flag: v.flag };
          if (v) values.push({ row: x.row, col: x.col, ...v, r: x.r, c: x.c, time: x.time ?? null, temp: x.temp ?? null, cycle: x.cycle ?? null, nm: x.nm ?? null, name: x.name ?? '', plate: x.plate ?? '' });
        }
        if (!values.length) return;
        const label = name.replace(/\s*Read#\d+$/i, '').replace(/:$/, '');
        blocks.push({ ...base, label: clock ? `${label} (s)` : label, values, calculated: clock || (more.calculated ?? (CALCULATED.test(label) || derived(label))), ...optics(label, more) });
        found++;
      });
      return found;
    }
    // Gen5 names every read in the procedure; a plate with another name was calculated from them.
    const derived = (label) => file.vendor === 'Gen5' && st.reads.length > 0 && !/^(read \d|\d{3}\b|lum\b|alpha\b|e[mx] spectrum|spectrum|<)/i.test(label) && !Object.keys(opticsOf(label)).length && !st.reads.some((x) => x.name && label.startsWith(x.name));
    function optics(label, more) {
      const o = { type: null, nm: null, ex: null, em: null, ...opticsOf(label), ...more.optics };
      const read = st.reads.find((x) => x.name && label.includes(`${x.name}:`)) ?? st.reads.find((x) => !x.name && o.nm && x.waves.includes(o.nm));
      const sec = st.sections.find((x) => x.name && x.name === label) ?? st.sections.find((x) => x.name && label.startsWith(`${x.name}:`)) ?? null;
      if (sec) { o.section = sec; o.nm ??= sec.nm ?? null; o.ex ??= sec.ex ?? null; o.em ??= sec.em ?? null; }
      if (o.ex === null && o.nm === null && o.em === null && st.nm && okNm(st.nm)) o.nm = st.nm;
      const only = new Set(st.reads.map((x) => x.type).filter(Boolean));
      o.type = more.optics?.type ?? sec?.type ?? read?.type ?? typeOf(label) ?? (o.ex ? 'fluorescence' : null) ?? (only.size === 1 ? [...only][0] : null) ?? (only.size ? null : st.type);
      return o;
    }

    // ----- A: a plate as a grid, with 1 2 3 ... above and A B C ... in front -----
    function grid(r) {
      const row = rows[r], runs = [];
      for (let c = 0; c < row.length; c++) {
        const first = number(row[c]);
        if (first === null || first < 1 || first > 47 || first % 1) continue;
        let n = 1;
        while (number(row[c + n]) === first + n && first + n <= 48) n++;
        if (n >= 2 && c > 0 && rowIndex(at(r + 1, c - 1)) >= 0 && number(row[c - 1]) === null) runs.push({ c, n, first });
        c += n - 1;
      }
      if (!runs.length) return null;
      let bottom = r;
      for (const { c, n, first } of runs) {
        const series = [];
        let L = -1, k = 0, rr = r + 1;
        for (; rr < rows.length; rr++) {
          const next = rowIndex(at(rr, c - 1));
          if (next > L) { L = next; k = 0; }
          else if (blank(at(rr, c - 1)) && L >= 0 && !emptyRow(rr) && rows[rr].slice(c, c + n + 1).some((v) => !blank(v)) && !isHeader(rr, c, n)) k++;
          else break;
          const s = (series[k] ??= { label: '', cells: [] });
          if (!s.label && !runs.some((x) => x.c - 1 === c + n)) s.label = str(at(rr, c + n));
          for (let i = 0; i < n; i++) s.cells.push({ row: L, col: first - 1 + i, v: at(rr, c + i), r: rr, c: c + i });
        }
        bottom = Math.max(bottom, rr - 1);
        const corner = str(at(r, c - 1)), w = when(), temp = oneTemp();
        for (const s of series.filter(Boolean)) for (const x of s.cells) { x.time = w.time; x.cycle = w.cycle; x.temp = temp; }
        const more = { };
        if (file.vendor === 'SkanIt') Object.assign(more, skanit(corner));
        else if (corner && corner !== '<>' && !/^(plate|row|rij)$/i.test(corner) && series.length === 1 && !series[0].label) more.title = layoutField(corner) || !title() ? corner : title();
        add('plate', { r0: r, c0: c - 1, r1: rr - 1, c1: c + n - 1 + (series.some((s) => s?.label) ? 1 : 0) }, series.filter(Boolean), more);
      }
      return bottom;
    }
    const isHeader = (r, c, n) => { for (let i = 0; i < Math.min(n, 3); i++) if (number(at(r, c + i)) !== number(at(r, c)) + i) return false; return number(at(r, c)) === 1 && rowIndex(at(r + 1, c - 1)) >= 0; };
    function skanit(corner) {
      const loose = ctx.filter((l) => l.alone && !/^(wavelength|measurement results|variable|source step|type|formula|fit|sample group|saved)/i.test(l.a));
      const plate = loose.at(-1)?.a;
      if (plate && plate !== st.step) st.plate = plate;
      const unit = /^(abs|rlu|rfu|sample|value|)$/i.test(corner);
      return { title: /^sample$/i.test(corner) || layoutField(corner) ? corner : unit || !st.step ? st.step || corner : `${st.step} - ${corner}`,
        plate: st.plate, calculated: !/^(absor|fluor|lumin|time)/i.test(st.step), optics: { type: typeOf(st.step) } };
    }

    // ----- a grid without letters or numbers (EnVision, Multiskan Spectrum) -----
    const SIZES = { 12: 8, 24: 16, 48: 32, 6: 4, 8: 6, 4: 3, 3: 2 };
    function bare(r, strict) {
      const cs = used(r);
      if (cs.length < 2 || !cs.every((c) => reading(at(r, c))?.value != null || isFlag(str(at(r, c))))) return null;
      const c0 = cs[0], n = cs.at(-1) - c0 + 1;
      let rr = r;
      while (rr < rows.length && rr - r < 32 && !emptyRow(rr) && used(rr).every((c) => c >= c0 && c < c0 + n && (number(at(rr, c)) !== null || isFlag(str(at(rr, c)))))) rr++;
      const height = rr - r;
      if (strict ? SIZES[n] !== height : height < 2) return null;
      const w = when(), cells = [];
      for (let y = 0; y < height; y++) for (let i = 0; i < n; i++) cells.push({ row: y, col: i, v: at(r + y, c0 + i), r: r + y, c: c0 + i, ...w });
      const sec = st.sections.at(-1);
      add('plate', { r0: r, c0, r1: rr - 1, c1: c0 + n - 1 }, [{ label: '', cells }], strict ? { title: title() } : { title: st.envLabel ?? (sec?.nm ? String(sec.nm) : 'Photometric'), optics: sec ? { nm: sec.nm, type: sec.type } : {}, calculated: st.envCalc });
      return rr - 1;
    }
    function envision(r) { // two small tables above each plate say what it is
      const a = str(at(r, 0));
      if (/^plate information/i.test(a)) {
        const head = (rows[r + 1] ?? []).map(str), vals = rows[r + 2] ?? [], code = str(vals[head.indexOf('Barcode')]);
        st.plate = `Plate ${str(vals[0])}${code ? ` (${code})` : ''}`;
        st.envCalc = vals.some((v) => /^calc \d/i.test(str(v)));
        st.envLabel = str(vals[head.indexOf('Label')]) || null;
        if (st.envLabel) st.type = typeOf(st.envLabel);
        return r + 2;
      }
      if (/^background information/i.test(a)) {
        const i = (rows[r + 1] ?? []).map(str).indexOf('Label');
        st.envLabel = str(at(r + 2, i)) || st.envLabel;
        st.type = typeOf(st.envLabel);
        let rr = r + 2;
        while (!emptyRow(rr + 1) && rows[rr + 1]) rr++;
        return rr;
      }
      return null;
    }

    // ----- B: the wells next to each other in a heading, with times or names below -----
    function across(r) {
      const row = rows[r];
      let c0 = row.findIndex((v) => wellOf(v));
      if (c0 < 0) return null;
      const wells = [];
      for (let c = c0; c < row.length; c++) { const w = wellOf(row[c]); if (w) wells.push({ c, ...w }); else if (!blank(row[c])) break; }
      const keys = row.slice(0, c0).map((v, c) => ({ c, key: keyOf(v), text: str(v) })).filter((x) => x.text);
      if (new Set(wells.map((w) => w.row * 48 + w.col)).size < wells.length) return null;
      if (wells.length < 2 && !keys.some((k) => k.key && k.key !== 'sample')) return null;
      // rows with a name in front ('Content', 'Raw Data (600)') instead of a time
      const front = (rr) => row.slice(0, c0).map((_, c) => at(rr, c)).filter((v) => !blank(v));
      const below = front(r + 1);
      const c1 = wells.at(-1).c;
      if (!emptyRow(r + 1) && rows[r + 1].some((v, c) => wellOf(v) && c < c0)) return null;
      const listed = c0 > 0 && below.length && below.every((v) => seconds(v) === null && !/^\d/.test(str(v)));
      if (listed || (c0 > 0 && /^well$/i.test(keys[0]?.text ?? '') && keys.length === 1)) {
        const series = [];
        let rr = r + 1;
        for (; rr < rows.length && !emptyRow(rr); rr++) {
          const label = front(rr).map(str).join(' ');
          if (!label || !wells.some((w) => !blank(at(rr, w.c))) && !keyOf(label)) break;
          const k = keyOf(label), field = k === 'sample' || k === 'conc' || k === 'dilution' || k === 'group' ? k : undefined;
          series.push({ label, field, cells: wells.map((w) => ({ ...w, v: at(rr, w.c), r: rr })) });
        }
        return series.length && add('wells across', { r0: r, c0: 0, r1: rr - 1, c1 }, series) ? rr - 1 : null;
      }
      const timeKey = keys.find((k) => k.key === 'time'), tempKey = keys.find((k) => k.key === 'temp'), nmKey = keys.find((k) => k.key === 'nm'), cycleKey = keys.find((k) => k.key === 'cycle');
      const cells = [];
      let rr = r + 1, blanks = 0, n = 0;
      for (; rr < rows.length; rr++) {
        if (emptyRow(rr)) { if (++blanks > 0) break; continue; }
        const f = front(rr);
        if (f.length && f.every((v) => seconds(v) === null && !/\d/.test(str(v)))) break;
        const vals = wells.filter((w) => !blank(at(rr, w.c)));
        if (!vals.length) { if (!f.length) break; continue; }
        n++;
        const time = timeKey ? seconds(at(rr, timeKey.c), unitOf(timeKey.text) ?? 1) : null;
        for (const w of vals) cells.push({ row: w.row, col: w.col, name: w.name, v: at(rr, w.c), r: rr, c: w.c, time, temp: tempKey ? number(at(rr, tempKey.c)) : null, nm: nmKey ? number(at(rr, nmKey.c)) : null, cycle: nmKey ? null : cycleKey ? number(at(rr, cycleKey.c)) : n });
      }
      if (!cells.length) return null;
      if (timeKey && unitOf(timeKey.text) === null && cells.every((x) => x.time !== null) && cells.every((x) => number(at(x.r, timeKey.c)) !== null)) warnings.push({ code: 'timeUnit', where: place(r) });
      const unknown = keys.filter((k) => !k.key && !/date/i.test(k.text));
      if (!timeKey && !nmKey && !cycleKey && unknown.length) warnings.push({ code: 'unknownKey', where: place(r), text: unknown[0].text });
      const own = tempKey?.text.replace(/^T\S{0,2}\s+/, '').trim(), named = own && !/^temp/i.test(own) ? own : '';
      const more = file.vendor === 'SkanIt' ? skanit('') : {};
      add(nmKey ? 'spectrum' : 'wells across', { r0: r, c0: 0, r1: rr - 1, c1 }, [{ label: named, cells }], more);
      return rr - 1;
    }

    // ----- C: the wells below each other, with one or more columns of values -----
    function down(r, split) { // split: 'Well Row' and 'Well Col' as two columns
      const row = rows[r], start = split ? r + 1 + (rowIndex(at(r + 1, split[0])) < 0 ? 1 : 0) : r;
      const well = (rr, c) => { if (!split) return wellOf(at(rr, c)); const y = rowIndex(at(rr, split[0])), x = number(at(rr, split[1])); return y >= 0 && x >= 1 && x <= 48 ? { row: y, col: x - 1, name: '' } : null; };
      let firsts = split ? [split[1]] : row.map((v, c) => (wellOf(v) ? c : -1)).filter((c) => c >= 0);
      if (!firsts.length || (split && !well(start, split[1]))) return null;
      // the heading: rows right above, up to an empty row
      const heads = [];
      if (split) for (let h = r; h < start; h++) heads.push(h); else for (let h = r - 1; h >= last && !emptyRow(h) && heads.length < 8; h--) heads.unshift(h);
      if (!heads.length && r - 1 >= last && emptyRow(r - 1)) for (let h = r - 2; h >= last && !emptyRow(h) && heads.length < 4 && used(h).length > 1; h--) heads.unshift(h);
      const headOf = (c) => heads.map((h) => at(h, c)).filter((v) => !blank(v) && !/^[\d.,]+ ?(s|°C)$/.test(str(v)) && !keyRows.has(v));
      const keyRows = new Set();
      const gap = rows.findIndex((x, y) => y > start && emptyRow(y)), first6 = rows.slice(start, Math.min(start + 6, gap < 0 ? rows.length : gap));
      if (st.stamps.length) firsts = [...new Set(first6.flatMap((x) => x.map((v, c) => (wellOf(v) ? c : -1)).filter((c) => c >= 0)))].sort((a, b) => a - b); // Magellan can leave gaps in the first row
      firsts = firsts.filter((c, i) => i === 0 || !(heads.some((h) => ['sample', 'group'].includes(keyOf(at(h, c)))) || !first6.every((x) => blank(x[c]) || wellOf(x[c]))));
      if (!split && firsts.length > 1 && firsts[1] === firsts[0] + 1) firsts = [firsts[0]];
      let end = start;
      while (end < rows.length && firsts.some((c) => well(end, c))) end++;
      const width = Math.max(...rows.slice(start, end).map((x) => x.length));
      const below = end < rows.length && !emptyRow(end) ? end : -1, tail = [];
      for (let t = below; t >= 0 && t < rows.length && !emptyRow(t) && t < below + 3 && (keyOf(at(t, used(t)[0]))); t++) tail.push(t);
      const loose = rows[below]; // numbers that belong to no well, such as a mean someone added
      if (loose && !tail.length && used(below).filter((c) => number(loose[c]) !== null).length >= 3) warnings.push({ code: 'looseRows', where: place(below), text: str(loose[used(below)[0]]).slice(0, 30) });

      let count = 0;
      const series = [], seen = [];
      firsts.forEach((wc, g) => {
        const from = firsts.length === 1 ? 0 : wc + 1, to = firsts[g + 1] ?? width, cols = [];
        for (let c = from; c < to; c++) if (c !== wc && !(split && split.includes(c))) cols.push(c);
        const body = (c) => { const a = []; for (let rr = start; rr < end; rr++) if (well(rr, wc) && !blank(at(rr, c))) a.push(at(rr, c)); return a; };
        // key rows: 'Time [s]', 0, 30, 60 ... or 'Cycle Nr.', 1, 2, 3
        const keyed = {};
        const useKey = (h) => {
          for (const c of used(h)) {
            const k = keyOf(at(h, c));
            const right = cols.filter((x) => x > c && !blank(at(h, x)));
            if (!['time', 'temp', 'cycle', 'nm'].includes(k)) { if (!/^(content|well|)$/i.test(str(at(h, c)))) break; continue; }
            const ok = right.filter((x) => (k === 'time' ? seconds(at(h, x)) : number(at(h, x))) !== null || /^-+$/.test(str(at(h, x))));
            if (right.length && ok.length === right.length) { keyed[k] = { h, c, unit: unitOf(at(h, c)) ?? 1, text: str(at(h, c)) }; for (const x of right) keyRows.add(at(h, x)); keyRows.add(at(h, c)); }
            break;
          }
          const vals = cols.map((c) => str(at(h, c))).filter(Boolean);
          if (!keyed.time && vals.length && vals.every((v) => /^[\d.,]+ ?s$/.test(v))) keyed.time = { h, unit: 1, text: '' };
          if (vals.some((v) => /^[\d.,]+ ?°C$/.test(v))) keyed.temp = { h, unit: 1, text: '' };
        };
        for (const h of heads) useKey(h);
        for (const h of tail) useKey(h);
        const matrix = keyed.time || keyed.nm || keyed.cycle;
        const info = {}, values = [];
        for (const c of cols) {
          const list = body(c);
          if (!list.length) continue;
          const names = heads.map((h) => at(h, c)).filter((v) => !blank(v) && number(v) === null && seconds(v) === null && !/°C/.test(str(v)) && !Object.values(keyed).some((k) => k.c === c && str(v) === k.text));
          let name = str(names.at(-1));
          const top = heads.length ? at(heads.at(-1), c) : null;
          if (!name && !matrix && okNm(number(top))) name = str(top); // Gen5 calls a column just '450'
          if (!name && keyed.time) name = values.at(-1)?.name ?? ''; // a name stands over the first of its time points only
          const key = keyOf(name);
          const nums = list.filter((v) => reading(v)?.value != null).length, flags = list.filter((v) => reading(v)?.value == null && isFlag(str(v))).length;
          if (key === 'time' && !(matrix && nums === list.length && list.length > 1 && heads.length > 1 && keyed.time)) { (info.time ??= []).push({ c, unit: unitOf(name) ?? 1 }); continue; }
          if (['temp', 'cycle', 'nm', 'plate'].includes(key) && list.every((v) => key === 'plate' || number(v) !== null)) { info[key] ??= c; continue; }
          if (['sample', 'conc', 'dilution', 'group'].includes(key) || (!name && nums + flags < list.length / 2 && c < wc + 2 && !matrix)) { (info.fields ??= []).push({ c, field: key ?? 'sample', name: name || 'sample' }); continue; }
          if (/^(replicate|row|column|col|type|well.*|\d+ well)$/i.test(name)) continue;
          if (nums + flags >= list.length / 2) values.push({ c, name });
          else if (matrix && c === Object.values(keyed)[0]?.c) (info.fields ??= []).push({ c, field: 'sample', name: 'sample' });
        }
        if (firsts.length > 1 && !values.length) return;
        for (const f of info.fields ?? []) series.push({ label: f.name, field: f.field, cells: cellsOf(f.c) });
        function cellsOf(c, extra) {
          const out = [];
          for (let rr = start; rr < end; rr++) { const w = well(rr, wc); if (w) out.push({ ...w, v: at(rr, c), r: rr, c, plate: info.plate !== undefined ? str(at(rr, info.plate)) : '', ...extra?.(rr) }); }
          return out;
        }
        values.forEach((v, i) => {
          const key = (k) => (keyed[k] ? (k === 'time' ? seconds(at(keyed[k].h, v.c), keyed[k].unit) : number(str(at(keyed[k].h, v.c)).replace(/ ?°C$/, ''))) : null);
          const moment = st.stamps.length > 1 && st.stamps.length === values.length ? st.stamps[i] : null;
          const timed = moment || matrix && values.length > 1 && (key('time') !== null || key('nm') !== null || key('cycle') !== null || keyed.time?.c !== undefined);
          const time = info.time && (info.time.findLast((x) => x.c < v.c) ?? info.time[0]);
          const repeats = {};
          const cells = cellsOf(v.c, (rr) => {
            const w = well(rr, wc), id = w.row * 48 + w.col;
            repeats[id] = (repeats[id] ?? 0) + 1;
            if (moment) return { time: number(moment[1]), temp: number(moment[2]), cycle: i + 1 };
            return { time: time ? seconds(at(rr, time.c), time.unit) : key('time'), temp: info.temp !== undefined ? number(at(rr, info.temp)) : key('temp'), nm: info.nm !== undefined ? number(at(rr, info.nm)) : key('nm'),
              cycle: info.cycle !== undefined ? number(at(rr, info.cycle)) : timed ? (keyed.nm ? null : key('cycle') ?? i + 1) : repeats[id] };
          });
          if (!timed && Object.values(repeats).every((n) => n === 1) && info.cycle === undefined) for (const x of cells) x.cycle = null;
          const temp = keyed.temp?.text.replace(/^T\S{0,2}\s+/, '').trim(), label = v.name || (temp && !/^temp/i.test(temp) ? temp : '') || '';
          const same = timed ? seen.find((x) => x.label === label) : null; // each time point is a column of the same measurement
          if (same) same.cells.push(...cells); else { const s = { label: /^(value|wert|waarde)$/i.test(label) ? '' : label, cells }; series.push(s); if (timed) seen.push({ label, cells: s.cells }); }
          count++;
        });
      });
      if (!series.length) return null;
      const bottom = tail.length ? tail.at(-1) : end - 1;
      if (heads.length) ctx = ctx.filter((l) => l.r < heads[0]);
      const more = file.vendor === 'SkanIt' ? skanit('') : {};
      return add('wells down', { r0: heads[0] ?? start, c0: 0, r1: bottom, c1: width - 1 }, series, more) || count ? bottom : null;
    }
    const place = (r) => `${sheet.name ? `${sheet.name}, ` : ''}${r + 1}`;

    // ----- the sheet from top to bottom -----
    if (file.vendor === 'SkanIt') { st.step = str(at(4, 0)); if (/^(general|session|instrument|protocol|run log)/i.test(sheet.name)) return { blocks, warnings }; }
    if (file.vendor === 'SoftMax Pro') return softmax();
    for (let r = 0; r < rows.length; r++) {
      if (emptyRow(r)) continue;
      if (rows[r].some((v) => /^curve( name)?$/i.test(str(v)))) { while (r + 1 < rows.length && !emptyRow(r + 1)) r++; continue; } // the fit of a standard curve; its heading 'R2' looks like a well
      const plateRow = file.vendor === 'SkanIt' && r === 0 && /^name$/i.test(str(at(0, 0)));
      if (plateRow) st.plate = str(at(0, 1));
      let end = file.vendor === 'EnVision' ? envision(r) : null;
      if (end !== null) { r = end; ctx = []; continue; }
      end = grid(r);
      if (end === null && (file.vendor === 'EnVision' ? st.envLabel : st.sections.length && ctx.some((l) => /^iteration/i.test(l.a)))) { end = bare(r, false); if (end !== null) st.envLabel = file.vendor === 'EnVision' ? null : st.envLabel; }
      if (end === null) end = across(r);
      if (end === null) {
        const h = (rows[r] ?? []).map((v) => str(v).toLowerCase()), a = h.findIndex((v) => /^(well ?)?(row|rij)$/.test(v)), b = h.findIndex((v) => /^(well ?)?(col|column|kolom)$/.test(v));
        end = a >= 0 && b >= 0 ? down(r, [a, b]) : down(r);
      }
      if (end !== null) { r = end; ctx = []; last = end + 1; } else line(r);
    }
    if (!blocks.length) for (let r = 0; r < rows.length; r++) if (!emptyRow(r)) { // a bare 8 x 12 table of numbers
      const end = bare(r, true);
      if (end !== null) { warnings.push({ code: 'bare', where: place(r) }); r = end; }
    }
    // Tecan i-control lists the settings of all labels first and the tables after that, in the same order.
    if (st.sections.length && file.vendor === 'Tecan') {
      const all = blocks.filter((b) => b.values);
      if (all.length > 1 && all.length === st.sections.length && st.sections.every((s) => s.r < all[0].rect.r0) && all.every((b) => b.section === all[0].section))
        all.forEach((b, i) => { const s = st.sections[i]; Object.assign(b, { section: s, label: s.name ?? b.label, type: s.type, nm: s.nm ?? null, ex: s.ex ?? null, em: s.em ?? null }); });
      const open = all.filter((b) => !b.section), free = st.sections.filter((s) => !blocks.some((b) => b.section === s));
      if (open.length === free.length) open.forEach((b, i) => { b.type = free[i].type; b.nm ??= free[i].nm ?? null; b.ex ??= free[i].ex ?? null; b.em ??= free[i].em ?? null; });
    }
    return { blocks, warnings };

    // ----- SoftMax Pro: grids without letters, one per time or wavelength -----
    function softmax() {
      for (let r = 0; r < rows.length; r++) {
        const f = (rows[r] ?? []).map(str);
        if (/^group:$/i.test(f[0] ?? '')) { r = group(r, f[1]); continue; }
        if (f[0] !== 'Plate:') continue;
        const plate = f[1], light = /^(fluor|time)/i.test(f[5]), shift = /^fluor/i.test(f[5]) ? 1 : 0;
        const waves = (f[15 + shift] ?? '').split(' ').filter(Boolean).map(Number), ex = light ? (f[19 + shift] ?? '').split(' ').filter(Boolean).map(Number) : [];
        const spectrum = /^spectrum/i.test(f[4]), type = typeOf(f[5]) ?? f[5].toLowerCase(), wellScan = /scan/i.test(f[4]);
        let end = r + 1;
        while (end < rows.length && !/^~end/i.test(str(at(end, 0)))) end++;
        const head = r + 1, row = rows[head] ?? [], names = `${f[4]} ${f[5]}`;
        if (wellScan) { warnings.push({ code: 'wellScan', where: place(r) }); r = end; continue; }
        const optic = (i) => (light ? { type, ex: ex[i] ?? null, em: waves[i] ?? null } : { type, nm: waves[i] && okNm(waves[i]) ? waves[i] : null });
        const label = (i) => (light ? [ex[i], waves[i]].filter(Boolean).join('/') : waves[i] ? String(waves[i]) : '') || (spectrum ? names : f[5]);
        // sets of columns next to each other, one per wavelength
        const sets = [];
        for (let c = 1; c < row.length; c++) {
          const w = wellOf(row[c]), one = number(row[c]) === 1 && number(row[c + 1]) === 2;
          if (!w && !one) continue;
          let n = 1;
          while (w ? wellOf(row[c + n]) : number(row[c + n]) === n + 1) n++;
          sets.push({ c, n, wells: w ? row.slice(c, c + n).map(wellOf) : null, cells: [] });
          c += n - 1;
        }
        let rr = head + 1, y = -1, time = null, temp = null, frame = 0, key = null, any = false;
        const parts = sets.length === 1 && sets[0].wells && !spectrum && waves.length > 1 ? waves.map(() => []) : null; // the wavelengths below each other
        let wave = 0;
        for (; rr < end; rr++) {
          const now = rows[rr] ?? [], lineEmpty = now.length <= 1 && blank(now[0]);
          if (parts && wellOf(now[sets[0].c])) break;
          if (lineEmpty) { if (y >= 0) wave++; y = -1; if (parts) continue; if (str(at(rr + 1, 0)) === '' && any) break; continue; }
          if (!blank(now[0]) || y < 0) { if (y < 0 || !blank(now[0])) { frame++; y = 0; if (!blank(now[0])) key = now[0]; const t = number(now[1]); if (t !== null || !blank(now[0])) temp = t || null; } } else y++;
          time = spectrum ? null : seconds(key);
          for (const s of sets) for (let i = 0; i < s.n; i++) {
            const v = now[s.c + i], w = s.wells ? s.wells[i] : { row: y, col: i };
            if (blank(v)) continue;
            any = true;
            (parts ? parts[wave] ?? [] : s.cells).push({ row: w.row, col: w.col, v, r: rr, c: s.c + i, time, temp, nm: spectrum ? number(key) : null, cycle: /^kinetic/i.test(f[4]) ? frame : null });
          }
        }
        if (parts) sets.splice(0, 1, ...parts.map((cells) => ({ c: sets[0].c, n: sets[0].n, cells })));
        if (parts) for (const s of sets) { const times = [...new Set(s.cells.map((x) => x.cycle))]; for (const x of s.cells) if (x.cycle !== null) x.cycle = times.indexOf(x.cycle) + 1; }
        sets.forEach((s, i) => add(spectrum ? 'spectrum' : 'plate', { r0: head, c0: 0, r1: rr - 1, c1: Math.max(...sets.map((x) => x.c + x.n)) - 1 }, [{ label: label(i), cells: s.cells }], { plate, optics: optic(i), calculated: /^reduced$/i.test(f[6 + shift]) }));
        // the reduced values below: one table, calculated by SoftMax itself
        let h = rr;
        while (h < end && emptyRow(h)) h++;
        if (h < end) {
          const top = rows[h], c = top.findIndex((v) => number(v) === 1 || wellOf(v)), cells = [];
          if (c >= 0) {
            let n = 1;
            const wells = wellOf(top[c]) ? true : null;
            while (wells ? wellOf(top[c + n]) : number(top[c + n]) === n + 1) n++;
            let q = h + 1;
            for (; q < end && rows[q].length > 1; q++) for (let i = 0; i < n; i++) { const w = wells ? wellOf(top[c + i]) : { row: q - h - 1, col: i }; cells.push({ row: w.row, col: w.col, v: at(q, c + i), r: q, c: c + i }); }
            add('plate', { r0: h, c0: c, r1: q - 1, c1: c + n - 1 }, [{ label: 'Reduced', cells }], { plate, calculated: true, optics: { type, nm: null } });
          }
        }
        r = end;
      }
      return { blocks, warnings };
    }
    function group(r, name) { // the names of the samples stand in the group tables
      const head = (rows[r + 1] ?? []).map(str), s = head.indexOf('Sample'), w = head.findIndex((x) => /^wells?$/i.test(x)), cells = [];
      let rr = r + 2, sample = '';
      const plateCol = head.findIndex((x) => /^plate/i.test(x));
      for (; rr < rows.length && !/^~end/i.test(str(at(rr, 0))); rr++) {
        if (s < 0 || w < 0 || !wellOf(at(rr, w))) continue;
        if (!blank(at(rr, s))) sample = str(at(rr, s));
        if (sample) cells.push({ ...wellOf(at(rr, w)), v: sample, r: rr, c: w, plate: plateCol >= 0 ? str(at(rr, plateCol)) : '' });
      }
      if (cells.length) add('wells down', { r0: r + 1, c0: 0, r1: rr - 1, c1: head.length - 1 }, [{ label: name, field: 'sample', cells }], { plate: '' });
      return rr;
    }
  }

  // ---------- which program made it ----------
  function vendorOf(sheets) {
    const top = sheets.map((s) => s.rows.slice(0, 60).map((r) => r.filter((v) => !blank(v)).slice(0, 3).join(' | ')).join('\n')).join('\n');
    if (/^##BLOCKS=/m.test(top)) return 'SoftMax Pro';
    if (/^Reader Type:/m.test(top) || /^Experiment File Path:/m.test(top)) return 'Gen5';
    if (/i-control|SparkControl/i.test(top)) return 'Tecan';
    if (sheets.some((s) => /^magellan/i.test(s.name)) || /\\Magellan/i.test(top)) return 'Magellan';
    if (/^Plate information/m.test(top) && /Barcode|Measured height/.test(sheets[0].rows.slice(0, 6).flat().join())) return 'EnVision';
    if (/kaleido|ensight/i.test(sheets[0].rows.slice(0, 80).flat().join(' ')) || /^Results for\s+\S.*\n+Barcode/mi.test(top)) return 'Kaleido';
    if (/\.skax\b/i.test(top) || (/^Measurement results$/m.test(top) && sheets.some((s) => /^(general|session|layout def|instrument) /i.test(s.name)))) return 'SkanIt';
    if (/^Results of Photometric/m.test(top) || /multiskan sky/i.test(sheets.map((s) => s.rows.slice(0, 8).flat().join(' ')).join(' '))) return 'Multiskan';
    if (/\bBMG\b|^MARS Version|SPECTROstar|CLARIOstar|PHERAstar|^Test ?name:/im.test(top)) return 'BMG';
    if (/^WELL RESULTS/m.test(top) || /^Plate \| Repeat \| Well/m.test(top)) return 'PerkinElmer';
    return '';
  }
  const VENDOR = { Gen5: 'BioTek / Agilent Gen5', Tecan: 'Tecan', Magellan: 'Tecan Magellan', EnVision: 'PerkinElmer EnVision', Kaleido: 'Revvity Kaleido', SkanIt: 'Thermo SkanIt', Multiskan: 'Thermo Multiskan', BMG: 'BMG Labtech', PerkinElmer: 'PerkinElmer', 'SoftMax Pro': 'Molecular Devices SoftMax Pro' };
  function about(file) { // the device and the date, as they are written in the file
    const out = { program: VENDOR[file.vendor] ?? '', device: '', date: '' }, cells = [];
    for (const s of file.sheets) for (const row of s.rows.slice(0, 60)) { const f = row.map(str).filter(Boolean).slice(0, 3); if (f.length) cells.push(f); }
    let day = '', hour = '';
    for (const [a, b = ''] of cells) {
      let m;
      if (!out.device && /^(reader type:?|instrument:?|instrument model)$/i.test(a) && !/^n\/a$/i.test(b)) out.device = b;
      if (!out.device && (m = a.match(/^(?:device|ger.t|apparaat):\s*(.+)$/i))) out.device = `Tecan ${m[1]}`;
      if (!out.device && /^name$/i.test(a) && /varioskan|multiskan|luminoskan|fluoroskan/i.test(b)) out.device = b;
      if (!day && /^(date|datum):?$/i.test(a)) day = b;
      if (!hour && /^(time|zeit|tijd):?$/i.test(a) && /^\d{1,2}[:.]\d{2}/.test(b)) hour = b;
      if (!day && /^(measurement (start )?date|measurement started:?|execution time|assay started:)$/i.test(a)) day = b;
    }
    const text = cells.slice(0, 30).map((f) => f.join(' ')).join('\n');
    out.device ||= text.match(/\b(CLARIOstar|PHERAstar|SPECTROstar|FLUOstar|POLARstar|LUMIstar)\b/i)?.[0] ?? '';
    out.device ||= out.program;
    if (!day) { const m = text.match(/Date:\s*([\d/.-]{6,10})/); if (m) { day = m[1]; hour = text.match(/Time:\s*([\d:]{4,8}(?: [AP]M)?)/)?.[1] ?? ''; } }
    if (!day && file.vendor === 'SkanIt') day = str(file.sheets[0].rows[2]?.[0]);
    hour = hour.replace(/^(\d+)(?=:)/, (h) => p2(h % 24)); // Excel can keep a time of day as more than one day
    out.date = [day.replace(/ 00:00:00$/, ''), hour].filter(Boolean).join(' ');
    return out;
  }

  // ---------- one file ----------
  function parse(sheets, name = '') {
    const file = { name, sheets, vendor: vendorOf(sheets), blocks: [], warnings: [] };
    for (const s of sheets) { const { blocks, warnings } = scan(s, file); file.blocks.push(...blocks); file.warnings.push(...warnings); }
    file.about = about(file);
    const values = file.blocks.filter((b) => b.values);
    merge(values);
    // The same numbers twice, such as BMG's sheets 'Microplate' and 'Table': keep the one that knows most.
    const print = new Map();
    for (const b of values.filter((x) => x.values.length)) {
      const id = b.values.map((v) => `${v.row},${v.col},${v.value ?? v.flag}`).sort().join(';'), other = print.get(id), rich = (x) => x.values.filter((v) => v.time !== null).length * 4 + (x.nm || x.ex ? 2 : 0) + (x.calculated ? 0 : 1);
      const light = (x) => [x.nm, x.ex, x.em].map((n) => n ?? '').join('/');
      // Two wavelengths, or two results such as R-squared, can happen to give the same numbers.
      const same = other && (light(b) === light(other) || light(b) === '//' || light(other) === '//') && (b.label === other.label || !b.label || !other.label || b.kind !== other.kind || b.calculated !== other.calculated);
      if (!other) print.set(id, b);
      else if (same && (other.plate === b.plate || !b.plate || !other.plate)) { const [keep, drop] = rich(b) > rich(other) ? [b, other] : [other, b]; drop.copyOf = keep; print.set(id, keep); }
    }
    file.values = values.filter((b) => b.values.length);
    for (const b of file.values) b.include = !b.copyOf;
    file.layouts = file.blocks.filter((b) => b.layout);
    const odd = file.values.flatMap((b) => b.values).map((v) => file.sheets.length && v), comma = [];
    for (const b of file.values) for (const v of b.values) { const raw = file.sheets[b.sheetIndex].rows[v.r][v.c]; if (typeof raw === 'string' && raw.includes(',')) comma.push(raw); if (comma.length > 400) break; }
    if (odd.length && comma.length > 3 && comma.every((s) => /^-?[1-9]\d{0,2},\d{3}$/.test(s))) file.warnings.push({ code: 'thousands', text: comma[0], where: '' });
    for (const b of file.values) {
      const rows = sheets[b.sheetIndex].rows, raw = b.values.map((v) => rows[v.r][v.c]), text = raw.filter((x) => typeof x === 'string' && /^-?0\.\d{3}$/.test(x.trim()));
      // Excel with a Dutch or German setting reads '1.060' as 1060, while '0.809' stays text.
      const big = raw.filter((x) => typeof x === 'number' && Number.isInteger(x) && Math.abs(x) >= 1000).length;
      if (text.length > 2 && big && raw.every((x) => blank(x) || typeof x === 'string' && (/^-?0\.\d{3}$/.test(x.trim()) || number(x) === null) || typeof x === 'number' && Number.isInteger(x) && (x === 0 || Math.abs(x) >= 1000))) { b.thousand = big; b.repair = false; file.warnings.push({ code: 'thousandfold', where: b.sheet, text: b.label, count: big }); }
      const times = b.values.map((v) => v.time).filter((t) => t !== null);
      if (times.length && times.reduce((a, t) => Math.min(a, t), Infinity) >= 86400) file.warnings.push({ code: 'lateStart', where: b.sheet, text: b.label });
    }
    return file;
  }
  const readingOf = (b, v) => (b.repair && Number.isInteger(v.value) && Math.abs(v.value) >= 1000 ? Math.round(v.value) / 1000 : v.value);
  // A plate that was read several times comes as one grid per moment: put those together as one measurement.
  function merge(values) {
    const first = new Map();
    for (const b of values) {
      const cycled = b.kind === 'plate' && b.values.length && b.values.every((v) => v.cycle !== null);
      if (!cycled) continue;
      const id = [b.sheet, b.plate, b.label, b.kind].join('|'), one = first.get(id);
      if (!one) { first.set(id, b); b.parts = [b.rect]; continue; }
      const cycles = new Set(one.values.map((v) => v.cycle));
      if (cycles.has(b.values[0].cycle)) { first.set(id, b); b.parts = [b.rect]; continue; }
      one.values = one.values.concat(b.values);
      one.parts.push(b.rect);
      b.values = [];
    }
  }

  // ---------- the tidy table ----------
  const FIELDS = ['sample', 'group', 'conc', 'dilution'];
  function layoutMap(layouts) { // plate name -> well -> { sample, conc, ... }; '' holds for every plate
    const map = new Map();
    for (const l of layouts) for (const x of l.cells) {
      const plate = x.plate || l.plate || '', id = x.row * 48 + x.col;
      if (!map.has(plate)) map.set(plate, new Map());
      const wells = map.get(plate);
      if (!wells.has(id)) wells.set(id, {});
      wells.get(id)[l.layout] ??= x.text;
    }
    return map;
  }
  // files: the results of parse(); own: layouts the person added, which win over the file's.
  // words: translations of 'raw', 'absorbance' and so on.
  function tidy(files, own = [], words = {}) {
    const mine = layoutMap(own), out = [], say = (w) => words[w] ?? w;
    for (const f of files) {
      const map = layoutMap(f.layouts), only = map.size === 1 ? [...map.values()][0] : null;
      for (const b of f.values) {
        if (!b.include) continue;
        for (const v of b.values) {
          const id = v.row * 48 + v.col, plate = v.plate || b.plate;
          const info = { ...((map.get(plate) ?? only ?? map.get(''))?.get(id) ?? map.get('')?.get(id)), ...(v.name ? { sample: v.name } : {}), ...mine.get('')?.get(id), ...(plate ? mine.get(plate)?.get(id) : null) };
          out.push({ file: f.name, device: f.about.device, date: f.about.date, plate, well: wellName(v.row, v.col), row: letters(v.row), column: v.col + 1,
            sample: info.sample ?? '', group: info.group ?? '', conc: info.conc ?? '', dilution: info.dilution ?? '',
            measurement: b.label || (b.type ? say(b.type) : say('unnamed')), kind: say(b.calculated ? 'calculated' : 'raw'), type: b.type ? say(b.type) : '', nm: v.nm ?? b.nm, ex: b.ex, em: b.em,
            cycle: v.cycle, time: v.time, temp: v.temp, value: readingOf(b, v), remark: readingOf(b, v) === v.value ? v.flag : `${say('was')} ${v.value}`, src: { f, b, v } });
        }
      }
    }
    return out;
  }
  const COLUMNS = ['plate', 'well', ...FIELDS, 'measurement', 'value', 'remark', 'cycle', 'time', 'temp', 'nm', 'ex', 'em', 'kind', 'type', 'row', 'column', 'file', 'device', 'date'];
  // Leaves out columns that are empty everywhere, and the file name when there is one file.
  function columnsOf(rows) {
    const full = COLUMNS.filter((c) => ['well', 'value', 'measurement'].includes(c) || rows.some((r) => r[c] !== '' && r[c] !== null && r[c] !== undefined));
    return new Set(rows.map((r) => r.file)).size > 1 ? full : full.filter((c) => c !== 'file');
  }
  const cellNumber = (s) => { const n = typeof s === 'string' && /^\s*-?[\d.,]+(e[+-]?\d+)?\s*$/i.test(s) ? Kit.number(s) : null; return n ?? s; };
  // shape: 'long' (one value per row), 'measurements' or 'wells' (those next to each other). heads: names per column.
  function table(rows, shape, heads) {
    const cols = columnsOf(rows);
    if (shape === 'long') return Object.assign([cols.map((c) => heads[c]), ...rows.map((r) => cols.map((c) => (c === 'conc' || c === 'dilution' ? cellNumber(r[c]) : r[c] ?? '')))], { clash: 0, from: (i) => rows[i - 1] ?? null });
    const across = shape === 'wells' ? (r) => r.well : (r) => name(r);
    const twice = new Map(); // two measurements with the same name but another wavelength keep apart
    const name = (r) => { const many = twice.get(r.measurement); return many && many.size > 1 && r.ex ? `${r.measurement} (${r.ex}/${r.em})` : many && many.size > 1 && r.src.b.nm ? `${r.measurement} (${r.src.b.nm})` : r.measurement; };
    for (const r of rows) { if (!twice.has(r.measurement)) twice.set(r.measurement, new Set()); twice.get(r.measurement).add(`${r.ex}/${r.em}/${r.src.b.nm}`); }
    // Every measurement of one cycle has its own time; the cycle keeps them in one row and the first time is shown.
    const spectral = rows.some((r) => r.src.b.kind === 'spectrum');
    const ids = (shape === 'wells' ? ['plate', 'measurement', 'nm', 'ex', 'em', 'cycle', 'time', 'temp', 'file', 'date'] : ['plate', 'well', ...FIELDS, ...(spectral ? ['nm'] : []), 'cycle', 'time', 'temp', 'file', 'date']).filter((c) => cols.includes(c));
    const keys = ids.filter((c) => !(['time', 'temp'].includes(c) && rows.every((r) => r.cycle !== null || r.time === null)));
    const lines = new Map(), names = new Map();
    let clash = 0;
    for (const r of rows) {
      const col = across(r), id = JSON.stringify([...keys.map((k) => (k === 'nm' && !r.src.b.values[0].nm && shape !== 'wells' ? null : r[k])), r.src.f.name]);
      if (!names.has(col)) names.set(col, r);
      let l = lines.get(id), n = 1;
      while (l?.cells.has(col)) { n++; l = lines.get(`${id}#${n}`); }
      if (n > 1) clash++;
      if (!l) lines.set(n > 1 ? `${id}#${n}` : id, (l = { first: r, cells: new Map() }));
      l.cells.set(col, r);
    }
    let list = [...names.keys()];
    if (shape === 'wells') list.sort((a, b) => { const [x, y] = [names.get(a), names.get(b)]; return x.row.length - y.row.length || (x.row < y.row ? -1 : x.row > y.row ? 1 : x.column - y.column); });
    const result = [[...ids.map((c) => heads[c]), ...list], ...[...lines.values()].map((l) => [...ids.map((c) => (c === 'conc' || c === 'dilution' ? cellNumber(l.first[c]) : l.first[c] ?? '')), ...list.map((c) => { const r = l.cells.get(c); return r ? r.value ?? r.remark : ''; })])];
    const made = [...lines.values()];
    result.clash = clash;
    result.from = (i, c) => (made[i - 1] ? made[i - 1].cells.get(list[c - ids.length]) ?? made[i - 1].first : null); // the reading behind a cell
    return result;
  }
  // Pasted text with names: a grid with letters and numbers, a list of well and name, or a bare 8 x 12 table.
  function layoutFrom(text) {
    const sheet = Read.text(text)[0], rows = sheet.rows.filter((r) => r.some((v) => !blank(v))), cells = [];
    const put = (row, col, v, r) => { if (!blank(v) && row >= 0 && row < 32 && col < 48) cells.push({ row, col, text: str(v), r, c: 0, plate: '' }); };
    const letterRows = rows.filter((r) => rowIndex(r[0]) >= 0 && !wellOf(r[0])), wells = rows.map((r) => wellOf(r[0])).filter(Boolean), full = (r) => r.filter((v) => !blank(v)).map(str);
    // Sample names such as S1 look like wells. In a list every well occurs once, in rows A to P, and the columns after it hold no wells or repeats.
    const names = !/well/i.test(str(rows[0]?.[0])) && (new Set(wells.map((w) => w.row * 48 + w.col)).size < wells.length || wells.some((w) => w.row > 15 && rows.length <= 384)
      || rows.some((r) => wellOf(r[0]) && (full(r).length > 4 || full(r).slice(1).includes(str(r[0])) || r.slice(2).some((v) => wellOf(v)))));
    if (!names && wells.length >= rows.length / 2) rows.forEach((r, i) => { const w = wellOf(r[0]); if (w) put(w.row, w.col, r[1], i); });
    else if (letterRows.length >= 1 && rows.every((r, i) => letterRows.includes(r) || (i === 0 && (blank(r[0]) || number(r[1]) === 1)))) letterRows.forEach((r, i) => r.slice(1).forEach((v, c) => put(rowIndex(r[0]), c, v, i)));
    else { const body = number(rows[0]?.[0]) === 1 && number(rows[0]?.[1]) === 2 && rows.length > 1 ? rows.slice(1) : rows; body.forEach((r, y) => r.forEach((v, c) => put(y, c, v, y))); }
    return cells.length ? { layout: 'sample', plate: '', cells } : null;
  }
  return { readingOf, parse, tidy, table, columnsOf, layoutFrom, wellOf, wellName, seconds, COLUMNS };
})();
globalThis.Plate = Plate;

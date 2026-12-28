'use strict';
// Turns the bytes of an export into sheets of cells: { name, rows: [[string or number, ...]] }.
// Row and column numbers stay as they are in the file, so that every value can be traced back.
const Read = (() => {
  const fail = (code) => { throw Object.assign(new Error(code), { code }); };

  // ---------- text: csv, tab separated, UTF-16 ----------
  function decode(b) {
    if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b);
    if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b);
    if (b.length > 3 && b[1] === 0 && b[3] === 0) return new TextDecoder('utf-16le').decode(b);
    try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return new TextDecoder('windows-1252').decode(b); }
  }
  // A quoted cell never runs on to the next line: one loose quote in a note would swallow the measurements after it.
  function splitLine(line, sep) {
    if (!line.includes('"')) return line.split(sep).map((c) => c.trim());
    const cells = [];
    let i = 0;
    while (i <= line.length) {
      let m = line.slice(i).match(/^\s*=?"((?:[^"]|"")*)"\s*/);
      if (m && (i + m[0].length === line.length || line[i + m[0].length] === sep)) {
        cells.push(m[1].replaceAll('""', '"').replace(/^="(.*)"$/, '$1').trim());
        i += m[0].length + 1;
      } else {
        let end = line.indexOf(sep, i);
        if (end < 0) end = line.length;
        cells.push(line.slice(i, end).trim());
        i = end + 1;
      }
    }
    return cells;
  }
  function text(s) {
    const lines = s.replace(/^\uFEFF/, '').split(/\r\n|\n|\r/);
    const wide = (sep) => lines.reduce((n, l) => n + (l.split(sep).length > 2), 0);
    const [t, sc, c] = ['\t', ';', ','].map(wide);
    // A tab or a semicolon in several lines is a separator; a comma can also be a decimal sign.
    const tabs = lines.reduce((n, l) => n + l.includes('\t'), 0);
    const sep = t > 1 && t >= sc ? '\t' : sc > 1 ? ';' : c > 0 && c >= tabs ? ',' : tabs ? '\t' : ';';
    return lines.map((l) => splitLine(l, sep));
  }

  // ---------- Excel .xlsx: a zip file with XML ----------
  async function inflate(bytes) {
    const out = new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')));
    try { return new Uint8Array(await out.arrayBuffer()); } catch { return fail('broken'); }
  }
  function zipList(b) {
    const d = new DataView(b.buffer, b.byteOffset, b.byteLength);
    let end = b.length - 22;
    while (end >= 0 && d.getUint32(end, true) !== 0x06054b50) end--;
    if (end < 0) fail('broken');
    const files = new Map();
    let at = d.getUint32(end + 16, true);
    for (let i = d.getUint16(end + 10, true); i > 0 && at + 46 <= b.length; i--) {
      const n = d.getUint16(at + 28, true), how = d.getUint16(at + 10, true), size = d.getUint32(at + 20, true), from = d.getUint32(at + 42, true);
      files.set(new TextDecoder().decode(b.subarray(at + 46, at + 46 + n)), async () => {
        const body = from + 30 + d.getUint16(from + 26, true) + d.getUint16(from + 28, true), raw = b.subarray(body, body + size);
        return new TextDecoder().decode(how === 0 ? raw : how === 8 ? await inflate(raw) : fail('broken'));
      });
      at += 46 + n + d.getUint16(at + 30, true) + d.getUint16(at + 32, true);
    }
    return files;
  }
  const unxml = (s) => s.replace(/&(lt|gt|quot|apos|amp|#\d+|#x[\da-f]+);/gi, (_, e) => ({ lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' })[e.toLowerCase()]
    ?? String.fromCodePoint(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1)))).replace(/_x000D_/g, '');
  const attr = (tag, name) => { const m = tag.match(new RegExp(`(?:^|\\s)(?:\\w+:)?${name}="([^"]*)"`)); return m ? unxml(m[1]) : null; };
  const strings = (xml) => [...xml.replace(/<(?:\w+:)?rPh[\s\S]*?<\/(?:\w+:)?rPh>/g, '').matchAll(/<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>/g)].map((m) => unxml(m[1])).join('');
  const p2 = (n) => String(n).padStart(2, '0');
  // Excel stores a time as a part of a day. Under 60 days it is a duration, above that a date.
  function dateText(serial) {
    const ms = Math.round(serial * 864e5);
    if (serial < 60) {
      const s = ms / 1000, h = Math.floor(s / 3600), rest = Math.round((s - h * 3600) * 1000) / 1000;
      const sec = Math.round((rest % 60) * 1000) / 1000;
      return `${h}:${p2(Math.floor(rest / 60))}:${sec < 10 ? '0' : ''}${sec}`;
    }
    const iso = new Date(Date.UTC(1899, 11, 30) + ms).toISOString();
    return ms % 864e5 ? `${iso.slice(0, 10)} ${iso.slice(11, 19)}` : iso.slice(0, 10);
  }
  const column = (ref) => { let n = 0; for (const ch of ref) { const c = ch.charCodeAt(0) - 64; if (c < 1 || c > 26) break; n = n * 26 + c; } return n - 1; };
  async function xlsx(b) {
    const zip = zipList(b), get = async (n) => (zip.has(n) ? zip.get(n)() : '');
    const book = await get('xl/workbook.xml');
    if (!book) fail('notExcel');
    const rels = new Map([...(await get('xl/_rels/workbook.xml.rels')).matchAll(/<(?:\w+:)?Relationship\s[^>]*>/g)].map(([r]) => [attr(r, 'Id'), attr(r, 'Target')]));
    const shared = [...(await get('xl/sharedStrings.xml')).matchAll(/<(?:\w+:)?si(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?si>|<(?:\w+:)?si\s*\/>/g)].map((m) => strings(m[1] ?? ''));
    const styles = await get('xl/styles.xml'), formats = new Map([...styles.matchAll(/<(?:\w+:)?numFmt\s[^>]*>/g)].map(([f]) => [attr(f, 'numFmtId'), attr(f, 'formatCode') ?? '']));
    const xfs = styles.match(/<(?:\w+:)?cellXfs[\s\S]*?<\/(?:\w+:)?cellXfs>/)?.[0] ?? '';
    const isDate = [...xfs.matchAll(/<(?:\w+:)?xf\s[^>]*>/g)].map(([x]) => {
      const id = attr(x, 'numFmtId') ?? '0', n = Number(id);
      if (formats.has(id)) return /[ymdhs]/i.test(formats.get(id).replace(/"[^"]*"|\\.|\[(?!h+\]|m+\]|s+\])[^\]]*\]|General/gi, ''));
      return (n >= 14 && n <= 22) || (n >= 45 && n <= 47);
    });
    const sheets = [];
    for (const [s] of book.matchAll(/<(?:\w+:)?sheet\s[^>]*>/g)) {
      const target = rels.get(attr(s, 'id'));
      if (!target) continue;
      const xml = await get(target.startsWith('/') ? target.slice(1) : `xl/${target}`), rows = [];
      let r = -1;
      for (const [, open, body] of xml.matchAll(/<(?:\w+:)?row((?:\s[^>]*?)?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?row>)/g)) {
        r = Number(attr(open, 'r') ?? r + 2) - 1;
        if (r > 200000) break;
        const row = [];
        let c = -1;
        for (const [, tag, inner = ''] of (body ?? '').matchAll(/<(?:\w+:)?c((?:\s[^>]*?)?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
          const ref = attr(tag, 'r');
          c = ref ? column(ref) : c + 1;
          const type = attr(tag, 't'), v = inner.match(/<(?:\w+:)?v(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?v>/)?.[1];
          let value = '';
          if (type === 's') value = (shared[Number(v)] ?? '').trim();
          else if (type === 'inlineStr') value = strings(inner).trim();
          else if (v === undefined) continue;
          else if (type === 'str' || type === 'e' || type === 'b' || type === 'd') value = unxml(v).trim();
          else { value = Number(v); if (isDate[Number(attr(tag, 's') ?? 0)]) value = dateText(value); }
          if (value !== '') row[c] = value;
        }
        rows[r] = Array.from(row, (x) => x ?? '');
      }
      sheets.push({ name: attr(s, 'name') ?? '', rows: Array.from(rows, (x) => x ?? []) });
    }
    return sheets;
  }

  return {
    text: (s) => [{ name: '', rows: text(s) }],
    async sheets(bytes) {
      const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
      if (!b.length) fail('emptyFile');
      if (b[0] === 0x50 && b[1] === 0x4b) return xlsx(b);
      if (b[0] === 0xd0 && b[1] === 0xcf) fail('oldExcel'); // .xls, but also Gen5 .xpt and other project files
      const s = decode(b);
      if (/^\s*(<\?xml|<html|<!doctype)/i.test(s)) fail('xml');
      if ((s.slice(0, 4000).match(/[\0-\x08\x0e-\x1f]/g) ?? []).length > 5) fail('binary');
      return [{ name: '', rows: text(s) }];
    },
  };
})();
globalThis.Read = Read;

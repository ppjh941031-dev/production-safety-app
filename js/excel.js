// 엑셀(.xlsx)·CSV 읽기/쓰기 — 외부 라이브러리 없이 브라우저 기능만 사용
// .xlsx는 ZIP 안의 XML 묶음이다. 읽기는 DecompressionStream('deflate-raw'),
// 쓰기는 압축하지 않는(stored) ZIP으로 만든다.

'use strict';

const ExcelIO = (() => {
  // ── 공통 ────────────────────────────────────────────
  const utf8 = new TextDecoder('utf-8');
  const enc = new TextEncoder();

  function colIndex(ref) {
    // "AB12" → 27 (0부터)
    let n = 0;
    for (const ch of ref.replace(/\d+$/, '')) n = n * 26 + (ch.charCodeAt(0) - 64);
    return n - 1;
  }

  // ── ZIP 읽기 ────────────────────────────────────────
  async function inflateRaw(bytes) {
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('이 브라우저는 엑셀 파일 읽기를 지원하지 않습니다. 최신 Chrome 또는 Edge를 사용하세요.');
    }
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  async function readZip(buffer) {
    const view = new DataView(buffer);
    const bytes = new Uint8Array(buffer);
    // 끝에서부터 End of Central Directory(0x06054b50) 찾기
    let eocd = -1;
    for (let i = buffer.byteLength - 22; i >= Math.max(0, buffer.byteLength - 65557); i--) {
      if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('엑셀(.xlsx) 파일 형식이 아닙니다.');
    const count = view.getUint16(eocd + 10, true);
    let p = view.getUint32(eocd + 16, true);
    const files = {};
    for (let n = 0; n < count; n++) {
      if (view.getUint32(p, true) !== 0x02014b50) throw new Error('엑셀 파일이 손상되었습니다.');
      const method = view.getUint16(p + 10, true);
      const compSize = view.getUint32(p + 20, true);
      const nameLen = view.getUint16(p + 28, true);
      const extraLen = view.getUint16(p + 30, true);
      const commentLen = view.getUint16(p + 32, true);
      const localOffset = view.getUint32(p + 42, true);
      const name = utf8.decode(bytes.subarray(p + 46, p + 46 + nameLen));
      files[name] = { method, compSize, localOffset };
      p += 46 + nameLen + extraLen + commentLen;
    }
    return {
      has: (name) => name in files,
      async text(name) {
        const f = files[name];
        if (!f) return null;
        const lh = f.localOffset;
        const start = lh + 30 + view.getUint16(lh + 26, true) + view.getUint16(lh + 28, true);
        const data = bytes.subarray(start, start + f.compSize);
        if (f.method === 0) return utf8.decode(data);
        if (f.method === 8) return utf8.decode(await inflateRaw(data));
        throw new Error('지원하지 않는 압축 방식입니다.');
      },
    };
  }

  // ── XLSX 읽기 ───────────────────────────────────────
  const xml = (s) => new DOMParser().parseFromString(s, 'application/xml');
  const tags = (node, name) => Array.from(node.getElementsByTagNameNS('*', name));

  function textOfStringItem(si) {
    // 일본어·한자 읽기(rPh) 안의 글자는 제외
    return tags(si, 't').filter((t) => !t.closest('rPh')).map((t) => t.textContent).join('');
  }

  function resolvePath(target) {
    if (target.startsWith('/')) return target.slice(1);
    return 'xl/' + target.replace(/^\.\//, '');
  }

  async function readXlsx(buffer) {
    const zip = await readZip(buffer);
    const wbText = await zip.text('xl/workbook.xml');
    if (!wbText) throw new Error('엑셀 통합문서를 찾을 수 없습니다.');
    const wb = xml(wbText);
    const firstSheet = tags(wb, 'sheet')[0];
    if (!firstSheet) throw new Error('시트가 없습니다.');
    const sheetName = firstSheet.getAttribute('name');
    const rid = firstSheet.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id')
      || firstSheet.getAttribute('r:id');

    let sheetPath = 'xl/worksheets/sheet1.xml';
    const relsText = await zip.text('xl/_rels/workbook.xml.rels');
    if (relsText && rid) {
      const rel = tags(xml(relsText), 'Relationship').find((r) => r.getAttribute('Id') === rid);
      if (rel) sheetPath = resolvePath(rel.getAttribute('Target'));
    }

    const shared = [];
    const ssText = await zip.text('xl/sharedStrings.xml');
    if (ssText) tags(xml(ssText), 'si').forEach((si) => shared.push(textOfStringItem(si)));

    const sheetText = await zip.text(sheetPath);
    if (!sheetText) throw new Error('시트 내용을 읽을 수 없습니다.');
    const rows = [];
    tags(xml(sheetText), 'row').forEach((rowEl) => {
      const rowNum = Number(rowEl.getAttribute('r')) || rows.length + 1;
      const cells = [];
      tags(rowEl, 'c').forEach((c, i) => {
        const ref = c.getAttribute('r');
        const col = ref ? colIndex(ref) : i;
        const type = c.getAttribute('t');
        const v = tags(c, 'v')[0];
        let value = '';
        if (type === 's') value = shared[Number(v && v.textContent)] ?? '';
        else if (type === 'inlineStr') value = tags(c, 'is').map(textOfStringItem).join('');
        else if (type === 'b') value = v && v.textContent === '1' ? 'TRUE' : 'FALSE';
        else if (v) value = type === 'str' || type === 'e' ? v.textContent : Number(v.textContent);
        cells[col] = value;
      });
      rows.push({ rowNum, cells: Array.from(cells, (x) => (x === undefined ? '' : x)) });
    });
    return { sheetName, rows };
  }

  // ── CSV 읽기 ────────────────────────────────────────
  function decodeCsv(buffer) {
    const bytes = new Uint8Array(buffer);
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^﻿/, '');
    } catch {
      // 한국어 엑셀에서 저장한 CSV는 보통 CP949(EUC-KR)
      return new TextDecoder('euc-kr').decode(bytes);
    }
  }

  function parseCsv(text) {
    const rows = [];
    let row = [];
    let field = '';
    let quoted = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (quoted) {
        if (ch === '"' && text[i + 1] === '"') { field += '"'; i++; }
        else if (ch === '"') quoted = false;
        else field += ch;
      } else if (ch === '"') quoted = true;
      else if (ch === ',') { row.push(field); field = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(field); rows.push(row); row = []; field = '';
      } else field += ch;
    }
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    return rows.map((cells, i) => ({ rowNum: i + 1, cells }));
  }

  async function readFile(file) {
    const name = file.name.toLowerCase();
    const buffer = await file.arrayBuffer();
    if (name.endsWith('.csv')) return { sheetName: file.name, rows: parseCsv(decodeCsv(buffer)) };
    if (name.endsWith('.xlsx')) return readXlsx(buffer);
    if (name.endsWith('.xls')) {
      throw new Error('예전 엑셀 형식(.xls)은 읽을 수 없습니다. 엑셀에서 "다른 이름으로 저장 → Excel 통합 문서(.xlsx)"로 저장한 뒤 다시 첨부하세요.');
    }
    throw new Error('엑셀(.xlsx) 또는 CSV(.csv) 파일만 첨부할 수 있습니다.');
  }

  // 엑셀 날짜 일련번호 → YYYY-MM-DD (1900 날짜 체계)
  function serialToDate(serial) {
    const ms = Math.round((serial - 25569) * 86400000);
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
  }

  // ── XLSX 쓰기 ───────────────────────────────────────
  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();

  function crc32(data) {
    let c = 0xffffffff;
    for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  function makeZip(entries) {
    // entries: [{ name, text }] — 압축 없이 저장
    const parts = [];
    const central = [];
    let offset = 0;
    for (const e of entries) {
      const nameBytes = enc.encode(e.name);
      const data = enc.encode(e.text);
      const crc = crc32(data);
      const local = new DataView(new ArrayBuffer(30));
      local.setUint32(0, 0x04034b50, true);
      local.setUint16(4, 20, true);
      local.setUint16(6, 0x0800, true); // 파일 이름 UTF-8
      local.setUint16(8, 0, true);
      local.setUint32(14, crc, true);
      local.setUint32(18, data.length, true);
      local.setUint32(22, data.length, true);
      local.setUint16(26, nameBytes.length, true);
      parts.push(new Uint8Array(local.buffer), nameBytes, data);

      const cd = new DataView(new ArrayBuffer(46));
      cd.setUint32(0, 0x02014b50, true);
      cd.setUint16(4, 20, true);
      cd.setUint16(6, 20, true);
      cd.setUint16(8, 0x0800, true);
      cd.setUint32(16, crc, true);
      cd.setUint32(20, data.length, true);
      cd.setUint32(24, data.length, true);
      cd.setUint16(28, nameBytes.length, true);
      cd.setUint32(42, offset, true);
      central.push(new Uint8Array(cd.buffer), nameBytes);
      offset += 30 + nameBytes.length + data.length;
    }
    const cdSize = central.reduce((s, b) => s + b.length, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, entries.length, true);
    end.setUint16(10, entries.length, true);
    end.setUint32(12, cdSize, true);
    end.setUint32(16, offset, true);
    return new Blob([...parts, ...central, new Uint8Array(end.buffer)],
      { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }

  const esc = (s) => String(s)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  function colName(i) {
    let s = '';
    for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
    return s;
  }

  // headers: [{ label, width }], rows: [[문자열…]]
  function writeXlsx(sheetName, headers, rows) {
    const cell = (ri, ci, v, style) => `<c r="${colName(ci)}${ri}" t="inlineStr"${style ? ` s="${style}"` : ''}><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
    const sheetRows = [
      `<row r="1">${headers.map((h, ci) => cell(1, ci, h.label, 1)).join('')}</row>`,
      ...rows.map((r, i) => `<row r="${i + 2}">${r.map((v, ci) => cell(i + 2, ci, v ?? '', 2)).join('')}</row>`),
    ];
    const cols = headers.map((h, i) => `<col min="${i + 1}" max="${i + 1}" width="${h.width || 14}" customWidth="1"/>`).join('');
    const lastRef = `${colName(headers.length - 1)}${rows.length + 1}`;

    const files = [
      { name: '[Content_Types].xml', text: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>' },
      { name: '_rels/.rels', text: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
      { name: 'xl/workbook.xml', text: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${esc(sheetName)}" sheetId="1" r:id="rId1"/></sheets><definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">'${esc(sheetName)}'!$A$1:$${lastRef.replace(/(\d+)$/, '$$$1')}</definedName></definedNames></workbook>` },
      { name: 'xl/_rels/workbook.xml.rels', text: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>' },
      { name: 'xl/styles.xml', text: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="맑은 고딕"/></font><font><b/><sz val="11"/><name val="맑은 고딕"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE5E7EB"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFBFBFBF"/></left><right style="thin"><color rgb="FFBFBFBF"/></right><top style="thin"><color rgb="FFBFBFBF"/></top><bottom style="thin"><color rgb="FFBFBFBF"/></bottom><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>' },
      { name: 'xl/worksheets/sheet1.xml', text: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${cols}</cols><sheetData>${sheetRows.join('')}</sheetData><autoFilter ref="A1:${lastRef}"/></worksheet>` },
    ];
    return makeZip(files);
  }

  return { readFile, writeXlsx, serialToDate, parseCsv };
})();

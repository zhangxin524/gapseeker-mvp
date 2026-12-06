'use strict';

/**
 * 引文文件解析（06-开发计划 §3）：
 * - 支持 BibTeX / RIS / EndNote / CSV
 * - 自动探测 UTF-8 / UTF-8 BOM / GBK 编码
 * - 坏行跳过并报告（E5）
 * 同时提供标题归一化与相似度，用于导入去重提示（PRD §5#17）。
 */

function decodeBuffer(buf) {
  const bytes = Buffer.isBuffer(buf) ? buf : Buffer.from(buf || '');
  if (bytes.length >= 3 && bytes[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF) {
    return { text: new TextDecoder('utf-8').decode(bytes.subarray(3)), encoding: 'utf-8', bom: true };
  }
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return { text, encoding: 'utf-8', bom: false };
  } catch (_) { /* 不是合法 UTF-8，尝试 GBK */ }
  let gbkText = '';
  try {
    gbkText = new TextDecoder('gbk').decode(bytes);
  } catch (_) {
    gbkText = new TextDecoder('utf-8').decode(bytes);
  }
  const looseUtf8 = new TextDecoder('utf-8').decode(bytes);
  const badUtf8 = (looseUtf8.match(/�/g) || []).length;
  const badGbk = (gbkText.match(/�/g) || []).length;
  if (badGbk <= badUtf8) return { text: gbkText, encoding: 'gbk', bom: false };
  return { text: looseUtf8, encoding: 'utf-8', bom: false };
}

function clean(value) {
  if (value == null) return '';
  return String(value)
    .replace(/[{}]/g, '')
    .replace(/\\&/g, '&')
    .replace(/\\%/g, '%')
    .replace(/\\_/g, '_')
    .replace(/~+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripDoi(value) {
  return String(value || '')
    .trim()
    .replace(/^https?:\/\/(dx\.)?doi\.org\//i, '')
    .replace(/^doi:\s*/i, '')
    .trim();
}

function normalizeYear(value) {
  const m = String(value || '').match(/(1[5-9]\d\d|20\d\d|21\d\d)/);
  return m ? m[1] : '';
}

function detectLang(text) {
  const s = String(text || '');
  const cjk = (s.match(/[㐀-鿿]/g) || []).length;
  const letters = (s.match(/[A-Za-z㐀-鿿]/g) || []).length;
  if (cjk >= 2 && (letters === 0 || cjk / Math.max(1, letters) >= 0.15)) return 'zh';
  return 'en';
}

const DEFAULT_BAD_NEXT_STEP = '修正该行字段标签/内容后重新导入，或改用摘要/题录方式导入该文献。';

/** 坏行报告统一为「原因 + 下一步」；snippet 仅作定位线索。 */
function makeBad(line, reason, snippet, nextStep) {
  const base = String(reason || '').replace(/[。.\s]+$/, '');
  const step = String(nextStep || DEFAULT_BAD_NEXT_STEP).replace(/[。.\s]+$/, '');
  return {
    line: line || 1,
    reason: `${base}。下一步：${step}。`,
    snippet: String(snippet || '').slice(0, 120)
  };
}

/* ----------------------------- BibTeX ----------------------------- */

function findMatchingBrace(text, start) {
  let depth = 0;
  for (let i = start; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function parseBibtex(text) {
  const records = [];
  const badLines = [];
  let pos = 0;
  let guard = 0;
  while (pos < text.length && guard < 5000) {
    guard += 1;
    const at = text.indexOf('@', pos);
    if (at < 0) break;
    const line = text.slice(0, at).split(/\r?\n/).length;
    const typeMatch = text.slice(at + 1).match(/^\s*([A-Za-z]+)\s*\{/);
    if (!typeMatch) {
      pos = at + 1;
      continue;
    }
    const type = typeMatch[1].toLowerCase();
    const braceStart = at + 1 + typeMatch[0].length - 1;
    const braceEnd = findMatchingBrace(text, braceStart);
    if (braceEnd < 0) {
      badLines.push(makeBad(line, 'BibTeX 条目缺少闭合花括号', text.slice(at, at + 120),
        '检查该条目的花括号是否成对，修正后重新导入。'));
      break;
    }
    const body = text.slice(braceStart + 1, braceEnd);
    pos = braceEnd + 1;
    if (type === 'comment' || type === 'string' || type === 'preamble') continue;

    const fields = {};
    let cursor = body.indexOf(',');
    if (cursor < 0) {
      badLines.push(makeBad(line, 'BibTeX 条目缺少字段', body.slice(0, 120),
        '为该条目补充 title 等字段后重新导入，或改用摘要/题录方式导入该文献。'));
      continue;
    }
    while (cursor < body.length) {
      const assign = body.slice(cursor).match(/,\s*([A-Za-z][\w-]*)\s*=\s*/);
      if (!assign) break;
      const name = assign[1].toLowerCase();
      const valueStart = cursor + assign[0].length;
      let value = '';
      let next = valueStart;
      const first = body[valueStart];
      if (first === '{') {
        const end = findMatchingBrace(body, valueStart);
        if (end < 0) break;
        value = body.slice(valueStart + 1, end);
        next = end + 1;
      } else if (first === '"') {
        const end = body.indexOf('"', valueStart + 1);
        if (end < 0) break;
        value = body.slice(valueStart + 1, end);
        next = end + 1;
      } else {
        const end = body.indexOf(',', valueStart);
        value = end < 0 ? body.slice(valueStart) : body.slice(valueStart, end);
        next = end < 0 ? body.length : end;
      }
      fields[name] = clean(value);
      cursor = next;
    }

    const title = fields.title || '';
    if (!title) {
      badLines.push(makeBad(line, 'BibTeX 条目缺少标题（title）字段', body.slice(0, 120),
        '补充 title 字段后重新导入，或改用摘要/题录方式导入该文献。'));
      continue;
    }
    records.push({
      title,
      authors: fields.author || fields.editor || '',
      year: normalizeYear(fields.year || fields.date),
      journal: fields.journal || fields.booktitle || fields.publisher || '',
      doi: stripDoi(fields.doi),
      abstract: fields.abstract || '',
      lang: detectLang(title + ' ' + (fields.abstract || '')),
      sourceType: 'bib'
    });
  }
  if (!records.length && !badLines.length) {
    badLines.push(makeBad(1, '未找到可解析的 BibTeX 条目', text.slice(0, 120),
      '检查文件是否为 BibTeX 格式（@类型{...}），或改用 RIS/CSV 导入。'));
  }
  return { format: 'bibtex', records, badLines };
}

/* ------------------------------- RIS ------------------------------- */

function parseRis(text, endnoteStyle) {
  const records = [];
  const badLines = [];
  const tagRe = endnoteStyle ? /^%(\S)\s?(.*)$/ : /^([A-Z0-9]{2})\s{0,2}-\s?(.*)$/;
  let current = {};
  let currentLine = 1;
  let lastTag = null;
  const lines = text.split(/\r?\n/);
  const flush = (endLine) => {
    if (!Object.keys(current).length) return;
    const title = current.TI || current.T1 || current.T || '';
    if (!title) {
      badLines.push(makeBad(currentLine, (endnoteStyle ? 'EndNote' : 'RIS') + ' 记录缺少标题（TI/%T）', JSON.stringify(current).slice(0, 120),
        '为该记录补充标题字段后重新导入，或改用摘要/题录方式导入该文献。'));
    } else {
      const abstract = current.AB || current.X || '';
      records.push({
        title: clean(title),
        authors: clean([current.AU, current.A1, current.A].filter(Boolean).join('; ')),
        year: normalizeYear(current.PY || current.Y1 || current.Y || current.D),
        journal: clean(current.JO || current.JF || current.T2 || current.J || ''),
        doi: stripDoi(current.DO || current.R || ''),
        abstract: clean(abstract),
        lang: detectLang(title + ' ' + abstract),
        sourceType: 'bib'
      });
    }
    current = {};
    lastTag = null;
  };

  lines.forEach((raw, idx) => {
    const lineNo = idx + 1;
    const line = raw.replace(/\r$/, '');
    if (!line.trim()) {
      if (endnoteStyle) flush(lineNo);
      return;
    }
    const m = line.match(tagRe);
    if (!m) {
      if (lastTag) {
        // 续行：拼接到上一个字段
        current[lastTag] = String(current[lastTag] || '') + ' ' + line.trim();
      } else {
        badLines.push(makeBad(lineNo, '无法识别的行（缺少 ' + (endnoteStyle ? '%T' : 'TI  - ') + ' 等字段标签）', line,
          '修正该行字段标签后重新导入，或改用摘要/题录方式导入该文献。'));
      }
      return;
    }
    const tag = m[1].toUpperCase();
    const value = (m[2] || '').trim();
    if (!Object.keys(current).length) currentLine = lineNo;
    if (tag === 'ER' && !endnoteStyle) {
      flush(lineNo);
      return;
    }
    if (endnoteStyle && tag === '0') {
      current.TYPE = value;
      lastTag = null;
      return;
    }
    current[tag] = current[tag] ? current[tag] + ' ' + value : value;
    lastTag = tag;
  });
  flush(lines.length);

  if (!records.length && !badLines.length) {
    badLines.push(makeBad(1, '未找到可解析的 ' + (endnoteStyle ? 'EndNote' : 'RIS') + ' 记录', text.slice(0, 120),
      '检查文件是否为 RIS/EndNote 格式（TY  - … ER  -），或改用 BibTeX/CSV 导入。'));
  }
  return { format: endnoteStyle ? 'endnote' : 'ris', records, badLines };
}

/* ------------------------------- CSV ------------------------------- */

function detectDelimiter(line) {
  const candidates = [',', ';', '\t'];
  let best = ',';
  let bestCount = -1;
  for (const d of candidates) {
    const count = line.split(d).length - 1;
    if (count > bestCount) {
      best = d;
      bestCount = count;
    }
  }
  return best;
}

function parseCsvLine(line, delimiter) {
  const cells = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        quoted = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === delimiter) {
      cells.push(cell);
      cell = '';
    } else {
      cell += ch;
    }
  }
  cells.push(cell);
  return cells.map((c) => c.trim());
}

function headerMap(cells) {
  const aliases = {
    title: ['title', 't', '题名', '标题', '文献标题', '篇名'],
    authors: ['author', 'authors', 'a', '作者', '作者姓名'],
    year: ['year', 'y', '年份', '年', '出版年'],
    journal: ['journal', 'source', 'j', '期刊', '来源', '刊名'],
    doi: ['doi', 'doi号', 'doi 号'],
    abstract: ['abstract', '摘要', 'summary'],
    lang: ['language', 'lang', '语言']
  };
  const map = {};
  cells.forEach((cell, idx) => {
    const key = String(cell || '').replace(/^﻿/, '').trim().toLowerCase();
    for (const [field, list] of Object.entries(aliases)) {
      if (list.includes(key) && map[field] == null) map[field] = idx;
    }
  });
  return map;
}

function parseCsv(text) {
  const records = [];
  const badLines = [];
  const lines = text.split(/\r?\n/);
  const firstIndex = lines.findIndex((l) => l.trim());
  if (firstIndex < 0) {
    return { format: 'csv', records, badLines: [makeBad(1, 'CSV 文件为空', '',
      '确认文件内容非空后重新导入，或改用 BibTeX/RIS 导入。')] };
  }
  const delimiter = detectDelimiter(lines[firstIndex]);
  const header = parseCsvLine(lines[firstIndex], delimiter);
  const map = headerMap(header);
  if (map.title == null) {
    return {
      format: 'csv',
      records,
      badLines: [makeBad(firstIndex + 1, 'CSV 表头缺少「标题/title」列', lines[firstIndex],
        '补充标题/title 列后重新导入，或改用 BibTeX/RIS 导入。')]
    };
  }
  for (let i = firstIndex + 1; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line.trim()) continue;
    const cells = parseCsvLine(line, delimiter);
    const title = cellAt(cells, map.title);
    if (!title) {
      badLines.push(makeBad(i + 1, '该行缺少标题', line,
        '补全该行标题后重新导入，或改用摘要/题录方式导入该文献。'));
      continue;
    }
    records.push({
      title: clean(title),
      authors: clean(cellAt(cells, map.authors)),
      year: normalizeYear(cellAt(cells, map.year)),
      journal: clean(cellAt(cells, map.journal)),
      doi: stripDoi(cellAt(cells, map.doi)),
      abstract: clean(cellAt(cells, map.abstract)),
      lang: (cellAt(cells, map.lang) || '').toLowerCase().startsWith('zh')
        ? 'zh'
        : detectLang(title + ' ' + cellAt(cells, map.abstract)),
      sourceType: 'bib'
    });
  }
  if (!records.length && !badLines.length) {
    badLines.push(makeBad(firstIndex + 1, 'CSV 中没有有效数据行', lines[firstIndex],
      '检查 CSV 是否只有表头或数据行均缺少标题，修正后重新导入。'));
  }
  return { format: 'csv', records, badLines };
}

function cellAt(cells, idx) {
  return idx == null ? '' : String(cells[idx] || '').trim();
}

/* ----------------------------- 入口 ----------------------------- */

function looksLikeCsv(text) {
  const first = String(text || '').split(/\r?\n/).find((l) => l.trim()) || '';
  if (!/[,\t;]/.test(first)) return false;
  const cells = parseCsvLine(first, detectDelimiter(first));
  return headerMap(cells).title != null;
}

function parseCitationText(text, filename) {
  const source = String(text == null ? '' : text).replace(/^﻿/, '');
  const trimmed = source.trim();
  if (!trimmed) {
    return {
      format: 'unknown',
      records: [],
      badLines: [makeBad(1, '文件为空', '',
        '确认所选文件非空后重新导入，或改用摘要/题录方式导入。')],
      rawText: source
    };
  }
  let result;
  if (/@\w+\s*\{/.test(trimmed)) {
    result = parseBibtex(trimmed);
  } else if (/^TY\s{0,2}-\s/m.test(trimmed)) {
    result = parseRis(trimmed, false);
  } else if (/^%0\s/m.test(trimmed)) {
    result = parseRis(trimmed, true);
  } else if (looksLikeCsv(trimmed)) {
    result = parseCsv(trimmed);
  } else {
    result = {
      format: 'unknown',
      records: [],
      badLines: [makeBad(1, '无法识别的引文格式（支持 BibTeX/RIS/EndNote/CSV）', trimmed.slice(0, 120),
        '检查文件格式是否为 BibTeX/RIS/EndNote/CSV，或改用摘要/题录方式导入。')]
    };
  }
  result.rawText = source;
  result.filename = filename || '';
  return result;
}

function parseCitationBuffer(buf, filename) {
  const decoded = decodeBuffer(buf);
  const result = parseCitationText(decoded.text, filename);
  result.encoding = decoded.encoding;
  result.bom = decoded.bom;
  return result;
}

/* --------------------------- 去重辅助 --------------------------- */

function normalizeTitle(title) {
  return String(title || '')
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]+/gu, '');
}

function bigrams(str) {
  if (str.length <= 1) return str ? [str] : [];
  const out = [];
  for (let i = 0; i < str.length - 1; i += 1) out.push(str.slice(i, i + 2));
  return out;
}

function titleSimilarity(a, b) {
  const x = normalizeTitle(a);
  const y = normalizeTitle(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  if (x.length < 2 || y.length < 2) return 0;
  const A = bigrams(x);
  const B = bigrams(y);
  const counts = new Map();
  A.forEach((g) => counts.set(g, (counts.get(g) || 0) + 1));
  let inter = 0;
  B.forEach((g) => {
    const c = counts.get(g) || 0;
    if (c > 0) {
      inter += 1;
      counts.set(g, c - 1);
    }
  });
  return (2 * inter) / (A.length + B.length);
}

function normalizeDoi(doi) {
  return stripDoi(doi).toLowerCase();
}

function findDuplicate(candidate, existingList) {
  for (const existing of existingList) {
    if (candidate.doi && existing.doi && normalizeDoi(candidate.doi) === normalizeDoi(existing.doi)) {
      return { duplicate: true, reason: 'DOI 相同', match: existing };
    }
    const sim = titleSimilarity(candidate.title, existing.title);
    if (sim >= 0.9) {
      return { duplicate: true, reason: '标题相似度 ' + sim.toFixed(2), match: existing, similarity: sim };
    }
  }
  return { duplicate: false };
}

module.exports = {
  decodeBuffer,
  parseCitationText,
  parseCitationBuffer,
  detectLang,
  titleSimilarity,
  normalizeTitle,
  normalizeDoi,
  findDuplicate,
  clean
};

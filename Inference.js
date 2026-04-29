/**
 * Inference — port of config-editor/src/app/core/csv-infer.service.ts to
 * Apps Script. Reads native cell values from getValues() (already typed
 * by Sheets — Date objects, numbers, booleans), so type detection is
 * trivial; the interesting work is in the geo / time tag heuristics.
 */

const SAMPLE_LIMIT = 200;

const TAG_HEURISTICS = [
  { rx: /^(lat|latitudine)$/i, tags: ['uatu:dimension', 'uatu:dimension:geo', 'gcx:lat'] },
  { rx: /^(lon|lng|longitudine)$/i, tags: ['uatu:dimension', 'uatu:dimension:geo', 'gcx:lon'] },
  { rx: /(citt[aà]|city|comune)/i, tags: ['uatu:dimension', 'uatu:dimension:geo', 'gcx:city'] },
  { rx: /(region|regione)/i, tags: ['uatu:dimension', 'uatu:dimension:geo', 'gcx:region'] },
  { rx: /(country|paese|nazione|stato)/i, tags: ['uatu:dimension', 'uatu:dimension:geo', 'gcx:country'] },
  { rx: /(street|via|indirizzo|address)/i, tags: ['uatu:dimension', 'uatu:dimension:geo', 'gcx:street'] },
  { rx: /(postal|postcode|^zip$|^cap$)/i, tags: ['uatu:dimension', 'uatu:dimension:geo', 'gcx:postcode'] },
  { rx: /(province|provincia|^prov$)/i, tags: ['uatu:dimension', 'uatu:dimension:geo', 'gcx:province'] },
  { rx: /(date|data|timestamp|created|updated|when)/i, tags: ['uatu:dimension', 'uatu:dimension:time'] },
];

function inferFromSheet_(sheet) {
  const range = sheet.getDataRange();
  const values = range.getValues();
  if (values.length < 2) {
    throw new Error('The sheet needs a header row and at least one data row.');
  }

  // Trim trailing all-empty rows.
  let lastRow = values.length;
  while (lastRow > 1 && values[lastRow - 1].every(isEmpty_)) lastRow--;
  const rows = values.slice(1, lastRow);

  const headers = values[0].map((h) => String(h == null ? '' : h).trim());
  const sample = rows.slice(0, SAMPLE_LIMIT);

  const inferred = headers.map((rawHeader, colIdx) => {
    const samples = sample.map((r) => r[colIdx]);
    return inferColumn_(rawHeader, samples, colIdx);
  });

  // De-duplicate column codes (`name`, `name_2`, …).
  const seen = Object.create(null);
  for (const c of inferred) {
    let base = c.code;
    let n = 2;
    while (seen[c.code]) c.code = base + '_' + n++;
    seen[c.code] = true;
  }

  const structure = {
    type: 'structure',
    version: '1',
    name: slugify_(sheet.getName()),
    columns: inferred.map((i) => ({ column: i.code, type: i.type, tags: i.tags })),
  };

  const mapping = {};
  for (const i of inferred) mapping[i.rawHeader] = i.code;

  const labels = {};
  for (const i of inferred) labels[i.code] = i.label;

  const processing = defaultProcessing_();
  const modes = []; // user fills in via the editor

  const dataCsv = serializeCsv_(headers, rows);

  return {
    structure,
    processing,
    modes,
    mapping,
    labels,
    dataCsv,
    rowCount: rows.length,
    inferred,
  };
}

function inferColumn_(rawHeader, samples, colIdx) {
  const header = rawHeader || ('column_' + (colIdx + 1));
  const code = toSnake_(header);
  const label = toLabel_(header);
  const type = inferType_(samples);
  const tags = inferTags_(header, type);
  return { code, rawHeader: header, type, tags, label };
}

function inferType_(samples) {
  let nDate = 0, nNum = 0, nBool = 0, nNonEmpty = 0;
  for (const v of samples) {
    if (isEmpty_(v)) continue;
    nNonEmpty++;
    if (v instanceof Date) nDate++;
    else if (typeof v === 'number') nNum++;
    else if (typeof v === 'boolean') nBool++;
    else if (typeof v === 'string') {
      const t = v.trim();
      // strings that look like ISO dates or numbers — common when sheet
      // formatting hasn't typed them.
      if (/^\d{4}-\d{2}-\d{2}/.test(t)) nDate++;
      else if (/^-?\d+([.,]\d+)?$/.test(t)) nNum++;
      else if (t.toLowerCase() === 'true' || t.toLowerCase() === 'false') nBool++;
    }
  }
  if (nNonEmpty === 0) return 'string';
  if (nDate / nNonEmpty > 0.8) return 'date';
  if (nNum / nNonEmpty > 0.8) return 'number';
  if (nBool / nNonEmpty > 0.95) return 'boolean';
  return 'string';
}

function inferTags_(name, type) {
  for (const h of TAG_HEURISTICS) {
    if (h.rx.test(name)) return h.tags.slice();
  }
  if (type === 'number') return ['uatu:measure'];
  if (type === 'date') return ['uatu:dimension', 'uatu:dimension:time'];
  return ['uatu:dimension'];
}

function isEmpty_(v) {
  return v === null || v === undefined || v === '';
}

function toSnake_(s) {
  // strip diacritics, camel→snake, non-alpha→_, trim _, lowercase.
  const ascii = s.normalize('NFD').replace(/[̀-ͯ]/g, '');
  return (
    ascii
      .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
      .replace(/[^a-zA-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .toLowerCase() || 'col'
  );
}

function toLabel_(s) {
  return s
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ')
    .split(' ')
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w))
    .join(' ');
}

function slugify_(s) {
  return (
    s
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'gestaltbi-config'
  );
}

/**
 * A minimal but functional processing.json — clear → format → globalfilter
 * → localfilter, the canonical chain consumed by gestaltbi-core. Heavy ops
 * (geocode, regionify, aggregate, …) are left for the user to add in the
 * config-editor where they have op-specific forms.
 */
function defaultProcessing_() {
  return {
    process: {
      clear: { op: 'clear' },
      format: { op: 'format', require: ['clear'] },
      globalfilter: { op: 'globalfilter', require: ['format'] },
      localfilter: { op: 'localfilter', require: ['globalfilter'] },
    },
  };
}

function serializeCsv_(headers, rows) {
  const out = [];
  out.push(headers.map(csvEscape_).join(','));
  for (const r of rows) {
    out.push(r.map(csvEscape_).join(','));
  }
  return out.join('\n');
}

function csvEscape_(v) {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return v.toISOString();
  const s = typeof v === 'string' ? v : String(v);
  if (/[",\n\r]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
  return s;
}

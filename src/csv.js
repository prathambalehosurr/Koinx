import fs from 'node:fs/promises';

export async function readCsv(filePath) {
  const text = await fs.readFile(filePath, 'utf8');
  const rows = parseCsv(text);
  if (rows.length === 0) return { headers: [], records: [] };

  const headers = rows[0].map((header) => header.trim());
  const records = rows.slice(1).filter((row) => row.some((cell) => cell !== '')).map((row, index) => {
    const original = {};
    headers.forEach((header, columnIndex) => {
      original[header] = row[columnIndex] ?? '';
    });

    return {
      rowNumber: index + 2,
      original
    };
  });

  return { headers, records };
}

export function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    const next = text[index + 1];

    if (char === '"') {
      if (inQuotes && next === '"') {
        cell += '"';
        index += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }

    if (char === ',' && !inQuotes) {
      row.push(cell);
      cell = '';
      continue;
    }

    if ((char === '\n' || char === '\r') && !inQuotes) {
      if (char === '\r' && next === '\n') index += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      continue;
    }

    cell += char;
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  return rows;
}

export function toCsv(records) {
  if (records.length === 0) return '';

  const headers = Array.from(records.reduce((set, record) => {
    Object.keys(record).forEach((key) => set.add(key));
    return set;
  }, new Set()));

  const lines = [headers.join(',')];
  for (const record of records) {
    lines.push(headers.map((header) => escapeCsv(record[header])).join(','));
  }

  return `${lines.join('\n')}\n`;
}

function escapeCsv(value) {
  if (value === null || value === undefined) return '';
  const stringValue = typeof value === 'object' ? JSON.stringify(value) : String(value);
  return /[",\r\n]/.test(stringValue) ? `"${stringValue.replaceAll('"', '""')}"` : stringValue;
}

import type { EntryType, Transaction, TransactionInput } from '../types';
import { isValidIsoDate, parseEurToCents } from './format';

export interface ParsedCsvData {
  headers: string[];
  rows: string[][];
  delimiter: string;
}

export interface CsvColumnMap {
  date: number;
  amount: number;
  merchant: number;
  category: number;
  type: number;
  paymentMethod: number;
  notes: number;
}

export interface CsvPreviewRow {
  rowNumber: number;
  entry: TransactionInput | null;
  error?: string;
  isDuplicate?: boolean;
}

function escapeCsvCell(value: string): string {
  const needsQuotes = /[",\n\r;]/.test(value);
  const safe = value.replace(/"/g, '""');
  return needsQuotes ? `"${safe}"` : safe;
}

export function transactionsToCsv(
  transactions: Transaction[],
  currency = 'EUR',
  rate = 1
): string {
  const header = ['date', 'type', 'amount', 'currency', 'category', 'merchant', 'paymentMethod', 'notes'];
  const lines = [header.join(',')];
  const safeRate = Number.isFinite(rate) && rate > 0 ? rate : 1;
  for (const tx of transactions) {
    const convertedCents = Math.round(tx.amountCents * safeRate);
    lines.push(
      [
        tx.date,
        tx.type,
        (convertedCents / 100).toFixed(2),
        currency,
        escapeCsvCell(tx.category),
        escapeCsvCell(tx.merchant),
        escapeCsvCell(tx.paymentMethod),
        escapeCsvCell(tx.notes || ''),
      ].join(',')
    );
  }
  return lines.join('\r\n');
}

export function downloadCsvFile(filename: string, content: string): void {
  const blob = new Blob(['\uFEFF' + content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function detectDelimiter(firstLine: string): string {
  const counts: Record<string, number> = {
    ',': (firstLine.match(/,/g) || []).length,
    ';': (firstLine.match(/;/g) || []).length,
    '\t': (firstLine.match(/\t/g) || []).length,
  };
  let best = ',';
  for (const key of Object.keys(counts)) {
    if (counts[key] > counts[best]) best = key;
  }
  return best;
}

export function parseCsvText(rawText: string): ParsedCsvData {
  const text = rawText.replace(/^\uFEFF/, '').trim();
  if (!text) return { headers: [], rows: [], delimiter: ',' };

  const firstNewline = text.indexOf('\n');
  const sampleLine = firstNewline === -1 ? text : text.slice(0, firstNewline);
  const delimiter = detectDelimiter(sampleLine);

  const records: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell.trim());
      if (row.some((v) => v.length > 0)) records.push(row);
      row = [];
      cell = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell.trim());
      if (row.some((v) => v.length > 0)) records.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  row.push(cell.trim());
  if (row.some((v) => v.length > 0)) records.push(row);

  if (records.length === 0) return { headers: [], rows: [], delimiter };
  const [headers, ...rows] = records;
  return { headers, rows, delimiter };
}

export function autoDetectCsvColumns(headers: string[]): CsvColumnMap {
  const norm = headers.map((h) => h.toLowerCase().trim());
  const find = (patterns: RegExp[]) => norm.findIndex((h) => patterns.some((p) => p.test(h)));

  return {
    date: find([/^date$/, /transaction.?date/, /booking.?date/, /value.?date/, /datum/, /date/]),
    amount: find([/^amount$/, /value/, /sum/, /total/, /eur/, /betrag/, /price/, /cost/]),
    merchant: find([/^merchant$/, /description/, /payee/, /title/, /name/, /memo/, /detail/, /concept/]),
    category: find([/^category$/, /cat/, /group/, /kategorie/]),
    type: find([/^type$/, /direction/, /kind/, /debit.*credit/]),
    paymentMethod: find([/payment.?method/, /^payment$/, /method/, /account/, /card/, /source/]),
    notes: find([/^notes?$/, /comment/, /reference/, /remarks?/]),
  };
}

function normalizeDateString(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  if (isValidIsoDate(s.slice(0, 10))) return s.slice(0, 10);

  // DD/MM/YYYY or DD.MM.YYYY or DD-MM-YYYY
  const euMatch = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if (euMatch) {
    const [, d, m, y] = euMatch;
    const candidate = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
    if (isValidIsoDate(candidate)) return candidate;
  }

  // Fallback Date.parse
  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    const y = parsed.getFullYear();
    const m = String(parsed.getMonth() + 1).padStart(2, '0');
    const d = String(parsed.getDate()).padStart(2, '0');
    const candidate = `${y}-${m}-${d}`;
    if (isValidIsoDate(candidate)) return candidate;
  }
  return null;
}

export function buildDuplicateKey(entry: {
  date: string;
  type: EntryType;
  amountCents: number;
  merchant: string;
}): string {
  return `${entry.date}|${entry.type}|${entry.amountCents}|${entry.merchant.trim().toLowerCase()}`;
}

export function mapCsvRowsToPreview(
  rows: string[][],
  map: CsvColumnMap,
  existingKeys: Set<string>,
  inferTypeFromSign = false
): CsvPreviewRow[] {
  return rows.map((row, idx) => {
    const rowNumber = idx + 2;
    const rawDate = map.date >= 0 ? row[map.date] ?? '' : '';
    const rawAmount = map.amount >= 0 ? row[map.amount] ?? '' : '';
    const rawMerchant = map.merchant >= 0 ? row[map.merchant] ?? '' : '';
    const rawCategory = map.category >= 0 ? row[map.category] ?? '' : '';
    const rawType = map.type >= 0 ? row[map.type] ?? '' : '';
    const rawMethod = map.paymentMethod >= 0 ? row[map.paymentMethod] ?? '' : '';
    const rawNotes = map.notes >= 0 ? row[map.notes] ?? '' : '';

    const date = normalizeDateString(rawDate);
    if (!date) {
      return { rowNumber, entry: null, error: `Invalid date "${rawDate || 'empty'}"` };
    }

    const signedCents = parseEurToCents(rawAmount);
    if (signedCents === null || signedCents === 0) {
      return { rowNumber, entry: null, error: `Invalid amount "${rawAmount || 'empty'}"` };
    }

    let type: EntryType = 'expense';
    const typeLower = rawType.toLowerCase();
    if (/^(income|credit|in|deposit|\+|cr)$/.test(typeLower)) {
      type = 'income';
    } else if (/^(expense|debit|out|withdrawal|-|dr)$/.test(typeLower)) {
      type = 'expense';
    } else if (inferTypeFromSign) {
      type = signedCents > 0 ? 'income' : 'expense';
    } else {
      type = 'expense';
    }

    const amountCents = Math.abs(signedCents);
    const merchant = (rawMerchant || rawNotes || 'Imported Entry').trim().slice(0, 120);
    const category = (rawCategory || (type === 'income' ? 'Other Income' : 'Other')).trim().slice(0, 50);
    const paymentMethod = (rawMethod || 'Card').trim().slice(0, 50);
    const notes = rawNotes.trim().slice(0, 500);

    const entry: TransactionInput = {
      type,
      amountCents,
      date,
      category,
      merchant,
      paymentMethod,
      notes,
    };

    const isDuplicate = existingKeys.has(buildDuplicateKey(entry));
    return { rowNumber, entry, isDuplicate };
  });
}

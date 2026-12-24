import React, { useMemo, useRef, useState } from 'react';
import { Upload, X, FileSpreadsheet, AlertCircle, CheckCircle2 } from 'lucide-react';
import type { Transaction, TransactionInput } from '../types';
import {
  autoDetectCsvColumns,
  buildDuplicateKey,
  mapCsvRowsToPreview,
  parseCsvText,
  type CsvColumnMap,
  type ParsedCsvData,
} from '../lib/csv';
import { useCurrency } from '../lib/CurrencyContext';
import { parseEurToCents } from '../lib/format';

interface CsvImportModalProps {
  open: boolean;
  existingTransactions: Transaction[];
  importing: boolean;
  onClose: () => void;
  onImport: (entries: TransactionInput[]) => Promise<void>;
}

const EMPTY_MAP: CsvColumnMap = {
  date: -1,
  amount: -1,
  merchant: -1,
  category: -1,
  type: -1,
  paymentMethod: -1,
  notes: -1,
};

const FIELD_LABELS: Array<{ key: keyof CsvColumnMap; label: string; required?: boolean }> = [
  { key: 'date', label: 'Date', required: true },
  { key: 'amount', label: 'Amount', required: true },
  { key: 'merchant', label: 'Merchant / Description' },
  { key: 'category', label: 'Category' },
  { key: 'type', label: 'Type (income/expense)' },
  { key: 'paymentMethod', label: 'Payment method' },
  { key: 'notes', label: 'Notes' },
];

export function CsvImportModal({
  open,
  existingTransactions,
  importing,
  onClose,
  onImport,
}: CsvImportModalProps) {
  const { effectiveCurrency, formatDisplayRaw, toBaseEurMinor } = useCurrency();
  const inputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [parsed, setParsed] = useState<ParsedCsvData | null>(null);
  const [colMap, setColMap] = useState<CsvColumnMap>(EMPTY_MAP);
  const [inferSign, setInferSign] = useState(false);
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [convertFromDisplay, setConvertFromDisplay] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const existingKeys = useMemo(() => {
    const s = new Set<string>();
    for (const tx of existingTransactions) {
      s.add(buildDuplicateKey(tx));
    }
    return s;
  }, [existingTransactions]);

  const previewRows = useMemo(() => {
    if (!parsed) return [];
    return mapCsvRowsToPreview(parsed.rows, colMap, existingKeys, inferSign);
  }, [parsed, colMap, existingKeys, inferSign]);

  const stats = useMemo(() => {
    let valid = 0;
    let invalid = 0;
    let dupes = 0;
    for (const r of previewRows) {
      if (!r.entry) invalid += 1;
      else if (r.isDuplicate) dupes += 1;
      else valid += 1;
    }
    return { valid, invalid, dupes, ready: skipDuplicates ? valid : valid + dupes };
  }, [previewRows, skipDuplicates]);

  const reset = () => {
    setFileName(null);
    setParsed(null);
    setColMap(EMPTY_MAP);
    setInferSign(false);
    setSkipDuplicates(true);
    setConvertFromDisplay(false);
    setError(null);
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  const loadFile = async (file: File) => {
    setError(null);
    if (!file.name.toLowerCase().endsWith('.csv') && !file.type.includes('csv') && !file.type.includes('text')) {
      setError('Please choose a valid .csv file.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('CSV files must be under 5 MB.');
      return;
    }
    try {
      const text = await file.text();
      const data = parseCsvText(text);
      if (data.headers.length === 0 || data.rows.length === 0) {
        setError('That file appears to be empty or has no data rows.');
        return;
      }
      const detected = autoDetectCsvColumns(data.headers);
      // Automatically infer income/expense from +/- sign when there's no type column
      // and the file contains at least one negative amount.
      let hasNegative = false;
      if (detected.type === -1 && detected.amount >= 0) {
        hasNegative = data.rows.some((r) => {
          const val = parseEurToCents(r[detected.amount] ?? '');
          return val !== null && val < 0;
        });
      }
      setFileName(file.name);
      setParsed(data);
      setColMap(detected);
      setInferSign(hasNegative);
    } catch {
      setError('Could not read that CSV file.');
    }
  };

  const handleConfirm = async () => {
    if (!parsed) return;
    if (colMap.date < 0 || colMap.amount < 0) {
      setError('Map both the Date and Amount columns before importing.');
      return;
    }
    const entries = previewRows
      .filter((r) => r.entry && (!skipDuplicates || !r.isDuplicate))
      .map((r) => {
        const e = r.entry as TransactionInput;
        return convertFromDisplay && effectiveCurrency !== 'EUR'
          ? { ...e, amountCents: Math.max(1, Math.abs(toBaseEurMinor(e.amountCents))) }
          : e;
      });

    if (entries.length === 0) {
      setError('No new valid entries to import.');
      return;
    }
    setError(null);
    try {
      await onImport(entries);
      handleClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import failed.');
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1A1918]/35 backdrop-blur-[2px] p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="csv-modal-title"
        className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-2xl bg-white border border-[#E7E5E0] shadow-2xl shadow-[#1A1918]/10 overflow-hidden"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#ECEAE4]">
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet className="w-5 h-5 text-[#1E6B4F]" />
            <h2 id="csv-modal-title" className="text-lg font-semibold tracking-tight text-[#1A1918]">
              Import CSV
            </h2>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="p-1.5 rounded-lg text-[#6B6862] hover:text-[#1A1918] hover:bg-[#F3F1EC] transition-colors"
            aria-label="Close import modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5">
          {!parsed ? (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                const f = e.dataTransfer.files?.[0];
                if (f) void loadFile(f);
              }}
              onClick={() => inputRef.current?.click()}
              className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-12 text-center cursor-pointer transition-colors ${
                dragActive
                  ? 'border-[#1E6B4F] bg-[#1E6B4F]/5'
                  : 'border-[#DFDCD5] bg-[#FAF9F7] hover:border-[#BDB8AE]'
              }`}
            >
              <div className="w-12 h-12 rounded-2xl bg-white border border-[#E7E5E0] flex items-center justify-center mb-4">
                <Upload className="w-5 h-5 text-[#57544E]" />
              </div>
              <p className="text-sm font-medium text-[#1A1918]">
                Drop a CSV file here, or click to browse
              </p>
              <p className="text-xs text-[#6B6862] mt-1.5 max-w-sm">
                Supports comma or semicolon files, standard (`12.50`) and European (`12,50`) decimals,
                and ISO (`YYYY-MM-DD`) or `DD/MM/YYYY` dates.
              </p>
              <input
                ref={inputRef}
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void loadFile(f);
                }}
              />
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-[#FAF9F7] border border-[#E7E5E0]">
                <div className="flex items-center gap-2.5 min-w-0">
                  <FileSpreadsheet className="w-4 h-4 text-[#1E6B4F] shrink-0" />
                  <span className="text-sm font-medium text-[#1A1918] truncate">{fileName}</span>
                  <span className="text-xs text-[#6B6862]">
                    · {parsed.rows.length} row{parsed.rows.length === 1 ? '' : 's'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={reset}
                  className="text-xs font-medium text-[#6B6862] hover:text-[#1A1918]"
                >
                  Choose another file
                </button>
              </div>

              {/* Column mapping */}
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#6B6862] mb-3">
                  Map columns
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                  {FIELD_LABELS.map(({ key, label, required }) => (
                    <div key={key}>
                      <label className="block text-xs font-medium text-[#57544E] mb-1">
                        {label} {required && <span className="text-[#B91C1C]">*</span>}
                      </label>
                      <select
                        value={colMap[key]}
                        onChange={(e) =>
                          setColMap((prev) => ({ ...prev, [key]: Number(e.target.value) }))
                        }
                        className="w-full px-2.5 py-2 rounded-lg border border-[#DFDCD5] bg-[#FAF9F7] text-xs text-[#1A1918] focus:outline-none focus:bg-white focus:border-[#1E6B4F]"
                      >
                        <option value={-1}>— Not mapped —</option>
                        {parsed.headers.map((h, i) => (
                          <option key={`${h}-${i}`} value={i}>
                            {h || `Column ${i + 1}`}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              </div>

              {/* Options */}
              <div className="flex flex-wrap items-center gap-5 pt-1">
                <label className="inline-flex items-center gap-2 text-xs text-[#43413C] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={skipDuplicates}
                    onChange={(e) => setSkipDuplicates(e.target.checked)}
                    className="rounded border-[#DFDCD5] accent-[#1E6B4F]"
                  />
                  Skip duplicates matching date, amount & merchant
                </label>
                {effectiveCurrency !== 'EUR' && (
                  <label className="inline-flex items-center gap-2 text-xs text-[#43413C] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={convertFromDisplay}
                      onChange={(e) => setConvertFromDisplay(e.target.checked)}
                      className="rounded border-[#DFDCD5] accent-[#1E6B4F]"
                    />
                    Amounts in CSV are in {effectiveCurrency} (convert at live rate)
                  </label>
                )}
                {colMap.type === -1 && (
                  <label className="inline-flex items-center gap-2 text-xs text-[#43413C] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={inferSign}
                      onChange={(e) => setInferSign(e.target.checked)}
                      className="rounded border-[#DFDCD5] accent-[#1E6B4F]"
                    />
                    Treat positive amounts as income & negative as expense
                  </label>
                )}
              </div>

              {/* Status summary pills */}
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#EDF7F2] text-[#1E6B4F] font-medium">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {stats.valid} new
                </span>
                {stats.dupes > 0 && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#F3F1EC] text-[#57544E] font-medium">
                    {stats.dupes} duplicate{stats.dupes === 1 ? '' : 's'}
                  </span>
                )}
                {stats.invalid > 0 && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#FDF2F2] text-[#991B1B] font-medium">
                    <AlertCircle className="w-3.5 h-3.5" />
                    {stats.invalid} skipped (invalid)
                  </span>
                )}
              </div>

              {/* Preview table */}
              <div className="border border-[#E7E5E0] rounded-xl overflow-hidden">
                <div className="max-h-56 overflow-y-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 bg-[#FAF9F7] border-b border-[#E7E5E0] text-[#6B6862]">
                      <tr>
                        <th className="py-2 px-3 font-medium">Row</th>
                        <th className="py-2 px-3 font-medium">Date</th>
                        <th className="py-2 px-3 font-medium">Merchant</th>
                        <th className="py-2 px-3 font-medium">Category</th>
                        <th className="py-2 px-3 font-medium text-right">Amount</th>
                        <th className="py-2 px-3 font-medium">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F0EEEA]">
                      {previewRows.slice(0, 40).map((row) => (
                        <tr
                          key={row.rowNumber}
                          className={
                            !row.entry
                              ? 'bg-[#FDF2F2]/50 text-[#991B1B]'
                              : row.isDuplicate && skipDuplicates
                              ? 'bg-[#FAF9F7] text-[#8C8880]'
                              : 'bg-white text-[#1A1918]'
                          }
                        >
                          <td className="py-2 px-3 tabular-nums">{row.rowNumber}</td>
                          <td className="py-2 px-3 tabular-nums whitespace-nowrap">
                            {row.entry?.date ?? '—'}
                          </td>
                          <td className="py-2 px-3 truncate max-w-[180px]">
                            {row.entry?.merchant ?? row.error}
                          </td>
                          <td className="py-2 px-3 whitespace-nowrap">{row.entry?.category ?? '—'}</td>
                          <td
                            className={`py-2 px-3 text-right tabular-nums whitespace-nowrap font-medium ${
                              row.entry?.type === 'income' ? 'text-[#1E6B4F]' : ''
                            }`}
                          >
                            {row.entry
                              ? `${row.entry.type === 'income' ? '+' : '-'}${formatDisplayRaw(row.entry.amountCents)}`
                              : '—'}
                          </td>
                          <td className="py-2 px-3 whitespace-nowrap">
                            {!row.entry
                              ? 'Invalid'
                              : row.isDuplicate
                              ? skipDuplicates
                                ? 'Skip dupe'
                                : 'Duplicate'
                              : 'Ready'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {previewRows.length > 40 && (
                  <div className="px-3 py-1.5 bg-[#FAF9F7] border-t border-[#E7E5E0] text-[11px] text-[#6B6862]">
                    Showing first 40 of {previewRows.length} rows
                  </div>
                )}
              </div>
            </>
          )}

          {error && (
            <div
              role="alert"
              className="px-3.5 py-2.5 rounded-xl bg-[#FDF2F2] border border-[#F5C6C6] text-xs font-medium text-[#991B1B]"
            >
              {error}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2.5 px-6 py-4 border-t border-[#ECEAE4] bg-[#FAF9F7]">
          <button
            type="button"
            onClick={handleClose}
            className="px-4 py-2 text-sm font-medium text-[#57544E] hover:text-[#1A1918] hover:bg-white rounded-xl transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={!parsed || importing || stats.ready === 0}
            className="px-5 py-2 text-sm font-medium text-white bg-[#1A1918] hover:bg-[#2F2D2B] disabled:opacity-50 rounded-xl transition-colors"
          >
            {importing ? 'Importing...' : `Import ${stats.ready} entr${stats.ready === 1 ? 'y' : 'ies'}`}
          </button>
        </div>
      </div>
    </div>
  );
}

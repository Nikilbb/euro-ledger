import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ClipboardPaste,
  Layers,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type { BudgetStatus, EntryType, TransactionInput } from '../types';
import { useCurrency } from '../lib/CurrencyContext';
import { isValidIsoDate, parseEurToCents, todayIso } from '../lib/format';

interface BatchEntryModalProps {
  open: boolean;
  defaultMonth: string;
  expenseCategories: string[];
  incomeCategories: string[];
  paymentMethods: string[];
  overallBudget: BudgetStatus | null;
  alertThresholdPct: number;
  saving: boolean;
  onClose: () => void;
  onSaveBatch: (entries: TransactionInput[]) => Promise<void>;
}

interface BatchRow {
  id: string;
  type: EntryType;
  amountStr: string;
  merchant: string;
  category: string;
  date: string;
  paymentMethod: string;
  notes: string;
}

function makeRow(
  type: EntryType,
  date: string,
  paymentMethod: string,
  expenseCategories: string[],
  incomeCategories: string[]
): BatchRow {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    type,
    amountStr: '',
    merchant: '',
    category:
      type === 'expense'
        ? expenseCategories[0] || 'Other'
        : incomeCategories[0] || 'Salary',
    date,
    paymentMethod,
    notes: '',
  };
}

function guessCategoryFromMerchant(
  text: string,
  type: EntryType,
  expenseCategories: string[],
  incomeCategories: string[]
): string {
  const pool = type === 'expense' ? expenseCategories : incomeCategories;
  const lower = text.toLowerCase();

  if (type === 'income') {
    if (/salary|payroll|wage/.test(lower) && pool.includes('Salary')) return 'Salary';
    if (/freelance|invoice|consulting|client/.test(lower) && pool.includes('Freelance')) return 'Freelance';
    if (/refund|return|cashback/.test(lower) && pool.includes('Refund')) return 'Refund';
    if (/dividend|interest|stock|invest/.test(lower) && pool.includes('Investments')) return 'Investments';
    if (/gift|bonus/.test(lower) && pool.includes('Gift')) return 'Gift';
    return pool[0] || 'Other Income';
  }

  const rules: Array<{ cat: string; re: RegExp }> = [
    { cat: 'Groceries', re: /lidl|aldi|rewe|edeka|carrefour|tesco|spar|grocery|grocer|market|milk|bread|fruit|veg/ },
    { cat: 'Dining & Coffee', re: /coffee|cafe|café|latte|bakery|lunch|dinner|breakfast|pizza|burger|restaurant|bar|snack/ },
    { cat: 'Transport', re: /uber|bolt|taxi|metro|train|bus|rail|fuel|petrol|diesel|parking|ticket|tram/ },
    { cat: 'Housing & Rent', re: /rent|mortgage|landlord|apartment/ },
    { cat: 'Utilities & Internet', re: /electric|water|gas|internet|wifi|fiber|phone|mobile|vodafone|orange/ },
    { cat: 'Health & Pharmacy', re: /pharmacy|doctor|clinic|medicine|vitamin|apotheke|dental/ },
    { cat: 'Subscriptions', re: /netflix|spotify|icloud|prime|subscription|plan|membership/ },
    { cat: 'Entertainment', re: /cinema|movie|concert|museum|game|theatre|theater/ },
    { cat: 'Travel', re: /hotel|airbnb|flight|ryanair|easyjet|booking/ },
    { cat: 'Shopping', re: /amazon|ikea|zara|clothes|shoes|shop|store/ },
  ];

  for (const r of rules) {
    if (r.re.test(lower)) {
      const hit = pool.find((c) => c.toLowerCase() === r.cat.toLowerCase());
      if (hit) return hit;
    }
  }
  return pool[0] || 'Other';
}

function parsePastedLines(
  raw: string,
  defaultDate: string,
  defaultMethod: string,
  expenseCategories: string[],
  incomeCategories: string[]
): BatchRow[] {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const parsed: BatchRow[] = [];
  for (const line of lines.slice(0, 50)) {
    // Support tab/semicolon/comma separated OR freeform "12.50 Coffee" / "Coffee 12,50"
    let amountToken = '';
    let merchant = '';
    let type: EntryType = 'expense';

    const sepParts = line.split(/\t|;/).map((p) => p.trim()).filter(Boolean);
    if (sepParts.length >= 2) {
      // Find first part that looks like a money amount
      const amtIdx = sepParts.findIndex((p) => /^[+-]?\s*(?:[€₹$£¥]|EUR|INR|USD|GBP|AED|CHF)?\s*\d+(?:[.,]\d{1,3})*$/.test(p.replace(/\s*(?:[€₹$£¥]|EUR|INR|USD|GBP|AED|CHF)$/i, '')));
      if (amtIdx >= 0) {
        amountToken = sepParts[amtIdx];
        merchant = sepParts.filter((_, idx) => idx !== amtIdx).join(' · ');
      }
    }

    if (!amountToken) {
      // Match leading amount: "+3250 Salary" or "€12,50 Coffee" or "-18.90 Lunch"
      const leadMatch = line.match(/^([+-]?\s*(?:[€₹$£¥]|EUR|INR|USD|GBP|AED|CHF|Rs\.?)?\s*\d{1,3}(?:[.,]\d{3})*(?:[.,]\d{1,2})?|[+-]?\s*(?:[€₹$£¥]|EUR|INR|USD|GBP|AED|CHF|Rs\.?)?\s*\d+(?:[.,]\d{1,2})?)\s*(?:[€₹$£¥]|EUR|INR|USD|GBP|AED|CHF|Rs\.?)?\s+(.+)$/);
      // Match trailing amount: "Coffee €4.50" or "Lidl 42,90"
      const trailMatch = line.match(/^(.+?)\s+([+-]?\s*(?:[€₹$£¥]|EUR|INR|USD|GBP|AED|CHF|Rs\.?)?\s*\d{1,3}(?:[.,]\d{3})*(?:[.,]\d{1,2})?|[+-]?\s*(?:[€₹$£¥]|EUR|INR|USD|GBP|AED|CHF|Rs\.?)?\s*\d+(?:[.,]\d{1,2})?)\s*(?:[€₹$£¥]|EUR|INR|USD|GBP|AED|CHF|Rs\.?)?$/);
      if (leadMatch) {
        amountToken = leadMatch[1];
        merchant = leadMatch[2];
      } else if (trailMatch) {
        merchant = trailMatch[1];
        amountToken = trailMatch[2];
      } else {
        continue;
      }
    }

    const signedCents = parseEurToCents(amountToken);
    if (signedCents === null || signedCents === 0) continue;

    if (amountToken.trim().startsWith('+')) {
      type = 'income';
    } else if (/^(income|salary|refund)\b/i.test(merchant)) {
      type = 'income';
    } else {
      type = 'expense';
    }

    const cleanMerchant = merchant.replace(/^[-–—•*]\s*/, '').trim().slice(0, 120) || 'Entry';
    const category = guessCategoryFromMerchant(
      cleanMerchant,
      type,
      expenseCategories,
      incomeCategories
    );

    parsed.push({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      type,
      amountStr: (Math.abs(signedCents) / 100).toFixed(2),
      merchant: cleanMerchant,
      category,
      date: defaultDate,
      paymentMethod: defaultMethod,
      notes: '',
    });
  }
  return parsed;
}

export function BatchEntryModal({
  open,
  defaultMonth,
  expenseCategories,
  incomeCategories,
  paymentMethods,
  overallBudget,
  alertThresholdPct,
  saving,
  onClose,
  onSaveBatch,
}: BatchEntryModalProps) {
  const { effectiveCurrency, symbol, format: formatMoney, formatSigned: formatMoneySigned, formatDisplayRaw, formatDisplayRawSigned, toBaseEurMinor } = useCurrency();
  const initialDate = useMemo(() => {
    const today = todayIso();
    return today.startsWith(defaultMonth) ? today : `${defaultMonth}-01`;
  }, [defaultMonth]);

  const [defaultDate, setDefaultDate] = useState(initialDate);
  const [defaultMethod, setDefaultMethod] = useState(paymentMethods[0] || 'Card');
  const [rows, setRows] = useState<BatchRow[]>([]);
  const [showPaste, setShowPaste] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const today = todayIso();
    const d = today.startsWith(defaultMonth) ? today : `${defaultMonth}-01`;
    const m = paymentMethods[0] || 'Card';
    setDefaultDate(d);
    setDefaultMethod(m);
    setShowPaste(false);
    setPasteText('');
    setError(null);
    setRows([
      makeRow('expense', d, m, expenseCategories, incomeCategories),
      makeRow('expense', d, m, expenseCategories, incomeCategories),
      makeRow('expense', d, m, expenseCategories, incomeCategories),
    ]);
  }, [open, defaultMonth, expenseCategories, incomeCategories, paymentMethods]);

  const updateRow = (id: string, patch: Partial<BatchRow>) => {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const toggleRowType = (row: BatchRow) => {
    const nextType: EntryType = row.type === 'expense' ? 'income' : 'expense';
    const nextCats = nextType === 'expense' ? expenseCategories : incomeCategories;
    const nextCat = nextCats.includes(row.category) ? row.category : nextCats[0] || 'Other';
    updateRow(row.id, { type: nextType, category: nextCat });
  };

  const addRow = () => {
    if (rows.length >= 50) {
      setError('You can add up to 50 entries in one batch.');
      return;
    }
    setRows((prev) => [
      ...prev,
      makeRow('expense', defaultDate, defaultMethod, expenseCategories, incomeCategories),
    ]);
  };

  const removeRow = (id: string) => {
    setRows((prev) => (prev.length > 1 ? prev.filter((r) => r.id !== id) : prev));
  };

  const applyDefaultsToAll = (nextDate: string, nextMethod: string) => {
    setDefaultDate(nextDate);
    setDefaultMethod(nextMethod);
    setRows((prev) => prev.map((r) => ({ ...r, date: nextDate, paymentMethod: nextMethod })));
  };

  const handleParsePaste = () => {
    setError(null);
    const parsed = parsePastedLines(
      pasteText,
      defaultDate,
      defaultMethod,
      expenseCategories,
      incomeCategories
    );
    if (parsed.length === 0) {
      setError('No amounts found. Try one item per line like "12.50 Coffee" or "Lidl 42,90".');
      return;
    }
    setRows((prev) => {
      const nonEmpty = prev.filter((r) => r.amountStr.trim() || r.merchant.trim());
      return [...nonEmpty, ...parsed].slice(0, 50);
    });
    setPasteText('');
    setShowPaste(false);
  };

  const summary = useMemo(() => {
    let validCount = 0;
    let expenseCents = 0;
    let incomeCents = 0;
    let incompleteCount = 0;

    for (const r of rows) {
      const hasAny = r.amountStr.trim().length > 0 || r.merchant.trim().length > 0;
      if (!hasAny) continue;
      const cents = parseEurToCents(r.amountStr);
      if (cents !== null && cents > 0 && r.merchant.trim().length > 0 && isValidIsoDate(r.date)) {
        validCount += 1;
        const absDisplay = Math.abs(cents);
        if (r.type === 'expense') expenseCents += absDisplay;
        else incomeCents += absDisplay;
      } else {
        incompleteCount += 1;
      }
    }
    return { validCount, expenseCents, incomeCents, netCents: incomeCents - expenseCents, incompleteCount };
  }, [rows]);

  const budgetWarning = useMemo(() => {
    if (!overallBudget || summary.expenseCents <= 0) return null;
    const projected = overallBudget.spentCents + toBaseEurMinor(summary.expenseCents);
    const pct = Math.round((projected / overallBudget.limitCents) * 100);
    if (pct >= 100) {
      return {
        level: 'over' as const,
        text: `These expenses bring your monthly total to ${formatMoney(projected)} (over your ${formatMoney(overallBudget.limitCents)} limit).`,
      };
    }
    if (pct >= alertThresholdPct) {
      return {
        level: 'warning' as const,
        text: `These expenses bring your monthly total to ${pct}% of your ${formatMoney(overallBudget.limitCents)} limit.`,
      };
    }
    return null;
  }, [overallBudget, summary.expenseCents, alertThresholdPct, toBaseEurMinor]);

  const handleSave = async () => {
    setError(null);
    const entries: TransactionInput[] = [];
    for (let i = 0; i < rows.length; i += 1) {
      const r = rows[i];
      const hasAny = r.amountStr.trim().length > 0 || r.merchant.trim().length > 0;
      if (!hasAny) continue;

      const cents = parseEurToCents(r.amountStr);
      if (cents === null || cents <= 0) {
        setError(`Row ${i + 1}: enter a valid amount greater than ${symbol}0.`);
        return;
      }
      const merchant = r.merchant.trim();
      if (!merchant) {
        setError(`Row ${i + 1}: enter a merchant or description.`);
        return;
      }
      if (!isValidIsoDate(r.date)) {
        setError(`Row ${i + 1}: enter a valid date.`);
        return;
      }

      entries.push({
        type: r.type,
        amountCents: Math.abs(toBaseEurMinor(cents)),
        date: r.date,
        category: r.category.trim().slice(0, 50) || (r.type === 'expense' ? 'Other' : 'Other Income'),
        merchant: merchant.slice(0, 120),
        paymentMethod: r.paymentMethod.trim().slice(0, 50) || 'Card',
        notes: r.notes.trim().slice(0, 500),
      });
    }

    if (entries.length === 0) {
      setError('Fill in at least one row before saving.');
      return;
    }

    try {
      await onSaveBatch(entries);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save entries.');
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1A1918]/35 backdrop-blur-[2px] p-3 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="batch-modal-title"
        className="w-full max-w-5xl max-h-[92vh] flex flex-col rounded-2xl bg-white border border-[#E7E5E0] shadow-2xl shadow-[#1A1918]/12 overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-[#ECEAE4]">
          <div className="flex items-center gap-2.5">
            <Layers className="w-5 h-5 text-[#1E6B4F]" />
            <div>
              <h2 id="batch-modal-title" className="text-base sm:text-lg font-semibold tracking-tight text-[#1A1918]">
                Add multiple entries
              </h2>
              <p className="text-[11px] text-[#6B6862]">
                Type several items in one go or paste a list — totals update live as you go.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#6B6862] hover:text-[#1A1918] hover:bg-[#F3F1EC] transition-colors"
            aria-label="Close batch entry modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4">
          {/* Quick defaults + Paste toggle */}
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-[#FAF9F7] border border-[#E7E5E0]">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <div className="flex items-center gap-1.5">
                <span className="text-[#6B6862]">Date for all:</span>
                <input
                  type="date"
                  value={defaultDate}
                  onChange={(e) => applyDefaultsToAll(e.target.value, defaultMethod)}
                  className="px-2 py-1 rounded-lg border border-[#DFDCD5] bg-white text-xs text-[#1A1918]"
                />
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-[#6B6862]">Method for all:</span>
                <select
                  value={defaultMethod}
                  onChange={(e) => applyDefaultsToAll(defaultDate, e.target.value)}
                  className="px-2 py-1 rounded-lg border border-[#DFDCD5] bg-white text-xs text-[#1A1918]"
                >
                  {paymentMethods.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowPaste((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DFDCD5] bg-white hover:bg-[#F3F1EC] text-xs font-medium text-[#1A1918]"
            >
              <ClipboardPaste className="w-3.5 h-3.5" />
              {showPaste ? 'Hide paste box' : 'Paste list'}
            </button>
          </div>

          {showPaste && (
            <div className="rounded-xl border border-[#C8E4D5] bg-[#EDF7F2]/50 p-4 space-y-2.5">
              <p className="text-xs text-[#43413C]">
                Paste one entry per line (amount first or last, dot or comma decimals, prefix{' '}
                <code className="px-1 rounded bg-white border border-[#DFDCD5]">+</code> for income):
              </p>
              <textarea
                rows={4}
                placeholder={'12.50 Coffee & croissant\n42,90 Lidl groceries\n+3250 Monthly Salary'}
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#DFDCD5] bg-white text-xs font-mono focus:outline-none focus:border-[#1E6B4F]"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowPaste(false)}
                  className="px-3 py-1.5 text-xs text-[#6B6862] hover:text-[#1A1918]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleParsePaste}
                  disabled={!pasteText.trim()}
                  className="px-3.5 py-1.5 rounded-lg bg-[#1E6B4F] hover:bg-[#17553F] disabled:opacity-50 text-white text-xs font-medium"
                >
                  Parse into rows
                </button>
              </div>
            </div>
          )}

          {/* Spreadsheet Rows */}
          <div className="border border-[#E7E5E0] rounded-xl overflow-hidden">
            <div className="hidden md:grid grid-cols-[64px_112px_1.5fr_1fr_132px_1fr_36px] gap-2 px-3 py-2 bg-[#FAF9F7] border-b border-[#E7E5E0] text-[10px] font-semibold uppercase tracking-wider text-[#6B6862]">
              <div>Type</div>
              <div>Amount ({symbol})</div>
              <div>Merchant / Description</div>
              <div>Category</div>
              <div>Date</div>
              <div>Method</div>
              <div />
            </div>

            <div className="divide-y divide-[#F0EEEA]">
              {rows.map((row, idx) => {
                const cats = row.type === 'expense' ? expenseCategories : incomeCategories;
                return (
                  <div
                    key={row.id}
                    className="grid grid-cols-2 md:grid-cols-[64px_112px_1.5fr_1fr_132px_1fr_36px] gap-2 p-3 items-center"
                  >
                    <button
                      type="button"
                      onClick={() => toggleRowType(row)}
                      className={`px-2 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                        row.type === 'income'
                          ? 'bg-[#EDF7F2] border-[#C8E4D5] text-[#1E6B4F]'
                          : 'bg-[#FAF9F7] border-[#DFDCD5] text-[#1A1918]'
                      }`}
                      title="Click to toggle Expense / Income"
                    >
                      {row.type === 'income' ? '+ In' : '− Out'}
                    </button>

                    <div className="relative">
                      <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-[#6B6862]">
                        {symbol}
                      </span>
                      <input
                        type="text"
                        inputMode="decimal"
                        placeholder="0.00"
                        value={row.amountStr}
                        aria-label={`Row ${idx + 1} amount`}
                        onChange={(e) => updateRow(row.id, { amountStr: e.target.value })}
                        className="w-full pl-6 pr-2 py-1.5 rounded-lg border border-[#DFDCD5] bg-[#FAF9F7] text-xs font-semibold tabular-nums focus:outline-none focus:bg-white focus:border-[#1E6B4F]"
                      />
                    </div>

                    <input
                      type="text"
                      maxLength={120}
                      placeholder={row.type === 'expense' ? 'e.g. Coffee, Lidl' : 'e.g. Salary, Refund'}
                      value={row.merchant}
                      aria-label={`Row ${idx + 1} description`}
                      onChange={(e) => updateRow(row.id, { merchant: e.target.value })}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && idx === rows.length - 1) {
                          e.preventDefault();
                          addRow();
                        }
                      }}
                      className="col-span-2 md:col-span-1 w-full px-2.5 py-1.5 rounded-lg border border-[#DFDCD5] bg-[#FAF9F7] text-xs focus:outline-none focus:bg-white focus:border-[#1E6B4F]"
                    />

                    <select
                      value={row.category}
                      aria-label={`Row ${idx + 1} category`}
                      onChange={(e) => updateRow(row.id, { category: e.target.value })}
                      className="w-full px-2 py-1.5 rounded-lg border border-[#DFDCD5] bg-[#FAF9F7] text-xs focus:outline-none focus:bg-white focus:border-[#1E6B4F]"
                    >
                      {cats.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>

                    <input
                      type="date"
                      value={row.date}
                      aria-label={`Row ${idx + 1} date`}
                      onChange={(e) => updateRow(row.id, { date: e.target.value })}
                      className="w-full px-2 py-1.5 rounded-lg border border-[#DFDCD5] bg-[#FAF9F7] text-xs focus:outline-none focus:bg-white focus:border-[#1E6B4F]"
                    />

                    <select
                      value={row.paymentMethod}
                      aria-label={`Row ${idx + 1} payment method`}
                      onChange={(e) => updateRow(row.id, { paymentMethod: e.target.value })}
                      className="w-full px-2 py-1.5 rounded-lg border border-[#DFDCD5] bg-[#FAF9F7] text-xs focus:outline-none focus:bg-white focus:border-[#1E6B4F]"
                    >
                      {paymentMethods.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      onClick={() => removeRow(row.id)}
                      disabled={rows.length === 1}
                      className="p-1.5 rounded-lg text-[#8C8880] hover:text-[#B91C1C] hover:bg-[#FDF2F2] disabled:opacity-30 justify-self-end"
                      aria-label={`Remove row ${idx + 1}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="px-3 py-2.5 bg-[#FAF9F7] border-t border-[#ECEAE4]">
              <button
                type="button"
                onClick={addRow}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-[#1E6B4F] hover:bg-[#EDF7F2] transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                Add another row
              </button>
            </div>
          </div>

          {budgetWarning && (
            <div
              role="alert"
              className={`flex items-start gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-medium border ${
                budgetWarning.level === 'over'
                  ? 'bg-[#FDF2F2] border-[#F5C6C6] text-[#991B1B]'
                  : 'bg-[#FFFBEB] border-[#F5DDA6] text-[#92400E]'
              }`}
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{budgetWarning.text}</span>
            </div>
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

        {/* Sticky Footer with Live Totals */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 sm:px-6 py-4 border-t border-[#ECEAE4] bg-[#FAF9F7]">
          <div className="flex flex-wrap items-center gap-3 text-xs tabular-nums">
            <span className="font-medium text-[#57544E]">
              {summary.validCount} ready
            </span>
            <span className="text-[#1A1918]">
              Expenses ({effectiveCurrency}): <strong>{formatDisplayRaw(summary.expenseCents)}</strong>
            </span>
            {summary.incomeCents > 0 && (
              <span className="text-[#1E6B4F]">
                Income: <strong>+{formatDisplayRaw(summary.incomeCents)}</strong>
              </span>
            )}
            {(summary.incomeCents > 0 && summary.expenseCents > 0) && (
              <span className="text-[#57544E]">
                Net: <strong>{formatDisplayRawSigned(summary.netCents)}</strong>
              </span>
            )}
            {summary.incompleteCount > 0 && (
              <span className="text-[#B45309] font-medium">
                {summary.incompleteCount} incomplete
              </span>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-[#57544E] hover:text-[#1A1918] hover:bg-white rounded-xl transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={saving || summary.validCount === 0 || summary.incompleteCount > 0}
              className="inline-flex items-center gap-1.5 px-5 py-2 text-sm font-medium text-white bg-[#1A1918] hover:bg-[#2F2D2B] disabled:opacity-50 rounded-xl transition-colors"
            >
              <Check className="w-4 h-4" />
              {saving
                ? 'Saving...'
                : `Add ${summary.validCount} entr${summary.validCount === 1 ? 'y' : 'ies'}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

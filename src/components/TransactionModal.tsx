import React, { useEffect, useMemo, useState } from 'react';
import { X, AlertTriangle, Check } from 'lucide-react';
import type { BudgetStatus, EntryType, Transaction, TransactionInput } from '../types';
import { useCurrency } from '../lib/CurrencyContext';
import { formatMoney as formatBaseMoney } from '../lib/currency';
import { isValidIsoDate, parseEurToCents, todayIso } from '../lib/format';

interface TransactionModalProps {
  open: boolean;
  initialEntry: Transaction | null;
  defaultMonth: string;
  expenseCategories: string[];
  incomeCategories: string[];
  paymentMethods: string[];
  budgetStatuses: BudgetStatus[];
  alertThresholdPct: number;
  saving: boolean;
  onClose: () => void;
  onSubmit: (input: TransactionInput, editingId?: string) => Promise<void>;
  onSwitchToBatch?: () => void;
}

export function TransactionModal({
  open,
  initialEntry,
  defaultMonth,
  expenseCategories,
  incomeCategories,
  paymentMethods,
  budgetStatuses,
  alertThresholdPct,
  saving,
  onClose,
  onSubmit,
  onSwitchToBatch,
}: TransactionModalProps) {
  const { effectiveCurrency, symbol, rate, format: formatMoney, formatInput: centsToInput, toBaseEurMinor } = useCurrency();
  const [type, setType] = useState<EntryType>('expense');
  const [amountStr, setAmountStr] = useState('');
  const [initialAmountStr, setInitialAmountStr] = useState<string | null>(null);
  const [date, setDate] = useState(todayIso());
  const [category, setCategory] = useState(expenseCategories[0] || 'Groceries');
  const [merchant, setMerchant] = useState('');
  const [paymentMethod, setPaymentMethod] = useState(paymentMethods[0] || 'Card');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (initialEntry) {
      setType(initialEntry.type);
      const prefilled = centsToInput(initialEntry.amountCents);
      setAmountStr(prefilled);
      setInitialAmountStr(prefilled);
      setDate(initialEntry.date);
      setCategory(initialEntry.category);
      setMerchant(initialEntry.merchant);
      setPaymentMethod(initialEntry.paymentMethod);
      setNotes(initialEntry.notes || '');
    } else {
      const today = todayIso();
      setType('expense');
      setAmountStr('');
      setInitialAmountStr(null);
      setDate(today.startsWith(defaultMonth) ? today : `${defaultMonth}-01`);
      setCategory(expenseCategories[0] || 'Groceries');
      setMerchant('');
      setPaymentMethod(paymentMethods[0] || 'Card');
      setNotes('');
    }
  }, [open, initialEntry, defaultMonth, expenseCategories, paymentMethods, effectiveCurrency, rate]);

  const categories = useMemo(() => {
    const base = type === 'expense' ? expenseCategories : incomeCategories;
    if (category && !base.includes(category)) return [...base, category];
    return base;
  }, [type, expenseCategories, incomeCategories, category]);

  const methods = useMemo(() => {
    if (paymentMethod && !paymentMethods.includes(paymentMethod)) {
      return [...paymentMethods, paymentMethod];
    }
    return paymentMethods;
  }, [paymentMethods, paymentMethod]);

  const handleTypeSwitch = (nextType: EntryType) => {
    setType(nextType);
    const list = nextType === 'expense' ? expenseCategories : incomeCategories;
    if (!list.includes(category)) {
      setCategory(list[0] || (nextType === 'expense' ? 'Other' : 'Other Income'));
    }
  };

  // Live budget impact warning for the selected month
  const budgetImpact = useMemo(() => {
    if (type !== 'expense') return null;
    if (!date.startsWith(defaultMonth)) return null;
    const parsed = parseEurToCents(amountStr);
    if (!parsed || parsed <= 0) return null;
    const cents = initialEntry && initialAmountStr !== null && amountStr.trim() === initialAmountStr.trim() ? initialEntry.amountCents : toBaseEurMinor(parsed);

    const status = budgetStatuses.find((b) => b.category === category);
    if (!status || status.limitCents <= 0) return null;

    const priorContribution =
      initialEntry && initialEntry.type === 'expense' && initialEntry.category === category && initialEntry.month === defaultMonth
        ? initialEntry.amountCents
        : 0;
    const projectedSpent = status.spentCents - priorContribution + cents;
    const projectedPct = Math.round((projectedSpent / status.limitCents) * 100);
    if (projectedPct >= 100) {
      return {
        level: 'over' as const,
        message: `Over ${category} budget by ${formatMoney(projectedSpent - status.limitCents)} (${projectedPct}% of ${formatMoney(status.limitCents)})`,
      };
    }
    if (projectedPct >= alertThresholdPct) {
      return {
        level: 'warning' as const,
        message: `Pushes ${category} to ${projectedPct}% of your ${formatMoney(status.limitCents)} monthly limit`,
      };
    }
    return null;
  }, [type, date, defaultMonth, amountStr, initialAmountStr, budgetStatuses, category, initialEntry, alertThresholdPct, toBaseEurMinor]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const parsedCents = parseEurToCents(amountStr);
    if (parsedCents === null || parsedCents <= 0) {
      setError(`Enter a valid amount greater than ${symbol}0.`);
      return;
    }
    if (!isValidIsoDate(date)) {
      setError('Choose a valid transaction date.');
      return;
    }
    const trimmedMerchant = merchant.trim();
    if (!trimmedMerchant) {
      setError('Enter a merchant or description.');
      return;
    }
    if (trimmedMerchant.length > 120) {
      setError('Description must be 120 characters or fewer.');
      return;
    }
    const trimmedNotes = notes.trim();
    if (trimmedNotes.length > 500) {
      setError('Notes must be 500 characters or fewer.');
      return;
    }

    try {
      await onSubmit(
        {
          type,
          amountCents: initialEntry && initialAmountStr !== null && amountStr.trim() === initialAmountStr.trim() ? initialEntry.amountCents : Math.abs(toBaseEurMinor(parsedCents)),
          date,
          category: category.trim().slice(0, 50),
          merchant: trimmedMerchant,
          paymentMethod: paymentMethod.trim().slice(0, 50),
          notes: trimmedNotes,
        },
        initialEntry?.id
      );
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to save entry.';
      setError(msg.length > 180 ? 'Could not save entry. Please check your input and try again.' : msg);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1A1918]/35 backdrop-blur-[2px] p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="tx-modal-title"
        className="w-full max-w-lg rounded-2xl bg-white border border-[#E7E5E0] shadow-2xl shadow-[#1A1918]/10 overflow-hidden"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#ECEAE4]">
          <h2 id="tx-modal-title" className="text-lg font-semibold tracking-tight text-[#1A1918]">
            {initialEntry ? 'Edit entry' : 'New ledger entry'}
          </h2>
          <div className="flex items-center gap-2">
            {!initialEntry && onSwitchToBatch && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onSwitchToBatch();
                }}
                className="text-xs font-medium text-[#1E6B4F] hover:bg-[#EDF7F2] px-2.5 py-1 rounded-lg transition-colors"
              >
                Add multiple
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-[#6B6862] hover:text-[#1A1918] hover:bg-[#F3F1EC] transition-colors"
              aria-label="Close modal"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {/* Type Switcher */}
          <div className="grid grid-cols-2 p-1 rounded-xl bg-[#F3F1EC] border border-[#E7E5E0]">
            {(['expense', 'income'] as const).map((option) => {
              const active = type === option;
              return (
                <button
                  key={option}
                  type="button"
                  onClick={() => handleTypeSwitch(option)}
                  className={`py-2 text-sm font-medium rounded-lg transition-all ${
                    active
                      ? option === 'expense'
                        ? 'bg-white text-[#1A1918] shadow-sm border border-[#E7E5E0]'
                        : 'bg-white text-[#1E6B4F] shadow-sm border border-[#E7E5E0]'
                      : 'text-[#6B6862] hover:text-[#1A1918]'
                  }`}
                >
                  {option === 'expense' ? 'Expense' : 'Income'}
                </button>
              );
            })}
          </div>

          {/* Amount + Date */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="tx-amount" className="block text-xs font-medium text-[#57544E] mb-1.5">
                Amount ({effectiveCurrency})
              </label>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#6B6862] font-medium select-none">
                  {symbol}
                </span>
                <input
                  id="tx-amount"
                  type="text"
                  inputMode="decimal"
                  autoFocus
                  placeholder="0.00"
                  value={amountStr}
                  onChange={(e) => setAmountStr(e.target.value)}
                  className="w-full pl-8 pr-3.5 py-2.5 rounded-xl border border-[#DFDCD5] bg-[#FAF9F7] text-[#1A1918] text-base font-semibold tabular-nums focus:outline-none focus:bg-white focus:border-[#1E6B4F] focus:ring-2 focus:ring-[#1E6B4F]/15 transition-all"
                  required
                />
              </div>
              {effectiveCurrency !== 'EUR' && (parseEurToCents(amountStr) ?? 0) > 0 && (
                <p className="mt-1 text-[11px] text-[#6B6862] tabular-nums">
                  ≈ {formatBaseMoney(Math.abs(toBaseEurMinor(parseEurToCents(amountStr) || 0)), 'EUR')} stored at live rate
                </p>
              )}
            </div>

            <div>
              <label htmlFor="tx-date" className="block text-xs font-medium text-[#57544E] mb-1.5">
                Date
              </label>
              <input
                id="tx-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#DFDCD5] bg-[#FAF9F7] text-[#1A1918] text-sm font-medium focus:outline-none focus:bg-white focus:border-[#1E6B4F] focus:ring-2 focus:ring-[#1E6B4F]/15 transition-all"
                required
              />
            </div>
          </div>

          {/* Merchant */}
          <div>
            <label htmlFor="tx-merchant" className="block text-xs font-medium text-[#57544E] mb-1.5">
              {type === 'expense' ? 'Merchant or description' : 'Source or description'}
            </label>
            <input
              id="tx-merchant"
              type="text"
              maxLength={120}
              placeholder={type === 'expense' ? 'e.g. Fresh Market, Metro Pass' : 'e.g. Monthly Salary, Invoice #104'}
              value={merchant}
              onChange={(e) => setMerchant(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#DFDCD5] bg-[#FAF9F7] text-[#1A1918] text-sm focus:outline-none focus:bg-white focus:border-[#1E6B4F] focus:ring-2 focus:ring-[#1E6B4F]/15 transition-all"
              required
            />
          </div>

          {/* Category + Payment Method */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="tx-category" className="block text-xs font-medium text-[#57544E] mb-1.5">
                Category
              </label>
              <select
                id="tx-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-[#DFDCD5] bg-[#FAF9F7] text-[#1A1918] text-sm focus:outline-none focus:bg-white focus:border-[#1E6B4F] focus:ring-2 focus:ring-[#1E6B4F]/15 transition-all"
              >
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="tx-method" className="block text-xs font-medium text-[#57544E] mb-1.5">
                Payment method
              </label>
              <select
                id="tx-method"
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-[#DFDCD5] bg-[#FAF9F7] text-[#1A1918] text-sm focus:outline-none focus:bg-white focus:border-[#1E6B4F] focus:ring-2 focus:ring-[#1E6B4F]/15 transition-all"
              >
                {methods.map((method) => (
                  <option key={method} value={method}>
                    {method}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Notes */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="tx-notes" className="text-xs font-medium text-[#57544E]">
                Notes <span className="text-[#9A958E] font-normal">(optional)</span>
              </label>
              <span className="text-[11px] text-[#9A958E] tabular-nums">{notes.length}/500</span>
            </div>
            <textarea
              id="tx-notes"
              rows={2}
              maxLength={500}
              placeholder="Add receipt detail, split context, or reference..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#DFDCD5] bg-[#FAF9F7] text-[#1A1918] text-sm resize-none focus:outline-none focus:bg-white focus:border-[#1E6B4F] focus:ring-2 focus:ring-[#1E6B4F]/15 transition-all"
            />
          </div>

          {budgetImpact && (
            <div
              role="alert"
              className={`flex items-start gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-medium border ${
                budgetImpact.level === 'over'
                  ? 'bg-[#FDF2F2] border-[#F5C6C6] text-[#991B1B]'
                  : 'bg-[#FFFBEB] border-[#F5DDA6] text-[#92400E]'
              }`}
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{budgetImpact.message}</span>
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

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#ECEAE4]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-[#57544E] hover:text-[#1A1918] hover:bg-[#F3F1EC] rounded-xl transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-[#1A1918] hover:bg-[#2F2D2B] disabled:opacity-60 rounded-xl transition-colors"
            >
              <Check className="w-4 h-4" />
              {saving ? 'Saving...' : initialEntry ? 'Save changes' : 'Add entry'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

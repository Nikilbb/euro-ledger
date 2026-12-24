import React, { useState } from 'react';
import { Download, Plus, Sparkles, X } from 'lucide-react';
import type { Transaction, UserPreferences } from '../types';
import {
  DEFAULT_EXPENSE_CATEGORIES,
  DEFAULT_INCOME_CATEGORIES,
  DEFAULT_PAYMENT_METHODS,
} from '../lib/constants';
import { downloadCsvFile, transactionsToCsv } from '../lib/csv';

interface SettingsViewProps {
  signedIn: boolean;
  preferences: UserPreferences;
  allTransactions: Transaction[];
  loadingSample: boolean;
  onUpdatePreferences: (next: Partial<Pick<UserPreferences, 'customExpenseCategories' | 'customIncomeCategories' | 'customPaymentMethods' | 'alertThresholdPct'>>) => Promise<void>;
  onLoadSample: () => void;
}

export function SettingsView({
  signedIn,
  preferences,
  allTransactions,
  loadingSample,
  onUpdatePreferences,
  onLoadSample,
}: SettingsViewProps) {
  const [newExpCat, setNewExpCat] = useState('');
  const [newIncCat, setNewIncCat] = useState('');
  const [newMethod, setNewMethod] = useState('');

  const addItem = async (
    field: 'customExpenseCategories' | 'customIncomeCategories' | 'customPaymentMethods',
    raw: string,
    defaults: readonly string[],
    current: string[],
    maxCount: number,
    clear: () => void
  ) => {
    const val = raw.trim().slice(0, 50);
    if (!val) return;
    const exists = [...defaults, ...current].some((item) => item.toLowerCase() === val.toLowerCase());
    if (exists || current.length >= maxCount) {
      clear();
      return;
    }
    await onUpdatePreferences({ [field]: [...current, val] });
    clear();
  };

  const removeItem = async (
    field: 'customExpenseCategories' | 'customIncomeCategories' | 'customPaymentMethods',
    current: string[],
    target: string
  ) => {
    await onUpdatePreferences({ [field]: current.filter((item) => item !== target) });
  };

  return (
    <div className="space-y-6 max-w-3xl">
      {/* Custom Categories */}
      <div className="ledger-card p-6 space-y-6">
        <div>
          <h2 className="text-base font-semibold text-[#1A1918]">Categories & payment methods</h2>
          <p className="text-xs text-[#6B6862] mt-0.5">
            Built-in European defaults are always available. Add your own below.
          </p>
        </div>

        {/* Expense categories */}
        <div className="space-y-2.5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#6B6862]">
            Expense categories
          </h3>
          <div className="flex flex-wrap gap-1.5">
            {DEFAULT_EXPENSE_CATEGORIES.map((c) => (
              <span
                key={c}
                className="px-2.5 py-1 rounded-full text-xs bg-[#F3F1EC] text-[#57544E]"
              >
                {c}
              </span>
            ))}
            {preferences.customExpenseCategories.map((c) => (
              <span
                key={c}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs bg-[#EDF7F2] text-[#1E6B4F] font-medium"
              >
                {c}
                <button
                  type="button"
                  onClick={() =>
                    void removeItem('customExpenseCategories', preferences.customExpenseCategories, c)
                  }
                  aria-label={`Remove ${c}`}
                  className="hover:text-[#991B1B]"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void addItem(
                'customExpenseCategories',
                newExpCat,
                DEFAULT_EXPENSE_CATEGORIES,
                preferences.customExpenseCategories,
                25,
                () => setNewExpCat('')
              );
            }}
            className="flex gap-2 max-w-sm"
          >
            <input
              type="text"
              maxLength={50}
              placeholder="Add expense category..."
              value={newExpCat}
              onChange={(e) => setNewExpCat(e.target.value)}
              className="flex-1 px-3 py-1.5 rounded-xl border border-[#DFDCD5] bg-[#FAF9F7] text-xs focus:outline-none focus:bg-white focus:border-[#1E6B4F]"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#1A1918] text-white text-xs font-medium"
            >
              <Plus className="w-3.5 h-3.5" /> Add
            </button>
          </form>
        </div>

        {/* Income categories */}
        <div className="space-y-2.5 pt-4 border-t border-[#ECEAE4]">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#6B6862]">
            Income categories
          </h3>
          <div className="flex flex-wrap gap-1.5">
            {DEFAULT_INCOME_CATEGORIES.map((c) => (
              <span
                key={c}
                className="px-2.5 py-1 rounded-full text-xs bg-[#F3F1EC] text-[#57544E]"
              >
                {c}
              </span>
            ))}
            {preferences.customIncomeCategories.map((c) => (
              <span
                key={c}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs bg-[#EDF7F2] text-[#1E6B4F] font-medium"
              >
                {c}
                <button
                  type="button"
                  onClick={() =>
                    void removeItem('customIncomeCategories', preferences.customIncomeCategories, c)
                  }
                  aria-label={`Remove ${c}`}
                  className="hover:text-[#991B1B]"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void addItem(
                'customIncomeCategories',
                newIncCat,
                DEFAULT_INCOME_CATEGORIES,
                preferences.customIncomeCategories,
                20,
                () => setNewIncCat('')
              );
            }}
            className="flex gap-2 max-w-sm"
          >
            <input
              type="text"
              maxLength={50}
              placeholder="Add income category..."
              value={newIncCat}
              onChange={(e) => setNewIncCat(e.target.value)}
              className="flex-1 px-3 py-1.5 rounded-xl border border-[#DFDCD5] bg-[#FAF9F7] text-xs focus:outline-none focus:bg-white focus:border-[#1E6B4F]"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#1A1918] text-white text-xs font-medium"
            >
              <Plus className="w-3.5 h-3.5" /> Add
            </button>
          </form>
        </div>

        {/* Payment methods */}
        <div className="space-y-2.5 pt-4 border-t border-[#ECEAE4]">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#6B6862]">
            Payment methods
          </h3>
          <div className="flex flex-wrap gap-1.5">
            {DEFAULT_PAYMENT_METHODS.map((m) => (
              <span
                key={m}
                className="px-2.5 py-1 rounded-full text-xs bg-[#F3F1EC] text-[#57544E]"
              >
                {m}
              </span>
            ))}
            {preferences.customPaymentMethods.map((m) => (
              <span
                key={m}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs bg-[#EDF7F2] text-[#1E6B4F] font-medium"
              >
                {m}
                <button
                  type="button"
                  onClick={() =>
                    void removeItem('customPaymentMethods', preferences.customPaymentMethods, m)
                  }
                  aria-label={`Remove ${m}`}
                  className="hover:text-[#991B1B]"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void addItem(
                'customPaymentMethods',
                newMethod,
                DEFAULT_PAYMENT_METHODS,
                preferences.customPaymentMethods,
                20,
                () => setNewMethod('')
              );
            }}
            className="flex gap-2 max-w-sm"
          >
            <input
              type="text"
              maxLength={50}
              placeholder="Add payment method (e.g. Revolut, PayPal)..."
              value={newMethod}
              onChange={(e) => setNewMethod(e.target.value)}
              className="flex-1 px-3 py-1.5 rounded-xl border border-[#DFDCD5] bg-[#FAF9F7] text-xs focus:outline-none focus:bg-white focus:border-[#1E6B4F]"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#1A1918] text-white text-xs font-medium"
            >
              <Plus className="w-3.5 h-3.5" /> Add
            </button>
          </form>
        </div>
      </div>

      {/* Data Tools */}
      <div className="ledger-card p-6 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-[#1A1918]">Your data</h2>
          <p className="text-xs text-[#6B6862] mt-0.5">
            Currency is set to Euro (€). Export your complete history anytime as CSV.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={allTransactions.length === 0}
            onClick={() => downloadCsvFile('euro-ledger-all.csv', transactionsToCsv(allTransactions))}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-[#1A1918] bg-white border border-[#DFDCD5] hover:bg-[#FAF9F7] disabled:opacity-45 rounded-xl transition-colors"
          >
            <Download className="w-4 h-4" />
            Export all entries ({allTransactions.length})
          </button>

          {signedIn && (
            <button
              type="button"
              disabled={loadingSample}
              onClick={onLoadSample}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-[#1E6B4F] bg-[#EDF7F2] hover:bg-[#DFEFE6] disabled:opacity-60 rounded-xl transition-colors"
            >
              <Sparkles className="w-4 h-4" />
              {loadingSample ? 'Adding sample...' : 'Add sample Euro month'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

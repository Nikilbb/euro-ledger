import React, { useState } from 'react';
import { Check, Download, Globe, Plus, RefreshCw, Sparkles, X } from 'lucide-react';
import type { Transaction, UserPreferences } from '../types';
import {
  DEFAULT_EXPENSE_CATEGORIES,
  DEFAULT_INCOME_CATEGORIES,
  DEFAULT_PAYMENT_METHODS,
} from '../lib/constants';
import { downloadCsvFile, transactionsToCsv } from '../lib/csv';
import {
  formatMoney,
  getCurrencyName,
  isValidCurrencyCode,
  POPULAR_CURRENCIES,
} from '../lib/currency';
import { useCurrency } from '../lib/CurrencyContext';
import { formatFxRateDisplay } from '../lib/fx';

interface SettingsViewProps {
  signedIn: boolean;
  preferences: UserPreferences;
  allTransactions: Transaction[];
  loadingSample: boolean;
  onUpdatePreferences: (
    next: Partial<
      Pick<
        UserPreferences,
        | 'customExpenseCategories'
        | 'customIncomeCategories'
        | 'customPaymentMethods'
        | 'alertThresholdPct'
        | 'currency'
      >
    >
  ) => Promise<void>;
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
  const { currency, effectiveCurrency, symbol, name, rate, rateStatus, rateUpdatedAt, rateSource, refreshRates } = useCurrency();
  const [newExpCat, setNewExpCat] = useState('');
  const [newIncCat, setNewIncCat] = useState('');
  const [newMethod, setNewMethod] = useState('');
  const [customCode, setCustomCode] = useState('');
  const [currencyError, setCurrencyError] = useState<string | null>(null);

  const handleSelectCurrency = async (code: string) => {
    setCurrencyError(null);
    const upper = code.trim().toUpperCase();
    if (!isValidCurrencyCode(upper)) {
      setCurrencyError('Enter a valid 3-letter ISO currency code (e.g. EUR, INR, USD, GBP, JPY).');
      return;
    }
    await onUpdatePreferences({ currency: upper });
    setCustomCode('');
  };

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
      {/* Currency Selector */}
      <div className="ledger-card p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Globe className="w-5 h-5 text-[#1E6B4F] mt-0.5 shrink-0" />
            <div>
              <h2 className="text-base font-semibold text-[#1A1918]">Display currency</h2>
              <p className="text-xs text-[#6B6862] mt-0.5">
                Switch between any currency worldwide with live market exchange-rate conversion. Your saved records remain safely in EUR so switching back never loses precision.
              </p>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-[#EDF7F2] text-[#1E6B4F] tabular-nums whitespace-nowrap">
            {symbol} · {currency}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <div>
            <label htmlFor="settings-currency-select" className="block text-xs font-medium text-[#57544E] mb-1">
              Popular currencies
            </label>
            <select
              id="settings-currency-select"
              value={POPULAR_CURRENCIES.some((c) => c.code === currency) ? currency : ''}
              onChange={(e) => {
                if (e.target.value) void handleSelectCurrency(e.target.value);
              }}
              className="w-full px-3 py-2 rounded-xl border border-[#DFDCD5] bg-[#FAF9F7] text-sm font-medium text-[#1A1918] focus:outline-none focus:bg-white focus:border-[#1E6B4F]"
            >
              {!POPULAR_CURRENCIES.some((c) => c.code === currency) && (
                <option value="">
                  {currency} — {name} (custom)
                </option>
              )}
              {POPULAR_CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} — {c.name} {c.symbol ? `(${c.symbol})` : ''}
                </option>
              ))}
            </select>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSelectCurrency(customCode);
            }}
          >
            <label htmlFor="settings-currency-custom" className="block text-xs font-medium text-[#57544E] mb-1">
              Or any 3-letter ISO code
            </label>
            <div className="flex gap-2">
              <input
                id="settings-currency-custom"
                type="text"
                maxLength={3}
                placeholder="e.g. CHF, VND, MAD"
                value={customCode}
                onChange={(e) => {
                  setCurrencyError(null);
                  setCustomCode(e.target.value.toUpperCase());
                }}
                className="flex-1 px-3 py-2 rounded-xl border border-[#DFDCD5] bg-[#FAF9F7] text-sm font-medium uppercase tracking-wider focus:outline-none focus:bg-white focus:border-[#1E6B4F]"
              />
              <button
                type="submit"
                disabled={customCode.trim().length !== 3}
                className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-[#1A1918] disabled:opacity-45 text-white text-xs font-medium"
              >
                <Check className="w-3.5 h-3.5" /> Apply
              </button>
            </div>
          </form>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#6B6862] tabular-nums">
          <span>
            {currency !== 'EUR' ? (
              rateStatus === 'error' ? (
                'Live exchange rate unavailable — showing base EUR values.'
              ) : rateStatus === 'loading' ? (
                'Fetching live market rate…'
              ) : (
                <>
                  Live rate: <strong className="text-[#1A1918]">1 EUR = {formatFxRateDisplay(rate)} {effectiveCurrency}</strong>
                  {rateUpdatedAt ? ` · ${rateUpdatedAt}` : ''}
                  {rateSource ? ` (${rateSource})` : ''}
                </>
              )
            ) : (
              <>
                Base currency preview: <strong className="text-[#1A1918]">{getCurrencyName(currency)}</strong> —{' '}
                <strong className="text-[#1A1918]">{formatMoney(100000, currency)}</strong>
              </>
            )}
          </span>
          {currency !== 'EUR' && (
            <button
              type="button"
              onClick={refreshRates}
              className="inline-flex items-center gap-1 font-medium text-[#1E6B4F] hover:underline"
            >
              <RefreshCw className="w-3 h-3" />
              Refresh rate
            </button>
          )}
        </div>

        {currencyError && (
          <div
            role="alert"
            className="px-3.5 py-2 rounded-xl bg-[#FDF2F2] border border-[#F5C6C6] text-xs font-medium text-[#991B1B]"
          >
            {currencyError}
          </div>
        )}
      </div>

      {/* Custom Categories */}
      <div className="ledger-card p-6 space-y-6">
        <div>
          <h2 className="text-base font-semibold text-[#1A1918]">Categories & payment methods</h2>
          <p className="text-xs text-[#6B6862] mt-0.5">
            Built-in defaults are always available. Add your own below.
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
            Active currency: {name} ({symbol} · {currency}). Export your complete history anytime as CSV.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={allTransactions.length === 0}
            onClick={() =>
              downloadCsvFile(
                `euro-ledger-all-${currency.toLowerCase()}.csv`,
                transactionsToCsv(allTransactions, effectiveCurrency, rate)
              )
            }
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
              {loadingSample ? 'Adding sample...' : `Add sample ${currency} month`}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

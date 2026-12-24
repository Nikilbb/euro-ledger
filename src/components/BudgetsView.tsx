import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Plus, Trash2, Copy } from 'lucide-react';
import type { Budget, BudgetStatus } from '../types';
import { getCategoryColor, OVERALL_BUDGET_KEY } from '../lib/constants';
import { useCurrency } from '../lib/CurrencyContext';
import { formatMonthLabel, parseEurToCents } from '../lib/format';

interface BudgetsViewProps {
  month: string;
  expenseCategories: string[];
  budgets: Budget[];
  overallBudget: BudgetStatus | null;
  budgetStatuses: BudgetStatus[];
  alertThresholdPct: number;
  monthExpenseTotal: number;
  onSaveBudget: (category: string, limitCents: number, scopeMonth: string) => Promise<void>;
  onDeleteBudget: (budget: Budget) => Promise<void>;
  onUpdateThreshold: (pct: number) => Promise<void>;
}

export function BudgetsView({
  month,
  expenseCategories,
  budgets,
  overallBudget,
  budgetStatuses,
  alertThresholdPct,
  monthExpenseTotal,
  onSaveBudget,
  onDeleteBudget,
  onUpdateThreshold,
}: BudgetsViewProps) {
  const { effectiveCurrency, symbol, rate, format: formatMoney, formatInput: centsToInput, toBaseEurMinor } = useCurrency();
  const [overallInput, setOverallInput] = useState(
    overallBudget ? centsToInput(overallBudget.limitCents) : ''
  );
  const [overallScope, setOverallScope] = useState<'default' | 'month'>('default');
  const [savingOverall, setSavingOverall] = useState(false);

  const [newCategory, setNewCategory] = useState(expenseCategories[0] || 'Groceries');
  const [newLimit, setNewLimit] = useState('');
  const [newScope, setNewScope] = useState<'default' | 'month'>('default');
  const [savingNew, setSavingNew] = useState(false);
  const [editingCat, setEditingCat] = useState<string | null>(null);
  const [editVal, setEditVal] = useState('');
  const [editInitialVal, setEditInitialVal] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  // Sync overall input when overall budget or live FX rate changes
  React.useEffect(() => {
    if (overallBudget) setOverallInput(centsToInput(overallBudget.limitCents));
    else setOverallInput('');
  }, [overallBudget?.limitCents, month, effectiveCurrency, rate]);

  const unbudgetedCategories = useMemo(() => {
    const active = new Set(budgetStatuses.map((b) => b.category));
    return expenseCategories.filter((c) => !active.has(c));
  }, [expenseCategories, budgetStatuses]);

  React.useEffect(() => {
    if (unbudgetedCategories.length > 0 && !unbudgetedCategories.includes(newCategory)) {
      setNewCategory(unbudgetedCategories[0]);
    }
  }, [unbudgetedCategories, newCategory]);

  const findBudgetDoc = (category: string, sourceMonth: string): Budget | undefined => {
    return budgets.find((b) => b.category === category && b.month === sourceMonth);
  };

  const handleSaveOverall = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const cents = parseEurToCents(overallInput);
    if (!cents || cents <= 0) {
      setFormError(`Enter a valid overall monthly limit above ${symbol}0.`);
      return;
    }
    const baseCents = overallBudget && overallInput.trim() === centsToInput(overallBudget.limitCents).trim() ? overallBudget.limitCents : toBaseEurMinor(cents);
    setSavingOverall(true);
    try {
      await onSaveBudget(OVERALL_BUDGET_KEY, baseCents, overallScope === 'month' ? month : 'default');
    } finally {
      setSavingOverall(false);
    }
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const cents = parseEurToCents(newLimit);
    if (!cents || cents <= 0) {
      setFormError(`Enter a valid category budget above ${symbol}0.`);
      return;
    }
    setSavingNew(true);
    try {
      await onSaveBudget(newCategory, toBaseEurMinor(cents), newScope === 'month' ? month : 'default');
      setNewLimit('');
    } finally {
      setSavingNew(false);
    }
  };

  const handleSaveInline = async (status: BudgetStatus) => {
    setFormError(null);
    const cents = parseEurToCents(editVal);
    if (!cents || cents <= 0) {
      setFormError(`Enter a valid limit above ${symbol}0.`);
      return;
    }
    const baseCents = editInitialVal !== null && editVal.trim() === editInitialVal.trim() ? status.limitCents : toBaseEurMinor(cents);
    await onSaveBudget(status.category, baseCents, status.monthSource);
    setEditingCat(null);
  };

  const totalCategoryAllocated = useMemo(
    () => budgetStatuses.reduce((acc, b) => acc + b.limitCents, 0),
    [budgetStatuses]
  );

  return (
    <div className="space-y-6">
      {/* Overall monthly budget card */}
      <div className="ledger-card p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-[#1A1918]">Overall monthly limit</h2>
            <p className="text-xs text-[#6B6862] mt-0.5">
              Track total expenses across all categories in {formatMonthLabel(month)}.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs text-[#57544E]">
            <span>Alert threshold:</span>
            <select
              value={alertThresholdPct}
              onChange={(e) => void onUpdateThreshold(Number(e.target.value))}
              aria-label="Budget alert threshold"
              className="px-2.5 py-1.5 rounded-lg border border-[#DFDCD5] bg-[#FAF9F7] font-medium text-[#1A1918] focus:outline-none focus:border-[#1E6B4F]"
            >
              {[70, 75, 80, 85, 90].map((pct) => (
                <option key={pct} value={pct}>
                  {pct}% of limit
                </option>
              ))}
            </select>
          </div>
        </div>

        <form onSubmit={handleSaveOverall} className="mt-5 flex flex-wrap items-end gap-3">
          <div className="flex-1 min-w-[180px] max-w-xs">
            <label htmlFor="overall-limit" className="block text-xs font-medium text-[#57544E] mb-1">
              Limit ({effectiveCurrency})
            </label>
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#6B6862] font-medium">
                {symbol}
              </span>
              <input
                id="overall-limit"
                type="text"
                inputMode="decimal"
                placeholder="2000.00"
                value={overallInput}
                onChange={(e) => setOverallInput(e.target.value)}
                className="w-full pl-8 pr-3.5 py-2 rounded-xl border border-[#DFDCD5] bg-[#FAF9F7] text-sm font-semibold tabular-nums focus:outline-none focus:bg-white focus:border-[#1E6B4F]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="overall-scope" className="block text-xs font-medium text-[#57544E] mb-1">
              Applies to
            </label>
            <select
              id="overall-scope"
              value={overallScope}
              onChange={(e) => setOverallScope(e.target.value as 'default' | 'month')}
              className="px-3 py-2 rounded-xl border border-[#DFDCD5] bg-[#FAF9F7] text-xs font-medium text-[#1A1918] focus:outline-none focus:border-[#1E6B4F]"
            >
              <option value="default">Every month (default)</option>
              <option value="month">{formatMonthLabel(month)} only</option>
            </select>
          </div>

          <button
            type="submit"
            disabled={savingOverall}
            className="px-4 py-2 text-sm font-medium text-white bg-[#1A1918] hover:bg-[#2F2D2B] disabled:opacity-60 rounded-xl transition-colors"
          >
            {savingOverall ? 'Saving...' : 'Save limit'}
          </button>

          {overallBudget && (
            <button
              type="button"
              onClick={() => {
                const doc = findBudgetDoc(OVERALL_BUDGET_KEY, overallBudget.monthSource);
                if (doc) void onDeleteBudget(doc);
              }}
              className="p-2 rounded-xl text-[#8C8880] hover:text-[#B91C1C] hover:bg-[#FDF2F2] transition-colors"
              aria-label="Remove overall monthly limit"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </form>

        {overallBudget && (
          <div className="mt-6 pt-5 border-t border-[#ECEAE4] space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <div className="flex items-center gap-2">
                {overallBudget.level === 'over' ? (
                  <AlertTriangle className="w-4 h-4 text-[#B91C1C]" />
                ) : overallBudget.level === 'warning' ? (
                  <AlertTriangle className="w-4 h-4 text-[#B45309]" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 text-[#1E6B4F]" />
                )}
                <span className="font-semibold text-[#1A1918] tabular-nums">
                  {formatMoney(monthExpenseTotal)}{' '}
                  <span className="font-normal text-[#6B6862]">
                    spent of {formatMoney(overallBudget.limitCents)}
                  </span>
                </span>
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-[#F3F1EC] text-[#6B6862]">
                  {overallBudget.monthSource === 'default' ? 'Monthly default' : formatMonthLabel(overallBudget.monthSource)}
                </span>
              </div>
              <span
                className={`text-xs font-semibold tabular-nums ${
                  overallBudget.level === 'over'
                    ? 'text-[#B91C1C]'
                    : overallBudget.level === 'warning'
                    ? 'text-[#B45309]'
                    : 'text-[#1E6B4F]'
                }`}
              >
                {overallBudget.level === 'over'
                  ? `Over by ${formatMoney(Math.abs(overallBudget.remainingCents))} (${overallBudget.pct}%)`
                  : `${formatMoney(overallBudget.remainingCents)} remaining (${overallBudget.pct}%)`}
              </span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-[#EFECE6] overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${
                  overallBudget.level === 'over'
                    ? 'bg-[#B91C1C]'
                    : overallBudget.level === 'warning'
                    ? 'bg-[#B45309]'
                    : 'bg-[#1E6B4F]'
                }`}
                style={{ width: `${Math.min(100, overallBudget.pct)}%` }}
              />
            </div>
            {totalCategoryAllocated > 0 && (
              <p className="text-[11px] text-[#6B6862] tabular-nums">
                Category budgets sum to {formatMoney(totalCategoryAllocated)}
                {totalCategoryAllocated > overallBudget.limitCents
                  ? ` (${formatMoney(totalCategoryAllocated - overallBudget.limitCents)} above overall limit)`
                  : ''}.
              </p>
            )}
          </div>
        )}
      </div>

      {/* Add Category Budget */}
      <div className="ledger-card p-6">
        <div className="mb-4">
          <h2 className="text-base font-semibold text-[#1A1918]">Category budgets</h2>
          <p className="text-xs text-[#6B6862] mt-0.5">
            Set spending caps by category and get alerted when you reach {alertThresholdPct}% or exceed them.
          </p>
        </div>

        <form onSubmit={handleAddCategory} className="flex flex-wrap items-end gap-3 pb-5 border-b border-[#ECEAE4]">
          <div className="min-w-[180px] flex-1">
            <label htmlFor="cat-budget-select" className="block text-xs font-medium text-[#57544E] mb-1">
              Category
            </label>
            <select
              id="cat-budget-select"
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#DFDCD5] bg-[#FAF9F7] text-sm text-[#1A1918] focus:outline-none focus:border-[#1E6B4F]"
            >
              {(unbudgetedCategories.length > 0 ? unbudgetedCategories : expenseCategories).map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="w-36">
            <label htmlFor="cat-budget-limit" className="block text-xs font-medium text-[#57544E] mb-1">
              Limit ({effectiveCurrency})
            </label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[#6B6862] text-sm">{symbol}</span>
              <input
                id="cat-budget-limit"
                type="text"
                inputMode="decimal"
                placeholder="250.00"
                value={newLimit}
                onChange={(e) => setNewLimit(e.target.value)}
                className="w-full pl-7 pr-3 py-2 rounded-xl border border-[#DFDCD5] bg-[#FAF9F7] text-sm font-semibold tabular-nums focus:outline-none focus:bg-white focus:border-[#1E6B4F]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="cat-budget-scope" className="block text-xs font-medium text-[#57544E] mb-1">
              Applies to
            </label>
            <select
              id="cat-budget-scope"
              value={newScope}
              onChange={(e) => setNewScope(e.target.value as 'default' | 'month')}
              className="px-3 py-2 rounded-xl border border-[#DFDCD5] bg-[#FAF9F7] text-xs font-medium text-[#1A1918] focus:outline-none focus:border-[#1E6B4F]"
            >
              <option value="default">Every month</option>
              <option value="month">{formatMonthLabel(month)} only</option>
            </select>
          </div>

          <button
            type="submit"
            disabled={savingNew}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#1A1918] hover:bg-[#2F2D2B] disabled:opacity-60 rounded-xl transition-colors"
          >
            <Plus className="w-4 h-4" />
            {savingNew ? 'Saving...' : 'Set limit'}
          </button>
        </form>

        {formError && (
          <div
            role="alert"
            className="mt-4 px-3.5 py-2.5 rounded-xl bg-[#FDF2F2] border border-[#F5C6C6] text-xs font-medium text-[#991B1B]"
          >
            {formError}
          </div>
        )}

        {/* Active category budget rows */}
        {budgetStatuses.length === 0 ? (
          <div className="py-10 text-center text-xs text-[#6B6862]">
            No category budgets configured yet. Add one above to track category spending alerts.
          </div>
        ) : (
          <div className="divide-y divide-[#F0EEEA] mt-2">
            {budgetStatuses.map((b) => {
              const doc = findBudgetDoc(b.category, b.monthSource);
              const isEditing = editingCat === b.category;
              return (
                <div key={b.category} className="py-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: getCategoryColor(b.category) }}
                      />
                      <span className="text-sm font-semibold text-[#1A1918]">{b.category}</span>
                      <span
                        className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${
                          b.level === 'over'
                            ? 'bg-[#FDF2F2] text-[#B91C1C]'
                            : b.level === 'warning'
                            ? 'bg-[#FFFBEB] text-[#B45309]'
                            : 'bg-[#EDF7F2] text-[#1E6B4F]'
                        }`}
                      >
                        {b.level === 'over'
                          ? 'Over budget'
                          : b.level === 'warning'
                          ? 'Approaching limit'
                          : 'On track'}
                      </span>
                      <span className="text-[11px] text-[#9A958E] hidden sm:inline">
                        {b.monthSource === 'default' ? 'Default' : `${formatMonthLabel(b.monthSource)} override`}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 text-xs tabular-nums">
                      {isEditing ? (
                        <div className="flex items-center gap-1.5">
                          <span className="text-[#6B6862]">{symbol}</span>
                          <input
                            type="text"
                            inputMode="decimal"
                            autoFocus
                            value={editVal}
                            onChange={(e) => setEditVal(e.target.value)}
                            className="w-24 px-2 py-1 rounded-lg border border-[#1E6B4F] bg-white text-xs font-semibold focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => void handleSaveInline(b)}
                            className="px-2 py-1 rounded-lg bg-[#1A1918] text-white font-medium"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingCat(null)}
                            className="px-2 py-1 rounded-lg text-[#6B6862] hover:bg-[#F3F1EC]"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <>
                          <span className="font-semibold text-[#1A1918]">{formatMoney(b.spentCents)}</span>
                          <span className="text-[#9A958E]">/ {formatMoney(b.limitCents)}</span>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingCat(b.category);
                              const pre = centsToInput(b.limitCents); setEditVal(pre); setEditInitialVal(pre);
                            }}
                            className="ml-1 px-2 py-1 rounded-lg text-[#57544E] hover:text-[#1A1918] hover:bg-[#F3F1EC] font-medium"
                          >
                            Edit
                          </button>
                          {b.monthSource === 'default' && (
                            <button
                              type="button"
                              title={`Override limit for ${formatMonthLabel(month)} only`}
                              onClick={() => void onSaveBudget(b.category, b.limitCents, month)}
                              className="p-1.5 rounded-lg text-[#8C8880] hover:text-[#1A1918] hover:bg-[#F3F1EC]"
                              aria-label={`Override ${b.category} for this month`}
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {doc && (
                            <button
                              type="button"
                              onClick={() => void onDeleteBudget(doc)}
                              className="p-1.5 rounded-lg text-[#8C8880] hover:text-[#B91C1C] hover:bg-[#FDF2F2]"
                              aria-label={`Remove ${b.category} budget`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="h-2 w-full rounded-full bg-[#EFECE6] overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          b.level === 'over'
                            ? 'bg-[#B91C1C]'
                            : b.level === 'warning'
                            ? 'bg-[#B45309]'
                            : 'bg-[#1E6B4F]'
                        }`}
                        style={{ width: `${Math.min(100, b.pct)}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-[#6B6862] tabular-nums">
                      <span>{b.pct}% used</span>
                      <span>
                        {b.remainingCents >= 0
                          ? `${formatMoney(b.remainingCents)} left`
                          : `Exceeded by ${formatMoney(Math.abs(b.remainingCents))}`}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

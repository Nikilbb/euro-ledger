import React, { useMemo } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Camera,
  Plus,
  Sparkles,
  Upload,
} from 'lucide-react';
import type { BudgetStatus, Transaction } from '../types';
import { getCategoryColor, OVERALL_BUDGET_KEY } from '../lib/constants';
import { useCurrency } from '../lib/CurrencyContext';
import {
  formatMonthLabel,
  formatShortDate,
  formatShortMonth,
  getDaysInMonth,
  getLastNMonths,
} from '../lib/format';

interface OverviewViewProps {
  month: string;
  signedIn: boolean;
  allTransactions: Transaction[];
  monthTransactions: Transaction[];
  budgetStatuses: BudgetStatus[];
  overallBudget: BudgetStatus | null;
  alertThresholdPct: number;
  loadingSample: boolean;
  onAddEntry: () => void;
  onOpenImport: () => void;
  onScanReceipts: () => void;
  onGoToTab: (tab: 'ledger' | 'budgets') => void;
  onLoadSample: () => void;
}

export function OverviewView({
  month,
  signedIn,
  allTransactions,
  monthTransactions,
  budgetStatuses,
  overallBudget,
  alertThresholdPct,
  loadingSample,
  onAddEntry,
  onOpenImport,
  onScanReceipts,
  onGoToTab,
  onLoadSample,
}: OverviewViewProps) {
  const { format: formatMoney, formatSigned: formatMoneySigned, formatCompact: formatMoneyCompact, symbol } = useCurrency();
  const summary = useMemo(() => {
    let income = 0;
    let expense = 0;
    const catTotals = new Map<string, number>();
    const methodTotals = new Map<string, number>();

    for (const tx of monthTransactions) {
      if (tx.type === 'income') {
        income += tx.amountCents;
      } else {
        expense += tx.amountCents;
        catTotals.set(tx.category, (catTotals.get(tx.category) || 0) + tx.amountCents);
        methodTotals.set(tx.paymentMethod, (methodTotals.get(tx.paymentMethod) || 0) + tx.amountCents);
      }
    }

    const categories = Array.from(catTotals.entries())
      .map(([name, cents]) => ({
        name,
        cents,
        value: Number((cents / 100).toFixed(2)),
        pct: expense > 0 ? Math.round((cents / expense) * 100) : 0,
        color: getCategoryColor(name),
      }))
      .sort((a, b) => b.cents - a.cents);

    const methods = Array.from(methodTotals.entries())
      .map(([name, cents]) => ({
        name,
        cents,
        pct: expense > 0 ? Math.round((cents / expense) * 100) : 0,
      }))
      .sort((a, b) => b.cents - a.cents);

    return { income, expense, net: income - expense, categories, methods };
  }, [monthTransactions]);

  const alertBudgets = useMemo(() => {
    const flagged: BudgetStatus[] = [];
    if (overallBudget && overallBudget.level !== 'ok') flagged.push(overallBudget);
    for (const b of budgetStatuses) {
      if (b.level !== 'ok') flagged.push(b);
    }
    return flagged.sort((a, b) => b.pct - a.pct);
  }, [overallBudget, budgetStatuses]);

  const dailySeries = useMemo(() => {
    const days = getDaysInMonth(month);
    const perDay = new Array<number>(days).fill(0);
    for (const tx of monthTransactions) {
      if (tx.type === 'expense') {
        const day = Number(tx.date.slice(8, 10));
        if (day >= 1 && day <= days) perDay[day - 1] += tx.amountCents;
      }
    }
    let cumulative = 0;
    const targetDaily = overallBudget ? overallBudget.limitCents / days : 0;
    return perDay.map((cents, idx) => {
      cumulative += cents;
      return {
        day: String(idx + 1),
        spend: Number((cumulative / 100).toFixed(2)),
        daily: Number((cents / 100).toFixed(2)),
        pace: targetDaily > 0 ? Number(((targetDaily * (idx + 1)) / 100).toFixed(2)) : undefined,
      };
    });
  }, [month, monthTransactions, overallBudget]);

  const sixMonthSeries = useMemo(() => {
    const months = getLastNMonths(month, 6);
    const map = new Map<string, { income: number; expense: number }>();
    for (const m of months) map.set(m, { income: 0, expense: 0 });
    for (const tx of allTransactions) {
      const bucket = map.get(tx.month);
      if (!bucket) continue;
      if (tx.type === 'income') bucket.income += tx.amountCents;
      else bucket.expense += tx.amountCents;
    }
    return months.map((m) => {
      const b = map.get(m)!;
      return {
        month: formatShortMonth(m),
        income: Number((b.income / 100).toFixed(2)),
        expense: Number((b.expense / 100).toFixed(2)),
      };
    });
  }, [month, allTransactions]);

  const recentEntries = useMemo(
    () =>
      [...monthTransactions]
        .sort((a, b) => (a.date === b.date ? b.amountCents - a.amountCents : b.date.localeCompare(a.date)))
        .slice(0, 6),
    [monthTransactions]
  );

  const savingsRate =
    summary.income > 0 ? Math.round(((summary.income - summary.expense) / summary.income) * 100) : null;

  return (
    <div className="space-y-6">
      {/* Budget Alerts Banner */}
      {alertBudgets.length > 0 && (
        <div
          role="alert"
          className={`ledger-card px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 border ${
            alertBudgets.some((b) => b.level === 'over')
              ? 'bg-[#FDF2F2] border-[#F2CACA]'
              : 'bg-[#FFFBEB] border-[#F3DEA8]'
          }`}
        >
          <div className="flex items-start gap-3">
            <AlertTriangle
              className={`w-4 h-4 mt-0.5 shrink-0 ${
                alertBudgets.some((b) => b.level === 'over') ? 'text-[#B91C1C]' : 'text-[#B45309]'
              }`}
            />
            <div className="text-xs sm:text-sm">
              <span className="font-semibold text-[#1A1918]">
                {alertBudgets.length === 1
                  ? '1 budget needs attention'
                  : `${alertBudgets.length} budgets need attention`}
                :
              </span>{' '}
              <span className="text-[#43413C]">
                {alertBudgets
                  .slice(0, 3)
                  .map((b) => {
                    const name = b.category === OVERALL_BUDGET_KEY ? 'Monthly total' : b.category;
                    return b.level === 'over'
                      ? `${name} over by ${formatMoney(b.spentCents - b.limitCents)}`
                      : `${name} at ${b.pct}%`;
                  })
                  .join(' · ')}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onGoToTab('budgets')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#1A1918] hover:underline"
          >
            Review budgets
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="ledger-card p-5">
          <div className="text-xs font-medium uppercase tracking-wider text-[#6B6862]">
            Net cashflow
          </div>
          <div
            className={`mt-2 font-display text-4xl leading-none tracking-tight tabular-nums ${
              summary.net < 0 ? 'text-[#991B1B]' : 'text-[#1A1918]'
            }`}
          >
            {formatMoneySigned(summary.net)}
          </div>
          <div className="mt-2.5 text-xs text-[#6B6862]">
            {savingsRate !== null
              ? `${savingsRate}% saved of ${formatMonthLabel(month).split(' ')[0]} income`
              : `Balance for ${formatMonthLabel(month)}`}
          </div>
        </div>

        <div className="ledger-card p-5">
          <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wider text-[#6B6862]">
            <span>Income</span>
            <ArrowUpRight className="w-4 h-4 text-[#1E6B4F]" />
          </div>
          <div className="mt-2 font-display text-4xl leading-none tracking-tight text-[#1E6B4F] tabular-nums">
            {formatMoney(summary.income)}
          </div>
          <div className="mt-2.5 text-xs text-[#6B6862]">
            {monthTransactions.filter((t) => t.type === 'income').length} deposit
            {monthTransactions.filter((t) => t.type === 'income').length === 1 ? '' : 's'}
          </div>
        </div>

        <div className="ledger-card p-5">
          <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wider text-[#6B6862]">
            <span>Expenses</span>
            <ArrowDownRight className="w-4 h-4 text-[#B91C1C]" />
          </div>
          <div className="mt-2 font-display text-4xl leading-none tracking-tight text-[#1A1918] tabular-nums">
            {formatMoney(summary.expense)}
          </div>
          <div className="mt-2.5 text-xs text-[#6B6862]">
            {monthTransactions.filter((t) => t.type === 'expense').length} expense
            {monthTransactions.filter((t) => t.type === 'expense').length === 1 ? '' : 's'}
          </div>
        </div>

        <div className="ledger-card p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wider text-[#6B6862]">
            <span>Monthly budget</span>
            {overallBudget && (
              <span
                className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                  overallBudget.level === 'over'
                    ? 'bg-[#FDF2F2] text-[#B91C1C]'
                    : overallBudget.level === 'warning'
                    ? 'bg-[#FFFBEB] text-[#B45309]'
                    : 'bg-[#EDF7F2] text-[#1E6B4F]'
                }`}
              >
                {overallBudget.pct}%
              </span>
            )}
          </div>
          {overallBudget ? (
            <>
              <div
                className={`mt-2 font-display text-4xl leading-none tracking-tight tabular-nums ${
                  overallBudget.remainingCents < 0 ? 'text-[#B91C1C]' : 'text-[#1A1918]'
                }`}
              >
                {overallBudget.remainingCents >= 0
                  ? formatMoney(overallBudget.remainingCents)
                  : `-${formatMoney(Math.abs(overallBudget.remainingCents))}`}
              </div>
              <div className="mt-3 space-y-1.5">
                <div className="h-1.5 w-full rounded-full bg-[#EFECE6] overflow-hidden">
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
                <div className="text-[11px] text-[#6B6862] tabular-nums">
                  {overallBudget.remainingCents >= 0 ? 'left of' : 'over'} {formatMoney(overallBudget.limitCents)} limit
                </div>
              </div>
            </>
          ) : (
            <div className="mt-2">
              <div className="text-sm text-[#6B6862]">No monthly limit yet.</div>
              <button
                type="button"
                onClick={() => onGoToTab('budgets')}
                className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-[#1E6B4F] hover:underline"
              >
                Set budget
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Empty state quick-start card when month has no transactions */}
      {monthTransactions.length === 0 && (
        <div className="ledger-card p-8 sm:p-10 text-center">
          <h3 className="font-display text-3xl text-[#1A1918]">
            A quiet ledger for {formatMonthLabel(month)}
          </h3>
          <p className="text-sm text-[#6B6862] mt-2 max-w-md mx-auto">
            {signedIn
              ? 'Log your first expense or income entry, scan multiple receipt photos, import a CSV bank statement, or load a sample month.'
              : 'Browse the ledger anytime, and sign in with Google when you add entries, scan receipts, set a budget, or import a CSV.'}
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onAddEntry}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#1A1918] hover:bg-[#2F2D2B] rounded-xl transition-colors"
            >
              <Plus className="w-4 h-4" />
              Add first entry
            </button>
            <button
              type="button"
              onClick={onScanReceipts}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-[#1E6B4F] bg-[#EDF7F2] border border-[#C8E4D5] hover:bg-[#DFEFE6] rounded-xl transition-colors"
            >
              <Camera className="w-4 h-4" />
              Scan receipts
            </button>
            <button
              type="button"
              onClick={onOpenImport}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-[#1A1918] bg-white border border-[#DFDCD5] hover:bg-[#FAF9F7] rounded-xl transition-colors"
            >
              <Upload className="w-4 h-4" />
              Import CSV
            </button>
            {signedIn && (
              <button
                type="button"
                onClick={onLoadSample}
                disabled={loadingSample}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-[#1E6B4F] bg-[#EDF7F2] hover:bg-[#DFEFE6] disabled:opacity-60 rounded-xl transition-colors"
              >
                <Sparkles className="w-4 h-4" />
                {loadingSample ? 'Loading sample...' : 'Load sample month'}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Charts Row 1: Daily Spend Pace & Category Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="ledger-card p-5 lg:col-span-2">
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
            <div>
              <h3 className="text-sm font-semibold text-[#1A1918]">Cumulative spending</h3>
              <p className="text-xs text-[#6B6862]">
                Daily expense pace for {formatMonthLabel(month)}
                {overallBudget ? ` vs ${formatMoney(overallBudget.limitCents)} limit` : ''}
              </p>
            </div>
            {overallBudget && (
              <span className="text-[11px] text-[#6B6862]">
                Alert at {alertThresholdPct}%
              </span>
            )}
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={dailySeries} margin={{ top: 8, right: 12, left: -8, bottom: 0 }}>
                <defs>
                  <linearGradient id="spendFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#1E6B4F" stopOpacity={0.18} />
                    <stop offset="95%" stopColor="#1E6B4F" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#EFECE6" vertical={false} />
                <XAxis
                  dataKey="day"
                  tick={{ fontSize: 11, fill: '#8C8880' }}
                  axisLine={false}
                  tickLine={false}
                  interval={4}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: '#8C8880' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => formatMoneyCompact(Math.round(v * 100))}
                />
                <Tooltip
                  contentStyle={{
                    borderRadius: 12,
                    border: '1px solid #E7E5E0',
                    boxShadow: '0 8px 24px rgba(26,25,24,0.08)',
                    fontSize: 12,
                  }}
                  formatter={(value: number, name: string) => [
                    formatMoney(Math.round(value * 100)),
                    name === 'spend' ? 'Cumulative spend' : 'Even budget pace',
                  ]}
                  labelFormatter={(label) => `Day ${label}`}
                />
                {overallBudget && (
                  <ReferenceLine
                    y={overallBudget.limitCents / 100}
                    stroke="#B91C1C"
                    strokeDasharray="4 4"
                    strokeOpacity={0.55}
                  />
                )}
                {overallBudget && (
                  <Area
                    type="monotone"
                    dataKey="pace"
                    stroke="#9A958E"
                    strokeWidth={1.5}
                    strokeDasharray="4 4"
                    fill="none"
                    isAnimationActive={false}
                  />
                )}
                <Area
                  type="monotone"
                  dataKey="spend"
                  stroke="#1E6B4F"
                  strokeWidth={2}
                  fill="url(#spendFill)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Category Breakdown Donut */}
        <div className="ledger-card p-5 flex flex-col">
          <div className="mb-3">
            <h3 className="text-sm font-semibold text-[#1A1918]">Spending by category</h3>
            <p className="text-xs text-[#6B6862]">
              {summary.categories.length > 0
                ? `${summary.categories.length} active categor${summary.categories.length === 1 ? 'y' : 'ies'}`
                : 'No expenses logged yet'}
            </p>
          </div>

          {summary.categories.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-xs text-[#9A958E] py-12">
              Category breakdown appears once you log expenses.
            </div>
          ) : (
            <div className="flex-1 flex flex-col justify-between gap-4">
              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={summary.categories}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={48}
                      outerRadius={72}
                      paddingAngle={2}
                      stroke="none"
                    >
                      {summary.categories.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        borderRadius: 12,
                        border: '1px solid #E7E5E0',
                        fontSize: 12,
                      }}
                      formatter={(value: number) => formatMoney(Math.round(value * 100))}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-2 max-h-40 overflow-y-auto pr-1">
                {summary.categories.slice(0, 6).map((cat) => (
                  <div key={cat.name} className="flex items-center justify-between text-xs gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: cat.color }}
                      />
                      <span className="truncate text-[#43413C]">{cat.name}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 tabular-nums">
                      <span className="text-[#8C8880]">{cat.pct}%</span>
                      <span className="font-medium text-[#1A1918]">{formatMoney(cat.cents)}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Charts Row 2: 6-Month Cashflow & Payment Methods */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="ledger-card p-5 lg:col-span-2">
          <div className="flex items-baseline justify-between mb-4">
            <div>
              <h3 className="text-sm font-semibold text-[#1A1918]">6-month cashflow</h3>
              <p className="text-xs text-[#6B6862]">Income compared with expenses</p>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-[#6B6862]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#1E6B4F]" /> Income
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#C8C3BA]" /> Expenses
              </span>
            </div>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={sixMonthSeries} margin={{ top: 6, right: 8, left: -8, bottom: 0 }} barGap={4}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EFECE6" vertical={false} />
                <XAxis
                  dataKey="month"
                  tick={{ fontSize: 11, fill: '#8C8880' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: '#8C8880' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => formatMoneyCompact(Math.round(v * 100))}
                />
                <Tooltip
                  contentStyle={{
                    borderRadius: 12,
                    border: '1px solid #E7E5E0',
                    fontSize: 12,
                  }}
                  formatter={(value: number, name: string) => [
                    formatMoney(Math.round(value * 100)),
                    name === 'income' ? 'Income' : 'Expenses',
                  ]}
                />
                <Bar dataKey="income" fill="#1E6B4F" radius={[4, 4, 0, 0]} maxBarSize={24} />
                <Bar dataKey="expense" fill="#C8C3BA" radius={[4, 4, 0, 0]} maxBarSize={24} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Payment Methods Breakdown */}
        <div className="ledger-card p-5">
          <div className="mb-4">
            <h3 className="text-sm font-semibold text-[#1A1918]">Payment methods</h3>
            <p className="text-xs text-[#6B6862]">Share of monthly expenses</p>
          </div>
          {summary.methods.length === 0 ? (
            <div className="flex items-center justify-center text-xs text-[#9A958E] py-16">
              No payment data yet.
            </div>
          ) : (
            <div className="space-y-4">
              {summary.methods.map((m) => (
                <div key={m.name} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#1A1918]">{m.name}</span>
                    <span className="tabular-nums text-[#57544E]">
                      {formatMoney(m.cents)}{' '}
                      <span className="text-[#9A958E]">({m.pct}%)</span>
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-[#EFECE6] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#1A1918]"
                      style={{ width: `${Math.max(4, m.pct)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Recent entries */}
      {recentEntries.length > 0 && (
        <div className="ledger-card overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-[#ECEAE4]">
            <h3 className="text-sm font-semibold text-[#1A1918]">Recent entries</h3>
            <button
              type="button"
              onClick={() => onGoToTab('ledger')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#1E6B4F] hover:underline"
            >
              Open full ledger
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="divide-y divide-[#F0EEEA]">
            {recentEntries.map((tx) => (
              <div key={tx.id} className="flex items-center justify-between gap-4 px-5 py-3 text-sm">
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: getCategoryColor(tx.category) }}
                  />
                  <div className="min-w-0">
                    <div className="font-medium text-[#1A1918] truncate">{tx.merchant}</div>
                    <div className="text-xs text-[#6B6862] truncate">
                      {tx.category} · {tx.paymentMethod} · {formatShortDate(tx.date)}
                    </div>
                  </div>
                </div>
                <div
                  className={`font-semibold tabular-nums whitespace-nowrap ${
                    tx.type === 'income' ? 'text-[#1E6B4F]' : 'text-[#1A1918]'
                  }`}
                >
                  {tx.type === 'income' ? '+' : '-'}
                  {formatMoney(tx.amountCents)}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

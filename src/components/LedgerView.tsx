import React, { useMemo, useState } from 'react';
import {
  Camera,
  Download,
  Layers,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  ChevronDown,
  ChevronUp,
  StickyNote,
} from 'lucide-react';
import type { EntryType, Transaction } from '../types';
import { getCategoryColor } from '../lib/constants';
import { downloadCsvFile, transactionsToCsv } from '../lib/csv';
import { useCurrency } from '../lib/CurrencyContext';
import { formatDateHeading, formatMonthLabel } from '../lib/format';

interface LedgerViewProps {
  month: string;
  transactions: Transaction[];
  allCategories: string[];
  paymentMethods: string[];
  onAdd: () => void;
  onBatchAdd: () => void;
  onEdit: (tx: Transaction) => void;
  onDelete: (id: string) => Promise<void>;
  onOpenImport: () => void;
  onScanReceipts: () => void;
}

export function LedgerView({
  month,
  transactions,
  allCategories,
  paymentMethods,
  onAdd,
  onBatchAdd,
  onEdit,
  onDelete,
  onOpenImport,
  onScanReceipts,
}: LedgerViewProps) {
  const { effectiveCurrency, rate, format: formatMoney, formatSigned: formatMoneySigned } = useCurrency();
  const [queryText, setQueryText] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | EntryType>('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [methodFilter, setMethodFilter] = useState('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    return transactions
      .filter((tx) => {
        if (typeFilter !== 'all' && tx.type !== typeFilter) return false;
        if (categoryFilter !== 'all' && tx.category !== categoryFilter) return false;
        if (methodFilter !== 'all' && tx.paymentMethod !== methodFilter) return false;
        if (q) {
          const hay = `${tx.merchant} ${tx.category} ${tx.paymentMethod} ${tx.notes}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => (a.date === b.date ? b.amountCents - a.amountCents : b.date.localeCompare(a.date)));
  }, [transactions, queryText, typeFilter, categoryFilter, methodFilter]);

  const grouped = useMemo(() => {
    const map = new Map<string, { items: Transaction[]; netCents: number }>();
    for (const tx of filtered) {
      const group = map.get(tx.date) || { items: [], netCents: 0 };
      group.items.push(tx);
      group.netCents += tx.type === 'income' ? tx.amountCents : -tx.amountCents;
      map.set(tx.date, group);
    }
    return Array.from(map.entries()).map(([date, data]) => ({ date, ...data }));
  }, [filtered]);

  const totals = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const tx of filtered) {
      if (tx.type === 'income') income += tx.amountCents;
      else expense += tx.amountCents;
    }
    return { income, expense, net: income - expense };
  }, [filtered]);

  const handleExport = () => {
    const csv = transactionsToCsv(filtered, effectiveCurrency, rate);
    downloadCsvFile(`euro-ledger-${month}.csv`, csv);
  };

  const handleConfirmDelete = async (id: string) => {
    setDeletingId(id);
    try {
      await onDelete(id);
    } finally {
      setDeletingId(null);
      setConfirmDeleteId(null);
    }
  };

  const hasFilters =
    queryText.trim().length > 0 || typeFilter !== 'all' || categoryFilter !== 'all' || methodFilter !== 'all';

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="ledger-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-[#8C8880] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder="Search merchant, category, method, or notes..."
              className="w-full pl-9 pr-3.5 py-2 rounded-xl border border-[#DFDCD5] bg-[#FAF9F7] text-sm text-[#1A1918] placeholder:text-[#9A958E] focus:outline-none focus:bg-white focus:border-[#1E6B4F] transition-all"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onScanReceipts}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#1E6B4F] bg-[#EDF7F2] border border-[#C8E4D5] hover:bg-[#DFEFE6] rounded-xl transition-colors"
            >
              <Camera className="w-3.5 h-3.5" />
              Scan receipts
            </button>
            <button
              type="button"
              onClick={onOpenImport}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#1A1918] bg-white border border-[#DFDCD5] hover:bg-[#FAF9F7] rounded-xl transition-colors"
            >
              <Upload className="w-3.5 h-3.5" />
              Import CSV
            </button>
            <button
              type="button"
              onClick={handleExport}
              disabled={filtered.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#1A1918] bg-white border border-[#DFDCD5] hover:bg-[#FAF9F7] disabled:opacity-45 rounded-xl transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={onBatchAdd}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#1A1918] bg-white border border-[#DFDCD5] hover:bg-[#FAF9F7] rounded-xl transition-colors"
            >
              <Layers className="w-3.5 h-3.5" />
              Add multiple
            </button>
            <button
              type="button"
              onClick={onAdd}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#1A1918] hover:bg-[#2F2D2B] rounded-xl transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              Add entry
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex p-0.5 rounded-lg bg-[#F3F1EC] border border-[#E7E5E0]">
            {(['all', 'expense', 'income'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTypeFilter(t)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md capitalize transition-colors ${
                  typeFilter === t
                    ? 'bg-white text-[#1A1918] shadow-xs'
                    : 'text-[#6B6862] hover:text-[#1A1918]'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter by category"
            className="px-2.5 py-1.5 rounded-lg border border-[#DFDCD5] bg-[#FAF9F7] text-xs text-[#1A1918] focus:outline-none focus:border-[#1E6B4F]"
          >
            <option value="all">All categories</option>
            {allCategories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            value={methodFilter}
            onChange={(e) => setMethodFilter(e.target.value)}
            aria-label="Filter by payment method"
            className="px-2.5 py-1.5 rounded-lg border border-[#DFDCD5] bg-[#FAF9F7] text-xs text-[#1A1918] focus:outline-none focus:border-[#1E6B4F]"
          >
            <option value="all">All payment methods</option>
            {paymentMethods.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>

          {hasFilters && (
            <button
              type="button"
              onClick={() => {
                setQueryText('');
                setTypeFilter('all');
                setCategoryFilter('all');
                setMethodFilter('all');
              }}
              className="text-xs font-medium text-[#1E6B4F] hover:underline px-1"
            >
              Clear filters
            </button>
          )}

          <div className="ml-auto flex items-center gap-3 text-xs tabular-nums text-[#6B6862]">
            <span>{filtered.length} entr{filtered.length === 1 ? 'y' : 'ies'}</span>
            <span className="text-[#1E6B4F]">+{formatMoney(totals.income)}</span>
            <span className="text-[#1A1918]">-{formatMoney(totals.expense)}</span>
          </div>
        </div>
      </div>

      {/* Grouped Ledger Table */}
      <div className="ledger-card overflow-hidden">
        {grouped.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <p className="text-sm font-medium text-[#1A1918]">
              {transactions.length === 0
                ? `No entries in ${formatMonthLabel(month)} yet`
                : 'No entries match your filters'}
            </p>
            <p className="text-xs text-[#6B6862] mt-1">
              {transactions.length === 0
                ? 'Add an expense or income entry, or import a CSV statement.'
                : 'Try adjusting your search or clearing the active filters.'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#ECEAE4]">
            {grouped.map((group) => (
              <div key={group.date}>
                <div className="flex items-center justify-between px-5 py-2 bg-[#FAF9F7] border-b border-[#F0EEEA] text-xs">
                  <span className="font-semibold text-[#57544E]">{formatDateHeading(group.date)}</span>
                  <span
                    className={`font-medium tabular-nums ${
                      group.netCents > 0 ? 'text-[#1E6B4F]' : 'text-[#6B6862]'
                    }`}
                  >
                    {formatMoneySigned(group.netCents)}
                  </span>
                </div>

                <div className="divide-y divide-[#F3F1EC]">
                  {group.items.map((tx) => {
                    const isExpanded = expandedId === tx.id;
                    const hasNotes = Boolean(tx.notes && tx.notes.trim().length > 0);
                    return (
                      <div key={tx.id} className="group transition-colors hover:bg-[#FCFBF9]">
                        <div className="flex items-center gap-3 px-5 py-3">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: getCategoryColor(tx.category) }}
                          />

                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="text-sm font-medium text-[#1A1918] truncate">
                                {tx.merchant}
                              </span>
                              {hasNotes && (
                                <button
                                  type="button"
                                  onClick={() => setExpandedId(isExpanded ? null : tx.id)}
                                  className="inline-flex items-center gap-0.5 text-[11px] text-[#8C8880] hover:text-[#1A1918]"
                                  title="Toggle notes"
                                >
                                  <StickyNote className="w-3 h-3" />
                                  {isExpanded ? (
                                    <ChevronUp className="w-3 h-3" />
                                  ) : (
                                    <ChevronDown className="w-3 h-3" />
                                  )}
                                </button>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#6B6862] mt-0.5">
                              <span>{tx.category}</span>
                              <span className="text-[#CFCBC3]">·</span>
                              <span>{tx.paymentMethod}</span>
                            </div>
                          </div>

                          <div
                            className={`text-sm font-semibold tabular-nums whitespace-nowrap ${
                              tx.type === 'income' ? 'text-[#1E6B4F]' : 'text-[#1A1918]'
                            }`}
                          >
                            {tx.type === 'income' ? '+' : '-'}
                            {formatMoney(tx.amountCents)}
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            {confirmDeleteId === tx.id ? (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={deletingId === tx.id}
                                  onClick={() => void handleConfirmDelete(tx.id)}
                                  className="px-2 py-1 text-[11px] font-medium text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-lg"
                                >
                                  {deletingId === tx.id ? '...' : 'Delete'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-2 py-1 text-[11px] font-medium text-[#6B6862] hover:bg-[#F3F1EC] rounded-lg"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => onEdit(tx)}
                                  className="p-1.5 rounded-lg text-[#8C8880] hover:text-[#1A1918] hover:bg-[#F3F1EC] transition-colors"
                                  aria-label={`Edit ${tx.merchant}`}
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(tx.id)}
                                  className="p-1.5 rounded-lg text-[#8C8880] hover:text-[#B91C1C] hover:bg-[#FDF2F2] transition-colors"
                                  aria-label={`Delete ${tx.merchant}`}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        </div>

                        {isExpanded && hasNotes && (
                          <div className="px-5 pb-3 pl-10 text-xs text-[#57544E]">
                            <div className="px-3 py-2 rounded-lg bg-[#FAF9F7] border border-[#ECEAE4]">
                              {tx.notes}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Loader2,
  Plus,
  Trash2,
  Upload,
  X,
  ZoomIn,
} from 'lucide-react';
import type { BudgetStatus, TransactionInput } from '../types';
import {
  centsToInput,
  isValidIsoDate,
  parseEurToCents,
  todayIso,
} from '../lib/format';
import { useCurrency } from '../lib/CurrencyContext';
import {
  parseReceiptText,
  preprocessReceiptImage,
  type OcrConfidence,
} from '../lib/receiptOcr';

interface ReceiptScanModalProps {
  open: boolean;
  defaultMonth: string;
  expenseCategories: string[];
  paymentMethods: string[];
  overallBudget: BudgetStatus | null;
  alertThresholdPct: number;
  saving: boolean;
  onClose: () => void;
  onSaveBatch: (entries: TransactionInput[]) => Promise<void>;
}

interface ReceiptItem {
  id: string;
  file: File;
  previewUrl: string;
  status: 'queued' | 'scanning' | 'done' | 'error';
  progress: number;
  included: boolean;
  amountStr: string;
  confidence: OcrConfidence;
  merchant: string;
  date: string;
  category: string;
  paymentMethod: string;
  notes: string;
  rawText: string;
  errorMsg?: string;
}

type OcrWorker = {
  recognize: (image: Blob | File) => Promise<{ data: { text: string } }>;
  terminate: () => Promise<unknown>;
};

export function ReceiptScanModal({
  open,
  defaultMonth,
  expenseCategories,
  paymentMethods,
  overallBudget,
  alertThresholdPct,
  saving,
  onClose,
  onSaveBatch,
}: ReceiptScanModalProps) {
  const { effectiveCurrency, symbol, format: formatMoney, formatDisplayRaw, toBaseEurMinor } = useCurrency();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const workerRef = useRef<OcrWorker | null>(null);
  const activeScanRef = useRef<boolean>(false);
  const itemsRef = useRef<ReceiptItem[]>([]);
  const mountedRef = useRef(true);

  const [items, setItems] = useState<ReceiptItem[]>([]);
  const [dragActive, setDragActive] = useState(false);
  const [expandedTextId, setExpandedTextId] = useState<string | null>(null);
  const [lightboxItem, setLightboxItem] = useState<ReceiptItem | null>(null);
  const [defaultPaymentMethod, setDefaultPaymentMethod] = useState(paymentMethods[0] || 'Card');
  const [formError, setFormError] = useState<string | null>(null);
  const [scanStatusLabel, setScanStatusLabel] = useState<string | null>(null);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (workerRef.current) {
        void workerRef.current.terminate();
        workerRef.current = null;
      }
    };
  }, []);

  // Clean up object URLs & worker when closing modal
  const handleClose = () => {
    for (const item of itemsRef.current) {
      URL.revokeObjectURL(item.previewUrl);
    }
    setItems([]);
    setExpandedTextId(null);
    setLightboxItem(null);
    setFormError(null);
    setScanStatusLabel(null);
    activeScanRef.current = false;
    if (workerRef.current) {
      void workerRef.current.terminate();
      workerRef.current = null;
    }
    onClose();
  };

  useEffect(() => {
    if (!open && itemsRef.current.length > 0) {
      for (const item of itemsRef.current) {
        URL.revokeObjectURL(item.previewUrl);
      }
      setItems([]);
    }
  }, [open]);

  const updateItem = (id: string, patch: Partial<ReceiptItem>) => {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  };

  const runQueue = async () => {
    if (activeScanRef.current) return;
    activeScanRef.current = true;
    try {
      let worker = workerRef.current;
      const getQueued = () => itemsRef.current.filter((it) => it.status === 'queued');

      while (mountedRef.current && getQueued().length > 0) {
        const current = getQueued()[0];
        if (!current) break;

        updateItem(current.id, { status: 'scanning', progress: 0 });
        const totalDoneOrActive = itemsRef.current.filter((i) => i.status === 'done' || i.status === 'error').length + 1;
        setScanStatusLabel(`Reading receipt ${totalDoneOrActive} of ${itemsRef.current.length}...`);

        try {
          if (!worker) {
            setScanStatusLabel('Loading text reader...');
            const { createWorker } = await import('tesseract.js');
            worker = await createWorker('eng', 1, {
              logger: (msg) => {
                if (!mountedRef.current) return;
                if (msg.status === 'recognizing text') {
                  const pct = Math.round((msg.progress || 0) * 100);
                  const active = itemsRef.current.find((i) => i.status === 'scanning');
                  if (active) {
                    updateItem(active.id, { progress: pct });
                  }
                }
              },
            });
            workerRef.current = worker;
          }

          setScanStatusLabel(
            `Scanning receipt ${totalDoneOrActive} of ${itemsRef.current.length}...`
          );

          const processed = await preprocessReceiptImage(current.file);
          const result = await worker.recognize(processed);
          const parsed = parseReceiptText(result.data.text || '', current.file.name, expenseCategories);

          if (!mountedRef.current) return;
          updateItem(current.id, {
            status: 'done',
            progress: 100,
            amountStr: parsed.amountCents ? (parsed.amountCents / 100).toFixed(2) : '',
            confidence: parsed.amountConfidence,
            merchant: parsed.merchant,
            date: parsed.date,
            category: parsed.category,
            rawText: parsed.rawText,
          });
        } catch {
          if (!mountedRef.current) return;
          updateItem(current.id, {
            status: 'error',
            progress: 100,
            confidence: 'none',
            errorMsg: 'Could not read image text — enter amount manually.',
          });
        }
      }
    } finally {
      activeScanRef.current = false;
      if (mountedRef.current) setScanStatusLabel(null);
    }
  };

  const addFiles = (fileList: FileList | File[]) => {
    setFormError(null);
    const files = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
    if (files.length === 0) {
      setFormError('Please select image files (JPG, PNG, WEBP, HEIC).');
      return;
    }

    const remainingSlots = Math.max(0, 30 - itemsRef.current.length);
    const selected = files.slice(0, remainingSlots);
    if (selected.length === 0) {
      setFormError('You can scan up to 30 receipts in one batch.');
      return;
    }
    if (files.length > remainingSlots) {
      setFormError(`Added the first ${remainingSlots} photos (30 receipts max per batch).`);
    }

    const today = todayIso();
    const defaultDate = today.startsWith(defaultMonth) ? today : `${defaultMonth}-01`;

    const nextItems: ReceiptItem[] = selected.map((file) => ({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      file,
      previewUrl: URL.createObjectURL(file),
      status: 'queued',
      progress: 0,
      included: true,
      amountStr: '',
      confidence: 'none',
      merchant: file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 120) || 'Receipt',
      date: defaultDate,
      category: expenseCategories.includes('Other') ? 'Other' : expenseCategories[0] || 'Other',
      paymentMethod: defaultPaymentMethod,
      notes: `Scanned from ${file.name}`.slice(0, 500),
      rawText: '',
    }));

    setItems((prev) => [...prev, ...nextItems]);
    // Kick off OCR after state commits
    window.setTimeout(() => {
      void runQueue();
    }, 30);
  };

  const removeItem = (id: string) => {
    const target = itemsRef.current.find((i) => i.id === id);
    if (target) URL.revokeObjectURL(target.previewUrl);
    setItems((prev) => prev.filter((i) => i.id !== id));
    if (lightboxItem?.id === id) setLightboxItem(null);
  };

  const applyMethodToAll = (method: string) => {
    setDefaultPaymentMethod(method);
    setItems((prev) => prev.map((it) => ({ ...it, paymentMethod: method })));
  };

  // Live totals across checked items
  const summary = useMemo(() => {
    let selectedCount = 0;
    let validCount = 0;
    let totalCents = 0;
    let missingAmountCount = 0;
    let scanningCount = 0;

    for (const it of items) {
      if (it.status === 'queued' || it.status === 'scanning') scanningCount += 1;
      if (!it.included) continue;
      selectedCount += 1;
      const cents = parseEurToCents(it.amountStr);
      if (cents !== null && cents > 0) {
        validCount += 1;
        totalCents += Math.abs(cents);
      } else {
        missingAmountCount += 1;
      }
    }
    return { selectedCount, validCount, totalCents, missingAmountCount, scanningCount };
  }, [items]);

  const budgetWarning = useMemo(() => {
    if (!overallBudget || summary.totalCents <= 0) return null;
    const baseTotal = toBaseEurMinor(summary.totalCents);
    const projected = overallBudget.spentCents + baseTotal;
    const pct = Math.round((projected / overallBudget.limitCents) * 100);
    if (pct >= 100) {
      return {
        level: 'over' as const,
        text: `Adding ${formatDisplayRaw(summary.totalCents)} brings your monthly total to ${formatMoney(projected)} (over your ${formatMoney(overallBudget.limitCents)} limit).`,
      };
    }
    if (pct >= alertThresholdPct) {
      return {
        level: 'warning' as const,
        text: `Adding ${formatDisplayRaw(summary.totalCents)} brings your monthly total to ${pct}% of your ${formatMoney(overallBudget.limitCents)} limit.`,
      };
    }
    return null;
  }, [overallBudget, summary.totalCents, alertThresholdPct, toBaseEurMinor, formatDisplayRaw, formatMoney]);

  const handleSave = async () => {
    setFormError(null);
    const entries: TransactionInput[] = [];
    for (const it of items) {
      if (!it.included) continue;
      const cents = parseEurToCents(it.amountStr);
      if (cents === null || cents <= 0) {
        setFormError(`Enter a valid ${effectiveCurrency} amount for "${it.merchant}" or uncheck it.`);
        return;
      }
      if (!isValidIsoDate(it.date)) {
        setFormError(`Enter a valid date for "${it.merchant}".`);
        return;
      }
      const merchant = it.merchant.trim().slice(0, 120) || 'Receipt';
      entries.push({
        type: 'expense',
        amountCents: Math.abs(toBaseEurMinor(cents)),
        date: it.date,
        category: it.category.trim().slice(0, 50) || 'Other',
        merchant,
        paymentMethod: it.paymentMethod.trim().slice(0, 50) || 'Card',
        notes: it.notes.trim().slice(0, 500),
      });
    }
    if (entries.length === 0) {
      setFormError('Select at least one receipt with a valid amount to add.');
      return;
    }
    try {
      await onSaveBatch(entries);
      handleClose();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not save scanned receipts.');
    }
  };

  if (!open) return null;

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-[#1A1918]/35 backdrop-blur-[2px] p-3 sm:p-4"
        onClick={(e) => {
          if (e.target === e.currentTarget) handleClose();
        }}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="receipt-modal-title"
          className="w-full max-w-4xl max-h-[92vh] flex flex-col rounded-2xl bg-white border border-[#E7E5E0] shadow-2xl shadow-[#1A1918]/12 overflow-hidden"
        >
          {/* Header */}
          <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-[#ECEAE4]">
            <div className="flex items-center gap-2.5">
              <Camera className="w-5 h-5 text-[#1E6B4F]" />
              <div>
                <h2 id="receipt-modal-title" className="text-base sm:text-lg font-semibold tracking-tight text-[#1A1918]">
                  Scan multiple receipts
                </h2>
                <p className="text-[11px] text-[#6B6862]">
                  Add photos — totals are read right in your browser and summed automatically.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleClose}
              className="p-1.5 rounded-lg text-[#6B6862] hover:text-[#1A1918] hover:bg-[#F3F1EC] transition-colors"
              aria-label="Close receipt scanner"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  addFiles(e.target.files);
                  e.target.value = '';
                }
              }}
            />

            {items.length === 0 ? (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragActive(false);
                  if (e.dataTransfer.files?.length) addFiles(e.dataTransfer.files);
                }}
                onClick={() => fileInputRef.current?.click()}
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
                  Drop multiple receipt photos here, or click to select
                </p>
                <p className="text-xs text-[#6B6862] mt-1.5 max-w-md">
                  Select up to 30 photos at once (JPG, PNG, WEBP). Each receipt is read for its
                  total <span className="font-medium text-[#1A1918]">{symbol}</span> amount, merchant, and date
                  — you can verify every line before adding them together.
                </p>
              </div>
            ) : (
              <>
                {/* Batch controls bar */}
                <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-[#FAF9F7] border border-[#E7E5E0]">
                  <div className="flex items-center gap-2.5 text-xs">
                    {scanStatusLabel ? (
                      <span className="inline-flex items-center gap-1.5 font-medium text-[#1E6B4F]">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        {scanStatusLabel}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 font-medium text-[#57544E]">
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#1E6B4F]" />
                        {items.length} photo{items.length === 1 ? '' : 's'} ready ·{' '}
                        <span className="font-semibold text-[#1A1918] tabular-nums">
                          {formatDisplayRaw(summary.totalCents)}
                        </span>{' '}
                        counted
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-1.5 text-xs text-[#57544E]">
                      <span className="hidden sm:inline">Method for all:</span>
                      <select
                        value={defaultPaymentMethod}
                        onChange={(e) => applyMethodToAll(e.target.value)}
                        className="px-2 py-1 rounded-lg border border-[#DFDCD5] bg-white text-xs text-[#1A1918]"
                      >
                        {paymentMethods.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                    </div>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#DFDCD5] bg-white hover:bg-[#F3F1EC] text-xs font-medium text-[#1A1918]"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add more photos
                    </button>
                  </div>
                </div>

                {/* Receipt cards */}
                <div className="space-y-3">
                  {items.map((item, idx) => {
                    const isBusy = item.status === 'queued' || item.status === 'scanning';
                    const hasValidAmount = (parseEurToCents(item.amountStr) ?? 0) > 0;
                    const showText = expandedTextId === item.id;
                    return (
                      <div
                        key={item.id}
                        className={`rounded-xl border p-3.5 transition-colors ${
                          !item.included
                            ? 'bg-[#FAF9F7] border-[#ECEAE4] opacity-65'
                            : !isBusy && !hasValidAmount
                            ? 'bg-[#FFFBEB]/50 border-[#F3DEA8]'
                            : 'bg-white border-[#E7E5E0]'
                        }`}
                      >
                        <div className="flex flex-col sm:flex-row gap-3.5">
                          {/* Checkbox + Thumbnail */}
                          <div className="flex items-start gap-2.5 shrink-0">
                            <input
                              type="checkbox"
                              checked={item.included}
                              onChange={(e) => updateItem(item.id, { included: e.target.checked })}
                              aria-label={`Include receipt ${idx + 1}`}
                              className="mt-1 rounded border-[#DFDCD5] accent-[#1E6B4F]"
                            />
                            <button
                              type="button"
                              onClick={() => setLightboxItem(item)}
                              className="relative w-16 h-20 rounded-lg overflow-hidden border border-[#E7E5E0] bg-[#F3F1EC] group shrink-0"
                              title="Click to enlarge receipt"
                            >
                              <img
                                src={item.previewUrl}
                                alt={item.file.name}
                                className="w-full h-full object-cover"
                              />
                              <span className="absolute inset-0 bg-[#1A1918]/30 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                                <ZoomIn className="w-4 h-4 text-white" />
                              </span>
                            </button>
                          </div>

                          {/* Fields */}
                          <div className="flex-1 min-w-0 space-y-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="text-xs font-semibold text-[#6B6862]">
                                  #{idx + 1}
                                </span>
                                <span className="text-xs text-[#6B6862] truncate max-w-[180px]">
                                  {item.file.name}
                                </span>
                                {item.status === 'queued' && (
                                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-[#F3F1EC] text-[#6B6862]">
                                    Queued
                                  </span>
                                )}
                                {item.status === 'scanning' && (
                                  <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-[#EDF7F2] text-[#1E6B4F] font-medium">
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                    Scanning {item.progress}%
                                  </span>
                                )}
                                {item.status === 'done' && item.confidence === 'high' && (
                                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-[#EDF7F2] text-[#1E6B4F] font-medium">
                                    Total detected
                                  </span>
                                )}
                                {item.status === 'done' && item.confidence === 'medium' && (
                                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-[#FFFBEB] text-[#B45309] font-medium">
                                    Verify amount
                                  </span>
                                )}
                                {(item.status === 'error' ||
                                  (item.status === 'done' && item.confidence === 'none')) && (
                                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-[#FDF2F2] text-[#B91C1C] font-medium">
                                    Enter amount
                                  </span>
                                )}
                              </div>

                              <div className="flex items-center gap-1">
                                {item.rawText && (
                                  <button
                                    type="button"
                                    onClick={() => setExpandedTextId(showText ? null : item.id)}
                                    className="inline-flex items-center gap-0.5 px-2 py-1 text-[11px] text-[#6B6862] hover:text-[#1A1918] hover:bg-[#F3F1EC] rounded-lg"
                                  >
                                    Text
                                    {showText ? (
                                      <ChevronUp className="w-3 h-3" />
                                    ) : (
                                      <ChevronDown className="w-3 h-3" />
                                    )}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => removeItem(item.id)}
                                  className="p-1.5 rounded-lg text-[#8C8880] hover:text-[#B91C1C] hover:bg-[#FDF2F2]"
                                  aria-label={`Remove ${item.file.name}`}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>

                            {item.status === 'scanning' && (
                              <div className="h-1.5 w-full rounded-full bg-[#EFECE6] overflow-hidden">
                                <div
                                  className="h-full bg-[#1E6B4F] transition-all duration-150"
                                  style={{ width: `${Math.max(8, item.progress)}%` }}
                                />
                              </div>
                            )}

                            <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
                              <div>
                                <label className="block text-[10px] font-medium uppercase tracking-wider text-[#8C8880] mb-0.5">
                                  Amount ({symbol})
                                </label>
                                <div className="relative">
                                  <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-[#6B6862]">
                                    {symbol}
                                  </span>
                                  <input
                                    type="text"
                                    inputMode="decimal"
                                    placeholder="0.00"
                                    value={item.amountStr}
                                    onChange={(e) =>
                                      updateItem(item.id, { amountStr: e.target.value })
                                    }
                                    className={`w-full pl-6 pr-2 py-1.5 rounded-lg border text-xs font-semibold tabular-nums focus:outline-none focus:border-[#1E6B4F] ${
                                      !isBusy && !hasValidAmount && item.included
                                        ? 'border-[#E6A23C] bg-white'
                                        : 'border-[#DFDCD5] bg-[#FAF9F7] focus:bg-white'
                                    }`}
                                  />
                                </div>
                              </div>

                              <div className="col-span-1 md:col-span-2">
                                <label className="block text-[10px] font-medium uppercase tracking-wider text-[#8C8880] mb-0.5">
                                  Merchant
                                </label>
                                <input
                                  type="text"
                                  maxLength={120}
                                  value={item.merchant}
                                  onChange={(e) =>
                                    updateItem(item.id, { merchant: e.target.value })
                                  }
                                  className="w-full px-2.5 py-1.5 rounded-lg border border-[#DFDCD5] bg-[#FAF9F7] text-xs focus:outline-none focus:bg-white focus:border-[#1E6B4F]"
                                />
                              </div>

                              <div>
                                <label className="block text-[10px] font-medium uppercase tracking-wider text-[#8C8880] mb-0.5">
                                  Date
                                </label>
                                <input
                                  type="date"
                                  value={item.date}
                                  onChange={(e) => updateItem(item.id, { date: e.target.value })}
                                  className="w-full px-2 py-1.5 rounded-lg border border-[#DFDCD5] bg-[#FAF9F7] text-xs focus:outline-none focus:bg-white focus:border-[#1E6B4F]"
                                />
                              </div>

                              <div>
                                <label className="block text-[10px] font-medium uppercase tracking-wider text-[#8C8880] mb-0.5">
                                  Category
                                </label>
                                <select
                                  value={item.category}
                                  onChange={(e) =>
                                    updateItem(item.id, { category: e.target.value })
                                  }
                                  className="w-full px-2 py-1.5 rounded-lg border border-[#DFDCD5] bg-[#FAF9F7] text-xs focus:outline-none focus:bg-white focus:border-[#1E6B4F]"
                                >
                                  {expenseCategories.map((c) => (
                                    <option key={c} value={c}>
                                      {c}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            </div>

                            {item.errorMsg && (
                              <p className="text-[11px] text-[#991B1B]">{item.errorMsg}</p>
                            )}

                            {showText && item.rawText && (
                              <pre className="mt-1.5 p-2.5 rounded-lg bg-[#FAF9F7] border border-[#ECEAE4] text-[10px] leading-relaxed text-[#57544E] max-h-28 overflow-y-auto whitespace-pre-wrap font-mono">
                                {item.rawText}
                              </pre>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}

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

            {formError && (
              <div
                role="alert"
                className="px-3.5 py-2.5 rounded-xl bg-[#FDF2F2] border border-[#F5C6C6] text-xs font-medium text-[#991B1B]"
              >
                {formError}
              </div>
            )}
          </div>

          {/* Sticky Footer with Live Total */}
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 sm:px-6 py-4 border-t border-[#ECEAE4] bg-[#FAF9F7]">
            <div className="text-xs sm:text-sm">
              {items.length > 0 ? (
                <div className="flex flex-wrap items-baseline gap-2">
                  <span className="text-[#6B6862]">
                    {summary.validCount} of {summary.selectedCount} selected:
                  </span>
                  <span className="font-display text-2xl leading-none text-[#1A1918] tabular-nums">
                    {formatDisplayRaw(summary.totalCents)}
                  </span>
                  {summary.missingAmountCount > 0 && (
                    <span className="text-[11px] font-medium text-[#B45309]">
                      ({summary.missingAmountCount} need{summary.missingAmountCount === 1 ? 's' : ''} amount)
                    </span>
                  )}
                </div>
              ) : (
                <span className="text-xs text-[#6B6862]">One expense entry per photo</span>
              )}
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={handleClose}
                className="px-4 py-2 text-sm font-medium text-[#57544E] hover:text-[#1A1918] hover:bg-white rounded-xl transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleSave()}
                disabled={
                  saving ||
                  items.length === 0 ||
                  summary.scanningCount > 0 ||
                  summary.selectedCount === 0 ||
                  summary.missingAmountCount > 0
                }
                className="px-5 py-2 text-sm font-medium text-white bg-[#1A1918] hover:bg-[#2F2D2B] disabled:opacity-50 rounded-xl transition-colors"
              >
                {saving
                  ? 'Saving...'
                  : summary.scanningCount > 0
                  ? 'Scanning...'
                  : `Add ${summary.validCount} expense${summary.validCount === 1 ? '' : 's'} (${formatDisplayRaw(summary.totalCents)})`}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Receipt Image Lightbox */}
      {lightboxItem && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-[#1A1918]/80 p-4"
          onClick={() => setLightboxItem(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxItem(null)}
            className="absolute top-4 right-4 p-2 rounded-full bg-white/15 hover:bg-white/25 text-white"
            aria-label="Close preview"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={lightboxItem.previewUrl}
            alt={lightboxItem.file.name}
            className="max-h-[88vh] max-w-[92vw] rounded-xl shadow-2xl object-contain bg-white"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </>
  );
}

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  Camera,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  LogOut,
  Plus,
  RefreshCw,
  X,
  AlertTriangle,
  CheckCircle2,
  Info,
} from 'lucide-react';
import {
  auth,
  db,
  getStandaloneUrl,
  googleProvider,
  handleFirestoreError,
  isAuthPopupIssue,
  isEmbeddedFrame,
  normalizeLocalhostGuard,
  OperationType,
} from './firebase';
import type {
  ActiveTab,
  Budget,
  BudgetStatus,
  ToastMessage,
  Transaction,
  TransactionInput,
  UserPreferences,
} from './types';
import {
  buildSampleEntries,
  DEFAULT_EXPENSE_CATEGORIES,
  DEFAULT_INCOME_CATEGORIES,
  DEFAULT_PAYMENT_METHODS,
  OVERALL_BUDGET_KEY,
  SAMPLE_BUDGETS,
} from './lib/constants';
import { budgetDocId, currentMonth, formatMonthLabel, shiftMonth } from './lib/format';
import { DEFAULT_CURRENCY, formatMoney, getCurrencySymbol, normalizeCurrencyCode, POPULAR_CURRENCIES } from './lib/currency';
import { CurrencyProvider, type FxRateStatus } from './lib/CurrencyContext';
import { convertFromEurMinor, fetchLiveEurRates, formatFxRateDisplay, type FxRatesSnapshot } from './lib/fx';
import { OverviewView } from './components/OverviewView';
import { LedgerView } from './components/LedgerView';
import { BudgetsView } from './components/BudgetsView';
import { SettingsView } from './components/SettingsView';
import { TransactionModal } from './components/TransactionModal';
import { CsvImportModal } from './components/CsvImportModal';
import { ReceiptScanModal } from './components/ReceiptScanModal';
import { BatchEntryModal } from './components/BatchEntryModal';

const DEFAULT_PREFS: UserPreferences = {
  ownerId: '',
  customExpenseCategories: [],
  customIncomeCategories: [],
  customPaymentMethods: [],
  alertThresholdPct: 80,
  currency: DEFAULT_CURRENCY,
};

export function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [showBrowserSignInLink, setShowBrowserSignInLink] = useState(false);
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [selectedMonth, setSelectedMonth] = useState(currentMonth());
  const [previewCurrency, setPreviewCurrency] = useState<string>(DEFAULT_CURRENCY);
  const [fxSnapshot, setFxSnapshot] = useState<FxRatesSnapshot | null>(null);
  const [fxStatus, setFxStatus] = useState<FxRateStatus>('idle');

  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [preferences, setPreferences] = useState<UserPreferences>(DEFAULT_PREFS);
  const [dataLoading, setDataLoading] = useState(false);

  const [txModalOpen, setTxModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<Transaction | null>(null);
  const [csvModalOpen, setCsvModalOpen] = useState(false);
  const [receiptModalOpen, setReceiptModalOpen] = useState(false);
  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [savingTx, setSavingTx] = useState(false);
  const [importingCsv, setImportingCsv] = useState(false);
  const [savingReceipts, setSavingReceipts] = useState(false);
  const [savingBatch, setSavingBatch] = useState(false);
  const [loadingSample, setLoadingSample] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const pushToast = useCallback((tone: ToastMessage['tone'], title: string, detail?: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, tone, title, detail }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  // Redirect 127.0.0.1 -> localhost so Google Sign-In works cleanly on local servers
  useEffect(() => {
    if (normalizeLocalhostGuard()) return;
    if (isEmbeddedFrame()) setShowBrowserSignInLink(true);
  }, []);

  // Gate all data listeners strictly inside onAuthStateChanged
  useEffect(() => {
    let unsubTx: Unsubscribe | null = null;
    let unsubBudgets: Unsubscribe | null = null;
    let unsubPrefs: Unsubscribe | null = null;

    const clearSubs = () => {
      unsubTx?.();
      unsubBudgets?.();
      unsubPrefs?.();
      unsubTx = null;
      unsubBudgets = null;
      unsubPrefs = null;
    };

    const unsubAuth = onAuthStateChanged(auth, (currentUser) => {
      clearSubs();
      setUser(currentUser);
      setAuthReady(true);

      if (!currentUser) {
        setTransactions([]);
        setBudgets([]);
        setPreferences(DEFAULT_PREFS);
        setDataLoading(false);
        return;
      }

      setDataLoading(true);
      const txQuery = query(
        collection(db, 'transactions'),
        where('ownerId', '==', currentUser.uid)
      );
      unsubTx = onSnapshot(
        txQuery,
        (snap) => {
          const items: Transaction[] = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<Transaction, 'id'>),
          }));
          setTransactions(items);
          setDataLoading(false);
        },
        (err) => {
          setDataLoading(false);
          pushToast('error', 'Could not load entries', 'Please refresh and try again.');
          handleFirestoreError(err, OperationType.LIST, 'transactions');
        }
      );

      const budgetQuery = query(
        collection(db, 'budgets'),
        where('ownerId', '==', currentUser.uid)
      );
      unsubBudgets = onSnapshot(
        budgetQuery,
        (snap) => {
          const items: Budget[] = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<Budget, 'id'>),
          }));
          setBudgets(items);
        },
        (err) => {
          handleFirestoreError(err, OperationType.LIST, 'budgets');
        }
      );

      const prefRef = doc(db, 'preferences', currentUser.uid);
      unsubPrefs = onSnapshot(
        prefRef,
        (snap) => {
          if (snap.exists()) {
            const data = snap.data() as Partial<UserPreferences>;
            setPreferences({
              ownerId: currentUser.uid,
              customExpenseCategories: Array.isArray(data.customExpenseCategories)
                ? data.customExpenseCategories
                : [],
              customIncomeCategories: Array.isArray(data.customIncomeCategories)
                ? data.customIncomeCategories
                : [],
              customPaymentMethods: Array.isArray(data.customPaymentMethods)
                ? data.customPaymentMethods
                : [],
              alertThresholdPct:
                typeof data.alertThresholdPct === 'number' ? data.alertThresholdPct : 80,
              currency: normalizeCurrencyCode(data.currency),
            });
          } else {
            setPreferences({ ...DEFAULT_PREFS, ownerId: currentUser.uid });
          }
        },
        (err) => {
          handleFirestoreError(err, OperationType.GET, `preferences/${currentUser.uid}`);
        }
      );
    });

    return () => {
      clearSubs();
      unsubAuth();
    };
  }, [pushToast]);

  // Keyboard shortcut: N for new entry
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'n' || e.key === 'N') {
        e.preventDefault();
        setEditingEntry(null);
        setTxModalOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const ensureSignedIn = useCallback(async (): Promise<User | null> => {
    if (auth.currentUser) return auth.currentUser;
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      return cred.user;
    } catch (err) {
      if (isAuthPopupIssue(err)) {
        setShowBrowserSignInLink(true);
        pushToast(
          'warning',
          'Sign-in popup could not complete',
          'Try opening this page in a standalone browser tab to sign in.'
        );
      } else {
        pushToast('error', 'Sign-in failed', 'Please try again in a moment.');
      }
      return null;
    }
  }, [pushToast]);

  const handleSignOut = async () => {
    await signOut(auth);
    pushToast('info', 'Signed out');
  };

  const refreshRates = useCallback(() => {
    setFxStatus('loading');
    fetchLiveEurRates()
      .then((snap) => {
        setFxSnapshot(snap);
        setFxStatus('live');
      })
      .catch(() => {
        setFxStatus('error');
      });
  }, []);

  useEffect(() => {
    refreshRates();
    const interval = window.setInterval(refreshRates, 30 * 60 * 1000);
    return () => window.clearInterval(interval);
  }, [refreshRates]);

  const activeCurrency = user ? normalizeCurrencyCode(preferences.currency) : previewCurrency;
  const rawRate = activeCurrency === 'EUR' ? 1 : (fxSnapshot?.rates[activeCurrency] ?? null);
  const hasLiveRate = activeCurrency === 'EUR' || (rawRate !== null && Number.isFinite(rawRate) && rawRate > 0);
  const effectiveCurrency = hasLiveRate ? activeCurrency : 'EUR';
  const activeRate = effectiveCurrency === 'EUR' ? 1 : (rawRate as number);
  const activeSymbol = getCurrencySymbol(effectiveCurrency);
  const fmtDisplay = (eurMinor: number) => formatMoney(convertFromEurMinor(eurMinor, activeRate), effectiveCurrency);

  // Derived lists
  const expenseCategories = useMemo(
    () => [...DEFAULT_EXPENSE_CATEGORIES, ...preferences.customExpenseCategories],
    [preferences.customExpenseCategories]
  );

  const incomeCategories = useMemo(
    () => [...DEFAULT_INCOME_CATEGORIES, ...preferences.customIncomeCategories],
    [preferences.customIncomeCategories]
  );

  const allCategories = useMemo(() => {
    const set = new Set<string>([...expenseCategories, ...incomeCategories]);
    for (const tx of transactions) set.add(tx.category);
    return Array.from(set);
  }, [expenseCategories, incomeCategories, transactions]);

  const paymentMethods = useMemo(() => {
    const set = new Set<string>([
      ...DEFAULT_PAYMENT_METHODS,
      ...preferences.customPaymentMethods,
    ]);
    for (const tx of transactions) set.add(tx.paymentMethod);
    return Array.from(set);
  }, [preferences.customPaymentMethods, transactions]);

  const monthTransactions = useMemo(
    () => transactions.filter((tx) => tx.month === selectedMonth),
    [transactions, selectedMonth]
  );

  const monthExpenseTotal = useMemo(
    () => monthTransactions.reduce((acc, tx) => (tx.type === 'expense' ? acc + tx.amountCents : acc), 0),
    [monthTransactions]
  );

  // Resolve effective budgets for selectedMonth (month-specific overrides 'default')
  const { overallBudget, budgetStatuses } = useMemo(() => {
    const spentByCategory = new Map<string, number>();
    for (const tx of monthTransactions) {
      if (tx.type === 'expense') {
        spentByCategory.set(tx.category, (spentByCategory.get(tx.category) || 0) + tx.amountCents);
      }
    }

    const effective = new Map<string, Budget>();
    for (const b of budgets) {
      if (b.month === 'default' && !effective.has(b.category)) {
        effective.set(b.category, b);
      }
    }
    for (const b of budgets) {
      if (b.month === selectedMonth) {
        effective.set(b.category, b);
      }
    }

    const toStatus = (b: Budget, spentCents: number): BudgetStatus => {
      const pct = b.limitCents > 0 ? Math.round((spentCents / b.limitCents) * 100) : 0;
      const level =
        pct >= 100 ? 'over' : pct >= preferences.alertThresholdPct ? 'warning' : 'ok';
      return {
        category: b.category,
        limitCents: b.limitCents,
        spentCents,
        pct,
        remainingCents: b.limitCents - spentCents,
        monthSource: b.month,
        level,
      };
    };

    const overallDoc = effective.get(OVERALL_BUDGET_KEY);
    const overall = overallDoc ? toStatus(overallDoc, monthExpenseTotal) : null;

    const list: BudgetStatus[] = [];
    for (const [cat, docItem] of effective.entries()) {
      if (cat === OVERALL_BUDGET_KEY) continue;
      list.push(toStatus(docItem, spentByCategory.get(cat) || 0));
    }
    list.sort((a, b) => b.pct - a.pct || a.category.localeCompare(b.category));

    return { overallBudget: overall, budgetStatuses: list };
  }, [budgets, monthTransactions, selectedMonth, monthExpenseTotal, preferences.alertThresholdPct]);

  // Write handlers (deferred sign-in on first save)
  const handleSaveTransaction = async (input: TransactionInput, editingId?: string) => {
    const activeUser = await ensureSignedIn();
    if (!activeUser) throw new Error('Sign in with Google to save entries.');

    setSavingTx(true);
    const month = input.date.slice(0, 7);
    try {
      if (editingId) {
        const ref = doc(db, 'transactions', editingId);
        await updateDoc(ref, {
          type: input.type,
          amountCents: input.amountCents,
          date: input.date,
          month,
          category: input.category,
          merchant: input.merchant,
          paymentMethod: input.paymentMethod,
          notes: input.notes,
          updatedAt: serverTimestamp(),
        });
        pushToast('success', 'Entry updated', `${input.merchant} · ${fmtDisplay(input.amountCents)}`);
      } else {
        await addDoc(collection(db, 'transactions'), {
          ownerId: activeUser.uid,
          type: input.type,
          amountCents: input.amountCents,
          date: input.date,
          month,
          category: input.category,
          merchant: input.merchant,
          paymentMethod: input.paymentMethod,
          notes: input.notes,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        // Alert toast if expense crosses threshold or limit
        if (input.type === 'expense' && month === selectedMonth) {
          const catStatus = budgetStatuses.find((b) => b.category === input.category);
          if (catStatus) {
            const nextSpent = catStatus.spentCents + input.amountCents;
            const nextPct = Math.round((nextSpent / catStatus.limitCents) * 100);
            if (nextPct >= 100) {
              pushToast(
                'warning',
                `${input.category} budget exceeded`,
                `Now ${fmtDisplay(nextSpent)} of ${fmtDisplay(catStatus.limitCents)} (${nextPct}%)`
              );
            } else if (nextPct >= preferences.alertThresholdPct) {
              pushToast(
                'warning',
                `Approaching ${input.category} limit`,
                `${nextPct}% of ${fmtDisplay(catStatus.limitCents)} used`
              );
            } else {
              pushToast('success', 'Entry added', `${input.merchant} · ${fmtDisplay(input.amountCents)}`);
            }
          } else {
            pushToast('success', 'Entry added', `${input.merchant} · ${fmtDisplay(input.amountCents)}`);
          }
        } else {
          pushToast('success', 'Entry added', `${input.merchant} · ${fmtDisplay(input.amountCents)}`);
        }

        if (month !== selectedMonth) {
          setSelectedMonth(month);
        }
      }
    } catch (err) {
      handleFirestoreError(err, editingId ? OperationType.UPDATE : OperationType.CREATE, 'transactions');
    } finally {
      setSavingTx(false);
    }
  };

  const handleDeleteTransaction = async (id: string) => {
    const activeUser = await ensureSignedIn();
    if (!activeUser) return;
    try {
      await deleteDoc(doc(db, 'transactions', id));
      pushToast('info', 'Entry removed');
    } catch (err) {
      pushToast('error', 'Could not delete entry');
      handleFirestoreError(err, OperationType.DELETE, `transactions/${id}`);
    }
  };

  const handleImportCsv = async (entries: TransactionInput[]) => {
    const activeUser = await ensureSignedIn();
    if (!activeUser) throw new Error('Sign in with Google to import CSV entries.');

    setImportingCsv(true);
    try {
      const CHUNK_SIZE = 400;
      for (let i = 0; i < entries.length; i += CHUNK_SIZE) {
        const batch = writeBatch(db);
        for (const entry of entries.slice(i, i + CHUNK_SIZE)) {
          const ref = doc(collection(db, 'transactions'));
          batch.set(ref, {
            ownerId: activeUser.uid,
            type: entry.type,
            amountCents: entry.amountCents,
            date: entry.date,
            month: entry.date.slice(0, 7),
            category: entry.category,
            merchant: entry.merchant,
            paymentMethod: entry.paymentMethod,
            notes: entry.notes,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      }
      pushToast('success', `Imported ${entries.length} entr${entries.length === 1 ? 'y' : 'ies'}`);
      const latestMonth = entries.map((e) => e.date.slice(0, 7)).sort().pop();
      if (latestMonth) setSelectedMonth(latestMonth);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'transactions');
    } finally {
      setImportingCsv(false);
    }
  };

  const handleSaveReceiptBatch = async (entries: TransactionInput[]) => {
    const activeUser = await ensureSignedIn();
    if (!activeUser) throw new Error('Sign in with Google to save scanned receipts.');

    setSavingReceipts(true);
    try {
      const CHUNK_SIZE = 400;
      let totalCents = 0;
      for (let i = 0; i < entries.length; i += CHUNK_SIZE) {
        const batch = writeBatch(db);
        for (const entry of entries.slice(i, i + CHUNK_SIZE)) {
          totalCents += entry.amountCents;
          const ref = doc(collection(db, 'transactions'));
          batch.set(ref, {
            ownerId: activeUser.uid,
            type: 'expense',
            amountCents: entry.amountCents,
            date: entry.date,
            month: entry.date.slice(0, 7),
            category: entry.category,
            merchant: entry.merchant,
            paymentMethod: entry.paymentMethod,
            notes: entry.notes,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      }
      const nextOverall = overallBudget ? overallBudget.spentCents + totalCents : null;
      const crossedLimit =
        overallBudget && nextOverall !== null && Math.round((nextOverall / overallBudget.limitCents) * 100) >= preferences.alertThresholdPct;
      pushToast(
        crossedLimit ? 'warning' : 'success',
        `Added ${entries.length} receipt${entries.length === 1 ? '' : 's'} · ${fmtDisplay(totalCents)}`,
        crossedLimit && overallBudget
          ? `Monthly spend is now ${fmtDisplay(nextOverall!)} of ${fmtDisplay(overallBudget.limitCents)}.`
          : undefined
      );
      const latestMonth = entries.map((e) => e.date.slice(0, 7)).sort().pop();
      if (latestMonth) setSelectedMonth(latestMonth);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'transactions');
    } finally {
      setSavingReceipts(false);
    }
  };

  const handleSaveBatchEntries = async (entries: TransactionInput[]) => {
    const activeUser = await ensureSignedIn();
    if (!activeUser) throw new Error('Sign in with Google to save entries.');

    setSavingBatch(true);
    try {
      const CHUNK_SIZE = 400;
      let expenseCents = 0;
      let incomeCents = 0;
      for (let i = 0; i < entries.length; i += CHUNK_SIZE) {
        const batch = writeBatch(db);
        for (const entry of entries.slice(i, i + CHUNK_SIZE)) {
          if (entry.type === 'expense') expenseCents += entry.amountCents;
          else incomeCents += entry.amountCents;
          const ref = doc(collection(db, 'transactions'));
          batch.set(ref, {
            ownerId: activeUser.uid,
            type: entry.type,
            amountCents: entry.amountCents,
            date: entry.date,
            month: entry.date.slice(0, 7),
            category: entry.category,
            merchant: entry.merchant,
            paymentMethod: entry.paymentMethod,
            notes: entry.notes,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      }
      const nextOverall = overallBudget ? overallBudget.spentCents + expenseCents : null;
      const crossedLimit =
        expenseCents > 0 &&
        overallBudget &&
        nextOverall !== null &&
        Math.round((nextOverall / overallBudget.limitCents) * 100) >= preferences.alertThresholdPct;
      const summaryParts: string[] = [];
      if (expenseCents > 0) summaryParts.push(`-${fmtDisplay(expenseCents)}`);
      if (incomeCents > 0) summaryParts.push(`+${fmtDisplay(incomeCents)}`);
      pushToast(
        crossedLimit ? 'warning' : 'success',
        `Added ${entries.length} entr${entries.length === 1 ? 'y' : 'ies'}`,
        summaryParts.join(' · ')
      );
      const latestMonth = entries.map((e) => e.date.slice(0, 7)).sort().pop();
      if (latestMonth) setSelectedMonth(latestMonth);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'transactions');
    } finally {
      setSavingBatch(false);
    }
  };

  const handleSaveBudget = async (category: string, limitCents: number, scopeMonth: string) => {
    const activeUser = await ensureSignedIn();
    if (!activeUser) return;
    const id = budgetDocId(activeUser.uid, scopeMonth, category);
    const existing = budgets.find((b) => b.id === id);
    try {
      const ref = doc(db, 'budgets', id);
      if (existing) {
        await updateDoc(ref, {
          limitCents,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          ownerId: activeUser.uid,
          month: scopeMonth,
          category,
          limitCents,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      const label = category === OVERALL_BUDGET_KEY ? 'Monthly limit' : category;
      pushToast('success', `${label} saved`, `${fmtDisplay(limitCents)} limit`);
    } catch (err) {
      pushToast('error', 'Could not save budget');
      handleFirestoreError(err, OperationType.WRITE, `budgets/${id}`);
    }
  };

  const handleDeleteBudget = async (budget: Budget) => {
    const activeUser = await ensureSignedIn();
    if (!activeUser) return;
    try {
      await deleteDoc(doc(db, 'budgets', budget.id));
      pushToast('info', 'Budget removed');
    } catch (err) {
      pushToast('error', 'Could not remove budget');
      handleFirestoreError(err, OperationType.DELETE, `budgets/${budget.id}`);
    }
  };

  const handleUpdatePreferences = async (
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
  ) => {
    if (next.currency && !auth.currentUser) {
      setPreviewCurrency(normalizeCurrencyCode(next.currency));
      pushToast('success', `Switched currency to ${normalizeCurrencyCode(next.currency)}`, 'Sign in to save this preference across devices.');
      return;
    }
    const activeUser = await ensureSignedIn();
    if (!activeUser) return;
    const merged = {
      ownerId: activeUser.uid,
      customExpenseCategories:
        next.customExpenseCategories ?? preferences.customExpenseCategories,
      customIncomeCategories:
        next.customIncomeCategories ?? preferences.customIncomeCategories,
      customPaymentMethods:
        next.customPaymentMethods ?? preferences.customPaymentMethods,
      alertThresholdPct:
        next.alertThresholdPct ?? preferences.alertThresholdPct,
      currency: normalizeCurrencyCode(next.currency ?? preferences.currency),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(doc(db, 'preferences', activeUser.uid), merged);
      pushToast('success', 'Preferences updated');
    } catch (err) {
      pushToast('error', 'Could not save preferences');
      handleFirestoreError(err, OperationType.WRITE, `preferences/${activeUser.uid}`);
    }
  };

  const handleLoadSample = async () => {
    const activeUser = await ensureSignedIn();
    if (!activeUser) return;
    setLoadingSample(true);
    try {
      const batch = writeBatch(db);
      const entries = buildSampleEntries(selectedMonth);
      for (const entry of entries) {
        const ref = doc(collection(db, 'transactions'));
        batch.set(ref, {
          ownerId: activeUser.uid,
          type: entry.type,
          amountCents: entry.amountCents,
          date: entry.date,
          month: entry.date.slice(0, 7),
          category: entry.category,
          merchant: entry.merchant,
          paymentMethod: entry.paymentMethod,
          notes: entry.notes,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      for (const b of SAMPLE_BUDGETS) {
        const bId = budgetDocId(activeUser.uid, 'default', b.category);
        if (!budgets.some((existing) => existing.id === bId)) {
          batch.set(doc(db, 'budgets', bId), {
            ownerId: activeUser.uid,
            month: 'default',
            category: b.category,
            limitCents: b.limitCents,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }
      await batch.commit();
      pushToast(
        'success',
        'Sample month loaded',
        `Added ${entries.length} entries and starter budgets for ${formatMonthLabel(selectedMonth)}.`
      );
    } catch (err) {
      pushToast('error', 'Could not load sample data');
      handleFirestoreError(err, OperationType.WRITE, 'transactions');
    } finally {
      setLoadingSample(false);
    }
  };

  const tabs: Array<{ id: ActiveTab; label: string; badge?: number }> = [
    { id: 'overview', label: 'Overview' },
    { id: 'ledger', label: 'Ledger', badge: monthTransactions.length || undefined },
    {
      id: 'budgets',
      label: 'Budgets',
      badge:
        budgetStatuses.filter((b) => b.level !== 'ok').length +
          (overallBudget && overallBudget.level !== 'ok' ? 1 : 0) || undefined,
    },
    { id: 'settings', label: 'Settings' },
  ];

  const standaloneUrl = getStandaloneUrl();

  return (
    <CurrencyProvider
      currency={activeCurrency}
      rate={rawRate}
      rateStatus={activeCurrency === 'EUR' ? 'live' : fxStatus}
      rateUpdatedAt={fxSnapshot?.updatedAt ?? null}
      rateSource={fxSnapshot?.source ?? null}
      refreshRates={refreshRates}
    >
    <div className="min-h-screen flex flex-col bg-[#FAF9F7] text-[#1A1918]">
      {/* Header */}
      <header className="sticky top-0 z-30 bg-[#FAF9F7]/95 backdrop-blur-md border-b border-[#E7E5E0] safe-area-header">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="flex items-center justify-between gap-2 sm:gap-4 h-16">
            {/* Brand & Currency Dropdown */}
            <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-[#1A1918] text-white flex items-center justify-center font-display text-lg leading-none shrink-0">
                {activeSymbol.length <= 2 ? activeSymbol : activeCurrency}
              </div>
              <h1 className="hidden min-[440px]:block text-sm sm:text-base font-semibold tracking-tight text-[#1A1918] truncate">
                Euro Ledger
              </h1>
              <div className="relative shrink-0">
                <select
                  value={activeCurrency}
                  onChange={(e) => {
                    if (e.target.value === '__more__') {
                      setActiveTab('settings');
                      return;
                    }
                    if (e.target.value) void handleUpdatePreferences({ currency: e.target.value });
                  }}
                  aria-label="Select currency"
                  title="Change currency"
                  className="appearance-none pl-2.5 pr-6 py-1.5 rounded-xl text-xs font-semibold text-[#1A1918] bg-white border border-[#DFDCD5] hover:bg-[#F3F1EC] focus:outline-none focus:border-[#1E6B4F] shadow-2xs transition-colors"
                >
                  {!POPULAR_CURRENCIES.some((c) => c.code === activeCurrency) && (
                    <option value={activeCurrency}>
                      {activeSymbol} {activeCurrency}
                    </option>
                  )}
                  {POPULAR_CURRENCIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.symbol ? `${c.symbol} ` : ''}{c.code}
                    </option>
                  ))}
                  <option value="__more__">Other code…</option>
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-[#6B6862] pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2" />
              </div>
            </div>

            {/* Month Switcher */}
            <div className="hidden md:flex items-center gap-1 px-1.5 py-1 rounded-xl bg-white border border-[#E7E5E0] shadow-xs">
              <button
                type="button"
                onClick={() => setSelectedMonth((m) => shiftMonth(m, -1))}
                className="p-1.5 rounded-lg text-[#57544E] hover:text-[#1A1918] hover:bg-[#F3F1EC] transition-colors"
                aria-label="Previous month"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-2.5 text-sm font-semibold text-[#1A1918] min-w-[145px] text-center">
                {formatMonthLabel(selectedMonth)}
              </span>
              <button
                type="button"
                onClick={() => setSelectedMonth((m) => shiftMonth(m, 1))}
                className="p-1.5 rounded-lg text-[#57544E] hover:text-[#1A1918] hover:bg-[#F3F1EC] transition-colors"
                aria-label="Next month"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {/* Actions & Auth */}
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setReceiptModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl text-xs sm:text-sm font-medium text-[#1E6B4F] bg-[#EDF7F2] border border-[#C8E4D5] hover:bg-[#DFEFE6] transition-colors"
                title="Scan multiple receipt photos"
                aria-label="Scan receipts"
              >
                <Camera className="w-4 h-4" />
                <span className="hidden sm:inline">Scan</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingEntry(null);
                  setTxModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium text-white bg-[#1A1918] hover:bg-[#2F2D2B] transition-colors"
                title="Add entry (N)"
                aria-label="Add entry"
              >
                <Plus className="w-4 h-4" />
                <span className="hidden sm:inline">Add entry</span>
              </button>

              {authReady &&
                (user ? (
                  <div className="flex items-center gap-1.5 sm:gap-2 pl-1.5 sm:pl-2 border-l border-[#DFDCD5]">
                    {user.photoURL ? (
                      <img
                        src={user.photoURL}
                        alt={user.displayName || 'Account'}
                        className="w-7 h-7 rounded-full object-cover border border-[#DFDCD5]"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <div className="w-7 h-7 rounded-full bg-[#1E6B4F] text-white text-xs font-semibold flex items-center justify-center">
                        {(user.displayName || user.email || 'U')[0].toUpperCase()}
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleSignOut()}
                      className="p-1.5 rounded-lg text-[#6B6862] hover:text-[#1A1918] hover:bg-[#F3F1EC] transition-colors"
                      title={`Sign out (${user.email})`}
                      aria-label="Sign out"
                    >
                      <LogOut className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => void ensureSignedIn()}
                    className="px-2.5 sm:px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium text-[#1A1918] bg-white border border-[#DFDCD5] hover:bg-[#F3F1EC] transition-colors whitespace-nowrap"
                  >
                    <span className="sm:hidden">Sign in</span>
                    <span className="hidden sm:inline">Sign in with Google</span>
                  </button>
                ))}
            </div>
          </div>

          {/* Mobile month switcher + Navigation Tabs */}
          <div className="flex items-center justify-between gap-4 -mb-px">
            <nav className="flex items-center gap-1 overflow-x-auto">
              {tabs.map((tab) => {
                const active = activeTab === tab.id;
                const isAlertBadge = tab.id === 'budgets' && Boolean(tab.badge);
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`relative flex items-center gap-1.5 px-3 py-2.5 text-sm font-medium whitespace-nowrap transition-colors ${
                      active ? 'text-[#1A1918]' : 'text-[#6B6862] hover:text-[#1A1918]'
                    }`}
                  >
                    {tab.label}
                    {tab.badge !== undefined && (
                      <span
                        className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full tabular-nums ${
                          isAlertBadge
                            ? 'bg-[#FDF2F2] text-[#B91C1C]'
                            : 'bg-[#ECEAE4] text-[#57544E]'
                        }`}
                      >
                        {tab.badge}
                      </span>
                    )}
                    {active && (
                      <span className="absolute left-2 right-2 bottom-0 h-0.5 rounded-full bg-[#1A1918]" />
                    )}
                  </button>
                );
              })}
            </nav>

            <div className="flex md:hidden items-center gap-0.5 pb-1">
              <button
                type="button"
                onClick={() => setSelectedMonth((m) => shiftMonth(m, -1))}
                className="p-1 text-[#57544E]"
                aria-label="Previous month"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="text-xs font-semibold text-[#1A1918] whitespace-nowrap">
                {formatMonthLabel(selectedMonth).replace(/\s(\d{4})$/, " '$1".slice(0, 0) + ' ' + selectedMonth.slice(2, 4))}
              </span>
              <button
                type="button"
                onClick={() => setSelectedMonth((m) => shiftMonth(m, 1))}
                className="p-1 text-[#57544E]"
                aria-label="Next month"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 pt-6 sm:py-8 safe-area-x safe-area-main">
        {activeCurrency !== 'EUR' && (
          <div
            role={hasLiveRate ? 'status' : 'alert'}
            className={`mb-4 px-3.5 py-2 rounded-xl border flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums ${
              !hasLiveRate && fxStatus === 'error'
                ? 'bg-[#FFFBEB] border-[#F3DEA8] text-[#92400E]'
                : 'bg-white border-[#E7E5E0] text-[#57544E]'
            }`}
          >
            <span>
              {!hasLiveRate && fxStatus === 'loading' ? (
                `Fetching live EUR → ${activeCurrency} market rate…`
              ) : !hasLiveRate ? (
                `Live rate for ${activeCurrency} is unavailable — showing original EUR values.`
              ) : (
                <>
                  Live rate: <strong className="text-[#1A1918]">1 EUR = {formatFxRateDisplay(activeRate)} {activeCurrency}</strong>
                  {fxSnapshot?.updatedAt ? ` · Updated ${fxSnapshot.updatedAt}` : ''}
                </>
              )}
            </span>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={refreshRates}
                className="inline-flex items-center gap-1 font-medium text-[#1E6B4F] hover:underline"
              >
                <RefreshCw className={`w-3 h-3 ${fxStatus === 'loading' ? 'animate-spin' : ''}`} />
                {fxStatus === 'loading' ? 'Updating…' : 'Refresh'}
              </button>
            </div>
          </div>
        )}
        {!user && showBrowserSignInLink && (
          <div className="mb-5 px-4 py-3 rounded-xl bg-white border border-[#E7E5E0] flex flex-wrap items-center justify-between gap-2 text-xs text-[#57544E]">
            <span>
              If Google Sign-In popups are blocked inside an embedded view, open the app in a full browser tab.
            </span>
            <a
              href={standaloneUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-[#1E6B4F] hover:underline"
            >
              Open in Browser to Sign In
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        )}

        {dataLoading ? (
          <div className="py-24 text-center text-sm text-[#6B6862]">Loading your ledger...</div>
        ) : activeTab === 'overview' ? (
          <OverviewView
            month={selectedMonth}
            signedIn={Boolean(user)}
            allTransactions={transactions}
            monthTransactions={monthTransactions}
            budgetStatuses={budgetStatuses}
            overallBudget={overallBudget}
            alertThresholdPct={preferences.alertThresholdPct}
            loadingSample={loadingSample}
            onAddEntry={() => {
              setEditingEntry(null);
              setTxModalOpen(true);
            }}
            onOpenImport={() => setCsvModalOpen(true)}
            onScanReceipts={() => setReceiptModalOpen(true)}
            onGoToTab={(tab) => setActiveTab(tab)}
            onLoadSample={() => void handleLoadSample()}
          />
        ) : activeTab === 'ledger' ? (
          <LedgerView
            month={selectedMonth}
            transactions={monthTransactions}
            allCategories={allCategories}
            paymentMethods={paymentMethods}
            onAdd={() => {
              setEditingEntry(null);
              setTxModalOpen(true);
            }}
            onBatchAdd={() => setBatchModalOpen(true)}
            onEdit={(tx) => {
              setEditingEntry(tx);
              setTxModalOpen(true);
            }}
            onDelete={handleDeleteTransaction}
            onOpenImport={() => setCsvModalOpen(true)}
            onScanReceipts={() => setReceiptModalOpen(true)}
          />
        ) : activeTab === 'budgets' ? (
          <BudgetsView
            month={selectedMonth}
            expenseCategories={expenseCategories}
            budgets={budgets}
            overallBudget={overallBudget}
            budgetStatuses={budgetStatuses}
            alertThresholdPct={preferences.alertThresholdPct}
            monthExpenseTotal={monthExpenseTotal}
            onSaveBudget={handleSaveBudget}
            onDeleteBudget={handleDeleteBudget}
            onUpdateThreshold={(pct) => handleUpdatePreferences({ alertThresholdPct: pct })}
          />
        ) : (
          <SettingsView
            signedIn={Boolean(user)}
            preferences={preferences}
            allTransactions={transactions}
            loadingSample={loadingSample}
            onUpdatePreferences={handleUpdatePreferences}
            onLoadSample={() => void handleLoadSample()}
          />
        )}
      </main>

      {/* Modals */}
      <TransactionModal
        open={txModalOpen}
        initialEntry={editingEntry}
        defaultMonth={selectedMonth}
        expenseCategories={expenseCategories}
        incomeCategories={incomeCategories}
        paymentMethods={paymentMethods}
        budgetStatuses={budgetStatuses}
        alertThresholdPct={preferences.alertThresholdPct}
        saving={savingTx}
        onClose={() => {
          setTxModalOpen(false);
          setEditingEntry(null);
        }}
        onSubmit={handleSaveTransaction}
        onSwitchToBatch={() => setBatchModalOpen(true)}
      />

      <BatchEntryModal
        open={batchModalOpen}
        defaultMonth={selectedMonth}
        expenseCategories={expenseCategories}
        incomeCategories={incomeCategories}
        paymentMethods={paymentMethods}
        overallBudget={overallBudget}
        alertThresholdPct={preferences.alertThresholdPct}
        saving={savingBatch}
        onClose={() => setBatchModalOpen(false)}
        onSaveBatch={handleSaveBatchEntries}
      />

      <CsvImportModal
        open={csvModalOpen}
        existingTransactions={transactions}
        importing={importingCsv}
        onClose={() => setCsvModalOpen(false)}
        onImport={handleImportCsv}
      />

      <ReceiptScanModal
        open={receiptModalOpen}
        defaultMonth={selectedMonth}
        expenseCategories={expenseCategories}
        paymentMethods={paymentMethods}
        overallBudget={overallBudget}
        alertThresholdPct={preferences.alertThresholdPct}
        saving={savingReceipts}
        onClose={() => setReceiptModalOpen(false)}
        onSaveBatch={handleSaveReceiptBatch}
      />

      {/* Toasts */}
      {toasts.length > 0 && (
        <div className="fixed right-5 safe-area-toast z-50 flex flex-col gap-2 max-w-sm w-[calc(100vw-2.5rem)]">
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`flex items-start gap-2.5 px-4 py-3 rounded-xl border shadow-lg text-xs bg-white ${
                t.tone === 'error'
                  ? 'border-[#F2CACA] text-[#991B1B]'
                  : t.tone === 'warning'
                  ? 'border-[#F3DEA8] text-[#92400E]'
                  : t.tone === 'success'
                  ? 'border-[#C8E4D5] text-[#1E6B4F]'
                  : 'border-[#E7E5E0] text-[#1A1918]'
              }`}
            >
              {t.tone === 'warning' || t.tone === 'error' ? (
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              ) : t.tone === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <Info className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <div className="flex-1 min-w-0">
                <div className="font-semibold text-[#1A1918]">{t.title}</div>
                {t.detail && <div className="text-[#57544E] mt-0.5">{t.detail}</div>}
              </div>
              <button
                type="button"
                onClick={() => setToasts((prev) => prev.filter((item) => item.id !== t.id))}
                className="text-[#9A958E] hover:text-[#1A1918]"
                aria-label="Dismiss notification"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
    </CurrencyProvider>
  );
}

export default App;

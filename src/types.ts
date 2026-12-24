import type { Timestamp } from 'firebase/firestore';

export type EntryType = 'expense' | 'income';

export interface Transaction {
  id: string;
  ownerId: string;
  type: EntryType;
  amountCents: number;
  date: string; // YYYY-MM-DD
  month: string; // YYYY-MM
  category: string;
  merchant: string;
  paymentMethod: string;
  notes: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface TransactionInput {
  type: EntryType;
  amountCents: number;
  date: string;
  category: string;
  merchant: string;
  paymentMethod: string;
  notes: string;
}

export interface Budget {
  id: string;
  ownerId: string;
  month: string; // YYYY-MM or 'default'
  category: string; // category name or '__overall__'
  limitCents: number;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface UserPreferences {
  ownerId: string;
  customExpenseCategories: string[];
  customIncomeCategories: string[];
  customPaymentMethods: string[];
  alertThresholdPct: number;
  currency?: string; // 3-letter ISO-4217 code, e.g. 'EUR', 'INR', 'USD'
  updatedAt?: Timestamp | null;
}

export type ActiveTab = 'overview' | 'ledger' | 'budgets' | 'settings';

export interface BudgetStatus {
  category: string;
  limitCents: number;
  spentCents: number;
  pct: number;
  remainingCents: number;
  monthSource: string; // exact month or 'default'
  level: 'ok' | 'warning' | 'over';
}

export interface ToastMessage {
  id: string;
  tone: 'success' | 'warning' | 'error' | 'info';
  title: string;
  detail?: string;
}

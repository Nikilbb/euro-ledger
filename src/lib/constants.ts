import type { TransactionInput } from '../types';
import { todayIso } from './format';

export const OVERALL_BUDGET_KEY = '__overall__';

export const DEFAULT_EXPENSE_CATEGORIES = [
  'Groceries',
  'Dining & Coffee',
  'Housing & Rent',
  'Transport',
  'Utilities & Internet',
  'Shopping',
  'Health & Pharmacy',
  'Travel',
  'Subscriptions',
  'Entertainment',
  'Other',
] as const;

export const DEFAULT_INCOME_CATEGORIES = [
  'Salary',
  'Freelance',
  'Refund',
  'Investments',
  'Gift',
  'Other Income',
] as const;

export const DEFAULT_PAYMENT_METHODS = [
  'Card',
  'Bank Transfer (SEPA)',
  'Cash',
  'UPI',
  'Digital Wallet',
] as const;

export const CATEGORY_COLORS: Record<string, string> = {
  Groceries: '#1E6B4F',
  'Dining & Coffee': '#B45309',
  'Housing & Rent': '#2B4C7E',
  Transport: '#4F6D7A',
  'Utilities & Internet': '#6D597A',
  Shopping: '#9B4D56',
  'Health & Pharmacy': '#2D7D7A',
  Travel: '#3B6EA5',
  Subscriptions: '#7A6F5D',
  Entertainment: '#A3623B',
  Other: '#8C8880',
  Salary: '#1E6B4F',
  Freelance: '#2B6E63',
  Refund: '#4F6D7A',
  Investments: '#2B4C7E',
  Gift: '#8C6239',
  'Other Income': '#6B6862',
};

const FALLBACK_PALETTE = [
  '#1E6B4F',
  '#2B4C7E',
  '#B45309',
  '#6D597A',
  '#2D7D7A',
  '#9B4D56',
  '#4F6D7A',
  '#7A6F5D',
];

export function getCategoryColor(category: string): string {
  if (CATEGORY_COLORS[category]) return CATEGORY_COLORS[category];
  let hash = 0;
  for (let i = 0; i < category.length; i += 1) {
    hash = (hash * 31 + category.charCodeAt(i)) | 0;
  }
  return FALLBACK_PALETTE[Math.abs(hash) % FALLBACK_PALETTE.length];
}

export function buildSampleEntries(month: string): TransactionInput[] {
  const today = todayIso();
  const maxDay = today.startsWith(month) ? Number(today.slice(8, 10)) : 28;
  const d = (day: number) => `${month}-${String(Math.min(day, maxDay)).padStart(2, '0')}`;

  return [
    {
      type: 'income',
      amountCents: 325000,
      date: d(1),
      category: 'Salary',
      merchant: 'Monthly Salary',
      paymentMethod: 'Bank Transfer (SEPA)',
      notes: 'Net monthly deposit',
    },
    {
      type: 'expense',
      amountCents: 98000,
      date: d(2),
      category: 'Housing & Rent',
      merchant: 'Apartment Rent',
      paymentMethod: 'Bank Transfer (SEPA)',
      notes: 'Standing order',
    },
    {
      type: 'expense',
      amountCents: 8450,
      date: d(3),
      category: 'Utilities & Internet',
      merchant: 'Fiber & Electricity',
      paymentMethod: 'Bank Transfer (SEPA)',
      notes: 'Monthly utilities bundle',
    },
    {
      type: 'expense',
      amountCents: 6240,
      date: d(4),
      category: 'Groceries',
      merchant: 'Fresh Market',
      paymentMethod: 'Card',
      notes: 'Weekly produce and pantry essentials',
    },
    {
      type: 'expense',
      amountCents: 1890,
      date: d(5),
      category: 'Dining & Coffee',
      merchant: 'Corner Bakery & Roasters',
      paymentMethod: 'Card',
      notes: 'Coffee and breakfast',
    },
    {
      type: 'expense',
      amountCents: 4900,
      date: d(7),
      category: 'Transport',
      merchant: 'Metro Monthly Pass',
      paymentMethod: 'Digital Wallet',
      notes: 'City transit card top-up',
    },
    {
      type: 'expense',
      amountCents: 1499,
      date: d(8),
      category: 'Subscriptions',
      merchant: 'Music & Cloud Plan',
      paymentMethod: 'Card',
      notes: 'Recurring monthly subscription',
    },
    {
      type: 'expense',
      amountCents: 7890,
      date: d(10),
      category: 'Groceries',
      merchant: 'Bio Cooperative',
      paymentMethod: 'Card',
      notes: 'Organic groceries & dairy',
    },
    {
      type: 'income',
      amountCents: 42000,
      date: d(11),
      category: 'Freelance',
      merchant: 'Advisory Invoice #104',
      paymentMethod: 'Bank Transfer (SEPA)',
      notes: 'Short consulting engagement',
    },
    {
      type: 'expense',
      amountCents: 5400,
      date: d(12),
      category: 'Dining & Coffee',
      merchant: 'Trattoria Verde',
      paymentMethod: 'Card',
      notes: 'Dinner with friends',
    },
    {
      type: 'expense',
      amountCents: 11200,
      date: d(14),
      category: 'Shopping',
      merchant: 'Nordic Home Goods',
      paymentMethod: 'Card',
      notes: 'Desk lamp and kitchen towels',
    },
    {
      type: 'expense',
      amountCents: 2650,
      date: d(16),
      category: 'Health & Pharmacy',
      merchant: 'Central Pharmacy',
      paymentMethod: 'Cash',
      notes: 'Vitamins and essentials',
    },
    {
      type: 'expense',
      amountCents: 9120,
      date: d(18),
      category: 'Groceries',
      merchant: 'Fresh Market',
      paymentMethod: 'Digital Wallet',
      notes: 'Mid-month stock up',
    },
    {
      type: 'expense',
      amountCents: 3400,
      date: d(20),
      category: 'Entertainment',
      merchant: 'Independent Cinema',
      paymentMethod: 'Card',
      notes: 'Two evening tickets & snacks',
    },
  ];
}

export const SAMPLE_BUDGETS: Array<{ category: string; limitCents: number }> = [
  { category: OVERALL_BUDGET_KEY, limitCents: 210000 },
  { category: 'Groceries', limitCents: 26000 },
  { category: 'Dining & Coffee', limitCents: 12000 },
  { category: 'Housing & Rent', limitCents: 100000 },
  { category: 'Transport', limitCents: 8000 },
  { category: 'Shopping', limitCents: 12000 },
];

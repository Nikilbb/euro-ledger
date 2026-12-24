const EUR_FORMATTER = new Intl.NumberFormat('en-IE', {
  style: 'currency',
  currency: 'EUR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const EUR_COMPACT = new Intl.NumberFormat('en-IE', {
  style: 'currency',
  currency: 'EUR',
  maximumFractionDigits: 0,
});

export function formatEur(cents: number): string {
  return EUR_FORMATTER.format(cents / 100);
}

export function formatEurSigned(cents: number): string {
  if (cents === 0) return EUR_FORMATTER.format(0);
  const abs = EUR_FORMATTER.format(Math.abs(cents) / 100);
  return cents > 0 ? `+${abs}` : `-${abs}`;
}

export function formatEurCompact(cents: number): string {
  return EUR_COMPACT.format(cents / 100);
}

export function centsToInput(cents: number): string {
  return (cents / 100).toFixed(2);
}

/**
 * Parses standard (1234.56) or European (1.234,56 / 12,50) monetary strings
 * into integer Euro cents. Returns null if invalid.
 */
export function parseEurToCents(raw: string): number | null {
  if (!raw) return null;
  let cleaned = raw
    .trim()
    .replace(/€/g, '')
    .replace(/EUR/gi, '')
    .replace(/\s+/g, '')
    .replace(/[\u00A0\u202F]/g, '');

  if (!cleaned) return null;

  // Handle parentheses as negative accounting notation (e.g. (42.50))
  const parenNeg = cleaned.startsWith('(') && cleaned.endsWith(')');
  if (parenNeg) cleaned = `-${cleaned.slice(1, -1)}`;

  const lastComma = cleaned.lastIndexOf(',');
  const lastDot = cleaned.lastIndexOf('.');

  if (lastComma > -1 && lastDot > -1) {
    if (lastComma > lastDot) {
      // European: 1.234,56
      cleaned = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      // Standard: 1,234.56
      cleaned = cleaned.replace(/,/g, '');
    }
  } else if (lastComma > -1) {
    const afterComma = cleaned.slice(lastComma + 1);
    if (afterComma.length === 1 || afterComma.length === 2) {
      cleaned = cleaned.replace(',', '.');
    } else {
      cleaned = cleaned.replace(/,/g, '');
    }
  }

  if (!/^-?\d+(\.\d{1,6})?$/.test(cleaned)) return null;
  const num = Number(cleaned);
  if (!Number.isFinite(num)) return null;
  const cents = Math.round(num * 100);
  if (Math.abs(cents) > 1_000_000_000) return null;
  return cents;
}

export function todayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function currentMonth(): string {
  return todayIso().slice(0, 7);
}

export function shiftMonth(month: string, delta: number): string {
  const [yStr, mStr] = month.split('-');
  const date = new Date(Number(yStr), Number(mStr) - 1 + delta, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export function formatMonthLabel(month: string): string {
  const [yStr, mStr] = month.split('-');
  const date = new Date(Number(yStr), Number(mStr) - 1, 1);
  return date.toLocaleDateString('en-IE', { month: 'long', year: 'numeric' });
}

export function formatShortMonth(month: string): string {
  const [yStr, mStr] = month.split('-');
  const date = new Date(Number(yStr), Number(mStr) - 1, 1);
  return date.toLocaleDateString('en-IE', { month: 'short' });
}

export function formatDateHeading(isoDate: string): string {
  const today = todayIso();
  const [y, m, d] = isoDate.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  const label = date.toLocaleDateString('en-IE', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
  if (isoDate === today) return `Today · ${label}`;
  const yd = new Date();
  yd.setDate(yd.getDate() - 1);
  const yesterdayIso = `${yd.getFullYear()}-${String(yd.getMonth() + 1).padStart(2, '0')}-${String(yd.getDate()).padStart(2, '0')}`;
  if (isoDate === yesterdayIso) return `Yesterday · ${label}`;
  return label;
}

export function formatShortDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return date.toLocaleDateString('en-IE', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function getDaysInMonth(month: string): number {
  const [y, m] = month.split('-').map(Number);
  return new Date(y, m, 0).getDate();
}

export function getLastNMonths(anchorMonth: string, count: number): string[] {
  const out: string[] = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    out.push(shiftMonth(anchorMonth, -i));
  }
  return out;
}

export function isValidIsoDate(val: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(val)) return false;
  const [y, m, d] = val.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

export function normalizeCategorySlug(category: string): string {
  return category
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'cat';
}

export function budgetDocId(ownerId: string, month: string, category: string): string {
  return `${ownerId}__${month}__${normalizeCategorySlug(category)}`;
}

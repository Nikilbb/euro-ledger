export interface FxRatesSnapshot {
  base: 'EUR';
  rates: Record<string, number>;
  updatedAt: string;
  fetchedAtMs: number;
  source: string;
}

const PRIMARY_URL = 'https://open.er-api.com/v6/latest/EUR';
const FALLBACK_URL = 'https://api.frankfurter.dev/v1/latest?base=EUR';

async function fetchJsonWithTimeout(url: string, timeoutMs = 6000): Promise<unknown> {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    globalThis.clearTimeout(timer);
  }
}

function sanitizeRates(raw: unknown): Record<string, number> {
  const out: Record<string, number> = { EUR: 1 };
  if (!raw || typeof raw !== 'object') return out;
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    const code = key.trim().toUpperCase();
    if (/^[A-Z]{3}$/.test(code) && typeof val === 'number' && Number.isFinite(val) && val > 0) {
      out[code] = val;
    }
  }
  out.EUR = 1;
  return out;
}

export async function fetchLiveEurRates(): Promise<FxRatesSnapshot> {
  // Primary: open.er-api.com (166 global currencies, free, CORS-enabled, no API key)
  try {
    const data = (await fetchJsonWithTimeout(PRIMARY_URL)) as {
      result?: string;
      rates?: Record<string, number>;
      time_last_update_utc?: string;
    };
    if (data?.result === 'success' && data.rates && Object.keys(data.rates).length > 5) {
      const updated = data.time_last_update_utc
        ? new Date(data.time_last_update_utc).toLocaleDateString('en-IE', {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
          })
        : new Date().toLocaleDateString('en-IE', {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
          });
      return {
        base: 'EUR',
        rates: sanitizeRates(data.rates),
        updatedAt: updated,
        fetchedAtMs: Date.now(),
        source: 'ExchangeRate-API',
      };
    }
  } catch {
    // Fall through to ECB Frankfurter fallback
  }

  // Fallback: api.frankfurter.dev (ECB daily reference rates)
  const fallback = (await fetchJsonWithTimeout(FALLBACK_URL)) as {
    date?: string;
    rates?: Record<string, number>;
  };
  if (fallback?.rates && Object.keys(fallback.rates).length > 5) {
    return {
      base: 'EUR',
      rates: sanitizeRates(fallback.rates),
      updatedAt: fallback.date || 'Today',
      fetchedAtMs: Date.now(),
      source: 'ECB (Frankfurter)',
    };
  }

  throw new Error('Could not load live exchange rates.');
}

export function convertFromEurMinor(eurMinor: number, rate: number): number {
  if (!Number.isFinite(rate) || rate <= 0) return eurMinor;
  return Math.round(eurMinor * rate);
}

export function convertToEurMinor(displayMinor: number, rate: number): number {
  if (!Number.isFinite(rate) || rate <= 0) return displayMinor;
  return Math.round(displayMinor / rate);
}

export function formatFxRateDisplay(rate: number): string {
  if (!Number.isFinite(rate) || rate <= 0) return '1';
  if (rate >= 100) return rate.toFixed(2);
  if (rate >= 10) return rate.toFixed(2);
  if (rate >= 1) return rate.toFixed(3);
  return rate.toFixed(4);
}

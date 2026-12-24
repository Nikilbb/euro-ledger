import React, { createContext, useContext, useMemo } from 'react';
import {
  DEFAULT_CURRENCY,
  formatMinorToInput,
  formatMoney,
  formatMoneyCompact,
  formatMoneySigned,
  getCurrencyName,
  getCurrencySymbol,
  isZeroDecimalCurrency,
  normalizeCurrencyCode,
} from './currency';
import { convertFromEurMinor, convertToEurMinor } from './fx';

export type FxRateStatus = 'idle' | 'loading' | 'live' | 'error';

export interface CurrencyContextValue {
  /** Requested display currency code (e.g. 'INR') */
  currency: string;
  /** Currency actually used for rendering ('EUR' only if live rate failed for non-EUR) */
  effectiveCurrency: string;
  symbol: string;
  name: string;
  isZeroDecimal: boolean;
  /** Multiplier from base EUR to effectiveCurrency (1 when EUR or unavailable) */
  rate: number;
  rateStatus: FxRateStatus;
  rateUpdatedAt: string | null;
  rateSource: string | null;
  refreshRates: () => void;
  /** Formats a base-EUR minor-unit amount in the effective display currency using live FX */
  format: (eurMinorUnits: number) => string;
  /** Formats a signed base-EUR minor-unit amount in the effective display currency */
  formatSigned: (eurMinorUnits: number) => string;
  /** Formats a compact base-EUR minor-unit amount (for chart axes) */
  formatCompact: (eurMinorUnits: number) => string;
  /** Converts a base-EUR minor-unit amount into an editable input string in effectiveCurrency */
  formatInput: (eurMinorUnits: number) => string;
  /** Formats a raw minor-unit amount already in effectiveCurrency (no FX multiplication) */
  formatDisplayRaw: (displayMinorUnits: number) => string;
  /** Formats a signed raw minor-unit amount already in effectiveCurrency */
  formatDisplayRawSigned: (displayMinorUnits: number) => string;
  /** Converts a minor-unit amount typed in effectiveCurrency back to base EUR minor units */
  toBaseEurMinor: (displayMinorUnits: number) => number;
  /** Converts base EUR minor units to display minor units */
  toDisplayMinor: (eurMinorUnits: number) => number;
}

const DEFAULT_VALUE: CurrencyContextValue = {
  currency: DEFAULT_CURRENCY,
  effectiveCurrency: DEFAULT_CURRENCY,
  symbol: '€',
  name: 'Euro',
  isZeroDecimal: false,
  rate: 1,
  rateStatus: 'live',
  rateUpdatedAt: null,
  rateSource: null,
  refreshRates: () => undefined,
  format: (v) => formatMoney(v, DEFAULT_CURRENCY),
  formatSigned: (v) => formatMoneySigned(v, DEFAULT_CURRENCY),
  formatCompact: (v) => formatMoneyCompact(v, DEFAULT_CURRENCY),
  formatInput: (v) => formatMinorToInput(v, DEFAULT_CURRENCY),
  formatDisplayRaw: (v) => formatMoney(v, DEFAULT_CURRENCY),
  formatDisplayRawSigned: (v) => formatMoneySigned(v, DEFAULT_CURRENCY),
  toBaseEurMinor: (v) => v,
  toDisplayMinor: (v) => v,
};

const CurrencyContext = createContext<CurrencyContextValue>(DEFAULT_VALUE);

export function CurrencyProvider({
  currency,
  rate,
  rateStatus,
  rateUpdatedAt,
  rateSource,
  refreshRates,
  children,
}: {
  currency: string;
  rate: number | null;
  rateStatus: FxRateStatus;
  rateUpdatedAt: string | null;
  rateSource: string | null;
  refreshRates: () => void;
  children: React.ReactNode;
}) {
  const value = useMemo<CurrencyContextValue>(() => {
    const requested = normalizeCurrencyCode(currency);
    const hasValidRate =
      requested === DEFAULT_CURRENCY || (typeof rate === 'number' && Number.isFinite(rate) && rate > 0);
    const effective = hasValidRate ? requested : DEFAULT_CURRENCY;
    const activeRate = effective === DEFAULT_CURRENCY ? 1 : (rate as number);

    return {
      currency: requested,
      effectiveCurrency: effective,
      symbol: getCurrencySymbol(effective),
      name: getCurrencyName(effective),
      isZeroDecimal: isZeroDecimalCurrency(effective),
      rate: activeRate,
      rateStatus,
      rateUpdatedAt,
      rateSource,
      refreshRates,
      format: (eurMinor) => formatMoney(convertFromEurMinor(eurMinor, activeRate), effective),
      formatSigned: (eurMinor) =>
        formatMoneySigned(convertFromEurMinor(eurMinor, activeRate), effective),
      formatCompact: (eurMinor) =>
        formatMoneyCompact(convertFromEurMinor(eurMinor, activeRate), effective),
      formatInput: (eurMinor) =>
        formatMinorToInput(convertFromEurMinor(eurMinor, activeRate), effective),
      formatDisplayRaw: (displayMinor) => formatMoney(displayMinor, effective),
      formatDisplayRawSigned: (displayMinor) => formatMoneySigned(displayMinor, effective),
      toBaseEurMinor: (displayMinor) => convertToEurMinor(displayMinor, activeRate),
      toDisplayMinor: (eurMinor) => convertFromEurMinor(eurMinor, activeRate),
    };
  }, [currency, rate, rateStatus, rateUpdatedAt, rateSource, refreshRates]);

  return <CurrencyContext.Provider value={value}>{children}</CurrencyContext.Provider>;
}

export function useCurrency(): CurrencyContextValue {
  return useContext(CurrencyContext);
}

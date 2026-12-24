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

export interface CurrencyContextValue {
  currency: string;
  symbol: string;
  name: string;
  isZeroDecimal: boolean;
  format: (minorUnits: number) => string;
  formatSigned: (minorUnits: number) => string;
  formatCompact: (minorUnits: number) => string;
  formatInput: (minorUnits: number) => string;
}

const DEFAULT_VALUE: CurrencyContextValue = {
  currency: DEFAULT_CURRENCY,
  symbol: '€',
  name: 'Euro',
  isZeroDecimal: false,
  format: (v) => formatMoney(v, DEFAULT_CURRENCY),
  formatSigned: (v) => formatMoneySigned(v, DEFAULT_CURRENCY),
  formatCompact: (v) => formatMoneyCompact(v, DEFAULT_CURRENCY),
  formatInput: (v) => formatMinorToInput(v, DEFAULT_CURRENCY),
};

const CurrencyContext = createContext<CurrencyContextValue>(DEFAULT_VALUE);

export function CurrencyProvider({
  currency,
  children,
}: {
  currency: string;
  children: React.ReactNode;
}) {
  const value = useMemo<CurrencyContextValue>(() => {
    const code = normalizeCurrencyCode(currency);
    return {
      currency: code,
      symbol: getCurrencySymbol(code),
      name: getCurrencyName(code),
      isZeroDecimal: isZeroDecimalCurrency(code),
      format: (v) => formatMoney(v, code),
      formatSigned: (v) => formatMoneySigned(v, code),
      formatCompact: (v) => formatMoneyCompact(v, code),
      formatInput: (v) => formatMinorToInput(v, code),
    };
  }, [currency]);

  return <CurrencyContext.Provider value={value}>{children}</CurrencyContext.Provider>;
}

export function useCurrency(): CurrencyContextValue {
  return useContext(CurrencyContext);
}

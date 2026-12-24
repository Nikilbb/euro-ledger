import { isValidIsoDate, parseEurToCents, todayIso } from './format';

export type OcrConfidence = 'high' | 'medium' | 'none';

export interface ParsedReceipt {
  amountCents: number | null;
  amountConfidence: OcrConfidence;
  date: string;
  merchant: string;
  category: string;
  rawText: string;
}

const TOTAL_KEYWORDS = [
  'grand total',
  'total due',
  'amount due',
  'total eur',
  'total to pay',
  'balance due',
  'gesamtbetrag',
  'endbetrag',
  'zu zahlen',
  'summe',
  'gesamt',
  'total ttc',
  'net a payer',
  'montant total',
  'importe total',
  'totale',
  'totaal',
  'te betalen',
  'total',
];

const EXCLUDE_TOTAL_KEYWORDS = [
  'subtotal',
  'sub-total',
  'sub total',
  'zwischensumme',
  'sous-total',
  'tax',
  'vat',
  'mwst',
  'tva',
  'btw',
  'iva',
  'change',
  'rückgeld',
  'rendu',
  'cash tendered',
  'discount',
  'rabatt',
  'saved',
  'points',
  'balance',
  'rounding',
];

const BOILERPLATE_MERCHANT =
  /^(receipt|tax\s*invoice|invoice|welcome|thank\s*you|thanks|customer\s*copy|merchant\s*copy|duplicate|bon|quittung|beleg|ticket|facture|kassenbon|date|time|tel|phone|fax|vat|ust|nif|iban|bic|card|visa|mastercard|www\.|http)/i;

const MONTH_MAP: Record<string, string> = {
  jan: '01',
  january: '01',
  feb: '02',
  february: '02',
  mar: '03',
  march: '03',
  apr: '04',
  april: '04',
  may: '05',
  jun: '06',
  june: '06',
  jul: '07',
  july: '07',
  aug: '08',
  august: '08',
  sep: '09',
  sept: '09',
  september: '09',
  oct: '10',
  october: '10',
  nov: '11',
  november: '11',
  dec: '12',
  december: '12',
};

/**
 * Downscales huge phone photos and boosts contrast/grayscale slightly
 * on an offscreen canvas so Tesseract reads receipt digits much more reliably.
 */
export async function preprocessReceiptImage(file: File): Promise<Blob | File> {
  if (typeof document === 'undefined' || typeof createImageBitmap === 'undefined') {
    return file;
  }
  try {
    const bitmap = await createImageBitmap(file);
    const maxDim = 1600;
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      bitmap.close();
      return file;
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();

    // Light grayscale + contrast stretch
    const imgData = ctx.getImageData(0, 0, width, height);
    const data = imgData.data;
    const contrast = 1.28;
    for (let i = 0; i < data.length; i += 4) {
      const gray = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      const boosted = Math.max(0, Math.min(255, (gray - 128) * contrast + 132));
      data[i] = boosted;
      data[i + 1] = boosted;
      data[i + 2] = boosted;
    }
    ctx.putImageData(imgData, 0, 0);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.9)
    );
    return blob || file;
  } catch {
    return file;
  }
}

function extractMoneyCandidates(line: string, allowInteger = false): number[] {
  // Normalize common OCR quirks around currency amounts
  const cleaned = line
    .replace(/([€₹$£¥]|EUR|INR|USD|GBP|AED|CHF|Rs\.?)\s*[Oo](?=[.,]?\d)/gi, '$10')
    .replace(/(\d)[Oo](?=[.,]\d{2}\b)/g, '$10')
    .replace(/(\d)[,.]\s+(\d{2}\b)/g, '$1.$2');

  const curPat = '(?:€|₹|\\$|£|¥|₩|₺|฿|₱|₫|(?:EUR|INR|USD|GBP|JPY|AED|CAD|AUD|CHF|SGD|CNY|KRW|SEK|NOK|DKK|PLN|BRL|MXN|ZAR|TRY|SAR|QAR|PKR|BDT|LKR|NPR|Rs\\.?)\\s*)';
  const curSuffixPat = '(?:\\s*(?:€|₹|\\$|£|¥|₩|₺|฿|₱|₫|EUR|INR|USD|GBP|JPY|AED|CAD|AUD|CHF|SGD|CNY|KRW|SEK|NOK|DKK|PLN|BRL|MXN|ZAR|TRY|SAR|QAR|PKR|BDT|LKR|NPR|Rs\\.?))';
  const numPat = allowInteger
    ? '(\\d{1,3}(?:[.,\\s]\\d{3})+(?:[.,]\\d{2})?|\\d+(?:[.,]\\d{2})?)(?!\\d)'
    : '(\\d{1,3}(?:[.,\\s]\\d{3})*[.,]\\d{2}|\\d+[.,]\\d{2})(?!\\d)';

  const regex = new RegExp(`${curPat}?${numPat}${curSuffixPat}?`, 'gi');
  const results: number[] = [];
  let match: RegExpExecArray | null;
  while ((match = regex.exec(cleaned)) !== null) {
    const token = match[1].replace(/\s+/g, '');
    // Skip obvious years (e.g. 2024..2035) when integer fallback is enabled
    if (allowInteger && /^20[23]\d$/.test(token)) continue;
    const cents = parseEurToCents(token);
    if (cents !== null && cents > 0 && cents <= 50_000_000) {
      results.push(cents);
    }
  }
  return results;
}

function extractAmount(lines: string[]): { cents: number | null; confidence: OcrConfidence } {
  const scored: Array<{ cents: number; score: number }> = [];
  const hasAnyCurrencyRe = /[€₹$£¥₩₺฿₱₫]|\b(eur|inr|usd|gbp|jpy|aed|cad|aud|chf|sgd|cny|krw|sek|nok|dkk|pln|brl|mxn|zar|try|sar|qar|pkr|bdt|lkr|npr|rs\.?)\b/i;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const lower = line.toLowerCase();
    const hasCurrency = hasAnyCurrencyRe.test(line);

    const isExcluded = EXCLUDE_TOTAL_KEYWORDS.some((kw) => lower.includes(kw));
    let matchedKeywordRank = 0;
    for (let k = 0; k < TOTAL_KEYWORDS.length; k += 1) {
      if (lower.includes(TOTAL_KEYWORDS[k])) {
        matchedKeywordRank = TOTAL_KEYWORDS.length - k;
        break;
      }
    }

    const amounts = extractMoneyCandidates(line, matchedKeywordRank > 0 || hasCurrency);

    if (matchedKeywordRank > 0 && !isExcluded) {
      if (amounts.length > 0) {
        const lastAmt = amounts[amounts.length - 1];
        scored.push({
          cents: lastAmt,
          score: 100 + matchedKeywordRank + (hasCurrency ? 15 : 0) + (i / Math.max(1, lines.length)) * 10,
        });
      } else if (i + 1 < lines.length) {
        // Sometimes the TOTAL label is on one line and the amount is on the next
        const nextAmounts = extractMoneyCandidates(lines[i + 1], true);
        if (nextAmounts.length > 0) {
          scored.push({
            cents: nextAmounts[nextAmounts.length - 1],
            score: 85 + matchedKeywordRank,
          });
        }
      }
    } else if (!isExcluded && amounts.length > 0) {
      const lastAmt = amounts[amounts.length - 1];
      if (hasCurrency) {
        scored.push({ cents: lastAmt, score: 45 + (i / Math.max(1, lines.length)) * 10 });
      } else {
        scored.push({ cents: lastAmt, score: 15 + (i / Math.max(1, lines.length)) * 5 });
      }
    }
  }

  if (scored.length === 0) return { cents: null, confidence: 'none' };

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return b.cents - a.cents;
  });

  const best = scored[0];
  if (best.score >= 85) return { cents: best.cents, confidence: 'high' };
  return { cents: best.cents, confidence: 'medium' };
}

function extractDate(text: string): string {
  // 1) YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = text.match(/\b(20\d{2})[-/.](0?[1-9]|1[0-2])[-/.](0?[1-9]|[12]\d|3[01])\b/);
  if (isoMatch) {
    const candidate = `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}-${isoMatch[3].padStart(2, '0')}`;
    if (isValidIsoDate(candidate)) return candidate;
  }

  // 2) DD/MM/YYYY or DD.MM.YYYY or DD-MM-YYYY
  const euMatch = text.match(/\b(0?[1-9]|[12]\d|3[01])[-/.](0?[1-9]|1[0-2])[-/.](20\d{2})\b/);
  if (euMatch) {
    const candidate = `${euMatch[3]}-${euMatch[2].padStart(2, '0')}-${euMatch[1].padStart(2, '0')}`;
    if (isValidIsoDate(candidate)) return candidate;
  }

  // 3) DD/MM/YY or DD.MM.YY
  const shortEuMatch = text.match(/\b(0?[1-9]|[12]\d|3[01])[-/.](0?[1-9]|1[0-2])[-/.](\d{2})\b/);
  if (shortEuMatch) {
    const year = `20${shortEuMatch[3]}`;
    const candidate = `${year}-${shortEuMatch[2].padStart(2, '0')}-${shortEuMatch[1].padStart(2, '0')}`;
    if (isValidIsoDate(candidate)) return candidate;
  }

  // 4) DD Mon YYYY (e.g. 24 Dec 2026)
  const namedMatch = text.match(
    /\b(0?[1-9]|[12]\d|3[01])\s+([A-Za-z]{3,9})\.?\s+(20\d{2})\b/
  );
  if (namedMatch) {
    const mNum = MONTH_MAP[namedMatch[2].toLowerCase()];
    if (mNum) {
      const candidate = `${namedMatch[3]}-${mNum}-${namedMatch[1].padStart(2, '0')}`;
      if (isValidIsoDate(candidate)) return candidate;
    }
  }

  return todayIso();
}

function extractMerchant(lines: string[], fallbackName: string): string {
  for (let i = 0; i < Math.min(lines.length, 6); i += 1) {
    const line = lines[i].replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9&'.-]+$/g, '').trim();
    if (line.length < 3 || line.length > 60) continue;
    if (BOILERPLATE_MERCHANT.test(line)) continue;
    // Skip lines that are mostly digits / punctuation
    const letters = (line.match(/[A-Za-z]/g) || []).length;
    if (letters < 3 || letters / line.length < 0.45) continue;
    return line.slice(0, 120);
  }
  const cleanFile = fallbackName
    .replace(/\.[^.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .trim();
  return (cleanFile || 'Scanned receipt').slice(0, 120);
}

function guessCategory(fullText: string, availableCategories: string[]): string {
  const lower = fullText.toLowerCase();
  const rules: Array<{ target: string; pattern: RegExp }> = [
    {
      target: 'Groceries',
      pattern:
        /\b(lidl|aldi|carrefour|tesco|rewe|edeka|spar|albert\s*heijn|jumbo|monoprix|auchan|mercadona|supermarket|grocery|groceries|market|bio\b|produce|fresh\s*mart|bakery|bäckerei|boulangerie|milk|bread|fruit|veg)\b/,
    },
    {
      target: 'Dining & Coffee',
      pattern:
        /\b(cafe|café|coffee|espresso|latte|cappuccino|starbucks|costa|restaurant|bistro|trattoria|pizzeria|pizza|burger|sushi|bar\b|pub\b|diner|lunch|dinner|breakfast|kitchen|roasters)\b/,
    },
    {
      target: 'Transport',
      pattern:
        /\b(uber|bolt|taxi|cab|metro|tram|train|rail|bahn|sncf|renfe|trenitalia|bus\b|shell|bp\b|totalenergies|esso|fuel|petrol|diesel|parking|garage|toll|transit)\b/,
    },
    {
      target: 'Health & Pharmacy',
      pattern:
        /\b(pharmacy|apotheke|pharmacie|farmacia|apotheek|boots|dm\b|rossmann|hospital|clinic|doctor|dental|medicine|vitamin|rx)\b/,
    },
    {
      target: 'Travel',
      pattern:
        /\b(hotel|hostel|airbnb|booking\.com|ryanair|easyjet|lufthansa|klm|air\s*france|airline|flight|boarding|luggage|airport)\b/,
    },
    {
      target: 'Utilities & Internet',
      pattern:
        /\b(electricity|electric|water|gas\s*bill|internet|fiber|broadband|mobile|vodafone|orange|telekom|o2|utility|utilities)\b/,
    },
    {
      target: 'Entertainment',
      pattern:
        /\b(cinema|movie|theatre|theater|concert|museum|gallery|ticket|bowling|netflix|spotify|disney|event)\b/,
    },
    {
      target: 'Shopping',
      pattern:
        /\b(ikea|zara|h&m|uniqlo|amazon|decathlon|mediamarkt|saturn|fnac|apple|nike|adidas|store|shop|apparel|clothing|electronics)\b/,
    },
    {
      target: 'Subscriptions',
      pattern: /\b(subscription|membership|monthly\s*plan|saas|icloud|google\s*one|prime)\b/,
    },
  ];

  for (const rule of rules) {
    if (rule.pattern.test(lower)) {
      const exact = availableCategories.find((c) => c.toLowerCase() === rule.target.toLowerCase());
      if (exact) return exact;
    }
  }
  return availableCategories.includes('Other')
    ? 'Other'
    : availableCategories[0] || 'Other';
}

export function parseReceiptText(
  rawText: string,
  fileName: string,
  expenseCategories: string[]
): ParsedReceipt {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const { cents, confidence } = extractAmount(lines);
  const date = extractDate(rawText);
  const merchant = extractMerchant(lines, fileName);
  const category = guessCategory(`${merchant}\n${rawText}`, expenseCategories);

  return {
    amountCents: cents,
    amountConfidence: confidence,
    date,
    merchant,
    category,
    rawText: rawText.trim(),
  };
}

// Rescales the LEADING quantity of a free-text ingredient line (e.g. "400 g linte verde" at
// ratio 3 -> "1200 g linte verde") for the portions stepper in RecipeDetailView. Ingredients are
// stored as plain strings, not structured amount/unit/name, so this works by pattern-matching
// just the quantity at the very start of the line and leaving everything after it untouched —
// it does not understand the line as a whole, and a line with no recognizable leading quantity
// (no number at all, a quantity buried mid-sentence, or anything else these patterns miss) is
// returned exactly as written rather than guessed at. That's a deliberate, narrower scope than a
// real structured ingredient model would give you — see readme.MD's Design Decisions for why.

const VULGAR_FRACTIONS: Record<string, number> = {
  "¼": 0.25,
  "½": 0.5,
  "¾": 0.75,
  "⅓": 1 / 3,
  "⅔": 2 / 3,
  "⅕": 0.2,
  "⅖": 0.4,
  "⅗": 0.6,
  "⅘": 0.8,
  "⅙": 1 / 6,
  "⅚": 5 / 6,
  "⅛": 0.125,
  "⅜": 0.375,
  "⅝": 0.625,
  "⅞": 0.875,
};
const FRACTION_CHARS = Object.keys(VULGAR_FRACTIONS).join("");

// Tried in this order: a range needs checking before a bare number (which would otherwise match
// just its first half), and a mixed number before a bare fraction (which would otherwise match
// just the fractional part and strand the leading whole number in the "rest of the line" tail).
const RANGE_RE = new RegExp(`^(\\d+(?:[.,]\\d+)?)\\s*-\\s*(\\d+(?:[.,]\\d+)?)`);
const MIXED_ASCII_FRACTION_RE = /^(\d+)\s+(\d+)\/(\d+)\b/;
const MIXED_UNICODE_FRACTION_RE = new RegExp(`^(\\d+)([${FRACTION_CHARS}])`);
const BARE_UNICODE_FRACTION_RE = new RegExp(`^([${FRACTION_CHARS}])`);
const BARE_ASCII_FRACTION_RE = /^(\d+)\/(\d+)\b/;
const BARE_NUMBER_RE = /^(\d+(?:[.,]\d+)?)/;

function toNumber(raw: string): number {
  return Number(raw.replace(",", "."));
}

// Collapses to a plain integer when the result lands on (or within float noise of) one, and
// otherwise keeps at most 2 decimal places with no trailing zeros — "500", "1.5", "0.33", never
// "500.00" or "1.50".
function formatScaledNumber(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  if (Number.isInteger(rounded)) return String(rounded);
  return rounded.toFixed(2).replace(/0$/, "").replace(/\.$/, "");
}

export function scaleIngredientQuantity(text: string, ratio: number): string {
  if (ratio === 1) return text;

  const range = text.match(RANGE_RE);
  if (range) {
    const low = formatScaledNumber(toNumber(range[1]) * ratio);
    const high = formatScaledNumber(toNumber(range[2]) * ratio);
    return `${low}-${high}${text.slice(range[0].length)}`;
  }

  const mixedAscii = text.match(MIXED_ASCII_FRACTION_RE);
  if (mixedAscii) {
    const value = Number(mixedAscii[1]) + Number(mixedAscii[2]) / Number(mixedAscii[3]);
    return `${formatScaledNumber(value * ratio)}${text.slice(mixedAscii[0].length)}`;
  }

  const mixedUnicode = text.match(MIXED_UNICODE_FRACTION_RE);
  if (mixedUnicode) {
    const value = Number(mixedUnicode[1]) + VULGAR_FRACTIONS[mixedUnicode[2]];
    return `${formatScaledNumber(value * ratio)}${text.slice(mixedUnicode[0].length)}`;
  }

  const bareUnicode = text.match(BARE_UNICODE_FRACTION_RE);
  if (bareUnicode) {
    const value = VULGAR_FRACTIONS[bareUnicode[1]];
    return `${formatScaledNumber(value * ratio)}${text.slice(bareUnicode[0].length)}`;
  }

  const bareAscii = text.match(BARE_ASCII_FRACTION_RE);
  if (bareAscii) {
    const value = Number(bareAscii[1]) / Number(bareAscii[2]);
    return `${formatScaledNumber(value * ratio)}${text.slice(bareAscii[0].length)}`;
  }

  const bareNumber = text.match(BARE_NUMBER_RE);
  if (bareNumber) {
    return `${formatScaledNumber(toNumber(bareNumber[1]) * ratio)}${text.slice(bareNumber[0].length)}`;
  }

  return text;
}

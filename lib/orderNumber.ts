const TURKISH_ASCII_MAP: Record<string, string> = {
  ç: 'C',
  Ç: 'C',
  ğ: 'G',
  Ğ: 'G',
  ı: 'I',
  I: 'I',
  i: 'I',
  İ: 'I',
  ö: 'O',
  Ö: 'O',
  ş: 'S',
  Ş: 'S',
  ü: 'U',
  Ü: 'U',
};

function toAsciiUpper(input: string): string {
  return String(input || '')
    .replace(/[çÇğĞıIiİöÖşŞüÜ]/g, (ch) => TURKISH_ASCII_MAP[ch] || ch)
    .toUpperCase();
}

/**
 * Extracts 2-letter uppercase initials from a customer's full name.
 * - "Hakan Koçpınar" -> "HK"
 * - "Mehmet Ali Yılmaz" -> "MY"
 * - "İbrahim Çelik" -> "IC"
 * - "Hakan" -> "HA"
 * - Empty / non-alphabetic -> "SD"
 */
export function extractCustomerInitials(customerName?: string | null): string {
  const words = String(customerName || '')
    .trim()
    .split(/\s+/)
    .map((word) => toAsciiUpper(word).replace(/[^A-Z]/g, ''))
    .filter(Boolean);

  if (words.length >= 2) {
    return `${words[0][0]}${words[words.length - 1][0]}`;
  }
  if (words.length === 1) {
    if (words[0].length >= 2) return words[0].slice(0, 2);
    return `${words[0][0]}S`;
  }
  return 'SD';
}

/**
 * Formats a sequential order number starting from 1 with customer initials prefix.
 * Examples: "HK-1", "AY-2", "IC-3"
 */
export function formatOrderNumber(
  customerName: string | null | undefined,
  sequence: number
): string {
  const seq = Math.max(1, Math.floor(Number(sequence) || 1));
  return `${extractCustomerInitials(customerName)}-${seq}`;
}

/**
 * Normalizes a user-typed order number for tracking lookup (e.g. "#iç 1" -> "IC-1").
 */
export function normalizeOrderNumberInput(raw: string): string {
  const cleaned = toAsciiUpper(String(raw || '').replace(/^#/, '').trim())
    .replace(/\s*-\s*/g, '-')
    .replace(/\s+/g, '-');
  return cleaned;
}

// Güçlü Şifre Politikası (istemci + sunucu ortak)
// Kurallar: en az 8 karakter, büyük harf, küçük harf, rakam, özel karakter, boşluk yok,
// yaygın/tahmin edilebilir şifreler ve e-posta / isim içeren şifreler reddedilir.

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;

const UPPER_RE = /[A-ZÇĞİÖŞÜ]/;
const LOWER_RE = /[a-zçğıöşü]/;
const DIGIT_RE = /[0-9]/;
const SPECIAL_RE = /[^A-Za-z0-9ÇĞİÖŞÜçğıöşü\s]/;
const WHITESPACE_RE = /\s/;

const COMMON_PASSWORDS = [
  '123456', '1234567', '12345678', '123456789', '1234567890', 'password', 'parola', 'sifre',
  'şifre', 'qwerty', 'qwerty123', 'abc123', '111111', '000000', 'admin', 'admin123',
  'iloveyou', 'welcome', 'letmein', 'sandvic', 'sandwich', 'galatasaray', 'fenerbahce',
  'besiktas', 'trabzonspor', 'torbali', 'izmir', 'turkiye', 'türkiye', 'asdfgh', 'zxcvbn'
];

const SEQUENTIAL_PATTERNS = [
  '0123456789',
  '9876543210',
  'abcdefghijklmnopqrstuvwxyz',
  'zyxwvutsrqponmlkjihgfedcba',
  'qwertyuiop',
  'asdfghjkl',
  'zxcvbnm'
];

function hasSequentialRun(password = '', runLength = 4) {
  const lower = String(password || '').toLowerCase();
  if (lower.length < runLength) return false;
  for (let i = 0; i <= lower.length - runLength; i++) {
    const chunk = lower.slice(i, i + runLength);
    if (SEQUENTIAL_PATTERNS.some((seq) => seq.includes(chunk))) {
      return true;
    }
  }
  return false;
}

/**
 * Şifrenin her bir kuralı karşılayıp karşılamadığını döndürür (canlı gösterge için).
 */
export function getPasswordChecks(password = '') {
  const pw = String(password || '');
  return [
    { key: 'length', label: `En az ${PASSWORD_MIN_LENGTH} karakter`, ok: pw.length >= PASSWORD_MIN_LENGTH },
    { key: 'upper', label: 'En az 1 büyük harf (A-Z)', ok: UPPER_RE.test(pw) },
    { key: 'lower', label: 'En az 1 küçük harf (a-z)', ok: LOWER_RE.test(pw) },
    { key: 'digit', label: 'En az 1 rakam (0-9)', ok: DIGIT_RE.test(pw) },
    { key: 'special', label: 'En az 1 noktalama / özel karakter (. , ! ? @ # * - _ vb.)', ok: SPECIAL_RE.test(pw) },
    { key: 'space', label: 'Boşluk içermemeli', ok: pw.length > 0 && !WHITESPACE_RE.test(pw) }
  ];
}

function normalizeForCompare(value = '') {
  return String(value || '')
    .toLocaleLowerCase('tr-TR')
    .replace(/[^a-z0-9çğıöşü]/g, '');
}

/**
 * 0-4 arası güç puanı (gösterge çubuğu için).
 */
export function getPasswordStrength(password = '') {
  const checks = getPasswordChecks(password);
  const passed = checks.filter((c) => c.ok).length;
  const pw = String(password || '');
  let score = 0;
  if (passed >= 3) score = 1;
  if (passed >= 5) score = 2;
  if (passed === checks.length) score = 3;
  if (passed === checks.length && pw.length >= 12) score = 4;
  const labels = ['Çok Zayıf', 'Zayıf', 'Orta', 'Güçlü', 'Çok Güçlü'];
  return { score, label: labels[score] };
}

/**
 * Şifreyi tüm kurallara göre doğrular.
 * @returns {{ valid: boolean, error: string, failed: string[] }}
 */
export function validatePasswordStrength(password, context = {}) {
  const pw = String(password ?? '');

  if (!pw) {
    return { valid: false, error: 'Lütfen bir şifre belirleyiniz.', failed: ['length'] };
  }
  if (pw.length > PASSWORD_MAX_LENGTH) {
    return { valid: false, error: `Şifre en fazla ${PASSWORD_MAX_LENGTH} karakter olabilir.`, failed: ['length'] };
  }

  const failedChecks = getPasswordChecks(pw).filter((c) => !c.ok);
  if (failedChecks.length > 0) {
    return {
      valid: false,
      error: `Şifreniz yeterince güçlü değil. Eksik kurallar: ${failedChecks.map((c) => c.label).join(', ')}.`,
      failed: failedChecks.map((c) => c.key)
    };
  }

  const normalized = normalizeForCompare(pw);
  const isCommon = COMMON_PASSWORDS.some((common) => {
    const c = normalizeForCompare(common);
    return c && (normalized === c || (c.length >= 6 && normalized.includes(c)));
  });
  if (isCommon) {
    return {
      valid: false,
      error: 'Bu şifre çok yaygın ve kolay tahmin edilebilir. Lütfen daha özgün bir şifre seçiniz.',
      failed: ['common']
    };
  }

  // Aynı karakterin 4+ kez art arda tekrarı (aaaa, Aaaa, 1111)
  if (/(.)\1{3,}/iu.test(pw)) {
    return {
      valid: false,
      error: 'Şifrede aynı karakter 4 kez veya daha fazla art arda tekrar edemez.',
      failed: ['repeat']
    };
  }

  // Ardışık kolay tahmin edilebilir diziler (1234, abcd, qwer vb.)
  if (hasSequentialRun(pw, 4)) {
    return {
      valid: false,
      error: 'Şifreniz 1234, abcd veya qwer gibi ardışık karakter dizileri içeremez.',
      failed: ['sequence']
    };
  }

  const emailLocal = normalizeForCompare(String(context.email || '').split('@')[0]);
  if (emailLocal && emailLocal.length >= 4 && normalized.includes(emailLocal)) {
    return { valid: false, error: 'Şifreniz e-posta adresinizi içeremez.', failed: ['personal'] };
  }

  const nameParts = String(context.name || '')
    .split(/\s+/)
    .map(normalizeForCompare)
    .filter((p) => p.length >= 4);
  if (nameParts.some((part) => normalized.includes(part))) {
    return { valid: false, error: 'Şifreniz adınızı veya soyadınızı içeremez.', failed: ['personal'] };
  }

  return { valid: true, error: '', failed: [] };
}

/**
 * İki kez girilen şifrelerin birebir eşleştiğini doğrular.
 */
export function validatePasswordMatch(password, confirmPassword) {
  const pw = String(password ?? '');
  const confirm = String(confirmPassword ?? '');
  if (!confirm) {
    return { valid: false, error: 'Lütfen şifrenizi doğrulamak için tekrar giriniz.' };
  }
  if (pw !== confirm) {
    return { valid: false, error: 'Girdiğiniz şifreler birbiriyle uyuşmuyor. Lütfen kontrol ediniz.' };
  }
  return { valid: true, error: '' };
}

export const PASSWORD_RULES_TEXT =
  `En az ${PASSWORD_MIN_LENGTH} karakter; büyük harf, küçük harf, rakam ve noktalama/özel karakter (. , ! ? @ # * - _ vb.) içermelidir.`;

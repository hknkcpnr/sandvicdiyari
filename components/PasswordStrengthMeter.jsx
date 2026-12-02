'use client';

import { getPasswordChecks, getPasswordStrength } from '@/lib/passwordPolicy';

const BAR_COLORS = ['bg-rose-500', 'bg-orange-500', 'bg-amber-500', 'bg-emerald-500', 'bg-emerald-600'];
const TEXT_COLORS = ['text-rose-600', 'text-orange-600', 'text-amber-600', 'text-emerald-600', 'text-emerald-700'];

/**
 * Canlı şifre gücü göstergesi: kural listesi + güç çubuğu.
 */
export default function PasswordStrengthMeter({ password = '', className = '' }) {
  const checks = getPasswordChecks(password);
  const hasInput = Boolean(password);
  const { score, label } = getPasswordStrength(password);

  return (
    <div className={`mt-1.5 space-y-1.5 bg-stone-50/80 border border-stone-200/80 rounded-xl p-2.5 ${className}`}>
      {hasInput ? (
        <div className="flex items-center gap-2">
          <div className="flex-1 grid grid-cols-4 gap-1">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className={`h-1.5 rounded-full transition-colors ${i < Math.max(1, score) ? BAR_COLORS[score] : 'bg-stone-200'}`}
              />
            ))}
          </div>
          <span className={`text-[10px] font-extrabold whitespace-nowrap ${TEXT_COLORS[score]}`}>{label}</span>
        </div>
      ) : (
        <p className="text-[10px] font-bold text-stone-600 flex items-center gap-1">
          <i className="fa-solid fa-shield-halved text-emerald-600"></i>
          <span>Şifre Şartları:</span>
        </p>
      )}
      <ul className="grid grid-cols-1 gap-0.5">
        {checks.map((c) => (
          <li
            key={c.key}
            className={`text-[10px] flex items-center gap-1.5 font-semibold ${
              c.ok ? 'text-emerald-700' : hasInput ? 'text-rose-600' : 'text-stone-500'
            }`}
          >
            <i
              className={`fa-solid ${
                c.ok
                  ? 'fa-circle-check text-emerald-600'
                  : hasInput
                    ? 'fa-circle-xmark text-rose-400'
                    : 'fa-circle text-[6px] text-stone-400 ml-0.5 mr-0.5'
              }`}
            ></i>
            <span>{c.label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * İki kez girilen şifrenin anlık uyuşma göstergesi.
 */
export function PasswordMatchIndicator({ password = '', confirmPassword = '', className = '' }) {
  if (!confirmPassword) return null;
  const matches = Boolean(password) && password === confirmPassword;
  return (
    <p
      className={`text-[10px] mt-1 font-bold flex items-center gap-1.5 ${
        matches ? 'text-emerald-700' : 'text-rose-600'
      } ${className}`}
    >
      <i className={`fa-solid ${matches ? 'fa-circle-check text-emerald-600' : 'fa-circle-xmark text-rose-500'}`}></i>
      <span>{matches ? 'Şifreler birbiriyle uyuşuyor.' : 'Şifreler uyuşmuyor, lütfen kontrol ediniz.'}</span>
    </p>
  );
}

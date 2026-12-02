'use client';

import { useEffect, useState } from 'react';
import { getPasswordChecks, getPasswordStrength, validatePasswordStrength } from '@/lib/passwordPolicy';

const BAR_COLORS = ['bg-rose-500', 'bg-orange-500', 'bg-amber-500', 'bg-emerald-500', 'bg-emerald-600'];
const TEXT_COLORS = ['text-rose-600', 'text-orange-600', 'text-amber-600', 'text-emerald-600', 'text-emerald-700'];

/**
 * Yalnızca şifre girilip kurallara uyulmadığında, inputun hemen altında
 * akışı bozmadan (absolute + z-index: 1) eksik şart uyarılarını gösterir.
 * Tüm şartlar sağlandığında otomatik gizlenir.
 */
export default function PasswordStrengthMeter({ password = '', context = {}, className = '' }) {
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    setDismissed(false);
  }, [password]);

  if (!password || dismissed) return null;

  const checks = getPasswordChecks(password);
  const failedChecks = checks.filter((c) => !c.ok);
  const validation = validatePasswordStrength(password, context);

  // Tüm şartlara uyuluyorsa uyarı kutusunu gösterme
  if (validation.valid && failedChecks.length === 0) return null;

  const { score, label } = getPasswordStrength(password);
  const extraWarning = failedChecks.length === 0 && !validation.valid ? validation.error : '';

  return (
    <div
      style={{ zIndex: 1 }}
      className={`absolute left-0 right-0 top-full mt-1.5 z-[1] bg-white border border-rose-200 rounded-xl p-2.5 shadow-lg space-y-1.5 ${className}`}
    >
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
        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label="Uyarıyı kapat"
          className="text-stone-400 hover:text-stone-700 text-[10px] px-1 cursor-pointer"
        >
          <i className="fa-solid fa-xmark"></i>
        </button>
      </div>

      {failedChecks.length > 0 && (
        <ul className="grid grid-cols-1 gap-0.5">
          {failedChecks.map((c) => (
            <li key={c.key} className="text-[10px] flex items-center gap-1.5 font-semibold text-rose-600">
              <i className="fa-solid fa-circle-xmark text-rose-500 shrink-0"></i>
              <span>{c.label}</span>
            </li>
          ))}
        </ul>
      )}

      {extraWarning && (
        <p className="text-[10px] flex items-start gap-1.5 font-semibold text-rose-600 leading-snug">
          <i className="fa-solid fa-triangle-exclamation text-rose-500 mt-0.5 shrink-0"></i>
          <span>{extraWarning}</span>
        </p>
      )}
    </div>
  );
}

/**
 * İki kez girilen şifrenin anlık uyuşma göstergesi.
 * Uyuşmadığında akışı bozmadan (z-index: 1) uyarı gösterir.
 */
export function PasswordMatchIndicator({ password = '', confirmPassword = '', className = '' }) {
  if (!confirmPassword) return null;
  const matches = Boolean(password) && password === confirmPassword;
  if (matches) return null;

  return (
    <div
      style={{ zIndex: 1 }}
      className={`absolute left-0 right-0 top-full mt-1.5 z-[1] bg-rose-50 border border-rose-200 text-rose-700 rounded-xl px-2.5 py-1.5 shadow-md text-[10px] font-bold flex items-center gap-1.5 ${className}`}
    >
      <i className="fa-solid fa-circle-xmark text-rose-500 shrink-0"></i>
      <span>Şifreler uyuşmuyor, lütfen kontrol ediniz.</span>
    </div>
  );
}

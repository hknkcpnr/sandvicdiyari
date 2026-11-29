export interface CouponRule {
  code: string;
  type: 'percent' | 'fixed';
  value: number;
  label: string;
  minSubtotal: number;
}

export const VALID_COUPONS: Record<string, CouponRule> = {
  TORBALI10: {
    code: 'TORBALI10',
    type: 'percent',
    value: 10,
    label: '%10 Torbalı Özel İndirimi',
    minSubtotal: 0,
  },
  GECEIKRAMI: {
    code: 'GECEIKRAMI',
    type: 'fixed',
    value: 50,
    label: '₺50 Gece Acıkanlara İkram',
    minSubtotal: 300,
  },
  SANDVIC: {
    code: 'SANDVIC',
    type: 'percent',
    value: 15,
    label: '%15 Sandviç Sever İndirimi',
    minSubtotal: 200,
  },
};

export function calculateCouponDiscount(
  subtotal: number,
  couponCode?: string | null
): { coupon: (CouponRule & { discountAmount: number }) | null; discountAmount: number } {
  const safeSubtotal = Math.max(0, Number(subtotal) || 0);
  const normalizedCode = String(couponCode || '').trim().toUpperCase();
  if (!normalizedCode || safeSubtotal <= 0) {
    return { coupon: null, discountAmount: 0 };
  }

  const rule = VALID_COUPONS[normalizedCode];
  if (!rule || safeSubtotal < rule.minSubtotal) {
    return { coupon: null, discountAmount: 0 };
  }

  let rawDiscount = 0;
  if (rule.type === 'percent') {
    rawDiscount = (safeSubtotal * rule.value) / 100;
  } else if (rule.type === 'fixed') {
    rawDiscount = Math.min(safeSubtotal, rule.value);
  }

  const discountAmount = Math.round(Math.max(0, rawDiscount) * 100) / 100;
  return {
    coupon: { ...rule, discountAmount },
    discountAmount,
  };
}

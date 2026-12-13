import { createSlice } from '@reduxjs/toolkit';
import { resolveSauceImage, resolveExtraImage } from '@/lib/productOptionsDefaults';
import { VALID_COUPONS, calculateCouponDiscount } from '@/lib/coupons';

export const CART_STORAGE_KEY = 'sandwich_diyari_cart_v1';
export { VALID_COUPONS };

const roundCurrency = (value) => Math.round((Number(value) || 0) * 100) / 100;

const formatOptionPrice = (value) => {
  const clean = Math.max(0, roundCurrency(value));
  return Number.isInteger(clean) ? clean.toFixed(0) : clean.toFixed(2);
};

const calculateTotals = (items, coupon = null) => {
  const totalCount = items.reduce((sum, item) => sum + Math.max(0, Number(item.quantity) || 0), 0);
  const subtotal = roundCurrency(
    items.reduce(
      (sum, item) => sum + Math.max(0, Number(item.price) || 0) * Math.max(0, Number(item.quantity) || 0),
      0
    )
  );

  const { coupon: activeCoupon, discountAmount } = calculateCouponDiscount(subtotal, coupon?.code);
  const grandTotal = roundCurrency(Math.max(0, subtotal - discountAmount));

  return { totalCount, subtotal, discountAmount, grandTotal, coupon: activeCoupon };
};

const initialState = {
  items: [],
  subtotal: 0,
  discountAmount: 0,
  grandTotal: 0,
  totalCount: 0,
  coupon: null,
};

export const cartSlice = createSlice({
  name: 'cart',
  initialState,
  reducers: {
    addToCart: (state, action) => {
      const {
        product,
        sauces,
        extras,
        note,
        drink,
        drinkPrice = 0,
        removedIngredients,
        menuCustomizations,
      } = action.payload;

      const sauceNames = {
        sarimsakli: 'Sarımsaklı Mayonez',
        acisos: 'Özel Acı Sos',
        barbeku: 'Barbekü Sos',
        hardal: 'Ballı Hardal',
        ketcap: 'Ketçap',
        mayonez: 'Mayonez',
        ...(action.payload.sauceLabels || {})
      };
      const sauceImages = action.payload.sauceImages || {};
      const freeLimit = typeof action.payload.freeSauceLimit === 'number' ? action.payload.freeSauceLimit : 2;
      const extraPricePerSauce = typeof action.payload.extraSaucePrice === 'number' ? action.payload.extraSaucePrice : 5;
      const drinkExtraPrice = Math.max(0, roundCurrency(drinkPrice));
      const trimmedNote = typeof note === 'string' ? note.trim() : '';

      let descriptionDetails = [];
      let extraSauceFee = 0;
      let extraPrice = 0;
      let selectedSaucesList = [];
      let selectedExtrasList = [];
      let normalizedMenuCustomizations = null;
      let cartKey = '';

      if (Array.isArray(menuCustomizations) && menuCustomizations.length > 1) {
        const combinedSauceMap = new Map();
        const slotKeyParts = [];
        const removedDetailSegments = [];
        const sauceDetailSegments = [];
        const extraDetailSegments = [];
        normalizedMenuCustomizations = [];

        menuCustomizations.forEach((slot, idx) => {
          const menuIndex = Number(slot?.menuIndex) || idx + 1;
          const label = String(slot?.label || `${menuIndex}. Ürün`).trim();

          const slotRemoved = Array.isArray(slot?.removedIngredients)
            ? slot.removedIngredients.map((r) => String(r).trim()).filter(Boolean)
            : [];

          const slotSauceEntries = Object.entries(slot?.sauces || {})
            .map(([k, count]) => [String(k), Math.max(0, Number(count) || 0)])
            .filter(([, count]) => count > 0)
            .sort(([a], [b]) => a.localeCompare(b));

          const slotSauceTotal = slotSauceEntries.reduce((sum, [, count]) => sum + count, 0);
          const slotChargeable = Math.max(0, slotSauceTotal - freeLimit);
          const slotSauceFee = roundCurrency(slotChargeable * Math.max(0, extraPricePerSauce));
          extraSauceFee = roundCurrency(extraSauceFee + slotSauceFee);

          const slotSaucesFormatted = slotSauceEntries.map(([k, count]) => {
            const sauceName = sauceNames[k] || k;
            const img = resolveSauceImage({
              id: k,
              name: sauceName,
              image: sauceImages[k] || '',
            });
            const prev = combinedSauceMap.get(k);
            if (prev) {
              prev.count += count;
            } else {
              combinedSauceMap.set(k, { id: k, name: sauceName, count, image: img });
            }
            return { id: k, name: sauceName, count, image: img };
          });

          const slotExtrasFormatted = Array.isArray(slot?.extras)
            ? slot.extras.map((e) => {
                const itemExtraPrice = Math.max(0, roundCurrency(e?.price));
                return {
                  id: e.id || e.name,
                  name: e.name,
                  price: itemExtraPrice,
                  image: resolveExtraImage(e) || '',
                };
              })
            : [];

          slotExtrasFormatted.forEach((ex) => {
            extraPrice = roundCurrency(extraPrice + ex.price);
            selectedExtrasList.push(ex);
          });

          if (slotRemoved.length > 0) {
            removedDetailSegments.push(`[${label}] Çıkartılanlar: ${slotRemoved.join(', ')}`);
          }
          if (slotSauceEntries.length > 0) {
            const formatted = slotSauceEntries.map(([k, count]) => `${sauceNames[k] || k} (${count}x)`);
            let sauceText = `[${label}] Soslar: ${formatted.join(', ')}`;
            if (slotChargeable > 0) {
              sauceText += ` (+${slotChargeable}x Ekstra Sos: +₺${slotSauceFee.toFixed(2)})`;
            }
            sauceDetailSegments.push(sauceText);
          }
          if (slotExtrasFormatted.length > 0) {
            extraDetailSegments.push(
              `[${label}] Ekstralar: ${slotExtrasFormatted
                .map((e) => (e.price > 0 ? `${e.name} (+₺${formatOptionPrice(e.price)})` : e.name))
                .join(', ')}`
            );
          }

          normalizedMenuCustomizations.push({
            menuIndex,
            label,
            removedIngredients: slotRemoved,
            sauces: slotSaucesFormatted,
            extras: slotExtrasFormatted,
            extraSauceFee: slotSauceFee,
          });

          slotKeyParts.push(
            `${menuIndex}|r:${[...slotRemoved].sort().join(',')}|s:${slotSauceEntries
              .map(([k, c]) => `${k}:${c}`)
              .join(',')}|e:${[...slotExtrasFormatted]
              .map((e) => `${String(e.name || '')}:${e.price}`)
              .sort()
              .join(',')}`
          );
        });

        descriptionDetails.push(
          ...removedDetailSegments,
          ...sauceDetailSegments,
          ...extraDetailSegments
        );

        selectedSaucesList = Array.from(combinedSauceMap.values());

        if (drink) {
          descriptionDetails.push(
            drinkExtraPrice > 0
              ? `İçecek: ${drink} (+₺${formatOptionPrice(drinkExtraPrice)})`
              : `İçecek: ${drink}`
          );
        }
        if (trimmedNote) {
          descriptionDetails.push(`Not: "${trimmedNote}"`);
        }

        cartKey = `${product.id}-multi-${drink || ''}-${drinkExtraPrice}-${slotKeyParts.join('||')}-${trimmedNote}`;
      } else {
        if (Array.isArray(removedIngredients) && removedIngredients.length > 0) {
          descriptionDetails.push(`Çıkarılanlar: ${removedIngredients.join(', ')}`);
        }
        if (drink) {
          descriptionDetails.push(
            drinkExtraPrice > 0
              ? `İçecek: ${drink} (+₺${formatOptionPrice(drinkExtraPrice)})`
              : `İçecek: ${drink}`
          );
        }
        const sauceEntries = Object.entries(sauces || {})
          .map(([k, count]) => [String(k), Math.max(0, Number(count) || 0)])
          .filter(([, count]) => count > 0)
          .sort(([a], [b]) => a.localeCompare(b));

        const totalSauceCount = sauceEntries.reduce((sum, [, count]) => sum + count, 0);
        const chargeableSauceCount = Math.max(0, totalSauceCount - freeLimit);
        extraSauceFee = roundCurrency(chargeableSauceCount * Math.max(0, extraPricePerSauce));

        if (sauceEntries.length > 0) {
          selectedSaucesList = sauceEntries.map(([k, count]) => {
            const sauceName = sauceNames[k] || k;
            return {
              id: k,
              name: sauceName,
              count,
              image: resolveSauceImage({
                id: k,
                name: sauceName,
                image: sauceImages[k] || '',
              }),
            };
          });
          const formatted = sauceEntries.map(([k, count]) => `${sauceNames[k] || k} (${count}x)`);
          let sauceText = `Soslar: ${formatted.join(', ')}`;
          if (chargeableSauceCount > 0) {
            sauceText += ` (+${chargeableSauceCount}x Ekstra Sos: +₺${extraSauceFee.toFixed(2)})`;
          }
          descriptionDetails.push(sauceText);
        }

        if (Array.isArray(extras) && extras.length > 0) {
          selectedExtrasList = extras.map((e) => {
            const itemExtraPrice = Math.max(0, roundCurrency(e?.price));
            return {
              id: e.id || e.name,
              name: e.name,
              price: itemExtraPrice,
              image: resolveExtraImage(e) || '',
            };
          });
          extraPrice = roundCurrency(selectedExtrasList.reduce((sum, e) => sum + e.price, 0));
          descriptionDetails.push(
            `Ekstralar: ${selectedExtrasList
              .map((e) => (e.price > 0 ? `${e.name} (+₺${formatOptionPrice(e.price)})` : e.name))
              .join(', ')}`
          );
        }

        if (trimmedNote) {
          descriptionDetails.push(`Not: "${trimmedNote}"`);
        }

        const normalizedSauceKey = sauceEntries.map(([k, count]) => `${k}:${count}`).join(',');
        const normalizedExtrasKey = [...selectedExtrasList]
          .map((e) => `${String(e.name || '')}:${e.price}`)
          .sort()
          .join(',');
        const removedKey = Array.isArray(removedIngredients)
          ? [...removedIngredients].map((r) => String(r).trim()).sort().join(',')
          : '';

        cartKey = `${product.id}-${drink || ''}-${drinkExtraPrice}-${normalizedSauceKey}-${normalizedExtrasKey}-${removedKey}-${trimmedNote}`;
      }

      const basePrice = Math.max(0, roundCurrency(product?.price));
      const finalPrice = roundCurrency(basePrice + extraPrice + extraSauceFee + drinkExtraPrice);

      const qtyToAdd = Math.max(1, Math.min(99, Math.floor(Number(action.payload.quantity) || 1)));
      const existingIndex = state.items.findIndex(item => item.cartKey === cartKey);
      if (existingIndex >= 0) {
        state.items[existingIndex].quantity = Math.min(99, (Number(state.items[existingIndex].quantity) || 0) + qtyToAdd);
        if (!Array.isArray(state.items[existingIndex].selectedSauces) && selectedSaucesList.length > 0) {
          state.items[existingIndex].selectedSauces = selectedSaucesList;
        }
        if (!Array.isArray(state.items[existingIndex].selectedExtras) && selectedExtrasList.length > 0) {
          state.items[existingIndex].selectedExtras = selectedExtrasList;
        }
        if (!Array.isArray(state.items[existingIndex].menuCustomizations) && normalizedMenuCustomizations) {
          state.items[existingIndex].menuCustomizations = normalizedMenuCustomizations;
        }
      } else {
        state.items.push({
          cartKey,
          id: product.id,
          name: product.name,
          price: finalPrice,
          image: product.image,
          details: descriptionDetails.join(' | '),
          drink: drink || null,
          drinkPrice: drinkExtraPrice,
          extraSauceFee,
          selectedSauces: selectedSaucesList,
          selectedExtras: selectedExtrasList,
          removedIngredients: Array.isArray(removedIngredients) ? removedIngredients : [],
          ...(normalizedMenuCustomizations ? { menuCustomizations: normalizedMenuCustomizations } : {}),
          quantity: qtyToAdd,
        });
      }

      const totals = calculateTotals(state.items, state.coupon);
      state.totalCount = totals.totalCount;
      state.subtotal = totals.subtotal;
      state.discountAmount = totals.discountAmount;
      state.grandTotal = totals.grandTotal;
      state.coupon = totals.coupon;
    },

    changeQuantity: (state, action) => {
      const { cartKey, delta } = action.payload;
      const index = state.items.findIndex(item => item.cartKey === cartKey);
      if (index >= 0) {
        const nextQty = (Number(state.items[index].quantity) || 0) + (Number(delta) || 0);
        if (nextQty <= 0) {
          state.items.splice(index, 1);
        } else {
          state.items[index].quantity = Math.min(99, Math.floor(nextQty));
        }
      }
      const totals = calculateTotals(state.items, state.coupon);
      state.totalCount = totals.totalCount;
      state.subtotal = totals.subtotal;
      state.discountAmount = totals.discountAmount;
      state.grandTotal = totals.grandTotal;
      state.coupon = totals.coupon;
    },

    removeItem: (state, action) => {
      const { cartKey } = action.payload;
      state.items = state.items.filter(item => item.cartKey !== cartKey);
      const totals = calculateTotals(state.items, state.coupon);
      state.totalCount = totals.totalCount;
      state.subtotal = totals.subtotal;
      state.discountAmount = totals.discountAmount;
      state.grandTotal = totals.grandTotal;
      state.coupon = totals.coupon;
    },

    applyCoupon: (state, action) => {
      const code = String(action.payload || '').trim().toUpperCase();
      const valid = VALID_COUPONS[code];
      if (valid) {
        const totals = calculateTotals(state.items, valid);
        state.discountAmount = totals.discountAmount;
        state.grandTotal = totals.grandTotal;
        state.coupon = totals.coupon;
      }
    },

    removeCoupon: (state) => {
      state.coupon = null;
      state.discountAmount = 0;
      state.grandTotal = state.subtotal;
    },

    clearCart: (state) => {
      state.items = [];
      state.subtotal = 0;
      state.discountAmount = 0;
      state.grandTotal = 0;
      state.totalCount = 0;
      state.coupon = null;
    },

    hydrateCart: (state, action) => {
      const payload = action.payload || {};
      const safeItems = Array.isArray(payload.items)
        ? payload.items
            .filter((it) => {
              if (!it || typeof it !== 'object' || !it.name) return false;
              const p = Number(it.price);
              const q = Number(it.quantity);
              return Number.isFinite(p) && p >= 0 && Number.isFinite(q) && q > 0;
            })
            .map((it) => ({
              ...it,
              price: roundCurrency(Number(it.price)),
              quantity: Math.max(1, Math.min(99, Math.floor(Number(it.quantity)))),
            }))
        : [];
      const couponObj = payload.coupon?.code ? VALID_COUPONS[String(payload.coupon.code).toUpperCase()] || null : null;
      state.items = safeItems;
      const totals = calculateTotals(state.items, couponObj);
      state.totalCount = totals.totalCount;
      state.subtotal = totals.subtotal;
      state.discountAmount = totals.discountAmount;
      state.grandTotal = totals.grandTotal;
      state.coupon = totals.coupon;
    }
  }
});

export const { addToCart, changeQuantity, removeItem, clearCart, applyCoupon, removeCoupon, hydrateCart } = cartSlice.actions;
export default cartSlice.reducer;

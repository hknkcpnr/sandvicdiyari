'use client';

import { useState, useEffect, useCallback } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import {
  closeAuthModal,
  setAuthModalTab,
  openCheckoutModal,
  showMessageModal
} from '@/store/slices/uiSlice';
import { login } from '@/store/slices/authSlice';
import { formatTurkishPhoneInput, isValidTurkishPhone, toWhatsAppPhone } from '@/lib/phoneUtils';
import {
  DEFAULT_NEIGHBORHOOD_NAME,
  findNeighborhoodByName
} from '@/lib/openingHours';
import useDeliveryRegions from '@/lib/useDeliveryRegions';
import { validateEmailClient } from '@/lib/emailValidation';
import { validatePasswordMatch, validatePasswordStrength } from '@/lib/passwordPolicy';
import PasswordStrengthMeter, { PasswordMatchIndicator } from '@/components/PasswordStrengthMeter';
import DeliveryQuotePreview from '@/components/DeliveryQuotePreview';

/**
 * ============================================================================
 * AuthModal (Giriş & WhatsApp Onaylı Kayıt Penceresi)
 * ============================================================================
 * Sahte siparişleri ve zararları önlemek için:
 * 1. Kullanıcı form bilgilerini doldurur ve kaydını gönderir.
 * 2. Sistem otomatik olarak kullanıcının WhatsApp'ından restoran sahibinin 
 *    0553 855 76 12 numaralı hattına önceden hazırlanmış onay mesajı gönderir.
 * 3. Restoran sahibi yönetim panelinden tek tıkla onay verene kadar oturum beklemede kalır.
 * 4. Yönetici onay verdiği an sayfa otomatik olarak algılar ve kullanıcıyı sisteme alır.
 */
export default function AuthModal() {
  const dispatch = useDispatch();

  // --------------------------------------------------------------------------
  // REDUX GLOBAL DURUMLARI (STATE)
  // --------------------------------------------------------------------------
  const { isAuthModalOpen, authModalTab, authModalNotice } = useSelector((state) => state.ui);
  const { usersList } = useSelector((state) => state.auth);
  const { items: cartItems, grandTotal } = useSelector((state) => state.cart);

  // --------------------------------------------------------------------------
  // YEREL FORM DURUMLARI (LOCAL STATE)
  // --------------------------------------------------------------------------
  // Misafir Girişi Formu (Şifresiz Hızlı Sipariş + Tek Kullanımlık E-Posta Onayı)
  const [guestName, setGuestName] = useState('');
  const [guestEmail, setGuestEmail] = useState('');
  const [guestEmailStatus, setGuestEmailStatus] = useState({
    state: 'idle', // 'idle' | 'checking' | 'valid' | 'invalid' | 'typo'
    message: '',
    suggestion: ''
  });
  const [guestPhone, setGuestPhone] = useState('');
  const [guestStep, setGuestStep] = useState(1); // 1: bilgi formu, 2: tek kullanımlık 6 haneli kod
  const [guestOtpCode, setGuestOtpCode] = useState('');
  const [guestOtpLoading, setGuestOtpLoading] = useState(false);
  const [guestResendCooldown, setGuestResendCooldown] = useState(0);
  const [guestOtpInfo, setGuestOtpInfo] = useState('');

  // Giriş Yap Formu
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPass, setLoginPass] = useState('');

  // Şifremi Unuttum Durumları
  const [isForgotPassword, setIsForgotPassword] = useState(false);
  const [forgotInput, setForgotInput] = useState('');
  const [forgotStep, setForgotStep] = useState(1); // 1: identify, 2: code & new password
  const [forgotCode, setForgotCode] = useState('');
  const [forgotNewPass, setForgotNewPass] = useState('');
  const [forgotNewPassConfirm, setForgotNewPassConfirm] = useState('');
  const [showForgotPass, setShowForgotPass] = useState(false);
  const [forgotLoading, setForgotLoading] = useState(false);
  const [forgotError, setForgotError] = useState('');
  const [forgotSuccess, setForgotSuccess] = useState('');
  const [forgotResult, setForgotResult] = useState(null);

  // Kayıt Ol Formu
  const [regName, setRegName] = useState('');
  const [whatsappApprovalPhone, setWhatsappApprovalPhone] = useState('0552 104 55 35');

  // Dinamik WhatsApp onay telefonunu sistem ayarlarından çek
  useEffect(() => {
    if (!isAuthModalOpen) return;
    let cancelled = false;
    fetch('/api/admin/settings', { cache: 'no-store' })
      .then((r) => r.json())
      .then((j) => {
        if (!cancelled && j?.success && j?.data?.whatsappApprovalPhone) {
          setWhatsappApprovalPhone(j.data.whatsappApprovalPhone);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isAuthModalOpen]);
  const [regEmail, setRegEmail] = useState('');
  const { regions: activeRegions } = useDeliveryRegions({
    enabled: Boolean(isAuthModalOpen),
    includeFallback: true
  });
  const [regEmailStatus, setRegEmailStatus] = useState({
    state: 'idle', // 'idle' | 'checking' | 'valid' | 'invalid' | 'typo'
    message: '',
    suggestion: ''
  });
  const [regPhone, setRegPhone] = useState('');
  const [regNeighborhood, setRegNeighborhood] = useState(DEFAULT_NEIGHBORHOOD_NAME);
  const [regAddress, setRegAddress] = useState('');
  const [regBlock, setRegBlock] = useState('');
  const [regFloor, setRegFloor] = useState('');
  const [regDoorNo, setRegDoorNo] = useState('');
  const [regCoords, setRegCoords] = useState(null);
  const [regGpsNeighborhood, setRegGpsNeighborhood] = useState('');
  const [regGpsLoading, setRegGpsLoading] = useState(false);
  const [regGpsError, setRegGpsError] = useState('');
  const [regPass, setRegPass] = useState('');
  const [regPassConfirm, setRegPassConfirm] = useState('');
  const [showRegPass, setShowRegPass] = useState(false);
  const [regMobileStep, setRegMobileStep] = useState(1); // Mobil (<sm): 1 = Hesap, 2 = Adres & Onay

  // KVKK Onay Kutusu ve Detay Açılır Penceresi
  const [kvkkConsent, setKvkkConsent] = useState(false);
  const [guestKvkkConsent, setGuestKvkkConsent] = useState(false);
  const [isKvkkModalOpen, setIsKvkkModalOpen] = useState(false);

  // E-Posta & WhatsApp Onay Akışı Durumları
  const [isWaitingApproval, setIsWaitingApproval] = useState(false);
  const [pendingUser, setPendingUser] = useState(null);
  const [pendingToken, setPendingToken] = useState('');
  const [whatsappRequestSent, setWhatsappRequestSent] = useState(false);
  const [whatsappRequestLoading, setWhatsappRequestLoading] = useState(false);
  const [regVerifyMethod, setRegVerifyMethod] = useState('email'); // 'email' | 'whatsapp'
  const [activeVerifyTab, setActiveVerifyTab] = useState('email'); // 'email' | 'whatsapp'
  const [emailVerifyCode, setEmailVerifyCode] = useState('');
  const [emailVerifyLoading, setEmailVerifyLoading] = useState(false);
  const [emailResendLoading, setEmailResendLoading] = useState(false);
  const [emailResendCooldown, setEmailResendCooldown] = useState(0);
  const [emailVerifyInfo, setEmailVerifyInfo] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isCheckingStatus, setIsCheckingStatus] = useState(false);
  const [formError, setFormError] = useState('');

  // Modal kapandığında durumları temizle
  useEffect(() => {
    if (!isAuthModalOpen) {
      setFormError('');
      setPendingToken('');
      setWhatsappRequestSent(false);
      setEmailVerifyCode('');
      setEmailVerifyInfo('');
      setEmailResendCooldown(0);
      setRegVerifyMethod('email');
      setActiveVerifyTab('email');
      setRegEmailStatus({ state: 'idle', message: '', suggestion: '' });
      setIsForgotPassword(false);
      setForgotStep(1);
      setForgotError('');
      setForgotSuccess('');
      setForgotCode('');
      setForgotNewPass('');
      setForgotNewPassConfirm('');
      setShowForgotPass(false);
      setRegPassConfirm('');
      setShowRegPass(false);
      setRegMobileStep(1);
      setRegBlock('');
      setRegFloor('');
      setRegDoorNo('');
      setRegCoords(null);
      setRegGpsLoading(false);
      setRegGpsError('');
      setGuestName('');
      setGuestEmail('');
      setGuestEmailStatus({ state: 'idle', message: '', suggestion: '' });
      setGuestPhone('');
      setGuestStep(1);
      setGuestOtpCode('');
      setGuestOtpLoading(false);
      setGuestResendCooldown(0);
      setGuestOtpInfo('');
    }
  }, [isAuthModalOpen]);

  // Misafir Girişi sekmesinde canlı e-posta kontrolü (yazım hatası + geçici mail + DNS MX)
  useEffect(() => {
    if (!isAuthModalOpen || authModalTab !== 'guest' || guestStep !== 1 || isWaitingApproval) return;

    const trimmed = guestEmail.trim();
    if (!trimmed || !trimmed.includes('@')) {
      setGuestEmailStatus({ state: 'idle', message: '', suggestion: '' });
      return;
    }

    const clientCheck = validateEmailClient(trimmed);
    if (!clientCheck.valid) {
      if (clientCheck.code === 'TYPO') {
        setGuestEmailStatus({
          state: 'typo',
          message: clientCheck.error,
          suggestion: clientCheck.suggestion || ''
        });
        return;
      }
      if (clientCheck.code === 'DISPOSABLE') {
        setGuestEmailStatus({
          state: 'invalid',
          message: clientCheck.error,
          suggestion: ''
        });
        return;
      }
      const afterAt = trimmed.split('@')[1] || '';
      if (!afterAt.includes('.') && trimmed.length <= 12) {
        setGuestEmailStatus({ state: 'idle', message: '', suggestion: '' });
        return;
      }
      const timer = setTimeout(() => {
        setGuestEmailStatus({
          state: 'invalid',
          message: clientCheck.error,
          suggestion: ''
        });
      }, 600);
      return () => clearTimeout(timer);
    }

    let cancelled = false;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setGuestEmailStatus({ state: 'checking', message: 'E-posta kontrol ediliyor...', suggestion: '' });
      try {
        const res = await fetch('/api/auth/check-email', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: trimmed }),
          signal: controller.signal
        });
        const json = await res.json();
        if (cancelled) return;
        const data = json?.data;
        if (data?.valid) {
          setGuestEmailStatus({ state: 'valid', message: 'Geçerli e-posta sunucusu', suggestion: '' });
        } else if (data) {
          setGuestEmailStatus({
            state: data.code === 'TYPO' ? 'typo' : 'invalid',
            message: data.error || 'Geçersiz e-posta adresi.',
            suggestion: data.suggestion || ''
          });
        } else {
          setGuestEmailStatus({ state: 'idle', message: '', suggestion: '' });
        }
      } catch {
        if (!cancelled) {
          setGuestEmailStatus({ state: 'idle', message: '', suggestion: '' });
        }
      }
    }, 500);

    return () => {
      cancelled = true;
      controller.abort();
      clearTimeout(timer);
    };
  }, [guestEmail, authModalTab, guestStep, isAuthModalOpen, isWaitingApproval]);

  // Misafir tekrar kod gönderme bekleme sayacı
  useEffect(() => {
    if (guestResendCooldown <= 0) return;
    const timer = setTimeout(() => {
      setGuestResendCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearTimeout(timer);
  }, [guestResendCooldown]);

  // Kayıt Ol sekmesinde canlı e-posta kontrolü (yazım hatası + geçici mail + DNS MX)
  useEffect(() => {
    if (!isAuthModalOpen || authModalTab !== 'register' || isWaitingApproval) return;

    const trimmed = regEmail.trim();
    if (!trimmed || !trimmed.includes('@')) {
      setRegEmailStatus({ state: 'idle', message: '', suggestion: '' });
      return;
    }

    const clientCheck = validateEmailClient(trimmed);
    if (!clientCheck.valid) {
      if (clientCheck.code === 'TYPO') {
        setRegEmailStatus({
          state: 'typo',
          message: clientCheck.error,
          suggestion: clientCheck.suggestion || ''
        });
        return;
      }
      if (clientCheck.code === 'DISPOSABLE') {
        setRegEmailStatus({
          state: 'invalid',
          message: clientCheck.error,
          suggestion: ''
        });
        return;
      }
      const afterAt = trimmed.split('@')[1] || '';
      if (!afterAt.includes('.') && trimmed.length <= 12) {
        setRegEmailStatus({ state: 'idle', message: '', suggestion: '' });
        return;
      }
      const timer = setTimeout(() => {
        setRegEmailStatus({
          state: 'invalid',
          message: clientCheck.error,
          suggestion: ''
        });
      }, 600);
      return () => clearTimeout(timer);
    }

    let cancelled = false;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setRegEmailStatus({ state: 'checking', message: 'E-posta kontrol ediliyor...', suggestion: '' });
      try {
        const res = await fetch('/api/auth/check-email', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: trimmed }),
          signal: controller.signal
        });
        const json = await res.json();
        if (cancelled) return;
        const data = json?.data;
        if (data?.valid) {
          setRegEmailStatus({ state: 'valid', message: 'Geçerli e-posta sunucusu', suggestion: '' });
        } else if (data) {
          setRegEmailStatus({
            state: data.code === 'TYPO' ? 'typo' : 'invalid',
            message: data.error || 'Geçersiz e-posta adresi.',
            suggestion: data.suggestion || ''
          });
        } else {
          setRegEmailStatus({ state: 'idle', message: '', suggestion: '' });
        }
      } catch {
        if (!cancelled) {
          setRegEmailStatus({ state: 'idle', message: '', suggestion: '' });
        }
      }
    }, 500);

    return () => {
      cancelled = true;
      controller.abort();
      clearTimeout(timer);
    };
  }, [regEmail, authModalTab, isAuthModalOpen, isWaitingApproval]);

  // Tekrar kod gönderme bekleme sayacı
  useEffect(() => {
    if (emailResendCooldown <= 0) return;
    const timer = setTimeout(() => {
      setEmailResendCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearTimeout(timer);
  }, [emailResendCooldown]);

  // --------------------------------------------------------------------------
  // OTOMATİK ONAY SORGULAMA (POLLING)
  // --------------------------------------------------------------------------
  const checkApprovalStatus = useCallback(async (manual = false) => {
    if (!pendingToken) return;
    if (manual) setIsCheckingStatus(true);

    try {
      const query = new URLSearchParams({
        pendingToken
      });
      const res = await fetch(`/api/auth/check-status?${query.toString()}`, { cache: 'no-store' });
      const json = await res.json();

      if (json.success && json.approved && json.requiresLogin) {
        setIsWaitingApproval(false);
        setPendingUser(null);
        setPendingToken('');
        setAuthModalTab('login');
        dispatch(
          showMessageModal({
            title: 'Hesabınız Onaylandı! 🎉',
            text: json.message || 'Hesabınız onaylandı! Lütfen şifrenizle giriş yapınız.',
            type: 'success'
          })
        );
      } else if (json.success && json.approved && json.data?.user) {
        const approvedUser = json.data.user;
        const token = json.data.token;

        if (token && typeof window !== 'undefined') {
          localStorage.setItem('sd_auth_token', token);
        }

        dispatch(login({ user: approvedUser }));
        setIsWaitingApproval(false);
        setPendingUser(null);
        setPendingToken('');
        dispatch(closeAuthModal());

        if (cartItems.length > 0) {
          dispatch(openCheckoutModal());
        } else {
          dispatch(
            showMessageModal({
              title: 'Hesabınız Onaylandı! 🎉',
              text: `Tebrikler ${approvedUser.name}! Restoran yöneticisi üyeliğinizi onayladı. Sandviç Diyarı lezzetlerini hemen sipariş verebilirsiniz.`,
              type: 'success'
            })
          );
        }
      } else if (manual && !json.approved) {
        dispatch(
          showMessageModal({
            title: 'Onay Bekleniyor ⏳',
            text: json.error || 'Hesabınız henüz restoran yöneticisi tarafından onaylanmadı. WhatsApp üzerinden onay talebinizi ilettiğinizden emin olunuz.',
            type: 'info'
          })
        );
      }
    } catch (err) {
      if (manual) {
        setFormError('Onay durumu kontrol edilirken bağlantı hatası oluştu.');
      }
    } finally {
      if (manual) setIsCheckingStatus(false);
    }
  }, [pendingToken, dispatch, cartItems.length, grandTotal]);

  // 3.5 saniyede bir otomatik sorgula (yalnızca talep veritabanına düştükten sonra)
  useEffect(() => {
    if (!isWaitingApproval || !pendingUser) return;
    if (pendingToken && !whatsappRequestSent) return;
    const interval = setInterval(() => {
      checkApprovalStatus(false);
    }, 3500);
    return () => clearInterval(interval);
  }, [isWaitingApproval, pendingUser, pendingToken, whatsappRequestSent, checkApprovalStatus]);

  if (!isAuthModalOpen) return null;

  // --------------------------------------------------------------------------
  // GİRİŞ YAPMA FONKSİYONU
  // --------------------------------------------------------------------------
  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    setFormError('');

    const cleanLogin = (loginEmail || '').trim().toLowerCase();

    // 1. API servisine bağlan (Güncel onay ve kullanıcı durumunu sunucudan teyit et)
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: loginEmail.trim(), pass: loginPass })
      });
      const json = await res.json();

      // Doğrulama / Onay bekleyen kullanıcı kontrolü
      if (json.pendingApproval) {
        setPendingUser(json.data?.user || { name: 'Değerli Müşterimiz', email: loginEmail, phone: '' });
        setPendingToken(json.pendingToken || '');
        setWhatsappRequestSent(true);
        setActiveVerifyTab('email');
        setEmailVerifyCode('');
        setEmailVerifyInfo(
          'Hesabınızı aktifleştirmek için e-postanıza gelen 6 haneli doğrulama kodunu girin veya WhatsApp onayı isteyin.'
        );
        setIsWaitingApproval(true);
        return;
      }

      if (json.success && json.data?.user) {
        if (json.data.token && typeof window !== 'undefined') {
          localStorage.setItem('sd_auth_token', json.data.token);
        }
        dispatch(login({ email: json.data.user.email || loginEmail, pass: loginPass, user: json.data.user }));
        dispatch(closeAuthModal());

        if (cartItems.length > 0) {
          dispatch(openCheckoutModal());
        } else {
          dispatch(
            showMessageModal({
              title: 'Giriş Başarılı 🚀',
              text: `Tekrar hoş geldin, ${json.data.user.name}!`,
              type: 'success',
            })
          );
        }
        return;
      }

      // Sunucudan dönen hata mesajı
      if (json.error) {
        setFormError(json.error);
        return;
      }
    } catch (err) {
      setFormError('Sunucuya bağlanılamadı. Lütfen internet bağlantınızı kontrol edip tekrar deneyiniz.');
      return;
    }

    setFormError('E-posta, telefon numarası veya şifreniz hatalı. Lütfen kontrol ediniz.');
  };

  // --------------------------------------------------------------------------
  // ŞİFREMİ UNUTTUM & SIFIRLAMA TALEBİ
  // --------------------------------------------------------------------------
  const handleRequestPasswordReset = async (e) => {
    e.preventDefault();
    setForgotError('');
    setForgotSuccess('');
    const emailToReset = forgotInput.trim().toLowerCase();

    if (!emailToReset) {
      setForgotError('Lütfen kayıtlı e-posta adresinizi giriniz.');
      return;
    }

    if (!emailToReset.includes('@') || !emailToReset.includes('.')) {
      setForgotError('Lütfen geçerli bir e-posta adresi giriniz (Örn: ornek@mail.com).');
      return;
    }

    setForgotLoading(true);
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: emailToReset })
      });
      const json = await res.json();
      if (!json.success) {
        setForgotError(json.error || 'İşlem gerçekleştirilemedi.');
        setForgotLoading(false);
        return;
      }

      setForgotResult(json.data || null);
      setForgotStep(2);
      setForgotSuccess(
        `6 haneli doğrulama kodunuz ${emailToReset} adresine gönderildi! Lütfen gelen kutunuzu (ve spam/gereksiz kutusunu) kontrol ediniz.`
      );
    } catch (err) {
      setForgotError('Sunucu bağlantı hatası oluştu. Lütfen tekrar deneyiniz.');
    } finally {
      setForgotLoading(false);
    }
  };

  const handleConfirmPasswordReset = async (e) => {
    e.preventDefault();
    setForgotError('');
    setForgotSuccess('');

    if (!forgotCode.trim() || forgotCode.trim().length !== 6) {
      setForgotError('Lütfen 6 haneli doğrulama kodunu eksiksiz giriniz.');
      return;
    }

    const resetPassCheck = validatePasswordStrength(forgotNewPass, { email: forgotInput });
    if (!resetPassCheck.valid) {
      setForgotError(resetPassCheck.error);
      return;
    }

    const resetMatchCheck = validatePasswordMatch(forgotNewPass, forgotNewPassConfirm);
    if (!resetMatchCheck.valid) {
      setForgotError(resetMatchCheck.error);
      return;
    }

    setForgotLoading(true);
    try {
      const emailToReset = forgotInput.trim().toLowerCase();
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: emailToReset,
          code: forgotCode.trim(),
          newPassword: forgotNewPass,
          confirmPassword: forgotNewPassConfirm
        })
      });
      const json = await res.json();
      if (!json.success) {
        setForgotError(json.error || 'Şifre sıfırlanamadı.');
        setForgotLoading(false);
        return;
      }

      setLoginPass(forgotNewPass);
      setLoginEmail(emailToReset);
      setIsForgotPassword(false);
      setForgotStep(1);
      setForgotCode('');
      setForgotNewPass('');
      setForgotNewPassConfirm('');
      setShowForgotPass(false);
      dispatch(
        showMessageModal({
          title: 'Şifreniz Yenilendi! 🎉',
          text: 'Şifreniz başarıyla güncellendi. Yeni şifrenizle hemen giriş yapabilirsiniz.',
          type: 'success'
        })
      );
    } catch (err) {
      setForgotError('Sunucu bağlantı hatası oluştu. Lütfen tekrar deneyiniz.');
    } finally {
      setForgotLoading(false);
    }
  };

  // --------------------------------------------------------------------------
  // 1. MİSAFİR GİRİŞİ (TEK KULLANIMLIK E-POSTA KODU GÖNDERME VE DOĞRULAMA)
  // --------------------------------------------------------------------------
  const handleGuestSendCode = async (e, isResend = false) => {
    if (e && e.preventDefault) e.preventDefault();
    setFormError('');

    if (!guestName.trim() || guestName.trim().length < 2) {
      setFormError('Lütfen adınızı ve soyadınızı eksiksiz giriniz.');
      return;
    }

    if (!isResend && !guestKvkkConsent) {
      setFormError('Devam etmek için lütfen KVKK Aydınlatma Metni ve Sipariş Koşullarını onaylayınız.');
      return;
    }

    const clientEmailCheck = validateEmailClient(guestEmail);
    if (!clientEmailCheck.valid) {
      if (clientEmailCheck.code === 'TYPO' && clientEmailCheck.suggestion) {
        setGuestEmailStatus({
          state: 'typo',
          message: clientEmailCheck.error,
          suggestion: clientEmailCheck.suggestion
        });
      }
      setFormError(clientEmailCheck.error);
      return;
    }

    if (guestEmailStatus.state === 'invalid' && guestEmailStatus.message) {
      setFormError(guestEmailStatus.message);
      return;
    }

    if (!isValidTurkishPhone(guestPhone)) {
      setFormError('Lütfen geçerli bir cep telefonu numarası giriniz (Örn: 0532 123 45 67).');
      return;
    }

    if (isResend && guestResendCooldown > 0) return;

    const formattedPhone = formatTurkishPhoneInput(guestPhone);
    setGuestOtpLoading(true);
    try {
      const res = await fetch('/api/auth/guest/send-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: guestName.trim(),
          email: guestEmail.trim().toLowerCase(),
          phone: formattedPhone
        })
      });
      const json = await res.json();

      if (!json.success) {
        setFormError(json.error || 'Doğrulama kodu gönderilemedi. Lütfen tekrar deneyiniz.');
        return;
      }

      setGuestOtpCode('');
      setGuestStep(2);
      setGuestResendCooldown(Number(json.data?.cooldownSeconds) || 45);
      setGuestOtpInfo(
        isResend
          ? 'Yeni tek kullanımlık 6 haneli doğrulama kodunuz e-posta adresinize gönderildi! Önceki kod iptal edildi.'
          : 'Tek kullanımlık 6 haneli doğrulama kodunuz e-posta adresinize gönderildi! Gelen kutunuzu ve spam klasörünü kontrol ediniz.'
      );
    } catch {
      setFormError('Sunucuya bağlanılamadı. Lütfen internet bağlantınızı kontrol edip tekrar deneyiniz.');
    } finally {
      setGuestOtpLoading(false);
    }
  };

  const handleGuestVerifyCode = async (e) => {
    e.preventDefault();
    setFormError('');

    const cleanCode = guestOtpCode.replace(/\D/g, '').trim();
    if (cleanCode.length !== 6) {
      setFormError('Lütfen e-posta adresinize gönderilen 6 haneli tek kullanımlık kodu eksiksiz giriniz.');
      return;
    }

    const formattedPhone = formatTurkishPhoneInput(guestPhone);
    setGuestOtpLoading(true);
    try {
      const res = await fetch('/api/auth/guest/verify-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: guestName.trim(),
          email: guestEmail.trim().toLowerCase(),
          phone: formattedPhone,
          code: cleanCode
        })
      });
      const json = await res.json();

      if (!json.success || !json.data?.user) {
        setFormError(json.error || 'Doğrulama kodu geçersiz, daha önce kullanılmış veya süresi dolmuş.');
        return;
      }

      const verifiedGuest = json.data.user;
      if (json.data.token && typeof window !== 'undefined') {
        localStorage.setItem('sd_auth_token', json.data.token);
      }

      dispatch(login({ user: verifiedGuest }));
      setGuestName('');
      setGuestEmail('');
      setGuestEmailStatus({ state: 'idle', message: '', suggestion: '' });
      setGuestPhone('');
      setGuestStep(1);
      setGuestOtpCode('');
      setGuestOtpInfo('');
      setGuestResendCooldown(0);
      dispatch(closeAuthModal());

      if (cartItems.length > 0) {
        dispatch(openCheckoutModal());
      } else {
        dispatch(
          showMessageModal({
            title: 'Misafir Girişi Doğrulandı! 🥪',
            text: `Hoş geldiniz Sayın ${verifiedGuest.name}! E-posta adresiniz tek kullanımlık kod ile doğrulandı. Ürünlerinizi seçip sipariş tamamlama ekranından teslimat bilgilerinizi belirleyebilirsiniz.`,
            type: 'success'
          })
        );
      }
    } catch {
      setFormError('Doğrulama sırasında bağlantı hatası oluştu. Lütfen tekrar deneyiniz.');
    } finally {
      setGuestOtpLoading(false);
    }
  };

  // --------------------------------------------------------------------------
  // KAYIT TAMAMLAMA VE WHATSAPP ONAYINA GEÇİŞ
  // --------------------------------------------------------------------------
  // --------------------------------------------------------------------------
  // MOBİL KAYIT OL: 1. ADIM -> 2. ADIM GEÇİŞ DOĞRULAMASI
  // --------------------------------------------------------------------------
  const validateRegisterStep1 = () => {
    if (!regName.trim() || regName.trim().length < 2) {
      setFormError('Lütfen adınızı ve soyadınızı giriniz.');
      return false;
    }

    if (!isValidTurkishPhone(regPhone)) {
      setFormError('Lütfen geçerli bir cep telefonu numarası giriniz (Örn: 0532 123 45 67).');
      return false;
    }

    const clientEmailCheck = validateEmailClient(regEmail);
    if (!clientEmailCheck.valid) {
      if (clientEmailCheck.code === 'TYPO' && clientEmailCheck.suggestion) {
        setRegEmailStatus({
          state: 'typo',
          message: clientEmailCheck.error,
          suggestion: clientEmailCheck.suggestion
        });
      }
      setFormError(clientEmailCheck.error);
      return false;
    }

    if (regEmailStatus.state === 'invalid' && regEmailStatus.message) {
      setFormError(regEmailStatus.message);
      return false;
    }

    if (usersList.some((u) => u.email.toLowerCase() === regEmail.toLowerCase())) {
      setFormError('Bu e-posta adresi ile zaten bir hesap mevcut.');
      return false;
    }

    const regPassCheck = validatePasswordStrength(regPass, { email: regEmail, name: regName });
    if (!regPassCheck.valid) {
      setFormError(regPassCheck.error);
      return false;
    }

    const regMatchCheck = validatePasswordMatch(regPass, regPassConfirm);
    if (!regMatchCheck.valid) {
      setFormError(regMatchCheck.error);
      return false;
    }

    return true;
  };

  const handleRegisterNextStep = () => {
    setFormError('');
    if (!validateRegisterStep1()) return;
    setRegMobileStep(2);
  };

  const handleRegisterSubmit = async (e) => {
    e.preventDefault();
    setFormError('');

    // Mobilde 1. adımda Enter'a basılırsa doğrudan 2. adıma geç
    if (typeof window !== 'undefined' && window.innerWidth < 640 && regMobileStep === 1) {
      handleRegisterNextStep();
      return;
    }

    if (!validateRegisterStep1()) {
      if (typeof window !== 'undefined' && window.innerWidth < 640) {
        setRegMobileStep(1);
      }
      return;
    }

    if (!regAddress.trim() || regAddress.trim().length < 5) {
      setFormError('Lütfen açık teslimat adresinizi giriniz (veya Konumumu Al butonunu kullanınız).');
      return;
    }

    if (!regFloor.trim() || !regDoorNo.trim()) {
      setFormError('Lütfen kat ve kapı / daire numaranızı manuel olarak giriniz.');
      return;
    }

    if (!kvkkConsent) {
      setFormError('Lütfen KVKK Aydınlatma Metni ve Kullanıcı Sözleşmesini onaylayınız.');
      return;
    }

    const formattedPhone = formatTurkishPhoneInput(regPhone);
    const regBlockPrefix = regBlock.trim() ? `Blok: ${regBlock.trim()}, ` : '';
    const floorDoorLabel = `${regBlockPrefix}Kat: ${regFloor.trim()}, Kapı/Daire: ${regDoorNo.trim()}`;
    const addressWithFloorDoor = `${regAddress.trim()} (${floorDoorLabel})`;
    const fullRegAddress =
      regNeighborhood && regNeighborhood !== 'Diğer / Açık Adres'
        ? `[${regNeighborhood}] ${addressWithFloorDoor}`
        : addressWithFloorDoor;
    const newUserData = {
      name: regName,
      email: regEmail,
      phone: formattedPhone,
      address: fullRegAddress,
      pass: regPass,
      confirmPass: regPassConfirm,
      phoneVerified: false
    };

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...newUserData,
          neighborhood: regNeighborhood,
          customerLat: regCoords?.lat ?? null,
          customerLng: regCoords?.lng ?? null,
          verificationMethod: regVerifyMethod
        })
      });
      const json = await res.json();

      if (!json.success) {
        setFormError(json.error || 'Kayıt işlemi sırasında bir hata oluştu.');
        setIsSubmitting(false);
        return;
      }

      // Doğrulama tamamlanmadan yerel listeye / DB'ye eklenmez; yalnızca imzalı token tutulur
      setPendingUser({
        name: newUserData.name,
        email: newUserData.email,
        phone: newUserData.phone,
        ...(json.data?.user || {})
      });
      setPendingToken(json.pendingToken || '');
      setWhatsappRequestSent(false);
      const chosenMethod = json.verificationMethod || regVerifyMethod;
      setActiveVerifyTab(chosenMethod);
      setEmailVerifyCode('');
      if (chosenMethod === 'email') {
        setEmailVerifyInfo(
          json.emailSent
            ? '6 haneli doğrulama kodunuz e-posta adresinize gönderildi. Lütfen gelen kutunuzu (ve spam klasörünü) kontrol ediniz.'
            : 'E-posta kodunu almak için aşağıdaki "Kodu Tekrar Gönder" butonunu kullanabilirsiniz.'
        );
        setEmailResendCooldown(json.emailSent ? 60 : 0);
      } else {
        setEmailVerifyInfo('');
        setEmailResendCooldown(0);
      }
      setIsWaitingApproval(true);

      // Başarılı kayıt sonrası formdaki bilgileri temizle
      setRegName('');
      setRegEmail('');
      setRegEmailStatus({ state: 'idle', message: '', suggestion: '' });
      setRegPhone('');
      setRegAddress('');
      setRegBlock('');
      setRegFloor('');
      setRegDoorNo('');
      setRegCoords(null);
      setRegGpsNeighborhood('');
      setRegGpsError('');
      setRegPass('');
      setRegPassConfirm('');
      setShowRegPass(false);
      setRegMobileStep(1);
      setKvkkConsent(false);
    } catch (err) {
      setFormError('Sunucuya bağlanırken bir hata oluştu. Lütfen tekrar deneyin.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // --------------------------------------------------------------------------
  // TELEFON / TARAYICI KONUM İZNİ İLE OTOMATİK ADRES DOLDURMA (GPS -> ADRES)
  // --------------------------------------------------------------------------
  const handleUsePhoneLocation = () => {
    const setLoading = setRegGpsLoading;
    const setError = setRegGpsError;

    setError('');

    if (typeof window !== 'undefined' && window.isSecureContext === false) {
      setError('Telefon konumu yalnızca güvenli (HTTPS) bağlantı üzerinden alınabilir.');
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setError('Tarayıcınız konum paylaşımını desteklemiyor. Adresinizi elle yazabilirsiniz.');
      return;
    }

    setLoading(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        setRegCoords({ lat, lng });

        try {
          const res = await fetch('/api/delivery/quote', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: 'reverse-geocode',
              lat,
              lng
            })
          });
          const json = await res.json().catch(() => ({}));

          if (res.ok && json?.success && json?.data) {
            const { formattedAddress, matchedNeighborhood } = json.data;
            if (matchedNeighborhood) {
              setRegGpsNeighborhood(matchedNeighborhood);
              const matchedNh = findNeighborhoodByName(matchedNeighborhood);
              if (matchedNh) {
                setRegNeighborhood(matchedNh.name);
              }
            } else {
              setRegGpsNeighborhood('');
            }
            if (formattedAddress) {
              setRegAddress(formattedAddress);
            }
          } else {
            setError(
              json?.error ||
                'Konumunuz alındı ancak açık adres çözülemedi. Lütfen sokak ve bina bilgisini yazınız.'
            );
          }
        } catch {
          setError('Adres bilgisi getirilemedi. İnternet bağlantınızı kontrol edip tekrar deneyin.');
        } finally {
          setLoading(false);
        }
      },
      (err) => {
        setLoading(false);
        if (err?.code === 1) {
          setError(
            'Konum izni reddedildi. Telefon/tarayıcı ayarlarından izin verebilir veya adresinizi elle yazabilirsiniz.'
          );
        } else if (err?.code === 2) {
          setError('Konum alınamadı. Telefonunuzun GPS/Konum servisinin açık olduğundan emin olun.');
        } else if (err?.code === 3) {
          setError('Konum alma süresi doldu. Lütfen tekrar deneyin veya adresinizi elle yazın.');
        } else {
          setError('Konum alınamadı. Lütfen adresinizi elle yazarak devam edin.');
        }
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 }
    );
  };

  // --------------------------------------------------------------------------
  // E-POSTA 6 HANELİ KOD DOĞRULAMA & YENİDEN GÖNDERME
  // --------------------------------------------------------------------------
  const handleVerifyEmailCode = async (e) => {
    e.preventDefault();
    setFormError('');

    const cleanCode = emailVerifyCode.replace(/\D/g, '').trim();
    if (cleanCode.length !== 6) {
      setFormError('Lütfen e-posta adresinize gönderilen 6 haneli doğrulama kodunu giriniz.');
      return;
    }

    setEmailVerifyLoading(true);
    try {
      const res = await fetch('/api/auth/verify-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: pendingUser?.email || '',
          code: cleanCode,
          pendingToken
        })
      });
      const json = await res.json();

      if (!json.success || !json.data?.user) {
        setFormError(json.error || 'Doğrulama kodu geçersiz veya süresi dolmuş.');
        return;
      }

      const verifiedUser = json.data.user;
      if (json.data.token && typeof window !== 'undefined') {
        localStorage.setItem('sd_auth_token', json.data.token);
      }

      dispatch(login({ user: verifiedUser }));
      setIsWaitingApproval(false);
      setPendingUser(null);
      setPendingToken('');
      setWhatsappRequestSent(false);
      setEmailVerifyCode('');
      setEmailVerifyInfo('');
      dispatch(closeAuthModal());

      if (cartItems.length > 0) {
        dispatch(openCheckoutModal());
      } else {
        dispatch(
          showMessageModal({
            title: 'E-Posta Doğrulandı! 🎉',
            text: `Hoş geldiniz ${verifiedUser.name}! Hesabınız başarıyla oluşturuldu, hemen sipariş verebilirsiniz.`,
            type: 'success'
          })
        );
      }
    } catch {
      setFormError('Doğrulama sırasında bağlantı hatası oluştu. Lütfen tekrar deneyiniz.');
    } finally {
      setEmailVerifyLoading(false);
    }
  };

  const handleResendEmailCode = async () => {
    if (!pendingUser?.email || emailResendCooldown > 0 || emailResendLoading) return;
    setFormError('');
    setEmailResendLoading(true);
    try {
      const res = await fetch('/api/auth/resend-email-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: pendingUser.email,
          pendingToken
        })
      });
      const json = await res.json();

      if (json.alreadyVerified) {
        await checkApprovalStatus(true);
        return;
      }

      if (!json.success) {
        setFormError(json.error || 'Doğrulama kodu tekrar gönderilemedi.');
        return;
      }

      if (json.pendingToken) {
        setPendingToken(json.pendingToken);
      }
      setEmailResendCooldown(60);
      setEmailVerifyInfo('Yeni 6 haneli doğrulama kodunuz e-posta adresinize gönderildi!');
    } catch {
      setFormError('Kod gönderilirken bağlantı hatası oluştu.');
    } finally {
      setEmailResendLoading(false);
    }
  };

  const handleSendWhatsappApproval = async () => {
    setFormError('');
    if (pendingToken && !whatsappRequestSent) {
      setWhatsappRequestLoading(true);
      try {
        const res = await fetch('/api/auth/request-whatsapp-approval', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pendingToken })
        });
        const json = await res.json();
        if (json.alreadyVerified) {
          setWhatsappRequestSent(true);
          await checkApprovalStatus(true);
          return;
        }
        if (!json.success) {
          setFormError(json.error || 'WhatsApp onay talebi oluşturulamadı.');
          return;
        }
        setWhatsappRequestSent(true);
      } catch {
        setFormError('Bağlantı hatası oluştu. Lütfen tekrar deneyiniz.');
        return;
      } finally {
        setWhatsappRequestLoading(false);
      }
    }
    window.open(waApprovalUrl, '_blank', 'noopener,noreferrer');
  };

  const isRegister = authModalTab === 'register';

  // WhatsApp Mesaj Metni ve Bağlantısı (Sistem Ayarları -> Bildirim Ayarlarından dinamik)
  const displayWaPhone = whatsappApprovalPhone || '0552 104 55 35';
  const waHotline = toWhatsAppPhone(displayWaPhone) || '905521045535';
  const waApprovalMessage = pendingUser
    ? `Merhaba Sandviç Diyarı, restoranınızın web sitesine kayıt olmak istiyorum.\n\n👤 Adım: ${pendingUser.name || ''}\n📧 E-Posta: ${pendingUser.email || ''}\n📱 Telefonum: ${pendingUser.phone || ''}`
    : 'Merhaba Sandviç Diyarı, restoranınızın web sitesine kayıt olmak istiyorum.';
  const waApprovalUrl = `https://wa.me/${waHotline}?text=${encodeURIComponent(waApprovalMessage)}`;

  return (
    <div
      id="auth-modal"
      className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-stone-950/60 backdrop-blur-xs animate-in fade-in duration-150"
    >
      <div
        className={`bg-[#faf9f6] rounded-3xl w-full shadow-2xl relative border border-stone-200/90 my-auto max-h-[95vh] overflow-y-auto md:overflow-visible no-scrollbar grid grid-cols-1 md:grid-cols-12 transition-all ${
          isRegister && !isWaitingApproval ? 'max-w-[980px]' : 'max-w-4xl'
        }`}
      >
        
        {/* =================================================================== */}
        {/* SOL / ÜST PANEL: GİRİŞ, KAYIT & MİSAFİR DİNAMİK GÖRSEL VİTRİNİ      */}
        {/* =================================================================== */}
        <div
          className={`${
            isRegister && !isWaitingApproval
              ? 'md:col-span-4 rounded-t-3xl md:rounded-tr-none md:rounded-l-3xl'
              : 'md:col-span-5 rounded-t-3xl md:rounded-tr-none md:rounded-l-3xl'
          } relative flex flex-col justify-between min-h-[195px] sm:min-h-[220px] md:min-h-0 p-4 sm:p-5 md:p-6 text-white overflow-hidden select-none bg-stone-950 border-b md:border-b-0 md:border-r border-stone-200/40`}
        >
          <img
            key={authModalTab + (isWaitingApproval ? '_wait' : '')}
            src={isRegister ? '/images/sandwich_register_model.jpg' : '/images/sandwich_model.jpg'}
            alt="Sandviç Diyarı Gurme Lezzetler"
            onError={(e) => {
              e.currentTarget.onerror = null;
              e.currentTarget.src = '/images/hero_sandwich_banner.jpg';
            }}
            className={`absolute inset-0 w-full h-full object-cover ${
              isRegister ? 'object-[center_42%]' : 'object-[center_34%]'
            } md:object-center scale-100 transition-transform duration-700 hover:scale-105 animate-in fade-in duration-300`}
          />
          <div className="absolute inset-0 bg-gradient-to-t from-stone-950/90 via-stone-950/25 to-black/35 pointer-events-none"></div>

          <div className="relative z-10 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[10px] sm:text-[10.5px] font-extrabold uppercase px-3 py-1 sm:py-1.5 rounded-full bg-black/50 backdrop-blur-md text-stone-100 border border-white/15 tracking-wider shadow-sm">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400"></span>
              {isWaitingApproval
                ? activeVerifyTab === 'whatsapp'
                  ? 'WhatsApp Güvenlik Onayı'
                  : 'E-Posta Güvenlik Doğrulaması'
                : authModalTab === 'guest'
                ? guestStep === 2
                  ? 'Tek Kullanımlık E-Posta Kodu'
                  : 'Hızlı Misafir Siparişi'
                : isRegister
                ? 'Aramıza Katıl • Sandviç Diyarı'
                : 'Torbalı • Sandviç Diyarı'}
            </span>

            {/* Mobil Kapat Butonu (Görsel Üzerinde Sağ Üst) */}
            <button
              type="button"
              onClick={() => {
                setIsWaitingApproval(false);
                dispatch(closeAuthModal());
              }}
              className="md:hidden w-8 h-8 rounded-full bg-black/50 backdrop-blur-md border border-white/20 text-white hover:bg-black/70 flex items-center justify-center transition-colors cursor-pointer shrink-0 shadow-sm"
              aria-label="Kapat"
            >
              <i className="fa-solid fa-xmark text-sm"></i>
            </button>
          </div>

          <div className="relative z-10 space-y-1.5 md:space-y-2 pt-6 md:pt-0">
            <span className="hidden md:inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-100 bg-emerald-950/65 backdrop-blur-md px-3 py-1 rounded-full border border-emerald-400/30 shadow-xs">
              <i className="fa-solid fa-shield-heart text-emerald-400"></i>
              Güvenli Restoran &amp; Taze Lezzet
            </span>
            <h4 className="text-lg sm:text-xl md:text-2xl font-black text-white leading-tight drop-shadow-md">
              {isWaitingApproval ? (
                activeVerifyTab === 'whatsapp' ? (
                  'Onayınız WhatsApp ile Tamamlansın'
                ) : (
                  'E-Posta Kodunuzla Hemen Aktifleştirin'
                )
              ) : authModalTab === 'guest' ? (
                guestStep === 2 ? (
                  'Tek Seferlik Kodunuzu Girin'
                ) : (
                  'Üye Olmadan Hızlı Sipariş Ver'
                )
              ) : isRegister ? (
                <>
                  Torbalı&apos;nın <span className="text-amber-400">En Lezzetli</span> Ailesine Katıl!
                </>
              ) : (
                'Her Isırıkta Taze & Çıtır Lezzet'
              )}
            </h4>
            <p className="text-[11px] md:text-xs text-stone-200/95 leading-snug md:leading-relaxed drop-shadow-xs line-clamp-2 md:line-clamp-none">
              {isWaitingApproval
                ? activeVerifyTab === 'whatsapp'
                  ? 'WhatsApp onay talebinizin ardından hesabınız yöneticimiz tarafından aktif edildiğinde oturumunuz açılır.'
                  : 'E-posta adresinize gönderilen 6 haneli doğrulama kodunu girerek hesabınızı anında aktifleştirin.'
                : authModalTab === 'guest'
                ? guestStep === 2
                  ? 'E-posta adresinize gönderilen 6 haneli tek kullanımlık doğrulama kodunu girerek misafir oturumunuzu hemen başlatın.'
                  : 'Şifre belirlemeden bilgilerinizi girin, e-postanıza gelen tek seferlik onay koduyla hemen sipariş verin.'
                : isRegister
                ? 'Kayıt sırasında ister E-Posta Doğrulama Kodu, ister WhatsApp Yönetici Onayı seçerek hemen üye olabilirsiniz.'
                : 'Özel fırınlanmış sıcacık ekmekler, bol taze malzeme ve gece 03:00\'e kadar kesintisiz gurme keyfi.'}
            </p>
          </div>
        </div>

        {/* =================================================================== */}
        {/* SAĞ / ALT PANEL: FORM VE ONAY AKIŞI                                 */}
        {/* =================================================================== */}
        <div
          className={`${
            isRegister && !isWaitingApproval
              ? 'md:col-span-8 p-4 sm:p-5'
              : 'md:col-span-7 p-4 sm:p-6 md:p-8'
          } flex flex-col justify-between space-y-3 bg-[#faf9f6] rounded-b-3xl md:rounded-bl-none md:rounded-r-3xl`}
        >
          <div>
            {/* Üst Kısım: Pill Sekmeler ve Yuvarlak Kapat Butonu */}
            <div
              className={`flex justify-between items-center gap-2 ${
                isRegister && !isWaitingApproval ? 'mb-3.5' : 'mb-4 md:mb-5'
              }`}
            >
              {!isWaitingApproval ? (
                <div className="grid grid-cols-3 sm:inline-flex items-center gap-1 w-full sm:w-auto bg-stone-200/60 border border-stone-200/90 p-1 rounded-full">
                  <button
                    type="button"
                    onClick={() => {
                      dispatch(setAuthModalTab('guest'));
                      setFormError('');
                    }}
                    className={`px-2.5 sm:px-3.5 py-1.5 rounded-full text-xs sm:text-[13px] font-bold transition-all cursor-pointer whitespace-nowrap text-center ${
                      authModalTab === 'guest'
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    Misafir Girişi
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      dispatch(setAuthModalTab('login'));
                      setFormError('');
                    }}
                    className={`px-2.5 sm:px-3.5 py-1.5 rounded-full text-xs sm:text-[13px] font-bold transition-all cursor-pointer whitespace-nowrap text-center ${
                      authModalTab === 'login'
                        ? 'bg-brand-600 text-white shadow-xs'
                        : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    Giriş Yap
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      dispatch(setAuthModalTab('register'));
                      setFormError('');
                    }}
                    className={`px-2.5 sm:px-3.5 py-1.5 rounded-full text-xs sm:text-[13px] font-bold transition-all cursor-pointer whitespace-nowrap text-center ${
                      authModalTab === 'register'
                        ? 'bg-amber-600 text-white shadow-xs'
                        : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    Kayıt Ol
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-2 py-1">
                  <span
                    className={`w-2.5 h-2.5 rounded-full animate-pulse ${
                      activeVerifyTab === 'whatsapp' ? 'bg-emerald-500' : 'bg-amber-500'
                    }`}
                  ></span>
                  <span className="text-base font-black text-stone-900">Hesap Doğrulaması</span>
                </div>
              )}

              {/* Yuvarlak Modal Kapatma Butonu (Masaüstü) */}
              <button
                type="button"
                onClick={() => {
                  setIsWaitingApproval(false);
                  dispatch(closeAuthModal());
                }}
                className="hidden md:flex w-8 h-8 rounded-full bg-white border border-stone-200/90 text-stone-500 hover:text-stone-800 hover:bg-stone-100 items-center justify-center transition-colors cursor-pointer shrink-0 shadow-sm"
                aria-label="Kapat"
              >
                <i className="fa-solid fa-xmark text-sm"></i>
              </button>
            </div>

            {!isWaitingApproval && authModalNotice && (
              <div className="mb-4 flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50/90 px-3.5 py-2.5 text-xs font-semibold text-rose-900">
                <i className="fa-solid fa-heart text-rose-500 mt-0.5 shrink-0"></i>
                <span>{authModalNotice}</span>
              </div>
            )}

            {/* =============================================================== */}
            {/* 1. E-POSTA KODU VEYA WHATSAPP ONAY EKRANI                       */}
            {/* =============================================================== */}
            {isWaitingApproval ? (
              <div className="py-1 space-y-4 animate-in fade-in duration-200">
                {/* İki Yöntem Arası Sekme Değiştirici */}
                <div className="grid grid-cols-2 gap-1.5 bg-stone-100 p-1 rounded-2xl">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveVerifyTab('email');
                      setFormError('');
                    }}
                    className={`py-2 px-3 rounded-xl text-xs font-extrabold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                      activeVerifyTab === 'email'
                        ? 'bg-white text-brand-700 shadow-xs'
                        : 'text-stone-500 hover:text-stone-800'
                    }`}
                  >
                    <i className="fa-solid fa-envelope-circle-check"></i>
                    <span>E-Posta Kodu</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveVerifyTab('whatsapp');
                      setFormError('');
                    }}
                    className={`py-2 px-3 rounded-xl text-xs font-extrabold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                      activeVerifyTab === 'whatsapp'
                        ? 'bg-white text-emerald-700 shadow-xs'
                        : 'text-stone-500 hover:text-stone-800'
                    }`}
                  >
                    <i className="fa-brands fa-whatsapp text-sm"></i>
                    <span>WhatsApp Onayı</span>
                  </button>
                </div>

                {activeVerifyTab === 'email' ? (
                  <div className="space-y-3.5 animate-in fade-in duration-150">
                    <div className="text-center space-y-1">
                      <div className="w-12 h-12 rounded-2xl bg-amber-500 text-stone-950 flex items-center justify-center text-xl mx-auto shadow-md shadow-amber-500/20">
                        <i className="fa-solid fa-envelope-circle-check"></i>
                      </div>
                      <h3 className="text-lg font-black text-stone-900">E-Posta Adresinizi Doğrulayın</h3>
                      <p className="text-xs text-stone-600 max-w-md mx-auto leading-relaxed">
                        Sayın <strong>{pendingUser?.name || 'Müşterimiz'}</strong>,{' '}
                        <strong className="text-stone-900">{pendingUser?.email}</strong> adresine gönderilen 6 haneli kodu giriniz:
                      </p>
                    </div>

                    {emailVerifyInfo && (
                      <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs px-3.5 py-2.5 rounded-xl flex items-start gap-2">
                        <i className="fa-solid fa-circle-info text-emerald-600 mt-0.5 shrink-0"></i>
                        <span>{emailVerifyInfo}</span>
                      </div>
                    )}

                    {/* Belirgin Spam / Gereksiz Klasörü Uyarısı */}
                    <div className="bg-amber-50 border border-amber-300/90 text-amber-950 text-xs px-3.5 py-2.5 rounded-xl flex items-start gap-2.5 shadow-2xs">
                      <i className="fa-solid fa-triangle-exclamation text-amber-600 text-sm mt-0.5 shrink-0"></i>
                      <div className="leading-snug">
                        <strong className="block font-extrabold text-amber-950">
                          Önemli: Spam / Gereksiz Klasörünü Kontrol Edin!
                        </strong>
                        <span className="text-[11px] text-amber-900">
                          Onay kodu gelen kutunuzda görünmüyorsa lütfen <strong>Spam (Gereksiz / Önemsiz)</strong> klasörünüzü mutlaka kontrol ediniz.
                        </span>
                      </div>
                    </div>

                    <form onSubmit={handleVerifyEmailCode} className="space-y-3">
                      <div>
                        <label className="block text-[11px] font-bold text-stone-700 uppercase tracking-wide mb-1.5 text-center">
                          Doğrulama Kodu (6 Hane)
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          autoComplete="one-time-code"
                          maxLength={6}
                          required
                          value={emailVerifyCode}
                          onChange={(e) => {
                            setEmailVerifyCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                            setFormError('');
                          }}
                          className="w-full bg-stone-50 border-2 border-stone-200 focus:border-brand-500 focus:bg-white rounded-2xl px-4 py-3 text-center text-2xl font-black tracking-[0.45em] text-stone-900 font-mono focus:outline-none transition-colors"
                          placeholder="••••••"
                        />
                      </div>

                      {formError && (
                        <div className="bg-rose-50 border border-rose-200 text-rose-700 text-xs px-3.5 py-2 rounded-xl flex items-center gap-2">
                          <i className="fa-solid fa-circle-exclamation text-rose-500 shrink-0"></i>
                          <span>{formError}</span>
                        </div>
                      )}

                      <button
                        type="submit"
                        disabled={emailVerifyLoading || emailVerifyCode.replace(/\D/g, '').length !== 6}
                        className="w-full bg-brand-600 hover:bg-brand-700 disabled:bg-stone-300 disabled:text-stone-500 text-white font-black py-3 px-4 rounded-xl text-sm transition-all shadow-md shadow-brand-600/20 flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <i className={`fa-solid ${emailVerifyLoading ? 'fa-spinner fa-spin' : 'fa-check-double'}`}></i>
                        <span>{emailVerifyLoading ? 'Doğrulanıyor...' : 'E-Postamı Doğrula & Giriş Yap'}</span>
                      </button>
                    </form>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        disabled={emailResendCooldown > 0 || emailResendLoading}
                        onClick={handleResendEmailCode}
                        className="px-3.5 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 disabled:opacity-60 text-stone-800 text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5"
                      >
                        <i className={`fa-solid ${emailResendLoading ? 'fa-spinner fa-spin' : 'fa-paper-plane'} text-[11px]`}></i>
                        <span>
                          {emailResendLoading
                            ? 'Gönderiliyor...'
                            : emailResendCooldown > 0
                            ? `Kodu Tekrar Gönder (${emailResendCooldown} sn)`
                            : emailVerifyInfo
                            ? 'Kodu Tekrar Gönder'
                            : 'E-Posta Kodu Gönder'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setIsWaitingApproval(false);
                          setPendingToken('');
                          setWhatsappRequestSent(false);
                          setFormError('');
                        }}
                        className="px-3 py-2 rounded-xl text-stone-500 hover:text-stone-800 text-xs font-semibold underline cursor-pointer"
                      >
                        Giriş Ekranına Dön
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4 animate-in fade-in duration-150">
                    <div className="text-center space-y-1.5">
                      <div className="w-12 h-12 rounded-2xl bg-emerald-500 text-white flex items-center justify-center text-2xl mx-auto shadow-md shadow-emerald-500/25">
                        <i className="fa-brands fa-whatsapp"></i>
                      </div>
                      <h3 className="text-lg font-black text-stone-900">WhatsApp ile Yönetici Onayı</h3>
                      <p className="text-xs text-stone-600 max-w-md mx-auto leading-relaxed">
                        Sayın <strong>{pendingUser?.name || 'Müşterimiz'}</strong>, e-posta kodu yerine WhatsApp hattımızdan hızlı yönetici onayı talep edebilirsiniz.
                      </p>
                    </div>

                    <div className="space-y-1.5">
                      <button
                        type="button"
                        disabled={whatsappRequestLoading}
                        onClick={handleSendWhatsappApproval}
                        className="w-full bg-emerald-600 hover:bg-emerald-700 disabled:bg-stone-300 active:scale-98 text-white font-black py-3 px-4 rounded-xl text-sm transition-all shadow-md shadow-emerald-600/20 flex items-center justify-center gap-2.5 cursor-pointer text-center"
                      >
                        <i
                          className={`${
                            whatsappRequestLoading ? 'fa-solid fa-spinner fa-spin' : 'fa-brands fa-whatsapp text-xl'
                          }`}
                        ></i>
                        <span>
                          {whatsappRequestLoading
                            ? 'Talep İletiliyor...'
                            : "WhatsApp'tan Onay Talebi Gönder"}
                        </span>
                      </button>
                      <p className="text-[11px] text-stone-500 text-center leading-snug">
                        {whatsappRequestSent || !pendingToken
                          ? (
                            <>
                              Butona tıkladığınızda <strong>{displayWaPhone}</strong> restoran hattımıza hazır onay mesajınız açılır.
                            </>
                          )
                          : 'Butona tıkladığınızda onay talebiniz yöneticiye iletilir ve WhatsApp mesajı açılır. Onay tamamlanmadan hesabınız sisteme kaydedilmez.'}
                      </p>
                    </div>

                    {(whatsappRequestSent || !pendingToken) ? (
                      <div className="bg-stone-50 border border-stone-200 rounded-2xl p-3.5 space-y-2 text-center">
                        <div className="flex items-center justify-center gap-2 text-xs font-bold text-amber-800">
                          <i className="fa-solid fa-spinner animate-spin text-amber-600"></i>
                          <span>Yönetici onayı bekleniyor... (Otomatik Algılanacak)</span>
                        </div>
                        <div className="flex items-center justify-center gap-2 pt-1">
                          <button
                            type="button"
                            disabled={isCheckingStatus}
                            onClick={() => checkApprovalStatus(true)}
                            className="px-4 py-2 rounded-xl bg-white border border-stone-200 hover:bg-stone-100 text-stone-800 text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 shadow-2xs"
                          >
                            <i className={`fa-solid fa-arrows-rotate text-xs ${isCheckingStatus ? 'animate-spin' : ''}`}></i>
                            <span>{isCheckingStatus ? 'Kontrol Ediliyor...' : 'Onayı Kontrol Et'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setIsWaitingApproval(false);
                              setPendingToken('');
                              setWhatsappRequestSent(false);
                              setFormError('');
                            }}
                            className="px-3 py-2 rounded-xl text-stone-500 hover:text-stone-800 text-xs font-semibold underline cursor-pointer"
                          >
                            Giriş Ekranına Dön
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="text-center pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setIsWaitingApproval(false);
                            setPendingToken('');
                            setWhatsappRequestSent(false);
                            setFormError('');
                          }}
                          className="px-3 py-2 rounded-xl text-stone-500 hover:text-stone-800 text-xs font-semibold underline cursor-pointer"
                        >
                          Giriş Ekranına Dön
                        </button>
                      </div>
                    )}

                    {formError && (
                      <div className="bg-rose-50 border border-rose-200 text-rose-700 text-xs px-3.5 py-2 rounded-xl flex items-center gap-2">
                        <i className="fa-solid fa-circle-exclamation text-rose-500 shrink-0"></i>
                        <span>{formError}</span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <>
                {/* Bilgilendirme Rozeti (Mobilde üst görsel vitrin zaten açıklama sunduğu için masaüstünde gösterilir) */}
                <div className="hidden md:flex bg-stone-50 border border-stone-200/80 rounded-2xl p-3 text-xs text-stone-600 items-center gap-2.5 mb-4">
                  <i className="fa-solid fa-shield-halved text-emerald-600 text-sm shrink-0"></i>
                  <span>
                    {authModalTab === 'guest'
                      ? guestStep === 2
                        ? 'Gönderilen 6 haneli doğrulama kodu yalnızca 1 kez çalışır ve 10 dakika geçerlidir.'
                        : 'Üye olmadan hızlıca sipariş verebilirsiniz. Güvenlik için e-postanıza tek seferlik 6 haneli onay kodu gönderilir.'
                      : isRegister
                      ? 'Kayıt olurken E-Posta Doğrulama Kodu (anında aktif) veya WhatsApp Onayı yöntemlerinden dilediğinizi seçebilirsiniz.'
                      : 'Kayıtlı hesabınızla giriş yapabilir veya Misafir Girişi ile anında sipariş oluşturabilirsiniz.'}
                  </span>
                </div>

                {/* ----------------------------------------------------------- */}
                {/* 1. MİSAFİR GİRİŞİ FORMU (TEK KULLANIMLIK E-POSTA ONAYLI)    */}
                {/* ----------------------------------------------------------- */}
                {authModalTab === 'guest' && (
                  guestStep === 1 ? (
                    <form onSubmit={(e) => handleGuestSendCode(e, false)} className="space-y-3.5 animate-in fade-in duration-200">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                            Adınız Soyadınız *
                          </label>
                          <input
                            type="text"
                            required
                            value={guestName}
                            onChange={(e) => setGuestName(e.target.value)}
                            className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:border-emerald-500 text-stone-800 focus:bg-white"
                            placeholder="Örn: Ahmet Yılmaz"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                            E-Posta Adresiniz *
                          </label>
                          <input
                            type="email"
                            required
                            value={guestEmail}
                            onChange={(e) => {
                              setGuestEmail(e.target.value);
                              setFormError('');
                            }}
                            className={`w-full bg-stone-50 border rounded-xl px-3.5 py-2.5 text-sm focus:outline-none text-stone-800 focus:bg-white transition-colors ${
                              guestEmailStatus.state === 'valid'
                                ? 'border-emerald-400 focus:border-emerald-500'
                                : guestEmailStatus.state === 'invalid'
                                ? 'border-rose-400 focus:border-rose-500'
                                : guestEmailStatus.state === 'typo'
                                ? 'border-amber-400 focus:border-amber-500'
                                : 'border-stone-200 focus:border-emerald-500'
                            }`}
                            placeholder="ornek@gmail.com"
                          />
                          {guestEmailStatus.state === 'checking' && (
                            <p className="mt-1 text-[11px] text-stone-500 flex items-center gap-1.5">
                              <i className="fa-solid fa-spinner fa-spin text-[10px]"></i>
                              <span>{guestEmailStatus.message}</span>
                            </p>
                          )}
                          {guestEmailStatus.state === 'valid' && (
                            <p className="mt-1 text-[11px] text-emerald-700 font-semibold flex items-center gap-1">
                              <i className="fa-solid fa-circle-check text-[10px]"></i>
                              <span>{guestEmailStatus.message}</span>
                            </p>
                          )}
                          {guestEmailStatus.state === 'typo' && guestEmailStatus.suggestion && (
                            <div className="mt-1.5 bg-amber-50 border border-amber-200 rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px] text-amber-900">
                              <span className="truncate">
                                Bunu mu demek istediniz? <strong>{guestEmailStatus.suggestion}</strong>
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setGuestEmail(guestEmailStatus.suggestion);
                                  setFormError('');
                                }}
                                className="shrink-0 bg-amber-500 hover:bg-amber-600 text-stone-950 font-extrabold px-2 py-0.5 rounded-lg text-[10px] cursor-pointer transition-colors"
                              >
                                Düzelt
                              </button>
                            </div>
                          )}
                          {guestEmailStatus.state === 'invalid' && guestEmailStatus.message && (
                            <p className="mt-1 text-[11px] text-rose-600 font-semibold flex items-start gap-1 leading-snug">
                              <i className="fa-solid fa-triangle-exclamation text-[10px] mt-0.5 shrink-0"></i>
                              <span>{guestEmailStatus.message}</span>
                            </p>
                          )}
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-stone-700 mb-1.5 flex items-center justify-between">
                          <span className="flex items-center gap-1.5">
                            <i className="fa-brands fa-whatsapp text-emerald-600 text-sm"></i>
                            <span>WhatsApp Cep Telefonu Numaranız *</span>
                          </span>
                          <span className="text-[10px] text-stone-400 font-normal">
                            Teslimat iletişimi için
                          </span>
                        </label>
                        <input
                          type="tel"
                          inputMode="numeric"
                          maxLength={14}
                          required
                          value={guestPhone}
                          onChange={(e) => setGuestPhone(formatTurkishPhoneInput(e.target.value))}
                          className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:border-emerald-500 text-stone-800 focus:bg-white font-mono"
                          placeholder="05XX XXX XX XX"
                        />
                      </div>

                      <div className="bg-emerald-50/75 border border-emerald-200/80 rounded-xl px-3 py-2 text-[11px] text-emerald-900 flex items-start gap-2">
                        <i className="fa-solid fa-route text-emerald-600 mt-0.5 shrink-0"></i>
                        <span>
                          Teslimat bölgesi, açık adres, kat/daire ve ödeme tercihlerinizi bir sonraki{' '}
                          <strong>Sipariş Tamamlama</strong> ekranında belirleyeceksiniz.
                        </span>
                      </div>

                      <label className="flex items-start gap-2.5 bg-stone-50 border border-stone-200/90 rounded-xl px-3 py-2.5 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={guestKvkkConsent}
                          onChange={(e) => {
                            setGuestKvkkConsent(e.target.checked);
                            if (e.target.checked && formError) setFormError('');
                          }}
                          className="mt-0.5 w-4 h-4 rounded accent-emerald-600 cursor-pointer shrink-0"
                        />
                        <span className="text-[11px] text-stone-600 leading-snug">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.preventDefault();
                              setIsKvkkModalOpen(true);
                            }}
                            className="font-bold text-stone-900 underline underline-offset-2 hover:text-emerald-700 cursor-pointer"
                          >
                            6698 Sayılı KVKK Aydınlatma Metni
                          </button>{' '}
                          ve{' '}
                          <a
                            href="/kvkk#mesafeli-satis"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-bold text-stone-900 underline underline-offset-2 hover:text-emerald-700"
                          >
                            Sipariş Koşullarını
                          </a>{' '}
                          okudum, iletişim bilgilerimin yalnızca sipariş doğrulama ve teslimat amacıyla işlenmesini onaylıyorum.
                        </span>
                      </label>

                      {formError && (
                        <div className="bg-rose-50 border border-rose-200 text-rose-700 text-xs px-3.5 py-2.5 rounded-xl flex items-center gap-2">
                          <i className="fa-solid fa-circle-exclamation text-rose-500 shrink-0"></i>
                          <span>{formError}</span>
                        </div>
                      )}

                      <button
                        type="submit"
                        disabled={guestOtpLoading}
                        className="w-full bg-emerald-600 hover:bg-emerald-700 disabled:bg-stone-300 disabled:text-stone-500 text-white font-black py-3 rounded-xl text-xs sm:text-sm transition-all cursor-pointer flex items-center justify-center gap-2 shadow-md shadow-emerald-600/20 active:scale-98"
                      >
                        <i className={`fa-solid ${guestOtpLoading ? 'fa-spinner fa-spin' : 'fa-envelope-circle-check'} text-sm`}></i>
                        <span>{guestOtpLoading ? 'Onay Kodu Gönderiliyor...' : 'Tek Kullanımlık E-Posta Kodu Gönder'}</span>
                      </button>

                      <div className="text-center pt-1 text-[11px] text-stone-400">
                        Kayıtlı hesabınız var mı?{' '}
                        <button
                          type="button"
                          onClick={() => {
                            dispatch(setAuthModalTab('login'));
                            setFormError('');
                          }}
                          className="text-brand-600 hover:text-brand-700 font-bold underline cursor-pointer"
                        >
                          Giriş Yapın
                        </button>
                      </div>
                    </form>
                  ) : (
                    <div className="space-y-3.5 animate-in fade-in duration-150">
                      <div className="text-center space-y-1">
                        <div className="w-12 h-12 rounded-2xl bg-emerald-600 text-white flex items-center justify-center text-xl mx-auto shadow-md shadow-emerald-600/20">
                          <i className="fa-solid fa-envelope-circle-check"></i>
                        </div>
                        <h3 className="text-lg font-black text-stone-900">Tek Kullanımlık E-Posta Onayı</h3>
                        <p className="text-xs text-stone-600 max-w-md mx-auto leading-relaxed">
                          Sayın <strong>{guestName}</strong>,{' '}
                          <strong className="text-stone-900">{guestEmail.trim().toLowerCase()}</strong> adresine gönderilen{' '}
                          <strong>tek seferlik</strong> 6 haneli kodu giriniz:
                        </p>
                      </div>

                      {guestOtpInfo && (
                        <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs px-3.5 py-2.5 rounded-xl flex items-start gap-2">
                          <i className="fa-solid fa-circle-info text-emerald-600 mt-0.5 shrink-0"></i>
                          <span>{guestOtpInfo}</span>
                        </div>
                      )}

                      {/* Belirgin Spam / Gereksiz Klasörü Uyarısı */}
                      <div className="bg-amber-50 border border-amber-300/90 text-amber-950 text-xs px-3.5 py-2.5 rounded-xl flex items-start gap-2.5 shadow-2xs">
                        <i className="fa-solid fa-triangle-exclamation text-amber-600 text-sm mt-0.5 shrink-0"></i>
                        <div className="leading-snug">
                          <strong className="block font-extrabold text-amber-950">
                            Önemli: Spam / Gereksiz Klasörünü Kontrol Edin!
                          </strong>
                          <span className="text-[11px] text-amber-900">
                            Onay kodu gelen kutunuzda görünmüyorsa lütfen <strong>Spam (Gereksiz / Önemsiz)</strong> klasörünüzü mutlaka kontrol ediniz.
                          </span>
                        </div>
                      </div>

                      <form onSubmit={handleGuestVerifyCode} className="space-y-3">
                        <div>
                          <label className="block text-[11px] font-bold text-stone-700 uppercase tracking-wide mb-1.5 text-center">
                            Tek Kullanımlık Doğrulama Kodu (6 Hane)
                          </label>
                          <input
                            type="text"
                            inputMode="numeric"
                            autoComplete="one-time-code"
                            maxLength={6}
                            required
                            value={guestOtpCode}
                            onChange={(e) => {
                              setGuestOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                              setFormError('');
                            }}
                            className="w-full bg-stone-50 border-2 border-stone-200 focus:border-emerald-500 focus:bg-white rounded-2xl px-4 py-3 text-center text-2xl font-black tracking-[0.45em] text-stone-900 font-mono focus:outline-none transition-colors"
                            placeholder="••••••"
                          />
                        </div>

                        {formError && (
                          <div className="bg-rose-50 border border-rose-200 text-rose-700 text-xs px-3.5 py-2 rounded-xl flex items-center gap-2">
                            <i className="fa-solid fa-circle-exclamation text-rose-500 shrink-0"></i>
                            <span>{formError}</span>
                          </div>
                        )}

                        <button
                          type="submit"
                          disabled={guestOtpLoading || guestOtpCode.replace(/\D/g, '').length !== 6}
                          className="w-full bg-emerald-600 hover:bg-emerald-700 disabled:bg-stone-300 disabled:text-stone-500 text-white font-black py-3 px-4 rounded-xl text-sm transition-all shadow-md shadow-emerald-600/20 flex items-center justify-center gap-2 cursor-pointer"
                        >
                          <i className={`fa-solid ${guestOtpLoading ? 'fa-spinner fa-spin' : 'fa-check-double'}`}></i>
                          <span>{guestOtpLoading ? 'Doğrulanıyor...' : 'Kodu Doğrula & Misafir Girişi Yap'}</span>
                        </button>
                      </form>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <button
                          type="button"
                          disabled={guestResendCooldown > 0 || guestOtpLoading}
                          onClick={(e) => handleGuestSendCode(e, true)}
                          className="px-3.5 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 disabled:opacity-60 text-stone-800 text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5"
                        >
                          <i className={`fa-solid ${guestOtpLoading ? 'fa-spinner fa-spin' : 'fa-paper-plane'} text-[11px]`}></i>
                          <span>
                            {guestResendCooldown > 0
                              ? `Yeni Kod Gönder (${guestResendCooldown} sn)`
                              : 'Yeni Kod Gönder'}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setGuestStep(1);
                            setGuestOtpCode('');
                            setFormError('');
                          }}
                          className="px-3 py-2 rounded-xl text-stone-500 hover:text-stone-800 text-xs font-semibold underline cursor-pointer"
                        >
                          ← Bilgileri Düzenle
                        </button>
                      </div>
                    </div>
                  )
                )}

                {/* ----------------------------------------------------------- */}
                {/* 2. GİRİŞ FORMU & ŞİFREMİ UNUTTUM                           */}
                {/* ----------------------------------------------------------- */}
                {authModalTab === 'login' && (
                  isForgotPassword ? (
                    <div className="space-y-4 animate-in fade-in duration-200">
                      <div className="flex items-center gap-2.5 pb-2 border-b border-stone-200/80">
                        <span className="w-8 h-8 rounded-xl bg-amber-500 text-stone-950 flex items-center justify-center font-bold text-sm shadow-xs">
                          <i className="fa-solid fa-key"></i>
                        </span>
                        <div>
                          <h3 className="font-extrabold text-base text-stone-900 leading-tight">
                            Şifremi Unuttum
                          </h3>
                          <p className="text-[11px] text-stone-500">
                            {forgotStep === 1
                              ? 'Kayıtlı e-posta adresinizi girerek doğrulama kodu talep edin.'
                              : 'E-postanıza iletilen doğrulama kodu ile yeni şifrenizi belirleyin.'}
                          </p>
                        </div>
                      </div>

                      {forgotStep === 1 ? (
                        <form onSubmit={handleRequestPasswordReset} className="space-y-4">
                          <div className="bg-amber-50/80 border border-amber-200/90 p-3.5 rounded-2xl text-xs text-amber-950 flex items-start gap-2.5">
                            <i className="fa-solid fa-envelope-open-text text-amber-600 text-base mt-0.5 shrink-0"></i>
                            <div>
                              <strong className="block font-bold">E-Posta ile Güvenli Şifre Yenileme</strong>
                              <p className="text-[11px] text-amber-900 mt-0.5 leading-relaxed">
                                Hesabınıza kayıtlı e-posta adresinizi giriniz. 6 haneli doğrulama kodunuz anında e-postanıza iletilecektir.
                              </p>
                            </div>
                          </div>

                          <div>
                            <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                              Kayıtlı E-Posta Adresiniz *
                            </label>
                            <input
                              type="email"
                              required
                              value={forgotInput}
                              onChange={(e) => setForgotInput(e.target.value)}
                              className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:border-brand-500 text-stone-800 focus:bg-white"
                              placeholder="ornek@mail.com"
                            />
                          </div>

                          {forgotError && (
                            <div className="bg-rose-50 border border-rose-200 text-rose-700 text-xs px-3.5 py-2 rounded-xl flex items-center gap-2">
                              <i className="fa-solid fa-circle-exclamation text-rose-500 shrink-0"></i>
                              <span>{forgotError}</span>
                            </div>
                          )}

                          {forgotSuccess && (
                            <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs px-3.5 py-2.5 rounded-xl flex items-center gap-2">
                              <i className="fa-solid fa-circle-check text-emerald-600 shrink-0"></i>
                              <span>{forgotSuccess}</span>
                            </div>
                          )}

                          <button
                            type="submit"
                            disabled={forgotLoading}
                            className="w-full bg-stone-900 hover:bg-black disabled:bg-stone-400 text-white font-bold py-3 px-4 rounded-xl text-xs sm:text-sm transition-colors cursor-pointer flex items-center justify-center gap-2 shadow-sm"
                          >
                            <i className={`fa-solid ${forgotLoading ? 'fa-spinner fa-spin' : 'fa-paper-plane'}`}></i>
                            <span>{forgotLoading ? 'Kod Gönderiliyor...' : 'Doğrulama Kodu Gönder'}</span>
                          </button>

                          <div className="text-center pt-1">
                            <button
                              type="button"
                              onClick={() => {
                                setIsForgotPassword(false);
                                setForgotError('');
                                setForgotSuccess('');
                              }}
                              className="text-xs text-stone-500 hover:text-stone-800 font-semibold cursor-pointer underline"
                            >
                              ← Giriş Ekranına Dön
                            </button>
                          </div>
                        </form>
                      ) : (
                        /* Step 2: Code verification & new password */
                        <form onSubmit={handleConfirmPasswordReset} className="space-y-3.5">
                          <div className="bg-amber-50 border border-amber-200 p-3 rounded-xl text-xs text-amber-900 space-y-1.5">
                            <div>
                              <p className="font-bold">
                                {forgotResult?.name ? `Sn. ${forgotResult.name},` : 'Değerli Müşterimiz,'}
                              </p>
                              <p className="text-[11px] text-amber-800 mt-0.5">
                                Lütfen <strong>{forgotInput}</strong> adresinize gönderilen 6 haneli kodu ve kullanmak istediğiniz yeni şifrenizi giriniz.
                              </p>
                            </div>
                            <p className="text-[11px] font-bold text-amber-950 bg-amber-100/80 border border-amber-300/70 rounded-lg px-2.5 py-1.5 flex items-start gap-1.5">
                              <i className="fa-solid fa-triangle-exclamation text-amber-600 mt-0.5 shrink-0"></i>
                              <span>
                                E-posta gelen kutunuzda görünmüyorsa lütfen <strong>Spam (Gereksiz / Önemsiz)</strong> klasörünüzü mutlaka kontrol ediniz.
                              </span>
                            </p>
                          </div>

                          <div>
                            <label className="block text-xs font-semibold text-stone-700 mb-1">
                              6 Haneli Doğrulama Kodu *
                            </label>
                            <input
                              type="text"
                              required
                              maxLength={6}
                              value={forgotCode}
                              onChange={(e) => setForgotCode(e.target.value.replace(/\D/g, ''))}
                              className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3.5 py-2.5 text-center tracking-widest text-base font-black focus:outline-none focus:border-brand-500 text-stone-900 font-mono"
                              placeholder="123456"
                            />
                          </div>

                          <div className="relative">
                            <div className="flex items-center justify-between mb-1">
                              <label className="block text-xs font-semibold text-stone-700">
                                Yeni Şifreniz *
                              </label>
                              <button
                                type="button"
                                onClick={() => setShowForgotPass((v) => !v)}
                                className="text-[11px] font-semibold text-stone-500 hover:text-stone-800 cursor-pointer flex items-center gap-1"
                              >
                                <i className={`fa-solid ${showForgotPass ? 'fa-eye-slash' : 'fa-eye'}`}></i>
                                <span>{showForgotPass ? 'Gizle' : 'Göster'}</span>
                              </button>
                            </div>
                            <input
                              type={showForgotPass ? 'text' : 'password'}
                              required
                              minLength={8}
                              autoComplete="new-password"
                              value={forgotNewPass}
                              onChange={(e) => setForgotNewPass(e.target.value)}
                              className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:border-brand-500 text-stone-900"
                              placeholder="Örn: Lezzet.2026!"
                            />
                            <PasswordStrengthMeter password={forgotNewPass} context={{ email: forgotInput }} />
                          </div>

                          <div className="relative">
                            <label className="block text-xs font-semibold text-stone-700 mb-1">
                              Yeni Şifreniz (Tekrar) *
                            </label>
                            <input
                              type={showForgotPass ? 'text' : 'password'}
                              required
                              minLength={8}
                              autoComplete="new-password"
                              value={forgotNewPassConfirm}
                              onChange={(e) => setForgotNewPassConfirm(e.target.value)}
                              className={`w-full bg-stone-50 border rounded-xl px-3.5 py-2.5 text-sm focus:outline-none text-stone-900 ${
                                forgotNewPassConfirm && forgotNewPass !== forgotNewPassConfirm
                                  ? 'border-rose-400 focus:border-rose-500'
                                  : forgotNewPassConfirm && forgotNewPass === forgotNewPassConfirm
                                    ? 'border-emerald-400 focus:border-emerald-500'
                                    : 'border-stone-200 focus:border-brand-500'
                              }`}
                              placeholder="Yeni şifrenizi tekrar giriniz"
                            />
                            <PasswordMatchIndicator password={forgotNewPass} confirmPassword={forgotNewPassConfirm} />
                          </div>

                          {forgotError && (
                            <div className="bg-rose-50 border border-rose-200 text-rose-700 text-xs px-3.5 py-2 rounded-xl flex items-center gap-2">
                              <i className="fa-solid fa-circle-exclamation text-rose-500 shrink-0"></i>
                              <span>{forgotError}</span>
                            </div>
                          )}

                          <button
                            type="submit"
                            disabled={forgotLoading}
                            className="w-full bg-amber-500 hover:bg-amber-600 text-stone-950 font-black py-3 rounded-xl text-xs sm:text-sm transition-all shadow-md cursor-pointer flex items-center justify-center gap-2"
                          >
                            <i className={`fa-solid ${forgotLoading ? 'fa-spinner fa-spin' : 'fa-check'}`}></i>
                            <span>{forgotLoading ? 'Güncelleniyor...' : 'Yeni Şifreyi Kaydet ve Giriş Yap'}</span>
                          </button>

                          <div className="text-center pt-1">
                            <button
                              type="button"
                              onClick={() => {
                                setForgotStep(1);
                                setForgotError('');
                              }}
                              className="text-xs text-stone-500 hover:text-stone-800 font-semibold cursor-pointer underline"
                            >
                              ← Geri Dön (Farklı E-Posta Gir)
                            </button>
                          </div>
                        </form>
                      )}
                    </div>
                  ) : (
                    <form onSubmit={handleLoginSubmit} className="space-y-4">
                      <div>
                        <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                          E-Posta Adresi veya Telefon
                        </label>
                        <input
                          type="text"
                          required
                          autoComplete="username"
                          value={loginEmail}
                          onChange={(e) => setLoginEmail(e.target.value)}
                          className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:border-brand-500 text-stone-800 focus:bg-white"
                          placeholder="ornek@mail.com veya 0532 123 45 67"
                        />
                      </div>

                      <div>
                        <div className="flex justify-between items-center mb-1.5">
                          <label className="block text-xs font-semibold text-stone-700">
                            Şifre
                          </label>
                          <button
                            type="button"
                            onClick={() => {
                              setIsForgotPassword(true);
                              setForgotInput(loginEmail && loginEmail.includes('@') ? loginEmail.trim() : '');
                              setForgotError('');
                              setForgotSuccess('');
                              setForgotStep(1);
                            }}
                            className="text-xs text-brand-600 hover:text-brand-700 font-bold transition-colors cursor-pointer"
                          >
                            Şifremi Unuttum?
                          </button>
                        </div>
                        <input
                          type="password"
                          required
                          value={loginPass}
                          onChange={(e) => setLoginPass(e.target.value)}
                          className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:border-brand-500 text-stone-800 focus:bg-white"
                          placeholder="••••••••"
                        />
                      </div>

                      {formError && (
                        <div className="bg-rose-50 border border-rose-200 text-rose-700 text-xs px-3.5 py-2 rounded-xl flex items-center gap-2">
                          <i className="fa-solid fa-circle-exclamation text-rose-500 shrink-0"></i>
                          <span>{formError}</span>
                        </div>
                      )}

                      <button
                        type="submit"
                        className="w-full bg-stone-900 hover:bg-black text-white font-bold py-3 rounded-xl text-sm transition-colors cursor-pointer"
                      >
                        Giriş Yap
                      </button>
                    </form>
                  )
                )}

                {/* ----------------------------------------------------------- */}
                {/* 3. KAYIT OL FORMU (SİMETRİK 2 SÜTUNLU KOMPAKT DÜZEN)         */}
                {/* ----------------------------------------------------------- */}
                {authModalTab === 'register' && (
                  <form onSubmit={handleRegisterSubmit} noValidate className="space-y-2.5">
                    {/* Mobil Adım Göstergesi (1. Adım -> 2. Adım -> Son Adım) */}
                    <div className="sm:hidden flex items-center justify-between gap-1.5 bg-white border border-stone-200/90 rounded-2xl p-2 shadow-2xs">
                      <button
                        type="button"
                        onClick={() => {
                          setFormError('');
                          setRegMobileStep(1);
                        }}
                        className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-xl text-[11px] font-extrabold transition-all cursor-pointer ${
                          regMobileStep === 1
                            ? 'bg-amber-500 text-white shadow-xs'
                            : 'bg-emerald-50 text-emerald-700 border border-emerald-200/80'
                        }`}
                      >
                        <span
                          className={`w-4 h-4 rounded-full text-[10px] flex items-center justify-center font-black ${
                            regMobileStep === 1 ? 'bg-white/25 text-white' : 'bg-emerald-600 text-white'
                          }`}
                        >
                          {regMobileStep > 1 ? <i className="fa-solid fa-check text-[9px]"></i> : '1'}
                        </span>
                        <span>Hesap</span>
                      </button>

                      <i className="fa-solid fa-chevron-right text-[9px] text-stone-300 shrink-0"></i>

                      <button
                        type="button"
                        onClick={() => {
                          if (regMobileStep === 1) handleRegisterNextStep();
                        }}
                        className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-xl text-[11px] font-extrabold transition-all cursor-pointer ${
                          regMobileStep === 2
                            ? 'bg-amber-500 text-white shadow-xs'
                            : 'bg-stone-100 text-stone-500'
                        }`}
                      >
                        <span
                          className={`w-4 h-4 rounded-full text-[10px] flex items-center justify-center font-black ${
                            regMobileStep === 2 ? 'bg-white/25 text-white' : 'bg-stone-200 text-stone-600'
                          }`}
                        >
                          2
                        </span>
                        <span>Adres &amp; Onay</span>
                      </button>

                      <i className="fa-solid fa-chevron-right text-[9px] text-stone-300 shrink-0"></i>

                      <div className="flex items-center justify-center gap-1 py-1.5 px-2 rounded-xl text-[11px] font-bold bg-stone-50 text-stone-400">
                        <span className="w-4 h-4 rounded-full bg-stone-200/80 text-stone-500 text-[10px] flex items-center justify-center font-black">
                          3
                        </span>
                        <span>Son</span>
                      </div>
                    </div>

                    {/* Satır 1: Ad Soyad | Cep Telefonu (Mobil: Adım 1) */}
                    <div className={`${regMobileStep === 1 ? 'grid' : 'hidden sm:grid'} grid-cols-1 sm:grid-cols-2 gap-2.5 items-start`}>
                      <div>
                        <label className="block text-[11px] font-bold text-stone-700 mb-1">
                          Ad Soyad *
                        </label>
                        <div className="relative">
                          <input
                            type="text"
                            required
                            value={regName}
                            onChange={(e) => setRegName(e.target.value)}
                            className="w-full bg-white border border-stone-200/90 rounded-xl pl-3 pr-9 py-2 text-xs sm:text-sm focus:outline-none focus:border-amber-500 text-stone-800 shadow-2xs"
                            placeholder="Adınız Soyadınız"
                          />
                          <i className="fa-regular fa-user text-stone-400 text-xs absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"></i>
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-stone-700 mb-1">
                          Cep Telefonu *
                        </label>
                        <div className="relative">
                          <input
                            type="tel"
                            inputMode="numeric"
                            maxLength={14}
                            required
                            value={regPhone}
                            onChange={(e) => setRegPhone(formatTurkishPhoneInput(e.target.value))}
                            className="w-full bg-white border border-stone-200/90 rounded-xl pl-3 pr-9 py-2 text-xs sm:text-sm focus:outline-none focus:border-amber-500 text-stone-800 font-mono shadow-2xs"
                            placeholder="05XX XXX XX XX"
                          />
                          <i className="fa-solid fa-phone text-stone-400 text-xs absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"></i>
                        </div>
                      </div>
                    </div>

                    {/* Satır 2: E-Posta Adresi (Mobil: Adım 1) | Bölge / Mahalle (Mobil: Adım 2) */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-start">
                      <div className={`relative ${regMobileStep === 1 ? 'block' : 'hidden sm:block'}`}>
                        <label className="block text-[11px] font-bold text-stone-700 mb-1">
                          E-Posta Adresi *
                        </label>
                        <div className="relative">
                          <input
                            type="email"
                            required
                            value={regEmail}
                            onChange={(e) => {
                              setRegEmail(e.target.value);
                              setFormError('');
                            }}
                            className={`w-full bg-white border rounded-xl pl-3 pr-9 py-2 text-xs sm:text-sm focus:outline-none text-stone-800 transition-colors shadow-2xs ${
                              regEmailStatus.state === 'valid'
                                ? 'border-emerald-400 focus:border-emerald-500'
                                : regEmailStatus.state === 'invalid'
                                ? 'border-rose-400 focus:border-rose-500'
                                : regEmailStatus.state === 'typo'
                                ? 'border-amber-400 focus:border-amber-500'
                                : 'border-stone-200/90 focus:border-amber-500'
                            }`}
                            placeholder="ornek@gmail.com"
                          />
                          <i className="fa-regular fa-envelope text-stone-400 text-xs absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"></i>
                        </div>
                        {regEmailStatus.state === 'checking' && (
                          <p className="mt-0.5 text-[10px] text-stone-500 flex items-center gap-1">
                            <i className="fa-solid fa-spinner fa-spin text-[9px]"></i>
                            <span className="truncate">{regEmailStatus.message}</span>
                          </p>
                        )}
                        {regEmailStatus.state === 'valid' && (
                          <p className="mt-0.5 text-[10px] text-emerald-700 font-semibold flex items-center gap-1">
                            <i className="fa-solid fa-circle-check text-[9px]"></i>
                            <span className="truncate">{regEmailStatus.message}</span>
                          </p>
                        )}
                        {regEmailStatus.state === 'typo' && regEmailStatus.suggestion && (
                          <div className="mt-1 bg-amber-50 border border-amber-200 rounded-lg px-2 py-1 flex items-center justify-between gap-1.5 text-[10px] text-amber-900">
                            <span className="truncate">
                              <strong>{regEmailStatus.suggestion}</strong>?
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setRegEmail(regEmailStatus.suggestion);
                                setFormError('');
                              }}
                              className="shrink-0 bg-amber-500 hover:bg-amber-600 text-stone-950 font-extrabold px-1.5 py-0.5 rounded text-[10px] cursor-pointer"
                            >
                              Düzelt
                            </button>
                          </div>
                        )}
                        {regEmailStatus.state === 'invalid' && regEmailStatus.message && (
                          <p className="mt-0.5 text-[10px] text-rose-600 font-semibold flex items-start gap-1 leading-tight">
                            <i className="fa-solid fa-triangle-exclamation text-[9px] mt-0.5 shrink-0"></i>
                            <span>{regEmailStatus.message}</span>
                          </p>
                        )}
                      </div>

                      <div className={regMobileStep === 2 ? 'block' : 'hidden sm:block'}>
                        <label className="block text-[11px] font-bold text-stone-700 mb-1">
                          Bölge / Mahalle *
                        </label>
                        <select
                          value={regNeighborhood}
                          onChange={(e) => setRegNeighborhood(e.target.value)}
                          className="w-full bg-white border border-stone-200/90 rounded-xl px-3 py-2 text-xs sm:text-sm font-medium text-stone-800 focus:outline-none focus:border-amber-500 cursor-pointer shadow-2xs"
                        >
                          {activeRegions.map((nh) => (
                            <option key={nh.name} value={nh.name}>
                              {nh.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* Satır 3: Şifre | Şifre (Tekrar) (Mobil: Adım 1) */}
                    <div className={`${regMobileStep === 1 ? 'grid' : 'hidden sm:grid'} grid-cols-1 sm:grid-cols-2 gap-2.5 items-start`}>
                      <div className="relative">
                        <label className="block text-[11px] font-bold text-stone-700 mb-1">
                          Şifre *
                        </label>
                        <div className="relative">
                          <input
                            type={showRegPass ? 'text' : 'password'}
                            required
                            minLength={8}
                            autoComplete="new-password"
                            value={regPass}
                            onChange={(e) => setRegPass(e.target.value)}
                            className="w-full bg-white border border-stone-200/90 rounded-xl pl-3 pr-9 py-2 text-xs sm:text-sm focus:outline-none focus:border-amber-500 text-stone-800 shadow-2xs"
                            placeholder="Örn: Lezzet.2026!"
                          />
                          <button
                            type="button"
                            onClick={() => setShowRegPass((v) => !v)}
                            aria-label={showRegPass ? 'Şifreyi gizle' : 'Şifreyi göster'}
                            className="text-stone-400 hover:text-stone-700 text-xs absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer"
                          >
                            <i className={`fa-regular ${showRegPass ? 'fa-eye-slash' : 'fa-eye'}`}></i>
                          </button>
                        </div>
                        <PasswordStrengthMeter password={regPass} context={{ email: regEmail, name: regName }} />
                      </div>

                      <div className="relative">
                        <label className="block text-[11px] font-bold text-stone-700 mb-1">
                          Şifre (Tekrar) *
                        </label>
                        <div className="relative">
                          <input
                            type={showRegPass ? 'text' : 'password'}
                            required
                            minLength={8}
                            autoComplete="new-password"
                            value={regPassConfirm}
                            onChange={(e) => setRegPassConfirm(e.target.value)}
                            className={`w-full bg-white border rounded-xl pl-3 pr-9 py-2 text-xs sm:text-sm focus:outline-none text-stone-800 shadow-2xs ${
                              regPassConfirm && regPass !== regPassConfirm
                                ? 'border-rose-400 focus:border-rose-500'
                                : regPassConfirm && regPass === regPassConfirm
                                  ? 'border-emerald-400 focus:border-emerald-500'
                                  : 'border-stone-200/90 focus:border-amber-500'
                            }`}
                            placeholder="Şifrenizi tekrar giriniz"
                          />
                          <i className="fa-solid fa-lock text-stone-400 text-xs absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"></i>
                        </div>
                        <PasswordMatchIndicator password={regPass} confirmPassword={regPassConfirm} />
                      </div>
                    </div>

                    {/* Mobil Adım 2 Özet Çubuğu */}
                    {regMobileStep === 2 && (
                      <div className="sm:hidden flex items-center justify-between gap-2 bg-emerald-50/80 border border-emerald-200/80 rounded-xl px-3 py-2 text-[11px]">
                        <div className="min-w-0">
                          <span className="font-extrabold text-stone-900 block truncate">{regName}</span>
                          <span className="text-[10px] text-stone-600 block truncate">{regEmail} &bull; {regPhone}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setFormError('');
                            setRegMobileStep(1);
                          }}
                          className="shrink-0 text-[10px] font-extrabold text-amber-800 bg-white border border-amber-200 px-2.5 py-1 rounded-lg cursor-pointer"
                        >
                          Düzenle
                        </button>
                      </div>
                    )}

                    {/* Satır 4, 5, 6, 7: Adres, Mesafe, Doğrulama & KVKK (Mobil: Adım 2 | Masaüstü: Her Zaman Görünür) */}
                    <div className={`${regMobileStep === 2 ? 'space-y-2.5' : 'hidden sm:block sm:space-y-2.5'}`}>
                    {/* Satır 4: Açık Adres (GPS Destekli) + Manuel Blok, Kat & Kapı/Daire No */}
                    <div className="space-y-1.5">
                      <div className="grid grid-cols-12 gap-2 items-end">
                        <div className="col-span-12">
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <label className="block text-[11px] font-bold text-stone-700">
                              Açık Adres (Sokak, Bina) *
                            </label>
                            {regCoords ? (
                              <div className="inline-flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  disabled={regGpsLoading}
                                  onClick={() => handleUsePhoneLocation('register')}
                                  className="inline-flex items-center gap-1 text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded-full hover:bg-emerald-100 transition-colors cursor-pointer disabled:opacity-50"
                                  title="Telefon GPS konumunu yeniden al ve adresi güncelle"
                                >
                                  <i className={`fa-solid ${regGpsLoading ? 'fa-spinner fa-spin' : 'fa-location-crosshairs'}`}></i>
                                  <span>{regGpsLoading ? 'Alınıyor...' : 'Konum Alındı'}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRegCoords(null);
                                    setRegGpsNeighborhood('');
                                    setRegGpsError('');
                                  }}
                                  aria-label="GPS konumunu temizle"
                                  title="GPS konumunu kaldır"
                                  className="w-5 h-5 rounded-full bg-stone-100 hover:bg-rose-100 text-stone-500 hover:text-rose-600 flex items-center justify-center text-[10px] cursor-pointer transition-colors"
                                >
                                  <i className="fa-solid fa-xmark"></i>
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                disabled={regGpsLoading}
                                onClick={() => handleUsePhoneLocation('register')}
                                className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200/90 px-2.5 py-0.5 rounded-full transition-colors cursor-pointer disabled:opacity-50 shrink-0 shadow-2xs"
                                title="Telefon konum izni ile bölgenizi ve açık adresinizi otomatik doldurun"
                              >
                                <i className={`fa-solid ${regGpsLoading ? 'fa-spinner fa-spin' : 'fa-location-crosshairs'}`}></i>
                                <span>{regGpsLoading ? 'Konum Alınıyor...' : 'Konumumu Al'}</span>
                              </button>
                            )}
                          </div>
                          <input
                            type="text"
                            required
                            value={regAddress}
                            onChange={(e) => setRegAddress(e.target.value)}
                            className="w-full bg-white border border-stone-200/90 rounded-xl px-3 py-2 text-xs sm:text-sm focus:outline-none focus:border-amber-500 text-stone-800 shadow-2xs"
                            placeholder="Sokak, Cadde, Bina No..."
                          />
                        </div>

                        <div className="col-span-4">
                          <label className="block text-[11px] font-bold text-stone-700 mb-1">
                            Blok
                          </label>
                          <input
                            type="text"
                            maxLength={20}
                            value={regBlock}
                            onChange={(e) => setRegBlock(e.target.value)}
                            className="w-full bg-white border border-stone-200/90 rounded-xl px-3 py-2 text-xs sm:text-sm focus:outline-none focus:border-amber-500 text-stone-800 shadow-2xs"
                            placeholder="Örn: A Blok"
                          />
                        </div>

                        <div className="col-span-4">
                          <label className="block text-[11px] font-bold text-stone-700 mb-1">
                            Kat *
                          </label>
                          <input
                            type="text"
                            required
                            maxLength={20}
                            value={regFloor}
                            onChange={(e) => setRegFloor(e.target.value)}
                            className="w-full bg-white border border-stone-200/90 rounded-xl px-3 py-2 text-xs sm:text-sm focus:outline-none focus:border-amber-500 text-stone-800 shadow-2xs"
                            placeholder="Örn: 3 / Zemin"
                          />
                        </div>

                        <div className="col-span-4">
                          <label className="block text-[11px] font-bold text-stone-700 mb-1">
                            Kapı / Daire *
                          </label>
                          <input
                            type="text"
                            required
                            maxLength={20}
                            value={regDoorNo}
                            onChange={(e) => setRegDoorNo(e.target.value)}
                            className="w-full bg-white border border-stone-200/90 rounded-xl px-3 py-2 text-xs sm:text-sm focus:outline-none focus:border-amber-500 text-stone-800 shadow-2xs"
                            placeholder="Örn: Daire 7"
                          />
                        </div>
                      </div>
                      {regGpsError && (
                        <p className="text-[10px] text-rose-600 font-semibold leading-snug">
                          <i className="fa-solid fa-circle-exclamation mr-1"></i>
                          {regGpsError}
                        </p>
                      )}
                      {regGpsNeighborhood &&
                        regGpsNeighborhood !== 'Diğer / Açık Adres' &&
                        regNeighborhood !== regGpsNeighborhood && (
                          <div className="bg-amber-50 border border-amber-300/90 rounded-lg px-2.5 py-1.5 text-[10.5px] text-amber-950 flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold flex items-center gap-1.5">
                              <i className="fa-solid fa-location-dot text-amber-600 shrink-0"></i>
                              <span>
                                Konumunuz <strong>{regGpsNeighborhood}</strong> bölgesinde görünüyor.
                              </span>
                            </span>
                            <button
                              type="button"
                              onClick={() => setRegNeighborhood(regGpsNeighborhood)}
                              className="shrink-0 px-2 py-0.5 rounded-md bg-white hover:bg-amber-100 border border-amber-300 text-amber-900 font-extrabold text-[10px] cursor-pointer"
                            >
                              Konum Bölgesine Dön
                            </button>
                          </div>
                        )}
                    </div>

                    {/* Satır 5: Bölge Minimum Tutar & Teslimat Şeridi (Kayıtta km gizli, arka planda kontrol edilir) */}
                    <DeliveryQuotePreview
                      address={regAddress ? `[${regNeighborhood}] ${regAddress}` : `[${regNeighborhood}]`}
                      neighborhood={regNeighborhood}
                      lat={regCoords?.lat ?? null}
                      lng={regCoords?.lng ?? null}
                      className="mt-0"
                      compact
                      hideDistance
                      onSelectDetectedRegion={(nh) => setRegNeighborhood(nh)}
                    />

                    {/* Satır 6: Hesap Doğrulama Yöntemi Kartları */}
                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => setRegVerifyMethod('email')}
                        className={`px-3 py-2 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between gap-2 ${
                          regVerifyMethod === 'email'
                            ? 'border-amber-500 bg-amber-50/70 ring-1 ring-amber-500/20'
                            : 'border-stone-200/90 bg-white hover:border-stone-300'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 text-xs ${
                              regVerifyMethod === 'email'
                                ? 'bg-amber-600 text-white'
                                : 'bg-stone-100 text-stone-500'
                            }`}
                          >
                            <i className="fa-regular fa-envelope"></i>
                          </span>
                          <span className="min-w-0">
                            <span className="block text-xs font-extrabold text-stone-900 leading-tight">
                              E-Posta Kodu
                            </span>
                            <span className="block text-[10px] text-stone-500 leading-tight truncate mt-0.5">
                              Anında 6 haneli kod
                            </span>
                          </span>
                        </div>
                        {regVerifyMethod === 'email' && (
                          <i className="fa-solid fa-circle-check text-amber-600 text-sm shrink-0"></i>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => setRegVerifyMethod('whatsapp')}
                        className={`px-3 py-2 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between gap-2 ${
                          regVerifyMethod === 'whatsapp'
                            ? 'border-emerald-500 bg-emerald-50/70 ring-1 ring-emerald-500/20'
                            : 'border-stone-200/90 bg-white hover:border-stone-300'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 text-sm ${
                              regVerifyMethod === 'whatsapp'
                                ? 'bg-emerald-600 text-white'
                                : 'bg-stone-100 text-stone-500'
                            }`}
                          >
                            <i className="fa-brands fa-whatsapp"></i>
                          </span>
                          <span className="min-w-0">
                            <span className="block text-xs font-extrabold text-stone-900 leading-tight">
                              WhatsApp Onayı
                            </span>
                            <span className="block text-[10px] text-stone-500 leading-tight truncate mt-0.5">
                              Yönetici onayı ile
                            </span>
                          </span>
                        </div>
                        {regVerifyMethod === 'whatsapp' && (
                          <i className="fa-solid fa-circle-check text-emerald-600 text-sm shrink-0"></i>
                        )}
                      </button>
                    </div>

                    {/* Satır 7: Tek Satır Beyaz KVKK Onayı */}
                    <div className="bg-white border border-stone-200/90 rounded-xl px-3 py-2 shadow-2xs">
                      <label className="flex items-center gap-2 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={kvkkConsent}
                          onChange={(e) => setKvkkConsent(e.target.checked)}
                          className="w-3.5 h-3.5 rounded border-stone-300 text-amber-600 focus:ring-amber-500 cursor-pointer shrink-0"
                        />
                        <span className="text-[10.5px] text-stone-600 leading-snug">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setIsKvkkModalOpen(true);
                            }}
                            className="font-bold text-stone-900 underline hover:text-amber-700 cursor-pointer"
                          >
                            6698 Sayılı KVKK Aydınlatma Metni
                          </button>
                          &apos;ni okudum; güvenlik, doğrulama ve sipariş süreçlerini kabul ediyorum.
                        </span>
                      </label>
                    </div>
                    </div>

                    {formError && (
                      <div className="bg-rose-50 border border-rose-200 text-rose-700 text-xs px-3 py-2 rounded-xl flex items-center gap-2">
                        <i className="fa-solid fa-circle-exclamation text-rose-500 shrink-0"></i>
                        <span>{formError}</span>
                      </div>
                    )}

                    {/* Mobil Adım 1: Sonraki Butonu */}
                    {regMobileStep === 1 && (
                      <button
                        type="button"
                        onClick={handleRegisterNextStep}
                        className="sm:hidden w-full bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white font-black py-3 rounded-xl text-xs transition-all cursor-pointer flex items-center justify-center gap-2 shadow-sm active:scale-98"
                      >
                        <span>Sonraki Adım: Adres &amp; Onay</span>
                        <i className="fa-solid fa-arrow-right text-xs"></i>
                      </button>
                    )}

                    {/* Satır 8: Ana Kayıt Butonu (Mobilde Adım 2'de Geri butonuyla birlikte, Masaüstünde her zaman tam genişlik) */}
                    <div className={`${regMobileStep === 2 ? 'flex' : 'hidden sm:flex'} items-center gap-2`}>
                      <button
                        type="button"
                        onClick={() => {
                          setFormError('');
                          setRegMobileStep(1);
                        }}
                        className="sm:hidden shrink-0 px-4 py-2.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 font-extrabold text-xs border border-stone-200 transition-colors cursor-pointer flex items-center gap-1.5"
                      >
                        <i className="fa-solid fa-arrow-left text-[11px]"></i>
                        <span>Geri</span>
                      </button>

                      <button
                        type="submit"
                        disabled={isSubmitting}
                        className={`flex-1 disabled:bg-stone-300 text-white font-black py-2.5 rounded-xl text-xs sm:text-sm transition-all cursor-pointer flex items-center justify-center gap-2 shadow-sm active:scale-98 ${
                          regVerifyMethod === 'whatsapp'
                            ? 'bg-emerald-600 hover:bg-emerald-700'
                            : 'bg-brand-600 hover:bg-brand-700'
                        }`}
                      >
                        <i
                          className={`${
                            isSubmitting
                              ? 'fa-solid fa-spinner fa-spin'
                              : regVerifyMethod === 'whatsapp'
                              ? 'fa-brands fa-whatsapp text-lg'
                              : 'fa-solid fa-envelope-circle-check text-base'
                          }`}
                        ></i>
                        <span>
                          {isSubmitting
                            ? 'Kaydediliyor...'
                            : regVerifyMethod === 'whatsapp'
                            ? 'Kayıt Ol ve WhatsApp ile Onay İste'
                            : 'Kayıt Ol ve E-Posta Kodu Gönder'}
                        </span>
                      </button>
                    </div>
                  </form>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* =================================================================== */}
      {/* 6698 SAYILI KVKK AYDINLATMA METNİ PENCERESİ                        */}
      {/* =================================================================== */}
      {isKvkkModalOpen && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-stone-950/70 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl space-y-4 border border-stone-200 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3 shrink-0">
              <h3 className="font-extrabold text-stone-900 text-sm sm:text-base flex items-center gap-2">
                <i className="fa-solid fa-scale-balanced text-brand-600"></i>
                <span>KVKK &amp; Müşteri Aydınlatma Metni</span>
              </h3>
              <button
                type="button"
                onClick={() => setIsKvkkModalOpen(false)}
                className="w-7 h-7 rounded-full text-stone-400 hover:text-stone-700 hover:bg-stone-100 flex items-center justify-center cursor-pointer"
              >
                <i className="fa-solid fa-xmark text-sm"></i>
              </button>
            </div>

            <div className="text-xs text-stone-600 space-y-3 overflow-y-auto pr-2 leading-relaxed font-sans">
              <p>
                <strong>Sandviç Diyarı</strong> olarak kişisel verilerinizin güvenliğine ve gizliliğine azami önem vermekteyiz.
                6698 sayılı Kişisel Verilerin Korunması Kanunu (&quot;KVKK&quot;) uyarınca:
              </p>
              <p>
                <strong>1. Veri Sorumlusu:</strong> Sandviç Diyarı Restoran İşletmesi.
              </p>
              <p>
                <strong>2. İşleme Amacı:</strong> Web sitemiz üzerinden verilen siparişlerin hazırlanması, paket teslimatının yapılması, sahte siparişlerin önlenmesi ve WhatsApp üzerinden restoran onay sürecinin yürütülmesi amacıyla ad, soyad, telefon, e-posta ve adres verileriniz işlenmektedir.
              </p>
              <p>
                <strong>3. Aktarım:</strong> Kişisel verileriniz hiçbir üçüncü şahıs veya reklam şirketi ile paylaşılmaz; yalnızca sipariş teslimatını sağlayan yetkili restoran personeli ve kurye tarafından kullanılır.
              </p>
            </div>

            <div className="pt-2 border-t border-stone-100 flex justify-end shrink-0">
              <button
                type="button"
                onClick={() => {
                  setKvkkConsent(true);
                  setIsKvkkModalOpen(false);
                }}
                className="bg-stone-900 hover:bg-black text-white text-xs font-bold px-5 py-2.5 rounded-xl cursor-pointer transition-colors"
              >
                Okudum, Onaylıyorum
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

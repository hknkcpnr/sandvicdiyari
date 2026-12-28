'use client';

import { useState, useEffect, useRef } from 'react';
import ThemeColorPicker from './ThemeColorPicker';
import QrManagementSection from './QrManagementSection';
import { playKitchenBellSound } from './KitchenPosBell';
import { DEFAULT_CUSTOMER_NOTIFICATION_SETTINGS } from '@/lib/notificationDefaults';
import { BANNER_THEMES } from '@/components/CustomerAnnouncementBanner';
import { getOrderPauseState } from '@/lib/orderPause';
import {
  printTestThermalReceipt,
  generateReceiptHtml,
  getSampleThermalOrder,
  RECEIPT_FONT_OPTIONS,
  DEFAULT_RECEIPT_FONT_FAMILY,
  DEFAULT_RECEIPT_FONT_SIZE
} from '@/lib/thermalReceipt';
import {
  DEFAULT_DELIVERY_SETTINGS,
  haversineKm,
  normalizeDeliverySettings
} from '@/lib/deliveryPricing';
import {
  DEFAULT_SEO_SETTINGS,
  normalizeSeoSettings
} from '@/lib/seoSettings';
import {
  TORBALI_NEIGHBORHOODS,
  normalizeTurkishText,
  resolveActiveNeighborhoods
} from '@/lib/openingHours';
import { invalidateBrowserCache } from '@/lib/browserDataCache';

export const DEFAULT_ADMIN_SETTINGS = {
  courierModuleEnabled: false,
  ordersPaused: false,
  ordersPausedUntil: null,
  ordersPausedReason: '',
  fontSize: 'medium', // 'small' | 'medium' | 'large'
  density: 'comfortable', // 'comfortable' | 'compact'
  soundEnabled: true,
  soundType: 'chime', // 'chime' | 'bell' | 'beep' | 'custom_*'
  soundVolume: 80, // 0 - 100
  customSounds: [],
  autoRefreshInterval: 60, // seconds: 8, 15, 30, 60, 0
  storeName: 'Sandviç Diyarı',
  storeAddress: 'Torbalı Mah. Hüseyin Kurtuldu Sok. No:32 Torbalı/İZMİR',
  storePhone: '0232 856 81 21 / 0552 104 55 35',
  whatsappApprovalPhone: '0552 104 55 35',
  legalBusinessTitle: 'Sandviç Diyarı',
  legalTaxOffice: 'Torbalı Vergi Dairesi',
  legalTaxNumber: '',
  legalMersisNumber: '',
  legalEmail: 'aykuttkanal@gmail.com',
  receiptFooter: 'Bizi Tercih Ettiğiniz İçin Teşekkür Ederiz! Afiyet Olsun - sandwichdiyari.com',
  showPricesOnReceipt: true,
  showPhoneOnReceipt: true,
  autoPrintOnApproval: true,
  receiptPaperWidth: '80mm',
  receiptCopies: 1,
  receiptShowNotes: true,
  receiptFontFamily: DEFAULT_RECEIPT_FONT_FAMILY,
  receiptFontSize: DEFAULT_RECEIPT_FONT_SIZE,
  ...DEFAULT_DELIVERY_SETTINGS,
  ...DEFAULT_SEO_SETTINGS,
};

const SETTINGS_PAGES = {
  appearance: {
    id: 'appearance',
    title: 'Arayüz, Yazı Boyutu & Kurye Görünürlüğü',
    badge: 'Arayüz & Kurye Modülü',
    badgeColor: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    icon: 'fa-solid fa-sliders',
    desc: 'Panel metinleri, kuryeyi sistemden tamamen görünmez yapma ayarı, sipariş kartları ve arayüz düzenini yönetin.',
  },
  sound: {
    id: 'sound',
    title: 'Müşteri Bildirimleri & POS Ses Ayarları',
    badge: 'Bildirim Merkezi & Ses',
    badgeColor: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    icon: 'fa-solid fa-bell',
    desc: 'Müşteri sayfasındaki bildirim zilini, üst duyuru bandını, canlı kampanya bildirimlerini ve mutfak zil sesini yönetin.',
  },
  receipt: {
    id: 'receipt',
    title: 'Fiş & Adisyon Baskı Şablonu',
    badge: 'Termal Yazıcı',
    badgeColor: 'bg-sky-50 text-sky-800 border-sky-200',
    icon: 'fa-solid fa-receipt',
    desc: 'Yazıcıdan çıkacak müşteri adisyon ve paket servis fişindeki işletme adı, telefon ve alt notları düzenleyin.',
  },
  delivery: {
    id: 'delivery',
    title: 'Bölgesel Minimum Sepet & Dükkan Konumu',
    badge: 'Ek Teslimat Ücreti Yok',
    badgeColor: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    icon: 'fa-solid fa-route',
    desc: 'Tüm bölgelerde paket servis ücretsizdir; dükkan konumunu ve 57 bölge için minimum sepet tutarlarını yönetin.',
  },
  system: {
    id: 'system',
    title: 'Sistem, Depolama & Veri Yedekleme',
    badge: 'Excel & Depolama Yedeği',
    badgeColor: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    icon: 'fa-solid fa-hard-drive',
    desc: 'Sistemin diskte kapladığı alan, çok sayfalı Excel (.xlsx) yedeği ve tam sistem arşivlemesi.',
  },
  qr: {
    id: 'qr',
    title: 'QR Kod & Masa Kartı Yönetimi',
    badge: 'Dijital Menü & Kayıt QR',
    badgeColor: 'bg-amber-50 text-amber-800 border-amber-200',
    icon: 'fa-solid fa-qrcode',
    desc: 'Menüye, Kayıt Ol ekranına ve kampanyalara doğrudan giden yüksek çözünürlüklü QR kodları ve baskı kartlarını indirin.',
  },
  seo: {
    id: 'seo',
    title: 'SEO, Meta Etiketleri & Google Görünürlüğü',
    badge: 'Google & Schema.org',
    badgeColor: 'bg-teal-50 text-teal-800 border-teal-200',
    icon: 'fa-solid fa-magnifying-glass-chart',
    desc: 'Google arama başlığı, meta açıklama, anahtar kelimeler, Open Graph paylaşım kartı, robots.txt, sitemap.xml ve restoran Schema.org ayarlarını yönetin.',
  },
};

export default function SettingsTab({
  currentSettings,
  onSaveSettings,
  onExportBackup,
  currentAdmin,
  initialSubTab = 'appearance',
  onSubTabChange,
  showToast,
}) {
  const [settings, setSettings] = useState({ ...DEFAULT_ADMIN_SETTINGS, ...(currentSettings || {}) });
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [geocodingStore, setGeocodingStore] = useState(false);
  const [geocodeStatus, setGeocodeStatus] = useState({ type: '', text: '' });
  const [activeSubTab, setActiveSubTab] = useState(
    SETTINGS_PAGES[initialSubTab] ? initialSubTab : 'appearance'
  ); // 'appearance' | 'delivery' | 'sound' | 'receipt' | 'qr' | 'system'
  const [soundViewMode, setSoundViewMode] = useState('pos_sound'); // 'pos_sound' | 'customer_notif'
  const [showUrlSoundInput, setShowUrlSoundInput] = useState(false);

  // Müşteri Sayfası Bildirim Merkezi Ayarları (Supabase Senkron)
  const [custNotifSettings, setCustNotifSettings] = useState(DEFAULT_CUSTOMER_NOTIFICATION_SETTINGS);
  const [isSavingCustNotif, setIsSavingCustNotif] = useState(false);
  const [isSavingWhatsappPhone, setIsSavingWhatsappPhone] = useState(false);
  const [isSavingLegalInfo, setIsSavingLegalInfo] = useState(false);

  // Yeni Canlı Duyuru / Kampanya Bildirimi Formu
  const [bcastTitle, setBcastTitle] = useState('');
  const [bcastMessage, setBcastMessage] = useState('');
  const [bcastType, setBcastType] = useState('campaign');
  const [bcastTargetPage, setBcastTargetPage] = useState('kampanyalar');
  const [bcastAlsoMembers, setBcastAlsoMembers] = useState(true);
  const [isPublishingBcast, setIsPublishingBcast] = useState(false);

  // Özel Bildirim Sesi Ekleme State'leri
  const [newSoundLabel, setNewSoundLabel] = useState('');
  const [newSoundUrl, setNewSoundUrl] = useState('');
  const [newSoundFileName, setNewSoundFileName] = useState('');
  const [soundUploadError, setSoundUploadError] = useState('');
  const audioFileInputRef = useRef(null);

  // Cümle Tamamlayıcı Ses Kaydı (Suffix Ses) State'leri
  const [suffixAudioUrl, setSuffixAudioUrl] = useState(null);
  const [suffixAudioName, setSuffixAudioName] = useState('');
  const [suffixUploadError, setSuffixUploadError] = useState('');
  const [isPlayingSuffixPreview, setIsPlayingSuffixPreview] = useState(false);
  const suffixFileInputRef = useRef(null);

  // Sunucu Disk & Depolama Bilgisi State'leri
  const [storageInfo, setStorageInfo] = useState(null);
  const [loadingStorage, setLoadingStorage] = useState(false);
  const [showReceiptPreview, setShowReceiptPreview] = useState(false);
  const [regionSearch, setRegionSearch] = useState('');
  const [regionFilter, setRegionFilter] = useState('all'); // 'all' | 'free' | 'paid'
  const [newRegionName, setNewRegionName] = useState('');
  const [newRegionMin, setNewRegionMin] = useState('0');
  const [newRegionEstimate, setNewRegionEstimate] = useState('30-40 dk');
  const [regionFormError, setRegionFormError] = useState('');

  const fetchStorageInfo = async () => {
    setLoadingStorage(true);
    try {
      const res = await fetch('/api/admin/storage', { cache: 'no-store' });
      const data = await res.json();
      if (data.success && data.data) {
        setStorageInfo(data.data);
      }
    } catch (e) {
      console.warn('Storage fetch error:', e);
    } finally {
      setLoadingStorage(false);
    }
  };

  useEffect(() => {
    if (activeSubTab === 'system') {
      fetchStorageInfo();
    }
  }, [activeSubTab]);

  // Ses Düzeyi Canlı Güncelleme & Anında Kaydetme Fonksiyonu
  const handleUpdateVolume = (newVol, andPlayTest = false) => {
    const cleanVol = Math.max(10, Math.min(100, Math.round(newVol)));
    handleChange('soundVolume', cleanVol);
    try {
      localStorage.setItem('sd_bell_volume', String(cleanVol / 100));
      window.dispatchEvent(new Event('storage'));
      window.dispatchEvent(new CustomEvent('sd_sound_settings_changed', { detail: { volume: cleanVol / 100 } }));
    } catch {}

    const customList = Array.isArray(settings.customSounds) ? settings.customSounds : [];
    const activeSoundType =
      customList.length > 0 && (!settings.soundType || settings.soundType === 'chime')
        ? customList[customList.length - 1].id
        : settings.soundType || 'chime';

    syncSoundSettingsEverywhere(
      customList,
      activeSoundType,
      cleanVol,
      Number(settings.autoRefreshInterval ?? 60),
      false
    );

    if (andPlayTest) {
      handlePlaySoundTest(activeSoundType, customList);
    }
  };

  useEffect(() => {
    try {
      const savedInt = localStorage.getItem('sd_bell_interval');
      const parsedLocalInt = savedInt !== null && savedInt !== '' ? parseInt(savedInt, 10) : null;

      const savedCustom = localStorage.getItem('sd_custom_bell_sounds');
      const parsedCustom = savedCustom ? JSON.parse(savedCustom) : null;

      const savedSuffix = localStorage.getItem('sd_suffix_audio');
      if (savedSuffix) setSuffixAudioUrl(savedSuffix);
      const savedSuffixName = localStorage.getItem('sd_suffix_audio_name');
      if (savedSuffixName) setSuffixAudioName(savedSuffixName);

      let savedCourier = null;
      try {
        const rawAdmin = localStorage.getItem('sandwich_admin_settings');
        if (rawAdmin) {
          const parsedAdmin = JSON.parse(rawAdmin);
          if (typeof parsedAdmin?.courierModuleEnabled === 'boolean') {
            savedCourier = parsedAdmin.courierModuleEnabled;
          }
        }
        const sdCourier = localStorage.getItem('sd_courier_module_enabled');
        if (sdCourier !== null) {
          savedCourier = sdCourier === 'true';
        }
      } catch {}

      setSettings((prev) => ({
        ...prev,
        ...(savedCourier !== null ? { courierModuleEnabled: savedCourier } : {}),
        ...(Array.isArray(parsedCustom) && parsedCustom.length > 0 && (!Array.isArray(prev.customSounds) || prev.customSounds.length === 0)
          ? { customSounds: parsedCustom }
          : {}),
        ...(parsedLocalInt !== null && !Number.isNaN(parsedLocalInt) && parsedLocalInt >= 0
          ? { autoRefreshInterval: parsedLocalInt }
          : {})
      }));
    } catch {}

    // Load admin settings from server (courierModuleEnabled, delivery pricing, store coords, etc.)
    fetch('/api/admin/settings', { cache: 'no-store' })
      .then((r) => r.json())
      .then((j) => {
        if (j?.success && j?.data) {
          const courierVal = j.data.courierModuleEnabled === true;
          const normalizedDelivery = normalizeDeliverySettings(j.data);
          const serverPatch = {
            courierModuleEnabled: courierVal,
            ...normalizedDelivery,
            ...(j.data.storeName ? { storeName: j.data.storeName } : {}),
            ...(j.data.storeAddress ? { storeAddress: j.data.storeAddress } : {}),
            ...(j.data.storePhone ? { storePhone: j.data.storePhone } : {}),
            ...(j.data.whatsappApprovalPhone ? { whatsappApprovalPhone: j.data.whatsappApprovalPhone } : {}),
            ...(j.data.legalBusinessTitle ? { legalBusinessTitle: j.data.legalBusinessTitle } : {}),
            ...(typeof j.data.legalTaxOffice === 'string' ? { legalTaxOffice: j.data.legalTaxOffice } : {}),
            ...(typeof j.data.legalTaxNumber === 'string' ? { legalTaxNumber: j.data.legalTaxNumber } : {}),
            ...(typeof j.data.legalMersisNumber === 'string' ? { legalMersisNumber: j.data.legalMersisNumber } : {}),
            ...(j.data.legalEmail ? { legalEmail: j.data.legalEmail } : {}),
            ...(j.data.receiptFooter ? { receiptFooter: j.data.receiptFooter } : {})
          };
          setSettings((prev) => ({ ...prev, ...serverPatch }));
          try {
            const raw = localStorage.getItem('sandwich_admin_settings');
            const parsed = raw ? JSON.parse(raw) : {};
            localStorage.setItem('sandwich_admin_settings', JSON.stringify({ ...parsed, ...serverPatch }));
            localStorage.setItem('sd_courier_module_enabled', String(courierVal));
          } catch {}
        }
      })
      .catch(() => {});

    fetch('/api/notifications?includePosSounds=1', { cache: 'no-store' })
      .then((r) => r.json())
      .then((j) => {
        if (j?.success && j?.data?.settings) {
          setCustNotifSettings(j.data.settings);
          const remoteInt = j.data.settings.posSoundInterval;
          const localIntRaw = typeof window !== 'undefined' ? localStorage.getItem('sd_bell_interval') : null;
          const localInt = localIntRaw !== null && localIntRaw !== '' ? parseInt(localIntRaw, 10) : null;
          const effectiveInt =
            typeof remoteInt === 'number' && remoteInt >= 0
              ? remoteInt
              : localInt !== null && !Number.isNaN(localInt)
              ? localInt
              : 60;

          setSettings((prev) => ({
            ...prev,
            ...(Array.isArray(j.data.settings.customSounds) && j.data.settings.customSounds.length > 0
              ? { customSounds: j.data.settings.customSounds }
              : {}),
            ...(j.data.settings.posSoundType ? { soundType: j.data.settings.posSoundType } : {}),
            ...(typeof j.data.settings.posSoundVolume === 'number'
              ? { soundVolume: j.data.settings.posSoundVolume }
              : {}),
            autoRefreshInterval: effectiveInt
          }));
          if (typeof j.data.settings.suffixAudioUrl !== 'undefined') {
            setSuffixAudioUrl(j.data.settings.suffixAudioUrl || null);
            if (j.data.settings.suffixAudioUrl) {
              try { localStorage.setItem('sd_suffix_audio', j.data.settings.suffixAudioUrl); } catch {}
            } else {
              try { localStorage.removeItem('sd_suffix_audio'); } catch {}
            }
          }
          if (j.data.settings.suffixAudioName) {
            setSuffixAudioName(j.data.settings.suffixAudioName);
            try { localStorage.setItem('sd_suffix_audio_name', j.data.settings.suffixAudioName); } catch {}
          }
          try {
            if (Array.isArray(j.data.settings.customSounds) && j.data.settings.customSounds.length > 0) {
              localStorage.setItem('sd_custom_bell_sounds', JSON.stringify(j.data.settings.customSounds));
            }
            localStorage.setItem('sd_bell_interval', String(effectiveInt));
          } catch {}
        }
      })
      .catch(() => {});
  }, []);

  const handleCustNotifChange = (key, value) => {
    setCustNotifSettings((prev) => ({ ...prev, [key]: value }));
    setSavedSuccess(false);
  };

  const handlePublishBroadcast = async (e) => {
    e.preventDefault();
    if (!bcastTitle.trim() || !bcastMessage.trim()) {
      alert('Lütfen bildirim başlığı ve mesajını giriniz.');
      return;
    }

    setIsPublishingBcast(true);
    try {
      const res = await fetch('/api/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'add_broadcast',
          title: bcastTitle.trim(),
          message: bcastMessage.trim(),
          type: bcastType,
          targetPage: bcastTargetPage,
          alsoSendToMembers: bcastAlsoMembers
        })
      });
      const json = await res.json();
      if (json?.success && json?.data?.settings) {
        setCustNotifSettings(json.data.settings);
        setBcastTitle('');
        setBcastMessage('');
        try {
          localStorage.setItem('sandwich_notifications_updated', String(Date.now()));
        } catch (err) {}
        if (showToast) {
          showToast('Canlı bildirim müşteri sayfasında yayınlandı! 🔔', 'success');
        }
      } else {
        alert(json?.error || 'Bildirim yayınlanamadı.');
      }
    } catch (err) {
      alert('Sunucu bağlantı hatası oluştu.');
    } finally {
      setIsPublishingBcast(false);
    }
  };

  const handleDeleteBroadcast = async (id) => {
    try {
      const res = await fetch('/api/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete_broadcast', id })
      });
      const json = await res.json();
      if (json?.success && json?.data?.settings) {
        setCustNotifSettings(json.data.settings);
        try {
          localStorage.setItem('sandwich_notifications_updated', String(Date.now()));
        } catch (err) {}
      }
    } catch (err) {}
  };

  useEffect(() => {
    if (initialSubTab && SETTINGS_PAGES[initialSubTab]) {
      setActiveSubTab(initialSubTab);
    }
  }, [initialSubTab]);

  const handleSubTabSwitch = (tabId) => {
    setActiveSubTab(tabId);
    if (onSubTabChange) onSubTabChange(tabId);
  };

  useEffect(() => {
    if (currentSettings) {
      const savedInt = typeof window !== 'undefined' ? localStorage.getItem('sd_bell_interval') : null;
      const parsedLocalInt = savedInt !== null && savedInt !== '' ? parseInt(savedInt, 10) : null;
      setSettings((prev) => ({
        ...DEFAULT_ADMIN_SETTINGS,
        ...prev,
        ...currentSettings,
        autoRefreshInterval:
          parsedLocalInt !== null && !Number.isNaN(parsedLocalInt)
            ? parsedLocalInt
            : typeof prev.autoRefreshInterval === 'number'
            ? prev.autoRefreshInterval
            : typeof currentSettings.autoRefreshInterval === 'number'
            ? currentSettings.autoRefreshInterval
            : 60,
        customSounds:
          Array.isArray(currentSettings.customSounds) && currentSettings.customSounds.length > 0
            ? currentSettings.customSounds
            : prev.customSounds || [],
        soundType: currentSettings.soundType || prev.soundType || 'chime'
      }));
    }
  }, [currentSettings]);

  const syncSoundSettingsEverywhere = async (
    nextCustomSounds,
    nextSoundType,
    nextVolume = settings.soundVolume || 80,
    nextInterval = typeof settings.autoRefreshInterval === 'number' ? settings.autoRefreshInterval : 60,
    includeHeavyAudioInPost = false
  ) => {
    const cleanInterval = Number.isFinite(Number(nextInterval)) ? Number(nextInterval) : 60;
    const cleanVolume = Number.isFinite(Number(nextVolume)) ? Number(nextVolume) : 80;
    const nextSettingsObj = {
      ...settings,
      customSounds: nextCustomSounds,
      soundType: nextSoundType,
      soundVolume: cleanVolume,
      autoRefreshInterval: cleanInterval
    };
    setSettings(nextSettingsObj);
    setCustNotifSettings((prev) => ({
      ...prev,
      customSounds: nextCustomSounds,
      posSoundType: nextSoundType,
      posSoundVolume: cleanVolume,
      posSoundInterval: cleanInterval
    }));

    if (typeof window !== 'undefined') {
      window.__sdCustomBellSounds = nextCustomSounds;
      // 1. Always write lightweight keys first so QuotaExceededError never blocks sd_bell_sound or sd_bell_interval!
      try {
        localStorage.setItem('sd_bell_sound', nextSoundType);
        localStorage.setItem('sd_bell_volume', String(cleanVolume / 100));
        localStorage.setItem('sd_bell_interval', String(cleanInterval));
        const { customSounds: _omitHeavyAudio, ...liteAdminSettings } = nextSettingsObj;
        localStorage.setItem('sandwich_admin_settings', JSON.stringify(liteAdminSettings));
      } catch {}

      // 2. Write customSounds array; if 5MB localStorage quota is exceeded, store only the active/newest sound in localStorage
      if (includeHeavyAudioInPost) {
        try {
          localStorage.setItem('sd_custom_bell_sounds', JSON.stringify(nextCustomSounds));
        } catch {
          try {
            const activeOnly = nextCustomSounds.filter((s) => s.id === nextSoundType);
            const fallbackSlice = activeOnly.length > 0 ? activeOnly : nextCustomSounds.slice(-1);
            localStorage.removeItem('sd_custom_bell_sounds');
            localStorage.setItem('sd_custom_bell_sounds', JSON.stringify(fallbackSlice));
          } catch {}
        }
      }
    }

    if (onSaveSettings) {
      const { customSounds: _omit, ...liteForParent } = nextSettingsObj;
      onSaveSettings(liteForParent);
    }

    try {
      // Only send heavy base64 customSounds when adding/deleting a sound file so Vercel 4.5MB body limit never blocks interval/volume updates!
      const { customSounds: _omitFromCust, ...liteCustNotif } = custNotifSettings;
      const postSettingsPayload = {
        ...liteCustNotif,
        posSoundType: nextSoundType,
        posSoundVolume: cleanVolume,
        posSoundInterval: cleanInterval,
        ...(includeHeavyAudioInPost ? { customSounds: nextCustomSounds.slice(-2) } : {})
      };

      const res = await fetch('/api/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save_settings',
          settings: postSettingsPayload
        })
      });
      const json = await res.json();
      if (json?.success && json?.data?.settings) {
        setCustNotifSettings((prev) => ({
          ...prev,
          ...json.data.settings,
          posSoundInterval: cleanInterval
        }));
        try {
          localStorage.setItem('sd_pos_bell_updated', String(Date.now()));
        } catch {}
      }
    } catch (err) {
      console.error('Ses ayarları sunucuya kaydedilemedi:', err);
    }
  };

  // Müşteri Sayfası Bildirim Ayarlarını Bağımsız Kaydet (Panel POS seslerinden tamamen ayrı)
  const handleSaveCustomerNotifOnly = async () => {
    setIsSavingCustNotif(true);
    try {
      const res = await fetch('/api/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save_settings',
          settings: {
            ...custNotifSettings,
            customSounds: Array.isArray(settings.customSounds) ? settings.customSounds : custNotifSettings.customSounds || [],
            posSoundType: settings.soundType || custNotifSettings.posSoundType || 'chime',
            posSoundVolume: settings.soundVolume || custNotifSettings.posSoundVolume || 80
          }
        })
      });
      const json = await res.json();
      if (json?.success && json?.data?.settings) {
        setCustNotifSettings(json.data.settings);
        try {
          localStorage.setItem('sandwich_notifications_updated', String(Date.now()));
        } catch {}
        if (showToast) {
          showToast('Müşteri sayfası bildirim ayarları güncellendi!', 'success');
        }
      }
      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 3000);
    } catch (err) {
      console.error('Müşteri bildirim ayarları kaydedilemedi:', err);
    } finally {
      setIsSavingCustNotif(false);
    }
  };

  // Ayar Değişikliği
  const handleChange = (key, value) => {
    setSettings((prev) => ({ ...prev, [key]: value }));
    setSavedSuccess(false);
  };

  // Dükkan adresinden harita koordinatı bul
  const handleGeocodeStore = async () => {
    const addr = String(settings.storeAddress || '').trim();
    if (addr.length < 5) {
      setGeocodeStatus({ type: 'error', text: 'Lütfen önce geçerli bir şube adresi giriniz.' });
      return;
    }
    setGeocodingStore(true);
    setGeocodeStatus({ type: '', text: '' });
    try {
      const res = await fetch('/api/delivery/quote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'geocode-store', address: addr })
      });
      const json = await res.json();
      if (!json?.success || !json?.data) {
        setGeocodeStatus({ type: 'error', text: json?.error || 'Adres koordinatı bulunamadı.' });
        return;
      }
      const nextLat = Number(Number(json.data.lat).toFixed(6));
      const nextLng = Number(Number(json.data.lng).toFixed(6));
      setSettings((prev) => ({ ...prev, storeLat: nextLat, storeLng: nextLng }));
      setSavedSuccess(false);
      setGeocodeStatus({
        type: 'success',
        text: `Konum bulundu: ${nextLat}, ${nextLng} (${json.data.label || addr}). Kaydet butonuna basarak uygulayın.`
      });
    } catch {
      setGeocodeStatus({ type: 'error', text: 'Harita servisine bağlanılamadı. Koordinatları elle girebilirsiniz.' });
    } finally {
      setGeocodingStore(false);
    }
  };

  // Ayarları Kaydet
  const handleSave = async () => {
    const customList = Array.isArray(settings.customSounds) ? settings.customSounds : [];
    const activeSoundType =
      customList.length > 0 && (!settings.soundType || settings.soundType === 'chime')
        ? customList[customList.length - 1].id
        : settings.soundType || 'chime';

    const activeInterval =
      typeof settings.autoRefreshInterval === 'number' ? settings.autoRefreshInterval : 60;

    await syncSoundSettingsEverywhere(
      customList,
      activeSoundType,
      settings.soundVolume || 80,
      activeInterval
    );

    // Sistem, fiş, SEO ve teslimat ayarlarını sunucuya kaydet
    try {
      const normalizedDelivery = normalizeDeliverySettings(settings);
      const normalizedSeo = normalizeSeoSettings(settings);
      const res = await fetch('/api/admin/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          courierModuleEnabled: settings.courierModuleEnabled === true,
          fontSize: settings.fontSize,
          density: settings.density,
          storeName: settings.storeName,
          storeAddress: settings.storeAddress,
          storePhone: settings.storePhone,
          receiptFooter: settings.receiptFooter,
          showPricesOnReceipt: settings.showPricesOnReceipt !== false,
          showPhoneOnReceipt: settings.showPhoneOnReceipt !== false,
          autoPrintOnApproval: settings.autoPrintOnApproval !== false,
          receiptPaperWidth: settings.receiptPaperWidth || '80mm',
          receiptCopies: Number(settings.receiptCopies) || 1,
          receiptShowNotes: settings.receiptShowNotes !== false,
          receiptFontFamily: settings.receiptFontFamily || DEFAULT_RECEIPT_FONT_FAMILY,
          receiptFontSize: Number(settings.receiptFontSize) || DEFAULT_RECEIPT_FONT_SIZE,
          ...normalizedDelivery,
          ...normalizedSeo
        })
      });
      const json = await res.json();
      if (json?.success && json?.data) {
        setSettings((prev) => ({
          ...prev,
          ...normalizeDeliverySettings(json.data),
          ...normalizeSeoSettings(json.data)
        }));
        try {
          invalidateBrowserCache('public_delivery_settings');
          localStorage.setItem('sd_delivery_regions_updated', String(Date.now()));
          window.dispatchEvent(new Event('sd_delivery_regions_updated'));
        } catch {}
        if (showToast) {
          showToast('Tüm sistem ve teslimat ayarları kaydedildi!', 'success');
        }
      } else if (json && !json.success && showToast) {
        showToast(json.error || 'Ayarlar sunucuya kaydedilemedi.', 'error');
      }
    } catch (err) {
      console.warn('Admin settings save warning:', err);
    }

    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 3000);
  };

  // Ses Testi (Web Audio API & Özel Ses Dosyaları)
  const handlePlaySoundTest = (overrideSoundId = null, overrideList = null) => {
    const list = overrideList || settings.customSounds || [];
    const activeType =
      overrideSoundId ||
      (list.length > 0 && (!settings.soundType || settings.soundType === 'chime')
        ? list[list.length - 1].id
        : settings.soundType || 'chime');
    const vol = (settings.soundVolume || 80) / 100;
    playKitchenBellSound(activeType, vol, list);
  };

  // Cihazdan Ses Dosyası Seçme (.mp3, .wav, .ogg, .m4a) -> Seçildiği anda otomatik listeye ekler ve aktif ses yapar!
  const handleAudioFileSelect = (e) => {
    setSoundUploadError('');
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('audio/') && !/\.(mp3|wav|ogg|m4a|aac)$/i.test(file.name)) {
      setSoundUploadError('Lütfen geçerli bir ses dosyası (.mp3, .wav, .ogg, .m4a) seçin.');
      return;
    }

    if (file.size > 3.5 * 1024 * 1024) {
      setSoundUploadError('Ses dosyası boyutu en fazla 3.5 MB olabilir.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      if (dataUrl.startsWith('data:')) {
        const autoLabel =
          newSoundLabel.trim() || file.name.replace(/\.[^/.]+$/, '').slice(0, 40) || 'Özel Bildirim Sesi';
        const newSound = {
          id: `custom_${Date.now()}`,
          label: autoLabel,
          desc: `Dosya: ${file.name}`,
          audioUrl: dataUrl,
          createdAt: new Date().toISOString()
        };

        // Yeni ses eklendiğinde önceki sesin çalmaya devam etmemesi için yeni sesi aktif yap
        const currentList = Array.isArray(settings.customSounds) ? settings.customSounds : [];
        const nextList = [...currentList, newSound];

        setNewSoundLabel('');
        setNewSoundUrl('');
        setNewSoundFileName('');
        if (audioFileInputRef.current) audioFileInputRef.current.value = '';

        syncSoundSettingsEverywhere(
          nextList,
          newSound.id,
          settings.soundVolume || 80,
          typeof settings.autoRefreshInterval === 'number' ? settings.autoRefreshInterval : 60,
          true
        );
        handlePlaySoundTest(newSound.id, nextList);
        if (showToast) {
          showToast(`"${autoLabel}" bildirim sesi olarak eklendi ve aktif edildi! 🔊`, 'success');
        }
      }
    };
    reader.onerror = () => {
      setSoundUploadError('Ses dosyası okunamadı.');
    };
    reader.readAsDataURL(file);
  };

  // Yeni Özel Bildirim Sesi Ekle
  const handleAddCustomSound = () => {
    setSoundUploadError('');
    const label = newSoundLabel.trim() || newSoundFileName.replace(/\.[^/.]+$/, '') || 'Özel Bildirim Sesi';
    const url = newSoundUrl.trim();

    if (!url) {
      setSoundUploadError('Lütfen cihazınızdan bir ses dosyası seçin veya geçerli bir ses URL adresi girin.');
      return;
    }

    const newSound = {
      id: `custom_${Date.now()}`,
      label,
      desc: newSoundFileName ? `Dosya: ${newSoundFileName}` : 'Özel Ses Bağlantısı',
      audioUrl: url,
      createdAt: new Date().toISOString()
    };

    const currentList = Array.isArray(settings.customSounds) ? settings.customSounds : [];
    const nextList = [...currentList, newSound];

    setNewSoundLabel('');
    setNewSoundUrl('');
    setNewSoundFileName('');
    if (audioFileInputRef.current) audioFileInputRef.current.value = '';

    syncSoundSettingsEverywhere(
      nextList,
      newSound.id,
      settings.soundVolume || 80,
      typeof settings.autoRefreshInterval === 'number' ? settings.autoRefreshInterval : 60,
      true
    );
    handlePlaySoundTest(newSound.id, nextList);
  };

  // Özel Bildirim Sesini Sil
  const handleDeleteCustomSound = (soundId, e) => {
    if (e) e.stopPropagation();
    const currentList = Array.isArray(settings.customSounds) ? settings.customSounds : [];
    const nextList = currentList.filter((s) => s.id !== soundId);
    const nextSoundType =
      settings.soundType === soundId
        ? nextList.length > 0
          ? nextList[nextList.length - 1].id
          : 'chime'
        : settings.soundType;

    syncSoundSettingsEverywhere(
      nextList,
      nextSoundType,
      settings.soundVolume || 80,
      typeof settings.autoRefreshInterval === 'number' ? settings.autoRefreshInterval : 60,
      true
    );
  };

  // Cümle Tamamlayıcı Ses Kaydı Seçimi (.mp3 / .wav)
  const handleSuffixFileSelect = (e) => {
    setSuffixUploadError('');
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('audio/') && !/\.(mp3|wav|ogg|m4a|aac)$/i.test(file.name)) {
      setSuffixUploadError('Lütfen geçerli bir ses dosyası (.mp3, .wav, .ogg, .m4a) seçin.');
      return;
    }

    if (file.size > 3.5 * 1024 * 1024) {
      setSuffixUploadError('Ses dosyası boyutu en fazla 3.5 MB olabilir.');
      return;
    }

    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result || '');
      if (dataUrl.startsWith('data:')) {
        const cleanName = file.name.slice(0, 60);
        setSuffixAudioUrl(dataUrl);
        setSuffixAudioName(cleanName);
        if (suffixFileInputRef.current) suffixFileInputRef.current.value = '';

        try {
          localStorage.setItem('sd_suffix_audio', dataUrl);
          localStorage.setItem('sd_suffix_audio_name', cleanName);
          localStorage.setItem('sd_pos_bell_updated', String(Date.now()));
        } catch {}

        try {
          await fetch('/api/notifications', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: 'save_settings',
              settings: {
                suffixAudioUrl: dataUrl,
                suffixAudioName: cleanName
              }
            })
          });
          if (showToast) {
            showToast('Cümle tamamlayıcı ses kaydı başarıyla kaydedildi! 🎙️', 'success');
          }
        } catch (err) {
          console.error('Tamamlayıcı ses kaydedilemedi:', err);
        }
      }
    };
    reader.onerror = () => {
      setSuffixUploadError('Ses dosyası okunamadı.');
    };
    reader.readAsDataURL(file);
  };

  // Cümle Tamamlayıcı Sesi Kaldır
  const handleRemoveSuffixAudio = async () => {
    setSuffixAudioUrl(null);
    setSuffixAudioName('');
    if (suffixFileInputRef.current) suffixFileInputRef.current.value = '';

    try {
      localStorage.removeItem('sd_suffix_audio');
      localStorage.removeItem('sd_suffix_audio_name');
      localStorage.setItem('sd_pos_bell_updated', String(Date.now()));
    } catch {}

    try {
      await fetch('/api/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save_settings',
          settings: {
            suffixAudioUrl: null,
            suffixAudioName: null
          }
        })
      });
      if (showToast) {
        showToast('Cümle tamamlayıcı ses kaydı kaldırıldı.', 'info');
      }
    } catch {}
  };

  // Cümle Tamamlayıcı Ses Testi (Önizleme Dinletisi)
  const handlePlaySuffixTest = () => {
    if (!suffixAudioUrl) return;
    try {
      setIsPlayingSuffixPreview(true);
      const audio = new Audio(suffixAudioUrl);
      audio.volume = (settings.soundVolume || 80) / 100;
      audio.onended = () => setIsPlayingSuffixPreview(false);
      audio.onerror = () => setIsPlayingSuffixPreview(false);
      audio.play().catch(() => setIsPlayingSuffixPreview(false));
    } catch {
      setIsPlayingSuffixPreview(false);
    }
  };

  // Kurye İşlemleri & Kurye Portalı Aç / Kapat
  const handleCourierModuleToggle = async (enabled) => {
    const nextSettings = { ...settings, courierModuleEnabled: enabled };
    setSettings(nextSettings);

    try {
      localStorage.setItem('sandwich_admin_settings', JSON.stringify(nextSettings));
      localStorage.setItem('sd_courier_module_enabled', String(enabled));
      window.dispatchEvent(new Event('storage'));
      window.dispatchEvent(new CustomEvent('sd_courier_module_updated', { detail: { enabled } }));
    } catch {}

    if (onSaveSettings) {
      onSaveSettings(nextSettings);
    }

    try {
      await fetch('/api/admin/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ courierModuleEnabled: enabled })
      });
      if (showToast) {
        showToast(
          enabled
            ? 'Kurye işlemleri ve kurye modülü açıldı! (Tüm sistemde aktif)'
            : 'Kurye işlemleri kapatıldı. Kurye özellikleri hiçbir yerde gözükmeyecek.',
          enabled ? 'success' : 'info'
        );
      }
    } catch (e) {
      console.warn('Courier settings API save error:', e);
    }
  };

  // Sipariş Alımını Geçici Durdurma / Açma (Yoğunluk Kontrolü)
  const handleOrderPauseToggle = async (minutes) => {
    const isPausing = minutes !== null;
    const nextSettings = {
      ...settings,
      ordersPaused: isPausing,
      ordersPausedUntil: isPausing && minutes > 0 ? new Date(Date.now() + minutes * 60000).toISOString() : null,
      ordersPausedReason: isPausing ? 'Yoğunluk nedeniyle kısa bir süre sipariş alamıyoruz.' : ''
    };
    setSettings(nextSettings);

    try {
      localStorage.setItem('sandwich_admin_settings', JSON.stringify(nextSettings));
      window.dispatchEvent(new Event('storage'));
      window.dispatchEvent(new CustomEvent('sd_order_pause_updated', { detail: { paused: isPausing } }));
    } catch {}

    if (onSaveSettings) onSaveSettings(nextSettings);

    try {
      await fetch('/api/admin/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ordersPaused: isPausing,
          ordersPausedUntil: nextSettings.ordersPausedUntil,
          ordersPausedReason: nextSettings.ordersPausedReason
        })
      });
      if (showToast) {
        showToast(
          isPausing
            ? minutes > 0
              ? `Sipariş alımı ${minutes} dakika durduruldu.`
              : 'Sipariş alımı siz açana kadar durduruldu.'
            : 'Sipariş alımı tekrar açıldı (Normal operasyon).',
          isPausing ? 'info' : 'success'
        );
      }
    } catch (e) {
      console.warn('Order pause save error:', e);
    }
  };

  // Yedek İndirme (Excel .xlsx & JSON)
  const [downloadingFormat, setDownloadingFormat] = useState(null); // 'excel' | 'json' | null

  const handleDownloadBackup = async (format = 'excel') => {
    setDownloadingFormat(format);
    try {
      const res = await fetch(`/api/admin/backup?format=${format}`, { cache: 'no-store' });
      if (!res.ok) {
        throw new Error(`Sunucu yedekleme dosyasını oluşturamadı (HTTP ${res.status})`);
      }

      const blob = await res.blob();
      const ext = format === 'excel' ? 'xlsx' : 'json';
      const fileName = `Sandvic_Diyari_Sistem_Yedek_${new Date().toISOString().slice(0, 10)}.${ext}`;

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      if (showToast) {
        showToast(
          format === 'excel'
            ? 'Detaylı Excel (.xlsx) sistem yedeği başarıyla indirildi! 📊'
            : 'JSON veritabanı yedeği başarıyla indirildi! 💾',
          'success'
        );
      }
    } catch (err) {
      alert('Yedek dosyası indirilemedi: ' + err.message);
    } finally {
      setDownloadingFormat(null);
    }
  };

  const currentMeta = SETTINGS_PAGES[activeSubTab] || SETTINGS_PAGES.appearance;

  return (
    <div className="p-2.5 sm:p-4 lg:p-5 space-y-3.5 w-full min-w-0 font-poppins animate-in fade-in duration-150">
      {/* 1. KOMPAKT KARE KARTLI ÜST SEKME (SOLA) & KAYDET MENÜSÜ (SAĞA) */}
      <div className="flex flex-wrap items-stretch justify-start gap-2">
          {[
            {
              id: 'appearance',
              label: 'Arayüz & Renk',
              sub: 'Tema & Yazı',
              icon: 'fa-solid fa-palette',
              iconBg: 'bg-amber-50 text-amber-600 border-amber-200/70'
            },
            {
              id: 'delivery',
              label: 'Teslimat & Mesafe',
              sub: 'Bölge Listesi',
              icon: 'fa-solid fa-route',
              iconBg: 'bg-emerald-50 text-emerald-600 border-emerald-200/70'
            },
            {
              id: 'sound',
              label: 'Ses & Bildirim',
              sub: 'Zil & Duyuru',
              icon: 'fa-solid fa-bell',
              iconBg: 'bg-violet-50 text-violet-600 border-violet-200/70'
            },
            {
              id: 'receipt',
              label: 'Fiş Baskı',
              sub: 'Adisyon & Yazıcı',
              icon: 'fa-solid fa-print',
              iconBg: 'bg-sky-50 text-sky-600 border-sky-200/70'
            },
            {
              id: 'qr',
              label: 'QR Kodlar',
              sub: 'Menü & Kayıt',
              icon: 'fa-solid fa-qrcode',
              iconBg: 'bg-pink-50 text-pink-600 border-pink-200/70'
            },
            {
              id: 'seo',
              label: 'SEO & Meta',
              sub: 'Google & Meta',
              icon: 'fa-solid fa-magnifying-glass-chart',
              iconBg: 'bg-teal-50 text-teal-600 border-teal-200/70'
            },
            {
              id: 'system',
              label: 'Depolama & Yedek',
              sub: 'Disk & Excel',
              icon: 'fa-solid fa-database',
              iconBg: 'bg-indigo-50 text-indigo-600 border-indigo-200/70'
            },
          ].map((tab) => {
            const isActive = activeSubTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleSubTabSwitch(tab.id)}
                className={`group w-[calc(50%-0.25rem)] sm:w-[118px] min-h-[68px] px-2 py-2 rounded-xl border transition-all duration-150 cursor-pointer flex flex-col items-center justify-center gap-1 text-center shadow-2xs active:scale-[0.98] ${
                  isActive
                    ? 'bg-brand-600 border-brand-600 text-white shadow-sm ring-2 ring-brand-500/20'
                    : 'bg-white border-stone-200/90 text-stone-700 hover:border-brand-300 hover:bg-stone-50/80 hover:text-stone-950'
                }`}
              >
                <span
                  className={`w-7 h-7 rounded-lg border flex items-center justify-center text-xs transition-transform duration-150 group-hover:scale-105 ${
                    isActive
                      ? 'bg-white/20 text-white border-white/25'
                      : tab.iconBg
                  }`}
                >
                  <i className={tab.icon}></i>
                </span>
                <span className="text-[10.5px] font-extrabold leading-tight">
                  {tab.label}
                </span>
                <span
                  className={`text-[9px] font-semibold leading-none ${
                    isActive ? 'text-white/80' : 'text-stone-400'
                  }`}
                >
                  {tab.sub}
                </span>
              </button>
            );
          })}

        {activeSubTab !== 'qr' && (
          <button
            type="button"
            disabled={isSavingCustNotif}
            onClick={handleSave}
            className={`w-full sm:w-[96px] sm:ml-auto min-h-[46px] sm:min-h-[68px] px-2.5 py-2 rounded-xl border font-extrabold text-xs transition-all cursor-pointer flex sm:flex-col items-center justify-center gap-1.5 sm:gap-1 shadow-xs active:scale-[0.98] disabled:opacity-50 shrink-0 ${
              savedSuccess
                ? 'bg-emerald-600 hover:bg-emerald-700 border-emerald-600 text-white'
                : 'bg-stone-900 hover:bg-black border-stone-900 text-white'
            }`}
          >
            <span className="w-7 h-7 rounded-lg bg-white/15 border border-white/20 flex items-center justify-center text-xs">
              <i
                className={`fa-solid ${
                  isSavingCustNotif
                    ? 'fa-spinner animate-spin'
                    : savedSuccess
                    ? 'fa-check'
                    : 'fa-floppy-disk'
                }`}
              ></i>
            </span>
            <span className="text-[10.5px] leading-tight">
              {isSavingCustNotif ? 'Kaydediliyor...' : savedSuccess ? 'Kaydedildi' : 'Kaydet'}
            </span>
          </button>
        )}
      </div>

      {/* 2. SEÇİLİ AYAR SAYFASI İÇERİĞİ */}

      {/* SEKME 1: ARAYÜZ, GÖRÜNÜM & OPERASYON AYARLARI */}
      {activeSubTab === 'appearance' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
          {/* Sol: Yazı Boyutu Seçimi (Görsel Aa Ölçek Önizlemeli) */}
          <div className="lg:col-span-6 bg-white p-4 sm:p-5 rounded-2xl border border-stone-200/90 shadow-2xs space-y-3.5">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-stone-100">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 border border-amber-200/70 flex items-center justify-center text-sm shrink-0">
                  <i className="fa-solid fa-font"></i>
                </span>
                <div className="min-w-0">
                  <h3 className="text-xs sm:text-sm font-extrabold text-stone-900 leading-tight">
                    Yazı Boyutu
                  </h3>
                  <p className="text-[11px] text-stone-500 mt-0.5">
                    Panel ve tablolardaki genel metin büyüklüğünü seçin
                  </p>
                </div>
              </div>
              <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-stone-100 text-stone-600 shrink-0">
                {settings.fontSize === 'small' ? 'Küçük' : settings.fontSize === 'large' ? 'Büyük' : 'Standart'}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              {[
                {
                  id: 'small',
                  label: 'Küçük',
                  badge: 'Kompakt',
                  sampleClass: 'text-sm',
                  desc: 'Daha çok satır sığar'
                },
                {
                  id: 'medium',
                  label: 'Standart',
                  badge: 'Önerilen',
                  sampleClass: 'text-lg',
                  desc: 'Dengeli günlük kullanım'
                },
                {
                  id: 'large',
                  label: 'Büyük',
                  badge: 'POS',
                  sampleClass: 'text-2xl',
                  desc: 'Dokunmatik mutfak ekranı'
                },
              ].map((opt) => {
                const active = settings.fontSize === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleChange('fontSize', opt.id)}
                    className={`relative p-3 rounded-xl border text-left transition-all duration-150 cursor-pointer flex flex-col justify-between gap-2 active:scale-[0.98] ${
                      active
                        ? 'bg-brand-50/70 border-brand-500 ring-2 ring-brand-500/15 shadow-xs'
                        : 'bg-stone-50/60 hover:bg-stone-50 border-stone-200/90 hover:border-stone-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className={`w-9 h-9 rounded-lg flex items-center justify-center font-black leading-none border ${
                          active
                            ? 'bg-brand-600 text-white border-brand-600'
                            : 'bg-white text-stone-700 border-stone-200'
                        } ${opt.sampleClass}`}
                      >
                        Aa
                      </span>
                      <span
                        className={`text-[9.5px] font-extrabold px-1.5 py-0.5 rounded-md border ${
                          active
                            ? 'bg-brand-600 text-white border-brand-600'
                            : 'bg-white text-stone-500 border-stone-200'
                        }`}
                      >
                        {opt.badge}
                      </span>
                    </div>
                    <div>
                      <span className={`font-extrabold text-xs block ${active ? 'text-brand-900' : 'text-stone-900'}`}>
                        {opt.label}
                      </span>
                      <span className="text-[10px] text-stone-500 leading-tight block mt-0.5">
                        {opt.desc}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Sağ: Liste Yoğunluğu (Görsel Satır Önizlemeli) */}
          <div className="lg:col-span-6 bg-white p-4 sm:p-5 rounded-2xl border border-stone-200/90 shadow-2xs space-y-3.5">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-stone-100">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-sky-50 text-sky-600 border border-sky-200/70 flex items-center justify-center text-sm shrink-0">
                  <i className="fa-solid fa-table-cells"></i>
                </span>
                <div className="min-w-0">
                  <h3 className="text-xs sm:text-sm font-extrabold text-stone-900 leading-tight">
                    Liste Yoğunluğu
                  </h3>
                  <p className="text-[11px] text-stone-500 mt-0.5">
                    Sipariş ve ürün listelerindeki satır boşluğunu ayarlayın
                  </p>
                </div>
              </div>
              <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-stone-100 text-stone-600 shrink-0">
                {settings.density === 'compact' ? 'Yoğun' : 'Ferah'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {[
                {
                  id: 'comfortable',
                  label: 'Standart / Ferah',
                  desc: 'Rahat okuma için geniş satır aralığı',
                  rows: 3,
                  rowGap: 'gap-1.5',
                  rowHeight: 'h-2'
                },
                {
                  id: 'compact',
                  label: 'Sıkışık / Yoğun',
                  desc: 'Tek ekranda daha fazla sipariş ve kayıt',
                  rows: 5,
                  rowGap: 'gap-1',
                  rowHeight: 'h-1.5'
                },
              ].map((den) => {
                const active = settings.density === den.id;
                return (
                  <button
                    key={den.id}
                    type="button"
                    onClick={() => handleChange('density', den.id)}
                    className={`p-3 rounded-xl border text-left transition-all duration-150 cursor-pointer flex flex-col justify-between gap-2.5 active:scale-[0.98] ${
                      active
                        ? 'bg-brand-50/70 border-brand-500 ring-2 ring-brand-500/15 shadow-xs'
                        : 'bg-stone-50/60 hover:bg-stone-50 border-stone-200/90 hover:border-stone-300'
                    }`}
                  >
                    {/* Mini Liste Önizleme */}
                    <div className="flex items-start justify-between gap-2">
                      <div
                        className={`flex-1 rounded-lg border p-2 flex flex-col ${den.rowGap} ${
                          active ? 'bg-white border-brand-200' : 'bg-white border-stone-200/80'
                        }`}
                      >
                        {Array.from({ length: den.rows }).map((_, rIdx) => (
                          <div key={rIdx} className="flex items-center gap-1.5">
                            <span
                              className={`w-2 ${den.rowHeight} rounded-full shrink-0 ${
                                active ? 'bg-brand-500' : 'bg-stone-300'
                              }`}
                            ></span>
                            <span
                              className={`flex-1 ${den.rowHeight} rounded-full ${
                                active ? 'bg-brand-200/90' : 'bg-stone-200'
                              }`}
                            ></span>
                          </div>
                        ))}
                      </div>
                      <span
                        className={`w-5 h-5 rounded-full flex items-center justify-center text-[9px] shrink-0 ${
                          active
                            ? 'bg-brand-600 text-white'
                            : 'bg-stone-200/80 text-transparent'
                        }`}
                      >
                        <i className="fa-solid fa-check"></i>
                      </span>
                    </div>

                    <div>
                      <span className={`font-extrabold text-xs block ${active ? 'text-brand-900' : 'text-stone-900'}`}>
                        {den.label}
                      </span>
                      <span className="text-[10px] text-stone-500 leading-tight block mt-0.5">
                        {den.desc}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Kurye Modülü ve Görünürlük Ayarı */}
          <div className="lg:col-span-6 bg-white p-4 sm:p-5 rounded-2xl border border-stone-200/90 shadow-2xs space-y-3.5">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-stone-100">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-orange-50 text-orange-600 border border-orange-200/70 flex items-center justify-center text-sm shrink-0">
                  <i className="fa-solid fa-motorcycle"></i>
                </span>
                <div className="min-w-0">
                  <h3 className="text-xs sm:text-sm font-extrabold text-stone-900 leading-tight">
                    Kurye Modülü
                  </h3>
                  <p className="text-[11px] text-stone-500 mt-0.5">
                    Kurye atama, /kurye ekranı ve teslimat adımlarının görünürlüğü
                  </p>
                </div>
              </div>
              <span
                className={`text-[10px] font-extrabold px-2.5 py-1 rounded-full border shrink-0 flex items-center gap-1.5 ${
                  settings.courierModuleEnabled === true
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-rose-50 text-rose-700 border-rose-200'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    settings.courierModuleEnabled === true ? 'bg-emerald-500' : 'bg-rose-500'
                  }`}
                ></span>
                <span>{settings.courierModuleEnabled === true ? 'Aktif' : 'Gizli'}</span>
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => handleCourierModuleToggle(true)}
                className={`p-3 rounded-xl border text-left transition-all duration-150 cursor-pointer flex items-start gap-2.5 active:scale-[0.98] ${
                  settings.courierModuleEnabled === true
                    ? 'border-emerald-500 bg-emerald-50/70 ring-2 ring-emerald-500/15 shadow-xs'
                    : 'border-stone-200/90 hover:border-stone-300 bg-stone-50/60 hover:bg-stone-50'
                }`}
              >
                <span
                  className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs shrink-0 border ${
                    settings.courierModuleEnabled === true
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-white text-stone-400 border-stone-200'
                  }`}
                >
                  <i className="fa-solid fa-motorcycle"></i>
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className={`text-xs font-extrabold ${settings.courierModuleEnabled === true ? 'text-emerald-950' : 'text-stone-800'}`}>
                      Kuryeyi Göster
                    </span>
                    {settings.courierModuleEnabled === true && (
                      <i className="fa-solid fa-circle-check text-emerald-600 text-xs shrink-0"></i>
                    )}
                  </div>
                  <span className="text-[10px] text-stone-500 leading-tight block mt-0.5">
                    Kurye atama ve /kurye portalı aktif olur
                  </span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleCourierModuleToggle(false)}
                className={`p-3 rounded-xl border text-left transition-all duration-150 cursor-pointer flex items-start gap-2.5 active:scale-[0.98] ${
                  settings.courierModuleEnabled === false
                    ? 'border-rose-500 bg-rose-50/70 ring-2 ring-rose-500/15 shadow-xs'
                    : 'border-stone-200/90 hover:border-stone-300 bg-stone-50/60 hover:bg-stone-50'
                }`}
              >
                <span
                  className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs shrink-0 border ${
                    settings.courierModuleEnabled === false
                      ? 'bg-rose-600 text-white border-rose-600'
                      : 'bg-white text-stone-400 border-stone-200'
                  }`}
                >
                  <i className="fa-solid fa-eye-slash"></i>
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className={`text-xs font-extrabold ${settings.courierModuleEnabled === false ? 'text-rose-950' : 'text-stone-800'}`}>
                      Tamamen Gizle
                    </span>
                    {settings.courierModuleEnabled === false && (
                      <i className="fa-solid fa-circle-check text-rose-600 text-xs shrink-0"></i>
                    )}
                  </div>
                  <span className="text-[10px] text-stone-500 leading-tight block mt-0.5">
                    Kurye aşamaları arayüzden kaldırılır
                  </span>
                </div>
              </button>
            </div>
          </div>

          {/* Sipariş Alımı Kontrolü / Acil Yoğunluk Kartı */}
          <div className="lg:col-span-6 bg-white p-4 sm:p-5 rounded-2xl border border-stone-200/90 shadow-2xs space-y-3.5">
            {(() => {
              const pauseInfo = getOrderPauseState(settings);
              return (
                <>
                  <div className="flex items-start justify-between gap-3 pb-3 border-b border-stone-100">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-9 h-9 rounded-xl border flex items-center justify-center text-sm shrink-0 ${
                          pauseInfo.paused
                            ? 'bg-rose-50 text-rose-600 border-rose-200/70'
                            : 'bg-emerald-50 text-emerald-600 border-emerald-200/70'
                        }`}
                      >
                        <i className={`fa-solid ${pauseInfo.paused ? 'fa-pause' : 'fa-hourglass-half'}`}></i>
                      </span>
                      <div className="min-w-0">
                        <h3 className="text-xs sm:text-sm font-extrabold text-stone-900 leading-tight">
                          Sipariş Alımı Kontrolü
                        </h3>
                        <p className="text-[11px] text-stone-500 mt-0.5">
                          Yoğunluk veya malzeme molasında müşteri siparişini duraklatın
                        </p>
                      </div>
                    </div>

                    <span
                      className={`text-[10px] font-extrabold px-2.5 py-1 rounded-full border shrink-0 flex items-center gap-1.5 ${
                        pauseInfo.paused
                          ? 'bg-rose-50 text-rose-700 border-rose-200 animate-pulse'
                          : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          pauseInfo.paused ? 'bg-rose-500' : 'bg-emerald-500'
                        }`}
                      ></span>
                      <span>
                        {pauseInfo.paused
                          ? pauseInfo.remainingMinutes > 0
                            ? `Durduruldu (${pauseInfo.remainingMinutes} dk)`
                            : 'Durduruldu (Süresiz)'
                          : 'Siparişe Açık'}
                      </span>
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                    <button
                      type="button"
                      onClick={() => handleOrderPauseToggle(null)}
                      className={`p-2.5 rounded-xl border transition-all cursor-pointer flex flex-col items-center justify-center gap-1 text-center active:scale-[0.98] ${
                        !pauseInfo.paused
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs ring-2 ring-emerald-500/20'
                          : 'bg-stone-50/70 hover:bg-emerald-50 border-stone-200 hover:border-emerald-300 text-stone-700 hover:text-emerald-800'
                      }`}
                    >
                      <i className={`fa-solid fa-play text-[11px] ${!pauseInfo.paused ? 'text-white' : 'text-emerald-600'}`}></i>
                      <span className="text-[11px] font-extrabold leading-none">Açık</span>
                      <span className={`text-[9px] font-semibold leading-none ${!pauseInfo.paused ? 'text-white/80' : 'text-stone-400'}`}>
                        Normal
                      </span>
                    </button>

                    {[
                      { mins: 15, label: '15 dk', sub: 'Kısa mola', icon: 'fa-clock' },
                      { mins: 30, label: '30 dk', sub: 'Yoğunluk', icon: 'fa-clock' },
                      { mins: 60, label: '1 saat', sub: 'Uzun mola', icon: 'fa-clock' },
                      { mins: 0, label: 'Süresiz', sub: 'Elle aç', icon: 'fa-hand' },
                    ].map((opt) => (
                      <button
                        key={opt.mins}
                        type="button"
                        onClick={() => handleOrderPauseToggle(opt.mins)}
                        className="p-2.5 rounded-xl bg-stone-50/70 hover:bg-rose-50 border border-stone-200 hover:border-rose-300 text-stone-700 hover:text-rose-800 transition-all cursor-pointer flex flex-col items-center justify-center gap-1 text-center active:scale-[0.98]"
                      >
                        <i className={`fa-solid ${opt.icon} text-[11px] text-rose-500`}></i>
                        <span className="text-[11px] font-extrabold leading-none">{opt.label}</span>
                        <span className="text-[9px] font-semibold text-stone-400 leading-none">{opt.sub}</span>
                      </button>
                    ))}
                  </div>
                </>
              );
            })()}
          </div>

          {/* Arayüz Renk Teması & Palet Seçenekleri (Görsel Kartlı Tam Palet) */}
          <div className="lg:col-span-12 bg-white p-4 sm:p-5 rounded-2xl border border-stone-200/90 shadow-2xs space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-stone-100">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-brand-50 text-brand-600 border border-brand-200/70 flex items-center justify-center text-sm shrink-0">
                  <i className="fa-solid fa-palette"></i>
                </span>
                <div className="min-w-0">
                  <h3 className="text-xs sm:text-sm font-extrabold text-stone-900 leading-tight">
                    Arayüz Renk Teması
                  </h3>
                  <p className="text-[11px] text-stone-500 mt-0.5">
                    Panelin vurgu rengini ve koyu mod görünümünü tek tıkla değiştirin (müşteri sitesini etkilemez)
                  </p>
                </div>
              </div>
              <span className="text-[10.5px] font-extrabold px-2.5 py-1 rounded-full bg-brand-50 text-brand-700 border border-brand-200/70 shrink-0">
                7 Hazır Tema • Anında Uygulanır
              </span>
            </div>
            <ThemeColorPicker variant="grid" />
          </div>
        </div>
      )}

      {/* SEKME 2: SES VE BİLDİRİM AYARLARI (MİNİMAL 2 SEKMELİ YAPI) */}
      {activeSubTab === 'sound' && (
        <div className="space-y-3">
          {/* ÜST MİNİMAL ALT-SEKME SEÇİCİ */}
          <div className="bg-white p-1.5 rounded-xl border border-stone-200/90 shadow-2xs flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setSoundViewMode('pos_sound')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                  soundViewMode === 'pos_sound'
                    ? 'bg-brand-600 text-white shadow-2xs'
                    : 'text-stone-600 hover:bg-stone-100'
                }`}
              >
                <i className={`fa-solid fa-volume-high ${soundViewMode === 'pos_sound' ? 'text-white' : 'text-amber-500'}`}></i>
                <span>Sipariş &amp; Panel Sesleri</span>
              </button>

              <button
                type="button"
                onClick={() => setSoundViewMode('customer_notif')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                  soundViewMode === 'customer_notif'
                    ? 'bg-brand-600 text-white shadow-2xs'
                    : 'text-stone-600 hover:bg-stone-100'
                }`}
              >
                <i className={`fa-solid fa-bullhorn ${soundViewMode === 'customer_notif' ? 'text-white' : 'text-emerald-600'}`}></i>
                <span>Müşteri Bildirimleri &amp; Duyuru</span>
              </button>
            </div>

            {soundViewMode === 'pos_sound' && (
              <div className="flex items-center gap-1.5 pr-1">
                <input
                  ref={audioFileInputRef}
                  type="file"
                  accept="audio/*,.mp3,.wav,.ogg,.m4a"
                  onChange={handleAudioFileSelect}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => audioFileInputRef.current?.click()}
                  className="bg-amber-500 hover:bg-amber-400 text-stone-950 font-extrabold px-3 py-1.5 rounded-lg text-xs flex items-center gap-1.5 cursor-pointer shadow-2xs transition-colors"
                >
                  <i className="fa-solid fa-upload text-[10px]"></i>
                  <span>+ Ses Yükle</span>
                </button>
              </div>
            )}
          </div>

          {/* WHATSAPP ONAY TELEFONU KARTI (Üye Kayıt & Misafir Sipariş Onay Hattı) */}
          <div className="bg-white p-3.5 sm:p-4 rounded-xl border border-emerald-200/90 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <span className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center text-base shrink-0 mt-0.5">
                <i className="fa-brands fa-whatsapp"></i>
              </span>
              <div className="min-w-0">
                <h3 className="text-xs sm:text-sm font-extrabold text-stone-900">
                  WhatsApp Onay Telefonu
                </h3>
                <p className="text-[11px] text-stone-500 leading-snug">
                  Müşterilerin üye kaydı ve misafir siparişlerindeki WhatsApp onay mesajları bu numaraya yönlendirilir.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <div className="relative">
                <i className="fa-solid fa-phone absolute left-3 top-1/2 -translate-y-1/2 text-emerald-600 text-[11px]"></i>
                <input
                  type="tel"
                  value={settings.whatsappApprovalPhone || ''}
                  onChange={(e) => handleChange('whatsappApprovalPhone', e.target.value)}
                  placeholder="0552 104 55 35"
                  maxLength={20}
                  className="w-44 sm:w-48 bg-stone-50 focus:bg-white border border-stone-300 focus:border-emerald-500 rounded-xl pl-8 pr-3 py-2 text-xs font-extrabold text-stone-900 focus:outline-none transition-colors"
                />
              </div>
              <button
                type="button"
                disabled={isSavingWhatsappPhone}
                onClick={async () => {
                  const val = String(settings.whatsappApprovalPhone || '').trim();
                  if (val.replace(/\D/g, '').length < 10) {
                    if (showToast) {
                      showToast('Lütfen en az 10 haneli geçerli bir telefon numarası girin.', 'error');
                    } else {
                      alert('Lütfen en az 10 haneli geçerli bir telefon numarası girin.');
                    }
                    return;
                  }
                  setIsSavingWhatsappPhone(true);
                  try {
                    const res = await fetch('/api/admin/settings', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ whatsappApprovalPhone: val })
                    });
                    const json = await res.json().catch(() => ({}));
                    if (!res.ok || !json.success) {
                      throw new Error(json.error || 'WhatsApp onay telefonu kaydedilemedi.');
                    }
                    const savedPhone = json.data?.whatsappApprovalPhone || val;
                    setSettings((prev) => ({ ...prev, whatsappApprovalPhone: savedPhone }));
                    try {
                      const raw = localStorage.getItem('sandwich_admin_settings');
                      const parsed = raw ? JSON.parse(raw) : {};
                      localStorage.setItem(
                        'sandwich_admin_settings',
                        JSON.stringify({ ...parsed, whatsappApprovalPhone: savedPhone })
                      );
                    } catch {}
                    if (showToast) {
                      showToast(`WhatsApp onay telefonu güncellendi: ${savedPhone}`, 'success');
                    }
                  } catch (err) {
                    if (showToast) {
                      showToast(err.message || 'Kaydedilemedi.', 'error');
                    } else {
                      alert(err.message || 'Kaydedilemedi.');
                    }
                  } finally {
                    setIsSavingWhatsappPhone(false);
                  }
                }}
                className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-extrabold px-3.5 py-2 rounded-xl text-xs transition-all cursor-pointer flex items-center gap-1.5 shadow-2xs shrink-0"
              >
                <i className={`fa-solid ${isSavingWhatsappPhone ? 'fa-spinner fa-spin' : 'fa-check'}`}></i>
                <span>{isSavingWhatsappPhone ? 'Kaydediliyor...' : 'Kaydet'}</span>
              </button>
            </div>
          </div>

          {/* GÖRÜNÜM 1: SİPARİŞ & PANEL SES AYARLARI (MİNİMAL TEK KART) */}
          {soundViewMode === 'pos_sound' && (
            <div className="bg-white p-3.5 sm:p-4 rounded-xl border border-stone-200/90 shadow-2xs space-y-3.5">
              {/* Başlık & Aç/Kapa */}
              <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-stone-100">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-8 h-8 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center text-xs shrink-0">
                    <i className="fa-solid fa-bell"></i>
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-xs sm:text-sm font-extrabold text-stone-900">
                        Çoklu Sipariş &amp; Panel Bildirim Sesi
                      </h3>
                      <span className="text-[10px] font-extrabold bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded-full">
                        {Number(settings.autoRefreshInterval ?? 60) === 0
                          ? 'Tek Sefer'
                          : `${Number(settings.autoRefreshInterval ?? 60)} sn`}
                      </span>
                    </div>
                    <p className="text-[11px] text-stone-500 truncate">
                      Tekli siparişte ürün sesi; çoklu siparişte seçili zil çalar.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => handleChange('soundEnabled', !settings.soundEnabled)}
                  title={settings.soundEnabled ? 'Sesli Uyarı Açık' : 'Sesli Uyarı Kapalı'}
                  className={`relative inline-flex h-5 w-10 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                    settings.soundEnabled ? 'bg-emerald-600' : 'bg-stone-300'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition ${
                      settings.soundEnabled ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {/* Zil Seçimi (Kompakt Grid) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-extrabold text-stone-800">Bildirim Sesi Seçin</label>
                  <button
                    type="button"
                    onClick={() => setShowUrlSoundInput((prev) => !prev)}
                    className="text-[11px] font-bold text-brand-600 hover:underline cursor-pointer flex items-center gap-1"
                  >
                    <i className="fa-solid fa-link text-[10px]"></i>
                    <span>{showUrlSoundInput ? 'URL Gizle' : 'Link (URL) Ekle'}</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                  {[
                    { id: 'chime', label: '🔔 Çift Tonlu Çan', desc: 'Melodik', isBuiltIn: true },
                    { id: 'bell', label: '🎵 Klasik Zil', desc: 'Net Ton', isBuiltIn: true },
                    { id: 'beep', label: '🚨 Dijital Bip', desc: 'Hızlı Uyarı', isBuiltIn: true },
                    ...(Array.isArray(settings.customSounds) ? settings.customSounds : []),
                  ].map((s) => {
                    const isActiveSound = settings.soundType === s.id;
                    return (
                      <div
                        key={s.id}
                        onClick={() => {
                          const currentList = Array.isArray(settings.customSounds) ? settings.customSounds : [];
                          syncSoundSettingsEverywhere(
                            currentList,
                            s.id,
                            settings.soundVolume || 80,
                            Number(settings.autoRefreshInterval ?? 60),
                            false
                          );
                          handlePlaySoundTest(s.id, currentList);
                        }}
                        className={`px-2.5 py-2 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between gap-1.5 ${
                          isActiveSound
                            ? 'border-brand-600 bg-brand-50/50 font-bold text-stone-900 ring-1 ring-brand-600/20'
                            : 'border-stone-200 hover:border-stone-300 bg-white text-stone-700'
                        }`}
                      >
                        <div className="min-w-0 flex items-center gap-1.5">
                          <span
                            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                              isActiveSound ? 'bg-emerald-500' : 'bg-stone-300'
                            }`}
                          />
                          <div className="min-w-0">
                            <span className="text-[11px] font-bold block truncate">
                              {s.isBuiltIn ? s.label : `🎶 ${s.label}`}
                            </span>
                            <span className="text-[10px] text-stone-400 font-normal block truncate">
                              {s.desc || 'Özel Ses'}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handlePlaySoundTest(s.id);
                            }}
                            className="w-6 h-6 rounded-md bg-stone-100 hover:bg-stone-200 text-stone-700 flex items-center justify-center text-[9px] cursor-pointer"
                            title="Dinle"
                          >
                            <i className="fa-solid fa-play"></i>
                          </button>
                          {!s.isBuiltIn && (
                            <button
                              type="button"
                              onClick={(e) => handleDeleteCustomSound(s.id, e)}
                              className="w-6 h-6 rounded-md bg-rose-50 hover:bg-rose-100 text-rose-600 flex items-center justify-center text-[9px] cursor-pointer"
                              title="Sil"
                            >
                              <i className="fa-solid fa-trash-can"></i>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {showUrlSoundInput && (
                  <div className="bg-stone-50 border border-stone-200 rounded-xl p-2 grid grid-cols-1 sm:grid-cols-12 gap-2">
                    <input
                      type="text"
                      value={newSoundLabel}
                      onChange={(e) => setNewSoundLabel(e.target.value)}
                      placeholder="Ses Adı"
                      className="sm:col-span-4 bg-white border border-stone-200 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-stone-900"
                    />
                    <input
                      type="text"
                      value={newSoundUrl}
                      onChange={(e) => setNewSoundUrl(e.target.value)}
                      placeholder="https://.../zil.mp3"
                      className="sm:col-span-5 bg-white border border-stone-200 rounded-lg px-2.5 py-1.5 text-xs font-mono text-stone-700"
                    />
                    <button
                      type="button"
                      onClick={handleAddCustomSound}
                      className="sm:col-span-3 bg-stone-900 hover:bg-black text-white font-bold py-1.5 px-2.5 rounded-lg text-xs cursor-pointer"
                    >
                      + Ekle
                    </button>
                  </div>
                )}

                {soundUploadError && (
                  <p className="text-xs font-semibold text-rose-600 flex items-center gap-1.5">
                    <i className="fa-solid fa-circle-exclamation"></i>
                    <span>{soundUploadError}</span>
                  </p>
                )}
              </div>

              {/* Alt 2 Sütun: Tekrar Aralığı & Ses Düzeyi + Cümle Tamamlayıcı Ses */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 pt-3 border-t border-stone-100 items-start">
                {/* SOL: Tekrar Aralığı + Ses Seviyesi */}
                <div className="lg:col-span-6 bg-stone-50/70 border border-stone-200/80 rounded-xl p-3 space-y-3">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold text-stone-800 flex items-center gap-1.5">
                        <i className="fa-solid fa-clock-rotate-left text-amber-600"></i>
                        <span>Tekrarlama Aralığı</span>
                      </label>
                      <span className="text-[10px] text-stone-400 font-semibold">Onaylanana dek</span>
                    </div>

                    <div className="grid grid-cols-5 gap-1">
                      {[
                        { val: 8, label: '8 sn' },
                        { val: 15, label: '15 sn' },
                        { val: 30, label: '30 sn' },
                        { val: 60, label: '60 sn' },
                        { val: 0, label: '1 Kez' },
                      ].map((item) => {
                        const currentInterval = Number(
                          typeof settings.autoRefreshInterval !== 'undefined' ? settings.autoRefreshInterval : 60
                        );
                        const isSelected = currentInterval === item.val;
                        return (
                          <button
                            key={item.val}
                            type="button"
                            onClick={() => {
                              handleChange('autoRefreshInterval', item.val);
                              try {
                                localStorage.setItem('sd_bell_interval', String(item.val));
                                window.dispatchEvent(new Event('storage'));
                                window.dispatchEvent(new CustomEvent('sd_sound_settings_changed', { detail: { interval: item.val } }));
                              } catch {}
                              const customList = Array.isArray(settings.customSounds) ? settings.customSounds : [];
                              const activeSoundType =
                                customList.length > 0 && (!settings.soundType || settings.soundType === 'chime')
                                  ? customList[customList.length - 1].id
                                  : settings.soundType || 'chime';
                              syncSoundSettingsEverywhere(
                                customList,
                                activeSoundType,
                                settings.soundVolume || 80,
                                item.val,
                                false
                              );
                              if (showToast) {
                                showToast(
                                  item.val > 0
                                    ? `Bildirim sesi aralığı ${item.val} saniye yapıldı!`
                                    : 'Bildirim sesi yalnızca 1 kez çalacak!',
                                  'success'
                                );
                              }
                            }}
                            className={`px-1.5 py-1.5 rounded-lg text-[11px] transition-all cursor-pointer border text-center ${
                              isSelected
                                ? 'bg-brand-600 text-white font-bold border-brand-600 shadow-2xs'
                                : 'bg-white text-stone-700 border-stone-200 hover:bg-stone-100 font-semibold'
                            }`}
                          >
                            {item.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Ses Düzeyi */}
                  <div className="space-y-2 pt-2 border-t border-stone-200/70">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-stone-800 flex items-center gap-1.5">
                        <i className={`fa-solid ${
                          (settings.soundVolume || 80) <= 20
                            ? 'fa-volume-low text-stone-500'
                            : (settings.soundVolume || 80) <= 60
                            ? 'fa-volume-low text-amber-600'
                            : 'fa-volume-high text-brand-600'
                        }`}></i>
                        <span>Ses: <strong className="text-brand-600">%{settings.soundVolume || 80}</strong></span>
                      </span>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleUpdateVolume(Math.max(10, (settings.soundVolume || 80) - 5))}
                          className="w-6 h-6 rounded-md bg-white hover:bg-stone-100 border border-stone-200 text-stone-700 flex items-center justify-center text-[10px] cursor-pointer"
                          title="Sesi %5 Azalt"
                        >
                          <i className="fa-solid fa-minus"></i>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleUpdateVolume(Math.min(100, (settings.soundVolume || 80) + 5))}
                          className="w-6 h-6 rounded-md bg-white hover:bg-stone-100 border border-stone-200 text-stone-700 flex items-center justify-center text-[10px] cursor-pointer"
                          title="Sesi %5 Artır"
                        >
                          <i className="fa-solid fa-plus"></i>
                        </button>
                        <button
                          type="button"
                          onClick={() => handlePlaySoundTest()}
                          className="bg-brand-50 hover:bg-brand-100 text-brand-800 border border-brand-200 text-[11px] px-2 py-1 rounded-md font-bold flex items-center gap-1 cursor-pointer ml-1"
                        >
                          <i className="fa-solid fa-play text-[9px] text-brand-600"></i>
                          <span>Test</span>
                        </button>
                      </div>
                    </div>

                    <input
                      type="range"
                      min="10"
                      max="100"
                      step="5"
                      value={settings.soundVolume || 80}
                      onChange={(e) => handleUpdateVolume(Number(e.target.value))}
                      className="custom-range w-full cursor-pointer h-2 rounded-full"
                      style={{
                        background: `linear-gradient(to right, #d97706 0%, #d97706 ${settings.soundVolume || 80}%, #e7e5e4 ${settings.soundVolume || 80}%, #e7e5e4 100%)`
                      }}
                    />

                    <div className="grid grid-cols-4 gap-1">
                      {[
                        { val: 20, label: '%20' },
                        { val: 50, label: '%50' },
                        { val: 80, label: '%80' },
                        { val: 100, label: '%100' },
                      ].map((preset) => {
                        const isPresetActive = (settings.soundVolume || 80) === preset.val;
                        return (
                          <button
                            key={preset.val}
                            type="button"
                            onClick={() => handleUpdateVolume(preset.val, false)}
                            className={`py-1 rounded-lg text-[11px] font-bold transition-all border text-center cursor-pointer ${
                              isPresetActive
                                ? 'bg-brand-600 text-white border-brand-600'
                                : 'bg-white hover:bg-stone-100 text-stone-600 border-stone-200'
                            }`}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* SAĞ: Cümle Tamamlayıcı Ses Kaydı (Suffix Ses) */}
                <div className="lg:col-span-6 bg-purple-50/40 border border-purple-200/80 rounded-xl p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-7 h-7 rounded-lg bg-purple-100 text-purple-700 flex items-center justify-center text-xs shrink-0">
                        <i className="fa-solid fa-microphone-lines"></i>
                      </span>
                      <div className="min-w-0">
                        <h4 className="text-xs font-extrabold text-stone-900 truncate">
                          Cümle Tamamlayıcı Ses (Bitiş Eki)
                        </h4>
                        <p className="text-[10px] text-stone-500 truncate">
                          Ürün sesinden 1 sn sonra otomatik eklenir
                        </p>
                      </div>
                    </div>

                    <input
                      ref={suffixFileInputRef}
                      type="file"
                      accept="audio/*,.mp3,.wav,.ogg,.m4a"
                      onChange={handleSuffixFileSelect}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => suffixFileInputRef.current?.click()}
                      className="bg-purple-600 hover:bg-purple-700 text-white font-bold px-2.5 py-1.5 rounded-lg text-[11px] flex items-center gap-1 cursor-pointer shrink-0 transition-colors"
                    >
                      <i className="fa-solid fa-cloud-arrow-up text-[10px]"></i>
                      <span>{suffixAudioUrl ? 'Değiştir' : 'Yükle'}</span>
                    </button>
                  </div>

                  {suffixAudioUrl ? (
                    <div className="flex items-center justify-between gap-2 p-2.5 bg-white border border-purple-200 rounded-lg">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="w-5 h-5 rounded bg-purple-600 text-white flex items-center justify-center text-[10px] shrink-0">
                          <i className="fa-solid fa-check"></i>
                        </span>
                        <span className="text-xs font-bold text-purple-950 truncate">
                          {suffixAudioName || 'Tamamlama Sesi'}
                        </span>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={handlePlaySuffixTest}
                          className="bg-purple-50 hover:bg-purple-100 text-purple-900 border border-purple-200 px-2.5 py-1 rounded-md text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                          title="Bitiş Sesini Dinle"
                        >
                          <i className={`fa-solid ${isPlayingSuffixPreview ? 'fa-spinner animate-spin text-purple-600' : 'fa-play text-purple-600 text-[9px]'}`}></i>
                          <span>{isPlayingSuffixPreview ? 'Çalıyor' : 'Dinle'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={handleRemoveSuffixAudio}
                          className="bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 px-2 py-1 rounded-md text-[11px] font-bold flex items-center cursor-pointer"
                          title="Kaydı Kaldır"
                        >
                          <i className="fa-solid fa-trash-can text-[10px]"></i>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="p-2.5 bg-white/80 border border-dashed border-purple-200 rounded-lg text-[11px] text-stone-500 flex items-center gap-2">
                      <i className="fa-solid fa-circle-info text-purple-400"></i>
                      <span>Henüz bitiş sesi yüklenmedi (.mp3 / .wav).</span>
                    </div>
                  )}

                  {suffixUploadError && (
                    <p className="text-xs font-semibold text-rose-600 flex items-center gap-1.5">
                      <i className="fa-solid fa-circle-exclamation"></i>
                      <span>{suffixUploadError}</span>
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* GÖRÜNÜM 2: MÜŞTERİ BİLDİRİMLERİ & DUYURU BANDI (2 SÜTUNLU KOMPAKT YAPI) */}
          {soundViewMode === 'customer_notif' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
              {/* SOL KART (6 birim): MÜŞTERİ ZİLİ ANAHTARLARI & ÜST DUYURU BANDI */}
              <div className="lg:col-span-6 bg-white p-3.5 rounded-xl border border-stone-200/90 shadow-2xs space-y-3">
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-stone-100">
                  <div>
                    <h3 className="text-xs sm:text-sm font-extrabold text-stone-900">
                      Müşteri Zili &amp; Üst Duyuru Bandı
                    </h3>
                    <p className="text-[11px] text-stone-500">
                      Vitrin bildirimleri ve duyuru şeridi
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={isSavingCustNotif}
                    onClick={handleSaveCustomerNotifOnly}
                    className="bg-brand-600 hover:bg-brand-700 text-white font-bold px-3 py-1.5 rounded-lg text-xs transition-all cursor-pointer flex items-center gap-1.5 shrink-0"
                  >
                    <i className={`fa-solid ${isSavingCustNotif ? 'fa-spinner animate-spin' : 'fa-check'}`}></i>
                    <span>Uygula</span>
                  </button>
                </div>

                {/* Kompakt 2x2 Anahtarlar */}
                <div className="grid grid-cols-2 gap-1.5">
                  {[
                    { key: 'enabled', title: 'Bildirim Zili', icon: 'fa-solid fa-bell' },
                    { key: 'orderStatusNotifications', title: 'Sipariş Bildirimi', icon: 'fa-solid fa-motorcycle' },
                    { key: 'toastEnabled', title: 'Canlı Popup', icon: 'fa-solid fa-comment-dots' },
                    { key: 'soundEnabled', title: 'Müşteri Sesi', icon: 'fa-solid fa-music' }
                  ].map((item) => {
                    const isOn = custNotifSettings[item.key] !== false;
                    return (
                      <div
                        key={item.key}
                        onClick={() => handleCustNotifChange(item.key, !isOn)}
                        className={`p-2 rounded-lg border transition-all cursor-pointer flex items-center justify-between gap-1.5 ${
                          isOn
                            ? 'border-emerald-300 bg-emerald-50/40'
                            : 'border-stone-200 bg-stone-50/60'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <i className={`${item.icon} text-[11px] ${isOn ? 'text-emerald-600' : 'text-stone-400'}`}></i>
                          <span className="text-[11px] font-bold text-stone-800 truncate">{item.title}</span>
                        </div>
                        <span
                          className={`relative inline-flex h-4 w-7 shrink-0 rounded-full border border-transparent transition-colors ${
                            isOn ? 'bg-emerald-600' : 'bg-stone-300'
                          }`}
                        >
                          <span
                            className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition ${
                              isOn ? 'translate-x-3' : 'translate-x-0'
                            }`}
                          />
                        </span>
                      </div>
                    );
                  })}
                </div>

                {/* Sistem Mesajları Otomatik Silinme Süresi */}
                <div className="pt-2 border-t border-stone-100 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-stone-900 flex items-center gap-1.5">
                      <i className="fa-solid fa-clock-rotate-left text-[11px] text-indigo-600"></i>
                      <span>Otomatik Silinme Süresi</span>
                    </span>
                    <span className="text-[10px] font-extrabold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded-full">
                      {Number(custNotifSettings.autoDeleteMinutes ?? 3) === 0
                        ? 'Kalıcı'
                        : `${Number(custNotifSettings.autoDeleteMinutes ?? 3)} dk`}
                    </span>
                  </div>

                  <div className="grid grid-cols-6 gap-1">
                    {[
                      { val: 1, label: '1 Dk' },
                      { val: 3, label: '3 Dk' },
                      { val: 5, label: '5 Dk' },
                      { val: 10, label: '10 Dk' },
                      { val: 30, label: '30 Dk' },
                      { val: 0, label: 'Kalıcı' }
                    ].map((opt) => {
                      const currentVal = Number(
                        typeof custNotifSettings.autoDeleteMinutes !== 'undefined'
                          ? custNotifSettings.autoDeleteMinutes
                          : 3
                      );
                      const isSelected = currentVal === opt.val;
                      return (
                        <button
                          key={opt.val}
                          type="button"
                          onClick={() => handleCustNotifChange('autoDeleteMinutes', opt.val)}
                          className={`py-1 px-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer border text-center ${
                            isSelected
                              ? 'bg-brand-600 text-white border-brand-600 shadow-2xs'
                              : 'bg-white hover:bg-stone-50 border-stone-200 text-stone-700'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Üst Duyuru Bandı Kompakt Form */}
                <div className="pt-2 border-t border-stone-100 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-stone-800">Üst Duyuru Bandı</span>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer text-[11px] font-bold text-stone-700">
                      <input
                        type="checkbox"
                        checked={custNotifSettings.showBanner !== false}
                        onChange={(e) => handleCustNotifChange('showBanner', e.target.checked)}
                        className="w-3.5 h-3.5 accent-emerald-600 rounded"
                      />
                      <span>Göster</span>
                    </label>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5">
                    <select
                      value={custNotifSettings.bannerType || 'campaign'}
                      onChange={(e) => handleCustNotifChange('bannerType', e.target.value)}
                      className="app-select bg-stone-50 border border-stone-200 rounded-lg px-2 py-1.5 text-[11px] font-bold text-stone-900"
                    >
                      <option value="campaign">🔥 Kampanya</option>
                      <option value="delivery">🛵 Teslimat</option>
                      <option value="info">📢 Duyuru</option>
                      <option value="warning">⚠️ Uyarı</option>
                    </select>

                    <select
                      value={custNotifSettings.bannerActionPage || 'kampanyalar'}
                      onChange={(e) => handleCustNotifChange('bannerActionPage', e.target.value)}
                      className="app-select bg-stone-50 border border-stone-200 rounded-lg px-2 py-1.5 text-[11px] font-bold text-stone-900"
                    >
                      <option value="kampanyalar">Kampanyalar</option>
                      <option value="menu">Menü</option>
                      <option value="iletisim">İletişim</option>
                      <option value="none">Buton Yok</option>
                    </select>

                    <input
                      type="text"
                      value={custNotifSettings.bannerActionLabel || ''}
                      onChange={(e) => handleCustNotifChange('bannerActionLabel', e.target.value)}
                      placeholder="Buton Yazısı"
                      className="bg-stone-50 border border-stone-200 rounded-lg px-2 py-1.5 text-[11px] font-semibold text-stone-900"
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-1.5">
                    <input
                      type="text"
                      value={custNotifSettings.bannerTitle || ''}
                      onChange={(e) => handleCustNotifChange('bannerTitle', e.target.value)}
                      placeholder="Başlık"
                      className="bg-stone-50 border border-stone-200 rounded-lg px-2 py-1.5 text-xs font-semibold text-stone-900"
                    />
                    <input
                      type="text"
                      value={custNotifSettings.bannerText || ''}
                      onChange={(e) => handleCustNotifChange('bannerText', e.target.value)}
                      placeholder="Duyuru mesajı..."
                      className="col-span-2 bg-stone-50 border border-stone-200 rounded-lg px-2 py-1.5 text-xs font-medium text-stone-900"
                    />
                  </div>
                </div>
              </div>

              {/* SAĞ KART (6 birim): CANLI DUYURU & KAMPANYA GÖNDER */}
              <div className="lg:col-span-6 bg-white p-3.5 rounded-xl border border-stone-200/90 shadow-2xs space-y-3">
                <div>
                  <h3 className="text-xs sm:text-sm font-extrabold text-stone-900 flex items-center gap-1.5">
                    <i className="fa-solid fa-paper-plane text-indigo-600"></i>
                    <span>Müşterilere Canlı Bildirim Gönder</span>
                  </h3>
                  <p className="text-[11px] text-stone-500">
                    Tüm ziyaretçi ve üyelerin bildirim ziline anında düşer
                  </p>
                </div>

                <form onSubmit={handlePublishBroadcast} className="space-y-2 bg-stone-50 p-3 rounded-xl border border-stone-200/80">
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-1.5">
                    <input
                      type="text"
                      required
                      value={bcastTitle}
                      onChange={(e) => setBcastTitle(e.target.value)}
                      placeholder="Bildirim Başlığı *"
                      className="sm:col-span-6 bg-white border border-stone-200 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-stone-900"
                    />
                    <select
                      value={bcastType}
                      onChange={(e) => setBcastType(e.target.value)}
                      className="app-select sm:col-span-3 bg-white border border-stone-200 rounded-lg px-2 py-1.5 text-[11px] font-bold text-stone-900"
                    >
                      <option value="campaign">🎁 Kampanya</option>
                      <option value="info">📢 Duyuru</option>
                      <option value="warning">⚠️ Önemli</option>
                    </select>
                    <select
                      value={bcastTargetPage}
                      onChange={(e) => setBcastTargetPage(e.target.value)}
                      className="app-select sm:col-span-3 bg-white border border-stone-200 rounded-lg px-2 py-1.5 text-[11px] font-bold text-stone-900"
                    >
                      <option value="kampanyalar">Kampanyalar</option>
                      <option value="menu">Menü</option>
                      <option value="iletisim">İletişim</option>
                      <option value="none">Sayfa Yok</option>
                    </select>
                  </div>

                  <textarea
                    rows={2}
                    required
                    value={bcastMessage}
                    onChange={(e) => setBcastMessage(e.target.value)}
                    placeholder="Bildirim mesajını yazın..."
                    className="w-full bg-white border border-stone-200 rounded-lg p-2 text-xs text-stone-900 resize-none"
                  />

                  <div className="flex items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer text-[11px] font-semibold text-stone-700">
                      <input
                        type="checkbox"
                        checked={bcastAlsoMembers}
                        onChange={(e) => setBcastAlsoMembers(e.target.checked)}
                        className="w-3.5 h-3.5 accent-indigo-600 rounded"
                      />
                      <span>Üyelerin kutusuna kaydet</span>
                    </label>

                    <button
                      type="submit"
                      disabled={isPublishingBcast}
                      className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs px-3.5 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-1.5 shrink-0"
                    >
                      <i className={`fa-solid ${isPublishingBcast ? 'fa-spinner animate-spin' : 'fa-bullhorn'}`}></i>
                      <span>{isPublishingBcast ? 'Yayınlanıyor...' : 'Yayınla'}</span>
                    </button>
                  </div>
                </form>

                {(custNotifSettings.broadcasts || []).length > 0 && (
                  <div className="space-y-1">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-stone-400 block">
                      Yayındaki Bildirimler ({custNotifSettings.broadcasts.length})
                    </span>
                    <div className="max-h-32 overflow-y-auto divide-y divide-stone-100 border border-stone-200/80 rounded-lg">
                      {custNotifSettings.broadcasts.map((b) => (
                        <div
                          key={b.id}
                          className="px-2.5 py-1.5 bg-white hover:bg-stone-50 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-bold text-stone-900 truncate text-[11px]">{b.title}</p>
                            <p className="text-[10px] text-stone-500 truncate">{b.message}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleDeleteBroadcast(b.id)}
                            className="text-stone-400 hover:text-rose-600 p-1 rounded cursor-pointer shrink-0"
                            title="Kaldır"
                          >
                            <i className="fa-solid fa-trash-can text-[11px]"></i>
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* SEKME 3: FİŞ VE ADİSYON AYARLARI */}
      {activeSubTab === 'receipt' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
          {/* Sol: Termal Yazıcı & Otomatik Baskı */}
          <div className="lg:col-span-6 bg-white p-3.5 rounded-xl border border-stone-200/90 shadow-2xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-stone-100">
              <div>
                <h3 className="text-xs sm:text-sm font-extrabold text-stone-900 flex items-center gap-1.5">
                  <i className="fa-solid fa-print text-brand-600"></i>
                  <span>Termal Yazıcı &amp; Otomatik Fiş</span>
                </h3>
                <p className="text-[11px] text-stone-500">Xprinter 80mm / 58mm baskı kontrolü</p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowReceiptPreview((v) => !v)}
                  className="bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-[11px] font-bold py-1.5 px-2.5 rounded-lg flex items-center gap-1 cursor-pointer transition-all"
                >
                  <i className={`fa-solid ${showReceiptPreview ? 'fa-eye-slash' : 'fa-eye'} text-amber-700`}></i>
                  <span>{showReceiptPreview ? 'Gizle' : 'Önizle'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    printTestThermalReceipt(settings);
                    showToast?.('Test fişi Xprinter yazıcıya gönderildi! 🧾', 'success');
                  }}
                  className="bg-brand-600 hover:bg-brand-700 text-white text-[11px] font-bold py-1.5 px-2.5 rounded-lg flex items-center gap-1 cursor-pointer transition-all"
                >
                  <i className="fa-solid fa-receipt"></i>
                  <span>Test ({settings.receiptPaperWidth || '80mm'})</span>
                </button>
              </div>
            </div>

            {/* Otomatik Yazdırma Anahtarı */}
            <div className="bg-amber-50/70 border border-amber-200/80 rounded-xl p-2.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-amber-500 text-stone-950 flex items-center justify-center text-xs shrink-0">
                  <i className="fa-solid fa-bolt-lightning"></i>
                </div>
                <div className="min-w-0">
                  <span className="text-xs font-extrabold text-stone-900 block truncate">
                    Onayda Otomatik Fiş Çıkar
                  </span>
                  <span className="text-[10px] text-stone-600 block truncate">
                    &quot;Onayla ve Hazırla&quot; dediğiniz anda otomatik yazdırır
                  </span>
                </div>
              </div>
              <label className="relative inline-flex items-center cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={settings.autoPrintOnApproval !== false}
                  onChange={(e) => handleChange('autoPrintOnApproval', e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-10 h-5 bg-stone-300 rounded-full peer peer-checked:after:translate-x-5 after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-600"></div>
              </label>
            </div>

            {/* Yazıcı Boyut ve Kopya Tercihleri */}
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1 bg-stone-50 p-2.5 rounded-lg border border-stone-200/80">
                <label className="text-[11px] font-bold text-stone-700 block">Kağıt Genişliği</label>
                <select
                  value={settings.receiptPaperWidth || '80mm'}
                  onChange={(e) => handleChange('receiptPaperWidth', e.target.value)}
                  className="w-full text-xs bg-white border border-stone-200 rounded-lg px-2 py-1.5 font-bold text-stone-800 focus:outline-none cursor-pointer"
                >
                  <option value="80mm">80 mm (Standart)</option>
                  <option value="58mm">58 mm (Kompakt)</option>
                </select>
              </div>

              <div className="space-y-1 bg-stone-50 p-2.5 rounded-lg border border-stone-200/80">
                <label className="text-[11px] font-bold text-stone-700 block">Kopya Adedi</label>
                <select
                  value={settings.receiptCopies || 1}
                  onChange={(e) => handleChange('receiptCopies', Number(e.target.value))}
                  className="w-full text-xs bg-white border border-stone-200 rounded-lg px-2 py-1.5 font-bold text-stone-800 focus:outline-none cursor-pointer"
                >
                  <option value={1}>1 Adet (Mutfak)</option>
                  <option value={2}>2 Adet (Mutfak + Kurye)</option>
                </select>
              </div>
            </div>

            {/* Dinamik Fiş Yazı Tipi (5 Font Seçeneği) & Yazı Boyutu (11px - 24px) */}
            <div className="bg-stone-50 p-3 rounded-xl border border-stone-200/80 space-y-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[11px] font-extrabold text-stone-800 flex items-center gap-1.5">
                    <i className="fa-solid fa-font text-brand-600"></i>
                    <span>Fiş Yazı Tipi (Font Family)</span>
                  </label>
                  <span className="text-[10px] font-bold text-stone-500">5 seçenek</span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                  {RECEIPT_FONT_OPTIONS.map((fontOpt) => {
                    const isSelected =
                      (settings.receiptFontFamily || DEFAULT_RECEIPT_FONT_FAMILY) === fontOpt.id;
                    return (
                      <button
                        key={fontOpt.id}
                        type="button"
                        onClick={() => handleChange('receiptFontFamily', fontOpt.id)}
                        title={fontOpt.desc}
                        className={`px-2.5 py-2 rounded-lg border text-left transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-brand-600 border-brand-600 text-white shadow-xs'
                            : 'bg-white border-stone-200 text-stone-800 hover:border-brand-300'
                        }`}
                      >
                        <span
                          className="block text-xs font-extrabold leading-tight truncate"
                          style={{ fontFamily: fontOpt.css }}
                        >
                          {fontOpt.label.split(' (')[0]}
                        </span>
                        <span
                          className={`block text-[9.5px] leading-tight truncate mt-0.5 ${
                            isSelected ? 'text-white/80' : 'text-stone-400'
                          }`}
                        >
                          {fontOpt.label.includes('(')
                            ? fontOpt.label.slice(fontOpt.label.indexOf('(') + 1, -1)
                            : fontOpt.desc}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t border-stone-200/70">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[11px] font-extrabold text-stone-800 flex items-center gap-1.5">
                    <i className="fa-solid fa-text-height text-brand-600"></i>
                    <span>Fiş Yazı Boyutu (Font Size)</span>
                  </label>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        handleChange(
                          'receiptFontSize',
                          Math.max(11, (Number(settings.receiptFontSize) || DEFAULT_RECEIPT_FONT_SIZE) - 1)
                        )
                      }
                      className="w-6 h-6 rounded-md bg-white border border-stone-200 hover:bg-stone-100 text-stone-700 font-black text-xs flex items-center justify-center cursor-pointer"
                    >
                      -
                    </button>
                    <span className="min-w-[44px] text-center text-xs font-black text-brand-700 bg-brand-50 border border-brand-200 px-2 py-0.5 rounded-md">
                      {Number(settings.receiptFontSize) || DEFAULT_RECEIPT_FONT_SIZE}px
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        handleChange(
                          'receiptFontSize',
                          Math.min(24, (Number(settings.receiptFontSize) || DEFAULT_RECEIPT_FONT_SIZE) + 1)
                        )
                      }
                      className="w-6 h-6 rounded-md bg-white border border-stone-200 hover:bg-stone-100 text-stone-700 font-black text-xs flex items-center justify-center cursor-pointer"
                    >
                      +
                    </button>
                  </div>
                </div>

                <input
                  type="range"
                  min={11}
                  max={24}
                  step={1}
                  value={Number(settings.receiptFontSize) || DEFAULT_RECEIPT_FONT_SIZE}
                  onChange={(e) => handleChange('receiptFontSize', Number(e.target.value))}
                  className="custom-range"
                />

                <div className="grid grid-cols-4 gap-1.5">
                  {[
                    { label: 'Küçük', size: 12 },
                    { label: 'Standart', size: 15 },
                    { label: 'Büyük', size: 18 },
                    { label: 'Çok Büyük', size: 21 },
                  ].map((preset) => {
                    const active = (Number(settings.receiptFontSize) || DEFAULT_RECEIPT_FONT_SIZE) === preset.size;
                    return (
                      <button
                        key={preset.size}
                        type="button"
                        onClick={() => handleChange('receiptFontSize', preset.size)}
                        className={`py-1 px-1.5 rounded-lg border text-[10px] font-extrabold transition-all cursor-pointer ${
                          active
                            ? 'bg-brand-600 border-brand-600 text-white'
                            : 'bg-white border-stone-200 text-stone-600 hover:border-brand-300'
                        }`}
                      >
                        {preset.label} ({preset.size}px)
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Kompakt Chrome Kiosk İpucu */}
            <div className="bg-stone-900 text-stone-200 rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-[11px]">
              <div className="flex items-center gap-2 min-w-0">
                <i className="fa-brands fa-chrome text-amber-400 shrink-0"></i>
                <span className="truncate">Onaysız hızlı baskı için Chrome hedefine ekleyin:</span>
              </div>
              <code className="bg-black/60 text-amber-300 font-mono text-[10px] px-2 py-0.5 rounded border border-white/10 select-all shrink-0">
                --kiosk-printing
              </code>
            </div>
          </div>

          {/* Sağ: Fiş Metin ve Başlık İçeriği */}
          <div className="lg:col-span-6 bg-white p-3.5 rounded-xl border border-stone-200/90 shadow-2xs space-y-3">
            <div className="pb-2 border-b border-stone-100">
              <h3 className="text-xs sm:text-sm font-extrabold text-stone-900 flex items-center gap-1.5">
                <i className="fa-solid fa-receipt text-brand-600"></i>
                <span>Fiş Bilgileri &amp; Metin Şablonu</span>
              </h3>
              <p className="text-[11px] text-stone-500">Fiş başlığı, iletişim bilgileri ve alt not</p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-stone-700 block">Fiş Başlığı (İşletme Adı)</label>
                <input
                  type="text"
                  value={settings.storeName}
                  onChange={(e) => handleChange('storeName', e.target.value)}
                  className="w-full text-xs bg-stone-50 border border-stone-200 rounded-lg px-2.5 py-1.5 font-medium text-stone-900 focus:outline-none focus:border-stone-400"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold text-stone-700 block">Şube Telefonu</label>
                <input
                  type="text"
                  value={settings.storePhone}
                  onChange={(e) => handleChange('storePhone', e.target.value)}
                  className="w-full text-xs bg-stone-50 border border-stone-200 rounded-lg px-2.5 py-1.5 font-medium text-stone-900 focus:outline-none focus:border-stone-400"
                />
              </div>

              <div className="sm:col-span-2 space-y-1">
                <label className="text-[11px] font-bold text-stone-700 block">Şube Adresi</label>
                <input
                  type="text"
                  value={settings.storeAddress}
                  onChange={(e) => handleChange('storeAddress', e.target.value)}
                  className="w-full text-xs bg-stone-50 border border-stone-200 rounded-lg px-2.5 py-1.5 font-medium text-stone-900 focus:outline-none focus:border-stone-400"
                />
              </div>

              <div className="sm:col-span-2 space-y-1">
                <label className="text-[11px] font-bold text-stone-700 block">Fiş Alt Bilgi Notu</label>
                <textarea
                  rows="2"
                  value={settings.receiptFooter}
                  onChange={(e) => handleChange('receiptFooter', e.target.value)}
                  className="w-full text-xs bg-stone-50 border border-stone-200 rounded-lg p-2 font-medium text-stone-900 focus:outline-none focus:border-stone-400 resize-none"
                ></textarea>
              </div>
            </div>

            {/* Yasal İşletme Künyesi (6563 Sayılı ETK & Mesafeli Satış) */}
            <div className="pt-3 border-t border-stone-200/80 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-extrabold text-stone-900 flex items-center gap-1.5">
                    <i className="fa-solid fa-scale-balanced text-indigo-600"></i>
                    <span>Yasal İşletme Künyesi (6563 ETK)</span>
                  </h4>
                  <p className="text-[10.5px] text-stone-500">
                    Footer, /kvkk ve Mesafeli Satış Sözleşmesi&apos;nde otomatik gösterilir.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={isSavingLegalInfo}
                  onClick={async () => {
                    setIsSavingLegalInfo(true);
                    try {
                      const payload = {
                        storeName: settings.storeName,
                        storeAddress: settings.storeAddress,
                        storePhone: settings.storePhone,
                        legalBusinessTitle: settings.legalBusinessTitle || settings.storeName || 'Sandviç Diyarı',
                        legalTaxOffice: settings.legalTaxOffice || '',
                        legalTaxNumber: settings.legalTaxNumber || '',
                        legalMersisNumber: settings.legalMersisNumber || '',
                        legalEmail: settings.legalEmail || ''
                      };
                      const res = await fetch('/api/admin/settings', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(payload)
                      });
                      const json = await res.json().catch(() => ({}));
                      if (!res.ok || !json.success) {
                        throw new Error(json.error || 'Yasal künye bilgileri kaydedilemedi.');
                      }
                      if (showToast) {
                        showToast('Yasal işletme künyesi güncellendi! ⚖️', 'success');
                      }
                    } catch (err) {
                      if (showToast) {
                        showToast(err.message || 'Kaydedilemedi.', 'error');
                      } else {
                        alert(err.message || 'Kaydedilemedi.');
                      }
                    } finally {
                      setIsSavingLegalInfo(false);
                    }
                  }}
                  className="bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-bold px-3 py-1.5 rounded-lg text-[11px] transition-colors cursor-pointer flex items-center gap-1.5 shrink-0"
                >
                  <i className={`fa-solid ${isSavingLegalInfo ? 'fa-spinner fa-spin' : 'fa-check'}`}></i>
                  <span>{isSavingLegalInfo ? 'Kaydediliyor...' : 'Künyeyi Kaydet'}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className="sm:col-span-2 space-y-1">
                  <label className="text-[11px] font-bold text-stone-700 block">
                    Resmi İşletme Unvanı (veya Şahıs Ad-Soyad)
                  </label>
                  <input
                    type="text"
                    value={settings.legalBusinessTitle || ''}
                    onChange={(e) => handleChange('legalBusinessTitle', e.target.value)}
                    placeholder="Örn: Sandviç Diyarı Gıda Tic. Ltd. Şti. veya Ad Soyad"
                    className="w-full text-xs bg-stone-50 border border-stone-200 rounded-lg px-2.5 py-1.5 font-medium text-stone-900 focus:outline-none focus:border-indigo-400"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-stone-700 block">Vergi Dairesi</label>
                  <input
                    type="text"
                    value={settings.legalTaxOffice || ''}
                    onChange={(e) => handleChange('legalTaxOffice', e.target.value)}
                    placeholder="Örn: Torbalı Vergi Dairesi"
                    className="w-full text-xs bg-stone-50 border border-stone-200 rounded-lg px-2.5 py-1.5 font-medium text-stone-900 focus:outline-none focus:border-indigo-400"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-stone-700 block">Vergi Numarası / TCKN</label>
                  <input
                    type="text"
                    value={settings.legalTaxNumber || ''}
                    onChange={(e) => handleChange('legalTaxNumber', e.target.value)}
                    placeholder="10 veya 11 haneli numara"
                    maxLength={20}
                    className="w-full text-xs bg-stone-50 border border-stone-200 rounded-lg px-2.5 py-1.5 font-mono font-semibold text-stone-900 focus:outline-none focus:border-indigo-400"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-stone-700 block">MERSİS No (Opsiyonel)</label>
                  <input
                    type="text"
                    value={settings.legalMersisNumber || ''}
                    onChange={(e) => handleChange('legalMersisNumber', e.target.value)}
                    placeholder="Varsa 16 haneli MERSİS no"
                    maxLength={24}
                    className="w-full text-xs bg-stone-50 border border-stone-200 rounded-lg px-2.5 py-1.5 font-mono font-medium text-stone-900 focus:outline-none focus:border-indigo-400"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-stone-700 block">Resmi E-Posta Adresi</label>
                  <input
                    type="email"
                    value={settings.legalEmail || ''}
                    onChange={(e) => handleChange('legalEmail', e.target.value)}
                    placeholder="info@sandvicdiyari.com.tr"
                    className="w-full text-xs bg-stone-50 border border-stone-200 rounded-lg px-2.5 py-1.5 font-medium text-stone-900 focus:outline-none focus:border-indigo-400"
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-2 border-t border-stone-100 text-[11px]">
              <label className="flex items-center gap-1.5 cursor-pointer font-semibold text-stone-700">
                <input
                  type="checkbox"
                  checked={settings.showPricesOnReceipt}
                  onChange={(e) => handleChange('showPricesOnReceipt', e.target.checked)}
                  className="rounded border-stone-300 text-brand-600 focus:ring-0 cursor-pointer"
                />
                <span>Fiyatları yazdır</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer font-semibold text-stone-700">
                <input
                  type="checkbox"
                  checked={settings.showPhoneOnReceipt}
                  onChange={(e) => handleChange('showPhoneOnReceipt', e.target.checked)}
                  className="rounded border-stone-300 text-brand-600 focus:ring-0 cursor-pointer"
                />
                <span>Müşteri telefonu göster</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer font-semibold text-stone-700">
                <input
                  type="checkbox"
                  checked={settings.receiptShowNotes !== false}
                  onChange={(e) => handleChange('receiptShowNotes', e.target.checked)}
                  className="rounded border-stone-300 text-brand-600 focus:ring-0 cursor-pointer"
                />
                <span>Sipariş notunu vurgula</span>
              </label>
            </div>
          </div>

          {/* Canlı Termal Fiş Önizleme */}
          {showReceiptPreview && (
            <div className="lg:col-span-12 bg-stone-100/90 border border-stone-200 rounded-xl p-3 flex flex-col items-center gap-2">
              <div className="w-full flex items-center justify-between text-xs">
                <span className="font-extrabold text-stone-700 flex items-center gap-1.5">
                  <i className="fa-solid fa-receipt text-amber-600"></i>
                  Canlı Fiş Önizleme ({settings.receiptPaperWidth || '80mm'})
                </span>
                <button
                  type="button"
                  onClick={() => setShowReceiptPreview(false)}
                  className="text-[11px] font-bold text-stone-500 hover:text-stone-900 cursor-pointer"
                >
                  Kapat
                </button>
              </div>
              <div
                className="bg-white shadow-md border border-stone-300 rounded-lg overflow-hidden"
                style={{ width: settings.receiptPaperWidth === '58mm' ? '260px' : '340px' }}
              >
                <iframe
                  title="Termal Fiş Önizleme"
                  srcDoc={generateReceiptHtml(getSampleThermalOrder(), settings)}
                  className="w-full h-[440px] border-0 bg-white"
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* SEKME: DÜKKAN KONUMU & BÖLGE MİNİMUM HARCAMA TUTARLARI */}
      {activeSubTab === 'delivery' && (() => {
        const normalized = normalizeDeliverySettings(settings);

        return (
          <div className="space-y-4">
            {/* Üst Kart: Dükkan Sabit Koordinatı & Genel Teslimat Ayarları (Tam Genişlik) */}
            <div className="bg-white p-4 sm:p-5 rounded-xl border border-stone-200/90 shadow-2xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-stone-100">
                <div>
                  <h3 className="text-xs sm:text-sm font-extrabold text-stone-900 flex items-center gap-1.5">
                    <i className="fa-solid fa-store text-brand-600"></i>
                    <span>Dükkan Sabit Koordinatı &amp; Servis Menzili</span>
                  </h3>
                  <p className="text-[11px] text-stone-500 mt-0.5">
                    Bölgesel siparişlerde ek teslimat ücreti (fiyat artışı) uygulanmaz; dükkan konumu yalnızca arka plan mesafe ve bölge doğrulaması için kullanılır.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <span className="px-3 py-1.5 rounded-lg text-[11px] font-extrabold bg-emerald-50 text-emerald-800 border border-emerald-200 flex items-center gap-1.5">
                    <i className="fa-solid fa-motorcycle text-emerald-600"></i>
                    <span>Tüm Bölgelerde Teslimat Ücretsiz</span>
                  </span>
                  <a
                    href={`https://www.google.com/maps?q=${encodeURIComponent(`${normalized.storeLat},${normalized.storeLng}`)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 text-[11px] font-bold px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-colors"
                  >
                    <i className="fa-solid fa-map-location-dot text-sky-600"></i>
                    <span>Haritada Aç</span>
                  </a>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-start">
                <div className="lg:col-span-6 space-y-1.5">
                  <label className="text-[11px] font-bold text-stone-700 block">Dükkan Açık Adresi</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={settings.storeAddress || ''}
                      onChange={(e) => handleChange('storeAddress', e.target.value)}
                      placeholder="Torbalı Mah. Hüseyin Kurtuldu Sok. No:32 Torbalı/İZMİR"
                      className="flex-1 text-xs bg-stone-50 border border-stone-200 rounded-lg px-3 py-2 font-medium text-stone-900 focus:outline-none focus:border-brand-500"
                    />
                    <button
                      type="button"
                      disabled={geocodingStore}
                      onClick={handleGeocodeStore}
                      className="bg-stone-900 hover:bg-black disabled:opacity-50 text-white text-[11px] font-bold px-3.5 py-2 rounded-lg shrink-0 cursor-pointer flex items-center gap-1.5 transition-colors"
                    >
                      <i className={`fa-solid ${geocodingStore ? 'fa-spinner animate-spin' : 'fa-location-dot'}`}></i>
                      <span>Adresten Bul</span>
                    </button>
                  </div>
                  {geocodeStatus.text && (
                    <p
                      className={`text-[11px] font-semibold rounded-lg px-2.5 py-1.5 border ${
                        geocodeStatus.type === 'success'
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                          : 'bg-rose-50 border-rose-200 text-rose-700'
                      }`}
                    >
                      {geocodeStatus.text}
                    </p>
                  )}
                </div>

                <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-stone-700 block">Enlem (Latitude)</label>
                    <input
                      type="number"
                      step="0.000001"
                      value={settings.storeLat ?? DEFAULT_DELIVERY_SETTINGS.storeLat}
                      onChange={(e) => handleChange('storeLat', e.target.value)}
                      className="w-full text-xs bg-stone-50 border border-stone-200 rounded-lg px-2.5 py-2 font-mono font-semibold text-stone-900 focus:outline-none focus:border-brand-500"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-stone-700 block">Boylam (Longitude)</label>
                    <input
                      type="number"
                      step="0.000001"
                      value={settings.storeLng ?? DEFAULT_DELIVERY_SETTINGS.storeLng}
                      onChange={(e) => handleChange('storeLng', e.target.value)}
                      className="w-full text-xs bg-stone-50 border border-stone-200 rounded-lg px-2.5 py-2 font-mono font-semibold text-stone-900 focus:outline-none focus:border-brand-500"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-stone-700 block">Maks. Menzil (km)</label>
                    <input
                      type="number"
                      min="0.5"
                      max="200"
                      step="0.5"
                      value={settings.deliveryMaxKm ?? DEFAULT_DELIVERY_SETTINGS.deliveryMaxKm}
                      onChange={(e) => handleChange('deliveryMaxKm', e.target.value)}
                      className="w-full text-xs bg-stone-50 border border-stone-200 rounded-lg px-2.5 py-2 font-bold text-stone-900 focus:outline-none focus:border-brand-500"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Alt Kart: Bölgelere Göre Minimum Sepet Tutarları (Liste Görünümü — Ekle / Düzenle / Kaldır) */}
            <div className="bg-white p-4 sm:p-5 rounded-xl border border-stone-200/90 shadow-2xs space-y-4">
              {(() => {
                const defaultNamedRegions = TORBALI_NEIGHBORHOODS.filter(
                  (nh) => nh.approxKm !== null
                );
                const activeRegions = resolveActiveNeighborhoods(settings, { includeFallback: false });
                const removedList = Array.isArray(settings.removedRegions) ? settings.removedRegions : [];
                const customList = Array.isArray(settings.customRegions) ? settings.customRegions : [];

                const getRegionInputVal = (nh) => {
                  const custom = settings.regionMinAmounts?.[nh.name];
                  if (custom !== undefined && custom !== null) {
                    return custom;
                  }
                  return typeof nh.minAmount === 'number' ? nh.minAmount : 0;
                };

                const freeCount = activeRegions.filter((nh) => (Number(getRegionInputVal(nh)) || 0) === 0).length;
                const paidCount = activeRegions.length - freeCount;
                const q = regionSearch.trim().toLocaleLowerCase('tr-TR');
                const visibleRegions = activeRegions.filter((nh) => {
                  const val = Number(getRegionInputVal(nh)) || 0;
                  if (regionFilter === 'free' && val !== 0) return false;
                  if (regionFilter === 'paid' && val === 0) return false;
                  if (q && !nh.name.toLocaleLowerCase('tr-TR').includes(q)) return false;
                  return true;
                });

                const handleAddRegion = () => {
                  setRegionFormError('');
                  const cleanName = String(newRegionName || '')
                    .replace(/[<>[\]]/g, '')
                    .replace(/\s+/g, ' ')
                    .trim();
                  if (cleanName.length < 2) {
                    setRegionFormError('Lütfen en az 2 karakterlik bir bölge/mahalle adı yazın.');
                    return;
                  }
                  const normNew = normalizeTurkishText(cleanName);
                  const alreadyActive = activeRegions.some(
                    (r) => normalizeTurkishText(r.name) === normNew
                  );
                  if (alreadyActive) {
                    setRegionFormError(`"${cleanName}" zaten aktif bölgenizde mevcut.`);
                    return;
                  }

                  const parsedMin = Math.max(0, Math.min(100000, Number(newRegionMin) || 0));
                  const cleanEstimate = String(newRegionEstimate || '30-40 dk').trim().slice(0, 32) || '30-40 dk';

                  // Eğer daha önce kaldırılmış varsayılan bir bölgeyse geri ekle ve yeni tutarını uygula
                  const matchedDefault = defaultNamedRegions.find(
                    (d) => normalizeTurkishText(d.name) === normNew
                  );
                  if (matchedDefault) {
                    setSettings((prev) => {
                      const nextRemoved = (Array.isArray(prev.removedRegions) ? prev.removedRegions : []).filter(
                        (n) => normalizeTurkishText(n) !== normNew
                      );
                      const nextMap = { ...(prev.regionMinAmounts || {}) };
                      if (parsedMin !== matchedDefault.minAmount) {
                        nextMap[matchedDefault.name] = parsedMin;
                      } else {
                        delete nextMap[matchedDefault.name];
                      }
                      const nextEstimates = { ...(prev.regionEstimates || {}) };
                      if (cleanEstimate && cleanEstimate !== matchedDefault.estimate) {
                        nextEstimates[matchedDefault.name] = cleanEstimate;
                      } else {
                        delete nextEstimates[matchedDefault.name];
                      }
                      return {
                        ...prev,
                        removedRegions: nextRemoved,
                        regionMinAmounts: nextMap,
                        regionEstimates: nextEstimates
                      };
                    });
                  } else {
                    setSettings((prev) => {
                      const prevCustom = Array.isArray(prev.customRegions) ? prev.customRegions : [];
                      return {
                        ...prev,
                        customRegions: [
                          ...prevCustom,
                          {
                            name: cleanName,
                            minAmount: parsedMin,
                            estimate: cleanEstimate,
                            approxKm: null,
                            lat: null,
                            lng: null
                          }
                        ]
                      };
                    });
                  }

                  setNewRegionName('');
                  setNewRegionMin('0');
                  setNewRegionEstimate('30-40 dk');
                  setSavedSuccess(false);
                };

                const handleRemoveRegion = (nh) => {
                  const normTarget = normalizeTurkishText(nh.name);
                  setSettings((prev) => {
                    const nextMap = { ...(prev.regionMinAmounts || {}) };
                    delete nextMap[nh.name];
                    const nextEstimates = { ...(prev.regionEstimates || {}) };
                    delete nextEstimates[nh.name];
                    if (nh.isCustom) {
                      const nextCustom = (Array.isArray(prev.customRegions) ? prev.customRegions : []).filter(
                        (c) => normalizeTurkishText(c.name) !== normTarget
                      );
                      return {
                        ...prev,
                        customRegions: nextCustom,
                        regionMinAmounts: nextMap,
                        regionEstimates: nextEstimates
                      };
                    }
                    const prevRemoved = Array.isArray(prev.removedRegions) ? prev.removedRegions : [];
                    const nextRemoved = prevRemoved.some((n) => normalizeTurkishText(n) === normTarget)
                      ? prevRemoved
                      : [...prevRemoved, nh.name];
                    return {
                      ...prev,
                      removedRegions: nextRemoved,
                      regionMinAmounts: nextMap,
                      regionEstimates: nextEstimates
                    };
                  });
                  setSavedSuccess(false);
                };

                const handleRestoreRemovedRegion = (nameToRestore) => {
                  const normTarget = normalizeTurkishText(nameToRestore);
                  setSettings((prev) => ({
                    ...prev,
                    removedRegions: (Array.isArray(prev.removedRegions) ? prev.removedRegions : []).filter(
                      (n) => normalizeTurkishText(n) !== normTarget
                    )
                  }));
                  setSavedSuccess(false);
                };

                const handleUpdateRegionEstimate = (nh, nextEst) => {
                  if (nh.isCustom) {
                    const normTarget = normalizeTurkishText(nh.name);
                    setSettings((prev) => ({
                      ...prev,
                      customRegions: (Array.isArray(prev.customRegions) ? prev.customRegions : []).map((c) =>
                        normalizeTurkishText(c.name) === normTarget ? { ...c, estimate: nextEst } : c
                      ),
                      regionEstimates: {
                        ...(prev.regionEstimates || {}),
                        [nh.name]: nextEst
                      }
                    }));
                  } else {
                    setSettings((prev) => ({
                      ...prev,
                      regionEstimates: {
                        ...(prev.regionEstimates || {}),
                        [nh.name]: nextEst
                      }
                    }));
                  }
                  setSavedSuccess(false);
                };

                return (
                  <>
                    {/* Üst Başlık & Filtreler */}
                    <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3 border-b border-stone-100">
                      <div>
                        <h4 className="text-xs sm:text-sm font-extrabold text-stone-900 flex items-center gap-1.5">
                          <i className="fa-solid fa-list-check text-brand-600"></i>
                          <span>Bölgelere Göre Minimum Sepet Listesi ({activeRegions.length} Bölge)</span>
                        </h4>
                        <p className="text-[11px] text-stone-500 mt-0.5">
                          <strong>0</strong> = Ücretsiz / Alt Limit Yok. Yeni bölge ekleyebilir, mevcut bölgeleri listeden kaldırabilir veya tutarlarını düzenleyip <strong>Kaydet</strong>&apos;e basabilirsiniz.
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <div className="relative">
                          <i className="fa-solid fa-magnifying-glass text-[10px] text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"></i>
                          <input
                            type="text"
                            value={regionSearch}
                            onChange={(e) => setRegionSearch(e.target.value)}
                            placeholder="Bölge ara..."
                            className="pl-7 pr-6 py-1.5 text-[11px] bg-stone-50 border border-stone-200 rounded-lg text-stone-800 focus:outline-none focus:border-brand-500 w-36 sm:w-44"
                          />
                          {regionSearch && (
                            <button
                              type="button"
                              onClick={() => setRegionSearch('')}
                              className="absolute right-2 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700 text-[10px] cursor-pointer"
                              aria-label="Aramayı temizle"
                            >
                              <i className="fa-solid fa-xmark"></i>
                            </button>
                          )}
                        </div>

                        <div className="inline-flex rounded-lg border border-stone-200 bg-stone-50 p-0.5 text-[10.5px] font-bold">
                          <button
                            type="button"
                            onClick={() => setRegionFilter('all')}
                            className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
                              regionFilter === 'all' ? 'bg-white text-stone-900 shadow-2xs' : 'text-stone-500 hover:text-stone-800'
                            }`}
                          >
                            Tümü ({activeRegions.length})
                          </button>
                          <button
                            type="button"
                            onClick={() => setRegionFilter('free')}
                            className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
                              regionFilter === 'free' ? 'bg-emerald-600 text-white shadow-2xs' : 'text-stone-500 hover:text-stone-800'
                            }`}
                          >
                            Ücretsiz ({freeCount})
                          </button>
                          <button
                            type="button"
                            onClick={() => setRegionFilter('paid')}
                            className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
                              regionFilter === 'paid' ? 'bg-indigo-600 text-white shadow-2xs' : 'text-stone-500 hover:text-stone-800'
                            }`}
                          >
                            Limitli ({paidCount})
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={handleSave}
                          className="px-3 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-[11px] font-extrabold shadow-2xs flex items-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <i className="fa-solid fa-floppy-disk text-[10px]"></i>
                          <span>Listeyi Kaydet</span>
                        </button>
                      </div>
                    </div>

                    {/* Yeni Bölge Ekleme Çubuğu */}
                    <div className="bg-brand-50/55 border border-brand-200/80 rounded-xl p-3 space-y-2">
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                        <div className="sm:col-span-5">
                          <label className="block text-[10.5px] font-bold text-stone-700 mb-1">
                            Yeni Bölge / Mahalle Adı
                          </label>
                          <input
                            type="text"
                            value={newRegionName}
                            onChange={(e) => {
                              setNewRegionName(e.target.value);
                              if (regionFormError) setRegionFormError('');
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleAddRegion();
                              }
                            }}
                            placeholder="Örn: Torbalı OSB, Yazıbaşı Sanayi..."
                            className="w-full bg-white border border-stone-200 rounded-lg px-3 py-1.5 text-xs font-semibold text-stone-900 focus:outline-none focus:border-brand-500"
                          />
                        </div>

                        <div className="sm:col-span-3">
                          <label className="block text-[10.5px] font-bold text-stone-700 mb-1">
                            Min. Sepet Tutarı (₺)
                          </label>
                          <input
                            type="number"
                            min="0"
                            max="100000"
                            step="100"
                            value={newRegionMin}
                            onChange={(e) => setNewRegionMin(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleAddRegion();
                              }
                            }}
                            placeholder="0 = Alt Limit Yok"
                            className="w-full bg-white border border-stone-200 rounded-lg px-3 py-1.5 text-xs font-extrabold text-indigo-900 focus:outline-none focus:border-brand-500"
                          />
                        </div>

                        <div className="sm:col-span-2">
                          <label className="block text-[10.5px] font-bold text-stone-700 mb-1">
                            Tahmini Süre
                          </label>
                          <input
                            type="text"
                            value={newRegionEstimate}
                            onChange={(e) => setNewRegionEstimate(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleAddRegion();
                              }
                            }}
                            placeholder="30-40 dk"
                            className="w-full bg-white border border-stone-200 rounded-lg px-2.5 py-1.5 text-xs font-medium text-stone-800 focus:outline-none focus:border-brand-500"
                          />
                        </div>

                        <div className="sm:col-span-2">
                          <button
                            type="button"
                            onClick={handleAddRegion}
                            className="w-full bg-stone-900 hover:bg-black text-white text-xs font-extrabold py-1.5 px-3 rounded-lg flex items-center justify-center gap-1.5 transition-colors cursor-pointer h-[32px]"
                          >
                            <i className="fa-solid fa-plus text-[10px]"></i>
                            <span>Bölge Ekle</span>
                          </button>
                        </div>
                      </div>

                      {regionFormError && (
                        <p className="text-[11px] font-bold text-rose-600 flex items-center gap-1.5">
                          <i className="fa-solid fa-circle-exclamation text-[10px]"></i>
                          <span>{regionFormError}</span>
                        </p>
                      )}
                    </div>

                    {/* Liste Görünümü (Tablo) */}
                    {visibleRegions.length === 0 ? (
                      <div className="text-center py-8 text-xs text-stone-400 border border-dashed border-stone-200 rounded-xl">
                        Aramanızla eşleşen bölge bulunamadı.
                      </div>
                    ) : (
                      <div className="border border-stone-200/90 rounded-xl overflow-hidden">
                        <div className="overflow-x-auto">
                          <table className="w-full text-left border-collapse">
                            <thead>
                              <tr className="bg-stone-50 border-b border-stone-200 text-[10.5px] font-extrabold uppercase tracking-wider text-stone-500">
                                <th className="py-2.5 pl-3.5 pr-2 w-10">#</th>
                                <th className="py-2.5 px-3">Bölge / Mahalle</th>
                                <th className="py-2.5 px-3">Mesafe &amp; Süre</th>
                                <th className="py-2.5 px-3">Min. Sepet Tutarı (₺)</th>
                                <th className="py-2.5 px-3">Durum</th>
                                <th className="py-2.5 pl-2 pr-3.5 text-right w-28">İşlem</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-stone-100 text-xs">
                              {visibleRegions.map((nh, idx) => {
                                const hasCoords = Number.isFinite(nh.lat) && Number.isFinite(nh.lng);
                                const estRoadKm = hasCoords
                                  ? Math.round(haversineKm(normalized.storeLat, normalized.storeLng, nh.lat, nh.lng) * 1.35 * 10) / 10
                                  : nh.approxKm;
                                const displayRegionMin = getRegionInputVal(nh);
                                const numericRegionMin = Number(displayRegionMin) || 0;
                                const hasCustomOverride =
                                  !nh.isCustom &&
                                  settings.regionMinAmounts?.[nh.name] !== undefined &&
                                  settings.regionMinAmounts?.[nh.name] !== null &&
                                  settings.regionMinAmounts?.[nh.name] !== '' &&
                                  Number(settings.regionMinAmounts?.[nh.name]) !== nh.defaultMinAmount;

                                return (
                                  <tr
                                    key={nh.name}
                                    className={`transition-colors ${
                                      numericRegionMin === 0
                                        ? 'bg-emerald-50/35 hover:bg-emerald-50/70'
                                        : 'bg-white hover:bg-stone-50/90'
                                    }`}
                                  >
                                    <td className="py-2 pl-3.5 pr-2 text-[11px] font-bold text-stone-400">
                                      {idx + 1}
                                    </td>
                                    <td className="py-2 px-3">
                                      <div className="flex items-center gap-2 min-w-0">
                                        <span className="font-extrabold text-stone-900 truncate">
                                          {nh.name}
                                        </span>
                                        {nh.isCustom && (
                                          <span className="text-[9.5px] font-extrabold px-1.5 py-0.5 rounded bg-brand-100 text-brand-800 border border-brand-200 shrink-0">
                                            Özel
                                          </span>
                                        )}
                                      </div>
                                    </td>
                                    <td className="py-2 px-3 whitespace-nowrap">
                                      <div className="flex items-center gap-2 text-[11px] text-stone-500">
                                        {estRoadKm !== null && estRoadKm !== undefined && (
                                          <span className="font-semibold text-stone-500 w-14">
                                            ~{estRoadKm} km
                                          </span>
                                        )}
                                        {(() => {
                                          const rawEst = settings.regionEstimates?.[nh.name];
                                          const displayEst = rawEst !== undefined ? rawEst : (nh.estimate || '');
                                          const hasEstOverride =
                                            !nh.isCustom &&
                                            rawEst !== undefined &&
                                            String(rawEst).trim() !== '' &&
                                            String(rawEst).trim() !== nh.defaultEstimate;
                                          return (
                                            <div className="flex items-center gap-1">
                                              <input
                                                type="text"
                                                maxLength={32}
                                                value={displayEst}
                                                onChange={(e) => handleUpdateRegionEstimate(nh, e.target.value)}
                                                title={`${nh.name} tahmini teslimat süresi (örn. 20-30 dk)`}
                                                className="w-24 sm:w-28 bg-white border border-stone-200 rounded-lg px-2 py-1 text-[11px] font-bold text-stone-800 focus:outline-none focus:border-brand-500 shadow-2xs"
                                                placeholder="30-40 dk"
                                              />
                                              {hasEstOverride && (
                                                <button
                                                  type="button"
                                                  onClick={() => {
                                                    setSettings((prev) => {
                                                      const nextEstimates = { ...(prev.regionEstimates || {}) };
                                                      delete nextEstimates[nh.name];
                                                      return { ...prev, regionEstimates: nextEstimates };
                                                    });
                                                    setSavedSuccess(false);
                                                  }}
                                                  title={`Varsayılan süreye (${nh.defaultEstimate}) sıfırla`}
                                                  className="w-6 h-6 rounded-md bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 flex items-center justify-center text-[10px] cursor-pointer transition-colors"
                                                >
                                                  <i className="fa-solid fa-rotate-left"></i>
                                                </button>
                                              )}
                                            </div>
                                          );
                                        })()}
                                      </div>
                                    </td>
                                    <td className="py-2 px-3 whitespace-nowrap">
                                      <div className="flex items-center gap-1.5">
                                        <span className="text-[11px] font-bold text-stone-400">₺</span>
                                        <input
                                          type="number"
                                          min="0"
                                          max="100000"
                                          step="100"
                                          value={displayRegionMin}
                                          onChange={(e) => {
                                            const rawVal = e.target.value;
                                            if (nh.isCustom) {
                                              const normTarget = normalizeTurkishText(nh.name);
                                              setSettings((prev) => ({
                                                ...prev,
                                                customRegions: (Array.isArray(prev.customRegions) ? prev.customRegions : []).map((c) =>
                                                  normalizeTurkishText(c.name) === normTarget
                                                    ? { ...c, minAmount: rawVal === '' ? 0 : Number(rawVal) }
                                                    : c
                                                ),
                                                regionMinAmounts: {
                                                  ...(prev.regionMinAmounts || {}),
                                                  [nh.name]: rawVal === '' ? '' : Number(rawVal)
                                                }
                                              }));
                                            } else {
                                              setSettings((prev) => ({
                                                ...prev,
                                                regionMinAmounts: {
                                                  ...(prev.regionMinAmounts || {}),
                                                  [nh.name]: rawVal === '' ? '' : Number(rawVal)
                                                }
                                              }));
                                            }
                                            setSavedSuccess(false);
                                          }}
                                          title={`${nh.name} minimum sepet tutarı (0 = Alt Limit Yok)`}
                                          className="w-24 bg-white border border-indigo-200 rounded-lg px-2.5 py-1 text-xs font-extrabold text-indigo-900 focus:outline-none focus:border-indigo-500 shadow-2xs"
                                        />
                                        {hasCustomOverride && (
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setSettings((prev) => {
                                                const nextMap = { ...(prev.regionMinAmounts || {}) };
                                                delete nextMap[nh.name];
                                                return { ...prev, regionMinAmounts: nextMap };
                                              });
                                              setSavedSuccess(false);
                                            }}
                                            title={`Varsayılana (₺${nh.defaultMinAmount}) sıfırla`}
                                            className="w-6 h-6 rounded-md bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 flex items-center justify-center text-[10px] cursor-pointer transition-colors"
                                          >
                                            <i className="fa-solid fa-rotate-left"></i>
                                          </button>
                                        )}
                                      </div>
                                    </td>
                                    <td className="py-2 px-3 whitespace-nowrap">
                                      {numericRegionMin === 0 ? (
                                        <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200/90">
                                          <i className="fa-solid fa-check text-[9px]"></i>
                                          <span>Ücretsiz / Alt Limit Yok</span>
                                        </span>
                                      ) : (
                                        <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200/80">
                                          <span>Min. ₺{numericRegionMin.toLocaleString('tr-TR')}</span>
                                        </span>
                                      )}
                                    </td>
                                    <td className="py-2 pl-2 pr-3.5 text-right whitespace-nowrap">
                                      <button
                                        type="button"
                                        onClick={() => handleRemoveRegion(nh)}
                                        title={`${nh.name} bölgesini listeden kaldır`}
                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200/80 text-[10.5px] font-extrabold transition-colors cursor-pointer"
                                      >
                                        <i className="fa-solid fa-trash-can text-[10px]"></i>
                                        <span>Kaldır</span>
                                      </button>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}

                    {/* Kaldırılan Varsayılan Bölgeler (Tek Tıkla Geri Ekle) */}
                    {removedList.length > 0 && (
                      <div className="bg-stone-50 border border-stone-200/80 rounded-xl p-3 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] font-extrabold text-stone-700 flex items-center gap-1.5">
                            <i className="fa-solid fa-box-archive text-stone-400"></i>
                            <span>Listeden Kaldırılan Bölgeler ({removedList.length})</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setSettings((prev) => ({ ...prev, removedRegions: [] }));
                              setSavedSuccess(false);
                            }}
                            className="text-[10.5px] font-extrabold text-brand-700 hover:text-brand-800 cursor-pointer flex items-center gap-1"
                          >
                            <i className="fa-solid fa-rotate-left text-[9px]"></i>
                            <span>Tümünü Geri Ekle</span>
                          </button>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {removedList.map((rName) => (
                            <button
                              key={rName}
                              type="button"
                              onClick={() => handleRestoreRemovedRegion(rName)}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white hover:bg-emerald-50 border border-stone-200 hover:border-emerald-300 text-[11px] font-bold text-stone-700 hover:text-emerald-800 transition-colors cursor-pointer"
                              title="Listeye geri ekle"
                            >
                              <i className="fa-solid fa-plus text-[9px] text-emerald-600"></i>
                              <span>{rName}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {customList.length > 0 && (
                      <p className="text-[10.5px] text-stone-500 flex items-center gap-1.5">
                        <i className="fa-solid fa-circle-info text-brand-500"></i>
                        <span>
                          Toplam <strong>{customList.length}</strong> özel eklenen bölge var. Yaptığınız ekleme/kaldırma işlemleri <strong>Listeyi Kaydet</strong>&apos;e bastığınızda müşteri sipariş ve kayıt ekranlarına anında yansır.
                        </span>
                      </p>
                    )}
                  </>
                );
              })()}
            </div>
          </div>
        );
      })()}

      {/* SEKME 4: SİSTEM VE YEDEKLEME */}
      {activeSubTab === 'system' && (
        <div className="space-y-3">
          {/* SİSTEM DEPOLAMA VE DİSK KULLANIM PANELİ */}
          <div className="bg-white p-3.5 rounded-xl border border-stone-200/90 shadow-2xs space-y-3">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-stone-100">
              <div>
                <h3 className="text-xs sm:text-sm font-extrabold text-stone-900 flex items-center gap-1.5">
                  <i className="fa-solid fa-hard-drive text-amber-600"></i>
                  <span>Sistem Depolama &amp; Sunucu Kaynakları</span>
                </h3>
                <p className="text-[11px] text-stone-500">Disk, proje, veritabanı ve bellek kullanımı</p>
              </div>

              <button
                type="button"
                onClick={fetchStorageInfo}
                disabled={loadingStorage}
                className="px-2.5 py-1.5 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-800 text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer border border-stone-200 shrink-0"
              >
                <i className={`fa-solid fa-rotate ${loadingStorage ? 'animate-spin text-amber-600' : 'text-stone-500'} text-[11px]`}></i>
                <span>{loadingStorage ? 'Ölçülüyor...' : 'Yenile'}</span>
              </button>
            </div>

            {/* 4 Ana Metrik Kartı (Kompakt) */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
              {/* Kart 1: Sunucu Diski */}
              <div className="bg-stone-50/70 border border-stone-200/80 rounded-xl p-3 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold text-stone-500 uppercase tracking-wider">Sunucu Diski</span>
                  <i className="fa-solid fa-server text-amber-600 text-xs"></i>
                </div>
                <div className="flex items-baseline gap-1">
                  <span className="text-lg font-black text-stone-900">
                    {storageInfo?.disk?.totalGB ? `${storageInfo.disk.totalGB} GB` : 'Ölçülüyor'}
                  </span>
                  <span className="text-[10px] font-bold text-stone-500">toplam</span>
                </div>
                {storageInfo?.disk && (
                  <div className="space-y-1">
                    <div className="w-full bg-stone-200 h-1.5 rounded-full overflow-hidden">
                      <div
                        className="bg-amber-500 h-full rounded-full transition-all duration-500"
                        style={{ width: `${Math.min(100, storageInfo.disk.usedPercent)}%` }}
                      ></div>
                    </div>
                    <div className="flex justify-between text-[10px] text-stone-500">
                      <span>%{storageInfo.disk.usedPercent} dolu</span>
                      <span className="text-emerald-700 font-bold">Boş: {storageInfo.disk.freeGB} GB</span>
                    </div>
                  </div>
                )}
              </div>

              {/* Kart 2: Proje Boyutu */}
              <div className="bg-stone-50/70 border border-stone-200/80 rounded-xl p-3 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold text-stone-500 uppercase tracking-wider">Proje Alanı</span>
                  <i className="fa-solid fa-folder-tree text-sky-600 text-xs"></i>
                </div>
                <div className="flex items-baseline gap-1">
                  <span className="text-lg font-black text-stone-900">
                    {storageInfo?.project?.totalGB ? `${storageInfo.project.totalGB} GB` : 'Ölçülüyor'}
                  </span>
                  <span className="text-[10px] font-bold text-stone-500">
                    ({storageInfo?.project?.totalMB || 0} MB)
                  </span>
                </div>
                {storageInfo?.project?.breakdown && (
                  <div className="text-[10px] text-stone-500 space-y-0.5">
                    <div className="flex justify-between">
                      <span>Paketler:</span>
                      <strong className="text-stone-800">{storageInfo.project.breakdown.nodeModulesMB} MB</strong>
                    </div>
                    <div className="flex justify-between">
                      <span>Build / Medya:</span>
                      <strong className="text-stone-800">
                        {storageInfo.project.breakdown.nextBuildMB} / {storageInfo.project.breakdown.publicMediaMB} MB
                      </strong>
                    </div>
                  </div>
                )}
              </div>

              {/* Kart 3: PostgreSQL Veritabanı */}
              <div className="bg-stone-50/70 border border-stone-200/80 rounded-xl p-3 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold text-stone-500 uppercase tracking-wider">Veritabanı</span>
                  <i className="fa-solid fa-database text-indigo-600 text-xs"></i>
                </div>
                <div className="flex items-baseline gap-1.5">
                  <span className="text-lg font-black text-indigo-900">
                    {storageInfo?.database?.sizePretty || 'Hesaplanıyor'}
                  </span>
                  <span className="text-[10px] font-bold bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded">
                    {storageInfo?.database?.connected ? 'Aktif' : 'Bağlı'}
                  </span>
                </div>
                {storageInfo?.database?.counts && (
                  <div className="text-[10px] text-stone-500 space-y-0.5">
                    <div className="flex justify-between">
                      <span>Sipariş / Ürün:</span>
                      <strong className="text-stone-800">
                        {storageInfo.database.counts.orders} / {storageInfo.database.counts.products}
                      </strong>
                    </div>
                    <div className="flex justify-between">
                      <span>Kullanıcılar:</span>
                      <strong className="text-stone-800">{storageInfo.database.counts.users} üye</strong>
                    </div>
                  </div>
                )}
              </div>

              {/* Kart 4: Sunucu RAM (Bellek) */}
              <div className="bg-stone-50/70 border border-stone-200/80 rounded-xl p-3 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold text-stone-500 uppercase tracking-wider">Sunucu RAM</span>
                  <i className="fa-solid fa-microchip text-emerald-600 text-xs"></i>
                </div>
                <div className="flex items-baseline gap-1">
                  <span className="text-lg font-black text-stone-900">
                    {storageInfo?.memory?.totalGB ? `${storageInfo.memory.totalGB} GB` : 'Ölçülüyor'}
                  </span>
                  <span className="text-[10px] font-bold text-stone-500">RAM</span>
                </div>
                {storageInfo?.memory && (
                  <div className="text-[10px] text-stone-500 space-y-0.5">
                    <div className="flex justify-between">
                      <span>Kullanılan / Boş:</span>
                      <strong className="text-stone-800">
                        {storageInfo.memory.usedGB} / {storageInfo.memory.freeGB} GB
                      </strong>
                    </div>
                    <div className="flex justify-between">
                      <span>Node Heap:</span>
                      <strong className="text-stone-800">{storageInfo.memory.processHeapMB} MB</strong>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* YEDEKLEME & VARSAYILAN AYARLAR (TEK SATIR 3 KOMPAKT KART) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
            {/* KART 1: EXCEL YEDEĞİ */}
            <div className="lg:col-span-5 p-3.5 rounded-xl bg-emerald-50/40 border border-emerald-200 flex flex-col justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <span className="w-8 h-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center text-sm shrink-0">
                  <i className="fa-solid fa-file-excel"></i>
                </span>
                <div className="min-w-0">
                  <span className="font-extrabold text-xs sm:text-sm text-emerald-950 block">
                    Detaylı Excel Yedeği (.xlsx)
                  </span>
                  <p className="text-[11px] text-stone-600 mt-0.5 leading-snug">
                    Siparişler, ürünler, müşteriler, stok ve kasa hareketlerini çok sayfalı Excel olarak indirir.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => handleDownloadBackup('excel')}
                disabled={downloadingFormat !== null}
                className="w-full bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold py-2 px-3 rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <i className={`fa-solid ${downloadingFormat === 'excel' ? 'fa-spinner animate-spin' : 'fa-file-excel'}`}></i>
                <span>{downloadingFormat === 'excel' ? 'Hazırlanıyor...' : 'Excel Yedeğini İndir (.xlsx)'}</span>
              </button>
            </div>

            {/* KART 2: TEKNİK JSON YEDEĞİ */}
            <div className="lg:col-span-4 p-3.5 rounded-xl bg-white border border-stone-200/90 flex flex-col justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <span className="w-8 h-8 rounded-lg bg-stone-800 text-white flex items-center justify-center text-xs shrink-0">
                  <i className="fa-solid fa-code"></i>
                </span>
                <div className="min-w-0">
                  <span className="font-extrabold text-xs sm:text-sm text-stone-900 block">
                    Teknik JSON Yedeği
                  </span>
                  <p className="text-[11px] text-stone-500 mt-0.5 leading-snug">
                    Veritabanı tabloları ve panel ayarlarının ham JSON yedeği.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => handleDownloadBackup('json')}
                disabled={downloadingFormat !== null}
                className="w-full bg-stone-900 hover:bg-black disabled:opacity-50 text-white text-xs font-bold py-2 px-3 rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <i className={`fa-solid ${downloadingFormat === 'json' ? 'fa-spinner animate-spin' : 'fa-download'}`}></i>
                <span>{downloadingFormat === 'json' ? 'Hazırlanıyor...' : 'JSON Yedeğini İndir (.json)'}</span>
              </button>
            </div>

            {/* KART 3: VARSAYILAN AYARLARA DÖN */}
            <div className="lg:col-span-3 p-3.5 rounded-xl bg-rose-50/30 border border-rose-200/80 flex flex-col justify-between gap-3">
              <div>
                <h3 className="text-xs sm:text-sm font-extrabold text-rose-900 flex items-center gap-1.5">
                  <i className="fa-solid fa-arrow-rotate-left text-rose-600"></i>
                  <span>Varsayılana Sıfırla</span>
                </h3>
                <p className="text-[11px] text-stone-500 mt-0.5 leading-snug">
                  Panel ses, yazı ve fiş ayarlarını sıfırlar. Verileriniz silinmez.
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  if (confirm('Panel ayarları varsayılan fabrika ayarlarına döndürülsün mü?')) {
                    setSettings(DEFAULT_ADMIN_SETTINGS);
                    if (typeof window !== 'undefined') {
                      localStorage.setItem('sandwich_admin_settings', JSON.stringify(DEFAULT_ADMIN_SETTINGS));
                    }
                    if (onSaveSettings) onSaveSettings(DEFAULT_ADMIN_SETTINGS);
                    alert('Ayarlar varsayılan hale getirildi.');
                  }
                }}
                className="w-full bg-white hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold py-2 px-3 rounded-lg transition-colors cursor-pointer"
              >
                Ayarları Sıfırla
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SEKME: QR KOD & MASA KARTI YÖNETİMİ */}
      {activeSubTab === 'qr' && (
        <QrManagementSection
          storeName={settings.storeName || 'Sandviç Diyarı'}
          showToast={showToast}
        />
      )}

      {/* SEKME: SEO & META AYARLARI (GOOGLE, OPEN GRAPH, ROBOTS, SITEMAP, SCHEMA.ORG) */}
      {activeSubTab === 'seo' && (() => {
        const titleLen = String(settings.seoTitle || '').trim().length;
        const descLen = String(settings.seoDescription || '').trim().length;
        const previewUrl = String(settings.seoSiteUrl || DEFAULT_SEO_SETTINGS.seoSiteUrl).trim();
        const previewTitle = String(settings.seoTitle || DEFAULT_SEO_SETTINGS.seoTitle).trim();
        const previewDesc = String(settings.seoDescription || DEFAULT_SEO_SETTINGS.seoDescription).trim();
        const previewOgTitle = String(settings.seoOgTitle || previewTitle).trim();
        const previewOgDesc = String(settings.seoOgDescription || previewDesc).trim();
        const previewOgImage = String(settings.seoOgImage || '/images/hero_banner.jpg').trim();
        const hasGoogleVerification = Boolean(String(settings.seoGoogleVerification || '').trim());

        const titleScoreColor =
          titleLen >= 35 && titleLen <= 65
            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
            : titleLen > 0 && titleLen <= 85
            ? 'bg-amber-50 text-amber-800 border-amber-200'
            : 'bg-rose-50 text-rose-700 border-rose-200';

        const descScoreColor =
          descLen >= 110 && descLen <= 165
            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
            : descLen > 0 && descLen <= 220
            ? 'bg-amber-50 text-amber-800 border-amber-200'
            : 'bg-rose-50 text-rose-700 border-rose-200';

        const quickOgImages = [
          { label: 'Ana Banner', url: '/images/hero_banner.jpg' },
          { label: 'Sandviç Banner', url: '/images/hero_sandwich_banner.jpg' },
          { label: 'Logo', url: '/logo.png' },
        ];

        return (
          <div className="space-y-5">
            {/* ÜST ÖZET & DURUM ŞERİDİ */}
            <div className="bg-white p-4 sm:p-5 rounded-2xl border border-stone-200/90 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="flex items-start sm:items-center gap-3.5">
                <span className="w-11 h-11 rounded-2xl bg-teal-50 text-teal-600 border border-teal-200/80 flex items-center justify-center text-lg shrink-0">
                  <i className="fa-brands fa-google"></i>
                </span>
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm sm:text-base font-black text-stone-900">
                      SEO &amp; Arama Motoru Yönetimi
                    </h3>
                    <span
                      className={`text-[11px] font-extrabold px-2.5 py-0.5 rounded-full border ${
                        settings.seoAllowIndexing !== false
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-rose-50 text-rose-700 border-rose-200'
                      }`}
                    >
                      {settings.seoAllowIndexing !== false ? '✓ Google İndeksleme Açık' : '✕ İndeksleme Kapalı'}
                    </span>
                    <span
                      className={`text-[11px] font-extrabold px-2.5 py-0.5 rounded-full border ${
                        hasGoogleVerification
                          ? 'bg-sky-50 text-sky-700 border-sky-200'
                          : 'bg-amber-50 text-amber-800 border-amber-200'
                      }`}
                    >
                      {hasGoogleVerification ? '✓ Search Console Bağlı' : 'Search Console Kodu Bekliyor'}
                    </span>
                  </div>
                  <p className="text-xs text-stone-500">
                    Google arama başlığı, WhatsApp paylaşım kartı ve restoran yapısal verilerini buradan tek yerden yönetebilirsiniz.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <a
                  href="/sitemap.xml"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3.5 py-2 rounded-xl bg-stone-50 hover:bg-stone-100 border border-stone-200 text-xs font-extrabold text-stone-700 inline-flex items-center gap-2 transition-colors"
                >
                  <i className="fa-solid fa-sitemap text-amber-600"></i>
                  <span>sitemap.xml</span>
                </a>
                <a
                  href="/robots.txt"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3.5 py-2 rounded-xl bg-stone-50 hover:bg-stone-100 border border-stone-200 text-xs font-extrabold text-stone-700 inline-flex items-center gap-2 transition-colors"
                >
                  <i className="fa-solid fa-robot text-teal-600"></i>
                  <span>robots.txt</span>
                </a>
              </div>
            </div>

            {/* ANA 2 SÜTUNLU DÜZEN: SOL FORM (7) + SAĞ SABİT CANLI ÖNİZLEME (5) */}
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
              {/* SOL SÜTUN: TEMİZ NUMARALI AYAR KARTLARI */}
              <div className="xl:col-span-7 space-y-5">
                {/* 1. TEMEL ARAMA MOTORU ETİKETLERİ */}
                <div className="bg-white p-5 sm:p-6 rounded-2xl border border-stone-200/90 shadow-2xs space-y-4">
                  <div className="flex items-center gap-3 pb-3 border-b border-stone-100">
                    <span className="w-8 h-8 rounded-xl bg-amber-500 text-white font-black text-xs flex items-center justify-center shrink-0">
                      1
                    </span>
                    <div>
                      <h4 className="text-sm font-extrabold text-stone-900">
                        Temel Arama Motoru Etiketleri
                      </h4>
                      <p className="text-xs text-stone-500">
                        Google&apos;da sitenizin başlığını, açıklamasını ve anahtar kelimelerini belirler
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs font-extrabold text-stone-700 block">
                        Site Adresi (Ana URL)
                      </label>
                      <input
                        type="text"
                        value={settings.seoSiteUrl || ''}
                        onChange={(e) => handleChange('seoSiteUrl', e.target.value)}
                        placeholder="https://sandvicdiyarı.com.tr"
                        className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-stone-800 focus:outline-none focus:border-brand-500 focus:bg-white transition-colors"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-extrabold text-stone-700 block">
                        Site / Marka Adı
                      </label>
                      <input
                        type="text"
                        value={settings.seoSiteName || ''}
                        onChange={(e) => handleChange('seoSiteName', e.target.value)}
                        placeholder="Sandviç Diyarı Torbalı"
                        className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-stone-800 focus:outline-none focus:border-brand-500 focus:bg-white transition-colors"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-xs font-extrabold text-stone-700">
                        Google Başlığı (Meta Title)
                      </label>
                      <span className={`text-[11px] font-extrabold px-2.5 py-0.5 rounded-full border ${titleScoreColor}`}>
                        {titleLen} karakter &bull; İdeal: 50–65
                      </span>
                    </div>
                    <input
                      type="text"
                      maxLength={140}
                      value={settings.seoTitle || ''}
                      onChange={(e) => handleChange('seoTitle', e.target.value)}
                      placeholder="Sandviç Diyarı Torbalı | Maxi Karışık & Gece 03:00 Paket Servis"
                      className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-stone-800 focus:outline-none focus:border-brand-500 focus:bg-white transition-colors"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-xs font-extrabold text-stone-700">
                        Google Açıklaması (Meta Description)
                      </label>
                      <span className={`text-[11px] font-extrabold px-2.5 py-0.5 rounded-full border ${descScoreColor}`}>
                        {descLen} karakter &bull; İdeal: 120–160
                      </span>
                    </div>
                    <textarea
                      rows={3}
                      maxLength={320}
                      value={settings.seoDescription || ''}
                      onChange={(e) => handleChange('seoDescription', e.target.value)}
                      placeholder="İzmir Torbalı'da gece 03:00'e kadar kapınıza sıcak paket servis..."
                      className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3.5 py-2.5 text-sm font-medium text-stone-800 leading-relaxed focus:outline-none focus:border-brand-500 focus:bg-white transition-colors resize-none"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-extrabold text-stone-700 block">
                      Anahtar Kelimeler <span className="font-medium text-stone-400">(virgülle ayırın)</span>
                    </label>
                    <textarea
                      rows={2}
                      maxLength={500}
                      value={settings.seoKeywords || ''}
                      onChange={(e) => handleChange('seoKeywords', e.target.value)}
                      placeholder="torbalı sandviç, torbalı paket servis, gece açık yemek, maxi karışık..."
                      className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3.5 py-2.5 text-sm font-medium text-stone-800 leading-relaxed focus:outline-none focus:border-brand-500 focus:bg-white transition-colors resize-none"
                    />
                  </div>
                </div>

                {/* 2. WHATSAPP & SOSYAL MEDYA PAYLAŞIM AYARLARI */}
                <div className="bg-white p-5 sm:p-6 rounded-2xl border border-stone-200/90 shadow-2xs space-y-4">
                  <div className="flex items-center gap-3 pb-3 border-b border-stone-100">
                    <span className="w-8 h-8 rounded-xl bg-sky-600 text-white font-black text-xs flex items-center justify-center shrink-0">
                      2
                    </span>
                    <div>
                      <h4 className="text-sm font-extrabold text-stone-900">
                        WhatsApp &amp; Sosyal Medya Paylaşım Kartı
                      </h4>
                      <p className="text-xs text-stone-500">
                        Site linki WhatsApp veya Instagram&apos;da paylaşıldığında çıkan görsel ve yazılar
                      </p>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-extrabold text-stone-700 block">
                      Paylaşım Başlığı <span className="font-medium text-stone-400">(boş bırakılırsa Google Başlığı kullanılır)</span>
                    </label>
                    <input
                      type="text"
                      maxLength={140}
                      value={settings.seoOgTitle || ''}
                      onChange={(e) => handleChange('seoOgTitle', e.target.value)}
                      placeholder="Sandviç Diyarı Torbalı | Gece 03:00 Sıcak Paket Servis"
                      className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-stone-800 focus:outline-none focus:border-brand-500 focus:bg-white transition-colors"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-extrabold text-stone-700 block">
                      Paylaşım Açıklaması <span className="font-medium text-stone-400">(boş bırakılırsa Google Açıklaması kullanılır)</span>
                    </label>
                    <textarea
                      rows={2}
                      maxLength={320}
                      value={settings.seoOgDescription || ''}
                      onChange={(e) => handleChange('seoOgDescription', e.target.value)}
                      placeholder="Torbalı içi kapıya sıcak teslimat..."
                      className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3.5 py-2.5 text-sm font-medium text-stone-800 leading-relaxed focus:outline-none focus:border-brand-500 focus:bg-white transition-colors resize-none"
                    />
                  </div>

                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-xs font-extrabold text-stone-700">
                        Paylaşım Görseli URL <span className="font-medium text-stone-400">(1200×630 önerilir)</span>
                      </label>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {quickOgImages.map((img) => (
                          <button
                            key={img.url}
                            type="button"
                            onClick={() => handleChange('seoOgImage', img.url)}
                            className={`text-[11px] font-bold px-2.5 py-1 rounded-lg border transition-colors cursor-pointer ${
                              previewOgImage === img.url
                                ? 'bg-brand-600 text-white border-brand-600'
                                : 'bg-stone-50 text-stone-600 border-stone-200 hover:bg-stone-100'
                            }`}
                          >
                            {img.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <input
                      type="text"
                      maxLength={300}
                      value={settings.seoOgImage || ''}
                      onChange={(e) => handleChange('seoOgImage', e.target.value)}
                      placeholder="/images/hero_banner.jpg"
                      className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-stone-800 focus:outline-none focus:border-brand-500 focus:bg-white transition-colors"
                    />
                  </div>
                </div>

                {/* 3. ARAMA MOTORU DOĞRULAMA & İNDEKSLEME */}
                <div className="bg-white p-5 sm:p-6 rounded-2xl border border-stone-200/90 shadow-2xs space-y-4">
                  <div className="flex items-center gap-3 pb-3 border-b border-stone-100">
                    <span className="w-8 h-8 rounded-xl bg-indigo-600 text-white font-black text-xs flex items-center justify-center shrink-0">
                      3
                    </span>
                    <div>
                      <h4 className="text-sm font-extrabold text-stone-900">
                        İndeksleme İzni &amp; Arama Motoru Doğrulama
                      </h4>
                      <p className="text-xs text-stone-500">
                        Google Search Console ve Yandex mülk doğrulama kodları
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => handleChange('seoAllowIndexing', true)}
                      className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                        settings.seoAllowIndexing !== false
                          ? 'bg-emerald-50/80 border-emerald-500 text-emerald-900 ring-2 ring-emerald-500/15'
                          : 'bg-stone-50/70 border-stone-200 text-stone-700 hover:border-stone-300'
                      }`}
                    >
                      <span className="text-xs sm:text-sm font-extrabold block">✓ İndeksleme Açık (Önerilen)</span>
                      <span className="text-xs text-stone-500 block mt-0.5">
                        Google ve Yandex sitenizi arama sonuçlarında gösterir
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleChange('seoAllowIndexing', false)}
                      className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                        settings.seoAllowIndexing === false
                          ? 'bg-rose-50/80 border-rose-500 text-rose-900 ring-2 ring-rose-500/15'
                          : 'bg-stone-50/70 border-stone-200 text-stone-700 hover:border-stone-300'
                      }`}
                    >
                      <span className="text-xs sm:text-sm font-extrabold block">✕ İndeksleme Kapalı</span>
                      <span className="text-xs text-stone-500 block mt-0.5">
                        Bakım modunda siteyi arama motorlarından gizler
                      </span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs font-extrabold text-stone-700 block">
                        Google Search Console Kodu
                      </label>
                      <input
                        type="text"
                        maxLength={120}
                        value={settings.seoGoogleVerification || ''}
                        onChange={(e) => handleChange('seoGoogleVerification', e.target.value)}
                        placeholder="P2rtptUT73X6BW6EGWm9VlB2ubAXP7uNEmKScZ-wGF8"
                        className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3.5 py-2.5 text-xs font-mono font-bold text-stone-800 focus:outline-none focus:border-brand-500 focus:bg-white transition-colors"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-extrabold text-stone-700 block">
                        Yandex Webmaster Kodu <span className="font-medium text-stone-400">(isteğe bağlı)</span>
                      </label>
                      <input
                        type="text"
                        maxLength={120}
                        value={settings.seoYandexVerification || ''}
                        onChange={(e) => handleChange('seoYandexVerification', e.target.value)}
                        placeholder="Örn: 9f8e7d6c5b4a3210"
                        className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3.5 py-2.5 text-xs font-mono font-bold text-stone-800 focus:outline-none focus:border-brand-500 focus:bg-white transition-colors"
                      />
                    </div>
                  </div>
                </div>

                {/* 4. YEREL SEO & RESTORAN SCHEMA.ORG */}
                <div className="bg-white p-5 sm:p-6 rounded-2xl border border-stone-200/90 shadow-2xs space-y-4">
                  <div className="flex items-center gap-3 pb-3 border-b border-stone-100">
                    <span className="w-8 h-8 rounded-xl bg-emerald-600 text-white font-black text-xs flex items-center justify-center shrink-0">
                      4
                    </span>
                    <div>
                      <h4 className="text-sm font-extrabold text-stone-900">
                        Yerel SEO &amp; Restoran Bilgileri (Schema.org)
                      </h4>
                      <p className="text-xs text-stone-500">
                        Google Haritalar ve yerel aramalarda işletmenizi zengin kart olarak öne çıkarır
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs font-extrabold text-stone-700 block">
                        İşletme Türü
                      </label>
                      <select
                        value={settings.seoBusinessType || 'FastFoodRestaurant'}
                        onChange={(e) => handleChange('seoBusinessType', e.target.value)}
                        className="app-select w-full bg-stone-50 border border-stone-200 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-stone-800 focus:outline-none focus:border-brand-500"
                      >
                        <option value="FastFoodRestaurant">Fast Food Restoranı</option>
                        <option value="Restaurant">Restoran</option>
                        <option value="FoodEstablishment">Yeme-İçme İşletmesi</option>
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-extrabold text-stone-700 block">
                        Fiyat Aralığı
                      </label>
                      <select
                        value={settings.seoPriceRange || '₺₺'}
                        onChange={(e) => handleChange('seoPriceRange', e.target.value)}
                        className="app-select w-full bg-stone-50 border border-stone-200 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-stone-800 focus:outline-none focus:border-brand-500"
                      >
                        <option value="₺">₺ (Ekonomik)</option>
                        <option value="₺₺">₺₺ (Orta / Standart)</option>
                        <option value="₺₺₺">₺₺₺ (Premium)</option>
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-extrabold text-stone-700 block">
                        Çalışma Saatleri
                      </label>
                      <input
                        type="text"
                        value={settings.seoOpeningHours || ''}
                        onChange={(e) => handleChange('seoOpeningHours', e.target.value)}
                        placeholder="Mo-Su 10:00-03:00"
                        className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-stone-800 focus:outline-none focus:border-brand-500 focus:bg-white transition-colors"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-extrabold text-stone-700 block">
                      Mutfak Türleri <span className="font-medium text-stone-400">(virgülle ayırın)</span>
                    </label>
                    <input
                      type="text"
                      value={settings.seoServesCuisine || ''}
                      onChange={(e) => handleChange('seoServesCuisine', e.target.value)}
                      placeholder="Türk Mutfağı, Sandviç, Burger, Tost, Fast Food"
                      className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-stone-800 focus:outline-none focus:border-brand-500 focus:bg-white transition-colors"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-extrabold text-stone-700 block">
                      Sosyal Medya &amp; Google Harita Linkleri <span className="font-medium text-stone-400">(her satıra 1 link)</span>
                    </label>
                    <textarea
                      rows={2}
                      maxLength={600}
                      value={settings.seoSameAs || ''}
                      onChange={(e) => handleChange('seoSameAs', e.target.value)}
                      placeholder="https://www.instagram.com/sandvicdiyari"
                      className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3.5 py-2.5 text-sm font-medium text-stone-800 leading-relaxed focus:outline-none focus:border-brand-500 focus:bg-white transition-colors resize-none"
                    />
                  </div>
                </div>
              </div>

              {/* SAĞ SÜTUN: SABİT CANLI ÖNİZLEME & TEKNİK KONTROL */}
              <div className="xl:col-span-5 space-y-5 xl:sticky xl:top-20">
                {/* Google Arama Önizlemesi */}
                <div className="bg-white p-5 rounded-2xl border border-stone-200/90 shadow-2xs space-y-3.5">
                  <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-stone-100">
                    <h4 className="text-sm font-extrabold text-stone-900 flex items-center gap-2">
                      <i className="fa-brands fa-google text-teal-600"></i>
                      <span>Canlı Google Görünümü</span>
                    </h4>
                    <span className="text-[11px] font-bold text-stone-400">Canlı Önizleme</span>
                  </div>

                  <div className="rounded-xl border border-stone-200/90 bg-stone-50/70 p-4 space-y-2">
                    <div className="flex items-center gap-2.5">
                      <span className="w-7 h-7 rounded-full bg-amber-100 border border-amber-200 flex items-center justify-center text-xs font-black text-amber-800 shrink-0">
                        S
                      </span>
                      <div className="min-w-0">
                        <span className="block text-xs font-bold text-stone-800 leading-tight truncate">
                          {settings.seoSiteName || 'Sandviç Diyarı Torbalı'}
                        </span>
                        <span className="block text-[11px] text-stone-500 leading-tight truncate">
                          {previewUrl}
                        </span>
                      </div>
                    </div>
                    <h5 className="text-base sm:text-lg font-bold text-blue-700 leading-snug line-clamp-2 pt-0.5">
                      {previewTitle}
                    </h5>
                    <p className="text-xs sm:text-[13px] text-stone-600 leading-relaxed line-clamp-3">
                      {previewDesc}
                    </p>
                  </div>
                </div>

                {/* WhatsApp / Sosyal Medya Önizlemesi */}
                <div className="bg-white p-5 rounded-2xl border border-stone-200/90 shadow-2xs space-y-3.5">
                  <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-stone-100">
                    <h4 className="text-sm font-extrabold text-stone-900 flex items-center gap-2">
                      <i className="fa-brands fa-whatsapp text-emerald-600 text-base"></i>
                      <span>WhatsApp &amp; Sosyal Kart Önizleme</span>
                    </h4>
                  </div>

                  <div className="rounded-xl border border-stone-200 overflow-hidden bg-stone-50/70">
                    <div className="h-36 w-full bg-stone-200 relative overflow-hidden">
                      <img
                        src={previewOgImage || '/images/hero_banner.jpg'}
                        alt="Paylaşım Görseli Önizleme"
                        className="w-full h-full object-cover"
                        onError={(e) => {
                          e.currentTarget.src = '/images/hero_banner.jpg';
                        }}
                      />
                    </div>
                    <div className="p-3.5 space-y-1">
                      <span className="text-[11px] font-bold uppercase text-stone-400 block truncate">
                        {previewUrl.replace(/^https?:\/\//i, '')}
                      </span>
                      <span className="text-sm font-extrabold text-stone-900 block line-clamp-1">
                        {previewOgTitle}
                      </span>
                      <span className="text-xs text-stone-600 line-clamp-2 leading-relaxed block">
                        {previewOgDesc}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Teknik SEO Kontrol Özeti */}
                <div className="bg-white p-5 rounded-2xl border border-stone-200/90 shadow-2xs space-y-3">
                  <h4 className="text-sm font-extrabold text-stone-900 flex items-center gap-2 pb-2 border-b border-stone-100">
                    <i className="fa-solid fa-shield-halved text-emerald-600"></i>
                    <span>Aktif Teknik SEO Korumaları</span>
                  </h4>
                  <div className="space-y-2 text-xs">
                    <div className="flex items-center justify-between bg-stone-50/80 border border-stone-200/80 rounded-xl px-3 py-2">
                      <span className="font-semibold text-stone-700">Restoran Schema.org (JSON-LD)</span>
                      <span className="font-extrabold text-emerald-700">✓ Aktif</span>
                    </div>
                    <div className="flex items-center justify-between bg-stone-50/80 border border-stone-200/80 rounded-xl px-3 py-2">
                      <span className="font-semibold text-stone-700">Alt Sayfa Canonical (/menu, /menuler)</span>
                      <span className="font-extrabold text-emerald-700">✓ Ayrı</span>
                    </div>
                    <div className="flex items-center justify-between bg-stone-50/80 border border-stone-200/80 rounded-xl px-3 py-2">
                      <span className="font-semibold text-stone-700">Yönetim Panelleri (/panel, /yonetici)</span>
                      <span className="font-extrabold text-indigo-700">noindex korumalı</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}


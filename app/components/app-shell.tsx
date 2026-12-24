'use client';

import { useSession, signOut } from 'next-auth/react';
import { useRouter, usePathname } from 'next/navigation';
import { useEffect, useState, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import Link from 'next/link';
import Sidebar from './sidebar';
import NotificationBell from './notification-bell';
import QuickNew from './quick-new';
import { Loader2, ChevronDown, LogOut, User, Clock, AlertTriangle, LifeBuoy, X, Sparkles, Wrench } from '@/app/components/icons';
import { useLanguage } from '@/lib/i18n/language-context';

// "Mehmet Yılmaz" → "MY"
const initials = (name?: string | null) =>
  (name ?? '').trim().split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]!.toLocaleUpperCase('tr-TR')).join('');

function UserMenu() {
  const { data: session } = useSession() || {};
  const user = session?.user as any;
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen(o => !o)}
        className="flex items-center gap-2 px-3 py-1.5 rounded-lg hover:bg-ink-100 transition-colors"
      >
        <div className="w-8 h-8 rounded-full bg-brand-700 text-white flex items-center justify-center text-xs font-semibold tracking-wide">
          {initials(user?.name) || <User className="w-4 h-4" />}
        </div>
        <span className="text-sm font-medium text-ink-700 hidden sm:block">{user?.name ?? 'Kullanıcı'}</span>
        <ChevronDown className={`w-4 h-4 text-ink-500 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-1.5 w-56 bg-white rounded-xl shadow-pop border border-ink-200 py-1 z-50">
          <div className="px-4 py-2 border-b border-ink-100">
            <p className="text-sm font-medium text-ink-700 truncate">{user?.name ?? 'Kullanıcı'}</p>
            <p className="text-xs text-ink-400 truncate">{user?.companyName ?? ''}</p>
          </div>
          <button
            onClick={() => signOut({ callbackUrl: '/login' })}
            className="w-full flex items-center gap-2 px-4 py-2 text-sm text-red-600 hover:bg-red-50 transition-colors"
          >
            <LogOut className="w-4 h-4" />
            Çıkış Yap
          </button>
        </div>
      )}
    </div>
  );
}

function DestekLink() {
  const { data: session } = useSession() || {};
  const { t } = useLanguage();
  const user = session?.user as any;
  if (!user || user.role === 'ADMIN') return null;
  return (
    <Link
      href="/destek-merkezi"
      aria-label={t('nav', 'supportCenter')}
      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium text-ink-600 hover:bg-ink-100 transition-colors"
    >
      <LifeBuoy className="w-[18px] h-[18px]" />
      <span className="hidden sm:block">{t('nav', 'supportCenter')}</span>
    </Link>
  );
}

// ── What's New Modal ─────────────────────────────────────────────────────────
const WHATS_NEW_VERSION = 'whats_new_v20260510';
/** Sürüm notunun yayın günü: bundan sonra açılan hesaplara gösterilmez */
const WHATS_NEW_DATE = Date.parse('2026-05-11T00:00:00Z');

const WHATS_NEW_FIXES = [
  'Müşteri bakiyesi, detay sayfasındaki bakiye ile artık aynı değeri gösteriyor.',
  'Faturaya KDV oranı girildiğinde tutar 0 olarak görünüyordu, düzeltildi.',
  'Fatura düzenlenip kaydedilince listenin en altına düşme sorunu giderildi.',
  'Aynı gün içinde birden fazla kayıt varsa en son eklenen artık en üstte görünüyor.',
];

const WHATS_NEW_FEATURES = [
  'Müşteri ve tedarikçiler silindiğinde geçmiş kayıtlar artık kaybolmuyor.',
  'Müşteri ve tedarikçilere kategori atanabiliyor, listede kategoriye göre filtrelenebiliyor.',
  'Satış ekranında listede olmayan bir ürünü anında ekleyip faturaya dahil etme özelliği eklendi.',
  'Satış ekranında ürün ararken yön tuşları ve Enter ile fare kullanmadan işlem yapılabiliyor.',
];

function WhatsNewModal({ onClose }: { onClose: () => void }) {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[9998] flex items-center justify-center p-4"
    >
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose} />
      <motion.div
        initial={{ opacity: 0, scale: 0.93, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 8 }}
        transition={{ type: 'spring', stiffness: 320, damping: 28 }}
        className="relative z-10 bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden border border-ink-200/80"
      >
        {/* Header */}
        <div className="bg-brand-700 px-6 py-5 flex items-center justify-between">
          <div>
            <p className="text-brand-100 text-xs font-medium mb-0.5">10 Mayıs 2026</p>
            <h2 className="text-white font-bold text-lg">Yenilikler & Düzeltmeler</h2>
          </div>
          <button onClick={onClose} className="text-white/70 hover:text-white transition-colors p-1">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[70vh] overflow-y-auto">
          {/* Yeni özellikler */}
          <div>
            <div className="flex items-center gap-2 mb-3">
              <div className="w-6 h-6 rounded-full bg-emerald-100 flex items-center justify-center flex-shrink-0">
                <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
              </div>
              <h3 className="text-sm font-semibold text-ink-800">Yeni Özellikler</h3>
            </div>
            <ul className="space-y-2">
              {WHATS_NEW_FEATURES.map((f, i) => (
                <li key={i} className="flex items-start gap-2.5 text-sm text-ink-600">
                  <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-emerald-500 flex-shrink-0" />
                  {f}
                </li>
              ))}
            </ul>
          </div>

          <div className="border-t border-ink-100" />

          {/* Hata düzeltmeleri */}
          <div>
            <div className="flex items-center gap-2 mb-3">
              <div className="w-6 h-6 rounded-full bg-amber-100 flex items-center justify-center flex-shrink-0">
                <Wrench className="w-3.5 h-3.5 text-amber-600" />
              </div>
              <h3 className="text-sm font-semibold text-ink-800">Hata Düzeltmeleri</h3>
            </div>
            <ul className="space-y-2">
              {WHATS_NEW_FIXES.map((f, i) => (
                <li key={i} className="flex items-start gap-2.5 text-sm text-ink-600">
                  <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-amber-500 flex-shrink-0" />
                  {f}
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="px-6 pb-5">
          <button
            onClick={onClose}
            className="w-full py-2.5 bg-brand-700 hover:bg-brand-800 text-white rounded-xl text-sm font-semibold transition-colors"
          >
            Anladım
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}

const IDLE_MS = 30 * 60 * 1000;     // 30 dakika
const WARN_BEFORE_MS = 60 * 1000;   // son 60 saniyede uyar

function useIdleLogout() {
  const [showWarning, setShowWarning] = useState(false);
  const [countdown, setCountdown] = useState(60);
  const logoutTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const warnTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const countdownRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const reset = useCallback(() => {
    if (logoutTimerRef.current) clearTimeout(logoutTimerRef.current);
    if (warnTimerRef.current) clearTimeout(warnTimerRef.current);
    if (countdownRef.current) clearInterval(countdownRef.current);
    setShowWarning(false);
    setCountdown(60);

    warnTimerRef.current = setTimeout(() => {
      setShowWarning(true);
      let remaining = 60;
      countdownRef.current = setInterval(() => {
        remaining -= 1;
        setCountdown(remaining);
        if (remaining <= 0 && countdownRef.current) clearInterval(countdownRef.current);
      }, 1000);
    }, IDLE_MS - WARN_BEFORE_MS);

    logoutTimerRef.current = setTimeout(() => {
      signOut({ callbackUrl: '/login' });
    }, IDLE_MS);
  }, []);

  useEffect(() => {
    const events = ['mousemove', 'keydown', 'mousedown', 'touchstart', 'scroll'];
    events.forEach(e => window.addEventListener(e, reset, { passive: true }));
    reset();
    return () => {
      if (logoutTimerRef.current) clearTimeout(logoutTimerRef.current);
      if (warnTimerRef.current) clearTimeout(warnTimerRef.current);
      if (countdownRef.current) clearInterval(countdownRef.current);
      events.forEach(e => window.removeEventListener(e, reset));
    };
  }, [reset]);

  return { showWarning, countdown, onContinue: reset };
}

function IdleWarningModal({ countdown, onContinue }: { countdown: number; onContinue: () => void }) {
  const circumference = 2 * Math.PI * 22;
  const progress = countdown / 60;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[9999] flex items-center justify-center p-4"
    >
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="absolute inset-0 bg-black/50 backdrop-blur-sm"
      />
      <motion.div
        initial={{ opacity: 0, scale: 0.92, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 8 }}
        transition={{ type: 'spring', stiffness: 320, damping: 28 }}
        className="relative z-10 bg-white rounded-2xl p-8 max-w-sm w-full shadow-2xl shadow-black/20 border border-ink-200"
      >
        {/* Icon + countdown ring */}
        <div className="flex justify-center mb-5">
          <div className="relative w-16 h-16">
            <svg className="w-16 h-16 -rotate-90" viewBox="0 0 52 52">
              <circle cx="26" cy="26" r="22" fill="none" stroke="#F3EFEA" strokeWidth="3" />
              <circle
                cx="26" cy="26" r="22"
                fill="none"
                stroke={countdown <= 15 ? '#ef4444' : '#f59e0b'}
                strokeWidth="3"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={circumference * (1 - progress)}
                style={{ transition: 'stroke-dashoffset 0.9s linear, stroke 0.3s' }}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <Clock className={`w-5 h-5 mb-0.5 ${countdown <= 15 ? 'text-red-500' : 'text-amber-500'}`} />
              <span className={`text-sm font-bold leading-none ${countdown <= 15 ? 'text-red-600' : 'text-amber-600'}`}>
                {countdown}
              </span>
            </div>
          </div>
        </div>

        {/* Text */}
        <div className="text-center mb-6">
          <div className="flex items-center justify-center gap-1.5 mb-2">
            <AlertTriangle className="w-4 h-4 text-amber-500" />
            <h3 className="text-lg font-semibold text-ink-800">Oturum Kapanmak Üzere</h3>
          </div>
          <p className="text-ink-500 text-sm leading-relaxed">
            {countdown} saniye hareketsizlik nedeniyle oturumunuz otomatik olarak kapatılacak.
          </p>
        </div>

        {/* Buttons */}
        <div className="flex gap-3">
          <button
            onClick={() => signOut({ callbackUrl: '/login' })}
            className="flex-1 py-2.5 rounded-xl border border-ink-200 text-ink-600 hover:bg-ink-50 text-sm font-medium transition-colors"
          >
            Çıkış Yap
          </button>
          <button
            onClick={onContinue}
            className="flex-1 py-2.5 rounded-xl bg-brand-700 hover:bg-brand-800 text-white text-sm font-semibold transition-colors shadow-sm shadow-brand-700/25"
          >
            Devam Et
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}

export default function AppShell({ children }: { children: React.ReactNode }) {
  const { data: session, status } = useSession() || {};
  const router = useRouter();
  const { showWarning, countdown, onContinue } = useIdleLogout();
  const [showWhatsNew, setShowWhatsNew] = useState(false);

  // "Yenilikler" sadece ana sayfada ve bir kez gösterilir; başka bir sayfaya
  // (örn. bağlantıyla açılan bir fatura) gelen kullanıcının işinin önüne geçmez.
  const pathname = usePathname();
  useEffect(() => {
    if (status === 'authenticated' && pathname === '/dashboard') {
      try {
        if (!localStorage.getItem(WHATS_NEW_VERSION)) {
          // Sürüm notu yalnız o sürümden önce açılmış hesaplara: yeni hesap eski "düzeltmeler" listesini görmez
          fetch('/api/company').then(r => r.json()).then(c => {
            const created = c?.createdAt ? new Date(c.createdAt).getTime() : 0;
            if (created && created > WHATS_NEW_DATE) { try { localStorage.setItem(WHATS_NEW_VERSION, '1'); } catch {} return; }
            setShowWhatsNew(true);
          }).catch(() => setShowWhatsNew(true));
        }
      } catch {}
    }
  }, [status, pathname]);

  const closeWhatsNew = () => {
    try { localStorage.setItem(WHATS_NEW_VERSION, '1'); } catch {}
    setShowWhatsNew(false);
  };

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.replace('/login');
    }
  }, [status, router]);

  if (status === 'loading') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-ink-50">
        <Loader2 className="w-8 h-8 animate-spin text-brand-700" />
      </div>
    );
  }

  if (!session) return null;

  return (
    <div className="flex h-screen overflow-hidden bg-ink-50">
      <AnimatePresence>
        {showWhatsNew && <WhatsNewModal onClose={closeWhatsNew} />}
        {showWarning && (
          <IdleWarningModal countdown={countdown} onContinue={onContinue} />
        )}
      </AnimatePresence>
      <Sidebar />
      <main className="flex-1 overflow-y-auto">
        <div className="sticky top-0 z-30 bg-ink-50/85 backdrop-blur-md border-b border-ink-200/70">
          <div className="max-w-[1920px] mx-auto px-4 md:px-6 lg:px-8 2xl:px-10 h-14 flex items-center justify-end gap-2">
            <QuickNew />
            <DestekLink />
            <NotificationBell />
            <UserMenu />
          </div>
        </div>
        <div className="max-w-[1920px] mx-auto p-4 pb-20 md:p-6 lg:p-8 lg:pb-8 2xl:px-10">
          {children}
        </div>
      </main>
    </div>
  );
}

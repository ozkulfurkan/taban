import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { companyProfile } from '@shared/company-profile';
import { api, setAuthToken, setUnauthorizedHandler } from './api';
import { registerForPush, unregisterPush } from './push';
import { TOKEN_KEY, getItem, removeItem, setItem } from './storage';

export type StaffUser = {
  id: string; name: string | null; email: string; type: 'staff';
  role: 'ADMIN' | 'COMPANY_OWNER' | 'EDITOR' | 'VIEWER'; companyName: string | null;
  companyType?: string; allowedPages: string[]; language: string; currency: string;
  /** B-4: firmanın kapattığı modüller (menü/kutucuk gizlenir; erişim kapanmaz) */
  disabledModules?: string[];
};
export type PortalUser = { id: string; name: string | null; email: string; type: 'portal'; portalType: 'CUSTOMER' | 'SUBCONTRACTOR' };
export type User = StaffUser | PortalUser;

type AuthState = {
  ready: boolean;
  user: User | null;
  /** Portal: aynı e-posta birden fazla firmadaysa CHOOSE_ACCOUNT hatası (data.accounts) gelir, accountId ile tekrar çağrılır */
  signIn: (email: string, password: string, kind: 'staff' | 'portal', accountId?: string) => Promise<void>;
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
  /** Kendi şifresini değiştirir; sunucunun verdiği yeni token saklanır (oturum düşmez) */
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
};

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);

  // Çıkış sırasında bildirim kaydı silinirken 401 gelirse çıkış yeniden tetiklenmesin
  const signingOut = useRef(false);
  const signOut = useCallback(async () => {
    if (signingOut.current) return;
    signingOut.current = true;
    try {
      await unregisterPush(); // oturum anahtarı silinmeden: bu cihaz artık bu hesaba bildirim almaz
      setAuthToken(null);
      setUser(null);
      await removeItem(TOKEN_KEY);
    } finally {
      signingOut.current = false;
    }
  }, []);

  // Oturum açılınca (girişte ya da kayıtlı oturumla açılışta) bu cihazı bildirimler için kaydet
  const userId = user?.id;
  useEffect(() => {
    if (userId) void registerForPush();
  }, [userId]);

  const refresh = useCallback(async () => {
    const r = await api<{ user: User }>('/api/mobile/auth/me');
    setUser(r.user);
  }, []);

  // Açılışta kayıtlı oturumu yükle ve sunucuda hâlâ geçerli olduğunu doğrula
  useEffect(() => {
    setUnauthorizedHandler(() => { void signOut(); });
    (async () => {
      try {
        const saved = await getItem(TOKEN_KEY);
        if (saved) {
          setAuthToken(saved);
          try {
            await refresh();
          } catch (e: any) {
            // Bağlantı yoksa oturumu silme; sadece 401'de çıkış yapılır (api.ts)
            if (e?.status === 401) await signOut();
          }
        }
      } finally {
        setReady(true);
      }
    })();
    return () => setUnauthorizedHandler(null);
  }, [refresh, signOut]);

  const signIn = useCallback(async (email: string, password: string, kind: 'staff' | 'portal', accountId?: string) => {
    const r = await api<{ token: string; user: User }>('/api/mobile/auth/login', {
      method: 'POST',
      body: { email: email.trim(), password, kind, ...(accountId ? { accountId } : {}) },
    });
    await setItem(TOKEN_KEY, r.token);
    setAuthToken(r.token);
    setUser(r.user);
  }, []);

  const changePassword = useCallback(async (currentPassword: string, newPassword: string) => {
    const r = await api<{ ok: true; token?: string }>('/api/account/password', { method: 'POST', body: { currentPassword, newPassword } });
    if (r.token) {
      await setItem(TOKEN_KEY, r.token);
      setAuthToken(r.token);
    } else {
      await signOut(); // yeni token alınamadıysa yeni şifreyle tekrar giriş
    }
  }, [signOut]);

  const value = useMemo(() => ({ ready, user, signIn, signOut, refresh, changePassword }), [ready, user, signIn, signOut, refresh, changePassword]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth AuthProvider içinde kullanılmalı');
  return v;
}

/** Firma kullanıcısı kayıt ekleyip değiştirebilir mi (görüntüleyici yalnızca okur) */
export function useCanWrite() {
  const { user } = useAuth();
  return user?.type === 'staff' && user.role !== 'VIEWER';
}

/** Web'deki sayfa izinleriyle aynı: sahip/yönetici her şeyi, diğerleri izin verilen sayfaları görür */
export function useCanSee(page: string) {
  const { user } = useAuth();
  if (user?.type !== 'staff') return false;
  if (user.role === 'ADMIN' || user.role === 'COMPANY_OWNER') return true;
  return (user.allowedPages ?? []).includes(page);
}

// Kısıtlı profil (usta, nakliyeci): web lib/access.ts RESTRICTED_KEYS ile aynı. Bu kullanıcılar yalnız kendi ekranlarını görür.
const RESTRICTED_KEYS = ['orders-view', 'material-orders', 'sevkiyat', 'accountant'];

/** Siparişler ekranında ne görülür / yapılır (web lib/access.ts canEditOrders ve kısıtlı profil kurallarıyla aynı) */
export function useOrderAccess() {
  const { user } = useAuth();
  if (user?.type !== 'staff') return { restricted: false, incoming: false, edit: false, outgoing: false, newMaterialOrder: false };
  const full = user.role === 'ADMIN' || user.role === 'COMPANY_OWNER';
  const pages = user.allowedPages ?? [];
  const restricted = !full && pages.length > 0 && pages.every(p => RESTRICTED_KEYS.includes(p));
  const writer = user.role !== 'VIEWER';
  const orders = full || pages.includes('orders');
  const material = pages.includes('material-orders');
  return {
    /** Usta / nakliyeci: panelde yalnız izinli kutucuklar */
    restricted,
    /** Gelen siparişleri görür (tam ya da salt okunur) */
    incoming: orders || pages.includes('orders-view'),
    /** Gelen siparişte durum, onay, sevkiyat, iptal ve yeni sipariş */
    edit: orders && writer,
    /** Verilen (tedarikçiye) siparişler */
    outgoing: !restricted || material,
    /** "Yeni hammadde siparişi" (bağlı tedarikçi seçerek) */
    newMaterialOrder: writer && (full || material || orders),
  };
}

/** Silme yalnızca firma sahibi/yöneticide (web ile aynı: düzenleyici silemez) */
export function useCanDelete() {
  const { user } = useAuth();
  return user?.type === 'staff' && (user.role === 'ADMIN' || user.role === 'COMPANY_OWNER');
}

/** B-4: modül firmada kapalı mı (kapalıysa kutucuk ve sekme gizlenir) */
export function useModuleOff() {
  const { user } = useAuth();
  const off = user?.type === 'staff' ? user.disabledModules ?? [] : [];
  return (key: string) => off.includes(key);
}

/** Firma tipine göre birimler, reçete, beden ve terimler (tip yoksa taban üreticisi) */
export function useProfile() {
  const { user } = useAuth();
  return companyProfile(user?.type === 'staff' ? user.companyType : null);
}

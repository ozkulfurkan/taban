import { NextRequest, NextResponse } from 'next/server';
import { authorizeStaff, authorizePortalCustomer } from '@/lib/auth-options';
import { issueMobileToken } from '@/lib/mobile-token';
import { prisma } from '@/lib/prisma';
import { ChooseAccountError } from '@/lib/portal-login';

// Mobil giriş: web girişiyle aynı doğrulama (deneme sınırı, e-posta doğrulaması, portal ayrımı).
// Dönen token "Authorization: Bearer" başlığıyla kullanılır.

const ERRORS: Record<string, [number, string]> = {
  INVALID_CREDENTIALS: [401, 'E-posta veya şifre hatalı'],
  TOO_MANY_ATTEMPTS: [429, 'Çok fazla hatalı deneme. 15 dakika sonra tekrar deneyin.'],
  EMAIL_NOT_VERIFIED: [403, 'E-posta adresiniz doğrulanmamış. Gelen kutunuza doğrulama bağlantısı gönderdik.'],
  ACCOUNT_INACTIVE: [403, 'Hesabınız pasif. Firma ile iletişime geçin.'],
  COMPANY_DELETION_PENDING: [403, 'Firma hesabı silinme sürecinde olduğu için giriş yapılamıyor. Firma sahibiyle iletişime geçin.'],
};

const fail = (code: string) => {
  const [status, error] = ERRORS[code] ?? [401, ERRORS.INVALID_CREDENTIALS[1]];
  return NextResponse.json({ error, code }, { status });
};

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const email = typeof body.email === 'string' ? body.email.trim() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const kind = body.kind === 'portal' ? 'portal' : 'staff';
  if (!email || !password) return NextResponse.json({ error: 'E-posta ve şifre gerekli' }, { status: 400 });

  // Portal: aynı e-posta birden fazla firmada hesapsa önce firma seçilir (accountId ile tekrar istenir)
  const accountId = typeof body.accountId === 'string' && body.accountId ? body.accountId : '';
  let user: any;
  try {
    const authorize = kind === 'portal' ? authorizePortalCustomer : authorizeStaff;
    user = await authorize({ email, password, ...(kind === 'portal' && accountId ? { accountId } : {}) }, { headers: Object.fromEntries(req.headers) });
  } catch (e) {
    if (e instanceof ChooseAccountError) {
      return NextResponse.json({ error: 'Hangi firmanın portalına girmek istediğinizi seçin', code: 'CHOOSE_ACCOUNT', accounts: e.accounts }, { status: 409 });
    }
    return fail((e as Error).message);
  }
  if (!user) return fail('INVALID_CREDENTIALS');

  const { jwt, token, expiresAt } = await issueMobileToken(user);
  // B-4: kapatılan modüller (girişte token'a henüz yazılmaz; /me her açılışta günceller)
  if (token.type !== 'portal' && token.companyId) {
    const company = await prisma.company.findUnique({ where: { id: token.companyId as string }, select: { disabledModules: true } });
    token.disabledModules = company?.disabledModules ?? [];
  }

  return NextResponse.json({
    token: jwt,
    expiresAt,
    user: publicUser(token),
  }, { headers: { 'Cache-Control': 'no-store' } });
}

function publicUser(t: any) {
  if (t.type === 'portal') {
    return { id: t.sub, name: t.name, email: t.email, type: 'portal', portalType: t.portalType ?? 'CUSTOMER' };
  }
  return {
    id: t.sub, name: t.name, email: t.email, type: 'staff', role: t.role,
    companyName: t.companyName ?? null, companyType: t.companyType, allowedPages: t.allowedPages ?? [],
    language: t.language ?? 'tr', currency: t.currency ?? 'TRY', disabledModules: t.disabledModules ?? [],
  };
}

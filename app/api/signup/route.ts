export const dynamic = "force-dynamic";

import { APP_STORE_URL } from '@/lib/app-links';
import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { findUserByEmail, normalizeEmail } from '@/lib/user-email';
import { prisma } from '@/lib/prisma';
import { dateToDay, rateOn } from '@/lib/exchange-rates';
import { sendMail } from '@/lib/mail';
import { rateLimit, getRateLimitKey } from '@/lib/rate-limit';
import { passwordError } from '@/lib/password';
import { companyProfile, isCompanyType } from '@/lib/company-profile';

export async function POST(req: NextRequest) {
  const rl = rateLimit(getRateLimitKey(req, 'signup'), { limit: 5, windowMs: 60_000 });
  if (!rl.ok) {
    return NextResponse.json(
      { error: `Çok fazla istek. ${rl.retryAfter} saniye sonra tekrar deneyin.` },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfter) } }
    );
  }

  try {
    const body = await req.json();
    const { email: rawEmail, password, name, companyName, companyType } = body ?? {};
    // Yeni kayıtlar küçük harfle saklanır; aynı adres farklı harf büyüklüğüyle ikinci kez kaydedilemez
    const email = normalizeEmail(rawEmail);

    if (!email || !password) {
      return NextResponse.json({ error: 'E-posta ve şifre zorunludur' }, { status: 400 });
    }
    // Ad ve firma adı en fazla 120 karakter (test raporu H-12)
    if ((typeof name === 'string' && name.trim().length > 120) || (typeof companyName === 'string' && companyName.trim().length > 120)) {
      return NextResponse.json({ error: 'Ad ve firma adı en fazla 120 karakter olabilir' }, { status: 400 });
    }
    // Tip gönderilmezse (eski istemci) taban üreticisi; tanınmayan tip kabul edilmez
    if (companyType != null && !isCompanyType(companyType)) {
      return NextResponse.json({ error: 'Geçersiz firma tipi' }, { status: 400 });
    }
    const profile = companyProfile(companyType);
    const pwErr = passwordError(password, { email });
    if (pwErr) return NextResponse.json({ error: pwErr }, { status: 400 });

    const existing = await findUserByEmail(email);
    if (existing) {
      return NextResponse.json({ error: 'Bu e-posta adresiyle kayıtlı bir hesap zaten var. Giriş yapmayı deneyin.' }, { status: 400 });
    }

    const hashedPassword = await bcrypt.hash(password, 12);

    const trialEnd = new Date();
    trialEnd.setFullYear(trialEnd.getFullYear() + 1);

    // Kur günlük görevle güncellenir; ilk gün 1 USD = 1 TL kalmasın diye son bilinen kurla başlar
    const today = dateToDay(new Date());
    const [usdToTry, eurToTry] = await Promise.all([rateOn('USD', today), rateOn('EUR', today)]);

    const company = await prisma.company.create({
      data: {
        ...(usdToTry ? { usdToTry } : {}),
        ...(eurToTry ? { eurToTry } : {}),
        name: companyName || `${name || email}'s Company`,
        subscriptionStatus: 'TRIAL',
        trialEndsAt: trialEnd,
        companyType: profile.type,
        disabledModules: [...profile.disabledModules],
      },
    });

    const emailVerifyToken = crypto.randomBytes(32).toString('hex');

    const user = await prisma.user.create({
      data: {
        email,
        password: hashedPassword,
        name: name || email?.split?.('@')?.[0] || 'User',
        role: 'COMPANY_OWNER',
        // Yeni hesap TL ile başlar (tutar gösterimi ve maliyet hesaplama); Ayarlar'dan değiştirilebilir
        currency: 'TRY',
        companyId: company.id,
        emailVerified: false,
        emailVerifyToken,
      },
    });

    // Create 3 default kasa accounts
    await prisma.account.createMany({
      data: [
        { companyId: company.id, name: 'TL Kasa', type: 'Kasa', currency: 'TRY', balance: 0, color: '#10B981' },
        { companyId: company.id, name: 'Dolar Kasa', type: 'Kasa', currency: 'USD', balance: 0, color: '#8A2438' },
        { companyId: company.id, name: 'Euro Kasa', type: 'Kasa', currency: 'EUR', balance: 0, color: '#A8455A' },
      ],
    });

    // E-postadaki bağlantı istek başlığından değil, sabit adresten üretilir (başlık sahteciliğine karşı)
    const baseUrl = process.env.NEXTAUTH_URL || 'http://localhost:3000';
    const verifyUrl = `${baseUrl}/api/auth/verify-email?token=${emailVerifyToken}`;
    try {
      await sendMail({
        to: user.email,
        subject: 'SoleCost - E-posta adresinizi doğrulayın',
        html: `
          <p>Merhaba ${user.name ?? user.email},</p>
          <p>Hesabınız oluşturuldu. Giriş yapabilmek için e-posta adresinizi doğrulamanız gerekmektedir.</p>
          <p><a href="${verifyUrl}" style="background:#6B1A2C;color:#fff;padding:10px 20px;border-radius:6px;text-decoration:none;display:inline-block;">E-postamı Doğrula</a></p>
          <p>Butona tıklayamıyorsanız şu bağlantıyı kopyalayın: ${verifyUrl}</p>
          <p>iPhone uygulaması: <a href="${APP_STORE_URL}">App Store'dan indirin</a> (aynı e-posta ve şifreyle giriş yapın).</p>
          <p>Bu e-posta, SoleCost hesabınız için otomatik olarak gönderildi.</p>
        `,
        text: `Merhaba ${user.name ?? user.email},\n\nHesabınızı doğrulamak için şu bağlantıya tıklayın:\n${verifyUrl}`,
      });
    } catch (emailError) {
      console.error('Signup email failed:', emailError);
    }

    return NextResponse.json({ id: user.id, email: user.email }, { status: 201 });
  } catch (error: any) {
    console.error('Signup error:', error);
    return NextResponse.json({ error: error?.message ?? 'Internal error' }, { status: 500 });
  }
}

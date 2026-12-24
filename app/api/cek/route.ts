import { NextRequest, NextResponse } from 'next/server';
import { duplicateGuarded } from '@/lib/request-dedup';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { prisma } from '@/lib/prisma';
import { parseDocDate, parseDateInput } from '@/lib/time';
import { logAction, getIp } from '@/lib/audit-logger';
import { rejectForeignRefs } from '@/lib/tenant';
import { bearerToken } from '@/lib/mobile-auth';
import { parseKurTakip } from '@/lib/cek-kur';
import { rateOn } from '@/lib/exchange-rates';

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const user = session.user as any;

  const { searchParams } = new URL(req.url);
  const durum = searchParams.get('durum');
  const customerId = searchParams.get('customerId');
  const supplierId = searchParams.get('supplierId');
  const page = parseInt(searchParams.get('page') || '1');
  const limit = 50;

  const where: any = { companyId: user.companyId };
  if (durum) where.durum = durum;
  if (customerId) where.customerId = customerId;
  if (supplierId) where.supplierId = supplierId;
  // Kur takipli çekler: durumdan bağımsız (tedarikçiye verilse, tahsil edilse de listelenir)
  if (searchParams.get('kurTakip') === '1') where.kurTakip = true;
  // Arama: borçlu, çek sahibi, seri no, banka, açıklama
  const q = (searchParams.get('q') || '').trim().slice(0, 100);
  if (q) {
    where.OR = ['borclu', 'cekSahibi', 'seriNo', 'bankasi', 'aciklama'].map(f => ({ [f]: { contains: q, mode: 'insensitive' } }));
  }
  // Makbuz kesilecek çekler: faturalı, makbuzu kesilmemiş, iptal edilmemiş
  if (searchParams.get('makbuz') === 'bekleyen') {
    where.faturali = true;
    where.makbuzKesildi = false;
    if (!durum) where.durum = { not: 'IPTAL' };
  }
  // Hızlı vade filtreleri: sadece tahsil bekleyen (portföy / bankada) çekler
  const vade = searchParams.get('vade');
  if (vade === 'overdue' || vade === 'week') {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const weekEnd = new Date(today.getTime() + 8 * 86400000);
    if (!durum) where.durum = { in: ['PORTFOY', 'BANKAYA_VERILDI'] };
    where.vadesi = vade === 'overdue' ? { lt: today } : { gte: today, lt: weekEnd };
  }

  const all = searchParams.get('all') === 'true';

  const SORT_FIELDS: Record<string, boolean> = {
    vadesi: true, borclu: true, cekSahibi: true, tutar: true, bankasi: true,
    seriNo: true, islemTarihi: true, durum: true,
  };
  const sortBy = SORT_FIELDS[searchParams.get('sortBy') || ''] ? searchParams.get('sortBy')! : 'vadesi';
  const sortDir = searchParams.get('sortDir') === 'desc' ? 'desc' : 'asc';

  const [cekler, total, stats] = await Promise.all([
    prisma.cek.findMany({
      where,
      include: {
        customer: { select: { id: true, name: true } },
        supplier: { select: { id: true, name: true } },
        bankAccount: { select: { id: true, name: true, currency: true } },
      },
      orderBy: { [sortBy]: sortDir },
      ...(all ? {} : { skip: (page - 1) * limit, take: limit }),
    }),
    prisma.cek.count({ where }),
    prisma.cek.findMany({ where, select: { tutar: true, vadesi: true, currency: true } }),
  ]);

  const totalTutar = stats.reduce((s, c) => s + c.tutar, 0);
  let avgVadeMs: number | null = null;
  if (totalTutar > 0) {
    avgVadeMs = stats.reduce((s, c) => s + c.tutar * new Date(c.vadesi).getTime(), 0) / totalTutar;
  }

  // Döviz bazında toplam ve ortalama vade (farklı dövizler birbirine eklenmez)
  const byCur = new Map<string, { currency: string; count: number; total: number; w: number }>();
  for (const c of stats) {
    const e = byCur.get(c.currency) ?? { currency: c.currency, count: 0, total: 0, w: 0 };
    e.count += 1; e.total += c.tutar; e.w += c.tutar * new Date(c.vadesi).getTime();
    byCur.set(c.currency, e);
  }
  const totals = Array.from(byCur.values())
    .sort((a, b) => a.currency.localeCompare(b.currency))
    .map(e => ({ currency: e.currency, count: e.count, total: Math.round(e.total * 100) / 100, avgVadeMs: e.total > 0 ? e.w / e.total : null }));

  // Kur takipli sekmesi: döviz bazında TL toplamı ve alış kuruyla döviz karşılığı (iptaller hariç)
  let kurTotals: { doviz: string; count: number; tutar: number; dovizTutar: number }[] | undefined;
  if (where.kurTakip) {
    const ks = await prisma.cek.findMany({
      where: { ...where, durum: where.durum ?? { not: 'IPTAL' } },
      select: { tutar: true, kurDoviz: true, kurAlisKuru: true },
    });
    const m = new Map<string, { doviz: string; count: number; tutar: number; dovizTutar: number }>();
    for (const k of ks) {
      if (!k.kurDoviz || !k.kurAlisKuru) continue;
      const e = m.get(k.kurDoviz) ?? { doviz: k.kurDoviz, count: 0, tutar: 0, dovizTutar: 0 };
      e.count += 1; e.tutar += k.tutar; e.dovizTutar += k.tutar / k.kurAlisKuru;
      m.set(k.kurDoviz, e);
    }
    kurTotals = Array.from(m.values()).sort((a, b) => a.doviz.localeCompare(b.doviz))
      .map(e => ({ ...e, tutar: Math.round(e.tutar * 100) / 100, dovizTutar: Math.round(e.dovizTutar * 100) / 100 }));
  }

  return NextResponse.json({ cekler, total, page, pages: Math.ceil(total / limit), totalTutar, avgVadeMs, totals, kurTotals });
}

async function create(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const user = session.user as any;

  const body = await req.json();
  const { customerId, supplierId, borclu, islem, aciklama, islemTarihi, vadesi, tutar, currency, seriNo, bankasi, customerAmount, customerCurrency } = body;
  const cekSahibi = typeof body.cekSahibi === 'string' ? body.cekSahibi.trim().slice(0, 200) : '';
  // Müşteriden alınan çekte asıl sahip zorunlu. Eski mobil sürümler alanı göndermez: onlarda boş kalabilir
  if (!supplierId && !cekSahibi && !bearerToken(req.headers.get('authorization'))) {
    return NextResponse.json({ error: 'Çek sahibini girin' }, { status: 400 });
  }
  const foreign = await rejectForeignRefs(user.companyId, { customer: customerId, supplier: supplierId });
  if (foreign) return foreign;

  // Kur takibi: yalnız müşteriden alınan TL çekte; kur boşsa çekin alındığı günün kuru
  const kur = parseKurTakip(supplierId ? {} : body, currency || 'TRY');
  if (!kur.ok) return NextResponse.json({ error: kur.error }, { status: 400 });
  const islemAt = parseDocDate(islemTarihi) ?? new Date();
  if (kur.value.kurTakip && kur.value.kurAlisKuru == null) {
    kur.value.kurAlisKuru = await rateOn(kur.value.kurDoviz!, islemAt.toISOString().slice(0, 10)).catch(() => null);
    if (!kur.value.kurAlisKuru) return NextResponse.json({ error: 'Alış kurunu girin' }, { status: 400 });
  }

  const cek = await (prisma.cek.create as any)({
    data: {
      companyId: user.companyId,
      customerId: customerId || null,
      supplierId: supplierId || null,
      borclu,
      cekSahibi: cekSahibi || null,
      faturali: !supplierId && body.faturali === true,
      islem: islem || 'Müşteriden Alınan Çek Kaydı',
      aciklama: aciklama || null,
      islemTarihi: islemAt,
      vadesi: parseDateInput(vadesi) ?? new Date(),
      tutar: parseFloat(tutar),
      currency: currency || 'TRY',
      customerAmount: customerAmount != null ? parseFloat(customerAmount) : null,
      customerCurrency: customerCurrency || null,
      seriNo: seriNo || null,
      bankasi: bankasi || null,
      ...kur.value,
    },
  });

  await logAction({
    companyId: user.companyId,
    userId: user.id,
    userName: user.name,
    action: 'CREATE',
    entity: 'Cek',
    entityId: (cek as any).id,
    detail: `Çek kaydedildi — ${borclu} ${tutar} ${currency || 'TRY'}`,
    meta: { tutar, currency, borclu, cekSahibi: cekSahibi || null, seriNo, ...(kur.value.kurTakip ? kur.value : {}) },
    ip: getIp(req),
  });
  return NextResponse.json(cek, { status: 201 });
}

// Mükerrer kayıt koruması: aynı içerikli istek kısa süre içinde ikinci kez işlenmez (çift tıklama, iki sekme)
export const POST = duplicateGuarded('cek', create);

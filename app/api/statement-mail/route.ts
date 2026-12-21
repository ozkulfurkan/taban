import { NextRequest, NextResponse } from 'next/server';
import { loadCustomerStatement, loadSupplierStatement, statementRange } from '@/lib/statement';
import { buildCustomerRows, buildSupplierRows } from '@/lib/statement-rows';
import { statementPdfDoc, statementPdfName } from '@/lib/statement-export';
import { companyContact, docMailUser, partyEmail, sendDocMail } from '@/lib/doc-mail';
import { formatDate } from '@/lib/time';

export const dynamic = 'force-dynamic';

const money = (n: number, c: string) => `${n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${c}`;

// Hesap ekstresini carinin kayıtlı e-posta adresine PDF ekiyle gönderir.
// { customerId | supplierId, from, to } — aralık ekstre ekranındakiyle aynıdır.
export async function POST(req: NextRequest) {
  const user = await docMailUser();
  if (user instanceof NextResponse) return user;
  const body = await req.json().catch(() => ({}));
  const customerId = typeof body.customerId === 'string' ? body.customerId : null;
  const supplierId = !customerId && typeof body.supplierId === 'string' ? body.supplierId : null;
  if (!customerId && !supplierId) return NextResponse.json({ error: 'Cari seçilmedi' }, { status: 400 });
  const { from, to } = statementRange(typeof body.from === 'string' ? body.from : null, typeof body.to === 'string' ? body.to : null);

  const raw = customerId
    ? await loadCustomerStatement(user.companyId, customerId, from, to)
    : await loadSupplierStatement(user.companyId, supplierId!, from, to, { items: false });
  if (!raw) return NextResponse.json({ error: 'Cari bulunamadı' }, { status: 404 });
  const party = 'customer' in raw ? raw.customer : (raw as any).supplier as { id: string; name: string; currency: string; email: string | null };
  const to_ = partyEmail(party.email);
  if (to_ instanceof NextResponse) return to_;

  // Ekranla aynı satırlar: veri JSON'dan geçirilir (tarihler metin olur)
  const data = JSON.parse(JSON.stringify(raw));
  const result = customerId ? buildCustomerRows(data) : buildSupplierRows(data);
  const cur = party.currency || 'TRY';
  const company = await companyContact(user.companyId, user);
  const fromStr = from.toISOString().slice(0, 10), toStr = to.toISOString().slice(0, 10);
  const doc = await statementPdfDoc({
    ...result, partyName: party.name, currency: cur, from: fromStr, to: toStr,
    detailed: !!customerId, color: customerId ? [37, 99, 235] : [13, 148, 136],
    company: { name: company.name, phone: company.phone, address: company.address },
  });
  const pdf = Buffer.from(doc.output('arraybuffer'));

  return sendDocMail({
    req, user, to: to_, pdf, filename: statementPdfName(party.name),
    entity: customerId ? 'Customer' : 'Supplier', entityId: party.id,
    mail: {
      company, partyName: party.name, title: 'Hesap Ekstresi',
      subtitle: `${formatDate(from)} – ${formatDate(to)}`,
      summary: [
        ['Dönem', `${formatDate(from)} – ${formatDate(to)}`],
        ['Toplam Borç', money(result.totalBorc, cur)],
        ['Toplam Alacak', money(result.totalAlacak, cur)],
        ['Bakiye', money(result.lastBalance, cur), true],
      ],
    },
  });
}

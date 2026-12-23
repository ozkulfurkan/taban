import { NextRequest, NextResponse } from 'next/server';
import { companyContact, docMailUser, partyEmail, safeFilename, sendDocMail } from '@/lib/doc-mail';
import { loadProformaDoc } from '@/lib/proforma-save';
import { proformaPdf } from '@/lib/proforma-pdf';
import { PROFORMA_TEXT, proformaLang } from '@/lib/proforma';
import { formatDate } from '@/lib/time';

export const dynamic = 'force-dynamic';

// Proformayı müşterinin kayıtlı e-posta adresine, belgenin dilindeki PDF ekiyle gönderir
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const user = await docMailUser();
  if (user instanceof NextResponse) return user;
  const d = await loadProformaDoc(user.companyId, params.id);
  if (!d) return NextResponse.json({ error: 'Proforma bulunamadı' }, { status: 404 });
  const p = d.proforma;
  const to = partyEmail(p.customer.email);
  if (to instanceof NextResponse) return to;
  const lang = proformaLang(p.language), en = lang === 'en', t = PROFORMA_TEXT[lang];
  const day = (x: Date) => formatDate(x, en ? 'en-GB' : 'tr-TR');
  const pdf = await proformaPdf({ ...d, lang });
  return sendDocMail({
    req, user, to, pdf, filename: `${safeFilename(p.no)}.pdf`, entity: 'Proforma', entityId: p.id,
    mail: {
      company: await companyContact(user.companyId, user), partyName: p.customer.name, title: en ? 'Proforma Invoice' : 'Proforma Fatura', subtitle: p.no, lang,
      summary: [
        [t.no, p.no],
        [t.date, day(p.date)],
        ...(p.validUntil ? [[t.validUntil, day(p.validUntil)] as [string, string]] : []),
        [en ? 'Total' : 'Toplam', `${p.total.toLocaleString(en ? 'en-US' : 'tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${p.currency}`, true],
      ],
    },
  });
}

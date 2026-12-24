export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { getIp, logAction } from '@/lib/audit-logger';
import { getSupportNotifySetting, parseEmails, setSupportNotifyEmails, SUPPORT_NOTIFY_MAX } from '@/lib/support-notify';

// Destek Yönetimi: yeni talep bildirim adresleri (yalnız platform yöneticisi)
async function admin() {
  const session = await getServerSession(authOptions);
  const user = session?.user as any;
  if (!user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  if (user.role !== 'ADMIN') return NextResponse.json({ error: 'Bu işlem için yetkiniz yok.' }, { status: 403 });
  return user;
}

export async function GET() {
  const user = await admin();
  if (user instanceof NextResponse) return user;
  return NextResponse.json(await getSupportNotifySetting());
}

export async function PUT(req: NextRequest) {
  const user = await admin();
  if (user instanceof NextResponse) return user;
  const body = await req.json().catch(() => ({}));
  const { emails, invalid, tooMany } = parseEmails(typeof body.emails === 'string' || Array.isArray(body.emails) ? body.emails : '');
  if (invalid.length) return NextResponse.json({ error: `Geçersiz adres: ${invalid.join(', ')}` }, { status: 400 });
  if (tooMany) return NextResponse.json({ error: `En çok ${SUPPORT_NOTIFY_MAX} adres girilebilir` }, { status: 400 });

  await setSupportNotifyEmails(emails, user.name ?? user.email ?? null);
  if (user.companyId) {
    await logAction({
      companyId: user.companyId, userId: user.id, userName: user.name, action: 'UPDATE', entity: 'SupportSettings',
      detail: emails.length ? `Destek bildirim adresleri: ${emails.join(', ')}` : 'Destek bildirimi kapatıldı', ip: getIp(req),
    });
  }
  return NextResponse.json(await getSupportNotifySetting());
}

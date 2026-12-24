import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { prisma } from '@/lib/prisma';
import { contentDisposition } from '@/lib/safe-download';

type Params = { params: { id: string; docId: string } };

export async function GET(req: NextRequest, { params }: Params) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const user = session.user as any;

  const doc = await (prisma.personnelDocument as any).findFirst({
    where: { id: params.docId, employeeId: params.id, companyId: user.companyId },
  });
  if (!doc) return NextResponse.json({ error: 'Kayıt bulunamadı.' }, { status: 404 });

  return new NextResponse(doc.data, {
    headers: {
      'Content-Type': doc.mimeType || 'application/octet-stream',
      'Content-Disposition': contentDisposition('attachment', doc.name),
      'X-Content-Type-Options': 'nosniff',
      'Content-Length': String(doc.size),
    },
  });
}

export async function DELETE(req: NextRequest, { params }: Params) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const user = session.user as any;

  const doc = await (prisma.personnelDocument as any).findFirst({
    where: { id: params.docId, employeeId: params.id, companyId: user.companyId },
  });
  if (!doc) return NextResponse.json({ error: 'Kayıt bulunamadı.' }, { status: 404 });

  await (prisma.personnelDocument as any).delete({ where: { id: params.docId } });
  return NextResponse.json({ ok: true });
}

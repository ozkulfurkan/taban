import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { prisma } from '@/lib/prisma';

// Mobil uygulama açılışında oturumun hâlâ geçerli olduğunu ve güncel rolü öğrenir.
// Rol, firma veya izin değişmişse oturum düşer ve 401 döner.
export async function GET() {
  const session = await getServerSession(authOptions);
  const u = session?.user as any;
  if (!u) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  // Dil oturumda giriş anındaki değeriyle durur; ayarlardan değişince güncel hâli okunur
  const saved = u.type === 'portal' ? null : await prisma.user.findUnique({ where: { id: u.id }, select: { language: true } });
  const user = u.type === 'portal'
    ? { id: u.id, name: u.name, email: u.email, type: 'portal', portalType: u.portalType ?? 'CUSTOMER' }
    : {
        id: u.id, name: u.name, email: u.email, type: 'staff', role: u.role, companyName: u.companyName ?? null,
        companyType: u.companyType, allowedPages: u.allowedPages ?? [], language: saved?.language ?? u.language ?? 'tr', currency: u.currency ?? 'TRY',
        disabledModules: u.disabledModules ?? [],
      };
  return NextResponse.json({ user }, { headers: { 'Cache-Control': 'no-store' } });
}

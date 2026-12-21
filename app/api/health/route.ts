// Sağlık kontrolü: uptime takibi (UptimeRobot) ve yedek sunucu (Render) için. Oturum istemez, gizli bilgi döndürmez.
// 200: uygulama ve veritabanı çalışıyor · 503: veritabanına ulaşılamıyor.
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' };
const DB_TIMEOUT_MS = 5000;

export async function GET() {
  const started = Date.now();
  let db: 'ok' | 'down' = 'ok';
  try {
    await Promise.race([
      prisma.$queryRaw`SELECT 1`,
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), DB_TIMEOUT_MS)),
    ]);
  } catch {
    db = 'down';
  }
  const body = {
    ok: db === 'ok',
    db,
    // Hangi altyapıda çalıştığı (Vercel / yedek sunucu); adres ya da sürüm bilgisi verilmez
    host: process.env.VERCEL ? 'vercel' : process.env.RENDER ? 'render' : 'other',
    ms: Date.now() - started,
    time: new Date().toISOString(),
  };
  return NextResponse.json(body, { status: db === 'ok' ? 200 : 503, headers: NO_STORE });
}

export const HEAD = async () => {
  const r = await GET();
  return new NextResponse(null, { status: r.status, headers: NO_STORE });
};

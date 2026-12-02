// Kullanıcı e-postası harf büyüklüğünden bağımsız eşleşir. Yeni kayıtlar küçük harfle saklanır; eski kayıtlar
// (büyük harfle kaydedilmiş olabilir) önce birebir, bulunamazsa harf duyarsız aranır.
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';

export const normalizeEmail = (v: unknown) => (typeof v === 'string' ? v.trim().toLowerCase() : '');

export async function findUserByEmail<T extends Omit<Prisma.UserFindFirstArgs, 'where'>>(email: string, args?: T) {
  const raw = typeof email === 'string' ? email.trim() : '';
  if (!raw) return null;
  const exact = await prisma.user.findFirst({ ...(args as any), where: { email: raw } });
  if (exact) return exact as Prisma.UserGetPayload<T>;
  return (await prisma.user.findFirst({ ...(args as any), where: { email: { equals: raw, mode: 'insensitive' } }, orderBy: { createdAt: 'asc' } })) as Prisma.UserGetPayload<T> | null;
}

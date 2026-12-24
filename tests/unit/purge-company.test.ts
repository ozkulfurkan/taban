// Firma silme her tabloyu kapsamalı: şemaya yeni tablo eklenip purgeCompany güncellenmezse bu test kırılır.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Prisma } from '@prisma/client';

const src = readFileSync('lib/account-deletion.ts', 'utf8');
const body = src.slice(src.indexOf('export async function purgeCompany'), src.indexOf('export async function purgeUser'));
const explicit = new Set(Array.from(body.matchAll(/tx\.(\w+)\.delete(?:Many)?\(/g), m => m[1].toLowerCase()));
// Firmaya ait olmayan ortak tablolar: silinmez
const SHARED = ['LoginAttempt', 'ExchangeRate', 'PlatformSetting'];

test('her tablo ya açıkça silinir ya silinen bir üst kayıtla gider ya da ortak tablodur', () => {
  const missing = Prisma.dmmf.datamodel.models.filter(m => {
    if (SHARED.includes(m.name) || explicit.has(m.name.toLowerCase())) return false;
    // companyId'si olup firmaya / üst kayda "Cascade" bağlı olmayan tablo açıkta kalır
    return !m.fields.some(f => f.kind === 'object' && f.relationOnDelete === 'Cascade');
  }).map(m => m.name);
  assert.deepEqual(missing, []);
});
test('ortak tablolara dokunulmaz', () => {
  for (const n of SHARED) assert.ok(!explicit.has(n.toLowerCase()), n);
});

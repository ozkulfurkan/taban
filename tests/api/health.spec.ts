import { test, expect } from '@playwright/test';
import { newClient } from '../security/helpers';

// Sağlık ucu: uptime takibi ve yedek sunucu (Render) kullanır. Oturumsuz açık, gizli bilgi yok, önbelleğe alınmaz.
test('sağlık ucu oturumsuz 200 döner, veritabanını yoklar ve gizli bilgi vermez', async () => {
  const anon = await newClient();
  const r = await anon.get('/api/health');
  expect(r.status()).toBe(200);
  expect(r.headers()['cache-control']).toContain('no-store');
  const b = await r.json();
  expect(b).toMatchObject({ ok: true, db: 'ok' });
  expect(['vercel', 'render', 'other']).toContain(b.host);
  expect(typeof b.ms).toBe('number');
  expect(Object.keys(b).sort()).toEqual(['db', 'host', 'ms', 'ok', 'time']);
  const text = JSON.stringify(b);
  for (const secret of ['postgres', 'DATABASE', 'SECRET', 'password', 'localhost']) expect(text).not.toContain(secret);
  expect((await anon.head('/api/health')).status()).toBe(200);
  await anon.dispose();
});

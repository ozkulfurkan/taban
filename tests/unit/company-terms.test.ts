import test from 'node:test';
import assert from 'node:assert/strict';
import { COMPANY_PROFILES, companyProfile } from '../../lib/company-profile';

test('taban ve hammaddecide ekran adları değişmedi', () => {
  for (const t of ['SOLE_MANUFACTURER', 'MATERIAL_SUPPLIER', null]) {
    const { terms } = companyProfile(t);
    assert.deepEqual([terms.part, terms.mine, terms.material, terms.materialCategories], ['Parça', 'Tabanlarım', 'Deri Taban', 'Taban, Astar, Bağcık']);
  }
});

test('genel üretim ve al-satta taban sözü geçmez', () => {
  for (const p of COMPANY_PROFILES.filter(x => x.stages === 'general' || x.stages === 'goods')) {
    assert.doesNotMatch(JSON.stringify([p.terms, p.examples, p.desc]), /taban|numara|çift/i);
  }
});

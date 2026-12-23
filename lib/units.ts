// Ölçü birimlerinin tek kaynağı: ürün ve hammadde formları, ondalık kuralı, e-belge birim kodu, İngilizce ad.
// Saf modül: web, sunucu ve mobil (@shared/units) aynı tabloyu kullanır.
//
// `key` veritabanında saklanan yazımdır; eski kayıtlarla aynı kalsın diye litre "lt", gram "gr" olarak saklanır.
// `code`: UN/ECE birim kodu. Hepsi UBL-TR şematronundaki UnitCodeList'te (GİB Kod Listeleri v1.43) var.

export type UnitGroup = 'count' | 'weight' | 'volume' | 'length' | 'time';
export type UnitDef = {
  key: string; label: string; group: UnitGroup; code: string; en: string;
  /** Ondalıklı miktar alır (en fazla 3 hane); değilse tam sayı */
  decimal: boolean;
  /** Kabul edilen diğer yazımlar (Excel, eski kayıtlar) */
  aliases?: string[];
};

const u = (key: string, label: string, group: UnitGroup, code: string, en: string, decimal: boolean, aliases: string[] = []): UnitDef =>
  ({ key, label, group, code, en, decimal, aliases });

export const UNITS: UnitDef[] = [
  u('adet', 'adet', 'count', 'C62', 'pcs', false, ['ad', 'tane', 'c62']),
  u('çift', 'çift', 'count', 'PR', 'pairs', false, ['cift', 'pr']),
  u('takım', 'takım', 'count', 'SET', 'sets', false, ['takim', 'set']),
  u('paket', 'paket', 'count', 'PA', 'packs', false, ['pk']),
  u('kutu', 'kutu', 'count', 'BX', 'boxes', false),
  u('koli', 'koli', 'count', 'CT', 'cartons', false),
  u('düzine', 'düzine', 'count', 'DZN', 'dozens', false, ['duzine']),
  u('top', 'top', 'count', 'BT', 'bolts', false),
  u('rulo', 'rulo', 'count', 'RO', 'rolls', false),
  u('kg', 'kg', 'weight', 'KGM', 'kg', true, ['kilogram', 'kilo']),
  u('gr', 'gram (gr)', 'weight', 'GRM', 'g', true, ['g', 'gram']),
  u('ton', 'ton', 'weight', 'TNE', 'tons', true),
  u('lt', 'litre (lt)', 'volume', 'LTR', 'L', true, ['l', 'litre']),
  u('ml', 'mililitre (ml)', 'volume', 'MLT', 'ml', true, ['mililitre']),
  u('m³', 'metreküp (m³)', 'volume', 'MTQ', 'm³', true, ['m3', 'metreküp', 'metrekup']),
  u('metre', 'metre', 'length', 'MTR', 'm', true, ['m', 'mt']),
  u('cm', 'santimetre (cm)', 'length', 'CMT', 'cm', true, ['santimetre', 'santim']),
  u('m²', 'metrekare (m²)', 'length', 'MTK', 'm²', true, ['m2', 'metrekare']),
  u('dm²', 'desimetrekare (dm²)', 'length', 'DMK', 'dm²', true, ['dm2', 'desimetrekare']),
  u('saat', 'saat', 'time', 'HUR', 'hours', true),
  u('gün', 'gün', 'time', 'DAY', 'days', true, ['gun']),
  u('ay', 'ay', 'time', 'MON', 'months', true),
];

export const UNIT_GROUPS: Array<{ key: UnitGroup; label: string }> = [
  { key: 'count', label: 'Sayı' }, { key: 'weight', label: 'Ağırlık' }, { key: 'volume', label: 'Hacim' },
  { key: 'length', label: 'Uzunluk / alan' }, { key: 'time', label: 'Hizmet süresi' },
];

export const ALL_UNIT_KEYS = UNITS.map(x => x.key);

const norm = (s: string) => s.trim().toLocaleLowerCase('tr-TR');
const INDEX = new Map<string, UnitDef>();
for (const d of UNITS) for (const name of [d.key, ...(d.aliases ?? [])]) INDEX.set(norm(name), d);

/** Birimin tanımı; "litre" ile "lt" aynı birimdir. Tanınmıyorsa undefined */
export function findUnit(unit: unknown): UnitDef | undefined {
  return typeof unit === 'string' ? INDEX.get(norm(unit)) : undefined;
}

/** Saklanacak yazım ("Litre" → "lt"); tanınmıyorsa null */
export const cleanUnit = (unit: unknown): string | null => findUnit(unit)?.key ?? null;

export const isDecimalUnit = (unit?: string | null) => !!findUnit(unit)?.decimal;
export const unitLabel = (key: string) => findUnit(key)?.label ?? key;

/** Seçim listesi, gruplu. Kaydın listede olmayan eski birimi kaybolmasın diye `current` sona eklenir */
export function unitOptions(keys: readonly string[], current?: string | null): Array<{ label: string; units: Array<{ key: string; label: string }> }> {
  const groups = UNIT_GROUPS.map(g => ({ label: g.label, units: keys.filter(k => findUnit(k)?.group === g.key).map(k => ({ key: k, label: unitLabel(k) })) })).filter(g => g.units.length);
  if (current && !keys.includes(current)) groups.push({ label: 'Kayıtlı birim', units: [{ key: current, label: current }] });
  return groups;
}

/** UN/ECE birim kodu; tanınmayan ya da boş birim adet (C62) sayılır */
export const unitCode = (unit?: string | null): string => findUnit(unit)?.code ?? 'C62';

// Gelen belgelerde görülen, tablodakinden farklı kodlar
const CODE_ALIASES: Record<string, string> = { NIU: 'adet', H87: 'adet', EA: 'adet', PK: 'paket' };
const BY_CODE = new Map(UNITS.map(x => [x.code, x.key]));
/** UN/ECE birim kodu → SoleCost birimi; tanınmıyorsa null */
export function unitFromCode(code: string | null | undefined): string | null {
  if (!code) return null;
  const c = code.trim().toUpperCase();
  return BY_CODE.get(c) ?? CODE_ALIASES[c] ?? null;
}

export function unitEn(unit: string | null | undefined): string {
  const raw = (unit ?? '').trim();
  return findUnit(raw)?.en ?? raw;
}

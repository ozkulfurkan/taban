// Ülke listesi (ISO 3166-1 alfa-2, Türkçe ad). Müşteri kartında ülke seçimi ve e-belgede ülke kodu (UBL IdentificationCode) için.
// Ülke veritabanında Türkçe ad olarak tutulur (Customer.country, varsayılan "Türkiye").

export type Country = { code: string; name: string };

export const COUNTRIES: Country[] = [
  { code: 'TR', name: 'Türkiye' },
  { code: 'AF', name: 'Afganistan' }, { code: 'DE', name: 'Almanya' }, { code: 'US', name: 'Amerika Birleşik Devletleri' },
  { code: 'AD', name: 'Andorra' }, { code: 'AO', name: 'Angola' }, { code: 'AR', name: 'Arjantin' }, { code: 'AL', name: 'Arnavutluk' },
  { code: 'AU', name: 'Avustralya' }, { code: 'AT', name: 'Avusturya' }, { code: 'AZ', name: 'Azerbaycan' }, { code: 'BH', name: 'Bahreyn' },
  { code: 'BD', name: 'Bangladeş' }, { code: 'BY', name: 'Belarus' }, { code: 'BE', name: 'Belçika' }, { code: 'AE', name: 'Birleşik Arap Emirlikleri' },
  { code: 'GB', name: 'Birleşik Krallık' }, { code: 'BA', name: 'Bosna-Hersek' }, { code: 'BR', name: 'Brezilya' }, { code: 'BG', name: 'Bulgaristan' },
  { code: 'DZ', name: 'Cezayir' }, { code: 'CZ', name: 'Çekya' }, { code: 'CN', name: 'Çin' }, { code: 'DK', name: 'Danimarka' },
  { code: 'ID', name: 'Endonezya' }, { code: 'MA', name: 'Fas' }, { code: 'CI', name: 'Fildişi Sahili' }, { code: 'PS', name: 'Filistin' },
  { code: 'PH', name: 'Filipinler' }, { code: 'FI', name: 'Finlandiya' }, { code: 'FR', name: 'Fransa' }, { code: 'GH', name: 'Gana' },
  { code: 'ZA', name: 'Güney Afrika' }, { code: 'KR', name: 'Güney Kore' }, { code: 'GE', name: 'Gürcistan' }, { code: 'HR', name: 'Hırvatistan' },
  { code: 'IN', name: 'Hindistan' }, { code: 'NL', name: 'Hollanda' }, { code: 'IQ', name: 'Irak' }, { code: 'IR', name: 'İran' },
  { code: 'IE', name: 'İrlanda' }, { code: 'ES', name: 'İspanya' }, { code: 'IL', name: 'İsrail' }, { code: 'SE', name: 'İsveç' },
  { code: 'CH', name: 'İsviçre' }, { code: 'IT', name: 'İtalya' }, { code: 'IS', name: 'İzlanda' }, { code: 'JP', name: 'Japonya' },
  { code: 'CM', name: 'Kamerun' }, { code: 'CA', name: 'Kanada' }, { code: 'ME', name: 'Karadağ' }, { code: 'QA', name: 'Katar' },
  { code: 'KZ', name: 'Kazakistan' }, { code: 'KE', name: 'Kenya' }, { code: 'CY', name: 'Kıbrıs' }, { code: 'KG', name: 'Kırgızistan' },
  { code: 'CO', name: 'Kolombiya' }, { code: 'XK', name: 'Kosova' }, { code: 'KW', name: 'Kuveyt' }, { code: 'MK', name: 'Kuzey Makedonya' },
  { code: 'LV', name: 'Letonya' }, { code: 'LY', name: 'Libya' }, { code: 'LT', name: 'Litvanya' }, { code: 'LB', name: 'Lübnan' },
  { code: 'LU', name: 'Lüksemburg' }, { code: 'HU', name: 'Macaristan' }, { code: 'MY', name: 'Malezya' }, { code: 'MT', name: 'Malta' },
  { code: 'MX', name: 'Meksika' }, { code: 'EG', name: 'Mısır' }, { code: 'MD', name: 'Moldova' }, { code: 'MN', name: 'Moğolistan' },
  { code: 'NG', name: 'Nijerya' }, { code: 'NO', name: 'Norveç' }, { code: 'UZ', name: 'Özbekistan' }, { code: 'PK', name: 'Pakistan' },
  { code: 'PL', name: 'Polonya' }, { code: 'PT', name: 'Portekiz' }, { code: 'RO', name: 'Romanya' }, { code: 'RU', name: 'Rusya' },
  { code: 'SN', name: 'Senegal' }, { code: 'RS', name: 'Sırbistan' }, { code: 'SG', name: 'Singapur' }, { code: 'SK', name: 'Slovakya' },
  { code: 'SI', name: 'Slovenya' }, { code: 'SO', name: 'Somali' }, { code: 'SD', name: 'Sudan' }, { code: 'SY', name: 'Suriye' },
  { code: 'SA', name: 'Suudi Arabistan' }, { code: 'CL', name: 'Şili' }, { code: 'TJ', name: 'Tacikistan' }, { code: 'TZ', name: 'Tanzanya' },
  { code: 'TH', name: 'Tayland' }, { code: 'TW', name: 'Tayvan' }, { code: 'TN', name: 'Tunus' }, { code: 'TM', name: 'Türkmenistan' },
  { code: 'UA', name: 'Ukrayna' }, { code: 'OM', name: 'Umman' }, { code: 'JO', name: 'Ürdün' }, { code: 'VN', name: 'Vietnam' },
  { code: 'YE', name: 'Yemen' }, { code: 'NZ', name: 'Yeni Zelanda' }, { code: 'GR', name: 'Yunanistan' }, { code: 'EE', name: 'Estonya' },
  { code: 'ET', name: 'Etiyopya' }, { code: 'AM', name: 'Ermenistan' }, { code: 'PE', name: 'Peru' }, { code: 'VE', name: 'Venezuela' },
];

const norm = (s: string) => s.trim().toLocaleLowerCase('tr-TR').replace(/\s+/g, ' ');
const BY_NAME = new Map(COUNTRIES.map(c => [norm(c.name), c]));
const BY_CODE = new Map(COUNTRIES.map(c => [c.code, c]));
// Sık yazılan diğer adlar
const ALIASES: Record<string, string> = {
  turkey: 'TR', 'türkiye cumhuriyeti': 'TR', turkiye: 'TR', abd: 'US', usa: 'US', amerika: 'US', 'ingiltere': 'GB', uk: 'GB',
  germany: 'DE', 'çek cumhuriyeti': 'CZ', 'bae': 'AE', 'dubai': 'AE', 'rusya federasyonu': 'RU', 'kktc': 'CY', 'makedonya': 'MK',
  'güney kıbrıs': 'CY', 'hollanda (holland)': 'NL', netherlands: 'NL', france: 'FR', italy: 'IT', spain: 'ES', iraq: 'IQ', iran: 'IR',
};

/** Ad ya da 2 harfli koddan ülke (bulunamazsa null) */
export function findCountry(value?: string | null): Country | null {
  if (!value) return null;
  const v = value.trim();
  if (/^[A-Za-z]{2}$/.test(v)) return BY_CODE.get(v.toUpperCase()) ?? null;
  const n = norm(v);
  return BY_NAME.get(n) ?? (ALIASES[n] ? BY_CODE.get(ALIASES[n]) ?? null : null);
}

/** UBL ülke kodu (ISO alfa-2). Bilinmeyen ad → null */
export function countryCode(value?: string | null): string | null {
  return findCountry(value)?.code ?? null;
}

export function isTurkey(value?: string | null): boolean {
  if (!value || !value.trim()) return true;
  return countryCode(value) === 'TR';
}

/** GİB: Türk vergi kimlik numarası olmayan yabancı alıcılar için e-belgede kullanılan VKN */
export const FOREIGN_BUYER_VKN = '2222222222';

/** Kayıt için ülke adı: listede varsa Türkçe resmi ad, yoksa girilen metin */
export function countryName(value: string): string {
  return findCountry(value)?.name ?? value.trim().slice(0, 60);
}

/** Çıktılar için müşteri: yurt dışında adresin sonuna "şehir / ülke", vergi etiketi "Tax No" */
export function printCustomer(c: { name?: string | null; address?: string | null; taxId?: string | null; isForeign?: boolean | null; city?: string | null; country?: string | null } | null | undefined) {
  const name = c?.name ?? '';
  if (!c?.isForeign) return { name, address: c?.address ?? null, taxId: c?.taxId ?? null, taxLabel: 'VKN' };
  const tail = [c.city, countryName(c.country ?? '')].filter(x => x && String(x).trim()).join(' / ');
  const address = [c.address, tail].filter(x => x && String(x).trim()).join(', ') || null;
  return { name, address, taxId: c.taxId ?? null, taxLabel: 'Tax No' };
}

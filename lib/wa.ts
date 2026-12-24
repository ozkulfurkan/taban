// WhatsApp bağlantısı (web ve mobil). wa.me yalnız metin taşır; dosya eklenemez.

/** wa.me uluslararası biçim ister: 0532… → 90532…, 532… → 90532… */
export function waPhone(phone?: string | null) {
  let d = (phone || '').replace(/\D/g, '');
  if (!d) return '';
  if (d.startsWith('00')) d = d.slice(2);
  else if (d.startsWith('0')) d = '90' + d.slice(1);
  else if (d.length === 10 && d.startsWith('5')) d = '90' + d;
  return d;
}

/** Numara yoksa WhatsApp kişiyi sorar */
export const waUrl = (phone: string | null | undefined, text: string) => `https://wa.me/${waPhone(phone)}?text=${encodeURIComponent(text)}`;

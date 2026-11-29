// Usta (salt okunur) kullanıcısında "Siparişlerde müşteri adını gizle" seçiliyse siparişten müşteriye ait her bilgi çıkarılır:
// müşteri adı ve iletişimi, portal kullanıcısı, firma ağındaki alıcı firma. Kayıt kimlikleri kalır (bağlantılar çalışsın).
export const HIDDEN_CUSTOMER = 'Müşteri gizli';

export function redactOrderCustomer<T extends Record<string, any>>(order: T): T {
  const o: any = { ...order };
  if (o.customer) o.customer = { id: o.customer.id, name: HIDDEN_CUSTOMER };
  if ('customerName' in o) o.customerName = null;
  if (o.portalCustomer) o.portalCustomer = null;
  if (o.link) o.link = { ...o.link, buyerCompany: o.link.buyerCompany ? { name: HIDDEN_CUSTOMER } : o.link.buyerCompany };
  // Durum geçmişindeki notlar müşteriye yazılmış olabilir
  if (Array.isArray(o.statusHistory)) o.statusHistory = o.statusHistory.map((h: any) => ({ ...h, note: null }));
  // Mesaj özeti (karşı tarafla yazışma) gösterilmez
  if ('lastMessage' in o) o.lastMessage = null;
  if ('unreadMessages' in o) o.unreadMessages = 0;
  return o;
}

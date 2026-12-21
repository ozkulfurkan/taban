// Çek iade makbuzu iptali ve çek düzenleme için saf yardımcılar (veritabanına dokunmaz).
import { parsePaymentNotes } from '@/lib/receipt-doc';
import { formatDate } from '@/lib/time';

/**
 * Çekin iade öncesi hali: çek iade makbuzunda saklanır, makbuz silinince geri yüklenir.
 * row: iadede silinen çekin tam kaydı (müşteri çeki, kendi çekimiz); payment: iadede silinen tedarikçi ödemesinin tam kaydı.
 */
export type CekState = {
  id: string; durum: string; supplierId: string | null; paymentId: string | null; aciklama: string | null;
  row?: Record<string, unknown>; payment?: Record<string, unknown>;
};

type CekNow = {
  id: string; durum: string; customerId: string | null; supplierId: string | null; paymentId: string | null;
  seriNo?: string | null; borclu?: string | null; aciklama?: string | null;
};

export type RestoreUpdate = {
  id: string;
  data: { durum: string; supplierId?: string | null; paymentId?: string | null; aciklama?: string | null };
  /** Silinmiş çek: bu kayıtla aynı id ile yeniden oluşturulur */
  recreate?: Record<string, unknown>;
  /** Silinmiş tedarikçi ödemesi: aynı id ile yeniden oluşturulur (çekten önce) */
  payment?: Record<string, unknown>;
  /** Eski makbuz (iade öncesi hal saklanmamış): tedarikçi ödemesi seri no ile bulunur */
  findSupplierPayment?: { supplierId: string; seriNo: string | null; tutar?: number };
};

export const cekLabel = (c: { seriNo?: string | null; borclu?: string | null; id: string }) => c.seriNo || c.borclu || c.id;

export function parseCekState(v: unknown): CekState[] | null {
  if (!Array.isArray(v)) return null;
  const out = v.filter((x): x is CekState => !!x && typeof x === 'object' && typeof (x as any).id === 'string' && typeof (x as any).durum === 'string');
  return out.length ? out : null;
}

/**
 * Çek iade makbuzu iptal edilirken çeklerin dönüş planı. İadeden sonra çek başka bir işleme girdiyse
 * (yeniden tedarikçiye verilmiş, bankaya verilmiş…) iptal yapılmaz ve hata metni döner.
 */
export function cekRestorePlan(
  r: { customerId: string | null; supplierId: string | null; cekIds: string[]; cekState?: unknown },
  cekler: CekNow[],
): { error: string } | { updates: RestoreUpdate[] } {
  const side: 'customer' | 'supplier' = r.supplierId ? 'supplier' : 'customer';
  const states = new Map((parseCekState(r.cekState) ?? []).map(s => [s.id, s]));
  const byId = new Map(cekler.map(c => [c.id, c]));
  const updates: RestoreUpdate[] = [];
  const moved: string[] = [];
  for (const id of r.cekIds) {
    const c = byId.get(id);
    const st = states.get(id);
    // Yeni iade: çek kaydı silinmişti → yeniden oluşturulur (aynı id ile bir kayıt varsa dokunulmaz)
    if (st?.row) {
      if (c) { moved.push(cekLabel(c)); continue; }
      updates.push({ id, data: { durum: st.durum }, recreate: st.row, ...(st.payment ? { payment: st.payment } : {}) });
      continue;
    }
    if (!c) { moved.push(id); continue; }
    // İade sonrası beklenen hal: müşteriye iade → IADE; tedarikçiden geri alınan müşteri çeki → PORTFOY (tedarikçisiz);
    // tedarikçiden iade alınan diğer çek → IADE
    const backToPortfolio = side === 'supplier' && !!c.customerId;
    const expected = backToPortfolio ? c.durum === 'PORTFOY' && !c.supplierId : c.durum === 'IADE';
    if (!expected) { moved.push(cekLabel(c)); continue; }
    if (st) {
      updates.push({ id, data: { durum: st.durum, supplierId: st.supplierId, paymentId: st.paymentId, aciklama: st.aciklama }, ...(st.payment ? { payment: st.payment } : {}) });
    } else if (side === 'customer') {
      updates.push({ id, data: { durum: 'PORTFOY' } });
    } else {
      updates.push({
        id, data: { durum: 'TEDARIKCI_VERILDI', supplierId: r.supplierId },
        findSupplierPayment: { supplierId: r.supplierId!, seriNo: c.seriNo ?? null },
      });
    }
  }
  if (moved.length) {
    return { error: `İadeden sonra işlem gören çek var (${moved.slice(0, 3).join(', ')}${moved.length > 3 ? '…' : ''}); makbuz silinemez. Önce çekin son işlemini geri alın.` };
  }
  return { updates };
}

/**
 * Çekli ödeme notundaki "Çek No / Banka / Vade / Sahibi" parçalarını yeni bilgilerle yeniden yazar;
 * diğer açıklama parçaları korunur. Boş bırakılan alan nottan çıkar.
 */
export function withChequeNotes(notes: string | null | undefined, f: { cekNo?: string | null; bank?: string | null; dueDate?: Date | string | null; drawer?: string | null }) {
  const cur = parsePaymentNotes(notes);
  const pick = <T,>(v: T | undefined, old: T | undefined) => (v === undefined ? old : v);
  const cekNo = pick(f.cekNo, cur.cekNo);
  const bank = pick(f.bank, cur.bank);
  const drawer = pick(f.drawer, cur.drawer);
  const due = f.dueDate === undefined ? cur.dueDate : f.dueDate;
  const parts = [
    cekNo ? `Çek No: ${cekNo}` : '',
    bank ? `Banka: ${bank}` : '',
    due ? `Vade: ${formatDate(due)}` : '',
    drawer ? `Sahibi: ${drawer}` : '',
    ...cur.rest,
  ].filter(Boolean);
  return parts.join(' | ').slice(0, 1000) || null;
}

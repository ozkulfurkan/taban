import { useQueryClient } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Icon } from './icon';
import { LineEditor, type Catalog } from './line-editor';
import { Picker } from './picker';
import { CashCard, EMPTY_CASH, cashBody, cashProblem, type CashDraft } from './cash-card';
import { DepotChips } from './chips';
import { DateField } from './date-field';
import { Button, Card, Field, Screen, Section, Segmented, T } from './ui';
import { api } from '@/core/api';
import { confirm, notify } from '@/core/dialog';
import {
  DOC_TITLE, EDIT_TITLE, invoiceBody, isPurchaseKind, purchaseBody, totalsOf, validateLines, type DocKind, type FormLine,
} from '@/core/documents';
import type { Depot } from '@/core/depots';
import { isoDay, money } from '@/core/format';
import { proformaBody, type ProformaTerms } from '@/core/proforma';
import { useApi } from '@/core/query';
import { useTheme } from '@/hooks/use-theme';
import { defaultProformaLang, defaultValidUntil, type ProformaLang } from '@shared/proforma';
import { RiskNote, riskOver, useCustomerRisk, useRecentProducts } from './customer-insights';

const VAT_RATES = [0, 1, 10, 20];
const KINDS: DocKind[] = ['sale', 'return', 'purchase', 'purchaseReturn'];

export const parseDocKind = (v: unknown, fallback: DocKind = 'sale'): DocKind =>
  KINDS.includes(v as DocKind) ? (v as DocKind) : fallback;

type Party = { id: string; name: string; currency?: string; isForeign?: boolean };

// Yeni satış, müşteri iadesi, alış ya da tedarikçiye iade. Kurallar web ile aynı API'den geçer.
// Belgeler sekmesinden ve cari ekranından açılır; kayıttan sonra nereye gidileceğini çağıran belirler.
// Kalem ve cari seçimi RN Modal ile açıldığı için bu ekran native modal olarak sunulmaz
// (iOS, native modal ekranın üstünde ikinci bir modal göstermiyor).
export type EditDoc = {
  /** Kayıttaki depo; boş: Ana Depo */
  depot?: Depot | null;
  id: string; partyId: string; currency: string; date: string; dueDate: string; vatRate: number; notes: string; lines: FormLine[];
};

/** Kopyalanan satış: kalemler, KDV ve not yeni belgeye taşınır (tarih bugün, numara yeni) */
export type DocPrefill = { lines: FormLine[]; vatRate: number; notes: string; notice?: string; /** Satışa çevrilen proforma */ proformaId?: string };

// edit verilirse mevcut belge düzenlenir (PUT). Cari ve döviz düzenlemede değişmez:
// kalem fiyatları belgenin dövizindedir.
export function NewDocument({ kind, initialPartyId, edit, prefill, proforma, onSaved }: {
  kind: DocKind;
  initialPartyId?: string;
  edit?: EditDoc;
  prefill?: DocPrefill;
  /** Proforma olarak başla ('new') ya da kayıtlı proformayı düzenle (koşulları); yeni satışta ekranda da seçilir */
  proforma?: 'new' | ProformaTerms;
  onSaved: (doc: { id: string; purchase: boolean; proforma: boolean }) => void;
}) {
  const c = useTheme();
  const qc = useQueryClient();
  const purchase = isPurchaseKind(kind);

  const [partyId, setPartyId] = useState<string | null>(edit?.partyId ?? initialPartyId ?? null);
  const [pickingParty, setPickingParty] = useState(false);
  const [date, setDate] = useState(edit?.date ?? isoDay());
  const [dueDate, setDueDate] = useState(edit?.dueDate ?? '');
  const [vatRate, setVatRate] = useState(edit?.vatRate ?? prefill?.vatRate ?? 0);
  const [notes, setNotes] = useState(edit?.notes ?? prefill?.notes ?? '');
  const [lines, setLines] = useState<FormLine[]>(edit?.lines ?? prefill?.lines ?? []);
  const [editing, setEditing] = useState<FormLine | 'new' | null>(null);
  const saved = typeof proforma === 'object' ? proforma : null;
  const [asProforma, setAsProforma] = useState(!!proforma);
  // null: kullanıcı değiştirmedi; geçerlilik belge gününden, dil müşteriden gelir
  const [validUntil, setValidUntil] = useState<string | null>(saved?.validUntil ?? null);
  const [paymentTerms, setPaymentTerms] = useState(saved?.paymentTerms ?? '');
  const [deliveryTerms, setDeliveryTerms] = useState(saved?.deliveryTerms ?? '');
  const [pickedLang, setPickedLang] = useState<ProformaLang | null>(saved?.language ?? null);
  const [depot, setDepot] = useState(edit?.depot?.id ?? '');
  const [cash, setCash] = useState<CashDraft>(EMPTY_CASH);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  // Cari listesi: müşterilerde hafif liste, seçilen müşterinin dövizi ayrıca okunur
  const customers = useApi<Party[]>(!purchase ? '/api/customers' : null, { minimal: 'true' });
  const suppliers = useApi<Party[]>(purchase ? '/api/suppliers' : null);
  const partyDetail = useApi<Party>(partyId ? `/api/${purchase ? 'suppliers' : 'customers'}/${partyId}` : null);
  const products = useApi<Catalog['products']>('/api/products');
  const materials = useApi<Catalog['materials']>(purchase ? '/api/materials' : null);
  const lastPrices = useApi<{ productId: string; unitPrice: number; currency: string }[]>(purchase ? '/api/purchases/last-prices' : null);
  const prices = useApi<{ productId: string; unitPrice: number; currency: string }[]>(
    !purchase && partyId ? `/api/customers/${partyId}/prices` : null,
  );

  // Satışta: müşterinin son aldığı ürünler kalem seçicide öne alınır; risk limiti uyarısı (engellemez)
  const isSale = kind === 'sale';
  const recent = useRecentProducts(isSale ? partyId : null);
  const risk = useCustomerRisk(isSale && !asProforma ? partyId : null);

  const party = partyDetail.data ?? null;
  const language = pickedLang ?? defaultProformaLang(party);
  const shownValid = validUntil ?? defaultValidUntil(date);
  const currency = edit?.currency || party?.currency || 'TRY';
  const catalog: Catalog = useMemo(() => ({
    products: products.data ?? [],
    materials: materials.data ?? [],
    specialPrices: Object.fromEntries((prices.data ?? []).map(p => [p.productId, { unitPrice: p.unitPrice, currency: p.currency }])),
    lastPurchase: Object.fromEntries((lastPrices.data ?? []).map(p => [p.productId, { unitPrice: p.unitPrice, currency: p.currency }])),
    loading: products.isLoading || materials.isLoading,
    recent,
  }), [products.data, materials.data, prices.data, lastPrices.data, products.isLoading, materials.isLoading, recent]);

  // Peşin tahsilat yalnız yeni satışta; düzenlemede tahsilat cari ekranından girilir
  const canCollect = isSale && !edit && !asProforma;
  const effectiveVat = purchase ? 0 : vatRate;
  const totals = useMemo(() => totalsOf(lines, effectiveVat), [lines, effectiveVat]);
  const partyList = (purchase ? suppliers.data : customers.data) ?? [];
  // Düzenlemede belge zaten bakiyede; yalnız yeni satışın tutarı riske eklenir
  const riskExtra = isSale && !edit && risk && risk.currency === currency ? totals.total : 0;

  const choosePartyThenCheck = async (id: string) => {
    setPickingParty(false);
    // Cari değişince kalem fiyatları eski dövizde kalabilir
    if (lines.length && id !== partyId && !(await confirm('Cari değişsin mi?', 'Kalemlerdeki fiyatları yeni carinin dövizine göre kontrol edin.', 'Değiştir'))) return;
    setPartyId(id);
  };

  const saveLine = (l: FormLine) => {
    setLines(ls => (ls.some(x => x.key === l.key) ? ls.map(x => (x.key === l.key ? l : x)) : [...ls, l]));
    setEditing(null);
  };

  const save = async () => {
    setError('');
    if (!partyId || !party) return setError(purchase ? 'Tedarikçi seçin.' : 'Müşteri seçin.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return setError('Tarih seçin.');
    if (!asProforma && dueDate && !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) return setError('Vade tarihi geçersiz.');
    const lineError = validateLines(kind, lines);
    if (lineError) return setError(lineError);
    if (asProforma && shownValid && shownValid < date) return setError('Geçerlilik tarihi belge tarihinden önce olamaz.');
    if (!asProforma && riskOver(risk, riskExtra) && !(await confirm('Risk limiti aşılıyor', 'Bu satışla müşterinin risk limiti aşılıyor. Yine de kaydedilsin mi?', 'Kaydet'))) return;
    const cashError = canCollect ? cashProblem(cash, totals.total) : null;
    if (cashError) return setError(cashError);
    setSaving(true);
    try {
      const method = edit ? 'PUT' : 'POST';
      const terms: ProformaTerms = { validUntil: shownValid, paymentTerms, deliveryTerms, language };
      const doc = asProforma
        ? await api<any>(edit ? `/api/proformas/${edit.id}` : '/api/proformas', { method, body: proformaBody({ customerId: partyId, currency, date, vatRate, notes, lines, terms }) })
        : purchase
        ? await api<any>(edit ? `/api/purchases/${edit.id}` : '/api/purchases', { method, body: { ...purchaseBody({ kind, supplierId: partyId, currency, date, notes, lines }), warehouseId: depot || null } })
        : await api<any>(edit ? `/api/invoices/${edit.id}` : '/api/invoices', { method, body: { ...invoiceBody({ kind, customerId: partyId, currency, date, dueDate, vatRate, notes, lines }), warehouseId: depot || null, ...(canCollect && cash.on ? { collection: cashBody(cash) } : {}), ...(prefill?.proformaId ? { proformaId: prefill.proformaId } : {}) } });
      await qc.invalidateQueries();
      const warnings: any[] = doc?.stockWarnings ?? [];
      onSaved({ id: doc?.id ?? edit!.id, purchase, proforma: asProforma });
      notify(
        `${doc?.invoiceNo ?? doc?.no ?? 'Belge'} ${edit ? 'güncellendi' : 'kaydedildi'}`,
        warnings.length ? `Stok eksiye düştü: ${warnings.map(w => w.name).slice(0, 3).join(', ')}` : `${money(doc.total, currency)} — ${party.name}`,
      );
    } catch (e: any) {
      setError(e?.message || 'Kaydedilemedi');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Stack.Screen options={{ title: asProforma ? (edit ? 'Proformayı Düzenle' : 'Yeni Proforma') : prefill?.proformaId ? 'Satışa Çevir' : edit ? EDIT_TITLE[kind] : DOC_TITLE[kind] }} />
      <Screen>
        {isSale && !edit && !prefill?.proformaId ? (
          <Segmented value={asProforma ? 'proforma' : 'sale'} onChange={v => setAsProforma(v === 'proforma')}
            options={[{ value: 'sale', label: 'Satış' }, { value: 'proforma', label: 'Proforma' }]} />
        ) : null}
        {asProforma ? <T variant="small" testID="proforma-note">Bakiyeye ve stoğa yansımaz. Satışa çevirince yansır.</T> : null}
        <Card onPress={edit ? undefined : () => setPickingParty(true)} testID="doc-party">
          <T variant="label">{purchase ? 'Tedarikçi' : 'Müşteri'}</T>
          <T style={{ fontWeight: '600' }} color={party ? c.text : c.primary}>
            {party ? `${party.name} · ${currency}` : partyId ? 'Yükleniyor…' : 'Seçmek için dokunun'}
          </T>
        </Card>
        {isSale && !asProforma ? <RiskNote risk={risk} extra={riskExtra} testID="doc-risk" /> : null}
        {prefill?.notice ? (
          <Card style={{ backgroundColor: c.warningSoft, borderColor: c.warningSoft }} testID="doc-copy-notice">
            <T variant="small">{prefill.notice}</T>
          </Card>
        ) : null}

        <View style={styles.row}>
          <View style={{ flex: 1 }}>
            <DateField label="Tarih" value={date} onChange={setDate} />
          </View>
          {asProforma ? (
            <View style={{ flex: 1 }}>
              <DateField key="valid" label="Geçerlilik" value={shownValid} onChange={setValidUntil} optional placeholder="Süresiz" testID="pf-valid" />
            </View>
          ) : kind === 'sale' ? (
            <View style={{ flex: 1 }}>
              <DateField key="due" label="Vade" value={dueDate} onChange={setDueDate} optional placeholder="İsteğe bağlı" />
            </View>
          ) : null}
        </View>

        <Section
          title={`Kalemler (${lines.length})`}
          action={
            <Pressable onPress={() => setEditing('new')} accessibilityRole="button" hitSlop={8} testID="doc-add-line" style={styles.add}>
              <Icon name="plus" size={16} color={c.primary} />
              <T color={c.primary} style={{ fontWeight: '600' }}>Kalem ekle</T>
            </Pressable>
          }
        >
          {lines.length === 0 ? (
            <Card onPress={() => setEditing('new')}>
              <T variant="small">Henüz kalem yok. Eklemek için dokunun.</T>
            </Card>
          ) : lines.map((l, i) => (
            <Card key={l.key} onPress={() => setEditing(l)} testID={`doc-line-${i}`}>
              <View style={styles.lineHead}>
                <T style={{ flex: 1, fontWeight: '600' }} numberOfLines={2}>{l.code ? `[${l.code}] ` : ''}{l.description}</T>
                <Pressable
                  onPress={() => setLines(ls => ls.filter(x => x.key !== l.key))}
                  accessibilityRole="button"
                  accessibilityLabel="Kalemi sil"
                  hitSlop={10}
                >
                  <T color={c.danger} variant="small">Sil</T>
                </Pressable>
              </View>
              <View style={styles.lineHead}>
                <T variant="small" style={{ flex: 1 }}>
                  {l.quantity || '0'}{l.pack ? ` ${l.pack.unit}` : l.type === 'material' ? ` ${catalog.materials.find(m => m.id === l.materialId)?.unit || 'kg'}` : ''} × {l.unitPrice || '0'}
                  {Number(l.discount.replace(',', '.')) > 0 ? ` · %${l.discount} isk.` : ''}
                </T>
                <T variant="money">{money(totals.lineTotals[i], currency)}</T>
              </View>
            </Card>
          ))}
        </Section>

        {!purchase ? (
          <View style={{ gap: 8 }}>
            <T variant="label">KDV</T>
            <View style={styles.chips}>
              {VAT_RATES.map(r => {
                const on = r === vatRate;
                return (
                  <Pressable key={r} onPress={() => setVatRate(r)} accessibilityRole="radio" accessibilityState={{ selected: on }}
                    style={[styles.chip, { borderColor: on ? c.primary : c.border, backgroundColor: on ? c.primarySoft : c.card }]}>
                    <T color={on ? c.primary : c.text} style={{ fontWeight: '600' }}>%{r}</T>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}

        <Card>
          {!purchase && effectiveVat > 0 ? (
            <>
              <Row label="Ara toplam" value={money(totals.subtotal, currency)} />
              <Row label={`KDV %${effectiveVat}`} value={money(totals.vatAmount, currency)} />
            </>
          ) : null}
          <Row label="Toplam" value={money(totals.total, currency)} strong testID="doc-total" />
        </Card>

        {canCollect && totals.total > 0 ? <CashCard value={cash} onChange={setCash} currency={currency} total={totals.total} /> : null}
        {!asProforma ? <DepotChips label={kind === 'sale' || kind === 'purchaseReturn' ? 'Ürünler hangi depodan çıksın?' : 'Ürünler hangi depoya girsin?'} value={depot} onChange={setDepot} current={edit?.depot} testID="doc-depot" /> : null}

        {asProforma ? (
          <>
            <Field label="Ödeme şekli" value={paymentTerms} onChangeText={setPaymentTerms} maxLength={200} placeholder="Örn. %50 peşin, kalanı 60 gün" testID="pf-pay" />
            <Field label="Teslim şartı" value={deliveryTerms} onChangeText={setDeliveryTerms} maxLength={200} placeholder="Örn. Fabrika teslim, 15 iş günü" testID="pf-del" />
            <View style={{ gap: 8 }}>
              <T variant="label">Belge dili</T>
              <Segmented value={language} onChange={setPickedLang} options={[{ value: 'tr', label: 'Türkçe' }, { value: 'en', label: 'İngilizce' }]} />
            </View>
          </>
        ) : null}
        <Field label="Not" value={notes} onChangeText={setNotes} placeholder="İsteğe bağlı" multiline style={{ minHeight: 70, paddingTop: 12 }} />

        {error ? <T color={c.danger} testID="doc-error">{error}</T> : null}
        <Button title={`Kaydet · ${money(totals.total, currency)}`} onPress={save} loading={saving} testID="doc-save" />
      </Screen>

      <Picker
        visible={pickingParty}
        title={purchase ? 'Tedarikçi seç' : 'Müşteri seç'}
        items={partyList.map(p => ({ id: p.id, title: p.name, right: p.currency }))}
        loading={purchase ? suppliers.isLoading : customers.isLoading}
        onPick={id => { void choosePartyThenCheck(id); }}
        onClose={() => setPickingParty(false)}
      />
      {editing ? (
        <LineEditor
          kind={kind}
          currency={currency}
          initial={editing === 'new' ? null : editing}
          catalog={catalog}
          onSave={saveLine}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </>
  );
}

function Row({ label, value, strong, testID }: { label: string; value: string; strong?: boolean; testID?: string }) {
  return (
    <View style={styles.totalRow}>
      <T variant={strong ? 'body' : 'small'} style={strong ? { fontWeight: '700' } : undefined}>{label}</T>
      <T variant="money" style={strong ? { fontSize: 18 } : undefined} testID={testID}>{value}</T>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8 },
  add: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  lineHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  chips: { flexDirection: 'row', gap: 8 },
  chip: { borderWidth: 1.5, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 8 },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
});

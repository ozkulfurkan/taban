'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ChevronDown, ChevronRight, FileDown, FileText, Loader2, MapPin, Phone } from '@/app/components/icons';
import { Center, InvalidLink, StatementPromo } from '@/app/components/shared-statement';
import { formatDate, toDateInputValue } from '@/lib/time';
import { balanceNote, simpleSections, type SimpleEntry, type SimpleSection } from '@/lib/statement-simple';
import { buildCustomerRows, buildSupplierRows } from '@/lib/statement-rows';
import { exportStatementPdf } from '@/lib/statement-export';

const PAGE = 10;
const money = (n: number, cur: string) =>
  `${n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${cur === 'TRY' ? 'TL' : cur}`;

/** Ekstre linkinin açılış sayfası: bakiye, satışlar, iadeler ve ödemeler. Yürüyen bakiyeli ekstre /ayrintili sayfasında. */
export function SimpleStatement({ token }: { token: string }) {
  const endpoint = `/api/public/statement/${encodeURIComponent(token)}`;
  const [data, setData] = useState<any>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'invalid' | 'error'>('loading');
  const [message, setMessage] = useState('');
  const [pdf, setPdf] = useState<'idle' | 'busy' | 'error'>('idle');

  const load = useCallback(async () => {
    setState('loading');
    try {
      const res = await fetch(`${endpoint}?all=1`, { cache: 'no-store' });
      const j = await res.json().catch(() => ({}));
      if (res.status === 404) { setState('invalid'); return; }
      if (!res.ok) { setMessage(j.error || ''); setState('error'); return; }
      setData(j); setState('ready');
    } catch { setMessage(''); setState('error'); }
  }, [endpoint]);
  useEffect(() => { load(); }, [load]);

  const sections = useMemo(() => (data ? simpleSections(data) : []), [data]);

  if (state === 'loading') return <Center><Loader2 className="w-8 h-8 animate-spin text-ink-400" /></Center>;
  if (state === 'invalid') return <InvalidLink promo />;
  if (state === 'error' || !data) {
    return (
      <Center>
        <div className="text-center text-sm text-ink-600 space-y-3">
          <p>{message || 'Ekstre yüklenemedi.'}</p>
          <button onClick={load} className="px-4 py-2 rounded-lg bg-ink-800 text-white">Tekrar dene</button>
        </div>
      </Center>
    );
  }

  const { company, party, kind } = data;
  const cur: string = party.currency || 'TRY';

  // PDF ayrıntılı ekstrenin açılış aralığıdır: son 1 yıl, öncesi "Devreden bakiye"
  const downloadPdf = async () => {
    setPdf('busy');
    try {
      const start = new Date(); start.setFullYear(start.getFullYear() - 1);
      const from = toDateInputValue(start), to = toDateInputValue();
      const res = await fetch(`${endpoint}?from=${from}&to=${to}`, { cache: 'no-store' });
      if (!res.ok) throw new Error();
      const d = await res.json();
      const result = kind === 'customer' ? buildCustomerRows(d) : buildSupplierRows(d);
      await exportStatementPdf({
        ...result, partyName: party.name, currency: cur, from, to, kind, company,
        detailed: kind === 'customer' || result.rows.some(r => r.isSubRow),
      });
      setPdf('idle');
    } catch { setPdf('error'); }
  };

  return (
    <main className="min-h-screen bg-ink-100">
      <div className="max-w-2xl mx-auto px-3 py-4 sm:px-4 sm:py-10 space-y-4">
        <header className="bg-white rounded-2xl shadow-card border border-ink-200 p-5 text-center">
          {company.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={company.logoUrl} alt="" className="mx-auto h-16 w-auto max-w-[200px] object-contain" />
          ) : (
            <div aria-hidden className="mx-auto h-14 w-14 rounded-xl bg-ink-800 text-white text-xl font-bold flex items-center justify-center">
              {company.name.slice(0, 1).toLocaleUpperCase('tr-TR')}
            </div>
          )}
          <p className="mt-3 text-lg font-bold text-ink-900 break-words" data-testid="statement-company">{company.name}</p>
          <div className="mt-1 space-y-1 text-sm text-ink-600">
            {company.phone && (
              <p><a href={`tel:${company.phone.replace(/\s/g, '')}`} className="inline-flex items-center gap-1.5 py-1 hover:text-ink-900"><Phone className="w-4 h-4" /> {company.phone}</a></p>
            )}
            {company.address && <p className="break-words"><MapPin className="inline w-4 h-4 mr-1 -mt-0.5" />{company.address}</p>}
          </div>

          <div className="mt-4 pt-4 border-t border-ink-100">
            <p className="text-sm text-ink-500">Sayın</p>
            <h1 className="text-base font-semibold text-ink-900 break-words" data-testid="statement-party">{party.name}</h1>
            <p className="mt-4 text-sm text-ink-500">Açık bakiye</p>
            <p className="text-3xl font-bold tabular-nums text-ink-900 break-words" data-testid="statement-balance">{money(Math.abs(data.balance), cur)}</p>
            <p className="mt-0.5 text-sm font-medium text-brand-700" data-testid="statement-balance-note">{balanceNote(kind, data.balance)}</p>
            {data.pendingCheques > 0 && (
              <p className="mt-3 text-sm text-ink-600" data-testid="statement-cheques">
                Çek bakiyesi <span className="font-semibold text-ink-900 tabular-nums">{money(data.pendingCheques, cur)}</span>
                <span className="block text-xs text-ink-500">Henüz tahsil edilmemiş çekler</span>
              </p>
            )}
          </div>
        </header>

        <div className="grid grid-cols-2 gap-3">
          <Link href={`/ekstre/${encodeURIComponent(token)}/ayrintili`} data-testid="statement-detail-link"
            className="flex items-center justify-center gap-2 min-h-[48px] px-3 rounded-xl text-sm font-semibold bg-white border border-ink-200 text-ink-800 shadow-card hover:bg-ink-50">
            <FileText className="w-4 h-4" /> Hesap ekstresi
          </Link>
          <button onClick={downloadPdf} disabled={pdf === 'busy'}
            className="flex items-center justify-center gap-2 min-h-[48px] px-3 rounded-xl text-sm font-semibold bg-white border border-ink-200 text-ink-800 shadow-card hover:bg-ink-50 disabled:opacity-60">
            {pdf === 'busy' ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileDown className="w-4 h-4" />} PDF indir
          </button>
        </div>
        {pdf === 'error' && <p role="alert" className="text-sm text-red-700 text-center">PDF hazırlanamadı. Tekrar deneyin.</p>}

        {sections.map(s => <Section key={s.key} section={s} cur={cur} />)}

        <StatementPromo />
        <footer className="text-center text-xs text-ink-500 py-2">
          Bu ekstre {company.name} tarafından paylaşılmıştır. Sorularınız için firmayla iletişime geçebilirsiniz.
        </footer>
      </div>
    </main>
  );
}

function Section({ section, cur }: { section: SimpleSection; cur: string }) {
  const [open, setOpen] = useState(true);
  const [all, setAll] = useState(false);
  const [entry, setEntry] = useState<string | null>(null);
  const { entries } = section;
  const shown = all ? entries : entries.slice(0, PAGE);

  return (
    <section className="bg-white rounded-2xl shadow-card border border-ink-200 overflow-hidden" data-testid={`statement-${section.key}`}>
      <h2>
        <button onClick={() => setOpen(o => !o)} aria-expanded={open}
          className="w-full flex items-center justify-between min-h-[48px] px-4 bg-brand-700 text-white font-semibold text-left">
          {section.title}
          <ChevronDown className={`w-5 h-5 transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
      </h2>
      {open && (entries.length === 0
        ? <p className="px-4 py-5 text-sm text-ink-500 text-center">{section.empty}</p>
        : (
          <>
            <ul className="divide-y divide-ink-100">
              {shown.map(e => (
                <Row key={e.id} entry={e} cur={cur} other={section.key === 'other'} open={entry === e.id}
                  onToggle={() => setEntry(id => (id === e.id ? null : e.id))} />
              ))}
            </ul>
            {entries.length > PAGE && (
              <button onClick={() => setAll(a => !a)} className="w-full min-h-[48px] border-t border-ink-100 text-sm font-semibold text-brand-700 hover:bg-ink-50">
                {all ? 'Daha az göster' : `Tümünü göster (${entries.length})`}
              </button>
            )}
          </>
        ))}
    </section>
  );
}

function Row({ entry: e, cur, other, open, onToggle }: { entry: SimpleEntry; cur: string; other: boolean; open: boolean; onToggle: () => void }) {
  const expandable = e.items.length > 0;
  const cheque = !other && e.note; // çekte not alanı vade tarihidir
  const line = (
    <>
      <span className="w-[5.25rem] shrink-0 text-ink-600 tabular-nums">{formatDate(e.date)}</span>
      <span className="min-w-0 flex-1 text-ink-800 break-words">
        {e.label || '-'}
        {e.note && <span className="block text-xs text-ink-500">{cheque ? `Vade ${formatDate(e.note)}` : e.note}</span>}
      </span>
      <span className="text-right font-semibold text-ink-900 tabular-nums whitespace-nowrap">
        {e.minus ? '−' : ''}{money(e.amount, e.currency)}
        {e.counted != null && <span className="block text-xs font-normal text-ink-500">= {money(e.counted, cur)}</span>}
      </span>
    </>
  );
  if (!expandable) return <li className="flex items-start gap-2 px-4 py-3 text-sm" data-testid="statement-row">{line}</li>;

  return (
    <li>
      <button onClick={onToggle} aria-expanded={open} data-testid="statement-row"
        className={`w-full flex items-start gap-2 px-4 py-3 text-sm text-left ${open ? 'bg-ink-50' : 'hover:bg-ink-50'}`}>
        {line}
        <ChevronRight className={`w-4 h-4 mt-0.5 shrink-0 text-ink-400 transition-transform ${open ? 'rotate-90' : ''}`} />
      </button>
      {open && (
        <div className="mx-3 mb-3 rounded-xl border border-ink-200 text-sm" data-testid="statement-items">
          <div className="flex justify-between px-3 py-2 text-xs font-medium text-ink-500 border-b border-ink-100">
            <span>Ürün</span><span>Tutar (KDV Hariç)</span>
          </div>
          <ul className="divide-y divide-ink-100">
            {e.items.map(it => (
              <li key={it.id} className="flex justify-between gap-3 px-3 py-2">
                <span className="min-w-0 break-words text-ink-800">
                  {it.miktar && <span className="tabular-nums">{it.miktar}{it.birim ? ` ${it.birim}` : ''} × </span>}{it.aciklama}
                </span>
                <span className="tabular-nums whitespace-nowrap text-ink-900">{it.tutar != null ? money(it.tutar, cur) : '-'}</span>
              </li>
            ))}
          </ul>
          <dl className="border-t border-ink-200 bg-ink-50 rounded-b-xl px-3 py-2 space-y-1">
            {e.totals.map(t => (
              <div key={t.key} className={`flex justify-between gap-3 ${t.key === 'total' ? 'font-semibold text-ink-900' : 'text-ink-600'}`}>
                <dt>{t.label}</dt><dd className="tabular-nums whitespace-nowrap">{money(t.amount, cur)}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </li>
  );
}

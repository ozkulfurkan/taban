'use client';

// Üst çubuktaki "+ Yeni": satış, tahsilat, gider, müşteri, ürün. Tahsilat önce müşteriyi sorar, sonra müşteri sayfasındaki
// tahsilat penceresini açar (?tahsilat=nakit | cek); ayrı bir tahsilat formu yoktur.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import Modal from '@/app/components/modal';
import SearchPicker from '@/app/components/search-picker';
import { Banknote, BoxIcon, CreditCard, Loader2, Plus, Receipt, Users, Wallet } from '@/app/components/icons';
import { quickNewItems, type QuickNewKey } from '@/lib/quick-new';

const LOOK: Record<QuickNewKey, { icon: any; href?: string }> = {
  sale: { icon: Receipt, href: '/invoices/new' },
  collection: { icon: Banknote },
  expense: { icon: Wallet, href: '/giderler?yeni=1' },
  customer: { icon: Users, href: '/customers/new' },
  product: { icon: BoxIcon, href: '/products/new' },
};

export default function QuickNew() {
  const { data: session } = useSession() || {};
  const items = quickNewItems(session?.user as any);
  const [open, setOpen] = useState(false);
  const [collecting, setCollecting] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', down);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key); };
  }, [open]);
  if (!items.length) return null;
  const row = 'w-full flex items-center gap-3 px-4 py-3 text-sm font-medium text-ink-800 text-left hover:bg-ink-50';
  return (
    <>
      <div ref={ref} className="relative">
        <button type="button" onClick={() => setOpen(o => !o)} aria-haspopup="menu" aria-expanded={open} data-testid="quick-new"
          className="inline-flex items-center gap-1.5 px-3 min-h-[36px] bg-brand-700 hover:bg-brand-800 text-white rounded-lg text-sm font-semibold transition-colors">
          <Plus className="w-4 h-4" /> Yeni
        </button>
        {open && (
          <div role="menu" className="absolute left-0 sm:left-auto sm:right-0 top-full mt-1.5 w-52 bg-white rounded-xl shadow-pop border border-ink-200 py-1 z-50">
            {items.map(i => {
              const { icon: Icon, href } = LOOK[i.key];
              const body = <><Icon className="w-4 h-4 text-brand-700" /> {i.label}</>;
              return href
                ? <Link key={i.key} href={href} role="menuitem" data-testid={`quick-new-${i.key}`} onClick={() => setOpen(false)} className={row}>{body}</Link>
                : <button key={i.key} type="button" role="menuitem" data-testid={`quick-new-${i.key}`} onClick={() => { setOpen(false); setCollecting(true); }} className={row}>{body}</button>;
            })}
          </div>
        )}
      </div>
      {/* Üst çubuk bulanık zeminli: içindeki "fixed" pencere çubuğa hapsolur, gövdeye taşınır */}
      {typeof document !== 'undefined' && createPortal(
        <Modal isOpen={collecting} onClose={() => setCollecting(false)} title="Tahsilat: hangi müşteriden?">
          <CollectFrom onDone={() => setCollecting(false)} />
        </Modal>, document.body)}
    </>
  );
}

function CollectFrom({ onDone }: { onDone: () => void }) {
  const router = useRouter();
  const [customers, setCustomers] = useState<Array<{ id: string; name: string; phone?: string | null }> | null>(null);
  const [error, setError] = useState('');
  const [id, setId] = useState('');
  useEffect(() => {
    fetch('/api/customers?minimal=true').then(r => r.json())
      .then(d => (Array.isArray(d) ? setCustomers(d) : setError(d?.error || 'Müşteriler yüklenemedi')))
      .catch(() => setError('Müşteriler yüklenemedi'));
  }, []);
  const go = (how: 'nakit' | 'cek') => { onDone(); router.push(`/customers/${id}?tahsilat=${how}`); };
  if (error) return <p role="alert" className="text-sm text-red-600">{error}</p>;
  if (!customers) return <div className="flex justify-center py-6"><Loader2 className="w-6 h-6 animate-spin text-brand-700" /></div>;
  const btn = 'flex-1 min-w-[11rem] inline-flex items-center justify-center gap-2 px-4 min-h-[44px] rounded-lg text-sm font-semibold disabled:opacity-50';
  return (
    // Açılır liste pencerenin içinde kalsın diye alttan boşluk bırakılır
    <div className={`space-y-4 ${id ? '' : 'pb-64'}`} data-testid="quick-collect">
      <SearchPicker items={customers.map(c => ({ id: c.id, label: c.name, sub: c.phone ?? undefined }))} value={id} onChange={setId}
        placeholder="Müşteri adı yazın" tid="quick-collect-customer" empty="Müşteri bulunamadı" />
      {id && (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => go('nakit')} data-testid="quick-collect-cash" className={`${btn} bg-emerald-600 hover:bg-emerald-700 text-white`}><Banknote className="w-4 h-4" /> Nakit / Havale / Kart</button>
          <button type="button" onClick={() => go('cek')} data-testid="quick-collect-cek" className={`${btn} border border-ink-200 bg-white hover:bg-ink-50 text-ink-800`}><CreditCard className="w-4 h-4" /> Çek</button>
        </div>
      )}
    </div>
  );
}

'use client';

import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { fmtMoney, fmtQty } from '@/lib/reports/registry';

// SoleCost bordo tonları + sıcak gri (tailwind brand/ink)
const PALETTE = ['#6B1A2C', '#A8455A', '#DCA0AA', '#776D62', '#C66E7E', '#A89E92'];
const short = (n: number) => Math.abs(n) >= 1e6 ? `${(n / 1e6).toLocaleString('tr-TR', { maximumFractionDigits: 1 })} Mn` : Math.abs(n) >= 1e3 ? `${(n / 1e3).toLocaleString('tr-TR', { maximumFractionDigits: 1 })} B` : n.toLocaleString('tr-TR', { maximumFractionDigits: 0 });

const label = (bucket: string, kind: 'day' | 'week' | 'month') => {
  const d = new Date(`${bucket}T00:00:00Z`);
  if (kind === 'month') return d.toLocaleDateString('tr-TR', { month: 'short', year: '2-digit', timeZone: 'UTC' });
  return d.toLocaleDateString('tr-TR', { day: '2-digit', month: 'short', timeZone: 'UTC' });
};

export function TrendChart({ data, bucket, target }: { data: Array<{ bucket: string; net: number }>; bucket: 'day' | 'week' | 'month'; target: string }) {
  if (!data.length) return <p className="text-sm text-ink-400 py-10 text-center">Bu dönemde kayıt yok.</p>;
  return (
    <div className="h-64" data-testid="report-trend">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data.map(d => ({ ...d, label: label(d.bucket, bucket) }))} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#E7E1D9" vertical={false} />
          <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#776D62' }} tickLine={false} axisLine={false} />
          <YAxis tickFormatter={short} tick={{ fontSize: 11, fill: '#776D62' }} tickLine={false} axisLine={false} width={56} />
          <Tooltip formatter={(v: number) => fmtMoney(v, target)} labelStyle={{ color: '#342E28' }} />
          <Bar dataKey="net" name="Tutar" fill="#6B1A2C" radius={[3, 3, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function TopList({ rows, mode, target }: {
  rows: Array<{ key: string; name: string; value: number; unit?: string | null }>; mode: 'revenue' | 'qty'; target: string;
}) {
  if (!rows.length) return <p className="text-sm text-ink-400 py-6 text-center">Kayıt yok.</p>;
  const max = Math.max(...rows.map(r => Math.abs(r.value)), 1);
  return (
    <ol className="space-y-1.5" data-testid={`report-top-${mode}`}>
      {rows.map((r, i) => (
        <li key={r.key} className="text-sm">
          <div className="flex justify-between gap-2">
            <span className="truncate text-ink-700"><span className="text-ink-400 mr-1.5">{i + 1}.</span>{r.name}</span>
            <span className="font-medium text-ink-800 whitespace-nowrap">{mode === 'revenue' ? fmtMoney(r.value, target) : fmtQty(r.value, r.unit)}</span>
          </div>
          <div className="h-1.5 bg-ink-100 rounded-full mt-1"><div className="h-1.5 rounded-full bg-brand-600" style={{ width: `${(Math.abs(r.value) / max) * 100}%` }} /></div>
        </li>
      ))}
    </ol>
  );
}

export function CurrencyMix({ data, target }: { data: Array<{ currency: string; net: number; netTarget: number; pct: number }>; target: string }) {
  const positive = data.filter(d => d.netTarget > 0);
  if (!positive.length) return <p className="text-sm text-ink-400 py-6 text-center">Kayıt yok.</p>;
  return (
    <div className="flex items-center gap-4" data-testid="report-currency-mix">
      <div className="w-32 h-32 flex-shrink-0">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={positive} dataKey="netTarget" nameKey="currency" innerRadius={34} outerRadius={60} paddingAngle={2} stroke="none">
              {positive.map((_, i) => <Cell key={i} fill={PALETTE[i % PALETTE.length]} />)}
            </Pie>
            <Tooltip formatter={(v: number) => fmtMoney(v, target)} />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <ul className="space-y-1.5 text-sm min-w-0">
        {data.map((d, i) => (
          <li key={d.currency} className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-sm flex-shrink-0" style={{ background: PALETTE[i % PALETTE.length] }} />
            <span className="font-medium text-ink-800">{d.currency}</span>
            <span className="text-ink-500 truncate">{fmtMoney(d.net, d.currency)} · %{d.pct.toLocaleString('tr-TR')}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { saveRecord } from '@/lib/post-record';
import AppShell from '@/app/components/app-shell';
import Link from 'next/link';
import { Plus, Loader2, X, Factory, CheckCircle2, XCircle } from '@/app/components/icons';

export default function SubcontractorsPage() {
  const router = useRouter();
  const [list, setList] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [form, setForm] = useState({ name: '', contactPerson: '', phone: '', address: '', email: '' });

  const load = () => {
    setLoading(true);
    fetch('/api/subcontractors?all=1')
      .then(r => r.json())
      .then(d => { if (Array.isArray(d)) setList(d); })
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, []);

  const handleCreate = async () => {
    if (!form.name.trim()) return;
    setSaving(true);
    setSaveError('');
    const r = await saveRecord('/api/subcontractors', form);
    if (r.ok) { router.push(`/subcontractors/${r.id}`); return; }
    setSaveError(r.error);
    setSaving(false);
  };

  return (
    <AppShell>
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Factory className="w-5 h-5 text-amber-600" />
            <h1 className="page-title">Fasoncular</h1>
          </div>
          <button
            onClick={() => setShowModal(true)}
            className="flex items-center gap-2 px-3 py-1.5 bg-brand-700 hover:bg-brand-800 text-white rounded-lg text-sm font-medium"
          >
            <Plus className="w-4 h-4" /> Yeni Fasoncu
          </button>
        </div>

        {loading ? (
          <div className="flex justify-center py-16"><Loader2 className="w-8 h-8 animate-spin text-amber-500" /></div>
        ) : list.length === 0 ? (
          <div className="text-center py-16 bg-white rounded-xl shadow-card border border-ink-200/80">
            <Factory className="w-12 h-12 text-ink-300 mx-auto mb-3" />
            <p className="text-ink-400 text-sm mb-3">Henüz fasoncu eklenmedi</p>
            <button type="button" onClick={() => setShowModal(true)} className="inline-flex items-center gap-1.5 px-4 py-2 bg-brand-700 hover:bg-brand-800 text-white rounded-lg text-sm font-medium"><Plus className="w-4 h-4" /> Fasoncu ekle</button>
          </div>
        ) : (
          <div className="bg-white rounded-xl shadow-card overflow-hidden border border-ink-200/80">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-ink-50 border-b text-xs font-semibold text-ink-500 uppercase tracking-wide">
                  <th className="px-4 py-3 text-left">Fasoncu</th>
                  <th className="hidden sm:table-cell px-4 py-3 text-left">İletişim</th>
                  <th className="hidden sm:table-cell px-4 py-3 text-left">E-posta</th>
                  <th className="px-4 py-3 text-center">Durum</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {list.map((s: any) => (
                  <tr key={s.id} className="hover:bg-ink-50/60 cursor-pointer">
                    <td className="px-4 py-3">
                      <Link href={`/subcontractors/${s.id}`} className="block">
                        <p className="font-semibold text-ink-700">{s.name}</p>
                        {s.contactPerson && <p className="text-xs text-ink-400">{s.contactPerson}</p>}
                        {s.phone && <p className="sm:hidden text-xs text-ink-500">{s.phone}</p>}
                      </Link>
                    </td>
                    <td className="hidden sm:table-cell px-4 py-3 text-ink-600">{s.phone || <span className="text-ink-300">—</span>}</td>
                    <td className="hidden sm:table-cell px-4 py-3 text-ink-600">{s.email || <span className="text-ink-300">—</span>}</td>
                    <td className="px-4 py-3 text-center">
                      {s.isActive ? (
                        <span className="inline-flex items-center gap-1 text-xs text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full">
                          <CheckCircle2 className="w-3 h-3" /> Aktif
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs text-ink-500 bg-ink-100 px-2 py-0.5 rounded-full">
                          <XCircle className="w-3 h-3" /> Pasif
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setShowModal(false)} />
          <div className="relative bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden border border-ink-200/80">
            <div className="bg-brand-700 px-5 py-4 flex items-center justify-between">
              <h3 className="text-white font-bold text-sm flex items-center gap-2">
                <Factory className="w-4 h-4" /> Yeni Fasoncu
              </h3>
              <button onClick={() => setShowModal(false)} className="text-white/80 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              {[
                { key: 'name', label: 'Firma Adı *', placeholder: 'örn: ABC Üretim Ltd.' },
                { key: 'contactPerson', label: 'İletişim Kişisi', placeholder: 'örn: Ahmet Yılmaz' },
                { key: 'phone', label: 'Telefon', placeholder: '+90 555 000 00 00' },
                { key: 'email', label: 'E-posta', placeholder: 'info@firma.com' },
                { key: 'address', label: 'Adres', placeholder: 'Adres...' },
              ].map(({ key, label, placeholder }) => (
                <div key={key}>
                  <label className="block text-xs font-medium text-ink-600 mb-1">{label}</label>
                  <input
                    type={key === 'email' ? 'email' : 'text'}
                    value={(form as any)[key]}
                    onChange={e => setForm(p => ({ ...p, [key]: e.target.value }))}
                    placeholder={placeholder}
                    className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm outline-none focus:ring-2 focus:ring-brand-500"
                  />
                </div>
              ))}
              {saveError && <p role="alert" className="text-sm text-red-600">{saveError}</p>}
              <div className="flex gap-2 pt-1">
                <button
                  onClick={handleCreate}
                  disabled={saving || !form.name.trim()}
                  className="flex-1 flex items-center justify-center gap-2 py-2 bg-brand-700 hover:bg-brand-800 text-white rounded-lg text-sm font-semibold disabled:opacity-60"
                >
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                  Oluştur
                </button>
                <button onClick={() => setShowModal(false)} className="px-4 py-2 border border-ink-200 rounded-lg text-sm text-ink-600 hover:bg-ink-50">
                  İptal
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}

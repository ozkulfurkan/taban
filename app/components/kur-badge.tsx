/** "Kur takipli · USD 40,0000" rozeti (çek listeleri) */
export default function KurBadge({ cek }: { cek: { kurTakip?: boolean; kurDoviz?: string | null; kurAlisKuru?: number | null } }) {
  if (!cek?.kurTakip) return null;
  const kur = cek.kurAlisKuru != null ? cek.kurAlisKuru.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 4 }) : '';
  return (
    <span className="ml-1 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-violet-100 text-violet-800 whitespace-nowrap" data-testid="kur-badge"
      title="Kur takipli çek: alındığı günkü kur">
      Kur takipli{cek.kurDoviz ? ` · ${cek.kurDoviz} ${kur}` : ''}
    </span>
  );
}

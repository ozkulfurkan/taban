'use client';

import { useParams } from 'next/navigation';
import { SharedStatement } from '@/app/components/shared-statement';

// Linkin ayrıntılı ekstresi: tarih aralığı, borç / alacak ve yürüyen bakiye
export default function DetailedStatementPage() {
  const token = encodeURIComponent(String(useParams()?.token || ''));
  return <SharedStatement endpoint={`/api/public/statement/${token}`} invalidOn404 promo backHref={`/ekstre/${token}`} />;
}

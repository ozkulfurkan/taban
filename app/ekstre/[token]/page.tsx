'use client';

import { useParams } from 'next/navigation';
import { SimpleStatement } from '@/app/components/statement-simple';

export default function SharedStatementPage() {
  return <SimpleStatement token={String(useParams()?.token || '')} />;
}

'use client';

import { useParams } from 'next/navigation';
import PartyPaymentsPage from '@/app/components/party-payments-page';

export default function SupplierPaymentsPage() {
  const params = useParams();
  return <PartyPaymentsPage side="supplier" id={String(params?.id ?? '')} />;
}

'use client';

import { useParams } from 'next/navigation';
import PartyPaymentsPage from '@/app/components/party-payments-page';

export default function CustomerPaymentsPage() {
  const params = useParams();
  return <PartyPaymentsPage side="customer" id={String(params?.id ?? '')} />;
}

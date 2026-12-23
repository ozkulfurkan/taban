import HesaplayiciForm from '../form';

export default function HesaplayiciDetailPage({ params }: { params: { id: string } }) {
  return <HesaplayiciForm id={params.id} />;
}

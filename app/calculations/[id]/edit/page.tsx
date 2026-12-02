import { redirect } from 'next/navigation';

// B-3: eski hesaplamalar okunur kalır; düzenleme yerine detayda "Bu hesaplamadan ürün oluştur".
export default function EditCalculationPage({ params }: { params: { id: string } }) {
  redirect(`/calculations/${params.id}`);
}

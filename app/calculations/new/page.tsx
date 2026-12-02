import { redirect } from 'next/navigation';

// B-3: yeni maliyet hesabı ürün kartında yapılır (eski "Taban Hesaplama" formu kaldırıldı;
// eski kayıtlar Hesaplama Geçmişi'nde okunur ve "Bu hesaplamadan ürün oluştur" ile ürüne dönüştürülür).
export default function NewCalculationPage() {
  redirect('/products/new?from=maliyet');
}

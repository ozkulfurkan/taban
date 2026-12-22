import { redirect } from 'next/navigation';

// B-3: yeni maliyet hesabı Maliyet Hesaplama'da yapılır ve ürün kartına yazılır (eski "Taban Hesaplama" formu kaldırıldı;
// eski kayıtlar Hesaplama Geçmişi'nde okunur ve "Bu hesaplamadan ürün oluştur" ile ürüne dönüştürülür).
export default function NewCalculationPage() {
  redirect('/maliyet/yeni');
}

// Satış, iade, alış ve proforma detayının ortak alanları
export type PdfDoc = {
  title: string;           // "Satış Faturası", "Alış İadesi"...
  number: string;
  date: string;
  dueDate?: string | null;
  partyLabel: string;      // "Müşteri" / "Tedarikçi"
  partyName: string;
  companyName?: string | null;
  currency: string;
  lines: { code?: string | null; description: string; quantity: number; unit?: string; unitPrice: number | null; discount?: number; total: number }[];
  subtotal: number;
  vatRate?: number;
  vatAmount?: number;
  total: number;
  notes?: string | null;
};

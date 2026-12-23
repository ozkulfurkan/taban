export type Depot = { id: string; name: string };
export type DepotQty = Depot & { quantity: number };
/** Ana Depo kayıt değildir; adreslerde ve dağılımda bu kimlikle geçer */
export const MAIN_ID = 'ana';
export const MAIN_NAME = 'Ana Depo';

/** Seçilen depodaki miktar; dağılım yoksa (ek depo açılmamış) toplam stok */
export const depotQty = (depots: DepotQty[] | undefined, id: string, total: number) =>
  depots?.length ? depots.find(d => d.id === (id || MAIN_ID))?.quantity ?? 0 : total;

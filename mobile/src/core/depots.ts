import type { Depot } from './depot-qty';
import { useApi } from './query';

export * from './depot-qty';

/** Açık ek depolar. Firma ek depo açmadıysa liste boştur ve hiçbir ekranda depo seçimi çıkmaz. */
export const useDepots = (): Depot[] => {
  const q = useApi<Depot[]>('/api/warehouses', undefined, { retry: false });
  return Array.isArray(q.data) ? q.data : [];
};

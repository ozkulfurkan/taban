import { router, useLocalSearchParams } from 'expo-router';

import { NewDocument, parseDocKind } from '@/components/new-document';

// Belgeler sekmesinden yeni belge: kayıttan sonra belgenin detayı açılır
export default function NewDocumentScreen() {
  const params = useLocalSearchParams<{ kind?: string; partyId?: string; proforma?: string }>();
  return (
    <NewDocument
      kind={parseDocKind(params.kind)}
      proforma={params.proforma === '1' ? 'new' : undefined}
      initialPartyId={params.partyId}
      onSaved={d => router.replace(d.proforma ? `/belgeler/proforma/${d.id}?yeni=1` : `/belgeler/${d.purchase ? 'alis' : 'satis'}/${d.id}?yeni=1`)}
    />
  );
}

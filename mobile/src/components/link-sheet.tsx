import { useState } from 'react';
import * as Clipboard from 'expo-clipboard';
import { afterDialog, confirm, notify } from '@/core/dialog';
import { formatDate } from '@/core/format';
import { closeStatementLink, ensureStatementLink, shareStatementLink, type PartyKind, type ShareLink } from '@/core/statement';
import { Sheet } from './sheet';
import { T } from './ui';

/**
 * Ekstre linki. open: link yoksa oluşturur ve paylaşım menüsünü ("Merhaba, … linke tıklayın" metniyle) hemen açar.
 * manage: gönder, kopyala, yenile, kapat seçenekleri.
 */
export function useLinkSheet(kind: PartyKind, id: string, partyName: string, canWrite: boolean) {
  const [link, setLink] = useState<ShareLink | null>(null);
  const [busy, setBusy] = useState(false);

  const send = async (url: string) => {
    try {
      if ((await shareStatementLink(partyName, url)) === 'copied') notify('Mesaj kopyalandı', 'WhatsApp veya e-postaya yapıştırıp gönderebilirsiniz.');
    } catch (e: any) {
      // Kullanıcı paylaşımdan vazgeçtiyse (web: AbortError) uyarı gösterilmez
      if (e?.name !== 'AbortError') notify('Paylaşım açılamadı', e?.message || '');
    }
  };

  const open = async () => {
    setBusy(true);
    try {
      const l = await ensureStatementLink(kind, id);
      await send(l.url);
    } catch (e: any) {
      notify('Link alınamadı', e?.message || '');
    } finally {
      setBusy(false);
    }
  };

  const manage = async () => {
    setBusy(true);
    try { setLink(await ensureStatementLink(kind, id)); }
    catch (e: any) { notify('Link alınamadı', e?.message || ''); }
    finally { setBusy(false); }
  };

  const regenerate = async () => {
    if (!(await confirm('Yeni link oluşturulsun mu?', 'Daha önce gönderdiğiniz link artık açılmayacak.', 'Yeni link oluştur'))) return;
    try {
      const l = await ensureStatementLink(kind, id, true);
      await send(l.url);
    } catch (e: any) { notify('Link oluşturulamadı', e?.message || ''); }
  };

  const close = async () => {
    if (!(await confirm('Link kapatılsın mı?', 'Gönderdiğiniz link artık açılmayacak.', 'Linki kapat', true))) return;
    try { await closeStatementLink(kind, id); notify('Link kapatıldı'); }
    catch (e: any) { notify('Link kapatılamadı', e?.message || ''); }
  };

  const sheet = (
    <Sheet
      visible={!!link}
      onClose={() => setLink(null)}
      title="Ekstreyi link ile gönder"
      description={`Linki açan kişi ${partyName} hesap ekstresini giriş yapmadan görür. Ekstre her açılışta günceldir.`}
      actions={link ? [
        { label: 'Gönder', icon: 'share', onPress: () => { const u = link.url; afterDialog(() => send(u)); }, testID: 'link-send' },
        { label: 'Linki kopyala', icon: 'link', onPress: () => { void Clipboard.setStringAsync(link.url).then(() => afterDialog(() => notify('Link kopyalandı'))); }, testID: 'link-copy' },
        ...(canWrite ? [
          { label: 'Yeni link oluştur', icon: 'plus' as const, onPress: () => afterDialog(regenerate), testID: 'link-regenerate' },
          { label: 'Linki kapat', icon: 'alert' as const, destructive: true, onPress: () => afterDialog(close), testID: 'link-close' },
        ] : []),
      ] : []}
    >
      {link ? (
        <T variant="small" testID="link-info">
          Oluşturulma {formatDate(link.createdAt)} · {link.viewCount} kez görüntülendi
          {link.lastViewedAt ? ` · son ${formatDate(link.lastViewedAt)}` : ''}
        </T>
      ) : null}
    </Sheet>
  );

  return { open, manage, busy, sheet };
}

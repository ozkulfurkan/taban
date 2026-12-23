import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';

import { api } from '@/core/api';
import { useTheme } from '@/hooks/use-theme';
import { KeyboardSheet } from './keyboard-modal';
import { Button, Field, T } from './ui';

/** Yeni depo ya da depo adını değiştirme penceresi */
export function DepotNameSheet({ id, initial = '', onClose }: { id?: string; initial?: string; onClose: () => void }) {
  const c = useTheme();
  const qc = useQueryClient();
  const [name, setName] = useState(initial);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const save = async () => {
    if (!name.trim()) return setError('Depo adını yazın.');
    setSaving(true); setError('');
    try {
      await api(id ? `/api/warehouses/${id}` : '/api/warehouses', { method: id ? 'PATCH' : 'POST', body: { name: name.trim() } });
      await qc.invalidateQueries();
      onClose();
    } catch (e: any) { setError(e?.message || 'Kaydedilemedi'); } finally { setSaving(false); }
  };
  return (
    <KeyboardSheet onClose={onClose} testID="depot-sheet">
      <View style={{ gap: 16 }}>
        <T variant="heading">{id ? 'Depo adını değiştir' : 'Yeni depo'}</T>
        <Field label="Depo adı" value={name} onChangeText={setName} maxLength={60} placeholder="Örn. Mağaza deposu" autoFocus testID="depot-name" onSubmitEditing={() => { void save(); }} />
        {error ? <T color={c.danger} testID="depot-error">{error}</T> : null}
        <Button title={id ? 'Kaydet' : 'Depoyu aç'} onPress={save} loading={saving} testID="depot-save" />
      </View>
    </KeyboardSheet>
  );
}

import { Card, ListRow, T } from '@/components/ui';
import { UNIT_GROUPS, findUnit, unitLabel, unitOptions } from '@shared/units';
import { View } from 'react-native';
import { Picker } from './picker';

/** Seçili birim; dokununca bütün birimlerin aranabilir listesi açılır (web'deki gruplu listeyle aynı birimler) */
export function UnitField({ label = 'Birim', value, onPress, testID }: { label?: string; value: string; onPress: () => void; testID: string }) {
  return (
    <View style={{ gap: 6 }}>
      <T variant="label">{label}</T>
      <Card style={{ padding: 0, gap: 0 }}><ListRow title={unitLabel(value)} onPress={onPress} testID={testID} /></Card>
    </View>
  );
}

export function UnitPicker({ visible, units, onPick, onClose }: { visible: boolean; units: readonly string[]; onPick: (unit: string) => void; onClose: () => void }) {
  return (
    <Picker visible={visible} title="Birim" onClose={onClose}
      items={unitOptions(units).flatMap(g => g.units.map(u => ({
        id: u.key, title: u.label, right: UNIT_GROUPS.find(x => x.label === g.label)?.label, search: findUnit(u.key)?.aliases?.join(' '),
      })))}
      onPick={u => { onPick(u); onClose(); }} />
  );
}

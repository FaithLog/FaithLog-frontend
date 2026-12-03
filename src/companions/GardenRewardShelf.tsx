import {useRef, useState} from 'react';
import {Image, StyleSheet, Text, TextInput, View} from 'react-native';
import {Button} from '../components/ui';
import {colors} from '../theme';
import {companionStyles as styles} from './companionStyles';
import {rewardBackgrounds} from './gardenRewardAssets';
export function GardenRewardBackground({id}: {id?: string | null}) {
  const background = rewardBackgrounds.find(item => item.id === id);
  if (!background) return null;
  return <Image accessible={false} source={background.source()} resizeMode="cover" style={StyleSheet.absoluteFill} />;
}

export function CompanionBondPanel({peak, nickname, rename}: {
  peak: number; nickname: string | null; rename: (name: string) => Promise<void>;
}) {
  const [draft, setDraft] = useState(nickname ?? '');
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const lock = useRef(false);
  async function save() {
    if (lock.current || draft.trim() === (nickname ?? '')) return;
    lock.current = true;
    setSaving(true);
    setFailed(false);
    try {await rename(draft.trim());} catch {setFailed(true);}
    finally {lock.current = false; setSaving(false);}
  }
  return <View style={styles.card}>
    <Text accessibilityRole="header" style={styles.name}>친밀도 해금 · {peak}/100</Text>
    <Text style={styles.caption}>{peak < 30 ? '친밀도 30에서 별명 해금' : peak < 60 ? '친밀도 60에서 고유 반응 해금'
      : peak < 90 ? '친밀도 90에서 전용 장식 해금' : '전용 장식 해금 완료 · 정원 꾸미기에서 배치할 수 있어요.'}</Text>
    {peak >= 30 && <View style={styles.row}>
      <TextInput accessibilityLabel="동물 별명" placeholder="별명 입력" placeholderTextColor={colors.textSecondary}
        value={draft} onChangeText={setDraft} maxLength={32} editable={!saving}
        style={{borderWidth: 1, borderColor: colors.borderSoft, color: colors.textPrimary, padding: 8, flex: 1}} />
      <Button size="compact" disabled={saving || draft.trim() === (nickname ?? '')} accessibilityLabel="동물 별명 저장"
        onPress={() => void save()}>별명 저장</Button>
    </View>}
    {failed && <Text accessibilityRole="alert" style={styles.caption}>별명을 저장하지 못했어요.</Text>}
  </View>;
}

import {useMemo, useState} from 'react';
import {ActivityIndicator, Alert, Pressable, StyleSheet} from 'react-native';

import {IconexIcon} from '../components/IconexIcon';
import {colors, control, radius} from '../theme';
import {
  buildAnnouncementShareContent,
  buildPollShareContent,
  contentShareCoordinator,
  type ShareContent,
} from './contentSharing';

type Props =
  | {announcementId: number; campusId: number; categoryName: string; kind: 'announcement'; title: string}
  | {campusId: number; kind: 'poll'; pollId: number; title: string};

export function ContentShareActions(props: Props) {
  const [busy, setBusy] = useState(false);
  const content = useMemo<ShareContent | null>(() => {
    try {
      return props.kind === 'poll'
        ? buildPollShareContent(props)
        : buildAnnouncementShareContent(props);
    } catch {
      return null;
    }
  }, [props]);

  const share = async () => {
    if (busy) return;
    if (!content) {
      Alert.alert('공유를 사용할 수 없습니다', '현재 빌드의 공유 설정을 확인해 주세요.');
      return;
    }
    setBusy(true);
    try {
      const result = await contentShareCoordinator.share('link', content);
      if (result.status === 'busy') return;
    } catch {
      Alert.alert('공유하지 못했습니다', '잠시 후 다시 시도해 주세요.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Pressable
      accessibilityLabel="링크 공유"
      accessibilityRole="button"
      disabled={busy}
      accessibilityState={{busy, disabled: busy}}
      onPress={(event) => {
        event.stopPropagation();
        void share();
      }}
      style={({pressed}) => [styles.trigger, pressed && styles.pressed]}>
      {busy ? <ActivityIndicator size="small" color={colors.primary} /> : <IconexIcon name="share" size={20} strokeWidth={1.7} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressed: {opacity: 0.72},
  trigger: {alignItems: 'center', alignSelf: 'flex-end', backgroundColor: colors.surface, borderRadius: radius.control,
    flexShrink: 0, height: control.compactHeight, justifyContent: 'center', width: control.compactHeight},
});

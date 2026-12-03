import {useEffect, useState} from 'react';
import {Image, Pressable, StyleSheet, Text, useWindowDimensions, View} from 'react-native';

import {getNewFriendsAnnouncementTime, saveNewFriendsAnnouncementTime} from '../api/tokenStorage';
import {AppModal} from '../components/AppModal';
import {colors} from '../theme';

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const poster = require('../../assets/companions/new-friends-poster.webp');
let shownThisLaunch = false;

export function NewFriendsAnnouncement() {
  const {width, height} = useWindowDimensions();
  const cardWidth = Math.min(width - 40, (height - 160) * 0.8, 400);
  const [endsAt, setEndsAt] = useState<number | null>(null);

  useEffect(() => {
    if (shownThisLaunch) return;
    let active = true;
    async function checkAnnouncement() {
      const [firstShown, hiddenUntil] = await Promise.all([
        getNewFriendsAnnouncementTime('firstShown'),
        getNewFriendsAnnouncementTime('hiddenUntil'),
      ]);
      const now = Date.now();
      const expiry = (firstShown ?? now) + 3 * WEEK_MS;
      if (!active || shownThisLaunch || now >= expiry || now < (hiddenUntil ?? 0)) return;

      if (firstShown === null) {
        await saveNewFriendsAnnouncementTime('firstShown', now);
      }
      if (!active || shownThisLaunch) return;
      shownThisLaunch = true;
      setEndsAt(expiry);
    }
    void checkAnnouncement().catch(() => undefined);
    return () => {active = false;};
  }, []);

  useEffect(() => {
    if (endsAt === null) return;
    const timer = setTimeout(() => setEndsAt(null), Math.max(0, endsAt - Date.now()));
    return () => clearTimeout(timer);
  }, [endsAt]);

  if (endsAt === null || cardWidth <= 0) return null;

  const close = () => setEndsAt(null);
  const hideForWeek = () => {
    close();
    void saveNewFriendsAnnouncementTime('hiddenUntil', Date.now() + WEEK_MS).catch(() => undefined);
  };

  return (
    <AppModal animationType="fade" onRequestClose={close} transparent visible>
      <View style={styles.backdrop}>
        <View accessibilityViewIsModal style={[styles.card, {width: cardWidth}]}>
          <Image
            accessibilityLabel="새 친구들이 왔어요! 금빛 망토 고양이와 겨울 한정 순록, 눈올빼미"
            accessible
            resizeMode="contain"
            source={poster}
            style={styles.poster}
          />
          <Pressable accessibilityLabel="닫기" accessibilityRole="button" onPress={close} style={styles.close}>
            <Text style={styles.closeText}>×</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={hideForWeek} style={styles.hide}>
            <Text style={styles.hideText}>일주일 동안 안 보기</Text>
          </Pressable>
        </View>
      </View>
    </AppModal>
  );
}

const styles = StyleSheet.create({
  backdrop: {alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.55)', flex: 1, justifyContent: 'center'},
  card: {backgroundColor: colors.surface, borderRadius: 24, overflow: 'hidden'},
  poster: {aspectRatio: 4 / 5, width: '100%'},
  close: {
    alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.65)', borderRadius: 22,
    height: 44, justifyContent: 'center', position: 'absolute', right: 8, top: 8, width: 44,
  },
  closeText: {color: '#fff', fontSize: 28, lineHeight: 32},
  hide: {alignItems: 'center', justifyContent: 'center', minHeight: 52, padding: 12},
  hideText: {color: colors.textPrimary, fontSize: 15, fontWeight: '600'},
});

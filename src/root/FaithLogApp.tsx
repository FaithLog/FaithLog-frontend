import {createCompanionServerApi} from '../companions/companionServerApi';
import {companionAppearanceStorage} from '../companions/companionAppearanceStorage';
import {companionPendingStorage} from '../companions/companionPendingStorage';
import {pickValidationFieldErrors} from '../api/validationErrors';
import {
  type Dispatch,
  type ComponentProps,
  type PropsWithChildren,
  type SetStateAction,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Alert,
  AppState,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  Text,
  StatusBar,
  View,
} from 'react-native';

import {
  createCampus,
  deleteMyAccount,
  FaithLogApiError,
  fetchCampusDetail,
  fetchChargeSummary,
  fetchCurrentUser,
  fetchDevotionMonthlySummary,
  fetchMyDutyAssignment,
  fetchMyCampuses,
  fetchPrayerWeek,
  joinCampus,
} from '../api/client';
import {getApiErrorPresentation} from '../api/errorPolicy';
import {
  clearCurrentUserCache,
  readCurrentUserCache,
  subscribeCurrentUserCache,
} from '../api/currentUserCache';
import {
  clearTokens,
  getAuthSessionGeneration,
  getStoredAuthSession,
  getStoredTokens,
  isAuthSessionRequestAllowed,
  markAuthSessionClosing,
  saveSelectedCampusId,
  StaleAuthSessionReadError,
  type AuthSessionGeneration,
} from '../api/tokenStorage';
import type {
  ApiError,
  CampusDetail,
  CampusMembershipSummary,
  ChargeSummary,
  CurrentUser,
  DevotionMonthlySummary,
  PrayerWeekSummary,
  UserRole,
} from '../api/types';
import {NewFriendsAnnouncement} from '../companions/NewFriendsAnnouncement';
import {CompanionProvider, isCompanionPreviewEnabled, useCompanions} from '../companions/CompanionProvider';
import {CompanionGarden} from '../companions/CompanionGarden';
import {CompanionPages} from '../companions/CompanionPages';
import {BibleQuizScreen} from '../quiz/BibleQuizScreen';
import {createBibleQuizApi, quizProgressStorage} from '../quiz/bibleQuizApi';
import {getMissionPeriodKeys, type CompanionPage} from '../companions/companionModel';
import {AdminScreen} from '../admin/AdminScreen';
import {
  getAuthenticatedAnalyticsScreen,
  getPublicAnalyticsScreen,
} from '../analytics/analyticsScreenState';
import {
  trackCampusJoinComplete,
  trackDeepLinkLoginRequired,
  trackDeepLinkOpened,
  trackDeepLinkOpenFailed,
} from '../analytics/appAnalytics';
import {runWithCompletionEvent} from '../analytics/trackedApiSuccess';
import {useAnalyticsScreen} from '../analytics/useAnalyticsScreen';
import {isActiveDutyForRequest} from '../admin/adminMemberDutyFilter';
import {
  createContentDeepLinkDeduper,
  parseContentDeepLink,
  type ContentDeepLinkTarget,
} from '../sharing/contentSharing';
import {
  clearPendingContentRoute,
  consumePendingContentRoute,
  setPendingContentRoute,
} from '../sharing/pendingContentRoute';
import {ServiceAdminScreen} from '../admin/ServiceAdminScreen';
import {type AuthFieldErrors} from '../auth/authForms';
import type {AuthGateState} from '../auth/authGate';
import {expireMissingAuthSession, resolveCurrentAccessToken} from '../auth/accessTokenResolver';
import {shouldHandleRequestError} from '../auth/requestErrorLineage';
import {createSessionExpirationHandler, subscribeSessionExpiration} from '../auth/sessionExpiration';
import {bootstrapAuthGate} from '../auth/authGate';
import {
  LoginForm as LoginWithPasswordResetForm,
  SignupForm as EmailVerifiedSignupForm,
} from '../auth/PublicAuthForms';
import {
  prepareCurrentSessionLogout,
  type PreparedLogout,
} from '../auth/session';
import {trackLocalSessionCleanup} from '../auth/localCleanupBarrier';
import {beginFcmTransitionCleanup} from '../auth/fcmTransitionCleanup';
import {
  type CampusCreateFormValues,
  type InviteCodeFormValues,
  validateCampusCreateForm,
  validateInviteCodeForm,
} from '../campus/campusForms';
import {
  Body,
  BottomNav,
  Button,
  Card,
  Conflict,
  DangerConfirmSheet,
  Empty,
  ErrorState,
  Eyebrow,
  FaithLogHeaderIconButton,
  FaithLogHeaderPillButton,
  FaithLogHeaderTopRow,
  ListRow,
  Loading,
  Offline,
  PermissionDenied,
  Screen,
  TextField,
  Title,
} from '../components/ui';
import {IconexIcon, type IconexIconName} from '../components/IconexIcon';
import {AppModal, AppModalInsetProvider} from '../components/AppModal';
import {
  type AdminModeRoute,
  getAdminModeRoutes,
  getAvailableRoutes,
  getRouteLabel,
  getUserBottomNavActiveRoute,
  isUserBottomNavVisibleRoute,
  type ShellRoute,
  USER_BOTTOM_NAV_ROUTES,
} from '../navigation/shellRoutes';
import {useAndroidShellLayoutInsets} from '../navigation/shellLayout';
import {getShellScrollOwner} from '../navigation/shellScrollOwnership';
import {DevotionScreen} from '../devotion/DevotionScreen';
import {MonthlyCalendarScreen} from '../devotion/MonthlyCalendarScreen';
import {CoffeeDutyScreen} from '../coffee/CoffeeDutyScreen';
import {MealDutyScreen} from '../meal/MealDutyScreen';
import {HomeDutyManagementCards} from '../duty/HomeDutyManagementCards';
import {
  HomeAnnouncementCapabilitySection,
  MemberAnnouncementCapabilityRoute,
} from '../announcements/AnnouncementCapabilitySurfaces';
import {
  createCampusNavigationIntentCoordinator,
  enqueueCampusNavigationRecovery,
  handleInitialAnnouncementNotificationOpen,
  resolveAnnouncementDeepLinkCampus,
  type CampusNavigationIntent,
  type CampusNavigationIntentCoordinator,
} from '../announcements/announcementDeepLink';
import {isAnnouncementCapabilityEnabled} from '../announcements/announcementEnvironment';
import {
  initialAnnouncementCacheSession,
  transitionAnnouncementCacheSession,
} from '../announcements/announcementCacheSession';
import {
  clearAllAnnouncementImageCaches,
  clearAnnouncementImageCacheForUser,
} from '../announcements/announcementImageRuntime';
import {clearAllPrivateDocumentCaches} from '../media/privateDocumentCache';
import {mealApi} from '../meal/mealApi';
import {YearlyRecapHomeCard} from '../recap/YearlyRecapHomeCard';
import {YearlyRecapScreen} from '../recap/YearlyRecapScreen';
import {useYearlyRecapExperience} from '../recap/useYearlyRecapExperience';
import type {YearlyRecap} from '../recap/yearlyRecapTypes';
import {WeeklyMaterialsScreen} from '../weeklyMaterials/WeeklyMaterialsScreen';
import {isWeeklyMaterialCapabilityEnabled} from '../weeklyMaterials/weeklyMaterialEnvironment';
import {getWeeklyMaterialRuntimeApi} from '../weeklyMaterials/weeklyMaterialRuntime';
import {openWeeklyMaterialPdf} from '../weeklyMaterials/weeklyMaterialNativeRuntime';
import type {WeeklyMaterialType} from '../weeklyMaterials/weeklyMaterialTypes';
import {HomeShepherdAttendanceSection} from '../shepherdAttendance/HomeShepherdAttendanceSection';
import {ShepherdAttendanceScreen} from '../shepherdAttendance/ShepherdAttendanceScreen';
import {getShepherdAttendanceRuntimeApi} from '../shepherdAttendance/shepherdAttendanceRuntime';
import {isCampusRequestReady} from './campusRequestGuard';
import {isShepherdAttendanceCapabilityEnabled} from '../shepherdAttendance/shepherdAttendanceEnvironment';
import type {ShepherdAttendanceHome} from '../shepherdAttendance/shepherdAttendanceTypes';
import {clearRecentShepherdGroups} from '../shepherdAttendance/recentShepherdGroup';
import {
  deactivateCurrentFcmToken,
  ensureAutomaticFcmRegistration,
  inspectFcmRegistrationStatusWithCleanup,
  registerCurrentFcmToken,
  registerFcmTokenValue,
  runAccountDeletionWithFcmPreflight,
  type FcmRegistrationStatus,
} from '../notifications/fcmRegistration';
import {isFcmRuntimeEnabled} from '../notifications/fcmEnvironment';
import {initializeNativeFirebaseMessaging} from '../notifications/nativeFirebaseMessaging';
import {createNotificationOperationCoordinator, type NotificationOperationIdentity} from '../notifications/notificationOperationCoordinator';
import {
  getInitialNotificationOpenPayload,
  openNotificationSettings,
  subscribeDeviceFcmTokenRefresh,
  subscribeNotificationOpenPayload,
} from '../notifications/notificationAdapter';
import {
  parsePushNotificationOpenPayload,
  resolveNotificationPollTarget,
  type PollOpenTarget,
} from '../notifications/pushNavigation';
import {PaymentScreen} from '../payments/PaymentScreen';
import {invalidatePaymentContextCache} from '../payments/paymentContextCache';
import {PollScreen} from '../polls/PollScreen';
import {getPollNoticeCapabilities} from '../polls/notice/pollNoticeCapabilities';
import {PrayerScreen, type PrayerEntryMode} from '../prayers/PrayerScreen';
import {ProfileNameEditor} from '../profile/ProfileNameEditor';
import {ProfilePasswordChangeScreen} from '../profile/ProfilePasswordChangeScreen';
import {
  applyProfileUserUpdate,
  applyRefreshedAuthState,
} from '../profile/profileNameEdit';
import {colors, radius, spacing} from '../theme';
import {isCurrentRequest, settleIndependently} from '../utils/requestIdentity';
import {formatCompactWon} from '../utils/money';

const initialState: AuthGateState = {
  status: 'loading',
  message: '저장된 세션을 확인하고 있어요.',
};
const ACCOUNT_DELETE_CONFIRM_TEXT = '회원탈퇴';

type EntryTarget =
  | 'login'
  | 'signup'
  | 'inviteCode'
  | 'campusCreate'
  | 'campusSelect'
  | 'campusDetail';

type AppMessage = {
  tone: 'info' | 'warning' | 'success';
  title: string;
  message: string;
} | null;

type NotificationWeeklyMaterialTarget = {
  highlight: WeeklyMaterialType;
  requestKey: number;
  weekStartDate: string;
};

type SetAuthState = Dispatch<SetStateAction<AuthGateState>>;

type SignedOutAuthState = Extract<AuthGateState, {status: 'signedOut'}>;
type PrepareLogout = (userId?: number) => Promise<PreparedLogout>;
type LogoutAuthTransition = {
  cancelled?: boolean;
  initialState: SignedOutAuthState;
  remoteState: Promise<SignedOutAuthState | null> | null;
};

const LOCAL_LOGOUT_FAILURE_WARNING =
  '보호된 화면은 닫았지만 기기의 로그인 정보를 완전히 삭제하지 못했습니다. 앱을 다시 열면 로그인 상태가 복원될 수 있으니 이 기기 사용을 중단하고 고객지원에 문의해 주세요.';

export async function beginLogoutAuthTransition(
  userId: number,
  prepareLogout: PrepareLogout = prepareCurrentSessionLogout,
): Promise<LogoutAuthTransition> {
  invalidatePaymentContextCache();
  try {
    const prepared = await prepareLogout(userId);
    const remoteState = Promise.resolve()
      .then(() => prepared.completeRemoteLogout())
      .then<SignedOutAuthState | null>((result) =>
        result.status === 'signedOutWithRemoteWarning'
          ? {status: 'signedOut', warning: result.message}
          : null,
      )
      .catch<SignedOutAuthState>(() => ({
        status: 'signedOut',
        warning: '이 기기에서는 로그아웃했지만 서버 로그아웃 확인은 완료하지 못했습니다.',
      }));

    return {initialState: {status: 'signedOut'}, remoteState};
  } catch (error) {
    if (error instanceof StaleAuthSessionReadError) {
      return {cancelled: true, initialState: {status: 'signedOut'}, remoteState: null};
    }
    return {
      initialState: {status: 'signedOut', warning: LOCAL_LOGOUT_FAILURE_WARNING},
      remoteState: null,
    };
  }
}

export function purgePaymentContextForAuthState(
  status: AuthGateState['status'],
  invalidate: () => void = invalidatePaymentContextCache,
) {
  if (status !== 'authenticated') invalidate();
}

export function applyAuthResultIfCurrent(
  epoch: number,
  currentEpoch: number,
  apply: () => void,
) {
  if (epoch === currentEpoch) apply();
}

export async function finalizeAccountDeletionTeardown(
  clear: () => Promise<unknown>,
  invalidate: () => void = invalidatePaymentContextCache,
) {
  try {
    const cleared = await clear();
    if (cleared === false) {
      return '로그인 세션이 변경되어 이 기기의 이전 로그인 정보 정리를 확인하지 못했습니다.';
    }
    return null;
  } catch {
    return '계정은 삭제됐지만 이 기기의 로그인 정보 정리를 완료하지 못했습니다.';
  } finally {
    invalidate();
  }
}

export function beginAccountDeletionTeardown(
  transitionToPublic: () => void,
  clear: () => Promise<unknown>,
  invalidate: () => void = invalidatePaymentContextCache,
  beginRemoteCleanup: (generation?: number) => Promise<void> = beginFcmTransitionCleanup,
  remoteCleanupGeneration?: number,
) {
  invalidate();
  transitionToPublic();
  void beginRemoteCleanup(remoteCleanupGeneration);
  const cleanup = clear();
  trackLocalSessionCleanup(cleanup);
  return finalizeAccountDeletionTeardown(() => cleanup, () => {});
}

export function attachAccountDeletionCleanupWarning(
  current: AuthGateState,
  warning: string,
): AuthGateState {
  return current.status === 'signedOut' ? {...current, warning} : current;
}

export function applyCompletedAccountDeletionTeardown(
  cleanupWarning: string | undefined,
  transitionToPublic: () => void,
  clear: () => Promise<unknown>,
  invalidate: () => void,
  onWarning: (warning: string) => void,
  generation?: AuthSessionGeneration,
) {
  const teardown = beginAccountDeletionTeardown(
    transitionToPublic,
    clear,
    invalidate,
    async () => undefined,
    generation,
  );
  // The backend deletion and public transition are already terminal. Surface a
  // known durable-claim warning immediately instead of waiting for local
  // SecureStore cleanup, which may remain pending at the OS boundary.
  if (cleanupWarning) onWarning(cleanupWarning);
  return teardown.then((localWarning) => {
    const warning = cleanupWarning ?? localWarning;
    if (!cleanupWarning && localWarning) onWarning(localWarning);
    return warning;
  });
}

export function beginProtectedLogoutUiTeardown(
  transitionToSignedOut: () => void,
  invalidate: () => void = invalidatePaymentContextCache,
) {
  clearCurrentUserCache();
  clearPendingContentRoute();
  invalidate();
  transitionToSignedOut();
}

type CardState<T> =
  | {status: 'idle'}
  | {status: 'loading'}
  | {status: 'success'; data: T}
  | {status: 'error'; error: ApiError};

type HomeCardKey = 'overview' | 'devotion' | 'charges' | 'polls' | 'prayers';

type HomePrayerEntryVariant = 'default' | 'suggestion' | 'always';

type NotificationUiState =
  | {status: 'checking'}
  | {status: 'registering'}
  | {status: 'deactivating'}
  | {status: 'error'; error: ApiError}
  | {status: 'dismissed'}
  | FcmRegistrationStatus;


export function FaithLogApp() {
  const androidShellInsets = useAndroidShellLayoutInsets();
  const [authState, setAuthState] = useState<AuthGateState>(initialState);
  const authStateRef = useRef<AuthGateState>(authState);
  authStateRef.current = authState;
  const [entryTarget, setEntryTarget] = useState<EntryTarget | null>(null);
  const [route, setRoute] = useState<ShellRoute>('userHome');
  const [announcementInitialId, setAnnouncementInitialId] = useState<number | null>(null);
  const [announcementOpenRequestKey, setAnnouncementOpenRequestKey] = useState(0);
  const [notificationPollTarget, setNotificationPollTarget] = useState<PollOpenTarget | null>(null);
  const [notificationWeeklyMaterialTarget, setNotificationWeeklyMaterialTarget] =
    useState<NotificationWeeklyMaterialTarget | null>(null);
  const [gardenOpenRequest, setGardenOpenRequest] = useState<{generation: number; key: number} | null>(null);
  const initialAuthenticatedRouteAppliedRef = useRef(false);
  const initialNotificationOpenHandledRef = useRef(false);
  const notificationOpenSequenceRef = useRef(0);
  const contentDeepLinkSequenceRef = useRef(0);
  const contentDeepLinkDeduperRef = useRef(createContentDeepLinkDeduper());
  const campusNavigationIntentRef = useRef(createCampusNavigationIntentCoordinator());
  const announcementCacheSessionRef = useRef(initialAnnouncementCacheSession);
  const autoFcmRegistrationAttemptRef = useRef<string | null>(null);
  const authTransitionEpoch = useRef(0);
  const clearAppMessage = () => {};
  const ignoreAppMessage = (_notice: AppMessage) => {};
  const publicAuthMode =
    authState.status === 'signedOut' ||
    authState.status === 'sessionExpired' ||
    authState.status === 'configurationError';
  useAnalyticsScreen(getPublicAnalyticsScreen(authState.status, entryTarget));
  const RootContainer = Platform.OS === 'android' ? View : SafeAreaView;
  const notificationSessionUserId = authState.status === 'authenticated'
    ? authState.user.id
    : null;

  const retryBootstrap = () => {
    const epoch = ++authTransitionEpoch.current;
    setEntryTarget(null);
    clearAppMessage();
    setAuthState({status: 'loading', message: '세션을 다시 확인하고 있어요.'});
    void bootstrapAuthGate().then((result) => applyAuthResultIfCurrent(
      epoch, authTransitionEpoch.current, () => setAuthState(result),
    ));
  };

  const openContentDeepLink = useCallback(async (target: ContentDeepLinkTarget) => {
    const requestSequence = ++contentDeepLinkSequenceRef.current;
    const current = authStateRef.current;
    if (current.status !== 'authenticated') {
      setPendingContentRoute(target);
      trackDeepLinkLoginRequired(target.type);
      setEntryTarget('login');
      return;
    }

    const requestGeneration = getAuthSessionGeneration();
    let navigationState = current;
    if (current.selectedCampus.campusId !== target.campusId) {
      try {
        const accessToken = await resolveCurrentAccessToken(() => {
          setAuthState({status: 'sessionExpired', message: '로그인이 만료되었습니다. 다시 로그인해 주세요.'});
        });
        if (!accessToken) return;
        const refreshed = await refreshAuthenticatedCampusState(
          accessToken,
          current,
          target.campusId,
          requestGeneration,
          false,
        );
        if (
          requestSequence !== contentDeepLinkSequenceRef.current ||
          requestGeneration !== getAuthSessionGeneration()
        ) return;
        if (refreshed.status !== 'authenticated' || refreshed.selectedCampus.campusId !== target.campusId) {
          trackDeepLinkOpenFailed(target.type, 'permission_denied');
          Alert.alert('콘텐츠를 열 수 없습니다', '현재 계정으로 접근할 수 있는 캠퍼스의 콘텐츠만 확인할 수 있습니다.');
          return;
        }
        navigationState = refreshed;
        setAuthState((latest) => applyRefreshedAuthState(
          latest,
          refreshed,
          requestGeneration,
          getAuthSessionGeneration(),
          readCurrentUserCache(requestGeneration, refreshed.user.id),
        ));
        await saveSelectedCampusId(target.campusId);
      } catch {
        if (requestSequence !== contentDeepLinkSequenceRef.current) return;
        trackDeepLinkOpenFailed(target.type, 'request_failed');
        Alert.alert('콘텐츠를 열 수 없습니다', '잠시 후 다시 시도해 주세요.');
        return;
      }
    }

    if (requestSequence !== contentDeepLinkSequenceRef.current) return;
    const availableRoutes = getAvailableRoutes(navigationState.user, navigationState.selectedCampus);
    const nextRoute: ShellRoute = target.type === 'poll' ? 'polls' : 'announcements';
    if (!availableRoutes.includes(nextRoute)) {
      trackDeepLinkOpenFailed(target.type, 'permission_denied');
      return;
    }
    if (target.type === 'poll') {
      setAnnouncementInitialId(null);
      setNotificationPollTarget({campusId: target.campusId, pollId: target.contentId});
    } else {
      setNotificationPollTarget(null);
      setAnnouncementInitialId(target.contentId);
      setAnnouncementOpenRequestKey((value) => value >= Number.MAX_SAFE_INTEGER ? 1 : value + 1);
    }
    setNotificationWeeklyMaterialTarget(null);
    setRoute(nextRoute);
    trackDeepLinkOpened(target.type);
  }, []);

  useEffect(() => subscribeSessionExpiration(createSessionExpirationHandler(
    getAuthSessionGeneration,
    () => {
      authTransitionEpoch.current += 1;
      invalidatePaymentContextCache();
      setAuthState({
        status: 'sessionExpired',
        message: '로그인이 만료되었습니다. 다시 로그인해 주세요.',
      });
    },
  )), []);

  useEffect(() => subscribeCurrentUserCache(({generation, user}) => {
    if (generation !== getAuthSessionGeneration()) return;
    setAuthState((current) => applyProfileUserUpdate(
      current,
      user,
      generation,
      getAuthSessionGeneration(),
    ));
  }), []);

  useEffect(() => {
    const epoch = authTransitionEpoch.current;
    void initializeNativeFirebaseMessaging();
    void bootstrapAuthGate().then((result) => applyAuthResultIfCurrent(
      epoch, authTransitionEpoch.current, () => setAuthState(result),
    ));
  }, []);

  useEffect(() => {
    purgePaymentContextForAuthState(authState.status);
    if (authState.status !== 'authenticated' && authState.status !== 'noCampus') {
      clearCurrentUserCache();
      clearRecentShepherdGroups();
      setNotificationWeeklyMaterialTarget(null);
    }
  }, [authState.status]);

  useEffect(() => {
    const transition = transitionAnnouncementCacheSession(
      announcementCacheSessionRef.current,
      {
        authStatus: authState.status,
        capabilityEnabled: isAnnouncementCapabilityEnabled(),
        userId: authState.status === 'authenticated' || authState.status === 'noCampus'
          ? authState.user.id
          : null,
      },
    );
    announcementCacheSessionRef.current = transition.state;
    if (transition.action.type === 'clearAll') {
      trackLocalSessionCleanup(clearAllAnnouncementImageCaches());
      trackLocalSessionCleanup(clearAllPrivateDocumentCaches());
    } else if (transition.action.type === 'clearUser') {
      trackLocalSessionCleanup(clearAnnouncementImageCacheForUser(transition.action.userId));
      trackLocalSessionCleanup(clearAllPrivateDocumentCaches());
    }
  }, [authState]);

  useEffect(() => {
    if (authState.status !== 'authenticated' || !isFcmRuntimeEnabled()) {
      autoFcmRegistrationAttemptRef.current = null;
      return undefined;
    }

    const generation = getAuthSessionGeneration();
    const userId = authState.user.id;
    let active = true;
    let unsubscribe = () => {};

    void initializeNativeFirebaseMessaging().then(() => {
      if (!active) {
        return;
      }

      unsubscribe = subscribeDeviceFcmTokenRefresh((token) => {
        void getStoredAuthSession(generation)
          .then((session) => {
            if (
              !active ||
              !isAuthSessionRequestAllowed(generation) ||
              !session.accessToken ||
              session.generation !== generation
            ) {
              return null;
            }

            return registerFcmTokenValue(
              session.accessToken,
              userId,
              token,
              generation,
            );
          })
          .catch(() => null);
      });
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [authState]);

  useEffect(() => {
    if (authState.status !== 'authenticated' || !isFcmRuntimeEnabled()) {
      return undefined;
    }

    const registrationKey = String(authState.user.id);

    if (autoFcmRegistrationAttemptRef.current === registrationKey) {
      return undefined;
    }

    autoFcmRegistrationAttemptRef.current = registrationKey;
    const generation = getAuthSessionGeneration();
    const userId = authState.user.id;
    let active = true;

    void initializeNativeFirebaseMessaging()
      .then(() => getStoredAuthSession(generation))
      .then((session) => {
        if (
          !active ||
          !isAuthSessionRequestAllowed(generation) ||
          !session.accessToken ||
          session.generation !== generation
        ) {
          return null;
        }

        return ensureAutomaticFcmRegistration(
          session.accessToken,
          userId,
          generation,
          () => active && isAuthSessionRequestAllowed(generation),
        );
      })
      .catch((error) => {
        if (!active) {
          return;
        }

        const apiError = toApiError(error, '기기 알림을 자동으로 연결하지 못했습니다.');

        if (apiError.kind === 'sessionExpired') {
          setAuthState({status: 'sessionExpired', message: apiError.message});
        }
      });

    return () => {
      active = false;
    };
  }, [authState]);

  useEffect(() => {
    if (authState.status !== 'authenticated') {
      initialAuthenticatedRouteAppliedRef.current = false;
      setRoute('userHome');
      return;
    }

    const routes = getAvailableRoutes(authState.user, authState.selectedCampus);

    if (!initialAuthenticatedRouteAppliedRef.current) {
      initialAuthenticatedRouteAppliedRef.current = true;
      setRoute(routes[0]!);
      return;
    }

    if (!routes.includes(route)) {
      setRoute(routes[0]!);
    }
  }, [authState, route]);

  useEffect(() => {
    const subscribedAuthState = authStateRef.current;
    if (
      subscribedAuthState.status !== 'authenticated' ||
      subscribedAuthState.user.id !== notificationSessionUserId
    ) {
      initialNotificationOpenHandledRef.current = false;
      notificationOpenSequenceRef.current += 1;
      setNotificationPollTarget(null);
      return undefined;
    }

    let active = true;
    const recoverCampusNavigation = (
      intent: CampusNavigationIntent,
      requestGeneration: AuthSessionGeneration,
      requestUserId: number,
    ) => enqueueCampusNavigationRecovery({
      coordinator: campusNavigationIntentRef.current,
      intent,
      isSessionCurrent: () => {
        const current = authStateRef.current;
        return active &&
          isAuthSessionRequestAllowed(requestGeneration) &&
          (current.status === 'authenticated' || current.status === 'noCampus') &&
          current.user.id === requestUserId;
      },
      persistCampusId: saveSelectedCampusId,
      readAuthoritativeCampusId: () => {
        const current = authStateRef.current;
        return current.status === 'authenticated' ? current.selectedCampus.campusId : null;
      },
    });
    const handlePayload = async (payload: unknown) => {
      const requestAuthState = authStateRef.current;
      if (
        requestAuthState.status !== 'authenticated' ||
        requestAuthState.user.id !== notificationSessionUserId
      ) return;
      const pushCapabilities = {
        pollOpenEnabled: getPollNoticeCapabilities().canReadNotice,
      };
      const target = parsePushNotificationOpenPayload(payload, pushCapabilities);

      if (target.status === 'invalid') {
        return;
      }
      const requestSequence = ++notificationOpenSequenceRef.current;
      const campusNavigationIntent = campusNavigationIntentRef.current.begin();
      const requestGeneration = getAuthSessionGeneration();
      let navigationCommitted = false;

      try {
        let navigationState: Extract<AuthGateState, {status: 'authenticated'}> = requestAuthState;
        let navigationGeneration: number | null = null;

        if (
          (target.route === 'announcements' || target.route === 'weeklyMaterials') &&
          target.params.campusId !== undefined
        ) {
          const resolution = await resolveAnnouncementDeepLinkCampus({
            currentCampusId: requestAuthState.selectedCampus.campusId,
            targetCampusId: target.params.campusId,
            refreshCampus: async (targetCampusId) => {
              const accessToken = await resolveCurrentAccessToken(() => {
                setAuthState({
                  status: 'sessionExpired',
                  message: '로그인이 만료되었습니다. 다시 로그인해 주세요.',
                });
              });
              if (!accessToken) return null;

              const refreshed = await refreshAuthenticatedCampusState(
                accessToken,
                requestAuthState,
                targetCampusId,
                requestGeneration,
                false,
              );
              if (
                !active ||
                requestSequence !== notificationOpenSequenceRef.current ||
                !campusNavigationIntentRef.current.isCurrent(campusNavigationIntent) ||
                requestGeneration !== getAuthSessionGeneration() ||
                refreshed.status !== 'authenticated'
              ) {
                return null;
              }

              if (refreshed.selectedCampus.campusId === targetCampusId) {
                navigationState = refreshed;
                navigationGeneration = requestGeneration;
              }

              return refreshed.selectedCampus.campusId;
            },
          });

          if (
            !active ||
            requestSequence !== notificationOpenSequenceRef.current ||
            !campusNavigationIntentRef.current.isCurrent(campusNavigationIntent)
          ) return;
          if (resolution.status === 'unavailable') {
            Alert.alert('자료를 열 수 없습니다', '현재 계정에 활성화된 캠퍼스의 자료만 확인할 수 있습니다.');
            return;
          }
          // Even when the target matches the current snapshot, commit that
          // campus through the queue. An older cross-campus save may already be
          // in flight and must be followed by this newer selection.
          navigationGeneration ??= requestGeneration;
        }

        const routes = getAvailableRoutes(navigationState.user, navigationState.selectedCampus);
        if (!routes.includes(target.route)) return;

        const pollResolution = resolveNotificationPollTarget(
          target,
          navigationState.selectedCampus.campusId,
          pushCapabilities,
        );
        if (pollResolution.status === 'rejected') {
          return;
        }
        const pollOpenTarget = pollResolution.pollTarget;

        const refreshed = navigationState;
        const commitGeneration = navigationGeneration;
        navigationCommitted = await campusNavigationIntentRef.current.enqueue({
          apply: () => {
            if (commitGeneration !== null) {
              setAuthState((current) => applyRefreshedAuthState(
                current,
                refreshed,
                commitGeneration,
                getAuthSessionGeneration(),
                readCurrentUserCache(commitGeneration, refreshed.user.id),
              ));
            }
            if (target.route === 'announcements') {
              setNotificationPollTarget(null);
              setNotificationWeeklyMaterialTarget(null);
              setAnnouncementInitialId(target.params.announcementId ?? null);
              setAnnouncementOpenRequestKey((current) =>
                current >= Number.MAX_SAFE_INTEGER ? 1 : current + 1);
            } else if (target.route === 'polls') {
              setAnnouncementInitialId(null);
              setNotificationWeeklyMaterialTarget(null);
              setNotificationPollTarget(pollOpenTarget);
            } else if (target.route === 'weeklyMaterials') {
              setAnnouncementInitialId(null);
              setNotificationPollTarget(null);
              setNotificationWeeklyMaterialTarget(
                typeof target.params.weekStartDate === 'string'
                  ? {
                    highlight: 'SUNDAY_SHARING_SHEET',
                    requestKey: requestSequence,
                    weekStartDate: target.params.weekStartDate,
                  }
                  : null,
              );
            } else {
              setAnnouncementInitialId(null);
              setNotificationPollTarget(null);
              setNotificationWeeklyMaterialTarget(null);
            }
            setGardenOpenRequest(target.params.openGarden && isCompanionPreviewEnabled()
              ? {generation: requestGeneration, key: requestSequence}
              : null);
            setRoute(target.route);
          },
          intent: campusNavigationIntent,
          isLatest: () => requestSequence === notificationOpenSequenceRef.current,
          isSessionCurrent: () => active && isAuthSessionRequestAllowed(requestGeneration),
          persist: () => saveSelectedCampusId(refreshed.selectedCampus.campusId),
        });
      } catch (error) {
        if (
          !active ||
          requestSequence !== notificationOpenSequenceRef.current ||
          !campusNavigationIntentRef.current.isCurrent(campusNavigationIntent)
        ) return;
        const apiError = toApiError(error, '알림의 자료를 열지 못했습니다.');
        if (apiError.kind === 'sessionExpired') {
          setAuthState({status: 'sessionExpired', message: apiError.message});
          return;
        }
        Alert.alert('자료를 열 수 없습니다', '캠퍼스 정보를 확인한 뒤 다시 시도해 주세요.');
      } finally {
        if (
          !navigationCommitted &&
          requestSequence === notificationOpenSequenceRef.current &&
          campusNavigationIntentRef.current.isCurrent(campusNavigationIntent)
        ) {
          await recoverCampusNavigation(
            campusNavigationIntent,
            requestGeneration,
            requestAuthState.user.id,
          ).catch(() => false);
        }
      }
    };

    if (!initialNotificationOpenHandledRef.current) {
      initialNotificationOpenHandledRef.current = true;
      const initialCampusIntent = campusNavigationIntentRef.current.begin();
      const initialGeneration = getAuthSessionGeneration();
      void handleInitialAnnouncementNotificationOpen({
        getPayload: getInitialNotificationOpenPayload,
        handlePayload,
        isActive: () => active,
        isCurrent: () => campusNavigationIntentRef.current.isCurrent(initialCampusIntent),
        readSequence: () => notificationOpenSequenceRef.current,
      }).finally(async () => {
        if (campusNavigationIntentRef.current.isCurrent(initialCampusIntent)) {
          await recoverCampusNavigation(
            initialCampusIntent,
            initialGeneration,
            subscribedAuthState.user.id,
          ).catch(() => false);
        }
      }).catch(() => false);
    }

    const unsubscribe = subscribeNotificationOpenPayload((payload) => {
      void handlePayload(payload);
    });

    return () => {
      active = false;
      notificationOpenSequenceRef.current += 1;
      unsubscribe();
    };
  }, [notificationSessionUserId]);

  useEffect(() => {
    let active = true;
    const handleUrl = (rawUrl: string | null | undefined) => {
      if (!active || !rawUrl) return;
      const target = parseContentDeepLink(rawUrl);
      if (!target) return;
      if (!contentDeepLinkDeduperRef.current.shouldOpen(target)) return;
      void openContentDeepLink(target);
    };
    const subscription = Linking.addEventListener('url', ({url}) => handleUrl(url));
    void Linking.getInitialURL().then(handleUrl).catch(() => undefined);
    return () => {
      active = false;
      subscription.remove();
    };
  }, [openContentDeepLink]);

  useEffect(() => {
    if (authState.status !== 'authenticated') return;
    const pending = consumePendingContentRoute();
    if (!pending) return;
    contentDeepLinkDeduperRef.current.clear();
    void openContentDeepLink(pending);
  }, [authState.status, openContentDeepLink]);

  return (
    <AppModalInsetProvider bottomInset={androidShellInsets.bottomNavInset}>
      <StatusBar barStyle="dark-content" />
      <RootContainer
        style={[
          styles.safeArea,
          Platform.OS === 'android' ? {paddingTop: androidShellInsets.topSafeInset} : null,
          publicAuthMode ? styles.authSafeArea : null,
        ]}>
        <KeyboardAvoidingView
          behavior="padding"
          enabled={Platform.OS === 'ios'}
          keyboardVerticalOffset={0}
          style={styles.keyboardRoot}>
          {publicAuthMode ? (
            <ScrollView
              contentContainerStyle={styles.authScrollContent}
              keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}>
              {renderAuthState({
                announcementInitialId,
                announcementOpenRequestKey,
                campusNavigation: campusNavigationIntentRef.current,
                clearNotice: clearAppMessage,
                entryTarget,
                openEntryTarget: setEntryTarget,
                retry: retryBootstrap,
                route,
                setAuthState,
                setNotice: ignoreAppMessage,
                setRoute,
                setAnnouncementInitialId,
                state: authState,
              })}
            </ScrollView>
          ) : authState.status === 'authenticated' ? (
            <Screen variant="appShell">
              <AuthenticatedShell
                announcementInitialId={announcementInitialId}
                announcementOpenRequestKey={announcementOpenRequestKey}
                campusNavigation={campusNavigationIntentRef.current}
                entryTarget={entryTarget}
                gardenOpenRequestKey={gardenOpenRequest?.generation === getAuthSessionGeneration() ? gardenOpenRequest.key : null}
                notificationPollTarget={notificationPollTarget}
                notificationWeeklyMaterialTarget={notificationWeeklyMaterialTarget}
                onNotificationPollTargetHandled={() => setNotificationPollTarget(null)}
                onNotificationWeeklyMaterialTargetHandled={() => setNotificationWeeklyMaterialTarget(null)}
                openEntryTarget={setEntryTarget}
                route={route}
                setAuthState={setAuthState}
                setNotice={ignoreAppMessage}
                setRoute={setRoute}
                setAnnouncementInitialId={setAnnouncementInitialId}
                state={authState}
              />
            </Screen>
          ) : (
            <Screen>
              <ScrollView
                contentContainerStyle={styles.content}
                keyboardShouldPersistTaps="handled">
                {renderAuthState({
                  announcementInitialId,
                  announcementOpenRequestKey,
                  campusNavigation: campusNavigationIntentRef.current,
                  clearNotice: clearAppMessage,
                  entryTarget,
                  openEntryTarget: setEntryTarget,
                  retry: retryBootstrap,
                  route,
                  setAuthState,
                  setNotice: ignoreAppMessage,
                  setRoute,
                  setAnnouncementInitialId,
                  state: authState,
                })}
              </ScrollView>
            </Screen>
          )}
        </KeyboardAvoidingView>
      </RootContainer>
    </AppModalInsetProvider>
  );
}

function renderAuthState({
  announcementInitialId,
  announcementOpenRequestKey,
  campusNavigation,
  clearNotice,
  entryTarget,
  openEntryTarget,
  retry,
  route,
  setAuthState,
  setNotice,
  setRoute,
  setAnnouncementInitialId,
  state,
}: {
  announcementInitialId: number | null;
  announcementOpenRequestKey: number;
  campusNavigation: CampusNavigationIntentCoordinator;
  clearNotice: () => void;
  entryTarget: EntryTarget | null;
  openEntryTarget: (target: EntryTarget | null) => void;
  retry: () => void;
  route: ShellRoute;
  setAuthState: SetAuthState;
  setNotice: (notice: AppMessage) => void;
  setRoute: (route: ShellRoute) => void;
  setAnnouncementInitialId: (id: number | null) => void;
  state: AuthGateState;
}) {
  switch (state.status) {
    case 'loading':
      return <LaunchAuthCheckScreen message={state.message} />;
    case 'signedOut': {
      const publicAuthEntry = renderPublicAuthEntry({
        clearNotice,
        entryTarget: entryTarget === 'signup' ? 'signup' : 'login',
        openEntryTarget,
        setAuthState,
      });

      return state.warning ? (
        <>
          <Card>
            <Eyebrow>로그아웃 확인 필요</Eyebrow>
            <Body>{state.warning}</Body>
          </Card>
          {publicAuthEntry}
        </>
      ) : (
        publicAuthEntry
      );
    }
    case 'sessionExpired':
      if (entryTarget === 'login' || entryTarget === 'signup') {
        return renderPublicAuthEntry({
          clearNotice,
          entryTarget,
          openEntryTarget,
          setAuthState,
        });
      }

      return (
        <SessionExpiredScreen
          message={state.message}
          onLoginPress={() => openEntryTarget('login')}
          onSignupPress={() => openEntryTarget('signup')}
        />
      );
    case 'noCampus':
      return (
        <NoCampusOnboarding
          clearNotice={clearNotice}
          entryTarget={entryTarget}
          openEntryTarget={openEntryTarget}
          setAuthState={setAuthState}
          user={state.user}
        />
      );
    case 'permissionDenied':
      return (
        <PermissionDenied
          title="접근 권한이 필요합니다"
          message={state.message}
          actionLabel="이전 화면으로"
          actionAccessibilityLabel="권한 부족 안내 후 이전 화면으로 이동"
          onActionPress={retry}
        />
      );
    case 'conflict':
      return (
        <Conflict
          title="최신 상태 확인이 필요합니다"
          message={state.message}
          actionLabel="다시 불러오기"
          actionAccessibilityLabel="충돌 상태에서 최신 데이터 다시 불러오기"
          onActionPress={retry}
        />
      );
    case 'offline':
      return (
        <Offline
          title="네트워크 연결이 불안정합니다"
          message={state.message}
          actionLabel="다시 시도"
          actionAccessibilityLabel="오프라인 상태에서 다시 시도"
          onActionPress={retry}
        />
      );
    case 'configurationError':
      return (
        <StatusCard
          eyebrow="환경 설정"
          title="API 서버 주소를 확인해 주세요"
          message={state.message}
          primaryLabel="다시 확인"
          primaryAccessibilityLabel="API 서버 환경 설정을 다시 확인"
          onPrimaryPress={retry}
          tone="danger"
        />
      );
    case 'error':
      return (
        <ErrorState
          title="앱 시작 중 문제가 발생했습니다"
          message={state.message}
          actionLabel="다시 시도"
          actionAccessibilityLabel="앱 시작 오류 후 다시 시도"
          onActionPress={retry}
        />
      );
    case 'authenticated':
      return (
        <AuthenticatedShell
          announcementInitialId={announcementInitialId}
          announcementOpenRequestKey={announcementOpenRequestKey}
          campusNavigation={campusNavigation}
          entryTarget={entryTarget}
          openEntryTarget={openEntryTarget}
          setAuthState={setAuthState}
          setNotice={setNotice}
          state={state}
          route={route}
          setRoute={setRoute}
          setAnnouncementInitialId={setAnnouncementInitialId}
        />
      );
    default:
      return assertNever(state);
  }
}

function renderPublicAuthEntry({
  clearNotice,
  entryTarget,
  openEntryTarget,
  setAuthState,
}: {
  clearNotice: () => void;
  entryTarget: 'login' | 'signup';
  openEntryTarget: (target: EntryTarget | null) => void;
  setAuthState: SetAuthState;
}) {
  if (entryTarget === 'signup') {
    return (
      <EmailVerifiedSignupForm
        clearNotice={clearNotice}
        onSignupComplete={() => {
          openEntryTarget('login');
        }}
        switchToLogin={() => openEntryTarget('login')}
      />
    );
  }

  return (
    <LoginWithPasswordResetForm
      clearNotice={clearNotice}
      onLoginFailed={clearPendingContentRoute}
      onLoginComplete={(nextState) => {
        setAuthState(nextState);
        if (nextState.status === 'authenticated') {
          openEntryTarget(null);
        }
        if (nextState.status === 'noCampus') {
          openEntryTarget(null);
        }
      }}
      switchToSignup={() => {
        clearPendingContentRoute();
        openEntryTarget('signup');
      }}
    />
  );
}

function NoCampusOnboarding({
  clearNotice,
  entryTarget,
  openEntryTarget,
  setAuthState,
  user,
}: {
  clearNotice: () => void;
  entryTarget: EntryTarget | null;
  openEntryTarget: (target: EntryTarget | null) => void;
  setAuthState: SetAuthState;
  user: Extract<AuthGateState, {status: 'noCampus'}>['user'];
}) {
  const canCreateCampus = canCreateCampusWithRole(user.role);

  if (entryTarget === 'inviteCode') {
    return (
      <InviteCodeForm
        clearNotice={clearNotice}
        onCancel={() => openEntryTarget(null)}
        onComplete={(nextState, _campusName) => {
          openEntryTarget(null);
          setAuthState(nextState);
        }}
        onSessionExpired={(message) => setAuthState({status: 'sessionExpired', message})}
        user={user}
      />
    );
  }

  if (entryTarget === 'campusCreate' && canCreateCampus) {
    return (
      <CampusCreateGate
        canCreateCampus={canCreateCampus}
        clearNotice={clearNotice}
        onCancel={() => openEntryTarget(null)}
        onComplete={(nextState, _campusName) => {
          openEntryTarget(null);
          setAuthState(nextState);
        }}
        onInvitePress={() => openEntryTarget('inviteCode')}
        onSessionExpired={(message) => setAuthState({status: 'sessionExpired', message})}
        user={user}
      />
    );
  }

  return (
    <NoCampusEntryScreen
      canCreateCampus={canCreateCampus}
      userName={user.name}
      onCampusCreatePress={() => openEntryTarget('campusCreate')}
      onInviteCodePress={() => openEntryTarget('inviteCode')}
    />
  );
}

function LaunchAuthCheckScreen({message}: {message: string}) {
  return (
    <View style={styles.launchFrame}>
      <Image
        accessibilityLabel="FaithLog 앱 로고"
        accessibilityRole="image"
        resizeMode="cover"
        source={require('../../assets/launch-logo.png')}
        style={styles.launchLogo}
      />
      <Text style={styles.launchTitle}>FaithLog</Text>
      <Text style={styles.launchSubtitle}>경건생활과 공동체 운영을 확인하고 있어요</Text>
      <View style={styles.launchLoadingCard}>
        <View style={styles.loadingDot} />
        <View style={styles.launchLoadingText}>
          <Text style={styles.launchLoadingTitle}>세션 확인 중</Text>
          <Text style={styles.launchLoadingHelper}>{message}</Text>
        </View>
      </View>
    </View>
  );
}

function SessionExpiredScreen({
  message,
  onLoginPress,
  onSignupPress,
}: {
  message: string;
  onLoginPress: () => void;
  onSignupPress: () => void;
}) {
  return (
    <View style={styles.onboardingFrame}>
      <OnboardingHeader title="세션 만료" />
      <View style={styles.centerStateCard}>
        <View style={styles.centerStateIcon}>
          <Text style={styles.centerStateIconText}>!</Text>
        </View>
        <Text style={styles.centerStateTitle}>다시 로그인해 주세요</Text>
        <Text style={styles.centerStateMessage}>{message}</Text>
        <View style={styles.sessionExpiredActions}>
          <AuthButton
            accessibilityLabel="세션 만료 후 회원가입 화면으로 이동"
            onPress={onSignupPress}
            variant="secondary">
            회원가입
          </AuthButton>
          <AuthButton
            accessibilityLabel="세션 만료 후 로그인 화면으로 이동"
            onPress={onLoginPress}>
            로그인
          </AuthButton>
        </View>
      </View>
    </View>
  );
}

function NoCampusEntryScreen({
  canCreateCampus,
  onCampusCreatePress,
  onInviteCodePress,
  userName,
}: {
  canCreateCampus: boolean;
  onCampusCreatePress: () => void;
  onInviteCodePress: () => void;
  userName: string;
}) {
  return (
    <View style={styles.onboardingFrame}>
      <OnboardingHeader title="캠퍼스 참여" />
      <View style={styles.centerStateCard}>
        <View style={styles.centerStateIcon}>
          <Text style={styles.centerStateIconText}>F</Text>
        </View>
        <Text style={styles.centerStateTitle}>{userName}님, 캠퍼스에 참여해 주세요</Text>
        <Text style={styles.centerStateMessage}>
          {canCreateCampus
            ? '초대코드가 있으면 참여하고, 새 공동체를 운영하려면 캠퍼스를 만들 수 있어요.'
            : '캠퍼스 관리자에게 받은 초대코드로 참여할 수 있어요.'}
        </Text>
        <View style={styles.centerStateActions}>
          <AuthButton
            accessibilityLabel="캠퍼스 초대코드 입력 화면으로 이동"
            onPress={onInviteCodePress}
            variant={canCreateCampus ? 'secondary' : 'primary'}>
            초대코드로 참여
          </AuthButton>
          {canCreateCampus ? (
            <AuthButton
              accessibilityLabel="캠퍼스 생성 화면으로 이동"
              onPress={onCampusCreatePress}>
              새 캠퍼스 만들기
            </AuthButton>
          ) : null}
        </View>
        <Text style={styles.centerStateHelper}>
          참여 후 경건 체크, 투표, 납부 기능을 사용할 수 있어요.
        </Text>
      </View>
    </View>
  );
}

function CampusCreateGate({
  canCreateCampus,
  clearNotice,
  onCancel,
  onComplete,
  onInvitePress,
  onSessionExpired,
  user,
}: {
  canCreateCampus: boolean;
  clearNotice: () => void;
  onCancel: () => void;
  onComplete: (
    state: Extract<AuthGateState, {status: 'authenticated'}>,
    campusName: string,
  ) => void;
  onInvitePress: () => void;
  onSessionExpired: (message: string) => void;
  user: CurrentUser;
}) {
  if (!canCreateCampus) {
    return (
      <View style={styles.onboardingFrame}>
        <OnboardingHeader title="캠퍼스 만들기" />
        <View style={styles.roleGateCard}>
          <Text style={styles.roleGateTitle}>새 캠퍼스를 만들 수 없어요</Text>
          <View style={styles.roleGateChip}>
            <Text style={styles.roleGateChipText}>초대코드로 참여 가능</Text>
          </View>
          <Text style={styles.roleGateMessage}>
            캠퍼스 관리자에게 받은 초대코드를 입력해 참여해 주세요.
          </Text>
          <View style={styles.centerStateActions}>
            <AuthButton
              accessibilityLabel="캠퍼스 생성 권한 안내 닫기"
              onPress={onCancel}
              variant="secondary">
              취소
            </AuthButton>
            <AuthButton
              accessibilityLabel="권한 안내 후 초대코드 입력으로 이동"
              onPress={onInvitePress}>
              초대코드로 참여
            </AuthButton>
          </View>
        </View>
      </View>
    );
  }

  return (
    <CampusCreateForm
      clearNotice={clearNotice}
      onCancel={onCancel}
      onComplete={onComplete}
      onSessionExpired={onSessionExpired}
      user={user}
    />
  );
}

function OnboardingHeader({context, title}: {context?: string; title: string}) {
  return (
    <View style={styles.onboardingHeader}>
      <View style={styles.authBrandChip}>
        <Text style={styles.authBrandChipText}>{context ?? 'FaithLog'}</Text>
      </View>
      <Text style={styles.onboardingTitle}>{title}</Text>
    </View>
  );
}

function InviteCodeForm({
  clearNotice,
  onCancel,
  onComplete,
  onSessionExpired,
  user,
}: {
  clearNotice: () => void;
  onCancel: () => void;
  onComplete: (
    state: Extract<AuthGateState, {status: 'authenticated'}>,
    campusName: string,
  ) => void;
  onSessionExpired: (message: string) => void;
  user: CurrentUser;
}) {
  const [values, setValues] = useState<InviteCodeFormValues>({inviteCode: ''});
  const [fieldErrors, setFieldErrors] = useState<AuthFieldErrors<keyof InviteCodeFormValues>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const submit = async () => {
    if (submitting) {
      return;
    }

    clearNotice();
    setFormError(null);
    const result = validateInviteCodeForm(values);
    setFieldErrors(result.fieldErrors);

    if (!result.valid) {
      return;
    }

    setSubmitting(true);
    try {
      const accessToken = await resolveCurrentAccessToken(() => {
        onSessionExpired('로그인이 만료되었습니다. 다시 로그인해 주세요.');
      });
      if (!accessToken) return;

      const joined = await runWithCompletionEvent(
        () => joinCampus(accessToken, result.payload),
        trackCampusJoinComplete,
      );
      const nextState = await resolveAuthenticatedCampusState(
        accessToken,
        user,
        joined.campusId,
      );
      onComplete(nextState, joined.campusName);
    } catch (error) {
      await applyCampusFormError(error, {
        fallback: '초대코드로 캠퍼스에 참여하지 못했습니다.',
        onSessionExpired,
        setFieldErrors: (message) =>
          setFieldErrors((current) => ({...current, inviteCode: message})),
        setFormError,
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={styles.onboardingFrame}>
      <OnboardingHeader title="캠퍼스 참여" />
      <View style={styles.inviteIntroCard}>
        <Text style={styles.inviteIntroTitle}>초대코드를 입력해주세요</Text>
        <Text style={styles.inviteIntroBody}>
          관리자에게 받은 초대코드로 캠퍼스에 참여할 수 있어요
        </Text>
      </View>
      <TextField
        accessibilityLabel="캠퍼스 초대코드 입력"
        autoCapitalize="characters"
        error={fieldErrors.inviteCode}
        helper="영문 대문자, 숫자, 하이픈 형식으로 입력해 주세요."
        label="초대코드"
        onChangeText={(inviteCode) => setValues({inviteCode})}
        onSubmitEditing={submit}
        placeholder="BD-1CAMP-A8F2"
        returnKeyType="done"
        textContentType="none"
        value={values.inviteCode}
      />
      {formError ? <InlineError message={formError} /> : null}
      <View style={styles.onboardingActionSpacer} />
      <View style={[styles.authActionRow, styles.onboardingSubmitActions]}>
        <AuthButton
          accessibilityLabel="초대코드 입력 취소"
          disabled={submitting}
          onPress={onCancel}
          variant="secondary">
          나중에
        </AuthButton>
        <AuthButton
          accessibilityLabel="초대코드로 캠퍼스 참여"
          disabled={submitting}
          onPress={submit}>
          {submitting ? '참여 중...' : '참여하기'}
        </AuthButton>
      </View>
    </View>
  );
}

function CampusCreateForm({
  clearNotice,
  onCancel,
  onComplete,
  onSessionExpired,
  user,
}: {
  clearNotice: () => void;
  onCancel: () => void;
  onComplete: (
    state: Extract<AuthGateState, {status: 'authenticated'}>,
    campusName: string,
  ) => void;
  onSessionExpired: (message: string) => void;
  user: CurrentUser;
}) {
  const [values, setValues] = useState<CampusCreateFormValues>({
    description: '',
    name: '',
    region: '',
  });
  const [fieldErrors, setFieldErrors] = useState<AuthFieldErrors<keyof CampusCreateFormValues>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const submit = async () => {
    if (submitting) {
      return;
    }

    clearNotice();
    setFormError(null);
    const result = validateCampusCreateForm(values);
    setFieldErrors(result.fieldErrors);

    if (!result.valid) {
      return;
    }

    setSubmitting(true);
    try {
      const accessToken = await resolveCurrentAccessToken(() => {
        onSessionExpired('로그인이 만료되었습니다. 다시 로그인해 주세요.');
      });
      if (!accessToken) return;

      const created = await createCampus(accessToken, result.payload);
      const nextState = await resolveAuthenticatedCampusState(
        accessToken,
        user,
        created.campusId,
      );
      onComplete(nextState, created.name);
    } catch (error) {
      if (error instanceof FaithLogApiError) setFieldErrors((current) => ({...current, ...pickValidationFieldErrors(error.detail, ['name', 'region', 'description'])}));
      await applyCampusFormError(error, {
        fallback: '캠퍼스를 생성하지 못했습니다.',
        onSessionExpired,
        setFormError,
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={styles.onboardingFrame}>
      <OnboardingHeader title="캠퍼스 만들기" />
      <View style={styles.roleGateCard}>
        <Text style={styles.roleGateTitle}>새 캠퍼스 시작</Text>
        <View style={styles.roleGateChip}>
          <Text style={styles.roleGateChipText}>운영 정보 입력</Text>
        </View>
      </View>
      <View style={styles.campusFormCard}>
        <Text style={styles.campusFormTitle}>새 캠퍼스 정보</Text>
        <Text style={styles.campusFormBody}>
          캠퍼스 이름과 지역을 입력하면 바로 운영을 시작할 수 있어요.
        </Text>
        <TextField
          accessibilityLabel="캠퍼스 이름 입력"
          autoCapitalize="words"
          error={fieldErrors.name}
          label="캠퍼스 이름"
          onChangeText={(name) => setValues((current) => ({...current, name}))}
          placeholder="분당 1캠"
          returnKeyType="next"
          textContentType="none"
          value={values.name}
        />
        <TextField
          accessibilityLabel="캠퍼스 지역 입력"
          autoCapitalize="words"
          error={fieldErrors.region}
          label="지역"
          onChangeText={(region) => setValues((current) => ({...current, region}))}
          placeholder="분당"
          returnKeyType="next"
          textContentType="none"
          value={values.region}
        />
        <TextField
          accessibilityLabel="캠퍼스 설명 입력"
          autoCapitalize="sentences"
          error={fieldErrors.description}
          label="설명"
          onChangeText={(description) =>
            setValues((current) => ({...current, description}))
          }
          onSubmitEditing={submit}
          placeholder="분당 대학부 1캠퍼스"
          returnKeyType="done"
          textContentType="none"
          value={values.description}
        />
        {formError ? <InlineError message={formError} /> : null}
      </View>
      <View style={styles.onboardingActionSpacer} />
      <View style={[styles.authActionRow, styles.onboardingSubmitActions]}>
        <AuthButton
          accessibilityLabel="캠퍼스 생성 취소"
          disabled={submitting}
          onPress={onCancel}
          variant="secondary">
          취소
        </AuthButton>
        <AuthButton
          accessibilityLabel="캠퍼스 생성 제출"
          disabled={submitting}
          onPress={submit}>
          {submitting ? '생성 중...' : '생성하기'}
        </AuthButton>
      </View>
    </View>
  );
}

function AuthButton({
  accessibilityLabel,
  children,
  disabled = false,
  onPress,
  variant = 'primary',
}: PropsWithChildren<{
  accessibilityLabel: string;
  disabled?: boolean;
  onPress: () => void;
  variant?: 'primary' | 'secondary';
}>) {
  return (
    <Pressable
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      accessibilityState={{disabled}}
      disabled={disabled}
      onPress={onPress}
      style={({pressed}) => [
        styles.authButton,
        variant === 'primary' ? styles.authButtonPrimary : styles.authButtonSecondary,
        disabled ? styles.authButtonDisabled : null,
        pressed ? styles.authButtonPressed : null,
      ]}>
      <Text
        ellipsizeMode="tail"
        numberOfLines={1}
        style={[
          styles.authButtonText,
          variant === 'primary' ? styles.authButtonTextPrimary : styles.authButtonTextSecondary,
        ]}>
        {children}
      </Text>
    </Pressable>
  );
}

function InlineError({message}: {message: string}) {
  return (
    <View accessibilityRole="alert" style={styles.inlineError}>
      <Text style={styles.inlineErrorText}>{message}</Text>
    </View>
  );
}

async function resolveAuthenticatedCampusState(
  accessToken: string,
  fallbackUser: CurrentUser,
  preferredCampusId: number,
): Promise<Extract<AuthGateState, {status: 'authenticated'}>> {
  const [user, campuses] = await Promise.all([
    fetchCurrentUser(accessToken).catch(() => fallbackUser),
    fetchMyCampuses(accessToken),
  ]);
  const activeCampuses = campuses.filter((campus) => campus.status === 'ACTIVE');
  const selectedCampus =
    activeCampuses.find((campus) => campus.campusId === preferredCampusId) ??
    activeCampuses[0];

  if (!selectedCampus) {
    throw new FaithLogApiError({
      kind: 'error',
      message: '캠퍼스 참여 후 ACTIVE 캠퍼스 목록을 확인하지 못했습니다.',
    });
  }

  await saveSelectedCampusId(selectedCampus.campusId);

  return {
    status: 'authenticated',
    user,
    activeCampuses,
    selectedCampus,
  };
}

async function refreshAuthenticatedCampusState(
  accessToken: string,
  current: Extract<AuthGateState, {status: 'authenticated'}>,
  preferredCampusId = current.selectedCampus.campusId,
  generation = getAuthSessionGeneration(),
  persistSelection = true,
): Promise<Extract<AuthGateState, {status: 'authenticated' | 'noCampus'}>> {
  const [user, campuses] = await Promise.all([
    fetchCurrentUser(accessToken, generation).catch(() => current.user),
    fetchMyCampuses(accessToken),
  ]);
  const activeCampuses = campuses.filter((campus) => campus.status === 'ACTIVE');

  if (activeCampuses.length === 0) {
    if (persistSelection) await saveSelectedCampusId(null);
    return {
      status: 'noCampus',
      user: readCurrentUserCache(generation, user.id) ?? user,
    };
  }

  const selectedCampus =
    activeCampuses.find((campus) => campus.campusId === preferredCampusId) ??
    activeCampuses.find((campus) => campus.campusId === current.selectedCampus.campusId) ??
    activeCampuses[0]!;

  if (persistSelection) await saveSelectedCampusId(selectedCampus.campusId);

  return {
    status: 'authenticated',
    user: readCurrentUserCache(generation, user.id) ?? user,
    activeCampuses,
    selectedCampus,
  };
}

async function applyCampusFormError(
  error: unknown,
  options: {
    fallback: string;
    onSessionExpired: (message: string) => void;
    setFieldErrors?: (message: string) => void;
    setFormError: (message: string | null) => void;
  },
) {
  if (error instanceof FaithLogApiError) {
    if (error.detail.kind === 'sessionExpired') {
      if (error.detail.authSessionGeneration !== undefined) {
        expireMissingAuthSession(error.detail.authSessionGeneration);
      }
      options.setFormError(null);
      options.onSessionExpired(error.detail.message);
      return;
    }

    const message = getCampusActionErrorMessage(error.detail, options.fallback);

    if (
      options.setFieldErrors &&
      (error.detail.code === 'CAMPUS_INVALID_INVITE_CODE' || error.detail.status === 404)
    ) {
      options.setFieldErrors(message);
      options.setFormError(null);
      return;
    }

    options.setFormError(message);
    return;
  }

  options.setFormError(options.fallback);
}

function getCampusActionErrorMessage(error: ApiError, fallback: string) {
  if (error.code === 'CAMPUS_MEMBER_ACTIVE_DUTY_CONFLICT') {
    return '이전 캠퍼스의 커피 또는 밥 담당 해제를 먼저 완료한 뒤 다시 참여해 주세요.';
  }
  if (error.kind === 'conflict' && error.code === 'CAMPUS_ALREADY_JOINED') {
    return '이미 참여 중인 캠퍼스입니다.';
  }

  return getApiErrorPresentation(error, {
    conflictMessage: '이미 처리된 요청입니다. 캠퍼스 목록을 다시 확인해 주세요.',
    defaultMessage: fallback,
    permissionMessage: '캠퍼스 생성 또는 참여 권한이 없습니다.',
  }).message;
}

function canCreateCampusWithRole(role: UserRole) {
  return role === 'MANAGER' || role === 'ADMIN';
}

export function getApiErrorMessage(error: ApiError, context: 'login' | 'signup') {
  if (error.code === 'LOGOUT_CLEANUP_PENDING') return error.message;
  switch (error.kind) {
    case 'sessionExpired':
      return context === 'login'
        ? '이메일 또는 비밀번호를 다시 확인해 주세요.'
        : '인증 세션이 만료되었습니다. 다시 시도해 주세요.';
    case 'permissionDenied':
      return '권한이 없어 요청을 완료하지 못했습니다.';
    case 'conflict':
      return context === 'signup'
        ? '이미 사용 중인 회원 정보가 있습니다.'
        : getApiErrorPresentation(error).message;
    case 'offline':
      return getApiErrorPresentation(error).message;
    case 'error':
      return getApiErrorPresentation(error).message;
    default:
      return assertNever(error.kind);
  }
}

type StatusCardProps = {
  eyebrow: string;
  title: string;
  message: string;
  primaryLabel: string;
  primaryAccessibilityLabel: string;
  onPrimaryPress: () => void;
  secondaryLabel?: string;
  secondaryAccessibilityLabel?: string;
  onSecondaryPress?: () => void;
  tone?: 'default' | 'danger';
};

function StatusCard({
  eyebrow,
  message,
  onPrimaryPress,
  onSecondaryPress,
  primaryAccessibilityLabel,
  primaryLabel,
  secondaryAccessibilityLabel,
  secondaryLabel,
  title,
  tone = 'default',
}: StatusCardProps) {
  return (
    <Card>
      <Eyebrow>{eyebrow}</Eyebrow>
      <Title>{title}</Title>
      <Body>{message}</Body>
      <View style={styles.actionRow}>
        <Button
          accessibilityLabel={primaryAccessibilityLabel}
          onPress={onPrimaryPress}
          variant={tone === 'danger' ? 'danger' : 'primary'}>
          {primaryLabel}
        </Button>
        {secondaryLabel && secondaryAccessibilityLabel && onSecondaryPress ? (
          <Button
            accessibilityLabel={secondaryAccessibilityLabel}
            onPress={onSecondaryPress}
            variant="secondary">
            {secondaryLabel}
          </Button>
        ) : null}
      </View>
    </Card>
  );
}

function AuthenticatedShell(props: ComponentProps<typeof AuthenticatedShellContent>) {
  const campusId = props.state.selectedCampus.campusId;
  const api = useMemo(() => createCompanionServerApi(campusId, () => resolveCurrentAccessToken(() => undefined),companionPendingStorage(props.state.user.id)), [campusId,props.state.user.id]);
  const appearanceStorage = useMemo(() => companionAppearanceStorage(props.state.user.id), [props.state.user.id]);
  return <CompanionProvider {...(isCompanionPreviewEnabled()?{api,appearanceStorage}:{})} key={`${getAuthSessionGeneration()}:${props.state.user.id}:${props.state.selectedCampus.campusId}`}>
    <AuthenticatedShellContent {...props} />
  </CompanionProvider>;
}

function AuthenticatedShellContent({
  announcementInitialId,
  announcementOpenRequestKey,
  campusNavigation,
  entryTarget,
  gardenOpenRequestKey = null,
  notificationPollTarget = null,
  notificationWeeklyMaterialTarget = null,
  onNotificationPollTargetHandled = () => {},
  onNotificationWeeklyMaterialTargetHandled = () => {},
  openEntryTarget,
  route,
  setAuthState,
  setNotice,
  setRoute,
  setAnnouncementInitialId,
  state,
}: {
  announcementInitialId: number | null;
  announcementOpenRequestKey: number;
  campusNavigation: CampusNavigationIntentCoordinator;
  entryTarget: EntryTarget | null;
  notificationPollTarget?: PollOpenTarget | null;
  gardenOpenRequestKey?: number | null;
  notificationWeeklyMaterialTarget?: NotificationWeeklyMaterialTarget | null;
  onNotificationPollTargetHandled?: () => void;
  onNotificationWeeklyMaterialTargetHandled?: () => void;
  openEntryTarget: (target: EntryTarget | null) => void;
  setAuthState: SetAuthState;
  setNotice: (notice: AppMessage) => void;
  state: Extract<AuthGateState, {status: 'authenticated'}>;
  route: ShellRoute;
  setRoute: (route: ShellRoute) => void;
  setAnnouncementInitialId: (id: number | null) => void;
}) {
  const androidShellInsets = useAndroidShellLayoutInsets();
  const [userHomeView, setUserHomeView] = useState<'dashboard' | 'monthlyCalendar' | 'shepherdAttendance' | 'companions' | 'bibleQuiz'>('dashboard');
  const quizApi = useMemo(() => createBibleQuizApi(() => resolveCurrentAccessToken(() => undefined)), []);
  const quizStorage = useMemo(() => quizProgressStorage(state.user.id), [state.user.id]);
  const {refresh: refreshCompanions} = useCompanions();
  const onMissionProgressChanged = useCallback(() => {void refreshCompanions();}, [refreshCompanions]);
  const quizOrigin = useRef<'dashboard' | 'companions'>('dashboard');
  useEffect(() => {
    let mounted = true;
    void quizStorage.read().then(pending => {
      if (mounted && pending) {
        setUserHomeView(view => view === 'dashboard' ? 'bibleQuiz' : view);
      }
    }).catch(() => undefined);
    return () => {mounted = false;};
  }, [quizStorage]);
  const [companionPage, setCompanionPage] = useState<CompanionPage>('manage');
  useEffect(() => {
    if (gardenOpenRequestKey === null) return;
    setCompanionPage('manage');
    setUserHomeView('companions');
  }, [gardenOpenRequestKey]);
  const [calendarInitialDate, setCalendarInitialDate] = useState<string | null>(null);
  const companionScrollRef = useRef<ScrollViewInstance>(null);
  useEffect(() => {
    if (userHomeView === 'bibleQuiz') companionScrollRef.current?.scrollTo({y: 0, animated: false});
  }, [userHomeView]);
  const [companionDragging, setCompanionDragging] = useState(false);
  const [shepherdAttendanceHome, setShepherdAttendanceHome] = useState<{campusId: number; data: ShepherdAttendanceHome} | null>(null);
  const [profileView, setProfileView] = useState<
    'accountDeletion' | 'coffee' | 'main' | 'meal' | 'notifications' | 'password'
  >('main');
  const [prayerEntryMode, setPrayerEntryMode] = useState<PrayerEntryMode>('groups');
  const [devotionInitialDate, setDevotionInitialDate] = useState<string | null>(null);
  const [announcementView, setAnnouncementView] = useState<'detail' | 'list' | null>(null);
  const [logoutConfirmVisible, setLogoutConfirmVisible] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [campusSwitchVisible, setCampusSwitchVisible] = useState(false);
  const [campusSwitchLoading, setCampusSwitchLoading] = useState(false);
  const [campusSwitchError, setCampusSwitchError] = useState<ApiError | null>(null);
  const [adminModeSelectorVisible, setAdminModeSelectorVisible] = useState(false);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const [selectedCampusDetail, setSelectedCampusDetail] = useState<CampusDetail | null>(null);
  const [campusDetailState, setCampusDetailState] = useState<CardState<CampusDetail>>({
    status: 'idle',
  });
  const canCreateCampus = canCreateCampusWithRole(state.user.role);
  const canManageCampuses = canCreateCampus;
  const recapExperience = useYearlyRecapExperience({
    canAutoPresent: entryTarget === null,
    userId: state.user.id,
  });
  const adminModeRoutes = useMemo(
    () => getAdminModeRoutes(state.user, state.selectedCampus),
    [state.selectedCampus, state.user],
  );
  const navItems = useMemo(
    () =>
      USER_BOTTOM_NAV_ROUTES.map((availableRoute) => ({
        accessibilityLabel: `${getRouteLabel(availableRoute)} 탭으로 이동`,
        icon: getRouteIcon(availableRoute),
        id: availableRoute,
        label: getRouteLabel(availableRoute),
      })),
    [],
  );
  const shouldShowUserBottomNav =
    entryTarget === null &&
    !keyboardVisible &&
    isUserBottomNavVisibleRoute(route);
  const userBottomNavActiveId = getUserBottomNavActiveRoute(route);
  const isAdminRoute = route === 'campusAdmin' || route === 'serviceAdmin';
  useAnalyticsScreen(getAuthenticatedAnalyticsScreen({
    announcementView,
    entryTarget,
    profileView,
    route,
  }));

  useEffect(() => {
    if (route !== 'announcements') setAnnouncementView(null);
  }, [route]);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSubscription = Keyboard.addListener(showEvent, () => {
      setKeyboardVisible(true);
    });
    const hideSubscription = Keyboard.addListener(hideEvent, () => {
      setKeyboardVisible(false);
    });

    return () => {
      showSubscription.remove();
      hideSubscription.remove();
    };
  }, []);

  const openPrayers = (entryMode: PrayerEntryMode) => {
    setPrayerEntryMode(entryMode);
    setRoute('prayers');
  };

  const recoverCampusNavigation = (
    intent: CampusNavigationIntent,
    requestGeneration: AuthSessionGeneration,
  ) => enqueueCampusNavigationRecovery({
    coordinator: campusNavigation,
    intent,
    isSessionCurrent: () => isAuthSessionRequestAllowed(requestGeneration),
    persistCampusId: saveSelectedCampusId,
    readAuthoritativeCampusId: () => state.selectedCampus.campusId,
  });

  const refreshCampuses = async () => {
    if (campusSwitchLoading) {
      return;
    }

    const returnAnnouncementId = announcementInitialId;
    const returnRoute = route;
    const campusIntent = campusNavigation.begin();
    const requestGeneration = getAuthSessionGeneration();
    let campusIntentCommitted = false;
    setCampusSwitchLoading(true);
    setCampusSwitchError(null);
    try {
      const accessToken = await resolveCurrentAccessToken(() => {
        setAuthState({
          status: 'sessionExpired',
          message: '로그인이 만료되었습니다. 다시 로그인해 주세요.',
        });
      });
      if (!accessToken) return;

      const nextState = await refreshAuthenticatedCampusState(
        accessToken,
        state,
        state.selectedCampus.campusId,
        requestGeneration,
        false,
      );
      campusIntentCommitted = await campusNavigation.enqueue({
        apply: () => {
          setAuthState((current) => applyRefreshedAuthState(
            current,
            nextState,
            requestGeneration,
            getAuthSessionGeneration(),
            readCurrentUserCache(requestGeneration, nextState.user.id),
          ));
          setAnnouncementInitialId(returnAnnouncementId);
          setRoute(returnRoute);
        },
        intent: campusIntent,
        isSessionCurrent: () => isAuthSessionRequestAllowed(requestGeneration),
        persist: () => saveSelectedCampusId(
          nextState.status === 'authenticated' ? nextState.selectedCampus.campusId : null,
        ),
      });
    } catch (error) {
      if (!campusNavigation.isCurrent(campusIntent)) return;
      if (error instanceof FaithLogApiError) {
        setCampusSwitchError(error.detail);
        if (error.detail.kind === 'sessionExpired') {
          setAuthState({status: 'sessionExpired', message: error.detail.message});
        }
      } else {
        setCampusSwitchError({kind: 'error', message: '캠퍼스 목록을 불러오지 못했습니다.'});
      }
    } finally {
      if (!campusIntentCommitted && campusNavigation.isCurrent(campusIntent)) {
        await recoverCampusNavigation(campusIntent, requestGeneration).catch(() => false);
      }
      setCampusSwitchLoading(false);
    }
  };

  const openCampusSwitch = () => {
    if (!canManageCampuses) {
      return;
    }

    setCampusSwitchVisible(true);
    void refreshCampuses();
  };

  const selectCampus = async (campus: CampusMembershipSummary) => {
    if (campusSwitchLoading) return;
    const campusIntent = campusNavigation.begin();
    const requestGeneration = getAuthSessionGeneration();
    let campusIntentCommitted = false;
    if (campus.campusId === state.selectedCampus.campusId) {
      setCampusSwitchLoading(true);
      setCampusSwitchError(null);
      try {
        campusIntentCommitted = await campusNavigation.enqueue({
          apply: () => {
            setAuthState((current) => applyRefreshedAuthState(
              current,
              state,
              requestGeneration,
              getAuthSessionGeneration(),
              readCurrentUserCache(requestGeneration, state.user.id),
            ));
            setCampusSwitchVisible(false);
            setUserHomeView('dashboard');
            setProfileView('main');
            setAnnouncementInitialId(null);
            setRoute('userHome');
          },
          intent: campusIntent,
          isSessionCurrent: () => isAuthSessionRequestAllowed(requestGeneration),
          persist: () => saveSelectedCampusId(state.selectedCampus.campusId),
        });
      } catch {
        if (campusNavigation.isCurrent(campusIntent)) {
          setCampusSwitchError({kind: 'error', message: '캠퍼스를 변경하지 못했습니다.'});
        }
      } finally {
        if (!campusIntentCommitted && campusNavigation.isCurrent(campusIntent)) {
          await recoverCampusNavigation(campusIntent, requestGeneration).catch(() => false);
        }
        setCampusSwitchLoading(false);
      }
      return;
    }

    setCampusSwitchLoading(true);
    setCampusSwitchError(null);
    try {
      const accessToken = await resolveCurrentAccessToken(() => {
        setAuthState({
          status: 'sessionExpired',
          message: '로그인이 만료되었습니다. 다시 로그인해 주세요.',
        });
      });
      if (!accessToken) return;

      const detail = await fetchCampusDetail(accessToken, campus.campusId);
      const nextState = await refreshAuthenticatedCampusState(
        accessToken,
        state,
        campus.campusId,
        requestGeneration,
        false,
      );

      campusIntentCommitted = await campusNavigation.enqueue({
        apply: () => {
          if (nextState.status === 'authenticated') {
            setSelectedCampusDetail(detail);
            setCampusDetailState({status: 'success', data: detail});
          }
          setAuthState((current) => applyRefreshedAuthState(
            current, nextState, requestGeneration, getAuthSessionGeneration(),
            readCurrentUserCache(requestGeneration, nextState.user.id),
          ));
          setCampusSwitchVisible(false);
          if (nextState.status === 'authenticated') {
            setUserHomeView('dashboard');
            setProfileView('main');
            setAnnouncementInitialId(null);
            setRoute('userHome');
          }
        },
        intent: campusIntent,
        isSessionCurrent: () => isAuthSessionRequestAllowed(requestGeneration),
        persist: () => saveSelectedCampusId(
          nextState.status === 'authenticated' ? nextState.selectedCampus.campusId : null,
        ),
      });
    } catch (error) {
      if (!campusNavigation.isCurrent(campusIntent)) return;
      if (error instanceof FaithLogApiError) {
        setCampusSwitchError(error.detail);
        if (error.detail.kind === 'sessionExpired') {
          setAuthState({status: 'sessionExpired', message: error.detail.message});
        }
      } else {
        setCampusSwitchError({kind: 'error', message: '캠퍼스를 변경하지 못했습니다.'});
      }
    } finally {
      if (!campusIntentCommitted && campusNavigation.isCurrent(campusIntent)) {
        await recoverCampusNavigation(campusIntent, requestGeneration).catch(() => false);
      }
      setCampusSwitchLoading(false);
    }
  };

  const completeLogout = () => {
    if (loggingOut) {
      return;
    }

    const userId = state.user.id;
    const logoutGeneration = getAuthSessionGeneration();
    if (!markAuthSessionClosing(logoutGeneration)) return;
    setLoggingOut(true);
    setLogoutConfirmVisible(false);
    setRoute('userHome');
    beginProtectedLogoutUiTeardown(() => setAuthState({status: 'signedOut'}));

    void beginLogoutAuthTransition(userId).then((transition) => {
      if (transition.cancelled) return;
      const applyWarning = (nextState: SignedOutAuthState | null) => {
        if (!nextState || getAuthSessionGeneration() !== logoutGeneration + 1) return;
        setAuthState((currentState) => currentState.status === 'signedOut'
          ? nextState
          : currentState);
      };
      if (transition.initialState.warning) {
        setAuthState((currentState) => currentState.status === 'signedOut'
          ? transition.initialState
          : currentState);
      }
      if (transition.remoteState) void transition.remoteState.then(applyWarning);
    });
  };

  const openLogoutConfirm = () => {
    setLogoutConfirmVisible(true);
  };

  const selectRoute = (nextRoute: ShellRoute) => {
    openEntryTarget(null);
    setAdminModeSelectorVisible(false);

    if (nextRoute === 'devotion') {
      setDevotionInitialDate(null);
    }

    if (nextRoute === 'userHome') {
      setUserHomeView('dashboard');
    }

    if (nextRoute === 'profile') {
      setProfileView('main');
    }

    setRoute(nextRoute);
  };

  const enterAdminMode = (nextRoute: AdminModeRoute) => {
    openEntryTarget(null);
    setAdminModeSelectorVisible(false);
    setUserHomeView('dashboard');
    setProfileView('main');
    setRoute(nextRoute);
  };

  const openAdminMode = () => {
    if (adminModeRoutes.length === 0) {
      return;
    }

    if (adminModeRoutes.length === 1) {
      enterAdminMode(adminModeRoutes[0]!);
      return;
    }

    setAdminModeSelectorVisible(true);
  };

  const returnToUserMode = () => {
    openEntryTarget(null);
    setAdminModeSelectorVisible(false);
    setUserHomeView('dashboard');
    setProfileView('main');
    setRoute('userHome');
  };

  const refreshCampusDetail = async () => {
    setCampusDetailState({status: 'loading'});
    try {
      const accessToken = await resolveCurrentAccessToken(() => {
        setAuthState({
          status: 'sessionExpired',
          message: '로그인이 만료되었습니다. 다시 로그인해 주세요.',
        });
      });
      if (!accessToken) return;

      const detail = await fetchCampusDetail(accessToken, state.selectedCampus.campusId);
      setSelectedCampusDetail(detail);
      setCampusDetailState({status: 'success', data: detail});
    } catch (error) {
      const apiError = toApiError(error, '캠퍼스 상세를 불러오지 못했습니다.');
      setCampusDetailState({status: 'error', error: apiError});

      if (apiError.kind === 'sessionExpired') {
        setAuthState({status: 'sessionExpired', message: apiError.message});
      }
    }
  };

  const selectCampusForOnboarding = async (campus: CampusMembershipSummary) => {
    if (campusSwitchLoading) {
      return;
    }

    setCampusSwitchLoading(true);
    setCampusSwitchError(null);
    try {
      const accessToken = await resolveCurrentAccessToken(() => {
        setAuthState({
          status: 'sessionExpired',
          message: '로그인이 만료되었습니다. 다시 로그인해 주세요.',
        });
      });
      if (!accessToken) return;

      const detail = await fetchCampusDetail(accessToken, campus.campusId);
      const requestGeneration = getAuthSessionGeneration();
      const nextState = await refreshAuthenticatedCampusState(
        accessToken,
        state,
        campus.campusId,
        requestGeneration,
      );

      if (nextState.status === 'noCampus') {
        setAuthState((current) => applyRefreshedAuthState(
          current, nextState, requestGeneration, getAuthSessionGeneration(),
          readCurrentUserCache(requestGeneration, nextState.user.id),
        ));
        openEntryTarget(null);
        return;
      }

      setSelectedCampusDetail(detail);
      setCampusDetailState({status: 'success', data: detail});
      setAuthState((current) => applyRefreshedAuthState(
        current, nextState, requestGeneration, getAuthSessionGeneration(),
        readCurrentUserCache(requestGeneration, nextState.user.id),
      ));
      openEntryTarget(null);
      setUserHomeView('dashboard');
      setProfileView('main');
      setRoute('userHome');
    } catch (error) {
      const apiError = toApiError(error, '캠퍼스를 선택하지 못했습니다.');
      setCampusSwitchError(apiError);

      if (apiError.kind === 'sessionExpired') {
        setAuthState({status: 'sessionExpired', message: apiError.message});
      }
    } finally {
      setCampusSwitchLoading(false);
    }
  };

  const completeAuthenticatedOnboarding = () => {
    openEntryTarget(null);
    setRoute('userHome');
  };

  const openNotificationSettings = () => {
    setProfileView('notifications');
    setRoute('profile');
  };

  useEffect(() => {
    let active = true;

    if (entryTarget !== 'campusDetail') {
      return undefined;
    }

    if (selectedCampusDetail?.campusId === state.selectedCampus.campusId) {
      setCampusDetailState({status: 'success', data: selectedCampusDetail});
      return undefined;
    }

    setCampusDetailState({status: 'loading'});
    void resolveCurrentAccessToken(() => {
          setAuthState({
            status: 'sessionExpired',
            message: '로그인이 만료되었습니다. 다시 로그인해 주세요.',
          });
      })
      .then((accessToken) => {
        if (!accessToken) return null;
        return fetchCampusDetail(accessToken, state.selectedCampus.campusId);
      })
      .then((detail) => {
        if (!active || !detail) {
          return;
        }

        setSelectedCampusDetail(detail);
        setCampusDetailState({status: 'success', data: detail});
      })
      .catch((error: unknown) => {
        if (!active) {
          return;
        }

        const apiError = toApiError(error, '캠퍼스 상세를 불러오지 못했습니다.');
        setCampusDetailState({status: 'error', error: apiError});

        if (apiError.kind === 'sessionExpired') {
          setAuthState({status: 'sessionExpired', message: apiError.message});
        }
      });

    return () => {
      active = false;
    };
  }, [entryTarget, selectedCampusDetail, setAuthState, state.selectedCampus.campusId]);

  const authenticatedEntryTargetActive =
    entryTarget === 'inviteCode' ||
    (entryTarget === 'campusCreate' && canCreateCampus) ||
    ((entryTarget === 'campusSelect' || entryTarget === 'campusDetail') && canManageCampuses);
  const shellScrollOwner = getShellScrollOwner(route, authenticatedEntryTargetActive);

  return (
    <View style={styles.shell}>
      {isAdminRoute ? (
        route === 'campusAdmin' ? (
          <AdminScreen
            onBackToUserMode={returnToUserMode}
            setAuthState={setAuthState}
            setNotice={setNotice}
            state={state}
          />
        ) : (
          <ServiceAdminScreen
            onBackToUserMode={returnToUserMode}
            onLogoutPress={openLogoutConfirm}
            setAuthState={setAuthState}
            setNotice={setNotice}
            state={state}
          />
        )
      ) : shellScrollOwner === 'route' ? (
        <View style={styles.pollRouteHost}>
          {route === 'announcements' ? (
            <MemberAnnouncementCapabilityRoute
              onAnalyticsViewChange={setAnnouncementView}
              campusId={state.selectedCampus.campusId}
              initialAnnouncementId={announcementInitialId}
              initialOpenRequestKey={announcementOpenRequestKey}
              key={`announcement-route-campus-${state.selectedCampus.campusId}`}
              onBack={() => {
                setAnnouncementInitialId(null);
                setRoute('userHome');
              }}
              userId={state.user.id}
            />
          ) : route === 'weeklyMaterials' ? (
            <WeeklyMaterialsScreen
              api={getWeeklyMaterialRuntimeApi()}
              campusId={state.selectedCampus.campusId}
              highlightedType={notificationWeeklyMaterialTarget?.highlight ?? null}
              initialWeekStartDate={notificationWeeklyMaterialTarget?.weekStartDate}
              key={`weekly-materials-${state.selectedCampus.campusId}-${notificationWeeklyMaterialTarget?.requestKey ?? 'manual'}`}
              onBack={() => {
                onNotificationWeeklyMaterialTargetHandled();
                setRoute('userHome');
              }}
              openMaterial={async (material, shouldOpen) => {
                const accessToken = await resolveCurrentAccessToken(() => undefined);
                if (!accessToken) throw new Error('Missing access token');
                await openWeeklyMaterialPdf({
                  accessToken,
                  campusId: state.selectedCampus.campusId,
                  material,
                  ...(shouldOpen ? {shouldOpen} : {}),
                });
              }}
            />
          ) : (
            <PollScreen
              androidContentBottomPadding={androidShellInsets.shellContentBottomPadding}
              canOpenAdminMode={adminModeRoutes.length > 0}
              notificationPollTarget={notificationPollTarget}
              onNotificationPollHandled={onNotificationPollTargetHandled}
              onOpenAdminMode={openAdminMode}
              onOpenNotifications={openNotificationSettings}
              setAuthState={setAuthState}
              setNotice={setNotice}
              state={state}
            />
          )}
        </View>
      ) : (
        <ScrollView
          ref={companionScrollRef}
          scrollEnabled={!companionDragging}
          contentContainerStyle={[
            styles.shellContent,
            Platform.OS === 'android'
              ? {paddingBottom: androidShellInsets.shellContentBottomPadding}
              : null,
            keyboardVisible && Platform.OS === 'ios' ? styles.shellContentKeyboardOpen : null,
          ]}
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          style={styles.shellScroll}>
        {entryTarget === 'campusSelect' && canManageCampuses ? (
          <CampusSelectScreen
            canOpenAdminMode={adminModeRoutes.length > 0}
            campuses={state.activeCampuses}
            canCreateCampus={canCreateCampus}
            currentCampusId={state.selectedCampus.campusId}
            error={campusSwitchError}
            headerContextLabel={`${state.user.name}님`}
            loading={campusSwitchLoading}
            onOpenAdminMode={openAdminMode}
            onOpenNotifications={openNotificationSettings}
            onCampusCreatePress={() => openEntryTarget('campusCreate')}
            onInviteCodePress={() => openEntryTarget('inviteCode')}
            onRefresh={refreshCampuses}
            onSelect={selectCampusForOnboarding}
          />
        ) : entryTarget === 'campusDetail' && canManageCampuses ? (
          <CampusDetailScreen
            canOpenAdminMode={adminModeRoutes.length > 0}
            detailState={campusDetailState}
            headerContextLabel={`${state.user.name}님`}
            onContinue={completeAuthenticatedOnboarding}
            onInviteCodePress={() => openEntryTarget('inviteCode')}
            onOpenAdminMode={openAdminMode}
            onOpenNotifications={openNotificationSettings}
            onRefresh={refreshCampusDetail}
            selectedCampus={state.selectedCampus}
          />
        ) : entryTarget === 'inviteCode' ? (
          <InviteCodeForm
            clearNotice={() => {}}
            onCancel={() => openEntryTarget(null)}
            onComplete={(nextState, _campusName) => {
              setAuthState(nextState);
              openEntryTarget(null);
              setUserHomeView('dashboard');
              setProfileView('main');
              setRoute('userHome');
            }}
            onSessionExpired={(message) => setAuthState({status: 'sessionExpired', message})}
            user={state.user}
          />
        ) : entryTarget === 'campusCreate' && canCreateCampus ? (
          <CampusCreateGate
            canCreateCampus={canCreateCampus}
            clearNotice={() => {}}
            onCancel={() => openEntryTarget(null)}
            onComplete={(nextState, _campusName) => {
              setAuthState(nextState);
              openEntryTarget(null);
              setUserHomeView('dashboard');
              setProfileView('main');
              setRoute('userHome');
            }}
            onInvitePress={() => openEntryTarget('inviteCode')}
            onSessionExpired={(message) => setAuthState({status: 'sessionExpired', message})}
            user={state.user}
          />
        ) : route === 'userHome' ? (
          userHomeView === 'bibleQuiz' ? (
            <BibleQuizScreen api={quizApi} storage={quizStorage} onPointsChanged={onMissionProgressChanged}
              onBack={() => {if (quizOrigin.current === 'companions') setCompanionPage('missions'); setUserHomeView(quizOrigin.current);}} />
          ) : userHomeView === 'companions' && isCompanionPreviewEnabled() ? (
            <CompanionPages
              key={`companion-page-${gardenOpenRequestKey ?? 'manual'}`}
              initialPage={companionPage}
              onQuiz={() => {quizOrigin.current = 'companions'; setUserHomeView('bibleQuiz');}}
              decorationScope={`faithlog.garden.decorations.${state.user.id}.${state.selectedCampus.campusId}`}
              onDragStateChange={setCompanionDragging}
              onScrollTop={() => companionScrollRef.current?.scrollTo({y: 0, animated: true})}
              onBack={() => setUserHomeView('dashboard')}
              onActivity={(target, recordDate) => {if (target === 'calendar') {setCalendarInitialDate(recordDate ?? getMissionPeriodKeys(new Date()).daily); setUserHomeView('monthlyCalendar');} else {if(target==='devotion'&&recordDate)setDevotionInitialDate(recordDate);setUserHomeView('dashboard');if(target==='prayers')openPrayers('input');else setRoute(target);}}}
            />
          ) : userHomeView === 'monthlyCalendar' ? (
            <MonthlyCalendarScreen
              {...(isCompanionPreviewEnabled() ? {onBackToMissions: () => {setCompanionPage('missions'); setUserHomeView('companions');}} : {})}
              {...(calendarInitialDate ? {initialDate: calendarInitialDate} : {})}
              canOpenAdminMode={adminModeRoutes.length > 0}
              onOpenWeeklyDevotion={(selectedDate) => {
                setDevotionInitialDate(selectedDate);
                setRoute('devotion');
              }}
              onOpenAdminMode={openAdminMode}
              onOpenNotifications={openNotificationSettings}
              setAuthState={setAuthState}
              state={state}
            />
          ) : userHomeView === 'shepherdAttendance' ? (
            <ShepherdAttendanceScreen
              api={getShepherdAttendanceRuntimeApi()}
              campusId={state.selectedCampus.campusId}
              key={`shepherd-attendance-campus-${state.selectedCampus.campusId}`}
              getAccessToken={async () => {
                const token = await resolveCurrentAccessToken(() => undefined);
                if (!token) throw new Error('Missing access token');
                return token;
              }}
              {...(shepherdAttendanceHome?.campusId === state.selectedCampus.campusId
                ? {initialData: shepherdAttendanceHome.data}
                : {})}
              onBack={() => setUserHomeView('dashboard')}
              onChanged={(data) => setShepherdAttendanceHome({campusId: state.selectedCampus.campusId, data})}
            />
          ) : (
            <UserHomeDashboard
              onOpenQuiz={() => {quizOrigin.current = 'dashboard'; setUserHomeView('bibleQuiz');}}
              onOpenCompanions={(page) => {setCompanionPage(page); setUserHomeView('companions');}}
              onOpenAnnouncements={() => {
                setAnnouncementInitialId(null);
                setRoute('announcements');
              }}
              onOpenWeeklyMaterials={() => {
                onNotificationWeeklyMaterialTargetHandled();
                setRoute('weeklyMaterials');
              }}
              onOpenShepherdAttendance={(data) => {
                setShepherdAttendanceHome({campusId: state.selectedCampus.campusId, data});
                setUserHomeView('shepherdAttendance');
              }}
              onOpenAnnouncement={(announcementId) => {
                setAnnouncementInitialId(announcementId);
                setRoute('announcements');
              }}
              onOpenDevotion={() => {
                setDevotionInitialDate(null);
                setRoute('devotion');
              }}
              onOpenMonthlyCalendar={() => {setCalendarInitialDate(null); setUserHomeView('monthlyCalendar');}}
              onOpenCoffeeDuty={() => {
                setProfileView('coffee');
                setRoute('profile');
              }}
              onOpenMealDuty={() => {
                setProfileView('meal');
                setRoute('profile');
              }}
              onOpenNotifications={openNotificationSettings}
              canOpenAdminMode={adminModeRoutes.length > 0}
              onOpenAdminMode={openAdminMode}
              onOpenPayments={() => setRoute('payments')}
              onOpenPrayers={openPrayers}
              onOpenYearlyRecap={recapExperience.open}
              yearlyRecap={
                recapExperience.homeCardVisible ? recapExperience.recap : null
              }
              setAuthState={setAuthState}
              state={state}
            />
          )
        ) : route === 'devotion' ? (
          <DevotionScreen
            canOpenAdminMode={adminModeRoutes.length > 0}
            initialSelectedDate={devotionInitialDate}
            onOpenAdminMode={openAdminMode}
            onOpenNotifications={openNotificationSettings}
            onWeeklySaved={onMissionProgressChanged}
            setAuthState={setAuthState}
            state={state}
          />
        ) : route === 'payments' ? (
          <PaymentScreen
            canOpenAdminMode={adminModeRoutes.length > 0}
            onOpenAdminMode={openAdminMode}
            onOpenNotifications={openNotificationSettings}
            setAuthState={setAuthState}
            setNotice={setNotice}
            state={state}
          />
        ) : route === 'prayers' ? (
          <PrayerScreen
            canOpenAdminMode={adminModeRoutes.length > 0}
            entryMode={prayerEntryMode}
            onOpenAdminMode={openAdminMode}
            onOpenNotifications={openNotificationSettings}
            setAuthState={setAuthState}
            setNotice={setNotice}
            state={state}
          />
        ) : route === 'profile' ? (
          <ProfileScreen
            canOpenAdminMode={adminModeRoutes.length > 0}
            onCampusSwitchPress={openCampusSwitch}
            canSwitchCampus={canManageCampuses}
            onBackToProfile={() => setProfileView('main')}
            onLogoutPress={openLogoutConfirm}
            onInviteCodePress={() => openEntryTarget('inviteCode')}
            onOpenAdminMode={openAdminMode}
            onOpenAccountDeletion={() => setProfileView('accountDeletion')}
            onOpenCoffeeDuty={() => setProfileView('coffee')}
            onOpenMealDuty={() => setProfileView('meal')}
            onOpenNotifications={() => setProfileView('notifications')}
            onOpenPasswordChange={() => setProfileView('password')}
            profileView={profileView}
            setAuthState={setAuthState}
            state={state}
          />
        ) : route === 'polls' ? (
          null
        ) : (
          <RoutePlaceholder
            activeCampusCount={state.activeCampuses.length}
            route={route}
            selectedCampusDetail={selectedCampusDetail}
            state={state}
            onCampusSwitchPress={openCampusSwitch}
          />
        )}

        {(['profile', 'userHome', 'devotion', 'payments', 'polls', 'prayers', 'announcements', 'weeklyMaterials', 'campusAdmin', 'serviceAdmin'] as ShellRoute[]).includes(route) ? null : (
          <Card>
            <Eyebrow>{getRouteLabel(route)}</Eyebrow>
            <Title>{getRouteTitle(route)}</Title>
            <Body>{getRouteDescription(route, state.activeCampuses.length)}</Body>
          </Card>
        )}
        </ScrollView>
      )}

      {shouldShowUserBottomNav ? (
        <View
          style={[
            styles.bottomNavFrame,
            Platform.OS === 'android' ? {paddingBottom: androidShellInsets.bottomNavInset} : null,
          ]}>
          <BottomNav activeId={userBottomNavActiveId} items={navItems} onSelect={selectRoute} />
        </View>
      ) : null}

      <LogoutConfirmSheet
        loading={loggingOut}
        onCancel={() => setLogoutConfirmVisible(false)}
        onConfirm={completeLogout}
        visible={logoutConfirmVisible}
      />
      <CampusSwitchSheet
        campuses={state.activeCampuses}
        canCreateCampus={canCreateCampus}
        currentCampusId={state.selectedCampus.campusId}
        error={campusSwitchError}
        loading={campusSwitchLoading}
        onCancel={() => setCampusSwitchVisible(false)}
        onCampusCreatePress={() => {
          setCampusSwitchVisible(false);
          openEntryTarget('campusCreate');
        }}
        onRefresh={refreshCampuses}
        onSelect={selectCampus}
        visible={canManageCampuses && campusSwitchVisible}
      />
      <AdminModeSelectorSheet
        onCancel={() => setAdminModeSelectorVisible(false)}
        onSelect={enterAdminMode}
        routes={adminModeRoutes}
        visible={adminModeSelectorVisible}
      />
      {recapExperience.recap ? (
        <YearlyRecapScreen
          onClose={recapExperience.close}
          onFirstFrame={recapExperience.markFirstFramePresented}
          recap={recapExperience.recap}
          visible={recapExperience.visible}
        />
      ) : null}
    </View>
  );
}

function CampusSelectScreen({
  canOpenAdminMode,
  campuses,
  canCreateCampus,
  currentCampusId,
  error,
  headerContextLabel,
  loading,
  onOpenAdminMode,
  onOpenNotifications,
  onCampusCreatePress,
  onInviteCodePress,
  onRefresh,
  onSelect,
}: {
  canOpenAdminMode: boolean;
  campuses: CampusMembershipSummary[];
  canCreateCampus: boolean;
  currentCampusId: number;
  error: ApiError | null;
  headerContextLabel: string;
  loading: boolean;
  onOpenAdminMode: () => void;
  onOpenNotifications: () => void;
  onCampusCreatePress: () => void;
  onInviteCodePress: () => void;
  onRefresh: () => void;
  onSelect: (campus: CampusMembershipSummary) => void;
}) {
  return (
    <View style={styles.userFrame}>
      <View style={styles.figmaHeader}>
        <FaithLogHeaderTopRow
          campusLabel={getCampusSelectContext(campuses, currentCampusId)}
          contextLabel={headerContextLabel}>
          <FaithLogHeaderIconButton
            accessibilityLabel="알림 설정 화면으로 이동"
            badge
            iconName="bell"
            onPress={onOpenNotifications}
          />
          {canOpenAdminMode ? (
            <FaithLogHeaderPillButton
              accessibilityLabel="관리자 영역 선택"
              label="관리자"
              onPress={onOpenAdminMode}
              showChevron
            />
          ) : null}
        </FaithLogHeaderTopRow>
        <Text style={styles.figmaTitle}>캠퍼스 선택</Text>
      </View>

      <View style={styles.campusSummaryCard}>
        <Text style={styles.campusSummaryTitle}>내 캠퍼스</Text>
        <Text style={styles.campusSummaryBody}>참여 중인 캠퍼스를 선택해 이동하세요.</Text>
      </View>

      {error ? <InlineError message={getCampusSwitchErrorMessage(error)} /> : null}
      <View style={styles.campusList}>
        {campuses.length > 0 ? (
          campuses.map((campus) => {
            const selected = campus.campusId === currentCampusId;

            return (
              <ListRow
                accessibilityLabel={`${campus.campusName} 캠퍼스 선택`}
                key={campus.membershipId}
                label={campus.campusName}
                onPress={() => onSelect(campus)}
                supportingText={`${campus.campusRole} · ${campus.status}`}
                value={selected ? '현재' : '선택'}
              />
            );
          })
        ) : (
          <Empty
            title="아직 참여한 캠퍼스가 없어요"
            message={
              canCreateCampus
                ? '초대코드로 참여하거나 새 캠퍼스를 만들 수 있어요.'
                : '초대코드로 캠퍼스에 참여할 수 있어요.'
            }
            actionLabel="목록 갱신"
            actionAccessibilityLabel="내 캠퍼스 목록 다시 불러오기"
            onActionPress={onRefresh}
          />
        )}
      </View>

      <View style={styles.userActionSpacer} />
      <View style={styles.authActionRow}>
        <AuthButton
          accessibilityLabel="초대코드 입력 화면으로 이동"
          disabled={loading}
          onPress={onInviteCodePress}
          variant={canCreateCampus ? 'secondary' : 'primary'}>
          초대코드로 참여
        </AuthButton>
        {canCreateCampus ? (
          <AuthButton
            accessibilityLabel="캠퍼스 만들기 화면으로 이동"
            disabled={loading}
            onPress={onCampusCreatePress}>
            새 캠퍼스 만들기
          </AuthButton>
        ) : null}
      </View>
      {loading ? <Body>캠퍼스 목록을 불러오고 있어요.</Body> : null}
    </View>
  );
}

function CampusDetailScreen({
  canOpenAdminMode,
  detailState,
  headerContextLabel,
  onContinue,
  onInviteCodePress,
  onOpenAdminMode,
  onOpenNotifications,
  onRefresh,
  selectedCampus,
}: {
  canOpenAdminMode: boolean;
  detailState: CardState<CampusDetail>;
  headerContextLabel: string;
  onContinue: () => void;
  onInviteCodePress: () => void;
  onOpenAdminMode: () => void;
  onOpenNotifications: () => void;
  onRefresh: () => void;
  selectedCampus: CampusMembershipSummary;
}) {
  const detail = detailState.status === 'success' ? detailState.data : null;
  const title = detail?.name ?? selectedCampus.campusName;
  const role = detail?.myCampusRole ?? selectedCampus.campusRole;
  const status = detail?.membershipStatus ?? selectedCampus.status;
  const inviteCodeMessage = detail?.inviteCode
    ? '관리 권한으로 초대코드를 확인할 수 있어요.'
    : '일반 멤버는 초대코드를 볼 수 없어요.';

  return (
    <View style={styles.userFrame}>
      <View style={styles.figmaHeader}>
        <FaithLogHeaderTopRow
          campusLabel={selectedCampus.campusName}
          contextLabel={headerContextLabel}>
          <FaithLogHeaderIconButton
            accessibilityLabel="알림 설정 화면으로 이동"
            badge
            iconName="bell"
            onPress={onOpenNotifications}
          />
          {canOpenAdminMode ? (
            <FaithLogHeaderPillButton
              accessibilityLabel="관리자 영역 선택"
              label="관리자"
              onPress={onOpenAdminMode}
              showChevron
            />
          ) : null}
        </FaithLogHeaderTopRow>
        <Text style={styles.figmaTitle}>캠퍼스 상세</Text>
      </View>

      <View style={styles.campusDetailCard}>
        <Text ellipsizeMode="tail" numberOfLines={1} style={styles.campusDetailTitle}>
          {title}
        </Text>
        <Text style={styles.campusDetailMeta}>
          {role} · {status}
        </Text>
        <Text style={styles.campusDetailHelper}>{inviteCodeMessage}</Text>
      </View>

      {detailState.status === 'loading' || detailState.status === 'idle' ? (
        <Loading message="캠퍼스 상세를 불러오고 있어요." />
      ) : null}
      {detailState.status === 'error' ? (
        <ErrorState
          title="캠퍼스 상세를 불러오지 못했어요"
          message={getCampusSwitchErrorMessage(detailState.error)}
          actionLabel="다시 불러오기"
          actionAccessibilityLabel="캠퍼스 상세 다시 불러오기"
          onActionPress={onRefresh}
        />
      ) : null}

      <View style={styles.profileRowList}>
        <ListRow
          accessibilityLabel="멤버십 상태 보기"
          label="멤버십 상태"
          supportingText="내 역할과 소속 상태 확인"
          value="보기"
        />
        <ListRow
          accessibilityLabel="다른 캠퍼스 초대코드 입력"
          label="다른 캠퍼스 참여"
          onPress={onInviteCodePress}
          supportingText="초대코드로 추가 가입"
          value="입력"
        />
      </View>

      <View style={styles.userActionSpacer} />
      <Button
        accessibilityLabel="캠퍼스 상세 확인 후 앱 홈으로 이동"
        fullWidth
        onPress={onContinue}>
        앱 시작하기
      </Button>
    </View>
  );
}

function UserHomeDashboard({
  onOpenCompanions,
  onOpenQuiz,
  canOpenAdminMode,
  onOpenAdminMode,
  onOpenAnnouncements,
  onOpenAnnouncement,
  onOpenDevotion,
  onOpenCoffeeDuty,
  onOpenMealDuty,
  onOpenMonthlyCalendar,
  onOpenNotifications,
  onOpenPayments,
  onOpenPrayers,
  onOpenYearlyRecap,
  onOpenWeeklyMaterials,
  onOpenShepherdAttendance,
  setAuthState,
  state,
  yearlyRecap,
}: {
  onOpenCompanions: (page: CompanionPage) => void;
  onOpenQuiz: () => void;
  canOpenAdminMode: boolean;
  onOpenAdminMode: () => void;
  onOpenAnnouncements: () => void;
  onOpenAnnouncement: (announcementId: number) => void;
  onOpenDevotion: () => void;
  onOpenCoffeeDuty: () => void;
  onOpenMealDuty: () => void;
  onOpenMonthlyCalendar: () => void;
  onOpenNotifications: () => void;
  onOpenPayments: () => void;
  onOpenPrayers: (entryMode: PrayerEntryMode) => void;
  onOpenYearlyRecap: () => void;
  onOpenWeeklyMaterials: () => void;
  onOpenShepherdAttendance: (data: ShepherdAttendanceHome) => void;
  setAuthState: SetAuthState;
  state: Extract<AuthGateState, {status: 'authenticated'}>;
  yearlyRecap: YearlyRecap | null;
}) {
  const [today, setToday] = useState(() => new Date());
  const weekStartDate = useMemo(() => getWeekStartDate(today), [today]);
  const {month, year} = useMemo(() => getYearMonth(today), [today]);
  const campusId = state.selectedCampus.campusId;
  const campusReady = isCampusRequestReady(campusId);
  const [monthlyDevotionState, setMonthlyDevotionState] = useState<
    CardState<DevotionMonthlySummary>
  >({status: 'idle'});
  const [chargeState, setChargeState] = useState<CardState<ChargeSummary>>({status: 'idle'});
  const [prayerState, setPrayerState] = useState<CardState<PrayerWeekSummary>>({status: 'idle'});
  const displayUserName = getCompactDisplayName(state.user.name, '사용자');
  const campusLabel = getHeaderCampusName(state.selectedCampus.campusName);
  const homeRequestSequence = useRef(0);
  const homeMounted = useRef(true);
  const currentHomeKey = useRef('');
  currentHomeKey.current = `${getAuthSessionGeneration()}:${campusId}:${year}-${month}:${weekStartDate}`;

  const loadHomeCards = async () => {
    // Runtime responses are validated, but this guard also protects the restore boundary
    // from dispatching campus-scoped requests if persisted/auth state is ever incomplete.
    if (!campusReady) return;
    const requestSequence = ++homeRequestSequence.current;
    const requestGeneration = getAuthSessionGeneration();
    const requestKey = `${requestGeneration}:${campusId}:${year}-${month}:${weekStartDate}`;
    setMonthlyDevotionState({status: 'loading'});
    setChargeState({status: 'loading'});
    setPrayerState({status: 'loading'});
    try {
      const {accessToken} = await getStoredTokens(requestGeneration);

      if (!accessToken) {
        if (!homeMounted.current || !isAuthSessionRequestAllowed(requestGeneration)) return;
        expireMissingAuthSession(requestGeneration);
        const error: ApiError = {
          kind: 'sessionExpired',
          message: '로그인이 만료되었습니다. 다시 로그인해 주세요.',
        };
        setMonthlyDevotionState({status: 'error', error});
        setChargeState({status: 'error', error});
        setPrayerState({status: 'error', error});
        setAuthState({status: 'sessionExpired', message: error.message});
        return;
      }

      const apply = <T,>(
        result: PromiseSettledResult<T>, currentKey: string,
        key: HomeCardKey,
        setter: (value: CardState<T>) => void,
      ) => {
        if (result.status === 'fulfilled') {
          if (!homeMounted.current || !isAuthSessionRequestAllowed(requestGeneration) ||
              !isCurrentRequest(requestSequence, homeRequestSequence.current, currentKey, currentHomeKey.current)) return;
          setter({status: 'success', data: result.value});
          return;
        }
        const error = toApiError(result.reason, getHomeCardFallbackMessage(key));
        if (!homeMounted.current || !isAuthSessionRequestAllowed(requestGeneration) || !shouldHandleRequestError(
          error, requestGeneration, getAuthSessionGeneration(),
        )) return;
        if (error.kind === 'sessionExpired') {
          setAuthState({status: 'sessionExpired', message: error.message});
          return;
        }
        if (!isCurrentRequest(requestSequence, homeRequestSequence.current, currentKey, currentHomeKey.current)) return;
        setter({status: 'error', error});
      };
      const settle = <T,>(promise: Promise<T>, key: HomeCardKey, setter: (value: CardState<T>) => void) =>
        settleIndependently(promise, (result) => apply(result, requestKey, key, setter));
      await Promise.all([
        settle(fetchDevotionMonthlySummary(accessToken, campusId, {month, year}), 'devotion', setMonthlyDevotionState),
        settle(fetchChargeSummary(accessToken, campusId, {month, year}), 'charges', setChargeState),
        settle(fetchPrayerWeek(accessToken, campusId, weekStartDate), 'prayers', setPrayerState),
      ]);
    } catch (error) {
      const apiError = toApiError(error, '홈 요약을 불러오지 못했습니다.');
      if (!homeMounted.current || !isAuthSessionRequestAllowed(requestGeneration) || !shouldHandleRequestError(
        apiError, requestGeneration, getAuthSessionGeneration(),
      )) return;
      if (apiError.kind === 'sessionExpired') {
        setAuthState({status: 'sessionExpired', message: apiError.message});
        return;
      }
      if (requestSequence !== homeRequestSequence.current) return;
      setMonthlyDevotionState({status: 'error', error: apiError});
      setChargeState({status: 'error', error: apiError});
      setPrayerState({status: 'error', error: apiError});
    }
  };

  useEffect(() => {
    homeMounted.current = true;
    return () => {
      homeMounted.current = false;
      homeRequestSequence.current += 1;
    };
  }, []);

  useEffect(() => {
    const refreshToday = () => {
      const nextToday = new Date();

      setToday((currentToday) =>
        formatLocalDate(currentToday) === formatLocalDate(nextToday) ? currentToday : nextToday,
      );
    };
    let timeoutId: ReturnType<typeof setTimeout>;
    const scheduleMidnightRefresh = () => {
      clearTimeout(timeoutId);
      const now = new Date();
      const nextMidnight = new Date(now);
      nextMidnight.setHours(24, 0, 1, 0);
      timeoutId = setTimeout(() => {
        refreshToday();
        scheduleMidnightRefresh();
      }, nextMidnight.getTime() - now.getTime());
    };
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        refreshToday();
        scheduleMidnightRefresh();
      }
    });

    refreshToday();
    scheduleMidnightRefresh();

    return () => {
      clearTimeout(timeoutId);
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    void loadHomeCards();
  }, [campusId, campusReady, month, weekStartDate, year]);

  const homeOverview = (<>
      <Text style={styles.figmaSectionTitle}>이번 달 요약</Text>
      <View style={styles.homeMetricRow}>
        <HomeMetricTile
          label="낸 금액"
          value={
            chargeState.status === 'success'
              ? formatCompactWon(getMonthlyPenaltyPaidAmount(chargeState.data))
              : '확인 중'
          }
        />
        <HomeMetricTile
          label="미납"
          tone="danger"
          value={
            chargeState.status === 'success'
              ? formatCompactWon(chargeState.data.monthlyUnpaidAmount)
              : '확인 중'
          }
        />
        <HomeMetricTile
          label="지각"
          tone="warning"
          value={
            monthlyDevotionState.status === 'success'
              ? `${monthlyDevotionState.data.devotion.saturdayLateMinutes}분`
              : '확인 중'
          }
        />
      </View>

      <Text style={styles.figmaSectionTitle}>경건생활</Text>
      <View style={styles.homeMetricRow}>
        <HomeMetricTile
          label="큐티"
          value={
            monthlyDevotionState.status === 'success'
              ? `${monthlyDevotionState.data.devotion.quietTimeCount}회`
              : '확인 중'
          }
          onPress={onOpenDevotion}
        />
        <HomeMetricTile
          label="기도"
          value={
            monthlyDevotionState.status === 'success'
              ? `${monthlyDevotionState.data.devotion.prayerCount}회`
              : '확인 중'
          }
          onPress={onOpenDevotion}
        />
        <HomeMetricTile
          label="말씀"
          value={
            monthlyDevotionState.status === 'success'
              ? `${monthlyDevotionState.data.devotion.bibleReadingCount}회`
              : '확인 중'
          }
          onPress={onOpenDevotion}
        />
      </View>
  </>);

  return (
    <View style={styles.userFrame}>
      <View style={styles.figmaHeader}>
        <FaithLogHeaderTopRow campusLabel={campusLabel} contextLabel={`${displayUserName}님`}>
          <FaithLogHeaderIconButton
            accessibilityLabel="알림 설정 화면으로 이동"
            badge
            iconName="bell"
            onPress={onOpenNotifications}
          />
          {canOpenAdminMode ? (
            <FaithLogHeaderPillButton
              accessibilityLabel="관리자 영역 선택"
              label="관리자"
              onPress={onOpenAdminMode}
              showChevron
            />
          ) : null}
        </FaithLogHeaderTopRow>
        <Text
          adjustsFontSizeToFit
          ellipsizeMode="tail"
          minimumFontScale={0.82}
          numberOfLines={1}
          style={styles.figmaTitle}>
          {displayUserName}님, 오늘의 FaithLog
        </Text>
      </View>

      {campusReady && isCompanionPreviewEnabled() ? <NewFriendsAnnouncement /> : null}
      {isCompanionPreviewEnabled() ? <CompanionGarden mode="home" onOpen={onOpenCompanions} onOpenQuiz={onOpenQuiz}
        decorationScope={`faithlog.garden.decorations.${state.user.id}.${campusId}`} /> :
        <Button variant="secondary" accessibilityLabel="오늘의 성경 퀴즈 풀기" onPress={onOpenQuiz}>퀴즈 풀기</Button>}

      {yearlyRecap ? (
        <YearlyRecapHomeCard
          onPress={onOpenYearlyRecap}
          recapYear={yearlyRecap.recapYear}
        />
      ) : null}

      {!isCompanionPreviewEnabled() ? homeOverview : null}
      {campusReady && isShepherdAttendanceCapabilityEnabled() ? (
        <HomeShepherdAttendanceSection
          api={getShepherdAttendanceRuntimeApi()}
          campusId={campusId}
          key={`home-shepherd-attendance-campus-${campusId}`}
          getAccessToken={async () => {
            const token = await resolveCurrentAccessToken(() => undefined);
            if (!token) throw new Error('Missing access token');
            return token;
          }}
          onOpen={onOpenShepherdAttendance}
        />
      ) : null}
      {campusReady ? <HomeAnnouncementCapabilitySection
        campusId={campusId}
        key={`home-announcements-campus-${campusId}`}
        onOpenAll={onOpenAnnouncements}
        onOpenAnnouncement={onOpenAnnouncement}
        userId={state.user.id}
      /> : null}
      <HomeCalendarEntryCard onPress={onOpenMonthlyCalendar} />
      {campusReady && isWeeklyMaterialCapabilityEnabled() ? (
        <HomeWeeklyMaterialsEntryCard onPress={onOpenWeeklyMaterials} />
      ) : null}
      <HomeDutyManagementCards
        campusId={campusId}
        onOpenCoffee={onOpenCoffeeDuty}
        onOpenMeal={onOpenMealDuty}
        setAuthState={setAuthState}
        userId={state.user.id}
      />
      <HomePrayerEntryCard
        entryMode="groups"
        onPress={() => onOpenPrayers('groups')}
        prayerState={prayerState}
      />
      <HomePrayerEntryCard
        entryMode="input"
        onPress={() => onOpenPrayers('input')}
        prayerState={prayerState}
      />
      <HomeChargeEntryCard chargeState={chargeState} onPress={onOpenPayments} />

      {isCompanionPreviewEnabled() ? homeOverview : null}

    </View>
  );
}

function getMonthlyPenaltyPaidAmount(summary: ChargeSummary) {
  return (
    summary.monthlyByCategory.find((category) => category.paymentCategory === 'PENALTY')
      ?.paidAmount ?? 0
  );
}

function AdminModeSelectorSheet({
  onCancel,
  onSelect,
  routes,
  visible,
}: {
  onCancel: () => void;
  onSelect: (route: AdminModeRoute) => void;
  routes: AdminModeRoute[];
  visible: boolean;
}) {
  return (
    <AppModal
      animationType="fade"
      onRequestClose={onCancel}
      transparent
      visible={visible && routes.length > 0}>
      <View style={styles.modeSheetRoot}>
        <Pressable
          accessibilityLabel="관리자 이동 선택 닫기"
          accessibilityRole="button"
          onPress={onCancel}
          style={styles.modeSheetBackdrop}
        />
        <View style={styles.modeSheetContainer}>
          <View style={styles.modeSheet}>
            <Eyebrow>관리자 선택</Eyebrow>
            <Title>관리할 영역을 선택하세요</Title>
            <Body>캠퍼스 운영 또는 전역 관리를 선택해 주세요.</Body>
            <View style={styles.modeSheetOptionList}>
              {routes.map((route) => (
                <Pressable
                  accessibilityLabel={`${getRouteLabel(route)}로 이동`}
                  accessibilityRole="button"
                  key={route}
                  onPress={() => onSelect(route)}
                  style={({pressed}) => [
                    styles.modeSheetOption,
                    pressed ? styles.authButtonPressed : null,
                  ]}>
                  <View style={styles.modeSheetOptionIcon}>
                    <IconexIcon
                      color={colors.primary}
                      name="settings"
                      size={20}
                      strokeWidth={1.7}
                    />
                  </View>
                  <View style={styles.modeSheetOptionText}>
                    <Text style={styles.modeSheetOptionTitle}>{getRouteLabel(route)}</Text>
                    <Text style={styles.modeSheetOptionBody}>
                      {route === 'serviceAdmin'
                        ? '전역 사용자와 캠퍼스를 관리합니다.'
                        : '선택한 캠퍼스 운영을 관리합니다.'}
                    </Text>
                  </View>
                </Pressable>
              ))}
            </View>
            <Button
              accessibilityLabel="관리자 이동 선택 취소"
              onPress={onCancel}
              variant="secondary">
              취소
            </Button>
          </View>
        </View>
      </View>
    </AppModal>
  );
}

function HomeMetricTile({
  label,
  onPress,
  tone = 'default',
  value,
}: {
  label: string;
  onPress?: () => void;
  tone?: 'danger' | 'default' | 'warning';
  value: string;
}) {
  const content = (
    <>
      <Text style={styles.homeMetricLabel}>{label}</Text>
      <Text
        adjustsFontSizeToFit
        minimumFontScale={0.75}
        numberOfLines={1}
        style={[
          styles.homeMetricValue,
          tone === 'danger' ? styles.homeMetricValueDanger : null,
          tone === 'warning' ? styles.homeMetricValueWarning : null,
        ]}>
        {value}
      </Text>
    </>
  );

  if (onPress) {
    return (
      <Pressable
        accessibilityLabel={`${label} 상세 보기`}
        accessibilityRole="button"
        onPress={onPress}
        style={({pressed}) => [styles.homeMetricTile, pressed ? styles.authButtonPressed : null]}>
        {content}
      </Pressable>
    );
  }

  return <View style={styles.homeMetricTile}>{content}</View>;
}

function HomeCalendarEntryCard({onPress}: {onPress: () => void}) {
  return (
    <Pressable
      accessibilityLabel="월간 경건생활 캘린더 보기"
      accessibilityRole="button"
      onPress={onPress}
      style={({pressed}) => [styles.homeCalendarCard, pressed ? styles.authButtonPressed : null]}>
      <View style={styles.homeCalendarIcon}>
        <IconexIcon color={colors.primary} name="calendar" size={22} strokeWidth={1.7} />
      </View>
      <View style={styles.homeCalendarText}>
        <Text ellipsizeMode="tail" numberOfLines={1} style={styles.homeCalendarTitle}>
          캘린더
        </Text>
        <Text ellipsizeMode="tail" numberOfLines={1} style={styles.homeCalendarBody}>
          이번 달 체크 보기
        </Text>
      </View>
      <View style={styles.homeCalendarButton}>
        <Text style={styles.homeCalendarButtonText}>보기</Text>
      </View>
    </Pressable>
  );
}

function HomeWeeklyMaterialsEntryCard({onPress}: {onPress: () => void}) {
  return (
    <Pressable
      accessibilityLabel="이번 주 자료 보기"
      accessibilityRole="button"
      onPress={onPress}
      style={({pressed}) => [styles.homeCalendarCard, pressed ? styles.authButtonPressed : null]}>
      <View style={styles.homeCalendarIcon}>
        <IconexIcon color={colors.primary} name="document" size={22} strokeWidth={1.7} />
      </View>
      <View style={styles.homeCalendarText}>
        <Text ellipsizeMode="tail" numberOfLines={1} style={styles.homeCalendarTitle}>
          이번 주 자료
        </Text>
        <Text ellipsizeMode="tail" numberOfLines={1} style={styles.homeCalendarBody}>
          목자지침·주일·토목모 나눔지 PDF
        </Text>
      </View>
      <View style={styles.homeCalendarButton}>
        <Text style={styles.homeCalendarButtonText}>보기</Text>
      </View>
    </Pressable>
  );
}

function HomePrayerEntryCard({
  entryMode,
  onPress,
  prayerState,
}: {
  entryMode: PrayerEntryMode;
  onPress: () => void;
  prayerState: CardState<PrayerWeekSummary>;
}) {
  const variant = getHomePrayerEntryVariant(prayerState);
  const copy = getHomePrayerEntryCopy(entryMode, variant, prayerState);
  const iconName = entryMode === 'groups' ? 'document' : 'plus';

  return (
    <Pressable
      accessibilityLabel={`${copy.title} ${copy.actionLabel}`}
      accessibilityRole="button"
      onPress={onPress}
      style={({pressed}) => [
        styles.homePrayerCard,
        variant === 'suggestion' ? styles.homePrayerCardSuggested : null,
        pressed ? styles.authButtonPressed : null,
      ]}>
      <View style={styles.homePrayerIcon}>
        <IconexIcon color={colors.primary} name={iconName} size={22} strokeWidth={1.7} />
      </View>
      <View style={styles.homePrayerText}>
        <Text ellipsizeMode="tail" numberOfLines={1} style={styles.homePrayerTitle}>
          {copy.title}
        </Text>
        <Text ellipsizeMode="tail" numberOfLines={1} style={styles.homePrayerBody}>
          {copy.body}
        </Text>
      </View>
      <View style={styles.homePrayerButton}>
        <Text style={styles.homePrayerButtonText}>{copy.actionLabel}</Text>
      </View>
    </Pressable>
  );
}

function HomeChargeEntryCard({
  chargeState,
  onPress,
}: {
  chargeState: CardState<ChargeSummary>;
  onPress: () => void;
}) {
  const body =
    chargeState.status === 'success' && chargeState.data.monthlyUnpaidAmount > 0
      ? `${formatCompactWon(chargeState.data.monthlyUnpaidAmount)} 미납`
      : '납부 내역 확인';

  return (
    <Pressable
      accessibilityLabel="최근 청구 항목 입금"
      accessibilityRole="button"
      onPress={onPress}
      style={({pressed}) => [styles.homeChargeCard, pressed ? styles.authButtonPressed : null]}>
      <View style={styles.homeChargeIcon}>
        <IconexIcon color={colors.primary} name="coins" size={22} strokeWidth={1.7} />
      </View>
      <View style={styles.homeChargeText}>
        <Text ellipsizeMode="tail" numberOfLines={1} style={styles.homeChargeTitle}>
          최근 청구 항목
        </Text>
        <Text ellipsizeMode="tail" numberOfLines={1} style={styles.homeChargeBody}>
          {body}
        </Text>
      </View>
      <View style={styles.homeChargeButton}>
        <Text style={styles.homeChargeButtonText}>입금</Text>
      </View>
    </Pressable>
  );
}

function RoutePlaceholder({
  activeCampusCount,
  onCampusSwitchPress,
  route,
  selectedCampusDetail,
  state,
}: {
  activeCampusCount: number;
  onCampusSwitchPress: () => void;
  route: Exclude<ShellRoute, 'devotion' | 'payments' | 'polls' | 'prayers' | 'profile' | 'userHome'>;
  selectedCampusDetail: CampusDetail | null;
  state: Extract<AuthGateState, {status: 'authenticated'}>;
}) {
  return (
    <Card>
      <Eyebrow>앱 시작 완료</Eyebrow>
      <Title>{state.selectedCampus.campusName}</Title>
      <Body>{state.user.name}님 세션을 복구했고, ACTIVE 캠퍼스로 진입했습니다.</Body>
      <View style={styles.metaGrid}>
        <ListRow label="사용자" supportingText="전역 역할" value={state.user.role} />
        <ListRow
          label="캠퍼스 역할"
          supportingText={`${getRouteLabel(route)} 접근 기준`}
          value={state.selectedCampus.campusRole}
        />
        {selectedCampusDetail ? (
          <ListRow
            label="상세 조회"
            supportingText="현재 캠퍼스 운영 상태"
            value={selectedCampusDetail.isActive ? 'ACTIVE' : 'PAUSED'}
          />
        ) : null}
      </View>
      {activeCampusCount > 1 ? (
        <Button
          accessibilityLabel="캠퍼스 변경 시트 열기"
          onPress={onCampusSwitchPress}
          variant="secondary">
          캠퍼스 변경
        </Button>
      ) : null}
    </Card>
  );
}

function getPrayerEntryPolicy(prayers: PrayerWeekSummary) {
  if (prayers.status === 'OPEN' && getAssignedPrayerMemberCount(prayers) > 0) {
    return '이번 주 루틴';
  }

  return '공동체 루틴';
}

function getHomePrayerEntryVariant(
  prayerState: CardState<PrayerWeekSummary>,
): HomePrayerEntryVariant {
  if (
    prayerState.status === 'success' &&
    prayerState.data.status === 'OPEN' &&
    getAssignedPrayerMemberCount(prayerState.data) > 0
  ) {
    return 'suggestion';
  }

  if (prayerState.status === 'success' && getAssignedPrayerMemberCount(prayerState.data) > 0) {
    return 'always';
  }

  return 'default';
}

function getHomePrayerEntryCopy(
  entryMode: PrayerEntryMode,
  variant: HomePrayerEntryVariant,
  prayerState: CardState<PrayerWeekSummary>,
) {
  if (entryMode === 'groups') {
    if (prayerState.status === 'loading' || prayerState.status === 'idle') {
      return {
        actionLabel: '보기',
        body: '조별 기도 확인',
        eyebrow: '공동체 기도',
        title: '조별 기도제목',
      };
    }

    if (prayerState.status === 'error') {
      return {
        actionLabel: '확인',
        body: '기도 화면에서 확인',
        eyebrow: '공동체 기도',
        title: '조별 기도제목',
      };
    }

    return {
      actionLabel: '보기',
      body: getPrayerProgressSummary(prayerState.data),
      eyebrow: getPrayerEntryPolicy(prayerState.data),
      title: '조별 기도제목',
    };
  }

  if (prayerState.status === 'loading' || prayerState.status === 'idle') {
    return {
      actionLabel: '작성',
      body: '내 조 확인 중',
      eyebrow: '내 기도제목',
      title: '기도제목 입력',
    };
  }

  if (prayerState.status === 'error') {
    return {
      actionLabel: '확인',
      body: '내 조 확인 필요',
      eyebrow: '내 기도제목',
      title: '기도제목 입력',
    };
  }

  if (!prayerState.data.myGroupId) {
    return {
      actionLabel: '확인',
      body: '배정 후 작성 가능',
      eyebrow: getPrayerEntryPolicy(prayerState.data),
      title: '기도제목 입력',
    };
  }

  if (variant === 'suggestion') {
    return {
      actionLabel: '작성',
      body: '내 기도 작성',
      eyebrow: getPrayerEntryPolicy(prayerState.data),
      title: '기도제목 입력',
    };
  }

  return {
    actionLabel: '보기',
    body: '내 조 상태 확인',
    eyebrow: '내 기도제목',
    title: '기도제목 입력',
  };
}

function getPrayerProgressSummary(prayers: PrayerWeekSummary) {
  const totalTargetCount = getAssignedPrayerMemberCount(prayers);
  const totalSubmittedCount = getAssignedPrayerSubmittedCount(prayers);

  if (totalTargetCount === 0) {
    return '기도조 배정 대기';
  }

  const myGroup = prayers.myGroupId
    ? prayers.groups.find((group) => group.groupId === prayers.myGroupId)
    : undefined;

  if (!myGroup) {
    return `전체 ${totalSubmittedCount}/${totalTargetCount} 작성`;
  }

  const myGroupSubmittedCount = myGroup.members.filter(
    (member) => member.submittedAt || member.content?.trim(),
  ).length;

  return `전체 ${totalSubmittedCount}/${totalTargetCount} · 우리 조 ${myGroupSubmittedCount}/${myGroup.members.length}`;
}

function getAssignedPrayerMemberCount(prayers: PrayerWeekSummary) {
  const memberIds = new Set<number>();

  prayers.groups.forEach((group) => {
    group.members.forEach((member) => {
      memberIds.add(member.userId);
    });
  });

  return memberIds.size || prayers.targetMemberCount;
}

function getAssignedPrayerSubmittedCount(prayers: PrayerWeekSummary) {
  const memberIds = new Set<number>();

  prayers.groups.forEach((group) => {
    group.members.forEach((member) => {
      if (member.submittedAt || member.content?.trim()) {
        memberIds.add(member.userId);
      }
    });
  });

  return memberIds.size || prayers.submittedCount;
}

function getHeaderCampusName(campusName: string) {
  return getCompactDisplayName(campusName, '내 캠퍼스', 18);
}

function getCompactDisplayName(value: string | null | undefined, fallback: string, maxLength = 12) {
  const normalized = normalizeDisplayLabel(value);

  if (!normalized) {
    return fallback;
  }

  if (normalized.length <= maxLength) {
    return normalized;
  }

  return `${normalized.slice(0, Math.max(1, maxLength - 3))}...`;
}

function normalizeDisplayLabel(value: string | null | undefined) {
  return (value ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/PERF_\d{8}_[A-Z0-9_]+/gi, 'PERF');
}

function getWeekStartDate(date: Date) {
  const start = new Date(date);
  const day = start.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  start.setDate(start.getDate() + diff);

  return formatLocalDate(start);
}

function getYearMonth(date: Date) {
  return {
    year: date.getFullYear(),
    month: date.getMonth() + 1,
  };
}

function formatLocalDate(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;
}

function toApiError(error: unknown, fallback: string): ApiError {
  if (error instanceof FaithLogApiError) {
    return error.detail;
  }

  return {kind: 'error', message: fallback};
}

function getHomeCardFallbackMessage(key: HomeCardKey) {
  switch (key) {
    case 'overview':
      return '내 정보와 캠퍼스 목록을 불러오지 못했습니다.';
    case 'devotion':
      return '이번 주 경건생활을 불러오지 못했습니다.';
    case 'charges':
      return '납부 요약을 불러오지 못했습니다.';
    case 'polls':
      return '투표 목록을 불러오지 못했습니다.';
    case 'prayers':
      return '기도제목을 불러오지 못했습니다.';
    default:
      return assertNever(key);
  }
}

function NotificationSettingsDetail({
  setAuthState,
  userId,
}: {
  setAuthState: SetAuthState;
  userId: number;
}) {
  const [state, setState] = useState<NotificationUiState>({status: 'checking'});
  const notificationCoordinator = useRef(
    createNotificationOperationCoordinator(isAuthSessionRequestAllowed),
  ).current;

  const inspect = async (
    identity: NotificationOperationIdentity = notificationCoordinator.start(
      getAuthSessionGeneration(),
    ),
  ) => {
    const isCurrent = () => notificationCoordinator.isCurrent(identity);
    if (!isCurrent()) return;
    setState({status: 'checking'});
    try {
      const accessToken = await resolveCurrentAccessToken(() => {
        setAuthState({
          status: 'sessionExpired',
          message: '로그인이 만료되었습니다. 다시 로그인해 주세요.',
        });
      });
      if (!accessToken || !isCurrent()) return;
      const nextState = await inspectFcmRegistrationStatusWithCleanup(
        accessToken,
        userId,
        identity.generation as AuthSessionGeneration,
      );
      if (!isCurrent()) return;
      setState(nextState);
    } catch {
      if (!isCurrent()) return;
      setState({
        status: 'error',
        error: {kind: 'error', message: '알림 설정을 확인하지 못했습니다.'},
      });
    }
  };

  const register = async () => {
    if (state.status === 'registering') {
      return;
    }

    const requestGeneration = getAuthSessionGeneration();
    const identity = notificationCoordinator.start(requestGeneration);
    const isCurrent = () => notificationCoordinator.isCurrent(identity);
    setState({status: 'registering'});
    try {
      const accessToken = await resolveCurrentAccessToken(() => {
        setAuthState({
          status: 'sessionExpired',
          message: '로그인이 만료되었습니다. 다시 로그인해 주세요.',
        });
      });
      if (!accessToken || !isCurrent()) return;

      const result = await registerCurrentFcmToken(
        accessToken,
        userId,
        requestGeneration,
      );
      if (!isCurrent()) return;
      setState(result);
    } catch (error) {
      if (!isCurrent()) return;
      const apiError = toApiError(error, '기기 알림을 연결하지 못했습니다.');
      setState({status: 'error', error: apiError});

      if (apiError.kind === 'sessionExpired') {
        setAuthState({status: 'sessionExpired', message: apiError.message});
      }
    }
  };

  const deactivate = async () => {
    if (state.status === 'deactivating') {
      return;
    }

    const requestGeneration = getAuthSessionGeneration();
    const identity = notificationCoordinator.start(requestGeneration);
    const isCurrent = () => notificationCoordinator.isCurrent(identity);
    setState({status: 'deactivating'});
    try {
      const accessToken = await resolveCurrentAccessToken(() => {
        setAuthState({
          status: 'sessionExpired',
          message: '로그인이 만료되었습니다. 다시 로그인해 주세요.',
        });
      });
      if (!accessToken || !isCurrent()) return;

      await deactivateCurrentFcmToken(
        accessToken,
        userId,
        requestGeneration,
      );
      if (!isCurrent()) return;
      await inspect(identity);
    } catch (error) {
      if (!isCurrent()) return;
      const apiError = toApiError(error, '기기 알림 연결을 해제하지 못했습니다.');
      setState({status: 'error', error: apiError});

      if (apiError.kind === 'sessionExpired') {
        setAuthState({status: 'sessionExpired', message: apiError.message});
      }
    }
  };

  useEffect(() => {
    notificationCoordinator.setup();
    void inspect();
    return () => {
      notificationCoordinator.cleanup();
    };
  }, []);

  const openSystemSettings =
    state.status === 'permissionDenied' &&
    (state.permission === 'blocked' || state.permission === 'unavailable');
  const busy =
    state.status === 'checking' ||
    state.status === 'registering' ||
    state.status === 'deactivating';
  const fcmDisabled = state.status === 'disabled';

  return (
    <View style={styles.notificationDetailCard}>
      <View style={styles.notificationDetailHeader}>
        <Text style={styles.notificationDetailTitle}>알림 권한</Text>
        <Text style={styles.notificationDetailBody}>
          알림 권한과 이 기기의 알림 연결 상태를 확인합니다.
        </Text>
      </View>
      <View style={styles.notificationRowList}>
        {renderNotificationSettingRows(state)}
      </View>
      {state.status === 'error' ? (
        <InlineError message={getNotificationApiErrorMessage(state.error)} />
      ) : null}
      <View style={styles.notificationActionRow}>
        <Button
          accessibilityLabel="알림 설정 다시 확인"
          disabled={busy}
          onPress={notificationCoordinator.createInspectPressHandler(() => inspect())}
          variant="secondary">
          {state.status === 'checking' ? '확인 중...' : '다시 확인'}
        </Button>
        <Button
          accessibilityLabel={openSystemSettings ? 'OS 알림 설정 열기' : '기기 알림 등록 다시 시도'}
          disabled={busy || fcmDisabled}
          onPress={openSystemSettings ? () => void openNotificationSettings() : register}>
          {openSystemSettings ? '설정 열기' : state.status === 'registering' ? '등록 중...' : '알림 켜기'}
        </Button>
        <Button
          accessibilityLabel="이 기기 알림 연결 해제"
          disabled={busy || fcmDisabled}
          onPress={deactivate}
          variant="danger">
          {state.status === 'deactivating' ? '비활성화 중...' : '비활성화'}
        </Button>
      </View>
    </View>
  );
}

function renderNotificationSettingRows(state: NotificationUiState) {
  switch (state.status) {
    case 'checking':
      return <ListRow label="상태" supportingText="앱 시작 시 권한과 등록 상태 확인" value="확인 중" />;
    case 'registering':
      return <ListRow label="알림 등록" supportingText="이 기기로 알림을 받을 수 있게 연결 중" value="진행 중" />;
    case 'deactivating':
      return <ListRow label="알림 해제" supportingText="이 기기의 알림 연결을 정리 중" value="진행 중" />;
    case 'registered':
      return (
        <>
          <ListRow label="권한" supportingText="알림을 받을 수 있어요" value="허용됨" />
          <ListRow label="등록 상태" supportingText="서버와 연결됨" value="완료" />
          <ListRow label="기기 유형" supportingText="현재 기기 기준" value={state.registration.deviceType} />
          <ListRow label="앱 버전" supportingText="등록된 앱 버전" value={state.registration.appVersion} />
        </>
      );
    case 'registeredLocal':
      return (
        <>
          <ListRow label="권한" supportingText="알림을 받을 수 있어요" value="허용됨" />
          <ListRow label="등록 상태" supportingText="이 기기에 저장됨" value="완료" />
        </>
      );
    case 'permissionPrompt':
      return (
        <>
          <ListRow label="권한" supportingText="알림 권한 요청 전 안내 필요" value="미승인" />
          <ListRow label="연결" supportingText="권한 승인 후 기기 알림 연결 가능" value="대기" />
        </>
      );
    case 'permissionDenied':
      return (
        <>
          <ListRow label="권한" supportingText="기기 알림 설정 확인 필요" value={getPermissionValue(state.permission)} />
          <ListRow label="복구" supportingText={getNotificationPermissionMessage(state.permission)} value="필요" />
        </>
      );
    case 'tokenUnavailable':
      return (
        <>
          <ListRow label="권한" supportingText="기기 알림은 허용됨" value="허용됨" />
          <ListRow label="연결" supportingText={state.message} value="대기" />
        </>
      );
    case 'optedOut':
      return (
        <>
          <ListRow label="알림 연결" supportingText={state.message} value="비활성화" />
          <ListRow label="다시 켜기" supportingText="알림 켜기를 누르면 다시 연결됩니다" value="선택" />
        </>
      );
    case 'optedOutPending':
      return (
        <>
          <ListRow label="알림 연결" supportingText={state.message} value="확인 필요" />
          <ListRow label="재시도" supportingText="다시 확인하면 서버 해제를 재시도합니다" value="대기" />
        </>
      );
    case 'disabled':
      return (
        <>
          <ListRow label="상태" supportingText={state.message} value="꺼짐" />
          <ListRow label="연결" supportingText="preview/prod 앱 빌드에서만 사용" value="대기" />
        </>
      );
    case 'error':
      return <ListRow label="상태" supportingText="알림 설정 확인 또는 등록 실패" value="오류" />;
    case 'dismissed':
      return <ListRow label="상태" supportingText="이번 세션에서 안내를 닫았습니다" value="나중에" />;
    default:
      return assertNever(state);
  }
}

function getPermissionValue(permission: 'denied' | 'blocked' | 'unavailable') {
  switch (permission) {
    case 'denied':
      return '거부됨';
    case 'blocked':
      return '차단됨';
    case 'unavailable':
      return '확인 제한';
    default:
      return assertNever(permission);
  }
}

function getNotificationPermissionMessage(permission: 'denied' | 'blocked' | 'unavailable') {
  switch (permission) {
    case 'denied':
      return '알림 권한이 거부되었습니다. 다시 요청할 수 있어요.';
    case 'blocked':
      return 'OS 설정에서 알림을 허용해주세요.';
    case 'unavailable':
      return '현재 앱에서는 OS 알림 권한을 직접 확인하지 못합니다.';
    default:
      return assertNever(permission);
  }
}

function getNotificationApiErrorMessage(error: ApiError) {
  return getApiErrorPresentation(error, {
    conflictMessage: '서버의 알림 연결 상태와 충돌했습니다. 알림 설정을 다시 확인해 주세요.',
    permissionMessage: '기기 알림을 연결하거나 해제할 권한이 없습니다.',
  }).message;
}

function getCampusSelectContext(
  campuses: CampusMembershipSummary[],
  currentCampusId: number,
) {
  const currentCampus =
    campuses.find((campus) => campus.campusId === currentCampusId) ?? campuses[0];

  if (!currentCampus) {
    return 'FaithLog';
  }

  return currentCampus.campusName;
}

function getCampusRoleDisplayLabel(role: string) {
  switch (role) {
    case 'CAMPUS_LEADER':
      return '리더';
    case 'ELDER':
      return '장로';
    case 'MINISTER':
      return '교역자';
    case 'MEMBER':
      return '일반 멤버';
    default:
      return '멤버';
  }
}

function ProfileScreen({
  canOpenAdminMode,
  canSwitchCampus,
  onBackToProfile,
  onInviteCodePress,
  onCampusSwitchPress,
  onLogoutPress,
  onOpenAccountDeletion,
  onOpenAdminMode,
  onOpenCoffeeDuty,
  onOpenMealDuty,
  onOpenNotifications,
  onOpenPasswordChange,
  profileView,
  setAuthState,
  state,
}: {
  canOpenAdminMode: boolean;
  canSwitchCampus: boolean;
  onBackToProfile: () => void;
  onInviteCodePress: () => void;
  onCampusSwitchPress: () => void;
  onLogoutPress: () => void;
  onOpenAccountDeletion: () => void;
  onOpenAdminMode: () => void;
  onOpenCoffeeDuty: () => void;
  onOpenMealDuty: () => void;
  onOpenNotifications: () => void;
  onOpenPasswordChange: () => void;
  profileView: 'accountDeletion' | 'coffee' | 'main' | 'meal' | 'notifications' | 'password';
  setAuthState: SetAuthState;
  state: Extract<AuthGateState, {status: 'authenticated'}>;
}) {
  if (profileView === 'accountDeletion') {
    return (
      <AccountDeletionScreen
        onBack={onBackToProfile}
        setAuthState={setAuthState}
        state={state}
      />
    );
  }

  if (profileView === 'password') {
    return (
      <ProfilePasswordChangeScreen
        onBack={onBackToProfile}
        onPasswordChanged={(warning) => setAuthState({
          status: 'signedOut',
          ...(warning ? {warning} : {}),
        })}
        onSessionExpired={(message) => setAuthState({status: 'sessionExpired', message})}
      />
    );
  }

  if (profileView === 'notifications') {
    return (
      <View style={styles.userFrame}>
        <View style={styles.figmaHeader}>
          <FaithLogHeaderTopRow
            campusLabel={state.selectedCampus.campusName}
            contextLabel={`${state.user.name}님`}>
            <FaithLogHeaderPillButton
              accessibilityLabel="내정보 화면으로 돌아가기"
              label="뒤로"
              onPress={onBackToProfile}
            />
          </FaithLogHeaderTopRow>
          <Text style={styles.figmaTitle}>알림 설정</Text>
        </View>
        <NotificationSettingsDetail
          setAuthState={setAuthState}
          userId={state.user.id}
        />
      </View>
    );
  }

  if (profileView === 'coffee') {
    return (
      <CoffeeDutyScreen
        canOpenAdminMode={canOpenAdminMode}
        onBack={onBackToProfile}
        onOpenAdminMode={onOpenAdminMode}
        onOpenNotifications={onOpenNotifications}
        setAuthState={setAuthState}
        state={state}
      />
    );
  }

  if (profileView === 'meal') {
    return (
      <MealDutyScreen
        onBack={onBackToProfile}
        setAuthState={setAuthState}
        state={state}
      />
    );
  }

  return (
    <View style={styles.userFrame}>
      <View style={styles.figmaHeader}>
        <FaithLogHeaderTopRow
          campusLabel={state.selectedCampus.campusName}
          contextLabel={`${state.user.name}님`}>
          <FaithLogHeaderIconButton
            accessibilityLabel="알림 설정 화면으로 이동"
            badge
            iconName="bell"
            onPress={onOpenNotifications}
          />
          {canOpenAdminMode ? (
            <FaithLogHeaderPillButton
              accessibilityLabel="관리자 영역 선택"
              label="관리자"
              onPress={onOpenAdminMode}
              showChevron
            />
          ) : null}
        </FaithLogHeaderTopRow>
        <Text style={styles.figmaTitle}>내 정보</Text>
      </View>

      <View style={styles.profileCard}>
        <View style={styles.profileAvatar}>
          <IconexIcon color={colors.textPrimary} name="user" size={24} strokeWidth={1.7} />
        </View>
        <View style={styles.profileInfo}>
          <ProfileNameEditor
            onSessionExpired={(message) => {
              setAuthState({status: 'sessionExpired', message});
            }}
            user={state.user}
          />
          <Text ellipsizeMode="tail" numberOfLines={1} style={styles.profileCampusText}>
            {state.selectedCampus.campusName} · {getCampusRoleDisplayLabel(state.selectedCampus.campusRole)}
          </Text>
        </View>
      </View>

      <Text style={styles.figmaSectionTitle}>공동체</Text>
      <View style={styles.profileRowList}>
        <ProfileActionRow
          actionLabel={canSwitchCampus ? '관리' : '입력'}
          icon="add-user"
          onPress={onInviteCodePress}
          subtitle="다른 캠퍼스 초대코드 입력"
          title="캠퍼스 참여 코드"
        />
      </View>

      <Text style={styles.figmaSectionTitle}>계정 설정</Text>
      <View style={styles.profileRowList}>
        <CoffeeDutyProfileRow
          onOpen={onOpenCoffeeDuty}
          setAuthState={setAuthState}
          state={state}
        />
        <MealDutyProfileRow
          onOpen={onOpenMealDuty}
          setAuthState={setAuthState}
          state={state}
        />
        <ProfileActionRow
          actionLabel="설정"
          icon="bell"
          onPress={onOpenNotifications}
          subtitle="권한과 이 기기의 알림 연결 상태"
          title="알림 설정"
        />
        <ProfileActionRow
          actionLabel={canSwitchCampus ? '변경' : '보기'}
          icon="category"
          onPress={() => {
            if (canSwitchCampus) {
              onCampusSwitchPress();
              return;
            }

            return;
          }}
          subtitle={state.selectedCampus.campusName}
          title="내 캠퍼스"
        />
        {canSwitchCampus ? (
          <ProfileActionRow
            actionLabel="전환"
            icon="settings"
            onPress={onCampusSwitchPress}
            subtitle="관리 중인 캠퍼스를 변경하거나 새 캠퍼스를 생성"
            title="캠퍼스 전환"
          />
        ) : null}
        <ProfileActionRow
          actionLabel="변경"
          icon="lock"
          onPress={onOpenPasswordChange}
          subtitle="현재 비밀번호 확인 후 모든 세션 종료"
          title="비밀번호"
        />
        <ProfileActionRow
          actionLabel="로그아웃"
          actionTone="danger"
          icon="lock-open"
          onPress={onLogoutPress}
          subtitle="현재 기기에서 세션 종료"
          title="로그아웃"
        />
        <ProfileActionRow
          actionLabel="탈퇴"
          actionTone="danger"
          icon="user"
          onPress={onOpenAccountDeletion}
          subtitle="계정 삭제와 개인정보 익명화 요청"
          title="회원 탈퇴"
        />
      </View>
    </View>
  );
}

function AccountDeletionScreen({
  onBack,
  setAuthState,
  state,
}: {
  onBack: () => void;
  setAuthState: SetAuthState;
  state: Extract<AuthGateState, {status: 'authenticated'}>;
}) {
  const [password, setPassword] = useState('');
  const [confirmText, setConfirmText] = useState('');
  const [confirmVisible, setConfirmVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const deletionInFlightRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const canDelete = password.length > 0 && confirmText === ACCOUNT_DELETE_CONFIRM_TEXT && !busy;

  const openConfirm = () => {
    if (!canDelete) {
      setError(
        confirmText === ACCOUNT_DELETE_CONFIRM_TEXT
          ? '현재 비밀번호를 입력해 주세요.'
          : '확인 문구가 일치하지 않습니다.',
      );
      return;
    }

    Keyboard.dismiss();
    setError(null);
    setConfirmVisible(true);
  };

  const submitDelete = async () => {
    if (deletionInFlightRef.current || busy || !canDelete) {
      return;
    }

    deletionInFlightRef.current = true;
    const deletionGeneration = getAuthSessionGeneration();
    let shouldResetBusy = true;
    setBusy(true);
    setError(null);
    try {
      const deletion = await runAccountDeletionWithFcmPreflight(
        deletionGeneration,
        () => resolveCurrentAccessToken(() => {
          shouldResetBusy = false;
          setAuthState({
            status: 'sessionExpired',
            message: '로그인이 만료되었습니다. 다시 로그인해 주세요.',
          });
        }),
        (accessToken) => deleteMyAccount(accessToken, {password, confirmText}),
      );
      if (deletion.status === 'cancelled') return;
      setConfirmVisible(false);
      shouldResetBusy = false;
      void applyCompletedAccountDeletionTeardown(
        deletion.cleanupWarning,
        () => setAuthState({status: 'signedOut'}),
        () => clearTokens(deletionGeneration),
        invalidatePaymentContextCache,
        (warning) => {
          setAuthState((current) => attachAccountDeletionCleanupWarning(
            current, warning,
          ));
        },
        deletionGeneration,
      );
    } catch (deleteError) {
      const apiError = toApiError(deleteError, '회원 탈퇴를 완료하지 못했습니다.');

      if (apiError.kind === 'sessionExpired') {
        if (!shouldHandleRequestError(
          apiError, deletionGeneration, getAuthSessionGeneration(),
        )) return;
        setConfirmVisible(false);
        shouldResetBusy = false;
        const generation = apiError.authSessionGeneration ?? getAuthSessionGeneration();
        void beginAccountDeletionTeardown(
          () => setAuthState({status: 'sessionExpired', message: apiError.message}),
          () => clearTokens(generation),
          invalidatePaymentContextCache,
          beginFcmTransitionCleanup,
          generation,
        );
        return;
      }

      setError(getAccountDeletionErrorMessage(apiError));
      setConfirmVisible(false);
    } finally {
      deletionInFlightRef.current = false;
      if (shouldResetBusy) {
        setBusy(false);
      }
    }
  };

  return (
    <View style={styles.userFrame}>
      <View style={styles.figmaHeader}>
        <FaithLogHeaderTopRow
          campusLabel={state.selectedCampus.campusName}
          contextLabel={`${state.user.name}님`}>
          <FaithLogHeaderPillButton
            accessibilityLabel="내정보 화면으로 돌아가기"
            label="뒤로"
            onPress={onBack}
          />
        </FaithLogHeaderTopRow>
        <Text style={styles.figmaTitle}>회원 탈퇴</Text>
      </View>

      <View style={styles.accountDeletionCard}>
        <View style={styles.accountDeletionHeader}>
          <View style={styles.accountDeletionIcon}>
            <IconexIcon color={colors.danger} name="user" size={22} strokeWidth={1.7} />
          </View>
          <View style={styles.accountDeletionHeaderText}>
            <Text style={styles.accountDeletionTitle}>계정을 삭제하기 전에 확인해 주세요</Text>
            <Text style={styles.accountDeletionBody}>
              탈퇴가 완료되면 이 계정으로 다시 로그인할 수 없습니다.
            </Text>
          </View>
        </View>

        <View style={styles.accountDeletionList}>
          <AccountDeletionNotice text="캠퍼스 소속 정보는 비활성화됩니다." />
          <AccountDeletionNotice text="작성 기록은 서비스 운영상 보존될 수 있습니다." />
          <AccountDeletionNotice text="보존되는 기록의 개인정보는 탈퇴한 사용자로 익명화됩니다." />
        </View>
      </View>

      <View style={styles.accountDeletionForm}>
        <TextField
          accessibilityLabel="회원 탈퇴 현재 비밀번호 입력"
          label="현재 비밀번호"
          onChangeText={(value) => {
            setPassword(value);
            setError(null);
          }}
          onSubmitEditing={openConfirm}
          placeholder="현재 비밀번호"
          returnKeyType="next"
          secureTextEntry
          textContentType="password"
          value={password}
        />
        <TextField
          accessibilityLabel="회원 탈퇴 확인 문구 입력"
          autoCapitalize="none"
          error={
            confirmText.length > 0 && confirmText !== ACCOUNT_DELETE_CONFIRM_TEXT
              ? '확인 문구가 일치하지 않습니다.'
              : undefined
          }
          helper={`계속하려면 ${ACCOUNT_DELETE_CONFIRM_TEXT}를 정확히 입력해 주세요.`}
          label="확인 문구"
          onChangeText={(value) => {
            setConfirmText(value);
            setError(null);
          }}
          onSubmitEditing={openConfirm}
          placeholder={ACCOUNT_DELETE_CONFIRM_TEXT}
          returnKeyType="done"
          textContentType="none"
          value={confirmText}
        />
        {error ? <InlineError message={error} /> : null}
        <View style={styles.accountDeletionActions}>
          <Button
            accessibilityLabel="회원 탈퇴 취소 후 내정보로 돌아가기"
            disabled={busy}
            onPress={onBack}
            variant="secondary">
            취소
          </Button>
          <Button
            accessibilityLabel="회원 탈퇴 확인 단계 열기"
            disabled={!canDelete}
            onPress={openConfirm}
            variant="danger">
            회원 탈퇴
          </Button>
        </View>
      </View>

      <DangerConfirmSheet
        accessibilityLabel="회원 탈퇴 최종 확인"
        cancelAccessibilityLabel="회원 탈퇴 취소"
        confirmAccessibilityLabel="회원 탈퇴 실행"
        confirmLabel="탈퇴하기"
        dangerSummary="탈퇴 후에는 이 계정으로 로그인할 수 없으며, 기기의 로그인 정보도 삭제됩니다."
        failureMessage={error}
        loading={busy}
        loadingLabel="탈퇴 처리 중..."
        message="계정 삭제 요청을 완료하면 캠퍼스 소속이 비활성화되고 개인정보가 익명화됩니다."
        onCancel={() => {
          if (!busy) {
            setConfirmVisible(false);
          }
        }}
        onConfirm={submitDelete}
        title="정말 회원 탈퇴할까요?"
        visible={confirmVisible}
      />
    </View>
  );
}

function AccountDeletionNotice({text}: {text: string}) {
  return (
    <View style={styles.accountDeletionNotice}>
      <View style={styles.accountDeletionBullet} />
      <Text style={styles.accountDeletionNoticeText}>{text}</Text>
    </View>
  );
}

function getAccountDeletionErrorMessage(error: ApiError) {
  if (error.code === 'CAMPUS_MEMBER_ACTIVE_DUTY_CONFLICT') {
    return '내정보의 커피 또는 밥 담당 관리에서 담당 해제를 먼저 완료한 뒤 다시 시도해 주세요.';
  }
  if (error.code === 'USER_DELETE_PASSWORD_MISMATCH') {
    return '비밀번호가 일치하지 않습니다.';
  }

  if (error.code === 'USER_DELETE_CONFIRM_TEXT_INVALID') {
    return '확인 문구가 일치하지 않습니다.';
  }

  if (error.code === 'USER_ALREADY_DELETED') {
    return '이미 탈퇴한 계정입니다.';
  }

  return getApiErrorPresentation(error, {
    conflictMessage: '이미 처리된 계정 상태입니다. 다시 로그인해 확인해 주세요.',
    defaultMessage: '회원 탈퇴를 완료하지 못했습니다.',
    permissionMessage: '회원 탈퇴 권한을 확인하지 못했습니다. 다시 로그인해 주세요.',
  }).message;
}

function CoffeeDutyProfileRow({
  onOpen,
  setAuthState,
  state,
}: {
  onOpen: () => void;
  setAuthState: SetAuthState;
  state: Extract<AuthGateState, {status: 'authenticated'}>;
}) {
  const [coffeeAccess, setCoffeeAccess] = useState<{
    allowed: boolean;
    campusId: number;
    userId: number;
  } | null>(null);

  useEffect(() => {
    let mounted = true;
    const requestGeneration = getAuthSessionGeneration();
    setCoffeeAccess(null);

    const loadCoffeeDuty = async () => {
      try {
        const accessToken = await resolveCurrentAccessToken((generation) => {
          if (mounted && generation === requestGeneration) {
            setAuthState({
              status: 'sessionExpired',
              message: '로그인이 만료되었습니다. 다시 로그인해 주세요.',
            });
          }
        });
        if (!accessToken) return;

        const duty = await fetchMyDutyAssignment(accessToken, state.selectedCampus.campusId);
        if (!mounted || !isAuthSessionRequestAllowed(requestGeneration)) return;
        const canManage = isActiveDutyForRequest(duty, {
          campusId: state.selectedCampus.campusId,
          dutyType: 'COFFEE',
          userId: state.user.id,
        });

        setCoffeeAccess({
          allowed: canManage,
          campusId: state.selectedCampus.campusId,
          userId: state.user.id,
        });
      } catch (error) {
        if (error instanceof StaleAuthSessionReadError || !mounted) return;
        if (
          error instanceof FaithLogApiError &&
          shouldHandleRequestError(
            error.detail,
            requestGeneration,
            getAuthSessionGeneration(),
          )
        ) {
          if (error.detail.kind === 'sessionExpired') {
            setAuthState({status: 'sessionExpired', message: error.detail.message});
          }
          setCoffeeAccess({
            allowed: false,
            campusId: state.selectedCampus.campusId,
            userId: state.user.id,
          });
        }
      }
    };

    void loadCoffeeDuty();

    return () => {
      mounted = false;
    };
  }, [setAuthState, state.selectedCampus.campusId, state.user.id]);

  if (
    !coffeeAccess?.allowed ||
    coffeeAccess.campusId !== state.selectedCampus.campusId ||
    coffeeAccess.userId !== state.user.id
  ) {
    return null;
  }

  return (
    <ProfileActionRow
      actionLabel="관리"
      icon="coffee"
      onPress={onOpen}
      subtitle="커피 주문 투표 생성과 커피 정산 확인"
      title="커피 정산 관리"
    />
  );
}

function MealDutyProfileRow({
  onOpen,
  setAuthState,
  state,
}: {
  onOpen: () => void;
  setAuthState: SetAuthState;
  state: Extract<AuthGateState, {status: 'authenticated'}>;
}) {
  const [mealAccess, setMealAccess] = useState<{
    allowed: boolean;
    campusId: number;
    userId: number;
  } | null>(null);

  useEffect(() => {
    let mounted = true;
    const requestGeneration = getAuthSessionGeneration();
    setMealAccess(null);

    const loadMealDuty = async () => {
      try {
        const accessToken = await resolveCurrentAccessToken((generation) => {
          if (mounted && generation === requestGeneration) {
            setAuthState({
              status: 'sessionExpired',
              message: '로그인이 만료되었습니다. 다시 로그인해 주세요.',
            });
          }
        });
        if (!accessToken) return;

        const duty = await mealApi.getMyDuty(accessToken, state.selectedCampus.campusId, state.user.id);
        if (!mounted || !isAuthSessionRequestAllowed(requestGeneration)) return;
        const canManage =
          duty.dutyType === 'MEAL' && duty.isActive && duty.userId === state.user.id;

        setMealAccess({
          allowed: canManage,
          campusId: state.selectedCampus.campusId,
          userId: state.user.id,
        });
      } catch (error) {
        if (error instanceof StaleAuthSessionReadError || !mounted) return;
        if (
          error instanceof FaithLogApiError &&
          shouldHandleRequestError(
            error.detail,
            requestGeneration,
            getAuthSessionGeneration(),
          )
        ) {
          if (error.detail.kind === 'sessionExpired') {
            setAuthState({status: 'sessionExpired', message: error.detail.message});
          }
          setMealAccess({
            allowed: false,
            campusId: state.selectedCampus.campusId,
            userId: state.user.id,
          });
        }
      }
    };

    void loadMealDuty();
    return () => {
      mounted = false;
    };
  }, [setAuthState, state.selectedCampus.campusId, state.user.id]);

  if (
    !mealAccess?.allowed ||
    mealAccess.campusId !== state.selectedCampus.campusId ||
    mealAccess.userId !== state.user.id
  ) return null;

  return (
    <ProfileActionRow
      actionLabel="관리"
      icon="meal"
      onPress={onOpen}
      subtitle="밥 투표, 내 계좌와 정산 관리"
      title="밥 정산 관리"
    />
  );
}

function ProfileActionRow({
  actionLabel,
  actionTone = 'default',
  icon,
  onPress,
  subtitle,
  title,
}: {
  actionLabel: string;
  actionTone?: 'danger' | 'default';
  icon?: IconexIconName;
  onPress: () => void;
  subtitle: string;
  title: string;
}) {
  return (
    <Pressable
      accessibilityLabel={`${title} ${actionLabel}`}
      accessibilityRole="button"
      onPress={onPress}
      style={({pressed}) => [styles.profileActionRow, pressed ? styles.authButtonPressed : null]}>
      {icon ? (
        <View style={styles.profileActionIcon}>
          <IconexIcon color={colors.textPrimary} name={icon} size={22} strokeWidth={1.7} />
        </View>
      ) : null}
      <View style={styles.profileActionText}>
        <Text ellipsizeMode="tail" numberOfLines={1} style={styles.profileActionTitle}>
          {title}
        </Text>
        <Text ellipsizeMode="tail" numberOfLines={2} style={styles.profileActionSubtitle}>
          {subtitle}
        </Text>
      </View>
      <View style={styles.profileActionButton}>
        <Text
          style={[
            styles.profileActionButtonText,
            actionTone === 'danger' ? styles.profileActionButtonTextDanger : null,
          ]}>
          {actionLabel}
        </Text>
      </View>
    </Pressable>
  );
}

function CampusSwitchSheet({
  campuses,
  canCreateCampus,
  currentCampusId,
  error,
  loading,
  onCancel,
  onCampusCreatePress,
  onRefresh,
  onSelect,
  visible,
}: {
  campuses: CampusMembershipSummary[];
  canCreateCampus: boolean;
  currentCampusId: number;
  error: ApiError | null;
  loading: boolean;
  onCancel: () => void;
  onCampusCreatePress: () => void;
  onRefresh: () => void;
  onSelect: (campus: CampusMembershipSummary) => void;
  visible: boolean;
}) {
  return (
    <AppModal animationType="slide" onRequestClose={onCancel} transparent visible={visible}>
      <View style={styles.modalBackdrop}>
        <View style={styles.modalSheet}>
          <View style={styles.sheetHandle} />
          <Title>캠퍼스 변경</Title>
          <Body>소속된 캠퍼스 중 이동할 캠퍼스를 선택할 수 있어요.</Body>
          {error ? <InlineError message={getCampusSwitchErrorMessage(error)} /> : null}
          <View style={styles.campusSwitchList}>
            {campuses.length > 0 ? (
              campuses.map((campus) => {
                const selected = campus.campusId === currentCampusId;

                return (
                  <ListRow
                    accessibilityLabel={`${campus.campusName} 캠퍼스로 변경`}
                    key={campus.membershipId}
                    label={campus.campusName}
                    onPress={() => onSelect(campus)}
                    supportingText={getCampusRoleDisplayLabel(campus.campusRole)}
                    value={selected ? '현재' : '선택'}
                  />
                );
              })
            ) : (
              <Body>관리 중인 캠퍼스가 없습니다.</Body>
            )}
          </View>
          <Body>선택 후 해당 캠퍼스의 홈 화면으로 이동합니다.</Body>
          {canCreateCampus ? (
            <Button
              accessibilityLabel="캠퍼스 생성 화면으로 이동"
              disabled={loading}
              onPress={onCampusCreatePress}>
              캠퍼스 생성
            </Button>
          ) : null}
          <View style={styles.sheetActionRow}>
            <Button
              accessibilityLabel="캠퍼스 목록 다시 불러오기"
              disabled={loading}
              onPress={onRefresh}
              variant="secondary">
              {loading ? '불러오는 중...' : '목록 갱신'}
            </Button>
            <Button
              accessibilityLabel="캠퍼스 전환 닫기"
              disabled={loading}
              onPress={onCancel}
              variant="ghost">
              닫기
            </Button>
          </View>
        </View>
      </View>
    </AppModal>
  );
}

function LogoutConfirmSheet({
  loading,
  onCancel,
  onConfirm,
  visible,
}: {
  loading: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  visible: boolean;
}) {
  return (
    <DangerConfirmSheet
      accessibilityLabel="로그아웃 위험 확인"
      cancelAccessibilityLabel="로그아웃 취소"
      confirmAccessibilityLabel="로그아웃 확정"
      confirmLabel="로그아웃"
      dangerSummary="서버 로그아웃 확인과 기기 로그인 정보 정리를 함께 진행합니다."
      loading={loading}
      loadingLabel="로그아웃 중..."
      message="로그아웃을 시도한 뒤 이 기기의 로그인 정보를 안전하게 정리합니다."
      onCancel={onCancel}
      onConfirm={onConfirm}
      title="로그아웃할까요?"
      visible={visible}
    />
  );
}

function getCampusSwitchErrorMessage(error: ApiError) {
  return getApiErrorPresentation(error, {
    conflictMessage: '캠퍼스 상태가 최신 목록과 충돌했습니다. 목록을 다시 불러와 주세요.',
    permissionMessage: '선택한 캠퍼스 상세를 조회할 권한이 없습니다.',
  }).message;
}

function getRouteTitle(route: ShellRoute) {
  switch (route) {
    case 'userHome':
      return '일반 사용자 홈';
    case 'devotion':
      return '경건생활';
    case 'payments':
      return '사용자 납부';
    case 'polls':
      return '투표';
    case 'prayers':
      return '기도제목';
    case 'announcements':
      return '공지';
    case 'weeklyMaterials':
      return '주간 자료';
    case 'profile':
      return '내정보와 로그아웃';
    case 'campusAdmin':
      return '캠퍼스 관리자 탭';
    case 'serviceAdmin':
      return 'Service ADMIN 진입';
    default:
      return assertNever(route);
  }
}

function getRouteIcon(route: ShellRoute) {
  switch (route) {
    case 'userHome':
      return '⌂';
    case 'devotion':
      return '✓';
    case 'payments':
      return '₩';
    case 'polls':
      return '▤';
    case 'prayers':
      return 'R';
    case 'announcements':
      return 'N';
    case 'weeklyMaterials':
      return 'W';
    case 'profile':
      return '○';
    case 'campusAdmin':
      return 'A';
    case 'serviceAdmin':
      return 'S';
    default:
      return assertNever(route);
  }
}

function getRouteDescription(route: ShellRoute, campusCount: number) {
  switch (route) {
    case 'userHome':
      return `경건, 투표, 납부, 기도제목으로 이어지는 사용자 탭 shell입니다. ACTIVE 캠퍼스 ${campusCount}개를 확인했습니다.`;
    case 'devotion':
      return '경건생활 주간 체크, 제출, 월간 통계를 다루는 일반 사용자 화면입니다.';
    case 'payments':
      return '사용자 청구 목록, 납부 요약, 계좌 없음 상태, 납부했어요 처리를 다루는 일반 사용자 화면입니다.';
    case 'polls':
      return '사용자 투표 목록, 상세, 응답, 댓글, 결과 조회를 다루는 일반 사용자 화면입니다.';
    case 'prayers':
      return '사용자 조별 기도제목 조회, 사람별 입력, version 충돌 복구를 다루는 일반 사용자 화면입니다.';
    case 'announcements':
      return '캠퍼스의 게시 공지를 확인하는 화면입니다.';
    case 'weeklyMaterials':
      return '주차별 목자지침과 주일·토목모 나눔지를 확인하는 화면입니다.';
    case 'profile':
      return '내 정보 새로고침, 공동체 메뉴, 로그아웃 확인 흐름입니다.';
    case 'campusAdmin':
      return '캠퍼스 역할이 관리자 권한일 때만 노출되는 관리자 shell입니다.';
    case 'serviceAdmin':
      return '전역 ADMIN 사용자에게만 노출되는 Service ADMIN shell입니다.';
    default:
      return assertNever(route);
  }
}

function assertNever(value: never): never {
  throw new Error(`Unhandled state: ${String(value)}`);
}

const authColors = {
  background: colors.background,
  border: colors.border,
  buttonSecondary: colors.borderSoft,
  input: colors.surface,
  text: colors.textPrimary,
  textMuted: colors.textSecondary,
};

const styles = StyleSheet.create({
  safeArea: {
    alignSelf: 'stretch',
    flex: 1,
    backgroundColor: colors.background,
    width: '100%',
  },
  authSafeArea: {
    backgroundColor: authColors.background,
  },
  keyboardRoot: {
    flex: 1,
    width: '100%',
  },
  content: {
    backgroundColor: colors.background,
    flexGrow: 1,
    gap: 18,
    paddingBottom: 28,
  },
  authScrollContent: {
    alignItems: 'center',
    backgroundColor: authColors.background,
    flexGrow: 1,
    paddingBottom: Platform.OS === 'android' ? 220 : 40,
    paddingHorizontal: 24,
  },
  authFrame: {
    alignSelf: 'center',
    gap: 12,
    maxWidth: 390,
    minHeight: Platform.OS === 'android' ? 0 : 640,
    width: '100%',
  },
  loginAuthFrame: {
    paddingTop: Platform.OS === 'android' ? 16 : 30,
  },
  signupAuthFrame: {
    paddingTop: Platform.OS === 'android' ? 16 : 30,
  },
  loginHero: {
    alignItems: 'flex-start',
    gap: 8,
    marginBottom: Platform.OS === 'android' ? 12 : 28,
  },
  loginBrandTitle: {
    color: authColors.text,
    fontSize: 24,
    fontWeight: '700',
    lineHeight: 54,
  },
  loginSubtitle: {
    alignSelf: 'center',
    color: authColors.textMuted,
    fontSize: 15,
    lineHeight: 20,
    marginBottom: Platform.OS === 'android' ? 20 : 44,
    maxWidth: 300,
    textAlign: 'center',
  },
  signupHeader: {
    alignItems: 'flex-start',
    gap: 10,
    marginBottom: Platform.OS === 'android' ? 18 : 34,
  },
  signupTitle: {
    color: authColors.text,
    fontSize: 24,
    fontWeight: '700',
    lineHeight: 34,
  },
  authBrandChip: {
    alignItems: 'center',
    backgroundColor: authColors.buttonSecondary,
    borderRadius: 15,
    height: 30,
    justifyContent: 'center',
    overflow: 'hidden',
    width: 86,
  },
  authBrandChipText: {
    color: colors.primary,
    fontSize: 15,
    fontWeight: '600',
    lineHeight: 20,
  },
  authField: {
    alignSelf: 'center',
    gap: 8,
    maxWidth: 318,
    width: '100%',
  },
  authFieldLabel: {
    color: authColors.textMuted,
    fontSize: 15,
    fontWeight: '600',
    lineHeight: 20,
  },
  authInput: {
    backgroundColor: authColors.input,
    borderColor: authColors.border,
    borderRadius: 16,
    borderWidth: 1,
    color: authColors.text,
    fontSize: 15,
    minHeight: 50,
    paddingHorizontal: 16,
    paddingVertical: 13,
  },
  authInputError: {
    borderColor: colors.danger,
  },
  authFieldError: {
    color: colors.danger,
    fontSize: 15,
    fontWeight: '700',
    lineHeight: 20,
  },
  authActionRow: {
    alignSelf: 'center',
    flexDirection: 'row',
    gap: 12,
    marginTop: 28,
    maxWidth: 318,
    minWidth: 0,
    width: '100%',
  },
  authActionSpacer: {
    flexGrow: 1,
    minHeight: 34,
  },
  signupAuthActionRow: {
    marginTop: 28,
  },
  authButton: {
    alignItems: 'center',
    borderRadius: 12,
    flexBasis: 0,
    flexGrow: 1,
    height: 44,
    justifyContent: 'center',
    minWidth: 0,
    paddingHorizontal: 12,
  },
  authButtonPrimary: {
    backgroundColor: colors.primary,
  },
  authButtonSecondary: {
    backgroundColor: authColors.buttonSecondary,
    borderColor: authColors.border,
    borderWidth: 1,
  },
  authButtonDisabled: {
    opacity: 0.54,
  },
  authButtonPressed: {
    opacity: 0.78,
  },
  authButtonText: {
    flexShrink: 1,
    fontSize: 15,
    fontWeight: '600',
    lineHeight: 20,
    maxWidth: '100%',
    textAlign: 'center',
  },
  authButtonTextPrimary: {
    color: colors.surface,
  },
  authButtonTextSecondary: {
    color: authColors.textMuted,
  },
  authFootnote: {
    alignSelf: 'center',
    color: authColors.textMuted,
    fontSize: 15,
    lineHeight: 20,
    marginTop: 22,
    maxWidth: 318,
    width: '100%',
  },
  launchFrame: {
    alignSelf: 'center',
    alignItems: 'center',
    gap: 10,
    justifyContent: 'center',
    maxWidth: 390,
    minHeight: 650,
    width: '100%',
  },
  launchLogo: {
    borderRadius: 24,
    height: 112,
    marginBottom: 8,
    width: 112,
  },
  launchTitle: {
    color: colors.textPrimary,
    fontSize: 24,
    fontWeight: '700',
    lineHeight: 32,
    textAlign: 'center',
  },
  launchSubtitle: {
    color: colors.textSecondary,
    fontSize: 15,
    lineHeight: 20,
    marginBottom: 34,
    textAlign: 'center',
  },
  launchLoadingCard: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: 18,
    flexDirection: 'row',
    gap: 12,
    maxWidth: 342,
    minHeight: 96,
    paddingHorizontal: 32,
    width: '100%',
  },
  loadingDot: {
    backgroundColor: colors.primary,
    borderRadius: 7,
    height: 14,
    width: 14,
  },
  launchLoadingText: {
    flex: 1,
    gap: 6,
    minWidth: 0,
  },
  launchLoadingTitle: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: '600',
    lineHeight: 22,
  },
  launchLoadingHelper: {
    color: colors.textSecondary,
    flexShrink: 1,
    fontSize: 15,
    lineHeight: 20,
  },
  onboardingFrame: {
    alignSelf: 'center',
    gap: Platform.OS === 'android' ? 10 : 14,
    maxWidth: 390,
    minHeight: Platform.OS === 'android' ? 0 : 640,
    paddingTop: Platform.OS === 'android' ? 12 : 30,
    width: '100%',
  },
  onboardingHeader: {
    alignItems: 'flex-start',
    gap: Platform.OS === 'android' ? 6 : 10,
    marginBottom: Platform.OS === 'android' ? 2 : 8,
  },
  onboardingTitle: {
    color: colors.textPrimary,
    fontSize: 24,
    fontWeight: '700',
    lineHeight: 34,
  },
  centerStateCard: {
    alignItems: 'center',
    alignSelf: 'center',
    backgroundColor: colors.surface,
    borderRadius: 22,
    gap: 14,
    marginTop: 54,
    maxWidth: 342,
    minHeight: 300,
    paddingHorizontal: 24,
    paddingVertical: 36,
    width: '100%',
  },
  centerStateIcon: {
    alignItems: 'center',
    backgroundColor: colors.borderSoft,
    borderRadius: 32,
    height: 64,
    justifyContent: 'center',
    marginBottom: 8,
    width: 64,
  },
  centerStateIconText: {
    color: colors.primary,
    fontSize: 24,
    fontWeight: '700',
    lineHeight: 30,
  },
  centerStateTitle: {
    color: colors.textPrimary,
    flexShrink: 1,
    fontSize: 18,
    fontWeight: '700',
    lineHeight: 24,
    textAlign: 'center',
  },
  centerStateMessage: {
    color: colors.textSecondary,
    flexShrink: 1,
    fontSize: 15,
    lineHeight: 20,
    marginBottom: 2,
    textAlign: 'center',
  },
  centerStateActions: {
    alignSelf: 'center',
    flexDirection: 'row',
    gap: 10,
    marginTop: 6,
    maxWidth: 300,
    width: '100%',
  },
  onboardingSubmitActions: {
    marginTop: 0,
  },
  sessionExpiredActions: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    gap: 10,
    marginTop: 12,
    width: '100%',
  },
  centerStateHelper: {
    color: colors.textMuted,
    flexShrink: 1,
    fontSize: 15,
    lineHeight: 20,
    textAlign: 'center',
  },
  inviteIntroCard: {
    alignSelf: 'center',
    backgroundColor: colors.surface,
    borderRadius: 18,
    gap: 6,
    maxWidth: 342,
    minHeight: Platform.OS === 'android' ? 104 : 150,
    paddingHorizontal: Platform.OS === 'android' ? 18 : 24,
    paddingVertical: Platform.OS === 'android' ? 16 : 30,
    width: '100%',
  },
  inviteIntroTitle: {
    color: colors.textPrimary,
    fontSize: 20,
    fontWeight: '700',
    lineHeight: 28,
  },
  inviteIntroBody: {
    color: colors.textSecondary,
    fontSize: 15,
    lineHeight: 20,
  },
  roleGateCard: {
    alignSelf: 'center',
    backgroundColor: colors.surface,
    borderRadius: 18,
    gap: 10,
    maxWidth: 342,
    minHeight: 82,
    paddingHorizontal: 18,
    paddingVertical: 16,
    width: '100%',
  },
  roleGateTitle: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: '600',
    lineHeight: 22,
  },
  roleGateChip: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: colors.borderSoft,
    borderRadius: 14,
    minHeight: 28,
    paddingHorizontal: 10,
    justifyContent: 'center',
  },
  roleGateChipText: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 16,
  },
  roleGateMessage: {
    color: colors.textSecondary,
    fontSize: 15,
    lineHeight: 20,
  },
  campusFormCard: {
    alignSelf: 'center',
    backgroundColor: colors.surface,
    borderRadius: 20,
    gap: 12,
    maxWidth: 342,
    paddingHorizontal: 18,
    paddingVertical: 18,
    width: '100%',
  },
  campusFormTitle: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: '600',
    lineHeight: 22,
  },
  campusFormBody: {
    color: colors.textSecondary,
    fontSize: 15,
    lineHeight: 20,
  },
  actionRow: {
    gap: 10,
    marginTop: 6,
  },
  onboardingActionSpacer: {
    flexGrow: 1,
    minHeight: 26,
  },
  shell: {
    backgroundColor: colors.background,
    flex: 1,
    gap: 0,
    minHeight: 0,
  },
  shellScroll: {
    flex: 1,
    minHeight: 0,
  },
  shellContent: {
    flexGrow: 1,
    gap: 12,
    paddingBottom: 0,
  },
  shellContentKeyboardOpen: {
    paddingBottom: spacing.bottomSafe + 96,
  },
  pollRouteHost: {
    flex: 1,
    minHeight: 0,
  },
  bottomNavFrame: {
    flexShrink: 0,
  },
  userFrame: {
    backgroundColor: colors.background,
    gap: 14,
    minHeight: 620,
    paddingTop: 0,
  },
  userActionSpacer: {
    flexGrow: 1,
    minHeight: 20,
  },
  campusSummaryCard: {
    backgroundColor: colors.surface,
    borderRadius: 20,
    gap: 8,
    minHeight: 82,
    paddingHorizontal: 16,
    paddingVertical: 16,
  },
  campusSummaryTitle: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: '600',
    lineHeight: 22,
  },
  campusSummaryBody: {
    color: colors.textSecondary,
    fontSize: 15,
    lineHeight: 20,
  },
  campusList: {
    gap: 14,
  },
  campusDetailCard: {
    backgroundColor: colors.surface,
    borderRadius: 20,
    gap: 8,
    minHeight: 112,
    paddingHorizontal: 16,
    paddingVertical: 16,
  },
  campusDetailTitle: {
    color: colors.textPrimary,
    fontSize: 22,
    fontWeight: '700',
    lineHeight: 30,
  },
  campusDetailMeta: {
    color: colors.textSecondary,
    fontSize: 15,
    lineHeight: 20,
  },
  campusDetailHelper: {
    color: colors.textMuted,
    fontSize: 15,
    lineHeight: 20,
  },
  figmaHeader: {
    alignItems: 'flex-start',
    gap: 6,
  },
  figmaContextRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'space-between',
    minHeight: 36,
    width: '100%',
  },
  figmaContextLeft: {
    alignItems: 'center',
    flexDirection: 'row',
    flex: 1,
    gap: 8,
    minWidth: 0,
  },
  figmaContextName: {
    color: colors.textSecondary,
    flexShrink: 1,
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
    maxWidth: 138,
    minWidth: 0,
  },
  homeHeaderTopRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 10,
    justifyContent: 'space-between',
    width: '100%',
  },
  homeHeaderActions: {
    alignItems: 'center',
    flexDirection: 'row',
    flexShrink: 0,
    gap: 6,
  },
  figmaTitle: {
    color: authColors.text,
    flexShrink: 1,
    fontSize: 24,
    fontWeight: '700',
    lineHeight: 32,
    minWidth: 0,
    width: '100%',
  },
  homeNotificationButton: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: 18,
    flexShrink: 0,
    height: 36,
    justifyContent: 'center',
    position: 'relative',
    shadowColor: colors.textPrimary,
    shadowOffset: {width: 0, height: 8},
    shadowOpacity: 0.04,
    shadowRadius: 12,
    width: 36,
  },
  homeNotificationDot: {
    backgroundColor: colors.danger,
    borderColor: colors.surface,
    borderRadius: 4,
    borderWidth: 1.5,
    height: 8,
    position: 'absolute',
    right: 8,
    top: 8,
    width: 8,
  },
  modeSwitchPillButton: {
    alignItems: 'center',
    backgroundColor: colors.borderSoft,
    borderRadius: 17,
    flexDirection: 'row',
    flexShrink: 0,
    gap: 4,
    height: 34,
    justifyContent: 'center',
    paddingHorizontal: 13,
  },
  modeSwitchPillChevron: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: '800',
    lineHeight: 16,
    marginTop: 1,
  },
  modeSwitchPillText: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: '800',
    lineHeight: 18,
  },
  modeSheetBackdrop: {
    backgroundColor: colors.textPrimary,
    bottom: 0,
    left: 0,
    opacity: 0.34,
    position: 'absolute',
    right: 0,
    top: 0,
  },
  modeSheet: {
    backgroundColor: colors.surface,
    borderRadius: 20,
    gap: 12,
    paddingHorizontal: 18,
    paddingVertical: 18,
    width: '100%',
  },
  modeSheetContainer: {
    bottom: 0,
    left: 0,
    padding: 16,
    paddingBottom: spacing.bottomSafe,
    position: 'absolute',
    right: 0,
  },
  modeSheetOption: {
    alignItems: 'center',
    backgroundColor: colors.background,
    borderColor: colors.borderSoft,
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 12,
    minHeight: 70,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  modeSheetOptionBody: {
    color: colors.textSecondary,
    flexShrink: 1,
    fontSize: 13,
    lineHeight: 18,
  },
  modeSheetOptionIcon: {
    alignItems: 'center',
    backgroundColor: colors.borderSoft,
    borderRadius: 18,
    height: 36,
    justifyContent: 'center',
    width: 36,
  },
  modeSheetOptionList: {
    gap: 8,
  },
  modeSheetOptionText: {
    flex: 1,
    gap: 2,
    minWidth: 0,
  },
  modeSheetOptionTitle: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: '700',
    lineHeight: 22,
  },
  modeSheetRoot: {
    flex: 1,
  },
  figmaCampusChip: {
    alignItems: 'center',
    backgroundColor: colors.borderSoft,
    borderRadius: 12,
    flexShrink: 1,
    height: 28,
    justifyContent: 'center',
    maxWidth: 158,
    minWidth: 0,
    paddingHorizontal: 10,
  },
  figmaCampusText: {
    color: colors.faith,
    flexShrink: 1,
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 16,
    maxWidth: 138,
  },
  figmaSectionTitle: {
    color: authColors.text,
    fontSize: 19,
    fontWeight: '700',
    lineHeight: 28,
    textAlign: 'left',
  },
  homeAnnouncementRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  homeAnnouncementButtonTouch: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
  },
  homeAnnouncementButtonVisual: {
    alignItems: 'center',
    backgroundColor: colors.primarySoft,
    borderRadius: radius.pill,
    height: 30,
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  homeAnnouncementButtonText: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 16,
  },
  homeCalendarBody: {
    color: colors.textMuted,
    flexShrink: 1,
    fontSize: 13,
    lineHeight: 18,
  },
  homeCalendarButton: {
    alignItems: 'center',
    backgroundColor: colors.borderSoft,
    borderRadius: 12,
    height: 34,
    justifyContent: 'center',
    width: 58,
  },
  homeCalendarButtonText: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 16,
  },
  homeCalendarCard: {
    alignItems: 'center',
    backgroundColor: authColors.input,
    borderRadius: 20,
    flexDirection: 'row',
    gap: 14,
    height: 92,
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 18,
  },
  homeCalendarIcon: {
    alignItems: 'center',
    backgroundColor: colors.borderSoft,
    borderRadius: 15,
    height: 42,
    justifyContent: 'center',
    width: 42,
  },
  homeCalendarText: {
    flex: 1,
    gap: 7,
    minWidth: 0,
  },
  homeCalendarTitle: {
    color: authColors.text,
    flexShrink: 1,
    fontSize: 16,
    fontWeight: '600',
    lineHeight: 22,
  },
  homePrayerBody: {
    color: colors.textMuted,
    flexShrink: 1,
    fontSize: 13,
    lineHeight: 18,
  },
  homePrayerButton: {
    alignItems: 'center',
    backgroundColor: colors.borderSoft,
    borderRadius: 12,
    height: 34,
    justifyContent: 'center',
    width: 58,
  },
  homePrayerButtonText: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 16,
  },
  homePrayerCard: {
    alignItems: 'center',
    backgroundColor: authColors.input,
    borderRadius: 20,
    flexDirection: 'row',
    gap: 14,
    height: 92,
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 18,
  },
  homePrayerCardSuggested: {
    borderColor: colors.borderSoft,
  },
  homePrayerIcon: {
    alignItems: 'center',
    backgroundColor: colors.borderSoft,
    borderRadius: 15,
    height: 42,
    justifyContent: 'center',
    width: 42,
  },
  homePrayerText: {
    flex: 1,
    gap: 7,
    minWidth: 0,
  },
  homePrayerTitle: {
    color: authColors.text,
    flexShrink: 1,
    fontSize: 16,
    fontWeight: '600',
    lineHeight: 22,
  },
  homeRoutineBody: {
    color: colors.textMuted,
    flexShrink: 1,
    fontSize: 13,
    lineHeight: 18,
  },
  homeRoutineCard: {
    alignItems: 'center',
    backgroundColor: authColors.input,
    borderRadius: 20,
    flexDirection: 'row',
    gap: 14,
    justifyContent: 'space-between',
    minHeight: 96,
    paddingHorizontal: 24,
    paddingVertical: 18,
  },
  homeRoutineText: {
    flex: 1,
    gap: 10,
    minWidth: 0,
  },
  homeRoutineTitle: {
    color: colors.textPrimary,
    flexShrink: 1,
    fontSize: 16,
    fontWeight: '600',
    lineHeight: 22,
  },
  homeMetricRow: {
    flexDirection: 'row',
    gap: 18,
  },
  homeMetricTile: {
    backgroundColor: authColors.input,
    borderRadius: 20,
    flex: 1,
    gap: 12,
    height: 86,
    justifyContent: 'center',
    minWidth: 0,
    paddingHorizontal: 14,
  },
  homeMetricLabel: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '400',
    lineHeight: 18,
  },
  homeMetricValue: {
    color: authColors.text,
    flexShrink: 1,
    fontSize: 22,
    fontWeight: '700',
    lineHeight: 32,
  },
  homeMetricValueDanger: {
    color: colors.danger,
  },
  homeMetricValueWarning: {
    color: colors.warning,
  },
  homeChargeCard: {
    alignItems: 'center',
    backgroundColor: authColors.input,
    borderRadius: 20,
    flexDirection: 'row',
    gap: 14,
    height: 92,
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 18,
  },
  homeChargeIcon: {
    alignItems: 'center',
    backgroundColor: colors.borderSoft,
    borderRadius: 15,
    height: 42,
    justifyContent: 'center',
    width: 42,
  },
  homeChargeText: {
    flex: 1,
    gap: 7,
    minWidth: 0,
  },
  homeChargeTitle: {
    color: authColors.text,
    fontSize: 16,
    fontWeight: '600',
    lineHeight: 22,
  },
  homeChargeBody: {
    color: colors.textMuted,
    fontSize: 13,
    lineHeight: 18,
  },
  homeChargeButton: {
    alignItems: 'center',
    backgroundColor: colors.borderSoft,
    borderRadius: 12,
    height: 34,
    justifyContent: 'center',
    width: 58,
  },
  homeChargeButtonText: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 16,
  },
  profileBackButton: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: 20,
    height: 40,
    justifyContent: 'center',
    width: 40,
  },
  profileBackButtonText: {
    color: colors.textPrimary,
    fontSize: 28,
    fontWeight: '600',
    lineHeight: 32,
    textAlign: 'center',
  },
  accountDeletionActions: {
    flexDirection: 'row',
    gap: 10,
  },
  accountDeletionBody: {
    color: colors.textSecondary,
    fontSize: 15,
    fontWeight: '400',
    lineHeight: 22,
  },
  accountDeletionBullet: {
    backgroundColor: colors.danger,
    borderRadius: 999,
    flexShrink: 0,
    height: 6,
    marginTop: 8,
    width: 6,
  },
  accountDeletionCard: {
    backgroundColor: authColors.input,
    borderRadius: 24,
    gap: 18,
    paddingHorizontal: 20,
    paddingVertical: 22,
  },
  accountDeletionForm: {
    backgroundColor: authColors.input,
    borderRadius: 24,
    gap: 16,
    paddingHorizontal: 20,
    paddingVertical: 22,
  },
  accountDeletionHeader: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: 14,
  },
  accountDeletionHeaderText: {
    flex: 1,
    gap: 6,
    minWidth: 0,
  },
  accountDeletionIcon: {
    alignItems: 'center',
    backgroundColor: colors.dangerSoft,
    borderRadius: 14,
    flexShrink: 0,
    height: 44,
    justifyContent: 'center',
    width: 44,
  },
  accountDeletionList: {
    gap: 10,
  },
  accountDeletionNotice: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: 10,
  },
  accountDeletionNoticeText: {
    color: colors.textSecondary,
    flex: 1,
    fontSize: 14,
    fontWeight: '500',
    lineHeight: 22,
  },
  accountDeletionTitle: {
    color: authColors.text,
    fontSize: 17,
    fontWeight: '700',
    lineHeight: 24,
  },
  profileActionButton: {
    alignItems: 'center',
    backgroundColor: colors.borderSoft,
    borderRadius: 12,
    flexShrink: 0,
    minHeight: 32,
    paddingHorizontal: 8,
    paddingVertical: 6,
    justifyContent: 'center',
    minWidth: 54,
  },
  profileActionButtonText: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 16,
  },
  profileActionButtonTextDanger: {
    color: colors.danger,
  },
  profileActionIcon: {
    alignItems: 'center',
    backgroundColor: authColors.buttonSecondary,
    borderRadius: 12,
    flexShrink: 0,
    height: 40,
    justifyContent: 'center',
    width: 40,
  },
  profileActionIconText: {
    color: authColors.text,
    fontSize: 16,
    fontWeight: '600',
  },
  profileActionRow: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: 0,
    flexDirection: 'row',
    gap: 12,
    minHeight: 72,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  profileActionSubtitle: {
    color: colors.textSecondary,
    flexShrink: 1,
    fontSize: 13,
    fontWeight: '400',
    lineHeight: 18,
  },
  profileActionText: {
    flex: 1,
    gap: 2,
    minWidth: 0,
  },
  profileActionTitle: {
    color: authColors.text,
    flexShrink: 1,
    fontSize: 16,
    fontWeight: '600',
    lineHeight: 22,
  },
  profileAvatar: {
    alignItems: 'center',
    backgroundColor: authColors.buttonSecondary,
    borderRadius: 16,
    flexShrink: 0,
    height: 52,
    justifyContent: 'center',
    width: 52,
  },
  profileAvatarText: {
    color: authColors.text,
    fontSize: 16,
    fontWeight: '600',
  },
  profileCard: {
    alignItems: 'center',
    backgroundColor: authColors.input,
    borderRadius: 24,
    flexDirection: 'row',
    gap: 16,
    justifyContent: 'space-between',
    minHeight: 108,
    paddingHorizontal: 18,
    paddingVertical: 18,
  },
  profileCampusText: {
    color: colors.textMuted,
    flexShrink: 1,
    fontSize: 13,
    fontWeight: '400',
    lineHeight: 20,
  },
  profileInfo: {
    flex: 1,
    gap: 8,
    minWidth: 0,
  },
  profileRowList: {
    backgroundColor: colors.borderSoft,
    borderRadius: 20,
    gap: 1,
    overflow: 'hidden',
  },
  homeHeaderRow: {
    alignItems: 'flex-start',
    gap: spacing.gap,
  },
  homeHeaderText: {
    gap: spacing.gap,
  },
  metaGrid: {
    gap: 8,
  },
  campusSwitchList: {
    gap: 10,
    marginTop: 2,
  },
  sheetActionRow: {
    gap: 8,
    marginTop: 2,
  },
  inlineError: {
    backgroundColor: colors.dangerSoft,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  inlineErrorText: {
    color: colors.danger,
    flexShrink: 1,
    flexWrap: 'wrap',
    fontSize: 15,
    fontWeight: '700',
    lineHeight: 20,
  },
  notificationActionRow: {
    gap: 10,
  },
  notificationDetailBody: {
    color: authColors.textMuted,
    fontSize: 15,
    lineHeight: 20,
  },
  notificationDetailCard: {
    backgroundColor: authColors.input,
    borderRadius: 22,
    gap: 16,
    paddingHorizontal: 20,
    paddingVertical: 22,
  },
  notificationDetailHeader: {
    gap: 8,
  },
  notificationDetailTitle: {
    color: authColors.text,
    fontSize: 16,
    fontWeight: '600',
    lineHeight: 28,
  },
  notificationRowList: {
    gap: 8,
  },
  modalBackdrop: {
    backgroundColor: colors.textMuted,
    flex: 1,
    justifyContent: 'flex-end',
    padding: spacing.screenX,
  },
  modalSheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    gap: spacing.gap,
    marginHorizontal: -spacing.screenX,
    marginBottom: -spacing.screenX,
    padding: spacing.card,
    paddingBottom: spacing.card + 4,
  },
  sheetHandle: {
    alignSelf: 'center',
    backgroundColor: colors.border,
    borderRadius: 999,
    height: 4,
    width: 42,
  },
});

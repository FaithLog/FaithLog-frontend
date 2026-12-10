import * as Application from 'expo-application';
import {Platform} from 'react-native';
import {loadServerUpdateRequirement} from './serverUpdateConfig';

import {
  readRemoteUpdateConfig,
  resolveUpdateRequirement,
  type RemoteUpdateValueReader,
  type UpdateRequirement,
} from './updateConfig';

const REMOTE_CONFIG_FETCH_TIMEOUT_MS = 10_000;
const REMOTE_CONFIG_MINIMUM_FETCH_INTERVAL_MS = 60 * 1_000;

type NativeUpdateCheckOptions = {
  bypassCache?: boolean;
};

export async function loadNativeUpdateRequirement(
  {bypassCache = false}: NativeUpdateCheckOptions = {},
): Promise<UpdateRequirement> {
  if (
    process.env.EXPO_PUBLIC_APP_ENV !== 'production' ||
    (Platform.OS !== 'android' && Platform.OS !== 'ios')
  ) {
    return {required: false};
  }

  const platform = Platform.OS;
  const build = Application.nativeBuildVersion;
  // Both policies are independent. A reachable source can require an update
  // even when the other source is unavailable or still allows this build.
  const [server, firebase] = await Promise.all([
    loadServerUpdateRequirement(platform, build).catch(() => {
      reportUpdateFailure('server');
      return {required: false} as const;
    }),
    loadFirebaseUpdateRequirement(platform, build, bypassCache),
  ]);
  return server.required ? server : firebase;
}

async function loadFirebaseUpdateRequirement(
  platform: 'android' | 'ios', currentBuild: string | null, bypassCache: boolean,
): Promise<UpdateRequirement> {
  try {
    // RN Firebase resolves both TurboModules and legacy modules itself.
    // Probing NativeModules.RNFBAppModule/RNFBConfigModule skips valid new-architecture builds.
    const {ensureInitialized, fetchAndActivate, getRemoteConfig, getValue} = await import(
      '@react-native-firebase/remote-config'
    );
    const instance = getRemoteConfig();
    try {
      instance.settings = {
        fetchTimeoutMillis: REMOTE_CONFIG_FETCH_TIMEOUT_MS,
        minimumFetchIntervalMillis: bypassCache ? 0 : REMOTE_CONFIG_MINIMUM_FETCH_INTERVAL_MS,
      };
    } catch {
      reportUpdateFailure('settings');
    }

    try {
      await ensureInitialized(instance);
    } catch {
      // Still try fetching even when the previously activated cache cannot be loaded.
      reportUpdateFailure('initialization');
    }

    const reader: RemoteUpdateValueReader = {
      async setDefaults(values) {
        instance.defaultConfig = values;
      },
      async fetchAndActivate() {
        try {
          return await fetchAndActivate(instance);
        } catch (error) {
          reportUpdateFailure('fetch');
          throw error;
        }
      },
      getString: (key) => getValue(instance, key).asString(),
    };
    const snapshot = await readRemoteUpdateConfig(reader);

    return resolveUpdateRequirement({
      platform,
      currentBuild,
      snapshot,
    });
  } catch {
    // A missing SDK or unavailable Firebase must not lock out all users.
    reportUpdateFailure('sdk');
    return {required: false};
  }
}

function reportUpdateFailure(stage: 'settings' | 'initialization' | 'fetch' | 'sdk' | 'server') {
  // Only a fixed stage is recorded; do not send native error messages or config values.
  void (async () => {
    try {
      const {getCrashlytics, recordError} = await import('@react-native-firebase/crashlytics');
      recordError(getCrashlytics(), new Error('FaithLog update check: ' + stage));
    } catch {
      // Diagnostics must never block the gate.
    }
  })();
}

import {beforeEach, describe, expect, it, vi} from 'vitest';

const {application, firebaseRemoteConfig, reactNative, remoteConfigInstance, recordError, serverCheck} = vi.hoisted(() => {
  const instance = {
    fetchAndActivate: vi.fn(),
    ensureInitialized: vi.fn(),
    getValue: vi.fn(),
    setConfigSettings: vi.fn(),
    setDefaults: vi.fn(),
    set settings(values: {fetchTimeoutMillis: number; minimumFetchIntervalMillis: number}) {
      void instance.setConfigSettings(values);
    },
    set defaultConfig(values: Record<string, string>) {
      void instance.setDefaults(values);
    },
  };
  return {
    application: {nativeBuildVersion: '35' as string | null},
    firebaseRemoteConfig: vi.fn(() => instance),
    reactNative: {
      NativeModules: {
        RNFBAppModule: {} as object | undefined,
        RNFBConfigModule: {} as object | undefined,
        RNFBRemoteConfigModule: undefined as object | undefined,
      },
      Platform: {OS: 'android'},
    },
    remoteConfigInstance: instance,
    recordError: vi.fn(),
    serverCheck: vi.fn(),
  };
});

vi.mock('expo-application', () => application);
vi.mock('react-native', () => reactNative);
vi.mock('@react-native-firebase/remote-config', () => ({
  getRemoteConfig: firebaseRemoteConfig,
  ensureInitialized: (_instance: unknown) => remoteConfigInstance.ensureInitialized(),
  fetchAndActivate: (_instance: unknown) => remoteConfigInstance.fetchAndActivate(),
  getValue: (_instance: unknown, key: string) => remoteConfigInstance.getValue(key),
}));

vi.mock('@react-native-firebase/crashlytics', () => ({
  getCrashlytics: vi.fn(() => ({})),
  recordError,
}));

vi.mock('./serverUpdateConfig', () => ({loadServerUpdateRequirement: serverCheck}));

import {loadNativeUpdateRequirement} from './nativeRemoteUpdateConfig';
import {DEFAULT_REMOTE_UPDATE_VALUES} from './updateConfig';

describe('loadNativeUpdateRequirement', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    serverCheck.mockReset().mockResolvedValue({required: false});
    process.env.EXPO_PUBLIC_APP_ENV = 'production';
    application.nativeBuildVersion = '35';
    reactNative.Platform.OS = 'android';
    reactNative.NativeModules.RNFBAppModule = {};
    reactNative.NativeModules.RNFBConfigModule = {};
    reactNative.NativeModules.RNFBRemoteConfigModule = undefined;
    remoteConfigInstance.ensureInitialized.mockResolvedValue(undefined);
    remoteConfigInstance.setConfigSettings.mockResolvedValue(undefined);
    remoteConfigInstance.setDefaults.mockResolvedValue(null);
    remoteConfigInstance.fetchAndActivate.mockResolvedValue(true);
    remoteConfigInstance.getValue.mockImplementation((key: keyof typeof DEFAULT_REMOTE_UPDATE_VALUES) => ({
      asString: () => DEFAULT_REMOTE_UPDATE_VALUES[key],
    }));
  });

  it('requires the server policy before login even when Firebase is unavailable', async () => {
    serverCheck.mockResolvedValue({required: true, title: 'server', message: 'update', storeUrl: DEFAULT_REMOTE_UPDATE_VALUES.android_store_url});
    firebaseRemoteConfig.mockImplementationOnce(() => {throw new Error('offline');});
    await expect(loadNativeUpdateRequirement()).resolves.toMatchObject({required: true, title: 'server'});
    expect(serverCheck).toHaveBeenCalledWith('android', '35');
  });

  it('still enforces Firebase when the backend is unavailable', async () => {
    serverCheck.mockRejectedValue(new Error('server offline'));
    remoteConfigInstance.getValue.mockImplementation((key: keyof typeof DEFAULT_REMOTE_UPDATE_VALUES) => ({
      asString: () => key === 'android_min_build' ? '36' : DEFAULT_REMOTE_UPDATE_VALUES[key],
    }));
    await expect(loadNativeUpdateRequirement()).resolves.toMatchObject({required: true});
  });

  it('does not request the server policy outside production', async () => {
    process.env.EXPO_PUBLIC_APP_ENV = 'preview';
    await loadNativeUpdateRequirement();
    expect(serverCheck).not.toHaveBeenCalled();
  });

  it('reuses the default Firebase app and resolves the Android native build', async () => {
    remoteConfigInstance.getValue.mockImplementation((key: keyof typeof DEFAULT_REMOTE_UPDATE_VALUES) => ({
      asString: () => key === 'android_min_build' ? '36' : DEFAULT_REMOTE_UPDATE_VALUES[key],
    }));

    await expect(loadNativeUpdateRequirement()).resolves.toMatchObject({required: true});

    expect(firebaseRemoteConfig).toHaveBeenCalledWith();
    expect(remoteConfigInstance.setDefaults).toHaveBeenCalledWith(DEFAULT_REMOTE_UPDATE_VALUES);
    expect(remoteConfigInstance.fetchAndActivate).toHaveBeenCalledTimes(1);
    expect(remoteConfigInstance.ensureInitialized).toHaveBeenCalledTimes(1);
    expect(remoteConfigInstance.ensureInitialized.mock.invocationCallOrder[0])
      .toBeLessThan(remoteConfigInstance.fetchAndActivate.mock.invocationCallOrder[0]!);
  });

  it.each(['android', 'ios'] as const)(
    'keeps the normal %s check on the one-minute cache',
    async (platform) => {
      reactNative.Platform.OS = platform;

      await loadNativeUpdateRequirement();

      expect(remoteConfigInstance.setConfigSettings).toHaveBeenCalledWith({
        fetchTimeoutMillis: 10_000,
        minimumFetchIntervalMillis: 60 * 1_000,
      });
    },
  );

  it.each(['android', 'ios'] as const)(
    'bypasses the %s cache when rechecking an active update screen',
    async (platform) => {
      reactNative.Platform.OS = platform;

      await loadNativeUpdateRequirement({bypassCache: true});

      expect(remoteConfigInstance.setConfigSettings).toHaveBeenCalledWith({
        fetchTimeoutMillis: 10_000,
        minimumFetchIntervalMillis: 0,
      });
    },
  );

  it('uses iOS build and minimum independently', async () => {
    reactNative.Platform.OS = 'ios';
    application.nativeBuildVersion = '13';
    remoteConfigInstance.getValue.mockImplementation((key: keyof typeof DEFAULT_REMOTE_UPDATE_VALUES) => ({
      asString: () => key === 'ios_min_build' ? '14' : DEFAULT_REMOTE_UPDATE_VALUES[key],
    }));

    await expect(loadNativeUpdateRequirement()).resolves.toMatchObject({
      required: true,
      storeUrl: DEFAULT_REMOTE_UPDATE_VALUES.ios_store_url,
    });
  });

  it('does not fetch Remote Config outside production', async () => {
    process.env.EXPO_PUBLIC_APP_ENV = 'preview';

    await expect(loadNativeUpdateRequirement()).resolves.toEqual({required: false});
    expect(firebaseRemoteConfig).not.toHaveBeenCalled();
  });

  it.each(['android', 'ios'] as const)(
    'fetches and enforces %s policy even without the legacy NativeModules entries',
    async (platform) => {
      reactNative.Platform.OS = platform;
      reactNative.NativeModules.RNFBAppModule = undefined;
      reactNative.NativeModules.RNFBConfigModule = undefined;
      remoteConfigInstance.getValue.mockImplementation((key: keyof typeof DEFAULT_REMOTE_UPDATE_VALUES) => ({
        asString: () => key === (platform === 'android' ? 'android_min_build' : 'ios_min_build')
          ? '36' : DEFAULT_REMOTE_UPDATE_VALUES[key],
      }));

      await expect(loadNativeUpdateRequirement()).resolves.toMatchObject({required: true});
      expect(firebaseRemoteConfig).toHaveBeenCalledTimes(1);
      expect(remoteConfigInstance.fetchAndActivate).toHaveBeenCalledTimes(1);
    },
  );

  it('still fetches if initializing the cache fails', async () => {
    remoteConfigInstance.ensureInitialized.mockRejectedValueOnce(new Error('cache unavailable'));
    remoteConfigInstance.getValue.mockImplementation((key: keyof typeof DEFAULT_REMOTE_UPDATE_VALUES) => ({
      asString: () => key === 'android_min_build' ? '36' : DEFAULT_REMOTE_UPDATE_VALUES[key],
    }));

    await expect(loadNativeUpdateRequirement()).resolves.toMatchObject({required: true});
    expect(remoteConfigInstance.fetchAndActivate).toHaveBeenCalledTimes(1);
  });

  it('records a sanitized fetch failure and allows access without an activated minimum', async () => {
    remoteConfigInstance.fetchAndActivate.mockRejectedValueOnce(new Error('private native details'));
    await expect(loadNativeUpdateRequirement()).resolves.toEqual({required: false});
    await vi.waitFor(() => expect(recordError).toHaveBeenCalledWith(
      expect.anything(), new Error('FaithLog update check: fetch'),
    ));
  });

  it('uses activated cache when fetch fails', async () => {
    remoteConfigInstance.fetchAndActivate.mockRejectedValue(new Error('offline'));
    remoteConfigInstance.getValue.mockImplementation((key: keyof typeof DEFAULT_REMOTE_UPDATE_VALUES) => ({
      asString: () => key === 'android_min_build' ? '36' : DEFAULT_REMOTE_UPDATE_VALUES[key],
    }));

    await expect(loadNativeUpdateRequirement()).resolves.toMatchObject({required: true});
  });

  it('fails open without logging raw native errors', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    firebaseRemoteConfig.mockImplementationOnce(() => {
      throw new Error('native credential details');
    });

    await expect(loadNativeUpdateRequirement()).resolves.toEqual({required: false});
    expect(consoleError).not.toHaveBeenCalled();
    expect(consoleWarn).not.toHaveBeenCalled();

    consoleError.mockRestore();
    consoleWarn.mockRestore();
  });
});

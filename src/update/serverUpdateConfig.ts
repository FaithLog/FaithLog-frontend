import {DEFAULT_REMOTE_UPDATE_VALUES, DEFAULT_UPDATE_MESSAGE, DEFAULT_UPDATE_TITLE, type UpdateRequirement} from './updateConfig';
import {parseNativeBuild, validateStoreUrl, type NativeUpdatePlatform} from './updatePolicy';

export function parseServerUpdateRequirement(value: unknown, platform: NativeUpdatePlatform, build: number): UpdateRequirement {
  if (typeof value !== 'object' || value === null) throw new Error('Invalid update policy');
  const policy = value as Record<string, unknown>;
  const minimum = policy.minimumBuild;
  if (policy.platform !== platform || policy.currentBuild !== build ||
      typeof minimum !== 'number' || !Number.isSafeInteger(minimum) || minimum < 0 ||
      policy.updateRequired !== (build < minimum)) throw new Error('Invalid update policy');
  if (!policy.updateRequired) return {required: false};
  const store = platform === 'android' ? DEFAULT_REMOTE_UPDATE_VALUES.android_store_url : DEFAULT_REMOTE_UPDATE_VALUES.ios_store_url;
  const safeCopy = (v: unknown, fallback: string, max: number) =>
    typeof v === 'string' && v.trim().length > 0 && v.trim().length <= max ? v.trim() : fallback;
  return {
    required: true,
    title: safeCopy(policy.title, DEFAULT_UPDATE_TITLE, 120),
    message: safeCopy(policy.message, DEFAULT_UPDATE_MESSAGE, 500),
    storeUrl: validateStoreUrl(platform, typeof policy.storeUrl === 'string' ? policy.storeUrl : null) ?? store,
  };
}

export async function loadServerUpdateRequirement(platform: NativeUpdatePlatform, currentBuild: string | null): Promise<UpdateRequirement> {
  const build = parseNativeBuild(currentBuild);
  if (build === null) return {required: false};
  const {apiRequest} = await import('../api/client');
  return apiRequest(`/api/v1/app/update-policy?platform=${platform}&buildNumber=${build}`, {
    background: true, skipAuthRefresh: true, timeoutMs: 5000,
    responseParser: value => parseServerUpdateRequirement(value, platform, build),
  });
}

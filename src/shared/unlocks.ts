import type { UserFeatureUnlocks } from './types.ts';

export const DIRECT_MESSAGE_UNLOCK_CERTS = 2;
export const GROUP_CHAT_UNLOCK_CERTS = 4;

export type FeatureUnlockSource = 'admin' | 'vip' | 'manual' | 'earned' | 'locked';

export interface FeatureProgress {
  current: number;
  required: number;
  percent: number;
  unlocked: boolean;
  source: FeatureUnlockSource;
}

export interface UserUnlockStatus {
  isVip: boolean;
  completedTracks: number;
  canUseDirectMessages: boolean;
  canCreateGroups: boolean;
  dmUnlockedBy: FeatureUnlockSource;
  groupUnlockedBy: FeatureUnlockSource;
  dmProgress: FeatureProgress;
  groupProgress: FeatureProgress;
}

export function computeUserUnlockStatus(params: {
  isAdmin: boolean;
  completedTracks: number;
  unlocks?: UserFeatureUnlocks | null;
}): UserUnlockStatus {
  const completedTracks = Math.max(0, Math.floor(params.completedTracks || 0));
  const unlocks = params.unlocks || null;
  const isVip = Boolean(unlocks?.vip);

  const resolveSource = (
    required: number,
    manualFlag: boolean | undefined
  ): FeatureUnlockSource => {
    if (params.isAdmin) return 'admin';
    if (isVip) return 'vip';
    if (manualFlag) return 'manual';
    if (completedTracks >= required) return 'earned';
    return 'locked';
  };

  const dmUnlockedBy = resolveSource(DIRECT_MESSAGE_UNLOCK_CERTS, unlocks?.directMessages);
  const groupUnlockedBy = resolveSource(GROUP_CHAT_UNLOCK_CERTS, unlocks?.groupChats);

  const dmProgress: FeatureProgress = {
    current: Math.min(DIRECT_MESSAGE_UNLOCK_CERTS, completedTracks),
    required: DIRECT_MESSAGE_UNLOCK_CERTS,
    percent: Math.min(
      100,
      Math.round((completedTracks / DIRECT_MESSAGE_UNLOCK_CERTS) * 100)
    ),
    unlocked: dmUnlockedBy !== 'locked',
    source: dmUnlockedBy,
  };

  const groupProgress: FeatureProgress = {
    current: Math.min(GROUP_CHAT_UNLOCK_CERTS, completedTracks),
    required: GROUP_CHAT_UNLOCK_CERTS,
    percent: Math.min(
      100,
      Math.round((completedTracks / GROUP_CHAT_UNLOCK_CERTS) * 100)
    ),
    unlocked: groupUnlockedBy !== 'locked',
    source: groupUnlockedBy,
  };

  return {
    isVip,
    completedTracks,
    canUseDirectMessages: dmProgress.unlocked,
    canCreateGroups: groupProgress.unlocked,
    dmUnlockedBy,
    groupUnlockedBy,
    dmProgress,
    groupProgress,
  };
}

export type LearnerRankKey =
  | 'explorer'
  | 'apprentice'
  | 'builder'
  | 'scholar'
  | 'master'
  | 'architect';

export function getLearnerRankKey(level: number): LearnerRankKey {
  if (level >= 15) return 'architect';
  if (level >= 10) return 'master';
  if (level >= 7) return 'scholar';
  if (level >= 4) return 'builder';
  if (level >= 2) return 'apprentice';
  return 'explorer';
}

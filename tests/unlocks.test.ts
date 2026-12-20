import { describe, expect, it } from 'vitest';
import {
  DIRECT_MESSAGE_UNLOCK_CERTS,
  GROUP_CHAT_UNLOCK_CERTS,
  computeUserUnlockStatus,
  getLearnerRankKey,
} from '../src/shared/unlocks.ts';

describe('computeUserUnlockStatus', () => {
  it('locks DMs below 2 certificates and groups below 4 certificates', () => {
    const status0 = computeUserUnlockStatus({ isAdmin: false, completedTracks: 0 });
    expect(status0.canUseDirectMessages).toBe(false);
    expect(status0.canCreateGroups).toBe(false);
    expect(status0.dmUnlockedBy).toBe('locked');
    expect(status0.groupUnlockedBy).toBe('locked');
    expect(status0.dmProgress.required).toBe(DIRECT_MESSAGE_UNLOCK_CERTS);
    expect(status0.groupProgress.required).toBe(GROUP_CHAT_UNLOCK_CERTS);

    const status1 = computeUserUnlockStatus({ isAdmin: false, completedTracks: 1 });
    expect(status1.canUseDirectMessages).toBe(false);
    expect(status1.dmProgress.percent).toBe(50);
    expect(status1.groupProgress.percent).toBe(25);
  });

  it('unlocks DMs at 2 certs and groups at 4 certs via earned progression', () => {
    const status2 = computeUserUnlockStatus({ isAdmin: false, completedTracks: 2 });
    expect(status2.canUseDirectMessages).toBe(true);
    expect(status2.dmUnlockedBy).toBe('earned');
    expect(status2.canCreateGroups).toBe(false);
    expect(status2.groupUnlockedBy).toBe('locked');

    const status4 = computeUserUnlockStatus({ isAdmin: false, completedTracks: 4 });
    expect(status4.canUseDirectMessages).toBe(true);
    expect(status4.canCreateGroups).toBe(true);
    expect(status4.groupUnlockedBy).toBe('earned');
  });

  it('bypasses all locks for admins', () => {
    const status = computeUserUnlockStatus({ isAdmin: true, completedTracks: 0 });
    expect(status.canUseDirectMessages).toBe(true);
    expect(status.canCreateGroups).toBe(true);
    expect(status.dmUnlockedBy).toBe('admin');
    expect(status.groupUnlockedBy).toBe('admin');
  });

  it('unlocks everything when admin grants VIP status', () => {
    const status = computeUserUnlockStatus({
      isAdmin: false,
      completedTracks: 0,
      unlocks: {
        uid: 'user_1',
        vip: true,
        updatedAt: '2026-12-20T00:00:00.000Z',
      },
    });
    expect(status.isVip).toBe(true);
    expect(status.canUseDirectMessages).toBe(true);
    expect(status.canCreateGroups).toBe(true);
    expect(status.dmUnlockedBy).toBe('vip');
    expect(status.groupUnlockedBy).toBe('vip');
  });

  it('supports independent manual admin unlocks for DMs and groups', () => {
    const dmOnly = computeUserUnlockStatus({
      isAdmin: false,
      completedTracks: 0,
      unlocks: {
        uid: 'user_2',
        directMessages: true,
        groupChats: false,
        updatedAt: '2026-12-20T00:00:00.000Z',
      },
    });
    expect(dmOnly.isVip).toBe(false);
    expect(dmOnly.canUseDirectMessages).toBe(true);
    expect(dmOnly.dmUnlockedBy).toBe('manual');
    expect(dmOnly.canCreateGroups).toBe(false);
    expect(dmOnly.groupUnlockedBy).toBe('locked');

    const grpOnly = computeUserUnlockStatus({
      isAdmin: false,
      completedTracks: 0,
      unlocks: {
        uid: 'user_3',
        directMessages: false,
        groupChats: true,
        updatedAt: '2026-12-20T00:00:00.000Z',
      },
    });
    expect(grpOnly.canUseDirectMessages).toBe(false);
    expect(grpOnly.canCreateGroups).toBe(true);
    expect(grpOnly.groupUnlockedBy).toBe('manual');
  });
});

describe('getLearnerRankKey', () => {
  it('maps levels to progressive ranks', () => {
    expect(getLearnerRankKey(1)).toBe('explorer');
    expect(getLearnerRankKey(2)).toBe('apprentice');
    expect(getLearnerRankKey(4)).toBe('builder');
    expect(getLearnerRankKey(7)).toBe('scholar');
    expect(getLearnerRankKey(10)).toBe('master');
    expect(getLearnerRankKey(15)).toBe('architect');
  });
});

import { describe, expect, it } from 'vitest';
import {
  SCREENSHOT_TTL_MS,
  computeNextMessageReactions,
  formatAttachmentExpiryLabel,
  formatReactionMembersLabel,
  formatRoomLastMessagePreview,
  getChatAvatarColorClass,
  isChatAttachmentExpired,
  isMessageAfterClearedAt,
  shouldHideRoomForUser,
} from '../src/shared/chatMedia.ts';

describe('chatMedia helpers', () => {
  it('detects 24h screenshot expiration and formats countdown labels', () => {
    const now = Date.parse('2026-12-20T12:00:00.000Z');
    const expiresAtMs = now + SCREENSHOT_TTL_MS;
    const expiresAt = new Date(expiresAtMs).toISOString();

    expect(isChatAttachmentExpired({ attachmentExpiresAtMs: expiresAtMs }, now)).toBe(false);
    expect(isChatAttachmentExpired({ attachmentExpiresAtMs: expiresAtMs }, now + SCREENSHOT_TTL_MS)).toBe(true);
    expect(isChatAttachmentExpired({ attachmentExpiresAt: expiresAt }, now + SCREENSHOT_TTL_MS + 1000)).toBe(true);
    expect(isChatAttachmentExpired({ attachmentExpired: true }, now)).toBe(true);

    expect(formatAttachmentExpiryLabel(now + 12 * 3600000, undefined, now)).toBe('12h left');
    expect(formatAttachmentExpiryLabel(now + 25 * 60000, undefined, now)).toBe('25m left');
    expect(formatAttachmentExpiryLabel(now + 15000, undefined, now)).toBe('<1m left');
    expect(formatAttachmentExpiryLabel(now - 1000, undefined, now)).toBe('Expired');
  });

  it('toggles message reactions cleanly and removes empty emoji buckets', () => {
    let map = computeNextMessageReactions(undefined, '👍', 'u1');
    expect(map).toEqual({ '👍': ['u1'] });

    map = computeNextMessageReactions(map, '👍', 'u2');
    expect(map).toEqual({ '👍': ['u1', 'u2'] });

    map = computeNextMessageReactions(map, '❤️', 'u1');
    expect(map).toEqual({ '👍': ['u1', 'u2'], '❤️': ['u1'] });

    map = computeNextMessageReactions(map, '❤️', 'u1');
    expect(map).toEqual({ '👍': ['u1', 'u2'] });

    map = computeNextMessageReactions(map, '👍', 'u1');
    expect(map).toEqual({ '👍': ['u2'] });
  });

  it('handles per-user clear chat and hide/delete conversation markers', () => {
    const clearedAt = '2026-12-20T10:30:00.000Z';
    expect(isMessageAfterClearedAt({ createdAt: '2026-12-20T10:29:00.000Z' }, clearedAt)).toBe(false);
    expect(isMessageAfterClearedAt({ createdAt: '2026-12-20T10:30:00.000Z' }, clearedAt)).toBe(false);
    expect(isMessageAfterClearedAt({ createdAt: '2026-12-20T10:31:00.000Z' }, clearedAt)).toBe(true);

    expect(
      shouldHideRoomForUser(
        { id: 'dm_1', lastMessageAt: '2026-12-20T10:20:00.000Z', updatedAt: '2026-12-20T10:20:00.000Z' },
        '2026-12-20T10:30:00.000Z'
      )
    ).toBe(true);
    expect(
      shouldHideRoomForUser(
        { id: 'dm_1', lastMessageAt: '2026-12-20T10:40:00.000Z', updatedAt: '2026-12-20T10:40:00.000Z' },
        '2026-12-20T10:30:00.000Z'
      )
    ).toBe(false);
    expect(
      shouldHideRoomForUser(
        { id: 'dm_empty', updatedAt: '2026-12-20T10:20:00.000Z' },
        '2026-12-20T10:30:00.000Z'
      )
    ).toBe(true);
  });

  it('formats group reaction member labels, last-message sender previews, and stable avatar tints', () => {
    const names: Record<string, string> = { u1: 'You', u2: 'Marouan', u3: 'Sara', u4: 'Youssef', u5: 'Amina' };
    const resolve = (id: string) => names[id] || id;

    expect(formatReactionMembersLabel([], resolve)).toBe('');
    expect(formatReactionMembersLabel(['u1', 'u2', 'u2'], resolve)).toBe('You, Marouan');
    expect(formatReactionMembersLabel(['u1', 'u2', 'u3', 'u4', 'u5'], resolve, 3)).toBe(
      'You, Marouan, Sara +2'
    );

    expect(
      formatRoomLastMessagePreview(
        { type: 'group', lastMessageText: 'salut', lastMessageSenderId: 'u1', lastMessageSenderName: 'Ali' },
        'u1',
        'You'
      )
    ).toBe('You: salut');
    expect(
      formatRoomLastMessagePreview(
        { type: 'group', lastMessageText: 'ready?', lastMessageSenderId: 'u2', lastMessageSenderName: 'Marouan' },
        'u1',
        'You'
      )
    ).toBe('Marouan: ready?');
    expect(
      formatRoomLastMessagePreview(
        { type: 'direct', lastMessageText: 'hello', lastMessageSenderId: 'u2', lastMessageSenderName: 'Marouan' },
        'u1',
        'You'
      )
    ).toBe('hello');

    expect(getChatAvatarColorClass('u2')).toBe(getChatAvatarColorClass('u2'));
  });
});

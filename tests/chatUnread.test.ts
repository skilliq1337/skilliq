import { describe, expect, it } from 'vitest';
import {
  countUnreadChatRooms,
  formatChatErrorMessage,
  formatUnreadBadge,
  isChatRoomUnread,
} from '../src/shared/chatUnread.ts';
import type { ChatRoom } from '../src/shared/types.ts';

const baseRoom: ChatRoom = {
  id: 'dm_a_b',
  type: 'direct',
  name: 'Peer Chat',
  participantIds: ['user-a', 'user-b'],
  createdBy: 'user-a',
  createdAt: '2026-12-20T10:00:00.000Z',
  updatedAt: '2026-12-20T10:05:00.000Z',
  lastMessageText: 'Hello!',
  lastMessageSenderId: 'user-b',
  lastMessageAt: '2026-12-20T10:05:00.000Z',
};

describe('chatUnread helpers', () => {
  it('detects unread rooms sent by another participant', () => {
    expect(isChatRoomUnread(baseRoom, 'user-a', {})).toBe(true);
    expect(isChatRoomUnread(baseRoom, 'user-b', {})).toBe(false);
    expect(
      isChatRoomUnread(baseRoom, 'user-a', { dm_a_b: '2026-12-20T10:04:59.000Z' })
    ).toBe(true);
    expect(
      isChatRoomUnread(baseRoom, 'user-a', { dm_a_b: '2026-12-20T10:05:00.000Z' })
    ).toBe(false);
    expect(
      isChatRoomUnread(baseRoom, 'user-a', { dm_a_b: '2026-12-20T10:06:00.000Z' })
    ).toBe(false);
  });

  it('ignores rooms without messages or invalid timestamps', () => {
    const emptyRoom: ChatRoom = {
      ...baseRoom,
      id: 'empty',
      lastMessageAt: undefined,
      lastMessageSenderId: undefined,
      lastMessageText: undefined,
    };
    expect(isChatRoomUnread(emptyRoom, 'user-a', {})).toBe(false);
    expect(isChatRoomUnread(baseRoom, '', {})).toBe(false);
    expect(countUnreadChatRooms([baseRoom, emptyRoom], 'user-a', {})).toBe(1);
    expect(formatUnreadBadge(0)).toBe('');
    expect(formatUnreadBadge(3)).toBe('3');
    expect(formatUnreadBadge(14)).toBe('9+');
  });

  it('sanitizes raw Firestore JSON error strings and maps permission denials', () => {
    const rawJsonErr = new Error(
      JSON.stringify({
        error: 'Missing or insufficient permissions.',
        operationType: 'delete',
        path: 'chatRooms/dm_a_b/messages/msg_1',
        authInfo: { email: 'admin@example.com' },
      })
    );
    expect(
      formatChatErrorMessage(rawJsonErr, 'Fallback error', 'Friendly permission message')
    ).toBe('Friendly permission message');

    expect(
      formatChatErrorMessage(new Error('Network offline'), 'Fallback error', 'Perm')
    ).toBe('Network offline');
    expect(
      formatChatErrorMessage(null, 'Fallback error', 'Perm')
    ).toBe('Fallback error');
  });
});

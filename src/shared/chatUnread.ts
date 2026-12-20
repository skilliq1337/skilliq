import type { ChatRoom } from './types.ts';

/**
 * Returns true when a chat room has a newer message from someone other than
 * `currentUid` than the user's recorded `lastReadAt` timestamp for that room.
 */
export function isChatRoomUnread(
  room: ChatRoom,
  currentUid: string,
  lastReadByRoom: Record<string, string>
): boolean {
  if (!currentUid || !room?.id) return false;
  if (!room.lastMessageAt) return false;
  if (!room.lastMessageSenderId || room.lastMessageSenderId === currentUid) return false;

  const lastMessageMs = Date.parse(room.lastMessageAt);
  if (!Number.isFinite(lastMessageMs)) return false;

  const lastReadIso = lastReadByRoom[room.id];
  if (!lastReadIso) return true;

  const lastReadMs = Date.parse(lastReadIso);
  if (!Number.isFinite(lastReadMs)) return true;

  return lastMessageMs > lastReadMs;
}

/**
 * Counts how many rooms currently have unread messages for `currentUid`.
 */
export function countUnreadChatRooms(
  rooms: ChatRoom[],
  currentUid: string,
  lastReadByRoom: Record<string, string>
): number {
  let count = 0;
  for (const room of rooms) {
    if (isChatRoomUnread(room, currentUid, lastReadByRoom)) {
      count += 1;
    }
  }
  return count;
}

/**
 * Formats an unread counter for compact pill badges.
 */
export function formatUnreadBadge(count: number): string {
  if (count <= 0) return '';
  return count > 9 ? '9+' : String(count);
}

/**
 * Formats chat errors into safe, user-facing text so raw `handleFirestoreError`
 * JSON blobs (which contain auth metadata and email addresses) are never shown
 * directly in the UI.
 */
export function formatChatErrorMessage(
  err: unknown,
  fallback: string,
  permissionMessage: string
): string {
  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  if (!raw) return fallback;

  let extracted = raw;
  const trimmed = raw.trim();
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed) as { error?: unknown };
      if (typeof parsed.error === 'string' && parsed.error.trim()) {
        extracted = parsed.error.trim();
      }
    } catch {
      // Keep raw string if not valid JSON
    }
  }

  const lower = extracted.toLowerCase();
  if (
    lower.includes('missing or insufficient permissions') ||
    lower.includes('permission-denied') ||
    lower.includes('permission denied')
  ) {
    return permissionMessage;
  }

  return extracted || fallback;
}

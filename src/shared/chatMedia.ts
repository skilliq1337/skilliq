import type { ChatMessage, ChatRoom } from './types.ts';

export const SCREENSHOT_TTL_MS = 24 * 60 * 60 * 1000;
export const MAX_CHAT_IMAGE_DATA_URL_LENGTH = 360000;
export const CHAT_QUICK_REACTIONS = ['👍', '❤️', '😂', '🔥', '👏', '😮'] as const;

export const CHAT_EMOJI_GROUPS: Array<{ label: string; emojis: string[] }> = [
  {
    label: 'Smileys',
    emojis: [
      '😀', '😄', '😁', '😂', '🤣', '😊', '😍', '🥰', '😎', '🤩',
      '🤔', '😅', '🙌', '🤗', '😴', '🤯', '😇', '🥳', '😢', '😮',
    ],
  },
  {
    label: 'Gestures',
    emojis: [
      '👍', '👎', '👏', '🙏', '🤝', '✌️', '🤞', '💪', '👌', '👋',
      '🫡', '🫶', '☝️', '👀', '💯', '❤️', '💙', '🔥', '⭐', '✨',
    ],
  },
  {
    label: 'Study & Dev',
    emojis: [
      '💻', '📚', '📝', '🎓', '🚀', '⚡', '🧠', '🎯', '✅', '❌',
      '⚠️', '📌', '🔗', '📷', '🕒', '💡', '🎉', '🏆', '☕', '🛠️',
    ],
  },
];

/**
 * Returns true when a message's screenshot attachment has expired (>24h) or
 * has already been purged. Text messages are never affected.
 */
export function isChatAttachmentExpired(
  msg: Pick<ChatMessage, 'attachmentExpiresAt' | 'attachmentExpiresAtMs' | 'attachmentExpired'>,
  nowMs = Date.now()
): boolean {
  if (msg.attachmentExpired) return true;
  if (typeof msg.attachmentExpiresAtMs === 'number' && Number.isFinite(msg.attachmentExpiresAtMs)) {
    return nowMs >= msg.attachmentExpiresAtMs;
  }
  if (msg.attachmentExpiresAt) {
    const parsed = Date.parse(msg.attachmentExpiresAt);
    if (Number.isFinite(parsed)) {
      return nowMs >= parsed;
    }
  }
  return false;
}

/**
 * Formats the remaining lifetime for a 24-hour screenshot attachment.
 */
export function formatAttachmentExpiryLabel(
  expiresAtMs?: number,
  expiresAt?: string,
  nowMs = Date.now()
): string {
  const targetMs =
    typeof expiresAtMs === 'number' && Number.isFinite(expiresAtMs)
      ? expiresAtMs
      : expiresAt
        ? Date.parse(expiresAt)
        : NaN;
  if (!Number.isFinite(targetMs)) return '24h';
  const remainingMs = targetMs - nowMs;
  if (remainingMs <= 0) return 'Expired';
  const totalMinutes = Math.ceil(remainingMs / 60000);
  if (totalMinutes >= 60) {
    const hours = Math.floor(totalMinutes / 60);
    return `${hours}h left`;
  }
  if (totalMinutes <= 1) return '<1m left';
  return `${totalMinutes}m left`;
}

/**
 * Toggles a user's reaction emoji on a message's reactions map, removing empty
 * emoji entries and enforcing safe caps (16 emojis max, 50 UIDs per emoji).
 */
export function computeNextMessageReactions(
  current: Record<string, string[]> | undefined,
  emoji: string,
  uid: string
): Record<string, string[]> {
  const next: Record<string, string[]> = {};
  if (current && typeof current === 'object') {
    for (const [key, list] of Object.entries(current)) {
      if (Array.isArray(list)) {
        const cleaned = Array.from(new Set(list.filter((id) => typeof id === 'string' && id.trim())));
        if (cleaned.length > 0) next[key] = cleaned;
      }
    }
  }
  const cleanEmoji = emoji.trim();
  if (!cleanEmoji || !uid) return next;

  const existing = next[cleanEmoji] || [];
  if (existing.includes(uid)) {
    const filtered = existing.filter((id) => id !== uid);
    if (filtered.length > 0) {
      next[cleanEmoji] = filtered;
    } else {
      delete next[cleanEmoji];
    }
  } else {
    if (!next[cleanEmoji] && Object.keys(next).length >= 16) {
      return next;
    }
    if (existing.length < 50) {
      next[cleanEmoji] = [...existing, uid];
    }
  }
  return next;
}

/**
 * Returns true if a message should be visible after a user's per-room "Clear Chat" marker.
 */
export function isMessageAfterClearedAt(
  msg: Pick<ChatMessage, 'createdAt'>,
  clearedAtIso?: string
): boolean {
  if (!clearedAtIso) return true;
  const clearedMs = Date.parse(clearedAtIso);
  const msgMs = Date.parse(msg.createdAt || '');
  if (!Number.isFinite(clearedMs) || !Number.isFinite(msgMs)) return true;
  return msgMs > clearedMs;
}

/**
 * Returns true when a user deleted/hid a conversation from their list and no
 * newer message has arrived since.
 */
export function shouldHideRoomForUser(
  room: Pick<ChatRoom, 'id' | 'lastMessageAt' | 'updatedAt'>,
  hiddenAtIso?: string
): boolean {
  if (!hiddenAtIso) return false;
  const hiddenMs = Date.parse(hiddenAtIso);
  if (!Number.isFinite(hiddenMs)) return false;
  const activityIso = room.lastMessageAt || '';
  if (!activityIso) return true;
  const activityMs = Date.parse(activityIso);
  if (!Number.isFinite(activityMs)) return true;
  return activityMs <= hiddenMs;
}

/**
 * Formats a date separator pill label for chat message groups.
 */
export function formatChatDayLabel(
  iso: string,
  todayLabel: string,
  yesterdayLabel: string
): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfMsg = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((startOfToday - startOfMsg) / 86400000);
  if (diffDays === 0) return todayLabel;
  if (diffDays === 1) return yesterdayLabel;
  return d.toLocaleDateString([], { month: 'short', day: 'numeric', year: now.getFullYear() !== d.getFullYear() ? 'numeric' : undefined });
}

/**
 * Compresses and resizes a screenshot/image file on-device so it fits safely
 * inside a Firestore message document and loads instantaneously across devices.
 */
export async function compressChatScreenshot(file: File): Promise<{
  dataUrl: string;
  mimeType: 'image/webp' | 'image/jpeg';
  width: number;
  height: number;
}> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose a valid image or screenshot file.');
  }
  if (file.size > 12 * 1024 * 1024) {
    throw new Error('Image is too large (max 12 MB).');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read the selected image.'));
      el.src = objectUrl;
    });

    const maxEdgeAttempts = [1080, 900, 720, 560];
    const qualityAttempts = [0.78, 0.65, 0.52];
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Image compression is unavailable in this browser.');

    for (const maxEdge of maxEdgeAttempts) {
      const scale = Math.min(1, maxEdge / Math.max(img.width || 1, img.height || 1));
      const width = Math.max(1, Math.round((img.width || 1) * scale));
      const height = Math.max(1, Math.round((img.height || 1) * scale));
      canvas.width = width;
      canvas.height = height;
      ctx.clearRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);

      for (const quality of qualityAttempts) {
        const webpUrl = canvas.toDataURL('image/webp', quality);
        if (webpUrl.startsWith('data:image/webp;base64,') && webpUrl.length <= MAX_CHAT_IMAGE_DATA_URL_LENGTH) {
          return { dataUrl: webpUrl, mimeType: 'image/webp', width, height };
        }
        const jpegUrl = canvas.toDataURL('image/jpeg', quality);
        if (jpegUrl.startsWith('data:image/jpeg;base64,') && jpegUrl.length <= MAX_CHAT_IMAGE_DATA_URL_LENGTH) {
          return { dataUrl: jpegUrl, mimeType: 'image/jpeg', width, height };
        }
      }
    }

    throw new Error('Could not compress this screenshot small enough to send. Please crop it and try again.');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

const AVATAR_COLOR_PALETTE = [
  'bg-blue-100 text-blue-700 dark:bg-blue-950/70 dark:text-blue-300',
  'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300',
  'bg-violet-100 text-violet-700 dark:bg-violet-950/70 dark:text-violet-300',
  'bg-amber-100 text-amber-700 dark:bg-amber-950/70 dark:text-amber-300',
  'bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300',
  'bg-cyan-100 text-cyan-700 dark:bg-cyan-950/70 dark:text-cyan-300',
  'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300',
  'bg-teal-100 text-teal-700 dark:bg-teal-950/70 dark:text-teal-300',
];

/**
 * Deterministic color classes per user UID so group chat senders are
 * visually easy to tell apart even when they have no photo.
 */
export function getChatAvatarColorClass(uid: string): string {
  let hash = 0;
  for (let i = 0; i < uid.length; i += 1) {
    hash = (hash * 31 + uid.charCodeAt(i)) >>> 0;
  }
  return AVATAR_COLOR_PALETTE[hash % AVATAR_COLOR_PALETTE.length];
}

/**
 * Formats a concise human-readable list of members who reacted with an emoji
 * (for tooltips and accessible labels).
 */
export function formatReactionMembersLabel(
  uids: string[],
  resolveName: (uid: string) => string,
  maxNames = 4
): string {
  const unique = Array.from(new Set(uids.filter((id) => typeof id === 'string' && id.trim())));
  if (unique.length === 0) return '';
  const names = unique.map((id) => resolveName(id));
  if (names.length <= maxNames) {
    return names.join(', ');
  }
  const shown = names.slice(0, maxNames).join(', ');
  return `${shown} +${names.length - maxNames}`;
}

/**
 * Formats a group room's last-message preview so members can see who sent it.
 */
export function formatRoomLastMessagePreview(
  room: Pick<ChatRoom, 'type' | 'lastMessageText' | 'lastMessageSenderId' | 'lastMessageSenderName' | 'participantNames'>,
  currentUid: string,
  youLabel: string
): string {
  const text = room.lastMessageText?.trim() || '';
  if (!text) return '';
  if (room.type !== 'group') return text;
  if (room.lastMessageSenderId && room.lastMessageSenderId === currentUid) {
    return `${youLabel}: ${text}`;
  }
  const senderLabel =
    room.lastMessageSenderName?.trim() ||
    (room.lastMessageSenderId ? room.participantNames?.[room.lastMessageSenderId]?.trim() : '') ||
    '';
  if (!senderLabel) return text;
  return `${senderLabel}: ${text}`;
}


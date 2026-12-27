import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

export const STUDY_REMINDER_CHANNEL_ID = 'skilliq-study-reminders';
const STUDY_REMINDER_KIND = 'daily-study-reminder';

let configured = false;

/**
 * Configure foreground notification behavior and Android notification channel once.
 * Setting shouldShowBanner + shouldShowList ensures notifications appear even while
 * the app is open, while OS scheduling delivers them when the app is closed.
 */
export async function ensureStudyNotificationsConfigured(): Promise<void> {
  if (!configured) {
    configured = true;
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowAlert: true,
        shouldPlaySound: true,
        shouldSetBadge: true,
        shouldShowBanner: true,
        shouldShowList: true,
      }),
    });
  }

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(STUDY_REMINDER_CHANNEL_ID, {
      name: 'Study Reminders',
      description: 'Daily SKILLIQ study reminders and learning alerts',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 220, 140, 220],
      lightColor: '#3B82F6',
      sound: 'default',
      enableVibrate: true,
      showBadge: true,
    });
  }
}

export async function requestStudyNotificationPermission(): Promise<boolean> {
  try {
    await ensureStudyNotificationsConfigured();
    const existing = await Notifications.getPermissionsAsync();
    if (existing.granted) return true;
    if (existing.canAskAgain === false) return false;
    const requested = await Notifications.requestPermissionsAsync();
    return requested.granted;
  } catch (err) {
    console.warn('Unable to request notification permission:', err);
    return false;
  }
}

function parseReminderTime(time: string): { hour: number; minute: number } {
  const match = /^(\d{2}):(\d{2})$/.exec((time || '').trim());
  if (!match) return { hour: 19, minute: 0 };
  const hour = Math.min(23, Math.max(0, Number(match[1])));
  const minute = Math.min(59, Math.max(0, Number(match[2])));
  return { hour, minute };
}

export async function cancelScheduledStudyReminders(): Promise<void> {
  try {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    for (const item of scheduled) {
      if (item.content?.data?.kind === STUDY_REMINDER_KIND) {
        await Notifications.cancelScheduledNotificationAsync(item.identifier);
      }
    }
  } catch (err) {
    console.warn('Unable to cancel scheduled study reminders:', err);
  }
}

/**
 * Keep the OS-level daily repeating study reminder aligned with the learner's preferences.
 * Works whether SKILLIQ is open, backgrounded, or completely closed.
 */
export async function syncDailyStudyReminderSchedule(params: {
  enabled: boolean;
  time: string;
  title: string;
  body: string;
  promptPermission?: boolean;
}): Promise<{ scheduled: boolean; permissionDenied: boolean }> {
  try {
    await ensureStudyNotificationsConfigured();
    await cancelScheduledStudyReminders();

    if (!params.enabled) {
      return { scheduled: false, permissionDenied: false };
    }

    const granted = params.promptPermission
      ? await requestStudyNotificationPermission()
      : (await Notifications.getPermissionsAsync()).granted;

    if (!granted) {
      return { scheduled: false, permissionDenied: true };
    }

    const { hour, minute } = parseReminderTime(params.time);
    await Notifications.scheduleNotificationAsync({
      content: {
        title: params.title,
        body: params.body,
        sound: 'default',
        data: { kind: STUDY_REMINDER_KIND },
        ...(Platform.OS === 'android'
          ? { priority: Notifications.AndroidNotificationPriority.HIGH, color: '#3B82F6' }
          : {}),
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DAILY,
        hour,
        minute,
        ...(Platform.OS === 'android' ? { channelId: STUDY_REMINDER_CHANNEL_ID } : {}),
      },
    });

    return { scheduled: true, permissionDenied: false };
  } catch (err) {
    console.warn('Unable to schedule daily study reminder:', err);
    return { scheduled: false, permissionDenied: false };
  }
}

export async function presentImmediateStudyNotification(params: {
  title: string;
  body: string;
  kind?: string;
}): Promise<boolean> {
  try {
    await ensureStudyNotificationsConfigured();
    const status = await Notifications.getPermissionsAsync();
    if (!status.granted) return false;
    await Notifications.scheduleNotificationAsync({
      content: {
        title: params.title,
        body: params.body,
        sound: 'default',
        data: { kind: params.kind || 'study-alert' },
        ...(Platform.OS === 'android'
          ? { priority: Notifications.AndroidNotificationPriority.HIGH, color: '#3B82F6' }
          : {}),
      },
      trigger: null,
    });
    return true;
  } catch (err) {
    console.warn('Unable to present immediate notification:', err);
    return false;
  }
}

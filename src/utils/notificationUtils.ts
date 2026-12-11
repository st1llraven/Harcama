import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import {
  CustomReminder,
  NotificationSettings,
  ReminderTime,
  SubscriptionItem,
  SubscriptionNotificationRule,
} from '../types/budget';
import { formatTRY, getDaysInMonth, shiftMonthKey } from './budgetUtils';

export const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettings = {
  enabled: false,
  subUpcomingEnabled: true,
  subUpcomingDaysBefore: 2,
  subCancelReminderEnabled: true,
  subCancelDaysBefore: 3,
  subscriptionRules: {},
  customReminders: [],
};

const REMINDER_CATEGORY_ID = 'harcama_custom_reminder';
const SNOOZE_ACTION_ID = 'harcama_snooze_action';

if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });

  Notifications.setNotificationCategoryAsync(REMINDER_CATEGORY_ID, [
    {
      identifier: SNOOZE_ACTION_ID,
      buttonTitle: 'Ertele (+10 dk)',
      options: { opensAppToForeground: false },
    },
  ]).catch(() => {});

  Notifications.addNotificationResponseReceivedListener((response) => {
    if (response.actionIdentifier === SNOOZE_ACTION_ID) {
      const content = response.notification.request.content;
      const snoozeMins =
        typeof content.data?.snoozeMinutes === 'number' &&
        content.data.snoozeMinutes > 0
          ? content.data.snoozeMinutes
          : 10;
      scheduleSnoozedReminder(
        String(content.title || 'Anımsatıcı'),
        snoozeMins
      ).catch(() => {});
    }
  });
}

export async function hasNotificationPermission(): Promise<boolean> {
  if (Platform.OS === 'web') return true;
  try {
    const existing = await Notifications.getPermissionsAsync();
    return existing.status === 'granted';
  } catch {
    return false;
  }
}

export async function requestNotificationPermission(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    const existing = await Notifications.getPermissionsAsync();
    if (existing.status === 'granted') return true;
    const requested = await Notifications.requestPermissionsAsync();
    return requested.status === 'granted';
  } catch {
    return false;
  }
}

export async function scheduleSnoozedReminder(
  title: string,
  minutes: number
): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  const safeMinutes = Math.max(1, Math.round(minutes));
  try {
    const granted = await requestNotificationPermission();
    if (!granted) return false;
    await Notifications.scheduleNotificationAsync({
      content: {
        title: `${title} (Ertelendi)`,
        body: `${safeMinutes} dakika ertelenen anımsatıcın geldi.`,
        categoryIdentifier: REMINDER_CATEGORY_ID,
        data: { snoozeMinutes: safeMinutes },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: safeMinutes * 60,
      },
    });
    return true;
  } catch {
    return false;
  }
}

export function getEffectiveSubRule(
  settings: NotificationSettings,
  subId: string
): SubscriptionNotificationRule {
  const explicit = settings.subscriptionRules?.[subId];
  if (explicit) return explicit;
  const legacyAllowed = Array.isArray(settings.selectedSubscriptionIds)
    ? settings.selectedSubscriptionIds.includes(subId)
    : true;
  return {
    upcomingEnabled: legacyAllowed && settings.subUpcomingEnabled,
    cancelEnabled: legacyAllowed && settings.subCancelReminderEnabled,
  };
}

export function getReminderTimes(rem: CustomReminder): ReminderTime[] {
  if (Array.isArray(rem.times) && rem.times.length > 0) {
    return rem.times;
  }
  return [{ hour: rem.hour ?? 9, minute: rem.minute ?? 0 }];
}

/**
 * 1=Pzt..7=Paz değerini Expo CalendarTrigger weekday formatına (1=Paz, 2=Pzt..7=Cmt) çevirir.
 */
function toExpoWeekday(isoDay: number): number {
  return isoDay === 7 ? 1 : isoDay + 1;
}

function getNextDateForIsoWeekdayAndTime(
  isoDay: number,
  hour: number,
  minute: number,
  now: Date
): Date {
  const jsTargetDay = isoDay === 7 ? 0 : isoDay; // 0=Paz..6=Cmt
  const candidate = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    hour,
    minute,
    0,
    0
  );
  let diff = (jsTargetDay - now.getDay() + 7) % 7;
  if (diff === 0 && candidate.getTime() <= now.getTime()) {
    diff = 7;
  }
  candidate.setDate(candidate.getDate() + diff);
  return candidate;
}

export async function syncScheduledNotifications(
  settings: NotificationSettings,
  subscriptions: SubscriptionItem[],
  monthKey: string
): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    await Notifications.cancelAllScheduledNotificationsAsync();
    if (!settings.enabled) return;

    const perms = await Notifications.getPermissionsAsync();
    if (perms.status !== 'granted') return;

    const now = new Date();
    const targetMonths = [monthKey, shiftMonthKey(monthKey, 1)];
    const activeSubs = subscriptions.filter((s) => s.isActive);

    // 1. Abonelik bazlı ayrı Ödeme & İptal hatırlatmaları (bu ay + gelecek ay)
    for (const targetMk of targetMonths) {
      const daysInMonth = getDaysInMonth(targetMk);
      const [yearStr, monthStr] = targetMk.split('-');
      const year = Number(yearStr) || now.getFullYear();
      const monthIdx = (Number(monthStr) || now.getMonth() + 1) - 1;

      for (const sub of activeSubs) {
        const rule = getEffectiveSubRule(settings, sub.id);
        const effectiveDay = Math.min(Math.max(1, sub.billingDay), daysInMonth);

        if (rule.upcomingEnabled) {
          const triggerDay =
            effectiveDay - Math.max(1, settings.subUpcomingDaysBefore);
          const triggerDate = new Date(year, monthIdx, triggerDay, 10, 0, 0);
          if (triggerDate.getTime() > now.getTime()) {
            await Notifications.scheduleNotificationAsync({
              content: {
                title: `Yaklaşan Ödeme: ${sub.name}`,
                body: `${sub.name} (${formatTRY(sub.amount)}) ${effectiveDay}. günde çekilecek.`,
              },
              trigger: {
                type: Notifications.SchedulableTriggerInputTypes.DATE,
                date: triggerDate,
              },
            });
          }
        }

        if (rule.cancelEnabled) {
          const cancelDay =
            effectiveDay - Math.max(1, settings.subCancelDaysBefore);
          const cancelDate = new Date(year, monthIdx, cancelDay, 11, 30, 0);
          if (cancelDate.getTime() > now.getTime()) {
            await Notifications.scheduleNotificationAsync({
              content: {
                title: `Abonelik İptal Hatırlatması: ${sub.name}`,
                body: `${sub.name} yenilenmesine ${settings.subCancelDaysBefore} gün kaldı. Kullanmıyorsan iptal etmeyi unutma!`,
              },
              trigger: {
                type: Notifications.SchedulableTriggerInputTypes.DATE,
                date: cancelDate,
              },
            });
          }
        }
      }
    }

    // 2. Özel Anımsatıcılar (gün içinde çoklu saat + haftalık/tek sefer + erteleme)
    for (const rem of settings.customReminders ?? []) {
      if (!rem.enabled || !rem.days || rem.days.length === 0) continue;
      const title = rem.title.trim() || 'Anımsatıcı';
      const times = getReminderTimes(rem);
      const repeatMode = rem.repeatMode ?? 'weekly';
      const snoozeMins = rem.snoozeMinutes ?? 10;

      for (const isoDay of rem.days) {
        for (const t of times) {
          const safeH = Math.min(23, Math.max(0, t.hour));
          const safeM = Math.min(59, Math.max(0, t.minute));
          const content = {
            title,
            body: rem.trackOnCalendar
              ? `${title} zamanı! Takvimden tek dokunuşla işaretleyebilirsin.`
              : `${title} için hatırlatma zamanı.`,
            categoryIdentifier:
              snoozeMins > 0 ? REMINDER_CATEGORY_ID : undefined,
            data: { snoozeMinutes: snoozeMins },
          };

          if (repeatMode === 'once') {
            const targetDate = getNextDateForIsoWeekdayAndTime(
              isoDay,
              safeH,
              safeM,
              now
            );
            await Notifications.scheduleNotificationAsync({
              content,
              trigger: {
                type: Notifications.SchedulableTriggerInputTypes.DATE,
                date: targetDate,
              },
            });
          } else {
            await Notifications.scheduleNotificationAsync({
              content,
              trigger: {
                type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
                weekday: toExpoWeekday(isoDay),
                hour: safeH,
                minute: safeM,
              },
            });
          }
        }
      }
    }
  } catch {
    // Platform bildirim zamanlama hatalarını sessizce yoksay
  }
}

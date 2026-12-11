import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { FONT_FAMILY, ThemeColors, useAppTheme } from '../theme/styles';
import {
  CustomReminder,
  NotificationSettings,
  ReminderTime,
  SubscriptionItem,
} from '../types/budget';
import { confirmAction, createId } from '../utils/budgetUtils';
import {
  DEFAULT_NOTIFICATION_SETTINGS,
  getEffectiveSubRule,
  getReminderTimes,
  hasNotificationPermission,
  requestNotificationPermission,
  scheduleSnoozedReminder,
} from '../utils/notificationUtils';
import AppModal from './AppModal';
import CheckToggle from './CheckToggle';

interface RemindersSectionProps {
  subscriptions: SubscriptionItem[];
  settings: NotificationSettings;
  onSaveSettings: (next: NotificationSettings) => void;
}

const WEEKDAY_CHIPS: Array<{ id: number; label: string }> = [
  { id: 1, label: 'Pzt' },
  { id: 2, label: 'Sal' },
  { id: 3, label: 'Çar' },
  { id: 4, label: 'Per' },
  { id: 5, label: 'Cum' },
  { id: 6, label: 'Cmt' },
  { id: 7, label: 'Paz' },
];

const SNOOZE_OPTIONS = [0, 5, 10, 15, 30];

function formatTime(t: ReminderTime): string {
  return `${String(t.hour).padStart(2, '0')}:${String(t.minute).padStart(2, '0')}`;
}

function sortTimes(list: ReminderTime[]): ReminderTime[] {
  return [...list].sort((a, b) => a.hour * 60 + a.minute - (b.hour * 60 + b.minute));
}

export default function RemindersSection({
  subscriptions,
  settings,
  onSaveSettings,
}: RemindersSectionProps) {
  const { colors: COLORS, sharedStyles } = useAppTheme();
  const styles = useMemo(() => createStyles(COLORS), [COLORS]);

  const currentSettings: NotificationSettings = useMemo(
    () => ({
      ...DEFAULT_NOTIFICATION_SETTINGS,
      ...settings,
      subscriptionRules: settings?.subscriptionRules ?? {},
      customReminders: settings?.customReminders ?? [],
    }),
    [settings]
  );

  const activeSubs = useMemo(
    () => subscriptions.filter((s) => s.isActive),
    [subscriptions]
  );

  const [permissionNotice, setPermissionNotice] = useState('');
  const [snoozeFeedback, setSnoozeFeedback] = useState('');

  useEffect(() => {
    if (Platform.OS === 'web' || !currentSettings.enabled) return;
    let active = true;
    hasNotificationPermission().then((granted) => {
      if (!active) return;
      if (!granted) {
        setPermissionNotice(
          'iPhone Ayarları’ndan bildirim izni kapalı görünüyor. Bildirimler için Ayarlar → Bildirimler’den izin ver.'
        );
      }
    });
    return () => {
      active = false;
    };
  }, [currentSettings.enabled]);

  const [modalVisible, setModalVisible] = useState(false);
  const [editingReminderId, setEditingReminderId] = useState<string | null>(null);
  const [remTitle, setRemTitle] = useState('');
  const [remTimes, setRemTimes] = useState<ReminderTime[]>([{ hour: 9, minute: 0 }]);
  const [hourInput, setHourInput] = useState('09');
  const [minuteInput, setMinuteInput] = useState('00');
  const [remDays, setRemDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [remRepeatMode, setRemRepeatMode] = useState<'weekly' | 'once'>('weekly');
  const [remSnoozeMinutes, setRemSnoozeMinutes] = useState<number>(10);
  const [remTrackOnCalendar, setRemTrackOnCalendar] = useState(true);
  const [remError, setRemError] = useState('');

  const updateSettings = (patch: Partial<NotificationSettings>) => {
    onSaveSettings({
      ...currentSettings,
      ...patch,
    });
  };

  const handleToggleMaster = async (nextVal: boolean) => {
    setPermissionNotice('');
    if (nextVal && Platform.OS !== 'web') {
      const granted = await requestNotificationPermission();
      if (!granted) {
        setPermissionNotice(
          'Bildirim izni verilmedi. iPhone Ayarlar → Bildirimler altından açabilirsin.'
        );
      }
    }
    updateSettings({ enabled: nextVal });
  };

  const handleToggleSubRule = (
    subId: string,
    field: 'upcomingEnabled' | 'cancelEnabled'
  ) => {
    const existingRule = getEffectiveSubRule(currentSettings, subId);
    const nextRule = {
      ...existingRule,
      [field]: !existingRule[field],
    };
    updateSettings({
      subscriptionRules: {
        ...(currentSettings.subscriptionRules ?? {}),
        [subId]: nextRule,
      },
    });
  };

  const openAddReminder = () => {
    setEditingReminderId(null);
    setRemTitle('');
    setRemTimes([{ hour: 9, minute: 0 }]);
    setHourInput('12');
    setMinuteInput('30');
    setRemDays([1, 2, 3, 4, 5]);
    setRemRepeatMode('weekly');
    setRemSnoozeMinutes(10);
    setRemTrackOnCalendar(true);
    setRemError('');
    setModalVisible(true);
  };

  const openEditReminder = (rem: CustomReminder) => {
    const times = getReminderTimes(rem);
    setEditingReminderId(rem.id);
    setRemTitle(rem.title);
    setRemTimes(sortTimes(times));
    setHourInput(String(times[0]?.hour ?? 9).padStart(2, '0'));
    setMinuteInput(String(times[0]?.minute ?? 0).padStart(2, '0'));
    setRemDays(rem.days.length > 0 ? rem.days : [1, 2, 3, 4, 5]);
    setRemRepeatMode(rem.repeatMode ?? 'weekly');
    setRemSnoozeMinutes(rem.snoozeMinutes ?? 10);
    setRemTrackOnCalendar(rem.trackOnCalendar);
    setRemError('');
    setModalVisible(true);
  };

  const handleAddTimeSlot = () => {
    setRemError('');
    const h = Number(hourInput.trim());
    const m = Number(minuteInput.trim() === '' ? '0' : minuteInput.trim());
    if (!Number.isInteger(h) || h < 0 || h > 23) {
      setRemError('Saat 00 ile 23 arasında olmalı.');
      return;
    }
    if (!Number.isInteger(m) || m < 0 || m > 59) {
      setRemError('Dakika 00 ile 59 arasında olmalı.');
      return;
    }
    const exists = remTimes.some((t) => t.hour === h && t.minute === m);
    if (exists) {
      setRemError(`${formatTime({ hour: h, minute: m })} saati zaten eklendi.`);
      return;
    }
    setRemTimes((prev) => sortTimes([...prev, { hour: h, minute: m }]));
  };

  const handleRemoveTimeSlot = (target: ReminderTime) => {
    setRemTimes((prev) =>
      prev.filter((t) => !(t.hour === target.hour && t.minute === target.minute))
    );
  };

  const handleDuplicateReminder = (rem: CustomReminder) => {
    const copy: CustomReminder = {
      ...rem,
      id: createId(),
      title: `${rem.title} (Kopya)`,
      times: getReminderTimes(rem).map((t) => ({ ...t })),
      days: [...rem.days],
    };
    updateSettings({
      customReminders: [...currentSettings.customReminders, copy],
    });
  };

  const handleQuickSnooze = async (rem: CustomReminder) => {
    const mins = rem.snoozeMinutes && rem.snoozeMinutes > 0 ? rem.snoozeMinutes : 10;
    await scheduleSnoozedReminder(rem.title, mins);
    setSnoozeFeedback(`"${rem.title}" +${mins} dk ertelendi.`);
    setTimeout(() => setSnoozeFeedback(''), 2600);
  };

  const handleToggleReminderEnabled = (remId: string) => {
    updateSettings({
      customReminders: currentSettings.customReminders.map((r) =>
        r.id === remId ? { ...r, enabled: !r.enabled } : r
      ),
    });
  };

  const handleDeleteReminder = (rem: CustomReminder) => {
    confirmAction(
      'Anımsatıcıyı Sil',
      `"${rem.title}" anımsatıcısı silinsin mi?`,
      () => {
        updateSettings({
          customReminders: currentSettings.customReminders.filter(
            (r) => r.id !== rem.id
          ),
        });
      }
    );
  };

  const toggleDraftDay = (dayId: number) => {
    setRemDays((prev) =>
      prev.includes(dayId)
        ? prev.filter((d) => d !== dayId)
        : [...prev, dayId].sort((a, b) => a - b)
    );
  };

  const handleSaveReminder = () => {
    const trimmed = remTitle.trim();
    if (!trimmed) {
      setRemError('Anımsatıcı başlığı girin.');
      return;
    }
    if (remTimes.length === 0) {
      setRemError('En az bir bildirim saati ekleyin.');
      return;
    }
    if (remDays.length === 0) {
      setRemError('En az bir gün seçin.');
      return;
    }

    const sorted = sortTimes(remTimes);
    const first = sorted[0];

    if (editingReminderId) {
      updateSettings({
        customReminders: currentSettings.customReminders.map((r) =>
          r.id === editingReminderId
            ? {
                ...r,
                title: trimmed,
                hour: first.hour,
                minute: first.minute,
                times: sorted,
                days: remDays,
                repeatMode: remRepeatMode,
                snoozeMinutes: remSnoozeMinutes,
                trackOnCalendar: remTrackOnCalendar,
              }
            : r
        ),
      });
    } else {
      const nextRem: CustomReminder = {
        id: createId(),
        title: trimmed,
        enabled: true,
        hour: first.hour,
        minute: first.minute,
        times: sorted,
        days: remDays,
        repeatMode: remRepeatMode,
        snoozeMinutes: remSnoozeMinutes,
        trackOnCalendar: remTrackOnCalendar,
      };
      updateSettings({
        customReminders: [...currentSettings.customReminders, nextRem],
      });
    }
    setModalVisible(false);
  };

  const formatDaysSummary = (days: number[]) => {
    if (days.length === 7) return 'Her gün';
    if (
      days.length === 5 &&
      [1, 2, 3, 4, 5].every((d) => days.includes(d))
    ) {
      return 'Hafta içi';
    }
    return days
      .map((d) => WEEKDAY_CHIPS.find((w) => w.id === d)?.label ?? '')
      .filter(Boolean)
      .join(', ');
  };

  return (
    <View style={sharedStyles.card}>
      <View style={sharedStyles.sectionHeader}>
        <View style={styles.flexShrink1}>
          <Text style={sharedStyles.sectionTitle} numberOfLines={1}>
            Anımsatıcılar & Bildirimler
          </Text>
          <Text style={sharedStyles.rowSub} numberOfLines={1}>
            {currentSettings.enabled
              ? 'Bildirimler aktif'
              : 'Kapalı · Açmak için anahtara dokun'}
          </Text>
        </View>
        <CheckToggle
          variant="pill"
          value={currentSettings.enabled}
          onValueChange={handleToggleMaster}
          accessibilityLabel="Bildirimleri etkinleştir"
        />
      </View>

      {permissionNotice ? (
        <Text style={styles.noticeText}>{permissionNotice}</Text>
      ) : null}
      {snoozeFeedback ? (
        <Text style={styles.feedbackText}>{snoozeFeedback}</Text>
      ) : null}

      {/* 1. Abonelik Bazlı Ayrı Ödeme & İptal Bildirimleri */}
      <View style={[styles.subBox, !currentSettings.enabled && styles.dimmed]}>
        <Text style={styles.groupLabel}>Abonelik Bildirimleri</Text>

        {/* Global kaç gün önce ayarları */}
        <View style={styles.timingRow}>
          <Text style={styles.timingLabel}>Ödeme:</Text>
          <View style={styles.timingChips}>
            {[1, 2, 3].map((d) => {
              const active = currentSettings.subUpcomingDaysBefore === d;
              return (
                <Pressable
                  key={d}
                  disabled={!currentSettings.enabled}
                  style={[styles.miniChip, active && styles.miniChipActive]}
                  onPress={() => updateSettings({ subUpcomingDaysBefore: d })}
                >
                  <Text
                    style={[
                      styles.miniChipText,
                      active && styles.miniChipTextActive,
                    ]}
                  >
                    {d}g önce
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={styles.timingRow}>
          <Text style={styles.timingLabel}>İptal:</Text>
          <View style={styles.timingChips}>
            {[2, 3, 5].map((d) => {
              const active = currentSettings.subCancelDaysBefore === d;
              return (
                <Pressable
                  key={d}
                  disabled={!currentSettings.enabled}
                  style={[styles.miniChip, active && styles.miniChipAmberActive]}
                  onPress={() => updateSettings({ subCancelDaysBefore: d })}
                >
                  <Text
                    style={[
                      styles.miniChipText,
                      active && styles.miniChipAmberText,
                    ]}
                  >
                    {d}g önce
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={styles.divider} />

        {activeSubs.length === 0 ? (
          <Text style={styles.rowDesc}>Aktif abonelik bulunmuyor.</Text>
        ) : (
          activeSubs.map((sub) => {
            const rule = getEffectiveSubRule(currentSettings, sub.id);
            return (
              <View key={sub.id} style={styles.subRuleRow}>
                <View style={styles.flexShrink1}>
                  <Text style={styles.subRuleName} numberOfLines={1}>
                    {sub.name}
                  </Text>
                  <Text style={styles.subRuleMeta} numberOfLines={1}>
                    Her ay {sub.billingDay}. gün
                  </Text>
                </View>

                <View style={styles.subRuleToggles}>
                  <Pressable
                    disabled={!currentSettings.enabled}
                    style={[
                      styles.rulePill,
                      rule.upcomingEnabled && styles.rulePillUpcomingOn,
                    ]}
                    onPress={() => handleToggleSubRule(sub.id, 'upcomingEnabled')}
                    accessibilityRole="switch"
                    accessibilityState={{ checked: rule.upcomingEnabled }}
                    accessibilityLabel={`${sub.name} ödeme bildirimi`}
                  >
                    <Ionicons
                      name={
                        rule.upcomingEnabled
                          ? 'notifications'
                          : 'notifications-off-outline'
                      }
                      size={12}
                      color={
                        rule.upcomingEnabled ? COLORS.primary : COLORS.subtext
                      }
                    />
                    <Text
                      style={[
                        styles.rulePillText,
                        rule.upcomingEnabled && {
                          color: COLORS.primary,
                          fontWeight: '700',
                        },
                      ]}
                    >
                      Ödeme
                    </Text>
                  </Pressable>

                  <Pressable
                    disabled={!currentSettings.enabled}
                    style={[
                      styles.rulePill,
                      rule.cancelEnabled && styles.rulePillCancelOn,
                    ]}
                    onPress={() => handleToggleSubRule(sub.id, 'cancelEnabled')}
                    accessibilityRole="switch"
                    accessibilityState={{ checked: rule.cancelEnabled }}
                    accessibilityLabel={`${sub.name} iptal hatırlatması`}
                  >
                    <Ionicons
                      name={
                        rule.cancelEnabled
                          ? 'alert-circle'
                          : 'alert-circle-outline'
                      }
                      size={12}
                      color={
                        rule.cancelEnabled ? COLORS.amber : COLORS.subtext
                      }
                    />
                    <Text
                      style={[
                        styles.rulePillText,
                        rule.cancelEnabled && {
                          color: COLORS.amber,
                          fontWeight: '700',
                        },
                      ]}
                    >
                      İptal
                    </Text>
                  </Pressable>
                </View>
              </View>
            );
          })
        )}
      </View>

      {/* 2. Özel Anımsatıcılar (Çoklu Saat, Tekrarlama, Erteleme, Çoğaltma) */}
      <View style={styles.customHeaderRow}>
        <View style={styles.flexShrink1}>
          <Text style={styles.groupLabel}>Özel Anımsatıcılar</Text>
          <Text style={styles.rowDesc}>
            Özel saat, çoklu tekrar ve erteleme ayarla
          </Text>
        </View>
        <Pressable style={sharedStyles.addButton} onPress={openAddReminder}>
          <Ionicons name="add" size={16} color={COLORS.text} />
          <Text style={sharedStyles.addButtonText}>Ekle</Text>
        </Pressable>
      </View>

      {currentSettings.customReminders.length === 0 ? (
        <View style={styles.emptyBox}>
          <Text style={sharedStyles.emptyText}>
            Henüz özel anımsatıcı yok. "+ Ekle" ile istediğin saatlere hatırlatma kurabilirsin.
          </Text>
        </View>
      ) : (
        currentSettings.customReminders.map((rem) => {
          const times = getReminderTimes(rem);
          const timesLabel = times.map(formatTime).join(', ');
          const snoozeMins = rem.snoozeMinutes ?? 10;
          return (
            <View
              key={rem.id}
              style={[sharedStyles.rowItem, !rem.enabled && { opacity: 0.55 }]}
            >
              <Pressable
                style={[styles.remLeft, styles.flexShrink1]}
                onPress={() => openEditReminder(rem)}
              >
                <View
                  style={[
                    styles.remIconCircle,
                    {
                      backgroundColor: rem.enabled
                        ? COLORS.primarySoft
                        : COLORS.neutralSoft,
                    },
                  ]}
                >
                  <Ionicons
                    name="alarm-outline"
                    size={17}
                    color={rem.enabled ? COLORS.primary : COLORS.subtext}
                  />
                </View>
                <View style={styles.flexShrink1}>
                  <Text style={sharedStyles.rowTitle} numberOfLines={1}>
                    {rem.title}
                  </Text>
                  <Text style={sharedStyles.rowSub} numberOfLines={2}>
                    {timesLabel} · {formatDaysSummary(rem.days)} ·{' '}
                    {rem.repeatMode === 'once' ? 'Tek sefer' : 'Her hafta'}
                    {snoozeMins > 0 ? ` · Ertele +${snoozeMins}dk` : ''}
                    {rem.trackOnCalendar ? ' · Takvimde' : ''}
                  </Text>
                </View>
              </Pressable>

              <View style={styles.remActions}>
                {rem.enabled && snoozeMins > 0 ? (
                  <Pressable
                    onPress={() => handleQuickSnooze(rem)}
                    hitSlop={8}
                    accessibilityLabel={`${rem.title} anımsatıcısını ${snoozeMins} dakika ertele`}
                  >
                    <Ionicons name="time-outline" size={18} color={COLORS.amber} />
                  </Pressable>
                ) : null}
                <CheckToggle
                  variant="circle"
                  tone="green"
                  value={rem.enabled}
                  onValueChange={() => handleToggleReminderEnabled(rem.id)}
                  accessibilityLabel={`${rem.title} anımsatıcı durumu`}
                />
                <Pressable
                  onPress={() => handleDuplicateReminder(rem)}
                  hitSlop={8}
                  accessibilityLabel={`${rem.title} anımsatıcısını çoğalt`}
                >
                  <Ionicons name="copy-outline" size={16} color={COLORS.subtext} />
                </Pressable>
                <Pressable
                  onPress={() => handleDeleteReminder(rem)}
                  hitSlop={8}
                  accessibilityLabel={`${rem.title} anımsatıcısını sil`}
                >
                  <Ionicons name="trash-outline" size={16} color={COLORS.subtext} />
                </Pressable>
              </View>
            </View>
          );
        })
      )}

      {/* Özel Anımsatıcı Ekle / Düzenle Modalı */}
      <AppModal visible={modalVisible} onClose={() => setModalVisible(false)}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Text style={sharedStyles.modalTitle}>
            {editingReminderId ? 'Anımsatıcıyı Düzenle' : 'Yeni Anımsatıcı'}
          </Text>

          <Text style={sharedStyles.label}>Başlık</Text>
          <TextInput
            style={sharedStyles.input}
            placeholder="Örn: Okul Yemeği, Su Faturası, İlaç"
            placeholderTextColor={COLORS.subtext}
            value={remTitle}
            onChangeText={(txt) => {
              setRemError('');
              setRemTitle(txt);
            }}
          />

          <Text style={sharedStyles.label}>
            Bildirim Saatleri (Gün İçinde Birden Fazla Ekleyebilirsin)
          </Text>
          <View style={styles.timeEntryRow}>
            <TextInput
              style={[sharedStyles.input, styles.timeField]}
              placeholder="09"
              placeholderTextColor={COLORS.subtext}
              keyboardType="number-pad"
              maxLength={2}
              value={hourInput}
              onChangeText={(txt) => {
                setRemError('');
                setHourInput(txt.replace(/[^0-9]/g, ''));
              }}
            />
            <Text style={styles.timeColon}>:</Text>
            <TextInput
              style={[sharedStyles.input, styles.timeField]}
              placeholder="00"
              placeholderTextColor={COLORS.subtext}
              keyboardType="number-pad"
              maxLength={2}
              value={minuteInput}
              onChangeText={(txt) => {
                setRemError('');
                setMinuteInput(txt.replace(/[^0-9]/g, ''));
              }}
            />
            <Pressable
              style={({ pressed }) => [
                styles.addTimeBtn,
                pressed && { opacity: 0.85, transform: [{ scale: 0.97 }] },
              ]}
              onPress={handleAddTimeSlot}
            >
              <Ionicons name="add" size={16} color={COLORS.ctaText} />
              <Text style={styles.addTimeBtnText}>Saat Ekle</Text>
            </Pressable>
          </View>

          {remTimes.length > 0 ? (
            <View style={styles.addedTimesWrap}>
              {remTimes.map((t) => {
                const key = formatTime(t);
                return (
                  <Pressable
                    key={key}
                    style={styles.addedTimeChip}
                    onPress={() => handleRemoveTimeSlot(t)}
                    accessibilityLabel={`${key} saatini kaldır`}
                  >
                    <Text style={styles.addedTimeText}>{key}</Text>
                    <Ionicons name="close" size={13} color={COLORS.primary} />
                  </Pressable>
                );
              })}
            </View>
          ) : null}

          <Text style={sharedStyles.label}>Hızlı Saatler</Text>
          <View style={styles.chipRow}>
            {[
              { hour: 9, minute: 0 },
              { hour: 12, minute: 0 },
              { hour: 18, minute: 0 },
              { hour: 21, minute: 0 },
            ].map((qt) => {
              const exists = remTimes.some(
                (t) => t.hour === qt.hour && t.minute === qt.minute
              );
              return (
                <Pressable
                  key={formatTime(qt)}
                  style={[styles.chip, exists && styles.chipActive]}
                  onPress={() => {
                    setRemError('');
                    if (exists) {
                      handleRemoveTimeSlot(qt);
                    } else {
                      setRemTimes((prev) => sortTimes([...prev, qt]));
                    }
                  }}
                >
                  <Text style={[styles.chipText, exists && styles.chipTextActive]}>
                    {formatTime(qt)}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={sharedStyles.label}>Günler</Text>
          <View style={styles.dayChipRow}>
            {WEEKDAY_CHIPS.map((day) => {
              const active = remDays.includes(day.id);
              return (
                <Pressable
                  key={day.id}
                  style={[styles.dayChip, active && styles.dayChipActive]}
                  onPress={() => toggleDraftDay(day.id)}
                >
                  <Text
                    style={[
                      styles.dayChipText,
                      active && styles.dayChipTextActive,
                    ]}
                  >
                    {day.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={sharedStyles.label}>Tekrarlama</Text>
          <View style={styles.repeatSegmentRow}>
            <Pressable
              style={[
                styles.repeatBtn,
                remRepeatMode === 'weekly' && styles.repeatBtnActive,
              ]}
              onPress={() => setRemRepeatMode('weekly')}
            >
              <Text
                style={[
                  styles.repeatBtnText,
                  remRepeatMode === 'weekly' && styles.repeatBtnTextActive,
                ]}
              >
                Her Hafta Tekrarla
              </Text>
            </Pressable>
            <Pressable
              style={[
                styles.repeatBtn,
                remRepeatMode === 'once' && styles.repeatBtnActive,
              ]}
              onPress={() => setRemRepeatMode('once')}
            >
              <Text
                style={[
                  styles.repeatBtnText,
                  remRepeatMode === 'once' && styles.repeatBtnTextActive,
                ]}
              >
                Tek Seferlik
              </Text>
            </Pressable>
          </View>

          <Text style={sharedStyles.label}>Erteleme (Snooze)</Text>
          <View style={styles.chipRow}>
            {SNOOZE_OPTIONS.map((mins) => {
              const active = remSnoozeMinutes === mins;
              return (
                <Pressable
                  key={mins}
                  style={[styles.chip, active && styles.chipActive]}
                  onPress={() => setRemSnoozeMinutes(mins)}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>
                    {mins === 0 ? 'Kapalı' : `+${mins} dk`}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.calendarTrackRow}>
            <View style={styles.flexShrink1}>
              <Text style={styles.rowHeading}>Takvimde Günlük Takip</Text>
              <Text style={styles.rowDesc}>
                Takvim gün detayında tek dokunuşla işaretlenebilsin
              </Text>
            </View>
            <CheckToggle
              variant="pill"
              tone="green"
              value={remTrackOnCalendar}
              onValueChange={setRemTrackOnCalendar}
            />
          </View>

          {remError ? <Text style={sharedStyles.errorText}>{remError}</Text> : null}

          <View style={sharedStyles.modalActions}>
            <Pressable
              style={sharedStyles.btnSecondary}
              onPress={() => setModalVisible(false)}
            >
              <Text style={sharedStyles.btnSecondaryText}>İptal</Text>
            </Pressable>
            <Pressable style={sharedStyles.btnPrimary} onPress={handleSaveReminder}>
              <Text style={sharedStyles.btnPrimaryText}>Kaydet</Text>
            </Pressable>
          </View>
        </ScrollView>
      </AppModal>
    </View>
  );
}

const createStyles = (COLORS: ThemeColors) =>
  StyleSheet.create({
    flexShrink1: {
      flex: 1,
      minWidth: 0,
    },
    noticeText: {
      fontFamily: FONT_FAMILY,
      fontSize: 12,
      fontWeight: '600',
      color: COLORS.amber,
      marginBottom: 10,
    },
    feedbackText: {
      fontFamily: FONT_FAMILY,
      fontSize: 12,
      fontWeight: '600',
      color: COLORS.green,
      marginBottom: 10,
    },
    subBox: {
      backgroundColor: COLORS.neutralSoft,
      borderRadius: 18,
      padding: 14,
      gap: 10,
      marginBottom: 16,
    },
    dimmed: {
      opacity: 0.52,
    },
    groupLabel: {
      fontFamily: FONT_FAMILY,
      fontSize: 12,
      fontWeight: '700',
      letterSpacing: 0.4,
      textTransform: 'uppercase',
      color: COLORS.primary,
    },
    timingRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
    },
    timingLabel: {
      fontFamily: FONT_FAMILY,
      fontSize: 12.5,
      fontWeight: '600',
      color: COLORS.subtext,
      width: 52,
    },
    timingChips: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 6,
      flex: 1,
      justifyContent: 'flex-end',
    },
    miniChip: {
      paddingHorizontal: 9,
      paddingVertical: 5,
      borderRadius: 999,
      backgroundColor: COLORS.card,
      borderWidth: 1,
      borderColor: COLORS.border,
    },
    miniChipActive: {
      backgroundColor: COLORS.primarySoft,
      borderColor: COLORS.primary,
    },
    miniChipAmberActive: {
      backgroundColor: COLORS.amberSoft,
      borderColor: COLORS.amber,
    },
    miniChipText: {
      fontFamily: FONT_FAMILY,
      fontSize: 11,
      fontWeight: '600',
      color: COLORS.subtext,
    },
    miniChipTextActive: {
      color: COLORS.primary,
      fontWeight: '700',
    },
    miniChipAmberText: {
      color: COLORS.amber,
      fontWeight: '700',
    },
    divider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: COLORS.border,
      marginVertical: 2,
    },
    subRuleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
      paddingVertical: 4,
    },
    subRuleName: {
      fontFamily: FONT_FAMILY,
      fontSize: 14,
      fontWeight: '600',
      color: COLORS.text,
    },
    subRuleMeta: {
      fontFamily: FONT_FAMILY,
      fontSize: 11.5,
      color: COLORS.subtext,
      marginTop: 1,
    },
    subRuleToggles: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      flexShrink: 0,
    },
    rulePill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 9,
      paddingVertical: 6,
      borderRadius: 999,
      backgroundColor: COLORS.card,
      borderWidth: 1,
      borderColor: COLORS.border,
    },
    rulePillUpcomingOn: {
      backgroundColor: COLORS.primarySoft,
      borderColor: COLORS.primary,
    },
    rulePillCancelOn: {
      backgroundColor: COLORS.amberSoft,
      borderColor: COLORS.amber,
    },
    rulePillText: {
      fontFamily: FONT_FAMILY,
      fontSize: 11.5,
      fontWeight: '500',
      color: COLORS.subtext,
    },
    rowHeading: {
      fontFamily: FONT_FAMILY,
      fontSize: 14,
      fontWeight: '600',
      color: COLORS.text,
    },
    rowDesc: {
      fontFamily: FONT_FAMILY,
      fontSize: 12,
      color: COLORS.subtext,
      marginTop: 2,
    },
    customHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10,
      marginBottom: 8,
    },
    emptyBox: {
      paddingVertical: 4,
    },
    remLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingRight: 8,
    },
    remIconCircle: {
      width: 36,
      height: 36,
      borderRadius: 18,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: 10,
      flexShrink: 0,
    },
    remActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 9,
      flexShrink: 0,
    },
    timeEntryRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    timeField: {
      width: 62,
      textAlign: 'center',
      fontSize: 18,
      fontWeight: '700',
      fontVariant: ['tabular-nums'],
      paddingVertical: 11,
      paddingHorizontal: 8,
    },
    timeColon: {
      fontFamily: FONT_FAMILY,
      fontSize: 20,
      fontWeight: '700',
      color: COLORS.text,
    },
    addTimeBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 5,
      backgroundColor: COLORS.ctaBg,
      borderRadius: 14,
      paddingVertical: 12,
      paddingHorizontal: 12,
    },
    addTimeBtnText: {
      fontFamily: FONT_FAMILY,
      fontSize: 13.5,
      fontWeight: '700',
      color: COLORS.ctaText,
    },
    addedTimesWrap: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 7,
      marginTop: 10,
    },
    addedTimeChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      backgroundColor: COLORS.primarySoft,
      borderWidth: 1,
      borderColor: COLORS.primary,
      paddingHorizontal: 11,
      paddingVertical: 6,
      borderRadius: 999,
    },
    addedTimeText: {
      fontFamily: FONT_FAMILY,
      fontSize: 13,
      fontWeight: '700',
      color: COLORS.primary,
      fontVariant: ['tabular-nums'],
    },
    chipRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 7,
    },
    chip: {
      paddingHorizontal: 11,
      paddingVertical: 7,
      borderRadius: 999,
      backgroundColor: COLORS.neutralSoft,
      borderWidth: 1,
      borderColor: COLORS.border,
    },
    chipActive: {
      backgroundColor: COLORS.primarySoft,
      borderColor: COLORS.primary,
    },
    chipText: {
      fontFamily: FONT_FAMILY,
      fontSize: 12,
      fontWeight: '600',
      color: COLORS.subtext,
    },
    chipTextActive: {
      color: COLORS.primary,
      fontWeight: '700',
    },
    dayChipRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 6,
    },
    dayChip: {
      paddingHorizontal: 10,
      paddingVertical: 7,
      borderRadius: 10,
      backgroundColor: COLORS.neutralSoft,
      borderWidth: 1,
      borderColor: COLORS.border,
    },
    dayChipActive: {
      backgroundColor: COLORS.greenSoft,
      borderColor: COLORS.green,
    },
    dayChipText: {
      fontFamily: FONT_FAMILY,
      fontSize: 12,
      fontWeight: '600',
      color: COLORS.subtext,
    },
    dayChipTextActive: {
      color: COLORS.green,
      fontWeight: '700',
    },
    repeatSegmentRow: {
      flexDirection: 'row',
      backgroundColor: COLORS.neutralSoft,
      borderRadius: 999,
      padding: 4,
      gap: 4,
    },
    repeatBtn: {
      flex: 1,
      paddingVertical: 9,
      borderRadius: 999,
      alignItems: 'center',
    },
    repeatBtnActive: {
      backgroundColor: COLORS.ctaBg,
    },
    repeatBtnText: {
      fontFamily: FONT_FAMILY,
      fontSize: 12.5,
      fontWeight: '600',
      color: COLORS.subtext,
    },
    repeatBtnTextActive: {
      color: COLORS.ctaText,
      fontWeight: '700',
    },
    calendarTrackRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10,
      marginTop: 14,
      padding: 12,
      borderRadius: 14,
      backgroundColor: COLORS.neutralSoft,
    },
  });

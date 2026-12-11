import { ComponentRef, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { FONT_FAMILY, ThemeColors, useAppTheme } from '../theme/styles';
import { MonthData } from '../types/budget';
import {
  formatDateLabel,
  formatTRY,
  getDaysInMonth,
  getTodayDateKey,
  pad2,
} from '../utils/budgetUtils';

interface SpendingChartProps {
  month: MonthData;
  currentDailyLimit: number;
  referenceDailyLimit: number;
  privacyMode?: boolean;
}

type ChartRange = '14d' | 'month';

export default function SpendingChart({
  month,
  currentDailyLimit,
  referenceDailyLimit,
  privacyMode = false,
}: SpendingChartProps) {
  const { colors: COLORS, sharedStyles } = useAppTheme();
  const styles = useMemo(() => createStyles(COLORS), [COLORS]);
  const [range, setRange] = useState<ChartRange>('14d');
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const scrollRef = useRef<ComponentRef<typeof ScrollView> | null>(null);

  const todayKey = getTodayDateKey();
  const isCurrentMonth = todayKey.startsWith(month.monthKey);
  const daysInMonth = getDaysInMonth(month.monthKey);
  const todayNum = isCurrentMonth ? new Date().getDate() : daysInMonth;

  const fmt = (val: number) => (privacyMode ? '•••• ₺' : formatTRY(val));

  const points = useMemo(() => {
    const startDay =
      range === '14d' ? Math.max(1, todayNum - 13) : 1;
    const endDay = range === '14d' ? Math.max(todayNum, Math.min(daysInMonth, 14)) : daysInMonth;

    const list: Array<{
      dateKey: string;
      day: number;
      amount: number;
      limit: number;
      isNoSpend: boolean;
      isUnderLimit: boolean;
      isOverLimit: boolean;
      isFuture: boolean;
    }> = [];

    for (let d = startDay; d <= endDay; d += 1) {
      const dateKey = `${month.monthKey}-${pad2(d)}`;
      const spent = month.dailyExpenses[dateKey]?.amount ?? 0;
      const snapLimit =
        month.dailyLimitSnapshots?.[dateKey] ??
        (dateKey === todayKey ? currentDailyLimit : referenceDailyLimit);
      const isNoSpend = Boolean(month.noSpendDays?.[dateKey]) && spent === 0;
      const isFuture = isCurrentMonth && d > todayNum;
      const isOverLimit = spent > 0 && snapLimit > 0 && spent > snapLimit;
      const isUnderLimit = spent > 0 && (snapLimit <= 0 || spent <= snapLimit);

      list.push({
        dateKey,
        day: d,
        amount: spent,
        limit: snapLimit,
        isNoSpend,
        isUnderLimit,
        isOverLimit,
        isFuture,
      });
    }
    return list;
  }, [
    month.monthKey,
    month.dailyExpenses,
    month.dailyLimitSnapshots,
    month.noSpendDays,
    range,
    todayNum,
    daysInMonth,
    todayKey,
    currentDailyLimit,
    referenceDailyLimit,
    isCurrentMonth,
  ]);

  const maxVal = useMemo(() => {
    const maxSpent = points.reduce((m, p) => Math.max(m, p.amount), 0);
    return Math.max(maxSpent, currentDailyLimit, 100);
  }, [points, currentDailyLimit]);

  const activePoint = useMemo(() => {
    if (selectedKey) {
      return points.find((p) => p.dateKey === selectedKey) ?? null;
    }
    const lastWithSpend = [...points].reverse().find((p) => p.amount > 0);
    return lastWithSpend ?? points.find((p) => p.dateKey === todayKey) ?? points[0] ?? null;
  }, [points, selectedKey, todayKey]);

  const limitLineBottomPct =
    currentDailyLimit > 0
      ? Math.min(92, Math.max(8, (currentDailyLimit / maxVal) * 100))
      : 0;

  useEffect(() => {
    if (range !== 'month' || !isCurrentMonth) return;
    const xOffset = Math.max(0, (todayNum - 5) * 30);
    const t = setTimeout(() => {
      scrollRef.current?.scrollTo({ x: xOffset, animated: true });
    }, 60);
    return () => clearTimeout(t);
  }, [range, isCurrentMonth, todayNum]);

  return (
    <View style={sharedStyles.card}>
      <View style={styles.headerRow}>
        <View style={styles.flexShrink1}>
          <Text style={sharedStyles.sectionTitle} numberOfLines={1}>
            Harcama Grafiği
          </Text>
          {activePoint ? (
            <Text style={styles.tooltipText} numberOfLines={1}>
              {formatDateLabel(activePoint.dateKey)} ·{' '}
              <Text
                style={{
                  color: activePoint.isOverLimit
                    ? COLORS.red
                    : activePoint.isNoSpend
                    ? COLORS.noSpend
                    : activePoint.amount > 0
                    ? COLORS.green
                    : COLORS.subtext,
                  fontWeight: '700',
                }}
              >
                {activePoint.isNoSpend
                  ? 'Harcamadım'
                  : fmt(activePoint.amount)}
              </Text>
              {activePoint.limit > 0
                ? ` / Limit ${fmt(activePoint.limit)}`
                : ''}
            </Text>
          ) : null}
        </View>

        <View style={styles.rangeSwitch}>
          <Pressable
            style={[styles.rangeBtn, range === '14d' && styles.rangeBtnActive]}
            onPress={() => setRange('14d')}
          >
            <Text
              style={[
                styles.rangeBtnText,
                range === '14d' && styles.rangeBtnTextActive,
              ]}
            >
              14G
            </Text>
          </Pressable>
          <Pressable
            style={[styles.rangeBtn, range === 'month' && styles.rangeBtnActive]}
            onPress={() => setRange('month')}
          >
            <Text
              style={[
                styles.rangeBtnText,
                range === 'month' && styles.rangeBtnTextActive,
              ]}
            >
              Ay
            </Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.chartStage}>
        {limitLineBottomPct > 0 ? (
          <View
            pointerEvents="none"
            style={[styles.limitLine, { bottom: `${limitLineBottomPct}%` }]}
          />
        ) : null}

        <ScrollView
          ref={scrollRef}
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={[
            styles.barsRow,
            points.length <= 15 && { justifyContent: 'space-between' },
          ]}
        >
          {points.map((pt) => {
            const isSelected = activePoint?.dateKey === pt.dateKey;
            const heightPct =
              pt.amount > 0 ? Math.max(8, Math.min(100, (pt.amount / maxVal) * 100)) : 0;
            const barColor = pt.isOverLimit
              ? COLORS.red
              : pt.isUnderLimit
              ? COLORS.green
              : COLORS.border;

            return (
              <Pressable
                key={pt.dateKey}
                style={[styles.barCol, isSelected && styles.barColSelected]}
                onPress={() => setSelectedKey(pt.dateKey)}
                accessibilityRole="button"
                accessibilityLabel={`${pt.day}. gün harcaması`}
              >
                <View style={styles.barTrack}>
                  {pt.amount > 0 ? (
                    <View
                      style={[
                        styles.barFill,
                        {
                          height: `${heightPct}%`,
                          backgroundColor: barColor,
                          opacity: isSelected ? 1 : 0.82,
                        },
                      ]}
                    />
                  ) : pt.isNoSpend ? (
                    <View style={[styles.noSpendDot, { backgroundColor: COLORS.noSpend }]} />
                  ) : (
                    <View style={styles.emptyTick} />
                  )}
                </View>
                <Text
                  style={[
                    styles.dayLabel,
                    isSelected && { color: COLORS.text, fontWeight: '700' },
                    pt.isFuture && { opacity: 0.45 },
                  ]}
                >
                  {pt.day}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      <View style={styles.legendRow}>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: COLORS.noSpend }]} />
          <Text style={styles.legendText}>Harcamasız</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: COLORS.green }]} />
          <Text style={styles.legendText}>Limit Altı</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: COLORS.red }]} />
          <Text style={styles.legendText}>Limit Aşımı</Text>
        </View>
      </View>
    </View>
  );
}

const createStyles = (COLORS: ThemeColors) =>
  StyleSheet.create({
    flexShrink1: {
      flex: 1,
      minWidth: 0,
    },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: 10,
      marginBottom: 14,
    },
    tooltipText: {
      fontFamily: FONT_FAMILY,
      fontSize: 12,
      fontWeight: '500',
      color: COLORS.subtext,
      marginTop: 3,
      fontVariant: ['tabular-nums'],
    },
    rangeSwitch: {
      flexDirection: 'row',
      backgroundColor: COLORS.neutralSoft,
      borderRadius: 999,
      padding: 3,
      gap: 2,
      flexShrink: 0,
    },
    rangeBtn: {
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 999,
    },
    rangeBtnActive: {
      backgroundColor: COLORS.ctaBg,
    },
    rangeBtnText: {
      fontFamily: FONT_FAMILY,
      fontSize: 11.5,
      fontWeight: '600',
      color: COLORS.subtext,
    },
    rangeBtnTextActive: {
      color: COLORS.ctaText,
      fontWeight: '700',
    },
    chartStage: {
      height: 138,
      position: 'relative',
      justifyContent: 'flex-end',
    },
    limitLine: {
      position: 'absolute',
      left: 0,
      right: 0,
      borderTopWidth: 1,
      borderStyle: 'dashed',
      borderColor: COLORS.primary,
      opacity: 0.45,
      zIndex: 1,
    },
    barsRow: {
      alignItems: 'flex-end',
      gap: 6,
      paddingHorizontal: 2,
      minWidth: '100%',
    },
    barCol: {
      width: 24,
      alignItems: 'center',
      paddingVertical: 4,
      borderRadius: 10,
    },
    barColSelected: {
      backgroundColor: COLORS.primarySoft,
    },
    barTrack: {
      height: 104,
      width: 12,
      justifyContent: 'flex-end',
      alignItems: 'center',
    },
    barFill: {
      width: 10,
      borderRadius: 999,
    },
    noSpendDot: {
      width: 7,
      height: 7,
      borderRadius: 3.5,
      marginBottom: 2,
    },
    emptyTick: {
      width: 8,
      height: 3,
      borderRadius: 1.5,
      backgroundColor: COLORS.border,
    },
    dayLabel: {
      fontFamily: FONT_FAMILY,
      fontSize: 10.5,
      fontWeight: '500',
      color: COLORS.subtext,
      marginTop: 5,
      fontVariant: ['tabular-nums'],
    },
    legendRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
      marginTop: 10,
    },
    legendItem: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
    },
    legendDot: {
      width: 7,
      height: 7,
      borderRadius: 3.5,
    },
    legendText: {
      fontFamily: FONT_FAMILY,
      fontSize: 11,
      fontWeight: '500',
      color: COLORS.subtext,
    },
  });

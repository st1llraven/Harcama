import { Alert, Platform } from 'react-native';
import { MonthData } from '../types/budget';

const MONTH_NAMES_TR = [
  'Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran',
  'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık',
];

export const WEEKDAYS_TR = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];

export function createId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

export function getTodayDateKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
}

export function getCurrentMonthKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}`;
}

export function parseMonthKey(monthKey: string): { year: number; month: number } {
  const [yStr, mStr] = monthKey.split('-');
  const year = Number(yStr) || new Date().getFullYear();
  const month = Number(mStr) || new Date().getMonth() + 1;
  return { year, month };
}

export function shiftMonthKey(monthKey: string, delta: number): string {
  const { year, month } = parseMonthKey(monthKey);
  const shifted = new Date(year, month - 1 + delta, 1);
  return `${shifted.getFullYear()}-${pad2(shifted.getMonth() + 1)}`;
}

export function getDaysInMonth(monthKey: string): number {
  const { year, month } = parseMonthKey(monthKey);
  return new Date(year, month, 0).getDate();
}

export function formatMonthLabel(monthKey: string): string {
  const { year, month } = parseMonthKey(monthKey);
  return `${MONTH_NAMES_TR[month - 1] ?? 'Ay'} ${year}`;
}

export function formatDateLabel(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return dateKey;
  return `${d} ${MONTH_NAMES_TR[m - 1] ?? ''} ${y}`;
}

export function parseAmount(raw: string): number | null {
  const cleaned = raw.replace(/[₺\s]/g, '').trim();
  if (!cleaned) return null;

  let normalized = cleaned;
  const hasComma = normalized.includes(',');
  const hasDot = normalized.includes('.');

  if (hasComma && hasDot) {
    if (normalized.lastIndexOf(',') > normalized.lastIndexOf('.')) {
      normalized = normalized.replace(/\./g, '').replace(',', '.');
    } else {
      normalized = normalized.replace(/,/g, '');
    }
  } else if (hasComma) {
    normalized = normalized.replace(',', '.');
  }

  const parsed = Number(normalized);
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return Math.round(parsed * 100) / 100;
}

export function parseDayOfMonth(raw: string): number | null {
  const cleaned = raw.trim();
  if (!/^\d+$/.test(cleaned)) return null;
  const num = Number(cleaned);
  if (num < 1 || num > 31) return null;
  return num;
}

export function formatTRY(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  const isNeg = safe < 0;
  const abs = Math.abs(Math.round(safe * 100) / 100);
  const [intPart, decPart] = abs.toFixed(2).split('.');
  const withDots = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const formatted = decPart === '00' ? withDots : `${withDots},${decPart}`;
  return `${isNeg ? '-' : ''}${formatted} ₺`;
}

export function formatCompactTRY(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 100000) return `${Math.round(abs / 1000)}B`;
  if (abs >= 10000) return `${(abs / 1000).toFixed(0)}B`;
  if (abs >= 1000) return `${(abs / 1000).toFixed(1).replace('.', ',')}B`;
  return `${Math.round(abs)}`;
}

export interface CalendarCell {
  key: string;
  day: number | null;
  dateKey: string | null;
}

export function buildCalendarCells(monthKey: string): CalendarCell[] {
  const { year, month } = parseMonthKey(monthKey);
  const daysInMonth = getDaysInMonth(monthKey);
  const firstJsDay = new Date(year, month - 1, 1).getDay(); // 0=Paz..6=Cmt
  const leadingEmpty = (firstJsDay + 6) % 7; // 0=Pzt..6=Paz

  const cells: CalendarCell[] = [];
  for (let i = 0; i < leadingEmpty; i++) {
    cells.push({ key: `empty-start-${i}`, day: null, dateKey: null });
  }
  for (let day = 1; day <= daysInMonth; day++) {
    const dateKey = `${monthKey}-${pad2(day)}`;
    cells.push({ key: dateKey, day, dateKey });
  }
  while (cells.length % 7 !== 0) {
    cells.push({ key: `empty-end-${cells.length}`, day: null, dateKey: null });
  }
  return cells;
}

export interface MonthMetrics {
  daysInMonth: number;
  totalIncome: number;
  totalSubscriptions: number;
  totalDailyExpenses: number;
  remainingBalance: number;
  grossDailyLimit: number;
  netDailyLimit: number;
  referenceDailyLimit: number;
  monthRelation: 'past' | 'current' | 'future';
  remainingDays: number;
  spentToday: number;
  dynamicDailyLimit: number;
  remainingForToday: number;
}

export function calculateMonthMetrics(month: MonthData): MonthMetrics {
  const daysInMonth = getDaysInMonth(month.monthKey);
  const totalIncome = month.incomes
    .filter((item) => item.isConfirmed !== false)
    .reduce((sum, item) => sum + item.amount, 0);
  const totalSubscriptions = month.subscriptions
    .filter((sub) => sub.isActive && sub.isCharged !== false)
    .reduce((sum, sub) => sum + sub.amount, 0);
  const totalDailyExpenses = Object.values(month.dailyExpenses).reduce(
    (sum, entry) => sum + (entry?.amount || 0),
    0
  );

  const netPool = totalIncome - totalSubscriptions;
  const remainingBalance = netPool - totalDailyExpenses;
  const grossDailyLimit = totalIncome / daysInMonth;
  const netDailyLimit = netPool / daysInMonth;
  const referenceDailyLimit = netDailyLimit > 0 ? netDailyLimit : grossDailyLimit;

  const currentMonthKey = getCurrentMonthKey();
  const todayKey = getTodayDateKey();
  const monthRelation: 'past' | 'current' | 'future' =
    month.monthKey === currentMonthKey
      ? 'current'
      : month.monthKey < currentMonthKey
      ? 'past'
      : 'future';

  const spentToday =
    monthRelation === 'current' ? month.dailyExpenses[todayKey]?.amount ?? 0 : 0;

  let remainingDays = 0;
  let dynamicDailyLimit = 0;
  let remainingForToday = 0;

  if (monthRelation === 'current') {
    const todayDay = new Date().getDate();
    remainingDays = Math.max(1, daysInMonth - todayDay + 1);
    const poolStartOfToday = netPool - (totalDailyExpenses - spentToday);
    dynamicDailyLimit = poolStartOfToday / remainingDays;
    remainingForToday = dynamicDailyLimit - spentToday;
  } else if (monthRelation === 'future') {
    remainingDays = daysInMonth;
    dynamicDailyLimit = netDailyLimit;
    remainingForToday = netDailyLimit;
  } else {
    remainingDays = 0;
    dynamicDailyLimit = remainingBalance;
    remainingForToday = 0;
  }

  return {
    daysInMonth,
    totalIncome,
    totalSubscriptions,
    totalDailyExpenses,
    remainingBalance,
    grossDailyLimit,
    netDailyLimit,
    referenceDailyLimit,
    monthRelation,
    remainingDays,
    spentToday,
    dynamicDailyLimit,
    remainingForToday,
  };
}

export function confirmAction(title: string, message: string, onConfirm: () => void): void {
  if (Platform.OS === 'web') {
    const ok = typeof window !== 'undefined' ? window.confirm(`${title}\n\n${message}`) : true;
    if (ok) onConfirm();
    return;
  }
  Alert.alert(title, message, [
    { text: 'Vazgeç', style: 'cancel' },
    { text: 'Sil', style: 'destructive', onPress: onConfirm },
  ]);
}
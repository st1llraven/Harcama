import { Alert, Platform } from 'react-native';
import {
  AppState,
  CardInstallmentItem,
  CardItem,
  MonthData,
  SubscriptionItem,
} from '../types/budget';

const MONTH_NAMES_TR = [
  'Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran',
  'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık',
];

export const WEEKDAYS_TR = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];
export const DEFAULT_LOW_BALANCE_LIMIT_TRY = 4000;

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

export function getMonthSpanDiff(startMonthKey: string, endMonthKey: string): number {
  const start = parseMonthKey(startMonthKey);
  const end = parseMonthKey(endMonthKey);
  return (end.year - start.year) * 12 + (end.month - start.month);
}

export function isDurationActiveInMonth(
  item: {
    startMonthKey?: string;
    durationMonths?: number;
    expiresAtMonthKey?: string;
  },
  targetMonthKey: string
): boolean {
  const startKey = item.startMonthKey || targetMonthKey;
  const elapsed = getMonthSpanDiff(startKey, targetMonthKey);
  if (elapsed < 0) return false;

  if (item.expiresAtMonthKey) {
    return targetMonthKey <= item.expiresAtMonthKey;
  }

  if (typeof item.durationMonths === 'number' && item.durationMonths > 0) {
    return elapsed < Math.floor(item.durationMonths);
  }

  return true;
}

export function getRemainingDurationMonths(
  item: {
    startMonthKey?: string;
    durationMonths?: number;
    expiresAtMonthKey?: string;
  },
  targetMonthKey: string
): number | undefined {
  if (item.expiresAtMonthKey) {
    return Math.max(0, getMonthSpanDiff(targetMonthKey, item.expiresAtMonthKey) + 1);
  }
  if (typeof item.durationMonths === 'number' && item.durationMonths > 0) {
    const startKey = item.startMonthKey || targetMonthKey;
    const elapsed = getMonthSpanDiff(startKey, targetMonthKey);
    return Math.max(0, Math.floor(item.durationMonths) - elapsed);
  }
  return undefined;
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
    .filter(
      (item) =>
        item.isConfirmed !== false && isDurationActiveInMonth(item, month.monthKey)
    )
    .reduce((sum, item) => sum + item.amount, 0);
  const totalSubscriptions = month.subscriptions
    .filter(
      (sub) =>
        sub.isActive &&
        sub.isCharged !== false &&
        isDurationActiveInMonth(sub, month.monthKey)
    )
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

export function getBankAccounts(cards: CardItem[]): CardItem[] {
  return (cards ?? []).filter((c) => c.kind !== 'credit');
}

export function getTotalBankBalance(cards: CardItem[]): number {
  return getBankAccounts(cards).reduce(
    (sum, c) => sum + (Number.isFinite(c.balance) ? c.balance : 0),
    0
  );
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function dateKeyFromDate(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function addDaysToDateKey(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  return dateKeyFromDate(new Date(y, m - 1, d + days));
}

export function diffDays(fromKey: string, toKey: string): number {
  const [y1, m1, d1] = fromKey.split('-').map(Number);
  const [y2, m2, d2] = toKey.split('-').map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
}

/**
 * Taksit modeli: remainingCount = henüz borca işlenmemiş taksit adedi.
 * isCurrentMonthCharged = içinde bulunulan ayın taksiti borca işlendi mi.
 */
export function isInstallmentDueInMonth(
  ins: CardInstallmentItem,
  monthKey: string,
  currentMonthKey: string = getCurrentMonthKey()
): boolean {
  if (ins.startMonthKey && monthKey < ins.startMonthKey) return false;
  if (ins.endMonthKey && monthKey > ins.endMonthKey) return false;
  if (monthKey < currentMonthKey) return true;
  const remaining = Math.max(0, ins.remainingCount ?? 0);
  if (monthKey === currentMonthKey) return ins.isCurrentMonthCharged || remaining > 0;
  const k = getMonthSpanDiff(currentMonthKey, monthKey);
  return k <= remaining - (ins.isCurrentMonthCharged ? 0 : 1);
}

export interface ScheduledPayment {
  id: string;
  title: string;
  kindLabel: 'Abonelik' | 'Taksit';
  dateKey: string;
  daysLeft: number;
  amount: number;
}

// Ay verisi henüz oluşturulmamışsa son bilinen aydaki abonelikler projekte edilir.
function getSubscriptionsForMonth(
  state: AppState,
  monthKey: string
): { subs: SubscriptionItem[]; projected: boolean } {
  const existing = state.months?.[monthKey];
  if (existing) return { subs: existing.subscriptions ?? [], projected: false };
  const earlier = Object.keys(state.months ?? {})
    .filter((k) => k < monthKey)
    .sort();
  for (let i = earlier.length - 1; i >= 0; i--) {
    const m = state.months[earlier[i]];
    if (m?.subscriptions?.length) return { subs: m.subscriptions, projected: true };
  }
  return { subs: [], projected: false };
}

/** Verilen tarih aralığındaki (dahil) ödenmemiş abonelik ve borca işlenmemiş taksitler. */
export function collectScheduledPayments(
  state: AppState,
  fromDateKey: string,
  toDateKey: string,
  todayKey: string = getTodayDateKey()
): ScheduledPayment[] {
  if (toDateKey < fromDateKey) return [];
  const currentMonthKey = todayKey.slice(0, 7);
  const endMonth = toDateKey.slice(0, 7);
  const result: ScheduledPayment[] = [];

  let mKey = fromDateKey.slice(0, 7);
  let guard = 0;
  while (mKey <= endMonth && guard < 24) {
    guard++;
    const maxDay = getDaysInMonth(mKey);
    const inRange = (dateKey: string) => dateKey >= fromDateKey && dateKey <= toDateKey;

    const { subs, projected } = getSubscriptionsForMonth(state, mKey);
    for (const sub of subs) {
      if (sub.isActive === false) continue;
      if (!isDurationActiveInMonth(sub, mKey)) continue;
      if (!projected && sub.isCharged !== false) continue;
      const day = Math.min(Math.max(1, sub.billingDay || 1), maxDay);
      const dateKey = `${mKey}-${pad2(day)}`;
      if (!inRange(dateKey)) continue;
      result.push({
        id: `sub-${mKey}-${sub.id}`,
        title: sub.name,
        kindLabel: 'Abonelik',
        dateKey,
        daysLeft: diffDays(todayKey, dateKey),
        amount: sub.amount,
      });
    }

    if (mKey >= currentMonthKey) {
      for (const card of state.cards ?? []) {
        if (card.kind !== 'credit') continue;
        for (const ins of card.installments ?? []) {
          if (!isInstallmentDueInMonth(ins, mKey, currentMonthKey)) continue;
          if (mKey === currentMonthKey && ins.isCurrentMonthCharged) continue;
          const day = Math.min(Math.max(1, ins.billingDay || 1), maxDay);
          const dateKey = `${mKey}-${pad2(day)}`;
          if (!inRange(dateKey)) continue;
          result.push({
            id: `ins-${mKey}-${card.id}-${ins.id}`,
            title: `${ins.title} (${card.name})`,
            kindLabel: 'Taksit',
            dateKey,
            daysLeft: diffDays(todayKey, dateKey),
            amount: ins.monthlyAmount,
          });
        }
      }
    }

    mKey = shiftMonthKey(mKey, 1);
  }

  return result.sort((a, b) => a.dateKey.localeCompare(b.dateKey));
}

export interface DailySpendableResult {
  targetDay: number;
  targetMonthKey: string;
  targetDateKey: string;
  daysRemaining: number;
  bankBalance: number;
  startOfDayBankBalance: number;
  committedPayments: number;
  committedItems: ScheduledPayment[];
  netSpendable: number;
  dailyLimit: number;
  todayExpenses: number;
  todayChargedSubs: number;
  todayOutflow: number;
  spentPct: number;
  remainingToday: number;
  isOverLimit: boolean;
}

/**
 * Hedef güne kadar günlük harcanabilir limit.
 * - Güncel banka bakiyesi baz alınır (henüz yatmamış gelirler dahil edilmez).
 * - Bugün bankadan düşülen harcama/abonelikler geri eklenerek gün başı bakiyesi bulunur;
 *   böylece gün içinde harcadıkça limit küçülmez, oran doğru hesaplanır.
 * - Ay başından hedef güne kadar ödenmemiş abonelik + taksitler kesin ödeme olarak düşülür.
 */
export function calculateDailySpendable(
  state: AppState,
  now: Date = new Date()
): DailySpendableResult {
  const todayKey = dateKeyFromDate(now);
  const currentMonthKey = todayKey.slice(0, 7);
  const currentDay = now.getDate();

  const rawTarget = Math.min(
    31,
    Math.max(1, Math.floor(state.dailySpendableConfig?.targetDay ?? 1))
  );
  const targetMonthKey =
    rawTarget >= currentDay ? currentMonthKey : shiftMonthKey(currentMonthKey, 1);
  const targetDay = Math.min(rawTarget, getDaysInMonth(targetMonthKey));
  const targetDateKey = `${targetMonthKey}-${pad2(targetDay)}`;
  const daysRemaining = Math.max(1, diffDays(todayKey, targetDateKey) + 1);

  const bankCards = getBankAccounts(state.cards ?? []);
  const bankIds = new Set(bankCards.map((c) => c.id));
  const bankBalance = round2(getTotalBankBalance(state.cards ?? []));

  const curMonth = state.months?.[currentMonthKey];
  const todayEntry = curMonth?.dailyExpenses?.[todayKey];
  const todayItems =
    todayEntry?.items && todayEntry.items.length > 0
      ? todayEntry.items
      : todayEntry && todayEntry.amount > 0
      ? [
          {
            amount: todayEntry.amount,
            appliedCardId: todayEntry.appliedCardId,
            appliedAmount: todayEntry.appliedAmount,
          },
        ]
      : [];
  const todayExpenses = round2(todayItems.reduce((s, it) => s + (it.amount || 0), 0));
  const expenseAddBack = todayItems.reduce(
    (s, it) =>
      it.appliedCardId && bankIds.has(it.appliedCardId)
        ? s + (it.appliedAmount ?? it.amount ?? 0)
        : s,
    0
  );

  const maxDay = getDaysInMonth(currentMonthKey);
  const chargedSubsToday = (curMonth?.subscriptions ?? []).filter(
    (s) =>
      s.isActive !== false &&
      s.isCharged !== false &&
      isDurationActiveInMonth(s, currentMonthKey) &&
      Math.min(s.billingDay || 1, maxDay) === currentDay
  );
  const todayChargedSubs = round2(chargedSubsToday.reduce((s, x) => s + x.amount, 0));
  const subsAddBack = chargedSubsToday.reduce(
    (s, x) =>
      x.appliedSourceType === 'debit' && x.appliedCardId && bankIds.has(x.appliedCardId)
        ? s + (x.appliedAmount ?? 0)
        : s,
    0
  );

  const startOfDayBankBalance = round2(bankBalance + expenseAddBack + subsAddBack);
  const committedItems = collectScheduledPayments(
    state,
    `${currentMonthKey}-01`,
    targetDateKey,
    todayKey
  );
  const committedPayments = round2(committedItems.reduce((s, x) => s + x.amount, 0));
  const netSpendable = round2(startOfDayBankBalance - committedPayments);
  const dailyLimit = round2(Math.max(0, netSpendable) / daysRemaining);
  const todayOutflow = round2(todayExpenses + todayChargedSubs);
  const spentPct =
    dailyLimit > 0
      ? Math.round((todayOutflow / dailyLimit) * 100)
      : todayOutflow > 0
      ? 100
      : 0;

  return {
    targetDay,
    targetMonthKey,
    targetDateKey,
    daysRemaining,
    bankBalance,
    startOfDayBankBalance,
    committedPayments,
    committedItems,
    netSpendable,
    dailyLimit,
    todayExpenses,
    todayChargedSubs,
    todayOutflow,
    spentPct,
    remainingToday: round2(dailyLimit - todayOutflow),
    isOverLimit: todayOutflow > 0 && todayOutflow > dailyLimit,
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

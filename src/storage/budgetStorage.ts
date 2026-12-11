import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  AppState,
  CardInstallmentItem,
  CardItem,
  DailyExpenseEntry,
  ExpenseCategoryType,
  ExpenseDetailItem,
  IncomeItem,
  MonthData,
  SubscriptionItem,
  SubscriptionSourceType,
} from '../types/budget';
import {
  createId,
  getCurrentMonthKey,
  getTodayDateKey,
  shiftMonthKey,
} from '../utils/budgetUtils';

const STORAGE_KEY = 'harcama_budget_app_v1';
export const DEFAULT_LOW_BALANCE_THRESHOLD = 4000;

const VALID_CATEGORIES: ExpenseCategoryType[] = [
  'Yemek',
  'Market',
  'Ulaşım',
  'Alışveriş',
  'Faturalar',
  'Eğlence',
  'Sağlık',
  'Diğer',
];

function normalizeCategory(cat?: string): ExpenseCategoryType {
  if (cat && (VALID_CATEGORIES as string[]).includes(cat)) {
    return cat as ExpenseCategoryType;
  }
  return 'Diğer';
}

function monthDiff(startMonthKey: string, targetMonthKey: string): number {
  const [sy, sm] = startMonthKey.split('-').map(Number);
  const [ty, tm] = targetMonthKey.split('-').map(Number);
  if (!sy || !sm || !ty || !tm) return 0;
  return (ty - sy) * 12 + (tm - sm);
}

function getEffectiveDurationMonths(item: {
  durationMonths?: number;
  remainingMonths?: number;
  startMonthKey?: string;
  expiresAtMonthKey?: string;
}): number | undefined {
  if (typeof item.expiresAtMonthKey === 'string' && item.expiresAtMonthKey.length >= 7) {
    const startKey = item.startMonthKey || getCurrentMonthKey();
    const span = monthDiff(startKey, item.expiresAtMonthKey) + 1;
    return span > 0 ? span : 1;
  }
  if (typeof item.durationMonths === 'number' && Number.isFinite(item.durationMonths)) {
    return item.durationMonths > 0 ? Math.floor(item.durationMonths) : undefined;
  }
  if (typeof item.remainingMonths === 'number' && Number.isFinite(item.remainingMonths)) {
    return item.remainingMonths > 0 ? Math.floor(item.remainingMonths) : undefined;
  }
  return undefined;
}

export function isItemActiveForMonth(
  item: {
    startMonthKey?: string;
    durationMonths?: number;
    remainingMonths?: number;
    expiresAtMonthKey?: string;
  },
  targetMonthKey: string
): boolean {
  const startKey = item.startMonthKey || targetMonthKey;
  const elapsed = monthDiff(startKey, targetMonthKey);
  if (elapsed < 0) return false;

  if (item.expiresAtMonthKey) {
    return targetMonthKey <= item.expiresAtMonthKey;
  }

  const duration = getEffectiveDurationMonths(item);
  if (typeof duration === 'number' && duration > 0) {
    return elapsed < duration;
  }

  return true;
}

export function getRemainingDurationForMonth(
  item: {
    startMonthKey?: string;
    durationMonths?: number;
    remainingMonths?: number;
    expiresAtMonthKey?: string;
  },
  targetMonthKey: string
): number | undefined {
  if (item.expiresAtMonthKey) {
    const rem = monthDiff(targetMonthKey, item.expiresAtMonthKey) + 1;
    return Math.max(0, rem);
  }
  const duration = getEffectiveDurationMonths(item);
  if (typeof duration !== 'number' || duration <= 0) return undefined;
  const startKey = item.startMonthKey || targetMonthKey;
  const elapsed = monthDiff(startKey, targetMonthKey);
  return Math.max(0, duration - elapsed);
}

export function createEmptyMonth(monthKey: string): MonthData {
  return {
    monthKey,
    incomes: [],
    subscriptions: [],
    dailyExpenses: {},
    dailyBalances: {},
    cardSnapshots: {},
    paidDebtAmount: 0,
  };
}

function normalizeIncome(item: Partial<IncomeItem>): IncomeItem {
  const currentKey = getCurrentMonthKey();
  const isRecurring = item.isRecurring ?? true;
  const isConfirmed = item.isConfirmed ?? true;
  const startMonthKey = item.startMonthKey || currentKey;
  const durationMonths = getEffectiveDurationMonths({ ...item, startMonthKey });
  const expiresAtMonthKey =
    item.expiresAtMonthKey ||
    (durationMonths && durationMonths > 0
      ? shiftMonthKey(startMonthKey, durationMonths - 1)
      : undefined);

  return {
    id: item.id || createId(),
    name: item.name || 'Gelir',
    amount:
      typeof item.amount === 'number' && Number.isFinite(item.amount) ? item.amount : 0,
    payDay:
      typeof item.payDay === 'number' && item.payDay >= 1 && item.payDay <= 31
        ? item.payDay
        : 1,
    isRecurring,
    isConfirmed,
    confirmedAt: isConfirmed ? item.confirmedAt || new Date(0).toISOString() : undefined,
    cardId: item.cardId,
    appliedCardId: item.appliedCardId,
    appliedAmount: typeof item.appliedAmount === 'number' ? item.appliedAmount : 0,
    startMonthKey,
    durationMonths,
    remainingMonths:
      typeof durationMonths === 'number'
        ? getRemainingDurationForMonth({ startMonthKey, durationMonths }, currentKey)
        : item.remainingMonths,
    expiresAtMonthKey,
  };
}

function normalizeSubscription(sub: Partial<SubscriptionItem>): SubscriptionItem {
  const currentKey = getCurrentMonthKey();
  const inferredSource: SubscriptionSourceType =
    sub.sourceType === 'none' || sub.sourceType === 'debit' || sub.sourceType === 'credit'
      ? sub.sourceType
      : sub.cardId
      ? 'debit'
      : 'none';
  const isCharged = sub.isCharged ?? true;
  const startMonthKey = sub.startMonthKey || currentKey;
  const durationMonths = getEffectiveDurationMonths({ ...sub, startMonthKey });
  const expiresAtMonthKey =
    sub.expiresAtMonthKey ||
    (durationMonths && durationMonths > 0
      ? shiftMonthKey(startMonthKey, durationMonths - 1)
      : undefined);

  return {
    id: sub.id || createId(),
    name: sub.name || 'Abonelik',
    amount:
      typeof sub.amount === 'number' && Number.isFinite(sub.amount) ? sub.amount : 0,
    billingDay:
      typeof sub.billingDay === 'number' && sub.billingDay >= 1 && sub.billingDay <= 31
        ? sub.billingDay
        : 1,
    isActive: sub.isActive ?? true,
    isCharged,
    chargedAt: isCharged ? sub.chargedAt || new Date(0).toISOString() : undefined,
    paymentTiming: sub.paymentTiming ?? 'on_due_date',
    sourceType: inferredSource,
    cardId: sub.cardId,
    appliedSourceType: sub.appliedSourceType,
    appliedCardId: sub.appliedCardId,
    appliedAmount: typeof sub.appliedAmount === 'number' ? sub.appliedAmount : 0,
    startMonthKey,
    durationMonths,
    remainingMonths:
      typeof durationMonths === 'number'
        ? getRemainingDurationForMonth({ startMonthKey, durationMonths }, currentKey)
        : sub.remainingMonths,
    expiresAtMonthKey,
  };
}

export function normalizeExpenseEntry(entry: DailyExpenseEntry): DailyExpenseEntry {
  const rawItems: ExpenseDetailItem[] =
    Array.isArray(entry.items) && entry.items.length > 0
      ? entry.items.map((it) => ({
          id: it.id || createId(),
          amount:
            typeof it.amount === 'number' && Number.isFinite(it.amount) ? it.amount : 0,
          category: normalizeCategory(it.category),
          note: it.note,
          cardId: it.cardId,
          appliedCardId: it.appliedCardId,
          appliedAmount: typeof it.appliedAmount === 'number' ? it.appliedAmount : 0,
          createdAt: it.createdAt || new Date(0).toISOString(),
        }))
      : entry.amount > 0
      ? [
          {
            id: createId(),
            amount: entry.amount,
            category: 'Diğer',
            note: entry.note,
            cardId: entry.cardId,
            appliedCardId: entry.appliedCardId,
            appliedAmount: entry.appliedAmount,
            createdAt: new Date(0).toISOString(),
          },
        ]
      : [];

  const totalAmount =
    Math.round(rawItems.reduce((sum, it) => sum + it.amount, 0) * 100) / 100;

  return {
    amount: totalAmount,
    note: entry.note,
    cardId: entry.cardId,
    appliedCardId: entry.appliedCardId,
    appliedAmount: totalAmount,
    items: rawItems,
  };
}

function normalizeDailyExpenses(
  raw: Record<string, DailyExpenseEntry> | undefined
): Record<string, DailyExpenseEntry> {
  if (!raw || typeof raw !== 'object') return {};
  const result: Record<string, DailyExpenseEntry> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (!v || typeof v.amount !== 'number') continue;
    const normalized = normalizeExpenseEntry(v);
    if (normalized.amount > 0) {
      result[k] = normalized;
    }
  }
  return result;
}

function normalizeInstallment(inst: Partial<CardInstallmentItem>): CardInstallmentItem {
  const currentMonth = getCurrentMonthKey();
  const count =
    typeof inst.installmentCount === 'number' && inst.installmentCount >= 1
      ? Math.floor(inst.installmentCount)
      : 1;
  const totalAmount =
    typeof inst.totalAmount === 'number' && Number.isFinite(inst.totalAmount)
      ? inst.totalAmount
      : 0;
  const monthlyAmount =
    typeof inst.monthlyAmount === 'number' &&
    Number.isFinite(inst.monthlyAmount) &&
    inst.monthlyAmount > 0
      ? inst.monthlyAmount
      : Math.round((totalAmount / count) * 100) / 100;
  const remainingCount =
    typeof inst.remainingCount === 'number' && inst.remainingCount >= 0
      ? Math.min(count, Math.floor(inst.remainingCount))
      : count;
  const remainingAmount =
    typeof inst.remainingAmount === 'number' && Number.isFinite(inst.remainingAmount)
      ? inst.remainingAmount
      : Math.round(monthlyAmount * remainingCount * 100) / 100;

  const startMonthKey = inst.startMonthKey || currentMonth;
  const computedEndMonth = shiftMonthKey(startMonthKey, Math.max(0, count - 1));

  return {
    id: inst.id || createId(),
    title: inst.title || 'Taksitli Harcama',
    totalAmount,
    installmentCount: count,
    remainingCount,
    monthlyAmount,
    remainingAmount,
    billingDay:
      typeof inst.billingDay === 'number' && inst.billingDay >= 1 && inst.billingDay <= 31
        ? inst.billingDay
        : 1,
    startMonthKey,
    endMonthKey: inst.endMonthKey || computedEndMonth,
    lastProcessedMonthKey: inst.lastProcessedMonthKey || startMonthKey,
    isCurrentMonthCharged: inst.isCurrentMonthCharged ?? true,
    chargedAt: inst.chargedAt || new Date(0).toISOString(),
    appliedLimitBlock:
      typeof inst.appliedLimitBlock === 'number' ? inst.appliedLimitBlock : 0,
    appliedCurrentMonthDebt:
      typeof inst.appliedCurrentMonthDebt === 'number' ? inst.appliedCurrentMonthDebt : 0,
  };
}

function normalizeCard(card: Partial<CardItem>): CardItem {
  const kind =
    card.kind === 'credit' || card.kind === 'debit'
      ? card.kind
      : (card.limit ?? 0) > 0
      ? 'credit'
      : 'debit';
  const balance =
    typeof card.balance === 'number' && Number.isFinite(card.balance) ? card.balance : 0;
  const limit =
    typeof card.limit === 'number' && Number.isFinite(card.limit) ? card.limit : 0;
  const limitMode = card.limitMode === 'manual' ? 'manual' : 'auto';
  const availableLimit =
    typeof card.availableLimit === 'number' && Number.isFinite(card.availableLimit)
      ? card.availableLimit
      : Math.max(0, limit - balance);

  return {
    id: card.id || createId(),
    name: card.name || 'Kart',
    kind,
    balance,
    paidDebtTotal:
      typeof card.paidDebtTotal === 'number' && Number.isFinite(card.paidDebtTotal)
        ? card.paidDebtTotal
        : 0,
    limit,
    limitMode,
    availableLimit,
    installments: Array.isArray(card.installments)
      ? card.installments.map(normalizeInstallment)
      : [],
  };
}

function normalizeMonth(monthKey: string, raw?: Partial<MonthData>): MonthData {
  return {
    monthKey,
    incomes: Array.isArray(raw?.incomes)
      ? raw.incomes.map((inc) =>
          normalizeIncome({ ...inc, startMonthKey: inc.startMonthKey || monthKey })
        )
      : [],
    subscriptions: Array.isArray(raw?.subscriptions)
      ? raw.subscriptions.map((sub) =>
          normalizeSubscription({ ...sub, startMonthKey: sub.startMonthKey || monthKey })
        )
      : [],
    dailyExpenses: normalizeDailyExpenses(raw?.dailyExpenses),
    dailyBalances:
      raw?.dailyBalances && typeof raw.dailyBalances === 'object' ? raw.dailyBalances : {},
    cardSnapshots:
      raw?.cardSnapshots && typeof raw.cardSnapshots === 'object' ? raw.cardSnapshots : {},
    paidDebtAmount:
      typeof raw?.paidDebtAmount === 'number' && Number.isFinite(raw.paidDebtAmount)
        ? raw.paidDebtAmount
        : 0,
    baselineAnchor: raw?.baselineAnchor,
    noSpendDays:
      raw?.noSpendDays && typeof raw.noSpendDays === 'object' ? raw.noSpendDays : {},
    dailyLimitSnapshots:
      raw?.dailyLimitSnapshots && typeof raw.dailyLimitSnapshots === 'object'
        ? raw.dailyLimitSnapshots
        : {},
    schoolMealDays:
      raw?.schoolMealDays && typeof raw.schoolMealDays === 'object'
        ? raw.schoolMealDays
        : {},
    reminderLogs:
      raw?.reminderLogs && typeof raw.reminderLogs === 'object'
        ? raw.reminderLogs
        : {},
  };
}

export function createInitialState(): AppState {
  const currentKey = getCurrentMonthKey();
  return {
    months: {
      [currentKey]: createEmptyMonth(currentKey),
    },
    cards: [],
    generalSavings: 0,
    savingsLogs: [],
    goals: [],
    history: [],
    lowBalanceThreshold: DEFAULT_LOW_BALANCE_THRESHOLD,
  };
}

export function ensureMonthExists(state: AppState, targetMonthKey: string): AppState {
  const existing = state.months[targetMonthKey];

  const allMonthKeys = Object.keys(state.months).sort();
  const earlierKeys = allMonthKeys.filter((k) => k < targetMonthKey);
  const candidateKeys = earlierKeys.length > 0 ? earlierKeys : allMonthKeys;

  let sourceSubs: SubscriptionItem[] = [];
  for (let i = candidateKeys.length - 1; i >= 0; i--) {
    const m = state.months[candidateKeys[i]];
    if (m && Array.isArray(m.subscriptions) && m.subscriptions.length > 0) {
      sourceSubs = m.subscriptions;
      break;
    }
  }

  const sourceMonth =
    earlierKeys.length > 0 ? state.months[earlierKeys[earlierKeys.length - 1]] : null;

  if (existing) {
    const normalizedExisting = normalizeMonth(targetMonthKey, existing);
    const activeSubs = sourceSubs.filter(
      (sub) => sub.isActive !== false && isItemActiveForMonth(sub, targetMonthKey)
    );
    const needsSubsBackfill =
      (!existing.subscriptions || existing.subscriptions.length === 0) &&
      activeSubs.length > 0;

    if (!needsSubsBackfill && existing.dailyBalances) {
      return {
        ...state,
        months: {
          ...state.months,
          [targetMonthKey]: normalizedExisting,
        },
      };
    }

    const backfilledSubs = needsSubsBackfill
      ? activeSubs.map((sub) => {
          const durationMonths = getEffectiveDurationMonths(sub);
          return normalizeSubscription({
            ...sub,
            id: createId(),
            isCharged: false,
            chargedAt: undefined,
            appliedSourceType: undefined,
            appliedCardId: undefined,
            appliedAmount: 0,
            remainingMonths:
              typeof durationMonths === 'number'
                ? getRemainingDurationForMonth(sub, targetMonthKey)
                : sub.remainingMonths,
          });
        })
      : normalizedExisting.subscriptions;

    return {
      ...state,
      months: {
        ...state.months,
        [targetMonthKey]: {
          ...normalizedExisting,
          subscriptions: backfilledSubs,
        },
      },
    };
  }

  const newMonth: MonthData = {
    monthKey: targetMonthKey,
    incomes: sourceMonth
      ? sourceMonth.incomes
          .filter((item) => item.isRecurring !== false && isItemActiveForMonth(item, targetMonthKey))
          .map((item) => {
            const durationMonths = getEffectiveDurationMonths(item);
            return normalizeIncome({
              ...item,
              id: createId(),
              isRecurring: true,
              isConfirmed: false,
              confirmedAt: undefined,
              appliedCardId: undefined,
              appliedAmount: 0,
              remainingMonths:
                typeof durationMonths === 'number'
                  ? getRemainingDurationForMonth(item, targetMonthKey)
                  : item.remainingMonths,
            });
          })
      : [],
    subscriptions: sourceSubs
      .filter((sub) => sub.isActive !== false && isItemActiveForMonth(sub, targetMonthKey))
      .map((sub) => {
        const durationMonths = getEffectiveDurationMonths(sub);
        return normalizeSubscription({
          ...sub,
          id: createId(),
          isCharged: false,
          chargedAt: undefined,
          appliedSourceType: undefined,
          appliedCardId: undefined,
          appliedAmount: 0,
          remainingMonths:
            typeof durationMonths === 'number'
              ? getRemainingDurationForMonth(sub, targetMonthKey)
              : sub.remainingMonths,
        });
      }),
    dailyExpenses: {},
    dailyBalances: {},
    cardSnapshots: {},
    paidDebtAmount: 0,
  };

  return {
    ...state,
    months: {
      ...state.months,
      [targetMonthKey]: newMonth,
    },
  };
}

export async function loadAppState(): Promise<AppState> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialState();
    return hydrateAppState(JSON.parse(raw) as Partial<AppState>);
  } catch {
    return createInitialState();
  }
}

export function hydrateAppState(parsed: Partial<AppState>): AppState {
  try {
    const currentKey = getCurrentMonthKey();
    const rawMonths =
      parsed && typeof parsed.months === 'object' && parsed.months !== null
        ? parsed.months
        : {};

    const normalizedMonths: Record<string, MonthData> = {};
    for (const [key, val] of Object.entries(rawMonths)) {
      normalizedMonths[key] = normalizeMonth(key, val);
    }

    const hydrated: AppState = {
      months: normalizedMonths,
      cards: Array.isArray(parsed.cards) ? parsed.cards.map(normalizeCard) : [],
      generalSavings:
        typeof parsed.generalSavings === 'number' ? parsed.generalSavings : 0,
      savingsLogs: Array.isArray(parsed.savingsLogs) ? parsed.savingsLogs : [],
      goals: Array.isArray(parsed.goals) ? parsed.goals : [],
      history: Array.isArray(parsed.history) ? parsed.history.slice(0, 25) : [],
      lowBalanceThreshold:
        typeof parsed.lowBalanceThreshold === 'number' &&
        Number.isFinite(parsed.lowBalanceThreshold) &&
        parsed.lowBalanceThreshold >= 0
          ? parsed.lowBalanceThreshold
          : DEFAULT_LOW_BALANCE_THRESHOLD,
      dailySpendableConfig:
        parsed.dailySpendableConfig &&
        typeof parsed.dailySpendableConfig.targetDay === 'number'
          ? parsed.dailySpendableConfig
          : undefined,
      lastUsedExpenseCardId:
        typeof parsed.lastUsedExpenseCardId === 'string'
          ? parsed.lastUsedExpenseCardId
          : undefined,
      lastUsedExpenseSourceType:
        parsed.lastUsedExpenseSourceType === 'credit' ||
        parsed.lastUsedExpenseSourceType === 'debit'
          ? parsed.lastUsedExpenseSourceType
          : undefined,
      themeMode:
        parsed.themeMode === 'light' ||
        parsed.themeMode === 'dark' ||
        parsed.themeMode === 'system'
          ? parsed.themeMode
          : undefined,
      notificationSettings:
        parsed.notificationSettings &&
        typeof parsed.notificationSettings === 'object'
          ? {
              ...parsed.notificationSettings,
              customReminders: Array.isArray(
                parsed.notificationSettings.customReminders
              )
                ? parsed.notificationSettings.customReminders
                : [],
            }
          : undefined,
      autoCountPastNoSpendDays: Boolean(parsed.autoCountPastNoSpendDays),
    };

    return ensureMonthExists(hydrated, currentKey);
  } catch {
    return createInitialState();
  }
}

export async function saveAppState(state: AppState): Promise<void> {
  try {
    const compact: AppState = {
      ...state,
      lowBalanceThreshold:
        typeof state.lowBalanceThreshold === 'number' &&
        Number.isFinite(state.lowBalanceThreshold) &&
        state.lowBalanceThreshold >= 0
          ? state.lowBalanceThreshold
          : DEFAULT_LOW_BALANCE_THRESHOLD,
      history: (state.history ?? []).slice(0, 25),
    };
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(compact));
  } catch (err) {
    console.warn('Veri kaydedilirken hata oluştu:', err);
  }
}

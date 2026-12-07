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
import { createId, getCurrentMonthKey, shiftMonthKey } from '../utils/budgetUtils';

const STORAGE_KEY = 'harcama_budget_app_v1';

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
  const isRecurring = item.isRecurring ?? true;
  const isConfirmed = item.isConfirmed ?? true;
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
  };
}

function normalizeSubscription(sub: Partial<SubscriptionItem>): SubscriptionItem {
  const inferredSource: SubscriptionSourceType =
    sub.sourceType === 'none' || sub.sourceType === 'debit' || sub.sourceType === 'credit'
      ? sub.sourceType
      : sub.cardId
      ? 'debit'
      : 'none';
  const isCharged = sub.isCharged ?? true;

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
    incomes: Array.isArray(raw?.incomes) ? raw.incomes.map(normalizeIncome) : [],
    subscriptions: Array.isArray(raw?.subscriptions)
      ? raw.subscriptions.map(normalizeSubscription)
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
    const needsSubsBackfill =
      (!existing.subscriptions || existing.subscriptions.length === 0) &&
      sourceSubs.length > 0;

    if (!needsSubsBackfill && existing.dailyBalances) {
      return state;
    }

    const normalizedExisting = normalizeMonth(targetMonthKey, existing);
    const backfilledSubs = needsSubsBackfill
      ? sourceSubs
          .filter((sub) => sub.isActive !== false)
          .map((sub) => ({
            ...sub,
            id: createId(),
            isCharged: false,
            chargedAt: undefined,
            appliedSourceType: undefined,
            appliedCardId: undefined,
            appliedAmount: 0,
          }))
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
          .filter((item) => item.isRecurring !== false)
          .map((item) => ({
            ...item,
            id: createId(),
            isRecurring: true,
            isConfirmed: false,
            confirmedAt: undefined,
            appliedCardId: undefined,
            appliedAmount: 0,
          }))
      : [],
    subscriptions: sourceSubs
      .filter((sub) => sub.isActive !== false)
      .map((sub) => ({
        ...sub,
        id: createId(),
        isCharged: false,
        chargedAt: undefined,
        appliedSourceType: undefined,
        appliedCardId: undefined,
        appliedAmount: 0,
      })),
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

    const parsed = JSON.parse(raw) as Partial<AppState>;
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
      history: (state.history ?? []).slice(0, 25),
    };
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(compact));
  } catch (err) {
    console.warn('Veri kaydedilirken hata oluştu:', err);
  }
}
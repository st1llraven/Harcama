import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import CardsTab, {
  AddInstallmentInput,
  getCreditAvailableLimit,
} from '../components/CardsTab';
import ExpensesTab, {
  DailyExpenseSaveInput,
  SubscriptionSaveInput,
} from '../components/ExpensesTab';
import GoalsTab from '../components/GoalsTab';
import OverviewTab, { IncomeSaveInput } from '../components/OverviewTab';
import {
  createEmptyMonth,
  createInitialState,
  ensureMonthExists,
  loadAppState,
  saveAppState,
} from '../storage/budgetStorage';
import { COLORS } from '../theme/styles';
import {
  ActionHistoryEntry,
  AppState,
  CardInstallmentItem,
  CardItem,
  DailyBalanceEntry,
  DailyCardSnapshot,
  DailyExpenseEntry,
  ExpenseDetailItem,
  GoalItem,
  IncomeItem,
  MonthData,
  SubscriptionItem,
  SubscriptionSourceType,
  TabKey,
} from '../types/budget';
import {
  calculateMonthMetrics,
  createId,
  formatMonthLabel,
  formatTRY,
  getCurrentMonthKey,
  getTodayDateKey,
  shiftMonthKey,
} from '../utils/budgetUtils';

const TABS: Array<{
  key: TabKey;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  activeIcon: keyof typeof Ionicons.glyphMap;
}> = [
  { key: 'overview', label: 'Özet', icon: 'wallet-outline', activeIcon: 'wallet' },
  { key: 'expenses', label: 'Giderler', icon: 'calendar-outline', activeIcon: 'calendar' },
  { key: 'cards', label: 'Kartlar', icon: 'card-outline', activeIcon: 'card' },
  { key: 'goals', label: 'Birikim', icon: 'flag-outline', activeIcon: 'flag' },
];

function advanceInstallmentsForMonth(
  cardList: CardItem[],
  targetMonthKey: string
): CardItem[] {
  return cardList.map((card) => {
    if (card.kind !== 'credit' || !card.installments || card.installments.length === 0) {
      return card;
    }

    let limitFreed = 0;
    const updatedInstallments = card.installments
      .map((ins) => {
        const lastProcessed = ins.lastProcessedMonthKey || ins.startMonthKey || targetMonthKey;
        if (targetMonthKey <= lastProcessed || ins.remainingCount <= 0) {
          return ins;
        }
        const nextRemainingCount = Math.max(0, ins.remainingCount - 1);
        const nextRemainingAmount =
          Math.round(ins.monthlyAmount * nextRemainingCount * 100) / 100;
        const freed = Math.min(ins.appliedLimitBlock || ins.monthlyAmount, ins.monthlyAmount);
        limitFreed += freed;

        return {
          ...ins,
          remainingCount: nextRemainingCount,
          remainingAmount: nextRemainingAmount,
          lastProcessedMonthKey: targetMonthKey,
          isCurrentMonthCharged: nextRemainingCount > 0,
          chargedAt: new Date().toISOString(),
          appliedLimitBlock: Math.max(0, (ins.appliedLimitBlock || 0) - freed),
        };
      })
      .filter((ins) => ins.remainingCount > 0 || ins.endMonthKey === targetMonthKey);

    const currentAvail = getCreditAvailableLimit(card);
    return {
      ...card,
      availableLimit: Math.round((currentAvail + limitFreed) * 100) / 100,
      installments: updatedInstallments,
    };
  });
}

function pushHistorySnapshot(
  prevState: AppState,
  label: string
): ActionHistoryEntry[] {
  const cleanClone: AppState = {
    months: prevState.months,
    cards: prevState.cards,
    generalSavings: prevState.generalSavings,
    savingsLogs: prevState.savingsLogs,
    goals: prevState.goals,
  };
  const entry: ActionHistoryEntry = {
    id: createId(),
    label,
    createdAt: new Date().toISOString(),
    snapshot: cleanClone,
  };
  return [entry, ...(prevState.history ?? [])].slice(0, 25);
}

export default function MainScreen() {
  const [appState, setAppState] = useState<AppState>(createInitialState);
  const [isLoaded, setIsLoaded] = useState(false);
  const [selectedMonthKey, setSelectedMonthKey] = useState<string>(getCurrentMonthKey);
  const [activeTab, setActiveTab] = useState<TabKey>('overview');

  useEffect(() => {
    let active = true;
    loadAppState().then((loaded) => {
      if (!active) return;
      const advancedCards = advanceInstallmentsForMonth(loaded.cards, getCurrentMonthKey());
      setAppState({ ...loaded, cards: advancedCards });
      setIsLoaded(true);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!isLoaded) return;
    saveAppState(appState);
  }, [appState, isLoaded]);

  const handleChangeMonth = (delta: number) => {
    const nextKey = shiftMonthKey(selectedMonthKey, delta);
    setSelectedMonthKey(nextKey);
    setAppState((prev) => {
      const ensured = ensureMonthExists(prev, nextKey);
      const advanced = advanceInstallmentsForMonth(ensured.cards, nextKey);
      return { ...ensured, cards: advanced };
    });
  };

  const handleJumpToday = () => {
    const currentKey = getCurrentMonthKey();
    setSelectedMonthKey(currentKey);
    setAppState((prev) => {
      const ensured = ensureMonthExists(prev, currentKey);
      const advanced = advanceInstallmentsForMonth(ensured.cards, currentKey);
      return { ...ensured, cards: advanced };
    });
  };

  const handleUndoLastAction = () => {
    setAppState((prev) => {
      const list = prev.history ?? [];
      if (list.length === 0) return prev;
      const [latest, ...rest] = list;
      return {
        ...latest.snapshot,
        history: rest,
      };
    });
  };

  const activeMonth =
    appState.months[selectedMonthKey] ?? createEmptyMonth(selectedMonthKey);
  const totalBankBalance = appState.cards
    .filter((c) => c.kind !== 'credit')
    .reduce((sum, c) => sum + c.balance, 0);

  const summarizeCardsForDay = (cardList: CardItem[]) => {
    const bankSum = cardList
      .filter((c) => c.kind !== 'credit')
      .reduce((sum, c) => sum + c.balance, 0);
    const creditCards = cardList.filter((c) => c.kind === 'credit');
    const creditDebt = creditCards.reduce((sum, c) => sum + c.balance, 0);
    const remainingCreditLimit = creditCards.reduce(
      (sum, c) => sum + getCreditAvailableLimit(c),
      0
    );
    const allInst = creditCards.flatMap((c) => c.installments ?? []);
    const installmentMonthlyTotal = allInst.reduce(
      (sum, i) => sum + i.monthlyAmount,
      0
    );
    const activeInstallmentCount = allInst.length;

    return {
      bankSum: Math.round(bankSum * 100) / 100,
      creditDebt: Math.round(creditDebt * 100) / 100,
      remainingCreditLimit: Math.round(remainingCreditLimit * 100) / 100,
      installmentMonthlyTotal: Math.round(installmentMonthlyTotal * 100) / 100,
      activeInstallmentCount,
    };
  };

  const formatAutoCalendarNote = (
    cardList: CardItem[],
    reason: string,
    isAnchorCreation: boolean
  ) => {
    const s = summarizeCardsForDay(cardList);
    const prefix = isAnchorCreation ? 'Başlangıç/Referans kaydı' : reason;
    return `${prefix}: Bakiye ${formatTRY(s.bankSum)} • Borç ${formatTRY(
      s.creditDebt
    )} • Kalan Limit ${formatTRY(s.remainingCreditLimit)} • Taksit ${
      s.activeInstallmentCount
    } adet (${formatTRY(s.installmentMonthlyTotal)}/ay)`;
  };

  const attachBaselineIfMissing = (
    monthObj: MonthData,
    cardList: CardItem[],
    dateKey: string,
    recordedBalance: number
  ): MonthData => {
    if (monthObj.baselineAnchor) return monthObj;
    const m = calculateMonthMetrics(monthObj);
    const s = summarizeCardsForDay(cardList);
    const prevBal = monthObj.dailyBalances?.[dateKey];
    const autoNote = formatAutoCalendarNote(cardList, 'Açılış kaydı', true);

    return {
      ...monthObj,
      baselineAnchor: {
        dateKey,
        recordedBalance,
        theoreticalAtAnchor: m.remainingBalance,
      },
      dailyBalances: {
        ...(monthObj.dailyBalances ?? {}),
        [dateKey]: {
          ...(prevBal ?? {}),
          amount: recordedBalance,
          creditDebt: prevBal?.creditDebt ?? s.creditDebt,
          remainingCreditLimit:
            prevBal?.remainingCreditLimit ?? s.remainingCreditLimit,
          installmentMonthlyTotal: s.installmentMonthlyTotal,
          activeInstallmentCount: s.activeInstallmentCount,
          autoNote: prevBal?.autoNote ?? autoNote,
        },
      },
    };
  };

  const buildSnapshotForMonth = (
    monthObj: MonthData,
    cardList: CardItem[],
    dateKey: string,
    noteText?: string
  ): DailyCardSnapshot => {
    const s = summarizeCardsForDay(cardList);
    const prevSnap = monthObj.cardSnapshots[dateKey];

    return {
      dateKey,
      totalBalance: s.bankSum,
      totalLimit: s.remainingCreditLimit,
      totalDebt: s.creditDebt,
      paidDebtTotal: monthObj.paidDebtAmount ?? 0,
      installmentMonthlyTotal: s.installmentMonthlyTotal,
      activeInstallmentCount: s.activeInstallmentCount,
      note: noteText ?? prevSnap?.note,
      cards: cardList.map((c) => ({
        cardId: c.id,
        name: c.name,
        balance: c.balance,
        limit: c.limit,
      })),
    };
  };

  const syncCardSnapshotToMonth = (
    monthObj: MonthData,
    cardList: CardItem[],
    noteText?: string
  ): MonthData => {
    const todayKey = getTodayDateKey();
    const targetDateKey = todayKey.startsWith(monthObj.monthKey)
      ? todayKey
      : `${monthObj.monthKey}-01`;

    const isFirstAnchor = !monthObj.baselineAnchor;
    const autoText = formatAutoCalendarNote(
      cardList,
      noteText ?? 'Kart ayarı güncellendi',
      isFirstAnchor
    );
    const snap = buildSnapshotForMonth(monthObj, cardList, targetDateKey, autoText);
    const prevBal = monthObj.dailyBalances?.[targetDateKey];
    const s = summarizeCardsForDay(cardList);

    const updatedMonth: MonthData = {
      ...monthObj,
      cardSnapshots: {
        ...monthObj.cardSnapshots,
        [targetDateKey]: snap,
      },
      dailyBalances: {
        ...(monthObj.dailyBalances ?? {}),
        [targetDateKey]: {
          ...(prevBal ?? {}),
          amount: snap.totalBalance,
          creditDebt: s.creditDebt,
          remainingCreditLimit: s.remainingCreditLimit,
          installmentMonthlyTotal: s.installmentMonthlyTotal,
          activeInstallmentCount: s.activeInstallmentCount,
          autoNote: autoText,
        },
      },
    };

    return attachBaselineIfMissing(updatedMonth, cardList, targetDateKey, snap.totalBalance);
  };

  const saveIncome = (input: IncomeSaveInput) => {
    setAppState((prev) => {
      const nextHistory = pushHistorySnapshot(prev, `Gelir kaydedildi: ${input.name}`);
      const ensured = ensureMonthExists(prev, selectedMonthKey);
      const currentMonth = ensured.months[selectedMonthKey];
      const existing = input.id
        ? currentMonth.incomes.find((item) => item.id === input.id)
        : undefined;

      const deltas: Record<string, number> = {};
      if (existing?.appliedCardId && existing.appliedAmount) {
        deltas[existing.appliedCardId] =
          (deltas[existing.appliedCardId] ?? 0) - existing.appliedAmount;
      }

      const shouldApply =
        input.isConfirmed &&
        input.applyToCard &&
        Boolean(input.cardId) &&
        ensured.cards.some((c) => c.id === input.cardId && c.kind !== 'credit');

      const nextAppliedCardId = shouldApply ? input.cardId : undefined;
      const nextAppliedAmount = shouldApply ? input.amount : 0;
      if (nextAppliedCardId && nextAppliedAmount > 0) {
        deltas[nextAppliedCardId] = (deltas[nextAppliedCardId] ?? 0) + nextAppliedAmount;
      }

      const nextItem: IncomeItem = {
        id: existing ? existing.id : createId(),
        name: input.name,
        amount: input.amount,
        payDay: input.payDay,
        isRecurring: input.isRecurring,
        isConfirmed: input.isConfirmed,
        confirmedAt: input.isConfirmed
          ? existing?.confirmedAt || new Date().toISOString()
          : undefined,
        cardId: input.cardId,
        appliedCardId: nextAppliedCardId,
        appliedAmount: nextAppliedAmount,
      };

      const nextIncomes = existing
        ? currentMonth.incomes.map((item) => (item.id === existing.id ? nextItem : item))
        : [...currentMonth.incomes, nextItem];

      const nextCards = ensured.cards.map((card) => {
        const delta = deltas[card.id];
        if (!delta) return card;
        return {
          ...card,
          balance: Math.max(0, Math.round((card.balance + delta) * 100) / 100),
        };
      });

      return {
        ...ensured,
        cards: nextCards,
        history: nextHistory,
        months: {
          ...ensured.months,
          [selectedMonthKey]: {
            ...currentMonth,
            incomes: nextIncomes,
          },
        },
      };
    });
  };

  const toggleIncomeConfirmed = (incomeId: string) => {
    setAppState((prev) => {
      const nextHistory = pushHistorySnapshot(prev, 'Gelir yatış durumu değiştirildi');
      const ensured = ensureMonthExists(prev, selectedMonthKey);
      const currentMonth = ensured.months[selectedMonthKey];
      const target = currentMonth.incomes.find((item) => item.id === incomeId);
      if (!target) return prev;

      const nextConfirmed = !(target.isConfirmed !== false);
      const deltas: Record<string, number> = {};
      if (target.appliedCardId && target.appliedAmount) {
        deltas[target.appliedCardId] =
          (deltas[target.appliedCardId] ?? 0) - target.appliedAmount;
      }

      const targetCardId =
        target.cardId &&
        ensured.cards.some((c) => c.id === target.cardId && c.kind !== 'credit')
          ? target.cardId
          : ensured.cards.find((c) => c.kind !== 'credit')?.id;

      let nextAppliedCardId: string | undefined;
      let nextAppliedAmount = 0;
      if (nextConfirmed && targetCardId) {
        nextAppliedCardId = targetCardId;
        nextAppliedAmount = target.amount;
        deltas[targetCardId] = (deltas[targetCardId] ?? 0) + target.amount;
      }

      const nextCards = ensured.cards.map((card) => {
        const delta = deltas[card.id];
        if (!delta) return card;
        return {
          ...card,
          balance: Math.max(0, Math.round((card.balance + delta) * 100) / 100),
        };
      });

      const nextIncomes = currentMonth.incomes.map((item) =>
        item.id === incomeId
          ? {
              ...item,
              isConfirmed: nextConfirmed,
              confirmedAt: nextConfirmed ? new Date().toISOString() : undefined,
              cardId: targetCardId ?? item.cardId,
              appliedCardId: nextAppliedCardId,
              appliedAmount: nextAppliedAmount,
            }
          : item
      );

      return {
        ...ensured,
        cards: nextCards,
        history: nextHistory,
        months: {
          ...ensured.months,
          [selectedMonthKey]: {
            ...currentMonth,
            incomes: nextIncomes,
          },
        },
      };
    });
  };

  const deleteIncome = (incomeId: string) => {
    setAppState((prev) => {
      const nextHistory = pushHistorySnapshot(prev, 'Gelir silindi');
      const ensured = ensureMonthExists(prev, selectedMonthKey);
      const currentMonth = ensured.months[selectedMonthKey];
      const target = currentMonth.incomes.find((item) => item.id === incomeId);
      if (!target) return prev;

      const nextCards =
        target.appliedCardId && target.appliedAmount
          ? ensured.cards.map((card) =>
              card.id === target.appliedCardId
                ? {
                    ...card,
                    balance: Math.max(
                      0,
                      Math.round((card.balance - (target.appliedAmount ?? 0)) * 100) / 100
                    ),
                  }
                : card
            )
          : ensured.cards;

      return {
        ...ensured,
        cards: nextCards,
        history: nextHistory,
        months: {
          ...ensured.months,
          [selectedMonthKey]: {
            ...currentMonth,
            incomes: currentMonth.incomes.filter((item) => item.id !== incomeId),
          },
        },
      };
    });
  };

  const applySubscriptionDelta = (
    cardsList: CardItem[],
    prevAppliedType: SubscriptionSourceType | undefined,
    prevAppliedCardId: string | undefined,
    prevAppliedAmount: number,
    nextType: SubscriptionSourceType,
    nextCardId: string | undefined,
    nextAmount: number,
    isCharged: boolean
  ): {
    nextCards: CardItem[];
    appliedSourceType?: SubscriptionSourceType;
    appliedCardId?: string;
    appliedAmount: number;
  } => {
    const bankDelta: Record<string, number> = {};
    const creditDebtDelta: Record<string, number> = {};
    const creditAvailDelta: Record<string, number> = {};

    if (prevAppliedCardId && prevAppliedAmount > 0) {
      if (prevAppliedType === 'debit') {
        bankDelta[prevAppliedCardId] =
          (bankDelta[prevAppliedCardId] ?? 0) + prevAppliedAmount;
      } else if (prevAppliedType === 'credit') {
        creditDebtDelta[prevAppliedCardId] =
          (creditDebtDelta[prevAppliedCardId] ?? 0) - prevAppliedAmount;
        creditAvailDelta[prevAppliedCardId] =
          (creditAvailDelta[prevAppliedCardId] ?? 0) + prevAppliedAmount;
      }
    }

    const validTarget =
      isCharged &&
      Boolean(nextCardId) &&
      ((nextType === 'debit' &&
        cardsList.some((c) => c.id === nextCardId && c.kind !== 'credit')) ||
        (nextType === 'credit' &&
          cardsList.some((c) => c.id === nextCardId && c.kind === 'credit')));

    let appliedSourceType: SubscriptionSourceType | undefined;
    let appliedCardId: string | undefined;
    let appliedAmount = 0;

    if (validTarget && nextCardId && nextAmount > 0) {
      appliedSourceType = nextType;
      appliedCardId = nextCardId;
      appliedAmount = nextAmount;

      if (nextType === 'debit') {
        bankDelta[nextCardId] = (bankDelta[nextCardId] ?? 0) - nextAmount;
      } else if (nextType === 'credit') {
        creditDebtDelta[nextCardId] = (creditDebtDelta[nextCardId] ?? 0) + nextAmount;
        creditAvailDelta[nextCardId] = (creditAvailDelta[nextCardId] ?? 0) - nextAmount;
      }
    }

    const nextCards = cardsList.map((card) => {
      if (card.kind !== 'credit') {
        const bDelta = bankDelta[card.id] ?? 0;
        if (!bDelta) return card;
        return {
          ...card,
          balance: Math.max(0, Math.round((card.balance + bDelta) * 100) / 100),
        };
      } else {
        const dDelta = creditDebtDelta[card.id] ?? 0;
        const aDelta = creditAvailDelta[card.id] ?? 0;
        if (!dDelta && !aDelta) return card;
        const nextDebt = Math.max(0, Math.round((card.balance + dDelta) * 100) / 100);
        const currentAvail = getCreditAvailableLimit(card);
        const nextAvail = Math.max(0, Math.round((currentAvail + aDelta) * 100) / 100);
        return {
          ...card,
          balance: nextDebt,
          availableLimit: nextAvail,
        };
      }
    });

    return { nextCards, appliedSourceType, appliedCardId, appliedAmount };
  };

  const saveSubscription = (input: SubscriptionSaveInput) => {
    setAppState((prev) => {
      const nextHistory = pushHistorySnapshot(prev, `Abonelik kaydedildi: ${input.name}`);
      const ensured = ensureMonthExists(prev, selectedMonthKey);
      const currentMonth = ensured.months[selectedMonthKey];
      const existing = input.id
        ? currentMonth.subscriptions.find((s) => s.id === input.id)
        : undefined;

      const shouldDeductNow = Boolean(input.isCharged && input.deductFromSource);
      const effectiveSourceType: SubscriptionSourceType = shouldDeductNow
        ? input.sourceType
        : 'none';
      const effectiveCardId = shouldDeductNow ? input.cardId : undefined;

      const isSameAppliedTarget =
        shouldDeductNow &&
        existing?.appliedCardId === effectiveCardId &&
        existing?.appliedSourceType === effectiveSourceType &&
        (existing?.appliedAmount ?? 0) > 0;

      let nextCards = ensured.cards;
      let appliedSourceType = existing?.appliedSourceType;
      let appliedCardId = existing?.appliedCardId;
      let appliedAmount = existing?.appliedAmount ?? 0;

      if (isSameAppliedTarget && existing) {
        const diff =
          Math.round((input.amount - (existing.appliedAmount ?? 0)) * 100) / 100;
        if (diff !== 0) {
          const deltaRes = applySubscriptionDelta(
            ensured.cards,
            undefined,
            undefined,
            0,
            effectiveSourceType,
            effectiveCardId,
            diff,
            true
          );
          nextCards = deltaRes.nextCards;
        }
        appliedAmount = input.amount;
      } else {
        const deltaRes = applySubscriptionDelta(
          ensured.cards,
          existing?.appliedSourceType,
          existing?.appliedCardId,
          existing?.appliedAmount ?? 0,
          effectiveSourceType,
          effectiveCardId,
          input.amount,
          shouldDeductNow
        );
        nextCards = deltaRes.nextCards;
        appliedSourceType = deltaRes.appliedSourceType;
        appliedCardId = deltaRes.appliedCardId;
        appliedAmount = deltaRes.appliedAmount;
      }

      const nowIso = new Date().toISOString();
      const nextChargedAt = input.isCharged
        ? input.paymentTiming === 'paid_now'
          ? nowIso
          : existing?.chargedAt || nowIso
        : undefined;

      const nextSub: SubscriptionItem = {
        id: existing ? existing.id : createId(),
        name: input.name,
        amount: input.amount,
        billingDay: input.billingDay,
        isActive: true,
        isCharged: input.isCharged,
        chargedAt: nextChargedAt,
        paymentTiming: input.paymentTiming,
        sourceType: input.sourceType,
        cardId: input.cardId,
        appliedSourceType,
        appliedCardId,
        appliedAmount,
      };

      const nextSubs = existing
        ? currentMonth.subscriptions.map((s) => (s.id === existing.id ? nextSub : s))
        : [...currentMonth.subscriptions, nextSub];

      return {
        ...ensured,
        cards: nextCards,
        history: nextHistory,
        months: {
          ...ensured.months,
          [selectedMonthKey]: {
            ...currentMonth,
            subscriptions: nextSubs,
          },
        },
      };
    });
  };

  const toggleSubscriptionCharged = (subId: string, deductWhenCharging = false) => {
    setAppState((prev) => {
      const nextHistory = pushHistorySnapshot(prev, 'Abonelik çekildi durumu değişti');
      const ensured = ensureMonthExists(prev, selectedMonthKey);
      const currentMonth = ensured.months[selectedMonthKey];
      const target = currentMonth.subscriptions.find((s) => s.id === subId);
      if (!target) return prev;

      const nextCharged = !(target.isCharged !== false);
      const sourceType: SubscriptionSourceType =
        nextCharged && deductWhenCharging
          ? target.sourceType && target.sourceType !== 'none'
            ? target.sourceType
            : 'debit'
          : 'none';

      const deltaRes = applySubscriptionDelta(
        ensured.cards,
        target.appliedSourceType,
        target.appliedCardId,
        target.appliedAmount ?? 0,
        sourceType,
        target.cardId,
        target.amount,
        nextCharged && deductWhenCharging
      );

      const nextSubs = currentMonth.subscriptions.map((s) =>
        s.id === subId
          ? {
              ...s,
              isCharged: nextCharged,
              chargedAt: nextCharged ? new Date().toISOString() : undefined,
              paymentTiming: nextCharged ? 'paid_now' : s.paymentTiming,
              appliedSourceType: deltaRes.appliedSourceType,
              appliedCardId: deltaRes.appliedCardId,
              appliedAmount: deltaRes.appliedAmount,
            }
          : s
      );

      return {
        ...ensured,
        cards: deltaRes.nextCards,
        history: nextHistory,
        months: {
          ...ensured.months,
          [selectedMonthKey]: {
            ...currentMonth,
            subscriptions: nextSubs,
          },
        },
      };
    });
  };

  const deleteSubscription = (subId: string) => {
    setAppState((prev) => {
      const nextHistory = pushHistorySnapshot(prev, 'Abonelik silindi');
      const ensured = ensureMonthExists(prev, selectedMonthKey);
      const currentMonth = ensured.months[selectedMonthKey];
      const target = currentMonth.subscriptions.find((s) => s.id === subId);
      if (!target) return prev;

      const deltaRes = applySubscriptionDelta(
        ensured.cards,
        target.appliedSourceType,
        target.appliedCardId,
        target.appliedAmount ?? 0,
        'none',
        undefined,
        0,
        false
      );

      return {
        ...ensured,
        cards: deltaRes.nextCards,
        history: nextHistory,
        months: {
          ...ensured.months,
          [selectedMonthKey]: {
            ...currentMonth,
            subscriptions: currentMonth.subscriptions.filter((s) => s.id !== subId),
          },
        },
      };
    });
  };

  const saveDailyExpense = (input: DailyExpenseSaveInput) => {
    setAppState((prev) => {
      const nextHistory = pushHistorySnapshot(
        prev,
        `Harcama (${input.category}): ${formatTRY(input.amount)}`
      );
      const ensured = ensureMonthExists(prev, selectedMonthKey);
      const currentMonth = ensured.months[selectedMonthKey];
      const existingEntry = currentMonth.dailyExpenses[input.dateKey];

      const prevItems: ExpenseDetailItem[] =
        existingEntry?.items && existingEntry.items.length > 0
          ? existingEntry.items
          : existingEntry && existingEntry.amount > 0
          ? [
              {
                id: 'legacy-item',
                amount: existingEntry.amount,
                category: 'Diğer',
                note: existingEntry.note,
                cardId: existingEntry.cardId,
                appliedCardId: existingEntry.appliedCardId,
                appliedAmount: existingEntry.appliedAmount,
                createdAt: `${input.dateKey}T12:00:00`,
              },
            ]
          : [];

      const deltas: Record<string, number> = {};
      const oldItem = input.itemId
        ? prevItems.find((it) => it.id === input.itemId)
        : undefined;

      if (oldItem?.appliedCardId && oldItem.appliedAmount) {
        deltas[oldItem.appliedCardId] =
          (deltas[oldItem.appliedCardId] ?? 0) + oldItem.appliedAmount;
      }

      const targetCardExists =
        input.deductFromCard &&
        Boolean(input.cardId) &&
        ensured.cards.some((c) => c.id === input.cardId && c.kind !== 'credit');

      const nextAppliedCardId = targetCardExists ? input.cardId : undefined;
      const nextAppliedAmount = targetCardExists ? input.amount : 0;

      if (nextAppliedCardId && nextAppliedAmount > 0) {
        deltas[nextAppliedCardId] = (deltas[nextAppliedCardId] ?? 0) - nextAppliedAmount;
      }

      const nextDetailItem: ExpenseDetailItem = {
        id: oldItem ? oldItem.id : createId(),
        amount: input.amount,
        category: input.category,
        note: input.note,
        cardId: input.cardId,
        appliedCardId: nextAppliedCardId,
        appliedAmount: nextAppliedAmount,
        createdAt: oldItem?.createdAt || new Date().toISOString(),
      };

      const nextItems = oldItem
        ? prevItems.map((it) => (it.id === oldItem.id ? nextDetailItem : it))
        : [...prevItems, nextDetailItem];

      const totalDayAmount =
        Math.round(nextItems.reduce((sum, it) => sum + it.amount, 0) * 100) / 100;

      const nextEntry: DailyExpenseEntry = {
        amount: totalDayAmount,
        note: nextItems[nextItems.length - 1]?.note,
        cardId: nextDetailItem.cardId,
        appliedCardId: nextDetailItem.appliedCardId,
        appliedAmount: totalDayAmount,
        items: nextItems,
      };

      const nextCards = ensured.cards.map((card) => {
        const delta = deltas[card.id];
        if (!delta) return card;
        return {
          ...card,
          balance: Math.max(0, Math.round((card.balance + delta) * 100) / 100),
        };
      });

      return {
        ...ensured,
        cards: nextCards,
        history: nextHistory,
        months: {
          ...ensured.months,
          [selectedMonthKey]: {
            ...currentMonth,
            dailyExpenses: {
              ...currentMonth.dailyExpenses,
              [input.dateKey]: nextEntry,
            },
          },
        },
      };
    });
  };

  const deleteExpenseDetail = (dateKey: string, itemId: string) => {
    setAppState((prev) => {
      const nextHistory = pushHistorySnapshot(prev, 'Günlük harcama silindi');
      const ensured = ensureMonthExists(prev, selectedMonthKey);
      const currentMonth = ensured.months[selectedMonthKey];
      const existingEntry = currentMonth.dailyExpenses[dateKey];
      if (!existingEntry) return prev;

      const prevItems: ExpenseDetailItem[] =
        existingEntry.items && existingEntry.items.length > 0
          ? existingEntry.items
          : existingEntry.amount > 0
          ? [
              {
                id: 'legacy-item',
                amount: existingEntry.amount,
                note: existingEntry.note,
                cardId: existingEntry.cardId,
                appliedCardId: existingEntry.appliedCardId,
                appliedAmount: existingEntry.appliedAmount,
              },
            ]
          : [];

      const removed = prevItems.find((it) => it.id === itemId);
      const nextItems = prevItems.filter((it) => it.id !== itemId);

      const nextCards =
        removed?.appliedCardId && removed.appliedAmount
          ? ensured.cards.map((card) =>
              card.id === removed.appliedCardId
                ? {
                    ...card,
                    balance:
                      Math.round((card.balance + (removed.appliedAmount ?? 0)) * 100) /
                      100,
                  }
                : card
            )
          : ensured.cards;

      const nextExpenses = { ...currentMonth.dailyExpenses };
      if (nextItems.length === 0) {
        delete nextExpenses[dateKey];
      } else {
        const totalDayAmount =
          Math.round(nextItems.reduce((sum, it) => sum + it.amount, 0) * 100) / 100;
        nextExpenses[dateKey] = {
          amount: totalDayAmount,
          note: nextItems[nextItems.length - 1]?.note,
          items: nextItems,
        };
      }

      return {
        ...ensured,
        cards: nextCards,
        history: nextHistory,
        months: {
          ...ensured.months,
          [selectedMonthKey]: {
            ...currentMonth,
            dailyExpenses: nextExpenses,
          },
        },
      };
    });
  };

  const clearDailyExpense = (dateKey: string) => {
    setAppState((prev) => {
      const nextHistory = pushHistorySnapshot(prev, 'Günlük harcamalar temizlendi');
      const ensured = ensureMonthExists(prev, selectedMonthKey);
      const currentMonth = ensured.months[selectedMonthKey];
      const existing = currentMonth.dailyExpenses[dateKey];
      if (!existing) return prev;

      const itemsToRevert: ExpenseDetailItem[] =
        existing.items && existing.items.length > 0
          ? existing.items
          : existing.appliedCardId && existing.appliedAmount
          ? [
              {
                id: 'legacy-revert',
                amount: existing.amount,
                appliedCardId: existing.appliedCardId,
                appliedAmount: existing.appliedAmount,
              },
            ]
          : [];

      const revertMap: Record<string, number> = {};
      for (const it of itemsToRevert) {
        if (it.appliedCardId && it.appliedAmount) {
          revertMap[it.appliedCardId] =
            (revertMap[it.appliedCardId] ?? 0) + it.appliedAmount;
        }
      }

      const nextCards = ensured.cards.map((card) => {
        const addBack = revertMap[card.id];
        if (!addBack) return card;
        return {
          ...card,
          balance: Math.round((card.balance + addBack) * 100) / 100,
        };
      });

      const nextExpenses = { ...currentMonth.dailyExpenses };
      delete nextExpenses[dateKey];

      return {
        ...ensured,
        cards: nextCards,
        history: nextHistory,
        months: {
          ...ensured.months,
          [selectedMonthKey]: {
            ...currentMonth,
            dailyExpenses: nextExpenses,
          },
        },
      };
    });
  };

  const updateDailyBalance = (
    dateKey: string,
    entry: DailyBalanceEntry | null
  ) => {
    setAppState((prev) => {
      const nextHistory = pushHistorySnapshot(prev, 'Takvim bakiye/limit kaydı güncellendi');
      const ensured = ensureMonthExists(prev, selectedMonthKey);
      const currentMonth = ensured.months[selectedMonthKey];
      const currentBalances = { ...(currentMonth.dailyBalances ?? {}) };
      const currentSnapshots = { ...currentMonth.cardSnapshots };
      const s = summarizeCardsForDay(ensured.cards);

      let nextMonth: MonthData = currentMonth;

      if (entry === null) {
        delete currentBalances[dateKey];
        delete currentSnapshots[dateKey];
        nextMonth = {
          ...currentMonth,
          dailyBalances: currentBalances,
          cardSnapshots: currentSnapshots,
        };
      } else {
        const prevBal = currentBalances[dateKey];
        const prevSnap = currentSnapshots[dateKey];
        const debtVal = entry.creditDebt ?? prevBal?.creditDebt ?? s.creditDebt;
        const remLimitVal =
          entry.remainingCreditLimit ??
          prevBal?.remainingCreditLimit ??
          s.remainingCreditLimit;

        currentBalances[dateKey] = {
          ...entry,
          creditDebt: debtVal,
          remainingCreditLimit: remLimitVal,
          installmentMonthlyTotal: s.installmentMonthlyTotal,
          activeInstallmentCount: s.activeInstallmentCount,
          autoNote: prevBal?.autoNote,
        };

        currentSnapshots[dateKey] = {
          dateKey,
          totalBalance: entry.amount,
          totalLimit: remLimitVal,
          totalDebt: debtVal,
          installmentMonthlyTotal: s.installmentMonthlyTotal,
          activeInstallmentCount: s.activeInstallmentCount,
          note: entry.note ?? prevSnap?.note,
          cards:
            prevSnap?.cards ??
            ensured.cards.map((c) => ({
              cardId: c.id,
              name: c.name,
              balance: c.balance,
              limit: c.limit,
            })),
        };

        nextMonth = attachBaselineIfMissing(
          {
            ...currentMonth,
            dailyBalances: currentBalances,
            cardSnapshots: currentSnapshots,
          },
          ensured.cards,
          dateKey,
          entry.amount
        );
      }

      return {
        ...ensured,
        history: nextHistory,
        months: {
          ...ensured.months,
          [selectedMonthKey]: nextMonth,
        },
      };
    });
  };

  const updateCards = (cards: CardItem[], adjustmentNote?: string) => {
    setAppState((prev) => {
      const nextHistory = pushHistorySnapshot(
        prev,
        adjustmentNote ?? 'Kart ayarları güncellendi'
      );
      const ensured = ensureMonthExists(prev, selectedMonthKey);
      const currentMonth = ensured.months[selectedMonthKey];
      const nextMonth = syncCardSnapshotToMonth(
        currentMonth,
        cards,
        adjustmentNote ?? 'Kart ayarı güncellendi'
      );

      return {
        ...ensured,
        cards,
        history: nextHistory,
        months: {
          ...ensured.months,
          [selectedMonthKey]: nextMonth,
        },
      };
    });
  };

  const addCreditInstallment = (input: AddInstallmentInput) => {
    setAppState((prev) => {
      const nextHistory = pushHistorySnapshot(prev, `Taksit eklendi: ${input.title}`);
      const ensured = ensureMonthExists(prev, selectedMonthKey);
      const currentMonth = ensured.months[selectedMonthKey];

      const monthlyAmt =
        input.customMonthlyAmount && input.customMonthlyAmount > 0
          ? Math.round(input.customMonthlyAmount * 100) / 100
          : Math.round((input.totalAmount / input.installmentCount) * 100) / 100;

      const limitBlock = input.chargeFirstInstallmentNow ? monthlyAmt : 0;
      const debtAdd = input.chargeFirstInstallmentNow ? monthlyAmt : 0;
      const startMonth = selectedMonthKey;
      const endMonth = shiftMonthKey(startMonth, Math.max(0, input.installmentCount - 1));

      const newInst: CardInstallmentItem = {
        id: createId(),
        title: input.title,
        totalAmount: input.totalAmount,
        installmentCount: input.installmentCount,
        remainingCount: input.chargeFirstInstallmentNow
          ? Math.max(0, input.installmentCount - 1)
          : input.installmentCount,
        monthlyAmount: monthlyAmt,
        remainingAmount: input.chargeFirstInstallmentNow
          ? Math.max(0, Math.round((input.totalAmount - monthlyAmt) * 100) / 100)
          : input.totalAmount,
        billingDay: input.billingDay,
        startMonthKey: startMonth,
        endMonthKey: endMonth,
        lastProcessedMonthKey: startMonth,
        isCurrentMonthCharged: input.chargeFirstInstallmentNow,
        chargedAt: new Date().toISOString(),
        appliedLimitBlock: limitBlock,
        appliedCurrentMonthDebt: debtAdd,
      };

      const nextCards = ensured.cards.map((card) => {
        if (card.id !== input.creditCardId) return card;
        const nextDebt = Math.round((card.balance + debtAdd) * 100) / 100;
        const currentAvail = getCreditAvailableLimit(card);
        const nextAvail = Math.max(
          0,
          Math.round((currentAvail - limitBlock) * 100) / 100
        );
        return {
          ...card,
          balance: nextDebt,
          availableLimit: nextAvail,
          installments: [...(card.installments ?? []), newInst],
        };
      });

      const nextMonth = syncCardSnapshotToMonth(
        currentMonth,
        nextCards,
        `Taksit eklendi: ${input.title} (Bitiş: ${endMonth})`
      );

      return {
        ...ensured,
        cards: nextCards,
        history: nextHistory,
        months: {
          ...ensured.months,
          [selectedMonthKey]: nextMonth,
        },
      };
    });
  };

  const deleteCreditInstallment = (creditCardId: string, installmentId: string) => {
    setAppState((prev) => {
      const nextHistory = pushHistorySnapshot(prev, 'Taksit kaydı silindi');
      const ensured = ensureMonthExists(prev, selectedMonthKey);
      const currentMonth = ensured.months[selectedMonthKey];

      const nextCards = ensured.cards.map((card) => {
        if (card.id !== creditCardId) return card;
        const list = card.installments ?? [];
        const target = list.find((i) => i.id === installmentId);
        if (!target) return card;

        const revertDebt = target.appliedCurrentMonthDebt ?? 0;
        const revertAvail = target.appliedLimitBlock ?? 0;
        const nextDebt = Math.max(0, Math.round((card.balance - revertDebt) * 100) / 100);
        const currentAvail = getCreditAvailableLimit(card);
        const nextAvail = Math.round((currentAvail + revertAvail) * 100) / 100;

        return {
          ...card,
          balance: nextDebt,
          availableLimit: nextAvail,
          installments: list.filter((i) => i.id !== installmentId),
        };
      });

      const nextMonth = syncCardSnapshotToMonth(
        currentMonth,
        nextCards,
        'Taksit kaydı silindi'
      );

      return {
        ...ensured,
        cards: nextCards,
        history: nextHistory,
        months: {
          ...ensured.months,
          [selectedMonthKey]: nextMonth,
        },
      };
    });
  };

  const payCreditDebt = (
    creditCardId: string,
    payAmount: number,
    sourceBankCardId?: string
  ) => {
    setAppState((prev) => {
      const nextHistory = pushHistorySnapshot(
        prev,
        `Kredi kartı borç ödemesi: ${formatTRY(payAmount)}`
      );
      const ensured = ensureMonthExists(prev, selectedMonthKey);
      const currentMonth = ensured.months[selectedMonthKey];

      const nextCards = ensured.cards.map((card) => {
        if (card.id === creditCardId) {
          const nextBalance = Math.max(
            0,
            Math.round((card.balance - payAmount) * 100) / 100
          );
          const currentAvail = getCreditAvailableLimit(card);
          const prevPaid = card.paidDebtTotal ?? 0;
          return {
            ...card,
            balance: nextBalance,
            paidDebtTotal: Math.round((prevPaid + payAmount) * 100) / 100,
            availableLimit: Math.round((currentAvail + payAmount) * 100) / 100,
          };
        }
        if (sourceBankCardId && card.id === sourceBankCardId && card.kind !== 'credit') {
          return {
            ...card,
            balance: Math.max(0, Math.round((card.balance - payAmount) * 100) / 100),
          };
        }
        return card;
      });

      const monthWithPaidDebt: MonthData = {
        ...currentMonth,
        paidDebtAmount:
          Math.round(((currentMonth.paidDebtAmount ?? 0) + payAmount) * 100) / 100,
      };

      const nextMonth = syncCardSnapshotToMonth(
        monthWithPaidDebt,
        nextCards,
        'Kredi kartı borç ödemesi'
      );

      return {
        ...ensured,
        cards: nextCards,
        history: nextHistory,
        months: {
          ...ensured.months,
          [selectedMonthKey]: nextMonth,
        },
      };
    });
  };

  const saveCardSnapshot = (snapshot: DailyCardSnapshot) => {
    setAppState((prev) => {
      const nextHistory = pushHistorySnapshot(prev, 'Günlük kart mutabakatı kaydedildi');
      const ensured = ensureMonthExists(prev, selectedMonthKey);
      const currentMonth = ensured.months[selectedMonthKey];
      const s = summarizeCardsForDay(ensured.cards);
      const isFirstAnchor = !currentMonth.baselineAnchor;
      const autoText = formatAutoCalendarNote(
        ensured.cards,
        snapshot.note ?? 'Mutabakat kaydı',
        isFirstAnchor
      );
      const prevBal = currentMonth.dailyBalances?.[snapshot.dateKey];

      const baseUpdated: MonthData = {
        ...currentMonth,
        cardSnapshots: {
          ...currentMonth.cardSnapshots,
          [snapshot.dateKey]: {
            ...snapshot,
            totalDebt: s.creditDebt,
            installmentMonthlyTotal: s.installmentMonthlyTotal,
            activeInstallmentCount: s.activeInstallmentCount,
          },
        },
        dailyBalances: {
          ...(currentMonth.dailyBalances ?? {}),
          [snapshot.dateKey]: {
            ...(prevBal ?? {}),
            amount: snapshot.totalBalance,
            creditDebt: s.creditDebt,
            remainingCreditLimit: snapshot.totalLimit,
            installmentMonthlyTotal: s.installmentMonthlyTotal,
            activeInstallmentCount: s.activeInstallmentCount,
            note: snapshot.note,
            autoNote: autoText,
          },
        },
      };

      const nextMonth = attachBaselineIfMissing(
        baseUpdated,
        ensured.cards,
        snapshot.dateKey,
        snapshot.totalBalance
      );

      return {
        ...ensured,
        history: nextHistory,
        months: {
          ...ensured.months,
          [selectedMonthKey]: nextMonth,
        },
      };
    });
  };

  const resetBaselineAnchor = () => {
    setAppState((prev) => {
      const nextHistory = pushHistorySnapshot(prev, 'Referans bakiye bugüne sıfırlandı');
      const ensured = ensureMonthExists(prev, selectedMonthKey);
      const currentMonth = ensured.months[selectedMonthKey];
      const m = calculateMonthMetrics(currentMonth);
      const s = summarizeCardsForDay(ensured.cards);

      const todayKey = getTodayDateKey();
      const anchorDate = todayKey.startsWith(selectedMonthKey)
        ? todayKey
        : `${selectedMonthKey}-01`;
      const autoText = formatAutoCalendarNote(
        ensured.cards,
        'Referans güncellendi',
        true
      );
      const prevBal = currentMonth.dailyBalances?.[anchorDate];

      return {
        ...ensured,
        history: nextHistory,
        months: {
          ...ensured.months,
          [selectedMonthKey]: {
            ...currentMonth,
            baselineAnchor: {
              dateKey: anchorDate,
              recordedBalance: s.bankSum,
              theoreticalAtAnchor: m.remainingBalance,
            },
            dailyBalances: {
              ...(currentMonth.dailyBalances ?? {}),
              [anchorDate]: {
                ...(prevBal ?? {}),
                amount: s.bankSum,
                creditDebt: s.creditDebt,
                remainingCreditLimit: s.remainingCreditLimit,
                installmentMonthlyTotal: s.installmentMonthlyTotal,
                activeInstallmentCount: s.activeInstallmentCount,
                autoNote: autoText,
              },
            },
          },
        },
      };
    });
  };

  const deleteCardSnapshot = (dateKey: string) => {
    setAppState((prev) => {
      const nextHistory = pushHistorySnapshot(prev, 'Mutabakat kaydı silindi');
      const ensured = ensureMonthExists(prev, selectedMonthKey);
      const currentMonth = ensured.months[selectedMonthKey];
      const nextSnaps = { ...currentMonth.cardSnapshots };
      const nextBalances = { ...(currentMonth.dailyBalances ?? {}) };
      delete nextSnaps[dateKey];
      delete nextBalances[dateKey];
      return {
        ...ensured,
        history: nextHistory,
        months: {
          ...ensured.months,
          [selectedMonthKey]: {
            ...currentMonth,
            cardSnapshots: nextSnaps,
            dailyBalances: nextBalances,
          },
        },
      };
    });
  };

  const changeGeneralSavings = (
    type: 'add' | 'withdraw',
    amount: number,
    note?: string
  ) => {
    setAppState((prev) => {
      const nextHistory = pushHistorySnapshot(
        prev,
        type === 'add' ? `Birikime eklendi: ${formatTRY(amount)}` : `Birikimden çekildi: ${formatTRY(amount)}`
      );
      const nextSavings =
        type === 'add'
          ? Math.round((prev.generalSavings + amount) * 100) / 100
          : Math.max(0, Math.round((prev.generalSavings - amount) * 100) / 100);

      const newLog = {
        id: createId(),
        dateKey: getTodayDateKey(),
        type,
        amount,
        note,
      };
      return {
        ...prev,
        generalSavings: nextSavings,
        savingsLogs: [newLog, ...prev.savingsLogs].slice(0, 50),
        history: nextHistory,
      };
    });
  };

  const updateGoals = (goals: GoalItem[]) => {
    setAppState((prev) => ({
      ...prev,
      goals,
      history: pushHistorySnapshot(prev, 'Birikim hedefleri güncellendi'),
    }));
  };

  if (!isLoaded) {
    return (
      <SafeAreaView style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={COLORS.primary} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <View style={styles.topBar}>
        <Pressable style={styles.monthArrow} onPress={() => handleChangeMonth(-1)}>
          <Ionicons name="chevron-back" size={20} color={COLORS.text} />
        </Pressable>

        <Pressable onPress={handleJumpToday} style={styles.monthCenter}>
          <Text style={styles.monthTitle}>{formatMonthLabel(selectedMonthKey)}</Text>
          {selectedMonthKey !== getCurrentMonthKey() ? (
            <Text style={styles.todayHint}>Bugüne dönmek için dokun</Text>
          ) : null}
        </Pressable>

        <Pressable style={styles.monthArrow} onPress={() => handleChangeMonth(1)}>
          <Ionicons name="chevron-forward" size={20} color={COLORS.text} />
        </Pressable>
      </View>

      <View style={styles.content}>
        {activeTab === 'overview' && (
          <OverviewTab
            month={activeMonth}
            cards={appState.cards}
            history={appState.history ?? []}
            onUndoLastAction={handleUndoLastAction}
            onSaveIncome={saveIncome}
            onToggleIncomeConfirmed={toggleIncomeConfirmed}
            onDeleteIncome={deleteIncome}
          />
        )}
        {activeTab === 'expenses' && (
          <ExpensesTab
            month={activeMonth}
            cards={appState.cards}
            totalCardBalance={totalBankBalance}
            onSaveSubscription={saveSubscription}
            onToggleSubscriptionCharged={toggleSubscriptionCharged}
            onDeleteSubscription={deleteSubscription}
            onSaveDailyExpense={saveDailyExpense}
            onDeleteExpenseDetail={deleteExpenseDetail}
            onClearDailyExpense={clearDailyExpense}
            onUpdateDailyBalance={updateDailyBalance}
          />
        )}
        {activeTab === 'cards' && (
          <CardsTab
            month={activeMonth}
            cards={appState.cards}
            onUpdateCards={updateCards}
            onPayCreditDebt={payCreditDebt}
            onAddInstallment={addCreditInstallment}
            onDeleteInstallment={deleteCreditInstallment}
            onSaveSnapshot={saveCardSnapshot}
            onResetBaseline={resetBaselineAnchor}
            onDeleteSnapshot={deleteCardSnapshot}
          />
        )}
        {activeTab === 'goals' && (
          <GoalsTab
            generalSavings={appState.generalSavings}
            savingsLogs={appState.savingsLogs}
            goals={appState.goals}
            onChangeGeneralSavings={changeGeneralSavings}
            onUpdateGoals={updateGoals}
          />
        )}
      </View>

      <View style={styles.tabBar}>
        {TABS.map((tab) => {
          const isActive = activeTab === tab.key;
          return (
            <Pressable
              key={tab.key}
              style={styles.tabItem}
              onPress={() => setActiveTab(tab.key)}
            >
              <Ionicons
                name={isActive ? tab.activeIcon : tab.icon}
                size={22}
                color={isActive ? COLORS.primary : COLORS.subtext}
              />
              <Text
                style={[
                  styles.tabLabel,
                  { color: isActive ? COLORS.primary : COLORS.subtext },
                ]}
              >
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.bg,
  },
  container: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: COLORS.card,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  monthArrow: {
    padding: 8,
    borderRadius: 10,
    backgroundColor: COLORS.neutralSoft,
  },
  monthCenter: {
    alignItems: 'center',
  },
  monthTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: COLORS.text,
  },
  todayHint: {
    fontSize: 10,
    color: COLORS.primary,
    marginTop: 1,
  },
  content: {
    flex: 1,
  },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: COLORS.card,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingVertical: 8,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  tabLabel: {
    fontSize: 11,
    fontWeight: '600',
  },
});
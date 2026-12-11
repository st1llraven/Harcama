import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import {
  FONT_FAMILY,
  fontWeightStyle,
  LIQUID_GLASS_WEB,
  ThemeColors,
  useAppTheme,
} from '../theme/styles';
import CheckToggle from './CheckToggle';
import LiquidBackdrop from './LiquidBackdrop';
import SpendingChart from './SpendingChart';
import {
  AppState,
  CardItem,
  DailySpendableConfig,
  ExpenseCategoryType,
  ExpenseDetailItem,
  MonthData,
  TabKey,
} from '../types/budget';
import {
  addDaysToDateKey,
  buildCalendarCells,
  calculateDailySpendable,
  calculateMonthMetrics,
  collectScheduledPayments,
  confirmAction,
  formatDateLabel,
  formatMonthLabel,
  formatTRY,
  getCurrentMonthKey,
  getDaysInMonth,
  getTodayDateKey,
  isDurationActiveInMonth,
  pad2,
  parseAmount,
  WEEKDAYS_TR,
} from '../utils/budgetUtils';
import AppModal from './AppModal';
import { getCreditAvailableLimit } from './CardsTab';
import {
  DailyExpenseSaveInput,
  EXPENSE_CATEGORIES,
  ExpenseChargeSourceType,
  IncomeSaveInput,
} from './ExpensesTab';

const DEFAULT_LOW_BUDGET_THRESHOLD = 4000;

interface Props {
  appState: AppState;
  month: MonthData;
  cards: CardItem[];
  lowBalanceThreshold?: number;
  dailySpendableConfig?: DailySpendableConfig;
  lastUsedExpenseCardId?: string;
  lastUsedExpenseSourceType?: ExpenseChargeSourceType;
  privacyMode?: boolean;
  autoCountPastNoSpendDays?: boolean;
  onOpenQuickNumpad?: () => void;
  onOpenSettings: () => void;
  onNavigateTab: (tab: TabKey) => void;
  onSaveIncome: (input: IncomeSaveInput) => void;
  onToggleIncomeConfirmed: (incomeId: string) => void;
  onDeleteIncome: (incomeId: string) => void;
  onToggleSubscriptionCharged: (subId: string, deductWhenCharging?: boolean) => void;
  onSaveDailyExpense: (input: DailyExpenseSaveInput) => void;
  onDeleteExpenseDetail: (dateKey: string, itemId: string) => void;
  onToggleNoSpendDay?: (dateKey: string, dailyLimit?: number) => void;
}

function sanitizeNumericTyping(nextText: string, prevText: string): string {
  const digitsAndSep = nextText.replace(/[^0-9.,]/g, '');
  if (!digitsAndSep) return '';
  if (
    (prevText === '0' || prevText === '0,00' || prevText === '0.00') &&
    digitsAndSep.startsWith('0') &&
    digitsAndSep.length > 1 &&
    !digitsAndSep.startsWith('0,') &&
    !digitsAndSep.startsWith('0.')
  ) {
    return digitsAndSep.replace(/^0+/, '');
  }
  if (
    digitsAndSep.length > 1 &&
    digitsAndSep.startsWith('0') &&
    !digitsAndSep.startsWith('0,') &&
    !digitsAndSep.startsWith('0.')
  ) {
    return digitsAndSep.replace(/^0+/, '');
  }
  return digitsAndSep;
}

function hasAnyMonthData(month: MonthData): boolean {
  const hasIncome = (month.incomes?.length ?? 0) > 0;
  const hasSub = (month.subscriptions?.length ?? 0) > 0;
  const hasExpense = Object.keys(month.dailyExpenses ?? {}).length > 0;
  const hasBalance = Object.keys(month.dailyBalances ?? {}).length > 0;
  return hasIncome || hasSub || hasExpense || hasBalance;
}

const CATEGORY_ICONS: Record<string, keyof typeof Ionicons.glyphMap> = {
  Yemek: 'restaurant-outline',
  Market: 'cart-outline',
  Ulaşım: 'car-outline',
  Alışveriş: 'bag-handle-outline',
  Faturalar: 'receipt-outline',
  Eğlence: 'game-controller-outline',
  Sağlık: 'heart-outline',
  Diğer: 'pricetag-outline',
};

function splitCurrencyParts(value: number): { intPart: string; decPart: string } {
  const safe = Number.isFinite(value) ? value : 0;
  const isNeg = safe < 0;
  const abs = Math.abs(Math.round(safe * 100) / 100);
  const [i, d] = abs.toFixed(2).split('.');
  const withDots = i.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return {
    intPart: `${isNeg ? '-' : ''}${withDots}`,
    decPart: `,${d} ₺`,
  };
}

export default function OverviewTab({
  appState,
  month,
  cards,
  lowBalanceThreshold = DEFAULT_LOW_BUDGET_THRESHOLD,
  lastUsedExpenseCardId,
  lastUsedExpenseSourceType,
  privacyMode = false,
  autoCountPastNoSpendDays = false,
  onOpenQuickNumpad,
  onOpenSettings,
  onNavigateTab,
  onSaveIncome,
  onToggleIncomeConfirmed,
  onDeleteIncome,
  onToggleSubscriptionCharged,
  onSaveDailyExpense,
  onDeleteExpenseDetail,
  onToggleNoSpendDay,
}: Props) {
  const { colors: COLORS, sharedStyles, isDark } = useAppTheme();
  const { width: windowWidth } = useWindowDimensions();
  const isNarrow = windowWidth < 380;
  const styles = useMemo(
    () => createStyles(COLORS, isDark, isNarrow),
    [COLORS, isDark, isNarrow]
  );
  const fmt = (val: number) => (privacyMode ? '•••• ₺' : formatTRY(val));
  const metrics = calculateMonthMetrics(month);
  const currentMonthKey = getCurrentMonthKey();
  const todayKey = getTodayDateKey();
  const isCurrentMonth = todayKey.startsWith(month.monthKey);
  const isPastMonth = month.monthKey < currentMonthKey;
  const isFutureMonth = month.monthKey > currentMonthKey;
  const currentDay = new Date().getDate();
  const calendarCells = buildCalendarCells(month.monthKey);

  const bankCards = cards.filter((c) => c.kind !== 'credit');
  const creditCards = cards.filter((c) => c.kind === 'credit');
  const hasAnyChargeSource = bankCards.length > 0 || creditCards.length > 0;

  const totalCashOnHand =
    Math.round(bankCards.reduce((sum, c) => sum + c.balance, 0) * 100) / 100;
  const totalCreditDebt =
    Math.round(creditCards.reduce((sum, c) => sum + c.balance, 0) * 100) / 100;
  const totalRemainingCreditLimit =
    Math.round(
      creditCards.reduce((sum, c) => sum + getCreditAvailableLimit(c), 0) * 100
    ) / 100;

  const activeMonthIncomes = month.incomes.filter((i) =>
    isDurationActiveInMonth(i, month.monthKey)
  );
  const activeMonthSubscriptions = month.subscriptions.filter((s) =>
    isDurationActiveInMonth(s, month.monthKey)
  );
  const activeInstallmentsForMonth = creditCards
    .flatMap((c) => c.installments ?? [])
    .filter(
      (ins) =>
        ins.remainingCount > 0 &&
        (!ins.endMonthKey || ins.endMonthKey >= month.monthKey)
    );

  const recordedBalanceDates = Array.from(
    new Set([
      ...Object.keys(month.dailyBalances ?? {}),
      ...Object.keys(month.cardSnapshots ?? {}),
    ])
  ).sort();
  const latestBalanceDateKey =
    recordedBalanceDates.length > 0
      ? recordedBalanceDates[recordedBalanceDates.length - 1]
      : null;

  const shouldDefaultDeductForDate = (dateKey: string, hasSource: boolean) => {
    if (!hasSource) return false;
    if (!latestBalanceDateKey) return true;
    return dateKey >= latestBalanceDateKey;
  };

  const isBillingDayBeforeLatestBalance = (billingDay: number) => {
    if (!latestBalanceDateKey) return false;
    const clampedDay = Math.min(billingDay, getDaysInMonth(month.monthKey));
    const billingDateKey = `${month.monthKey}-${pad2(clampedDay)}`;
    return billingDateKey < latestBalanceDateKey;
  };

  const spendable = useMemo(() => calculateDailySpendable(appState), [appState]);
  const targetDaySummary = {
    targetDay: spendable.targetDay,
    daysRemaining: spendable.daysRemaining,
    committed: spendable.committedPayments,
    net: spendable.netSpendable,
    daily: spendable.dailyLimit,
  };

  const todayIncomes = isCurrentMonth
    ? activeMonthIncomes.filter(
        (inc) =>
          inc.isConfirmed !== false &&
          Math.min(inc.payDay, metrics.daysInMonth) === currentDay
      )
    : [];
  const todayIncomeTotal =
    Math.round(todayIncomes.reduce((sum, i) => sum + i.amount, 0) * 100) / 100;

  const todayExpenseEntry = isCurrentMonth
    ? month.dailyExpenses[todayKey]
    : undefined;
  const todayExpenseItems: ExpenseDetailItem[] =
    todayExpenseEntry?.items && todayExpenseEntry.items.length > 0
      ? todayExpenseEntry.items
      : todayExpenseEntry && todayExpenseEntry.amount > 0
      ? [
          {
            id: 'legacy-today',
            amount: todayExpenseEntry.amount,
            category: 'Diğer',
            note: todayExpenseEntry.note,
            cardId: todayExpenseEntry.cardId,
            appliedCardId: todayExpenseEntry.appliedCardId,
            appliedAmount: todayExpenseEntry.appliedAmount,
          },
        ]
      : [];

  const todayChargedSubs = isCurrentMonth
    ? activeMonthSubscriptions.filter(
        (sub) =>
          sub.isActive &&
          sub.isCharged !== false &&
          Math.min(sub.billingDay, metrics.daysInMonth) === currentDay
      )
    : [];

  const todayExpensesOnlyTotal =
    Math.round(todayExpenseItems.reduce((s, it) => s + it.amount, 0) * 100) / 100;
  const todaySubsTotal =
    Math.round(todayChargedSubs.reduce((s, it) => s + it.amount, 0) * 100) / 100;
  const todayTotalOutflow =
    Math.round((todayExpensesOnlyTotal + todaySubsTotal) * 100) / 100;

  const dailyBudgetBase = isCurrentMonth
    ? spendable.dailyLimit
    : metrics.referenceDailyLimit;
  const todaySpendPct = isCurrentMonth
    ? spendable.spentPct
    : dailyBudgetBase > 0
    ? Math.round((todayTotalOutflow / dailyBudgetBase) * 100)
    : todayTotalOutflow > 0
    ? 100
    : 0;
  const todayBarWidth = Math.min(100, Math.max(0, todaySpendPct));
  const isOverDailyLimit = isCurrentMonth
    ? spendable.isOverLimit
    : dailyBudgetBase > 0 && todayTotalOutflow > dailyBudgetBase;

  const plannedIncomeSum =
    Math.round(
      activeMonthIncomes
        .filter((i) => i.isRecurring !== false)
        .reduce((s, i) => s + i.amount, 0) * 100
    ) / 100;
  const pendingSubscriptionsSum =
    Math.round(
      activeMonthSubscriptions
        .filter((s) => s.isActive !== false && s.isCharged === false)
        .reduce((s, x) => s + x.amount, 0) * 100
    ) / 100;
  const plannedInstallmentSum =
    Math.round(
      activeInstallmentsForMonth.reduce((s, ins) => s + ins.monthlyAmount, 0) * 100
    ) / 100;
  const projectedRemainingBudget =
    Math.round(
      (plannedIncomeSum - pendingSubscriptionsSum - plannedInstallmentSum) * 100
    ) / 100;
  const projectedDailyBudget =
    Math.round(
      (projectedRemainingBudget / Math.max(1, metrics.daysInMonth)) * 100
    ) / 100;

  const dueIncomes = isCurrentMonth
    ? activeMonthIncomes.filter(
        (item) =>
          item.isRecurring !== false &&
          item.isConfirmed === false &&
          Math.min(item.payDay, metrics.daysInMonth) <= currentDay
      )
    : [];

  const dueSubs = isCurrentMonth
    ? activeMonthSubscriptions.filter(
        (s) =>
          s.isActive &&
          s.isCharged === false &&
          Math.min(s.billingDay, metrics.daysInMonth) <= currentDay
      )
    : [];

  const upcomingPayments = useMemo(
    () =>
      isCurrentMonth
        ? collectScheduledPayments(
            appState,
            todayKey,
            addDaysToDateKey(todayKey, 7),
            todayKey
          )
        : [],
    [appState, isCurrentMonth, todayKey]
  );
  const upcomingTotal =
    Math.round(upcomingPayments.reduce((s, x) => s + x.amount, 0) * 100) / 100;

  const effectiveThreshold =
    typeof lowBalanceThreshold === 'number' && Number.isFinite(lowBalanceThreshold)
      ? lowBalanceThreshold
      : DEFAULT_LOW_BUDGET_THRESHOLD;
  const isBudgetBelowThreshold =
    !isFutureMonth && totalCashOnHand < effectiveThreshold;

  const [detailSheetType, setDetailSheetType] = useState<'income' | 'expense' | null>(
    null
  );
  const [upcomingSheetVisible, setUpcomingSheetVisible] = useState(false);

  const [expModalVisible, setExpModalVisible] = useState(false);
  const [expEditingId, setExpEditingId] = useState<string | null>(null);
  const [expDateKey, setExpDateKey] = useState<string>(todayKey);
  const [expDatePickerOpen, setExpDatePickerOpen] = useState(false);
  const [expAmount, setExpAmount] = useState('');
  const [expCategory, setExpCategory] = useState<ExpenseCategoryType>('Yemek');
  const [expNote, setExpNote] = useState('');
  const [expSourceType, setExpSourceType] =
    useState<ExpenseChargeSourceType>('debit');
  const [expDeduct, setExpDeduct] = useState(false);
  const [expCardId, setExpCardId] = useState<string | undefined>(undefined);
  const [expError, setExpError] = useState('');

  const [incModalVisible, setIncModalVisible] = useState(false);
  const [incDateKey, setIncDateKey] = useState<string>(todayKey);
  const [incDatePickerOpen, setIncDatePickerOpen] = useState(false);
  const [incName, setIncName] = useState('');
  const [incAmount, setIncAmount] = useState('');
  const [incDuration, setIncDuration] = useState('');
  const [incIsRecurring, setIncIsRecurring] = useState(false);
  const [incApplyToCard, setIncApplyToCard] = useState(false);
  const [incCardId, setIncCardId] = useState<string | undefined>(undefined);
  const [incError, setIncError] = useState('');

  const defaultActionDate = isCurrentMonth ? todayKey : `${month.monthKey}-01`;

  const openQuickExpenseModal = (editItem?: ExpenseDetailItem, dateOverride?: string) => {
    const targetDate = dateOverride ?? defaultActionDate;
    setExpDateKey(targetDate);
    setExpDatePickerOpen(false);
    setExpError('');

    if (editItem) {
      setExpEditingId(editItem.id);
      setExpAmount(editItem.amount > 0 ? String(editItem.amount) : '');
      setExpCategory(editItem.category ?? 'Diğer');
      setExpNote(editItem.note ?? '');
      const candId = editItem.appliedCardId ?? editItem.cardId;
      const matchedCredit = creditCards.find((c) => c.id === candId);
      const matchedBank = bankCards.find((c) => c.id === candId);
      if (matchedCredit) {
        setExpSourceType('credit');
        setExpCardId(matchedCredit.id);
        setExpDeduct(Boolean(editItem.appliedCardId));
      } else if (matchedBank) {
        setExpSourceType('debit');
        setExpCardId(matchedBank.id);
        setExpDeduct(Boolean(editItem.appliedCardId));
      } else {
        setExpSourceType('debit');
        setExpCardId(bankCards[0]?.id ?? creditCards[0]?.id);
        setExpDeduct(false);
      }
    } else {
      setExpEditingId(null);
      setExpAmount('');
      setExpCategory('Yemek');
      setExpNote('');
      const prefCard =
        lastUsedExpenseCardId &&
        cards.find((c) => c.id === lastUsedExpenseCardId);
      if (prefCard) {
        const nextSrc: ExpenseChargeSourceType =
          prefCard.kind === 'credit' ? 'credit' : 'debit';
        setExpSourceType(lastUsedExpenseSourceType ?? nextSrc);
        setExpCardId(prefCard.id);
        setExpDeduct(shouldDefaultDeductForDate(targetDate, true));
      } else if (bankCards.length > 0) {
        setExpSourceType('debit');
        setExpCardId(bankCards[0].id);
        setExpDeduct(shouldDefaultDeductForDate(targetDate, true));
      } else if (creditCards.length > 0) {
        setExpSourceType('credit');
        setExpCardId(creditCards[0].id);
        setExpDeduct(shouldDefaultDeductForDate(targetDate, true));
      } else {
        setExpSourceType('debit');
        setExpCardId(undefined);
        setExpDeduct(false);
      }
    }
    setExpModalVisible(true);
  };

  const handleSelectQuickExpDate = (dateKey: string) => {
    setExpDateKey(dateKey);
    setExpDatePickerOpen(false);
    if (!expEditingId) {
      setExpDeduct(shouldDefaultDeductForDate(dateKey, hasAnyChargeSource));
    }
  };

  const handleSelectQuickExpSource = (nextType: ExpenseChargeSourceType) => {
    setExpSourceType(nextType);
    if (nextType === 'debit') {
      if (!bankCards.some((c) => c.id === expCardId)) {
        setExpCardId(bankCards[0]?.id);
      }
    } else {
      if (!creditCards.some((c) => c.id === expCardId)) {
        setExpCardId(creditCards[0]?.id);
      }
    }
  };

  const handleSaveQuickExpense = () => {
    const parsed = parseAmount(expAmount);
    if (parsed === null || parsed <= 0) {
      setExpError('Geçerli bir tutar girin.');
      return;
    }
    if (expDeduct && !expCardId) {
      setExpError(expSourceType === 'credit' ? 'Kredi kartı seçin.' : 'Banka kartı seçin.');
      return;
    }
    const isDebit = expDeduct && expSourceType === 'debit';
    const isCredit = expDeduct && expSourceType === 'credit';

    if (isDebit && expCardId) {
      const card = bankCards.find((c) => c.id === expCardId);
      if (card && parsed > card.balance) {
        setExpError(`${card.name} bakiyesi yetersiz (${formatTRY(card.balance)}).`);
        return;
      }
    }
    if (isCredit && expCardId) {
      const card = creditCards.find((c) => c.id === expCardId);
      const avail = card ? getCreditAvailableLimit(card) : 0;
      if (card && parsed > avail) {
        setExpError(`${card.name} kalan limiti yetersiz (${formatTRY(avail)}).`);
        return;
      }
    }

    onSaveDailyExpense({
      dateKey: expDateKey,
      itemId: expEditingId ?? undefined,
      amount: parsed,
      category: expCategory,
      note: expNote.trim() || undefined,
      cardId: expCardId,
      sourceType: expSourceType,
      deductFromCard: isDebit,
      deductFromCredit: isCredit,
    });
    setExpModalVisible(false);
  };

  const openQuickIncomeModal = () => {
    const defaultCard = bankCards[0]?.id;
    setIncDateKey(defaultActionDate);
    setIncDatePickerOpen(false);
    setIncName('');
    setIncAmount('');
    setIncDuration('');
    setIncIsRecurring(false);
    setIncCardId(defaultCard);
    setIncApplyToCard(!isFutureMonth && Boolean(defaultCard));
    setIncError('');
    setIncModalVisible(true);
  };

  const handleSaveQuickIncome = () => {
    const parsed = parseAmount(incAmount);
    const trimmed = incName.trim() || (incIsRecurring ? 'Düzenli Gelir' : 'Ek Gelir');
    const dayNum = Number(incDateKey.split('-')[2]) || 1;
    const parsedDuration = incDuration.trim()
      ? Math.max(0, Math.floor(Number(incDuration.replace(',', '.')) || 0))
      : undefined;
    const durationMonths =
      parsedDuration && parsedDuration > 0 ? parsedDuration : undefined;

    if (parsed === null || parsed <= 0) {
      setIncError('Geçerli bir tutar girin.');
      return;
    }
    if (incApplyToCard && !incCardId) {
      setIncError('Banka kartı seçin.');
      return;
    }

    onSaveIncome({
      name: trimmed,
      amount: parsed,
      payDay: dayNum,
      durationMonths: incIsRecurring ? durationMonths : undefined,
      isRecurring: incIsRecurring,
      isConfirmed: !isFutureMonth,
      cardId: incCardId,
      applyToCard: incApplyToCard && Boolean(incCardId),
    });
    setIncModalVisible(false);
  };

  const getCardName = (cardId?: string) => {
    if (!cardId) return null;
    return cards.find((c) => c.id === cardId)?.name ?? null;
  };

  const categoryTotals = useMemo(() => {
    const map: Record<string, number> = {};
    for (const entry of Object.values(month.dailyExpenses ?? {})) {
      if (Array.isArray(entry.items) && entry.items.length > 0) {
        for (const it of entry.items) {
          const cat = it.category ?? 'Diğer';
          map[cat] = (map[cat] ?? 0) + it.amount;
        }
      } else if (entry?.amount > 0) {
        map['Diğer'] = (map['Diğer'] ?? 0) + entry.amount;
      }
    }
    return Object.entries(map)
      .map(([category, total]) => ({
        category,
        total: Math.round(total * 100) / 100,
      }))
      .sort((a, b) => b.total - a.total);
  }, [month.dailyExpenses]);

  const heroAmountParts = splitCurrencyParts(
    isFutureMonth ? projectedRemainingBudget : totalCashOnHand
  );

  // Dinamik Harcamasız Gün & Limitten Az Harcanan Gün Hesabı (her gün kendi limit snapshot'ı ile)
  const dayPerformanceStats = useMemo(() => {
    const daysInMonth = getDaysInMonth(month.monthKey);
    const todayNum = isCurrentMonth ? new Date().getDate() : daysInMonth;
    const endDay = isFutureMonth ? 0 : todayNum;
    let noSpendCount = 0;
    let underLimitCount = 0;

    for (let d = 1; d <= endDay; d += 1) {
      const dKey = `${month.monthKey}-${pad2(d)}`;
      const spent = month.dailyExpenses[dKey]?.amount ?? 0;
      const markedNoSpend = Boolean(month.noSpendDays?.[dKey]);
      if (spent === 0) {
        if (
          markedNoSpend ||
          (autoCountPastNoSpendDays && (!isCurrentMonth || d < todayNum))
        ) {
          noSpendCount += 1;
        }
      } else {
        const snapLimit =
          month.dailyLimitSnapshots?.[dKey] ??
          (dKey === todayKey ? dailyBudgetBase : metrics.referenceDailyLimit);
        if (snapLimit > 0 && spent <= snapLimit) {
          underLimitCount += 1;
        }
      }
    }
    return { noSpendCount, underLimitCount };
  }, [
    month.monthKey,
    month.dailyExpenses,
    month.noSpendDays,
    month.dailyLimitSnapshots,
    isCurrentMonth,
    isFutureMonth,
    autoCountPastNoSpendDays,
    todayKey,
    dailyBudgetBase,
    metrics.referenceDailyLimit,
  ]);

  const isTodayNoSpend = Boolean(month.noSpendDays?.[todayKey]);

  const isExpDateOlder = Boolean(
    latestBalanceDateKey && expDateKey < latestBalanceDateKey && !expEditingId
  );

  if (isPastMonth && !hasAnyMonthData(month)) {
    return (
      <ScrollView
        contentContainerStyle={sharedStyles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.emptyCard}>
          <Ionicons name="folder-open-outline" size={26} color={COLORS.subtext} />
          <Text style={styles.emptyTitle}>Kayıt Yok</Text>
          <Text style={styles.emptySub}>{formatMonthLabel(month.monthKey)}</Text>
        </View>
      </ScrollView>
    );
  }

  return (
    <ScrollView
      style={styles.pageScroll}
      contentContainerStyle={styles.pageContent}
      showsVerticalScrollIndicator={false}
    >
      {/* Seamless Liquid Glass Fade Hero */}
      <View style={styles.heroWrap}>
        <LiquidBackdrop variant="hero" />
        <View style={styles.heroInner}>
          <View style={styles.heroCenterBlock}>
            <Text style={styles.heroLabel} numberOfLines={1}>
              {isFutureMonth ? 'Öngörülen Net Bakiye' : 'Güncel Kalan Para'}
            </Text>
            <View style={styles.heroAmountSplitRow}>
              {privacyMode ? (
                <Text style={styles.heroAmount} numberOfLines={1}>
                  •••••• ₺
                </Text>
              ) : (
                <>
                  <Text
                    style={styles.heroAmount}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.68}
                  >
                    {heroAmountParts.intPart}
                  </Text>
                  <Text style={styles.heroAmountDec}>{heroAmountParts.decPart}</Text>
                </>
              )}
            </View>

            <Pressable
              style={({ pressed }) => [
                styles.limitPill,
                pressed && { opacity: 0.85, transform: [{ scale: 0.97 }] },
              ]}
              onPress={() => onNavigateTab('cards')}
              accessibilityRole="button"
              accessibilityLabel="Kalan limit ve kart detaylarına git"
            >
              <Ionicons name="card-outline" size={13} color={COLORS.heroSubtext} />
              <Text style={styles.limitPillLabel} numberOfLines={1}>
                Kalan Limit{' '}
                <Text style={styles.limitPillVal}>
                  {fmt(totalRemainingCreditLimit)}
                </Text>
              </Text>
              {totalCreditDebt > 0 ? (
                <>
                  <View style={styles.limitPillDot} />
                  <Text style={styles.limitPillSub} numberOfLines={1}>
                    Borç {fmt(totalCreditDebt)}
                  </Text>
                </>
              ) : null}
              <Ionicons name="chevron-forward" size={13} color={COLORS.heroMuted} />
            </Pressable>
          </View>

          <View style={styles.dailyBox}>
            <View style={styles.dailyHeaderRow}>
              <Text style={styles.dailyTitle} numberOfLines={1}>
                {isFutureMonth ? 'Öngörülen Günlük Pay' : 'Günlük Harcayabileceğin'}
              </Text>
              <Text style={styles.dailyHeroAmount} numberOfLines={1}>
                {fmt(isFutureMonth ? projectedDailyBudget : dailyBudgetBase)}
              </Text>
            </View>

            {isCurrentMonth ? (
              <>
                <View style={styles.ratioTrack}>
                  <View
                    style={[
                      styles.ratioFill,
                      {
                        width: `${todayBarWidth}%`,
                        backgroundColor: isOverDailyLimit
                          ? '#F87171'
                          : todaySpendPct >= 75
                          ? '#FBBF24'
                          : '#34D399',
                      },
                    ]}
                  />
                </View>
                <View style={styles.ratioMetaRow}>
                  <Text style={styles.ratioMetaText} numberOfLines={1}>
                    Bugün {fmt(todayTotalOutflow)} / {fmt(dailyBudgetBase)}
                  </Text>
                  <Text
                    style={[
                      styles.ratioPctText,
                      {
                        color: isOverDailyLimit
                          ? COLORS.heroNegative
                          : COLORS.heroPositive,
                      },
                    ]}
                    numberOfLines={1}
                  >
                    %{todaySpendPct}
                  </Text>
                </View>
              </>
            ) : null}
          </View>

          {isCurrentMonth ? (
            <Pressable style={styles.targetFooterRow} onPress={onOpenSettings}>
              <Text style={styles.targetFooterText} numberOfLines={1}>
                Hedef: {targetDaySummary.targetDay}. gün ({targetDaySummary.daysRemaining}{' '}
                gün) · Kesin Ödeme: -{fmt(targetDaySummary.committed)}
              </Text>
              <Ionicons name="create-outline" size={14} color={COLORS.heroMuted} />
            </Pressable>
          ) : null}
        </View>
      </View>

      <View style={styles.bodyContainer}>
        {isBudgetBelowThreshold ? (
          <Pressable style={styles.lowBudgetStrip} onPress={onOpenSettings}>
            <Ionicons name="alert-circle" size={16} color={COLORS.red} />
            <Text style={styles.lowBudgetStripText} numberOfLines={1}>
              Banka bakiyesi {fmt(effectiveThreshold)} alt sınırının altında
            </Text>
            <Ionicons name="settings-outline" size={14} color={COLORS.red} />
          </Pressable>
        ) : null}

        {dueIncomes.length > 0 || dueSubs.length > 0 ? (
          <View style={styles.dueStripCard}>
            {dueIncomes.map((inc) => (
              <View key={inc.id} style={styles.dueStripRow}>
                <Text style={[styles.dueStripText, styles.flexShrink1]} numberOfLines={1}>
                  Gelir bekliyor: {inc.name} ({fmt(inc.amount)})
                </Text>
                <Pressable
                  style={styles.dueApproveBtn}
                  onPress={() => onToggleIncomeConfirmed(inc.id)}
                >
                  <Text style={styles.dueApproveText}>Yattı</Text>
                </Pressable>
              </View>
            ))}
            {dueSubs.map((sub) => (
              <View key={sub.id} style={styles.dueStripRow}>
                <Text style={[styles.dueStripText, styles.flexShrink1]} numberOfLines={1}>
                  Abonelik günü: {sub.name} ({fmt(sub.amount)})
                </Text>
                <Pressable
                  style={styles.dueApproveBtn}
                  onPress={() => {
                    const shouldDeduct =
                      !isBillingDayBeforeLatestBalance(sub.billingDay) &&
                      Boolean(sub.cardId);
                    onToggleSubscriptionCharged(sub.id, shouldDeduct);
                  }}
                >
                  <Text style={styles.dueApproveText}>Çekildi</Text>
                </Pressable>
              </View>
            ))}
          </View>
        ) : null}

      {upcomingPayments.length > 0 ? (
        <Pressable
          style={styles.upcomingStrip}
          onPress={() => setUpcomingSheetVisible(true)}
        >
          <Ionicons name="time-outline" size={16} color={COLORS.amber} />
          <Text style={styles.upcomingStripText} numberOfLines={1}>
            Yaklaşan: {upcomingPayments.length} ödeme · {fmt(upcomingTotal)}
          </Text>
          <Ionicons name="chevron-forward" size={15} color={COLORS.subtext} />
        </Pressable>
      ) : null}

      <View style={styles.quickActionRow}>
        <Pressable
          style={({ pressed }) => [
            styles.pillActionBtn,
            pressed && { opacity: 0.85, transform: [{ scale: 0.98 }] },
          ]}
          onPress={openQuickIncomeModal}
          accessibilityRole="button"
          accessibilityLabel="Gelir ekle"
        >
          <Ionicons name="arrow-up-outline" size={16} color={COLORS.green} />
          <Text style={styles.pillActionText} numberOfLines={1}>
            Gelir Ekle
          </Text>
        </Pressable>

        <Pressable
          style={({ pressed }) => [
            styles.pillCenterIconBtn,
            pressed && { opacity: 0.85, transform: [{ scale: 0.94 }] },
          ]}
          onPress={() => (onOpenQuickNumpad ? onOpenQuickNumpad() : openQuickExpenseModal())}
          accessibilityRole="button"
          accessibilityLabel="Hızlı harcama numpad aç"
        >
          <Ionicons
            name="flash"
            size={19}
            color={isDark ? '#38BDF8' : COLORS.primary}
          />
        </Pressable>

        <Pressable
          style={({ pressed }) => [
            styles.pillActionBtn,
            pressed && { opacity: 0.85, transform: [{ scale: 0.98 }] },
          ]}
          onPress={() => openQuickExpenseModal()}
          accessibilityRole="button"
          accessibilityLabel="Gider ekle"
        >
          <Ionicons name="arrow-down-outline" size={16} color={COLORS.red} />
          <Text style={styles.pillActionText} numberOfLines={1}>
            Gider Ekle
          </Text>
        </Pressable>
      </View>

      <View style={sharedStyles.card}>
        <View style={styles.todayHeaderRow}>
          <Text style={sharedStyles.sectionTitle} numberOfLines={1}>
            {isCurrentMonth ? 'Bugünün Özeti' : `${formatMonthLabel(month.monthKey)} Özeti`}
          </Text>
          <Text style={styles.todayDateTag} numberOfLines={1}>
            {isCurrentMonth ? formatDateLabel(todayKey) : 'Aylık'}
          </Text>
        </View>

        {isCurrentMonth && todayIncomeTotal === 0 && todayTotalOutflow === 0 ? (
          <View style={styles.calmEmptyWrap}>
            <Text style={styles.calmEmptyText}>
              {isTodayNoSpend
                ? 'Harika! Bugün harcama yapılmadı olarak işaretlendi.'
                : 'Bugün henüz gelir veya gider yok.'}
            </Text>
            {onToggleNoSpendDay ? (
              <Pressable
                style={({ pressed }) => [
                  styles.noSpendBtn,
                  isTodayNoSpend && styles.noSpendBtnActive,
                  pressed && { opacity: 0.85, transform: [{ scale: 0.97 }] },
                ]}
                onPress={() => onToggleNoSpendDay(todayKey, dailyBudgetBase)}
                accessibilityRole="button"
                accessibilityLabel="Bugün harcamadım olarak işaretle"
              >
                <Ionicons
                  name={isTodayNoSpend ? 'checkmark-circle' : 'snow-outline'}
                  size={16}
                  color={isTodayNoSpend ? COLORS.noSpend : COLORS.text}
                />
                <Text
                  style={[
                    styles.noSpendBtnText,
                    isTodayNoSpend && { color: COLORS.noSpend },
                  ]}
                >
                  {isTodayNoSpend ? 'Harcamadım ✓' : 'Bugün Harcamadım'}
                </Text>
              </Pressable>
            ) : null}
          </View>
        ) : (
          <View style={styles.summaryTilesRow}>
            <Pressable
              style={[styles.summaryTile, { backgroundColor: COLORS.greenSoft }]}
              onPress={() => setDetailSheetType('income')}
            >
              <View style={styles.tileTopRow}>
                <Text style={[styles.tileLabel, { color: COLORS.green }]} numberOfLines={1}>
                  {isCurrentMonth ? 'Bugünkü Gelir' : 'Aylık Gelir'}
                </Text>
                <Ionicons name="chevron-forward" size={14} color={COLORS.green} />
              </View>
              <Text style={[styles.tileAmount, { color: COLORS.green }]} numberOfLines={1}>
                +{fmt(isCurrentMonth ? todayIncomeTotal : metrics.totalIncome)}
              </Text>
              <Text style={styles.tileMeta} numberOfLines={1}>
                {isCurrentMonth
                  ? todayIncomes.length > 0
                    ? `${todayIncomes.length} kayıt · Detay`
                    : 'Kayıt yok'
                  : `${activeMonthIncomes.length} kayıt`}
              </Text>
            </Pressable>

            <Pressable
              style={[styles.summaryTile, { backgroundColor: COLORS.redSoft }]}
              onPress={() => setDetailSheetType('expense')}
            >
              <View style={styles.tileTopRow}>
                <Text style={[styles.tileLabel, { color: COLORS.red }]} numberOfLines={1}>
                  {isCurrentMonth ? 'Bugünkü Gider' : 'Aylık Gider'}
                </Text>
                <Ionicons name="chevron-forward" size={14} color={COLORS.red} />
              </View>
              <Text style={[styles.tileAmount, { color: COLORS.red }]} numberOfLines={1}>
                -
                {fmt(
                  isCurrentMonth
                    ? todayTotalOutflow
                    : metrics.totalDailyExpenses + metrics.totalSubscriptions
                )}
              </Text>
              <Text style={styles.tileMeta} numberOfLines={1}>
                {isCurrentMonth
                  ? todayExpenseItems.length + todayChargedSubs.length > 0
                    ? `${todayExpenseItems.length + todayChargedSubs.length} kayıt · Detay`
                    : 'Kayıt yok'
                  : 'Takvimde incele'}
              </Text>
            </Pressable>
          </View>
        )}
      </View>

      {/* Dinamik Gün Performans Özeti (Harcamasız / Limit Altı) */}
      {!isFutureMonth ? (
        <View style={styles.dayStatsRow}>
          <View style={styles.dayStatPill}>
            <Ionicons name="snow-outline" size={15} color={COLORS.noSpend} />
            <Text style={styles.dayStatLabel} numberOfLines={1}>
              Harcamasız Gün
            </Text>
            <Text style={[styles.dayStatVal, { color: COLORS.noSpend }]}>
              {dayPerformanceStats.noSpendCount}
            </Text>
          </View>
          <View style={styles.dayStatPill}>
            <Ionicons name="shield-checkmark-outline" size={15} color={COLORS.green} />
            <Text style={styles.dayStatLabel} numberOfLines={1}>
              Limit Altı Gün
            </Text>
            <Text style={[styles.dayStatVal, { color: COLORS.green }]}>
              {dayPerformanceStats.underLimitCount}
            </Text>
          </View>
        </View>
      ) : null}

      {/* Harcamaya ve Tarihe Göre Grafik */}
      <SpendingChart
        month={month}
        currentDailyLimit={dailyBudgetBase}
        referenceDailyLimit={metrics.referenceDailyLimit}
        privacyMode={privacyMode}
      />

      {/* Aylık Kategori Baloncukları & 2 Sütunlu Gider Kartları */}
      {categoryTotals.length > 0 ? (
        <View style={styles.bubbleSectionWrap}>
          <View style={styles.bubbleHero}>
            <LiquidBackdrop variant="bubble" />
            <View style={styles.bubbleHeaderRow}>
              <Text style={styles.bubbleHeroTitle}>Kategori Dağılımı</Text>
              <Pressable
                style={styles.bubbleCalBtn}
                onPress={() => onNavigateTab('expenses')}
                accessibilityRole="button"
                accessibilityLabel="Takvimde incele"
              >
                <Ionicons name="calendar-outline" size={15} color={COLORS.heroText} />
              </Pressable>
            </View>

            <View style={styles.bubblesCluster}>
              {categoryTotals.slice(0, 6).map((ct) => {
                const pct =
                  metrics.totalDailyExpenses > 0
                    ? Math.round((ct.total / metrics.totalDailyExpenses) * 100)
                    : 0;
                const size = Math.max(76, Math.min(126, 72 + pct * 1.45));
                const iconName = CATEGORY_ICONS[ct.category] ?? 'pricetag-outline';
                return (
                  <View
                    key={ct.category}
                    style={[
                      styles.glassBubble,
                      {
                        width: size,
                        height: size,
                        borderRadius: size / 2,
                      },
                    ]}
                  >
                    <Ionicons name={iconName} size={18} color={COLORS.heroText} />
                    <Text style={styles.bubbleCatName} numberOfLines={1}>
                      {ct.category}
                    </Text>
                    <Text style={styles.bubblePct}>%{pct}</Text>
                  </View>
                );
              })}
            </View>
          </View>

          <View style={styles.bubbleBottomSheet}>
            <View style={styles.bubbleSheetHeader}>
              <Text style={sharedStyles.sectionTitle}>Harcamalar</Text>
              <Pressable onPress={() => onNavigateTab('expenses')}>
                <Text style={styles.viewAllLink}>Takvimde Gör</Text>
              </Pressable>
            </View>
            <Text style={styles.bubbleTotalAmount}>
              {fmt(metrics.totalDailyExpenses)}
            </Text>

            <View style={styles.categoryGrid}>
              {categoryTotals.map((ct) => {
                const iconName = CATEGORY_ICONS[ct.category] ?? 'pricetag-outline';
                return (
                  <View key={ct.category} style={styles.categoryGridCard}>
                    <View style={styles.categoryGridTop}>
                      <Text style={styles.categoryGridName} numberOfLines={1}>
                        {ct.category}
                      </Text>
                      <Ionicons name={iconName} size={14} color={COLORS.subtext} />
                    </View>
                    <Text style={styles.categoryGridAmt} numberOfLines={1}>
                      {fmt(ct.total)}
                    </Text>
                  </View>
                );
              })}
            </View>
          </View>
        </View>
      ) : null}
      </View>

      <AppModal
        visible={detailSheetType !== null}
        onClose={() => setDetailSheetType(null)}
        keyboardAvoid={false}
      >
            <View style={styles.modalHeaderBar}>
              <Text style={sharedStyles.modalTitle}>
                {detailSheetType === 'income'
                  ? isCurrentMonth
                    ? 'Bugünkü Gelirler'
                    : 'Aylık Gelirler'
                  : isCurrentMonth
                  ? 'Bugünkü Giderler'
                  : 'Aylık Giderler'}
              </Text>
              <Pressable onPress={() => setDetailSheetType(null)} hitSlop={8}>
                <Ionicons name="close" size={22} color={COLORS.subtext} />
              </Pressable>
            </View>

            <ScrollView style={{ maxHeight: 360 }}>
              {detailSheetType === 'income' ? (
                (isCurrentMonth ? todayIncomes : activeMonthIncomes).length === 0 ? (
                  <Text style={sharedStyles.emptyText}>Kayıt bulunmuyor.</Text>
                ) : (
                  (isCurrentMonth ? todayIncomes : activeMonthIncomes).map((inc) => {
                    const cardName = getCardName(inc.appliedCardId ?? inc.cardId);
                    return (
                      <View key={inc.id} style={sharedStyles.rowItem}>
                        <View style={styles.flexShrink1}>
                          <Text style={sharedStyles.rowTitle} numberOfLines={1}>
                            {inc.name}
                          </Text>
                          <Text style={sharedStyles.rowSub} numberOfLines={1}>
                            {inc.payDay}. gün{cardName ? ` · ${cardName}` : ''}
                          </Text>
                        </View>
                        <View style={styles.detailRightActions}>
                          <Text style={[styles.detailAmt, { color: COLORS.green }]}>
                            +{fmt(inc.amount)}
                          </Text>
                          <Pressable
                            onPress={() =>
                              confirmAction(
                                'Geliri Sil',
                                `"${inc.name}" silinsin mi?`,
                                () => {
                                  onDeleteIncome(inc.id);
                                  if (
                                    (isCurrentMonth ? todayIncomes : activeMonthIncomes)
                                      .length <= 1
                                  ) {
                                    setDetailSheetType(null);
                                  }
                                }
                              )
                            }
                            hitSlop={8}
                          >
                            <Ionicons name="trash-outline" size={16} color={COLORS.red} />
                          </Pressable>
                        </View>
                      </View>
                    );
                  })
                )
              ) : isCurrentMonth ? (
                todayExpenseItems.length === 0 && todayChargedSubs.length === 0 ? (
                  <Text style={sharedStyles.emptyText}>Bugün gider kaydı yok.</Text>
                ) : (
                  <>
                    {todayChargedSubs.map((sub) => (
                      <View key={sub.id} style={sharedStyles.rowItem}>
                        <View style={styles.flexShrink1}>
                          <Text style={sharedStyles.rowTitle} numberOfLines={1}>
                            {sub.name}
                          </Text>
                          <Text style={sharedStyles.rowSub} numberOfLines={1}>
                            Abonelik · Çekildi
                          </Text>
                        </View>
                        <Text style={[styles.detailAmt, { color: COLORS.red }]}>
                          -{fmt(sub.amount)}
                        </Text>
                      </View>
                    ))}
                    {todayExpenseItems.map((det) => {
                      const cardLabel = getCardName(det.appliedCardId ?? det.cardId);
                      return (
                        <View key={det.id} style={sharedStyles.rowItem}>
                          <Pressable
                            style={styles.flexShrink1}
                            onPress={() => {
                              setDetailSheetType(null);
                              openQuickExpenseModal(det, todayKey);
                            }}
                          >
                            <Text style={sharedStyles.rowTitle} numberOfLines={1}>
                              {det.category ?? 'Gider'}
                              {det.note ? ` · ${det.note}` : ''}
                            </Text>
                            <Text style={sharedStyles.rowSub} numberOfLines={1}>
                              {cardLabel ?? 'Kart bağımsız'}
                            </Text>
                          </Pressable>
                          <View style={styles.detailRightActions}>
                            <Text style={[styles.detailAmt, { color: COLORS.red }]}>
                              -{fmt(det.amount)}
                            </Text>
                            <Pressable
                              onPress={() =>
                                confirmAction(
                                  'Harcamayı Sil',
                                  `${fmt(det.amount)} silinsin mi?`,
                                  () => {
                                    onDeleteExpenseDetail(todayKey, det.id);
                                    if (
                                      todayExpenseItems.length +
                                        todayChargedSubs.length <=
                                      1
                                    ) {
                                      setDetailSheetType(null);
                                    }
                                  }
                                )
                              }
                              hitSlop={8}
                            >
                              <Ionicons
                                name="trash-outline"
                                size={16}
                                color={COLORS.red}
                              />
                            </Pressable>
                          </View>
                        </View>
                      );
                    })}
                  </>
                )
              ) : (
                <Pressable
                  style={styles.goCalendarBtn}
                  onPress={() => {
                    setDetailSheetType(null);
                    onNavigateTab('expenses');
                  }}
                >
                  <Text style={styles.goCalendarBtnText}>
                    Aylık gider detaylarını Takvim sekmesinde gör
                  </Text>
                </Pressable>
              )}
            </ScrollView>
      </AppModal>

      <AppModal
        visible={upcomingSheetVisible}
        onClose={() => setUpcomingSheetVisible(false)}
        keyboardAvoid={false}
      >
            <View style={styles.modalHeaderBar}>
              <Text style={sharedStyles.modalTitle}>Yaklaşan Ödemeler (7 Gün)</Text>
              <Pressable onPress={() => setUpcomingSheetVisible(false)} hitSlop={8}>
                <Ionicons name="close" size={22} color={COLORS.subtext} />
              </Pressable>
            </View>
            <ScrollView style={{ maxHeight: 340 }}>
              {upcomingPayments.map((up) => (
                <View key={up.id} style={sharedStyles.rowItem}>
                  <View style={styles.flexShrink1}>
                    <Text style={sharedStyles.rowTitle} numberOfLines={1}>
                      {up.title}
                    </Text>
                    <Text style={sharedStyles.rowSub} numberOfLines={1}>
                      {up.kindLabel} · {formatDateLabel(up.dateKey)} (
                      {up.daysLeft === 0 ? 'Bugün' : `${up.daysLeft} gün kaldı`})
                    </Text>
                  </View>
                  <Text style={[styles.detailAmt, { color: COLORS.amber }]}>
                    {fmt(up.amount)}
                  </Text>
                </View>
              ))}
            </ScrollView>
      </AppModal>

      <AppModal
        visible={expModalVisible}
        onClose={() => setExpModalVisible(false)}
      >
            <ScrollView keyboardShouldPersistTaps="handled">
              <View style={styles.modalHeaderBar}>
                <Text style={sharedStyles.modalTitle}>
                  {expEditingId ? 'Gideri Düzenle' : 'Hızlı Gider Ekle'}
                </Text>
                <Pressable
                  style={styles.datePickerPill}
                  onPress={() => setExpDatePickerOpen((v) => !v)}
                >
                  <Ionicons name="calendar-outline" size={14} color={COLORS.primary} />
                  <Text style={styles.datePickerPillText} numberOfLines={1}>
                    {expDateKey === todayKey
                      ? `${formatDateLabel(expDateKey)} · Bugün`
                      : formatDateLabel(expDateKey)}
                  </Text>
                </Pressable>
              </View>

              {expDatePickerOpen ? (
                <View style={styles.miniCalBox}>
                  <View style={styles.weekRow}>
                    {WEEKDAYS_TR.map((wd) => (
                      <Text key={wd} style={styles.weekDayText}>
                        {wd}
                      </Text>
                    ))}
                  </View>
                  <View style={styles.calendarGrid}>
                    {calendarCells.map((cell) => {
                      if (!cell.day || !cell.dateKey) {
                        return <View key={cell.key} style={styles.dayCellWrapper} />;
                      }
                      const active = cell.dateKey === expDateKey;
                      return (
                        <View key={cell.key} style={styles.dayCellWrapper}>
                          <Pressable
                            style={[
                              styles.miniDayBtn,
                              active && styles.miniDaySelected,
                            ]}
                            onPress={() => handleSelectQuickExpDate(cell.dateKey!)}
                          >
                            <Text
                              style={[
                                styles.miniDayText,
                                active && { color: '#FFFFFF', fontWeight: '800' },
                              ]}
                            >
                              {cell.day}
                            </Text>
                          </Pressable>
                        </View>
                      );
                    })}
                  </View>
                </View>
              ) : null}

              <Text style={sharedStyles.label}>Tutar (₺)</Text>
              <TextInput
                style={[sharedStyles.input, styles.bigAmountInput]}
                placeholder="0"
                placeholderTextColor={COLORS.subtext}
                keyboardType="decimal-pad"
                value={expAmount}
                autoFocus
                onFocus={() => {
                  if (expAmount === '0') setExpAmount('');
                }}
                onChangeText={(txt) =>
                  setExpAmount((prev) => sanitizeNumericTyping(txt, prev))
                }
              />

              <Text style={sharedStyles.label}>Kategori</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.horizontalChipsRow}
              >
                {EXPENSE_CATEGORIES.map((cat) => {
                  const active = expCategory === cat;
                  return (
                    <Pressable
                      key={cat}
                      style={[
                        styles.categoryChip,
                        active && styles.categoryChipActive,
                      ]}
                      onPress={() => setExpCategory(cat)}
                    >
                      <Text
                        style={[
                          styles.categoryChipText,
                          active && styles.categoryChipTextActive,
                        ]}
                      >
                        {cat}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>

              <Text style={sharedStyles.label}>Not (Opsiyonel)</Text>
              <TextInput
                style={sharedStyles.input}
                placeholder="Kısa not"
                placeholderTextColor={COLORS.subtext}
                value={expNote}
                onChangeText={setExpNote}
              />

              <View style={styles.cardSyncBox}>
                <View style={styles.cardSyncHeader}>
                  <View style={[styles.flexShrink1, { paddingRight: 10 }]}>
                    <Text style={styles.cardSyncTitle}>
                      {expSourceType === 'credit'
                        ? 'Kredi limitinden düşsün'
                        : 'Banka kartından düşsün'}
                    </Text>
                    {isExpDateOlder ? (
                      <Text style={styles.pastBadgeText}>
                        Geçmiş kayıt · Bakiyeden düşmez
                      </Text>
                    ) : null}
                  </View>
                  <CheckToggle
                    variant="pill"
                    value={expDeduct}
                    disabled={!hasAnyChargeSource}
                    accessibilityLabel="Karttan düşsün"
                    onValueChange={(val) => {
                      setExpDeduct(val);
                      if (val && !expCardId) {
                        if (expSourceType === 'credit' && creditCards[0]) {
                          setExpCardId(creditCards[0].id);
                        } else if (bankCards[0]) {
                          setExpCardId(bankCards[0].id);
                        } else if (creditCards[0]) {
                          setExpSourceType('credit');
                          setExpCardId(creditCards[0].id);
                        }
                      }
                    }}
                  />
                </View>

                {expDeduct && hasAnyChargeSource ? (
                  <>
                    <View style={styles.sourceSwitchRow}>
                      <Pressable
                        style={[
                          styles.sourceBtn,
                          expSourceType === 'debit' && styles.sourceBtnActive,
                        ]}
                        onPress={() => handleSelectQuickExpSource('debit')}
                      >
                        <Text
                          style={[
                            styles.sourceBtnText,
                            expSourceType === 'debit' && styles.sourceBtnTextActive,
                          ]}
                        >
                          Banka Kartı
                        </Text>
                      </Pressable>
                      <Pressable
                        style={[
                          styles.sourceBtn,
                          expSourceType === 'credit' && styles.sourceBtnActive,
                        ]}
                        onPress={() => handleSelectQuickExpSource('credit')}
                      >
                        <Text
                          style={[
                            styles.sourceBtnText,
                            expSourceType === 'credit' && styles.sourceBtnTextActive,
                          ]}
                        >
                          Kredi Limiti
                        </Text>
                      </Pressable>
                    </View>

                    <View style={styles.cardChipsWrap}>
                      {(expSourceType === 'debit' ? bankCards : creditCards).map((c) => {
                        const active = expCardId === c.id;
                        const valLabel =
                          expSourceType === 'debit'
                            ? fmt(c.balance)
                            : fmt(getCreditAvailableLimit(c));
                        return (
                          <Pressable
                            key={c.id}
                            style={[styles.cardChip, active && styles.cardChipActive]}
                            onPress={() => setExpCardId(c.id)}
                          >
                            <Text
                              style={[
                                styles.cardChipText,
                                active && styles.cardChipTextActive,
                              ]}
                            >
                              {c.name} ({valLabel})
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </>
                ) : null}
              </View>

              {expError ? <Text style={sharedStyles.errorText}>{expError}</Text> : null}

              <View style={sharedStyles.modalActions}>
                <Pressable
                  style={sharedStyles.btnSecondary}
                  onPress={() => setExpModalVisible(false)}
                >
                  <Text style={sharedStyles.btnSecondaryText}>İptal</Text>
                </Pressable>
                <Pressable style={sharedStyles.btnPrimary} onPress={handleSaveQuickExpense}>
                  <Text style={sharedStyles.btnPrimaryText}>
                    {expEditingId ? 'Güncelle' : 'Ekle'}
                  </Text>
                </Pressable>
              </View>
            </ScrollView>
      </AppModal>

      <AppModal
        visible={incModalVisible}
        onClose={() => setIncModalVisible(false)}
      >
            <ScrollView keyboardShouldPersistTaps="handled">
              <View style={styles.modalHeaderBar}>
                <Text style={sharedStyles.modalTitle}>Hızlı Gelir Ekle</Text>
                <Pressable
                  style={styles.datePickerPill}
                  onPress={() => setIncDatePickerOpen((v) => !v)}
                >
                  <Ionicons name="calendar-outline" size={14} color={COLORS.primary} />
                  <Text style={styles.datePickerPillText} numberOfLines={1}>
                    {incDateKey === todayKey
                      ? `${formatDateLabel(incDateKey)} · Bugün`
                      : formatDateLabel(incDateKey)}
                  </Text>
                </Pressable>
              </View>

              {incDatePickerOpen ? (
                <View style={styles.miniCalBox}>
                  <View style={styles.weekRow}>
                    {WEEKDAYS_TR.map((wd) => (
                      <Text key={wd} style={styles.weekDayText}>
                        {wd}
                      </Text>
                    ))}
                  </View>
                  <View style={styles.calendarGrid}>
                    {calendarCells.map((cell) => {
                      if (!cell.day || !cell.dateKey) {
                        return <View key={cell.key} style={styles.dayCellWrapper} />;
                      }
                      const active = cell.dateKey === incDateKey;
                      return (
                        <View key={cell.key} style={styles.dayCellWrapper}>
                          <Pressable
                            style={[
                              styles.miniDayBtn,
                              active && styles.miniDaySelected,
                            ]}
                            onPress={() => {
                              setIncDateKey(cell.dateKey!);
                              setIncDatePickerOpen(false);
                            }}
                          >
                            <Text
                              style={[
                                styles.miniDayText,
                                active && { color: '#FFFFFF', fontWeight: '800' },
                              ]}
                            >
                              {cell.day}
                            </Text>
                          </Pressable>
                        </View>
                      );
                    })}
                  </View>
                </View>
              ) : null}

              <Text style={sharedStyles.label}>Tutar (₺)</Text>
              <TextInput
                style={[sharedStyles.input, styles.bigAmountInput]}
                placeholder="0"
                placeholderTextColor={COLORS.subtext}
                keyboardType="decimal-pad"
                value={incAmount}
                autoFocus
                onFocus={() => {
                  if (incAmount === '0') setIncAmount('');
                }}
                onChangeText={(txt) =>
                  setIncAmount((prev) => sanitizeNumericTyping(txt, prev))
                }
              />

              <Text style={sharedStyles.label}>Gelir Adı</Text>
              <TextInput
                style={sharedStyles.input}
                placeholder="Örn: Harçlık, Ek Gelir"
                placeholderTextColor={COLORS.subtext}
                value={incName}
                onChangeText={setIncName}
              />

              <View style={styles.sourceSwitchRow}>
                <Pressable
                  style={[styles.sourceBtn, !incIsRecurring && styles.sourceBtnActive]}
                  onPress={() => setIncIsRecurring(false)}
                >
                  <Text
                    style={[
                      styles.sourceBtnText,
                      !incIsRecurring && styles.sourceBtnTextActive,
                    ]}
                  >
                    Tek Seferlik
                  </Text>
                </Pressable>
                <Pressable
                  style={[styles.sourceBtn, incIsRecurring && styles.sourceBtnActive]}
                  onPress={() => setIncIsRecurring(true)}
                >
                  <Text
                    style={[
                      styles.sourceBtnText,
                      incIsRecurring && styles.sourceBtnTextActive,
                    ]}
                  >
                    Aylık Düzenli
                  </Text>
                </Pressable>
              </View>

              {incIsRecurring ? (
                <>
                  <Text style={sharedStyles.label}>Mühlet (Ay · Opsiyonel)</Text>
                  <TextInput
                    style={sharedStyles.input}
                    placeholder="Süresiz"
                    placeholderTextColor={COLORS.subtext}
                    keyboardType="number-pad"
                    value={incDuration}
                    onChangeText={(txt) =>
                      setIncDuration((prev) => sanitizeNumericTyping(txt, prev))
                    }
                  />
                </>
              ) : null}

              <View style={styles.cardSyncBox}>
                <View style={styles.cardSyncHeader}>
                  <Text style={styles.cardSyncTitle}>Banka kartına eklensin</Text>
                  <CheckToggle
                    variant="pill"
                    value={incApplyToCard}
                    disabled={bankCards.length === 0}
                    accessibilityLabel="Banka kartına eklensin"
                    onValueChange={(val) => {
                      setIncApplyToCard(val);
                      if (val && !incCardId && bankCards.length > 0) {
                        setIncCardId(bankCards[0].id);
                      }
                    }}
                  />
                </View>

                {incApplyToCard && bankCards.length > 0 ? (
                  <View style={styles.cardChipsWrap}>
                    {bankCards.map((card) => {
                      const active = incCardId === card.id;
                      return (
                        <Pressable
                          key={card.id}
                          style={[styles.cardChip, active && styles.cardChipActive]}
                          onPress={() => setIncCardId(card.id)}
                        >
                          <Text
                            style={[
                              styles.cardChipText,
                              active && styles.cardChipTextActive,
                            ]}
                          >
                            {card.name} ({fmt(card.balance)})
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                ) : null}
              </View>

              {incError ? <Text style={sharedStyles.errorText}>{incError}</Text> : null}

              <View style={sharedStyles.modalActions}>
                <Pressable
                  style={sharedStyles.btnSecondary}
                  onPress={() => setIncModalVisible(false)}
                >
                  <Text style={sharedStyles.btnSecondaryText}>İptal</Text>
                </Pressable>
                <Pressable style={sharedStyles.btnPrimary} onPress={handleSaveQuickIncome}>
                  <Text style={sharedStyles.btnPrimaryText}>Ekle</Text>
                </Pressable>
              </View>
            </ScrollView>
      </AppModal>
    </ScrollView>
  );
}

const createStyles = (COLORS: ThemeColors, isDark: boolean, isNarrow: boolean) =>
  StyleSheet.create({
  flexShrink1: {
    flexShrink: 1,
    minWidth: 0,
    flex: 1,
  },
  bigAmountInput: {
    fontSize: 22,
    fontWeight: '800',
    paddingVertical: 12,
  },
  emptyCard: {
    backgroundColor: COLORS.card,
    borderRadius: 16,
    padding: 24,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: COLORS.border,
    marginTop: 12,
    gap: 4,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.text,
  },
  emptySub: {
    fontSize: 12,
    color: COLORS.subtext,
  },
  lowBudgetStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.redSoft,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderWidth: 1,
    borderColor: COLORS.red,
  },
  lowBudgetStripText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.red,
  },
  dueStripCard: {
    backgroundColor: COLORS.amberSoft,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: '#FCD34D',
    gap: 6,
  },
  dueStripRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  dueStripText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.text,
  },
  dueApproveBtn: {
    backgroundColor: COLORS.green,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    flexShrink: 0,
  },
  dueApproveText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '700',
  },
  heroWrap: {
    backgroundColor: 'transparent',
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 22,
    borderBottomLeftRadius: 34,
    borderBottomRightRadius: 34,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.heroGlassBorder,
    alignItems: 'center',
    overflow: 'hidden',
  },
  heroInner: {
    width: '100%',
    maxWidth: 644,
  },
  pageScroll: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  pageContent: {
    paddingBottom: 104,
  },
  bodyContainer: {
    width: '100%',
    maxWidth: 680,
    alignSelf: 'center',
    padding: 16,
    gap: 16,
  },
  heroCenterBlock: {
    alignItems: 'center',
    paddingTop: 6,
    marginBottom: 18,
  },
  heroLabel: {
    ...fontWeightStyle('700'),
    color: COLORS.heroSubtext,
    fontSize: 11,
    letterSpacing: 1.4,
    textTransform: 'uppercase',
  },
  heroAmountSplitRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'center',
    marginTop: 6,
    maxWidth: '100%',
  },
  heroAmount: {
    ...fontWeightStyle('800'),
    color: COLORS.heroText,
    fontSize: isNarrow ? 48 : 58,
    letterSpacing: -2.4,
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  heroAmountDec: {
    ...fontWeightStyle('600'),
    color: COLORS.heroMuted,
    fontSize: isNarrow ? 22 : 26,
    letterSpacing: -0.6,
    fontVariant: ['tabular-nums'],
    marginLeft: 2,
  },
  limitPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 12,
    backgroundColor: COLORS.heroGlass,
    borderWidth: 1,
    borderColor: COLORS.heroGlassBorder,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 7,
    maxWidth: '100%',
    ...LIQUID_GLASS_WEB,
  },
  limitPillLabel: {
    fontFamily: FONT_FAMILY,
    color: COLORS.heroSubtext,
    fontSize: 12,
    fontWeight: '500',
    flexShrink: 1,
  },
  limitPillVal: {
    fontFamily: FONT_FAMILY,
    color: COLORS.heroPositive,
    fontSize: 12.5,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  limitPillDot: {
    width: 3,
    height: 3,
    borderRadius: 1.5,
    backgroundColor: COLORS.heroMuted,
  },
  limitPillSub: {
    fontFamily: FONT_FAMILY,
    color: COLORS.heroNegative,
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  dailyBox: {
    backgroundColor: COLORS.heroGlass,
    borderWidth: 1,
    borderColor: COLORS.heroGlassBorder,
    borderRadius: 20,
    padding: 15,
    ...LIQUID_GLASS_WEB,
  },
  dailyHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  dailyTitle: {
    fontFamily: FONT_FAMILY,
    color: COLORS.heroSubtext,
    fontSize: 13,
    fontWeight: '600',
    flexShrink: 1,
  },
  dailyHeroAmount: {
    ...fontWeightStyle('800'),
    color: COLORS.heroText,
    fontSize: 22,
    letterSpacing: -0.6,
    fontVariant: ['tabular-nums'],
    flexShrink: 0,
  },
  ratioTrack: {
    height: 7,
    borderRadius: 999,
    backgroundColor: COLORS.heroDivider,
    overflow: 'hidden',
    marginTop: 10,
  },
  ratioFill: {
    height: '100%',
    borderRadius: 999,
  },
  ratioMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 6,
    gap: 8,
  },
  ratioMetaText: {
    color: COLORS.heroSubtext,
    fontSize: 11.5,
    fontWeight: '600',
    flexShrink: 1,
  },
  ratioPctText: {
    fontSize: 12,
    fontWeight: '800',
    flexShrink: 0,
  },
  targetFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: COLORS.heroDivider,
    gap: 8,
  },
  targetFooterText: {
    color: COLORS.heroMuted,
    fontSize: 11,
    fontWeight: '600',
    flexShrink: 1,
  },
  upcomingStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.card,
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 12,
    shadowColor: '#0F172A',
    shadowOpacity: 0.04,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  upcomingStripText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.text,
  },
  quickActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  pillActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: COLORS.neutralSoft,
    borderWidth: 1,
    borderColor: COLORS.border,
    height: 50,
    borderRadius: 999,
  },
  pillActionText: {
    fontFamily: FONT_FAMILY,
    color: COLORS.text,
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  pillCenterIconBtn: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: isDark
      ? 'rgba(56, 189, 248, 0.35)'
      : 'rgba(29, 78, 216, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  todayHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
    gap: 8,
  },
  todayDateTag: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.subtext,
  },
  calmEmptyText: {
    fontSize: 13,
    color: COLORS.subtext,
    textAlign: 'center',
    paddingVertical: 12,
  },
  summaryTilesRow: {
    flexDirection: 'row',
    gap: 10,
  },
  summaryTile: {
    flex: 1,
    minWidth: 0,
    borderRadius: 18,
    padding: 14,
  },
  tileTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
  },
  tileLabel: {
    fontSize: 12,
    fontWeight: '500',
    flexShrink: 1,
  },
  tileAmount: {
    ...fontWeightStyle('700'),
    fontSize: 21,
    letterSpacing: -0.55,
    fontVariant: ['tabular-nums'],
    marginTop: 6,
  },
  tileMeta: {
    fontSize: 11,
    color: COLORS.subtext,
    marginTop: 4,
  },
  modalHeaderBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 8,
  },
  detailRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flexShrink: 0,
  },
  detailAmt: {
    fontSize: 14,
    fontWeight: '800',
  },
  goCalendarBtn: {
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: COLORS.primarySoft,
    alignItems: 'center',
  },
  goCalendarBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primary,
  },
  datePickerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.primarySoft,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 9,
    flexShrink: 0,
  },
  datePickerPillText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: COLORS.primary,
  },
  miniCalBox: {
    marginBottom: 10,
    padding: 10,
    borderRadius: 12,
    backgroundColor: COLORS.neutralSoft,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  weekRow: {
    flexDirection: 'row',
    marginBottom: 4,
  },
  weekDayText: {
    width: '14.285%',
    textAlign: 'center',
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.subtext,
  },
  calendarGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  dayCellWrapper: {
    width: '14.285%',
    padding: 2,
  },
  miniDayBtn: {
    height: 34,
    borderRadius: 8,
    backgroundColor: COLORS.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniDaySelected: {
    backgroundColor: COLORS.primary,
  },
  miniDayText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.text,
  },
  horizontalChipsRow: {
    gap: 7,
    paddingVertical: 4,
  },
  categoryChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 9,
    backgroundColor: COLORS.neutralSoft,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  categoryChipActive: {
    backgroundColor: COLORS.primarySoft,
    borderColor: COLORS.primary,
  },
  categoryChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.text,
  },
  categoryChipTextActive: {
    color: COLORS.primary,
  },
  cardSyncBox: {
    marginTop: 12,
    padding: 12,
    borderRadius: 12,
    backgroundColor: COLORS.neutralSoft,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  cardSyncHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cardSyncTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.text,
  },
  pastBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.amber,
    marginTop: 2,
  },
  sourceSwitchRow: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 10,
  },
  sourceBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.card,
    alignItems: 'center',
  },
  sourceBtnActive: {
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primarySoft,
  },
  sourceBtnText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: COLORS.subtext,
  },
  sourceBtnTextActive: {
    color: COLORS.primary,
  },
  cardChipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 10,
  },
  cardChip: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  cardChipActive: {
    backgroundColor: COLORS.primarySoft,
    borderColor: COLORS.primary,
  },
  cardChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.text,
  },
  cardChipTextActive: {
    color: COLORS.primary,
  },
  bubbleSectionWrap: {
    borderRadius: 26,
    overflow: 'hidden',
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: isDark
      ? 'rgba(255, 255, 255, 0.11)'
      : 'rgba(255, 255, 255, 0.88)',
    borderTopColor: isDark
      ? 'rgba(255, 255, 255, 0.22)'
      : 'rgba(255, 255, 255, 1)',
    shadowColor: isDark ? '#000000' : '#1E3A8A',
    shadowOpacity: isDark ? 0.36 : 0.08,
    shadowRadius: 22,
    shadowOffset: { width: 0, height: 10 },
    elevation: 4,
    ...LIQUID_GLASS_WEB,
  },
  bubbleHero: {
    backgroundColor: 'transparent',
    padding: 16,
    paddingBottom: 18,
    overflow: 'hidden',
  },
  bubbleHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  bubbleHeroTitle: {
    color: COLORS.heroText,
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  bubbleCalBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: COLORS.heroGlass,
    borderWidth: 1,
    borderColor: COLORS.heroGlassBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bubblesCluster: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 10,
  },
  glassBubble: {
    backgroundColor: COLORS.heroGlass,
    borderWidth: 1,
    borderColor: COLORS.heroGlassBorder,
    borderTopColor: isDark ? 'rgba(255, 255, 255, 0.42)' : 'rgba(255, 255, 255, 0.96)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
    ...LIQUID_GLASS_WEB,
  },
  bubbleCatName: {
    color: COLORS.heroText,
    fontSize: 11,
    fontWeight: '600',
    marginTop: 4,
  },
  bubblePct: {
    color: COLORS.heroAccentText,
    fontSize: 11.5,
    fontWeight: '700',
    marginTop: 1,
  },
  bubbleBottomSheet: {
    backgroundColor: 'transparent',
    borderTopWidth: 1,
    borderTopColor: isDark
      ? 'rgba(255, 255, 255, 0.10)'
      : 'rgba(15, 23, 42, 0.08)',
    padding: 18,
  },
  bubbleSheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  viewAllLink: {
    fontSize: 12.5,
    fontWeight: '600',
    color: COLORS.primary,
  },
  bubbleTotalAmount: {
    ...fontWeightStyle('800'),
    fontSize: 34,
    letterSpacing: -1.1,
    fontVariant: ['tabular-nums'],
    color: COLORS.text,
    marginTop: 4,
    marginBottom: 14,
  },
  categoryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  categoryGridCard: {
    flexBasis: '46.5%',
    flexGrow: 1,
    backgroundColor: COLORS.neutralSoft,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 18,
    padding: 14,
    gap: 6,
  },
  categoryGridTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  categoryGridName: {
    fontFamily: FONT_FAMILY,
    fontSize: 12.5,
    fontWeight: '600',
    color: COLORS.subtext,
    flexShrink: 1,
  },
  calmEmptyWrap: {
    alignItems: 'center',
    gap: 10,
    paddingVertical: 6,
  },
  noSpendBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.neutralSoft,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 999,
  },
  noSpendBtnActive: {
    backgroundColor: COLORS.noSpendSoft,
    borderColor: COLORS.noSpend,
  },
  noSpendBtnText: {
    fontFamily: FONT_FAMILY,
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.text,
  },
  dayStatsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  dayStatPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 18,
    paddingHorizontal: 13,
    paddingVertical: 11,
  },
  dayStatLabel: {
    fontFamily: FONT_FAMILY,
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.subtext,
    flex: 1,
    minWidth: 0,
  },
  dayStatVal: {
    fontFamily: FONT_FAMILY,
    fontSize: 16,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  categoryGridAmt: {
    fontFamily: FONT_FAMILY,
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: -0.4,
    fontVariant: ['tabular-nums'],
    color: COLORS.text,
  },
});
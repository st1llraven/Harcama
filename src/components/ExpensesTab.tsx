import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { COLORS, sharedStyles } from '../theme/styles';
import {
  CardInstallmentItem,
  CardItem,
  ExpenseCategoryType,
  ExpenseDetailItem,
  MonthData,
  SubscriptionItem,
  SubscriptionPaymentTiming,
  SubscriptionSourceType,
} from '../types/budget';
import {
  buildCalendarCells,
  calculateMonthMetrics,
  confirmAction,
  formatCompactTRY,
  formatDateLabel,
  formatTRY,
  getDaysInMonth,
  getTodayDateKey,
  pad2,
  parseAmount,
  parseDayOfMonth,
  WEEKDAYS_TR,
} from '../utils/budgetUtils';
import { getCreditAvailableLimit } from './CardsTab';

const EXPENSE_CATEGORIES: ExpenseCategoryType[] = [
  'Yemek',
  'Market',
  'Ulaşım',
  'Alışveriş',
  'Faturalar',
  'Eğlence',
  'Sağlık',
  'Diğer',
];

export interface DailyExpenseSaveInput {
  dateKey: string;
  itemId?: string;
  amount: number;
  category: ExpenseCategoryType;
  note?: string;
  cardId?: string;
  deductFromCard: boolean;
}

export interface SubscriptionSaveInput {
  id?: string;
  name: string;
  amount: number;
  billingDay: number;
  isCharged: boolean;
  paymentTiming: SubscriptionPaymentTiming;
  deductFromSource: boolean;
  sourceType: SubscriptionSourceType;
  cardId?: string;
}

interface Props {
  month: MonthData;
  cards: CardItem[];
  totalCardBalance: number;
  onSaveSubscription: (input: SubscriptionSaveInput) => void;
  onToggleSubscriptionCharged: (subId: string, deductWhenCharging?: boolean) => void;
  onDeleteSubscription: (subId: string) => void;
  onSaveDailyExpense: (input: DailyExpenseSaveInput) => void;
  onDeleteExpenseDetail: (dateKey: string, itemId: string) => void;
  onClearDailyExpense: (dateKey: string) => void;
  onUpdateDailyBalance: (
    dateKey: string,
    entry: {
      amount: number;
      note?: string;
      creditDebt?: number;
      remainingCreditLimit?: number;
    } | null
  ) => void;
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

export default function ExpensesTab({
  month,
  cards,
  totalCardBalance,
  onSaveSubscription,
  onToggleSubscriptionCharged,
  onDeleteSubscription,
  onSaveDailyExpense,
  onDeleteExpenseDetail,
  onClearDailyExpense,
  onUpdateDailyBalance,
}: Props) {
  const metrics = calculateMonthMetrics(month);
  const cells = buildCalendarCells(month.monthKey);
  const todayKey = getTodayDateKey();
  const isCurrentMonth = todayKey.startsWith(month.monthKey);
  const currentDay = new Date().getDate();
  const dailyBalances = month.dailyBalances ?? {};

  const bankCards = cards.filter((c) => c.kind !== 'credit');
  const creditCards = cards.filter((c) => c.kind === 'credit');
  const currentTotalCreditDebt = creditCards.reduce((sum, c) => sum + c.balance, 0);
  const currentTotalRemainingCreditLimit = creditCards.reduce(
    (sum, c) => sum + getCreditAvailableLimit(c),
    0
  );

  const allInstallments: Array<CardInstallmentItem & { cardName: string }> =
    creditCards.flatMap((c) =>
      (c.installments ?? []).map((ins) => ({ ...ins, cardName: c.name }))
    );

  const recordedBalanceDates = Array.from(
    new Set([
      ...Object.keys(dailyBalances),
      ...Object.keys(month.cardSnapshots ?? {}),
    ])
  ).sort();
  const latestBalanceDateKey =
    recordedBalanceDates.length > 0
      ? recordedBalanceDates[recordedBalanceDates.length - 1]
      : null;

  const isBillingDayBeforeLatestBalance = (billingDay: number) => {
    if (!latestBalanceDateKey) return false;
    const clampedDay = Math.min(billingDay, getDaysInMonth(month.monthKey));
    const billingDateKey = `${month.monthKey}-${pad2(clampedDay)}`;
    return billingDateKey < latestBalanceDateKey;
  };

  const shouldDefaultDeductForExpenseDate = (dateKey: string) => {
    if (bankCards.length === 0) return false;
    if (!latestBalanceDateKey) return true;
    return dateKey >= latestBalanceDateKey;
  };

  const getDefaultSourceForSub = (
    preferredType?: SubscriptionSourceType,
    preferredCardId?: string
  ): { sourceType: SubscriptionSourceType; cardId?: string } => {
    if (preferredType === 'debit' && bankCards.some((c) => c.id === preferredCardId)) {
      return { sourceType: 'debit', cardId: preferredCardId };
    }
    if (preferredType === 'credit' && creditCards.some((c) => c.id === preferredCardId)) {
      return { sourceType: 'credit', cardId: preferredCardId };
    }
    if (bankCards.length > 0) {
      return { sourceType: 'debit', cardId: bankCards[0].id };
    }
    if (creditCards.length > 0) {
      return { sourceType: 'credit', cardId: creditCards[0].id };
    }
    return { sourceType: 'debit', cardId: undefined };
  };

  const [selectedDateKey, setSelectedDateKey] = useState<string | null>(null);
  const [dayModalTab, setDayModalTab] = useState<'expense' | 'balance'>('expense');

  const [editingExpenseItemId, setEditingExpenseItemId] = useState<string | null>(null);
  const [expenseCategory, setExpenseCategory] =
    useState<ExpenseCategoryType>('Yemek');
  const [expenseAmount, setExpenseAmount] = useState('');
  const [expenseNote, setExpenseNote] = useState('');
  const [deductFromCard, setDeductFromCard] = useState(false);
  const [selectedCardId, setSelectedCardId] = useState<string | undefined>(undefined);
  const [expenseError, setExpenseError] = useState('');

  const [balanceAmount, setBalanceAmount] = useState('');
  const [creditDebtInput, setCreditDebtInput] = useState('');
  const [remainingCreditLimitInput, setRemainingCreditLimitInput] = useState('');
  const [balanceNote, setBalanceNote] = useState('');
  const [balanceError, setBalanceError] = useState('');

  const [subModalVisible, setSubModalVisible] = useState(false);
  const [editingSubId, setEditingSubId] = useState<string | null>(null);
  const [subName, setSubName] = useState('');
  const [subAmount, setSubAmount] = useState('');
  const [subDay, setSubDay] = useState('1');
  const [subCharged, setSubCharged] = useState(true);
  const [subPaymentTiming, setSubPaymentTiming] =
    useState<SubscriptionPaymentTiming>('on_due_date');
  const [subDeductFromSource, setSubDeductFromSource] = useState(false);
  const [subSourceType, setSubSourceType] = useState<SubscriptionSourceType>('debit');
  const [subCardId, setSubCardId] = useState<string | undefined>(undefined);
  const [subError, setSubError] = useState('');

  const resetExpenseFormForNew = (targetDateKey?: string) => {
    const activeDate = targetDateKey ?? selectedDateKey ?? todayKey;
    setEditingExpenseItemId(null);
    setExpenseCategory('Yemek');
    setExpenseAmount('');
    setExpenseNote('');
    const defaultCard = bankCards[0]?.id;
    setSelectedCardId(defaultCard);
    setDeductFromCard(shouldDefaultDeductForExpenseDate(activeDate));
    setExpenseError('');
  };

  const startEditExpenseDetail = (item: ExpenseDetailItem) => {
    setDayModalTab('expense');
    setEditingExpenseItemId(item.id);
    setExpenseCategory(item.category ?? 'Diğer');
    setExpenseAmount(item.amount > 0 ? String(item.amount) : '');
    setExpenseNote(item.note ?? '');
    const validCard =
      item.appliedCardId && bankCards.some((c) => c.id === item.appliedCardId)
        ? item.appliedCardId
        : item.cardId && bankCards.some((c) => c.id === item.cardId)
        ? item.cardId
        : bankCards[0]?.id;
    setSelectedCardId(validCard);
    setDeductFromCard(Boolean(item.appliedCardId && validCard));
    setExpenseError('');
  };

  const openDayModal = (
    dateKey: string,
    initialTab: 'expense' | 'balance' = 'expense'
  ) => {
    const existingBalance = dailyBalances[dateKey];
    const existingSnap = month.cardSnapshots?.[dateKey];

    setSelectedDateKey(dateKey);
    setDayModalTab(initialTab);
    resetExpenseFormForNew(dateKey);

    if (existingBalance) {
      setBalanceAmount(String(existingBalance.amount));
      setCreditDebtInput(
        String(
          existingBalance.creditDebt ??
            existingSnap?.totalDebt ??
            currentTotalCreditDebt
        )
      );
      setRemainingCreditLimitInput(
        String(
          existingBalance.remainingCreditLimit ??
            existingSnap?.totalLimit ??
            currentTotalRemainingCreditLimit
        )
      );
      setBalanceNote(existingBalance.note ?? '');
    } else {
      setBalanceAmount('');
      setCreditDebtInput(String(currentTotalCreditDebt));
      setRemainingCreditLimitInput(String(currentTotalRemainingCreditLimit));
      setBalanceNote('');
    }
    setBalanceError('');
  };

  const handleSaveDailyExpense = () => {
    if (!selectedDateKey) return;
    const parsed = parseAmount(expenseAmount);
    if (parsed === null || parsed <= 0) {
      setExpenseError('Lütfen sıfırdan büyük geçerli bir tutar girin.');
      return;
    }
    if (deductFromCard && !selectedCardId) {
      setExpenseError('Harcamanın düşüleceği banka kartını seçin.');
      return;
    }

    onSaveDailyExpense({
      dateKey: selectedDateKey,
      itemId: editingExpenseItemId ?? undefined,
      amount: parsed,
      category: expenseCategory,
      note: expenseNote.trim() || undefined,
      cardId: selectedCardId,
      deductFromCard: deductFromCard && Boolean(selectedCardId),
    });
    resetExpenseFormForNew(selectedDateKey);
  };

  const handleClearExpenseClick = () => {
    if (!selectedDateKey) return;
    onClearDailyExpense(selectedDateKey);
    resetExpenseFormForNew(selectedDateKey);
  };

  const handleSaveDailyBalance = () => {
    if (!selectedDateKey) return;
    const parsed = parseAmount(balanceAmount);
    if (parsed === null) {
      setBalanceError('Lütfen geçerli bir kalan para tutarı girin.');
      return;
    }
    const parsedDebt = parseAmount(creditDebtInput || '0') ?? 0;
    const parsedRemLimit = parseAmount(remainingCreditLimitInput || '0') ?? 0;

    onUpdateDailyBalance(selectedDateKey, {
      amount: parsed,
      creditDebt: parsedDebt,
      remainingCreditLimit: parsedRemLimit,
      note: balanceNote.trim() || undefined,
    });
    setSelectedDateKey(null);
  };

  const handleClearDailyBalance = () => {
    if (!selectedDateKey) return;
    onUpdateDailyBalance(selectedDateKey, null);
    setSelectedDateKey(null);
  };

  const openAddSub = () => {
    const defaultDay = isCurrentMonth ? String(currentDay) : '1';
    const numericDay = Number(defaultDay) || 1;
    const isPastRecord = isBillingDayBeforeLatestBalance(numericDay);
    const picked = getDefaultSourceForSub();

    setEditingSubId(null);
    setSubName('');
    setSubAmount('');
    setSubDay(defaultDay);
    setSubCharged(true);
    setSubPaymentTiming(isPastRecord ? 'on_due_date' : 'paid_now');
    setSubDeductFromSource(!isPastRecord && Boolean(picked.cardId));
    setSubSourceType(picked.sourceType);
    setSubCardId(picked.cardId);
    setSubError('');
    setSubModalVisible(true);
  };

  const handleSubDayChange = (txt: string) => {
    const sanitized = sanitizeNumericTyping(txt, subDay);
    setSubDay(sanitized);

    if (!editingSubId) {
      const parsedDay = parseDayOfMonth(sanitized || '1') ?? 1;
      const isPastRecord = isBillingDayBeforeLatestBalance(parsedDay);
      if (isPastRecord) {
        setSubDeductFromSource(false);
        setSubPaymentTiming('on_due_date');
      } else {
        const picked = getDefaultSourceForSub(subSourceType, subCardId);
        setSubSourceType(picked.sourceType);
        setSubCardId(picked.cardId);
        setSubDeductFromSource(Boolean(picked.cardId));
        setSubPaymentTiming('paid_now');
      }
    }
  };

  const openEditSub = (sub: SubscriptionItem) => {
    const hasAlreadyApplied = Boolean(sub.appliedCardId && (sub.appliedAmount ?? 0) > 0);
    const picked = getDefaultSourceForSub(
      sub.appliedSourceType ?? sub.sourceType,
      sub.appliedCardId ?? sub.cardId
    );

    setEditingSubId(sub.id);
    setSubName(sub.name);
    setSubAmount(sub.amount > 0 ? String(sub.amount) : '');
    setSubDay(String(sub.billingDay));
    setSubCharged(sub.isCharged !== false);
    setSubPaymentTiming(sub.paymentTiming ?? 'on_due_date');
    setSubDeductFromSource(
      hasAlreadyApplied
        ? true
        : !isBillingDayBeforeLatestBalance(sub.billingDay) && Boolean(picked.cardId)
    );
    setSubSourceType(picked.sourceType);
    setSubCardId(picked.cardId);
    setSubError('');
    setSubModalVisible(true);
  };

  const handleSelectSubSource = (type: SubscriptionSourceType) => {
    setSubSourceType(type);
    if (type === 'debit') {
      if (!bankCards.some((c) => c.id === subCardId)) {
        setSubCardId(bankCards[0]?.id);
      }
    } else if (type === 'credit') {
      if (!creditCards.some((c) => c.id === subCardId)) {
        setSubCardId(creditCards[0]?.id);
      }
    }
  };

  const handleSaveSub = () => {
    const trimmed = subName.trim();
    const amount = parseAmount(subAmount);
    const billingDay = parseDayOfMonth(subDay);
    const existingSub = editingSubId
      ? month.subscriptions.find((s) => s.id === editingSubId)
      : undefined;

    if (!trimmed) {
      setSubError('Abonelik adını yazın (örn. Spotify, iCloud).');
      return;
    }
    if (amount === null || amount <= 0) {
      setSubError('Geçerli bir abonelik tutarı girin.');
      return;
    }
    if (billingDay === null) {
      setSubError('Ödeme günü 1 ile 31 arasında olmalı.');
      return;
    }

    const wasPaidNowApplied =
      existingSub?.paymentTiming === 'paid_now' &&
      Boolean(existingSub.appliedCardId && (existingSub.appliedAmount ?? 0) > 0);
    const switchedFromPaidNowToDueDate =
      wasPaidNowApplied && subPaymentTiming === 'on_due_date';

    const alreadyApplied = Boolean(
      existingSub?.appliedCardId && (existingSub.appliedAmount ?? 0) > 0
    );
    const isPastDateForOnDue =
      subPaymentTiming === 'on_due_date' &&
      isBillingDayBeforeLatestBalance(billingDay) &&
      (!alreadyApplied || switchedFromPaidNowToDueDate);

    const effectiveDeduct = switchedFromPaidNowToDueDate
      ? false
      : subCharged &&
        (alreadyApplied
          ? subDeductFromSource
          : !isPastDateForOnDue && subDeductFromSource);

    if (effectiveDeduct) {
      if (subSourceType === 'debit' && !subCardId) {
        setSubError('Düşülecek banka kartını seçin.');
        return;
      }
      if (subSourceType === 'credit' && !subCardId) {
        setSubError('Limiti düşülecek kredi kartını seçin.');
        return;
      }
    }

    onSaveSubscription({
      id: editingSubId ?? undefined,
      name: trimmed,
      amount,
      billingDay,
      isCharged: subCharged,
      paymentTiming: subPaymentTiming,
      deductFromSource: effectiveDeduct,
      sourceType: subSourceType,
      cardId: subCardId,
    });
    setSubModalVisible(false);
  };

  const handleToggleChargedWithSmartDefault = (sub: SubscriptionItem) => {
    const currentlyCharged = sub.isCharged !== false;
    if (currentlyCharged) {
      onToggleSubscriptionCharged(sub.id, false);
      return;
    }
    const isPastRecord = isBillingDayBeforeLatestBalance(sub.billingDay);
    const shouldDeduct = !isPastRecord && Boolean(sub.cardId);
    onToggleSubscriptionCharged(sub.id, shouldDeduct);
  };

  const deleteSub = (sub: SubscriptionItem) => {
    confirmAction('Aboneliği Sil', `"${sub.name}" aboneliğini silmek istiyor musun?`, () =>
      onDeleteSubscription(sub.id)
    );
  };

  const getCardName = (cardId?: string) => {
    if (!cardId) return null;
    return cards.find((c) => c.id === cardId)?.name ?? null;
  };

  const currentExistingExpense = selectedDateKey
    ? month.dailyExpenses[selectedDateKey]
    : undefined;
  const currentDetailItems: ExpenseDetailItem[] =
    currentExistingExpense?.items && currentExistingExpense.items.length > 0
      ? currentExistingExpense.items
      : currentExistingExpense && currentExistingExpense.amount > 0
      ? [
          {
            id: 'legacy-item',
            amount: currentExistingExpense.amount,
            category: 'Diğer',
            note: currentExistingExpense.note,
            cardId: currentExistingExpense.cardId,
            appliedCardId: currentExistingExpense.appliedCardId,
            appliedAmount: currentExistingExpense.appliedAmount,
          },
        ]
      : [];

  const currentExistingBalance = selectedDateKey
    ? dailyBalances[selectedDateKey]
    : undefined;

  const isOlderThanLatestBalance = Boolean(
    selectedDateKey &&
      latestBalanceDateKey &&
      selectedDateKey < latestBalanceDateKey &&
      !editingExpenseItemId
  );

  const parsedSubDayNum = parseDayOfMonth(subDay || '1') ?? 1;
  const isSubOlderThanLatestBalance = isBillingDayBeforeLatestBalance(parsedSubDayNum);

  const selectedDayNum = selectedDateKey ? Number(selectedDateKey.split('-')[2]) : null;
  const selectedDayIncomes =
    selectedDayNum !== null
      ? month.incomes.filter(
          (inc) => Math.min(inc.payDay, metrics.daysInMonth) === selectedDayNum
        )
      : [];
  const selectedDaySubs =
    selectedDayNum !== null
      ? month.subscriptions.filter(
          (s) => s.isActive && Math.min(s.billingDay, metrics.daysInMonth) === selectedDayNum
        )
      : [];
  const selectedDayInstallments =
    selectedDayNum !== null
      ? allInstallments.filter(
          (ins) => Math.min(ins.billingDay, metrics.daysInMonth) === selectedDayNum
        )
      : [];

  const sortedBalanceEntries = Object.entries(dailyBalances).sort(([a], [b]) =>
    b.localeCompare(a)
  );
  const sortedSubs = [...month.subscriptions].sort((a, b) => a.billingDay - b.billingDay);

  const dueSubs = isCurrentMonth
    ? sortedSubs.filter(
        (s) =>
          s.isActive &&
          s.isCharged === false &&
          Math.min(s.billingDay, metrics.daysInMonth) <= currentDay
      )
    : [];

  return (
    <ScrollView contentContainerStyle={sharedStyles.scrollContent}>
      {dueSubs.length > 0 ? (
        <View style={styles.dueAlertCard}>
          <Text style={styles.dueTitle}>Ödeme Günü Gelen Abonelikler</Text>
          <Text style={styles.dueSub}>
            Çekildi olarak işaretlediğinde son bakiye kaydından önceki günlere aitse varsayılan olarak kart/limitten düşmez.
          </Text>
          {dueSubs.map((sub) => (
            <View key={sub.id} style={styles.dueRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.dueItemName}>
                  {sub.name} ({formatTRY(sub.amount)})
                </Text>
                <Text style={styles.dueItemDay}>
                  Ayın {Math.min(sub.billingDay, metrics.daysInMonth)}. günü
                </Text>
              </View>
              <Pressable
                style={styles.confirmBtn}
                onPress={() => handleToggleChargedWithSmartDefault(sub)}
              >
                <Text style={styles.confirmBtnText}>Çekildi</Text>
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}

      <View style={sharedStyles.card}>
        <View style={sharedStyles.sectionHeader}>
          <View>
            <Text style={sharedStyles.sectionTitle}>Harcama & Kalan Para Takvimi</Text>
            <Text style={sharedStyles.rowSub}>
              Referans günlük limit: {formatTRY(metrics.referenceDailyLimit)}
            </Text>
          </View>
          <Text style={styles.monthTotalBadge}>
            {formatTRY(metrics.totalDailyExpenses)}
          </Text>
        </View>

        <View style={styles.legendRow}>
          <View style={styles.legendItem}>
            <View style={[styles.dot, { backgroundColor: COLORS.green }]} />
            <Text style={styles.legendText}>Gelir (+)</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.dot, { backgroundColor: COLORS.red }]} />
            <Text style={styles.legendText}>Gider / Abonelik (-)</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.dot, { backgroundColor: COLORS.primary }]} />
            <Text style={styles.legendText}>K: Kalan para</Text>
          </View>
        </View>

        <View style={styles.weekRow}>
          {WEEKDAYS_TR.map((wd) => (
            <Text key={wd} style={styles.weekDayText}>
              {wd}
            </Text>
          ))}
        </View>

        <View style={styles.calendarGrid}>
          {cells.map((cell) => {
            if (!cell.day || !cell.dateKey) {
              return <View key={cell.key} style={styles.dayCellWrapper} />;
            }

            const entry = month.dailyExpenses[cell.dateKey];
            const balanceEntry = dailyBalances[cell.dateKey];
            const spent = entry?.amount ?? 0;
            const isToday = cell.dateKey === todayKey;

            const dayIncomes = month.incomes.filter(
              (inc) => Math.min(inc.payDay, metrics.daysInMonth) === cell.day
            );
            const dayIncomeSum = dayIncomes.reduce((s, i) => s + i.amount, 0);

            const daySubs = month.subscriptions.filter(
              (s) => s.isActive && Math.min(s.billingDay, metrics.daysInMonth) === cell.day
            );
            const daySubSum = daySubs.reduce((s, x) => s + x.amount, 0);
            const totalDayOutflow = spent + daySubSum;

            const endingInstallmentsToday = allInstallments.filter(
              (ins) =>
                ins.endMonthKey === month.monthKey &&
                Math.min(ins.billingDay, metrics.daysInMonth) === cell.day
            );

            const hasIncome = dayIncomeSum > 0;
            const hasOutflow = totalDayOutflow > 0;

            let bgColor = COLORS.neutralSoft;
            if (hasIncome && hasOutflow) {
              bgColor = COLORS.amberSoft;
            } else if (hasIncome) {
              bgColor = COLORS.greenSoft;
            } else if (hasOutflow) {
              bgColor = COLORS.redSoft;
            } else if (balanceEntry) {
              bgColor = COLORS.primarySoft;
            }

            return (
              <View key={cell.key} style={styles.dayCellWrapper}>
                <Pressable
                  onPress={() => openDayModal(cell.dateKey!, 'expense')}
                  style={[
                    styles.dayCell,
                    { backgroundColor: bgColor },
                    isToday && styles.todayCell,
                  ]}
                >
                  <View style={styles.dayTopMiniRow}>
                    <Text style={[styles.dayNumber, isToday && { color: COLORS.primary }]}>
                      {cell.day}
                    </Text>
                    {daySubs.length > 0 ? (
                      <Ionicons name="repeat" size={10} color={COLORS.red} />
                    ) : null}
                  </View>

                  {endingInstallmentsToday.length > 0 ? (
                    <Text numberOfLines={1} style={styles.calInstallmentEndBadge}>
                      Bitiş
                    </Text>
                  ) : null}

                  {hasIncome ? (
                    <Text numberOfLines={1} style={styles.calIncomeText}>
                      +{formatCompactTRY(dayIncomeSum)}
                    </Text>
                  ) : null}

                  {hasOutflow ? (
                    <Text numberOfLines={1} style={styles.calOutflowText}>
                      -{formatCompactTRY(totalDayOutflow)}
                    </Text>
                  ) : null}

                  {!hasIncome && !hasOutflow && endingInstallmentsToday.length === 0 ? (
                    <Text numberOfLines={1} style={styles.dayEmptyDash}>
                      —
                    </Text>
                  ) : null}

                  {balanceEntry ? (
                    <Text numberOfLines={1} style={styles.dayBalancePill}>
                      K:{formatCompactTRY(balanceEntry.amount)}
                    </Text>
                  ) : null}
                </Pressable>
              </View>
            );
          })}
        </View>

        <Text style={styles.calendarTip}>
          Yeşil (+): Gelir • Kırmızı (-): Harcama/Abonelik • Bitiş: Bu gün biten taksit • İkisi varsa aynı kutuda beraber görünür.
        </Text>
      </View>

      {sortedBalanceEntries.length > 0 ? (
        <View style={sharedStyles.card}>
          <Text style={[sharedStyles.sectionTitle, { marginBottom: 8 }]}>
            Takvimde Kayıtlı Bakiye, Limit/Borç & Taksit Günleri
          </Text>
          {sortedBalanceEntries.map(([dateKey, entry]) => (
            <Pressable
              key={dateKey}
              style={sharedStyles.rowItem}
              onPress={() => openDayModal(dateKey, 'balance')}
            >
              <View style={{ flex: 1, paddingRight: 8 }}>
                <Text style={sharedStyles.rowTitle}>{formatDateLabel(dateKey)}</Text>
                {typeof entry.creditDebt === 'number' ||
                typeof entry.remainingCreditLimit === 'number' ? (
                  <Text style={sharedStyles.rowSub}>
                    Borç: {formatTRY(entry.creditDebt ?? 0)} • Kalan Limit:{' '}
                    {formatTRY(entry.remainingCreditLimit ?? 0)}
                    {entry.activeInstallmentCount
                      ? ` • Taksit: ${entry.activeInstallmentCount} adet (${formatTRY(
                          entry.installmentMonthlyTotal ?? 0
                        )}/ay)`
                      : ''}
                  </Text>
                ) : null}
                {entry.autoNote ? (
                  <Text style={styles.autoNoteSub}>{entry.autoNote}</Text>
                ) : null}
                {entry.note ? (
                  <Text style={sharedStyles.rowSub}>{entry.note}</Text>
                ) : null}
              </View>
              <Text style={styles.balanceRecordAmount}>{formatTRY(entry.amount)}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      <View style={sharedStyles.card}>
        <View style={sharedStyles.sectionHeader}>
          <View>
            <Text style={sharedStyles.sectionTitle}>Abonelikler</Text>
            <Text style={sharedStyles.rowSub}>
              Çekilen toplam: {formatTRY(metrics.totalSubscriptions)}
            </Text>
          </View>
          <Pressable style={sharedStyles.addButton} onPress={openAddSub}>
            <Ionicons name="add" size={16} color={COLORS.primary} />
            <Text style={sharedStyles.addButtonText}>Ekle</Text>
          </Pressable>
        </View>

        {sortedSubs.length === 0 ? (
          <Text style={sharedStyles.emptyText}>
            Henüz abonelik eklenmedi. Banka kartından veya kredi kartı limitinden düşecek abonelikler ekleyebilirsin.
          </Text>
        ) : (
          sortedSubs.map((sub) => {
            const charged = sub.isCharged !== false;
            const appliedCardName = getCardName(sub.appliedCardId);
            const plannedCardName = getCardName(sub.cardId);

            return (
              <View key={sub.id} style={sharedStyles.rowItem}>
                <Pressable
                  style={{ flex: 1, paddingRight: 8 }}
                  onPress={() => openEditSub(sub)}
                >
                  <View style={styles.subTitleRow}>
                    <Text style={sharedStyles.rowTitle}>{sub.name}</Text>
                    <View
                      style={[
                        styles.chargedPill,
                        {
                          backgroundColor: charged
                            ? COLORS.greenSoft
                            : COLORS.amberSoft,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.chargedPillText,
                          { color: charged ? COLORS.green : COLORS.amber },
                        ]}
                      >
                        {charged ? 'Çekildi / Ödendi' : 'Bekliyor'}
                      </Text>
                    </View>
                  </View>
                  <Text style={sharedStyles.rowSub}>
                    Her ayın {Math.min(sub.billingDay, metrics.daysInMonth)}. günü •{' '}
                    {formatTRY(sub.amount)}
                  </Text>
                  <Text style={styles.subSourceTag}>
                    {sub.appliedCardId && appliedCardName
                      ? `Düşüldü: ${appliedCardName}`
                      : plannedCardName
                      ? `Seçili: ${plannedCardName} (düşülmedi)`
                      : 'Kart/limit düşümü kapalı'}
                  </Text>
                </Pressable>

                <View style={styles.subActions}>
                  <Switch
                    value={charged}
                    onValueChange={() => handleToggleChargedWithSmartDefault(sub)}
                    trackColor={{ false: '#D1D5DB', true: '#86EFAC' }}
                    thumbColor={charged ? COLORS.green : '#F9FAFB'}
                  />
                  <Pressable onPress={() => deleteSub(sub)} hitSlop={8}>
                    <Ionicons name="trash-outline" size={18} color={COLORS.red} />
                  </Pressable>
                </View>
              </View>
            );
          })
        )}
      </View>

      <Modal visible={selectedDateKey !== null} transparent animationType="slide">
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={sharedStyles.modalOverlay}
        >
          <View style={sharedStyles.modalSheet}>
            <ScrollView keyboardShouldPersistTaps="handled">
              <View style={styles.modalHeaderBar}>
                <Text style={sharedStyles.modalTitle}>
                  {selectedDateKey ? formatDateLabel(selectedDateKey) : ''}
                </Text>
                <Pressable onPress={() => setSelectedDateKey(null)} hitSlop={8}>
                  <Ionicons name="close" size={22} color={COLORS.subtext} />
                </Pressable>
              </View>

              <View style={styles.daySummaryRow}>
                <View style={styles.daySummaryChip}>
                  <Text style={styles.daySummaryLabel}>Günlük Harcama</Text>
                  <Text style={[styles.daySummaryValue, { color: COLORS.red }]}>
                    {currentExistingExpense?.amount
                      ? formatTRY(currentExistingExpense.amount)
                      : formatTRY(0)}
                  </Text>
                </View>
                <View style={styles.daySummaryChip}>
                  <Text style={styles.daySummaryLabel}>Kalan Para</Text>
                  <Text style={[styles.daySummaryValue, { color: COLORS.primary }]}>
                    {currentExistingBalance
                      ? formatTRY(currentExistingBalance.amount)
                      : 'Tanımlanmadı'}
                  </Text>
                </View>
              </View>

              {selectedDayIncomes.length > 0 ? (
                <View style={styles.detailSectionBox}>
                  <Text style={styles.detailSectionTitle}>
                    Bu Günün Gelirleri ({selectedDayIncomes.length})
                  </Text>
                  {selectedDayIncomes.map((inc) => {
                    const cardLabel = getCardName(inc.appliedCardId ?? inc.cardId);
                    return (
                      <View key={inc.id} style={styles.detailEntryRow}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.detailEntryTitle}>
                            {inc.name} •{' '}
                            {inc.isRecurring !== false ? 'Düzenli' : 'Tek Seferlik'}
                          </Text>
                          <Text style={styles.detailEntryMeta}>
                            Durum: {inc.isConfirmed !== false ? 'Yattı' : 'Onay bekliyor'}
                            {cardLabel ? ` • Kart: ${cardLabel}` : ''}
                          </Text>
                        </View>
                        <Text style={[styles.detailEntryAmount, { color: COLORS.green }]}>
                          +{formatTRY(inc.amount)}
                        </Text>
                      </View>
                    );
                  })}
                </View>
              ) : null}

              {selectedDaySubs.length > 0 || selectedDayInstallments.length > 0 ? (
                <View style={styles.detailSectionBox}>
                  <Text style={styles.detailSectionTitle}>
                    Bu Günün Abonelik & Taksitleri
                  </Text>
                  {selectedDaySubs.map((s) => (
                    <View key={s.id} style={styles.detailEntryRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.detailEntryTitle}>Abonelik: {s.name}</Text>
                        <Text style={styles.detailEntryMeta}>
                          Durum: {s.isCharged !== false ? 'Çekildi' : 'Bekliyor'}
                        </Text>
                      </View>
                      <Text style={[styles.detailEntryAmount, { color: COLORS.red }]}>
                        -{formatTRY(s.amount)}
                      </Text>
                    </View>
                  ))}
                  {selectedDayInstallments.map((ins) => {
                    const endsThisMonth = ins.endMonthKey === month.monthKey;
                    return (
                      <View key={ins.id} style={styles.detailEntryRow}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.detailEntryTitle}>
                            Taksit: {ins.title} ({ins.cardName})
                          </Text>
                          <Text style={styles.detailEntryMeta}>
                            Kalan: {ins.remainingCount}/{ins.installmentCount} taksit
                            {endsThisMonth ? ' • Bu ay taksit bitiyor' : ''}
                          </Text>
                        </View>
                        <Text style={[styles.detailEntryAmount, { color: COLORS.red }]}>
                          -{formatTRY(ins.monthlyAmount)}
                        </Text>
                      </View>
                    );
                  })}
                </View>
              ) : null}

              <View style={styles.detailSectionBox}>
                <View style={styles.detailHeaderRow}>
                  <Text style={styles.detailSectionTitle}>
                    Bu Gün Yapılan Harcamalar ({currentDetailItems.length})
                  </Text>
                  {editingExpenseItemId ? (
                    <Pressable onPress={() => resetExpenseFormForNew()}>
                      <Text style={styles.newEntryLink}>+ Yeni Harcama</Text>
                    </Pressable>
                  ) : null}
                </View>

                {currentDetailItems.length === 0 ? (
                  <Text style={styles.detailEmptyText}>
                    Bu gün için henüz harcama detayı girilmedi.
                  </Text>
                ) : (
                  currentDetailItems.map((det, idx) => {
                    const cardLabel = getCardName(det.appliedCardId ?? det.cardId);
                    const isEditingThis = editingExpenseItemId === det.id;
                    const catBadge = det.category ?? 'Diğer';
                    return (
                      <View
                        key={det.id}
                        style={[
                          styles.detailEntryRow,
                          isEditingThis && styles.detailEntryRowActive,
                        ]}
                      >
                        <Pressable
                          style={{ flex: 1, paddingRight: 8 }}
                          onPress={() => startEditExpenseDetail(det)}
                        >
                          <Text style={styles.detailEntryTitle}>
                            [{catBadge}] {det.note ? det.note : `Harcama #${idx + 1}`}
                          </Text>
                          <Text style={styles.detailEntryMeta}>
                            {cardLabel
                              ? `Karttan düşüldü: ${cardLabel}`
                              : 'Kart bakiyesinden düşülmedi (not)'}
                          </Text>
                        </Pressable>

                        <View style={styles.detailRightCol}>
                          <Text
                            style={[styles.detailEntryAmount, { color: COLORS.red }]}
                          >
                            -{formatTRY(det.amount)}
                          </Text>
                          <View style={styles.detailIcons}>
                            <Pressable
                              onPress={() => startEditExpenseDetail(det)}
                              hitSlop={6}
                            >
                              <Ionicons
                                name="pencil-outline"
                                size={16}
                                color={COLORS.subtext}
                              />
                            </Pressable>
                            {selectedDateKey ? (
                              <Pressable
                                onPress={() =>
                                  confirmAction(
                                    'Harcamayı Sil',
                                    `${formatTRY(det.amount)} tutarındaki bu harcama kaydını silmek istiyor musun?`,
                                    () =>
                                      onDeleteExpenseDetail(selectedDateKey, det.id)
                                  )
                                }
                                hitSlop={6}
                              >
                                <Ionicons
                                  name="trash-outline"
                                  size={16}
                                  color={COLORS.red}
                                />
                              </Pressable>
                            ) : null}
                          </View>
                        </View>
                      </View>
                    );
                  })
                )}
              </View>

              <View style={styles.modeSwitchRow}>
                <Pressable
                  style={[
                    styles.modeBtn,
                    dayModalTab === 'expense' && styles.modeBtnActive,
                  ]}
                  onPress={() => setDayModalTab('expense')}
                >
                  <Text
                    style={[
                      styles.modeBtnText,
                      dayModalTab === 'expense' && styles.modeBtnTextActive,
                    ]}
                  >
                    {editingExpenseItemId ? 'Harcamayı Düzenle' : 'Harcama Ekle'}
                  </Text>
                </Pressable>
                <Pressable
                  style={[
                    styles.modeBtn,
                    dayModalTab === 'balance' && styles.modeBtnActive,
                  ]}
                  onPress={() => setDayModalTab('balance')}
                >
                  <Text
                    style={[
                      styles.modeBtnText,
                      dayModalTab === 'balance' && styles.modeBtnTextActive,
                    ]}
                  >
                    Bakiye / Limit / Taksit
                  </Text>
                </Pressable>
              </View>

              {dayModalTab === 'expense' ? (
                <>
                  <Text style={sharedStyles.label}>Harcama Türü</Text>
                  <View style={styles.categoryChipsWrap}>
                    {EXPENSE_CATEGORIES.map((cat) => {
                      const active = expenseCategory === cat;
                      return (
                        <Pressable
                          key={cat}
                          style={[
                            styles.categoryChip,
                            active && styles.categoryChipActive,
                          ]}
                          onPress={() => setExpenseCategory(cat)}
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
                  </View>

                  <Text style={sharedStyles.label}>Harcama Tutarı (₺)</Text>
                  <TextInput
                    style={sharedStyles.input}
                    placeholder="0"
                    placeholderTextColor={COLORS.subtext}
                    keyboardType="number-pad"
                    value={expenseAmount}
                    onFocus={() => {
                      if (expenseAmount === '0') setExpenseAmount('');
                    }}
                    onChangeText={(txt) =>
                      setExpenseAmount((prev) => sanitizeNumericTyping(txt, prev))
                    }
                  />

                  <Text style={sharedStyles.label}>
                    Başlık / Açıklama (İsteğe Bağlı)
                  </Text>
                  <TextInput
                    style={sharedStyles.input}
                    placeholder={`${expenseCategory} için kısa not veya başlık (opsiyonel)`}
                    placeholderTextColor={COLORS.subtext}
                    value={expenseNote}
                    onChangeText={setExpenseNote}
                  />

                  <View style={styles.cardSyncBox}>
                    <View style={styles.cardSyncHeader}>
                      <View style={{ flex: 1, paddingRight: 10 }}>
                        <Text style={styles.cardSyncTitle}>
                          Banka kartı bakiyesinden düşsün
                        </Text>
                        <Text style={styles.cardSyncSub}>
                          {bankCards.length === 0
                            ? 'Kartlar sekmesinden banka kartı ekleyebilirsin.'
                            : isOlderThanLatestBalance && latestBalanceDateKey
                            ? `${formatDateLabel(latestBalanceDateKey)} tarihli bakiye kaydından eski gün olduğu için varsayılan kapalı; istersen açabilirsin.`
                            : 'Son bakiye kaydına göre varsayılan açık; istersen kapatabilirsin.'}
                        </Text>
                      </View>
                      <Switch
                        value={deductFromCard}
                        disabled={bankCards.length === 0}
                        onValueChange={(val) => {
                          setDeductFromCard(val);
                          if (val && !selectedCardId && bankCards.length > 0) {
                            setSelectedCardId(bankCards[0].id);
                          }
                        }}
                        trackColor={{ false: '#D1D5DB', true: '#93C5FD' }}
                        thumbColor={deductFromCard ? COLORS.primary : '#F9FAFB'}
                      />
                    </View>

                    {deductFromCard && bankCards.length > 0 ? (
                      <View style={styles.cardChipsWrap}>
                        {bankCards.map((c) => {
                          const active = selectedCardId === c.id;
                          return (
                            <Pressable
                              key={c.id}
                              style={[styles.cardChip, active && styles.cardChipActive]}
                              onPress={() => setSelectedCardId(c.id)}
                            >
                              <Text
                                style={[
                                  styles.cardChipText,
                                  active && styles.cardChipTextActive,
                                ]}
                              >
                                {c.name} ({formatTRY(c.balance)})
                              </Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    ) : null}
                  </View>

                  {expenseError ? (
                    <Text style={sharedStyles.errorText}>{expenseError}</Text>
                  ) : null}

                  <View style={sharedStyles.modalActions}>
                    <Pressable
                      style={sharedStyles.btnSecondary}
                      onPress={() => setSelectedDateKey(null)}
                    >
                      <Text style={sharedStyles.btnSecondaryText}>Kapat</Text>
                    </Pressable>
                    <Pressable
                      style={sharedStyles.btnPrimary}
                      onPress={handleSaveDailyExpense}
                    >
                      <Text style={sharedStyles.btnPrimaryText}>
                        {editingExpenseItemId ? 'Güncelle' : 'Harcamayı Ekle'}
                      </Text>
                    </Pressable>
                  </View>

                  {currentExistingExpense && currentExistingExpense.amount > 0 ? (
                    <Pressable
                      style={sharedStyles.btnDangerOutline}
                      onPress={handleClearExpenseClick}
                    >
                      <Text style={sharedStyles.btnDangerText}>
                        Bu Günün Tüm Harcamalarını Temizle
                      </Text>
                    </Pressable>
                  ) : null}
                </>
              ) : (
                <>
                  <Text style={sharedStyles.label}>Bu Gündeki Kalan Bakiye (₺)</Text>
                  <TextInput
                    style={sharedStyles.input}
                    placeholder="0"
                    placeholderTextColor={COLORS.subtext}
                    keyboardType="number-pad"
                    value={balanceAmount}
                    onFocus={() => {
                      if (balanceAmount === '0') setBalanceAmount('');
                    }}
                    onChangeText={(txt) =>
                      setBalanceAmount((prev) => sanitizeNumericTyping(txt, prev))
                    }
                  />

                  <Text style={sharedStyles.label}>Kredi Kartı Borcu Durumu (₺)</Text>
                  <TextInput
                    style={sharedStyles.input}
                    placeholder="0"
                    placeholderTextColor={COLORS.subtext}
                    keyboardType="number-pad"
                    value={creditDebtInput}
                    onFocus={() => {
                      if (creditDebtInput === '0') setCreditDebtInput('');
                    }}
                    onChangeText={(txt) =>
                      setCreditDebtInput((prev) => sanitizeNumericTyping(txt, prev))
                    }
                  />

                  <Text style={sharedStyles.label}>Kalan Kredi Limiti Durumu (₺)</Text>
                  <TextInput
                    style={sharedStyles.input}
                    placeholder="0"
                    placeholderTextColor={COLORS.subtext}
                    keyboardType="number-pad"
                    value={remainingCreditLimitInput}
                    onFocus={() => {
                      if (remainingCreditLimitInput === '0')
                        setRemainingCreditLimitInput('');
                    }}
                    onChangeText={(txt) =>
                      setRemainingCreditLimitInput((prev) =>
                        sanitizeNumericTyping(txt, prev)
                      )
                    }
                  />

                  {allInstallments.length > 0 ? (
                    <View style={styles.detailSectionBox}>
                      <Text style={styles.detailSectionTitle}>
                        Aktif Taksit Durumu ({allInstallments.length} taksit)
                      </Text>
                      {allInstallments.map((ins) => (
                        <Text key={ins.id} style={styles.detailEntryItem}>
                          • {ins.title} ({ins.cardName}): {formatTRY(ins.monthlyAmount)}/ay •
                          Kalan {ins.remainingCount}/{ins.installmentCount}
                        </Text>
                      ))}
                    </View>
                  ) : null}

                  {cards.length > 0 ? (
                    <Pressable
                      style={styles.fillCardsBtn}
                      onPress={() => {
                        setBalanceAmount(String(totalCardBalance));
                        setCreditDebtInput(String(currentTotalCreditDebt));
                        setRemainingCreditLimitInput(
                          String(currentTotalRemainingCreditLimit)
                        );
                      }}
                    >
                      <Ionicons name="card-outline" size={14} color={COLORS.primary} />
                      <Text style={styles.fillCardsBtnText}>
                        Güncel kart ve limit değerlerini yaz ({formatTRY(totalCardBalance)})
                      </Text>
                    </Pressable>
                  ) : null}

                  <Text style={sharedStyles.label}>Kısa Not (Opsiyonel)</Text>
                  <TextInput
                    style={sharedStyles.input}
                    placeholder="Örn: Akşam elde kalan toplam para"
                    placeholderTextColor={COLORS.subtext}
                    value={balanceNote}
                    onChangeText={setBalanceNote}
                  />

                  {balanceError ? (
                    <Text style={sharedStyles.errorText}>{balanceError}</Text>
                  ) : null}

                  <View style={sharedStyles.modalActions}>
                    <Pressable
                      style={sharedStyles.btnSecondary}
                      onPress={() => setSelectedDateKey(null)}
                    >
                      <Text style={sharedStyles.btnSecondaryText}>İptal</Text>
                    </Pressable>
                    <Pressable
                      style={sharedStyles.btnPrimary}
                      onPress={handleSaveDailyBalance}
                    >
                      <Text style={sharedStyles.btnPrimaryText}>Takvime Kaydet</Text>
                    </Pressable>
                  </View>

                  {currentExistingBalance ? (
                    <Pressable
                      style={sharedStyles.btnDangerOutline}
                      onPress={handleClearDailyBalance}
                    >
                      <Text style={sharedStyles.btnDangerText}>
                        Bu Günün Kalan Para Kaydını Sil
                      </Text>
                    </Pressable>
                  ) : null}
                </>
              )}
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <Modal visible={subModalVisible} transparent animationType="slide">
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={sharedStyles.modalOverlay}
        >
          <View style={sharedStyles.modalSheet}>
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={sharedStyles.modalTitle}>
                {editingSubId ? 'Aboneliği Düzenle' : 'Yeni Abonelik'}
              </Text>

              <Text style={sharedStyles.label}>Abonelik Adı</Text>
              <TextInput
                style={sharedStyles.input}
                placeholder="Örn: Spotify, iCloud, İnternet"
                placeholderTextColor={COLORS.subtext}
                value={subName}
                onChangeText={setSubName}
              />

              <Text style={sharedStyles.label}>Aylık Tutar (₺)</Text>
              <TextInput
                style={sharedStyles.input}
                placeholder="0"
                placeholderTextColor={COLORS.subtext}
                keyboardType="number-pad"
                value={subAmount}
                onFocus={() => {
                  if (subAmount === '0') setSubAmount('');
                }}
                onChangeText={(txt) =>
                  setSubAmount((prev) => sanitizeNumericTyping(txt, prev))
                }
              />

              <Text style={sharedStyles.label}>Ödeme Günü (1 - 31)</Text>
              <TextInput
                style={sharedStyles.input}
                placeholder="1"
                placeholderTextColor={COLORS.subtext}
                keyboardType="number-pad"
                value={subDay}
                onFocus={() => {
                  if (subDay === '0') setSubDay('');
                }}
                onChangeText={handleSubDayChange}
              />

              <View style={styles.cardSyncBox}>
                <View style={styles.cardSyncHeader}>
                  <View style={{ flex: 1, paddingRight: 10 }}>
                    <Text style={styles.cardSyncTitle}>Çekildi / Ödendi mi?</Text>
                    <Text style={styles.cardSyncSub}>
                      Kapalıysa henüz çekilmemiş/ödenmemiş sayılır.
                    </Text>
                  </View>
                  <Switch
                    value={subCharged}
                    onValueChange={(val) => {
                      setSubCharged(val);
                      if (!val) {
                        setSubDeductFromSource(false);
                      } else if (!isSubOlderThanLatestBalance && subCardId) {
                        setSubDeductFromSource(true);
                      }
                    }}
                    trackColor={{ false: '#D1D5DB', true: '#86EFAC' }}
                    thumbColor={subCharged ? COLORS.green : '#F9FAFB'}
                  />
                </View>

                {subCharged ? (
                  <>
                    <Text style={[styles.cardSyncTitle, { marginTop: 10 }]}>
                      Kayıt / Ödeme Zamanı
                    </Text>
                    <View style={styles.sourceSwitchRow}>
                      <Pressable
                        style={[
                          styles.sourceBtn,
                          subPaymentTiming === 'on_due_date' && styles.sourceBtnActive,
                        ]}
                        onPress={() => setSubPaymentTiming('on_due_date')}
                      >
                        <Text
                          style={[
                            styles.sourceBtnText,
                            subPaymentTiming === 'on_due_date' &&
                              styles.sourceBtnTextActive,
                          ]}
                        >
                          Tarihinde Çekildi
                        </Text>
                      </Pressable>
                      <Pressable
                        style={[
                          styles.sourceBtn,
                          subPaymentTiming === 'paid_now' && styles.sourceBtnActive,
                        ]}
                        onPress={() => setSubPaymentTiming('paid_now')}
                      >
                        <Text
                          style={[
                            styles.sourceBtnText,
                            subPaymentTiming === 'paid_now' &&
                              styles.sourceBtnTextActive,
                          ]}
                        >
                          Yeni Ödedim
                        </Text>
                      </Pressable>
                    </View>
                  </>
                ) : null}
              </View>

              <View style={styles.cardSyncBox}>
                <View style={styles.cardSyncHeader}>
                  <View style={{ flex: 1, paddingRight: 10 }}>
                    <Text style={styles.cardSyncTitle}>
                      Kart bakiyesinden veya kredi limitinden düşsün
                    </Text>
                    <Text style={styles.cardSyncSub}>
                      {isSubOlderThanLatestBalance && latestBalanceDateKey
                        ? `${formatDateLabel(latestBalanceDateKey)} tarihli bakiye kaydından önceki güne ait olduğu için varsayılan kapalı; düşürmek istersen açabilirsin.`
                        : 'Açarsan seçili banka kartından veya kredi kartı limitinden düşer.'}
                    </Text>
                  </View>
                  <Switch
                    value={subCharged && subDeductFromSource}
                    disabled={!subCharged || cards.length === 0}
                    onValueChange={(val) => {
                      setSubDeductFromSource(val);
                      if (val && !subCardId) {
                        const picked = getDefaultSourceForSub(subSourceType);
                        setSubSourceType(picked.sourceType);
                        setSubCardId(picked.cardId);
                      }
                    }}
                    trackColor={{ false: '#D1D5DB', true: '#93C5FD' }}
                    thumbColor={
                      subCharged && subDeductFromSource ? COLORS.primary : '#F9FAFB'
                    }
                  />
                </View>

                {subCharged && subDeductFromSource ? (
                  <>
                    <View style={styles.sourceSwitchRow}>
                      <Pressable
                        style={[
                          styles.sourceBtn,
                          subSourceType === 'debit' && styles.sourceBtnActive,
                        ]}
                        onPress={() => handleSelectSubSource('debit')}
                      >
                        <Text
                          style={[
                            styles.sourceBtnText,
                            subSourceType === 'debit' && styles.sourceBtnTextActive,
                          ]}
                        >
                          Banka Kartı
                        </Text>
                      </Pressable>
                      <Pressable
                        style={[
                          styles.sourceBtn,
                          subSourceType === 'credit' && styles.sourceBtnActive,
                        ]}
                        onPress={() => handleSelectSubSource('credit')}
                      >
                        <Text
                          style={[
                            styles.sourceBtnText,
                            subSourceType === 'credit' && styles.sourceBtnTextActive,
                          ]}
                        >
                          Kredi Limiti
                        </Text>
                      </Pressable>
                    </View>

                    {subSourceType === 'debit' ? (
                      bankCards.length === 0 ? (
                        <Text style={styles.cardSyncSub}>
                          Kartlar sekmesinden banka kartı ekleyebilirsin.
                        </Text>
                      ) : (
                        <View style={styles.cardChipsWrap}>
                          {bankCards.map((c) => {
                            const active = subCardId === c.id;
                            return (
                              <Pressable
                                key={c.id}
                                style={[
                                  styles.cardChip,
                                  active && styles.cardChipActive,
                                ]}
                                onPress={() => setSubCardId(c.id)}
                              >
                                <Text
                                  style={[
                                    styles.cardChipText,
                                    active && styles.cardChipTextActive,
                                  ]}
                                >
                                  {c.name} ({formatTRY(c.balance)})
                                </Text>
                              </Pressable>
                            );
                          })}
                        </View>
                      )
                    ) : creditCards.length === 0 ? (
                      <Text style={styles.cardSyncSub}>
                        Kartlar sekmesinden kredi kartı ekleyebilirsin.
                      </Text>
                    ) : (
                      <View style={styles.cardChipsWrap}>
                        {creditCards.map((c) => {
                          const active = subCardId === c.id;
                          const avail = getCreditAvailableLimit(c);
                          return (
                            <Pressable
                              key={c.id}
                              style={[
                                styles.cardChip,
                                active && styles.cardChipActive,
                              ]}
                              onPress={() => setSubCardId(c.id)}
                            >
                              <Text
                                style={[
                                  styles.cardChipText,
                                  active && styles.cardChipTextActive,
                                ]}
                              >
                                {c.name} (Kalan Limit: {formatTRY(avail)})
                              </Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    )}
                  </>
                ) : null}
              </View>

              {subError ? <Text style={sharedStyles.errorText}>{subError}</Text> : null}

              <View style={sharedStyles.modalActions}>
                <Pressable
                  style={sharedStyles.btnSecondary}
                  onPress={() => setSubModalVisible(false)}
                >
                  <Text style={sharedStyles.btnSecondaryText}>İptal</Text>
                </Pressable>
                <Pressable style={sharedStyles.btnPrimary} onPress={handleSaveSub}>
                  <Text style={sharedStyles.btnPrimaryText}>Kaydet</Text>
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  dueAlertCard: {
    backgroundColor: COLORS.amberSoft,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#FCD34D',
  },
  dueTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.text,
  },
  dueSub: {
    fontSize: 12,
    color: COLORS.subtext,
    marginTop: 2,
    marginBottom: 8,
  },
  dueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 8,
    marginTop: 6,
    borderTopWidth: 1,
    borderTopColor: 'rgba(17,24,39,0.08)',
    gap: 8,
  },
  dueItemName: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.text,
  },
  dueItemDay: {
    fontSize: 11,
    color: COLORS.subtext,
  },
  confirmBtn: {
    backgroundColor: COLORS.green,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 9,
  },
  confirmBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  monthTotalBadge: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.red,
  },
  legendRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginBottom: 10,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  legendText: {
    fontSize: 11,
    color: COLORS.subtext,
  },
  weekRow: {
    flexDirection: 'row',
    marginBottom: 6,
  },
  weekDayText: {
    width: '14.285%',
    textAlign: 'center',
    fontSize: 11,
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
  dayCell: {
    borderRadius: 10,
    paddingVertical: 4,
    paddingHorizontal: 2,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 62,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  todayCell: {
    borderColor: COLORS.primary,
    borderWidth: 1.5,
  },
  dayTopMiniRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  dayNumber: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.text,
  },
  calInstallmentEndBadge: {
    fontSize: 8.5,
    fontWeight: '800',
    color: COLORS.amber,
    backgroundColor: COLORS.amberSoft,
    paddingHorizontal: 4,
    borderRadius: 4,
    marginTop: 1,
  },
  calIncomeText: {
    fontSize: 9,
    fontWeight: '800',
    color: COLORS.green,
    marginTop: 1,
  },
  calOutflowText: {
    fontSize: 9,
    fontWeight: '800',
    color: COLORS.red,
  },
  dayEmptyDash: {
    fontSize: 10,
    color: COLORS.subtext,
    marginTop: 1,
  },
  dayBalancePill: {
    fontSize: 8.5,
    fontWeight: '800',
    color: COLORS.primary,
    marginTop: 1,
  },
  calendarTip: {
    fontSize: 11,
    color: COLORS.subtext,
    marginTop: 10,
    textAlign: 'center',
  },
  balanceRecordAmount: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.primary,
  },
  autoNoteSub: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.primary,
    marginTop: 2,
  },
  subTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  chargedPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  chargedPillText: {
    fontSize: 10,
    fontWeight: '700',
  },
  subSourceTag: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.primary,
    marginTop: 2,
  },
  subActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  modalHeaderBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  detailSectionBox: {
    backgroundColor: COLORS.neutralSoft,
    borderRadius: 12,
    padding: 11,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  detailHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  detailSectionTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.text,
    marginBottom: 4,
  },
  newEntryLink: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primary,
  },
  detailEmptyText: {
    fontSize: 12,
    color: COLORS.subtext,
  },
  detailEntryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 7,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    gap: 8,
  },
  detailEntryRowActive: {
    backgroundColor: COLORS.primarySoft,
    borderRadius: 8,
    paddingHorizontal: 6,
  },
  detailEntryTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.text,
  },
  detailEntryMeta: {
    fontSize: 11,
    color: COLORS.subtext,
    marginTop: 1,
  },
  detailEntryItem: {
    fontSize: 12,
    color: COLORS.text,
    marginTop: 2,
  },
  detailRightCol: {
    alignItems: 'flex-end',
    gap: 4,
  },
  detailEntryAmount: {
    fontSize: 13,
    fontWeight: '800',
  },
  detailIcons: {
    flexDirection: 'row',
    gap: 10,
  },
  daySummaryRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 10,
  },
  daySummaryChip: {
    flex: 1,
    backgroundColor: COLORS.neutralSoft,
    borderRadius: 10,
    padding: 10,
  },
  daySummaryLabel: {
    fontSize: 11,
    color: COLORS.subtext,
    fontWeight: '600',
  },
  daySummaryValue: {
    fontSize: 14,
    fontWeight: '800',
    marginTop: 2,
  },
  modeSwitchRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 8,
  },
  modeBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: COLORS.neutralSoft,
    alignItems: 'center',
  },
  modeBtnActive: {
    backgroundColor: COLORS.primary,
  },
  modeBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.text,
  },
  modeBtnTextActive: {
    color: '#FFFFFF',
  },
  categoryChipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
    marginTop: 4,
    marginBottom: 4,
  },
  categoryChip: {
    paddingHorizontal: 10,
    paddingVertical: 7,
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
    marginTop: 14,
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
  cardSyncSub: {
    fontSize: 11,
    color: COLORS.subtext,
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
    fontSize: 11,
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
  fillCardsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    marginTop: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: COLORS.primarySoft,
  },
  fillCardsBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primary,
  },
});
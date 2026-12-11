import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useState } from 'react';
import {
  LayoutAnimation,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { FONT_FAMILY, fontWeightStyle, ThemeColors, useAppTheme } from '../theme/styles';
import CheckToggle from './CheckToggle';
import LiquidBackdrop from './LiquidBackdrop';
import {
  CardInstallmentItem,
  CardItem,
  CustomReminder,
  ExpenseCategoryType,
  ExpenseDetailItem,
  IncomeItem,
  MonthData,
  SubscriptionItem,
  SubscriptionPaymentTiming,
  SubscriptionSourceType,
} from '../types/budget';
import {
  buildCalendarCells,
  calculateMonthMetrics,
  confirmAction,
  formatDateLabel,
  formatTRY,
  getCurrentMonthKey,
  getDaysInMonth,
  getRemainingDurationMonths,
  getTodayDateKey,
  isDurationActiveInMonth,
  isInstallmentDueInMonth,
  pad2,
  parseAmount,
  parseDayOfMonth,
  WEEKDAYS_TR,
} from '../utils/budgetUtils';
import AppModal from './AppModal';
import { getCreditAvailableLimit } from './CardsTab';

export const EXPENSE_CATEGORIES: ExpenseCategoryType[] = [
  'Yemek',
  'Market',
  'Ulaşım',
  'Alışveriş',
  'Faturalar',
  'Eğlence',
  'Sağlık',
  'Diğer',
];

export const DEFAULT_LOW_BALANCE_WARNING_TRY = 4000;

export type ExpenseChargeSourceType = 'debit' | 'credit';

export interface DailyExpenseSaveInput {
  dateKey: string;
  itemId?: string;
  amount: number;
  category: ExpenseCategoryType;
  note?: string;
  cardId?: string;
  sourceType?: ExpenseChargeSourceType;
  deductFromCard: boolean;
  deductFromCredit?: boolean;
}

export interface SubscriptionSaveInput {
  id?: string;
  name: string;
  amount: number;
  billingDay: number;
  durationMonths?: number;
  isCharged: boolean;
  paymentTiming: SubscriptionPaymentTiming;
  deductFromSource: boolean;
  sourceType: SubscriptionSourceType;
  cardId?: string;
}

export interface IncomeSaveInput {
  id?: string;
  name: string;
  amount: number;
  payDay: number;
  durationMonths?: number;
  isRecurring: boolean;
  isConfirmed: boolean;
  cardId?: string;
  applyToCard: boolean;
}

interface Props {
  month: MonthData;
  cards: CardItem[];
  totalCardBalance: number;
  lastUsedExpenseCardId?: string;
  lastUsedExpenseSourceType?: ExpenseChargeSourceType;
  privacyMode?: boolean;
  autoCountPastNoSpendDays?: boolean;
  customReminders?: CustomReminder[];
  onSaveIncome: (input: IncomeSaveInput) => void;
  onToggleIncomeConfirmed: (incomeId: string) => void;
  onDeleteIncome: (incomeId: string) => void;
  onSaveSubscription: (input: SubscriptionSaveInput) => void;
  onToggleSubscriptionCharged: (subId: string, deductWhenCharging?: boolean) => void;
  onToggleSubscriptionPaused?: (subId: string) => void;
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
  onToggleNoSpendDay?: (dateKey: string, dailyLimit?: number) => void;
  onToggleReminderLogForDay?: (
    dateKey: string,
    reminderId: string,
    reminderTitle?: string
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
  lastUsedExpenseCardId,
  lastUsedExpenseSourceType,
  privacyMode = false,
  autoCountPastNoSpendDays = false,
  customReminders = [],
  onSaveIncome,
  onToggleIncomeConfirmed,
  onDeleteIncome,
  onSaveSubscription,
  onToggleSubscriptionCharged,
  onToggleSubscriptionPaused,
  onDeleteSubscription,
  onSaveDailyExpense,
  onDeleteExpenseDetail,
  onClearDailyExpense,
  onUpdateDailyBalance,
  onToggleNoSpendDay,
  onToggleReminderLogForDay,
}: Props) {
  const { colors: COLORS, sharedStyles } = useAppTheme();
  const styles = useMemo(() => createStyles(COLORS), [COLORS]);
  const fmt = (val: number) => (privacyMode ? '•••• ₺' : formatTRY(val));
  const calendarTrackableReminders = useMemo(
    () => customReminders.filter((r) => r.trackOnCalendar),
    [customReminders]
  );
  const metrics = calculateMonthMetrics(month);
  const cells = buildCalendarCells(month.monthKey);
  const todayKey = getTodayDateKey();
  const currentMonthKey = getCurrentMonthKey();
  const isCurrentMonth = todayKey.startsWith(month.monthKey);
  const isFutureMonth = month.monthKey > currentMonthKey;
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
      (c.installments ?? [])
        .filter((ins) => isInstallmentDueInMonth(ins, month.monthKey))
        .map((ins) => ({ ...ins, cardName: c.name }))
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

  const shouldDefaultDeductForDate = (dateKey: string, hasSource: boolean) => {
    if (!hasSource) return false;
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

  const [recurringTab, setRecurringTab] = useState<'subs' | 'incomes'>('subs');
  const [showExpiredItems, setShowExpiredItems] = useState(false);
  const [showPausedSubs, setShowPausedSubs] = useState(false);
  const [balanceListModalVisible, setBalanceListModalVisible] = useState(false);

  const [previewDateKey, setPreviewDateKey] = useState<string>(() =>
    todayKey.startsWith(month.monthKey) ? todayKey : `${month.monthKey}-01`
  );
  const [dayDetailExpanded, setDayDetailExpanded] = useState(false);

  useEffect(() => {
    setPreviewDateKey(
      todayKey.startsWith(month.monthKey) ? todayKey : `${month.monthKey}-01`
    );
    setDayDetailExpanded(false);
  }, [month.monthKey, todayKey]);

  const [selectedDateKey, setSelectedDateKey] = useState<string | null>(null);
  const [dayModalTab, setDayModalTab] = useState<'expense' | 'balance'>('expense');

  const [editingExpenseItemId, setEditingExpenseItemId] = useState<string | null>(null);
  const [expenseCategory, setExpenseCategory] =
    useState<ExpenseCategoryType>('Yemek');
  const [expenseAmount, setExpenseAmount] = useState('');
  const [expenseNote, setExpenseNote] = useState('');
  const [expenseSourceType, setExpenseSourceType] =
    useState<ExpenseChargeSourceType>('debit');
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
  const [subDurationMonths, setSubDurationMonths] = useState('');
  const [subCharged, setSubCharged] = useState(true);
  const [subPaymentTiming, setSubPaymentTiming] =
    useState<SubscriptionPaymentTiming>('on_due_date');
  const [subDeductFromSource, setSubDeductFromSource] = useState(false);
  const [subSourceType, setSubSourceType] = useState<SubscriptionSourceType>('debit');
  const [subCardId, setSubCardId] = useState<string | undefined>(undefined);
  const [subError, setSubError] = useState('');

  const [incModalVisible, setIncModalVisible] = useState(false);
  const [editingIncId, setEditingIncId] = useState<string | null>(null);
  const [incName, setIncName] = useState('');
  const [incAmount, setIncAmount] = useState('');
  const [incPayDay, setIncPayDay] = useState('1');
  const [incDurationMonths, setIncDurationMonths] = useState('');
  const [incIsRecurring, setIncIsRecurring] = useState(true);
  const [incIsConfirmed, setIncIsConfirmed] = useState(true);
  const [incApplyToCard, setIncApplyToCard] = useState(false);
  const [incCardId, setIncCardId] = useState<string | undefined>(undefined);
  const [incError, setIncError] = useState('');

  const activeMonthSubscriptions = month.subscriptions.filter((s) =>
    isDurationActiveInMonth(s, month.monthKey)
  );
  const expiredMonthSubscriptions = month.subscriptions.filter(
    (s) => !isDurationActiveInMonth(s, month.monthKey)
  );

  const activeMonthIncomes = month.incomes.filter((i) =>
    isDurationActiveInMonth(i, month.monthKey)
  );
  const expiredMonthIncomes = month.incomes.filter(
    (i) => !isDurationActiveInMonth(i, month.monthKey)
  );

  const resetExpenseFormForNew = (targetDateKey?: string) => {
    const activeDate = targetDateKey ?? selectedDateKey ?? todayKey;
    setEditingExpenseItemId(null);
    setExpenseCategory('Yemek');
    setExpenseAmount('');
    setExpenseNote('');

    const preferredCard =
      lastUsedExpenseCardId &&
      cards.find((c) => c.id === lastUsedExpenseCardId);

    if (preferredCard) {
      const nextSrc: ExpenseChargeSourceType =
        preferredCard.kind === 'credit' ? 'credit' : 'debit';
      setExpenseSourceType(lastUsedExpenseSourceType ?? nextSrc);
      setSelectedCardId(preferredCard.id);
      setDeductFromCard(shouldDefaultDeductForDate(activeDate, true));
    } else if (bankCards.length > 0) {
      setExpenseSourceType('debit');
      setSelectedCardId(bankCards[0].id);
      setDeductFromCard(shouldDefaultDeductForDate(activeDate, true));
    } else if (creditCards.length > 0) {
      setExpenseSourceType('credit');
      setSelectedCardId(creditCards[0].id);
      setDeductFromCard(shouldDefaultDeductForDate(activeDate, true));
    } else {
      setExpenseSourceType('debit');
      setSelectedCardId(undefined);
      setDeductFromCard(false);
    }
    setExpenseError('');
  };

  const startEditExpenseDetail = (item: ExpenseDetailItem) => {
    setDayModalTab('expense');
    setEditingExpenseItemId(item.id);
    setExpenseCategory(item.category ?? 'Diğer');
    setExpenseAmount(item.amount > 0 ? String(item.amount) : '');
    setExpenseNote(item.note ?? '');

    const candidateId = item.appliedCardId ?? item.cardId;
    const matchedCredit = creditCards.find((c) => c.id === candidateId);
    const matchedBank = bankCards.find((c) => c.id === candidateId);

    if (matchedCredit) {
      setExpenseSourceType('credit');
      setSelectedCardId(matchedCredit.id);
      setDeductFromCard(Boolean(item.appliedCardId));
    } else if (matchedBank) {
      setExpenseSourceType('debit');
      setSelectedCardId(matchedBank.id);
      setDeductFromCard(Boolean(item.appliedCardId));
    } else if (bankCards.length > 0) {
      setExpenseSourceType('debit');
      setSelectedCardId(bankCards[0].id);
      setDeductFromCard(false);
    } else if (creditCards.length > 0) {
      setExpenseSourceType('credit');
      setSelectedCardId(creditCards[0].id);
      setDeductFromCard(false);
    } else {
      setExpenseSourceType('debit');
      setSelectedCardId(undefined);
      setDeductFromCard(false);
    }
    setExpenseError('');
  };

  const handleSelectExpenseSourceType = (nextType: ExpenseChargeSourceType) => {
    setExpenseSourceType(nextType);
    if (nextType === 'debit') {
      if (!bankCards.some((c) => c.id === selectedCardId)) {
        setSelectedCardId(bankCards[0]?.id);
      }
      if (bankCards.length > 0) {
        setDeductFromCard(
          shouldDefaultDeductForDate(selectedDateKey ?? todayKey, true)
        );
      }
    } else {
      if (!creditCards.some((c) => c.id === selectedCardId)) {
        setSelectedCardId(creditCards[0]?.id);
      }
      if (creditCards.length > 0) {
        setDeductFromCard(
          shouldDefaultDeductForDate(selectedDateKey ?? todayKey, true)
        );
      }
    }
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
      setExpenseError('Geçerli bir tutar girin.');
      return;
    }
    if (deductFromCard && !selectedCardId) {
      setExpenseError(
        expenseSourceType === 'credit' ? 'Kredi kartı seçin.' : 'Banka kartı seçin.'
      );
      return;
    }

    const isCredit = deductFromCard && expenseSourceType === 'credit';
    const isDebit = deductFromCard && expenseSourceType === 'debit';

    if (isDebit && selectedCardId) {
      const card = bankCards.find((c) => c.id === selectedCardId);
      if (card && parsed > card.balance) {
        setExpenseError(
          `${card.name} bakiyesi yetersiz (${formatTRY(card.balance)}).`
        );
        return;
      }
    }
    if (isCredit && selectedCardId) {
      const card = creditCards.find((c) => c.id === selectedCardId);
      const avail = card ? getCreditAvailableLimit(card) : 0;
      if (card && parsed > avail) {
        setExpenseError(
          `${card.name} kalan limiti yetersiz (${formatTRY(avail)}).`
        );
        return;
      }
    }

    onSaveDailyExpense({
      dateKey: selectedDateKey,
      itemId: editingExpenseItemId ?? undefined,
      amount: parsed,
      category: expenseCategory,
      note: expenseNote.trim() || undefined,
      cardId: selectedCardId,
      sourceType: expenseSourceType,
      deductFromCard: isDebit,
      deductFromCredit: isCredit,
    });
    setSelectedDateKey(null);
  };

  const handleClearExpenseClick = () => {
    if (!selectedDateKey) return;
    onClearDailyExpense(selectedDateKey);
    setSelectedDateKey(null);
  };

  const handleSaveDailyBalance = () => {
    if (!selectedDateKey) return;
    const parsed = parseAmount(balanceAmount);
    if (parsed === null) {
      setBalanceError('Geçerli bir bakiye girin.');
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
    setSubDurationMonths('');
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
    setSubDurationMonths(
      typeof sub.durationMonths === 'number' && sub.durationMonths > 0
        ? String(sub.durationMonths)
        : ''
    );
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
    const parsedDuration = subDurationMonths.trim()
      ? Math.max(0, Math.floor(Number(subDurationMonths.replace(',', '.')) || 0))
      : undefined;
    const durationMonths =
      parsedDuration && parsedDuration > 0 ? parsedDuration : undefined;

    const existingSub = editingSubId
      ? month.subscriptions.find((s) => s.id === editingSubId)
      : undefined;

    if (!trimmed) {
      setSubError('Abonelik adını yazın.');
      return;
    }
    if (amount === null || amount <= 0) {
      setSubError('Geçerli bir tutar girin.');
      return;
    }
    if (billingDay === null) {
      setSubError('Gün 1-31 arası olmalı.');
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
      if (subSourceType === 'debit') {
        if (!subCardId) {
          setSubError('Banka kartı seçin.');
          return;
        }
        const card = bankCards.find((c) => c.id === subCardId);
        if (card && amount > card.balance) {
          setSubError(`${card.name} bakiyesi yetersiz (${formatTRY(card.balance)}).`);
          return;
        }
      }
      if (subSourceType === 'credit') {
        if (!subCardId) {
          setSubError('Kredi kartı seçin.');
          return;
        }
        const card = creditCards.find((c) => c.id === subCardId);
        const avail = card ? getCreditAvailableLimit(card) : 0;
        if (card && amount > avail) {
          setSubError(`${card.name} kalan limiti yetersiz (${formatTRY(avail)}).`);
          return;
        }
      }
    }

    onSaveSubscription({
      id: editingSubId ?? undefined,
      name: trimmed,
      amount,
      billingDay,
      durationMonths,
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
    confirmAction('Aboneliği Sil', `"${sub.name}" silinsin mi?`, () =>
      onDeleteSubscription(sub.id)
    );
  };

  const openAddInc = () => {
    const defaultCard = bankCards[0]?.id;
    setEditingIncId(null);
    setIncName('');
    setIncAmount('');
    setIncPayDay('1');
    setIncDurationMonths('');
    setIncIsRecurring(true);
    setIncIsConfirmed(!isFutureMonth);
    setIncCardId(defaultCard);
    setIncApplyToCard(!isFutureMonth && Boolean(defaultCard));
    setIncError('');
    setIncModalVisible(true);
  };

  const openEditInc = (item: IncomeItem) => {
    const existingCardValid =
      item.appliedCardId && bankCards.some((c) => c.id === item.appliedCardId)
        ? item.appliedCardId
        : item.cardId && bankCards.some((c) => c.id === item.cardId)
        ? item.cardId
        : bankCards[0]?.id;

    setEditingIncId(item.id);
    setIncName(item.name);
    setIncAmount(item.amount > 0 ? String(item.amount) : '');
    setIncPayDay(String(item.payDay));
    setIncDurationMonths(
      typeof item.durationMonths === 'number' && item.durationMonths > 0
        ? String(item.durationMonths)
        : ''
    );
    setIncIsRecurring(item.isRecurring !== false);
    setIncIsConfirmed(item.isConfirmed !== false);
    setIncCardId(existingCardValid);
    setIncApplyToCard(Boolean(item.appliedCardId && existingCardValid));
    setIncError('');
    setIncModalVisible(true);
  };

  const handleSaveInc = () => {
    const trimmed = incName.trim();
    const amount = parseAmount(incAmount);
    const payDay = parseDayOfMonth(incPayDay);
    const maxDay = getDaysInMonth(month.monthKey);
    const parsedDuration = incDurationMonths.trim()
      ? Math.max(0, Math.floor(Number(incDurationMonths.replace(',', '.')) || 0))
      : undefined;
    const durationMonths =
      parsedDuration && parsedDuration > 0 ? parsedDuration : undefined;

    if (!trimmed) {
      setIncError('Gelir adını yazın.');
      return;
    }
    if (amount === null || amount <= 0) {
      setIncError('Geçerli bir tutar girin.');
      return;
    }
    if (payDay === null || (!incIsRecurring && payDay > maxDay)) {
      setIncError(
        incIsRecurring ? 'Gün 1-31 arası olmalı.' : `Gün 1-${maxDay} arası olmalı.`
      );
      return;
    }
    if (incApplyToCard && incIsConfirmed && !incCardId) {
      setIncError('Banka kartı seçin.');
      return;
    }

    onSaveIncome({
      id: editingIncId ?? undefined,
      name: trimmed,
      amount,
      payDay,
      durationMonths,
      isRecurring: incIsRecurring,
      isConfirmed: incIsRecurring ? incIsConfirmed : true,
      cardId: incCardId,
      applyToCard: incApplyToCard && Boolean(incCardId),
    });
    setIncModalVisible(false);
  };

  const handleDeleteInc = (item: IncomeItem) => {
    const warning = item.appliedCardId
      ? `"${item.name}" silinsin mi? (${formatTRY(
          item.appliedAmount || item.amount
        )} karttan düşülür)`
      : `"${item.name}" silinsin mi?`;
    confirmAction('Geliri Sil', warning, () => onDeleteIncome(item.id));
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
      ? activeMonthIncomes.filter(
          (inc) => Math.min(inc.payDay, metrics.daysInMonth) === selectedDayNum
        )
      : [];
  const selectedDaySubs =
    selectedDayNum !== null
      ? activeMonthSubscriptions.filter(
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
  const sortedSubs = [...activeMonthSubscriptions].sort((a, b) => {
    if (a.isActive !== b.isActive) return a.isActive ? -1 : 1;
    return a.billingDay - b.billingDay;
  });
  const pausedSubsCount = sortedSubs.filter((s) => !s.isActive).length;
  const subsToRender = sortedSubs.filter((s) => s.isActive || showPausedSubs);
  const sortedIncomes = [...activeMonthIncomes].sort((a, b) => a.payDay - b.payDay);

  const expiredCount =
    recurringTab === 'subs'
      ? expiredMonthSubscriptions.length
      : expiredMonthIncomes.length;

  const activePreviewDate = previewDateKey.startsWith(month.monthKey)
    ? previewDateKey
    : isCurrentMonth
    ? todayKey
    : `${month.monthKey}-01`;
  const previewDayNum = Number(activePreviewDate.split('-')[2]) || 1;
  const previewExpenseEntry = month.dailyExpenses[activePreviewDate];
  const previewExpenseItems: ExpenseDetailItem[] =
    previewExpenseEntry?.items && previewExpenseEntry.items.length > 0
      ? previewExpenseEntry.items
      : previewExpenseEntry && previewExpenseEntry.amount > 0
      ? [
          {
            id: 'legacy-preview',
            amount: previewExpenseEntry.amount,
            category: 'Diğer',
            note: previewExpenseEntry.note,
            cardId: previewExpenseEntry.cardId,
            appliedCardId: previewExpenseEntry.appliedCardId,
            appliedAmount: previewExpenseEntry.appliedAmount,
          },
        ]
      : [];
  const previewBalanceEntry = dailyBalances[activePreviewDate];
  const previewIncomes = activeMonthIncomes.filter(
    (inc) => Math.min(inc.payDay, metrics.daysInMonth) === previewDayNum
  );
  const previewSubs = activeMonthSubscriptions.filter(
    (s) => s.isActive && Math.min(s.billingDay, metrics.daysInMonth) === previewDayNum
  );
  const previewInstallments = allInstallments.filter(
    (ins) => Math.min(ins.billingDay, metrics.daysInMonth) === previewDayNum
  );

  const hasAnyChargeSource = bankCards.length > 0 || creditCards.length > 0;

  return (
    <ScrollView
      style={styles.pageScroll}
      contentContainerStyle={styles.pageContent}
      showsVerticalScrollIndicator={false}
    >
      {/* Seamless Liquid Glass Fade Aylık Özet Hero */}
      <View style={styles.heroWrap}>
        <LiquidBackdrop variant="compact" />
        <View style={styles.heroInner}>
          <View style={styles.calHeroTopRow}>
            <Text style={styles.calHeroTitle}>Aylık Akış</Text>
            <Pressable
              style={({ pressed }) => [
                styles.calHeroRecordsBtn,
                pressed && { opacity: 0.85, transform: [{ scale: 0.96 }] },
              ]}
              onPress={() => setBalanceListModalVisible(true)}
              accessibilityRole="button"
              accessibilityLabel="Kayıtlı bakiye günlerini gör"
            >
              <Ionicons name="bookmark-outline" size={13} color={COLORS.heroText} />
              <Text style={styles.calHeroRecordsText}>
                Kayıtlar ({sortedBalanceEntries.length})
              </Text>
            </Pressable>
          </View>

          <View style={styles.calHeroStatsRow}>
            <View style={styles.calHeroStatCol}>
              <Text style={styles.calHeroStatLabel}>Gelir</Text>
              <Text
                style={[styles.calHeroStatVal, { color: COLORS.heroPositive }]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
              >
                +{fmt(metrics.totalIncome)}
              </Text>
            </View>
            <View style={styles.calHeroDivider} />
            <View style={styles.calHeroStatCol}>
              <Text style={styles.calHeroStatLabel}>Gider</Text>
              <Text
                style={[styles.calHeroStatVal, { color: COLORS.heroNegative }]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
              >
                -{fmt(metrics.totalDailyExpenses + metrics.totalSubscriptions)}
              </Text>
            </View>
            <View style={styles.calHeroDivider} />
            <View style={styles.calHeroStatCol}>
              <Text style={styles.calHeroStatLabel}>Ref / Gün</Text>
              <Text
                style={styles.calHeroStatVal}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
              >
                {fmt(metrics.referenceDailyLimit)}
              </Text>
            </View>
          </View>
        </View>
      </View>

      <View style={styles.bodyContainer}>
        {/* Modern Takvim Kartı */}
      <View style={sharedStyles.card}>
        <View style={styles.legendRow}>
          <View style={styles.legendItem}>
            <View style={[styles.dot, { backgroundColor: COLORS.green }]} />
            <Text style={styles.legendText}>Gelir</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.dot, { backgroundColor: COLORS.red }]} />
            <Text style={styles.legendText}>Gider</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.dot, { backgroundColor: COLORS.primary }]} />
            <Text style={styles.legendText}>Bakiye</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.dot, { backgroundColor: COLORS.noSpend }]} />
            <Text style={styles.legendText}>Harcamasız</Text>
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
            const isSelected = cell.dateKey === activePreviewDate;

            const dayIncomes = activeMonthIncomes.filter(
              (inc) => Math.min(inc.payDay, metrics.daysInMonth) === cell.day
            );
            const dayIncomeSum = dayIncomes.reduce((s, i) => s + i.amount, 0);

            const daySubs = activeMonthSubscriptions.filter(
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
            const hasBalance = Boolean(balanceEntry);
            const isNoSpendMarked =
              spent === 0 &&
              (Boolean(month.noSpendDays?.[cell.dateKey]) ||
                (autoCountPastNoSpendDays && cell.dateKey < todayKey));
            const snapLimit =
              month.dailyLimitSnapshots?.[cell.dateKey] ?? metrics.referenceDailyLimit;
            const isUnderLimitDay =
              spent > 0 && snapLimit > 0 && spent <= snapLimit;
            const dayReminderIds = month.reminderLogs?.[cell.dateKey] ?? [];
            const hasCustomReminderDone = dayReminderIds.length > 0;

            return (
              <View key={cell.key} style={styles.dayCellWrapper}>
                <Pressable
                  onPress={() => {
                    if (isSelected && dayDetailExpanded) {
                      LayoutAnimation.configureNext(
                        LayoutAnimation.Presets.easeInEaseOut
                      );
                      setDayDetailExpanded(false);
                    } else {
                      LayoutAnimation.configureNext(
                        LayoutAnimation.Presets.easeInEaseOut
                      );
                      setPreviewDateKey(cell.dateKey!);
                      setDayDetailExpanded(true);
                    }
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`${cell.day}. gün`}
                  style={({ pressed }) => [
                    styles.dayCell,
                    isNoSpendMarked && !isSelected && { backgroundColor: COLORS.noSpendSoft },
                    isUnderLimitDay && !isNoSpendMarked && !isSelected && { backgroundColor: COLORS.greenSoft },
                    isSelected && { backgroundColor: COLORS.primarySoft },
                    pressed && { opacity: 0.75 },
                  ]}
                >
                  <View
                    style={[
                      styles.dayNumberCircle,
                      isToday && !isSelected && styles.todayCircle,
                      isSelected && styles.selectedCircle,
                    ]}
                  >
                    <Text
                      style={[
                        styles.dayNumber,
                        isToday &&
                          !isSelected && {
                            color: COLORS.ctaText,
                            fontWeight: '700',
                          },
                        isSelected && {
                          color: '#FFFFFF',
                          fontWeight: '700',
                        },
                      ]}
                    >
                      {cell.day}
                    </Text>
                  </View>

                  <View style={styles.cellDotsRow}>
                    {isNoSpendMarked ? (
                      <View style={[styles.microDot, { backgroundColor: COLORS.noSpend }]} />
                    ) : null}
                    {hasIncome || isUnderLimitDay ? (
                      <View style={[styles.microDot, { backgroundColor: COLORS.green }]} />
                    ) : null}
                    {hasOutflow && !isUnderLimitDay ? (
                      <View style={[styles.microDot, { backgroundColor: COLORS.red }]} />
                    ) : null}
                    {hasBalance ? (
                      <View style={[styles.microDot, { backgroundColor: COLORS.primary }]} />
                    ) : null}
                    {hasCustomReminderDone ? (
                      <View style={[styles.microDot, { backgroundColor: '#A78BFA' }]} />
                    ) : null}
                    {endingInstallmentsToday.length > 0 ? (
                      <View style={[styles.microDot, { backgroundColor: COLORS.amber }]} />
                    ) : null}
                  </View>
                </Pressable>
              </View>
            );
          })}
        </View>
      </View>

      {/* Seçili Gün Açılır Detay Menüsü */}
      <View style={sharedStyles.card}>
        <Pressable
          style={styles.previewTopToggleRow}
          onPress={() => {
            LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
            setDayDetailExpanded((v) => !v);
          }}
          accessibilityRole="button"
          accessibilityLabel="Gün detayını aç veya kapat"
        >
          <View style={styles.flexShrink1}>
            <View style={styles.previewTitleRow}>
              <Text style={sharedStyles.sectionTitle} numberOfLines={1}>
                {formatDateLabel(activePreviewDate)}
              </Text>
              {activePreviewDate === todayKey ? (
                <View style={styles.todayChip}>
                  <Text style={styles.todayChipText}>Bugün</Text>
                </View>
              ) : null}
              {calendarTrackableReminders
                .filter((rem) =>
                  (month.reminderLogs?.[activePreviewDate] ?? []).includes(rem.id)
                )
                .map((rem) => (
                  <View key={rem.id} style={styles.mealBadgeChip}>
                    <Ionicons name="checkmark-circle" size={11} color="#A78BFA" />
                    <Text style={styles.mealBadgeText} numberOfLines={1}>
                      {rem.title}
                    </Text>
                  </View>
                ))}
            </View>
            <Text style={styles.previewSummaryLine} numberOfLines={1}>
              {[
                Boolean(month.noSpendDays?.[activePreviewDate]) &&
                previewExpenseItems.length === 0
                  ? 'Harcamadım ✓'
                  : null,
                previewIncomes.length > 0 ? `${previewIncomes.length} gelir` : null,
                previewSubs.length + previewExpenseItems.length + previewInstallments.length > 0
                  ? `${
                      previewSubs.length +
                      previewExpenseItems.length +
                      previewInstallments.length
                    } gider`
                  : null,
                previewBalanceEntry
                  ? `Bakiye: ${fmt(previewBalanceEntry.amount)}`
                  : null,
              ]
                .filter(Boolean)
                .join(' · ') || 'Hareket yok · Dokunarak aç'}
            </Text>
          </View>
          <View style={styles.previewChevronCircle}>
            <Ionicons
              name={dayDetailExpanded ? 'chevron-up' : 'chevron-down'}
              size={16}
              color={COLORS.subtext}
            />
          </View>
        </Pressable>

        <View style={styles.previewActionsBar}>
          <Pressable
            style={styles.previewActionPill}
            onPress={() => openDayModal(activePreviewDate, 'expense')}
          >
            <Ionicons name="add" size={14} color={COLORS.primary} />
            <Text style={styles.previewActionText}>Harcama</Text>
          </Pressable>
          <Pressable
            style={styles.previewSecondaryPill}
            onPress={() => openDayModal(activePreviewDate, 'balance')}
          >
            <Text style={styles.previewSecondaryText}>Bakiye</Text>
          </Pressable>
          {onToggleNoSpendDay && previewExpenseItems.length === 0 ? (
            <Pressable
              style={[
                styles.previewSecondaryPill,
                Boolean(month.noSpendDays?.[activePreviewDate]) && {
                  backgroundColor: COLORS.noSpendSoft,
                },
              ]}
              onPress={() =>
                onToggleNoSpendDay(activePreviewDate, metrics.referenceDailyLimit)
              }
            >
              <Text
                style={[
                  styles.previewSecondaryText,
                  Boolean(month.noSpendDays?.[activePreviewDate]) && {
                    color: COLORS.noSpend,
                  },
                ]}
              >
                {Boolean(month.noSpendDays?.[activePreviewDate])
                  ? 'Harcamadım ✓'
                  : 'Harcamadım'}
              </Text>
            </Pressable>
          ) : null}
          {onToggleReminderLogForDay
            ? calendarTrackableReminders.map((rem) => {
                const done = (
                  month.reminderLogs?.[activePreviewDate] ?? []
                ).includes(rem.id);
                return (
                  <Pressable
                    key={rem.id}
                    style={[
                      styles.previewSecondaryPill,
                      done && {
                        backgroundColor: 'rgba(167, 139, 250, 0.16)',
                      },
                    ]}
                    onPress={() =>
                      onToggleReminderLogForDay(
                        activePreviewDate,
                        rem.id,
                        rem.title
                      )
                    }
                  >
                    <Text
                      style={[
                        styles.previewSecondaryText,
                        done && { color: '#A78BFA' },
                      ]}
                      numberOfLines={1}
                    >
                      {done ? `${rem.title} ✓` : rem.title}
                    </Text>
                  </Pressable>
                );
              })
            : null}
        </View>

        {dayDetailExpanded ? (
          previewIncomes.length === 0 &&
          previewSubs.length === 0 &&
          previewInstallments.length === 0 &&
          previewExpenseItems.length === 0 ? (
            <Text style={styles.previewEmptyText}>
              Bu gün için kayıtlı gelir veya gider yok.
            </Text>
          ) : (
            <View style={styles.previewList}>
            {previewIncomes.map((inc) => (
              <Pressable
                key={inc.id}
                style={sharedStyles.rowItem}
                onPress={() => openDayModal(activePreviewDate, 'expense')}
              >
                <View style={[styles.flowIconCircle, { backgroundColor: COLORS.greenSoft }]}>
                  <Ionicons name="arrow-down-outline" size={16} color={COLORS.green} />
                </View>
                <View style={[styles.flexShrink1, { paddingRight: 8 }]}>
                  <Text style={sharedStyles.rowTitle} numberOfLines={1}>
                    {inc.name}
                  </Text>
                  <Text style={sharedStyles.rowSub}>
                    Gelir · {inc.isConfirmed !== false ? 'Yattı' : 'Bekliyor'}
                  </Text>
                </View>
                <Text style={[styles.previewAmt, { color: COLORS.green }]}>
                  +{fmt(inc.amount)}
                </Text>
              </Pressable>
            ))}

            {previewSubs.map((s) => (
              <Pressable
                key={s.id}
                style={sharedStyles.rowItem}
                onPress={() => openDayModal(activePreviewDate, 'expense')}
              >
                <View style={[styles.flowIconCircle, { backgroundColor: COLORS.amberSoft }]}>
                  <Ionicons name="repeat-outline" size={16} color={COLORS.amber} />
                </View>
                <View style={[styles.flexShrink1, { paddingRight: 8 }]}>
                  <Text style={sharedStyles.rowTitle} numberOfLines={1}>
                    {s.name}
                  </Text>
                  <Text style={sharedStyles.rowSub}>
                    Abonelik · {s.isCharged !== false ? 'Çekildi' : 'Bekliyor'}
                  </Text>
                </View>
                <Text style={[styles.previewAmt, { color: COLORS.red }]}>
                  -{fmt(s.amount)}
                </Text>
              </Pressable>
            ))}

            {previewInstallments.map((ins) => (
              <View key={ins.id} style={sharedStyles.rowItem}>
                <View style={[styles.flowIconCircle, { backgroundColor: COLORS.primarySoft }]}>
                  <Ionicons name="layers-outline" size={16} color={COLORS.primary} />
                </View>
                <View style={[styles.flexShrink1, { paddingRight: 8 }]}>
                  <Text style={sharedStyles.rowTitle} numberOfLines={1}>
                    {ins.title} ({ins.cardName})
                  </Text>
                  <Text style={sharedStyles.rowSub}>Taksit</Text>
                </View>
                <Text style={[styles.previewAmt, { color: COLORS.red }]}>
                  -{fmt(ins.monthlyAmount)}
                </Text>
              </View>
            ))}

            {previewExpenseItems.map((det) => {
              const cardLabel = getCardName(det.appliedCardId ?? det.cardId);
              return (
                <Pressable
                  key={det.id}
                  style={sharedStyles.rowItem}
                  onPress={() => openDayModal(activePreviewDate, 'expense')}
                >
                  <View style={[styles.flowIconCircle, { backgroundColor: COLORS.redSoft }]}>
                    <Ionicons name="receipt-outline" size={16} color={COLORS.red} />
                  </View>
                  <View style={[styles.flexShrink1, { paddingRight: 8 }]}>
                    <Text style={sharedStyles.rowTitle} numberOfLines={1}>
                      {det.note ? det.note : det.category ?? 'Gider'}
                    </Text>
                    <Text style={sharedStyles.rowSub} numberOfLines={1}>
                      {cardLabel ?? 'Kart bağımsız'}
                    </Text>
                  </View>
                  <Text style={[styles.previewAmt, { color: COLORS.red }]}>
                    -{fmt(det.amount)}
                  </Text>
                </Pressable>
              );
            })}
            </View>
          )
        ) : null}
      </View>

      <View style={sharedStyles.card}>
        <View style={sharedStyles.sectionHeader}>
          <View style={styles.flexShrink1}>
            <Text style={sharedStyles.sectionTitle} numberOfLines={1}>
              Düzenli Akışlar
            </Text>
            <Text style={sharedStyles.rowSub} numberOfLines={1}>
              {recurringTab === 'subs'
                ? `Aylık Abonelik: ${fmt(
                    sortedSubs
                      .filter((x) => x.isActive)
                      .reduce((s, x) => s + x.amount, 0)
                  )}`
                : `Aylık Gelir: ${fmt(
                    sortedIncomes.reduce((s, x) => s + x.amount, 0)
                  )}`}
            </Text>
          </View>
          <Pressable
            style={sharedStyles.addButton}
            onPress={() => (recurringTab === 'subs' ? openAddSub() : openAddInc())}
          >
            <Ionicons name="add" size={16} color={COLORS.primary} />
            <Text style={sharedStyles.addButtonText} numberOfLines={1}>
              {recurringTab === 'subs' ? 'Abonelik' : 'Gelir'}
            </Text>
          </Pressable>
        </View>

        <View style={styles.recurringSegmentRow}>
          <Pressable
            style={[
              styles.recurringSegmentBtn,
              recurringTab === 'subs' && styles.recurringSegmentBtnActive,
            ]}
            onPress={() => {
              setRecurringTab('subs');
              setShowExpiredItems(false);
            }}
          >
            <Text
              style={[
                styles.recurringSegmentText,
                recurringTab === 'subs' && styles.recurringSegmentTextActive,
              ]}
              numberOfLines={1}
            >
              Abonelik / Gider ({sortedSubs.length})
            </Text>
          </Pressable>
          <Pressable
            style={[
              styles.recurringSegmentBtn,
              recurringTab === 'incomes' && styles.recurringSegmentBtnActive,
            ]}
            onPress={() => {
              setRecurringTab('incomes');
              setShowExpiredItems(false);
            }}
          >
            <Text
              style={[
                styles.recurringSegmentText,
                recurringTab === 'incomes' && styles.recurringSegmentTextActive,
              ]}
              numberOfLines={1}
            >
              Gelirler ({sortedIncomes.length})
            </Text>
          </Pressable>
        </View>

        {recurringTab === 'subs' ? (
          sortedSubs.length === 0 ? (
            <View style={styles.inlineEmptyRow}>
              <Text style={sharedStyles.emptyText}>Henüz abonelik yok.</Text>
              <Pressable style={styles.inlineActionChip} onPress={openAddSub}>
                <Text style={styles.inlineActionChipText}>+ Abonelik Ekle</Text>
              </Pressable>
            </View>
          ) : (
            subsToRender.map((sub) => {
              const charged = sub.isCharged !== false;
              const appliedCardName = getCardName(sub.appliedCardId);
              const plannedCardName = getCardName(sub.cardId);
              const remMonths = getRemainingDurationMonths(sub, month.monthKey);
              const durationLabel =
                typeof remMonths === 'number' ? ` · ${remMonths} ay` : '';
              const cardText = appliedCardName ?? plannedCardName;

              return (
                <View
                  key={sub.id}
                  style={[sharedStyles.rowItem, !sub.isActive && { opacity: 0.56 }]}
                >
                  <Pressable
                    style={[styles.flowRowLeft, styles.flexShrink1]}
                    onPress={() => openEditSub(sub)}
                  >
                    <View
                      style={[
                        styles.flowIconCircle,
                        {
                          backgroundColor: !sub.isActive
                            ? COLORS.neutralSoft
                            : charged
                            ? COLORS.primarySoft
                            : COLORS.amberSoft,
                        },
                      ]}
                    >
                      <Ionicons
                        name={!sub.isActive ? 'pause-outline' : 'repeat-outline'}
                        size={17}
                        color={
                          !sub.isActive
                            ? COLORS.subtext
                            : charged
                            ? COLORS.primary
                            : COLORS.amber
                        }
                      />
                    </View>
                    <View style={styles.flexShrink1}>
                      <Text style={sharedStyles.rowTitle} numberOfLines={1}>
                        {sub.name}
                      </Text>
                      <Text style={sharedStyles.rowSub} numberOfLines={1}>
                        {Math.min(sub.billingDay, metrics.daysInMonth)}. gün ·{' '}
                        <Text
                          style={{
                            color: !sub.isActive
                              ? COLORS.subtext
                              : charged
                              ? COLORS.green
                              : COLORS.amber,
                            fontWeight: '600',
                          }}
                        >
                          {!sub.isActive
                            ? 'Durduruldu'
                            : charged
                            ? 'Çekildi'
                            : 'Bekliyor'}
                        </Text>
                        {durationLabel}
                        {cardText ? ` · ${cardText}` : ''}
                      </Text>
                    </View>
                  </Pressable>

                  <View style={styles.subActions}>
                    <Text style={[styles.rowAmount, { color: COLORS.text }]} numberOfLines={1}>
                      {fmt(sub.amount)}
                    </Text>
                    {onToggleSubscriptionPaused ? (
                      <Pressable
                        onPress={() => onToggleSubscriptionPaused(sub.id)}
                        hitSlop={8}
                        accessibilityRole="button"
                        accessibilityLabel={
                          sub.isActive
                            ? `${sub.name} aboneliğini durdur`
                            : `${sub.name} aboneliğini tekrar aç`
                        }
                      >
                        <Ionicons
                          name={
                            sub.isActive
                              ? 'pause-circle-outline'
                              : 'play-circle-outline'
                          }
                          size={20}
                          color={sub.isActive ? COLORS.subtext : COLORS.green}
                        />
                      </Pressable>
                    ) : null}
                    {sub.isActive ? (
                      <CheckToggle
                        variant="circle"
                        tone="green"
                        value={charged}
                        onValueChange={() => handleToggleChargedWithSmartDefault(sub)}
                        accessibilityLabel={`${sub.name} çekildi durumu`}
                      />
                    ) : null}
                    <Pressable onPress={() => deleteSub(sub)} hitSlop={8}>
                      <Ionicons name="trash-outline" size={16} color={COLORS.subtext} />
                    </Pressable>
                  </View>
                </View>
              );
            })
          )
        ) : sortedIncomes.length === 0 ? (
          <View style={styles.inlineEmptyRow}>
            <Text style={sharedStyles.emptyText}>Henüz gelir yok.</Text>
            <Pressable style={styles.inlineActionChip} onPress={openAddInc}>
              <Text style={styles.inlineActionChipText}>+ Gelir Ekle</Text>
            </Pressable>
          </View>
        ) : (
          sortedIncomes.map((item) => {
            const effectiveDay = Math.min(item.payDay, metrics.daysInMonth);
            const recurring = item.isRecurring !== false;
            const confirmed = item.isConfirmed !== false;
            const cardName = getCardName(item.appliedCardId ?? item.cardId);
            const remMonths = getRemainingDurationMonths(item, month.monthKey);
            const durationLabel =
              typeof remMonths === 'number' ? ` · ${remMonths} ay` : '';

            return (
              <View key={item.id} style={sharedStyles.rowItem}>
                <Pressable
                  style={[styles.flowRowLeft, styles.flexShrink1]}
                  onPress={() => openEditInc(item)}
                >
                  <View
                    style={[
                      styles.flowIconCircle,
                      {
                        backgroundColor: confirmed
                          ? COLORS.greenSoft
                          : COLORS.neutralSoft,
                      },
                    ]}
                  >
                    <Ionicons
                      name="arrow-down-outline"
                      size={17}
                      color={confirmed ? COLORS.green : COLORS.subtext}
                    />
                  </View>
                  <View style={styles.flexShrink1}>
                    <Text style={sharedStyles.rowTitle} numberOfLines={1}>
                      {item.name}
                    </Text>
                    <Text style={sharedStyles.rowSub} numberOfLines={1}>
                      {recurring ? `Her ay ${effectiveDay}. gün` : `${effectiveDay}. gün · Tek`}
                      {' · '}
                      <Text
                        style={{
                          color: confirmed ? COLORS.green : COLORS.amber,
                          fontWeight: '500',
                        }}
                      >
                        {confirmed ? 'Yattı' : 'Bekliyor'}
                      </Text>
                      {durationLabel}
                      {cardName ? ` · ${cardName}` : ''}
                    </Text>
                  </View>
                </Pressable>

                <View style={styles.subActions}>
                  <Text
                    style={[
                      styles.rowAmount,
                      { color: confirmed ? COLORS.green : COLORS.subtext },
                    ]}
                    numberOfLines={1}
                  >
                    +{fmt(item.amount)}
                  </Text>
                  {recurring ? (
                    <CheckToggle
                      variant="circle"
                      tone="green"
                      value={confirmed}
                      onValueChange={() => onToggleIncomeConfirmed(item.id)}
                      accessibilityLabel={`${item.name} yattı durumu`}
                    />
                  ) : null}
                  <Pressable onPress={() => handleDeleteInc(item)} hitSlop={8}>
                    <Ionicons name="trash-outline" size={16} color={COLORS.subtext} />
                  </Pressable>
                </View>
              </View>
            );
          })
        )}

        {recurringTab === 'subs' && pausedSubsCount > 0 ? (
          <Pressable
            style={styles.pausedToggleRow}
            onPress={() => {
              LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
              setShowPausedSubs((v) => !v);
            }}
            accessibilityRole="button"
          >
            <Ionicons name="pause-circle-outline" size={16} color={COLORS.subtext} />
            <Text style={styles.pausedToggleText}>
              Durdurulanlar ({pausedSubsCount})
            </Text>
            <Ionicons
              name={showPausedSubs ? 'chevron-up' : 'chevron-down'}
              size={16}
              color={COLORS.subtext}
            />
          </Pressable>
        ) : null}

        {expiredCount > 0 ? (
          <View style={styles.expiredBox}>
            <Pressable
              style={styles.expiredHeader}
              onPress={() => setShowExpiredItems((v) => !v)}
            >
              <Text style={styles.expiredHeaderText}>
                Süresi Bitenler ({expiredCount})
              </Text>
              <Ionicons
                name={showExpiredItems ? 'chevron-up' : 'chevron-down'}
                size={16}
                color={COLORS.subtext}
              />
            </Pressable>
            {showExpiredItems
              ? (recurringTab === 'subs'
                  ? expiredMonthSubscriptions
                  : expiredMonthIncomes
                ).map((ex) => (
                  <View key={ex.id} style={styles.expiredRow}>
                    <Text style={[styles.expiredName, styles.flexShrink1]} numberOfLines={1}>
                      {ex.name}
                    </Text>
                    <Text style={styles.expiredAmt} numberOfLines={1}>
                      {fmt(ex.amount)}
                    </Text>
                  </View>
                ))
              : null}
          </View>
        ) : null}
      </View>
      </View>

      <AppModal
        visible={balanceListModalVisible}
        onClose={() => setBalanceListModalVisible(false)}
        keyboardAvoid={false}
      >
            <View style={styles.modalHeaderBar}>
              <Text style={sharedStyles.modalTitle}>Kayıtlı Bakiye Günleri</Text>
              <Pressable onPress={() => setBalanceListModalVisible(false)} hitSlop={8}>
                <Ionicons name="close" size={22} color={COLORS.subtext} />
              </Pressable>
            </View>
            <ScrollView style={{ maxHeight: 360 }}>
              {sortedBalanceEntries.length === 0 ? (
                <Text style={sharedStyles.emptyText}>Henüz bakiye kaydı yok.</Text>
              ) : (
                sortedBalanceEntries.map(([dateKey, entry]) => (
                  <Pressable
                    key={dateKey}
                    style={sharedStyles.rowItem}
                    onPress={() => {
                      setBalanceListModalVisible(false);
                      openDayModal(dateKey, 'balance');
                    }}
                  >
                    <View style={[styles.flexShrink1, { paddingRight: 8 }]}>
                      <Text style={sharedStyles.rowTitle} numberOfLines={1}>
                        {formatDateLabel(dateKey)}
                      </Text>
                      <Text style={sharedStyles.rowSub} numberOfLines={1}>
                        Borç {fmt(entry.creditDebt ?? 0)} · Limit{' '}
                        {fmt(entry.remainingCreditLimit ?? 0)}
                        {entry.note ? ` · ${entry.note}` : ''}
                      </Text>
                    </View>
                    <Text style={styles.balanceRecordAmount} numberOfLines={1}>
                      {fmt(entry.amount)}
                    </Text>
                  </Pressable>
                ))
              )}
            </ScrollView>
      </AppModal>

      <AppModal
        visible={selectedDateKey !== null}
        onClose={() => setSelectedDateKey(null)}
      >
            <ScrollView keyboardShouldPersistTaps="handled">
              <View style={styles.modalHeaderBar}>
                <Text style={[sharedStyles.modalTitle, styles.flexShrink1]} numberOfLines={1}>
                  {selectedDateKey ? formatDateLabel(selectedDateKey) : ''}
                </Text>
                <Pressable onPress={() => setSelectedDateKey(null)} hitSlop={8}>
                  <Ionicons name="close" size={22} color={COLORS.subtext} />
                </Pressable>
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
                    numberOfLines={1}
                  >
                    Hareketler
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
                    numberOfLines={1}
                  >
                    Bakiye Kaydı
                  </Text>
                </Pressable>
              </View>

              {dayModalTab === 'expense' ? (
                <>
                  {selectedDayIncomes.length > 0 ||
                  selectedDaySubs.length > 0 ||
                  selectedDayInstallments.length > 0 ? (
                    <View style={styles.detailSectionBox}>
                      <Text style={styles.detailSectionTitle}>Planlı Hareketler</Text>
                      {selectedDayIncomes.map((inc) => (
                        <View key={inc.id} style={styles.detailEntryRow}>
                          <Text
                            style={[styles.detailEntryTitle, styles.flexShrink1]}
                            numberOfLines={1}
                          >
                            {inc.name}
                          </Text>
                          <View style={styles.detailRightActions}>
                            <Text style={[styles.detailEntryAmount, { color: COLORS.green }]}>
                              +{fmt(inc.amount)}
                            </Text>
                            <Pressable
                              onPress={() => handleDeleteInc(inc)}
                              hitSlop={6}
                            >
                              <Ionicons
                                name="trash-outline"
                                size={15}
                                color={COLORS.red}
                              />
                            </Pressable>
                          </View>
                        </View>
                      ))}
                      {selectedDaySubs.map((s) => (
                        <View key={s.id} style={styles.detailEntryRow}>
                          <Text
                            style={[styles.detailEntryTitle, styles.flexShrink1]}
                            numberOfLines={1}
                          >
                            {s.name}
                          </Text>
                          <Text style={[styles.detailEntryAmount, { color: COLORS.red }]}>
                            -{fmt(s.amount)}
                          </Text>
                        </View>
                      ))}
                      {selectedDayInstallments.map((ins) => (
                        <View key={ins.id} style={styles.detailEntryRow}>
                          <Text
                            style={[styles.detailEntryTitle, styles.flexShrink1]}
                            numberOfLines={1}
                          >
                            {ins.title} ({ins.cardName})
                          </Text>
                          <Text style={[styles.detailEntryAmount, { color: COLORS.red }]}>
                            -{fmt(ins.monthlyAmount)}
                          </Text>
                        </View>
                      ))}
                    </View>
                  ) : null}

                  {currentDetailItems.length > 0 ? (
                    <View style={styles.detailSectionBox}>
                      <View style={styles.detailHeaderRow}>
                        <Text style={styles.detailSectionTitle}>
                          Harcamalar ({currentDetailItems.length})
                        </Text>
                        {editingExpenseItemId ? (
                          <Pressable onPress={() => resetExpenseFormForNew()}>
                            <Text style={styles.newEntryLink}>+ Yeni</Text>
                          </Pressable>
                        ) : null}
                      </View>
                      {currentDetailItems.map((det, idx) => {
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
                              style={[styles.flexShrink1, { paddingRight: 8 }]}
                              onPress={() => startEditExpenseDetail(det)}
                            >
                              <Text style={styles.detailEntryTitle} numberOfLines={1}>
                                [{catBadge}] {det.note ? det.note : `#${idx + 1}`}
                              </Text>
                              <Text style={styles.detailEntryMeta} numberOfLines={1}>
                                {cardLabel ? cardLabel : 'Kart bağımsız'}
                              </Text>
                            </Pressable>
                            <View style={styles.detailRightCol}>
                              <Text style={[styles.detailEntryAmount, { color: COLORS.red }]}>
                                -{fmt(det.amount)}
                              </Text>
                              <View style={styles.detailIcons}>
                                <Pressable
                                  onPress={() => startEditExpenseDetail(det)}
                                  hitSlop={6}
                                >
                                  <Ionicons
                                    name="pencil-outline"
                                    size={15}
                                    color={COLORS.subtext}
                                  />
                                </Pressable>
                                {selectedDateKey ? (
                                  <Pressable
                                    onPress={() =>
                                      confirmAction(
                                        'Harcamayı Sil',
                                        `${fmt(det.amount)} silinsin mi?`,
                                        () => {
                                          onDeleteExpenseDetail(selectedDateKey, det.id);
                                          if (currentDetailItems.length <= 1) {
                                            setSelectedDateKey(null);
                                          }
                                        }
                                      )
                                    }
                                    hitSlop={6}
                                  >
                                    <Ionicons
                                      name="trash-outline"
                                      size={15}
                                      color={COLORS.red}
                                    />
                                  </Pressable>
                                ) : null}
                              </View>
                            </View>
                          </View>
                        );
                      })}
                    </View>
                  ) : null}

                  <Text style={sharedStyles.label}>Tutar (₺)</Text>
                  <TextInput
                    style={[sharedStyles.input, styles.bigAmountInput]}
                    placeholder="0"
                    placeholderTextColor={COLORS.subtext}
                    keyboardType="decimal-pad"
                    value={expenseAmount}
                    autoFocus
                    onFocus={() => {
                      if (expenseAmount === '0') setExpenseAmount('');
                    }}
                    onChangeText={(txt) =>
                      setExpenseAmount((prev) => sanitizeNumericTyping(txt, prev))
                    }
                  />

                  <Text style={sharedStyles.label}>Kategori</Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.horizontalChipsRow}
                  >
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
                  </ScrollView>

                  <Text style={sharedStyles.label}>Not (Opsiyonel)</Text>
                  <TextInput
                    style={sharedStyles.input}
                    placeholder="Kısa not"
                    placeholderTextColor={COLORS.subtext}
                    value={expenseNote}
                    onChangeText={setExpenseNote}
                  />

                  <View style={styles.cardSyncBox}>
                    <View style={styles.cardSyncHeader}>
                      <View style={[styles.flexShrink1, { paddingRight: 10 }]}>
                        <Text style={styles.cardSyncTitle}>
                          {expenseSourceType === 'credit'
                            ? 'Kredi limitinden düşsün'
                            : 'Banka kartından düşsün'}
                        </Text>
                        {isOlderThanLatestBalance && latestBalanceDateKey ? (
                          <Text style={styles.pastBadgeText}>
                            Geçmiş kayıt · Bakiyeden düşmez
                          </Text>
                        ) : null}
                      </View>
                      <CheckToggle
                        variant="pill"
                        value={deductFromCard}
                        disabled={!hasAnyChargeSource}
                        accessibilityLabel="Karttan veya limitten düşsün"
                        onValueChange={(val) => {
                          setDeductFromCard(val);
                          if (val && !selectedCardId) {
                            if (expenseSourceType === 'credit' && creditCards[0]) {
                              setSelectedCardId(creditCards[0].id);
                            } else if (bankCards[0]) {
                              setSelectedCardId(bankCards[0].id);
                            } else if (creditCards[0]) {
                              setExpenseSourceType('credit');
                              setSelectedCardId(creditCards[0].id);
                            }
                          }
                        }}
                      />
                    </View>

                    {deductFromCard && hasAnyChargeSource ? (
                      <>
                        <View style={styles.sourceSwitchRow}>
                          <Pressable
                            style={[
                              styles.sourceBtn,
                              expenseSourceType === 'debit' && styles.sourceBtnActive,
                            ]}
                            onPress={() => handleSelectExpenseSourceType('debit')}
                          >
                            <Text
                              style={[
                                styles.sourceBtnText,
                                expenseSourceType === 'debit' &&
                                  styles.sourceBtnTextActive,
                              ]}
                            >
                              Banka Kartı
                            </Text>
                          </Pressable>
                          <Pressable
                            style={[
                              styles.sourceBtn,
                              expenseSourceType === 'credit' && styles.sourceBtnActive,
                            ]}
                            onPress={() => handleSelectExpenseSourceType('credit')}
                          >
                            <Text
                              style={[
                                styles.sourceBtnText,
                                expenseSourceType === 'credit' &&
                                  styles.sourceBtnTextActive,
                              ]}
                            >
                              Kredi Limiti
                            </Text>
                          </Pressable>
                        </View>

                        <View style={styles.cardChipsWrap}>
                          {(expenseSourceType === 'debit' ? bankCards : creditCards).map(
                            (c) => {
                              const active = selectedCardId === c.id;
                              const valLabel =
                                expenseSourceType === 'debit'
                                  ? fmt(c.balance)
                                  : fmt(getCreditAvailableLimit(c));
                              return (
                                <Pressable
                                  key={c.id}
                                  style={[
                                    styles.cardChip,
                                    active && styles.cardChipActive,
                                  ]}
                                  onPress={() => setSelectedCardId(c.id)}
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
                            }
                          )}
                        </View>
                      </>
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
                      <Text style={sharedStyles.btnSecondaryText}>İptal</Text>
                    </Pressable>
                    <Pressable
                      style={sharedStyles.btnPrimary}
                      onPress={handleSaveDailyExpense}
                    >
                      <Text style={sharedStyles.btnPrimaryText}>
                        {editingExpenseItemId ? 'Güncelle' : 'Ekle'}
                      </Text>
                    </Pressable>
                  </View>

                  {currentExistingExpense && currentExistingExpense.amount > 0 ? (
                    <Pressable
                      style={sharedStyles.btnDangerOutline}
                      onPress={handleClearExpenseClick}
                    >
                      <Text style={sharedStyles.btnDangerText}>
                        Günün Harcamalarını Temizle
                      </Text>
                    </Pressable>
                  ) : null}
                </>
              ) : (
                <>
                  <Text style={sharedStyles.label}>Kalan Banka Bakiyesi (₺)</Text>
                  <TextInput
                    style={sharedStyles.input}
                    placeholder="0"
                    placeholderTextColor={COLORS.subtext}
                    keyboardType="decimal-pad"
                    value={balanceAmount}
                    onFocus={() => {
                      if (balanceAmount === '0') setBalanceAmount('');
                    }}
                    onChangeText={(txt) =>
                      setBalanceAmount((prev) => sanitizeNumericTyping(txt, prev))
                    }
                  />

                  <View style={styles.dayAndDurationRow}>
                    <View style={styles.flexShrink1}>
                      <Text style={sharedStyles.label}>Kredi Borcu (₺)</Text>
                      <TextInput
                        style={sharedStyles.input}
                        placeholder="0"
                        placeholderTextColor={COLORS.subtext}
                        keyboardType="decimal-pad"
                        value={creditDebtInput}
                        onFocus={() => {
                          if (creditDebtInput === '0') setCreditDebtInput('');
                        }}
                        onChangeText={(txt) =>
                          setCreditDebtInput((prev) => sanitizeNumericTyping(txt, prev))
                        }
                      />
                    </View>
                    <View style={styles.flexShrink1}>
                      <Text style={sharedStyles.label}>Kalan Limit (₺)</Text>
                      <TextInput
                        style={sharedStyles.input}
                        placeholder="0"
                        placeholderTextColor={COLORS.subtext}
                        keyboardType="decimal-pad"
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
                    </View>
                  </View>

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
                        Güncel kartları doldur ({fmt(totalCardBalance)})
                      </Text>
                    </Pressable>
                  ) : null}

                  <Text style={sharedStyles.label}>Not (Opsiyonel)</Text>
                  <TextInput
                    style={sharedStyles.input}
                    placeholder="Kısa not"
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
                      <Text style={sharedStyles.btnPrimaryText}>Kaydet</Text>
                    </Pressable>
                  </View>

                  {currentExistingBalance ? (
                    <Pressable
                      style={sharedStyles.btnDangerOutline}
                      onPress={handleClearDailyBalance}
                    >
                      <Text style={sharedStyles.btnDangerText}>
                        Bakiye Kaydını Sil
                      </Text>
                    </Pressable>
                  ) : null}
                </>
              )}
            </ScrollView>
      </AppModal>

      <AppModal
        visible={subModalVisible}
        onClose={() => setSubModalVisible(false)}
      >
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={sharedStyles.modalTitle}>
                {editingSubId ? 'Aboneliği Düzenle' : 'Yeni Abonelik'}
              </Text>

              <Text style={sharedStyles.label}>Aylık Tutar (₺)</Text>
              <TextInput
                style={[sharedStyles.input, styles.bigAmountInput]}
                placeholder="0"
                placeholderTextColor={COLORS.subtext}
                keyboardType="decimal-pad"
                value={subAmount}
                autoFocus
                onFocus={() => {
                  if (subAmount === '0') setSubAmount('');
                }}
                onChangeText={(txt) =>
                  setSubAmount((prev) => sanitizeNumericTyping(txt, prev))
                }
              />

              <Text style={sharedStyles.label}>Abonelik Adı</Text>
              <TextInput
                style={sharedStyles.input}
                placeholder="Örn: Spotify, iCloud"
                placeholderTextColor={COLORS.subtext}
                value={subName}
                onChangeText={setSubName}
              />

              <View style={styles.dayAndDurationRow}>
                <View style={styles.flexShrink1}>
                  <Text style={sharedStyles.label}>Gün (1-31)</Text>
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
                </View>

                <View style={styles.flexShrink1}>
                  <Text style={sharedStyles.label}>Mühlet (Ay)</Text>
                  <TextInput
                    style={sharedStyles.input}
                    placeholder="Süresiz"
                    placeholderTextColor={COLORS.subtext}
                    keyboardType="number-pad"
                    value={subDurationMonths}
                    onChangeText={(txt) =>
                      setSubDurationMonths((prev) => sanitizeNumericTyping(txt, prev))
                    }
                  />
                </View>
              </View>

              <View style={styles.cardSyncBox}>
                <View style={styles.cardSyncHeader}>
                  <Text style={styles.cardSyncTitle}>Çekildi / Ödendi mi?</Text>
                  <CheckToggle
                    variant="pill"
                    tone="green"
                    value={subCharged}
                    accessibilityLabel="Çekildi veya ödendi mi"
                    onValueChange={(val) => {
                      setSubCharged(val);
                      if (!val) {
                        setSubDeductFromSource(false);
                      } else if (!isSubOlderThanLatestBalance && subCardId) {
                        setSubDeductFromSource(true);
                      }
                    }}
                  />
                </View>

                {subCharged ? (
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
                ) : null}
              </View>

              <View style={styles.cardSyncBox}>
                <View style={styles.cardSyncHeader}>
                  <View style={[styles.flexShrink1, { paddingRight: 10 }]}>
                    <Text style={styles.cardSyncTitle}>Kart / limitten düşsün</Text>
                    {isSubOlderThanLatestBalance && latestBalanceDateKey ? (
                      <Text style={styles.pastBadgeText}>
                        Geçmiş kayıt · Bakiyeden düşmez
                      </Text>
                    ) : null}
                  </View>
                  <CheckToggle
                    variant="pill"
                    value={subCharged && subDeductFromSource}
                    disabled={!subCharged || cards.length === 0}
                    accessibilityLabel="Kart veya limitten düşsün"
                    onValueChange={(val) => {
                      setSubDeductFromSource(val);
                      if (val && !subCardId) {
                        const picked = getDefaultSourceForSub(subSourceType);
                        setSubSourceType(picked.sourceType);
                        setSubCardId(picked.cardId);
                      }
                    }}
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

                    <View style={styles.cardChipsWrap}>
                      {(subSourceType === 'debit' ? bankCards : creditCards).map((c) => {
                        const active = subCardId === c.id;
                        const valLabel =
                          subSourceType === 'debit'
                            ? fmt(c.balance)
                            : fmt(getCreditAvailableLimit(c));
                        return (
                          <Pressable
                            key={c.id}
                            style={[styles.cardChip, active && styles.cardChipActive]}
                            onPress={() => setSubCardId(c.id)}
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
      </AppModal>

      <AppModal
        visible={incModalVisible}
        onClose={() => setIncModalVisible(false)}
      >
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={sharedStyles.modalTitle}>
                {editingIncId ? 'Geliri Düzenle' : 'Yeni Gelir'}
              </Text>

              <View style={styles.modeSwitchRow}>
                <Pressable
                  style={[styles.modeBtn, incIsRecurring && styles.modeBtnActive]}
                  onPress={() => setIncIsRecurring(true)}
                >
                  <Text
                    style={[
                      styles.modeBtnText,
                      incIsRecurring && styles.modeBtnTextActive,
                    ]}
                  >
                    Düzenli
                  </Text>
                </Pressable>
                <Pressable
                  style={[styles.modeBtn, !incIsRecurring && styles.modeBtnActive]}
                  onPress={() => {
                    setIncIsRecurring(false);
                    setIncIsConfirmed(true);
                  }}
                >
                  <Text
                    style={[
                      styles.modeBtnText,
                      !incIsRecurring && styles.modeBtnTextActive,
                    ]}
                  >
                    Tek Seferlik
                  </Text>
                </Pressable>
              </View>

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
                placeholder="Örn: Harçlık, Burs"
                placeholderTextColor={COLORS.subtext}
                value={incName}
                onChangeText={setIncName}
              />

              <View style={styles.dayAndDurationRow}>
                <View style={styles.flexShrink1}>
                  <Text style={sharedStyles.label}>Gün (1-31)</Text>
                  <TextInput
                    style={sharedStyles.input}
                    placeholder="1"
                    placeholderTextColor={COLORS.subtext}
                    keyboardType="number-pad"
                    value={incPayDay}
                    onFocus={() => {
                      if (incPayDay === '0') setIncPayDay('');
                    }}
                    onChangeText={(txt) =>
                      setIncPayDay((prev) => sanitizeNumericTyping(txt, prev))
                    }
                  />
                </View>

                <View style={styles.flexShrink1}>
                  <Text style={sharedStyles.label}>Mühlet (Ay)</Text>
                  <TextInput
                    style={sharedStyles.input}
                    placeholder="Süresiz"
                    placeholderTextColor={COLORS.subtext}
                    keyboardType="number-pad"
                    value={incDurationMonths}
                    onChangeText={(txt) =>
                      setIncDurationMonths((prev) => sanitizeNumericTyping(txt, prev))
                    }
                  />
                </View>
              </View>

              {incIsRecurring ? (
                <View style={styles.cardSyncBox}>
                  <View style={styles.cardSyncHeader}>
                    <Text style={styles.cardSyncTitle}>Hesaba yattı mı?</Text>
                    <CheckToggle
                      variant="pill"
                      tone="green"
                      value={incIsConfirmed}
                      accessibilityLabel="Hesaba yattı mı"
                      onValueChange={setIncIsConfirmed}
                    />
                  </View>
                </View>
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
                <Pressable style={sharedStyles.btnPrimary} onPress={handleSaveInc}>
                  <Text style={sharedStyles.btnPrimaryText}>Kaydet</Text>
                </Pressable>
              </View>
            </ScrollView>
      </AppModal>
    </ScrollView>
  );
}

const createStyles = (COLORS: ThemeColors) =>
  StyleSheet.create({
  flexShrink1: {
    flexShrink: 1,
    minWidth: 0,
    flex: 1,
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
  heroWrap: {
    backgroundColor: 'transparent',
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 22,
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.heroGlassBorder,
    alignItems: 'center',
    overflow: 'hidden',
  },
  heroInner: {
    width: '100%',
    maxWidth: 644,
    gap: 14,
  },
  calHeroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  calHeroTitle: {
    fontFamily: FONT_FAMILY,
    color: COLORS.heroSubtext,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.9,
    textTransform: 'uppercase',
  },
  calHeroRecordsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.heroGlass,
    borderWidth: 1,
    borderColor: COLORS.heroGlassBorder,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
  },
  calHeroRecordsText: {
    fontFamily: FONT_FAMILY,
    color: COLORS.heroText,
    fontSize: 12,
    fontWeight: '600',
  },
  calHeroStatsRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  calHeroStatCol: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
  },
  calHeroDivider: {
    width: 1,
    height: 28,
    backgroundColor: COLORS.heroDivider,
  },
  calHeroStatLabel: {
    ...fontWeightStyle('700'),
    color: COLORS.heroSubtext,
    fontSize: 10.5,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  calHeroStatVal: {
    ...fontWeightStyle('800'),
    color: COLORS.heroText,
    fontSize: 17.5,
    letterSpacing: -0.5,
    fontVariant: ['tabular-nums'],
    marginTop: 3,
  },
  bigAmountInput: {
    fontSize: 22,
    fontWeight: '800',
    paddingVertical: 12,
  },
  recordsPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.primarySoft,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 9,
    flexShrink: 0,
  },
  recordsPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primary,
  },
  recurringSegmentRow: {
    flexDirection: 'row',
    gap: 4,
    marginBottom: 10,
    backgroundColor: COLORS.neutralSoft,
    padding: 4,
    borderRadius: 999,
  },
  recurringSegmentBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 999,
    alignItems: 'center',
  },
  recurringSegmentBtnActive: {
    backgroundColor: COLORS.ctaBg,
    shadowColor: '#000000',
    shadowOpacity: 0.14,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  flowRowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingRight: 8,
  },
  recurringSegmentText: {
    fontFamily: FONT_FAMILY,
    fontSize: 12.5,
    fontWeight: '600',
    color: COLORS.subtext,
  },
  recurringSegmentTextActive: {
    color: COLORS.ctaText,
    fontWeight: '700',
  },
  pausedToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 14,
    backgroundColor: COLORS.neutralSoft,
  },
  pausedToggleText: {
    flex: 1,
    fontFamily: FONT_FAMILY,
    fontSize: 12.5,
    fontWeight: '600',
    color: COLORS.subtext,
  },
  expiredBox: {
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  expiredHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  expiredHeaderText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.subtext,
  },
  expiredRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 5,
    gap: 8,
  },
  expiredName: {
    fontSize: 12,
    color: COLORS.subtext,
  },
  expiredAmt: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.subtext,
    flexShrink: 0,
  },
  inlineEmptyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingVertical: 4,
  },
  inlineActionChip: {
    backgroundColor: COLORS.primarySoft,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    flexShrink: 0,
  },
  inlineActionChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primary,
  },
  dayAndDurationRow: {
    flexDirection: 'row',
    gap: 8,
  },
  legendRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginBottom: 8,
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
    borderRadius: 14,
    paddingTop: 11,
    paddingBottom: 11,
    paddingHorizontal: 2,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 54,
    position: 'relative',
  },
  dayNumberCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  todayCircle: {
    backgroundColor: COLORS.ctaBg,
  },
  selectedCircle: {
    backgroundColor: COLORS.primary,
  },
  dayNumber: {
    fontFamily: FONT_FAMILY,
    fontSize: 14,
    lineHeight: 18,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    color: COLORS.text,
    textAlign: 'center',
    includeFontPadding: false,
  },
  cellDotsRow: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    height: 5,
  },
  microDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
  previewTopToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  previewChevronCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: COLORS.neutralSoft,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  previewActionsBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 7,
    marginTop: 12,
  },
  mealBadgeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(167, 139, 250, 0.16)',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  mealBadgeText: {
    fontFamily: FONT_FAMILY,
    fontSize: 10.5,
    fontWeight: '600',
    color: '#A78BFA',
  },
  previewTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  previewSummaryLine: {
    fontSize: 12.5,
    fontWeight: '500',
    color: COLORS.subtext,
    marginTop: 3,
  },
  todayChip: {
    backgroundColor: COLORS.primarySoft,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  todayChipText: {
    fontSize: 10.5,
    fontWeight: '600',
    color: COLORS.primary,
  },
  previewActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  previewActionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: COLORS.primarySoft,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 999,
  },
  previewActionText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.primary,
  },
  previewSecondaryPill: {
    backgroundColor: COLORS.neutralSoft,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 999,
  },
  previewSecondaryText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.text,
  },
  previewEmptyText: {
    fontSize: 13,
    color: COLORS.subtext,
    textAlign: 'center',
    paddingVertical: 14,
  },
  previewList: {
    marginTop: 12,
  },
  flowIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
    flexShrink: 0,
  },
  previewAmt: {
    fontFamily: FONT_FAMILY,
    fontSize: 14.5,
    fontWeight: '700',
    letterSpacing: -0.3,
    fontVariant: ['tabular-nums'],
    flexShrink: 0,
  },
  balanceRecordAmount: {
    fontFamily: FONT_FAMILY,
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.3,
    fontVariant: ['tabular-nums'],
    color: COLORS.primary,
    flexShrink: 0,
  },
  subTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  statusPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  statusPillText: {
    fontSize: 10,
    fontWeight: '700',
  },
  rowAmount: {
    fontFamily: FONT_FAMILY,
    fontSize: 14.5,
    fontWeight: '700',
    letterSpacing: -0.3,
    fontVariant: ['tabular-nums'],
  },
  subActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
  modalHeaderBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 6,
  },
  detailSectionBox: {
    backgroundColor: COLORS.neutralSoft,
    borderRadius: 16,
    padding: 12,
    marginBottom: 10,
  },
  detailHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  detailSectionTitle: {
    fontSize: 12.5,
    fontWeight: '600',
    color: COLORS.text,
    marginBottom: 4,
  },
  newEntryLink: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.primary,
  },
  detailEntryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 7,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
    gap: 8,
  },
  detailEntryRowActive: {
    backgroundColor: COLORS.primarySoft,
    borderRadius: 10,
    paddingHorizontal: 8,
  },
  detailEntryTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.text,
  },
  detailEntryMeta: {
    fontSize: 11,
    color: COLORS.subtext,
    marginTop: 1,
  },
  detailRightCol: {
    alignItems: 'flex-end',
    gap: 4,
    flexShrink: 0,
  },
  detailRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
  detailEntryAmount: {
    fontSize: 13.5,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  detailIcons: {
    flexDirection: 'row',
    gap: 10,
  },
  modeSwitchRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 10,
  },
  modeBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: COLORS.neutralSoft,
    alignItems: 'center',
  },
  modeBtnActive: {
    backgroundColor: COLORS.primary,
  },
  modeBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.text,
  },
  modeBtnTextActive: {
    color: '#FFFFFF',
  },
  horizontalChipsRow: {
    gap: 7,
    paddingVertical: 4,
  },
  categoryChip: {
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: COLORS.neutralSoft,
  },
  categoryChipActive: {
    backgroundColor: COLORS.primarySoft,
  },
  categoryChipText: {
    fontSize: 12,
    fontWeight: '500',
    color: COLORS.text,
  },
  categoryChipTextActive: {
    color: COLORS.primary,
    fontWeight: '600',
  },
  cardSyncBox: {
    marginTop: 12,
    padding: 14,
    borderRadius: 16,
    backgroundColor: COLORS.neutralSoft,
  },
  cardSyncHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cardSyncTitle: {
    fontSize: 13.5,
    fontWeight: '500',
    color: COLORS.text,
  },
  pastBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.amber,
    marginTop: 2,
  },
  sourceSwitchRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
  },
  sourceBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 999,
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
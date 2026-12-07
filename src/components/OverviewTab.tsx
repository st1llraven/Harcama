import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { COLORS, sharedStyles } from '../theme/styles';
import {
  ActionHistoryEntry,
  CardItem,
  ExpenseCategoryType,
  IncomeItem,
  MonthData,
} from '../types/budget';
import {
  calculateMonthMetrics,
  confirmAction,
  formatMonthLabel,
  formatTRY,
  getCurrentMonthKey,
  getDaysInMonth,
  getTodayDateKey,
  pad2,
  parseAmount,
  parseDayOfMonth,
} from '../utils/budgetUtils';

const LOW_BUDGET_THRESHOLD = 4000;

export interface IncomeSaveInput {
  id?: string;
  name: string;
  amount: number;
  payDay: number;
  isRecurring: boolean;
  isConfirmed: boolean;
  cardId?: string;
  applyToCard: boolean;
}

interface RecentFeedItem {
  id: string;
  kind: 'income' | 'expense' | 'subscription' | 'installment';
  title: string;
  subtitle: string;
  amount: number;
  isPositive: boolean;
  timestampMs: number;
  orderTieBreaker: number;
}

interface UpcomingPaymentItem {
  id: string;
  title: string;
  kindLabel: string;
  dueDay: number;
  daysLeft: number;
  amount: number;
}

interface Props {
  month: MonthData;
  cards: CardItem[];
  history: ActionHistoryEntry[];
  onUndoLastAction: () => void;
  onSaveIncome: (input: IncomeSaveInput) => void;
  onToggleIncomeConfirmed: (incomeId: string) => void;
  onDeleteIncome: (incomeId: string) => void;
}

function getCardAvailableLimitValue(card: CardItem): number {
  if (card.limitMode === 'manual' && typeof card.availableLimit === 'number') {
    return Math.max(0, Math.round(card.availableLimit * 100) / 100);
  }
  return Math.max(0, Math.round((card.limit - card.balance) * 100) / 100);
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

function parseTs(iso?: string, fallbackDateKey?: string): number {
  if (iso) {
    const parsed = Date.parse(iso);
    if (!Number.isNaN(parsed) && parsed > 0) return parsed;
  }
  if (fallbackDateKey) {
    const d = Date.parse(fallbackDateKey);
    if (!Number.isNaN(d)) return d;
  }
  return 0;
}

function hasAnyMonthData(month: MonthData): boolean {
  const hasIncome = (month.incomes?.length ?? 0) > 0;
  const hasSub = (month.subscriptions?.length ?? 0) > 0;
  const hasExpense = Object.keys(month.dailyExpenses ?? {}).length > 0;
  const hasBalance = Object.keys(month.dailyBalances ?? {}).length > 0;
  const hasSnapshot = Object.keys(month.cardSnapshots ?? {}).length > 0;
  return hasIncome || hasSub || hasExpense || hasBalance || hasSnapshot;
}

export default function OverviewTab({
  month,
  cards,
  history,
  onUndoLastAction,
  onSaveIncome,
  onToggleIncomeConfirmed,
  onDeleteIncome,
}: Props) {
  const metrics = calculateMonthMetrics(month);
  const currentMonthKey = getCurrentMonthKey();
  const isPastMonth = month.monthKey < currentMonthKey;
  const isFutureMonth = month.monthKey > currentMonthKey;
  const monthHasData = hasAnyMonthData(month);

  const bankCards = cards.filter((c) => c.kind !== 'credit');
  const creditCards = cards.filter((c) => c.kind === 'credit');

  const totalCashOnHand =
    Math.round(bankCards.reduce((sum, c) => sum + c.balance, 0) * 100) / 100;
  const totalCreditLimit =
    Math.round(creditCards.reduce((sum, c) => sum + c.limit, 0) * 100) / 100;
  const totalCreditDebt =
    Math.round(creditCards.reduce((sum, c) => sum + c.balance, 0) * 100) / 100;
  const totalRemainingCreditLimit =
    Math.round(
      creditCards.reduce((sum, c) => sum + getCardAvailableLimitValue(c), 0) * 100
    ) / 100;

  // Gelecek aylar için planlanan gelir, bekleyen abonelikler ve o ayki taksitler
  const plannedIncomeSum =
    Math.round(
      month.incomes
        .filter((i) => i.isRecurring !== false)
        .reduce((s, i) => s + i.amount, 0) * 100
    ) / 100;

  const pendingSubscriptionsSum =
    Math.round(
      month.subscriptions
        .filter((s) => s.isActive !== false && s.isCharged === false)
        .reduce((s, x) => s + x.amount, 0) * 100
    ) / 100;

  const activeInstallmentsForMonth = creditCards
    .flatMap((c) => c.installments ?? [])
    .filter(
      (ins) =>
        ins.remainingCount > 0 &&
        (!ins.endMonthKey || ins.endMonthKey >= month.monthKey)
    );

  const plannedInstallmentSum =
    Math.round(
      activeInstallmentsForMonth.reduce((s, ins) => s + ins.monthlyAmount, 0) * 100
    ) / 100;

  const displayedIncome = isFutureMonth ? plannedIncomeSum : metrics.totalIncome;
  const displayedSubscriptions = isFutureMonth
    ? pendingSubscriptionsSum
    : metrics.totalSubscriptions;
  const displayedOutflowWithInstallments =
    Math.round((displayedSubscriptions + plannedInstallmentSum) * 100) / 100;

  const projectedRemainingBudget =
    Math.round(
      (plannedIncomeSum - pendingSubscriptionsSum - plannedInstallmentSum) * 100
    ) / 100;

  const totalSpentThisMonth = isFutureMonth
    ? displayedOutflowWithInstallments
    : Math.round((metrics.totalIncome - totalCashOnHand) * 100) / 100;

  const projectedDailyBudget =
    Math.round(
      (projectedRemainingBudget / Math.max(1, metrics.daysInMonth)) * 100
    ) / 100;

  const todayKey = getTodayDateKey();
  const isCurrentMonth = todayKey.startsWith(month.monthKey);
  const currentDay = new Date().getDate();

  if (isPastMonth && !monthHasData) {
    return (
      <ScrollView contentContainerStyle={sharedStyles.scrollContent}>
        <View style={styles.emptyPastCard}>
          <Ionicons name="folder-open-outline" size={28} color={COLORS.subtext} />
          <Text style={styles.emptyPastTitle}>Veri yok</Text>
          <Text style={styles.emptyPastSub}>
            {formatMonthLabel(month.monthKey)} ayı için girilmiş kayıt bulunmuyor.
          </Text>
        </View>
      </ScrollView>
    );
  }

  const categoryTotals: Partial<Record<ExpenseCategoryType, number>> = {};
  for (const [dateKey, entry] of Object.entries(month.dailyExpenses ?? {})) {
    const list =
      entry.items && entry.items.length > 0
        ? entry.items
        : entry.amount > 0
        ? [{ id: dateKey, amount: entry.amount, category: 'Diğer' as const }]
        : [];
    for (const det of list) {
      const cat = det.category ?? 'Diğer';
      categoryTotals[cat] =
        Math.round(((categoryTotals[cat] ?? 0) + det.amount) * 100) / 100;
    }
  }
  const sortedCategories = Object.entries(categoryTotals).sort(
    ([, a], [, b]) => b - a
  );
  const maxCategoryAmt = sortedCategories.length > 0 ? sortedCategories[0][1] : 1;

  const isBudgetBelowThreshold =
    !isFutureMonth && metrics.remainingBalance < LOW_BUDGET_THRESHOLD;

  const handleExportCsvReport = async () => {
    const lines: string[] = ['Tarih;Tur;Baslik;Tutar'];
    for (const inc of month.incomes) {
      if (inc.isConfirmed !== false) {
        lines.push(
          `${month.monthKey}-${pad2(inc.payDay)};Gelir;${inc.name};${inc.amount}`
        );
      }
    }
    for (const [dateKey, entry] of Object.entries(month.dailyExpenses ?? {})) {
      const items =
        entry.items && entry.items.length > 0
          ? entry.items
          : [
              {
                id: dateKey,
                amount: entry.amount,
                category: 'Diğer',
                note: entry.note,
              },
            ];
      for (const it of items) {
        lines.push(
          `${dateKey};Harcama (${it.category ?? 'Diğer'});${it.note ?? '-'};-${it.amount}`
        );
      }
    }
    for (const sub of month.subscriptions) {
      if (sub.isActive && sub.isCharged !== false) {
        lines.push(
          `${month.monthKey}-${pad2(sub.billingDay)};Abonelik;${sub.name};-${sub.amount}`
        );
      }
    }
    const headerSummary = `${formatMonthLabel(
      month.monthKey
    )} Raporu — Elde Kalan: ${formatTRY(
      totalCashOnHand
    )} | Toplam Harcanan: ${formatTRY(totalSpentThisMonth)}\n\n`;

    try {
      await Share.share({
        message: headerSummary + lines.join('\n'),
        title: `${formatMonthLabel(month.monthKey)} Bütçe Raporu`,
      });
    } catch {
      // Paylaşım iptal edilirse sessiz geç
    }
  };

  const [modalVisible, setModalVisible] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [nameInput, setNameInput] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [payDayInput, setPayDayInput] = useState('1');
  const [isRecurring, setIsRecurring] = useState(true);
  const [isConfirmed, setIsConfirmed] = useState(true);
  const [applyToCard, setApplyToCard] = useState(false);
  const [selectedCardId, setSelectedCardId] = useState<string | undefined>(undefined);
  const [error, setError] = useState('');

  const getDefaultOneTimeDay = () => {
    if (isCurrentMonth) return String(currentDay);
    return '1';
  };

  const openAddModal = () => {
    setEditingId(null);
    setNameInput('');
    setAmountInput('');
    setIsRecurring(true);
    setIsConfirmed(!isFutureMonth);
    setPayDayInput('1');
    const defaultCard = bankCards[0]?.id;
    setSelectedCardId(defaultCard);
    setApplyToCard(!isFutureMonth && Boolean(defaultCard));
    setError('');
    setModalVisible(true);
  };

  const openEditModal = (item: IncomeItem) => {
    setEditingId(item.id);
    setNameInput(item.name);
    setAmountInput(item.amount > 0 ? String(item.amount) : '');
    setIsRecurring(item.isRecurring !== false);
    setIsConfirmed(item.isConfirmed !== false);
    setPayDayInput(String(item.payDay));

    const existingCardValid =
      item.appliedCardId && bankCards.some((c) => c.id === item.appliedCardId)
        ? item.appliedCardId
        : item.cardId && bankCards.some((c) => c.id === item.cardId)
        ? item.cardId
        : bankCards[0]?.id;

    setSelectedCardId(existingCardValid);
    setApplyToCard(Boolean(item.appliedCardId && existingCardValid));
    setError('');
    setModalVisible(true);
  };

  const handleToggleRecurring = (recurring: boolean) => {
    setIsRecurring(recurring);
    if (!editingId) {
      setPayDayInput(recurring ? '1' : getDefaultOneTimeDay());
      if (!recurring) {
        setIsConfirmed(true);
      }
    }
  };

  const handleSave = () => {
    const trimmed = nameInput.trim();
    const amount = parseAmount(amountInput);
    const payDay = parseDayOfMonth(payDayInput);
    const maxDay = getDaysInMonth(month.monthKey);

    if (!trimmed) {
      setError('Lütfen gelir adını yazın (örn. Harçlık, KYK, Ek Gelir).');
      return;
    }
    if (amount === null || amount <= 0) {
      setError('Geçerli ve sıfırdan büyük bir tutar girin.');
      return;
    }
    if (payDay === null || (!isRecurring && payDay > maxDay)) {
      setError(
        isRecurring
          ? 'Yatış günü 1 ile 31 arasında bir tam sayı olmalı.'
          : `Bu ay için 1 ile ${maxDay} arasında bir gün girin.`
      );
      return;
    }
    if (applyToCard && isConfirmed && !selectedCardId) {
      setError('Bakiyesine eklenecek banka kartını seçin.');
      return;
    }

    onSaveIncome({
      id: editingId ?? undefined,
      name: trimmed,
      amount,
      payDay,
      isRecurring,
      isConfirmed: isRecurring ? isConfirmed : true,
      cardId: selectedCardId,
      applyToCard: applyToCard && Boolean(selectedCardId),
    });
    setModalVisible(false);
  };

  const handleDelete = (item: IncomeItem) => {
    const warning = item.appliedCardId
      ? `"${item.name}" geliri silinecek ve banka kartına eklenen ${formatTRY(
          item.appliedAmount || item.amount
        )} tutarı kart bakiyesinden geri düşülecek.`
      : `"${item.name}" kalemini bu aydan silmek istiyor musun?`;

    confirmAction('Geliri Sil', warning, () => onDeleteIncome(item.id));
  };

  const getCardName = (cardId?: string) => {
    if (!cardId) return null;
    return cards.find((c) => c.id === cardId)?.name ?? null;
  };

  const sortedIncomes = [...month.incomes].sort((a, b) => a.payDay - b.payDay);
  const dueIncomes = isCurrentMonth
    ? sortedIncomes.filter(
        (item) =>
          item.isRecurring !== false &&
          item.isConfirmed === false &&
          Math.min(item.payDay, metrics.daysInMonth) <= currentDay
      )
    : [];

  const monthlyIncomeDailyAmount = isFutureMonth
    ? (plannedIncomeSum - pendingSubscriptionsSum - plannedInstallmentSum) /
      metrics.daysInMonth
    : (metrics.totalIncome - metrics.totalSubscriptions) / metrics.daysInMonth;

  const remainingBalanceDailyAmount = isFutureMonth
    ? projectedDailyBudget
    : metrics.monthRelation === 'current'
    ? metrics.remainingBalance / Math.max(1, metrics.remainingDays)
    : metrics.monthRelation === 'future'
    ? metrics.remainingBalance / metrics.daysInMonth
    : metrics.remainingBalance;

  const recentFeed: RecentFeedItem[] = [];
  let seq = 0;

  for (const inc of month.incomes) {
    if (inc.isConfirmed !== false && inc.amount > 0) {
      const dayDate = `${month.monthKey}-${pad2(
        Math.min(inc.payDay, metrics.daysInMonth)
      )}`;
      recentFeed.push({
        id: `inc-${inc.id}`,
        kind: 'income',
        title: inc.name,
        subtitle: `Gelir • Ayın ${Math.min(inc.payDay, metrics.daysInMonth)}. günü`,
        amount: inc.amount,
        isPositive: true,
        timestampMs: parseTs(inc.confirmedAt, `${dayDate}T12:00:00`),
        orderTieBreaker: seq++,
      });
    }
  }

  for (const [dateKey, entry] of Object.entries(month.dailyExpenses ?? {})) {
    const detailList =
      entry.items && entry.items.length > 0
        ? entry.items
        : entry.amount > 0
        ? [
            {
              id: `legacy-${dateKey}`,
              amount: entry.amount,
              category: 'Diğer' as const,
              note: entry.note,
              createdAt: `${dateKey}T12:00:00`,
            },
          ]
        : [];
    for (const det of detailList) {
      if (det.amount <= 0) continue;
      const catLabel = det.category ? `${det.category}` : 'Gider';
      const displayTitle = det.note ? `${catLabel} • ${det.note}` : catLabel;
      recentFeed.push({
        id: `exp-${dateKey}-${det.id}`,
        kind: 'expense',
        title: displayTitle,
        subtitle: `${catLabel} • ${dateKey}`,
        amount: det.amount,
        isPositive: false,
        timestampMs: parseTs(det.createdAt, `${dateKey}T12:00:00`),
        orderTieBreaker: seq++,
      });
    }
  }

  for (const sub of month.subscriptions) {
    if (sub.isActive && sub.isCharged !== false && sub.amount > 0) {
      const dueDate = `${month.monthKey}-${pad2(
        Math.min(sub.billingDay, metrics.daysInMonth)
      )}`;
      const isLatePaid = sub.paymentTiming === 'paid_now';
      recentFeed.push({
        id: `sub-${sub.id}`,
        kind: 'subscription',
        title: sub.name,
        subtitle: isLatePaid
          ? `Abonelik (Yeni Ödendi • Günü: ${sub.billingDay})`
          : `Abonelik • Ayın ${Math.min(sub.billingDay, metrics.daysInMonth)}. günü`,
        amount: sub.amount,
        isPositive: false,
        timestampMs: isLatePaid
          ? Math.max(Date.now(), parseTs(sub.chargedAt, `${dueDate}T12:00:00`))
          : parseTs(sub.chargedAt, `${dueDate}T12:00:00`),
        orderTieBreaker: seq++,
      });
    }
  }

  for (const card of cards) {
    if (card.kind !== 'credit') continue;
    for (const ins of card.installments ?? []) {
      if (ins.isCurrentMonthCharged && ins.monthlyAmount > 0) {
        const dueDate = `${month.monthKey}-${pad2(
          Math.min(ins.billingDay, metrics.daysInMonth)
        )}`;
        recentFeed.push({
          id: `inst-${card.id}-${ins.id}`,
          kind: 'installment',
          title: `${ins.title} (${card.name})`,
          subtitle: `Kredi Kartı Taksiti • Kalan ${ins.remainingCount}/${ins.installmentCount}`,
          amount: ins.monthlyAmount,
          isPositive: false,
          timestampMs: parseTs(ins.chargedAt, `${dueDate}T12:00:00`),
          orderTieBreaker: seq++,
        });
      }
    }
  }

  recentFeed.sort((a, b) => {
    if (b.timestampMs !== a.timestampMs) return b.timestampMs - a.timestampMs;
    return b.orderTieBreaker - a.orderTieBreaker;
  });

  const upcomingPayments: UpcomingPaymentItem[] = [];
  if (isCurrentMonth) {
    for (const sub of month.subscriptions) {
      if (sub.isActive && sub.isCharged === false) {
        const dueDay = Math.min(sub.billingDay, metrics.daysInMonth);
        const diff = dueDay - currentDay;
        if (diff >= 0 && diff <= 7) {
          upcomingPayments.push({
            id: `up-sub-${sub.id}`,
            title: sub.name,
            kindLabel: 'Abonelik',
            dueDay,
            daysLeft: diff,
            amount: sub.amount,
          });
        }
      }
    }

    for (const card of cards) {
      if (card.kind !== 'credit') continue;
      for (const ins of card.installments ?? []) {
        if (ins.remainingCount > 0) {
          const dueDay = Math.min(ins.billingDay, metrics.daysInMonth);
          const diff = dueDay - currentDay;
          if (diff >= 0 && diff <= 7) {
            upcomingPayments.push({
              id: `up-inst-${card.id}-${ins.id}`,
              title: `${ins.title} (${card.name})`,
              kindLabel: 'Taksit',
              dueDay,
              daysLeft: diff,
              amount: ins.monthlyAmount,
            });
          }
        }
      }
    }
  }

  upcomingPayments.sort((a, b) => a.daysLeft - b.daysLeft);

  return (
    <ScrollView contentContainerStyle={sharedStyles.scrollContent}>
      {isFutureMonth ? (
        <View style={styles.futurePlanBanner}>
          <Ionicons name="telescope-outline" size={18} color={COLORS.primary} />
          <View style={{ flex: 1 }}>
            <Text style={styles.futurePlanTitle}>
              Gelecek Ay Planı — {formatMonthLabel(month.monthKey)}
            </Text>
            <Text style={styles.futurePlanSub}>
              Planlanan Gelir: {formatTRY(plannedIncomeSum)} • Çekilecek Abonelik: -
              {formatTRY(pendingSubscriptionsSum)} • Taksit: -
              {formatTRY(plannedInstallmentSum)} → Öngörülen Günlük Pay:{' '}
              {formatTRY(projectedDailyBudget)}
            </Text>
          </View>
        </View>
      ) : null}

      {isBudgetBelowThreshold ? (
        <View style={styles.lowBudgetAlert}>
          <Ionicons name="alert-circle-outline" size={18} color={COLORS.amber} />
          <View style={{ flex: 1 }}>
            <Text style={styles.lowBudgetTitle}>Bütçe Azalma Uyarısı (4.000 ₺ Altı)</Text>
            <Text style={styles.lowBudgetSub}>
              Kalan bütçen {formatTRY(metrics.remainingBalance)} seviyesine indi. Harcamalarını dikkatli planlayabilirsin.
            </Text>
          </View>
        </View>
      ) : null}

      {history.length > 0 ? (
        <View style={styles.undoBar}>
          <View style={{ flex: 1, paddingRight: 8 }}>
            <Text style={styles.undoLabel}>Son İşlem: {history[0].label}</Text>
            <Text style={styles.undoSub}>İstersen bir adım önceki duruma dönebilirsin.</Text>
          </View>
          <Pressable style={styles.undoBtn} onPress={onUndoLastAction}>
            <Ionicons name="arrow-undo" size={14} color="#FFFFFF" />
            <Text style={styles.undoBtnText}>Geri Al</Text>
          </Pressable>
        </View>
      ) : null}

      {dueIncomes.length > 0 ? (
        <View style={styles.dueAlertCard}>
          <View style={styles.dueHeader}>
            <Ionicons name="notifications-outline" size={18} color={COLORS.amber} />
            <Text style={styles.dueTitle}>Yatış Günü Gelen Düzenli Gelirler</Text>
          </View>
          <Text style={styles.dueSub}>
            Günü gelen gelirlerin hesabına yatıp yatmadığını onaylayabilirsin.
          </Text>

          {dueIncomes.map((item) => {
            const dayNum = Math.min(item.payDay, metrics.daysInMonth);
            return (
              <View key={item.id} style={styles.dueRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.dueItemName}>
                    {item.name} ({formatTRY(item.amount)})
                  </Text>
                  <Text style={styles.dueItemDay}>
                    Ayın {dayNum}. günü {dayNum === currentDay ? '(Bugün)' : '(Günü geçti)'}
                  </Text>
                </View>
                <Pressable
                  style={styles.confirmBtn}
                  onPress={() => onToggleIncomeConfirmed(item.id)}
                >
                  <Ionicons name="checkmark" size={14} color="#FFFFFF" />
                  <Text style={styles.confirmBtnText}>Yattı, Onayla</Text>
                </Pressable>
              </View>
            );
          })}
        </View>
      ) : null}

      <View style={styles.heroCard}>
        <View style={styles.topBalanceHeader}>
          <View style={{ flex: 1 }}>
            <Text style={styles.heroLabel}>
              {isFutureMonth
                ? 'Öngörülen Ay Planı Bakiyesi'
                : 'Şu An Elde Kalan Tüm Para'}
            </Text>
            <Text style={styles.heroAmount}>
              {isFutureMonth
                ? formatTRY(projectedRemainingBudget)
                : formatTRY(totalCashOnHand)}
            </Text>
          </View>
          <Pressable style={styles.exportBtn} onPress={handleExportCsvReport}>
            <Ionicons name="share-outline" size={14} color="#FFFFFF" />
            <Text style={styles.exportBtnText}>CSV / Rapor</Text>
          </Pressable>
        </View>

        <View style={styles.creditSummaryBox}>
          <Text style={styles.creditSummaryTitle}>Kredi Kartı Limit & Borç Durumu</Text>
          <View style={styles.creditMiniRow}>
            <View style={styles.creditMiniStat}>
              <Text style={styles.creditMiniLabel}>Toplam Limit</Text>
              <Text style={styles.creditMiniVal}>{formatTRY(totalCreditLimit)}</Text>
            </View>
            <View style={styles.creditMiniStat}>
              <Text style={styles.creditMiniLabel}>Güncel Borç</Text>
              <Text style={[styles.creditMiniVal, { color: '#FCA5A5' }]}>
                {formatTRY(totalCreditDebt)}
              </Text>
            </View>
            <View style={styles.creditMiniStat}>
              <Text style={styles.creditMiniLabel}>Kalan Limit</Text>
              <Text style={[styles.creditMiniVal, { color: '#86EFAC' }]}>
                {formatTRY(totalRemainingCreditLimit)}
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.twoStageBox}>
          <View style={styles.stageRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.stageTitle}>1. Aşama: Aylık Gelire Göre Günlük</Text>
              <Text style={styles.stageSub}>
                {isFutureMonth
                  ? `(Planlanan Gelir - Çekilecek Abonelik - Taksit) ÷ ${metrics.daysInMonth} gün`
                  : `(Onaylı Gelir - Çekilen Abonelik) ÷ ${metrics.daysInMonth} gün`}
              </Text>
            </View>
            <Text style={styles.stageValue}>{formatTRY(monthlyIncomeDailyAmount)}</Text>
          </View>

          <View style={[styles.stageRow, styles.stageDivider]}>
            <View style={{ flex: 1 }}>
              <Text style={styles.stageTitle}>2. Aşama: Kalan Paraya Göre Günlük</Text>
              <Text style={styles.stageSub}>
                Kalan net bakiye ÷ {metrics.remainingDays || metrics.daysInMonth} kalan gün
              </Text>
            </View>
            <Text
              style={[
                styles.stageValue,
                { color: remainingBalanceDailyAmount >= 0 ? '#86EFAC' : '#FCA5A5' },
              ]}
            >
              {formatTRY(remainingBalanceDailyAmount)}
            </Text>
          </View>
        </View>

        <View style={styles.heroGrid}>
          <View style={styles.heroStat}>
            <Text style={styles.heroStatLabel}>
              {isFutureMonth ? 'Planlanan Gelir' : 'Onaylı Gelir'}
            </Text>
            <Text style={styles.heroStatValue}>{formatTRY(displayedIncome)}</Text>
          </View>
          <View style={styles.heroStat}>
            <Text style={styles.heroStatLabel}>
              {isFutureMonth ? 'Çekilecek Abonelik' : 'Çekilen Abonelik'}
            </Text>
            <Text style={styles.heroStatValue}>-{formatTRY(displayedSubscriptions)}</Text>
          </View>
          <View style={styles.heroStat}>
            <Text style={styles.heroStatLabel}>
              {isFutureMonth ? 'Planlanan Çıkış' : 'Toplam Harcanan'}
            </Text>
            <Text style={styles.heroStatValue}>-{formatTRY(totalSpentThisMonth)}</Text>
          </View>
        </View>
      </View>

      <View style={sharedStyles.card}>
        <Text style={[sharedStyles.sectionTitle, { marginBottom: 4 }]}>
          Kategori Bazlı Harcama Analizi
        </Text>
        <Text style={[sharedStyles.rowSub, { marginBottom: 10 }]}>
          Günlük harcamaların türlere göre aylık dağılımı.
        </Text>

        {sortedCategories.length === 0 ? (
          <Text style={sharedStyles.emptyText}>
            Bu ay henüz kategorize edilmiş günlük harcama kaydı bulunmuyor.
          </Text>
        ) : (
          sortedCategories.map(([cat, amt]) => {
            const pct = Math.max(6, Math.round((amt / maxCategoryAmt) * 100));
            return (
              <View key={cat} style={styles.catBarBlock}>
                <View style={styles.catBarTop}>
                  <Text style={styles.catBarName}>{cat}</Text>
                  <Text style={styles.catBarAmount}>{formatTRY(amt)}</Text>
                </View>
                <View style={styles.catBarTrack}>
                  <View style={[styles.catBarFill, { width: `${pct}%` }]} />
                </View>
              </View>
            );
          })
        )}
      </View>

      <View style={sharedStyles.card}>
        <Text style={[sharedStyles.sectionTitle, { marginBottom: 4 }]}>
          Son İşlemler (Gelir / Gider)
        </Text>
        <Text style={[sharedStyles.rowSub, { marginBottom: 8 }]}>
          En son ödenen veya işlenen işlemler en üstte listelenir.
        </Text>

        {recentFeed.length === 0 ? (
          <Text style={sharedStyles.emptyText}>
            Bu ay için henüz işlenmiş gelir veya gider hareketi yok.
          </Text>
        ) : (
          recentFeed.map((act) => (
            <View key={act.id} style={styles.feedRow}>
              <View style={{ flex: 1, paddingRight: 8 }}>
                <Text style={sharedStyles.rowTitle}>{act.title}</Text>
                <Text style={sharedStyles.rowSub}>{act.subtitle}</Text>
              </View>
              <Text
                style={[
                  styles.feedAmount,
                  { color: act.isPositive ? COLORS.green : COLORS.red },
                ]}
              >
                {act.isPositive ? `+${formatTRY(act.amount)}` : `-${formatTRY(act.amount)}`}
              </Text>
            </View>
          ))
        )}

        {upcomingPayments.length > 0 ? (
          <View style={styles.upcomingBlock}>
            <Text style={styles.upcomingHeaderText}>
              1 Hafta İçinde Yaklaşan Ödemeler
            </Text>
            {upcomingPayments.map((up) => (
              <View key={up.id} style={styles.upcomingRow}>
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <View style={styles.titleBadgeRow}>
                    <Text style={sharedStyles.rowTitle}>{up.title}</Text>
                    <View style={styles.approachingBadge}>
                      <Text style={styles.approachingBadgeText}>Yaklaşıyor</Text>
                    </View>
                  </View>
                  <Text style={sharedStyles.rowSub}>
                    {up.kindLabel} • Ayın {up.dueDay}. günü (
                    {up.daysLeft === 0 ? 'Bugün' : `${up.daysLeft} gün kaldı`})
                  </Text>
                </View>
                <Text style={[styles.feedAmount, { color: COLORS.amber }]}>
                  {formatTRY(up.amount)}
                </Text>
              </View>
            ))}
          </View>
        ) : null}
      </View>

      {history.length > 0 ? (
        <View style={sharedStyles.card}>
          <Text style={[sharedStyles.sectionTitle, { marginBottom: 6 }]}>
            Son İşlem Geçmişi ({history.length})
          </Text>
          {history.slice(0, 8).map((h) => (
            <View key={h.id} style={styles.historyRow}>
              <Text style={styles.historyTitle}>{h.label}</Text>
              <Text style={styles.historyMeta}>
                {new Date(h.createdAt).toLocaleTimeString('tr-TR', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </Text>
            </View>
          ))}
        </View>
      ) : null}

      <View style={sharedStyles.card}>
        <View style={sharedStyles.sectionHeader}>
          <View>
            <Text style={sharedStyles.sectionTitle}>Gelir Kalemleri</Text>
            <Text style={sharedStyles.rowSub}>
              Takvimde yatış gününde görünür; onaylandığında bütçe ve karta işlenir.
            </Text>
          </View>
          <Pressable style={sharedStyles.addButton} onPress={openAddModal}>
            <Ionicons name="add" size={16} color={COLORS.primary} />
            <Text style={sharedStyles.addButtonText}>Gelir Ekle</Text>
          </Pressable>
        </View>

        {sortedIncomes.length === 0 ? (
          <Text style={sharedStyles.emptyText}>
            Henüz gelir eklenmedi. Düzenli (harçlık, KYK, burs) veya tek seferlik gelir ekleyebilirsin.
          </Text>
        ) : (
          sortedIncomes.map((item) => {
            const effectiveDay = Math.min(item.payDay, metrics.daysInMonth);
            const recurring = item.isRecurring !== false;
            const confirmed = item.isConfirmed !== false;
            const appliedCardName = getCardName(item.appliedCardId);

            return (
              <View key={item.id} style={sharedStyles.rowItem}>
                <Pressable
                  style={{ flex: 1, paddingRight: 8 }}
                  onPress={() => openEditModal(item)}
                >
                  <View style={styles.titleBadgeRow}>
                    <Text style={sharedStyles.rowTitle}>{item.name}</Text>
                    <View
                      style={[
                        styles.typeBadge,
                        {
                          backgroundColor: recurring
                            ? COLORS.primarySoft
                            : COLORS.amberSoft,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.typeBadgeText,
                          { color: recurring ? COLORS.primary : COLORS.amber },
                        ]}
                      >
                        {recurring ? 'Düzenli' : 'Tek Seferlik'}
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.typeBadge,
                        {
                          backgroundColor: confirmed
                            ? COLORS.greenSoft
                            : COLORS.neutralSoft,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.typeBadgeText,
                          { color: confirmed ? COLORS.green : COLORS.subtext },
                        ]}
                      >
                        {confirmed ? 'Yattı' : 'Bekleniyor'}
                      </Text>
                    </View>
                  </View>

                  <Text style={sharedStyles.rowSub}>
                    {recurring ? `Her ayın ${effectiveDay}. günü` : `Ayın ${effectiveDay}. günü`}
                  </Text>

                  {item.appliedCardId && confirmed ? (
                    <Text style={styles.appliedText}>
                      ✓{' '}
                      {appliedCardName
                        ? `${appliedCardName} bakiyesine eklendi`
                        : 'Banka kartına eklendi'}
                    </Text>
                  ) : null}

                  {recurring ? (
                    <Pressable
                      onPress={() => onToggleIncomeConfirmed(item.id)}
                      style={styles.statusToggleBtn}
                    >
                      <Text style={styles.statusToggleText}>
                        {confirmed ? 'Onayı Kaldır (Beklemeye Al)' : 'Yattı Olarak Onayla'}
                      </Text>
                    </Pressable>
                  ) : null}
                </Pressable>

                <View style={styles.rightActions}>
                  <Text
                    style={[
                      styles.incomeAmount,
                      { color: confirmed ? COLORS.green : COLORS.subtext },
                    ]}
                  >
                    {formatTRY(item.amount)}
                  </Text>
                  <Pressable onPress={() => openEditModal(item)} hitSlop={8}>
                    <Ionicons name="pencil-outline" size={18} color={COLORS.subtext} />
                  </Pressable>
                  <Pressable onPress={() => handleDelete(item)} hitSlop={8}>
                    <Ionicons name="trash-outline" size={18} color={COLORS.red} />
                  </Pressable>
                </View>
              </View>
            );
          })
        )}
      </View>

      <Modal visible={modalVisible} transparent animationType="slide">
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={sharedStyles.modalOverlay}
        >
          <View style={sharedStyles.modalSheet}>
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={sharedStyles.modalTitle}>
                {editingId ? 'Geliri Düzenle' : 'Yeni Gelir Ekle'}
              </Text>

              <View style={styles.segmentRow}>
                <Pressable
                  style={[styles.segmentBtn, isRecurring && styles.segmentBtnActive]}
                  onPress={() => handleToggleRecurring(true)}
                >
                  <Text
                    style={[styles.segmentText, isRecurring && styles.segmentTextActive]}
                  >
                    Aylık Düzenli
                  </Text>
                </Pressable>
                <Pressable
                  style={[styles.segmentBtn, !isRecurring && styles.segmentBtnActive]}
                  onPress={() => handleToggleRecurring(false)}
                >
                  <Text
                    style={[styles.segmentText, !isRecurring && styles.segmentTextActive]}
                  >
                    Tek Seferlik
                  </Text>
                </Pressable>
              </View>

              <Text style={sharedStyles.label}>Gelir Adı</Text>
              <TextInput
                style={sharedStyles.input}
                placeholder={
                  isRecurring
                    ? 'Örn: Harçlık, KYK Kredisi, Burs'
                    : 'Örn: Ek İş, Hediye, Satış Geliri'
                }
                placeholderTextColor={COLORS.subtext}
                value={nameInput}
                onChangeText={setNameInput}
              />

              <Text style={sharedStyles.label}>Tutar (₺)</Text>
              <TextInput
                style={sharedStyles.input}
                placeholder="0"
                placeholderTextColor={COLORS.subtext}
                keyboardType="number-pad"
                value={amountInput}
                onFocus={() => {
                  if (amountInput === '0') setAmountInput('');
                }}
                onChangeText={(txt) =>
                  setAmountInput((prev) => sanitizeNumericTyping(txt, prev))
                }
              />

              <Text style={sharedStyles.label}>
                {isRecurring
                  ? 'Ayın Kaçında Yatıyor? (1 - 31)'
                  : `Giriş Günü (1 - ${metrics.daysInMonth})`}
              </Text>
              <TextInput
                style={sharedStyles.input}
                placeholder="1"
                placeholderTextColor={COLORS.subtext}
                keyboardType="number-pad"
                value={payDayInput}
                onFocus={() => {
                  if (payDayInput === '0') setPayDayInput('');
                }}
                onChangeText={(txt) =>
                  setPayDayInput((prev) => sanitizeNumericTyping(txt, prev))
                }
              />

              {isRecurring ? (
                <View style={styles.cardSyncBox}>
                  <View style={styles.cardSyncHeader}>
                    <View style={{ flex: 1, paddingRight: 10 }}>
                      <Text style={styles.cardSyncTitle}>Bu ay hesaba yattı mı?</Text>
                      <Text style={styles.cardSyncSub}>
                        Kapalıysa takvimde gününde görünür, günü gelince onaylarsın.
                      </Text>
                    </View>
                    <Switch
                      value={isConfirmed}
                      onValueChange={setIsConfirmed}
                      trackColor={{ false: '#D1D5DB', true: '#86EFAC' }}
                      thumbColor={isConfirmed ? COLORS.green : '#F9FAFB'}
                    />
                  </View>
                </View>
              ) : null}

              <View style={styles.cardSyncBox}>
                <View style={styles.cardSyncHeader}>
                  <View style={{ flex: 1, paddingRight: 10 }}>
                    <Text style={styles.cardSyncTitle}>
                      Onaylandığında banka kartına eklensin
                    </Text>
                    <Text style={styles.cardSyncSub}>
                      {bankCards.length === 0
                        ? 'Kartlar sekmesinden banka kartı ekleyebilirsin.'
                        : 'Seçilen banka kartının bakiyesine eklenir.'}
                    </Text>
                  </View>
                  <Switch
                    value={applyToCard}
                    disabled={bankCards.length === 0}
                    onValueChange={(val) => {
                      setApplyToCard(val);
                      if (val && !selectedCardId && bankCards.length > 0) {
                        setSelectedCardId(bankCards[0].id);
                      }
                    }}
                    trackColor={{ false: '#D1D5DB', true: '#93C5FD' }}
                    thumbColor={applyToCard ? COLORS.primary : '#F9FAFB'}
                  />
                </View>

                {applyToCard && bankCards.length > 0 ? (
                  <View style={styles.cardChipsWrap}>
                    {bankCards.map((card) => {
                      const active = selectedCardId === card.id;
                      return (
                        <Pressable
                          key={card.id}
                          style={[styles.cardChip, active && styles.cardChipActive]}
                          onPress={() => setSelectedCardId(card.id)}
                        >
                          <Text
                            style={[
                              styles.cardChipText,
                              active && styles.cardChipTextActive,
                            ]}
                          >
                            {card.name} ({formatTRY(card.balance)})
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                ) : null}
              </View>

              {error ? <Text style={sharedStyles.errorText}>{error}</Text> : null}

              <View style={sharedStyles.modalActions}>
                <Pressable
                  style={sharedStyles.btnSecondary}
                  onPress={() => setModalVisible(false)}
                >
                  <Text style={sharedStyles.btnSecondaryText}>İptal</Text>
                </Pressable>
                <Pressable style={sharedStyles.btnPrimary} onPress={handleSave}>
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
  emptyPastCard: {
    backgroundColor: COLORS.card,
    borderRadius: 16,
    padding: 28,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: COLORS.border,
    marginTop: 12,
    gap: 6,
  },
  emptyPastTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.text,
  },
  emptyPastSub: {
    fontSize: 12.5,
    color: COLORS.subtext,
    textAlign: 'center',
  },
  futurePlanBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.primarySoft,
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#93C5FD',
  },
  futurePlanTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.primary,
  },
  futurePlanSub: {
    fontSize: 11.5,
    color: COLORS.text,
    marginTop: 2,
  },
  lowBudgetAlert: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.amberSoft,
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#FCD34D',
  },
  lowBudgetTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.amber,
  },
  lowBudgetSub: {
    fontSize: 11.5,
    color: COLORS.text,
    marginTop: 2,
  },
  undoBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.primarySoft,
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#93C5FD',
  },
  undoLabel: {
    fontSize: 12.5,
    fontWeight: '800',
    color: COLORS.text,
  },
  undoSub: {
    fontSize: 11,
    color: COLORS.subtext,
    marginTop: 1,
  },
  undoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 9,
  },
  undoBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  dueAlertCard: {
    backgroundColor: COLORS.amberSoft,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#FCD34D',
  },
  dueHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dueTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.text,
  },
  dueSub: {
    fontSize: 12,
    color: COLORS.subtext,
    marginTop: 3,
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
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.green,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 9,
  },
  confirmBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  heroCard: {
    backgroundColor: '#1E293B',
    borderRadius: 18,
    padding: 18,
  },
  topBalanceHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 12,
  },
  heroLabel: {
    color: '#CBD5E1',
    fontSize: 13,
    fontWeight: '500',
  },
  heroAmount: {
    color: '#FFFFFF',
    fontSize: 28,
    fontWeight: '800',
    marginTop: 3,
  },
  exportBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255,255,255,0.14)',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 9,
  },
  exportBtnText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '700',
  },
  creditSummaryBox: {
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: 12,
    padding: 11,
    marginBottom: 10,
  },
  creditSummaryTitle: {
    color: '#E2E8F0',
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 7,
  },
  creditMiniRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  creditMiniStat: {
    flex: 1,
  },
  creditMiniLabel: {
    color: '#94A3B8',
    fontSize: 10,
  },
  creditMiniVal: {
    color: '#F8FAFC',
    fontSize: 12.5,
    fontWeight: '800',
    marginTop: 2,
  },
  twoStageBox: {
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: 12,
    padding: 11,
    marginBottom: 12,
  },
  stageRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  stageDivider: {
    marginTop: 9,
    paddingTop: 9,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.1)',
  },
  stageTitle: {
    color: '#F8FAFC',
    fontSize: 12,
    fontWeight: '700',
  },
  stageSub: {
    color: '#94A3B8',
    fontSize: 10.5,
    marginTop: 1,
  },
  stageValue: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  heroGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.12)',
    paddingTop: 12,
  },
  heroStat: {
    flex: 1,
  },
  heroStatLabel: {
    color: '#94A3B8',
    fontSize: 11,
  },
  heroStatValue: {
    color: '#F8FAFC',
    fontSize: 13,
    fontWeight: '700',
    marginTop: 2,
  },
  catBarBlock: {
    marginBottom: 9,
  },
  catBarTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 3,
  },
  catBarName: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.text,
  },
  catBarAmount: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.red,
  },
  catBarTrack: {
    height: 7,
    borderRadius: 999,
    backgroundColor: COLORS.neutralSoft,
    overflow: 'hidden',
  },
  catBarFill: {
    height: '100%',
    borderRadius: 999,
    backgroundColor: COLORS.primary,
  },
  feedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  feedAmount: {
    fontSize: 14,
    fontWeight: '800',
  },
  upcomingBlock: {
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  upcomingHeaderText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.text,
    marginBottom: 4,
  },
  upcomingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 7,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  approachingBadge: {
    backgroundColor: COLORS.amberSoft,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  approachingBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: COLORS.amber,
  },
  historyRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 6,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  historyTitle: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.text,
  },
  historyMeta: {
    fontSize: 11,
    color: COLORS.subtext,
  },
  titleBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  typeBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  typeBadgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  appliedText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.green,
    marginTop: 3,
  },
  statusToggleBtn: {
    alignSelf: 'flex-start',
    marginTop: 5,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: COLORS.neutralSoft,
  },
  statusToggleText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.text,
  },
  rightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  incomeAmount: {
    fontSize: 14,
    fontWeight: '700',
  },
  segmentRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 4,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: COLORS.neutralSoft,
    alignItems: 'center',
  },
  segmentBtnActive: {
    backgroundColor: COLORS.primary,
  },
  segmentText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.text,
  },
  segmentTextActive: {
    color: '#FFFFFF',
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
});
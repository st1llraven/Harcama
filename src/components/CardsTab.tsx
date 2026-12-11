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
import AppModal from './AppModal';
import LiquidBackdrop from './LiquidBackdrop';
import {
  CardInstallmentItem,
  CardItem,
  CardKind,
  CreditLimitMode,
  DailyCardSnapshot,
  MonthData,
} from '../types/budget';
import {
  buildCalendarCells,
  calculateMonthMetrics,
  confirmAction,
  createId,
  formatDateLabel,
  formatTRY,
  getTodayDateKey,
  parseAmount,
  parseDayOfMonth,
  WEEKDAYS_TR,
} from '../utils/budgetUtils';

const DEFAULT_LOW_BALANCE_ALERT_TRY = 4000;

export function getCreditAvailableLimit(card: CardItem): number {
  if (card.kind !== 'credit') return 0;
  if (card.limitMode === 'manual' && typeof card.availableLimit === 'number') {
    return Math.max(0, Math.round(card.availableLimit * 100) / 100);
  }
  return Math.max(0, Math.round((card.limit - card.balance) * 100) / 100);
}

export interface AddInstallmentInput {
  creditCardId: string;
  title: string;
  totalAmount: number;
  installmentCount: number;
  customMonthlyAmount?: number;
  billingDay: number;
  chargeFirstInstallmentNow: boolean;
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

interface Props {
  month: MonthData;
  cards: CardItem[];
  lowBalanceThreshold?: number;
  privacyMode?: boolean;
  onUpdateCards: (cards: CardItem[], adjustmentNote?: string) => void;
  onPayCreditDebt: (
    creditCardId: string,
    payAmount: number,
    sourceBankCardId?: string
  ) => void;
  onAddInstallment: (input: AddInstallmentInput) => void;
  onUpdateInstallment?: (
    creditCardId: string,
    updated: CardInstallmentItem
  ) => void;
  onDeleteInstallment: (creditCardId: string, installmentId: string) => void;
  onSaveSnapshot: (snapshot: DailyCardSnapshot) => void;
  onResetBaseline: () => void;
  onDeleteSnapshot: (dateKey: string) => void;
  onQuickSyncTodayBalance?: () => void;
}

export default function CardsTab({
  month,
  cards,
  lowBalanceThreshold = DEFAULT_LOW_BALANCE_ALERT_TRY,
  privacyMode = false,
  onUpdateCards,
  onPayCreditDebt,
  onAddInstallment,
  onUpdateInstallment,
  onDeleteInstallment,
  onSaveSnapshot,
  onResetBaseline,
  onDeleteSnapshot,
  onQuickSyncTodayBalance,
}: Props) {
  const { colors: COLORS, sharedStyles, isDark } = useAppTheme();
  const { width: windowWidth } = useWindowDimensions();
  const carouselCardWidth = Math.min(312, Math.max(256, windowWidth - 56));
  const styles = useMemo(() => createStyles(COLORS, isDark), [COLORS, isDark]);
  const fmt = (val: number) => (privacyMode ? '•••• ₺' : formatTRY(val));
  const metrics = calculateMonthMetrics(month);
  const calendarCells = buildCalendarCells(month.monthKey);
  const todayKey = getTodayDateKey();

  const bankCards = cards.filter((c) => c.kind !== 'credit');
  const creditCards = cards.filter((c) => c.kind === 'credit');

  const totalBankBalance = bankCards.reduce((sum, c) => sum + c.balance, 0);
  const totalCreditDebt = creditCards.reduce((sum, c) => sum + c.balance, 0);
  const totalRemainingCreditLimit = creditCards.reduce(
    (sum, c) => sum + getCreditAvailableLimit(c),
    0
  );

  const effectiveThreshold =
    typeof lowBalanceThreshold === 'number' && Number.isFinite(lowBalanceThreshold)
      ? lowBalanceThreshold
      : DEFAULT_LOW_BALANCE_ALERT_TRY;
  const isBelowThreshold = totalBankBalance < effectiveThreshold;

  const anchor = month.baselineAnchor;
  const deviation = anchor
    ? Math.round(
        (totalBankBalance -
          anchor.recordedBalance -
          (metrics.remainingBalance - anchor.theoreticalAtAnchor)) *
          100
      ) / 100
    : 0;

  // Taksit akordeon açık kart ID'leri
  const [expandedInstallmentIds, setExpandedInstallmentIds] = useState<
    Record<string, boolean>
  >({});

  const toggleInstallmentAccordion = (cardId: string) => {
    setExpandedInstallmentIds((prev) => ({ ...prev, [cardId]: !prev[cardId] }));
  };

  // Kart ekle / düzenle modalı
  const [cardModalVisible, setCardModalVisible] = useState(false);
  const [editingCardId, setEditingCardId] = useState<string | null>(null);
  const [cardKind, setCardKind] = useState<CardKind>('debit');
  const [limitMode, setLimitMode] = useState<CreditLimitMode>('auto');
  const [cardName, setCardName] = useState('');
  const [cardBalanceOrDebt, setCardBalanceOrDebt] = useState('');
  const [cardLimit, setCardLimit] = useState('');
  const [cardAvailableLimit, setCardAvailableLimit] = useState('');
  const [cardError, setCardError] = useState('');

  // Taksit ekleme / düzenleme modalı
  const [installmentCard, setInstallmentCard] = useState<CardItem | null>(null);
  const [editingInstallment, setEditingInstallment] =
    useState<CardInstallmentItem | null>(null);
  const [instTitle, setInstTitle] = useState('');
  const [instTotalAmount, setInstTotalAmount] = useState('');
  const [instCount, setInstCount] = useState('3');
  const [instMonthlyOverride, setInstMonthlyOverride] = useState('');
  const [instDay, setInstDay] = useState('1');
  const [instChargeNow, setInstChargeNow] = useState(true);
  const [instError, setInstError] = useState('');

  // Borç ödeme modalı
  const [payingCard, setPayingCard] = useState<CardItem | null>(null);
  const [payAmountInput, setPayAmountInput] = useState('');
  const [paySourceCardId, setPaySourceCardId] = useState<string | undefined>(undefined);
  const [payError, setPayError] = useState('');

  // İlk bakiye / mutabakat modalı
  const [snapModalVisible, setSnapModalVisible] = useState(false);
  const [selectedDateKey, setSelectedDateKey] = useState<string>(
    `${month.monthKey}-01`
  );
  const [snapBalanceInput, setSnapBalanceInput] = useState('');
  const [snapLimitInput, setSnapLimitInput] = useState('');
  const [snapNote, setSnapNote] = useState('');
  const [snapError, setSnapError] = useState('');

  const openAddCard = (kind: CardKind = 'debit') => {
    setEditingCardId(null);
    setCardKind(kind);
    setLimitMode('auto');
    setCardName('');
    setCardBalanceOrDebt('');
    setCardLimit(kind === 'credit' ? '15000' : '');
    setCardAvailableLimit('15000');
    setCardError('');
    setCardModalVisible(true);
  };

  const openEditCard = (card: CardItem) => {
    setEditingCardId(card.id);
    setCardKind(card.kind ?? 'debit');
    const mode: CreditLimitMode = card.limitMode === 'manual' ? 'manual' : 'auto';
    setLimitMode(mode);
    setCardName(card.name);
    setCardBalanceOrDebt(card.balance > 0 ? String(card.balance) : '');
    setCardLimit(card.limit > 0 ? String(card.limit) : '');
    const avail = getCreditAvailableLimit(card);
    setCardAvailableLimit(avail > 0 ? String(avail) : '');
    setCardError('');
    setCardModalVisible(true);
  };

  const handleSaveCard = () => {
    const trimmed = cardName.trim();
    const primaryVal = parseAmount(cardBalanceOrDebt || '0');
    const limitVal = parseAmount(cardLimit || '0');
    const manualAvailVal = parseAmount(cardAvailableLimit || '0');

    if (!trimmed) {
      setCardError(
        cardKind === 'credit' ? 'Kredi kartı adını girin.' : 'Banka/hesap adını girin.'
      );
      return;
    }
    if (primaryVal === null || (cardKind === 'credit' && limitVal === null)) {
      setCardError('Geçerli sayısal değerler girin.');
      return;
    }
    if (cardKind === 'credit' && limitMode === 'manual' && manualAvailVal === null) {
      setCardError('Kalan limit için geçerli bir değer girin.');
      return;
    }

    const existingCard = editingCardId
      ? cards.find((c) => c.id === editingCardId)
      : undefined;

    const finalLimit = cardKind === 'credit' ? limitVal ?? 0 : 0;
    const finalAvailable =
      cardKind === 'credit'
        ? limitMode === 'manual'
          ? manualAvailVal ?? 0
          : Math.max(0, Math.round((finalLimit - primaryVal) * 100) / 100)
        : 0;

    const nextCardObj: CardItem = {
      id: existingCard ? existingCard.id : createId(),
      name: trimmed,
      kind: cardKind,
      balance: primaryVal,
      paidDebtTotal: existingCard?.paidDebtTotal ?? 0,
      limit: finalLimit,
      limitMode,
      availableLimit: finalAvailable,
      installments: existingCard?.installments ?? [],
    };

    const nextCards = editingCardId
      ? cards.map((c) => (c.id === editingCardId ? nextCardObj : c))
      : [...cards, nextCardObj];

    onUpdateCards(
      nextCards,
      editingCardId ? `${trimmed} güncellendi` : `${trimmed} eklendi`
    );
    setCardModalVisible(false);
  };

  const handleDeleteCard = (card: CardItem) => {
    confirmAction('Kartı Sil', `"${card.name}" silinsin mi?`, () =>
      onUpdateCards(cards.filter((c) => c.id !== card.id), `${card.name} silindi`)
    );
  };

  const openInstallmentModal = (card: CardItem) => {
    setInstallmentCard(card);
    setEditingInstallment(null);
    setInstTitle('');
    setInstTotalAmount('');
    setInstCount('3');
    setInstMonthlyOverride('');
    setInstDay('1');
    setInstChargeNow(true);
    setInstError('');
  };

  const openEditInstallmentModal = (card: CardItem, ins: CardInstallmentItem) => {
    setInstallmentCard(card);
    setEditingInstallment(ins);
    setInstTitle(ins.title);
    setInstTotalAmount(String(ins.totalAmount));
    setInstCount(String(ins.installmentCount));
    setInstMonthlyOverride(String(ins.monthlyAmount));
    setInstDay(String(ins.billingDay));
    setInstChargeNow(ins.isCurrentMonthCharged);
    setInstError('');
  };

  const handleConfirmInstallment = () => {
    if (!installmentCard) return;
    const totalAmt = parseAmount(instTotalAmount);
    const countParsed = parseDayOfMonth(instCount);
    const dayParsed = parseDayOfMonth(instDay);
    const overrideMonthly = instMonthlyOverride.trim()
      ? parseAmount(instMonthlyOverride)
      : null;

    if (totalAmt === null || totalAmt <= 0) {
      setInstError('Toplam tutar sıfırdan büyük olmalı.');
      return;
    }
    if (countParsed === null || countParsed < 2) {
      setInstError('Taksit sayısı en az 2 olmalı.');
      return;
    }
    if (dayParsed === null) {
      setInstError('Taksit günü 1-31 arasında olmalı.');
      return;
    }
    if (
      instMonthlyOverride.trim() &&
      (overrideMonthly === null || overrideMonthly <= 0)
    ) {
      setInstError('Geçerli bir aylık taksit tutarı girin.');
      return;
    }

    const monthlyToCheck = overrideMonthlyOrDefault(
      totalAmt,
      countParsed,
      overrideMonthly
    );
    if (editingInstallment && onUpdateInstallment) {
      const nextRemainingCount = Math.min(
        countParsed,
        editingInstallment.remainingCount
      );
      onUpdateInstallment(installmentCard.id, {
        ...editingInstallment,
        title: instTitle.trim() || `${countParsed} Taksit`,
        totalAmount: totalAmt,
        installmentCount: countParsed,
        remainingCount: nextRemainingCount,
        monthlyAmount: monthlyToCheck,
        remainingAmount:
          Math.round(monthlyToCheck * nextRemainingCount * 100) / 100,
        billingDay: dayParsed,
      });
      setExpandedInstallmentIds((prev) => ({ ...prev, [installmentCard.id]: true }));
      setInstallmentCard(null);
      setEditingInstallment(null);
      return;
    }

    if (instChargeNow) {
      const avail = getCreditAvailableLimit(installmentCard);
      if (monthlyToCheck > avail) {
        setInstError(
          `${installmentCard.name} kalan limiti yetersiz (${formatTRY(avail)}).`
        );
        return;
      }
    }

    onAddInstallment({
      creditCardId: installmentCard.id,
      title: instTitle.trim() || `${countParsed} Taksit`,
      totalAmount: totalAmt,
      installmentCount: countParsed,
      customMonthlyAmount: overrideMonthly ?? undefined,
      billingDay: dayParsed,
      chargeFirstInstallmentNow: instChargeNow,
    });
    setExpandedInstallmentIds((prev) => ({ ...prev, [installmentCard.id]: true }));
    setInstallmentCard(null);
  };

  const openPayDebtModal = (card: CardItem) => {
    setPayingCard(card);
    setPayAmountInput('');
    setPaySourceCardId(bankCards[0]?.id);
    setPayError('');
  };

  const handleConfirmDebtPayment = () => {
    if (!payingCard) return;
    const amt =
      payAmountInput.trim() === ''
        ? payingCard.balance
        : parseAmount(payAmountInput);
    if (amt === null || amt <= 0) {
      setPayError('Geçerli bir tutar girin.');
      return;
    }
    if (amt > payingCard.balance) {
      setPayError(`Borçtan (${formatTRY(payingCard.balance)}) fazla girilemez.`);
      return;
    }
    if (paySourceCardId) {
      const srcCard = bankCards.find((c) => c.id === paySourceCardId);
      if (srcCard && amt > srcCard.balance) {
        setPayError(`${srcCard.name} bakiyesi yetersiz (${formatTRY(srcCard.balance)}).`);
        return;
      }
    }

    onPayCreditDebt(payingCard.id, amt, paySourceCardId);
    setPayingCard(null);
  };

  const selectSnapshotDate = (dateKey: string) => {
    setSelectedDateKey(dateKey);
    const existingSnap = month.cardSnapshots[dateKey];
    const existingDailyBal = month.dailyBalances?.[dateKey];

    if (existingSnap) {
      setSnapBalanceInput(String(existingSnap.totalBalance));
      setSnapLimitInput(String(existingSnap.totalLimit));
      setSnapNote(existingSnap.note ?? '');
    } else if (existingDailyBal) {
      setSnapBalanceInput(String(existingDailyBal.amount));
      setSnapLimitInput(String(totalRemainingCreditLimit));
      setSnapNote(existingDailyBal.note ?? '');
    } else {
      setSnapBalanceInput(String(totalBankBalance));
      setSnapLimitInput(String(totalRemainingCreditLimit));
      setSnapNote('');
    }
    setSnapError('');
  };

  const openSnapshotModal = (presetDateKey?: string) => {
    const fallbackKey = todayKey.startsWith(month.monthKey)
      ? todayKey
      : `${month.monthKey}-01`;
    selectSnapshotDate(presetDateKey ?? fallbackKey);
    setSnapModalVisible(true);
  };

  const handleSaveSnapshot = () => {
    const parsedBalance = parseAmount(snapBalanceInput);
    const parsedLimit = parseAmount(snapLimitInput || '0');

    if (parsedBalance === null) {
      setSnapError('Geçerli bir bakiye girin.');
      return;
    }
    if (parsedLimit === null) {
      setSnapError('Geçerli bir limit girin.');
      return;
    }

    const existingSnap = month.cardSnapshots[selectedDateKey];
    const snapshot: DailyCardSnapshot = {
      dateKey: selectedDateKey,
      totalBalance: parsedBalance,
      totalLimit: parsedLimit,
      note: snapNote.trim() || undefined,
      cards:
        cards.length > 0
          ? cards.map((c) => ({
              cardId: c.id,
              name: c.name,
              balance: c.balance,
              limit: c.limit,
            }))
          : existingSnap?.cards ?? [],
    };

    onSaveSnapshot(snapshot);
    setSnapModalVisible(false);
  };

  const handleDeleteCurrentSnapshot = () => {
    confirmAction(
      'Kaydı Sil',
      `${formatDateLabel(selectedDateKey)} kaydı silinsin mi?`,
      () => {
        onDeleteSnapshot(selectedDateKey);
        setSnapModalVisible(false);
      }
    );
  };

  const isPositiveDeviation = deviation >= 0;
  const deviationBg = !anchor
    ? COLORS.neutralSoft
    : isPositiveDeviation
    ? COLORS.greenSoft
    : COLORS.redSoft;
  const deviationColor = !anchor
    ? COLORS.subtext
    : isPositiveDeviation
    ? COLORS.green
    : COLORS.red;

  const hasSelectedExisting = Boolean(
    month.cardSnapshots[selectedDateKey] || month.dailyBalances?.[selectedDateKey]
  );

  const previewTotal = parseAmount(cardLimit || '0') ?? 0;
  const previewDebt = parseAmount(cardBalanceOrDebt || '0') ?? 0;
  const previewAutoAvailable = Math.max(
    0,
    Math.round((previewTotal - previewDebt) * 100) / 100
  );

  const instTotalParsed = parseAmount(instTotalAmount || '0') ?? 0;
  const instCountParsed = Math.max(1, parseDayOfMonth(instCount || '1') ?? 1);
  const instOverrideParsed = instMonthlyOverride.trim()
    ? parseAmount(instMonthlyOverride)
    : null;
  const computedMonthly = overrideMonthlyOrDefault(
    instTotalParsed,
    instCountParsed,
    instOverrideParsed
  );

  return (
    <ScrollView
      style={styles.pageScroll}
      contentContainerStyle={styles.pageContent}
      showsVerticalScrollIndicator={false}
    >
      {/* Seamless Liquid Glass Fade Özet Hero */}
      <View style={styles.heroWrap}>
        <LiquidBackdrop variant="compact" />
        <View style={styles.heroInner}>
          <View style={styles.summaryCol}>
            <Text style={styles.summaryLabel} numberOfLines={1}>
              Banka Toplamı
            </Text>
            <Text
              style={[
                styles.summaryVal,
                isBelowThreshold && { color: COLORS.heroNegative },
              ]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.76}
            >
              {fmt(totalBankBalance)}
            </Text>
          </View>
          <View style={styles.summaryDivider} />
          <View style={styles.summaryCol}>
            <Text style={styles.summaryLabel} numberOfLines={1}>
              Kredi Borcu
            </Text>
            <Text
              style={[styles.summaryVal, { color: COLORS.heroNegative }]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.76}
            >
              {fmt(totalCreditDebt)}
            </Text>
          </View>
          <View style={styles.summaryDivider} />
          <View style={styles.summaryCol}>
            <Text style={styles.summaryLabel} numberOfLines={1}>
              Kalan Limit
            </Text>
            <Text
              style={[styles.summaryVal, { color: COLORS.heroPositive }]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.76}
            >
              {fmt(totalRemainingCreditLimit)}
            </Text>
          </View>
        </View>
      </View>

      <View style={styles.bodyContainer}>
        {/* Yatay Fiziksel Obsidian Cam Kart Destesi */}
        {cards.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.carouselContent}
            decelerationRate="fast"
            snapToInterval={carouselCardWidth + 12}
          >
            {cards.map((card, idx) => {
              const isCredit = card.kind === 'credit';
              const availLimit = isCredit ? getCreditAvailableLimit(card) : 0;
              const accentName = isCredit
                ? 'sapphire'
                : idx % 2 === 0
                ? 'emerald'
                : 'indigo';
              return (
                <Pressable
                  key={card.id}
                  style={({ pressed }) => [
                    styles.physicalCard,
                    { width: carouselCardWidth },
                    pressed && { opacity: 0.92, transform: [{ scale: 0.985 }] },
                  ]}
                  onPress={() => openEditCard(card)}
                  accessibilityRole="button"
                  accessibilityLabel={`${card.name} kartını düzenle`}
                >
                  <LiquidBackdrop variant="card" accent={accentName} />
                  <View style={styles.physicalCardTop}>
                    <View style={styles.physicalChip}>
                      <View style={styles.physicalChipLine} />
                    </View>
                    <View style={styles.physicalCardBadgeRow}>
                      <Ionicons
                        name="wifi-outline"
                        size={15}
                        color={COLORS.heroMuted}
                        style={{ transform: [{ rotate: '90deg' }] }}
                      />
                      <Text style={styles.physicalCardBrand}>
                        {isCredit ? 'KREDİ' : 'BANKA'}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.physicalCardMid}>
                    <Text style={styles.physicalCardLabel}>
                      {isCredit ? 'Kalan Limit' : 'Mevcut Bakiye'}
                    </Text>
                    <Text
                      style={styles.physicalCardAmount}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.76}
                    >
                      {fmt(isCredit ? availLimit : card.balance)}
                    </Text>
                  </View>

                  <View style={styles.physicalCardBottom}>
                    <View style={styles.flexShrink1}>
                      <Text style={styles.physicalCardName} numberOfLines={1}>
                        {card.name}
                      </Text>
                      <Text style={styles.physicalCardMeta} numberOfLines={1}>
                        {isCredit
                          ? `Borç ${fmt(card.balance)} · Limit ${fmt(card.limit)}`
                          : '••••  Vadesiz Hesap'}
                      </Text>
                    </View>
                    <Ionicons
                      name="chevron-forward"
                      size={16}
                      color={COLORS.heroMuted}
                    />
                  </View>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}

        {/* Kompakt Sapma Rozeti + Tek Dokunuş Takvime İşle */}
        <View style={styles.quickActionRow}>
          <Pressable
            style={({ pressed }) => [
              styles.deviationPill,
              { backgroundColor: deviationBg },
              pressed && { opacity: 0.85, transform: [{ scale: 0.98 }] },
            ]}
            onPress={() => (anchor ? onResetBaseline() : openSnapshotModal())}
          >
            <Ionicons
              name={anchor ? 'pulse-outline' : 'flag-outline'}
              size={14}
              color={deviationColor}
            />
            <Text
              style={[styles.deviationPillText, { color: deviationColor }]}
              numberOfLines={1}
            >
              {!anchor
                ? 'Sapma: İlk Bakiyeyi Gir'
                : privacyMode
                ? 'Sapma: •••• ₺ · Sıfırla'
                : `Sapma: ${deviation > 0 ? '+' : ''}${formatTRY(deviation)} · Sıfırla`}
            </Text>
          </Pressable>

          <Pressable
            style={({ pressed }) => [
              styles.syncTodayBtn,
              pressed && { opacity: 0.85, transform: [{ scale: 0.97 }] },
            ]}
            onPress={() =>
              onQuickSyncTodayBalance
                ? onQuickSyncTodayBalance()
                : openSnapshotModal()
            }
          >
            <Ionicons name="calendar-outline" size={14} color={COLORS.primary} />
            <Text style={styles.syncTodayBtnText} numberOfLines={1}>
              Bugünü İşle
            </Text>
          </Pressable>
        </View>

      {/* Banka Hesapları / Kartları */}
      <View style={sharedStyles.card}>
        <View style={sharedStyles.sectionHeader}>
          <Text style={[sharedStyles.sectionTitle, styles.flexShrink1]} numberOfLines={1}>
            Banka Kartları / Hesaplar
          </Text>
          <Pressable style={sharedStyles.addButton} onPress={() => openAddCard('debit')}>
            <Ionicons name="add" size={16} color={COLORS.primary} />
            <Text style={sharedStyles.addButtonText} numberOfLines={1}>
              Ekle
            </Text>
          </Pressable>
        </View>

        {bankCards.length === 0 ? (
          <View style={styles.inlineEmptyRow}>
            <Text style={sharedStyles.emptyText}>Henüz banka hesabı yok.</Text>
            <Pressable
              style={styles.inlineActionChip}
              onPress={() => openAddCard('debit')}
            >
              <Text style={styles.inlineActionChipText}>+ Kart Ekle</Text>
            </Pressable>
          </View>
        ) : (
          bankCards.map((card) => (
            <View key={card.id} style={sharedStyles.rowItem}>
              <Pressable
                style={[styles.cardRowLeft, styles.flexShrink1]}
                onPress={() => openEditCard(card)}
              >
                <View style={styles.cardIconCircle}>
                  <Ionicons name="card-outline" size={18} color={COLORS.primary} />
                </View>
                <View style={styles.flexShrink1}>
                  <Text style={sharedStyles.rowTitle} numberOfLines={1}>
                    {card.name}
                  </Text>
                  <Text style={styles.cardBalanceText} numberOfLines={1}>
                    {fmt(card.balance)}
                  </Text>
                </View>
              </Pressable>
              <View style={styles.iconActions}>
                <Pressable onPress={() => openEditCard(card)} hitSlop={8}>
                  <Ionicons name="pencil-outline" size={17} color={COLORS.subtext} />
                </Pressable>
                <Pressable onPress={() => handleDeleteCard(card)} hitSlop={8}>
                  <Ionicons name="trash-outline" size={17} color={COLORS.subtext} />
                </Pressable>
              </View>
            </View>
          ))
        )}
      </View>

      {/* Kredi Kartları */}
      <View style={sharedStyles.card}>
        <View style={sharedStyles.sectionHeader}>
          <Text style={[sharedStyles.sectionTitle, styles.flexShrink1]} numberOfLines={1}>
            Kredi Kartları
          </Text>
          <Pressable style={sharedStyles.addButton} onPress={() => openAddCard('credit')}>
            <Ionicons name="add" size={16} color={COLORS.primary} />
            <Text style={sharedStyles.addButtonText} numberOfLines={1}>
              Ekle
            </Text>
          </Pressable>
        </View>

        {creditCards.length === 0 ? (
          <View style={styles.inlineEmptyRow}>
            <Text style={sharedStyles.emptyText}>Henüz kredi kartı yok.</Text>
            <Pressable
              style={styles.inlineActionChip}
              onPress={() => openAddCard('credit')}
            >
              <Text style={styles.inlineActionChipText}>+ Kart Ekle</Text>
            </Pressable>
          </View>
        ) : (
          creditCards.map((card) => {
            const availableLimit = getCreditAvailableLimit(card);
            const isManual = card.limitMode === 'manual';
            const cardInstallments = card.installments ?? [];
            const isExpanded = Boolean(expandedInstallmentIds[card.id]);
            const usageRatio =
              card.limit > 0
                ? Math.min(100, Math.max(0, (card.balance / card.limit) * 100))
                : 0;

            return (
              <View key={card.id} style={styles.creditBlock}>
                <View style={styles.creditTopRow}>
                  <Pressable
                    style={[styles.flexShrink1, styles.titleBadgeRow]}
                    onPress={() => openEditCard(card)}
                  >
                    <View style={styles.cardIconCircle}>
                      <Ionicons name="card" size={17} color={COLORS.primary} />
                    </View>
                    <Text style={sharedStyles.rowTitle} numberOfLines={1}>
                      {card.name}
                    </Text>
                    <View style={styles.modeTag}>
                      <Text style={styles.modeTagText} numberOfLines={1}>
                        {isManual ? 'Manuel' : 'Oto'}
                      </Text>
                    </View>
                  </Pressable>
                  <View style={styles.iconActions}>
                    <Pressable onPress={() => openEditCard(card)} hitSlop={8}>
                      <Ionicons name="pencil-outline" size={17} color={COLORS.subtext} />
                    </Pressable>
                    <Pressable onPress={() => handleDeleteCard(card)} hitSlop={8}>
                      <Ionicons name="trash-outline" size={17} color={COLORS.subtext} />
                    </Pressable>
                  </View>
                </View>

                <View style={styles.creditStatsRow}>
                  <View style={styles.creditStatBox}>
                    <Text style={styles.creditStatLabel} numberOfLines={1}>
                      Limit
                    </Text>
                    <Text
                      style={styles.creditStatValue}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.78}
                    >
                      {fmt(card.limit)}
                    </Text>
                  </View>
                  <View style={styles.creditStatBox}>
                    <Text style={styles.creditStatLabel} numberOfLines={1}>
                      Borç
                    </Text>
                    <Text
                      style={[styles.creditStatValue, { color: COLORS.red }]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.78}
                    >
                      {fmt(card.balance)}
                    </Text>
                  </View>
                  <View style={styles.creditStatBox}>
                    <Text style={styles.creditStatLabel} numberOfLines={1}>
                      Kalan
                    </Text>
                    <Text
                      style={[styles.creditStatValue, { color: COLORS.green }]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.78}
                    >
                      {fmt(availableLimit)}
                    </Text>
                  </View>
                </View>

                {/* İnce kullanım oranı barı */}
                <View style={styles.usageTrack}>
                  <View
                    style={[
                      styles.usageFill,
                      {
                        width: `${usageRatio}%`,
                        backgroundColor:
                          usageRatio >= 80
                            ? COLORS.red
                            : usageRatio >= 50
                            ? COLORS.amber
                            : COLORS.primary,
                      },
                    ]}
                  />
                </View>

                <View style={styles.cardBottomActions}>
                  <Pressable
                    style={({ pressed }) => [
                      styles.installmentAccordionBtn,
                      pressed && { opacity: 0.85, transform: [{ scale: 0.97 }] },
                    ]}
                    onPress={() => toggleInstallmentAccordion(card.id)}
                  >
                    <Ionicons
                      name={isExpanded ? 'chevron-up' : 'layers-outline'}
                      size={14}
                      color={COLORS.primary}
                    />
                    <Text style={styles.installmentAccordionText} numberOfLines={1}>
                      Taksitler ({cardInstallments.length})
                    </Text>
                  </Pressable>

                  <Pressable
                    style={({ pressed }) => [
                      styles.payDebtBtn,
                      card.balance <= 0 && { opacity: 0.45 },
                      pressed && card.balance > 0 && { opacity: 0.88, transform: [{ scale: 0.97 }] },
                    ]}
                    disabled={card.balance <= 0}
                    onPress={() => openPayDebtModal(card)}
                  >
                    <Ionicons name="wallet-outline" size={14} color={COLORS.ctaText} />
                    <Text style={styles.payDebtBtnText} numberOfLines={1}>
                      Borç Öde
                    </Text>
                  </Pressable>
                </View>

                {/* Akordeon Taksit Listesi */}
                {isExpanded ? (
                  <View style={styles.installmentListBox}>
                    <View style={styles.installmentListHeader}>
                      <Text style={styles.installmentListTitle}>
                        Aktif Taksitler ({cardInstallments.length})
                      </Text>
                      <Pressable
                        style={styles.inlineAddInstBtn}
                        onPress={() => openInstallmentModal(card)}
                      >
                        <Ionicons name="add" size={14} color={COLORS.primary} />
                        <Text style={styles.inlineAddInstText}>Taksit Ekle</Text>
                      </Pressable>
                    </View>

                    {cardInstallments.length === 0 ? (
                      <Text style={styles.emptyInstText}>Bu kartta taksit yok.</Text>
                    ) : (
                      cardInstallments.map((ins: CardInstallmentItem) => (
                        <View key={ins.id} style={styles.installmentRow}>
                          <Pressable
                            style={[styles.flexShrink1, { paddingRight: 6 }]}
                            onPress={() => openEditInstallmentModal(card, ins)}
                          >
                            <Text style={styles.installmentRowTitle} numberOfLines={1}>
                              {ins.title}
                            </Text>
                            <Text style={styles.installmentRowSub} numberOfLines={1}>
                              {fmt(ins.monthlyAmount)}/ay · Kalan {ins.remainingCount}/
                              {ins.installmentCount} · {ins.billingDay}. gün
                            </Text>
                          </Pressable>
                          <View style={styles.iconActions}>
                            <Pressable
                              onPress={() => openEditInstallmentModal(card, ins)}
                              hitSlop={6}
                              accessibilityRole="button"
                              accessibilityLabel={`${ins.title} taksitini düzenle`}
                            >
                              <Ionicons name="pencil-outline" size={16} color={COLORS.subtext} />
                            </Pressable>
                            <Pressable
                              onPress={() =>
                                confirmAction(
                                  'Taksiti Sil',
                                  `"${ins.title}" silinsin mi?`,
                                  () => onDeleteInstallment(card.id, ins.id)
                                )
                              }
                              hitSlop={6}
                              accessibilityRole="button"
                              accessibilityLabel={`${ins.title} taksitini sil`}
                            >
                              <Ionicons name="trash-outline" size={16} color={COLORS.subtext} />
                            </Pressable>
                          </View>
                        </View>
                      ))
                    )}
                  </View>
                ) : null}
              </View>
            );
          })
        )}
      </View>
      </View>

      {/* Kart Ekle / Düzenle Modalı */}
      <AppModal
        visible={cardModalVisible}
        onClose={() => setCardModalVisible(false)}
      >
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={sharedStyles.modalTitle}>
                {editingCardId ? 'Kartı Güncelle' : 'Yeni Kart'}
              </Text>

              <View style={[styles.kindSwitchRow, editingCardId ? { opacity: 0.65 } : null]}>
                <Pressable
                  style={[styles.kindBtn, cardKind === 'debit' && styles.kindBtnActive]}
                  disabled={Boolean(editingCardId)}
                  onPress={() => setCardKind('debit')}
                >
                  <Text
                    style={[
                      styles.kindBtnText,
                      cardKind === 'debit' && styles.kindBtnTextActive,
                    ]}
                  >
                    Banka Kartı
                  </Text>
                </Pressable>
                <Pressable
                  style={[styles.kindBtn, cardKind === 'credit' && styles.kindBtnActive]}
                  disabled={Boolean(editingCardId)}
                  onPress={() => setCardKind('credit')}
                >
                  <Text
                    style={[
                      styles.kindBtnText,
                      cardKind === 'credit' && styles.kindBtnTextActive,
                    ]}
                  >
                    Kredi Kartı
                  </Text>
                </Pressable>
              </View>

              <Text style={sharedStyles.label}>Kart Adı</Text>
              <TextInput
                style={sharedStyles.input}
                placeholder={cardKind === 'credit' ? 'Örn: Bonus' : 'Örn: Ziraat'}
                placeholderTextColor={COLORS.subtext}
                value={cardName}
                onChangeText={setCardName}
                autoFocus={!editingCardId}
              />

              {cardKind === 'credit' ? (
                <>
                  <Text style={sharedStyles.label}>Toplam Limit (₺)</Text>
                  <TextInput
                    style={sharedStyles.input}
                    placeholder="0"
                    placeholderTextColor={COLORS.subtext}
                    keyboardType="decimal-pad"
                    value={cardLimit}
                    onFocus={() => {
                      if (cardLimit === '0') setCardLimit('');
                    }}
                    onChangeText={(txt) =>
                      setCardLimit((prev) => sanitizeNumericTyping(txt, prev))
                    }
                  />

                  <Text style={sharedStyles.label}>Güncel Borç (₺)</Text>
                  <TextInput
                    style={sharedStyles.input}
                    placeholder="0"
                    placeholderTextColor={COLORS.subtext}
                    keyboardType="decimal-pad"
                    value={cardBalanceOrDebt}
                    onFocus={() => {
                      if (cardBalanceOrDebt === '0') setCardBalanceOrDebt('');
                    }}
                    onChangeText={(txt) =>
                      setCardBalanceOrDebt((prev) => sanitizeNumericTyping(txt, prev))
                    }
                  />

                  <Text style={sharedStyles.label}>Limit Hesaplama</Text>
                  <View style={styles.kindSwitchRow}>
                    <Pressable
                      style={[
                        styles.modeSelectBtn,
                        limitMode === 'auto' && styles.modeSelectBtnActive,
                      ]}
                      onPress={() => setLimitMode('auto')}
                    >
                      <Text
                        style={[
                          styles.modeSelectText,
                          limitMode === 'auto' && styles.modeSelectTextActive,
                        ]}
                      >
                        Otomatik
                      </Text>
                    </Pressable>
                    <Pressable
                      style={[
                        styles.modeSelectBtn,
                        limitMode === 'manual' && styles.modeSelectBtnActive,
                      ]}
                      onPress={() => {
                        setLimitMode('manual');
                        if (!cardAvailableLimit.trim()) {
                          setCardAvailableLimit(String(previewAutoAvailable));
                        }
                      }}
                    >
                      <Text
                        style={[
                          styles.modeSelectText,
                          limitMode === 'manual' && styles.modeSelectTextActive,
                        ]}
                      >
                        Manuel
                      </Text>
                    </Pressable>
                  </View>

                  {limitMode === 'manual' ? (
                    <>
                      <Text style={sharedStyles.label}>Kalan Limit (₺)</Text>
                      <TextInput
                        style={sharedStyles.input}
                        placeholder="0"
                        placeholderTextColor={COLORS.subtext}
                        keyboardType="decimal-pad"
                        value={cardAvailableLimit}
                        onFocus={() => {
                          if (cardAvailableLimit === '0') setCardAvailableLimit('');
                        }}
                        onChangeText={(txt) =>
                          setCardAvailableLimit((prev) => sanitizeNumericTyping(txt, prev))
                        }
                      />
                    </>
                  ) : (
                    <View style={styles.autoPreviewBox}>
                      <Text style={styles.autoPreviewLabel}>Kalan Limit:</Text>
                      <Text style={styles.autoPreviewValue}>
                        {formatTRY(previewAutoAvailable)}
                      </Text>
                    </View>
                  )}
                </>
              ) : (
                <>
                  <Text style={sharedStyles.label}>Güncel Bakiye (₺)</Text>
                  <TextInput
                    style={sharedStyles.input}
                    placeholder="0"
                    placeholderTextColor={COLORS.subtext}
                    keyboardType="decimal-pad"
                    value={cardBalanceOrDebt}
                    autoFocus={Boolean(editingCardId)}
                    onFocus={() => {
                      if (cardBalanceOrDebt === '0') setCardBalanceOrDebt('');
                    }}
                    onChangeText={(txt) =>
                      setCardBalanceOrDebt((prev) => sanitizeNumericTyping(txt, prev))
                    }
                  />
                </>
              )}

              {cardError ? <Text style={sharedStyles.errorText}>{cardError}</Text> : null}

              <View style={sharedStyles.modalActions}>
                <Pressable
                  style={sharedStyles.btnSecondary}
                  onPress={() => setCardModalVisible(false)}
                >
                  <Text style={sharedStyles.btnSecondaryText}>İptal</Text>
                </Pressable>
                <Pressable style={sharedStyles.btnPrimary} onPress={handleSaveCard}>
                  <Text style={sharedStyles.btnPrimaryText}>Kaydet</Text>
                </Pressable>
              </View>
            </ScrollView>
      </AppModal>

      {/* Taksit Ekleme Modalı */}
      <AppModal
        visible={installmentCard !== null}
        onClose={() => setInstallmentCard(null)}
      >
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={sharedStyles.modalTitle} numberOfLines={1}>
                {installmentCard?.name} ·{' '}
                {editingInstallment ? 'Taksiti Düzenle' : 'Taksit Ekle'}
              </Text>

              <Text style={sharedStyles.label}>Toplam Tutar (₺)</Text>
              <TextInput
                style={sharedStyles.input}
                placeholder="0"
                placeholderTextColor={COLORS.subtext}
                keyboardType="decimal-pad"
                value={instTotalAmount}
                autoFocus
                onFocus={() => {
                  if (instTotalAmount === '0') setInstTotalAmount('');
                }}
                onChangeText={(txt) =>
                  setInstTotalAmount((prev) => sanitizeNumericTyping(txt, prev))
                }
              />

              <Text style={sharedStyles.label}>Başlık</Text>
              <TextInput
                style={sharedStyles.input}
                placeholder="Örn: Kulaklık"
                placeholderTextColor={COLORS.subtext}
                value={instTitle}
                onChangeText={setInstTitle}
              />

              <View style={styles.twoColRow}>
                <View style={styles.flexShrink1}>
                  <Text style={sharedStyles.label}>Taksit (Ay)</Text>
                  <TextInput
                    style={sharedStyles.input}
                    placeholder="3"
                    placeholderTextColor={COLORS.subtext}
                    keyboardType="number-pad"
                    value={instCount}
                    onFocus={() => {
                      if (instCount === '0') setInstCount('');
                    }}
                    onChangeText={(txt) =>
                      setInstCount((prev) => sanitizeNumericTyping(txt, prev))
                    }
                  />
                </View>

                <View style={styles.flexShrink1}>
                  <Text style={sharedStyles.label}>Gün (1-31)</Text>
                  <TextInput
                    style={sharedStyles.input}
                    placeholder="1"
                    placeholderTextColor={COLORS.subtext}
                    keyboardType="number-pad"
                    value={instDay}
                    onFocus={() => {
                      if (instDay === '0') setInstDay('');
                    }}
                    onChangeText={(txt) =>
                      setInstDay((prev) => sanitizeNumericTyping(txt, prev))
                    }
                  />
                </View>
              </View>

              <Text style={sharedStyles.label}>Aylık Tutar (Opsiyonel)</Text>
              <TextInput
                style={sharedStyles.input}
                placeholder={String(computedMonthly)}
                placeholderTextColor={COLORS.subtext}
                keyboardType="decimal-pad"
                value={instMonthlyOverride}
                onFocus={() => {
                  if (instMonthlyOverride === '0') setInstMonthlyOverride('');
                }}
                onChangeText={(txt) =>
                  setInstMonthlyOverride((prev) => sanitizeNumericTyping(txt, prev))
                }
              />

              <View style={styles.autoPreviewBox}>
                <Text style={styles.autoPreviewLabel}>Aylık Taksit:</Text>
                <Text style={styles.autoPreviewValue}>{formatTRY(computedMonthly)}</Text>
              </View>

              {!editingInstallment ? (
                <View style={styles.instChargeSwitchRow}>
                  <Text style={[styles.debtPayHint, styles.flexShrink1]} numberOfLines={1}>
                    Limite anlık işlensin mi?
                  </Text>
                  <Pressable
                    style={[
                      styles.miniToggleBtn,
                      instChargeNow && styles.miniToggleBtnActive,
                    ]}
                    onPress={() => setInstChargeNow((v) => !v)}
                  >
                    <Text
                      style={[
                        styles.miniToggleText,
                        instChargeNow && { color: '#FFFFFF' },
                      ]}
                    >
                      {instChargeNow ? 'Açık' : 'Kapalı'}
                    </Text>
                  </Pressable>
                </View>
              ) : null}

              {instError ? <Text style={sharedStyles.errorText}>{instError}</Text> : null}

              <View style={sharedStyles.modalActions}>
                <Pressable
                  style={sharedStyles.btnSecondary}
                  onPress={() => setInstallmentCard(null)}
                >
                  <Text style={sharedStyles.btnSecondaryText}>İptal</Text>
                </Pressable>
                <Pressable
                  style={sharedStyles.btnPrimary}
                  onPress={handleConfirmInstallment}
                >
                  <Text style={sharedStyles.btnPrimaryText}>Kaydet</Text>
                </Pressable>
              </View>
            </ScrollView>
      </AppModal>

      {/* Borç Öde Modalı */}
      <AppModal
        visible={payingCard !== null}
        onClose={() => setPayingCard(null)}
      >
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={sharedStyles.modalTitle} numberOfLines={1}>
                {payingCard?.name} · Borç Öde
              </Text>
              {payingCard ? (
                <Text style={sharedStyles.rowSub} numberOfLines={1}>
                  Borç {fmt(payingCard.balance)} · Limit{' '}
                  {fmt(getCreditAvailableLimit(payingCard))}
                </Text>
              ) : null}

              <Text style={sharedStyles.label}>
                Ödeme Tutarı (₺) · Boş bırakılırsa tüm borç ödenir
              </Text>
              <TextInput
                style={sharedStyles.input}
                placeholder={payingCard ? fmt(payingCard.balance) : '0'}
                placeholderTextColor={COLORS.subtext}
                keyboardType="decimal-pad"
                value={payAmountInput}
                onChangeText={(txt) =>
                  setPayAmountInput((prev) => sanitizeNumericTyping(txt, prev))
                }
                autoFocus
              />

              {bankCards.length > 0 ? (
                <>
                  <Text style={sharedStyles.label}>Banka Kartı (Opsiyonel)</Text>
                  <View style={styles.cardChipsWrap}>
                    <Pressable
                      style={[
                        styles.cardChip,
                        !paySourceCardId && styles.cardChipActive,
                      ]}
                      onPress={() => setPaySourceCardId(undefined)}
                    >
                      <Text
                        style={[
                          styles.cardChipText,
                          !paySourceCardId && styles.cardChipTextActive,
                        ]}
                      >
                        Karttan Düşme
                      </Text>
                    </Pressable>
                    {bankCards.map((bc) => {
                      const active = paySourceCardId === bc.id;
                      return (
                        <Pressable
                          key={bc.id}
                          style={[styles.cardChip, active && styles.cardChipActive]}
                          onPress={() => setPaySourceCardId(bc.id)}
                        >
                          <Text
                            style={[
                              styles.cardChipText,
                              active && styles.cardChipTextActive,
                            ]}
                          >
                            {bc.name} ({fmt(bc.balance)})
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </>
              ) : null}

              {payError ? <Text style={sharedStyles.errorText}>{payError}</Text> : null}

              <View style={sharedStyles.modalActions}>
                <Pressable
                  style={sharedStyles.btnSecondary}
                  onPress={() => setPayingCard(null)}
                >
                  <Text style={sharedStyles.btnSecondaryText}>İptal</Text>
                </Pressable>
                <Pressable
                  style={sharedStyles.btnPrimary}
                  onPress={handleConfirmDebtPayment}
                >
                  <Text style={sharedStyles.btnPrimaryText}>Onayla</Text>
                </Pressable>
              </View>
            </ScrollView>
      </AppModal>

      {/* İlk Bakiye / Takvime Kayıt Modalı */}
      <AppModal
        visible={snapModalVisible}
        onClose={() => setSnapModalVisible(false)}
      >
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={sharedStyles.modalTitle}>Referans Bakiye Kaydı</Text>
              <Text style={sharedStyles.rowSub}>{formatDateLabel(selectedDateKey)}</Text>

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
                    const isSelected = cell.dateKey === selectedDateKey;
                    const hasRecord = Boolean(
                      month.cardSnapshots[cell.dateKey] ||
                        month.dailyBalances?.[cell.dateKey]
                    );
                    return (
                      <View key={cell.key} style={styles.dayCellWrapper}>
                        <Pressable
                          onPress={() => selectSnapshotDate(cell.dateKey!)}
                          style={[
                            styles.miniDayBtn,
                            hasRecord && styles.miniDayRecorded,
                            isSelected && styles.miniDaySelected,
                          ]}
                        >
                          <Text
                            style={[
                              styles.miniDayText,
                              hasRecord && { color: COLORS.primary, fontWeight: '800' },
                              isSelected && { color: '#FFFFFF' },
                            ]}
                          >
                            {cell.day}
                          </Text>
                          {hasRecord ? (
                            <View
                              style={[
                                styles.miniDot,
                                {
                                  backgroundColor: isSelected
                                    ? '#FFFFFF'
                                    : COLORS.primary,
                                },
                              ]}
                            />
                          ) : null}
                        </Pressable>
                      </View>
                    );
                  })}
                </View>
              </View>

              <Text style={sharedStyles.label}>Banka Bakiyesi (₺)</Text>
              <TextInput
                style={sharedStyles.input}
                placeholder="0"
                placeholderTextColor={COLORS.subtext}
                keyboardType="decimal-pad"
                value={snapBalanceInput}
                onFocus={() => {
                  if (snapBalanceInput === '0') setSnapBalanceInput('');
                }}
                onChangeText={(txt) =>
                  setSnapBalanceInput((prev) => sanitizeNumericTyping(txt, prev))
                }
              />

              <Text style={sharedStyles.label}>Kalan Kredi Limiti (₺)</Text>
              <TextInput
                style={sharedStyles.input}
                placeholder="0"
                placeholderTextColor={COLORS.subtext}
                keyboardType="decimal-pad"
                value={snapLimitInput}
                onFocus={() => {
                  if (snapLimitInput === '0') setSnapLimitInput('');
                }}
                onChangeText={(txt) =>
                  setSnapLimitInput((prev) => sanitizeNumericTyping(txt, prev))
                }
              />

              <Text style={sharedStyles.label}>Not (Opsiyonel)</Text>
              <TextInput
                style={sharedStyles.input}
                placeholder="Kısa not"
                placeholderTextColor={COLORS.subtext}
                value={snapNote}
                onChangeText={setSnapNote}
              />

              {snapError ? <Text style={sharedStyles.errorText}>{snapError}</Text> : null}

              <View style={sharedStyles.modalActions}>
                <Pressable
                  style={sharedStyles.btnSecondary}
                  onPress={() => setSnapModalVisible(false)}
                >
                  <Text style={sharedStyles.btnSecondaryText}>İptal</Text>
                </Pressable>
                <Pressable style={sharedStyles.btnPrimary} onPress={handleSaveSnapshot}>
                  <Text style={sharedStyles.btnPrimaryText}>Kaydet</Text>
                </Pressable>
              </View>

              {hasSelectedExisting ? (
                <Pressable
                  style={sharedStyles.btnDangerOutline}
                  onPress={handleDeleteCurrentSnapshot}
                >
                  <Text style={sharedStyles.btnDangerText}>Kaydı Sil</Text>
                </Pressable>
              ) : null}
            </ScrollView>
      </AppModal>
    </ScrollView>
  );
}

function overrideMonthlyOrDefault(
  totalAmount: number,
  installmentCount: number,
  customMonthly: number | null
): number {
  if (customMonthly && customMonthly > 0) {
    return Math.round(customMonthly * 100) / 100;
  }
  if (totalAmount <= 0 || installmentCount <= 0) return 0;
  return Math.round((totalAmount / installmentCount) * 100) / 100;
}

const createStyles = (COLORS: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
  flexShrink1: {
    flexShrink: 1,
    minWidth: 0,
    flex: 1,
  },
  twoColRow: {
    flexDirection: 'row',
    gap: 8,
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
    flexDirection: 'row',
    alignItems: 'center',
  },
  summaryCol: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
  },
  summaryDivider: {
    width: 1,
    height: 30,
    backgroundColor: COLORS.heroDivider,
  },
  summaryLabel: {
    ...fontWeightStyle('700'),
    color: COLORS.heroSubtext,
    fontSize: 10.5,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  summaryVal: {
    ...fontWeightStyle('800'),
    color: COLORS.heroText,
    fontSize: 19,
    letterSpacing: -0.55,
    fontVariant: ['tabular-nums'],
    marginTop: 4,
  },
  quickActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  deviationPill: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 999,
  },
  deviationPillText: {
    fontSize: 12.5,
    fontWeight: '600',
    flexShrink: 1,
  },
  syncTodayBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: COLORS.primarySoft,
    flexShrink: 0,
  },
  syncTodayBtnText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: COLORS.primary,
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
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    flexShrink: 0,
  },
  inlineActionChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.primary,
  },
  cardRowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingRight: 8,
  },
  cardIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: COLORS.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
    flexShrink: 0,
  },
  titleBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  cardBalanceText: {
    fontSize: 14.5,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    color: COLORS.primary,
    marginTop: 2,
  },
  iconActions: {
    flexDirection: 'row',
    gap: 14,
    alignItems: 'center',
    flexShrink: 0,
  },
  creditBlock: {
    paddingTop: 14,
    marginTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
  },
  creditTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  modeTag: {
    backgroundColor: COLORS.primarySoft,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  modeTagText: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.primary,
  },
  creditStatsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
  },
  creditStatBox: {
    flex: 1,
    minWidth: 0,
    backgroundColor: COLORS.neutralSoft,
    borderRadius: 14,
    padding: 11,
  },
  creditStatLabel: {
    fontSize: 11,
    color: COLORS.subtext,
    fontWeight: '500',
  },
  creditStatValue: {
    fontFamily: FONT_FAMILY,
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.3,
    fontVariant: ['tabular-nums'],
    color: COLORS.text,
    marginTop: 3,
  },
  usageTrack: {
    height: 5,
    borderRadius: 999,
    backgroundColor: COLORS.neutralSoft,
    overflow: 'hidden',
    marginTop: 10,
  },
  usageFill: {
    height: '100%',
    borderRadius: 999,
  },
  cardBottomActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginTop: 12,
  },
  installmentAccordionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: COLORS.neutralSoft,
    paddingVertical: 10,
    borderRadius: 999,
  },
  installmentAccordionText: {
    fontFamily: FONT_FAMILY,
    color: COLORS.text,
    fontSize: 12.5,
    fontWeight: '600',
  },
  payDebtBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: COLORS.ctaBg,
    paddingVertical: 10,
    borderRadius: 999,
  },
  payDebtBtnText: {
    color: COLORS.ctaText,
    fontSize: 12.5,
    fontWeight: '700',
  },
  carouselContent: {
    gap: 12,
    paddingVertical: 2,
  },
  physicalCard: {
    width: 286,
    height: 174,
    borderRadius: 24,
    backgroundColor: isDark
      ? 'rgba(18, 28, 54, 0.44)'
      : 'rgba(255, 255, 255, 0.62)',
    borderWidth: 1,
    borderColor: COLORS.heroGlassBorder,
    borderTopColor: isDark
      ? 'rgba(255, 255, 255, 0.34)'
      : 'rgba(255, 255, 255, 1)',
    padding: 18,
    justifyContent: 'space-between',
    overflow: 'hidden',
    shadowColor: isDark ? '#000000' : '#0F172A',
    shadowOpacity: isDark ? 0.42 : 0.08,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 10 },
    elevation: isDark ? 6 : 3,
    ...LIQUID_GLASS_WEB,
  },
  physicalCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  physicalChip: {
    width: 34,
    height: 24,
    borderRadius: 6,
    backgroundColor: isDark
      ? 'rgba(255, 255, 255, 0.18)'
      : 'rgba(15, 23, 42, 0.08)',
    borderWidth: 1,
    borderColor: isDark
      ? 'rgba(255, 255, 255, 0.28)'
      : 'rgba(15, 23, 42, 0.14)',
    justifyContent: 'center',
    paddingHorizontal: 5,
  },
  physicalChipLine: {
    height: 1,
    backgroundColor: isDark
      ? 'rgba(255, 255, 255, 0.35)'
      : 'rgba(15, 23, 42, 0.18)',
  },
  physicalCardBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  physicalCardBrand: {
    fontFamily: FONT_FAMILY,
    color: COLORS.heroSubtext,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1.2,
  },
  physicalCardMid: {
    marginTop: 4,
  },
  physicalCardLabel: {
    fontFamily: FONT_FAMILY,
    color: COLORS.heroMuted,
    fontSize: 11,
    fontWeight: '500',
  },
  physicalCardAmount: {
    ...fontWeightStyle('800'),
    color: COLORS.heroText,
    fontSize: 30,
    letterSpacing: -1.0,
    fontVariant: ['tabular-nums'],
    marginTop: 2,
  },
  physicalCardBottom: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 8,
  },
  physicalCardName: {
    fontFamily: FONT_FAMILY,
    color: COLORS.heroText,
    fontSize: 14,
    fontWeight: '600',
  },
  physicalCardMeta: {
    fontFamily: FONT_FAMILY,
    color: COLORS.heroMuted,
    fontSize: 11,
    marginTop: 2,
  },
  installmentListBox: {
    marginTop: 12,
    backgroundColor: COLORS.neutralSoft,
    borderRadius: 16,
    padding: 12,
  },
  installmentListHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  installmentListTitle: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.text,
  },
  inlineAddInstBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: COLORS.primarySoft,
  },
  inlineAddInstText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: COLORS.primary,
  },
  emptyInstText: {
    fontSize: 12,
    color: COLORS.subtext,
    paddingVertical: 4,
  },
  installmentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
    gap: 8,
  },
  installmentRowTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.text,
  },
  installmentRowSub: {
    fontSize: 11,
    color: COLORS.subtext,
  },
  debtPayHint: {
    fontSize: 12,
    color: COLORS.subtext,
  },
  instChargeSwitchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10,
    gap: 8,
  },
  miniToggleBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: COLORS.neutralSoft,
    borderWidth: 1,
    borderColor: COLORS.border,
    flexShrink: 0,
  },
  miniToggleBtnActive: {
    backgroundColor: COLORS.green,
    borderColor: COLORS.green,
  },
  miniToggleText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.text,
  },
  kindSwitchRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 6,
  },
  kindBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: COLORS.neutralSoft,
    alignItems: 'center',
  },
  kindBtnActive: {
    backgroundColor: COLORS.primary,
  },
  kindBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.text,
  },
  kindBtnTextActive: {
    color: '#FFFFFF',
  },
  modeSelectBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.neutralSoft,
    alignItems: 'center',
  },
  modeSelectBtnActive: {
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primarySoft,
  },
  modeSelectText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.subtext,
  },
  modeSelectTextActive: {
    color: COLORS.primary,
  },
  autoPreviewBox: {
    marginTop: 10,
    padding: 10,
    borderRadius: 10,
    backgroundColor: COLORS.greenSoft,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  autoPreviewLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.text,
  },
  autoPreviewValue: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.green,
  },
  cardChipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 6,
  },
  cardChip: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: COLORS.neutralSoft,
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
  miniCalBox: {
    marginTop: 12,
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
    height: 36,
    borderRadius: 8,
    backgroundColor: COLORS.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniDayRecorded: {
    backgroundColor: COLORS.primarySoft,
  },
  miniDaySelected: {
    backgroundColor: COLORS.primary,
  },
  miniDayText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.text,
  },
  miniDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    marginTop: 1,
  },
});
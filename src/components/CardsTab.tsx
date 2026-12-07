import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { COLORS, sharedStyles } from '../theme/styles';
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
  onUpdateCards: (cards: CardItem[], adjustmentNote?: string) => void;
  onPayCreditDebt: (
    creditCardId: string,
    payAmount: number,
    sourceBankCardId?: string
  ) => void;
  onAddInstallment: (input: AddInstallmentInput) => void;
  onDeleteInstallment: (creditCardId: string, installmentId: string) => void;
  onSaveSnapshot: (snapshot: DailyCardSnapshot) => void;
  onResetBaseline: () => void;
  onDeleteSnapshot: (dateKey: string) => void;
}

export default function CardsTab({
  month,
  cards,
  onUpdateCards,
  onPayCreditDebt,
  onAddInstallment,
  onDeleteInstallment,
  onSaveSnapshot,
  onResetBaseline,
  onDeleteSnapshot,
}: Props) {
  const metrics = calculateMonthMetrics(month);
  const calendarCells = buildCalendarCells(month.monthKey);
  const todayKey = getTodayDateKey();

  const bankCards = cards.filter((c) => c.kind !== 'credit');
  const creditCards = cards.filter((c) => c.kind === 'credit');

  const totalBankBalance = bankCards.reduce((sum, c) => sum + c.balance, 0);
  const totalCreditLimit = creditCards.reduce((sum, c) => sum + c.limit, 0);
  const totalCreditDebt = creditCards.reduce((sum, c) => sum + c.balance, 0);
  const totalRemainingCreditLimit = creditCards.reduce(
    (sum, c) => sum + getCreditAvailableLimit(c),
    0
  );

  const anchor = month.baselineAnchor;
  const deviation = anchor
    ? Math.round(
        (totalBankBalance -
          anchor.recordedBalance -
          (metrics.remainingBalance - anchor.theoreticalAtAnchor)) *
          100
      ) / 100
    : 0;

  // Kart ekle/düzenle modalı
  const [cardModalVisible, setCardModalVisible] = useState(false);
  const [editingCardId, setEditingCardId] = useState<string | null>(null);
  const [cardKind, setCardKind] = useState<CardKind>('debit');
  const [limitMode, setLimitMode] = useState<CreditLimitMode>('auto');
  const [cardName, setCardName] = useState('');
  const [cardBalanceOrDebt, setCardBalanceOrDebt] = useState('');
  const [cardLimit, setCardLimit] = useState('');
  const [cardAvailableLimit, setCardAvailableLimit] = useState('');
  const [cardError, setCardError] = useState('');

  // Kredi kartı taksit ekleme modalı
  const [installmentCard, setInstallmentCard] = useState<CardItem | null>(null);
  const [instTitle, setInstTitle] = useState('');
  const [instTotalAmount, setInstTotalAmount] = useState('');
  const [instCount, setInstCount] = useState('3');
  const [instMonthlyOverride, setInstMonthlyOverride] = useState('');
  const [instDay, setInstDay] = useState('1');
  const [instChargeNow, setInstChargeNow] = useState(true);
  const [instError, setInstError] = useState('');

  // Kredi kartı borç ödeme modalı
  const [payingCard, setPayingCard] = useState<CardItem | null>(null);
  const [payAmountInput, setPayAmountInput] = useState('');
  const [paySourceCardId, setPaySourceCardId] = useState<string | undefined>(undefined);
  const [payError, setPayError] = useState('');

  // Takvim eşlenik günlük mutabakat modalı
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
        cardKind === 'credit'
          ? 'Kredi kartı adını girin (örn. Bonus, Maximum).'
          : 'Banka kartı veya hesap adını girin (örn. Ziraat).'
      );
      return;
    }
    if (primaryVal === null || (cardKind === 'credit' && limitVal === null)) {
      setCardError('Geçerli sayısal değerler girin.');
      return;
    }
    if (cardKind === 'credit' && limitMode === 'manual' && manualAvailVal === null) {
      setCardError('Kalan limit için geçerli bir sayısal değer girin.');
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
      editingCardId ? `${trimmed} kart ayarı güncellendi` : `${trimmed} kartı eklendi`
    );
    setCardModalVisible(false);
  };

  const handleDeleteCard = (card: CardItem) => {
    confirmAction(
      'Kartı Sil',
      `"${card.name}" kartını listeden çıkarmak istiyor musun?`,
      () => onUpdateCards(cards.filter((c) => c.id !== card.id), `${card.name} silindi`)
    );
  };

  const openInstallmentModal = (card: CardItem) => {
    setInstallmentCard(card);
    setInstTitle('');
    setInstTotalAmount('');
    setInstCount('3');
    setInstMonthlyOverride('');
    setInstDay('1');
    setInstChargeNow(true);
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
      setInstError('Toplam taksit tutarı sıfırdan büyük olmalı.');
      return;
    }
    if (countParsed === null || countParsed < 2) {
      setInstError('Taksit sayısı en az 2 olmalı.');
      return;
    }
    if (dayParsed === null) {
      setInstError('Taksit günü 1 ile 31 arasında olmalı.');
      return;
    }
    if (
      instMonthlyOverride.trim() &&
      (overrideMonthly === null || overrideMonthly <= 0)
    ) {
      setInstError('Aylık taksit tutarı geçerli bir sayı olmalı.');
      return;
    }

    onAddInstallment({
      creditCardId: installmentCard.id,
      title: instTitle.trim() || `${countParsed} Taksitli Harcama`,
      totalAmount: totalAmt,
      installmentCount: countParsed,
      customMonthlyAmount: overrideMonthly ?? undefined,
      billingDay: dayParsed,
      chargeFirstInstallmentNow: instChargeNow,
    });
    setInstallmentCard(null);
  };

  const openPayDebtModal = (card: CardItem) => {
    setPayingCard(card);
    setPayAmountInput(card.balance > 0 ? String(card.balance) : '');
    setPaySourceCardId(bankCards[0]?.id);
    setPayError('');
  };

  const handleConfirmDebtPayment = () => {
    if (!payingCard) return;
    const amt = parseAmount(payAmountInput);
    if (amt === null || amt <= 0) {
      setPayError('Sıfırdan büyük geçerli bir ödeme tutarı girin.');
      return;
    }
    if (amt > payingCard.balance) {
      setPayError(
        `Mevcut borçtan (${formatTRY(payingCard.balance)}) fazla ödeme giremezsin.`
      );
      return;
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
      setSnapError('Lütfen geçerli bir bakiye tutarı girin.');
      return;
    }
    if (parsedLimit === null) {
      setSnapError('Lütfen geçerli bir limit tutarı girin.');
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
      'Mutabakat Kaydını Sil',
      `${formatDateLabel(selectedDateKey)} tarihli kaydı silmek istiyor musun?`,
      () => {
        onDeleteSnapshot(selectedDateKey);
        setSnapModalVisible(false);
      }
    );
  };

  const sortedSnapshots = Object.values(month.cardSnapshots).sort((a, b) =>
    b.dateKey.localeCompare(a.dateKey)
  );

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

  // Taksit modalı önizleme
  const instTotalParsed = parseAmount(instTotalAmount || '0') ?? 0;
  const instCountParsed = Math.max(1, parseDayOfMonth(instCount || '1') ?? 1);
  const instOverrideParsed = instMonthlyOverride.trim()
    ? parseAmount(instMonthlyOverride)
    : null;
  const computedMonthly =
    overrideMonthlyOrDefault(instTotalParsed, instCountParsed, instOverrideParsed);

  return (
    <ScrollView contentContainerStyle={sharedStyles.scrollContent}>
      <View
        style={[
          sharedStyles.card,
          {
            backgroundColor: deviationBg,
            borderColor: anchor ? 'transparent' : COLORS.border,
          },
        ]}
      >
        <View style={styles.sapmaHeader}>
          <Text style={sharedStyles.sectionTitle}>Bakiye Sapma Kontrolü</Text>
          <Text style={[styles.sapmaBadge, { color: deviationColor }]}>
            {!anchor
              ? 'Başlangıç Bekleniyor'
              : deviation > 0
              ? `+${formatTRY(deviation)}`
              : formatTRY(deviation)}
          </Text>
        </View>

        <Text style={styles.sapmaDesc}>
          {!anchor
            ? 'Ay ortasında başladığında ilk mevcut bakiye/kalan para kaydını gir; uygulama bunu başlangıç noktası kabul eder ve yapay sapma uyarısı vermez.'
            : deviation > 0
            ? 'Başlangıç noktasından bu yana kart bakiyen beklenenden fazla (+).'
            : deviation < 0
            ? 'Başlangıç noktasından bu yana kart bakiyen beklenenden düşük (-).'
            : 'Başlangıç noktasından bu yana bakiyen ve kayıtlı hareketlerin uyumlu.'}
        </Text>

        <View style={styles.sapmaCompareRow}>
          <Text style={styles.sapmaCompareText}>
            Banka Bakiyesi: {formatTRY(totalBankBalance)}
          </Text>
          {anchor ? (
            <Pressable onPress={onResetBaseline}>
              <Text style={styles.reanchorText}>Referansı Bugüne Sıfırla</Text>
            </Pressable>
          ) : (
            <Pressable onPress={() => openSnapshotModal()}>
              <Text style={styles.reanchorText}>İlk Bakiyeyi Gir</Text>
            </Pressable>
          )}
        </View>
      </View>

      <View style={sharedStyles.card}>
        <View style={sharedStyles.sectionHeader}>
          <View>
            <Text style={sharedStyles.sectionTitle}>Banka Kartları / Hesaplar</Text>
            <Text style={sharedStyles.rowSub}>
              Toplam Bakiye: {formatTRY(totalBankBalance)}
            </Text>
          </View>
          <Pressable style={sharedStyles.addButton} onPress={() => openAddCard('debit')}>
            <Ionicons name="add" size={16} color={COLORS.primary} />
            <Text style={sharedStyles.addButtonText}>Banka Kartı</Text>
          </Pressable>
        </View>

        {bankCards.length === 0 ? (
          <Text style={sharedStyles.emptyText}>
            Henüz banka kartı eklenmedi. Gelir ve giderlerin eşleşeceği kartı ekleyebilirsin.
          </Text>
        ) : (
          bankCards.map((card) => (
            <View key={card.id} style={sharedStyles.rowItem}>
              <Pressable style={{ flex: 1 }} onPress={() => openEditCard(card)}>
                <Text style={sharedStyles.rowTitle}>{card.name}</Text>
                <Text style={styles.cardBalanceText}>
                  Bakiye: {formatTRY(card.balance)}
                </Text>
              </Pressable>
              <View style={styles.iconActions}>
                <Pressable onPress={() => openEditCard(card)} hitSlop={8}>
                  <Ionicons name="pencil-outline" size={18} color={COLORS.subtext} />
                </Pressable>
                <Pressable onPress={() => handleDeleteCard(card)} hitSlop={8}>
                  <Ionicons name="trash-outline" size={18} color={COLORS.red} />
                </Pressable>
              </View>
            </View>
          ))
        )}
      </View>

      {/* Kredi Kartları + Taksit Yönetimi */}
      <View style={sharedStyles.card}>
        <View style={sharedStyles.sectionHeader}>
          <View>
            <Text style={sharedStyles.sectionTitle}>Kredi Kartları</Text>
            <Text style={sharedStyles.rowSub}>
              Toplam Limit: {formatTRY(totalCreditLimit)} • Borç:{' '}
              {formatTRY(totalCreditDebt)} • Kalan Limit:{' '}
              {formatTRY(totalRemainingCreditLimit)}
            </Text>
          </View>
          <Pressable style={sharedStyles.addButton} onPress={() => openAddCard('credit')}>
            <Ionicons name="add" size={16} color={COLORS.primary} />
            <Text style={sharedStyles.addButtonText}>Kredi Kartı</Text>
          </Pressable>
        </View>

        {creditCards.length === 0 ? (
          <Text style={sharedStyles.emptyText}>
            Henüz kredi kartı eklenmedi. Limit, borç ve taksitleri buradan takip edebilirsin.
          </Text>
        ) : (
          creditCards.map((card) => {
            const availableLimit = getCreditAvailableLimit(card);
            const isManual = card.limitMode === 'manual';
            const cardInstallments = card.installments ?? [];
            const monthlyInstallmentSum = cardInstallments.reduce(
              (sum, ins) => sum + ins.monthlyAmount,
              0
            );

            return (
              <View key={card.id} style={styles.creditBlock}>
                <View style={styles.creditTopRow}>
                  <Pressable
                    style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 }}
                    onPress={() => openEditCard(card)}
                  >
                    <Text style={sharedStyles.rowTitle}>{card.name}</Text>
                    <View style={styles.modeTag}>
                      <Text style={styles.modeTagText}>
                        {isManual ? 'Manuel Limit' : 'Otomatik Limit'}
                      </Text>
                    </View>
                  </Pressable>
                  <View style={styles.iconActions}>
                    <Pressable onPress={() => openEditCard(card)} hitSlop={8}>
                      <Ionicons name="pencil-outline" size={18} color={COLORS.subtext} />
                    </Pressable>
                    <Pressable onPress={() => handleDeleteCard(card)} hitSlop={8}>
                      <Ionicons name="trash-outline" size={18} color={COLORS.red} />
                    </Pressable>
                  </View>
                </View>

                <View style={styles.creditStatsRow}>
                  <View style={styles.creditStatBox}>
                    <Text style={styles.creditStatLabel}>Toplam Limit</Text>
                    <Text style={styles.creditStatValue}>{formatTRY(card.limit)}</Text>
                  </View>
                  <View style={styles.creditStatBox}>
                    <Text style={styles.creditStatLabel}>Kart Borcu</Text>
                    <Text style={[styles.creditStatValue, { color: COLORS.red }]}>
                      {formatTRY(card.balance)}
                    </Text>
                  </View>
                  <View style={styles.creditStatBox}>
                    <Text style={styles.creditStatLabel}>Kalan Limit</Text>
                    <Text style={[styles.creditStatValue, { color: COLORS.green }]}>
                      {formatTRY(availableLimit)}
                    </Text>
                  </View>
                </View>

                <View style={styles.debtPayBar}>
                  <Text style={styles.debtPayHint}>
                    Aylık taksit yükü: {formatTRY(monthlyInstallmentSum)}
                  </Text>
                  <View style={styles.actionRowGroup}>
                    <Pressable
                      style={styles.installmentAddBtn}
                      onPress={() => openInstallmentModal(card)}
                    >
                      <Ionicons name="layers-outline" size={13} color={COLORS.primary} />
                      <Text style={styles.installmentAddBtnText}>Taksit Ekle</Text>
                    </Pressable>
                    <Pressable
                      style={[
                        styles.payDebtBtn,
                        card.balance <= 0 && { opacity: 0.45 },
                      ]}
                      disabled={card.balance <= 0}
                      onPress={() => openPayDebtModal(card)}
                    >
                      <Ionicons name="wallet-outline" size={13} color="#FFFFFF" />
                      <Text style={styles.payDebtBtnText}>Borç Öde</Text>
                    </Pressable>
                  </View>
                </View>

                {/* Bu Karttaki Taksit Listesi */}
                {cardInstallments.length > 0 ? (
                  <View style={styles.installmentListBox}>
                    <Text style={styles.installmentListTitle}>
                      Aktif Taksitler ({cardInstallments.length})
                    </Text>
                    {cardInstallments.map((ins: CardInstallmentItem) => (
                      <View key={ins.id} style={styles.installmentRow}>
                        <View style={{ flex: 1, paddingRight: 6 }}>
                          <Text style={styles.installmentRowTitle}>{ins.title}</Text>
                          <Text style={styles.installmentRowSub}>
                            Aylık: {formatTRY(ins.monthlyAmount)} • Taksit:{' '}
                            {ins.installmentCount - ins.remainingCount}/
                            {ins.installmentCount} • Gün: {ins.billingDay}
                          </Text>
                        </View>
                        <Pressable
                          onPress={() =>
                            confirmAction(
                              'Taksiti Sil',
                              `"${ins.title}" taksit kaydı silinecek ve limit/borç etkisi geri alınacak. Onaylıyor musun?`,
                              () => onDeleteInstallment(card.id, ins.id)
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
                      </View>
                    ))}
                  </View>
                ) : null}
              </View>
            );
          })
        )}
      </View>

      <View style={sharedStyles.card}>
        <View style={sharedStyles.sectionHeader}>
          <View style={{ flex: 1, paddingRight: 8 }}>
            <Text style={sharedStyles.sectionTitle}>Günlük Kart Mutabakatı</Text>
            <Text style={sharedStyles.rowSub}>
              Kart ayarlamaları ve ödemeler gün kaydına otomatik düşer.
            </Text>
          </View>
          <Pressable style={sharedStyles.addButton} onPress={() => openSnapshotModal()}>
            <Ionicons name="calendar-outline" size={15} color={COLORS.primary} />
            <Text style={sharedStyles.addButtonText}>Günü Kaydet</Text>
          </Pressable>
        </View>

        {sortedSnapshots.length === 0 ? (
          <Text style={sharedStyles.emptyText}>
            Bu ay için henüz günlük kart kaydı alınmadı. Kart ayarı yaptığında veya "Günü Kaydet" dediğinde burada görünür.
          </Text>
        ) : (
          sortedSnapshots.map((snap) => (
            <View key={snap.dateKey} style={sharedStyles.rowItem}>
              <Pressable
                style={{ flex: 1 }}
                onPress={() => openSnapshotModal(snap.dateKey)}
              >
                <Text style={sharedStyles.rowTitle}>
                  {formatDateLabel(snap.dateKey)}
                </Text>
                <Text style={styles.snapBalanceHighlight}>
                  Kalan / Bakiye: {formatTRY(snap.totalBalance)}
                </Text>
                <Text style={sharedStyles.rowSub}>
                  Kalan Kredi Limiti: {formatTRY(snap.totalLimit)}
                  {snap.note ? ` • ${snap.note}` : ''}
                </Text>
              </Pressable>
              <View style={styles.iconActions}>
                <Pressable onPress={() => openSnapshotModal(snap.dateKey)} hitSlop={8}>
                  <Ionicons name="pencil-outline" size={18} color={COLORS.subtext} />
                </Pressable>
                <Pressable
                  onPress={() =>
                    confirmAction(
                      'Mutabakat Kaydını Sil',
                      `${formatDateLabel(snap.dateKey)} kaydını silmek istiyor musun?`,
                      () => onDeleteSnapshot(snap.dateKey)
                    )
                  }
                  hitSlop={8}
                >
                  <Ionicons name="trash-outline" size={18} color={COLORS.red} />
                </Pressable>
              </View>
            </View>
          ))
        )}
      </View>

      {/* Kart Ekle / Düzenle Modalı */}
      <Modal visible={cardModalVisible} transparent animationType="slide">
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={sharedStyles.modalOverlay}
        >
          <View style={sharedStyles.modalSheet}>
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={sharedStyles.modalTitle}>
                {editingCardId ? 'Kartı Güncelle' : 'Yeni Kart Ekle'}
              </Text>

              <View style={styles.kindSwitchRow}>
                <Pressable
                  style={[styles.kindBtn, cardKind === 'debit' && styles.kindBtnActive]}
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
                placeholder={
                  cardKind === 'credit'
                    ? 'Örn: Bonus, Maximum, World'
                    : 'Örn: Ziraat Bankkart, Enpara'
                }
                placeholderTextColor={COLORS.subtext}
                value={cardName}
                onChangeText={setCardName}
              />

              {cardKind === 'credit' ? (
                <>
                  <Text style={sharedStyles.label}>Kalan Limit Hesaplama Şekli</Text>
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
                        Otomatik Hesapla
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
                        Ayrı Ayrı Gir
                      </Text>
                    </Pressable>
                  </View>

                  <Text style={sharedStyles.label}>Toplam Kart Limiti (₺)</Text>
                  <TextInput
                    style={sharedStyles.input}
                    placeholder="0"
                    placeholderTextColor={COLORS.subtext}
                    keyboardType="number-pad"
                    value={cardLimit}
                    onFocus={() => {
                      if (cardLimit === '0') setCardLimit('');
                    }}
                    onChangeText={(txt) =>
                      setCardLimit((prev) => sanitizeNumericTyping(txt, prev))
                    }
                  />

                  <Text style={sharedStyles.label}>Güncel Kart Borcu (₺)</Text>
                  <TextInput
                    style={sharedStyles.input}
                    placeholder="0"
                    placeholderTextColor={COLORS.subtext}
                    keyboardType="number-pad"
                    value={cardBalanceOrDebt}
                    onFocus={() => {
                      if (cardBalanceOrDebt === '0') setCardBalanceOrDebt('');
                    }}
                    onChangeText={(txt) =>
                      setCardBalanceOrDebt((prev) => sanitizeNumericTyping(txt, prev))
                    }
                  />

                  {limitMode === 'manual' ? (
                    <>
                      <Text style={sharedStyles.label}>Kalan Kullanılabilir Limit (₺)</Text>
                      <TextInput
                        style={sharedStyles.input}
                        placeholder="0"
                        placeholderTextColor={COLORS.subtext}
                        keyboardType="number-pad"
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
                      <Text style={styles.autoPreviewLabel}>
                        Otomatik Hesaplanan Kalan Limit:
                      </Text>
                      <Text style={styles.autoPreviewValue}>
                        {formatTRY(previewAutoAvailable)}
                      </Text>
                    </View>
                  )}
                </>
              ) : (
                <>
                  <Text style={sharedStyles.label}>Güncel Kart Bakiyesi (₺)</Text>
                  <TextInput
                    style={sharedStyles.input}
                    placeholder="0"
                    placeholderTextColor={COLORS.subtext}
                    keyboardType="number-pad"
                    value={cardBalanceOrDebt}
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
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Kredi Kartı Taksit Ekleme Modalı */}
      <Modal visible={installmentCard !== null} transparent animationType="slide">
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={sharedStyles.modalOverlay}
        >
          <View style={sharedStyles.modalSheet}>
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={sharedStyles.modalTitle}>
                {installmentCard?.name} — Taksit Ekle
              </Text>

              <Text style={sharedStyles.label}>Harcama / Taksit Başlığı</Text>
              <TextInput
                style={sharedStyles.input}
                placeholder="Örn: Telefon, Beyaz Eşya, Giyim"
                placeholderTextColor={COLORS.subtext}
                value={instTitle}
                onChangeText={setInstTitle}
              />

              <Text style={sharedStyles.label}>Toplam Tutar (₺)</Text>
              <TextInput
                style={sharedStyles.input}
                placeholder="0"
                placeholderTextColor={COLORS.subtext}
                keyboardType="number-pad"
                value={instTotalAmount}
                onFocus={() => {
                  if (instTotalAmount === '0') setInstTotalAmount('');
                }}
                onChangeText={(txt) =>
                  setInstTotalAmount((prev) => sanitizeNumericTyping(txt, prev))
                }
              />

              <Text style={sharedStyles.label}>Taksit Sayısı (Ay)</Text>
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

              <Text style={sharedStyles.label}>
                Aylık Taksit Tutarı (₺) — Boş bırakılırsa otomatik bölünür
              </Text>
              <TextInput
                style={sharedStyles.input}
                placeholder={String(computedMonthly)}
                placeholderTextColor={COLORS.subtext}
                keyboardType="number-pad"
                value={instMonthlyOverride}
                onFocus={() => {
                  if (instMonthlyOverride === '0') setInstMonthlyOverride('');
                }}
                onChangeText={(txt) =>
                  setInstMonthlyOverride((prev) => sanitizeNumericTyping(txt, prev))
                }
              />

              <Text style={sharedStyles.label}>Aylık Taksit Günü (1 - 31)</Text>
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

              <View style={styles.autoPreviewBox}>
                <Text style={styles.autoPreviewLabel}>Hesaplanan Aylık Taksit:</Text>
                <Text style={styles.autoPreviewValue}>{formatTRY(computedMonthly)}</Text>
              </View>

              <View style={styles.instChargeSwitchRow}>
                <Text style={styles.debtPayHint}>
                  Açık ise aylık taksit tutarı kadar limit ve borç anlık ayarlanır.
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
                    {instChargeNow ? 'Limite İşle: Açık' : 'Limite İşle: Kapalı'}
                  </Text>
                </Pressable>
              </View>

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
                  <Text style={sharedStyles.btnPrimaryText}>Taksiti Kaydet</Text>
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Kredi Kartı Borç Ödeme Modalı */}
      <Modal visible={payingCard !== null} transparent animationType="slide">
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={sharedStyles.modalOverlay}
        >
          <View style={sharedStyles.modalSheet}>
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={sharedStyles.modalTitle}>
                {payingCard?.name} — Borç Öde
              </Text>
              {payingCard ? (
                <Text style={sharedStyles.rowSub}>
                  Mevcut Borç: {formatTRY(payingCard.balance)} • Kalan Limit:{' '}
                  {formatTRY(getCreditAvailableLimit(payingCard))}
                </Text>
              ) : null}

              <Text style={sharedStyles.label}>Ödenecek Borç Tutarı (₺)</Text>
              <TextInput
                style={sharedStyles.input}
                placeholder="0"
                placeholderTextColor={COLORS.subtext}
                keyboardType="number-pad"
                value={payAmountInput}
                onFocus={() => {
                  if (payAmountInput === '0') setPayAmountInput('');
                }}
                onChangeText={(txt) =>
                  setPayAmountInput((prev) => sanitizeNumericTyping(txt, prev))
                }
                autoFocus
              />

              {bankCards.length > 0 ? (
                <>
                  <Text style={sharedStyles.label}>
                    Ödeme Hangi Banka Kartından Düşsün? (Opsiyonel)
                  </Text>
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
                        Banka Kartından Düşme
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
                            {bc.name} ({formatTRY(bc.balance)})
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
                  <Text style={sharedStyles.btnPrimaryText}>Ödemeyi Onayla</Text>
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Takvim Seçicili Günlük Mutabakat Modalı */}
      <Modal visible={snapModalVisible} transparent animationType="slide">
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={sharedStyles.modalOverlay}
        >
          <View style={sharedStyles.modalSheet}>
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={sharedStyles.modalTitle}>
                Günlük Kart & Kalan Para Kaydı
              </Text>
              <Text style={sharedStyles.rowSub}>
                Seçili Gün: {formatDateLabel(selectedDateKey)}
              </Text>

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

              <Text style={sharedStyles.label}>Kalan / Güncel Bakiye (₺)</Text>
              <TextInput
                style={sharedStyles.input}
                placeholder="0"
                placeholderTextColor={COLORS.subtext}
                keyboardType="number-pad"
                value={snapBalanceInput}
                onFocus={() => {
                  if (snapBalanceInput === '0') setSnapBalanceInput('');
                }}
                onChangeText={(txt) =>
                  setSnapBalanceInput((prev) => sanitizeNumericTyping(txt, prev))
                }
              />

              {bankCards.length > 0 ? (
                <Pressable
                  style={styles.fillCardsBtn}
                  onPress={() => {
                    setSnapBalanceInput(String(totalBankBalance));
                    setSnapLimitInput(String(totalRemainingCreditLimit));
                  }}
                >
                  <Ionicons name="card-outline" size={14} color={COLORS.primary} />
                  <Text style={styles.fillCardsBtnText}>
                    Banka kartları toplamını yaz ({formatTRY(totalBankBalance)})
                  </Text>
                </Pressable>
              ) : null}

              <Text style={sharedStyles.label}>Kalan Kredi Limiti Toplamı (₺)</Text>
              <TextInput
                style={sharedStyles.input}
                placeholder="0"
                placeholderTextColor={COLORS.subtext}
                keyboardType="number-pad"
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
                placeholder="Örn: İlk bakiye kaydı"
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
                  <Text style={sharedStyles.btnPrimaryText}>Takvime Kaydet</Text>
                </Pressable>
              </View>

              {hasSelectedExisting ? (
                <Pressable
                  style={sharedStyles.btnDangerOutline}
                  onPress={handleDeleteCurrentSnapshot}
                >
                  <Text style={sharedStyles.btnDangerText}>Bu Günün Kaydını Sil</Text>
                </Pressable>
              ) : null}
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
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

const styles = StyleSheet.create({
  sapmaHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sapmaBadge: {
    fontSize: 16,
    fontWeight: '800',
  },
  sapmaDesc: {
    fontSize: 12,
    color: COLORS.text,
    marginTop: 6,
  },
  sapmaCompareRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(17,24,39,0.08)',
  },
  sapmaCompareText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.subtext,
  },
  reanchorText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primary,
  },
  cardBalanceText: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.primary,
    marginTop: 3,
  },
  iconActions: {
    flexDirection: 'row',
    gap: 14,
    alignItems: 'center',
  },
  creditBlock: {
    paddingTop: 12,
    marginTop: 10,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  creditTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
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
    backgroundColor: COLORS.neutralSoft,
    borderRadius: 10,
    padding: 8,
  },
  creditStatLabel: {
    fontSize: 10,
    color: COLORS.subtext,
    fontWeight: '600',
  },
  creditStatValue: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.text,
    marginTop: 2,
  },
  debtPayBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10,
    gap: 8,
    flexWrap: 'wrap',
  },
  debtPayHint: {
    flex: 1,
    fontSize: 11,
    color: COLORS.subtext,
  },
  actionRowGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  installmentAddBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.primarySoft,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 9,
  },
  installmentAddBtnText: {
    color: COLORS.primary,
    fontSize: 12,
    fontWeight: '700',
  },
  payDebtBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 9,
  },
  payDebtBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  installmentListBox: {
    marginTop: 10,
    backgroundColor: COLORS.neutralSoft,
    borderRadius: 10,
    padding: 9,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  installmentListTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.text,
    marginBottom: 4,
  },
  installmentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 5,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  installmentRowTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.text,
  },
  installmentRowSub: {
    fontSize: 11,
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
  snapBalanceHighlight: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primary,
    marginTop: 2,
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
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useState } from 'react';
import {
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { FONT_FAMILY, ThemeColors, useAppTheme } from '../theme/styles';
import CheckToggle from './CheckToggle';
import {
  AppState,
  CardItem,
  ExpenseDetailItem,
  TabKey,
} from '../types/budget';
import {
  calculateDailySpendable,
  confirmAction,
  formatDateLabel,
  formatTRY,
  getTodayDateKey,
  parseAmount,
} from '../utils/budgetUtils';
import { getCreditAvailableLimit } from './CardsTab';
import {
  DailyExpenseSaveInput,
  ExpenseChargeSourceType,
} from './ExpensesTab';

interface Props {
  appState: AppState;
  cards: CardItem[];
  lowBalanceThreshold: number;
  lastUsedExpenseCardId?: string;
  lastUsedExpenseSourceType?: ExpenseChargeSourceType;
  onSaveDailyExpense: (input: DailyExpenseSaveInput) => void;
  onDeleteExpenseDetail: (dateKey: string, itemId: string) => void;
  onNavigateTab: (tab: TabKey) => void;
}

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

export default function QuickEntryTab({
  appState,
  cards,
  lowBalanceThreshold,
  lastUsedExpenseCardId,
  lastUsedExpenseSourceType,
  onSaveDailyExpense,
  onDeleteExpenseDetail,
  onNavigateTab,
}: Props) {
  const { colors: COLORS, sharedStyles } = useAppTheme();
  const styles = useMemo(() => createStyles(COLORS), [COLORS]);

  const todayKey = getTodayDateKey();
  const currentMonthKey = todayKey.slice(0, 7);
  const currentMonth = appState.months?.[currentMonthKey];

  const bankCards = cards.filter((c) => c.kind !== 'credit');
  const creditCards = cards.filter((c) => c.kind === 'credit');
  const hasAnyChargeSource = bankCards.length > 0 || creditCards.length > 0;

  const totalBankBalance =
    Math.round(bankCards.reduce((s, c) => s + c.balance, 0) * 100) / 100;
  const totalCreditDebt =
    Math.round(creditCards.reduce((s, c) => s + c.balance, 0) * 100) / 100;
  const totalRemainingCreditLimit =
    Math.round(
      creditCards.reduce((s, c) => s + getCreditAvailableLimit(c), 0) * 100
    ) / 100;

  const spendable = useMemo(() => calculateDailySpendable(appState), [appState]);
  const isBelowThreshold = totalBankBalance < lowBalanceThreshold;
  const balanceParts = splitCurrencyParts(totalBankBalance);

  const [amount, setAmount] = useState('');
  const [sourceType, setSourceType] = useState<ExpenseChargeSourceType>('debit');
  const [deductFromCard, setDeductFromCard] = useState<boolean>(hasAnyChargeSource);
  const [selectedCardId, setSelectedCardId] = useState<string | undefined>(undefined);
  const [error, setError] = useState('');

  useEffect(() => {
    const pref =
      lastUsedExpenseCardId && cards.find((c) => c.id === lastUsedExpenseCardId);
    if (pref) {
      const nextSrc: ExpenseChargeSourceType =
        pref.kind === 'credit' ? 'credit' : 'debit';
      setSourceType(lastUsedExpenseSourceType ?? nextSrc);
      setSelectedCardId(pref.id);
      setDeductFromCard(true);
      return;
    }
    if (selectedCardId && cards.some((c) => c.id === selectedCardId)) {
      return;
    }
    if (bankCards.length > 0) {
      setSourceType('debit');
      setSelectedCardId(bankCards[0].id);
      setDeductFromCard(true);
    } else if (creditCards.length > 0) {
      setSourceType('credit');
      setSelectedCardId(creditCards[0].id);
      setDeductFromCard(true);
    } else {
      setSelectedCardId(undefined);
      setDeductFromCard(false);
    }
  }, [cards, lastUsedExpenseCardId, lastUsedExpenseSourceType]);

  const handleSelectSource = (nextType: ExpenseChargeSourceType) => {
    setSourceType(nextType);
    setError('');
    if (nextType === 'debit') {
      if (!bankCards.some((c) => c.id === selectedCardId)) {
        setSelectedCardId(bankCards[0]?.id);
      }
    } else {
      if (!creditCards.some((c) => c.id === selectedCardId)) {
        setSelectedCardId(creditCards[0]?.id);
      }
    }
  };

  const handleQuickSave = () => {
    const parsed = parseAmount(amount);
    if (parsed === null || parsed <= 0) {
      setError('Geçerli bir tutar girin.');
      return;
    }
    if (deductFromCard && !selectedCardId) {
      setError(
        sourceType === 'credit' ? 'Kredi kartı seçin.' : 'Banka kartı seçin.'
      );
      return;
    }

    const isDebit = deductFromCard && sourceType === 'debit';
    const isCredit = deductFromCard && sourceType === 'credit';

    if (isDebit && selectedCardId) {
      const card = bankCards.find((c) => c.id === selectedCardId);
      if (card && parsed > card.balance) {
        setError(`${card.name} bakiyesi yetersiz (${formatTRY(card.balance)}).`);
        return;
      }
    }
    if (isCredit && selectedCardId) {
      const card = creditCards.find((c) => c.id === selectedCardId);
      const avail = card ? getCreditAvailableLimit(card) : 0;
      if (card && parsed > avail) {
        setError(`${card.name} kalan limiti yetersiz (${formatTRY(avail)}).`);
        return;
      }
    }

    onSaveDailyExpense({
      dateKey: todayKey,
      amount: parsed,
      category: 'Diğer',
      note: 'Gider',
      cardId: selectedCardId,
      sourceType,
      deductFromCard: isDebit,
      deductFromCredit: isCredit,
    });

    setAmount('');
    setError('');
    Keyboard.dismiss();
  };

  const todayEntry = currentMonth?.dailyExpenses?.[todayKey];
  const todayItems: ExpenseDetailItem[] =
    todayEntry?.items && todayEntry.items.length > 0
      ? todayEntry.items
      : todayEntry && todayEntry.amount > 0
      ? [
          {
            id: 'legacy-today',
            amount: todayEntry.amount,
            category: 'Diğer',
            note: todayEntry.note,
            cardId: todayEntry.cardId,
            appliedCardId: todayEntry.appliedCardId,
            appliedAmount: todayEntry.appliedAmount,
          },
        ]
      : [];
  const todayTotal =
    Math.round(todayItems.reduce((s, it) => s + it.amount, 0) * 100) / 100;

  const getCardName = (cardId?: string) => {
    if (!cardId) return null;
    return cards.find((c) => c.id === cardId)?.name ?? null;
  };

  const featuredCard =
    cards.find((c) => c.id === selectedCardId) ?? bankCards[0] ?? creditCards[0];

  const handleAddQuickChip = (delta: number) => {
    setError('');
    const currentVal = parseAmount(amount || '0') ?? 0;
    const nextVal = Math.round((currentVal + delta) * 100) / 100;
    setAmount(String(nextVal));
  };

  const recentMonthTransactions = useMemo(() => {
    if (todayItems.length > 0) return [];
    const entries = Object.entries(currentMonth?.dailyExpenses ?? {})
      .filter(([, entry]) => (entry?.amount ?? 0) > 0)
      .sort(([a], [b]) => b.localeCompare(a));
    const list: Array<{
      key: string;
      dateKey: string;
      title: string;
      cardName: string | null;
      amount: number;
    }> = [];
    for (const [dKey, entry] of entries) {
      const items =
        entry.items && entry.items.length > 0
          ? entry.items
          : [
              {
                id: `${dKey}-legacy`,
                amount: entry.amount,
                note: entry.note,
                category: 'Diğer' as const,
                appliedCardId: entry.appliedCardId,
                cardId: entry.cardId,
              },
            ];
      for (const it of items) {
        list.push({
          key: `${dKey}-${it.id}`,
          dateKey: dKey,
          title: it.note ? it.note : it.category ?? 'Gider',
          cardName: getCardName(it.appliedCardId ?? it.cardId),
          amount: it.amount,
        });
        if (list.length >= 4) return list;
      }
    }
    return list;
  }, [currentMonth?.dailyExpenses, todayItems.length, cards]);

  return (
    <ScrollView
      style={styles.pageScroll}
      contentContainerStyle={styles.pageContent}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      {/* Derin Kobalt Mavi Hero + Işıma + 3 Katmanlı Cam Kart */}
      <View style={styles.heroWrap}>
        <View style={styles.heroGlowOuter} />
        <View style={styles.heroGlowMid} />
        <View style={styles.heroGlowCore} />
        <View style={styles.heroInner}>

        <Text style={styles.heroCaption}>Kalan Bakiye</Text>
        <View style={styles.heroAmountRow}>
          <Text
            style={[
              styles.heroAmountInt,
              isBelowThreshold && { color: '#FCA5A5' },
            ]}
            numberOfLines={1}
          >
            {balanceParts.intPart}
          </Text>
          <Text
            style={[
              styles.heroAmountDec,
              isBelowThreshold && { color: 'rgba(252, 165, 165, 0.72)' },
            ]}
          >
            {balanceParts.decPart}
          </Text>
        </View>

        <View style={styles.heroBadgeRow}>
          <Pressable
            style={({ pressed }) => [
              styles.glassPill,
              pressed && { opacity: 0.82, transform: [{ scale: 0.98 }] },
            ]}
            onPress={() => onNavigateTab('cards')}
            accessibilityRole="button"
            accessibilityLabel="Kalan limit ve kartlara git"
          >
            <Ionicons
              name={spendable.isOverLimit ? 'alert-circle-outline' : 'trending-up-outline'}
              size={14}
              color={spendable.isOverLimit ? '#FCA5A5' : '#93C5FD'}
            />
            <Text style={styles.glassPillText} numberOfLines={1}>
              Limit {formatTRY(totalRemainingCreditLimit)} · Günlük %{spendable.spentPct}
            </Text>
          </Pressable>
        </View>

        {/* 3 Katmanlı Cam Banka/Kredi Kartı Önizlemesi */}
        <View style={styles.cardStackBack2} />
        <View style={styles.cardStackBack1} />
        <Pressable
          style={({ pressed }) => [
            styles.glassBankCard,
            pressed && { opacity: 0.9, transform: [{ scale: 0.99 }] },
          ]}
          onPress={() => onNavigateTab('cards')}
          accessibilityRole="button"
          accessibilityLabel="Kartları yönet"
        >
          <View style={styles.glassCardBottom}>
            <View style={styles.flexShrink1}>
              <Text style={styles.glassCardName} numberOfLines={1}>
                ••••  {featuredCard ? featuredCard.name : 'Kart Ekleyin'}
              </Text>
              <Text style={styles.glassCardSub} numberOfLines={1}>
                {totalCreditDebt > 0
                  ? `Borç ${formatTRY(totalCreditDebt)}`
                  : `${cards.length} aktif kart`}
              </Text>
            </View>
            <Text style={styles.glassCardWatermark}>
              {featuredCard?.kind === 'credit' ? 'KREDİ' : 'BANKA'}
            </Text>
          </View>
        </Pressable>
        </View>
      </View>

      {/* Ana İçerik Alanı */}
      <View style={styles.bodyContainer}>
        {/* Günlük Harcamam Kartı (Sadece Miktar) */}
        <View style={sharedStyles.card}>
          <View style={sharedStyles.sectionHeader}>
            <View style={styles.flexShrink1}>
              <Text style={sharedStyles.sectionTitle} numberOfLines={1}>
                Günlük Harcamam
              </Text>
              <Text style={sharedStyles.rowSub} numberOfLines={1}>
                {formatDateLabel(todayKey)} · Düz "Gider" olarak işlenir
              </Text>
            </View>
            <View style={styles.todayBadge}>
              <Ionicons name="flash" size={13} color={COLORS.primary} />
              <Text style={styles.todayBadgeText}>Hızlı</Text>
            </View>
          </View>

          <View style={styles.amountInputBox}>
            <TextInput
              style={styles.bigAmountInput}
              placeholder="0"
              placeholderTextColor={COLORS.subtext}
              keyboardType="decimal-pad"
              value={amount}
              onFocus={() => {
                if (amount === '0') setAmount('');
              }}
              onChangeText={(txt) => {
                setError('');
                setAmount((prev) => sanitizeNumericTyping(txt, prev));
              }}
              returnKeyType="done"
            />
            <Text style={styles.currencySuffix}>₺</Text>
          </View>

          <View style={styles.quickChipRow}>
            {[50, 100, 250, 500].map((val) => (
              <Pressable
                key={val}
                style={({ pressed }) => [
                  styles.quickAmtChip,
                  pressed && { opacity: 0.75, transform: [{ scale: 0.96 }] },
                ]}
                onPress={() => handleAddQuickChip(val)}
                accessibilityRole="button"
                accessibilityLabel={`${val} lira ekle`}
              >
                <Text style={styles.quickAmtChipText}>+{val}</Text>
              </Pressable>
            ))}
            {amount.length > 0 ? (
              <Pressable
                style={({ pressed }) => [
                  styles.quickClearChip,
                  pressed && { opacity: 0.75 },
                ]}
                onPress={() => {
                  setAmount('');
                  setError('');
                }}
                accessibilityRole="button"
                accessibilityLabel="Tutarı temizle"
              >
                <Ionicons name="close" size={14} color={COLORS.subtext} />
              </Pressable>
            ) : null}
          </View>

          <View style={styles.cardSyncBox}>
            <View style={styles.cardSyncHeader}>
              <Text style={styles.cardSyncTitle}>
                {sourceType === 'credit'
                  ? 'Kredi limitinden düşsün'
                  : 'Banka kartından düşsün'}
              </Text>
              <CheckToggle
                variant="pill"
                value={deductFromCard && hasAnyChargeSource}
                disabled={!hasAnyChargeSource}
                accessibilityLabel="Karttan veya limitten düşsün"
                onValueChange={(val) => {
                  setDeductFromCard(val);
                  if (val && !selectedCardId) {
                    if (sourceType === 'credit' && creditCards[0]) {
                      setSelectedCardId(creditCards[0].id);
                    } else if (bankCards[0]) {
                      setSelectedCardId(bankCards[0].id);
                    } else if (creditCards[0]) {
                      setSourceType('credit');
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
                      sourceType === 'debit' && styles.sourceBtnActive,
                    ]}
                    onPress={() => handleSelectSource('debit')}
                  >
                    <Text
                      style={[
                        styles.sourceBtnText,
                        sourceType === 'debit' && styles.sourceBtnTextActive,
                      ]}
                    >
                      Banka Kartı
                    </Text>
                  </Pressable>
                  <Pressable
                    style={[
                      styles.sourceBtn,
                      sourceType === 'credit' && styles.sourceBtnActive,
                    ]}
                    onPress={() => handleSelectSource('credit')}
                  >
                    <Text
                      style={[
                        styles.sourceBtnText,
                        sourceType === 'credit' && styles.sourceBtnTextActive,
                      ]}
                    >
                      Kredi Limiti
                    </Text>
                  </Pressable>
                </View>

                <View style={styles.cardChipsWrap}>
                  {(sourceType === 'debit' ? bankCards : creditCards).map((c) => {
                    const active = selectedCardId === c.id;
                    const valLabel =
                      sourceType === 'debit'
                        ? formatTRY(c.balance)
                        : formatTRY(getCreditAvailableLimit(c));
                    return (
                      <Pressable
                        key={c.id}
                        style={[styles.cardChip, active && styles.cardChipActive]}
                        onPress={() => {
                          setError('');
                          setSelectedCardId(c.id);
                        }}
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

          {error ? <Text style={sharedStyles.errorText}>{error}</Text> : null}

          <Pressable
            style={({ pressed }) => [
              styles.saveBtn,
              pressed && { opacity: 0.88, transform: [{ scale: 0.985 }] },
            ]}
            onPress={handleQuickSave}
            accessibilityRole="button"
            accessibilityLabel="Bugünkü harcamayı kaydet"
          >
            <Ionicons name="arrow-up-outline" size={18} color="#FFFFFF" />
            <Text style={styles.saveBtnText}>Bugüne Kaydet</Text>
          </Pressable>
        </View>

        {/* Son İşlemler (Bugün veya Bu Aydan Son Hareketler) */}
        {todayItems.length > 0 ? (
          <View style={styles.txSection}>
            <View style={styles.txHeaderRow}>
              <Text style={sharedStyles.sectionTitle}>Bugünkü İşlemler</Text>
              <Pressable onPress={() => onNavigateTab('expenses')}>
                <Text style={styles.viewAllText}>
                  Tümü ({todayItems.length}) · -{formatTRY(todayTotal)}
                </Text>
              </Pressable>
            </View>

            {todayItems.map((det) => {
              const cardLabel = getCardName(det.appliedCardId ?? det.cardId);
              return (
                <View key={det.id} style={styles.txRow}>
                  <View style={styles.txIconCircle}>
                    <Ionicons
                      name="receipt-outline"
                      size={18}
                      color={COLORS.subtext}
                    />
                  </View>
                  <View style={[styles.flexShrink1, { paddingRight: 8 }]}>
                    <Text style={sharedStyles.rowTitle} numberOfLines={1}>
                      {det.note ? det.note : det.category ?? 'Gider'}
                    </Text>
                    <Text style={sharedStyles.rowSub} numberOfLines={1}>
                      Bugün · {cardLabel ?? 'Kart bağımsız'}
                    </Text>
                  </View>
                  <View style={styles.rowRight}>
                    <Text style={[styles.itemAmt, { color: COLORS.text }]}>
                      -{formatTRY(det.amount)}
                    </Text>
                    <Pressable
                      onPress={() =>
                        confirmAction(
                          'Harcamayı Sil',
                          `${formatTRY(det.amount)} silinsin mi?`,
                          () => onDeleteExpenseDetail(todayKey, det.id)
                        )
                      }
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel="Harcamayı sil"
                    >
                      <Ionicons name="trash-outline" size={16} color={COLORS.subtext} />
                    </Pressable>
                  </View>
                </View>
              );
            })}
          </View>
        ) : recentMonthTransactions.length > 0 ? (
          <View style={styles.txSection}>
            <View style={styles.txHeaderRow}>
              <Text style={sharedStyles.sectionTitle}>Son İşlemler</Text>
              <Pressable onPress={() => onNavigateTab('expenses')}>
                <Text style={styles.viewAllText}>Takvimde Gör</Text>
              </Pressable>
            </View>

            {recentMonthTransactions.map((tx) => (
              <Pressable
                key={tx.key}
                style={styles.txRow}
                onPress={() => onNavigateTab('expenses')}
              >
                <View style={styles.txIconCircle}>
                  <Ionicons
                    name="receipt-outline"
                    size={18}
                    color={COLORS.subtext}
                  />
                </View>
                <View style={[styles.flexShrink1, { paddingRight: 8 }]}>
                  <Text style={sharedStyles.rowTitle} numberOfLines={1}>
                    {tx.title}
                  </Text>
                  <Text style={sharedStyles.rowSub} numberOfLines={1}>
                    {formatDateLabel(tx.dateKey)}
                    {tx.cardName ? ` · ${tx.cardName}` : ''}
                  </Text>
                </View>
                <Text style={[styles.itemAmt, { color: COLORS.text }]}>
                  -{formatTRY(tx.amount)}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}
      </View>
    </ScrollView>
  );
}

const createStyles = (COLORS: ThemeColors) =>
  StyleSheet.create({
    pageScroll: {
      flex: 1,
      backgroundColor: COLORS.bg,
    },
    pageContent: {
      paddingBottom: 100,
    },
    flexShrink1: {
      flex: 1,
      flexShrink: 1,
      minWidth: 0,
    },
    heroWrap: {
      backgroundColor: COLORS.heroBg,
      paddingHorizontal: 18,
      paddingTop: 12,
      paddingBottom: 0,
      borderBottomLeftRadius: 34,
      borderBottomRightRadius: 34,
      alignItems: 'center',
      overflow: 'hidden',
    },
    heroInner: {
      width: '100%',
      maxWidth: 644,
      alignItems: 'center',
    },
    heroGlowOuter: {
      position: 'absolute',
      width: 680,
      height: 440,
      borderRadius: 340,
      backgroundColor: COLORS.heroAccent,
      opacity: 0.48,
      bottom: -140,
    },
    heroGlowMid: {
      position: 'absolute',
      width: 480,
      height: 320,
      borderRadius: 240,
      backgroundColor: COLORS.heroGlow,
      opacity: 0.42,
      bottom: -100,
    },
    heroGlowCore: {
      position: 'absolute',
      width: 320,
      height: 210,
      borderRadius: 160,
      backgroundColor: COLORS.heroBloom,
      opacity: 0.34,
      bottom: -64,
    },
    heroCaption: {
      color: 'rgba(255, 255, 255, 0.72)',
      fontSize: 13.5,
      fontWeight: '400',
      letterSpacing: 0.1,
    },
    heroAmountRow: {
      flexDirection: 'row',
      alignItems: 'baseline',
      marginTop: 4,
    },
    heroAmountInt: {
      fontFamily: FONT_FAMILY,
      color: '#FFFFFF',
      fontSize: 52,
      fontWeight: '700',
      letterSpacing: -1.8,
      fontVariant: ['tabular-nums'],
    },
    heroAmountDec: {
      fontFamily: FONT_FAMILY,
      color: 'rgba(255, 255, 255, 0.62)',
      fontSize: 30,
      fontWeight: '600',
      letterSpacing: -0.6,
      fontVariant: ['tabular-nums'],
    },
    heroBadgeRow: {
      flexDirection: 'row',
      justifyContent: 'center',
      marginTop: 12,
      marginBottom: 20,
    },
    glassPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: COLORS.heroGlass,
      borderWidth: 1,
      borderColor: COLORS.heroGlassBorder,
      paddingHorizontal: 14,
      paddingVertical: 7,
      borderRadius: 999,
    },
    glassPillText: {
      color: '#F8FAFC',
      fontSize: 12,
      fontWeight: '500',
    },
    cardStackBack2: {
      width: '78%',
      height: 8,
      borderTopLeftRadius: 14,
      borderTopRightRadius: 14,
      backgroundColor: 'rgba(255, 255, 255, 0.10)',
    },
    cardStackBack1: {
      width: '89%',
      height: 9,
      borderTopLeftRadius: 16,
      borderTopRightRadius: 16,
      backgroundColor: 'rgba(255, 255, 255, 0.16)',
    },
    glassBankCard: {
      width: '100%',
      backgroundColor: 'rgba(255, 255, 255, 0.24)',
      borderTopLeftRadius: 22,
      borderTopRightRadius: 22,
      paddingHorizontal: 20,
      paddingVertical: 20,
      borderWidth: 1,
      borderBottomWidth: 0,
      borderColor: 'rgba(255, 255, 255, 0.34)',
    },
    glassCardBottom: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      justifyContent: 'space-between',
      gap: 12,
    },
    glassCardName: {
      color: '#FFFFFF',
      fontSize: 15,
      fontWeight: '500',
      letterSpacing: 0.4,
    },
    glassCardSub: {
      color: 'rgba(255, 255, 255, 0.70)',
      fontSize: 12,
      fontWeight: '400',
      marginTop: 3,
    },
    glassCardWatermark: {
      color: 'rgba(255, 255, 255, 0.48)',
      fontSize: 16,
      fontWeight: '700',
      fontStyle: 'italic',
      letterSpacing: 1.2,
    },
    bodyContainer: {
      paddingHorizontal: 16,
      paddingTop: 18,
      gap: 18,
      width: '100%',
      maxWidth: 680,
      alignSelf: 'center',
    },
    todayBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: COLORS.primarySoft,
      paddingHorizontal: 11,
      paddingVertical: 5,
      borderRadius: 999,
      flexShrink: 0,
    },
    todayBadgeText: {
      fontSize: 11.5,
      fontWeight: '600',
      color: COLORS.primary,
    },
    amountInputBox: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: COLORS.neutralSoft,
      borderRadius: 18,
      paddingHorizontal: 18,
    },
    bigAmountInput: {
      fontFamily: FONT_FAMILY,
      flex: 1,
      fontSize: 36,
      fontWeight: '700',
      letterSpacing: -0.9,
      fontVariant: ['tabular-nums'],
      color: COLORS.text,
      paddingVertical: 14,
    },
    currencySuffix: {
      fontSize: 22,
      fontWeight: '500',
      color: COLORS.subtext,
      marginLeft: 6,
    },
    quickChipRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginTop: 10,
    },
    quickAmtChip: {
      flex: 1,
      backgroundColor: COLORS.neutralSoft,
      paddingVertical: 8,
      borderRadius: 999,
      alignItems: 'center',
      justifyContent: 'center',
    },
    quickAmtChipText: {
      fontFamily: FONT_FAMILY,
      fontSize: 12.5,
      fontWeight: '600',
      color: COLORS.text,
      fontVariant: ['tabular-nums'],
    },
    quickClearChip: {
      width: 32,
      height: 32,
      borderRadius: 16,
      backgroundColor: COLORS.neutralSoft,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    cardSyncBox: {
      marginTop: 14,
      backgroundColor: COLORS.neutralSoft,
      borderRadius: 18,
      padding: 14,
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
      backgroundColor: COLORS.primarySoft,
    },
    sourceBtnText: {
      fontSize: 12.5,
      fontWeight: '500',
      color: COLORS.subtext,
    },
    sourceBtnTextActive: {
      color: COLORS.primary,
      fontWeight: '600',
    },
    cardChipsWrap: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      marginTop: 10,
    },
    cardChip: {
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 999,
      backgroundColor: COLORS.card,
    },
    cardChipActive: {
      backgroundColor: COLORS.primarySoft,
    },
    cardChipText: {
      fontSize: 12,
      fontWeight: '500',
      color: COLORS.text,
    },
    cardChipTextActive: {
      color: COLORS.primary,
      fontWeight: '600',
    },
    saveBtn: {
      marginTop: 16,
      backgroundColor: COLORS.ctaBg,
      borderRadius: 999,
      paddingVertical: 16,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      shadowColor: '#0B0F19',
      shadowOpacity: 0.18,
      shadowRadius: 12,
      shadowOffset: { width: 0, height: 5 },
      elevation: 4,
    },
    saveBtnText: {
      color: COLORS.ctaText,
      fontSize: 15,
      fontWeight: '600',
      letterSpacing: -0.2,
    },
    txSection: {
      paddingHorizontal: 4,
      gap: 2,
    },
    txHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 10,
    },
    viewAllText: {
      fontSize: 13,
      fontWeight: '500',
      color: COLORS.subtext,
    },
    txRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 11,
    },
    txIconCircle: {
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: COLORS.neutralSoft,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: 13,
      flexShrink: 0,
    },
    rowRight: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      flexShrink: 0,
    },
    itemAmt: {
      fontSize: 15,
      fontWeight: '600',
      letterSpacing: -0.2,
      fontVariant: ['tabular-nums'],
    },
  });

import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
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
import { CardItem, ExpenseCategoryType } from '../types/budget';
import {
  formatDateLabel,
  formatTRY,
  getTodayDateKey,
  parseAmount,
} from '../utils/budgetUtils';
import AppModal from './AppModal';
import { getCreditAvailableLimit } from './CardsTab';
import { DailyExpenseSaveInput, IncomeSaveInput } from './ExpensesTab';

interface QuickNumpadModalProps {
  visible: boolean;
  onClose: () => void;
  cards: CardItem[];
  lastUsedExpenseCardId?: string;
  privacyMode?: boolean;
  onSaveDailyExpense: (input: DailyExpenseSaveInput) => void;
  onSaveIncome?: (input: IncomeSaveInput) => void;
}

const NUMPAD_ROWS: Array<Array<string>> = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  [',', '0', 'back'],
];

const QUICK_CATEGORIES: Array<{
  key: ExpenseCategoryType;
  icon: keyof typeof Ionicons.glyphMap;
}> = [
  { key: 'Diğer', icon: 'pricetag-outline' },
  { key: 'Yemek', icon: 'restaurant-outline' },
  { key: 'Market', icon: 'cart-outline' },
  { key: 'Ulaşım', icon: 'bus-outline' },
  { key: 'Alışveriş', icon: 'bag-outline' },
  { key: 'Eğlence', icon: 'film-outline' },
  { key: 'Faturalar', icon: 'receipt-outline' },
  { key: 'Sağlık', icon: 'medkit-outline' },
];

export default function QuickNumpadModal({
  visible,
  onClose,
  cards,
  lastUsedExpenseCardId,
  privacyMode = false,
  onSaveDailyExpense,
  onSaveIncome,
}: QuickNumpadModalProps) {
  const { colors: COLORS, isDark } = useAppTheme();
  const { height: windowHeight } = useWindowDimensions();
  const isCompactScreen = windowHeight < 700;
  const styles = useMemo(
    () => createStyles(COLORS, isDark, isCompactScreen),
    [COLORS, isDark, isCompactScreen]
  );

  const todayKey = getTodayDateKey();
  const bankCards = useMemo(() => cards.filter((c) => c.kind !== 'credit'), [cards]);
  const creditCards = useMemo(() => cards.filter((c) => c.kind === 'credit'), [cards]);

  const totalBankBalance = useMemo(
    () => bankCards.reduce((sum, c) => sum + c.balance, 0),
    [bankCards]
  );
  const totalRemainingCreditLimit = useMemo(
    () => creditCards.reduce((sum, c) => sum + getCreditAvailableLimit(c), 0),
    [creditCards]
  );

  const defaultCardId = useMemo(() => {
    if (lastUsedExpenseCardId && cards.some((c) => c.id === lastUsedExpenseCardId)) {
      return lastUsedExpenseCardId;
    }
    if (bankCards[0]) return bankCards[0].id;
    if (creditCards[0]) return creditCards[0].id;
    return undefined;
  }, [lastUsedExpenseCardId, cards, bankCards, creditCards]);

  const [rawAmount, setRawAmount] = useState('');
  const [selectedCardId, setSelectedCardId] = useState<string | undefined>(undefined);
  const [lastPickedCardId, setLastPickedCardId] = useState<string | undefined>(undefined);
  const [isCardIndependent, setIsCardIndependent] = useState(false);
  const [error, setError] = useState('');
  const [mode, setMode] = useState<'expense' | 'income'>('expense');
  const [selectedCategory, setSelectedCategory] = useState<ExpenseCategoryType>('Diğer');
  const isIncomeMode = mode === 'income';
  const visibleCards = isIncomeMode ? bankCards : cards;

  // Reset form & preselect smart default card whenever modal opens
  useEffect(() => {
    if (!visible) return;
    setMode('expense');
    setSelectedCategory('Diğer');
    setRawAmount('');
    setError('');
    if (defaultCardId) {
      setSelectedCardId(defaultCardId);
      setLastPickedCardId(defaultCardId);
      setIsCardIndependent(false);
    } else {
      setSelectedCardId(undefined);
      setLastPickedCardId(undefined);
      setIsCardIndependent(true);
    }
  }, [visible, defaultCardId]);

  const activeCard = useMemo(() => {
    if (isCardIndependent || !selectedCardId) return undefined;
    const found = cards.find((c) => c.id === selectedCardId);
    if (found && isIncomeMode && found.kind === 'credit') return undefined;
    return found;
  }, [cards, selectedCardId, isCardIndependent, isIncomeMode]);

  const handleToggleCardIndependent = () => {
    setError('');
    if (cards.length === 0) {
      setIsCardIndependent(true);
      return;
    }
    if (isCardIndependent) {
      // Vazgeçildi -> pasifleşir ve önceki/varsayılan karta döner
      const restoreId =
        (lastPickedCardId && cards.some((c) => c.id === lastPickedCardId)
          ? lastPickedCardId
          : defaultCardId) ?? cards[0]?.id;
      setIsCardIndependent(false);
      setSelectedCardId(restoreId);
    } else {
      // Seçildi -> aktifleşir ve karttan düşüm kapanır
      if (selectedCardId) {
        setLastPickedCardId(selectedCardId);
      }
      setIsCardIndependent(true);
    }
  };

  const handleSelectCard = (cardId: string) => {
    setError('');
    setIsCardIndependent(false);
    setSelectedCardId(cardId);
    setLastPickedCardId(cardId);
  };

  const handleKeyPress = (key: string) => {
    setError('');
    if (key === 'back') {
      setRawAmount((prev) => prev.slice(0, -1));
      return;
    }
    if (key === ',') {
      setRawAmount((prev) => {
        if (prev.includes(',')) return prev;
        return prev.length === 0 ? '0,' : `${prev},`;
      });
      return;
    }
    setRawAmount((prev) => {
      if (prev.includes(',')) {
        const [, dec] = prev.split(',');
        if (dec && dec.length >= 2) return prev;
      }
      if (prev === '0') return key;
      if (prev.length >= 10) return prev;
      return prev + key;
    });
  };

  const handleQuickAdd = (delta: number) => {
    setError('');
    const cur = parseAmount(rawAmount || '0') ?? 0;
    const next = Math.round((cur + delta) * 100) / 100;
    setRawAmount(String(next).replace('.', ','));
  };

  const handleSave = () => {
    const parsed = parseAmount(rawAmount);
    if (!parsed || parsed <= 0) {
      setError('Lütfen 0’dan büyük bir tutar girin.');
      return;
    }

    if (isIncomeMode) {
      if (!onSaveIncome) {
        setError('Gelir ekleme bu ekranda kullanılamıyor.');
        return;
      }
      onSaveIncome({
        name: 'Gelir',
        amount: parsed,
        payDay: new Date().getDate(),
        isRecurring: false,
        isConfirmed: true,
        cardId: activeCard?.id,
        applyToCard: Boolean(activeCard),
      });
      onClose();
      return;
    }

    if (activeCard) {
      if (activeCard.kind === 'credit') {
        const avail = getCreditAvailableLimit(activeCard);
        if (parsed > avail) {
          setError(
            `${activeCard.name} kalan limiti yetersiz (${formatTRY(avail)}).`
          );
          return;
        }
      } else if (parsed > activeCard.balance) {
        setError(
          `${activeCard.name} bakiyesi yetersiz (${formatTRY(activeCard.balance)}).`
        );
        return;
      }
    }

    const isCredit = activeCard?.kind === 'credit';
    onSaveDailyExpense({
      dateKey: todayKey,
      amount: parsed,
      category: selectedCategory,
      note: selectedCategory === 'Diğer' ? 'Gider' : selectedCategory,
      cardId: activeCard?.id,
      deductFromCard: Boolean(activeCard && !isCredit),
      deductFromCredit: Boolean(activeCard && isCredit),
    });
    onClose();
  };

  const displayAmount = rawAmount.length > 0 ? rawAmount : '0';

  return (
    <AppModal visible={visible} onClose={onClose} keyboardAvoid={false}>
      <ScrollView
        bounces={false}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.wrap}
      >
        {/* Header */}
        <View style={styles.headerRow}>
          <View style={styles.flexShrink1}>
            <Text style={styles.title} numberOfLines={1}>
              {isIncomeMode ? 'Hızlı Gelir' : 'Hızlı Harcama'}
            </Text>
            <Text style={styles.subtitle} numberOfLines={1}>
              {formatDateLabel(todayKey)} · Düz "{isIncomeMode ? 'Gelir' : 'Gider'}" olarak işlenir
            </Text>
          </View>
          <Pressable
            style={({ pressed }) => [
              styles.closeBtn,
              pressed && { opacity: 0.75, transform: [{ scale: 0.94 }] },
            ]}
            onPress={onClose}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel="Kapat"
          >
            <Ionicons name="close" size={18} color={COLORS.text} />
          </Pressable>
        </View>

        {/* Gider | Gelir Geçişi */}
        {onSaveIncome ? (
          <View style={styles.modeRow}>
            <Pressable
              style={[styles.modeBtn, !isIncomeMode && styles.modeBtnExpenseActive]}
              onPress={() => {
                setError('');
                setMode('expense');
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: !isIncomeMode }}
            >
              <Ionicons
                name="arrow-down-outline"
                size={15}
                color={!isIncomeMode ? COLORS.red : COLORS.subtext}
              />
              <Text
                style={[
                  styles.modeBtnText,
                  !isIncomeMode && { color: COLORS.red, fontWeight: '700' },
                ]}
              >
                Gider
              </Text>
            </Pressable>
            <Pressable
              style={[styles.modeBtn, isIncomeMode && styles.modeBtnIncomeActive]}
              onPress={() => {
                setError('');
                setMode('income');
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: isIncomeMode }}
            >
              <Ionicons
                name="arrow-up-outline"
                size={15}
                color={isIncomeMode ? COLORS.green : COLORS.subtext}
              />
              <Text
                style={[
                  styles.modeBtnText,
                  isIncomeMode && { color: COLORS.green, fontWeight: '700' },
                ]}
              >
                Gelir
              </Text>
            </Pressable>
          </View>
        ) : null}

        {/* Canlı Bakiye & Limit Mini Bandı */}
        <View style={styles.miniBalanceStrip}>
          <View style={styles.miniBalanceItem}>
            <Text style={styles.miniBalanceLabel}>Bakiye</Text>
            <Text
              style={styles.miniBalanceVal}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
            >
              {privacyMode ? '•••• ₺' : formatTRY(totalBankBalance)}
            </Text>
          </View>
          <View style={styles.miniDivider} />
          <View style={styles.miniBalanceItem}>
            <Text style={styles.miniBalanceLabel}>Kalan Limit</Text>
            <Text
              style={[styles.miniBalanceVal, { color: COLORS.green }]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
            >
              {privacyMode ? '•••• ₺' : formatTRY(totalRemainingCreditLimit)}
            </Text>
          </View>
        </View>

        {/* Büyük Tutar Göstergesi */}
        <View style={styles.amountDisplayBox}>
          <Text
            style={[
              styles.amountBigText,
              rawAmount.length === 0 && styles.amountBigPlaceholder,
            ]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.65}
          >
            {displayAmount}
          </Text>
          <Text style={styles.amountCurrency}>₺</Text>
        </View>

        {/* Hızlı Artırma Çipleri */}
        <View style={styles.quickChipRow}>
          {[50, 100, 250, 500].map((val) => (
            <Pressable
              key={val}
              style={({ pressed }) => [
                styles.quickChip,
                pressed && { opacity: 0.75, transform: [{ scale: 0.95 }] },
              ]}
              onPress={() => handleQuickAdd(val)}
            >
              <Text style={styles.quickChipText}>+{val}</Text>
            </Pressable>
          ))}
          {rawAmount.length > 0 ? (
            <Pressable
              style={({ pressed }) => [
                styles.clearChip,
                pressed && { opacity: 0.75 },
              ]}
              onPress={() => {
                setRawAmount('');
                setError('');
              }}
              accessibilityRole="button"
              accessibilityLabel="Tutarı temizle"
            >
              <Ionicons name="refresh-outline" size={15} color={COLORS.subtext} />
            </Pressable>
          ) : null}
        </View>

        {/* Kaynak Seçici + Aç/Kapa Kart Bağımsız Butonu */}
        <View style={styles.sourceSection}>
          <View style={styles.sourceHeaderRow}>
            <Text style={styles.sourceSectionLabel} numberOfLines={1}>
              {isCardIndependent
                ? 'Karttan düşüm kapalı'
                : activeCard
                ? `Düşülecek: ${activeCard.name}`
                : 'Ödeme kaynağı'}
            </Text>
            <Pressable
              style={({ pressed }) => [
                styles.independentToggleBtn,
                isCardIndependent && styles.independentToggleBtnActive,
                pressed && { opacity: 0.82, transform: [{ scale: 0.96 }] },
              ]}
              onPress={handleToggleCardIndependent}
              accessibilityRole="switch"
              accessibilityState={{ checked: isCardIndependent }}
              accessibilityLabel="Kart bağımsız harcama"
            >
              <Ionicons
                name={isCardIndependent ? 'checkmark-circle' : 'ellipse-outline'}
                size={15}
                color={isCardIndependent ? COLORS.amber : COLORS.subtext}
              />
              <Text
                style={[
                  styles.independentToggleText,
                  isCardIndependent && styles.independentToggleTextActive,
                ]}
              >
                Kart Bağımsız
              </Text>
            </Pressable>
          </View>

          {visibleCards.length > 0 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.cardScrollRow}
            >
              {visibleCards.map((c) => {
                const active = !isCardIndependent && selectedCardId === c.id;
                const isCredit = c.kind === 'credit';
                const valText = privacyMode
                  ? '••••'
                  : formatTRY(isCredit ? getCreditAvailableLimit(c) : c.balance);
                return (
                  <Pressable
                    key={c.id}
                    style={({ pressed }) => [
                      styles.cardPill,
                      active && styles.cardPillActive,
                      isCardIndependent && styles.cardPillDimmed,
                      pressed && { opacity: 0.85 },
                    ]}
                    onPress={() => handleSelectCard(c.id)}
                  >
                    <Ionicons
                      name={isCredit ? 'card' : 'wallet-outline'}
                      size={14}
                      color={active ? COLORS.primary : COLORS.subtext}
                    />
                    <Text
                      style={[
                        styles.cardPillText,
                        active && styles.cardPillTextActive,
                      ]}
                      numberOfLines={1}
                    >
                      {c.name} · {valText}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          ) : null}
        </View>

        {/* Opsiyonel Mini Kategori Şeridi (Sadece Gider modunda) */}
        {!isIncomeMode ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.cardScrollRow}
          >
            {QUICK_CATEGORIES.map((cat) => {
              const active = selectedCategory === cat.key;
              return (
                <Pressable
                  key={cat.key}
                  style={[styles.catPill, active && styles.catPillActive]}
                  onPress={() => setSelectedCategory(cat.key)}
                >
                  <Ionicons
                    name={cat.icon}
                    size={13}
                    color={active ? COLORS.primary : COLORS.subtext}
                  />
                  <Text
                    style={[styles.catPillText, active && styles.catPillTextActive]}
                  >
                    {cat.key}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}

        {error ? <Text style={styles.errorText}>{error}</Text> : null}

        {/* Özel Liquid Glass Numpad */}
        <View style={styles.numpadGrid}>
          {NUMPAD_ROWS.map((row, rowIdx) => (
            <View key={rowIdx} style={styles.numpadRow}>
              {row.map((key) => (
                <Pressable
                  key={key}
                  style={({ pressed }) => [
                    styles.numKey,
                    pressed && styles.numKeyPressed,
                  ]}
                  onPress={() => handleKeyPress(key)}
                  accessibilityRole="button"
                  accessibilityLabel={key === 'back' ? 'Sil' : key}
                >
                  {key === 'back' ? (
                    <Ionicons name="backspace-outline" size={22} color={COLORS.text} />
                  ) : (
                    <Text style={styles.numKeyText}>{key}</Text>
                  )}
                </Pressable>
              ))}
            </View>
          ))}
        </View>

        {/* Ana Kaydet CTA */}
        <Pressable
          style={({ pressed }) => [
            styles.saveCta,
            pressed && { opacity: 0.9, transform: [{ scale: 0.985 }] },
          ]}
          onPress={handleSave}
          accessibilityRole="button"
          accessibilityLabel="Bugüne kaydet"
        >
          <Ionicons name="flash" size={17} color={COLORS.ctaText} />
          <Text style={styles.saveCtaText}>
            {isIncomeMode ? 'Bugüne Gelir Kaydet' : 'Bugüne Kaydet'}
          </Text>
        </Pressable>
      </ScrollView>
    </AppModal>
  );
}

const createStyles = (
  COLORS: ThemeColors,
  isDark: boolean,
  isCompactScreen: boolean
) =>
  StyleSheet.create({
    wrap: {
      gap: isCompactScreen ? 9 : 11,
      paddingBottom: 4,
    },
    flexShrink1: {
      flex: 1,
      minWidth: 0,
    },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10,
    },
    title: {
      ...fontWeightStyle('800'),
      color: COLORS.text,
      fontSize: 19,
      letterSpacing: -0.45,
    },
    subtitle: {
      fontFamily: FONT_FAMILY,
      color: COLORS.subtext,
      fontSize: 12,
      marginTop: 2,
    },
    closeBtn: {
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: COLORS.neutralSoft,
      borderWidth: 1,
      borderColor: COLORS.border,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    miniBalanceStrip: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: isDark ? 'rgba(255,255,255,0.055)' : COLORS.neutralSoft,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderTopColor: isDark ? 'rgba(255,255,255,0.16)' : COLORS.border,
      borderRadius: 16,
      paddingVertical: 9,
      paddingHorizontal: 12,
      ...LIQUID_GLASS_WEB,
    },
    miniBalanceItem: {
      flex: 1,
      alignItems: 'center',
      minWidth: 0,
    },
    miniDivider: {
      width: 1,
      height: 24,
      backgroundColor: COLORS.border,
    },
    miniBalanceLabel: {
      fontFamily: FONT_FAMILY,
      fontSize: 11,
      color: COLORS.subtext,
      fontWeight: '500',
    },
    miniBalanceVal: {
      fontFamily: FONT_FAMILY,
      fontSize: 14,
      color: COLORS.text,
      fontWeight: '700',
      fontVariant: ['tabular-nums'],
      marginTop: 2,
    },
    amountDisplayBox: {
      flexDirection: 'row',
      alignItems: 'baseline',
      justifyContent: 'center',
      paddingVertical: isCompactScreen ? 2 : 5,
      gap: 6,
    },
    amountBigText: {
      ...fontWeightStyle('800'),
      color: COLORS.text,
      fontSize: isCompactScreen ? 44 : 52,
      letterSpacing: -2.0,
      fontVariant: ['tabular-nums'],
    },
    amountBigPlaceholder: {
      color: isDark ? 'rgba(255,255,255,0.26)' : 'rgba(15,23,42,0.22)',
    },
    amountCurrency: {
      fontFamily: FONT_FAMILY,
      color: COLORS.subtext,
      fontSize: isCompactScreen ? 22 : 26,
      fontWeight: '600',
    },
    modeRow: {
      flexDirection: 'row',
      backgroundColor: COLORS.neutralSoft,
      borderRadius: 999,
      padding: 4,
      gap: 4,
    },
    modeBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 5,
      paddingVertical: 9,
      borderRadius: 999,
    },
    modeBtnExpenseActive: {
      backgroundColor: COLORS.redSoft,
    },
    modeBtnIncomeActive: {
      backgroundColor: COLORS.greenSoft,
    },
    modeBtnText: {
      fontFamily: FONT_FAMILY,
      fontSize: 13,
      fontWeight: '600',
      color: COLORS.subtext,
    },
    quickChipRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 7,
    },
    quickChip: {
      flex: 1,
      backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : COLORS.neutralSoft,
      borderWidth: 1,
      borderColor: COLORS.border,
      paddingVertical: 8,
      borderRadius: 999,
      alignItems: 'center',
    },
    quickChipText: {
      fontFamily: FONT_FAMILY,
      color: COLORS.text,
      fontSize: 12.5,
      fontWeight: '600',
    },
    clearChip: {
      width: 34,
      height: 34,
      borderRadius: 17,
      backgroundColor: COLORS.neutralSoft,
      borderWidth: 1,
      borderColor: COLORS.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    sourceSection: {
      gap: 8,
    },
    sourceHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
    },
    sourceSectionLabel: {
      fontFamily: FONT_FAMILY,
      fontSize: 12,
      fontWeight: '600',
      color: COLORS.subtext,
      flex: 1,
      minWidth: 0,
    },
    independentToggleBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 11,
      paddingVertical: 6,
      borderRadius: 999,
      backgroundColor: COLORS.neutralSoft,
      borderWidth: 1,
      borderColor: COLORS.border,
      flexShrink: 0,
    },
    independentToggleBtnActive: {
      backgroundColor: COLORS.amberSoft,
      borderColor: COLORS.amber,
    },
    independentToggleText: {
      fontFamily: FONT_FAMILY,
      fontSize: 12,
      fontWeight: '600',
      color: COLORS.subtext,
    },
    independentToggleTextActive: {
      color: COLORS.amber,
      fontWeight: '700',
    },
    cardScrollRow: {
      gap: 8,
      paddingVertical: 1,
    },
    cardPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : COLORS.neutralSoft,
      borderWidth: 1,
      borderColor: COLORS.border,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 999,
    },
    cardPillActive: {
      backgroundColor: COLORS.primarySoft,
      borderColor: COLORS.primary,
    },
    cardPillDimmed: {
      opacity: 0.55,
    },
    cardPillText: {
      fontFamily: FONT_FAMILY,
      color: COLORS.subtext,
      fontSize: 12,
      fontWeight: '500',
    },
    cardPillTextActive: {
      color: COLORS.primary,
      fontWeight: '700',
    },
    catPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: isDark ? 'rgba(255,255,255,0.04)' : COLORS.neutralSoft,
      borderWidth: 1,
      borderColor: COLORS.border,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 999,
    },
    catPillActive: {
      backgroundColor: COLORS.primarySoft,
      borderColor: COLORS.primary,
    },
    catPillText: {
      fontFamily: FONT_FAMILY,
      color: COLORS.subtext,
      fontSize: 11.5,
      fontWeight: '500',
    },
    catPillTextActive: {
      color: COLORS.primary,
      fontWeight: '700',
    },
    errorText: {
      fontFamily: FONT_FAMILY,
      color: COLORS.red,
      fontSize: 12,
      fontWeight: '600',
      textAlign: 'center',
    },
    numpadGrid: {
      gap: isCompactScreen ? 6 : 8,
    },
    numpadRow: {
      flexDirection: 'row',
      gap: isCompactScreen ? 6 : 8,
    },
    numKey: {
      flex: 1,
      height: isCompactScreen ? 46 : 52,
      borderRadius: 16,
      backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.68)',
      borderWidth: 1,
      borderColor: COLORS.border,
      borderTopColor: isDark ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,1)',
      alignItems: 'center',
      justifyContent: 'center',
      ...LIQUID_GLASS_WEB,
    },
    numKeyPressed: {
      backgroundColor: COLORS.primarySoft,
      borderColor: COLORS.primary,
      transform: [{ scale: 0.96 }],
    },
    numKeyText: {
      ...fontWeightStyle('700'),
      color: COLORS.text,
      fontSize: isCompactScreen ? 21 : 23,
      fontVariant: ['tabular-nums'],
    },
    saveCta: {
      marginTop: 2,
      backgroundColor: COLORS.ctaBg,
      borderRadius: 999,
      paddingVertical: isCompactScreen ? 13 : 15,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
    },
    saveCtaText: {
      fontFamily: FONT_FAMILY,
      color: COLORS.ctaText,
      fontSize: 15,
      fontWeight: '700',
      letterSpacing: -0.2,
    },
  });

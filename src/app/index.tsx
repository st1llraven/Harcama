import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import AppBackdrop from '../components/AppBackdrop';
import AppModal from '../components/AppModal';
import CardsTab, {
  AddInstallmentInput,
  getCreditAvailableLimit,
} from '../components/CardsTab';
import CheckToggle from '../components/CheckToggle';
import ExpensesTab, {
  DailyExpenseSaveInput,
  DEFAULT_LOW_BALANCE_WARNING_TRY,
  ExpenseChargeSourceType,
  IncomeSaveInput,
  SubscriptionSaveInput,
} from '../components/ExpensesTab';
import GlassSurface from '../components/GlassSurface';
import GoalsTab, { SavingsMutationInput } from '../components/GoalsTab';
import OverviewTab from '../components/OverviewTab';
import QuickNumpadModal from '../components/QuickNumpadModal';
import {
  createEmptyMonth,
  createInitialState,
  ensureMonthExists,
  hydrateAppState,
  loadAppState,
  saveAppState,
} from '../storage/budgetStorage';
import {
  FONT_FAMILY,
  fontWeightStyle,
  LIQUID_GLASS_WEB,
  ThemeColors,
  useAppTheme,
} from '../theme/styles';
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
  NotificationSettings,
  SubscriptionItem,
  SubscriptionSourceType,
  TabKey,
  ThemeMode,
} from '../types/budget';
import {
  calculateDailySpendable,
  calculateMonthMetrics,
  confirmAction,
  createId,
  formatMonthLabel,
  formatTRY,
  getCurrentMonthKey,
  getMonthSpanDiff,
  getTodayDateKey,
  isDurationActiveInMonth,
  parseAmount,
  parseDayOfMonth,
  shiftMonthKey,
} from '../utils/budgetUtils';
import {
  DEFAULT_NOTIFICATION_SETTINGS,
  syncScheduledNotifications,
} from '../utils/notificationUtils';

const LEFT_TABS: Array<{
  key: TabKey;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  activeIcon: keyof typeof Ionicons.glyphMap;
}> = [
  { key: 'overview', label: 'Ana Sayfa', icon: 'compass-outline', activeIcon: 'compass' },
  { key: 'expenses', label: 'Takvim', icon: 'calendar-outline', activeIcon: 'calendar' },
];

const RIGHT_TABS: Array<{
  key: TabKey;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  activeIcon: keyof typeof Ionicons.glyphMap;
}> = [
  { key: 'cards', label: 'Kartlar', icon: 'card-outline', activeIcon: 'card' },
  { key: 'goals', label: 'Birikim', icon: 'diamond-outline', activeIcon: 'diamond' },
];

function advanceInstallmentsForMonth(
  cardList: CardItem[],
  targetMonthKey: string
): CardItem[] {
  const currentKey = getCurrentMonthKey();
  // Gelecek aylara sadece göz atarken gerçek kart taksitlerini ilerletme
  if (targetMonthKey > currentKey) {
    return cardList;
  }

  return cardList.map((card) => {
    if (card.kind !== 'credit' || !card.installments || card.installments.length === 0) {
      return card;
    }

    let debtAdded = 0;
    const updatedInstallments = card.installments
      .map((ins) => {
        const lastProcessed =
          ins.lastProcessedMonthKey || ins.startMonthKey || targetMonthKey;
        if (targetMonthKey <= lastProcessed || ins.remainingCount <= 0) {
          return ins;
        }
        const monthsElapsed = Math.max(1, getMonthSpanDiff(lastProcessed, targetMonthKey));
        const steps = Math.min(ins.remainingCount, monthsElapsed);
        const nextRemainingCount = Math.max(0, ins.remainingCount - steps);
        const nextRemainingAmount =
          Math.round(ins.monthlyAmount * nextRemainingCount * 100) / 100;
        debtAdded += ins.monthlyAmount * steps;

        return {
          ...ins,
          remainingCount: nextRemainingCount,
          remainingAmount: nextRemainingAmount,
          lastProcessedMonthKey: targetMonthKey,
          isCurrentMonthCharged: true,
          appliedCurrentMonthDebt: ins.monthlyAmount,
          chargedAt: new Date().toISOString(),
        };
      })
      .filter((ins) => ins.remainingCount > 0 || ins.endMonthKey === targetMonthKey);

    const nextDebt = Math.round((card.balance + debtAdded) * 100) / 100;
    const currentAvail = getCreditAvailableLimit(card);
    return {
      ...card,
      balance: nextDebt,
      availableLimit:
        card.limitMode === 'manual'
          ? Math.max(0, Math.round((currentAvail - debtAdded) * 100) / 100)
          : Math.max(0, Math.round((card.limit - nextDebt) * 100) / 100),
      installments: updatedInstallments,
    };
  });
}

function deactivateExpiredDurationsForMonth(
  monthObj: MonthData,
  targetMonthKey: string
): MonthData {
  const nextIncomes = monthObj.incomes.map((inc) => {
    if (!isDurationActiveInMonth(inc, targetMonthKey)) {
      return { ...inc, isRecurring: false, remainingMonths: 0 };
    }
    return inc;
  });

  const nextSubscriptions = monthObj.subscriptions.map((sub) => {
    if (!isDurationActiveInMonth(sub, targetMonthKey)) {
      return { ...sub, isActive: false, remainingMonths: 0 };
    }
    return sub;
  });

  return {
    ...monthObj,
    incomes: nextIncomes,
    subscriptions: nextSubscriptions,
  };
}

function pushHistorySnapshot(
  prevState: AppState,
  label: string
): ActionHistoryEntry[] {
  const cleanClone: AppState = {
    months: JSON.parse(JSON.stringify(prevState.months)),
    cards: JSON.parse(JSON.stringify(prevState.cards)),
    generalSavings: prevState.generalSavings,
    savingsLogs: prevState.savingsLogs,
    goals: prevState.goals,
    lowBalanceThreshold:
      prevState.lowBalanceThreshold ?? DEFAULT_LOW_BALANCE_WARNING_TRY,
    dailySpendableConfig: prevState.dailySpendableConfig,
    lastUsedExpenseCardId: prevState.lastUsedExpenseCardId,
    lastUsedExpenseSourceType: prevState.lastUsedExpenseSourceType,
    themeMode: prevState.themeMode,
    notificationSettings: prevState.notificationSettings,
    autoCountPastNoSpendDays: prevState.autoCountPastNoSpendDays,
  };
  const entry: ActionHistoryEntry = {
    id: createId(),
    label,
    createdAt: new Date().toISOString(),
    snapshot: cleanClone,
  };
  return [entry, ...(prevState.history ?? [])].slice(0, 25);
}

function applyBankCardDelta(
  cards: CardItem[],
  cardId: string | undefined,
  delta: number
): CardItem[] {
  if (!cardId || !delta) return cards;
  return cards.map((c) => {
    if (c.id !== cardId || c.kind === 'credit') return c;
    return {
      ...c,
      balance: Math.max(0, Math.round((c.balance + delta) * 100) / 100),
    };
  });
}

function isLatestBalanceDateInCurrentMonth(
  monthObj: MonthData,
  dateKey: string
): boolean {
  const currentMonthKey = getCurrentMonthKey();
  if (monthObj.monthKey !== currentMonthKey) return false;
  const allDates = [
    ...Object.keys(monthObj.dailyBalances ?? {}),
    ...Object.keys(monthObj.cardSnapshots ?? {}),
  ];
  return !allDates.some((d) => d > dateKey);
}

function syncCardsFromBalanceRecord(
  cards: CardItem[],
  targetBankBalance: number,
  targetDebt?: number,
  targetAvailLimit?: number
): CardItem[] {
  const round2 = (n: number) => Math.round(n * 100) / 100;
  const safeBankTarget = Math.max(0, round2(targetBankBalance));
  let nextCards = cards.map((c) => ({ ...c }));

  const bankIndices = nextCards
    .map((c, idx) => (c.kind !== 'credit' ? idx : -1))
    .filter((idx) => idx >= 0);

  if (bankIndices.length === 0) {
    if (safeBankTarget > 0) {
      nextCards.push({
        id: createId(),
        name: 'Nakit / Banka',
        kind: 'debit',
        balance: safeBankTarget,
        limit: 0,
      });
    }
  } else {
    const curBankSum = bankIndices.reduce((s, idx) => s + nextCards[idx].balance, 0);
    let remainingDelta = round2(safeBankTarget - curBankSum);
    if (remainingDelta > 0) {
      const firstIdx = bankIndices[0];
      nextCards[firstIdx] = {
        ...nextCards[firstIdx],
        balance: round2(nextCards[firstIdx].balance + remainingDelta),
      };
    } else if (remainingDelta < 0) {
      let toDeduct = -remainingDelta;
      for (const idx of bankIndices) {
        if (toDeduct <= 0) break;
        const avail = Math.max(0, nextCards[idx].balance);
        const take = Math.min(avail, toDeduct);
        nextCards[idx] = {
          ...nextCards[idx],
          balance: round2(avail - take),
        };
        toDeduct = round2(toDeduct - take);
      }
    }
  }

  if (targetDebt !== undefined || targetAvailLimit !== undefined) {
    const creditIndices = nextCards
      .map((c, idx) => (c.kind === 'credit' ? idx : -1))
      .filter((idx) => idx >= 0);

    const safeDebt =
      targetDebt !== undefined ? Math.max(0, round2(targetDebt)) : undefined;
    const safeAvail =
      targetAvailLimit !== undefined
        ? Math.max(0, round2(targetAvailLimit))
        : undefined;

    if (creditIndices.length === 0) {
      if ((safeDebt ?? 0) > 0 || (safeAvail ?? 0) > 0) {
        const d = safeDebt ?? 0;
        const a = safeAvail ?? 0;
        nextCards.push({
          id: createId(),
          name: 'Kredi Kartı',
          kind: 'credit',
          balance: d,
          limit: round2(d + a),
          limitMode: 'manual',
          availableLimit: a,
          installments: [],
        });
      }
    } else {
      if (safeDebt !== undefined) {
        const curDebtSum = creditIndices.reduce((s, idx) => s + nextCards[idx].balance, 0);
        let debtDelta = round2(safeDebt - curDebtSum);
        if (debtDelta > 0) {
          const firstIdx = creditIndices[0];
          nextCards[firstIdx] = {
            ...nextCards[firstIdx],
            balance: round2(nextCards[firstIdx].balance + debtDelta),
          };
        } else if (debtDelta < 0) {
          let toReduce = -debtDelta;
          for (const idx of creditIndices) {
            if (toReduce <= 0) break;
            const cur = Math.max(0, nextCards[idx].balance);
            const sub = Math.min(cur, toReduce);
            nextCards[idx] = {
              ...nextCards[idx],
              balance: round2(cur - sub),
            };
            toReduce = round2(toReduce - sub);
          }
        }
      }

      if (safeAvail !== undefined) {
        const curAvailSum = creditIndices.reduce(
          (s, idx) => s + getCreditAvailableLimit(nextCards[idx]),
          0
        );
        let availDelta = round2(safeAvail - curAvailSum);
        if (availDelta > 0) {
          const firstIdx = creditIndices[0];
          const card = nextCards[firstIdx];
          const nextAvail = round2(getCreditAvailableLimit(card) + availDelta);
          nextCards[firstIdx] = {
            ...card,
            availableLimit: nextAvail,
            limit:
              card.limitMode === 'manual'
                ? card.limit
                : round2(card.balance + nextAvail),
          };
        } else if (availDelta < 0) {
          let toReduce = -availDelta;
          for (const idx of creditIndices) {
            if (toReduce <= 0) break;
            const card = nextCards[idx];
            const cur = getCreditAvailableLimit(card);
            const sub = Math.min(cur, toReduce);
            const nextAvail = round2(cur - sub);
            nextCards[idx] = {
              ...card,
              availableLimit: nextAvail,
              limit:
                card.limitMode === 'manual'
                  ? card.limit
                  : round2(card.balance + nextAvail),
            };
            toReduce = round2(toReduce - sub);
          }
        }
      }
    }
  }

  return nextCards;
}

export default function MainScreen() {
  const { colors: COLORS, sharedStyles, isDark, themeMode, setThemeMode } = useAppTheme();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => createStyles(COLORS, isDark), [COLORS, isDark]);
  const [appState, setAppState] = useState<AppState>(createInitialState);
  const [isLoaded, setIsLoaded] = useState(false);
  const [selectedMonthKey, setSelectedMonthKey] = useState<string>(getCurrentMonthKey);
  const [activeTab, setActiveTab] = useState<TabKey>('overview');
  const [privacyMode, setPrivacyMode] = useState(false);
  const [quickNumpadVisible, setQuickNumpadVisible] = useState(false);
  const [importVisible, setImportVisible] = useState(false);
  const [importText, setImportText] = useState('');
  const [importError, setImportError] = useState('');

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [toastCanUndo, setToastCanUndo] = useState(false);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastAnim = useRef(new Animated.Value(0)).current;
  const tabFadeAnim = useRef(new Animated.Value(1)).current;

  const [settingsVisible, setSettingsVisible] = useState(false);
  const [settingsTargetDay, setSettingsTargetDay] = useState('1');
  const [settingsThreshold, setSettingsThreshold] = useState(
    String(DEFAULT_LOW_BALANCE_WARNING_TRY)
  );
  const [settingsError, setSettingsError] = useState('');

  const showToast = (message: string, canUndo = true) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToastMessage(message);
    setToastCanUndo(canUndo);
    toastAnim.setValue(0);
    Animated.spring(toastAnim, {
      toValue: 1,
      damping: 18,
      stiffness: 240,
      mass: 0.75,
      useNativeDriver: true,
    }).start();
    toastTimerRef.current = setTimeout(() => {
      Animated.timing(toastAnim, {
        toValue: 0,
        duration: 180,
        useNativeDriver: true,
      }).start(() => {
        setToastMessage(null);
      });
    }, 3000);
  };

  useEffect(() => {
    tabFadeAnim.setValue(0);
    Animated.timing(tabFadeAnim, {
      toValue: 1,
      duration: 180,
      useNativeDriver: true,
    }).start();
  }, [activeTab, tabFadeAnim]);

  useEffect(() => {
    let active = true;
    loadAppState().then((loaded) => {
      if (!active) return;
      const currentKey = getCurrentMonthKey();
      const ensured = ensureMonthExists(loaded, currentKey);
      const advancedCards = advanceInstallmentsForMonth(ensured.cards, currentKey);
      const cleanedCurrentMonth = deactivateExpiredDurationsForMonth(
        ensured.months[currentKey],
        currentKey
      );
      if (loaded.themeMode) {
        setThemeMode(loaded.themeMode);
      }
      setAppState({
        ...ensured,
        cards: advancedCards,
        months: {
          ...ensured.months,
          [currentKey]: cleanedCurrentMonth,
        },
        lowBalanceThreshold:
          loaded.lowBalanceThreshold ?? DEFAULT_LOW_BALANCE_WARNING_TRY,
        dailySpendableConfig: loaded.dailySpendableConfig ?? { targetDay: 1 },
      });
      setIsLoaded(true);
    });
    return () => {
      active = false;
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!isLoaded) return;
    saveAppState(appState);
  }, [appState, isLoaded]);

  // A3: Abonelik / bildirim ayarları değiştiğinde bildirimleri otomatik yeniden planla
  const liveMonthKey = getCurrentMonthKey();
  const liveMonthSubscriptions = appState.months[liveMonthKey]?.subscriptions;
  useEffect(() => {
    if (!isLoaded || !appState.notificationSettings) return;
    syncScheduledNotifications(
      appState.notificationSettings,
      liveMonthSubscriptions ?? [],
      liveMonthKey
    );
  }, [isLoaded, appState.notificationSettings, liveMonthSubscriptions, liveMonthKey]);

  // A4: Bugünün günlük limit snapshot'ını işlem yapılmasa bile otomatik kaydet
  useEffect(() => {
    if (!isLoaded) return;
    const tk = getTodayDateKey();
    const mk = tk.slice(0, 7);
    const m = appState.months[mk];
    if (!m || typeof m.dailyLimitSnapshots?.[tk] === 'number') return;
    const sp = calculateDailySpendable(appState);
    if (!(sp.dailyLimit > 0)) return;
    const limitValue = Math.round(sp.dailyLimit * 100) / 100;
    setAppState((prev) => {
      const ensured = ensureMonthExists(prev, mk);
      const cm = ensured.months[mk];
      if (typeof cm.dailyLimitSnapshots?.[tk] === 'number') return prev;
      return {
        ...ensured,
        months: {
          ...ensured.months,
          [mk]: {
            ...cm,
            dailyLimitSnapshots: {
              ...(cm.dailyLimitSnapshots ?? {}),
              [tk]: limitValue,
            },
          },
        },
      };
    });
  }, [isLoaded, appState]);

  const handleChangeMonth = (delta: number) => {
    const nextKey = shiftMonthKey(selectedMonthKey, delta);
    const currentKey = getCurrentMonthKey();
    setSelectedMonthKey(nextKey);
    setAppState((prev) => {
      const ensured = ensureMonthExists(prev, nextKey);
      const advanced =
        nextKey <= currentKey
          ? advanceInstallmentsForMonth(ensured.cards, nextKey)
          : ensured.cards;
      const cleanedMonth = deactivateExpiredDurationsForMonth(
        ensured.months[nextKey],
        nextKey
      );
      return {
        ...ensured,
        cards: advanced,
        months: {
          ...ensured.months,
          [nextKey]: cleanedMonth,
        },
      };
    });
  };

  const handleJumpToday = () => {
    const currentKey = getCurrentMonthKey();
    setSelectedMonthKey(currentKey);
    setAppState((prev) => {
      const ensured = ensureMonthExists(prev, currentKey);
      const advanced = advanceInstallmentsForMonth(ensured.cards, currentKey);
      const cleanedMonth = deactivateExpiredDurationsForMonth(
        ensured.months[currentKey],
        currentKey
      );
      return {
        ...ensured,
        cards: advanced,
        months: {
          ...ensured.months,
          [currentKey]: cleanedMonth,
        },
      };
    });
  };

  const openQuickNumpad = () => {
    if (selectedMonthKey !== getCurrentMonthKey()) {
      handleJumpToday();
    }
    setQuickNumpadVisible(true);
  };

  const handleUndoLastAction = () => {
    setAppState((prev) => {
      const list = prev.history ?? [];
      if (list.length === 0) return prev;
      const [latest, ...rest] = list;
      return {
        ...latest.snapshot,
        themeMode: prev.themeMode,
        notificationSettings: prev.notificationSettings,
        history: rest,
      };
    });
    showToast('Son işlem geri alındı', false);
  };

  const openQuickSettings = () => {
    setSettingsTargetDay(String(appState.dailySpendableConfig?.targetDay ?? 1));
    setSettingsThreshold(
      String(appState.lowBalanceThreshold ?? DEFAULT_LOW_BALANCE_WARNING_TRY)
    );
    setSettingsError('');
    setSettingsVisible(true);
  };

  const buildExportJson = () =>
    JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        months: appState.months,
        cards: appState.cards,
        generalSavings: appState.generalSavings,
        savingsLogs: appState.savingsLogs,
        goals: appState.goals,
        lowBalanceThreshold: appState.lowBalanceThreshold,
        dailySpendableConfig: appState.dailySpendableConfig,
        themeMode: appState.themeMode,
        notificationSettings: appState.notificationSettings,
        autoCountPastNoSpendDays: appState.autoCountPastNoSpendDays,
        lastUsedExpenseCardId: appState.lastUsedExpenseCardId,
        lastUsedExpenseSourceType: appState.lastUsedExpenseSourceType,
      },
      null,
      2
    );

  const handleExportData = async () => {
    try {
      await Share.share({
        title: 'Harcama Bütçe Yedeği',
        message: buildExportJson(),
      });
    } catch {
      showToast('Dışa aktarma iptal edildi', false);
    }
  };

  const handleCopyBackup = async () => {
    try {
      await Clipboard.setStringAsync(buildExportJson());
      showToast('Yedek JSON panoya kopyalandı', false);
    } catch {
      showToast('Panoya kopyalanamadı', false);
    }
  };

  const handleImportData = () => {
    setImportError('');
    try {
      const parsed = JSON.parse(importText.trim());
      if (
        !parsed ||
        typeof parsed !== 'object' ||
        typeof parsed.months !== 'object' ||
        !Array.isArray(parsed.cards)
      ) {
        setImportError('Geçersiz yedek. İçinde "months" ve "cards" alanları olmalı.');
        return;
      }
      confirmAction(
        'Yedeği Geri Yükle',
        'Mevcut tüm verilerin üzerine yazılacak. Devam edilsin mi?',
        () => {
          const hydrated = hydrateAppState(parsed);
          const ensured = ensureMonthExists(hydrated, getCurrentMonthKey());
          if (hydrated.themeMode) setThemeMode(hydrated.themeMode);
          setAppState({ ...ensured, history: [] });
          setSelectedMonthKey(getCurrentMonthKey());
          setImportVisible(false);
          setSettingsVisible(false);
          setImportText('');
          showToast('Yedek başarıyla yüklendi', false);
        }
      );
    } catch {
      setImportError('JSON okunamadı. Yedeği tam olarak yapıştırdığından emin ol.');
    }
  };

  const handleResetAllData = () => {
    confirmAction(
      'Tüm Verileri Sıfırla',
      'Tüm aylar, kartlar, birikimler ve hedefler kalıcı olarak silinecek. Emin misiniz?',
      () => {
        const fresh = createInitialState();
        setAppState({
          ...fresh,
          lowBalanceThreshold: DEFAULT_LOW_BALANCE_WARNING_TRY,
          dailySpendableConfig: { targetDay: 1 },
        });
        setSelectedMonthKey(getCurrentMonthKey());
        setSettingsVisible(false);
        showToast('Tüm veriler sıfırlandı', false);
      }
    );
  };

  const handleSelectThemeMode = (nextMode: ThemeMode) => {
    setThemeMode(nextMode);
    setAppState((prev) => ({
      ...prev,
      themeMode: nextMode,
    }));
  };

  const handleSaveQuickSettings = () => {
    const parsedDay = parseDayOfMonth(settingsTargetDay);
    const parsedThreshold = parseAmount(settingsThreshold || '0');
    if (parsedDay === null) {
      setSettingsError('Hedef gün 1 ile 31 arasında olmalı.');
      return;
    }
    if (parsedThreshold === null || parsedThreshold < 0) {
      setSettingsError('Geçerli bir alt limit tutarı girin.');
      return;
    }

    const currentMonthKey = getCurrentMonthKey();
    const currentDay = new Date().getDate();
    const targetMonthKey =
      parsedDay >= currentDay ? currentMonthKey : shiftMonthKey(currentMonthKey, 1);

    setAppState((prev) => ({
      ...prev,
      lowBalanceThreshold: parsedThreshold,
      dailySpendableConfig: {
        targetDay: parsedDay,
        targetMonthKey,
      },
      history: pushHistorySnapshot(prev, 'Bütçe ayarları güncellendi'),
    }));
    setSettingsVisible(false);
    showToast('Ayarlar kaydedildi');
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

    return {
      bankSum: Math.round(bankSum * 100) / 100,
      creditDebt: Math.round(creditDebt * 100) / 100,
      remainingCreditLimit: Math.round(remainingCreditLimit * 100) / 100,
      installmentMonthlyTotal: Math.round(installmentMonthlyTotal * 100) / 100,
      activeInstallmentCount: allInst.length,
    };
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
        },
      },
    };
  };

  const syncDayRecord = (
    monthObj: MonthData,
    cardList: CardItem[],
    dateKey: string,
    balanceAmount: number,
    noteText?: string,
    overrideDebt?: number,
    overrideLimit?: number
  ): MonthData => {
    const s = summarizeCardsForDay(cardList);
    const prevBal = monthObj.dailyBalances?.[dateKey];
    const prevSnap = monthObj.cardSnapshots[dateKey];
    const finalDebt = overrideDebt ?? s.creditDebt;
    const finalLimit = overrideLimit ?? s.remainingCreditLimit;
    const finalNote = noteText ?? prevBal?.note ?? prevSnap?.note;

    const updatedMonth: MonthData = {
      ...monthObj,
      cardSnapshots: {
        ...monthObj.cardSnapshots,
        [dateKey]: {
          dateKey,
          totalBalance: balanceAmount,
          totalLimit: finalLimit,
          totalDebt: finalDebt,
          note: finalNote,
          cards: cardList.map((c) => ({
            cardId: c.id,
            name: c.name,
            balance: c.balance,
            limit: c.limit,
          })),
        },
      },
      dailyBalances: {
        ...(monthObj.dailyBalances ?? {}),
        [dateKey]: {
          amount: balanceAmount,
          creditDebt: finalDebt,
          remainingCreditLimit: finalLimit,
          note: finalNote,
        },
      },
    };

    return attachBaselineIfMissing(updatedMonth, cardList, dateKey, balanceAmount);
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
    const s = summarizeCardsForDay(cardList);
    return syncDayRecord(monthObj, cardList, targetDateKey, s.bankSum, noteText);
  };

  const refreshTodaySnapshotIfExists = (
    monthObj: MonthData,
    cardList: CardItem[]
  ): MonthData => {
    const todayKey = getTodayDateKey();
    if (!todayKey.startsWith(monthObj.monthKey)) return monthObj;
    const hasTodayRecord = Boolean(
      monthObj.dailyBalances?.[todayKey] || monthObj.cardSnapshots?.[todayKey]
    );
    if (!hasTodayRecord) return monthObj;
    const s = summarizeCardsForDay(cardList);
    return syncDayRecord(monthObj, cardList, todayKey, s.bankSum);
  };

  const saveIncome = (input: IncomeSaveInput) => {
    setAppState((prev) => {
      const nextHistory = pushHistorySnapshot(prev, `Gelir: ${input.name}`);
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

      const startMonthKey = existing?.startMonthKey || selectedMonthKey;
      const durationMonths = input.durationMonths;
      const expiresAtMonthKey =
        durationMonths && durationMonths > 0
          ? shiftMonthKey(startMonthKey, durationMonths - 1)
          : undefined;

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
        startMonthKey,
        durationMonths,
        remainingMonths: durationMonths,
        expiresAtMonthKey,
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
          [selectedMonthKey]: refreshTodaySnapshotIfExists(
            {
              ...currentMonth,
              incomes: nextIncomes,
            },
            nextCards
          ),
        },
      };
    });
    showToast(`${input.name} (${formatTRY(input.amount)}) kaydedildi`);
  };

  const toggleIncomeConfirmed = (incomeId: string) => {
    setAppState((prev) => {
      const nextHistory = pushHistorySnapshot(prev, 'Gelir yatış durumu değişti');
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
          [selectedMonthKey]: refreshTodaySnapshotIfExists(
            {
              ...currentMonth,
              incomes: nextIncomes,
            },
            nextCards
          ),
        },
      };
    });
    showToast('Gelir durumu güncellendi');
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
          [selectedMonthKey]: refreshTodaySnapshotIfExists(
            {
              ...currentMonth,
              incomes: currentMonth.incomes.filter((item) => item.id !== incomeId),
            },
            nextCards
          ),
        },
      };
    });
    showToast('Gelir silindi');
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
      const nextHistory = pushHistorySnapshot(prev, `Abonelik: ${input.name}`);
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

      const startMonthKey = existing?.startMonthKey || selectedMonthKey;
      const durationMonths = input.durationMonths;
      const expiresAtMonthKey =
        durationMonths && durationMonths > 0
          ? shiftMonthKey(startMonthKey, durationMonths - 1)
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
        startMonthKey,
        durationMonths,
        remainingMonths: durationMonths,
        expiresAtMonthKey,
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
          [selectedMonthKey]: refreshTodaySnapshotIfExists(
            {
              ...currentMonth,
              subscriptions: nextSubs,
            },
            nextCards
          ),
        },
      };
    });
    showToast(`${input.name} (${formatTRY(input.amount)}) kaydedildi`);
  };

  const toggleSubscriptionCharged = (subId: string, deductWhenCharging = false) => {
    setAppState((prev) => {
      const nextHistory = pushHistorySnapshot(prev, 'Abonelik durumu değişti');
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
          [selectedMonthKey]: refreshTodaySnapshotIfExists(
            {
              ...currentMonth,
              subscriptions: nextSubs,
            },
            deltaRes.nextCards
          ),
        },
      };
    });
    showToast('Abonelik güncellendi');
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
          [selectedMonthKey]: refreshTodaySnapshotIfExists(
            {
              ...currentMonth,
              subscriptions: currentMonth.subscriptions.filter((s) => s.id !== subId),
            },
            deltaRes.nextCards
          ),
        },
      };
    });
    showToast('Abonelik silindi');
  };

  const toggleSubscriptionPaused = (subId: string) => {
    const existingSub = activeMonth.subscriptions.find((s) => s.id === subId);
    if (!existingSub) return;
    const willBeActive = !existingSub.isActive;
    setAppState((prev) => {
      const ensured = ensureMonthExists(prev, selectedMonthKey);
      const currentMonth = ensured.months[selectedMonthKey];
      const target = currentMonth.subscriptions.find((s) => s.id === subId);
      if (!target) return prev;
      const nextHistory = pushHistorySnapshot(
        prev,
        willBeActive ? `Abonelik açıldı: ${target.name}` : `Abonelik durduruldu: ${target.name}`
      );
      return {
        ...ensured,
        history: nextHistory,
        months: {
          ...ensured.months,
          [selectedMonthKey]: {
            ...currentMonth,
            subscriptions: currentMonth.subscriptions.map((s) =>
              s.id === subId ? { ...s, isActive: willBeActive } : s
            ),
          },
        },
      };
    });
    showToast(willBeActive ? 'Abonelik tekrar açıldı' : 'Abonelik durduruldu');
  };

  const toggleNoSpendDay = (dateKey: string, dailyLimitForDay?: number) => {
    const targetMonthKey = dateKey.slice(0, 7) || selectedMonthKey;
    const prevMarked = Boolean(appState.months[targetMonthKey]?.noSpendDays?.[dateKey]);
    const willMark = !prevMarked;

    setAppState((prev) => {
      const ensured = ensureMonthExists(prev, targetMonthKey);
      const currentMonth = ensured.months[targetMonthKey];
      const nextHistory = pushHistorySnapshot(
        prev,
        willMark ? 'Harcamadım işaretlendi' : 'Harcamadım işareti kaldırıldı'
      );
      const nextNoSpend = { ...(currentMonth.noSpendDays ?? {}) };
      if (willMark) {
        nextNoSpend[dateKey] = true;
      } else {
        delete nextNoSpend[dateKey];
      }
      const nextSnapshots = { ...(currentMonth.dailyLimitSnapshots ?? {}) };
      if (
        typeof dailyLimitForDay === 'number' &&
        dailyLimitForDay > 0 &&
        typeof nextSnapshots[dateKey] !== 'number'
      ) {
        nextSnapshots[dateKey] = Math.round(dailyLimitForDay * 100) / 100;
      }
      return {
        ...ensured,
        history: nextHistory,
        months: {
          ...ensured.months,
          [targetMonthKey]: {
            ...currentMonth,
            noSpendDays: nextNoSpend,
            dailyLimitSnapshots: nextSnapshots,
          },
        },
      };
    });
    showToast(
      willMark ? 'Harcamadım olarak işaretlendi' : 'Harcamadım işareti kaldırıldı'
    );
  };

  const toggleReminderLogForDay = (
    dateKey: string,
    reminderId: string,
    reminderTitle = 'Anımsatıcı'
  ) => {
    const targetMonthKey = dateKey.slice(0, 7) || selectedMonthKey;
    const prevIds = appState.months[targetMonthKey]?.reminderLogs?.[dateKey] ?? [];
    const willAdd = !prevIds.includes(reminderId);

    setAppState((prev) => {
      const ensured = ensureMonthExists(prev, targetMonthKey);
      const currentMonth = ensured.months[targetMonthKey];
      const existingIds = currentMonth.reminderLogs?.[dateKey] ?? [];
      const nextIds = willAdd
        ? Array.from(new Set([...existingIds, reminderId]))
        : existingIds.filter((id) => id !== reminderId);
      const nextLogs = { ...(currentMonth.reminderLogs ?? {}) };
      if (nextIds.length > 0) {
        nextLogs[dateKey] = nextIds;
      } else {
        delete nextLogs[dateKey];
      }
      return {
        ...ensured,
        months: {
          ...ensured.months,
          [targetMonthKey]: {
            ...currentMonth,
            reminderLogs: nextLogs,
          },
        },
      };
    });
    showToast(
      willAdd ? `${reminderTitle} güne işlendi` : `${reminderTitle} işareti kaldırıldı`,
      false
    );
  };

  const handleSaveNotificationSettings = (next: NotificationSettings) => {
    setAppState((prev) => ({
      ...prev,
      notificationSettings: next,
    }));
  };

  const saveDailyExpense = (input: DailyExpenseSaveInput) => {
    const rememberCard = Boolean(
      input.cardId && (input.deductFromCard || input.deductFromCredit)
    );

    setAppState((prev) => {
      const targetMonthKey = input.dateKey.slice(0, 7) || selectedMonthKey;
      const nextHistory = pushHistorySnapshot(
        prev,
        `Harcama (${input.category}): ${formatTRY(input.amount)}`
      );
      const ensured = ensureMonthExists(prev, targetMonthKey);
      const currentMonth = ensured.months[targetMonthKey];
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

      const oldItem = input.itemId
        ? prevItems.find((it) => it.id === input.itemId)
        : undefined;

      const bankDeltas: Record<string, number> = {};
      if (oldItem?.appliedCardId && oldItem.appliedAmount) {
        const wasBank = ensured.cards.some(
          (c) => c.id === oldItem.appliedCardId && c.kind !== 'credit'
        );
        if (wasBank) {
          bankDeltas[oldItem.appliedCardId] =
            (bankDeltas[oldItem.appliedCardId] ?? 0) + oldItem.appliedAmount;
        }
      }

      const isDebitCharge =
        Boolean(input.deductFromCard) &&
        Boolean(input.cardId) &&
        ensured.cards.some((c) => c.id === input.cardId && c.kind !== 'credit');

      const isCreditCharge =
        Boolean(input.deductFromCredit) &&
        Boolean(input.cardId) &&
        ensured.cards.some((c) => c.id === input.cardId && c.kind === 'credit');

      const nextAppliedCardId =
        isDebitCharge || isCreditCharge ? input.cardId : undefined;
      const nextAppliedAmount = nextAppliedCardId ? input.amount : 0;

      if (isDebitCharge && nextAppliedCardId && nextAppliedAmount > 0) {
        bankDeltas[nextAppliedCardId] =
          (bankDeltas[nextAppliedCardId] ?? 0) - nextAppliedAmount;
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
        if (card.kind !== 'credit') {
          const bDelta = bankDeltas[card.id];
          if (!bDelta) return card;
          return {
            ...card,
            balance: Math.max(0, Math.round((card.balance + bDelta) * 100) / 100),
          };
        }

        let debtDelta = 0;
        let availDelta = 0;

        if (oldItem?.appliedCardId === card.id && oldItem.appliedAmount) {
          debtDelta -= oldItem.appliedAmount;
          availDelta += oldItem.appliedAmount;
        }
        if (isCreditCharge && input.cardId === card.id && input.amount > 0) {
          debtDelta += input.amount;
          availDelta -= input.amount;
        }

        if (!debtDelta && !availDelta) return card;

        const nextDebt = Math.max(
          0,
          Math.round((card.balance + debtDelta) * 100) / 100
        );
        const currentAvail = getCreditAvailableLimit(card);
        const nextAvail = Math.max(
          0,
          Math.round((currentAvail + availDelta) * 100) / 100
        );

        return {
          ...card,
          balance: nextDebt,
          availableLimit: nextAvail,
        };
      });

      const nextNoSpend = { ...(currentMonth.noSpendDays ?? {}) };
      if (nextNoSpend[input.dateKey]) {
        delete nextNoSpend[input.dateKey];
      }
      const nextDailySnapshots = { ...(currentMonth.dailyLimitSnapshots ?? {}) };
      if (
        input.dateKey === getTodayDateKey() &&
        typeof nextDailySnapshots[input.dateKey] !== 'number'
      ) {
        const preSpendable = calculateDailySpendable(ensured);
        if (preSpendable.dailyLimit > 0) {
          nextDailySnapshots[input.dateKey] = preSpendable.dailyLimit;
        }
      }

      return {
        ...ensured,
        cards: nextCards,
        history: nextHistory,
        lastUsedExpenseCardId: rememberCard
          ? input.cardId
          : ensured.lastUsedExpenseCardId,
        lastUsedExpenseSourceType: rememberCard
          ? input.sourceType
          : ensured.lastUsedExpenseSourceType,
        months: {
          ...ensured.months,
          [targetMonthKey]: refreshTodaySnapshotIfExists(
            {
              ...currentMonth,
              noSpendDays: nextNoSpend,
              dailyLimitSnapshots: nextDailySnapshots,
              dailyExpenses: {
                ...currentMonth.dailyExpenses,
                [input.dateKey]: nextEntry,
              },
            },
            nextCards
          ),
        },
      };
    });
    showToast(`${formatTRY(input.amount)} ${input.category} eklendi`);
  };

  const deleteExpenseDetail = (dateKey: string, itemId: string) => {
    setAppState((prev) => {
      const targetMonthKey = dateKey.slice(0, 7) || selectedMonthKey;
      const nextHistory = pushHistorySnapshot(prev, 'Harcama silindi');
      const ensured = ensureMonthExists(prev, targetMonthKey);
      const currentMonth = ensured.months[targetMonthKey];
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
          ? ensured.cards.map((card) => {
              if (card.id !== removed.appliedCardId) return card;
              const refund = removed.appliedAmount ?? 0;
              if (card.kind === 'credit') {
                const nextDebt = Math.max(
                  0,
                  Math.round((card.balance - refund) * 100) / 100
                );
                const currentAvail = getCreditAvailableLimit(card);
                const nextAvail = Math.round((currentAvail + refund) * 100) / 100;
                return {
                  ...card,
                  balance: nextDebt,
                  availableLimit: nextAvail,
                };
              }
              return {
                ...card,
                balance: Math.round((card.balance + refund) * 100) / 100,
              };
            })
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
          [targetMonthKey]: refreshTodaySnapshotIfExists(
            {
              ...currentMonth,
              dailyExpenses: nextExpenses,
            },
            nextCards
          ),
        },
      };
    });
    showToast('Harcama silindi');
  };

  const clearDailyExpense = (dateKey: string) => {
    setAppState((prev) => {
      const nextHistory = pushHistorySnapshot(prev, 'Günün harcamaları temizlendi');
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
        if (card.kind === 'credit') {
          const nextDebt = Math.max(
            0,
            Math.round((card.balance - addBack) * 100) / 100
          );
          const currentAvail = getCreditAvailableLimit(card);
          const nextAvail = Math.round((currentAvail + addBack) * 100) / 100;
          return {
            ...card,
            balance: nextDebt,
            availableLimit: nextAvail,
          };
        }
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
          [selectedMonthKey]: refreshTodaySnapshotIfExists(
            {
              ...currentMonth,
              dailyExpenses: nextExpenses,
            },
            nextCards
          ),
        },
      };
    });
    showToast('Günün harcamaları temizlendi');
  };

  const updateDailyBalance = (
    dateKey: string,
    entry: DailyBalanceEntry | null
  ) => {
    setAppState((prev) => {
      const nextHistory = pushHistorySnapshot(prev, 'Bakiye kaydı güncellendi');
      const ensured = ensureMonthExists(prev, selectedMonthKey);
      const currentMonth = ensured.months[selectedMonthKey];

      if (entry === null) {
        const nextBalances = { ...(currentMonth.dailyBalances ?? {}) };
        const nextSnapshots = { ...currentMonth.cardSnapshots };
        delete nextBalances[dateKey];
        delete nextSnapshots[dateKey];
        return {
          ...ensured,
          history: nextHistory,
          months: {
            ...ensured.months,
            [selectedMonthKey]: {
              ...currentMonth,
              dailyBalances: nextBalances,
              cardSnapshots: nextSnapshots,
            },
          },
        };
      }

      const shouldSyncCards = isLatestBalanceDateInCurrentMonth(currentMonth, dateKey);
      const nextCards = shouldSyncCards
        ? syncCardsFromBalanceRecord(
            ensured.cards,
            entry.amount,
            entry.creditDebt,
            entry.remainingCreditLimit
          )
        : ensured.cards;

      const nextMonth = syncDayRecord(
        currentMonth,
        nextCards,
        dateKey,
        entry.amount,
        entry.note,
        entry.creditDebt,
        entry.remainingCreditLimit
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
    showToast(entry === null ? 'Bakiye kaydı silindi' : 'Bakiye kaydı kaydedildi');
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
    showToast(adjustmentNote ?? 'Kart güncellendi');
  };

  const addCreditInstallment = (input: AddInstallmentInput) => {
    setAppState((prev) => {
      const nextHistory = pushHistorySnapshot(prev, `Taksit: ${input.title}`);
      const ensured = ensureMonthExists(prev, selectedMonthKey);
      const currentMonth = ensured.months[selectedMonthKey];

      const monthlyAmt =
        input.customMonthlyAmount && input.customMonthlyAmount > 0
          ? Math.round(input.customMonthlyAmount * 100) / 100
          : Math.round((input.totalAmount / input.installmentCount) * 100) / 100;

      const chargeAmt = input.chargeFirstInstallmentNow ? monthlyAmt : 0;
      const startMonth = selectedMonthKey;
      const endMonth = shiftMonthKey(startMonth, Math.max(0, input.installmentCount - 1));

      const newInst = {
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
      } as CardInstallmentItem;

      const nextCards = ensured.cards.map((card) => {
        if (card.id !== input.creditCardId) return card;
        const nextDebt = Math.round((card.balance + chargeAmt) * 100) / 100;
        const currentAvail = getCreditAvailableLimit(card);
        const nextAvail = Math.max(
          0,
          Math.round((currentAvail - chargeAmt) * 100) / 100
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
        `Taksit: ${input.title}`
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
    showToast(`${input.title} taksiti eklendi`);
  };

  const updateCreditInstallment = (
    creditCardId: string,
    updated: CardInstallmentItem
  ) => {
    setAppState((prev) => {
      const nextHistory = pushHistorySnapshot(prev, `Taksit güncellendi: ${updated.title}`);
      const ensured = ensureMonthExists(prev, selectedMonthKey);
      const currentMonth = ensured.months[selectedMonthKey];

      const nextCards = ensured.cards.map((card) => {
        if (card.id !== creditCardId) return card;
        return {
          ...card,
          installments: (card.installments ?? []).map((ins) =>
            ins.id === updated.id ? updated : ins
          ),
        };
      });

      const nextMonth = syncCardSnapshotToMonth(
        currentMonth,
        nextCards,
        `Taksit güncellendi: ${updated.title}`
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
    showToast(`${updated.title} taksiti güncellendi`);
  };

  const quickSyncTodayBalance = () => {
    setAppState((prev) => {
      const nextHistory = pushHistorySnapshot(prev, 'Bugünün bakiyesi işlendi');
      const ensured = ensureMonthExists(prev, selectedMonthKey);
      const currentMonth = ensured.months[selectedMonthKey];
      const nextMonth = syncCardSnapshotToMonth(
        currentMonth,
        ensured.cards,
        'Güncel bakiye işlendi'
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
    showToast('Bugünün bakiyesi takvime işlendi');
  };

  const deleteCreditInstallment = (creditCardId: string, installmentId: string) => {
    setAppState((prev) => {
      const nextHistory = pushHistorySnapshot(prev, 'Taksit silindi');
      const ensured = ensureMonthExists(prev, selectedMonthKey);
      const currentMonth = ensured.months[selectedMonthKey];

      const nextCards = ensured.cards.map((card) => {
        if (card.id !== creditCardId) return card;
        const list = card.installments ?? [];
        const target = list.find((i) => i.id === installmentId);
        if (!target) return card;

        const revertAmt = target.isCurrentMonthCharged ? target.monthlyAmount : 0;
        const nextDebt = Math.max(0, Math.round((card.balance - revertAmt) * 100) / 100);
        const currentAvail = getCreditAvailableLimit(card);
        const nextAvail = Math.round((currentAvail + revertAmt) * 100) / 100;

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
        'Taksit silindi'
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
    showToast('Taksit silindi');
  };

  const payCreditDebt = (
    creditCardId: string,
    payAmount: number,
    sourceBankCardId?: string
  ) => {
    setAppState((prev) => {
      const nextHistory = pushHistorySnapshot(
        prev,
        `Borç ödemesi: ${formatTRY(payAmount)}`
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
    showToast(`${formatTRY(payAmount)} borç ödendi`);
  };

  const saveCardSnapshot = (snapshot: DailyCardSnapshot) => {
    setAppState((prev) => {
      const nextHistory = pushHistorySnapshot(prev, 'Günlük kart kaydı');
      const ensured = ensureMonthExists(prev, selectedMonthKey);
      const currentMonth = ensured.months[selectedMonthKey];

      const shouldSyncCards = isLatestBalanceDateInCurrentMonth(
        currentMonth,
        snapshot.dateKey
      );
      const nextCards = shouldSyncCards
        ? syncCardsFromBalanceRecord(
            ensured.cards,
            snapshot.totalBalance,
            snapshot.totalDebt,
            snapshot.totalLimit
          )
        : ensured.cards;

      const nextMonth = syncDayRecord(
        currentMonth,
        nextCards,
        snapshot.dateKey,
        snapshot.totalBalance,
        snapshot.note,
        snapshot.totalDebt,
        snapshot.totalLimit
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
    showToast('Günlük kart kaydı kaydedildi');
  };

  const resetBaselineAnchor = () => {
    setAppState((prev) => {
      const nextHistory = pushHistorySnapshot(prev, 'Referans bakiye sıfırlandı');
      const ensured = ensureMonthExists(prev, selectedMonthKey);
      const currentMonth = ensured.months[selectedMonthKey];
      const m = calculateMonthMetrics(currentMonth);
      const s = summarizeCardsForDay(ensured.cards);

      const todayKey = getTodayDateKey();
      const anchorDate = todayKey.startsWith(selectedMonthKey)
        ? todayKey
        : `${selectedMonthKey}-01`;

      const synced = syncDayRecord(
        {
          ...currentMonth,
          baselineAnchor: {
            dateKey: anchorDate,
            recordedBalance: s.bankSum,
            theoreticalAtAnchor: m.remainingBalance,
          },
        },
        ensured.cards,
        anchorDate,
        s.bankSum,
        'Referans güncellendi'
      );

      return {
        ...ensured,
        history: nextHistory,
        months: {
          ...ensured.months,
          [selectedMonthKey]: synced,
        },
      };
    });
    showToast('Referans bakiye bugüne sıfırlandı');
  };

  const deleteCardSnapshot = (dateKey: string) => {
    setAppState((prev) => {
      const nextHistory = pushHistorySnapshot(prev, 'Günlük kayıt silindi');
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
    showToast('Kayıt silindi');
  };

  const changeGeneralSavings = (
    type: 'add' | 'withdraw',
    amount: number,
    note?: string,
    cardId?: string,
    linkBankCard = false
  ) => {
    setAppState((prev) => {
      const nextHistory = pushHistorySnapshot(
        prev,
        type === 'add'
          ? `Kumbaraya eklendi: ${formatTRY(amount)}`
          : `Kumbaradan çekildi: ${formatTRY(amount)}`
      );
      const nextSavings =
        type === 'add'
          ? Math.round((prev.generalSavings + amount) * 100) / 100
          : Math.max(0, Math.round((prev.generalSavings - amount) * 100) / 100);

      const usedCardId = linkBankCard ? cardId : undefined;
      const bankDelta = usedCardId ? (type === 'add' ? -amount : amount) : 0;
      const nextCards = applyBankCardDelta(prev.cards, usedCardId, bankDelta);
      const ensured = ensureMonthExists(prev, selectedMonthKey);
      const nextMonths = usedCardId
        ? {
            ...ensured.months,
            [selectedMonthKey]: syncCardSnapshotToMonth(
              ensured.months[selectedMonthKey],
              nextCards,
              type === 'add' ? 'Kumbaraya aktarım' : 'Kumbaradan çekim'
            ),
          }
        : prev.months;

      const newLog = {
        id: createId(),
        dateKey: getTodayDateKey(),
        type,
        amount,
        note,
        cardId: usedCardId,
        accountId: usedCardId,
      };
      return {
        ...prev,
        cards: nextCards,
        months: nextMonths,
        generalSavings: nextSavings,
        savingsLogs: [newLog, ...prev.savingsLogs].slice(0, 50),
        history: nextHistory,
      };
    });
    showToast(
      type === 'add'
        ? `Kumbaraya ${formatTRY(amount)} eklendi`
        : `Kumbaradan ${formatTRY(amount)} çekildi`
    );
  };

  const updateGoals = (goals: GoalItem[], cardSync?: SavingsMutationInput) => {
    setAppState((prev) => {
      const usedCardId = cardSync?.linkBankCard ? cardSync.cardId : undefined;
      const bankDelta =
        cardSync && usedCardId && cardSync.amount > 0
          ? cardSync.type === 'add'
            ? -cardSync.amount
            : cardSync.amount
          : 0;
      const nextCards = applyBankCardDelta(prev.cards, usedCardId, bankDelta);
      const ensured = ensureMonthExists(prev, selectedMonthKey);
      const nextMonths = usedCardId
        ? {
            ...ensured.months,
            [selectedMonthKey]: syncCardSnapshotToMonth(
              ensured.months[selectedMonthKey],
              nextCards,
              cardSync?.note ?? 'Birikim hedefi işlemi'
            ),
          }
        : prev.months;

      const nextLogs =
        cardSync && cardSync.amount > 0
          ? [
              {
                id: createId(),
                dateKey: getTodayDateKey(),
                type: cardSync.type,
                amount: cardSync.amount,
                note: cardSync.note,
                cardId: usedCardId,
                accountId: usedCardId,
              },
              ...prev.savingsLogs,
            ].slice(0, 50)
          : prev.savingsLogs;

      return {
        ...prev,
        cards: nextCards,
        months: nextMonths,
        goals,
        savingsLogs: nextLogs,
        history: pushHistorySnapshot(prev, 'Birikim hedefleri güncellendi'),
      };
    });
    showToast('Hedefler güncellendi');
  };

  const isLowBalance =
    totalBankBalance <
    (appState.lowBalanceThreshold ?? DEFAULT_LOW_BALANCE_WARNING_TRY);

  if (!isLoaded) {
    return (
      <SafeAreaView style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={COLORS.primary} />
      </SafeAreaView>
    );
  }

  return (
    <View style={styles.rootShell}>
      <AppBackdrop />
      <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <View style={styles.topBar}>
        <View style={styles.topBarInner}>
          <View style={styles.topLeftGroup}>
            <Pressable
              style={({ pressed }) => [
                styles.monthArrow,
                pressed && { opacity: 0.78, transform: [{ scale: 0.94 }] },
              ]}
              onPress={() => handleChangeMonth(-1)}
              accessibilityRole="button"
              accessibilityLabel="Önceki ay"
            >
              <Ionicons name="chevron-back" size={18} color={COLORS.heroText} />
            </Pressable>
            <Pressable
              style={({ pressed }) => [
                styles.monthArrow,
                privacyMode && styles.monthArrowActive,
                pressed && { opacity: 0.78, transform: [{ scale: 0.94 }] },
              ]}
              onPress={() => setPrivacyMode((v) => !v)}
              accessibilityRole="button"
              accessibilityLabel={privacyMode ? 'Tutarları göster' : 'Tutarları gizle'}
            >
              <Ionicons
                name={privacyMode ? 'eye-off-outline' : 'eye-outline'}
                size={17}
                color={privacyMode ? COLORS.primary : COLORS.heroText}
              />
            </Pressable>
          </View>

          <Pressable
            onPress={handleJumpToday}
            style={styles.monthCenter}
            accessibilityRole="button"
            accessibilityLabel="Bugünkü aya dön"
          >
            <Text
              style={styles.monthTitle}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.85}
            >
              {formatMonthLabel(selectedMonthKey)}
            </Text>
            {selectedMonthKey !== getCurrentMonthKey() ? (
              <Text style={styles.todayHint} numberOfLines={1}>
                Bugüne dönmek için dokun
              </Text>
            ) : null}
          </Pressable>

          <View style={styles.topRightGroup}>
            <Pressable
              style={({ pressed }) => [
                styles.monthArrow,
                pressed && { opacity: 0.78, transform: [{ scale: 0.94 }] },
              ]}
              onPress={openQuickSettings}
              accessibilityRole="button"
              accessibilityLabel="Bütçe ayarları"
            >
              <Ionicons name="options-outline" size={17} color={COLORS.heroText} />
              <View
                style={[
                  styles.statusDot,
                  { backgroundColor: isLowBalance ? COLORS.red : COLORS.green },
                ]}
              />
            </Pressable>
            <Pressable
              style={({ pressed }) => [
                styles.monthArrow,
                pressed && { opacity: 0.78, transform: [{ scale: 0.94 }] },
              ]}
              onPress={() => handleChangeMonth(1)}
              accessibilityRole="button"
              accessibilityLabel="Sonraki ay"
            >
              <Ionicons name="chevron-forward" size={18} color={COLORS.heroText} />
            </Pressable>
          </View>
        </View>
      </View>

      <Animated.View
        style={[
          styles.content,
          {
            opacity: tabFadeAnim,
            transform: [
              {
                translateY: tabFadeAnim.interpolate({
                  inputRange: [0, 1],
                  outputRange: [6, 0],
                }),
              },
            ],
          },
        ]}
      >
        {activeTab === 'overview' && (
          <OverviewTab
            appState={appState}
            month={activeMonth}
            cards={appState.cards}
            lowBalanceThreshold={
              appState.lowBalanceThreshold ?? DEFAULT_LOW_BALANCE_WARNING_TRY
            }
            dailySpendableConfig={appState.dailySpendableConfig}
            lastUsedExpenseCardId={appState.lastUsedExpenseCardId}
            lastUsedExpenseSourceType={appState.lastUsedExpenseSourceType}
            privacyMode={privacyMode}
            autoCountPastNoSpendDays={Boolean(appState.autoCountPastNoSpendDays)}
            onOpenQuickNumpad={openQuickNumpad}
            onOpenSettings={openQuickSettings}
            onNavigateTab={setActiveTab}
            onSaveIncome={saveIncome}
            onToggleIncomeConfirmed={toggleIncomeConfirmed}
            onDeleteIncome={deleteIncome}
            onToggleSubscriptionCharged={toggleSubscriptionCharged}
            onSaveDailyExpense={saveDailyExpense}
            onDeleteExpenseDetail={deleteExpenseDetail}
            onToggleNoSpendDay={toggleNoSpendDay}
          />
        )}
        {activeTab === 'expenses' && (
          <ExpensesTab
            month={activeMonth}
            cards={appState.cards}
            totalCardBalance={totalBankBalance}
            lastUsedExpenseCardId={appState.lastUsedExpenseCardId}
            lastUsedExpenseSourceType={appState.lastUsedExpenseSourceType}
            privacyMode={privacyMode}
            autoCountPastNoSpendDays={Boolean(appState.autoCountPastNoSpendDays)}
            customReminders={appState.notificationSettings?.customReminders ?? []}
            onSaveIncome={saveIncome}
            onToggleIncomeConfirmed={toggleIncomeConfirmed}
            onDeleteIncome={deleteIncome}
            onSaveSubscription={saveSubscription}
            onToggleSubscriptionCharged={toggleSubscriptionCharged}
            onToggleSubscriptionPaused={toggleSubscriptionPaused}
            onDeleteSubscription={deleteSubscription}
            onSaveDailyExpense={saveDailyExpense}
            onDeleteExpenseDetail={deleteExpenseDetail}
            onClearDailyExpense={clearDailyExpense}
            onUpdateDailyBalance={updateDailyBalance}
            onToggleNoSpendDay={toggleNoSpendDay}
            onToggleReminderLogForDay={toggleReminderLogForDay}
          />
        )}
        {activeTab === 'cards' && (
          <CardsTab
            month={activeMonth}
            cards={appState.cards}
            lowBalanceThreshold={
              appState.lowBalanceThreshold ?? DEFAULT_LOW_BALANCE_WARNING_TRY
            }
            privacyMode={privacyMode}
            onUpdateCards={updateCards}
            onPayCreditDebt={payCreditDebt}
            onAddInstallment={addCreditInstallment}
            onUpdateInstallment={updateCreditInstallment}
            onDeleteInstallment={deleteCreditInstallment}
            onSaveSnapshot={saveCardSnapshot}
            onResetBaseline={resetBaselineAnchor}
            onDeleteSnapshot={deleteCardSnapshot}
            onQuickSyncTodayBalance={quickSyncTodayBalance}
          />
        )}
        {activeTab === 'goals' && (
          <GoalsTab
            generalSavings={appState.generalSavings}
            savingsLogs={appState.savingsLogs}
            goals={appState.goals}
            cards={appState.cards}
            subscriptions={activeMonth.subscriptions}
            notificationSettings={
              appState.notificationSettings ?? DEFAULT_NOTIFICATION_SETTINGS
            }
            privacyMode={privacyMode}
            onChangeGeneralSavings={changeGeneralSavings}
            onUpdateGoals={updateGoals}
            onSaveNotificationSettings={handleSaveNotificationSettings}
          />
        )}
      </Animated.View>

      {toastMessage ? (
        <Animated.View
          style={[
            styles.toastWrap,
            {
              opacity: toastAnim,
              transform: [
                {
                  translateY: toastAnim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [26, 0],
                  }),
                },
                {
                  scale: toastAnim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0.95, 1],
                  }),
                },
              ],
            },
          ]}
        >
          <GlassSurface
            style={styles.toastBanner}
            intensity={58}
            tintOverlayColor={
              isDark ? 'rgba(9, 14, 28, 0.78)' : 'rgba(15, 23, 42, 0.84)'
            }
          >
            <Ionicons name="checkmark-circle" size={16} color="#86EFAC" />
            <Text style={styles.toastText} numberOfLines={1}>
              {toastMessage}
            </Text>
            {toastCanUndo && (appState.history?.length ?? 0) > 0 ? (
              <Pressable
                style={({ pressed }) => [
                  styles.toastUndoBtn,
                  pressed && { opacity: 0.8, transform: [{ scale: 0.94 }] },
                ]}
                onPress={handleUndoLastAction}
              >
                <Text style={styles.toastUndoText}>Geri Al</Text>
              </Pressable>
            ) : null}
          </GlassSurface>
        </Animated.View>
      ) : null}

      <View
        style={[styles.tabBarWrap, { bottom: Math.max(12, insets.bottom + 4) }]}
        pointerEvents="box-none"
      >
        <GlassSurface style={styles.tabBar} intensity={54}>
          {LEFT_TABS.map((tab) => {
            const isActive = activeTab === tab.key;
            const activeIconColor = isDark ? '#060912' : '#FFFFFF';
            const inactiveIconColor = isDark ? '#94A3B8' : '#475569';
            return (
              <Pressable
                key={tab.key}
                style={({ pressed }) => [
                  styles.tabItem,
                  isActive && styles.tabItemActive,
                  pressed && { opacity: 0.85, transform: [{ scale: 0.93 }] },
                ]}
                onPress={() => setActiveTab(tab.key)}
                accessibilityRole="tab"
                accessibilityState={{ selected: isActive }}
                accessibilityLabel={`${tab.label} sekmesi`}
              >
                <Ionicons
                  name={isActive ? tab.activeIcon : tab.icon}
                  size={20}
                  color={isActive ? activeIconColor : inactiveIconColor}
                />
              </Pressable>
            );
          })}

          {/* Merkezi + Hızlı Harcama Numpad Butonu */}
          <Pressable
            style={({ pressed }) => [
              styles.centerAddBtn,
              pressed && { opacity: 0.9, transform: [{ scale: 0.92 }] },
            ]}
            onPress={openQuickNumpad}
            accessibilityRole="button"
            accessibilityLabel="Hızlı harcama ekle"
          >
            <Ionicons name="add" size={26} color="#FFFFFF" />
          </Pressable>

          {RIGHT_TABS.map((tab) => {
            const isActive = activeTab === tab.key;
            const activeIconColor = isDark ? '#060912' : '#FFFFFF';
            const inactiveIconColor = isDark ? '#94A3B8' : '#475569';
            return (
              <Pressable
                key={tab.key}
                style={({ pressed }) => [
                  styles.tabItem,
                  isActive && styles.tabItemActive,
                  pressed && { opacity: 0.85, transform: [{ scale: 0.93 }] },
                ]}
                onPress={() => setActiveTab(tab.key)}
                accessibilityRole="tab"
                accessibilityState={{ selected: isActive }}
                accessibilityLabel={`${tab.label} sekmesi`}
              >
                <Ionicons
                  name={isActive ? tab.activeIcon : tab.icon}
                  size={20}
                  color={isActive ? activeIconColor : inactiveIconColor}
                />
              </Pressable>
            );
          })}
        </GlassSurface>
      </View>

      <AppModal visible={importVisible} onClose={() => setImportVisible(false)}>
        <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <Text style={sharedStyles.modalTitle}>Yedekten İçe Aktar</Text>
          <Text style={sharedStyles.rowSub}>
            Daha önce "Verileri Dışa Aktar" ile aldığın JSON yedeğini buraya yapıştır.
          </Text>
          <TextInput
            style={[sharedStyles.input, styles.importInput]}
            multiline
            placeholder='{"months": { ... }, "cards": [ ... ]}'
            placeholderTextColor={COLORS.subtext}
            value={importText}
            onChangeText={(txt) => {
              setImportError('');
              setImportText(txt);
            }}
            autoCorrect={false}
            autoCapitalize="none"
          />
          {importError ? (
            <Text style={sharedStyles.errorText}>{importError}</Text>
          ) : null}
          <View style={sharedStyles.modalActions}>
            <Pressable
              style={sharedStyles.btnSecondary}
              onPress={() => setImportVisible(false)}
            >
              <Text style={sharedStyles.btnSecondaryText}>İptal</Text>
            </Pressable>
            <Pressable style={sharedStyles.btnPrimary} onPress={handleImportData}>
              <Text style={sharedStyles.btnPrimaryText}>Yükle</Text>
            </Pressable>
          </View>
        </ScrollView>
      </AppModal>

      <QuickNumpadModal
        visible={quickNumpadVisible}
        onClose={() => setQuickNumpadVisible(false)}
        cards={appState.cards}
        lastUsedExpenseCardId={appState.lastUsedExpenseCardId}
        privacyMode={privacyMode}
        onSaveDailyExpense={saveDailyExpense}
        onSaveIncome={saveIncome}
      />

      <AppModal visible={settingsVisible} onClose={() => setSettingsVisible(false)}>
        <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <Text style={sharedStyles.modalTitle}>Bütçe & Görünüm Ayarları</Text>

          <Text style={sharedStyles.label}>Görünüm (Tema)</Text>
          <View style={styles.themeSegmentRow}>
            {(
              [
                { key: 'system', label: 'Sistem', icon: 'phone-portrait-outline' },
                { key: 'light', label: 'Açık', icon: 'sunny-outline' },
                { key: 'dark', label: 'Koyu', icon: 'moon-outline' },
              ] as Array<{
                key: ThemeMode;
                label: string;
                icon: keyof typeof Ionicons.glyphMap;
              }>
            ).map((opt) => {
              const active = themeMode === opt.key;
              return (
                <Pressable
                  key={opt.key}
                  style={({ pressed }) => [
                    styles.themeSegmentBtn,
                    active && styles.themeSegmentBtnActive,
                    pressed && { opacity: 0.85 },
                  ]}
                  onPress={() => handleSelectThemeMode(opt.key)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={`${opt.label} tema`}
                >
                  <Ionicons
                    name={opt.icon}
                    size={15}
                    color={active ? COLORS.ctaText : COLORS.subtext}
                  />
                  <Text
                    style={[
                      styles.themeSegmentText,
                      active && styles.themeSegmentTextActive,
                    ]}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={sharedStyles.label}>Hedef Güne Kadar Limit Günü (1 - 31)</Text>
          <TextInput
            style={sharedStyles.input}
            placeholder="1"
            placeholderTextColor={COLORS.subtext}
            keyboardType="number-pad"
            value={settingsTargetDay}
            onChangeText={(txt) =>
              setSettingsTargetDay(txt.replace(/[^0-9]/g, ''))
            }
          />

          <Text style={sharedStyles.label}>Alt Limit Uyarı Eşiği (₺)</Text>
          <TextInput
            style={sharedStyles.input}
            placeholder="4000"
            placeholderTextColor={COLORS.subtext}
            keyboardType="decimal-pad"
            value={settingsThreshold}
            onChangeText={(txt) =>
              setSettingsThreshold(txt.replace(/[^0-9.,]/g, ''))
            }
          />

          <View style={styles.settingToggleBox}>
            <View style={{ flex: 1, minWidth: 0, paddingRight: 10 }}>
              <Text style={styles.settingToggleTitle}>
                Geçmiş Harcamasız Günleri Otomatik Say
              </Text>
              <Text style={styles.settingToggleSub}>
                Kapalıyken yalnızca “Harcamadım” seçtiğin günler sayılır ve işaretlenir.
              </Text>
            </View>
            <CheckToggle
              variant="pill"
              value={Boolean(appState.autoCountPastNoSpendDays)}
              onValueChange={(next) =>
                setAppState((prev) => ({
                  ...prev,
                  autoCountPastNoSpendDays: next,
                }))
              }
              accessibilityLabel="Geçmiş harcamasız günleri otomatik say"
            />
          </View>

          {settingsError ? (
            <Text style={sharedStyles.errorText}>{settingsError}</Text>
          ) : null}

          <View style={sharedStyles.modalActions}>
            <Pressable
              style={sharedStyles.btnSecondary}
              onPress={() => setSettingsVisible(false)}
            >
              <Text style={sharedStyles.btnSecondaryText}>İptal</Text>
            </Pressable>
            <Pressable style={sharedStyles.btnPrimary} onPress={handleSaveQuickSettings}>
              <Text style={sharedStyles.btnPrimaryText}>Kaydet</Text>
            </Pressable>
          </View>

          <View style={styles.settingsUtilityRow}>
            <Pressable
              style={styles.utilityBtn}
              onPress={() => {
                setSettingsVisible(false);
                setActiveTab('goals');
              }}
              accessibilityRole="button"
              accessibilityLabel="Anımsatıcılar ve bildirimlere git"
            >
              <Ionicons name="notifications-outline" size={16} color={COLORS.primary} />
              <Text style={styles.utilityBtnText}>
                Anımsatıcılar & Bildirimler → Birikim
              </Text>
            </Pressable>
            <Pressable
              style={styles.utilityBtn}
              onPress={() => {
                setImportError('');
                setImportText('');
                setImportVisible(true);
              }}
              accessibilityRole="button"
              accessibilityLabel="Yedekten veri içe aktar"
            >
              <Ionicons name="download-outline" size={16} color={COLORS.primary} />
              <Text style={styles.utilityBtnText}>Verileri İçe Aktar</Text>
            </Pressable>
            <Pressable
              style={styles.utilityBtn}
              onPress={handleCopyBackup}
              accessibilityRole="button"
              accessibilityLabel="Yedeği panoya kopyala"
            >
              <Ionicons name="copy-outline" size={16} color={COLORS.primary} />
              <Text style={styles.utilityBtnText}>Yedeği Panoya Kopyala</Text>
            </Pressable>
            <Pressable
              style={styles.utilityBtn}
              onPress={handleExportData}
              accessibilityRole="button"
              accessibilityLabel="Verileri JSON olarak dışa aktar"
            >
              <Ionicons name="share-outline" size={16} color={COLORS.primary} />
              <Text style={styles.utilityBtnText}>Verileri Dışa Aktar</Text>
            </Pressable>
            <Pressable
              style={[sharedStyles.btnDangerOutline, { marginTop: 0 }]}
              onPress={handleResetAllData}
              accessibilityRole="button"
              accessibilityLabel="Tüm verileri sıfırla"
            >
              <Text style={sharedStyles.btnDangerText}>Tüm Verileri Sıfırla</Text>
            </Pressable>
          </View>
        </ScrollView>
      </AppModal>
    </SafeAreaView>
    </View>
  );
}

const createStyles = (COLORS: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.bg,
  },
  rootShell: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  container: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  topBar: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: 'transparent',
  },
  topBarInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    maxWidth: 648,
    alignSelf: 'center',
  },
  topLeftGroup: {
    width: 84,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-start',
    gap: 8,
    flexShrink: 0,
  },
  topRightGroup: {
    width: 84,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 8,
    flexShrink: 0,
  },
  monthArrow: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.heroGlass,
    borderWidth: 1,
    borderColor: COLORS.heroGlassBorder,
    borderTopColor: isDark ? 'rgba(255, 255, 255, 0.24)' : 'rgba(255, 255, 255, 0.95)',
    flexShrink: 0,
    position: 'relative',
    ...LIQUID_GLASS_WEB,
  },
  monthArrowActive: {
    backgroundColor: COLORS.primarySoft,
    borderColor: COLORS.primary,
  },
  statusDot: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  monthCenter: {
    alignItems: 'center',
    flexShrink: 1,
    minWidth: 0,
  },
  monthTitle: {
    ...fontWeightStyle('800'),
    fontSize: 17.5,
    color: COLORS.heroText,
    letterSpacing: -0.45,
  },
  todayHint: {
    ...fontWeightStyle('600'),
    fontSize: 10.5,
    color: COLORS.heroAccentText,
    marginTop: 1,
  },
  content: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  toastWrap: {
    position: 'absolute',
    left: 20,
    right: 20,
    bottom: 92,
    zIndex: 50,
    alignItems: 'center',
  },
  toastBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 999,
    maxWidth: 460,
    width: '100%',
    shadowColor: '#000',
    shadowOpacity: 0.28,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  importInput: {
    minHeight: 160,
    maxHeight: 260,
    marginTop: 12,
    textAlignVertical: 'top',
    fontSize: 12.5,
  },
  settingToggleBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 14,
    padding: 14,
    borderRadius: 16,
    backgroundColor: COLORS.neutralSoft,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  settingToggleTitle: {
    ...fontWeightStyle('600'),
    fontSize: 13.5,
    color: COLORS.text,
  },
  settingToggleSub: {
    ...fontWeightStyle('500'),
    fontSize: 11.5,
    color: COLORS.subtext,
    marginTop: 3,
  },
  settingsUtilityRow: {
    marginTop: 18,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    gap: 10,
  },
  utilityBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.primarySoft,
    borderRadius: 999,
    paddingVertical: 12,
  },
  utilityBtnText: {
    color: COLORS.primary,
    fontWeight: '600',
    fontSize: 14,
  },
  toastText: {
    flex: 1,
    minWidth: 0,
    color: '#F8FAFC',
    fontSize: 12.5,
    fontWeight: '700',
  },
  toastUndoBtn: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
    flexShrink: 0,
  },
  toastUndoText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '700',
  },
  themeSegmentRow: {
    flexDirection: 'row',
    backgroundColor: COLORS.neutralSoft,
    borderRadius: 999,
    padding: 4,
    gap: 4,
    marginBottom: 4,
  },
  themeSegmentBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 10,
    borderRadius: 999,
  },
  themeSegmentBtnActive: {
    backgroundColor: COLORS.ctaBg,
  },
  themeSegmentText: {
    fontFamily: FONT_FAMILY,
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.subtext,
  },
  themeSegmentTextActive: {
    color: COLORS.ctaText,
    fontWeight: '700',
  },
  tabBarWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 16,
    alignItems: 'center',
    zIndex: 40,
  },
  tabBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 999,
    shadowColor: isDark ? '#000000' : '#1E3A8A',
    shadowOpacity: isDark ? 0.5 : 0.16,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 10 },
    elevation: 14,
  },
  tabItem: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabItemActive: {
    backgroundColor: isDark ? '#FFFFFF' : '#0B0F19',
  },
  centerAddBtn: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#2563EB',
    borderWidth: 1.5,
    borderColor: 'rgba(147, 197, 253, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: 4,
    shadowColor: '#2563EB',
    shadowOpacity: 0.55,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 4 },
    elevation: 10,
  },
  });
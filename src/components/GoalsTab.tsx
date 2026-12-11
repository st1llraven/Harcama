import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { FONT_FAMILY, fontWeightStyle, ThemeColors, useAppTheme } from '../theme/styles';
import AppModal from './AppModal';
import CheckToggle from './CheckToggle';
import LiquidBackdrop from './LiquidBackdrop';
import RemindersSection from './RemindersSection';
import {
  CardItem,
  GoalItem,
  NotificationSettings,
  SavingsLog,
  SubscriptionItem,
} from '../types/budget';
import { DEFAULT_NOTIFICATION_SETTINGS } from '../utils/notificationUtils';
import {
  confirmAction,
  createId,
  formatDateLabel,
  formatTRY,
  parseAmount,
} from '../utils/budgetUtils';

export interface SavingsMutationInput {
  type: 'add' | 'withdraw';
  amount: number;
  note?: string;
  cardId?: string;
  linkBankCard: boolean;
  goalId?: string;
}

interface Props {
  generalSavings: number;
  savingsLogs: SavingsLog[];
  goals: GoalItem[];
  cards?: CardItem[];
  subscriptions?: SubscriptionItem[];
  notificationSettings?: NotificationSettings;
  privacyMode?: boolean;
  onChangeGeneralSavings: (
    type: 'add' | 'withdraw',
    amount: number,
    note?: string,
    cardId?: string,
    linkBankCard?: boolean
  ) => void;
  onUpdateGoals: (goals: GoalItem[], cardSync?: SavingsMutationInput) => void;
  onSaveNotificationSettings?: (next: NotificationSettings) => void;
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

export default function GoalsTab({
  generalSavings,
  savingsLogs,
  goals,
  cards = [],
  subscriptions = [],
  notificationSettings = DEFAULT_NOTIFICATION_SETTINGS,
  privacyMode = false,
  onChangeGeneralSavings,
  onUpdateGoals,
  onSaveNotificationSettings,
}: Props) {
  const { colors: COLORS, sharedStyles } = useAppTheme();
  const styles = useMemo(() => createStyles(COLORS), [COLORS]);
  const fmt = (val: number) => (privacyMode ? '•••• ₺' : formatTRY(val));
  const bankCards = cards.filter((c) => c.kind !== 'credit');
  const totalGoalSavings = goals.reduce((sum, g) => sum + g.savedAmount, 0);
  const grandTotalSavings =
    Math.round((generalSavings + totalGoalSavings) * 100) / 100;

  const getCardName = (cardId?: string) => {
    if (!cardId) return null;
    return bankCards.find((c) => c.id === cardId)?.name ?? null;
  };

  // Son hareketler çekmecesi
  const [showAllLogs, setShowAllLogs] = useState(false);

  // Genel birikim modalı
  const [vaultModalVisible, setVaultModalVisible] = useState(false);
  const [vaultType, setVaultType] = useState<'add' | 'withdraw'>('add');
  const [vaultAmount, setVaultAmount] = useState('');
  const [vaultNote, setVaultNote] = useState('');
  const [vaultLinkCard, setVaultLinkCard] = useState(bankCards.length > 0);
  const [vaultCardId, setVaultCardId] = useState<string | undefined>(
    bankCards[0]?.id
  );
  const [vaultError, setVaultError] = useState('');

  // Hedef oluştur/düzenle modalı
  const [goalModalVisible, setGoalModalVisible] = useState(false);
  const [editingGoalId, setEditingGoalId] = useState<string | null>(null);
  const [goalName, setGoalName] = useState('');
  const [goalTarget, setGoalTarget] = useState('');
  const [goalInitialSaved, setGoalInitialSaved] = useState('0');
  const [goalError, setGoalError] = useState('');

  // Hedefe para ekle/çıkar modalı
  const [allocGoal, setAllocGoal] = useState<GoalItem | null>(null);
  const [allocType, setAllocType] = useState<'add' | 'withdraw'>('add');
  const [allocAmount, setAllocAmount] = useState('');
  const [allocLinkCard, setAllocLinkCard] = useState(bankCards.length > 0);
  const [allocCardId, setAllocCardId] = useState<string | undefined>(
    bankCards[0]?.id
  );
  const [allocError, setAllocError] = useState('');

  const openVaultModal = (type: 'add' | 'withdraw') => {
    const defaultId = bankCards[0]?.id;
    setVaultType(type);
    setVaultAmount('');
    setVaultNote('');
    setVaultLinkCard(Boolean(defaultId));
    setVaultCardId(defaultId);
    setVaultError('');
    setVaultModalVisible(true);
  };

  const handleSaveVault = () => {
    const amount = parseAmount(vaultAmount);
    if (amount === null || amount <= 0) {
      setVaultError('Geçerli bir tutar girin.');
      return;
    }
    if (vaultType === 'withdraw' && amount > generalSavings) {
      setVaultError('Genel birikimden fazla çekilemez.');
      return;
    }
    if (vaultLinkCard) {
      if (!vaultCardId) {
        setVaultError('Banka kartı seçin veya bağlantıyı kapatın.');
        return;
      }
      if (vaultType === 'add') {
        const selectedCard = bankCards.find((c) => c.id === vaultCardId);
        if (selectedCard && amount > selectedCard.balance) {
          setVaultError(
            `${selectedCard.name} bakiyesi yetersiz (${formatTRY(selectedCard.balance)}).`
          );
          return;
        }
      }
    }

    onChangeGeneralSavings(
      vaultType,
      amount,
      vaultNote.trim() || undefined,
      vaultLinkCard ? vaultCardId : undefined,
      vaultLinkCard && Boolean(vaultCardId)
    );
    setVaultModalVisible(false);
  };

  const openAddGoal = () => {
    setEditingGoalId(null);
    setGoalName('');
    setGoalTarget('');
    setGoalInitialSaved('0');
    setGoalError('');
    setGoalModalVisible(true);
  };

  const openEditGoal = (goal: GoalItem) => {
    setEditingGoalId(goal.id);
    setGoalName(goal.name);
    setGoalTarget(String(goal.targetAmount));
    setGoalInitialSaved(String(goal.savedAmount));
    setGoalError('');
    setGoalModalVisible(true);
  };

  const handleSaveGoal = () => {
    const trimmed = goalName.trim();
    const targetAmount = parseAmount(goalTarget);
    const savedAmount = parseAmount(goalInitialSaved || '0');

    if (!trimmed) {
      setGoalError('Hedef adını yazın.');
      return;
    }
    if (targetAmount === null || targetAmount <= 0) {
      setGoalError('Hedef tutar sıfırdan büyük olmalı.');
      return;
    }
    if (savedAmount === null) {
      setGoalError('Geçerli bir başlangıç tutarı girin.');
      return;
    }

    if (editingGoalId) {
      onUpdateGoals(
        goals.map((g) =>
          g.id === editingGoalId
            ? { ...g, name: trimmed, targetAmount, savedAmount }
            : g
        )
      );
    } else {
      onUpdateGoals([
        ...goals,
        { id: createId(), name: trimmed, targetAmount, savedAmount },
      ]);
    }
    setGoalModalVisible(false);
  };

  const openAllocModal = (goal: GoalItem, type: 'add' | 'withdraw') => {
    const defaultId = bankCards[0]?.id;
    setAllocGoal(goal);
    setAllocType(type);
    setAllocAmount('');
    setAllocLinkCard(Boolean(defaultId));
    setAllocCardId(defaultId);
    setAllocError('');
  };

  const handleSaveAlloc = () => {
    if (!allocGoal) return;
    const amount = parseAmount(allocAmount);
    if (amount === null || amount <= 0) {
      setAllocError('Geçerli bir tutar girin.');
      return;
    }
    if (allocType === 'withdraw' && amount > allocGoal.savedAmount) {
      setAllocError('Hedefteki birikimden fazla çıkarılamaz.');
      return;
    }
    if (allocLinkCard) {
      if (!allocCardId) {
        setAllocError('Banka kartı seçin veya bağlantıyı kapatın.');
        return;
      }
      if (allocType === 'add') {
        const selectedCard = bankCards.find((c) => c.id === allocCardId);
        if (selectedCard && amount > selectedCard.balance) {
          setAllocError(
            `${selectedCard.name} bakiyesi yetersiz (${formatTRY(selectedCard.balance)}).`
          );
          return;
        }
      }
    }

    const updatedSaved =
      allocType === 'add'
        ? Math.round((allocGoal.savedAmount + amount) * 100) / 100
        : Math.max(0, Math.round((allocGoal.savedAmount - amount) * 100) / 100);

    onUpdateGoals(
      goals.map((g) => (g.id === allocGoal.id ? { ...g, savedAmount: updatedSaved } : g)),
      {
        type: allocType,
        amount,
        note: `${allocGoal.name} hedefi`,
        cardId: allocLinkCard ? allocCardId : undefined,
        linkBankCard: allocLinkCard && Boolean(allocCardId),
        goalId: allocGoal.id,
      }
    );
    setAllocGoal(null);
  };

  const handleDeleteGoal = (goal: GoalItem) => {
    confirmAction('Hedefi Sil', `"${goal.name}" silinsin mi?`, () =>
      onUpdateGoals(goals.filter((g) => g.id !== goal.id))
    );
  };

  const visibleLogs = showAllLogs ? savingsLogs.slice(0, 15) : savingsLogs.slice(0, 3);

  return (
    <ScrollView
      style={styles.pageScroll}
      contentContainerStyle={styles.pageContent}
      showsVerticalScrollIndicator={false}
    >
      {/* Seamless Liquid Glass Fade Birikim Hero */}
      <View style={styles.heroWrap}>
        <LiquidBackdrop variant="compact" />
        <View style={styles.heroInner}>
          <Text style={styles.summaryLabel} numberOfLines={1}>
            Toplam Birikim
          </Text>
          <Text
            style={styles.summaryAmount}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.72}
          >
            {fmt(grandTotalSavings)}
          </Text>
          <View style={styles.summarySubRow}>
            <View style={styles.summaryGlassPill}>
              <Text style={styles.summarySubText} numberOfLines={1}>
                Kumbara: {fmt(generalSavings)}
              </Text>
            </View>
            <View style={styles.summaryGlassPill}>
              <Text style={styles.summarySubText} numberOfLines={1}>
                Hedefler: {fmt(totalGoalSavings)}
              </Text>
            </View>
          </View>
        </View>
      </View>

      <View style={styles.bodyContainer}>
        <View style={sharedStyles.card}>
        <View style={sharedStyles.sectionHeader}>
          <View style={styles.flexShrink1}>
            <Text style={sharedStyles.sectionTitle} numberOfLines={1}>
              Genel Birikim (Kumbara)
            </Text>
            <Text style={styles.vaultBalance} numberOfLines={1}>
              {fmt(generalSavings)}
            </Text>
          </View>
          <View style={styles.vaultButtons}>
            <Pressable
              style={({ pressed }) => [
                styles.smallActionBtn,
                { backgroundColor: COLORS.greenSoft },
                pressed && { opacity: 0.8, transform: [{ scale: 0.96 }] },
              ]}
              onPress={() => openVaultModal('add')}
            >
              <Text style={[styles.smallActionText, { color: COLORS.green }]} numberOfLines={1}>
                + Ekle
              </Text>
            </Pressable>
            <Pressable
              style={({ pressed }) => [
                styles.smallActionBtn,
                { backgroundColor: COLORS.redSoft },
                pressed && { opacity: 0.8, transform: [{ scale: 0.96 }] },
              ]}
              onPress={() => openVaultModal('withdraw')}
            >
              <Text style={[styles.smallActionText, { color: COLORS.red }]} numberOfLines={1}>
                - Çıkar
              </Text>
            </Pressable>
          </View>
        </View>

        {savingsLogs.length > 0 ? (
          <View style={styles.logList}>
            <View style={styles.logHeaderRow}>
              <Text style={styles.logHeader}>Son Hareketler</Text>
              {savingsLogs.length > 3 ? (
                <Pressable onPress={() => setShowAllLogs((v) => !v)}>
                  <Text style={styles.toggleLogsText}>
                    {showAllLogs ? 'Daralt' : `Tümü (${savingsLogs.length})`}
                  </Text>
                </Pressable>
              ) : null}
            </View>
            {visibleLogs.map((log) => {
              const cardLabel = getCardName(log.cardId ?? log.accountId);
              const isAdd = log.type === 'add';
              return (
                <View key={log.id} style={styles.logRow}>
                  <View
                    style={[
                      styles.logIconCircle,
                      {
                        backgroundColor: isAdd
                          ? COLORS.greenSoft
                          : COLORS.redSoft,
                      },
                    ]}
                  >
                    <Ionicons
                      name={isAdd ? 'arrow-up-outline' : 'arrow-down-outline'}
                      size={15}
                      color={isAdd ? COLORS.green : COLORS.red}
                    />
                  </View>
                  <View style={styles.flexShrink1}>
                    <Text style={styles.logTitle} numberOfLines={1}>
                      {log.note || (isAdd ? 'Birikime aktarım' : 'Birikimden çekim')}
                    </Text>
                    <Text style={styles.logDate} numberOfLines={1}>
                      {formatDateLabel(log.dateKey)}
                      {cardLabel ? ` · ${cardLabel}` : ''}
                    </Text>
                  </View>
                  <Text
                    style={[
                      styles.logAmount,
                      { color: isAdd ? COLORS.green : COLORS.red },
                    ]}
                    numberOfLines={1}
                  >
                    {isAdd ? '+' : '-'}
                    {fmt(log.amount)}
                  </Text>
                </View>
              );
            })}
          </View>
        ) : (
          <Text style={sharedStyles.emptyText}>Henüz birikim hareketi yok.</Text>
        )}
      </View>

      <View style={sharedStyles.card}>
        <View style={sharedStyles.sectionHeader}>
          <Text style={[sharedStyles.sectionTitle, styles.flexShrink1]} numberOfLines={1}>
            Hedefler
          </Text>
          <Pressable style={sharedStyles.addButton} onPress={openAddGoal}>
            <Ionicons name="add" size={16} color={COLORS.primary} />
            <Text style={sharedStyles.addButtonText} numberOfLines={1}>
              Hedef Ekle
            </Text>
          </Pressable>
        </View>

        {goals.length === 0 ? (
          <View style={styles.inlineEmptyRow}>
            <Text style={sharedStyles.emptyText}>Henüz hedef yok.</Text>
            <Pressable style={styles.inlineActionChip} onPress={openAddGoal}>
              <Text style={styles.inlineActionChipText}>+ Hedef Ekle</Text>
            </Pressable>
          </View>
        ) : (
          goals.map((goal) => {
            const pct =
              goal.targetAmount > 0
                ? Math.min(100, Math.max(0, (goal.savedAmount / goal.targetAmount) * 100))
                : 0;
            const remaining = Math.max(0, goal.targetAmount - goal.savedAmount);
            const reached = remaining === 0 && goal.targetAmount > 0;

            return (
              <View key={goal.id} style={styles.goalCard}>
                <View style={styles.goalTopRow}>
                  <Pressable
                    style={[styles.goalTitleLeft, styles.flexShrink1]}
                    onPress={() => openEditGoal(goal)}
                  >
                    <View
                      style={[
                        styles.goalIconCircle,
                        {
                          backgroundColor: reached
                            ? COLORS.greenSoft
                            : COLORS.primarySoft,
                        },
                      ]}
                    >
                      <Ionicons
                        name={reached ? 'checkmark-circle-outline' : 'flag-outline'}
                        size={17}
                        color={reached ? COLORS.green : COLORS.primary}
                      />
                    </View>
                    <View style={styles.flexShrink1}>
                      <View style={styles.titleBadgeRow}>
                        <Text style={sharedStyles.rowTitle} numberOfLines={1}>
                          {goal.name}
                        </Text>
                        {reached ? (
                          <View style={styles.reachedBadge}>
                            <Text style={styles.reachedBadgeText}>Tamamlandı</Text>
                          </View>
                        ) : null}
                      </View>
                      <Text style={sharedStyles.rowSub} numberOfLines={1}>
                        {fmt(goal.savedAmount)} / {fmt(goal.targetAmount)} (%
                        {Math.round(pct)})
                      </Text>
                    </View>
                  </Pressable>
                  <Pressable onPress={() => handleDeleteGoal(goal)} hitSlop={8}>
                    <Ionicons name="trash-outline" size={17} color={COLORS.subtext} />
                  </Pressable>
                </View>

                <View style={styles.progressTrack}>
                  <View
                    style={[
                      styles.progressFill,
                      {
                        width: `${pct}%`,
                        backgroundColor: reached ? COLORS.green : COLORS.primary,
                      },
                    ]}
                  />
                </View>

                <View style={styles.goalBottomRow}>
                  <Text style={[styles.remainingText, styles.flexShrink1]} numberOfLines={1}>
                    {reached ? 'Hedefe ulaşıldı' : `Kalan: ${fmt(remaining)}`}
                  </Text>
                  <View style={styles.vaultButtons}>
                    <Pressable
                      style={({ pressed }) => [
                        styles.smallActionBtn,
                        { backgroundColor: COLORS.primarySoft },
                        pressed && { opacity: 0.8, transform: [{ scale: 0.96 }] },
                      ]}
                      onPress={() => openAllocModal(goal, 'add')}
                    >
                      <Text
                        style={[styles.smallActionText, { color: COLORS.primary }]}
                        numberOfLines={1}
                      >
                        + Ekle
                      </Text>
                    </Pressable>
                    <Pressable
                      style={({ pressed }) => [
                        styles.smallActionBtn,
                        { backgroundColor: COLORS.neutralSoft },
                        pressed && { opacity: 0.8, transform: [{ scale: 0.96 }] },
                      ]}
                      onPress={() => openAllocModal(goal, 'withdraw')}
                    >
                      <Text
                        style={[styles.smallActionText, { color: COLORS.text }]}
                        numberOfLines={1}
                      >
                        - Çıkar
                      </Text>
                    </Pressable>
                  </View>
                </View>
              </View>
            );
          })
        )}
      </View>

      {onSaveNotificationSettings ? (
        <RemindersSection
          subscriptions={subscriptions}
          settings={notificationSettings}
          onSaveSettings={onSaveNotificationSettings}
        />
      ) : null}
      </View>

      {/* Genel Birikim Ekle/Çıkar Modalı */}
      <AppModal
        visible={vaultModalVisible}
        onClose={() => setVaultModalVisible(false)}
      >
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={sharedStyles.modalTitle}>
                {vaultType === 'add' ? 'Kumbaraya Ekle' : 'Kumbaradan Çıkar'}
              </Text>

              <Text style={sharedStyles.label}>Tutar (₺)</Text>
              <TextInput
                style={sharedStyles.input}
                placeholder="0"
                placeholderTextColor={COLORS.subtext}
                keyboardType="decimal-pad"
                value={vaultAmount}
                onFocus={() => {
                  if (vaultAmount === '0') setVaultAmount('');
                }}
                onChangeText={(txt) =>
                  setVaultAmount((prev) => sanitizeNumericTyping(txt, prev))
                }
                autoFocus
              />

              <Text style={sharedStyles.label}>Not (Opsiyonel)</Text>
              <TextInput
                style={sharedStyles.input}
                placeholder="Kısa not"
                placeholderTextColor={COLORS.subtext}
                value={vaultNote}
                onChangeText={setVaultNote}
              />

              <View style={styles.cardSyncBox}>
                <View style={styles.cardSyncHeader}>
                  <View style={[styles.flexShrink1, { paddingRight: 10 }]}>
                    <Text style={styles.cardSyncTitle}>
                      {vaultType === 'add'
                        ? 'Banka kartından düşsün'
                        : 'Banka kartına iade edilsin'}
                    </Text>
                  </View>
                  <CheckToggle
                    variant="pill"
                    value={vaultLinkCard && bankCards.length > 0}
                    disabled={bankCards.length === 0}
                    accessibilityLabel="Banka kartı bağlantısı"
                    onValueChange={(val) => {
                      setVaultLinkCard(val);
                      if (val && !vaultCardId && bankCards.length > 0) {
                        setVaultCardId(bankCards[0].id);
                      }
                    }}
                  />
                </View>

                {vaultLinkCard && bankCards.length > 0 ? (
                  <View style={styles.cardChipsWrap}>
                    {bankCards.map((c) => {
                      const active = vaultCardId === c.id;
                      return (
                        <Pressable
                          key={c.id}
                          style={[styles.cardChip, active && styles.cardChipActive]}
                          onPress={() => setVaultCardId(c.id)}
                        >
                          <Text
                            style={[
                              styles.cardChipText,
                              active && styles.cardChipTextActive,
                            ]}
                          >
                            {c.name} ({fmt(c.balance)})
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                ) : null}
              </View>

              {vaultError ? <Text style={sharedStyles.errorText}>{vaultError}</Text> : null}

              <View style={sharedStyles.modalActions}>
                <Pressable
                  style={sharedStyles.btnSecondary}
                  onPress={() => setVaultModalVisible(false)}
                >
                  <Text style={sharedStyles.btnSecondaryText}>İptal</Text>
                </Pressable>
                <Pressable style={sharedStyles.btnPrimary} onPress={handleSaveVault}>
                  <Text style={sharedStyles.btnPrimaryText}>Kaydet</Text>
                </Pressable>
              </View>
            </ScrollView>
      </AppModal>

      {/* Hedef Oluştur/Düzenle Modalı */}
      <AppModal
        visible={goalModalVisible}
        onClose={() => setGoalModalVisible(false)}
      >
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={sharedStyles.modalTitle}>
                {editingGoalId ? 'Hedefi Düzenle' : 'Yeni Hedef'}
              </Text>

              <Text style={sharedStyles.label}>Hedef Adı</Text>
              <TextInput
                style={sharedStyles.input}
                placeholder="Örn: Kulaklık"
                placeholderTextColor={COLORS.subtext}
                value={goalName}
                onChangeText={setGoalName}
                autoFocus
              />

              <Text style={sharedStyles.label}>Hedef Tutar (₺)</Text>
              <TextInput
                style={sharedStyles.input}
                placeholder="0"
                placeholderTextColor={COLORS.subtext}
                keyboardType="decimal-pad"
                value={goalTarget}
                onFocus={() => {
                  if (goalTarget === '0') setGoalTarget('');
                }}
                onChangeText={(txt) =>
                  setGoalTarget((prev) => sanitizeNumericTyping(txt, prev))
                }
              />

              <Text style={sharedStyles.label}>Mevcut Birikim (₺)</Text>
              <TextInput
                style={sharedStyles.input}
                placeholder="0"
                placeholderTextColor={COLORS.subtext}
                keyboardType="decimal-pad"
                value={goalInitialSaved}
                onFocus={() => {
                  if (goalInitialSaved === '0') setGoalInitialSaved('');
                }}
                onChangeText={(txt) =>
                  setGoalInitialSaved((prev) => sanitizeNumericTyping(txt, prev))
                }
              />

              {goalError ? <Text style={sharedStyles.errorText}>{goalError}</Text> : null}

              <View style={sharedStyles.modalActions}>
                <Pressable
                  style={sharedStyles.btnSecondary}
                  onPress={() => setGoalModalVisible(false)}
                >
                  <Text style={sharedStyles.btnSecondaryText}>İptal</Text>
                </Pressable>
                <Pressable style={sharedStyles.btnPrimary} onPress={handleSaveGoal}>
                  <Text style={sharedStyles.btnPrimaryText}>Kaydet</Text>
                </Pressable>
              </View>
            </ScrollView>
      </AppModal>

      {/* Hedefe Para Ekle/Çıkar Modalı */}
      <AppModal
        visible={allocGoal !== null}
        onClose={() => setAllocGoal(null)}
      >
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={sharedStyles.modalTitle} numberOfLines={1}>
                {allocGoal?.name} · {allocType === 'add' ? 'Ekle' : 'Çıkar'}
              </Text>

              <Text style={sharedStyles.label}>Tutar (₺)</Text>
              <TextInput
                style={sharedStyles.input}
                placeholder="0"
                placeholderTextColor={COLORS.subtext}
                keyboardType="decimal-pad"
                value={allocAmount}
                onFocus={() => {
                  if (allocAmount === '0') setAllocAmount('');
                }}
                onChangeText={(txt) =>
                  setAllocAmount((prev) => sanitizeNumericTyping(txt, prev))
                }
                autoFocus
              />

              <View style={styles.cardSyncBox}>
                <View style={styles.cardSyncHeader}>
                  <View style={[styles.flexShrink1, { paddingRight: 10 }]}>
                    <Text style={styles.cardSyncTitle}>
                      {allocType === 'add'
                        ? 'Banka kartından düşsün'
                        : 'Banka kartına iade edilsin'}
                    </Text>
                  </View>
                  <CheckToggle
                    variant="pill"
                    value={allocLinkCard && bankCards.length > 0}
                    disabled={bankCards.length === 0}
                    accessibilityLabel="Banka kartı bağlantısı"
                    onValueChange={(val) => {
                      setAllocLinkCard(val);
                      if (val && !allocCardId && bankCards.length > 0) {
                        setAllocCardId(bankCards[0].id);
                      }
                    }}
                  />
                </View>

                {allocLinkCard && bankCards.length > 0 ? (
                  <View style={styles.cardChipsWrap}>
                    {bankCards.map((c) => {
                      const active = allocCardId === c.id;
                      return (
                        <Pressable
                          key={c.id}
                          style={[styles.cardChip, active && styles.cardChipActive]}
                          onPress={() => setAllocCardId(c.id)}
                        >
                          <Text
                            style={[
                              styles.cardChipText,
                              active && styles.cardChipTextActive,
                            ]}
                          >
                            {c.name} ({fmt(c.balance)})
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                ) : null}
              </View>

              {allocError ? <Text style={sharedStyles.errorText}>{allocError}</Text> : null}

              <View style={sharedStyles.modalActions}>
                <Pressable
                  style={sharedStyles.btnSecondary}
                  onPress={() => setAllocGoal(null)}
                >
                  <Text style={sharedStyles.btnSecondaryText}>İptal</Text>
                </Pressable>
                <Pressable style={sharedStyles.btnPrimary} onPress={handleSaveAlloc}>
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
    paddingBottom: 24,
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
    alignItems: 'center',
  },
  summaryLabel: {
    ...fontWeightStyle('700'),
    color: COLORS.heroSubtext,
    fontSize: 11,
    letterSpacing: 1.4,
    textTransform: 'uppercase',
  },
  summaryAmount: {
    ...fontWeightStyle('800'),
    color: COLORS.heroText,
    fontSize: 48,
    letterSpacing: -1.8,
    fontVariant: ['tabular-nums'],
    marginTop: 6,
  },
  summarySubRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
    marginTop: 14,
  },
  summaryGlassPill: {
    backgroundColor: COLORS.heroGlass,
    borderWidth: 1,
    borderColor: COLORS.heroGlassBorder,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
  },
  summarySubText: {
    color: COLORS.heroText,
    fontSize: 12,
    fontWeight: '600',
  },
  vaultBalance: {
    ...fontWeightStyle('800'),
    fontSize: 25,
    letterSpacing: -0.7,
    fontVariant: ['tabular-nums'],
    color: COLORS.green,
    marginTop: 4,
  },
  vaultButtons: {
    flexDirection: 'row',
    gap: 8,
    flexShrink: 0,
  },
  smallActionBtn: {
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 999,
  },
  smallActionText: {
    fontSize: 12,
    fontWeight: '600',
  },
  logList: {
    marginTop: 10,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
  },
  logHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  logHeader: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.subtext,
  },
  toggleLogsText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.primary,
  },
  logRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 7,
  },
  logIconCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  logTitle: {
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.text,
  },
  logDate: {
    fontSize: 11.5,
    color: COLORS.subtext,
    marginTop: 1,
  },
  logAmount: {
    fontSize: 13.5,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    flexShrink: 0,
  },
  goalCard: {
    paddingTop: 14,
    marginTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
  },
  goalTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  goalTitleLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingRight: 8,
  },
  goalIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
    flexShrink: 0,
  },
  titleBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  reachedBadge: {
    backgroundColor: COLORS.greenSoft,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  reachedBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.green,
  },
  progressTrack: {
    height: 6,
    backgroundColor: COLORS.neutralSoft,
    borderRadius: 999,
    overflow: 'hidden',
    marginVertical: 11,
  },
  progressFill: {
    height: '100%',
    borderRadius: 999,
  },
  goalBottomRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  remainingText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.subtext,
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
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
import { GoalItem, SavingsLog } from '../types/budget';
import {
    confirmAction,
    createId,
    formatDateLabel,
    formatTRY,
    parseAmount
} from '../utils/budgetUtils';

interface Props {
  generalSavings: number;
  savingsLogs: SavingsLog[];
  goals: GoalItem[];
  onChangeGeneralSavings: (type: 'add' | 'withdraw', amount: number, note?: string) => void;
  onUpdateGoals: (goals: GoalItem[]) => void;
}

export default function GoalsTab({
  generalSavings,
  savingsLogs,
  goals,
  onChangeGeneralSavings,
  onUpdateGoals,
}: Props) {
  const totalGoalSavings = goals.reduce((sum, g) => sum + g.savedAmount, 0);
  const grandTotalSavings = generalSavings + totalGoalSavings;

  // Genel birikim modalı
  const [vaultModalVisible, setVaultModalVisible] = useState(false);
  const [vaultType, setVaultType] = useState<'add' | 'withdraw'>('add');
  const [vaultAmount, setVaultAmount] = useState('');
  const [vaultNote, setVaultNote] = useState('');
  const [vaultError, setVaultError] = useState('');

  // Öğe hedefi oluştur/düzenle modalı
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
  const [allocError, setAllocError] = useState('');

  const openVaultModal = (type: 'add' | 'withdraw') => {
    setVaultType(type);
    setVaultAmount('');
    setVaultNote('');
    setVaultError('');
    setVaultModalVisible(true);
  };

  const handleSaveVault = () => {
    const amount = parseAmount(vaultAmount);
    if (amount === null || amount <= 0) {
      setVaultError('Sıfırdan büyük geçerli bir tutar girin.');
      return;
    }
    if (vaultType === 'withdraw' && amount > generalSavings) {
      setVaultError('Mevcut genel birikiminden fazla tutar çıkaramazsın.');
      return;
    }
    onChangeGeneralSavings(vaultType, amount, vaultNote.trim() || undefined);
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
      setGoalError('Alınacak öğe veya hedef adını yazın.');
      return;
    }
    if (targetAmount === null || targetAmount <= 0) {
      setGoalError('Hedef tutar sıfırdan büyük olmalı.');
      return;
    }
    if (savedAmount === null) {
      setGoalError('Başlangıç birikimi geçerli bir sayı olmalı.');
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
    setAllocGoal(goal);
    setAllocType(type);
    setAllocAmount('');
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
      setAllocError('Bu hedefte biriken tutardan fazlasını çıkaramazsın.');
      return;
    }

    const updatedSaved =
      allocType === 'add'
        ? Math.round((allocGoal.savedAmount + amount) * 100) / 100
        : Math.round((allocGoal.savedAmount - amount) * 100) / 100;

    onUpdateGoals(
      goals.map((g) => (g.id === allocGoal.id ? { ...g, savedAmount: updatedSaved } : g))
    );
    setAllocGoal(null);
  };

  const handleDeleteGoal = (goal: GoalItem) => {
    confirmAction('Hedefi Sil', `"${goal.name}" hedefini silmek istiyor musun?`, () =>
      onUpdateGoals(goals.filter((g) => g.id !== goal.id))
    );
  };

  return (
    <ScrollView contentContainerStyle={sharedStyles.scrollContent}>
      {/* Toplam Birikim Özeti */}
      <View style={styles.summaryBanner}>
        <Text style={styles.summaryLabel}>Toplam Birikimin (Genel + Hedefler)</Text>
        <Text style={styles.summaryAmount}>{formatTRY(grandTotalSavings)}</Text>
        <View style={styles.summarySubRow}>
          <Text style={styles.summarySubText}>Genel: {formatTRY(generalSavings)}</Text>
          <Text style={styles.summarySubText}>Hedefler: {formatTRY(totalGoalSavings)}</Text>
        </View>
      </View>

      {/* Genel Birikim / Kenara Konan Para */}
      <View style={sharedStyles.card}>
        <View style={sharedStyles.sectionHeader}>
          <View>
            <Text style={sharedStyles.sectionTitle}>Genel Birikim (Kumbara)</Text>
            <Text style={styles.vaultBalance}>{formatTRY(generalSavings)}</Text>
          </View>
          <View style={styles.vaultButtons}>
            <Pressable
              style={[styles.smallActionBtn, { backgroundColor: COLORS.greenSoft }]}
              onPress={() => openVaultModal('add')}
            >
              <Text style={[styles.smallActionText, { color: COLORS.green }]}>+ Ekle</Text>
            </Pressable>
            <Pressable
              style={[styles.smallActionBtn, { backgroundColor: COLORS.redSoft }]}
              onPress={() => openVaultModal('withdraw')}
            >
              <Text style={[styles.smallActionText, { color: COLORS.red }]}>- Çıkar</Text>
            </Pressable>
          </View>
        </View>

        {savingsLogs.length > 0 ? (
          <View style={styles.logList}>
            <Text style={styles.logHeader}>Son Hareketler</Text>
            {savingsLogs.slice(0, 5).map((log) => (
              <View key={log.id} style={styles.logRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.logDate}>
                    {formatDateLabel(log.dateKey)}
                    {log.note ? ` • ${log.note}` : ''}
                  </Text>
                </View>
                <Text
                  style={[
                    styles.logAmount,
                    { color: log.type === 'add' ? COLORS.green : COLORS.red },
                  ]}
                >
                  {log.type === 'add' ? '+' : '-'}
                  {formatTRY(log.amount)}
                </Text>
              </View>
            ))}
          </View>
        ) : (
          <Text style={sharedStyles.emptyText}>
            Belirli bir öğeye bağlı olmadan kenara ayırdığın parayı buradan takip edebilirsin.
          </Text>
        )}
      </View>

      {/* Alınacak Öğe Hedefleri */}
      <View style={sharedStyles.card}>
        <View style={sharedStyles.sectionHeader}>
          <Text style={sharedStyles.sectionTitle}>Alınacak Öğe Hedefleri</Text>
          <Pressable style={sharedStyles.addButton} onPress={openAddGoal}>
            <Ionicons name="add" size={16} color={COLORS.primary} />
            <Text style={sharedStyles.addButtonText}>Hedef Ekle</Text>
          </Pressable>
        </View>

        {goals.length === 0 ? (
          <Text style={sharedStyles.emptyText}>
            Henüz bir öğe hedefi eklenmedi. Almak istediğin ürün için hedef oluştur.
          </Text>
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
                  <Pressable style={{ flex: 1 }} onPress={() => openEditGoal(goal)}>
                    <Text style={sharedStyles.rowTitle}>{goal.name}</Text>
                    <Text style={sharedStyles.rowSub}>
                      {formatTRY(goal.savedAmount)} / {formatTRY(goal.targetAmount)} (%{Math.round(pct)})
                    </Text>
                  </Pressable>
                  <Pressable onPress={() => handleDeleteGoal(goal)} hitSlop={8}>
                    <Ionicons name="trash-outline" size={18} color={COLORS.red} />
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
                  <Text style={styles.remainingText}>
                    {reached ? 'Hedef tamamlandı!' : `Kalan: ${formatTRY(remaining)}`}
                  </Text>
                  <View style={styles.vaultButtons}>
                    <Pressable
                      style={[styles.smallActionBtn, { backgroundColor: COLORS.primarySoft }]}
                      onPress={() => openAllocModal(goal, 'add')}
                    >
                      <Text style={[styles.smallActionText, { color: COLORS.primary }]}>
                        + Ekle
                      </Text>
                    </Pressable>
                    <Pressable
                      style={[styles.smallActionBtn, { backgroundColor: COLORS.neutralSoft }]}
                      onPress={() => openAllocModal(goal, 'withdraw')}
                    >
                      <Text style={[styles.smallActionText, { color: COLORS.text }]}>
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

      {/* Genel Birikim Ekle/Çıkar Modalı */}
      <Modal visible={vaultModalVisible} transparent animationType="slide">
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={sharedStyles.modalOverlay}
        >
          <View style={sharedStyles.modalSheet}>
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={sharedStyles.modalTitle}>
                {vaultType === 'add' ? 'Birikime Para Ekle' : 'Birikimden Para Çıkar'}
              </Text>

              <Text style={sharedStyles.label}>Tutar (₺)</Text>
              <TextInput
                style={sharedStyles.input}
                placeholder="Örn: 500"
                placeholderTextColor={COLORS.subtext}
                keyboardType="decimal-pad"
                value={vaultAmount}
                onChangeText={setVaultAmount}
                autoFocus
              />

              <Text style={sharedStyles.label}>Not (Opsiyonel)</Text>
              <TextInput
                style={sharedStyles.input}
                placeholder="Örn: Haftalık artan para"
                placeholderTextColor={COLORS.subtext}
                value={vaultNote}
                onChangeText={setVaultNote}
              />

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
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Öğe Hedefi Oluştur/Düzenle Modalı */}
      <Modal visible={goalModalVisible} transparent animationType="slide">
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={sharedStyles.modalOverlay}
        >
          <View style={sharedStyles.modalSheet}>
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={sharedStyles.modalTitle}>
                {editingGoalId ? 'Hedefi Düzenle' : 'Yeni Öğe Hedefi'}
              </Text>

              <Text style={sharedStyles.label}>Alınacak Öğe Adı</Text>
              <TextInput
                style={sharedStyles.input}
                placeholder="Örn: Kulaklık, Klavye, Tatil"
                placeholderTextColor={COLORS.subtext}
                value={goalName}
                onChangeText={setGoalName}
              />

              <Text style={sharedStyles.label}>Hedef Tutar (₺)</Text>
              <TextInput
                style={sharedStyles.input}
                placeholder="Örn: 4500"
                placeholderTextColor={COLORS.subtext}
                keyboardType="decimal-pad"
                value={goalTarget}
                onChangeText={setGoalTarget}
              />

              <Text style={sharedStyles.label}>Şu Ana Kadar Kenara Konan (₺)</Text>
              <TextInput
                style={sharedStyles.input}
                placeholder="Örn: 0"
                placeholderTextColor={COLORS.subtext}
                keyboardType="decimal-pad"
                value={goalInitialSaved}
                onChangeText={setGoalInitialSaved}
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
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Hedefe Para Ekle/Çıkar Modalı */}
      <Modal visible={allocGoal !== null} transparent animationType="slide">
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={sharedStyles.modalOverlay}
        >
          <View style={sharedStyles.modalSheet}>
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={sharedStyles.modalTitle}>
                {allocGoal?.name} — {allocType === 'add' ? 'Para Ekle' : 'Para Çıkar'}
              </Text>

              <Text style={sharedStyles.label}>Tutar (₺)</Text>
              <TextInput
                style={sharedStyles.input}
                placeholder="Örn: 250"
                placeholderTextColor={COLORS.subtext}
                keyboardType="decimal-pad"
                value={allocAmount}
                onChangeText={setAllocAmount}
                autoFocus
              />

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
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  summaryBanner: {
    backgroundColor: '#0F766E',
    borderRadius: 18,
    padding: 18,
  },
  summaryLabel: {
    color: '#CCFBF1',
    fontSize: 13,
    fontWeight: '500',
  },
  summaryAmount: {
    color: '#FFFFFF',
    fontSize: 28,
    fontWeight: '800',
    marginTop: 4,
  },
  summarySubRow: {
    flexDirection: 'row',
    gap: 16,
    marginTop: 10,
  },
  summarySubText: {
    color: '#99F6E4',
    fontSize: 12,
    fontWeight: '600',
  },
  vaultBalance: {
    fontSize: 20,
    fontWeight: '800',
    color: COLORS.green,
    marginTop: 4,
  },
  vaultButtons: {
    flexDirection: 'row',
    gap: 8,
  },
  smallActionBtn: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 10,
  },
  smallActionText: {
    fontSize: 12,
    fontWeight: '700',
  },
  logList: {
    marginTop: 8,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  logHeader: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.subtext,
    marginBottom: 6,
  },
  logRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 5,
  },
  logDate: {
    fontSize: 12,
    color: COLORS.text,
  },
  logAmount: {
    fontSize: 13,
    fontWeight: '700',
  },
  goalCard: {
    paddingTop: 12,
    marginTop: 10,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  goalTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  progressTrack: {
    height: 8,
    backgroundColor: COLORS.neutralSoft,
    borderRadius: 999,
    overflow: 'hidden',
    marginVertical: 10,
  },
  progressFill: {
    height: '100%',
    borderRadius: 999,
  },
  goalBottomRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  remainingText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.subtext,
  },
});
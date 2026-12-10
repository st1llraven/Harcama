export interface IncomeItem {
  id: string;
  name: string;
  amount: number;
  payDay: number; // 1 - 31
  isRecurring: boolean; // true: Aylık düzenli, false: Tek seferlik
  isConfirmed: boolean; // Düzenli gelirde o ay yatışı onaylandı mı?
  confirmedAt?: string; // ISO zaman damgası
  cardId?: string; // Hedef banka kartı
  appliedCardId?: string; // Bakiyesine gerçekten yansıtıldığı banka kartı
  appliedAmount?: number; // Bakiyesine yansıtılan tutar
  startMonthKey?: string; // YYYY-MM (mühlet başlangıç ayı)
  durationMonths?: number; // Mühlet: kaç ay aktif kalacağı (tanımsız/0 = süresiz)
  remainingMonths?: number; // Seçili aya göre kalan ay sayısı
  expiresAtMonthKey?: string; // YYYY-MM (son aktif ay)
}

export type SubscriptionSourceType = 'none' | 'debit' | 'credit';
export type SubscriptionPaymentTiming = 'on_due_date' | 'paid_now';

export interface SubscriptionItem {
  id: string;
  name: string;
  amount: number;
  billingDay: number; // 1 - 31
  isActive: boolean;
  isCharged: boolean; // O ay çekildi / ödendi mi?
  chargedAt?: string; // ISO zaman damgası
  paymentTiming?: SubscriptionPaymentTiming; // 'on_due_date': Tarihinde çekildi, 'paid_now': Yeni ödedim
  sourceType?: SubscriptionSourceType; // 'none' | 'debit' | 'credit'
  cardId?: string; // Seçilen banka veya kredi kartı ID'si
  appliedSourceType?: SubscriptionSourceType;
  appliedCardId?: string;
  appliedAmount?: number;
  startMonthKey?: string; // YYYY-MM (mühlet başlangıç ayı)
  durationMonths?: number; // Mühlet: kaç ay aktif kalacağı (tanımsız/0 = süresiz)
  remainingMonths?: number; // Seçili aya göre kalan ay sayısı
  expiresAtMonthKey?: string; // YYYY-MM (son aktif ay)
}

export type ExpenseCategoryType =
  | 'Yemek'
  | 'Market'
  | 'Ulaşım'
  | 'Alışveriş'
  | 'Faturalar'
  | 'Eğlence'
  | 'Sağlık'
  | 'Diğer';

export interface ExpenseDetailItem {
  id: string;
  amount: number;
  category?: ExpenseCategoryType;
  note?: string;
  cardId?: string;
  appliedCardId?: string;
  appliedAmount?: number;
  createdAt?: string; // ISO zaman damgası
}

export interface DailyExpenseEntry {
  amount: number;
  note?: string;
  cardId?: string;
  appliedCardId?: string;
  appliedAmount?: number;
  items?: ExpenseDetailItem[];
}

export interface DailyBalanceEntry {
  amount: number;
  note?: string;
  autoNote?: string;
  creditDebt?: number;
  remainingCreditLimit?: number;
  installmentMonthlyTotal?: number;
  activeInstallmentCount?: number;
}

export type CardKind = 'debit' | 'credit';
export type CreditLimitMode = 'auto' | 'manual';

export interface CardInstallmentItem {
  id: string;
  title: string;
  totalAmount: number;
  installmentCount: number; // Toplam taksit adedi
  remainingCount: number; // Kalan taksit adedi
  monthlyAmount: number; // Aylık taksit tutarı
  remainingAmount: number; // Kalan toplam taksit tutarı
  billingDay: number; // 1 - 31
  startMonthKey?: string; // YYYY-MM
  endMonthKey?: string; // YYYY-MM (taksitin biteceği ay)
  lastProcessedMonthKey?: string; // YYYY-MM
  isCurrentMonthCharged: boolean;
  chargedAt?: string; // ISO zaman damgası
  appliedLimitBlock: number; // Kart limitinden bloke edilen tutar
  appliedCurrentMonthDebt: number; // Bu ay borca/limite yansıtılan tutar
}

export interface CardItem {
  id: string;
  name: string;
  kind: CardKind; // 'debit': Banka/Nakit, 'credit': Kredi Kartı
  balance: number; // Banka kartında bakiye; kredi kartında güncel borç
  paidDebtTotal?: number; // Kredi kartında şimdiye kadar ödenen borç toplamı
  limit: number; // Kredi kartında toplam limit
  limitMode?: CreditLimitMode; // 'auto': Otomatik hesapla, 'manual': Ayrı ayrı gir
  availableLimit?: number; // Kredi kartında kalan limit
  installments?: CardInstallmentItem[]; // Kredi kartı taksitleri
}

export interface CardSnapshotEntry {
  cardId: string;
  name: string;
  balance: number;
  limit: number;
}

export interface DailyCardSnapshot {
  dateKey: string; // YYYY-MM-DD
  totalBalance: number;
  totalLimit: number;
  totalDebt?: number;
  paidDebtTotal?: number;
  installmentMonthlyTotal?: number;
  activeInstallmentCount?: number;
  note?: string;
  cards: CardSnapshotEntry[];
}

export interface BaselineAnchor {
  dateKey: string; // İlk kalan para / başlangıç kaydının tarihi
  recordedBalance: number; // O gün kaydedilen gerçek bakiye
  theoreticalAtAnchor: number; // O günkü teorik kalan bütçe
}

export interface MonthData {
  monthKey: string; // YYYY-MM
  incomes: IncomeItem[];
  subscriptions: SubscriptionItem[];
  dailyExpenses: Record<string, DailyExpenseEntry>; // key: YYYY-MM-DD
  dailyBalances: Record<string, DailyBalanceEntry>; // key: YYYY-MM-DD
  cardSnapshots: Record<string, DailyCardSnapshot>; // key: YYYY-MM-DD
  paidDebtAmount?: number; // O ay kredi kartlarına ödenen borç tutarı
  baselineAnchor?: BaselineAnchor;
}

export interface SavingsLog {
  id: string;
  dateKey: string;
  type: 'add' | 'withdraw';
  amount: number;
  note?: string;
  cardId?: string; // Seçili banka kartı (opsiyonel; verilmezse karttan bağımsız)
  accountId?: string;
}

export interface GoalItem {
  id: string;
  name: string;
  targetAmount: number;
  savedAmount: number;
}

export interface ActionHistoryEntry {
  id: string;
  label: string;
  createdAt: string;
  snapshot: AppState;
}

export interface DailySpendableConfig {
  targetDay: number; // 1 - 31 (gelecek ayda seçilebilen hedef gün)
  targetMonthKey?: string; // YYYY-MM
}

export type ThemeMode = 'system' | 'light' | 'dark';

export interface AppState {
  months: Record<string, MonthData>;
  cards: CardItem[];
  generalSavings: number;
  savingsLogs: SavingsLog[];
  goals: GoalItem[];
  history?: ActionHistoryEntry[];
  lowBalanceThreshold?: number; // Varsayılan 4000, kullanıcı ayarlayabilir
  dailySpendableConfig?: DailySpendableConfig;
  lastUsedExpenseCardId?: string; // Son harcamada kullanılan kart (akıllı varsayılan)
  lastUsedExpenseSourceType?: 'debit' | 'credit';
  themeMode?: ThemeMode; // 'system' | 'light' | 'dark'
}

export type TabKey = 'quick' | 'overview' | 'expenses' | 'cards' | 'goals';
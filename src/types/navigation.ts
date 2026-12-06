// Tipe navigasi React Navigation untuk Tabungin
import type { CompositeNavigationProp, NavigatorScreenParams } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { Wallet } from '../database/walletQueries';
import type { OcrPrefill } from './ocr';

// Stack Navigator Root
/** Pilihan personalisasi dari onboarding, diteruskan ke layar Register. */
export interface OnboardingPreferences {
    color: string;
    goalName: string;
    goalAmount: number;
}

export type RootStackParamList = {
    Onboarding: undefined;
    Login: undefined;
    Register: OnboardingPreferences | undefined;
    ForgotPassword: undefined;
    AuthCallback: undefined;
    Main: NavigatorScreenParams<TabParamList>;
    Budget: undefined;
    Savings: NavigatorScreenParams<SavingStackParamList>;
    InsightDetail: undefined;
    /**
     * PRD §7.1 / NAV-4: Dompet dan Setelan tidak lagi menjadi tab dock.
     * Keduanya dipindah ke root stack supaya tetap bisa dicapai lewat sheet
     * konteks di header DAN deep link lama (`my-wallets`, `settings`, dst.)
     * tidak rusak (NAV-5).
     */
    Wallets: NavigatorScreenParams<WalletStackParamList>;
    Settings: NavigatorScreenParams<SettingsStackParamList>;
};

export type WalletRouteParams = { wallet?: Wallet } | undefined;

// Bottom Tab Navigator
//
// PRD §7.1: 4 tab + satu aksi tengah [+]. Dompet dan Setelan pindah ke root
// stack (lihat `RootStackParamList`) dan dijangkau lewat sheet konteks header.
export type TabParamList = {
    Dashboard: undefined;
    Transactions: NavigatorScreenParams<TransactionStackParamList>;
    Targets: NavigatorScreenParams<TargetStackParamList>;
    Report: undefined;
};

/** Stack tab Target (PRD §10.5 TGT-1). */
export type TargetStackParamList = {
    /** Layar dengan segmented control: Tabungan · Utang & Piutang · Anggaran. */
    TargetHub: { initialSegment?: 'savings' | 'debts' | 'budget' } | undefined;
    AddSavingGoal: { editId?: string } | undefined;
    SavingDetail: { goalId: string };
    AddDebt: { editId?: string } | undefined;
    DebtDetail: { debtId: string };
};

// Transaction Stack
export type TransactionStackParamList = {
    TransactionList: undefined;
    /**
     * Param untuk pencatatan lanjutan. Selain `editId`/`type`, layar ini bisa
     * dibuka dengan data awal hasil parse command bar (PRD §10.3 CMD-8):
     * command bar menulis "28rb kopi", pengguna menekan "Lanjutkan", dan
     * form terisi penuh supaya tidak mengetik ulang.
     */
    AddTransaction:
        | {
              editId?: string;
              type?: 'income' | 'expense';
              /** Nominal awal dalam rupiah. */
              amount?: number;
              /** Nama kategori hasil parse. */
              category?: string;
              /** Keterangan hasil parse. */
              note?: string;
              /**
               * Hasil scan struk. Diterapkan sekali oleh layar form, lalu
               * parameter dibersihkan supaya edit manual tidak tertimpa.
               */
              ocrPrefill?: OcrPrefill;
          }
        | undefined;
    TransactionDetail: { transactionId: string };
    /** Layar scan struk (PRD OCR Integration §4.2). */
    OcrScan: undefined;
    RecurringTransaction: undefined;
    DebtList: undefined;
    AddDebt: { editId?: string } | undefined;
    DebtDetail: { debtId: string };
};

// Saving Stack
export type SavingStackParamList = {
    SavingList: undefined;
    AddSavingGoal: { editId?: string } | undefined;
    SavingDetail: { goalId: string };
};

// Wallet Stack
export type WalletStackParamList = {
    WalletList: undefined;
    AddWallet: WalletRouteParams;
    QRScanner: undefined;
    JoinWallet: { walletId: string };
};

// Settings Stack
export type SettingsStackParamList = {
    SettingsMain: undefined;
    Profile: undefined;
    Notifications: undefined;
    CategoryManagement: undefined;
    ExportData: undefined;
};

export type DashboardNavigationProp = CompositeNavigationProp<
    BottomTabNavigationProp<TabParamList, 'Dashboard'>,
    NativeStackNavigationProp<RootStackParamList>
>;

export type ReportNavigationProp = CompositeNavigationProp<
    BottomTabNavigationProp<TabParamList, 'Report'>,
    NativeStackNavigationProp<RootStackParamList>
>;

export type SettingsNavigationProp = CompositeNavigationProp<
    NativeStackNavigationProp<SettingsStackParamList, 'SettingsMain'>,
    NativeStackNavigationProp<RootStackParamList>
>;

export type SettingsChildNavigationProp<Screen extends keyof SettingsStackParamList> = CompositeNavigationProp<
    NativeStackNavigationProp<SettingsStackParamList, Screen>,
    NativeStackNavigationProp<RootStackParamList>
>;

/** Navigasi tab Target (PRD §10.5). */
export type TargetNavigationProp<Screen extends keyof TargetStackParamList> = CompositeNavigationProp<
    NativeStackNavigationProp<TargetStackParamList, Screen>,
    CompositeNavigationProp<
        BottomTabNavigationProp<TabParamList, 'Targets'>,
        NativeStackNavigationProp<RootStackParamList>
    >
>;

export type WalletFlowNavigationProp = CompositeNavigationProp<
    NativeStackNavigationProp<WalletStackParamList>,
    NativeStackNavigationProp<RootStackParamList>
>;

export type TransactionNavigationProp<Screen extends keyof TransactionStackParamList> = CompositeNavigationProp<
    NativeStackNavigationProp<TransactionStackParamList, Screen>,
    CompositeNavigationProp<
        BottomTabNavigationProp<TabParamList, 'Transactions'>,
        NativeStackNavigationProp<RootStackParamList>
    >
>;

export type SavingNavigationProp<Screen extends keyof SavingStackParamList> = CompositeNavigationProp<
    NativeStackNavigationProp<SavingStackParamList, Screen>,
    NativeStackNavigationProp<RootStackParamList>
>;

export type WalletNavigationProp<Screen extends keyof WalletStackParamList> = CompositeNavigationProp<
    NativeStackNavigationProp<WalletStackParamList, Screen>,
    NativeStackNavigationProp<RootStackParamList>
>;

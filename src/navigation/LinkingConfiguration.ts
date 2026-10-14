/**
 * Konfigurasi deep link (PRD §10.1 NAV-5).
 *
 * PENTING: path di sini adalah kontrak publik — mengubahnya memutus tautan lama
 * yang sudah tersebar di luar aplikasi. Karena itu struktur navigasi berubah
 * (Dompet & Setelan pindah dari dock tab ke root stack, PRD §7.1) tetapi
 * path-nya sendiri tidak berubah:
 *   - `my-wallets`, `wallets/*` tetap di root.
 *   - `settings`, `profile` tetap di root.
 *   - `budget` tetap di root.
 *   - `savings*` tetap tersedia; tab Target mendapat path tambahan `targets`.
 */
export const linking = {
    prefixes: ['tabungin://'],
    config: {
        screens: {
            Onboarding: 'onboarding',
            Login: 'login',
            Register: 'register',
            ForgotPassword: 'forgot-password',
            Main: {
                screens: {
                    Dashboard: 'dashboard',
                    Transactions: {
                        screens: {
                            TransactionList: 'transactions',
                        },
                    },
                    Targets: {
                        screens: {
                            TargetHub: 'targets',
                        },
                    },
                    Report: 'report',
                },
            },
            Budget: 'budget',
            // Path lama dipertahankan agar deep link yang sudah dibagikan
            // (`tabungin://savings/...`) tidak ikut mati (NAV-5).
            Savings: {
                screens: {
                    SavingList: 'savings',
                    AddSavingGoal: 'savings/add',
                    SavingDetail: 'savings/:goalId',
                },
            },
            Wallets: {
                screens: {
                    WalletList: 'my-wallets',
                    AddWallet: 'wallets/edit/:walletId',
                    QRScanner: 'wallets/qr-scan',
                    JoinWallet: 'wallets/join/:walletId',
                },
            },
            Settings: {
                screens: {
                    SettingsMain: 'settings',
                    Profile: 'profile',
                },
            },
            NotFound: '*',
        },
    },
};
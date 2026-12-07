/**
 * Konfigurasi deep link (PRD §10.1 NAV-5, P1-UI-03a).
 *
 * PENTING: path di sini adalah kontrak publik — mengubahnya memutus tautan lama
 * yang sudah tersebar di luar aplikasi. Semua domain target (`targets`,
 * `budget`, `savings/*`, `debts/*`) diarahkan ke satu stack `Main > Targets`
 * tanpa duplikasi route di root stack:
 *   - `my-wallets`, `wallets/*` tetap di root.
 *   - `settings`, `profile` tetap di root.
 *   - `targets`, `budget`, `savings`, `debts` mengarah ke `Main > Targets > TargetHub`.
 *   - `savings/add`, `savings/:goalId`, `debts/add`, `debts/:debtId` mengarah
 *     ke layar anak di `Main > Targets`.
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
                            TargetHub: {
                                path: 'targets',
                                alias: [':initialSegment(budget|savings|debts)'],
                            },
                            AddSavingGoal: 'savings/add',
                            SavingDetail: 'savings/:goalId',
                            AddDebt: 'debts/add',
                            DebtDetail: 'debts/:debtId',
                        },
                    },
                    Report: 'report',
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
        },
    },
};
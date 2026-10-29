// Skema database SQLite untuk Tabungin — dengan sistem migrasi berbasis PRAGMA user_version
import * as SQLite from 'expo-sqlite';
import 'react-native-get-random-values';
import { v4 as uuidv4 } from 'uuid';

let db: SQLite.SQLiteDatabase | null = null;
let dbInitPromise: Promise<void> | null = null;

export async function getDatabase(): Promise<SQLite.SQLiteDatabase> {
    if (!db) {
        db = await SQLite.openDatabaseAsync('tabungin.db');
    }
    return db;
}

// ─── VERSI SCHEMA SAAT INI ─────────────────────────────────────────
// Naikkan angka ini setiap kali ada perubahan schema database
const CURRENT_DB_VERSION = 15;

// ─── DAFTAR MIGRASI ───────────────────────────────────────────────
// Key = nomor versi target, value = SQL yang dijalankan untuk upgrade ke versi itu
const MIGRATIONS: Record<number, string[]> = {
    1: [
        // Versi 1: Skema awal — transactions, saving_goals, saving_logs
        `CREATE TABLE IF NOT EXISTS transactions (
            id TEXT PRIMARY KEY NOT NULL,
            type TEXT NOT NULL CHECK(type IN ('income', 'expense')),
            amount REAL NOT NULL,
            category TEXT NOT NULL,
            note TEXT,
            date INTEGER NOT NULL,
            created_at INTEGER NOT NULL
        );`,
        `CREATE INDEX IF NOT EXISTS idx_transactions_date ON transactions (date DESC);`,
        `CREATE INDEX IF NOT EXISTS idx_transactions_type ON transactions (type);`,
        `CREATE TABLE IF NOT EXISTS saving_goals (
            id TEXT PRIMARY KEY NOT NULL,
            name TEXT NOT NULL,
            target_amount REAL NOT NULL,
            current_amount REAL NOT NULL DEFAULT 0,
            emoji TEXT NOT NULL DEFAULT '🎯',
            photo_uri TEXT,
            saving_per_period REAL NOT NULL,
            period_type TEXT NOT NULL CHECK(period_type IN ('daily', 'weekly', 'monthly')),
            color TEXT NOT NULL DEFAULT '#1DB954',
            start_date INTEGER NOT NULL,
            estimated_date INTEGER NOT NULL,
            is_completed INTEGER NOT NULL DEFAULT 0,
            reminder_enabled INTEGER NOT NULL DEFAULT 0,
            reminder_time TEXT,
            created_at INTEGER NOT NULL
        );`,
        `CREATE TABLE IF NOT EXISTS saving_logs (
            id TEXT PRIMARY KEY NOT NULL,
            goal_id TEXT NOT NULL,
            amount REAL NOT NULL,
            note TEXT,
            date INTEGER NOT NULL,
            created_at INTEGER NOT NULL,
            FOREIGN KEY (goal_id) REFERENCES saving_goals(id) ON DELETE CASCADE
        );`,
    ],
    2: [
        // Versi 2: Tambah tabel budgets untuk fitur anggaran per kategori
        `CREATE TABLE IF NOT EXISTS budgets (
            id TEXT PRIMARY KEY NOT NULL,
            category TEXT NOT NULL,
            amount REAL NOT NULL,
            month INTEGER NOT NULL,
            year INTEGER NOT NULL,
            created_at INTEGER NOT NULL,
            UNIQUE(category, month, year)
        );`,
        `CREATE INDEX IF NOT EXISTS idx_budgets_period ON budgets (year, month);`,
    ],
    3: [
        // Versi 3: Tambah tabel users untuk autentikasi lokal yang aman
        `CREATE TABLE IF NOT EXISTS users (
            id TEXT PRIMARY KEY NOT NULL,
            name TEXT NOT NULL,
            email TEXT NOT NULL UNIQUE,
            password_hash TEXT NOT NULL,
            avatar_color TEXT NOT NULL DEFAULT '#1DB954',
            created_at INTEGER NOT NULL
        );`,
        `CREATE INDEX IF NOT EXISTS idx_users_email ON users (email);`,
    ],
    4: [
        // Versi 4: Tambah kolom sync_status dan updated_at untuk sinkronisasi ke Supabase
        // sync_status: 'synced', 'pending_create', 'pending_update', 'pending_delete'
        
        // transactions
        `ALTER TABLE transactions ADD COLUMN sync_status TEXT DEFAULT 'pending_create';`,
        `ALTER TABLE transactions ADD COLUMN updated_at INTEGER;`,
        `CREATE INDEX IF NOT EXISTS idx_transactions_sync ON transactions (sync_status);`,

        // saving_goals
        `ALTER TABLE saving_goals ADD COLUMN sync_status TEXT DEFAULT 'pending_create';`,
        `ALTER TABLE saving_goals ADD COLUMN updated_at INTEGER;`,
        `CREATE INDEX IF NOT EXISTS idx_saving_goals_sync ON saving_goals (sync_status);`,

        // saving_logs
        `ALTER TABLE saving_logs ADD COLUMN sync_status TEXT DEFAULT 'pending_create';`,
        `ALTER TABLE saving_logs ADD COLUMN updated_at INTEGER;`,
        `CREATE INDEX IF NOT EXISTS idx_saving_logs_sync ON saving_logs (sync_status);`,

        // budgets
        `ALTER TABLE budgets ADD COLUMN sync_status TEXT DEFAULT 'pending_create';`,
        `ALTER TABLE budgets ADD COLUMN updated_at INTEGER;`,
        `CREATE INDEX IF NOT EXISTS idx_budgets_sync ON budgets (sync_status);`,
    ],
    5: [
        // Versi 5: Support Multi-Wallets (Sub-Akun)
        `CREATE TABLE IF NOT EXISTS wallets (
            id TEXT PRIMARY KEY NOT NULL,
            name TEXT NOT NULL,
            type TEXT NOT NULL DEFAULT 'general',
            color TEXT NOT NULL DEFAULT '#1DB954',
            balance REAL NOT NULL DEFAULT 0,
            is_default INTEGER NOT NULL DEFAULT 0,
            created_at INTEGER NOT NULL,
            updated_at INTEGER,
            sync_status TEXT DEFAULT 'pending_create'
        );`,
        
        // Tambahkan wallet_id ke tabel lain
        `ALTER TABLE transactions ADD COLUMN wallet_id TEXT;`,
        `CREATE INDEX IF NOT EXISTS idx_transactions_wallet ON transactions (wallet_id);`,
        
        `ALTER TABLE saving_goals ADD COLUMN wallet_id TEXT;`,
        `ALTER TABLE budgets ADD COLUMN wallet_id TEXT;`,
    ],
    6: [
        // Versi 6: Multi-Profile Support
        `CREATE TABLE IF NOT EXISTS profiles (
            id TEXT PRIMARY KEY NOT NULL,
            user_id TEXT, -- Nullable untuk data lama yang belum terkait user cloud
            name TEXT NOT NULL,
            icon TEXT DEFAULT 'account',
            color TEXT DEFAULT '#1DB954',
            created_at INTEGER NOT NULL,
            updated_at INTEGER,
            sync_status TEXT DEFAULT 'pending_create'
        );`,

        // Tambahkan profile_id ke tabel utama
        `ALTER TABLE wallets ADD COLUMN profile_id TEXT;`,
        `ALTER TABLE transactions ADD COLUMN profile_id TEXT;`,
        `ALTER TABLE budgets ADD COLUMN profile_id TEXT;`,
        `ALTER TABLE saving_goals ADD COLUMN profile_id TEXT;`,
        
        `CREATE INDEX IF NOT EXISTS idx_wallets_profile ON wallets (profile_id);`,
    ],
    7: [
        // Versi 7: Shared Wallet (Team)
        `CREATE TABLE IF NOT EXISTS wallet_members (
            id TEXT PRIMARY KEY NOT NULL,
            wallet_id TEXT NOT NULL,
            user_email TEXT NOT NULL,
            role TEXT NOT NULL DEFAULT 'viewer', -- owner, editor, viewer
            status TEXT NOT NULL DEFAULT 'pending', -- pending, active, rejected
            created_at INTEGER NOT NULL,
            updated_at INTEGER,
            sync_status TEXT DEFAULT 'pending_create',
            FOREIGN KEY (wallet_id) REFERENCES wallets(id) ON DELETE CASCADE
        );`,
        `CREATE INDEX IF NOT EXISTS idx_wallet_members_wallet ON wallet_members (wallet_id);`,
        `CREATE INDEX IF NOT EXISTS idx_wallet_members_email ON wallet_members (user_email);`,
    ],
    8: [
        // Versi 8: Jadikan semua member dompet bersama memiliki akses manage ('editor' minimal)
        `UPDATE wallet_members SET role = 'editor' WHERE role = 'viewer';`,
        `CREATE TABLE IF NOT EXISTS _wallet_members_new (
            id TEXT PRIMARY KEY NOT NULL,
            wallet_id TEXT NOT NULL,
            user_email TEXT NOT NULL,
            role TEXT NOT NULL DEFAULT 'editor',
            status TEXT NOT NULL DEFAULT 'pending',
            created_at INTEGER NOT NULL,
            updated_at INTEGER,
            sync_status TEXT DEFAULT 'pending_create',
            FOREIGN KEY (wallet_id) REFERENCES wallets(id) ON DELETE CASCADE
        );`,
        `INSERT INTO _wallet_members_new SELECT * FROM wallet_members;`,
        `DROP TABLE wallet_members;`,
        `ALTER TABLE _wallet_members_new RENAME TO wallet_members;`,
        `CREATE INDEX IF NOT EXISTS idx_wallet_members_wallet ON wallet_members (wallet_id);`,
        `CREATE INDEX IF NOT EXISTS idx_wallet_members_email ON wallet_members (user_email);`,
    ],
    9: [
        // Versi 9: Notifications Table
        `CREATE TABLE IF NOT EXISTS notifications (
            id TEXT PRIMARY KEY NOT NULL,
            user_id TEXT NOT NULL,
            type TEXT NOT NULL CHECK(type IN ('goal_reminder', 'goal_completed', 'budget_warning', 'wallet_invite')),
            title TEXT NOT NULL,
            body TEXT NOT NULL,
            data TEXT,
            is_read INTEGER NOT NULL DEFAULT 0,
            created_at INTEGER NOT NULL,
            sync_status TEXT DEFAULT 'synced'
        );`,
        `CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications (user_id);`,
        `CREATE INDEX IF NOT EXISTS idx_notifications_created ON notifications (created_at DESC);`,
        `CREATE INDEX IF NOT EXISTS idx_notifications_unread ON notifications (user_id, is_read, created_at DESC);`,
    ],
    10: [
        // Versi 10: Wallet Goals Sharing Table
        `CREATE TABLE IF NOT EXISTS wallet_goals_shared (
            id TEXT PRIMARY KEY,
            goal_id TEXT NOT NULL,
            wallet_id TEXT NOT NULL,
            user_email TEXT NOT NULL,
            shared_by TEXT NOT NULL,
            shared_at INTEGER NOT NULL,
            created_at INTEGER NOT NULL,
            sync_status TEXT DEFAULT 'synced'
        );`,
        `CREATE INDEX IF NOT EXISTS idx_wallet_goals_shared_goal ON wallet_goals_shared (goal_id);`,
        `CREATE INDEX IF NOT EXISTS idx_wallet_goals_shared_wallet_user ON wallet_goals_shared (wallet_id, user_email);`,
    ],
    11: [
        // Versi 11: Recurring Transactions Table
        `CREATE TABLE IF NOT EXISTS recurring_transactions (
            id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL,
            wallet_id TEXT,
            category TEXT NOT NULL,
            amount REAL NOT NULL,
            type TEXT NOT NULL CHECK(type IN ('income', 'expense')),
            note TEXT,
            frequency TEXT NOT NULL CHECK(frequency IN ('daily', 'weekly', 'biweekly', 'monthly', 'yearly')),
            day_of_month INTEGER,
            day_of_week INTEGER,
            start_date INTEGER NOT NULL,
            end_date INTEGER,
            next_occurrence INTEGER NOT NULL,
            is_active INTEGER NOT NULL DEFAULT 1,
            last_generated_at INTEGER,
            created_at INTEGER NOT NULL,
            updated_at INTEGER,
            sync_status TEXT DEFAULT 'synced'
        );`,
        `CREATE INDEX IF NOT EXISTS idx_recurring_user ON recurring_transactions (user_id);`,
        `CREATE INDEX IF NOT EXISTS idx_recurring_wallet ON recurring_transactions (wallet_id);`,
        `CREATE INDEX IF NOT EXISTS idx_recurring_next ON recurring_transactions (next_occurrence);`,
        `CREATE INDEX IF NOT EXISTS idx_recurring_active ON recurring_transactions (user_id, is_active);`,
    ],
    12: [
        // Versi 12: Transaction Categories Table
        `CREATE TABLE IF NOT EXISTS transaction_categories (
            id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL,
            name TEXT NOT NULL,
            type TEXT NOT NULL CHECK(type IN ('income', 'expense', 'both')),
            icon TEXT NOT NULL DEFAULT 'tag',
            color TEXT NOT NULL DEFAULT '#1DB954',
            is_default INTEGER NOT NULL DEFAULT 0,
            created_at INTEGER NOT NULL,
            updated_at INTEGER,
            sync_status TEXT DEFAULT 'synced'
        );`,
        `CREATE INDEX IF NOT EXISTS idx_categories_user ON transaction_categories (user_id);`,
        `CREATE INDEX IF NOT EXISTS idx_categories_type ON transaction_categories (user_id, type);`,
    ],
    13: [
        // Versi 13: Advanced goal sharing metadata
        `CREATE TABLE IF NOT EXISTS sharing_activity_log (
            id TEXT PRIMARY KEY,
            goal_id TEXT NOT NULL,
            wallet_id TEXT NOT NULL,
            user_email TEXT NOT NULL,
            action TEXT NOT NULL,
            performed_by TEXT NOT NULL,
            metadata TEXT,
            timestamp INTEGER NOT NULL,
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL,
            sync_status TEXT DEFAULT 'synced',
            FOREIGN KEY (goal_id) REFERENCES saving_goals(id) ON DELETE CASCADE
        );`,
        `CREATE INDEX IF NOT EXISTS idx_sharing_activity_log_goal_id ON sharing_activity_log (goal_id);`,
        `CREATE INDEX IF NOT EXISTS idx_sharing_activity_log_wallet_id ON sharing_activity_log (wallet_id);`,
        `CREATE INDEX IF NOT EXISTS idx_sharing_activity_log_timestamp ON sharing_activity_log (timestamp DESC);`,
    ],
    14: [
        // Versi 14: Debt Tracking Module
        `CREATE TABLE IF NOT EXISTS debts (
            id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL,
            type TEXT NOT NULL CHECK(type IN ('debt', 'receivable')),
            counterparty TEXT NOT NULL,
            counterparty_email TEXT,
            amount REAL NOT NULL,
            remaining_amount REAL NOT NULL,
            interest_rate REAL DEFAULT 0,
            due_date INTEGER,
            note TEXT,
            status TEXT DEFAULT 'active' CHECK(status IN ('active', 'paid', 'cancelled')),
            wallet_id TEXT,
            profile_id TEXT,
            created_at INTEGER NOT NULL,
            updated_at INTEGER,
            sync_status TEXT DEFAULT 'pending_create'
        );`,
        `CREATE TABLE IF NOT EXISTS debt_payments (
            id TEXT PRIMARY KEY,
            debt_id TEXT NOT NULL,
            amount REAL NOT NULL,
            date INTEGER NOT NULL,
            note TEXT,
            created_at INTEGER NOT NULL,
            updated_at INTEGER,
            sync_status TEXT DEFAULT 'pending_create',
            FOREIGN KEY (debt_id) REFERENCES debts(id) ON DELETE CASCADE
        );`,
        `CREATE INDEX IF NOT EXISTS idx_debts_user ON debts (user_id);`,
        `CREATE INDEX IF NOT EXISTS idx_debts_profile ON debts (profile_id);`,
        `CREATE INDEX IF NOT EXISTS idx_debts_status ON debts (profile_id, status);`,
        `CREATE INDEX IF NOT EXISTS idx_debts_due ON debts (due_date);`,
        `CREATE INDEX IF NOT EXISTS idx_debt_payments_debt ON debt_payments (debt_id);`,
        `CREATE INDEX IF NOT EXISTS idx_debt_payments_date ON debt_payments (date DESC);`,
        // Bersihkan tabel users lokal: autentikasi sudah via Supabase Auth,
        // hashing password lokal (SHA-256 + static salt) sudah dihapus.
        `DROP TABLE IF EXISTS users;`,
    ],
    15: [
        // Versi 15: OCR struk (PRD OCR Integration §6).
        // Tabel receipts menyimpan teks mentah + hasil ekstraksi. Relasi
        // transaksi -> receipt disimpan lewat receipts.transaction_id agar
        // tidak ada foreign key melingkar yang menyulitkan migrasi.
        `CREATE TABLE IF NOT EXISTS receipts (
            id TEXT PRIMARY KEY NOT NULL,
            transaction_id TEXT,
            image_uri TEXT,
            image_uri_remote TEXT,
            raw_text TEXT NOT NULL DEFAULT '',
            ocr_confidence REAL NOT NULL DEFAULT 0,
            extracted_amount REAL,
            extracted_date INTEGER,
            extracted_merchant TEXT,
            extracted_category TEXT,
            processing_status TEXT NOT NULL DEFAULT 'pending'
                CHECK(processing_status IN ('pending','processing','done','failed')),
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL,
            sync_status TEXT DEFAULT 'pending_create',
            profile_id TEXT,
            FOREIGN KEY (transaction_id) REFERENCES transactions(id) ON DELETE SET NULL
        );`,
        `CREATE INDEX IF NOT EXISTS idx_receipts_transaction ON receipts (transaction_id);`,
        `CREATE INDEX IF NOT EXISTS idx_receipts_profile ON receipts (profile_id);`,
        `CREATE INDEX IF NOT EXISTS idx_receipts_status ON receipts (processing_status);`,
        // Kolom baru di transactions. DEFAULT membuat data v14 tetap valid
        // tanpa backfill manual.
        `ALTER TABLE transactions ADD COLUMN receipt_id TEXT;`,
        `ALTER TABLE transactions ADD COLUMN source TEXT DEFAULT 'manual'
            CHECK(source IN ('manual','ocr','recurring','import'));`,
        `CREATE INDEX IF NOT EXISTS idx_transactions_source ON transactions (source);`,
    ],
};

const SCHEMA_GUARDS: string[] = [
    `CREATE TABLE IF NOT EXISTS wallets (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        type TEXT NOT NULL DEFAULT 'general',
        color TEXT NOT NULL DEFAULT '#1DB954',
        balance REAL NOT NULL DEFAULT 0,
        is_default INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at INTEGER,
        sync_status TEXT DEFAULT 'pending_create',
        profile_id TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_wallets_profile ON wallets (profile_id);`,
    `CREATE TABLE IF NOT EXISTS profiles (
        id TEXT PRIMARY KEY NOT NULL,
        user_id TEXT,
        name TEXT NOT NULL,
        icon TEXT DEFAULT 'account',
        color TEXT DEFAULT '#1DB954',
        created_at INTEGER NOT NULL,
        updated_at INTEGER,
        sync_status TEXT DEFAULT 'pending_create'
    );`,
    `CREATE TABLE IF NOT EXISTS wallet_members (
        id TEXT PRIMARY KEY NOT NULL,
        wallet_id TEXT NOT NULL,
        user_email TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'editor',
        status TEXT NOT NULL DEFAULT 'pending',
        created_at INTEGER NOT NULL,
        updated_at INTEGER,
        sync_status TEXT DEFAULT 'pending_create',
        FOREIGN KEY (wallet_id) REFERENCES wallets(id) ON DELETE CASCADE
    );`,
    `CREATE INDEX IF NOT EXISTS idx_wallet_members_wallet ON wallet_members (wallet_id);`,
    `CREATE INDEX IF NOT EXISTS idx_wallet_members_email ON wallet_members (user_email);`,
    `CREATE TABLE IF NOT EXISTS notifications (
        id TEXT PRIMARY KEY NOT NULL,
        user_id TEXT NOT NULL,
        type TEXT NOT NULL CHECK(type IN ('goal_reminder', 'goal_completed', 'budget_warning', 'wallet_invite')),
        title TEXT NOT NULL,
        body TEXT NOT NULL,
        data TEXT,
        is_read INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        sync_status TEXT DEFAULT 'synced'
    );`,
    `CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications (user_id);`,
    `CREATE INDEX IF NOT EXISTS idx_notifications_created ON notifications (created_at DESC);`,
    `CREATE INDEX IF NOT EXISTS idx_notifications_unread ON notifications (user_id, is_read, created_at DESC);`,
    `CREATE TABLE IF NOT EXISTS wallet_goals_shared (
        id TEXT PRIMARY KEY,
        goal_id TEXT NOT NULL,
        wallet_id TEXT NOT NULL,
        user_email TEXT NOT NULL,
        shared_by TEXT NOT NULL,
        shared_at INTEGER NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER,
        permission_level TEXT DEFAULT 'read_write',
        sync_status TEXT DEFAULT 'synced'
    );`,
    `CREATE INDEX IF NOT EXISTS idx_wallet_goals_shared_goal ON wallet_goals_shared (goal_id);`,
    `CREATE INDEX IF NOT EXISTS idx_wallet_goals_shared_wallet_user ON wallet_goals_shared (wallet_id, user_email);`,
    `CREATE TABLE IF NOT EXISTS sharing_activity_log (
        id TEXT PRIMARY KEY,
        goal_id TEXT NOT NULL,
        wallet_id TEXT NOT NULL,
        user_email TEXT NOT NULL,
        action TEXT NOT NULL,
        performed_by TEXT NOT NULL,
        metadata TEXT,
        timestamp INTEGER NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        sync_status TEXT DEFAULT 'synced',
        FOREIGN KEY (goal_id) REFERENCES saving_goals(id) ON DELETE CASCADE
    );`,
    `CREATE INDEX IF NOT EXISTS idx_sharing_activity_log_goal_id ON sharing_activity_log (goal_id);`,
    `CREATE INDEX IF NOT EXISTS idx_sharing_activity_log_wallet_id ON sharing_activity_log (wallet_id);`,
    `CREATE INDEX IF NOT EXISTS idx_sharing_activity_log_timestamp ON sharing_activity_log (timestamp DESC);`,
    `CREATE TABLE IF NOT EXISTS recurring_transactions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        wallet_id TEXT,
        category TEXT NOT NULL,
        amount REAL NOT NULL,
        type TEXT NOT NULL CHECK(type IN ('income', 'expense')),
        note TEXT,
        frequency TEXT NOT NULL CHECK(frequency IN ('daily', 'weekly', 'biweekly', 'monthly', 'yearly')),
        day_of_month INTEGER,
        day_of_week INTEGER,
        start_date INTEGER NOT NULL,
        end_date INTEGER,
        next_occurrence INTEGER NOT NULL,
        is_active INTEGER NOT NULL DEFAULT 1,
        last_generated_at INTEGER,
        created_at INTEGER NOT NULL,
        updated_at INTEGER,
        sync_status TEXT DEFAULT 'synced'
    );`,
    `CREATE INDEX IF NOT EXISTS idx_recurring_user ON recurring_transactions (user_id);`,
    `CREATE INDEX IF NOT EXISTS idx_recurring_wallet ON recurring_transactions (wallet_id);`,
    `CREATE INDEX IF NOT EXISTS idx_recurring_next ON recurring_transactions (next_occurrence);`,
    `CREATE INDEX IF NOT EXISTS idx_recurring_active ON recurring_transactions (user_id, is_active);`,
    `CREATE TABLE IF NOT EXISTS transaction_categories (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        name TEXT NOT NULL,
        type TEXT NOT NULL CHECK(type IN ('income', 'expense', 'both')),
        icon TEXT NOT NULL DEFAULT 'tag',
        color TEXT NOT NULL DEFAULT '#1DB954',
        is_default INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at INTEGER,
        sync_status TEXT DEFAULT 'synced'
    );`,
    `CREATE INDEX IF NOT EXISTS idx_categories_user ON transaction_categories (user_id);`,
    `CREATE INDEX IF NOT EXISTS idx_categories_type ON transaction_categories (user_id, type);`,
    `CREATE TABLE IF NOT EXISTS debts (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        type TEXT NOT NULL CHECK(type IN ('debt', 'receivable')),
        counterparty TEXT NOT NULL,
        counterparty_email TEXT,
        amount REAL NOT NULL,
        remaining_amount REAL NOT NULL,
        interest_rate REAL DEFAULT 0,
        due_date INTEGER,
        note TEXT,
        status TEXT DEFAULT 'active' CHECK(status IN ('active', 'paid', 'cancelled')),
        wallet_id TEXT,
        profile_id TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER,
        sync_status TEXT DEFAULT 'pending_create'
    );`,
    `CREATE INDEX IF NOT EXISTS idx_debts_user ON debts (user_id);`,
    `CREATE INDEX IF NOT EXISTS idx_debts_profile ON debts (profile_id);`,
    `CREATE INDEX IF NOT EXISTS idx_debts_status ON debts (profile_id, status);`,
    `CREATE TABLE IF NOT EXISTS debt_payments (
        id TEXT PRIMARY KEY,
        debt_id TEXT NOT NULL,
        amount REAL NOT NULL,
        date INTEGER NOT NULL,
        note TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER,
        sync_status TEXT DEFAULT 'pending_create',
        FOREIGN KEY (debt_id) REFERENCES debts(id) ON DELETE CASCADE
    );`,
    `CREATE INDEX IF NOT EXISTS idx_debt_payments_debt ON debt_payments (debt_id);`,
    `CREATE TABLE IF NOT EXISTS receipts (
        id TEXT PRIMARY KEY NOT NULL,
        transaction_id TEXT,
        image_uri TEXT,
        image_uri_remote TEXT,
        raw_text TEXT NOT NULL DEFAULT '',
        ocr_confidence REAL NOT NULL DEFAULT 0,
        extracted_amount REAL,
        extracted_date INTEGER,
        extracted_merchant TEXT,
        extracted_category TEXT,
        processing_status TEXT NOT NULL DEFAULT 'pending'
            CHECK(processing_status IN ('pending','processing','done','failed')),
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        sync_status TEXT DEFAULT 'pending_create',
        profile_id TEXT,
        FOREIGN KEY (transaction_id) REFERENCES transactions(id) ON DELETE SET NULL
    );`,
    `CREATE INDEX IF NOT EXISTS idx_receipts_transaction ON receipts (transaction_id);`,
    `CREATE INDEX IF NOT EXISTS idx_receipts_profile ON receipts (profile_id);`,
    `CREATE INDEX IF NOT EXISTS idx_receipts_status ON receipts (processing_status);`,
    `CREATE INDEX IF NOT EXISTS idx_transactions_source ON transactions (source);`,
];

// ─── RUNNER MIGRASI ───────────────────────────────────────────────
async function runMigrations(database: SQLite.SQLiteDatabase): Promise<void> {
    // Baca versi database saat ini
    const versionResult = await database.getFirstAsync<{ user_version: number }>(
        'PRAGMA user_version'
    );
    const currentVersion = versionResult?.user_version ?? 0;

    if (currentVersion >= CURRENT_DB_VERSION) {
        return; // Sudah up-to-date
    }

    console.log(`[DB Migration] Upgrade dari v${currentVersion} ke v${CURRENT_DB_VERSION}`);

    // Jalankan migrasi satu per satu dari versi berikutnya hingga target
    for (let v = currentVersion + 1; v <= CURRENT_DB_VERSION; v++) {
        const steps = MIGRATIONS[v];
        if (!steps) continue;

        console.log(`[DB Migration] Menjalankan migrasi v${v}...`);
        await database.withTransactionAsync(async () => {
            for (const sql of steps) {
                await database.runAsync(sql);
            }
        });
        console.log(`[DB Migration] Migrasi v${v} selesai.`);
    }

    // Perbarui versi database
    await database.execAsync(`PRAGMA user_version = ${CURRENT_DB_VERSION};`);
    console.log(`[DB Migration] Database sekarang di versi ${CURRENT_DB_VERSION}`);
}

async function runSchemaGuards(database: SQLite.SQLiteDatabase): Promise<void> {
    await database.withTransactionAsync(async () => {
        // Pastikan tabel-tabel baru ada dan memiliki struktur yang benar
        const newTableDefs: Record<string, { sql: string, requiredColumns: string[] }> = {
            notifications: {
                sql: `CREATE TABLE IF NOT EXISTS notifications (
                    id TEXT PRIMARY KEY NOT NULL,
                    user_id TEXT NOT NULL,
                    type TEXT NOT NULL CHECK(type IN ('goal_reminder', 'goal_completed', 'budget_warning', 'wallet_invite')),
                    title TEXT NOT NULL,
                    body TEXT NOT NULL,
                    data TEXT,
                    is_read INTEGER NOT NULL DEFAULT 0,
                    created_at INTEGER NOT NULL,
                    sync_status TEXT DEFAULT 'synced'
                );`,
                requiredColumns: ['user_id', 'type', 'title', 'body', 'is_read', 'created_at']
            },
            wallet_goals_shared: {
                sql: `CREATE TABLE IF NOT EXISTS wallet_goals_shared (
                    id TEXT PRIMARY KEY,
                    goal_id TEXT NOT NULL,
                    wallet_id TEXT NOT NULL,
                    user_email TEXT NOT NULL,
                    shared_by TEXT NOT NULL,
                    shared_at INTEGER NOT NULL,
                    created_at INTEGER NOT NULL,
                    updated_at INTEGER,
                    permission_level TEXT DEFAULT 'read_write',
                    sync_status TEXT DEFAULT 'synced'
                );`,
                requiredColumns: ['goal_id', 'wallet_id', 'user_email', 'shared_by', 'shared_at', 'updated_at', 'permission_level']
            },
            sharing_activity_log: {
                sql: `CREATE TABLE IF NOT EXISTS sharing_activity_log (
                    id TEXT PRIMARY KEY,
                    goal_id TEXT NOT NULL,
                    wallet_id TEXT NOT NULL,
                    user_email TEXT NOT NULL,
                    action TEXT NOT NULL,
                    performed_by TEXT NOT NULL,
                    metadata TEXT,
                    timestamp INTEGER NOT NULL,
                    created_at INTEGER NOT NULL,
                    updated_at INTEGER NOT NULL,
                    sync_status TEXT DEFAULT 'synced',
                    FOREIGN KEY (goal_id) REFERENCES saving_goals(id) ON DELETE CASCADE
                );`,
                requiredColumns: ['goal_id', 'wallet_id', 'user_email', 'action', 'performed_by', 'timestamp', 'created_at', 'updated_at']
            },
            debts: {
                sql: `CREATE TABLE IF NOT EXISTS debts (
                    id TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL,
                    type TEXT NOT NULL CHECK(type IN ('debt', 'receivable')),
                    counterparty TEXT NOT NULL,
                    counterparty_email TEXT,
                    amount REAL NOT NULL,
                    remaining_amount REAL NOT NULL,
                    interest_rate REAL DEFAULT 0,
                    due_date INTEGER,
                    note TEXT,
                    status TEXT DEFAULT 'active' CHECK(status IN ('active', 'paid', 'cancelled')),
                    wallet_id TEXT,
                    profile_id TEXT,
                    created_at INTEGER NOT NULL,
                    updated_at INTEGER,
                    sync_status TEXT DEFAULT 'pending_create'
                );`,
                requiredColumns: ['user_id', 'type', 'counterparty', 'amount', 'remaining_amount', 'status', 'profile_id', 'created_at']
            },
            debt_payments: {
                sql: `CREATE TABLE IF NOT EXISTS debt_payments (
                    id TEXT PRIMARY KEY,
                    debt_id TEXT NOT NULL,
                    amount REAL NOT NULL,
                    date INTEGER NOT NULL,
                    note TEXT,
                    created_at INTEGER NOT NULL,
                    updated_at INTEGER,
                    sync_status TEXT DEFAULT 'pending_create',
                    FOREIGN KEY (debt_id) REFERENCES debts(id) ON DELETE CASCADE
                );`,
                requiredColumns: ['debt_id', 'amount', 'date', 'created_at']
            },
            recurring_transactions: {
                sql: `CREATE TABLE IF NOT EXISTS recurring_transactions (
                    id TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL,
                    wallet_id TEXT,
                    category TEXT NOT NULL,
                    amount REAL NOT NULL,
                    type TEXT NOT NULL CHECK(type IN ('income', 'expense')),
                    note TEXT,
                    frequency TEXT NOT NULL CHECK(frequency IN ('daily', 'weekly', 'biweekly', 'monthly', 'yearly')),
                    day_of_month INTEGER,
                    day_of_week INTEGER,
                    start_date INTEGER NOT NULL,
                    end_date INTEGER,
                    next_occurrence INTEGER NOT NULL,
                    is_active INTEGER NOT NULL DEFAULT 1,
                    last_generated_at INTEGER,
                    created_at INTEGER NOT NULL,
                    updated_at INTEGER,
                    sync_status TEXT DEFAULT 'synced'
                );`,
                requiredColumns: ['user_id', 'category', 'amount', 'type', 'frequency', 'next_occurrence', 'is_active']
            },
            receipts: {
                sql: `CREATE TABLE IF NOT EXISTS receipts (
                    id TEXT PRIMARY KEY NOT NULL,
                    transaction_id TEXT,
                    image_uri TEXT,
                    image_uri_remote TEXT,
                    raw_text TEXT NOT NULL DEFAULT '',
                    ocr_confidence REAL NOT NULL DEFAULT 0,
                    extracted_amount REAL,
                    extracted_date INTEGER,
                    extracted_merchant TEXT,
                    extracted_category TEXT,
                    processing_status TEXT NOT NULL DEFAULT 'pending'
                        CHECK(processing_status IN ('pending','processing','done','failed')),
                    created_at INTEGER NOT NULL,
                    updated_at INTEGER NOT NULL,
                    sync_status TEXT DEFAULT 'pending_create',
                    profile_id TEXT,
                    FOREIGN KEY (transaction_id) REFERENCES transactions(id) ON DELETE SET NULL
                );`,
                requiredColumns: [
                    'transaction_id',
                    'image_uri',
                    'image_uri_remote',
                    'raw_text',
                    'ocr_confidence',
                    'extracted_amount',
                    'extracted_date',
                    'extracted_merchant',
                    'extracted_category',
                    'processing_status',
                    'created_at',
                    'updated_at',
                    'profile_id',
                ],
            },
            transaction_categories: {
                sql: `CREATE TABLE IF NOT EXISTS transaction_categories (
                    id TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL,
                    name TEXT NOT NULL,
                    type TEXT NOT NULL CHECK(type IN ('income', 'expense', 'both')),
                    icon TEXT NOT NULL DEFAULT 'tag',
                    color TEXT NOT NULL DEFAULT '#1DB954',
                    is_default INTEGER NOT NULL DEFAULT 0,
                    created_at INTEGER NOT NULL,
                    updated_at INTEGER,
                    sync_status TEXT DEFAULT 'synced'
                );`,
                requiredColumns: ['user_id', 'name', 'type', 'icon', 'color', 'is_default']
            }
        };

        for (const [tableName, def] of Object.entries(newTableDefs)) {
            try {
                // Buat tabel jika belum ada
                await database.runAsync(def.sql);

                // Cek dan tambahkan kolom yang hilang
                const columns = await database.getAllAsync<{name: string}>(`PRAGMA table_info(${tableName})`);
                const columnNames = columns.map(c => c.name);

                for (const colName of def.requiredColumns) {
                    if (!columnNames.includes(colName)) {
                        console.log(`[DB SchemaGuard] Menambahkan kolom ${colName} ke ${tableName}`);
                        try {
                            await database.runAsync(`ALTER TABLE ${tableName} ADD COLUMN ${colName} TEXT`);
                        } catch (e) {
                            // Kolom mungkin sudah ada atau ada error lain
                            console.log(`[DB SchemaGuard] Note: ${e}`);
                        }
                    }
                }
            } catch (e) {
                console.error(`[DB SchemaGuard] Gagal memproses tabel ${tableName}:`, e);
            }
        }

        // Jalankan schema guards untuk tabel lain
        for (const sql of SCHEMA_GUARDS) {
            try {
                await database.runAsync(sql);
            } catch (e) {
                console.log(`[DB SchemaGuard] Skip (mungkin sudah ada): ${sql.substring(0, 50)}...`);
            }
        }
    });
}

// ─── INISIALISASI DATABASE ────────────────────────────────────────
export async function initDatabase(): Promise<void> {
    if (!dbInitPromise) {
        dbInitPromise = (async () => {
            const database = await getDatabase();

            // Aktifkan WAL mode dan foreign keys
            await database.execAsync('PRAGMA journal_mode = WAL;');
            await database.execAsync('PRAGMA foreign_keys = ON;');

            // Jalankan migrasi schema
            await runMigrations(database);

            // [SELF-HEALING] Pastikan tabel/indeks fitur terbaru tetap tersedia meski versi database sudah terlanjur tinggi
            await runSchemaGuards(database);

            // [SELF-HEALING] Pastikan tabel baru tersedia (untuk mengatasi inkonsistensi versi migrasi)
            const tablesToCheck = ['transactions', 'saving_goals', 'saving_logs', 'budgets'];
            const newTables = ['notifications', 'wallet_goals_shared', 'sharing_activity_log', 'recurring_transactions', 'transaction_categories', 'debts', 'debt_payments', 'receipts'];

            // Cek tabel-tabel yang perlu repair kolom
            for (const table of tablesToCheck) {
                try {
                    const columns = await database.getAllAsync<{name: string}>(`PRAGMA table_info(${table})`);
                    const columnNames = columns.map(c => c.name);

                    if (!columnNames.includes('sync_status')) {
                        console.log(`[DB Repair] Menambahkan sync_status ke ${table}`);
                        await database.execAsync(`ALTER TABLE ${table} ADD COLUMN sync_status TEXT DEFAULT 'pending_create'`);
                        await database.execAsync(`CREATE INDEX IF NOT EXISTS idx_${table}_sync ON ${table} (sync_status)`);
                    }

                    if (!columnNames.includes('updated_at')) {
                        console.log(`[DB Repair] Menambahkan updated_at ke ${table}`);
                        await database.execAsync(`ALTER TABLE ${table} ADD COLUMN updated_at INTEGER`);
                    }

                    // Cek wallet_id (kecuali saving_logs yang tidak butuh)
                    if (table !== 'saving_logs' && !columnNames.includes('wallet_id')) {
                        console.log(`[DB Repair] Menambahkan wallet_id ke ${table}`);
                        await database.execAsync(`ALTER TABLE ${table} ADD COLUMN wallet_id TEXT`);
                        await database.execAsync(`CREATE INDEX IF NOT EXISTS idx_${table}_wallet ON ${table} (wallet_id)`);
                    }

                    // Kolom OCR (v15) — self-healing kalau migrasi sempat terlewat.
                    if (table === 'transactions') {
                        if (!columnNames.includes('receipt_id')) {
                            console.log('[DB Repair] Menambahkan receipt_id ke transactions');
                            await database.execAsync('ALTER TABLE transactions ADD COLUMN receipt_id TEXT');
                        }
                        if (!columnNames.includes('source')) {
                            console.log('[DB Repair] Menambahkan source ke transactions');
                            await database.execAsync("ALTER TABLE transactions ADD COLUMN source TEXT DEFAULT 'manual'");
                        }
                    }
                } catch (e) {
                    console.error(`[DB Repair] Gagal memeriksa tabel ${table}:`, e);
                }
            }

            // Cek tabel-tabel baru yang harus ada
            for (const table of newTables) {
                try {
                    const tableExists = await database.getFirstAsync<{ name: string }>(
                        `SELECT name FROM sqlite_master WHERE type='table' AND name=?`,
                        [table]
                    );

                    if (!tableExists) {
                        console.log(`[DB Repair] Tabel ${table} tidak ditemukan, akan dibuat oleh SCHEMA_GUARDS`);
                    } else {
                        const columns = await database.getAllAsync<{name: string}>(`PRAGMA table_info(${table})`);
                        const columnNames = columns.map(c => c.name);

                        // Cek user_id untuk tabel yang butuh
                        if (['notifications', 'recurring_transactions', 'transaction_categories'].includes(table)) {
                            if (!columnNames.includes('user_id')) {
                                console.log(`[DB Repair] Menambahkan user_id ke ${table}`);
                                await database.execAsync(`ALTER TABLE ${table} ADD COLUMN user_id TEXT`);
                            }
                        }

                        if (table === 'wallet_goals_shared') {
                            if (!columnNames.includes('updated_at')) {
                                console.log('[DB Repair] Menambahkan updated_at ke wallet_goals_shared');
                                await database.execAsync('ALTER TABLE wallet_goals_shared ADD COLUMN updated_at INTEGER');
                            }

                            if (!columnNames.includes('permission_level')) {
                                console.log('[DB Repair] Menambahkan permission_level ke wallet_goals_shared');
                                await database.execAsync("ALTER TABLE wallet_goals_shared ADD COLUMN permission_level TEXT DEFAULT 'read_write'");
                            }
                        }
                    }
                } catch (e) {
                    console.error(`[DB Repair] Gagal memeriksa tabel baru ${table}:`, e);
                }
            }

            // Inisialisasi Default Wallet jika belum ada (untuk migrasi ke v5)
            const walletCount = await database.getFirstAsync<{ count: number }>('SELECT COUNT(*) as count FROM wallets');
            if (walletCount && walletCount.count === 0) {
                const defaultWalletId = uuidv4();
                const now = Date.now();
                
                console.log('[DB Init] Membuat Default Wallet & Migrasi Data Lama...');
                
                await database.withTransactionAsync(async () => {
                    // Buat Dompet Utama
                    await database.runAsync(
                        `INSERT INTO wallets (id, name, type, color, is_default, created_at, updated_at, sync_status)
                         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
                        [defaultWalletId, 'Dompet Utama', 'cash', '#1DB954', 1, now, now, 'pending_create']
                    );
                    
                    // Assign semua data lama ke dompet ini
                    await database.runAsync(
                        `UPDATE transactions SET wallet_id = ?, sync_status = 'pending_update', updated_at = ? WHERE wallet_id IS NULL`,
                        [defaultWalletId, now]
                    );
                    await database.runAsync(
                        `UPDATE saving_goals SET wallet_id = ?, sync_status = 'pending_update', updated_at = ? WHERE wallet_id IS NULL`,
                        [defaultWalletId, now]
                    );
                    await database.runAsync(
                        `UPDATE budgets SET wallet_id = ?, sync_status = 'pending_update', updated_at = ? WHERE wallet_id IS NULL`,
                        [defaultWalletId, now]
                    );
                });
            }

            // Inisialisasi Default Profile jika belum ada (untuk migrasi ke v6)
            const profileCount = await database.getFirstAsync<{ count: number }>('SELECT COUNT(*) as count FROM profiles');
            if (profileCount && profileCount.count === 0) {
                const defaultProfileId = uuidv4();
                const now = Date.now();
                
                console.log('[DB Init] Membuat Default Profile & Migrasi Data Lama...');
                
                await database.withTransactionAsync(async () => {
                    // Buat Profil Utama
                    await database.runAsync(
                        `INSERT INTO profiles (id, name, icon, color, created_at, updated_at, sync_status)
                         VALUES (?, ?, ?, ?, ?, ?, ?)`,
                        [defaultProfileId, 'Pribadi', 'account', '#1DB954', now, now, 'pending_create']
                    );
                    
                    // Assign semua data lama ke profil ini
                    await database.runAsync(
                        `UPDATE wallets SET profile_id = ?, sync_status = 'pending_update', updated_at = ? WHERE profile_id IS NULL`,
                        [defaultProfileId, now]
                    );
                    await database.runAsync(
                        `UPDATE transactions SET profile_id = ?, sync_status = 'pending_update', updated_at = ? WHERE profile_id IS NULL`,
                        [defaultProfileId, now]
                    );
                    await database.runAsync(
                        `UPDATE budgets SET profile_id = ?, sync_status = 'pending_update', updated_at = ? WHERE profile_id IS NULL`,
                        [defaultProfileId, now]
                    );
                    await database.runAsync(
                        `UPDATE saving_goals SET profile_id = ?, sync_status = 'pending_update', updated_at = ? WHERE profile_id IS NULL`,
                        [defaultProfileId, now]
                    );
                });
            }

            // Seed data dummy hanya jika belum ada data sama sekali DAN ini adalah mode debug/development
            // Untuk production, kita disable auto-seeding agar data user bersih
            // const result = await database.getFirstAsync<{ count: number }>(
            //    'SELECT COUNT(*) as count FROM transactions'
            // );
            // if (result && result.count === 0) {
            //    await seedDummyData(database);
            // }
        })().catch((error) => {
            dbInitPromise = null;
            throw error;
        });
    }

    await dbInitPromise;
}

export async function getInitializedDatabase(): Promise<SQLite.SQLiteDatabase> {
    await initDatabase();
    return getDatabase();
}

// ─── CLEAR DATA ───────────────────────────────────────────────────
/**
 * Menghapus seluruh data pengguna dari database lokal saat logout.
 * Ini penting untuk keamanan agar data tidak dapat diakses oleh pengguna lain di perangkat yang sama.
 */
export async function clearAllData(): Promise<void> {
    const database = await getInitializedDatabase();
    
    await database.withTransactionAsync(async () => {
        await database.runAsync('DELETE FROM notifications');
        await database.runAsync('DELETE FROM recurring_transactions');
        await database.runAsync('DELETE FROM transaction_categories');
        await database.runAsync('DELETE FROM sharing_activity_log');
        await database.runAsync('DELETE FROM wallet_goals_shared');
        // receipts.transaction_id ON DELETE SET NULL, tapi hapus lebih dulu
        // supaya tidak ada baris struk yatim setelah logout.
        await database.runAsync('DELETE FROM receipts');
        await database.runAsync('DELETE FROM transactions');
        await database.runAsync('DELETE FROM saving_logs'); // Harus sebelum saving_goals karena FK
        await database.runAsync('DELETE FROM saving_goals');
        await database.runAsync('DELETE FROM budgets');
        await database.runAsync('DELETE FROM wallet_members');
        await database.runAsync('DELETE FROM wallets');
        await database.runAsync('DELETE FROM profiles');
        // Tabel users lokal sudah tidak dipakai (auth via Supabase Auth).
        // DROP IF EXISTS membersihkan instalasi lama tanpa error pada instalasi baru.
        await database.runAsync('DROP TABLE IF EXISTS users');
    });
}

// ─── SEED DATA DUMMY ─────────────────────────────────────────────
export async function seedDummyData(database: SQLite.SQLiteDatabase): Promise<void> {
    const now = Date.now();
    const today = new Date();

    const daysAgo = (days: number) => {
        const d = new Date(today);
        d.setDate(d.getDate() - days);
        d.setHours(12, 0, 0, 0);
        return d.getTime();
    };

    const transactions = [
        { id: uuidv4(), type: 'income', amount: 8500000, category: 'salary', note: 'Gaji bulan Maret', date: daysAgo(14), created_at: now },
        { id: uuidv4(), type: 'income', amount: 1200000, category: 'freelance', note: 'Desain logo klien', date: daysAgo(7), created_at: now },
        { id: uuidv4(), type: 'income', amount: 500000, category: 'gift', note: 'Transfer dari orang tua', date: daysAgo(3), created_at: now },
        { id: uuidv4(), type: 'income', amount: 750000, category: 'freelance', note: 'Proyek web freelance', date: daysAgo(1), created_at: now },
        { id: uuidv4(), type: 'income', amount: 300000, category: 'investment', note: 'Dividen reksa dana', date: daysAgo(10), created_at: now },
        { id: uuidv4(), type: 'expense', amount: 45000, category: 'food', note: 'Makan siang Warteg Bu Sri', date: daysAgo(0), created_at: now },
        { id: uuidv4(), type: 'expense', amount: 35000, category: 'transport', note: 'Grab ke kantor', date: daysAgo(0), created_at: now },
        { id: uuidv4(), type: 'expense', amount: 250000, category: 'shopping', note: 'Beli baju Uniqlo', date: daysAgo(1), created_at: now },
        { id: uuidv4(), type: 'expense', amount: 120000, category: 'entertainment', note: 'Bioskop sama teman', date: daysAgo(2), created_at: now },
        { id: uuidv4(), type: 'expense', amount: 85000, category: 'food', note: 'Makan malam Pizza Hut', date: daysAgo(2), created_at: now },
        { id: uuidv4(), type: 'expense', amount: 450000, category: 'bills', note: 'Listrik + Internet', date: daysAgo(5), created_at: now },
        { id: uuidv4(), type: 'expense', amount: 75000, category: 'health', note: 'Beli vitamin & obat', date: daysAgo(5), created_at: now },
        { id: uuidv4(), type: 'expense', amount: 200000, category: 'education', note: 'Kursus online JavaScript', date: daysAgo(8), created_at: now },
        { id: uuidv4(), type: 'expense', amount: 55000, category: 'food', note: 'Kopi di kedai favorit', date: daysAgo(9), created_at: now },
        { id: uuidv4(), type: 'expense', amount: 180000, category: 'shopping', note: 'Skincare rutin', date: daysAgo(12), created_at: now },
    ];

    for (const t of transactions) {
        await database.runAsync(
            'INSERT INTO transactions (id, type, amount, category, note, date, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
            [t.id, t.type, t.amount, t.category, t.note || null, t.date, t.created_at]
        );
    }

    const macbookId = uuidv4();
    const baliId = uuidv4();
    const ps5Id = uuidv4();

    const goals = [
        { id: macbookId, name: 'MacBook Air M3', target_amount: 18000000, current_amount: 4500000, emoji: '💻', saving_per_period: 1500000, period_type: 'monthly', color: '#3B82F6', start_date: daysAgo(30), estimated_date: daysAgo(-270), is_completed: 0, reminder_enabled: 1, reminder_time: '08:00' },
        { id: baliId, name: 'Liburan ke Bali', target_amount: 5000000, current_amount: 2000000, emoji: '🌴', saving_per_period: 500000, period_type: 'monthly', color: '#F5A623', start_date: daysAgo(45), estimated_date: daysAgo(-180), is_completed: 0, reminder_enabled: 1, reminder_time: '09:00' },
        { id: ps5Id, name: 'PS5', target_amount: 8000000, current_amount: 7800000, emoji: '🎮', saving_per_period: 1000000, period_type: 'monthly', color: '#1DB954', start_date: daysAgo(210), estimated_date: daysAgo(-1), is_completed: 0, reminder_enabled: 0, reminder_time: null },
    ];

    for (const g of goals) {
        await database.runAsync(
            `INSERT INTO saving_goals (id, name, target_amount, current_amount, emoji, saving_per_period, period_type, color, start_date, estimated_date, is_completed, reminder_enabled, reminder_time, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [g.id, g.name, g.target_amount, g.current_amount, g.emoji, g.saving_per_period, g.period_type, g.color, g.start_date, g.estimated_date, g.is_completed, g.reminder_enabled, g.reminder_time || null, now]
        );
    }

    const savingLogs = [
        { id: uuidv4(), goal_id: macbookId, amount: 1500000, note: 'Tabungan bulan Januari', date: daysAgo(60) },
        { id: uuidv4(), goal_id: macbookId, amount: 1500000, note: 'Tabungan bulan Februari', date: daysAgo(30) },
        { id: uuidv4(), goal_id: macbookId, amount: 1500000, note: 'Tabungan bulan Maret', date: daysAgo(5) },
        { id: uuidv4(), goal_id: baliId, amount: 1000000, note: 'Tabungan awal', date: daysAgo(45) },
        { id: uuidv4(), goal_id: baliId, amount: 500000, note: 'Dari bonus', date: daysAgo(15) },
        { id: uuidv4(), goal_id: baliId, amount: 500000, note: 'Tabungan rutin', date: daysAgo(3) },
        { id: uuidv4(), goal_id: ps5Id, amount: 2000000, note: 'Nabung perdana', date: daysAgo(210) },
        { id: uuidv4(), goal_id: ps5Id, amount: 2000000, note: 'Lanjut nabung', date: daysAgo(150) },
        { id: uuidv4(), goal_id: ps5Id, amount: 2000000, note: 'Hampir sampai!', date: daysAgo(90) },
        { id: uuidv4(), goal_id: ps5Id, amount: 1800000, note: 'Tinggal sedikit lagi!', date: daysAgo(30) },
    ];

    for (const log of savingLogs) {
        await database.runAsync(
            'INSERT INTO saving_logs (id, goal_id, amount, note, date, created_at) VALUES (?, ?, ?, ?, ?, ?)',
            [log.id, log.goal_id, log.amount, log.note || null, log.date, now]
        );
    }

    // Seed budget dummy untuk bulan ini
    const currentMonth = today.getMonth() + 1;
    const currentYear = today.getFullYear();
    const budgetDefaults = [
        { category: 'food', amount: 1500000 },
        { category: 'transport', amount: 500000 },
        { category: 'shopping', amount: 800000 },
        { category: 'entertainment', amount: 400000 },
        { category: 'bills', amount: 600000 },
        { category: 'health', amount: 300000 },
    ];
    for (const b of budgetDefaults) {
        await database.runAsync(
            'INSERT OR IGNORE INTO budgets (id, category, amount, month, year, created_at) VALUES (?, ?, ?, ?, ?, ?)',
            [uuidv4(), b.category, b.amount, currentMonth, currentYear, now]
        );
    }
}

# Architecture Documentation

> Terakhir diperbarui: 14 Oktober 2026 (redesign Bento Pulse + Command Bar, PRD v2).
> Sumber status resmi ada di `DEVELOPMENT_ROADMAP.md` +
> `DEVELOPMENT_ROADMAP_AUDIT_DAN_RENCANA_20261005.md`. Konteks keputusan produk
> ada di `PRD-v2.md` di root repo.

## Overview
Tabungin is a **Local-First** personal finance application built with React Native (Expo). It prioritizes offline availability and speed by using a local SQLite database as the single source of truth, while synchronizing with Supabase for backup and multi-device support.

## Tech Stack
- **Framework**: React Native 0.83 (Expo SDK 55)
- **Language**: TypeScript (strict)
- **State Management**: Zustand
- **Local Database**: Expo SQLite (migrations in `src/database/schema.ts`)
- **Backend/Sync**: Supabase (PostgreSQL, RLS per tabel)
- **Navigation**: React Navigation (root stack + bottom tabs + stack per tab)
- **Styling**: Design system components (`src/components/common`) + `StyleSheet` + token tema dari `useThemeStore().colors`
- **Testing**: Jest + React Native Testing Library (`npm test`, gate `coverageThreshold`)

## Navigation Architecture

Dock tab berisi **4 tab + satu aksi tengah** (`PRD-v2.md` §7.1). Dompet dan
Setelan sengaja dikeluarkan dari dock supaya aksi harian tetap dekat dengan jari.

```
RootStack
├── (auth) Onboarding · Login · Register · ForgotPassword
└── (authed)
    ├── Main (Tabs)
    │   ├── Dashboard      → grid bento + command bar
    │   ├── Transactions   → stack transaksi
    │   ├── [+]            → QuickAddSheet (aksi tengah, semua tab)
    │   ├── Targets        → stack: TargetHub (3 segmen) + detail
    │   └── Report
    ├── Budget      (legacy path, tetap dipertahankan)
    ├── Savings     (legacy path, tetap dipertahankan)
    ├── Wallets     ← dari sheet konteks header
    └── Settings    ← dari sheet konteks header
```

**Kenapa Dompet/Setelan pindah ke root stack:** sheet konteks di header
(`ContextSheet`, PRD §10.1 NAV-4) jadi pintu masuknya, sementara path deep link
lama (`my-wallets`, `settings`, `profile`) tetap hidup di root — jadi tidak ada
link yang mati dan tidak ada route ganda untuk layar dompet (NAV-5/NAV-6).

**Target sebagai satu tab:** `TargetHub` memegang tiga segmen — Tabungan ·
Utang & Piutang · Anggaran (PRD §10.5 TGT-1). Ketiga daftar dirender dalam mode
`embedded` (shell + header disediakan host), sedangkan layar detail tetap penuh
supaya alur "daftar → detail → kembali" tidak berubah.

> **Catatan pemeliharaan `embedded`:** karena header tiap daftar disembunyikan
> saat disematkan, tombol buat di header ikut hilang. Karena itu `TargetHub`
> menyediakan aksi buat sendiri per segmen. Untuk anggaran, yang perlu dilakukan
> adalah membuka form internal `BudgetScreen`, jadi diteruskan lewat
> `createSignal`.
> Menambah segmen baru berarti menambah `rightAction` yang sesuai — jangan
> mengandalkan header daftar.

## Design System

### Layer komponen
- `src/components/common`: design system inti (`BentoGrid`, `BentoTile`,
  `CommandBar`, `QuickAddSheet`, `ContextSheet`, `ScreenShell`, `Button`, ...).
- `src/components/charts`: grafik `react-native-svg` (`ProgressRing`,
  `Sparkline`). Tanpa library chart tambahan — hanya `react-native-svg` yang
  sudah terpasang.
- `src/components/bento`: ubin khusus Beranda (`HeroBentoTile`,
  `SparklineBentoTile`, `BudgetRingBentoTile`, `GoalProgressBentoTile`,
  `AttentionBentoTile`, `RecentTransactionsBentoTile`).

### Token
Warna hanya boleh datang dari `useThemeStore().colors`. Ada guard test
(`__tests__/guards/hardcodedColors.test.ts`) yang gagal begitu hex atau
`rgba()/hsla()` literal muncul di `src/components` atau `src/screens`.

### Motion
`src/motion/` memakai kosakata GSAP (timeline, position parameter, stagger,
ease) tapi diimplementasikan dengan Reanimated 4 — GSAP adalah library DOM dan
tidak berjalan di React Native (PRD §9.4).
- `MotionTokens` / `Ease`: durasi, easing, spring, stagger.
- `useReducedMotion`: menggabungkan preferensi pengguna (Setelan → "Kurangi
  gerakan") **dan** mode reduced-motion sistem. Mengembalikan `useState`, bukan
  `useRef`, supaya perubahan benar-benar memicu render ulang.
- `useShake`, `useCountUp`, `usePressScale`, `createTimeline`.

Aturan yang berlaku: hanya `transform`/`opacity` yang dianimasikan; setiap
animasi wajib punya varian reduced-motion.

### Command bar
`src/utils/commandParser.ts` adalah parser **lokal** (regex + dictionary
keyword), tanpa panggilan jaringan — jadi tetap berfungsi offline (PRD §10.3).
`src/constants/commandKeywords.ts` bisa diperluas tanpa mengubah logic parser.
Dua jalur pencatatan berjalan berdampingan: command bar (teks) dan `QuickAddSheet`
(keypad) — keduanya menulis ke store yang sama.

## Data Architecture

### Local-First Principle
1.  **Write**: User actions write to SQLite first, then update Zustand store.
2.  **Sync**: A background process pushes changes to Supabase and pulls updates.

### Database Schema
- `transactions`: Stores income/expense records.
- `wallets`: Stores accounts (Bank, Cash, E-Wallet).
- `wallet_members`: Wallet sharing (role per email).
- `saving_goals`: Stores saving targets.
- `budgets`: Stores monthly category budgets.
- `debts` / `debt_payments`: Debt & receivable tracking with payments.
- `recurring_transactions`: Template for auto-generated transactions.

### Sync Mechanism
Sync logic lives in `src/database/sync/` (the old 684-line `src/database/sync.ts` monolith was split up):
- `syncOrchestrator.ts`: Entry point — single-flight guard + serialized queue.
- `pushChanges.ts` / `pullChanges.ts`: Upstream & downstream sync per `SYNC_TABLES`.
- `syncTables.ts`: Per-table config (which fields map, which need a remote wallet).
- `syncUtils.ts`: Record <-> Supabase row mapping.
- `syncProfile.ts`: Profile reconciliation.
- `realtimeHandler.ts`: Supabase Realtime payload handling.
- `syncQueue.ts`: Serializes sync tasks so two runs never overlap.

- **Push**: Finds records with `sync_status` IN ('pending_create', 'pending_update', 'pending_delete') and sends them to Supabase.
- **Pull**: Fetches records from Supabase where `updated_at` > `last_sync_time` stored in AsyncStorage.
- **Server-side only**: `user_devices` (push tokens) is NOT synced — it is written by the client directly to Supabase and read by the Edge Function.

### Push Notifications
- Client registers an Expo push token per device into the `user_devices` table (RLS: `user_id = auth.uid()`).
- `supabase/functions/send-push-notification`: Edge Function resolves `emails` / `userIds` / `tokens` -> Expo Push API, and deletes tokens that Expo reports as `DeviceNotRegistered`.
- Permission is requested on demand (Settings toggle "Notifikasi push"), never automatically at login.

## Directory Structure
- `src/components`: Reusable UI components (design system in `common/`, grafik in
  `charts/`, ubin Beranda in `bento/`, feature components in `saving/`,
  `transaction/`, ...).
- `src/motion`: Sistem motion (token, easing, timeline, reduced-motion).
- `src/screens`: Application screens.
- `src/database`: SQLite queries, schema migrations, and the `sync/` engine.
- `src/store`: Zustand stores (global state).
- `src/hooks`: Cross-cutting hooks (biometric lock, push token, insights, recurring generator).
- `src/constants`: Design tokens (theme, typography, layout).
- `src/utils`: Helper functions (formatting, insight engine, push helpers).
- `supabase/migrations`: SQL migrations for the remote schema (RLS, grants, RPC).
- `supabase/functions`: Supabase Edge Functions (Deno, deployed separately from the app).
- `scripts`: Maintenance scripts (e.g. `npm run db:explain` reproducing the §6.4 query plans).

## Known Gaps & Future Improvements
- **Conflict Resolution**: Currently uses "Server Wins" (via timestamp). Future: CRDTs or manual merge.
- **Encryption**: Sensitive data (balance) is not encrypted at rest in SQLite (standard OS protection). Future: SQLCipher.
- **Sync self-healing**: No self-healing logic for records referencing a missing wallet/profile yet (see Sprint 2 task SY-2 in the audit document).
- **Sparkline memakai transaksi yang sudah termuat**, bukan agregasi penuh dari
  database. Ini konsekuensi sengaja dari prinsip "presentation layer saja"
  (PRD §12.1): redesign tidak menambah query. Jika nanti batasan itu dilepas,
  sparkline 90H bisa jauh lebih akurat daripada sekarang.
- **Label tab "Target"** masih hipotesis. Istilah ini belum diuji ke pengguna
  (PRD §15 #4) — jangan dianggap final sebelum usability test.
- **`ProfileSwitcher`** belum lagi dipakai layar mana pun setelah Beranda
  pindah ke bento; functionality penggantian profil kini ada di `ContextSheet`.

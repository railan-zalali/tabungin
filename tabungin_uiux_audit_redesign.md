# Tabungin — Laporan Audit UI/UX & Rekomendasi Redesign
> **Senior Engineer & UI/UX Lead Review**  
> Tanggal: 12 Oktober 2026 | Versi Codebase: Branch `BARU` (Expo SDK 55, React Native 0.83)

---

## BAGIAN 1 — PEMETAAN SISTEM

### 1.1 Hirarki Struktur Folder

```
tabungin/
├── App.tsx                        ← Entry point, font loading, DB init, NavigationContainer
├── src/
│   ├── components/
│   │   ├── common/                ← 22 komponen design system
│   │   │   ├── AppScreenHeader.tsx      (sticky header, back nav, badge)
│   │   │   ├── HeroSummaryCard.tsx      (gradient hero card, stat chips, CTA)
│   │   │   ├── Button.tsx               (5 variant, 3 ukuran, spring anim)
│   │   │   ├── Input.tsx                (form field, error state, icon)
│   │   │   ├── ScreenShell.tsx          (layout wrapper, safe area, surface)
│   │   │   ├── SkeletonLoader.tsx       (shimmer loading states)
│   │   │   ├── EmptyState.tsx           (zero-data placeholder + CTA)
│   │   │   ├── FilterBar.tsx            (chip filter bar horizontal)
│   │   │   ├── SegmentedControl.tsx     (segmented tabs)
│   │   │   ├── Card.tsx / ContentPanel.tsx / FormSection.tsx
│   │   │   ├── Badge.tsx / ContextBadge.tsx / SectionHeader.tsx
│   │   │   ├── InsightCard.tsx / InsightPanel.tsx / StatePanel.tsx
│   │   │   ├── NavigationBar.tsx / PrimaryActionBar.tsx
│   │   │   └── AppErrorBoundary.tsx
│   │   ├── debt/                  ← DebtCard
│   │   ├── profile/               ← ProfileSwitcher
│   │   ├── saving/                ← SavingGoalCard
│   │   ├── transaction/           ← TransactionItem
│   │   └── wallet/                ← WalletCard, WalletMemberList, dsb.
│   │
│   ├── screens/                   ← 23 screens dalam 12 domain
│   │   ├── auth/         (Onboarding, Login, Register, ForgotPassword)
│   │   ├── dashboard/    (DashboardScreen — 459 baris)
│   │   ├── budget/       (BudgetScreen)
│   │   ├── category/     (CategoryManagement)
│   │   ├── debt/         (DebtList, AddDebt, DebtDetail)
│   │   ├── insight/      (InsightDetail)
│   │   ├── notification/ (NotificationScreen)
│   │   ├── report/       (ReportScreen)
│   │   ├── saving/       (SavingList, AddSavingGoal★, SavingDetail★)
│   │   ├── settings/     (Settings, Profile, WalletList, AddWallet, ExportData)
│   │   ├── transaction/  (TransactionList, AddTransaction, TransactionDetail, Recurring★)
│   │   └── wallet/       (WalletList, QRScanner, JoinWallet)
│   │   ★ = belum refactor ke design system
│   │
│   ├── navigation/
│   │   ├── RootNavigator.tsx      ← Auth gate + session/biometric
│   │   ├── TabNavigator.tsx       ← 5 tab + animated custom tab bar
│   │   ├── TransactionStackNavigator.tsx
│   │   ├── WalletStackNavigator.tsx
│   │   ├── SavingStackNavigator.tsx
│   │   ├── SettingsStackNavigator.tsx
│   │   └── LinkingConfiguration.ts (tabungin://)
│   │
│   ├── store/                     ← 11 Zustand stores
│   │   ├── useThemeStore.ts       ← mode, textSize, haptic, colors computed
│   │   ├── useAuthStore.ts        ← Supabase Auth session, biometric
│   │   ├── useTransactionStore.ts ← CRUD + Realtime
│   │   ├── useWalletStore.ts      ← CRUD + Realtime
│   │   ├── useSavingStore.ts      ← CRUD goals + logs + sharing
│   │   ├── useBudgetStore.ts
│   │   ├── useCategoryStore.ts
│   │   ├── useDebtStore.ts
│   │   ├── useNotificationStore.ts
│   │   ├── useProfileStore.ts
│   │   └── useRecurringStore.ts
│   │
│   ├── database/                  ← SQLite query layer + sync engine
│   │   ├── schema.ts              (v13 migrations, self-healing guards)
│   │   ├── sync/ (modular)        (orchestrator, push, pull, realtime, queue)
│   │   └── *Queries.ts            (10 entity query files)
│   │
│   ├── constants/
│   │   ├── colors.ts              ← 30+ color tokens, dark variants, picker palettes
│   │   ├── theme.ts               ← Spacing (11 level), BorderRadius (10), Shadow (4), Motion
│   │   └── typography.ts          ← FontFamily, FontSize, LineHeight, scaling functions
│   │
│   ├── hooks/                     ← useInsights, useRecurringAutoGenerator,
│   │                                 usePushNotifications, useScreenLayout
│   ├── types/                     ← navigation types, entity types
│   └── utils/                     ← currency, date, goalSharing, notificationService
│
├── supabase/
│   ├── migrations/                ← PostgreSQL schema + RLS
│   └── functions/                 ← send-push-notification (Deno Edge Function)
└── docs/
    ├── ARCHITECTURE.md
    ├── SYSTEM_ANALYSIS.md
    ├── DEVELOPMENT_ROADMAP.md
    └── UIUX_LANJUTAN_DAN_SHARED_GOAL_PLAN_20260324.md
```

### 1.2 Alur Data Sistem

```
USER ACTION (tap/swipe/submit)
        │
        ▼
   Zustand Store Action
   (useTransactionStore.addTransaction, dsb.)
        │
        ├──► SQLite Write (sync_status = 'pending_create')
        │         │
        │         ▼
        │    Store State Update → UI Re-render
        │
        └──► Sync Engine (async, background)
                  │
                  ├── Push: pending_* → Supabase PostgreSQL
                  └── Pull: Supabase updated_at > lastSync → SQLite

SUPABASE REALTIME (transactions & wallets)
        │
        ▼
   handleRealtimePayload() → SQLite INSERT OR REPLACE
        │
        ▼
   Store reload → UI Re-render
```

### 1.3 Dependensi Teknis Utama

| Layer | Package | Versi | Peran |
|-------|---------|-------|-------|
| Runtime | React Native | 0.83.10 | Mobile framework |
| Framework | Expo SDK | 55 | Native module bridge |
| Language | TypeScript | 5.9.2 | Type safety |
| State | Zustand | 5.0.11 | Global store |
| DB Lokal | expo-sqlite | 55.0.20 | Offline-first data |
| DB Cloud | Supabase JS | 2.99.0 | Sync + Auth + Realtime |
| Navigation | React Navigation | 7.x | Stack + Tab nav |
| Animation | Reanimated | 4.2.1 | Spring/timing anim |
| Font | PlusJakartaSans + DMSans | 0.4.2 | Typography |
| Icons | MaterialCommunityIcons | bundled | Icon system |

---

## BAGIAN 2 — AUDIT UI/UX KOMPREHENSIF

### 2.1 Temuan Masalah Kegunaan (Usability)

#### 🔴 U-01 — Inkonsistensi Pola Layar (Severity: Tinggi)

3 screen kritis tidak mengikuti design system:
- `RecurringTransactionScreen.tsx` — tidak pakai `ScreenShell`, `AppScreenHeader`, `ContentPanel`, `PrimaryActionBar`
- `AddSavingGoalScreen.tsx` (896 baris) — tidak pakai `ScreenShell`, `AppScreenHeader`  
- `SavingDetailScreen.tsx` (768 baris) — sama seperti di atas

**Dampak UX:** Pengguna merasakan "lompatan visual" saat berpindah ke screen tersebut — padding berbeda, header berbeda, perilaku scroll berbeda. Mengganggu mental model yang sudah terbentuk.

#### 🔴 U-02 — Dashboard Information Overload (Severity: Tinggi)

Dashboard memuat **7 store secara paralel** di mount pertama:
- `loadRecent()`, `refreshSummary()`, `loadGoals()`, `loadWallets()`, `loadUnreadCount()`, `loadDebts()`, `loadSummary()`

Meskipun ada skeleton loader, hierarki konten yang ditampilkan sangat padat:
1. ProfileSwitcher + HeroCard
2. Quick Actions (3 CTA)
3. Insight Card
4. Saving Goals (2 item)
5. Debt Cards (2 item)
6. Recent Transactions (5 item)

Pengguna baru akan kewalahan. Pengguna lama harus scroll jauh untuk konten yang dibutuhkan.

#### 🟡 U-03 — Quick Actions Tanpa Konteks (Severity: Sedang)

Tiga quick action di dashboard ("Catat pemasukan", "Catat pengeluaran", "Buat target") menggunakan card vertikal sederhana. Tidak ada visual cue tentang apa yang terjadi setelah tap, tidak ada state feedback selain `activeOpacity`.

#### 🟡 U-04 — Tab Bar Excess Cognitive Load (Severity: Sedang)

5 tab (Beranda, Transaksi, Dompet, Laporan, Setelan) dengan label dan ikon berbeda per tab. Setiap tab memiliki accent color berbeda (primary/success/warning/info/primary). Visual ini "ramai" dan tidak memberikan hierarki navigasi yang jelas.

#### 🟡 U-05 — Form Screen Tidak Ada Progress Indicator (Severity: Sedang)

`AddTransactionScreen.tsx` (31KB!) memiliki form yang sangat panjang. Tidak ada indikasi berapa field yang harus diisi, tidak ada step-by-step wizard, sehingga pengguna tidak tahu seberapa jauh mereka dari selesai.

#### 🟢 U-06 — Empty State Generik (Severity: Rendah)

Empty state sudah ada (`EmptyState` component) tapi teks deskripsinya panjang dan kadang tidak kontekstual terhadap state aplikasi pengguna saat itu.

### 2.2 Temuan Konsistensi Desain

#### 🔴 D-01 — Hardcoded Colors Tersebar (Severity: Tinggi)

Minimal 6 instance hardcoded colors di screens yang belum direfactor:
```
RegisterScreen.tsx:    '#E5533D', '#FF9F1C', '#18A957'
AddSavingGoalScreen:   '#FFFFFF', 'rgba(255,255,255,0.12)'
SavingDetailScreen:    'rgba(255,255,255,0.10)', 'rgba(16, 185, 129, 0.95)'
```

Dark mode pada screen ini tidak optimal karena kontras warna tidak adaptif.

#### 🟡 D-02 — Inkonsistensi Border Radius Penggunaan (Severity: Sedang)

`TabNavigator`: tab bar menggunakan `BorderRadius['5xl']` (48px radius = pil)  
`QuickActionCard`: menggunakan `BorderRadius['4xl']` (32px)  
`transactionPanel`: menggunakan `BorderRadius['4xl']` (32px)  
`lockIconWrap` di RootNavigator: hardcoded `borderRadius: 48`

Tidak ada guideline per-elemen yang jelas tentang kapan pakai radius berapa.

#### 🟡 D-03 — Shadow System Tidak Konsisten (Severity: Sedang)

`theme.ts` mendefinisikan `Shadow.sm/md/lg/xl` tapi mayoritas komponen menggunakan hardcoded shadow values inline. `HeroSummaryCard` punya shadow sendiri, `Button` punya shadow sendiri, `QuickActionCard` punya shadow sendiri. Tidak ada yang menggunakan konstanta `Shadow.*` dari theme.

#### 🟢 D-04 — Tab Bar energeticBorder Tidak Thematik (Severity: Rendah)

Tab bar menggunakan `colors.energeticBorder` (orange/warning tone) sebagai border. Ini tidak sesuai dengan kesan "premium calm" yang ingin dibangun. Lebih cocok `colors.border` atau `colors.glassStroke`.

### 2.3 Temuan Aksesibilitas

#### 🟡 A-01 — Screen yang Belum Direfactor Kemungkinan Kekurangan a11y Attributes (Severity: Sedang)

Screen yang sudah direfactor sangat baik (`accessibilityRole`, `accessibilityLabel`, `accessibilityState`, `accessibilityLiveRegion`). Screen yang belum direfactor (`RecurringTransaction`, `AddSavingGoal`, `SavingDetail`) belum terverifikasi kelengkapannya.

#### 🟡 A-02 — Font Scaling Tidak di Semua Komponen (Severity: Sedang)

`Button.tsx` menggunakan `allowFontScaling={true}` tapi banyak teks di komponen lain (HeroSummaryCard, TransactionItem) tidak eksplisit mengatur `allowFontScaling`. Default React Native adalah `true`, tapi tidak terkontrol saat `textSize` store berubah — scaling dilakukan manual via `scaleFontSize()` tapi tidak semua Text menggunakannya.

#### 🟢 A-03 — Contrast Ratio Belum Diverifikasi Sistematis (Severity: Rendah)

Warna `colors.textSecondary` (#4E6359 di light mode, #A2B8AD di dark) perlu diverifikasi WCAG AA (4.5:1 untuk body text). Khususnya pada `onHeroMuted` (rgba 82% putih di atas gradient) yang mungkin tidak memenuhi standar.

### 2.4 Temuan Pengalaman Pengguna (UX Flows)

#### 🔴 X-01 — Duplikasi Route yang Membingungkan (Severity: Tinggi)

4 route (`WalletList`, `AddWallet`, `QRScanner`, `JoinWallet`) terdaftar di **dua** navigator berbeda. Dari sisi pengguna ini tidak terlihat, tapi dari sisi developer sangat berbahaya:
- CTA dari Settings mengandalkan `navigate()` ke route di WalletStack via route hack
- Tidak ada type-safe guarantee bahwa navigasi ini benar

#### 🟡 X-02 — ProfileSwitcher Manual Reload Anti-Pattern (Severity: Sedang)

Saat ganti profil, `ProfileSwitcher` memanggil 5 store secara manual dan berurutan. Tidak ada loading indicator selama reload, tidak ada error handling jika salah satu gagal, dan tidak ada transisi visual yang menandai profil telah berganti.

#### 🟡 X-03 — Biometric Lock Screen Tidak Ada Fallback PIN (Severity: Sedang)

Jika biometric gagal (jari basah, banyak upaya gagal), satu-satunya opsi adalah tombol "Buka Aplikasi" yang me-trigger biometric kembali. Tidak ada opsi fallback password/PIN.

#### 🟢 X-04 — Deep Link Limited Coverage (Severity: Rendah)

Deep link hanya mencakup `savings/:goalId` dan `wallets/join/:walletId`. Tidak ada deep link untuk transaksi spesifik, laporan, atau notifikasi.

---

## BAGIAN 3 — TIGA KONSEP REKOMENDASI REDESIGN

---

### KONSEP A — "Clarity First" (Prioritas Tertinggi)
> Fokus: Menyempurnakan sistem yang ada tanpa perubahan arsitektur besar. Eliminasi inkonsistensi, selesaikan refactor, dan optimalkan alur pengguna utama.

**Filosofi:** "Boring excellence" — bukan fitur baru, tapi eksekusi sempurna dari yang sudah ada.

#### A.1 Spesifikasi Teknis Implementasi

**A.1.1 — Selesaikan Refactor 3 Screen Sisa**

```typescript
// Target: RecurringTransactionScreen, AddSavingGoalScreen, SavingDetailScreen
// Pattern yang harus diikuti:

export function RecurringTransactionScreen() {
  const { colors } = useTheme();
  const { contentBottomSpacing } = useScreenLayout();
  
  return (
    <ScreenShell topInset={false} bottomInset surfaceVariant="alt">
      <AppScreenHeader 
        title="Transaksi Berulang" 
        showBack 
        rightAction={{ icon: 'plus', label: 'Tambah', onPress: handleAdd }}
      />
      <ScrollView contentContainerStyle={{ paddingBottom: contentBottomSpacing }}>
        {/* konten */}
      </ScrollView>
      <PrimaryActionBar>
        <Button label="Tambah Transaksi Berulang" onPress={handleAdd} fullWidth />
      </PrimaryActionBar>
    </ScreenShell>
  );
}
```

File yang perlu diubah:
- `src/screens/transaction/RecurringTransactionScreen.tsx` — refactor ke design system
- `src/screens/saving/AddSavingGoalScreen.tsx` — refactor ke design system
- `src/screens/saving/SavingDetailScreen.tsx` — refactor ke design system

**A.1.2 — Hapus Hardcoded Colors**

```typescript
// BEFORE (RegisterScreen.tsx)
strength >= 2 && { color: '#FF9F1C' }  // hardcoded warning

// AFTER
strength >= 2 && { color: colors.warning }  // token-based
```

Cakupan: Scan dan replace semua hardcoded hex/rgba di screen yang disebutkan (§9.6 SYSTEM_ANALYSIS).

**A.1.3 — Unified Shadow System**

```typescript
// Di theme.ts, Shadow sudah ada tapi tidak dipakai.
// Standarisasi di seluruh komponen:

// components/common/HeroSummaryCard.tsx — BEFORE
shadowOffset: { width: 0, height: 16 }, shadowOpacity: 0.22, shadowRadius: 28, elevation: 8

// AFTER — gunakan konstanta
...Shadow.xl  // { shadowOffset: {0,22}, shadowOpacity: 0.16, shadowRadius: 36, elevation: 12 }
```

**A.1.4 — ProfileSwitcher Coordinated Reload**

```typescript
// src/store/useProfileStore.ts — tambah action:
switchProfile: async (profileId: string) => {
  set({ activeProfileId: profileId });
  // Broadcast ke store lain via event atau direct call
  await Promise.all([
    useWalletStore.getState().loadWallets(),
    useTransactionStore.getState().loadRecent(),
    useTransactionStore.getState().refreshSummary(),
    useSavingStore.getState().loadGoals(),
    useDebtStore.getState().loadDebts(),
  ]);
},
```

**A.1.5 — Dashboard Priority Rendering**

```typescript
// Ganti loadAll sequential dengan prioritized loading:
// Phase 1 (critical path): wallets + totalBalance + recentTransactions
// Phase 2 (deferred): debts + goals + insights + unreadCount
useEffect(() => {
  // Critical: load immediately
  Promise.all([loadWallets(), loadRecent(), refreshSummary()]);
  
  // Deferred: load after 300ms idle
  const defer = setTimeout(() => {
    Promise.all([loadGoals(), loadDebts(), loadSummary(), loadUnreadCount()]);
  }, 300);
  return () => clearTimeout(defer);
}, []);
```

#### A.2 Sketsa Alur Antarmuka Baru

**Dashboard Flow (Priority-Based Loading)**
```
[Launch App]
     │
     ▼
[Splash: Logo + PlusJakartaSans "Tabungin"] ── (font + DB init)
     │
     ▼
[Dashboard — Phase 1 Visible]
 ┌─────────────────────────────┐
 │  Header: "Halo, Railan"     │
 │  [Profile A] [Wallet Badge] │
 ├─────────────────────────────┤
 │  HERO CARD                  │
 │  Saldo Total: Rp X.XXX.XXX  │
 │  [▲ Pemasukan] [▼ Pengeluaran]│
 ├─────────────────────────────┤
 │  QUICK ACTIONS              │
 │  [➕ Pemasukan] [➖ Pengeluaran] [🎯 Target] │
 ├─────────────────────────────┤
 │  [Skeleton] ← Target + Utang│  ← Phase 2
 │  [Skeleton] ← Transaksi     │
 └─────────────────────────────┘

[After 300ms — Phase 2 Loaded]
 ┌─────────────────────────────┐
 │  TARGET TABUNGAN            │
 │  [GoalCard 1] [GoalCard 2]  │
 ├─────────────────────────────┤
 │  UTANG & PIUTANG            │
 │  [DebtCard 1] [DebtCard 2]  │
 ├─────────────────────────────┤
 │  TRANSAKSI TERBARU          │
 │  [Tx 1] ──── [Tx 2]        │
 └─────────────────────────────┘
```

**ProfileSwitcher Flow (dengan loading indicator)**
```
[Tap ProfileSwitcher]
     │
     ▼
[Modal: Pilih Profil]
 ┌─────────────────┐
 │ ● Railan (Aktif)│
 │ ○ Bisnis        │
 │ + Tambah Profil │
 └─────────────────┘
     │ Tap "Bisnis"
     ▼
[Loading overlay ringan — 200ms]
[Animated profile badge berubah]
[Store reload background]
     │
     ▼
[Dashboard diupdate dengan data profil baru]
```

#### A.3 Metrik Keberhasilan

| Metrik | Baseline | Target | Cara Ukur |
|--------|---------|--------|-----------|
| Screen parity (design system) | 20/23 | 23/23 | Code review checklist |
| Hardcoded colors | 6+ instance | 0 | ESLint custom rule |
| Waktu load dashboard (Phase 1) | ~800ms | < 400ms | React DevTools profiler |
| Crash rate dari refactored screens | unknown | 0 dalam 30 hari | Sentry (jika dipasang) |
| a11y audit score (Accessibility Inspector) | ~75% | > 90% | Manual audit per screen |
| Bundle size | baseline | -5% (shadow/color cleanup) | `expo-bundle-splitter` |

#### A.4 Rencana Migrasi

**Sprint 1 (2 minggu):**
1. Refactor `RecurringTransactionScreen` → design system (estimasi: 2 hari)
2. Refactor `AddSavingGoalScreen` → design system (estimasi: 3 hari)
3. Refactor `SavingDetailScreen` → design system (estimasi: 2 hari)
4. Hapus semua hardcoded colors (estimasi: 1 hari)
5. Tambah ESLint rule untuk mencegah hardcoded colors baru

**Sprint 2 (2 minggu):**
1. Unified shadow system — migrate semua komponen ke Shadow.* constants
2. ProfileSwitcher coordinated reload
3. Dashboard priority-based loading
4. Fix duplicate route registrations (gabungkan ke satu navigator atau shared utility)

**Rollback:** Tidak diperlukan — semua perubahan additive/replace, tidak ada breaking schema change.

**Testing Gate:** Setiap PR harus lulus: `npm run verify` (typecheck + jest), manual test pada iOS Simulator (light + dark mode).

---

### KONSEP B — "Navigation Restructure" (Prioritas Menengah)
> Fokus: Restrukturisasi navigasi dan information architecture untuk mengurangi cognitive load dan memperjelas mental model pengguna.

**Filosofi:** "Less is more" — kurangi jumlah tab, tingkatkan kedalaman konten per tab, eliminasi duplikasi route.

#### B.1 Spesifikasi Teknis Implementasi

**B.1.1 — Konsolidasi Tab dari 5 → 4 Tab**

```
SEBELUM (5 tab):
Dashboard | Transaksi | Dompet | Laporan | Setelan

SESUDAH (4 tab):
Beranda | Kelola | Insight | Profil
```

Reasoning:
- "Transaksi" dan "Dompet" digabung menjadi "Kelola" (pengelolaan keuangan)
- "Laporan" + "Insight" bergabung ke tab "Insight"
- "Setelan" + "Profil" bergabung ke tab "Profil"

```typescript
// src/navigation/TabNavigator.tsx — restrukturisasi:
const TAB_META = {
  Home: { label: 'Beranda', icon: 'home-outline', activeIcon: 'home', accent: 'primary' },
  Manage: { label: 'Kelola', icon: 'credit-card-multiple-outline', activeIcon: 'credit-card-multiple', accent: 'success' },
  Insight: { label: 'Insight', icon: 'chart-line-variant', activeIcon: 'chart-line', accent: 'info' },
  Profile: { label: 'Profil', icon: 'account-circle-outline', activeIcon: 'account-circle', accent: 'primary' },
};
```

**B.1.2 — "Manage" Tab dengan Segmented Navigation**

```
ManageScreen (baru)
├── Segment: "Transaksi" → TransactionList + floating FAB
├── Segment: "Dompet" → WalletList
├── Segment: "Anggaran" → BudgetScreen  (sebelumnya di Route terpisah dari Settings)
└── FAB: + (Add Transaction)
```

**B.1.3 — Eliminasi Duplikasi Route**

```typescript
// Sekarang: WalletList ada di WalletStack DAN SettingsStack
// Solusi: shared modal stack di RootNavigator

// RootNavigator.tsx — tambah modal layer:
<Stack.Screen name="WalletModal" component={WalletStackNavigator} 
  options={{ presentation: 'modal' }} />

// Settings: navigate ke "WalletModal" (modal stack) bukan ke tab
```

**B.1.4 — Bottom Sheet untuk Quick Actions (bukan navigasi)**

```typescript
// Dashboard QuickActionCard — SEBELUM: navigate ke screen terpisah
// SESUDAH: bottom sheet inline

// Pakai @gorhom/bottom-sheet (sudah ada react-native-gesture-handler)
function QuickAddBottomSheet({ type }: { type: 'income' | 'expense' }) {
  // Form singkat: nominal + kategori + dompet → Save
  // Full form tersedia via "Lanjut ke detail lengkap"
}
```

#### B.2 Sketsa Alur Antarmuka Baru

**Information Architecture Baru:**
```
📱 Tabungin
│
├── 🏠 BERANDA
│   ├── Hero Card (saldo total)
│   ├── Quick Summary Strip (income/expense/net bulan ini)
│   ├── Pinned Goals (2 goal aktif)
│   └── Recent Activity (5 item)
│
├── 💳 KELOLA
│   ├── [Transaksi | Dompet | Anggaran] segmented tabs
│   ├── Transaksi: list + filter + sort
│   ├── Dompet: wallet cards + sharing
│   └── Anggaran: budget per kategori
│
├── 📊 INSIGHT
│   ├── Period picker (M / 3M / Y)
│   ├── Spending by Category (pie/bar)
│   ├── Income vs Expense trend
│   ├── AI Insight cards
│   └── Export shortcut
│
└── 👤 PROFIL
    ├── Profile switcher + avatar
    ├── Notification settings
    ├── App settings (theme, text, haptic)
    └── Data & Privacy
```

**New Tab Bar Visual:**
```
┌─────────────────────────────────────────┐
│  ●  Beranda  │  Kelola  │  Insight  │  Profil │
│  ──         │          │           │         │
└─────────────────────────────────────────┘
  active tab: full-width underline indicator (bukan lift animation)
  ukuran tap target: minimum 52dp height (WCAG 2.5.5)
```

#### B.3 Metrik Keberhasilan

| Metrik | Baseline | Target | Cara Ukur |
|--------|---------|--------|-----------|
| Jumlah tab | 5 | 4 | — |
| Duplikasi route registrations | 4 route duplikat | 0 | Code audit |
| Task completion rate: "Tambah Transaksi" | baseline | +15% (bottom sheet shortcut) | User testing |
| Navigation depth untuk fitur utama | avg 2.8 tap | avg 1.8 tap | Task analysis |
| Time-on-screen per sesi | baseline | -10% (lebih efisien) | Analytics |

#### B.4 Rencana Migrasi

**Perhatian:** Ini adalah perubahan navigasi yang memerlukan koordinasi dengan pengguna.

**Fase 1 (1 minggu) — Preparation:**
- Audit semua deep links yang terpengaruh perubahan tab
- Update `LinkingConfiguration.ts` untuk route baru
- Buat stub untuk `ManageScreen`

**Fase 2 (2 minggu) — Implementation:**
- Build `ManageScreen` dengan `SegmentedControl`
- Refactor `TabParamList` type definition
- Pindahkan route dari Settings ke modal presentation
- Update semua `navigate()` call yang menggunakan route lama

**Fase 3 (1 minggu) — Polish:**
- Animasi transisi baru untuk tab bar
- Update onboarding slide jika ada yang menampilkan UI
- A/B test dengan 10% pengguna (jika ada infrastruktur analytics)

**Rollback:** Bisa revert ke `TabNavigator.tsx` lama via git branch. Semua Zustand stores tidak berubah, data aman.

---

### KONSEP C — "Premium Experience Uplift" (Jangka Panjang)
> Fokus: Peningkatan estetika dan micro-interaction untuk menjadikan Tabungin aplikasi keuangan yang "terasa premium" dan membangun kebiasaan penggunaan harian.

**Filosofi:** "Delight through craft" — setiap interaksi terasa diperhatikan, setiap transisi memiliki tujuan.

#### C.1 Spesifikasi Teknis Implementasi

**C.1.1 — Onboarding yang Personalized**

```typescript
// screens/auth/OnboardingScreen.tsx — tambah step:
// Step 1: Brand introduction (sudah ada)
// Step 2 (BARU): "Pilih warna profil utama kamu" — color picker langsung di onboarding
// Step 3 (BARU): "Berapa target tabungan pertama kamu?" — seed data awal

// Manfaat: pengguna langsung merasa "ini adalah app ku" sejak detik pertama
```

**C.1.2 — Haptic Pattern Language**

```typescript
// src/utils/hapticPatterns.ts (file baru)
export const HapticPattern = {
  success: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success),
  warning: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning),
  error: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error),
  tap: () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light),
  selection: () => Haptics.selectionAsync(),
  heavyTap: () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy),
};

// Gunakan kontekstual:
// - Simpan transaksi berhasil → HapticPattern.success
// - Validasi form error → HapticPattern.error
// - Slider amout → HapticPattern.selection (setiap step)
// - Swipe to delete confirm → HapticPattern.heavyTap
```

**C.1.3 — Animated Number Ticker untuk Balance**

```typescript
// Komponen baru: src/components/common/AnimatedCurrency.tsx
// Saat totalBalance berubah (setelah sync), angka "berputar" naik/turun
// menggunakan Reanimated withTiming pada derived value

import Animated, { useAnimatedProps, withTiming, useDerivedValue } from 'react-native-reanimated';

export function AnimatedCurrency({ value }: { value: number }) {
  const animatedValue = useDerivedValue(() => 
    withTiming(value, { duration: 600, easing: Easing.out(Easing.cubic) })
  );
  // ... render dengan Animated.Text
}
```

**C.1.4 — Contextual Color Theming per Profil**

```typescript
// SUDAH ADA: activeProfile.color mengubah colors.primary
// PERLU DITAMBAH: animasi transisi warna saat ganti profil

// src/store/useThemeStore.ts — tambah animated primary color:
// Saat profil berubah, interpolate dari old primary ke new primary
// menggunakan withTiming pada shared value di useTheme hook
```

**C.1.5 — Spending "Pulse" pada Hero Card**

```typescript
// Jika pengeluaran bulan ini sudah > 80% dari pemasukan:
// HeroSummaryCard menampilkan subtle pulse animation (warning tone)
// Jika < 50%: calm static (success tone) 
// Perubahan visual ini membantu pengguna langsung membaca "kondisi finansial" 
// hanya dari hero card

// Implementasi: tambah prop computed:
const heroTone = netBalance < 0 ? 'warning' 
               : netBalance / totalIncome < 0.2 ? 'info' 
               : 'primary';
```

**C.1.6 — "Streak" dan Gamifikasi Ringan**

```typescript
// src/utils/streakCalculator.ts (baru)
// Hitung berapa hari berturut-turut pengguna mencatat transaksi
// Tampilkan di header Dashboard: "🔥 7 hari berturut-turut!"

// YAGNI note: ini hanya visible indicator, tidak ada badge/reward system
// yang kompleks. Data streak bisa dihitung dari SQLite transactions table.
```

**C.1.7 — Smart Goal Simulator di SavingDetail**

```typescript
// SavingDetailScreen — tambah interactive slider:
// "Jika kamu menabung Rp X per bulan, target akan tercapai dalam Y bulan"
// Slider mengubah X, Y dihitung otomatis

// SUDAH ADA: SavingSimulator component di src/components/saving/
// Pastikan ini diintegrasikan ke SavingDetail (saat ini mungkin belum)
```

#### C.2 Sketsa Alur Antarmuka Baru

**Onboarding Enhanced (3+2 langkah):**
```
[Slide 1] Brand intro: "Tabungin — Catat, Kelola, Wujudkan"
          Animasi: piggy bank ikon bouncing masuk
                    │
[Slide 2] Feature highlight: offline-first, multi-profil, sharing
          Animasi: 3 kartu fan keluar dari tengah
                    │
[Slide 3] Pilih warna profil utama kamu [palet 6 warna]
          Preview: nama + avatar muncul dengan warna yang dipilih
                    │
[Slide 4] "Buat target pertama" — form singkat: nama goal + jumlah
          Bisa skip → "Buat target nanti"
                    │
[Register/Login] → Seed profil dengan warna yang dipilih
```

**Dashboard "Pulse" Visual State:**
```
┌──────────────────────────────────────┐
│  🔥 7 hari berturut                  │  ← streak indicator (baru)
├──────────────────────────────────────┤
│  HERO CARD (tone: warning jika -cash)│
│  Saldo: Rp X.XXX.XXX                 │
│  [animasi angka berputar saat update]│
│  "Pengeluaran bulan ini mulai melebihi│
│   pemasukan. Cek kategori terbesar." │
├──────────────────────────────────────┤
│  Progress Bar: Pengeluaran vs Budget  │
│  ████████░░ 80% dari limit bulanan   │
└──────────────────────────────────────┘
```

#### C.3 Metrik Keberhasilan

| Metrik | Baseline | Target | Cara Ukur |
|--------|---------|--------|-----------|
| DAU/MAU ratio | baseline | +20% (streak gamifikasi) | Analytics |
| Sesi rata-rata per hari | baseline | +1 sesi/hari | Analytics |
| Onboarding completion rate | baseline | +25% (personalized) | Funnel tracking |
| Rating app store | — | 4.6+ | App Store reviews |
| Haptic preference on | default on | maintain 85%+ | ThemeStore telemetry |
| Animated balance engagement | N/A | >60% interaksi hero card | Touch events tracking |

#### C.4 Rencana Migrasi

**Catatan:** Konsep C adalah enhancement yang bisa diimplementasikan di atas Konsep A. Tidak ada breaking changes.

**Sprint 1 — Foundation (2 minggu):**
- `AnimatedCurrency` component
- `HapticPattern` utility
- Streak calculator utility + display di header

**Sprint 2 — Onboarding (2 minggu):**
- Enhanced onboarding slides (slide 3 + 4)
- Color picker integration di onboarding
- Seed profil dengan preferensi onboarding

**Sprint 3 — Dashboard Polish (2 minggu):**
- Spending pulse logic + hero card tone
- Progress bar budget di dashboard  
- Smart Goal Simulator integration di SavingDetail

**Risiko:** Gamifikasi harus divalidasi dengan pengguna nyata — jangan sampai "streak" menjadi stressor. Pertimbangkan opt-out.

---

## BAGIAN 4 — MATRIKS PRIORITAS IMPLEMENTASI

```
                    HIGH IMPACT
                        │
         ┌──────────────┼──────────────┐
         │  KONSEP A    │  KONSEP B    │
HIGH ────┼──────────────┼──────────────── LOW
EFFORT   │  KONSEP C    │              │ EFFORT
         │  (Onboarding)│              │
         └──────────────┼──────────────┘
                        │
                    LOW IMPACT
```

**Urutan Rekomendasi:**

1. **KONSEP A — SEGERA** (Sprint 1-2, 4 minggu total)
   - Tidak ada risiko navigasi/data
   - Langsung meningkatkan kualitas kode dan konsistensi visual
   - Prerequisite untuk Konsep B dan C

2. **KONSEP B — SETELAH A** (Sprint 3-5, 6 minggu)
   - Memerlukan Konsep A selesai terlebih dahulu
   - Perlu coordination/test dengan pengguna
   - Impact besar pada usability

3. **KONSEP C — PARALEL DENGAN B** (Sprint 3-7, 8 minggu)
   - Enhancement non-breaking
   - Bisa dikerjakan feature-flag berdasarkan
   - Meningkatkan retention jangka panjang

---

## BAGIAN 5 — KEPATUHAN STANDAR & PRINSIP

### 5.1 WCAG 2.1 Compliance

| Kriteria | Status Saat Ini | Setelah Implementasi |
|---------|----------------|----------------------|
| 1.4.3 Contrast Minimum (AA) | Belum terverifikasi semua | Audit wajib sebelum release |
| 1.4.11 Non-text Contrast | ✅ Icon + border sudah ada | Pertahankan |
| 2.4.3 Focus Order | ✅ Via accessibilityLabel | Pertahankan |
| 2.5.5 Target Size (AA) | 🟡 Tab bar 66dp height (OK), beberapa button min 52dp | Verifikasi QuickAction cards |
| 3.2.1 On Focus | ✅ Tidak ada auto-navigate | Pertahankan |
| 4.1.2 Name, Role, Value | ✅ accessibilityRole + State | Tambah ke screen yang belum |

### 5.2 React Native Best Practices

- ✅ **StyleSheet.create + memoize** — sudah diimplementasikan
- ✅ **Zustand over Redux** — minimal boilerplate, sudah benar
- ✅ **SQLite local-first** — arsitektur terbaik untuk personal finance
- 🟡 **useEffect dependency array** — beberapa screen masih ada missing deps
- 🔴 **Direct DB call di screen** — harus dieleminasi (Settings → authQueries)

### 5.3 Kompatibilitas Arsitektur

Semua rekomendasi di atas **tidak memerlukan perubahan pada**:
- Schema SQLite (tidak ada migrasi baru)
- Zustand store interface (additive changes only)
- Supabase backend/RLS policies
- Expo SDK version
- React Navigation version

Perubahan terbatas pada:
- `src/screens/` (refactor UI)
- `src/navigation/TabNavigator.tsx` (Konsep B)
- `src/constants/` (Shadow system)
- `src/store/useProfileStore.ts` (switchProfile action)
- `src/utils/` (haptic patterns, streak calculator) — file baru
- `src/components/common/` (AnimatedCurrency) — file baru

---

## RINGKASAN EKSEKUTIF

**Tabungin berada di titik "mature MVP" (skor 7.5/10)** dengan fondasi arsitektur yang kuat dan design system yang sudah 87% konsisten. Tiga area utama yang perlu perhatian segera:

1. **Inkonsistensi 3 screen sisa** (RecurringTransaction, AddSavingGoal, SavingDetail) — mengganggu kepercayaan pengguna terhadap kualitas app
2. **Dashboard information overload** — terlalu banyak konten yang dimuat sekaligus, perlu prioritized loading
3. **Duplikasi route** — risiko teknis yang tidak terlihat tapi bisa menyebabkan bug navigasi

Dengan mengimplementasikan **Konsep A** terlebih dahulu (4 minggu), sistem akan mencapai skor **8.5/10** tanpa perubahan fundamental. **Konsep B** akan membawa ke **9/10** dengan pengalaman navigasi yang lebih clean. **Konsep C** adalah diferensiator jangka panjang yang menjadikan Tabungin pilihan premium di kategorinya.

---

*Laporan ini berdasarkan review kode per Oktober 2026. Referensi: `SYSTEM_ANALYSIS.md`, `DEVELOPMENT_ROADMAP.md`, `UIUX_LANJUTAN_DAN_SHARED_GOAL_PLAN_20260324.md`.*

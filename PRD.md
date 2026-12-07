# Product Requirements Document (PRD) — Tabungin v4.0

> **Status:** Approved Blueprint (Single Source of Truth)
> **Versi Dokumen:** 4.0 — *Stabilisasi Produksi, Kohesi UI/UX & Pengembangan Lanjutan*
> **Tanggal:** Desember 2026
> **Platform Target:** **Android & iOS Full Parity** (React Native 0.83 / Expo 55; target Web dihentikan)
> **Arsitektur Inti:** Local-First SQLite (v15 → v16) · Zustand v5 · Supabase (Auth, Postgres RLS, Realtime, Storage, Edge Functions) · On-Device Google ML Kit OCR

---

## Daftar Isi

1. [Ringkasan Eksekutif & Visi Produk v4](#1-ringkasan-eksekutif--visi-produk-v4)
2. [Hasil Audit Sistem (UI/UX, Arsitektur & Keamanan)](#2-hasil-audit-sistem-uiux-arsitektur--keamanan)
3. [Target Persona & Protokol Validasi Lapangan](#3-target-persona--protokol-validasi-lapangan)
4. [Matriks Kurasi Fitur (Keep / Fix / Cut / Add)](#4-matriks-kurasi-fitur-keep--fix--cut--add)
5. [Arsitektur Informasi (IA) & Navigasi Target](#5-arsitektur-informasi-ia--navigasi-target)
6. [Spesifikasi Perbaikan & Standar UI/UX (Android + iOS)](#6-spesifikasi-perbaikan--standar-uiux-android--ios)
7. [Spesifikasi Fitur Baru (Functional Requirements & AC)](#7-spesifikasi-fitur-baru-functional-requirements--ac)
8. [Arsitektur Teknis, Skema Data (v16) & Sync Engine](#8-arsitektur-teknis-skema-data-v16--sync-engine)
9. [Keamanan, Privasi & Reliabilitas](#9-keamanan-privasi--reliabilitas)
10. [Roadmap Eksekusi Bertahap (Fase 0 – Fase 3)](#10-roadmap-eksekusi-bertahap-fase-0--fase-3)
11. [Metrik Keberhasilan (KPI & Release Gates)](#11-metrik-keberhasilan-kpi--release-gates)
12. [Risiko & Mitigasi](#12-risiko--mitigasi)

---

## 1. Ringkasan Eksekutif & Visi Produk v4

### 1.1 Latar Belakang
Tabungin telah berevolusi cepat dari MVP pencatat keuangan menjadi aplikasi *offline-first* kaya fitur dengan Bento Pulse Dashboard, Command Bar bahasa Indonesia natural, pemindai struk on-device berbasis Google ML Kit (`@react-native-ml-kit/text-recognition`), dompet bersama (QR/undangan), utang-piutang, transaksi berulang, anggaran, dan target tabungan.

Namun audit kode dan UI/UX menyeluruh menemukan bahwa penambahan fitur secara bertumpuk tanpa konsolidasi arsitektur meninggalkan **cacat P0 aktif** pada pengalaman visual, keamanan, integritas data, sinkronisasi, serta fragmentasi domain (3 skema ID kategori dan fitur Multi-Profile yang setengah matang).

### 1.2 Visi Produk v4
Menjadikan **Tabungin** aplikasi keuangan pribadi dan rumah tangga **siap produksi di Android dan iOS** yang:
1. **Cepat dicatat (< 5 detik):** tiga jalur input sejajar (*Command Bar*, *QuickAdd Keypad*, *Scan Struk ML Kit*) yang 100% konsisten dalam kategori, dompet, dan validasi.
2. **Jujur secara angka:** saldo, transfer antar-dompet, sparkline, anggaran, utang-piutang, analitik, dan ekspor selalu berasal dari sumber kebenaran SQLite yang akurat.
3. **Aman & kolaboratif:** model **Multi-Wallet + Shared Wallets** (menggantikan Multi-Profile) dengan sinkronisasi *conflict-safe*, penyimpanan kredensial terenkripsi, dan otorisasi server ketat.
4. **Tenang & bebas bloat:** visual kontras WCAG AA di mode terang/gelap, paritas penuh Android & iOS, serta penghapusan fitur/rute/kode mati.

### 1.3 Prinsip Desain & Rekayasa
- **Local-First & Zero Blocking:** SQLite adalah *source of truth* baca/tulis lokal; operasi simpan lokal tidak pernah diblokir panggilan jaringan Supabase.
- **Depth over Breadth (YAGNI):** Perbaiki fondasi dan selesaikan alur inti hingga tuntas sebelum menambah fitur baru.
- **One Canonical Truth:** Satu skema ID kategori, satu pintu navigasi per domain, satu utilitas ekspor, satu mekanisme transaksi SQLite (`runInTransaction`), dan satu dokumen PRD (`PRD.md`).
- **Platform Parity:** Android dan iOS diperlakukan setara untuk navigasi, safe area, date picker, biometrik (Fingerprint/Face ID), dan file sharing.

---

## 2. Hasil Audit Sistem (UI/UX, Arsitektur & Keamanan)

Baseline saat audit: `tsc --noEmit`, `motion:check`, dan test unit hijau, namun inspeksi langsung terhadap 29 layar, 7 navigator, 12 store, 14 modul query, sync engine, dan Edge Function mengungkap temuan berikut:

### 2.1 Temuan P0 — UI/UX & Navigasi (Live Breakages)

| ID | Temuan | Lokasi Terverifikasi | Dampak ke Pengguna |
|---|---|---|---|
| **A-UI-01** | **Crash di Onboarding** saat swipe, pilih warna, atau mengetik target | `src/screens/auth/OnboardingScreen.tsx:129-147`, `src/motion/masterTimeline.ts:174-184` | `tl.restart()` men-seal timeline; re-render memanggil `tl.from()` yang melempar error ke `AppErrorBoundary`. Pengguna baru gagal menyelesaikan onboarding. |
| **A-UI-02** | **Indeks tab aktif rusak** di bottom dock | `src/navigation/TabNavigator.tsx:236-273` | `routes.slice(splitIndex).map(renderTab)` mengirim indeks `0, 1` bukan `2, 3`. *Beranda + Target* menyala bersamaan; tab *Target* dan *Laporan* tidak pernah aktif secara visual. |
| **A-UI-03** | **Floating `CustomTabBar` menutupi `CommandBar` & 4 footer form** | `TabNavigator.tsx:336-362`, `DashboardScreen.tsx:312-335`, `SavingDetailScreen.tsx:254-265`, `AddSavingGoalScreen.tsx:355-366`, `DebtDetailScreen.tsx:326-359`, `AddDebtScreen.tsx:297-309` | Tombol simpan/aksi utama dan Command Bar tertimpa tab bar absolut. |
| **A-UI-04** | **Fungsi `mix()` bobotnya terbalik — kontras rusak di 15+ layar** | `src/store/useThemeStore.ts:113-126, 154, 202-217`, `Toast.tsx:116`, `Input.tsx:172, 178` | `mix(primary, surface, 0.08)` menghasilkan **92% warna solid** (bukan 8% tint). Ikon/teks hijau di atas hijau solid, input fokus/error jadi hijau/merah pekat, tombol *"Urungkan"* Toast nyaris tak terlihat (`0.16` opacity). |
| **A-UI-05** | **`BentoGrid` 2 kolom pecah di semua HP `< 440dp`** | `src/components/common/BentoGrid.tsx:68-73` | `width: '48.5%'` + `gap: 12` gagal muat berdampingan di layar 360–430dp; tile `BudgetRing` & `GoalProgress` turun ke baris baru dengan ruang kosong 51,5%. |
| **A-UI-06** | **`SettingsScreen` tanpa tombol kembali** | `src/screens/settings/SettingsScreen.tsx:224` | Setelah dipindah ke Root Stack, pengguna iOS (dan Android tanpa gesture) terjebak tanpa tombol kembali. |
| **A-UI-07** | **Handoff `"Lanjutan"` membuang data prefill** | `src/screens/transaction/AddTransactionScreen.tsx:83-86` | `CommandBar` dan `QuickAddSheet` mengirim `{ type, amount, category, note }`, tetapi `AddTransactionScreen` hanya membaca `type`. |

### 2.2 Temuan P0 — Keamanan, Privasi & Integritas Data

| ID | Temuan | Lokasi Terverifikasi | Dampak |
|---|---|---|---|
| **A-SEC-01** | **Arbitrary Push Relay & Enumerasi Pengguna** | `supabase/functions/send-push-notification/index.ts:59-196` | Memakai `SUPABASE_SERVICE_ROLE_KEY` tanpa verifikasi JWT pemanggil atau cek relasi dompet; siapa pun bisa mengirim push phising ke email/userId mana saja. |
| **A-SEC-02** | **Kebocoran Data Saat Logout** | `src/database/schema.ts:965-988`, `src/store/useAuthStore.ts:232-243` | `clearAllData()` melupakan `debts` & `debt_payments`; `logout()` tidak menghapus `tabungin_last_sync_time`, file struk lokal, channel Realtime, maupun slice store di memori. |
| **A-SEC-03** | **Penghapusan Akun Tidak Utuh & Berbahaya bagi Shared Wallet** | `src/database/authQueries.ts:21-44` | Hanya menghapus 3 tabel (`transactions`, `saving_goals`, `budgets`), meninggalkan 10+ tabel & `auth.users`, serta berisiko menghapus baris shared wallet milik kolaborator lain. |
| **A-SEC-04** | **Biometric Lock Tidak Persisten & Infinite Loop** | `src/store/useAuthStore.ts:321-322`, `RootNavigator.tsx:114-135`, `SettingsScreen.tsx:501-508` | Reset menjadi `false` saat cold start (bypass total); saat aktif dan dibatalkan/gagal, `isAuthenticating` di dependency `useEffect` memicu prompt berulang tanpa henti; tidak mengecek hardware/enrollment saat diaktifkan. |
| **A-SEC-05** | **JWT Supabase Disimpan Plaintext di `AsyncStorage`** | `src/lib/supabase.ts:57` | Token akses/refresh tidak terenkripsi walau `expo-secure-store` sudah terpasang. |
| **A-SEC-06** | **Self-Join Shared Wallet Hanya Bermodal UUID** | `src/database/walletSharingService.ts:595-607` | Menulis langsung ke `wallet_members` sebagai `editor`/`active` tanpa validasi token undangan berbatas waktu. |
| **A-DAT-01** | **Nested & Concurrent SQLite Transaction** | `src/database/transaction.ts`, `recurringProcessor.ts:24`, `walletSharingService.ts:388-394`, `realtimeHandler.ts:41` | `runInTransaction` tidak pernah dipanggil; `recurringProcessor` membuka transaksi bersarang dengan `insertTransaction`, sementara `hydrateSharedWallet` menjalankan 5 transaksi paralel di `Promise.all`. |
| **A-DAT-02** | **Sync Engine Overwrite, Truncation & Schema Drift** | `src/database/sync/pullChanges.ts:38-41, 74-77`, `pushChanges.ts:244, 287-294`, `syncTables.ts:35, 132-149` | `pullChanges` memakai `INSERT OR REPLACE` yang menimpa baris lokal `pending_*`, menghapus `transactions.receipt_id`, `transactions.source`, dan `receipts.image_uri`, memotong >1000 baris, tanpa pull delete; `pushChanges` batch `.insert()` macet permanen pada `23505`; `update*` menimpa `pending_create` menjadi `pending_update`. |
| **A-DAT-03** | **Multi-Profile Menghancurkan Data Saat Sync** | `src/database/sync/syncProfile.ts:18-22, 97-115` | `.maybeSingle()` gagal bila profil >1, dan `reconcileLocalProfileWithSupabase` **menghapus profil lokal kedua** lalu memindahkan sebagian datanya kembali ke profil pertama. |
| **A-DAT-04** | **Fragmentasi 3 Skema Identitas Kategori** | `CategoryPicker.tsx:53`, `BudgetScreen.tsx:183`, `QuickAddSheet.tsx:88`, `commandParser.ts`, `budgetQueries.ts:41` | UUID vs slug Inggris (`'food'`) vs nama Indonesia (`'Makan & Minum'`). Pencocokan eksak merusak progres Anggaran, Laporan, dan Insight lintas jalur input. |

### 2.3 Temuan P1 — Ergonomi, Akurasi Data, Performa & Paritas iOS
1. **`<Input>` Password Toggle Rusak (`src/components/common/Input.tsx:89-90`):** `{...textInputProps}` setelah `secureTextEntry={effectiveSecure}` menimpa state buka/tutup sandi.
2. **Ergonomi `QuickAddSheet` (`src/components/common/QuickAddSheet.tsx`):** Backspace menghapus seluruh nominal (`setDigits('')`), tata letak keypad `[0][⌫][000]`, tidak ada pemilih dompet (selalu `wallets[0]`), kategori hardcoded & tidak reset saat ganti Pengeluaran↔Pemasukan, tombol `"Lanjutan"` mati saat Rp0, mengabaikan `insets.bottom`.
3. **Ergonomi & Akurasi OCR (`OcrScanScreen.tsx`, `receiptParser.ts`, `useOcrStore.ts`):** Membuka layar intro/tips tiap kali ikon kamera diketuk; simpan langsung memakai `wallets[0]`; mengunggah gambar ke cloud *sebelum* konfirmasi simpan & bocor saat dibatalkan; copy privasi saling bertentangan (`:530` vs `:592`); typo `"jpeg/UKURAN"`; parser keliru pada `TOTAL DISKON`, `TOTAL ITEM`, `TUNAI`, `Rp 2.000` (terfilter sebagai tahun), `1.000.00` (inflasi 100×), dan jam bertitik `12.04.26`.
4. **Akurasi Data Tampilan & Ekspor:**
   - `SparklineBentoTile` menghitung tren 7H/30H/90H hanya dari 5 `recentTransactions`.
   - `fetchDebtSummary` (`debtQueries.ts:194-220`) menghitung jumlah grup (maks 2) dan menjumlahkan sisa utang `paid`/`cancelled`.
   - `ExportDataScreen` mengekspor slice in-memory yang sedang terfilter (bisa 0 baris), JSON hanya 2 dari 11 tabel tanpa Restore, dan template PDF/CSV rentan injeksi HTML/formula + salah iOS UTI (`'public.com comma-separated-values-text'`).
   - `analytics.ts` membandingkan bulan berjalan yang belum selesai dengan bulan penuh; `streakCalculator.ts` terganggu transaksi bertanggal masa depan.
   - `recurringProcessor.ts` hanya membuat 1 transaksi per eksekusi (tidak catch-up), mengirim `wallet_id: ''`, dan bug tanggal 31 Februari.
5. **Paritas iOS & Inkonsistensi UI:**
   - `AddTransactionScreen.tsx:199, 552`: `DateTimePicker` spinner iOS langsung menutup pada guliran pertama.
   - `SegmentedControl` + `AddDebtScreen` merender teks mentah `"arrow-up-bold-outline Utang"`.
   - Ikon arah Pemasukan/Pengeluaran berlawanan antar layar; label Inggris mentah (`"today"`, `"Income"`, `"GENERAL"`, `"daily|monthly"`, `"3months"`) dan copy internal PM di Auth/Onboarding.
   - `BudgetScreen` membuka form tambah budget secara permanen di atas daftar; `ToastHost` hanya ada di `DashboardScreen`; `SavingDetailScreen` tanpa tombol hapus target.
   - `ScreenShell` menggambar 2 lingkaran warna solid pekat (worklet `accentTransition` membaca variabel JS biasa) + double `topInset` di `AddWalletScreen` & `JoinWalletScreen`.
   - `useTheme()` membuat objek baru di tiap render (merusak `React.memo` dan `useMemo([colors])`), `TextSize` beku di module-scope `StyleSheet`, dan mutasi transaksi lokal memblokir pada 2 panggilan jaringan `loadWallets()`.

---

## 3. Target Persona & Protokol Validasi Lapangan

Seluruh persona di PRD sebelumnya masih berupa hipotesis tanpa data lapangan. Pada v4, persona dipetakan ulang ke model **Multi-Wallet + Shared Wallets** dan dilengkapi validasi wajib di Fase 3:

| Persona | Karakteristik & Masalah Utama | Alur Inti di Tabungin v4 |
|---|---|---|
| **1. Profesional Muda Harian (Dinda, 24)** | Sering jajan/transport lewat QRIS & e-wallet; malas mengisi form panjang; sering pindah saldo Bank → GoPay/OVO. | Command Bar (`28rb kopi`), Scan Struk 1-ketuk, Transfer Antar-Dompet, Bento Saldo & Arus Kas. |
| **2. Pasangan / Rumah Tangga (Rafi & Salsa, 28–30)** | Punya dompet masing-masing + 1 dompet belanja bersama + target dana darurat/liburan bersama; butuh transparansi batas bulanan. | Shared Wallet via undangan aman, Shared Budget per dompet bersama, Shared Goal dengan riwayat kontribusi per anggota + Push Notification. |
| **3. Pekerja Mandiri / Pedagang Kecil (Bu Tati / Bagas, 29–45)** | Mencatat pemasukan tidak tetap, memisahkan Dompet Usaha vs Dompet Pribadi, dan melacak kasbon/piutang klien. | Multi-Wallet (Usaha & Pribadi), QuickAdd Keypad, Target Hub → Utang & Piutang dengan pengingat jatuh tempo, Ekspor PDF/CSV & Backup JSON. |

**Protokol Validasi Wajib (Fase 3 sebelum GA):**
- **Usability Testing (n ≥ 10 pengguna di Android & iOS):** System Usability Scale (SUS) ≥ 80, *task completion rate* ≥ 95% untuk 5 skenario inti (catat cepat, scan struk, transfer antar-dompet, buat shared budget, catat pembayaran utang).
- **Benchmark Struk Indonesia (30 struk nyata):** Indomaret, Alfamart, restoran/kafe, parkir, SPBU, apotek — target akurasi nominal ≥ 85% tanpa koreksi manual.
- **Benchmark Natural Language Command Bar (50 frasa sehari-hari):** Target parse akurat ≥ 85% (termasuk format titik ribuan `28.000 kopi` dan singkatan `28k`, `1.5jt`).

---

## 4. Matriks Kurasi Fitur (Keep / Fix / Cut / Add)

### 4.1 PERTAHANKAN (Core DNA)
| Fitur | Alasan Produk & Teknis |
|---|---|
| **Arsitektur Offline-First (SQLite + Supabase)** | Andal di koneksi tidak stabil, respons instan, privasi terjaga. |
| **4-Tab Dock (`Beranda · Transaksi · [+] · Target · Laporan`) + `ContextSheet`** | Arsitektur informasi bersih; menampung semua fitur utama tanpa dock yang sesak. |
| **Bento Pulse Dashboard** | Menampilkan saldo, arus kas, ring anggaran, progres target, item perhatian, dan transaksi terakhir dalam satu pandangan. |
| **3 Jalur Input Sejajar (Command Bar · QuickAdd · ML Kit OCR)** | Melayani gaya input berbeda (ketik cepat, keypad familiar, foto struk) tanpa ketergantungan API berbayar. |
| **Target Hub (`Tabungan · Utang & Piutang · Anggaran`)** | Mengelompokkan semua komitmen finansial masa depan di satu tempat yang logis. |
| **Multi-Wallet & Shared Wallets** | Model paling natural untuk memisahkan pos keuangan pribadi, usaha, dan kolaborasi rumah tangga. |
| **Motion Presets (`src/motion/presets.ts`, `<Reveal>`, `motion:check`) & Selective Font Bundling** | Disiplin animasi yang ringan dan ukuran bundle terkendali. |

### 4.2 PERBAIKI & SEDERHANAKAN (Fix, Unify & Harden)
| Area | Tindakan Konkret |
|---|---|
| **Design System & Theme** | Perbaiki bobot `mix()`, memoize `useTheme()`, perbaiki `TextSize` dinamis, seragamkan komponen panel/hero/footer, hilangkan lingkaran aura solid `ScreenShell`, dan pasang `ToastHost` global. |
| **Navigasi & Layout** | Perbaiki indeks tab aktif, sembunyikan `CustomTabBar` pada layar anak / beri clearance penuh untuk `CommandBar`, tambah tombol kembali `SettingsScreen`, perbaiki `BentoGrid` 2-kolom untuk 360dp+, dan tambah Wallet Switcher di `ContextSheet`. |
| **3 Jalur Input Transaksi** | Perbaiki handoff `"Lanjutan"`, keypad & backspace & pemilih dompet di `QuickAddSheet`, 1-ketuk kamera + pemilih dompet + upload pasca-konfirmasi + regex struk Indonesia di `OcrScan`, serta format titik ribuan di `CommandBar`. |
| **Unifikasi Kategori** | Satu skema ID kategori kanonis di seluruh aplikasi (`CommandBar`, `QuickAdd`, `CategoryPicker`, `Budget`, `OCR`, `Report`, `Insight`) dengan migrasi data eksisting. |
| **Sync, SQLite & Performa** | Pakai `runInTransaction` di semua mutasi/sync, serikan `realtimeHandler`, lindungi `pending_*` di `pullChanges`, tambah paginasi + cursor per tabel + tombstone + kolom `receipt_id`/`source`, pisahkan `loadWallets()` lokal dari sync jaringan. |
| **Keamanan & Privasi** | Kunci Edge Function push dengan JWT + cek otorisasi, pindahkan sesi Supabase ke `expo-secure-store`, perbaiki persistensi & loop biometrik + fallback PIN, bersihkan total data saat logout, buat Edge Function `delete-account` aman, dan validasi undangan shared wallet dengan token bertanggal kedaluwarsa. |
| **Akurasi Data & Ekspor** | Query SQLite langsung untuk `SparklineBentoTile` (7H/30H/90H) & `ExportDataScreen`, perbaiki `fetchDebtSummary`, pro-rata bulan berjalan di `analytics.ts`, catch-up + fix Feb 31 di `recurringProcessor`, dan escape HTML/CSV. |
| **Paritas iOS** | Lengkapi konfigurasi iOS di `app.json`, perbaiki `DateTimePicker` iOS, safe area semua bottom sheet, iOS CSV UTI, Face ID / Touch ID (`NSFaceIDUsageDescription`), dan back navigation. |

### 4.3 HAPUS / GABUNGKAN / TANGGUHKAN (Cut Bloat — YAGNI)
| Item | Keputusan | Alasan |
|---|---|---|
| **Multi-Profile (`useProfileStore` / banyak profil per akun)** | **Hapus / Deprecate** | Tidak memiliki UI CRUD, tidak terisolasi di budget/recurring, dan justru merusak data saat sync. Digantikan sepenuhnya oleh **Multi-Wallet + Shared Wallets**. |
| **`src/motion/masterTimeline.ts` (310 LOC)** | **Hapus (Fase 0)** | Hanya dipakai di 1 komponen (`OnboardingSlide`) dan menyebabkan crash P0. Ganti dengan `presets.ts` + `<Reveal>`. |
| **Rute Navigasi Duplikat** | **Hapus (Fase 1)** | Hapus root `Budget` & `Savings` stack serta `DebtList`/`AddDebt`/`DebtDetail` dari `TransactionStackNavigator`; konsolidasikan seluruhnya di `TargetStackNavigator`. Pindahkan pintu masuk `RecurringTransaction` ke tab `Transaksi`. |
| **Target Web (`react-dom`, `react-native-web`)** | **Hapus (Fase 1)** | Scope produk adalah Android & iOS native; mengurangi bloat dependensi dan kebingungan arsitektur. |
| **Dead Code, Log & Dokumen Usang** | **Hapus** | `NavigationBar.tsx`, `Card.tsx`, `ProfileSwitcher.tsx`, `hooks/useTheme.ts`, `exportUtils.ts` (+ test-nya), `.codex-logs/*`, `supabase_complete_reset_v3.sql`, dan seluruh PRD/audit lama (dibersihkan bersamaan dengan rilis PRD v4 ini). |
| **AI Chatbot, Gamifikasi/Badge, Multi-Currency, Open Banking** | **Tangguhkan (v5+)** | Di luar *core loop* saat ini; berisiko menambah biaya server, kompleksitas UI, dan utang perawatan sebelum PMF inti tervalidasi. |

### 4.4 TAMBAHKAN (High-ROI Additions — Fase 2)
| ID | Fitur Baru | Nilai Produk |
|---|---|---|
| **F1** | **Transfer Antar-Dompet** | Menutup celah terbesar aplikasi multi-dompet: pindah dana (Bank → E-Wallet/Tunai) akurat tanpa merusak total pemasukan/pengeluaran. |
| **F2** | **Anggaran Bersama (Shared Budget)** | Mengaktifkan kolom `budgets.wallet_id` yang sudah ada agar pasangan/keluarga bisa memantau batas pengeluaran rumah tangga bersama. |
| **F3** | **Full Backup & Restore JSON** | Melindungi pengguna *offline-first* lewat ekspor/impor utuh seluruh tabel lokal tervalidasi (bukan hanya 2 tabel tanpa restore). |
| **F4** | **Shared Goal Collaboration Utuh** | Riwayat kontribusi per anggota + kejelasan peran (`owner` / `editor` / `viewer`) di `SavingDetailScreen`. |
| **F5** | **Live Push Notification E2E & Background Recurring** | Mengaktifkan reminder jatuh tempo/anggaran/kontribusi shared wallet di perangkat nyata dan eksekusi transaksi berulang yang andal. |

---

## 5. Arsitektur Informasi (IA) & Navigasi Target

### 5.1 Peta Navigasi Tunggal (Bebas Duplikasi Rute)

```mermaid
flowchart TD
    Root["RootNavigator (Biometric/PIN Gate + Global ToastHost)"]

    subgraph Auth["Unauthenticated Stack"]
        Onboarding["Onboarding (4 Slide Ringkas, Tanpa masterTimeline)"]
        Login["Login"]
        Register["Register"]
        Forgot["ForgotPassword"]
    end

    subgraph Main["Authenticated — TabNavigator (4 Tab + Center [+] QuickAddSheet)"]
        T1["Tab 1: Beranda (DashboardScreen + Sticky CommandBar)"]
        T2["Tab 2: Transaksi (TransactionStack)"]
        T3["Tab 3: Target (TargetStack)"]
        T4["Tab 4: Laporan (ReportScreen)"]
    end

    subgraph TxStack["TransactionStack (TabBar disembunyikan di child)"]
        TxList["TransactionList (+ tombol Transaksi Berulang)"]
        TxAdd["AddTransaction (Expense · Income · Transfer)"]
        TxDetail["TransactionDetail"]
        TxOcr["OcrScan (Modal, Direct Camera Option)"]
        TxRec["RecurringTransaction"]
    end

    subgraph TargetStack["TargetStack (TabBar disembunyikan di child)"]
        TargetHub["TargetHub (Tabungan · Utang & Piutang · Anggaran)"]
        GoalAdd["AddSavingGoal"]
        GoalDetail["SavingDetail (+ Riwayat Anggota & Hapus)"]
        DebtAdd["AddDebt"]
        DebtDetail["DebtDetail"]
    end

    subgraph RootModals["Root Stack (Diakses dari ContextSheet & Deep Links)"]
        Wallets["WalletStack: WalletList · AddWallet · QRScanner · JoinWallet"]
        Settings["SettingsStack: SettingsMain (dgn Back) · Profile · Notifications · Categories · ExportBackup"]
        Insight["InsightDetail"]
    end

    Root --> Auth
    Root --> Main
    Root --> RootModals
    T2 --> TxStack
    T3 --> TargetStack
```

### 5.2 Aturan Navigasi & Visibilitas Chrome
1. **Tab Bar Hanya di 4 Root Tab:** `CustomTabBar` hanya tampil di `Dashboard`, `TransactionList`, `TargetHub`, dan `ReportScreen`. Seluruh layar anak (`AddTransaction`, `TransactionDetail`, `OcrScan`, `RecurringTransaction`, `AddSavingGoal`, `SavingDetail`, `AddDebt`, `DebtDetail`) **menyembunyikan `CustomTabBar`** secara otomatis sehingga footer aksi utama tidak pernah tertimpa.
2. **Clearance `CommandBar` di Beranda:** `CommandBar` diposisikan dengan margin bawah eksplisit sebesar `Layout.tabBarTotalHeight + insets.bottom` (dan naik mengikuti keyboard via `KeyboardAvoidingView` pada Android & iOS).
3. **`ToastHost` Global:** Dipindahkan dari `DashboardScreen` ke level `RootNavigator`/`App.tsx` dengan `zIndex` di atas tab bar dan bottom sheet agar toast (termasuk *"Urungkan"*) tampil di layar mana pun.
4. **Deep Linking & Notifikasi Tunggal:** Seluruh tautan `tabungin://` dan tap notifikasi (budget, tabungan, utang, shared wallet) diarahkan ke `Main > Targets > ...` atau `Wallets > ...` (tidak ada lagi route `Budget`/`Savings` terpisah di root, serta hapus `NotFound: '*'` yang yatim). Perbaiki `wallets/edit/:walletId` agar `AddWalletScreen` memuat dompet berdasarkan `walletId`.
5. **`TargetHub` Mendukung `initialSegment`:** Mengetuk `BudgetRingBentoTile` di Beranda membuka `TargetHub` langsung pada segmen **`Anggaran`** (bukan selalu `Tabungan`), dan mengetuk `GoalProgressBentoTile` membuka segmen **`Tabungan`**.
6. **`ContextSheet` Lengkap:** Menampilkan identitas akun, **Pemilih Dompet Aktif (Semua Dompet / dompet tertentu)**, Dompet & Berbagi, Notifikasi (dengan badge), dan Setelan. Tidak ada lagi bagian pemilih profil.

---

## 6. Spesifikasi Perbaikan & Standar UI/UX (Android + iOS)

### 6.1 Design System, Warna & Tipografi
- **Perbaikan `mix()` (`src/store/useThemeStore.ts`):** Balik rumus/argumen agar `mix(tintColor, baseSurface, 0.08)` menghasilkan **8% tint + 92% base surface** (bukan sebaliknya). Verifikasi rasio kontras WCAG AA (≥ 4.5:1 teks normal, ≥ 3:1 teks besar/ikon) pada mode terang dan gelap di seluruh komponen (`Input`, `StatePanel`, `EmptyState`, `Toast`, `SegmentedControl`, `FilterBar`, `QuickAddSheet`, `OcrScanScreen`).
- **Memoization `useTheme()`:** Bungkus seluruh token turunan (`colors`, `gradients`, `shadow`) dengan `useMemo` berdasarkan `[resolvedMode, accentColor, textScale]`; hilangkan mutasi side-effect saat render; gunakan selector Zustand spesifik agar tidak memicu re-render global.
- **Skala Teks Dinamis (`TextSize`):** Hilangkan ketergantungan getter global `FontSize` di dalam module-scope `StyleSheet.create`. Seluruh ukuran font dibaca dari `useTheme().typography` atau `getStyles(colors, textScale)` yang di-memoize, dan wajib lulus uji 130% *system font scale*.
- **Konsolidasi Komponen Visual:**
  - Hapus 2 lingkaran aura solid di `ScreenShell` (ganti dengan latar bersih atau gradient halus opacity ≤ 0.08 tanpa worklet JS-variable bug); pastikan `ScreenShell` default `topInset={false}` bila memakai `AppScreenHeader`, dan hapus duplikasi `<StatusBar>` (cukup satu di `App.tsx`).
  - Standarkan 1 pola header (`AppScreenHeader`), 1 pola footer aksi (`PrimaryActionBar`), 1 pola panel konten (`ContentPanel` / `BentoTile`), dan perbaiki warna border dock (`colors.border`, bukan `colors.energeticBorder` oranye).
- **Perbaikan `BentoGrid` (`src/components/common/BentoGrid.tsx`):** Ganti perhitungan persentase rapuh `'48.5%'` dengan layout baris eksplisit (`flexDirection: 'row', gap: 12` dengan tiap tile `flex: 1`) atau `useWindowDimensions` terukur agar 2 kolom selalu presisi dari **320dp hingga 430dp+** tanpa overflow atau ruang kosong.

### 6.2 Konsistensi 3 Jalur Input Transaksi
- **Standar Ikon Arah Global:**
  - **Pemasukan:** `arrow-down-left` / `arrow-down-bold` (uang masuk ke dompet) + warna `colors.success` (`+Rp`).
  - **Pengeluaran:** `arrow-up-right` / `arrow-up-bold` (uang keluar dari dompet) + warna `colors.danger` (`-Rp`).
  - **Transfer:** `swap-horizontal` + warna `colors.info` / `colors.primary`.
  - Terapkan seragam di `QuickAddSheet`, `AddTransactionScreen`, `TransactionItem`, `RecentTransactionsBentoTile`, `RecurringTransactionScreen`, dan `ReportScreen`.
- **`QuickAddSheet` (Perbaikan Menyeluruh):**
  - Tata letak keypad standar: baris 1–3 (`1..9`), baris 4 **`[000] [0] [⌫]`**.
  - Tombol `⌫` menghapus **1 digit terakhir** (`slice(0, -1)`); *long-press* `⌫` mengosongkan seluruh nominal.
  - Tambah **Wallet Pill Selector** (default: dompet aktif / dompet default; 1 ketuk ganti dompet).
  - Chip kategori diambil dari `useCategoryStore` (termasuk kategori kustom, urut berdasarkan pemakaian terakhir/default), dan **otomatis reset** ke kategori valid pertama saat berpindah Pengeluaran ↔ Pemasukan.
  - Tombol `"Lanjutan"` **selalu aktif** (termasuk saat nominal Rp0) dan mengirim `{ type, amount, category, walletId, note }` ke `AddTransactionScreen`.
  - Tata letak baris aksi responsif untuk layar 360dp (ikon kamera compact + `"Lanjutan"` + tombol utama `"Simpan"` dengan `flex: 1`) dan menghormati `insets.bottom`.
- **`CommandBar`:**
  - Mendukung format titik ribuan Indonesia (`"28.000 kopi"`, `"1.500.000 sewa kos"`), singkatan (`rb`, `k`, `jt`), dan memetakan kategori ke **canonical category ID** + membaca kategori kustom di `CategoryQuickSheet`.
  - Menampilkan pesan ramah jika belum ada dompet (tidak sekadar bergetar diam).
  - Setelah simpan, menyegarkan saldo dompet lokal dan ring anggaran seketika tanpa menunggu jaringan.
- **`OcrScanScreen` & `OcrConfirmationForm`:**
  - Pengguna yang sudah pernah melihat panduan (`hasSeenOcrTips` di penyimpanan lokal) langsung masuk ke **Kamera Viewfinder** dalam 1 ketuk (tombol bantuan `?` tetap tersedia di viewfinder).
  - Tambah **Pemilih Dompet** di `OcrConfirmationForm` sebelum *"Simpan transaksi"*.
  - Tombol *"Lewati scan, isi transaksi manual"* menavigasi langsung ke `AddTransaction` (bukan sekadar `goBack()`).
  - Selaraskan copy privasi berdasarkan setting `saveReceiptImages` sebenarnya (tidak kontradiktif), perbaiki typo `"jpeg/UKURAN"`, dan perbaiki double-haptic serta 1-ketuk edit tanggal.
- **`AddTransactionScreen`:**
  - Membaca penuh seluruh `route.params` (`type`, `amount`, `category`, `walletId`, `note`, `ocrPrefill`).
  - Memperbaiki `DateTimePicker` iOS (modal sheet dengan tombol *"Selesai"* atau `display="inline"` agar tidak menutup saat roda diputar).
  - Membungkus `handleSave` dengan `try/catch` + umpan balik error yang jelas.

### 6.3 Perbaikan Layar Spesifik, Copywriting & Aksesibilitas
- **Bahasa Indonesia Baku & Tanpa Jargon Internal:**
  - Ganti seluruh label Inggris mentah: `"today"/"week"/"month"` → `"Hari ini"/"Minggu ini"/"Bulan ini"`, `"Income"/"Expense"` → `"Pemasukan"/"Pengeluaran"`, `"GENERAL"/"CASH"` → `"Umum"/"Tunai"`, `"daily"/"weekly"/"monthly"` → `"Harian"/"Mingguan"/"Bulanan"`, `"3months"` → `"3 Bulan"`.
  - Seragamkan terminologi: gunakan **"Anggaran"** (bukan campur *"Budget"*) dan **"Setelan"** (bukan campur *"Pengaturan"*).
  - Hapus copy internal PM (*"Mission Control"*, *"command center"*, *"Flow dibuat cepat untuk Android"*) dari `OnboardingScreen`, `LoginScreen`, dan `RegisterScreen`.
- **`BudgetScreen`:** Form pembuatan anggaran dipindah ke modal/bottom sheet yang dipicu tombol `+` di header; daftar anggaran aktif dan ringkasan kesehatan langsung tampil di atas lipatan. Kategori diambil dari `useCategoryStore`.
- **`TransactionDetailScreen`:** Hilangkan pengulangan nominal (2×) dan tanggal (3×) serta duplikasi tombol Edit; tambahkan fallback query `getTransactionById` dari SQLite; tampilkan pratinjau struk (jika ada `receipt_id`).
- **`TransactionListScreen`:** Hapus tombol Back di root tab; ringkas header filter + summary strip agar daftar transaksi mendapat ruang ≥ 65% layar; tampilkan tanda `+/-` eksplisit pada arus bersih; hilangkan debounce 350ms pada ketukan filter chip (debounce hanya untuk ketikan pencarian).
- **`DebtDetailScreen` & `AddDebtScreen`:** Copy dinamis mengikuti tipe (**Utang** vs **Piutang**); jangan mereset `status` menjadi `'active'` saat mengedit utang lunas; perbaiki warna teks tombol hijau (`colors.textInverse`); bungkus dengan `KeyboardAvoidingView`; hapus placeholder email undangan yang tidak ada fiturnya.
- **`SavingDetailScreen`:** Tambahkan aksi **Hapus Target** (dengan dialog konfirmasi & proteksi hak akses shared goal) dan tampilkan state error/kosong bila `goalId` tidak ditemukan (tidak memuat selamanya).
- **`CategoryManagementScreen` & `JoinWalletScreen`:** Bungkus modal/form dengan `ScrollView` + `KeyboardAvoidingView`.
- **Aksesibilitas & Reduced Motion:**
  - Pasang `useReducedMotion()` pada `TabNavigator`, `Button`, `SavingListScreen`, `SavingDetailScreen`, `DebtListScreen`, `DebtDetailScreen`, dan perbaiki `AnimatedCurrency` (gunakan `<TextInput editable={false}>` atau state diskrit dengan fallback reduced-motion).
  - Pastikan semua kontrol mematuhi `hapticEnabled`, target sentuh ≥ 44×44pt (iOS) / 48×48dp (Android), dan *VoiceOver/TalkBack* `accessibilityLabel` pada tombol tutup/ikon.

---

## 7. Spesifikasi Fitur Baru (Functional Requirements & AC)

### F1 — Transfer Antar-Dompet
- **User Story:** Sebagai pengguna multi-dompet, saya ingin mencatat perpindahan dana dari satu dompet ke dompet lain (misalnya BCA → Tunai atau BCA → GoPay) agar saldo kedua dompet akurat tanpa menggelembungkan total pemasukan dan pengeluaran saya.
- **Aturan Bisnis:**
  1. `AddTransactionScreen` menyediakan 3 segmen tipe: **Pengeluaran · Pemasukan · Transfer**.
  2. Mode **Transfer** memilih **Dompet Asal (`wallet_id`)** dan **Dompet Tujuan (`to_wallet_id`)**; validasi menolak dompet asal = dompet tujuan, serta menolak transfer lintas dompet jika pengguna hanya `viewer` pada salah satu dompet bersama.
  3. Di SQLite & Supabase, transfer disimpan sebagai 1 transaksi dengan `type = 'transfer'`, `wallet_id` (sumber), `to_wallet_id` (tujuan), opsional `admin_fee` (atau biaya admin otomatis dicatat sebagai pengeluaran kategori *Biaya Admin* terpisah jika diisi — default 0).
  4. Secara atomik di dalam `runInTransaction`: kurangi saldo `wallet_id` sebesar `amount`, tambah saldo `to_wallet_id` sebesar `amount`. Edit/hapus transfer membalik perubahan saldo kedua dompet secara atomik.
  5. Seluruh agregasi **Total Pemasukan**, **Total Pengeluaran**, **Sparkline Arus Kas**, **Laporan Kategori**, dan **Progres Anggaran** **mengecualikan** `type = 'transfer'`.
- **Acceptance Criteria:**
  - [ ] Transfer Rp500.000 dari BCA ke Tunai mengurangi saldo BCA Rp500.000 dan menambah Tunai Rp500.000 dalam 1 transaksi atomik.
  - [ ] Total Pemasukan & Pengeluaran bulan berjalan di Beranda dan Laporan tidak berubah akibat transfer.
  - [ ] Menghapus transaksi transfer mengembalikan saldo kedua dompet ke kondisi semula dan tersinkronisasi ke Supabase.

### F2 — Anggaran Bersama (Shared Budget)
- **User Story:** Sebagai anggota dompet bersama, saya ingin menetapkan anggaran bulanan khusus untuk dompet rumah tangga agar seluruh anggota dapat memantau sisa anggaran bersama secara transparan.
- **Aturan Bisnis:**
  1. Setiap anggaran memiliki `wallet_id` opsional: `NULL` berarti **Anggaran Pribadi (lintas semua dompet pribadi)**, sedangkan `wallet_id = <id>` berarti **Anggaran Dompet Tertentu** (termasuk dompet bersama).
  2. Penghitungan realisasi anggaran (`spent`) menjumlahkan transaksi `type = 'expense'` pada bulan/tahun & `category_id` kanonis yang sama, terfilter sesuai `wallet_id` anggaran (atau seluruh dompet pribadi bila `wallet_id IS NULL`).
  3. Hanya `owner` dan `editor` dompet bersama yang dapat membuat/mengubah anggaran dompet tersebut; `viewer` hanya melihat progres.
  4. `UNIQUE` constraint anggaran diubah menjadi parsial/aktif (`category_id, month, year, COALESCE(wallet_id, '')` hanya untuk baris tidak terhapus / `is_deleted = 0`) sehingga membuat ulang anggaran setelah dihapus tidak lagi error.
- **Acceptance Criteria:**
  - [ ] Pengguna dapat memilih ruang lingkup *"Semua Dompet Pribadi"* atau dompet spesifik saat membuat anggaran.
  - [ ] Pengeluaran anggota lain di dompet bersama otomatis memperbarui progres Shared Budget setelah sync/realtime.
  - [ ] Membuat ulang anggaran untuk kategori & bulan yang pernah dihapus berhasil tanpa konflik `UNIQUE`.

### F3 — Full Backup & Restore JSON (+ Perbaikan Ekspor PDF/CSV)
- **User Story:** Sebagai pengguna *offline-first*, saya ingin mencadangkan seluruh data keuangan saya dalam satu file JSON dan memulihkannya kapan saja (misalnya saat ganti perangkat), serta mengekspor laporan CSV/PDF yang lengkap dan aman.
- **Aturan Bisnis:**
  1. `ExportDataScreen` dan `ReportScreen` membaca data langsung dari **SQLite** (bukan slice in-memory Zustand), dengan pilihan rentang tanggal eksplisit (*Bulan Ini*, *3 Bulan*, *Tahun Ini*, *Semua Waktu*).
  2. Satu modul tunggal `src/utils/exportData.ts` menangani PDF, CSV, dan Backup JSON:
     - Semua teks pengguna di HTML PDF wajib melalui `escapeHtml()`.
     - Semua sel CSV wajib melalui escaping kutip ganda `""` dan penetralan formula Excel (`=`, `+`, `-`, `@` diawali `'`).
     - UTI iOS diperbaiki menjadi `'public.comma-separated-values-text'` dan dicek dengan `Sharing.isAvailableAsync()`.
  3. **Backup JSON (v2 schema):** Mengekspor manifest `{ schemaVersion: 16, exportedAt, appVersion, tables: { wallets, transaction_categories, transactions, budgets, saving_goals, saving_logs, debts, debt_payments, recurring_transactions, receipts } }` (metadata struk; gambar opsional).
  4. **Restore JSON:** Menggunakan document picker, memvalidasi format & versi skema sebelum menulis, menampilkan ringkasan jumlah data yang akan dipulihkan, dan menjalankan impor secara atomik dalam `runInTransaction` (mode *Gabungkan / Upsert berdasarkan ID* atau *Timpa Data Lokal* dengan konfirmasi ganda).
- **Acceptance Criteria:**
  - [ ] Ekspor CSV/PDF bekerja walau pengguna belum pernah membuka tab Transaksi dan memuat seluruh data dalam rentang yang dipilih.
  - [ ] File backup JSON mencakup 10 tabel domain utama dan berhasil dipulihkan kembali ke perangkat bersih dengan saldo & riwayat identik.
  - [ ] Karakter `<script>`, `"`, dan `=SUM(A1)` pada catatan transaksi ter-escape aman pada output PDF dan CSV di Android & iOS.

### F4 — Shared Goal Collaboration Utuh
- **User Story:** Sebagai anggota dompet bersama yang menabung untuk tujuan bersama, saya ingin melihat siapa menyetor berapa dan kapan, serta memahami hak akses saya pada target tersebut.
- **Aturan Bisnis:**
  1. `saving_logs` menyimpan `actor_user_id` & `actor_name` (atau di-resolve dari `wallet_members`/auth) saat setoran/penarikan dibuat.
  2. `SavingDetailScreen` menampilkan:
     - Ringkasan kontribusi per anggota (bar proporsional / daftar kontributor) khusus untuk target yang terhubung ke dompet bersama.
     - Badge peran pengguna saat ini (`Pemilik`, `Editor`, `Hanya Lihat`) dan menonaktifkan tombol `+ Tambah Tabungan` / `Edit` / `Hapus` untuk peran `viewer` (baik di UI maupun RLS server).
     - Tombol **Hapus Target** (hanya untuk `owner`, dengan konfirmasi jelas).
- **Acceptance Criteria:**
  - [ ] Setiap setoran pada Shared Goal menampilkan nama kontributor dan timestamp di `SavingDetailScreen`.
  - [ ] Pengguna dengan peran `viewer` melihat progres & riwayat kontribusi tetapi tidak dapat menambah setoran, mengedit, atau menghapus target.

### F5 — Live Push Notification E2E & Background Recurring
- **User Story:** Sebagai pengguna aktif, saya ingin menerima pengingat jatuh tempo utang/anggaran dan aktivitas dompet bersama tepat waktu di Android & iOS, serta transaksi berulang tercatat otomatis walau aplikasi tidak dibuka beberapa hari.
- **Aturan Bisnis:**
  1. Edge Function `send-push-notification` yang telah diamankan (lihat §9.1) di-deploy bersama migrasi `user_devices` dan diuji E2E di perangkat fisik Android (FCM) dan iOS (APNs).
  2. `recurringProcessor.ts`:
     - Melakukan **catch-up loop** untuk semua jadwal yang terlewat hingga `Date.now()` (dengan batas aman misal maks 24 siklus per eksekusi untuk mencegah loop tak terbatas).
     - Memperbaiki perhitungan tanggal bulanan (misal 31 Jan → 28/29 Feb → 31 Mar, tidak lompat ke Maret/April).
     - Menetapkan `wallet_id: recurring.wallet_id ?? null` (bukan `''`) dan `source: 'recurring'`.
     - Dijadwalkan via `expo-background-fetch` / `expo-task-manager` (best-effort OS) **dan** tetap dijalankan idempoten saat app dibuka / kembali ke foreground.
- **Acceptance Criteria:**
  - [ ] Push notifikasi aktivitas dompet bersama diterima di perangkat fisik Android & iOS ketika app dalam kondisi background/tertutup.
  - [ ] Transaksi berulang bulanan tanggal 31 yang terlewat 2 bulan otomatis menghasilkan 2 transaksi dengan tanggal valid (`28/29 Feb`, `31 Mar`) tanpa duplikasi atau crash transaksi SQLite.

---

## 8. Arsitektur Teknis, Skema Data (v16) & Sync Engine

### 8.1 Penghapusan Multi-Profile → Model Multi-Wallet + Shared Wallets (Migrasi v16)
Untuk menghapus kompleksitas `profiles` tanpa kehilangan satu pun data pengguna lama:
1. **Migrasi SQLite v15 → v16 (Idempoten, Atomic):**
   - Menyatukan seluruh baris lokal `wallets`, `transactions`, `budgets`, `saving_goals`, `debts`, `receipts` dari profil mana pun ke akun tunggal pengguna aktif (tanpa menghapus transaksi/dompet apa pun — dompet dari profil kedua tetap utuh sebagai dompet terpisah dengan nama aslinya).
   - Menambahkan kolom `to_wallet_id TEXT` pada `transactions` (untuk F1 Transfer).
   - Menambahkan kolom `actor_name TEXT` pada `saving_logs` (untuk F4 Shared Goal).
   - Memperbaiki tipe kolom `wallet_goals_shared.updated_at` (`INTEGER`) dan menghapus `UNIQUE(category, month, year)` lama pada `budgets` menjadi indeks unik parsial `WHERE sync_status != 'pending_delete'`.
   - Menghentikan pemakaian `useProfileStore` dan tabel `profiles` sebagai pemisah data di UI/query; mempertahankan 1 baris profil internal minimal hanya jika dibutuhkan FK legacy di Supabase sampai migrasi server tuntas (dengan kontrak ketat: **1 `user_id` = 1 `profile_id`**, tidak ada lagi `DELETE FROM profiles` pada `syncProfile.ts`).
2. **Migrasi Supabase (`20261207_v4_schema_parity.sql`):**
   - Menambahkan kolom `receipt_id TEXT`, `source TEXT DEFAULT 'manual'`, dan `to_wallet_id UUID REFERENCES public.wallets(id)` pada `public.transactions`.
   - Menambahkan kolom `wallet_id UUID REFERENCES public.wallets(id)` pada `public.budgets` dengan RLS akses dompet bersama.
   - Menambahkan kolom `actor_name TEXT` pada `public.saving_logs`.
   - Menambahkan tabel `wallet_invites` (`token`, `wallet_id`, `role`, `expires_at`, `max_uses`, `created_by`) + RPC `redeem_wallet_invite(token)` untuk menutup celah self-join UUID.
   - Memperbarui indeks dan `deleted_at BIGINT` (soft-delete tombstone) di seluruh tabel yang disinkronkan.

### 8.2 Unifikasi Skema Kategori Kanonis
- **Sumber Kebenaran Tunggal:** Setiap kategori (bawaan maupun kustom) memiliki **1 ID kanonis** (slug stabil untuk kategori sistem, misal `cat_food`, `cat_transport`, `cat_salary`; UUID untuk kategori kustom di `transaction_categories`).
- **Migrasi Data Lama (v16):** Skrip pemetaan satu kali mengubah seluruh `transactions.category`, `budgets.category`, dan `recurring_transactions.category` yang masih berisi slug lama (`'food'`), nama Indonesia (`'Makan & Minum'`, `'Pemasukan'`, `'Bonus'`), atau variasi kapitalisasi ke ID kanonis yang seragam.
- **Satu Resolver & Matcher:** Gabungkan kamus di `commandKeywords.ts`, `categoryMatcher.ts`, `categoryResolver.ts`, dan `categories.ts` agar `CommandBar`, `QuickAddSheet`, `CategoryPicker`, `BudgetScreen`, dan `OCR` semuanya membaca & menyimpan ID kanonis yang sama.

### 8.3 Kontrak Baru Sync Engine & Konkurensi SQLite

```mermaid
sequenceDiagram
    participant UI as Screen / Store
    participant DB as SQLite (runInTransaction)
    participant Sync as SyncOrchestrator (Serialized)
    participant Supa as Supabase Postgres

    UI->>DB: Mutasi lokal (atomic mutex)
    DB-->>UI: Selesai instan (<16ms, tanpa tunggu jaringan)
    UI--)Sync: Trigger sync latar belakang (debounced)
    Sync->>DB: Baca pending_create / pending_update / pending_delete
    Sync->>Supa: Push (.upsert() untuk create, .update() dgn soft-delete tombstone)
    Supa-->>Sync: Konfirmasi + server_updated_at
    Sync->>DB: Tandai synced (atomic)
    Sync->>Supa: Pull per tabel (cursor per-tabel + paginasi 500/page)
    Supa-->>Sync: Delta rows + deleted_at tombstones
    Sync->>DB: Upsert selektif (SKIP baris lokal pending_*, pertahankan image_uri lokal)
```

**Aturan Wajib Sync Engine:**
1. **Mutex Tunggal (`runInTransaction`):** Seluruh query multi-langkah (`insertTransaction`, `updateTransaction`, `deleteTransaction`, `recurringProcessor`, `walletSharingService`, `categoryQueries`, `debtQueries`, `savingQueries`, `pullChanges`) wajib memakai `runInTransaction(db, ...)` dari `src/database/transaction.ts`.
2. **Realtime Terserialisasi:** `realtimeHandler.ts` wajib memanggil pull melalui `runSerializedSyncTask` dan menghormati seluruh status `pending_create`, `pending_update`, `pending_delete`.
3. **Anti-Overwrite & Preservasi Kolom Lokal:** `pullChanges` tidak boleh memakai `INSERT OR REPLACE` mentah. Wajib memakai `INSERT ... ON CONFLICT(id) DO UPDATE ... WHERE sync_status = 'synced'` dan tidak menimpa kolom lokal `receipts.image_uri`.
4. **Paginasi, Cursor Per Tabel & Tombstone:** Pull dilakukan per tabel dengan cursor `server_updated_at` masing-masing (disimpan per `user_id`), paginasi loop 500 baris hingga habis, dan menerapkan `deleted_at IS NOT NULL` untuk menghapus data lokal yang dihapus di perangkat lain.
5. **Idempotent Push:** `pending_create` dikirim menggunakan `.upsert()` (bukan `.insert()`) agar retry pasca-putus jaringan tidak macet pada error `23505`. Update lokal pada baris `pending_create` wajib mempertahankan status `pending_create` (tidak ditimpa menjadi `pending_update`).
6. **Filter Status Anggota Dompet:** Seluruh query lokal (`fetchWallets`, `applyAccessibleTransactionScope`, `fetchSavingGoals`, `fetchBudgets`) wajib menyertakan `wallet_members.status = 'active'`.
7. **Pemicu Sync Merata:** `useSavingStore`, `useBudgetStore`, `useDebtStore`, dan `useRecurringStore.toggleRecurringTransaction` wajib memicu background `syncDatabase()` setelah mutasi lokal.
8. **Performa Query & Store:**
   - Pisahkan `useWalletStore.loadWallets()` (baca SQLite lokal saja) dari `syncWalletsFromServer()` (dijalankan oleh SyncOrchestrator / pull-to-refresh).
   - Hilangkan N+1 di `budgetQueries` (1 query agregat `GROUP BY category`) dan `fetchMonthlyData` (1 query agregat 6 bulan).
   - `SparklineBentoTile` membaca query agregat harian SQLite khusus 7H / 30H / 90H (bukan 5 baris `recentTransactions`).
   - `notificationService.rescheduleAllReminders` hanya dijalankan saat jadwal berubah / app start (bukan setiap `loadGoals()`).

---

## 9. Keamanan, Privasi & Reliabilitas

### 9.1 Hardening Keamanan Wajib (Fase 0)
1. **Edge Function `send-push-notification`:**
   - Wajib memverifikasi header `Authorization: Bearer <jwt>` menggunakan `supabaseClient.auth.getUser()`.
   - Hapus kemampuan mengirim ke `tokens` atau `emails` sembarang. Server menentukan penerima berdasarkan **event terotorisasi** (misalnya `wallet_id` tempat pemanggil adalah anggota aktif `status = 'active'`, atau `userId === caller.id` untuk reminder pribadi).
   - Tidak membocorkan status terdaftar/tidaknya email orang lain pada respons error.
2. **Penyimpanan Token Terenkripsi (`src/lib/supabase.ts`):**
   - Ganti adapter `AsyncStorage` Supabase Auth ke adapter berbasis `expo-secure-store` (dengan chunking untuk token > 2048 byte agar aman di iOS Keychain & Android Keystore).
3. **Biometric Lock + Fallback PIN/Sandi:**
   - Persistensi status `biometricEnabled` di `expo-secure-store`.
   - Sebelum mengaktifkan di `SettingsScreen`, wajib verifikasi `hasHardwareAsync()` & `isEnrolledAsync()` serta 1× prompt sukses (iOS Face ID memerlukan `NSFaceIDUsageDescription` di `app.json`).
   - Perbaiki `RootNavigator.tsx` agar prompt biometrik hanya dipicu sekali saat masuk/resume (tidak loop saat batal/gagal), dengan tombol *"Coba Lagi"* dan opsi **PIN lokal (4–6 digit ter-hash di SecureStore)** atau keluar akun.
4. **Sanitasi Logout Total:**
   - `clearAllData()` menghapus **semua tabel** termasuk `debts`, `debt_payments`, `receipts`, `recurring_transactions`, `transaction_categories`, `notifications`, `wallet_goals_shared`, `wallet_members`, `wallets`, `saving_logs`, `saving_goals`, `budgets`, `transactions`.
   - `logout()` menghentikan semua channel Realtime, menghapus seluruh cursor sync & cache di `AsyncStorage`/`SecureStore`, menghapus folder lokal `{documentDirectory}/receipts/`, dan me-reset seluruh Zustand store ke state awal.
5. **Account Deletion Aman (`supabase/functions/delete-account`):**
   - Pindahkan logika penghapusan akun dari client ke Edge Function terautentikasi yang: (a) menghapus data pribadi milik `caller.id`, (b) menghapus keanggotaan `wallet_members` untuk dompet milik orang lain **tanpa menyentuh data dompet kolaborator**, (c) menghapus objek Storage milik pengguna, dan (d) memanggil `auth.admin.deleteUser(caller.id)`.
6. **Auth & Privasi OCR:**
   - Perbaiki urutan cek di `useAuthStore.register` agar alur konfirmasi email tidak terlewati; wajibkan re-autentikasi `oldPassword` pada `updatePassword`.
   - Gambar struk OCR **hanya** diunggah ke Supabase Storage *setelah* pengguna mengetuk *"Simpan transaksi"* (bukan saat masih di layar review), dan `discardReceipt` menghapus file lokal maupun remote bila ada.
   - Audit seluruh 9 fungsi `SECURITY DEFINER` di migrasi Supabase untuk memastikan `SET search_path = public` dan pemeriksaan `auth.uid()` ketat.
   - Hapus kredensial hardcoded dari `eas.json` (gunakan EAS Secrets / env).

### 9.2 Paritas Konfigurasi Android & iOS (`app.json`)
- Tambahkan blok `ios` lengkap di `app.json`: `bundleIdentifier: "com.tabungin.app"`, `buildNumber`, `supportsTablet: false`, `infoPlist` (`NSCameraUsageDescription`, `NSPhotoLibraryUsageDescription`, `NSFaceIDUsageDescription`), dan tambahkan plugin `expo-image-picker` ke `plugins`.
- Hapus dependensi Web (`react-dom`, `react-native-web`) dari `package.json`.

### 9.3 Observability & Quality Gates
- Integrasikan **Sentry (`@sentry/react-native`)** di `AppErrorBoundary` dan sync error handler (dengan scrubbing PII/nominal transaksi).
- Tambahkan **ESLint + Prettier** ke `package.json` dan `.github/workflows/ci.yml`; samakan versi Node CI dengan `scripts/explain-queries.mjs` (Node 22); tambahkan typecheck untuk `supabase/functions`.
- Perbaiki double-mock `AsyncStorage` dan tambahkan mock `isEnrolledAsync` di `jest.setup.ts`.
- Naikkan target coverage Jest bertahap: **29% (baseline) → 50% (Fase 1) → 70%+ (Fase 3)** + tambahkan **Maestro E2E** untuk 5 alur kritis di Android & iOS simulator.

---

## 10. Roadmap Eksekusi Bertahap (Fase 0 – Fase 3)

### Fase 0 — Emergency P0 Stabilization & Security Lock (Prioritas Mutlak)
*Tujuan: Menghilangkan seluruh crash, cacat visual kritis, lubang keamanan, dan risiko kehilangan data.*

| Tiket | Ringkasan Pekerjaan | Kriteria Selesai (DoD) |
|---|---|---|
| **P0-UI-01** | Hapus `masterTimeline.ts` & perbaiki crash `OnboardingScreen` pakai `presets.ts`/`Reveal` | Swipe, pilih warna, dan ketik target di Onboarding bebas crash di Android & iOS. |
| **P0-UI-02** | Perbaiki bobot `mix()` di `useThemeStore.ts` + kontras `Input`, `StatePanel`, `EmptyState`, `Toast` | Rasio kontras ≥ 4.5:1 di Light & Dark mode; tidak ada lagi latar 92% solid. |
| **P0-UI-03** | Perbaiki indeks tab aktif `TabNavigator.tsx`, sembunyikan tab bar di layar anak, beri clearance `CommandBar` & pindah `ToastHost` ke root | Hanya 1 tab aktif sesuai route; `CommandBar`, `ToastHost`, dan 4 footer form tidak tertimpa. |
| **P0-UI-04** | Perbaiki `BentoGrid` 2 kolom (360dp–430dp+), tombol kembali `SettingsScreen`, `AddTransaction` prefill `"Lanjutan"`, & `<Input>` password toggle | 2 tile sejajar di 360dp; Settings bisa keluar di iOS; `"Lanjutan"` meneruskan semua field; ikon mata sandi berfungsi. |
| **P0-SEC-01** | Kunci Edge Function `send-push-notification` (JWT + otorisasi relasi dompet) + audit `SECURITY DEFINER` RPCs | Request tanpa JWT / ke email non-anggota ditolak `401/403`. |
| **P0-SEC-02** | Pindahkan sesi Supabase ke `expo-secure-store`; perbaiki persistensi & loop biometrik + PIN fallback; perbaiki `register`/`updatePassword` | Sesi di SecureStore; biometrik bertahan pasca-restart tanpa loop; perangkat tanpa biometrik tertolak halus. |
| **P0-SEC-03** | Perbaiki `clearAllData()` + `logout()` total & buat Edge Function `delete-account` aman | Login user B di perangkat yang sama menampilkan 0 data user A; delete account tidak menyentuh shared wallet kolaborator. |
| **P0-DAT-01** | Terapkan `runInTransaction` di seluruh query/sync & serialisasi `realtimeHandler`; perbaiki `pullChanges` (anti-overwrite, paginasi, per-table cursor, tombstone, `receipt_id`/`source`), `pushChanges` (`.upsert()`, jaga `pending_create`) | 0 crash nested/concurrent SQLite; perubahan offline tidak tertimpa pull; >1000 baris tertarik penuh. |

### Fase 1 — Core UX Cohesion, Unifikasi Domain & Pembersihan Arsitektur
*Tujuan: Menyatukan kategori, memensiunkan Multi-Profile, memperbaiki ergonomi harian, dan mencapai paritas Android + iOS.*

| Tiket | Ringkasan Pekerjaan | Kriteria Selesai (DoD) |
|---|---|---|
| **P1-DOM-01** | Migrasi SQLite v16 + Supabase: **Hapus Multi-Profile** → model Multi-Wallet + Shared Wallets (tanpa kehilangan data lama); pensiunkan `useProfileStore` & `syncProfile` destruktif | Pengguna eksisting dengan 2 profil melihat seluruh dompet & transaksinya utuh dalam 1 akun. |
| **P1-DOM-02** | **Unifikasi 1 Skema ID Kategori Kanonis** + migrasi data lama di `transactions`, `budgets`, `recurring_transactions` | Transaksi dari CommandBar, QuickAdd, Manual, dan OCR selalu terhitung seragam di Anggaran & Laporan. |
| **P1-UI-01** | Perombakan `QuickAddSheet` (`[000][0][⌫]`, backspace 1 digit, pilih dompet, kategori dari store, reset tipe, `"Lanjutan"` aktif) + `CommandBar` (format titik ribuan, pesan tanpa dompet) | Catat transaksi via keypad/command bar < 5 detik di dompet pilihan mana pun. |
| **P1-UI-02** | Perbaikan `OcrScanScreen` & `receiptParser` (direct camera bagi returning user, pilih dompet, upload pasca-konfirmasi, fix regex diskon/tunai/Rp2.000/`1.000.00`/jam bertitik, selaraskan copy privasi) | Akurasi nominal ≥ 85% pada 30 struk uji; 0 kebocoran gambar cloud saat batal. |
| **P1-UI-03** | Konsolidasi navigasi (hapus root `Budget`/`Savings` & `Tx>DebtList`, pindahkan akses `Recurring` ke tab Transaksi, `initialSegment` di `TargetHub`, Wallet Switcher di `ContextSheet`, hapus `ScreenShell` solid aura, modal form di `BudgetScreen`) | 1 pintu per domain; ketuk Budget tile langsung buka segmen Anggaran. |
| **P1-UI-04** | Paritas iOS & Polish UI (`app.json` iOS, fix `DateTimePicker` iOS, `SegmentedControl` icon, konsistensi ikon arah & bahasa Indonesia baku, tombol hapus target di `SavingDetail`, copy Utang vs Piutang, `TextSize` dinamis, hapus `react-dom`/`react-native-web`) | Build Android & iOS berjalan mulus dengan 0 overflow di 360dp & iPhone SE/15. |
| **P1-DAT-01** | Perbaikan akurasi & performa: `SparklineBentoTile` query SQLite 7H/30H/90H, `fetchDebtSummary`, pro-rata `analytics.ts`, `streakCalculator`, `memoize useTheme()`, pisahkan `loadWallets()` lokal dari sync jaringan, hilangkan N+1 budget & monthly chart | Semua angka ringkasan & grafik cocok 100% dengan query SQLite; simpan transaksi lokal < 50ms. |

### Fase 2 — High-ROI Feature Completion
*Tujuan: Melengkapi fitur pembeda inti Tabungin agar siap penggunaan jangka panjang individu maupun rumah tangga.*

| Tiket | Ringkasan Pekerjaan | Kriteria Selesai (DoD) |
|---|---|---|
| **P2-F1** | **Transfer Antar-Dompet** (`type = 'transfer'`, `to_wallet_id`, atomic update 2 saldo, eksklusi dari income/expense) | Semua AC F1 terpenuhi + unit & integration test lulus. |
| **P2-F2** | **Anggaran Bersama (Shared Budget)** (`budgets.wallet_id`, RLS, filter dompet di UI, fix soft-delete `UNIQUE`) | Semua AC F2 terpenuhi + sync realtime antar anggota bekerja. |
| **P2-F3** | **Full Backup & Restore JSON** + konsolidasi ekspor PDF/CSV langsung dari SQLite dengan HTML/CSV escaping & iOS UTI valid | Semua AC F3 terpenuhi di Android & iOS. |
| **P2-F4** | **Shared Goal Collaboration** (`actor_name`, ringkasan kontributor, penegakan peran `owner/editor/viewer`, token undangan `wallet_invites`) | Semua AC F4 terpenuhi; undangan lama/kadaluarsa ditolak server. |
| **P2-F5** | **Live Push Notification E2E & Background Recurring** (deploy Edge Function + `pg_cron`, catch-up recurring + fix Feb 31 + `expo-background-fetch`) | Semua AC F5 terverifikasi di perangkat fisik Android & iOS. |

### Fase 3 — Quality Gates, Observability & Validasi Pengguna Nyata
*Tujuan: Memastikan kualitas rilis produksi dan memvalidasi asumsi produk dengan data nyata.*

| Tiket | Ringkasan Pekerjaan | Kriteria Selesai (DoD) |
|---|---|---|
| **P3-QA-01** | Tambah ESLint + Prettier + CI Node 22 + typecheck Edge Functions + perbaiki `jest.setup.ts` + naikkan coverage ≥ 70% | Pipeline CI hijau penuh pada setiap PR. |
| **P3-QA-02** | Integrasi Sentry (`AppErrorBoundary` + sync errors) + 5 skenario Maestro E2E di Android & iOS | Crash & sync failure terpantau tanpa bocor PII; E2E hijau di kedua OS. |
| **P3-VAL-01** | Uji perangkat fisik & pengguna nyata (n ≥ 10, SUS, benchmark 30 struk Indonesia, benchmark 50 frasa Command Bar, cold start & FPS profiling) | Seluruh release gate di §11 tercapai sebelum rilis publik. |

*Backlog Pasca-v4.0 (v4.2+, dievaluasi berdasarkan data retensi Fase 3):* Android/iOS Home Screen Widget, sintaks multi-dompet di Command Bar (`"28rb kopi dari BCA"`), dan Tag Transaksi.

---

## 11. Metrik Keberhasilan (KPI & Release Gates)

| Kategori | Metrik | Target Release Gate v4.0 |
|---|---|---|
| **Stabilitas & Teknis** | Crash-Free Sessions (Android & iOS) | ≥ 99.5% |
| **Stabilitas & Teknis** | Cold Start Time (mid-range Android & iPhone) | ≤ 2.0 detik |
| **Stabilitas & Teknis** | Local Transaction Write Latency | ≤ 50 ms (tidak diblokir jaringan) |
| **Stabilitas & Teknis** | Sync Conflict / Data Loss Incident | 0 kasus overwrite `pending_*` |
| **Keamanan** | Temuan P0/P1 Security (Push, Auth, Logout, RLS) | 0 terbuka |
| **Kualitas Kode** | `npm run verify` + ESLint + Coverage + Maestro E2E | 100% lulus, coverage ≥ 70% |
| **Produk & UX** | Waktu catat transaksi (Command Bar / QuickAdd) | ≤ 5 detik (median) |
| **Produk & UX** | Akurasi parse nominal Command Bar (50 frasa ID) | ≥ 85% |
| **Produk & UX** | Akurasi nominal OCR (30 struk Indonesia nyata) | ≥ 85% |
| **Produk & UX** | System Usability Scale (SUS, n ≥ 10) | ≥ 80 |
| **Retensi** | Day-7 / Day-30 Retention (pasca-rilis beta) | ≥ 40% / ≥ 20% |

---

## 12. Risiko & Mitigasi

| Risiko | Dampak | Strategi Mitigasi |
|---|---|---|
| **Migrasi Multi-Profile → Multi-Wallet di perangkat lama** | Pengguna lama khawatir transaksi/dompet profil kedua hilang. | Migrasi v16 **tidak pernah menghapus** dompet/transaksi/utang/tabungan; hanya melepas pengelompokan profil sehingga semua dompet tampil bersama di daftar Dompet + tampilkan catatan rilis singkat saat pertama buka. |
| **Migrasi 3 Skema ID Kategori** | Ketidakcocokan nama kategori kustom atau transaksi historis gagal terpetakan. | Sediakan tabel pemetaan deterministik (UUID valid dipertahankan; slug Inggris & nama default Indonesia dipetakan ke ID kanonis; nilai tak dikenal fallback aman ke kategori kustom baru atau `cat_other` tanpa membuang label asli di log migrasi). |
| **Perubahan Kontrak Sync (Klien Lama vs Server Baru)** | Pengguna dengan versi aplikasi lama mengalami kegagalan sync setelah migrasi Supabase. | Semua kolom baru di Supabase (`receipt_id`, `source`, `to_wallet_id`, `wallet_id` di budgets, `deleted_at`, `actor_name`) bersifat **nullable / memiliki default** sehingga backward-compatible dengan klien v3 selama masa transisi. |
| **Paritas iOS (Build & Signing)** | Pengembangan selama ini dominan di Android sehingga potensi bug native iOS (ML Kit, Camera, Face ID, Safe Area). | Gunakan EAS Build Preview untuk iOS sejak akhir Fase 0 dan jalankan checklist QA fisik iOS + Android di setiap akhir fase. |
| **Pembersihan Test Saat Refaktor Fase 0/1** | Menghapus `masterTimeline.ts` atau `useProfileStore.ts` menurunkan coverage di bawah gate CI. | Setiap penghapusan modul usang diiringi test baru untuk perilaku penggantinya (Transfer, Shared Budget, Sync anti-overwrite, Category canonicalization) agar coverage justru naik. |

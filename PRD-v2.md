# PRD — Redesign Menyeluruh Tabungin
## Versi 2.0 — Layout Terpilih: Bento Pulse + Command Bar

| | |
|---|---|
| **Produk** | Tabungin (aplikasi keuangan pribadi, local-first) |
| **Basis analisis** | Repo `railan-zalali/tabungin`, branch `BARU` (clone shallow, Oktober 2026) |
| **Referensi motion** | `greensock/gsap-skills` (8 skill: core, timeline, scrolltrigger, plugins, utils, react, frameworks, performance) |
| **Versi dokumen** | 2.0 (keputusan layout sudah ditetapkan) |
| **Tanggal revisi** | 14 Oktober 2026 |
| **Status** | **Layout dipilih: B — Bento Pulse + Command Bar.** 4 keputusan terbuka tersisa di bagian 15 |
| **Perubahan dari v1.0** | Layout terpilih berubah dari "A + elemen B" menjadi "B penuh + command bar dari C". Semua bagian yang terpengaruh ditandai **[DIUBAH]** atau **[BARU]** |

> **Cara membaca dokumen ini.** Bagian 1–3 adalah ringkasan dan hasil analisis. Bagian 4–9 adalah arah produk dan desain. Bagian 10–12 adalah kebutuhan terperinci. Bagian 13 menetapkan layout terpilih dan anatominya. Bagian 14–16 adalah rencana rilis, risiko, dan pertanyaan terbuka.
>
> **Batas analisis.** Analisis ini statis: saya membaca kode, `package.json`, `app.json`, dan dokumen di folder `docs/`. Saya **tidak** menjalankan aplikasi, tidak menjalankan test, dan tidak melakukan riset pengguna. Persona di bagian 5 adalah hipotesis yang harus divalidasi.

---

## 1. Ringkasan Eksekutif

Tabungin sudah punya fondasi teknis yang kuat: arsitektur local-first (SQLite + Supabase), 14 tabel lokal, sync engine modular, multi-dompet, multi-profil, dompet bersama dengan QR invite, target tabungan, utang-piutang, anggaran, transaksi berulang, insight otomatis, dan design system komponen (`ScreenShell`, `HeroSummaryCard`, `Button`, dst.) yang menurut audit internal sudah diikuti hampir seluruh layar.

**[DIUBAH] Keputusan layout.** Setelah evaluasi tiga prototipe, layout yang dipilih adalah **Bento Pulse (B) dengan command bar dari Focus Stream (C)**. Kombinasi ini dipilih karena:

1. Bento Pulse unggul di **kecepatan pindai** (skor 5/5) dan **skalabilitas fitur** (skor 5/5) — dua kelemahan Layout A.
2. Command bar dari Focus Stream menjawab **temuan U5** (friksi pencatatan) dengan cara paling langsung: pengguna mengetik "28rb kopi" dan transaksi tersimpan tanpa membuka sheet. Command bar dan FAB sheet berjalan berdampingan — pengguna memilih cara yang paling nyaman.
3. Ubin bento bersifat **modular**: fitur baru cukup menambah ubin, tidak merusak hierarki yang ada.

Redesign ini bertujuan untuk:

1. **Menata ulang informasi dan navigasi** agar tiga aktivitas utama (catat, pantau, capai target) bisa dilakukan dalam 1–2 ketukan.
2. **Menyatukan bahasa visual** (token, komponen, state) dan menutup sisa inkonsistensi yang sudah diakui di dokumen internal.
3. **Membangun sistem motion yang terstruktur** (terinspirasi praktik terbaik GSAP: timeline, stagger, position parameter, reduced-motion) yang dipakai konsisten di seluruh layar.
4. **Mempertahankan seluruh lapisan data** (SQLite, sync, store). Redesign ini adalah perubahan presentation layer, bukan penulisan ulang sistem.

> **Temuan yang memengaruhi keputusan teknis (baca dulu).** Tabungin adalah aplikasi **Expo / React Native** (Android-first, tanpa target web di `app.json`). **GSAP adalah library DOM dan tidak berjalan di React Native.** Karena itu PRD ini memakai strategi tiga jalur (bagian 9.4): sistem motion didefinisikan dengan *kosakata GSAP* (timeline, label, stagger, ease), diimplementasikan di aplikasi native lewat **Reanimated 4** yang sudah terpasang, dan memakai **GSAP asli** untuk permukaan web (prototipe layout, landing page, dan opsional target Expo Web).

---

## 2. Hasil Analisis Sistem

### 2.1 Gambaran teknis (dari kode)

| Aspek | Temuan |
|---|---|
| Runtime | Expo SDK 55, React Native 0.83, React 19.2, TypeScript 5.9 |
| State | Zustand 5, 11 store per domain (auth, transaksi, dompet, tabungan, utang, kategori, profil, notifikasi, recurring, tema, budget) |
| Data lokal | `expo-sqlite`, schema versi 14, 14 tabel aktif (`transactions`, `saving_goals`, `saving_logs`, `budgets`, `wallets`, `profiles`, `wallet_members`, `notifications`, `wallet_goals_shared`, `recurring_transactions`, `transaction_categories`, `sharing_activity_log`, `debts`, `debt_payments`) |
| Cloud | Supabase (PostgreSQL + RLS + RPC + Edge Function `send-push-notification`), sync dua arah push-then-pull plus Realtime |
| Navigasi | React Navigation 7: root stack (auth gate) → bottom tab 5 item → stack per tab |
| Animasi | `react-native-reanimated` 4.2.1 + `react-native-worklets`; entrance `FadeInDown` ber-stagger, spring pada tombol dan tab bar, shimmer skeleton, confetti saat target tercapai |
| Font | Plus Jakarta Sans (heading), DM Sans (body) |
| Ukuran UI | 27 berkas layar, ±41 komponen (22 di `common/`, sisanya per domain), ±16,7 ribu baris di `src/screens` + `src/components` |
| Kualitas | Typecheck bersih dan 455 test lolos di HEAD menurut audit 5 Okt 2026 |

### 2.2 Kekuatan yang harus dipertahankan

1. **Local-first.** Menulis ke SQLite dulu, sync belakangan. Redesign tidak boleh menambah ketergantungan jaringan pada alur utama.
2. **Token desain sudah ada.** `colors.ts`, `theme.ts`, `typography.ts`, `layout.ts` lengkap dengan token mode gelap.
3. **Komponen komposisi.** Pola `ScreenShell → AppScreenHeader → HeroSummaryCard → SectionHeader → ContentPanel → PrimaryActionBar` dapat dipakai ulang.
4. **Aksesibilitas yang serius.** `accessibilityRole/Label/State/LiveRegion`, skala teks, toggle haptik, redundansi warna+teks+label.
5. **Guard test.** Ada test yang menjaga warna hardcode dan impor bundle.

### 2.3 Temuan UX / produk

| # | Temuan | Bukti | Dampak | Status di v2.0 |
|---|---|---|---|---|
| U1 | **Fitur "tabung" tidak punya tab sendiri** | `TabNavigator.tsx` | Fitur nama produk tersembunyi | Diatasi: tab Target (bagian 7) |
| U2 | **Beranda menumpuk 6 seksi** | `DashboardScreen.tsx` (458 baris) | Scroll panjang, tidak ada hierarki | **Diatasi: grid bento menggantikan scroll linier** |
| U3 | **Setelan menjadi tempat sampah fitur** | `SettingsStackNavigator.tsx` | Fitur inti sulit ditemukan | Diatasi: Anggaran → tab Target |
| U4 | **Konteks aktif tidak selalu terlihat** | Dokumen UIUX 24 Mar 2026 | Risiko salah catat | Diatasi: chip konteks geser di bawah header |
| U5 | **Pencatatan masih berupa layar form penuh** | `AddTransactionScreen.tsx` (688 baris) | Friksi pada aksi harian | **Diatasi ganda: FAB sheet + command bar** |
| U6 | **Shared goal belum tuntas di level UX** | Dokumen UIUX 24 Mar 2026 | Fitur kolaborasi setengah jadi | Tetap P1 |
| U7 | **State empty/loading/success generik** | Dokumen internal | Kesan produk kurang matang | Diatasi: bagian 8.5 |
| U8 | **Warna brand tidak seragam** | `colors.ts` vs `app.json` | Pengalaman peluncuran berbeda | Diatasi: bagian 8.1 |
| U9 | **Motion belum punya aturan** | `theme.ts` | Animasi dekoratif | Diatasi: bagian 9 |

### 2.4 Temuan engineering yang memengaruhi redesign

| # | Temuan | Implikasi untuk redesign |
|---|---|---|
| E1 | Regresi test sempat terjadi; branch `BARU` sudah aman | Sprint 0 harus tuntas sebelum redesign |
| E2 | Theme campuran token statis + hook dinamis | Redesign menyatukan ke satu sumber (bagian 8.1) |
| E3 | Dokumentasi tertinggal dari kode | PRD ini mengacu ke `package.json`; T7 memperbarui dokumen |
| E4 | Tidak ada library charting aktif selain `react-native-svg` | Sparkline dan ring dibangun di atas svg (bagian 8.4) |
| E5 | Tidak ada target web di `app.json` | GSAP hanya di prototipe/jalur web (bagian 9.4) |
| E6 | Push notification dan biometrik belum matang | Layar Setelan/Notifikasi menunggu fitur stabil |
| **E7** | **[BARU] Command bar membutuhkan parser NLP ringan** | Parser harus lokal (tidak ada API call); pola regex + keyword dictionary seperti di prototipe C sudah cukup untuk v1; lihat bagian 10.3 |

---

## 3. Masalah yang Diselesaikan

**Pernyataan masalah.** Pengguna Tabungin memiliki banyak kemampuan, tetapi struktur aplikasi tidak membantu mereka menjawab tiga pertanyaan harian: *"Berapa uang saya sekarang dan ke mana perginya?"*, *"Apakah saya on-track terhadap target?"*, dan *"Bagaimana cara tercepat mencatat ini?"*. Fitur inti sulit ditemukan (U1, U3), konteks aktif tidak selalu jelas (U4), dan aksi harian membutuhkan terlalu banyak langkah (U5).

**[DIUBAH] Solusi yang dipilih.** Bento Pulse + Command Bar menyelesaikan ketiganya sekaligus:
- Pertanyaan 1: **grid ubin** menampilkan saldo, arus kas (sparkline), ring anggaran, dan target dalam satu layar tanpa scroll.
- Pertanyaan 2: **ubin ring** tiap target/anggaran memberi jawaban visual instan (hijau/kuning/merah).
- Pertanyaan 3: **command bar selalu terlihat** di bawah grid — ketik, Enter, selesai. FAB tetap ada untuk pengguna yang lebih suka keypad visual.

---

## 4. Tujuan, Non-Tujuan, dan Metrik

### 4.1 Tujuan

| ID | Tujuan | Cara mengukur |
|---|---|---|
| G1 | Mencatat transaksi ≤ 3 ketukan dari layar mana pun **atau 1 perintah teks dari Beranda** | Hitung langkah; event `tx_add_started` → `tx_add_saved`; event `cmd_parse_success` |
| G2 | Fitur Target dan Utang dapat dicapai dalam 1 ketukan dari tab bar | Audit navigasi |
| G3 | Konteks aktif (profil, dompet, personal/shared) terlihat di semua layar data | Checklist layar (bagian 10) |
| G4 | Satu bahasa visual: 0 warna hardcode di UI, 100% layar memakai komponen sistem | Guard test `hardcodedColors` + audit layar |
| G5 | Motion konsisten dan dapat dimatikan | Semua animasi memakai token; mode reduced-motion menonaktifkan gerak non-esensial |
| G6 | Tidak ada regresi performa | Frame drop dan cold start diukur sebelum dan sesudah |
| **G7** | **[BARU] Command bar berhasil mem-parse ≥ 80% input wajar** | Uji dengan 50 frasa representatif dari 5 persona; hitung parse rate |

### 4.2 Non-tujuan

- Tidak mengubah skema SQLite, sync engine, atau RLS Supabase.
- Tidak menambah fitur baru (OCR, multi-currency, widget) di rilis redesign.
- Tidak memindahkan aplikasi ke platform lain (iOS/web) sebagai bagian wajib.
- Tidak mengganti library state atau navigasi.
- **[BARU]** Command bar tidak memanggil API eksternal atau AI cloud; semua parsing berjalan lokal dengan regex + dictionary.

### 4.3 Metrik keberhasilan (usulan, butuh baseline)

| Metrik | Target usulan | Catatan |
|---|---|---|
| Waktu rata-rata mencatat transaksi | turun ≥ 40% | Lebih ambisius dari v1.0 karena command bar; baseline belum diukur |
| Pengguna aktif yang mencatat via command bar | ≥ 30% dari total sesi | Diukur dalam 30 hari pertama rilis |
| Pengguna aktif yang membuat ≥ 1 target | naik | Mengindikasikan penemuan fitur lebih baik |
| Skor SUS atau kepuasan uji kegunaan | ≥ 80 | Uji dengan 5–8 partisipan |
| Pelanggaran kontras WCAG AA | 0 pada layar inti | Audit manual + alat |
| Warna hardcode di `src/**` | 0 | Guard test |
| Parse rate command bar | ≥ 80% input wajar | Lihat G7 |

---

## 5. Persona dan Jobs-to-be-Done (hipotesis)

> Ini hipotesis dari pembacaan fitur, bukan hasil wawancara. Validasi dengan 5–8 pengguna sebelum fase desain final.

| Persona | Konteks | Job utama | Cocok dengan layout baru |
|---|---|---|---|
| **Dinda, 24, karyawan baru** | Mencatat pengeluaran harian, kadang lupa | "Catat cepat, lihat sisa bulan ini" | **Sangat cocok:** command bar "28rb kopi" + ubin saldo instan |
| **Rafi & Salsa, pasangan** | Dompet bersama untuk rumah tangga | "Tahu siapa mengisi apa, capai target bersama" | Cocok: chip konteks Personal/Bersama; ubin target shared |
| **Bu Tati, 45, pedagang kecil** | Banyak piutang dan utang pelanggan | "Ingat siapa yang harus bayar kapan" | Cocok: ubin "Perlu perhatian" (jatuh tempo); FAB keypad lebih familiar dari command bar |
| **[BARU] Bagas, 29, freelancer** | Pemasukan tidak teratur, banyak klien | "Catat bayaran masuk secepat mungkin setelah transfer" | **Sangat cocok:** "+2jt dari Klien Budi" langsung di command bar |

---

## 6. Prinsip Desain

1. **Aksi harian di depan.** Hal yang paling sering dilakukan harus paling dekat dengan jari — command bar selalu terlihat di Beranda, FAB selalu terlihat di semua tab.
2. **Satu pandangan, semua konteks.** Grid bento menjawab pertanyaan harian tanpa scroll.
3. **Konteks selalu terlihat.** Pengguna tidak boleh bertanya-tanya "ini dompet yang mana" — chip konteks geser selalu ada di bawah header.
4. **Gerak yang bermakna.** Animasi menjelaskan perubahan (apa pindah ke mana, apa baru berubah), bukan sekadar menghias.
5. **Tenang dan tepercaya.** Ini aplikasi uang. Hindari efek berlebihan; gunakan hijau-netral yang sudah menjadi identitas.
6. **Hormati preferensi.** Reduced-motion, skala teks, haptik, dan mode gelap adalah kebutuhan, bukan tambahan.
7. **Offline itu normal.** Tidak ada spinner penuh layar untuk data lokal; tampilkan data dulu, sinkron di latar.
8. **[BARU] Teks adalah antarmuka yang valid.** Command bar bukan fitur premium — ia adalah jalur tercepat dan harus sama mudahnya dengan FAB.

---

## 7. Arsitektur Informasi Baru

### 7.1 Sekarang vs usulan **[DIUBAH]**

**Sekarang (5 tab):** Beranda · Transaksi · Dompet · Laporan · Setelan.

**Usulan (4 tab + 1 aksi tengah):**

```
┌──────────┬───────────┬───────┬──────────┬──────────┐
│ Beranda  │ Transaksi │  [+]  │  Target  │ Laporan  │
└──────────┴───────────┴───────┴──────────┴──────────┘
  Avatar/konteks (header)  →  Setelan, Profil, Dompet & Berbagi, Notifikasi

  [Command bar selalu terlihat di Beranda, di atas tab bar]
```

| Tab | Isi | Pindahan dari |
|---|---|---|
| **Beranda** | Grid bento (saldo, arus kas + sparkline, ring anggaran, target teratas, perlu perhatian, transaksi terbaru) + **command bar** | Beranda lama (ditata ulang sepenuhnya) |
| **Transaksi** | Daftar, filter, detail, transaksi berulang | Tetap |
| **[+] Catat** | Bottom sheet pencatatan cepat (keypad besar, kategori, dompet), opsi "lanjutan" membuka layar penuh | `AddTransactionScreen` |
| **Target** | Segmen: Tabungan · Utang & Piutang · Anggaran | Seksi Beranda + Setelan → Anggaran |
| **Laporan** | Snapshot, tren, kategori, insight detail, ekspor | Tetap, ditata ulang |
| **Header avatar** | Sheet konteks: ganti profil, ganti dompet, Dompet & Berbagi, Notifikasi, Setelan | `ProfileSwitcher`, tab Dompet, tab Setelan |

**Catatan penting tentang command bar vs FAB:**
- Keduanya adalah **jalur paralel** untuk mencatat, bukan pengganti.
- Command bar aktif **hanya di tab Beranda** (visible di atas tab bar, tidak menggantikan tab bar).
- FAB (tombol [+] tengah) aktif **di semua tab** dan membuka sheet keypad visual.
- Pengguna yang lebih nyaman dengan teks alami menggunakan command bar; pengguna yang lebih nyaman dengan keypad menggunakan FAB. Kedua data masuk ke store yang sama.

### 7.2 Peta layar (27 layar saat ini → penempatan baru)

Tidak ada perubahan dari v1.0; lihat tabel di bawah.

| Grup | Layar | Penempatan baru |
|---|---|---|
| Auth | Onboarding, Login, Register, ForgotPassword | Tetap (restyle) |
| Beranda | DashboardScreen, InsightDetail, Notification | Beranda; Notifikasi via ikon header |
| Transaksi | List, Add, Detail, Recurring | Transaksi; Add jadi sheet + command bar + layar lanjutan |
| Target | SavingList, AddSavingGoal, SavingDetail; DebtList, AddDebt, DebtDetail; Budget | Tab Target (3 segmen) |
| Dompet & berbagi | WalletList, AddWallet, QRScanner, JoinWallet | Sheet konteks → stack Dompet |
| Laporan | ReportScreen | Tab Laporan |
| Setelan | Settings, Profile, CategoryManagement, ExportData | Via header avatar |

---

## 8. Design System

Prinsip: **evolusi, bukan revolusi.** Token yang ada dipertahankan sebagai dasar, ditambah apa yang kurang.

### 8.1 Konsolidasi token (P0)

- Satu sumber kebenaran tema: seluruh UI memakai `useTheme()`. Token statis `Colors` hanya diakses oleh lapisan tema.
- Tambah token yang belum ada: `glassOverlay`, token warna kategori ke tema.
- Selaraskan warna launch: ganti `#1DB954` di `app.json` menjadi `#0EAD69` (lihat bagian 15, pertanyaan #3).

### 8.2 Warna

Brand tetap hijau (`primary #0EAD69`, `primaryDark #0A6E44`, `primaryLight #D7F8E9`) dengan netral kehijauan. Penyempurnaan:

| Peran | Aturan |
|---|---|
| Aksi utama | Satu warna: `primary`. Aksen tab per fitur hanya untuk **status**, bukan dekorasi |
| Status | success/warning/danger/info + varian bg; selalu disertai ikon atau teks |
| Nominal | Pemasukan hijau, pengeluaran danger, selalu dengan awalan +/− dan label a11y |
| Mode gelap | Dipertahankan; audit kontras ulang untuk setiap pasangan baru |
| **[BARU] Ubin bento** | Background kartu `#FFFFFF` (terang) / `#10201A` (gelap); hero ubin gradient `#0A6E44 → #0EAD69` |

### 8.3 Tipografi

Pertahankan Plus Jakarta Sans (heading) dan DM Sans (body). Tambahan: skala angka tabular (`fontVariant: ['tabular-nums']`) untuk nominal dan animasi hitung.

**[BARU] Tipografi command bar:** placeholder teks `DM Sans Regular 14px`, hint feedback `DM Sans Regular 11px`, warna `--faint` saat kosong dan `--muted` saat ada isi.

### 8.4 Komponen **[DIUBAH — diperluas]**

| Komponen | Status | Perubahan |
|---|---|---|
| `Button`, `Input`, `Card`, `Badge`, `SegmentedControl`, `FilterBar` | Ada | Perbarui state; ukuran minimum area sentuh 48 dp |
| `HeroSummaryCard` | Ada | **Diganti oleh grid `BentoGrid` + `BentoTile`** di Beranda |
| `NavigationBar` / `TabBar` | Ada | Tab 4 + tombol [+] tengah mengambang; floating dock dark pill |
| `ContextBadge`, `ProfileSwitcher` | Ada | Menjadi **chip konteks geser** di bawah header |
| `QuickAddSheet` | **Baru** | Bottom sheet keypad pencatatan cepat (via FAB) |
| **`CommandBar`** | **[BARU]** | Input teks selalu terlihat di Beranda, di atas tab bar; parsing lokal; feedback hint baris |
| **`CommandParser`** | **[BARU]** | Modul parser lokal (regex + keyword dictionary); tidak memanggil API; lihat bagian 10.3 |
| `BentoGrid` | **[BARU]** | Container CSS grid 2 kolom, gap 12 dp; mengelola urutan dan lebar ubin |
| `BentoTile` | **[BARU]** | Ubin dasar: `full` (span 2) atau `half` (span 1); variasi: `hero`, `sparkline`, `ring`, `reminder`, `list` |
| `SparklineTile` | **[BARU]** | Ubin arus kas dengan grafik garis SVG, segmen waktu 7H/30H/90H, Flip pada pergantian segmen |
| `RingTile` | **[BARU]** | Ubin ring anggaran atau target; `strokeDashoffset` dianimasikan |
| `ProgressRing` | **Baru (dari v1.0)** | Ring berbasis `react-native-svg` untuk anggaran dan target |
| `Sparkline` / `TrendChart` / `CategoryDonut` | **Baru (dari v1.0)** | Berbasis `react-native-svg` |
| `StatePanel`, `EmptyState` | Ada | Ilustrasi dan salinan khusus per konteks |
| `SkeletonLoader` | Ada | Selaraskan dengan bentuk ubin bento |
| `SectionHeader` | Ada | Tambah tautan aksi ("Lihat semua") |
| `Toast` / `InlineFeedback` | **Baru (dari v1.0)** | Umpan balik sukses/gagal non-modal |

### 8.5 State

Setiap layar data wajib mendefinisikan: **loading awal** (skeleton), **kosong** (aksi pertama yang jelas), **error** (coba lagi), **offline** (data lokal tampil + indikator sync), **sukses** (umpan balik ringkas).

**[BARU] State command bar:**

| State | Visual |
|---|---|
| Idle (placeholder) | Teks abu: "28rb kopi · +500rb gaji" |
| Aktif (ada teks) | Border highlight; hint baris menampilkan parse preview |
| Parse berhasil | Hint: "Pengeluaran · Makan & Minum · Rp 28.000 — Simpan?" |
| Parse gagal (shake) | Shake horizontal ringan; hint: "Belum terbaca. Coba: 28rb kopi" |
| Tersimpan | Hint hijau singkat; baris transaksi baru masuk ke stream via Flip |

---

## 9. Sistem Motion (berbasis gsap-skills)

### 9.1 Apa yang dipelajari dari gsap-skills

Repo `greensock/gsap-skills` berisi 8 skill. Hal yang relevan bagi redesign ini:

| Skill | Aturan kunci | Penerapan di PRD |
|---|---|---|
| **core** | `autoAlpha`, `stagger`, `gsap.matchMedia()` untuk reduced-motion | Token motion tunggal (9.2); semua gerak punya varian reduced-motion |
| **timeline** | Posisi parameter (`"<"`, `"-=0.2"`, label) alih-alih `delay` berantai | Koreografi masuk layar bento (9.3) |
| **scrolltrigger** | `scrub`, `pin`, `refresh()`, bersihkan saat unmount | Reveal ubin saat scroll (web), garis sparkline |
| **plugins** | **Flip** (transisi ubin/segmen), **DrawSVG** (sparkline, ring), SplitText (judul onboarding) | Flip pada segmen sparkline; DrawSVG untuk animasi awal garis |
| **utils** | `clamp`, `mapRange`, `snap`, `interpolate` | Pemetaan nilai progres → panjang ring |
| **react** | `useGSAP()` dengan `scope`, cleanup otomatis | Pola komponen web berbasis React |
| **performance** | Transform/opacity saja; `quickTo()` untuk nilai sering berubah; bunuh animasi di luar layar | Aturan performa (9.5) |

### 9.2 Token motion (satu set, dua implementasi)

| Token | Nilai | Dipakai untuk | Padanan GSAP |
|---|---|---|---|
| `duration.fast` | 160 ms | Umpan balik tekan, shake command bar | `duration: 0.16` |
| `duration.normal` | 240 ms | Transisi komponen, segmen sparkline | `duration: 0.24` |
| `duration.slow` | 360 ms | Masuk layar, sheet, ubin bento | `duration: 0.36` |
| `ease.enter` | decelerasi | Elemen masuk | `power3.out` |
| `ease.exit` | akselerasi | Elemen keluar | `power2.in` |
| `ease.move` | simetris | Perpindahan Flip | `power2.inOut` |
| `spring.snappy / lift / soft` | 14/240, 16/210, 18/180 | Tombol, tab, ubin tekan | Native: Reanimated spring |
| `stagger.xs / sm / md` | 40 / 70 / 100 ms | Grid ubin (center), daftar transaksi | `stagger: 0.04 / 0.07 / 0.1` |

### 9.3 Pola koreografi **[DIUBAH — diperluas untuk bento + command bar]**

1. **Masuk Beranda (bento intro).** Satu timeline: header → chip konteks → ubin muncul dari **pusat grid** (`from: 'center'`, stagger.sm) → hitung-naik saldo → sparkline tergambar (DrawSVG) → ring terisi → reminder rows geser masuk → command bar naik dari bawah bersama tab bar. Total ≤ 700 ms.
2. **Angka berubah.** Saldo, total, persentase menghitung ke nilai baru (≤ 600 ms), angka tabular. Tidak menghitung dari 0 saat kembali ke layar.
3. **Progres.** Ring terisi dari nilai sebelumnya ke nilai baru (`strokeDashoffset`). Bar sparkline: DrawSVG pada animasi awal; Flip pada pergantian segmen.
4. **Daftar.** Item baru (dari command bar atau sheet) masuk dari atas via Flip dengan `onEnter`: `autoAlpha 0 → 1, y -14 → 0`. Item lama mendorong turun lewat Flip; item ke-4 dst. keluar fade.
5. **Perpindahan konteks** (ganti profil/dompet/segmen sparkline): Flip pada elemen terkait, bukan hilang-muncul.
6. **Command bar: parse berhasil.** Hint preview muncul fade-in; setelah simpan, baris transaksi masuk ke ubin transaksi terbaru (Flip) dan saldo berubah (hitung naik/turun).
7. **Command bar: parse gagal.** Shake horizontal: `keyframes: {x: [-8, 8, -6, 6, -3, 3, 0]}`, 400 ms, `power1.inOut` per step. Tidak memblokir input.
8. **Momen penting.** Target tercapai, utang lunas: perayaan singkat ≤ 1,2 detik. Konfeti yang ada dipertahankan dengan cleanup yang benar.
9. **Umpan balik tekan.** Skala 0,97 + haptik (jika aktif), 160 ms. Semua ubin bento adalah tombol tekan.
10. **Reduced motion.** Tidak ada gerak spasial, tidak ada stagger. Perubahan lewat fade ≤ 120 ms atau instan. Command bar shake diganti dengan perubahan warna border.

### 9.4 Strategi implementasi: tiga jalur

| Jalur | Permukaan | Teknologi | Status |
|---|---|---|---|
| **A. Native (utama)** | Aplikasi Android | Reanimated 4 + `motion/` bersama: token, `createTimeline()`, `useReducedMotion` | **Disarankan** |
| **B. Web (GSAP asli)** | Prototipe layout, landing page | GSAP 3 + Flip + DrawSVG + SplitText | **Disarankan** (prototipe sudah ada) |
| **C. Expo Web** | Versi web aplikasi | `react-native-web` + GSAP untuk bagian DOM | Opsional, butuh keputusan #1 |

### 9.5 Aturan performa dan kualitas gerak

- Animasikan hanya transform dan opacity.
- Satu nilai bersama (`quickTo`) untuk gerak sering berubah.
- Hentikan animasi pada layar tidak fokus; bersihkan saat unmount.
- Daftar panjang: animasikan hanya item yang terlihat.
- Setiap animasi baru wajib punya varian reduced-motion sebelum di-merge.
- **[BARU]** Command bar tidak pernah memblokir input saat animasi berjalan — gerak dan input paralel.

---

## 10. Kebutuhan Per Layar

Prioritas: **P0** wajib di rilis pertama, **P1** rilis kedua, **P2** setelahnya.

### 10.1 Navigasi dan kerangka (P0)

| ID | Kebutuhan |
|---|---|
| NAV-1 | Tab bar baru: Beranda, Transaksi, [+], Target, Laporan — floating dark pill (seperti prototipe B) |
| NAV-2 | Tombol [+] membuka `QuickAddSheet` dari tab mana pun |
| NAV-3 | Header memiliki avatar + nama + ContextChip; ketuk membuka sheet konteks |
| NAV-4 | Sheet konteks: ganti profil, ganti dompet, Dompet & Berbagi, Notifikasi (badge), Setelan |
| NAV-5 | Deep link yang ada tetap bekerja tanpa perubahan |
| NAV-6 | Tidak ada route ganda untuk layar dompet |
| **NAV-7** | **[BARU] Command bar tidak muncul di tab selain Beranda** — komponen dikondisikan oleh route aktif |

### 10.2 Beranda — Grid Bento (P0) **[DIUBAH PENUH]**

| ID | Kebutuhan |
|---|---|
| HOME-1 | **Ubin hero (span 2):** saldo total + konteks aktif; gradient hijau; angka berubah dianimasikan hitung; strip komposisi dompet di bawah angka |
| HOME-2 | **Ubin sparkline (span 2):** masuk/keluar bulan ini; grafik garis arus kas; segmen 7H / 30H / 90H dengan Flip pada indikator aktif dan DrawSVG pada redraw garis |
| HOME-3 | **Ubin ring (span 1):** ring anggaran kategori terbesar (mis. Makan & Minum); persentase di tengah ring; ketuk → tab Target segmen Anggaran |
| HOME-4 | **Ubin target (span 1):** target tabungan teratas; ring progres kecil; nama target; laju yang dibutuhkan; ketuk → tab Target |
| HOME-5 | **Ubin "Perlu perhatian" (span 2, kondisional):** hanya tampil bila ada ≥ 1 item; berisi utang jatuh tempo, target tertinggal, anggaran hampir habis; jika kosong ubin tidak dirender (bukan dikosongkan) |
| HOME-6 | **Ubin transaksi terbaru (span 2):** ≤ 5 baris; baris baru masuk dari atas via Flip saat transaksi ditambah lewat command bar atau sheet |
| HOME-7 | Chip konteks geser (Personal / nama dompet / bulan+tahun) di bawah header, di atas grid |
| HOME-8 | Seluruh aksi cepat lama dipindah ke command bar, FAB, atau tab Target |

### 10.3 Command Bar (P0) **[BARU — belum ada di v1.0]**

Command bar adalah input teks satu baris yang selalu terlihat di Beranda, di antara grid bento dan tab bar. Ia adalah jalur tercepat untuk mencatat tanpa membuka sheet.

#### Anatomi visual

```
┌─────────────────────────────────────────┐
│ 🔍  28rb kopi                    [ ➤ ]  │
├─────────────────────────────────────────┤
│ Pengeluaran · Makan & Minum · Rp 28.000 │  ← hint row
└─────────────────────────────────────────┘
```

- **Kontainer:** border-radius 26 dp, background `card2`, border `accent` saat fokus, shadow `0 14px 30px rgba(0,0,0,.45)`.
- **Ikon kiri:** swap (default) atau ikon kategori hasil parse saat teks ada.
- **Input:** `DM Sans 14px`, placeholder abu-abu, tidak ada autocomplete OS.
- **Tombol kirim:** lingkaran `accent`, ikon send, selalu terlihat; disabled saat kosong.
- **Hint row:** 1 baris teks kecil (11 dp) di bawah input; berubah dinamis berdasarkan parse state.

#### `CommandParser` — spesifikasi modul lokal

Parser harus berjalan sepenuhnya di client/native tanpa API call. Implementasi referensi ada di `layout-c-focus-stream.html` (fungsi `parse()`). Untuk native, port ke TypeScript dengan tambahan:

| Fitur | Implementasi |
|---|---|
| **Deteksi jumlah** | Regex: `/(\d+(?:[.,]\d+)?)\s*(rb\|ribu\|k\|jt\|juta)?/i` → kali 1.000 atau 1.000.000 |
| **Deteksi arah** | Prefix `+` → pemasukan; tidak ada prefix → pengeluaran (default) |
| **Deteksi kategori** | Dictionary keyword → kategori: `{kopi,makan,minum,bakso,nasi} → Makan & Minum`, `{grab,gojek,bensin,parkir,ojek} → Transport`, `{listrik,pln,air,wifi,tagihan} → Tagihan`, `{belanja,indomaret,alfamart,shopee,tokopedia} → Belanja`, `{gaji,bonus,freelance,transfer,dari} → Pemasukan` |
| **Deskripsi** | Sisa string setelah jumlah dan unit dihapus; capitalize pertama |
| **Gagal parse** | Return `null`; trigger shake + hint error |
| **Tidak ada API** | Tidak ada panggilan jaringan, tidak ada AI cloud, tidak ada timeout jaringan |
| **Ekstensi** | Daftar keyword dapat diperluas di `src/constants/commandKeywords.ts` tanpa mengubah logic parser |

#### Kebutuhan fungsional command bar

| ID | Kebutuhan | Prioritas |
|---|---|---|
| CMD-1 | Command bar hanya tampil di tab Beranda | P0 |
| CMD-2 | Input menerima teks bebas; parser berjalan on-change untuk preview hint (debounce 150 ms) | P0 |
| CMD-3 | Enter / tombol kirim: jika parse berhasil → simpan transaksi ke store → feedback; jika gagal → shake | P0 |
| CMD-4 | Transaksi tersimpan otomatis ke dompet aktif di ContextChip | P0 |
| CMD-5 | Setelah simpan: input bersih, hint singkat 2 detik, baris baru masuk ke ubin transaksi terbaru (Flip) | P0 |
| CMD-6 | Reduced motion: shake diganti perubahan border; hint tetap muncul | P0 |
| CMD-7 | Aksesibilitas: `accessibilityLabel="Catat cepat"`, `accessibilityHint="Ketik jumlah dan keterangan, contoh 28rb kopi"`, live region untuk hint | P0 |
| CMD-8 | "Lanjutan" tersedia: tombol kecil di hint row setelah parse berhasil → membuka `QuickAddSheet` dengan data terisi | P1 |
| CMD-9 | Riwayat command bar: 5 terakhir dapat diakses lewat swipe atas pada input (opsional, setelah v1) | P2 |
| CMD-10 | Pengguna dapat menonaktifkan command bar di Setelan → Tampilan (default aktif) | P1 |

#### Antarmuka TypeScript

```typescript
// src/types/command.ts
export interface ParseResult {
  amount: number;        // satuan rupiah
  type: 'income' | 'expense';
  category: string;      // cocok dengan TransactionCategory
  description: string;   // keterangan bebas
  icon: string;          // nama ikon untuk hint
}

// src/utils/commandParser.ts
export function parseCommand(input: string): ParseResult | null;

// src/hooks/useCommandBar.ts
export function useCommandBar(walletId: string): {
  value: string;
  setValue: (v: string) => void;
  preview: ParseResult | null;   // null = belum bisa di-parse
  submit: () => Promise<void>;   // simpan; melempar jika parse gagal
  shake: boolean;                // trigger animasi shake
  hint: string;                  // teks hint row
};
```

### 10.4 Transaksi (P0)

| ID | Kebutuhan |
|---|---|
| TX-1 | `QuickAddSheet`: nominal (keypad besar), tipe, kategori terbaru/favorit, dompet default dari konteks, simpan |
| TX-2 | "Lanjutan" membuka layar penuh untuk catatan, tanggal, foto, berulang |
| TX-3 | Daftar dikelompokkan per hari dengan subtotal harian |
| TX-4 | Filter sebagai chip; hasil menganimasikan perubahan (Flip) |
| TX-5 | Mode edit mempertahankan konsistensi saldo |

### 10.5 Target: Tabungan, Utang, Anggaran (P0/P1)

| ID | Kebutuhan | Prioritas |
|---|---|---|
| TGT-1 | Segmen "Tabungan · Utang & Piutang · Anggaran" pada satu tab | P0 |
| TGT-2 | Kartu target: ring progres, tenggat, laju per bulan, label Pribadi / Bersama / Dibagikan ke saya | P0 |
| TGT-3 | Picker dompet saat membuat/mengedit target | P0 |
| TGT-4 | Detail target: ownership, anggota, linimasa kontribusi, simulator | P1 |
| TGT-5 | Utang: dikelompokkan "Saya berutang" dan "Dihutang ke saya", pengingat jatuh tempo | P1 |
| TGT-6 | Anggaran: ring per kategori dengan status warna+ikon+teks | P1 |
| TGT-7 | Perayaan saat target tercapai/utang lunas (9.3 #8) | P1 |

### 10.6 Laporan dan insight (P1)

| ID | Kebutuhan |
|---|---|
| RPT-1 | Susunan: Snapshot → Tren → Kategori → Insight aksi → Ekspor |
| RPT-2 | Grafik baru berbasis `react-native-svg` (garis tren, donat kategori) dengan alternatif teks/tabel |
| RPT-3 | Perbandingan per dompet dan per profil |
| RPT-4 | Insight Detail; penjelasan "mengapa insight ini muncul" |
| RPT-5 | Ekspor PDF/CSV tetap; tampilan tombol dirapikan |

### 10.7 Dompet, berbagi, dan pengaturan (P1/P2)

| ID | Kebutuhan | Prioritas |
|---|---|---|
| WAL-1 | Daftar dompet dengan saldo, jenis, indikator bersama | P1 |
| WAL-2 | Alur undang via QR dan gabung tetap; pratinjau sebelum terima | P1 |
| SET-1 | Setelan dirampingkan: Akun & keamanan, Tampilan, Notifikasi, Data & ekspor, Tentang | P1 |
| SET-2 | Tampilan: mode terang/gelap/ikuti sistem, ukuran teks, haptik, "Kurangi gerakan", **"Tampilkan command bar"** | P0 |
| SET-3 | Anggaran dan Kategori tidak lagi di Setelan | P1 |

### 10.8 Auth dan onboarding (P2)

| ID | Kebutuhan |
|---|---|
| AUTH-1 | Onboarding 3 slide dengan timeline masuk bersama |
| AUTH-2 | Login/Register/Lupa sandi memakai `AuthScreenLayout` seragam |
| AUTH-3 | Kunci biometrik: restyle setelah perilaku stabil |

---

## 11. Kebutuhan Non-Fungsional

| Area | Kebutuhan |
|---|---|
| **Performa** | Animasi pada transform/opacity; 60 fps di perangkat Android menengah; tidak ada jank pada daftar ≥ 500 item |
| **Aksesibilitas** | Kontras WCAG AA; area sentuh ≥ 48 dp; semua kontrol punya role/label/state; urutan fokus logis; TalkBack pada tab, sheet, grid bento, dan command bar; reduced-motion ditegakkan |
| **Offline** | Semua alur utama termasuk command bar berfungsi tanpa jaringan (parser lokal, simpan ke SQLite) |
| **Lokalisasi** | Bahasa Indonesia; format `Rp`; tidak ada teks hardcode di komponen |
| **Mode gelap** | Semua komponen baru punya token gelap; tanpa warna hardcode |
| **Ukuran teks** | Layout tidak patah pada skala hingga 130% — grid bento jatuh ke 1 kolom bila perlu |
| **Keamanan** | Redesign tidak menyentuh penyimpanan token |
| **Kompatibilitas** | Android-first; layar kecil ≤ 360 dp: grid bento 1 kolom |
| **[BARU] Command bar — performa parse** | Parse harus selesai < 50 ms; tidak ada operasi async di dalam `parseCommand()` |

---

## 12. Pendekatan Teknis

### 12.1 Prinsip

- **Lapisan presentasi saja.** `src/database`, `src/store`, `src/utils` tidak berubah kecuali penambahan selector kecil dan modul `commandParser`.
- **Bertahap per layar** di belakang feature flag.
- **Komponen dulu, layar kemudian.**

### 12.2 Pekerjaan teknis utama **[DIUBAH]**

| ID | Pekerjaan | Catatan |
|---|---|---|
| T1 | Modul `src/motion/` (token, `createTimeline`, `useReducedMotion`, helper hitung-naik, helper ring) | Jalur A (9.4) |
| T2 | Konsolidasi tema ke satu sumber (8.1) | Menutup E2 |
| T3 | `TabNavigator` baru + `QuickAddSheet` + sheet konteks | Perhatikan deep link |
| T4 | Komponen grafik berbasis `react-native-svg`: `Sparkline`, `ProgressRing`, `CategoryDonut` | Tidak menambah library chart |
| T5 | Perapian rute: hapus rute ganda, tipe navigasi lengkap | Menutup sisa temuan navigasi |
| T6 | Pengukuran baseline: waktu pencatatan, frame drop, cold start | Sebelum perubahan apapun |
| T7 | Pembaruan dokumentasi | Selaraskan dengan `package.json` |
| T8 | Perluas guard test: larang animasi properti layout, wajibkan token motion | Disiplin 9.5 |
| **T9** | **[BARU] `BentoGrid` + `BentoTile` + semua varian ubin** | Grid 2 kolom, jatuh ke 1 kolom ≤ 360 dp |
| **T10** | **[BARU] `CommandBar` + `CommandParser` + `useCommandBar`** | Parser lokal; unit test 50 frasa; integrasi Reanimated untuk shake |
| **T11** | **[BARU] Integrasi Flip (Reanimated / GSAP)** | Flip pada penambahan transaksi via command bar dan sheet; Flip pada pergantian segmen sparkline |
| **T12** | **[BARU] Guard test untuk command bar** | Test parse rate ≥ 80% pada set frasa standar; test reduced-motion shake |

### 12.3 Strategi pengujian

- Test komponen (RNTL) untuk setiap komponen baru, termasuk varian reduced-motion.
- **[BARU]** Unit test `CommandParser` dengan ≥ 50 frasa representatif (berbagai format angka, kategori, pemasukan, pengeluaran, input tidak valid). Target: ≥ 80% parse rate. Input tidak valid tidak boleh crash.
- Perluas guard `hardcodedColors` ke komponen baru.
- Uji manual di perangkat Android layar kecil (≤ 360 dp), skala teks 130%, mode gelap, TalkBack.
- Uji kegunaan dengan 5–8 partisipan — fokus khusus pada command bar: apakah pengguna mengerti tanpa penjelasan?

---

## 13. Layout Terpilih: Bento Pulse + Command Bar **[DIUBAH PENUH]**

> Keputusan layout sudah ditetapkan. Bagian ini mendokumentasikan anatomi, alasan, dan syarat implementasi.

### 13.1 Mengapa Bento Pulse

| Kriteria | A Ledger Calm | **B Bento Pulse** | C Focus Stream |
|---|:--:|:--:|:--:|
| Kedekatan dengan komponen yang ada | 5 | 3 | 2 |
| Kecepatan memindai ringkasan | 4 | **5** | 3 |
| Fokus pada aksi harian | 4 | 4 | 5 |
| Skalabilitas bila fitur bertambah | 3 | **5** | 3 |
| Diferensiasi visual | 2 | **4** | 5 |
| Risiko performa | rendah | sedang | sedang |
| Risiko layar kecil | rendah | sedang → **diatasi dengan fallback 1 kolom** | rendah |

**Alasan memilih B atas A:** Kecepatan pindai (5 vs 4) dan skalabilitas (5 vs 3) adalah dua kelemahan Layout A yang paling terasa ketika fitur bertambah. Grid bento tidak memerlukan scroll untuk melihat saldo + arus kas + anggaran + target sekaligus — yang Layout A tidak bisa lakukan.

**Alasan tidak memilih C secara penuh:** Focus Stream sangat terfokus tetapi kurang skalabel (skor 3) dan mode gelap sebagai default berisiko untuk basis pengguna yang ada. Namun **command bar-nya terlalu baik untuk tidak diadopsi**.

### 13.2 Mengapa Command Bar diambil dari C

Command bar Focus Stream membuktikan pola yang benar: pengguna mengetik "28rb kopi" dan transaksi tersimpan. Keunggulannya:
- **Tidak ada modal/sheet** yang harus dibuka — **0 ketukan overhead**.
- Bagi pengguna terbiasa, lebih cepat dari keypad.
- Parser lokal = bekerja offline, tidak ada latensi jaringan.
- Tidak menggantikan FAB — keduanya berjalan paralel untuk inklusivitas.

### 13.3 Anatomi Beranda Bento Pulse + Command Bar

```
┌─────────────────────────────────────────┐
│  [Avatar D] Halo, Dinda     [🔔 3]      │  ← header
├─────────────────────────────────────────┤
│ [Personal ▾] [Dompet Utama ▾] [Okt 2026]│  ← chip konteks geser
├─────────────────────────────────────────┤
│  ┌─────────────────────────────────┐   │
│  │ SALDO TOTAL          3 dompet   │   │  ← ubin hero (span 2, gradient hijau)
│  │ Rp 12.480.000                   │   │
│  │ ↑ Rp 4.285.000 bulan ini        │   │
│  │ ████░░░░░░ (strip dompet)       │   │
│  └─────────────────────────────────┘   │
│  ┌─────────────────────────────────┐   │
│  │ ARUS KAS  [7H][30H][90H]        │   │  ← ubin sparkline (span 2)
│  │ Masuk Rp 8.5jt  Keluar Rp 4.2jt│   │
│  │ ~~~~~~~~~~~~~~~~~~~~~~ (garis)  │   │
│  └─────────────────────────────────┘   │
│  ┌───────────────┐ ┌───────────────┐   │
│  │  ⭕ 68%       │ │  🎯 Target    │   │  ← ubin ring (span 1) + ubin target (span 1)
│  │  Makan &      │ │  Dana Darurat │   │
│  │  Minum        │ │  Rp 1,2jt/bl │   │
│  └───────────────┘ └───────────────┘   │
│  ┌─────────────────────────────────┐   │
│  │ ⚠ PERLU PERHATIAN              │   │  ← ubin reminder (span 2, kondisional)
│  │ Utang ke Budi  Rp 500rb  3 hari │   │
│  │ Anggaran Transport hampir habis │   │
│  └─────────────────────────────────┘   │
│  ┌─────────────────────────────────┐   │
│  │ TRANSAKSI TERBARU   Lihat semua│   │  ← ubin transaksi (span 2)
│  │ ☕ Kopi          − Rp 28.000   │   │
│  │ 🚗 Grab          − Rp 18.000   │   │
│  └─────────────────────────────────┘   │
│                                         │
│  ┌─────────────────────────────────┐   │
│  │ 🔍  28rb kopi           [ ➤ ]   │   │  ← command bar (fixed di atas tab bar)
│  │ Pengeluaran · Makan & Minum · … │   │
│  └─────────────────────────────────┘   │
├─────────────────────────────────────────┤
│  🏠  ↔  [+]  🎯  📊               │  ← floating dock
└─────────────────────────────────────────┘
```

### 13.4 Aturan fallback layar kecil (≤ 360 dp)

| Elemen | Aturan |
|---|---|
| Grid bento | Jatuh ke 1 kolom; ubin ring dan target tetap span 1 (50% lebar) jika > 320 dp, else span 2 |
| Command bar | Tetap span penuh; tombol kirim tetap ada |
| Ubin hero angka | Ukuran font turun dari 34 dp ke 28 dp |
| Chip konteks | Hanya tampilkan 2 chip yang aktif; selebihnya scrollable |

### 13.5 Urutan implementasi ubin (disarankan)

1. **Ubin hero** — paling kritis, komponen paling sederhana
2. **Command bar + parser** — independen dari grid, bisa diuji terpisah
3. **Ubin sparkline + DrawSVG** — bergantung pada SVG dan data arus kas
4. **Ubin ring** — bergantung pada data anggaran
5. **Ubin target** — bergantung pada data saving goals
6. **Ubin reminder** — bergantung pada logika "perlu perhatian"
7. **Ubin transaksi terbaru** — bergantung pada store transaksi; integrasi Flip dengan command bar

---

## 14. Rencana Rilis **[DIUBAH]**

> Estimasi kasar untuk 1 engineer + 1 desainer paruh waktu; satuan minggu kerja.

| Fase | Isi | Estimasi | Prasyarat |
|---|---|---|---|
| **0. Fondasi** | Selesaikan Sprint 0 roadmap internal; ukur baseline (T6) | 1 minggu | — |
| **1. Validasi desain** | Uji kegunaan prototipe Bento Pulse + command bar (5–8 partisipan); finalkan token motion | 1–2 minggu | Fase 0 paralel |
| **2. Fondasi UI** | T1 (motion), T2 (tema), T5 (rute), komponen dasar: tab bar, chip konteks; **T9 BentoGrid + 2 ubin dasar (hero, transaksi)** | 2–3 minggu | Fase 1 |
| **3. Command Bar** | **T10 CommandParser + CommandBar + useCommandBar**; unit test 50 frasa; integrasi Reanimated shake; SET-2 toggle | 1–2 minggu | Fase 2 (T9 minimal) |
| **4. Bento lengkap** | Ubin sparkline (T4, DrawSVG), ring, target, reminder; **T11 Flip** pada transaksi masuk; NAV-*, HOME-* lengkap | 2 minggu | Fase 3 |
| **5. Rilis inti** | TX-1..5, TGT-1..3, SET-2; QA di perangkat nyata ≤ 360 dp; a11y TalkBack | 2 minggu | Fase 4 |
| **6. Rilis lanjutan** | TGT-4..7, RPT-*, WAL-*, SET-1/3, CMD-8 (lanjutan dari command bar) | 3 minggu | Fase 5 |
| **7. Polesan** | AUTH-*, state empty/error/sukses, audit a11y, audit performa, dokumentasi | 1–2 minggu | Fase 6 |

**Command bar (Fase 3) di-parallel-kan setelah BentoGrid minimal selesai** karena command bar berdiri sendiri secara teknis — ia hanya butuh store transaksi dan ubin transaksi terbaru untuk menampilkan hasilnya.

**Kriteria selesai per fase:** typecheck dan test hijau; guard warna hardcode hijau; layar yang disentuh lolos checklist a11y dan reduced-motion; tidak ada regresi baseline performa; **parse rate command bar ≥ 80% pada test suite standar**.

---

## 15. Pertanyaan Terbuka (perlu keputusan pemilik produk)

> Dari 6 pertanyaan v1.0, **pertanyaan #2 (layout)** sudah terjawab. Tersisa 4 pertanyaan aktif + 1 pertanyaan baru.

| # | Pertanyaan | Dampak | Usulan |
|---|---|---|---|
| 1 | **Apakah ada rencana target web (Expo Web / PWA)?** | Menentukan apakah GSAP dipakai di produk atau hanya prototipe | Jalur A + B sekarang; evaluasi C setelah rilis inti |
| 3 | **Warna brand final: `#0EAD69` atau `#1DB954`?** | Konsistensi peluncuran | Satukan ke `#0EAD69` |
| 4 | **Apakah "Target" tepat sebagai nama tab, atau "Tabungan"?** | Pelabelan IA | Uji istilah saat uji kegunaan |
| 5 | **Apakah mode gelap menjadi default atau ikuti sistem?** | Bento Pulse mengandalkan mode terang; tidak sekritis v1.0 karena C tidak dipilih | Tetap ikuti sistem |
| **8** | **[BARU] Apakah command bar perlu mendukung multi-dompet eksplisit?** Contoh: "28rb kopi ke Dompet BCA". Ini membutuhkan parser yang lebih kompleks. | Menentukan kompleksitas `CommandParser` v1 | **v1: selalu ke dompet aktif**; v2 (CMD-9 / P2): parsing dompet eksplisit |

---

## 16. Risiko dan Mitigasi **[DIUBAH]**

| Risiko | Kemungkinan | Dampak | Mitigasi |
|---|---|---|---|
| Pengguna tidak mengerti command bar tanpa panduan | Sedang | Sedang | Placeholder teks yang jelas; hint row selalu ada; tur onboarding singkat (1 langkah); dapat dinonaktifkan |
| Parse rate command bar < 80% pada bahasa bebas | Sedang | Sedang | Test 50 frasa sebelum rilis; dictionary keyword dapat diperluas tanpa rilis baru; FAB selalu tersedia sebagai fallback |
| Grid bento patah di layar ≤ 360 dp | Sedang | Sedang | Aturan fallback 1 kolom di bagian 13.4; uji di perangkat nyata Fase 5 |
| Perubahan IA membingungkan pengguna lama | Sedang | Tinggi | Tur singkat satu kali; rilis bertahap |
| Animasi menurunkan performa di perangkat menengah | Sedang | Sedang | Aturan 9.5; uji di perangkat nyata; fallback reduced-motion |
| Redesign berjalan sementara fondasi belum stabil | Sedang | Tinggi | Fase 0 wajib selesai dulu |
| Ruang lingkup melebar (menambah fitur baru) | Sedang | Tinggi | Non-tujuan 4.2 ditegakkan di review; command bar adalah UI bukan fitur baru |

---

## Lampiran A — Checklist review motion (diturunkan dari gsap-skills)

- [ ] Hanya transform/opacity yang dianimasikan
- [ ] Urutan memakai timeline + posisi relatif/label, bukan `delay` berantai
- [ ] Nilai memakai token (durasi, ease, stagger), tanpa angka acak
- [ ] Ada varian reduced-motion
- [ ] Cleanup saat unmount/blur (analog `ctx.revert()`)
- [ ] Tidak ada animasi tak terbatas selain skeleton
- [ ] Gerak sering-berubah memakai satu nilai bersama (analog `quickTo`)
- [ ] Daftar panjang hanya menganimasikan item yang terlihat
- [ ] Animasi tidak menghalangi interaksi (khususnya command bar: input tetap responsif saat shake)
- [ ] Gerak menjelaskan perubahan, bukan hanya menghias
- [ ] **[BARU] Flip dipakai pada semua transisi layout (ubin, daftar transaksi)**
- [ ] **[BARU] DrawSVG dipakai pada animasi awal sparkline dan ring**
- [ ] **[BARU] Command bar shake menggunakan keyframes bukan delay berantai**

## Lampiran B — Inventaris layar saat ini (27 berkas, tidak berubah dari v1.0)

Auth: Onboarding, Login, Register, ForgotPassword. Beranda: Dashboard, InsightDetail, Notification. Transaksi: TransactionList, AddTransaction, TransactionDetail, RecurringTransaction. Tabungan: SavingList, AddSavingGoal, SavingDetail. Utang: DebtList, AddDebt, DebtDetail. Anggaran: Budget. Dompet: WalletList, AddWallet, QRScanner, JoinWallet. Laporan: Report. Setelan: Settings, Profile, CategoryManagement, ExportData.

## Lampiran C — CommandParser: contoh frasa dan hasil parse yang diharapkan

Ini adalah set minimal untuk unit test (T12). Harus diperluas ke 50 frasa sebelum rilis.

| Input | amount | type | category | description |
|---|---|---|---|---|
| `28rb kopi` | 28.000 | expense | Makan & Minum | Kopi |
| `28000 kopi` | 28.000 | expense | Makan & Minum | Kopi |
| `+2jt gaji` | 2.000.000 | income | Pemasukan | Gaji |
| `+500rb dari Salsa` | 500.000 | income | Pemasukan | Dari Salsa |
| `15rb parkir` | 15.000 | expense | Transport | Parkir |
| `120rb indomaret` | 120.000 | expense | Belanja | Indomaret |
| `350rb tagihan listrik` | 350.000 | expense | Tagihan | Tagihan Listrik |
| `1.5jt sewa` | 1.500.000 | expense | Lainnya | Sewa |
| `kopi` | null | — | — | — (gagal: tidak ada angka) |
| `` (kosong) | null | — | — | — (tidak dikirim) |

## Lampiran D — Sumber

- Repo: `railan-zalali/tabungin` (branch `BARU`): `package.json`, `app.json`, `src/constants/*`, `src/navigation/TabNavigator.tsx`, `src/screens/dashboard/DashboardScreen.tsx`, `src/database/schema.ts`, `docs/*.md`
- Repo: `greensock/gsap-skills` (README, `skills/llms.txt`, `skills/gsap-*/SKILL.md`)
- Prototipe: `layouts/layout-b-bento-pulse.html`, `layouts/layout-c-focus-stream.html`, `layouts/shared.js`, `layouts/shared.css`

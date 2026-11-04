# PRD — Penyempurnaan UIUX & Sistem Motion Tabungin
## Versi 3.0 — Fase "Selesaikan yang Sudah Dibangun" + UX Scan Struk (OCR)

| | |
|---|---|
| **Produk** | Tabungin (aplikasi keuangan pribadi, Expo / React Native, local-first) |
| **Basis analisis** | Repo `railan-zalali/tabungin`, branch `addFeature` (HEAD `210d5d1 add tesseract`), di-clone dan dibaca langsung |
| **Referensi motion** | `greensock/gsap-skills` (core, timeline, scrolltrigger, plugins, utils, react, frameworks, performance) |
| **Dokumen sebelumnya** | `PRD-v2.md` (Bento Pulse + Command Bar, 14 Okt 2026) |
| **Tanggal** | 2 November 2026 |
| **Status** | Draft untuk review. Ada 6 pertanyaan terbuka di bagian 12 |

> **Batas analisis (baca dulu).** Analisis ini **statis**: saya membaca kode, `package.json`, `app.json`, `PRD-v2.md`, dan skill GSAP. Saya **tidak** menjalankan aplikasi, tidak menjalankan test/typecheck, dan tidak melakukan riset pengguna. Semua temuan di bagian 3 disertai bukti berkas, tetapi angka hasil `grep` adalah **heuristik** dan harus diverifikasi sebelum dijadikan baseline. Layar yang saya baca penuh: `DashboardScreen`, `OcrScanScreen`, `CommandBar`, `TabNavigator`, `src/motion/index.ts`, `OcrConfirmationForm`, `OcrProcessingOverlay`, `ProgressBar`. Layar lain (Laporan, Setelan, Onboarding, dll.) hanya diaudit lewat pola kode, belum dibaca satu per satu.

---

## 1. Ringkasan Eksekutif

`PRD-v2` sudah **sebagian besar diimplementasikan** di branch ini: ada `BentoGrid`, enam ubin bento, `CommandBar` + parser lokal, `QuickAddSheet`, `ContextSheet`, tab dock 4 item, modul `src/motion/`, dan fitur baru OCR scan struk. Jadi PRD ini **bukan redesign ulang**. Tujuannya menutup jarak antara apa yang dijanjikan PRD-v2 dan apa yang sekarang ada di kode, ditambah merapikan UX fitur OCR yang baru masuk.

Tiga temuan terbesar:

1. **Sistem motion belum benar-benar menjadi sistem.** Token dan hook reduced-motion sudah ada, tetapi sebagian besar layar (Utang, Tabungan, Onboarding, Berulang, bahkan Beranda sendiri) masih memakai `FadeInDown.delay(n).springify()` literal tanpa token dan tanpa varian reduced-motion. Ini melanggar tujuan G5 PRD-v2.
2. **Command bar tidak "selalu terlihat".** Ia dirender di *ujung* `ScrollView` Beranda, setelah semua ubin, bukan menempel di atas tab bar. Pengguna harus scroll untuk menemukan jalur pencatatan tercepat.
3. **OCR terisolasi.** Pintu masuknya hanya dari dalam `AddTransactionScreen`. Tidak ada dari FAB/QuickAddSheet, command bar, maupun Beranda. Hasil scan dipaksa melewati 3 layar, dan layar review bersifat baca-saja.

**Tentang GSAP (keputusan teknis penting).** GSAP adalah library DOM. Ia **tidak berjalan di React Native**, dan `package.json` memang tidak memuatnya. Karena itu PRD ini memakai GSAP-skills sebagai **(a) kosakata & disiplin koreografi** (timeline, posisi relatif, stagger, `matchMedia`, aturan performa) yang diimplementasikan di native lewat Reanimated 4, dan **(b) GSAP asli** hanya untuk permukaan web (prototipe, landing page, opsional Expo Web). Detail di bagian 4.

---

## 2. Konteks: Apa yang Sudah Ada

| Aspek | Kondisi di `addFeature` |
|---|---|
| Runtime | Expo 55, RN 0.83, React 19.2, TypeScript 5.9 |
| Animasi | `react-native-reanimated` 4.2.1 + `react-native-worklets`, dipakai di 35 berkas `src/**` |
| State / data | Zustand (12 store, termasuk `useOcrStore`), Expo SQLite, Supabase sync |
| Beranda | `BentoGrid` + `HeroBentoTile`, `SparklineBentoTile`, `BudgetRingBentoTile`, `GoalProgressBentoTile`, `AttentionBentoTile`, `RecentTransactionsBentoTile`, `CommandBar` |
| Navigasi | Dock 4 tab (Beranda, Transaksi, Target, Laporan) + `QuickAddSheet` + `ContextSheet` (avatar) |
| OCR | `react-native-tesseract-ocr`, `OcrScanScreen` (idle → kamera/galeri → processing → review → error), komponen `components/ocr/*` |
| Motion module | `src/motion/index.ts`: `Ease`, `useReducedMotion` (preferensi pengguna ‖ sistem), `createTimeline`, `useShake`, `useCountUp`, `usePressScale` |
| Test | 51 berkas test; ada guard `hardcodedColors`, `motion.test`, `commandBar.test`, `commandParser.test` |
| Ukuran layar terbesar | `AddTransactionScreen` 929 baris (PRD-v2 mencatat 688), `SettingsScreen` 633, `RecurringTransactionScreen` 619 |

**Kekuatan yang dipertahankan:** arsitektur local-first, token tema + mode gelap, komponen komposisi (`ScreenShell`, `ContentPanel`, `StatePanel`), kebiasaan aksesibilitas (116 `Pressable`/`TouchableOpacity` berbanding 118 `accessibilityLabel`), parser command bar yang sepenuhnya lokal, dan pernyataan privasi OCR yang jujur ("dibaca di perangkat").

---

## 3. Hasil Audit: Temuan UIUX

Tingkat: **T** tinggi (merusak janji produk/PRD atau aksesibilitas), **S** sedang, **R** rendah.

### 3.1 Motion

| # | Temuan | Bukti | Tk. |
|---|---|---|---|
| M1 | **Animasi masuk literal, tanpa token, tanpa reduced-motion.** Sebanyak 30 pemanggilan `.delay(` bukan dari token dan 32 pemanggilan `springify()`. Delay dirantai manual (`60, 120, 180, 240`) alih-alih timeline/stagger. | `DebtDetailScreen`, `AddDebtScreen`, `DebtListScreen`, `AddSavingGoalScreen`, `SavingDetailScreen`, `GoalStatsGrid`, `SavingGoalCard`, dst. | T |
| M2 | **16 berkas ber-`entering=` tidak merujuk `useReducedMotion`/token `motion.`** (heuristik; sebagian mungkin memakai nama variabel lain, jadi ini batas atas). Termasuk `DashboardScreen`, `SparklineBentoTile`, `OnboardingScreen`. | grep `entering=` vs `useReducedMotion\|reduceMotion\|motion\.` | T |
| M3 | **Dua animasi tak terbatas tanpa varian reduced-motion**: shimmer `SkeletonLoader` dan pulse `HeroSummaryCard`. | `withRepeat` di kedua berkas | S |
| M4 | **`ProgressBar` menganimasikan `width`** (properti layout), melanggar aturan "hanya transform/opacity" yang PRD-v2 tulis sendiri (§9.5) dan skill `gsap-performance`. | `ProgressBar.tsx`: `width: \`${widthValue.value}%\`` | S |
| M5 | **`createTimeline()` berbasis `setTimeout`.** Langkah dijadwalkan di thread JS, lalu menulis `shared value`. Tidak ada pause/reverse/seek/progress, rawan jank saat JS sibuk, dan bukan padanan semantik `gsap.timeline()`. Posisi `'<'` dan `'<>'` diperlakukan sama. | `src/motion/index.ts` | S |
| M6 | **Progres OCR melompat.** Lebar `progressFill` memakai style statis dari `progress` tanpa transisi; langkah di daftar berganti tanpa gerak yang menjelaskan. | `OcrProcessingOverlay.tsx` | R |
| M7 | **Tidak ada guard test untuk disiplin motion.** Guard ada untuk warna hardcode, tetapi saya tidak menemukan guard untuk delay literal, animasi properti layout, atau wajib-reduced-motion (T8 di PRD-v2 belum terealisasi). | `__tests__/guards/` | S |

### 3.2 Beranda & Command Bar

| # | Temuan | Bukti | Tk. |
|---|---|---|---|
| H1 | **Command bar ada di dalam `ScrollView`, setelah grid**, bukan menempel di atas tab bar. Bertentangan dengan PRD-v2 §10.3 ("selalu terlihat") dan prinsip #1/#8. Di layar kecil, ia berada di luar viewport. | `DashboardScreen.tsx`: `<CommandBar>` setelah `</BentoGrid>` | T |
| H2 | **Konteks ganda dan salah isi.** Badge profil muncul dua kali (di header `contextBadges` dan di `contextRow`). Tanggal lengkap tampil dua kali (subtitle header dan chip), padahal PRD meminta chip periode bulan + dompet/Personal yang bisa diganti. Chip "N dompet" bukan kontrol. | `DashboardScreen.tsx` | S |
| H3 | **Loading memakai teks**, bukan skeleton berbentuk ubin, bertentangan dengan PRD-v2 §8.5. | `loadingNote` "Menyiapkan data anggaran & target…" | S |
| H4 | **Target sentuh command bar kecil**: tombol kirim 32 dp, ikon hapus 18 dp (hitSlop 10), hint 11 dp. PRD-v2 menetapkan ≥ 48 dp. | `CommandBar.tsx` styles | T |
| H5 | **Tidak ada undo setelah simpan.** Konfirmasi hanya hint singkat; tidak ada toast/snackbar/undo di seluruh `src` (grep `toast\|undo\|snackbar` kosong). Salah ketik "280rb" menjadi transaksi permanen sampai pengguna membuka detail. | grep | T |
| H6 | **Parse gagal hanya terdeteksi saat submit**; preview hanya muncul bila berhasil. Tidak ada saran koreksi, chip kategori yang bisa diganti sebelum simpan, atau contoh yang bisa diketuk untuk pengguna baru. | `CommandBar.tsx`, `useCommandBar` | S |
| H7 | **Aksen tab per fitur** (`primary/success/warning/info`) di `TAB_META` bertentangan dengan prinsip PRD-v2 "aksen hanya untuk status, bukan dekorasi". | `TabNavigator.tsx` | R |

### 3.3 OCR scan struk

| # | Temuan | Bukti | Tk. |
|---|---|---|---|
| O1 | **Satu-satunya pintu masuk ada di dalam `AddTransactionScreen`** (2 titik). Tidak ada di `QuickAddSheet`, `CommandBar`, atau Beranda. Fitur yang dijual sebagai jalan pintas justru butuh 2 langkah navigasi untuk dicapai. | grep `OcrScan` | T |
| O2 | **Alur 3 layar** (OcrScan modal → review → `AddTransaction` prefill). Layar review **baca-saja**: pengguna melihat nominal salah, tetapi harus menekan "Gunakan hasil scan" lalu mengoreksi di layar berikutnya. | `OcrConfirmationForm.tsx`, `handleUseResult` | T |
| O3 | **Tidak ada pembatalan eksplisit saat pemrosesan.** Overlay hanya berisi teks "Tetap di halaman ini sampai analisis selesai." | `OcrProcessingOverlay.tsx` | S |
| O4 | **Overlay tidak punya live region** untuk pembaca layar, dan memakai `ActivityIndicator` + progres 0–100% tanpa makna waktu. | idem | S |
| O5 | **Keyakinan (confidence) hanya berupa warna + badge**. Ada legenda teks, bagus, tetapi field berkeyakinan rendah tidak diberi tindakan langsung (mis. ketuk untuk edit, saran alternatif nominal). | `ExtractedFieldRow`, `ConfidenceBadge` | S |
| O6 | **Status error generik** untuk semua kegagalan. Tidak membedakan "izin kamera ditolak", "gambar buram", "TOTAL tidak ditemukan", "mesin OCR tidak tersedia di build ini". Kasus terakhir hanya muncul sebagai catatan kecil di layar idle. | `OcrScanScreen.tsx` | S |
| O7 | **Hasil struk tidak terlihat di luar form.** Setelah transaksi tersimpan, tidak ada penanda bahwa transaksi berasal dari struk (ikon/lampiran) di `TransactionItem` yang dapat dibuka. *(Perlu verifikasi di `TransactionItem`/`TransactionDetailScreen`; belum saya baca.)* | — | R |

### 3.4 Konsistensi & kompleksitas

| # | Temuan | Tk. |
|---|---|---|
| K1 | `AddTransactionScreen` tumbuh dari 688 ke 929 baris karena prefill OCR; sulit diuji dan diberi motion. | S |
| K2 | Layar Target/Utang/Tabungan punya pola masuk berbeda dengan Beranda (spring vs timing), sehingga terasa seperti dua produk. | S |
| K3 | Penggunaan `useWindowDimensions`/`Dimensions` hanya 5 tempat; fallback grid 1 kolom ≤ 360 dp (PRD-v2 §13.4) **belum bisa saya konfirmasi** dari pembacaan. Perlu uji perangkat. | S |

---

## 4. Keputusan Teknis: GSAP di Aplikasi React Native

### 4.1 Fakta

- GSAP menganimasikan DOM/SVG/objek JS. React Native tidak punya DOM. `gsap.to(".box")` dengan selector CSS tidak punya sasaran di komponen RN.
- `app.json` tidak memuat target web; `package.json` tidak memuat `gsap` maupun `@gsap/react`.
- Reanimated 4 sudah terpasang, berjalan di UI thread, dan sudah dipakai di 35 berkas.

Mengganti Reanimated dengan GSAP di aplikasi native **bukan** rekomendasi PRD ini.

### 4.2 Strategi tiga jalur (dipertahankan dari v2, dipertegas)

| Jalur | Permukaan | Teknologi | Rekomendasi |
|---|---|---|---|
| **A. Native** | Aplikasi Android (utama) | Reanimated 4 + `src/motion/`, dengan kosakata dan disiplin GSAP | **Wajib** |
| **B. Web** | Prototipe layout, landing page, halaman marketing | GSAP 3 asli (`gsap`, `@gsap/react`, `Flip`, `DrawSVGPlugin`, `SplitText`, `ScrollTrigger`) | **Dianjurkan** |
| **C. Expo DOM component** | Momen koreografi kompleks yang terisolasi (mis. perayaan target tercapai, slide onboarding) | GSAP di dalam komponen berdirektif `'use dom'` | **Opsional; belum diverifikasi.** Lihat catatan |

> **Catatan jalur C.** Expo menyediakan "DOM components" yang merender komponen web di dalam WebView. Saya belum memverifikasi dukungannya pada Expo 55 di repo ini, maupun biaya WebView pada perangkat Android menengah (memori, waktu mulai, sinkronisasi tema/gelap, aksesibilitas TalkBack). **Syarat masuk:** prototipe satu komponen + pengukuran sebelum diputuskan. Default PRD ini: tidak dipakai.

### 4.3 Padanan konsep (dasar port ke Reanimated)

| Konsep gsap-skills | Aturan di skill | Padanan native yang diwajibkan PRD ini |
|---|---|---|
| `gsap.timeline()` + position parameter (`"<"`, `"-=0.2"`, label) | Urutan lewat timeline, bukan `delay` berantai | `useMasterTimeline` (6.1): satu *shared value* progres 0→1 + `interpolate` per elemen |
| `stagger` | Satu tween ber-stagger lebih efisien dari banyak delay manual | Preset `staggerIn(index, token)` yang membaca `motion.stagger.*` |
| `gsap.matchMedia()` (`prefers-reduced-motion`) | Setiap gerak punya varian reduce | `useReducedMotion()` + `.reduceMotion(ReduceMotion.System)` pada builder (*verifikasi API di Reanimated 4.2.1*) |
| `Flip` | Animasikan perubahan layout dari state-ke-state | `layout={LinearTransition}` + `entering`/`exiting` bertoken |
| `DrawSVGPlugin` | Gambar garis SVG | `strokeDashoffset` via `useAnimatedProps` (sudah di `Sparkline`/`ProgressRing`) |
| `gsap.quickTo()` | Satu tween berulang untuk nilai sering berubah | Satu *shared value* + `withTiming` (tanpa membuat animasi baru tiap ketikan) |
| `gsap.utils.clamp/mapRange/interpolate` | Pemetaan nilai | `clamp`, `interpolate(..., Extrapolation.CLAMP)` |
| `useGSAP()` + `scope` + cleanup | Bersihkan saat unmount | `useEffect` cleanup / `cancelAnimation` + `kill()` pada timeline |
| Performance: transform + opacity saja | Hindari `width/height/top/left` | `scaleX` + `transformOrigin` menggantikan `width` |

---

## 5. Tujuan, Non-Tujuan, Metrik

### 5.1 Tujuan

| ID | Tujuan | Cara mengukur |
|---|---|---|
| G1 | **Motion terpusat:** 0 pemanggilan `.delay(<literal>)` dan 0 `springify()` mentah di `src/screens` dan `src/components` | Guard test (T7) |
| G2 | **Reduced-motion 100%:** setiap animasi masuk/keluar/berulang punya varian reduce | Guard test + uji manual (Setelan "Kurangi gerakan" + setelan sistem) |
| G3 | **Command bar selalu terlihat** di Beranda, aman terhadap keyboard, di semua ukuran layar | Uji perangkat ≤ 360 dp dan 130% skala teks |
| G4 | **Pencatatan bisa dibatalkan:** setiap simpan dari command bar/QuickAdd/OCR punya undo ≥ 5 detik | Uji fungsional |
| G5 | **OCR ≤ 2 ketukan dari Beranda** dan hasil dapat dikoreksi **di tempat** (tanpa pindah layar) | Hitung langkah; uji kegunaan |
| G6 | **Tidak ada regresi performa**: 60 fps di Android menengah saat intro Beranda dan saat daftar ≥ 500 item | Pengukuran sebelum/sesudah (T0) |
| G7 | Target sentuh ≥ 48 dp dan kontras AA pada seluruh elemen baru/yang disentuh | Audit manual + alat |

### 5.2 Non-tujuan

- Tidak mengganti Reanimated dengan GSAP di aplikasi native.
- Tidak mengubah skema SQLite, sync engine, RLS Supabase, atau mesin OCR (Tesseract) dan `receiptParser`.
- Tidak menambah fitur finansial baru (multi-currency, widget, dsb.).
- Tidak mengubah arsitektur informasi tab (4 tab + FAB) yang sudah diputuskan di v2, kecuali H7 (aksen).
- Tidak memakai layanan OCR/AI cloud. Seluruh pemrosesan tetap di perangkat.

### 5.3 Metrik (butuh baseline T0; angka adalah usulan)

| Metrik | Usulan target | Catatan |
|---|---|---|
| Waktu catat transaksi (command bar, 10 frasa standar) | median turun ≥ 25% terhadap baseline | Baseline belum ada |
| Waktu catat transaksi dari struk (scan → tersimpan) | turun ≥ 30% terhadap alur sekarang | Ukur alur 3-layar vs alur baru |
| Struk dengan ≥ 1 koreksi manual setelah scan | dilacak, bukan target | Indikator kualitas OCR + UX review |
| Pembatalan (undo) per 100 simpanan | dilacak | Sinyal salah-input; menilai manfaat G4 |
| Cold start dan frame drop intro Beranda | tidak lebih buruk dari baseline | Pengukuran di perangkat menengah |
| Skor SUS uji kegunaan | ≥ 80 (5–8 partisipan) | Termasuk tugas scan struk |

---

## 6. Kebutuhan Fungsional

Prioritas: **P0** rilis pertama, **P1** rilis kedua, **P2** setelahnya.

### 6.1 Sistem Motion v3 (P0)

| ID | Kebutuhan | Menutup |
|---|---|---|
| MOT-1 | **`useMasterTimeline` menggantikan `createTimeline` berbasis `setTimeout`.** Satu *shared value* `progress` (0→1) digerakkan oleh satu `withTiming`; tiap elemen memetakan rentang miliknya lewat `interpolate(progress, [start, end], [...], Extrapolation.CLAMP)` di worklet. Mendukung `play/pause/reverse/seek/kill`. API menerima label dan posisi relatif (`'<'`, `'<+40'`, `'-=80'`, label) yang diselesaikan **sekali** di awal. | M5 |
| MOT-2 | **Preset motion bertoken** di `src/motion/presets.ts`: `enterStack(index)`, `enterTile(index, 'center')`, `listItemIn`, `sheetIn`, `fadeSwap`. Semua membaca `motion.duration/ease/stagger/spring` dan mengembalikan builder Reanimated yang sudah `.reduceMotion(ReduceMotion.System)` atau varian fade ≤ 120 ms. | M1, M2 |
| MOT-3 | **Komponen `<Reveal index preset>` / `<RevealGroup>`** sebagai satu-satunya cara layar menambahkan animasi masuk. Layar tidak boleh memanggil `FadeInDown.delay(...)` langsung. | M1, K2 |
| MOT-4 | **Migrasi bertahap** seluruh `entering=` literal ke `Reveal` (daftar di Lampiran A), dimulai dari `DashboardScreen`, lalu Utang, Tabungan, Berulang, Onboarding. | M1, M2 |
| MOT-5 | **Animasi tak terbatas** (skeleton shimmer, pulse hero) memakai gate reduced-motion: dalam mode reduce tampil statis (warna netral, tanpa pulse). | M3 |
| MOT-6 | **`ProgressBar` memakai `transform: scaleX` + `transformOrigin: 'left'`** (atau `Animated` SVG), bukan `width`. Perilaku visual dan API komponen tetap. | M4 |
| MOT-7 | **Penyisipan item daftar** (transaksi baru dari command bar/QuickAdd/OCR) memakai `layout={LinearTransition}` + `entering` bertoken sebagai padanan Flip. Item yang tergeser tidak "lompat". | PRD-v2 T11 |
| MOT-8 | **Setiap pemanggilan motion baru wajib lolos Lampiran B** (checklist gsap-skills) sebelum merge. | — |

**Koreografi acuan (tetap dari v2, dipertegas).** Intro Beranda ≤ 700 ms: header → chip konteks → ubin dari tengah (`stagger.sm`) → hitung-naik saldo → garis sparkline tergambar → ring terisi → baris perhatian → command bar naik bersama dock. Dalam mode reduce: semua muncul serentak dengan fade ≤ 120 ms.

Sketsa padanan (desain, **belum diuji**):

```ts
// GSAP (web):                     // Native (sketsa MOT-1):
// tl.from(".hero", {y:16,         // const tl = useMasterTimeline({ duration: 700 });
//   autoAlpha:0}, 0)              // tl.add(heroStyle,   { from: {y:16, o:0} }, 0);
//  .from(".tile", {y:12,          // tl.add(tileStyle(i),{ from: {y:12, o:0} }, '<+70'); // stagger.sm
//   autoAlpha:0, stagger:.07,     // tl.add(cmdStyle,    { from: {y:24, o:0} }, '-=120');
//   from:"center"}, "<+0.07")     // tl.play();  // cleanup: tl.kill() saat unmount
//  .from(".cmd", {y:24,
//   autoAlpha:0}, "-=0.12");
```

### 6.2 Beranda & Command Bar (P0 kecuali dinyatakan)

| ID | Kebutuhan | Menutup |
|---|---|---|
| HOME-1 | **Pasang `CommandBar` di luar `ScrollView`**, di atas tab bar, dengan penanganan keyboard (`KeyboardAvoidingView` atau `react-native-keyboard-controller` bila sudah dipakai; evaluasi dulu). `contentBottomSpacing` dihitung termasuk tinggi command bar. | H1 |
| HOME-2 | **Satu baris konteks, bukan dua.** Hapus duplikasi badge di header; chip periode menampilkan "Nov 2026" (bukan tanggal penuh); chip dompet menjadi kontrol yang membuka `ContextSheet`. | H2 |
| HOME-3 | **Skeleton ubin** (bentuk sama dengan ubin asli) menggantikan teks "Menyiapkan data…". Satu pulse bersama, bukan per ubin. | H3 |
| HOME-4 | **State pengguna baru (kosong)**: tanpa transaksi/anggaran/target, ubin menampilkan ajakan satu aksi (mis. "Catat transaksi pertama" + contoh ketuk-untuk-isi pada command bar). Ubin kosong tidak boleh tampil sebagai angka nol dingin. | PRD-v2 §8.5 |
| HOME-5 (P1) | Aksen tab: seragamkan ke `primary` untuk status aktif; warna `warning/info/success` hanya untuk status data. | H7 |

| ID | Kebutuhan command bar | Menutup |
|---|---|---|
| CMD-1 | Tombol kirim ≥ 48 dp area sentuh (visual boleh 36–40 dp dengan `hitSlop`), tombol hapus ≥ 48 dp, hint ≥ 12 dp dan mengikuti skala teks. | H4 |
| CMD-2 | **Toast undo** 5 detik setelah simpan: "Tersimpan: Rp 28.000 · Makan & Minum  [Urungkan]". Undo menghapus transaksi yang baru dibuat dan memulihkan saldo. Live region mengumumkan hasil. Komponen `Toast` baru bertoken motion + varian reduce. | H5 |
| CMD-3 | **Preview ber-aksi:** saat parse berhasil, hint menampilkan chip kategori yang dapat diketuk untuk mengganti kategori sebelum Enter. | H6 |
| CMD-4 | **Saran awal:** saat kosong dan fokus, tampilkan 3 contoh yang dapat diketuk ("28rb kopi", "+2jt gaji", "15rb parkir"). Tampil terbatas (mis. 3 sesi pertama). | H6 |
| CMD-5 | **Pesan gagal spesifik:** bedakan "tidak ada nominal" vs "nominal tidak masuk akal" vs "kategori tidak dikenal (disimpan sebagai Lainnya)". | H6 |
| CMD-6 | **Ikon kamera di dalam command bar** membuka `OcrScan` langsung (pintu masuk OCR #1, lihat OCR-1). | O1 |

### 6.3 OCR scan struk (P0/P1)

| ID | Kebutuhan | Prio | Menutup |
|---|---|---|---|
| OCR-1 | **Tiga pintu masuk setara:** ikon kamera di command bar, aksi "Scan struk" di `QuickAddSheet`, dan tetap di `AddTransactionScreen`. Dari Beranda ≤ 2 ketukan ke kamera. | P0 | O1 |
| OCR-2 | **Review dapat diedit di tempat.** Tiap `ExtractedFieldRow` dapat diketuk membuka editor inline (nominal: keypad; tanggal: date picker; kategori: `CategoryPicker`; merchant: teks). Tombol utama berganti menjadi **"Simpan transaksi"** yang menyimpan langsung; "Lanjutan" membuka `AddTransaction` hanya bila pengguna butuh catatan/berulang. | P0 | O2, K1 |
| OCR-3 | **Field berkeyakinan rendah ditonjolkan**: urutan tampil mengutamakan field merah/kuning, ikon + teks (bukan warna saja), dan untuk nominal tampilkan hingga 2–3 kandidat angka dari struk yang dapat diketuk (bila `receiptParser` mengembalikannya; jika tidak, ini menjadi catatan pekerjaan di T6). | P1 | O5 |
| OCR-4 | **Overlay proses ber-koreografi:** garis pindai bergerak (transform) di atas pratinjau, tiap langkah pada daftar berganti dengan crossfade + centang, progres memakai `scaleX`. Mode reduce: tanpa garis pindai, langkah berganti instan. Tombol **"Batal"** selalu ada dan menghentikan pipeline. `accessibilityLiveRegion="polite"` mengumumkan langkah. | P0 | M6, O3, O4 |
| OCR-5 | **Kesalahan spesifik** dengan tindakan masing-masing: izin kamera ditolak (tombol ke setelan + pilih galeri), gambar buram/gelap (tips + coba lagi), TOTAL tidak ditemukan (isi nominal manual, field lain tetap terisi), mesin OCR tidak tersedia (alihkan ke manual dengan penjelasan satu kalimat). | P0 | O6 |
| OCR-6 | **Transisi hasil → form/transaksi:** nilai "mengalir" dari baris review ke baris transaksi baru (padanan Flip, MOT-7). Mode reduce: fade. | P1 | — |
| OCR-7 | **Penanda struk pada transaksi**: ikon lampiran di `TransactionItem`; `TransactionDetailScreen` membuka pratinjau struk. *(Verifikasi kondisi sekarang dulu.)* | P1 | O7 |
| OCR-8 | Pernyataan privasi tetap tampil, dan ditautkan ke setelan "simpan gambar struk" (satu ketukan). | P1 | — |

### 6.4 Layar Target, Utang, Tabungan, Berulang, Onboarding (P1)

| ID | Kebutuhan |
|---|---|
| TGT-1 | Ganti seluruh animasi masuk literal dengan `Reveal` (MOT-3). Urutan masuk satu pola: header → hero → blok (stagger.sm). |
| TGT-2 | Perayaan target tercapai/utang lunas ≤ 1,2 detik, memakai konfeti yang ada dengan cleanup benar. Mode reduce: kartu "Target tercapai" statis + haptik (bila aktif). |
| TGT-3 | Kartu target dan utang memakai `ProgressRing`/`ProgressBar` yang sudah memenuhi MOT-6, dengan status berupa warna + ikon + teks. |
| ONB-1 | Onboarding: satu timeline per slide (judul → ilustrasi → badan), tanpa delay berantai; mode reduce memakai fade. *(Pengganti `SplitText`-gaya hanya di versi web.)* |

### 6.5 Aksesibilitas & ukuran (P0, berlaku lintas fitur)

| ID | Kebutuhan |
|---|---|
| A11Y-1 | Setiap `Toast`, hint command bar, progres OCR, dan hasil scan memakai live region atau `announceForAccessibility`. |
| A11Y-2 | Uji TalkBack pada: dock, command bar + toast undo, `QuickAddSheet`, alur OCR penuh, `ContextSheet`. |
| A11Y-3 | Layout tidak patah pada skala teks 130% dan lebar ≤ 360 dp (grid 1 kolom). Teks bernilai uang tidak terpotong tanpa alternatif (`adjustsFontSizeToFit` atau pemendekan "jt/rb" yang konsisten). |
| A11Y-4 | Setiap animasi baru diuji dengan "Kurangi gerakan" aktif dari Setelan **dan** dari sistem. |

---

## 7. Permukaan Web dengan GSAP Asli (Jalur B, P2)

Jalur ini tidak menyentuh aplikasi Android. Dipakai untuk prototipe interaksi, landing page, dan dokumentasi motion yang dapat dibuka stakeholder tanpa build Android.

Aturan dari gsap-skills yang wajib diikuti pada keluaran jalur ini:

- Instal dari paket publik: `npm install gsap @gsap/react`. Seluruh plugin (Flip, DrawSVG, SplitText, ScrollTrigger) ada di paket yang sama dan gratis. **Jangan** membuat `.npmrc` token atau registry privat.
- Daftarkan plugin sekali di level modul: `gsap.registerPlugin(useGSAP, Flip, DrawSVGPlugin, ScrollTrigger)`.
- Di React: `useGSAP(() => {...}, { scope: ref })`; callback event memakai `contextSafe`; tidak ada `useEffect` manual untuk GSAP.
- Urutan dengan `gsap.timeline()` + position parameter, bukan `delay` berantai.
- Reduced-motion lewat `gsap.matchMedia()`:

```js
const mm = gsap.matchMedia();
mm.add("(prefers-reduced-motion: no-preference)", () => {
  const tl = gsap.timeline({ defaults: { duration: 0.36, ease: "power3.out" } });
  tl.from(".hero",  { y: 16, autoAlpha: 0 })
    .from(".tile",  { y: 12, autoAlpha: 0, stagger: { each: 0.07, from: "center" } }, "<0.07")
    .from(".cmd",   { y: 24, autoAlpha: 0 }, "-=0.12");
});
mm.add("(prefers-reduced-motion: reduce)", () => {
  gsap.from(".hero, .tile, .cmd", { autoAlpha: 0, duration: 0.12 });
});
// cleanup: useGSAP otomatis me-revert context; mm.revert() bila dibuat manual.
```

- Penyisipan daftar: `Flip.getState(items)` → ubah DOM → `Flip.from(state, { duration: 0.24, ease: "power2.inOut", onEnter: els => gsap.fromTo(els, {autoAlpha:0, y:-14}, {autoAlpha:1, y:0}) })`.
- Garis sparkline/ring: `DrawSVGPlugin` dengan `drawSVG: "0% → 100%"`.
- Animasi hanya `x/y/scale/rotation/autoAlpha`; hindari `width/height/top/left`.

**Hasil yang diharapkan:** (1) prototipe web Beranda + OCR review untuk uji kegunaan sebelum implementasi native, (2) nilai durasi/ease/stagger yang **sama** dengan `Motion` di `theme.ts`, sehingga keputusan desain di web dapat dipindah apa adanya ke native.

---

## 8. Kebutuhan Non-Fungsional

| Area | Kebutuhan |
|---|---|
| Performa | Animasi hanya `transform`/`opacity`; tidak ada `setTimeout` untuk menjadwalkan animasi (MOT-1); animasi berhenti saat layar tidak fokus; daftar panjang hanya menganimasikan item terlihat |
| Offline | Command bar, OCR, undo, dan toast sepenuhnya lokal; tidak ada ketergantungan jaringan di alur utama |
| Privasi | OCR tetap on-device; gambar struk hanya disimpan sesuai setelan; undo menghapus juga baris `receipt` yatim |
| Lokalisasi | Bahasa Indonesia; format `Rp`; semua salinan baru di satu tempat (bukan hardcode di komponen) |
| Mode gelap | Semua komponen baru memakai token tema; guard `hardcodedColors` tetap hijau |
| Kompatibilitas | Android-first; ≤ 360 dp dan 130% skala teks wajib lolos |
| Keselamatan data | Undo hanya menghapus transaksi yang dibuat oleh aksi tersebut (id transaksi disimpan di closure toast), tidak pernah berdasarkan "transaksi terakhir" |

---

## 9. Rencana Teknis

### 9.1 Pekerjaan

| ID | Pekerjaan | Berkas utama | Bergantung pada |
|---|---|---|---|
| T0 | **Baseline**: jalankan `npm run verify`; ukur frame drop intro Beranda, cold start, waktu catat command bar & alur OCR sekarang | — | — |
| T1 | `useMasterTimeline` + unit test (play/pause/seek/kill, resolusi posisi) | `src/motion/` | T0 |
| T2 | `presets.ts` + `Reveal`/`RevealGroup`; verifikasi API `ReduceMotion` di Reanimated 4.2.1 | `src/motion/`, `src/components/common/` | T1 |
| T3 | Migrasi `entering=` literal (Lampiran A), per layar, satu PR per kelompok | `src/screens/*`, komponen kartu | T2 |
| T4 | `ProgressBar` → `scaleX`; gate reduced-motion pada `SkeletonLoader`, `HeroSummaryCard` | komponen terkait | T2 |
| T5 | `Toast` + undo transaksi (+ pembersihan receipt yatim) | `src/components/common/`, store transaksi/OCR | T2 |
| T6 | Perbaikan `CommandBar`: posisi di luar scroll, keyboard, target sentuh, chip kategori, contoh, ikon kamera | `DashboardScreen`, `CommandBar`, `useCommandBar` | T5 |
| T7 | **Guard test baru**: larang `.delay(<angka>)` dan `springify()` di luar `src/motion/`; larang animasi properti layout; wajib rujukan reduced-motion untuk `withRepeat`/`entering` | `__tests__/guards/` | T3 sebagian |
| T8 | Peta ulang alur OCR: pintu masuk (OCR-1), review inline (OCR-2), overlay + batal (OCR-4), error spesifik (OCR-5) | `OcrScanScreen`, `components/ocr/*`, `QuickAddSheet` | T5, T6 |
| T9 | Ekstrak logika prefill OCR dari `AddTransactionScreen` ke hook/komponen terpisah | `AddTransactionScreen` | T8 |
| T10 | Prototipe web GSAP (Jalur B): Beranda + review OCR | repo/folder terpisah | T0 |
| T11 | Dokumentasi: `docs/motion.md` (token, preset, checklist), pembaruan README | `docs/` | T2 |

### 9.2 Strategi pengujian

- **Unit:** `useMasterTimeline` (posisi relatif, label, seek), `Toast`/undo (menghapus id yang benar, tidak menghapus transaksi lain), preset (mode reduce menghasilkan varian fade).
- **Komponen (RNTL):** `CommandBar` (target sentuh, chip kategori, toast), `OcrConfirmationForm` (edit inline, field rendah tampil dulu), `OcrProcessingOverlay` (tombol batal, live region).
- **Guard:** T7. Tambahkan juga guard yang memastikan setiap file `entering=`/`layout=` memakai `Reveal` atau preset.
- **Manual di perangkat:** Android ≤ 360 dp, skala teks 130%, mode gelap, TalkBack, "Kurangi gerakan" (Setelan dan sistem), aliran offline.
- **Uji kegunaan:** 5–8 partisipan; tugas: catat lewat command bar, batalkan salah input, scan struk dan koreksi nominal.

---

## 10. Rencana Rilis

Estimasi kasar untuk 1 engineer + 1 desainer paruh waktu (minggu kerja). **Estimasi ini belum divalidasi terhadap kecepatan tim.**

| Fase | Isi | Estimasi | Kriteria selesai |
|---|---|---|---|
| 0. Baseline | T0; konfirmasi temuan K3, O7; keputusan pertanyaan #1–#3 | 1 | Angka baseline tercatat |
| 1. Fondasi motion | T1, T2, T4, T7 (guard dalam mode *warn* dulu) | 1–2 | `Reveal` dipakai di Beranda; test hijau |
| 2. Beranda & command bar | T5, T6, HOME-1..4, CMD-1..6 | 2 | G3, G4 lolos di perangkat ≤ 360 dp |
| 3. OCR | T8, T9, OCR-1..5 | 2 | G5 lolos; alur OCR lolos TalkBack |
| 4. Migrasi layar | T3 sisa (Utang, Tabungan, Berulang, Onboarding), TGT-*, ONB-1; guard T7 menjadi *fail* | 2 | G1, G2 lolos; 0 pelanggaran guard |
| 5. Polesan | OCR-6..8, HOME-5, A11Y-*, T11; uji kegunaan | 1–2 | SUS ≥ 80; baseline tidak memburuk |
| (paralel) Web | T10 prototipe GSAP | 1 | Prototipe bisa dibuka stakeholder |

---

## 11. Risiko dan Mitigasi

| Risiko | Kemungkinan | Dampak | Mitigasi |
|---|---|---|---|
| Migrasi `entering=` mengubah "rasa" layar yang sudah disukai pengguna | Sedang | Sedang | Pertahankan nilai spring/durasi sedekat mungkin pada preset awal; uji A/B internal |
| `useMasterTimeline` lebih rumit dari yang diperkirakan di Reanimated 4 | Sedang | Sedang | Prototipe kecil dulu (Beranda saja); bila gagal, pertahankan `entering` bertoken (MOT-2/3) tanpa timeline master |
| API `ReduceMotion`/`LinearTransition` berbeda di 4.2.1 | Rendah–sedang | Rendah | Verifikasi di T2 sebelum migrasi massal |
| Command bar di luar scroll bentrok dengan keyboard/dock | Sedang | Tinggi | HOME-1 diuji di ≥ 3 perangkat; fallback: kembali ke pola sheet bila tidak stabil |
| Undo menghapus data yang salah | Rendah | **Tinggi** | Hapus berdasar id yang dibuat aksi itu; test khusus; tidak pernah "hapus terakhir" |
| Edit inline OCR menduplikasi validasi `AddTransaction` | Sedang | Sedang | Ekstrak validasi ke `utils/validation.ts` yang sama (T9) |
| Akurasi Tesseract memburuk di struk nyata sehingga UX review jadi beban | Sedang | Sedang | OCR-3 + OCR-5; ukur "struk dengan ≥ 1 koreksi" |
| Jalur C (DOM component) dipaksakan padahal berat | Rendah | Sedang | Default tidak dipakai; syarat prototipe + pengukuran |
| Ruang lingkup melebar menjadi fitur baru | Sedang | Tinggi | Non-tujuan 5.2 ditegakkan di review |

---

## 12. Pertanyaan Terbuka

| # | Pertanyaan | Dampak | Usulan |
|---|---|---|---|
| 1 | Apakah ada rencana target web (Expo Web/PWA)? | Menentukan apakah GSAP masuk produk atau hanya prototipe | Jalur A + B sekarang; evaluasi C setelah Fase 3 |
| 2 | Apakah `receiptParser` dapat mengembalikan beberapa kandidat nominal? | Menentukan kelayakan OCR-3 | Cek di `receiptParser.ts`; bila tidak, OCR-3 bagian kandidat ditunda |
| 3 | Apakah transaksi dari struk sudah memiliki penanda di daftar/detail? | Menentukan lingkup OCR-7 | Verifikasi di Fase 0 |
| 4 | Apakah `react-native-keyboard-controller` boleh ditambahkan, atau cukup `KeyboardAvoidingView`? | Perilaku command bar di luar scroll | Coba `KeyboardAvoidingView` dulu; tambah library hanya bila gagal |
| 5 | Berapa lama jendela undo (usulan 5 dtk) dan apakah berlaku juga untuk QuickAdd dan OCR? | Konsistensi | 5 dtk, berlaku untuk ketiganya |
| 6 | Apakah aksen warna per tab (H7) disengaja sebagai identitas? | Lingkup HOME-5 | Uji istilah/warna saat uji kegunaan; default seragamkan |

---

## Lampiran A — Daftar target migrasi motion (dari audit)

Berkas ber-`entering=` yang **tidak** merujuk reduced-motion/token (heuristik; verifikasi per berkas):

`components/debt/DebtCard` · `components/saving/GoalPreviewCard` · `SavingGoalCard` · `SavingGoalHero` · `GoalStatsGrid` · `SharingAccessSection` · `components/bento/SparklineBentoTile` · `screens/debt/DebtDetailScreen` · `AddDebtScreen` · `DebtListScreen` · `screens/saving/AddSavingGoalScreen` · `SavingDetailScreen` · `SavingListScreen` · `screens/auth/OnboardingScreen` · `screens/transaction/RecurringTransactionScreen` · `screens/dashboard/DashboardScreen`

Berkas lain yang perlu perubahan motion: `components/saving/ProgressBar` (MOT-6), `components/common/SkeletonLoader` dan `HeroSummaryCard` (MOT-5), `components/ocr/OcrProcessingOverlay` (OCR-4), `src/motion/index.ts` (MOT-1).

Sudah memakai `useReducedMotion` (contoh pola yang benar): `ProgressRing`, `Sparkline`, `BentoGrid`, `CommandBar`, `ContextSheet`, `QuickAddSheet`, `TargetsScreen`.

## Lampiran B — Checklist review motion (diturunkan dari gsap-skills)

- [ ] Hanya `transform`/`opacity` yang dianimasikan (tidak ada `width/height/top/left/margin`)
- [ ] Urutan memakai timeline + posisi relatif/label, bukan `delay` berantai
- [ ] Nilai (durasi, ease, stagger, spring) berasal dari token `Motion`
- [ ] Ada varian reduced-motion (Setelan **dan** sistem)
- [ ] Cleanup saat unmount/blur (padanan `ctx.revert()` / `useGSAP`)
- [ ] Tidak ada animasi tak terbatas selain skeleton, dan skeleton punya varian reduce
- [ ] Nilai yang sering berubah memakai satu *shared value* (padanan `quickTo`), bukan animasi baru tiap perubahan
- [ ] Daftar panjang hanya menganimasikan item yang terlihat
- [ ] Animasi tidak menghalangi input (command bar tetap responsif saat gerak)
- [ ] Perubahan layout (penyisipan/penghapusan item) memakai padanan Flip, bukan hilang-muncul
- [ ] Gerak menjelaskan perubahan, bukan sekadar menghias

## Lampiran C — Alur OCR: sekarang vs usulan

```
SEKARANG
Beranda → Transaksi → AddTransaction → [Scan struk] → OcrScan (idle)
  → kamera/galeri → proses → review (baca-saja) → AddTransaction (prefill) → koreksi → Simpan
  ≈ 8–9 langkah, 3 layar

USULAN
Beranda → [📷 di command bar] → kamera/galeri → proses (bisa Batal)
  → review (edit inline per field) → [Simpan transaksi] → toast "Urungkan" (5 dtk)
  ≈ 4–5 langkah, 1 layar modal (+ "Lanjutan" opsional ke form penuh)
```

## Lampiran D — Sumber

- Repo `railan-zalali/tabungin`, branch `addFeature`: `package.json`, `app.json`, `PRD-v2.md`, `src/motion/index.ts`, `src/constants/theme.ts`, `src/navigation/TabNavigator.tsx`, `src/screens/dashboard/DashboardScreen.tsx`, `src/screens/transaction/OcrScanScreen.tsx`, `src/components/common/CommandBar.tsx`, `src/components/ocr/*`, `src/components/saving/ProgressBar.tsx`.
- Repo `greensock/gsap-skills`: `README.md`, `skills/gsap-core|timeline|scrolltrigger|plugins|utils|react|frameworks|performance/SKILL.md`.

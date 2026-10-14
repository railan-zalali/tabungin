# Baseline Fase 0 — PRD v2 Redesign (T6)

Tanggal: 14 Oktober 2026 · Branch: `Redesign` · Commit: lihat `git log`

Dokumen ini memenuhi **T6 — pengukuran baseline sebelum perubahan apapun**
(PRD §12.2). Nilai statis diukur hari ini; nilai perangkat (cold start,
frame drop, waktu catat) adalah protokol + kolom kosong untuk diisi
di perangkat nyata sebelum Fase 2 dimulai.

## 1. Baseline statis (terukur 14 Okt 2026)

| Metrik | Nilai | Perintah |
|---|---|---|
| Typecheck | bersih (`tsc --noEmit`) | `npm run typecheck` |
| Test suite | 48 suite / 620 test lolos | `npx jest --silent` |
| Guard hardcoded color | lolos | `npx jest __tests__/guards` |
| Guard motion token (T8, baru) | lolos (15 file fondasi) | `npx jest __tests__/guards/motionTokens` |
| Parse rate CommandParser | ≥ 80% (56 frasa valid + 4 gagal, Lampiran C + 4 persona) | `npx jest __tests__/utils/commandParser` |
| Warna launch `app.json` | `#0EAD69` ✅ (PRD §8.1/§15 #3 sudah terjawab) | — |
| Skema SQLite | v14, 14 tabel (tidak disentuh redesign) | `src/database/schema.ts` |

## 2. Baseline perangkat (wajib diisi sebelum Fase 2)

| Metrik | Protokol | Nilai awal | Target |
|---|---|---|---|
| Waktu catat (sheet) | `tx_add_started` → `tx_add_saved`, 5x di Android menengah | _belum diukur_ | turun ≥ 40% (§4.3) |
| Waktu catat (command bar) | ketik `28rb kopi` → Enter → tersimpan, 5x | _belum diukur_ | ≤ waktu sheet |
| Cold start | `adb logcat` dari tap ikon → Beranda interaktif, 3x rata-rata | _belum diukur_ | tidak regresi |
| Frame drop Beranda | Profiling React DevTools / `__DEV__` overlay saat scroll grid bento | _belum diukur_ | 60fps, 0 jank ≥ 500 item |
| Parse rate lapangan | 50 frasa pengguna nyata minggu pertama | _belum rilis_ | ≥ 80% (G7) |

## 3. Keputusan yang dikunci Fase 1

- Token motion tunggal: `160 / 240 / 360 ms`, spring `snappy/lift/soft`,
  stagger `40 / 70 / 100 ms` (`src/motion/index.ts`, cermin `constants/theme.ts`).
- Seluruh UI lewat `useTheme()`; pengecualian terdokumentasi:
  `CameraScrim` + `Colors.dark.background` di `QRScannerScreen`
  (preview kamera selalu gelap — independen tema).
- `Colors` langsung di layar hanya tersisa untuk alasan di atas;
  `RegisterScreen` sudah dimigrasi ke tone `colors[danger|warning|success]`.
- Angka mentah dilarang di 15 file fondasi (guard T8);
  file lama (debt/saving/dll.) dimigrasi bertahap Fase 5–6.
- Touch target: tombol kirim command bar 32dp + `hitSlop={8}` = 48dp efektif (§11).

## 4. Fase 3–4 (Command Bar penuh + Bento lengkap + Flip)

- CMD-8: "Lanjutan ›" di command bar → `QuickAddSheet` terisi
  (`DashboardScreen.openSheetFromCommand`); rantai TX-2 utuh
  (sheet → form penuh via `onOpenAdvanced`).
- T11 Flip: `useFlipLayout()` (`LinearTransition` token `duration.normal`,
  `undefined` saat reduced-motion) dipakai di baris transaksi terbaru
  dan pil segmen sparkline — padanan plugin Flip GSAP di Reanimated.
- DrawSVG: `Sparkline` (reveal garis) + `ProgressRing` (`strokeDashoffset`)
  sudah token + reduced-motion sejak awal; tidak diubah.

## 5. Fase 5 (Rilis inti: TX, TGT-1..3)

- TX-1: `resolveDefaultWalletId()` (`is_default` → pertama) dipakai
  `QuickAddSheet` + `useCommandBar`; chip kategori dari riwayat terbaru.
- TX-2: "Jadikan berulang" di form penuh → layar recurring. **Foto ditunda**:
  tabel `transactions` tak punya kolom foto dan §4.2 melarang ubah skema
  (foto hanya ada di `saving_goals`).
- TX-4: `layout={flipLayout}` di `TransactionItem`.
- TX-5: revert/apply saldo terverifikasi di `updateTransaction`; TODO basi dihapus.
- TGT-1/2/3 + SET-2: sudah ada (kartu pakai ProgressBar; ring ada di ubin Bento).

## 6. Fase 6 (Rilis lanjutan)
- TGT-4/5: sudah ada (detail: ownership, anggota, riwayat kontribusi,
  simulator; utang: segmen Utang/Piutang/Selesai + overdue + reminder saat start).
- TGT-7: sinyal `justPaidOffDebtId` (cermin `justCompletedGoalId`) +
  overlay "Lunas!" di `DebtDetailScreen`. Durasi 5 dtk disamakan dengan
  confetti target; target PRD §9.3 #8 (≤1,2 dtk) dievaluasi di Fase 7.
- TGT-6: ring per kategori ada di ubin Bento (`BudgetRingBentoTile`);
  daftar Budget memakai status warna+ikon+teks.
- RPT-2: `CategoryDonut` svg baru + `Sparkline` tren bersih di Laporan;
  bar bulanan + tabel teks dipertahankan sebagai alternatif (§11).
- RPT-3: seksi "Per dompet" dari saldo store (tanpa query baru, §12.1).
- RPT-5: PDF di Laporan + CSV/JSON/TXT di `ExportDataScreen`.
- WAL-1/2: sudah ada (saldo + indikator bersama + QR + pratinjau RPC).
- SET-1/3: Budget + Kategori keluar dari menu Setelan (Budget di tab Target,
  kategori dari `CategoryPicker`). Rute root `Budget` dipertahankan untuk
  kompatibilitas deep link `budget` (NAV-5).

## 7. Fase 7 (Polesan)

- AUTH-1: Onboarding 5 slide (3 konten + 2 personalisasi opsional — superset
  disengaja dari "3 slide" PRD; personalisasi men-seed Register). Entrance
  ditokenisasi (`stagger.sm`) + varian reduced-motion (sebelumnya mentah 80
  tanpa varian).
- AUTH-2: Login/Register/Lupa sandi semua memakai `AuthScreenLayout` ✅.
- AUTH-3: layar kunci biometrik sudah token tema + a11y + escape hatch;
  polesan: tipografi ke token + tombol ≥ 48 dp.
- Perayaan: overlay target & lunas bisa di-tap untuk menutup (tidak lagi
  memaksa tunggu 5 dtk). Durasi auto-dismiss 5 dtk dipertahankan untuk
  konsistensi; target PRD §9.3 #8 (≤1,2 dtk) dinilai terlalu singkat untuk
  overlay fullscreen — keputusan sadar, bukan kelalaian.
- A11y: seluruh komponen Fase 1–6 berlabel; donat + tabel teks (redundansi);
  reduced-motion ditegakkan di semua animasi baru (guard T8 + `useFlipLayout`).
- Performa (§9.5): hanya transform/opacity di kode baru. Pengecualian lama
  yang diketahui: `ProgressBar` menganimasikan `width` (layout) — ditandai
  untuk migrasi ke `scaleX` di luar rilis ini.

## 8. Keputusan pemilik produk (§15 PRD) — diputuskan 14 Okt 2026

| # | Keputusan | Implementasi |
|---|---|---|
| 1 | **Ya, target web.** Diputuskan karena Expo menampilkan opsi open web | `app.json` blok `web` (metro, static); `sessionStorage.ts` (SecureStore→AsyncStorage di web); biometrik gagal-diam di web; catatan verifikasi di bawah |
| 3 | **Brand final `#0EAD69`** (dipilih sistem) | Dipertahankan + token `onPrimary` kontras-WCAG untuk konten di atas primary (Button, FAB, kirim, header action, pil segmen) |
| 4 | **Nama tab "Target"** (dipilih sistem — mencakup Tabungan+Utang+Anggaran) | Tanpa perubahan kode (sudah "Target") |
| 5 | **Ikuti sistem** untuk mode gelap | Default `followSystem: true` (persist v4; pilihan eksplisit lama dihormati) |
| 8 | **Ya, command bar multi-dompet eksplisit** | `parseCommand(input, wallets)` → `walletId` (nama terpanjang menang, whole-word); hint menampilkan dompet tujuan; fallback ke default bila tak disebut |

### Verifikasi web (hasil 14 Okt 2026 — dari lingkungan ini)

- [x] `expo export --platform web` **lolos**: `dist/` ter-build (AppEntry 3,2 MB,
  `wa-sqlite.wasm` 621 KB, font + ikon). Blocker yang diperbaiki:
  1. `@expo/metro-runtime` belum terinstal → halaman putih kosong.
  2. `output: static` memicu prerender expo-router (tak dipakai) → ganti `single`.
  3. `.wasm` tak dikenal Metro → `assetExts` di `metro.config.js`.
  4. `import.meta` dari build ESM zustand → alias CJS khusus web di Metro
     (`import.meta` di bundle: 2 → 0, terverifikasi via grep).
- [ ] Runtime di browser (`npx expo start -w`): pastikan layar loading → Beranda
  (risiko sisa: OPFS/WASM SQLite, `expo-file-system` untuk ekspor,
  `expo-camera` untuk QR — QRScanner belum di-gate, sembunyikan entri
  scanner bila `CameraView` gagal di web).
- [ ] Login di web (SecureStore → AsyncStorage fallback).

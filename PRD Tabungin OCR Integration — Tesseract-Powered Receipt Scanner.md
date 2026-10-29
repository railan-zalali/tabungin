# PRD: Tabungin OCR Integration — Tesseract-Powered Receipt Scanner

Oct 29, 2026 · @zenith

Pengembangan lanjutan Tabungin branch `Redesign` untuk mengintegrasikan Tesseract OCR sebagai fitur scan struk otomatis, mempersingkat waktu input transaksi dari \~45 detik menjadi < 15 detik.

## Tesseract-Powered Receipt Scanner & Smart Transaction Entry

**Version:** 1.0.0 · **Status:** Draft · **Target Branch:** `feature/ocr-receipt-scanner` (base: `Redesign`) · **Stack:** Expo 55 · React Native 0.83 · TypeScript · SQLite v14 → v15

## 1. Ringkasan Eksekutif

Tabungin mewajibkan pengguna mengisi transaksi secara manual — mengetik nominal, memilih kategori, menambah catatan. Setiap detik friksi meningkatkan risiko transaksi tidak tercatat, merusak akurasi laporan keuangan.

**Solusi:** integrasikan Tesseract OCR ke alur penambahan transaksi. Pengguna cukup memotret struk; sistem mengekstrak nominal, tanggal, merchant, dan kategori yang disarankan — lalu menampilkannya dalam form pre-filled yang bisa dikonfirmasi atau diedit.

| Metrik | Baseline | Target Pasca Fitur |
| --- | --- | --- |
| Waktu input transaksi rata-rata | \~45 detik | < 15 detik |
| Transaksi tercatat per hari/user | \~3–5 | \~6–10 |
| Akurasi nominal | 100% (manual) | ≥ 95% (OCR + konfirmasi) |
| Estimasi dampak retensi D30 | Baseline | +15% |

---

## 2. Analisis Teknis Arsitektur Existing

Repo `Redesign` sudah memiliki `expo-camera`, `expo-image-picker`, `expo-file-system`, dan `expo-sharing` — semua dependency yang dibutuhkan untuk capture, storage, dan sharing struk. Hanya perlu menambahkan library OCR itu sendiri.

**State management:** Zustand dengan pola store per-domain (`useTransactionStore`, `useWalletStore`, `useProfileStore`). OCR akan menjadi **store terpisah** (`useOcrStore`) untuk memisahkan concern scanning dari concern transaksi — konsisten dengan pola existing.

**Database:** SQLite versi 14 (migrasi berbasis `PRAGMA user_version`). Fitur ini akan menambah migrasi ke v15 dengan tabel `receipts` baru dan dua kolom baru di `transactions` (`receipt_id`, `source`). Semua kolom baru menggunakan DEFAULT agar data v14 tetap valid tanpa data migration.

### Pemilihan Library OCR

|  | Tesseract.js (WASM) | react-native-tesseract-ocr (Native) |
| --- | --- | --- |
| Kompatibel Expo Go | ✅ | ❌ |
| Bundle size | +10 MB (WASM) | +12 MB (.so) |
| Kecepatan | Lambat low-end | 3–8× lebih cepat |
| Tesseract versi | 4.x (LSTM) | 4.x (LSTM) |
| Butuh custom dev client | Tidak | Ya |

**Keputusan: `react-native-tesseract-ocr` (native).** Branch Redesign sudah menggunakan `expo run:android` dan `expo-local-authentication` yang sama-sama memerlukan custom build — development client bukan hambatan baru. Performa OCR yang baik adalah kritis untuk UX, terutama di low-end device.

### 1.1 Latar Belakang

Tabungin saat ini mewajibkan pengguna mengisi transaksi secara manual — mengetik nominal, memilih kategori, menambah catatan. Proses ini memperlambat adopsi, terutama bagi pengguna yang sering bertransaksi dengan struk fisik (belanja harian, restoran, apotek). Setiap detik friksi meningkatkan risiko transaksi tidak tercatat, merusak akurasi laporan keuangan.

### 1.2 Solusi

Mengintegrasikan **Tesseract OCR** ke dalam alur penambahan transaksi. Pengguna cukup memotret struk, dan sistem secara otomatis mengekstrak: nominal, tanggal, merchant, dan kategori yang disarankan — lalu menampilkannya dalam form pre-filled yang bisa dikonfirmasi atau diedit sebelum disimpan.

### 1.3 Nilai Bisnis

| Metrik | Baseline (Saat Ini) | Target Pasca Fitur |
| --- | --- | --- |
| Waktu input transaksi rata-rata | \~45 detik | < 15 detik |
| Transaksi tercatat per hari/user | \~3–5 | \~6–10 |
| Akurasi data nominal | 100% (manual) | ≥ 95% (OCR + konfirmasi) |
| Retensi D30 | Baseline | +15% est. |

---

## 3. Alur Pengguna (User Flow)

&#91;embedded content: OCR scan flow · 7 langkah, 1 fallback manual\]

Pengguna memilih "Scan Struk" dari `AddTransactionScreen`. Gambar diambil via kamera atau galeri, diproses (resize → grayscale → contrast), lalu dikirim ke Tesseract. Hasil ekstraksi ditampilkan di form konfirmasi pre-filled yang selalu bisa diedit. Jika OCR gagal di titik mana pun, user diarahkan ke form manual tanpa friction.

### 2.1 In Scope (v1)

- Kamera capture struk + pemilihan dari galeri
- Pre-processing gambar: grayscale, contrast, deskew, crop adaptif
- OCR via `@isomorphic-git/tesseract.js` (on-device, WASM) atau native via `react-native-tesseract-ocr`
- Ekstraksi field: total/grand total, tanggal, nama merchant
- Saran kategori otomatis berbasis merchant & keyword
- Form konfirmasi pre-filled yang bisa diedit penuh
- Penyimpanan gambar struk lokal (opsional, bisa di-disable)
- Integrasi dengan skema SQLite v15 (tabel `receipts` + kolom baru di `transactions`)
- Sinkronisasi struk ke Supabase Storage (jika user login)
- Field `ocr_confidence` sebagai sinyal kualitas data

### 2.2 Out of Scope (v1)

- Cloud OCR (Google Vision API, AWS Textract) — dipertimbangkan di v2
- Multi-struk dalam satu sesi scan
- OCR struk digital / PDF
- Bahasa selain Indonesia dan Inggris
- Integrasi langsung dengan e-wallet API (GoPay, OVO, dll)

---

## 4. Spesifikasi Teknis

### Migrasi Database v14 → v15

```sql
-- Tabel baru: receipts
CREATE TABLE IF NOT EXISTS receipts (
    id TEXT PRIMARY KEY NOT NULL,
    transaction_id TEXT REFERENCES transactions(id) ON DELETE SET NULL,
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
    profile_id TEXT
);

-- Kolom baru di transactions
ALTER TABLE transactions ADD COLUMN receipt_id TEXT;
ALTER TABLE transactions ADD COLUMN source TEXT DEFAULT 'manual'
    CHECK(source IN ('manual','ocr','recurring','import'));
```

### TypeScript Types (`src/types/ocr.ts`)

```typescript
export type OcrProcessingStatus = 'pending' | 'processing' | 'done' | 'failed';
export type TransactionSource = 'manual' | 'ocr' | 'recurring' | 'import';

export interface OcrExtractedData {
  amount: number | null;
  amountConfidence: number;       // 0–100
  date: number | null;            // unix ms
  dateConfidence: number;
  merchant: string | null;
  merchantConfidence: number;
  suggestedCategory: string | null;
  categoryConfidence: number;
  rawText: string;
  overallConfidence: number;
}

export interface Receipt {
  id: string;
  transaction_id: string | null;
  image_uri: string | null;
  image_uri_remote: string | null;
  raw_text: string;
  ocr_confidence: number;
  extracted_amount: number | null;
  extracted_date: number | null;
  extracted_merchant: string | null;
  extracted_category: string | null;
  processing_status: OcrProcessingStatus;
  created_at: number;
  updated_at: number;
  sync_status: string;
  profile_id: string | null;
}
```

### Struktur File Baru

```
src/
├── services/
│   ├── ocrService.ts              # Tesseract wrapper, singleton
│   └── receiptStorageService.ts   # Local + Supabase storage
├── utils/
│   ├── imagePreprocessor.ts       # resize → grayscale → contrast
│   ├── receiptParser.ts           # amount / date / merchant parser
│   └── categoryMatcher.ts         # merchant→category mapping
├── store/
│   └── useOcrStore.ts             # Zustand store OCR state
├── screens/ (atau features/ocr/)
│   ├── OcrScanScreen.tsx          # entry: kamera + galeri
│   └── OcrConfirmationForm.tsx    # bottom sheet konfirmasi
├── components/ocr/
│   ├── CameraViewfinder.tsx       # viewfinder + overlay guide
│   ├── OcrProcessingOverlay.tsx   # step indicator
│   ├── ConfidenceBadge.tsx        # badge hijau/kuning/merah
│   └── ReceiptPreview.tsx         # thumbnail + retake
└── database/
    └── receiptQueries.ts          # CRUD receipts
```

### Parsing Rules

**Amount parser** — priority dari atas ke bawah:

1. Lines yang mengandung `TOTAL`, `GRAND TOTAL`, `JUMLAH`, `BAYAR`
2. Angka terbesar di struk (fallback)
3. Format support: `Rp 125.000`, `Rp125.000`, `125,000`, `IDR 125.000`

**Date parser** — format: `DD/MM/YYYY`, `DD-MM-YYYY`, `DD MMM YYYY` ("25 Okt 2026"). Fallback: tanggal hari ini.

**Merchant parser** — ambil baris non-kosong pertama sebelum konten numerik, max 50 karakter.

### Confidence Badge

- 🟢 Hijau: confidence > 90% — field siap pakai
- 🟡 Kuning: confidence 60–90% — perlu verifikasi
- 🔴 Merah: confidence < 60% — field dikosongkan, isi manual

### 3.1 State Management

Aplikasi menggunakan **Zustand** dengan pola store per-domain (`useTransactionStore`, `useWalletStore`, `useProfileStore`). Setiap store memiliki `initRealtime()` dan `stopRealtime()` untuk Supabase Realtime. OCR akan ditambahkan sebagai **store terpisah** (`useOcrStore`) untuk memisahkan concern scanning dari concern transaksi.

### 3.2 Database (SQLite, Versi 14)

Skema existing sudah matang dengan 14 versi migrasi. Migrasi ke v15 akan menambah:

```sql
-- Tabel baru: receipts
CREATE TABLE IF NOT EXISTS receipts (
    id TEXT PRIMARY KEY NOT NULL,
    transaction_id TEXT REFERENCES transactions(id) ON DELETE SET NULL,
    image_uri TEXT NOT NULL,
    image_uri_remote TEXT,
    raw_text TEXT NOT NULL,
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
    profile_id TEXT
);

-- Kolom tambahan di tabel transactions
ALTER TABLE transactions ADD COLUMN receipt_id TEXT REFERENCES receipts(id);
ALTER TABLE transactions ADD COLUMN source TEXT DEFAULT 'manual'
    CHECK(source IN ('manual','ocr','recurring','import'));
```

### 3.3 Dependency Analysis

Repo sudah memiliki `expo-camera`, `expo-image-picker`, `expo-file-system`, `expo-sharing` — semua dependency yang dibutuhkan untuk capture, storage, dan sharing struk sudah tersedia. Hanya perlu menambahkan library OCR itu sendiri.

### 3.4 Pemilihan Library OCR

Dua pilihan utama dipertimbangkan:

**Opsi A: `@isomorphic-git/tesseract.js` (WASM, JS-side)**

- Pro: Tidak perlu native build, kompatibel Expo Go
- Kontra: WASM bundle \~10 MB, performa lambat di low-end device, tidak bisa akses thread native

**Opsi B: `react-native-tesseract-ocr` (Native Module)**

- Pro: Jauh lebih cepat (3–8x), akses GPU/hardware acceleration, Tesseract 4.x dengan LSTM
- Kontra: Memerlukan `expo prebuild` / custom dev client, tidak jalan di Expo Go

**Keputusan: Opsi B** — Repo sudah menggunakan `expo-local-authentication` dan `expo-camera` yang sama-sama memerlukan custom build. Branch Redesign sudah menggunakan `expo run:android`, sehingga development client bukan hambatan. Performa OCR yang baik adalah kritis untuk UX.

---

## 5. Instalasi & Konfigurasi

```bash
# OCR engine (native)
npm install react-native-tesseract-ocr

# Image pre-processing
npx expo install expo-image-manipulator

# Rebuild native client
npx expo prebuild
npm run android
```

Tambahkan ke `plugins` di `app.json`:

```json
["expo-image-picker", {
  "photosPermission": "Tabungin membutuhkan akses galeri untuk memilih foto struk.",
  "cameraPermission": "Tabungin membutuhkan kamera untuk memotret struk belanja."
}]
```

**Estimasi penambahan ukuran APK:**

| Komponen | Ukuran |
| --- | --- |
| react-native-tesseract-ocr (.so) | \~12 MB |
| Language data (ind + eng) | \~8 MB |
| expo-image-manipulator | \~0.5 MB |
| **Total tambahan** | **\~20.5 MB** |

Dengan ABI split (`arm64-v8a`, `armeabi-v7a`), ukuran per-device berkurang signifikan.

### Supabase Remote Setup

```sql
CREATE TABLE receipts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    transaction_id UUID REFERENCES transactions(id) ON DELETE SET NULL,
    image_uri_remote TEXT,
    raw_text TEXT NOT NULL DEFAULT '',
    ocr_confidence NUMERIC(5,2),
    extracted_amount NUMERIC(15,2),
    extracted_date TIMESTAMPTZ,
    extracted_merchant TEXT,
    extracted_category TEXT,
    processing_status TEXT NOT NULL DEFAULT 'done',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    profile_id UUID REFERENCES profiles(id)
);

ALTER TABLE receipts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users access own receipts only"
    ON receipts FOR ALL USING (profile_id = auth.uid());

-- Storage bucket (private, max 5 MB/file)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('tabungin-receipts', 'tabungin-receipts', false, 5242880,
        ARRAY['image/jpeg', 'image/png', 'image/webp']);
```

### 4.1 Alur Pengguna (User Flow)

```
Tambah Transaksi
    │
    ├─ [Manual]──────────────── Form biasa (existing)
    │
    └─ [Scan Struk] ──┐
                       ▼
              OCR Entry Point
                  │
                  ├─ [Kamera]   ──→ ImageCapture
                  └─ [Galeri]   ──→ ImagePicker
                       │
                       ▼
              ImagePreview + Crop
                       │
                       ▼
              Pre-processing Pipeline
              (grayscale→denoise→deskew)
                       │
                       ▼
              Tesseract OCR Engine
                       │
                       ▼
              Text Parsing & Extraction
              (amount, date, merchant)
                       │
                       ▼
              Category Suggestion Engine
                       │
                       ▼
              Confirmation Form (pre-filled)
              ← user edit field-by-field
                       │
                       ▼
              Simpan Transaksi + Struk
```

### 4.2 Screen Baru: `OcrScanScreen`

**Route:** `OcrScan` (ditambahkan ke stack navigator existing)

**Props:**

```typescript
type OcrScanScreenProps = {
  onComplete: (data: OcrExtractedData) => void;
  walletId?: string;
};
```

**State UI:**

- `idle`: Tampil tombol kamera + galeri
- `capturing`: Kamera aktif dengan viewfinder overlay
- `processing`: Loading dengan progress indicator (bukan spinner biasa — tampilkan langkah: "Menganalisis gambar..." → "Membaca teks..." → "Mengidentifikasi nominal...")
- `review`: Preview gambar + form konfirmasi
- `error`: Pesan error + opsi retry atau skip ke manual

### 4.3 Screen Baru: `OcrConfirmationForm`

Bukanlah screen terpisah melainkan **bottom sheet** yang muncul di atas `AddTransactionScreen` (atau sebagai state tambahan dalam screen tersebut). Ini menjaga konsistensi UX dengan flow penambahan transaksi yang sudah ada.

**Field yang ditampilkan:**

| Field | Source | Editable |
| --- | --- | --- |
| Nominal | OCR extracted | Ya |
| Jenis (pemasukan/pengeluaran) | Inferred (default: pengeluaran) | Ya |
| Kategori | Category engine | Ya |
| Tanggal | OCR extracted | Ya |
| Catatan | Merchant name | Ya |
| Dompet | Pilihan user | Ya |

**Confidence indicator:** Badge warna di setiap field:

- 🟢 Hijau: confidence > 90%
- 🟡 Kuning: confidence 60–90%
- 🔴 Merah: confidence < 60% (field kosong, perlu diisi manual)

### 4.4 Image Pre-processing Pipeline

Pre-processing dilakukan **sebelum** dikirim ke Tesseract untuk meningkatkan akurasi OCR secara signifikan:

```typescript
// src/utils/imagePreprocessor.ts
export interface PreprocessingOptions {
  targetWidth?: number;      // default: 1200px
  grayscale?: boolean;       // default: true
  contrast?: number;         // default: 1.4
  brightness?: number;       // default: 1.1
  sharpening?: boolean;      // default: true
}

export async function preprocessReceiptImage(
  imageUri: string,
  options?: PreprocessingOptions
): Promise<string> {
  // 1. Resize ke lebar optimal (1200px width, preserve aspect)
  // 2. Convert ke grayscale
  // 3. Apply contrast enhancement
  // 4. Sharpening filter
  // 5. Save ke temp file
  // Return: URI ke processed image
}
```

Library untuk pre-processing: `expo-image-manipulator` (sudah tersedia via expo-image-picker deps).

### 4.5 OCR Engine Module

```typescript
// src/services/ocrService.ts

export interface OcrResult {
  rawText: string;
  confidence: number;         // 0-100
  processingTimeMs: number;
  wordCount: number;
}

export interface OcrExtractedData {
  amount: number | null;
  amountConfidence: number;
  date: number | null;        // unix timestamp
  dateConfidence: number;
  merchant: string | null;
  merchantConfidence: number;
  suggestedCategory: string | null;
  rawText: string;
  overallConfidence: number;
}

export class OcrService {
  private static instance: OcrService;
  private isInitialized = false;

  static getInstance(): OcrService { ... }
  
  async initialize(): Promise<void> { ... }  // Load Tesseract, set lang data
  
  async recognizeText(imageUri: string): Promise<OcrResult> { ... }
  
  async extractTransactionData(ocrResult: OcrResult): Promise<OcrExtractedData> { ... }
  
  dispose(): void { ... }   // Cleanup resources
}
```

### 4.6 Text Parsing Engine

Parser rules berbasis regex + heuristic, prioritas dari atas:

**Amount Parser:**

```
Priority 1: Lines containing "TOTAL", "GRAND TOTAL", "JUMLAH", "BAYAR"
Priority 2: Largest number in receipt (fallback)
Format support: Rp 125.000, Rp125.000, 125,000, 125000, IDR 125.000
```

**Date Parser:**

```
Formats: DD/MM/YYYY, DD-MM-YYYY, DD MMM YYYY ("25 Okt 2026")
Keyword hints: "Tanggal:", "Date:", "Tgl:"
Fallback: current date
```

**Merchant Parser:**

```
Strategy: Take first non-empty line before any numeric content
Clean: Remove special chars, trim, title-case
Max length: 50 chars
```

### 4.7 Category Suggestion Engine

```typescript
// src/utils/categoryMatcher.ts

const MERCHANT_CATEGORY_MAP: Record<string, string> = {
  // Makanan & Minuman
  'indomaret': 'Belanja',
  'alfamart': 'Belanja',
  'hypermart': 'Belanja',
  'kfc': 'Makan & Minum',
  'mcdonalds': 'Makan & Minum',
  'geprek': 'Makan & Minum',
  'warteg': 'Makan & Minum',
  // Transportasi
  'shell': 'Transportasi',
  'pertamina': 'Transportasi',
  'spbu': 'Transportasi',
  // Kesehatan
  'kimia farma': 'Kesehatan',
  'apotek': 'Kesehatan',
  'klinik': 'Kesehatan',
  // ... extensible
};

const KEYWORD_CATEGORY_MAP: Record<string, string> = {
  'bbm': 'Transportasi',
  'bensin': 'Transportasi',
  'parkir': 'Transportasi',
  'obat': 'Kesehatan',
  'resep': 'Kesehatan',
  'listrik': 'Tagihan',
  'pln': 'Tagihan',
  // ...
};

export function suggestCategory(
  merchant: string | null,
  rawText: string,
  userCategories: string[]
): { category: string; confidence: number } { ... }
```

### 4.8 Penyimpanan Gambar Struk

**Local Storage:**

```
{FileSystem.documentDirectory}/receipts/{year}/{month}/{receipt_id}.jpg
```

**Supabase Storage (jika online):**

```
bucket: tabungin-receipts
path: {profile_id}/{year}/{month}/{receipt_id}.jpg
ACL: private
```

**Retention Policy:**

- User dapat toggle "Simpan gambar struk" di Settings
- Default: ON
- Jika OFF: delete local file setelah OCR, hanya simpan extracted data
- Purge otomatis gambar > 6 bulan (configurable)

---

## 6. Performa & UX

### Estimasi Processing Time

| Device Tier | Pre-processing | OCR | Total |
| --- | --- | --- | --- |
| High-end (Snapdragon 8xx) | \~0.5s | \~2s | \~2.5s |
| Mid-range (Snapdragon 6xx) | \~1s | \~4s | \~5s |
| Low-end (Snapdragon 4xx) | \~2s | \~8s | \~10s |

**Mitigasi performa:**

- Resize gambar ke 1200px width sebelum OCR (balance akurasi vs kecepatan)
- Progress feedback step-by-step: "Menganalisis gambar..." → "Membaca teks..." → "Mengidentifikasi nominal..."
- Timeout 30 detik — jika OCR tidak selesai, fallback ke form manual
- `OcrService` singleton agar Tesseract tidak diinisialisasi ulang tiap scan
- Dispose resources saat app masuk background

### Penanganan Error

| Kondisi | Pesan | Aksi |
| --- | --- | --- |
| Foto buram / gelap | "Gambar kurang jelas. Coba foto lebih terang." | Retry / Manual |
| Nominal tidak terdeteksi | "Nominal tidak terdeteksi. Silakan isi manual." | Form kosong |
| Timeout OCR > 30s | "Analisis terlalu lama. Isi manual atau coba foto lain." | Skip ke manual |
| Tidak ada izin kamera | "Izin kamera diperlukan untuk scan struk." | Buka Settings |

### Penyimpanan Gambar Struk

- **Lokal:** `{FileSystem.documentDirectory}/receipts/{year}/{month}/{receipt_id}.jpg`
- **Remote (opsional):** Supabase Storage `tabungin-receipts/{profile_id}/{year}/{month}/{receipt_id}.jpg` — ACL private
- **Settings toggle:** "Simpan gambar struk" (default: ON). Jika OFF, file lokal dihapus setelah OCR selesai
- **Auto-purge:** gambar > 6 bulan dihapus otomatis (configurable)

```
src/
├── services/
│   ├── ocrService.ts              # Tesseract wrapper, singleton
│   └── receiptStorageService.ts   # Local + Supabase storage logic
│
├── utils/
│   ├── imagePreprocessor.ts       # Pre-processing pipeline
│   ├── receiptParser.ts           # Amount/date/merchant extraction
│   └── categoryMatcher.ts         # Merchant→category mapping
│
├── store/
│   └── useOcrStore.ts             # Zustand store untuk OCR state
│
├── screens/ (atau features/ocr/)
│   ├── OcrScanScreen.tsx          # Kamera + galeri entry
│   └── OcrConfirmationForm.tsx    # Bottom sheet konfirmasi
│
├── components/ocr/
│   ├── CameraViewfinder.tsx       # Kamera dengan guide overlay
│   ├── OcrProcessingOverlay.tsx   # Loading dengan step indicator
│   ├── ConfidenceBadge.tsx        # Badge hijau/kuning/merah
│   ├── ReceiptPreview.tsx         # Thumbnail struk + retake button
│   └── ExtractedFieldRow.tsx      # Row editable field di form
│
├── database/
│   └── receiptQueries.ts          # CRUD untuk tabel receipts
│
└── types/
    └── ocr.ts                     # OcrResult, OcrExtractedData, Receipt types
```

---

## 6. Rencana Migrasi Database (v14 → v15)

```typescript
// Tambahan di MIGRATIONS object pada src/database/schema.ts
15: [
  // Tabel utama struk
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
  // Kolom baru di transactions
  `ALTER TABLE transactions ADD COLUMN receipt_id TEXT;`,
  `ALTER TABLE transactions ADD COLUMN source TEXT DEFAULT 'manual';`,
  `CREATE INDEX IF NOT EXISTS idx_transactions_source ON transactions (source);`,
],
```

**Backward Compatibility:** Semua kolom baru di `transactions` menggunakan DEFAULT, sehingga data existing tetap valid tanpa migration data.

---

## 7. Supabase Schema (Remote Sync)

```sql
-- Tabel receipts di Supabase (mirror SQLite)
CREATE TABLE receipts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    transaction_id UUID REFERENCES transactions(id) ON DELETE SET NULL,
    image_uri_remote TEXT,
    raw_text TEXT NOT NULL DEFAULT '',
    ocr_confidence NUMERIC(5,2),
    extracted_amount NUMERIC(15,2),
    extracted_date TIMESTAMPTZ,
    extracted_merchant TEXT,
    extracted_category TEXT,
    processing_status TEXT NOT NULL DEFAULT 'done',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    profile_id UUID REFERENCES profiles(id),
    CONSTRAINT receipts_confidence_check CHECK (ocr_confidence BETWEEN 0 AND 100)
);

-- RLS Policy
ALTER TABLE receipts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can only access own receipts"
    ON receipts FOR ALL
    USING (profile_id = auth.uid());

-- Storage bucket
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'tabungin-receipts',
    'tabungin-receipts',
    false,
    5242880,  -- 5MB max per image
    ARRAY['image/jpeg', 'image/png', 'image/webp']
);
```

---

## 8. Spesifikasi TypeScript

```typescript
// src/types/ocr.ts

export type OcrProcessingStatus = 'pending' | 'processing' | 'done' | 'failed';
export type TransactionSource = 'manual' | 'ocr' | 'recurring' | 'import';

export interface Receipt {
  id: string;
  transaction_id: string | null;
  image_uri: string | null;
  image_uri_remote: string | null;
  raw_text: string;
  ocr_confidence: number;           // 0–100
  extracted_amount: number | null;
  extracted_date: number | null;    // unix ms
  extracted_merchant: string | null;
  extracted_category: string | null;
  processing_status: OcrProcessingStatus;
  created_at: number;
  updated_at: number;
  sync_status: string;
  profile_id: string | null;
}

export interface OcrScanState {
  status: 'idle' | 'capturing' | 'processing' | 'review' | 'error';
  currentStep: string | null;         // "Membaca teks...", dll
  progress: number;                   // 0–100
  imageUri: string | null;
  extractedData: OcrExtractedData | null;
  error: string | null;
}

export interface OcrExtractedData {
  amount: number | null;
  amountConfidence: number;
  date: number | null;
  dateConfidence: number;
  merchant: string | null;
  merchantConfidence: number;
  suggestedCategory: string | null;
  categoryConfidence: number;
  rawText: string;
  overallConfidence: number;
}
```

---

## 9. Implementasi `useOcrStore`

```typescript
// src/store/useOcrStore.ts
import { create } from 'zustand';
import type { OcrScanState, OcrExtractedData, Receipt } from '../types/ocr';

interface OcrStore extends OcrScanState {
  // Actions
  startCapture: () => void;
  setImage: (uri: string) => void;
  startProcessing: () => void;
  updateProgress: (step: string, progress: number) => void;
  setExtractedData: (data: OcrExtractedData) => void;
  setError: (error: string) => void;
  reset: () => void;

  // Receipt management
  saveReceipt: (data: Omit<Receipt, 'id' | 'created_at' | 'updated_at'>) => Promise<Receipt>;
  linkReceiptToTransaction: (receiptId: string, transactionId: string) => Promise<void>;
  getReceiptByTransactionId: (transactionId: string) => Promise<Receipt | null>;
  deleteReceiptImage: (receiptId: string) => Promise<void>;
}

export const useOcrStore = create<OcrStore>((set, get) => ({
  // Initial state
  status: 'idle',
  currentStep: null,
  progress: 0,
  imageUri: null,
  extractedData: null,
  error: null,

  // ... implementations
}));
```

---

## 7. Roadmap Pengembangan (8 Sprint)

### Phase 1 — Foundation (Sprint 1–2, \~2 minggu)

- [ ] Setup `react-native-tesseract-ocr` + rebuild custom dev client
- [ ] Database migration v15 (tabel `receipts` + kolom baru)
- [ ] TypeScript types (`src/types/ocr.ts`)
- [ ] `OcrService` singleton wrapper
- [ ] Image preprocessor utility (`expo-image-manipulator`)

### Phase 2 — Core OCR Logic (Sprint 3–4, \~2 minggu)

- [ ] Text parser: amount, date, merchant (`src/utils/receiptParser.ts`)
- [ ] Category matcher dengan initial merchant map 30+ entri
- [ ] `useOcrStore` implementation (Zustand)
- [ ] `receiptQueries.ts` CRUD operations
- [ ] Unit tests parser & matcher ≥ 80% coverage

### Phase 3 — UI Integration (Sprint 5–6, \~2 minggu)

- [ ] `OcrScanScreen` (kamera + galeri entry)
- [ ] `CameraViewfinder` dengan guide overlay & flash toggle
- [ ] `OcrProcessingOverlay` dengan step-by-step indicator
- [ ] `OcrConfirmationForm` bottom sheet + confidence badges
- [ ] Integrasi tombol scan ke `AddTransactionScreen`
- [ ] `ReceiptPreview` thumbnail di detail transaksi

### Phase 4 — Storage & Sync (Sprint 7, \~1 minggu)

- [ ] `receiptStorageService.ts` (local + Supabase)
- [ ] Supabase Storage bucket & RLS policy
- [ ] Sync tabel `receipts` ke Supabase (ikuti pola `sync.ts` existing)
- [ ] Settings toggle: simpan/hapus gambar struk
- [ ] Auto-purge gambar > 6 bulan

### Phase 5 — Polish & QA (Sprint 8, \~1 minggu)

- [ ] Integration tests end-to-end
- [ ] Test akurasi dengan 30 sampel struk (target: ≥ 95% amount, ≥ 85% date)
- [ ] Performance profiling + optimisasi
- [ ] Memory leak check (Tesseract instance disposal)
- [ ] Accessibility (screen reader, haptic feedback)

### Phase 6 — v2 Roadmap (Post-launch)

- [ ] Cloud OCR fallback (Google Vision API) untuk struk kompleks
- [ ] ML kategori lokal (TFLite) untuk akurasi lebih tinggi
- [ ] Scan struk digital dari clipboard / share sheet
- [ ] Batch import dari galeri (multi-struk)
- [ ] Export CSV dengan lampiran struk

### Target Accuracy Benchmark

| Field | Dataset Uji | Target v1 |
| --- | --- | --- |
| Amount | 30 struk minimarket + resto | ≥ 95% |
| Date | 30 struk beragam format | ≥ 85% |
| Merchant | 30 struk beragam merchant | ≥ 80% |
| Kategori | 30 struk + merchant map | ≥ 75% |

### 10.1 Dependency

```bash
# OCR Engine (Native)
npm install react-native-tesseract-ocr

# Image processing
npx expo install expo-image-manipulator

# Rebuild native
npx expo prebuild
npm run android
```

### 10.2 `app.json` Plugin Update

```json
"plugins": [
  "expo-sqlite",
  "expo-font",
  "expo-secure-store",
  "expo-camera",
  "expo-sharing",
  "expo-build-properties",
  [
    "expo-image-picker",
    {
      "photosPermission": "Tabungin membutuhkan akses galeri untuk memilih foto struk.",
      "cameraPermission": "Tabungin membutuhkan kamera untuk memotret struk belanja."
    }
  ]
]
```

### 10.3 Ukuran Tambahan APK

| Komponen | Estimasi Ukuran |
| --- | --- |
| `react-native-tesseract-ocr` (native .so) | \~12 MB |
| Language data (ind + eng) | \~8 MB |
| `expo-image-manipulator` | \~0.5 MB |
| **Total tambahan** | **\~20.5 MB** |

Dengan ABI split (`arm64-v8a`, `armeabi-v7a`), ukuran per-device lebih kecil.

---

## 11. Testing Strategy

### 11.1 Unit Tests

```typescript
// __tests__/receiptParser.test.ts
describe('Amount Parser', () => {
  test('parses "TOTAL Rp 125.000"', ...)
  test('parses "GRAND TOTAL    45,500"', ...)
  test('handles nominal with dot thousand separator', ...)
  test('falls back to largest number if no keyword found', ...)
  test('returns null if no numeric content', ...)
});

// __tests__/categoryMatcher.test.ts
describe('Category Matcher', () => {
  test('matches Indomaret → Belanja', ...)
  test('matches keyword "bensin" → Transportasi', ...)
  test('case insensitive merchant matching', ...)
  test('returns null for unknown merchant', ...)
});
```

### 11.2 Integration Tests

- OCR pipeline end-to-end dengan sample struk images
- Database migration v14 → v15 (rollback scenario)
- `useOcrStore` state transitions
- Sync receipt ke Supabase (mocked)

### 11.3 Struk Test Dataset

Kumpulkan minimal 30 sampel struk dari berbagai merchant untuk validasi akurasi:

- Minimarket (Indomaret, Alfamart)
- Restoran / warung makan
- Apotek
- SPBU
- Supermarket (Hypermart, Giant, Transmart)
- Struk ATM / mobile banking

**Target accuracy per category:**

- Amount: ≥ 95%
- Date: ≥ 85%
- Merchant: ≥ 80%

---

## 12. Pertimbangan Performa

### 12.1 Bottleneck OCR

Tesseract OCR adalah operasi CPU-intensive. Strategi mitigasi:

- **Run di background thread** (RN new architecture sudah support concurrent rendering)
- **Image resize sebelum OCR** — jangan kirim foto 12MP langsung. Resize ke 1200px width optimal balance akurasi vs kecepatan
- **Progress feedback real-time** — tampilkan step-by-step sehingga user merasa app responsif
- **Timeout 30 detik** — jika OCR gagal, fallback ke form manual tanpa error yang mengganggu

### 12.2 Memory Management

- Temporary image files dihapus dari cache setelah proses selesai
- `OcrService` menggunakan singleton pattern untuk menghindari inisialisasi ulang
- Dispose Tesseract resources saat app masuk background

### 12.3 Estimasi Processing Time

| Device Tier | Pre-processing | OCR | Total |
| --- | --- | --- | --- |
| High-end (Snapdragon 8xx) | \~0.5s | \~2s | \~2.5s |
| Mid-range (Snapdragon 6xx) | \~1s | \~4s | \~5s |
| Low-end (Snapdragon 4xx) | \~2s | \~8s | \~10s |

---

## 13. Pertimbangan UX

### 13.1 Panduan Scan Kamera

- Overlay guide rectangle di viewfinder ("Sejajarkan struk dengan kotak ini")
- Auto-capture jika struk terdeteksi dalam frame (opsional, bisa dimatikan)
- Tombol flash untuk pencahayaan gelap
- Tombol "Gunakan Galeri" sebagai alternatif

### 13.2 Penanganan Error

| Kondisi | Pesan | Aksi |
| --- | --- | --- |
| Foto buram / gelap | "Gambar kurang jelas. Coba foto dengan pencahayaan lebih baik." | Retry / Manual |
| OCR tidak menemukan nominal | "Nominal tidak terdeteksi. Silakan isi manual." | Form dengan field kosong |
| Timeout OCR (>30s) | "Analisis memakan waktu lama. Isi manual atau coba foto lain." | Skip ke manual |
| Tidak ada izin kamera | "Izin kamera diperlukan untuk scan struk." | Buka Settings |

### 13.3 Onboarding (First-time)

- Tooltip singkat pertama kali user tap tombol scan
- Contoh foto struk yang baik vs buruk
- Skip option yang jelas

---

## 8. Risiko & Mitigasi

| Risiko | Probabilitas | Dampak | Mitigasi |
| --- | --- | --- | --- |
| Akurasi OCR rendah untuk struk kusut / kecil | Tinggi | Sedang | Pre-processing agresif + selalu ada path edit manual |
| APK size bertambah > 25 MB | Sedang | Sedang | ABI split, language data lazy load, fallback ke WASM |
| Performa lambat di low-end device | Sedang | Tinggi | Image resize, timeout 30s, progress indicator |
| Privacy concern gambar struk | Rendah | Tinggi | Default simpan lokal, opt-in cloud sync, komunikasi jelas di UI |
| Breaking change dependency OCR | Rendah | Tinggi | Pin versi, abstraction layer via `OcrService` wrapper |

## 9. Acceptance Criteria

### Must Have (P0)

- [ ] User dapat memotret struk dan mendapat form pre-filled dalam < 15 detik (mid-range device)
- [ ] Akurasi ekstraksi nominal ≥ 90% pada test dataset minimarket
- [ ] Form selalu editable — user tidak pernah terjebak di hasil OCR yang salah
- [ ] Error handling tidak crash app — selalu ada path ke input manual
- [ ] Database migration v14 → v15 tidak merusak data existing

### Should Have (P1)

- [ ] Confidence badge pada setiap field yang di-extract
- [ ] Saran kategori otomatis untuk 30+ merchant umum Indonesia
- [ ] Simpan gambar struk lokal, tampil di detail transaksi
- [ ] Sync struk ke Supabase untuk user yang login

### Nice to Have (P2)

- [ ] Auto-capture saat struk terdeteksi di frame viewfinder
- [ ] Flash control + crop manual sebelum OCR
- [ ] History 5 struk scan terakhir

## 10. Definisi Done

Fitur siap release ketika:

1. Semua P0 acceptance criteria terpenuhi dan diverifikasi di staging build
2. Unit test coverage ≥ 80% untuk `receiptParser.ts` dan `categoryMatcher.ts`
3. Tidak ada regresi pada flow penambahan transaksi manual (existing test suite hijau)
4. Telah diuji di minimum 3 device tier berbeda (high / mid / low)
5. Memory leak check bersih — tidak ada orphaned Tesseract instance setelah 10 siklus scan
6. APK size increase < 25 MB dari baseline branch `Redesign`
7. Dokumentasi JSDoc lengkap untuk semua public method di `ocrService.ts` dan `receiptParser.ts`

### Phase 1 — Foundation (Sprint 1–2, \~2 minggu)

- [ ] Setup `react-native-tesseract-ocr` + custom dev client build
- [ ] Database migration v15 (tabel `receipts` + kolom baru)
- [ ] TypeScript types (`src/types/ocr.ts`)
- [ ] `OcrService` singleton wrapper
- [ ] Image preprocessor utility

### Phase 2 — Core OCR (Sprint 3–4, \~2 minggu)

- [ ] Text parser (amount, date, merchant)
- [ ] Category matcher dengan initial merchant map
- [ ] `useOcrStore` implementation
- [ ] `receiptQueries.ts` (CRUD)
- [ ] Unit tests untuk parser & matcher

### Phase 3 — UI Integration (Sprint 5–6, \~2 minggu)

- [ ] `OcrScanScreen` (kamera + galeri)
- [ ] `CameraViewfinder` dengan overlay guide
- [ ] `OcrProcessingOverlay` dengan step indicator
- [ ] `OcrConfirmationForm` bottom sheet
- [ ] Integrasi ke `AddTransactionScreen` (tombol scan)
- [ ] `ConfidenceBadge` component

### Phase 4 — Storage & Sync (Sprint 7, \~1 minggu)

- [ ] `receiptStorageService.ts` (local + Supabase)
- [ ] Supabase Storage bucket setup
- [ ] Sync `receipts` table ke Supabase
- [ ] Settings: toggle simpan gambar struk
- [ ] Auto-purge gambar lama

### Phase 5 — Polish & Testing (Sprint 8, \~1 minggu)

- [ ] Integration tests
- [ ] Test dengan 30 sampel struk
- [ ] Performance profiling + optimisasi
- [ ] Error handling edge cases
- [ ] Aksesibilitas (screen reader, font size)

### Phase 6 — v2 Considerations (Post-launch)

- [ ] Cloud OCR fallback (Google Vision API) untuk struk kompleks
- [ ] ML model lokal untuk klasifikasi kategori (TFLite)
- [ ] Scan struk digital dari clipboard / share
- [ ] Batch import dari galeri
- [ ] Export transaksi OCR ke CSV dengan lampiran struk

---

## 15. Risiko & Mitigasi

| Risiko | Probabilitas | Dampak | Mitigasi |
| --- | --- | --- | --- |
| Akurasi OCR rendah untuk struk lama/kusut | Tinggi | Sedang | Pre-processing agresif + selalu ada path edit manual |
| APK size increase signifikan | Sedang | Sedang | ABI split, language data lazy load, pertimbangkan WASM jika > 30MB |
| Performa lambat di low-end device | Sedang | Tinggi | Image resize, timeout fallback, progress indicator |
| Privacy concern gambar struk | Rendah | Tinggi | Default: simpan lokal saja, opt-in cloud sync, komunikasi jelas |
| Breaking change pada dependency OCR | Rendah | Tinggi | Pin versi, wrapper layer untuk abstraksi |

---

## 16. Acceptance Criteria

### Must Have (P0)

- [ ] User dapat memotret struk dan mendapat form pre-filled dalam < 15 detik
- [ ] Akurasi ekstraksi nominal ≥ 90% pada test dataset minimarket
- [ ] Form selalu editable — user tidak pernah terjebak di hasil OCR yang salah
- [ ] Error handling tidak crash app — selalu ada path ke input manual
- [ ] Database migration tidak merusak data existing (v14 → v15)

### Should Have (P1)

- [ ] Confidence badge pada setiap field yang di-extract
- [ ] Saran kategori otomatis untuk 20+ merchant umum Indonesia
- [ ] Simpan gambar struk lokal, tampil di detail transaksi
- [ ] Sync struk ke Supabase untuk user yang login

### Nice to Have (P2)

- [ ] Auto-capture saat struk terdeteksi di frame
- [ ] Flash control
- [ ] Crop manual sebelum OCR
- [ ] History scan terakhir (5 struk terakhir)

---

## 17. Definisi Done

Fitur dianggap selesai dan siap release ketika:

1. Semua P0 acceptance criteria terpenuhi
2. Unit test coverage ≥ 80% untuk `receiptParser.ts` dan `categoryMatcher.ts`
3. Tidak ada regresi pada flow penambahan transaksi manual
4. Telah diuji pada minimum 3 device tier berbeda
5. Memory leak check bersih (tidak ada orphaned Tesseract instance)
6. APK size increase < 25 MB dari baseline
7. Dokumentasi teknis (JSDoc) untuk semua public function di `ocrService.ts`

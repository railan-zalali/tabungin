-- OCR struk (PRD OCR Integration §7).
--
-- Tabel `receipts` sudah ada di SQLite v15. File ini membuat mirror remote
-- supaya teks struk + hasil ekstraksi bisa disinkronkan. File gambar TIDAK
-- disimpan di tabel; hanya path Storage (`image_uri_remote`). Bucket privat
-- `tabungin-receipts` dibuat di bagian akhir.
--
-- Idempotent: aman dijalankan berulang.

-- ============================================================================
-- 1. TABLE
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.receipts (
  id TEXT PRIMARY KEY,
  transaction_id UUID REFERENCES public.transactions(id) ON DELETE SET NULL,
  image_uri_remote TEXT,
  raw_text TEXT NOT NULL DEFAULT '',
  ocr_confidence NUMERIC(5,2) NOT NULL DEFAULT 0
    CHECK (ocr_confidence BETWEEN 0 AND 100),
  extracted_amount NUMERIC(15,2),
  extracted_date BIGINT,
  extracted_merchant TEXT,
  extracted_category TEXT,
  processing_status TEXT NOT NULL DEFAULT 'done'
    CHECK (processing_status IN ('pending', 'processing', 'done', 'failed')),
  created_at BIGINT NOT NULL DEFAULT (EXTRACT(EPOCH FROM NOW()) * 1000)::BIGINT,
  updated_at BIGINT NOT NULL DEFAULT (EXTRACT(EPOCH FROM NOW()) * 1000)::BIGINT,
  profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  sync_status TEXT DEFAULT 'synced'
);

CREATE INDEX IF NOT EXISTS idx_receipts_transaction ON public.receipts(transaction_id);
CREATE INDEX IF NOT EXISTS idx_receipts_profile ON public.receipts(profile_id);

-- ============================================================================
-- 2. ROW LEVEL SECURITY
-- ============================================================================

ALTER TABLE public.receipts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "view_receipts" ON public.receipts;
CREATE POLICY "view_receipts" ON public.receipts FOR SELECT USING (
  public.is_profile_owner(profile_id)
);

DROP POLICY IF EXISTS "insert_receipts" ON public.receipts;
CREATE POLICY "insert_receipts" ON public.receipts FOR INSERT WITH CHECK (
  public.is_profile_owner(profile_id)
);

DROP POLICY IF EXISTS "update_receipts" ON public.receipts;
CREATE POLICY "update_receipts" ON public.receipts FOR UPDATE USING (
  public.is_profile_owner(profile_id)
);

DROP POLICY IF EXISTS "delete_receipts" ON public.receipts;
CREATE POLICY "delete_receipts" ON public.receipts FOR DELETE USING (
  public.is_profile_owner(profile_id)
);

GRANT ALL ON public.receipts TO anon, authenticated;

-- ============================================================================
-- 3. STORAGE BUCKET (privat, 5 MB per gambar)
-- ============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'tabungin-receipts',
  'tabungin-receipts',
  false,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

-- Path objek: {profile_id}/{year}/{month}/{receipt_id}.jpg
-- Folder pertama harus milik profile yang dimiliki user yang login.
DROP POLICY IF EXISTS "receipts_storage_read" ON storage.objects;
CREATE POLICY "receipts_storage_read" ON storage.objects FOR SELECT USING (
  bucket_id = 'tabungin-receipts'
  AND (storage.foldername(name))[1] IN (
    SELECT id::TEXT FROM public.profiles WHERE user_id = auth.uid()
  )
);

DROP POLICY IF EXISTS "receipts_storage_write" ON storage.objects;
CREATE POLICY "receipts_storage_write" ON storage.objects FOR INSERT WITH CHECK (
  bucket_id = 'tabungin-receipts'
  AND (storage.foldername(name))[1] IN (
    SELECT id::TEXT FROM public.profiles WHERE user_id = auth.uid()
  )
);

DROP POLICY IF EXISTS "receipts_storage_update" ON storage.objects;
CREATE POLICY "receipts_storage_update" ON storage.objects FOR UPDATE USING (
  bucket_id = 'tabungin-receipts'
  AND (storage.foldername(name))[1] IN (
    SELECT id::TEXT FROM public.profiles WHERE user_id = auth.uid()
  )
);

DROP POLICY IF EXISTS "receipts_storage_delete" ON storage.objects;
CREATE POLICY "receipts_storage_delete" ON storage.objects FOR DELETE USING (
  bucket_id = 'tabungin-receipts'
  AND (storage.foldername(name))[1] IN (
    SELECT id::TEXT FROM public.profiles WHERE user_id = auth.uid()
  )
);

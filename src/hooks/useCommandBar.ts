// useCommandBar — hook untuk state + aksi command bar (PRD §10.3).
//
// Tanggung jawab:
//   - Kelola nilai input
//   - Jalankan parser (debounce 150 ms untuk preview, instan untuk submit)
//   - Simpan ke transaction store (walletId default = dompet aktif)
//   - Expose sinyal shake saat parse gagal
//   - Reduced-motion: shake diganti perubahan border (diurus di CommandBar)
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { parseCommand, buildHint, type ParseResult } from '../utils/commandParser';
import { resolveDefaultWalletId } from '../utils/walletContext';
import { useTransactionStore } from '../store/useTransactionStore';
import { useWalletStore } from '../store/useWalletStore';
import { useProfileStore } from '../store/useProfileStore';
import { useThemeStore } from '../store/useThemeStore';

export interface UseCommandBarResult {
    value: string;
    setValue: (v: string) => void;
    preview: ParseResult | null;
    submit: () => Promise<boolean>;
    shake: boolean;
    hint: string;
    /** True selama ~2 detik setelah transaksi tersimpan (CMD-5). */
    savedFlash: boolean;
    isEnabled: boolean;
    clear: () => void;
}

const DEBOUNCE_MS = 150;
/** Lama hint "tersimpan" tampil setelah submit berhasil (CMD-5). */
const SAVED_FLASH_MS = 2000;
/** Hint sukses setelah simpan (CMD-5). */
const SAVED_HINT = 'Tersimpan. Lihat di Transaksi Terbaru di atas.';

/**
 * Hook untuk command bar. `walletId` opsional: bila tidak diisi, akan memakai
 * dompet aktif dari wallet store. Parser tetap lokal — tidak ada API call.
 */
export function useCommandBar(walletId?: string): UseCommandBarResult {
    const [value, setValue] = useState('');
    const [preview, setPreview] = useState<ParseResult | null>(null);
    const [shake, setShake] = useState(false);
    const [savedFlash, setSavedFlash] = useState(false);
    const [isEnabled, setIsEnabled] = useState(true);

    const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const shakeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const shakeHideRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const savedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const addTransaction = useTransactionStore((s) => s.addTransaction);
    const loadRecent = useTransactionStore((s) => s.loadRecent);
    const refreshSummary = useTransactionStore((s) => s.refreshSummary);
    const wallets = useWalletStore((s) => s.wallets);
    const activeProfileId = useProfileStore((s) => s.activeProfileId);
    const showCommandBar = useThemeStore((s) => s.showCommandBar);

    // Dompet default dari konteks: is_default → pertama (TX-1).
    // Store belum punya `activeWalletId`; walletId dari prop lebih diprioritaskan.
    const fallbackWalletId = resolveDefaultWalletId(wallets);

    // Sinkronkan preferensi show command bar dari tema.
    useEffect(() => {
        setIsEnabled(showCommandBar ?? true);
    }, [showCommandBar]);

    // Debounced preview parse (PRD §10.3 CMD-2).
    useEffect(() => {
        if (debounceRef.current) clearTimeout(debounceRef.current);
        debounceRef.current = setTimeout(() => {
            const trimmed = value.trim();
            setPreview(trimmed ? parseCommand(trimmed, wallets) : null);
        }, DEBOUNCE_MS);
        return () => {
            if (debounceRef.current) clearTimeout(debounceRef.current);
        };
    }, [value, wallets]);

    // Cleanup shake timer.
    useEffect(() => () => {
        if (shakeTimerRef.current) clearTimeout(shakeTimerRef.current);
        if (shakeHideRef.current) clearTimeout(shakeHideRef.current);
        if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
    }, []);

    const triggerShake = useCallback(() => {
        setShake(false);
        // setTimeout agar aman di semua runtime RN/Jest (rAF tidak dijamin ada).
        if (shakeTimerRef.current) clearTimeout(shakeTimerRef.current);
        if (shakeHideRef.current) clearTimeout(shakeHideRef.current);
        shakeTimerRef.current = setTimeout(() => {
            setShake(true);
            shakeHideRef.current = setTimeout(() => setShake(false), 450);
        }, 30);
    }, []);

    const submit = useCallback(async (): Promise<boolean> => {
        const trimmed = value.trim();
        if (!trimmed) return false;

        const parsed = parseCommand(trimmed, wallets);
        if (!parsed) {
            triggerShake();
            return false;
        }

        // Q5 §15: dompet eksplisit dari teks menang atas prop & default.
        const targetWalletId = parsed.walletId ?? walletId ?? fallbackWalletId;
        if (!targetWalletId) {
            // Tidak ada dompet aktif — anggap gagal, biarkan UI menampilkan
            // banner "Pilih dompet dulu".
            triggerShake();
            return false;
        }

        try {
            await addTransaction({
                type: parsed.type,
                amount: parsed.amount,
                category: parsed.category,
                note: parsed.description,
                date: Date.now(),
                wallet_id: targetWalletId,
                profile_id: activeProfileId ?? undefined,
            });
            // Refresh ringkasan agar Beranda ikut berubah.
            await Promise.all([loadRecent(), refreshSummary()]);
            setValue('');
            setPreview(null);
            // CMD-5: hint sukses singkat 2 detik sebelum kembali ke idle.
            setSavedFlash(true);
            if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
            savedTimerRef.current = setTimeout(() => setSavedFlash(false), SAVED_FLASH_MS);
            return true;
        } catch (error) {
            // Simpan gagal (mis. DB error) → shake untuk umpan balik.
            if (__DEV__) console.warn('[useCommandBar] submit failed', error);
            triggerShake();
            return false;
        }
    }, [
        value,
        walletId,
        wallets,
        fallbackWalletId,
        addTransaction,
        loadRecent,
        refreshSummary,
        activeProfileId,
        triggerShake,
    ]);

    const clear = useCallback(() => {
        setValue('');
        setPreview(null);
    }, []);

    // Mengetik lagi setelah simpan harus segera menutup hint sukses, kalau tidak
    // input baru akan menampilkan "Tersimpan" selama sisa 2 detik.
    const updateValue = useCallback((next: string) => {
        if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
        setSavedFlash(false);
        setValue(next);
    }, []);

    const hint = useMemo(() => {
        if (savedFlash) return SAVED_HINT;
        const base = buildHint(preview, value);
        // Q5 §15: tampilkan dompet tujuan bila disebut eksplisit.
        if (preview?.walletId) {
            const target = wallets.find((w) => w.id === preview.walletId);
            if (target) return `${base} · ${target.name}`;
        }
        return base;
    }, [preview, savedFlash, value, wallets]);

    return { value, setValue: updateValue, preview, submit, shake, hint, savedFlash, isEnabled, clear };
}

// useCommandBar — hook untuk state + aksi command bar (PRD §10.3, v3 T6).
//
// Tanggung jawab:
//   - Kelola nilai input
//   - Jalankan parser (debounce 150 ms untuk preview, instan untuk submit)
//   - Simpan ke transaction store (walletId default = dompet aktif)
//   - CMD-2: setelah tersimpan, tampilkan toast "Tersimpan: …  [Urungkan]"
//     selama 5 detik; undo menghapus transaksi yang baru dibuat (saldo pulih).
//   - CMD-3: override kategori dari chip — pengguna boleh mengganti kategori
//     sebelum Enter.
//   - Expose sinyal shake saat parse gagal
//   - Reduced-motion: shake diganti perubahan border (diurus di CommandBar)
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { parseCommand, buildHint, type ParseResult } from '../utils/commandParser';
import { normalizeCategoryId } from '../utils/categoryResolver';
import { showToast } from '../components/common/Toast';
import { useTransactionStore } from '../store/useTransactionStore';
import { useWalletStore } from '../store/useWalletStore';
import { useBudgetStore } from '../store/useBudgetStore';
import { useCategoryStore } from '../store/useCategoryStore';
import { useProfileStore } from '../store/useProfileStore';
import { useThemeStore } from '../store/useThemeStore';
import { formatCurrency } from '../utils/currency';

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
    /** CMD-3: kategori yang dipilih pengguna lewat chip (nama). */
    categoryOverride: string | null;
    setCategoryOverride: (name: string | null) => void;
}

const DEBOUNCE_MS = 150;
/** Lama hint "tersimpan" tampil setelah submit berhasil (CMD-5). */
const SAVED_FLASH_MS = 2000;
/** CMD-2: lama toast undo tampil. */
const UNDO_TOAST_MS = 5000;
/** Hint sukses setelah simpan (CMD-5). */
const SAVED_HINT = 'Tersimpan. Lihat di Transaksi Terbaru di atas.';
/** Hint saat pengguna belum memiliki dompet aktif. */
const NO_WALLET_HINT = 'Buat dompet dulu di menu Dompet';
/** Contoh saran ketuk-untuk-isi (CMD-4, aktif lewat useCommandSuggestions). */
export const COMMAND_EXAMPLES = ['28rb kopi', '+2jt gaji', '15rb parkir'] as const;

/**
 * Hook untuk command bar. `walletId` opsional: bila tidak diisi, akan memakai
 * dompet aktif dari wallet store. Parser tetap lokal — tidak ada API call.
 */
export function useCommandBar(walletId?: string): UseCommandBarResult {
    const [value, setValue] = useState('');
    const [preview, setPreview] = useState<ParseResult | null>(null);
    const [shake, setShake] = useState(false);
    const [savedFlash, setSavedFlash] = useState(false);
    const [walletMissingHint, setWalletMissingHint] = useState<string | null>(null);
    const [isEnabled, setIsEnabled] = useState(true);
    const [categoryOverride, setCategoryOverrideState] = useState<string | null>(null);

    const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const shakeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const savedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const addTransaction = useTransactionStore((s) => s.addTransaction);
    const removeTransaction = useTransactionStore((s) => s.removeTransaction);
    const loadRecent = useTransactionStore((s) => s.loadRecent);
    const refreshSummary = useTransactionStore((s) => s.refreshSummary);
    const wallets = useWalletStore((s) => s.wallets);
    const activeProfileId = useProfileStore((s) => s.activeProfileId);
    const showCommandBar = useThemeStore((s) => s.showCommandBar);

    // Dompet aktif: pertama pada daftar (urutan dari store = urutan dibuat).
    // Store belum punya `activeWalletId`; walletId dari prop lebih diprioritaskan.
    const fallbackWalletId = wallets[0]?.id ?? '';

    useEffect(() => {
        if (walletId || fallbackWalletId) {
            setWalletMissingHint(null);
        }
    }, [walletId, fallbackWalletId]);

    // Sinkronkan preferensi show command bar dari tema.
    useEffect(() => {
        setIsEnabled(showCommandBar ?? true);
    }, [showCommandBar]);

    // Debounced preview parse (PRD §10.3 CMD-2).
    useEffect(() => {
        if (debounceRef.current) clearTimeout(debounceRef.current);
        debounceRef.current = setTimeout(() => {
            const trimmed = value.trim();
            setPreview(trimmed ? parseCommand(trimmed) : null);
        }, DEBOUNCE_MS);
        return () => {
            if (debounceRef.current) clearTimeout(debounceRef.current);
        };
    }, [value]);

    // Cleanup shake timer.
    useEffect(() => () => {
        if (shakeTimerRef.current) clearTimeout(shakeTimerRef.current);
        if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
    }, []);

    const triggerShake = useCallback(() => {
        setShake(false);
        // Tick agar animation re-trigger pada shake kedua.
        requestAnimationFrame(() => setShake(true));
        if (shakeTimerRef.current) clearTimeout(shakeTimerRef.current);
        shakeTimerRef.current = setTimeout(() => setShake(false), 450);
    }, []);

    const setCategoryOverride = useCallback((name: string | null) => {
        setCategoryOverrideState(name);
    }, []);

    const submit = useCallback(async (): Promise<boolean> => {
        const trimmed = value.trim();
        if (!trimmed) return false;

        const parsed = parseCommand(trimmed);
        if (!parsed) {
            triggerShake();
            return false;
        }

        const targetWalletId = walletId ?? fallbackWalletId;
        if (!targetWalletId) {
            // Tidak ada dompet aktif — tampilkan pesan jelas agar pengguna tahu apa yang perlu dilakukan.
            setWalletMissingHint(NO_WALLET_HINT);
            triggerShake();
            return false;
        }

        // CMD-3: kategori chip menimpa hasil parser.
        // P1-DOM-02: simpan ID kategori kanonis, tetap tampilkan label terbaca di toast/preview.
        const effectiveCategory = categoryOverride ?? parsed.category;
        const canonicalCategory = normalizeCategoryId(
            effectiveCategory,
            useCategoryStore.getState().categories,
            parsed.type,
        );

        try {
            const saved = await addTransaction({
                type: parsed.type,
                amount: parsed.amount,
                category: canonicalCategory,
                note: parsed.description,
                date: Date.now(),
                wallet_id: targetWalletId,
                profile_id: activeProfileId ?? undefined,
            });
            // Refresh ringkasan, dompet, dan anggaran secara best-effort agar seluruh tab sinkron.
            await Promise.all([
                loadRecent(),
                refreshSummary(),
                Promise.resolve(useWalletStore.getState().loadWallets?.()).catch(() => undefined),
                Promise.resolve(useBudgetStore.getState().loadBudgets?.()).catch(() => undefined),
            ]);
            setValue('');
            setPreview(null);
            setCategoryOverrideState(null);
            setWalletMissingHint(null);
            // CMD-2: toast undo 5 detik. Undo = hapus transaksi yang baru
            // saja dibuat; saldo wallet pulih lewat deleteTransaction.
            showToast({
                message: `Tersimpan: ${formatCurrency(saved.amount)} · ${effectiveCategory}`,
                actionLabel: 'Urungkan',
                onAction: () => removeTransaction(saved.id),
                duration: UNDO_TOAST_MS,
            });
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
        fallbackWalletId,
        categoryOverride,
        addTransaction,
        removeTransaction,
        loadRecent,
        refreshSummary,
        activeProfileId,
        triggerShake,
    ]);

    const clear = useCallback(() => {
        setValue('');
        setPreview(null);
        setCategoryOverrideState(null);
        setWalletMissingHint(null);
    }, []);

    // Mengetik lagi setelah simpan harus segera menutup hint sukses, kalau tidak
    // input baru akan menampilkan "Tersimpan" selama sisa 2 detik.
    const updateValue = useCallback((next: string) => {
        if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
        setSavedFlash(false);
        setWalletMissingHint(null);
        if (!next.trim()) setCategoryOverrideState(null);
        setValue(next);
    }, []);

    const hint = useMemo(() => {
        if (savedFlash) return SAVED_HINT;
        if (walletMissingHint) return walletMissingHint;
        const base = buildHint(preview, value);
        // CMD-3: override tampil pada hint agar pengguna melihat kategori
        // final sebelum Enter.
        if (preview && categoryOverride && categoryOverride !== preview.category) {
            return base.replace(`· ${preview.category} ·`, `· ${categoryOverride} ·`);
        }
        return base;
    }, [preview, savedFlash, walletMissingHint, value, categoryOverride]);

    return {
        value,
        setValue: updateValue,
        preview,
        submit,
        shake,
        hint,
        savedFlash,
        isEnabled,
        clear,
        categoryOverride,
        setCategoryOverride,
    };
}

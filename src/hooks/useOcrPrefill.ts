// T9 (PRD-v3 §9.1): logika prefill hasil OCR ke AddTransactionScreen,
// diekstrak ke hook supaya form penuh tidak menangani rincian OCR sendiri.
//
// Kontrak: dipanggil sekali per `receiptId` (ref-guard di dalam hook), hanya
// bila form TIDAK dalam mode edit (mode edit tidak boleh ditimpa hasil scan),
// dan mengisi setter yang diberikan pemanggil.
import { useEffect, useRef } from 'react';
import { formatInputRupiah } from '../utils/currency';
import type { OcrPrefill } from '../types/ocr';

export interface OcrPrefillTargets {
    setTxType: (type: 'income' | 'expense') => void;
    setAmountInput: (value: string) => void;
    setCategory: (categoryId: string) => void;
    setNote: (note: string) => void;
    setDate: (date: Date) => void;
    setReceiptId: (receiptId: string | null) => void;
    setOcrImageUri: (uri: string | null) => void;
    setOcrMeta: (meta: {
        overall: number;
        amount: number;
        date: number;
        merchant: number;
        category: number;
    } | null) => void;
    setAmountError: (value: string | null) => void;
    setCategoryError: (value: string | null) => void;
}

/**
 * Terapkan `ocrPrefill` (dari OcrScanScreen, OCR-2 alur Lanjutan) ke state
 * form sekali per `receiptId`.
 */
export function useOcrPrefill(
    ocrPrefill: OcrPrefill | undefined,
    isEditMode: boolean,
    targets: OcrPrefillTargets,
): void {
    // Ref mencegah nilai OCR menimpa koreksi manual saat layar re-render.
    const appliedPrefillRef = useRef<string | null>(null);
    const targetsRef = useRef(targets);
    targetsRef.current = targets;

    useEffect(() => {
        if (!ocrPrefill || isEditMode) return;
        if (appliedPrefillRef.current === ocrPrefill.receiptId) return;
        appliedPrefillRef.current = ocrPrefill.receiptId;

        targetsRef.current.setTxType('expense');

        if (ocrPrefill.amount !== null) {
            targetsRef.current.setAmountInput(formatInputRupiah(String(ocrPrefill.amount)));
            targetsRef.current.setAmountError(null);
        }
        if (ocrPrefill.date !== null) {
            targetsRef.current.setDate(new Date(ocrPrefill.date));
        }
        if (ocrPrefill.merchant) {
            targetsRef.current.setNote(ocrPrefill.merchant);
        }
        if (ocrPrefill.category) {
            targetsRef.current.setCategory(ocrPrefill.category);
            targetsRef.current.setCategoryError(null);
        }

        targetsRef.current.setReceiptId(ocrPrefill.receiptId);
        targetsRef.current.setOcrImageUri(ocrPrefill.imageUri);
        targetsRef.current.setOcrMeta({
            overall: ocrPrefill.confidence,
            amount: ocrPrefill.amountConfidence,
            date: ocrPrefill.dateConfidence,
            merchant: ocrPrefill.merchantConfidence,
            category: ocrPrefill.categoryConfidence,
        });
    }, [isEditMode, ocrPrefill]);
}

export default useOcrPrefill;

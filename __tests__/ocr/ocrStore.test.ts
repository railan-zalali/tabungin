// Test Fase 3 — perubahan di useOcrStore:
//   - OCR-4: `cancelScan` menghentikan pipeline (status idle, receipt dibuang,
//     tidak ada state error palsu).
//   - OCR-5: pipeline yang gagal menghasilkan `errorKind` klasifikasi
//     (Izinkamera/oruna periksa masing-masing).
//   - T9: `useOcrPrefill` menerapkan nilai sekali per receiptId (ref-guard).
//   - OCR-3: `parseAmount` mengembalikan kandidat nominal untuk chips review.
import { parseAmount } from '../../src/utils/receiptParser';
import { useOcrStore } from '../../src/store/useOcrStore';
import { useOcrPrefill, type OcrPrefillTargets } from '../../src/hooks/useOcrPrefill';
import { renderHook } from '@testing-library/react-native';
import type { OcrPrefill } from '../../src/types/ocr';
import * as receiptQueries from '../../src/database/receiptQueries';
import * as receiptStorageService from '../../src/services/receiptStorageService';

const deleteReceiptFile = receiptStorageService.deleteReceiptImage as jest.Mock;

jest.mock('../../src/database/receiptQueries', () => ({
    insertReceipt: jest.fn().mockResolvedValue({ id: 'r-new' }),
    fetchReceiptById: jest.fn(),
    fetchReceiptByTransactionId: jest.fn(),
    deleteReceipt: jest.fn().mockResolvedValue(undefined),
    updateReceipt: jest.fn().mockResolvedValue(undefined),
    markReceiptFailed: jest.fn().mockResolvedValue(undefined),
    setReceiptRemoteUri: jest.fn().mockResolvedValue(undefined),
    linkReceiptToTransaction: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('../../src/services/receiptStorageService', () => ({
    deleteReceiptImage: jest.fn().mockResolvedValue(undefined),
    persistReceiptImage: jest.fn().mockResolvedValue({ uri: 'file://saved.jpg' }),
    purgeOldReceiptImages: jest.fn().mockResolvedValue(0),
    uploadReceiptImage: jest.fn().mockResolvedValue(undefined),
    saveReceiptImage: jest.fn().mockResolvedValue('file://receipt.jpg'),
}));

import { OcrTimeoutError, OcrUnavailableError } from '../../src/services/ocrService';
import { ocrService } from '../../src/services/ocrService';
const recognizeText = ocrService.recognizeText as jest.Mock;

jest.mock('../../src/utils/imagePreprocessor', () => ({
    preprocessReceiptImage: jest.fn().mockResolvedValue({
        processed: true,
        uri: 'file://processed.jpg',
        width: 1200,
    }),
}));

jest.mock('../../src/services/ocrService', () => ({
    ocrService: {
        isAvailable: jest.fn(() => true),
        recognizeText: jest.fn(),
    },
    OcrUnavailableError: class OcrUnavailableError extends Error {},
    OcrTimeoutError: class OcrTimeoutError extends Error {},
}));

describe('OCR-3: kandidat nominal (parseAmount)', () => {
    it('mengembalikan hingga 3 kandidat urut menurun, nilai utama pertama', () => {
        const result = parseAmount('Kopi 25.000\nRoti 15.000\nGRAND TOTAL 125.000');
        expect(result.value).toBe(125000);
        expect(result.candidates).toEqual([125000, 25000, 15000]);
    });

    it('tidak menduplikasi kandidat', () => {
        const result = parseAmount('TOTAL Rp 99.000');
        expect(result.candidates).toEqual([99000]);
    });

    it('kandidat kosong bila struk tidak punya angka plausibel', () => {
        const result = parseAmount('Struk 2026\nTerima kasih');
        expect(result.value).toBeNull();
        expect(result.candidates).toEqual([]);
    });
});

describe('OCR-4: cancelScan', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        useOcrStore.setState({
            status: 'processing',
            currentStep: 'Membaca teks struk...',
            progress: 45,
            imageUri: 'file://struk.jpg',
            extractedData: null,
            error: null,
            errorKind: null,
            receiptId: 'r1',
        });
    });

    it('kembali ke idle dan membuang receipt yang belum ditautkan', async () => {
        (receiptQueries.fetchReceiptById as jest.Mock).mockResolvedValueOnce({
            id: 'r1',
            transaction_id: null,
            image_uri: 'file://struk.jpg',
        });

        await useOcrStore.getState().cancelScan();

        const state = useOcrStore.getState();
        expect(state.status).toBe('idle');
        expect(state.receiptId).toBeNull();
        expect(state.currentStep).toBeNull();
        expect(state.progress).toBe(0);
        expect(state.error).toBeNull();
        expect(state.errorKind).toBeNull();
        // File gambar dibuang—receipt yatim tidak menumpuk.
        expect(deleteReceiptFile).toHaveBeenCalledWith('file://struk.jpg');
        expect(receiptQueries.deleteReceipt).toHaveBeenCalledWith('r1');
    });

    it('tidak membuang receipt yang sudah tertaut transaksi', async () => {
        (receiptQueries.fetchReceiptById as jest.Mock).mockResolvedValueOnce({
            id: 'r1',
            transaction_id: 'tx-1',
        });

        await useOcrStore.getState().cancelScan();

        expect(receiptQueries.deleteReceipt).not.toHaveBeenCalled();
        expect(deleteReceiptFile).not.toHaveBeenCalled();
        expect(useOcrStore.getState().status).toBe('idle');
    });

    it('aman dipanggil saat idle tanpa receipt', async () => {
        useOcrStore.setState({
            status: 'idle',
            receiptId: null,
            progress: 0,
            currentStep: null,
            imageUri: null,
            extractedData: null,
            error: null,
            errorKind: null,
        });
        await useOcrStore.getState().cancelScan();
        expect(receiptQueries.fetchReceiptById).not.toHaveBeenCalled();
        expect(useOcrStore.getState().status).toBe('idle');
    });
});

describe('OCR-5: klasifikasi error per jenis', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        useOcrStore.setState({
            status: 'idle',
            receiptId: null,
            imageUri: null,
            extractedData: null,
            error: null,
            errorKind: null,
            progress: 0,
            currentStep: null,
        });
    });

    it('gambar tanpa teks (buram/gelap) → kind "quality"', async () => {
        recognizeText.mockResolvedValueOnce({
            rawText: '   ',
            confidence: 0,
        });

        await useOcrStore.getState().processImage('file://buram.jpg');

        const state = useOcrStore.getState();
        expect(state.status).toBe('error');
        expect(state.errorKind).toBe('quality');
        expect(state.error).toContain('buram');
        // Row diberi status failed supaya tidak yatim.
        expect(receiptQueries.markReceiptFailed).toHaveBeenCalledWith('r-new');
    });

    it('mesin OCR tidak tersedia → kind "engine", pesan menunjuk isi manual', async () => {
        recognizeText.mockRejectedValueOnce(new OcrUnavailableError('engine not installed'));

        await useOcrStore.getState().processImage('file://struk.jpg');

        const state = useOcrStore.getState();
        expect(state.status).toBe('error');
        expect(state.errorKind).toBe('engine');
        expect(state.error).toContain('OCR belum aktif');
    });

    it('analisis terlalu lama → kind "timeout"', async () => {
        recognizeText.mockRejectedValueOnce(new OcrTimeoutError('timeout'));

        await useOcrStore.getState().processImage('file://struk.jpg');

        expect(useOcrStore.getState().errorKind).toBe('timeout');
    });

    it('pesan izin kamera → kind "permission"', async () => {
        recognizeText.mockRejectedValueOnce(new Error('permission required'));

        await useOcrStore.getState().processImage('file://struk.jpg');

        expect(useOcrStore.getState().errorKind).toBe('permission');
    });
});

describe('T9: useOcrPrefill', () => {
    const makePrefill = (receiptId = 'rcp-1'): OcrPrefill => ({
        amount: 45000,
        date: Date.UTC(2025, 10, 5),
        merchant: 'Warung Bu Nani',
        category: 'cat-food',
        receiptId,
        imageUri: 'file://struk.jpg',
        confidence: 90,
        amountConfidence: 92,
        dateConfidence: 80,
        merchantConfidence: 70,
        categoryConfidence: 60,
    });

    const makeTargets: () => OcrPrefillTargets = () => ({
        setTxType: jest.fn(),
        setAmountInput: jest.fn(),
        setCategory: jest.fn(),
        setNote: jest.fn(),
        setDate: jest.fn(),
        setReceiptId: jest.fn(),
        setOcrImageUri: jest.fn(),
        setOcrMeta: jest.fn(),
        setAmountError: jest.fn(),
        setCategoryError: jest.fn(),
    });

    const { renderHook } = jest.requireActual('@testing-library/react-native');

    const renderPrefill = ({ prefill, isEditMode }: { prefill: ReturnType<typeof makePrefill> | undefined; isEditMode: boolean }) => {
        const targets = makeTargets();
        const rerendered = renderHook(
            (props: { prefill: ReturnType<typeof makePrefill> | undefined; isEditMode: boolean; targets: OcrPrefillTargets }) =>
                useOcrPrefill(props.prefill, props.isEditMode, props.targets),
            { initialProps: { prefill, isEditMode, targets } },
        );
        return { targets, rerendered };
    };

    it('menerapkan prefill sekali per receiptId + ref-guard tidak menimpa koreksi', () => {
        const { targets, rerendered } = renderPrefill({ prefill: makePrefill(), isEditMode: false });

        expect(targets.setReceiptId).toHaveBeenCalledWith('rcp-1');
        expect(targets.setAmountInput).toHaveBeenCalledWith('45.000');
        expect(targets.setCategory).toHaveBeenCalledWith('cat-food');
        expect(targets.setNote).toHaveBeenCalledWith('Warung Bu Nani');
        expect(targets.setOcrMeta).toHaveBeenCalledWith(
            expect.objectContaining({ overall: 90 }),
        );

        // Re-render dengan prefill yang sama → tidak ada setter dipanggil lagi.
        const callsBefore = (targets.setAmountInput as jest.Mock).mock.calls.length;
        rerendered.rerender({
            prefill: makePrefill(),
            isEditMode: false,
            targets,
        });
        expect(targets.setAmountInput).toHaveBeenCalledTimes(callsBefore);
    });

    it('tidak menimpa transaksi yang sedang diedit (mode edit)', () => {
        const { targets } = renderPrefill({ prefill: makePrefill(), isEditMode: true });
        expect(targets.setTxType).not.toHaveBeenCalled();
        expect(targets.setReceiptId).not.toHaveBeenCalled();
    });

    it('amount null tidak mengkosongkan nominal yang sudah diisi', () => {
        const prefill = { ...makePrefill(), amount: null };
        const { targets } = renderPrefill({ prefill, isEditMode: false });
        expect(targets.setAmountInput).not.toHaveBeenCalled();
        expect(targets.setAmountError).not.toHaveBeenCalled();
    });
});

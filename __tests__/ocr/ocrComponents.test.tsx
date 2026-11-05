// Test Fase 3 — komponen alur OCR:
//   - OCR-2: review inline (OcrConfirmationForm) — baris ketuk-untuk-edit,
//     tombol "Simpan transaksi" mengirim draft hasil koreksi; "Lanjutan"
//     meneruskan draft ke pemanggil.
//   - OCR-3: chip kandidat nominal dari `amountCandidates`.
//   - OCR-4: OcrProcessingOverlay — tombol Batal selalu ada; varian
//     reduced-motion tanpa garis pindai.
//   - OCR-1: QuickAddSheet menyediakan pintu masuk "Scan struk".
import React from 'react';
import { fireEvent, render, waitFor, act } from '@testing-library/react-native';

jest.setTimeout(20000);

import { OcrConfirmationForm } from '../../src/components/ocr/OcrConfirmationForm';
import { OcrProcessingOverlay } from '../../src/components/ocr/OcrProcessingOverlay';
import { QuickAddSheet } from '../../src/components/common/QuickAddSheet';
import { useThemeStore } from '../../src/store/useThemeStore';
import type { OcrExtractedData } from '../../src/types/ocr';

// Pemilih aman: beberapa versi RNTL tidak menyediakan getByAccessibilityLabel.
const pressByLabel = ({ getByText }: { getByText: (t: string) => any }, text: string) => {
    fireEvent.press(getByText(text));
};

jest.mock('../../src/store/useCategoryStore', () => {
    const domainState = {
        categories: [],
        loadCategories: jest.fn().mockResolvedValue(undefined),
        isLoading: false,
    };
    const hook = Object.assign(jest.fn(() => domainState), {
        getState: jest.fn(() => domainState),
    });
    return { useCategoryStore: hook };
});

jest.mock('../../src/store/useTransactionStore', () => ({
    useTransactionStore: () => ({
        addTransaction: jest.fn(),
        loadRecent: jest.fn(),
        refreshSummary: jest.fn(),
    }),
}));

jest.mock('../../src/store/useWalletStore', () => ({
    useWalletStore: () => ({
        wallets: [{ id: 'w1', name: 'Tunai', balance: 100000 }],
    }),
}));

jest.mock('../../src/store/useProfileStore', () => ({
    useProfileStore: () => ({
        activeProfileId: 'p1',
        profiles: [],
    }),
}));

const baseExtracted: OcrExtractedData = {
    amount: 125000,
    amountConfidence: 92,
    amountCandidates: [125000, 95000, 88000],
    date: Date.UTC(2025, 10, 3),
    dateConfidence: 88,
    merchant: 'Coffee Corner',
    merchantConfidence: 80,
    suggestedCategory: 'cat-food',
    categoryConfidence: 75,
    rawText: 'KOP 125000',
    overallConfidence: 85,
};

const renderForm = (overrides: Partial<Parameters<typeof OcrConfirmationForm>[0]> = {}) => {
    const onSave = jest.fn();
    const onUse = jest.fn();
    const onRetake = jest.fn();
    const onManual = jest.fn();
    const utils = render(
        <OcrConfirmationForm
            extracted={baseExtracted}
            imageUri="file://struk.jpg"
            onSave={onSave}
            onUse={onUse}
            onRetake={onRetake}
            onManual={onManual}
            {...overrides}
        />,
    );
    return { $: utils, onSave, onUse, onRetake, onManual };
};

describe('OCR-2: review inline (OcrConfirmationForm)', () => {
    it('Aksi utama adalah "Simpan transaksi", bukan pindah form', () => {
        const { $ } = renderForm();
        expect($.getByText('Simpan transaksi')).toBeTruthy();
        expect($.getByText('Lanjutan ›')).toBeTruthy();
    });

    it('Tanpa koreksi: Simpan mengirim hasil ekstraksi apa adanya', () => {
        const { $, onSave } = renderForm();
        pressByLabel($, 'Simpan transaksi');
        expect(onSave).toHaveBeenCalledWith({
            amount: 125000,
            date: baseExtracted.date,
            merchant: 'Coffee Corner',
            category: 'cat-food',
        });
    });

    it('Nominal bisa diedit inline tanpa pindah layar', async () => {
        const { $, onSave } = renderForm();
        fireEvent.press($.getByTestId('ocr-row-amount'));
        const input = $.getByTestId('ocr-amount-input');
        fireEvent.changeText(input, '150500');
        fireEvent.press($.getByText('Selesai'));
        pressByLabel($, 'Simpan transaksi');
        expect(onSave).toHaveBeenCalledWith(
            expect.objectContaining({ amount: 150500 }),
        );
    });

    it('OCR-5 no-total: nominal null membuka editor nominal + chip kandidat', () => {
        const { $ } = renderForm({
            extracted: { ...baseExtracted, amount: null, amountConfidence: 0 },
        });
        // Editor nominal terbuka otomatis.
        expect($.getByTestId('ocr-editor-amount')).toBeTruthy();
    });

    it('OCR-3: kandidat nominal muncul dan pakai nilainya saat diketuk', () => {
        // Confidence 60 → chips muncul tanpa harus membuka editor.
        const { $, onSave } = renderForm({
            extracted: { ...baseExtracted, amountConfidence: 60 },
        });
        // Chip kedua: 95.000 — format rupiah "Rp 95.000".
        const chip = $.getByText('Rp 95.000');
        expect(chip).toBeTruthy();
        fireEvent.press(chip);
        pressByLabel($, 'Simpan transaksi');
        expect(onSave).toHaveBeenCalledWith(
            expect.objectContaining({ amount: 95000 }),
        );
    });

    it('"Lanjutan" meneruskan draft, bukan nilai mentah ekstraksi', () => {
        const { $, onUse } = renderForm();
        fireEvent.press($.getByTestId('ocr-row-merchant'));
        fireEvent.changeText($.getByTestId('ocr-merchant-input'), 'Kopi Saya');
        fireEvent.press($.getByText('Selesai'));
        fireEvent.press($.getByText('Lanjutan ›'));
        expect(onUse).toHaveBeenCalledWith(
            expect.objectContaining({ merchant: 'Kopi Saya' }),
        );
    });
});

describe('OCR-4: OcrProcessingOverlay', () => {
    it('Tombol Batal selalu ada dan menghentikan pipeline', () => {
        const onCancel = jest.fn();
        const $ = render(
            <OcrProcessingOverlay
                step="Membaca teks struk..."
                progress={45}
                imageUri="file://struk.jpg"
                onCancel={onCancel}
            />,
        );
        expect($.getByText('Batal')).toBeTruthy();
        fireEvent.press($.getByText('Batal'));
        expect(onCancel).toHaveBeenCalledTimes(1);
    });

    it('Progres ditampilkan sebagai persentase dengan langkah centang', () => {
        const $ = render(<OcrProcessingOverlay step="Membaca teks struk..." progress={85} />);
        expect($.getByText('85%')).toBeTruthy();
    });

    it('Mode reduced-motion: tanpa garis pindai, Batal tetap ada', async () => {
        act(() => {
            useThemeStore.setState({ reduceMotion: true } as never);
        });
        await waitFor(() => expect(useThemeStore.getState().reduceMotion).toBe(true));

        const onCancel = jest.fn();
        const $ = render(
            <OcrProcessingOverlay step="X" progress={40} imageUri="file://a.jpg" onCancel={onCancel} />,
        );
        expect($.queryByTestId('ocr-scan-line')).toBeNull();
        expect($.getByText('Batal')).toBeTruthy();

        act(() => {
            useThemeStore.setState({ reduceMotion: false } as never);
        });
    });
});

describe('OCR-1: pintu masuk QuickAddSheet "Scan struk"', () => {
    const onScanPress = jest.fn();
    const baseSheet = {
        visible: true,
        onClose: jest.fn(),
        onOpenAdvanced: jest.fn(),
        onScanPress,
    };

    it('menyediakan aksi "Scan struk" dan memanggil prop ketika diketuk', () => {
        const $ = render(<QuickAddSheet {...baseSheet} />);
        const scanBtn = $.getByText('Scan struk');
        expect(scanBtn).toBeTruthy();
        fireEvent.press(scanBtn);
        expect(onScanPress).toHaveBeenCalledTimes(1);
    });
});

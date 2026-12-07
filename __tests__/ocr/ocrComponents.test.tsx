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

const mockAddTransaction = jest.fn().mockResolvedValue({ id: 'tx-1' });

jest.mock('../../src/store/useCategoryStore', () => {
    const domainState = {
        categories: [],
        loadCategories: jest.fn().mockResolvedValue(undefined),
        isLoading: false,
    };
    const hook = Object.assign(
        jest.fn((selector?: (s: typeof domainState) => unknown) =>
            selector ? selector(domainState) : domainState,
        ),
        {
            getState: jest.fn(() => domainState),
        },
    );
    return { useCategoryStore: hook };
});

jest.mock('../../src/store/useTransactionStore', () => {
    const state = {
        addTransaction: (...args: unknown[]) => mockAddTransaction(...args),
        loadRecent: jest.fn(),
        refreshSummary: jest.fn(),
    };
    return {
        useTransactionStore: (selector?: (s: typeof state) => unknown) =>
            selector ? selector(state) : state,
    };
});

jest.mock('../../src/store/useWalletStore', () => {
    const state = {
        wallets: [
            { id: 'w1', name: 'Tunai', balance: 100000, is_default: true },
            { id: 'w2', name: 'BCA', balance: 500000, is_default: false },
        ],
    };
    return {
        useWalletStore: Object.assign(
            (selector?: (s: typeof state) => unknown) => (selector ? selector(state) : state),
            { getState: () => state },
        ),
    };
});

jest.mock('../../src/store/useProfileStore', () => {
    const state = {
        activeProfileId: 'p1',
        profiles: [],
    };
    return {
        useProfileStore: (selector?: (s: typeof state) => unknown) => (selector ? selector(state) : state),
    };
});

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

    it('Tanpa koreksi: Simpan mengirim hasil ekstraksi apa adanya beserta walletId', () => {
        const { $, onSave } = renderForm();
        pressByLabel($, 'Simpan transaksi');
        expect(onSave).toHaveBeenCalledWith({
            amount: 125000,
            date: baseExtracted.date,
            merchant: 'Coffee Corner',
            category: 'cat-food',
            walletId: 'w1',
        });
    });

    it('P1-UI-02: ganti dompet di OcrConfirmationForm mengirim walletId terpilih', () => {
        const { $, onSave } = renderForm();
        fireEvent.press($.getByLabelText('Dompet BCA'));
        pressByLabel($, 'Simpan transaksi');
        expect(onSave).toHaveBeenCalledWith(
            expect.objectContaining({ walletId: 'w2' }),
        );
    });

    it('P1-UI-02: ketuk baris Tanggal langsung membuka DateTimePicker dalam 1 ketukan', () => {
        const { $ } = renderForm();
        expect($.queryByTestId('ocr-editor-date')).toBeNull();
        fireEvent.press($.getByTestId('ocr-row-date'));
        expect($.getByTestId('ocr-editor-date')).toBeTruthy();
        expect($.UNSAFE_getByType('DateTimePicker' as never)).toBeTruthy();
        expect($.queryByText('Pilih tanggal →')).toBeNull();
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

describe('OCR-1 & P1-UI-01: QuickAddSheet', () => {
    beforeEach(() => {
        mockAddTransaction.mockClear();
    });

    const makeSheetProps = () => ({
        visible: true,
        onClose: jest.fn(),
        onOpenAdvanced: jest.fn(),
        onScanPress: jest.fn(),
    });

    it('menyediakan tombol ikon kamera "Scan struk" dan memanggil prop ketika diketuk', () => {
        const props = makeSheetProps();
        const $ = render(<QuickAddSheet {...props} />);
        const scanBtn = $.getByLabelText('Scan struk');
        expect(scanBtn).toBeTruthy();
        fireEvent.press(scanBtn);
        expect(props.onScanPress).toHaveBeenCalledTimes(1);
    });

    it('backspace menghapus 1 digit saat ditekan, dan menghapus semua saat ditekan lama', () => {
        const props = makeSheetProps();
        const $ = render(<QuickAddSheet {...props} />);

        // Leading 000 tidak mengubah Rp0
        fireEvent.press($.getByLabelText('Tambah tiga nol'));
        expect($.getByTestId('quick-add-amount').props.children).toBe('Rp0');

        // Ketik 2, 5, 000 → Rp 25.000
        fireEvent.press($.getByLabelText('Angka 2'));
        fireEvent.press($.getByLabelText('Angka 5'));
        fireEvent.press($.getByLabelText('Tambah tiga nol'));
        expect($.getByTestId('quick-add-amount').props.children).toBe('Rp 25.000');

        // Backspace 1x → hapus 1 digit saja (2500 → Rp 2.500)
        fireEvent.press($.getByTestId('quick-add-backspace'));
        expect($.getByTestId('quick-add-amount').props.children).toBe('Rp 2.500');

        // Long-press backspace → hapus semua (Rp0)
        fireEvent(
            $.getByTestId('quick-add-backspace'),
            'longPress',
        );
        expect($.getByTestId('quick-add-amount').props.children).toBe('Rp0');
    });

    it('tombol Lanjutan tetap aktif saat nominal 0 dan meneruskan walletId terpilih', () => {
        const props = makeSheetProps();
        const $ = render(<QuickAddSheet {...props} />);

        fireEvent.press($.getByLabelText('Dompet BCA'));
        fireEvent.press($.getByText('Lanjutan'));

        expect(props.onOpenAdvanced).toHaveBeenCalledWith(
            expect.objectContaining({
                amount: 0,
                type: 'expense',
                walletId: 'w2',
            }),
        );
    });

    it('berpindah tipe expense → income mereset kategori agar tidak menyimpan pemasukan di kategori pengeluaran', async () => {
        const props = makeSheetProps();
        const $ = render(<QuickAddSheet {...props} />);

        fireEvent.press($.getByLabelText('Angka 5'));
        fireEvent.press($.getByLabelText('Tambah tiga nol'));
        fireEvent.press($.getByLabelText('Pemasukan'));
        fireEvent.press($.getByLabelText('Dompet BCA'));
        fireEvent.press($.getByText('Simpan'));

        await waitFor(() => expect(mockAddTransaction).toHaveBeenCalledTimes(1));
        expect(mockAddTransaction).toHaveBeenCalledWith(
            expect.objectContaining({
                type: 'income',
                amount: 5000,
                wallet_id: 'w2',
            }),
        );
        expect(mockAddTransaction.mock.calls[0][0].category).not.toBe('food');
        expect(mockAddTransaction.mock.calls[0][0].category).not.toBe('Makan & Minum');
    });
});

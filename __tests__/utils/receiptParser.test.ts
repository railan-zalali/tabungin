import {
    extractReceiptData,
    normalizeOcrText,
    parseAmount,
    parseDate,
    parseMerchant,
    parseReceiptNumber,
} from '../../src/utils/receiptParser';

const NOW = new Date(2026, 9, 29, 12, 0, 0, 0).getTime();

function localDate(year: number, month: number, day: number): number {
    return new Date(year, month - 1, day, 12, 0, 0, 0).getTime();
}

describe('normalizeOcrText', () => {
    it('normalizes line endings, quotes, nbsp, and whitespace', () => {
        expect(normalizeOcrText('  TOTAL\u00a0 Rp 10.000  \r\nGRAND TOTAL ')).toBe(
            "TOTAL Rp 10.000\nGRAND TOTAL",
        );
    });

    it('returns empty string for nullish input', () => {
        expect(normalizeOcrText(undefined as unknown as string)).toBe('');
    });
});

describe('parseReceiptNumber', () => {
    it.each([
        ['Rp 125.000', 125000],
        ['Rp125.000', 125000],
        ['125,000', 125000],
        ['125000', 125000],
        ['IDR 125.000', 125000],
        ['1.234.567,00', 1234567],
        ['1,234,567.89', 1234568],
        ['1.234', 1234],
        ['１２５０００', 125000],
    ])('parses %s as %d', (input, expected) => {
        expect(parseReceiptNumber(input)).toBe(expected);
    });

    it('rounds decimals to the nearest rupiah', () => {
        expect(parseReceiptNumber('12,50')).toBe(13);
        expect(parseReceiptNumber('12.49')).toBe(12);
    });

    it('handles OCR dot-before-cents misread without 100x inflation', () => {
        expect(parseReceiptNumber('1.000.00')).toBe(1000);
        expect(parseReceiptNumber('25.000.00')).toBe(25000);
        expect(parseReceiptNumber('1.250.000.50')).toBe(1250001);
    });

    it('returns null when there is no digit', () => {
        expect(parseReceiptNumber('total')).toBeNull();
        expect(parseReceiptNumber('')).toBeNull();
    });
});

describe('parseAmount', () => {
    it('prefers GRAND TOTAL over other lines', () => {
        const result = parseAmount('Subtotal Rp 100.000\nGRAND TOTAL 45,500');
        expect(result.value).toBe(45500);
        expect(result.confidence).toBeGreaterThan(0.9);
    });

    it('parses TOTAL with rupiah prefix', () => {
        const result = parseAmount('Kopi 20.000\nTOTAL Rp 125.000');
        expect(result.value).toBe(125000);
        expect(result.confidence).toBeGreaterThan(0.9);
    });

    it('parses JUMLAH and BAYAR keywords', () => {
        expect(parseAmount('JUMLAH 200.000').value).toBe(200000);
        expect(parseAmount('BAYAR 85.000').value).toBe(85000);
    });

    it('reads the amount from the next line when wrapped', () => {
        const result = parseAmount('TOTAL\nRp 99.000\nTerima kasih');
        expect(result.value).toBe(99000);
        expect(result.confidence).toBeGreaterThanOrEqual(0.6);
    });

    it('uses the largest number on a total line', () => {
        expect(parseAmount('TOTAL 250.000 225.000').value).toBe(250000);
    });

    it('falls back to the largest plausible number', () => {
        const result = parseAmount('Kopi 25.000\nRoti 15.000');
        expect(result.value).toBe(25000);
        expect(result.confidence).toBeLessThan(0.6);
    });

    it('raises fallback confidence when rupiah marker exists', () => {
        const result = parseAmount('Kopi Rp 25.000\nRoti Rp 15.000');
        expect(result.value).toBe(25000);
        expect(result.confidence).toBeGreaterThan(0.5);
    });

    it('ignores NPWP/phone numbers', () => {
        const result = parseAmount('NPWP 123456789012345\nTelp 081234567890\nTOTAL 75.000');
        expect(result.value).toBe(75000);
    });

    it('ignores years and returns null without numeric content', () => {
        expect(parseAmount('Struk 2026\nTerima kasih').value).toBeNull();
        expect(parseAmount('').value).toBeNull();
    });

    it('ignores TOTAL DISKON / HEMAT / POTONGAN / ITEM / QTY / KEMBALI lines', () => {
        const receipt = [
            'INDOMARET',
            'TOTAL ITEM 4',
            'TOTAL QTY 5',
            'TOTAL DISKON 5.000',
            'TOTAL HEMAT 5.000',
            'TOTAL POTONGAN 5.000',
            'TOTAL BAYAR 42.500',
            'TUNAI 50.000',
            'KEMBALI 7.500',
            'KEMBALIAN 7.500',
        ].join('\n');
        expect(parseAmount(receipt).value).toBe(42500);
    });

    it('prefers HARGA JUAL over TUNAI / CASH on Indomaret receipts', () => {
        const indomaret = [
            'INDOMARET',
            'AQUA 600ML 4.000',
            'ROTI COKLAT 14.500',
            'HARGA JUAL 18.500',
            'TUNAI 50.000',
            'KEMBALI 31.500',
        ].join('\n');
        expect(parseAmount(indomaret).value).toBe(18500);
    });

    it('accepts valid Rp 2.000–2.100 parking receipt amounts', () => {
        expect(parseAmount('PARKIR MOTOR\nTOTAL 2.000').value).toBe(2000);
        expect(parseAmount('PARKIR\nRp 2.000').value).toBe(2000);
        expect(parseAmount('TOTAL Rp 2.100').value).toBe(2100);
    });
});

describe('parseDate', () => {
    it('parses DD/MM/YYYY with keyword boost', () => {
        const result = parseDate('Tanggal: 25/10/2026', NOW);
        expect(result.value).toBe(localDate(2026, 10, 25));
        expect(result.confidence).toBeGreaterThan(0.9);
    });

    it('parses DD-MM-YYYY', () => {
        expect(parseDate('25-10-2026', NOW).value).toBe(localDate(2026, 10, 25));
    });

    it('parses Indonesian month names', () => {
        expect(parseDate('25 Okt 2026', NOW).value).toBe(localDate(2026, 10, 25));
        expect(parseDate('25 Oktober 2026', NOW).value).toBe(localDate(2026, 10, 25));
    });

    it('parses ISO dates', () => {
        expect(parseDate('2026-10-25', NOW).value).toBe(localDate(2026, 10, 25));
    });

    it('handles US ordering when the second component cannot be a month', () => {
        expect(parseDate('10/25/2026', NOW).value).toBe(localDate(2026, 10, 25));
    });

    it('prefers day-first for ambiguous dates', () => {
        expect(parseDate('05/10/2026', NOW).value).toBe(localDate(2026, 10, 5));
    });

    it('rejects invalid or future dates', () => {
        expect(parseDate('31/02/2026', NOW).value).toBeNull();
        expect(parseDate('25/10/2027', NOW).value).toBeNull();
    });

    it('returns null when no date is present', () => {
        const result = parseDate('TOTAL Rp 25.000', NOW);
        expect(result.value).toBeNull();
        expect(result.confidence).toBe(0);
    });

    it('prefers a line with the date keyword', () => {
        const result = parseDate('Cetak 24/10/2026\nTanggal 25/10/2026', NOW);
        expect(result.value).toBe(localDate(2026, 10, 25));
    });

    it('does not parse dotted timestamps like 12.04.26 or 14.30 as dates', () => {
        expect(parseDate('12.04.26', NOW).value).toBeNull();
        expect(parseDate('Jam 14.30 WIB', NOW).value).toBeNull();
        expect(parseDate('12.04.26 25/10/2026', NOW).value).toBe(localDate(2026, 10, 25));
        expect(parseDate('25/10/2026 12.04.26', NOW).value).toBe(localDate(2026, 10, 25));
    });
});

describe('parseMerchant', () => {
    it('takes the first meaningful line and title-cases it', () => {
        const result = parseMerchant("INDOMARET\nJl. Sudirman No. 1\nTotal Rp 25.000");
        expect(result.value).toBe('Indomaret');
        expect(result.confidence).toBeGreaterThan(0.9);
    });

    it('skips header/noise lines', () => {
        const result = parseMerchant('STRUK PEMBELIAN\nTanggal : 25/10/2026\nKOPI KENANGAN\nTotal 25.000');
        expect(result.value).toBe('Kopi Kenangan');
    });

    it('skips numeric-only lines and stops at item area', () => {
        const result = parseMerchant('12345\nKopi Susu\n25.000');
        expect(result.value).toBe('Kopi Susu');
    });

    it('returns null when only noise/numeric lines exist', () => {
        expect(parseMerchant('12345\n67890').value).toBeNull();
        expect(parseMerchant('').value).toBeNull();
    });
});

describe('extractReceiptData', () => {
    const receipt = [
        'INDOMARET',
        'Jl. Sudirman No. 1',
        'Tanggal: 25/10/2026',
        'Total Rp 125.000',
    ].join('\n');

    it('extracts amount, date, merchant, and category together', () => {
        const result = extractReceiptData(receipt, 91, { now: NOW });

        expect(result.amount).toBe(125000);
        expect(result.date).toBe(localDate(2026, 10, 25));
        expect(result.merchant).toBe('Indomaret');
        expect(result.suggestedCategory).toBe('shopping');
        expect(result.amountConfidence).toBeGreaterThan(90);
        expect(result.overallConfidence).toBeGreaterThan(70);
        expect(result.rawText).toContain('INDOMARET');
    });

    it('maps the suggestion to a real user category id', () => {
        const result = extractReceiptData(receipt, 90, {
            now: NOW,
            categories: [{ id: 'uuid-belanja', name: 'Belanja', type: 'expense' }],
        });

        expect(result.suggestedCategory).toBe('uuid-belanja');
    });

    it('returns empty fields and low confidence for unreadable text', () => {
        const result = extractReceiptData('', 0, { now: NOW });

        expect(result.amount).toBeNull();
        expect(result.date).toBeNull();
        expect(result.merchant).toBeNull();
        expect(result.suggestedCategory).toBeNull();
        expect(result.overallConfidence).toBe(0);
    });

    it('caps overall confidence by raw OCR confidence', () => {
        const result = extractReceiptData(receipt, 40, { now: NOW });
        expect(result.overallConfidence).toBeLessThanOrEqual(45);
    });
});

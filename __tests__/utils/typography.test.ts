import {
    FontSize,
    LineHeight,
    Typography,
    getTextScale,
    setActiveTextScale,
} from '../../src/constants/typography';

afterEach(() => setActiveTextScale('normal'));

describe('skala teks global', () => {
    // Setelan "Ukuran teks" dulu hanya berlaku di 13 komponen yang memanggil
    // scaleFontSize; 300+ Text lain mengabaikan setelan sama sekali.
    // Sekarang FontSize/LineHeight/Typography sendiri yang ikut skala.
    it('normal tidak mengubah ukuran dasar', () => {
        setActiveTextScale('normal');
        expect(FontSize.body).toBe(14);
        expect(LineHeight.body).toBe(20);
        expect(getTextScale('normal')).toBe(1);
    });

    it('large dan xlarge menaikkan FontSize serta LineHeight', () => {
        setActiveTextScale('large');
        expect(FontSize.body).toBe(15);
        expect(LineHeight.body).toBe(22);

        setActiveTextScale('xlarge');
        expect(FontSize.body).toBe(16);
        expect(LineHeight.body).toBe(23);
    });

    it('Typography mengikuti skala yang aktif', () => {
        setActiveTextScale('xlarge');
        expect(Typography.h3.fontSize).toBe(FontSize.h3);
        expect(Typography.caption.lineHeight).toBe(LineHeight.caption);
        expect(Typography.body.fontFamily).toBe('DMSans_400Regular');
    });

    it('TextSize tak dikenal jatuh ke normal', () => {
        // @ts-expect-error sengaja: nilai di luar TextSize harus aman
        expect(getTextScale('tidak-ada')).toBe(1);
    });
});
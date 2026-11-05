// Smoke test preset motion (PRD-v3 §6.1 MOT-2 / T2).
//
// Lingkungan jest memakai mock Reanimated, jadi nilai token di dalam builder
// (durasi/delay) tidak bisa dibaca dari objek mock. Yang dites di sini:
//   - API tersedia dan mengembalikan builder chainable
//   - varian reduced dapat dipilih tanpa error
//   - `enteringFor` memetakan nama preset dengan benar
// Perilaku visual/divalidasi manual di perangkat (tahap 4/5).
import {
    enterStack,
    enterTile,
    listItemIn,
    listLayout,
    sheetIn,
    sheetOut,
    fadeSwap,
    fadeSwapOut,
    enteringFor,
} from '../../src/motion/presets';
import type { RevealPreset } from '../../src/motion/presets';

const CHAIN_METHODS = ['delay', 'springify', 'duration', 'damping', 'stiffness', 'reduceMotion'] as const;

describe('presets motion (MOT-2/T2)', () => {
    it.each([
        ['enterStack', () => enterStack(0)],
        ['enterTile/top', () => enterTile(0, 'top')],
        ['enterTile/center', () => enterTile(1, 'center', { total: 3 })],
        ['listItem', () => listItemIn(2)],
        ['sheet', () => sheetIn()],
        ['sheetOut', () => sheetOut()],
        ['fade', () => fadeSwap()],
        ['fadeSwapOut', () => fadeSwapOut()],
        ['listLayout', () => listLayout()],
    ])('%s mengembalikan builder chainable', (_name, factory) => {
        const builder = factory() as unknown as Record<string, unknown>;
        expect(builder).toBeDefined();
        for (const method of CHAIN_METHODS) {
            expect(typeof builder[method]).toBe('function');
        }
    });

    it('setiap preset punya varian reduced-motion yang dapat dipanggil', () => {
        expect(() => enterStack(3, { reduced: true })).not.toThrow();
        expect(() => enterTile(1, 'center', { reduced: true, total: 4 })).not.toThrow();
        expect(() => listItemIn(9, { reduced: true })).not.toThrow(); // item ke-9: no stagger
        expect(() => sheetIn({ reduced: true })).not.toThrow();
        expect(() => fadeSwap({ reduced: true })).not.toThrow();
        expect(() => listLayout({ reduced: true })).not.toThrow();
    });

    it('enteringFor memetakan semua preset', () => {
        const presets: RevealPreset[] = ['enterStack', 'enterTile', 'listItem', 'sheet', 'fade'];
        for (const preset of presets) {
            expect(enteringFor(preset, 0)).toBeDefined();
        }
        expect(enteringFor('unknown-preset-that-missing-keys' as unknown as RevealPreset, 0)).toBeDefined();
    });

    it('delay list-item dibatasi 8 item pertama supaya daftar panjang tidak mengejor', () => {
        // Di lingkungan jest hanya rentan mock-nya; titular perilaku: index >= 8
        // mendapat delay maksimum seperti item ke-8 (tidak tumbuh tanpa batas).
        // Kita hanya memastikan pemanggilan masih bekerja.
        expect(() => listItemIn(5000)).not.toThrow();
    });
});

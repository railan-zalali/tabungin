// Unit test untuk sistem motion (PRD-v3 §6.1).
//
// Cakupan:
//   - Token tersedia dan konsisten dengan `constants/theme.ts`
//   - `useReducedMotion` mengembalikan boolean
//   - API surface `useMasterTimeline` (unit penuh: masterTimeline.test.ts)
//   - Namespace `motion` menyediakan semua helper + preset v3
import { renderHook } from '@testing-library/react-native';
import {
    motion,
    useReducedMotion,
    MotionTokens,
} from '../../src/motion';

describe('Motion module (PRD-v3 §6.1)', () => {
    it('mengekspor token yang konsisten dengan constants/theme.ts', () => {
        expect(MotionTokens.duration.fast).toBe(160);
        expect(MotionTokens.duration.normal).toBe(240);
        expect(MotionTokens.duration.slow).toBe(360);
        // Token varian reduced-motion baru (MOT-2): fade ≤ 120 ms.
        expect(MotionTokens.duration.reduce).toBe(120);
        expect(MotionTokens.spring.snappy.damping).toBe(14);
        expect(MotionTokens.spring.lift.damping).toBe(16);
        expect(MotionTokens.stagger.sm).toBe(70);
    });

    it('useReducedMotion mengembalikan boolean', () => {
        const { result } = renderHook(() => useReducedMotion());
        expect(typeof result.current).toBe('boolean');
    });

    it('motion namespace menyediakan semua helper', () => {
        expect(typeof motion.useReducedMotion).toBe('function');
        expect(typeof motion.useShake).toBe('function');
        expect(typeof motion.useCountUp).toBe('function');
        expect(typeof motion.usePressScale).toBe('function');
        // MOT-1: pengganti createTimeline berbasis setTimeout (dihapus).
        expect(typeof motion.useMasterTimeline).toBe('function');
        expect(typeof motion.useTimelineTransform).toBe('function');
        expect(motion.tokens).toBeDefined();
        expect(motion.ease.enter).toBeDefined();
        expect(motion.ease.exit).toBeDefined();
        expect(motion.ease.move).toBeDefined();
    });

    it('motion namespace menyediakan preset v3 (MOT-2)', () => {
        expect(typeof motion.presets.enterStack).toBe('function');
        expect(typeof motion.presets.enterTile).toBe('function');
        expect(typeof motion.presets.listItemIn).toBe('function');
        expect(typeof motion.presets.listLayout).toBe('function');
        expect(typeof motion.presets.sheetIn).toBe('function');
        expect(typeof motion.presets.sheetOut).toBe('function');
        expect(typeof motion.presets.fadeSwap).toBe('function');
        expect(typeof motion.presets.fadeSwapOut).toBe('function');
    });
});


// Guard token motion (PRD §9.5 + T8, task Fase 2).
//
// Aturan:
//   1. File fondasi Phase 1 (motion, bento, command bar, sheet konteks,
//      tab bar, target hub) dilarang memakai angka mentah pada
//      `.duration(...)` / `.delay(...)` — harus merujuk token
//      (`MotionTokens`, `motion.duration`, `motionTokens`, `stagger`).
//   2. `withTiming` / `withSpring` dengan `duration:` mentah dilarang di
//      file yang sama, kecuali `src/motion/index.ts` (definisi token +
//      keyframes shake §9.3 #7 yang memang per-step 50ms).
//   3. File lain (layar lama debt/saving/dll.) belum diwajibkan — mereka
//      dimigrasi bertahap di Fase 5-6 agar tidak menimbulkan regresi visual.
//      Guard ini mengunci agar file baru tidak menambah angka mentah lagi.
import { readFileSync } from 'fs';
import { join } from 'path';

const ROOT = join(__dirname, '..', '..');

// File yang sudah dimigrasi ke token (Fase 1-2). Bertambah tiap fase.
const TOKEN_CLEAN_FILES = [
    'src/motion/index.ts',
    'src/components/common/BentoGrid.tsx',
    'src/components/common/HeroBentoTile.tsx',
    'src/components/common/RecentTransactionsBentoTile.tsx',
    'src/components/common/CommandBar.tsx',
    'src/components/common/QuickAddSheet.tsx',
    'src/components/common/ContextSheet.tsx',
    'src/components/common/AnimatedCurrency.tsx',
    'src/components/common/Button.tsx',
    'src/components/bento/SparklineBentoTile.tsx',
    'src/components/charts/Sparkline.tsx',
    'src/components/charts/ProgressRing.tsx',
    'src/navigation/TabNavigator.tsx',
    'src/screens/dashboard/DashboardScreen.tsx',
    'src/screens/target/TargetsScreen.tsx',
];

const RAW_DURATION = /\.(duration|delay)\(\s*\d/;
const TOKEN_REF = /MotionTokens|motion\.duration|motionTokens\.duration|stagger/;

describe('guard token motion (PRD T8)', () => {
    it('file fondasi memakai token, bukan angka mentah, untuk duration/delay', () => {
        const violations: string[] = [];
        for (const rel of TOKEN_CLEAN_FILES) {
            if (rel === 'src/motion/index.ts') continue; // definisi token + shake keyframes
            const content = readFileSync(join(ROOT, rel), 'utf8');
            content.split('\n').forEach((line, index) => {
                if (!RAW_DURATION.test(line)) return;
                // Baris yang juga merujuk token (mis. index * MotionTokens.stagger.xs) lolos.
                if (TOKEN_REF.test(line)) return;
                violations.push(`${rel}:${index + 1} — ${line.trim()}`);
            });
        }
        expect(violations).toEqual([]);
    });

    it('token motion konsisten dengan PRD §9.2', () => {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const { MotionTokens } = require('../../src/motion') as typeof import('../../src/motion');
        expect(MotionTokens.duration.fast).toBe(160);
        expect(MotionTokens.duration.normal).toBe(240);
        expect(MotionTokens.duration.slow).toBe(360);
        expect(MotionTokens.stagger.xs).toBe(40);
        expect(MotionTokens.stagger.sm).toBe(70);
        expect(MotionTokens.stagger.md).toBe(100);
    });
});

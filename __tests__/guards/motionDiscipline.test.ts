// Guard disiplin motion (PRD-v3 §9.1 T7, MOT-8, Lampiran B).
//
// Menegakkan tiga disiplin dari gsap-skills di seluruh layer UI:
//   R1 `delay-literal`     — dilarang `.delay(<angka>)` di luar `src/motion/`
//   R2 `withDelay-literal` — dilarang `withDelay(<angka>, …)` di luar `src/motion/`
//   R3 `springify`         — dilarang `.springify()` mentah (harus lewat preset
//                            di `src/motion/presets.ts`)
//   R4 `withRepeat`        — berkas yang memakai animasi tak-terbatas WAJIB
//                            merujuk reduced-motion (`useReducedMotion`/`ReduceMotion`)
//   R5 `raw-entering`      — `entering=`/`layout=` wajib lewat <Reveal>/<RevealGroup>
//                            atau preset motion (import dari `motion`)
//   R6 `layout-prop`       — di dalam `useAnimatedStyle` tidak boleh menganimasikan
//                            properti layout (width/height/top/left/margin/padding/gap)
//
// MODE GUARD: 'fail' (PRD-v3 §10 Fase 4 — "guard T7 menjadi fail").
// Fase 1–3 berjalan mode warn dengan LEDGER WARISAN utang-tahun-lama
// (`.delay(literal)` + `.springify()` mentah 22/32 di 16 berkas). Seluruh
// utang itu selesai dimigrasi ke <Reveal>/preset di Fase 4, jadi ledger
// kini KOSONG dan mode naik ke fail (target G1: 0 `.delay(literal)` dan
// 0 `.springify()` mentah di src/screens & src/components).
type GuardMode = 'warn' | 'fail';
import { readdirSync, readFileSync, statSync } from 'fs';
import { join, relative, sep } from 'path';

const GUARD_MODE = 'fail' as GuardMode;

const ROOT = join(__dirname, '..', '..');
const SCAN_DIRS = ['src/components', 'src/screens', 'src/hooks'];
const EXTENSIONS = ['.ts', '.tsx'];

// Ledger utang warisan SUDAH DIKOSONGKAN di Fase 4 — seluruh 16 berkas
// (Utang, Tabungan, Berulang, Onboarding, kartu-kartunya, QuickAddSheet,
// ContextSheet, SparklineBentoTile) kini memakai <Reveal>/<RevealGroup>
// atau preset `src/motion/presets.ts`. LARANG MENAMBAH entri baru: setiap
// animasi baru wajib lolos guard tanpa jaminan ledger (G1).
const ALLOWED_RULES: Array<{ file: string; rule: Rule }> = [];

type Rule =
    | 'delay-literal'
    | 'withDelay-literal'
    | 'springify'
    | 'withRepeat-unreduced'
    | 'raw-entering'
    | 'layout-prop';

const RULE_LABEL: Record<Rule, string> = {
    'delay-literal': 'R1 `.delay(<angka>)` literal dilarang — pakai preset/timeline motion',
    'withDelay-literal': 'R2 `withDelay(<angka>)` literal dilarang — pakai token motion',
    'springify': 'R3 `.springify()` mentah di luar `src/motion` — pakai preset dari `src/motion/presets.ts`',
    'withRepeat-unreduced': 'R4 `withRepeat` tanpa rujukan reduced-motion (`useReducedMotion`/`ReduceMotion`)',
    'raw-entering': 'R5 `entering=`/`layout=` wajib lewat <Reveal>/<RevealGroup> atau preset `src/motion`',
    'layout-prop': 'R6 `useAnimatedStyle` menganimasikan properti layout (harus transform/opacity)',
};

const PATTERNS: Array<{ rule: Rule; pattern: RegExp }> = [
    { rule: 'delay-literal', pattern: /\.delay\(\s*\d/ },
    { rule: 'withDelay-literal', pattern: /withDelay\(\s*\d/ },
    { rule: 'springify', pattern: /\.springify\s*\(/ },
];

// Berkas yang memakai `entering=`/`layout=` harus merujuk salah satu dari
// JALUR RESMI: hook useReducedMotion, config ReduceMotion, komponen Reveal*,
// atau import dari modul motion (preset).
const MOTION_REFERENCE = /useReducedMotion|ReduceMotion|Reveal\b|RevealGroup|motion\/presets|from '.*\/motion'/;
const PROPS_LAYOUT = /\b(width|height|top|left|right|bottom|margin\w*|padding\w*|gap|flexBasis|inset\w*)\s*:/;

function collectFiles(dir: string): string[] {
    const entries = readdirSync(dir);
    const files: string[] = [];
    for (const entry of entries) {
        const full = join(dir, entry);
        if (statSync(full).isDirectory()) {
            files.push(...collectFiles(full));
        } else if (EXTENSIONS.some((ext) => entry.endsWith(ext))) {
            files.push(full);
        }
    }
    return files;
}

function toPosix(path: string): string {
    return relative(ROOT, path).split(sep).join('/');
}

/** Ekstrak bodi setiap `useAnimatedStyle(() => { … })` / `(() => ({ … }))`. */
function extractAnimatedBodies(src: string): string[] {
    const bodies: string[] = [];
    const re = /useAnimatedStyle\(\s*\(\s*\)\s*(?::[^)]*)?=>\s*(\(?[\{])/g;
    let match: RegExpExecArray | null;
    while ((match = re.exec(src)) !== null) {
        // mulai dari '{' pertama setelah panah (bisa langsung '{' atau '({' ).
        let start = src.indexOf('{', match.index + match[0].length - 1);
        if (start === -1) continue;
        let depth = 0;
        let end = start;
        for (; end < src.length; end++) {
            const c = src[end];
            if (c === '{') depth++;
            else if (c === '}') {
                depth--;
                if (depth === 0) break;
            }
        }
        bodies.push(src.slice(start, end + 1));
        re.lastIndex = end; // lanjut setelah bodi
    }
    return bodies;
}

interface Violation {
    file: string;
    line: number;
    rule: Rule;
    snippet: string;
}

/** Buang komentar baris (`//`, `*`) supaya contoh kode di comment tidak dihitung pelanggaran. */
function stripCommentLines(lines: string[]): string[] {
    return lines.map((line) => {
        const t = line.trim();
        if (t.startsWith('//') || t.startsWith('*') || t.startsWith('/*')) return '';
        return line;
    });
}

function scanFile(path: string): Violation[] {
    const src = readFileSync(path, 'utf8');
    const codeOnly = stripCommentLines(src.split('\n'));
    const violations: Violation[] = [];
    const relPath = toPosix(path);

    codeOnly.forEach((line, index) => {
        for (const { rule, pattern } of PATTERNS) {
            if (pattern.test(line)) {
                violations.push({ file: relPath, line: index + 1, rule, snippet: line.trim() });
            }
        }
    });

    const hasRepeat = (/withRepeat\s*\(/).test(src);
    if (hasRepeat && !MOTION_REFERENCE.test(src)) {
        violations.push({ file: relPath, line: 0, rule: 'withRepeat-unreduced', snippet: 'withRepeat(' });
    }

    const hasRawEntering = (/entering\s*=|layout\s*=/).test(src);
    if (hasRawEntering && !MOTION_REFERENCE.test(src)) {
        violations.push({ file: relPath, line: 0, rule: 'raw-entering', snippet: 'entering=/layout=' });
    }

    // R3 springify gesek-kesan selain pola literal: sudah tercakup di PATTERNS.

    for (const body of extractAnimatedBodies(src)) {
        if (PROPS_LAYOUT.test(body)) {
            violations.push({ file: relPath, line: 0, rule: 'layout-prop', snippet: body.slice(0, 80) });
        }
    }

    return violations;
}

describe('guard disiplin motion (T7)', () => {
    let scanned = 0;

    const report: Record<string, Violation[]> = {};

    beforeAll(() => {
        for (const dir of SCAN_DIRS) {
            for (const file of collectFiles(join(ROOT, dir))) {
                scanned += 1;
                const violations = scanFile(file);
                if (violations.length > 0) report[toPosix(file)] = violations;
            }
        }
    });

    it('memindai berkas UI', () => {
        expect(scanned).toBeGreaterThan(50);
    });

    it('setiap pelanggaran yang tak tercatat jadi kegagalan baru', () => {
        const newViolations: Violation[] = [];
        const legacyViolations: Violation[] = [];

        for (const [file, violations] of Object.entries(report)) {
            for (const violation of violations) {
                const allowed = ALLOWED_RULES.some(
                    (a) => a.file === file && a.rule === violation.rule
                );
                if (allowed) legacyViolations.push(violation);
                else newViolations.push(violation);
            }
        }

        // Mode warn: ledger diprint di log agar berantai berlangsung di bawah.
        if (GUARD_MODE === 'warn' && legacyViolations.length > 0) {
            const perFile = legacyViolations
                .map((v) => `${v.file}:${v.line} — ${RULE_LABEL[v.rule]} — "${v.snippet.slice(0, 60)}"`)
                .join('\n');
            console.warn(
                `[guard-motion][warn] ${legacyViolations.length} pelanggaran warisan (tahap migrasi lampiran PRD-v3):\n${perFile}`
            );
        }

        if (GUARD_MODE === 'fail') {
            expect(legacyViolations).toEqual([]);
        }

        if (newViolations.length > 0) {
            const perFile = newViolations
                .map((v) => `${v.file}:${v.line} — ${RULE_LABEL[v.rule]} — "${v.snippet.slice(0, 60)}"`)
                .join('\n');
            throw new Error(
                `Pelanggaran guard motion T7 (baru):\n${perFile}\n` +
                'Wajib melalui <Reveal>/<RevealGroup>, preset `src/motion/presets.ts`, atau useMasterTimeline.'
            );
        }

        expect(newViolations).toEqual([]);
    });

    it('setiap entri ledger masih relevan (tidak ada entri fosil)', () => {
        for (const rule of ALLOWED_RULES) {
            const still = (report[rule.file] ?? []).some((v) => v.rule === rule.rule);
            expect({
                file: rule.file,
                rule: rule.rule,
                stillRelevant: still,
            }).toEqual({ file: rule.file, rule: rule.rule, stillRelevant: true });
        }
    });
});

// Guard anti require-cycle store (regresi warning Metro Android Okt 2026).
//
// Aturan: `useProfileStore` tidak boleh mengimpor statis store lain —
// koordinasi reload lewat `dependentReloaders.ts` (leaf, tanpa impor store).
// Arah impor yang diizinkan hanya satu arah: stores → useProfileStore
// (baca activeProfileId) dan * → dependentReloaders.
import { readFileSync } from 'fs';
import { join } from 'path';

const ROOT = join(__dirname, '..', '..');

// Impor modul store lain dari file-file ini = siklus.
const STORE_IMPORT = /from\s+['"]\.\/use\w+Store['"]/;

describe('guard store cycles', () => {
    it('useProfileStore tidak mengimpor statis store lain', () => {
        const content = readFileSync(join(ROOT, 'src/store/useProfileStore.ts'), 'utf8');
        const violations = content
            .split('\n')
            .map((line) => line.trim())
            .filter((line) => line.startsWith('import ') && STORE_IMPORT.test(line));
        expect(violations).toEqual([]);
    });

    it('dependentReloaders adalah leaf (tidak mengimpor store)', () => {
        const content = readFileSync(join(ROOT, 'src/store/dependentReloaders.ts'), 'utf8');
        expect(STORE_IMPORT.test(content)).toBe(false);
        expect(content).toContain('registerDependentReloader');
        expect(content).toContain('reloadDependentStores');
    });
});

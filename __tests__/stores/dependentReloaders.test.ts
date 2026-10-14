// Kontrak registry reload dependen-profil.
//
// Setiap store dependen wajib terdaftar — kalau tidak, ganti profil diam-diam
// melewatkan reload (regresi senyap). Test ini mengimpor ketiga store (seperti
// yang terjadi saat aplikasi start) lalu memastikan key-nya ada.
import { getRegisteredReloaderKeys } from '../../src/store/dependentReloaders';
import '../../src/store/useWalletStore';
import '../../src/store/useTransactionStore';
import '../../src/store/useSavingStore';

describe('dependentReloaders', () => {
    it('mendaftarkan reload wallet, transaksi, dan saving', () => {
        const keys = getRegisteredReloaderKeys();
        expect(keys).toContain('wallets');
        expect(keys).toContain('transactions');
        expect(keys).toContain('savings');
    });
});

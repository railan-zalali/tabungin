// Registry reload store dependen-profil (anti require-cycle).
//
// Masalah (Okt 2026, warning Metro di Android bundle):
//   useProfileStore ↔ useWalletStore / useTransactionStore / useSavingStore
//   saling mengimpor statis — diizinkan Metro tapi bisa menghasilkan nilai
//   yang belum terinisialisasi.
//
// Solusi: dependensi dibalik. Modul ini adalah leaf (tidak mengimpor store
// apapun). Store dependen (wallet, transaksi, saving) MENDAFTARKAN fungsi
// reload-nya di scope modul; useProfileStore hanya memanggil registry ini.
// Arah impor menjadi satu arah: stores → registry, profile → registry.
// Tidak ada lagi siklus, perilaku switchProfile/addProfile tidak berubah.
type Reloader = () => Promise<unknown>;

const reloaders = new Map<string, Reloader>();

/**
 * Daftarkan (atau ganti, bila key sama — aman untuk Fast Refresh di dev)
 * fungsi reload satu store dependen.
 */
export function registerDependentReloader(key: string, reloader: Reloader): void {
    reloaders.set(key, reloader);
}

/**
 * Jalankan semua reload terdaftar secara paralel. Satu reload yang gagal
 * tidak menggagalkan yang lain; error dicatat seperti sebelumnya.
 *
 * Normalisasi lewat `Promise.resolve().then(...)` — setara semantik
 * `Promise.all` lama: nilai non-promise (termasuk `undefined`) diterima
 * sebagai sukses, throw sinkron menjadi rejection yang tercatat.
 */
export async function reloadDependentStores(): Promise<void> {
    const results = await Promise.allSettled(
        Array.from(reloaders.entries()).map(([key, reloader]) =>
            Promise.resolve()
                .then(() => reloader())
                .catch((error) => {
                    console.error(`Failed to reload dependent store "${key}":`, error);
                    throw error;
                })
        )
    );
    const failed = results.filter((r) => r.status === 'rejected');
    if (failed.length > 0) {
        console.error(`Failed to reload ${failed.length} dependent store(s) after profile switch.`);
    }
}

/** Introspeksi untuk test. */
export function getRegisteredReloaderKeys(): string[] {
    return Array.from(reloaders.keys());
}

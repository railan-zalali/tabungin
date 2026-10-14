/**
 * Konfigurasi Metro Tabungin.
 *
 * Satu tujuan: memangkas bundle (P3-04 / §6.2 roadmap).
 *
 * `@expo/vector-icons` mengekspor 19 set ikon dari satu barrel, jadi Metro
 * ikut menyeret seluruh font ikonnya — 3,9 MB hanya untuk satu set yang
 * benar-benar dipakai. Modul dialihkan ke `src/lib/vectorIcons.ts` yang hanya
 * mengekspor MaterialCommunityIcons.
 *
 * Catatan chaining: sesuai dokumentasi Metro, resolver kustom wajib
 * mengembalikan `context.resolveRequest(...)` untuk modul yang tidak
 * disentuhnya — di situ letak resolver bawaan (dan resolver milik Expo).
 */
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

const VECTOR_ICONS_SHIM = path.resolve(__dirname, 'src/lib/vectorIcons.ts');

// Web (Q1 §15): worker expo-sqlite mengimpor `./wa-sqlite/wa-sqlite.wasm`.
// Metro tidak mengenal `.wasm` secara default → daftarkan sebagai aset agar
// import tersebut menjadi URI yang bisa di-fetch worker.
if (!config.resolver.assetExts.includes('wasm')) {
    config.resolver.assetExts.push('wasm');
}

config.resolver.resolveRequest = (context, moduleName, platform) => {
    if (moduleName === '@expo/vector-icons') {
        return { type: 'sourceFile', filePath: VECTOR_ICONS_SHIM };
    }

    // Web (Q1 §15): zustand punya kondisi `react-native` → CJS, tetapi di
    // platform web Metro memilih build ESM yang memakai `import.meta.env`
    // (middleware devtools) → `SyntaxError: Cannot use 'import.meta' outside
    // a module` di browser. Paksa file CJS yang bersih saat platform web.
    if (platform === 'web' && (moduleName === 'zustand' || moduleName === 'zustand/middleware')) {
        const file = moduleName === 'zustand' ? 'index.js' : 'middleware.js';
        return {
            type: 'sourceFile',
            filePath: path.resolve(__dirname, 'node_modules/zustand', file),
        };
    }

    return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;

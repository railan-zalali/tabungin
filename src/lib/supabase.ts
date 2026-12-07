import { AppState, Platform } from "react-native";
import "react-native-url-polyfill/auto";
import "react-native-get-random-values";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { createClient } from "@supabase/supabase-js";

const PLACEHOLDER_SUPABASE_URL = "https://placeholder.supabase.co";
const PLACEHOLDER_SUPABASE_ANON_KEY = "placeholder_anon_key";

// Batas aman di bawah 2048 byte limit iOS Keychain & Android Keystore
// (termasuk headroom karakter UTF-8 multi-byte pada metadata user).
const SECURE_CHUNK_SIZE = 1500;

const rawSupabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim() ?? "";
const rawSupabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim() ?? "";

const hasPlaceholderUrl =
  rawSupabaseUrl.length === 0 ||
  rawSupabaseUrl === PLACEHOLDER_SUPABASE_URL ||
  rawSupabaseUrl.includes("placeholder.supabase.co");
const hasPlaceholderAnonKey =
  rawSupabaseAnonKey.length === 0 ||
  rawSupabaseAnonKey === PLACEHOLDER_SUPABASE_ANON_KEY ||
  rawSupabaseAnonKey.includes("placeholder_anon_key");

export const isSupabaseConfigured =
  /^https?:\/\/.+/i.test(rawSupabaseUrl) && !hasPlaceholderUrl && !hasPlaceholderAnonKey;

const supabaseUrl = isSupabaseConfigured ? rawSupabaseUrl : PLACEHOLDER_SUPABASE_URL;
const supabaseAnonKey = isSupabaseConfigured ? rawSupabaseAnonKey : PLACEHOLDER_SUPABASE_ANON_KEY;

let hasWarnedAboutSupabaseConfig = false;

export function getSupabaseUnavailableMessage(feature: string = "Fitur online"): string {
  return `${feature} belum aktif karena EXPO_PUBLIC_SUPABASE_URL dan EXPO_PUBLIC_SUPABASE_ANON_KEY belum diisi.`;
}

export function warnIfSupabaseUnavailable(context?: string): void {
  if (isSupabaseConfigured || hasWarnedAboutSupabaseConfig) {
    return;
  }

  hasWarnedAboutSupabaseConfig = true;
  const suffix = context ? ` (${context})` : "";
  console.warn(
    `[Supabase] ${getSupabaseUnavailableMessage()} Tambahkan kedua env tersebut di file .env lalu restart Expo${suffix}.`,
  );
}

export function isSupabaseNetworkError(error: unknown): boolean {
  const message =
    typeof error === "object" && error !== null && "message" in error
      ? String((error as { message?: unknown }).message ?? "")
      : String(error ?? "");

  return message.includes("Network request failed") || message.includes("Failed to fetch");
}

function canUseSecureStore(): boolean {
  return (
    Platform.OS !== "web" &&
    typeof SecureStore?.getItemAsync === "function" &&
    typeof SecureStore?.setItemAsync === "function" &&
    typeof SecureStore?.deleteItemAsync === "function"
  );
}

function sanitizeSecureKey(key: string): string {
  return key.replace(/[^a-zA-Z0-9._-]/g, "_");
}

async function readChunkCount(metaKey: string): Promise<number> {
  const raw = await SecureStore.getItemAsync(metaKey);
  if (!raw) return 0;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

async function deleteChunkRange(safeKey: string, fromIndex: number, count: number): Promise<void> {
  for (let i = fromIndex; i < count; i += 1) {
    await SecureStore.deleteItemAsync(`${safeKey}__chunk_${i}`).catch(() => undefined);
  }
}

/**
 * Adapter storage Supabase Auth berbasis `expo-secure-store` (P0-SEC-02).
 * - Memecah payload > 1500 karakter menjadi chunk aman di iOS Keychain / Android Keystore.
 * - Migrasi satu kali otomatis dari `AsyncStorage` lama bila SecureStore kosong
 *   supaya pengguna yang sudah login tidak tiba-tiba logout saat upgrade.
 * - Fallback aman ke `AsyncStorage` di lingkungan non-native/web.
 */
export const secureSupabaseStorage = {
  async getItem(key: string): Promise<string | null> {
    if (!canUseSecureStore()) {
      return AsyncStorage.getItem(key);
    }

    const safeKey = sanitizeSecureKey(key);
    const metaKey = `${safeKey}__chunks`;

    try {
      const chunkCount = await readChunkCount(metaKey);
      if (chunkCount > 0) {
        const parts: string[] = [];
        for (let i = 0; i < chunkCount; i += 1) {
          const part = await SecureStore.getItemAsync(`${safeKey}__chunk_${i}`);
          if (part === null) return null;
          parts.push(part);
        }
        return parts.join("");
      }

      const direct = await SecureStore.getItemAsync(safeKey);
      if (direct !== null) {
        return direct;
      }

      // Migrasi satu kali dari sesi plaintext AsyncStorage lama.
      const legacyValue = await AsyncStorage.getItem(key);
      if (legacyValue !== null) {
        await secureSupabaseStorage.setItem(key, legacyValue);
        return legacyValue;
      }

      return null;
    } catch {
      return AsyncStorage.getItem(key);
    }
  },

  async setItem(key: string, value: string): Promise<void> {
    if (!canUseSecureStore()) {
      await AsyncStorage.setItem(key, value);
      return;
    }

    const safeKey = sanitizeSecureKey(key);
    const metaKey = `${safeKey}__chunks`;

    try {
      const previousCount = await readChunkCount(metaKey);

      if (value.length <= SECURE_CHUNK_SIZE) {
        await SecureStore.setItemAsync(safeKey, value);
        if (previousCount > 0) {
          await deleteChunkRange(safeKey, 0, previousCount);
          await SecureStore.deleteItemAsync(metaKey).catch(() => undefined);
        }
      } else {
        const chunks: string[] = [];
        for (let offset = 0; offset < value.length; offset += SECURE_CHUNK_SIZE) {
          chunks.push(value.slice(offset, offset + SECURE_CHUNK_SIZE));
        }
        for (let i = 0; i < chunks.length; i += 1) {
          await SecureStore.setItemAsync(`${safeKey}__chunk_${i}`, chunks[i]);
        }
        await SecureStore.setItemAsync(metaKey, String(chunks.length));
        await SecureStore.deleteItemAsync(safeKey).catch(() => undefined);
        if (previousCount > chunks.length) {
          await deleteChunkRange(safeKey, chunks.length, previousCount);
        }
      }

      // Hapus salinan plaintext lama di AsyncStorage jika ada.
      await AsyncStorage.removeItem(key).catch(() => undefined);
    } catch {
      await AsyncStorage.setItem(key, value);
    }
  },

  async removeItem(key: string): Promise<void> {
    if (canUseSecureStore()) {
      const safeKey = sanitizeSecureKey(key);
      const metaKey = `${safeKey}__chunks`;
      try {
        const chunkCount = await readChunkCount(metaKey);
        if (chunkCount > 0) {
          await deleteChunkRange(safeKey, 0, chunkCount);
          await SecureStore.deleteItemAsync(metaKey).catch(() => undefined);
        }
        await SecureStore.deleteItemAsync(safeKey).catch(() => undefined);
      } catch {
        // lanjutkan pembersihan AsyncStorage
      }
    }

    await AsyncStorage.removeItem(key).catch(() => undefined);
  },
};

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage: secureSupabaseStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

if (isSupabaseConfigured) {
  AppState.addEventListener("change", (state) => {
    if (state === "active") {
      supabase.auth.startAutoRefresh();
    } else {
      supabase.auth.stopAutoRefresh();
    }
  });
} else {
  warnIfSupabaseUnavailable("startup");
}

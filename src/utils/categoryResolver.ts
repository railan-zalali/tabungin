import {
  ALL_CATEGORIES,
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  type CategoryItem,
} from '../constants/categories';
import type { CategoryType, TransactionCategory } from '../database/categoryQueries';
import { resolveMaterialIcon } from './materialIcon';

export type CustomCategory = Pick<TransactionCategory, 'id' | 'name' | 'type'>;

const LEGACY_CATEGORY_ALIASES: Record<string, string> = {
  pemasukan: 'other_income',
  pengeluaran: 'other_expense',
  bonus: 'gift',
  thr: 'gift',
  hadiah: 'gift',
  makan: 'food',
  makanan: 'food',
  'makan dan minum': 'food',
  'makan & minum': 'food',
  transportasi: 'transport',
  belanja: 'shopping',
  hiburan: 'entertainment',
  kesehatan: 'health',
  pendidikan: 'education',
  tagihan: 'bills',
  gaji: 'salary',
  freelance: 'freelance',
  bisnis: 'business',
  investasi: 'investment',
};

function matchesType(
  categoryType: CategoryType,
  requestedType?: 'income' | 'expense',
): boolean {
  if (!requestedType) return true;
  return categoryType === requestedType || categoryType === 'both';
}

function findMatchingCustomByName(
  name: string,
  customCategories: CustomCategory[],
  type?: 'income' | 'expense',
): CustomCategory | undefined {
  const normalizedName = name.trim().toLowerCase();
  if (!normalizedName) return undefined;

  return (
    customCategories.find(
      (category) =>
        matchesType(category.type, type)
        && category.name.trim().toLowerCase() === normalizedName,
    )
    ?? customCategories.find(
      (category) => category.name.trim().toLowerCase() === normalizedName,
    )
  );
}

/**
 * Normalisasi input kategori (slug Inggris legacy, nama tampilan Indonesia,
 * alias command bar seperti "Pemasukan"/"Bonus", atau UUID/nama kategori kustom)
 * menjadi satu ID kanonis yang konsisten.
 */
export function normalizeCategoryId(
  raw: string,
  customCategories: CustomCategory[] = [],
  type?: 'income' | 'expense',
): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) {
    if (type === 'income') return 'other_income';
    if (type === 'expense') return 'other_expense';
    return '';
  }

  const lower = trimmed.toLowerCase();

  // 1. Cocok langsung dengan ID kategori kustom/DB.
  const customById =
    customCategories.find(
      (category) => matchesType(category.type, type) && category.id === trimmed,
    )
    ?? customCategories.find((category) => category.id === trimmed);
  if (customById) return customById.id;

  // 2. Cocok langsung dengan nama kategori kustom/DB (case-insensitive).
  const customByName = findMatchingCustomByName(trimmed, customCategories, type);
  if (customByName) return customByName.id;

  // 3. Cocok dengan ID kategori bawaan (ALL_CATEGORIES).
  const defaultById =
    ALL_CATEGORIES.find(
      (category) =>
        matchesType(category.type, type) && category.id.toLowerCase() === lower,
    )
    ?? ALL_CATEGORIES.find((category) => category.id.toLowerCase() === lower);
  if (defaultById) {
    const mappedCustom = findMatchingCustomByName(
      defaultById.name,
      customCategories,
      type ?? (defaultById.type === 'both' ? undefined : defaultById.type),
    );
    return mappedCustom?.id ?? defaultById.id;
  }

  // 4. Cocok dengan nama tampilan bawaan (utamakan tipe untuk disambiguasi "Lainnya").
  const defaultByName =
    ALL_CATEGORIES.find(
      (category) =>
        matchesType(category.type, type)
        && category.name.trim().toLowerCase() === lower,
    )
    ?? ALL_CATEGORIES.find(
      (category) => category.name.trim().toLowerCase() === lower,
    );
  if (defaultByName) {
    const mappedCustom = findMatchingCustomByName(
      defaultByName.name,
      customCategories,
      type ?? (defaultByName.type === 'both' ? undefined : defaultByName.type),
    );
    return mappedCustom?.id ?? defaultByName.id;
  }

  // 5. Alias legacy / command bar ("Pemasukan", "Bonus", "Other", dll.).
  const aliasId =
    lower === 'other'
      ? (type === 'income' ? 'other_income' : 'other_expense')
      : LEGACY_CATEGORY_ALIASES[lower];
  if (aliasId) {
    const aliasDefault = ALL_CATEGORIES.find((category) => category.id === aliasId);
    if (aliasDefault) {
      const mappedCustom = findMatchingCustomByName(
        aliasDefault.name,
        customCategories,
        type ?? (aliasDefault.type === 'both' ? undefined : aliasDefault.type),
      );
      return mappedCustom?.id ?? aliasDefault.id;
    }
    return aliasId;
  }

  return trimmed;
}

export interface ResolvedCategory {
  id: string;
  name: string;
  icon: string;
  color: string;
  type: CategoryType;
  is_default?: boolean;
}

function normalizeStoredCategory(category: TransactionCategory): ResolvedCategory {
  return {
    id: category.id,
    name: category.name,
    icon: resolveMaterialIcon(category.icon),
    color: category.color,
    type: category.type,
    is_default: category.is_default,
  };
}

function normalizeLegacyCategory(category: CategoryItem): ResolvedCategory {
  return {
    ...category,
    icon: resolveMaterialIcon(category.icon),
    is_default: true,
  };
}

export function resolveCategoriesForType(
  type: 'income' | 'expense',
  storedCategories: TransactionCategory[] = [],
): ResolvedCategory[] {
  const fallbackCategories = (type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES)
    .map(normalizeLegacyCategory);

  const mergedCategories = [...fallbackCategories];
  const availableStoredCategories = storedCategories
    .filter((category) => category.type === type || category.type === 'both')
    .map(normalizeStoredCategory);

  for (const category of availableStoredCategories) {
    const existingIndex = mergedCategories.findIndex((currentCategory) =>
      currentCategory.id === category.id
      || (
        currentCategory.type === category.type
        && currentCategory.name.trim().toLowerCase() === category.name.trim().toLowerCase()
      ),
    );

    if (existingIndex >= 0) {
      mergedCategories[existingIndex] = category;
    } else {
      mergedCategories.push(category);
    }
  }

  return mergedCategories.sort((left, right) => {
    if (Boolean(left.is_default) !== Boolean(right.is_default)) {
      return left.is_default ? -1 : 1;
    }

    return left.name.localeCompare(right.name, 'id');
  });
}

export function resolveCategoryByKey(
  key: string,
  storedCategories: TransactionCategory[] = [],
): ResolvedCategory | undefined {
  const storedById = storedCategories.find((category) => category.id === key);
  if (storedById) {
    return normalizeStoredCategory(storedById);
  }

  const legacyById = ALL_CATEGORIES.find((category) => category.id === key);
  if (legacyById) {
    return normalizeLegacyCategory(legacyById);
  }

  const normalizedKey = key.trim().toLowerCase();
  const storedByName = storedCategories.find(
    (category) => category.name.trim().toLowerCase() === normalizedKey,
  );

  if (storedByName) {
    return normalizeStoredCategory(storedByName);
  }

  const legacyByName = ALL_CATEGORIES.find(
    (category) => category.name.trim().toLowerCase() === normalizedKey,
  );

  if (legacyByName) {
    return normalizeLegacyCategory(legacyByName);
  }

  return undefined;
}

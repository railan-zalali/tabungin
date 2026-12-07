// CategoryQuickSheet — pemilih kategori ringkas untuk command bar (PRD-v3 CMD-3).
//
// Saat parse berhasil, hint menampilkan chip kategori yang dapat diketuk.
// Sheet ini digambarkan dari chip: daftar kategori sesuai arah transaksi
// (expense/income). Pilihan berupa NAMA kategori (string) — command bar
// memakai nama, bukan id (parser memetakan keyword → nama kategori).
import React, { useEffect, useMemo } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { BorderRadius, Spacing } from '../../constants/theme';
import { FontFamily, FontSize } from '../../constants/typography';
import type { TransactionCategory } from '../../database/categoryQueries';
import { useCategoryStore } from '../../store/useCategoryStore';
import { useTheme } from '../../store/useThemeStore';
import { resolveCategoriesForType, type ResolvedCategory } from '../../utils/categoryResolver';
import { Reveal } from './Reveal';

type TransactionDirection = 'income' | 'expense';

interface CategoryQuickSheetProps {
    visible: boolean;
    type: TransactionDirection;
    /** Kategori aktif saat ini (nama atau ID). */
    selected: string | null;
    onSelect: (name: string) => void;
    onClose: () => void;
}

/** Daftar kategori sesuai tipe transaksi (default + kategori kustom pengguna). */
export function categoriesForType(
    type: TransactionDirection,
    storedCategories: TransactionCategory[] = [],
): ResolvedCategory[] {
    return resolveCategoriesForType(type, storedCategories);
}

export function CategoryQuickSheet({ visible, type, selected, onSelect, onClose }: CategoryQuickSheetProps) {
    const { colors } = useTheme();
    const styles = useMemo(() => getStyles(colors), [colors]);
    const categoryStore = useCategoryStore();
    const storedCategories = Array.isArray(categoryStore?.categories) ? categoryStore.categories : [];
    const loadCategories = categoryStore?.loadCategories;

    useEffect(() => {
        if (visible && storedCategories.length === 0 && typeof loadCategories === 'function') {
            loadCategories().catch(() => undefined);
        }
    }, [visible, storedCategories.length, loadCategories]);

    const categories = useMemo(
        () => categoriesForType(type, storedCategories),
        [type, storedCategories],
    );

    if (!visible) return null;

    return (
        <Modal transparent animationType="none" onRequestClose={onClose} visible>
            <Pressable
                style={styles.backdrop}
                onPress={onClose}
                accessibilityRole="button"
                accessibilityLabel="Tutup pemilih kategori"
                accessibilityHint="Ketuk area gelap untuk menutup"
            >
                <Pressable style={[styles.sheet, { backgroundColor: colors.surfaceCard }]} onPress={undefined}>
                        <Text style={[styles.title, { color: colors.textPrimary }]}>
                            Pilih kategori
                        </Text>
                    <Reveal preset="fade" index={0}>
                        <FlatList
                            data={categories}
                            keyExtractor={(item) => item.id}
                            numColumns={2}
                            columnWrapperStyle={styles.column}
                            contentContainerStyle={styles.listContent}
                            renderItem={({ item }) => {
                                const active = item.name === selected || item.id === selected;
                                return (
                                    <Pressable
                                        onPress={() => onSelect(item.name)}
                                        accessibilityRole="button"
                                        accessibilityLabel={`Kategori ${item.name}`}
                                        accessibilityState={{ selected: active }}
                                        style={[
                                           styles.cell,
                                            active
                                                ? { borderColor: colors.primary, backgroundColor: colors.primaryBg }
                                                : { borderColor: colors.border },
                                        ]}
                                    >
                                        <MaterialCommunityIcons
                                            name={item.icon as never}
                                            size={18}
                                            color={active ? colors.primary : colors.textSecondary}
                                        />
                                        <Text
                                            style={[styles.cellText, { color: colors.textPrimary }]}
                                            numberOfLines={1}
                                        >
                                            {item.name}
                                        </Text>
                                    </Pressable>
                                );
                            }}
                        />
                    </Reveal>
                </Pressable>
            </Pressable>
        </Modal>
    );
}

const getStyles = (colors: ReturnType<typeof useTheme>['colors']) =>
    StyleSheet.create({
        backdrop: {
            flex: 1,
            backgroundColor: colors.glassOverlay,
            justifyContent: 'flex-end',
        },
        sheet: {
            paddingHorizontal: Spacing.base,
            paddingTop: Spacing.lg,
            paddingBottom: Spacing.xl,
            borderTopLeftRadius: 24,
            borderTopRightRadius: 24,
        },
        title: {
            fontFamily: FontFamily.heading,
            fontSize: FontSize.h4,
            marginBottom: Spacing.md,
        },
        listContent: {
            paddingBottom: Spacing.sm,
        },
        column: {
            gap: Spacing.sm,
            flex: 1,
        },
        cell: {
            flex: 1,
            borderWidth: 1.5,
            borderRadius: BorderRadius.sm,
            padding: Spacing.sm,
            alignItems: 'center',
            gap: 4,
            minHeight: 64,
        },
        cellText: {
            fontFamily: FontFamily.bodyMedium,
            fontSize: FontSize.caption,
            textAlign: 'center',
        },
    });

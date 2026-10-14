// AttentionBentoTile — ubin "Perlu perhatian" (PRD §10.2 HOME-5).
//
// PENTING (PRD §10.2 HOME-5): bila tidak ada item, komponen TIDAK dirender
// sama sekali — bukan dirender sebagai kotak kosong. `AttentionBentoTile`
// mengembalikan `null` supaya pemanggil cukup `{items.length > 0 && <Tile/>}`.
//
// Sumber item: utang lewat/nyaris jatuh tempo, anggaran hampir habis,
// target tertinggal. Semua status diwarnai + berikon + bertulis (PRD §8.2).
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { BentoTile, type BentoTileWidth } from '../common/BentoGrid';
import { BorderRadius, Spacing } from '../../constants/theme';
import { FontFamily, FontSize } from '../../constants/typography';
import { useTheme } from '../../store/useThemeStore';
import { formatRupiahShort } from '../../utils/currency';

export type AttentionTone = 'danger' | 'warning' | 'info';

export interface AttentionItem {
    id: string;
    icon: string;
    /** Judul singkat, mis. "Utang jatuh tempo". */
    title: string;
    /** Detail satu baris, mis. "Rp 500rb · 3 hari lagi". */
    detail: string;
    tone: AttentionTone;
    onPress?: () => void;
}

/** Batas "perlu perhatian": utang dalam N hari ke depan. */
export const ATTENTION_DEBT_WINDOW_DAYS = 3;
/** Anggaran dianggap kritis pada ≥ 80% terpakai. */
export const ATTENTION_BUDGET_THRESHOLD = 80;

interface AttentionBentoTileProps {
    items: AttentionItem[];
    /** Batas jumlah baris agar ubin tidak grow tanpa kontrol. */
    max?: number;
    onPressSeeAll?: () => void;
    /** Lebar ubin dalam grid; default span 2 (penuh). */
    width?: BentoTileWidth;
}

export function AttentionBentoTile({ items, max = 3, onPressSeeAll, width = 'full' }: AttentionBentoTileProps) {
    const { colors } = useTheme();

    // PRD §10.2 HOME-5 — jangan render ubin kosong.
    if (items.length === 0) return null;

    const visible = items.slice(0, max);
    const overflow = items.length - visible.length;

    const toneColor = (tone: AttentionTone) =>
        tone === 'danger' ? colors.danger : tone === 'warning' ? colors.warning : colors.info;
    const toneBg = (tone: AttentionTone) =>
        tone === 'danger' ? colors.dangerBg : tone === 'warning' ? colors.warningBg : colors.infoBg;

    return (
        <BentoTile width={width} variant="glass" testID="attention-tile">
            <View style={styles.header}>
                <View style={styles.headerLeft}>
                    <MaterialCommunityIcons name="alert-outline" size={18} color={colors.warning} />
                    <Text style={[styles.title, { color: colors.textPrimary }]}>PERLU PERHATIAN</Text>
                </View>
                {/* Tile tidak dirender saat kosong, jadi badge jumlah selalu tampil. */}
                <View style={[styles.count, { backgroundColor: colors.warningBg }]}>
                    <Text style={[styles.countText, { color: colors.warning }]}>{items.length}</Text>
                </View>
            </View>

            <View style={styles.list}>
                {visible.map((item) => (
                    <Pressable
                        key={item.id}
                        onPress={item.onPress}
                        disabled={!item.onPress}
                        accessibilityRole={item.onPress ? 'button' : 'text'}
                        accessibilityLabel={`${item.title}. ${item.detail}`}
                        style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}
                    >
                        <View style={[styles.iconWrap, { backgroundColor: toneBg(item.tone) }]}>
                            <MaterialCommunityIcons
                                name={item.icon as never}
                                size={15}
                                color={toneColor(item.tone)}
                            />
                        </View>
                        <View style={styles.middle}>
                            <Text style={[styles.itemTitle, { color: colors.textPrimary }]} numberOfLines={1}>
                                {item.title}
                            </Text>
                            <Text style={[styles.itemDetail, { color: colors.textTertiary }]} numberOfLines={1}>
                                {item.detail}
                            </Text>
                        </View>
                        {item.onPress ? (
                            <MaterialCommunityIcons
                                name="chevron-right"
                                size={16}
                                color={colors.textTertiary}
                            />
                        ) : null}
                    </Pressable>
                ))}
            </View>

            {overflow > 0 && onPressSeeAll ? (
                <Pressable
                    onPress={onPressSeeAll}
                    accessibilityRole="link"
                    accessibilityLabel={`Lihat ${overflow} catatan lain`}
                    style={styles.seeAllWrap}
                >
                    <Text style={[styles.seeAll, { color: colors.primary }]}>
                        +{overflow} lainnya
                    </Text>
                </Pressable>
            ) : null}
        </BentoTile>
    );
}

const styles = StyleSheet.create({
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: Spacing.sm,
    },
    headerLeft: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
    },
    title: {
        fontFamily: FontFamily.bodyBold,
        fontSize: FontSize.caption,
        letterSpacing: 1.1,
    },
    count: {
        minWidth: 20,
        paddingHorizontal: 6,
        paddingVertical: 1,
        borderRadius: BorderRadius.full,
        alignItems: 'center',
    },
    countText: {
        fontFamily: FontFamily.bodyBold,
        fontSize: 10,
    },
    list: {
        gap: Spacing.sm,
    },
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: Spacing.sm,
        minHeight: 44,
    },
    iconWrap: {
        width: 30,
        height: 30,
        borderRadius: BorderRadius.full,
        alignItems: 'center',
        justifyContent: 'center',
    },
    middle: {
        flex: 1,
    },
    itemTitle: {
        fontFamily: FontFamily.bodyMedium,
        fontSize: FontSize.caption,
    },
    itemDetail: {
        fontFamily: FontFamily.body,
        fontSize: 10,
    },
    seeAllWrap: {
        marginTop: Spacing.sm,
        alignSelf: 'flex-start',
    },
    seeAll: {
        fontFamily: FontFamily.bodyMedium,
        fontSize: FontSize.caption,
    },
});
// Komponen item transaksi dengan swipe-to-delete dan long-press menu
import React, { useCallback } from 'react';
import {
    View,
    Text,
    StyleSheet,
    TouchableOpacity,
    Alert,
} from 'react-native';
import Animated, {
    useSharedValue,
    useAnimatedStyle,
    withSpring,
    withTiming,
    runOnJS,
} from 'react-native-reanimated';
import { GestureDetector, Gesture } from 'react-native-gesture-handler';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { FontFamily, FontSize } from '../../constants/typography';
import type { Transaction } from '../../types/transaction';
import { formatRupiah } from '../../utils/currency';
import { BorderRadius } from '../../constants/theme';
import { HapticPattern } from '../../utils/hapticPatterns';
import { useCategoryStore } from '../../store/useCategoryStore';
import { useTheme } from '../../store/useThemeStore';
import { resolveCategoryByKey } from '../../utils/categoryResolver';

interface TransactionItemProps {
    transaction: Transaction;
    onDelete?: (id: string) => void;
    onEdit?: (id: string) => void;
    onPress?: (transaction: Transaction) => void;
}

const DELETE_THRESHOLD = -80;

export function TransactionItem({ transaction, onDelete, onEdit, onPress }: TransactionItemProps) {
    const { colors } = useTheme();
    const styles = React.useMemo(() => getStyles(colors), [colors]);
    const translateX = useSharedValue(0);
    const categories = useCategoryStore((s) => s.categories);

    const isIncome = transaction.type === 'income';
    const isTransfer = transaction.type === 'transfer';
    const category = isTransfer ? undefined : resolveCategoryByKey(transaction.category, categories);
    const displayLabel = isTransfer ? 'Transfer' : (category?.name ?? transaction.category);
    const iconName = isTransfer ? 'swap-horizontal' : (category?.icon ?? 'cash');
    const accentColor = isTransfer ? colors.info : isIncome ? colors.success : colors.danger;
    const iconBg = isTransfer ? colors.infoLight : isIncome ? colors.successLight : colors.dangerLight;
    const amountBg = isTransfer ? colors.infoBg : isIncome ? colors.successBg : colors.dangerBg;
    const formattedAmount = isTransfer
        ? formatRupiah(transaction.amount)
        : `${isIncome ? '+' : '-'} ${formatRupiah(transaction.amount)}`;
    const rowA11yLabel = isTransfer
        ? `Transaksi transfer, ${formatRupiah(transaction.amount)}`
        : `Transaksi ${isIncome ? 'pemasukan' : 'pengeluaran'} ${displayLabel}, ${formatRupiah(transaction.amount)}`;
    const amountA11yLabel = isTransfer
        ? `Transfer ${formatRupiah(transaction.amount)}`
        : `${isIncome ? 'Pemasukan' : 'Pengeluaran'} ${formatRupiah(transaction.amount)}`;

    const handleDelete = useCallback(() => {
        Alert.alert(
            'Hapus Transaksi',
            'Yakin ingin menghapus transaksi ini?',
            [
                { text: 'Batal', style: 'cancel', onPress: () => { translateX.value = withSpring(0); } },
                {
                    text: 'Hapus',
                    style: 'destructive',
                    onPress: () => {
                        HapticPattern.warning();
                        onDelete?.(transaction.id);
                    },
                },
            ]
        );
    }, [transaction.id, onDelete]);

    const handleLongPress = useCallback(() => {
        HapticPattern.heavyTap();
        Alert.alert('Pilihan', '', [
            { text: 'Edit', onPress: () => onEdit?.(transaction.id) },
            { text: 'Hapus', style: 'destructive', onPress: () => onDelete?.(transaction.id) },
            { text: 'Batal', style: 'cancel' },
        ]);
    }, [transaction.id, onDelete, onEdit]);

    const panGesture = Gesture.Pan()
        .activeOffsetX([-10, 10])
        .onUpdate((e) => {
            if (e.translationX < 0) {
                translateX.value = Math.max(e.translationX, DELETE_THRESHOLD * 1.2);
            }
        })
        .onEnd((e) => {
            if (e.translationX < DELETE_THRESHOLD) {
                translateX.value = withTiming(DELETE_THRESHOLD, {}, () => {
                    runOnJS(handleDelete)();
                });
            } else {
                translateX.value = withSpring(0);
            }
        });

    const animatedStyle = useAnimatedStyle(() => ({
        transform: [{ translateX: translateX.value }],
    }));

    return (
        <View style={styles.wrapper}>
            {/* Background hapus — terlihat saat diswipe */}
            <View style={styles.deleteBackground} accessibilityElementsHidden={true}>
                <MaterialCommunityIcons name="trash-can" size={24} color={colors.textInverse} />
                <Text style={styles.deleteText}>Hapus</Text>
            </View>

            <GestureDetector gesture={panGesture}>
                <Animated.View style={[styles.container, animatedStyle]}>
                    <TouchableOpacity
                        style={styles.inner}
                        onPress={() => onPress?.(transaction)}
                        onLongPress={handleLongPress}
                        delayLongPress={400}
                        accessible={true}
                        accessibilityRole="button"
                        accessibilityLabel={rowA11yLabel}
                        accessibilityHint="Ketuk dua kali untuk melihat detail. Tahan untuk opsi edit dan hapus. Geser kiri untuk hapus"
                    >
                        <View
                            style={[
                                styles.iconContainer,
                                { backgroundColor: iconBg },
                            ]}
                            accessibilityElementsHidden={true}
                        >
                            <MaterialCommunityIcons
                                name={iconName as any}
                                size={22}
                                color={accentColor}
                            />
                        </View>

                        <View style={styles.info}>
                            <Text style={styles.categoryName} allowFontScaling={true} numberOfLines={1}>
                                {displayLabel}
                            </Text>
                            {transaction.note && (
                                <Text style={styles.note} allowFontScaling={true} numberOfLines={1}>
                                    {transaction.note}
                                </Text>
                            )}
                        </View>

                        {/* Amount dengan warna + teks prefix — WCAG triple redundancy */}
                        <View
                            style={[
                                styles.amountContainer,
                                {
                                    backgroundColor: amountBg,
                                    borderColor: `${accentColor}1F`,
                                },
                            ]}
                        >
                            {/* OCR-7: penanda struk — transaksi yang dibuat
                                lewat OCR punya receipt_id. Hanya penanda
                                (bukan tombol): baris tetap ketuk → detail,
                                dan detail sudah punya pratinjau struk. */}
                            {transaction.receipt_id ? (
                                <View
                                    style={styles.receiptBadge}
                                    accessibilityElementsHidden={false}
                                >
                                    <MaterialCommunityIcons
                                        name="paperclip"
                                        size={12}
                                        color={accentColor}
                                    />
                                    <Text
                                        style={[styles.receiptBadgeText, { color: accentColor }]}
                                        accessibilityLabel="Struk dilampirkan"
                                    >
                                        Struk dilampirkan
                                    </Text>
                                </View>
                            ) : null}
                            <Text
                                style={[styles.amount, { color: accentColor }]}
                                allowFontScaling={true}
                                accessibilityLabel={amountA11yLabel}
                            >
                                {formattedAmount}
                            </Text>
                        </View>
                    </TouchableOpacity>
                </Animated.View>
            </GestureDetector>
        </View>
    );
}



const getStyles = (colors: ReturnType<typeof useTheme>['colors']) => StyleSheet.create({
    wrapper: {
        position: 'relative',
        overflow: 'hidden',
        borderRadius: BorderRadius['3xl'],
    },
    deleteBackground: {
        position: 'absolute',
        right: 0,
        top: 0,
        bottom: 0,
        backgroundColor: colors.danger,
        justifyContent: 'center',
        alignItems: 'center',
        flexDirection: 'row',
        paddingHorizontal: 24,
        gap: 8,
    },
    deleteText: {
        color: colors.textInverse,
        fontFamily: FontFamily.bodyBold,
        fontSize: FontSize.caption,
    },
    container: {
        backgroundColor: colors.surfaceElevated,
    },
    inner: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingHorizontal: 16,
        paddingVertical: 16,
        minHeight: 76,
    },
    iconContainer: {
        width: 48,
        height: 48,
        borderRadius: BorderRadius.xl,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1,
        borderColor: colors.border,
    },
    info: { flex: 1, gap: 4 },
    categoryName: {
        fontFamily: FontFamily.bodyMedium,
        fontSize: FontSize.body,
        color: colors.textPrimary,
    },
    note: {
        fontFamily: FontFamily.body,
        fontSize: FontSize.caption,
        color: colors.textSecondary,
    },
    amountContainer: {
        alignItems: 'flex-end',
        paddingHorizontal: 10,
        paddingVertical: 8,
        borderRadius: BorderRadius.lg,
        borderWidth: 1,
    },
    // OCR-7: penanda kecil "struk dilampirkan" di sisi kanan row.
    receiptBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 2,
    },
    receiptBadgeText: {
        fontFamily: FontFamily.bodyMedium,
        fontSize: FontSize.caption,
    },
    amount: {
        fontFamily: FontFamily.bodyBold,
        fontSize: FontSize.body,
    },
});

// <Reveal> / <RevealGroup> — MOT-3 (PRD-v3 §6.1).
//
// SATU-SATUNYA cara layar menambahkan animasi masuk. Layar tidak boleh lagi
// memanggil `FadeInDown.delay(n).springify()` (guard test T7 menegakkan).
//
//   <Reveal index={0}> …header… </Reveal>
//   <RevealGroup>
//     <Reveal preset="enterTile">…</Reveal>
//     <Reveal>…</Reveal>          // index otomatis berurutan
//   </RevealGroup>
//
// Setiap Reveal memilih varian reduced-motion dari `useReducedMotion()`
// (preferensi pengguna ‖ sistem) — padanan `gsap.matchMedia()`.
import React, { useMemo } from 'react';
import Animated from 'react-native-reanimated';
import { useReducedMotion } from '../../motion';
import { enteringFor, type RevealPreset } from '../../motion/presets';

interface RevealProps {
    children: React.ReactNode;
    /** Suku ke-k dalam urutan masuk; 0 = pertama (tanpa delay). */
    index?: number;
    preset?: RevealPreset;
    /** Untuk preset 'enterTile' dari tengah: jumlah elemen dalam grup. */
    total?: number;
    style?: React.ComponentProps<typeof Animated.View>['style'];
    testID?: string;
}

/**
 * Pembungkus animasi masuk bertoken. Builder memoized supaya render ulang
 * tidak membuat objek builder baru setiap kali (disiplin gsap-performance:
 * satu tween berulang, bukan tween baru tiap render).
 */
export function Reveal({ children, index = 0, preset = 'enterStack', total, style, testID }: RevealProps) {
    const reduced = useReducedMotion();
    const entering = useMemo(
        () => enteringFor(preset, index, { reduced, total }),
        [preset, index, total, reduced],
    );
    return (
        <Animated.View entering={entering} style={style} testID={testID}>
            {children}
        </Animated.View>
    );
}

interface RevealGroupProps {
    children: React.ReactNode;
    style?: React.ComponentProps<typeof Animated.View>['style'];
}

/**
 * Grup stagger: anak <Reveal> langsung yang tidak menyebut `index` eksplisit
 * diberi urutan otomatis berdasar posisi di anak-anak grup. Reveal di dalam
 * kedalaman lebih (mis. <Reveal><Reveal/></Reveal>) tidak ikut dihitung —
 * beri index manual untuk hal-hal seperti itu.
 */
export function RevealGroup({ children, style }: RevealGroupProps) {
    const resolved = useMemo(() => {
        const items = React.Children.toArray(children);
        let next = 0;
        return items.map((child) => {
            if (React.isValidElement(child) && isRevealElement(child)) {
                const explicitIndex = (child.props as RevealProps).index;
                // Urutan: index eksplisit tidak diubah; hanya Reveal tanpa
                // index yang dinaikkan ke slot otomatis berurutan.
                if (explicitIndex === undefined) {
                    const idx = next++;
                    return React.cloneElement(child, { index: idx } as Partial<RevealProps>);
                }
                return child;
            }
            return child;
        });
    }, [children]);

    return <Animated.View style={style}>{resolved}</Animated.View>;
}

// Guard bentuk: elemen yang tipe-nya komponen Reveal.
const isRevealElement = (el: React.ReactElement) =>
    (el as { type?: unknown }).type === Reveal;

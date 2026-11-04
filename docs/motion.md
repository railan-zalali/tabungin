# Sistem Motion Tabungin (T11 — PRD-v3 §9.1)

Kosakata/disiplin diambil dari **gsap-skills**, teknologinya **Reanimated 4**.
Sumber kebenaran: PRD-v3 §6.1 (MOT-1..8) dan Lampiran A/B. Semua animasi masuk
wajib lewat modul `src/motion` — guard test T7 menegakkan dengan mode **fail**
(`__tests__/guards/motionDiscipline.test.ts`).

## 1. Token (`src/constants/theme.ts` → `Motion`)

| Token | Nilai | Pakai |
|---|---|---|
| `Motion.duration.fast / normal / slow` | 160 / 240 / 360 ms | durasi `withTiming`/`withSpring` |
| `Motion.duration.reduce` | 120 ms | fade saat reduced-motion |
| `Motion.spring.soft` | damping 18, stiffness 180 | masuk layar/hero |
| `Motion.spring.snappy` | damping 14, stiffness 240 | interaksi cepat |
| `Motion.spring.lift` | damping 16, stiffness 210 | ubin bento |
| `Motion.stagger.xs / sm / md` | 40 / 70 / 100 ms | ritme antar elemen |

Tidak ada angka ajaib di layar: durasi, ease, stagger, spring **harus** dari token ini.

## 2. API utama (`src/motion/index.ts`)

| API | Padanan GSAP | Kapan dipakai |
|---|---|---|
| `useMasterTimeline()` | `gsap.timeline()` (MOT-1) | koreografi multi-elemen per layar/slide |
| `tl.from(spec, pos, opts)` | `gsap.from()` + posisi `'<'`/`'<+40'`/`'-=80'`/label | satu shared value progress, `Extrapolation.CLAMP` |
| `useTimelineTransform(tl, step)` | style dari step | hasilnya ditempel ke `<Animated.View style=…>` |
| `useReducedMotion()` | `gsap.matchMedia({ reduced })` | gate Setelan ‖ sistem (`PRD SET-2`) |
| `useCountUp/usePressScale/useShake` | helper util | angka berubah, feedback tekan, shake |
| `Ease` (`src/motion/ease.ts`) | `power3.out` dsb. | easing bertoken |

Contoh (slide onboarding, ONB-1):

```tsx
const tl = useMasterTimeline();
const title = tl.from({ y: 14, opacity: 0 }, 0, { label: 'title' });
const stage = tl.from({ scale: 0.94, opacity: 0 }, 'title+=60', { label: 'stage' });
const body  = tl.from({ y: 10, opacity: 0 }, 'stage+=90', { label: 'body' });
// restart() saat slide jadi aktif — tanpa delay berantai.
```

## 3. Preset (`src/motion/presets.ts`, MOT-2)

| Preset | Pola | Contoh pemakai |
|---|---|---|
| `enterStack(index)` | header → hero → blok (`stagger.sm`) | DebtListScreen, AddDebtScreen |
| `enterTile(index, from, {total})` | ubin bento dari tengah/top | BentoGrid |
| `listItemIn(index, opts)` | item daftar masuk | RecentTransactionsBentoTile |
| `listLayout(opts)` | penyisipan/penghapusan item = padanan `Flip` (MOT-7) | `<Animated.View layout={listLayout()}>` |
| `sheetIn()/sheetOut()` | modal/sheet | QuickAddSheet, ContextSheet |
| `fadeSwap()/fadeSwapOut()` | pergantian konten | OcrProcessingOverlay, Sparkline |
| `toastIn()/toastOut()` | toast | Toast |

Setiap preset punya varian reduced-motion (`{ reduced: true }` → fade ≤ 120 ms)
dan `.reduceMotion(ReduceMotion System)` sebagai pengaman sistem.

## 4. `<Reveal>` / `<RevealGroup>` (MOT-3)

SATU-SATUNYA cara layar menambahkan animasi masuk:

```tsx
<Reveal index={0}>…header…</Reveal>
<RevealGroup>
    <Reveal preset="enterTile">…</Reveal>   // index otomatis berurutan
</RevealGroup>
// item daftar: wrap di pemanggil
<Reveal preset="listItem" index={i}>…</Reveal> + layout={listLayout()} di wadah
```

Layar **dilarang** memakai `entering={FadeInDown.delay(n).springify()}` langsung
(R1–R3, guard fail).

## 5. Checklist review animasi baru (Lampiran B + MOT-8)

1. Hanya `transform`/`opacity` — bukan `width/height/top/left/margin`.
2. Urutan via timeline + posisi relatif, bukan `delay` berantai.
3. Nilai dari token `Motion`.
4. Varian reduced-motion (Setelan **dan** sistem) — uji `useReducedMotion()`.
5. Cleanup saat unmount/blur.
6. Animasi tak-terbatas hanya skeleton/pulse hero; keduanya punya varian reduce.
7. Nilai sering berubah → satu shared value (`quickTo` semantic).
8. Daftar panjang: hanya item terlihat yang dianimasikan.
9. Animasi tidak menghalangi input.
10. Perubahan layout list = padanan `Flip` (`listLayout()`), bukan hilang-muncul.
11. Gerak menjelaskan perubahan, bukan sekadar menghias.

## 6. Guard T7 (melewati CI)

Pengujian `motionDiscipline` memindai `src/{components,screens,hooks}` dan
**menggagalkan build** bila ditemukan: `.delay(<literal>)`, `withDelay(<literal>)`,
`.springify()` mentah, animasi properti layout di `useAnimatedStyle`, atau
`entering=`/`layout=` tanpa rujukan `Reveal`/preset `motion`. Ledger warisan
sudah kosong sejak Fase 4 — setiap animasi baru wajib lolos tanpa jaminan.

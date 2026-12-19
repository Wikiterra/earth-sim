/**
 * hero-profile.ts — paleta y complexión de la figura procedural de reserva.
 *
 * El héroe principal es el humano realista de `public/hero/hero.glb`
 * (Character-Studio: maestro MPFB2 horneado). Esta figura procedural solo se
 * enseña mientras llega el GLB o si no se puede cargar; su genoma sale de
 * Character-Studio (`AI-Creative\Character-Studio`, plan `humanoid-v1`, semilla
 * 20261219) y vive entero en `docs/design/hero-genome.json`:
 *
 *   charstudio gen --plan humanoid-v1 --seed 20261219 --out docs/design/hero-genome.json
 *   charstudio set docs/design/hero-genome.json stature=1.12 torso.width=1.2 torso.depth=1.08 \
 *     pelvis.width=0.98 neck.width=1.08 neck.depth=1.05 --out docs/design/hero-genome.json
 */

export const HERO_PROFILE = {
  source: "AI-Creative · Character-Studio · humanoid-v1 · seed 20261219",
  /** Estatura: escala las alturas de la figura base (1,72 m → 1,93 m). */
  stature: 1.12,
  torsoWidth: 1.2,
  torsoDepth: 1.08,
  pelvisWidth: 0.98,
  neckWidth: 1.08,
  neckDepth: 1.05,
  /** Paleta del traje: sol amarillo, capa azul, guantes y botas azules. */
  colors: {
    suit: 0xf2b705,
    suitShade: 0xd99e04,
    cape: 0x1f49c7,
    capeShade: 0x143399,
    boots: 0x2450c8,
    skin: 0xd9a066,
    hair: 0x1b1410,
    emblem: 0xffd84a,
    emblemCore: 0xc4161c,
    eye: 0xffffff,
    eyeFire: 0xff3b30,
  },
} as const;

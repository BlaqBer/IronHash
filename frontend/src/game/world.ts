// Definición de la aldea: suelo, edificios, objetos, colisiones y zonas de puerta.
// Unidades: píxeles del mundo (1 tile = 16 px).

export const TILE = 16;
export const COLS = 30;
export const ROWS = 20;
export const MAP_W = COLS * TILE;
export const MAP_H = ROWS * TILE;

export type ZoneId = "casa" | "forja" | "mercado" | "taberna";

export const ZONE_TITLES: Record<ZoneId, string> = {
  casa: "Tu casa",
  forja: "La forja",
  mercado: "El mercado",
  taberna: "Taberna · Tablón",
};

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type SpriteName =
  | "tiles"
  | "house"
  | "forge"
  | "market"
  | "tavern"
  | "board"
  | "tree"
  | "pine"
  | "bush"
  | "rock"
  | "well"
  | "barrel"
  | "crate"
  | "fence"
  | "player";

export const SPRITES: SpriteName[] = [
  "tiles",
  "house",
  "forge",
  "market",
  "tavern",
  "board",
  "tree",
  "pine",
  "bush",
  "rock",
  "well",
  "barrel",
  "crate",
  "fence",
  "player",
];

// Índices del tileset.
export const T = { grass: 0, tufts: 1, flowersA: 2, flowersB: 3, dirt: 4, pebbles: 5, plaza: 6, forest: 7 } as const;

/** Objeto dibujable, ordenado por su base (y + h). `solid` es relativo a (x, y). */
export interface Prop {
  sprite: SpriteName;
  x: number;
  y: number;
  w: number;
  h: number;
  solid?: Rect;
}

export interface Building extends Prop {
  zone: ZoneId;
  label: string;
  door: { x: number; y: number };
}

function building(zone: ZoneId, label: string, sprite: SpriteName, x: number, y: number, w: number, h: number): Building {
  return {
    zone,
    label,
    sprite,
    x,
    y,
    w,
    h,
    solid: { x: 2, y: 24, w: w - 4, h: h - 24 },
    door: { x: x + w / 2, y: y + h },
  };
}

export const BUILDINGS: Building[] = [
  building("casa", "Casa", "house", 64, 32, 64, 64),
  building("forja", "Forja", "forge", 352, 32, 64, 64),
  building("mercado", "Mercado", "market", 56, 176, 80, 64),
  building("taberna", "Taberna", "tavern", 352, 176, 64, 64),
];

const SOLIDS: Partial<Record<SpriteName, Rect>> = {
  tree: { x: 11, y: 32, w: 10, h: 6 },
  pine: { x: 8, y: 32, w: 8, h: 6 },
  bush: { x: 2, y: 9, w: 12, h: 6 },
  rock: { x: 2, y: 9, w: 12, h: 6 },
  well: { x: 3, y: 26, w: 26, h: 12 },
  barrel: { x: 3, y: 9, w: 10, h: 6 },
  crate: { x: 2, y: 9, w: 12, h: 6 },
  fence: { x: 0, y: 9, w: 16, h: 5 },
  board: { x: 3, y: 22, w: 26, h: 9 },
};

const SIZES: Partial<Record<SpriteName, [number, number]>> = {
  tree: [32, 40],
  pine: [24, 40],
  bush: [16, 16],
  rock: [16, 16],
  well: [32, 40],
  barrel: [16, 16],
  crate: [16, 16],
  fence: [16, 16],
  board: [32, 32],
};

function prop(sprite: SpriteName, x: number, y: number): Prop {
  const [w, h] = SIZES[sprite]!;
  return { sprite, x, y, w, h, solid: SOLIDS[sprite] };
}

/** Tablón junto a la taberna: también abre la zona "taberna". */
export const BOARD = prop("board", 426, 200);

function borderTrees(): Prop[] {
  const out: Prop[] = [];
  for (let x = -10; x < MAP_W; x += 22) {
    out.push(prop(x % 44 === 0 ? "pine" : "tree", x, -22));
    out.push(prop(x % 44 === 0 ? "tree" : "pine", x + 6, MAP_H - 26));
  }
  for (let y = 4; y < MAP_H - 20; y += 22) {
    out.push(prop(y % 44 === 4 ? "tree" : "pine", -14, y));
    out.push(prop(y % 44 === 4 ? "pine" : "tree", MAP_W - 18, y));
  }
  return out;
}

export const PROPS: Prop[] = [
  ...borderTrees(),
  prop("well", 224, 136),
  BOARD,
  // norte
  prop("tree", 150, 30),
  prop("pine", 196, 22),
  prop("tree", 270, 34),
  prop("pine", 316, 44),
  prop("bush", 136, 76),
  prop("bush", 180, 78),
  prop("rock", 244, 70),
  // centro
  prop("tree", 30, 118),
  prop("bush", 120, 130),
  prop("rock", 160, 150),
  prop("pine", 300, 118),
  prop("tree", 420, 118),
  prop("bush", 352, 142),
  // junto al mercado y la taberna
  prop("crate", 140, 222),
  prop("crate", 140, 208),
  prop("barrel", 334, 222),
  prop("barrel", 334, 207),
  prop("fence", 24, 160),
  prop("fence", 40, 160),
  // sur
  prop("tree", 150, 262),
  prop("bush", 196, 280),
  prop("rock", 280, 276),
  prop("tree", 318, 262),
  prop("bush", 40, 270),
  prop("pine", 430, 258),
];

/** Rectángulos sólidos en coordenadas del mundo. Incluye los bordes del mapa. */
export const COLLIDERS: Rect[] = [
  ...[...BUILDINGS, ...PROPS]
    .filter((p) => p.solid)
    .map((p) => ({ x: p.x + p.solid!.x, y: p.y + p.solid!.y, w: p.solid!.w, h: p.solid!.h })),
  { x: -32, y: -32, w: MAP_W + 64, h: 44 },
  { x: -32, y: MAP_H - 14, w: MAP_W + 64, h: 46 },
  { x: -32, y: -32, w: 44, h: MAP_H + 64 },
  { x: MAP_W - 12, y: -32, w: 44, h: MAP_H + 64 },
];

/** Zonas de interacción: delante de cada puerta y delante del tablón. */
export const ZONES: { zone: ZoneId; rect: Rect }[] = [
  ...BUILDINGS.map((b) => ({ zone: b.zone, rect: { x: b.door.x - 14, y: b.door.y - 2, w: 28, h: 18 } })),
  { zone: "taberna" as const, rect: { x: BOARD.x, y: BOARD.y + BOARD.h - 2, w: BOARD.w, h: 16 } },
];

export const SPAWN = { x: 240, y: 200 };

function hash(x: number, y: number): number {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) % 1000;
}

/** Mapa de tiles del suelo, por filas. */
export function buildGround(): number[][] {
  const g: number[][] = [];
  for (let r = 0; r < ROWS; r++) {
    const row: number[] = [];
    for (let c = 0; c < COLS; c++) {
      const h = hash(c, r);
      row.push(h < 40 ? T.flowersA : h < 70 ? T.flowersB : h < 300 ? T.tufts : T.grass);
    }
    g.push(row);
  }
  const dirt = (c: number, r: number) => {
    g[r][c] = hash(c + 50, r + 50) < 200 ? T.pebbles : T.dirt;
  };
  for (let c = 3; c <= 26; c++) {
    dirt(c, 6);
    dirt(c, 15);
  }
  for (let r = 6; r <= 15; r++) {
    dirt(14, r);
    dirt(15, r);
  }
  for (let r = 8; r <= 12; r++) for (let c = 12; c <= 17; c++) g[r][c] = T.plaza;
  return g;
}

export const isPath = (t: number) => t === T.dirt || t === T.pebbles || t === T.plaza;

export function rectsOverlap(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

export function pointIn(px: number, py: number, r: Rect): boolean {
  return px >= r.x && px < r.x + r.w && py >= r.y && py < r.y + r.h;
}

export { hash as tileHash };

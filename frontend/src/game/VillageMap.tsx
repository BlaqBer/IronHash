import { useCallback, useEffect, useRef, useState } from "react";
import { asset } from "../ui";
import {
  BOARD,
  BUILDINGS,
  COLLIDERS,
  COLS,
  MAP_H,
  MAP_W,
  PROPS,
  ROWS,
  SPAWN,
  SPRITES,
  T,
  TILE,
  ZONES,
  ZONE_TITLES,
  buildGround,
  isPath,
  pointIn,
  rectsOverlap,
  tileHash,
  type Prop,
  type Rect,
  type SpriteName,
  type ZoneId,
} from "./world";

type Images = Record<SpriteName, HTMLImageElement>;
type Dir = 0 | 1 | 2 | 3; // abajo, arriba, izquierda, derecha (filas de player.png)

const SPEED = 72; // px del mundo por segundo
const CELL = 8; // rejilla para caminar al tocar
const GW = MAP_W / CELL;
const GH = MAP_H / CELL;
const WALK_CYCLE = [0, 1, 0, 2];

const KEY_DIRS: Record<string, [number, number]> = {
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  w: [0, -1],
  s: [0, 1],
  a: [-1, 0],
  d: [1, 0],
};

const footBox = (x: number, y: number): Rect => ({ x: x - 5, y: y - 4, w: 10, h: 5 });
const blocked = (x: number, y: number) => {
  const b = footBox(x, y);
  return COLLIDERS.some((c) => rectsOverlap(b, c));
};

function loadImages(): Promise<Images> {
  return Promise.all(
    SPRITES.map(
      (name) =>
        new Promise<[SpriteName, HTMLImageElement]>((resolve, reject) => {
          const img = new Image();
          img.onload = () => resolve([name, img]);
          img.onerror = () => reject(new Error(`No se pudo cargar ${name}.png`));
          img.src = asset(name);
        }),
    ),
  ).then((pairs) => Object.fromEntries(pairs) as Images);
}

/** Suelo pre-renderizado, con bordes de césped irregulares sobre los caminos. */
function renderGround(tiles: HTMLImageElement): HTMLCanvasElement {
  const ground = buildGround();
  const cv = document.createElement("canvas");
  cv.width = MAP_W;
  cv.height = MAP_H;
  const ctx = cv.getContext("2d")!;
  ctx.imageSmoothingEnabled = false;
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      ctx.drawImage(tiles, ground[r][c] * TILE, 0, TILE, TILE, c * TILE, r * TILE, TILE, TILE);
    }
  }
  const at = (c: number, r: number) => (r < 0 || r >= ROWS || c < 0 || c >= COLS ? T.grass : ground[r][c]);
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const t = ground[r][c];
      if (!isPath(t)) continue;
      const x0 = c * TILE;
      const y0 = r * TILE;
      const sides: [number, number, (i: number, d: number) => [number, number]][] = [
        [0, -1, (i, d) => [x0 + i, y0 + d]],
        [0, 1, (i, d) => [x0 + i, y0 + TILE - 1 - d]],
        [-1, 0, (i, d) => [x0 + d, y0 + i]],
        [1, 0, (i, d) => [x0 + TILE - 1 - d, y0 + i]],
      ];
      for (const [dc, dr, pos] of sides) {
        const n = at(c + dc, r + dr);
        if (t === T.plaza) {
          if (n === T.plaza) continue;
          ctx.fillStyle = "#5c5c6e";
          for (let i = 0; i < TILE; i++) {
            const [x, y] = pos(i, 0);
            ctx.fillRect(x, y, 1, 1);
          }
          continue;
        }
        if (isPath(n)) continue;
        for (let i = 0; i < TILE; i++) {
          const h = tileHash(x0 + i * 7 + dc * 3, y0 + i * 5 + dr * 11);
          const depth = h % 4 === 0 ? 3 : h % 3 === 0 ? 2 : 1;
          for (let d = 0; d < depth; d++) {
            const [x, y] = pos(i, d);
            ctx.fillStyle = d === depth - 1 ? "#56943e" : "#68aa48";
            ctx.fillRect(x, y, 1, 1);
          }
        }
      }
    }
  }
  return cv;
}

function buildWalkGrid(): Uint8Array {
  const grid = new Uint8Array(GW * GH);
  for (let gy = 0; gy < GH; gy++)
    for (let gx = 0; gx < GW; gx++) grid[gy * GW + gx] = blocked(gx * CELL + CELL / 2, gy * CELL + CELL / 2) ? 0 : 1;
  return grid;
}

function lineClear(ax: number, ay: number, bx: number, by: number): boolean {
  const steps = Math.ceil(Math.hypot(bx - ax, by - ay) / 3);
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    if (blocked(ax + (bx - ax) * t, ay + (by - ay) * t)) return false;
  }
  return true;
}

/** Camino en BFS sobre la rejilla, suavizado con líneas rectas libres. */
function findPath(grid: Uint8Array, from: { x: number; y: number }, to: { x: number; y: number }) {
  const cell = (x: number, y: number) => {
    const gx = Math.max(0, Math.min(GW - 1, Math.floor(x / CELL)));
    const gy = Math.max(0, Math.min(GH - 1, Math.floor(y / CELL)));
    return gy * GW + gx;
  };
  const bfs = (start: number, accept: (i: number) => boolean, passable: (i: number) => boolean) => {
    const prev = new Int32Array(GW * GH).fill(-1);
    prev[start] = start;
    const queue = [start];
    for (let qi = 0; qi < queue.length; qi++) {
      const i = queue[qi];
      if (accept(i)) return { end: i, prev };
      const gx = i % GW;
      const gy = (i / GW) | 0;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const nx = gx + dx;
        const ny = gy + dy;
        if (nx < 0 || ny < 0 || nx >= GW || ny >= GH) continue;
        const n = ny * GW + nx;
        if (prev[n] !== -1 || !passable(n)) continue;
        prev[n] = i;
        queue.push(n);
      }
    }
    return null;
  };

  let goal = cell(to.x, to.y);
  let exact = true;
  if (!grid[goal]) {
    const near = bfs(goal, (i) => grid[i] === 1, () => true);
    if (!near) return [];
    goal = near.end;
    exact = false;
  }
  const res = bfs(cell(from.x, from.y), (i) => i === goal, (i) => grid[i] === 1);
  if (!res) return [];
  const cells: number[] = [];
  for (let i = res.end; ; i = res.prev[i]) {
    cells.push(i);
    if (res.prev[i] === i) break;
  }
  cells.reverse();
  const pts = cells.map((i) => ({ x: (i % GW) * CELL + CELL / 2, y: ((i / GW) | 0) * CELL + CELL / 2 }));
  if (exact && !blocked(to.x, to.y)) pts[pts.length - 1] = { x: to.x, y: to.y };

  // Suavizado: salta puntos intermedios mientras la línea recta esté libre.
  const out: { x: number; y: number }[] = [];
  let cur = from;
  let i = 0;
  while (i < pts.length) {
    let j = pts.length - 1;
    while (j > i && !lineClear(cur.x, cur.y, pts[j].x, pts[j].y)) j--;
    out.push(pts[j]);
    cur = pts[j];
    i = j + 1;
  }
  return out;
}

interface Props {
  open: ZoneId | null;
  onOpen: (zone: ZoneId) => void;
  forgeWorking: boolean;
}

export function VillageMap({ open, onOpen, forgeWorking }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const promptRef = useRef<HTMLDivElement>(null);
  const [images, setImages] = useState<Images | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [scale, setScale] = useState(3);
  const [near, setNear] = useState<ZoneId | null>(null);
  const walkGridRef = useRef<Uint8Array | null>(null);

  // Estado del juego fuera de React: se actualiza a 60 fps.
  const game = useRef({
    x: SPAWN.x,
    y: SPAWN.y,
    dir: 0 as Dir,
    anim: 0,
    moving: false,
    keys: new Set<string>(),
    touch: [0, 0] as [number, number],
    path: [] as { x: number; y: number }[],
    pendingOpen: null as ZoneId | null,
    stuck: 0,
    near: null as ZoneId | null,
    view: { w: 320, h: 200, s: 3 },
    cam: { x: 0, y: 0 },
    smoke: [] as { x: number; y: number; vx: number; vy: number; life: number; max: number; ember: boolean }[],
    smokeT: 0,
  });
  const openRef = useRef(open);
  const onOpenRef = useRef(onOpen);
  const forgeRef = useRef(forgeWorking);
  openRef.current = open;
  onOpenRef.current = onOpen;
  forgeRef.current = forgeWorking;

  useEffect(() => {
    loadImages().then(setImages, (e: Error) => setLoadError(e.message));
  }, []);

  // Al abrir un cuadro de diálogo, el personaje se detiene.
  useEffect(() => {
    if (open) {
      const g = game.current;
      g.keys.clear();
      g.touch = [0, 0];
      g.path = [];
      g.pendingOpen = null;
    }
  }, [open]);

  // Escala entera según el tamaño disponible.
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const fit = () => {
      const w = wrap.clientWidth;
      const h = wrap.clientHeight;
      const s = Math.max(2, Math.min(6, Math.floor(Math.min(w / 400, h / 280))));
      const g = game.current;
      g.view = { w: Math.ceil(w / s), h: Math.ceil(h / s), s };
      const cv = canvasRef.current;
      if (cv) {
        cv.width = g.view.w;
        cv.height = g.view.h;
        cv.style.width = `${g.view.w * s}px`;
        cv.style.height = `${g.view.h * s}px`;
      }
      setScale(s);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(wrap);
    return () => ro.disconnect();
  }, [images]);

  const interact = useCallback(() => {
    const zone = game.current.near;
    if (zone && !openRef.current) onOpenRef.current(zone);
  }, []);

  // Teclado.
  useEffect(() => {
    const isTyping = (t: EventTarget | null) =>
      t instanceof HTMLElement && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName));
    const down = (e: KeyboardEvent) => {
      if (openRef.current || isTyping(e.target)) return;
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (KEY_DIRS[k]) {
        e.preventDefault();
        game.current.keys.add(k);
        game.current.path = [];
        game.current.pendingOpen = null;
      } else if (k === "e" || k === "Enter" || k === " ") {
        if (game.current.near) {
          e.preventDefault();
          interact();
        }
      }
    };
    const up = (e: KeyboardEvent) => {
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      game.current.keys.delete(k);
    };
    const blur = () => game.current.keys.clear();
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, [interact]);

  // Bucle principal.
  useEffect(() => {
    if (!images) return;
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    const ground = renderGround(images.tiles);
    const grid = buildWalkGrid();
    walkGridRef.current = grid;

    const forestTile = document.createElement("canvas");
    forestTile.width = TILE;
    forestTile.height = TILE;
    forestTile.getContext("2d")!.drawImage(images.tiles, T.forest * TILE, 0, TILE, TILE, 0, 0, TILE, TILE);
    const forest = ctx.createPattern(forestTile, "repeat")!;
    const forgeB = BUILDINGS.find((b) => b.zone === "forja")!;

    let raf = 0;
    let last = performance.now();

    const tryMove = (dx: number, dy: number) => {
      const g = game.current;
      if (dx && !blocked(g.x + dx, g.y)) g.x += dx;
      if (dy && !blocked(g.x, g.y + dy)) g.y += dy;
    };

    const update = (dt: number) => {
      const g = game.current;
      let vx = 0;
      let vy = 0;
      if (!openRef.current) {
        for (const k of g.keys) {
          vx += KEY_DIRS[k][0];
          vy += KEY_DIRS[k][1];
        }
        vx += g.touch[0];
        vy += g.touch[1];
        if (vx || vy) {
          g.path = [];
          g.pendingOpen = null;
        } else if (g.path.length) {
          const wp = g.path[0];
          const dx = wp.x - g.x;
          const dy = wp.y - g.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 1.5) {
            g.path.shift();
          } else {
            vx = dx / dist;
            vy = dy / dist;
          }
        }
      }
      const len = Math.hypot(vx, vy);
      const bx = g.x;
      const by = g.y;
      if (len > 0) {
        const step = Math.min(SPEED * dt, g.path.length ? Math.hypot(g.path[0].x - g.x, g.path[0].y - g.y) : Infinity);
        tryMove((vx / len) * step, (vy / len) * step);
        g.dir = Math.abs(vx) > Math.abs(vy) ? (vx < 0 ? 2 : 3) : vy < 0 ? 1 : 0;
      }
      const moved = Math.hypot(g.x - bx, g.y - by);
      g.moving = moved > 0.01;
      g.anim = g.moving ? g.anim + dt : 0;

      if (g.path.length && len > 0) {
        g.stuck = moved < 0.05 ? g.stuck + dt : 0;
        if (g.stuck > 0.4) {
          g.path = [];
          g.pendingOpen = null;
          g.stuck = 0;
        }
      }

      const zone = ZONES.find((z) => pointIn(g.x, g.y, z.rect))?.zone ?? null;
      if (zone !== g.near) {
        g.near = zone;
        setNear(zone);
      }
      if (g.pendingOpen && zone === g.pendingOpen && !openRef.current) {
        const z = g.pendingOpen;
        g.pendingOpen = null;
        g.path = [];
        g.dir = 1;
        onOpenRef.current(z);
      }

      // Humo de la chimenea de la forja (y chispas si se está forjando).
      g.smokeT -= dt;
      const working = forgeRef.current;
      if (g.smokeT <= 0) {
        g.smokeT = working ? 0.12 : 0.3;
        const ember = working && Math.random() < 0.45;
        g.smoke.push({
          x: forgeB.x + 50 + Math.random() * 3,
          y: forgeB.y + 1,
          vx: ember ? (Math.random() - 0.5) * 20 : 4 + Math.random() * 4,
          vy: ember ? -22 - Math.random() * 12 : -10 - Math.random() * 5,
          life: 0,
          max: ember ? 0.8 : 2.6,
          ember,
        });
      }
      for (const p of g.smoke) {
        p.life += dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }
      g.smoke = g.smoke.filter((p) => p.life < p.max);
    };

    const drawShadow = (cx: number, cy: number, rx: number, ry: number) => {
      ctx.fillStyle = "rgba(20, 30, 20, 0.28)";
      ctx.beginPath();
      ctx.ellipse(Math.round(cx), Math.round(cy), rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    };

    const drawProp = (p: Prop, cx: number, cy: number) => {
      if (p.sprite === "tree" || p.sprite === "pine" || p.sprite === "bush" || p.sprite === "well") {
        drawShadow(p.x + p.w / 2 - cx, p.y + p.h - 2 - cy, p.w / 2 - 3, 3);
      }
      ctx.drawImage(images[p.sprite], Math.round(p.x - cx), Math.round(p.y - cy));
    };

    const draw = (time: number) => {
      const g = game.current;
      const { w: vw, h: vh, s } = g.view;
      if (canvas.width !== vw) return;
      // Cámara: sigue al personaje; si el mapa cabe, se centra.
      const cx = vw >= MAP_W ? Math.round((MAP_W - vw) / 2) : Math.round(Math.max(0, Math.min(MAP_W - vw, g.x - vw / 2)));
      const cy = vh >= MAP_H ? Math.round((MAP_H - vh) / 2) : Math.round(Math.max(0, Math.min(MAP_H - vh, g.y - vh / 2)));
      g.cam = { x: cx, y: cy };

      ctx.imageSmoothingEnabled = false;
      ctx.save();
      ctx.translate(-cx, -cy);
      ctx.fillStyle = forest;
      ctx.fillRect(cx, cy, vw, vh);
      ctx.restore();
      ctx.drawImage(ground, -cx, -cy);

      const items: { base: number; draw: () => void }[] = [];
      for (const b of BUILDINGS) {
        items.push({
          base: b.y + b.h,
          draw: () => {
            drawProp(b, cx, cy);
            if (b.zone === "forja") {
              // Fuego que parpadea en el portón.
              const flick = Math.sin(time / 90) + Math.sin(time / 37);
              ctx.fillStyle = forgeRef.current ? "rgba(255, 214, 90, 0.75)" : "rgba(255, 160, 60, 0.45)";
              const hgt = 3 + Math.round(flick + (forgeRef.current ? 3 : 0));
              ctx.fillRect(b.x + 24 - cx, b.y + 62 - hgt - cy, 16, hgt);
            }
          },
        });
      }
      for (const p of PROPS) {
        if (p.x + p.w < cx || p.x > cx + vw || p.y + p.h < cy || p.y > cy + vh) continue;
        items.push({ base: p.y + p.h, draw: () => drawProp(p, cx, cy) });
      }
      items.push({
        base: g.y + 1,
        draw: () => {
          drawShadow(g.x - cx, g.y - cy, 5, 2);
          const frame = g.moving ? WALK_CYCLE[Math.floor(g.anim * 8) % 4] : 0;
          ctx.drawImage(images.player, frame * 16, g.dir * 16, 16, 16, Math.round(g.x - 8 - cx), Math.round(g.y - 15 - cy), 16, 16);
        },
      });
      items.sort((a, b) => a.base - b.base);
      for (const it of items) it.draw();

      for (const p of g.smoke) {
        const t = p.life / p.max;
        if (p.ember) {
          ctx.fillStyle = `rgba(255, ${180 - t * 100}, 60, ${1 - t})`;
          ctx.fillRect(Math.round(p.x - cx), Math.round(p.y - cy), 1, 1);
        } else {
          const size = 2 + Math.floor(t * 3);
          ctx.fillStyle = `rgba(200, 200, 210, ${0.55 * (1 - t)})`;
          ctx.fillRect(Math.round(p.x - cx), Math.round(p.y - cy), size, size);
        }
      }

      // Capa HTML: etiquetas y burbuja, en píxeles de pantalla.
      if (layerRef.current) layerRef.current.style.transform = `translate(${-cx * s}px, ${-cy * s}px)`;
      if (promptRef.current) {
        promptRef.current.style.left = `${g.x * s}px`;
        promptRef.current.style.top = `${(g.y - 18) * s}px`;
      }
    };

    const loop = (t: number) => {
      const dt = Math.min(0.05, (t - last) / 1000);
      last = t;
      update(dt);
      draw(t);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [images]);

  /** Tocar o hacer clic: caminar hasta ese punto, o hasta la puerta del edificio tocado. */
  function onMapPointer(e: React.PointerEvent<HTMLDivElement>) {
    if (open || e.button !== 0 || !walkGridRef.current) return;
    const g = game.current;
    const rect = e.currentTarget.getBoundingClientRect();
    const wx = (e.clientX - rect.left) / g.view.s + g.cam.x;
    const wy = (e.clientY - rect.top) / g.view.s + g.cam.y;

    const hit = BUILDINGS.find((b) => pointIn(wx, wy, b)) ?? (pointIn(wx, wy, BOARD) ? BOARD : null);
    let target = { x: wx, y: wy };
    let zone: ZoneId | null = null;
    if (hit) {
      zone = hit === BOARD ? "taberna" : BUILDINGS.find((b) => b === hit)!.zone;
      const z = ZONES.find((zz) => zz.zone === zone && pointIn(hit.x + hit.w / 2, hit.y + hit.h + 4, zz.rect))!;
      target = { x: z.rect.x + z.rect.w / 2, y: z.rect.y + 8 };
      if (g.near === zone) {
        onOpen(zone);
        return;
      }
    }
    g.path = findPath(walkGridRef.current, { x: g.x, y: g.y }, target);
    g.pendingOpen = g.path.length ? zone : null;
    g.stuck = 0;
  }

  const setTouch = (x: number, y: number) => {
    game.current.touch = [x, y];
    if (x || y) {
      game.current.path = [];
      game.current.pendingOpen = null;
    }
  };

  const pad = (label: string, x: number, y: number, cls: string) => (
    <button
      type="button"
      className={`dpad-btn ${cls}`}
      aria-label={label}
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
        setTouch(x, y);
      }}
      onPointerUp={() => setTouch(0, 0)}
      onPointerCancel={() => setTouch(0, 0)}
      onContextMenu={(e) => e.preventDefault()}
    />
  );

  return (
    <div className="map-wrap" ref={wrapRef}>
      {loadError ? (
        <p className="map-status">{loadError}</p>
      ) : !images ? (
        <p className="map-status">Cargando la aldea...</p>
      ) : null}
      <div className="map-stage" onPointerDown={onMapPointer}>
        <canvas ref={canvasRef} className="map-canvas" aria-label="Mapa de la aldea de IronHash" role="img" />
        <div className="map-layer" ref={layerRef} aria-hidden>
          {images &&
            BUILDINGS.map((b) => (
              <span
                key={b.zone}
                className={`place-label ${near === b.zone ? "near" : ""}`}
                style={{ left: (b.x + b.w / 2) * scale, top: (b.y - 2) * scale }}
              >
                {b.label}
              </span>
            ))}
          {images && forgeWorking && (
            <span
              className="place-bubble"
              style={{
                left: (BUILDINGS[1].x + BUILDINGS[1].w / 2) * scale,
                top: (BUILDINGS[1].y - 14) * scale,
              }}
            >
              ⚒ Forjando...
            </span>
          )}
          <div ref={promptRef} className={`prompt-bubble ${near && !open ? "show" : ""}`}>
            {near && (
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={interact}
                tabIndex={-1}
              >
                <kbd>E</kbd> Entrar: {ZONE_TITLES[near]}
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="map-help" aria-hidden>
        <span className="desk">WASD o flechas para moverte · E para entrar · clic para caminar</span>
        <span className="touch">Toca un edificio para ir · usa la cruceta</span>
      </div>

      <div className="touch-controls">
        <div className="dpad">
          {pad("Arriba", 0, -1, "up")}
          {pad("Izquierda", -1, 0, "left")}
          {pad("Derecha", 1, 0, "right")}
          {pad("Abajo", 0, 1, "down")}
        </div>
        <button
          type="button"
          className={`action-btn ${near ? "ready" : ""}`}
          onClick={interact}
          disabled={!near || open !== null}
          aria-label={near ? `Entrar: ${ZONE_TITLES[near]}` : "Acción"}
        >
          E
        </button>
      </div>
    </div>
  );
}

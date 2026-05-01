/**
 * world.js
 * Procedural map generation, tile types, rendering, and collision.
 */

'use strict';

// ── Tile constants ────────────────────────────────────────────────────────────
const TILE = {
  GRASS:    0,
  WATER:    1,
  SAND:     2,
  STONE:    3,
  TREE:     4,
  BUSH:     5,
  CAMPFIRE: 6,
  WALL:     7,
  DEEP_WATER: 8,
};

const TILE_SIZE = 48; // px per tile

// Which tiles block movement
const SOLID_TILES = new Set([TILE.WATER, TILE.STONE, TILE.TREE, TILE.WALL, TILE.DEEP_WATER]);
// Which tiles can be mined (and what they drop)
const MINEABLE = {
  [TILE.TREE]:  { item:'WOOD',  hp:3, drops:2 },
  [TILE.STONE]: { item:'STONE', hp:4, drops:2 },
  [TILE.BUSH]:  { item:'FOOD',  hp:1, drops:1 },
};

// ── Simple deterministic noise (LCG-based) ───────────────────────────────────
function mulberry32(seed) {
  return function() {
    seed |= 0; seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

// ── World class ───────────────────────────────────────────────────────────────
class World {
  /**
   * @param {number} width  map width in tiles
   * @param {number} height map height in tiles
   * @param {number} seed
   */
  constructor(width = 80, height = 80, seed = Date.now()) {
    this.width  = width;
    this.height = height;
    this.seed   = seed;
    this.tileSize = TILE_SIZE;

    // tiles[y][x] = tile id
    this.tiles = [];
    // tileHp[y][x] = remaining hp (null = not mineable / full hp)
    this.tileHp = [];

    // Placed tile objects (campfires, walls placed by player)
    this.placedObjects = []; // {wx, wy, tile}

    // Bush respawn timers
    this.bushRespawn = []; // { x, y, timer }

    this._generate();
  }

  // ── Generation ──────────────────────────────────────────────────────────────
  _generate() {
    const rng  = mulberry32(this.seed);
    const W    = this.width, H = this.height;

    // Simple noise heightmap
    const noise = [];
    for (let y = 0; y < H; y++) {
      noise[y] = [];
      for (let x = 0; x < W; x++) {
        // Octave noise by summing scaled rng values
        let v = rng() * 0.5 + rng() * 0.3 + rng() * 0.2;
        noise[y][x] = v;
      }
    }

    // Smooth 3 passes
    for (let pass = 0; pass < 3; pass++) {
      for (let y = 1; y < H-1; y++) {
        for (let x = 1; x < W-1; x++) {
          noise[y][x] = (noise[y][x] + noise[y-1][x] + noise[y+1][x] + noise[y][x-1] + noise[y][x+1]) / 5;
        }
      }
    }

    // Distance-from-center bias (island shape)
    const cx = W/2, cy = H/2;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const dx = (x - cx) / (W * 0.45);
        const dy = (y - cy) / (H * 0.45);
        const dist = Math.sqrt(dx*dx + dy*dy);
        noise[y][x] -= dist * dist * 0.6;
      }
    }

    // Build tile grid
    this.tiles   = [];
    this.tileHp  = [];
    for (let y = 0; y < H; y++) {
      this.tiles[y]  = new Uint8Array(W);
      this.tileHp[y] = new Int8Array(W).fill(-1);
      for (let x = 0; x < W; x++) {
        const v = noise[y][x];
        let t;
        if      (v < -0.15) t = TILE.DEEP_WATER;
        else if (v <  0.05) t = TILE.WATER;
        else if (v <  0.12) t = TILE.SAND;
        else if (v <  0.55) {
          const r = rng();
          if      (r < 0.12) t = TILE.TREE;
          else if (r < 0.20) t = TILE.STONE;
          else if (r < 0.25) t = TILE.BUSH;
          else               t = TILE.GRASS;
        }
        else                 t = TILE.STONE;
        this.tiles[y][x] = t;
        if (MINEABLE[t]) this.tileHp[y][x] = MINEABLE[t].hp;
      }
    }

    // Guarantee a clear spawn area (5×5 around center)
    const sx = Math.floor(cx), sy = Math.floor(cy);
    for (let dy = -3; dy <= 3; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        const tx = sx+dx, ty = sy+dy;
        if (tx>0 && ty>0 && tx<W-1 && ty<H-1) {
          this.tiles[ty][tx] = TILE.GRASS;
          this.tileHp[ty][tx] = -1;
        }
      }
    }
  }

  // ── Tile accessors ──────────────────────────────────────────────────────────
  getTile(tx, ty) {
    if (tx < 0 || ty < 0 || tx >= this.width || ty >= this.height) return TILE.WATER;
    return this.tiles[ty][tx];
  }

  setTile(tx, ty, tileId) {
    if (tx < 0 || ty < 0 || tx >= this.width || ty >= this.height) return;
    this.tiles[ty][tx] = tileId;
    this.tileHp[ty][tx] = MINEABLE[tileId] ? MINEABLE[tileId].hp : -1;
  }

  isSolid(tx, ty) {
    return SOLID_TILES.has(this.getTile(tx, ty));
  }

  /** Returns world-pixel rect for a tile */
  tileRect(tx, ty) {
    return { x: tx * TILE_SIZE, y: ty * TILE_SIZE, w: TILE_SIZE, h: TILE_SIZE };
  }

  /** Tile under a world-pixel point */
  tileAt(wx, wy) {
    return { tx: Math.floor(wx / TILE_SIZE), ty: Math.floor(wy / TILE_SIZE) };
  }

  // ── Mining ──────────────────────────────────────────────────────────────────
  /**
   * Hit a tile once with given power. Returns drop item id if tile destroyed, else null.
   * @param {number} tx @param {number} ty @param {number} power
   */
  mineTile(tx, ty, power = 1) {
    const t = this.getTile(tx, ty);
    const info = MINEABLE[t];
    if (!info) return null;

    this.tileHp[ty][tx] -= power;
    if (this.tileHp[ty][tx] <= 0) {
      // Destroy
      this.tiles[ty][tx] = (t === TILE.STONE) ? TILE.GRASS : TILE.GRASS;
      this.tileHp[ty][tx] = -1;

      // Schedule bush respawn
      if (t === TILE.BUSH) {
        this.bushRespawn.push({ x: tx, y: ty, timer: 45 }); // 45 seconds
      }

      return { itemId: info.item, qty: info.drops + Math.floor(Math.random() * 2) };
    }
    return null;
  }

  /** Progress 0..1 of tile mining (1 = about to break) */
  mineProgress(tx, ty) {
    const t = this.getTile(tx, ty);
    const info = MINEABLE[t];
    if (!info) return 0;
    const hp = this.tileHp[ty][tx];
    return 1 - hp / info.hp;
  }

  // ── Placement ───────────────────────────────────────────────────────────────
  canPlace(tx, ty) {
    const t = this.getTile(tx, ty);
    return !SOLID_TILES.has(t) && t !== TILE.SAND || t === TILE.GRASS || t === TILE.SAND;
  }

  placeTile(tx, ty, tileId) {
    // Don't place on water or existing solid
    const t = this.getTile(tx, ty);
    if (t === TILE.WATER || t === TILE.DEEP_WATER || SOLID_TILES.has(t)) return false;
    this.setTile(tx, ty, tileId);
    this.placedObjects.push({ tx, ty, tile: tileId });
    return true;
  }

  // ── Update ──────────────────────────────────────────────────────────────────
  update(dt) {
    // Bush respawn
    for (let i = this.bushRespawn.length - 1; i >= 0; i--) {
      this.bushRespawn[i].timer -= dt;
      if (this.bushRespawn[i].timer <= 0) {
        const { x, y } = this.bushRespawn[i];
        if (this.getTile(x, y) === TILE.GRASS) {
          this.setTile(x, y, TILE.BUSH);
        }
        this.bushRespawn.splice(i, 1);
      }
    }
  }

  // ── Rendering ───────────────────────────────────────────────────────────────
  /**
   * Draw visible tiles to ctx.
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} camX  world X of top-left visible corner (in px)
   * @param {number} camY
   * @param {number} vw    viewport width
   * @param {number} vh    viewport height
   * @param {number} time  elapsed seconds (for animations)
   */
  draw(ctx, camX, camY, vw, vh, time) {
    const TS = TILE_SIZE;
    const startTX = Math.max(0, Math.floor(camX / TS));
    const startTY = Math.max(0, Math.floor(camY / TS));
    const endTX   = Math.min(this.width  - 1, Math.ceil((camX + vw) / TS));
    const endTY   = Math.min(this.height - 1, Math.ceil((camY + vh) / TS));

    for (let ty = startTY; ty <= endTY; ty++) {
      for (let tx = startTX; tx <= endTX; tx++) {
        const screenX = Math.round(tx * TS - camX);
        const screenY = Math.round(ty * TS - camY);
        const t = this.tiles[ty][tx];
        this._drawTile(ctx, t, tx, ty, screenX, screenY, TS, time);
      }
    }
  }

  /** Draw a single tile */
  _drawTile(ctx, t, tx, ty, sx, sy, TS, time) {
    // ── Base colours ──
    switch (t) {
      case TILE.GRASS:
        ctx.fillStyle = this._grassColor(tx, ty);
        ctx.fillRect(sx, sy, TS, TS);
        // Small grass tufts
        this._drawGrassTuft(ctx, sx, sy, tx, ty);
        break;

      case TILE.DEEP_WATER: {
        const wave = Math.sin(time * 1.2 + tx * 0.5 + ty * 0.5) * 0.04;
        ctx.fillStyle = `hsl(210,70%,${22 + wave * 10}%)`;
        ctx.fillRect(sx, sy, TS, TS);
        // Ripple
        ctx.strokeStyle = 'rgba(255,255,255,0.07)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(sx + 6, sy + TS*0.4);
        ctx.bezierCurveTo(sx+TS*0.3, sy+TS*0.35, sx+TS*0.7, sy+TS*0.45, sx+TS-6, sy+TS*0.4);
        ctx.stroke();
        break;
      }

      case TILE.WATER: {
        const wave = Math.sin(time * 1.5 + tx * 0.4 + ty * 0.6) * 0.05;
        ctx.fillStyle = `hsl(215,75%,${37 + wave * 12}%)`;
        ctx.fillRect(sx, sy, TS, TS);
        // Shimmer
        ctx.fillStyle = `rgba(255,255,255,${0.04 + Math.abs(wave)})`;
        ctx.fillRect(sx + TS*0.1, sy + TS*0.3, TS*0.8, 3);
        ctx.fillRect(sx + TS*0.2, sy + TS*0.6, TS*0.6, 2);
        break;
      }

      case TILE.SAND:
        ctx.fillStyle = '#c2a05a';
        ctx.fillRect(sx, sy, TS, TS);
        // Dots
        ctx.fillStyle = 'rgba(0,0,0,0.08)';
        for (let i = 0; i < 4; i++) {
          const dx = ((tx*17 + ty*7 + i*31) % 30) + 5;
          const dy = ((tx*11 + ty*13 + i*19) % 30) + 5;
          ctx.fillRect(sx + dx, sy + dy, 2, 2);
        }
        break;

      case TILE.STONE:
        ctx.fillStyle = '#7a7a8a';
        ctx.fillRect(sx, sy, TS, TS);
        ctx.fillStyle = '#6a6a7a';
        ctx.fillRect(sx+2, sy+2, TS-4, TS-4);
        // Crack lines
        ctx.strokeStyle = '#55556a';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(sx+8, sy+10); ctx.lineTo(sx+20, sy+22);
        ctx.moveTo(sx+28, sy+8); ctx.lineTo(sx+35, sy+18);
        ctx.stroke();
        // HP crack overlay
        this._drawCrack(ctx, sx, sy, TS, tx, ty);
        break;

      case TILE.TREE:
        // Ground patch
        ctx.fillStyle = '#5a7a3a';
        ctx.fillRect(sx, sy, TS, TS);
        // Trunk
        ctx.fillStyle = '#6b4c2a';
        ctx.fillRect(sx + TS*0.37, sy + TS*0.55, TS*0.26, TS*0.42);
        // Canopy (3 overlapping circles)
        this._drawTreeCanopy(ctx, sx + TS*0.5, sy + TS*0.32, TS*0.42);
        this._drawCrack(ctx, sx, sy, TS, tx, ty);
        break;

      case TILE.BUSH:
        ctx.fillStyle = '#5a7a3a';
        ctx.fillRect(sx, sy, TS, TS);
        // Bush blob
        ctx.fillStyle = '#2d6e3a';
        ctx.beginPath();
        ctx.ellipse(sx+TS*0.5, sy+TS*0.55, TS*0.38, TS*0.28, 0, 0, Math.PI*2);
        ctx.fill();
        // Berries
        ctx.fillStyle = '#e03030';
        for (let b = 0; b < 4; b++) {
          const bx = sx + [10, 20, 30, 36][b];
          const by = sy + [24, 20, 26, 22][b];
          ctx.beginPath(); ctx.arc(bx, by, 3, 0, Math.PI*2); ctx.fill();
        }
        break;

      case TILE.CAMPFIRE: {
        ctx.fillStyle = '#5a7a3a';
        ctx.fillRect(sx, sy, TS, TS);
        // Stone ring
        ctx.fillStyle = '#888';
        ctx.beginPath(); ctx.ellipse(sx+TS*0.5, sy+TS*0.6, TS*0.22, TS*0.14, 0, 0, Math.PI*2); ctx.fill();
        // Logs
        ctx.strokeStyle = '#5a3a18'; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.moveTo(sx+TS*0.35, sy+TS*0.65); ctx.lineTo(sx+TS*0.65, sy+TS*0.55); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(sx+TS*0.35, sy+TS*0.55); ctx.lineTo(sx+TS*0.65, sy+TS*0.65); ctx.stroke();
        // Flame animation
        const flicker = Math.sin(time * 8 + tx) * 3;
        const g = ctx.createRadialGradient(sx+TS*0.5, sy+TS*0.38+flicker, 2, sx+TS*0.5, sy+TS*0.44, 14);
        g.addColorStop(0, 'rgba(255,220,60,0.95)');
        g.addColorStop(0.5, 'rgba(255,100,20,0.75)');
        g.addColorStop(1, 'rgba(255,40,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.ellipse(sx+TS*0.5, sy+TS*0.42+flicker, 8, 12, 0, 0, Math.PI*2); ctx.fill();
        break;
      }

      case TILE.WALL:
        ctx.fillStyle = '#8a7a6a';
        ctx.fillRect(sx, sy, TS, TS);
        // Brick pattern
        for (let row = 0; row < 3; row++) {
          const off = (row % 2) * (TS/4);
          for (let col = 0; col < 3; col++) {
            ctx.fillStyle = (row+col)%2===0 ? '#7a6a5a' : '#6a5a4a';
            ctx.fillRect(sx + col*(TS/2-1) - off + 1, sy + row*(TS/3) + 1, TS/2-3, TS/3-2);
          }
        }
        // Shadow edge
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.fillRect(sx, sy, 3, TS); ctx.fillRect(sx, sy, TS, 3);
        break;

      default:
        ctx.fillStyle = '#333'; ctx.fillRect(sx, sy, TS, TS);
    }
  }

  _grassColor(tx, ty) {
    const v = ((tx * 1783 + ty * 2311) % 7);
    const l = 38 + v;
    return `hsl(112,${45+v}%,${l}%)`;
  }

  _drawGrassTuft(ctx, sx, sy, tx, ty) {
    const hash = (tx * 1234 + ty * 5678);
    if (hash % 5 !== 0) return;
    ctx.strokeStyle = `hsl(105,55%,${28 + (hash%5)*3}%)`;
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 3; i++) {
      const gx = sx + ((hash * 13 + i*97) % (TILE_SIZE - 8)) + 4;
      const gy = sy + ((hash * 7  + i*53) % (TILE_SIZE - 12)) + 6;
      ctx.beginPath();
      ctx.moveTo(gx, gy + 6); ctx.lineTo(gx, gy); ctx.stroke();
    }
  }

  _drawTreeCanopy(ctx, cx, cy, r) {
    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.beginPath(); ctx.ellipse(cx, cy + r*0.6, r*0.5, r*0.18, 0, 0, Math.PI*2); ctx.fill();
    // Layers
    const shades = ['#2d7a2a','#3a9a35','#4ab240'];
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = shades[i];
      const off = i * 4;
      ctx.beginPath();
      ctx.ellipse(cx + (i===0?-5:i===1?4:0), cy - off*0.5, r - i*3, r*0.85 - i*2, 0, 0, Math.PI*2);
      ctx.fill();
    }
  }

  _drawCrack(ctx, sx, sy, TS, tx, ty) {
    const hp = this.tileHp[ty][tx];
    const t = this.tiles[ty][tx];
    const info = MINEABLE[t];
    if (!info || hp < 0 || hp >= info.hp) return;
    const progress = 1 - hp / info.hp;
    ctx.fillStyle = `rgba(0,0,0,${progress * 0.55})`;
    ctx.fillRect(sx, sy, TS, TS);
    // Crack lines based on damage level
    ctx.strokeStyle = `rgba(0,0,0,${progress})`;
    ctx.lineWidth = 1;
    if (progress > 0.3) {
      ctx.beginPath(); ctx.moveTo(sx+TS*0.5, sy+4); ctx.lineTo(sx+4, sy+TS*0.7); ctx.stroke();
    }
    if (progress > 0.6) {
      ctx.beginPath(); ctx.moveTo(sx+TS*0.5, sy+4); ctx.lineTo(sx+TS-4, sy+TS*0.7); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(sx+5, sy+TS*0.5); ctx.lineTo(sx+TS-5, sy+TS*0.5); ctx.stroke();
    }
  }
}

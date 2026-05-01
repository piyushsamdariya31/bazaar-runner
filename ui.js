/**
 * ui.js
 * HUD rendering: health/hunger/stamina bars, inventory hotbar, minimap,
 * day/night indicator, wave counter, crafting popup, notifications.
 *
 * All HUD is drawn on the game canvas (no DOM elements except the crafting overlay).
 */

'use strict';

class UI {
  constructor(canvas) {
    this.canvas  = canvas;
    this.ctx     = canvas.getContext('2d');
    this.W       = canvas.width;
    this.H       = canvas.height;

    // Notification (toast) queue
    this._toasts = []; // { msg, type:'info'|'warn'|'danger', timer }

    // Crafting UI open state
    this.craftingOpen = false;
    this.selectedRecipeIdx = 0;

    // Particle system
    this.particles = []; // {x,y,vx,vy,life,maxLife,color,r}

    // Attack flash
    this._attackFlash = 0;
  }

  resize(w, h) { this.W = w; this.H = h; }

  // ── NOTIFICATIONS ────────────────────────────────────────────────────────────
  notify(msg, type = 'info') {
    this._toasts.push({ msg, type, timer: 2.8 });
    if (this._toasts.length > 5) this._toasts.shift();
  }

  // ── PARTICLES ────────────────────────────────────────────────────────────────
  spawnParticles(wx, wy, camX, camY, count, color, type = 'spark') {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 40 + Math.random() * 100;
      const life  = 0.4 + Math.random() * 0.5;
      this.particles.push({
        x:    wx - camX,
        y:    wy - camY,
        vx:   Math.cos(angle) * speed,
        vy:   Math.sin(angle) * speed - (type === 'mine' ? 60 : 20),
        life, maxLife: life,
        color,
        r: type === 'mine' ? 4 + Math.random() * 4 : 2 + Math.random() * 3,
        gravity: type === 'mine' ? 150 : 80,
      });
    }
  }

  triggerAttackFlash() { this._attackFlash = 0.12; }

  // ── UPDATE ────────────────────────────────────────────────────────────────────
  update(dt) {
    // Toasts
    for (let i = this._toasts.length - 1; i >= 0; i--) {
      this._toasts[i].timer -= dt;
      if (this._toasts[i].timer <= 0) this._toasts.splice(i, 1);
    }
    // Particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) { this.particles.splice(i, 1); continue; }
      p.x  += p.vx * dt;
      p.y  += p.vy * dt;
      p.vy += p.gravity * dt;
    }
    if (this._attackFlash > 0) this._attackFlash -= dt;
  }

  // ── DRAW EVERYTHING ───────────────────────────────────────────────────────────
  /**
   * @param {Player} player
   * @param {World} world
   * @param {EnemyManager} enemyManager
   * @param {number} dayFraction 0..1 (0=midnight, 0.5=noon, 1=midnight)
   * @param {number} wave
   * @param {number} time
   * @param {boolean} buildMode
   * @param {number|null} mouseWX  world mouse X
   * @param {number|null} mouseWY
   * @param {number} camX
   * @param {number} camY
   */
  draw(player, world, enemyManager, dayFraction, wave, time, buildMode, mouseWX, mouseWY, camX, camY) {
    const ctx = this.ctx;

    // ── Particles ──
    for (const p of this.particles) {
      const alpha = p.life / p.maxLife;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r * alpha, 0, Math.PI*2); ctx.fill();
      ctx.restore();
    }

    // ── Build mode tile preview ──
    if (buildMode && mouseWX !== null) {
      const { tx, ty } = world.tileAt(mouseWX, mouseWY);
      const canPlace = !world.isSolid(tx, ty);
      const sx = tx * TILE_SIZE - camX;
      const sy = ty * TILE_SIZE - camY;
      ctx.save();
      ctx.globalAlpha = 0.45;
      ctx.fillStyle = canPlace ? '#4ade80' : '#ef4444';
      ctx.fillRect(sx, sy, TILE_SIZE, TILE_SIZE);
      ctx.strokeStyle = canPlace ? '#22c55e' : '#dc2626';
      ctx.lineWidth = 2;
      ctx.strokeRect(sx, sy, TILE_SIZE, TILE_SIZE);
      ctx.restore();
    }

    // ── Mine range indicator when holding tool ──
    if (!buildMode && player.inventory.selectedType === 'tool') {
      const px = player.x - camX, py = player.y - camY;
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.setLineDash([4,6]);
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(px, py, player.mineRange, 0, Math.PI*2); ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // ── Attack flash (red vignette) ──
    if (this._attackFlash > 0) {
      const g = ctx.createRadialGradient(this.W/2, this.H/2, this.H*0.2, this.W/2, this.H/2, this.H*0.75);
      g.addColorStop(0, 'transparent');
      g.addColorStop(1, `rgba(239,68,68,${this._attackFlash * 4})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, this.W, this.H);
    }

    // ── Top-left stats ──
    this._drawBars(ctx, player, time);

    // ── Bottom hotbar ──
    this._drawHotbar(ctx, player);

    // ── Top indicators ──
    this._drawTopIndicators(ctx, dayFraction, wave, enemyManager.count, time);

    // ── Minimap ──
    this._drawMinimap(ctx, player, world, enemyManager);

    // ── Toasts ──
    this._drawToasts(ctx);

    // ── Crafting UI ──
    if (this.craftingOpen) {
      this._drawCraftingUI(ctx, player);
    }
  }

  // ── BARS ─────────────────────────────────────────────────────────────────────
  _drawBars(ctx, player, time) {
    const x = 16, y = 16;
    const W = 180, H = 14, gap = 6;

    const bars = [
      { label:'❤ HP',     val:player.hp,      max:player.maxHp,      color:'#ef4444', bg:'#7f1d1d' },
      { label:'🍗 Hunger', val:player.hunger,  max:player.maxHunger,  color:'#f59e0b', bg:'#78350f' },
      { label:'⚡ Stamina',val:player.stamina, max:player.maxStamina, color:'#38bdf8', bg:'#0c4a6e' },
    ];

    ctx.save();
    bars.forEach((b, i) => {
      const by = y + i * (H + gap + 10);
      // Background
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.beginPath(); ctx.roundRect(x-2, by-2, W+4, H+4, 4); ctx.fill();
      // Empty bar
      ctx.fillStyle = b.bg;
      ctx.beginPath(); ctx.roundRect(x, by, W, H, 3); ctx.fill();
      // Filled bar
      const fillW = Math.max(0, (b.val / b.max) * W);

      // Pulsing on low HP
      let alpha = 1;
      if (b.label.includes('HP') && player.hp < player.maxHp * 0.3) {
        alpha = 0.6 + 0.4 * Math.sin(time * 5);
      }
      ctx.globalAlpha = alpha;
      ctx.fillStyle = b.color;
      const grad = ctx.createLinearGradient(x, by, x, by+H);
      grad.addColorStop(0, b.color);
      grad.addColorStop(1, b.bg);
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.roundRect(x, by, fillW, H, 3); ctx.fill();
      ctx.globalAlpha = 1;

      // Label
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 11px Rajdhani, sans-serif';
      ctx.shadowColor = '#000'; ctx.shadowBlur = 4;
      ctx.fillText(b.label, x + W + 8, by + H - 2);
      ctx.shadowBlur = 0;

      // Value text
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      ctx.font = '10px Rajdhani, sans-serif';
      ctx.fillText(`${Math.ceil(b.val)}/${b.max}`, x + 4, by + H - 2);
    });
    ctx.restore();
  }

  // ── HOTBAR ────────────────────────────────────────────────────────────────────
  _drawHotbar(ctx, player) {
    const slots = player.inventory.slots;
    const size  = 56, gap = 6;
    const totalW = slots * (size + gap) - gap;
    const startX = (this.W - totalW) / 2;
    const y = this.H - size - 14;

    ctx.save();
    ctx.shadowColor = '#000'; ctx.shadowBlur = 12;

    for (let i = 0; i < slots; i++) {
      const sx = startX + i * (size + gap);
      const selected = i === player.inventory.selected;

      // Slot background
      ctx.fillStyle = selected ? 'rgba(74,222,128,0.22)' : 'rgba(10,15,20,0.75)';
      ctx.beginPath(); ctx.roundRect(sx, y, size, size, 8); ctx.fill();

      // Border
      ctx.strokeStyle = selected ? '#4ade80' : 'rgba(255,255,255,0.15)';
      ctx.lineWidth   = selected ? 2.5 : 1;
      ctx.beginPath(); ctx.roundRect(sx, y, size, size, 8); ctx.stroke();

      // Item
      const slot = player.inventory.items[i];
      if (slot) {
        // Item icon (emoji)
        ctx.font = '26px sans-serif';
        ctx.shadowBlur = 0;
        ctx.fillText(slot.itemDef.icon, sx + 13, y + 36);

        // Quantity
        if (slot.qty > 1) {
          ctx.font = 'bold 12px Rajdhani, sans-serif';
          ctx.fillStyle = '#fff';
          ctx.shadowColor = '#000'; ctx.shadowBlur = 4;
          ctx.fillText(slot.qty, sx + size - 16, y + size - 6);
        }
      }

      // Slot number
      ctx.font = '10px Rajdhani, sans-serif';
      ctx.fillStyle = 'rgba(255,255,255,0.4)';
      ctx.shadowBlur = 0;
      ctx.fillText(i + 1, sx + 5, y + 13);
    }

    ctx.shadowBlur = 0;
    ctx.restore();
  }

  // ── TOP INDICATORS ────────────────────────────────────────────────────────────
  _drawTopIndicators(ctx, dayFraction, wave, enemyCount, time) {
    ctx.save();

    // Day/night indicator (centred top)
    const isNight  = dayFraction < 0.25 || dayFraction > 0.75;
    const icon     = isNight ? '🌙' : '☀️';
    const label    = isNight ? 'NIGHT' : 'DAY';
    const col      = isNight ? '#818cf8' : '#fde68a';

    const cx = this.W / 2;
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.beginPath(); ctx.roundRect(cx - 64, 12, 128, 36, 10); ctx.fill();

    ctx.font = '22px sans-serif';
    ctx.fillText(icon, cx - 56, 40);

    ctx.font = 'bold 16px Rajdhani, sans-serif';
    ctx.fillStyle = col;
    ctx.fillText(label, cx - 20, 38);

    // Sun/moon arc
    const arcW = 52;
    ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.globalAlpha = 0.4;
    ctx.beginPath();
    // 0=midnight, 0.5=noon
    const sunX = cx - 56 + 5 + (dayFraction % 1) * arcW;
    ctx.arc(sunX, 48, 3, 0, Math.PI*2);
    ctx.fillStyle = col; ctx.globalAlpha = 0.8;
    ctx.fill(); ctx.globalAlpha = 1;

    // Wave indicator (top-right)
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.beginPath(); ctx.roundRect(this.W - 180, 12, 168, 42, 10); ctx.fill();

    ctx.font = 'bold 14px Rajdhani, sans-serif';
    ctx.fillStyle = '#f59e0b';
    ctx.fillText(`⚔ WAVE ${wave}`, this.W - 172, 30);

    ctx.font = '12px Rajdhani, sans-serif';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(`Enemies: ${enemyCount}`, this.W - 172, 47);

    ctx.restore();
  }

  // ── MINIMAP ───────────────────────────────────────────────────────────────────
  _drawMinimap(ctx, player, world, enemyManager) {
    const MM_SIZE = 140;
    const MM_X    = this.W - MM_SIZE - 14;
    const MM_Y    = 68;
    const scale   = MM_SIZE / (world.width * TILE_SIZE);

    ctx.save();
    // Background
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.beginPath(); ctx.roundRect(MM_X-2, MM_Y-2, MM_SIZE+4, MM_SIZE+4, 8); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.15)'; ctx.lineWidth = 1;
    ctx.stroke();

    // Clip to minimap bounds
    ctx.beginPath(); ctx.rect(MM_X, MM_Y, MM_SIZE, MM_SIZE); ctx.clip();

    // Draw tiles (sampled)
    const step = 2; // sample every 2 tiles for performance
    for (let ty = 0; ty < world.height; ty += step) {
      for (let tx = 0; tx < world.width; tx += step) {
        const t = world.getTile(tx, ty);
        ctx.fillStyle = this._minimapColor(t);
        ctx.fillRect(
          MM_X + tx * TILE_SIZE * scale,
          MM_Y + ty * TILE_SIZE * scale,
          Math.ceil(TILE_SIZE * scale * step),
          Math.ceil(TILE_SIZE * scale * step),
        );
      }
    }

    // Enemies
    ctx.fillStyle = '#ef4444';
    for (const e of enemyManager.enemies) {
      ctx.beginPath();
      ctx.arc(MM_X + e.x * scale, MM_Y + e.y * scale, 2.5, 0, Math.PI*2);
      ctx.fill();
    }

    // Player dot
    ctx.fillStyle = '#4ade80';
    ctx.beginPath();
    ctx.arc(MM_X + player.x * scale, MM_Y + player.y * scale, 4, 0, Math.PI*2);
    ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke();

    ctx.restore();
  }

  _minimapColor(t) {
    switch (t) {
      case TILE.GRASS:       return '#3a7a28';
      case TILE.WATER:       return '#3b82f6';
      case TILE.DEEP_WATER:  return '#1d4ed8';
      case TILE.SAND:        return '#c2a05a';
      case TILE.STONE:       return '#6b7280';
      case TILE.TREE:        return '#166534';
      case TILE.BUSH:        return '#15803d';
      case TILE.CAMPFIRE:    return '#f59e0b';
      case TILE.WALL:        return '#8a7a6a';
      default:               return '#111';
    }
  }

  // ── TOASTS ────────────────────────────────────────────────────────────────────
  _drawToasts(ctx) {
    ctx.save();
    const typeColors = { info: '#4ade80', warn: '#f59e0b', danger: '#ef4444' };
    this._toasts.forEach((toast, i) => {
      const alpha = Math.min(1, toast.timer * 3);
      const yOff  = this.H * 0.1 + i * 36;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = 'rgba(10,15,20,0.88)';
      const tw = ctx.measureText(toast.msg).width + 40;
      ctx.beginPath();
      ctx.roundRect(this.W/2 - tw/2, yOff - 14, tw, 28, 8);
      ctx.fill();
      ctx.strokeStyle = typeColors[toast.type] || '#4ade80';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = typeColors[toast.type] || '#4ade80';
      ctx.font = 'bold 14px Rajdhani, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(toast.msg, this.W/2, yOff + 5);
    });
    ctx.textAlign = 'left';
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  // ── CRAFTING UI ───────────────────────────────────────────────────────────────
  _drawCraftingUI(ctx, player) {
    const W = 360, H = 380;
    const x = (this.W - W) / 2;
    const y = (this.H - H) / 2;

    ctx.save();

    // Panel
    ctx.fillStyle = 'rgba(10,15,20,0.95)';
    ctx.beginPath(); ctx.roundRect(x, y, W, H, 14); ctx.fill();
    ctx.strokeStyle = 'rgba(74,222,128,0.35)'; ctx.lineWidth = 1.5;
    ctx.stroke();

    // Title
    ctx.fillStyle = '#4ade80';
    ctx.font = 'bold 20px Rajdhani, sans-serif';
    ctx.fillText('⚒ Crafting Table', x + 20, y + 34);

    // Resources summary
    ctx.font = '13px Rajdhani, sans-serif';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(
      `Wood: ${player.inventory.count('WOOD')}  Stone: ${player.inventory.count('STONE')}  Food: ${player.inventory.count('FOOD')}`,
      x + 20, y + 58,
    );

    // Divider
    ctx.strokeStyle = 'rgba(255,255,255,0.08)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x+16, y+66); ctx.lineTo(x+W-16, y+66); ctx.stroke();

    // Recipe list
    RECIPES.forEach((recipe, i) => {
      const ry = y + 80 + i * 58;
      const isSelected = i === this.selectedRecipeIdx;
      const canCraft   = CRAFTING.canCraft(player.inventory, recipe);

      // Row background
      ctx.fillStyle = isSelected ? 'rgba(74,222,128,0.12)' : 'rgba(255,255,255,0.03)';
      ctx.beginPath(); ctx.roundRect(x+12, ry, W-24, 50, 8); ctx.fill();
      if (isSelected) {
        ctx.strokeStyle = 'rgba(74,222,128,0.4)'; ctx.lineWidth = 1;
        ctx.stroke();
      }

      // Output icon
      ctx.font = '24px sans-serif';
      ctx.fillText(ITEMS[recipe.output.itemId].icon, x + 22, ry + 32);

      // Name
      ctx.font = `bold 14px Rajdhani, sans-serif`;
      ctx.fillStyle = canCraft ? '#e2e8f0' : '#4b5563';
      ctx.fillText(recipe.label, x + 54, ry + 20);

      // Cost
      ctx.font = '12px Rajdhani, sans-serif';
      ctx.fillStyle = canCraft ? '#6ee7b7' : '#6b7280';
      const costStr = recipe.inputs.map(inp => `${ITEMS[inp.itemId].icon}×${inp.qty}`).join('  ');
      ctx.fillText(costStr, x + 54, ry + 38);

      // Craft button hint
      if (isSelected && canCraft) {
        ctx.fillStyle = '#4ade80';
        ctx.font = 'bold 12px Rajdhani, sans-serif';
        ctx.fillText('[ENTER] Craft', x + W - 110, ry + 28);
      }
    });

    // Footer hint
    ctx.fillStyle = '#4b5563';
    ctx.font = '12px Rajdhani, sans-serif';
    ctx.fillText('↑↓ Navigate   ENTER Craft   C/ESC Close', x + 16, y + H - 14);

    ctx.restore();
  }

  // ── NIGHT LIGHTING OVERLAY ────────────────────────────────────────────────────
  /**
   * Draw the darkness overlay for night. Call AFTER world drawing.
   * @param {number} dayFraction
   * @param {Player} player
   * @param {World} world
   * @param {number} camX @param {number} camY
   */
  drawNightOverlay(ctx, dayFraction, player, world, camX, camY) {
    // dayFraction: 0=midnight 0.5=noon 1=midnight (wraps)
    // Night is 0..0.25 and 0.75..1
    let darkness = 0;
    if (dayFraction < 0.25) {
      darkness = 0.85 - dayFraction * 2 * 0.45; // darkest at 0 (midnight)
    } else if (dayFraction > 0.75) {
      darkness = (dayFraction - 0.75) * 2 * 0.85;
    }
    if (darkness <= 0) return;

    ctx.save();

    // Full dark overlay
    ctx.fillStyle = `rgba(10,14,30,${darkness * 0.92})`;
    ctx.fillRect(0, 0, this.W, this.H);

    // Light circles around campfires
    const camTX = Math.floor(camX / TILE_SIZE);
    const camTY = Math.floor(camY / TILE_SIZE);
    const visW  = Math.ceil(this.W / TILE_SIZE) + 2;
    const visH  = Math.ceil(this.H / TILE_SIZE) + 2;

    ctx.globalCompositeOperation = 'destination-out';
    for (let ty = camTY; ty < camTY + visH; ty++) {
      for (let tx = camTX; tx < camTX + visW; tx++) {
        if (world.getTile(tx, ty) === TILE.CAMPFIRE) {
          const sx = tx * TILE_SIZE + TILE_SIZE/2 - camX;
          const sy = ty * TILE_SIZE + TILE_SIZE/2 - camY;
          const g = ctx.createRadialGradient(sx, sy, 8, sx, sy, 140);
          g.addColorStop(0, `rgba(0,0,0,${darkness})`);
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.arc(sx, sy, 140, 0, Math.PI*2); ctx.fill();
        }
      }
    }

    // Player torch light
    const px = player.x - camX, py = player.y - camY;
    const pg = ctx.createRadialGradient(px, py, 10, px, py, 110);
    pg.addColorStop(0, `rgba(0,0,0,${darkness * 0.9})`);
    pg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = pg;
    ctx.beginPath(); ctx.arc(px, py, 110, 0, Math.PI*2); ctx.fill();

    ctx.globalCompositeOperation = 'source-over';
    ctx.restore();
  }
}

/**
 * player.js
 * Player class: movement, stats (HP/hunger/stamina), inventory, mining, building, combat.
 */

'use strict';

// ── Inventory ─────────────────────────────────────────────────────────────────
class Inventory {
  constructor(slots = 5) {
    this.slots = slots;
    // Each slot: { itemDef, qty } or null
    this.items = new Array(slots).fill(null);
    this.selected = 0; // active hotbar slot index
  }

  /** Count total qty of an itemId across all slots */
  count(itemId) {
    let total = 0;
    for (const slot of this.items) {
      if (slot && slot.itemDef.id === itemId) total += slot.qty;
    }
    return total;
  }

  /** Add qty of an item. Returns leftover qty that didn't fit. */
  add(itemDef, qty) {
    let remaining = qty;
    // Try to stack first
    if (itemDef.stackable) {
      for (const slot of this.items) {
        if (!slot || slot.itemDef.id !== itemDef.id) continue;
        const space = itemDef.maxStack - slot.qty;
        const toAdd = Math.min(space, remaining);
        slot.qty += toAdd;
        remaining -= toAdd;
        if (remaining <= 0) return 0;
      }
    }
    // Fill empty slots
    for (let i = 0; i < this.slots; i++) {
      if (this.items[i] !== null) continue;
      const toAdd = Math.min(itemDef.maxStack, remaining);
      this.items[i] = { itemDef, qty: toAdd };
      remaining -= toAdd;
      if (remaining <= 0) return 0;
    }
    return remaining; // leftover
  }

  /** Remove qty of itemId. Returns how much was actually removed. */
  remove(itemId, qty) {
    let toRemove = qty;
    for (let i = this.slots - 1; i >= 0; i--) {
      const slot = this.items[i];
      if (!slot || slot.itemDef.id !== itemId) continue;
      const removed = Math.min(slot.qty, toRemove);
      slot.qty -= removed;
      toRemove -= removed;
      if (slot.qty <= 0) this.items[i] = null;
      if (toRemove <= 0) break;
    }
    return qty - toRemove;
  }

  get selectedItem() { return this.items[this.selected]; }

  /** Mining power of selected tool (defaults to 1) */
  get miningPower() {
    const slot = this.selectedItem;
    if (!slot) return 1;
    return slot.itemDef.miningPower || 1;
  }

  /** Attack damage of selected item */
  get attackDamage() {
    const slot = this.selectedItem;
    if (!slot) return 3; // fist
    return slot.itemDef.damage || 3;
  }

  /** Item type of selected item */
  get selectedType() {
    const slot = this.selectedItem;
    return slot ? slot.itemDef.type : 'none';
  }
}

// ── Player class ──────────────────────────────────────────────────────────────
class Player {
  /**
   * @param {number} wx  world-pixel X of spawn
   * @param {number} wy  world-pixel Y of spawn
   */
  constructor(wx, wy) {
    // World position (centre of player)
    this.x = wx;
    this.y = wy;
    this.w = 28; // collision box
    this.h = 28;

    // Stats
    this.maxHp      = 100;
    this.hp         = 100;
    this.maxHunger  = 100;
    this.hunger     = 100;
    this.maxStamina = 100;
    this.stamina    = 100;

    // Hunger drain
    this._hungerTimer  = 0;
    this._staminaTimer = 0;

    // Movement speeds (px/s)
    this.walkSpeed = 160;
    this.runSpeed  = 270;

    // Facing direction in radians (for drawing)
    this.angle = 0;

    // Walk animation frame
    this.walkFrame = 0;
    this._walkAnim  = 0; // timer

    // Mining range in pixels
    this.mineRange = TILE_SIZE * 2.2;

    // Mining cooldown
    this._mineCooldown = 0;
    this.mineInterval  = 0.35; // seconds between mine hits

    // Attack cooldown
    this._attackCooldown = 0;
    this.attackInterval  = 0.4;

    // Hurt flash
    this._hurtTimer = 0;
    this.HURT_DUR   = 0.25;

    // Death
    this.dead = false;

    // Inventory
    this.inventory = new Inventory(5);
    // Start with some resources
    this.inventory.add(ITEMS.WOOD,  5);
    this.inventory.add(ITEMS.STONE, 3);

    // Build mode
    this.buildMode  = false;
    this.buildItem  = null; // itemDef of placeable to place

    // Invincibility after being hit (prevents instant death)
    this._invincTimer = 0;
    this.INVINCIBLE_DUR = 0.6;

    // Score
    this.score    = 0;
    this.kills    = 0;
    this.survived = 0; // seconds

    // Velocity for knockback
    this.vx = 0;
    this.vy = 0;
  }

  // ── Update ──────────────────────────────────────────────────────────────────
  /**
   * @param {number} dt  delta time in seconds
   * @param {object} input  { left, right, up, down, run, mouseWX, mouseWY }
   * @param {World} world
   */
  update(dt, input, world) {
    if (this.dead) return;

    this.survived += dt;
    this.score = Math.floor(this.survived * 2 + this.kills * 50);

    // ── Knockback decay ──
    this.vx *= Math.pow(0.05, dt);
    this.vy *= Math.pow(0.05, dt);

    // ── Movement ──
    let dx = 0, dy = 0;
    const speed = (input.run && this.stamina > 0) ? this.runSpeed : this.walkSpeed;

    if (input.left)  dx -= 1;
    if (input.right) dx += 1;
    if (input.up)    dy -= 1;
    if (input.down)  dy += 1;

    // Normalise diagonal
    if (dx !== 0 && dy !== 0) { dx *= 0.707; dy *= 0.707; }

    const moving = dx !== 0 || dy !== 0;
    if (moving) {
      this.angle = Math.atan2(dy, dx);
      this._walkAnim += dt * speed * 0.012;
      this.walkFrame = Math.floor(this._walkAnim) % 4;
    }

    // Apply knockback
    dx += this.vx * dt;
    dy += this.vy * dt;

    // Stamina
    if (input.run && moving) {
      this.stamina = Math.max(0, this.stamina - 30 * dt);
    } else {
      this.stamina = Math.min(this.maxStamina, this.stamina + 15 * dt);
    }

    // Hunger drain
    this._hungerTimer += dt;
    if (this._hungerTimer >= 8) {
      this._hungerTimer = 0;
      this.hunger = Math.max(0, this.hunger - 3);
    }
    if (this.hunger <= 0) {
      this.hp = Math.max(1, this.hp - 2 * dt);
    }

    // Move with collision
    this._move(dx * speed * dt, 0, world);
    this._move(0, dy * speed * dt, world);

    // Timers
    if (this._mineCooldown   > 0) this._mineCooldown   -= dt;
    if (this._attackCooldown > 0) this._attackCooldown -= dt;
    if (this._hurtTimer      > 0) this._hurtTimer      -= dt;
    if (this._invincTimer    > 0) this._invincTimer     -= dt;

    // Death check
    if (this.hp <= 0) { this.hp = 0; this.dead = true; }
  }

  /** Axis-aligned collision resolution */
  _move(dx, dy, world) {
    this.x += dx;
    this.y += dy;

    const TS = TILE_SIZE;
    const half = 12; // collision radius

    // Check four corners
    const corners = [
      { x: this.x - half, y: this.y - half },
      { x: this.x + half, y: this.y - half },
      { x: this.x - half, y: this.y + half },
      { x: this.x + half, y: this.y + half },
    ];

    let pushX = 0, pushY = 0;
    for (const c of corners) {
      const tx = Math.floor(c.x / TS);
      const ty = Math.floor(c.y / TS);
      if (!world.isSolid(tx, ty)) continue;

      // Push out of tile
      const tileLeft  = tx * TS;
      const tileRight = tileLeft + TS;
      const tileTop   = ty * TS;
      const tileBot   = tileTop + TS;

      if (dx > 0) pushX = Math.min(pushX, tileLeft  - (this.x + half));
      if (dx < 0) pushX = Math.max(pushX, tileRight - (this.x - half));
      if (dy > 0) pushY = Math.min(pushY, tileTop   - (this.y + half));
      if (dy < 0) pushY = Math.max(pushY, tileBot   - (this.y - half));
    }
    if (dx !== 0 && pushX !== 0) this.x += pushX;
    if (dy !== 0 && pushY !== 0) this.y += pushY;
  }

  // ── Mining / Interaction ────────────────────────────────────────────────────
  /**
   * Called when player left-clicks in world.
   * Returns particle info or null.
   */
  tryMine(wx, wy, world) {
    if (this._mineCooldown > 0) return null;
    const dist = Math.hypot(wx - this.x, wy - this.y);
    if (dist > this.mineRange) return null;

    const { tx, ty } = world.tileAt(wx, wy);
    const drop = world.mineTile(tx, ty, this.inventory.miningPower);
    this._mineCooldown = this.mineInterval;

    if (drop) {
      const itemDef = ITEMS[drop.itemId];
      if (itemDef) this.inventory.add(itemDef, drop.qty);
      return { type:'mine', tx, ty, item: drop.itemId };
    }
    // Partially hit – show sparks
    const t = world.getTile(tx, ty);
    if (t !== TILE.GRASS && t !== TILE.WATER && t !== TILE.SAND && t !== TILE.DEEP_WATER) {
      return { type:'spark', tx, ty };
    }
    return null;
  }

  // ── Building ────────────────────────────────────────────────────────────────
  /** Try to place the selected buildable item */
  tryPlace(wx, wy, world) {
    const slot = this.inventory.selectedItem;
    if (!slot || slot.itemDef.type !== 'placeable') return false;

    const { tx, ty } = world.tileAt(wx, wy);
    const tileId = slot.itemDef.id === 'CAMPFIRE' ? TILE.CAMPFIRE : TILE.WALL;

    if (!world.placeTile(tx, ty, tileId)) return false;
    this.inventory.remove(slot.itemDef.id, 1);
    return true;
  }

  // ── Combat ──────────────────────────────────────────────────────────────────
  /** Returns attack circle { x, y, r, dmg } or null if on cooldown */
  tryAttack() {
    if (this._attackCooldown > 0) return null;
    this._attackCooldown = this.attackInterval;
    const reach = 48;
    return {
      x:   this.x + Math.cos(this.angle) * reach,
      y:   this.y + Math.sin(this.angle) * reach,
      r:   36,
      dmg: this.inventory.attackDamage,
    };
  }

  // ── Taking damage ────────────────────────────────────────────────────────────
  takeDamage(amount, fromX, fromY) {
    if (this._invincTimer > 0 || this.dead) return;
    this.hp = Math.max(0, this.hp - amount);
    this._hurtTimer   = this.HURT_DUR;
    this._invincTimer = this.INVINCIBLE_DUR;

    // Knockback away from source
    const angle = Math.atan2(this.y - fromY, this.x - fromX);
    this.vx += Math.cos(angle) * 200;
    this.vy += Math.sin(angle) * 200;

    if (this.hp <= 0) this.dead = true;
  }

  /** Eat food from inventory */
  eat() {
    const slot = this.inventory.selectedItem;
    if (!slot || slot.itemDef.type !== 'food') return false;
    this.hunger = Math.min(this.maxHunger, this.hunger + slot.itemDef.healAmount);
    this.hp     = Math.min(this.maxHp, this.hp + slot.itemDef.healAmount * 0.5);
    this.inventory.remove(slot.itemDef.id, 1);
    return true;
  }

  // ── Rendering ────────────────────────────────────────────────────────────────
  /**
   * Draw the player at screen position (sx, sy).
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} sx  screen X
   * @param {number} sy  screen Y
   * @param {number} time elapsed seconds
   */
  draw(ctx, sx, sy, time) {
    if (this.dead) return;

    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(this.angle + Math.PI/2);

    // Hurt flash
    const hurt = this._hurtTimer > 0;
    const alpha = hurt ? (Math.sin(time * 30) * 0.5 + 0.5) : 1;
    ctx.globalAlpha = alpha;

    // Walk bob
    const bob = Math.sin(this._walkAnim * Math.PI * 2) * 2;

    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath(); ctx.ellipse(0, 14+bob, 11, 5, 0, 0, Math.PI*2); ctx.fill();

    // Body
    ctx.fillStyle = hurt ? '#ff6060' : '#e8c880';
    ctx.beginPath();
    ctx.roundRect(-9, -12+bob, 18, 20, 4);
    ctx.fill();

    // Shirt
    ctx.fillStyle = hurt ? '#cc4040' : '#4a8fcc';
    ctx.fillRect(-8, -6+bob, 16, 10);

    // Head
    ctx.fillStyle = hurt ? '#ff8080' : '#f0c87a';
    ctx.beginPath();
    ctx.roundRect(-8, -22+bob, 16, 16, 5);
    ctx.fill();

    // Eyes
    ctx.fillStyle = '#1a1a2e';
    ctx.fillRect(-5, -19+bob, 3, 3);
    ctx.fillRect(2,  -19+bob, 3, 3);

    // Hair
    ctx.fillStyle = '#5a3a18';
    ctx.fillRect(-8, -22+bob, 16, 5);

    // Legs (animated)
    const legSwing = Math.sin(this._walkAnim * Math.PI * 2) * 6;
    ctx.fillStyle = '#3a5a8a';
    ctx.fillRect(-7,  8+bob - legSwing, 5, 10);
    ctx.fillRect( 2,  8+bob + legSwing, 5, 10);

    // Shoes
    ctx.fillStyle = '#2a1a0a';
    ctx.fillRect(-8, 16+bob - legSwing, 6, 4);
    ctx.fillRect( 2, 16+bob + legSwing, 6, 4);

    // Held item (selected tool/weapon display)
    this._drawHeldItem(ctx, bob);

    ctx.globalAlpha = 1;
    ctx.restore();
  }

  _drawHeldItem(ctx, bob) {
    const slot = this.inventory.selectedItem;
    if (!slot) return;
    const t = slot.itemDef.type;
    if (t === 'tool' || t === 'weapon') {
      ctx.save();
      ctx.translate(12, -2+bob);
      ctx.rotate(Math.PI * 0.25);
      // Simple pickaxe shape
      ctx.fillStyle = t === 'weapon' ? '#aaa' : (slot.itemDef.id === 'STONE_PICKAXE' ? '#888' : '#c8a060');
      ctx.fillRect(-2, -14, 4, 18); // handle
      ctx.fillRect(-6, -14, 10, 4); // head
      ctx.restore();
    }
  }
}

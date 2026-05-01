/**
 * enemies.js
 * Enemy class, AI (wander by day, chase at night), wave spawning system.
 */

'use strict';

// ── Enemy class ───────────────────────────────────────────────────────────────
class Enemy {
  /**
   * @param {number} wx  world-pixel X spawn
   * @param {number} wy  world-pixel Y spawn
   * @param {number} wave  current wave number (for scaling)
   */
  constructor(wx, wy, wave = 1) {
    this.x = wx;
    this.y = wy;
    this.w = 26; this.h = 26;

    // Scale with wave
    const scale = 1 + wave * 0.12;
    this.maxHp  = Math.floor(30 * scale);
    this.hp     = this.maxHp;
    this.speed  = 90 + wave * 8;
    this.damage = 8 + wave * 2;
    this.score  = 50 + wave * 10;

    // AI state: 'wander' | 'chase' | 'attack'
    this.state       = 'wander';
    this._wanderAngle = Math.random() * Math.PI * 2;
    this._wanderTimer = 0;
    this._attackTimer = 0;
    this.attackInterval = 1.0;

    // Knockback velocity
    this.vx = 0; this.vy = 0;

    // Hurt flash
    this._hurtTimer   = 0;
    this.HURT_DUR     = 0.2;

    // Alive flag
    this.dead = false;

    // Unique colour tint per enemy
    this.hue = 0 + Math.floor(Math.random() * 30);

    // Walk animation
    this._walkAnim = Math.random() * 10;
  }

  // ── Update ──────────────────────────────────────────────────────────────────
  /**
   * @param {number} dt      delta time in seconds
   * @param {Player} player
   * @param {World}  world
   * @param {boolean} isNight
   */
  update(dt, player, world, isNight) {
    if (this.dead) return;

    // Knockback decay
    this.vx *= Math.pow(0.05, dt);
    this.vy *= Math.pow(0.05, dt);

    this._wanderTimer -= dt;
    if (this._attackTimer > 0) this._attackTimer -= dt;
    if (this._hurtTimer   > 0) this._hurtTimer   -= dt;

    const distToPlayer = Math.hypot(player.x - this.x, player.y - this.y);
    const CHASE_RANGE  = isNight ? 600 : 180;
    const ATTACK_RANGE = 38;

    // ── State machine ──
    if (distToPlayer < ATTACK_RANGE) {
      this.state = 'attack';
    } else if (distToPlayer < CHASE_RANGE || isNight) {
      this.state = 'chase';
    } else {
      this.state = 'wander';
    }

    let moveX = 0, moveY = 0;

    switch (this.state) {
      case 'wander': {
        if (this._wanderTimer <= 0) {
          this._wanderAngle = Math.random() * Math.PI * 2;
          this._wanderTimer = 1.5 + Math.random() * 2;
        }
        moveX = Math.cos(this._wanderAngle);
        moveY = Math.sin(this._wanderAngle);
        break;
      }
      case 'chase': {
        const angle = Math.atan2(player.y - this.y, player.x - this.x);
        moveX = Math.cos(angle);
        moveY = Math.sin(angle);
        break;
      }
      case 'attack': {
        // Attack player
        if (!player.dead && this._attackTimer <= 0) {
          player.takeDamage(this.damage, this.x, this.y);
          this._attackTimer = this.attackInterval;
        }
        break;
      }
    }

    // Apply movement + knockback
    const spd = this.state === 'wander' ? this.speed * 0.45 : this.speed;
    const dx = moveX * spd * dt + this.vx * dt;
    const dy = moveY * spd * dt + this.vy * dt;

    this._walk(dx, dy, world);
    this._walkAnim += dt * spd * 0.012;
  }

  /** Move with simple tile collision */
  _walk(dx, dy, world) {
    const TS   = TILE_SIZE;
    const half = 11;

    this.x += dx;
    let pushX = 0;
    const cx1 = Math.floor((this.x - half) / TS), cx2 = Math.floor((this.x + half) / TS);
    const cy1 = Math.floor((this.y - half) / TS), cy2 = Math.floor((this.y + half) / TS);
    outerX: for (let tx = cx1; tx <= cx2; tx++) {
      for (let ty = cy1; ty <= cy2; ty++) {
        if (!world.isSolid(tx, ty)) continue;
        if (dx > 0) pushX = Math.min(pushX, tx * TS - (this.x + half));
        if (dx < 0) pushX = Math.max(pushX, (tx+1) * TS - (this.x - half));
      }
    }
    if (dx !== 0 && pushX !== 0) { this.x += pushX; this.vx = 0; }

    this.y += dy;
    let pushY = 0;
    const cx3 = Math.floor((this.x - half) / TS), cx4 = Math.floor((this.x + half) / TS);
    const cy3 = Math.floor((this.y - half) / TS), cy4 = Math.floor((this.y + half) / TS);
    for (let tx = cx3; tx <= cx4; tx++) {
      for (let ty = cy3; ty <= cy4; ty++) {
        if (!world.isSolid(tx, ty)) continue;
        if (dy > 0) pushY = Math.min(pushY, ty * TS - (this.y + half));
        if (dy < 0) pushY = Math.max(pushY, (ty+1) * TS - (this.y - half));
      }
    }
    if (dy !== 0 && pushY !== 0) { this.y += pushY; this.vy = 0; }
  }

  // ── Damage ──────────────────────────────────────────────────────────────────
  takeDamage(amount, fromX, fromY) {
    if (this.dead) return;
    this.hp -= amount;
    this._hurtTimer = this.HURT_DUR;
    const angle = Math.atan2(this.y - fromY, this.x - fromX);
    this.vx += Math.cos(angle) * 260;
    this.vy += Math.sin(angle) * 260;
    if (this.hp <= 0) { this.hp = 0; this.dead = true; }
  }

  // ── Rendering ────────────────────────────────────────────────────────────────
  /**
   * Draw enemy at screen position.
   */
  draw(ctx, camX, camY, time) {
    if (this.dead) return;
    const sx = Math.round(this.x - camX);
    const sy = Math.round(this.y - camY);

    const hurt = this._hurtTimer > 0;

    ctx.save();
    ctx.translate(sx, sy);

    const bob = Math.sin(this._walkAnim * Math.PI * 2) * 2;

    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath(); ctx.ellipse(0, 14, 12, 5, 0, 0, Math.PI*2); ctx.fill();

    // Body – zombie-ish green creature
    const bodyCol = hurt ? '#ff4040' : `hsl(${100 + this.hue},55%,28%)`;
    ctx.fillStyle = bodyCol;
    ctx.beginPath();
    ctx.roundRect(-10, -14 + bob, 20, 24, 5);
    ctx.fill();

    // Eye glow (red)
    ctx.fillStyle = hurt ? '#fff' : '#ff2020';
    const eyeGlow = ctx.createRadialGradient(-5, -12+bob, 1, -5, -12+bob, 5);
    eyeGlow.addColorStop(0, hurt ? '#fff' : '#ff4040');
    eyeGlow.addColorStop(1, 'transparent');
    ctx.fillStyle = eyeGlow;
    ctx.beginPath(); ctx.arc(-5, -12+bob, 5, 0, Math.PI*2); ctx.fill();
    ctx.fillStyle = eyeGlow;
    ctx.beginPath(); ctx.arc(5, -12+bob, 5, 0, Math.PI*2); ctx.fill();

    // Pupils
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(-5, -12+bob, 2.5, 0, Math.PI*2); ctx.fill();
    ctx.beginPath(); ctx.arc( 5, -12+bob, 2.5, 0, Math.PI*2); ctx.fill();
    ctx.fillStyle = '#000';
    ctx.beginPath(); ctx.arc(-5, -12+bob, 1.2, 0, Math.PI*2); ctx.fill();
    ctx.beginPath(); ctx.arc( 5, -12+bob, 1.2, 0, Math.PI*2); ctx.fill();

    // Legs
    ctx.fillStyle = `hsl(${90+this.hue},40%,20%)`;
    const legAnim = Math.sin(this._walkAnim * Math.PI * 2) * 5;
    ctx.fillRect(-8, 10+bob - legAnim, 6, 10);
    ctx.fillRect( 2, 10+bob + legAnim, 6, 10);

    // Arms
    ctx.strokeStyle = bodyCol; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-10, -4+bob); ctx.lineTo(-18, 4+bob + legAnim); ctx.stroke();
    ctx.beginPath(); ctx.moveTo( 10, -4+bob); ctx.lineTo( 18, 4+bob - legAnim); ctx.stroke();

    ctx.restore();

    // HP bar (only when damaged)
    if (this.hp < this.maxHp) {
      const bw = 36, bh = 5;
      const bx = sx - bw/2, by = sy - 26;
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(bx-1, by-1, bw+2, bh+2);
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(bx, by, bw, bh);
      ctx.fillStyle = '#22c55e';
      ctx.fillRect(bx, by, bw * (this.hp / this.maxHp), bh);
    }
  }
}

// ── EnemyManager class ────────────────────────────────────────────────────────
class EnemyManager {
  constructor() {
    this.enemies = [];
    this.wave    = 0;

    // Wave spawning state
    this._spawnQueue   = 0;  // enemies left to spawn this wave
    this._spawnTimer   = 0;
    this.SPAWN_INTERVAL = 2.5; // seconds between spawns

    // Night detection (passed from game)
    this._firstNightTriggered = false;
  }

  // ── Wave management ──────────────────────────────────────────────────────────
  startWave(wave) {
    this.wave       = wave;
    this._spawnQueue = 3 + wave * 2; // enemies per wave
    this._spawnTimer = 0;
  }

  /** @param {number} dt @param {Player} player @param {World} world @param {boolean} isNight */
  update(dt, player, world, isNight) {
    // Spawn queued enemies
    if (this._spawnQueue > 0) {
      this._spawnTimer -= dt;
      if (this._spawnTimer <= 0) {
        this._spawnTimer = this.SPAWN_INTERVAL;
        this._spawnOne(player, world);
        this._spawnQueue--;
      }
    }

    // Update living enemies
    let kills = 0;
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      e.update(dt, player, world, isNight);
      if (e.dead) {
        kills++;
        this.enemies.splice(i, 1);
      }
    }

    return kills;
  }

  /** Spawn one enemy at a random position around the player (outside view) */
  _spawnOne(player, world) {
    const attempts = 20;
    const minDist = 320, maxDist = 600;
    for (let i = 0; i < attempts; i++) {
      const angle = Math.random() * Math.PI * 2;
      const dist  = minDist + Math.random() * (maxDist - minDist);
      const wx    = player.x + Math.cos(angle) * dist;
      const wy    = player.y + Math.sin(angle) * dist;
      const { tx, ty } = world.tileAt(wx, wy);
      if (!world.isSolid(tx, ty)) {
        this.enemies.push(new Enemy(wx, wy, this.wave));
        return;
      }
    }
    // Fallback: spawn right at min dist
    const angle = Math.random() * Math.PI * 2;
    this.enemies.push(new Enemy(
      player.x + Math.cos(angle) * minDist,
      player.y + Math.sin(angle) * minDist,
      this.wave,
    ));
  }

  // ── Combat ───────────────────────────────────────────────────────────────────
  /**
   * Check if an attack circle hits any enemies.
   * @param {{x,y,r,dmg}} attackInfo
   * @returns {number} number of hits
   */
  checkAttack(attackInfo) {
    let hits = 0;
    for (const e of this.enemies) {
      if (e.dead) continue;
      const dist = Math.hypot(attackInfo.x - e.x, attackInfo.y - e.y);
      if (dist < attackInfo.r + 14) {
        e.takeDamage(attackInfo.dmg, attackInfo.x, attackInfo.y);
        hits++;
      }
    }
    return hits;
  }

  // ── Draw ─────────────────────────────────────────────────────────────────────
  draw(ctx, camX, camY, time) {
    for (const e of this.enemies) {
      e.draw(ctx, camX, camY, time);
    }
  }

  get count() { return this.enemies.length; }
  get allDead() { return this._spawnQueue <= 0 && this.enemies.length === 0; }
}

/**
 * game.js
 * Main game entry point: game loop, input handling, camera, day/night cycle,
 * wave system, audio (Web Audio API), and screen/state management.
 */

'use strict';

// ── Global singletons (accessible by other modules) ──────────────────────────
let CRAFTING; // CraftingSystem instance (initialised below)

// ── Audio (Web Audio API) ────────────────────────────────────────────────────
class AudioManager {
  constructor() {
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      this.enabled = true;
    } catch { this.enabled = false; }
    this.masterGain = this.enabled ? this.ctx.createGain() : null;
    if (this.masterGain) {
      this.masterGain.gain.value = 0.4;
      this.masterGain.connect(this.ctx.destination);
    }
  }

  _resume() {
    if (this.enabled && this.ctx.state === 'suspended') this.ctx.resume();
  }

  /** Play a simple tone with shape */
  _tone({ freq = 440, type = 'sine', vol = 0.25, dur = 0.15, attack = 0.01, decay = 0.1 } = {}) {
    if (!this.enabled) return;
    this._resume();
    const now = this.ctx.currentTime;
    const osc  = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(vol, now + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + attack + dur);
    osc.connect(gain); gain.connect(this.masterGain);
    osc.start(now); osc.stop(now + attack + dur + 0.05);
  }

  /** Noise burst */
  _noise(vol = 0.18, dur = 0.08) {
    if (!this.enabled) return;
    this._resume();
    const bufSize = this.ctx.sampleRate * dur;
    const buf     = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
    const data    = buf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) data[i] = Math.random() * 2 - 1;
    const src  = this.ctx.createBufferSource();
    const gain = this.ctx.createGain();
    src.buffer = buf;
    gain.gain.setValueAtTime(vol, this.ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, this.ctx.currentTime + dur);
    src.connect(gain); gain.connect(this.masterGain);
    src.start(); src.stop(this.ctx.currentTime + dur + 0.02);
  }

  playMine()    { this._noise(0.12, 0.07); this._tone({ freq:180, type:'square', vol:0.1, dur:0.05 }); }
  playPickup()  { this._tone({ freq:880, type:'sine', vol:0.18, dur:0.06, attack:0.005 }); this._tone({ freq:1100, type:'sine', vol:0.12, dur:0.06, attack:0.02 }); }
  playAttack()  { this._noise(0.2, 0.06); this._tone({ freq:120, type:'sawtooth', vol:0.15, dur:0.08 }); }
  playHurt()    { this._tone({ freq:220, type:'sawtooth', vol:0.3, dur:0.2, attack:0.005 }); }
  playDeath()   { [300,240,200,160].forEach((f,i) => { setTimeout(()=>this._tone({freq:f,type:'sawtooth',vol:0.35,dur:0.25}), i*120); }); }
  playCraft()   { [523,659,784].forEach((f,i) => { setTimeout(()=>this._tone({freq:f,type:'sine',vol:0.2,dur:0.12}), i*80); }); }
  playPlace()   { this._noise(0.08, 0.04); this._tone({ freq:350, type:'square', vol:0.1, dur:0.06 }); }
  playNight()   { this._tone({ freq:330, type:'sine', vol:0.15, dur:0.8, attack:0.4, decay:0.4 }); }
  playWaveStart(w) { [220, 330, 440].forEach((f,i) => { setTimeout(()=>this._tone({freq:f*w*0.1+f,type:'sawtooth',vol:0.2,dur:0.3}), i*150); }); }
}

// ── Input ────────────────────────────────────────────────────────────────────
class InputManager {
  constructor(canvas) {
    this.keys = {};
    this.mouse = { x: 0, y: 0, leftDown: false, rightDown: false, leftClick: false, rightClick: false };
    this._canvas = canvas;

    document.addEventListener('keydown', e => {
      if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight',' '].includes(e.key)) e.preventDefault();
      this.keys[e.key.toLowerCase()] = true;
      this.keys[e.code] = true;
    });
    document.addEventListener('keyup', e => {
      this.keys[e.key.toLowerCase()] = false;
      this.keys[e.code] = false;
    });

    canvas.addEventListener('mousemove', e => {
      const r = canvas.getBoundingClientRect();
      this.mouse.x = e.clientX - r.left;
      this.mouse.y = e.clientY - r.top;
    });
    canvas.addEventListener('mousedown', e => {
      if (e.button === 0) this.mouse.leftDown  = true;
      if (e.button === 2) this.mouse.rightDown = true;
    });
    canvas.addEventListener('mouseup', e => {
      if (e.button === 0) { this.mouse.leftDown  = false; this.mouse.leftClick  = true; }
      if (e.button === 2) { this.mouse.rightDown = false; this.mouse.rightClick = true; }
    });
    canvas.addEventListener('contextmenu', e => e.preventDefault());
  }

  /** Call once at end of frame to consume one-shot clicks */
  flush() {
    this.mouse.leftClick  = false;
    this.mouse.rightClick = false;
  }

  get input() {
    return {
      left:  this.keys['a'] || this.keys['arrowleft'],
      right: this.keys['d'] || this.keys['arrowright'],
      up:    this.keys['w'] || this.keys['arrowup'],
      down:  this.keys['s'] || this.keys['arrowdown'],
      run:   this.keys['shift'],
    };
  }
}

// ── Camera ────────────────────────────────────────────────────────────────────
class Camera {
  constructor(vw, vh) {
    this.x = 0; this.y = 0;
    this.vw = vw; this.vh = vh;
  }
  follow(tx, ty, worldW, worldH, dt) {
    const targetX = tx - this.vw / 2;
    const targetY = ty - this.vh / 2;
    const lerp = 1 - Math.pow(0.01, dt);
    this.x += (targetX - this.x) * lerp;
    this.y += (targetY - this.y) * lerp;
    // Clamp to world bounds
    const maxX = worldW * TILE_SIZE - this.vw;
    const maxY = worldH * TILE_SIZE - this.vh;
    this.x = Math.max(0, Math.min(maxX, this.x));
    this.y = Math.max(0, Math.min(maxY, this.y));
  }
}

// ── Game states ───────────────────────────────────────────────────────────────
const STATE = { MENU: 0, PLAYING: 1, PAUSED: 2, DEAD: 3 };

// ── Main Game class ───────────────────────────────────────────────────────────
class Game {
  constructor() {
    this.canvas = document.getElementById('game-canvas');
    this.ctx    = this.canvas.getContext('2d');

    // Resize canvas to window
    this._resize();
    window.addEventListener('resize', () => this._resize());

    // Modules
    this.audio  = new AudioManager();
    this.input  = new InputManager(this.canvas);

    // State
    this.state    = STATE.MENU;
    this.lastTime = 0;
    this.time     = 0; // total elapsed seconds

    // Day/Night
    // 0..1, 0.5 = noon, 0/1 = midnight. Full day = 240 seconds.
    this.dayFraction  = 0.5; // start at noon
    this.dayLength    = 240; // seconds per full day
    this._lastNight   = false;
    this._lastIsNight = false;

    // Wave state
    this.wave          = 0;
    this._waveActive   = false;
    this._waveEndDelay = 0;
    this._waveStarted  = false;

    // Key state tracking (for one-shot key presses)
    this._keyCooldowns = {};

    // Menu / screen elements
    this._bindMenuButtons();

    // Start loop
    requestAnimationFrame(t => this._loop(t));
  }

  _resize() {
    this.canvas.width  = window.innerWidth;
    this.canvas.height = window.innerHeight;
    if (this.ui) this.ui.resize(this.canvas.width, this.canvas.height);
    if (this.camera) { this.camera.vw = this.canvas.width; this.camera.vh = this.canvas.height; }
  }

  // ── Menu binding ─────────────────────────────────────────────────────────────
  _bindMenuButtons() {
    document.getElementById('btn-play').addEventListener('click', () => this._startGame());
    document.getElementById('btn-howto').addEventListener('click', () => {
      const p = document.getElementById('howto-panel');
      p.style.display = p.style.display === 'none' ? 'block' : 'none';
    });
    document.getElementById('btn-resume').addEventListener('click', () => this._resume());
    document.getElementById('btn-main-menu').addEventListener('click', () => this._goMenu());
    document.getElementById('btn-restart').addEventListener('click', () => this._startGame());
    document.getElementById('btn-go-menu').addEventListener('click', () => this._goMenu());
  }

  _showScreen(id) {
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    if (id) document.getElementById(id).classList.add('active');
  }

  // ── Game state transitions ────────────────────────────────────────────────────
  _startGame() {
    const W = 80, H = 80;
    const seed = Date.now();

    CRAFTING = new CraftingSystem();

    this.world        = new World(W, H, seed);
    const spawnX      = Math.floor(W/2) * TILE_SIZE + TILE_SIZE/2;
    const spawnY      = Math.floor(H/2) * TILE_SIZE + TILE_SIZE/2;
    this.player       = new Player(spawnX, spawnY);
    this.enemyManager = new EnemyManager();
    this.camera       = new Camera(this.canvas.width, this.canvas.height);
    this.camera.x     = spawnX - this.canvas.width/2;
    this.camera.y     = spawnY - this.canvas.height/2;
    this.ui           = new UI(this.canvas);

    this.dayFraction  = 0.5;
    this.time         = 0;
    this.wave         = 0;
    this._waveActive  = false;
    this._lastIsNight = false;

    this.state = STATE.PLAYING;
    this._showScreen(null);
    this.audio._resume();
  }

  _goMenu() {
    this.state = STATE.MENU;
    this._showScreen('main-menu');
  }

  _resume() {
    this.state = STATE.PLAYING;
    this._showScreen(null);
    this.lastTime = performance.now();
  }

  _die() {
    this.state = STATE.DEAD;
    const s = this.player;
    document.getElementById('go-stats').innerHTML = `
      ⏱ Survived: <b>${Math.floor(s.survived)}s</b><br>
      ⚔ Kills: <b>${s.kills}</b><br>
      🌙 Waves: <b>${this.wave}</b><br>
      🏆 Score: <b>${s.score}</b>
    `;
    this._showScreen('game-over');
    this.audio.playDeath();
  }

  // ── Main loop ─────────────────────────────────────────────────────────────────
  _loop(timestamp) {
    const rawDt = Math.min((timestamp - this.lastTime) / 1000, 0.1); // cap delta
    this.lastTime = timestamp;
    requestAnimationFrame(t => this._loop(t));

    if (this.state !== STATE.PLAYING) return;

    const dt = rawDt;
    this.time += dt;

    this._handleKeys(dt);
    this._updateDayNight(dt);
    this._updateGame(dt);
    this._render();

    this.input.flush();
  }

  // ── Key handling ──────────────────────────────────────────────────────────────
  _keyJust(key) {
    const k = this.input.keys[key];
    if (k && !this._keyCooldowns[key]) { this._keyCooldowns[key] = true; return true; }
    if (!k) this._keyCooldowns[key] = false;
    return false;
  }

  _handleKeys(dt) {
    const p = this.player;
    if (!p || p.dead) return;

    // Pause
    if (this._keyJust('p') || this._keyJust('escape')) {
      if (this.ui.craftingOpen) { this.ui.craftingOpen = false; return; }
      this.state = STATE.PAUSED;
      this._showScreen('pause-menu');
      return;
    }

    // Crafting toggle
    if (this._keyJust('c')) { this.ui.craftingOpen = !this.ui.craftingOpen; }

    // Build mode toggle
    if (this._keyJust('b')) {
      p.buildMode = !p.buildMode;
      this.ui.notify(p.buildMode ? '🏗 Build Mode ON' : '🏗 Build Mode OFF');
    }

    // Eat
    if (this._keyJust('e')) {
      if (p.eat()) { this.ui.notify('🍗 Consumed food'); this.audio.playPickup(); }
    }

    // Inventory slot selection (1-5)
    for (let i = 1; i <= 5; i++) {
      if (this._keyJust(`digit${i}`) || this._keyJust(`${i}`)) {
        p.inventory.selected = i - 1;
      }
    }

    // Space = attack
    if (this._keyJust(' ')) { this._doAttack(); }

    // Crafting navigation
    if (this.ui.craftingOpen) {
      if (this._keyJust('arrowup')   || this._keyJust('w')) {
        this.ui.selectedRecipeIdx = Math.max(0, this.ui.selectedRecipeIdx - 1);
      }
      if (this._keyJust('arrowdown') || this._keyJust('s')) {
        this.ui.selectedRecipeIdx = Math.min(RECIPES.length - 1, this.ui.selectedRecipeIdx + 1);
      }
      if (this._keyJust('enter')) { this._tryCraft(); }
    }
  }

  // ── Day / Night cycle ─────────────────────────────────────────────────────────
  _updateDayNight(dt) {
    this.dayFraction = (this.dayFraction + dt / this.dayLength) % 1;
    const isNight = this.dayFraction < 0.25 || this.dayFraction > 0.75;

    // Transition from day to night
    if (isNight && !this._lastIsNight) {
      this._lastIsNight = true;
      this.wave++;
      this._waveActive = true;
      this.enemyManager.startWave(this.wave);
      this.ui.notify(`🌙 Night ${this.wave}! Wave incoming!`, 'warn');
      this.audio.playNight();
      setTimeout(() => this.audio.playWaveStart(this.wave), 800);
    }
    // Transition from night to day
    if (!isNight && this._lastIsNight) {
      this._lastIsNight = false;
      this._waveActive  = false;
      this.ui.notify('☀️ Morning! You survived the night.', 'info');
    }
  }

  // ── Game update ───────────────────────────────────────────────────────────────
  _updateGame(dt) {
    const p     = this.player;
    const world = this.world;
    const cam   = this.camera;
    const input = this.input;
    const mouse = input.mouse;

    // Camera world position of mouse
    const mouseWX = mouse.x + cam.x;
    const mouseWY = mouse.y + cam.y;

    // Player update
    p.update(dt, input.input, world);

    if (p.dead) { this._die(); return; }

    // Camera follow
    cam.follow(p.x, p.y, world.width, world.height, dt);

    // Left-click: mine or place or attack
    if (mouse.leftDown || mouse.leftClick) {
      if (p.buildMode) {
        if (mouse.leftClick) {
          if (p.tryPlace(mouseWX, mouseWY, world)) {
            this.audio.playPlace();
            this.ui.notify(`Placed ${p.inventory.selectedItem?.itemDef?.name ?? 'block'}`);
            this.ui.spawnParticles(mouseWX, mouseWY, cam.x, cam.y, 6, '#8a7a6a', 'spark');
          }
        }
      } else {
        // Mine or attack
        const mined = p.tryMine(mouseWX, mouseWY, world);
        if (mined) {
          this.audio.playMine();
          const col = mined.item === 'WOOD' ? '#8B4513' : mined.item === 'STONE' ? '#888' : '#e03030';
          this.ui.spawnParticles(
            mined.tx * TILE_SIZE + TILE_SIZE/2,
            mined.ty * TILE_SIZE + TILE_SIZE/2,
            cam.x, cam.y, 10, col, 'mine'
          );
          if (mined.type === 'mine') this.ui.notify(`+${ITEMS[mined.item]?.icon ?? ''} ${mined.item}`);
        } else {
          // Attack enemies
          this._doAttack();
        }
      }
    }

    // World update
    world.update(dt);

    // Enemy update + kill count
    const isNight = this._lastIsNight;
    const kills = this.enemyManager.update(dt, p, world, isNight);
    if (kills > 0) {
      p.kills += kills;
      this.ui.notify(`💀 +${kills} kill${kills > 1 ? 's' : ''}!`, 'warn');
      this.ui.spawnParticles(p.x, p.y, cam.x, cam.y, 8, '#ef4444', 'spark');
    }

    // UI update
    this.ui.update(dt);
  }

  _doAttack() {
    const p = this.player;
    const atk = p.tryAttack();
    if (!atk) return;
    const hits = this.enemyManager.checkAttack(atk);
    if (hits > 0) {
      this.audio.playAttack();
      this.ui.triggerAttackFlash();
      this.ui.spawnParticles(atk.x, atk.y, this.camera.x, this.camera.y, 8, '#fde68a', 'spark');
    } else {
      this.audio.playAttack();
    }
  }

  _tryCraft() {
    const recipe = RECIPES[this.ui.selectedRecipeIdx];
    const result = CRAFTING.craft(this.player.inventory, recipe.id);
    if (result) {
      this.audio.playCraft();
      this.ui.notify(`✅ Crafted ${result.icon} ${result.name}`);
    } else {
      this.ui.notify('❌ Not enough resources', 'warn');
    }
  }

  // ── Rendering ────────────────────────────────────────────────────────────────
  _render() {
    const ctx   = this.ctx;
    const cam   = this.camera;
    const p     = this.player;
    const W     = this.canvas.width;
    const H     = this.canvas.height;
    const mouse = this.input.mouse;
    const mouseWX = mouse.x + cam.x;
    const mouseWY = mouse.y + cam.y;

    // Clear
    ctx.fillStyle = '#0a0f14';
    ctx.fillRect(0, 0, W, H);

    // ── World tiles ──
    this.world.draw(ctx, cam.x, cam.y, W, H, this.time);

    // ── Enemies ──
    this.enemyManager.draw(ctx, cam.x, cam.y, this.time);

    // ── Player ──
    p.draw(ctx, p.x - cam.x, p.y - cam.y, this.time);

    // ── Night overlay ──
    this.ui.drawNightOverlay(ctx, this.dayFraction, p, this.world, cam.x, cam.y);

    // ── HUD ──
    this.ui.draw(
      p, this.world, this.enemyManager,
      this.dayFraction, this.wave, this.time,
      p.buildMode, mouseWX, mouseWY, cam.x, cam.y,
    );

    // ── Score overlay (top-left, below bars) ──
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.font = '13px Rajdhani, sans-serif';
    ctx.fillText(`Score: ${p.score}`, 18, 130);
    ctx.restore();
  }
}

// ── Bootstrap ─────────────────────────────────────────────────────────────────
window.addEventListener('load', () => {
  // CanvasRenderingContext2D.roundRect polyfill for older browsers
  if (!CanvasRenderingContext2D.prototype.roundRect) {
    CanvasRenderingContext2D.prototype.roundRect = function(x, y, w, h, r) {
      r = Math.min(r, w/2, h/2);
      this.moveTo(x + r, y);
      this.lineTo(x + w - r, y);
      this.quadraticCurveTo(x + w, y, x + w, y + r);
      this.lineTo(x + w, y + h - r);
      this.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      this.lineTo(x + r, y + h);
      this.quadraticCurveTo(x, y + h, x, y + h - r);
      this.lineTo(x, y + r);
      this.quadraticCurveTo(x, y, x + r, y);
      this.closePath();
      return this;
    };
    // Ensure fill/strokeRect work with beginPath
    const orig = CanvasRenderingContext2D.prototype.roundRect;
    CanvasRenderingContext2D.prototype.roundRect = function(x,y,w,h,r=0) {
      this.beginPath();
      return orig.call(this,x,y,w,h,r);
    };
  }

  new Game();
});

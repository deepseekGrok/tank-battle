/* =========================================================================
 * 坦克大战 · Tank Battle
 * 游戏核心逻辑 + Canvas 渲染（零依赖，纯原生 JavaScript）
 * ========================================================================= */
(function () {
  'use strict';

  /* ============================== 常量 ============================== */
  const TILE = 32;              // 逻辑瓦片尺寸（15 x 15）
  const HALF = 16;              // 半瓦片：砖墙 / 钢墙的最小破坏单位
  const COLS = 15;
  const ROWS = 15;
  const W = COLS * TILE;        // 480 逻辑像素
  const H = ROWS * TILE;
  const N = COLS * 2;           // 30 x 30 半格
  const TANK_SIZE = 28;
  const SCALE = 2;              // canvas 实际像素 960 x 960

  // 墙体类型
  const EMPTY = 0, BRICK = 1, STEEL = 2, WATER = 3, TREE = 4;

  // 方向：0 上 1 右 2 下 3 左
  const UP = 0, RIGHT = 1, DOWN = 2, LEFT = 3;
  const DX = [0, 1, 0, -1];
  const DY = [-1, 0, 1, 0];

  const MAX_ON_FIELD = 4;       // 同屏最多敌军数
  const MAX_ENEMY_BULLETS = 4;  // 同屏敌军子弹上限
  const POWERUP_TIME = 14;      // 道具存在时间
  const SPAWN_INTERVAL = [2.4, 2.1, 1.8];
  const PLAYER_SPAWN = { col: 4, row: 14 };
  const SPAWN_COLS = [0, 7, 14];
  const TAU = Math.PI * 2;

  /* ============================== 关卡 ============================== */
  // . 空地  B 砖墙  S 钢墙  W 水域  T 树林  E 基地（代码会自动补基地围墙）
  const LEVELS = [
    {
      name: '初阵',
      map: [
        '...............',
        '..BB.......BB..',
        '..BB.......BB..',
        '.....BB.BB.....',
        '.BB..B.B.B..BB.',
        '.BB..B.B.B..BB.',
        '....BBBBBBB....',
        '.BB.........BB.',
        '.BB.BBB.BBB.BB.',
        '....B.....B....',
        '.SS..B...B..SS.',
        '....B.....B....',
        '..BBB.....BBB..',
        '......BBB......',
        '......BEB......',
      ],
    },
    {
      name: '河湾',
      map: [
        '...............',
        '.BB.BB...BB.BB.',
        '.BB.BB.W.BB.BB.',
        '.....B.W.B.....',
        'WW...B.W.B...WW',
        'WW.....W.....WW',
        'WW..BBBBBBB..WW',
        '....B.....B....',
        'TT..B.....B..TT',
        'TT...........TT',
        '..BB.B...B.BB..',
        '..BB.B.S.B.BB..',
        'TT...........TT',
        '......BBB......',
        '......BEB......',
      ],
    },
    {
      name: '要塞',
      map: [
        '...............',
        '..S.........S..',
        '..S.BBBBBBB.S..',
        '....B.....B....',
        'BB..B..S..B..BB',
        '....B.....B....',
        '..BBBB...BBBB..',
        '..B.........B..',
        '....TT...TT....',
        '....TT.S.TT....',
        '.BB.........BB.',
        '.BB..B...B..BB.',
        '.....BB.BB.....',
        '......BBB......',
        '......BEB......',
      ],
    },
  ];

  // 每关 16 辆敌军的构成
  const STAGE_ENEMIES = [
    { basic: 10, fast: 4, power: 1, armor: 1 },
    { basic: 6, fast: 5, power: 3, armor: 2 },
    { basic: 4, fast: 4, power: 4, armor: 4 },
  ];

  const ENEMY_TYPES = {
    basic: { speed: 62, bulletSpeed: 190, hp: 1, score: 100, fireInterval: [1.3, 2.7] },
    fast: { speed: 118, bulletSpeed: 190, hp: 1, score: 200, fireInterval: [1.5, 3.0] },
    power: { speed: 72, bulletSpeed: 275, hp: 1, score: 300, fireInterval: [0.7, 1.5] },
    armor: { speed: 62, bulletSpeed: 190, hp: 4, score: 400, fireInterval: [1.1, 2.3] },
  };

  const ENEMY_PALETTES = {
    basic: { main: '#b3bdc9', dark: '#566270', light: '#eef3f8', track: '#262c34' },
    fast: { main: '#4fd8cb', dark: '#1b7773', light: '#bdffF8', track: '#123238' },
    power: { main: '#ffad4d', dark: '#9c5212', light: '#ffe2b5', track: '#3a2818' },
  };

  // 装甲坦克按剩余生命值变色：hp 1 -> 红，hp 4 -> 绿
  const ARMOR_COLORS = [
    { main: '#e4584f', dark: '#7c231f', light: '#ffb5ad', track: '#331d1c' },
    { main: '#f28c3b', dark: '#864212', light: '#ffd2a6', track: '#352418' },
    { main: '#f2d24b', dark: '#846a13', light: '#fff3b0', track: '#34301a' },
    { main: '#7bd88a', dark: '#327544', light: '#ccf8d4', track: '#1b3222' },
  ];

  const PLAYER_PALETTE = { main: '#f4c34f', dark: '#7a5212', light: '#ffecb0', track: '#2c2820' };
  const BONUS_PALETTES = [
    { main: '#ff5a52', dark: '#7a1f1c', light: '#ffd0cc', track: '#33191a' },
    { main: '#ffe6e2', dark: '#9a4a45', light: '#ffffff', track: '#3a2422' },
  ];

  const POWERUP_STYLE = {
    star: { color: '#ffd24a', glow: 'rgba(255, 210, 74, 0.55)' },
    shield: { color: '#5ec8ff', glow: 'rgba(94, 200, 255, 0.55)' },
    freeze: { color: '#9fe8ff', glow: 'rgba(159, 232, 255, 0.55)' },
    bomb: { color: '#ff8a5c', glow: 'rgba(255, 138, 92, 0.55)' },
    shovel: { color: '#c9d3de', glow: 'rgba(255, 190, 90, 0.5)' },
  };
  const POWERUP_POOL = ['star', 'star', 'star', 'shield', 'shield', 'freeze', 'freeze', 'bomb', 'bomb', 'shovel', 'shovel'];

  const KEY_DIRS = {
    ArrowUp: UP, KeyW: UP,
    ArrowRight: RIGHT, KeyD: RIGHT,
    ArrowDown: DOWN, KeyS: DOWN,
    ArrowLeft: LEFT, KeyA: LEFT,
  };
  const TOUCH_DIRS = { up: UP, right: RIGHT, down: DOWN, left: LEFT };

  /* ============================== 工具函数 ============================== */
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function rectsOverlap(ax, ay, aw, ah, bx, by, bw, bh) {
    return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
  }
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hash2(a, b) {
    let h = (a * 374761393 + b * 668265263) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  function rr(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }
  // 绘制 n 角星路径（不填充）
  function starPath(ctx, cx, cy, outer, inner, points, rot) {
    ctx.beginPath();
    const total = points * 2;
    for (let i = 0; i < total; i++) {
      const r = i % 2 === 0 ? outer : inner;
      const a = (rot || -Math.PI / 2) + (i * Math.PI) / points;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  /* ============================== 音效（安全封装） ============================== */
  const Sfx = {
    init() { try { if (window.Sound && window.Sound.init) window.Sound.init(); } catch (e) { /* 忽略 */ } },
    play(name) { try { if (window.Sound && window.Sound.play) window.Sound.play(name); } catch (e) { /* 忽略 */ } },
    toggle() { try { if (window.Sound && window.Sound.toggle) return !!window.Sound.toggle(); } catch (e) { /* 忽略 */ } return false; },
    isMuted() { try { if (window.Sound && window.Sound.isMuted) return !!window.Sound.isMuted(); } catch (e) { /* 忽略 */ } return false; },
  };

  /* ============================== DOM 引用 ============================== */
  const $ = (id) => document.getElementById(id);
  const els = {
    canvas: $('game'),
    overlay: $('overlay'),
    overlayKicker: $('overlay-kicker'),
    overlayTitle: $('overlay-title'),
    overlayText: $('overlay-text'),
    overlayKeys: $('overlay-keys'),
    overlayPrimary: $('overlay-primary'),
    overlaySecondary: $('overlay-secondary'),
    overlayFoot: $('overlay-foot'),
    btnSound: $('btn-sound'),
    btnPause: $('btn-pause'),
    hudScore: $('hud-score'),
    hudBest: $('hud-best'),
    hudStage: $('hud-stage'),
    hudStageName: $('hud-stage-name'),
    hudLives: $('hud-lives'),
    hudEnemies: $('hud-enemies'),
    enemyChips: $('enemy-chips'),
    hudPower: $('hud-power'),
    hudEffects: $('hud-effects'),
    btnFire: $('btn-fire'),
  };

  let ctx = null;          // CanvasRenderingContext2D
  let walls = new Uint8Array(N * N);
  let baseWallCells = [];  // 基地围墙的半格索引
  let baseWallSet = new Set();
  let baseC = 7, baseR = 14;
  let baseX = 0, baseY = 0;

  /* ============================== 游戏状态 ============================== */
  const state = {
    mode: 'menu',          // menu | playing | paused | clear | victory | gameover
    time: 0,               // 全局动画时钟（不受暂停影响）
    levelIndex: 0,
    score: 0,
    best: 0,
    lives: 3,
    playerLevel: 0,        // 0 基础 / 1 双发快弹 / 2 可击穿钢墙
    player: null,
    enemies: [],
    bullets: [],
    powerups: [],
    particles: [],
    floats: [],
    queue: [],             // 敌军队列 { type, bonus, status }
    spawnedCount: 0,
    spawnTimer: 0,
    spawnPointIndex: 0,
    base: { alive: true },
    freezeTimer: 0,
    shovelTimer: 0,
    playerRespawnTimer: 0,
    clearTimer: 0,
    overlayDelay: 0,
    endReason: 'lives',
    banner: null,          // { sub, text, timer, duration }
    shake: 0,
  };

  let dirStack = [];       // 方向输入栈 { src: 'key'|'touch', code?, id?, dir }
  let fireKey = false;
  let fireTouch = false;
  let lastEffectsSig = null;

  /* ============================== 地图构建 ============================== */
  function buildWalls(level) {
    walls = new Uint8Array(N * N);
    baseWallCells = [];
    baseC = 7; baseR = 14;
    const map = level.map;
    for (let r = 0; r < ROWS; r++) {
      const row = map[r] || '';
      for (let c = 0; c < COLS; c++) {
        const ch = row[c] || '.';
        if (ch === 'E') { baseC = c; baseR = r; continue; }
        let type = EMPTY;
        if (ch === 'B') type = BRICK;
        else if (ch === 'S') type = STEEL;
        else if (ch === 'W') type = WATER;
        else if (ch === 'T') type = TREE;
        if (type) {
          for (let dy = 0; dy < 2; dy++) {
            for (let dx = 0; dx < 2; dx++) {
              walls[(r * 2 + dy) * N + (c * 2 + dx)] = type;
            }
          }
        }
      }
    }
    baseX = baseC * TILE + 2;
    baseY = baseR * TILE + 2;
    // 自动生成基地围墙（左上、上、右上、左、右五块砖墙）
    const wallTiles = [
      [baseC - 1, baseR - 1], [baseC, baseR - 1], [baseC + 1, baseR - 1],
      [baseC - 1, baseR], [baseC + 1, baseR],
    ];
    for (const t of wallTiles) {
      const tc = t[0], tr = t[1];
      if (tc < 0 || tc >= COLS || tr < 0 || tr >= ROWS) continue;
      for (let dy = 0; dy < 2; dy++) {
        for (let dx = 0; dx < 2; dx++) {
          const idx = (tr * 2 + dy) * N + (tc * 2 + dx);
          walls[idx] = BRICK;
          baseWallCells.push(idx);
        }
      }
    }
    baseWallSet = new Set(baseWallCells);
  }

  // 某个半格上是否正压着坦克（避免加固围墙时把坦克“砌”进墙里）
  function cellOccupied(idx) {
    const c = idx % N;
    const r = (idx - c) / N;
    const x = c * HALF, y = r * HALF;
    const hit = function (t) {
      return !!t && rectsOverlap(t.x, t.y, t.size, t.size, x, y, HALF, HALF);
    };
    if (hit(state.player)) return true;
    for (const e of state.enemies) {
      if (!e.dead && hit(e)) return true;
    }
    return false;
  }

  function fortifyBase() {
    for (const idx of baseWallCells) {
      if (!cellOccupied(idx)) walls[idx] = STEEL;
    }
  }
  function restoreBaseWalls() {
    // 只把仍为钢墙且未被占用的格子恢复为砖墙；加固期间被打掉的缺口保持打空状态
    for (const idx of baseWallCells) {
      if (walls[idx] === STEEL && !cellOccupied(idx)) walls[idx] = BRICK;
    }
  }

  function makeQueue(levelIndex, stage) {
    const list = [];
    for (const type of ['basic', 'fast', 'power', 'armor']) {
      for (let i = 0; i < (stage[type] || 0); i++) list.push(type);
    }
    // 固定种子洗牌：保证每关敌军出场顺序一致
    const rng = mulberry32(levelIndex * 7919 + 1337);
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = list[i]; list[i] = list[j]; list[j] = tmp;
    }
    const bonusIdx = new Set([3, 10]);
    return list.map(function (type, i) {
      return { type: type, bonus: bonusIdx.has(i), status: 'waiting' };
    });
  }

  /* ============================== 本地存储 ============================== */
  function loadBest() {
    try { return Math.max(0, parseInt(localStorage.getItem('tank-battle-best') || '0', 10) || 0); }
    catch (e) { return 0; }
  }
  function saveBest() {
    try { localStorage.setItem('tank-battle-best', String(state.best)); } catch (e) { /* 忽略 */ }
  }

  /* ============================== HUD ============================== */
  function updateLivesHUD() {
    if (!els.hudLives) return;
    let html = '';
    for (let i = 0; i < Math.max(0, state.lives); i++) html += '<span class="life-tank"></span>';
    els.hudLives.innerHTML = html;
  }

  function updatePowerHUD() {
    if (!els.hudPower) return;
    let html = '';
    for (let i = 0; i < 3; i++) html += '<span class="pip' + (i <= state.playerLevel ? ' on' : '') + '"></span>';
    els.hudPower.innerHTML = html;
  }

  function refreshEnemyHUD() {
    if (els.hudEnemies) {
      let remaining = 0;
      for (const q of state.queue) if (q.status !== 'dead') remaining++;
      els.hudEnemies.textContent = String(remaining);
    }
    if (els.enemyChips) {
      let html = '';
      for (const q of state.queue) {
        const cls = q.bonus ? 'bonus' : q.type;
        html += '<i class="chip chip-' + cls + (q.status === 'dead' ? ' dead' : '') + '"></i>';
      }
      els.enemyChips.innerHTML = html;
    }
  }

  function refreshEffectsHUD(force) {
    if (!els.hudEffects) return;
    const items = [];
    const p = state.player;
    if (p && p.shield > 0) items.push(['shield', '护盾 ' + Math.ceil(p.shield) + 's']);
    if (state.freezeTimer > 0) items.push(['freeze', '冻结 ' + Math.ceil(state.freezeTimer) + 's']);
    if (state.shovelTimer > 0) items.push(['shovel', '加固 ' + Math.ceil(state.shovelTimer) + 's']);
    const sig = items.map(function (it) { return it[0]; }).join(',');
    if (force || sig !== lastEffectsSig) {
      // 只在生效的增益种类变化时重建节点，避免倒计时每秒重播入场动画
      lastEffectsSig = sig;
      els.hudEffects.innerHTML = items.length
        ? items.map(function (it) { return '<span class="effect-badge effect-' + it[0] + '">' + it[1] + '</span>'; }).join('')
        : '<span class="effect-empty">暂无增益</span>';
    } else if (items.length) {
      const nodes = els.hudEffects.children;
      for (let i = 0; i < items.length; i++) {
        if (nodes[i] && nodes[i].textContent !== items[i][1]) nodes[i].textContent = items[i][1];
      }
    }
  }

  function refreshAllHUD() {
    if (els.hudScore) els.hudScore.textContent = String(state.score);
    if (els.hudBest) els.hudBest.textContent = String(state.best);
    if (els.hudStage) els.hudStage.textContent = (state.levelIndex + 1) + ' / ' + LEVELS.length;
    if (els.hudStageName) els.hudStageName.textContent = LEVELS[state.levelIndex] ? LEVELS[state.levelIndex].name : '';
    updateLivesHUD();
    updatePowerHUD();
    refreshEnemyHUD();
    refreshEffectsHUD(true);
  }

  function addScore(n) {
    if (!n) return;
    state.score += n;
    if (state.score > state.best) {
      state.best = state.score;
      saveBest();
      if (els.hudBest) els.hudBest.textContent = String(state.best);
    }
    if (els.hudScore) {
      els.hudScore.textContent = String(state.score);
      els.hudScore.classList.remove('bump');
      void els.hudScore.offsetWidth;
      els.hudScore.classList.add('bump');
    }
  }

  function updatePauseBtn() {
    if (!els.btnPause) return;
    const active = state.mode === 'playing' || state.mode === 'paused';
    els.btnPause.disabled = !active;
    els.btnPause.classList.toggle('paused', state.mode === 'paused');
    els.btnPause.title = state.mode === 'paused' ? '继续游戏 (P)' : '暂停游戏 (P)';
  }

  function updateSoundBtn() {
    if (!els.btnSound) return;
    const muted = Sfx.isMuted();
    els.btnSound.classList.toggle('muted', muted);
    els.btnSound.setAttribute('aria-pressed', String(!muted)); // 按下 = 声音开启
    els.btnSound.title = muted ? '开启声音 (M)' : '关闭声音 (M)';
  }

  function toggleMute() {
    Sfx.init();
    const muted = Sfx.toggle();
    updateSoundBtn();
    if (!muted) Sfx.play('select');
  }

  /* ============================== 遮罩层 ============================== */
  function overlayVisible() {
    return els.overlay && !els.overlay.classList.contains('hidden');
  }

  function showOverlay(cfg) {
    if (!els.overlay) return;
    els.overlayKicker.textContent = cfg.kicker || '';
    els.overlayTitle.textContent = cfg.title || '';
    els.overlayText.textContent = cfg.text || '';
    if (cfg.keys) {
      els.overlayKeys.innerHTML = cfg.keys;
      els.overlayKeys.classList.remove('hidden');
    } else {
      els.overlayKeys.innerHTML = '';
      els.overlayKeys.classList.add('hidden');
    }
    els.overlayPrimary.textContent = cfg.primary || '开始游戏';
    if (cfg.secondary) {
      els.overlaySecondary.textContent = cfg.secondary;
      els.overlaySecondary.classList.remove('hidden');
    } else {
      els.overlaySecondary.classList.add('hidden');
    }
    if (cfg.foot) {
      els.overlayFoot.innerHTML = cfg.foot;
      els.overlayFoot.classList.remove('hidden');
    } else {
      els.overlayFoot.innerHTML = '';
      els.overlayFoot.classList.add('hidden');
    }
    els.overlay.classList.remove('hidden');
  }

  function hideOverlay() {
    if (els.overlay) els.overlay.classList.add('hidden');
  }

  function isTouchUI() {
    return document.body.classList.contains('touch');
  }

  function keysHTML() {
    if (isTouchUI()) {
      return '<span class="key-hint">左下方向键 移动</span><span class="key-hint">「开火」键 射击</span>';
    }
    return '<span class="key-hint"><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> / <kbd>方向键</kbd> 移动</span>' +
      '<span class="key-hint"><kbd>空格</kbd> / <kbd>J</kbd> 开火</span>' +
      '<span class="key-hint"><kbd>P</kbd> 暂停</span>' +
      '<span class="key-hint"><kbd>M</kbd> 静音</span>';
  }

  function menuConfig() {
    return {
      kicker: 'BATTLE CITY · 经典玩法',
      title: '坦克大战',
      text: '保卫基地，消灭所有来犯的敌军坦克！\n3 个关卡 · 4 种敌军 · 5 种道具',
      keys: keysHTML(),
      primary: '开始游戏',
      secondary: null,
      foot: isTouchUI()
        ? (state.best > 0 ? '历史最高分 ' + state.best + ' · 点击「开始游戏」' : '点击「开始游戏」即可出战')
        : (state.best > 0 ? '历史最高分 ' + state.best + ' · 按 Enter 开始' : '按 Enter 开始战斗'),
    };
  }

  function pauseConfig() {
    return {
      kicker: 'PAUSED',
      title: '游戏暂停',
      text: '稍作休整，随时可以继续战斗。',
      keys: keysHTML(),
      primary: '继续游戏',
      secondary: '重新开始',
      foot: isTouchUI() ? '点击「继续游戏」恢复战斗' : '按 P 或 Esc 继续',
    };
  }

  function clearConfig() {
    const nextName = LEVELS[state.levelIndex + 1] ? LEVELS[state.levelIndex + 1].name : '';
    return {
      kicker: 'STAGE CLEAR',
      title: '关卡完成',
      text: '基地安全，敌军全灭！\n通关奖励 +500 分 · 当前得分 ' + state.score,
      keys: '',
      primary: '进入下一关',
      secondary: null,
      foot: '即将进入第 ' + (state.levelIndex + 2) + ' 关「' + nextName + '」…',
    };
  }

  function victoryConfig() {
    return {
      kicker: 'MISSION COMPLETE',
      title: '胜利！',
      text: '你成功守住了基地，击退了全部敌军！\n最终得分 ' + state.score + ' · 历史最高 ' + state.best,
      keys: '',
      primary: '再来一局',
      secondary: '返回主菜单',
      foot: '共通过 ' + LEVELS.length + ' 个关卡 · 剩余生命 ' + state.lives,
    };
  }

  function gameOverConfig() {
    const msg = state.endReason === 'base' ? '基地被击毁，防线失守。' : '最后一辆坦克也被击毁。';
    return {
      kicker: 'GAME OVER',
      title: state.endReason === 'base' ? '基地陷落' : '全军覆没',
      text: msg + '\n本局得分 ' + state.score + ' · 历史最高 ' + state.best,
      keys: '',
      primary: '再来一局',
      secondary: '返回主菜单',
      foot: isTouchUI() ? '点击「再来一局」重新出战' : '按 Enter 再来一局',
    };
  }

  /* ============================== 输入 ============================== */
  function clearInputs(all) {
    fireKey = false;
    if (all) {
      dirStack = [];
      fireTouch = false;
      document.querySelectorAll('.dpad-btn.pressed, .fire-btn.pressed').forEach(function (b) {
        b.classList.remove('pressed');
      });
    } else {
      // 只清理键盘输入；触屏输入由手指的抬起 / 取消事件清理，
      // 这样暂停后恢复时，仍按在方向键或开火键上的手指可以继续生效。
      dirStack = dirStack.filter(function (k) { return k.src !== 'key'; });
    }
  }

  function currentDir() {
    if (state.mode !== 'playing') return null;
    if (!dirStack.length) return null;
    return dirStack[dirStack.length - 1].dir;
  }

  function onKeyDown(e) {
    Sfx.init();
    const code = e.code;
    // 焦点在按钮上时（例如用 Tab 选中了“返回主菜单”），Enter / 空格交给按钮原生点击处理
    const ae = document.activeElement;
    const onButton = !!(ae && ae.tagName === 'BUTTON');

    if (code === 'KeyM') {
      if (!e.repeat) toggleMute();
      e.preventDefault();
      return;
    }
    if (code === 'KeyP' || code === 'Escape') {
      e.preventDefault();
      if (e.repeat) return;
      if (state.mode === 'playing') pauseGame();
      else if (state.mode === 'paused') resumeGame();
      return;
    }
    if (code === 'Enter' || code === 'NumpadEnter') {
      if (onButton) return;
      if (!e.repeat && overlayVisible() && state.overlayDelay <= 0) {
        e.preventDefault();
        onPrimary();
      }
      return;
    }
    if (code === 'Space') {
      if (onButton) return;
      e.preventDefault();
      if (overlayVisible()) {
        if (!e.repeat && state.overlayDelay <= 0) onPrimary();
        return;
      }
      if (!e.repeat) fireKey = true;
      return;
    }
    if (Object.prototype.hasOwnProperty.call(KEY_DIRS, code)) {
      e.preventDefault();
      if (state.mode !== 'playing') return;
      const d = KEY_DIRS[code];
      let exists = false;
      for (const k of dirStack) if (k.src === 'key' && k.code === code) { exists = true; break; }
      if (!exists) dirStack.push({ src: 'key', code: code, dir: d });
      return;
    }
    if (code === 'KeyJ') {
      if (state.mode === 'playing') fireKey = true;
    }
  }

  function onKeyUp(e) {
    const code = e.code;
    if (Object.prototype.hasOwnProperty.call(KEY_DIRS, code)) {
      e.preventDefault();
      dirStack = dirStack.filter(function (k) { return !(k.src === 'key' && k.code === code); });
    } else if (code === 'Space') {
      fireKey = false;
      const ae = document.activeElement;
      if (ae && ae.tagName === 'BUTTON') return; // 让聚焦的按钮正常响应空格
      e.preventDefault();
    } else if (code === 'KeyJ') {
      fireKey = false;
    }
  }

  function bindTouchControls() {
    document.querySelectorAll('.dpad-btn').forEach(function (btn) {
      const key = btn.dataset ? btn.dataset.key : btn.getAttribute('data-key');
      const dir = TOUCH_DIRS[key];
      if (dir === undefined) return;
      btn.addEventListener('pointerdown', function (e) {
        e.preventDefault();
        Sfx.init();
        if (state.mode !== 'playing') return; // 暂停 / 遮罩期间不接收移动输入
        try { btn.setPointerCapture(e.pointerId); } catch (err) { /* 忽略 */ }
        btn.classList.add('pressed');
        dirStack = dirStack.filter(function (k) { return !(k.src === 'touch' && k.id === e.pointerId); });
        dirStack.push({ src: 'touch', id: e.pointerId, dir: dir });
      });
      const end = function (e) {
        btn.classList.remove('pressed');
        dirStack = dirStack.filter(function (k) { return !(k.src === 'touch' && k.id === e.pointerId); });
      };
      btn.addEventListener('pointerup', end);
      btn.addEventListener('pointercancel', end);
      btn.addEventListener('lostpointercapture', end);
    });

    if (els.btnFire) {
      els.btnFire.addEventListener('pointerdown', function (e) {
        e.preventDefault();
        Sfx.init();
        if (state.mode !== 'playing') return; // 暂停 / 遮罩期间不接收开火输入
        try { els.btnFire.setPointerCapture(e.pointerId); } catch (err) { /* 忽略 */ }
        fireTouch = true;
        els.btnFire.classList.add('pressed');
      });
      const endFire = function () {
        fireTouch = false;
        els.btnFire.classList.remove('pressed');
      };
      els.btnFire.addEventListener('pointerup', endFire);
      els.btnFire.addEventListener('pointercancel', endFire);
      els.btnFire.addEventListener('lostpointercapture', endFire);
    }

    const tc = $('touch-controls');
    if (tc) tc.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  }

  /* ============================== 流程控制 ============================== */
  function showMenu() {
    state.mode = 'menu';
    state.score = 0;
    state.lives = 3;
    state.playerLevel = 0;
    state.levelIndex = 0;
    state.player = null;
    state.enemies = [];
    state.bullets = [];
    state.powerups = [];
    state.particles = [];
    state.floats = [];
    state.freezeTimer = 0;
    state.shovelTimer = 0;
    state.playerRespawnTimer = 0;
    state.overlayDelay = 0;
    state.clearTimer = 0;
    state.banner = null;
    state.shake = 0;
    buildWalls(LEVELS[0]);
    state.base = { alive: true };
    state.queue = makeQueue(0, STAGE_ENEMIES[0]);
    state.spawnedCount = 0;
    clearInputs(true);
    refreshAllHUD();
    updatePauseBtn();
    showOverlay(menuConfig());
  }

  function startGame() {
    Sfx.init();
    Sfx.play('select');
    state.score = 0;
    state.lives = 3;
    state.playerLevel = 0;
    state.levelIndex = 0;
    startStage(0);
  }

  function startStage(i) {
    state.levelIndex = i;
    const level = LEVELS[i];
    buildWalls(level);
    state.base = { alive: true };
    state.enemies = [];
    state.bullets = [];
    state.powerups = [];
    state.particles = [];
    state.floats = [];
    state.queue = makeQueue(i, STAGE_ENEMIES[i]);
    state.spawnedCount = 0;
    state.spawnTimer = 0.9;
    state.spawnPointIndex = 0;
    state.freezeTimer = 0;
    state.shovelTimer = 0;
    state.playerRespawnTimer = 0;
    state.overlayDelay = 0;
    state.clearTimer = 0;
    state.shake = 0;
    state.banner = { sub: 'STAGE ' + (i + 1) + ' · 准备战斗', text: level.name, timer: 2.0, duration: 2.0 };
    state.mode = 'playing';
    clearInputs(true);
    createPlayer();
    hideOverlay();
    refreshAllHUD();
    updatePauseBtn();
    lastFrame = performance.now();
    acc = 0;
  }

  function nextLevel() {
    if (state.mode !== 'clear') return;
    startStage(state.levelIndex + 1);
  }

  function pauseGame() {
    if (state.mode !== 'playing') return;
    state.mode = 'paused';
    clearInputs();
    Sfx.play('pause');
    showOverlay(pauseConfig());
    updatePauseBtn();
  }

  function resumeGame() {
    if (state.mode !== 'paused') return;
    state.mode = 'playing';
    clearInputs();
    hideOverlay();
    updatePauseBtn();
    Sfx.play('pause');
    lastFrame = performance.now();
    acc = 0;
  }

  function stageClear() {
    if (state.mode !== 'playing') return;
    addScore(500);
    clearInputs(true);
    if (state.levelIndex >= LEVELS.length - 1) {
      state.mode = 'victory';
      state.overlayDelay = 0.9;
      Sfx.play('stageClear');
      updatePauseBtn();
    } else {
      state.mode = 'clear';
      state.clearTimer = 3.0;
      Sfx.play('stageClear');
      showOverlay(clearConfig());
      updatePauseBtn();
    }
  }

  function endGame(reason) {
    if (state.mode !== 'playing') return;
    state.mode = 'gameover';
    state.endReason = reason;
    state.overlayDelay = 1.25;
    clearInputs(true);
    Sfx.play('gameover');
    saveBest();
    updatePauseBtn();
  }

  function onPrimary() {
    Sfx.init();
    switch (state.mode) {
      case 'menu': startGame(); break;
      case 'paused': resumeGame(); break;
      case 'clear': nextLevel(); break;
      case 'victory':
      case 'gameover':
        if (state.overlayDelay <= 0 && overlayVisible()) startGame();
        break;
      default: break;
    }
  }

  function onSecondary() {
    Sfx.init();
    if (state.mode === 'paused') {
      startGame();
    } else if (state.mode === 'victory' || state.mode === 'gameover') {
      if (state.overlayDelay <= 0) {
        Sfx.play('select');
        showMenu();
      }
    }
  }

  /* ============================== 实体创建 ============================== */
  function createPlayer() {
    state.player = {
      x: PLAYER_SPAWN.col * TILE + 2,
      y: PLAYER_SPAWN.row * TILE + 2,
      dir: UP,
      isPlayer: true,
      size: TANK_SIZE,
      speed: 112,
      trackOffset: 0,
      shield: 3.0,
      fireCooldown: 0,
      spawning: 0,
    };
    refreshEffectsHUD(true);
  }

  function isSpawnFree(x, y) {
    const s = TANK_SIZE;
    if (state.player && rectsOverlap(x, y, s, s, state.player.x, state.player.y, s, s)) return false;
    for (const e of state.enemies) {
      if (!e.dead && rectsOverlap(x, y, s, s, e.x, e.y, s, s)) return false;
    }
    return true;
  }

  function makeEnemy(q, idx) {
    const def = ENEMY_TYPES[q.type];
    return {
      x: 0, y: 0, dir: DOWN,
      type: q.type,
      bonus: q.bonus,
      hp: def.hp,
      maxHp: def.hp,
      size: TANK_SIZE,
      isPlayer: false,
      speed: def.speed * (1 + 0.04 * state.levelIndex),
      bulletSpeed: def.bulletSpeed,
      spawning: 1.0,
      spawnTotal: 1.0,
      queueIndex: idx,
      trackOffset: 0,
      moveTimer: rand(0.4, 1.2),
      fireCooldown: rand(0.8, 2.0),
      hitFlash: 0,
      dead: false,
    };
  }

  /* ============================== 移动与碰撞 ============================== */
  function tankBlocked(t) {
    const s = t.size;
    if (t.x < 0 || t.y < 0 || t.x + s > W || t.y + s > H) return true;
    const c0 = Math.floor(t.x / HALF);
    const c1 = Math.floor((t.x + s - 0.001) / HALF);
    const r0 = Math.floor(t.y / HALF);
    const r1 = Math.floor((t.y + s - 0.001) / HALF);
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const w = walls[r * N + c];
        if (w === BRICK || w === STEEL || w === WATER) return true;
      }
    }
    if (state.base.alive && rectsOverlap(t.x, t.y, s, s, baseX, baseY, 28, 28)) return true;
    const p = state.player;
    if (p && p !== t && rectsOverlap(t.x, t.y, s, s, p.x, p.y, s, s)) return true;
    for (const e of state.enemies) {
      if (e !== t && rectsOverlap(t.x, t.y, s, s, e.x, e.y, s, s)) return true;
    }
    return false;
  }

  function moveTank(t, dir, dist) {
    const ox = t.x, oy = t.y;
    t.x += DX[dir] * dist;
    t.y += DY[dir] * dist;
    if (tankBlocked(t)) { t.x = ox; t.y = oy; return false; }
    t.trackOffset = (t.trackOffset + dist) % 5;
    return true;
  }

  // 转向时把垂直方向的坐标吸附到 16 的网格上（经典手感）
  function snapTank(t, dir) {
    if (dir === LEFT || dir === RIGHT) {
      const snapped = clamp(Math.round((t.y - 2) / HALF) * HALF + 2, 2, H - TANK_SIZE - 2);
      if (snapped !== t.y) {
        const oy = t.y;
        t.y = snapped;
        if (tankBlocked(t)) t.y = oy;
      }
    } else {
      const snapped = clamp(Math.round((t.x - 2) / HALF) * HALF + 2, 2, W - TANK_SIZE - 2);
      if (snapped !== t.x) {
        const ox = t.x;
        t.x = snapped;
        if (tankBlocked(t)) t.x = ox;
      }
    }
  }

  // 预判某个方向能否通行（不改变坦克状态）
  function dirClear(t, dir) {
    const ox = t.x, oy = t.y;
    if (dir === LEFT || dir === RIGHT) {
      const snapped = clamp(Math.round((t.y - 2) / HALF) * HALF + 2, 2, H - TANK_SIZE - 2);
      if (snapped !== t.y) {
        t.y = snapped;
        if (tankBlocked(t)) { t.x = ox; t.y = oy; return false; }
      }
    } else {
      const snapped = clamp(Math.round((t.x - 2) / HALF) * HALF + 2, 2, W - TANK_SIZE - 2);
      if (snapped !== t.x) {
        t.x = snapped;
        if (tankBlocked(t)) { t.x = ox; t.y = oy; return false; }
      }
    }
    t.x += DX[dir] * 8;
    t.y += DY[dir] * 8;
    const ok = !tankBlocked(t);
    t.x = ox; t.y = oy;
    return ok;
  }

  /* ============================== 子弹 ============================== */
  function countBullets(owner) {
    let n = 0;
    for (const b of state.bullets) if (!b.dead && b.owner === owner) n++;
    return n;
  }

  function maxPlayerBullets() {
    return state.playerLevel >= 1 ? 2 : 1;
  }

  function fireBullet(tank, speed, power, owner) {
    const cx = tank.x + TANK_SIZE / 2;
    const cy = tank.y + TANK_SIZE / 2;
    state.bullets.push({
      x: cx + DX[tank.dir] * 16,
      y: cy + DY[tank.dir] * 16,
      dir: tank.dir,
      speed: speed,
      power: !!power,
      owner: owner,
      dead: false,
    });
    // 炮口火焰
    const mx = cx + DX[tank.dir] * 17;
    const my = cy + DY[tank.dir] * 17;
    for (let i = 0; i < 3; i++) {
      const a = Math.atan2(DY[tank.dir], DX[tank.dir]) + rand(-0.6, 0.6);
      const sp = rand(25, 70);
      state.particles.push({
        kind: 'spark', x: mx, y: my,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        life: rand(0.08, 0.16), maxLife: 0.16, size: rand(1.5, 2.6),
        color: owner === 'player' ? '#ffe9a8' : '#ffb38a', drag: 3,
      });
    }
  }

  function tryFirePlayer(p) {
    if (countBullets('player') >= maxPlayerBullets()) return;
    const lvl = state.playerLevel;
    fireBullet(p, lvl >= 1 ? 430 : 330, lvl >= 2, 'player');
    p.fireCooldown = lvl >= 1 ? 0.22 : 0.30;
    Sfx.play(lvl >= 1 ? 'shootFast' : 'shoot');
  }

  function bulletHitsTank(b, t) {
    return rectsOverlap(b.x - 3, b.y - 3, 6, 6, t.x, t.y, t.size, t.size);
  }

  function updateBullets(dt) {
    for (const b of state.bullets) {
      if (b.dead) continue;
      if (state.mode !== 'playing') break; // 基地被毁 / 生命耗尽后，同帧剩余子弹不再结算
      let remaining = b.speed * dt;
      while (remaining > 0 && !b.dead && state.mode === 'playing') {
        const step = Math.min(remaining, 4);
        remaining -= step;
        b.x += DX[b.dir] * step;
        b.y += DY[b.dir] * step;
        collideBullet(b);
      }
    }
    if (state.mode === 'playing') bulletDuels();
    state.bullets = state.bullets.filter(function (b) { return !b.dead; });
  }

  function collideBullet(b) {
    // 飞出边界
    if (b.x < -2 || b.x > W + 2 || b.y < -2 || b.y > H + 2) { b.dead = true; return; }

    // 基地
    if (state.base.alive && rectsOverlap(b.x - 3, b.y - 3, 6, 6, baseX, baseY, 28, 28)) {
      b.dead = true;
      destroyBase();
      return;
    }

    // 砖墙 / 钢墙（树林与水域不阻挡子弹）
    const c0 = clamp(Math.floor((b.x - 3) / HALF), 0, N - 1);
    const c1 = clamp(Math.floor((b.x + 2.999) / HALF), 0, N - 1);
    const r0 = clamp(Math.floor((b.y - 3) / HALF), 0, N - 1);
    const r1 = clamp(Math.floor((b.y + 2.999) / HALF), 0, N - 1);
    let hitSolid = false;
    for (let r = r0; r <= r1 && !hitSolid; r++) {
      for (let c = c0; c <= c1; c++) {
        const w = walls[r * N + c];
        if (w === BRICK || w === STEEL) { hitSolid = true; break; }
      }
    }
    if (hitSolid) {
      b.dead = true;
      damageWall(b);
      return;
    }

    // 坦克
    if (b.owner === 'player') {
      for (const e of state.enemies) {
        if (e.dead || e.spawning > 0) continue;
        if (bulletHitsTank(b, e)) {
          b.dead = true;
          hitEnemy(e, b);
          return;
        }
      }
    } else {
      const p = state.player;
      if (p && bulletHitsTank(b, p)) {
        b.dead = true;
        hitPlayer();
        return;
      }
    }
  }

  function damageWall(b) {
    // 计算与子弹方向垂直的破坏带（2 个半格宽 x 1 个半格深）
    let rows, cols, layer;
    if (b.dir === UP || b.dir === DOWN) {
      layer = clamp(Math.floor((b.y + (b.dir === DOWN ? 3 : -3)) / HALF), 0, N - 1);
      const a = clamp(Math.floor((b.x - 8) / HALF), 0, N - 1);
      const z = clamp(Math.floor((b.x + 7.999) / HALF), 0, N - 1);
      rows = [layer];
      cols = a === z ? [a] : [a, z];
    } else {
      layer = clamp(Math.floor((b.x + (b.dir === RIGHT ? 3 : -3)) / HALF), 0, N - 1);
      const a = clamp(Math.floor((b.y - 8) / HALF), 0, N - 1);
      const z = clamp(Math.floor((b.y + 7.999) / HALF), 0, N - 1);
      cols = [layer];
      rows = a === z ? [a] : [a, z];
    }

    let removedBrick = 0, removedSteel = 0, hitSteel = false;
    const debris = [];
    for (const r of rows) {
      for (const c of cols) {
        const idx = r * N + c;
        const w = walls[idx];
        if (w === BRICK) {
          walls[idx] = EMPTY;
          removedBrick++;
          debris.push([c * HALF + 8, r * HALF + 8, 3, '#c06135']);
        } else if (w === STEEL) {
          hitSteel = true;
          if (b.power) {
            walls[idx] = EMPTY;
            removedSteel++;
            debris.push([c * HALF + 8, r * HALF + 8, 4, '#e8eef5']);
          }
        }
      }
    }

    // 兜底：破坏带内没打到东西，但子弹确实压到了砖块 / 钢块
    if (removedBrick === 0 && removedSteel === 0 && !hitSteel) {
      const cc0 = clamp(Math.floor((b.x - 3) / HALF), 0, N - 1);
      const cc1 = clamp(Math.floor((b.x + 2.999) / HALF), 0, N - 1);
      const rr0 = clamp(Math.floor((b.y - 3) / HALF), 0, N - 1);
      const rr1 = clamp(Math.floor((b.y + 2.999) / HALF), 0, N - 1);
      for (let r = rr0; r <= rr1; r++) {
        for (let c = cc0; c <= cc1; c++) {
          const idx = r * N + c;
          const w = walls[idx];
          if (w === BRICK) {
            walls[idx] = EMPTY;
            removedBrick++;
            debris.push([c * HALF + 8, r * HALF + 8, 3, '#c06135']);
          } else if (w === STEEL) {
            hitSteel = true;
            if (b.power) {
              walls[idx] = EMPTY;
              removedSteel++;
              debris.push([c * HALF + 8, r * HALF + 8, 4, '#e8eef5']);
            }
          }
        }
      }
    }

    for (const d of debris) {
      spawnDebris(d[0], d[1], d[2], d[3], 85, 0.38);
    }

    if (removedBrick > 0 || removedSteel > 0) {
      Sfx.play(removedSteel > 0 ? 'steel' : 'brick');
    } else if (hitSteel) {
      // 普通子弹打在钢墙上：火花四溅
      spawnDebris(b.x + DX[b.dir] * 3, b.y + DY[b.dir] * 3, 5, '#fff3c4', 90, 0.22);
      Sfx.play('steel');
    }
  }

  function bulletDuels() {
    for (const a of state.bullets) {
      if (a.dead || a.owner !== 'player') continue;
      for (const c of state.bullets) {
        if (c.dead || c.owner !== 'enemy') continue;
        if (Math.abs(a.x - c.x) < 7 && Math.abs(a.y - c.y) < 7) {
          a.dead = true;
          c.dead = true;
          spawnDebris((a.x + c.x) / 2, (a.y + c.y) / 2, 5, '#fff3c4', 70, 0.22);
          Sfx.play('steel');
          break;
        }
      }
    }
  }

  /* ============================== 伤害与死亡 ============================== */
  function hitEnemy(e, b) {
    if (e.dead) return;
    if (e.hp > 1) {
      e.hp--;
      e.hitFlash = 0.14;
      spawnDebris(b.x, b.y, 6, '#ffd166', 95, 0.25);
      Sfx.play('hit');
      return;
    }
    const def = ENEMY_TYPES[e.type];
    addScore(def.score);
    addFloat(e.x + 14, e.y + 2, '+' + def.score, '#ffe08a');
    spawnExplosion(e.x + 14, e.y + 14, e.type === 'armor' ? 'big' : 'normal');
    Sfx.play('explode');
    e.dead = true;
    const q = state.queue[e.queueIndex];
    if (q && q.status !== 'dead') { q.status = 'dead'; refreshEnemyHUD(); }
    if (e.bonus) dropPowerup(e.x + 14, e.y + 14);
  }

  function killEnemyByBomb(e) {
    if (e.dead) return;
    const def = ENEMY_TYPES[e.type];
    addScore(def.score);
    addFloat(e.x + 14, e.y + 2, '+' + def.score, '#ffe08a');
    spawnExplosion(e.x + 14, e.y + 14, 'big');
    e.dead = true;
    const q = state.queue[e.queueIndex];
    if (q && q.status !== 'dead') q.status = 'dead';
    if (e.bonus) dropPowerup(e.x + 14, e.y + 14);
  }

  function hitPlayer() {
    const p = state.player;
    if (!p || state.mode !== 'playing') return;
    if (p.shield > 0) {
      spawnDebris(p.x + 14, p.y + 14, 6, '#9fe8ff', 85, 0.25);
      Sfx.play('hit');
      return;
    }
    spawnExplosion(p.x + 14, p.y + 14, 'big');
    Sfx.play('explode');
    state.player = null;
    state.lives = Math.max(0, state.lives - 1);
    state.playerLevel = 0;
    updateLivesHUD();
    updatePowerHUD();
    refreshEffectsHUD(true);
    if (state.lives <= 0) {
      endGame('lives');
    } else {
      state.playerRespawnTimer = 1.4;
    }
  }

  function destroyBase() {
    if (!state.base.alive) return;
    state.base.alive = false;
    spawnExplosion(baseX + 14, baseY + 14, 'huge');
    Sfx.play('bigExplode');
    state.shake = 0.6;
    endGame('base');
  }

  /* ============================== 道具 ============================== */
  function dropPowerup(x, y) {
    const kind = POWERUP_POOL[(Math.random() * POWERUP_POOL.length) | 0];
    const p = {
      x: clamp(x, 22, W - 22),
      y: clamp(y, 22, H - 22),
      kind: kind,
      timer: POWERUP_TIME,
      maxTimer: POWERUP_TIME,
    };
    if (state.powerups.length >= 3) state.powerups.shift();
    state.powerups.push(p);
    Sfx.play('spawn');
  }

  function applyPowerup(p) {
    switch (p.kind) {
      case 'star':
        if (state.playerLevel < 2) {
          state.playerLevel++;
          addFloat(p.x, p.y - 10, '火力升级!', '#ffd24a');
        } else {
          addScore(500);
          addFloat(p.x, p.y - 10, '火力已满 +500', '#ffd24a');
        }
        Sfx.play('powerup');
        updatePowerHUD();
        break;
      case 'shield':
        if (state.player) state.player.shield = Math.max(state.player.shield, 8);
        addFloat(p.x, p.y - 10, '护盾 8 秒', '#7fd8ff');
        Sfx.play('powerup');
        break;
      case 'freeze':
        state.freezeTimer = 7;
        addFloat(p.x, p.y - 10, '敌军冻结 7 秒', '#9fe8ff');
        Sfx.play('freeze');
        break;
      case 'bomb':
        addFloat(p.x, p.y - 10, '全屏轰炸!', '#ff8a5c');
        Sfx.play('bigExplode');
        for (const e of state.enemies.slice()) killEnemyByBomb(e);
        refreshEnemyHUD();
        break;
      case 'shovel':
        fortifyBase();
        state.shovelTimer = 15;
        addFloat(p.x, p.y - 10, '基地加固 15 秒', '#ffd24a');
        Sfx.play('shovel');
        break;
      default: break;
    }
    refreshEffectsHUD(true);
  }

  function updatePowerups(dt) {
    for (const p of state.powerups) {
      if (p.dead) continue;
      p.timer -= dt;
      if (p.timer <= 0) { p.dead = true; continue; }
      const pl = state.player;
      if (pl && rectsOverlap(p.x - 12, p.y - 12, 24, 24, pl.x, pl.y, pl.size, pl.size)) {
        p.dead = true;
        applyPowerup(p);
      }
    }
    state.powerups = state.powerups.filter(function (p) { return !p.dead; });
  }

  /* ============================== 粒子与飘字 ============================== */
  function spawnDebris(x, y, count, color, speed, life) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TAU;
      const sp = speed * (0.3 + Math.random() * 0.8);
      const lf = life * (0.6 + Math.random() * 0.6);
      state.particles.push({
        kind: 'spark', x: x, y: y,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 18,
        life: lf, maxLife: lf, size: rand(1.6, 3.2), color: color, drag: 1.6,
      });
    }
  }

  function spawnExplosion(x, y, size) {
    const n = size === 'huge' ? 46 : size === 'big' ? 30 : 16;
    const colors = ['#fff3c4', '#ffd166', '#ff9f43', '#ff6b3d', '#e8e8e8', '#7d8590'];
    const baseSpeed = size === 'normal' ? 45 : 75;
    const extraSpeed = size === 'huge' ? 230 : 150;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU;
      const sp = baseSpeed + Math.random() * extraSpeed;
      const lf = rand(0.3, size === 'normal' ? 0.6 : 0.85);
      state.particles.push({
        kind: 'spark', x: x + rand(-4, 4), y: y + rand(-4, 4),
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        life: lf, maxLife: lf, size: rand(2, 5), color: colors[(Math.random() * colors.length) | 0], drag: 2.2,
      });
    }
    const ringLife = size === 'normal' ? 0.28 : 0.45;
    state.particles.push({
      kind: 'ring', x: x, y: y, life: ringLife, maxLife: ringLife,
      r0: 6, r1: size === 'huge' ? 64 : size === 'big' ? 44 : 26, color: '#ffd28a',
    });
    if (size === 'huge') state.shake = Math.max(state.shake, 0.55);
    else if (size === 'big') state.shake = Math.max(state.shake, 0.3);
    else state.shake = Math.max(state.shake, 0.12);
  }

  function addFloat(x, y, text, color) {
    state.floats.push({ x: clamp(x, 40, W - 40), y: clamp(y, 24, H - 24), text: text, color: color || '#fff', life: 1.15, maxLife: 1.15 });
  }

  function updateParticles(dt) {
    for (const p of state.particles) {
      if (p.kind === 'ring') { p.life -= dt; continue; }
      p.life -= dt;
      const damp = Math.max(0, 1 - p.drag * dt);
      p.vx *= damp;
      p.vy *= damp;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    for (let i = state.particles.length - 1; i >= 0; i--) {
      if (state.particles[i].life <= 0) state.particles.splice(i, 1);
    }
  }

  function updateFloats(dt) {
    for (const f of state.floats) f.life -= dt;
    for (let i = state.floats.length - 1; i >= 0; i--) {
      if (state.floats[i].life <= 0) state.floats.splice(i, 1);
    }
  }

  /* ============================== 敌军 AI ============================== */
  function updateEnemySpawn(dt) {
    if (state.spawnedCount >= state.queue.length) return;
    if (state.enemies.length >= MAX_ON_FIELD) return;
    state.spawnTimer -= dt;
    if (state.spawnTimer > 0) return;

    for (let k = 0; k < 3; k++) {
      const col = SPAWN_COLS[(state.spawnPointIndex + k) % 3];
      const x = col * TILE + 2, y = 2;
      if (!isSpawnFree(x, y)) continue;

      const idx = state.spawnedCount++;
      const q = state.queue[idx];
      q.status = 'active';
      const e = makeEnemy(q, idx);
      e.x = x; e.y = y;
      state.enemies.push(e);
      state.spawnPointIndex = (state.spawnPointIndex + k + 1) % 3;
      state.spawnTimer = SPAWN_INTERVAL[state.levelIndex] || 2.0;
      Sfx.play('spawn');
      return;
    }
    state.spawnTimer = 0.35;
  }

  function chooseEnemyDir(e) {
    const usePlayer = state.player && Math.random() < 0.45;
    const target = usePlayer ? state.player : { x: baseX, y: baseY };
    const tx = target.x + 14 - (e.x + 14);
    const ty = target.y + 14 - (e.y + 14);
    const pref = [0, 0, 0, 0];
    if (ty < -8) pref[UP] = 3;
    if (tx > 8) pref[RIGHT] = 3;
    if (ty > 8) pref[DOWN] = 3;
    if (tx < -8) pref[LEFT] = 3;

    const options = [];
    let total = 0;
    for (let d = 0; d < 4; d++) {
      if (!dirClear(e, d)) continue;
      let w = 1 + pref[d];
      if (d === ((e.dir + 2) % 4)) w *= 0.3;
      if (d === e.dir) w *= 0.55;
      options.push([d, w]);
      total += w;
    }
    if (!options.length || total <= 0) {
      // 无路可走：掉头等待时机
      e.dir = (e.dir + 2) % 4;
      snapTank(e, e.dir);
      e.moveTimer = 0.4;
      return;
    }
    let r = Math.random() * total;
    let pick = options[0][0];
    for (const opt of options) {
      r -= opt[1];
      if (r <= 0) { pick = opt[0]; break; }
    }
    e.dir = pick;
    snapTank(e, pick);
    e.moveTimer = rand(0.5, 2.0);
  }

  function updateEnemy(e, dt) {
    if (e.spawning > 0) {
      e.spawning -= dt;
      return;
    }
    if (e.hitFlash > 0) e.hitFlash -= dt;
    if (state.freezeTimer > 0) return;

    if (e.fireCooldown > 0) e.fireCooldown -= dt;
    e.moveTimer -= dt;
    const moved = moveTank(e, e.dir, e.speed * dt);
    if (!moved || e.moveTimer <= 0) chooseEnemyDir(e);

    if (e.fireCooldown <= 0) {
      if (countBullets('enemy') < MAX_ENEMY_BULLETS) {
        fireBullet(e, e.bulletSpeed, false, 'enemy');
        Sfx.play('enemyShoot');
        const def = ENEMY_TYPES[e.type];
        e.fireCooldown = rand(def.fireInterval[0], def.fireInterval[1]);
      } else {
        e.fireCooldown = 0.3;
      }
    }
  }

  /* ============================== 主更新 ============================== */
  function updatePlayer(dt) {
    const p = state.player;
    if (!p) return;
    if (p.shield > 0) p.shield = Math.max(0, p.shield - dt);
    if (p.fireCooldown > 0) p.fireCooldown -= dt;
    const dir = currentDir();
    if (dir !== null) {
      if (p.dir !== dir) {
        p.dir = dir;
        snapTank(p, dir);
      }
      moveTank(p, dir, p.speed * dt);
    }
    if ((fireKey || fireTouch) && p.fireCooldown <= 0) tryFirePlayer(p);
  }

  function updateBanner(dt) {
    if (state.banner) {
      state.banner.timer -= dt;
      if (state.banner.timer <= 0) state.banner = null;
    }
  }

  function updatePlaying(dt) {
    // 1. 全局计时器
    if (state.freezeTimer > 0) {
      state.freezeTimer = Math.max(0, state.freezeTimer - dt);
    }
    if (state.shovelTimer > 0) {
      state.shovelTimer -= dt;
      if (state.shovelTimer <= 0) {
        state.shovelTimer = 0;
        restoreBaseWalls();
      }
    }
    updateBanner(dt);

    // 2. 玩家重生（出生点被敌军占用时稍等片刻再重试，避免坦克重叠卡死）
    if (!state.player && state.playerRespawnTimer > 0) {
      state.playerRespawnTimer -= dt;
      if (state.playerRespawnTimer <= 0) {
        if (state.lives > 0) {
          const sx = PLAYER_SPAWN.col * TILE + 2;
          const sy = PLAYER_SPAWN.row * TILE + 2;
          if (isSpawnFree(sx, sy)) {
            state.playerRespawnTimer = 0;
            createPlayer();
          } else {
            state.playerRespawnTimer = 0.15;
          }
        } else {
          state.playerRespawnTimer = 0;
        }
      }
    }

    // 3. 敌军生成
    updateEnemySpawn(dt);

    // 4. 玩家
    updatePlayer(dt);

    // 5. 敌军
    for (const e of state.enemies) updateEnemy(e, dt);
    if (state.enemies.some(function (e) { return e.dead; })) {
      state.enemies = state.enemies.filter(function (e) { return !e.dead; });
    }
    if (state.mode !== 'playing') return;

    // 6. 子弹
    updateBullets(dt);
    if (state.enemies.some(function (e) { return e.dead; })) {
      state.enemies = state.enemies.filter(function (e) { return !e.dead; });
    }
    if (state.mode !== 'playing') return;

    // 7. 道具
    updatePowerups(dt);
    if (state.enemies.some(function (e) { return e.dead; })) {
      state.enemies = state.enemies.filter(function (e) { return !e.dead; });
    }

    // 8. 粒子、飘字、HUD
    updateParticles(dt);
    updateFloats(dt);
    refreshEffectsHUD(false);

    // 9. 过关判定
    if (state.mode === 'playing' && state.spawnedCount >= state.queue.length && state.enemies.length === 0) {
      stageClear();
    }
  }

  function updateAmbient(dt) {
    updateParticles(dt);
    updateFloats(dt);
    updateBanner(dt);
  }

  function update(dt) {
    state.time += dt;
    if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 2.2);

    if (state.mode === 'playing') {
      updatePlaying(dt);
    } else if (state.mode === 'clear') {
      updateAmbient(dt);
      state.clearTimer -= dt;
      if (state.clearTimer <= 0) nextLevel();
    } else if (state.mode === 'victory' || state.mode === 'gameover') {
      updateAmbient(dt);
      if (state.overlayDelay > 0) {
        state.overlayDelay -= dt;
        if (state.overlayDelay <= 0) {
          state.overlayDelay = 0;
          if (state.mode === 'victory') showOverlay(victoryConfig());
          else showOverlay(gameOverConfig());
        }
      }
    }
  }

  /* ============================== 渲染：场景 ============================== */
  function drawGround(g) {
    g.fillStyle = '#0b0e13';
    g.fillRect(0, 0, W, H);
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if ((r + c) % 2 === 0) {
          g.fillStyle = 'rgba(255, 255, 255, 0.014)';
          g.fillRect(c * TILE, r * TILE, TILE, TILE);
        }
      }
    }
    const grad = g.createRadialGradient(W / 2, H / 2, H * 0.32, W / 2, H / 2, H * 0.78);
    grad.addColorStop(0, 'rgba(0, 0, 0, 0)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0.42)');
    g.fillStyle = grad;
    g.fillRect(0, 0, W, H);
  }

  const BRICK_COLORS = ['#b8582f', '#a94c28', '#c06135', '#9d4523'];

  function drawBrickCell(g, x, y, cx, cy) {
    g.fillStyle = '#3a1b13';
    g.fillRect(x, y, 16, 16);
    // 上排：2 块 8x7 的砖
    drawBrickPiece(g, x, y, 8, 7, cx, cy, 0);
    drawBrickPiece(g, x + 8, y, 8, 7, cx, cy, 1);
    // 下排：错缝 4 / 8 / 4
    drawBrickPiece(g, x, y + 8, 4, 7, cx, cy, 2);
    drawBrickPiece(g, x + 4, y + 8, 8, 7, cx, cy, 3);
    drawBrickPiece(g, x + 12, y + 8, 4, 7, cx, cy, 4);
  }

  function drawBrickPiece(g, x, y, w, h, cx, cy, k) {
    const col = BRICK_COLORS[(hash2(cx * 5 + k, cy * 7 - k) * BRICK_COLORS.length) | 0];
    g.fillStyle = col;
    g.fillRect(x + 0.5, y + 0.5, w - 1, h - 1);
    g.fillStyle = 'rgba(255, 190, 140, 0.22)';
    g.fillRect(x + 0.5, y + 0.5, w - 1, 1);
    g.fillStyle = 'rgba(0, 0, 0, 0.16)';
    g.fillRect(x + 0.5, y + h - 1.5, w - 1, 1);
  }

  function drawSteelCell(g, x, y) {
    g.fillStyle = '#8d99a8';
    g.fillRect(x, y, 16, 16);
    g.fillStyle = '#d7dfe8';
    g.fillRect(x, y, 16, 2);
    g.fillRect(x, y, 2, 16);
    g.fillStyle = '#596472';
    g.fillRect(x, y + 14, 16, 2);
    g.fillRect(x + 14, y, 2, 16);
    g.fillStyle = '#b9c4d0';
    g.fillRect(x + 3, y + 3, 10, 10);
    g.fillStyle = '#eef2f6';
    g.fillRect(x + 4, y + 4, 3, 3);
    g.fillStyle = '#8d99a8';
    g.fillRect(x + 10, y + 10, 3, 3);
  }

  function drawWaterCell(g, x, y, cx, cy, t) {
    g.fillStyle = '#0f3a66';
    g.fillRect(x, y, 16, 16);
    g.fillStyle = 'rgba(40, 120, 190, 0.28)';
    g.fillRect(x, y, 16, 3);
    for (let k = 0; k < 2; k++) {
      const ph = t * 2.2 + cx * 0.7 + cy * 1.1 + k * 1.9;
      const yy = y + 6 + k * 6 + Math.sin(ph) * 1.6;
      g.strokeStyle = k === 0 ? 'rgba(122, 196, 240, 0.75)' : 'rgba(70, 150, 215, 0.7)';
      g.lineWidth = 1.2;
      g.beginPath();
      g.moveTo(x + 1, yy);
      g.quadraticCurveTo(x + 4, yy - 2, x + 8, yy);
      g.quadraticCurveTo(x + 12, yy + 2, x + 15, yy);
      g.stroke();
    }
  }

  function drawWallsBase(g) {
    const t = state.time;
    const flash = state.shovelTimer > 0 && state.shovelTimer <= 3 && (Math.floor(t * 8) % 2 === 0);
    for (let cy = 0; cy < N; cy++) {
      for (let cx = 0; cx < N; cx++) {
        const w = walls[cy * N + cx];
        if (w === EMPTY || w === TREE) continue;
        const x = cx * HALF, y = cy * HALF;
        if (w === BRICK) {
          drawBrickCell(g, x, y, cx, cy);
        } else if (w === STEEL) {
          if (flash && baseWallSet.has(cy * N + cx)) drawBrickCell(g, x, y, cx, cy);
          else drawSteelCell(g, x, y);
        } else if (w === WATER) {
          drawWaterCell(g, x, y, cx, cy, t);
        }
      }
    }
  }

  function drawTrees(g) {
    for (let cy = 0; cy < N; cy++) {
      for (let cx = 0; cx < N; cx++) {
        if (walls[cy * N + cx] !== TREE) continue;
        const x = cx * HALF, y = cy * HALF;
        g.fillStyle = '#173d23';
        g.fillRect(x, y, 16, 16);
        for (let k = 0; k < 4; k++) {
          const h1 = hash2(cx * 13 + k * 7, cy * 17 - k * 3);
          const h2 = hash2(cx * 3 + k * 11, cy * 5 + k * 19);
          const bx = x + 2 + h1 * 12;
          const by = y + 2 + h2 * 12;
          const r = 3.2 + h1 * 2.4;
          g.fillStyle = k % 2 === 0 ? '#2f7a3a' : '#3f9b49';
          g.beginPath();
          g.arc(bx, by, r, 0, TAU);
          g.fill();
        }
        const hh = hash2(cx * 9, cy * 9);
        g.fillStyle = 'rgba(120, 210, 120, 0.55)';
        g.beginPath();
        g.arc(x + 3 + hh * 9, y + 3 + (1 - hh) * 8, 1.6, 0, TAU);
        g.fill();
      }
    }
  }

  function drawBase(g) {
    g.save();
    g.translate(baseX + 14, baseY + 14);
    if (state.base.alive) {
      g.fillStyle = '#1b2230';
      rr(g, -14, -14, 28, 28, 6); g.fill();
      g.strokeStyle = 'rgba(244, 195, 79, 0.85)';
      g.lineWidth = 1.5;
      rr(g, -13.2, -13.2, 26.4, 26.4, 5); g.stroke();

      // 翅膀
      for (const sx of [1, -1]) {
        g.save();
        g.scale(sx, 1);
        g.beginPath();
        g.moveTo(-3, -2);
        g.lineTo(-12, -7);
        g.lineTo(-10, -1);
        g.lineTo(-12.5, 4);
        g.lineTo(-4, 4.5);
        g.closePath();
        g.fillStyle = '#d9a333';
        g.fill();
        g.strokeStyle = '#8a5d16';
        g.lineWidth = 0.8;
        g.stroke();
        g.restore();
      }
      // 尾羽
      g.fillStyle = '#d9a333';
      g.beginPath();
      g.moveTo(-4, 6); g.lineTo(0, 12); g.lineTo(4, 6);
      g.closePath(); g.fill();
      // 身体
      g.fillStyle = '#f4c34f';
      g.beginPath();
      g.ellipse(0, 2, 5, 7.5, 0, 0, TAU);
      g.fill();
      // 头
      g.fillStyle = '#ffe08a';
      g.beginPath();
      g.arc(0, -6.5, 4.2, 0, TAU);
      g.fill();
      // 喙
      g.fillStyle = '#ff8a3d';
      g.beginPath();
      g.moveTo(3.2, -7.8); g.lineTo(7.6, -6); g.lineTo(3.2, -4.6);
      g.closePath(); g.fill();
      // 眼睛
      g.fillStyle = '#2a1c06';
      g.beginPath();
      g.arc(-0.8, -7, 0.9, 0, TAU);
      g.fill();
      // 高光
      g.fillStyle = 'rgba(255, 255, 255, 0.35)';
      g.beginPath();
      g.ellipse(-1.6, 0.5, 1.4, 4, 0.15, 0, TAU);
      g.fill();
    } else {
      g.fillStyle = '#141820';
      rr(g, -14, -14, 28, 28, 6); g.fill();
      g.strokeStyle = 'rgba(120, 130, 145, 0.5)';
      g.lineWidth = 1.5;
      rr(g, -13.2, -13.2, 26.4, 26.4, 5); g.stroke();
      g.fillStyle = '#4a505a';
      g.beginPath();
      g.moveTo(-10, 6); g.lineTo(-6, -4); g.lineTo(0, 2);
      g.lineTo(5, -6); g.lineTo(10, 5); g.lineTo(4, 9); g.lineTo(-4, 8);
      g.closePath(); g.fill();
      g.strokeStyle = '#2b3038';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(-4, -2); g.lineTo(2, 4);
      g.moveTo(4, -3); g.lineTo(-2, 6);
      g.stroke();
    }
    g.restore();
  }

  /* ============================== 渲染：坦克 ============================== */
  function tankPalette(t) {
    if (t.isPlayer) return PLAYER_PALETTE;
    if (t.bonus) {
      return Math.sin(state.time * 12) > 0 ? BONUS_PALETTES[0] : BONUS_PALETTES[1];
    }
    if (t.type === 'armor') return ARMOR_COLORS[clamp(t.hp, 1, 4) - 1];
    return ENEMY_PALETTES[t.type] || ENEMY_PALETTES.basic;
  }

  function drawTankBody(g, pal, trackOffset) {
    // 阴影
    g.fillStyle = 'rgba(0, 0, 0, 0.32)';
    rr(g, -12, -10, 26, 26, 5);
    g.fill();

    // 履带
    g.fillStyle = pal.track;
    rr(g, -13.5, -12.5, 6.5, 25, 2); g.fill();
    rr(g, 7, -12.5, 6.5, 25, 2); g.fill();
    // 履带纹路
    g.fillStyle = 'rgba(255, 255, 255, 0.16)';
    for (let i = 0; i < 5; i++) {
      const yy = -12 + ((((i * 5 - trackOffset) % 25) + 25) % 25);
      g.fillRect(-13.5, yy, 6.5, 1.6);
      g.fillRect(7, yy, 6.5, 1.6);
    }

    // 车体
    g.fillStyle = pal.dark;
    rr(g, -8.5, -11.5, 17, 25.5, 3.5); g.fill();
    g.fillStyle = pal.main;
    rr(g, -7, -10, 14, 22, 3); g.fill();
    // 车体高光
    g.fillStyle = pal.light;
    g.globalAlpha = 0.55;
    g.fillRect(-6, -9.5, 2, 19);
    g.globalAlpha = 1;

    // 炮塔
    g.fillStyle = pal.dark;
    g.beginPath(); g.arc(0, 0, 6.6, 0, TAU); g.fill();
    g.fillStyle = pal.light;
    g.beginPath(); g.arc(0, 0, 5.4, 0, TAU); g.fill();
    g.fillStyle = pal.main;
    g.beginPath(); g.arc(0, 0.7, 4.2, 0, TAU); g.fill();

    // 炮管
    g.fillStyle = pal.dark;
    rr(g, -2.7, -15, 5.4, 13.5, 1.6); g.fill();
    g.fillStyle = pal.light;
    g.fillRect(-1.2, -14, 2.4, 10);
  }

  function drawSpawnStar(g, cx, cy) {
    const k = 0.5 + 0.5 * Math.sin(state.time * 26);
    const r1 = 7 + 7 * k;
    const r2 = 2.2 + 2.4 * k;
    g.save();
    g.translate(cx, cy);
    g.rotate(state.time * 7);
    starPath(g, 0, 0, r1, r2, 4, 0);
    g.fillStyle = '#2f9fd4';
    g.fill();
    starPath(g, 0, 0, r1 * 0.58, r2 * 0.5, 4, 0);
    g.fillStyle = '#e8fbff';
    g.fill();
    g.restore();
  }

  function drawTankOne(g, t) {
    const cx = t.x + TANK_SIZE / 2;
    const cy = t.y + TANK_SIZE / 2;

    if (t.spawning > 0) {
      drawSpawnStar(g, cx, cy);
      return;
    }

    const pal = tankPalette(t);
    g.save();
    g.translate(cx, cy);
    g.rotate(t.dir * Math.PI / 2);
    drawTankBody(g, pal, t.trackOffset);

    // 玩家火力星级标记
    if (t.isPlayer) {
      const lvl = state.playerLevel;
      g.fillStyle = '#3f2a08';
      if (lvl >= 1) { starPath(g, lvl >= 2 ? -4 : 0, 8.4, 2.8, 1.25, 5, -Math.PI / 2); g.fill(); }
      if (lvl >= 2) { starPath(g, 4, 8.4, 2.8, 1.25, 5, -Math.PI / 2); g.fill(); }
    }

    // 被击中闪白
    if (t.hitFlash > 0) {
      g.fillStyle = 'rgba(255, 255, 255, ' + clamp(t.hitFlash / 0.14, 0, 1) * 0.65 + ')';
      rr(g, -13.5, -13, 27, 26.5, 4); g.fill();
    }
    g.restore();

    // 冰冻覆盖层
    if (!t.isPlayer && state.freezeTimer > 0) {
      g.save();
      g.fillStyle = 'rgba(140, 225, 255, 0.32)';
      rr(g, cx - 13.5, cy - 13.5, 27, 27, 4); g.fill();
      g.strokeStyle = 'rgba(215, 246, 255, 0.78)';
      g.lineWidth = 1.2;
      rr(g, cx - 13.5, cy - 13.5, 27, 27, 4); g.stroke();
      g.restore();
    }

    // 护盾光环
    if (t.shield > 0) {
      const blinkOut = t.shield < 1.2 && Math.floor(state.time * 14) % 2 === 0;
      if (!blinkOut) {
        const pulse = 0.5 + 0.5 * Math.sin(state.time * 9);
        g.save();
        g.strokeStyle = 'rgba(120, 225, 255, ' + (0.55 + 0.35 * pulse) + ')';
        g.lineWidth = 2;
        g.beginPath(); g.arc(cx, cy, 18.5 + pulse * 1.2, 0, TAU); g.stroke();
        g.strokeStyle = 'rgba(255, 255, 255, 0.35)';
        g.lineWidth = 1;
        g.beginPath(); g.arc(cx, cy, 21 + pulse, 0, TAU); g.stroke();
        g.restore();
      }
    }
  }

  function drawTanks(g) {
    for (const e of state.enemies) {
      if (!e.dead) drawTankOne(g, e);
    }
    if (state.player) drawTankOne(g, state.player);
  }

  function drawBullets(g) {
    g.save();
    g.lineCap = 'round';
    for (const b of state.bullets) {
      if (b.dead) continue;
      const isPlayer = b.owner === 'player';
      g.strokeStyle = isPlayer ? 'rgba(255, 214, 110, 0.45)' : 'rgba(255, 116, 74, 0.45)';
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(b.x, b.y);
      g.lineTo(b.x - DX[b.dir] * 10, b.y - DY[b.dir] * 10);
      g.stroke();

      g.fillStyle = isPlayer ? (b.power ? '#fff3c4' : '#ffe08a') : '#ff9366';
      g.beginPath(); g.arc(b.x, b.y, 3.3, 0, TAU); g.fill();
      g.fillStyle = '#ffffff';
      g.beginPath(); g.arc(b.x, b.y, 1.5, 0, TAU); g.fill();

      if (b.power) {
        g.strokeStyle = 'rgba(255, 240, 180, 0.85)';
        g.lineWidth = 1;
        g.beginPath(); g.arc(b.x, b.y, 5.2, 0, TAU); g.stroke();
      }
    }
    g.restore();
  }

  /* ============================== 渲染：道具 ============================== */
  function drawPowerupGlyph(g, kind, color) {
    if (kind === 'star') {
      starPath(g, 0, 0.5, 8.2, 3.7, 5, -Math.PI / 2);
      g.fillStyle = '#ffd24a'; g.fill();
      g.strokeStyle = '#8a5d16'; g.lineWidth = 1.2; g.stroke();
      g.fillStyle = 'rgba(255, 255, 255, 0.6)';
      g.beginPath(); g.arc(-1.8, -1.8, 1.4, 0, TAU); g.fill();
    } else if (kind === 'shield') {
      g.beginPath();
      g.moveTo(0, -8.5);
      g.lineTo(7, -5.5);
      g.lineTo(7, 0.5);
      g.quadraticCurveTo(7, 6, 0, 9);
      g.quadraticCurveTo(-7, 6, -7, 0.5);
      g.lineTo(-7, -5.5);
      g.closePath();
      g.fillStyle = '#2f9fe0'; g.fill();
      g.strokeStyle = '#d6f2ff'; g.lineWidth = 1.4; g.stroke();
      g.fillStyle = '#ffffff';
      g.fillRect(-1.5, -4.5, 3, 9);
      g.fillRect(-4.5, -1.5, 9, 3);
    } else if (kind === 'freeze') {
      g.strokeStyle = '#eafcff';
      g.lineWidth = 2;
      g.lineCap = 'round';
      for (let i = 0; i < 3; i++) {
        const a = i * Math.PI / 3 + Math.PI / 2;
        const dx = Math.cos(a), dy = Math.sin(a);
        g.beginPath();
        g.moveTo(-dx * 8, -dy * 8);
        g.lineTo(dx * 8, dy * 8);
        g.stroke();
        for (const sgn of [-1, 1]) {
          const bx = dx * 4.6 * sgn, by = dy * 4.6 * sgn;
          const a2 = a + Math.PI / 4 * sgn;
          g.beginPath();
          g.moveTo(bx, by);
          g.lineTo(bx + Math.cos(a2 - Math.PI / 2) * 3, by + Math.sin(a2 - Math.PI / 2) * 3);
          g.stroke();
        }
      }
      g.fillStyle = '#ffffff';
      g.beginPath(); g.arc(0, 0, 2.2, 0, TAU); g.fill();
    } else if (kind === 'bomb') {
      g.fillStyle = '#ff9a4d';
      g.beginPath(); g.arc(-0.5, 1.5, 6.6, 0, TAU); g.fill();
      g.strokeStyle = '#ffd9a8'; g.lineWidth = 1.2; g.stroke();
      g.fillStyle = 'rgba(255, 255, 255, 0.55)';
      g.beginPath(); g.arc(-2.8, -0.8, 1.7, 0, TAU); g.fill();
      g.strokeStyle = '#ffe2b5'; g.lineWidth = 1.8; g.lineCap = 'round';
      g.beginPath(); g.moveTo(3, -3.5); g.quadraticCurveTo(6, -5, 5.5, -8); g.stroke();
      g.fillStyle = '#fff3a8';
      starPath(g, 6, -8.5, 3, 1.3, 4, state.time * 6); g.fill();
    } else if (kind === 'shovel') {
      const cells = [[-7.5, -7.5], [0.5, -7.5], [-7.5, 0.5], [0.5, 0.5]];
      for (const c of cells) {
        g.fillStyle = '#c9d3de';
        g.fillRect(c[0], c[1], 6.5, 6.5);
        g.fillStyle = '#f2f6fa';
        g.fillRect(c[0], c[1], 6.5, 1.4);
        g.fillRect(c[0], c[1], 1.4, 6.5);
        g.fillStyle = '#7a8797';
        g.fillRect(c[0] + 5.1, c[1] + 1.4, 1.4, 5.1);
        g.fillRect(c[0] + 1.4, c[1] + 5.1, 5.1, 1.4);
      }
      g.fillStyle = '#ffb454';
      g.fillRect(-1, -1, 2, 2);
    }
  }

  function drawPowerups(g) {
    for (const p of state.powerups) {
      if (p.dead) continue;
      const style = POWERUP_STYLE[p.kind] || POWERUP_STYLE.star;
      const blink = p.timer < 4 && Math.floor(state.time * 8) % 2 === 0;
      g.save();
      if (blink) g.globalAlpha = 0.35;
      const bob = Math.sin(state.time * 4 + p.x * 0.07) * 1.6;
      g.translate(p.x, p.y + bob);

      // 光晕
      const glow = g.createRadialGradient(0, 0, 4, 0, 0, 22);
      glow.addColorStop(0, style.glow);
      glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      g.fillStyle = glow;
      g.beginPath(); g.arc(0, 0, 22, 0, TAU); g.fill();

      // 底板
      g.fillStyle = 'rgba(14, 18, 26, 0.94)';
      rr(g, -12.5, -12.5, 25, 25, 6.5); g.fill();
      g.strokeStyle = style.color;
      g.lineWidth = 1.8;
      rr(g, -12.5, -12.5, 25, 25, 6.5); g.stroke();

      drawPowerupGlyph(g, p.kind, style.color);
      g.restore();
    }
  }

  /* ============================== 渲染：粒子 / 飘字 / 横幅 ============================== */
  function drawParticles(g) {
    for (const p of state.particles) {
      const a = clamp(p.life / p.maxLife, 0, 1);
      if (p.kind === 'ring') {
        const k = 1 - a;
        const r = p.r0 + (p.r1 - p.r0) * k;
        g.strokeStyle = p.color;
        g.globalAlpha = a * 0.85;
        g.lineWidth = 1 + 3 * a;
        g.beginPath(); g.arc(p.x, p.y, r, 0, TAU); g.stroke();
        g.globalAlpha = 1;
      } else {
        g.globalAlpha = a;
        g.fillStyle = p.color;
        g.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
        g.globalAlpha = 1;
      }
    }
  }

  function drawFloats(g) {
    g.save();
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = '700 12px "Bahnschrift", "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif';
    for (const f of state.floats) {
      const k = 1 - clamp(f.life / f.maxLife, 0, 1);
      const y = f.y - k * 16;
      g.globalAlpha = clamp(f.life / 0.35, 0, 1);
      g.lineWidth = 3;
      g.strokeStyle = 'rgba(8, 10, 14, 0.85)';
      g.strokeText(f.text, f.x, y);
      g.fillStyle = f.color;
      g.fillText(f.text, f.x, y);
    }
    g.restore();
  }

  function drawBanner(g) {
    const b = state.banner;
    if (!b || b.timer <= 0) return;
    const elapsed = b.duration - b.timer;
    const alpha = Math.max(0, Math.min(1, elapsed / 0.25, b.timer / 0.45));
    if (alpha <= 0) return;
    g.save();
    g.globalAlpha = alpha;
    const cy = 150;
    const grad = g.createLinearGradient(0, 0, W, 0);
    grad.addColorStop(0, 'rgba(10, 13, 19, 0)');
    grad.addColorStop(0.2, 'rgba(10, 13, 19, 0.9)');
    grad.addColorStop(0.8, 'rgba(10, 13, 19, 0.9)');
    grad.addColorStop(1, 'rgba(10, 13, 19, 0)');
    g.fillStyle = grad;
    g.fillRect(0, cy - 38, W, 76);
    g.strokeStyle = 'rgba(244, 195, 79, 0.7)';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(64, cy - 38); g.lineTo(416, cy - 38);
    g.moveTo(64, cy + 38); g.lineTo(416, cy + 38);
    g.stroke();
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#f4c34f';
    g.font = '700 12px "Bahnschrift", "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif';
    g.fillText(b.sub, W / 2, cy - 19);
    g.fillStyle = '#ffffff';
    g.font = '800 30px "Bahnschrift", "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif';
    g.fillText(b.text, W / 2, cy + 10);
    g.restore();
  }

  /* ============================== 渲染主函数 ============================== */
  function render() {
    if (!ctx) return;
    ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    if (state.shake > 0) {
      const s = state.shake * 9;
      ctx.translate(rand(-s, s), rand(-s, s));
    }

    drawGround(ctx);
    drawWallsBase(ctx);
    drawBase(ctx);
    drawPowerups(ctx);
    drawTanks(ctx);
    drawBullets(ctx);
    drawTrees(ctx);
    drawParticles(ctx);
    drawFloats(ctx);

    // 冻结时的冰蓝边晕
    if (state.freezeTimer > 0 && state.mode === 'playing') {
      const grad = ctx.createRadialGradient(W / 2, H / 2, H * 0.34, W / 2, H / 2, H * 0.74);
      grad.addColorStop(0, 'rgba(90, 200, 255, 0)');
      grad.addColorStop(1, 'rgba(90, 200, 255, 0.18)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
    }

    drawBanner(ctx);
    ctx.restore();
  }

  /* ============================== 主循环 ============================== */
  let lastFrame = performance.now();
  let acc = 0;

  function frame(now) {
    let dt = (now - lastFrame) / 1000;
    lastFrame = now;
    if (dt > 0.1) dt = 0.1;
    if (dt < 0) dt = 0;
    acc += dt;
    let steps = 0;
    while (acc > 0.0001 && steps < 8) {
      const step = Math.min(acc, 1 / 60);
      update(step);
      acc -= step;
      steps++;
    }
    if (steps >= 8) acc = 0;
    render();
    requestAnimationFrame(frame);
  }

  /* ============================== 事件绑定与初始化 ============================== */
  function autoPause() {
    if (state.mode === 'playing') pauseGame();
    clearInputs(true);
  }

  function bindEvents() {
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('pointerdown', function () { Sfx.init(); }, { capture: true, passive: true });

    window.addEventListener('blur', autoPause);
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) autoPause();
    });

    if (els.overlayPrimary) {
      els.overlayPrimary.addEventListener('click', function (e) {
        Sfx.init();
        if (e.currentTarget && e.currentTarget.blur) e.currentTarget.blur();
        onPrimary();
      });
    }
    if (els.overlaySecondary) {
      els.overlaySecondary.addEventListener('click', function (e) {
        Sfx.init();
        if (e.currentTarget && e.currentTarget.blur) e.currentTarget.blur();
        onSecondary();
      });
    }
    if (els.btnPause) {
      els.btnPause.addEventListener('click', function (e) {
        Sfx.init();
        if (e.currentTarget && e.currentTarget.blur) e.currentTarget.blur();
        if (state.mode === 'playing') pauseGame();
        else if (state.mode === 'paused') resumeGame();
      });
    }
    if (els.btnSound) {
      els.btnSound.addEventListener('click', function (e) {
        toggleMute();
        if (e.currentTarget && e.currentTarget.blur) e.currentTarget.blur();
      });
    }

    bindTouchControls();
  }

  function init() {
    if (!els.canvas) return;
    ctx = els.canvas.getContext('2d');
    els.canvas.width = W * SCALE;
    els.canvas.height = H * SCALE;
    state.best = loadBest();

    // 触屏设备：显示虚拟按键
    try {
      if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) {
        document.body.classList.add('touch');
      }
    } catch (e) { /* 忽略 */ }

    bindEvents();
    updateSoundBtn();
    showMenu();

    // 仅在地址带 ?debug / #debug 时暴露调试句柄，供自动化测试使用
    try {
      if (/[?&#]debug/.test((window.location.search || '') + (window.location.hash || ''))) {
        window.__tank = {
          state: state,
          startGame: startGame,
          startStage: startStage,
          showMenu: showMenu,
          pauseGame: pauseGame,
          resumeGame: resumeGame,
          nextLevel: nextLevel,
          stageClear: stageClear,
          destroyBase: destroyBase,
          hitPlayer: hitPlayer,
          dropPowerup: dropPowerup,
          applyPowerup: applyPowerup,
          killEnemyByBomb: killEnemyByBomb,
          fortifyBase: fortifyBase,
          restoreBaseWalls: restoreBaseWalls,
          getWalls: function () { return walls; },
        };
      }
    } catch (e) { /* 忽略 */ }

    requestAnimationFrame(frame);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

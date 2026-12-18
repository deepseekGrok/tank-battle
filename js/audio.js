/* =========================================================================
 * js/audio.js — 坦克大战 复古音效合成器 (Web Audio API, 运行时合成, 无外部资源)
 *
 * 暴露全局 window.Sound:
 *   Sound.init()          创建/恢复 AudioContext（在用户手势里调用，可重复调用）
 *   Sound.play(name)      播放指定音效；未解锁 / 静音 / 未知名称时静默忽略
 *   Sound.setMuted(bool)  设置静音并持久化到 localStorage['tank-battle-muted']
 *   Sound.isMuted()       返回当前是否静音
 *   Sound.toggle()        切换静音，返回新的静音状态
 *   Sound.setVolume(0..1) 设置主音量（不持久化）
 *   Sound.destroy()       关闭并释放 AudioContext（之后可再次 init）
 *   Sound.muted           属性（读写），等价于 isMuted() / setMuted(v)
 *
 * 任何方法在任何状态下调用都不会抛出异常。
 * ========================================================================= */
(function () {
  'use strict';

  var STORAGE_KEY = 'tank-battle-muted';
  var DEFAULT_VOLUME = 0.45;   // 主音量 (建议 0.35 ~ 0.5)
  var MAX_VOICES = 24;         // 同时活跃的音频源上限，超过则丢弃新音效
  var DEFAULT_GAP = 0.028;     // 同名音效最小触发间隔(秒)，防止快速连发叠加爆音
  var MIN_GAIN = 0.0001;       // 指数包络不能到 0，用极小值代替
  var NOISE_SECONDS = 2;       // 白噪声缓冲长度(秒)

  var AudioCtor = window.AudioContext || window.webkitAudioContext;
  var ctx = null;              // 共享 AudioContext（首次 init 时创建）
  var master = null;           // 主增益节点 -> destination
  var noiseBuf = null;         // 懒加载的白噪声缓冲，所有噪声类音效复用
  var volume = DEFAULT_VOLUME;
  var muted = false;
  var activeVoices = 0;        // 当前活跃的音频源数量
  var lastPlayed = Object.create(null);
  var closing = false;

  // 读取上次保存的静音偏好
  try {
    var saved = window.localStorage.getItem(STORAGE_KEY);
    muted = (saved === '1' || saved === 'true');
  } catch (e) { muted = false; }

  // ---- 基础构件 ----------------------------------------------------------

  function clampGain(v) {
    return Math.max(MIN_GAIN, v);
  }

  // 启动并登记一个音频源：到点自动 stop，结束后断开节点并释放声部计数
  function register(src, stopAt, extra) {
    activeVoices++;
    var released = false;
    function release() {
      if (released) return;
      released = true;
      activeVoices = Math.max(0, activeVoices - 1);
      try { src.disconnect(); } catch (e) {}
      if (extra) {
        for (var i = 0; i < extra.length; i++) {
          try { extra[i].disconnect(); } catch (e) {}
        }
      }
    }
    src.onended = release;
    try { src.stop(stopAt); } catch (e) { release(); }
  }

  /**
   * 单个振荡器音符：Oscillator -> Gain(指数包络) -> [可选低通] -> master
   * @param {number} t      开始时间(ctx.currentTime 基准)
   * @param {string} type   波形: sine | square | sawtooth | triangle
   * @param {number} f0     起始频率(Hz)
   * @param {number} f1     结束频率(Hz)，为 0 或等于 f0 表示不滑音
   * @param {number} dur    总时长(秒)
   * @param {number} peak   峰值增益(相对 master)
   * @param {object} [opts] { attack, sweep, lp, detune, vibrato:{rate,depth} }
   */
  function tone(t, type, f0, f1, dur, peak, opts) {
    opts = opts || {};
    var o = ctx.createOscillator();
    var g = ctx.createGain();
    var attack = Math.min(opts.attack === undefined ? 0.004 : opts.attack, dur * 0.5);
    var extra = [];

    o.type = type;
    o.frequency.setValueAtTime(Math.max(1, f0), t);
    if (f1 && f1 !== f0) {
      o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + (opts.sweep || dur));
    }
    if (opts.detune) o.detune.setValueAtTime(opts.detune, t);

    // 轻微颤音：LFO 调制 detune（音分）
    if (opts.vibrato) {
      var lfo = ctx.createOscillator();
      var lfoGain = ctx.createGain();
      lfo.frequency.setValueAtTime(opts.vibrato.rate || 6, t);
      lfoGain.gain.setValueAtTime(opts.vibrato.depth || 10, t);
      lfo.connect(lfoGain);
      lfoGain.connect(o.detune);
      lfo.start(t);
      lfo.stop(t + dur + 0.02);
      extra.push(lfo, lfoGain);
    }

    // 指数包络：MIN -> peak(attack) -> MIN(dur)
    g.gain.setValueAtTime(MIN_GAIN, t);
    g.gain.exponentialRampToValueAtTime(clampGain(peak), t + attack);
    g.gain.exponentialRampToValueAtTime(MIN_GAIN, t + dur);

    o.connect(g);
    if (opts.lp) {
      // 可选低通，用来削掉方波/锯齿的刺耳高频
      var flt = ctx.createBiquadFilter();
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(Math.max(40, opts.lp), t);
      g.connect(flt);
      flt.connect(master);
      extra.push(flt);
    } else {
      g.connect(master);
    }
    extra.push(g);

    o.start(t);
    register(o, t + dur + 0.02, extra);
  }

  // 懒加载 2 秒白噪声缓冲（只生成一次，循环播放并靠 stop 截断）
  function getNoise() {
    if (noiseBuf) return noiseBuf;
    var sr = ctx.sampleRate || 44100;
    var len = Math.max(1, Math.floor(sr * NOISE_SECONDS));
    var buf = ctx.createBuffer(1, len, sr);
    var data = buf.getChannelData(0);
    for (var i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    noiseBuf = buf;
    return buf;
  }

  /**
   * 滤波噪声爆发：BufferSource -> BiquadFilter(可扫频) -> Gain(指数包络) -> master
   * @param {object} [opts] { type, freq, to, sweep, q, attack }
   */
  function noise(t, dur, peak, opts) {
    opts = opts || {};
    var src = ctx.createBufferSource();
    src.buffer = getNoise();
    src.loop = true;

    var flt = ctx.createBiquadFilter();
    flt.type = opts.type || 'lowpass';
    var f0 = Math.max(40, opts.freq || 1200);
    var f1 = opts.to ? Math.max(40, opts.to) : 0;
    flt.frequency.setValueAtTime(f0, t);
    if (f1 && f1 !== f0) {
      flt.frequency.exponentialRampToValueAtTime(f1, t + (opts.sweep || dur));
    }
    if (opts.q) flt.Q.setValueAtTime(opts.q, t);

    var g = ctx.createGain();
    var attack = Math.min(opts.attack === undefined ? 0.003 : opts.attack, dur * 0.5);
    g.gain.setValueAtTime(MIN_GAIN, t);
    g.gain.exponentialRampToValueAtTime(clampGain(peak), t + attack);
    g.gain.exponentialRampToValueAtTime(MIN_GAIN, t + dur);

    src.connect(flt);
    flt.connect(g);
    g.connect(master);

    // 随机起点让每次噪声听感略有不同
    src.start(t, Math.random() * (NOISE_SECONDS - 0.2));
    register(src, t + dur + 0.03, [flt, g]);
  }

  // 复古"键盘"音色：三角波为主体 + 少量低通方波增加亮度
  function blip(t, freq, dur, peak, sqMix) {
    tone(t, 'triangle', freq, 0, dur, peak);
    tone(t, 'square', freq, 0, dur, peak * (sqMix === undefined ? 0.25 : sqMix), { lp: 3200, attack: 0.002 });
  }

  // ---- 音效定义 ----------------------------------------------------------
  // 每个音效函数签名: function (t) { ... }，t 为起始时间（已含极小调度提前量）

  var SOUNDS = {
    // 玩家开火：明亮的短促 "pew"，方波下滑
    shoot: function (t) {
      tone(t, 'square', 900, 230, 0.12, 0.15, { sweep: 0.11, attack: 0.002, lp: 2600 });
    },

    // 强化射击(星星升级)：更低、更长、更尖锐，双振荡器叠加更有力
    shootFast: function (t) {
      tone(t, 'sawtooth', 1300, 170, 0.14, 0.11, { sweep: 0.13, attack: 0.002, lp: 2800 });
      tone(t, 'square', 650, 95, 0.14, 0.08, { sweep: 0.13, attack: 0.002, lp: 1600 });
    },

    // 敌方开火：更闷、更低、更轻，与玩家明显区分
    enemyShoot: function (t) {
      tone(t, 'square', 400, 140, 0.1, 0.1, { sweep: 0.09, attack: 0.003, lp: 750 });
    },

    // 砖墙被击碎：低通扫频噪声 + 一点低频"碎屑"感
    brick: function (t) {
      noise(t, 0.09, 0.3, { freq: 1800, to: 420, attack: 0.002, q: 0.8 });
      tone(t, 'triangle', 170, 80, 0.07, 0.1);
    },

    // 钢墙：两个略微失谐的金属泛音 + 高频细碎声
    steel: function (t) {
      tone(t, 'triangle', 1860, 1800, 0.09, 0.15, { attack: 0.001 });
      tone(t, 'square', 2330, 2300, 0.08, 0.055, { attack: 0.001, lp: 5200 });
      noise(t, 0.03, 0.08, { type: 'highpass', freq: 3500, attack: 0.001 });
    },

    // 子弹命中坦克(带护甲未击毁)：金属闷响 / 敲击声
    hit: function (t) {
      tone(t, 'sine', 150, 70, 0.07, 0.18, { sweep: 0.06 });
      tone(t, 'square', 540, 250, 0.07, 0.12, { sweep: 0.06, lp: 1800 });
      noise(t, 0.05, 0.14, { type: 'bandpass', freq: 1900, q: 3 });
    },

    // 坦克爆炸：低通扫频噪声 + 低频正弦重击 (~0.35s)
    explode: function (t) {
      noise(t, 0.35, 0.38, { freq: 1800, to: 120, sweep: 0.33, attack: 0.004 });
      tone(t, 'sine', 130, 38, 0.32, 0.4, { sweep: 0.26, attack: 0.003 });
    },

    // 基地被毁 / 炸弹：更大更长的轰鸣，更深的重击 (~0.8s)
    bigExplode: function (t) {
      noise(t, 0.8, 0.42, { freq: 2200, to: 80, sweep: 0.75, attack: 0.01 });
      noise(t, 0.22, 0.16, { type: 'bandpass', freq: 700, to: 200, q: 0.8, attack: 0.004 });
      tone(t, 'sine', 95, 28, 0.6, 0.5, { sweep: 0.45, attack: 0.004 });
      tone(t, 'triangle', 180, 45, 0.25, 0.12, { sweep: 0.22, attack: 0.003 });
    },

    // 拾取道具：C5-E5-G5-C6 上行琶音 (~0.38s)
    powerup: function (t) {
      var seq = [523.25, 659.25, 783.99, 1046.5];
      for (var i = 0; i < seq.length; i++) {
        blip(t + i * 0.07, seq[i], i === seq.length - 1 ? 0.17 : 0.12, 0.18, 0.22);
      }
    },

    // 敌人出生闪烁：两声轻短提示音 (~0.15s)
    spawn: function (t) {
      tone(t, 'square', 440, 0, 0.055, 0.085, { lp: 2200, attack: 0.002 });
      tone(t + 0.07, 'square', 660, 0, 0.08, 0.085, { lp: 2200, attack: 0.002 });
    },

    // 加命 / 关卡开始的小旋律：G5-C6-E6 三连上行
    life: function (t) {
      blip(t, 783.99, 0.12, 0.17, 0.22);
      blip(t + 0.09, 1046.5, 0.12, 0.17, 0.22);
      blip(t + 0.18, 1318.5, 0.2, 0.18, 0.22);
    },

    // 冰冻道具：高音正弦簇下行 + 颤音闪烁 (~0.45s)
    freeze: function (t) {
      var seq = [2093, 1864.7, 1568, 1318.5, 1046.5];
      for (var i = 0; i < seq.length; i++) {
        tone(t + i * 0.05, 'sine', seq[i], seq[i] * 0.97, 0.24, 0.08, {
          attack: 0.012,
          vibrato: { rate: 13 + i, depth: 22 }
        });
      }
    },

    // 过关小号角：C 大调上行琶音 C5-E5-G5-C6-E6 (~0.9s)
    stageClear: function (t) {
      var seq = [523.25, 659.25, 783.99, 1046.5, 1318.5];
      var offs = [0, 0.12, 0.24, 0.36, 0.5];
      var durs = [0.14, 0.14, 0.14, 0.16, 0.36];
      for (var i = 0; i < seq.length; i++) {
        blip(t + offs[i], seq[i], durs[i], 0.2, 0.24);
      }
    },

    // 游戏结束：A 小调下行乐句 A4-G4-E4-A3，低沉庄重 (~1.1s)
    gameover: function (t) {
      var seq = [440, 392, 329.63, 220];
      var offs = [0, 0.24, 0.47, 0.72];
      var durs = [0.26, 0.26, 0.3, 0.4];
      for (var i = 0; i < seq.length; i++) {
        var tt = t + offs[i];
        var g = i === seq.length - 1 ? 0.22 : 0.19;
        tone(tt, 'triangle', seq[i], 0, durs[i], g, { attack: 0.012 });
        tone(tt, 'square', seq[i], 0, durs[i], g * 0.2, { attack: 0.012, lp: 1400 });
        tone(tt, 'sine', seq[i] / 2, 0, durs[i], g * 0.45, { attack: 0.012 });
      }
    },

    // 暂停 / 继续：柔和的两音提示 (~0.12s)
    pause: function (t) {
      tone(t, 'triangle', 660, 0, 0.055, 0.14, { attack: 0.003 });
      tone(t + 0.06, 'triangle', 440, 0, 0.065, 0.14, { attack: 0.003 });
    },

    // 菜单确认 / 开始游戏：清脆短促的双音 (~0.085s)
    select: function (t) {
      tone(t, 'square', 988, 0, 0.04, 0.13, { attack: 0.001, lp: 3600 });
      tone(t + 0.035, 'square', 1318.5, 0, 0.05, 0.13, { attack: 0.001, lp: 3600 });
    },

    // 基地加固(铲子)：三连金属铿锵 (~0.25s)
    shovel: function (t) {
      for (var i = 0; i < 3; i++) {
        var tt = t + i * 0.08;
        tone(tt, 'triangle', 1175, 1140, 0.075, 0.14, { attack: 0.001 });
        tone(tt, 'square', 1760, 1730, 0.06, 0.05, { attack: 0.001, lp: 5000 });
        noise(tt, 0.025, 0.07, { type: 'highpass', freq: 3000, attack: 0.001 });
      }
    }
  };

  // 个别音效的自定义节流间隔(秒)，其余用 DEFAULT_GAP
  var THROTTLE = {
    explode: 0.04,
    bigExplode: 0.05,
    stageClear: 0.2,
    gameover: 0.2
  };

  // ---- 公开 API 实现 ------------------------------------------------------

  function init() {
    try {
      if (!AudioCtor || closing) return;
      if (!ctx) {
        // 全部构造成功后再赋值，失败时保持"无音频"状态
        var c = new AudioCtor();
        var m = c.createGain();
        m.gain.value = muted ? 0 : volume;
        m.connect(c.destination);
        ctx = c;
        master = m;
        noiseBuf = null;
      }
      if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
        var p = ctx.resume();
        if (p && typeof p.catch === 'function') p.catch(function () {});
      }
    } catch (e) { /* 没有音频环境时静默降级 */ }
  }

  function play(name) {
    try {
      if (muted || closing || !ctx || !master) return;
      if (typeof name !== 'string' || !Object.prototype.hasOwnProperty.call(SOUNDS, name)) return;
      // 若被浏览器挂起，尝试恢复(忽略 Promise 拒绝)；不在这里创建 context
      if (ctx.state !== 'running' && typeof ctx.resume === 'function') {
        var p = ctx.resume();
        if (p && typeof p.catch === 'function') p.catch(function () {});
      }
      var now = ctx.currentTime;
      var gap = Object.prototype.hasOwnProperty.call(THROTTLE, name) ? THROTTLE[name] : DEFAULT_GAP;
      var last = lastPlayed[name];
      if (typeof last === 'number' && now - last < gap) return;
      if (activeVoices >= MAX_VOICES) return;
      lastPlayed[name] = now;
      SOUNDS[name](now + 0.004);
    } catch (e) { /* 播放失败不影响游戏 */ }
  }

  // 平滑调整主增益：静音 -> 0，否则 -> volume
  function applyMasterGain(smooth) {
    if (!ctx || !master) return;
    try {
      var now = ctx.currentTime;
      var target = muted ? 0 : volume;
      var g = master.gain;
      if (typeof g.cancelScheduledValues === 'function') g.cancelScheduledValues(now);
      g.setValueAtTime(g.value, now);
      if (smooth) {
        g.linearRampToValueAtTime(target, now + 0.03);
      } else {
        g.setValueAtTime(target, now + 0.03);
      }
    } catch (e) {}
  }

  function setMuted(v) {
    try { muted = !!v; } catch (e) {}
    try {
      window.localStorage.setItem(STORAGE_KEY, muted ? '1' : '0');
    } catch (e) { /* 隐私模式等场景下 localStorage 不可用 */ }
    try { applyMasterGain(true); } catch (e) {}
    return muted;
  }

  function isMuted() {
    return !!muted;
  }

  function toggle() {
    setMuted(!muted);
    return !!muted;
  }

  function setVolume(v) {
    var n = Number(v);
    if (isFinite(n)) {
      volume = Math.max(0, Math.min(1, n));
      try { applyMasterGain(true); } catch (e) {}
    }
    return volume;
  }

  function destroy() {
    try {
      closing = true;
      var c = ctx;
      ctx = null;
      master = null;
      noiseBuf = null;
      activeVoices = 0;
      lastPlayed = Object.create(null);
      if (c && typeof c.close === 'function') {
        var p = c.close();
        if (p && typeof p.catch === 'function') p.catch(function () {});
      }
    } catch (e) {}
    closing = false;
  }

  // ---- 导出 --------------------------------------------------------------

  var api = {
    init: init,
    play: play,
    setMuted: setMuted,
    isMuted: isMuted,
    toggle: toggle,
    setVolume: setVolume,
    destroy: destroy
  };

  // Sound.muted 属性：可读可写，写入等价于 setMuted(v)
  try {
    Object.defineProperty(api, 'muted', {
      get: function () { return !!muted; },
      set: function (v) { setMuted(v); },
      enumerable: true,
      configurable: false
    });
  } catch (e) {}

  window.Sound = api;
})();

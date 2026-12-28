'use strict';
/* ==========================================================================
   صلاح الدين: صمود الحصن
   لعبة حصار أيزومترك — كل الرسم إجرائي على canvas، بدون أي ملفات خارجية.
   ========================================================================== */
(function () {

/* ---------------------------------- أساسيات ---------------------------- */
var TW = 64, TH = 32;              // مقاس البلاطة الأيزومترك
var MAP = 36;                       // 36x36 بلاطة
var OFFX = (MAP * TW) / 2;          // إزاحة الخريطة داخل لوحة العالم
var OFFY = 300;
var WORLD_W = MAP * TW;
var WORLD_H = MAP * TH + OFFY + 40;

var T_GRASS = 0, T_SAND = 1, T_ROCK = 2, T_WATER = 3, T_TREE = 4, T_DIRT = 5;
var WALK_BLOCK = [0, 0, 1, 1, 1, 0];   // 1 = لا يمكن المشي/البناء

var SAVE_KEY = 'salahaddin_save_v1';
var MAX_WAVES = 10;

var clamp = function (v, a, b) { return v < a ? a : (v > b ? b : v); };
var lerp = function (a, b, t) { return a + (b - a) * t; };
var dist2 = function (ax, ay, bx, by) { var dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; };
var now = function () { return performance.now(); };

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    var t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------------------------------- خريطة ------------------------------ */
var terrain = new Uint8Array(MAP * MAP);
var blocked = new Uint8Array(MAP * MAP);   // 0 حر، 1 تضاريس، 2 مبنى
var gateAt = new Uint8Array(MAP * MAP);    // 1 = بوابة، جيشك بيعدّي منها والأعداء لأ
var trees = [];                            // {x,y,v} خشب متاح للحطّابين
var rocks = [];                            // {x,y}
var mapSeed = 1337;

function idx(x, y) { return y * MAP + x; }
function inMap(x, y) { return x >= 0 && y >= 0 && x < MAP && y < MAP; }
function walkable(x, y) {
  if (!inMap(x, y)) return false;
  return blocked[idx(x, y)] === 0;
}
function terrainAt(x, y) { return inMap(x, y) ? terrain[idx(x, y)] : T_WATER; }

function valueNoise(seed, size) {
  var r = mulberry32(seed);
  var g = new Float32Array(size * size);
  for (var i = 0; i < g.length; i++) g[i] = r();
  return g;
}

function sampleNoise(g, size, u, v) {
  var fx = u * (size - 1), fy = v * (size - 1);
  var x0 = Math.floor(fx), y0 = Math.floor(fy);
  var x1 = Math.min(x0 + 1, size - 1), y1 = Math.min(y0 + 1, size - 1);
  var tx = fx - x0, ty = fy - y0;
  tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
  var a = g[y0 * size + x0], b = g[y0 * size + x1];
  var c = g[y1 * size + x0], d = g[y1 * size + x1];
  return lerp(lerp(a, b, tx), lerp(c, d, tx), ty);
}

function genMap(seed) {
  mapSeed = seed >>> 0;
  var n1 = valueNoise(mapSeed, 7);
  var n2 = valueNoise(mapSeed + 91, 5);
  var n3 = valueNoise(mapSeed + 517, 17);
  var cx = MAP / 2, cy = MAP / 2;
  trees.length = 0; rocks.length = 0;

  for (var y = 0; y < MAP; y++) {
    for (var x = 0; x < MAP; x++) {
      var u = x / (MAP - 1), v = y / (MAP - 1);
      var h = sampleNoise(n1, 7, u, v) * 0.62 + sampleNoise(n3, 17, u, v) * 0.38;
      // منخفض مائي في الركن الشمالي الشرقي
      var lakeD = Math.sqrt(dist2(x, y, MAP - 6, 5)) / MAP;
      h -= clamp(0.34 - lakeD, 0, 1) * 0.55;

      var d = Math.sqrt(dist2(x, y, cx, cy));
      var t;
      if (h < 0.30) t = T_WATER;
      else if (h < 0.37) t = T_SAND;
      else if (h > 0.755) t = T_ROCK;
      else t = T_GRASS;

      // ساحة نظيفة حول القصر
      if (d < 9.5) { t = T_GRASS; }
      else if (d < 11 && t === T_WATER) t = T_SAND;

      if (t === T_GRASS && d > 10) {
        var f = sampleNoise(n2, 5, u, v);
        if (f > 0.71) t = T_TREE;
      }
      terrain[idx(x, y)] = t;
    }
  }
  // حواف قابلة للسير حتى تدخل الموجات
  for (var i = 0; i < MAP; i++) {
    if (terrain[idx(i, 0)] === T_WATER) terrain[idx(i, 0)] = T_SAND;
    if (terrain[idx(0, i)] === T_WATER) terrain[idx(0, i)] = T_SAND;
    if (terrain[idx(i, MAP - 1)] === T_WATER) terrain[idx(i, MAP - 1)] = T_SAND;
    if (terrain[idx(MAP - 1, i)] === T_WATER) terrain[idx(MAP - 1, i)] = T_SAND;
  }
  rebuildBlocked();
  for (y = 0; y < MAP; y++) {
    for (x = 0; x < MAP; x++) {
      var tt = terrain[idx(x, y)];
      if (tt === T_TREE) trees.push({ x: x, y: y, v: (x * 31 + y * 17) % 5 });
      else if (tt === T_ROCK) rocks.push({ x: x, y: y, v: (x * 13 + y * 7) % 4 });
    }
  }
}

function rebuildBlocked() {
  for (var i = 0; i < terrain.length; i++) blocked[i] = WALK_BLOCK[terrain[i]] ? 1 : 0;
}

/* ------------------------------- إسقاط أيزومترك ------------------------ */
function isoX(tx, ty) { return OFFX + (tx - ty) * (TW / 2); }
function isoY(tx, ty) { return OFFY + (tx + ty) * (TH / 2); }

/* اختيار البلاطة من إحداثيات العالم */
var _pick = { x: 0, y: 0 };
function pickTile(wx, wy) {
  var a = wx - OFFX, b = wy - OFFY;
  var tx = (a / (TW / 2) + b / (TH / 2)) / 2;
  var ty = (b / (TH / 2) - a / (TW / 2)) / 2;
  _pick.x = Math.floor(tx); _pick.y = Math.floor(ty);
  return _pick;
}

/* إحداثيات البلاطة بدون تقريب (للتحديد باللمس) */
var _pickF = { x: 0, y: 0 };
function pickTileF(wx, wy) {
  var a = wx - OFFX, b = wy - OFFY;
  _pickF.x = (a / (TW / 2) + b / (TH / 2)) / 2;
  _pickF.y = (b / (TH / 2) - a / (TW / 2)) / 2;
  return _pickF;
}

/* ---------------------------------- ألوان ------------------------------ */
var PAL = {
  grass: ['#4f7a35', '#5c8a3d', '#467030'],
  sand: ['#c9ac72', '#d3b87f', '#bda267'],
  rock: ['#7d7468', '#8a8175', '#6d655a'],
  water: ['#2f5f72', '#376c81', '#2a5566'],
  stone: ['#cdbb98', '#b5a281', '#9c8a6b'],
  wood: ['#8a5f36', '#74502d', '#5e4023'],
  roof: ['#a34a2f', '#8b3d26', '#c06a45'],
  gold: ['#e3b24a', '#c8963a', '#f6d489']
};

/* مساعدات الرسم */
function poly(ctx, pts, fill, stroke, lw) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw || 1; ctx.stroke(); }
}

/* -------------------------------- تعريف المباني ------------------------ */
var BUILD = {
  wall:     { name: 'سور',    w: 1, h: 1, hp: 260,  cost: { stone: 6 },                 role: 'wall',  hgt: 44,  card: 1 },
  tower:    { name: 'برج',    w: 1, h: 1, hp: 520,  cost: { stone: 35, wood: 15 },      role: 'tower', hgt: 86,  card: 1, range: 6.4, dmg: 15, cd: 1.5 },
  gate:     { name: 'بوابة',  w: 2, h: 1, hp: 660,  cost: { stone: 45, wood: 20 },      role: 'wall',  hgt: 62,  card: 1 },
  keep:     { name: 'القصر',  w: 3, h: 3, hp: 2200, cost: null,                          role: 'keep',  hgt: 132, card: 0 },
  house:    { name: 'منزل',   w: 2, h: 2, hp: 220,  cost: { wood: 18, stone: 10 },      role: 'pop',   hgt: 62,  card: 1, cap: 6 },
  farm:     { name: 'مزرعة',  w: 3, h: 2, hp: 160,  cost: { wood: 22 },                 role: 'food',  hgt: 18,  card: 1, node: 'field' },
  wood:     { name: 'حطّاب',  w: 2, h: 2, hp: 180,  cost: { wood: 15 },                 role: 'wood',  hgt: 52,  card: 1, node: 'tree' },
  quarry:   { name: 'محجر',   w: 2, h: 2, hp: 220,  cost: { wood: 20, stone: 10 },      role: 'stone', hgt: 40,  card: 1, node: 'rock' },
  market:   { name: 'سوق',    w: 2, h: 2, hp: 240,  cost: { wood: 28, stone: 18 },      role: 'gold',  hgt: 56,  card: 1 },
  barracks: { name: 'ثكنة',   w: 2, h: 2, hp: 340,  cost: { wood: 35, stone: 25 },      role: 'army',  hgt: 66,  card: 1 }
};
var BUILD_ORDER = ['wall', 'tower', 'gate', 'house', 'farm', 'wood', 'quarry', 'market', 'barracks'];

var UNIT_DEF = {
  spear:   { name: 'رمّاحون',      hp: 130, dmg: 11, range: 1.15, speed: 1.55, cd: 1.05, cost: { gold: 25 },             side: 'd' },
  archer:  { name: 'رماة السهام',  hp: 78,  dmg: 9,  range: 5.2,  speed: 1.45, cd: 1.4,  cost: { gold: 38, wood: 10 },  side: 'd', proj: 1 },
  horse:   { name: 'الفرسان',      hp: 235, dmg: 22, range: 1.25, speed: 2.5,  cd: 1.15, cost: { gold: 70, food: 20 },  side: 'd' },
  saladin: { name: 'صلاح الدين',   hp: 430, dmg: 28, range: 1.35, speed: 1.9,  cd: 0.9,  cost: { gold: 120 },           side: 'd', hero: 1 }
};
var UNIT_ORDER = ['spear', 'archer', 'horse', 'saladin'];

var ENEMY_DEF = {
  foot:   { name: 'مشاة',          hp: 95,  dmg: 9,  range: 1.1,  speed: 1.25, cd: 1.2 },
  cross:  { name: 'نشّابون',       hp: 62,  dmg: 8,  range: 4.6,  speed: 1.15, cd: 1.7, proj: 1 },
  knight: { name: 'فرسان الصليب',  hp: 280, dmg: 20, range: 1.2,  speed: 1.95, cd: 1.1 },
  ram:    { name: 'كبش الحصار',    hp: 430, dmg: 34, range: 1.45, speed: 0.85, cd: 2.4, siege: 1 },
  catapult: { name: 'منجنيق',     hp: 560, dmg: 58,  range: 6.8,  speed: 0.95, cd: 5.4, siege: 1, stone: 1 },
  treb:   { name: 'تريبيشيه',      hp: 780, dmg: 105, range: 8.6,  speed: 0.78, cd: 8.2, siege: 1, stone: 1 }
};

/* ------------------------------ رسم المباني ---------------------------- */
var spriteCache = {};

function makeSprite(type) {
  var d = BUILD[type];
  var w = d.w, h = d.h, H = d.hgt;
  var PAD = 30;
  var sw = Math.ceil((w + h) * TW / 2) + 10;
  var sh = Math.ceil((w + h) * TH / 2 + H + PAD + 12);
  var ox = Math.ceil(h * TW / 2) + 5;
  var oy = Math.ceil(H + PAD);

  var cv2 = document.createElement('canvas');
  cv2.width = sw; cv2.height = sh;
  var g = cv2.getContext('2d');

  function L(tx, ty) { return [ox + (tx - ty) * (TW / 2), oy + (tx + ty) * (TH / 2)]; }

  /* صندوق أيزومترك: القاعدة على ارتفاع base */
  function box(x0, y0, ww, hh, hgt, cTop, cL, cR, outline, base) {
    base = base || 0;
    var a = L(x0, y0), b = L(x0 + ww, y0), c = L(x0 + ww, y0 + hh), e = L(x0, y0 + hh);
    var yb = base, yt = base + hgt;
    poly(g, [[e[0], e[1] - yb], [c[0], c[1] - yb], [c[0], c[1] - yt], [e[0], e[1] - yt]], cL, outline, 1);
    poly(g, [[c[0], c[1] - yb], [b[0], b[1] - yb], [b[0], b[1] - yt], [c[0], c[1] - yt]], cR, outline, 1);
    poly(g, [[a[0], a[1] - yt], [b[0], b[1] - yt], [c[0], c[1] - yt], [e[0], e[1] - yt]], cTop, outline, 1);
  }

  function faceDoor(p1, p2, hgt, color, wFrac, base) {
    base = base || 0;
    var ux = p2[0] - p1[0], uy = p2[1] - p1[1];
    g.save();
    g.transform(ux, uy, 0, -hgt, p1[0], p1[1] - base);
    g.fillStyle = color;
    g.beginPath();
    var a = (1 - wFrac) / 2, b = 1 - a;
    g.moveTo(a, 0); g.lineTo(b, 0); g.lineTo(b, 0.55);
    g.arc(0.5, 0.55, (b - a) / 2, 0, Math.PI, true);
    g.closePath(); g.fill();
    g.restore();
  }

  /* شرفات فوق أي سطح */
  function merlons(x0, y0, ww, hh, base, mh, cTop, cL, cR, size, step) {
    size = size || 0.24; step = step || 0.44;
    for (var t = 0.05; t + size <= ww; t += step) {
      box(x0 + t, y0 + hh - size, size, size, mh, cTop, cL, cR, null, base);
    }
    for (var t2 = 0.05; t2 + size <= hh; t2 += step) {
      box(x0 + ww - size, y0 + t2, size, size, mh, cTop, cL, cR, null, base);
    }
  }

  function flag(tx, ty, height, color, banner) {
    var p = L(tx, ty);
    var bx = p[0], by = p[1] - height;
    g.strokeStyle = '#4a3a22'; g.lineWidth = 1.6;
    g.beginPath(); g.moveTo(bx, p[1] - height + 22); g.lineTo(bx, by); g.stroke();
    poly(g, [[bx, by], [bx + 14, by + 4], [bx, by + 9]], color, null, 0);
    if (banner) {
      g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(bx + 3, by + 3.2); g.lineTo(bx + 10, by + 4); g.stroke();
    }
  }

  var out = 'rgba(38,26,12,.5)';
  var c0 = L(w / 2, h / 2);
  g.fillStyle = 'rgba(18,26,10,.24)';
  g.beginPath();
  g.ellipse(c0[0], c0[1] + 2, (w + h) * 10.5, (w + h) * 5.2, 0, 0, Math.PI * 2);
  g.fill();

  if (type === 'wall') {
    box(0.02, 0.02, 0.96, 0.96, 30, '#ddcbA6'.toLowerCase(), '#9a8767', '#baa685', out);
    merlons(0.02, 0.02, 0.96, 0.96, 30, 11, '#e7d6b2', '#9a8767', '#baa685', 0.26, 0.42);
    // فتحات السهام
    var s1 = L(0.98, 0.35), s2 = L(0.98, 0.65);
    faceDoor(s1, s2, 30, 'rgba(50,34,16,.55)', 0.22, 8);
    // خط الصف الحجري
    g.strokeStyle = 'rgba(70,52,28,.18)'; g.lineWidth = 1;
    var q1 = L(0.02, 0.5), q2 = L(0.98, 0.5);
    g.beginPath(); g.moveTo(q1[0], q1[1] - 15); g.lineTo(q2[0], q2[1] - 15); g.stroke();
  } else if (type === 'tower') {
    box(0.08, 0.08, 0.84, 0.84, 56, '#cbb994', '#8e7c5c', '#ab9776', out);
    box(-0.03, -0.03, 1.06, 1.06, 11, '#e2d1ae', '#96835f', '#b7a381', out, 56);
    merlons(-0.03, -0.03, 1.06, 1.06, 67, 9, '#e8d8b6', '#96835f', '#b7a381', 0.24, 0.4);
    var f1 = L(1.06, 0.3), f2 = L(1.06, 0.7);
    faceDoor(f1, f2, 56, 'rgba(46,30,14,.6)', 0.28, 14);
    flag(0.5, 0.5, 104, '#2f6b3a', true);
  } else if (type === 'gate') {
    box(0, 0.02, 2, 0.96, 42, '#d6c49f', '#9a8767', '#b9a584', out);
    merlons(0, 0.02, 2, 0.96, 42, 10, '#e2d1ad', '#9a8767', '#b9a584', 0.24, 0.42);
    var g1 = L(2, 0.02), g2 = L(2, 0.98);
    faceDoor(g1, g2, 42, '#33210f', 0.5);
    box(1.62, 0.02, 0.38, 0.96, 58, '#cbb894', '#8d7a5a', '#a99676', out);
    merlons(1.62, 0.02, 0.38, 0.96, 58, 8, '#dccca8', '#8d7a5a', '#a99676', 0.22, 0.3);
    flag(1.81, 0.5, 96, '#7a2f2a', false);
  } else if (type === 'keep') {
    // منصة
    box(-0.02, -0.02, 3.04, 3.04, 22, '#c4b08b', '#8a7859', '#a69274', out);
    // جسم رئيسي
    box(0.24, 0.24, 2.52, 2.52, 56, '#e2d1ab', '#9d8a69', '#bdaa87', out, 22);
    merlons(0.24, 0.24, 2.52, 2.52, 78, 11, '#ead9b5', '#9d8a69', '#bdaa87', 0.26, 0.42);
    // برج علوي
    box(0.85, 0.85, 1.3, 1.3, 30, '#e8d7b3', '#a89572', '#c9b694', out, 78);
    // قبة
    var dc = L(1.5, 1.5);
    var topY = dc[1] - 108;
    g.fillStyle = '#2f6b3a';
    g.beginPath(); g.ellipse(dc[0], topY, 20, 23, 0, Math.PI, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(255,255,255,.14)';
    g.beginPath(); g.ellipse(dc[0] - 6, topY - 9, 6, 7, 0, Math.PI, Math.PI * 2); g.fill();
    g.fillStyle = '#25552e';
    g.beginPath(); g.ellipse(dc[0], topY, 20, 6, 0, 0, Math.PI); g.fill();
    // هلال
    g.strokeStyle = '#e8c552'; g.lineWidth = 2.4;
    g.beginPath(); g.arc(dc[0], topY - 28, 5, 0.6, 5.2); g.stroke();
    // مآذن
    function minaret(mx, my) {
      box(mx, my, 0.3, 0.3, 116, '#e8d7b3', '#a08d6c', '#c1ae8b', out);
      var c = L(mx + 0.15, my + 0.15);
      g.fillStyle = '#2f6b3a';
      g.beginPath(); g.ellipse(c[0], c[1] - 116, 5.4, 6.6, 0, Math.PI, Math.PI * 2); g.fill();
      g.fillStyle = '#e8c552';
      g.beginPath(); g.arc(c[0], c[1] - 126, 1.7, 0, 6.283); g.fill();
    }
    minaret(0.34, 2.36);
    minaret(2.36, 0.34);
    // نوافذ الواجهة اليسرى
    var v1 = L(0.6, 3.04), v2 = L(0.85, 3.04);
    faceDoor(v1, v2, 56, 'rgba(60,42,20,.45)', 0.6, 34);
    var v3 = L(2.1, 3.04), v4 = L(2.35, 3.04);
    faceDoor(v3, v4, 56, 'rgba(60,42,20,.45)', 0.6, 34);
    // بوابة
    var k1 = L(3.04, 0.55), k2 = L(3.04, 2.45);
    faceDoor(k1, k2, 22 + 34, '#33210f', 0.34);
    // نوافذ
    var w1 = L(3.04, 1.05), w2 = L(3.04, 1.35);
    faceDoor(w1, w2, 56, 'rgba(60,42,20,.45)', 0.5, 34);
    var w3 = L(3.04, 1.65), w4 = L(3.04, 1.95);
    faceDoor(w3, w4, 56, 'rgba(60,42,20,.45)', 0.5, 34);
    flag(0.5, 0.5, 168, '#d8b24a', true);
  } else if (type === 'house') {
    box(0.18, 0.18, 1.64, 1.64, 24, '#e2d0aa', '#a39070', '#c3b08d', out);
    var a = L(0.02, 0.02), b = L(1.98, 0.02), c = L(1.98, 1.98), e = L(0.02, 1.98);
    var apex = L(1, 1);
    poly(g, [[e[0], e[1] - 24], [c[0], c[1] - 24], [apex[0], apex[1] - 58]], '#a34a2f', 'rgba(70,30,16,.45)', 1);
    poly(g, [[c[0], c[1] - 24], [b[0], b[1] - 24], [apex[0], apex[1] - 58]], '#8b3d26', 'rgba(70,30,16,.45)', 1);
    var h1 = L(2, 0.55), h2 = L(2, 1.45);
    faceDoor(h1, h2, 24, '#3d2a14', 0.4);
    var win = L(2, 0.62), win2 = L(2, 0.78);
    faceDoor(win, win2, 24, 'rgba(60,42,20,.45)', 0.5, 12);
  } else if (type === 'farm') {
    box(0.02, 0.02, 2.96, 1.96, 4, '#8f6c37', '#7a5b2d', '#9c7840', out);
    for (var i = 0; i < 7; i++) {
      var t = 0.14 + i * 0.4;
      var r1 = L(t, 0.16), r2 = L(t, 1.84);
      g.strokeStyle = (i % 2) ? '#c8a13f' : '#7fa63c';
      g.lineWidth = 3.4;
      g.beginPath(); g.moveTo(r1[0], r1[1] - 4); g.lineTo(r2[0], r2[1] - 4); g.stroke();
    }
    g.strokeStyle = '#6b4a24'; g.lineWidth = 1.6;
    var posts = [[0.02, 0.02], [1.5, 0.02], [2.98, 0.02], [2.98, 1.98], [1.5, 1.98], [0.02, 1.98]];
    for (var pi = 0; pi < posts.length; pi++) {
      var pp = L(posts[pi][0], posts[pi][1]);
      g.beginPath(); g.moveTo(pp[0], pp[1]); g.lineTo(pp[0], pp[1] - 12); g.stroke();
    }
  } else if (type === 'wood') {
    box(0.3, 0.3, 1.3, 1.3, 24, '#a9764a', '#7b5330', '#94663c', out);
    var a2 = L(0.18, 0.18), b2 = L(1.72, 0.18), c2 = L(1.72, 1.72), d2 = L(0.18, 1.72);
    var ap2 = L(0.95, 0.95);
    poly(g, [[d2[0], d2[1] - 24], [c2[0], c2[1] - 24], [ap2[0], ap2[1] - 50]], '#6b4527', 'rgba(40,26,12,.45)', 1);
    poly(g, [[c2[0], c2[1] - 24], [b2[0], b2[1] - 24], [ap2[0], ap2[1] - 50]], '#553618', 'rgba(40,26,12,.45)', 1);
    for (var lg = 0; lg < 3; lg++) {
      var lp = L(1.86, 0.55 + lg * 0.3);
      g.fillStyle = '#8a5f36';
      g.beginPath(); g.ellipse(lp[0], lp[1] - 4 - lg * 2, 7, 3.4, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#c39b6b';
      g.beginPath(); g.ellipse(lp[0], lp[1] - 4 - lg * 2, 3, 1.6, 0, 0, Math.PI * 2); g.fill();
    }
  } else if (type === 'quarry') {
    box(0.08, 0.08, 1.84, 1.84, 12, '#9a9184', '#726a5f', '#877f73', out);
    var blocks = [[0.3, 0.4, 0.55], [1.0, 0.28, 0.42], [0.55, 1.1, 0.48], [1.2, 1.05, 0.36]];
    for (var bi = 0; bi < blocks.length; bi++) {
      var bb = blocks[bi];
      box(bb[0], bb[1], bb[2], bb[2], 12 + bi * 4, '#b6ad9f', '#7d7468', '#9a9184', out, 12);
    }
    var qp = L(1.7, 1.7);
    g.strokeStyle = '#5a4632'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(qp[0], qp[1]); g.lineTo(qp[0], qp[1] - 26); g.stroke();
    g.fillStyle = '#8d8d8d';
    g.beginPath(); g.moveTo(qp[0] - 7, qp[1] - 26); g.lineTo(qp[0] + 7, qp[1] - 26); g.lineTo(qp[0], qp[1] - 34); g.closePath(); g.fill();
  } else if (type === 'market') {
    box(0.25, 0.25, 1.5, 1.5, 20, '#d9c7a1', '#a08d6b', '#bfab88', out);
    var m1 = L(0.1, 0.1), m2 = L(1.9, 0.1), m3 = L(1.9, 1.9), m4 = L(0.1, 1.9);
    var stripes = 6;
    for (var s = 0; s < stripes; s++) {
      var t0 = s / stripes, t1 = (s + 1) / stripes;
      var p1 = [lerp(m1[0], m2[0], t0), lerp(m1[1], m2[1], t0)];
      var p2 = [lerp(m1[0], m2[0], t1), lerp(m1[1], m2[1], t1)];
      var p3 = [lerp(m4[0], m3[0], t1), lerp(m4[1], m3[1], t1)];
      var p4 = [lerp(m4[0], m3[0], t0), lerp(m4[1], m3[1], t0)];
      poly(g, [[p1[0], p1[1] - 46], [p2[0], p2[1] - 46], [p3[0], p3[1] - 36], [p4[0], p4[1] - 36]], (s % 2) ? '#c14b3a' : '#e8d9b6', null, 0);
    }
    g.strokeStyle = '#6b4a24'; g.lineWidth = 1.4;
    var legs = [[0.1, 0.1], [1.9, 0.1], [1.9, 1.9], [0.1, 1.9]];
    for (var li = 0; li < legs.length; li++) {
      var lq = L(legs[li][0], legs[li][1]);
      g.beginPath(); g.moveTo(lq[0], lq[1]); g.lineTo(lq[0], lq[1] - 40); g.stroke();
    }
  } else if (type === 'barracks') {
    box(0.12, 0.12, 1.76, 1.76, 34, '#c8b696', '#8d7b5c', '#a9967a', out);
    var a3 = L(0.02, 0.02), b3 = L(1.98, 0.02), c3 = L(1.98, 1.98), d3 = L(0.02, 1.98);
    var ap3 = L(1, 1);
    poly(g, [[d3[0], d3[1] - 34], [c3[0], c3[1] - 34], [ap3[0], ap3[1] - 60]], '#5c4a30', 'rgba(30,20,10,.45)', 1);
    poly(g, [[c3[0], c3[1] - 34], [b3[0], b3[1] - 34], [ap3[0], ap3[1] - 60]], '#463722', 'rgba(30,20,10,.45)', 1);
    flag(0.34, 0.34, 96, '#7a2f2a', true);
    flag(1.66, 0.34, 92, '#7a2f2a', false);
    var b1 = L(2, 0.55), b2 = L(2, 1.45);
    faceDoor(b1, b2, 34, '#3d2a14', 0.42);
  }

  return { c: cv2, ox: ox, oy: oy };
}

function getSprite(type) {
  var s = spriteCache[type];
  if (!s) { s = makeSprite(type); spriteCache[type] = s; }
  return s;
}

/* ---------------------------------- الحالة ------------------------------ */
var G = null;

function newGame() {
  genMap((Math.random() * 1e9) | 0);
  G = {
    seed: mapSeed,
    t: 0,
    res: { wood: 300, stone: 330, food: 210, gold: 240 },
    pop: 4, popCap: 10, happy: 62,
    buildings: [], units: [], enemies: [], workers: [],
    projectiles: [], parts: [],
    wave: 0, waveTimer: 100, waveActive: false, spawnQueue: [], spawnTimer: 0,
    nextId: 1, hero: null, heroCool: 0,
    over: false, won: false, started: false, speed: 1, fx: [],
    growth: 0, selected: null, rally: null, sel: [], orderFx: null,
    clock: 26, rubble: []
  };
  var kx = (MAP / 2 | 0) - 1, ky = (MAP / 2 | 0) - 1;
  G.keep = addBuilding('keep', kx, ky, true);
  G.rally = { x: kx + 1.5, y: ky + 4.5 };
  // حامية البداية
  spawnUnit('spear', kx + 1.5, ky + 5.5);
  spawnUnit('spear', kx + 2.5, ky + 5.5);
  spawnUnit('archer', kx + 1.0, ky + 6.5);
  G.selected = null;
  return G;
}

function costOf(type) { return BUILD[type].cost; }
function canAfford(cost) {
  if (!cost) return true;
  for (var k in cost) { if (G.res[k] < cost[k]) return false; }
  return true;
}
function pay(cost) {
  if (!cost) return;
  for (var k in cost) G.res[k] -= cost[k];
}
function give(cost, mult) {
  if (!cost) return;
  for (var k in cost) G.res[k] += Math.round(cost[k] * (mult || 1));
}

/* ---------------------------------- المباني ----------------------------- */
function footprintFree(type, x, y) {
  var d = BUILD[type];
  for (var j = 0; j < d.h; j++) {
    for (var i = 0; i < d.w; i++) {
      var tx = x + i, ty = y + j;
      if (!inMap(tx, ty)) return false;
      if (blocked[idx(tx, ty)] !== 0) return false;
    }
  }
  return true;
}

function addBuilding(type, x, y, free) {
  var d = BUILD[type];
  var b = {
    id: G.nextId++, type: type, x: x, y: y, w: d.w, h: d.h,
    hp: d.hp, maxHp: d.hp, prod: 0, warn: 0,
    fireT: Math.random() * 0.8, target: null, worker: null,
    burn: 0, built: 0, onFire: false, fireAcc: 0, fireLife: 0
  };
  for (var j = 0; j < d.h; j++) {
    for (var i = 0; i < d.w; i++) {
      if (inMap(x + i, y + j)) {
        blocked[idx(x + i, y + j)] = 2;
        if (type === 'gate') gateAt[idx(x + i, y + j)] = 1;
      }
    }
  }
  G.buildings.push(b);
  if (!free && typeof SND !== 'undefined' && SND) SND.build();
  if (!free && d.role === 'wood') attachWorker(b);
  if (!free && d.role === 'stone') attachWorker(b);
  if (!free && d.role === 'food') attachWorker(b);
  if (type === 'keep') G.keep = b;
  return b;
}

function removeBuilding(b) {
  var i = G.buildings.indexOf(b);
  if (i >= 0) G.buildings.splice(i, 1);
  for (var j = 0; j < b.h; j++) {
    for (var k = 0; k < b.w; k++) {
      if (inMap(b.x + k, b.y + j)) {
        var id = idx(b.x + k, b.y + j);
        blocked[id] = WALK_BLOCK[terrain[id]] ? 1 : 0;
        gateAt[id] = 0;
      }
    }
  }
  if (b.worker) { b.worker.dead = true; b.worker = null; }
  if (b === G.keep && !G.over) endGame(false);
}

function buildingAt(tx, ty) {
  for (var i = 0; i < G.buildings.length; i++) {
    var b = G.buildings[i];
    if (tx >= b.x && tx < b.x + b.w && ty >= b.y && ty < b.y + b.h) return b;
  }
  return null;
}

/* ---------------------------------- العمال ------------------------------ */
function nearestNode(type, bx, by, radius) {
  var list = type === 'tree' ? trees : rocks;
  var best = null, bd = radius * radius;
  for (var i = 0; i < list.length; i++) {
    var n = list[i];
    var d = dist2(n.x + 0.5, n.y + 0.5, bx, by);
    if (d < bd && walkable(n.x, n.y)) { bd = d; best = n; }
  }
  return best;
}

function attachWorker(b) {
  var w = {
    b: b, state: 'to', x: b.x + b.w / 2, y: b.y + b.h / 2,
    nx: 0, ny: 0, timer: 0, carry: 0, phase: Math.random() * 6.28,
    dir: 1, idle: false, dead: false
  };
  b.worker = w;
  G.workers.push(w);
  pickNode(w);
  return w;
}

function pickNode(w) {
  var b = w.b, d = BUILD[b.type];
  var cx = b.x + b.w / 2, cy = b.y + b.h / 2;
  if (d.role === 'food') {
    w.nx = cx + (Math.random() - 0.5) * b.w * 0.6;
    w.ny = cy + (Math.random() - 0.5) * b.h * 0.6;
    w.idle = false;
    w.state = 'gather';
    w.timer = 1.6;
    return;
  }
  var kind = d.role === 'wood' ? 'tree' : 'rock';
  var node = nearestNode(kind, cx, cy, 9);
  if (!node) {
    w.idle = true;
    w.state = 'idle';
    b.warn = 1;
    return;
  }
  w.idle = false;
  b.warn = 0;
  w.nx = node.x + 0.5 + (Math.random() - 0.5) * 0.5;
  w.ny = node.y + 0.5 + (Math.random() - 0.5) * 0.5;
  w.state = 'to';
}

function updateWorkers(dt) {
  var ws = G.workers;
  for (var i = ws.length - 1; i >= 0; i--) {
    var w = ws[i];
    if (w.dead) { ws.splice(i, 1); continue; }
    var b = w.b;
    if (!b || b.hp <= 0) { w.dead = true; continue; }
    var spd = 1.15;
    if (w.state === 'to') {
      var dx = w.nx - w.x, dy = w.ny - w.y;
      var dd = Math.sqrt(dx * dx + dy * dy);
      if (dd < 0.15) { w.state = 'gather'; w.timer = 1.5; }
      else {
        w.x += (dx / dd) * spd * dt;
        w.y += (dy / dd) * spd * dt;
        w.dir = dx >= 0 ? 1 : -1;
      }
    } else if (w.state === 'gather') {
      w.timer -= dt;
      if (w.timer <= 0) { w.state = 'back'; w.carry = 1; }
    } else if (w.state === 'back') {
      var bx = b.x + b.w / 2, by = b.y + b.h / 2;
      var dx2 = bx - w.x, dy2 = by - w.y;
      var dd2 = Math.sqrt(dx2 * dx2 + dy2 * dy2);
      if (dd2 < 0.35) {
        deposit(w);
        w.state = 'to';
        pickNode(w);
      } else {
        w.x += (dx2 / dd2) * spd * dt;
        w.y += (dy2 / dd2) * spd * dt;
        w.dir = dx2 >= 0 ? 1 : -1;
      }
    } else if (w.state === 'idle') {
      w.timer -= dt;
      if (w.timer <= 0) { w.timer = 4; pickNode(w); }
    }
  }
}

function deposit(w) {
  var role = BUILD[w.b.type].role;
  if (role === 'wood') { G.res.wood += 2; addFloat(w.x, w.y, '+2 خشب', '#c8e08a'); }
  else if (role === 'stone') { G.res.stone += 2; addFloat(w.x, w.y, '+2 حجر', '#cfd6dd'); }
  else if (role === 'food') { G.res.food += 3; addFloat(w.x, w.y, '+3 طعام', '#f2d27a'); }
  w.b.prod++;
  w.carry = 0;
}

/* ------------------------------- الاقتصاد والسكان ----------------------- */
var ecoT = 0;
function updateEconomy(dt) {
  // دخل القصر الثابت
  if (G.keep) {
    G.res.gold += dt * 0.6;
    G.res.wood += dt * 0.32;
    G.res.stone += dt * 0.18;
    G.res.food += dt * 0.12;
  }
  // ضرائب السوق
  ecoT += dt;
  if (ecoT >= 2) {
    var ticks = Math.floor(ecoT / 2);
    ecoT -= ticks * 2;
    var markets = 0, houses = 0, farms = 0;
    for (var i = 0; i < G.buildings.length; i++) {
      var r = BUILD[G.buildings[i].type].role;
      if (r === 'gold') markets++;
      else if (r === 'pop') houses++;
      else if (r === 'food') farms++;
    }
    for (var t = 0; t < ticks; t++) {
      G.res.gold += markets * 1 + Math.floor(G.pop * 0.06);
      // استهلاك الطعام
      var eat = G.pop * 0.07;
      G.res.food = Math.max(0, G.res.food - eat);
      // الشعبية
      var target = 50 + houses * 3 + (G.res.food > 40 ? 12 : 0) - (G.res.food <= 0 ? 25 : 0) - (G.pop >= G.popCap ? 6 : 0);
      G.happy = clamp(lerp(G.happy, target, 0.25), 0, 100);
      // نمو السكان
      if (G.pop < G.popCap && G.res.food > 15 && G.happy > 45) {
        G.growth += 2;
        if (G.growth >= 7) { G.growth = 0; G.pop++; }
      } else if (G.res.food <= 0) {
        G.growth = Math.max(0, G.growth - 2);
      }
    }
    G.popCap = 10 + houses * 6;

    // صيانة تلقائية: البنّاؤون يرمّمون المباني اللي مفيهاش أعداء قريبين
    for (var bi = 0; bi < G.buildings.length; bi++) {
      var bb = G.buildings[bi];
      if (bb.hp >= bb.maxHp) continue;
      var threat = false;
      for (var ei = 0; ei < G.enemies.length; ei++) {
        if (rectDist(bb, G.enemies[ei].x, G.enemies[ei].y) < 10) { threat = true; break; }
      }
      if (!threat) bb.hp = Math.min(bb.maxHp, bb.hp + bb.maxHp * 0.012);
    }
  }
}

/* ---------------------------------- الوحدات ----------------------------- */
function spawnUnit(kind, x, y) {
  var d = UNIT_DEF[kind];
  var u = {
    id: G.nextId++, kind: kind, side: 'd', def: d,
    x: x, y: y, hp: d.hp, maxHp: d.hp,
    state: 'idle', path: null, pathI: 0, repath: 0,
    target: null, cd: Math.random() * 0.4, anim: 0, dir: 1,
    phase: Math.random() * 6.28, home: { x: x, y: y }, hurt: 0
  };
  G.units.push(u);
  if (d.hero) G.hero = u;
  return u;
}

function spawnEnemy(kind, x, y, hpMul) {
  var d = ENEMY_DEF[kind];
  var hp = Math.round(d.hp * (hpMul || 1));
  var e = {
    id: G.nextId++, kind: kind, side: 'e', def: d,
    x: x, y: y, hp: hp, maxHp: hp,
    state: 'march', path: null, pathI: 0, repath: 0,
    target: null, cd: Math.random() * 0.6, anim: 0, dir: -1,
    phase: Math.random() * 6.28, hurt: 0, stuck: 0, arm: 0
  };
  G.enemies.push(e);
  return e;
}

function recruit(kind) {
  var d = UNIT_DEF[kind];
  if (d.hero && G.hero && G.hero.hp > 0) { toast('صلاح الدين موجود بالفعل في الميدان'); return false; }
  var hasBarracks = false;
  for (var i = 0; i < G.buildings.length; i++) {
    if (BUILD[G.buildings[i].type].role === 'army') { hasBarracks = true; break; }
  }
  if (!hasBarracks) { toast('لازم تبني ثكنة الأول'); return false; }
  if (!canAfford(d.cost)) { toast('الموارد مش كفاية'); return false; }
  pay(d.cost);
  var rx = G.keep.x + G.keep.w / 2 + (Math.random() - 0.5) * 3;
  var ry = G.keep.y + G.keep.h + 1.2 + Math.random() * 1.5;
  var u = spawnUnit(kind, rx, ry);
  u.home.x = rx; u.home.y = ry;
  addFloat(rx, ry, d.name, '#bfe6a8');
  return true;
}

/* ---------------------------------- أرقام طائرة ------------------------- */
function addFloat(x, y, text, color) {
  if (G.parts.length > 90) return;
  G.parts.push({ x: x, y: y, text: text, color: color, t: 0, life: 1.3, vy: -18 });
}

function burst(x, y, n, color) {
  var max = 220 - G.parts.length;
  if (max <= 0) return;
  n = Math.min(n, max);
  for (var i = 0; i < n; i++) {
    var a = Math.random() * 6.283, s = 12 + Math.random() * 34;
    G.parts.push({
      x: x, y: y, vx: Math.cos(a) * s, vy: Math.sin(a) * s * 0.6 - 14,
      t: 0, life: 0.45 + Math.random() * 0.35, color: color, r: 1.2 + Math.random() * 2
    });
  }
}

/* ------------------------------ إيجاد المسار --------------------------- */
var N4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
var N8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
var pfG = new Float32Array(MAP * MAP);
var pfF = new Float32Array(MAP * MAP);
var pfFrom = new Int32Array(MAP * MAP);
var pfStamp = new Int32Array(MAP * MAP);
var pfClosed = new Int32Array(MAP * MAP);
var pfGen = 0;
var heapI = new Int32Array(MAP * MAP + 8);
var heapF = new Float32Array(MAP * MAP + 8);
var heapN = 0;

function heapPush(i, f) {
  var n = heapN++;
  heapI[n] = i; heapF[n] = f;
  while (n > 0) {
    var p = (n - 1) >> 1;
    if (heapF[p] <= heapF[n]) break;
    var ti = heapI[p]; heapI[p] = heapI[n]; heapI[n] = ti;
    var tf = heapF[p]; heapF[p] = heapF[n]; heapF[n] = tf;
    n = p;
  }
}
function heapPop() {
  var top = heapI[0];
  heapN--;
  if (heapN > 0) {
    heapI[0] = heapI[heapN]; heapF[0] = heapF[heapN];
    var n = 0;
    for (;;) {
      var l = n * 2 + 1, r = l + 1, m = n;
      if (l < heapN && heapF[l] < heapF[m]) m = l;
      if (r < heapN && heapF[r] < heapF[m]) m = r;
      if (m === n) break;
      var ti = heapI[m]; heapI[m] = heapI[n]; heapI[n] = ti;
      var tf = heapF[m]; heapF[m] = heapF[n]; heapF[n] = tf;
      n = m;
    }
  }
  return top;
}

function octile(x0, y0, x1, y1) {
  var dx = Math.abs(x0 - x1), dy = Math.abs(y0 - y1);
  return (dx > dy) ? (dx + 0.414 * dy) : (dy + 0.414 * dx);
}

var pathBudget = 4;
var pathBudgetA = 3;
var _pathOut = [];

function findPath(sx, sy, gx, gy, forAlly) {
  if (!inMap(sx, sy) || !inMap(gx, gy)) return null;
  if (sx === gx && sy === gy) { _pathOut.length = 0; return _pathOut; }
  pfGen++;
  heapN = 0;
  var s = idx(sx, sy), goal = idx(gx, gy);
  pfG[s] = 0; pfF[s] = octile(sx, sy, gx, gy); pfFrom[s] = -1;
  pfStamp[s] = pfGen;
  heapPush(s, pfF[s]);
  var best = s, bestH = pfF[s], expanded = 0, found = false;
  var LIMIT = 1800;

  while (heapN > 0 && expanded < LIMIT) {
    var cur = heapPop();
    if (pfClosed[cur] === pfGen) continue;
    pfClosed[cur] = pfGen;
    expanded++;
    if (cur === goal) { found = true; break; }
    var cx = cur % MAP, cy = (cur / MAP) | 0;
    var ch = octile(cx, cy, gx, gy);
    if (ch < bestH) { bestH = ch; best = cur; }
    for (var k = 0; k < 8; k++) {
      var nx = cx + N8[k][0], ny = cy + N8[k][1];
      if (nx < 0 || ny < 0 || nx >= MAP || ny >= MAP) continue;
      var ni = ny * MAP + nx;
      if (blocked[ni] && !(forAlly && gateAt[ni])) continue;
      if (k >= 4) { // منع قطع الأركان
        var s1 = cy * MAP + nx, s2 = ny * MAP + cx;
        if ((blocked[s1] && !(forAlly && gateAt[s1])) || (blocked[s2] && !(forAlly && gateAt[s2]))) continue;
      }
      if (pfClosed[ni] === pfGen) continue;
      var step = (k >= 4) ? 1.414 : 1;
      var ng = pfG[cur] + step;
      if (pfStamp[ni] !== pfGen || ng < pfG[ni]) {
        pfStamp[ni] = pfGen;
        pfG[ni] = ng;
        pfFrom[ni] = cur;
        var f = ng + octile(nx, ny, gx, gy);
        pfF[ni] = f;
        heapPush(ni, f);
      }
    }
  }

  var end = found ? goal : best;
  if (!found && bestH > 40) return null;
  _pathOut.length = 0;
  var node = end, guard = 0;
  while (node !== -1 && guard++ < 900) {
    _pathOut.push(node);
    if (node === s) break;
    node = pfFrom[node];
  }
  _pathOut.reverse();
  // تنعيم المسار
  var out = [];
  var i = 0;
  while (i < _pathOut.length) {
    var ax = _pathOut[i] % MAP, ay = (_pathOut[i] / MAP) | 0;
    out.push(ax + 0.5, ay + 0.5);
    var j = Math.min(_pathOut.length - 1, i + 3);
    while (j > i + 1) {
      var bx = _pathOut[j] % MAP, by = (_pathOut[j] / MAP) | 0;
      if (clearLine(ax, ay, bx, by)) break;
      j--;
    }
    i = j;
    if (i === _pathOut.length - 1) break;
  }
  return out;
}

function clearLine(x0, y0, x1, y1) {
  var dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0);
  var sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  var err = dx - dy, guard = 0;
  var x = x0, y = y0;
  while (guard++ < 80) {
    if (x === x1 && y === y1) return true;
    if (blocked[y * MAP + x]) return false;
    var e2 = err * 2;
    if (e2 > -dy) { err -= dy; x += sx; }
    if (e2 < dx) { err += dx; y += sy; }
  }
  return false;
}

/* ---------------------------------- القتال ------------------------------ */
function rectDist(b, x, y) {
  var cx = clamp(x, b.x, b.x + b.w), cy = clamp(y, b.y, b.y + b.h);
  return Math.sqrt(dist2(x, y, cx, cy));
}

function hurtBuilding(b, dmg, fromX, fromY) {
  b.hp -= dmg;
  b.burn = 0.35;
  fxDust(b.x + b.w / 2, b.y + b.h / 2, 2, 4);
  if (b.hp <= 0) killBuilding(b);
}

function hurtUnit(u, dmg) {
  u.hp -= dmg;
  u.hurt = 0.22;
  if (u.hp <= 0) {
    fxCorpse(u);
    fxBlood(u.x, u.y);
    burst(u.x, u.y, 6, u.side === 'd' ? '#8fd06f' : '#e6dccb');
    SND.hit();
    if (u.side === 'd') {
      var i = G.units.indexOf(u);
      if (i >= 0) G.units.splice(i, 1);
      if (u === G.hero) G.hero = null;
    } else {
      var j = G.enemies.indexOf(u);
      if (j >= 0) G.enemies.splice(j, 1);
    }
  }
}

function fireProjectile(from, to, dmg, side, kind) {
  G.projectiles.push({
    x: from.x, y: from.y, sx: from.x, sy: from.y,
    tx: to.x, ty: to.y, t: 0,
    dur: clamp(Math.sqrt(dist2(from.x, from.y, to.x, to.y)) * 0.09, 0.18, 0.75),
    dmg: dmg, side: side, kind: kind || 'arrow',
    targetU: to.unit || null, targetB: to.building || null,
    h: 0
  });
  if (kind === 'stone') SND.launch();
  else SND.arrow();
}

function updateProjectiles(dt) {
  var ps = G.projectiles;
  for (var i = ps.length - 1; i >= 0; i--) {
    var p = ps[i];
    p.t += dt;
    var k = p.t / p.dur;
    if (k >= 1) {
      if (p.targetB) {
        if (G.buildings.indexOf(p.targetB) >= 0) hurtBuilding(p.targetB, p.dmg);
      } else if (p.targetU) {
        var alive = (p.side === 'd') ? G.enemies.indexOf(p.targetU) >= 0 : G.units.indexOf(p.targetU) >= 0;
        if (alive) hurtUnit(p.targetU, p.dmg);
      }
      if (p.kind === 'stone') {
        fxDebris(p.tx, p.ty, 9);
        fxDust(p.tx, p.ty, 8, 7);
        fxSpark(p.tx, p.ty, 10, 8);
        shake(6);
        SND.stone();
      } else {
        fxSpark(p.tx, p.ty, 7, 3);
        SND.hit();
      }
      ps.splice(i, 1);
    }
  }
}

/* ---------------------------------- تحديث الوحدات ----------------------- */
function moveAlong(u, dt) {
  if (!u.path || u.pathI * 2 >= u.path.length) return false;
  var tx = u.path[u.pathI * 2], ty = u.path[u.pathI * 2 + 1];
  var dx = tx - u.x, dy = ty - u.y;
  var d = Math.sqrt(dx * dx + dy * dy);
  if (d < 0.14) { u.pathI++; return true; }
  var sp = u.def.speed * dt;
  if (sp > d) sp = d;
  u.x += (dx / d) * sp;
  u.y += (dy / d) * sp;
  u.dir = dx >= 0 ? 1 : -1;
  u.anim += dt * 6;
  return true;
}

function nearestDefender(e, radius) {
  var best = null, bd = radius * radius;
  for (var i = 0; i < G.units.length; i++) {
    var u = G.units[i];
    var d = dist2(u.x, u.y, e.x, e.y);
    if (d < bd) { bd = d; best = u; }
  }
  return best;
}

function updateEnemies(dt) {
  var es = G.enemies;
  for (var i = 0; i < es.length; i++) {
    var e = es[i];
    if (e.hp <= 0) continue;
    if (e.hurt > 0) e.hurt -= dt;
    if (e.stun > 0) { e.stun -= dt; continue; }

    // هدف قريب؟
    if (e.target && e.target.kind === 'u') {
      var tu = e.target.obj;
      if (G.units.indexOf(tu) < 0) e.target = null;
    } else if (e.target && e.target.kind === 'b') {
      if (G.buildings.indexOf(e.target.obj) < 0) e.target = null;
    }

    if (!e.def.siege) {
      var near = nearestDefender(e, 2.6);
      if (near) e.target = { kind: 'u', obj: near };
    }
    if (e.def.stone) {
      var sb = nearestBuildingTo(e.x, e.y, e.def.range * 0.94);
      if (sb) e.target = { kind: 'b', obj: sb };
    }

    var tgt = e.target;
    if (tgt && tgt.kind === 'u') {
      var u = tgt.obj;
      var d = Math.sqrt(dist2(u.x, u.y, e.x, e.y));
      if (d <= e.def.range + 0.35) {
        e.cd -= dt;
        if (e.cd <= 0) {
          e.cd = e.def.cd;
          e.anim = 0.3;
          if (e.def.proj) fireProjectile(e, { x: u.x, y: u.y, unit: u }, e.def.dmg, 'e', 'bolt');
          else hurtUnit(u, e.def.dmg);
        }
      } else {
        stepToward(e, u.x, u.y, dt);
        if (d > 9) e.target = null;
      }
      continue;
    }

    if (tgt && tgt.kind === 'b') {
      var b = tgt.obj;
      var rd = rectDist(b, e.x, e.y);
      if (rd <= e.def.range + 0.25) {
        e.cd -= dt;
        if (e.cd <= 0) {
          e.cd = e.def.cd;
          e.anim = 0.3;
          if (e.def.stone) {
            e.arm = 1;
            fireProjectile(e, { x: b.x + b.w / 2, y: b.y + b.h / 2, building: b }, e.def.dmg, 'e', 'stone');
          } else if (e.def.proj) {
            fireProjectile(e, { x: b.x + b.w / 2, y: b.y + b.h / 2, building: b }, e.def.dmg, 'e', 'bolt');
          } else {
            hurtBuilding(b, e.def.dmg);
            SND.hit();
          }
        }
      } else {
        var px = clamp(e.x, b.x, b.x + b.w), py = clamp(e.y, b.y, b.y + b.h);
        stepToward(e, px, py, dt);
      }
      continue;
    }

    // مسير نحو القصر
    var k = G.keep;
    if (!k) continue;
    var kx = k.x + k.w / 2, ky = k.y + k.h / 2;
    e.repath -= dt;
    if (!e.path || e.repath <= 0) {
      if (pathBudget > 0) {
        pathBudget--;
        e.path = findPath(Math.floor(e.x), Math.floor(e.y), Math.floor(kx), Math.floor(ky));
        e.pathI = 0;
        e.repath = 1.6 + Math.random();
        if (!e.path || e.path.length === 0) e.noPath = 1; else e.noPath = 0;
      } else {
        e.repath = 0.2;
      }
    }
    if (e.noPath) {
      // انسداد: اهجم أقرب مبنى
      var nb = nearestBuildingTo(e.x, e.y, 10);
      if (nb) { e.target = { kind: 'b', obj: nb }; continue; }
    }
    if (e.path && e.path.length) {
      var before = e.x + e.y;
      moveAlong(e, dt);
      if (Math.abs((e.x + e.y) - before) < 0.0004) e.stuck += dt; else e.stuck = 0;
      if (e.stuck > 1.2) {
        var nb2 = nearestBuildingTo(e.x, e.y, 6);
        if (nb2) { e.target = { kind: 'b', obj: nb2 }; e.stuck = 0; }
      }
    } else {
      stepToward(e, kx, ky, dt);
    }
  }
}

function nearestBuildingTo(x, y, radius) {
  var best = null, bd = radius * radius;
  for (var i = 0; i < G.buildings.length; i++) {
    var b = G.buildings[i];
    var d = rectDist(b, x, y);
    if (d < bd) { bd = d; best = b; }
  }
  return best;
}

function stepToward(u, tx, ty, dt) {
  var dx = tx - u.x, dy = ty - u.y;
  var d = Math.sqrt(dx * dx + dy * dy) || 1;
  var sp = u.def.speed * dt;
  if (sp > d) sp = d;
  u.x += (dx / d) * sp;
  u.y += (dy / d) * sp;
  u.dir = dx >= 0 ? 1 : -1;
  u.anim += dt * 6;
}

function attackTarget(u, t, dt) {
  u.cd -= dt;
  if (u.cd > 0) return;
  u.cd = u.def.cd;
  u.anim = 0.28;
  var mul = 1;
  if (G.hero && G.hero !== u && G.hero.hp > 0 && dist2(G.hero.x, G.hero.y, u.x, u.y) < 16) mul = 1.2;
  if (u.def.proj) fireProjectile(u, { x: t.x, y: t.y, unit: t }, u.def.dmg * mul, 'd', 'arrow');
  else hurtUnit(t, u.def.dmg * mul);
}

/* يتبع مسار محسوب؛ بيرجع true لو وصل */
function followPath(u, tx, ty, dt, ally) {
  u.repath = (u.repath || 0) - dt;
  if (!u.path || u.repath <= 0) {
    if (pathBudgetA > 0) {
      pathBudgetA--;
      u.path = findPath(
        clamp(Math.floor(u.x), 0, MAP - 1), clamp(Math.floor(u.y), 0, MAP - 1),
        clamp(Math.floor(tx), 0, MAP - 1), clamp(Math.floor(ty), 0, MAP - 1), ally
      );
      u.pathI = 0;
      u.repath = 0.7 + Math.random() * 0.5;
    } else {
      u.repath = 0.12;
      return false;
    }
  }
  if (!u.path || u.pathI * 2 >= u.path.length) {
    var dd = Math.sqrt(dist2(u.x, u.y, tx, ty));
    if (dd > 0.45) stepToward(u, tx, ty, dt);
    return dd <= 0.55;
  }
  moveAlong(u, dt);
  return false;
}

function updateDefenders(dt) {
  var us = G.units;
  for (var i = 0; i < us.length; i++) {
    var u = us[i];
    if (u.hurt > 0) u.hurt -= dt;
    if (u.anim > 0) u.anim -= dt;

    /* ------- أوامر اللاعب ------- */
    if (u.order) {
      var o = u.order;
      if (o.type === 'attack') {
        var t = o.target;
        if (!t || t.hp <= 0 || G.enemies.indexOf(t) < 0) {
          u.order = null; u.path = null;
          u.home.x = u.x; u.home.y = u.y;
        } else {
          var dtar = Math.sqrt(dist2(t.x, t.y, u.x, u.y));
          if (dtar <= u.def.range + 0.35) {
            u.path = null;
            attackTarget(u, t, dt);
          } else {
            followPath(u, t.x, t.y, dt, true);
          }
          continue;
        }
      } else if (o.type === 'move') {
        var arrived = followPath(u, o.x, o.y, dt, true);
        if (arrived) {
          u.order = null; u.path = null;
          u.home.x = u.x; u.home.y = u.y;
        }
        continue;
      }
    }

    /* ------- الدفاع التلقائي ------- */
    var near = null, nd = 1e9;
    for (var j = 0; j < G.enemies.length; j++) {
      var e = G.enemies[j];
      var d = dist2(e.x, e.y, u.x, u.y);
      if (d < nd && d < 64) { nd = d; near = e; }
    }
    if (near) {
      var dd = Math.sqrt(nd);
      if (dd <= u.def.range + 0.3) {
        u.path = null;
        attackTarget(u, near, dt);
      } else {
        stepToward(u, near.x, near.y, dt);
      }
    } else {
      var hx = u.home.x, hy = u.home.y;
      var dh = Math.sqrt(dist2(u.x, u.y, hx, hy));
      if (dh > 0.6) stepToward(u, hx, hy, dt);
      else u.anim = 0;
    }
  }
}

/* -------------------------- تحديد الجيش وأوامره ------------------------ */
function unitAtPoint(tx, ty) {
  var best = null, bd = 1.15;
  for (var i = 0; i < G.units.length; i++) {
    var u = G.units[i];
    var d = Math.sqrt(dist2(u.x, u.y, tx, ty));
    if (d < bd) { bd = d; best = u; }
  }
  return best;
}

function enemyAtPoint(tx, ty) {
  var best = null, bd = 1.35;
  for (var i = 0; i < G.enemies.length; i++) {
    var e = G.enemies[i];
    var d = Math.sqrt(dist2(e.x, e.y, tx, ty));
    if (d < bd) { bd = d; best = e; }
  }
  return best;
}

function pruneSel() {
  if (!G.sel) G.sel = [];
  for (var i = G.sel.length - 1; i >= 0; i--) {
    if (G.units.indexOf(G.sel[i]) < 0) G.sel.splice(i, 1);
  }
  return G.sel;
}

function toggleSelect(u) {
  var sel = pruneSel();
  var i = sel.indexOf(u);
  if (i >= 0) sel.splice(i, 1);
  else sel.push(u);
  syncSelbar();
}

function selectAllArmy() {
  G.sel = G.units.slice();
  syncSelbar();
}

function clearSelection() {
  G.sel = [];
  syncSelbar();
}

function orderAttack(target) {
  var sel = pruneSel();
  if (!sel.length) { toast('اختار جيشك الأول'); return; }
  var cx = 0, cy = 0;
  for (var i = 0; i < sel.length; i++) {
    sel[i].order = { type: 'attack', target: target };
    sel[i].path = null;
    sel[i].repath = 0;
    cx += sel[i].x; cy += sel[i].y;
  }
  G.orderFx = { x1: cx / sel.length, y1: cy / sel.length, x2: target.x, y2: target.y, t: 0 };
  toast('الجيش رايح يهجم على ' + ENEMY_DEF[target.kind].name);
}

function orderMove(x, y) {
  var sel = pruneSel();
  if (!sel.length) return;
  var cx = 0, cy = 0;
  for (var i = 0; i < sel.length; i++) {
    var a = (i / Math.max(1, sel.length)) * 6.283;
    var r = sel.length > 1 ? 0.55 : 0;
    sel[i].order = { type: 'move', x: clamp(x + Math.cos(a) * r, 0.5, MAP - 0.5), y: clamp(y + Math.sin(a) * r, 0.5, MAP - 0.5) };
    sel[i].path = null;
    sel[i].repath = 0;
    cx += sel[i].x; cy += sel[i].y;
  }
  G.orderFx = { x1: cx / sel.length, y1: cy / sel.length, x2: x, y2: y, t: 0 };
}

function orderReturnHome() {
  var sel = pruneSel();
  if (!sel.length) { toast('اختار جيشك الأول'); return; }
  var k = G.keep;
  orderMove(k.x + k.w / 2, k.y + k.h + 1.2);
  toast('الجيش راجع للحصن');
}

function updateTowers(dt) {
  for (var i = 0; i < G.buildings.length; i++) {
    var b = G.buildings[i];
    if (BUILD[b.type].role !== 'tower') continue;
    b.fireT -= dt;
    if (b.fireT > 0) continue;
    var def = BUILD[b.type];
    var bx = b.x + b.w / 2, by = b.y + b.h / 2;
    var best = null, bd = def.range * def.range;
    for (var j = 0; j < G.enemies.length; j++) {
      var e = G.enemies[j];
      var d = dist2(e.x, e.y, bx, by);
      if (d < bd) { bd = d; best = e; }
    }
    if (best) {
      b.fireT = def.cd;
      fireProjectile({ x: bx, y: by - 1 }, { x: best.x, y: best.y, unit: best }, def.dmg, 'd', 'arrow');
      b.anim = 0.2;
    } else b.fireT = 0.25;
  }
}

/* ---------------------------------- الموجات ----------------------------- */
function waveComposition(w) {
  var list = [];
  var foot = 3 + Math.ceil(w * 0.9);
  var cross = w >= 2 ? 1 + Math.floor(w * 0.7) : 0;
  var knight = w >= 3 ? Math.floor((w - 1) / 2) : 0;
  var ram = w >= 5 ? Math.floor((w - 3) / 2) : 0;
  var cat = w >= 3 ? 1 + Math.floor((w - 3) / 2) : 0;
  var treb = w >= 7 ? 1 : 0;
  for (var i = 0; i < foot; i++) list.push('foot');
  for (var j = 0; j < cross; j++) list.push('cross');
  for (var k = 0; k < knight; k++) list.push('knight');
  for (var m = 0; m < ram; m++) list.push('ram');
  for (var c1 = 0; c1 < cat; c1++) list.push('catapult');
  for (var t1 = 0; t1 < treb; t1++) list.push('treb');
  return list;
}

function edgeSpawnPoint() {
  var tries = 0;
  while (tries++ < 200) {
    var side = (Math.random() * 4) | 0;
    var t = 2 + ((Math.random() * (MAP - 4)) | 0);
    var x, y;
    if (side === 0) { x = t; y = 0; }
    else if (side === 1) { x = MAP - 1; y = t; }
    else if (side === 2) { x = t; y = MAP - 1; }
    else { x = 0; y = t; }
    if (!walkable(x, y)) continue;
    var k = G.keep;
    if (dist2(x, y, k.x + 1.5, k.y + 1.5) < 144) continue;
    return { x: x, y: y };
  }
  return { x: 2, y: 2 };
}

function startWave() {
  G.wave++;
  if (G.wave > MAX_WAVES) { endGame(true); return; }
  G.waveActive = true;
  var list = waveComposition(G.wave);
  var hpMul = 1 + (G.wave - 1) * 0.09;
  G.spawnQueue = [];
  var anchors = [edgeSpawnPoint(), edgeSpawnPoint()];
  for (var i = 0; i < list.length; i++) {
    var a = anchors[i % 2];
    G.spawnQueue.push({
      kind: list[i],
      x: a.x + (Math.random() - 0.5) * 2,
      y: a.y + (Math.random() - 0.5) * 2,
      hpMul: hpMul
    });
  }
  G.spawnTimer = 0;
  G.waveTimer = 0;
  var siege = false;
  for (var q = 0; q < list.length; q++) if (list[q] === 'catapult' || list[q] === 'treb') siege = true;
  SND.horn();
  toast(siege ? ('الموجة ' + ar(G.wave) + ' ومعاها منجنيق على السور!') : ('الموجة ' + ar(G.wave) + ' وصلت!'));
}

function updateWaves(dt) {
  if (G.over) return;
  if (G.spawnQueue.length) {
    G.spawnTimer -= dt;
    if (G.spawnTimer <= 0) {
      G.spawnTimer = 0.42;
      var s = G.spawnQueue.shift();
      var e = spawnEnemy(s.kind, clamp(s.x, 0.5, MAP - 1.5), clamp(s.y, 0.5, MAP - 1.5), s.hpMul);
      e.path = null;
    }
  } else if (G.waveActive && G.enemies.length === 0) {
    G.waveActive = false;
    if (G.wave >= MAX_WAVES) { endGame(true); return; }
    G.waveTimer = Math.max(30, 80 - G.wave * 4);
    var rw = 30 + G.wave * 14, rg = 45 + G.wave * 18;
    G.res.wood += rw; G.res.gold += rg; G.res.food += 25;
    toast('صدّيت الموجة ' + ar(G.wave) + '! +' + ar(rw) + ' خشب +' + ar(rg) + ' دهب');
  }
  if (!G.waveActive) {
    G.waveTimer -= dt;
    if (G.waveTimer <= 0) startWave();
  }
}

/* ------------------------------- قدرة صلاح الدين ------------------------ */
function heroSpecial() {
  var h = G.hero;
  if (!h || h.hp <= 0) { toast('صلاح الدين مش في الميدان'); return; }
  if (G.heroCool > 0) { toast('القدرة لسه بتتجهز'); return; }
  G.heroCool = 42;
  G.fx = G.fx || [];
  G.fx.push({ x: h.x, y: h.y, t: 0, life: 0.9, r: 0 });
  for (var i = G.enemies.length - 1; i >= 0; i--) {
    var e = G.enemies[i];
    if (dist2(e.x, e.y, h.x, h.y) < 30) {
      hurtUnit(e, 55);
      if (e.hp > 0) { e.stun = 2.2; e.path = null; }
    }
  }
  for (var j = 0; j < G.units.length; j++) {
    var u = G.units[j];
    if (dist2(u.x, u.y, h.x, h.y) < 36) u.hp = Math.min(u.maxHp, u.hp + 45);
  }
  toast('صيحة صلاح الدين! الجيش اتحمّس');
}

/* ---------------------------------- الرسم ------------------------------- */
var cv = document.getElementById('game');
var ctx = cv.getContext('2d', { alpha: false });
var terrainCv = null;
var tctx = null;
var DPR = 1, VW = 0, VH = 0;
var camX = 0, camY = 0, zoom = 1;
var treeSprites = [], rockSprites = [];
var view = { x0: 0, y0: 0, x1: 0, y1: 0 };

function buildTreeSprites() {
  treeSprites.length = 0;
  for (var v = 0; v < 5; v++) {
    var c = document.createElement('canvas');
    c.width = 40; c.height = 52;
    var g = c.getContext('2d');
    g.fillStyle = 'rgba(12,22,8,.28)';
    g.beginPath(); g.ellipse(20, 47, 10, 4, 0, 0, 6.283); g.fill();
    g.strokeStyle = '#4a3320'; g.lineWidth = 4;
    g.beginPath(); g.moveTo(20, 47); g.lineTo(20, 31); g.stroke();
    var greens = ['#2f6b34', '#3d7c3a', '#275c2d'];
    var size = 10.5 + v;
    g.fillStyle = greens[v % 3];
    g.beginPath(); g.ellipse(20, 27, size, size * 0.85, 0, 0, 6.283); g.fill();
    g.fillStyle = greens[(v + 1) % 3];
    g.beginPath(); g.ellipse(20 - 5, 22, size * 0.7, size * 0.62, 0, 0, 6.283); g.fill();
    g.beginPath(); g.ellipse(20 + 6, 24, size * 0.62, size * 0.55, 0, 0, 6.283); g.fill();
    g.fillStyle = 'rgba(160,210,120,.30)';
    g.beginPath(); g.ellipse(17, 18, size * 0.35, size * 0.28, 0, 0, 6.283); g.fill();
    treeSprites.push(c);
  }
}

function buildRockSprites() {
  rockSprites.length = 0;
  for (var v = 0; v < 4; v++) {
    var c = document.createElement('canvas');
    c.width = 40; c.height = 40;
    var g = c.getContext('2d');
    g.fillStyle = 'rgba(12,16,10,.25)';
    g.beginPath(); g.ellipse(20, 34, 13, 5, 0, 0, 6.283); g.fill();
    var h = 12 + v * 2;
    poly(g, [[8, 34], [20, 34 - h], [33, 34], [26, 34]], '#8a8175', null, 0);
    poly(g, [[8, 34], [20, 34 - h], [20, 34]], '#6d655a', null, 0);
    poly(g, [[20, 34 - h], [33, 34], [20, 34]], '#a29889', null, 0);
    g.fillStyle = 'rgba(255,255,255,.12)';
    g.beginPath(); g.ellipse(17, 26, 4, 2.4, 0, 0, 6.283); g.fill();
    rockSprites.push(c);
  }
}

/* خبز التضاريس مرة واحدة */
function bakeTerrain() {
  if (!terrainCv) {
    terrainCv = document.createElement('canvas');
    terrainCv.width = WORLD_W;
    terrainCv.height = WORLD_H;
    tctx = terrainCv.getContext('2d');
  }
  tctx.setTransform(1, 0, 0, 1, 0, 0);
  tctx.clearRect(0, 0, WORLD_W, WORLD_H);
  var rnd = mulberry32(mapSeed + 7);
  var HW = TW / 2, HH = TH / 2;

  for (var y = 0; y < MAP; y++) {
    for (var x = 0; x < MAP; x++) {
      var t = terrain[idx(x, y)];
      var cx = isoX(x, y), cy = isoY(x, y);
      var base;
      if (t === T_WATER) base = PAL.water;
      else if (t === T_SAND) base = PAL.sand;
      else if (t === T_ROCK) base = PAL.rock;
      else if (t === T_TREE) base = PAL.grass;
      else base = PAL.grass;
      var pick = (x * 7 + y * 13) % 3;
      tctx.fillStyle = base[pick];
      tctx.beginPath();
      tctx.moveTo(cx, cy);
      tctx.lineTo(cx + HW, cy + HH);
      tctx.lineTo(cx, cy + TH);
      tctx.lineTo(cx - HW, cy + HH);
      tctx.closePath();
      tctx.fill();

      // رشة تفاصيل
      if (t === T_WATER) {
        tctx.strokeStyle = 'rgba(160,215,225,.16)';
        tctx.lineWidth = 1;
        tctx.beginPath();
        tctx.moveTo(cx - 10, cy + HH - 1);
        tctx.lineTo(cx + 8, cy + HH + 4);
        tctx.stroke();
      } else if (t === T_GRASS && rnd() > 0.72) {
        tctx.strokeStyle = 'rgba(120,170,80,.35)';
        tctx.lineWidth = 1;
        var px = cx + (rnd() - 0.5) * 24, py = cy + HH + (rnd() - 0.5) * 8;
        tctx.beginPath(); tctx.moveTo(px, py); tctx.lineTo(px + 2, py - 4); tctx.stroke();
      } else if (t === T_SAND && rnd() > 0.8) {
        tctx.fillStyle = 'rgba(255,240,200,.18)';
        tctx.fillRect(cx - 4 + rnd() * 8, cy + HH - 2, 3, 1.5);
      }
      if (t === T_WATER || t === T_ROCK) {
        tctx.strokeStyle = 'rgba(20,30,20,.14)';
        tctx.lineWidth = 1;
        tctx.beginPath();
        tctx.moveTo(cx - HW, cy + HH);
        tctx.lineTo(cx, cy + TH);
        tctx.lineTo(cx + HW, cy + HH);
        tctx.stroke();
      }
    }
  }

  // ظل حدود الخريطة
  var eA = [isoX(0, 0), isoY(0, 0)], eB = [isoX(MAP, 0), isoY(MAP, 0)];
  var eC = [isoX(MAP, MAP), isoY(MAP, MAP)], eD = [isoX(0, MAP), isoY(0, MAP)];
  for (var pass = 0; pass < 3; pass++) {
    tctx.strokeStyle = 'rgba(9,15,6,' + (0.30 - pass * 0.09) + ')';
    tctx.lineWidth = 16 - pass * 5;
    tctx.beginPath();
    tctx.moveTo(eA[0], eA[1]); tctx.lineTo(eB[0], eB[1]);
    tctx.lineTo(eC[0], eC[1]); tctx.lineTo(eD[0], eD[1]);
    tctx.closePath();
    tctx.stroke();
  }
}

/* ترتيب الرسم حسب العمق */
var MAXR = 700;
var rDepth = new Float32Array(MAXR);
var rKind = new Uint8Array(MAXR);
var rRef = new Array(MAXR);
var rN = 0;

function pushR(d, k, o) {
  if (rN >= MAXR) return;
  rDepth[rN] = d; rKind[rN] = k; rRef[rN] = o; rN++;
}

function sortR() {
  for (var i = 1; i < rN; i++) {
    var d = rDepth[i], k = rKind[i], o = rRef[i];
    var j = i - 1;
    while (j >= 0 && rDepth[j] > d) {
      rDepth[j + 1] = rDepth[j]; rKind[j + 1] = rKind[j]; rRef[j + 1] = rRef[j];
      j--;
    }
    rDepth[j + 1] = d; rKind[j + 1] = k; rRef[j + 1] = o;
  }
}

function visible(sx, sy, pad) {
  return sx > view.x0 - pad && sx < view.x1 + pad && sy > view.y0 - pad && sy < view.y1 + pad;
}

function drawBuilding(b) {
  var sp = getSprite(b.type);
  var sx = isoX(b.x, b.y), sy = isoY(b.x, b.y);
  ctx.drawImage(sp.c, sx - sp.ox, sy - sp.oy);
  var ratio = b.hp / b.maxHp;
  if (ratio < 0.999) {
    var bx = isoX(b.x + b.w / 2, b.y + b.h / 2);
    var by = sy - BUILD[b.type].hgt - 8;
    var w = 26 + b.w * 8;
    ctx.fillStyle = 'rgba(0,0,0,.55)';
    ctx.fillRect(bx - w / 2 - 1, by - 1, w + 2, 5);
    ctx.fillStyle = ratio > 0.5 ? '#6fbf5a' : (ratio > 0.25 ? '#e3b24a' : '#d2553f');
    ctx.fillRect(bx - w / 2, by, w * ratio, 3);
  }
  if (ratio < 0.82) drawCracks(b, sx, sy);
  if (ratio < 0.4) {
    var t = (perfNow * 0.006 + b.id) % 1;
    var fx = isoX(b.x + b.w * (0.3 + 0.4 * t), b.y + b.h * 0.5);
    var fy = sy - BUILD[b.type].hgt * 0.35;
    ctx.fillStyle = 'rgba(240,140,50,' + (0.35 + 0.35 * Math.sin(perfNow * 0.012 + b.id)) + ')';
    ctx.beginPath(); ctx.ellipse(fx, fy, 5, 9, 0, 0, 6.283); ctx.fill();
  }
  if (G.selected === b) {
    var c0 = isoX(b.x, b.y), c1 = isoX(b.x + b.w, b.y), c2 = isoX(b.x + b.w, b.y + b.h), c3 = isoX(b.x, b.y + b.h);
    var y0 = isoY(b.x, b.y), y1 = isoY(b.x + b.w, b.y), y2 = isoY(b.x + b.w, b.y + b.h), y3 = isoY(b.x, b.y + b.h);
    poly(ctx, [[c0, y0], [c1, y1], [c2, y2], [c3, y3]], null, 'rgba(246,212,137,.9)', 2);
  }
}

function drawUnit(u) {
  var sx = isoX(u.x, u.y), sy = isoY(u.x, u.y);
  ctx.save();
  ctx.translate(sx, sy);
  ctx.scale(1.18, 1.18);
  ctx.translate(-sx, -sy);
  var walk = u.anim > 0 ? Math.sin(u.anim * 2.2) : 0;
  var bob = walk * 1.2;
  var isE = u.side === 'e';
  var hurt = u.hurt > 0;

  if (u.sel) {
    var pl = 0.6 + 0.4 * Math.sin(perfNow * 0.008);
    ctx.strokeStyle = 'rgba(246,212,137,' + pl.toFixed(2) + ')';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(sx, sy + 1, 12, 6, 0, 0, 6.283); ctx.stroke();
  }
  ctx.fillStyle = 'rgba(10,18,6,.28)';
  ctx.beginPath(); ctx.ellipse(sx, sy, 9, 4.2, 0, 0, 6.283); ctx.fill();

  var y = sy - bob;
  var body = isE ? (hurt ? '#ffd0c4' : '#e6e0d4') : (hurt ? '#ffd9c9' : (u.kind === 'saladin' ? '#f2ead6' : '#3f7a44'));
  var trim = isE ? '#a8322a' : '#1f4d2a';
  var skin = '#c9976a';

  if (u.kind === 'catapult' || u.kind === 'treb') {
    drawSiegeEngine(u, sx, sy, y, isE);
  } else if (u.kind === 'horse') {
    // فرس
    ctx.fillStyle = isE ? '#c9c1b4' : '#5b4028';
    ctx.beginPath(); ctx.ellipse(sx, y - 10, 13, 7, 0, 0, 6.283); ctx.fill();
    ctx.beginPath(); ctx.ellipse(sx + u.dir * 10, y - 17, 4.5, 5, 0, 0, 6.283); ctx.fill();
    ctx.strokeStyle = isE ? '#a89f92' : '#46301c';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(sx - 7, y - 6); ctx.lineTo(sx - 7 + walk * 2, y);
    ctx.moveTo(sx + 7, y - 6); ctx.lineTo(sx + 7 - walk * 2, y);
    ctx.stroke();
    // فارس
    ctx.fillStyle = body;
    rr(ctx, sx - 4, y - 26, 8, 12, 3); ctx.fill();
    ctx.fillStyle = skin;
    ctx.beginPath(); ctx.arc(sx, y - 30, 4, 0, 6.283); ctx.fill();
    ctx.fillStyle = isE ? '#9aa0a6' : '#b9a76a';
    ctx.beginPath(); ctx.arc(sx, y - 31.5, 4.2, Math.PI, 0); ctx.fill();
    // رمح
    ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(sx + u.dir * 8, y - 32); ctx.lineTo(sx + u.dir * 12, y - 2); ctx.stroke();
  } else {
    // أرجل
    ctx.strokeStyle = isE ? '#5d5346' : '#2b3a24';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(sx - 2.5, y - 7); ctx.lineTo(sx - 2.5 + walk * 1.6, y - 0.5);
    ctx.moveTo(sx + 2.5, y - 7); ctx.lineTo(sx + 2.5 - walk * 1.6, y - 0.5);
    ctx.stroke();
    // جسم
    ctx.fillStyle = body;
    rr(ctx, sx - 5, y - 20, 10, 14, 3);
    ctx.fill();
    if (isE) {
      ctx.fillStyle = trim;
      ctx.fillRect(sx - 1.2, y - 19, 2.4, 9);
      ctx.fillRect(sx - 4, y - 16, 8, 2.2);
    } else if (u.kind === 'saladin') {
      ctx.fillStyle = '#2f6b3a';
      ctx.fillRect(sx - 5, y - 20, 10, 3);
      ctx.fillStyle = '#d8b24a';
      ctx.fillRect(sx - 5, y - 17.5, 10, 1.6);
    } else {
      ctx.fillStyle = trim;
      ctx.fillRect(sx - 5, y - 19, 10, 2);
    }
    // رأس
    ctx.fillStyle = skin;
    ctx.beginPath(); ctx.arc(sx, y - 24, 3.9, 0, 6.283); ctx.fill();
    if (isE) {
      ctx.fillStyle = '#b8bec4';
      ctx.beginPath(); ctx.arc(sx, y - 25.4, 4.3, Math.PI, 0); ctx.fill();
      ctx.fillStyle = trim;
      ctx.fillRect(sx - 0.8, y - 30, 1.6, 3);
    } else if (u.kind === 'saladin') {
      ctx.fillStyle = '#f4f0e2';
      ctx.beginPath(); ctx.arc(sx, y - 25.2, 4.4, Math.PI, 0); ctx.fill();
      ctx.fillStyle = '#2f6b3a';
      ctx.beginPath(); ctx.arc(sx, y - 26.6, 4.4, Math.PI, 0); ctx.fill();
      // عباءة
      ctx.fillStyle = 'rgba(47,107,58,.85)';
      ctx.beginPath(); ctx.moveTo(sx - 5, y - 19); ctx.lineTo(sx - 9, y - 4); ctx.lineTo(sx - 3, y - 6); ctx.closePath(); ctx.fill();
    } else {
      ctx.fillStyle = '#8f9a86';
      ctx.beginPath(); ctx.arc(sx, y - 25.2, 4.2, Math.PI, 0); ctx.fill();
    }
    // سلاح
    if (u.kind === 'archer' || (isE && u.kind === 'cross')) {
      ctx.strokeStyle = '#8a6a3a'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(sx + u.dir * 6, y - 13, 5, -1.1, 1.1); ctx.stroke();
      ctx.strokeStyle = 'rgba(240,240,220,.7)'; ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.moveTo(sx + u.dir * 7.4, y - 18); ctx.lineTo(sx + u.dir * 7.4, y - 8); ctx.stroke();
    } else if (u.kind === 'saladin') {
      ctx.strokeStyle = '#d8d8d8'; ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.moveTo(sx + u.dir * 5, y - 14); ctx.lineTo(sx + u.dir * 9, y - 25); ctx.stroke();
    } else {
      ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 1.6;
      var swing = u.anim > 0 ? Math.sin(u.anim * 3) * 3 : 0;
      ctx.beginPath();
      ctx.moveTo(sx + u.dir * 6, y - 6);
      ctx.lineTo(sx + u.dir * 9 + swing, y - 26);
      ctx.stroke();
      ctx.fillStyle = '#c8c8c8';
      ctx.beginPath();
      ctx.moveTo(sx + u.dir * 9 + swing, y - 26);
      ctx.lineTo(sx + u.dir * 11 + swing, y - 31);
      ctx.lineTo(sx + u.dir * 10 + swing, y - 25);
      ctx.closePath(); ctx.fill();
    }
  }
  ctx.restore();
  if (u.hp < u.maxHp) {
    var w = 16, r = u.hp / u.maxHp;
    ctx.fillStyle = 'rgba(0,0,0,.55)';
    ctx.fillRect(sx - w / 2 - 1, sy - 40, w + 2, 3.5);
    ctx.fillStyle = r > 0.5 ? '#6fbf5a' : (r > 0.25 ? '#e3b24a' : '#d2553f');
    ctx.fillRect(sx - w / 2, sy - 39.5, w * r, 2.5);
  }
}

function drawProjectile(p) {
  if (p.kind === 'stone') { drawStone(p); return; }
  var k = clamp(p.t / p.dur, 0, 1);
  var x = lerp(p.sx, p.tx, k), y = lerp(p.sy, p.ty, k);
  var arc = Math.sin(k * Math.PI) * (0.9 + Math.sqrt(dist2(p.sx, p.sy, p.tx, p.ty)) * 0.16);
  var sx = isoX(x, y), sy = isoY(x, y) - arc * 12;
  var k2 = clamp(k + 0.06, 0, 1);
  var x2 = lerp(p.sx, p.tx, k2), y2 = lerp(p.sy, p.ty, k2);
  var arc2 = Math.sin(k2 * Math.PI) * (0.9 + Math.sqrt(dist2(p.sx, p.sy, p.tx, p.ty)) * 0.16);
  var sx2 = isoX(x2, y2), sy2 = isoY(x2, y2) - arc2 * 12;
  var dx = sx2 - sx, dy = sy2 - sy;
  var len = Math.sqrt(dx * dx + dy * dy) || 1;
  var ux = dx / len, uy = dy / len;
  ctx.strokeStyle = p.side === 'd' ? 'rgba(255,246,220,.95)' : 'rgba(228,206,170,.95)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(sx - ux * 7, sy - uy * 7);
  ctx.lineTo(sx + ux * 2, sy + uy * 2);
  ctx.stroke();
  ctx.fillStyle = p.side === 'd' ? '#fff8e0' : '#f0dcc0';
  ctx.beginPath();
  ctx.moveTo(sx + ux * 5, sy + uy * 5);
  ctx.lineTo(sx - uy * 2.2 + ux * 1, sy + ux * 2.2 + uy * 1);
  ctx.lineTo(sx + uy * 2.2 + ux * 1, sy - ux * 2.2 + uy * 1);
  ctx.closePath(); ctx.fill();
}

function drawParticles(dt) {
  var ps = G.parts;
  for (var i = ps.length - 1; i >= 0; i--) {
    var p = ps[i];
    p.t += dt;
    if (p.t >= p.life) { ps.splice(i, 1); continue; }
    var a = 1 - p.t / p.life;
    if (p.text) {
      var sx = isoX(p.x, p.y), sy = isoY(p.x, p.y) - 20 + p.vy * p.t;
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.font = '700 12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(p.text, sx, sy);
      ctx.globalAlpha = 1;
    } else {
      p.x += p.vx * dt * 0.06; p.y += p.vy * dt * 0.06;
      p.vy += 60 * dt;
      var px = isoX(p.x, p.y), py = isoY(p.x, p.y) - 12;
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.fillRect(px, py, p.r, p.r);
      ctx.globalAlpha = 1;
    }
  }
}

/* ------------------------------- الحلقة والرسم -------------------------- */
var perfNow = 0;

function render(dt) {
  perfNow = now();
  if (G && (G.buildings.length !== lastBCount || G.nextId !== lastBId)) {
    lastBCount = G.buildings.length; lastBId = G.nextId; pathDirty = true;
  }
  if (pathDirty && G && G.keep) { pathDirty = false; bakePaths(); }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#1b2711';
  ctx.fillRect(0, 0, cv.width, cv.height);

  var s = zoom * DPR;
  applyWorldTransform();
  view.x0 = camX; view.y0 = camY;
  view.x1 = camX + VW / zoom; view.y1 = camY + VH / zoom;

  ctx.drawImage(terrainCv, 0, 0);
  if (pathCv) ctx.drawImage(pathCv, 0, 0);
  drawWaterAnim();
  fxDrawGround();

  rN = 0;
  var i, o, sx, sy;

  for (i = 0; i < trees.length; i++) {
    o = trees[i];
    sx = isoX(o.x + 0.5, o.y + 0.5); sy = isoY(o.x + 0.5, o.y + 0.5);
    if (!visible(sx, sy, 60)) continue;
    pushR(o.x + o.y + 1, 0, o);
  }
  for (i = 0; i < rocks.length; i++) {
    o = rocks[i];
    sx = isoX(o.x + 0.5, o.y + 0.5); sy = isoY(o.x + 0.5, o.y + 0.5);
    if (!visible(sx, sy, 50)) continue;
    pushR(o.x + o.y + 1, 1, o);
  }
  for (i = 0; i < G.buildings.length; i++) {
    o = G.buildings[i];
    sx = isoX(o.x, o.y); sy = isoY(o.x, o.y);
    if (!visible(sx, sy, 220)) continue;
    pushR(o.x + o.w / 2 + o.y + o.h / 2, 2, o);
  }
  for (i = 0; i < G.workers.length; i++) {
    o = G.workers[i];
    sx = isoX(o.x, o.y); sy = isoY(o.x, o.y);
    if (!visible(sx, sy, 60)) continue;
    pushR(o.x + o.y, 3, o);
  }
  for (i = 0; i < G.units.length; i++) {
    o = G.units[i];
    sx = isoX(o.x, o.y); sy = isoY(o.x, o.y);
    if (!visible(sx, sy, 60)) continue;
    pushR(o.x + o.y + 0.02, 3, o);
  }
  for (i = 0; i < G.enemies.length; i++) {
    o = G.enemies[i];
    sx = isoX(o.x, o.y); sy = isoY(o.x, o.y);
    if (!visible(sx, sy, 60)) continue;
    pushR(o.x + o.y + 0.02, 3, o);
  }

  sortR();

  for (i = 0; i < rN; i++) {
    var k = rKind[i];
    o = rRef[i];
    if (k === 0) {
      sx = isoX(o.x + 0.5, o.y + 0.5); sy = isoY(o.x + 0.5, o.y + 0.5);
      ctx.drawImage(treeSprites[o.v % 5], sx - 23, sy - 50);
    } else if (k === 1) {
      sx = isoX(o.x + 0.5, o.y + 0.5); sy = isoY(o.x + 0.5, o.y + 0.5);
      ctx.drawImage(rockSprites[o.v % 4], sx - 20, sy - 32);
    } else if (k === 2) {
      drawBuilding(o);
    } else {
      drawUnit(o);
    }
  }

  for (i = 0; i < G.projectiles.length; i++) drawProjectile(G.projectiles[i]);
  fxDrawCorpses();
  fxDrawNight();
  fxDrawParticles();

  if (G.fx && G.fx.length) {
    for (i = G.fx.length - 1; i >= 0; i--) {
      var f = G.fx[i];
      f.t += dt;
      if (f.t > f.life) { G.fx.splice(i, 1); continue; }
      var r = f.t / f.life;
      var px = isoX(f.x, f.y), py = isoY(f.x, f.y);
      ctx.strokeStyle = 'rgba(246,212,137,' + (1 - r).toFixed(2) + ')';
      ctx.lineWidth = 3 * (1 - r) + 1;
      ctx.beginPath();
      ctx.ellipse(px, py, 20 + r * 190, (20 + r * 190) * 0.5, 0, 0, 6.283);
      ctx.stroke();
    }
  }

  drawParticles(dt);
  drawOrders(dt);
  drawPlacement();
  drawMarkers();
  drawThreatIndicator();
  drawSelectBox();
  mmDraw(dt);
}

/* خط الأمر ومؤشر الهدف */
function drawOrders(dt) {
  if (G.orderFx) {
    var fx = G.orderFx;
    fx.t += dt;
    if (fx.t > 1.2) { G.orderFx = null; }
    else {
      var a = 1 - fx.t / 1.2;
      var x1 = isoX(fx.x1, fx.y1), y1 = isoY(fx.x1, fx.y1) - 14;
      var x2 = isoX(fx.x2, fx.y2), y2 = isoY(fx.x2, fx.y2) - 14;
      ctx.strokeStyle = 'rgba(246,212,137,' + a.toFixed(2) + ')';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([7, 6]);
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      ctx.setLineDash([]);
      var ang = Math.atan2(y2 - y1, x2 - x1);
      ctx.fillStyle = 'rgba(246,212,137,' + a.toFixed(2) + ')';
      ctx.beginPath();
      ctx.moveTo(x2 + Math.cos(ang) * 7, y2 + Math.sin(ang) * 7);
      ctx.lineTo(x2 + Math.cos(ang + 2.5) * 7, y2 + Math.sin(ang + 2.5) * 7);
      ctx.lineTo(x2 + Math.cos(ang - 2.5) * 7, y2 + Math.sin(ang - 2.5) * 7);
      ctx.closePath(); ctx.fill();
    }
  }
  var o = null;
  for (var i = 0; i < G.units.length; i++) { if (G.units[i].order) { o = G.units[i].order; break; } }
  if (!o) return;
  var tx = null, ty = null, col = null;
  if (o.type === 'attack' && o.target && o.target.hp > 0) { tx = o.target.x; ty = o.target.y; col = 'rgba(226,92,64,'; }
  else if (o.type === 'move') { tx = o.x; ty = o.y; col = 'rgba(246,212,137,'; }
  if (tx === null) return;
  var px = isoX(tx, ty), py = isoY(tx, ty);
  var pulse = 0.55 + 0.45 * Math.sin(perfNow * 0.006);
  ctx.strokeStyle = col + pulse.toFixed(2) + ')';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(px, py, 13 + pulse * 3, 6.5 + pulse * 1.6, 0, 0, 6.283);
  ctx.stroke();
}

/* مؤشرات للأعداء خارج الشاشة */
function drawMarkers() {
  if (!G || !G.enemies.length) return;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  var m = 16, top = 96, bot = VH - 96;
  var shown = 0;
  for (var i = 0; i < G.enemies.length && shown < 7; i++) {
    var e = G.enemies[i];
    var sx = (isoX(e.x, e.y) - camX) * zoom;
    var sy = (isoY(e.x, e.y) - camY) * zoom;
    if (sx > m && sx < VW - m && sy > top && sy < bot) continue;
    shown++;
    var cx = clamp(sx, m, VW - m), cy = clamp(sy, top, bot);
    var ang = Math.atan2(sy - cy, sx - cx);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(ang);
    ctx.fillStyle = 'rgba(214,72,52,.92)';
    ctx.beginPath();
    ctx.moveTo(9, 0); ctx.lineTo(-5, 6); ctx.lineTo(-5, -6);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }
}

/* معاينة البناء */
function drawPlacement() {
  if (!placing.type) return;
  var d = BUILD[placing.type];
  var list = placing.tiles.length ? placing.tiles : (placing.hover ? [placing.hover] : null);
  if (!list) return;
  for (var i = 0; i < list.length; i++) {
    var t = list[i];
    if (!t) continue;
    var ok = footprintFree(placing.type, t.x, t.y) && canAfford(d.cost);
    var x0 = isoX(t.x, t.y), y0 = isoY(t.x, t.y);
    var x1 = isoX(t.x + d.w, t.y), y1 = isoY(t.x + d.w, t.y);
    var x2 = isoX(t.x + d.w, t.y + d.h), y2 = isoY(t.x + d.w, t.y + d.h);
    var x3 = isoX(t.x, t.y + d.h), y3 = isoY(t.x, t.y + d.h);
    poly(ctx, [[x0, y0], [x1, y1], [x2, y2], [x3, y3]],
      ok ? 'rgba(120,220,140,.26)' : 'rgba(230,90,70,.30)',
      ok ? 'rgba(150,240,170,.9)' : 'rgba(255,120,100,.9)', 2);
  }
  if (!placing.tiles.length && placing.hover && footprintFree(placing.type, placing.hover.x, placing.hover.y)) {
    var sp = getSprite(placing.type);
    ctx.globalAlpha = 0.5;
    ctx.drawImage(sp.c, isoX(placing.hover.x, placing.hover.y) - sp.ox, isoY(placing.hover.x, placing.hover.y) - sp.oy);
    ctx.globalAlpha = 1;
  }
}

/* ---------------------------------- الكاميرا ---------------------------- */
function clampCam() {
  var maxX = Math.max(0, WORLD_W - VW / zoom);
  var maxY = Math.max(0, WORLD_H - VH / zoom);
  camX = clamp(camX, 0, maxX);
  camY = clamp(camY, 0, maxY);
}

function centerOn(tx, ty) {
  camX = isoX(tx, ty) - VW / zoom / 2;
  camY = isoY(tx, ty) - VH / zoom / 2;
  clampCam();
}

function resize() {
  var cxw = camX + VW / zoom / 2, cyw = camY + VH / zoom / 2;
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  VW = window.innerWidth;
  VH = window.innerHeight;
  cv.width = Math.round(VW * DPR);
  cv.height = Math.round(VH * DPR);
  cv.style.width = VW + 'px';
  cv.style.height = VH + 'px';
  zoom = clamp(Math.min(VW / 640, VH / 620), 0.45, 1.45);
  camX = cxw - VW / zoom / 2;
  camY = cyw - VH / zoom / 2;
  clampCam();
}

/* ---------------------------------- الإدخال ----------------------------- */
var pointers = {};
var drag = { active: false, moved: false, sx: 0, sy: 0, camX: 0, camY: 0, id: -1 };
var pinch = { active: false, d0: 0, z0: 1, mx: 0, my: 0, camX: 0, camY: 0 };
var placing = { type: null, tiles: [], hover: null, dragging: false };

function pid(e) { return e.identifier !== undefined ? e.identifier : (e.pointerId !== undefined ? e.pointerId : 0); }

function screenToWorld(px, py) {
  return { x: camX + px / zoom, y: camY + py / zoom };
}

function evList(e) {
  if (e.touches) return e.touches;
  if (e.changedTouches) return e.changedTouches;
  return [e];
}

function onDown(e) {
  if (!G) return;
  var list = evList(e);
  for (var i = 0; i < list.length; i++) {
    pointers[pid(list[i])] = { x: list[i].clientX, y: list[i].clientY };
  }
  var ids = Object.keys(pointers);
  if (ids.length === 2) {
    var a = pointers[ids[0]], b = pointers[ids[1]];
    pinch.active = true;
    pinch.d0 = Math.hypot(a.x - b.x, a.y - b.y) || 1;
    pinch.z0 = zoom;
    pinch.mx = (a.x + b.x) / 2; pinch.my = (a.y + b.y) / 2;
    pinch.camX = camX; pinch.camY = camY;
    drag.active = false;
    placing.dragging = false;
    placing.tiles.length = 0;
    return;
  }
  if (ids.length > 2) return;
  if (G.over) return;
  var p = list[0];
  drag.active = true;
  drag.moved = false;
  drag.id = pid(p);
  drag.sx = p.clientX; drag.sy = p.clientY;
  drag.camX = camX; drag.camY = camY;
  drag.selBox = false;
  if (!placing.type) {
    var wq = screenToWorld(p.clientX, p.clientY);
    var tq = pickTileF(wq.x, wq.y);
    var nearU = null;
    for (var ui = 0; ui < G.units.length; ui++) {
      var uu = G.units[ui];
      if (dist2(uu.x, uu.y, tq.x, tq.y) < 3.6) { nearU = uu; break; }
    }
    if (nearU) { drag.selBox = true; drag.bx = p.clientX; drag.by = p.clientY; }
  }

  if (placing.type) {
    var w = screenToWorld(p.clientX, p.clientY);
    var tile = pickTile(w.x, w.y);
    placing.hover = { x: tile.x, y: tile.y };
    if (placing.type === 'wall') {
      placing.dragging = true;
      placing.tiles.length = 0;
      addGhost(tile.x, tile.y);
    }
    e.preventDefault();
  }
}

function onMove(e) {
  if (!G) return;
  var list = evList(e);
  for (var i = 0; i < list.length; i++) {
    var id = pid(list[i]);
    if (pointers[id]) { pointers[id].x = list[i].clientX; pointers[id].y = list[i].clientY; }
  }
  var ids = Object.keys(pointers);
  if (pinch.active && ids.length >= 2) {
    var a = pointers[ids[0]], b = pointers[ids[1]];
    var d = Math.hypot(a.x - b.x, a.y - b.y);
    var mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    if (pinch.d0 > 10) {
      zoom = clamp(pinch.z0 * (d / pinch.d0), 0.45, 1.45);
      camX = pinch.camX - (mx - pinch.mx) / zoom;
      camY = pinch.camY - (my - pinch.my) / zoom;
      clampCam();
    }
    e.preventDefault();
    return;
  }
  if (!drag.active) return;
  if (drag.selBox && !placing.type) {
    var pm = list[0];
    var ddx = pm.clientX - drag.bx, ddy = pm.clientY - drag.by;
    if (Math.abs(ddx) + Math.abs(ddy) > 8) drag.moved = true;
    e.preventDefault();
    return;
  }
  var p = pointers[drag.id];
  if (!p) return;
  var dx = p.x - drag.sx, dy = p.y - drag.sy;

  if (placing.type && placing.dragging) {
    var w0 = screenToWorld(p.x, p.y);
    var tl = pickTile(w0.x, w0.y);
    placing.hover = { x: tl.x, y: tl.y };
    addGhost(tl.x, tl.y);
    e.preventDefault();
    return;
  }
  if (!drag.moved && Math.abs(dx) + Math.abs(dy) > 9) drag.moved = true;
  if (drag.moved) {
    camX = drag.camX - dx / zoom;
    camY = drag.camY - dy / zoom;
    clampCam();
    e.preventDefault();
  }
  if (placing.type) {
    var w1 = screenToWorld(p.x, p.y);
    var t2 = pickTile(w1.x, w1.y);
    placing.hover = { x: t2.x, y: t2.y };
  }
}

function onUp(e) {
  var list = evList(e);
  for (var i = 0; i < list.length; i++) delete pointers[pid(list[i])];
  var ids = Object.keys(pointers);
  if (pinch.active && ids.length < 2) { pinch.active = false; }

  if (placing.type && placing.dragging) {
    placing.dragging = false;
    commitPlacement();
    drag.active = false;
    drag.moved = false;
    return;
  }
  if (drag.active && drag.selBox && drag.moved) {
    selectBox(drag.bx, drag.by, list[0] ? list[0].clientX : drag.bx, list[0] ? list[0].clientY : drag.by);
    drag.active = false; drag.moved = false; drag.selBox = false;
    return;
  }
  if (drag.active && !drag.moved && list[0]) {
    handleTap(list[0].clientX, list[0].clientY);
  }
  drag.active = false;
  drag.moved = false;
}

function addGhost(tx, ty) {
  if (!inMap(tx, ty)) return;
  var list = placing.tiles;
  for (var i = 0; i < list.length; i++) if (list[i].x === tx && list[i].y === ty) return;
  if (list.length > 48) return;
  if (list.length) {
    var prev = list[list.length - 1];
    var dx = tx - prev.x, dy = ty - prev.y;
    var steps = Math.max(Math.abs(dx), Math.abs(dy));
    for (var s = 1; s < steps; s++) {
      var nx = Math.round(prev.x + (dx * s) / steps);
      var ny = Math.round(prev.y + (dy * s) / steps);
      var dup = false;
      for (var q = 0; q < list.length; q++) if (list[q].x === nx && list[q].y === ny) { dup = true; break; }
      if (!dup && list.length < 48) list.push({ x: nx, y: ny });
    }
  }
  list.push({ x: tx, y: ty });
}

function commitPlacement() {
  var type = placing.type;
  var tiles = placing.tiles.slice(0);
  placing.tiles.length = 0;
  if (!tiles.length || !type) return;
  var cost = BUILD[type].cost;
  var built = 0;
  for (var i = 0; i < tiles.length; i++) {
    var t = tiles[i];
    if (!footprintFree(type, t.x, t.y)) continue;
    if (!canAfford(cost)) break;
    pay(cost);
    addBuilding(type, t.x, t.y, false);
    built++;
  }
  if (!built) { toast('المكان مش فاضي — جرّب مكان تاني'); return; }
  if (built < tiles.length) toast('اتبنى ' + ar(built) + ' بس، الموارد خلصت');
  if (!canAfford(cost)) {
    placing.type = null;
    syncPlacebar();
  }
  updateHUD();
}

function handleTap(px, py) {
  var w = screenToWorld(px, py);
  if (placing.type) {
    var t0 = pickTile(w.x, w.y);
    placing.hover = { x: t0.x, y: t0.y };
    if (placing.tiles.length === 0) addGhost(t0.x, t0.y);
    commitPlacement();
    return;
  }

  var f = pickTileF(w.x, w.y);
  var fx = f.x, fy = f.y;

  var u = unitAtPoint(fx, fy);
  if (u) { toggleSelect(u); return; }

  var e = enemyAtPoint(fx, fy);
  if (e) {
    if (pruneSel().length) orderAttack(e);
    else toast('اختار عساكرك الأول، وبعدها المس العدو');
    return;
  }

  if (pruneSel().length) { orderMove(fx, fy); return; }

  var t = pickTile(w.x, w.y);
  var b = buildingAt(t.x, t.y);
  G.selected = b;
  if (b) {
    var d = BUILD[b.type];
    toast(d.name + ' — ' + Math.round(b.hp) + '/' + b.maxHp + ' صحة');
  }
}

/* ---------------------------------- أيقونات ----------------------------- */
function rr(g, x, y, w, h, r) {
  g.beginPath();
  if (g.roundRect) g.roundRect(x, y, w, h, r);
  else g.rect(x, y, w, h);
}

function drawGlyph(g, kind, s) {
  var u = s / 16;
  g.clearRect(0, 0, s, s);
  g.lineCap = 'round';
  if (kind === 'sound' || kind === 'mute') {
    g.fillStyle = '#e8d3a9';
    g.beginPath();
    g.moveTo(2 * u, 6.5 * u); g.lineTo(5 * u, 6.5 * u); g.lineTo(8.5 * u, 3.2 * u);
    g.lineTo(8.5 * u, 12.8 * u); g.lineTo(5 * u, 9.5 * u); g.lineTo(2 * u, 9.5 * u);
    g.closePath(); g.fill();
    if (kind === 'sound') {
      g.strokeStyle = '#e8d3a9'; g.lineWidth = 1.5 * u;
      g.beginPath(); g.arc(8.5 * u, 8 * u, 3 * u, -0.9, 0.9); g.stroke();
      g.beginPath(); g.arc(8.5 * u, 8 * u, 5.6 * u, -0.9, 0.9); g.stroke();
    } else {
      g.strokeStyle = '#d2553f'; g.lineWidth = 1.8 * u;
      g.beginPath();
      g.moveTo(11 * u, 5 * u); g.lineTo(15 * u, 11 * u);
      g.moveTo(15 * u, 5 * u); g.lineTo(11 * u, 11 * u);
      g.stroke();
    }
    return;
  }
  if (kind === 'wood') {
    g.fillStyle = '#8a5f36';
    g.save(); g.translate(s / 2, s / 2); g.rotate(-0.5);
    rr(g, -7 * u, -3.4 * u, 14 * u, 6.8 * u, 3 * u); g.fill();
    g.fillStyle = '#c39b6b';
    g.beginPath(); g.ellipse(6.6 * u, 0, 1.9 * u, 3.4 * u, 0, 0, 6.283); g.fill();
    g.fillStyle = '#7a5230';
    g.beginPath(); g.ellipse(6.6 * u, 0, 0.9 * u, 1.7 * u, 0, 0, 6.283); g.fill();
    g.restore();
  } else if (kind === 'stone') {
    g.fillStyle = '#9a9184';
    poly(g, [[2 * u, 12 * u], [7 * u, 5 * u], [12 * u, 8 * u], [9 * u, 13 * u]], '#a8a094', null, 0);
    poly(g, [[2 * u, 12 * u], [7 * u, 5 * u], [6 * u, 12.6 * u]], '#7d7468', null, 0);
    poly(g, [[7 * u, 5 * u], [12 * u, 8 * u], [6 * u, 12.6 * u]], '#8f877b', null, 0);
  } else if (kind === 'food') {
    g.strokeStyle = '#c8a13f'; g.lineWidth = 1.6 * u;
    g.beginPath(); g.moveTo(8 * u, 14 * u); g.lineTo(8 * u, 4 * u); g.stroke();
    g.fillStyle = '#e8c552';
    for (var i = 0; i < 3; i++) {
      var yy = (5.5 + i * 2.6) * u;
      g.beginPath(); g.ellipse(6 * u, yy, 1.8 * u, 1.1 * u, -0.5, 0, 6.283); g.fill();
      g.beginPath(); g.ellipse(10 * u, yy, 1.8 * u, 1.1 * u, 0.5, 0, 6.283); g.fill();
    }
  } else if (kind === 'gold') {
    g.fillStyle = '#c8963a';
    g.beginPath(); g.arc(8 * u, 8 * u, 5.6 * u, 0, 6.283); g.fill();
    g.fillStyle = '#f6d489';
    g.beginPath(); g.arc(8 * u, 8 * u, 4.1 * u, 0, 6.283); g.fill();
    g.fillStyle = '#c8963a';
    g.font = '700 ' + (7 * u) + 'px system-ui, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('د', 8 * u, 8.6 * u);
  } else if (kind === 'pop') {
    g.fillStyle = '#e0cfa8';
    g.beginPath(); g.arc(8 * u, 5.6 * u, 2.8 * u, 0, 6.283); g.fill();
    g.beginPath(); g.ellipse(8 * u, 12.6 * u, 5.2 * u, 4 * u, 0, Math.PI, 0); g.fill();
  } else if (kind === 'happy') {
    g.fillStyle = '#e3b24a';
    g.beginPath(); g.arc(8 * u, 8 * u, 5.8 * u, 0, 6.283); g.fill();
    g.fillStyle = '#4a3410';
    g.beginPath(); g.arc(6 * u, 6.6 * u, 1 * u, 0, 6.283); g.fill();
    g.beginPath(); g.arc(10 * u, 6.6 * u, 1 * u, 0, 6.283); g.fill();
    g.strokeStyle = '#4a3410'; g.lineWidth = 1.3 * u;
    g.beginPath(); g.arc(8 * u, 8.6 * u, 3 * u, 0.25, Math.PI - 0.25); g.stroke();
  } else if (kind === 'hammer') {
    g.strokeStyle = '#a97c46'; g.lineWidth = 2.6 * u;
    g.beginPath(); g.moveTo(5 * u, 13.5 * u); g.lineTo(10 * u, 6 * u); g.stroke();
    g.fillStyle = '#b8bcc4';
    g.save(); g.translate(10.5 * u, 4.6 * u); g.rotate(-0.72);
    rr(g, -4.4 * u, -2.2 * u, 8.8 * u, 4.4 * u, 1.2 * u); g.fill();
    g.restore();
  } else if (kind === 'sword') {
    g.fillStyle = '#d4d8de';
    poly(g, [[8 * u, 1.6 * u], [10.2 * u, 4 * u], [10.2 * u, 10 * u], [8 * u, 12.4 * u], [5.8 * u, 10 * u], [5.8 * u, 4 * u]], '#d4d8de', null, 0);
    g.fillStyle = '#8a6a3a';
    g.fillRect(4.4 * u, 12 * u, 7.2 * u, 1.8 * u);
    g.fillRect(7.2 * u, 13.4 * u, 1.6 * u, 2.2 * u);
  } else if (kind === 'speed') {
    g.strokeStyle = '#e3b24a'; g.lineWidth = 2.4 * u;
    g.beginPath(); g.moveTo(4 * u, 4 * u); g.lineTo(8 * u, 8 * u); g.lineTo(4 * u, 12 * u); g.stroke();
    g.beginPath(); g.moveTo(9 * u, 4 * u); g.lineTo(13 * u, 8 * u); g.lineTo(9 * u, 12 * u); g.stroke();
  } else if (kind === 'save') {
    g.fillStyle = '#cdbb98';
    rr(g, 2.6 * u, 2.6 * u, 10.8 * u, 10.8 * u, 1.6 * u); g.fill();
    g.fillStyle = '#6a5a3c';
    g.fillRect(5.4 * u, 3 * u, 5.2 * u, 3.4 * u);
    g.fillStyle = '#4a3a22';
    g.fillRect(4.6 * u, 8.6 * u, 6.8 * u, 4.6 * u);
  } else if (kind === 'castle') {
    g.fillStyle = '#e0cfa8';
    g.fillRect(4.6 * u, 6.4 * u, 6.8 * u, 7.4 * u);
    g.fillRect(2.4 * u, 8.4 * u, 3 * u, 5.4 * u);
    g.fillRect(10.6 * u, 8.4 * u, 3 * u, 5.4 * u);
    g.fillRect(2.4 * u, 6.2 * u, 1.2 * u, 1.6 * u);
    g.fillRect(4.2 * u, 6.2 * u, 1.2 * u, 1.6 * u);
    g.fillRect(10.6 * u, 6.2 * u, 1.2 * u, 1.6 * u);
    g.fillRect(12.4 * u, 6.2 * u, 1.2 * u, 1.6 * u);
    g.fillRect(6.4 * u, 4.4 * u, 1.2 * u, 1.8 * u);
    g.fillRect(8.6 * u, 4.4 * u, 1.2 * u, 1.8 * u);
    g.fillStyle = '#4a3410';
    g.beginPath(); g.arc(8 * u, 11.6 * u, 1.7 * u, Math.PI, 0); g.fill();
    g.fillRect(6.6 * u, 11.6 * u, 2.8 * u, 2.2 * u);
  } else if (kind === 'menu') {
    g.fillStyle = '#e0cfa8';
    g.fillRect(3 * u, 4.2 * u, 10 * u, 1.9 * u);
    g.fillRect(3 * u, 7.2 * u, 10 * u, 1.9 * u);
    g.fillRect(3 * u, 10.2 * u, 10 * u, 1.9 * u);
  }
}

function makeIcon(kind, size) {
  var c = document.createElement('canvas');
  c.width = size * 2; c.height = size * 2;
  c.style.width = size + 'px'; c.style.height = size + 'px';
  var g = c.getContext('2d');
  g.scale(2, 2);
  drawGlyph(g, kind, size);
  return c;
}

function paintIcons(root) {
  var nodes = root.querySelectorAll('i.ico');
  for (var i = 0; i < nodes.length; i++) {
    var el = nodes[i];
    var kind = el.getAttribute('data-ico');
    if (!kind) continue;
    el.innerHTML = '';
    var size = el.classList.contains('big') ? 18 : 15;
    el.appendChild(makeIcon(kind, size));
  }
}

/* ---------------------------------- واجهة ------------------------------- */
var $ = function (id) { return document.getElementById(id); };
var hudT = 0;
var toastT = null;

function ar(n) { return String(n); }
function fmt(n) { return Math.round(n).toLocaleString('en-US'); }
function mmss(s) {
  s = Math.max(0, Math.ceil(s));
  var m = Math.floor(s / 60), r = s % 60;
  return (m < 10 ? '0' : '') + m + ':' + (r < 10 ? '0' : '') + r;
}

function toast(msg) {
  var el = $('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  if (toastT) clearTimeout(toastT);
  toastT = setTimeout(function () { el.classList.add('hidden'); }, 2100);
}

function updateHUD() {
  if (!G) return;
  syncRepairBtn();
  $('v-wood').textContent = fmt(G.res.wood);
  $('v-stone').textContent = fmt(G.res.stone);
  $('v-food').textContent = fmt(G.res.food);
  $('v-gold').textContent = fmt(G.res.gold);
  $('v-pop').textContent = G.pop + '/' + G.popCap;
  $('v-happy').textContent = Math.round(G.happy) + '%';
  $('chip-food').classList.toggle('low', G.res.food < 20);
  $('chip-gold').classList.toggle('low', G.res.gold < 20);

  var wb = $('wavebar');
  $('wave-num').textContent = G.wave === 0 ? 'الاستعداد' : ('الموجة ' + ar(G.wave) + ' من ' + ar(MAX_WAVES));
  if (G.waveActive) {
    $('wave-time').textContent = 'هجوم جاري — باقي ' + ar(G.enemies.length + G.spawnQueue.length) + ' مقاتل';
    wb.classList.add('danger');
  } else {
    $('wave-time').textContent = 'الهجوم القادم ' + mmss(G.waveTimer);
    wb.classList.toggle('danger', G.waveTimer < 15);
  }

  var hb = $('herobar');
  if (G.hero && G.hero.hp > 0) {
    hb.classList.remove('hidden');
    $('hero-label').textContent = 'صيحة صلاح الدين';
    var btn = $('btn-hero');
    if (G.heroCool > 0) {
      btn.disabled = true;
      $('hero-cool').textContent = Math.ceil(G.heroCool) + ' ث';
    } else {
      btn.disabled = false;
      $('hero-cool').textContent = 'جاهزة';
    }
  } else {
    hb.classList.add('hidden');
  }

  if ((G.sel ? G.sel.length : 0) !== lastSelN) syncSelbar();

  if (!hintedSelect && G.started && G.units.length >= 3 && G.t > 14 && !G.over) {
    hintedSelect = true;
    toast('تقدر تختار عساكرك وتوديهم يهجموا على أي عدو');
  }

  // تحديث بطاقات البناء لو مفتوحة
  if (!$('panel').classList.contains('hidden') && panelMode === 'build') {
    var cards = $('cards').children;
    for (var i = 0; i < cards.length; i++) {
      var type = cards[i].getAttribute('data-type');
      if (!type) continue;
      var ok = canAfford(BUILD[type].cost);
      cards[i].classList.toggle('poor', !ok);
      cards[i].classList.toggle('sel', placing.type === type);
    }
  } else if (panelMode === 'army' && !$('panel').classList.contains('hidden')) {
    var cs = $('cards').children;
    for (var j = 0; j < cs.length; j++) {
      var k = cs[j].getAttribute('data-type');
      if (!k) continue;
      cs[j].classList.toggle('poor', !canAfford(UNIT_DEF[k].cost) || (k === 'saladin' && G.hero && G.hero.hp > 0));
    }
  }
}

var panelMode = null;

function costText(cost) {
  if (!cost) return 'مجاني';
  var parts = [];
  for (var k in cost) {
    var label = k === 'wood' ? 'خشب' : k === 'stone' ? 'حجر' : k === 'gold' ? 'ذهب' : 'طعام';
    parts.push(cost[k] + ' ' + label);
  }
  return parts.join(' · ');
}

function openPanel(mode) {
  panelMode = mode;
  var panel = $('panel');
  panel.classList.remove('hidden');
  var cards = $('cards');
  cards.innerHTML = '';
  if (mode === 'build') {
    $('panel-title').textContent = 'البناء';
    for (var i = 0; i < BUILD_ORDER.length; i++) {
      cards.appendChild(buildCard(BUILD_ORDER[i]));
    }
  } else {
    $('panel-title').textContent = 'الجيش';
    for (var j = 0; j < UNIT_ORDER.length; j++) {
      cards.appendChild(armyCard(UNIT_ORDER[j]));
    }
  }
  updateHUD();
}

function buildCard(type) {
  var d = BUILD[type];
  var el = document.createElement('button');
  el.className = 'bcard';
  el.setAttribute('data-type', type);
  var c = document.createElement('canvas');
  c.width = 168; c.height = 88;
  var g = c.getContext('2d');
  var sp = getSprite(type);
  var scale = Math.min(168 / sp.c.width, 88 / sp.c.height) * 1.32;
  var dw = sp.c.width * scale, dh = sp.c.height * scale;
  g.drawImage(sp.c, (168 - dw) / 2, (88 - dh) / 2 + 4, dw, dh);
  el.appendChild(c);
  var nm = document.createElement('span');
  nm.className = 'nm'; nm.textContent = d.name;
  el.appendChild(nm);
  var cs = document.createElement('span');
  cs.className = 'cost'; cs.textContent = costText(d.cost);
  el.appendChild(cs);
  if (type === 'wall') {
    var tag = document.createElement('span');
    tag.className = 'tag'; tag.textContent = 'اسحب';
    el.appendChild(tag);
  }
  el.addEventListener('click', function (ev) {
    ev.preventDefault();
    startPlacing(type);
  });
  return el;
}

function unitGlyph(g, kind, w, h) {
  var cx = w / 2, base = h * 0.86;
  var isE = false;
  g.clearRect(0, 0, w, h);
  g.fillStyle = 'rgba(0,0,0,.18)';
  g.beginPath(); g.ellipse(cx, base + 3, w * 0.22, h * 0.05, 0, 0, 6.283); g.fill();
  var body = kind === 'saladin' ? '#f2ead6' : '#3f7a44';
  var s = h / 40;
  if (kind === 'horse') {
    g.fillStyle = '#5b4028';
    g.beginPath(); g.ellipse(cx, base - 8 * s, 15 * s, 8 * s, 0, 0, 6.283); g.fill();
    g.beginPath(); g.ellipse(cx + 12 * s, base - 16 * s, 5 * s, 5.6 * s, 0, 0, 6.283); g.fill();
    g.fillStyle = body;
    g.fillRect(cx - 4 * s, base - 27 * s, 8 * s, 13 * s);
    g.fillStyle = '#c9976a';
    g.beginPath(); g.arc(cx, base - 30 * s, 4.2 * s, 0, 6.283); g.fill();
    g.strokeStyle = '#7a5a34'; g.lineWidth = 2 * s;
    g.beginPath(); g.moveTo(cx + 9 * s, base - 33 * s); g.lineTo(cx + 13 * s, base - 2 * s); g.stroke();
  } else {
    g.strokeStyle = '#2b3a24'; g.lineWidth = 2.6 * s;
    g.beginPath();
    g.moveTo(cx - 3 * s, base - 8 * s); g.lineTo(cx - 3 * s, base);
    g.moveTo(cx + 3 * s, base - 8 * s); g.lineTo(cx + 3 * s, base);
    g.stroke();
    g.fillStyle = body;
    rr(g, cx - 6 * s, base - 23 * s, 12 * s, 15 * s, 3.4 * s); g.fill();
    g.fillStyle = kind === 'saladin' ? '#2f6b3a' : '#1f4d2a';
    g.fillRect(cx - 6 * s, base - 23 * s, 12 * s, 2.6 * s);
    g.fillStyle = '#c9976a';
    g.beginPath(); g.arc(cx, base - 27 * s, 4.4 * s, 0, 6.283); g.fill();
    g.fillStyle = kind === 'saladin' ? '#2f6b3a' : '#8f9a86';
    g.beginPath(); g.arc(cx, base - 28.6 * s, 4.7 * s, Math.PI, 0); g.fill();
    if (kind === 'archer') {
      g.strokeStyle = '#8a6a3a'; g.lineWidth = 1.8 * s;
      g.beginPath(); g.arc(cx + 8 * s, base - 16 * s, 6 * s, -1.2, 1.2); g.stroke();
    } else {
      g.strokeStyle = '#7a5a34'; g.lineWidth = 1.8 * s;
      g.beginPath(); g.moveTo(cx + 7 * s, base - 6 * s); g.lineTo(cx + 10 * s, base - 30 * s); g.stroke();
      g.fillStyle = '#cfcfcf';
      g.beginPath();
      g.moveTo(cx + 10 * s, base - 30 * s);
      g.lineTo(cx + 12 * s, base - 35 * s);
      g.lineTo(cx + 11 * s, base - 29 * s);
      g.closePath(); g.fill();
    }
  }
}

function armyCard(kind) {
  var d = UNIT_DEF[kind];
  var el = document.createElement('button');
  el.className = 'bcard';
  el.setAttribute('data-type', kind);
  var c = document.createElement('canvas');
  c.width = 120; c.height = 88;
  unitGlyph(c.getContext('2d'), kind, 120, 88);
  el.appendChild(c);
  var nm = document.createElement('span');
  nm.className = 'nm'; nm.textContent = d.name;
  el.appendChild(nm);
  var cs = document.createElement('span');
  cs.className = 'cost'; cs.textContent = costText(d.cost);
  el.appendChild(cs);
  if (d.hero) {
    var tag = document.createElement('span');
    tag.className = 'tag'; tag.textContent = 'بطل';
    el.appendChild(tag);
  }
  el.addEventListener('click', function (ev) {
    ev.preventDefault();
    if (recruit(kind)) { updateHUD(); }
  });
  return el;
}

function startPlacing(type) {
  if (!canAfford(BUILD[type].cost)) { toast('الموارد مش كفاية'); return; }
  placing.type = type;
  placing.tiles.length = 0;
  placing.hover = null;
  closePanel();
  syncPlacebar();
}

var lastSelN = -1;
var hintedSelect = false;

function syncSelbar() {
  var bar = $('selbar');
  if (!bar) return;
  if (!G || !G.sel) { bar.classList.add('hidden'); return; }
  var sel = pruneSel();
  for (var i = 0; i < G.units.length; i++) G.units[i].sel = false;
  for (var j = 0; j < sel.length; j++) sel[j].sel = true;
  lastSelN = sel.length;
  var hud = document.getElementById('hud');
  if (!sel.length || placing.type) {
    bar.classList.add('hidden');
    if (hud) hud.classList.remove('sel-on');
    return;
  }
  if (hud) hud.classList.add('sel-on');
  bar.classList.remove('hidden');
  $('placebar').classList.add('hidden');
  var label = $('sel-label');
  if (sel.length === 1) label.textContent = UNIT_DEF[sel[0].kind].name;
  else label.textContent = ar(sel.length) + ' مقاتل';
}

function syncPlacebar() {
  var bar = $('placebar');
  if (placing.type) {
    bar.classList.remove('hidden');
    $('selbar').classList.add('hidden');
    $('place-label').textContent = 'المس الخريطة عشان تبني ' + BUILD[placing.type].name + (placing.type === 'wall' ? ' (اسحب لخط سور)' : '');
  } else {
    bar.classList.add('hidden');
    syncSelbar();
  }
}

function closePanel() {
  $('panel').classList.add('hidden');
  panelMode = null;
}

/* ------------------------------- الحفظ والتحميل ------------------------- */
function saveGame(silent) {
  try {
    var data = {
      v: 1, seed: mapSeed,
      terrain: Array.prototype.slice.call(terrain),
      res: G.res, pop: G.pop, popCap: G.popCap, happy: G.happy,
      wave: G.wave, waveTimer: G.waveTimer, waveActive: G.waveActive,
      heroCool: G.heroCool, speed: G.speed, t: G.t,
      buildings: G.buildings.map(function (b) {
        return [b.type, b.x, b.y, Math.round(b.hp), b.maxHp];
      }),
      units: G.units.map(function (u) {
        return [u.kind, +u.x.toFixed(2), +u.y.toFixed(2), Math.round(u.hp)];
      }),
      keepId: G.keep ? G.keep.id : 0,
      savedAt: Date.now()
    };
    localStorage.setItem(SAVE_KEY, JSON.stringify(data));
    if (!silent) toast('تم حفظ اللعبة');
    return true;
  } catch (err) {
    if (!silent) toast('مش قادر أحفظ — مساحة التخزين مليانة');
    return false;
  }
}

function hasSave() {
  try { return !!localStorage.getItem(SAVE_KEY); } catch (e) { return false; }
}

function loadGame() {
  var raw;
  try { raw = localStorage.getItem(SAVE_KEY); } catch (e) { return false; }
  if (!raw) return false;
  var d;
  try { d = JSON.parse(raw); } catch (e) { return false; }
  if (!d || d.v !== 1 || !d.terrain || d.terrain.length !== MAP * MAP) return false;

  G = {
    seed: d.seed, t: d.t || 0,
    res: { wood: d.res.wood, stone: d.res.stone, food: d.res.food, gold: d.res.gold },
    pop: d.pop, popCap: d.popCap, happy: d.happy,
    buildings: [], units: [], enemies: [], workers: [],
    projectiles: [], parts: [], fx: [],
    wave: d.wave, waveTimer: d.waveTimer, waveActive: false,
    spawnQueue: [], spawnTimer: 0,
    nextId: 1, hero: null, heroCool: d.heroCool || 0,
    over: false, won: false, started: true,
    growth: 0, selected: null, rally: null, speed: d.speed || 1
  };
  mapSeed = d.seed;
  for (var i = 0; i < d.terrain.length; i++) terrain[i] = d.terrain[i];
  rebuildBlocked();
  trees.length = 0; rocks.length = 0;
  for (var y = 0; y < MAP; y++) {
    for (var x = 0; x < MAP; x++) {
      var tt = terrain[idx(x, y)];
      if (tt === T_TREE) trees.push({ x: x, y: y, v: (x * 31 + y * 17) % 5 });
      else if (tt === T_ROCK) rocks.push({ x: x, y: y, v: (x * 13 + y * 7) % 4 });
    }
  }
  bakeTerrain();
  for (var b = 0; b < d.buildings.length; b++) {
    var bb = d.buildings[b];
    var nb = addBuilding(bb[0], bb[1], bb[2], true);
    nb.hp = bb[3]; nb.maxHp = bb[4];
    if (bb[0] === 'keep') G.keep = nb;
  }
  for (var u = 0; u < d.units.length; u++) {
    var uu = d.units[u];
    var nu = spawnUnit(uu[0], uu[1], uu[2]);
    nu.hp = uu[3];
  }
  // إعادة ربط العمال
  for (var k = 0; k < G.buildings.length; k++) {
    var role = BUILD[G.buildings[k].type].role;
    if (role === 'wood' || role === 'stone' || role === 'food') attachWorker(G.buildings[k]);
  }
  G.rally = { x: G.keep.x + 1.5, y: G.keep.y + 4.5 };
  centerOn(G.keep.x + 1.5, G.keep.y + 1.5);
  return true;
}

/* ---------------------------------- نهاية اللعبة ------------------------ */
function endGame(win) {
  if (G.over) return;
  G.over = true; G.won = win;
  $('end').classList.remove('hidden');
  $('end-title').textContent = win ? 'صمدت يا صلاح الدين!' : 'سقط الحصن!';
  $('end-text').textContent = win
    ? 'عشر موجات اتكسرت على أسوارك. الصليبيون رجعوا خايبين، والحصن لسه واقف.'
    : 'القصر وقع في إيد الصليبيين. جرّب تاني، بس المرة دي قوّي الأسوار والأبراج بدري.';
  try { localStorage.removeItem(SAVE_KEY); } catch (e) {}
}

/* ---------------------------------- الحلقة ------------------------------ */
var lastT = 0;
var paused = false;
var autoSaveT = 0;

function step(dt) {
  G.t += dt;
  G.clock = (G.clock || 0) + dt;
  updateFires(dt);
  updateRepairs(dt);
  checkAutoReturn(dt);
  pathBudget = 3;
  pathBudgetA = 3;
  if (G.heroCool > 0) G.heroCool = Math.max(0, G.heroCool - dt);
  updateWorkers(dt);
  updateEconomy(dt);
  updateEnemies(dt);
  updateDefenders(dt);
  updateTowers(dt);
  updateProjectiles(dt);
  updateWaves(dt);
}

function frameBody(t) {
  if (!lastT) lastT = t;
  var dt = (t - lastT) / 1000;
  lastT = t;
  if (dt > 0.2) dt = 0.2;
  if (dt < 0) dt = 0;

  if (G && G.started && !paused && !G.over) {
    var sim = dt * (G.speed || 1);
    var guard = 0;
    while (sim > 0.0001 && guard++ < 8) {
      var s = Math.min(sim, 0.05);
      step(s);
      sim -= s;
    }
    autoSaveT += dt;
    if (autoSaveT > 20) { autoSaveT = 0; saveGame(true); }
  }

  fxUpdate(dt * ((G && G.started && !paused && !G.over) ? (G.speed || 1) : 1));
  if (INTRO.on) introUpdate(dt);

  render(dt);

  hudT += dt;
  if (hudT > 0.12) { hudT = 0; updateHUD(); }
}

function frame(t) {
  try {
    frameBody(t);
  } catch (err) {
    window.__sgErr = (err && (err.stack || err.message)) || String(err);
  }
  requestAnimationFrame(frame);
}

/* ---------------------------------- التهيئة ----------------------------- */
function startRun(fresh) {
  $('start').classList.add('hidden');
  $('pause').classList.add('hidden');
  $('end').classList.add('hidden');
  paused = false;
  placing.type = null;
  placing.tiles.length = 0;
  placing.hover = null;
  syncPlacebar();
  if (fresh) {
    newGame();
    bakeTerrain();
    centerOn(G.keep.x + 1.5, G.keep.y + 1.5);
    toast('ابنِ ثكنة الأول، وبعدها جنّد جيشك');
  }
  G.started = true;
  G.speed = G.speed || 1;
  $('speed-label').textContent = '×' + (G.speed === 1 ? '١' : G.speed === 2 ? '٢' : '٣');
  updateHUD();
}

function cycleSpeed() {
  G.speed = G.speed === 1 ? 2 : (G.speed === 2 ? 3 : 1);
  $('speed-label').textContent = '×' + (G.speed === 1 ? '١' : G.speed === 2 ? '٢' : '٣');
  toast('سرعة اللعبة ×' + ar(G.speed));
}

function init() {
  buildTreeSprites();
  buildRockSprites();
  newGame();
  resize();
  bakeTerrain();
  centerOn(G.keep.x + 1.5, G.keep.y + 1.5);
  paintIcons(document);
  $('btn-continue').classList.toggle('hidden', !hasSave());
  $('speed-label').textContent = '×١';

  // أحداث المؤشر
  cv.addEventListener('pointerdown', onDown, { passive: false });
  cv.addEventListener('pointermove', onMove, { passive: false });
  cv.addEventListener('pointerup', onUp, { passive: false });
  cv.addEventListener('pointercancel', onUp, { passive: false });
  cv.addEventListener('contextmenu', function (e) { e.preventDefault(); });

  window.addEventListener('resize', function () { resize(); });
  window.addEventListener('orientationchange', function () { setTimeout(resize, 120); });

  document.addEventListener('visibilitychange', function () {
    if (document.hidden && G && G.started && !G.over) saveGame(true);
  });

  $('btn-start').addEventListener('click', function () { startRun(true); });
  $('btn-continue').addEventListener('click', function () {
    if (loadGame()) { startRun(false); toast('رجعت للحصن'); }
    else { startRun(true); }
  });
  $('btn-again').addEventListener('click', function () { startRun(true); });

  $('btn-build').addEventListener('click', function () {
    if (panelMode === 'build') { closePanel(); placing.type = null; syncPlacebar(); }
    else { placing.type = null; syncPlacebar(); openPanel('build'); }
  });
  $('btn-army').addEventListener('click', function () {
    if (panelMode === 'army') { closePanel(); }
    else { placing.type = null; syncPlacebar(); openPanel('army'); }
  });
  $('btn-speed').addEventListener('click', cycleSpeed);
  $('btn-save').addEventListener('click', function () { saveGame(false); });
  $('btn-menu').addEventListener('click', function () {
    paused = true;
    $('pause').classList.remove('hidden');
  });
  $('btn-resume').addEventListener('click', function () {
    paused = false;
    $('pause').classList.add('hidden');
  });
  $('btn-save2').addEventListener('click', function () { saveGame(false); });
  $('btn-restart').addEventListener('click', function () { startRun(true); });
  $('panel-close').addEventListener('click', function () { closePanel(); });
  $('place-cancel').addEventListener('click', function () {
    placing.type = null;
    placing.tiles.length = 0;
    syncPlacebar();
    closePanel();
  });
  $('btn-hero').addEventListener('click', heroSpecial);
  var sa = $('sel-all'); if (sa) sa.addEventListener('click', selectAllArmy);
  var sh = $('sel-home'); if (sh) sh.addEventListener('click', orderReturnHome);
  var sc = $('sel-clear'); if (sc) sc.addEventListener('click', clearSelection);
  var homeBtn = $('btn-home');
  if (homeBtn) homeBtn.addEventListener('click', function () {
    centerOn(G.keep.x + G.keep.w / 2, G.keep.y + G.keep.h / 2);
    toast('رجعت للحصن');
  });

  requestAnimationFrame(frame);

  // تسجيل service worker (اختياري، يشتغل على HTTPS فقط)
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('./sw.js').catch(function () {});
  }
}

/* ------------------------------ أدوات اختبار ---------------------------- */
window.SG = {
  get state() { return G; },
  newGame: function () { newGame(); bakeTerrain(); centerOn(G.keep.x + 1.5, G.keep.y + 1.5); G.started = true; },
  place: function (type, x, y) {
    if (!footprintFree(type, x, y)) return false;
    pay(BUILD[type].cost);
    addBuilding(type, x, y, false);
    return true;
  },
  addRes: function (w, s, f, g) {
    G.res.wood += w || 0; G.res.stone += s || 0; G.res.food += f || 0; G.res.gold += g || 0;
  },
  recruit: function (k) { return recruit(k); },
  wave: function () { if (G.spawnQueue.length) G.spawnQueue.length = 0; startWave(); },
  skipTimer: function () { G.waveTimer = 0.2; },
  setSpeed: function (s) { G.speed = s; },
  setZoom: function (z) { zoom = clamp(z, 0.45, 1.45); clampCam(); },
  spawnEnemy: function (kind, x, y) { return spawnEnemy(kind, x, y, 1); },
  centerOn: centerOn,
  screenOf: function (tx, ty) { return { x: (isoX(tx, ty) - camX) * zoom, y: (isoY(tx, ty) - camY) * zoom }; },
  tileOf: function (px, py) { var w = screenToWorld(px, py); var t = pickTile(w.x, w.y); return { x: t.x, y: t.y }; },
  keepPos: function () { return { x: G.keep.x, y: G.keep.y }; },
  probe: function (px, py) {
    var w = screenToWorld(px, py), f = pickTileF(w.x, w.y);
    var u = unitAtPoint(f.x, f.y), e = enemyAtPoint(f.x, f.y);
    return { fx: +f.x.toFixed(2), fy: +f.y.toFixed(2), unit: u ? u.kind : null, enemy: e ? e.kind : null, sel: (G.sel || []).length, placing: placing.type };
  },
  stats: function () {
    return {
      buildings: G.buildings.length, units: G.units.length, enemies: G.enemies.length,
      wave: G.wave, waveActive: G.waveActive, over: G.over, won: G.won,
      res: G.res, pop: G.pop, cam: [Math.round(camX), Math.round(camY)], zoom: zoom
    };
  },
  fps: function (ms) {
    return new Promise(function (res) {
      var n = 0, t0 = performance.now();
      var dur = ms || 1500;
      function tick() {
        n++;
        if (performance.now() - t0 < dur) requestAnimationFrame(tick);
        else res(Math.round((n * 1000) / (performance.now() - t0)));
      }
      requestAnimationFrame(tick);
    });
  }
};
/* ==========================================================================
   الأرض: نسيج طبيعي بدل المربعات المسطحة
   ========================================================================== */

var TPAL = {
  grass: ['#4a7a33', '#548539', '#5d8f40', '#456f2e', '#61954a'],
  sand: ['#c9ac72', '#d2b67f', '#bfa068', '#d8bf8c'],
  rock: ['#7d7468', '#8a8175', '#6d655a', '#948b7e'],
  water: ['#2f6478', '#28566a', '#204a5c', '#377082'],
  dirt: ['#9a7c4e', '#8d7045', '#a58756']
};

var waterDepth = new Float32Array(MAP * MAP);
var shoreSegs = [];          // قطع الرغوة المتحركة
var pathMask = new Uint8Array(MAP * MAP);
var pathCv = null, pctx = null;
var lastBCount = -1, lastBId = -1, pathDirty = true;

function tnoise(x, y, s) {
  var v = Math.sin(x * 12.9898 + y * 78.233 + s) * 43758.5453;
  return v - Math.floor(v);
}

/* مسافة الماء عن البر (للعمق) */
function computeWaterDepth() {
  waterDepth.fill(0);
  var q = [], head = 0;
  for (var y = 0; y < MAP; y++) {
    for (var x = 0; x < MAP; x++) {
      if (terrain[idx(x, y)] === T_WATER) {
        // جار بر؟
        var edge = false;
        for (var k = 0; k < 4; k++) {
          var nx = x + N4[k][0], ny = y + N4[k][1];
          if (!inMap(nx, ny) || terrain[idx(nx, ny)] !== T_WATER) { edge = true; break; }
        }
        if (edge) { waterDepth[idx(x, y)] = 1; q.push(x, y); }
      }
    }
  }
  while (head < q.length) {
    var cx = q[head++], cy = q[head++];
    var d = waterDepth[idx(cx, cy)];
    for (var k2 = 0; k2 < 4; k2++) {
      var ax = cx + N4[k2][0], ay = cy + N4[k2][1];
      if (!inMap(ax, ay) || terrain[idx(ax, ay)] !== T_WATER) continue;
      if (waterDepth[idx(ax, ay)] === 0) { waterDepth[idx(ax, ay)] = d + 1; q.push(ax, ay); }
    }
  }
}

/* بلاطة أيزومترك */
function diamond(g, cx, cy, inset) {
  var HW = TW / 2 - (inset || 0), HH = TH / 2 - (inset || 0) * 0.5;
  g.beginPath();
  g.moveTo(cx, cy + (inset || 0) * 0.5);
  g.lineTo(cx + HW, cy + TH / 2);
  g.lineTo(cx, cy + TH - (inset || 0) * 0.5);
  g.lineTo(cx - HW, cy + TH / 2);
  g.closePath();
}

function mixHex(a, b, t) {
  var ca = parseInt(a.slice(1), 16), cb = parseInt(b.slice(1), 16);
  var r = Math.round(((ca >> 16) & 255) + ((((cb >> 16) & 255) - ((ca >> 16) & 255)) * t));
  var g2 = Math.round(((ca >> 8) & 255) + ((((cb >> 8) & 255) - ((ca >> 8) & 255)) * t));
  var bl = Math.round((ca & 255) + (((cb & 255) - (ca & 255)) * t));
  return 'rgb(' + r + ',' + g2 + ',' + bl + ')';
}

var fieldA = null, fieldB = null;
function terrainColor(t, x, y) {
  if (!fieldA) { fieldA = valueNoise(mapSeed + 11, 9); fieldB = valueNoise(mapSeed + 23, 19); }
  var u = x / (MAP - 1), v = y / (MAP - 1);
  var f = sampleNoise(fieldA, 9, u, v) * 0.72 + sampleNoise(fieldB, 19, u, v) * 0.28;
  f = clamp((f - 0.2) / 0.6, 0, 1);
  if (t === T_SAND) return mixHex('#b99a63', '#dcc48f', f);
  if (t === T_ROCK) return mixHex('#645b50', '#948b7e', f);
  return mixHex('#3d6a2a', '#68a04b', f);
}

/* خبز الأرض */
bakeTerrain = function () {
  if (!terrainCv) {
    terrainCv = document.createElement('canvas');
    terrainCv.width = WORLD_W;
    terrainCv.height = WORLD_H;
    tctx = terrainCv.getContext('2d');
  }
  if (!pathCv) {
    pathCv = document.createElement('canvas');
    pathCv.width = WORLD_W;
    pathCv.height = WORLD_H;
    pctx = pathCv.getContext('2d');
  }
  tctx.setTransform(1, 0, 0, 1, 0, 0);
  tctx.clearRect(0, 0, WORLD_W, WORLD_H);
  pctx.setTransform(1, 0, 0, 1, 0, 0);
  pctx.clearRect(0, 0, WORLD_W, WORLD_H);

  computeWaterDepth();
  shoreSegs.length = 0;
  var rnd = mulberry32(mapSeed + 31);
  var x, y, t, cx, cy;

  /* 1) القاعدة: كل بلاطة بلون من تعرج ناعم */
  for (y = 0; y < MAP; y++) {
    for (x = 0; x < MAP; x++) {
      t = terrain[idx(x, y)];
      cx = isoX(x, y); cy = isoY(x, y);
      if (t === T_WATER) {
        var dep = clamp(waterDepth[idx(x, y)] / 5, 0, 1);
        tctx.fillStyle = mixHex('#4b9aab', '#173f52', dep);
      } else {
        tctx.fillStyle = terrainColor(t, x, y);
      }
      diamond(tctx, cx, cy, -1.2);
      tctx.fill();
    }
  }

  /* 1ب) بقع كبيرة ناعمة */
  for (var pb = 0; pb < 46; pb++) {
    var bxp = isoX(rnd() * MAP, rnd() * MAP), byp = isoY(rnd() * MAP, rnd() * MAP);
    var rad = 60 + rnd() * 130;
    var dark = rnd() > 0.5;
    var grd = tctx.createRadialGradient(bxp, byp, 0, bxp, byp, rad);
    grd.addColorStop(0, dark ? 'rgba(28,52,20,.13)' : 'rgba(150,196,110,.10)');
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    tctx.fillStyle = grd;
    tctx.beginPath(); tctx.ellipse(bxp, byp, rad, rad * 0.5, 0, 0, 6.283); tctx.fill();
  }

  /* 2) حواف متداخلة: بقع صغيرة بلون الجار على الحدود */
  var HW = TW / 2, HH = TH / 2;
  for (y = 0; y < MAP; y++) {
    for (x = 0; x < MAP; x++) {
      t = terrain[idx(x, y)];
      cx = isoX(x, y); cy = isoY(x, y);
      for (var k = 0; k < 4; k++) {
        var nx = x + N4[k][0], ny = y + N4[k][1];
        if (!inMap(nx, ny)) continue;
        var nt = terrain[idx(nx, ny)];
        if (nt === t) continue;
        // اتجاه الحافة في الشاشة
        var ex, ey;
        if (k === 0) { ex = HW / 2; ey = HH / 2; }
        else if (k === 1) { ex = -HW / 2; ey = -HH / 2; }
        else if (k === 2) { ex = -HW / 2; ey = HH / 2; }
        else { ex = HW / 2; ey = -HH / 2; }
        var mx = cx + ex, my = cy + HH + ey;
        var col = nt === T_WATER ? '#2f6478' : nt === T_SAND ? '#c9ac72' : nt === T_ROCK ? '#7d7468' : '#4f8236';
        for (var b = 0; b < 5; b++) {
          var f = (b / 4 - 0.5) * 2;
          var px = mx + (k % 2 === 0 ? -ex * f * 0.9 : ex * f * 0.9);
          var py = my + (k < 2 ? -ey * f * 0.9 : ey * f * 0.9);
          var rr2 = 3 + rnd() * 5;
          tctx.globalAlpha = 0.55;
          tctx.fillStyle = col;
          tctx.beginPath();
          tctx.ellipse(px, py + (rnd() - 0.5) * 3, rr2, rr2 * 0.6, 0, 0, 6.283);
          tctx.fill();
        }
        tctx.globalAlpha = 1;
        // الرغوة على حدود الماء
        if (nt === T_WATER || t === T_WATER) {
          shoreSegs.push({ x: mx, y: my, k: k, s: rnd() * 6.28 });
        }
      }
    }
  }

  /* 3) تفاصيل: عشب، زهور، حصى، بقع داكنة */
  for (y = 0; y < MAP; y++) {
    for (x = 0; x < MAP; x++) {
      t = terrain[idx(x, y)];
      cx = isoX(x, y); cy = isoY(x, y) + HH;
      if (t === T_GRASS || t === T_TREE) {
        var n = 3 + ((x * 13 + y * 7) % 4);
        for (var i = 0; i < n; i++) {
          var px = cx + (rnd() - 0.5) * 52;
          var py = cy + (rnd() - 0.5) * 24;
          tctx.strokeStyle = rnd() > 0.5 ? 'rgba(112,164,74,.5)' : 'rgba(62,102,44,.45)';
          tctx.lineWidth = 1.2;
          tctx.beginPath();
          tctx.moveTo(px, py);
          tctx.lineTo(px + (rnd() - 0.5) * 4, py - 3 - rnd() * 4);
          tctx.stroke();
        }
        if (rnd() > 0.93) {
          tctx.fillStyle = rnd() > 0.5 ? 'rgba(240,226,140,.75)' : 'rgba(232,240,232,.7)';
          var fx = cx + (rnd() - 0.5) * 44, fy = cy + (rnd() - 0.5) * 20;
          tctx.beginPath(); tctx.arc(fx, fy, 1.5, 0, 6.283); tctx.fill();
        }
        if (rnd() > 0.88) {
          tctx.fillStyle = 'rgba(70,60,40,.30)';
          tctx.beginPath();
          tctx.ellipse(cx + (rnd() - 0.5) * 40, cy + (rnd() - 0.5) * 18, 5 + rnd() * 4, 2.4, 0, 0, 6.283);
          tctx.fill();
        }
      } else if (t === T_SAND) {
        for (var j = 0; j < 2; j++) {
          tctx.fillStyle = 'rgba(120,104,70,.28)';
          tctx.beginPath();
          tctx.ellipse(cx + (rnd() - 0.5) * 44, cy + (rnd() - 0.5) * 20, 1.8, 1.2, 0, 0, 6.283);
          tctx.fill();
        }
      } else if (t === T_ROCK) {
        for (var m = 0; m < 3; m++) {
          tctx.fillStyle = m % 2 ? 'rgba(60,56,48,.35)' : 'rgba(190,184,170,.22)';
          tctx.beginPath();
          tctx.ellipse(cx + (rnd() - 0.5) * 46, cy + (rnd() - 0.5) * 20, 2.6, 1.8, rnd(), 0, 6.283);
          tctx.fill();
        }
      }
    }
  }

  /* 3ب) حبيبات دقيقة تكسر أي خط للبلاط */
  for (y = 0; y < MAP; y++) {
    for (x = 0; x < MAP; x++) {
      cx = isoX(x, y); cy = isoY(x, y) + HH;
      for (var sp = 0; sp < 7; sp++) {
        var sx2 = cx + (rnd() - 0.5) * TW;
        var sy2 = cy + (rnd() - 0.5) * TH;
        tctx.fillStyle = rnd() > 0.5 ? 'rgba(255,255,220,.05)' : 'rgba(18,34,12,.055)';
        tctx.fillRect(sx2, sy2, 1.7, 1.7);
      }
    }
  }

  /* 3ج) تعتيم أطراف الخريطة */
  var vcx = isoX(MAP / 2, MAP / 2), vcy = isoY(MAP / 2, MAP / 2);
  var vg = tctx.createRadialGradient(vcx, vcy, WORLD_W * 0.18, vcx, vcy, WORLD_W * 0.62);
  vg.addColorStop(0, 'rgba(10,18,6,0)');
  vg.addColorStop(1, 'rgba(10,18,6,.30)');
  tctx.fillStyle = vg;
  tctx.fillRect(0, 0, WORLD_W, WORLD_H);

  /* 4) حواف الجرف عند حدود الخريطة */
  var cliff = '#5a5147', cliff2 = '#463f36', cliff3 = '#6d6459';
  for (var i = 0; i < MAP; i++) {
    // الضلعان الجنوبي والشرقي هما الظاهران
    var pA = [isoX(i, MAP), isoY(i, MAP)], pB = [isoX(i + 1, MAP), isoY(i + 1, MAP)];
    tctx.fillStyle = cliff;
    tctx.beginPath();
    tctx.moveTo(pA[0], pA[1]); tctx.lineTo(pB[0], pB[1]);
    tctx.lineTo(pB[0], pB[1] + 22); tctx.lineTo(pA[0], pA[1] + 22);
    tctx.closePath(); tctx.fill();
    tctx.fillStyle = cliff2;
    tctx.beginPath();
    tctx.moveTo(pA[0], pA[1] + 22); tctx.lineTo(pB[0], pB[1] + 22);
    tctx.lineTo(pB[0], pB[1] + 30); tctx.lineTo(pA[0], pA[1] + 30);
    tctx.closePath(); tctx.fill();
    var qA = [isoX(MAP, i), isoY(MAP, i)], qB = [isoX(MAP, i + 1), isoY(MAP, i + 1)];
    tctx.fillStyle = cliff3;
    tctx.beginPath();
    tctx.moveTo(qA[0], qA[1]); tctx.lineTo(qB[0], qB[1]);
    tctx.lineTo(qB[0], qB[1] + 22); tctx.lineTo(qA[0], qA[1] + 22);
    tctx.closePath(); tctx.fill();
    tctx.fillStyle = cliff2;
    tctx.beginPath();
    tctx.moveTo(qA[0], qA[1] + 22); tctx.lineTo(qB[0], qB[1] + 22);
    tctx.lineTo(qB[0], qB[1] + 30); tctx.lineTo(qA[0], qA[1] + 30);
    tctx.closePath(); tctx.fill();
    if (i % 3 === 0) {
      tctx.strokeStyle = 'rgba(30,26,20,.45)';
      tctx.lineWidth = 1.4;
      tctx.beginPath();
      tctx.moveTo(pA[0], pA[1]); tctx.lineTo(pA[0] + 3, pA[1] + 22);
      tctx.moveTo(qA[0], qA[1]); tctx.lineTo(qA[0] - 3, qA[1] + 22);
      tctx.stroke();
    }
  }

  pathDirty = true;
  bakePaths();
};

/* ---------------- المسارات الترابية والساحة المرصوفة ---------------- */
function bakePaths() {
  if (!pctx || !G) return;
  pctx.clearRect(0, 0, WORLD_W, WORLD_H);
  pathMask.fill(0);

  /* الساحة: كل بلاطة داخل السور (بداية من القصر) */
  var inside = new Uint8Array(MAP * MAP);
  var k = G.keep;
  if (k) {
    var q = [], head = 0;
    var sx = Math.floor(k.x + k.w / 2), sy = Math.floor(k.y + k.h / 2);
    if (inMap(sx, sy)) { inside[idx(sx, sy)] = 1; q.push(sx, sy); }
    var guard = 0;
    while (head < q.length && guard++ < 2500) {
      var cx = q[head++], cy = q[head++];
      for (var d = 0; d < 4; d++) {
        var nx = cx + N4[d][0], ny = cy + N4[d][1];
        if (!inMap(nx, ny)) continue;
        var id = idx(nx, ny);
        if (inside[id]) continue;
        if (blocked[id] === 1) continue;
        if (blocked[id] === 2 && !gateAt[id]) continue;  // السور يقفل الساحة
        inside[id] = 1;
        q.push(nx, ny);
      }
    }
  }

  /* رسم البلاط المرصوف */
  var rnd = mulberry32(mapSeed + 77);
  for (var y = 0; y < MAP; y++) {
    for (var x = 0; x < MAP; x++) {
      var id2 = idx(x, y);
      if (!inside[id2] || terrain[id2] === T_WATER) continue;
      if (blocked[id2] === 2) continue;
      var cx = isoX(x, y), cy = isoY(x, y);
      var shade = (x + y) % 2 === 0 ? '#b8a888' : '#ae9e7e';
      pctx.fillStyle = shade;
      diamond(pctx, cx, cy, 1);
      pctx.fill();
      pctx.strokeStyle = 'rgba(96,84,62,.35)';
      pctx.lineWidth = 1;
      pctx.stroke();
      pctx.fillStyle = 'rgba(255,255,255,.06)';
      diamond(pctx, cx, cy + 1, 6);
      pctx.fill();
    }
  }

  /* مسارات: من كل مبنى للقصر */
  var list = G.buildings || [];
  for (var i = 0; i < list.length; i++) {
    var b = list[i];
    if (b.type === 'wall' || b.type === 'tower' || b.type === 'gate' || b.type === 'keep') continue;
    var bx = Math.floor(b.x + b.w / 2), by = Math.floor(b.y + b.h / 2);
    var kp = G.keep;
    if (!kp) continue;
    var path = findPath(bx, by, Math.floor(kp.x + kp.w / 2), Math.floor(kp.y + kp.h / 2), true);
    if (!path || !path.length) continue;
    for (var s = 0; s < path.length; s += 2) {
      var px = path[s], py = path[s + 1];
      if (!inMap(px, py)) continue;
      pathMask[idx(px, py)] = 1;
    }
  }
  // طريق من البوابة للقصر
  for (var bi2 = 0; bi2 < list.length; bi2++) {
    if (list[bi2].type !== 'gate') continue;
    var gb = list[bi2];
    var gp = findPath(Math.floor(gb.x + gb.w / 2), Math.floor(gb.y + gb.h / 2), Math.floor(G.keep.x + 1), Math.floor(G.keep.y + 1), true);
    if (gp) for (var s2 = 0; s2 < gp.length; s2 += 2) if (inMap(gp[s2], gp[s2 + 1])) pathMask[idx(gp[s2], gp[s2 + 1])] = 1;
  }

  for (var yy = 0; yy < MAP; yy++) {
    for (var xx = 0; xx < MAP; xx++) {
      if (!pathMask[idx(xx, yy)]) continue;
      if (terrain[idx(xx, yy)] === T_WATER) continue;
      var pcx = isoX(xx, yy), pcy = isoY(xx, yy);
      pctx.fillStyle = rnd() > 0.5 ? '#a58454' : '#9a7a4c';
      diamond(pctx, pcx, pcy, 0);
      pctx.fill();
      // حصى على الطريق
      for (var r3 = 0; r3 < 3; r3++) {
        pctx.fillStyle = 'rgba(210,196,166,.35)';
        pctx.beginPath();
        pctx.ellipse(pcx + (rnd() - 0.5) * 40, pcy + TH / 2 + (rnd() - 0.5) * 16, 1.6, 1.1, 0, 0, 6.283);
        pctx.fill();
      }
    }
  }

  /* دعامات وأشياء صغيرة في الساحة */
  var props = [[], []];
  for (var y2 = 0; y2 < MAP; y2++) {
    for (var x2 = 0; x2 < MAP; x2++) {
      var id3 = idx(x2, y2);
      if (!inside[id3] || blocked[id3] !== 0) continue;
      if (tnoise(x2 * 3.1, y2 * 1.7, mapSeed) > 0.93) props[0].push([x2, y2]);
    }
  }
  var palmPlaced = 0;
  for (var pj = 0; pj < props[0].length && palmPlaced < 3; pj++) {
    if (pj % 4 !== 2) continue;
    var ppp = props[0][pj];
    drawPalm(isoX(ppp[0] + 0.5, ppp[1] + 0.5), isoY(ppp[0] + 0.5, ppp[1] + 0.5), 1);
    palmPlaced++;
  }
  for (var pi = 0; pi < props[0].length && pi < 9; pi++) {
    var pp = props[0][pi];
    var wx = isoX(pp[0] + 0.5, pp[1] + 0.5), wy = isoY(pp[0] + 0.5, pp[1] + 0.5);
    if (pi % 3 === 0) {
      // برميل
      pctx.fillStyle = '#7a5330';
      pctx.beginPath(); pctx.ellipse(wx, wy - 5, 4.6, 5.4, 0, 0, 6.283); pctx.fill();
      pctx.fillStyle = '#9c6f42';
      pctx.beginPath(); pctx.ellipse(wx, wy - 7, 4.2, 4.6, 0, 0, 6.283); pctx.fill();
      pctx.strokeStyle = 'rgba(50,34,18,.6)'; pctx.lineWidth = 1;
      pctx.beginPath(); pctx.moveTo(wx - 4, wy - 6); pctx.lineTo(wx + 4, wy - 6); pctx.stroke();
    } else if (pi % 3 === 1) {
      // صندوق
      pctx.fillStyle = '#8a5f36';
      pctx.fillRect(wx - 5, wy - 10, 10, 9);
      pctx.fillStyle = '#a9764a';
      pctx.fillRect(wx - 5, wy - 10, 10, 3);
      pctx.strokeStyle = 'rgba(40,26,12,.5)';
      pctx.strokeRect(wx - 5, wy - 10, 10, 9);
    } else {
      // جرة
      pctx.fillStyle = '#a86a3e';
      pctx.beginPath(); pctx.ellipse(wx, wy - 4, 3.6, 4.4, 0, 0, 6.283); pctx.fill();
      pctx.fillStyle = '#c78a56';
      pctx.beginPath(); pctx.ellipse(wx - 1, wy - 6, 2, 2.2, 0, 0, 6.283); pctx.fill();
    }
  }
}

function drawPalm(px, py, s) {
  pctx.strokeStyle = '#6b4a2a'; pctx.lineWidth = 3.2 * s; pctx.lineCap = 'round';
  pctx.beginPath();
  pctx.moveTo(px, py);
  pctx.quadraticCurveTo(px + 2 * s, py - 16 * s, px + 1 * s, py - 30 * s);
  pctx.stroke();
  pctx.strokeStyle = '#8a6238'; pctx.lineWidth = 1.4 * s;
  for (var i = 1; i < 5; i++) {
    pctx.beginPath();
    pctx.moveTo(px + (i % 2 ? 1 : -1) * 0.6 * s, py - i * 6 * s);
    pctx.lineTo(px + (i % 2 ? 2.2 : -0.6) * s, py - i * 6 * s - 1.4 * s);
    pctx.stroke();
  }
  var tx2 = px + 1 * s, ty2 = py - 30 * s;
  for (var f = 0; f < 7; f++) {
    var a = -2.9 + f * 0.42;
    pctx.strokeStyle = f % 2 ? '#3f7a3a' : '#4e8f44';
    pctx.lineWidth = 2.4 * s;
    pctx.beginPath();
    pctx.moveTo(tx2, ty2);
    pctx.quadraticCurveTo(tx2 + Math.cos(a) * 9 * s, ty2 + Math.sin(a) * 6 * s - 2,
      tx2 + Math.cos(a) * 15 * s, ty2 + Math.sin(a) * 8 * s + 3 * s);
    pctx.stroke();
  }
  pctx.fillStyle = '#8a6a3a';
  pctx.beginPath(); pctx.arc(tx2, ty2 + 1, 2 * s, 0, 6.283); pctx.fill();
}

/* رغوة الماء المتحركة */
function drawWaterAnim() {
  if (!shoreSegs.length) return;
  var t = perfNow * 0.0016;
  ctx.strokeStyle = 'rgba(220,244,248,.42)';
  ctx.lineWidth = 1.6;
  for (var i = 0; i < shoreSegs.length; i++) {
    var s = shoreSegs[i];
    if (!visible(s.x, s.y, 40)) continue;
    var ph = t + s.s;
    var a = 0.30 + 0.30 * Math.sin(ph * 2.2);
    if (a <= 0.06) continue;
    ctx.globalAlpha = a;
    ctx.beginPath();
    var w = 7 + Math.sin(ph) * 3;
    ctx.moveTo(s.x - w, s.y + 1);
    ctx.quadraticCurveTo(s.x, s.y - 2.5 + Math.sin(ph * 1.7) * 1.4, s.x + w, s.y + 1);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}
/* ==========================================================================
   المباني: حجر بحواف، قرميد، مداخل حديد، ظل وارتكاز
   ========================================================================== */

function sh(hex, f) {
  var c = parseInt(hex.slice(1), 16);
  var r = clamp(Math.round(((c >> 16) & 255) * f), 0, 255);
  var g2 = clamp(Math.round(((c >> 8) & 255) * f), 0, 255);
  var b = clamp(Math.round((c & 255) * f), 0, 255);
  return 'rgb(' + r + ',' + g2 + ',' + b + ')';
}

makeSprite = function (type) {
  var d = BUILD[type];
  var w = d.w, h = d.h, H = d.hgt;
  var PAD = 30;
  var sw = Math.ceil((w + h) * TW / 2) + 10;
  var shh = Math.ceil((w + h) * TH / 2 + H + PAD + 12);
  var ox = Math.ceil(h * TW / 2) + 5;
  var oy = Math.ceil(H + PAD);

  var cv2 = document.createElement('canvas');
  cv2.width = sw; cv2.height = shh;
  var g = cv2.getContext('2d');
  var rnd = mulberry32(1337 + type.length * 97 + w * 13);

  function L(tx, ty) { return [ox + (tx - ty) * (TW / 2), oy + (tx + ty) * (TH / 2)]; }
  function facePts(x0, y0, ww, hh, hgt, base, side) {
    // side 'L' = الضلع الجنوبي الغربي، 'R' = الجنوبي الشرقي
    var a, b, c, e;
    if (side === 'L') { a = L(x0, y0 + hh); b = L(x0 + ww, y0 + hh); }
    else { a = L(x0 + ww, y0 + hh); b = L(x0 + ww, y0); }
    var yb = (base || 0), yt = (base || 0) + hgt;
    return [[a[0], a[1] - yb], [b[0], b[1] - yb], [b[0], b[1] - yt], [a[0], a[1] - yt]];
  }
  function fillPts(pts, fill, stroke, lw) {
    poly(g, pts, fill, stroke || null, lw || 1);
  }
  function clipFace(pts) {
    g.save();
    g.beginPath();
    g.moveTo(pts[0][0], pts[0][1]);
    for (var i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
    g.closePath();
    g.clip();
  }
  /* مداميك الحجر */
  function courses(pts, rows, baseCol, seed) {
    clipFace(pts);
    var x0 = pts[3][0], y0 = pts[3][1], x1 = pts[2][0], y1 = pts[2][1];
    var top = Math.min(y0, y1), bot = Math.max(pts[0][1], pts[1][1]);
    var step = (bot - top) / rows;
    for (var r = 1; r < rows; r++) {
      var yy = bot - step * r;
      g.strokeStyle = 'rgba(58,44,26,.22)';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(Math.min(x0, x1) - 40, yy);
      g.lineTo(Math.max(x0, x1) + 40, yy);
      g.stroke();
      // وصلات رأسية متبادلة
      var jn = 2 + (r % 2);
      for (var j = 0; j < jn; j++) {
        var f = (j + (r % 2) * 0.5) / jn + (rnd() - 0.5) * 0.06;
        var px = Math.min(x0, x1) + f * (Math.max(x0, x1) - Math.min(x0, x1));
        g.beginPath();
        g.moveTo(px, yy);
        g.lineTo(px + (rnd() - 0.5) * 3, yy + step);
        g.stroke();
      }
    }
    // إضاءة أعلى المدماك
    g.strokeStyle = 'rgba(255,246,220,.16)';
    g.beginPath();
    g.moveTo(Math.min(x0, x1) - 40, top + 1.5);
    g.lineTo(Math.max(x0, x1) + 40, top + 1.5);
    g.stroke();
    g.restore();
  }
  /* شباك مقوّس */
  function winArch(px, py, wpx, hpx, lit) {
    g.fillStyle = 'rgba(30,20,10,.30)';
    g.beginPath();
    g.moveTo(px - wpx / 2 - 1.5, py);
    g.lineTo(px - wpx / 2 - 1.5, py - hpx + wpx * 0.5);
    g.arc(px, py - hpx + wpx * 0.5, wpx / 2 + 1.5, Math.PI, 0);
    g.lineTo(px + wpx / 2 + 1.5, py);
    g.closePath(); g.fill();
    g.fillStyle = lit || '#2b1d10';
    g.beginPath();
    g.moveTo(px - wpx / 2, py);
    g.lineTo(px - wpx / 2, py - hpx + wpx * 0.5);
    g.arc(px, py - hpx + wpx * 0.5, wpx / 2, Math.PI, 0);
    g.lineTo(px + wpx / 2, py);
    g.closePath(); g.fill();
    g.strokeStyle = 'rgba(40,28,14,.55)'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(px, py); g.lineTo(px, py - hpx + 1); g.stroke();
  }
  /* باب خشب بأشرطة حديد */
  function door(px, py, wpx, hpx, c1, c2) {
    g.fillStyle = c2 || '#2a1c0e';
    g.beginPath();
    g.moveTo(px - wpx / 2 - 2, py);
    g.lineTo(px - wpx / 2 - 2, py - hpx + wpx * 0.42);
    g.arc(px, py - hpx + wpx * 0.42, wpx / 2 + 2, Math.PI, 0);
    g.lineTo(px + wpx / 2 + 2, py);
    g.closePath(); g.fill();
    g.fillStyle = c1 || '#5b3a1c';
    g.beginPath();
    g.moveTo(px - wpx / 2, py);
    g.lineTo(px - wpx / 2, py - hpx + wpx * 0.42);
    g.arc(px, py - hpx + wpx * 0.42, wpx / 2, Math.PI, 0);
    g.lineTo(px + wpx / 2, py);
    g.closePath(); g.fill();
    g.strokeStyle = 'rgba(30,18,8,.45)'; g.lineWidth = 1;
    for (var i = 1; i < 4; i++) {
      var xx = px - wpx / 2 + (wpx * i) / 4;
      g.beginPath(); g.moveTo(xx, py); g.lineTo(xx, py - hpx + 1); g.stroke();
    }
    g.strokeStyle = 'rgba(70,70,74,.9)'; g.lineWidth = 1.6;
    g.beginPath();
    g.moveTo(px - wpx / 2, py - hpx * 0.32); g.lineTo(px + wpx / 2, py - hpx * 0.32);
    g.moveTo(px - wpx / 2, py - hpx * 0.72); g.lineTo(px + wpx / 2, py - hpx * 0.72);
    g.stroke();
    g.fillStyle = '#c9b98a';
    g.beginPath(); g.arc(px + wpx * 0.28, py - hpx * 0.5, 1.4, 0, 6.283); g.fill();
  }
  /* صندوق بحجر */
  function stoneBox(x0, y0, ww, hh, hgt, top, left, right, base, rows) {
    var fL = facePts(x0, y0, ww, hh, hgt, base, 'L');
    var fR = facePts(x0, y0, ww, hh, hgt, base, 'R');
    fillPts(fL, left);
    fillPts(fR, right);
    if (rows !== 0) {
      courses(fL, rows || 4, left, 1);
      courses(fR, rows || 4, right, 2);
    }
    var a = L(x0, y0), b = L(x0 + ww, y0), c = L(x0 + ww, y0 + hh), e = L(x0, y0 + hh);
    var yt = (base || 0) + hgt;
    fillPts([[a[0], a[1] - yt], [b[0], b[1] - yt], [c[0], c[1] - yt], [e[0], e[1] - yt]], top);
    return { fL: fL, fR: fR };
  }
  /* شرفات لها سماكة وظل */
  function merlons(x0, y0, ww, hh, base, mh, top, left, right, size, step) {
    size = size || 0.24; step = step || 0.44;
    for (var t = 0.06; t + size <= ww; t += step) {
      var m = stoneBox(x0 + t, y0 + hh - size, size, size, mh, top, left, right, base, 0);
      fillPts(m.fL, sh(left, 0.82));
      fillPts(m.fR, sh(right, 0.9));
    }
    for (var t2 = 0.06; t2 + size <= hh; t2 += step) {
      var m2 = stoneBox(x0 + ww - size, y0 + t2, size, size, mh, top, left, right, base, 0);
      fillPts(m2.fL, sh(left, 0.82));
      fillPts(m2.fR, sh(right, 0.9));
    }
  }
  /* سقف قرميد بحرف */
  function tileRoof(x0, y0, ww, hh, base, peak, c1, c2, c3) {
    var a = L(x0, y0), b = L(x0 + ww, y0), c = L(x0 + ww, y0 + hh), e = L(x0, y0 + hh);
    var ap = L(x0 + ww / 2, y0 + hh / 2);
    // الوجهان
    poly(g, [[e[0], e[1] - base], [c[0], c[1] - base], [ap[0], ap[1] - base - peak]], c1, 'rgba(40,20,10,.35)', 1);
    poly(g, [[c[0], c[1] - base], [b[0], b[1] - base], [ap[0], ap[1] - base - peak]], c2, 'rgba(40,20,10,.35)', 1);
    // صفوف القرميد
    g.save();
    g.beginPath();
    g.moveTo(e[0], e[1] - base); g.lineTo(c[0], c[1] - base); g.lineTo(ap[0], ap[1] - base - peak);
    g.closePath(); g.clip();
    for (var r = 1; r < 5; r++) {
      var f = r / 5;
      var px1 = lerp(e[0], ap[0], f), py1 = lerp(e[1] - base, ap[1] - base - peak, f);
      var px2 = lerp(c[0], ap[0], f), py2 = lerp(c[1] - base, ap[1] - base - peak, f);
      g.strokeStyle = 'rgba(40,18,8,.28)'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(px1, py1); g.lineTo(px2, py2); g.stroke();
    }
    g.restore();
    g.save();
    g.beginPath();
    g.moveTo(c[0], c[1] - base); g.lineTo(b[0], b[1] - base); g.lineTo(ap[0], ap[1] - base - peak);
    g.closePath(); g.clip();
    for (var r2 = 1; r2 < 5; r2++) {
      var f2 = r2 / 5;
      var qx1 = lerp(c[0], ap[0], f2), qy1 = lerp(c[1] - base, ap[1] - base - peak, f2);
      var qx2 = lerp(b[0], ap[0], f2), qy2 = lerp(b[1] - base, ap[1] - base - peak, f2);
      g.strokeStyle = 'rgba(40,18,8,.22)'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(qx1, qy1); g.lineTo(qx2, qy2); g.stroke();
    }
    g.restore();
    // الحرف
    g.strokeStyle = c3 || '#5a2f1c';
    g.lineWidth = 2.4;
    g.beginPath();
    g.moveTo(e[0], e[1] - base); g.lineTo(ap[0], ap[1] - base - peak);
    g.moveTo(c[0], c[1] - base); g.lineTo(ap[0], ap[1] - base - peak);
    g.moveTo(b[0], b[1] - base); g.lineTo(ap[0], ap[1] - base - peak);
    g.stroke();
  }
  function flag(tx, ty, height, color) {
    var p = L(tx, ty);
    var bx = p[0], by = p[1] - height;
    g.strokeStyle = '#3f3120'; g.lineWidth = 1.8;
    g.beginPath(); g.moveTo(bx, p[1] - height + 26); g.lineTo(bx, by); g.stroke();
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(bx, by);
    g.quadraticCurveTo(bx + 9, by + 2, bx + 15, by + 5);
    g.quadraticCurveTo(bx + 9, by + 8, bx, by + 11);
    g.closePath(); g.fill();
    g.fillStyle = 'rgba(255,255,255,.30)';
    g.beginPath(); g.moveTo(bx, by + 1); g.quadraticCurveTo(bx + 8, by + 3, bx + 12, by + 5); g.lineTo(bx, by + 5); g.closePath(); g.fill();
    g.fillStyle = '#e8c552';
    g.beginPath(); g.arc(bx, by - 1.6, 1.5, 0, 6.283); g.fill();
  }
  function ao(x0, y0, ww, hh, base) {
    var a = L(x0, y0), b = L(x0 + ww, y0), c = L(x0 + ww, y0 + hh), e = L(x0, y0 + hh);
    var yt = base || 0;
    g.fillStyle = 'rgba(24,18,10,.30)';
    g.beginPath();
    g.moveTo(a[0], a[1] - yt + 3);
    g.lineTo(b[0], b[1] - yt + 3);
    g.lineTo(c[0], c[1] - yt + 3);
    g.lineTo(e[0], e[1] - yt + 3);
    g.closePath(); g.fill();
  }

  var STONE_T = '#e6d6b4', STONE_L = '#a8946f', STONE_R = '#c4b18c';

  /* الظل على الأرض */
  var c0 = L(w / 2, h / 2);
  g.fillStyle = 'rgba(18,26,10,.20)';
  g.beginPath();
  g.ellipse(c0[0] + 4, c0[1] + 3, (w + h) * 10.8, (w + h) * 5.4, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = 'rgba(14,20,8,.20)';
  g.beginPath();
  g.ellipse(c0[0], c0[1] + 1, (w + h) * 9.4, (w + h) * 4.6, 0, 0, Math.PI * 2);
  g.fill();

  if (type === 'wall') {
    ao(0.04, 0.04, 0.92, 0.92);
    var f = stoneBox(0.04, 0.04, 0.92, 0.92, 30, STONE_T, STONE_L, STONE_R, 0, 3);
    // حافة السطح
    g.strokeStyle = 'rgba(255,248,224,.35)'; g.lineWidth = 1.4;
    var t1 = L(0.04, 0.04), t2 = L(0.96, 0.04), t3 = L(0.96, 0.96);
    g.beginPath(); g.moveTo(t1[0], t1[1] - 30); g.lineTo(t3[0], t3[1] - 30); g.stroke();
    merlons(0.04, 0.04, 0.92, 0.92, 30, 11, '#efe1c2', '#a8946f', '#c4b18c', 0.24, 0.40);
    // فتحة سهم
    var s1 = L(0.96, 0.42);
    winArch(s1[0], s1[1] - 6, 4, 11, '#20150a');
    // طحلب
    g.fillStyle = 'rgba(74,104,54,.22)';
    g.beginPath(); g.ellipse(f.fL[0][0] + 22, f.fL[0][1] - 2, 14, 4, 0, 0, 6.283); g.fill();
  } else if (type === 'tower') {
    ao(0.1, 0.1, 0.8, 0.8);
    stoneBox(0.12, 0.12, 0.76, 0.76, 56, '#d3c19c', '#937f5f', '#b09c79', 0, 6);
    // شرفة مسننة
    stoneBox(-0.02, -0.02, 1.04, 1.04, 12, '#e8d8b6', '#9a8664', '#bcaa86', 56, 2);
    merlons(-0.02, -0.02, 1.04, 1.04, 68, 10, '#f0e2c4', '#9a8664', '#bcaa86', 0.22, 0.38);
    var fw = L(1.04, 0.52);
    winArch(fw[0], fw[1] - 22, 5, 13, '#1f1409');
    var fw2 = L(1.04, 0.52);
    winArch(fw2[0], fw2[1] - 42, 4.5, 11, '#1f1409');
    flag(0.5, 0.5, 108, '#2f6b3a');
  } else if (type === 'gate') {
    ao(0, 0.04, 2, 0.92);
    stoneBox(0, 0.06, 2, 0.88, 44, '#dccaa6', '#9a8767', '#bcaa86', 0, 4);
    merlons(0, 0.06, 2, 0.88, 44, 10, '#e8d8b6', '#9a8767', '#bcaa86', 0.22, 0.4);
    // بوابة مقوسة
    var gA = L(2, 0.12), gB = L(2, 0.88);
    var gx = (gA[0] + gB[0]) / 2, gy = gA[1] + 2;
    door(gx, gy, 20, 30, '#5b3a1c', '#241708');
    // برج البوابة
    stoneBox(1.6, 0.06, 0.4, 0.88, 58, '#d6c39e', '#8f7b5b', '#b09c79', 0, 5);
    merlons(1.6, 0.06, 0.4, 0.88, 58, 9, '#e4d4b2', '#8f7b5b', '#b09c79', 0.2, 0.3);
    flag(1.8, 0.5, 100, '#7a2f2a');
  } else if (type === 'keep') {
    ao(-0.02, -0.02, 3.04, 3.04);
    stoneBox(-0.02, -0.02, 3.04, 3.04, 22, '#c9b691', '#8a7859', '#a89476', 0, 3);
    stoneBox(0.24, 0.24, 2.52, 2.52, 58, '#e6d6b2', '#9d8a69', '#c0ad8a', 22, 6);
    merlons(0.24, 0.24, 2.52, 2.52, 80, 12, '#f0e2c4', '#9d8a69', '#c0ad8a', 0.24, 0.4);
    stoneBox(0.85, 0.85, 1.3, 1.3, 30, '#ecdcb8', '#a89572', '#cbb896', 80, 2);
    // القبة
    var dc = L(1.5, 1.5);
    var topY = dc[1] - 110;
    g.fillStyle = '#2f6b3a';
    g.beginPath(); g.ellipse(dc[0], topY, 21, 24, 0, Math.PI, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(20,50,26,.45)'; g.lineWidth = 1.2;
    for (var rb = -2; rb <= 2; rb++) {
      g.beginPath();
      g.ellipse(dc[0], topY, 21 * Math.abs(rb) * 0.42 + 2, 24, 0, Math.PI, Math.PI * 2);
      g.stroke();
    }
    g.fillStyle = 'rgba(255,255,255,.20)';
    g.beginPath(); g.ellipse(dc[0] - 7, topY - 10, 6, 7, 0, Math.PI, Math.PI * 2); g.fill();
    g.fillStyle = '#25552e';
    g.beginPath(); g.ellipse(dc[0], topY, 21, 6, 0, 0, Math.PI); g.fill();
    g.strokeStyle = '#e8c552'; g.lineWidth = 2.6;
    g.beginPath(); g.arc(dc[0], topY - 30, 5.5, 0.6, 5.2); g.stroke();
    function minaret(mx, my) {
      stoneBox(mx, my, 0.3, 0.3, 118, '#ecdcb8', '#a08d6c', '#c4b18e', 0, 5);
      var c = L(mx + 0.15, my + 0.15);
      g.fillStyle = '#d8c8a4';
      g.beginPath(); g.ellipse(c[0], c[1] - 96, 5.4, 2.2, 0, 0, 6.283); g.fill();
      g.fillStyle = '#2f6b3a';
      g.beginPath(); g.ellipse(c[0], c[1] - 118, 5.4, 6.6, 0, Math.PI, Math.PI * 2); g.fill();
      g.fillStyle = '#e8c552';
      g.beginPath(); g.arc(c[0], c[1] - 128, 1.7, 0, 6.283); g.fill();
    }
    minaret(0.34, 2.36);
    minaret(2.36, 0.34);
    // نوافذ مقوسة
    var vv = L(3.06, 0.85); winArch(vv[0], vv[1] - 30, 5, 12, '#2a1c10');
    var vv2 = L(3.06, 1.35); winArch(vv2[0], vv2[1] - 30, 5, 12, '#2a1c10');
    var vv3 = L(3.06, 1.85); winArch(vv3[0], vv3[1] - 30, 5, 12, '#2a1c10');
    var vv4 = L(3.06, 2.35); winArch(vv4[0], vv4[1] - 30, 5, 12, '#2a1c10');
    // البوابة الكبيرة
    var kp = L(3.06, 1.6);
    door(kp[0], kp[1] - 22, 26, 34, '#5b3a1c', '#241708');
    flag(0.5, 0.5, 172, '#d8b24a');
  } else if (type === 'house') {
    ao(0.18, 0.18, 1.64, 1.64);
    stoneBox(0.2, 0.2, 1.6, 1.6, 26, '#e6d6b2', '#b3a081', '#cbb996', 0, 3);
    tileRoof(0.02, 0.02, 1.96, 1.96, 26, 36, '#b04c2f', '#8e3a24', '#6a2a18');
    // مدخنة
    var ch = L(1.62, 0.55);
    g.fillStyle = '#8a6a4a';
    g.fillRect(ch[0] - 4, ch[1] - 66, 8, 16);
    g.fillStyle = '#6b503a';
    g.fillRect(ch[0] - 4, ch[1] - 66, 8, 3);
    var dh = L(1.98, 1.1);
    door(dh[0], dh[1] - 4, 15, 20, '#5b3a1c');
    var wh = L(1.98, 0.6);
    winArch(wh[0], wh[1] - 8, 6, 9, '#2a1c10');
  } else if (type === 'farm') {
    var fa = L(0.02, 0.02), fb = L(2.98, 0.02), fc = L(2.98, 1.98), fd = L(0.02, 1.98);
    g.fillStyle = '#8f6c37';
    poly(g, [[fd[0], fd[1]], [fc[0], fc[1]], [fb[0], fb[1]], [fa[0], fa[1]]], '#8f6c37', 'rgba(50,36,18,.35)', 1);
    for (var i = 0; i < 8; i++) {
      var tt = 0.08 + i * 0.36;
      var r1 = L(tt, 0.12), r2 = L(tt, 1.88);
      g.strokeStyle = '#6f5228'; g.lineWidth = 4.2;
      g.beginPath(); g.moveTo(r1[0], r1[1]); g.lineTo(r2[0], r2[1]); g.stroke();
      g.strokeStyle = (i % 2) ? '#8fae42' : '#a9c456'; g.lineWidth = 2.6;
      g.beginPath(); g.moveTo(r1[0], r1[1] - 1); g.lineTo(r2[0], r2[1] - 1); g.stroke();
    }
    g.strokeStyle = '#6b4a24'; g.lineWidth = 1.8;
    var posts = [[0.02, 0.02], [1.5, 0.02], [2.98, 0.02], [2.98, 1.98], [1.5, 1.98], [0.02, 1.98]];
    for (var pi = 0; pi < posts.length; pi++) {
      var pp = L(posts[pi][0], posts[pi][1]);
      g.beginPath(); g.moveTo(pp[0], pp[1]); g.lineTo(pp[0], pp[1] - 13); g.stroke();
    }
    // فزاعة
    var sc = L(2.5, 0.5);
    g.strokeStyle = '#7a5a34'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(sc[0], sc[1]); g.lineTo(sc[0], sc[1] - 22); g.stroke();
    g.beginPath(); g.moveTo(sc[0] - 7, sc[1] - 15); g.lineTo(sc[0] + 7, sc[1] - 15); g.stroke();
    g.fillStyle = '#c8a13f';
    g.beginPath(); g.arc(sc[0], sc[1] - 24, 3.4, 0, 6.283); g.fill();
  } else if (type === 'wood') {
    ao(0.2, 0.2, 1.5, 1.5);
    stoneBox(0.32, 0.32, 1.26, 1.26, 22, '#a9764a', '#7b5330', '#94663c', 0, 3);
    // ألواح الجدران
    clipFace(facePts(0.32, 0.32, 1.26, 1.26, 22, 0, 'L'));
    for (var lp2 = 0; lp2 < 5; lp2++) {
      var q = L(0.32, 0.32 + lp2 * 0.26);
      g.strokeStyle = 'rgba(50,32,16,.30)'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(q[0] - 30, q[1]); g.lineTo(q[0] + 30, q[1] - 14); g.stroke();
    }
    g.restore();
    tileRoof(0.2, 0.2, 1.5, 1.5, 22, 30, '#6b4527', '#553618', '#3f2812');
    // جذوع
    for (var lg = 0; lg < 4; lg++) {
      var lq = L(1.78, 0.45 + lg * 0.26);
      g.fillStyle = '#8a5f36';
      g.beginPath(); g.ellipse(lq[0], lq[1] - 3 - lg * 1.4, 7, 3.4, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#c39b6b';
      g.beginPath(); g.ellipse(lq[0], lq[1] - 3 - lg * 1.4, 3.2, 1.7, 0, 0, Math.PI * 2); g.fill();
    }
  } else if (type === 'quarry') {
    var qa = L(0.02, 0.02), qb = L(1.98, 0.02), qc = L(1.98, 1.98), qd = L(0.02, 1.98);
    poly(g, [[qd[0], qd[1]], [qc[0], qc[1]], [qb[0], qb[1]], [qa[0], qa[1]]], '#8f8678', 'rgba(40,36,30,.4)', 1);
    for (var k2 = 0; k2 < 22; k2++) {
      g.fillStyle = k2 % 2 ? 'rgba(60,56,48,.20)' : 'rgba(214,208,192,.14)';
      g.beginPath();
      g.ellipse(qa[0] + (rnd() - 0.5) * 104, qa[1] + 22 + (rnd() - 0.5) * 42, 3 + rnd() * 6, 2 + rnd() * 2.4, rnd(), 0, 6.283);
      g.fill();
    }
    var wl = L(0.06, 0.06), wr = L(1.94, 0.06);
    var fh = 44;
    poly(g, [[wl[0], wl[1]], [wr[0], wr[1]], [wr[0] + 6, wr[1] + 18], [wl[0] + 6, wl[1] + 18]], 'rgba(30,26,20,.28)', null, 0);
    poly(g, [[wl[0], wl[1] + 2], [wr[0], wr[1] + 2], [wr[0], wr[1] - fh], [wl[0], wl[1] - fh]], '#7e756a', 'rgba(40,34,26,.55)', 1);
    poly(g, [[lerp(wl[0], wr[0], 0.55), lerp(wl[1], wr[1], 0.55) + 2], [wr[0], wr[1] + 2], [wr[0], wr[1] - fh], [lerp(wl[0], wr[0], 0.55), lerp(wl[1], wr[1], 0.55) - fh]], '#8f867a', null, 0);
    poly(g, [[wl[0], wl[1] - fh], [wr[0], wr[1] - fh], [wr[0], wr[1] - fh + 6], [wl[0], wl[1] - fh + 6]], '#a89f8f', 'rgba(40,34,26,.4)', 1);
    for (var st2 = 1; st2 < 5; st2++) {
      var yy2 = wl[1] - 2 - (fh * st2) / 5;
      g.strokeStyle = 'rgba(40,34,26,.50)'; g.lineWidth = 1.4;
      g.beginPath(); g.moveTo(wl[0], yy2); g.lineTo(wr[0], yy2); g.stroke();
      g.strokeStyle = 'rgba(220,212,196,.14)';
      g.beginPath(); g.moveTo(wl[0], yy2 - 1.4); g.lineTo(wr[0], yy2 - 1.4); g.stroke();
    }
    for (var ch2 = 0; ch2 < 18; ch2++) {
      g.strokeStyle = 'rgba(48,42,34,.30)'; g.lineWidth = 1;
      var cxp = wl[0] + rnd() * (wr[0] - wl[0]);
      var cyp = wl[1] - 4 - rnd() * (fh - 8);
      g.beginPath(); g.moveTo(cxp, cyp); g.lineTo(cxp + 4 + rnd() * 3, cyp + 1.5); g.stroke();
    }
    var me = L(1.35, 0.22);
    g.fillStyle = '#241d15';
    g.beginPath();
    g.moveTo(me[0] - 11, me[1] - 2);
    g.lineTo(me[0] - 11, me[1] - 13);
    g.arc(me[0], me[1] - 13, 11, Math.PI, 0);
    g.lineTo(me[0] + 11, me[1] - 2);
    g.closePath(); g.fill();
    g.strokeStyle = '#5b4a34'; g.lineWidth = 2;
    g.beginPath();
    g.moveTo(me[0] - 12, me[1] - 2); g.lineTo(me[0] - 12, me[1] - 13);
    g.moveTo(me[0] + 12, me[1] - 2); g.lineTo(me[0] + 12, me[1] - 13);
    g.moveTo(me[0] - 13, me[1] - 14); g.lineTo(me[0] + 13, me[1] - 14);
    g.stroke();
    stoneBox(0.14, 0.78, 0.58, 0.58, 13, '#d3caba', '#8d8477', '#a89f8f', 0, 2);
    stoneBox(0.76, 0.86, 0.5, 0.5, 12, '#c6bdac', '#877e70', '#a2998a', 0, 2);
    stoneBox(0.36, 0.72, 0.5, 0.5, 12, '#ded5c5', '#948b7e', '#b0a696', 13, 2);
    stoneBox(1.16, 1.05, 0.56, 0.56, 13, '#cbc2b1', '#8d8477', '#a89f8f', 0, 2);
    stoneBox(0.72, 1.18, 0.46, 0.46, 11, '#d8cfbf', '#8d8477', '#a89f8f', 0, 2);
    for (var rb2 = 0; rb2 < 12; rb2++) {
      g.fillStyle = rb2 % 2 ? '#7d7468' : '#948b7e';
      g.beginPath();
      g.ellipse(qd[0] + 16 + rnd() * 46, qd[1] - 6 + rnd() * 18, 2 + rnd() * 2.6, 1.6 + rnd() * 1.6, rnd(), 0, 6.283);
      g.fill();
    }
    var rp1 = L(0.28, 1.72), rp2 = L(1.05, 1.05);
    g.strokeStyle = '#7a5a34'; g.lineWidth = 5;
    g.beginPath(); g.moveTo(rp1[0], rp1[1] - 2); g.lineTo(rp2[0], rp2[1] - 16); g.stroke();
    g.strokeStyle = '#8f6b3f'; g.lineWidth = 1.4;
    for (var rl = 1; rl < 5; rl++) {
      var fx2 = lerp(rp1[0], rp2[0], rl / 5), fy2 = lerp(rp1[1] - 2, rp2[1] - 16, rl / 5);
      g.beginPath(); g.moveTo(fx2 - 4, fy2 + 1); g.lineTo(fx2 + 4, fy2 - 1); g.stroke();
    }
    var cp = L(1.7, 1.68);
    g.strokeStyle = '#5a4632'; g.lineWidth = 2.6;
    g.beginPath(); g.moveTo(cp[0], cp[1]); g.lineTo(cp[0], cp[1] - 32); g.lineTo(cp[0] + 16, cp[1] - 32); g.stroke();
    g.strokeStyle = 'rgba(40,30,20,.8)'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(cp[0] + 16, cp[1] - 32); g.lineTo(cp[0] + 16, cp[1] - 19); g.stroke();
    g.fillStyle = '#8d8477';
    g.fillRect(cp[0] + 13, cp[1] - 19, 6, 5);
    g.strokeStyle = 'rgba(60,44,26,.6)'; g.lineWidth = 1.4;
    g.beginPath(); g.moveTo(cp[0] - 5, cp[1]); g.lineTo(cp[0] + 5, cp[1] - 26); g.stroke();
  } else if (type === 'market') {
    ao(0.22, 0.22, 1.56, 1.56);
    stoneBox(0.26, 0.26, 1.48, 1.48, 18, '#ddcba6', '#a08d6b', '#c2ae8b', 0, 2);
    // بضاعة
    var gd = L(0.62, 0.62);
    for (var gi = 0; gi < 5; gi++) {
      g.fillStyle = ['#c14b3a', '#d9a53c', '#7fa63c'][gi % 3];
      g.beginPath(); g.arc(gd[0] - 12 + gi * 6, gd[1] - 12 - (gi % 2) * 3, 2.6, 0, 6.283); g.fill();
    }
    // مظلة مخططة
    var m1 = L(0.1, 0.1), m2 = L(1.9, 0.1), m3 = L(1.9, 1.9), m4 = L(0.1, 1.9);
    var stripes = 7;
    for (var s = 0; s < stripes; s++) {
      var t0 = s / stripes, t1 = (s + 1) / stripes;
      var p1 = [lerp(m1[0], m2[0], t0), lerp(m1[1], m2[1], t0)];
      var p2 = [lerp(m1[0], m2[0], t1), lerp(m1[1], m2[1], t1)];
      var p3 = [lerp(m4[0], m3[0], t1), lerp(m4[1], m3[1], t1)];
      var p4 = [lerp(m4[0], m3[0], t0), lerp(m4[1], m3[1], t0)];
      poly(g, [[p1[0], p1[1] - 48], [p2[0], p2[1] - 48], [p3[0], p3[1] - 34], [p4[0], p4[1] - 34]], (s % 2) ? '#c14b3a' : '#efe2c4', 'rgba(60,40,20,.18)', 0.6);
    }
    g.strokeStyle = '#6b4a24'; g.lineWidth = 1.6;
    var legs = [[0.1, 0.1], [1.9, 0.1], [1.9, 1.9], [0.1, 1.9]];
    for (var li = 0; li < legs.length; li++) {
      var lq2 = L(legs[li][0], legs[li][1]);
      g.beginPath(); g.moveTo(lq2[0], lq2[1]); g.lineTo(lq2[0], lq2[1] - 42); g.stroke();
    }
  } else if (type === 'barracks') {
    ao(0.1, 0.1, 1.8, 1.8);
    stoneBox(0.14, 0.14, 1.72, 1.72, 36, '#cebc9c', '#8d7b5c', '#ac9a7e', 0, 4);
    tileRoof(0.02, 0.02, 1.96, 1.96, 36, 34, '#6a563c', '#54432d', '#3b2e1e');
    flag(0.34, 0.34, 100, '#7a2f2a');
    flag(1.66, 0.34, 96, '#7a2f2a');
    var bd = L(2, 1.0);
    door(bd[0], bd[1] - 4, 20, 26, '#5b3a1c');
    // رف أسلحة
    var wr = L(2, 0.35);
    g.strokeStyle = '#7a5a34'; g.lineWidth = 1.6;
    g.beginPath(); g.moveTo(wr[0] - 8, wr[1] - 14); g.lineTo(wr[0] + 8, wr[1] - 14); g.stroke();
    for (var wi = 0; wi < 4; wi++) {
      g.strokeStyle = '#8f8f92'; g.lineWidth = 1.2;
      g.beginPath(); g.moveTo(wr[0] - 6 + wi * 4, wr[1] - 14); g.lineTo(wr[0] - 6 + wi * 4, wr[1] - 30); g.stroke();
    }
  }

  return { c: cv2, ox: ox, oy: oy };
};
/* ==========================================================================
   العساكر والشجر والحجر — رسم جديد بنفس المساحات
   ========================================================================== */

/* ------------------------------- الشجر -------------------------------- */
buildTreeSprites = function () {
  treeSprites.length = 0;
  var kinds = [
    { h: 30, r: 12, c1: '#2e6b34', c2: '#3d8040', c3: '#245c2a', trunk: '#4a3320' },
    { h: 36, r: 10, c1: '#356f2f', c2: '#488a3c', c3: '#27592a', trunk: '#41301c' },
    { h: 26, r: 14, c1: '#2b6031', c2: '#3a7838', c3: '#204f26', trunk: '#523a24' },
    { h: 40, r: 9, c1: '#2f6a3a', c2: '#3f8046', c3: '#22532b', trunk: '#463320' },
    { h: 32, r: 11, c1: '#386f2b', c2: '#4d8a36', c3: '#2a5622', trunk: '#4e3721' }
  ];
  for (var v = 0; v < kinds.length; v++) {
    var k = kinds[v];
    var c = document.createElement('canvas');
    c.width = 46; c.height = 58;
    var g = c.getContext('2d');
    // ظل
    g.fillStyle = 'rgba(12,22,8,.26)';
    g.beginPath(); g.ellipse(23, 52, 13, 5, 0, 0, 6.283); g.fill();
    // جذع
    g.strokeStyle = k.trunk; g.lineWidth = 4.2; g.lineCap = 'round';
    g.beginPath(); g.moveTo(23, 53); g.lineTo(23, 53 - k.h * 0.55); g.stroke();
    g.strokeStyle = sh(k.trunk, 0.7); g.lineWidth = 1.6;
    g.beginPath(); g.moveTo(23, 50); g.lineTo(23, 53 - k.h * 0.5); g.stroke();
    // فروع
    g.strokeStyle = k.trunk; g.lineWidth = 2.2;
    g.beginPath();
    g.moveTo(23, 53 - k.h * 0.42); g.lineTo(17, 53 - k.h * 0.62);
    g.moveTo(23, 53 - k.h * 0.5); g.lineTo(29, 53 - k.h * 0.68);
    g.stroke();
    // طبقات الورق
    var cy = 53 - k.h * 0.72;
    g.fillStyle = k.c3;
    g.beginPath(); g.ellipse(23, cy + 5, k.r, k.r * 0.82, 0, 0, 6.283); g.fill();
    g.fillStyle = k.c1;
    g.beginPath(); g.ellipse(23, cy, k.r, k.r * 0.86, 0, 0, 6.283); g.fill();
    g.beginPath(); g.ellipse(23 - k.r * 0.42, cy - k.r * 0.3, k.r * 0.62, k.r * 0.58, 0, 0, 6.283); g.fill();
    g.fillStyle = k.c2;
    g.beginPath(); g.ellipse(23 + k.r * 0.34, cy - k.r * 0.22, k.r * 0.56, k.r * 0.5, 0, 0, 6.283); g.fill();
    g.beginPath(); g.ellipse(23 - k.r * 0.1, cy - k.r * 0.6, k.r * 0.5, k.r * 0.44, 0, 0, 6.283); g.fill();
    // إضاءة
    g.fillStyle = 'rgba(178,220,132,.28)';
    g.beginPath(); g.ellipse(23 - k.r * 0.34, cy - k.r * 0.56, k.r * 0.34, k.r * 0.26, -0.4, 0, 6.283); g.fill();
    // ظل داخلي
    g.fillStyle = 'rgba(14,32,14,.22)';
    g.beginPath(); g.ellipse(23 + k.r * 0.3, cy + k.r * 0.5, k.r * 0.5, k.r * 0.3, 0, 0, 6.283); g.fill();
    treeSprites.push(c);
  }
};

/* ------------------------------- الصخر -------------------------------- */
buildRockSprites = function () {
  rockSprites.length = 0;
  for (var v = 0; v < 4; v++) {
    var c = document.createElement('canvas');
    c.width = 44; c.height = 44;
    var g = c.getContext('2d');
    var hgt = 13 + v * 3;
    g.fillStyle = 'rgba(12,16,10,.28)';
    g.beginPath(); g.ellipse(22, 37, 15, 5.4, 0, 0, 6.283); g.fill();
    // قاعدة
    poly(g, [[7, 38], [12, 38 - hgt * 0.5], [22, 38 - hgt], [33, 38 - hgt * 0.6], [37, 38]], '#6d655a', null, 0);
    // وجه مضيء
    poly(g, [[22, 38 - hgt], [33, 38 - hgt * 0.6], [37, 38], [26, 38]], '#8f8679', null, 0);
    poly(g, [[22, 38 - hgt], [33, 38 - hgt * 0.6], [30, 38 - hgt * 0.45], [22, 38 - hgt * 0.55]], '#a29889', null, 0);
    // وجه مظلل
    poly(g, [[7, 38], [12, 38 - hgt * 0.5], [22, 38 - hgt], [22, 38 - hgt * 0.55], [15, 38 - hgt * 0.3], [7, 38]], '#5b544a', null, 0);
    // شقوق
    g.strokeStyle = 'rgba(40,36,30,.45)'; g.lineWidth = 1;
    g.beginPath();
    g.moveTo(22, 38 - hgt * 0.9); g.lineTo(20, 38 - hgt * 0.45); g.lineTo(24, 38 - hgt * 0.2);
    g.stroke();
    g.fillStyle = 'rgba(150,180,110,.16)';
    g.beginPath(); g.ellipse(15, 36, 5, 2, 0, 0, 6.283); g.fill();
    rockSprites.push(c);
  }
};

/* ------------------------------ العساكر ------------------------------- */
function unitShadow(sx, sy, r) {
  ctx.fillStyle = 'rgba(10,16,6,.24)';
  ctx.beginPath(); ctx.ellipse(sx + 1, sy + 1.5, r, r * 0.44, 0, 0, 6.283); ctx.fill();
  ctx.fillStyle = 'rgba(8,12,5,.18)';
  ctx.beginPath(); ctx.ellipse(sx, sy + 0.5, r * 0.7, r * 0.3, 0, 0, 6.283); ctx.fill();
}

/* فارس على حصان */
function drawMounted(u, sx, sy, dir, moving, swing, isE) {
  var walk = moving ? Math.sin(u.anim * 2.4) : 0;
  var coat = isE ? '#e8e2d6' : (u.kind === 'saladin' ? '#f2ead6' : '#4a6b3f');
  var horse = isE ? '#cfc7ba' : '#6b4a2e';
  var mane = isE ? '#a89f92' : '#3f2a17';
  var y = sy - Math.abs(walk) * 1.2;
  // أرجل الحصان
  ctx.strokeStyle = sh(horse, 0.75); ctx.lineWidth = 3; ctx.lineCap = 'round';
  var l1 = walk * 3.4, l2 = -walk * 3.4;
  ctx.beginPath();
  ctx.moveTo(sx - 9, y - 12); ctx.lineTo(sx - 9 + l1, y - 1);
  ctx.moveTo(sx - 3, y - 12); ctx.lineTo(sx - 3 + l2, y - 1);
  ctx.moveTo(sx + 6, y - 12); ctx.lineTo(sx + 6 - l1, y - 1);
  ctx.moveTo(sx + 11, y - 12); ctx.lineTo(sx + 11 - l2, y - 1);
  ctx.stroke();
  // جسم الحصان
  ctx.fillStyle = horse;
  ctx.beginPath(); ctx.ellipse(sx + 1, y - 15, 15, 8, 0, 0, 6.283); ctx.fill();
  ctx.fillStyle = sh(horse, 1.12);
  ctx.beginPath(); ctx.ellipse(sx + 1, y - 17.5, 12, 5, 0, 0, 6.283); ctx.fill();
  // رقبة ورأس
  ctx.fillStyle = horse;
  ctx.beginPath();
  ctx.moveTo(sx + dir * 10, y - 20);
  ctx.lineTo(sx + dir * 16, y - 30);
  ctx.lineTo(sx + dir * 20, y - 29);
  ctx.lineTo(sx + dir * 14, y - 16);
  ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.ellipse(sx + dir * 19, y - 31, 5.4, 3.6, dir * 0.35, 0, 6.283); ctx.fill();
  // عُرف
  ctx.strokeStyle = mane; ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(sx + dir * 9, y - 21); ctx.lineTo(sx + dir * 15, y - 31); ctx.stroke();
  // ذيل
  ctx.strokeStyle = mane; ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(sx - 14, y - 18); ctx.quadraticCurveTo(sx - 19, y - 14, sx - 17, y - 7); ctx.stroke();
  // سرج
  ctx.fillStyle = isE ? '#7a2f2a' : '#2f5c33';
  ctx.beginPath(); ctx.ellipse(sx, y - 22, 7.5, 4, 0, 0, 6.283); ctx.fill();
  ctx.fillStyle = '#d8b24a';
  ctx.fillRect(sx - 7, y - 23.5, 14, 1.6);
  // الفارس: ساق
  ctx.strokeStyle = '#3a2a18'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(sx - 1, y - 24); ctx.lineTo(sx - 4 + dir * 2, y - 15); ctx.stroke();
  // جسم
  ctx.fillStyle = coat;
  ctx.beginPath();
  ctx.moveTo(sx - 5, y - 24); ctx.lineTo(sx + 5, y - 24);
  ctx.lineTo(sx + 4, y - 35); ctx.lineTo(sx - 4, y - 35);
  ctx.closePath(); ctx.fill();
  if (isE) {
    ctx.fillStyle = '#b32b22';
    ctx.fillRect(sx - 1.2, y - 34, 2.4, 9);
    ctx.fillRect(sx - 3.6, y - 31, 7.2, 2.2);
  } else if (u.kind === 'saladin') {
    ctx.fillStyle = '#c9a24a';
    ctx.fillRect(sx - 5, y - 26, 10, 1.8);
    ctx.fillStyle = '#2f6b3a';
    ctx.fillRect(sx - 5, y - 33, 10, 2);
  } else {
    ctx.fillStyle = '#2f5c33';
    ctx.fillRect(sx - 5, y - 27, 10, 2);
  }
  // درع
  ctx.fillStyle = isE ? '#ece6da' : '#5c8a4a';
  ctx.beginPath(); ctx.ellipse(sx - dir * 5, y - 29, 4.6, 5.6, 0, 0, 6.283); ctx.fill();
  ctx.strokeStyle = isE ? '#b32b22' : '#c9a24a'; ctx.lineWidth = 1.4;
  if (isE) {
    ctx.beginPath();
    ctx.moveTo(sx - dir * 5 - 2.6, y - 29); ctx.lineTo(sx - dir * 5 + 2.6, y - 29);
    ctx.moveTo(sx - dir * 5, y - 31.6); ctx.lineTo(sx - dir * 5, y - 26.4);
    ctx.stroke();
  } else {
    ctx.beginPath(); ctx.arc(sx - dir * 5, y - 29, 2.6, 0.6, 5.4); ctx.stroke();
  }
  // رأس وخوذة
  ctx.fillStyle = '#c9976a';
  ctx.beginPath(); ctx.arc(sx, y - 38, 3.6, 0, 6.283); ctx.fill();
  if (isE) {
    ctx.fillStyle = '#b9c0c6';
    ctx.beginPath(); ctx.arc(sx, y - 39, 4.2, Math.PI, 0); ctx.fill();
    ctx.fillStyle = '#8d949a';
    ctx.fillRect(sx - 4.2, y - 39.4, 8.4, 2);
    ctx.fillStyle = '#2a2a2a';
    ctx.fillRect(sx - 2.6, y - 37.4, 5.2, 1.4);
    ctx.fillStyle = '#b32b22';
    ctx.beginPath(); ctx.ellipse(sx - 1, y - 43.6, 2.6, 1.6, 0.3, 0, 6.283); ctx.fill();
  } else if (u.kind === 'saladin') {
    ctx.fillStyle = '#2f6b3a';
    ctx.beginPath(); ctx.arc(sx, y - 39.4, 4.4, Math.PI, 0); ctx.fill();
    ctx.fillStyle = '#d8b24a';
    ctx.beginPath(); ctx.arc(sx, y - 40, 1.4, 0, 6.283); ctx.fill();
    ctx.fillStyle = 'rgba(242,234,214,.85)';
    ctx.beginPath();
    ctx.moveTo(sx - 5, y - 24); ctx.lineTo(sx - 9, y - 8); ctx.lineTo(sx - 2, y - 12);
    ctx.closePath(); ctx.fill();
  } else {
    ctx.fillStyle = '#9aa3a8';
    ctx.beginPath(); ctx.arc(sx, y - 39, 4.2, Math.PI, 0); ctx.fill();
    ctx.fillStyle = '#7d868c';
    ctx.fillRect(sx - 4.2, y - 39, 8.4, 1.6);
  }
  // سلاح
  if (isE && u.kind === 'knight') {
    ctx.strokeStyle = '#6b4a2a'; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(sx + dir * 9, y - 16); ctx.lineTo(sx + dir * 24 + swing * dir * 6, y - 34 + swing * 8);
    ctx.stroke();
    ctx.fillStyle = '#c9ced2';
    ctx.beginPath();
    var tx = sx + dir * 24 + swing * dir * 6, ty = y - 34 + swing * 8;
    ctx.moveTo(tx, ty); ctx.lineTo(tx + dir * 6, ty - 4); ctx.lineTo(tx + dir * 2, ty + 3);
    ctx.closePath(); ctx.fill();
  } else {
    ctx.strokeStyle = '#c9ced2'; ctx.lineWidth = 2.2;
    ctx.beginPath();
    var swx = swing * dir * 8;
    ctx.moveTo(sx + dir * 5, y - 26);
    ctx.lineTo(sx + dir * (10 + swing * 6), y - 38 + swing * 9);
    ctx.stroke();
    ctx.fillStyle = '#e3b24a';
    ctx.fillRect(sx + dir * 4, y - 27, 4, 1.6);
  }
}

/* عسكري ماشي */
function drawFoot(u, sx, sy, dir, moving, swing, isE) {
  var walk = moving ? Math.sin(u.anim * 2.4) : 0;
  var y = sy - Math.abs(walk) * 1.1;
  var tunic = isE ? '#e8e2d6' : (u.kind === 'saladin' ? '#f4eedd' : (u.kind === 'archer' ? '#3d6b46' : '#437a4a'));
  var tunicD = isE ? '#cfc8bb' : (u.kind === 'saladin' ? '#ded5c0' : '#315c37');
  var skin = '#c9976a';
  // أرجل
  ctx.strokeStyle = isE ? '#6b6357' : '#3a3326'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(sx - 2.4, y - 9); ctx.lineTo(sx - 2.4 + walk * 3.4, y - 1);
  ctx.moveTo(sx + 2.4, y - 9); ctx.lineTo(sx + 2.4 - walk * 3.4, y - 1);
  ctx.stroke();
  // خف
  ctx.strokeStyle = '#2a2118'; ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(sx - 2.4 + walk * 3.4, y - 1.4); ctx.lineTo(sx - 2.4 + walk * 3.4 + dir * 2.2, y - 0.6);
  ctx.moveTo(sx + 2.4 - walk * 3.4, y - 1.4); ctx.lineTo(sx + 2.4 - walk * 3.4 + dir * 2.2, y - 0.6);
  ctx.stroke();
  // جسم (تونيك)
  ctx.fillStyle = tunic;
  ctx.beginPath();
  ctx.moveTo(sx - 5.2, y - 9.5);
  ctx.lineTo(sx + 5.2, y - 9.5);
  ctx.lineTo(sx + 4.4, y - 21);
  ctx.lineTo(sx - 4.4, y - 21);
  ctx.closePath(); ctx.fill();
  // ثنيات
  ctx.fillStyle = tunicD;
  ctx.beginPath();
  ctx.moveTo(sx - 1.2, y - 20); ctx.lineTo(sx - 0.2, y - 10); ctx.lineTo(sx - 3.4, y - 10);
  ctx.closePath(); ctx.fill();
  // حزام
  ctx.fillStyle = isE ? '#6b4a2a' : '#5b3a1c';
  ctx.fillRect(sx - 5, y - 13.4, 10, 2);
  ctx.fillStyle = '#c9a24a';
  ctx.fillRect(sx - 1.2, y - 13.4, 2.4, 2);
  // صليب أحمر على الصداري
  if (isE) {
    ctx.fillStyle = '#b32b22';
    ctx.fillRect(sx - 1.2, y - 20.4, 2.4, 7);
    ctx.fillRect(sx - 3.8, y - 18.4, 7.6, 2.2);
  } else if (u.kind === 'saladin') {
    ctx.fillStyle = '#c9a24a';
    ctx.fillRect(sx - 4.6, y - 20.4, 9.2, 1.6);
  }
  // درع
  if (u.kind !== 'archer') {
    ctx.fillStyle = isE ? '#f0eae0' : '#5f8f4c';
    ctx.beginPath();
    ctx.moveTo(sx - dir * 5.4, y - 19.5);
    ctx.lineTo(sx - dir * 9.6, y - 18);
    ctx.lineTo(sx - dir * 9.6, y - 11);
    ctx.lineTo(sx - dir * 5.4, y - 10);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = isE ? '#b32b22' : '#c9a24a'; ctx.lineWidth = 1.2;
    if (isE) {
      ctx.beginPath();
      ctx.moveTo(sx - dir * 8.6, y - 17.6); ctx.lineTo(sx - dir * 6.4, y - 11.4);
      ctx.moveTo(sx - dir * 6.4, y - 17.6); ctx.lineTo(sx - dir * 8.6, y - 11.4);
      ctx.stroke();
    } else {
      ctx.beginPath(); ctx.arc(sx - dir * 7.5, y - 14.6, 2.2, 0.8, 5.4); ctx.stroke();
    }
  }
  // ذراع السلاح
  ctx.strokeStyle = tunic; ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(sx + dir * 3.6, y - 19);
  ctx.lineTo(sx + dir * (6 + swing * 3), y - (12 + swing * 6));
  ctx.stroke();
  // رأس
  ctx.fillStyle = skin;
  ctx.beginPath(); ctx.arc(sx, y - 24, 3.9, 0, 6.283); ctx.fill();
  ctx.fillStyle = 'rgba(90,60,34,.5)';
  ctx.fillRect(sx - 1.6 + dir * 1.2, y - 24.4, 1.4, 1.2);
  // خوذة/قلنسوة
  if (isE) {
    ctx.fillStyle = '#b9c0c6';
    ctx.beginPath(); ctx.arc(sx, y - 25, 4.4, Math.PI, 0); ctx.fill();
    ctx.fillStyle = '#8d949a';
    ctx.fillRect(sx - 4.4, y - 25.4, 8.8, 2);
    ctx.fillStyle = '#2b2b2b';
    ctx.fillRect(sx - 2.8, y - 23.6, 5.6, 1.2);
  } else if (u.kind === 'saladin') {
    ctx.fillStyle = '#2f6b3a';
    ctx.beginPath(); ctx.arc(sx, y - 25.4, 4.6, Math.PI, 0); ctx.fill();
    ctx.fillStyle = '#2f6b3a';
    ctx.fillRect(sx - 4.6, y - 25.4, 9.2, 1.6);
    ctx.fillStyle = '#d8b24a';
    ctx.beginPath(); ctx.arc(sx, y - 26.6, 1.5, 0, 6.283); ctx.fill();
  } else if (u.kind === 'archer') {
    ctx.fillStyle = '#6b5a3c';
    ctx.beginPath(); ctx.arc(sx, y - 25, 4.2, Math.PI, 0); ctx.fill();
    ctx.fillStyle = '#8a7448';
    ctx.beginPath(); ctx.ellipse(sx + dir * 3, y - 24.4, 2.4, 1.2, 0, 0, 6.283); ctx.fill();
  } else {
    ctx.fillStyle = '#9aa3a8';
    ctx.beginPath(); ctx.arc(sx, y - 25, 4.2, Math.PI, 0); ctx.fill();
    ctx.fillStyle = '#7d868c';
    ctx.fillRect(sx - 4.2, y - 25, 8.4, 1.4);
  }
  // سلاح
  if (u.kind === 'archer' || (isE && u.kind === 'cross')) {
    ctx.strokeStyle = '#8a6a3a'; ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(sx + dir * 7, y - 15, 6, -1.15, 1.15);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(245,240,220,.8)'; ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(sx + dir * 9.6, y - 20.4); ctx.lineTo(sx + dir * 9.6, y - 9.6);
    ctx.stroke();
    if (isE) {
      ctx.strokeStyle = '#6b4a2a'; ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(sx + dir * 7, y - 21); ctx.lineTo(sx + dir * 7, y - 9);
      ctx.stroke();
    }
  } else if (u.kind === 'saladin') {
    ctx.strokeStyle = '#dfe4e8'; ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(sx + dir * 5, y - 13);
    ctx.lineTo(sx + dir * (8 + swing * 4), y - (24 - swing * 4));
    ctx.stroke();
    ctx.fillStyle = '#d8b24a';
    ctx.fillRect(sx + dir * 4, y - 14.4, 4.4, 1.6);
  } else {
    ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(sx + dir * 6, y - 8);
    ctx.lineTo(sx + dir * (8 + swing * 5), y - (24 - swing * 3));
    ctx.stroke();
    ctx.fillStyle = '#cfd4d8';
    ctx.beginPath();
    var tipx = sx + dir * (8 + swing * 5), tipy = y - (24 - swing * 3);
    ctx.moveTo(tipx, tipy);
    ctx.lineTo(tipx + dir * 2.6, tipy - 3.4);
    ctx.lineTo(tipx + dir * 3.2, tipy + 1);
    ctx.closePath(); ctx.fill();
  }
}

drawUnit = function (u) {
  var sx = isoX(u.x, u.y), sy = isoY(u.x, u.y);
  var isE = u.side === 'e';
  var D = u.def || {};
  var moving = u.anim > 0;
  var cdMax = D.cd || 1;
  var ph = 1 - clamp((u.cd || 0) / cdMax, 0, 1);
  var swing = Math.max(0, 1 - ph * 3.4);
  var dir = u.dir >= 0 ? 1 : -1;
  var hurt = u.hurt > 0;

  if (u.kind === 'catapult' || u.kind === 'treb') {
    ctx.save();
    ctx.translate(sx, sy); ctx.scale(1.18, 1.18); ctx.translate(-sx, -sy);
    drawSiegeEngine(u, sx, sy, sy, isE);
    ctx.restore();
    if (u.hp < u.maxHp) drawUnitHp(u, sx, sy);
    return;
  }

  unitShadow(sx, sy, (u.kind === 'horse' || u.kind === 'knight') ? 13 : 8);
  if (u.sel) {
    var pl = 0.6 + 0.4 * Math.sin(perfNow * 0.008);
    ctx.strokeStyle = 'rgba(246,212,137,' + pl.toFixed(2) + ')';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(sx, sy + 1, 13, 6, 0, 0, 6.283); ctx.stroke();
  }

  ctx.save();
  ctx.translate(sx, sy);
  ctx.scale(1.16, 1.16);
  ctx.translate(-sx, -sy);
  if (hurt) ctx.globalAlpha = 0.88;
  if (u.kind === 'horse' || u.kind === 'knight') drawMounted(u, sx, sy, dir, moving, swing, isE);
  else drawFoot(u, sx, sy, dir, moving, swing, isE);
  ctx.globalAlpha = 1;
  if (hurt) {
    ctx.fillStyle = 'rgba(255,120,90,.35)';
    ctx.beginPath(); ctx.arc(sx, sy - 16, 7, 0, 6.283); ctx.fill();
  }
  ctx.restore();

  if (u.hp < u.maxHp) drawUnitHp(u, sx, sy);
};

function drawUnitHp(u, sx, sy) {
  var w = 16, r = u.hp / u.maxHp;
  var oy = (u.kind === 'horse' || u.kind === 'knight') ? 48 : 34;
  ctx.fillStyle = 'rgba(0,0,0,.55)';
  ctx.fillRect(sx - w / 2 - 1, sy - oy, w + 2, 3.5);
  ctx.fillStyle = r > 0.5 ? '#6fbf5a' : (r > 0.25 ? '#e3b24a' : '#d2553f');
  ctx.fillRect(sx - w / 2, sy - oy + 0.5, w * r, 2.5);
}
/* ==========================================================================
   سد فجوات اللعب: إصلاح، دخل مبكر، تحديد بالسحب، رجوع الجيش، خريطة مصغرة
   ========================================================================== */

/* ------------------------------ 1) الإصلاح ----------------------------- */
function repairSelected() {
  var b = G && G.selected;
  if (!b || G.buildings.indexOf(b) < 0) { toast('المس مبنى الأول عشان تصلحه'); return; }
  if (b.hp >= b.maxHp - 0.5) { toast('المبنى سليم مش محتاج إصلاح'); return; }
  var need = b.maxHp - b.hp;
  var cost = { wood: Math.ceil(need * 0.045), stone: Math.ceil(need * 0.085) };
  if (!canAfford(cost)) { toast('محتاج ' + ar(cost.wood) + ' خشب و' + ar(cost.stone) + ' حجر للإصلاح'); return; }
  pay(cost);
  b.repTarget = Math.min(b.maxHp, b.hp + b.maxHp * 0.45);
  b.rep = 1.1; b.repDur = 1.1;
  toast('النجّارين بيصلّحوا ' + BUILD[b.type].name);
  SND.build();
  var cx = b.x + b.w / 2, cy = b.y + b.h / 2;
  for (var i = 0; i < 4; i++) fxSpark(cx, cy, 6 + i * 3, 4);
}

function updateRepairs(dt) {
  for (var i = 0; i < G.buildings.length; i++) {
    var b = G.buildings[i];
    if (!b.rep || b.rep <= 0) continue;
    b.rep -= dt;
    var k = clamp(1 - b.rep / b.repDur, 0, 1);
    b.hp = lerp(b.repStartHp === undefined ? b.hp : b.repStartHp, b.repTarget, k);
    if (b.repStartHp === undefined) b.repStartHp = b.hp;
    if (b.rep <= 0) { b.hp = b.repTarget; b.rep = 0; b.repStartHp = undefined; b.repTarget = 0; }
    if (Math.random() < dt * 6) {
      fxSpark(b.x + b.w / 2, b.y + b.h / 2, 6, 2);
    }
  }
}

function syncRepairBtn() {
  var btn = document.getElementById('btn-repair');
  if (!btn) return;
  var b = G && G.selected;
  var show = !!(b && G.buildings.indexOf(b) >= 0 && b.hp < b.maxHp - 0.5);
  btn.classList.toggle('hidden', !show);
  if (show) {
    var need = b.maxHp - b.hp;
    var lbl = document.getElementById('repair-label');
    if (lbl) lbl.textContent = 'إصلاح (' + ar(Math.ceil(need * 0.045)) + ' خشب · ' + ar(Math.ceil(need * 0.085)) + ' حجر)';
  }
}

/* --------------------------- 2) تحديد بالسحب --------------------------- */
function selectBox(x0, y0, x1, y1) {
  var a = screenToWorld(Math.min(x0, x1), Math.min(y0, y1));
  var b = screenToWorld(Math.max(x0, x1), Math.max(y0, y1));
  var p0 = pickTile(a.x, a.y); var ax0 = p0.x, ay0 = p0.y;
  var p1 = pickTile(b.x, b.y); var ax1 = p1.x, ay1 = p1.y;
  var minx = Math.min(ax0, ax1) - 0.5, maxx = Math.max(ax0, ax1) + 1.5;
  var miny = Math.min(ay0, ay1) - 0.5, maxy = Math.max(ay0, ay1) + 1.5;
  var n = 0;
  for (var i = 0; i < G.units.length; i++) {
    var u = G.units[i];
    if (u.x >= minx && u.x <= maxx && u.y >= miny && u.y <= maxy) {
      if (!u.sel) { u.sel = true; G.sel.push(u); }
      n++;
    }
  }
  syncSelbar();
  if (n) toast('اتحدد ' + ar(G.sel.length) + ' مقاتل');
}

function drawSelectBox() {
  if (!drag.active || !drag.selBox || !drag.moved) return;
  var p = pointers[drag.id];
  if (!p) return;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  var x = Math.min(drag.bx, p.x), y = Math.min(drag.by, p.y);
  var w = Math.abs(p.x - drag.bx), h = Math.abs(p.y - drag.by);
  ctx.fillStyle = 'rgba(246,212,137,.14)';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = 'rgba(246,212,137,.85)';
  ctx.lineWidth = 1.6;
  ctx.strokeRect(x, y, w, h);
  ctx.setTransform(zoom * DPR, 0, 0, zoom * DPR, -camX * zoom * DPR + shakeX, -camY * zoom * DPR + shakeY);
}

/* --------------------------- 3) رجوع الجيش ----------------------------- */
function armyAutoReturn() {
  if (!G || !G.units.length) return;
  var k = G.keep;
  var inside = 0, outside = 0;
  for (var i = 0; i < G.units.length; i++) {
    var u = G.units[i];
    var d = Math.sqrt(dist2(u.x, u.y, k.x + k.w / 2, k.y + k.h / 2));
    if (d < 4.2) inside++; else outside++;
  }
  if (!outside) return;
  orderReturnHome();
  toast('المعركة خلصت — الجيش راجع للحصن');
}

function checkAutoReturn(dt) {
  if (!G || !G.started || G.over) return;
  if (G.waveActive || G.enemies.length) { arIdle = 0; return; }
  arIdle += dt;
  if (arIdle < 3.5) return;
  arIdle = 0;
  var k = G.keep;
  var out = 0;
  for (var i = 0; i < G.units.length; i++) {
    var u = G.units[i];
    if (Math.sqrt(dist2(u.x, u.y, k.x + k.w / 2, k.y + k.h / 2)) > 4.5) out++;
  }
  if (out > 0) armyAutoReturn();
}
var arIdle = 0;

/* --------------------------- 4) الخريطة المصغرة ------------------------ */
var mmCv = null, mmCtx = null, mmT = 0, mmBase = null, mmSize = 108;

function mmBake() {
  mmBase = document.createElement('canvas');
  mmBase.width = MAP; mmBase.height = MAP;
  var g = mmBase.getContext('2d');
  for (var y = 0; y < MAP; y++) {
    for (var x = 0; x < MAP; x++) {
      var t = terrain[idx(x, y)];
      g.fillStyle = t === T_WATER ? '#2a5f74' : t === T_SAND ? '#c2a670' : t === T_ROCK ? '#7a7266' : t === T_TREE ? '#33632c' : '#4b7a34';
      g.fillRect(x, y, 1, 1);
    }
  }
}

function mmInit() {
  mmCv = document.getElementById('minimap');
  if (!mmCv) return;
  mmCv.width = mmSize * 2; mmCv.height = mmSize * 2;
  mmCtx = mmCv.getContext('2d');
  mmCv.addEventListener('pointerdown', function (e) {
    e.preventDefault();
    e.stopPropagation();
    var r = mmCv.getBoundingClientRect();
    var tx = ((e.clientX - r.left) / r.width) * MAP;
    var ty = ((e.clientY - r.top) / r.height) * MAP;
    centerOn(clamp(tx, 0.5, MAP - 0.5), clamp(ty, 0.5, MAP - 0.5));
  }, { passive: false });
  mmBake();
}

function mmDraw(dt) {
  if (!mmCtx) return;
  mmT += dt;
  if (mmT < 0.10) return;
  mmT = 0;
  var S = mmSize, k = S / MAP;
  mmCtx.setTransform(2, 0, 0, 2, 0, 0);
  mmCtx.clearRect(0, 0, S, S);
  if (!mmBase) mmBake();
  mmCtx.imageSmoothingEnabled = false;
  mmCtx.drawImage(mmBase, 0, 0, MAP, MAP, 0, 0, S, S);
  mmCtx.fillStyle = 'rgba(10,16,8,.18)';
  mmCtx.fillRect(0, 0, S, S);
  // المباني
  for (var i = 0; i < G.buildings.length; i++) {
    var b = G.buildings[i];
    var role = BUILD[b.type].role;
    mmCtx.fillStyle = role === 'keep' ? '#f6d489' : (role === 'tower' ? '#e3c98f' : '#cbb894');
    mmCtx.fillRect(b.x * k, b.y * k, Math.max(1.6, b.w * k), Math.max(1.6, b.h * k));
  }
  // العساكر
  mmCtx.fillStyle = '#7fe06a';
  for (var u = 0; u < G.units.length; u++) {
    var un = G.units[u];
    mmCtx.fillRect(un.x * k - 1, un.y * k - 1, 2, 2);
  }
  // الأعداء
  for (var e = 0; e < G.enemies.length; e++) {
    var en = G.enemies[e];
    var pulse = 0.6 + 0.4 * Math.sin(perfNow * 0.008 + e);
    mmCtx.fillStyle = 'rgba(232,70,50,' + pulse.toFixed(2) + ')';
    mmCtx.fillRect(en.x * k - 1.4, en.y * k - 1.4, 2.8, 2.8);
  }
  // الكاميرا
  var v0 = pickTile(camX, camY);
  var v1 = pickTile(camX + VW / zoom, camY + VH / zoom);
  mmCtx.strokeStyle = 'rgba(255,255,255,.75)';
  mmCtx.lineWidth = 1;
  mmCtx.strokeRect(
    clamp(v0.x, 0, MAP) * k, clamp(v0.y, 0, MAP) * k,
    Math.max(3, (v1.x - v0.x) * k), Math.max(3, (v1.y - v0.y) * k)
  );
}

/* ------------------------------ الربط ---------------------------------- */
function bindGapUI() {
  var rb = document.getElementById('btn-repair');
  if (rb) rb.addEventListener('click', repairSelected);
  mmInit();
}
/* ==========================================================================
   الحزمة البصرية — تدمير ونار وليل وصوت ومقدمة سينمائية
   ========================================================================== */

/* ------------------------------- 1) جزيئات ------------------------------- */
var P_MAX = 540;
var PCOL = ['#ffb347', '#5d5951', '#ffe9a8', '#c2b18f', '#d6c9ab', '#8e2f24', '#ff7a2a', '#ffffff'];
var POOL = new Array(P_MAX);
var pRing = 0;
for (var _pi = 0; _pi < P_MAX; _pi++) {
  POOL[_pi] = { on: false, k: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, t: 0, life: 1, sz: 2, rot: 0, vr: 0, b: 0 };
}
function pNew(k, x, y, z) {
  var p = POOL[pRing];
  pRing = (pRing + 1) % P_MAX;
  p.on = true; p.k = k; p.x = x; p.y = y; p.z = z;
  p.vx = 0; p.vy = 0; p.vz = 0; p.t = 0; p.life = 1; p.sz = 2;
  p.rot = Math.random() * 6.283; p.vr = (Math.random() - 0.5) * 8; p.b = 0;
  return p;
}

function fxFlame(x, y, z, sz) {
  var p = pNew(0, x + (Math.random() - 0.5) * 0.3, y + (Math.random() - 0.5) * 0.3, z);
  p.vz = 30 + Math.random() * 38;
  p.vx = (Math.random() - 0.5) * 0.3; p.vy = (Math.random() - 0.5) * 0.3;
  p.life = 0.40 + Math.random() * 0.32;
  p.sz = (sz || 5) * (0.65 + Math.random() * 0.75);
}
function fxSmoke(x, y, z, sz) {
  var p = pNew(1, x + (Math.random() - 0.5) * 0.5, y + (Math.random() - 0.5) * 0.5, z);
  p.vz = 16 + Math.random() * 20;
  p.vx = (Math.random() - 0.5) * 0.35; p.vy = (Math.random() - 0.5) * 0.35;
  p.life = 1.5 + Math.random() * 1.4;
  p.sz = (sz || 6) * (0.7 + Math.random() * 0.8);
}
function fxSpark(x, y, z, n) {
  for (var i = 0; i < n; i++) {
    var p = pNew(2, x, y, z);
    p.vz = 40 + Math.random() * 90;
    p.vx = (Math.random() - 0.5) * 1.6; p.vy = (Math.random() - 0.5) * 1.6;
    p.life = 0.32 + Math.random() * 0.4;
    p.sz = 1.6 + Math.random() * 1.8;
  }
}
function fxDebris(x, y, n) {
  for (var i = 0; i < n; i++) {
    var p = pNew(3, x + (Math.random() - 0.5) * 1.2, y + (Math.random() - 0.5) * 1.2, 10 + Math.random() * 30);
    p.vz = 45 + Math.random() * 110;
    p.vx = (Math.random() - 0.5) * 2.2; p.vy = (Math.random() - 0.5) * 2.2;
    p.life = 1.0 + Math.random() * 0.9;
    p.sz = 3.5 + Math.random() * 5.5;
    p.b = 1;
  }
}
function fxDust(x, y, n, sz) {
  for (var i = 0; i < n; i++) {
    var p = pNew(4, x + (Math.random() - 0.5) * 0.9, y + (Math.random() - 0.5) * 0.9, 2 + Math.random() * 8);
    p.vz = 6 + Math.random() * 16;
    p.vx = (Math.random() - 0.5) * 1.4; p.vy = (Math.random() - 0.5) * 1.4;
    p.life = 0.7 + Math.random() * 0.7;
    p.sz = (sz || 5) * (0.7 + Math.random() * 0.9);
  }
}
function fxBlood(x, y) {
  for (var i = 0; i < 4; i++) {
    var p = pNew(5, x, y, 6 + Math.random() * 8);
    p.vz = 20 + Math.random() * 40;
    p.vx = (Math.random() - 0.5) * 1.1; p.vy = (Math.random() - 0.5) * 1.1;
    p.life = 0.45 + Math.random() * 0.3;
    p.sz = 1.6 + Math.random() * 1.6;
  }
}
function fxEmber(x, y, z) {
  var p = pNew(6, x, y, z);
  p.vz = 26 + Math.random() * 40;
  p.vx = (Math.random() - 0.5) * 0.5; p.vy = (Math.random() - 0.5) * 0.5;
  p.life = 1.1 + Math.random() * 1.1;
  p.sz = 1.4 + Math.random() * 1.4;
}

/* ---------------------------- 2) أجساد الوحدات -------------------------- */
var C_MAX = 34;
var CORP = new Array(C_MAX);
var cRing = 0;
for (var _ci = 0; _ci < C_MAX; _ci++) CORP[_ci] = { on: false, x: 0, y: 0, dir: 1, side: 'd', kind: 'spear', t: 0, life: 0.9 };
function fxCorpse(u) {
  var c = CORP[cRing]; cRing = (cRing + 1) % C_MAX;
  c.on = true; c.x = u.x; c.y = u.y; c.dir = u.dir || 1;
  c.side = u.side; c.kind = u.kind; c.t = 0; c.life = 1.1;
}

/* -------------------------------- 3) حطام -------------------------------- */
function addRubble(b) {
  if (!G.rubble) G.rubble = [];
  if (G.rubble.length > 55) G.rubble.shift();
  G.rubble.push({ x: b.x, y: b.y, w: b.w, h: b.h, t: 0, life: 30, seed: (b.id * 2654435761) >>> 0 });
}

/* ------------------------------ 4) اهتزاز الشاشة ------------------------ */
var shakeAmp = 0, shakeX = 0, shakeY = 0;
function shake(a) { if (a > shakeAmp) shakeAmp = Math.min(a, 15); }
function updateShake(dt) {
  shakeAmp *= Math.pow(0.03, dt);
  if (shakeAmp < 0.06) { shakeAmp = 0; shakeX = 0; shakeY = 0; return; }
  shakeX = (Math.random() - 0.5) * shakeAmp * 2;
  shakeY = (Math.random() - 0.5) * shakeAmp * 2;
}

/* ------------------------------ 5) الصوت -------------------------------- */
var SND = (function () {
  var ac = null, master = null, nb = null, muted = false, ambOn = false, lastT = {};
  function boot() {
    if (ac) return ac;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try { ac = new AC(); } catch (e) { ac = null; return null; }
    master = ac.createGain();
    master.gain.value = 0.55;
    master.connect(ac.destination);
    var n = Math.floor(ac.sampleRate * 1.2);
    nb = ac.createBuffer(1, n, ac.sampleRate);
    var d = nb.getChannelData(0);
    for (var i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    return ac;
  }
  function ready() { return ac && ac.state === 'running' && !muted; }
  function gate(k, ms) {
    var t = performance.now();
    if (lastT[k] && t - lastT[k] < ms) return false;
    lastT[k] = t; return true;
  }
  function noise(dur, type, f0, f1, q, gain, delay) {
    if (!ready()) return;
    var t0 = ac.currentTime + (delay || 0);
    var s = ac.createBufferSource(); s.buffer = nb;
    s.playbackRate.value = 0.8 + Math.random() * 0.5;
    var f = ac.createBiquadFilter();
    f.type = type || 'bandpass'; f.Q.value = q || 1;
    f.frequency.setValueAtTime(f0, t0);
    if (f1) f.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t0 + dur);
    var g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + Math.min(0.02, dur * 0.25));
    g.gain.exponentialRampToValueAtTime(0.0006, t0 + dur);
    s.connect(f); f.connect(g); g.connect(master);
    s.start(t0); s.stop(t0 + dur + 0.03);
  }
  function tone(f0, f1, dur, type, gain, delay) {
    if (!ready()) return;
    var t0 = ac.currentTime + (delay || 0);
    var o = ac.createOscillator();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(f0, t0);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
    var g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0005, t0 + dur);
    o.connect(g); g.connect(master);
    o.start(t0); o.stop(t0 + dur + 0.03);
  }
  function ambient() {
    if (!ac || ambOn || muted) return;
    ambOn = true;
    var s = ac.createBufferSource(); s.buffer = nb; s.loop = true;
    var f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 320; f.Q.value = 0.6;
    var g = ac.createGain(); g.gain.value = 0.035;
    var lfo = ac.createOscillator(); lfo.type = 'sine'; lfo.frequency.value = 0.07;
    var lg = ac.createGain(); lg.gain.value = 0.018;
    lfo.connect(lg); lg.connect(g.gain);
    s.connect(f); f.connect(g); g.connect(master);
    s.start(); lfo.start();
  }
  return {
    unlock: function () {
      if (!boot()) return;
      if (ac.state === 'suspended') { try { ac.resume(); } catch (e) {} }
      ambient();
    },
    isMuted: function () { return muted; },
    toggle: function () {
      muted = !muted;
      if (muted) { if (master) master.gain.value = 0; }
      else { if (!ac) boot(); if (ac && ac.state === 'suspended') ac.resume(); if (master) master.gain.value = 0.55; ambient(); }
      return muted;
    },
    arrow: function () { if (gate('ar', 45)) noise(0.10, 'highpass', 2800, 1500, 0.7, 0.045); },
    hit: function () { if (gate('hi', 55)) { noise(0.07, 'bandpass', 900, 420, 1.2, 0.06); tone(150, 90, 0.08, 'triangle', 0.03); } },
    stone: function () { if (gate('st', 60)) noise(0.30, 'lowpass', 700, 140, 0.8, 0.22); tone(110, 45, 0.28, 'sine', 0.13); },
    crumble: function () { if (gate('cr', 140)) { noise(1.0, 'lowpass', 620, 70, 0.6, 0.30); tone(70, 32, 0.7, 'sine', 0.10); } },
    launch: function () { if (gate('la', 90)) { tone(220, 90, 0.16, 'sawtooth', 0.05); noise(0.16, 'bandpass', 500, 220, 1.4, 0.08); } },
    build: function () { if (gate('bu', 90)) { tone(190, 120, 0.13, 'square', 0.05); noise(0.12, 'bandpass', 700, 320, 1.4, 0.09); } },
    ignite: function () { if (gate('ig', 240)) noise(0.55, 'bandpass', 480, 900, 0.8, 0.075); },
    crackle: function () { if (gate('ck', 320)) noise(0.06, 'bandpass', 1400, 900, 2.0, 0.03); },
    horn: function () {
      if (!ready()) return;
      tone(174, 174, 0.55, 'sawtooth', 0.045);
      tone(261, 261, 0.55, 'sawtooth', 0.03, 0.02);
      tone(130, 130, 0.75, 'sine', 0.06, 0.05);
    },
    sword: function () { if (gate('sw', 70)) noise(0.09, 'bandpass', 2100, 900, 2.4, 0.05); },
    state: function () { return { ctx: ac ? ac.state : 'none', muted: muted, ambient: ambOn }; }
  };
})();

/* ------------------------- 6) تدمير المباني والنار ---------------------- */
function igniteBuilding(b, silent) {
  if (!b || b.onFire) return;
  b.onFire = true; b.fireAcc = 0; b.fireLife = 0;
  var cx = b.x + b.w / 2, cy = b.y + b.h / 2;
  fxFlame(cx, cy, 10, 7); fxFlame(cx, cy, 16, 6);
  if (!silent) SND.ignite();
}

function killBuilding(b) {
  if (!b || G.buildings.indexOf(b) < 0) return;
  var cx = b.x + b.w / 2, cy = b.y + b.h / 2;
  var big = b.w * b.h >= 4;
  fxDebris(cx, cy, big ? 16 : 10);
  fxDust(cx, cy, big ? 16 : 11, big ? 10 : 8);
  fxSpark(cx, cy, 14, big ? 10 : 6);
  for (var s1 = 0; s1 < 6; s1++) fxSmoke(cx + (Math.random() - 0.5) * b.w, cy + (Math.random() - 0.5) * b.h, 2 + Math.random() * 10, 11);
  for (var i = 0; i < (big ? 6 : 3); i++) fxFlame(cx + (Math.random() - 0.5) * b.w, cy + (Math.random() - 0.5) * b.h, 4 + Math.random() * 18, 7);
  addRubble(b);
  shake(big ? 9 : 5);
  SND.crumble();
  if (b.type === 'wall' || b.type === 'gate') toast('السور اتكسر! العدو هيدخل من هنا');
  else if (b.type === 'tower') toast('برج وقع!');
  else if (b !== G.keep) toast(BUILD[b.type].name + ' اتهدّ');
  removeBuilding(b);
  if (G.selected === b) G.selected = null;
}

function updateFires(dt) {
  if (!G || !G.buildings) return;
  var bs = G.buildings, spreadT = 0;
  for (var i = 0; i < bs.length; i++) {
    var b = bs[i];
    if (!b.onFire) {
      if (b.hp > 0 && b.hp / b.maxHp < 0.5 && Math.random() < dt * 0.55) igniteBuilding(b, false);
      continue;
    }
    b.fireLife += dt;
    b.hp -= dt * 1.7;                       // النار بتاكل المبنى
    if (b.hp <= 0) { killBuilding(b); continue; }

    var cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    var sx = isoX(cx, cy), sy = isoY(cx, cy);
    if (!visible(sx, sy, 140)) continue;

    b.fireAcc += dt;
    if (b.fireAcc > 0.05) {
      b.fireAcc = 0;
      var hgt = BUILD[b.type].hgt;
      var ox = (Math.random() - 0.5) * b.w * 0.7, oy = (Math.random() - 0.5) * b.h * 0.7;
      fxFlame(b.x + b.w / 2 + ox, b.y + b.h / 2 + oy, 4 + Math.random() * hgt * 0.45, 11);
      fxFlame(b.x + b.w / 2 - ox * 0.6, b.y + b.h / 2 - oy * 0.6, 8 + Math.random() * hgt * 0.5, 8);
      fxSmoke(b.x + b.w / 2 + ox, b.y + b.h / 2 + oy, hgt * 0.45, 9);
      if (Math.random() < 0.4) fxEmber(b.x + b.w / 2 + ox, b.y + b.h / 2 + oy, hgt * 0.4);
      if (Math.random() < 0.08) SND.crackle();
    }
    spreadT += dt;
    if (spreadT > 1.2) {
      spreadT = 0;
      for (var j = 0; j < bs.length; j++) {
        var n = bs[j];
        if (n === b || n.onFire) continue;
        if (dist2(n.x + n.w / 2, n.y + n.h / 2, cx, cy) < 7 && Math.random() < 0.22) igniteBuilding(n, true);
      }
    }
  }
}

/* --------------------------- 7) الأجساد والحطام ------------------------- */
function updateCorpses(dt) {
  for (var i = 0; i < C_MAX; i++) {
    var c = CORP[i];
    if (!c.on) continue;
    c.t += dt;
    if (c.t >= c.life) c.on = false;
  }
  if (G.rubble) {
    for (var j = G.rubble.length - 1; j >= 0; j--) {
      var r = G.rubble[j];
      r.t += dt;
      if (r.t >= r.life) G.rubble.splice(j, 1);
    }
  }
}

function updatePool(dt) {
  for (var i = 0; i < P_MAX; i++) {
    var p = POOL[i];
    if (!p.on) continue;
    p.t += dt;
    if (p.t >= p.life) { p.on = false; continue; }
    var k = p.k;
    if (k === 0) {                       // لهب
      p.z += p.vz * dt; p.vz *= 0.96;
      p.x += p.vx * dt; p.y += p.vy * dt;
    } else if (k === 1) {                // دخان
      p.z += p.vz * dt; p.vz *= 0.99;
      p.x += p.vx * dt * 1.6; p.y += p.vy * dt * 1.6;
    } else if (k === 2 || k === 5) {     // شرار / دم
      p.z += p.vz * dt; p.vz -= 240 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.z < 0) { p.z = 0; p.on = false; }
    } else if (k === 3) {                // حجر
      p.z += p.vz * dt; p.vz -= 320 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.z < 0) {
        p.z = 0;
        if (p.b > 0) { p.b = 0; p.vz = -p.vz * 0.34; p.vx *= 0.5; p.vy *= 0.5; }
        else { p.t = p.life; }
      }
    } else if (k === 4) {                // تراب
      p.z += p.vz * dt; p.vz *= 0.94;
      p.x += p.vx * dt; p.y += p.vy * dt;
    } else if (k === 6) {                // جمرة
      p.z += p.vz * dt; p.vz *= 0.985;
      p.x += Math.sin(p.t * 6 + p.rot) * dt * 0.6;
      p.y += p.vy * dt;
    }
    p.rot += p.vr * dt;
  }
}

/* ------------------------------ 8) الرسم ------------------------------- */
var glowCv = null, flameCv = null, smokeCv = null;
function makeGlow() {
  glowCv = document.createElement('canvas');
  glowCv.width = 128; glowCv.height = 128;
  var g = glowCv.getContext('2d');
  var rg = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  rg.addColorStop(0, 'rgba(255,206,130,0.95)');
  rg.addColorStop(0.32, 'rgba(255,150,60,0.40)');
  rg.addColorStop(0.7, 'rgba(255,110,40,0.12)');
  rg.addColorStop(1, 'rgba(255,90,30,0)');
  g.fillStyle = rg;
  g.fillRect(0, 0, 128, 128);

  flameCv = document.createElement('canvas');
  flameCv.width = 64; flameCv.height = 96;
  var f = flameCv.getContext('2d');
  var fg = f.createRadialGradient(32, 62, 2, 32, 58, 40);
  fg.addColorStop(0, 'rgba(255,250,220,0.95)');
  fg.addColorStop(0.22, 'rgba(255,226,130,0.9)');
  fg.addColorStop(0.5, 'rgba(255,150,45,0.62)');
  fg.addColorStop(0.78, 'rgba(214,66,16,0.24)');
  fg.addColorStop(1, 'rgba(160,30,10,0)');
  f.fillStyle = fg;
  f.beginPath(); f.ellipse(32, 56, 26, 40, 0, 0, 6.283); f.fill();

  smokeCv = document.createElement('canvas');
  smokeCv.width = 64; smokeCv.height = 64;
  var s = smokeCv.getContext('2d');
  var sg = s.createRadialGradient(32, 32, 2, 32, 32, 31);
  sg.addColorStop(0, 'rgba(86,80,72,0.55)');
  sg.addColorStop(0.55, 'rgba(74,69,62,0.30)');
  sg.addColorStop(1, 'rgba(60,56,50,0)');
  s.fillStyle = sg;
  s.fillRect(0, 0, 64, 64);
}

function applyWorldTransform() {
  var s = zoom * DPR;
  ctx.setTransform(s, 0, 0, s, -camX * s + shakeX, -camY * s + shakeY);
}

/* الأرض: أثر الحريق والحطام تحت كل حاجة */
function fxDrawGround() {
  if (G.rubble && G.rubble.length) {
    for (var i = 0; i < G.rubble.length; i++) {
      var r = G.rubble[i];
      var cx = isoX(r.x + r.w / 2, r.y + r.h / 2), cy = isoY(r.x + r.w / 2, r.y + r.h / 2);
      if (!visible(cx, cy, 90)) continue;
      var a = 1 - r.t / r.life;
      ctx.globalAlpha = 0.5 * a;
      ctx.fillStyle = '#221a12';
      ctx.beginPath(); ctx.ellipse(cx, cy + 4, r.w * 26, r.h * 13, 0, 0, 6.283); ctx.fill();
      ctx.globalAlpha = 0.9 * a;
      var seed = r.seed;
      for (var j = 0; j < 7; j++) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        var ox = ((seed % 100) / 100 - 0.5) * r.w * 1.5;
        var oy = (((seed >>> 8) % 100) / 100 - 0.5) * r.h * 1.5;
        var sz = 3 + ((seed >>> 16) % 5);
        ctx.fillStyle = j % 2 ? '#8d8477' : '#6f675b';
        ctx.beginPath();
        ctx.ellipse(cx + ox * 22, cy + oy * 11, sz, sz * 0.7, 0.4, 0, 6.283);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
  }
}

function fxDrawCorpses() {
  for (var i = 0; i < C_MAX; i++) {
    var c = CORP[i];
    if (!c.on) continue;
    var sx = isoX(c.x, c.y), sy = isoY(c.x, c.y);
    if (!visible(sx, sy, 60)) continue;
    var r = c.t / c.life;
    var a = r < 0.7 ? 1 : 1 - (r - 0.7) / 0.3;
    ctx.globalAlpha = a;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(c.dir * (0.9 + r * 0.5));
    ctx.fillStyle = c.side === 'd' ? '#3f7a44' : '#d9d2c4';
    rr(ctx, -5, -14, 10, 13, 3); ctx.fill();
    ctx.fillStyle = '#c9976a';
    ctx.beginPath(); ctx.arc(0, -17, 3.6, 0, 6.283); ctx.fill();
    ctx.restore();
    ctx.globalAlpha = 1;
  }
}

function fxDrawParticles() {
  var i, p, sx, sy, r, a;
  /* غير مضيء: دخان، حجر، تراب، دم */
  for (i = 0; i < P_MAX; i++) {
    p = POOL[i];
    if (!p.on) continue;
    var k = p.k;
    if (k === 2 || k === 0 || k === 6) continue;
    sx = isoX(p.x, p.y); sy = isoY(p.x, p.y) - p.z;
    if (!visible(sx, sy, 90)) continue;
    r = p.t / p.life; a = 1 - r;
    if (k === 1) {
      ctx.globalAlpha = 0.42 * a;
      var ss = p.sz * (1 + r * 2.6);
      ctx.drawImage(smokeCv, sx - ss, sy - ss, ss * 2, ss * 2);
    } else if (k === 3) {
      ctx.globalAlpha = 0.95;
      ctx.fillStyle = PCOL[3];
      ctx.save(); ctx.translate(sx, sy); ctx.rotate(p.rot);
      ctx.fillRect(-p.sz / 2, -p.sz / 2, p.sz, p.sz * 0.8);
      ctx.restore();
    } else if (k === 4) {
      ctx.globalAlpha = 0.26 * a;
      ctx.fillStyle = PCOL[4];
      ctx.beginPath(); ctx.arc(sx, sy, p.sz * (1 + r * 1.9), 0, 6.283); ctx.fill();
    } else {
      ctx.globalAlpha = 0.85 * a;
      ctx.fillStyle = PCOL[5];
      ctx.fillRect(sx - p.sz / 2, sy - p.sz / 2, p.sz, p.sz);
    }
    ctx.globalAlpha = 1;
  }
  /* مضيء: لهب، شرار، جمر */
  ctx.globalCompositeOperation = 'lighter';
  for (i = 0; i < P_MAX; i++) {
    p = POOL[i];
    if (!p.on) continue;
    var kk = p.k;
    if (kk !== 0 && kk !== 2 && kk !== 6) continue;
    sx = isoX(p.x, p.y); sy = isoY(p.x, p.y) - p.z;
    if (!visible(sx, sy, 90)) continue;
    r = p.t / p.life; a = 1 - r;
    if (kk === 0) {
      ctx.globalAlpha = 0.92 * a;
      var s0 = p.sz * (1 - r * 0.55) * 1.9;
      ctx.drawImage(flameCv, sx - s0, sy - s0 * 1.55, s0 * 2, s0 * 3);
    } else if (kk === 2) {
      ctx.globalAlpha = a;
      ctx.fillStyle = PCOL[2];
      ctx.fillRect(sx - p.sz / 2, sy - p.sz / 2, p.sz, p.sz);
    } else {
      ctx.globalAlpha = 0.8 * a;
      ctx.fillStyle = PCOL[6];
      ctx.beginPath(); ctx.arc(sx, sy, p.sz, 0, 6.283); ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

/* الليل: طبقة ظلام + مشاعل على الأسوار والأبراج */
var DAY_LEN = 210;
function nightF() {
  var c = (G && G.clock) || 0;
  var ph = (c % DAY_LEN) / DAY_LEN;
  var n = (1 - Math.cos(ph * 6.2831853)) / 2;
  return clamp((n - 0.24) / 0.60, 0, 1);
}
function duskF() {
  var c = (G && G.clock) || 0;
  var ph = (c % DAY_LEN) / DAY_LEN;
  var d = Math.abs(Math.cos(ph * 6.2831853));
  return clamp((d - 0.55) / 0.45, 0, 1) * (1 - nightF() * 0.7);
}

function fxDrawNight() {
  var nf = nightF();
  var df = duskF();
  if (nf < 0.02 && df < 0.02) return;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (nf > 0.02) {
    ctx.fillStyle = 'rgba(9,16,44,' + (0.68 * nf).toFixed(3) + ')';
    ctx.fillRect(0, 0, cv.width, cv.height);
  }
  if (df > 0.02) {
    ctx.fillStyle = 'rgba(190,92,32,' + (0.09 * df).toFixed(3) + ')';
    ctx.fillRect(0, 0, cv.width, cv.height);
  }
  applyWorldTransform();
  var light = Math.max(nf, df * 0.7);
  if (light < 0.05) return;
  ctx.globalCompositeOperation = 'lighter';
  var n = 0;
  for (var i = 0; i < G.buildings.length && n < 56; i++) {
    var b = G.buildings[i];
    var role = BUILD[b.type].role;
    if (role !== 'wall' && role !== 'tower' && role !== 'keep') continue;
    var sx = isoX(b.x + b.w / 2, b.y + b.h / 2), sy = isoY(b.x + b.w / 2, b.y + b.h / 2);
    if (!visible(sx, sy, 90)) continue;
    var hgt = BUILD[b.type].hgt;
    var fl = 0.72 + 0.28 * Math.sin(perfNow * 0.006 + b.id * 2.1) + 0.1 * Math.sin(perfNow * 0.017 + b.id);
    ctx.globalAlpha = 0.55 * light * fl;
    var gs = role === 'tower' ? 96 : 74;
    ctx.drawImage(glowCv, sx - gs / 2, sy - hgt * 0.72 - gs / 2, gs, gs);
    n++;
  }
  /* نور النار نفسها */
  for (var j = 0; j < G.buildings.length && n < 66; j++) {
    var f = G.buildings[j];
    if (!f.onFire) continue;
    var fx2 = isoX(f.x + f.w / 2, f.y + f.h / 2), fy2 = isoY(f.x + f.w / 2, f.y + f.h / 2);
    if (!visible(fx2, fy2, 140)) continue;
    var ff = 0.6 + 0.4 * Math.sin(perfNow * 0.012 + f.id);
    ctx.globalAlpha = 0.5 * Math.max(light, 0.45) * ff;
    ctx.drawImage(glowCv, fx2 - 55, fy2 - 60, 110, 110);
    n++;
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

/* شروخ على المباني المتضررة */
function drawCracks(b, sx, sy) {
  var ratio = b.hp / b.maxHp;
  if (ratio > 0.82) return;
  var hgt = BUILD[b.type].hgt;
  var seed = (b.id * 22695477 + 1) >>> 0;
  var n = ratio < 0.4 ? 5 : 3;
  ctx.strokeStyle = 'rgba(30,22,14,' + (0.55 + (1 - ratio) * 0.35).toFixed(2) + ')';
  ctx.lineWidth = 1.6;
  for (var i = 0; i < n; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    var ax = sx + (((seed % 100) / 100) - 0.5) * b.w * 26;
    var ay = sy - hgt * (0.25 + (((seed >> 7) % 60) / 100));
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(ax + 5, ay + 9);
    ctx.lineTo(ax - 2, ay + 17);
    ctx.stroke();
  }
}

/* ---------------------- 9) محركات الحصار (منجنيق) ---------------------- */
function drawSiegeEngine(u, sx, sy, y, isE) {
  var big = u.kind === 'treb';
  var sc = big ? 1.75 : 1.4;
  var wood = isE ? '#6b4a2a' : '#5b4028';
  var wood2 = isE ? '#4a3119' : '#3f2b18';
  // قاعدة
  ctx.fillStyle = wood2;
  rr(ctx, sx - 16 * sc, y - 12 * sc, 32 * sc, 12 * sc, 3 * sc); ctx.fill();
  // عجل
  ctx.fillStyle = '#2f2113';
  ctx.beginPath(); ctx.arc(sx - 11 * sc, y - 2, 5 * sc, 0, 6.283); ctx.fill();
  ctx.beginPath(); ctx.arc(sx + 11 * sc, y - 2, 5 * sc, 0, 6.283); ctx.fill();
  ctx.fillStyle = '#8a6a3f';
  ctx.beginPath(); ctx.arc(sx - 11 * sc, y - 2, 2 * sc, 0, 6.283); ctx.fill();
  ctx.beginPath(); ctx.arc(sx + 11 * sc, y - 2, 2 * sc, 0, 6.283); ctx.fill();
  // قوائم
  ctx.strokeStyle = wood; ctx.lineWidth = 3 * sc;
  ctx.beginPath();
  ctx.moveTo(sx - 9 * sc, y - 12 * sc); ctx.lineTo(sx - 3 * sc, y - 30 * sc);
  ctx.moveTo(sx + 9 * sc, y - 12 * sc); ctx.lineTo(sx + 3 * sc, y - 30 * sc);
  ctx.stroke();
  // الذراع
  var arm = (u.arm || 0);
  var ang = -0.9 + arm * -1.1;
  ctx.save();
  ctx.translate(sx, y - 26 * sc);
  ctx.rotate(ang);
  ctx.strokeStyle = '#8a5f36'; ctx.lineWidth = 4 * sc;
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -22 * sc); ctx.stroke();
  ctx.fillStyle = '#3a2a17';
  ctx.beginPath(); ctx.arc(0, -24 * sc, 4.5 * sc, 0, 6.283); ctx.fill();
  ctx.restore();
  // ثقل الموازنة للتريبيشيه
  if (big) {
    ctx.fillStyle = '#4a4a4a';
    ctx.fillRect(sx - 5 * sc, y - 20 * sc, 10 * sc, 8 * sc);
  }
  // حجر جاهز
  if (!arm) {
    ctx.fillStyle = '#8d8477';
    ctx.beginPath(); ctx.arc(sx, y - 50 * sc, 4 * sc, 0, 6.283); ctx.fill();
  }
  if (u.side === 'e') {
    ctx.fillStyle = '#a8322a';
    ctx.fillRect(sx - 1.5, y - 40 * sc, 3, 8 * sc);
  }
}

/* الحجر الطاير من المنجنيق */
function drawStone(p) {
  var k = clamp(p.t / p.dur, 0, 1);
  var x = lerp(p.sx, p.tx, k), y = lerp(p.sy, p.ty, k);
  var d = Math.sqrt(dist2(p.sx, p.sy, p.tx, p.ty));
  var arc = Math.sin(k * Math.PI) * (1.4 + d * 0.22);
  var sx = isoX(x, y), sy = isoY(x, y) - arc * 12;
  var sz = 7 + Math.sin(k * Math.PI) * 3.5;
  for (var t1 = 1; t1 <= 3; t1++) {
    var kp = Math.max(0, k - t1 * 0.045);
    var xp = lerp(p.sx, p.tx, kp), yp = lerp(p.sy, p.ty, kp);
    var ap = Math.sin(kp * Math.PI) * (1.4 + d * 0.22);
    ctx.globalAlpha = 0.22 - t1 * 0.05;
    ctx.fillStyle = '#c9bda4';
    ctx.beginPath(); ctx.arc(isoX(xp, yp), isoY(xp, yp) - ap * 12, sz * (1 - t1 * 0.18), 0, 6.283); ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = 'rgba(18,14,8,.20)';
  ctx.beginPath(); ctx.ellipse(isoX(x, y), isoY(x, y) + 2, sz * 0.9, sz * 0.45, 0, 0, 6.283); ctx.fill();
  ctx.fillStyle = '#8d8477';
  ctx.beginPath(); ctx.arc(sx, sy, sz, 0, 6.283); ctx.fill();
  ctx.fillStyle = '#6f675b';
  ctx.beginPath(); ctx.arc(sx + sz * 0.3, sy - sz * 0.25, sz * 0.55, 0, 6.283); ctx.fill();
  ctx.strokeStyle = 'rgba(255,190,110,.45)';
  ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.moveTo(sx - sz, sy + sz * 0.5); ctx.lineTo(sx - sz * 2.6, sy + sz * 1.1); ctx.stroke();
}

/* --------------------------- 10) تحديث الإطار --------------------------- */
var siegeHintT = 20;
function fxUpdate(dt) {
  updatePool(dt);
  siegeHintT -= dt;
  if (siegeHintT <= 0 && G && G.started && G.enemies && G.enemies.length) {
    for (var h = 0; h < G.enemies.length; h++) {
      var en = G.enemies[h];
      if (en.def && en.def.stone) {
        toast('المنجنيق بره السور — اختار جيشك وابعته يكسره');
        siegeHintT = 40;
        break;
      }
    }
  }
  for (var i = 0; i < G.enemies.length; i++) {
    var e = G.enemies[i];
    if (e.arm > 0) e.arm = Math.max(0, e.arm - dt * 1.7);
  }
  updateCorpses(dt);
  updateShake(dt);
}

/* ------------------------- 11) المقدمة السينمائية ----------------------- */
var INTRO = { on: false, t: 0, dur: 6.4, base: 1, from: null, to: null, done: false };

function introStart() {
  var k = G.keep;
  INTRO.on = true; INTRO.t = 0; INTRO.done = false;
  INTRO.base = zoom;
  INTRO.from = { x: isoX(k.x + 5.5, k.y + 7.0), y: isoY(k.x + 5.5, k.y + 7.0) };
  INTRO.to = { x: isoX(k.x + 1.5, k.y + 1.5), y: isoY(k.x + 1.5, k.y + 1.5) };
  var el = document.getElementById('cine');
  if (el) { el.classList.remove('gone'); el.classList.add('on'); }
  var st = document.getElementById('start');
  if (st) st.classList.add('hidden');
  document.body.classList.add('cine-on');
}

function introEnd() {
  if (INTRO.done) return;
  INTRO.done = true;
  INTRO.on = false;
  zoom = INTRO.base;
  clampCam();
  centerOn(G.keep.x + 1.5, G.keep.y + 1.5);
  var el = document.getElementById('cine');
  if (el) { el.classList.add('gone'); el.classList.remove('on'); }
  var st = document.getElementById('start');
  if (st && !G.started) st.classList.remove('hidden');
  document.body.classList.remove('cine-on');
}

function introUpdate(dt) {
  INTRO.t += dt;
  var p = clamp(INTRO.t / INTRO.dur, 0, 1);
  var e = p * p * (3 - 2 * p);
  zoom = lerp(INTRO.base * 0.80, INTRO.base, clamp(e * 1.4, 0, 1));
  camX = lerp(INTRO.from.x, INTRO.to.x, e) - VW / zoom / 2;
  camY = lerp(INTRO.from.y, INTRO.to.y, e) - VH / zoom / 2;
  clampCam();
  if (p >= 1) introEnd();
}


/* مؤشر الخطر: سهم على حرف الشاشة ناحية أقرب عدو */
function drawThreatIndicator() {
  if (!G || !G.enemies || !G.enemies.length || !G.started || G.over) return;
  var cxw = camX + VW / zoom / 2, cyw = camY + VH / zoom / 2;
  var best = null, bd = 1e18;
  for (var i = 0; i < G.enemies.length; i++) {
    var e = G.enemies[i];
    var d = dist2(e.x, e.y, cxw, cyw);
    if (d < bd) { bd = d; best = e; }
  }
  if (!best) return;
  var sx = (isoX(best.x, best.y) - camX) * zoom;
  var sy = (isoY(best.x, best.y) - camY) * zoom;
  if (sx > 16 && sx < VW - 16 && sy > 96 && sy < VH - 100) return;

  var ang = Math.atan2(sy - VH / 2, sx - VW / 2);
  var rx = VW * 0.40, ry = VH * 0.34;
  var px = clamp(VW / 2 + Math.cos(ang) * rx, 34, VW - 34);
  var py = clamp(VH / 2 + Math.sin(ang) * ry, 116, VH - 120);

  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  var pulse = 0.72 + 0.28 * Math.sin(perfNow * 0.007);
  ctx.globalAlpha = 0.9;
  ctx.fillStyle = 'rgba(24,12,6,.72)';
  ctx.beginPath(); ctx.arc(px, py, 19, 0, 6.283); ctx.fill();
  ctx.strokeStyle = 'rgba(226,90,60,' + pulse.toFixed(2) + ')';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(px, py, 19, 0, 6.283); ctx.stroke();
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(ang);
  ctx.fillStyle = 'rgba(236,110,80,' + pulse.toFixed(2) + ')';
  ctx.beginPath();
  ctx.moveTo(13, 0); ctx.lineTo(-6, -8); ctx.lineTo(-2, 0); ctx.lineTo(-6, 8);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#f0d9b0';
  ctx.font = '700 10px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(G.enemies.length > 1 ? String(G.enemies.length) : '', px, py + 34);
  ctx.globalAlpha = 1;
  ctx.setTransform(zoom * DPR, 0, 0, zoom * DPR, -camX * zoom * DPR + shakeX, -camY * zoom * DPR + shakeY);
}

function jumpToThreat() {
  if (!G || !G.enemies || !G.enemies.length) {
    centerOn(G.keep.x + G.keep.w / 2, G.keep.y + G.keep.h / 2);
    toast('مفيش هجوم دلوقتي');
    return;
  }
  var best = null, bd = 1e18;
  for (var i = 0; i < G.enemies.length; i++) {
    var e = G.enemies[i];
    var d = dist2(e.x, e.y, G.keep.x + 1.5, G.keep.y + 1.5);
    if (d < bd) { bd = d; best = e; }
  }
  centerOn(best.x, best.y);
  toast('الهجوم هنا');
}

/* ---------------------------- 12) ربط الواجهة --------------------------- */
function syncSoundBtn() {
  var btn = document.getElementById('btn-sound');
  if (!btn) return;
  var ico = btn.querySelector('i.ico');
  if (ico) {
    ico.setAttribute('data-ico', SND.isMuted() ? 'mute' : 'sound');
    ico.innerHTML = '';
    var c = makeIcon(SND.isMuted() ? 'mute' : 'sound', 15);
    ico.appendChild(c);
  }
  btn.classList.toggle('off', SND.isMuted());
}

function bindFxUI() {
  makeGlow();
  bindGapUI();
  var wb = document.getElementById('wavebar');
  if (wb) wb.addEventListener('click', jumpToThreat);
  var btn = document.getElementById('btn-sound');
  if (btn) btn.addEventListener('click', function () {
    SND.unlock();
    SND.toggle();
    syncSoundBtn();
    toast(SND.isMuted() ? 'الصوت مقفول' : 'الصوت شغال');
  });
  var cine = document.getElementById('cine');
  if (cine) {
    cine.addEventListener('pointerdown', function (e) { e.preventDefault(); introEnd(); });
  }
  cv.addEventListener('pointerdown', function () {
    SND.unlock();
    if (INTRO.on) introEnd();
  }, true);
  document.addEventListener('pointerdown', function () { SND.unlock(); }, true);
  document.addEventListener('touchstart', function () { SND.unlock(); }, { capture: true, passive: true });
  var bs = document.getElementById('btn-start');
  if (bs) bs.addEventListener('click', function () { SND.unlock(); });
  var bc = document.getElementById('btn-continue');
  if (bc) bc.addEventListener('click', function () { SND.unlock(); });
}

/* ---------------------------- 13) أدوات الاختبار ------------------------ */
SG.fx = function () {
  var n = 0, flames = 0;
  for (var i = 0; i < P_MAX; i++) if (POOL[i].on) { n++; if (POOL[i].k === 0) flames++; }
  var fires = 0;
  for (var j = 0; j < G.buildings.length; j++) if (G.buildings[j].onFire) fires++;
  return {
    parts: n, flames: flames, fires: fires, rubble: (G.rubble || []).length,
    shake: +shakeAmp.toFixed(2), night: +nightF().toFixed(2), dusk: +duskF().toFixed(2),
    clock: +((G.clock || 0)).toFixed(1), corpses: CORP.filter(function (c) { return c.on; }).length,
    audio: SND.state(), intro: INTRO.on
  };
};
SG.setClock = function (v) { G.clock = v; };
SG.siege = function (n) {
  var k = G.keep, out = [];
  for (var i = 0; i < (n || 1); i++) {
    var a = (i / (n || 1)) * 6.283;
    var x = clamp(k.x + 1.5 + Math.cos(a) * 9, 1, MAP - 2);
    var y = clamp(k.y + 1.5 + Math.sin(a) * 9, 1, MAP - 2);
    out.push(spawnEnemy(i % 3 === 2 ? 'treb' : 'catapult', x, y, 1));
  }
  return out.length;
};
SG.ignite = function (i) {
  var b = G.buildings[i || 0];
  if (b) igniteBuilding(b, false);
  return !!b;
};
SG.smash = function (kindWanted) {
  var cxw = camX + VW / zoom / 2, cyw = camY + VH / zoom / 2;
  var c2 = pickTile(cxw, cyw);
  var best = null, bd = 1e9;
  for (var i = 0; i < G.buildings.length; i++) {
    var b = G.buildings[i];
    if (kindWanted && b.type !== kindWanted) continue;
    if (b === G.keep) continue;
    var d = dist2(b.x + b.w / 2, b.y + b.h / 2, c2.x, c2.y);
    if (d < bd) { bd = d; best = b; }
  }
  if (!best) return null;
  var info = { x: best.x, y: best.y, type: best.type };
  killBuilding(best);
  return info;
};
SG.boom = function () { shake(12); SND.crumble(); fxDebris(G.keep.x + 1.5, G.keep.y + 1.5, 18); fxDust(G.keep.x + 1.5, G.keep.y + 1.5, 14, 9); };
SG.introSkip = function () { introEnd(); return true; };
SG.introOn = function () { return INTRO.on; };

/* ------------------------------ 14) الإقلاع ----------------------------- */
function bootFx() {
  makeGlow();
  bindFxUI();
  syncSoundBtn();
  introStart();
  setTimeout(function () {
    if (!INTRO.done && !G.started) { introEnd(); }
  }, 8200);
}

function boot() {
  init();
  bootFx();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}

})();

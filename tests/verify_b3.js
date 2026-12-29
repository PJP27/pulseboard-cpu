'use strict';
// Verificación completa PULSEBOARD v8 (Juego_EC_B3):
// - Puzzles 100% intactos y sin pantallas previas bloqueantes
// - Botón bajo demanda "? QUÉ HACE" con ficha visual sin spoilers en los 10 puzzles
// - Exploradores interactivos y animados SOLO en los 6 laboratorios tipo test (2.3, 3.2, 4.1, 4.2, 5.1, 5.2)
// - Layouts sin solapes en 390x640 y 360x560, diagnósticos y resolución 3★ de las 17 misiones.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
let pass = 0;
let fail = 0;

function ok(cond, msg) {
  if (cond) pass++;
  else { fail++; console.error('  ✗ FALLO:', msg); }
}

function section(title) {
  console.log('\n== ' + title);
}

function makeMockCtx(drawnTexts) {
  return {
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    font: '10px monospace',
    textAlign: 'left',
    textBaseline: 'top',
    globalAlpha: 1,
    imageSmoothingEnabled: false,
    save() {},
    restore() {},
    scale() {},
    translate() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    ellipse() {},
    rect() {},
    clip() {},
    setLineDash() {},
    fill() {},
    stroke() {},
    fillRect() {},
    strokeRect() {},
    clearRect() {},
    drawImage() {},
    measureText(s) { return { width: String(s || '').length * 5.6 }; },
    fillText(s, x, y) {
      if (drawnTexts) drawnTexts.push({ text: String(s || ''), x, y });
    },
    strokeText() {},
  };
}

function makeMockEl(id, sizeRef) {
  const classes = new Set();
  return {
    id,
    textContent: '',
    innerHTML: '',
    style: {},
    width: sizeRef.w,
    height: sizeRef.h,
    dataset: {},
    parentElement: {
      getBoundingClientRect: () => ({ width: sizeRef.w, height: sizeRef.h, left: 0, top: 0 }),
    },
    getBoundingClientRect: () => ({ width: sizeRef.w, height: sizeRef.h, left: 0, top: 0 }),
    getContext: () => sizeRef.ctx,
    addEventListener() {},
    classList: {
      add: (c) => classes.add(c),
      remove: (c) => classes.delete(c),
      toggle: (c, f) => (f === undefined ? (classes.has(c) ? classes.delete(c) : classes.add(c)) : (f ? classes.add(c) : classes.delete(c))),
      contains: (c) => classes.has(c),
    },
  };
}

const store = {};
const drawnTexts = [];
const sizeRef = { w: 390, h: 640, ctx: makeMockCtx(drawnTexts) };
const els = {};
for (const id of ['game-canvas', 'hud-mission', 'hud-nb-cnt', 'btn-map', 'btn-notebook', 'btn-hint', 'btn-music', 'btn-audio', 'modal-root']) {
  els[id] = makeMockEl(id, sizeRef);
}

const sandbox = {
  console, Math, Date, JSON, Array, Object, String, Number, Set, Map, RegExp, Error, isFinite, parseFloat, parseInt,
  setTimeout, clearTimeout,
  setInterval: () => 1,
  clearInterval: () => {},
  requestAnimationFrame: () => 1,
  cancelAnimationFrame: () => {},
  addEventListener: () => {},
  localStorage: {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
  },
  document: {
    readyState: 'complete',
    getElementById: (id) => els[id] || null,
    createElement: (tag) => {
      if (tag === 'canvas') {
        return { width: 16, height: 16, getContext: () => makeMockCtx(null) };
      }
      return makeMockEl(tag, sizeRef);
    },
    addEventListener() {},
  },
};
sandbox.globalThis = sandbox;
sandbox.window = sandbox;
vm.createContext(sandbox);

const scripts = [
  'core/audio.js',
  'core/state.js',
  'sim/cpu.js',
  'sim/missions.js',
  'render/pixel_sprites.js',
  'core/tutorial.js',
  'render/lab_explorers.js',
  'render/canvas_engine.js',
  'ui/modals.js',
  'app.js',
];

section('1. Arranque directo en juego (sin menú forzado ni popups HTML)');
for (const rel of scripts) {
  const code = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  vm.runInContext(code, sandbox, { filename: rel });
}
const PB = sandbox.PulseBoard;
const app = PB && PB.App;
ok(!!PB && !!app && !!PB.LabExplorers, 'PulseBoard.App y PB.LabExplorers inicializados');
ok(app.engine.viewMode === 'play', `Arranca directamente en juego (actual: ${app.engine.viewMode})`);
ok(app.modalOpen === false, 'Sin modal HTML bloqueante al arrancar');
ok(!app.lab.exploreMode, 'Misión 1.1 (puzzle) NO abre explorador previo');

function checkHitboxes(label, h, checkValidateNoOverlap) {
  const hits = app.engine.hitRegions;
  const valBtn = checkValidateNoOverlap ? hits.find((r) => r.id === 'btn:validate') : null;
  for (const r of hits) {
    ok(r.y >= 0 && r.y + r.h <= h + 2, `${label}: hitbox ${r.id} dentro de [0, ${h}] (y=${r.y}, bot=${r.y + r.h})`);
    if (valBtn && r.id !== 'btn:validate' && r.id !== 'inspect:clear') {
      const hOv = r.x < valBtn.x + valBtn.w && r.x + r.w > valBtn.x;
      const vOv = r.y < valBtn.y + valBtn.h && r.y + r.h > valBtn.y;
      ok(!(hOv && vOv), `${label}: hitbox ${r.id} no solapa btn:validate`);
    }
  }
}

const PUZZLE_IDS = ['m1_1_move', 'm1_2_add', 'm1_3_prob1', 'm1_4_xor_swap', 'm2_0_datapath', 'm2_1_fetch', 'm2_3_add_ind', 'm2_4_beq', 'm3_1_3bus', 'm6_1_call'];
const TEST_LAB_IDS = ['m2_2_rev', 'm3_2_mic1', 'm4_1_hw_vs_mp', 'm4_2_pack', 'm5_1_nano', 'm5_2_residual'];

section('2. Puzzles intactos (entran directo al puzzle sin pantalla previa)');
PB.State.reset();
PB.State.unlockAll();
for (const vp of [{ w: 390, h: 640 }, { w: 360, h: 560 }]) {
  sizeRef.w = vp.w;
  sizeRef.h = vp.h;
  app.engine.resize();
  for (const pid of PUZZLE_IDS) {
    app.loadMission(pid);
    ok(app.modalOpen === false, `[PUZZLE ${pid}] sin popup HTML`);
    ok(!app.lab.exploreMode, `[PUZZLE ${pid}] entra directo al puzzle sin explorador`);
    const fi = app.mission.fnInfo;
    ok(!!fi && !!fi.what && !!fi.before && !!fi.after && Array.isArray(fi.terms) && fi.terms.length >= 2, `[PUZZLE ${pid}] tiene fnInfo completo (what, before, after, terms)`);
    drawnTexts.length = 0;
    app.engine.render();
    checkHitboxes(`[PUZZLE ${pid} ${vp.w}x${vp.h}]`, vp.h, true);
    ok(app.engine.hitRegions.some((r) => r.id === 'btn:fninfo'), `[PUZZLE ${pid} ${vp.w}x${vp.h}] dibuja botón bajo demanda btn:fninfo`);
    if (pid === 'm2_3_add_ind') {
      ok(drawnTexts.some((t) => t.text.includes('ADD (R3), R1')), `[2.4 ${vp.w}x${vp.h}] muestra ADD (R3), R1 mientras se construye`);
    }
    if (pid === 'm6_1_call') {
      app.engine.finalTab = 'audit';
      app.engine.render();
      checkHitboxes(`[6.1-audit ${vp.w}x${vp.h}]`, vp.h, true);
      app.engine.finalTab = 'cpu';
    }
  }
}

section('2b. Modal bajo demanda "? QUÉ HACE" en funciones especiales (sin spoilers)');
sizeRef.w = 390;
sizeRef.h = 640;
app.engine.resize();
for (const [pid, symCheck] of [
  ['m1_4_xor_swap', 'XOR'],
  ['m2_1_fetch', 'WMFC'],
  ['m2_3_add_ind', '(R3)'],
  ['m2_4_beq', 'Flag Z'],
  ['m6_1_call', 'SP'],
]) {
  app.loadMission(pid);
  app.engine.render();
  ok(app.modalOpen === false, `[fnInfo ${pid}] no se abre automáticamente`);
  app.handleAction({ id: 'btn:fninfo', cx: 300, cy: 20 });
  const html = els['modal-root'].innerHTML || '';
  ok(app.modalOpen === true && app.fnInfoSeenInMission === true, `[fnInfo ${pid}] abre modal al tocar ? QUÉ HACE`);
  ok(html.includes('ANTES') && html.includes('DESPUÉS') && html.includes(symCheck), `[fnInfo ${pid}] muestra ANTES, DESPUÉS y definición de ${symCheck}`);
  ok(!html.includes('T1:') && !html.includes('T2:'), `[fnInfo ${pid}] sin spoilers de ciclos T1/T2`);
  const hintHtml = PB.Modals.renderHintModal(app, true);
  ok(hintHtml.includes('id="btn-open-fninfo"'), `[fnInfo ${pid}] también accesible desde 💡 PISTA`);
  app.closeModal();
}

section('3. Los 6 Laboratorios Tipo Test: Explorador Interactivo Animado → Test (390x640 y 360x560)');
PB.State.reset();
PB.State.unlockAll();

for (const vp of [{ w: 390, h: 640 }, { w: 360, h: 560 }]) {
  sizeRef.w = vp.w;
  sizeRef.h = vp.h;
  app.engine.resize();

  for (const lid of TEST_LAB_IDS) {
    app.loadMission(lid);
    if (vp.w === 390) {
      ok(app.modalOpen === false, `[LAB ${lid}] sin popup HTML estático`);
      ok(app.lab.exploreMode === true, `[LAB ${lid}] abre primero en modo 🔬 EXPLORAR SISTEMA`);
    }
    app.lab.exploreMode = true;
    const nTabs = PB.LabExplorers.getTabCount(app.mission.type);
    for (let tab = 0; tab < nTabs; tab++) {
      app.handleAction({ id: `exp:tab:${tab}`, cx: 100, cy: 95 });
      for (let sub = 0; sub < 6; sub++) {
        app.lab.expSub = sub;
        app.engine.time = sub * 0.7;
        drawnTexts.length = 0;
        app.engine.render();
        if (lid === 'm3_2_mic1' && tab === 2 && sub === 1 && vp.w === 390) {
          ok(drawnTexts.some((t) => t.text.includes('cargar RAM')), '[3.2 Mic-1] traduce LODD/ADDD/STOD en español');
          ok(drawnTexts.some((t) => t.text.includes('AND máscara')), '[3.2 Mic-1] traduce band()/inv() en español');
        }
      }
      checkHitboxes(`[EXP ${lid} tab${tab} ${vp.w}x${vp.h}]`, vp.h, false);
      ok(app.engine.hitRegions.some((r) => r.id === 'exp:mode:quiz'), `[EXP ${lid}] permite saltar a TEST en cualquier momento`);
    }

    // Pasar a modo TEST (exploreMode = false) y verificar todas las pestañas del test sin solapes
    app.handleAction({ id: 'exp:mode:quiz', cx: 300, cy: 68 });
    ok(app.lab.exploreMode === false, `[LAB ${lid}] cambia a modo TEST`);
    app.engine.render();
    checkHitboxes(`[QUIZ ${lid} ${vp.w}x${vp.h}]`, vp.h, true);
    ok(app.engine.hitRegions.some((r) => r.id === 'exp:mode:explore'), `[QUIZ ${lid}] mantiene pestaña 🔬 EXPLORAR arriba`);

    if (lid === 'm3_2_mic1') {
      app.lab.tab = 1; app.engine.render(); checkHitboxes(`[QUIZ 3.2B ${vp.w}x${vp.h}]`, vp.h, true);
      app.lab.tab = 2; app.engine.render(); checkHitboxes(`[QUIZ 3.2C ${vp.w}x${vp.h}]`, vp.h, true);
    }
    if (lid === 'm4_2_pack') {
      app.lab.phase = 1; app.engine.render(); checkHitboxes(`[QUIZ 4.2B ${vp.w}x${vp.h}]`, vp.h, true);
      app.lab.phase = 2; app.engine.render(); checkHitboxes(`[QUIZ 4.2C ${vp.w}x${vp.h}]`, vp.h, true);
    }
    if (lid === 'm5_1_nano') {
      app.lab.caseIdx = 1; app.engine.render(); checkHitboxes(`[QUIZ 5.1-2 ${vp.w}x${vp.h}]`, vp.h, true);
    }
  }
}

section('4. Validación diagnóstica + Resolución 3★ de las 17 misiones');
sizeRef.w = 390;
sizeRef.h = 640;
app.engine.resize();
for (const m of PB.MISSIONS) {
  app.loadMission(m.id);
  if (app.lab.exploreMode) app.lab.exploreMode = false;
  app.closeModal();

  const failed = app.validateCurrent();
  ok(failed === false, `[${m.code}] validación vacía devuelve false`);
  ok(app.failStreak >= 1 && !!app.engine.inspectedPart && !!app.engine.inspectedPart.customText, `[${m.code}] muestra diagnóstico CHIPPI al fallar`);

  if (m.solution) {
    app.program = m.solution.map((c) => ({ signals: c.signals.slice() }));
    if (m.type === 'cpu_final') { app.lab.qTech = 'nano'; app.lab.qFake = 'nanopc'; }
  } else if (m.type === 'lab_datapath') {
    app.lab.slots = { addr: 'MAR', data: 'MDR', aluA: 'MUX_Y', aluOut: 'Z', uc: 'IR' };
  } else if (m.type === 'lab_rev') {
    app.lab = Object.assign(app.lab, { instr: 'load_ind', ucInputs: ['IR', 'FLAGS', 'CLK'], mapper: 'rom_pla' });
  } else if (m.type === 'lab_mic1') {
    app.lab = Object.assign(app.lab, { tab: 0, slots: ['fetch', 'latches', 'alu', 'busc'], percBits: 5, saveBits: '35', hvWhy: 'no_par', isaVsMicro: 'isa_micro' });
  } else if (m.type === 'lab_hw_mp') {
    app.lab = Object.assign(app.lab, { c1: 'hw', c2: 'mp', ode: 'fsm_pla', rewire: true });
  } else if (m.type === 'lab_pack') {
    app.lab = Object.assign(app.lab, { phase: 0, bits15: 4, bitsA: 5, g1: 3, g2: 3, overlap: true, horiz: 'low_code' });
  } else if (m.type === 'lab_nano') {
    app.lab = Object.assign(app.lab, { caseIdx: 0, ptr0: 9, ptr1: 9, seqOk: true });
  } else if (m.type === 'lab_residual') {
    app.lab = Object.assign(app.lab, { extracted: true, wired: true, count: '59' });
  } else if (m.type === 'lab_exam') {
    const ans = {};
    PB.EXAM_DRILL.forEach((d, i) => { ans[i] = d.opts.find((o) => o.ok).id; });
    app.lab = { qIdx: 0, ans };
  }

  const passed = app.validateCurrent();
  ok(passed === true && app.failStreak === 0, `[${m.code}] supera validación con 3★`);
}

console.log(`\nResultado: ${pass} OK, ${fail} FALLOS`);
process.exit(fail > 0 ? 1 : 0);

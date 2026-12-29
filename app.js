(function (root) {
  'use strict';
  const PB = (root.PulseBoard = root.PulseBoard || {});

  const SANDBOX_MISSION = {
    id: 'sandbox', chapter: 0, code: 'SBX', type: 'cpu', mode: '1bus',
    title: 'Taller Libre (1 Bus)',
    fnLabel: 'TALLER LIBRE (1 BUS)',
    shortFn: 'SANDBOX',
    story: 'Todos los registros, ALU (+, −, ⊕, −1, +1) y RAM desbloqueados para experimentar.',
    goalText: 'Práctica libre sin límites',
    coach: 'Prueba secuencias de examen o toca cualquier chip para repasar su función.',
    par: 1, initCycles: 4, maxCycles: 8,
    showRegs: ['R0', 'R1', 'R2', 'R3', 'PC', 'SP', 'IR'],
    showMem: true,
    allowedSignals: null,
    testCases: [
      { regs: { R0: 0x0012, R1: 0x0008, R2: 0x0000, R3: 0x0300, PC: 0x0100, SP: 0x0400, IR: 0 }, ram: { 0x0100: 0xa412, 0x0300: 0x000a } },
    ],
    check: () => true,
    briefing: {
      autoShow: false,
      title: 'Laboratorio libre de CPU de 1 Bus',
      blocks: [
        { head: '🛠 EXPERIMENTA LIBREMENTE', body: 'Aquí tienes todos los registros, la ALU completa y la RAM disponibles. Toca cualquier chip para inspeccionar su función o ensaya <code>FETCH</code>, <code>CALL X</code>, <code>RET</code> y <code>SWAP 3×XOR</code>.' },
      ],
    },
    hints: ['Prueba FETCH, CALL X, RET o el intercambio con 3 XOR sobre R0 y R1.'],
  };

  function cloneCycle(c) {
    return { signals: Array.isArray(c && c.signals) ? c.signals.slice() : [] };
  }

  function defaultLabFor(m) {
    if (m.type === 'lab_datapath') {
      return { selected: 'MAR', slots: { addr: null, data: null, aluA: null, aluOut: null, uc: null } };
    }
    if (m.type === 'lab_rev') return { exploreMode: true, expTab: 0, expSub: 0, instr: null, ucInputs: [], mapper: null };
    if (m.type === 'lab_mic1') {
      return { exploreMode: true, expTab: 0, expSub: 0, tab: 0, slots: ['fetch', 'alu', 'latches', 'busc'], percBits: 4, saveBits: null, hvWhy: null, isaVsMicro: null };
    }
    if (m.type === 'lab_hw_mp') return { exploreMode: true, expTab: 0, expSub: 0, c1: null, c2: null, ode: null, rewire: false };
    if (m.type === 'lab_pack') return { exploreMode: true, expTab: 0, expSub: 0, phase: 0, bits15: 3, bitsA: 4, g1: 2, g2: 2, overlap: false, horiz: null };
    if (m.type === 'lab_nano') return { exploreMode: true, expTab: 0, expSub: 0, caseIdx: 0, ptr0: 8, ptr1: 8, seqOk: false };
    if (m.type === 'lab_residual') return { exploreMode: true, expTab: 0, expSub: 0, extracted: false, wired: false, count: null };
    if (m.type === 'cpu_final') return { qTech: null, qFake: null };
    if (m.type === 'lab_exam') return { qIdx: 0, ans: {} };
    return {};
  }

  function guideLabFor(m) {
    if (m.type === 'lab_datapath') {
      return { selected: 'IR', slots: { addr: 'MAR', data: 'MDR', aluA: 'MUX_Y', aluOut: 'Z', uc: 'IR' } };
    }
    if (m.type === 'lab_rev') return { instr: 'load_ind', ucInputs: ['IR', 'FLAGS', 'CLK'], mapper: 'rom_pla' };
    if (m.type === 'lab_mic1') {
      return { tab: 0, slots: ['fetch', 'latches', 'alu', 'busc'], percBits: 5, saveBits: '35', hvWhy: 'no_par', isaVsMicro: 'isa_micro' };
    }
    if (m.type === 'lab_hw_mp') return { c1: 'hw', c2: 'mp', ode: 'fsm_pla', rewire: true };
    if (m.type === 'lab_pack') return { phase: 0, bits15: 4, bitsA: 5, g1: 3, g2: 3, overlap: true, horiz: 'low_code' };
    if (m.type === 'lab_nano') return { caseIdx: 0, ptr0: 9, ptr1: 9, seqOk: true };
    if (m.type === 'lab_residual') return { extracted: true, wired: true, count: '59' };
    if (m.type === 'lab_exam') {
      const ans = {};
      (PB.EXAM_DRILL || []).forEach((d, i) => {
        const right = d.opts.find((o) => o.ok);
        if (right) ans[i] = right.id;
      });
      return { qIdx: 0, ans };
    }
    return null;
  }

  class AppController {
    constructor() {
      this.el = {};
      this.mission = PB.MISSIONS[0];
      this.sandboxMode = false;
      this.program = [{ signals: [] }];
      this.selectedCycle = 0;
      this.lab = {};
      this.hintLevel = 0;
      this.failStreak = 0;
      this.fnInfoSeenInMission = false;
      this.playTimer = null;
      this.sim = null;
      this.engine = null;
      this.tutorial = new PB.Tutorial();
      this.modalOpen = false;
      this.dragMoved = false;
    }

    init() {
      PB.State.load();
      this.el = {
        canvas: document.getElementById('game-canvas'),
        hudMission: document.getElementById('hud-mission'),
        hudNbCnt: document.getElementById('hud-nb-cnt'),
        btnMap: document.getElementById('btn-map'),
        btnNotebook: document.getElementById('btn-notebook'),
        btnHint: document.getElementById('btn-hint'),
        btnMusic: document.getElementById('btn-music'),
        btnAudio: document.getElementById('btn-audio'),
        modalRoot: document.getElementById('modal-root'),
      };

      this.engine = new PB.CanvasEngine(this.el.canvas);
      this.engine.attachApp(this);

      this.bindHud();
      this.bindCanvasInput();
      this.bindModal();

      const savedId = PB.State.get().activeMissionId;
      const startId = savedId && PB.State.isUnlocked(savedId) ? savedId : PB.MISSIONS[0].id;
      this.loadMission(startId);
    }

    getHitbox(id) {
      return this.engine ? this.engine.getHitbox(id) : null;
    }

    bindHud() {
      this.el.btnAudio.addEventListener('click', () => {
        PB.State.toggleMute();
        PB.Audio.syncBgm();
        this.updateHud();
      });
      if (this.el.btnMusic) {
        this.el.btnMusic.addEventListener('click', () => {
          PB.State.toggleMusic();
          PB.Audio.syncBgm();
          if (!PB.State.isMusicMuted()) PB.Audio.pop();
          this.updateHud();
        });
      }
      this.el.btnMap.addEventListener('click', () => {
        PB.Audio.click();
        this.stopPlay();
        this.closeModal();
        this.engine.viewMode = this.engine.viewMode === 'map' ? 'play' : 'map';
        this.updateHud();
      });
      this.el.btnNotebook.addEventListener('click', () => {
        PB.Audio.click();
        this.openModal(PB.Modals.renderNotebookModal(this.mission));
      });
      this.el.btnHint.addEventListener('click', () => {
        PB.Audio.click();
        this.openHintModal(true);
      });
    }

    openHintModal(ensureHint) {
      if (ensureHint && this.hintLevel === 0) this.hintLevel = 1;
      const hasSol = !!(this.mission.solution || guideLabFor(this.mission));
      this.openModal(PB.Modals.renderHintModal(this, hasSol));
    }

    bindCanvasInput() {
      const c = this.el.canvas;
      const toLocal = (e) => {
        const r = c.getBoundingClientRect();
        return { x: e.clientX - r.left, y: e.clientY - r.top };
      };

      c.addEventListener('pointerdown', (e) => {
        if (this.modalOpen) return;
        PB.Audio.unlock();
        const pt = toLocal(e);
        const hit = this.engine.hitTest(pt.x, pt.y);
        if (!hit) return;
        this.engine.pressedId = hit.id;
        this.dragMoved = false;

        // Permitir arrastrar cables desde cualquier pin *_out en modo 1 bus
        if (this.engine.viewMode === 'play' && hit.id.startsWith('pin:') && hit.sig && hit.sig.endsWith('_out') && this.mission.mode === '1bus') {
          this.engine.dragState = { fromId: hit.id, sig: hit.sig, x: hit.cx, y: hit.cy, curX: pt.x, curY: pt.y };
        }
      });

      c.addEventListener('pointermove', (e) => {
        if (!this.engine.dragState) return;
        const pt = toLocal(e);
        this.engine.dragState.curX = pt.x;
        this.engine.dragState.curY = pt.y;
        const dist = Math.hypot(pt.x - this.engine.dragState.x, pt.y - this.engine.dragState.y);
        if (dist > 14) this.dragMoved = true;
      });

      const endPtr = (e) => {
        const pt = toLocal(e);
        const drag = this.engine.dragState;
        const pressed = this.engine.pressedId;
        this.engine.dragState = null;
        this.engine.pressedId = null;
        if (this.modalOpen) return;

        // Soltar cable arrastrado sobre un pin IN (o chispazo suave si intenta OUT -> OUT)
        if (drag && this.dragMoved) {
          const drop = this.engine.hitTest(pt.x, pt.y);
          if (drop && drop.sig && drop.sig.endsWith('_in')) {
            this.enableSig(drag.sig);
            this.enableSig(drop.sig);
            PB.Audio.snap();
            this.engine.px.burst(drop.cx, drop.cy, 14, '#9ef0cb', 95);
            this.tutorial.onEvent('wire_connected', this);
            this.tutorial.onEvent('pin_toggle', this);
            return;
          }
          if (drop && drop.sig && drop.sig.endsWith('_out') && drop.sig !== drag.sig) {
            PB.Audio.warn();
            this.engine.px.burst(drop.cx, drop.cy, 10, '#ff6b6b', 80);
            this.engine.px.floatText(drop.cx, drop.cy - 10, '¡OUT → IN!', '#ff6b6b');
            this.engine.showTip('⚡ CABLE INVÁLIDO', 'Dos salidas OUT chocan en el bus. Arrastra siempre desde un OUT hasta un pin IN verde.', 4.5);
            return;
          }
          return;
        }

        const hit = this.engine.hitTest(pt.x, pt.y) || (pressed ? this.getHitbox(pressed) : null);
        if (hit) this.handleAction(hit);
      };

      c.addEventListener('pointerup', endPtr);
      c.addEventListener('pointercancel', endPtr);
    }

    enableSig(sig) {
      const cyc = this.program[this.selectedCycle];
      if (!cyc.signals.includes(sig)) {
        cyc.signals.push(sig);
        this.saveProg();
      }
    }

    handleAction(hit) {
      const id = hit.id;

      // ===== Acciones de los Exploradores Interactivos (solo en los 6 labs tipo test) =====
      if (id === 'exp:mode:explore') {
        PB.Audio.click();
        this.lab.exploreMode = true;
        this.engine.inspectedPart = null;
        this.saveLab();
        return;
      }
      if (id === 'exp:mode:quiz') {
        PB.Audio.ok();
        this.lab.exploreMode = false;
        this.engine.inspectedPart = null;
        this.saveLab();
        return;
      }
      if (id.startsWith('exp:tab:')) {
        PB.Audio.click();
        this.lab.expTab = Number(id.slice(8));
        this.lab.expSub = 0;
        this.saveLab();
        return;
      }
      if (id.startsWith('exp:sub:')) {
        PB.Audio.snap();
        this.lab.expSub = Number(id.slice(8));
        this.saveLab();
        return;
      }
      if (id === 'exp:prev') {
        PB.Audio.click();
        this.lab.expTab = Math.max(0, (this.lab.expTab || 0) - 1);
        this.lab.expSub = 0;
        this.saveLab();
        return;
      }
      if (id === 'exp:next') {
        const cnt = PB.LabExplorers ? PB.LabExplorers.getTabCount(this.mission.type) : 1;
        const cur = this.lab.expTab || 0;
        if (cur < cnt - 1) {
          PB.Audio.click();
          this.lab.expTab = cur + 1;
          this.lab.expSub = 0;
        } else {
          PB.Audio.ok();
          this.lab.exploreMode = false;
        }
        this.saveLab();
        return;
      }

      // Acciones del Mapa Visual en Canvas
      if (id === 'map:resume') {
        PB.Audio.click();
        this.engine.viewMode = 'play';
        this.updateHud();
        return;
      }
      if (id === 'map:list') {
        PB.Audio.click();
        this.openModal(PB.Modals.renderMapModal(this));
        return;
      }
      if (id === 'map:unlock') {
        PB.Audio.ok();
        PB.State.unlockAll();
        this.engine.px.confetti(this.engine.w, this.engine.h, 36);
        this.updateHud();
        return;
      }
      if (id === 'map:sandbox') {
        PB.Audio.click();
        this.engine.viewMode = 'play';
        this.loadSandbox();
        return;
      }
      if (id === 'map:exam') {
        PB.Audio.click();
        if (PB.State.isUnlocked('m6_2_exam')) {
          this.engine.viewMode = 'play';
          this.loadMission('m6_2_exam');
        }
        return;
      }
      if (id.startsWith('map:go:')) {
        const mid = id.slice(7);
        if (!PB.State.isUnlocked(mid)) {
          PB.Audio.warn();
          this.engine.px.floatText(hit.cx, hit.cy - 8, '🔒 BLOQUEADO', '#ffbe0b');
          return;
        }
        PB.Audio.click();
        this.engine.viewMode = 'play';
        this.loadMission(mid);
        return;
      }

      // Inspector táctil de chips
      if (id === 'inspect:clear') {
        PB.Audio.click();
        this.engine.inspectedPart = null;
        return;
      }
      if (id.startsWith('inspect:')) {
        const key = id.slice(8);
        PB.Audio.inspect();
        this.engine.inspectChip(key);
        return;
      }

      if (id === 'tut:skip') {
        PB.Audio.click();
        this.tutorial.skip();
        return;
      }
      if (id === 'tab:cpu' || id === 'tab:audit') {
        PB.Audio.click();
        this.engine.finalTab = id === 'tab:audit' ? 'audit' : 'cpu';
        return;
      }
      if (id.startsWith('pin:') && hit.sig) {
        this.engine.inspectedPart = null;
        const cyc = this.program[this.selectedCycle];
        const i = cyc.signals.indexOf(hit.sig);
        if (i >= 0) cyc.signals.splice(i, 1);
        else cyc.signals.push(hit.sig);
        PB.Audio.snap();
        this.engine.px.burst(hit.cx, hit.cy, 7, i >= 0 ? '#dce6ef' : '#fff176', 65);
        this.saveProg();
        this.tutorial.onEvent('pin_toggle', this);
        return;
      }
      if (id === 'btn:fninfo') {
        PB.Audio.click();
        this.fnInfoSeenInMission = true;
        this.openModal(PB.Modals.renderFuncInfoModal(this.mission));
        return;
      }
      if (id === 'btn:guide') { PB.Audio.click(); this.openHintModal(true); return; }
      if (id === 'rev:play3') {
        PB.Audio.click();
        this.stopPlay();
        if (this.sim.cycleIndex >= (this.mission.demoSeq || []).length) this.resetSim();
        this.stepOnce();
        this.playTimer = setInterval(() => {
          const seqLen = (this.mission.demoSeq || []).length;
          if (this.sim.halted || this.sim.finished || this.sim.cycleIndex >= seqLen) {
            this.stopPlay();
            return;
          }
          this.stepOnce();
        }, 650);
        return;
      }
      if (id === 'btn:reset') { PB.Audio.click(); this.resetSim(); return; }
      if (id === 'btn:step') { this.stepOnce(); return; }
      if (id === 'btn:play') { this.togglePlay(); return; }
      if (id === 'btn:validate') { this.validateCurrent(); return; }
      if (id === 'cyc:add') {
        if (this.program.length < (this.mission.maxCycles || 8)) {
          this.program.push({ signals: [] });
          this.selectedCycle = this.program.length - 1;
          PB.Audio.click();
          this.saveProg();
        }
        return;
      }
      if (id === 'cyc:del') {
        if (this.program.length > 1) {
          this.program.pop();
          this.selectedCycle = Math.min(this.selectedCycle, this.program.length - 1);
          PB.Audio.click();
          this.saveProg();
        }
        return;
      }
      if (id.startsWith('cyc:')) {
        this.selectedCycle = Number(id.slice(4));
        PB.Audio.click();
        return;
      }

      // Laboratorio 2.1: Montaje del Datapath
      if (id.startsWith('dp:tray:')) {
        this.lab.selected = id.slice(8);
        PB.Audio.click();
        this.tutorial.onEvent('lab_action', this);
        this.saveLab();
        return;
      }
      if (id === 'dp:clear') {
        this.lab.slots = { addr: null, data: null, aluA: null, aluOut: null, uc: null };
        this.lab.selected = 'MAR';
        PB.Audio.click();
        this.saveLab();
        return;
      }
      if (id.startsWith('dp:slot:')) {
        const slotKey = id.slice(8);
        const sel = this.lab.selected || 'MAR';
        this.lab.slots = this.lab.slots || {};
        this.lab.slots[slotKey] = sel;
        const expectMap = { addr: 'MAR', data: 'MDR', aluA: 'MUX_Y', aluOut: 'Z', uc: 'IR' };
        const whyWrong = {
          addr: 'Ese zócalo ataca el Bus de Direcciones de RAM: necesita MAR.',
          data: 'Ese zócalo conecta el Bus de Datos de RAM con el Bus Único: necesita MDR.',
          aluA: 'La entrada A de la ALU necesita el retenedor Y + MUX (+4).',
          aluOut: 'La salida de la ALU necesita el registro Z con triestado al Bus.',
          uc: 'El zócalo que entrega el opcode a la Unidad de Control necesita IR.',
        };
        if (expectMap[slotKey] === sel) {
          PB.Audio.solder();
          this.engine.px.burst(hit.cx, hit.cy, 14, '#ffbe0b', 95);
          const order = ['MAR', 'MDR', 'MUX_Y', 'Z', 'IR'];
          const next = order.find((k) => {
            const sk = Object.keys(expectMap).find((s) => expectMap[s] === k);
            return this.lab.slots[sk] !== k;
          });
          if (next) this.lab.selected = next;
        } else {
          PB.Audio.warn();
          this.engine.px.burst(hit.cx, hit.cy, 8, '#ff6b6b', 70);
          this.engine.showTip('🔧 ZÓCALO INCORRECTO', whyWrong[slotKey], 4.5);
        }
        this.tutorial.onEvent('lab_action', this);
        this.saveLab();
        return;
      }

      // Laboratorio 6.2: Simulacro Oficial UGR
      if (id.startsWith('exam:q:')) {
        this.lab.qIdx = Number(id.slice(7));
        PB.Audio.click();
        this.saveLab();
        return;
      }
      if (id === 'exam:prev' || id === 'exam:next') {
        const len = (PB.EXAM_DRILL || []).length;
        const d = id === 'exam:next' ? 1 : -1;
        this.lab.qIdx = ((this.lab.qIdx || 0) + d + len) % len;
        PB.Audio.click();
        this.saveLab();
        return;
      }
      if (id.startsWith('exam:opt:')) {
        const optId = id.slice(9);
        const qIdx = this.lab.qIdx || 0;
        this.lab.ans = this.lab.ans || {};
        this.lab.ans[qIdx] = optId;
        const item = (PB.EXAM_DRILL || [])[qIdx];
        const opt = item && item.opts.find((o) => o.id === optId);
        if (opt && opt.ok) {
          PB.Audio.snap();
          this.engine.px.burst(hit.cx, hit.cy, 12, '#9ef0cb', 85);
        } else {
          PB.Audio.warn();
        }
        this.saveLab();
        return;
      }

      // Acciones genéricas de laboratorio
      if (id.startsWith('lab:')) {
        const [, k, v] = id.split(':');
        this.lab[k] = (k === 'phase' || k === 'caseIdx' || k === 'tab') ? Number(v) : v;
        PB.Audio.click();
        this.tutorial.onEvent('lab_action', this);
        this.saveLab();
        return;
      }
      if (id.startsWith('labtog:')) {
        const [, k, v] = id.split(':');
        this.lab[k] = this.lab[k] || [];
        const idx = this.lab[k].indexOf(v);
        if (idx >= 0) this.lab[k].splice(idx, 1);
        else this.lab[k].push(v);
        PB.Audio.click();
        this.tutorial.onEvent('lab_action', this);
        this.saveLab();
        return;
      }
      if (id.startsWith('labflip:')) {
        const k = id.slice(8);
        this.lab[k] = !this.lab[k];
        if (k === 'rewire' && this.lab[k]) {
          PB.Audio.spark();
          this.engine.px.burst(this.engine.w * 0.27, 120, 14, '#ff6b6b', 95);
        } else {
          PB.Audio.snap();
        }
        this.tutorial.onEvent('lab_action', this);
        this.saveLab();
        return;
      }
      if (id.startsWith('labstep:')) {
        const [, k, d] = id.split(':');
        const cur = this.lab[k] !== undefined ? this.lab[k] : 4;
        this.lab[k] = Math.max(1, Math.min(12, cur + Number(d)));
        PB.Audio.click();
        this.tutorial.onEvent('lab_action', this);
        this.saveLab();
        return;
      }
      if (id.startsWith('labcyc:')) {
        const i = Number(id.slice(7));
        const order = ['fetch', 'latches', 'alu', 'busc'];
        this.lab.slots[i] = order[(order.indexOf(this.lab.slots[i]) + 1) % order.length];
        PB.Audio.click();
        this.tutorial.onEvent('lab_action', this);
        this.saveLab();
      }
    }

    bindModal() {
      this.el.modalRoot.addEventListener('click', (e) => {
        if (e.target === this.el.modalRoot && Date.now() - (this.modalOpenedAt || 0) < 350) {
          return;
        }
        if (e.target === this.el.modalRoot || e.target.closest('[data-close-modal]')) {
          PB.Audio.click(); this.closeModal(); return;
        }
        if (e.target.closest('#btn-go-canvas-map')) {
          PB.Audio.click();
          this.closeModal();
          this.engine.viewMode = 'map';
          this.updateHud();
          return;
        }
        const go = e.target.closest('[data-go-mission]');
        if (go) {
          const mid = go.dataset.goMission;
          if (!PB.State.isUnlocked(mid)) return;
          PB.Audio.click();
          this.closeModal();
          this.engine.viewMode = 'play';
          this.loadMission(mid);
          return;
        }
        if (e.target.closest('#btn-open-fninfo')) {
          PB.Audio.click();
          this.fnInfoSeenInMission = true;
          this.openModal(PB.Modals.renderFuncInfoModal(this.mission));
          return;
        }
        if (e.target.closest('#btn-open-explorer')) {
          PB.Audio.click();
          this.closeModal();
          this.lab.exploreMode = true;
          this.saveLab();
          return;
        }
        if (e.target.closest('#btn-unlock-all')) {
          PB.Audio.ok();
          PB.State.unlockAll();
          this.updateHud();
          this.openModal(PB.Modals.renderMapModal(this));
          return;
        }
        if (e.target.closest('#btn-open-sandbox')) {
          PB.Audio.click();
          this.closeModal();
          this.engine.viewMode = 'play';
          this.loadSandbox();
          return;
        }
        if (e.target.closest('#btn-reset-all')) {
          PB.Audio.click();
          PB.State.reset();
          this.closeModal();
          this.engine.viewMode = 'play';
          this.loadMission(PB.MISSIONS[0].id);
          return;
        }
        if (e.target.closest('#btn-brief-to-hint')) {
          PB.Audio.click();
          this.openHintModal(true);
          return;
        }
        if (e.target.closest('#btn-more-hint')) {
          PB.Audio.click();
          this.hintLevel = Math.min((this.mission.hints || []).length, this.hintLevel + 1);
          this.openHintModal(true);
          return;
        }
        if (e.target.closest('#btn-replay-tut')) {
          PB.Audio.pop();
          this.closeModal();
          this.engine.viewMode = 'play';
          this.resetSim();
          this.tutorial.startFor(this.mission.id, true);
          return;
        }
        if (e.target.closest('#btn-apply-sol')) {
          PB.Audio.ok();
          if (this.mission.solution) {
            this.program = this.mission.solution.map(cloneCycle);
            this.selectedCycle = 0;
            this.saveProg();
            this.resetSim();
          } else {
            const g = guideLabFor(this.mission);
            if (g) {
              this.lab = Object.assign({}, this.lab, g, { exploreMode: false });
              this.saveLab();
              this.engine.inspectedPart = null;
            }
          }
          this.closeModal();
        }
      });
    }

    loadMission(missionId) {
      this.stopPlay();
      const m = PB.MISSIONS.find((x) => x.id === missionId) || PB.MISSIONS[0];
      this.sandboxMode = false;
      this.mission = m;
      this.hintLevel = 0;
      this.failStreak = 0;
      this.fnInfoSeenInMission = false;
      this.engine.finalTab = 'cpu';
      PB.State.get().activeMissionId = m.id;
      PB.State.save();

      const savedP = PB.State.getProgram(m.id);
      this.program = savedP && savedP.length
        ? savedP.map(cloneCycle)
        : Array.from({ length: m.initCycles || 1 }, () => ({ signals: [] }));
      this.selectedCycle = 0;
      this.lab = Object.assign(defaultLabFor(m), PB.State.getLab(m.id) || {});
      // En los 6 laboratorios tipo test, abrir la 1.ª vez el explorador visual interactivo antes de preguntar
      if (PB.LabExplorers && PB.LabExplorers.hasExplorer(m) && !PB.State.isLessonSeen(m.id)) {
        this.lab.exploreMode = true;
        this.lab.expTab = 0;
        this.lab.expSub = 0;
        PB.State.markLessonSeen(m.id);
        this.saveLab();
      }

      const tc = m.testCases ? m.testCases[0] : m.initCase || { regs: {}, ram: {} };
      this.sim = new PB.CpuSim(m.mode || '1bus', tc);
      this.engine.clearEffects();
      this.engine.px.clear();

      // Animación de caída y soldadura con chispas doradas la primera vez que se estrenan chips
      if (m.newParts && !PB.State.isSoldered(m.id)) {
        PB.State.markSoldered(m.id);
        this.engine.triggerSolderIntro(m.newParts);
      } else {
        this.engine.solderDrops = {};
      }

      this.tutorial.startFor(m.id, false);
      this.updateHud();
    }

    loadSandbox() {
      this.stopPlay();
      this.sandboxMode = true;
      this.mission = SANDBOX_MISSION;
      this.hintLevel = 0;
      this.failStreak = 0;
      this.fnInfoSeenInMission = false;
      this.program = Array.from({ length: 4 }, () => ({ signals: [] }));
      this.selectedCycle = 0;
      this.lab = {};
      this.sim = new PB.CpuSim('1bus', SANDBOX_MISSION.testCases[0]);
      this.engine.clearEffects();
      this.engine.solderDrops = {};
      this.tutorial.active = false;
      this.updateHud();
    }

    saveProg() {
      if (!this.sandboxMode && (this.mission.type === 'cpu' || this.mission.type === 'cpu_final')) {
        PB.State.setProgram(this.mission.id, this.program.map(cloneCycle));
      }
    }

    saveLab() {
      if (!this.sandboxMode) PB.State.setLab(this.mission.id, this.lab);
    }

    updateHud() {
      const st = PB.State.get();
      const total = PB.State.getTotalStars();
      const maxS = PB.MISSIONS.length * 3;
      const nbTotal = PB.NOTEBOOK.length;
      const nbCnt = PB.State.isNotebookReadable
        ? PB.NOTEBOOK.filter((n) => PB.State.isNotebookReadable(n.id)).length
        : (st.freeMode || st.certified ? nbTotal : st.notebookUnlocked.length);

      if (this.engine && this.engine.viewMode === 'map') {
        this.el.hudMission.textContent = `▶ VOLVER · ★ ${total}/${maxS}`;
      } else {
        this.el.hudMission.textContent = this.sandboxMode ? 'MAPA · SANDBOX' : `MAPA ${this.mission.code} · ★ ${total}/${maxS}`;
      }
      this.el.hudNbCnt.textContent = `${nbCnt}/${nbTotal}`;
      if (this.el.btnHint) {
        this.el.btnHint.classList.toggle('attention', this.failStreak > 0);
      }
      this.el.btnAudio.innerHTML = PB.Modals.renderAudioIcon(st.muted);
      this.el.btnAudio.classList.toggle('off', !!st.muted);
      if (this.el.btnMusic) {
        const mOff = !!st.muted || !!st.musicMuted;
        this.el.btnMusic.textContent = PB.Modals.renderMusicIcon(mOff);
        this.el.btnMusic.classList.toggle('off', mOff);
      }
    }

    resetSim() {
      this.stopPlay();
      const tc = this.mission.testCases ? this.mission.testCases[0] : this.mission.initCase || { regs: {}, ram: {} };
      this.sim.reset(tc);
      this.engine.clearEffects();
    }

    stepOnce() {
      if (this.sim.halted || this.sim.finished) this.resetSim();
      const seq = this.mission.type === 'lab_rev' ? this.mission.demoSeq : this.program;
      const idx = this.sim.cycleIndex;
      if (idx >= seq.length) {
        this.stopPlay();
        this.engine.px.floatText(this.engine.w * 0.5, this.engine.h * 0.45, 'FIN SECUENCIA', '#ffbe0b');
        return;
      }
      PB.Audio.step();
      const res = this.sim.step(seq[idx]);
      this.engine.triggerStep(res);
      if (!res.ok) {
        this.stopPlay();
        PB.Audio.spark();
        this.tutorial.onEvent('short_circuit', this);
      } else {
        PB.Audio.transfer();
        this.tutorial.onEvent('step_ok', this);
      }
      if (this.mission.type !== 'lab_rev') this.selectedCycle = idx;
    }

    togglePlay() {
      if (this.playTimer) { this.stopPlay(); return; }
      this.stepOnce();
      this.playTimer = setInterval(() => {
        if (this.sim.halted || this.sim.finished || this.sim.cycleIndex >= this.program.length) {
          this.stopPlay();
          return;
        }
        this.stepOnce();
      }, 720);
    }

    stopPlay() {
      if (this.playTimer) { clearInterval(this.playTimer); this.playTimer = null; }
    }

    recordFail(floatTxt, tipTitle, tipMsg, floatCol) {
      this.failStreak++;
      this.updateHud();
      PB.Audio.fail();
      this.engine.px.floatText(this.engine.w * 0.5, this.engine.h * 0.34, floatTxt, floatCol || '#ff6b6b');
      if (tipMsg) {
        this.engine.showTip(tipTitle || '💡 REVISA ESTE PUNTO', tipMsg, 8.0, 'warn');
      }
      return false;
    }

    validateCurrent() {
      this.stopPlay();
      const m = this.mission;
      if (m.type === 'cpu' || m.type === 'cpu_final') {
        const allSigs = this.program.reduce((acc, c) => acc.concat(c.signals || []), []);
        if (allSigs.length === 0) {
          return this.recordFail('SIN SEÑALES', '💡 PLACA VACÍA', `Activa las señales de ${m.shortFn || m.title} en T1..T${this.program.length} (o pulsa 📖 GUÍA / 💡 PISTA arriba).`);
        }
        const cases = m.testCases || [];
        for (let i = 0; i < cases.length; i++) {
          const tc = cases[i];
          const ts = new PB.CpuSim(m.mode || '1bus', tc);
          const run = ts.runProgram(this.program);
          if (!run.ok) {
            this.sim = ts;
            this.failStreak++;
            this.updateHud();
            this.engine.triggerStep(run.error);
            PB.Audio.spark();
            this.tutorial.onEvent('short_circuit', this);
            return false;
          }
          if (!m.check(ts, tc)) {
            this.sim = ts;
            let diag = m.failHint || 'Revisa tu secuencia de señales.';
            const needsEnd = m.allowedSignals && m.allowedSignals.includes('END');
            if (needsEnd && !ts.finished) {
              diag = '¡Te falta activar la señal END en el último ciclo para cerrar la instrucción! ' + diag;
            } else if (m.id === 'm2_4_beq' && i === 1) {
              diag = 'Pasó el caso R1==R2, pero falló R1≠R2: tras restar R1−R2 debes poner IF Z=0 en T3 para cortar si son distintos.';
            } else if (m.showMem && !allSigs.includes('WMFC')) {
              diag = 'Falta WMFC: sin esperar a la memoria (WMFC), el dato de RAM no termina de transferirse con MDR.';
            }
            return this.recordFail(`TEST ${i + 1} INCOMPLETO`, `💡 REVISA ${m.shortFn || m.code}`, diag + ' (Toca 💡 PISTA si quieres ver los pasos).');
          }
        }
        if (m.type === 'cpu_final') {
          if (this.lab.qTech !== 'nano') {
            this.engine.finalTab = 'audit';
            return this.recordFail('AUDITORÍA 2024 (#1)', '💡 PESTAÑA 2 · PREGUNTA 1', 'En el Ex. 2024, Nanoprogramación baja la ROM de 180.000 b a 46.200 b, mucho menos que Control Residual (140.900 b).', '#ffbe0b');
          }
          if (this.lab.qFake !== 'nanopc') {
            this.engine.finalTab = 'audit';
            return this.recordFail('AUDITORÍA 2024 (#2)', '💡 PESTAÑA 2 · PREGUNTA 2', 'El Control Residual sí existe (lo usaste en 5.2). El término trampa inventado es "Nano-PC", porque nM no tiene PC propio.', '#ffbe0b');
          }
        }
        const used = Math.max(1, this.program.filter((c) => c.signals.length > 0).length);
        const stars = used <= m.par ? 3 : used <= m.par + 1 ? 2 : 1;
        this.sim = new PB.CpuSim(m.mode || '1bus', cases[0]);
        this.sim.runProgram(this.program);
        this.engine.clearEffects();
        this.completeMission(m, stars);
        return true;
      }

      if (m.type === 'lab_datapath') {
        const s = this.lab.slots || {};
        const checks = [
          ['addr', 'MAR', 'Zócalo → Dir RAM necesita MAR (Memory Address Register) para enviar direcciones a la RAM.'],
          ['data', 'MDR', 'Zócalo ↔ Dato RAM necesita MDR / MBR como buzón bidireccional de datos entre RAM y Bus Único.'],
          ['aluA', 'MUX_Y', 'La entrada A de la ALU necesita Y + MUX (+4) para retener el 1.er operando o sumar +4 al PC.'],
          ['aluOut', 'Z', 'La salida de la ALU necesita Z para guardar el resultado sin chocar con el Bus Único.'],
          ['uc', 'IR', 'El zócalo conectado a la UC necesita IR para entregar el código de operación (opcode).'],
        ];
        for (const [k, exp, msg] of checks) {
          if (s[k] !== exp) {
            return this.recordFail('REVISA UN ZÓCALO', '🔧 ZÓCALO PENDIENTE', msg);
          }
        }
        this.completeMission(m, 3);
        return true;
      }

      if (m.type === 'lab_rev') {
        if (this.lab.instr !== 'load_ind') {
          return this.recordFail('REVISA PRUEBA 1', '💡 PRUEBA 1 · TRAZA T1..T3', 'Mira la traza: MAR←R1 usa R1 como dirección, Read+WMFC lee RAM[R1] a MDR y R2←MDR lo guarda en R2 → eso es LOAD (R1) → R2.');
        }
        const arr = this.lab.ucInputs || [];
        if (arr.includes('PC')) {
          return this.recordFail('REVISA PRUEBA 2', '💡 PRUEBA 2 · TRAMPA DEL PC', '¡Ojo! El PC NO entra a la UC: vive en el datapath apuntando a RAM. A la UC entran: IR (opcode), Flags ALU y Reloj CLK.');
        }
        if (arr.includes('TRISTATE')) {
          return this.recordFail('REVISA PRUEBA 2', '💡 PRUEBA 2 · TRIESTADO SALE', 'Las señales Triestado (*_out) son SALIDAS que la UC envía hacia los registros, no entradas. Marca las 3 entradas: IR, Flags y CLK.');
        }
        if (arr.includes('PORTS')) {
          return this.recordFail('REVISA PRUEBA 2', '💡 PRUEBA 2 · PUERTOS E/S', 'Los Puertos de E/S están fuera de la CPU. Las 3 señales que ENTRAN a la UC son: IR (opcode), Flags ALU y Reloj CLK.');
        }
        const ins = arr.slice().sort().join(',');
        if (ins !== 'CLK,FLAGS,IR') {
          return this.recordFail('MARCA LAS 3 ENTRADAS', '💡 PRUEBA 2 · FALTAN ENTRADAS', 'Debes marcar exactamente 3 entradas a la UC: qué instrucción es (IR), cómo dio la ALU (Flags) y el pulso de tiempo (Reloj CLK).');
        }
        if (this.lab.mapper !== 'rom_pla') {
          return this.recordFail('REVISA PRUEBA 3', '💡 PRUEBA 3 · TRADUCTOR f(IR)', 'Un contador solo suma +1; para saltar de cualquier opcode en IR a su dirección inicial de microprograma f(IR) se usa una Memoria ROM / PLA.');
        }
        this.completeMission(m, 3);
        return true;
      }

      if (m.type === 'lab_mic1') {
        const expA = [
          ['fetch', 'φ1 (1.er paso): antes de mover ningún registro hay que leer la microinstrucción de la ROM (Fetch μinst).'],
          ['latches', 'φ2 (2.º paso): ya con la μinstrucción leída, los registros vuelcan operandos a los Latches A/B ante la ALU.'],
          ['alu', 'φ3 (3.er paso): con A y B listos, operan la ALU y el Desplazador (y se carga MAR si toca RAM).'],
          ['busc', 'φ4 (4.º paso): el resultado sale por el Bus C al registro destino/MBR y se calcula el siguiente μPC.'],
        ];
        for (let i = 0; i < 4; i++) {
          if (this.lab.slots[i] !== expA[i][0]) {
            this.lab.tab = 0;
            return this.recordFail(`REVISA φ${i + 1} (PESTAÑA A)`, `💡 SUBCICLO φ${i + 1} INCORRECTO`, expA[i][1]);
          }
        }
        if (this.lab.percBits !== 5) {
          this.lab.tab = 1;
          return this.recordFail('REVISA BUS C (PEST. B)', '💡 PESTAÑA B · BIT PERC', 'Con 4 bits (0..15) siempre sobrescribirías algún registro en Bus C. Al añadir 1 bit PERC (permiso escritura) necesitas 4 + 1 = 5 bits.', '#ffbe0b');
        }
        if (this.lab.saveBits !== '35') {
          this.lab.tab = 1;
          return this.recordFail('REVISA AHORRO (PEST. B)', '💡 PESTAÑA B · RESTA DE BITS', 'Sin codificar: 16×3 = 48 bits. Codificado: A(4b) + B(4b) + C(4b + 1b PERC) = 13 bits → Ahorro = 48 − 13 = 35 bits.', '#ffbe0b');
        }
        if (this.lab.hvWhy !== 'no_par') {
          this.lab.tab = 2;
          return this.recordFail('REVISA PREG. 1 (PEST. C)', '💡 PESTAÑA C · VERTICAL 12b', 'Al comprimir de 32 bits (Horizontal) a 12 bits (Vertical) pierdes paralelismo: solo cabe 1 acción por línea, por eso la divide en 2.', '#ffbe0b');
        }
        if (this.lab.isaVsMicro !== 'isa_micro') {
          this.lab.tab = 2;
          return this.recordFail('REVISA PREG. 2 (PEST. C)', '💡 PESTAÑA C · 2 NIVELES', 'En Mic-1, LODD/ADDD/STOD son instrucciones ensamblador (ASM) del programa en RAM; band()/inv() son microórdenes del microcódigo.', '#ffbe0b');
        }
        this.completeMission(m, 3);
        return true;
      }

      if (m.type === 'lab_hw_mp') {
        if (this.lab.c1 !== 'hw') {
          return this.recordFail('REVISA DECISIÓN 1', '💡 RISC + MÁX. VELOCIDAD', 'Un procesador RISC sencillo que prioriza velocidad pura usa UC Cableada (circuito FSM/PLA sin accesos a ROM).');
        }
        if (this.lab.c2 !== 'mp') {
          return this.recordFail('REVISA DECISIÓN 2', '💡 CISC + FLEXIBILIDAD', 'Un CISC complejo que requiere ampliaciones y parches necesita UC Microprogramada (basta editar palabras en la ROM).');
        }
        if (this.lab.ode !== 'fsm_pla') {
          return this.recordFail('REVISA MÉTODO ODE', '💡 QUÉ ES EL MÉTODO ODE', 'ODE es el diseño de una UC CABLEADA (sin ROM ni nanoprogramación): FSM → Lenguaje → Tabla verdad → Minimización → PLA.');
        }
        this.completeMission(m, 3);
        return true;
      }

      if (m.type === 'lab_pack') {
        if (this.lab.bits15 !== 4) {
          this.lab.phase = 0;
          return this.recordFail('REVISA 15+Ø (RETO A)', '💡 RETO A · 15 SEÑALES + Ø', '15 señales excluyentes + 1 estado "ninguna activa" (Ø) = 16 estados. Como 2⁴ = 16 exactos, bastan 4 bits.');
        }
        if (this.lab.bitsA !== 5) {
          this.lab.phase = 0;
          return this.recordFail('REVISA 16+Ø (RETO A)', '💡 RETO A · 16 SEÑALES + Ø', '16 señales + estado reposo Ø = 17 estados. Con 4 bits (2⁴=16) falta 1 combinación, así que exige subir a 5 bits.');
        }
        if (this.lab.g1 !== 3 || this.lab.g2 !== 3) {
          this.lab.phase = 1;
          return this.recordFail('REVISA 2 GRUPOS (RETO B)', '💡 RETO B · 7+Ø Y 7+Ø', 'Cada grupo tiene 7 señales excluyentes + estado Ø = 8 estados (2³ = 8). Por tanto necesitas 3 bits + 3 bits = 6 bits.', '#ffbe0b');
        }
        if (!this.lab.overlap) {
          this.lab.phase = 2;
          return this.recordFail('ACTIVA DEMUX (RETO C)', '💡 RETO C · SOLAPAMIENTO', 'Pulsa el botón ⚡ ACTIVAR SOLAPAMIENTO para compartir los 5 bits entre ambos campos excluyentes añadiendo 1 bit selector DEMUX.', '#ffbe0b');
        }
        if (this.lab.horiz !== 'low_code') {
          this.lab.phase = 2;
          return this.recordFail('REVISA HORIZONTAL (C)', '💡 RETO C · HORIZONTAL', 'La microprogramación HORIZONTAL se caracteriza por poca/nula codificación (palabras largas con alto paralelismo, no cortas).', '#ffbe0b');
        }
        this.completeMission(m, 3);
        return true;
      }

      if (m.type === 'lab_nano') {
        if (this.lab.ptr0 !== 9) {
          this.lab.caseIdx = 0;
          return this.recordFail('M68K NECESITA 9 BITS', '💡 MOTOROLA 68000 (U=280)', 'Para direccionar U=280 palabras únicas en nM necesitas el mínimo p con 2^p ≥ 280: 2⁸=256 no llega y 2⁹=512 sí → p = 9 bits.');
        }
        if (this.lab.ptr1 !== 9) {
          this.lab.caseIdx = 1;
          return this.recordFail('EX. 2024 NECESITA 9 BITS', '💡 EXAMEN 2024 (U=300)', 'Para U=300 únicas en nM, 2⁸=256 se queda corto y 2⁹=512 llega justo (10b malgastaría memoria) → p = 9 bits.', '#ffbe0b');
        }
        if (!this.lab.seqOk) {
          return this.recordFail('ACTIVA μPC IMPLÍCITO', '💡 ¿POR QUÉ μPC IMPLÍCITO?', 'Si guardaras saltos explícitos dentro de nM, cada línea sería distinta y no se compartiría. Activa el botón μPC IMPLÍCITO.', '#ffbe0b');
        }
        this.completeMission(m, 3);
        return true;
      }

      if (m.type === 'lab_residual') {
        if (!this.lab.extracted) {
          return this.recordFail('FALTA PASO 1 (μSUB)', '💡 PASO 1 · EXTRAER μSUB', 'Primero pulsa "1. EXTRAER μSUB" para sustituir las 50 copias repetidas por 1 única microsubrutina común de 9 líneas.');
        }
        if (!this.lab.wired) {
          return this.recordFail('FALTA PASO 2 (REG.)', '💡 PASO 2 · REG. RESIDUAL', 'Ahora pulsa "2. CABLEAR REG." para conectar el Registro de Control Residual a la línea 5 de la μSubrutina (op ALU).', '#ffbe0b');
        }
        if (this.lab.count !== '59') {
          const whyCount = this.lab.count === '50'
            ? '50 solo cuenta las llamadas: te falta sumar las 9 líneas de la μSubrutina común (9 + 50 = 59).'
            : this.lab.count === '9'
              ? '9 solo cuenta la μSubrutina común: cada una de las 50 instrucciones necesita 1 línea para cargar el Reg. Residual y llamarla (9 + 50 = 59).'
              : 'Suma las 9 líneas de la 1 μSubrutina común + las 50 líneas de carga y llamada (1 por instrucción) = 59 μinstrucciones.';
          return this.recordFail('REVISA EL RECUENTO (3)', '💡 PASO 3 · CUENTA 9 + 50', whyCount, '#ffbe0b');
        }
        this.completeMission(m, 3);
        return true;
      }

      if (m.type === 'lab_exam') {
        const drill = PB.EXAM_DRILL || [];
        const ans = this.lab.ans || {};
        for (let i = 0; i < drill.length; i++) {
          const picked = drill[i].opts.find((o) => o.id === ans[i]);
          if (!picked || !picked.ok) {
            this.lab.qIdx = i;
            this.saveLab();
            return this.recordFail(`COMPLETA RETO #${i + 1}`, `💡 RETO #${i + 1} PENDIENTE`, picked ? drill[i].explain : 'Elige A, B o C en esta tarjeta para completar las 8 pruebas del simulacro.', '#ffbe0b');
          }
        }
        this.completeMission(m, 3);
        return true;
      }

      return false;
    }

    completeMission(m, stars) {
      this.failStreak = 0;
      this.tutorial.onEvent('validated', this);
      const res = PB.State.markDone(m.id, stars);
      PB.State.unlockNotebook(m.notebook || []);
      const allDone = PB.MISSIONS.every((x) => PB.State.isDone(x.id));
      if (allDone || m.id === 'm6_2_exam') {
        if (allDone) {
          PB.State.get().certified = true;
          PB.State.save();
        }
        PB.Audio.fanfare();
      } else {
        PB.Audio.ok();
        for (let i = 1; i <= stars; i++) PB.Audio.star(i);
      }
      this.engine.triggerVictory();
      this.updateHud();
      const idx = PB.MISSIONS.findIndex((x) => x.id === m.id);
      const next = idx >= 0 && idx + 1 < PB.MISSIONS.length ? PB.MISSIONS[idx + 1].id : null;
      this.openModal(PB.Modals.renderWinModal(m, stars, res.xpGain, res.unlockedNew, allDone, next));
    }

    openModal(html) {
      this.modalOpen = true;
      this.modalOpenedAt = Date.now();
      this.el.modalRoot.innerHTML = html;
      this.el.modalRoot.classList.remove('hidden');
    }

    closeModal() {
      this.modalOpen = false;
      this.el.modalRoot.classList.add('hidden');
      this.el.modalRoot.innerHTML = '';
    }
  }

  function boot() {
    const app = new AppController();
    PB.App = app;
    app.init();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})(typeof window !== 'undefined' ? window : globalThis);

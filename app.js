(function (root) {
  'use strict';
  const PB = (root.PulseBoard = root.PulseBoard || {});

  const SANDBOX_MISSION = {
    id: 'sandbox', chapter: 0, code: 'SBX', type: 'cpu', mode: '1bus',
    title: 'Taller Libre (1 Bus)',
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
    hints: ['Prueba FETCH, CALL X, RET o el intercambio con 3 XOR sobre R0 y R1.'],
  };

  function cloneCycle(c) {
    return { signals: Array.isArray(c && c.signals) ? c.signals.slice() : [] };
  }

  function defaultLabFor(m) {
    if (m.type === 'lab_datapath') {
      return { selected: 'MAR', slots: { addr: null, data: null, aluA: null, aluOut: null, uc: null } };
    }
    if (m.type === 'lab_rev') return { instr: null, ucInputs: [], mapper: null };
    if (m.type === 'lab_mic1') {
      return { tab: 0, slots: ['fetch', 'alu', 'latches', 'busc'], percBits: 4, saveBits: null, hvWhy: null, isaVsMicro: null };
    }
    if (m.type === 'lab_hw_mp') return { c1: null, c2: null, ode: null, rewire: false };
    if (m.type === 'lab_pack') return { phase: 0, bits15: 3, bitsA: 4, g1: 2, g2: 2, overlap: false, horiz: null };
    if (m.type === 'lab_nano') return { caseIdx: 0, ptr0: 8, ptr1: 8, seqOk: false };
    if (m.type === 'lab_residual') return { extracted: false, wired: false, count: null };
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
        this.openModal(PB.Modals.renderNotebookModal());
      });
      this.el.btnHint.addEventListener('click', () => {
        PB.Audio.click();
        if (this.hintLevel === 0) this.hintLevel = 1;
        this.openModal(PB.Modals.renderHintModal(this));
      });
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
        if (e.target.closest('#btn-more-hint')) {
          PB.Audio.click();
          this.hintLevel = Math.min((this.mission.hints || []).length, this.hintLevel + 1);
          const hasSol = !!(this.mission.solution || guideLabFor(this.mission));
          let html = PB.Modals.renderHintModal(this);
          if (!this.mission.solution && hasSol && this.hintLevel >= (this.mission.hints || []).length) {
            html = html.replace('</div>\n    ', '<button class="g-btn ok" id="btn-apply-sol">APLICAR SOLUCIÓN GUÍA</button></div>');
          }
          this.openModal(html);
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
              this.lab = Object.assign({}, this.lab, g);
              this.saveLab();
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
      this.engine.finalTab = 'cpu';
      PB.State.get().activeMissionId = m.id;
      PB.State.save();

      const savedP = PB.State.getProgram(m.id);
      this.program = savedP && savedP.length
        ? savedP.map(cloneCycle)
        : Array.from({ length: m.initCycles || 1 }, () => ({ signals: [] }));
      this.selectedCycle = 0;
      this.lab = Object.assign(defaultLabFor(m), PB.State.getLab(m.id) || {});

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
      const nbCnt = st.freeMode || st.certified ? nbTotal : st.notebookUnlocked.length;

      if (this.engine && this.engine.viewMode === 'map') {
        this.el.hudMission.textContent = `▶ VOLVER · ★ ${total}/${maxS}`;
      } else {
        this.el.hudMission.textContent = this.sandboxMode ? 'MAPA · SANDBOX' : `MAPA ${this.mission.code} · ★ ${total}/${maxS}`;
      }
      this.el.hudNbCnt.textContent = `${nbCnt}/${nbTotal}`;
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

    validateCurrent() {
      this.stopPlay();
      const m = this.mission;
      if (m.type === 'cpu' || m.type === 'cpu_final') {
        const cases = m.testCases || [];
        for (let i = 0; i < cases.length; i++) {
          const tc = cases[i];
          const ts = new PB.CpuSim(m.mode || '1bus', tc);
          const run = ts.runProgram(this.program);
          if (!run.ok) {
            this.sim = ts;
            this.engine.triggerStep(run.error);
            PB.Audio.spark();
            this.tutorial.onEvent('short_circuit', this);
            return false;
          }
          if (!m.check(ts, tc)) {
            this.sim = ts;
            PB.Audio.fail();
            this.engine.px.floatText(this.engine.w * 0.5, this.engine.h * 0.35, `TEST ${i + 1} INCOMPLETO`, '#ff6b6b');
            if (m.failHint) this.engine.showTip('💡 REVISA TU SECUENCIA', m.failHint, 5.5);
            return false;
          }
        }
        if (m.type === 'cpu_final' && (this.lab.qTech !== 'nano' || this.lab.qFake !== 'nanopc')) {
          this.engine.finalTab = 'audit';
          PB.Audio.fail();
          this.engine.px.floatText(this.engine.w * 0.5, this.engine.h * 0.35, 'COMPLETA AUDITORÍA 2024', '#ffbe0b');
          return false;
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
        const ok = s.addr === 'MAR' && s.data === 'MDR' && s.aluA === 'MUX_Y' && s.aluOut === 'Z' && s.uc === 'IR';
        if (!ok) {
          PB.Audio.fail();
          this.engine.px.floatText(this.engine.w * 0.5, this.engine.h * 0.35, 'FALTAN ZÓCALOS', '#ff6b6b');
          return false;
        }
        this.completeMission(m, 3);
        return true;
      }

      if (m.type === 'lab_rev') {
        const ins = (this.lab.ucInputs || []).slice().sort().join(',');
        if (this.lab.instr !== 'load_ind' || ins !== 'CLK,FLAGS,IR' || this.lab.mapper !== 'rom_pla') {
          PB.Audio.fail();
          this.engine.px.floatText(this.engine.w * 0.5, this.engine.h * 0.35, 'REVISA LAS 3 PRUEBAS', '#ff6b6b');
          return false;
        }
        this.completeMission(m, 3);
        return true;
      }

      if (m.type === 'lab_mic1') {
        const okA = ['fetch', 'latches', 'alu', 'busc'].every((v, i) => this.lab.slots[i] === v);
        const okB = this.lab.percBits === 5 && this.lab.saveBits === '35';
        const okC = this.lab.hvWhy === 'no_par' && this.lab.isaVsMicro === 'isa_micro';
        if (!okA) { this.lab.tab = 0; PB.Audio.fail(); this.engine.px.floatText(this.engine.w * 0.5, this.engine.h * 0.35, 'REVISA PESTAÑA A (φ1..φ4)', '#ff6b6b'); return false; }
        if (!okB) { this.lab.tab = 1; PB.Audio.fail(); this.engine.px.floatText(this.engine.w * 0.5, this.engine.h * 0.35, 'COMPLETA PESTAÑA B (PERC)', '#ffbe0b'); return false; }
        if (!okC) { this.lab.tab = 2; PB.Audio.fail(); this.engine.px.floatText(this.engine.w * 0.5, this.engine.h * 0.35, 'COMPLETA PESTAÑA C (H/V)', '#ffbe0b'); return false; }
        this.completeMission(m, 3);
        return true;
      }

      if (m.type === 'lab_hw_mp') {
        if (this.lab.c1 !== 'hw' || this.lab.c2 !== 'mp' || this.lab.ode !== 'fsm_pla') {
          PB.Audio.fail();
          this.engine.px.floatText(this.engine.w * 0.5, this.engine.h * 0.35, 'REVISA LAS 3 DECISIONES', '#ff6b6b');
          return false;
        }
        this.completeMission(m, 3);
        return true;
      }

      if (m.type === 'lab_pack') {
        if (this.lab.bits15 !== 4 || this.lab.bitsA !== 5) {
          this.lab.phase = 0; PB.Audio.fail();
          this.engine.px.floatText(this.engine.w * 0.5, this.engine.h * 0.35, 'REVISA RETO A (4b y 5b)', '#ff6b6b');
          return false;
        }
        if (this.lab.g1 !== 3 || this.lab.g2 !== 3) {
          this.lab.phase = 1; PB.Audio.fail();
          this.engine.px.floatText(this.engine.w * 0.5, this.engine.h * 0.35, 'COMPLETA RETO B (3+3)', '#ffbe0b');
          return false;
        }
        if (!this.lab.overlap || this.lab.horiz !== 'low_code') {
          this.lab.phase = 2; PB.Audio.fail();
          this.engine.px.floatText(this.engine.w * 0.5, this.engine.h * 0.35, 'COMPLETA RETO C (DEMUX)', '#ffbe0b');
          return false;
        }
        this.completeMission(m, 3);
        return true;
      }

      if (m.type === 'lab_nano') {
        if (this.lab.ptr0 !== 9) { this.lab.caseIdx = 0; PB.Audio.fail(); this.engine.px.floatText(this.engine.w * 0.5, this.engine.h * 0.35, 'M68K NECESITA 9 BITS', '#ff6b6b'); return false; }
        if (this.lab.ptr1 !== 9) { this.lab.caseIdx = 1; PB.Audio.fail(); this.engine.px.floatText(this.engine.w * 0.5, this.engine.h * 0.35, 'EX. 2024 NECESITA 9 BITS', '#ffbe0b'); return false; }
        if (!this.lab.seqOk) { PB.Audio.fail(); this.engine.px.floatText(this.engine.w * 0.5, this.engine.h * 0.35, 'ACTIVA μPC IMPLÍCITO', '#ffbe0b'); return false; }
        this.completeMission(m, 3);
        return true;
      }

      if (m.type === 'lab_residual') {
        if (!this.lab.extracted || !this.lab.wired || this.lab.count !== '59') {
          PB.Audio.fail();
          this.engine.px.floatText(this.engine.w * 0.5, this.engine.h * 0.35, 'COMPLETA LOS 3 PASOS', '#ff6b6b');
          return false;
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
            PB.Audio.fail();
            this.engine.px.floatText(this.engine.w * 0.5, this.engine.h * 0.32, `COMPLETA RETO #${i + 1}`, '#ffbe0b');
            this.saveLab();
            return false;
          }
        }
        this.completeMission(m, 3);
        return true;
      }

      return false;
    }

    completeMission(m, stars) {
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

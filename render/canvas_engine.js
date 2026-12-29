(function (root) {
  'use strict';
  const PB = (root.PulseBoard = root.PulseBoard || {});

  function stripHtml(s) {
    return String(s || '').replace(/<[^>]+>/g, '');
  }

  function wrapLines(ctx, text, maxW) {
    const words = String(text || '').split(/\s+/);
    const lines = [];
    let cur = '';
    for (const w of words) {
      const test = cur ? cur + ' ' + w : w;
      if (ctx.measureText(test).width > maxW && cur) {
        lines.push(cur);
        cur = w;
      } else {
        cur = test;
      }
    }
    if (cur) lines.push(cur);
    return lines;
  }

  const MAP_KEYWORDS = {
    m1_1_move: 'R1←R0',
    m1_2_add: 'Y+ALU+Z',
    m1_3_prob1: 'R0←0',
    m1_4_xor_swap: '3×XOR',
    m2_0_datapath: 'PLACA 1B',
    m2_1_fetch: 'FETCH',
    m2_2_rev: 'UC/f(IR)',
    m2_3_add_ind: 'ADD (R3)',
    m2_4_beq: 'BEQ Z=0',
    m3_1_3bus: '3 BUSES',
    m3_2_mic1: 'MIC-1',
    m4_1_hw_vs_mp: 'PLA/ROM',
    m4_2_pack: 'CAMPOS',
    m5_1_nano: 'NANO 2N',
    m5_2_residual: 'RESIDUAL',
    m6_1_call: 'CALL X',
    m6_2_exam: 'SIMULACRO',
  };

  class CanvasEngine {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.dpr = 1;
      this.w = 390;
      this.h = 798;
      this.time = 0;
      this.lastTs = 0;
      this.rafId = null;
      this.frameCount = 0;

      this.app = null;
      this.viewMode = 'play'; // 'play' | 'map'
      this.px = new PB.Px.ParticleSystem();
      this.pulses = [];
      this.shake = 0;
      this.errorActive = false;
      this.highlightNodes = new Set();
      this.hitRegions = [];
      this.pinCenters = {};
      this.lastChipCenters = {};
      this.pressedId = null;
      this.dragState = null; // { fromId, sig, x, y, curX, curY }
      this.inspectedPart = null; // { key, until, customTitle, customText }
      this.solderDrops = {}; // { [partName]: { offset, delay, landed } }
      this.residualAnim = 0;
      this.finalTab = 'cpu'; // 'cpu' | 'audit' for m6_1_call

      this._onResize = () => this.resize();
      window.addEventListener('resize', this._onResize);
      if (window.ResizeObserver && this.canvas.parentElement) {
        this._ro = new ResizeObserver(() => this.resize());
        this._ro.observe(this.canvas.parentElement);
      }
      this.resize();
      this.start();
    }

    attachApp(app) {
      this.app = app;
    }

    resize() {
      const parent = this.canvas.parentElement;
      if (!parent) return;
      const r = parent.getBoundingClientRect();
      this.w = Math.max(300, Math.round(r.width));
      this.h = Math.max(500, Math.round(r.height));
      this.dpr = Math.min(2, window.devicePixelRatio || 1);
      this.canvas.width = Math.round(this.w * this.dpr);
      this.canvas.height = Math.round(this.h * this.dpr);
      this.canvas.style.width = this.w + 'px';
      this.canvas.style.height = this.h + 'px';
    }

    hit(id, x, y, w, h, meta) {
      const rec = Object.assign({ id, x, y, w, h, cx: x + w / 2, cy: y + h / 2 }, meta || {});
      this.hitRegions.push(rec);
      return rec;
    }

    getHitbox(id) {
      for (let i = this.hitRegions.length - 1; i >= 0; i--) {
        if (this.hitRegions[i].id === id) return this.hitRegions[i];
      }
      return null;
    }

    hitTest(x, y) {
      for (let i = this.hitRegions.length - 1; i >= 0; i--) {
        const r = this.hitRegions[i];
        if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return r;
      }
      return null;
    }

    clearEffects() {
      this.pulses = [];
      this.shake = 0;
      this.errorActive = false;
      this.highlightNodes = new Set();
      this.inspectedPart = null;
    }

    triggerSolderIntro(parts) {
      this.solderDrops = {};
      (parts || []).forEach((p, idx) => {
        this.solderDrops[p] = { offset: -28, delay: 0.08 + idx * 0.09, landed: false };
      });
    }

    getDropOffset(part) {
      const d = this.solderDrops[part];
      return d && !d.landed ? d.offset : 0;
    }

    showTip(title, text, dur) {
      this.inspectedPart = {
        key: '_tip',
        customTitle: title,
        customText: text,
        until: this.time + (dur || 5.0),
      };
    }

    inspectChip(key) {
      const info = PB.CHIP_INFO && PB.CHIP_INFO[key];
      if (!info) return;
      this.inspectedPart = {
        key,
        customTitle: '🔍 ' + info.title,
        customText: info.text,
        until: this.time + 6.5,
      };
      const pos = this.lastChipCenters[key];
      if (pos) this.px.burst(pos.cx, pos.cy, 8, '#9ef0cb', 70);
    }

    triggerStep(res) {
      if (!res) return;
      this.inspectedPart = null;
      this.highlightNodes = new Set(res.activeNodes || []);
      this.errorActive = !res.ok;
      this.pulses = [];
      if (!res.ok) {
        this.shake = 1.0;
        this.px.burst(this.w * 0.5, this.h * 0.28, 22, '#fff176', 160);
        this.px.burst(this.w * 0.5, this.h * 0.28, 14, '#ff6b6b', 120);
        const label = res.errorKind === 'wmfc_missing' ? '¡BASURA 0xBEEF!' : res.errorKind === 'floating_bus' ? '¡BUS VACÍO!' : '¡CORTOCIRCUITO!';
        this.px.floatText(this.w * 0.5, this.h * 0.22, label, '#ff6b6b');
        return;
      }
      const list = res.pulses || [];
      for (let i = 0; i < list.length; i++) {
        this.pulses.push({ ...list[i], t: 0, dur: 0.62, delay: i * 0.06 });
      }
      if (list.length > 0) {
        this.px.burst(this.w * 0.5, this.h * 0.28, 6, '#fff176', 75);
      }
    }

    triggerVictory() {
      this.px.confetti(this.w, this.h, 58);
    }

    start() {
      const loop = (ts) => {
        const dt = this.lastTs ? Math.min(0.05, (ts - this.lastTs) / 1000) : 0.016;
        this.lastTs = ts;
        this.time += dt;
        this.update(dt);
        this.render();
        this.rafId = window.requestAnimationFrame(loop);
      };
      this.rafId = window.requestAnimationFrame(loop);
    }

    update(dt) {
      if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 2.8);
      if (this.inspectedPart && this.time > this.inspectedPart.until) {
        this.inspectedPart = null;
      }
      for (const k of Object.keys(this.solderDrops)) {
        const d = this.solderDrops[k];
        if (d.landed) continue;
        if (d.delay > 0) { d.delay -= dt; continue; }
        d.offset = Math.min(0, d.offset + dt * 165);
        if (d.offset >= 0) {
          d.offset = 0;
          d.landed = true;
          const pos = this.lastChipCenters[k];
          if (pos) this.px.burst(pos.cx, pos.cy, 12, '#ffbe0b', 95);
          if (PB.Audio && PB.Audio.solder) PB.Audio.solder();
        }
      }
      for (let i = this.pulses.length - 1; i >= 0; i--) {
        const p = this.pulses[i];
        if (p.delay > 0) { p.delay -= dt; continue; }
        p.t += dt / p.dur;
        if (p.t >= 1) this.pulses.splice(i, 1);
      }
      const targetRes = this.app && this.app.lab && this.app.lab.extracted ? 1 : 0;
      this.residualAnim += (targetRes - this.residualAnim) * Math.min(1, dt * 6);
      this.px.update(dt);
    }

    render() {
      const app = this.app;
      if (!app || !app.mission) return;
      const ctx = this.ctx;
      const w = this.w;
      const h = this.h;
      this.hitRegions = [];
      this.pinCenters = {};

      ctx.save();
      ctx.scale(this.dpr, this.dpr);
      ctx.imageSmoothingEnabled = false;

      if (this.shake > 0) {
        const mag = this.shake * 5;
        ctx.translate(Math.round((Math.random() - 0.5) * mag), Math.round((Math.random() - 0.5) * mag));
      }

      const completedChaps = PB.State.getCompletedChapters ? PB.State.getCompletedChapters() : [];
      PB.Px.drawWorkshopStage(ctx, w, h, this.time, completedChaps);

      if (this.viewMode === 'map') {
        this.drawWorkshopMap(ctx, w, h, app);
        this.px.draw(ctx);
        ctx.restore();
        this.frameCount++;
        return;
      }

      const m = app.mission;
      if (m.type === 'cpu' || m.type === 'cpu_final') {
        if (m.mode === '3bus') this.drawCpu3Bus(ctx, w, h, app);
        else this.drawCpu1Bus(ctx, w, h, app);
      } else if (m.type === 'lab_datapath') {
        this.drawLabDatapath(ctx, w, h, app);
      } else if (m.type === 'lab_rev') {
        this.drawLabRev(ctx, w, h, app);
      } else if (m.type === 'lab_mic1') {
        this.drawLabMic1(ctx, w, h, app);
      } else if (m.type === 'lab_hw_mp') {
        this.drawLabHwMp(ctx, w, h, app);
      } else if (m.type === 'lab_pack') {
        this.drawLabPack(ctx, w, h, app);
      } else if (m.type === 'lab_nano') {
        this.drawLabNano(ctx, w, h, app);
      } else if (m.type === 'lab_residual') {
        this.drawLabResidual(ctx, w, h, app);
      } else if (m.type === 'lab_exam') {
        this.drawLabExam(ctx, w, h, app);
      }

      // Cable arrastrado por el dedo con gema luminosa
      if (this.dragState) {
        const d = this.dragState;
        ctx.strokeStyle = PB.Px.INK;
        ctx.lineWidth = 8;
        ctx.beginPath(); ctx.moveTo(d.x, d.y); ctx.lineTo(d.curX, d.curY); ctx.stroke();
        ctx.strokeStyle = '#9ef0cb';
        ctx.lineWidth = 4;
        ctx.stroke();
        PB.Px.drawSprite(ctx, 'gem_gold', d.curX - 10, d.curY - 8, 2.5);
      }

      // Spotlight del tutorial / micro-spotlight de CHIPPI
      const tut = app.tutorial ? app.tutorial.getCurrent() : null;
      if (tut && !app.modalOpen) {
        this.drawTutorialOverlay(ctx, w, h, tut);
      }

      // Partículas y textos flotantes
      this.px.draw(ctx);

      ctx.restore();
      this.frameCount++;
    }

    // ===== MAPA VISUAL DEL TALLER EN CANVAS (6 Islas/Mesas PCB conectadas) =====
    drawWorkshopMap(ctx, w, h, app) {
      const st = PB.State.get();
      const rk = PB.State.getRank();
      const totalStars = PB.State.getTotalStars();
      const maxStars = PB.MISSIONS.length * 3;

      // Cabecera Rango + Botones volver e índice
      PB.Px.drawPixelPanel(ctx, 12, 12, w - 24, 52, '#fff8e7', 3);
      PB.Px.drawChippi(ctx, st.certified ? 'cool' : 'happy', 18, 16, 2.5, this.time);
      ctx.fillStyle = '#c94444';
      ctx.font = '900 9px ui-monospace, Menlo, monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(`RANGO: ${rk.title}`, 64, 18);

      ctx.fillStyle = '#2f7bc4';
      ctx.font = '900 9px ui-monospace, Menlo, monospace';
      ctx.fillText(`★ ${totalStars}/${maxStars} · ${st.completed.length}/${PB.MISSIONS.length} MISIONES`, 64, 33);

      // Barra XP pixelada
      const barW = Math.max(60, w - 208);
      ctx.fillStyle = PB.Px.INK;
      ctx.fillRect(64, 47, barW, 9);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(66, 49, barW - 4, 5);
      ctx.fillStyle = '#52d198';
      ctx.fillRect(66, 49, Math.round((barW - 4) * Math.max(0.05, rk.pct / 100)), 5);

      PB.Px.drawPixelBtn(ctx, w - 132, 20, 54, 34, 'ÍNDICE', 'cream', false, { fontSize: 9 });
      this.hit('map:list', w - 132, 20, 54, 34);
      PB.Px.drawPixelBtn(ctx, w - 72, 20, 54, 34, '▶ MESA', 'coral', false, { fontSize: 9 });
      this.hit('map:resume', w - 72, 20, 54, 34);

      // 6 Bancos de Capítulo conectados por trazas de cobre
      const topY = 72;
      const botY = h - 58;
      const rowGap = 5;
      const rowH = Math.floor((botY - topY - rowGap * 5) / 6);

      PB.CHAPTERS.forEach((ch, idx) => {
        const ry = topY + idx * (rowH + rowGap);
        const ms = PB.MISSIONS.filter((m) => m.chapter === ch.id);
        const chapDone = ms.every((m) => PB.State.isDone(m.id));

        PB.Px.drawPixelPanel(ctx, 12, ry, w - 24, rowH, chapDone ? '#e3fbed' : '#f3e4c3', 2);

        // Conector vertical de cobre entre capítulos
        if (idx < 5) {
          const connX = idx % 2 === 0 ? w - 34 : 34;
          ctx.fillStyle = PB.Px.INK;
          ctx.fillRect(connX - 3, ry + rowH - 2, 6, rowGap + 4);
          ctx.fillStyle = chapDone ? '#ffbe0b' : '#9fb2c4';
          ctx.fillRect(connX - 1, ry + rowH - 2, 2, rowGap + 4);
        }

        // Título de la mesa de capítulo
        ctx.fillStyle = chapDone ? '#166544' : '#8f582c';
        ctx.font = '900 9px ui-monospace, Menlo, monospace';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(ch.title.toUpperCase(), 20, ry + 5);
        if (chapDone) {
          PB.Px.drawSprite(ctx, 'trophy', w - 34, ry + 4, 1.5);
        }

        // Nodos de misión dentro de la mesa
        const n = ms.length;
        const padX = 18;
        const gapX = n >= 5 ? 4 : 6;
        const nw = Math.floor((w - padX * 2 - gapX * (n - 1)) / n);
        const nh = Math.max(40, rowH - 24);
        const ny = ry + 19;

        // Pista horizontal de cobre que une los nodos
        ctx.fillStyle = PB.Px.INK;
        ctx.fillRect(padX + 10, ny + Math.round(nh / 2) - 2, w - padX * 2 - 20, 5);
        ctx.fillStyle = '#ffbe0b';
        ctx.fillRect(padX + 10, ny + Math.round(nh / 2) - 1, w - padX * 2 - 20, 3);

        ms.forEach((m, j) => {
          const nx = padX + j * (nw + gapX);
          const unlocked = PB.State.isUnlocked(m.id);
          const done = PB.State.isDone(m.id);
          const stars = PB.State.getStars(m.id);
          const isCur = !app.sandboxMode && app.mission.id === m.id;
          const pal = isCur ? 'sun' : done ? 'mint' : unlocked ? 'sky' : 'slate';

          PB.Px.drawPixelBtn(ctx, nx, ny, nw, nh, '', pal, false, { active: isCur });
          this.hit(`map:go:${m.id}`, nx, ny, nw, nh, { missionId: m.id });

          if (!unlocked) {
            PB.Px.drawSprite(ctx, 'lock', nx + Math.round(nw / 2) - 8, ny + 6, 2);
            ctx.fillStyle = '#5b4f66';
            ctx.font = '900 8.5px ui-monospace, Menlo, monospace';
            ctx.textAlign = 'center';
            ctx.fillText(m.code, nx + nw / 2, ny + nh - 10);
          } else {
            ctx.fillStyle = pal === 'sky' ? '#ffffff' : PB.Px.INK;
            ctx.font = `900 ${n >= 5 ? 9 : 10}px ui-monospace, Menlo, monospace`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'top';
            ctx.fillText(m.code, nx + nw / 2, ny + 5);

            ctx.font = `900 ${n >= 5 ? 7.3 : 8.2}px ui-monospace, Menlo, monospace`;
            ctx.fillText(MAP_KEYWORDS[m.id] || m.code, nx + nw / 2, ny + 18);

            // Estrellas conseguidas
            const stTxt = done ? '★'.repeat(stars) + '☆'.repeat(3 - stars) : (m.type.startsWith('lab') ? 'LAB' : 'CPU');
            ctx.fillStyle = done ? (pal === 'sun' ? '#8f582c' : '#165e40') : (pal === 'sky' ? '#fff1a8' : '#5b4f66');
            ctx.font = '900 8.5px ui-monospace, Menlo, monospace';
            ctx.fillText(stTxt, nx + nw / 2, ny + nh - 14);
          }

          if (isCur) {
            // Indicador rebotando sobre la misión activa
            const by = ny - 9 + Math.round(Math.sin(this.time * 8) * 2);
            ctx.fillStyle = PB.Px.INK;
            ctx.fillRect(nx + Math.round(nw / 2) - 5, by, 10, 7);
            ctx.fillStyle = '#ff6b6b';
            ctx.fillRect(nx + Math.round(nw / 2) - 4, by + 1, 8, 5);
          }
        });
      });

      // Barra inferior de acciones rápidas en el Mapa
      const fy = h - 50;
      const bw = Math.floor((w - 34) / 2);
      if (!st.freeMode && st.unlockedCount < PB.MISSIONS.length) {
        PB.Px.drawPixelBtn(ctx, 12, fy, bw, 38, '🔓 MODO REPASO (TODO)', 'sun', false, { fontSize: 9 });
        this.hit('map:unlock', 12, fy, bw, 38);
      } else {
        PB.Px.drawPixelBtn(ctx, 12, fy, bw, 38, '🏆 SIMULACRO UGR 6.2', 'sun', false, { fontSize: 9 });
        this.hit('map:exam', 12, fy, bw, 38);
      }
      PB.Px.drawPixelBtn(ctx, 22 + bw, fy, bw, 38, '🛠 SANDBOX LIBRE', 'lavender', false, { fontSize: 9.5 });
      this.hit('map:sandbox', 22 + bw, fy, bw, 38);
    }

    // ===== Barra superior de meta + subtítulo de contexto =====
    drawGoalBanner(ctx, w, app, rightBadge) {
      const m = app.mission;
      const hasStory = !!m.story;
      ctx.font = 'bold 8.5px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      const maxW = w - 68;
      const sLines = hasStory ? wrapLines(ctx, m.story, maxW).slice(0, 2) : [];
      const bh = !hasStory ? 28 : sLines.length > 1 ? 46 : 37;
      PB.Px.drawPixelPanel(ctx, 14, 11, w - 54, bh, '#fff8e7', 2);
      ctx.fillStyle = PB.Px.INK;
      ctx.font = '900 10px ui-monospace, Menlo, monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(`[${m.code}] ${m.goalText}`, 22, hasStory ? 21 : 25);

      if (rightBadge) {
        ctx.fillStyle = this.errorActive ? '#c94444' : '#2a9d6f';
        ctx.textAlign = 'right';
        ctx.fillText(rightBadge, w - 48, hasStory ? 21 : 25);
      }

      if (hasStory) {
        ctx.fillStyle = '#5c4e68';
        ctx.font = 'bold 8.5px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
        ctx.textAlign = 'left';
        sLines.forEach((ln, idx) => ctx.fillText(ln, 22, 34 + idx * 10));
      }
    }

    // ===== Bocadillo de CHIPPI animado (con soporte Inspector de Chips!) =====
    drawChippiBox(ctx, x, y, w, h, mood, title, text) {
      const insp = this.inspectedPart;
      const useInsp = insp && this.time <= insp.until;
      const bg = useInsp ? '#e4fbf0' : '#fff8e7';
      const effMood = useInsp ? 'happy' : mood;
      const effTitle = useInsp ? insp.customTitle : title;
      const effText = useInsp ? insp.customText : text;

      PB.Px.drawPixelPanel(ctx, x, y, w, h, bg, 3);
      PB.Px.drawChippi(ctx, effMood || 'idle', x + 7, y + Math.round((h - 48) / 2), 3, this.time);

      const tx = x + 60;
      const maxW = w - 70;
      ctx.fillStyle = effMood === 'shock' ? '#c94444' : useInsp ? '#166544' : '#2f7bc4';
      ctx.font = '900 9.5px ui-monospace, Menlo, monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(effTitle, tx, y + 6);

      ctx.fillStyle = PB.Px.INK;
      ctx.font = 'bold 10px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      const lines = wrapLines(ctx, stripHtml(effText), maxW).slice(0, 3);
      lines.forEach((ln, i) => ctx.fillText(ln, tx, y + 19 + i * 12));

      if (useInsp) {
        this.hit('inspect:clear', x, y, w, h);
      }
    }

    // ===== Modo CPU 1 Bus (Progresivo + Inspector táctil + Drag highlight + Gemas Hex) =====
    drawCpu1Bus(ctx, w, h, app) {
      const m = app.mission;
      const sim = app.sim;
      const regs = sim.regs || {};
      const hex = PB.hex;
      const cyc = app.program[app.selectedCycle] || { signals: [] };
      const sigs = cyc.signals || [];
      const allowed = m.allowedSignals;
      const hasSig = (s) => !allowed || allowed.includes(s);
      const showMem = !!m.showMem;
      const showAlu = hasSig('Y_in') || hasSig('Z_in') || hasSig('ALU_ADD') || hasSig('ALU_SUB') || hasSig('ALU_XOR') || hasSig('ALU_DEC');
      const isSimple = m.id === 'm1_1_move';
      const draggingOut = !!(this.dragState && this.dragState.sig && this.dragState.sig.endsWith('_out'));

      const rightBadge = this.errorActive
        ? '¡ERROR!'
        : sim.cycleIndex > 0
          ? `T${sim.cycleIndex}${sim.finished ? '·END' : ''}`
          : 'T0';
      this.drawGoalBanner(ctx, w, app, rightBadge);

      let deckTop = h - (isSimple ? 174 : 256);
      const showAuditTab = m.type === 'cpu_final';
      if (showAuditTab) {
        const tw = (w - 38) / 2;
        PB.Px.drawPixelBtn(ctx, 16, 56, tw, 28, '1. CALL X (CPU)', this.finalTab === 'cpu' ? 'coral' : 'cream', this.finalTab === 'cpu', { fontSize: 9.5 });
        this.hit('tab:cpu', 16, 56, tw, 28);
        const auditReady = app.lab.qTech === 'nano' && app.lab.qFake === 'nanopc';
        PB.Px.drawPixelBtn(ctx, 22 + tw, 56, tw, 28, auditReady ? '2. AUDITORÍA ✓' : '2. AUDITORÍA 2024', this.finalTab === 'audit' ? 'sun' : auditReady ? 'mint' : 'cream', this.finalTab === 'audit', { fontSize: 9.5 });
        this.hit('tab:audit', 22 + tw, 56, tw, 28);
        if (this.finalTab === 'audit') {
          this.drawFinalAudit(ctx, w, h, app);
          return;
        }
      }

      const stageTop = showAuditTab ? 90 : 56;
      const stageBot = deckTop - 10;
      const stageH = stageBot - stageTop;
      const busX = Math.round(w * (showMem ? 0.43 : 0.5));
      const outs = sigs.filter((s) => PB.OUT_SIGNALS_1.includes(s));
      const isColl = outs.length > 1;

      // Bus Único dorado/coral pixel art (tocable para inspeccionar!)
      ctx.fillStyle = PB.Px.INK;
      ctx.fillRect(busX - 6, stageTop + 14, 12, stageH - 22);
      ctx.fillStyle = this.errorActive || isColl ? '#ff4757' : outs.length === 1 ? '#fff176' : '#f4c95d';
      ctx.fillRect(busX - 3, stageTop + 16, 6, stageH - 26);

      ctx.fillStyle = PB.Px.INK;
      ctx.fillRect(busX - 34, stageTop, 68, 15);
      ctx.fillStyle = isColl || this.errorActive ? '#ff6b6b' : '#fff8e7';
      ctx.fillRect(busX - 32, stageTop + 2, 64, 11);
      ctx.fillStyle = PB.Px.INK;
      ctx.font = '900 8px ui-monospace, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(isColl || this.errorActive ? '¡CORTO!' : 'BUS ÚNICO', busX, stageTop + 7.5);
      this.hit('inspect:BUS', busX - 34, stageTop, 68, 22);
      this.lastChipCenters.BUS = { cx: busX, cy: stageTop + 10 };

      // Indicador Flag Z cuando la misión usa BEQ / ALU
      if (hasSig('SKIP_IF_Z0')) {
        const fz = sim.flags ? sim.flags.Z : 0;
        PB.Px.drawPixelPanel(ctx, busX - 31, stageBot - 22, 62, 18, fz ? '#9ef0cb' : '#fff8e7', 1);
        ctx.fillStyle = PB.Px.INK;
        ctx.font = '900 8.5px ui-monospace, Menlo, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`FLAG Z=${fz}`, busX, stageBot - 13);
      }

      // Chips Izquierda (con puertos OUT/IN pixel art integrados + cuerpo inspeccionable!)
      const leftRegs = (m.showRegs || ['R0', 'R1']).filter((r) => r !== 'MAR' && r !== 'MDR');
      const small = leftRegs.length >= 4;
      const chipW = Math.min(82, Math.max(70, Math.round(w * 0.215)));
      const chipH = small ? 35 : 44;
      const gap = small ? 9 : 16;
      const totH = leftRegs.length * chipH + (leftRegs.length - 1) * gap;
      let ly = Math.round(stageTop + 16 + Math.max(0, (stageH - 24 - totH) / 2));
      const lx = 14;

      const nodePos = {};
      for (const r of leftRegs) {
        const isAct = this.highlightNodes.has(r);
        const isErr = this.errorActive && isAct;
        const isInsp = this.inspectedPart && this.inspectedPart.key === r;
        const dropOff = this.getDropOffset(r);
        PB.Px.drawPixelChip(ctx, lx, ly, chipW, chipH, r, hex(regs[r]), { active: isAct, isErr, small, inspected: isInsp, dropOffset: dropOff });
        this.hit(`inspect:${r}`, lx, ly, chipW, chipH);
        nodePos[r] = { cx: lx + chipW / 2, cy: ly + chipH / 2 };
        this.lastChipCenters[r] = nodePos[r];

        const py = ly + (small ? 2 : 6);
        const ph = small ? 15 : 16;
        const px = lx + chipW + 8;
        const pw = Math.min(36, Math.max(28, busX - px - 10));

        if (hasSig(r + '_out')) {
          const on = sigs.includes(r + '_out');
          const isSelfDrag = draggingOut && this.dragState.sig === r + '_out';
          PB.Px.drawPixelBtn(ctx, px, py, pw, ph, 'OUT', isColl && on ? 'red' : on ? 'coral' : 'cream', on, {
            fontSize: 7.5,
            invalidDrop: draggingOut && !isSelfDrag,
          });
          this.hit(`pin:${r}_out`, px, py - 2, pw, ph + 4, { sig: r + '_out' });
          this.pinCenters[r + '_out'] = { x: px + pw, y: py + ph / 2 };
          if (on) {
            ctx.fillStyle = PB.Px.INK;
            ctx.fillRect(px + pw, py + ph / 2 - 3, busX - (px + pw), 6);
            ctx.fillStyle = isColl ? '#ff4757' : '#ff6b6b';
            ctx.fillRect(px + pw, py + ph / 2 - 1, busX - (px + pw), 2);
          }
        }
        if (hasSig(r + '_in')) {
          const on = sigs.includes(r + '_in');
          const py2 = ly + (small ? 18 : 24);
          PB.Px.drawPixelBtn(ctx, px, py2, pw, ph, 'IN', on ? 'sky' : 'cream', on, {
            fontSize: 7.5,
            validDrop: draggingOut,
          });
          this.hit(`pin:${r}_in`, px, py2 - 2, pw, ph + 4, { sig: r + '_in' });
          this.pinCenters[r + '_in'] = { x: px + pw, y: py2 + ph / 2 };
          if (on) {
            ctx.fillStyle = PB.Px.INK;
            ctx.fillRect(px + pw, py2 + ph / 2 - 3, busX - (px + pw), 6);
            ctx.fillStyle = '#55aef7';
            ctx.fillRect(px + pw, py2 + ph / 2 - 1, busX - (px + pw), 2);
          }
        }
        ly += chipH + gap;
      }

      // Columna Derecha: RAM + MAR/MDR + Y / ALU / Z
      const rx = w - chipW - 14;
      const pinW = 30;
      const rPinX = rx - pinW - 8;

      if (showMem) {
        const ramY = stageTop + 14;
        const ramVal = Object.keys(sim.ram || {}).length ? hex(Object.values(sim.ram)[0]) : '0x0000';
        const mH = 34;
        const marY = ramY;
        const mdrY = ramY + mH + 8;

        const isMar = this.highlightNodes.has('MAR');
        PB.Px.drawPixelChip(ctx, rx, marY, chipW, mH, 'MAR', hex(regs.MAR), {
          active: isMar, small: true,
          inspected: this.inspectedPart && this.inspectedPart.key === 'MAR',
          dropOffset: this.getDropOffset('MAR'),
        });
        this.hit('inspect:MAR', rx, marY, chipW, mH);
        nodePos.MAR = { cx: rx + chipW / 2, cy: marY + mH / 2 };
        this.lastChipCenters.MAR = nodePos.MAR;
        if (hasSig('MAR_in')) {
          const on = sigs.includes('MAR_in');
          PB.Px.drawPixelBtn(ctx, rPinX, marY + 8, pinW, 18, 'IN', on ? 'mint' : 'cream', on, { fontSize: 7.5, validDrop: draggingOut });
          this.hit('pin:MAR_in', rPinX, marY + 6, pinW, 22, { sig: 'MAR_in' });
          if (on) { ctx.fillStyle = '#52d198'; ctx.fillRect(busX + 3, marY + 15, rPinX - busX - 3, 3); }
        }

        const isMdr = this.highlightNodes.has('MDR');
        PB.Px.drawPixelChip(ctx, rx, mdrY, chipW, mH, 'MDR', hex(regs.MDR), {
          active: isMdr, isErr: this.errorActive && isMdr, small: true,
          inspected: this.inspectedPart && this.inspectedPart.key === 'MDR',
          dropOffset: this.getDropOffset('MDR'),
        });
        this.hit('inspect:MDR', rx, mdrY, chipW, mH);
        nodePos.MDR = { cx: rx + chipW / 2, cy: mdrY + mH / 2 };
        this.lastChipCenters.MDR = nodePos.MDR;
        if (hasSig('MDR_out')) {
          const on = sigs.includes('MDR_out');
          PB.Px.drawPixelBtn(ctx, rPinX, mdrY + 1, pinW, 15, 'OUT', on ? 'coral' : 'cream', on, {
            fontSize: 7,
            invalidDrop: draggingOut && this.dragState.sig !== 'MDR_out',
          });
          this.hit('pin:MDR_out', rPinX, mdrY, pinW, 17, { sig: 'MDR_out' });
          if (on) { ctx.fillStyle = '#ff6b6b'; ctx.fillRect(busX + 3, mdrY + 7, rPinX - busX - 3, 3); }
        }
        if (hasSig('MDR_in')) {
          const on = sigs.includes('MDR_in');
          PB.Px.drawPixelBtn(ctx, rPinX, mdrY + 18, pinW, 15, 'IN', on ? 'mint' : 'cream', on, { fontSize: 7, validDrop: draggingOut });
          this.hit('pin:MDR_in', rPinX, mdrY + 17, pinW, 17, { sig: 'MDR_in' });
          if (on) { ctx.fillStyle = '#52d198'; ctx.fillRect(busX + 3, mdrY + 24, rPinX - busX - 3, 3); }
        }

        const ramW = Math.min(76, Math.max(58, rPinX - busX - 14));
        const ramX = Math.round(busX + (rPinX - busX - ramW) / 2);
        PB.Px.drawPixelRam(ctx, ramX, ramY + 12, ramW, 46, ramVal, !!sim.memPending, this.highlightNodes.has('RAM'), this.errorActive && this.highlightNodes.has('RAM'), this.time, this.getDropOffset('RAM'));
        this.hit('inspect:RAM', ramX, ramY + 12, ramW, 46);
        nodePos.RAM = { cx: ramX + ramW / 2, cy: ramY + 35 };
        this.lastChipCenters.RAM = nodePos.RAM;
      }

      if (showAlu) {
        const yH = showMem ? 34 : 40;
        const aluH = showMem ? 32 : 38;
        const zH = showMem ? 34 : 40;
        const baseAluY = showMem ? stageBot - (yH + aluH + zH + 20) : Math.round(stageTop + 18 + (stageH - 28 - (yH + aluH + zH + 20)) / 2);

        if (hasSig('Y_in')) {
          const isY = this.highlightNodes.has('Y');
          PB.Px.drawPixelChip(ctx, rx, baseAluY, chipW, yH, 'Y', hex(regs.Y), {
            active: isY, small: showMem,
            inspected: this.inspectedPart && this.inspectedPart.key === 'Y',
            dropOffset: this.getDropOffset('Y'),
          });
          this.hit('inspect:Y', rx, baseAluY, chipW, yH);
          nodePos.Y = { cx: rx + chipW / 2, cy: baseAluY + yH / 2 };
          this.lastChipCenters.Y = nodePos.Y;
          const on = sigs.includes('Y_in');
          PB.Px.drawPixelBtn(ctx, rPinX, baseAluY + 8, pinW, 18, 'IN', on ? 'sun' : 'cream', on, { fontSize: 7.5, validDrop: draggingOut });
          this.hit('pin:Y_in', rPinX, baseAluY + 6, pinW, 22, { sig: 'Y_in' });
          if (on) { ctx.fillStyle = '#ffbe0b'; ctx.fillRect(busX + 3, baseAluY + 15, rPinX - busX - 3, 3); }
        }

        const aluY = baseAluY + yH + 8;
        const aluAct = this.highlightNodes.has('ALU') || sigs.some((s) => s.startsWith('ALU_'));
        const opSym = sigs.includes('ALU_XOR') ? 'XOR' : sigs.includes('ALU_SUB') ? 'SUB' : sigs.includes('ALU_DEC') ? '-1' : sigs.includes('ALU_ADD') ? 'ADD' : 'ALU';
        PB.Px.drawPixelAlu(ctx, rx, aluY, chipW, aluH, aluAct, opSym, this.time, this.getDropOffset('ALU'));
        this.hit('inspect:ALU', rx, aluY, chipW, aluH);
        nodePos.ALU = { cx: rx + chipW / 2, cy: aluY + aluH / 2 };
        this.lastChipCenters.ALU = nodePos.ALU;
        nodePos.MUX = { cx: rx + 10, cy: aluY };

        const zY = aluY + aluH + 8;
        const isZ = this.highlightNodes.has('Z');
        PB.Px.drawPixelChip(ctx, rx, zY, chipW, zH, 'Z', hex(regs.Z), {
          active: isZ, small: showMem,
          inspected: this.inspectedPart && this.inspectedPart.key === 'Z',
          dropOffset: this.getDropOffset('Z'),
        });
        this.hit('inspect:Z', rx, zY, chipW, zH);
        nodePos.Z = { cx: rx + chipW / 2, cy: zY + zH / 2 };
        this.lastChipCenters.Z = nodePos.Z;
        if (hasSig('Z_out')) {
          const on = sigs.includes('Z_out');
          PB.Px.drawPixelBtn(ctx, rPinX, zY + 1, pinW, 15, 'OUT', on ? 'coral' : 'cream', on, {
            fontSize: 7,
            invalidDrop: draggingOut && this.dragState.sig !== 'Z_out',
          });
          this.hit('pin:Z_out', rPinX, zY, pinW, 17, { sig: 'Z_out' });
          if (on) { ctx.fillStyle = '#ff6b6b'; ctx.fillRect(busX + 3, zY + 7, rPinX - busX - 3, 3); }
        }
        if (hasSig('Z_in')) {
          const on = sigs.includes('Z_in');
          PB.Px.drawPixelBtn(ctx, rPinX, zY + 18, pinW, 15, 'IN', on ? 'sun' : 'cream', on, { fontSize: 7, validDrop: draggingOut });
          this.hit('pin:Z_in', rPinX, zY + 17, pinW, 17, { sig: 'Z_in' });
          if (on) { ctx.fillStyle = '#ffbe0b'; ctx.fillRect(busX + 3, zY + 24, rPinX - busX - 3, 3); }
        }
      }

      if (this.errorActive && this.shake > 0.1) {
        PB.Px.drawLightning(ctx, busX - 24, stageTop + 40, busX + 24, stageBot - 40);
      }

      // Gemas pixel-art animadas viajando por el Bus CON VALOR HEX FLOTANDO!
      for (const p of this.pulses) {
        if (p.delay > 0) continue;
        const a = nodePos[p.from];
        const b = nodePos[p.to] || nodePos.BUS || { cx: busX, cy: stageTop + 20 };
        if (!a || !b) continue;
        const u = Math.min(1, p.t);
        let px, py;
        if (p.from === 'ALU' && p.to === 'Z') {
          px = a.cx + (b.cx - a.cx) * u;
          py = a.cy + (b.cy - a.cy) * u;
        } else if ((p.from === 'MAR' || p.from === 'MDR') && p.to === 'RAM') {
          px = a.cx + (b.cx - a.cx) * u;
          py = a.cy + (b.cy - a.cy) * u;
        } else if (p.from === 'RAM' && p.to === 'MDR') {
          px = a.cx + (b.cx - a.cx) * u;
          py = a.cy + (b.cy - a.cy) * u;
        } else if (u < 0.35) {
          const k = u / 0.35;
          px = a.cx + (busX - a.cx) * k;
          py = a.cy;
        } else if (u < 0.7) {
          const k = (u - 0.35) / 0.35;
          px = busX;
          py = a.cy + (b.cy - a.cy) * k;
        } else {
          const k = (u - 0.7) / 0.3;
          px = busX + (b.cx - busX) * k;
          py = b.cy;
        }
        PB.Px.drawGemWithHex(ctx, px, py, p.hexVal, p.color);
      }

      // ===== DECK INFERIOR DE CONSOLA =====
      const dy = deckTop;
      PB.Px.drawPixelPanel(ctx, 10, dy, w - 20, h - dy - 10, '#f3e4c3', 0);

      const tutActive = app.tutorial && app.tutorial.getCurrent() && !app.modalOpen;
      const hasInsp = !!(this.inspectedPart && this.time <= this.inspectedPart.until);
      const hasErr = !!(this.errorActive && sim.lastError);
      const mood = hasErr ? 'shock' : sim.finished ? 'cool' : sim.cycleIndex > 0 ? 'happy' : 'idle';
      const msgTitle = hasErr
        ? '¡ALERTA EN PLACA!'
        : `T${app.selectedCycle + 1}: ${PB.formatRtl(cyc, '1bus')}`;
      const msgText = hasErr
        ? sim.lastError.msg
        : m.coach;
      if (tutActive && !hasInsp) {
        PB.Px.drawPixelPanel(ctx, 18, dy + 8, w - 36, 46, '#fff8e7', 2);
        ctx.fillStyle = '#2f7bc4';
        ctx.font = '900 10px ui-monospace, Menlo, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(msgTitle, w / 2, dy + 31);
      } else {
        this.drawChippiBox(ctx, 18, dy + 7, w - 36, 58, mood, msgTitle, msgText);
      }

      let curY = dy + 72;

      if (!isSimple) {
        // 2. Cartuchos de ciclo T1..T9 (+ / -) adaptativos
        const prog = app.program;
        const cCount = prog.length;
        const dense = cCount >= 7;
        const utilW = dense ? 24 : 29;
        const canAdd = cCount < (m.maxCycles || 7);
        const canDel = cCount > 1;
        const gapC = dense ? 3 : 4;
        const availW = w - 36 - (canAdd ? utilW + gapC : 0) - (canDel ? utilW + gapC : 0);
        const cw = Math.min(48, Math.floor((availW - (cCount - 1) * gapC) / cCount));
        let cx = 18;
        for (let i = 0; i < cCount; i++) {
          const has = prog[i].signals.length > 0;
          const isSel = i === app.selectedCycle;
          const isErr = sim.lastError && sim.lastError.cycle === i + 1;
          const col = isErr ? 'red' : isSel ? 'coral' : has ? 'mint' : 'cream';
          PB.Px.drawPixelBtn(ctx, cx, curY, cw, 30, `T${i + 1}`, col, isSel, {
            fontSize: dense ? 8.5 : 10,
            led: dense ? undefined : has,
          });
          this.hit(`cyc:${i}`, cx, curY, cw, 30);
          cx += cw + gapC;
        }
        if (canAdd) {
          PB.Px.drawPixelBtn(ctx, cx, curY, utilW, 30, '+', 'sun', false, { fontSize: 13 });
          this.hit('cyc:add', cx, curY, utilW, 30);
          cx += utilW + gapC;
        }
        if (canDel) {
          PB.Px.drawPixelBtn(ctx, cx, curY, utilW, 30, '−', 'slate', false, { fontSize: 13 });
          this.hit('cyc:del', cx, curY, utilW, 30);
        }
        curY += 38;

        // 3. Teclas auxiliares de ALU / RAM / Control desbloqueadas
        const auxKeys = ['ALU_ADD', 'ALU_SUB', 'ALU_XOR', 'ALU_DEC', 'ALU_INC', 'MUX_4', 'MUX_1', 'Read', 'Write', 'WMFC', 'SKIP_IF_Z0', 'END']
          .filter((s) => hasSig(s));
        if (auxKeys.length) {
          const cols = Math.min(4, Math.max(2, auxKeys.length));
          const rows = Math.ceil(auxKeys.length / cols);
          const kw = Math.floor((w - 36 - (cols - 1) * 5) / cols);
          const kh = rows > 2 ? 24 : rows > 1 ? 30 : 36;
          auxKeys.forEach((s, i) => {
            const c = i % cols;
            const r = Math.floor(i / cols);
            const bx = 18 + c * (kw + 5);
            const by = curY + r * (kh + 4);
            const on = sigs.includes(s);
            const pal = s.startsWith('ALU_') || s.startsWith('MUX_') ? (on ? 'sun' : 'cream')
              : s === 'Read' || s === 'Write' || s === 'WMFC' ? (on ? 'mint' : 'cream')
                : (on ? 'lavender' : 'cream');
            PB.Px.drawPixelBtn(ctx, bx, by, kw, kh, PB.SIG_LABELS[s] || s, pal, on, {
              fontSize: rows > 2 ? 8.5 : 9.5,
              led: rows > 2 ? undefined : on,
            });
            this.hit(`pin:${s}`, bx, by, kw, kh, { sig: s });
          });
        }
      }

      // 4. Dock de Transporte
      const btnY = h - 60;
      const bw = w - 36;
      if (isSimple) {
        const w1 = Math.floor(bw * 0.24);
        const w2 = Math.floor(bw * 0.40);
        const w3 = bw - w1 - w2 - 12;
        PB.Px.drawPixelBtn(ctx, 18, btnY, w1, 44, '↺', 'cream', this.pressedId === 'btn:reset', { fontSize: 16 });
        this.hit('btn:reset', 18, btnY, w1, 44);
        PB.Px.drawPixelBtn(ctx, 18 + w1 + 6, btnY, w2, 44, '▶ PULSO', 'coral', this.pressedId === 'btn:step', { fontSize: 12 });
        this.hit('btn:step', 18 + w1 + 6, btnY, w2, 44);
        PB.Px.drawPixelBtn(ctx, 18 + w1 + w2 + 12, btnY, w3, 44, '✓ VALIDAR', 'mint', this.pressedId === 'btn:validate', { fontSize: 10.5 });
        this.hit('btn:validate', 18 + w1 + w2 + 12, btnY, w3, 44);
      } else {
        const w1 = Math.floor(bw * 0.17);
        const w2 = Math.floor(bw * 0.30);
        const w3 = Math.floor(bw * 0.20);
        const w4 = bw - w1 - w2 - w3 - 15;
        let bx = 18;
        PB.Px.drawPixelBtn(ctx, bx, btnY, w1, 44, '↺', 'cream', this.pressedId === 'btn:reset', { fontSize: 15 });
        this.hit('btn:reset', bx, btnY, w1, 44); bx += w1 + 5;
        PB.Px.drawPixelBtn(ctx, bx, btnY, w2, 44, '▶ PASO', 'coral', this.pressedId === 'btn:step', { fontSize: 11 });
        this.hit('btn:step', bx, btnY, w2, 44); bx += w2 + 5;
        PB.Px.drawPixelBtn(ctx, bx, btnY, w3, 44, app.playTimer ? '❚❚' : '▶▶', app.playTimer ? 'sun' : 'sky', !!app.playTimer, { fontSize: 12 });
        this.hit('btn:play', bx, btnY, w3, 44); bx += w3 + 5;
        PB.Px.drawPixelBtn(ctx, bx, btnY, w4, 44, '✓ VALIDAR', 'mint', this.pressedId === 'btn:validate', { fontSize: 10 });
        this.hit('btn:validate', bx, btnY, w4, 44);
      }
    }

    // ===== Auditoría 2024 + Comparativa CALL vs RET dentro de m6_1_call =====
    drawFinalAudit(ctx, w, h, app) {
      const lv = app.lab;
      PB.Px.drawPixelPanel(ctx, 14, 92, w - 28, h - 168, '#f3e4c3', 3);
      this.drawChippiBox(ctx, 22, 102, w - 44, 58, lv.qTech === 'nano' && lv.qFake === 'nanopc' ? 'cool' : 'think', 'AUDITORÍA EX. 23/01/2024', 'Responde las 2 preguntas reales y repasa CALL vs RET abajo.');

      const bw = Math.floor((w - 54) / 2);
      ctx.fillStyle = PB.Px.INK;
      ctx.font = '900 10.5px ui-monospace, Menlo, monospace';
      ctx.textAlign = 'left';
      ctx.fillText('1) En Ex. 2024, ¿qué técnica ocupa menos?', 24, 178);
      PB.Px.drawPixelBtn(ctx, 24, 192, bw, 44, 'Nanoprog. (46.2k)', lv.qTech === 'nano' ? 'mint' : 'cream', lv.qTech === 'nano', { fontSize: 9.5, led: lv.qTech === 'nano' });
      this.hit('lab:qTech:nano', 24, 192, bw, 44);
      PB.Px.drawPixelBtn(ctx, 30 + bw, 192, bw, 44, 'Residual (140.9k)', lv.qTech === 'res' ? 'coral' : 'cream', lv.qTech === 'res', { fontSize: 9.5, led: lv.qTech === 'res' });
      this.hit('lab:qTech:res', 30 + bw, 192, bw, 44);

      ctx.fillStyle = PB.Px.INK;
      ctx.fillText('2) ¿Qué término NO existe en UC (TT#11)?', 24, 258);
      PB.Px.drawPixelBtn(ctx, 24, 272, bw, 44, 'Nano-PC', lv.qFake === 'nanopc' ? 'mint' : 'cream', lv.qFake === 'nanopc', { fontSize: 10.5, led: lv.qFake === 'nanopc' });
      this.hit('lab:qFake:nanopc', 24, 272, bw, 44);
      PB.Px.drawPixelBtn(ctx, 30 + bw, 272, bw, 44, 'Ctrl. Residual', lv.qFake === 'residual' ? 'coral' : 'cream', lv.qFake === 'residual', { fontSize: 10, led: lv.qFake === 'residual' });
      this.hit('lab:qFake:residual', 30 + bw, 272, bw, 44);

      // Tarjeta comparativa CALL X vs RET en papel
      PB.Px.drawPixelPanel(ctx, 22, 336, w - 44, 108, '#fff8e7', 2);
      ctx.fillStyle = '#6c46bd';
      ctx.font = '900 9.5px ui-monospace, Menlo, monospace';
      ctx.fillText('✍️ CHULETA PILA EN RAM (CRECE HACIA ABAJO):', 32, 353);
      ctx.fillStyle = PB.Px.INK;
      ctx.font = 'bold 9.5px ui-monospace, Menlo, monospace';
      ctx.fillText('CALL X:  SP ← SP − 1;  M[SP] ← PC;  PC ← X', 32, 375);
      ctx.fillText('RET:     PC ← M[SP];   SP ← SP + 1', 32, 396);
      ctx.fillStyle = '#166544';
      ctx.fillText('(En RET primero lees M[SP] y luego subes SP+1)', 32, 418);

      PB.Px.drawPixelBtn(ctx, 20, h - 64, w - 40, 46, '✓ VALIDAR TODO (CALL X + AUDITORÍA)', 'mint', false, { fontSize: 10.5 });
      this.hit('btn:validate', 20, h - 64, w - 40, 46);
    }

    // ===== Modo CPU 3 Buses (3.1) con gemas Hex e Inspector =====
    drawCpu3Bus(ctx, w, h, app) {
      const sim = app.sim;
      const regs = sim.regs || {};
      const sigs = (app.program[0] && app.program[0].signals) || [];
      this.drawGoalBanner(ctx, w, app, '1 CICLO');

      const bA = Math.round(w * 0.44), bB = Math.round(w * 0.57), bC = Math.round(w * 0.88);
      [[bA, '#ff6b6b', 'A'], [bB, '#55aef7', 'B'], [bC, '#52d198', 'C']].forEach(([bx, col, lbl]) => {
        ctx.fillStyle = PB.Px.INK; ctx.fillRect(bx - 5, 84, 10, 224);
        ctx.fillStyle = col; ctx.fillRect(bx - 2, 86, 4, 220);
        PB.Px.drawPixelPanel(ctx, bx - 13, 62, 26, 20, col, 1);
        ctx.fillStyle = PB.Px.INK; ctx.font = '900 10px ui-monospace, Menlo, monospace';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(lbl, bx, 72);
      });

      const nodePos = {};
      ['R0', 'R1', 'R2', 'R3'].forEach((r, i) => {
        const y = 90 + i * 54;
        PB.Px.drawPixelChip(ctx, 16, y, 80, 42, r, PB.hex(regs[r]), {
          active: this.highlightNodes.has(r),
          inspected: this.inspectedPart && this.inspectedPart.key === r,
          dropOffset: this.getDropOffset(r),
        });
        this.hit(`inspect:${r}`, 16, y, 80, 42);
        nodePos[r] = { cx: 56, cy: y + 21 };
        this.lastChipCenters[r] = nodePos[r];

        const cols = [['A_' + r, 'A', 'coral', bA], ['B_' + r, 'B', 'sky', bB], ['C_' + r, 'C', 'mint', bC]];
        cols.forEach(([s, txt, pal, targetBus], j) => {
          const on = sigs.includes(s);
          const bx = 102 + j * 22;
          PB.Px.drawPixelBtn(ctx, bx, y + 10, 20, 22, txt, on ? pal : 'cream', on, { fontSize: 8.5 });
          this.hit(`pin:${s}`, bx, y + 8, 20, 26, { sig: s });
          if (on) {
            ctx.fillStyle = j === 0 ? '#ff6b6b' : j === 1 ? '#55aef7' : '#52d198';
            ctx.fillRect(bx + 20, y + 20, targetBus - (bx + 20), 2);
          }
        });
      });

      const aluX = bB + 14, aluY = 170, aluW = bC - bB - 28, aluH = 48;
      PB.Px.drawPixelAlu(ctx, aluX, aluY, aluW, aluH, sigs.some((s) => s.startsWith('ALU_')), 'ALU', this.time, this.getDropOffset('ALU'));
      this.hit('inspect:ALU', aluX, aluY, aluW, aluH);
      nodePos.ALU = { cx: aluX + aluW / 2, cy: aluY + aluH / 2 };

      // Gemas en los 3 buses
      for (const p of this.pulses) {
        if (p.delay > 0) continue;
        const a = nodePos[p.from];
        const b = nodePos[p.to];
        if (!a || !b) continue;
        const u = Math.min(1, p.t);
        const bx = p.bus === 'A' ? bA : p.bus === 'B' ? bB : bC;
        const px = u < 0.5 ? a.cx + (bx - a.cx) * (u * 2) : bx + (b.cx - bx) * ((u - 0.5) * 2);
        const py = a.cy + (b.cy - a.cy) * u;
        PB.Px.drawGemWithHex(ctx, px, py, p.hexVal, p.color);
      }

      const dy = h - 222;
      PB.Px.drawPixelPanel(ctx, 10, dy, w - 20, h - dy - 10, '#f3e4c3', 0);
      this.drawChippiBox(ctx, 18, dy + 8, w - 36, 58, sim.regs.R2 === 0x0020 ? 'cool' : 'happy', `T1: ${PB.formatRtl(app.program[0], '3bus')}`, app.mission.coach);

      const ops = [['ALU_ADD', 'ALU +'], ['ALU_SUB', 'ALU −'], ['ALU_XOR', 'ALU ⊕']];
      const ow = Math.floor((w - 46) / 3);
      ops.forEach(([s, lbl], i) => {
        const on = sigs.includes(s);
        PB.Px.drawPixelBtn(ctx, 18 + i * (ow + 5), dy + 78, ow, 38, lbl, on ? 'sun' : 'cream', on, { led: on });
        this.hit(`pin:${s}`, 18 + i * (ow + 5), dy + 78, ow, 38, { sig: s });
      });

      const by = h - 62;
      const bw = w - 36;
      PB.Px.drawPixelBtn(ctx, 18, by, Math.floor(bw * 0.2), 44, '↺', 'cream', false, { fontSize: 16 });
      this.hit('btn:reset', 18, by, Math.floor(bw * 0.2), 44);
      PB.Px.drawPixelBtn(ctx, 18 + Math.floor(bw * 0.2) + 6, by, Math.floor(bw * 0.38), 44, '▶ PULSO', 'coral', false, { fontSize: 11.5 });
      this.hit('btn:step', 18 + Math.floor(bw * 0.2) + 6, by, Math.floor(bw * 0.38), 44);
      const vx = 18 + Math.floor(bw * 0.2) + Math.floor(bw * 0.38) + 12;
      PB.Px.drawPixelBtn(ctx, vx, by, bw - (vx - 18), 44, '✓ VALIDAR', 'mint', false, { fontSize: 10.5 });
      this.hit('btn:validate', vx, by, bw - (vx - 18), 44);
    }

    // ===== LAB 2.1: Monta el Datapath de 1 Bus (Ex. 2019, 2020, Feb 2024) =====
    drawLabDatapath(ctx, w, h, app) {
      const lv = app.lab;
      const slots = lv.slots || {};
      const sel = lv.selected || 'MAR';
      const okCount = [
        slots.addr === 'MAR',
        slots.data === 'MDR',
        slots.aluA === 'MUX_Y',
        slots.aluOut === 'Z',
        slots.uc === 'IR',
      ].filter(Boolean).length;

      this.drawGoalBanner(ctx, w, app, `${okCount}/5 CHIPS`);

      // Placa esquemática de 1 Bus (y=58..384)
      const stTop = 58, stH = 322;
      PB.Px.drawPixelPanel(ctx, 12, stTop, w - 24, stH, '#2f7c5b', 3);

      const busX = Math.round(w * 0.40);
      ctx.fillStyle = PB.Px.INK;
      ctx.fillRect(busX - 5, stTop + 18, 10, stH - 32);
      ctx.fillStyle = '#ffbe0b';
      ctx.fillRect(busX - 2, stTop + 20, 4, stH - 36);
      ctx.fillStyle = '#fff8e7';
      ctx.font = '900 8px ui-monospace, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.fillText('BUS ÚNICO', busX, stTop + 11);

      // Columna izquierda fija: Banco R0..R3 + PC + UC abajo
      PB.Px.drawPixelPanel(ctx, 22, stTop + 24, 96, 54, '#55aef7', 2);
      ctx.fillStyle = '#ffffff'; ctx.font = '900 9.5px ui-monospace, Menlo, monospace';
      ctx.fillText('R0..R3 + PC', 70, stTop + 44);
      ctx.font = 'bold 8px ui-monospace, Menlo, monospace';
      ctx.fillText('IN ↔ OUT', 70, stTop + 60);
      ctx.fillStyle = '#ffbe0b'; ctx.fillRect(118, stTop + 50, busX - 122, 3);

      // Caja UC abajo a la izquierda
      PB.Px.drawPixelPanel(ctx, 22, stTop + 226, 98, 78, '#9b72f2', 2);
      ctx.fillStyle = '#ffffff'; ctx.font = '900 9.5px ui-monospace, Menlo, monospace';
      ctx.fillText('UNIDAD CTRL', 71, stTop + 244);
      ctx.font = 'bold 8px ui-monospace, Menlo, monospace';
      ctx.fillText('ROM/PLA f(IR)', 71, stTop + 260);
      ctx.fillText('+ Flags + CLK', 71, stTop + 275);
      // Flecha desde zócalo IR hacia UC
      ctx.fillStyle = '#fff176';
      ctx.fillRect(70, stTop + 194, 4, 32);

      // Bloque RAM arriba a la derecha
      const ramX = w - 82;
      PB.Px.drawPixelPanel(ctx, ramX, stTop + 24, 60, 108, '#d2fae5', 2);
      ctx.fillStyle = PB.Px.INK; ctx.font = '900 9.5px ui-monospace, Menlo, monospace';
      ctx.fillText('RAM', ramX + 30, stTop + 54);
      ctx.font = 'bold 7.5px ui-monospace, Menlo, monospace';
      ctx.fillText('Dir ↑', ramX + 30, stTop + 74);
      ctx.fillText('Datos ↔', ramX + 30, stTop + 104);

      // ALU fija en medio derecha
      const aluX = busX + 28, aluY = stTop + 192, aluW = 104, aluH = 38;
      PB.Px.drawPixelAlu(ctx, aluX, aluY, aluW, aluH, okCount === 5, 'ALU +/−', this.time);
      // Cable entrada B directa del Bus a ALU
      ctx.fillStyle = '#ffbe0b';
      ctx.fillRect(busX + 3, aluY + 18, aluX - busX - 3, 3);

      // Función para dibujar los 5 zócalos dorados interactivos
      const drawSocket = (slotKey, expect, x, y, sw, sh, hintLbl) => {
        const cur = slots[slotKey];
        const isRight = cur === expect;
        const bg = !cur ? '#fff0b3' : isRight ? '#9ef0cb' : '#ff9e9e';
        PB.Px.drawPixelPanel(ctx, x, y, sw, sh, bg, 2);
        if (!cur) {
          ctx.strokeStyle = '#d49000';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(x + 4, y + 4, sw - 8, sh - 8);
        }
        ctx.fillStyle = PB.Px.INK;
        ctx.font = '900 9px ui-monospace, Menlo, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(cur ? `${cur === 'MUX_Y' ? 'Y + MUX 4' : cur} ${isRight ? '✓' : '✕'}` : `[? ${hintLbl}]`, x + sw / 2, y + sh / 2);
        this.hit(`dp:slot:${slotKey}`, x, y, sw, sh);
      };

      // 1) Zócalo MAR (Bus -> Dir RAM)
      ctx.fillStyle = '#52d198'; ctx.fillRect(busX + 3, stTop + 44, ramX - busX - 6, 3);
      drawSocket('addr', 'MAR', busX + 18, stTop + 26, ramX - busX - 28, 36, '→ Dir RAM');

      // 2) Zócalo MDR (Bus <-> Datos RAM)
      ctx.fillStyle = '#52d198'; ctx.fillRect(busX + 3, stTop + 98, ramX - busX - 6, 3);
      drawSocket('data', 'MDR', busX + 18, stTop + 80, ramX - busX - 28, 36, '↔ Dato RAM');

      // 3) Zócalo MUX_Y (Bus -> Entrada A ALU)
      ctx.fillStyle = '#ffbe0b'; ctx.fillRect(busX + 3, stTop + 154, 18, 3);
      ctx.fillRect(aluX + 50, stTop + 172, 4, 20);
      drawSocket('aluA', 'MUX_Y', busX + 18, stTop + 136, 132, 36, 'Entrada A ALU');

      // 4) Zócalo Z (Salida ALU -> triestado Bus)
      ctx.fillStyle = '#ffbe0b'; ctx.fillRect(aluX + 50, aluY + aluH, 4, 16);
      ctx.fillRect(busX + 3, stTop + 264, 18, 3);
      drawSocket('aluOut', 'Z', busX + 18, stTop + 246, 132, 36, 'Salida ALU→Bus');

      // 5) Zócalo IR (Bus -> opcode UC)
      ctx.fillStyle = '#9b72f2'; ctx.fillRect(118, stTop + 174, busX - 122, 3);
      drawSocket('uc', 'IR', 22, stTop + 154, 98, 40, 'Opcode → UC');

      // Deck inferior: CHIPPI + Bandeja de 5 chips para soldar
      const dy = 388;
      PB.Px.drawPixelPanel(ctx, 10, dy, w - 20, h - dy - 10, '#f3e4c3', 0);

      const chipDesc = {
        MAR: 'MAR: recibe dirección del Bus Interno (MAR_in) y ataca el Bus de Direcciones de RAM.',
        MDR: 'MDR/MBR: buzón bidireccional del dato entre la RAM y el Bus Único.',
        MUX_Y: 'Y + MUX (+4): alimenta la entrada A de la ALU (la entrada B viene directa del Bus).',
        Z: 'Z: recoge la salida de la ALU al final del ciclo para volcarla después al Bus con Z_out.',
        IR: 'IR: captura la instrucción leída y envía su código de operación a la Unidad de Control.',
      };
      const mood = okCount === 5 ? 'cool' : 'happy';
      const title = okCount === 5 ? '¡PLACA 1 BUS COMPLETA!' : `PIEZA ACTIVA: ${sel === 'MUX_Y' ? 'Y + MUX 4' : sel}`;
      this.drawChippiBox(ctx, 18, dy + 8, w - 36, 58, mood, title, okCount === 5 ? 'Este es exactamente el dibujo de examen (2019, 2020 y 2024). ¡Valídalo!' : chipDesc[sel]);

      const tray = [
        ['MAR', 'MAR', 'mint'],
        ['MDR', 'MDR / MBR', 'mint'],
        ['MUX_Y', 'Y + MUX 4', 'sun'],
        ['Z', 'Z (triest.)', 'sun'],
        ['IR', 'IR (opcode)', 'lavender'],
      ];
      const cw = Math.floor((w - 48) / 3);
      tray.forEach(([k, lbl, pal], i) => {
        const col = i % 3;
        const row = Math.floor(i / 3);
        const bx = 18 + col * (cw + 6);
        const by = dy + 76 + row * 44;
        const placedOk = Object.entries({ addr: 'MAR', data: 'MDR', aluA: 'MUX_Y', aluOut: 'Z', uc: 'IR' })
          .some(([sk, ek]) => ek === k && slots[sk] === k);
        const isSel = sel === k;
        PB.Px.drawPixelBtn(ctx, bx, by, cw, 38, lbl, isSel ? 'coral' : placedOk ? pal : 'cream', isSel, {
          fontSize: 9,
          led: placedOk,
        });
        this.hit(`dp:tray:${k}`, bx, by, cw, 38);
      });
      PB.Px.drawPixelBtn(ctx, 18 + 2 * (cw + 6), dy + 120, cw, 38, '↺ LIMPIAR', 'slate', false, { fontSize: 9 });
      this.hit('dp:clear', 18 + 2 * (cw + 6), dy + 120, cw, 38);

      PB.Px.drawPixelBtn(ctx, 18, h - 60, w - 36, 44, '✓ VALIDAR ESQUEMA DE 1 BUS', 'mint', false, { fontSize: 10.5 });
      this.hit('btn:validate', 18, h - 60, w - 36, 44);
    }

    // ===== LAB 2.3: Ingeniería Inversa + Osciloscopio de la UC =====
    drawLabRev(ctx, w, h, app) {
      const sim = app.sim;
      const lv = app.lab;
      this.drawGoalBanner(ctx, w, app, `PASO ${sim.cycleIndex}/3`);

      // Arriba: R1, R2, Osciloscopio UC + RAM, MAR, MDR
      PB.Px.drawPixelChip(ctx, 14, 58, 74, 36, 'R1', PB.hex(sim.regs.R1), { active: this.highlightNodes.has('R1'), small: true });
      PB.Px.drawPixelChip(ctx, 14, 100, 74, 36, 'R2', PB.hex(sim.regs.R2), { active: this.highlightNodes.has('R2'), small: true });

      // Mini-osciloscopio pixelado de la UC + RAM en el centro
      const midW = w - 196;
      const midX = 98;
      PB.Px.drawPixelRam(ctx, midX + Math.round((midW - 76) / 2), 58, 76, 44, '0x0077', !!sim.memPending, this.highlightNodes.has('RAM'), false, this.time);
      PB.Px.drawPixelPanel(ctx, midX, 106, midW, 32, '#2b2238', 2);
      ctx.strokeStyle = '#52d198';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let x = 0; x < midW - 12; x += 6) {
        const sq = ((Math.floor((x + this.time * 40) / 14) % 2) === 0) ? -5 : 5;
        const px = midX + 6 + x;
        const py = 122 + sq;
        if (x === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.stroke();

      PB.Px.drawPixelChip(ctx, w - 88, 58, 74, 36, 'MAR', PB.hex(sim.regs.MAR), { active: this.highlightNodes.has('MAR'), small: true });
      PB.Px.drawPixelChip(ctx, w - 88, 100, 74, 36, 'MDR', PB.hex(sim.regs.MDR), { active: this.highlightNodes.has('MDR'), small: true });

      const dy = 146;
      PB.Px.drawPixelPanel(ctx, 10, dy, w - 20, h - dy - 10, '#f3e4c3', 0);
      const rtlNow = sim.cycleIndex > 0 ? `T${sim.cycleIndex}: ${sim.lastRtl}` : 'INGENIERÍA INVERSA (EX. 2022)';
      this.drawChippiBox(ctx, 18, dy + 6, w - 36, 52, 'think', rtlNow, 'Pulsa ▶ PASO DEMO (3 pulsos) y deduce instrucción, entradas y traductor f(IR).');

      const sbw = Math.floor((w - 42) / 2);
      PB.Px.drawPixelBtn(ctx, 18, dy + 64, sbw, 30, '▶ PASO DEMO', 'coral', false, { fontSize: 9.5 });
      this.hit('btn:step', 18, dy + 64, sbw, 30);
      PB.Px.drawPixelBtn(ctx, 24 + sbw, dy + 64, sbw, 30, '↺ REINICIAR', 'cream', false, { fontSize: 9.5 });
      this.hit('btn:reset', 24 + sbw, dy + 64, sbw, 30);

      ctx.fillStyle = PB.Px.INK; ctx.font = '900 9.5px ui-monospace, Menlo, monospace'; ctx.textAlign = 'left';
      ctx.fillText('1) ¿Qué instrucción máquina ejecuta?', 18, dy + 108);
      const opts = [['load_ind', 'LOAD (R1) → R2'], ['store_ind', 'STORE R2 → (R1)'], ['mov', 'MOV R1 → R2'], ['add', 'ADD (R1), R2']];
      opts.forEach(([v, lbl], i) => {
        const bx = 18 + (i % 2) * (sbw + 6);
        const by = dy + 118 + Math.floor(i / 2) * 34;
        const on = lv.instr === v;
        PB.Px.drawPixelBtn(ctx, bx, by, sbw, 29, lbl, on ? 'sky' : 'cream', on, { fontSize: 9, led: on });
        this.hit(`lab:instr:${v}`, bx, by, sbw, 29);
      });

      ctx.fillStyle = PB.Px.INK; ctx.font = '900 9.5px ui-monospace, Menlo, monospace'; ctx.textAlign = 'left';
      ctx.fillText('2) Marca las 3 señales que ENTRAN a la UC:', 18, dy + 198);
      const ins = lv.ucInputs || [];
      const uo = [['IR', 'IR (opcode)'], ['PC', 'PC'], ['FLAGS', 'Flags ALU'], ['TRISTATE', 'Triestado'], ['CLK', 'Reloj CLK'], ['PORTS', 'Puertos E/S']];
      const uw = Math.floor((w - 48) / 3);
      uo.forEach(([v, lbl], i) => {
        const bx = 18 + (i % 3) * (uw + 6);
        const by = dy + 208 + Math.floor(i / 3) * 34;
        const on = ins.includes(v);
        PB.Px.drawPixelBtn(ctx, bx, by, uw, 29, lbl, on ? 'mint' : 'cream', on, { fontSize: 8.5, led: on });
        this.hit(`labtog:ucInputs:${v}`, bx, by, uw, 29);
      });

      ctx.fillStyle = PB.Px.INK; ctx.font = '900 9.5px ui-monospace, Menlo, monospace'; ctx.textAlign = 'left';
      ctx.fillText('3) ¿Qué circuito traduce f(IR) a dir. inicial (Ex. 2012)?', 18, dy + 288);
      PB.Px.drawPixelBtn(ctx, 18, dy + 298, sbw, 32, 'Memoria ROM / PLA', lv.mapper === 'rom_pla' ? 'mint' : 'cream', lv.mapper === 'rom_pla', { fontSize: 9, led: lv.mapper === 'rom_pla' });
      this.hit('lab:mapper:rom_pla', 18, dy + 298, sbw, 32);
      PB.Px.drawPixelBtn(ctx, 24 + sbw, dy + 298, sbw, 32, 'Un Contador / Reg.', lv.mapper === 'counter' ? 'coral' : 'cream', lv.mapper === 'counter', { fontSize: 9, led: lv.mapper === 'counter' });
      this.hit('lab:mapper:counter', 24 + sbw, dy + 298, sbw, 32);

      PB.Px.drawPixelBtn(ctx, 18, h - 58, w - 36, 42, '✓ VALIDAR LABORATORIO UC', 'mint', false, { fontSize: 10.5 });
      this.hit('btn:validate', 18, h - 58, w - 36, 42);
    }

    // ===== LAB 3.2: Tanenbaum Mic-1 (Rotor φ1..φ4 + PERC −35b + Horiz vs Vert) =====
    drawLabMic1(ctx, w, h, app) {
      const lv = app.lab;
      const tab = lv.tab || 0;
      this.drawGoalBanner(ctx, w, app, 'TANENBAUM');

      const slots = lv.slots || ['fetch', 'alu', 'latches', 'busc'];
      const okA = ['fetch', 'latches', 'alu', 'busc'].every((v, i) => slots[i] === v);
      const okB = lv.percBits === 5 && lv.saveBits === '35';
      const okC = lv.hvWhy === 'no_par' && lv.isaVsMicro === 'isa_micro';

      const tw = Math.floor((w - 40) / 3);
      [['0', 'A · φ1..φ4', okA], ['1', 'B · PERC 35b', okB], ['2', 'C · Horiz/Vert', okC]].forEach(([v, lbl, done], i) => {
        const x = 14 + i * (tw + 6);
        PB.Px.drawPixelBtn(ctx, x, 56, tw, 30, lbl, tab === Number(v) ? 'coral' : done ? 'mint' : 'cream', tab === Number(v), { fontSize: 9 });
        this.hit(`lab:tab:${v}`, x, 56, tw, 30);
      });

      const map = { fetch: 'Fetch μinst', latches: 'Latches A/B', alu: 'ALU+Desp+MAR', busc: 'Bus C+Next' };
      const colors = ['sky', 'coral', 'sun', 'mint'];

      if (tab === 0) {
        // Rotor pixel art animado de 4 fases arriba (y=94..198)
        const activePhase = Math.floor(this.time * 1.6) % 4;
        const cw = Math.floor((w - 44) / 4);
        slots.forEach((v, i) => {
          const x = 14 + i * (cw + 5);
          const glowing = i === activePhase;
          PB.Px.drawPixelBtn(ctx, x, 96, cw, 66, `φ${i + 1}`, colors[i], false, { fontSize: 15, active: glowing });
          ctx.fillStyle = PB.Px.INK;
          ctx.font = 'bold 7.8px ui-monospace, Menlo, monospace';
          ctx.textAlign = 'center';
          ctx.fillText(map[v].slice(0, 11), x + cw / 2, 148);
          this.hit(`labcyc:${i}`, x, 96, cw, 66);
        });

        const dy = 176;
        PB.Px.drawPixelPanel(ctx, 10, dy, w - 20, h - dy - 10, '#f3e4c3', 0);
        this.drawChippiBox(ctx, 18, dy + 8, w - 36, 56, okA ? 'cool' : 'happy', 'RELOJ DE 4 FASES (P.16-17)', okA ? '¡Orden perfecto! Pasa a la pestaña B (PERC 35b).' : 'Toca cada fila φ1..φ4 para ordenar los 4 subciclos de Mic-1.');

        slots.forEach((v, i) => {
          const y = dy + 74 + i * 46;
          PB.Px.drawPixelPanel(ctx, 18, y, w - 36, 38, i === activePhase ? '#fff6c4' : '#fff8e7', 2);
          ctx.fillStyle = PB.Px.INK; ctx.font = '900 10.5px ui-monospace, Menlo, monospace';
          ctx.textAlign = 'left'; ctx.fillText(`Subciclo φ${i + 1}`, 28, y + 20);
          PB.Px.drawPixelBtn(ctx, w - 166, y + 4, 140, 30, map[v], colors[i], false, { fontSize: 9.5 });
          this.hit(`labcyc:${i}`, w - 166, y + 4, 140, 30);
        });
      } else if (tab === 1) {
        // Máquina codificadora 48b -> 13b (-35b!)
        const bits = lv.percBits !== undefined ? lv.percBits : 4;
        PB.Px.drawPixelPanel(ctx, 14, 94, w - 28, 86, '#cce9ff', 3);
        ctx.fillStyle = PB.Px.INK; ctx.font = '900 9.5px ui-monospace, Menlo, monospace'; ctx.textAlign = 'center';
        ctx.fillText('16 REGS × 3 BUSES (A, B, C) · EX. ENE 2019 TT#21', w / 2, 110);
        PB.Px.drawPixelPanel(ctx, 24, 122, 120, 44, '#ffd6dc', 2);
        ctx.fillStyle = PB.Px.INK; ctx.fillText('SIN CODIFICAR', 84, 138);
        ctx.fillText('16+16+16 = 48 b', 84, 154);

        PB.Px.drawPixelPanel(ctx, w - 172, 122, 148, 44, bits === 5 ? '#d2fae5' : '#fff0b3', 2);
        ctx.fillStyle = PB.Px.INK; ctx.fillText('CODIFICADO + PERC', w - 98, 138);
        ctx.fillText(`4 + 4 + ${bits} = ${8 + bits} b`, w - 98, 154);

        const dy = 192;
        PB.Px.drawPixelPanel(ctx, 10, dy, w - 20, h - dy - 10, '#f3e4c3', 0);
        this.drawChippiBox(ctx, 18, dy + 8, w - 36, 56, okB ? 'cool' : 'think', 'SEÑAL PERC (PERMISO DE C)', 'En A y B siempre lees algún reg (4b), pero en C a veces NO escribes.');

        ctx.fillStyle = PB.Px.INK; ctx.font = '900 10px ui-monospace, Menlo, monospace'; ctx.textAlign = 'left';
        ctx.fillText('1) Bits para Bus C (16 regs + NO escribir):', 18, dy + 80);
        PB.Px.drawPixelPanel(ctx, 18, dy + 90, w - 36, 48, '#fff8e7', 2);
        ctx.fillStyle = PB.Px.INK; ctx.font = '900 13px ui-monospace, Menlo, monospace';
        ctx.fillText(`${bits} bits ${bits === 5 ? '(4b + 1b PERC ✓)' : '(sin estado reposo!)'}`, 28, dy + 115);
        PB.Px.drawPixelBtn(ctx, w - 106, dy + 97, 36, 34, '−', 'cream', false, { fontSize: 16 });
        this.hit('labstep:percBits:-1', w - 106, dy + 97, 36, 34);
        PB.Px.drawPixelBtn(ctx, w - 64, dy + 97, 36, 34, '+', 'sun', false, { fontSize: 16 });
        this.hit('labstep:percBits:1', w - 64, dy + 97, 36, 34);

        ctx.fillStyle = PB.Px.INK; ctx.font = '900 10px ui-monospace, Menlo, monospace'; ctx.textAlign = 'left';
        ctx.fillText('2) ¿Cuántos bits AHORRA en los 3 buses (48 → 13)?', 18, dy + 160);
        const sw = Math.floor((w - 46) / 3);
        [['35', '35 bits'], ['36', '36 bits'], ['29', '29 bits']].forEach(([v, lbl], i) => {
          const on = lv.saveBits === v;
          PB.Px.drawPixelBtn(ctx, 18 + i * (sw + 5), dy + 172, sw, 40, lbl, on ? (v === '35' ? 'mint' : 'coral') : 'cream', on, { led: on, fontSize: 10 });
          this.hit(`lab:saveBits:${v}`, 18 + i * (sw + 5), dy + 172, sw, 40);
        });
      } else {
        // Tab C: Horizontal (32b) vs Vertical (12b) Ex. Ene 2024 TT#12-13
        const cw = Math.floor((w - 38) / 2);
        PB.Px.drawPixelPanel(ctx, 14, 94, cw, 88, '#d2fae5', 3);
        ctx.fillStyle = PB.Px.INK; ctx.font = '900 9.5px ui-monospace, Menlo, monospace'; ctx.textAlign = 'center';
        ctx.fillText('HORIZONTAL (32b)', 14 + cw / 2, 110);
        ctx.font = 'bold 8.5px ui-monospace, Menlo, monospace';
        ctx.fillText('79×32 = 2528 b', 14 + cw / 2, 126);
        ctx.fillStyle = '#166544';
        ctx.fillText('1: pc:=pc+1; rd;', 14 + cw / 2, 148);
        ctx.fillText('(¡1 sola línea!)', 14 + cw / 2, 164);

        const rx = 24 + cw;
        PB.Px.drawPixelPanel(ctx, rx, 94, cw, 88, '#fff0b3', 3);
        ctx.fillStyle = PB.Px.INK; ctx.font = '900 9.5px ui-monospace, Menlo, monospace';
        ctx.fillText('VERTICAL (12b)', rx + cw / 2, 110);
        ctx.font = 'bold 8.5px ui-monospace, Menlo, monospace';
        ctx.fillText('160×12 = 1920 b', rx + cw / 2, 126);
        ctx.fillStyle = '#c94444';
        ctx.fillText('1: rd;  (LD_2)', rx + cw / 2, 148);
        ctx.fillText('2: pc:=pc+1; (ADD)', rx + cw / 2, 164);

        const dy = 194;
        PB.Px.drawPixelPanel(ctx, 10, dy, w - 20, h - dy - 10, '#f3e4c3', 0);
        this.drawChippiBox(ctx, 18, dy + 8, w - 36, 56, okC ? 'cool' : 'think', 'EX. ENERO 2024 · TT#12 Y #13', 'Dos preguntas reales seguidas del último examen sobre Tanenbaum.');

        const sbw = Math.floor((w - 42) / 2);
        ctx.fillStyle = PB.Px.INK; ctx.font = '900 9.5px ui-monospace, Menlo, monospace'; ctx.textAlign = 'left';
        ctx.fillText('1) ¿Por qué Vertical parte "pc:=pc+1; rd" en 2 líneas?', 18, dy + 80);
        PB.Px.drawPixelBtn(ctx, 18, dy + 92, sbw, 40, 'Falta paralelismo', lv.hvWhy === 'no_par' ? 'mint' : 'cream', lv.hvWhy === 'no_par', { fontSize: 9, led: lv.hvWhy === 'no_par' });
        this.hit('lab:hvWhy:no_par', 18, dy + 92, sbw, 40);
        PB.Px.drawPixelBtn(ctx, 24 + sbw, dy + 92, sbw, 40, 'Errata de impresión', lv.hvWhy === 'errata' ? 'coral' : 'cream', lv.hvWhy === 'errata', { fontSize: 9, led: lv.hvWhy === 'errata' });
        this.hit('lab:hvWhy:errata', 24 + sbw, dy + 92, sbw, 40);

        ctx.fillStyle = PB.Px.INK; ctx.font = '900 9.5px ui-monospace, Menlo, monospace'; ctx.textAlign = 'left';
        ctx.fillText('2) En Mic-1, LODD/ADDD frente a band/inv son:', 18, dy + 152);
        PB.Px.drawPixelBtn(ctx, 18, dy + 164, sbw, 40, 'ASM vs Microcódigo', lv.isaVsMicro === 'isa_micro' ? 'mint' : 'cream', lv.isaVsMicro === 'isa_micro', { fontSize: 9, led: lv.isaVsMicro === 'isa_micro' });
        this.hit('lab:isaVsMicro:isa_micro', 18, dy + 164, sbw, 40);
        PB.Px.drawPixelBtn(ctx, 24 + sbw, dy + 164, sbw, 40, 'Microcódigo vs ASM', lv.isaVsMicro === 'rev' ? 'coral' : 'cream', lv.isaVsMicro === 'rev', { fontSize: 9, led: lv.isaVsMicro === 'rev' });
        this.hit('lab:isaVsMicro:rev', 24 + sbw, dy + 164, sbw, 40);
      }

      PB.Px.drawPixelBtn(ctx, 18, h - 60, w - 36, 44, '✓ VALIDAR TANENBAUM MIC-1', 'mint', false, { fontSize: 10.5 });
      this.hit('btn:validate', 18, h - 60, w - 36, 44);
    }

    // ===== LAB 4.1: Cableada (PLA + Fusibles + ODE) vs Microprogramada (ROM) =====
    drawLabHwMp(ctx, w, h, app) {
      const lv = app.lab;
      this.drawGoalBanner(ctx, w, app, 'PLA vs ROM');
      const bw = Math.floor((w - 38) / 2);

      // Izquierda: PLA con sprites de fusibles reales!
      PB.Px.drawPixelPanel(ctx, 14, 58, bw, 118, lv.rewire ? '#ffd6dc' : '#fff0b3', 3);
      ctx.fillStyle = PB.Px.INK; ctx.font = '900 10px ui-monospace, Menlo, monospace';
      ctx.textAlign = 'center'; ctx.fillText('CABLEADA (PLA)', 14 + bw / 2, 73);
      for (let r = 0; r < 4; r++) {
        ctx.fillStyle = '#8f582c';
        ctx.fillRect(24, 88 + r * 16, bw - 20, 2);
        for (let c = 0; c < 4; c++) {
          const burnt = lv.rewire && (r === 1 || r === 2) && (c + r) % 2 === 0;
          PB.Px.drawSprite(ctx, burnt ? 'fuse_burnt' : 'fuse_ok', 28 + c * 32, 85 + r * 16, 2);
        }
      }
      ctx.fillStyle = lv.rewire ? '#c94444' : PB.Px.INK; ctx.font = 'bold 8.5px ui-monospace, Menlo, monospace';
      ctx.fillText(lv.rewire ? '¡FUSIBLES QUEMADOS!' : '+Rápida · Rígida', 14 + bw / 2, 162);

      // Derecha: ROM
      const rx = 24 + bw;
      PB.Px.drawPixelPanel(ctx, rx, 58, bw, 118, '#d2fae5', 3);
      ctx.fillStyle = PB.Px.INK; ctx.font = '900 10px ui-monospace, Menlo, monospace';
      ctx.fillText('MICROPROG. (ROM)', rx + bw / 2, 73);
      for (let r = 0; r < 5; r++) {
        const edited = lv.rewire && r === 2;
        ctx.fillStyle = edited ? '#ffbe0b' : '#2b2238';
        ctx.fillRect(rx + 16, 86 + r * 13, bw - 32, 9);
        ctx.fillStyle = edited ? PB.Px.INK : '#9ef0cb';
        ctx.font = 'bold 7.5px ui-monospace, Menlo, monospace';
        ctx.fillText(edited ? '10110010 (EDIT ✓)' : '01001101', rx + bw / 2, 91 + r * 13);
      }
      ctx.fillStyle = '#166544'; ctx.font = 'bold 8.5px ui-monospace, Menlo, monospace';
      ctx.fillText(lv.rewire ? 'Edita 1 fila ROM ✓' : 'Flexible · +Lenta', rx + bw / 2, 162);

      const dy = 186;
      PB.Px.drawPixelPanel(ctx, 10, dy, w - 20, h - dy - 10, '#f3e4c3', 0);
      this.drawChippiBox(ctx, 18, dy + 6, w - 36, 54, lv.rewire ? 'shock' : 'think', 'DISEÑO DE LA UC Y FLUJO ODE', 'Pulsa ⚡ para cambiar una instrucción y asigna cada arquitectura.');

      PB.Px.drawPixelBtn(ctx, 18, dy + 66, w - 36, 34, lv.rewire ? '↺ RESTAURAR PLA ORIGINAL' : '⚡ SIMULAR CAMBIO DE ISA', 'sun', !!lv.rewire, { fontSize: 10 });
      this.hit('labflip:rewire', 18, dy + 66, w - 36, 34);

      const sbw = Math.floor((w - 42) / 2);
      ctx.fillStyle = PB.Px.INK; ctx.textAlign = 'left'; ctx.font = '900 9.5px ui-monospace, Menlo, monospace';
      ctx.fillText('1) RISC sencillo que exige velocidad máxima:', 18, dy + 114);
      PB.Px.drawPixelBtn(ctx, 18, dy + 124, sbw, 36, 'Cableada PLA', lv.c1 === 'hw' ? 'mint' : 'cream', lv.c1 === 'hw', { led: lv.c1 === 'hw', fontSize: 9.5 });
      this.hit('lab:c1:hw', 18, dy + 124, sbw, 36);
      PB.Px.drawPixelBtn(ctx, 24 + sbw, dy + 124, sbw, 36, 'Microprog. ROM', lv.c1 === 'mp' ? 'coral' : 'cream', lv.c1 === 'mp', { led: lv.c1 === 'mp', fontSize: 9.5 });
      this.hit('lab:c1:mp', 24 + sbw, dy + 124, sbw, 36);

      ctx.fillStyle = PB.Px.INK; ctx.font = '900 9.5px ui-monospace, Menlo, monospace'; ctx.textAlign = 'left';
      ctx.fillText('2) CISC complejo con ampliaciones y parches:', 18, dy + 174);
      PB.Px.drawPixelBtn(ctx, 18, dy + 184, sbw, 36, 'Cableada PLA', lv.c2 === 'hw' ? 'coral' : 'cream', lv.c2 === 'hw', { led: lv.c2 === 'hw', fontSize: 9.5 });
      this.hit('lab:c2:hw', 18, dy + 184, sbw, 36);
      PB.Px.drawPixelBtn(ctx, 24 + sbw, dy + 184, sbw, 36, 'Microprog. ROM', lv.c2 === 'mp' ? 'mint' : 'cream', lv.c2 === 'mp', { led: lv.c2 === 'mp', fontSize: 9.5 });
      this.hit('lab:c2:mp', 24 + sbw, dy + 184, sbw, 36);

      ctx.fillStyle = PB.Px.INK; ctx.font = '900 9.5px ui-monospace, Menlo, monospace'; ctx.textAlign = 'left';
      ctx.fillText('3) Pasos del diseño cableado ODE (Teoría p.29):', 18, dy + 234);
      PB.Px.drawPixelBtn(ctx, 18, dy + 244, sbw, 36, 'FSM→Tabla→Min→PLA', lv.ode === 'fsm_pla' ? 'mint' : 'cream', lv.ode === 'fsm_pla', { led: lv.ode === 'fsm_pla', fontSize: 8.5 });
      this.hit('lab:ode:fsm_pla', 18, dy + 244, sbw, 36);
      PB.Px.drawPixelBtn(ctx, 24 + sbw, dy + 244, sbw, 36, 'ROM→Nano→Pila μPC', lv.ode === 'rom_nano' ? 'coral' : 'cream', lv.ode === 'rom_nano', { led: lv.ode === 'rom_nano', fontSize: 8.5 });
      this.hit('lab:ode:rom_nano', 24 + sbw, dy + 244, sbw, 36);

      PB.Px.drawPixelBtn(ctx, 18, h - 58, w - 36, 42, '✓ VALIDAR UNIDADES DE CONTROL', 'mint', false, { fontSize: 10.5 });
      this.hit('btn:validate', 18, h - 58, w - 36, 42);
    }

    // ===== LAB 4.2: Campos ROM (15+Ø vs 16+Ø, 14 en 2 grupos, Solapamiento 5+5) =====
    drawLabPack(ctx, w, h, app) {
      const lv = app.lab;
      const ph = lv.phase || 0;
      const b15 = lv.bits15 !== undefined ? lv.bits15 : 3;
      const bA = lv.bitsA !== undefined ? lv.bitsA : 4;
      const g1 = lv.g1 !== undefined ? lv.g1 : 2;
      const g2 = lv.g2 !== undefined ? lv.g2 : 2;
      this.drawGoalBanner(ctx, w, app, '3 RETOS');

      const tw = Math.floor((w - 40) / 3);
      [
        ['0', 'A · 15 vs 16', b15 === 4 && bA === 5],
        ['1', 'B · 14 (2g)', g1 === 3 && g2 === 3],
        ['2', 'C · Solapar', !!lv.overlap && lv.horiz === 'low_code'],
      ].forEach(([v, lbl, done], i) => {
        const x = 14 + i * (tw + 6);
        PB.Px.drawPixelBtn(ctx, x, 56, tw, 30, lbl, ph === Number(v) ? 'coral' : done ? 'mint' : 'cream', ph === Number(v), { fontSize: 9 });
        this.hit(`lab:phase:${v}`, x, 56, tw, 30);
      });

      const dy = 96;
      PB.Px.drawPixelPanel(ctx, 10, dy, w - 20, h - dy - 10, '#f3e4c3', 0);

      if (ph === 0) {
        const ok15 = b15 === 4;
        const ok16 = bA === 5;
        this.drawChippiBox(ctx, 18, dy + 8, w - 36, 56, ok15 && ok16 ? 'cool' : 'think', 'RETO A · ¡NO MEMORICES A CIEGAS!', 'Suma siempre +1 por el estado NINGUNA (Ø): ⌈log₂(k + 1)⌉ bits.');

        // Caso 1: Ex. 2022 P.13 (15 señales + Ø = 16 estados -> 4 bits!)
        PB.Px.drawPixelPanel(ctx, 18, dy + 74, w - 36, 76, ok15 ? '#d2fae5' : '#fff8e7', 2);
        ctx.fillStyle = '#6c46bd'; ctx.font = '900 9.5px ui-monospace, Menlo, monospace'; ctx.textAlign = 'left';
        ctx.fillText('EX. ENE 2022 (P.13): 15 señales + Ø = 16 estados', 26, dy + 90);
        ctx.fillStyle = PB.Px.INK; ctx.font = '900 13px ui-monospace, Menlo, monospace';
        ctx.fillText(`${b15} bits (2^${b15}=${1 << b15}) ${ok15 ? '✓ EXACTO' : (1 << b15) < 16 ? '✕ FALTA' : '✕ SOBRA'}`, 26, dy + 120);
        PB.Px.drawPixelBtn(ctx, w - 106, dy + 104, 36, 34, '−', 'cream', false, { fontSize: 16 });
        this.hit('labstep:bits15:-1', w - 106, dy + 104, 36, 34);
        PB.Px.drawPixelBtn(ctx, w - 64, dy + 104, 36, 34, '+', 'sun', false, { fontSize: 16 });
        this.hit('labstep:bits15:1', w - 64, dy + 104, 36, 34);

        // Caso 2: Ex. 2018 TT#23 (16 señales + Ø = 17 estados -> 5 bits!)
        PB.Px.drawPixelPanel(ctx, 18, dy + 162, w - 36, 118, ok16 ? '#d2fae5' : '#fff8e7', 2);
        ctx.fillStyle = '#c94444'; ctx.font = '900 9.5px ui-monospace, Menlo, monospace'; ctx.textAlign = 'left';
        ctx.fillText('EX. ENE 2018 (TT#23): 16 señales + Ø = 17 estados', 26, dy + 178);
        // 17 mini-casillas (0..15 + Ø)
        for (let s = 0; s < 17; s++) {
          const lx = 26 + s * 18;
          const fits = s < (1 << bA);
          ctx.fillStyle = PB.Px.INK; ctx.fillRect(lx, dy + 190, 16, 18);
          ctx.fillStyle = fits ? (s === 16 ? '#52d198' : '#ffbe0b') : '#ff4757';
          ctx.fillRect(lx + 1, dy + 191, 14, 16);
          ctx.fillStyle = PB.Px.INK; ctx.font = '900 7.5px ui-monospace, Menlo, monospace'; ctx.textAlign = 'center';
          ctx.fillText(s === 16 ? 'Ø' : String(s), lx + 8, dy + 200);
        }
        ctx.fillStyle = PB.Px.INK; ctx.textAlign = 'left'; ctx.font = '900 13px ui-monospace, Menlo, monospace';
        ctx.fillText(`${bA} bits (2^${bA}=${1 << bA}) ${ok16 ? '✓ CABE Ø' : (1 << bA) < 17 ? '✕ NO CABE Ø' : '✕ SOBRA'}`, 26, dy + 250);
        PB.Px.drawPixelBtn(ctx, w - 106, dy + 234, 36, 34, '−', 'cream', false, { fontSize: 16 });
        this.hit('labstep:bitsA:-1', w - 106, dy + 234, 36, 34);
        PB.Px.drawPixelBtn(ctx, w - 64, dy + 234, 36, 34, '+', 'sun', false, { fontSize: 16 });
        this.hit('labstep:bitsA:1', w - 64, dy + 234, 36, 34);
      } else if (ph === 1) {
        const ok = g1 === 3 && g2 === 3;
        this.drawChippiBox(ctx, 18, dy + 8, w - 36, 56, ok ? 'cool' : 'think', 'RETO B · EX. ENE 2023 TT#8', '14 señales: máx. 1 de [1–7] y 1 de [8–14] a la vez.');
        [['g1', 'Subcampo [1–7] + Ø (8 est.)', g1, dy + 78], ['g2', 'Subcampo [8–14] + Ø (8 est.)', g2, dy + 144]].forEach(([k, lbl, val, y]) => {
          PB.Px.drawPixelPanel(ctx, 18, y, w - 36, 54, val === 3 ? '#d2fae5' : '#fff8e7', 2);
          ctx.fillStyle = PB.Px.INK; ctx.textAlign = 'left'; ctx.font = '900 10px ui-monospace, Menlo, monospace';
          ctx.fillText(`${lbl}`, 26, y + 18);
          ctx.font = '900 12.5px ui-monospace, Menlo, monospace';
          ctx.fillText(`${val} bits (2^${val}=${1 << val})`, 26, y + 38);
          PB.Px.drawPixelBtn(ctx, w - 106, y + 10, 36, 34, '−', 'cream', false, { fontSize: 16 });
          this.hit(`labstep:${k}:-1`, w - 106, y + 10, 36, 34);
          PB.Px.drawPixelBtn(ctx, w - 64, y + 10, 36, 34, '+', 'sun', false, { fontSize: 16 });
          this.hit(`labstep:${k}:1`, w - 64, y + 10, 36, 34);
        });
        PB.Px.drawPixelPanel(ctx, 18, dy + 214, w - 36, 46, ok ? '#52d198' : '#fff8e7', 2);
        ctx.fillStyle = PB.Px.INK; ctx.textAlign = 'center'; ctx.font = '900 11.5px ui-monospace, Menlo, monospace';
        ctx.fillText(ok ? '✓ 3 + 3 = 6 bits (¡0 códigos sin uso!)' : `Total actual = ${g1} + ${g2} = ${g1 + g2} bits`, w / 2, dy + 237);
      } else {
        const ov = !!lv.overlap;
        this.drawChippiBox(ctx, 18, dy + 8, w - 36, 56, ov && lv.horiz === 'low_code' ? 'cool' : 'happy', 'RETO C · EX. 2023 TT#9 Y EX. 2024', 'Solapa 2 campos de 5 señales excluyentes entre sí con un DEMUX.');

        PB.Px.drawPixelPanel(ctx, 18, dy + 74, w - 36, 62, ov ? '#d2fae5' : '#fff8e7', 2);
        ctx.fillStyle = PB.Px.INK; ctx.textAlign = 'center'; ctx.font = '900 10.5px ui-monospace, Menlo, monospace';
        ctx.fillText(ov ? '[SEL 1b] + [CAMPO SOLAPADO 5b] = 6 bits' : '[CAMPO 1: 5b] + [CAMPO 2: 5b] = 10 bits', w / 2, dy + 96);
        ctx.fillStyle = ov ? '#166544' : '#c94444';
        ctx.font = 'bold 9.5px ui-monospace, Menlo, monospace';
        ctx.fillText(ov ? '✓ DEMUX activo: ¡Ahorras 10 − 6 = 4 bits!' : 'Sin solapar: gastas 10 bits para 10 señales', w / 2, dy + 118);

        PB.Px.drawPixelBtn(ctx, 18, dy + 146, w - 36, 36, ov ? '✓ SOLAPAMIENTO CON DEMUX ACTIVO' : '⚡ ACTIVAR SOLAPAMIENTO (5b + 1b SEL)', ov ? 'mint' : 'sun', ov, { fontSize: 9.5 });
        this.hit('labflip:overlap', 18, dy + 146, w - 36, 36);

        const sbw = Math.floor((w - 42) / 2);
        ctx.fillStyle = PB.Px.INK; ctx.textAlign = 'left'; ctx.font = '900 9.5px ui-monospace, Menlo, monospace';
        ctx.fillText('¿Qué caracteriza a microprog. HORIZONTAL?', 18, dy + 200);
        PB.Px.drawPixelBtn(ctx, 18, dy + 210, sbw, 38, 'Poca codificación', lv.horiz === 'low_code' ? 'mint' : 'cream', lv.horiz === 'low_code', { led: lv.horiz === 'low_code', fontSize: 9 });
        this.hit('lab:horiz:low_code', 18, dy + 210, sbw, 38);
        PB.Px.drawPixelBtn(ctx, 24 + sbw, dy + 210, sbw, 38, 'μinst más cortas', lv.horiz === 'short' ? 'coral' : 'cream', lv.horiz === 'short', { led: lv.horiz === 'short', fontSize: 9 });
        this.hit('lab:horiz:short', 24 + sbw, dy + 210, sbw, 38);

        // Aviso anti-trampa Enero 2024 TT#10
        PB.Px.drawPixelPanel(ctx, 18, dy + 258, w - 36, 28, '#fff0b3', 1);
        ctx.fillStyle = '#8f582c'; ctx.textAlign = 'center'; ctx.font = '900 8.5px ui-monospace, Menlo, monospace';
        ctx.fillText('⚠️ TRAMPA EX. 2024: "Virtualización de campos" NO EXISTE', w / 2, dy + 272);
      }

      PB.Px.drawPixelBtn(ctx, 18, h - 58, w - 36, 42, '✓ VALIDAR LOS 3 RETOS DE BITS', 'mint', false, { fontSize: 10.5 });
      this.hit('btn:validate', 18, h - 58, w - 36, 42);
    }

    // ===== LAB 5.1: Prensa de Nanoprogramación (M68k + Ex. 2024) =====
    drawLabNano(ctx, w, h, app) {
      const lv = app.lab;
      const cIdx = lv.caseIdx || 0;
      const cfg = cIdx === 0
        ? { title: 'Motorola 68000', N: 640, W: 70, U: 280, pKey: 'ptr0' }
        : { title: 'Examen 23/01/2024', N: 1800, W: 100, U: 300, pKey: 'ptr1' };
      const ptr = lv[cfg.pKey] !== undefined ? lv[cfg.pKey] : 8;
      const orig = cfg.N * cfg.W;
      const um = cfg.N * ptr;
      const nm = cfg.U * cfg.W;
      const save = orig - (um + nm);
      const valid = (1 << ptr) >= cfg.U;

      this.drawGoalBanner(ctx, w, app, 'NANO 2N');

      const tw = Math.floor((w - 34) / 2);
      PB.Px.drawPixelBtn(ctx, 14, 56, tw, 30, '1 · Motorola 68k', cIdx === 0 ? 'coral' : lv.ptr0 === 9 ? 'mint' : 'cream', cIdx === 0, { fontSize: 9.5 });
      this.hit('lab:caseIdx:0', 14, 56, tw, 30);
      PB.Px.drawPixelBtn(ctx, 20 + tw, 56, tw, 30, '2 · Examen 2024', cIdx === 1 ? 'coral' : lv.ptr1 === 9 ? 'mint' : 'cream', cIdx === 1, { fontSize: 9.5 });
      this.hit('lab:caseIdx:1', 20 + tw, 56, tw, 30);

      // Máquina pixel art animada μM -> nM
      PB.Px.drawPixelPanel(ctx, 18, 96, 110, 110, '#cce9ff', 3);
      ctx.fillStyle = PB.Px.INK; ctx.font = '900 9.5px ui-monospace, Menlo, monospace'; ctx.textAlign = 'center';
      ctx.fillText(`μM ${cfg.N}×${ptr}b`, 73, 110);
      const cols = ['#ff6b6b', '#ffbe0b', '#52d198', '#9b72f2', '#ff6b6b', '#52d198'];
      const activeRow = Math.floor(this.time * 2.5) % 6;
      cols.forEach((c, i) => {
        ctx.fillStyle = i === activeRow ? '#2b2238' : c;
        ctx.fillRect(28, 121 + i * 13, 90, 9);
        if (i === activeRow) {
          ctx.fillStyle = '#fff176';
          ctx.fillRect(30, 123 + i * 13, 86, 5);
        }
      });

      PB.Px.drawPixelPanel(ctx, w - 152, 106, 134, 88, '#fff0b3', 3);
      ctx.fillStyle = PB.Px.INK;
      ctx.fillText(`nM ${cfg.U}×${cfg.W}b`, w - 85, 121);
      const uniqMap = [0, 1, 2, 3, 0, 2];
      const targetUniq = uniqMap[activeRow];
      cols.slice(0, 4).forEach((c, i) => {
        ctx.fillStyle = c;
        ctx.fillRect(w - 140, 132 + i * 13, 110, 9);
        if (valid && i === targetUniq) {
          ctx.strokeStyle = PB.Px.INK;
          ctx.lineWidth = 2;
          ctx.strokeRect(w - 141, 131 + i * 13, 112, 11);
        }
      });

      // Haz láser animado de puntero μM -> nM
      ctx.strokeStyle = valid ? '#fff176' : '#ff4757';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(128, 125 + activeRow * 13);
      ctx.lineTo(w - 152, 136 + targetUniq * 13);
      ctx.stroke();

      // Barras comparativas
      const maxBar = w - 178;
      ctx.fillStyle = '#fff8e7'; ctx.textAlign = 'left'; ctx.font = '900 9px ui-monospace, Menlo, monospace';
      ctx.fillText('1 NIV', 18, 224);
      ctx.fillStyle = PB.Px.INK; ctx.fillRect(60, 216, maxBar, 15);
      ctx.fillStyle = '#9fb2c4'; ctx.fillRect(62, 218, maxBar - 4, 11);
      ctx.fillStyle = '#fff8e7'; ctx.textAlign = 'right';
      ctx.fillText(orig.toLocaleString('es-ES') + ' b', w - 18, 224);

      ctx.textAlign = 'left';
      ctx.fillText('2 NIV', 18, 246);
      ctx.fillStyle = PB.Px.INK; ctx.fillRect(60, 238, maxBar, 15);
      ctx.fillStyle = '#55aef7'; ctx.fillRect(62, 240, Math.max(4, (maxBar - 4) * (um / orig)), 11);
      ctx.fillStyle = valid ? '#ffbe0b' : '#ff4757';
      ctx.fillRect(62 + (maxBar - 4) * (um / orig), 240, Math.min(maxBar - 4, (maxBar - 4) * (nm / orig)), 11);
      ctx.fillStyle = valid ? '#9ef0cb' : '#ff9e9e'; ctx.textAlign = 'right';
      ctx.fillText(valid ? (um + nm).toLocaleString('es-ES') + ' b' : 'OVERFLOW', w - 18, 246);

      const dy = 266;
      PB.Px.drawPixelPanel(ctx, 10, dy, w - 20, h - dy - 10, '#f3e4c3', 0);
      this.drawChippiBox(ctx, 18, dy + 6, w - 36, 54, valid && ptr === 9 ? 'cool' : valid ? 'happy' : 'shock', cfg.title.toUpperCase(), valid ? `¡Ahorras ${save.toLocaleString('es-ES')} b! En papel explica 2^8=256 < ${cfg.U} ≤ 512.` : `2^${ptr}=${1 << ptr} NO alcanza las ${cfg.U} únicas.`);

      PB.Px.drawPixelPanel(ctx, 18, dy + 66, w - 36, 48, '#fff8e7', 2);
      ctx.fillStyle = PB.Px.INK; ctx.textAlign = 'left'; ctx.font = '900 12.5px ui-monospace, Menlo, monospace';
      ctx.fillText(`Puntero p: ${ptr} b (2^${ptr}=${1 << ptr})`, 26, dy + 90);
      PB.Px.drawPixelBtn(ctx, w - 106, dy + 73, 36, 34, '−', 'cream', false, { fontSize: 16 });
      this.hit(`labstep:${cfg.pKey}:-1`, w - 106, dy + 73, 36, 34);
      PB.Px.drawPixelBtn(ctx, w - 64, dy + 73, 36, 34, '+', 'sun', false, { fontSize: 16 });
      this.hit(`labstep:${cfg.pKey}:1`, w - 64, dy + 73, 36, 34);

      PB.Px.drawPixelBtn(ctx, 18, dy + 122, w - 36, 34, lv.seqOk ? '✓ μPC IMPLÍCITO (sin saltos en nM)' : 'ACTIVAR μPC IMPLÍCITO (sin saltos en nM)', lv.seqOk ? 'mint' : 'sky', !!lv.seqOk, { fontSize: 9.2 });
      this.hit('labflip:seqOk', 18, dy + 122, w - 36, 34);

      const statY = dy + 164;
      const statW = Math.floor((w - 48) / 3);
      const stats = [
        ['μM (N×p)', um.toLocaleString('es-ES') + ' b', '#cce9ff'],
        ['nM (U×W)', nm.toLocaleString('es-ES') + ' b', '#fff0b3'],
        ['AHORRO', valid ? save.toLocaleString('es-ES') + ' b' : 'OVERFLOW', valid ? '#d2fae5' : '#ffd6dc'],
      ];
      stats.forEach(([lbl, val, bg], i) => {
        const sx = 18 + i * (statW + 6);
        PB.Px.drawPixelPanel(ctx, sx, statY, statW, 50, bg, 2);
        ctx.fillStyle = '#5b4f66'; ctx.font = '900 8.5px ui-monospace, Menlo, monospace'; ctx.textAlign = 'center';
        ctx.fillText(lbl, sx + statW / 2, statY + 15);
        ctx.fillStyle = PB.Px.INK; ctx.font = '900 10.5px ui-monospace, Menlo, monospace';
        ctx.fillText(val, sx + statW / 2, statY + 34);
      });

      PB.Px.drawPixelPanel(ctx, 18, statY + 58, w - 36, 44, '#fff8e7', 2);
      ctx.fillStyle = '#6c46bd'; ctx.font = '900 9px ui-monospace, Menlo, monospace'; ctx.textAlign = 'center';
      ctx.fillText('✍️ EN PAPEL:  μM + nM = N·⌈log₂(U)⌉ + U·W', w / 2, statY + 72);
      ctx.fillStyle = PB.Px.INK; ctx.font = 'bold 9px ui-monospace, Menlo, monospace';
      ctx.fillText(`${cfg.N}×${ptr} + ${cfg.U}×${cfg.W} = ${(um + nm).toLocaleString('es-ES')} b  (Ex.22: 14×8,U=5 → −30b)`, w / 2, statY + 89);

      PB.Px.drawPixelBtn(ctx, 18, h - 58, w - 36, 42, '✓ VALIDAR AMBOS CASOS NANO', 'mint', false, { fontSize: 10.5 });
      this.hit('btn:validate', 18, h - 58, w - 36, 42);
    }

    // ===== LAB 5.2: Control Residual y Pila μPC =====
    drawLabResidual(ctx, w, h, app) {
      const lv = app.lab;
      const ext = !!lv.extracted;
      const wir = !!lv.wired;
      this.drawGoalBanner(ctx, w, app, 'EX. 2024a');

      if (this.residualAnim < 0.5) {
        const bw = (w - 48) / 10;
        for (let c = 0; c < 10; c++) {
          const x = 20 + c * (bw + 1);
          const wave = Math.round(Math.sin(this.time * 4 + c * 0.5) * 2);
          for (let r = 0; r < 9; r++) {
            ctx.fillStyle = r === 4 ? '#ff6b6b' : '#fff8e7';
            ctx.fillRect(x, 66 + wave + r * 14, bw - 3, 10);
            ctx.strokeStyle = PB.Px.INK; ctx.lineWidth = 1; ctx.strokeRect(x, 66 + wave + r * 14, bw - 3, 10);
          }
        }
        ctx.fillStyle = '#fff8e7'; ctx.font = '900 9.5px ui-monospace, Menlo, monospace'; ctx.textAlign = 'center';
        ctx.fillText('50 × 9 = 450 μinst (solo cambia fila 5: op ALU)', w / 2, 206);
      } else {
        PB.Px.drawPixelPanel(ctx, 16, 66, 142, 134, '#d2fae5', 3);
        ctx.fillStyle = PB.Px.INK; ctx.font = '900 9px ui-monospace, Menlo, monospace'; ctx.textAlign = 'center';
        ctx.fillText('1 μSUBRUTINA (9)', 87, 81);
        for (let r = 0; r < 9; r++) {
          ctx.fillStyle = r === 4 ? (wir ? '#ffbe0b' : '#ff6b6b') : '#52d198';
          ctx.fillRect(30, 90 + r * 9, 114, 6);
        }
        ctx.fillStyle = '#166544'; ctx.font = 'bold 8px ui-monospace, Menlo, monospace';
        ctx.fillText('+ Pila retorno en μPC', 87, 184);

        PB.Px.drawPixelPanel(ctx, w - 166, 66, 150, 58, wir ? '#fff0b3' : '#ffd6dc', 3);
        ctx.fillStyle = PB.Px.INK; ctx.font = '900 9px ui-monospace, Menlo, monospace';
        ctx.fillText('REG. CTRL. RESIDUAL', w - 91, 84);
        ctx.fillText(wir ? 'OP_ALU → MUX línea 5' : 'SIN CONECTAR', w - 91, 104);

        PB.Px.drawPixelPanel(ctx, w - 166, 134, 150, 66, '#cce9ff', 3);
        ctx.fillStyle = PB.Px.INK;
        ctx.fillText('50 LLAMADAS (50)', w - 91, 154);
        ctx.font = 'bold 8.5px ui-monospace, Menlo, monospace';
        ctx.fillText('Ajustan Reg + Call', w - 91, 174);
        ctx.fillText('Total: 9 + 50 = 59', w - 91, 189);

        ctx.strokeStyle = wir ? '#fff176' : '#ff4757'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(w - 166, 95); ctx.lineTo(158, 129); ctx.stroke();
      }

      const dy = 222;
      PB.Px.drawPixelPanel(ctx, 10, dy, w - 20, h - dy - 10, '#f3e4c3', 0);
      this.drawChippiBox(ctx, 18, dy + 6, w - 36, 56, ext && wir && lv.count === '59' ? 'cool' : 'think', 'CONTROL RESIDUAL (EX. 2024a)', ext && wir ? 'Ahorro: 391×100 = 39.100 b → MC = 140.900 b.' : 'Guarda bits de control en el Reg. Residual para compartir la μSubrutina.');

      const sbw = Math.floor((w - 42) / 2);
      PB.Px.drawPixelBtn(ctx, 18, dy + 70, sbw, 38, ext ? '✓ μSUBRUTINA (9)' : '1. EXTRAER μSUB', ext ? 'mint' : 'sun', ext, { fontSize: 9 });
      this.hit('labflip:extracted', 18, dy + 70, sbw, 38);
      PB.Px.drawPixelBtn(ctx, 24 + sbw, dy + 70, sbw, 38, wir ? '✓ REG. RESIDUAL' : '2. CABLEAR REG.', wir ? 'mint' : 'sun', wir, { fontSize: 9 });
      this.hit('labflip:wired', 24 + sbw, dy + 70, sbw, 38);

      ctx.fillStyle = PB.Px.INK; ctx.textAlign = 'left'; ctx.font = '900 9.5px ui-monospace, Menlo, monospace';
      ctx.fillText('3) De las 450 μinst originales, ¿cuántas quedan?', 18, dy + 126);
      const cs = [['59', '59 (9 + 50)'], ['50', '50 llamadas'], ['9', '9 líneas'], ['109', '109 (59+50)']];
      cs.forEach(([v, lbl], i) => {
        const bx = 18 + (i % 2) * (sbw + 6);
        const by = dy + 138 + Math.floor(i / 2) * 38;
        const on = lv.count === v;
        PB.Px.drawPixelBtn(ctx, bx, by, sbw, 32, lbl, on ? (v === '59' ? 'mint' : 'coral') : 'cream', on, { led: on, fontSize: 9.5 });
        this.hit(`lab:count:${v}`, bx, by, sbw, 32);
      });

      PB.Px.drawPixelPanel(ctx, 18, dy + 220, w - 36, 40, '#fff8e7', 2);
      ctx.fillStyle = '#6c46bd'; ctx.textAlign = 'center'; ctx.font = '900 8.5px ui-monospace, Menlo, monospace';
      ctx.fillText('✍️ EN PAPEL: 450 − 59 = 391 μinst → −39.100 b → 140.900 b', w / 2, dy + 240);

      PB.Px.drawPixelBtn(ctx, 18, h - 58, w - 36, 42, '✓ VALIDAR CONTROL RESIDUAL', 'mint', false, { fontSize: 10.5 });
      this.hit('btn:validate', 18, h - 58, w - 36, 42);
    }

    // ===== LAB 6.2: Simulacro Oficial UGR 10/10 (8 Retos Reales en Canvas) =====
    drawLabExam(ctx, w, h, app) {
      const lv = app.lab;
      const drill = PB.EXAM_DRILL || [];
      const qIdx = Math.max(0, Math.min(drill.length - 1, lv.qIdx || 0));
      const ans = lv.ans || {};
      const item = drill[qIdx];

      let solvedCnt = 0;
      drill.forEach((d, i) => {
        const picked = d.opts.find((o) => o.id === ans[i]);
        if (picked && picked.ok) solvedCnt++;
      });

      this.drawGoalBanner(ctx, w, app, `${solvedCnt}/${drill.length} OK`);

      // Fila de 8 LEDs táctiles (1..8)
      const pw = Math.floor((w - 28 - 7 * 4) / 8);
      drill.forEach((d, i) => {
        const x = 14 + i * (pw + 4);
        const picked = d.opts.find((o) => o.id === ans[i]);
        const isOk = !!(picked && picked.ok);
        const isCur = i === qIdx;
        const pal = isCur ? 'sun' : isOk ? 'mint' : picked ? 'coral' : 'cream';
        PB.Px.drawPixelBtn(ctx, x, 56, pw, 28, String(i + 1), pal, isCur, { fontSize: 10 });
        this.hit(`exam:q:${i}`, x, 56, pw, 28);
      });

      // Pantalla principal de la pregunta de examen
      PB.Px.drawPixelPanel(ctx, 12, 92, w - 24, 112, '#fff8e7', 3);
      PB.Px.drawPixelPanel(ctx, 20, 100, w - 40, 22, '#9b72f2', 1);
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 9.5px ui-monospace, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`RETO ${qIdx + 1}/8 · ${item.tag}`, w / 2, 111);

      ctx.fillStyle = PB.Px.INK;
      ctx.font = 'bold 11px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      const qLines = wrapLines(ctx, item.q, w - 46).slice(0, 4);
      qLines.forEach((ln, i) => ctx.fillText(ln, 22, 130 + i * 16));

      // Opciones A / B / C
      const curAns = ans[qIdx];
      item.opts.forEach((o, i) => {
        const oy = 214 + i * 50;
        const isPicked = curAns === o.id;
        const pal = !isPicked ? 'cream' : o.ok ? 'mint' : 'coral';
        PB.Px.drawPixelBtn(ctx, 14, oy, w - 28, 42, `${o.id.toUpperCase()}) ${o.txt}`, pal, isPicked, {
          fontSize: 9.2,
          led: isPicked ? o.ok : undefined,
        });
        this.hit(`exam:opt:${o.id}`, 14, oy, w - 28, 42);
      });

      // Panel inferior con Corrector CHIPPI en vivo + Navegación + Certificar
      const dy = 372;
      PB.Px.drawPixelPanel(ctx, 10, dy, w - 20, h - dy - 10, '#f3e4c3', 0);

      const pickedObj = item.opts.find((o) => o.id === curAns);
      const mood = !pickedObj ? 'think' : pickedObj.ok ? 'cool' : 'shock';
      const fbTitle = !pickedObj
        ? 'ELIGE UNA OPCIÓN ARRIBA'
        : pickedObj.ok
          ? '✓ ¡RESPUESTA DE 10/10!'
          : '✕ ¡OJO A LA TRAMPA! MIRA POR QUÉ:';
      const fbText = !pickedObj
        ? 'Toca A, B o C para comprobar tu respuesta y ver la explicación oficial UGR.'
        : item.explain;
      this.drawChippiBox(ctx, 18, dy + 8, w - 36, 72, mood, fbTitle, fbText);

      const nbw = Math.floor((w - 42) / 2);
      PB.Px.drawPixelBtn(ctx, 18, dy + 90, nbw, 36, '◀ ANTERIOR', 'cream', false, { fontSize: 9.5 });
      this.hit('exam:prev', 18, dy + 90, nbw, 36);
      PB.Px.drawPixelBtn(ctx, 24 + nbw, dy + 90, nbw, 36, 'SIGUIENTE ▶', 'sky', false, { fontSize: 9.5 });
      this.hit('exam:next', 24 + nbw, dy + 90, nbw, 36);

      PB.Px.drawPixelBtn(ctx, 18, h - 60, w - 36, 44, solvedCnt === drill.length ? '🏆 CERTIFICAR 10/10 UGR' : `✓ CERTIFICAR (${solvedCnt}/${drill.length} LISTOS)`, solvedCnt === drill.length ? 'mint' : 'sun', false, { fontSize: 10.5 });
      this.hit('btn:validate', 18, h - 60, w - 36, 44);
    }

    // ===== Spotlight Tutorial y Micro-spotlights de CHIPPI =====
    drawTutorialOverlay(ctx, w, h, tut) {
      const box = this.getHitbox(tut.target);
      ctx.save();
      if (box) {
        const pulse = 4 + Math.sin(this.time * 7) * 3;
        ctx.strokeStyle = PB.Px.INK;
        ctx.lineWidth = 7;
        ctx.strokeRect(box.x - pulse, box.y - pulse, box.w + pulse * 2, box.h + pulse * 2);
        ctx.strokeStyle = '#fff176';
        ctx.lineWidth = 3.5;
        ctx.strokeRect(box.x - pulse, box.y - pulse, box.w + pulse * 2, box.h + pulse * 2);

        const above = box.y > 150;
        const ay = above ? box.y - 26 + Math.sin(this.time * 8) * 4 : box.y + box.h + 10 + Math.sin(this.time * 8) * 4;
        ctx.fillStyle = '#fff176';
        ctx.strokeStyle = PB.Px.INK;
        ctx.lineWidth = 3;
        ctx.beginPath();
        if (above) {
          ctx.moveTo(box.cx, ay + 16); ctx.lineTo(box.cx - 10, ay); ctx.lineTo(box.cx + 10, ay);
        } else {
          ctx.moveTo(box.cx, ay); ctx.lineTo(box.cx - 10, ay + 16); ctx.lineTo(box.cx + 10, ay + 16);
        }
        ctx.closePath(); ctx.fill(); ctx.stroke();
      }

      const cardOnTop = !box || box.y > h * 0.48;
      const cardY = cardOnTop ? 58 : h - 256;
      const prevInsp = this.inspectedPart;
      this.inspectedPart = null;
      this.drawChippiBox(ctx, 16, cardY, w - 32, 62, tut.mood, tut.title, tut.text);
      this.inspectedPart = prevInsp;

      const skipY = cardOnTop ? cardY + 66 : cardY - 28;
      const btnLbl = tut.singleAck ? '¡VALE!' : 'SALTAR';
      PB.Px.drawPixelBtn(ctx, w - 94, skipY, 76, 24, btnLbl, tut.singleAck ? 'mint' : 'cream', false, { fontSize: 9 });
      this.hit('tut:skip', w - 94, skipY, 76, 24);
      ctx.restore();
    }
  }

  PB.CanvasEngine = CanvasEngine;
})(typeof window !== 'undefined' ? window : globalThis);

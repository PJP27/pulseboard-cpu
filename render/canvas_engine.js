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

  function fitLine(ctx, text, maxW) {
    const s = String(text || '');
    if (ctx.measureText(s).width <= maxW) return s;
    let out = s;
    while (out.length > 4 && ctx.measureText(out + '…').width > maxW) {
      out = out.slice(0, -1);
    }
    return out.trimEnd() + '…';
  }

  function evalBuildStep(step, program) {
    const start = step.range ? step.range[0] : 0;
    const end = step.range ? Math.min(program.length - 1, step.range[1]) : program.length - 1;
    for (let i = start; i <= end; i++) {
      const sigs = (program[i] && program[i].signals) || [];
      const hasAll = !step.all || step.all.every((s) => sigs.includes(s));
      const hasAny = !step.any || step.any.some((s) => sigs.includes(s));
      if (hasAll && hasAny) return true;
    }
    // También permitir que pasos divididos en ciclos distintos (p.ej. Read en T2 y WMFC en T2/T3) cuenten si todas están presentes en el rango
    if (step.all && step.all.includes('Read') && step.all.includes('WMFC')) {
      const flat = [];
      for (let i = start; i <= end; i++) flat.push(...((program[i] && program[i].signals) || []));
      if (step.all.every((s) => flat.includes(s))) return true;
    }
    return false;
  }

  function describeBuildProgress(m, program) {
    if (!m || !Array.isArray(m.buildSteps) || m.buildSteps.length === 0) return null;
    const statuses = m.buildSteps.map((st) => ({ lbl: st.lbl, ok: evalBuildStep(st, program) }));
    const doneCnt = statuses.filter((s) => s.ok).length;
    const strip = statuses.map((s) => `${s.ok ? '✓' : '○'}${s.lbl}`).join(' · ');
    if (doneCnt === statuses.length) {
      return `¡${m.shortFn || m.title} lista! ${strip} → Pulsa ▶▶ o ✓ VALIDAR.`;
    }
    return `Construyendo ${m.shortFn || m.title}: ${strip}`;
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

    showTip(title, text, dur, kind) {
      this.inspectedPart = {
        key: '_tip',
        kind: kind || 'info',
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
        kind: 'info',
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

    // ===== Barra superior de meta + instrucción/función activa (limpia, dejando espacio a la macetita) =====
    drawGoalBanner(ctx, w, app, rightBadge) {
      const m = app.mission;
      const bw = w - 54;
      const bh = 44;
      const hasFnBtn = !!(m.fnInfo && !app.sandboxMode);
      PB.Px.drawPixelPanel(ctx, 14, 9, bw, bh, '#fff8e7', 2);

      // Botón bajo demanda "? QUÉ HACE" (solo en misiones puzzle con fnInfo, sin spoilers)
      if (hasFnBtn) {
        const bx = 14 + bw - 74;
        const by = 12;
        const allSigsEmpty = (m.type === 'cpu' || m.type === 'cpu_final')
          ? (app.program || []).every((c) => !c.signals || c.signals.length === 0)
          : (m.type === 'lab_datapath'
            ? Object.values((app.lab && app.lab.slots) || {}).every((v) => !v)
            : false);
        const pulseRare = !!(m.fnInfo.rare && !app.fnInfoSeenInMission && allSigsEmpty);
        const btnPal = pulseRare ? (Math.floor(this.time * 1.4) % 2 === 0 ? 'sun' : 'sky') : 'sky';
        PB.Px.drawPixelBtn(ctx, bx, by, 68, 19, '? QUÉ HACE', btnPal, false, { fontSize: 7.4 });
        this.hit('btn:fninfo', bx - 2, 10, 72, 24);
      }

      // Línea 1: Código + Nombre explícito de la FUNCIÓN / INSTRUCCIÓN + badge derecho
      const headLabel = hasFnBtn && w < 380
        ? `[${m.code}] ${m.shortFn || m.fnLabel || m.title}`
        : `[${m.code}] ${m.fnLabel || m.title}`;
      ctx.font = '900 9.6px ui-monospace, Menlo, monospace';
      const rightReserve = hasFnBtn ? 74 : (rightBadge ? Math.ceil(ctx.measureText(rightBadge).width) + 8 : 0);
      ctx.fillStyle = PB.Px.INK;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(fitLine(ctx, headLabel, bw - 16 - rightReserve), 22, 18);

      if (rightBadge && !hasFnBtn) {
        ctx.fillStyle = this.errorActive ? '#c94444' : '#2a9d6f';
        ctx.textAlign = 'right';
        ctx.fillText(rightBadge, 14 + bw - 8, 18);
      }

      // Línea 2: Meta funcional concreta (RTL / qué hace)
      ctx.fillStyle = '#166544';
      ctx.font = '900 8.5px ui-monospace, Menlo, monospace';
      ctx.textAlign = 'left';
      ctx.fillText(fitLine(ctx, m.goalText || '', bw - 16 - (hasFnBtn ? 74 : 0)), 22, 30);

      // Línea 3: Subtítulo explicativo breve + badge derecho debajo del botón si existe
      let badgeW3 = 0;
      if (rightBadge && hasFnBtn) {
        ctx.font = '900 8.2px ui-monospace, Menlo, monospace';
        badgeW3 = Math.ceil(ctx.measureText(rightBadge).width) + 8;
        ctx.fillStyle = this.errorActive ? '#c94444' : '#2a9d6f';
        ctx.textAlign = 'right';
        ctx.fillText(rightBadge, 14 + bw - 8, 41);
      }
      if (m.story) {
        ctx.fillStyle = '#5c4e68';
        ctx.font = 'bold 8.1px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(fitLine(ctx, m.story, bw - 16 - badgeW3), 22, 42);
      }
    }

    // ===== Bocadillo de CHIPPI animado (con Inspector de Chips y Diagnósticos!) =====
    drawChippiBox(ctx, x, y, w, h, mood, title, text) {
      const insp = this.inspectedPart;
      const useInsp = insp && this.time <= insp.until;
      const isWarn = useInsp && insp.kind === 'warn';
      const bg = !useInsp ? '#fff8e7' : isWarn ? '#fff2c2' : '#e4fbf0';
      const effMood = !useInsp ? mood : isWarn ? 'think' : 'happy';
      const effTitle = useInsp ? insp.customTitle : title;
      const effText = useInsp ? insp.customText : text;

      PB.Px.drawPixelPanel(ctx, x, y, w, h, bg, 3);
      PB.Px.drawChippi(ctx, effMood || 'idle', x + 7, y + Math.round((h - 48) / 2), 3, this.time);

      const tx = x + 60;
      const maxW = w - 70;
      ctx.fillStyle = effMood === 'shock' ? '#c94444' : isWarn ? '#b45309' : useInsp ? '#166544' : '#2f7bc4';
      ctx.font = '900 9.3px ui-monospace, Menlo, monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(fitLine(ctx, effTitle, maxW), tx, y + 6);

      ctx.fillStyle = PB.Px.INK;
      ctx.font = 'bold 9.8px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      const lines = wrapLines(ctx, stripHtml(effText), maxW).slice(0, 3);
      const stepY = lines.length >= 3 && h <= 56 ? 11 : 12;
      lines.forEach((ln, i) => ctx.fillText(ln, tx, y + 18 + i * stepY));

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
      const fnPrefix = m.shortFn ? `${m.shortFn} · ` : '';
      const msgTitle = hasErr
        ? '¡ALERTA EN PLACA!'
        : `${fnPrefix}T${app.selectedCycle + 1}: ${PB.formatRtl(cyc, '1bus')}`;
      const progressTxt = describeBuildProgress(m, app.program);
      const msgText = hasErr
        ? sim.lastError.msg
        : (progressTxt || m.coach);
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

      // Gráfico comparativo visual 2024 + Chuleta CALL vs RET
      const cardY = 330;
      const cardH = Math.min(138, (h - 72) - cardY);
      if (cardH >= 80) {
        PB.Px.drawPixelPanel(ctx, 22, cardY, w - 44, cardH, '#fff8e7', 2);
        ctx.fillStyle = '#6c46bd';
        ctx.font = '900 8.6px ui-monospace, Menlo, monospace';
        ctx.textAlign = 'left'; ctx.textBaseline = 'top';
        ctx.fillText('📊 COMPARATIVA EX. 2024 (ROM 180.000 b):', 30, cardY + 7);

        const barW = w - 138;
        [['Residual', 140900, '#ffbe0b', cardY + 22], ['Nanoprog.', 46200, '#52d198', cardY + 38]].forEach(([lbl, val, col, by]) => {
          ctx.fillStyle = PB.Px.INK; ctx.font = '900 8px ui-monospace, Menlo, monospace'; ctx.textAlign = 'left';
          ctx.fillText(lbl, 30, by + 2);
          ctx.fillStyle = PB.Px.INK; ctx.fillRect(88, by, barW, 11);
          ctx.fillStyle = col; ctx.fillRect(89, by + 1, Math.max(8, Math.round((barW - 2) * (val / 180000))), 9);
          ctx.fillStyle = '#166544'; ctx.textAlign = 'right';
          ctx.fillText(`${(val / 1000).toFixed(1)}k`, w - 30, by + 2);
        });

        if (cardH >= 106) {
          ctx.fillStyle = '#c94444'; ctx.textAlign = 'left'; ctx.font = '900 8.2px ui-monospace, Menlo, monospace';
          ctx.fillText('⚠️ Existe μPC · "Nano-PC" NO existe', 30, cardY + 56);
          ctx.fillStyle = PB.Px.INK; ctx.font = 'bold 8.5px ui-monospace, Menlo, monospace';
          ctx.fillText('CALL X: SP←SP−1; M[SP]←PC; PC←X', 30, cardY + 72);
          ctx.fillText('RET:    PC←M[SP]; SP←SP+1', 30, cardY + 86);
        }
      }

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
      const prog3 = describeBuildProgress(app.mission, app.program);
      this.drawChippiBox(ctx, 18, dy + 8, w - 36, 58, sim.regs.R2 === 0x0020 ? 'cool' : 'happy', `${app.mission.shortFn || '3 BUSES'} · T1: ${PB.formatRtl(app.program[0], '3bus')}`, prog3 || app.mission.coach);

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

      // Placa esquemática de 1 Bus
      const compact = h < 600;
      const stTop = 58, stH = compact ? 308 : 322;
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
      PB.Px.drawPixelPanel(ctx, 22, stTop + 226, 98, compact ? 74 : 78, '#9b72f2', 2);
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
      const dy = compact ? 370 : 388;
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
      this.drawChippiBox(ctx, 18, dy + (compact ? 5 : 8), w - 36, compact ? 50 : 58, mood, title, okCount === 5 ? 'Este es exactamente el dibujo de examen (2019, 2020 y 2024). ¡Valídalo!' : chipDesc[sel]);

      const tray = [
        ['MAR', 'MAR', 'mint'],
        ['MDR', 'MDR / MBR', 'mint'],
        ['MUX_Y', 'Y + MUX 4', 'sun'],
        ['Z', 'Z (triest.)', 'sun'],
        ['IR', 'IR (opcode)', 'lavender'],
      ];
      const cw = Math.floor((w - 48) / 3);
      const trayTop = dy + (compact ? 60 : 76);
      const trayStep = compact ? 36 : 44;
      const trayH = compact ? 32 : 38;
      tray.forEach(([k, lbl, pal], i) => {
        const col = i % 3;
        const row = Math.floor(i / 3);
        const bx = 18 + col * (cw + 6);
        const by = trayTop + row * trayStep;
        const placedOk = Object.entries({ addr: 'MAR', data: 'MDR', aluA: 'MUX_Y', aluOut: 'Z', uc: 'IR' })
          .some(([sk, ek]) => ek === k && slots[sk] === k);
        const isSel = sel === k;
        PB.Px.drawPixelBtn(ctx, bx, by, cw, trayH, lbl, isSel ? 'coral' : placedOk ? pal : 'cream', isSel, {
          fontSize: 9,
          led: placedOk,
        });
        this.hit(`dp:tray:${k}`, bx, by, cw, trayH);
      });
      PB.Px.drawPixelBtn(ctx, 18 + 2 * (cw + 6), trayTop + trayStep, cw, trayH, '↺ LIMPIAR', 'slate', false, { fontSize: 9 });
      this.hit('dp:clear', 18 + 2 * (cw + 6), trayTop + trayStep, cw, trayH);

      const valY = compact ? h - 52 : h - 60;
      const valH = compact ? 40 : 44;
      PB.Px.drawPixelBtn(ctx, 18, valY, w - 36, valH, '✓ VALIDAR ESQUEMA DE 1 BUS', 'mint', false, { fontSize: 10.5 });
      this.hit('btn:validate', 18, valY, w - 36, valH);
    }

    // ===== LAB 2.3: Ingeniería Inversa + Explorador Visual UC =====
    drawLabRev(ctx, w, h, app) {
      const sim = app.sim;
      const lv = app.lab;
      this.drawGoalBanner(ctx, w, app, lv.exploreMode ? 'EXPLORAR' : `PASO ${sim.cycleIndex}/3`);
      if (lv.exploreMode && PB.LabExplorers) {
        PB.LabExplorers.draw(ctx, w, h, app, this);
        return;
      }
      if (PB.LabExplorers) PB.LabExplorers.drawModeBar(ctx, w, app, this);

      const compact = h < 615;
      // Arriba: R1, R2, RAM + Monitor Persistente de Traza T1..T3, MAR, MDR
      PB.Px.drawPixelChip(ctx, 14, 84, 74, 32, 'R1', PB.hex(sim.regs.R1), { active: this.highlightNodes.has('R1'), small: true });
      PB.Px.drawPixelChip(ctx, 14, 120, 74, 32, 'R2', PB.hex(sim.regs.R2), { active: this.highlightNodes.has('R2'), small: true });

      const midW = w - 196;
      const midX = 98;
      PB.Px.drawPixelRam(ctx, midX + Math.round((midW - 76) / 2), 84, 76, 33, '0x0077', !!sim.memPending, this.highlightNodes.has('RAM'), false, this.time);

      PB.Px.drawPixelPanel(ctx, midX, 120, midW, 34, '#2b2238', 2);
      const traceLines = ['T1: MAR ← R1', 'T2: Read, WMFC', 'T3: R2 ← MDR'];
      ctx.font = '900 7.4px ui-monospace, Menlo, monospace';
      ctx.textAlign = 'left'; ctx.textBaseline = 'top';
      if (sim.cycleIndex === 0) {
        ctx.fillStyle = '#fff176'; ctx.textAlign = 'center';
        ctx.fillText('Pulsa ▶ PASO DEMO', midX + midW / 2, 126);
        ctx.fillStyle = '#9ef0cb';
        ctx.fillText('para ver T1..T3', midX + midW / 2, 138);
      } else {
        traceLines.forEach((ln, idx) => {
          const seen = sim.cycleIndex > idx;
          const isNow = sim.cycleIndex === idx + 1;
          ctx.fillStyle = isNow ? '#fff176' : seen ? '#9ef0cb' : '#697b8f';
          ctx.fillText(seen ? `${isNow ? '▸' : '✓'}${ln}` : `· T${idx + 1}: ...`, midX + 5, 122 + idx * 10);
        });
      }

      PB.Px.drawPixelChip(ctx, w - 88, 84, 74, 32, 'MAR', PB.hex(sim.regs.MAR), { active: this.highlightNodes.has('MAR'), small: true });
      PB.Px.drawPixelChip(ctx, w - 88, 120, 74, 32, 'MDR', PB.hex(sim.regs.MDR), { active: this.highlightNodes.has('MDR'), small: true });

      const dy = 158;
      PB.Px.drawPixelPanel(ctx, 10, dy, w - 20, h - dy - 10, '#f3e4c3', 0);
      const chH = compact ? 46 : 52;
      const rtlNow = sim.cycleIndex > 0 ? `TRAZA ${sim.cycleIndex}/3 · T${sim.cycleIndex}: ${sim.lastRtl}` : 'TEST DE LA UC (EX. 2012/2022)';
      this.drawChippiBox(ctx, 18, dy + 4, w - 36, chH, 'think', rtlNow, 'Ejecuta la traza T1..T3 y responde. Puedes volver arriba a 🔬 EXPLORAR UC cuando quieras.');

      const btnY = dy + chH + 7;
      const bw3 = Math.floor((w - 48) / 3);
      PB.Px.drawPixelBtn(ctx, 18, btnY, bw3, 26, '▶ PASO DEMO', 'coral', false, { fontSize: 8.4 });
      this.hit('btn:step', 18, btnY, bw3, 26);
      PB.Px.drawPixelBtn(ctx, 24 + bw3, btnY, bw3, 26, '▶▶ 3 PASOS', 'sky', false, { fontSize: 8.4 });
      this.hit('rev:play3', 24 + bw3, btnY, bw3, 26);
      PB.Px.drawPixelBtn(ctx, 30 + bw3 * 2, btnY, bw3, 26, '↺ REINICIAR', 'cream', false, { fontSize: 8.4 });
      this.hit('btn:reset', 30 + bw3 * 2, btnY, bw3, 26);

      const sbw = Math.floor((w - 42) / 2);
      const q1Y = btnY + 37;
      const rPitch = compact ? 29 : 31;
      const rH = compact ? 25 : 27;
      ctx.fillStyle = PB.Px.INK; ctx.font = '900 9px ui-monospace, Menlo, monospace'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      ctx.fillText('1) Viendo T1→T3 ((R1) = RAM[R1]), ¿qué instrucción es?', 18, q1Y);
      const opts = [['load_ind', 'LOAD (R1) → R2'], ['store_ind', 'STORE R2 → (R1)'], ['mov', 'MOV R1 → R2'], ['add', 'ADD (R1), R2']];
      opts.forEach(([v, lbl], i) => {
        const bx = 18 + (i % 2) * (sbw + 6);
        const by = q1Y + 5 + Math.floor(i / 2) * rPitch;
        const on = lv.instr === v;
        PB.Px.drawPixelBtn(ctx, bx, by, sbw, rH, lbl, on ? 'sky' : 'cream', on, { fontSize: 8.6, led: on });
        this.hit(`lab:instr:${v}`, bx, by, sbw, rH);
      });

      const q2Y = q1Y + 5 + rPitch * 2 + 12;
      ctx.fillStyle = PB.Px.INK; ctx.font = '900 9px ui-monospace, Menlo, monospace'; ctx.textAlign = 'left';
      ctx.fillText('2) Marca las 3 señales que ENTRAN a la UC:', 18, q2Y);
      const ins = lv.ucInputs || [];
      const uo = [['IR', 'IR (opcode)'], ['PC', 'PC'], ['FLAGS', 'Flags ALU'], ['TRISTATE', 'Triestado'], ['CLK', 'Reloj CLK'], ['PORTS', 'Puertos E/S']];
      const uw = Math.floor((w - 48) / 3);
      uo.forEach(([v, lbl], i) => {
        const bx = 18 + (i % 3) * (uw + 6);
        const by = q2Y + 5 + Math.floor(i / 3) * rPitch;
        const on = ins.includes(v);
        PB.Px.drawPixelBtn(ctx, bx, by, uw, rH, lbl, on ? 'mint' : 'cream', on, { fontSize: 8.2, led: on });
        this.hit(`labtog:ucInputs:${v}`, bx, by, uw, rH);
      });

      const q3Y = q2Y + 5 + rPitch * 2 + 12;
      ctx.fillStyle = PB.Px.INK; ctx.font = '900 9px ui-monospace, Menlo, monospace'; ctx.textAlign = 'left';
      ctx.fillText('3) Traductor f(IR) (opcode → dir. inicial en ROM):', 18, q3Y);
      PB.Px.drawPixelBtn(ctx, 18, q3Y + 5, sbw, 28, 'Memoria ROM / PLA', lv.mapper === 'rom_pla' ? 'mint' : 'cream', lv.mapper === 'rom_pla', { fontSize: 8.6, led: lv.mapper === 'rom_pla' });
      this.hit('lab:mapper:rom_pla', 18, q3Y + 5, sbw, 28);
      PB.Px.drawPixelBtn(ctx, 24 + sbw, q3Y + 5, sbw, 28, 'Un Contador (+1)', lv.mapper === 'counter' ? 'coral' : 'cream', lv.mapper === 'counter', { fontSize: 8.6, led: lv.mapper === 'counter' });
      this.hit('lab:mapper:counter', 24 + sbw, q3Y + 5, sbw, 28);

      const valY = h - 50;
      PB.Px.drawPixelBtn(ctx, 18, valY, w - 36, 38, '✓ VALIDAR LABORATORIO UC', 'mint', false, { fontSize: 10.5 });
      this.hit('btn:validate', 18, valY, w - 36, 38);
    }

    // ===== LAB 3.2: Tanenbaum Mic-1 (Explorador Visual + Test 3 pestañas) =====
    drawLabMic1(ctx, w, h, app) {
      const lv = app.lab;
      const tab = lv.tab || 0;
      this.drawGoalBanner(ctx, w, app, lv.exploreMode ? 'EXPLORAR' : 'TEST MIC-1');
      if (lv.exploreMode && PB.LabExplorers) {
        PB.LabExplorers.draw(ctx, w, h, app, this);
        return;
      }
      if (PB.LabExplorers) PB.LabExplorers.drawModeBar(ctx, w, app, this);

      const slots = lv.slots || ['fetch', 'alu', 'latches', 'busc'];
      const okA = ['fetch', 'latches', 'alu', 'busc'].every((v, i) => slots[i] === v);
      const okB = lv.percBits === 5 && lv.saveBits === '35';
      const okC = lv.hvWhy === 'no_par' && lv.isaVsMicro === 'isa_micro';

      const tw = Math.floor((w - 40) / 3);
      [['0', 'A · φ1..φ4', okA], ['1', 'B · PERC 35b', okB], ['2', 'C · Horiz/Vert', okC]].forEach(([v, lbl, done], i) => {
        const x = 14 + i * (tw + 6);
        PB.Px.drawPixelBtn(ctx, x, 85, tw, 26, lbl, tab === Number(v) ? 'coral' : done ? 'mint' : 'cream', tab === Number(v), { fontSize: 8.6 });
        this.hit(`lab:tab:${v}`, x, 85, tw, 26);
      });

      const map = { fetch: 'Fetch μinst', latches: 'Latches A/B', alu: 'ALU+Desp+MAR', busc: 'Bus C+Next' };
      const colors = ['sky', 'coral', 'sun', 'mint'];
      const valY = h - 50;

      if (tab === 0) {
        const activePhase = Math.floor(this.time * 1.6) % 4;
        const cw = Math.floor((w - 50) / 4);
        slots.forEach((v, i) => {
          const x = 14 + i * (cw + 7);
          const glowing = i === activePhase;
          PB.Px.drawPixelBtn(ctx, x, 116, cw, 52, `φ${i + 1}`, colors[i], false, { fontSize: 13.5, active: glowing });
          ctx.fillStyle = PB.Px.INK;
          ctx.font = 'bold 7.2px ui-monospace, Menlo, monospace';
          ctx.textAlign = 'center';
          ctx.fillText(map[v].slice(0, 11), x + cw / 2, 157);
          this.hit(`labcyc:${i}`, x, 116, cw, 52);
          if (i < 3) {
            ctx.fillStyle = '#fff176';
            ctx.font = '900 10px ui-monospace, Menlo, monospace';
            ctx.fillText('▶', x + cw + 3.5, 142);
          }
        });

        const dy = 174;
        PB.Px.drawPixelPanel(ctx, 10, dy, w - 20, h - dy - 10, '#f3e4c3', 0);
        this.drawChippiBox(ctx, 18, dy + 6, w - 36, 50, okA ? 'cool' : 'happy', 'RELOJ MIC-1 EN 4 SUBCICLOS (φ1→φ4)', okA ? '¡Orden perfecto! Pasa a la pestaña B (PERC 35b).' : 'Ordena φ1..φ4 (si dudas, toca arriba 🔬 1. EXPLORAR MIC-1).');

        slots.forEach((v, i) => {
          const y = dy + 62 + i * 36;
          PB.Px.drawPixelPanel(ctx, 18, y, w - 36, 31, i === activePhase ? '#fff6c4' : '#fff8e7', 2);
          ctx.fillStyle = PB.Px.INK; ctx.font = '900 9.6px ui-monospace, Menlo, monospace';
          ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
          ctx.fillText(`Paso ${i + 1} · φ${i + 1}`, 26, y + 16);
          PB.Px.drawPixelBtn(ctx, w - 166, y + 3, 140, 25, map[v], colors[i], false, { fontSize: 9 });
          this.hit(`labcyc:${i}`, w - 166, y + 3, 140, 25);
        });

        const glossY = dy + 210;
        const availH = valY - 6 - glossY;
        if (availH >= 52) {
          const gh = Math.min(96, availH);
          PB.Px.drawPixelPanel(ctx, 18, glossY, w - 36, gh, '#fff8e7', 2);
          ctx.fillStyle = '#6c46bd'; ctx.font = '900 8.3px ui-monospace, Menlo, monospace';
          ctx.textAlign = 'left'; ctx.textBaseline = 'top';
          ctx.fillText('📖 RESUMEN MIC-1:', 26, glossY + 6);
          const defs = [
            '• Fetch μinst: lee la microinstrucción actual de la ROM.',
            '• Latches A/B: registros → Buses A y B (entrada ALU).',
            '• ALU+Desp+MAR: opera ALU/Desplazador y carga MAR.',
            '• Bus C+Next: escribe por Bus C y calcula sig. μPC.',
          ];
          ctx.fillStyle = PB.Px.INK;
          ctx.font = 'bold 8.3px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
          const rowGap = gh >= 84 ? 17 : 13;
          const maxRows = gh >= 84 ? 4 : Math.max(2, Math.floor((gh - 18) / rowGap));
          defs.slice(0, maxRows).forEach((d, idx) => ctx.fillText(fitLine(ctx, d, w - 52), 26, glossY + 19 + idx * rowGap));
        }
      } else if (tab === 1) {
        const bits = lv.percBits !== undefined ? lv.percBits : 4;
        PB.Px.drawPixelPanel(ctx, 14, 116, w - 28, 74, '#cce9ff', 3);
        ctx.fillStyle = PB.Px.INK; ctx.font = '900 8.8px ui-monospace, Menlo, monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('MIC-1: 16 REGS (2⁴=16) × 3 BUSES · EX. ENE 2019', w / 2, 128);
        PB.Px.drawPixelPanel(ctx, 22, 138, 126, 44, '#ffd6dc', 2);
        ctx.fillStyle = PB.Px.INK; ctx.font = '900 8.3px ui-monospace, Menlo, monospace';
        ctx.fillText('SIN CODIFICAR', 85, 151);
        ctx.fillText('16+16+16 = 48 b', 85, 168);

        PB.Px.drawPixelPanel(ctx, w - 176, 138, 154, 44, bits === 5 ? '#d2fae5' : '#fff0b3', 2);
        ctx.fillStyle = PB.Px.INK;
        ctx.fillText('CODIFICADO + PERC', w - 99, 151);
        ctx.fillText(`A(4)+B(4)+C(${bits}) = ${8 + bits} b`, w - 99, 168);

        const dy = 196;
        PB.Px.drawPixelPanel(ctx, 10, dy, w - 20, h - dy - 10, '#f3e4c3', 0);
        this.drawChippiBox(ctx, 18, dy + 6, w - 36, 52, okB ? 'cool' : 'think', 'SEÑAL PERC (PERMISO BUS C)', 'En Bus C a veces NO quieres escribir en ningún registro → añade +1 bit PERC.');

        ctx.fillStyle = PB.Px.INK; ctx.font = '900 9px ui-monospace, Menlo, monospace'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
        ctx.fillText('1) Bits del Bus C (4b reg + 1b PERC para NO escribir):', 18, dy + 74);
        PB.Px.drawPixelPanel(ctx, 18, dy + 80, w - 36, 42, '#fff8e7', 2);
        ctx.fillStyle = PB.Px.INK; ctx.font = '900 11.5px ui-monospace, Menlo, monospace'; ctx.textBaseline = 'middle';
        ctx.fillText(`${bits} bits ${bits === 5 ? '(4b + 1b PERC ✓)' : '(sin opción NO escribir!)'}`, 26, dy + 101);
        PB.Px.drawPixelBtn(ctx, w - 106, dy + 85, 36, 32, '−', 'cream', false, { fontSize: 16 });
        this.hit('labstep:percBits:-1', w - 106, dy + 85, 36, 32);
        PB.Px.drawPixelBtn(ctx, w - 64, dy + 85, 36, 32, '+', 'sun', false, { fontSize: 16 });
        this.hit('labstep:percBits:1', w - 64, dy + 85, 36, 32);

        ctx.fillStyle = PB.Px.INK; ctx.font = '900 9px ui-monospace, Menlo, monospace'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
        ctx.fillText(`2) Ahorro total por μinst (48 − ${8 + bits} codificados):`, 18, dy + 140);
        const sw = Math.floor((w - 46) / 3);
        [['35', '35 bits'], ['36', '36 bits'], ['29', '29 bits']].forEach(([v, lbl], i) => {
          const on = lv.saveBits === v;
          PB.Px.drawPixelBtn(ctx, 18 + i * (sw + 5), dy + 148, sw, 36, lbl, on ? (v === '35' ? 'mint' : 'coral') : 'cream', on, { led: on, fontSize: 10 });
          this.hit(`lab:saveBits:${v}`, 18 + i * (sw + 5), dy + 148, sw, 36);
        });
      } else {
        const cw = Math.floor((w - 38) / 2);
        PB.Px.drawPixelPanel(ctx, 14, 116, cw, 76, '#d2fae5', 3);
        ctx.fillStyle = PB.Px.INK; ctx.font = '900 9px ui-monospace, Menlo, monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('HORIZONTAL (32b)', 14 + cw / 2, 128);
        ctx.font = 'bold 7.8px ui-monospace, Menlo, monospace';
        ctx.fillText('Poco codif. · Paralela', 14 + cw / 2, 142);
        ctx.fillStyle = '#166544';
        ctx.fillText('1: pc:=pc+1; rd;', 14 + cw / 2, 160);
        ctx.fillText('(1 sola línea)', 14 + cw / 2, 175);

        const rx = 24 + cw;
        PB.Px.drawPixelPanel(ctx, rx, 116, cw, 76, '#fff0b3', 3);
        ctx.fillStyle = PB.Px.INK; ctx.font = '900 9px ui-monospace, Menlo, monospace';
        ctx.fillText('VERTICAL (12b)', rx + cw / 2, 128);
        ctx.font = 'bold 7.8px ui-monospace, Menlo, monospace';
        ctx.fillText('Muy codif. · 1 orden/lín', rx + cw / 2, 142);
        ctx.fillStyle = '#c94444';
        ctx.fillText('1: rd;  (LD_2)', rx + cw / 2, 160);
        ctx.fillText('2: pc:=pc+1; (ADD)', rx + cw / 2, 175);

        const dy = 198;
        PB.Px.drawPixelPanel(ctx, 10, dy, w - 20, h - dy - 10, '#f3e4c3', 0);
        this.drawChippiBox(ctx, 18, dy + 6, w - 36, 52, okC ? 'cool' : 'think', 'HORIZONTAL vs VERTICAL (EX. 2024)', 'LODD/ADDD son instrucciones ASM en RAM; band()/inv() son microórdenes internas de la ROM.');

        const sbw = Math.floor((w - 42) / 2);
        ctx.fillStyle = PB.Px.INK; ctx.font = '900 8.8px ui-monospace, Menlo, monospace'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
        ctx.fillText('1) ¿Por qué Vertical (12b) parte "pc:=pc+1; rd" en 2?', 18, dy + 74);
        PB.Px.drawPixelBtn(ctx, 18, dy + 82, sbw, 36, 'Falta paralelismo', lv.hvWhy === 'no_par' ? 'mint' : 'cream', lv.hvWhy === 'no_par', { fontSize: 8.8, led: lv.hvWhy === 'no_par' });
        this.hit('lab:hvWhy:no_par', 18, dy + 82, sbw, 36);
        PB.Px.drawPixelBtn(ctx, 24 + sbw, dy + 82, sbw, 36, 'Errata de impresión', lv.hvWhy === 'errata' ? 'coral' : 'cream', lv.hvWhy === 'errata', { fontSize: 8.8, led: lv.hvWhy === 'errata' });
        this.hit('lab:hvWhy:errata', 24 + sbw, dy + 82, sbw, 36);

        ctx.fillStyle = PB.Px.INK; ctx.font = '900 8.8px ui-monospace, Menlo, monospace'; ctx.textAlign = 'left';
        ctx.fillText('2) En Mic-1, LODD/ADDD frente a band()/inv() son:', 18, dy + 136);
        PB.Px.drawPixelBtn(ctx, 18, dy + 144, sbw, 36, 'ASM vs Microcódigo', lv.isaVsMicro === 'isa_micro' ? 'mint' : 'cream', lv.isaVsMicro === 'isa_micro', { fontSize: 8.6, led: lv.isaVsMicro === 'isa_micro' });
        this.hit('lab:isaVsMicro:isa_micro', 18, dy + 144, sbw, 36);
        PB.Px.drawPixelBtn(ctx, 24 + sbw, dy + 144, sbw, 36, 'Microcódigo vs ASM', lv.isaVsMicro === 'rev' ? 'coral' : 'cream', lv.isaVsMicro === 'rev', { fontSize: 8.6, led: lv.isaVsMicro === 'rev' });
        this.hit('lab:isaVsMicro:rev', 24 + sbw, dy + 144, sbw, 36);
      }

      PB.Px.drawPixelBtn(ctx, 18, valY, w - 36, 38, '✓ VALIDAR TANENBAUM MIC-1', 'mint', false, { fontSize: 10.5 });
      this.hit('btn:validate', 18, valY, w - 36, 38);
    }

    // ===== LAB 4.1: Cableada (PLA + Fusibles + ODE) vs Microprogramada (ROM) =====
    drawLabHwMp(ctx, w, h, app) {
      const lv = app.lab;
      this.drawGoalBanner(ctx, w, app, lv.exploreMode ? 'EXPLORAR' : 'PLA vs ROM');
      if (lv.exploreMode && PB.LabExplorers) {
        PB.LabExplorers.draw(ctx, w, h, app, this);
        return;
      }
      if (PB.LabExplorers) PB.LabExplorers.drawModeBar(ctx, w, app, this);

      const compact = h < 615;
      const bw = Math.floor((w - 38) / 2);
      const topH = compact ? 88 : 106;

      PB.Px.drawPixelPanel(ctx, 14, 85, bw, topH, lv.rewire ? '#ffd6dc' : '#fff0b3', 3);
      ctx.fillStyle = PB.Px.INK; ctx.font = '900 9.2px ui-monospace, Menlo, monospace';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('CABLEADA (PLA)', 14 + bw / 2, 98);
      const rowsP = compact ? 3 : 4;
      for (let r = 0; r < rowsP; r++) {
        ctx.fillStyle = '#8f582c';
        ctx.fillRect(24, 110 + r * 15, bw - 20, 2);
        for (let c = 0; c < 4; c++) {
          const burnt = lv.rewire && (r === 1 || r === 2) && (c + r) % 2 === 0;
          PB.Px.drawSprite(ctx, burnt ? 'fuse_burnt' : 'fuse_ok', 28 + c * 32, 107 + r * 15, 2);
        }
      }
      ctx.fillStyle = lv.rewire ? '#c94444' : PB.Px.INK; ctx.font = 'bold 8.2px ui-monospace, Menlo, monospace';
      ctx.fillText(lv.rewire ? '¡FUSIBLES QUEMADOS!' : '+Rápida · Rígida', 14 + bw / 2, 85 + topH - 11);

      const rx = 24 + bw;
      PB.Px.drawPixelPanel(ctx, rx, 85, bw, topH, '#d2fae5', 3);
      ctx.fillStyle = PB.Px.INK; ctx.font = '900 9.2px ui-monospace, Menlo, monospace';
      ctx.fillText('MICROPROG. (ROM)', rx + bw / 2, 98);
      const rowsR = compact ? 4 : 5;
      for (let r = 0; r < rowsR; r++) {
        const edited = lv.rewire && r === 2;
        ctx.fillStyle = edited ? '#ffbe0b' : '#2b2238';
        ctx.fillRect(rx + 16, 108 + r * 12, bw - 32, 9);
        ctx.fillStyle = edited ? PB.Px.INK : '#9ef0cb';
        ctx.font = 'bold 7.2px ui-monospace, Menlo, monospace';
        ctx.fillText(edited ? '10110010 (EDIT ✓)' : '01001101', rx + bw / 2, 113 + r * 12);
      }
      ctx.fillStyle = '#166544'; ctx.font = 'bold 8.2px ui-monospace, Menlo, monospace';
      ctx.fillText(lv.rewire ? 'Edita 1 fila ROM ✓' : 'Flexible · +Lenta', rx + bw / 2, 85 + topH - 11);

      const dy = 85 + topH + 6;
      PB.Px.drawPixelPanel(ctx, 10, dy, w - 20, h - dy - 10, '#f3e4c3', 0);
      const chH = compact ? 46 : 52;
      this.drawChippiBox(ctx, 18, dy + 4, w - 36, chH, lv.rewire ? 'shock' : 'think', 'TEST UC CABLEADA vs MICROPROG.', 'Asigna cada arquitectura y el flujo ODE (puedes volver a 🔬 EXPLORAR arriba).');

      const rwY = dy + chH + 7;
      const rwH = compact ? 28 : 32;
      PB.Px.drawPixelBtn(ctx, 18, rwY, w - 36, rwH, lv.rewire ? '↺ RESTAURAR PLA ORIGINAL' : '⚡ SIMULAR CAMBIO DE ISA', 'sun', !!lv.rewire, { fontSize: 9.2 });
      this.hit('labflip:rewire', 18, rwY, w - 36, rwH);

      const sbw = Math.floor((w - 42) / 2);
      const qPitch = compact ? 52 : 58;
      const bH = compact ? 30 : 34;
      const q1Y = rwY + rwH + 14;
      ctx.fillStyle = PB.Px.INK; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.font = '900 9px ui-monospace, Menlo, monospace';
      ctx.fillText('1) RISC sencillo que exige velocidad máxima:', 18, q1Y);
      PB.Px.drawPixelBtn(ctx, 18, q1Y + 5, sbw, bH, 'Cableada PLA', lv.c1 === 'hw' ? 'mint' : 'cream', lv.c1 === 'hw', { led: lv.c1 === 'hw', fontSize: 9 });
      this.hit('lab:c1:hw', 18, q1Y + 5, sbw, bH);
      PB.Px.drawPixelBtn(ctx, 24 + sbw, q1Y + 5, sbw, bH, 'Microprog. ROM', lv.c1 === 'mp' ? 'coral' : 'cream', lv.c1 === 'mp', { led: lv.c1 === 'mp', fontSize: 9 });
      this.hit('lab:c1:mp', 24 + sbw, q1Y + 5, sbw, bH);

      const q2Y = q1Y + qPitch;
      ctx.fillStyle = PB.Px.INK; ctx.font = '900 9px ui-monospace, Menlo, monospace';
      ctx.fillText('2) CISC complejo con ampliaciones y parches:', 18, q2Y);
      PB.Px.drawPixelBtn(ctx, 18, q2Y + 5, sbw, bH, 'Cableada PLA', lv.c2 === 'hw' ? 'coral' : 'cream', lv.c2 === 'hw', { led: lv.c2 === 'hw', fontSize: 9 });
      this.hit('lab:c2:hw', 18, q2Y + 5, sbw, bH);
      PB.Px.drawPixelBtn(ctx, 24 + sbw, q2Y + 5, sbw, bH, 'Microprog. ROM', lv.c2 === 'mp' ? 'mint' : 'cream', lv.c2 === 'mp', { led: lv.c2 === 'mp', fontSize: 9 });
      this.hit('lab:c2:mp', 24 + sbw, q2Y + 5, sbw, bH);

      const q3Y = q2Y + qPitch;
      ctx.fillStyle = PB.Px.INK; ctx.font = '900 9px ui-monospace, Menlo, monospace';
      ctx.fillText('3) Método ODE (síntesis de UC CABLEADA, p.29):', 18, q3Y);
      PB.Px.drawPixelBtn(ctx, 18, q3Y + 5, sbw, bH, 'FSM→Tabla→Min→PLA', lv.ode === 'fsm_pla' ? 'mint' : 'cream', lv.ode === 'fsm_pla', { led: lv.ode === 'fsm_pla', fontSize: 8.3 });
      this.hit('lab:ode:fsm_pla', 18, q3Y + 5, sbw, bH);
      PB.Px.drawPixelBtn(ctx, 24 + sbw, q3Y + 5, sbw, bH, 'ROM→Nano→Pila μPC', lv.ode === 'rom_nano' ? 'coral' : 'cream', lv.ode === 'rom_nano', { led: lv.ode === 'rom_nano', fontSize: 8.3 });
      this.hit('lab:ode:rom_nano', 24 + sbw, q3Y + 5, sbw, bH);

      const valY = h - 50;
      PB.Px.drawPixelBtn(ctx, 18, valY, w - 36, 38, '✓ VALIDAR UNIDADES DE CONTROL', 'mint', false, { fontSize: 10.5 });
      this.hit('btn:validate', 18, valY, w - 36, 38);
    }

    // ===== LAB 4.2: Campos ROM (Explorador Visual + 3 Retos) =====
    drawLabPack(ctx, w, h, app) {
      const lv = app.lab;
      const ph = lv.phase || 0;
      const b15 = lv.bits15 !== undefined ? lv.bits15 : 3;
      const bA = lv.bitsA !== undefined ? lv.bitsA : 4;
      const g1 = lv.g1 !== undefined ? lv.g1 : 2;
      const g2 = lv.g2 !== undefined ? lv.g2 : 2;
      this.drawGoalBanner(ctx, w, app, lv.exploreMode ? 'EXPLORAR' : '3 RETOS');
      if (lv.exploreMode && PB.LabExplorers) {
        PB.LabExplorers.draw(ctx, w, h, app, this);
        return;
      }
      if (PB.LabExplorers) PB.LabExplorers.drawModeBar(ctx, w, app, this);

      const tw = Math.floor((w - 40) / 3);
      [
        ['0', 'A · 15 vs 16', b15 === 4 && bA === 5],
        ['1', 'B · 14 (2g)', g1 === 3 && g2 === 3],
        ['2', 'C · Solapar', !!lv.overlap && lv.horiz === 'low_code'],
      ].forEach(([v, lbl, done], i) => {
        const x = 14 + i * (tw + 6);
        PB.Px.drawPixelBtn(ctx, x, 85, tw, 26, lbl, ph === Number(v) ? 'coral' : done ? 'mint' : 'cream', ph === Number(v), { fontSize: 8.6 });
        this.hit(`lab:phase:${v}`, x, 85, tw, 26);
      });

      const dy = 117;
      PB.Px.drawPixelPanel(ctx, 10, dy, w - 20, h - dy - 10, '#f3e4c3', 0);

      if (ph === 0) {
        const ok15 = b15 === 4;
        const ok16 = bA === 5;
        this.drawChippiBox(ctx, 18, dy + 6, w - 36, 52, ok15 && ok16 ? 'cool' : 'think', 'RETO A · ESTADO Ø ("NINGUNA ACTIVA")', 'k señales excluyentes + 1 estado reposo Ø = k+1 estados → ⌈log₂(k+1)⌉ bits.');

        PB.Px.drawPixelPanel(ctx, 18, dy + 64, w - 36, 70, ok15 ? '#d2fae5' : '#fff8e7', 2);
        ctx.fillStyle = '#6c46bd'; ctx.font = '900 9.2px ui-monospace, Menlo, monospace'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
        ctx.fillText('EX. ENE 2022 (P.13): 15 señales + Ø = 16 estados', 26, dy + 80);
        ctx.fillStyle = PB.Px.INK; ctx.font = '900 12.5px ui-monospace, Menlo, monospace';
        ctx.fillText(`${b15} bits (2^${b15}=${1 << b15}) ${ok15 ? '✓ EXACTO' : (1 << b15) < 16 ? '✕ FALTA' : '✕ SOBRA'}`, 26, dy + 109);
        PB.Px.drawPixelBtn(ctx, w - 106, dy + 93, 36, 32, '−', 'cream', false, { fontSize: 16 });
        this.hit('labstep:bits15:-1', w - 106, dy + 93, 36, 32);
        PB.Px.drawPixelBtn(ctx, w - 64, dy + 93, 36, 32, '+', 'sun', false, { fontSize: 16 });
        this.hit('labstep:bits15:1', w - 64, dy + 93, 36, 32);

        PB.Px.drawPixelPanel(ctx, 18, dy + 142, w - 36, 112, ok16 ? '#d2fae5' : '#fff8e7', 2);
        ctx.fillStyle = '#c94444'; ctx.font = '900 9.2px ui-monospace, Menlo, monospace'; ctx.textAlign = 'left';
        ctx.fillText('EX. ENE 2018 (TT#23): 16 señales + Ø = 17 estados', 26, dy + 158);
        for (let s = 0; s < 17; s++) {
          const lx = 26 + s * 18;
          const fits = s < (1 << bA);
          ctx.fillStyle = PB.Px.INK; ctx.fillRect(lx, dy + 168, 16, 17);
          ctx.fillStyle = fits ? (s === 16 ? '#52d198' : '#ffbe0b') : '#ff4757';
          ctx.fillRect(lx + 1, dy + 169, 14, 15);
          ctx.fillStyle = PB.Px.INK; ctx.font = '900 7.2px ui-monospace, Menlo, monospace'; ctx.textAlign = 'center';
          ctx.fillText(s === 16 ? 'Ø' : String(s), lx + 8, dy + 179);
        }
        ctx.fillStyle = PB.Px.INK; ctx.textAlign = 'left'; ctx.font = '900 12.5px ui-monospace, Menlo, monospace';
        ctx.fillText(`${bA} bits (2^${bA}=${1 << bA}) ${ok16 ? '✓ CABE Ø' : (1 << bA) < 17 ? '✕ NO CABE Ø' : '✕ SOBRA'}`, 26, dy + 225);
        PB.Px.drawPixelBtn(ctx, w - 106, dy + 210, 36, 32, '−', 'cream', false, { fontSize: 16 });
        this.hit('labstep:bitsA:-1', w - 106, dy + 210, 36, 32);
        PB.Px.drawPixelBtn(ctx, w - 64, dy + 210, 36, 32, '+', 'sun', false, { fontSize: 16 });
        this.hit('labstep:bitsA:1', w - 64, dy + 210, 36, 32);
      } else if (ph === 1) {
        const ok = g1 === 3 && g2 === 3;
        this.drawChippiBox(ctx, 18, dy + 6, w - 36, 52, ok ? 'cool' : 'think', 'RETO B · EX. ENE 2023 TT#8', '14 señales: máx. 1 de [1–7] y 1 de [8–14] a la vez.');
        [['g1', 'Subcampo [1–7] + Ø (8 est.)', g1, dy + 68], ['g2', 'Subcampo [8–14] + Ø (8 est.)', g2, dy + 130]].forEach(([k, lbl, val, y]) => {
          PB.Px.drawPixelPanel(ctx, 18, y, w - 36, 52, val === 3 ? '#d2fae5' : '#fff8e7', 2);
          ctx.fillStyle = PB.Px.INK; ctx.textAlign = 'left'; ctx.font = '900 9.6px ui-monospace, Menlo, monospace';
          ctx.fillText(`${lbl}`, 26, y + 18);
          ctx.font = '900 12px ui-monospace, Menlo, monospace';
          ctx.fillText(`${val} bits (2^${val}=${1 << val})`, 26, y + 38);
          PB.Px.drawPixelBtn(ctx, w - 106, y + 9, 36, 32, '−', 'cream', false, { fontSize: 16 });
          this.hit(`labstep:${k}:-1`, w - 106, y + 9, 36, 32);
          PB.Px.drawPixelBtn(ctx, w - 64, y + 9, 36, 32, '+', 'sun', false, { fontSize: 16 });
          this.hit(`labstep:${k}:1`, w - 64, y + 9, 36, 32);
        });
        PB.Px.drawPixelPanel(ctx, 18, dy + 194, w - 36, 44, ok ? '#52d198' : '#fff8e7', 2);
        ctx.fillStyle = PB.Px.INK; ctx.textAlign = 'center'; ctx.font = '900 11px ui-monospace, Menlo, monospace';
        ctx.fillText(ok ? '✓ 3 + 3 = 6 bits (¡0 códigos sin uso!)' : `Total actual = ${g1} + ${g2} = ${g1 + g2} bits`, w / 2, dy + 220);
      } else {
        const ov = !!lv.overlap;
        this.drawChippiBox(ctx, 18, dy + 6, w - 36, 52, ov && lv.horiz === 'low_code' ? 'cool' : 'happy', 'RETO C · EX. 2023 TT#9 Y EX. 2024', 'Solapa 2 campos de 5 señales excluyentes entre sí con un DEMUX.');

        PB.Px.drawPixelPanel(ctx, 18, dy + 64, w - 36, 58, ov ? '#d2fae5' : '#fff8e7', 2);
        ctx.fillStyle = PB.Px.INK; ctx.textAlign = 'center'; ctx.font = '900 10px ui-monospace, Menlo, monospace';
        ctx.fillText(ov ? '[SEL 1b] + [CAMPO SOLAPADO 5b] = 6 bits' : '[CAMPO 1: 5b] + [CAMPO 2: 5b] = 10 bits', w / 2, dy + 85);
        ctx.fillStyle = ov ? '#166544' : '#c94444';
        ctx.font = 'bold 9.2px ui-monospace, Menlo, monospace';
        ctx.fillText(ov ? '✓ DEMUX activo: ¡Ahorras 10 − 6 = 4 bits!' : 'Sin solapar: gastas 10 bits para 10 señales', w / 2, dy + 106);

        PB.Px.drawPixelBtn(ctx, 18, dy + 130, w - 36, 34, ov ? '✓ SOLAPAMIENTO CON DEMUX ACTIVO' : '⚡ ACTIVAR SOLAPAMIENTO (5b + 1b SEL)', ov ? 'mint' : 'sun', ov, { fontSize: 9.2 });
        this.hit('labflip:overlap', 18, dy + 130, w - 36, 34);

        const sbw = Math.floor((w - 42) / 2);
        ctx.fillStyle = PB.Px.INK; ctx.textAlign = 'left'; ctx.font = '900 9.2px ui-monospace, Menlo, monospace';
        ctx.fillText('¿Qué caracteriza a microprog. HORIZONTAL?', 18, dy + 180);
        PB.Px.drawPixelBtn(ctx, 18, dy + 188, sbw, 36, 'Poca codificación', lv.horiz === 'low_code' ? 'mint' : 'cream', lv.horiz === 'low_code', { led: lv.horiz === 'low_code', fontSize: 9 });
        this.hit('lab:horiz:low_code', 18, dy + 188, sbw, 36);
        PB.Px.drawPixelBtn(ctx, 24 + sbw, dy + 188, sbw, 36, 'μinst más cortas', lv.horiz === 'short' ? 'coral' : 'cream', lv.horiz === 'short', { led: lv.horiz === 'short', fontSize: 9 });
        this.hit('lab:horiz:short', 24 + sbw, dy + 188, sbw, 36);

        PB.Px.drawPixelPanel(ctx, 18, dy + 234, w - 36, 26, '#fff0b3', 1);
        ctx.fillStyle = '#8f582c'; ctx.textAlign = 'center'; ctx.font = '900 8.3px ui-monospace, Menlo, monospace';
        ctx.fillText('⚠️ TRAMPA EX. 2024: "Virtualización de campos" NO EXISTE', w / 2, dy + 250);
      }

      const valY = h - 50;
      PB.Px.drawPixelBtn(ctx, 18, valY, w - 36, 38, '✓ VALIDAR LOS 3 RETOS DE BITS', 'mint', false, { fontSize: 10.5 });
      this.hit('btn:validate', 18, valY, w - 36, 38);
    }

    // ===== LAB 5.1: Prensa de Nanoprogramación (Explorador Visual + 2 Casos) =====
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

      this.drawGoalBanner(ctx, w, app, lv.exploreMode ? 'EXPLORAR' : 'NANO 2N');
      if (lv.exploreMode && PB.LabExplorers) {
        PB.LabExplorers.draw(ctx, w, h, app, this);
        return;
      }
      if (PB.LabExplorers) PB.LabExplorers.drawModeBar(ctx, w, app, this);

      const compact = h < 620;
      const tw = Math.floor((w - 34) / 2);
      PB.Px.drawPixelBtn(ctx, 14, 85, tw, 26, '1 · Motorola 68k', cIdx === 0 ? 'coral' : lv.ptr0 === 9 ? 'mint' : 'cream', cIdx === 0, { fontSize: 9 });
      this.hit('lab:caseIdx:0', 14, 85, tw, 26);
      PB.Px.drawPixelBtn(ctx, 20 + tw, 85, tw, 26, '2 · Examen 2024', cIdx === 1 ? 'coral' : lv.ptr1 === 9 ? 'mint' : 'cream', cIdx === 1, { fontSize: 9 });
      this.hit('lab:caseIdx:1', 20 + tw, 85, tw, 26);

      const mY = 116;
      const mH = compact ? 84 : 96;
      PB.Px.drawPixelPanel(ctx, 18, mY, 110, mH, '#cce9ff', 3);
      ctx.fillStyle = PB.Px.INK; ctx.font = '900 9px ui-monospace, Menlo, monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(`μM ${cfg.N}×${ptr}b`, 73, mY + 12);
      const cols = ['#ff6b6b', '#ffbe0b', '#52d198', '#9b72f2', '#ff6b6b', '#52d198'];
      const nRows = compact ? 5 : 6;
      const activeRow = Math.floor(this.time * 2.5) % nRows;
      cols.slice(0, nRows).forEach((c, i) => {
        ctx.fillStyle = i === activeRow ? '#2b2238' : c;
        ctx.fillRect(28, mY + 22 + i * 11, 90, 8);
        if (i === activeRow) {
          ctx.fillStyle = '#fff176';
          ctx.fillRect(30, mY + 24 + i * 11, 86, 4);
        }
      });

      PB.Px.drawPixelPanel(ctx, w - 152, mY + 6, 134, mH - 12, '#fff0b3', 3);
      ctx.fillStyle = PB.Px.INK;
      ctx.fillText(`nM ${cfg.U}×${cfg.W}b`, w - 85, mY + 18);
      const uniqMap = [0, 1, 2, 3, 0, 2];
      const targetUniq = uniqMap[activeRow];
      cols.slice(0, 4).forEach((c, i) => {
        ctx.fillStyle = c;
        ctx.fillRect(w - 140, mY + 28 + i * 11, 110, 8);
        if (valid && i === targetUniq) {
          ctx.strokeStyle = PB.Px.INK; ctx.lineWidth = 2;
          ctx.strokeRect(w - 141, mY + 27 + i * 11, 112, 10);
        }
      });

      ctx.strokeStyle = valid ? '#fff176' : '#ff4757'; ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(128, mY + 26 + activeRow * 11);
      ctx.lineTo(w - 152, mY + 32 + targetUniq * 11);
      ctx.stroke();

      // Barras comparativas
      const barY1 = mY + mH + 8;
      const barY2 = barY1 + 19;
      const maxBar = w - 178;
      ctx.fillStyle = '#fff8e7'; ctx.textAlign = 'left'; ctx.font = '900 8.5px ui-monospace, Menlo, monospace';
      ctx.fillText('1 NIV', 18, barY1 + 6);
      ctx.fillStyle = PB.Px.INK; ctx.fillRect(60, barY1, maxBar, 13);
      ctx.fillStyle = '#9fb2c4'; ctx.fillRect(62, barY1 + 2, maxBar - 4, 9);
      ctx.fillStyle = '#fff8e7'; ctx.textAlign = 'right';
      ctx.fillText(orig.toLocaleString('es-ES') + ' b', w - 18, barY1 + 6);

      ctx.textAlign = 'left';
      ctx.fillText('2 NIV', 18, barY2 + 6);
      ctx.fillStyle = PB.Px.INK; ctx.fillRect(60, barY2, maxBar, 13);
      ctx.fillStyle = '#55aef7'; ctx.fillRect(62, barY2 + 2, Math.max(4, (maxBar - 4) * (um / orig)), 9);
      ctx.fillStyle = valid ? '#ffbe0b' : '#ff4757';
      ctx.fillRect(62 + (maxBar - 4) * (um / orig), barY2 + 2, Math.min(maxBar - 4, (maxBar - 4) * (nm / orig)), 9);
      ctx.fillStyle = valid ? '#9ef0cb' : '#ff9e9e'; ctx.textAlign = 'right';
      ctx.fillText(valid ? (um + nm).toLocaleString('es-ES') + ' b' : 'OVERFLOW', w - 18, barY2 + 6);

      const dy = barY2 + 20;
      PB.Px.drawPixelPanel(ctx, 10, dy, w - 20, h - dy - 10, '#f3e4c3', 0);
      const chH = compact ? 46 : 52;
      this.drawChippiBox(ctx, 18, dy + 4, w - 36, chH, valid && ptr === 9 ? 'cool' : valid ? 'happy' : 'shock', `${cfg.title.toUpperCase()} (N=${cfg.N}, U=${cfg.U})`, valid ? `¡Ahorras ${save.toLocaleString('es-ES')} b! Puntero p=⌈log₂(${cfg.U})⌉: 2^8=256 < ${cfg.U} ≤ 512.` : `2^${ptr}=${1 << ptr} NO alcanza las U=${cfg.U} palabras únicas de nM.`);

      const stpY = dy + chH + 8;
      const stpH = compact ? 40 : 44;
      PB.Px.drawPixelPanel(ctx, 18, stpY, w - 36, stpH, '#fff8e7', 2);
      ctx.fillStyle = PB.Px.INK; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.font = '900 11.5px ui-monospace, Menlo, monospace';
      ctx.fillText(`Puntero p: ${ptr} b (2^${ptr}=${1 << ptr})`, 26, stpY + stpH / 2);
      PB.Px.drawPixelBtn(ctx, w - 106, stpY + 5, 36, stpH - 10, '−', 'cream', false, { fontSize: 16 });
      this.hit(`labstep:${cfg.pKey}:-1`, w - 106, stpY + 5, 36, stpH - 10);
      PB.Px.drawPixelBtn(ctx, w - 64, stpY + 5, 36, stpH - 10, '+', 'sun', false, { fontSize: 16 });
      this.hit(`labstep:${cfg.pKey}:1`, w - 64, stpY + 5, 36, stpH - 10);

      const seqY = stpY + stpH + 6;
      const seqH = compact ? 30 : 34;
      PB.Px.drawPixelBtn(ctx, 18, seqY, w - 36, seqH, lv.seqOk ? '✓ μPC IMPLÍCITO (sin saltos en nM)' : 'ACTIVAR μPC IMPLÍCITO (sin saltos en nM)', lv.seqOk ? 'mint' : 'sky', !!lv.seqOk, { fontSize: 9 });
      this.hit('labflip:seqOk', 18, seqY, w - 36, seqH);

      const statY = seqY + seqH + 6;
      const statW = Math.floor((w - 48) / 3);
      const stats = [
        ['μM (N×p)', um.toLocaleString('es-ES') + ' b', '#cce9ff'],
        ['nM (U×W)', nm.toLocaleString('es-ES') + ' b', '#fff0b3'],
        ['AHORRO', valid ? save.toLocaleString('es-ES') + ' b' : 'OVERFLOW', valid ? '#d2fae5' : '#ffd6dc'],
      ];
      stats.forEach(([lbl, val, bg], i) => {
        const sx = 18 + i * (statW + 6);
        PB.Px.drawPixelPanel(ctx, sx, statY, statW, 44, bg, 2);
        ctx.fillStyle = '#5b4f66'; ctx.font = '900 8px ui-monospace, Menlo, monospace'; ctx.textAlign = 'center';
        ctx.fillText(lbl, sx + statW / 2, statY + 13);
        ctx.fillStyle = PB.Px.INK; ctx.font = '900 10px ui-monospace, Menlo, monospace';
        ctx.fillText(val, sx + statW / 2, statY + 30);
      });

      const valY = h - 50;
      const paperY = statY + 50;
      if (valY - 6 - paperY >= 38) {
        PB.Px.drawPixelPanel(ctx, 18, paperY, w - 36, Math.min(42, valY - 6 - paperY), '#fff8e7', 2);
        ctx.fillStyle = '#6c46bd'; ctx.font = '900 8.5px ui-monospace, Menlo, monospace'; ctx.textAlign = 'center';
        ctx.fillText('✍️ EN PAPEL: μM + nM = N·⌈log₂(U)⌉ + U·W', w / 2, paperY + 13);
        ctx.fillStyle = PB.Px.INK; ctx.font = 'bold 8.5px ui-monospace, Menlo, monospace';
        ctx.fillText(`${cfg.N}×${ptr} + ${cfg.U}×${cfg.W} = ${(um + nm).toLocaleString('es-ES')} b`, w / 2, paperY + 29);
      }

      PB.Px.drawPixelBtn(ctx, 18, valY, w - 36, 38, '✓ VALIDAR AMBOS CASOS NANO', 'mint', false, { fontSize: 10.5 });
      this.hit('btn:validate', 18, valY, w - 36, 38);
    }

    // ===== LAB 5.2: Control Residual y Pila μPC (Explorador Visual + Test) =====
    drawLabResidual(ctx, w, h, app) {
      const lv = app.lab;
      const ext = !!lv.extracted;
      const wir = !!lv.wired;
      this.drawGoalBanner(ctx, w, app, lv.exploreMode ? 'EXPLORAR' : 'EX. 2024a');
      if (lv.exploreMode && PB.LabExplorers) {
        PB.LabExplorers.draw(ctx, w, h, app, this);
        return;
      }
      if (PB.LabExplorers) PB.LabExplorers.drawModeBar(ctx, w, app, this);

      const compact = h < 615;
      const topY = 86;
      const topH = compact ? 114 : 126;

      if (this.residualAnim < 0.5) {
        const bw = (w - 48) / 10;
        const rStep = compact ? 11 : 12;
        for (let c = 0; c < 10; c++) {
          const x = 20 + c * (bw + 1);
          const wave = Math.round(Math.sin(this.time * 4 + c * 0.5) * 2);
          for (let r = 0; r < 9; r++) {
            ctx.fillStyle = r === 4 ? '#ff6b6b' : '#fff8e7';
            ctx.fillRect(x, topY + wave + r * rStep, bw - 3, 8);
            ctx.strokeStyle = PB.Px.INK; ctx.lineWidth = 1; ctx.strokeRect(x, topY + wave + r * rStep, bw - 3, 8);
          }
        }
        ctx.fillStyle = '#fff8e7'; ctx.font = '900 9px ui-monospace, Menlo, monospace'; ctx.textAlign = 'center';
        ctx.fillText('50 × 9 = 450 μinst (solo cambia fila 5: op ALU)', w / 2, topY + topH - 4);
      } else {
        PB.Px.drawPixelPanel(ctx, 16, topY, 142, topH, '#d2fae5', 3);
        ctx.fillStyle = PB.Px.INK; ctx.font = '900 8.6px ui-monospace, Menlo, monospace'; ctx.textAlign = 'center';
        ctx.fillText('1 μSUBRUTINA (9)', 87, topY + 13);
        for (let r = 0; r < 9; r++) {
          ctx.fillStyle = r === 4 ? (wir ? '#ffbe0b' : '#ff6b6b') : '#52d198';
          ctx.fillRect(30, topY + 22 + r * 8, 114, 5);
        }
        ctx.fillStyle = '#166544'; ctx.font = 'bold 7.6px ui-monospace, Menlo, monospace';
        ctx.fillText('+ Pila retorno en μPC', 87, topY + topH - 12);

        PB.Px.drawPixelPanel(ctx, w - 166, topY, 150, 50, wir ? '#fff0b3' : '#ffd6dc', 3);
        ctx.fillStyle = PB.Px.INK; ctx.font = '900 8.5px ui-monospace, Menlo, monospace';
        ctx.fillText('REG. CTRL. RESIDUAL', w - 91, topY + 16);
        ctx.fillText(wir ? 'OP_ALU → MUX línea 5' : 'SIN CONECTAR', w - 91, topY + 34);

        PB.Px.drawPixelPanel(ctx, w - 166, topY + 56, 150, topH - 56, '#cce9ff', 3);
        ctx.fillStyle = PB.Px.INK;
        ctx.fillText('50 LLAMADAS (50)', w - 91, topY + 72);
        ctx.font = 'bold 8px ui-monospace, Menlo, monospace';
        ctx.fillText('Total: 9 + 50 = 59', w - 91, topY + 92);

        ctx.strokeStyle = wir ? '#fff176' : '#ff4757'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(w - 166, topY + 25); ctx.lineTo(158, topY + 54); ctx.stroke();
      }

      const dy = topY + topH + 8;
      PB.Px.drawPixelPanel(ctx, 10, dy, w - 20, h - dy - 10, '#f3e4c3', 0);
      const chH = compact ? 48 : 54;
      this.drawChippiBox(ctx, 18, dy + 4, w - 36, chH, ext && wir && lv.count === '59' ? 'cool' : 'think', 'CONTROL RESIDUAL (EX. 2024a)', ext && wir ? 'Quedan 1 μSubr (9 lín) + 50 llamadas (50 lín) = 59. Ahorro: 39.100 b.' : 'Funde 50 copias en 1 μSubrutina (9 lín) + Reg. Residual (op ALU) + 50 llamadas.');

      const sbw = Math.floor((w - 42) / 2);
      const actY = dy + chH + 8;
      const actH = compact ? 32 : 36;
      PB.Px.drawPixelBtn(ctx, 18, actY, sbw, actH, ext ? '✓ μSUBRUTINA (9)' : '1. EXTRAER μSUB', ext ? 'mint' : 'sun', ext, { fontSize: 8.8 });
      this.hit('labflip:extracted', 18, actY, sbw, actH);
      PB.Px.drawPixelBtn(ctx, 24 + sbw, actY, sbw, actH, wir ? '✓ REG. RESIDUAL' : '2. CABLEAR REG.', wir ? 'mint' : 'sun', wir, { fontSize: 8.8 });
      this.hit('labflip:wired', 24 + sbw, actY, sbw, actH);

      const q3Y = actY + actH + 16;
      ctx.fillStyle = PB.Px.INK; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.font = '900 9px ui-monospace, Menlo, monospace';
      ctx.fillText('3) De las 450 μinst originales, ¿cuántas quedan?', 18, q3Y);
      const cs = [['59', '59 (9 + 50)'], ['50', '50 llamadas'], ['9', '9 líneas'], ['109', '109 (59+50)']];
      const cStep = compact ? 34 : 38;
      const cH = compact ? 29 : 32;
      cs.forEach(([v, lbl], i) => {
        const bx = 18 + (i % 2) * (sbw + 6);
        const by = q3Y + 6 + Math.floor(i / 2) * cStep;
        const on = lv.count === v;
        PB.Px.drawPixelBtn(ctx, bx, by, sbw, cH, lbl, on ? (v === '59' ? 'mint' : 'coral') : 'cream', on, { led: on, fontSize: 9.2 });
        this.hit(`lab:count:${v}`, bx, by, sbw, cH);
      });

      const valY = h - 50;
      const paperY = q3Y + 6 + cStep * 2 + 6;
      if (valY - 6 - paperY >= 34) {
        PB.Px.drawPixelPanel(ctx, 18, paperY, w - 36, Math.min(36, valY - 6 - paperY), '#fff8e7', 2);
        ctx.fillStyle = '#6c46bd'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = '900 8.3px ui-monospace, Menlo, monospace';
        ctx.fillText('✍️ EN PAPEL: 450 − 59 = 391 μinst → −39.100 b → 140.900 b', w / 2, paperY + Math.min(36, valY - 6 - paperY) / 2);
      }

      PB.Px.drawPixelBtn(ctx, 18, valY, w - 36, 38, '✓ VALIDAR CONTROL RESIDUAL', 'mint', false, { fontSize: 10.5 });
      this.hit('btn:validate', 18, valY, w - 36, 38);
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

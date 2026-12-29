(function (root) {
  'use strict';
  const PB = (root.PulseBoard = root.PulseBoard || {});

  const EXPLORER_TYPES = ['lab_rev', 'lab_mic1', 'lab_hw_mp', 'lab_pack', 'lab_nano', 'lab_residual'];

  function easeIO(t) {
    const u = Math.max(0, Math.min(1, t));
    return u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
  }

  function fitLine(ctx, text, maxW) {
    const s = String(text || '');
    if (ctx.measureText(s).width <= maxW) return s;
    let out = s;
    while (out.length > 3 && ctx.measureText(out + '…').width > maxW) out = out.slice(0, -1);
    return out.trimEnd() + '…';
  }

  // Configuración de etapas (menú interactivo) de cada uno de los 6 sistemas tipo test
  const CONFIGS = {
    lab_rev: {
      exploreLbl: '🔬 1. EXPLORAR UC',
      quizLbl: '📝 2. TEST UC',
      tabs: ['1. Puntero (R1)', '2. Pines de la UC', '3. Traductor f(IR)'],
    },
    lab_mic1: {
      exploreLbl: '🔬 1. EXPLORAR MIC-1',
      quizLbl: '📝 2. TEST MIC-1',
      tabs: ['1. Reloj φ1..φ4', '2. Buses y PERC', '3. Horiz vs Vert'],
    },
    lab_hw_mp: {
      exploreLbl: '🔬 1. EXPLORAR UC',
      quizLbl: '📝 2. TEST PLA/ROM',
      tabs: ['1. Cableada PLA', '2. Microprog. ROM', '3. Flujo ODE'],
    },
    lab_pack: {
      exploreLbl: '🔬 1. EXPLORAR BITS',
      quizLbl: '📝 2. TEST CAMPOS',
      tabs: ['1. Regla +Ø', '2. Dos Grupos', '3. DEMUX Solapar'],
    },
    lab_nano: {
      exploreLbl: '🔬 1. EXPLORAR NANO',
      quizLbl: '📝 2. TEST NANO',
      tabs: ['1. Prensa μM→nM', '2. Puntero ⌈log₂U⌉', '3. μPC Implícito'],
    },
    lab_residual: {
      exploreLbl: '🔬 1. EXPLORAR RESID.',
      quizLbl: '📝 2. TEST RESIDUAL',
      tabs: ['1. 50×9 Repetidas', '2. Fusión con Reg. Residual'],
    },
  };

  function hasExplorer(m) {
    return !!(m && EXPLORER_TYPES.includes(m.type));
  }

  function getTabCount(type) {
    return CONFIGS[type] ? CONFIGS[type].tabs.length : 0;
  }

  // Barra conmutadora compartida (y = 56..80) tanto en modo Explorar como en modo Test
  function drawModeBar(ctx, w, app, engine) {
    const m = app.mission;
    const cfg = CONFIGS[m.type];
    if (!cfg) return;
    const expOn = !!app.lab.exploreMode;
    const bw = Math.floor((w - 34) / 2);
    PB.Px.drawPixelBtn(ctx, 14, 56, bw, 24, cfg.exploreLbl, expOn ? 'sky' : 'cream', expOn, { fontSize: 8.6, led: expOn });
    engine.hit('exp:mode:explore', 14, 56, bw, 24);
    PB.Px.drawPixelBtn(ctx, 20 + bw, 56, bw, 24, cfg.quizLbl, !expOn ? 'coral' : 'cream', !expOn, { fontSize: 8.6, led: !expOn });
    engine.hit('exp:mode:quiz', 20 + bw, 56, bw, 24);
  }

  // Monitor oscuro técnico de laboratorio para las animaciones
  function drawLabMonitor(ctx, x, y, w, h, header, col) {
    const Px = PB.Px;
    Px.drawPixelPanel(ctx, x, y, w, h, '#1d2f42', 3);
    ctx.strokeStyle = 'rgba(158, 240, 203, 0.08)';
    ctx.lineWidth = 1;
    for (let gx = x + 18; gx < x + w - 4; gx += 22) {
      ctx.beginPath(); ctx.moveTo(gx, y + 22); ctx.lineTo(gx, y + h - 4); ctx.stroke();
    }
    for (let gy = y + 26; gy < y + h - 4; gy += 22) {
      ctx.beginPath(); ctx.moveTo(x + 3, gy); ctx.lineTo(x + w - 3, gy); ctx.stroke();
    }
    ctx.fillStyle = '#152230';
    ctx.fillRect(x + 2, y + 2, w - 4, 20);
    ctx.fillStyle = col || '#fff176';
    ctx.font = '900 8.6px ui-monospace, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(fitLine(ctx, header, w - 16), x + w / 2, y + 12);
  }

  // ===== 1. EXPLORADOR 2.3: UNIDAD DE CONTROL (INDIRECTO, PINES UC, TRADUCTOR f(IR)) =====
  function drawRevExplorer(ctx, x, y, w, h, tab, sub, t, engine) {
    const Px = PB.Px;
    const cx = x + w / 2;
    const ctrlH = 34;
    const monH = h - ctrlH - 8;

    if (tab === 0) {
      // Etapa 1: Comparador animado LOAD (R1)->R2 vs STORE R2->(R1) vs MOV R1->R2
      const mode = sub % 3;
      const headers = [
        'LOAD (R1) → R2  (lee RAM[0x0200] = 0x0077)',
        'STORE R2 → (R1)  (escribe R2 dentro de RAM[R1])',
        'MOV R1 → R2  (copia directa sin tocar RAM)',
      ];
      drawLabMonitor(ctx, x, y, w, monH, headers[mode], mode === 0 ? '#9ef0cb' : '#fff176');

      const u = easeIO((t % 2.8) / 2.2);
      const topY = y + 32;
      const botY = y + monH - 44;
      const cw = 74;

      Px.drawPixelChip(ctx, x + 10, topY, cw, 34, 'R1', '0x0200', { active: true, small: true });
      const r2Val = mode === 0 ? (u > 0.72 ? '0x0077' : '0x0000') : mode === 1 ? '0x0055' : (u > 0.55 ? '0x0200' : '0x0000');
      Px.drawPixelChip(ctx, x + 10, botY, cw, 34, 'R2', r2Val, { active: u > 0.65 || mode === 1, small: true });

      const ramVal = mode === 1 && u > 0.68 ? '0x0055' : '0x0077';
      Px.drawPixelRam(ctx, cx - 36, y + Math.round(monH * 0.34), 72, 46, ramVal, mode < 2 && u > 0.3 && u < 0.68, mode < 2, false, t);

      Px.drawPixelChip(ctx, x + w - cw - 10, topY, cw, 34, 'MAR', mode < 2 ? '0x0200' : '—', { active: mode < 2 && u < 0.45, small: true });
      Px.drawPixelChip(ctx, x + w - cw - 10, botY, cw, 34, 'MDR', mode === 0 ? (u > 0.6 ? '0x0077' : '0x????') : mode === 1 ? '0x0055' : '—', { active: mode < 2 && u > 0.55, small: true });

      if (mode === 0) {
        if (u < 0.38) Px.drawGemWithHex(ctx, x + 84 + (u / 0.38) * (w - 168), topY + 17, '@0200', '#55aef7');
        else if (u < 0.68) Px.drawGemWithHex(ctx, cx + ((u - 0.38) / 0.3) * (w * 0.28), botY + 10, '0x0077', '#52d198');
        else Px.drawGemWithHex(ctx, x + w - 84 - ((u - 0.68) / 0.32) * (w - 168), botY + 17, '0x0077', '#ffbe0b');
      } else if (mode === 1) {
        if (u < 0.5) Px.drawGemWithHex(ctx, x + 84 + (u / 0.5) * (w - 168), botY + 17, '0x0055', '#ff6b6b');
        else Px.drawGemWithHex(ctx, x + w - 84 - ((u - 0.5) / 0.5) * (w * 0.28), y + monH * 0.45, 'Write', '#ff6b6b');
      } else {
        Px.drawGemWithHex(ctx, x + 46, topY + 34 + u * (botY - topY - 34), '0x0200', '#55aef7');
      }

      // 3 botones interactivos para comparar las 3 instrucciones
      const by = y + monH + 6;
      const bw3 = Math.floor((w - 10) / 3);
      [['LOAD (R1)→R2', 'mint'], ['STORE R2→(R1)', 'coral'], ['MOV R1→R2', 'sky']].forEach(([lbl, pal], i) => {
        const bx = x + i * (bw3 + 5);
        Px.drawPixelBtn(ctx, bx, by, bw3, ctrlH, lbl, mode === i ? pal : 'cream', mode === i, { fontSize: 7.8 });
        engine.hit(`exp:sub:${i}`, bx, by, bw3, ctrlH);
      });

      const caps = [
        ['(R1) SIGNIFICA RAM[R1]', 'R1 entrega la dirección a MAR, Read+WMFC lee RAM[0x0200] en MDR y pasa a R2 → LOAD (R1)→R2.'],
        ['STORE ESCRIBE EN RAM', 'En STORE el dato viaja AL REVÉS: sale de R2 hacia MDR y se usa Write (no Read) para guardarlo en RAM.'],
        ['MOV NO TOCA LA RAM', 'MOV copia 0x0200 directo de R1 a R2 por el bus interno: jamás usa MAR, MDR ni Read.'],
      ][mode];
      return { title: caps[0], text: caps[1], mood: 'happy' };
    }

    if (tab === 1) {
      // Etapa 2: Rayos X interactivos de los 6 pines de la UC
      const pins = [
        { k: 'IR', lbl: 'IR (opcode)', kind: 'in', title: '✓ IR ENTRA A LA UC', desc: 'IR envía el código de operación (opcode) a la UC para que sepa qué instrucción toca ejecutar.' },
        { k: 'FLAGS', lbl: 'Flags ALU', kind: 'in', title: '✓ FLAGS ENTRAN A LA UC', desc: 'Los indicadores Z, C... de la ALU entran a la UC para decidir saltos condicionales como BEQ.' },
        { k: 'CLK', lbl: 'Reloj CLK', kind: 'in', title: '✓ RELOJ CLK ENTRA A LA UC', desc: 'El pulso de reloj entra a la UC para avanzar sincronizadamente los pasos T1, T2, T3...' },
        { k: 'PC', lbl: 'PC', kind: 'out_dp', title: '✕ EL PC NO ENTRA A LA UC', desc: 'Trampa clásica de examen: el PC vive en el Camino de Datos apuntando a RAM, NO entra a la UC.' },
        { k: 'TRI', lbl: 'Triestado', kind: 'exit', title: '✕ TRIESTADO SALE DE LA UC', desc: 'Las señales *_out / *_in son SALIDAS que la UC dispara hacia los registros para abrir sus puertas.' },
        { k: 'ES', lbl: 'Puertos E/S', kind: 'ext', title: '✕ PUERTOS E/S SON EXTERNOS', desc: 'Los puertos de E/S están fuera de la CPU; no son entradas directas internas de la UC.' },
      ];
      const sel = sub % pins.length;
      const cur = pins[sel];
      const pinAreaH = 66;
      const mH = h - pinAreaH - 6;
      drawLabMonitor(ctx, x, y, w, mH, 'TOCA CADA SEÑAL ABAJO PARA VER SI ENTRA A LA UC', cur.kind === 'in' ? '#9ef0cb' : '#ff9e9e');

      // Caja UC central grande
      const uw = 88, uh = Math.min(92, mH - 46);
      const ux = cx - uw / 2, uy = y + 32;
      Px.drawPixelPanel(ctx, ux, uy, uw, uh, '#6c46bd', 3);
      ctx.fillStyle = '#fff'; ctx.font = '900 10px ui-monospace, Menlo, monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('UNIDAD', cx, uy + uh * 0.34);
      ctx.fillText('CONTROL', cx, uy + uh * 0.56);
      ctx.fillStyle = '#fff176'; ctx.font = 'bold 7.6px ui-monospace, Menlo, monospace';
      ctx.fillText('ENTRAN: 3', cx, uy + uh * 0.8);

      const u = (t * 0.85) % 1;
      // Izquierda: bloque señal seleccionada o las 3 entradas
      if (cur.kind === 'in') {
        Px.drawPixelPanel(ctx, x + 10, uy + 18, ux - x - 26, 36, '#52d198', 2);
        ctx.fillStyle = Px.INK; ctx.font = '900 8.8px ui-monospace, Menlo, monospace';
        ctx.fillText(cur.lbl, x + 10 + (ux - x - 26) / 2, uy + 36);
        ctx.fillStyle = '#52d198'; ctx.fillRect(ux - 16, uy + 34, 16, 4);
        Px.drawGemWithHex(ctx, x + 10 + (ux - x - 26) + u * 20, uy + 36, 'IN ✓', '#52d198');
      } else if (cur.kind === 'exit') {
        const rx = ux + uw + 18, rw = x + w - rx - 10;
        Px.drawPixelPanel(ctx, rx, uy + 18, rw, 36, '#ff6b6b', 2);
        ctx.fillStyle = '#fff'; ctx.font = '900 8.5px ui-monospace, Menlo, monospace';
        ctx.fillText('Registros', rx + rw / 2, uy + 36);
        ctx.fillStyle = '#ff6b6b'; ctx.fillRect(ux + uw, uy + 34, 18, 4);
        Px.drawGemWithHex(ctx, ux + uw + u * 22, uy + 36, 'SALE▶', '#ffbe0b');
      } else {
        const rx = ux + uw + 18, rw = x + w - rx - 10;
        Px.drawPixelPanel(ctx, rx, uy + 18, rw, 36, '#2b2238', 2);
        ctx.fillStyle = '#ff8a95'; ctx.font = '900 8.5px ui-monospace, Menlo, monospace';
        ctx.fillText(cur.lbl, rx + rw / 2, uy + 36);
        // Barrera roja X entre el bloque y la UC
        ctx.fillStyle = '#ff4757';
        ctx.fillRect(ux + uw + 7, uy + 8, 4, uh - 16);
        ctx.fillStyle = '#fff176'; ctx.font = '900 12px ui-monospace, Menlo, monospace';
        ctx.fillText('✕', ux + uw + 9, uy + 36);
      }

      // Menú 3×2 de los 6 pines interactivos
      const bw3 = Math.floor((w - 10) / 3);
      pins.forEach((p, i) => {
        const col = i % 3, row = Math.floor(i / 3);
        const bx = x + col * (bw3 + 5);
        const by = y + mH + 6 + row * 33;
        const on = sel === i;
        const pal = on ? (p.kind === 'in' ? 'mint' : 'coral') : 'cream';
        Px.drawPixelBtn(ctx, bx, by, bw3, 29, (p.kind === 'in' ? '✓ ' : '✕ ') + p.lbl, pal, on, { fontSize: 7.8 });
        engine.hit(`exp:sub:${i}`, bx, by, bw3, 29);
      });

      return { title: cur.title, text: cur.desc, mood: cur.kind === 'in' ? 'happy' : 'think' };
    }

    // Etapa 3: Simulador del Traductor f(IR) (ROM/PLA vs Contador)
    const ops = [
      { code: '0xA4', name: 'LOAD', addr: '0x28', row: 0 },
      { code: '0x31', name: 'ADD', addr: '0x10', row: 1 },
      { code: '0x8F', name: 'BEQ', addr: '0x44', row: 2 },
    ];
    const sel = sub % 3;
    const cur = ops[sel];
    drawLabMonitor(ctx, x, y, w, monH, 'TRADUCTOR f(IR): OPCODE → DIR. INICIAL EN ROM', '#9ef0cb');

    const topY = y + 32;
    Px.drawPixelChip(ctx, x + 10, topY + 14, 76, 38, 'IR', cur.code, { active: true, small: true });

    // Tabla ROM / PLA f(IR)
    const tx = cx - 22, tw = w - (tx - x) - 10, th = Math.min(96, monH - 68);
    Px.drawPixelPanel(ctx, tx, topY, tw, th, '#d2fae5', 2);
    ctx.fillStyle = Px.INK; ctx.font = '900 8.4px ui-monospace, Menlo, monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('MEMORIA ROM / PLA f(IR)', tx + tw / 2, topY + 12);
    ops.forEach((op, i) => {
      const ry = topY + 24 + i * 22;
      ctx.fillStyle = i === sel ? '#ffbe0b' : '#2b2238';
      ctx.fillRect(tx + 8, ry, tw - 16, 18);
      ctx.fillStyle = i === sel ? Px.INK : '#9ef0cb';
      ctx.font = '900 8.3px ui-monospace, Menlo, monospace';
      ctx.fillText(`${op.code} (${op.name}) ──▶ dir ${op.addr}`, tx + tw / 2, ry + 9);
    });
    ctx.strokeStyle = '#fff176'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(x + 86, topY + 33); ctx.lineTo(tx + 8, topY + 33 + sel * 22); ctx.stroke();

    // Nota visual abajo: por qué un Contador (+1) NO sirve
    const cntY = topY + th + 8;
    if (cntY + 26 < y + monH) {
      Px.drawPixelPanel(ctx, x + 10, cntY, w - 20, 24, '#ffd6dc', 1);
      ctx.fillStyle = '#c94444'; ctx.font = '900 8.2px ui-monospace, Menlo, monospace';
      ctx.fillText(`✕ Un Contador solo suma +1 (${Math.floor(t) % 9}→${(Math.floor(t) % 9) + 1}): ¡no puede traducir ${cur.code} → ${cur.addr}!`, cx, cntY + 12);
    }

    const by = y + monH + 6;
    const bw3 = Math.floor((w - 10) / 3);
    ops.forEach((op, i) => {
      const bx = x + i * (bw3 + 5);
      Px.drawPixelBtn(ctx, bx, by, bw3, ctrlH, `${op.name} (${op.code})`, sel === i ? 'sun' : 'cream', sel === i, { fontSize: 8.2 });
      engine.hit(`exp:sub:${i}`, bx, by, bw3, ctrlH);
    });

    return {
      title: `f(${cur.code}) → DIR. ${cur.addr} EN 1 SALTO`,
      text: 'Para traducir cualquier opcode de IR a la dirección inicial de su microprograma se usa una Memoria ROM o PLA.',
      mood: 'cool',
    };
  }

  // ===== 2. EXPLORADOR 3.2: TANENBAUM MIC-1 (φ1..φ4, PERC -35b, HORIZ/VERT) =====
  function drawMic1Explorer(ctx, x, y, w, h, tab, sub, t, engine) {
    const Px = PB.Px;
    const cx = x + w / 2;
    const ctrlH = 34;
    const monH = h - ctrlH - 8;

    if (tab === 0) {
      // Etapa 1: Arquitectura Mic-1 y sus 4 subciclos interactivos (AUTO o φ1..φ4)
      const auto = sub === 0;
      const ph = auto ? (Math.floor(t / 1.5) % 4) : ((sub - 1) % 4);
      const phases = [
        { k: 'φ1', name: '1. Fetch μinst', desc: 'ROM de Control → lee la microinstrucción actual', col: '#55aef7', tip: 'φ1 SIEMPRE es 1.º: antes de mover ningún dato, la UC lee de la ROM qué microinstrucción toca.' },
        { k: 'φ2', name: '2. Latches A/B', desc: '16 Registros → Buses A y B → Latches A y B', col: '#ff6b6b', tip: 'φ2 es 2.º: los registros vuelcan operandos por Buses A y B a los cerrojos (Latches A/B) ante la ALU.' },
        { k: 'φ3', name: '3. ALU+Desp+MAR', desc: 'Operan ALU + Desplazador (y se carga MAR)', col: '#ffbe0b', tip: 'φ3 es 3.º: con A y B estables, calculan la ALU y el Desplazador, y se carga MAR si toca RAM.' },
        { k: 'φ4', name: '4. Bus C + Next', desc: 'Bus C escribe reg/MBR y calcula sig. μPC', col: '#52d198', tip: 'φ4 es 4.º: el resultado vuelve por el Bus C al registro destino (o MBR) y se prepara el siguiente μPC.' },
      ];
      drawLabMonitor(ctx, x, y, w, monH, `MIC-1 DE TANENBAUM · SUBCICLO ACTIVO: ${phases[ph].k}`, phases[ph].col);

      // Corte vertical animado de los 4 niveles físicos de Mic-1
      const topY = y + 26;
      const avail = monH - 34;
      const rowH = Math.floor((avail - 18) / 4);
      phases.forEach((p, i) => {
        const ry = topY + i * (rowH + 6);
        const on = i === ph;
        Px.drawPixelPanel(ctx, x + 12, ry, w - 24, rowH, on ? p.col : '#25394d', on ? 2 : 1);
        ctx.fillStyle = on ? Px.INK : p.col;
        ctx.font = '900 9.2px ui-monospace, Menlo, monospace'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        ctx.fillText(`${p.k} · ${p.name}`, x + 20, ry + rowH * 0.36);
        ctx.fillStyle = on ? Px.INK : '#dce6ef';
        ctx.font = 'bold 8.2px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
        ctx.fillText(fitLine(ctx, p.desc, w - 48), x + 20, ry + rowH * 0.72);
        if (i < 3) {
          ctx.fillStyle = i === ph ? '#fff176' : '#5b7287';
          ctx.font = '900 9px ui-monospace, Menlo, monospace'; ctx.textAlign = 'center';
          ctx.fillText('▼', cx, ry + rowH + 3);
        }
      });

      // Selector interactivo [▶ AUTO] [φ1] [φ2] [φ3] [φ4]
      const by = y + monH + 6;
      const labels = ['▶ AUTO', 'φ1', 'φ2', 'φ3', 'φ4'];
      const bw5 = Math.floor((w - 16) / 5);
      labels.forEach((lbl, i) => {
        const bx = x + i * (bw5 + 4);
        const on = sub === i;
        const pal = on ? (i === 0 ? 'mint' : ['sky', 'coral', 'sun', 'mint'][i - 1]) : 'cream';
        Px.drawPixelBtn(ctx, bx, by, bw5, ctrlH, lbl, pal, on, { fontSize: 8.6 });
        engine.hit(`exp:sub:${i}`, bx, by, bw5, ctrlH);
      });

      return { title: `${phases[ph].k} · ${phases[ph].name.toUpperCase()}`, text: phases[ph].tip, mood: 'happy' };
    }

    if (tab === 1) {
      // Etapa 2: Compresor 48b -> 13b (-35b) + Interruptor PERC interactivo
      const mode = sub % 3; // 0: Sin codificar (48b), 1: Codificado PERC=1, 2: Codificado PERC=0 (Escudo)
      drawLabMonitor(ctx, x, y, w, monH, '16 REGISTROS (2⁴=16) × 3 BUSES · BIT PERC (−35b)', mode === 0 ? '#ff9e9e' : '#9ef0cb');

      // Comparativa superior 48b vs 13b
      const topY = y + 28;
      Px.drawPixelPanel(ctx, x + 12, topY, w - 24, 34, mode === 0 ? '#ff6b6b' : '#2a3e52', 2);
      ctx.fillStyle = mode === 0 ? '#fff' : '#dce6ef';
      ctx.font = '900 8.8px ui-monospace, Menlo, monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('SIN CODIFICAR: 16 (A) + 16 (B) + 16 (C) = 48 bits', cx, topY + 17);

      Px.drawPixelPanel(ctx, x + 12, topY + 42, w - 24, 38, mode > 0 ? '#52d198' : '#2a3e52', 2);
      ctx.fillStyle = mode > 0 ? Px.INK : '#dce6ef';
      ctx.fillText('CODIFICADO: A(4b) + B(4b) + C(4b + 1b PERC) = 13 b', cx, topY + 55);
      ctx.font = '900 8.5px ui-monospace, Menlo, monospace';
      ctx.fillText('AHORRO EXACTO = 48 − 13 = 35 BITS POR μINST', cx, topY + 70);

      // Simulador en vivo del interruptor PERC sobre Bus C
      const pY = topY + 90;
      const pH = Math.max(54, monH - 126);
      const percOn = mode !== 2;
      Px.drawPixelPanel(ctx, x + 12, pY, w - 24, pH, mode === 2 ? '#cce9ff' : '#fff0b3', 2);
      ctx.fillStyle = Px.INK; ctx.font = '900 9px ui-monospace, Menlo, monospace';
      ctx.fillText(mode === 0 ? '4 bits en Bus C SIEMPRE apuntan a 1 reg (0..15)' : percOn ? 'INTERRUPTOR PERC = 1 ✓ (Permite escribir)' : 'INTERRUPTOR PERC = 0 🛡 (Bloquea Bus C)', cx, pY + pH * 0.32);
      ctx.font = 'bold 8.4px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.fillText(fitLine(ctx, mode === 0 ? 'Sin PERC, si solo quieres comparar flags machacarías el registro 0000.' : percOn ? 'Bus C guarda el resultado en el registro elegido (0..15).' : '¡Ningún registro se sobrescribe! Solo se actualizan los flags N y Z.', w - 42), cx, pY + pH * 0.68);

      const by = y + monH + 6;
      const bw3 = Math.floor((w - 10) / 3);
      [['48b Sin codif.', 'coral'], ['PERC=1 (Escribe)', 'mint'], ['PERC=0 (Escudo)', 'sky']].forEach(([lbl, pal], i) => {
        const bx = x + i * (bw3 + 5);
        Px.drawPixelBtn(ctx, bx, by, bw3, ctrlH, lbl, mode === i ? pal : 'cream', mode === i, { fontSize: 7.8 });
        engine.hit(`exp:sub:${i}`, bx, by, bw3, ctrlH);
      });

      const caps = [
        ['16 REGS × 3 BUSES = 48 BITS', 'Sin codificar necesitas 1 cable por registro en cada bus (16+16+16 = 48). Codificando en binario bastan 4b por bus.'],
        ['BUS C USA 5 BITS (4b + PERC)', 'Bus A (4b) + Bus B (4b) + Bus C (4b + 1b PERC = 5b) = 13 bits totales → ahorra 48 − 13 = 35 bits.'],
        ['POR QUÉ EXISTE PERC', 'Con PERC=0 puedes usar la ALU para evaluar flags o escribir solo en MBR sin machacar ninguno de los 16 registros.'],
      ][mode];
      return { title: caps[0], text: caps[1], mood: 'cool' };
    }

    // Etapa 3: Horizontal (32b) vs Vertical (12b) + ASM vs Microcódigo
    const mode = sub % 2; // 0: Carrera Horizontal vs Vertical, 1: Capas ASM vs Microcódigo
    drawLabMonitor(ctx, x, y, w, monH, mode === 0 ? 'HORIZONTAL (32b) vs VERTICAL (12b)' : '2 NIVELES EN MIC-1: ASM vs MICROCÓDIGO', '#fff176');

    if (mode === 0) {
      const cw = Math.floor((w - 30) / 2);
      const tick = Math.floor(t / 1.3) % 2;
      Px.drawPixelPanel(ctx, x + 10, y + 30, cw, monH - 42, '#d2fae5', 2);
      ctx.fillStyle = Px.INK; ctx.font = '900 8.8px ui-monospace, Menlo, monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('HORIZONTAL (32b)', x + 10 + cw / 2, y + 46);
      ctx.font = 'bold 8px ui-monospace, Menlo, monospace';
      ctx.fillText('Poca codificación', x + 10 + cw / 2, y + 64);
      ctx.fillStyle = '#166544'; ctx.font = '900 8.6px ui-monospace, Menlo, monospace';
      ctx.fillText('1: pc:=pc+1; rd;', x + 10 + cw / 2, y + 96);
      ctx.fillText('⚡ 2 cosas en 1 ciclo', x + 10 + cw / 2, y + 118);

      const rx = x + 20 + cw;
      Px.drawPixelPanel(ctx, rx, y + 30, cw, monH - 42, '#fff0b3', 2);
      ctx.fillStyle = Px.INK; ctx.font = '900 8.8px ui-monospace, Menlo, monospace';
      ctx.fillText('VERTICAL (12b)', rx + cw / 2, y + 46);
      ctx.font = 'bold 8px ui-monospace, Menlo, monospace';
      ctx.fillText('Muy codificada', rx + cw / 2, y + 64);
      ctx.fillStyle = tick === 0 ? '#c94444' : '#6c5f77'; ctx.font = '900 8.6px ui-monospace, Menlo, monospace';
      ctx.fillText('Ciclo 1: rd;', rx + cw / 2, y + 92);
      ctx.fillStyle = tick === 1 ? '#c94444' : '#6c5f77';
      ctx.fillText('Ciclo 2: pc:=pc+1;', rx + cw / 2, y + 114);
      ctx.fillStyle = '#c94444'; ctx.font = 'bold 7.8px ui-monospace, Menlo, monospace';
      ctx.fillText('(Sin paralelismo)', rx + cw / 2, y + 134);
    } else {
      const boxH = Math.floor((monH - 54) / 2);
      Px.drawPixelPanel(ctx, x + 14, y + 30, w - 28, boxH, '#cce9ff', 2);
      ctx.fillStyle = '#2f7bc4'; ctx.font = '900 8.8px ui-monospace, Menlo, monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('CAPA 1 · ENSAMBLADOR / ISA (En RAM)', cx, y + 30 + boxH * 0.22);
      ctx.fillStyle = Px.INK; ctx.font = '900 10.2px ui-monospace, Menlo, monospace';
      ctx.fillText('LODD   ·   ADDD   ·   STOD', cx, y + 30 + boxH * 0.52);
      ctx.fillStyle = '#3a2e4a'; ctx.font = 'bold 7.9px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.fillText(fitLine(ctx, 'LODD (cargar RAM) · ADDD (sumar RAM) · STOD (guardar RAM)', w - 42), cx, y + 30 + boxH * 0.80);

      const y2 = y + 40 + boxH;
      Px.drawPixelPanel(ctx, x + 14, y2, w - 28, boxH, '#d2fae5', 2);
      ctx.fillStyle = '#166544'; ctx.font = '900 8.8px ui-monospace, Menlo, monospace';
      ctx.fillText('CAPA 2 · MICROCÓDIGO INTERNO (En ROM UC)', cx, y2 + boxH * 0.22);
      ctx.fillStyle = Px.INK; ctx.font = '900 9.4px ui-monospace, Menlo, monospace';
      ctx.fillText('band(ir, amask)   ·   inv(a)', cx, y2 + boxH * 0.52);
      ctx.fillStyle = '#15593c'; ctx.font = 'bold 7.9px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.fillText(fitLine(ctx, 'band() (AND máscara de bits) · inv() (invertir bits NOT)', w - 42), cx, y2 + boxH * 0.80);
    }

    const by = y + monH + 6;
    const bw2 = Math.floor((w - 6) / 2);
    Px.drawPixelBtn(ctx, x, by, bw2, ctrlH, '⚡ Horiz 32b vs Vert 12b', mode === 0 ? 'sun' : 'cream', mode === 0, { fontSize: 8.4 });
    engine.hit('exp:sub:0', x, by, bw2, ctrlH);
    Px.drawPixelBtn(ctx, x + bw2 + 6, by, bw2, ctrlH, '🔍 ASM vs Microcódigo', mode === 1 ? 'sky' : 'cream', mode === 1, { fontSize: 8.4 });
    engine.hit('exp:sub:1', x + bw2 + 6, by, bw2, ctrlH);

    return mode === 0
      ? { title: 'FALTA DE PARALELISMO EN VERTICAL', text: 'Al comprimir de 32b a 12b solo cabe 1 orden por línea: por eso Vertical parte "pc:=pc+1; rd;" en 2 ciclos.', mood: 'happy' }
      : { title: 'NO CONFUNDAS ASM CON MICROCÓDIGO', text: 'En Mic-1, LODD/ADDD/STOD son instrucciones ensamblador (programa); band()/inv() son microórdenes internas de la UC.', mood: 'cool' };
  }

  // ===== 3. EXPLORADOR 4.1: UC CABLEADA (PLA / ODE) vs MICROPROGRAMADA (ROM) =====
  function drawHwMpExplorer(ctx, x, y, w, h, tab, sub, t, engine) {
    const Px = PB.Px;
    const cx = x + w / 2;
    const ctrlH = 34;
    const monH = h - ctrlH - 8;

    if (tab === 0) {
      const changed = sub % 2 === 1;
      drawLabMonitor(ctx, x, y, w, monH, 'UC CABLEADA (HARDWIRED · MATRIZ PLA)', changed ? '#ff9e9e' : '#fff176');
      Px.drawPixelPanel(ctx, x + 22, y + 32, w - 44, monH - 52, changed ? '#ffd6dc' : '#fff0b3', 2);
      for (let r = 0; r < 4; r++) {
        ctx.fillStyle = '#8f582c'; ctx.fillRect(x + 36, y + 48 + r * 24, w - 72, 2);
        for (let c = 0; c < 5; c++) {
          const burnt = changed && ((r + c) % 2 === 0);
          Px.drawSprite(ctx, burnt ? 'fuse_burnt' : 'fuse_ok', x + 42 + c * Math.floor((w - 104) / 4), y + 44 + r * 24, 2);
        }
      }
      if (changed) Px.drawLightning(ctx, cx - 30, y + 44, cx + 30, y + 128);
      const by = y + monH + 6;
      Px.drawPixelBtn(ctx, x, by, w, ctrlH, changed ? '↺ RESTAURAR CIRCUITO PLA' : '⚡ PROBAR CAMBIO DE INSTRUCCIÓN EN PLA', changed ? 'coral' : 'sun', changed, { fontSize: 9.2 });
      engine.hit(`exp:sub:${changed ? 0 : 1}`, x, by, w, ctrlH);
      return {
        title: changed ? 'RÍGIDA ANTE CAMBIOS' : 'MÁXIMA VELOCIDAD (IDEAL RISC)',
        text: changed ? 'En una UC cableada los fusibles van soldados: cambiar instrucciones obliga a rediseñar el circuito.' : 'Al ser puertas lógicas directas (FSM + PLA) sin leer memoria ROM, es la opción más rápida para RISC.',
        mood: changed ? 'shock' : 'happy',
      };
    }

    if (tab === 1) {
      const patched = sub % 2 === 1;
      drawLabMonitor(ctx, x, y, w, monH, 'UC MICROPROGRAMADA (MEMORIA ROM)', '#9ef0cb');
      Px.drawPixelPanel(ctx, x + 24, y + 32, w - 48, monH - 52, '#d2fae5', 2);
      for (let r = 0; r < 5; r++) {
        const ed = patched && r === 2;
        const ry = y + 44 + r * 20;
        ctx.fillStyle = ed ? '#ffbe0b' : '#2b2238';
        ctx.fillRect(x + 40, ry, w - 80, 15);
        ctx.fillStyle = ed ? Px.INK : '#9ef0cb';
        ctx.font = '900 8.5px ui-monospace, Menlo, monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(ed ? 'fila 2: 11010110 (¡PARCHEADA EN ROM ✓!)' : `fila ${r}: 01001101 (señales ciclo T${r + 1})`, cx, ry + 7.5);
      }
      const by = y + monH + 6;
      Px.drawPixelBtn(ctx, x, by, w, ctrlH, patched ? '✓ INSTRUCCIÓN ACTUALIZADA EN ROM' : '✏️ SIMULAR PARCHE / AMPLIACIÓN CISC', patched ? 'mint' : 'sky', patched, { fontSize: 9.2 });
      engine.hit(`exp:sub:${patched ? 0 : 1}`, x, by, w, ctrlH);
      return {
        title: 'FLEXIBLE Y FÁCIL DE AMPLIAR (IDEAL CISC)',
        text: 'Es algo más lenta que la cableada por leer la ROM cada ciclo, pero permite parches y repertorios CISC complejos.',
        mood: 'cool',
      };
    }

    // Etapa 3: Los 5 pasos interactivos del método ODE (p.29)
    const step = sub % 5;
    const ode = [
      ['1. FSM', 'Máquina de Estados Finitos', 'Se dibuja el grafo de estados (Fetch, Exec...) y transiciones de la CPU.'],
      ['2. Lenguaje', 'Descripción formal (RTL)', 'Se escribe qué microoperaciones se activan en cada estado de la FSM.'],
      ['3. Tabla', 'Tabla de Verdad Mealy/Moore', 'Se convierte cada transición y señal de salida en filas de 0s y 1s.'],
      ['4. Minimizar', 'Simplificación lógica', 'Se minimizan las ecuaciones booleanas para gastar las menos puertas posibles.'],
      ['5. PLA', 'Matriz de fusibles PLA', 'Se fabrica la UC CABLEADA grabando la matriz AND/OR de la PLA (sin ROM).'],
    ];
    drawLabMonitor(ctx, x, y, w, monH, `MÉTODO ODE (DISEÑO UC CABLEADA · PASO ${step + 1}/5)`, '#fff176');

    const topY = y + 30;
    const rowH = Math.floor((monH - 42) / 5);
    ode.forEach(([k, name], i) => {
      const ry = topY + i * rowH;
      const on = i === step;
      Px.drawPixelPanel(ctx, x + 14, ry, w - 28, rowH - 4, on ? '#ffbe0b' : i < step ? '#295747' : '#25394d', on ? 2 : 1);
      ctx.fillStyle = on ? Px.INK : '#fff8e7';
      ctx.font = '900 8.8px ui-monospace, Menlo, monospace'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillText(`${on ? '▸ ' : i < step ? '✓ ' : '  '}${k}  →  ${name}`, x + 22, ry + (rowH - 4) / 2);
    });

    const by = y + monH + 6;
    const bw5 = Math.floor((w - 16) / 5);
    ['1.FSM', '2.Leng', '3.Tabl', '4.Min', '5.PLA'].forEach((lbl, i) => {
      const bx = x + i * (bw5 + 4);
      Px.drawPixelBtn(ctx, bx, by, bw5, ctrlH, lbl, step === i ? 'coral' : 'cream', step === i, { fontSize: 8.2 });
      engine.hit(`exp:sub:${i}`, bx, by, bw5, ctrlH);
    });

    return { title: `ODE PASO ${step + 1}: ${ode[step][1].toUpperCase()}`, text: ode[step][2], mood: 'happy' };
  }

  // ===== 4. EXPLORADOR 4.2: CAMPOS ROM (+Ø, 2 GRUPOS, SOLAPAMIENTO DEMUX) =====
  function drawPackExplorer(ctx, x, y, w, h, tab, sub, t, engine) {
    const Px = PB.Px;
    const cx = x + w / 2;
    const ctrlH = 34;
    const monH = h - ctrlH - 8;

    if (tab === 0) {
      const is16 = sub % 2 === 1;
      const k = is16 ? 16 : 15;
      const totalSt = k + 1;
      drawLabMonitor(ctx, x, y, w, monH, `REGLA +Ø: ${k} SEÑALES + REPOSO Ø = ${totalSt} ESTADOS`, is16 ? '#ff9e9e' : '#9ef0cb');

      // Cuadrícula 4×4 (16 casillas de 4 bits) + casilla 17 desbordada
      const cellW = Math.floor((w - 44) / 4);
      const cellH = Math.min(26, Math.floor((monH - 72) / 4));
      for (let i = 0; i < 16; i++) {
        const col = i % 4, row = Math.floor(i / 4);
        const gx = x + 16 + col * (cellW + 4);
        const gy = y + 28 + row * (cellH + 3);
        const isZeroSlot = !is16 && i === 15;
        Px.drawPixelPanel(ctx, gx, gy, cellW, cellH, isZeroSlot ? '#52d198' : '#ffbe0b', 1);
        ctx.fillStyle = Px.INK; ctx.font = '900 8px ui-monospace, Menlo, monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(isZeroSlot ? 'Ø (0000)' : `S${i + 1}`, gx + cellW / 2, gy + cellH / 2);
      }
      const ovY = y + 28 + 4 * (cellH + 3) + 4;
      Px.drawPixelPanel(ctx, x + 16, ovY, w - 32, 26, is16 ? '#ff4757' : '#d2fae5', 2);
      ctx.fillStyle = is16 ? '#fff' : '#166544'; ctx.font = '900 8.5px ui-monospace, Menlo, monospace';
      ctx.fillText(is16 ? '⚡ DESBORDE #17: Ø NO CABE EN 4b → ¡EXIGE 5 BITS!' : '✓ 15 señales + Ø = 16 = 2⁴ → ¡CABEN JUSTO EN 4 BITS!', cx, ovY + 13);

      const by = y + monH + 6;
      const bw2 = Math.floor((w - 6) / 2);
      Px.drawPixelBtn(ctx, x, by, bw2, ctrlH, 'Probar 15 + Ø (4b ✓)', !is16 ? 'mint' : 'cream', !is16, { fontSize: 8.8 });
      engine.hit('exp:sub:0', x, by, bw2, ctrlH);
      Px.drawPixelBtn(ctx, x + bw2 + 6, by, bw2, ctrlH, 'Probar 16 + Ø (5b!)', is16 ? 'coral' : 'cream', is16, { fontSize: 8.8 });
      engine.hit('exp:sub:1', x + bw2 + 6, by, bw2, ctrlH);

      return {
        title: is16 ? '16 + Ø = 17 → 5 BITS (EX. 2018)' : '15 + Ø = 16 → 4 BITS (EX. 2022)',
        text: 'Siempre suma +1 por el estado Ø ("ninguna activa"): usa el menor b tal que 2^b ≥ k + 1.',
        mood: is16 ? 'think' : 'happy',
      };
    }

    if (tab === 1) {
      drawLabMonitor(ctx, x, y, w, monH, 'EX. 2023: 14 SEÑALES EN 2 GRUPOS INDEPENDIENTES', '#9ef0cb');
      const bw = Math.floor((w - 30) / 2);
      const act1 = (Math.floor(t * 1.8) % 7) + 1;
      const act2 = (Math.floor(t * 1.4) % 7) + 8;
      Px.drawPixelPanel(ctx, x + 10, y + 32, bw, monH - 72, '#cce9ff', 2);
      ctx.fillStyle = Px.INK; ctx.font = '900 8.8px ui-monospace, Menlo, monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('SUBCAMPO 1 [1..7]', x + 10 + bw / 2, y + 48);
      ctx.fillText('7 señales + Ø = 8', x + 10 + bw / 2, y + 70);
      ctx.fillStyle = '#2f7bc4'; ctx.font = '900 11px ui-monospace, Menlo, monospace';
      ctx.fillText('2³ = 8 → 3 bits', x + 10 + bw / 2, y + 96);
      ctx.fillStyle = '#166544'; ctx.font = 'bold 8.5px ui-monospace, Menlo, monospace';
      ctx.fillText(`Activa: S${act1}`, x + 10 + bw / 2, y + 118);

      const rx = x + 20 + bw;
      Px.drawPixelPanel(ctx, rx, y + 32, bw, monH - 72, '#fff0b3', 2);
      ctx.fillStyle = Px.INK; ctx.font = '900 8.8px ui-monospace, Menlo, monospace';
      ctx.fillText('SUBCAMPO 2 [8..14]', rx + bw / 2, y + 48);
      ctx.fillText('7 señales + Ø = 8', rx + bw / 2, y + 70);
      ctx.fillStyle = '#c94444'; ctx.font = '900 11px ui-monospace, Menlo, monospace';
      ctx.fillText('2³ = 8 → 3 bits', rx + bw / 2, y + 96);
      ctx.fillStyle = '#166544'; ctx.font = 'bold 8.5px ui-monospace, Menlo, monospace';
      ctx.fillText(`Activa: S${act2}`, rx + bw / 2, y + 118);

      Px.drawPixelPanel(ctx, x + 10, y + monH - 34, w - 20, 26, '#52d198', 2);
      ctx.fillStyle = Px.INK; ctx.font = '900 9px ui-monospace, Menlo, monospace';
      ctx.fillText('TOTAL EXACTO = 3 + 3 = 6 BITS (¡0 códigos libres!)', cx, y + monH - 21);

      const by = y + monH + 6;
      Px.drawPixelBtn(ctx, x, by, w, ctrlH, 'SIGUIENTE: SOLAPAMIENTO CON DEMUX ▶', 'sky', false, { fontSize: 9.2 });
      engine.hit('exp:tab:2', x, by, w, ctrlH);
      return {
        title: 'DOS GRUPOS SIMULTÁNEOS = DOS SUBCAMPOS',
        text: 'Como puede activarse 1 de [1..7] y a la vez 1 de [8..14], cada grupo lleva su propio subcampo de 3 bits (3+3=6b).',
        mood: 'happy',
      };
    }

    // Etapa 3: Solapamiento con DEMUX (5b + 1b = 6b) + Horizontal + Anti-trampa
    const sel = sub % 2;
    drawLabMonitor(ctx, x, y, w, monH, 'SOLAPAMIENTO DEMUX: 5b + 1b SEL = 6 BITS (AHORRA 4b)', '#fff176');

    Px.drawPixelPanel(ctx, x + 10, y + 48, 102, 46, '#fff0b3', 2);
    ctx.fillStyle = Px.INK; ctx.font = '900 8.5px ui-monospace, Menlo, monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(`SEL=${sel} (1b)`, x + 61, y + 62);
    ctx.fillText('+ DATOS (5b)', x + 61, y + 80);

    Px.drawPixelPanel(ctx, cx - 24, y + 48, 48, 46, '#55aef7', 2);
    ctx.fillStyle = '#fff'; ctx.fillText('DEMUX', cx, y + 71);

    const dx = x + w - 102;
    Px.drawPixelPanel(ctx, dx, y + 28, 92, 34, sel === 0 ? '#52d198' : '#2b2238', 2);
    ctx.fillStyle = sel === 0 ? Px.INK : '#9fb2c4'; ctx.fillText('CAMPO 1 (5b)', dx + 46, y + 45);
    Px.drawPixelPanel(ctx, dx, y + 78, 92, 34, sel === 1 ? '#52d198' : '#2b2238', 2);
    ctx.fillStyle = sel === 1 ? Px.INK : '#9fb2c4'; ctx.fillText('CAMPO 2 (5b)', dx + 46, y + 95);

    ctx.strokeStyle = '#fff176'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(cx + 24, y + 71); ctx.lineTo(dx, sel === 0 ? y + 45 : y + 95); ctx.stroke();

    Px.drawPixelPanel(ctx, x + 10, y + monH - 36, w - 20, 28, '#ffd6dc', 1);
    ctx.fillStyle = '#c94444'; ctx.font = '900 8px ui-monospace, Menlo, monospace';
    ctx.fillText('HORIZ = Poca codificación · ⚠️ "Virtualización" NO EXISTE', cx, y + monH - 22);

    const by = y + monH + 6;
    const bw2 = Math.floor((w - 6) / 2);
    Px.drawPixelBtn(ctx, x, by, bw2, ctrlH, 'DEMUX SEL = 0 (Campo 1)', sel === 0 ? 'mint' : 'cream', sel === 0, { fontSize: 8.4 });
    engine.hit('exp:sub:0', x, by, bw2, ctrlH);
    Px.drawPixelBtn(ctx, x + bw2 + 6, by, bw2, ctrlH, 'DEMUX SEL = 1 (Campo 2)', sel === 1 ? 'mint' : 'cream', sel === 1, { fontSize: 8.4 });
    engine.hit('exp:sub:1', x + bw2 + 6, by, bw2, ctrlH);

    return {
      title: '10 BITS → 6 BITS CON 1 DEMUX',
      text: 'Dos campos de 5 bits que nunca se usan a la vez comparten 5 cables + 1 bit selector DEMUX = 6b (ahorras 4b).',
      mood: 'cool',
    };
  }

  // ===== 5. EXPLORADOR 5.1: NANOPROGRAMACIÓN (2 NIVELES μM→nM, ⌈log₂U⌉, μPC IMPLÍCITO) =====
  function drawNanoExplorer(ctx, x, y, w, h, tab, sub, t, engine) {
    const Px = PB.Px;
    const cx = x + w / 2;
    const ctrlH = 34;
    const monH = h - ctrlH - 8;

    if (tab === 0) {
      const twoLvl = sub % 2 === 1;
      drawLabMonitor(ctx, x, y, w, monH, twoLvl ? '2 NIVELES: μM (PUNTEROS) → nM (DICCIONARIO)' : '1 NIVEL: ROM GIGANTE LLENA DE REPETICIONES', twoLvl ? '#9ef0cb' : '#ff9e9e');

      if (!twoLvl) {
        const cols = ['#ff6b6b', '#ffbe0b', '#52d198', '#ff6b6b', '#52d198', '#ffbe0b'];
        cols.forEach((c, i) => {
          const ry = y + 30 + i * 19;
          ctx.fillStyle = c; ctx.fillRect(x + 26, ry, w - 52, 13);
          ctx.fillStyle = Px.INK; ctx.font = '900 8px ui-monospace, Menlo, monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(`100 bits anchos (¡fila repetida!)`, cx, ry + 6.5);
        });
        ctx.fillStyle = '#fff176'; ctx.font = '900 9px ui-monospace, Menlo, monospace';
        ctx.fillText('Ex. 2024: 1800 × 100 b = 180 000 bits', cx, y + monH - 14);
      } else {
        const act = Math.floor(t * 2) % 4;
        const map = [0, 1, 0, 2];
        Px.drawPixelPanel(ctx, x + 12, y + 30, 110, monH - 44, '#cce9ff', 2);
        ctx.fillStyle = Px.INK; ctx.font = '900 8.3px ui-monospace, Menlo, monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('μM (1800×9b)', x + 67, y + 42);
        for (let i = 0; i < 4; i++) {
          ctx.fillStyle = i === act ? '#ffbe0b' : '#2b2238';
          ctx.fillRect(x + 20, y + 54 + i * 20, 94, 15);
          ctx.fillStyle = i === act ? Px.INK : '#9ef0cb';
          ctx.fillText(`ptr → #${map[i]} (9b)`, x + 67, y + 61.5 + i * 20);
        }
        const rx = x + w - 134;
        Px.drawPixelPanel(ctx, rx, y + 36, 122, monH - 56, '#fff0b3', 2);
        ctx.fillStyle = Px.INK; ctx.fillText('nM (300×100b)', rx + 61, y + 48);
        ['#ff6b6b', '#52d198', '#9b72f2'].forEach((c, i) => {
          ctx.fillStyle = c; ctx.fillRect(rx + 10, y + 62 + i * 22, 102, 15);
          if (i === map[act]) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.strokeRect(rx + 9, y + 61 + i * 22, 104, 17); }
        });
        ctx.strokeStyle = '#fff176'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(x + 122, y + 61 + act * 20); ctx.lineTo(rx, y + 69 + map[act] * 22); ctx.stroke();
      }

      const by = y + monH + 6;
      const bw2 = Math.floor((w - 6) / 2);
      Px.drawPixelBtn(ctx, x, by, bw2, ctrlH, 'Ver 1 Nivel (180k b)', !twoLvl ? 'coral' : 'cream', !twoLvl, { fontSize: 8.6 });
      engine.hit('exp:sub:0', x, by, bw2, ctrlH);
      Px.drawPixelBtn(ctx, x + bw2 + 6, by, bw2, ctrlH, 'Comprimir 2N (46.2k b)', twoLvl ? 'mint' : 'cream', twoLvl, { fontSize: 8.6 });
      engine.hit('exp:sub:1', x + bw2 + 6, by, bw2, ctrlH);

      return {
        title: twoLvl ? '¡AHORRO DE 133 800 BITS!' : 'POR QUÉ EXISTE LA NANOPROGRAMACIÓN',
        text: twoLvl ? 'nM guarda solo las U palabras únicas (U×W) y μM guarda N punteros cortos (N×p): 16.2k + 30k = 46.2k b.' : 'Si las mismas palabras de 100 bits se repiten cientos de veces, guárdalas 1 vez en un diccionario nM.',
        mood: twoLvl ? 'cool' : 'think',
      };
    }

    if (tab === 1) {
      const pOpts = [8, 9, 10];
      const p = pOpts[sub % 3];
      const cap = 1 << p;
      const okBoth = cap >= 300;
      const opt9 = p === 9;
      drawLabMonitor(ctx, x, y, w, monH, `MEDIDOR PUNTERO: p = ${p} bits → 2^${p} = ${cap} filas`, opt9 ? '#9ef0cb' : okBoth ? '#fff176' : '#ff9e9e');

      // 2 medidores: M68k (U=280) y Ex. 2024 (U=300)
      [['Motorola 68000 (U = 280 únicas)', 280, y + 34], ['Examen 23/01/2024 (U = 300 únicas)', 300, y + 98]].forEach(([lbl, U, ry]) => {
        const fits = cap >= U;
        Px.drawPixelPanel(ctx, x + 14, ry, w - 28, 52, fits ? '#d2fae5' : '#ffd6dc', 2);
        ctx.fillStyle = Px.INK; ctx.font = '900 8.8px ui-monospace, Menlo, monospace'; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
        ctx.fillText(lbl, x + 22, ry + 7);
        const barW = w - 48;
        ctx.fillStyle = Px.INK; ctx.fillRect(x + 22, ry + 24, barW, 18);
        const fill = Math.min(1, cap / U);
        ctx.fillStyle = fits ? (opt9 ? '#52d198' : '#ffbe0b') : '#ff4757';
        ctx.fillRect(x + 24, ry + 26, Math.round((barW - 4) * fill), 14);
        ctx.fillStyle = fits ? Px.INK : '#fff'; ctx.textAlign = 'center'; ctx.font = '900 8.5px ui-monospace, Menlo, monospace';
        ctx.fillText(fits ? (opt9 ? `✓ CABE EXACTO (${cap} ≥ ${U})` : `CABE PERO SOBRA (${cap})`) : `✕ FALTAN ${U - cap} FILAS`, cx, ry + 28);
      });

      const by = y + monH + 6;
      const bw3 = Math.floor((w - 10) / 3);
      [[8, '8b (256)'], [9, '9b (512 ✓)'], [10, '10b (1024)']].forEach(([val, lbl], i) => {
        const bx = x + i * (bw3 + 5);
        Px.drawPixelBtn(ctx, bx, by, bw3, ctrlH, lbl, p === val ? (val === 9 ? 'mint' : val === 8 ? 'coral' : 'sun') : 'cream', p === val, { fontSize: 8.5 });
        engine.hit(`exp:sub:${i}`, bx, by, bw3, ctrlH);
      });

      return {
        title: opt9 ? '9 BITS ES EL ÓPTIMO EXACTO' : p === 8 ? '8 BITS (256) SE QUEDA CORTO' : '10 BITS DESPERDICIA MEMORIA',
        text: 'Fórmula: p = ⌈log₂(U)⌉. Como 2⁸=256 < 280/300 ≤ 512=2⁹, tanto M68k como Ex. 2024 necesitan exactamente 9 bits.',
        mood: opt9 ? 'cool' : 'think',
      };
    }

    // Etapa 3: μPC implícito vs saltos explícitos + trampa Nano-PC
    const impl = sub % 2 === 1;
    drawLabMonitor(ctx, x, y, w, monH, impl ? '✓ μPC IMPLÍCITO (SIN SALTOS EN nM)' : '✕ SALTOS EXPLÍCITOS DENTRO DE nM', impl ? '#9ef0cb' : '#ff9e9e');

    Px.drawPixelPanel(ctx, x + 14, y + 32, w - 28, 66, impl ? '#d2fae5' : '#ffd6dc', 2);
    ctx.fillStyle = Px.INK; ctx.font = '900 8.6px ui-monospace, Menlo, monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (!impl) {
      ctx.fillText('Fila 10: [ALU +] [ir a 11]', cx, y + 50);
      ctx.fillText('Fila 84: [ALU +] [ir a 85]', cx, y + 68);
      ctx.fillStyle = '#c94444'; ctx.fillText('✕ ¡Son distintas! NO se pueden compartir en nM', cx, y + 86);
    } else {
      ctx.fillText('nM guarda SOLO señales: [ALU +]', cx, y + 50);
      ctx.fillText('El contador μPC (+1) avanza fuera de nM', cx, y + 68);
      ctx.fillStyle = '#166544'; ctx.fillText('✓ ¡Fila 10 y 84 comparten la MISMA palabra!', cx, y + 86);
    }

    Px.drawPixelPanel(ctx, x + 14, y + 108, w - 28, 34, '#fff0b3', 2);
    ctx.fillStyle = '#c94444'; ctx.font = '900 8.5px ui-monospace, Menlo, monospace';
    ctx.fillText('⚠️ TRAMPA EX. 2024: EXISTE μPC, ¡"NANO-PC" NO EXISTE!', cx, y + 125);

    const by = y + monH + 6;
    const bw2 = Math.floor((w - 6) / 2);
    Px.drawPixelBtn(ctx, x, by, bw2, ctrlH, '✕ Saltos en nM', !impl ? 'coral' : 'cream', !impl, { fontSize: 8.8 });
    engine.hit('exp:sub:0', x, by, bw2, ctrlH);
    Px.drawPixelBtn(ctx, x + bw2 + 6, by, bw2, ctrlH, '✓ μPC Implícito', impl ? 'mint' : 'cream', impl, { fontSize: 8.8 });
    engine.hit('exp:sub:1', x + bw2 + 6, by, bw2, ctrlH);

    return {
      title: 'POR QUÉ SE USA μPC IMPLÍCITO',
      text: 'Para que muchas microinstrucciones sean idénticas y compartan entrada en nM, no guardes direcciones de salto dentro de nM.',
      mood: impl ? 'happy' : 'think',
    };
  }

  // ===== 6. EXPLORADOR 5.2: CONTROL RESIDUAL (450 -> 59) =====
  function drawResidualExplorer(ctx, x, y, w, h, tab, sub, t, engine) {
    const Px = PB.Px;
    const cx = x + w / 2;
    const ctrlH = 34;
    const monH = h - ctrlH - 8;

    if (tab === 0) {
      drawLabMonitor(ctx, x, y, w, monH, 'ANTES: 50 MICROPROGRAMAS × 9 LÍNEAS = 450 μINST', '#ff9e9e');
      const cols = 8;
      const cw = Math.floor((w - 36) / cols);
      for (let c = 0; c < cols; c++) {
        const bx = x + 18 + c * cw;
        for (let r = 0; r < 9; r++) {
          const isOp = r === 4;
          ctx.fillStyle = isOp ? ['#ff6b6b', '#ffbe0b', '#55aef7', '#9b72f2'][c % 4] : '#fff8e7';
          ctx.fillRect(bx, y + 28 + r * 12, cw - 4, 8);
        }
      }
      Px.drawPixelPanel(ctx, x + 14, y + monH - 34, w - 28, 26, '#fff0b3', 1);
      ctx.fillStyle = '#c94444'; ctx.font = '900 8.5px ui-monospace, Menlo, monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('¡Filas 1..4 y 6..9 son IDÉNTICAS! Solo cambia fila 5 (op ALU)', cx, y + monH - 21);

      const by = y + monH + 6;
      Px.drawPixelBtn(ctx, x, by, w, ctrlH, 'VER CÓMO SE FUNDEN CON CONTROL RESIDUAL ▶', 'mint', false, { fontSize: 9 });
      engine.hit('exp:tab:1', x, by, w, ctrlH);
      return {
        title: '50 COPIAS CASI CLÓNICAS (450 LÍNEAS)',
        text: 'En el examen 2024a hay 50 instrucciones de 9 líneas que solo se diferencian en la operación de la ALU de la línea 5.',
        mood: 'think',
      };
    }

    // Etapa 2: Simulador interactivo de llamadas (+, −, ⊕) usando 1 μSubrutina + Reg. Residual
    const ops = [
      { lbl: 'Llamar ADD (+)', op: 'ALU: +', col: '#52d198' },
      { lbl: 'Llamar SUB (−)', op: 'ALU: −', col: '#ffbe0b' },
      { lbl: 'Llamar XOR (⊕)', op: 'ALU: ⊕', col: '#55aef7' },
    ];
    const sel = sub % 3;
    const cur = ops[sel];
    drawLabMonitor(ctx, x, y, w, monH, 'FUSIÓN: 1 μSUBRUTINA (9) + 50 LLAMADAS = 59 μINST', '#9ef0cb');

    // Izquierda: 1 μSubrutina compartida de 9 líneas
    const sw = Math.floor((w - 34) / 2);
    Px.drawPixelPanel(ctx, x + 10, y + 28, sw, monH - 42, '#d2fae5', 2);
    ctx.fillStyle = Px.INK; ctx.font = '900 8.3px ui-monospace, Menlo, monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('1 μSUBRUTINA (9 lín)', x + 10 + sw / 2, y + 40);
    const activeRow = Math.floor(t * 3) % 9;
    for (let r = 0; r < 9; r++) {
      const ry = y + 50 + r * 11;
      ctx.fillStyle = r === 4 ? cur.col : r === activeRow ? '#ffbe0b' : '#2a9d6f';
      ctx.fillRect(x + 20, ry, sw - 20, 7);
    }

    // Derecha: Registro Residual + 50 llamadas
    const rx = x + 22 + sw;
    Px.drawPixelPanel(ctx, rx, y + 28, sw, 48, cur.col, 2);
    ctx.fillStyle = Px.INK; ctx.font = '900 8.2px ui-monospace, Menlo, monospace';
    ctx.fillText('REG. CTRL RESIDUAL', rx + sw / 2, y + 42);
    ctx.font = '900 10px ui-monospace, Menlo, monospace';
    ctx.fillText(cur.op, rx + sw / 2, y + 60);

    Px.drawPixelPanel(ctx, rx, y + 84, sw, monH - 98, '#cce9ff', 2);
    ctx.fillStyle = Px.INK; ctx.font = '900 8.2px ui-monospace, Menlo, monospace';
    ctx.fillText('50 LLAMADAS (50 lín)', rx + sw / 2, y + 98);
    ctx.font = 'bold 8px ui-monospace, Menlo, monospace';
    ctx.fillText('1 lín: carga Reg + CALL', rx + sw / 2, y + 114);
    ctx.fillStyle = '#166544'; ctx.font = '900 9px ui-monospace, Menlo, monospace';
    ctx.fillText('9 + 50 = 59 μinst ✓', rx + sw / 2, y + 132);

    ctx.strokeStyle = '#fff176'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(rx, y + 52); ctx.lineTo(x + 10 + sw, y + 98); ctx.stroke();

    const by = y + monH + 6;
    const bw3 = Math.floor((w - 10) / 3);
    ops.forEach((o, i) => {
      const bx = x + i * (bw3 + 5);
      Px.drawPixelBtn(ctx, bx, by, bw3, ctrlH, o.lbl, sel === i ? 'sun' : 'cream', sel === i, { fontSize: 7.8 });
      engine.hit(`exp:sub:${i}`, bx, by, bw3, ctrlH);
    });

    return {
      title: `REUTILIZANDO LA μSUBRUTINA CON ${cur.op}`,
      text: 'Cada una de las 50 instrucciones usa 1 línea para cargar el Reg. Residual y llamar a la μSubrutina (9 líneas) → 9 + 50 = 59.',
      mood: 'cool',
    };
  }

  // ===== RENDERIZADOR PRINCIPAL DEL MODO EXPLORAR =====
  function draw(ctx, w, h, app, engine) {
    const m = app.mission;
    const cfg = CONFIGS[m.type];
    if (!cfg) return;
    const Px = PB.Px;
    const tab = Math.max(0, Math.min(cfg.tabs.length - 1, app.lab.expTab || 0));
    const sub = app.lab.expSub || 0;

    // 1. Barra conmutadora [🔬 1. EXPLORAR] | [📝 2. TEST]
    drawModeBar(ctx, w, app, engine);

    // 2. Menú de etapas / subsistemas
    const n = cfg.tabs.length;
    const tw = Math.floor((w - 28 - (n - 1) * 5) / n);
    cfg.tabs.forEach((lbl, i) => {
      const tx = 14 + i * (tw + 5);
      const on = i === tab;
      Px.drawPixelBtn(ctx, tx, 85, tw, 26, fitLine(ctx, lbl, tw - 6), on ? 'sun' : 'cream', on, { fontSize: 8.2 });
      engine.hit(`exp:tab:${i}`, tx, 85, tw, 26);
    });

    // 3. Escenario interactivo animado
    const botY = h - 48;
    const chippiH = 54;
    const chippiY = botY - 6 - chippiH;
    const stageY = 116;
    const stageH = chippiY - 6 - stageY;

    let caption = { title: 'EXPLORADOR VISUAL', text: 'Toca las pestañas y controles para ver cómo funciona el sistema.', mood: 'happy' };
    if (m.type === 'lab_rev') caption = drawRevExplorer(ctx, 14, stageY, w - 28, stageH, tab, sub, engine.time, engine);
    else if (m.type === 'lab_mic1') caption = drawMic1Explorer(ctx, 14, stageY, w - 28, stageH, tab, sub, engine.time, engine);
    else if (m.type === 'lab_hw_mp') caption = drawHwMpExplorer(ctx, 14, stageY, w - 28, stageH, tab, sub, engine.time, engine);
    else if (m.type === 'lab_pack') caption = drawPackExplorer(ctx, 14, stageY, w - 28, stageH, tab, sub, engine.time, engine);
    else if (m.type === 'lab_nano') caption = drawNanoExplorer(ctx, 14, stageY, w - 28, stageH, tab, sub, engine.time, engine);
    else if (m.type === 'lab_residual') caption = drawResidualExplorer(ctx, 14, stageY, w - 28, stageH, tab, sub, engine.time, engine);

    // 4. Bocadillo CHIPPI resumiendo la interacción actual
    engine.drawChippiBox(ctx, 14, chippiY, w - 28, chippiH, caption.mood, caption.title, caption.text);

    // 5. Navegación inferior de etapas → Test
    const isLast = tab >= n - 1;
    const prevW = 104;
    Px.drawPixelBtn(ctx, 14, botY, prevW, 38, '◀ ANTERIOR', tab === 0 ? 'slate' : 'cream', engine.pressedId === 'exp:prev', { fontSize: 9.2 });
    engine.hit('exp:prev', 14, botY, prevW, 38);

    const nextX = 20 + prevW;
    const nextW = w - 14 - nextX;
    if (isLast) {
      Px.drawPixelBtn(ctx, nextX, botY, nextW, 38, '📝 ¡LISTO, IR AL TEST! →', 'mint', engine.pressedId === 'exp:mode:quiz', { fontSize: 9.8 });
      engine.hit('exp:mode:quiz', nextX, botY, nextW, 38);
    } else {
      Px.drawPixelBtn(ctx, nextX, botY, nextW, 38, `ETAPA ${tab + 2}/${n} ▶`, 'sky', engine.pressedId === 'exp:next', { fontSize: 9.8 });
      engine.hit('exp:next', nextX, botY, nextW, 38);
    }
  }

  PB.LabExplorers = {
    TYPES: EXPLORER_TYPES,
    hasExplorer,
    getTabCount,
    drawModeBar,
    draw,
  };
})(typeof window !== 'undefined' ? window : globalThis);

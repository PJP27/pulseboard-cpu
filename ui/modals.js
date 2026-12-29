(function (root) {
  'use strict';
  const PB = (root.PulseBoard = root.PulseBoard || {});

  const UNLOCK_NOTES = {
    m1_2_add: '🔧 ¡NUEVAS PIEZAS! Se sueldan Y, ALU (+), Z, R2, ciclos T1..T3 y ▶▶ PLAY.',
    m1_3_prob1: '🔧 ¡NUEVO EN ALU! Operaciones RESTA (−) y XOR (⊕) para el Probl. 1a.',
    m1_4_xor_swap: '🔧 ¡RETO PROBL. 1b y FEB 2024! Intercambio A ↔ B con Triple XOR.',
    m2_0_datapath: '🔧 ¡MESA DE SOLDADURA! Monta los 5 chips clave del Datapath de 1 Bus.',
    m2_1_fetch: '🔧 ¡NUEVAS PIEZAS! RAM DIMM, PC, IR, MAR, MDR, MUX +4 y espera WMFC.',
    m2_2_rev: '🔧 ¡NUEVO LAB! Osciloscopio de Ingeniería Inversa y patillas de la UC.',
    m2_3_add_ind: '🔧 ¡NUEVO RETO! Direccionamiento indirecto (R3) con paralelismo RAM/Bus.',
    m2_4_beq: '🔧 ¡NUEVA PIEZA! Cable de Flag Z → UC y salto condicional IF Z=0 (BEQ).',
    m3_1_3bus: '🔧 ¡NUEVA PLACA! Arquitectura Multibús de 3 carriles paralelos (A, B y C).',
    m3_2_mic1: '🔧 ¡NUEVO LAB! Rotor de 4 subciclos Mic-1, ahorro 35b PERC y Horiz/Vert.',
    m4_1_hw_vs_mp: '🔧 ¡NUEVO LAB! Fusibles PLA Cableada (ODE) vs ROM Microprogramada.',
    m4_2_pack: '🔧 ¡NUEVO LAB! Codificador Vertical (15+Ø vs 16+Ø) y DEMUX de Solapamiento.',
    m5_1_nano: '🔧 ¡NUEVA MÁQUINA! Prensa de Nanoprogramación (M68k y Examen 2024).',
    m5_2_residual: '🔧 ¡NUEVA MÁQUINA! Colapsador de Control Residual y Pila μPC (Ex. 2024).',
    m6_1_call: '🔧 ¡JEFE DE CPU! Puntero de Pila SP para CALL X + Auditoría 2024.',
    m6_2_exam: '🏆 ¡FINAL! Máquina Oficial de Simulacro UGR (8 pruebas reales 10/10).',
  };

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function renderAudioIcon(muted) {
    return muted
      ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="square"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="22" y1="9" x2="16" y2="15"/><line x1="16" y1="9" x2="22" y2="15"/></svg>'
      : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="square"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a10 10 0 0 1 0 14"/></svg>';
  }

  function renderMusicIcon(musicMuted) {
    return musicMuted ? '♪̸' : '♪';
  }

  function starStr(n) {
    return '★'.repeat(n) + '☆'.repeat(Math.max(0, 3 - n));
  }

  function renderMapModal(app) {
    const st = PB.State.get();
    const rk = PB.State.getRank();
    const totalStars = PB.State.getTotalStars();
    const maxStars = PB.MISSIONS.length * 3;

    const groups = PB.CHAPTERS.map((ch) => {
      const items = PB.MISSIONS.filter((m) => m.chapter === ch.id).map((m) => {
        const unlocked = PB.State.isUnlocked(m.id);
        const done = PB.State.isDone(m.id);
        const s = PB.State.getStars(m.id);
        const act = !app.sandboxMode && app.mission.id === m.id;
        return `
          <button class="map-item ${act ? 'active' : ''} ${done ? 'done' : ''} ${unlocked ? '' : 'locked'}" ${unlocked ? `data-go-mission="${m.id}"` : 'disabled'}>
            <span class="mi-l">${unlocked ? '' : '🔒 '}${esc(m.code)} · ${esc(m.title)}</span>
            <span class="mi-r ${done ? 'ok' : ''}">${!unlocked ? 'BLOQ.' : done ? starStr(s) : m.type === 'cpu' || m.type === 'cpu_final' ? `Par ${m.par}c` : 'LAB'}</span>
          </button>
        `;
      }).join('');
      return `<div class="map-chap"><div class="map-chap-h">${esc(ch.title)}</div>${items}</div>`;
    }).join('');

    const unlockBtn = !st.freeMode && st.unlockedCount < PB.MISSIONS.length
      ? '<button class="g-btn sun" id="btn-unlock-all">DESBLOQUEAR TODO (REPASO)</button>'
      : '<button class="g-btn primary" id="btn-open-sandbox">TALLER LIBRE (SANDBOX)</button>';

    return `
      <div class="modal-card">
        <div class="modal-head">
          <h2>ÍNDICE · ${st.completed.length}/${PB.MISSIONS.length}</h2>
          <button class="hud-icon" data-close-modal aria-label="Cerrar">✕</button>
        </div>
        <div class="rank-banner">
          <div class="rank-top">
            <span class="rk-name">RANGO: ${esc(rk.title)}</span>
            <span class="rk-xp">★ ${totalStars}/${maxStars} · ${st.xp} XP</span>
          </div>
          <div class="xp-bar"><i style="width:${Math.max(4, rk.pct)}%"></i></div>
        </div>
        ${groups}
        <div class="two-btn">
          ${unlockBtn}
          <button class="g-btn ghost" id="btn-reset-all">BORRAR PROGRESO</button>
        </div>
      </div>
    `;
  }

  function renderNotebookModal(currentMission) {
    const st = PB.State.get();
    const total = PB.NOTEBOOK.length;
    const activeIds = (currentMission && Array.isArray(currentMission.notebook)) ? currentMission.notebook : [];
    const readableCnt = PB.NOTEBOOK.filter((n) => PB.State.isNotebookReadable ? PB.State.isNotebookReadable(n.id) : (st.freeMode || st.certified || st.notebookUnlocked.includes(n.id))).length;
    const ordered = PB.NOTEBOOK.slice().sort((a, b) => {
      const aAct = activeIds.includes(a.id) ? 0 : 1;
      const bAct = activeIds.includes(b.id) ? 0 : 1;
      return aAct - bAct;
    });
    const cards = ordered.map((n) => {
      const un = PB.State.isNotebookReadable ? PB.State.isNotebookReadable(n.id) : (st.freeMode || st.certified || st.notebookUnlocked.includes(n.id));
      const isCur = activeIds.includes(n.id);
      const badge = isCur ? '· 📌 DE ESTA MISIÓN' : un ? '· ✓' : '· 🔒';
      return `
        <div class="nb-card ${un ? '' : 'locked'} ${isCur ? 'current' : ''}">
          <div class="nb-t">${esc(n.title)} ${badge}</div>
          ${un
            ? `<div class="nb-fx">${esc(n.fx)}</div>
               <div class="nb-b">${n.body}</div>
               ${n.paper ? `<div class="nb-paper">${n.paper}</div>` : ''}`
            : '<div class="nb-b">Avanza hasta su misión en el taller (o activa Modo Repaso) para abrir esta chuleta oficial y su plantilla de examen en papel.</div>'}
        </div>
      `;
    }).join('');
    return `
      <div class="modal-card">
        <div class="modal-head">
          <h2>CUADERNO 10/10 UGR (${readableCnt}/${total})</h2>
          <button class="hud-icon" data-close-modal aria-label="Cerrar">✕</button>
        </div>
        <p class="m-desc">Las fichas de tu misión actual están <strong>abiertas para consultar mientras juegas</strong>, con la fórmula exacta y cómo justificarla en papel.</p>
        ${cards}
      </div>
    `;
  }

  function renderBriefingBlocks(m) {
    const b = m && m.briefing;
    if (!b || !Array.isArray(b.blocks) || b.blocks.length === 0) return '';
    const blocksHtml = b.blocks.map((blk) => `
      <div class="brief-block">
        <div class="brief-h">${esc(blk.head)}</div>
        <div class="brief-p">${blk.body}</div>
      </div>
    `).join('');
    const goalHtml = b.goal ? `<div class="brief-goal">🎯 <strong>Tu misión ahora:</strong> ${esc(b.goal)}</div>` : '';
    return blocksHtml + goalHtml;
  }

  function renderBriefingModal(m) {
    const b = (m && m.briefing) || {};
    const hasHints = !!(m && m.hints && m.hints.length);
    return `
      <div class="modal-card">
        <div class="modal-head">
          <h2>📖 ${esc(m.code)} · ${esc(m.fnLabel || m.title)}</h2>
          <button class="hud-icon" data-close-modal aria-label="Cerrar">✕</button>
        </div>
        <div class="brief-tag">${esc(b.title || 'CONTEXTO ANTES DE EMPEZAR')}</div>
        ${renderBriefingBlocks(m)}
        <button class="g-btn ok" data-close-modal>¡ENTENDIDO, AL TALLER! →</button>
        ${hasHints ? '<button class="g-btn sun" id="btn-brief-to-hint">💡 VER PISTA PASO A PASO</button>' : ''}
      </div>
    `;
  }

  function renderFuncInfoModal(m) {
    const info = (m && m.fnInfo) || {};
    const hasHints = !!(m && m.hints && m.hints.length);
    const termsHtml = (info.terms || []).map(([sym, desc]) =>
      `<div class="fn-term"><code>${esc(sym)}</code> ${esc(desc)}</div>`
    ).join('');
    return `
      <div class="modal-card">
        <div class="modal-head">
          <h2>ℹ️ ¿QUÉ HACE? · ${esc(m.shortFn || m.title)}</h2>
          <button class="hud-icon" data-close-modal aria-label="Cerrar">✕</button>
        </div>
        ${info.tag ? `<div class="brief-tag">${esc(info.tag)}</div>` : ''}
        <div class="brief-block">
          <div class="brief-h">⚡ QUÉ HACE ESTA FUNCIÓN</div>
          <div class="brief-p">${esc(info.what || m.story || m.goalText || '')}</div>
        </div>
        ${info.before || info.after ? `
          <div class="fn-ba-grid">
            <div class="fn-ba-card before">
              <div class="fn-ba-lbl">ANTES</div>
              <div>${esc(info.before || '')}</div>
            </div>
            <div class="fn-ba-card after">
              <div class="fn-ba-lbl">DESPUÉS →</div>
              <div>${esc(info.after || '')}</div>
            </div>
          </div>
        ` : ''}
        ${termsHtml ? `
          <div class="brief-block">
            <div class="brief-h">🔎 SÍMBOLOS Y TÉRMINOS</div>
            <div class="fn-term-list">${termsHtml}</div>
          </div>
        ` : ''}
        <button class="g-btn ok" data-close-modal>¡CLARO, A CONSTRUIRLA! →</button>
        ${hasHints ? '<button class="g-btn sun" id="btn-brief-to-hint">💡 VER PISTA DE CABLEADO</button>' : ''}
      </div>
    `;
  }

  function renderHintModal(app, hasGuideSol) {
    const m = app.mission;
    const lvl = app.hintLevel;
    const hints = m.hints || [];
    const list = hints.slice(0, lvl).map((h, i) =>
      `<div class="nb-card"><div class="nb-t">💡 PISTA ${i + 1}/${hints.length}</div><div class="nb-b">${h}</div></div>`
    ).join('');
    const moreBtn = lvl < hints.length
      ? `<button class="g-btn sun" id="btn-more-hint">SIGUIENTE PISTA (${lvl + 1}/${hints.length})</button>`
      : '';
    const solBtn = (hasGuideSol || m.solution) && lvl >= hints.length
      ? `<button class="g-btn ok" id="btn-apply-sol">✓ APLICAR SOLUCIÓN GUÍA</button>`
      : '';
    const tutBtn = app.tutorial && app.tutorial.hasTutorial(m.id)
      ? `<button class="g-btn ghost" id="btn-replay-tut">VER SPOTLIGHT DE CHIPPI</button>`
      : '';
    const hasExp = PB.LabExplorers && PB.LabExplorers.hasExplorer(m);
    const expBtn = hasExp
      ? `<button class="g-btn primary" id="btn-open-explorer">🔬 EXPLORAR SISTEMA ANIMADO</button>`
      : '';
    const fnInfoBtn = m.fnInfo
      ? `<button class="g-btn sky-btn" id="btn-open-fninfo">ℹ️ ¿QUÉ HACE ${esc(m.shortFn || 'ESTA FUNCIÓN')}?</button>`
      : '';
    const chipTip = (m.type === 'cpu' || m.type === 'cpu_final')
      ? '<p class="m-desc">🔍 <strong>Tip:</strong> En la placa puedes tocar cualquier chip (<code>MAR</code>, <code>MDR</code>, <code>Y</code>, <code>Z</code>, <code>ALU</code>, <code>PC</code>, <code>IR</code>, <code>SP</code>) para ver qué hace.</p>'
      : '';
    return `
      <div class="modal-card">
        <div class="modal-head">
          <h2>💡 PISTAS · ${esc(m.code)} ${esc(m.shortFn || m.title)}</h2>
          <button class="hud-icon" data-close-modal aria-label="Cerrar">✕</button>
        </div>
        ${fnInfoBtn}
        ${expBtn}
        ${chipTip}
        ${list}
        ${moreBtn}
        ${solBtn}
        ${tutBtn}
      </div>
    `;
  }

  function renderWinModal(m, stars, xpGain, unlockedNew, isAllDone, nextId) {
    const starsHtml = [1, 2, 3].map((i) => `<span class="star-big ${i <= stars ? 'on' : ''}">★</span>`).join('');
    const unNote = unlockedNew && UNLOCK_NOTES[unlockedNew.id]
      ? `<div class="unlock-banner">${esc(UNLOCK_NOTES[unlockedNew.id])}</div>`
      : '';
    return `
      <div class="modal-card win">
        <h2>${isAllDone ? '🏆 ¡CATEDRÁTICO 10/10 UGR!' : '¡MISIÓN SUPERADA!'}</h2>
        <div class="stars-row">${starsHtml}</div>
        <div class="xp-chip">+${xpGain} XP ${stars === 3 ? '· DISEÑO ÓPTIMO' : ''}</div>
        ${unNote}
        <p class="m-desc">${m.summary || ''}</p>
        ${isAllDone ? '<div class="nb-card"><div class="nb-t">BLOQUE 03 DOMINADO AL 100 %</div><div class="nb-b">Has completado las 17 misiones progresivas y las 12 fichas con plantillas en papel (Bus Único, Triple XOR, Montaje del Datapath, FETCH+WMFC, UC/f(IR), BEQ RISC-V, 3 Buses, Mic-1 PERC −35b y H/V, PLA/ODE vs ROM, Codificación 15+Ø vs 16+Ø y Solapamiento, Nanoprogramación, Control Residual, CALL/RET y Simulacro UGR).</div></div>' : ''}
        <div class="two-btn">
          <button class="g-btn ghost" id="btn-go-canvas-map">MAPA TALLER</button>
          ${nextId
            ? `<button class="g-btn ok" data-go-mission="${nextId}">SIGUIENTE →</button>`
            : '<button class="g-btn primary" id="btn-open-sandbox">SANDBOX →</button>'}
        </div>
      </div>
    `;
  }

  PB.Modals = {
    renderAudioIcon,
    renderMusicIcon,
    renderMapModal,
    renderNotebookModal,
    renderBriefingModal,
    renderFuncInfoModal,
    renderHintModal,
    renderWinModal,
  };
})(typeof window !== 'undefined' ? window : globalThis);

(function (root) {
  'use strict';
  const PB = (root.PulseBoard = root.PulseBoard || {});

  /**
   * Tutorial interactivo + Micro-spotlights de 1 paso al desbloquear cada mecánica nueva.
   */
  const STEPS = {
    m1_1_move: [
      {
        id: 'connect_out',
        target: 'pin:R0_out',
        mood: 'happy',
        title: 'PASO 1/4 · ¡BIENVENIDO AL TALLER!',
        text: 'Soy CHIPPI. Toca OUT en R0 o arrastra un cable directo desde R0 OUT hasta R1 IN.',
      },
      {
        id: 'connect_in',
        target: 'pin:R1_in',
        mood: 'think',
        title: 'PASO 2/4 · DESTINO R1',
        text: '¡Genial! Ahora toca IN en R1 para capturar el dato que viaja por el Bus Único.',
      },
      {
        id: 'pulse',
        target: 'btn:step',
        mood: 'happy',
        title: 'PASO 3/4 · ¡PULSO DE RELOJ!',
        text: 'Cable listo. Pulsa ▶ PULSO para ver viajar la gema 0x002A por el cobre.',
      },
      {
        id: 'validate',
        target: 'btn:validate',
        mood: 'cool',
        title: 'PASO 4/4 · ¡NIVEL SUPERADO!',
        text: '¡R1 ya vale 0x002A! Pulsa ✓ VALIDAR para soldar nuevas piezas en la placa.',
      },
    ],
    m1_2_add: [
      {
        id: 'short_dare',
        target: 'pin:R1_out',
        mood: 'think',
        title: 'NUEVO · Y, ALU, Z Y CORTOCIRCUITO',
        text: '¡Prueba a activar R0 OUT y R1 OUT a la vez y pulsar ▶ PASO para ver por qué existe Y!',
        singleAck: true,
      },
    ],
    m1_4_xor_swap: [
      {
        id: 'xor_intro',
        target: 'pin:ALU_XOR',
        mood: 'cool',
        title: 'TRUCO EXAMEN · TRIPLE XOR',
        text: 'Sin registro extra: haz R1←R0⊕R1 (T1-3), R0←R0⊕R1 (T4-6) y R1←R0⊕R1 (T7-9).',
        singleAck: true,
      },
    ],
    m2_0_datapath: [
      {
        id: 'dp_intro',
        target: 'dp:tray:MAR',
        mood: 'happy',
        title: 'ESQUEMA DE EXAMEN · 1 BUS',
        text: 'Toca cada chip abajo y luego su zócalo dorado arriba para aprender a dibujar la CPU.',
        singleAck: true,
      },
    ],
    m2_1_fetch: [
      {
        id: 'wmfc_intro',
        target: 'pin:WMFC',
        mood: 'think',
        title: '¡NUEVO! RAM + SEÑAL WMFC',
        text: 'La RAM es lenta: Read pide el dato y WMFC espera a que llegue a MDR. ¡Sin WMFC lees basura!',
        singleAck: true,
      },
    ],
    m2_4_beq: [
      {
        id: 'beq_intro',
        target: 'pin:SKIP_IF_Z0',
        mood: 'think',
        title: '¡NUEVO! FLAG Z → MICROBIFURCACIÓN',
        text: 'Si R1−R2 da 0 se enciende Flag Z=1. Si da distinto (Z=0), IF Z=0 corta y vuelve a FETCH.',
        singleAck: true,
      },
    ],
    m3_1_3bus: [
      {
        id: 'bus3_intro',
        target: 'pin:A_R0',
        mood: 'cool',
        title: '¡NUEVO! 3 BUSES PARALELOS (A, B, C)',
        text: 'Dos autopistas entran a la ALU (A y B) y la tercera (C) guarda el resultado en 1 solo ciclo.',
        singleAck: true,
      },
    ],
    m5_1_nano: [
      {
        id: 'nano_intro',
        target: 'labstep:ptr0:1',
        mood: 'happy',
        title: '¡NUEVO! PRENSA DE 2 NIVELES (NANO)',
        text: 'Guarda cada palabra ancha única en nM y apunta a ella con índices cortos ⌈log₂(U)⌉ en μM.',
        singleAck: true,
      },
    ],
    m6_1_call: [
      {
        id: 'sp_intro',
        target: 'pin:ALU_DEC',
        mood: 'cool',
        title: '¡NUEVO! PUNTERO DE PILA (SP)',
        text: 'La pila crece hacia abajo: primero decrementa SP−1, escribe PC en RAM[SP] y salta a R3.',
        singleAck: true,
      },
    ],
  };

  class TutorialController {
    constructor() {
      this.active = false;
      this.missionId = null;
      this.stepIdx = 0;
    }

    hasTutorial(missionId) {
      return !!STEPS[missionId];
    }

    startFor(missionId, force) {
      if (!STEPS[missionId]) {
        this.active = false;
        this.missionId = null;
        this.stepIdx = 0;
        return false;
      }
      if (force || !PB.State.isTutorialSeen(missionId)) {
        this.active = true;
        this.missionId = missionId;
        this.stepIdx = 0;
        return true;
      }
      this.active = false;
      this.missionId = null;
      this.stepIdx = 0;
      return false;
    }

    getCurrent() {
      if (!this.active || !this.missionId) return null;
      const list = STEPS[this.missionId];
      if (!list || this.stepIdx >= list.length) return null;
      return list[this.stepIdx];
    }

    onEvent(ev, app) {
      if (!this.active) return;
      const cur = this.getCurrent();
      if (!cur) return;

      if (this.missionId === 'm1_1_move') {
        const sigs = (app.program[0] && app.program[0].signals) || [];
        if (cur.id === 'connect_out') {
          if (sigs.includes('R0_out') && sigs.includes('R1_in')) {
            this.stepIdx = 2;
          } else if (sigs.includes('R0_out')) {
            this.stepIdx = 1;
          }
        } else if (cur.id === 'connect_in') {
          if (sigs.includes('R1_in')) this.stepIdx = 2;
        } else if (cur.id === 'pulse' && ev === 'step_ok') {
          if (app.sim.regs.R1 === 0x002a) this.stepIdx = 3;
        } else if (cur.id === 'validate' && ev === 'validated') {
          this.finish();
        }
        return;
      }

      if (this.missionId === 'm1_2_add') {
        if (ev === 'short_circuit' || ev === 'validated') {
          this.finish();
        }
        return;
      }

      // Micro-spotlights de 1 paso: se cierran al interactuar con la pieza nueva o validar
      if (cur.singleAck) {
        if (ev === 'validated' || ev === 'lab_action' || ev === 'pin_toggle' || ev === 'step_ok') {
          this.finish();
        }
      }
    }

    skip() {
      this.finish();
    }

    finish() {
      if (this.missionId) {
        PB.State.markTutorialSeen(this.missionId);
      }
      this.active = false;
      this.missionId = null;
      this.stepIdx = 0;
    }
  }

  PB.Tutorial = TutorialController;
})(typeof window !== 'undefined' ? window : globalThis);

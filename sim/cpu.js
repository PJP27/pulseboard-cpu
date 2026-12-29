(function (root) {
  'use strict';
  const PB = (root.PulseBoard = root.PulseBoard || {});

  const REG_LIST_1 = ['R0', 'R1', 'R2', 'R3', 'PC', 'IR', 'MAR', 'MDR', 'Y', 'Z', 'SP'];
  const REG_LIST_3 = ['R0', 'R1', 'R2', 'R3', 'PC', 'MAR'];

  const OUT_SIGNALS_1 = ['R0_out', 'R1_out', 'R2_out', 'R3_out', 'PC_out', 'MDR_out', 'Z_out', 'SP_out', 'IR_out'];
  const IN_SIGNALS_1 = ['R0_in', 'R1_in', 'R2_in', 'R3_in', 'PC_in', 'IR_in', 'MAR_in', 'MDR_in', 'Y_in', 'SP_in'];
  const ALU_OPS_1 = ['ALU_ADD', 'ALU_SUB', 'ALU_XOR', 'ALU_DEC', 'ALU_INC'];

  // Diccionario de inspección táctil para aprender desde CERO tocando cualquier chip
  const CHIP_INFO = {
    R0:  { title: 'R0 · Registro General (16b)', text: 'Memoria ultrarrápida dentro de la CPU. OUT vuelca su dato al bus (triestado); IN copia lo que haya en el bus.' },
    R1:  { title: 'R1 · Registro General (16b)', text: 'Segundo registro de trabajo. Varios registros pueden activar IN a la vez, ¡pero nunca dos OUT en el mismo ciclo!' },
    R2:  { title: 'R2 · Registro General (16b)', text: 'Registro general para guardar resultados o punteros sin sobrescribir los operandos originales.' },
    R3:  { title: 'R3 · Registro / Puntero (16b)', text: 'Usado como registro de datos, dirección indirecta (R3) o desplazamiento de salto según la instrucción.' },
    Y:   { title: 'Y · Entrada A de la ALU', text: 'Retiene el 1.er operando antes de operar, porque por el Bus Único solo cabe 1 dato por ciclo (solo tiene Y_in).' },
    Z:   { title: 'Z · Salida de la ALU', text: 'Guarda el resultado de la ALU al final del ciclo sin chocar con el Bus Único. En otro ciclo lo vuelca con Z_out.' },
    ALU: { title: 'ALU · Unidad Aritmético-Lógica', text: 'Calcula +, −, XOR o −1/+1 entre (Y o constante +4 del MUX) y el Bus Único, y actualiza el flag Z (¿dio 0?).' },
    BUS: { title: 'BUS ÚNICO INTERNO', text: 'Pista compartida con buffers triestado: MÁXIMO 1 *_out activo por ciclo (2+ provocan cortocircuito).' },
    PC:  { title: 'PC · Contador de Programa', text: 'Guarda la DIRECCIÓN en RAM de la siguiente instrucción. Trampa UGR: el PC NO entra a la Unidad de Control.' },
    IR:  { title: 'IR · Registro de Instrucción', text: 'Guarda la instrucción leída de RAM y envía su código de operación (opcode) a la UC para decodificarla con f(IR).' },
    MAR: { title: 'MAR · Registro de Direcciones', text: 'Apunta a qué celda de RAM leer o escribir. Solo entrada desde el bus interno (MAR_in) y ancho = bus de direcciones.' },
    MDR: { title: 'MDR / MBR · Registro de Datos RAM', text: 'Buzón de doble vía entre RAM y Bus Interno. ¡Tras Read es obligatorio esperar WMFC antes de usar MDR_out!' },
    RAM: { title: 'RAM · Memoria Principal', text: 'Mucho más lenta que la CPU. Read/Write lanzan la petición y WMFC espera hasta que la transferencia termina.' },
    SP:  { title: 'SP · Puntero de Pila (Stack)', text: 'Apunta a la cima de la pila en RAM (crece hacia direcciones menores: CALL hace SP−1 y apila PC; RET desapila y SP+1).' },
    UC:  { title: 'UC · Unidad de Control', text: 'Recibe IR (opcode), Flags, Reloj CLK y MFC/INT, y genera todas las señales *_out, *_in, ALU y Read/Write.' },
  };

  function hex(v) {
    const n = ((v || 0) >>> 0) & 0xffff;
    return '0x' + n.toString(16).toUpperCase().padStart(4, '0');
  }

  function sigToReg(sig) {
    return sig.replace(/_(out|in)$/, '');
  }

  function has(arr, s) {
    return Array.isArray(arr) && arr.includes(s);
  }

  function formatRtl(cycle, mode) {
    const sigs = (cycle && cycle.signals) || [];
    if (sigs.length === 0) return '— (NOP)';
    if (mode === '3bus') {
      const a = sigs.find((s) => s.startsWith('A_'));
      const b = sigs.find((s) => s.startsWith('B_'));
      const c = sigs.find((s) => s.startsWith('C_'));
      const op = sigs.find((s) => s.startsWith('ALU_'));
      const aName = a ? a.slice(2) : '?';
      const bName = b ? b.slice(2) : '?';
      const cName = c ? c.slice(2) : null;
      const opSym = op === 'ALU_SUB' ? '−' : op === 'ALU_XOR' ? '⊕' : '+';
      if (!cName) return op ? `ALU(${aName} ${opSym} ${bName}) → ∅` : `A:${aName}, B:${bName}`;
      if (!op) return `${cName} ← ${a ? aName : bName}`;
      return `${cName} ← ${aName} ${opSym} ${bName}`;
    }

    const parts = [];
    const outs = sigs.filter((s) => OUT_SIGNALS_1.includes(s));
    const ins = sigs.filter((s) => IN_SIGNALS_1.includes(s));
    const ops = sigs.filter((s) => ALU_OPS_1.includes(s));
    const src = outs.length === 1 ? sigToReg(outs[0]) : outs.length > 1 ? 'CORTO(' + outs.map(sigToReg).join('+') + ')' : null;

    if (ins.length && src) {
      parts.push(`${ins.map(sigToReg).join(',')} ← ${src}`);
    } else if (ins.length && !src) {
      parts.push(`${ins.map(sigToReg).join(',')} ← BUS(?)`);
    }
    if (has(sigs, 'Z_in')) {
      const op = ops[0] || 'ALU_ADD';
      const lhs = has(sigs, 'MUX_4') ? '4' : has(sigs, 'MUX_1') ? '1' : 'Y';
      const rhs = src || 'BUS';
      if (op === 'ALU_DEC') parts.push(`Z ← ${rhs} − 1`);
      else if (op === 'ALU_INC') parts.push(`Z ← ${rhs} + 1`);
      else if (op === 'ALU_ADD') parts.push(`Z ← ${lhs} + ${rhs}`);
      else if (op === 'ALU_SUB') parts.push(`Z ← ${lhs} − ${rhs}`);
      else if (op === 'ALU_XOR') parts.push(`Z ← ${lhs} ⊕ ${rhs}`);
    }
    if (has(sigs, 'Read')) parts.push('Read');
    if (has(sigs, 'Write')) parts.push('Write');
    if (has(sigs, 'WMFC')) parts.push('WMFC');
    if (has(sigs, 'SKIP_IF_Z0')) parts.push('if(Z==0) goto FETCH');
    if (has(sigs, 'END')) parts.push('END');
    return parts.length ? parts.join('; ') : sigs.join(', ');
  }

  class CpuSim {
    constructor(mode, init) {
      this.mode = mode || '1bus';
      this.initConfig = init || {};
      this.reset(init);
    }

    reset(init) {
      const cfg = init || this.initConfig || {};
      this.initConfig = cfg;
      this.regs = {};
      const list = this.mode === '3bus' ? REG_LIST_3 : REG_LIST_1;
      for (const r of list) {
        this.regs[r] = ((cfg.regs && cfg.regs[r]) || 0) & 0xffff;
      }
      this.ram = Object.assign({}, cfg.ram || {});
      this.flags = { Z: 0, C: 0 };
      this.cycleIndex = 0;
      this.memPending = null; // null | 'R' | 'W'
      this.memAddr = 0;
      this.finished = false;
      this.halted = false;
      this.lastError = null;
      this.lastBusVal = null;
      this.lastBusA = null;
      this.lastBusB = null;
      this.lastBusC = null;
      this.lastPulses = [];
      this.activeNodes = new Set();
      this.lastRtl = '—';
      this.history = [];
    }

    step(cycle) {
      this.lastPulses = [];
      this.activeNodes = new Set();
      this.lastError = null;
      const sigs = (cycle && cycle.signals) || [];
      this.lastRtl = formatRtl(cycle, this.mode);
      this.cycleIndex++;

      if (this.mode === '3bus') {
        return this.step3Bus(sigs);
      }
      return this.step1Bus(sigs);
    }

    step3Bus(sigs) {
      const aSigs = sigs.filter((s) => s.startsWith('A_'));
      const bSigs = sigs.filter((s) => s.startsWith('B_'));
      const cSigs = sigs.filter((s) => s.startsWith('C_'));
      const opSigs = sigs.filter((s) => s.startsWith('ALU_'));

      if (aSigs.length > 1) {
        return this.fail('bus_collision', `CORTO en BUS A: ${aSigs.join(' + ')} escriben a la vez.`, aSigs.map((s) => s.slice(2)));
      }
      if (bSigs.length > 1) {
        return this.fail('bus_collision', `CORTO en BUS B: ${bSigs.join(' + ')} escriben a la vez.`, bSigs.map((s) => s.slice(2)));
      }

      const valA = aSigs.length ? this.regs[aSigs[0].slice(2)] : 0;
      const valB = bSigs.length ? this.regs[bSigs[0].slice(2)] : 0;
      this.lastBusA = aSigs.length ? valA : null;
      this.lastBusB = bSigs.length ? valB : null;

      if (aSigs.length) {
        const src = aSigs[0].slice(2);
        this.activeNodes.add(src);
        this.lastPulses.push({ bus: 'A', from: src, to: 'ALU', val: valA, hexVal: hex(valA), color: '#ff6b6b' });
      }
      if (bSigs.length) {
        const src = bSigs[0].slice(2);
        this.activeNodes.add(src);
        this.lastPulses.push({ bus: 'B', from: src, to: 'ALU', val: valB, hexVal: hex(valB), color: '#55aef7' });
      }

      let res = valA;
      if (opSigs.length) {
        const op = opSigs[0];
        this.activeNodes.add('ALU');
        if (op === 'ALU_ADD') res = (valA + valB) & 0xffff;
        else if (op === 'ALU_SUB') res = (valA - valB) & 0xffff;
        else if (op === 'ALU_XOR') res = (valA ^ valB) & 0xffff;
        this.flags.Z = res === 0 ? 1 : 0;
      } else if (!aSigs.length && bSigs.length) {
        res = valB;
      }

      this.lastBusC = cSigs.length ? res : null;
      for (const cs of cSigs) {
        const dst = cs.slice(2);
        this.regs[dst] = res;
        this.activeNodes.add(dst);
        this.lastPulses.push({ bus: 'C', from: 'ALU', to: dst, val: res, hexVal: hex(res), color: '#52d198' });
      }

      if (has(sigs, 'END')) {
        this.finished = true;
        this.activeNodes.add('UC');
      }

      const out = {
        ok: true,
        busVal: res,
        rtl: this.lastRtl,
        pulses: this.lastPulses.slice(),
        activeNodes: Array.from(this.activeNodes),
        finished: this.finished,
      };
      this.history.push(out);
      return out;
    }

    step1Bus(sigs) {
      // 1. Verificar bifurcación condicional antes de mover nada
      if (has(sigs, 'SKIP_IF_Z0')) {
        this.activeNodes.add('UC');
        this.activeNodes.add('FLAGS');
        if (this.flags.Z === 0) {
          this.finished = true;
          const out = {
            ok: true,
            skipped: true,
            busVal: null,
            rtl: 'Z==0 → Salto a FETCH (no salta BEQ)',
            pulses: [{ from: 'ALU', to: 'UC', val: 0, hexVal: 'Z=0', color: '#9b72f2' }],
            activeNodes: ['FLAGS', 'UC'],
            finished: true,
          };
          this.lastPulses = out.pulses;
          this.history.push(out);
          return out;
        }
      }

      const outs = sigs.filter((s) => OUT_SIGNALS_1.includes(s));
      const ins = sigs.filter((s) => IN_SIGNALS_1.includes(s));
      const ops = sigs.filter((s) => ALU_OPS_1.includes(s));
      const wantRead = has(sigs, 'Read');
      const wantWrite = has(sigs, 'Write');
      const wantWmfc = has(sigs, 'WMFC');
      const wantZin = has(sigs, 'Z_in');
      const wantEnd = has(sigs, 'END');

      // 2. Cortocircuito: más de 1 emisor en el bus único
      if (outs.length > 1) {
        const names = outs.map(sigToReg);
        return this.fail(
          'bus_collision',
          `CORTOCIRCUITO: ${names.join(' y ')} vuelcan al Bus Único a la vez. Guarda uno antes en Y.`,
          names
        );
      }

      // 3. Leer de MDR mientras la memoria NO ha terminado con WMFC
      if (has(outs, 'MDR_out') && this.memPending === 'R' && !wantWmfc) {
        this.lastBusVal = 0xbeef;
        return this.fail(
          'wmfc_missing',
          'BASURA EN BUS (0xBEEF): leíste MDR tras Read sin esperar WMFC.',
          ['RAM', 'MDR']
        );
      }

      // 4. Iniciar operación de memoria si se pide Read/Write
      if (wantRead && wantWrite) {
        return this.fail('mem_conflict', 'Conflicto: Read y Write activos en el mismo ciclo.', ['RAM']);
      }
      if (wantRead) {
        this.memPending = 'R';
        this.memAddr = this.regs.MAR;
        this.activeNodes.add('RAM');
        this.activeNodes.add('MAR');
        this.lastPulses.push({ from: 'MAR', to: 'RAM', val: this.memAddr, hexVal: '@' + hex(this.memAddr), color: '#52d198' });
      }
      if (wantWrite) {
        this.memPending = 'W';
        this.memAddr = this.regs.MAR;
        this.activeNodes.add('RAM');
        this.activeNodes.add('MAR');
        this.activeNodes.add('MDR');
        this.lastPulses.push({ from: 'MDR', to: 'RAM', val: this.regs.MDR, hexVal: hex(this.regs.MDR), color: '#ff6b6b' });
      }

      // 5. Valor actual en el bus (antes de actualizar registros)
      let busVal = null;
      let busSrc = null;
      if (outs.length === 1) {
        busSrc = sigToReg(outs[0]);
        busVal = this.regs[busSrc] & 0xffff;
        this.activeNodes.add(busSrc);
        this.activeNodes.add('BUS');
      }
      this.lastBusVal = busVal;

      // 6. Cargas desde el bus (múltiples receptores permitidos)
      if (ins.length > 0 && busVal === null) {
        return this.fail(
          'floating_bus',
          `Bus vacío: activaste ${ins.map(sigToReg).join(', ')} pero nadie emite (*_out).`,
          ins.map(sigToReg)
        );
      }
      for (const s of ins) {
        const dst = sigToReg(s);
        this.regs[dst] = busVal;
        this.activeNodes.add(dst);
        this.lastPulses.push({ from: busSrc, to: dst, val: busVal, hexVal: hex(busVal), color: '#55aef7' });
      }

      // 7. Operación ALU hacia Z (en hardware paralelo al bus en el mismo ciclo)
      if (wantZin) {
        const op = ops[0] || (has(sigs, 'MUX_4') || has(sigs, 'MUX_1') ? 'ALU_ADD' : null);
        if (op === 'ALU_DEC' || op === 'ALU_INC') {
          if (busVal === null) {
            return this.fail('floating_bus', `${op} necesita un registro en el bus (*_out).`, ['ALU', 'Z']);
          }
          const delta = op === 'ALU_DEC' ? -1 : 1;
          const res = (busVal + delta) & 0xffff;
          this.regs.Z = res;
          this.flags.Z = res === 0 ? 1 : 0;
          this.flags.C = op === 'ALU_DEC' ? (busVal === 0 ? 1 : 0) : (busVal === 0xffff ? 1 : 0);
          this.activeNodes.add('ALU');
          this.activeNodes.add('Z');
          this.lastPulses.push({ from: busSrc, to: 'ALU', val: busVal, hexVal: hex(busVal), color: '#ffbe0b' });
          this.lastPulses.push({ from: 'ALU', to: 'Z', val: res, hexVal: hex(res), color: '#ffbe0b' });
        } else if (op) {
          if (busVal === null) {
            return this.fail('floating_bus', `${op} necesita un operando en el bus (*_out).`, ['ALU', 'Z']);
          }
          let lhs = this.regs.Y;
          let lhsNode = 'Y';
          if (has(sigs, 'MUX_4')) { lhs = 4; lhsNode = 'MUX'; }
          else if (has(sigs, 'MUX_1')) { lhs = 1; lhsNode = 'MUX'; }

          let res = 0;
          let carry = 0;
          if (op === 'ALU_ADD') {
            const sum = lhs + busVal;
            res = sum & 0xffff;
            carry = sum > 0xffff ? 1 : 0;
          } else if (op === 'ALU_SUB') {
            res = (lhs - busVal) & 0xffff;
            carry = lhs < busVal ? 1 : 0;
          } else if (op === 'ALU_XOR') {
            res = (lhs ^ busVal) & 0xffff;
          }
          this.regs.Z = res;
          this.flags.Z = res === 0 ? 1 : 0;
          this.flags.C = carry;
          this.activeNodes.add(lhsNode);
          this.activeNodes.add('ALU');
          this.activeNodes.add('Z');
          this.lastPulses.push({ from: lhsNode, to: 'ALU', val: lhs, hexVal: hex(lhs), color: '#ffbe0b' });
          this.lastPulses.push({ from: busSrc, to: 'ALU', val: busVal, hexVal: hex(busVal), color: '#ffbe0b' });
          this.lastPulses.push({ from: 'ALU', to: 'Z', val: res, hexVal: hex(res), color: '#ffbe0b' });
        } else if (busVal !== null) {
          this.regs.Z = busVal;
          this.activeNodes.add('Z');
          this.lastPulses.push({ from: busSrc, to: 'Z', val: busVal, hexVal: hex(busVal), color: '#ffbe0b' });
        }
      }

      // 8. Finalización de memoria con WMFC
      if (wantWmfc && this.memPending) {
        if (this.memPending === 'R') {
          const val = (this.ram[this.memAddr] !== undefined ? this.ram[this.memAddr] : 0) & 0xffff;
          this.regs.MDR = val;
          this.activeNodes.add('RAM');
          this.activeNodes.add('MDR');
          this.lastPulses.push({ from: 'RAM', to: 'MDR', val, hexVal: hex(val), color: '#52d198' });
        } else if (this.memPending === 'W') {
          this.ram[this.memAddr] = this.regs.MDR & 0xffff;
          this.activeNodes.add('RAM');
          this.lastPulses.push({ from: 'MDR', to: 'RAM', val: this.regs.MDR, hexVal: hex(this.regs.MDR), color: '#52d198' });
        }
        this.memPending = null;
      }

      // 9. END
      if (wantEnd) {
        this.finished = true;
        this.activeNodes.add('UC');
      }

      const out = {
        ok: true,
        busVal,
        rtl: this.lastRtl,
        pulses: this.lastPulses.slice(),
        activeNodes: Array.from(this.activeNodes),
        memBusy: !!this.memPending,
        finished: this.finished,
      };
      this.history.push(out);
      return out;
    }

    fail(kind, msg, nodes) {
      this.halted = true;
      this.lastError = { kind, msg, cycle: this.cycleIndex, nodes: nodes || [] };
      for (const n of nodes || []) this.activeNodes.add(n);
      this.activeNodes.add('BUS');
      const out = {
        ok: false,
        errorKind: kind,
        errorMsg: msg,
        rtl: this.lastRtl,
        pulses: [],
        activeNodes: Array.from(this.activeNodes),
        finished: false,
      };
      this.history.push(out);
      return out;
    }

    runProgram(program, maxSteps) {
      const limit = maxSteps || (program ? program.length : 0);
      for (let i = 0; i < Math.min(limit, program.length); i++) {
        const res = this.step(program[i]);
        if (!res.ok) return { ok: false, failedAt: i, error: res, sim: this };
        if (res.finished) return { ok: true, steps: i + 1, sim: this };
      }
      return { ok: true, steps: program.length, sim: this };
    }
  }

  PB.CpuSim = CpuSim;
  PB.CHIP_INFO = CHIP_INFO;
  PB.hex = hex;
  PB.formatRtl = formatRtl;
  PB.OUT_SIGNALS_1 = OUT_SIGNALS_1;
  PB.IN_SIGNALS_1 = IN_SIGNALS_1;
  PB.ALU_OPS_1 = ALU_OPS_1;
})(typeof window !== 'undefined' ? window : globalThis);

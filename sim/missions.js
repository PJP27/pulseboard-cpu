(function (root) {
  'use strict';
  const PB = (root.PulseBoard = root.PulseBoard || {});

  const CHAPTERS = [
    { id: 1, title: 'Cap. 1 · El Bus Único y la ALU', trophy: 'BUS 16b' },
    { id: 2, title: 'Cap. 2 · Datapath, FETCH y RAM', trophy: 'RAM+UC' },
    { id: 3, title: 'Cap. 3 · Multibús y Tanenbaum', trophy: 'MIC-1' },
    { id: 4, title: 'Cap. 4 · Cableada, ROM y Campos', trophy: 'PLA/ROM' },
    { id: 5, title: 'Cap. 5 · Nano y Control Residual', trophy: 'NANO' },
    { id: 6, title: 'Cap. 6 · Pila y Examen UGR 10/10', trophy: '10/10' },
  ];

  // 12 Fichas de Oro del Cuaderno UGR (con plantilla exacta para redactar en papel!)
  const NOTEBOOK = [
    {
      id: 'nb_1bus',
      title: '1. Bus Único, Triestados e Y / Z',
      fx: 'Máx. 1 *_out por ciclo  |  ALU: (Y o +4) op Bus → Z',
      body: 'Conectar <code>N</code> registros a un bus común exige <strong>N buffers triestado</strong> (o <code>N−1</code> MUX 2:1 en cascada; trampa Ex. 2023: 3 registros = 3 triestados o 2 MUX 2:1). Como no pueden emitir dos registros a la vez, <code>Y</code> guarda el 1.er operando y <code>Z</code> recoge la salida de la ALU.',
      paper: '<b>✍️ En papel:</b> Dibuja siempre la flecha <code>Y → entrada A de ALU</code>, el <code>Bus → entrada B</code> y <code>ALU → Z → triestado Z_out → Bus</code>.',
    },
    {
      id: 'nb_prob1',
      title: '2. Poner a 0 y Triple XOR (Probl. 1 y Feb 2024)',
      fx: 'Clear: A ← A⊕A (o A−A)  |  Swap: B←A⊕B; A←A⊕B; B←A⊕B',
      body: 'Sin entrada Clear, <code>A ⊕ A = 0</code> y <code>A − A = 0</code>. Para intercambiar dos registros sin temporal (Probl. 1b y Ex. Feb 2024 con <code>3</code> y <code>5</code>): 3 XOR seguidos usan la máscara de bits diferentes <code>(A⊕B)</code> para cruzar ambos valores.',
      paper: '<b>✍️ En papel:</b> Si te piden trazar <code>A=0011 (3), B=0101 (5)</code>: 1) <code>B=0110</code> (bits distintos) → 2) <code>A=0101 (5)</code> → 3) <code>B=0011 (3)</code>.',
    },
    {
      id: 'nb_datapath',
      title: '3. Esquema del Datapath 1 Bus (Ex. 2019–2024)',
      fx: 'MAR → Bus Dir.  |  MDR ↔ Bus Datos y Bus Int.  |  IR → UC',
      body: '<code>MAR</code> tiene el ancho del bus de direcciones y solo recibe del bus interno (<code>MAR_in</code>). <code>MDR/MBR</code> tiene el ancho de datos y es bidireccional con RAM y bus interno. Un <code>MUX</code> elige entre <code>Y</code> y la constante <code>+4</code> (o <code>+1</code>) para incrementar el <code>PC</code>.',
      paper: '<b>✍️ En papel (0.5p en 2019/2020):</b> No olvides las 5 zonas que puntúan: 1) Banco RPG+PC, 2) Bus único, 3) MUX(Y/4)+ALU+Z+buffer, 4) MAR/MDR+Memoria, 5) IR entrando a UC.',
    },
    {
      id: 'nb_fetch',
      title: '4. Ciclo FETCH + WMFC (Fijo 2012–2024)',
      fx: 'T1: MAR←PC; Z←PC+4 · T2: Read, WMFC, PC←Z · T3: IR←MDR, goto f(IR)',
      body: 'Las microoperaciones de FETCH son <strong>comunes para todas las instrucciones</strong> (Ex. 2019). <code>Read</code> inicia la lectura y <code>WMFC</code> espera a que la RAM deposite el dato en <code>MDR</code> (aprovechando mientras el bus interno para hacer <code>PC ← Z</code> o cargar <code>Y</code>).',
      paper: '<b>✍️ En papel (4 líneas = 0.4p en 2023):</b><br><code>fetch: MAR:=PC; Z:=PC+4</code> (o <code>+1</code>)<br><code>MDR:=M[MAR]; PC:=Z</code> (con <code>Read, WMFC</code>)<br><code>IR:=MDR; goto f(IR)</code>',
    },
    {
      id: 'nb_uc_io',
      title: '5. Entradas/Salidas de la UC y Traductor f(IR)',
      fx: 'Entran: IR, Flags, CLK, MFC/INT  |  f(IR) = Memoria ROM/PLA',
      body: 'Trampas de test UGR: el <code>PC</code> NO entra a la UC, los puertos de E/S NO están en la UC, y la UC NO almacena el <code>IR</code> (el <code>IR</code> vive en el datapath y le envía el opcode). Para traducir el opcode a la dirección inicial del microprograma se usa una <strong>memoria ROM o PLA traductora</strong> (Ex. 2012).',
      paper: '<b>✍️ Test seguro:</b> Entradas UC = <code>Reloj + IR (opcode) + Flags + señales externas (MFC, INT)</code>. Salidas UC = <code>triestados *_out, cargas *_in, op ALU, Read/Write</code>.',
    },
    {
      id: 'nb_branch',
      title: '6. Salto BEQ RISC-V e Indirecto/Memoria',
      fx: 'BEQ: Y←rs1 · Z←Y−rs2 · if(Z==0) goto fetch · Y←PC · Z←Y+imm · PC←Z',
      body: 'En <code>BEQ</code> (Ex. 2018/2019) se resta <code>rs1 − rs2</code>: si son iguales el resultado es 0 y el flag <code>Z=1</code>; si <code>Z=0</code> (distintos) aborta a <code>fetch</code>. En instrucciones con operando en memoria <code>SUB R, M[IR]</code> (Feb 2024): <code>A←reg; MAR←IR[7:0]; B←M[MAR]; reg←A−B</code>.',
      paper: '<b>✍️ En papel:</b> Pon siempre la condición exacta de salida temprana: <code>if (rs1 - rs2 != 0) goto fetch</code> (es decir, cuando el flag <code>Z == 0</code>).',
    },
    {
      id: 'nb_3bus',
      title: '7. Multibús y 4 Subciclos Mic-1 + PERC (−35b)',
      fx: 'φ1: Fetch μinst · φ2: Buses A/B · φ3: ALU+Desp+MAR · φ4: Bus C+MBR+μPC',
      body: 'Con 3 buses (<code>A, B, C</code>) <code>R2 ← R0 + R1</code> tarda 1 ciclo sin <code>Y</code> ni <code>Z</code>. En Mic-1 (16 registros), sin codificar gastarías <code>16×3 = 48 bits</code>. Codificando: <code>4b (A) + 4b (B) + 4b (C) + 1b PERC = 13 bits</code> → <strong>ahorro exacto de 35 bits</strong> por μinstrucción (Ex. 2019 TT#21).',
      paper: '<b>✍️ Por qué existe PERC:</b> Con 4 bits en C las 16 combinaciones apuntan a algún registro; el bit <code>PERC</code> permite evaluar flags (<code>N, Z</code>) o escribir solo en <code>MBR</code> sin machacar ningún registro.',
    },
    {
      id: 'nb_mic1_hv',
      title: '8. Tanenbaum Horizontal (32b) vs Vertical (12b)',
      fx: 'Horiz: 79×32 = 2528 b (rápida)  |  Vert: 160×12 = 1920 b (+lenta)',
      body: 'Ex. Ene 2024 TT#12-13: <code>LODD, ADDD, STOD</code> son instrucciones máquina/ensamblador; <code>band(ir,amask), inv(a)</code> son microórdenes de alto nivel. Donde Horizontal hace <code>1: pc:=pc+1; rd;</code> en 1 ciclo, Vertical necesita 2 líneas (<code>LD_2</code> y luego <code>ADD</code>) por <strong>falta de expresividad/paralelismo</strong>.',
      paper: '<b>✍️ Comparativa P.4:</b> Horizontal = poca/nula codificación, μinst largas, alto paralelismo, menos ciclos, sin retardo de decodificadores. Vertical = mucha codificación, μinst cortas, más ciclos + PLA decodificadora.',
    },
    {
      id: 'nb_hw_mp',
      title: '9. UC Cableada (ODE/PLA) vs Microprogramada',
      fx: 'ODE 5 pasos: FSM → Lenguaje → Tabla Mealy/Moore → Minimizar → PLA',
      body: '<strong>Cableada</strong> (típica en RISC): máquina de estados finitos implementada con puertas o PLA; máxima velocidad pero rígida ante cambios. <strong>Microprogramada</strong> (Wilkes, típica en CISC): palabras de control en ROM; más lenta pero flexible y fácil de ampliar o corregir.',
      paper: '<b>✍️ En papel:</b> Si preguntan Mealy vs Moore en ODE: en <em>Mealy</em> las salidas dependen del estado actual y las entradas; en <em>Moore</em> solo del estado actual.',
    },
    {
      id: 'nb_pack',
      title: '10. Codificación de Campos y Solapamiento',
      fx: 'k excluyentes + Ø = ⌈log₂(k+1)⌉ b  |  Solapar dos de W b = W + 1 b',
      body: '¡No memorices a ciegas! <code>15 señales + Ø = 16 → 4 bits</code> (Ex. 2022), pero <code>16 señales + Ø = 17 → 5 bits</code> (Ex. 2018). <code>14 señales (1 de 1..7 y 1 de 8..14) → 3+3 = 6 bits</code> sin códigos libres (Ex. 2023). Dos campos no codificados de 5b excluyentes entre sí se solapan en <code>5b + 1b DEMUX = 6b</code> (ahorra 4b, Ex. 2023).',
      paper: '<b>✍️ Trampa Ex. 2024 TT#10:</b> Se estudian <em>Codificación de campos</em> y <em>Solapamiento de campos</em>. <strong>"Virtualización de campos" NO existe</strong>.',
    },
    {
      id: 'nb_nano',
      title: '11. Nanoprogramación (M68k, Ex. 2022 y Ex. 2024)',
      fx: 'Orig = N·W  |  Nano = N·⌈log₂(U)⌉ + U·W  |  Ahorro = Orig − Nano',
      body: 'Casos reales: 1) Clase/2022 (<code>14×8, U=5</code>): <code>p=3b → 42+40=82b</code> (ahorra <code>30b</code>). 2) M68000 (<code>640×70, U=280</code>): <code>p=9b → 5760+19600=25360b</code> (ahorra <code>19440b</code>). 3) Ex. 2024 (<code>1800×100, U=300</code>): <code>p=9b → 16200+30000=46200b</code> (ahorra <code>133800b</code>). 4) P.6 (<code>2048×117, U=512</code>): <code>p=9b → ahorra 161280b</code>.',
      paper: '<b>✍️ ¡AVISO CRÍTICO EX. 2024!</b> Sin explicar de dónde sale <code>9 = ⌈log₂(300)⌉</code> (porque <code>2⁸=256 &lt; 300 ≤ 512</code>) y sin dibujar las dos cajas <code>μM (1800×9) → nM (300×100)</code> te quitan la MITAD de los puntos.',
    },
    {
      id: 'nb_residual',
      title: '12. Control Residual, Pila CALL/RET y Anti-Trampas',
      fx: 'Residual 2024: 50×9=450 → 9+50=59 (−39 100 b → 140 900 b)',
      body: 'El <strong>registro de control residual</strong> guarda bits de control (ej. op ALU) para reutilizar 1 μsubrutina común (requiere pila en <code>μPC</code>; los μbucles usan contador con autodecremento) o actúa como registro de <em>setup</em>. Pila en RAM: <code>CALL X</code> hace <code>SP←SP−1; M[SP]←PC; PC←X</code>; <code>RET</code> hace <code>PC←M[SP]; SP←SP+1</code>.',
      paper: '<b>✍️ En papel (Ex. 2024 a):</b> Escribe explícitamente: <code>450 μinst → 1 μSubr (9) + 50 llamadas con carga reg. residual (50) = 59 μinst. Ahorro = 391×100 = 39.100 b. Final = 140.900 b</code>. Y recuerda: <strong>Nano-PC NO existe</strong>.',
    },
  ];

  // 8 Retos Reales del Simulacro Oficial UGR (6.2)
  const EXAM_DRILL = [
    {
      tag: 'EX. FEB 2024 · P.3d',
      q: 'Tras FETCH, ¿qué microsecuencia ejecuta SUB R0, M[dir] (donde dir está en IR[7:0])?',
      opts: [
        { id: 'a', txt: 'A←R0; MAR←IR; B←M[MAR]; R0←A−B', ok: true },
        { id: 'b', txt: 'MAR←PC; MDR←R0; Write; R0←R0−IR', ok: false },
        { id: 'c', txt: 'MAR←R0; B←M[MAR]; IR←IR−B', ok: false },
      ],
      explain: '¡Exacto! R0 se guarda en el latch A/Y, la dirección del campo de IR pasa a MAR, se lee M[MAR] y la ALU resta A − B hacia R0.',
    },
    {
      tag: 'EX. ENE 2023 · TT#23',
      q: 'Para conectar las salidas de 3 registros hacia un único bus común podemos usar…',
      opts: [
        { id: 'a', txt: 'Dos buffers triestado', ok: false },
        { id: 'b', txt: 'Dos multiplexores de 2 a 1 (o 3 triestados)', ok: true },
        { id: 'c', txt: 'Tres conexiones directas de cobre al bus', ok: false },
      ],
      explain: '¡Trampa clásica superada! Para 3 registros necesitas 3 buffers triestado (uno por salida) o bien 2 MUX de 2 a 1 en cascada.',
    },
    {
      tag: 'EX. ENE 2019 · TT#21',
      q: 'En Mic-1 (3 buses, 16 regs), ¿cuántos bits por μinst ahorra codificar A, B, C añadiendo PERC?',
      opts: [
        { id: 'a', txt: '35 bits  (de 48 b baja a 4+4+5 = 13 b)', ok: true },
        { id: 'b', txt: '36 bits  (de 48 b baja a 4+4+4 = 12 b)', ok: false },
        { id: 'c', txt: '29 bits  (de 32 b baja a 3 b)', ok: false },
      ],
      explain: '¡10/10! Sin codificar: 16+16+16 = 48 b. Codificado: 4 (A) + 4 (B) + 4 (C) + 1 (PERC) = 13 b. Ahorro = 48 − 13 = 35 bits.',
    },
    {
      tag: 'EX. ENE 2024 · TT#10 y #11',
      q: '¿Qué pareja de términos es FALSA (inventada como distractor) en Unidad de Control?',
      opts: [
        { id: 'a', txt: 'Solapamiento de campos y Micro-bucles', ok: false },
        { id: 'b', txt: 'Virtualización de campos y Nano-PC', ok: true },
        { id: 'c', txt: 'Control residual y Nanoprogramación', ok: false },
      ],
      explain: '¡Cazados los dos fantasmas del examen de enero 2024! Ni existe "Virtualización de campos" ni existe el "Nano-PC".',
    },
    {
      tag: 'EX. 2022 P.13 vs EX. 2018 TT#23',
      q: 'Ancho mínimo de un campo vertical para (15 señales + ninguna) vs (16 señales + ninguna):',
      opts: [
        { id: 'a', txt: '4 bits para 15+Ø  y  5 bits para 16+Ø', ok: true },
        { id: 'b', txt: '5 bits en ambos casos', ok: false },
        { id: 'c', txt: '4 bits en ambos casos', ok: false },
      ],
      explain: '¡Brillante! 15 + 1 (ninguna) = 16 = 2^4 → caben justo en 4 bits. En cambio 16 + 1 = 17 > 16 → exige subir a 5 bits.',
    },
    {
      tag: 'EX. ENE 2023 · TT#9',
      q: 'Dos campos de 5 señales no codificadas son excluyentes entre sí (nunca activos a la vez). Si los solapas:',
      opts: [
        { id: 'a', txt: 'Usas 5b + 1b selector = 6 bits (ahorras 4 b)', ok: true },
        { id: 'b', txt: 'Usas 5 bits en total sin selector (ahorras 5 b)', ok: false },
        { id: 'c', txt: 'Ocupan 11 bits por el demultiplexor', ok: false },
      ],
      explain: '¡Clave de examen! Al solapar dos campos de 5 bits necesitas esos 5 bits compartidos MÁS 1 bit adicional para el DEMUX: 6 bits (10 − 6 = 4 b ahorrados).',
    },
    {
      tag: 'BOLETÍN P.6 · CÁLCULO NANO',
      q: 'MC de 2048 palabras × 117 bits con 512 μinstrucciones únicas (2^9 = 512). ¿Cuánto ocupa μM + nM?',
      opts: [
        { id: 'a', txt: '2048×9 + 512×117 = 78 336 b (ahorra 161 280 b)', ok: true },
        { id: 'b', txt: '2048×10 + 512×117 = 80 384 b', ok: false },
        { id: 'c', txt: '512×9 + 2048×117 = 244 224 b', ok: false },
      ],
      explain: '¡Clavado! Como 512 = 2^9 exacto, el puntero mide 9 bits (no 10). μM = 2048×9 = 18 432 b; nM = 512×117 = 59 904 b.',
    },
    {
      tag: 'PILA · RET vs CALL (P.16 / EX. 2012)',
      q: 'Si CALL X hizo SP←SP−1; M[SP]←PC; PC←X, ¿qué secuencia ejecuta RET (retorno)?',
      opts: [
        { id: 'a', txt: 'MAR←SP; Read+WMFC; PC←MDR; SP←SP+1', ok: true },
        { id: 'b', txt: 'SP←SP−1; MAR←SP; Read+WMFC; PC←MDR', ok: false },
        { id: 'c', txt: 'MAR←PC; Write+WMFC; SP←SP+1', ok: false },
      ],
      explain: '¡Perfecto! La cima de la pila ya apunta al PC guardado: primero lees M[SP] hacia PC y desapilas incrementando SP ← SP + 1.',
    },
  ];

  // Plantilla de señales por grupos para UI
  const SIG_GROUPS = {
    out: { label: 'BUS OUT (máx. 1)', kind: 'out', items: ['R0_out', 'R1_out', 'R2_out', 'R3_out', 'PC_out', 'MDR_out', 'Z_out', 'SP_out', 'IR_out'] },
    in: { label: 'BUS IN (varios)', kind: 'in', items: ['R0_in', 'R1_in', 'R2_in', 'R3_in', 'PC_in', 'IR_in', 'MAR_in', 'MDR_in', 'Y_in', 'SP_in'] },
    alu: { label: 'ALU / MUX / Z', kind: 'alu', items: ['Z_in', 'ALU_ADD', 'ALU_SUB', 'ALU_XOR', 'ALU_DEC', 'ALU_INC', 'MUX_4', 'MUX_1'] },
    mem: { label: 'MEMORIA', kind: 'mem', items: ['Read', 'Write', 'WMFC'] },
    ctrl: { label: 'CONTROL', kind: 'ctrl', items: ['SKIP_IF_Z0', 'END'] },
    busA: { label: 'BUS A (emisor)', kind: 'out', items: ['A_R0', 'A_R1', 'A_R2', 'A_R3'] },
    busB: { label: 'BUS B (emisor)', kind: 'in', items: ['B_R0', 'B_R1', 'B_R2', 'B_R3'] },
    alu3: { label: 'ALU (3 buses)', kind: 'alu', items: ['ALU_ADD', 'ALU_SUB', 'ALU_XOR'] },
    busC: { label: 'BUS C (destino)', kind: 'mem', items: ['C_R0', 'C_R1', 'C_R2', 'C_R3'] },
  };

  const SIG_LABELS = {
    R0_out: 'R0_out', R1_out: 'R1_out', R2_out: 'R2_out', R3_out: 'R3_out',
    PC_out: 'PC_out', MDR_out: 'MDR_out', Z_out: 'Z_out', SP_out: 'SP_out', IR_out: 'IR_out',
    R0_in: 'R0_in', R1_in: 'R1_in', R2_in: 'R2_in', R3_in: 'R3_in',
    PC_in: 'PC_in', IR_in: 'IR_in', MAR_in: 'MAR_in', MDR_in: 'MDR_in', Y_in: 'Y_in', SP_in: 'SP_in',
    Z_in: 'Z_in', ALU_ADD: 'ALU +', ALU_SUB: 'ALU −', ALU_XOR: 'ALU ⊕', ALU_DEC: 'DEC −1', ALU_INC: 'INC +1',
    MUX_4: 'MUX +4', MUX_1: 'MUX +1', Read: 'Read', Write: 'Write', WMFC: 'WMFC',
    SKIP_IF_Z0: 'IF Z=0', END: 'END',
    A_R0: 'A←R0', A_R1: 'A←R1', A_R2: 'A←R2', A_R3: 'A←R3',
    B_R0: 'B←R0', B_R1: 'B←R1', B_R2: 'B←R2', B_R3: 'B←R3',
    C_R0: 'C→R0', C_R1: 'C→R1', C_R2: 'C→R2', C_R3: 'C→R3',
  };

  const MISSIONS = [
    // ===== CAPÍTULO 1 · EL BUS ÚNICO Y LA ALU =====
    {
      id: 'm1_1_move', chapter: 1, code: '1.1', type: 'cpu', mode: '1bus',
      title: 'Primer pulso: R1 ← R0',
      story: 'Mesa 1 del Taller: tienes dos registros sueltos unidos por una pista de cobre.',
      goalText: 'Copia R0 en R1 (0x002A)',
      coach: 'Conecta R0 OUT → R1 IN y pulsa ▶ PULSO. (Toca cualquier chip para saber qué es).',
      par: 1, initCycles: 1, maxCycles: 4,
      showRegs: ['R0', 'R1'],
      newParts: ['R0', 'R1'],
      allowedSignals: ['R0_out', 'R1_out', 'R0_in', 'R1_in'],
      testCases: [
        { regs: { R0: 0x002a, R1: 0x0000 }, ram: {} },
      ],
      check: (sim) => sim.regs.R1 === 0x002a && sim.regs.R0 === 0x002a,
      failHint: 'Necesitas que R0 emita al bus (R0_out) y R1 capture del bus (R1_in).',
      hints: [
        'En el Bus Único, un registro abre su puerta triestado (<code>OUT</code>) y otro captura el dato (<code>IN</code>) en el mismo pulso de reloj.',
        'Activa <code>R0 OUT</code> y <code>R1 IN</code> (tocándolos o arrastrando un cable de OUT a IN) y pulsa <strong>▶ PULSO</strong>.',
        'Solución guía: 1 ciclo basta.',
      ],
      solution: [{ signals: ['R0_out', 'R1_in'] }],
      notebook: ['nb_1bus'],
      summary: 'Acabas de gobernar tu primera microinstrucción: habilitar la salida triestado de <code>R0</code> (<code>R0_out</code>) y activar la carga de <code>R1</code> (<code>R1_in</code>).',
    },
    {
      id: 'm1_2_add', chapter: 1, code: '1.2', type: 'cpu', mode: '1bus',
      title: 'Por qué existen Y y Z',
      story: 'Queremos sumar R0 + R1, ¡pero por un solo cable no caben dos números a la vez!',
      goalText: 'R2 == R0 + R1 (0x000C)',
      coach: 'Guarda R0 en Y (T1), suma Y + R1 hacia Z (T2) y pasa Z a R2 (T3).',
      par: 3, initCycles: 3, maxCycles: 6,
      showRegs: ['R0', 'R1', 'R2'],
      newParts: ['R2', 'Y', 'ALU', 'Z'],
      allowedSignals: ['R0_out', 'R1_out', 'R2_out', 'Z_out', 'R0_in', 'R1_in', 'R2_in', 'Y_in', 'Z_in', 'ALU_ADD'],
      testCases: [
        { regs: { R0: 0x0007, R1: 0x0005, R2: 0x0000 }, ram: {} },
      ],
      check: (sim) => sim.regs.R2 === 0x000c && sim.regs.R0 === 0x0007 && sim.regs.R1 === 0x0005,
      failHint: 'Usa Y para retener R0 en T1, la ALU (Y+R1→Z) en T2 y Z→R2 en T3.',
      hints: [
        'Si activas <code>R0_out</code> y <code>R1_out</code> en el mismo ciclo provocarás un cortocircuito en el Bus Único.',
        'T1: <code>R0_out, Y_in</code> · T2: <code>R1_out, ALU +, Z_in</code> · T3: <code>Z_out, R2_in</code>.',
        'Puedes aplicar la secuencia óptima de 3 ciclos directamente.',
      ],
      solution: [
        { signals: ['R0_out', 'Y_in'] },
        { signals: ['R1_out', 'ALU_ADD', 'Z_in'] },
        { signals: ['Z_out', 'R2_in'] },
      ],
      notebook: ['nb_1bus'],
      summary: '¡Ya nunca olvidarás para qué sirven <code>Y</code> y <code>Z</code>! Sin <code>Y</code> la ALU no tendría dos operandos, y sin <code>Z</code> la salida de la ALU chocaría con el propio Bus Único.',
    },
    {
      id: 'm1_3_prob1', chapter: 1, code: '1.3', type: 'cpu', mode: '1bus',
      title: 'Probl. 1a · Poner R0 a 0 sin Clear',
      story: 'Primer problema clásico del boletín UGR: borrar un registro sin cable de reset.',
      goalText: 'R0 == 0x0000 (2 tests)',
      coach: 'Opera R0 consigo mismo (XOR o RESTA) para que valga 0 sea cual sea el dato inicial.',
      par: 3, initCycles: 3, maxCycles: 6,
      showRegs: ['R0', 'R1'],
      allowedSignals: ['R0_out', 'R1_out', 'Z_out', 'R0_in', 'R1_in', 'Y_in', 'Z_in', 'ALU_SUB', 'ALU_XOR'],
      testCases: [
        { regs: { R0: 0x0015, R1: 0x0033 }, ram: {} },
        { regs: { R0: 0x00a4, R1: 0x0011 }, ram: {} },
      ],
      check: (sim, tc) => sim.regs.R0 === 0 && sim.regs.R1 === tc.regs.R1,
      failHint: 'Opera R0 consigo mismo usando ALU ⊕ o ALU − (sin alterar R1).',
      hints: [
        'Cualquier número restado consigo mismo (<code>A − A</code>) o con XOR consigo mismo (<code>A ⊕ A</code>) da siempre <code>0</code>.',
        'T1: <code>R0_out, Y_in</code> · T2: <code>R0_out, ALU ⊕, Z_in</code> (o <code>ALU −</code>) · T3: <code>Z_out, R0_in</code>.',
        'Aplica la solución guía de 3 ciclos.',
      ],
      solution: [
        { signals: ['R0_out', 'Y_in'] },
        { signals: ['R0_out', 'ALU_XOR', 'Z_in'] },
        { signals: ['Z_out', 'R0_in'] },
      ],
      notebook: ['nb_prob1'],
      summary: 'Dominaste el <strong>Problema 1a</strong> del boletín de UC: tienes las dos formas pedidas en examen (<code>R0 ← R0 ⊕ R0</code> y <code>R0 ← R0 − R0</code>).',
    },
    {
      id: 'm1_4_xor_swap', chapter: 1, code: '1.4', type: 'cpu', mode: '1bus',
      title: 'Probl. 1b y Feb 24 · Swap 3 XOR',
      story: 'No tienes R2 temporal: intercambia R0 y R1 usando solo la magia reversible de XOR.',
      goalText: 'Intercambia R0 ↔ R1 (3↔5)',
      coach: '3 pasos de 3 ciclos: 1) R1←R0⊕R1 (T1-T3) · 2) R0←R0⊕R1 (T4-T6) · 3) R1←R0⊕R1 (T7-T9).',
      par: 9, initCycles: 9, maxCycles: 10,
      showRegs: ['R0', 'R1'],
      allowedSignals: ['R0_out', 'R1_out', 'Z_out', 'R0_in', 'R1_in', 'Y_in', 'Z_in', 'ALU_XOR'],
      testCases: [
        { regs: { R0: 0x0003, R1: 0x0005 }, ram: {} },
        { regs: { R0: 0x00a5, R1: 0x003c }, ram: {} },
      ],
      check: (sim, tc) => sim.regs.R0 === tc.regs.R1 && sim.regs.R1 === tc.regs.R0,
      failHint: 'Repite 3 veces la operación XOR entre R0 y R1 guardando en R1, luego en R0 y por último en R1.',
      hints: [
        '<code>M = R0 ⊕ R1</code> marca qué bits son distintos. Al hacer <code>R0 ⊕ M</code> obtienes el antiguo <code>R1</code>, y luego <code>R1_nuevo ⊕ M</code> recupera el antiguo <code>R0</code>.',
        'T1–T3 (<code>R1←R0⊕R1</code>): <code>R0→Y</code>, <code>Y⊕R1→Z</code>, <code>Z→R1</code>. T4–T6 (<code>R0←R0⊕R1</code>): <code>R0→Y</code>, <code>Y⊕R1→Z</code>, <code>Z→R0</code>.',
        'T7–T9 (<code>R1←R0⊕R1</code>): <code>R0→Y</code>, <code>Y⊕R1→Z</code>, <code>Z→R1</code>. ¡Puedes cargarla con el botón guía y ejecutarla paso a paso para ver el 3 ↔ 5 del examen Feb 2024!',
      ],
      solution: [
        { signals: ['R0_out', 'Y_in'] },
        { signals: ['R1_out', 'ALU_XOR', 'Z_in'] },
        { signals: ['Z_out', 'R1_in'] },
        { signals: ['R0_out', 'Y_in'] },
        { signals: ['R1_out', 'ALU_XOR', 'Z_in'] },
        { signals: ['Z_out', 'R0_in'] },
        { signals: ['R0_out', 'Y_in'] },
        { signals: ['R1_out', 'ALU_XOR', 'Z_in'] },
        { signals: ['Z_out', 'R1_in'] },
      ],
      notebook: ['nb_prob1'],
      summary: '¡Intercambio sin registro auxiliar completado! Acabas de resolver a la vez el <strong>Problema 1b de UC</strong> y el <strong>Problema 1 del examen de Febrero 2024</strong> (<code>3 ↔ 5</code>).',
    },

    // ===== CAPÍTULO 2 · MONTAJE DEL DATAPATH, FETCH Y EJECUCIÓN =====
    {
      id: 'm2_0_datapath', chapter: 2, code: '2.1', type: 'lab_datapath', mode: '1bus',
      title: 'Monta el Datapath de 1 Bus',
      story: 'En Ene 2019, Ene 2020 y Feb 2024 pidieron dibujar esta placa de cero. ¡Suéldala tú mismo!',
      goalText: 'Suelda los 5 chips clave',
      coach: 'Elige una pieza abajo y toca su zócalo correcto en la placa para entender toda la arquitectura.',
      par: 1,
      hints: [
        'A la RAM van dos registros: <strong>MAR</strong> apunta la dirección (Bus Direcciones) y <strong>MDR</strong> intercambia el dato (Bus Datos ↔ Bus Interno).',
        'En la ALU: arriba entra el <strong>MUX (Y / +4)</strong> y abajo sale hacia <strong>Z</strong> (con triestado al Bus).',
        'El chip que captura la instrucción del bus y mete su código de operación en la UC es <strong>IR</strong>.',
      ],
      notebook: ['nb_datapath'],
      summary: '¡Placa base soldada! Ya tienes grabado en la cabeza el esquema exacto de 1 bus que piden dibujar en blanco en los exámenes de 2019, 2020 y 2024.',
    },
    {
      id: 'm2_1_fetch', chapter: 2, code: '2.2', type: 'cpu', mode: '1bus',
      title: 'Construye el ciclo FETCH',
      story: 'Toda instrucción empieza igual: ir a RAM[PC], traer la orden a IR y avanzar PC + 4.',
      goalText: 'IR=0xA412 · PC=0x0104 · END',
      coach: 'Pide RAM[PC] con MAR y Read, espera WMFC, suma +4 al PC con MUX +4 y termina con END.',
      par: 3, initCycles: 3, maxCycles: 7,
      showRegs: ['PC', 'IR', 'MAR', 'MDR'],
      newParts: ['PC', 'IR', 'MAR', 'MDR', 'RAM'],
      showMem: true,
      allowedSignals: ['PC_out', 'MDR_out', 'Z_out', 'PC_in', 'IR_in', 'MAR_in', 'Y_in', 'Z_in', 'ALU_ADD', 'MUX_4', 'Read', 'WMFC', 'END'],
      testCases: [
        { regs: { PC: 0x0100, IR: 0x0000, MAR: 0, MDR: 0 }, ram: { 0x0100: 0xa412 } },
      ],
      check: (sim) => sim.regs.IR === 0xa412 && sim.regs.PC === 0x0104 && sim.regs.MAR === 0x0100 && sim.finished,
      failHint: 'Revisa: MAR←PC, Read+WMFC antes de MDR_out, Z←PC+4→PC y END en el último ciclo.',
      hints: [
        'En T1 aprovecha que <code>PC</code> está en el bus para hacer dos cosas a la vez: <code>MAR ← PC</code> y <code>Z ← PC + 4</code> (con <code>MUX +4</code> y <code>ALU +</code>).',
        'T1: <code>PC_out, MAR_in, MUX +4, ALU +, Z_in</code> · T2: <code>Read, WMFC, Z_out, PC_in</code> · T3: <code>MDR_out, IR_in, END</code>.',
        'También es 100 % válido en 4 ciclos si prefieres no paralelizar.',
      ],
      solution: [
        { signals: ['PC_out', 'MAR_in', 'MUX_4', 'ALU_ADD', 'Z_in'] },
        { signals: ['Read', 'WMFC', 'Z_out', 'PC_in'] },
        { signals: ['MDR_out', 'IR_in', 'END'] },
      ],
      notebook: ['nb_fetch'],
      summary: 'Acabas de microprogramar el <strong>FETCH oficial UGR (2012–2024)</strong>. Recuerda: FETCH es común a todas las instrucciones y <code>WMFC</code> evita leer basura de <code>MDR</code>.',
    },
    {
      id: 'm2_2_rev', chapter: 2, code: '2.3', type: 'lab_rev', mode: '1bus',
      title: 'Ingeniería inversa y cables UC',
      story: 'Examen Ene 2022 P.12 + Tests 2012/2018/2022: lee una traza y audita las patillas de la UC.',
      goalText: '3 pruebas · Radar de la UC',
      coach: 'Pulsa ▶ PASO DEMO para espiar la microsecuencia y marca qué entra y cómo traduce f(IR) la UC.',
      par: 1,
      showRegs: ['R1', 'R2', 'MAR', 'MDR'],
      showMem: true,
      initCase: { regs: { R1: 0x0200, R2: 0x0000, MAR: 0, MDR: 0 }, ram: { 0x0200: 0x0077 } },
      demoSeq: [
        { signals: ['R1_out', 'MAR_in'] },
        { signals: ['Read', 'WMFC'] },
        { signals: ['MDR_out', 'R2_in'] },
      ],
      hints: [
        '<code>R1</code> va a <code>MAR</code> (es un puntero a memoria) y el dato leído en <code>MDR</code> se guarda en <code>R2</code>: es una carga indirecta <strong>LOAD (R1) → R2</strong>.',
        'A la UC ENTRAN: <strong>IR (opcode), Flags y Reloj CLK</strong> (el PC y las señales triestado NO entran).',
        'El circuito que traduce el opcode de <code>IR</code> a dirección inicial del microprograma <code>f(IR)</code> es una <strong>Memoria ROM / PLA</strong> (Ex. 2012 TT#19).',
      ],
      notebook: ['nb_uc_io'],
      summary: '¡Blindado contra 4 preguntas clásicas de test! Dominas ingeniería inversa de lectura indirecta, entradas de la UC y el traductor <code>f(IR)</code> con memoria/PLA.',
    },
    {
      id: 'm2_3_add_ind', chapter: 2, code: '2.4', type: 'cpu', mode: '1bus',
      title: 'ADD (R3), R1 · Indirecto',
      story: 'Suma a R1 el dato guardado en la dirección de RAM apuntada por R3 en solo 4 ciclos.',
      goalText: 'R1 ← R1 + RAM[R3] · END',
      coach: 'Mientras la RAM busca RAM[R3] (Read + WMFC), aprovecha el bus libre para cargar Y ← R1.',
      par: 4, initCycles: 4, maxCycles: 7,
      showRegs: ['R1', 'R3', 'MAR', 'MDR'],
      showMem: true,
      allowedSignals: ['R1_out', 'R3_out', 'MDR_out', 'Z_out', 'R1_in', 'MAR_in', 'Y_in', 'Z_in', 'ALU_ADD', 'Read', 'WMFC', 'END'],
      testCases: [
        { regs: { R3: 0x0300, R1: 0x0006, MAR: 0, MDR: 0 }, ram: { 0x0300: 0x0009 } },
        { regs: { R3: 0x0310, R1: 0x0010, MAR: 0, MDR: 0 }, ram: { 0x0310: 0x0025 } },
      ],
      check: (sim, tc) => sim.regs.R1 === (tc.regs.R1 + tc.ram[tc.regs.R3]) && sim.finished,
      failHint: 'Trae RAM[R3] a MDR (MAR←R3, Read+WMFC), guarda R1 en Y, suma MDR+Y→Z y guarda Z→R1 con END.',
      hints: [
        '<code>Read</code> y <code>WMFC</code> usan el bus externo de memoria, ¡así que el Bus Único interno queda libre en T2 para hacer <code>R1_out, Y_in</code>!',
        'T1: <code>R3_out, MAR_in</code> · T2: <code>Read, WMFC, R1_out, Y_in</code> · T3: <code>MDR_out, ALU +, Z_in</code> · T4: <code>Z_out, R1_in, END</code>.',
        'Aplica la solución guía de 4 ciclos (también se acepta en 5 ciclos con 2 estrellas).',
      ],
      solution: [
        { signals: ['R3_out', 'MAR_in'] },
        { signals: ['Read', 'WMFC', 'R1_out', 'Y_in'] },
        { signals: ['MDR_out', 'ALU_ADD', 'Z_in'] },
        { signals: ['Z_out', 'R1_in', 'END'] },
      ],
      notebook: ['nb_fetch'],
      summary: 'Acabas de bordar <strong>ADD (R3), R1</strong> paralelizando memoria y bus interno como un arquitecto profesional.',
    },
    {
      id: 'm2_4_beq', chapter: 2, code: '2.5', type: 'cpu', mode: '1bus',
      title: 'Examen 2018/19 · BEQ RISC-V',
      story: 'Salto condicional: compara R1 y R2 restándolos y decide con el flag Z si sumas R3 al PC.',
      goalText: 'Si R1==R2: PC+=R3 (2 tests)',
      coach: 'Resta R1 − R2 hacia Z; en T3 activa IF Z=0 (corta si son distintos) y si sigue suma PC + R3.',
      par: 6, initCycles: 6, maxCycles: 8,
      showRegs: ['PC', 'R1', 'R2', 'R3'],
      allowedSignals: ['PC_out', 'R1_out', 'R2_out', 'R3_out', 'Z_out', 'PC_in', 'Y_in', 'Z_in', 'ALU_ADD', 'ALU_SUB', 'SKIP_IF_Z0', 'END'],
      testCases: [
        { regs: { PC: 0x0100, R1: 0x0005, R2: 0x0005, R3: 0x0010 }, ram: {} },
        { regs: { PC: 0x0100, R1: 0x0005, R2: 0x0008, R3: 0x0010 }, ram: {} },
      ],
      check: (sim, tc) => {
        const expectedPc = tc.regs.R1 === tc.regs.R2 ? tc.regs.PC + tc.regs.R3 : tc.regs.PC;
        return sim.regs.PC === expectedPc && sim.finished;
      },
      failHint: 'Tu programa se prueba con R1==R2 (PC→0x0110) y con R1≠R2 (PC→0x0100). Usa IF Z=0 en T3 tras ALU −.',
      hints: [
        'Si <code>R1 == R2</code>, la resta <code>R1 − R2</code> vale <code>0</code> y la ALU enciende el indicador <strong>Flag Z = 1</strong>. Si son distintos, <strong>Flag Z = 0</strong>.',
        'T1: <code>R1_out, Y_in</code> · T2: <code>R2_out, ALU −, Z_in</code> · T3: <code>IF Z=0</code> (vuelve a FETCH si no eran iguales).',
        'T4: <code>PC_out, Y_in</code> · T5: <code>R3_out, ALU +, Z_in</code> · T6: <code>Z_out, PC_in, END</code>.',
      ],
      solution: [
        { signals: ['R1_out', 'Y_in'] },
        { signals: ['R2_out', 'ALU_SUB', 'Z_in'] },
        { signals: ['SKIP_IF_Z0'] },
        { signals: ['PC_out', 'Y_in'] },
        { signals: ['R3_out', 'ALU_ADD', 'Z_in'] },
        { signals: ['Z_out', 'PC_in', 'END'] },
      ],
      notebook: ['nb_branch'],
      summary: 'Superaste el problema completo de <strong>BEQ en RISC-V (Examen 2018/2019)</strong> viendo cómo el flag <code>Z</code> gobierna una microbifurcación real.',
    },

    // ===== CAPÍTULO 3 · MULTIBÚS Y TANENBAUM MIC-1 =====
    {
      id: 'm3_1_3bus', chapter: 3, code: '3.1', type: 'cpu', mode: '3bus',
      title: 'Multibús: 3 ciclos en 1',
      story: 'Estrenamos placa con 3 autopistas paralelas (Buses A, B y C). ¡Adiós a los retenedores Y y Z!',
      goalText: 'R2 == R0 + R1 (en 1 ciclo)',
      coach: 'Conecta A←R0, B←R1, ALU + y C→R2 simultáneamente en T1.',
      par: 1, initCycles: 1, maxCycles: 3,
      showRegs: ['R0', 'R1', 'R2', 'R3'],
      newParts: ['R0', 'R1', 'R2', 'R3', 'ALU'],
      allowedSignals: ['A_R0', 'A_R1', 'A_R2', 'A_R3', 'B_R0', 'B_R1', 'B_R2', 'B_R3', 'ALU_ADD', 'ALU_SUB', 'ALU_XOR', 'C_R0', 'C_R1', 'C_R2', 'C_R3'],
      testCases: [
        { regs: { R0: 0x0014, R1: 0x000c, R2: 0x0000, R3: 0x0000 }, ram: {} },
      ],
      check: (sim) => sim.regs.R2 === 0x0020 && sim.cycleIndex === 1,
      failHint: 'Activa A←R0, B←R1, ALU + y C→R2 todos juntos en T1.',
      hints: [
        'Con un banco de registros de 3 puertos (2 lecturas A/B y 1 escritura C), toda la operación ocurre en 1 único pulso.',
        'Marca <code>A</code> en R0, <code>B</code> en R1, <code>C</code> en R2 y <code>ALU +</code> abajo.',
        'Aplica la solución guía de 1 ciclo.',
      ],
      solution: [{ signals: ['A_R0', 'B_R1', 'ALU_ADD', 'C_R2'] }],
      notebook: ['nb_3bus'],
      summary: 'Lo que en 1 bus costaba 3 ciclos aquí ocurre en <strong>1 solo ciclo</strong> gracias a los buses A, B y C.',
    },
    {
      id: 'm3_2_mic1', chapter: 3, code: '3.2', type: 'lab_mic1', mode: '3bus',
      title: 'Mic-1: φ1..φ4, PERC y H/V',
      story: 'La máquina de Tanenbaum protagoniza los tests de 2019 y Ene 2024. ¡Domina sus 3 secretos!',
      goalText: '3 fases · Rotor Tanenbaum',
      coach: 'Completa las pestañas A (Reloj φ1..φ4), B (PERC y ahorro 35b) y C (Horizontal vs Vertical).',
      par: 1,
      hints: [
        'Pestaña A (Reloj): <strong>φ1</strong> Fetch μinst → <strong>φ2</strong> Buses A/B a latches → <strong>φ3</strong> ALU + Desplazador + MAR → <strong>φ4</strong> Bus C + MBR + siguiente μPC.',
        'Pestaña B (Ex. 2019): Bus C usa <strong>5 bits</strong> (4b + PERC). En total A(4)+B(4)+C(5) = 13 b frente a 48 b sin codificar → <strong>ahorra 35 bits</strong>.',
        'Pestaña C (Ex. Ene 2024): En Vertical <code>pc:=pc+1; rd;</code> se divide en 2 líneas por <strong>falta de paralelismo/expresividad</strong> (12b vs 32b).',
      ],
      notebook: ['nb_3bus', 'nb_mic1_hv'],
      summary: '¡Tanenbaum Mic-1 dominado al 100 %! Tienes cubiertos los 4 subciclos (P.16-17), el ahorro de <code>35 bits</code> con <code>PERC</code> (Ex. 2019) y Horizontal vs Vertical (Ex. Ene 2024).',
    },

    // ===== CAPÍTULO 4 · UC CABLEADA VS ROM Y FORMATOS =====
    {
      id: 'm4_1_hw_vs_mp', chapter: 4, code: '4.1', type: 'lab_hw_mp', mode: 'hw_vs_mp',
      title: 'Cableada (ODE) vs Microprog.',
      story: 'Quema fusibles en una PLA cableada (método ODE) y compárala con una ROM microprogramada.',
      goalText: 'PLA vs ROM + Flujo ODE',
      coach: 'Simula un cambio de ISA en el Canvas, asigna cada cliente y verifica la síntesis ODE.',
      par: 1,
      hints: [
        'Cliente 1 (RISC fijo que busca velocidad pura) → <strong>Cableada (FSM / PLA)</strong>.',
        'Cliente 2 (CISC complejo con actualizaciones de instrucciones) → <strong>Microprogramada (ROM)</strong>.',
        'En el método ODE (teoría p.29): primero defines la <strong>FSM (estados)</strong> y al final obtienes la <strong>tabla de verdad minimizada → layout PLA</strong>.',
      ],
      notebook: ['nb_hw_mp'],
      summary: 'Sabes comparar y justificar UC Cableada (FSM/PLA, flujo ODE de 5 pasos, velocidad RISC) frente a Microprogramada (ROM Wilkes, flexibilidad CISC).',
    },
    {
      id: 'm4_2_pack', chapter: 4, code: '4.2', type: 'lab_pack', mode: 'pack',
      title: 'Campos ROM y Solapamiento',
      story: 'Las preguntas de contar bits en microinstrucciones caen casi todos los años (2018, 2022, 2023, 2024).',
      goalText: '3 retos reales de bits UGR',
      coach: 'Compara 15+Ø vs 16+Ø (A), divide 14 señales en 2 grupos (B) y solapa 5+5 excluyentes (C).',
      par: 1,
      hints: [
        'Reto A: <code>15 señales + Ø = 16 = 2⁴</code> → bastan <strong>4 bits</strong> (Ex. 2022). Pero <code>16 señales + Ø = 17 &gt; 16</code> → exige <strong>5 bits</strong> (Ex. 2018).',
        'Reto B (Ex. 2023 TT#8): 14 señales (máx. 1 de [1..7] y 1 de [8..14]) → cada grupo tiene 7 + Ø = 8 = 2³ → <strong>3 + 3 = 6 bits</strong> exactos.',
        'Reto C (Ex. 2023 TT#9): Solapar dos campos de 5b excluyentes usa <strong>5b + 1b DEMUX = 6 bits</strong> (ahorra 4b). Horizontal = <strong>Poca codificación</strong>.',
      ],
      notebook: ['nb_pack'],
      summary: '¡Inmune a todas las trampas de codificación y solapamiento de UGR! Nunca confundirás <code>15+Ø (4b)</code> con <code>16+Ø (5b)</code> ni olvidarás el bit del DEMUX al solapar.',
    },

    // ===== CAPÍTULO 5 · NANOPROGRAMACIÓN Y CONTROL RESIDUAL =====
    {
      id: 'm5_1_nano', chapter: 5, code: '5.1', type: 'lab_nano', mode: 'nano',
      title: 'Prensa Nano (M68k + Ex. 2024)',
      story: 'Cuando muchas microinstrucciones anchas se repiten, ¡sustitúyelas por punteros cortos a un diccionario nM!',
      goalText: 'M68000 y Examen 23/01/2024',
      coach: 'Ajusta los bits del puntero ⌈log₂(U)⌉ en ambos casos reales y activa el secuenciamiento μPC implícito.',
      par: 1,
      hints: [
        'Si metieras direcciones de salto explícitas distintas en cada fila, casi ninguna palabra sería idéntica: por eso usamos <strong>μPC implícito</strong>.',
        'Motorola 68000 (<code>640×70, U=280</code>): <code>2⁸=256 &lt; 280 ≤ 512=2⁹</code> → puntero <strong>9 bits</strong> (<code>25 360 b</code>, ahorra <code>19 440 b</code>).',
        'Examen 23/01/2024 (<code>1800×100, U=300</code>): <code>2⁸=256 &lt; 300 ≤ 512=2⁹</code> → puntero <strong>9 bits</strong> (<code>46 200 b</code>, ahorra <code>133 800 b</code>).',
      ],
      notebook: ['nb_nano'],
      summary: 'Clavaste los cálculos y el esquema de 2 niveles (<code>μM → nM</code>) tanto del Motorola 68000 como del <strong>Problema 3b del Examen 23/01/2024</strong>.',
    },
    {
      id: 'm5_2_residual', chapter: 5, code: '5.2', type: 'lab_residual', mode: 'residual',
      title: 'Control Residual (Ex. 2024)',
      story: '50 microprogramas de 9 líneas son idénticos salvo la operación ALU en la línea 5. ¡Fúndelos!',
      goalText: '450 → 59 μinst (−39 100 b)',
      coach: 'Extrae la μSubrutina común (con pila en μPC), conecta el Registro de Control Residual y calcula el total.',
      par: 1,
      hints: [
        'En lugar de repetir 50 veces 9 líneas (450 μinst), guardas <strong>1 sola μSubrutina de 9 líneas</strong>.',
        'Cada una de las 50 instrucciones ejecuta <strong>1 μinstrucción</strong> que carga su código ALU en el <strong>Registro de Control Residual</strong> y llama a la μSubrutina: <code>9 + 50 = 59 μinst</code>.',
        'Ahorras <code>450 − 59 = 391 μinst × 100 b = 39 100 bits</code> → Memoria final = <code>180 000 − 39 100 = 140 900 bits</code>.',
      ],
      notebook: ['nb_residual'],
      summary: '¡Resuelto al milímetro el apartado (a) del <strong>Examen 23/01/2024</strong> y comprendido el papel del Registro de Control Residual y la pila del <code>μPC</code>!',
    },

    // ===== CAPÍTULO 6 · PILA Y SIMULACRO OFICIAL UGR 10/10 =====
    {
      id: 'm6_1_call', chapter: 6, code: '6.1', type: 'cpu_final', mode: '1bus',
      title: 'Pila CALL X + Auditoría 2024',
      story: 'Microprograma una llamada a subrutina real en la pila de RAM (SP-- · M[SP]←PC · PC←R3).',
      goalText: 'CALL X en CPU + 2 tests 2024',
      coach: 'Decrementa SP, guarda PC en RAM[SP], salta PC←R3 con END y completa la pestaña 2 (Auditoría).',
      par: 4, initCycles: 4, maxCycles: 7,
      showRegs: ['PC', 'SP', 'R3', 'MAR', 'MDR'],
      newParts: ['SP'],
      showMem: true,
      allowedSignals: ['SP_out', 'PC_out', 'R3_out', 'Z_out', 'SP_in', 'PC_in', 'MAR_in', 'MDR_in', 'Z_in', 'ALU_DEC', 'Write', 'WMFC', 'END'],
      testCases: [
        { regs: { PC: 0x0104, SP: 0x0400, R3: 0x0250, MAR: 0, MDR: 0 }, ram: {} },
        { regs: { PC: 0x0208, SP: 0x0500, R3: 0x0320, MAR: 0, MDR: 0 }, ram: {} },
      ],
      check: (sim, tc) => {
        const newSp = (tc.regs.SP - 1) & 0xffff;
        return sim.regs.SP === newSp && sim.ram[newSp] === tc.regs.PC && sim.regs.PC === tc.regs.R3 && sim.finished;
      },
      failHint: 'Orden de CALL X: decrementar SP, apuntar MAR al nuevo SP, cargar PC en MDR, Write+WMFC y saltar PC←R3 con END.',
      hints: [
        'T1: <code>SP_out, DEC −1, Z_in</code> · T2: <code>Z_out, SP_in, MAR_in</code> · T3: <code>PC_out, MDR_in</code> · T4: <code>Write, WMFC, R3_out, PC_in, END</code>.',
        'Toca la pestaña superior <strong>2. AUDITORÍA 2024</strong>: Nanoprogramación (<code>46 200 b</code>) ocupa mucho menos que Control Residual (<code>140 900 b</code>).',
        'El término trampa que NO existe en EC es <strong>Nano-PC</strong>.',
      ],
      solution: [
        { signals: ['SP_out', 'ALU_DEC', 'Z_in'] },
        { signals: ['Z_out', 'SP_in', 'MAR_in'] },
        { signals: ['PC_out', 'MDR_in'] },
        { signals: ['Write', 'WMFC', 'R3_out', 'PC_in', 'END'] },
      ],
      notebook: ['nb_residual'],
      summary: '¡Microprogramaste <strong>CALL X</strong> con escritura real en la pila de RAM y cerraste la comparativa del examen 2024!',
    },
    {
      id: 'm6_2_exam', chapter: 6, code: '6.2', type: 'lab_exam', mode: 'exam',
      title: 'Simulacro Oficial UGR 10/10',
      story: 'Máquina final de certificación: 8 preguntas reales de exámenes UGR (2012–2024) sin salir del taller.',
      goalText: 'Supera las 8 pruebas (8/8)',
      coach: 'Responde cada reto real: CHIPPI te mostrará al instante la justificación exacta para sacar el 10.',
      par: 1,
      hints: [
        'Lee la etiqueta de año arriba: cada reto sale directamente de un examen ordinario/extraordinario UGR o del boletín.',
        'Si fallas una opción, CHIPPI te explica el porqué sin penalizarte para que el concepto quede grabado a fuego.',
        'Completa las 8 tarjetas y pulsa <strong>✓ CERTIFICAR 10/10 UGR</strong>.',
      ],
      notebook: ['nb_1bus', 'nb_prob1', 'nb_datapath', 'nb_fetch', 'nb_uc_io', 'nb_branch', 'nb_3bus', 'nb_mic1_hv', 'nb_hw_mp', 'nb_pack', 'nb_nano', 'nb_residual'],
      summary: '🏆 <strong>¡CERTIFICACIÓN CATEDRÁTICO 10/10 COMPLETADA!</strong> Has superado de principio a fin todos los problemas, trazas, diseños de datapath, cálculos de memoria de control y trampas de test del Bloque 03 de la UGR.',
    },
  ];

  PB.CHAPTERS = CHAPTERS;
  PB.NOTEBOOK = NOTEBOOK;
  PB.EXAM_DRILL = EXAM_DRILL;
  PB.MISSIONS = MISSIONS;
  PB.SIG_GROUPS = SIG_GROUPS;
  PB.SIG_LABELS = SIG_LABELS;
})(typeof window !== 'undefined' ? window : globalThis);

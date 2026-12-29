(function (root) {
  'use strict';
  const PB = (root.PulseBoard = root.PulseBoard || {});

  // ===== Paleta alegre GBA / Stardew / Nintendo =====
  const INK = '#2b2238';
  const PAL = {
    '.': null,
    'k': '#2b2238', // contorno cálido
    'w': '#fff8e7', // crema
    's': '#dce6ef', // plata clara
    'm': '#9fb2c4', // plata media
    'd': '#697b8f', // sombra cuerpo
    'b': '#55aef7', // cielo visor / chip
    'B': '#2f7bc4', // cielo oscuro
    'c': '#a8f0ff', // brillo visor
    'g': '#ffbe0b', // dorado
    'G': '#d49000', // dorado oscuro
    'r': '#ff6b6b', // coral / rojo alegre
    'R': '#c94444', // coral oscuro
    'p': '#ff99b8', // mejillas rosadas
    'v': '#52d198', // verde menta / hoja
    'V': '#2a9d6f', // verde hoja oscuro
    't': '#c9864c', // terracota / maceta
    'T': '#8f582c', // sombra maceta
    'l': '#9b72f2', // lavanda
    'y': '#fff176', // rayo / destello
    'f': '#ffd8b8', // piel cálida Dra. Ada
  };

  function bakeSprite(rows) {
    const h = rows.length;
    const w = rows[0].length;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d');
    for (let y = 0; y < h; y++) {
      const row = rows[y];
      for (let x = 0; x < w; x++) {
        const col = PAL[row[x]];
        if (col) {
          g.fillStyle = col;
          g.fillRect(x, y, 1, 1);
        }
      }
    }
    return c;
  }

  // ===== Sprites Pixel Art hechos a mano (con frames de animación 2-3 cuadros!) =====
  const RAW = {
    chippi_idle: [
      '......kkk.......',
      '.....kgggk......',
      '......kkk.......',
      '.......k........',
      '..kkkkkkkkkkkk..',
      '.kwwwwwwwwwwwwk.',
      '.kwkbbbbbbbbkwk.',
      'kkwkbckbbkcbkwkk',
      'kgwkbkbbbkbbkwgk',
      '.kwkbbbbbbbbkwk.',
      '.kwpwwwwwwwwpwk.',
      '.ksssssrrsssssk.',
      '.kmmmmmmmmmmmmk.',
      '..kkkkkkkkkkkk..',
      '...kgk....kgk...',
      '...kkk....kkk...',
    ],
    chippi_idle_2: [
      '......kkk.......',
      '.....kygyk......',
      '......kkk.......',
      '.......k........',
      '..kkkkkkkkkkkk..',
      '.kwwwwwwwwwwwwk.',
      '.kwkbbbbbbbbkwk.',
      'kkwkbbbbbbbbkwkk',
      'kgwkbkkbbkkbkwgk',
      '.kwkbbbbbbbbkwk.',
      '.kwpwwwwwwwwpwk.',
      '.ksssssvvsssssk.',
      '.kmmmmmmmmmmmmk.',
      '..kkkkkkkkkkkk..',
      '...kgk....kgk...',
      '...kkk....kkk...',
    ],
    chippi_happy: [
      '......kkk.......',
      '.....kgggk......',
      '......kkk.......',
      '.......k........',
      '..kkkkkkkkkkkk..',
      '.kwwwwwwwwwwwwk.',
      '.kwkbbbbbbbbkwk.',
      'kkwkbbkbbkbbkwkk',
      'kgwkbkckkckbkwgk',
      '.kwkbbbbbbbbkwk.',
      '.kwpwwkwwkwwpwk.',
      '.kssssskksssssk.',
      '.kmmmmmmmmmmmmk.',
      '..kkkkkkkkkkkk..',
      '..kgk......kgk..',
      '..kkk......kkk..',
    ],
    chippi_happy_2: [
      '.....kyyyk......',
      '.....kygyk......',
      '......kkk.......',
      '.......k........',
      '..kkkkkkkkkkkk..',
      'kkwwwwwwwwwwwwkk',
      'kgwkbbbbbbbbkwgk',
      '.kwkbbkbbkbbkwk.',
      '.kwkbkckkckbkwk.',
      '.kwkbbbbbbbbkwk.',
      '.kwpwwkkkkwwpwk.',
      '.ksssssvvsssssk.',
      '.kmmmmmmmmmmmmk.',
      '..kkkkkkkkkkkk..',
      '...kgk....kgk...',
      '...kkk....kkk...',
    ],
    chippi_think: [
      '......kkk.......',
      '.....kgggk......',
      '......kkk.......',
      '.......k........',
      '..kkkkkkkkkkkk..',
      '.kwwwwwwwwwwwwk.',
      '.kwkbbbbbbbbkwk.',
      'kkwkbbkbbkbbkwkk',
      'kgwkbkbbbbkbkwgk',
      '.kwkbbbbbbbbkwk.',
      '.kwpwwwwkwwwpwk.',
      '.kssssskksssssk.',
      '.kmmmmmmmmmmmmk.',
      '..kkkkkkkkkkkk..',
      '...kgk....kgk...',
      '...kkk....kkk...',
    ],
    chippi_think_2: [
      '......kkk.......',
      '.....klglk......',
      '......kkk.......',
      '.......k........',
      '..kkkkkkkkkkkk..',
      '.kwwwwwwwwwwwwk.',
      '.kwkbbbbbbbbkwk.',
      'kkwkbbbkbbbkcwkk',
      'kgwkbbkbbbkbbwgk',
      '.kwkbbbbbbbbkwk.',
      '.kwpwwwkkwwwpwk.',
      '.ksssssllsssssk.',
      '.kmmmmmmmmmmmmk.',
      '..kkkkkkkkkkkk..',
      '...kgk....kgk...',
      '...kkk....kkk...',
    ],
    chippi_shock: [
      '......kkk.......',
      '.....krrrk......',
      '......kkk.......',
      '.......k........',
      '..kkkkkkkkkkkk..',
      '.kwwwwwwwwwwwwk.',
      '.kwkrrrrrrrrkwk.',
      'kkwkrykrrkyrkwkk',
      'krwkrryrryrrkwrk',
      '.kwkrykrrkyrkwk.',
      '.kwpwwkrrkwwpwk.',
      '.kssssskksssssk.',
      '.kmmmmmmmmmmmmk.',
      '..kkkkkkkkkkkk..',
      '..krk......krk..',
      '..kkk......kkk..',
    ],
    chippi_shock_2: [
      '.....kyyyk......',
      '.....kyryk......',
      '......kkk.......',
      '.......k........',
      '..kkkkkkkkkkkk..',
      'kkwwwwwwwwwwwwkk',
      'krwkyyyyyyyykwyk',
      '.kwkyrkyykyrkwk.',
      '.kwkyyryyryykwk.',
      '.kwkyrkyykyrkwk.',
      '.kwpwwkkkkwwpwk.',
      '.ksssssrrsssssk.',
      '.kmmmmmmmmmmmmk.',
      '..kkkkkkkkkkkk..',
      '...krk....krk...',
      '...kkk....kkk...',
    ],
    chippi_cool: [
      '...k..kkk..k....',
      '...kgkgggkkgk...',
      '...kggggggggk...',
      '..kkkkkkkkkkkk..',
      '.kwwwwwwwwwwwwk.',
      '.kwkbbbbbbbbkwk.',
      'kkwkkkkkkkkkkwkk',
      'kgwkckkbbkckkwgk',
      '.kwkkkkkkkkkkwk.',
      '.kwpwwwwwwwwpwk.',
      '.kssssskksssssk.',
      '.kmmmmmmmmmmmmk.',
      '..kkkkkkkkkkkk..',
      '...kgk....kgk...',
      '...kkk....kkk...',
      '................',
    ],
    chippi_cool_2: [
      '...k..kkk..k....',
      '...kykygykkyk...',
      '...kggggggggk...',
      '..kkkkkkkkkkkk..',
      '.kwwwwwwwwwwwwk.',
      '.kwkbbbbbbbbkwk.',
      'kkwkkkkkkkkkkwkk',
      'kgwkkckbbkkckwgk',
      '.kwkkkkkkkkkkwk.',
      '.kwpwwwkkwwwpwk.',
      '.ksssssggsssssk.',
      '.kmmmmmmmmmmmmk.',
      '..kkkkkkkkkkkk..',
      '..kgk......kgk..',
      '..kkk......kkk..',
      '................',
    ],
    plant: [
      '.....vv.....',
      '...vvvVvv...',
      '..vVv..vvv..',
      '..vVvv.vVv..',
      '...vVVvVv...',
      '....vVVv....',
      '..kkkkkkkk..',
      '.kttttttttk.',
      '.kTTTTTTTTk.',
      '..kttttttk..',
      '..kttTTttk..',
      '...kTTTTk...',
      '...kkkkkk...',
      '............',
    ],
    plant_2: [
      '....pr.vv...',
      '...vvvVvVv..',
      '..vVv...vv..',
      '..vVvv.vVv..',
      '...vVVvVv...',
      '....vVVv....',
      '..kkkkkkkk..',
      '.kttttttttk.',
      '.kTTTTTTTTk.',
      '..kttttttk..',
      '..kttTTttk..',
      '...kTTTTk...',
      '...kkkkkk...',
      '............',
    ],
    star_on: [
      '.....k.....',
      '....kgk....',
      '....kgk....',
      '.kkkgggk...',
      'kggyyggggk.',
      '.kggggggk..',
      '..kgGGgk...',
      '.kgk..kgk..',
      '.kkk..kkk..',
      '...........',
      '...........',
    ],
    star_off: [
      '.....k.....',
      '....kmk....',
      '....kmk....',
      '.kkkmmmk...',
      'kmmssmmmmk.',
      '.kmmmmmmk..',
      '..kmddmk...',
      '.kmk..kmk..',
      '.kkk..kkk..',
      '...........',
      '...........',
    ],
    gem: [
      '..kkkk..',
      '.kcbcck.',
      'kccbbBbk',
      'kcbBBBbk',
      '.kBBBBk.',
      '..kkkk..',
    ],
    gem_gold: [
      '..kkkk..',
      '.kygyyk.',
      'kyyggGgk',
      'kygGGGgk',
      '.kGGGGk.',
      '..kkkk..',
    ],
    gem_mint: [
      '..kkkk..',
      '.kwvwwk.',
      'kwwvvVvk',
      'kwvVVVvk',
      '.kVVVVk.',
      '..kkkk..',
    ],
    bolt: [
      '....kkk...',
      '...kyyk...',
      '..kyyk....',
      '.kyyyyyk..',
      '..kggyk...',
      '...kgyk...',
      '..kyk.....',
      '..kk......',
    ],
    lock: [
      '..kkkk..',
      '.kssssk.',
      '.ks..sk.',
      'kkkkkkkk',
      'kggggggk',
      'kgGkkGgk',
      'kgGkkGgk',
      'kGGGGGGk',
      'kkkkkkkk',
    ],
    gear_1: [
      '..k..k..',
      '.kggggk.',
      'kggkkggk',
      '.kgkkgg.',
      '.kggkgk.',
      'kggkkggk',
      '.kggggk.',
      '..k..k..',
    ],
    gear_2: [
      '.k....k.',
      '..kggk..',
      '.kgkkgg.',
      'kggkkgkk',
      'kkggkggk',
      '.ggkgk..',
      '..kggk..',
      '.k....k.',
    ],
    trophy: [
      '.kkkkkk.',
      'kggggggk',
      'kygggggk',
      '.kggggk.',
      '..kGGk..',
      '..kGGk..',
      '.kggggk.',
      '.kkkkkk.',
    ],
    fuse_ok: [
      'kkkkkkkk',
      'ksggggsk',
      'ksyyyyyk',
      'kkkkkkkk',
    ],
    fuse_burnt: [
      'kkk..kkk',
      'krk..krk',
      'kRk..kRk',
      'kkk..kkk',
    ],
    ada_idle: [
      '....kkkkkkkk....',
      '...kTTTTTTTTk...',
      '..kTTggggggTTk..',
      '..kTgkcckgckTk..',
      '..kTTggggggTTk..',
      '..kTTffffffTTk..',
      '..kTfkfkkfkfTk..',
      '..kTfpfkkfpfTk..',
      '..kTTffkkffTTk..',
      '...kkffffffkk...',
      '..kwwkllllkwwk..',
      '.kwwwkwllwkwwwk.',
      '.kwwwkwwwwkwwwk.',
      '.kssskwbbwksssk.',
      '..kkkkkkkkkkkk..',
      '................',
    ],
    ada_talk: [
      '....kkkkkkkk....',
      '...kTTTTTTTTk...',
      '..kTTggggggTTk..',
      '..kTgkcckgckTk..',
      '..kTTggggggTTk..',
      '..kTTffffffTTk..',
      '..kTfkfkkfkfTk..',
      '..kTfpffffpfTk..',
      '..kTTfkrrkfTTk..',
      '...kkffkkffkk...',
      '..kwwkllllkwwk..',
      '.kwwwkwllwkwwwk.',
      '.kwwwkwwwwkwwwk.',
      '.kssskwbbwksssk.',
      '..kkkkkkkkkkkk..',
      '................',
    ],
    ada_happy: [
      '....kkkkkkkk....',
      '...kTTTTTTTTk...',
      '..kTTgyggygTTk..',
      '..kTgkcckgckTk..',
      '..kTTggggggTTk..',
      '..kTTffffffTTk..',
      '..kTfkkffkkfTk..',
      '..kTfpffffpfTk..',
      '..kTTfkkkkfTTk..',
      '...kkffffffkk...',
      '..kwwkllllkwwk..',
      '.kwwwkwllwkwwwk.',
      '.kwwwkwwwwkwwwk.',
      '.kssskwvvvksssk.',
      '..kkkkkkkkkkkk..',
      '................',
    ],
    ada_warn: [
      '....kkkkkkkk....',
      '...kTTTTTTTTk...',
      '..kTTgrggrgTTk..',
      '..kTgkcckgckTk..',
      '..kTTggggggTTk..',
      '..kTTffffffTTk..',
      '..kTfkfkkfkfTk..',
      '..kTfprffrpfTk..',
      '..kTTffrrffTTk..',
      '...kkffffffkk...',
      '..kwwkllllkwwk..',
      '.kwwwkwllwkwwwk.',
      '.kwwwkwwwwkwwwk.',
      '.kssskwrrwksssk.',
      '..kkkkkkkkkkkk..',
      '................',
    ],
  };

  const SPR = {};
  for (const k of Object.keys(RAW)) SPR[k] = bakeSprite(RAW[k]);

  function drawSprite(ctx, name, x, y, scale, flipX) {
    const img = SPR[name];
    if (!img) return;
    const sc = scale || 3;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    if (flipX) {
      ctx.translate(Math.round(x + img.width * sc), Math.round(y));
      ctx.scale(-1, 1);
      ctx.drawImage(img, 0, 0, img.width * sc, img.height * sc);
    } else {
      ctx.drawImage(img, Math.round(x), Math.round(y), img.width * sc, img.height * sc);
    }
    ctx.restore();
  }

  function drawChippi(ctx, mood, x, y, scale, time) {
    const m = mood || 'idle';
    const t = time || 0;
    const rate = m === 'shock' ? 10 : m === 'happy' ? 4.5 : 2.2;
    const frame2 = (Math.floor(t * rate) % 2) === 1;
    const key = frame2 && SPR[`chippi_${m}_2`] ? `chippi_${m}_2` : `chippi_${m}`;
    const bob = m === 'happy' || m === 'cool' ? Math.round(Math.sin(t * 7) * 1.5) : 0;
    drawSprite(ctx, key, x, y + bob, scale || 3);
  }

  function drawAda(ctx, mood, x, y, scale, time) {
    const m = mood || 'idle';
    const t = time || 0;
    let key = 'ada_idle';
    if (m === 'talk') key = (Math.floor(t * 9) % 2 === 0) ? 'ada_talk' : 'ada_idle';
    else if (m === 'happy' || m === 'cool') key = 'ada_happy';
    else if (m === 'warn' || m === 'shock') key = 'ada_warn';
    const bob = (m === 'happy' || m === 'cool' || m === 'talk') ? Math.round(Math.sin(t * 6) * 1.2) : 0;
    drawSprite(ctx, key, x, y + bob, scale || 3);
  }

  // ===== Trazas de cobre PCB para corriente animada =====
  function getTraces(px, py, pw) {
    return [
      [[px + 10, py + 72], [px + 66, py + 72], [px + 86, py + 92], [px + 86, py + 240]],
      [[px + pw - 10, py + 62], [px + pw - 62, py + 62], [px + pw - 86, py + 86], [px + pw - 86, py + 220]],
      [[px + 16, py + 210], [px + 54, py + 210], [px + 74, py + 190]],
      [[px + pw - 16, py + 220], [px + pw - 50, py + 220], [px + pw - 74, py + 196]],
    ];
  }

  let bgCache = null;
  let bgKey = '';

  function getWorkshopBg(w, h) {
    const key = `${Math.round(w)}x${Math.round(h)}`;
    if (bgCache && bgKey === key) return bgCache;
    bgKey = key;

    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w));
    c.height = Math.max(1, Math.round(h));
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = false;

    // 1. Mesa de madera cálida pixelada (borde exterior)
    g.fillStyle = '#d39358';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#c48349';
    for (let y = 0; y < h; y += 22) {
      g.fillRect(0, y, w, 3);
    }
    g.fillStyle = '#e0a46a';
    for (let i = 0; i < 16; i++) {
      const yy = (i * 47) % h;
      g.fillRect((i * 73) % w, yy, 26, 2);
    }

    // 2. Placa PCB verde pradera luminosa en el centro
    const pad = 6;
    const px = pad, py = pad, pw = w - pad * 2, ph = h - pad * 2;
    g.fillStyle = INK;
    g.fillRect(px - 2, py - 2, pw + 4, ph + 4);
    g.fillStyle = '#3c916b';
    g.fillRect(px, py, pw, ph);

    // Baldosas pixel art sutiles
    const tile = 24;
    for (let ty = py; ty < py + ph; ty += tile) {
      for (let tx = px; tx < px + pw; tx += tile) {
        if (((Math.floor(tx / tile) + Math.floor(ty / tile)) % 2) === 0) {
          g.fillStyle = '#449d75';
          g.fillRect(tx, ty, Math.min(tile, px + pw - tx), Math.min(tile, py + ph - ty));
        }
      }
    }

    // Pistas de cobre en 45 grados
    g.strokeStyle = '#62ba8c';
    g.lineWidth = 3;
    const traces = getTraces(px, py, pw);
    for (const pts of traces) {
      g.beginPath();
      g.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
      g.stroke();
      const end = pts[pts.length - 1];
      g.fillStyle = INK;
      g.fillRect(end[0] - 5, end[1] - 5, 10, 10);
      g.fillStyle = '#f4c95d';
      g.fillRect(end[0] - 3, end[1] - 3, 6, 6);
      g.fillStyle = '#3c916b';
      g.fillRect(end[0] - 1, end[1] - 1, 2, 2);
    }

    // Tornillos de latón pixelados en esquinas
    const bolts = [[px + 12, py + 12], [px + pw - 18, py + 12]];
    for (const [bx, by] of bolts) {
      g.fillStyle = INK;
      g.fillRect(bx - 2, by - 2, 10, 10);
      g.fillStyle = '#ffbe0b';
      g.fillRect(bx, by, 6, 6);
      g.fillStyle = '#fff1a8';
      g.fillRect(bx, by, 2, 2);
      g.fillStyle = INK;
      g.fillRect(bx + 1, by + 2, 4, 2);
    }

    bgCache = c;
    return c;
  }

  // Escenario vivo con olas de corriente por el cobre, iluminación cálida, planta animada y trofeos
  function drawWorkshopStage(ctx, w, h, time, completedChaps, opts) {
    ctx.drawImage(getWorkshopBg(w, h), 0, 0);
    const pad = 6;
    const px = pad, py = pad, pw = w - pad * 2;
    const t = time || 0;

    // 1. Olas de corriente dorada viajando suavemente por las pistas de cobre
    const traces = getTraces(px, py, pw);
    traces.forEach((pts, idx) => {
      const u = ((t * 0.45 + idx * 0.27) % 1);
      const segs = pts.length - 1;
      const sIdx = Math.min(segs - 1, Math.floor(u * segs));
      const localU = (u * segs) - sIdx;
      const ax = pts[sIdx][0] + (pts[sIdx + 1][0] - pts[sIdx][0]) * localU;
      const ay = pts[sIdx][1] + (pts[sIdx + 1][1] - pts[sIdx][1]) * localU;
      ctx.fillStyle = '#ffe58f';
      ctx.fillRect(Math.round(ax) - 2, Math.round(ay) - 2, 4, 4);
    });

    // 2. Halo cálido de lámpara de taller arriba a la izquierda (pixel-stepped suave)
    ctx.save();
    ctx.globalAlpha = 0.07 + Math.sin(t * 1.8) * 0.02;
    ctx.fillStyle = '#fff6c4';
    ctx.fillRect(px + 2, py + 2, 110, 56);
    ctx.fillRect(px + 2, py + 2, 68, 92);
    ctx.restore();

    // 3. Macetita animada (florece cuando has completado al menos 1 capítulo)
    if (!opts || opts.showPlant !== false) {
      const hasFlower = (completedChaps && completedChaps.length > 0) || (Math.floor(t * 1.2) % 4 === 0);
      const plantKey = hasFlower && (Math.floor(t * 1.5) % 2 === 0) ? 'plant_2' : 'plant';
      drawSprite(ctx, plantKey, px + pw - 38, py + 16, 2);
    }

    // 4. Mini-insignias doradas de capítulos superados en el borde superior de la PCB
    if (completedChaps && completedChaps.length > 0) {
      completedChaps.forEach((ch, i) => {
        const tx = px + pw - 56 - i * 16;
        const ty = py + 3;
        if (tx > w - 68) return;
        drawSprite(ctx, 'trophy', tx, ty, 1.5);
      });
    }
  }

  // ===== Helpers de dibujo pixel-art =====
  function drawPixelPanel(ctx, x, y, w, h, fill, shadow) {
    const rx = Math.round(x), ry = Math.round(y), rw = Math.round(w), rh = Math.round(h);
    const sh = shadow !== undefined ? shadow : 3;
    if (sh > 0) {
      ctx.fillStyle = INK;
      ctx.fillRect(rx, ry + sh, rw, rh);
    }
    ctx.fillStyle = INK;
    ctx.fillRect(rx, ry, rw, rh);
    ctx.fillStyle = fill || '#fff8e7';
    ctx.fillRect(rx + 2, ry + 2, rw - 4, rh - 4);
  }

  const BTN_PALS = {
    coral:    { face: '#ff6b6b', hi: '#ff9e9e', sh: '#d94848', txt: '#ffffff' },
    mint:     { face: '#52d198', hi: '#9ef0cb', sh: '#2a9d6f', txt: INK },
    sky:      { face: '#55aef7', hi: '#9bd2ff', sh: '#2f7bc4', txt: '#ffffff' },
    sun:      { face: '#ffbe0b', hi: '#ffe17d', sh: '#d49000', txt: INK },
    lavender: { face: '#9b72f2', hi: '#c9b0ff', sh: '#6c46bd', txt: '#ffffff' },
    cream:    { face: '#fff8e7', hi: '#ffffff', sh: '#e0cfa9', txt: INK },
    red:      { face: '#ff4757', hi: '#ff8a95', sh: '#c22937', txt: '#ffffff' },
    slate:    { face: '#d8cfc0', hi: '#ede6d8', sh: '#b3a792', txt: '#5b4f66' },
  };

  function drawPixelBtn(ctx, x, y, w, h, label, colorKey, pressed, opts) {
    ctx.save();
    const o = opts || {};
    const p = BTN_PALS[colorKey] || BTN_PALS.cream;
    const rx = Math.round(x), ry = Math.round(y), rw = Math.round(w), rh = Math.round(h);
    const dy = pressed ? 2 : 0;

    if (!pressed) {
      ctx.fillStyle = INK;
      ctx.fillRect(rx, ry + 3, rw, rh);
    }

    // Halo verde esmeralda si es un pin IN válido durante drag-cable!
    if (o.validDrop) {
      ctx.fillStyle = '#9ef0cb';
      ctx.fillRect(rx - 3, ry + dy - 3, rw + 6, rh + 6);
    } else if (o.invalidDrop) {
      ctx.fillStyle = '#ff9e9e';
      ctx.fillRect(rx - 2, ry + dy - 2, rw + 4, rh + 4);
    }

    ctx.fillStyle = INK;
    ctx.fillRect(rx, ry + dy, rw, rh);

    ctx.fillStyle = p.face;
    ctx.fillRect(rx + 2, ry + dy + 2, rw - 4, rh - 4);

    ctx.fillStyle = p.hi;
    ctx.fillRect(rx + 2, ry + dy + 2, rw - 4, 3);
    ctx.fillStyle = p.sh;
    ctx.fillRect(rx + 2, ry + dy + rh - 5, rw - 4, 3);

    if (o.active) {
      ctx.strokeStyle = '#fff8e7';
      ctx.lineWidth = 2;
      ctx.strokeRect(rx - 1, ry + dy - 1, rw + 2, rh + 2);
    }

    if (o.led !== undefined) {
      ctx.fillStyle = INK;
      ctx.fillRect(rx + 5, ry + dy + Math.round(rh / 2) - 4, 7, 7);
      ctx.fillStyle = o.led ? '#fff176' : '#5b4f66';
      ctx.fillRect(rx + 6, ry + dy + Math.round(rh / 2) - 3, 5, 5);
    }

    ctx.fillStyle = p.txt;
    ctx.font = `900 ${o.fontSize || 10.5}px ui-monospace, Menlo, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const tx = o.led !== undefined ? rx + rw / 2 + 4 : rx + rw / 2;
    ctx.fillText(label, tx, ry + dy + rh / 2 + 0.5);
    ctx.restore();
  }

  function chipColorFor(name) {
    if (['PC', 'IR', 'SP'].includes(name)) return BTN_PALS.lavender;
    if (['MAR', 'MDR'].includes(name)) return BTN_PALS.mint;
    if (['Y', 'Z', 'MUX_Y'].includes(name)) return BTN_PALS.sun;
    return BTN_PALS.sky;
  }

  function drawPixelChip(ctx, x, y, w, h, name, hexVal, opts) {
    const o = opts || {};
    const dropY = Math.round(o.dropOffset || 0);
    const rx = Math.round(x), ry = Math.round(y) + dropY, rw = Math.round(w), rh = Math.round(h);
    const p = o.isErr ? BTN_PALS.red : chipColorFor(name);

    // Patitas doradas pixeladas a izquierda y derecha
    const legs = Math.max(2, Math.floor((rh - 6) / 10));
    for (let i = 0; i < legs; i++) {
      const ly = ry + 6 + Math.round((i * (rh - 14)) / Math.max(1, legs - 1));
      ctx.fillStyle = INK;
      ctx.fillRect(rx - 5, ly - 1, 6, 6);
      ctx.fillRect(rx + rw - 1, ly - 1, 6, 6);
      ctx.fillStyle = '#ffbe0b';
      ctx.fillRect(rx - 4, ly, 4, 4);
      ctx.fillRect(rx + rw, ly, 4, 4);
    }

    // Sombra sólida
    ctx.fillStyle = INK;
    ctx.fillRect(rx, ry + 3, rw, rh);

    // Halo si está activo o inspeccionado
    if (o.active || o.isErr || o.inspected) {
      ctx.fillStyle = o.isErr ? '#ff4757' : o.inspected ? '#9ef0cb' : '#fff176';
      ctx.fillRect(rx - 3, ry - 3, rw + 6, rh + 6);
    }

    // Cuerpo del chip
    ctx.fillStyle = INK;
    ctx.fillRect(rx, ry, rw, rh);
    ctx.fillStyle = p.face;
    ctx.fillRect(rx + 2, ry + 2, rw - 4, rh - 4);
    ctx.fillStyle = p.hi;
    ctx.fillRect(rx + 2, ry + 2, rw - 4, 3);
    ctx.fillStyle = p.sh;
    ctx.fillRect(rx + 2, ry + rh - 5, rw - 4, 3);

    // Muesca clásica de circuito integrado + punto "i" sutil arriba a la derecha
    ctx.fillStyle = INK;
    ctx.fillRect(rx + Math.round(rw / 2) - 4, ry + 1, 8, 3);
    ctx.fillStyle = 'rgba(255,248,231,0.75)';
    ctx.fillRect(rx + rw - 8, ry + 5, 3, 3);

    // Nombre del registro
    ctx.fillStyle = p.txt;
    ctx.font = `900 ${o.small ? 9 : 10.5}px ui-monospace, Menlo, monospace`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(name, rx + 6, ry + 4);

    // Pantalla crema pixelada con valor hex
    const sx = rx + 5;
    const sy = ry + (o.small ? 15 : 18);
    const sw = rw - 10;
    const sh = Math.max(13, rh - (o.small ? 20 : 24));
    ctx.fillStyle = INK;
    ctx.fillRect(sx, sy, sw, sh);
    ctx.fillStyle = o.isErr ? '#ffd6dc' : '#fff9eb';
    ctx.fillRect(sx + 2, sy + 2, sw - 4, sh - 4);

    ctx.fillStyle = o.isErr ? '#b91c1c' : INK;
    ctx.font = `900 ${o.small ? 9.5 : 10.5}px ui-monospace, Menlo, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(hexVal || '0x0000'), sx + sw / 2, sy + sh / 2 + 0.5);
  }

  function drawPixelAlu(ctx, x, y, w, h, active, label, time, dropOffset) {
    const rx = Math.round(x), ry = Math.round(y) + Math.round(dropOffset || 0), rw = Math.round(w), rh = Math.round(h);
    const t = time || 0;
    const bounce = active ? Math.round(Math.sin(t * 12) * 1.5) : 0;

    // Sombra trapecio con muesca en V
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.moveTo(rx, ry + 3);
    ctx.lineTo(rx + Math.round(rw * 0.38), ry + 3);
    ctx.lineTo(rx + Math.round(rw * 0.5), ry + 9);
    ctx.lineTo(rx + Math.round(rw * 0.62), ry + 3);
    ctx.lineTo(rx + rw, ry + 3);
    ctx.lineTo(rx + rw - 10, ry + rh + 3);
    ctx.lineTo(rx + 10, ry + rh + 3);
    ctx.closePath();
    ctx.fill();

    // Cuerpo dorado/brillante
    ctx.fillStyle = active ? '#fff176' : '#ffbe0b';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(rx, ry + bounce);
    ctx.lineTo(rx + Math.round(rw * 0.38), ry + bounce);
    ctx.lineTo(rx + Math.round(rw * 0.5), ry + 6 + bounce);
    ctx.lineTo(rx + Math.round(rw * 0.62), ry + bounce);
    ctx.lineTo(rx + rw, ry + bounce);
    ctx.lineTo(rx + rw - 10, ry + rh + bounce);
    ctx.lineTo(rx + 10, ry + rh + bounce);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Engranaje pixelado girando dentro de la ALU
    const gearFrame = (Math.floor(t * (active ? 10 : 2)) % 2) === 0 ? 'gear_1' : 'gear_2';
    drawSprite(ctx, gearFrame, rx + 9, ry + Math.round((rh - 16) / 2) + bounce, 2);

    ctx.fillStyle = INK;
    ctx.font = '900 10.5px ui-monospace, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label || 'ALU', rx + rw / 2 + 8, ry + rh / 2 + 2 + bounce);
  }

  function drawPixelRam(ctx, x, y, w, h, hexVal, busy, active, isErr, time, dropOffset) {
    const rx = Math.round(x), ry = Math.round(y) + Math.round(dropOffset || 0), rw = Math.round(w), rh = Math.round(h);
    const t = time || 0;
    drawPixelPanel(ctx, rx, ry, rw, rh, isErr ? '#ffd6dc' : busy ? '#fff0a6' : active ? '#b8f5d8' : '#d2fae5', 3);

    const dw = Math.floor((rw - 16) / 4);
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = INK;
      ctx.fillRect(rx + 5 + i * (dw + 2), ry + 5, dw, 9);
      const lit = (busy && Math.floor(t * 9 + i) % 2 === 0) || (active && i === Math.floor(t * 6) % 4);
      ctx.fillStyle = lit ? '#ffbe0b' : '#5b4f66';
      ctx.fillRect(rx + 6 + i * (dw + 2), ry + 6, dw - 2, 7);
    }

    for (let px = rx + 6; px < rx + rw - 8; px += 7) {
      ctx.fillStyle = '#ffbe0b';
      ctx.fillRect(px, ry + rh - 2, 4, 4);
    }

    ctx.fillStyle = isErr ? '#c94444' : INK;
    ctx.font = '900 8.5px ui-monospace, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(busy ? 'WMFC…' : 'RAM', rx + rw / 2, ry + 22);
    ctx.font = '900 9.5px ui-monospace, Menlo, monospace';
    ctx.fillText(busy ? '0x????' : String(hexVal || '0x0000'), rx + rw / 2, ry + 34);
  }

  function drawGemWithHex(ctx, px, py, hexLabel, colorHint) {
    const spr = colorHint === '#ffbe0b' ? 'gem_gold' : colorHint === '#52d198' ? 'gem_mint' : 'gem';
    drawSprite(ctx, spr, px - 10, py - 8, 2.5);
    if (hexLabel) {
      const txt = String(hexLabel);
      ctx.save();
      ctx.font = '900 8.5px ui-monospace, Menlo, monospace';
      const tw = Math.ceil(ctx.measureText(txt).width) + 8;
      const bx = Math.round(px - tw / 2);
      const by = Math.round(py - 23);
      ctx.fillStyle = INK;
      ctx.fillRect(bx - 1, by - 1, tw + 2, 13);
      ctx.fillStyle = '#fff8e7';
      ctx.fillRect(bx, by, tw, 11);
      ctx.fillStyle = INK;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(txt, bx + tw / 2, by + 5.5);
      ctx.restore();
    }
  }

  function drawLightning(ctx, x1, y1, x2, y2) {
    ctx.save();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 6;
    const pts = [[x1, y1]];
    for (let i = 1; i < 5; i++) {
      const t = i / 5;
      pts.push([x1 + (x2 - x1) * t + (Math.random() - 0.5) * 18, y1 + (y2 - y1) * t + (Math.random() - 0.5) * 10]);
    }
    pts.push([x2, y2]);
    ctx.beginPath();
    pts.forEach((pt, i) => (i === 0 ? ctx.moveTo(pt[0], pt[1]) : ctx.lineTo(pt[0], pt[1])));
    ctx.stroke();

    ctx.strokeStyle = '#fff176';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();
  }

  // ===== Partículas cuadradas pixel-art + confeti + textos flotantes =====
  class ParticleSystem {
    constructor() {
      this.items = [];
      this.texts = [];
    }

    clear() {
      this.items = [];
      this.texts = [];
    }

    burst(x, y, count, color, speed) {
      const spd = speed || 110;
      for (let i = 0; i < count; i++) {
        const ang = Math.random() * Math.PI * 2;
        const v = (0.35 + Math.random() * 0.9) * spd;
        this.items.push({
          x, y,
          vx: Math.cos(ang) * v,
          vy: Math.sin(ang) * v - 25,
          life: 0.4 + Math.random() * 0.45,
          maxLife: 0.85,
          size: 4 + Math.round(Math.random() * 3),
          color: color || '#ffbe0b',
          grav: 190,
        });
      }
    }

    confetti(w, h, count) {
      const cols = ['#ffbe0b', '#ff6b6b', '#52d198', '#55aef7', '#9b72f2', '#fff8e7'];
      for (let i = 0; i < (count || 54); i++) {
        this.items.push({
          x: Math.random() * w,
          y: -8 - Math.random() * 70,
          vx: (Math.random() - 0.5) * 105,
          vy: 70 + Math.random() * 145,
          life: 1.6 + Math.random() * 1.1,
          maxLife: 2.7,
          size: 6 + (i % 3) * 2,
          color: cols[i % cols.length],
          grav: 85,
        });
      }
    }

    floatText(x, y, text, color) {
      this.texts.push({ x, y, text, color: color || '#fff176', life: 1.25, maxLife: 1.25, vy: -32 });
    }

    update(dt) {
      for (let i = this.items.length - 1; i >= 0; i--) {
        const p = this.items[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += p.grav * dt;
        p.vx *= 0.97;
        p.life -= dt;
        if (p.life <= 0) this.items.splice(i, 1);
      }
      for (let i = this.texts.length - 1; i >= 0; i--) {
        const t = this.texts[i];
        t.y += t.vy * dt;
        t.vy *= 0.94;
        t.life -= dt;
        if (t.life <= 0) this.texts.splice(i, 1);
      }
    }

    draw(ctx) {
      for (const p of this.items) {
        const a = Math.max(0, Math.min(1, p.life / p.maxLife));
        const sz = Math.max(2, Math.round(p.size * a));
        ctx.fillStyle = INK;
        ctx.fillRect(Math.round(p.x - sz / 2) - 1, Math.round(p.y - sz / 2) - 1, sz + 2, sz + 2);
        ctx.fillStyle = p.color;
        ctx.fillRect(Math.round(p.x - sz / 2), Math.round(p.y - sz / 2), sz, sz);
      }
      for (const t of this.texts) {
        const a = Math.max(0, t.life / t.maxLife);
        ctx.save();
        ctx.globalAlpha = a;
        ctx.font = '900 12px ui-monospace, Menlo, monospace';
        ctx.textAlign = 'center';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 4;
        ctx.strokeText(t.text, t.x, t.y);
        ctx.fillStyle = t.color;
        ctx.fillText(t.text, t.x, t.y);
        ctx.restore();
      }
    }
  }

  PB.Px = {
    INK,
    BTN_PALS,
    drawSprite,
    drawChippi,
    drawAda,
    getWorkshopBg,
    drawWorkshopStage,
    drawPixelPanel,
    drawPixelBtn,
    drawPixelChip,
    drawPixelAlu,
    drawPixelRam,
    drawGemWithHex,
    drawLightning,
    ParticleSystem,
  };
})(typeof window !== 'undefined' ? window : globalThis);

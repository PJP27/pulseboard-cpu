(function (root) {
  'use strict';
  const PB = (root.PulseBoard = root.PulseBoard || {});
  const KEY = 'pulseboard_b3_v4';
  const LEGACY_KEY = 'pulseboard_b3_v3';

  function defaults() {
    return {
      muted: false,
      musicMuted: false,
      activeMissionId: 'm1_1_move',
      unlockedCount: 1, // Progresión real 1 a 1
      freeMode: false,
      tutorialDone: false,
      tutorial12Done: false,
      tutorialsSeen: {}, // micro-spotlights vistos por misión
      briefingsSeen: {}, // compatibilidad previa
      lessonsSeen: {}, // lecciones animadas vistas por misión
      prologueSeen: false,
      solderedMissions: {}, // animación de soldadura vista por misión
      completed: [],
      starsByMission: {},
      xp: 0,
      notebookUnlocked: [],
      savedPrograms: {},
      labState: {},
      certified: false,
    };
  }

  let data = defaults();

  function load() {
    try {
      const raw = root.localStorage.getItem(KEY) || root.localStorage.getItem(LEGACY_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        const def = defaults();
        data = Object.assign(def, parsed || {});
        if (!Array.isArray(data.completed)) data.completed = [];
        if (!Array.isArray(data.notebookUnlocked)) data.notebookUnlocked = [];
        if (!data.starsByMission || typeof data.starsByMission !== 'object') data.starsByMission = {};
        if (!data.savedPrograms || typeof data.savedPrograms !== 'object') data.savedPrograms = {};
        if (!data.labState || typeof data.labState !== 'object') data.labState = {};
        if (!data.tutorialsSeen || typeof data.tutorialsSeen !== 'object') data.tutorialsSeen = {};
        if (!data.briefingsSeen || typeof data.briefingsSeen !== 'object') data.briefingsSeen = {};
        if (!data.lessonsSeen || typeof data.lessonsSeen !== 'object') data.lessonsSeen = {};
        if (typeof data.prologueSeen !== 'boolean') data.prologueSeen = false;
        if (!data.solderedMissions || typeof data.solderedMissions !== 'object') data.solderedMissions = {};
        if (data.tutorialDone) data.tutorialsSeen.m1_1_move = true;
        if (data.tutorial12Done) data.tutorialsSeen.m1_2_add = true;
        if (typeof data.unlockedCount !== 'number' || data.unlockedCount < 1) data.unlockedCount = 1;
      }
    } catch (_) {
      data = defaults();
    }
    return data;
  }

  function save() {
    try {
      root.localStorage.setItem(KEY, JSON.stringify(data));
    } catch (_) {}
  }

  function reset() {
    data = defaults();
    save();
    return data;
  }

  function getTotalStars() {
    return Object.values(data.starsByMission).reduce((acc, s) => acc + (s || 0), 0);
  }

  function getRank() {
    const xp = data.xp || 0;
    if (data.certified || xp >= 2200) return { title: 'CATEDRÁTICO 10/10', next: 2500, pct: 100 };
    if (xp >= 1500) return { title: 'ARQUITECTO UC', next: 2200, pct: Math.round(((xp - 1500) / 700) * 100) };
    if (xp >= 900) return { title: 'MICROPROGRAMADOR', next: 1500, pct: Math.round(((xp - 900) / 600) * 100) };
    if (xp >= 350) return { title: 'CABLEADOR PCB', next: 900, pct: Math.round(((xp - 350) / 550) * 100) };
    return { title: 'APRENDIZ UGR', next: 350, pct: Math.round((xp / 350) * 100) };
  }

  function isUnlocked(missionId) {
    if (data.freeMode || data.certified) return true;
    if (data.completed.includes(missionId)) return true;
    const list = PB.MISSIONS || [];
    const idx = list.findIndex((m) => m.id === missionId);
    if (idx < 0) return false;
    return idx < data.unlockedCount;
  }

  function isNotebookReadable(nbId) {
    if (data.freeMode || data.certified) return true;
    if (data.notebookUnlocked.includes(nbId)) return true;
    const list = PB.MISSIONS || [];
    return list.some((m) => isUnlocked(m.id) && Array.isArray(m.notebook) && m.notebook.includes(nbId));
  }

  PB.State = {
    load,
    save,
    reset,
    get: () => data,
    isMuted: () => !!data.muted,
    isMusicMuted: () => !!data.musicMuted,
    toggleMute: () => { data.muted = !data.muted; save(); return data.muted; },
    toggleMusic: () => { data.musicMuted = !data.musicMuted; save(); return data.musicMuted; },
    isTutorialSeen: (id) => !!(data.tutorialsSeen && data.tutorialsSeen[id]),
    markTutorialSeen: (id) => {
      data.tutorialsSeen = data.tutorialsSeen || {};
      data.tutorialsSeen[id] = true;
      if (id === 'm1_1_move') data.tutorialDone = true;
      if (id === 'm1_2_add') data.tutorial12Done = true;
      save();
    },
    isSoldered: (id) => !!(data.solderedMissions && data.solderedMissions[id]),
    markSoldered: (id) => {
      data.solderedMissions = data.solderedMissions || {};
      data.solderedMissions[id] = true;
      save();
    },
    isBriefingSeen: (id) => !!(data.briefingsSeen && data.briefingsSeen[id]),
    markBriefingSeen: (id) => {
      data.briefingsSeen = data.briefingsSeen || {};
      data.briefingsSeen[id] = true;
      save();
    },
    isLessonSeen: (id) => !!(data.lessonsSeen && data.lessonsSeen[id]),
    markLessonSeen: (id) => {
      data.lessonsSeen = data.lessonsSeen || {};
      data.lessonsSeen[id] = true;
      save();
    },
    isPrologueSeen: () => !!data.prologueSeen,
    markPrologueSeen: () => { data.prologueSeen = true; save(); },
    isNotebookReadable,
    isDone: (id) => data.completed.includes(id),
    isUnlocked,
    unlockAll: () => { data.freeMode = true; data.unlockedCount = (PB.MISSIONS || []).length; save(); },
    getStars: (id) => data.starsByMission[id] || 0,
    getTotalStars,
    getRank,
    getCompletedChapters: () => {
      const chs = [1, 2, 3, 4, 5, 6];
      const list = PB.MISSIONS || [];
      return chs.filter((c) => {
        const ms = list.filter((m) => m.chapter === c);
        return ms.length > 0 && ms.every((m) => data.completed.includes(m.id));
      });
    },
    markDone: (id, stars) => {
      const s = Math.max(1, Math.min(3, stars || 2));
      const firstTime = !data.completed.includes(id);
      if (firstTime) {
        data.completed.push(id);
        data.xp = (data.xp || 0) + 100 + s * 25;
      } else if (s > (data.starsByMission[id] || 0)) {
        data.xp = (data.xp || 0) + (s - data.starsByMission[id]) * 25;
      }
      data.starsByMission[id] = Math.max(data.starsByMission[id] || 0, s);

      const list = PB.MISSIONS || [];
      const idx = list.findIndex((m) => m.id === id);
      let unlockedNew = null;
      if (idx >= 0 && idx + 1 < list.length && data.unlockedCount < idx + 2) {
        data.unlockedCount = idx + 2;
        unlockedNew = list[idx + 1];
      }
      save();
      return { firstTime, xpGain: firstTime ? 100 + s * 25 : 25, unlockedNew };
    },
    unlockNotebook: (ids) => {
      let added = 0;
      for (const id of ids || []) {
        if (!data.notebookUnlocked.includes(id)) {
          data.notebookUnlocked.push(id);
          added++;
        }
      }
      if (added > 0) save();
      return added;
    },
    getProgram: (missionId) => data.savedPrograms[missionId] || null,
    setProgram: (missionId, cycles) => {
      data.savedPrograms[missionId] = cycles;
      save();
    },
    getLab: (missionId) => data.labState[missionId] || null,
    setLab: (missionId, obj) => {
      data.labState[missionId] = obj;
      save();
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);

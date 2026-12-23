/* =========================================================
   통합과학 서바이버 — 게임 엔진
   ========================================================= */
(function () {
  'use strict';
  const D = window.GAME_DATA;
  const C = D.CONFIG;
  const $ = (id) => document.getElementById(id);
  const TAU = Math.PI * 2;

  /* ---------------- 화면 ---------------- */
  const canvas = $('game');
  let ctx = canvas.getContext('2d', { alpha: false });
  let W = 0, H = 0, DPR = 1, ZOOM = 1, quality = 1;
  const view = { fps: 60, sharp: false, show: false };   // 화면 설정: 프레임(30·60·0=최대), 화질 고정, 프레임 숫자 표시
  let onResize = () => {};
  function resize() {
    W = window.innerWidth; H = window.innerHeight;
    // 그리는 점의 수를 제한 (태블릿은 화면이 촘촘해서 그대로 그리면 렉이 걸림)
    const touch = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    DPR = Math.min(window.devicePixelRatio || 1, 2, Math.max(1, view.sharp ? 2 : Math.sqrt((touch ? 1.7e6 : 3e6) / Math.max(1, W * H))));
    DPR = Math.max(Math.min(DPR, 1), DPR * (view.sharp ? 1 : quality));   // 화질을 낮춰도 화면 기본 해상도 밑으로는 안 내려감 (흐릿해지지 않게)
    canvas.width = Math.floor(W * DPR); canvas.height = Math.floor(H * DPR);
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    ZOOM = Math.max(0.6, Math.min(1.1, Math.min(W, H) / 620));
    onResize();
  }
  window.addEventListener('resize', resize);
  resize();

  /* ---------------- 저장 (도감, 최고 기록) ---------------- */
  function loadSave() {
    const base = () => ({ seen: {}, best: {}, elements: {}, compounds: {}, cp: null, tutorial: false });
    try { return Object.assign(base(), JSON.parse(localStorage.getItem('isv_save') || '{}')); }
    catch (e) { return base(); }
  }
  const save = loadSave();
  function applyView() {
    Object.assign(view, { fps: [30, 60, 0].includes(save.fps) ? save.fps : 60, sharp: !!save.sharp, show: !!save.showFps });
    $('fps').style.display = view.show ? 'block' : 'none'; resize();
  }
  function persist() { try { localStorage.setItem('isv_save', JSON.stringify(save)); } catch (e) { /* 저장 불가 환경 */ } }
  function markSeen(id) { if (!save.seen[id]) { save.seen[id] = 1; persist(); } }

  /* ---------------- 입력 ---------------- */
  const keys = {};
  window.addEventListener('keydown', (e) => {
    keys[e.code] = true;
    if (state === 'play') {
      if (e.code === 'Space' || e.code === 'Digit1' || e.code === 'Numpad1') { useSkill(0); e.preventDefault(); }
      else if (e.code === 'Digit2' || e.code === 'Numpad2') useSkill(1);
      else if (e.code === 'Digit3' || e.code === 'Numpad3') useSkill(2);
    } else if (e.code === 'Space') e.preventDefault();
    if (e.code === 'KeyE') toggleSynth();
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (state === 'synth' || state === 'ptable') closeSub(); else togglePause();
    }
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });
  window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; joyEnd(joy.id); if (state === 'play') togglePause(); });

  // 터치/마우스 가상 조이스틱 (화면 아무 곳이나 누르고 끌기)
  const joy = { active: false, id: null, bx: 0, by: 0, cx: 0, cy: 0, x: 0, y: 0 };
  const JR = 55;
  function joyStart(id, x, y) { if (joy.active) return; Object.assign(joy, { active: true, id, bx: x, by: y, cx: x, cy: y, x: 0, y: 0 }); }
  function joyMove(id, x, y) {
    if (!joy.active || joy.id !== id) return;
    let dx = x - joy.bx, dy = y - joy.by; const m = Math.hypot(dx, dy);
    if (m > JR) { dx = dx / m * JR; dy = dy / m * JR; }
    joy.cx = joy.bx + dx; joy.cy = joy.by + dy; joy.x = dx / JR; joy.y = dy / JR;
  }
  function joyEnd(id) { if (joy.id === id) { joy.active = false; joy.id = null; joy.x = joy.y = 0; } }
  canvas.addEventListener('touchstart', (e) => { for (const t of e.changedTouches) joyStart(t.identifier, t.clientX, t.clientY); e.preventDefault(); }, { passive: false });
  canvas.addEventListener('touchmove', (e) => { for (const t of e.changedTouches) joyMove(t.identifier, t.clientX, t.clientY); e.preventDefault(); }, { passive: false });
  canvas.addEventListener('touchend', (e) => { for (const t of e.changedTouches) joyEnd(t.identifier); });
  canvas.addEventListener('touchcancel', (e) => { for (const t of e.changedTouches) joyEnd(t.identifier); });
  canvas.addEventListener('mousedown', (e) => { if (e.button === 0) joyStart('m', e.clientX, e.clientY); });
  window.addEventListener('mousemove', (e) => joyMove('m', e.clientX, e.clientY));
  window.addEventListener('mouseup', () => joyEnd('m'));

  function moveInput() {
    let x = 0, y = 0;
    if (keys.KeyW || keys.ArrowUp) y -= 1;
    if (keys.KeyS || keys.ArrowDown) y += 1;
    if (keys.KeyA || keys.ArrowLeft) x -= 1;
    if (keys.KeyD || keys.ArrowRight) x += 1;
    if (joy.active) { x += joy.x; y += joy.y; }
    const m = Math.hypot(x, y);
    if (m > 1) { x /= m; y /= m; }
    return { x, y };
  }

  /* ---------------- 유틸 ---------------- */
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  const fmtTime = (s) => { s = Math.max(0, Math.floor(s)); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const xpNeed = (lv) => Math.floor(5 + lv * 7 + Math.pow(lv, 1.7));
  const EL = {}; D.ELEMENTS.forEach((e) => { EL[e.sym] = e; });
  const NOBLES = Object.keys(D.NOBLE);
  const ionText = (sym) => (EL[sym] && EL[sym].ion) || sym;
  const isTouch = () => window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  const foundCount = () => D.ELEMENTS.filter((e) => save.elements[e.sym]).length;
  // 원소 분류별 색 (주기율표 색과 같게)
  function elColor(sym) {   // 분자 모형에서 쓰는 원소 색(CPK)
    const C = { H: '#f1f5f9', He: '#67e8f9', Li: '#a855f7', Be: '#a3e635', B: '#fda4af', C: '#64748b', N: '#3b82f6', O: '#ef4444', F: '#86efac', Ne: '#67e8f9',
      Na: '#a855f7', Mg: '#4ade80', Al: '#cbd5e1', Si: '#e7b07a', P: '#fb923c', S: '#facc15', Cl: '#22c55e', Ar: '#67e8f9', K: '#8b5cf6', Ca: '#84cc16',
      Fe: '#ea580c', Cu: '#c2410c', Zn: '#818cf8', Ga: '#d8b4b4', Ge: '#5eaaa8', As: '#c084fc', Se: '#fdba74', Br: '#b91c1c', Kr: '#67e8f9',
      Xe: '#67e8f9', Rn: '#a78bfa', Og: '#a78bfa',
      Sc: '#e6e6e6', Ti: '#bfc2c7', V: '#a6a6ab', Cr: '#8a99c7', Mn: '#b08bd6', Co: '#f090a0', Ni: '#50d050' };
    return C[sym] || '#94a3b8';
  }
  // 이번 스테이지에 나오는 원소 하나 고르기 (이온이 되는 원소가 더 자주)
  function stageElement() {
    const n = G.stage + 1;
    const pool = D.ELEMENTS.filter((e) => e.src === 'd' && e.from <= n && e.to >= n);
    let tot = 0; for (const e of pool) tot += e.ion ? 1 : 0.45;
    let r = Math.random() * tot;
    for (const e of pool) { r -= e.ion ? 1 : 0.45; if (r <= 0) return e; }
    return pool[0];
  }

  /* ---------------- 게임 상태 ---------------- */
  let state = 'title';   // title | play | levelup | quiz | pause | over
  let G = null;

  function newRun(charId, cp) {
    const ch = D.CHARACTERS.find((c) => c.id === charId);
    G = {
      ch, course: cp ? cp.course || 'full' : save.course === 'full' ? 'full' : 'short', step: 0, oxLog: [], t: 0, kills: 0, quizRight: 0, quizTotal: 0, stage: 0, stageT: 0, spawnAcc: 0,
      bossSpawned: false, eliteSpawned: false, afterQuiz: null, afterLevel: null, ebullets: [],
      p: { x: 0, y: 0, r: 15, hp: ch.stats.maxHp, xp: 0, lv: 1, next: xpNeed(1), weapons: [], passives: {},
           face: { x: 1, y: 0 }, moving: false, iframe: 0, skillCd: [0, 0, 0], shieldPow: 1, buffs: {}, dash: null, charge: 0, walk: 0 },
      turrets: [], bolts: [], parts: [], objs: [], rage: 0, bossT: 0, arena: C.arena, arenaTo: C.arena,
      slots: [{ ids: [ch.skills[0].id], lv: 0 }, null, null], allies: [],
      enemies: [], shots: [], gems: [], items: [], zones: [], chests: [], texts: [],
      ions: {}, synthDone: {}, configs: {}, bonus: {}, newEls: [], synthReady: 0, flash: 0, hintT: 0,
      pendingLevels: 0, boss: null, shake: 0, slotsDirty: true, st: null,
    };
    if (cp) {
      Object.assign(G, { t: cp.t, kills: cp.kills, quizRight: cp.quizRight, quizTotal: cp.quizTotal,
        ions: Object.assign({}, cp.ions), synthDone: Object.assign({}, cp.synthDone), configs: Object.assign({}, cp.configs), bonus: Object.assign({}, cp.bonus), pendingLevels: cp.pendingLevels || 0 });
      if (cp.slots) { G.slots = cp.slots.map((s) => s && { ids: s.ids.slice(), lv: Math.min(2, s.lv || 0) }); G.allies = cp.allies.map((a) => ({ id: a.id, lv: a.lv })); }
      Object.assign(G.p, { lv: cp.lv, xp: cp.xp, next: cp.next, passives: Object.assign({}, cp.passives),
        weapons: cp.weapons.map((w) => ({ id: w.id, lv: w.lv, evo: !!w.evo, t: 0.3, ang: 0 })) });
      G.st = calcStats(); G.p.hp = Math.min(cp.hp, G.st.maxHp);
    } else {
      // 새 게임: 원소 도감과 화합물은 0부터 (이어하기는 그대로 유지)
      save.cp = null; save.elements = {}; save.compounds = {}; save.dexDone = false; persist();
      G.st = calcStats();
      addWeapon(ch.startWeapon);
      if (ch.startWeapon2) addWeapon(ch.startWeapon2);
    }
    markSeen('c_' + ch.id);
    state = 'play';
    hideScreen();
    $('hud').classList.remove('hidden');
    buildSkillButtons();
    startStage(cp ? Math.max(0, D.COURSES[G.course].stages.indexOf(cp.stage)) : 0);
    if (!cp) G.hintT = 14;
  }

  /* ---------------- 스테이지 ---------------- */
  const stageDef = () => G.sd;
  const lastStep = () => G.step >= D.COURSES[G.course].stages.length - 1;
  const oxAt = () => D.COURSES[G.course].oxAt;
  const danger = () => (G.course === 'short' ? G.step * 1.7 : G.stage);   // 보스 공격이 거세지는 정도
  function startStage(step) {
    const co = D.COURSES[G.course], i = co.stages[step], last = step === co.stages.length - 1, base = D.STAGES[i];
    G.step = step;
    G.sd = Object.assign({}, base, { gim: co.gim[step], last }, co.time ? { time: co.time[step], hpMul: co.hp[step], dmgMul: co.dmg[step], rate: co.rate[step], bossHp: co.boss[step], bossDmg: co.bossDmg[step] } : last ? { time: 7, rate: [1, 7] } : null);
    if (co.hard) { const h = co.hard, b = D.BOSSES[base.boss]; Object.assign(G.sd, { hpMul: G.sd.hpMul * h.hp, dmgMul: G.sd.dmgMul * h.dmg, bossHp: b.hp * h.boss, bossDmg: b.dmg * h.bossDmg }); }   // 확장팩은 전부 더 강함
    Object.assign(G, { stage: i, ox: null, oxN: 0, oxShow: 0, elites: 0, open: 0, camp: 0, anchor: null, stormT: 3, stageT: 0, spawnAcc: 0, bossSpawned: false, eliteSpawned: false, hordeWarned: false, hordeT: 0, boss: null,
      enemies: [], shots: [], zones: [], ebullets: [], chests: [], gems: [], items: [], texts: [], turrets: [], bolts: [], parts: [] });
    G.p.x = 0; G.p.y = 0; G.p.dash = null; G.p.buffs = {}; G.bossOrb = null;
    Object.assign(G, { rage: 0, bossT: 0, arena: C.arena, arenaTo: C.arena });
    placeObjects();
    const s = stageDef();
    if (!seenStage(i)) { (save.seenSt = save.seenSt || {})[i] = 1; persist(); }
    if (step > 0) saveCheckpoint();
    if (last) awaken();
    else showBanner(`${co.dlc ? '🔥 DLC · ' : ''}STAGE ${step + 1} / ${co.stages.length}`, s.name, s.gim.length ? s.gim.map((k) => D.GIMMICKS[k]).join('\n') : s.intro);
  }
  // 가 본 스테이지인지. 안 가 본 곳은 이름을 ???로 가림
  const seenStage = (i) => !!(save.seenSt && save.seenSt[i]) || i < (save.maxStage || 0);
  const stageName = (i) => seenStage(i) ? D.STAGES[i].name : '???';
  function stageCleared() {
    if (lastStep()) { showStageClear(); return; }   // 마지막 보스 뒤에는 퀴즈 없이 바로 엔딩
    G.afterQuiz = 'clear';
    openQuiz(stageDef().unit, true);
  }
  function showStageClear() {
    const s = stageDef(), b = D.BOSSES[s.boss];
    recordBest(false);
    if (lastStep()) { endRun(true); return; }
    state = 'stageclear';
    showScreen(`<div class="panel stageclear">
      <div class="bigclear"><span>STAGE ${G.step + 1}</span>CLEAR!</div>
      <p class="center sub">${esc(s.name)} · ${esc(b.name)} 격파</p>
      <details class="lesson"><summary>🔬 이번 스테이지 개념 보기</summary><p>${esc(s.lesson)}</p><div class="unit">${esc(D.UNITS[s.unit])}</div></details>
      <div class="nextstage"><span>${G.step + 2 === D.COURSES[G.course].stages.length ? '⚠ 다음은 마지막 보스!' : `NEXT · STAGE ${G.step + 2}`}</span><b>${esc(stageName(D.COURSES[G.course].stages[G.step + 1]))}</b></div>
      <div class="row"><button class="btn primary" data-act="next">다음 스테이지 ▶</button><button class="btn" data-act="synth">⚗ 이온 합성실${G.synthReady ? ` <span class="pill">${G.synthReady}</span>` : ''}</button><button class="btn" data-act="ptable">📖 원소 도감</button></div>
    </div>`);
  }
  function nextStage() {
    G.p.hp = Math.min(G.st.maxHp, G.p.hp + G.st.maxHp * C.stageHeal);
    startStage(G.step + 1);
    resume();
  }
  function saveCheckpoint() {
    const p = G.p;
    save.cp = { ch: G.ch.id, course: G.course, step: G.step, oxLog: [], stage: G.stage, t: G.t, kills: G.kills, quizRight: G.quizRight, quizTotal: G.quizTotal,
      lv: p.lv, xp: p.xp, next: p.next, hp: p.hp, passives: Object.assign({}, p.passives), weapons: p.weapons.map((w) => ({ id: w.id, lv: w.lv, evo: !!w.evo })), pendingLevels: G.pendingLevels,
      ions: Object.assign({}, G.ions), synthDone: Object.assign({}, G.synthDone), configs: Object.assign({}, G.configs), bonus: Object.assign({}, G.bonus),
      slots: G.slots.map((s) => s && { ids: s.ids.slice(), lv: s.lv }), allies: G.allies.map((a) => ({ id: a.id, lv: a.lv })) };
    persist();
  }
  const bestKey = (id, course) => id + (course === 'short' ? '_s' : '');
  function recordBest(clear) {
    const key = bestKey(G.ch.id, G.course), prev = save.best[key] || {}, now = G.step + 1;
    if (clear || !prev.stage || now > prev.stage) save.best[key] = { stage: now, clear: clear || !!prev.clear, t: G.t };
    persist();
  }
  let bannerTimer = null;
  function showBanner(small, big, text) {
    const el = $('banner');
    el.innerHTML = `<span>${esc(small)}</span><b>${esc(big)}</b><p>${esc(text)}</p>`;
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
    clearTimeout(bannerTimer); bannerTimer = setTimeout(() => el.classList.remove('show'), 3000);
  }

  function addWeapon(id) {
    const w = G.p.weapons.find((x) => x.id === id);
    if (w) w.lv++; else G.p.weapons.push({ id, lv: 1, t: 0.3, ang: 0 });
    markSeen('w_' + id);
    G.slotsDirty = true;
  }
  function addPassive(id) {
    G.p.passives[id] = (G.p.passives[id] || 0) + 1;
    const ps = D.PASSIVES[id];
    if (ps.stat === 'maxHp') G.p.hp += ps.per;
    markSeen('p_' + id);
    G.slotsDirty = true;
  }

  /* ---------------- 단계: 1단계 원래 색 → 2단계 보라 → 3단계 황금 ---------------- */
  const TC = [null, '#c084fc', '#fbbf24'], TR = [null, '192,132,252', '251,191,36'];
  const wTier = (w) => (w.evo ? 2 : w.lv >= 3 ? 1 : 0);          // 무기: Lv.1~2 / Lv.3~5 / 진화
  const wColor = (w) => TC[wTier(w)] || D.WEAPONS[w.id].color;
  const rgbOf = (hex) => { const n = parseInt(hex.slice(1), 16); return `${n >> 16},${(n >> 8) & 255},${n & 255}`; };
  const pips = (t) => '●'.repeat(t + 1) + '○'.repeat(2 - t);
  const mine = (o) => !o.owner || o.owner === G.ch.id;            // 내 캐릭터가 쓸 수 있는 것인지
  /* ---------------- 능력치 계산 ---------------- */
  const ADD_STATS = ['maxHp', 'armor', 'regen', 'crit', 'killHeal', 'thorns', 'diversity'];
  function calcStats() {
    const s = Object.assign({ regen: 0, crit: 0, killHeal: 0, thorns: 0, diversity: 0, guard: 1, duration: 1, skillCd: 1, projSpeed: 1 }, G.ch.stats);
    const mult = {};
    for (const id in G.p.passives) {
      const ps = D.PASSIVES[id], lv = G.p.passives[id];
      if (ADD_STATS.includes(ps.stat)) s[ps.stat] += ps.per * lv;
      else mult[ps.stat] = (mult[ps.stat] || 0) + ps.per * lv;
    }
    for (const k in G.bonus) {
      if (ADD_STATS.includes(k)) s[k] += G.bonus[k];
      else mult[k] = (mult[k] || 0) + G.bonus[k];
    }
    for (const k in mult) s[k] *= Math.max(0.35, 1 + mult[k]);
    if (G.p.buffs && G.p.buffs.bottleneck > 0) { s.cooldown *= 0.65; s.speed *= 1.25; }
    s.might *= 1 + s.diversity * G.p.weapons.length;
    return s;
  }
  function weaponStats(w) {
    const def = D.WEAPONS[w.id];
    const o = Object.assign({}, def.base);
    for (let i = 0; i < w.lv - 1 && i < def.ups.length; i++) for (const k in def.ups[i]) o[k] = (o[k] || 0) + def.ups[i][k];
    if (w.evo && def.evo) {
      for (const k in def.evo.add) o[k] = (o[k] || 0) + def.evo.add[k];
      for (const k in def.evo.mult) o[k] = (o[k] || 0) * def.evo.mult[k];
    }
    const st = G.st;
    const em = def.tags.includes('em') ? (G.ch.emBonus || 1) : 1;
    o.dmg *= st.might * em * C.heroDmg;
    if (o.cd) o.cd = Math.max(0.12, o.cd * st.cooldown);
    if (o.radius) o.radius *= st.area;
    if (o.duration) o.duration *= st.duration;
    if (o.speed && def.type !== 'wave') o.speed *= st.projSpeed;
    if (o.size) o.size *= Math.sqrt(st.area);
    return o;
  }

  /* ---------------- 적 ---------------- */
  // 화면 가장자리 바로 밖이면서 경계선 안쪽인 자리. 없으면 null
  function edgeSpot(a, back) {
    const R = Math.min(W / 2 / Math.abs(Math.cos(a) || 1e-6), H / 2 / TILT / Math.abs(Math.sin(a) || 1e-6)) / ZOOM + 45 + (back || 0);
    const x = G.p.x + Math.cos(a) * R, y = G.p.y + Math.sin(a) * R, m = G.arena - 25;
    return Math.abs(x) < m && Math.abs(y) < m ? { x, y } : null;
  }
  // 몹이 나올 자리: 경계선 밖에서는 절대 나오지 않음. 마땅한 곳이 없으면 플레이어에게서 먼 안쪽에 서서히 나타남
  function spawnSpot(a, back) {
    let s = a != null ? edgeSpot(a, back) || edgeSpot(a, 0) : null;
    for (let i = 0; !s && i < 10; i++) s = edgeSpot(Math.random() * TAU, 0);
    if (s) return s;
    const m = G.arena - 30; let best = null, bd = -1;
    for (let i = 0; i < 5; i++) {
      const x = rand(-m, m), y = rand(-m, m), d = Math.hypot(x - G.p.x, y - G.p.y);
      if (d > bd) { bd = d; best = { x, y }; }
    }
    best.born = 0.6; return best;
  }
  function spawn(type, opts) {
    opts = opts || {};
    const boss = !!opts.boss;
    const def = boss ? D.BOSSES[type] : D.ENEMIES[type];
    const s = stageDef();
    const at = opts.x != null ? { x: opts.x, y: opts.y } : spawnSpot(opts.a, opts.back);
    inArena(at, 25);
    const bossHp = boss ? s.bossHp || def.hp : 0, scale = boss ? 1 : s.hpMul * rageMul(0.15) * threatMul(0.14);
    const e = {
      type, def, x: at.x, y: at.y, born: at.born || 0, r: def.r,
      hp: bossHp || def.hp * scale, maxHp: bossHp || def.hp * scale, speed: def.speed * (boss ? 1 : rand(0.9, 1.1)), dmg: boss ? s.bossDmg || def.dmg : def.dmg * s.dmgMul, xp: def.xp,
      kx: 0, ky: 0, flash: 0, stun: 0, boss, hitCd: {}, dead: false, pt: 2.5, windup: 0, charge: 0, guard: 0, near: 0, slam: 0, slamCd: 1.5, phase: 1,
      seed: Math.random() * 1000,
    };
    if (type === 'atom') {
      const el = stageElement();
      e.sym = el.sym; e.color = elColor(el.sym);
      e.r = 11 + el.period * 1.4;
      const g = el.group;
      if (g === 1) e.speed *= 1.3;                       // 알칼리 금속: 빠름 (반응성 큼)
      else if (g >= 3 && g <= 12) { e.hp *= 1.7; e.maxHp = e.hp; e.speed *= 0.8; }   // 전이 금속: 단단함
      else if (g === 17) e.dmg *= 1.25;                 // 할로젠: 공격적
      e.hp *= 1 + el.period * 0.12; e.maxHp = e.hp;
    }
    if (opts.elite) {
      e.hp *= C.eliteHp; e.maxHp = e.hp; e.r *= 1.6; e.dmg *= 1.5; e.xp *= 10; e.chest = true; e.elite = true; e.speed *= 0.9;
    }
    if (!boss && !opts.elite && !opts.small && s.gim.length) {   // 스테이지마다 특징 있는 몹이 섞여 나옴
      const kinds = s.gim.filter((k) => k !== 'storm');
      if (kinds.length && Math.random() < 0.16) { const k = pick(kinds); if (k !== 'shoot' || G.enemies.filter((q) => q.role === 'shoot').length < 9) { e.role = k; e.rt = rand(0.8, 2.2); if (k === 'shoot') e.hp = e.maxHp *= 0.8; } }
    }
    if (opts.small) { e.hp = e.maxHp *= 0.35; e.r *= 0.72; e.speed *= 1.25; e.xp = 0; }
    e.angry = !boss && threat() >= 4;   // 강해진 몹은 화난 얼굴
    e.br = e.r; if (!boss) e.r *= threatMul(0.02);
    G.enemies.push(e);
    markSeen((boss ? 'b_' : 'e_') + type);
    return e;
  }

  function hurt(e, dmg, nx, ny, knock) {
    if (e.dead) return;
    const crit = G.st.crit > 0 && Math.random() < G.st.crit; if (crit) dmg *= 2;
    if (e.boss && G.ox) return;   // O·X 문제 중에는 무적
    if (e.boss) {   // 보스 장갑: 1초에 받을 수 있는 피해가 정해져 있고, 넘치는 피해는 대부분 튕겨 냄 (붙어서 순식간에 잡는 것 방지)
      const real = Math.min(dmg, e.guard) + Math.max(0, dmg - e.guard) * C.bossOver;
      e.guard = Math.max(0, e.guard - dmg); dmg = real;
    }
    e.hp -= dmg; e.flash = 0.08;
    if (knock && !e.boss) { const k = e.elite ? knock * 0.3 : knock; e.kx += (nx || 0) * k * 4; e.ky += (ny || 0) * k * 4; }
    if (G.texts.length < (G.enemies.length > 80 ? 16 : 40)) G.texts.push({ x: e.x + rand(-6, 6), y: e.y - e.r, s: Math.round(dmg), t: 0.55, color: crit ? '#fde047' : undefined, size: crit ? 17 : undefined });
    if (e.boss && G.sd.last && G.oxN < oxAt().length && e.hp <= e.maxHp * oxAt()[G.oxN]) { e.hp = e.maxHp * oxAt()[G.oxN]; if (G.oxShow > 0) return; G.oxN++; G.oxGo = true; return; }   // 정해진 체력마다 O·X 대결
    if (e.hp <= 0) kill(e);
  }
  function kill(e) {
    e.dead = true; G.kills++;
    if (G.st.killHeal && (G.healAt || 0) <= G.t) { G.healAt = G.t + 0.6; G.p.hp = Math.min(G.st.maxHp, G.p.hp + G.st.killHeal); }
    spark(e.x, e.y, e.color || e.def.color || '#fff', e.boss ? 60 : e.elite ? 20 : G.enemies.length > 150 ? 3 : 6);
    if (e.role === 'split' && G.enemies.length < liveCap + 30) for (let i = 0; i < 2; i++) spawn(e.type, { x: e.x + (i ? 12 : -12), y: e.y + rand(-6, 6), small: true });
    if (e.boss || e.elite) dropGem(e.x, e.y, e.xp);
    else if (Math.random() < C.gemRate) dropGem(e.x, e.y, e.xp * C.xpScale);
    if (e.chest) { G.chests.push({ x: e.x, y: e.y, t: 0 }); for (let i = 0; i < D.ION_DROP.elite; i++) dropItem(e.x + rand(-40, 40), e.y + rand(-40, 40), i < 3 ? e.sym : null); }
    else if (!e.boss && Math.random() < D.ION_DROP.normal * (e.sym ? 1.5 : 1)) dropItem(e.x, e.y, e.sym);
    if (e.boss) {
      for (let i = 0; i < D.ION_DROP.boss; i++) dropItem(e.x + rand(-60, 60), e.y + rand(-60, 60));
      for (let i = 0; i < 14; i++) dropGem(e.x + rand(-70, 70), e.y + rand(-70, 70), 5 + G.stage);
      if (G.boss === e) G.boss = null;
      startAbsorb(e);
      G.shake = 16; G.flash = 0.5; G.flashColor = '#fff';
      toast(`🏆 ${e.def.name} 격파!`, 2);
    }
  }
  /* ---------------- 맵 탐험: 보급 상자 · 스킬 상자 · 합성 장치 · 동료 ---------------- */
  const OBJ = { supply: { name: '보급 상자', icon: '🎁', color: '#4ade80' }, skill: { name: '스킬 상자', icon: '📘', color: '#facc15' },
    fuse: { name: '스킬 합성 장치', icon: '⚛', color: '#c084fc' }, ally: { name: '동료', icon: '🤝', color: '#38bdf8' } };
  function placeObjects() {
    const n = G.step, kinds = ['supply', 'supply'], sh = G.course === 'short';
    if (G.sd.last) { G.objs = []; return; }
    if (sh ? n === 0 || n === 3 : n % 5 === 0) kinds.push('ally');        // 1, 6, 11, 16스테이지
    if (sh ? n > 0 : n % 2 === 1) kinds.push('skill');       // 짝수 스테이지
    if (n % 3 === 1) kinds.push('fuse');        // 2, 5, 8 … 스테이지
    G.objs = [];
    for (const kind of kinds) {
      let x = 0, y = 0;
      for (let t = 0; t < 40; t++) {
        const a = Math.random() * TAU, r = rand(330, 760); x = Math.cos(a) * r; y = Math.sin(a) * r;
        if (G.objs.every((o) => Math.hypot(o.x - x, o.y - y) > 320)) break;
      }
      const o = { kind, x, y, near: false };
      if (kind === 'ally') { const ids = Object.keys(D.ALLIES), fresh = ids.filter((id) => !G.allies.find((q) => q.id === id)); o.ally = pick(fresh.length ? fresh : ids); }
      G.objs.push(o);
    }
  }
  function updateField(dt) {
    const p = G.p;
    if (!G.bossOrb) for (const o of G.objs) {
      inArena(o, 60);
      const hit = Math.hypot(o.x - p.x, o.y - p.y) < p.r + 30;
      if (!hit) { o.near = false; continue; }
      if (o.near) continue;
      o.near = true;
      if (o.kind === 'supply') { o.used = true; openSupply(); }
      else if (o.kind === 'ally') { o.used = true; joinAlly(o.ally); }
      else { openField(o); break; }
    }
    G.objs = G.objs.filter((o) => !o.used);
    G.allies.forEach((a, i) => {
      const ang = G.t * 0.8 + i * TAU / G.allies.length, tx = p.x + Math.cos(ang) * 58, ty = p.y + Math.sin(ang) * 58;
      if (a.x == null || Math.hypot(a.x - tx, a.y - ty) > 500) { a.x = tx; a.y = ty; }
      a.x += (tx - a.x) * Math.min(1, dt * 6); a.y += (ty - a.y) * Math.min(1, dt * 6);
      if (a.id === 'mito') { p.hp = Math.min(G.st.maxHp, p.hp + 0.7 * a.lv * dt); return; }
      a.cd = (a.cd || 0) - dt; if (a.cd > 0) return;
      if (a.id === 'neo') { a.cd = 4; for (const arr of [G.gems, G.items]) for (const q of arr) if (Math.hypot(q.x - p.x, q.y - p.y) < 300 + 150 * a.lv) q.mag = true; return; }
      let best = null, bd = 420;
      for (const e of G.enemies) { if (e.dead) continue; const d = Math.hypot(e.x - a.x, e.y - a.y); if (d < bd) { bd = d; best = e; } }
      a.cd = best ? 0.55 : 0.2;
      if (best) { const an = Math.atan2(best.y - a.y, best.x - a.x); G.shots.push({ x: a.x, y: a.y, vx: Math.cos(an) * 700, vy: Math.sin(an) * 700, r: 5, dmg: skillDmg(7 + 5 * a.lv), pierce: 2, knock: 25, life: 0.9, kind: 'robot', color: '#38bdf8', hit: new Set() }); }
    });
  }
  function openSupply() {
    const p = G.p, k = pick(p.hp < G.st.maxHp * 0.5 ? ['heal'] : ['heal', 'magnet', 'bomb', 'ion']);
    if (k === 'heal') { p.hp = Math.min(G.st.maxHp, p.hp + G.st.maxHp * 0.5); smallCall('🎁 구급약! 체력 50% 회복', '#4ade80'); }
    else if (k === 'magnet') { for (const arr of [G.gems, G.items]) for (const q of arr) q.mag = true; smallCall('🎁 초강력 자석! 떨어진 결정과 이온을 모두 끌어온다', '#f472b6'); }
    else if (k === 'bomb') {
      G.zones.push({ kind: 'emp', tint: '248,113,113', x: p.x, y: p.y, r: 0, maxR: 520, speed: 1100 });
      for (const e of G.enemies) if (!e.dead && Math.hypot(e.x - p.x, e.y - p.y) < 520) hurt(e, skillDmg(60), 0, 0, 0);
      smallCall('🎁 폭탄! 주변 적에게 큰 피해', '#f87171');
    } else { for (let i = 0; i < 5; i++) dropItem(p.x + rand(-60, 60), p.y + rand(-60, 60)); smallCall('🎁 이온 묶음! 이온 5개', '#93c5fd'); }
  }
  function joinAlly(id) {
    const a = G.allies.find((q) => q.id === id), d = D.ALLIES[id];
    if (a) a.lv++; else G.allies.push({ id, lv: 1 });
    if (a) smallCall(`${d.name} Lv.${a.lv}!`, d.color); else skillCall('동료 합류!', `${d.name} — ${d.desc}`, d.color);
  }
  /* 스킬 합성 장치 / 스킬 상자 화면 */
  let field = null;
  const usable = () => G.slots.map((s, i) => i).filter((i) => G.slots[i]);
  // 아직 없는 내 스킬 (한결 전용 + 공용, 이온 전용 + 공용)
  const newSkills = () => { const have = G.slots.flatMap((s) => (s ? s.ids : [])); return shuffle(G.ch.skills.concat(D.EXTRA_SKILLS).filter((s) => mine(s) && !have.includes(s.id))); };
  function learnSkill(id) { const at = G.slots.findIndex((s) => !s); if (at < 0) return; G.slots[at] = { ids: [id], lv: 0 }; G.p.skillCd[at] = 0; buildSkillButtons(); }
  function openField(o) {
    state = 'field'; field = { o, sel: [] };
    if (o.kind === 'skill') {
      const free = G.slots.findIndex((s) => !s), news = newSkills();
      const ups = shuffle(usable().filter(canTier)).map((i) => ({ up: i }));
      field.opts = (free >= 0 ? news.slice(0, 3).map((s) => ({ id: s.id })) : []).concat(ups).slice(0, 3);
      if (!field.opts.length) { field = null; state = 'play'; o.used = true; openSupply(); return; }   // 모두 3단계면 보급 상자로
    }
    drawField();
  }
  function drawField() {
    const o = field.o, card = (act, i, s, tag, cls) => `<button class="fcard ${cls || ''}" data-act="${act}" data-i="${i}"><span class="ficon">${esc(s.icon)}</span><span><b>${esc(s.name)}</b><em>${esc(tag)}</em></span></button>`;
    if (o.kind === 'skill') {
      const full = G.slots.every(Boolean);
      showScreen(`<div class="panel slim"><div class="lvtitle">📘 스킬 상자</div><div class="cards">${field.opts.map((q, i) => {
        if (q.id) return card('fpick', i, SK[q.id], '새 스킬 · ' + SK[q.id].desc);
        const v = slotView(q.up); return card('fpick', i, Object.assign({}, v, { name: `${v.name} → ${D.TIER.names[v.lv + 1]}` }), tierText(q.up), 't' + (v.lv + 2));
      }).join('')}</div>${full ? '<p class="hint">스킬 칸(3개)이 꽉 찼어요. 합성 장치로 스킬을 합치면 칸이 비어 새 스킬을 얻을 수 있어요.</p>' : ''}</div>`);
      return;
    }
    const ok = usable().filter((i) => G.slots[i].ids.length === 1), sel = field.sel;
    let prev = '스킬 2개를 고르세요';
    if (sel.length === 2) { const f = fusePreview(sel); prev = `<b>${esc(f.icon)} ${esc(f.name)}</b><br>${esc(f.desc)}<br><span>${esc(f.concept)}</span>`; }
    showScreen(`<div class="panel slim"><div class="lvtitle">⚛ 스킬 합성 장치</div>
      <p class="sub center">스킬 2개를 하나로 합쳐요. 칸이 하나 비어서 새 스킬도 얻을 수 있어요.</p>
      <div class="cards">${ok.map((i) => { const v = slotView(i); return card('fsel', i, v, v.desc, sel.includes(i) ? 'on' : ''); }).join('')}</div>
      ${ok.length < 2 ? '<p class="empty">합성하려면 열린 스킬이 2개 필요해요. 레벨을 올리거나 스킬 상자를 찾은 뒤 다시 오세요. (합성된 스킬은 다시 합칠 수 없어요)</p>' : `<div class="fprev">${prev}</div>`}
      <div class="row mid"><button class="btn primary" data-act="fuse" ${sel.length === 2 ? '' : 'disabled'}>합성하기</button><button class="btn" data-act="fclose">나중에</button></div></div>`);
  }
  function fusePreview(sel) {
    const [a, b] = sel, keep = G.slots[a];
    G.slots[a] = { ids: [keep.ids[0], G.slots[b].ids[0]], lv: Math.max(keep.lv, G.slots[b].lv) };
    const v = slotView(a); G.slots[a] = keep; return v;
  }
  function doFuse() {
    const [a, b] = field.sel.slice().sort(), A = G.slots[a], B = G.slots[b];
    G.slots[a] = { ids: [A.ids[0], B.ids[0]], lv: Math.max(A.lv, B.lv) }; G.slots[b] = null;
    G.p.skillCd[a] = 0; G.p.skillCd[b] = 0;
    field.o.used = true; field = null; buildSkillButtons(); resume();
    const v = slotView(a); setTimeout(() => skillCall(`${v.icon} ${v.name}!`, '스킬 합성 완료', v.tcolor), 60);
  }
  function pickField(i) {
    const q = field.opts[i]; if (!q) return;
    if (q.id) learnSkill(q.id); else tierUp(q.up);
    field.o.used = true; field = null; buildSkillButtons(); resume();
  }
  function drawObj(o, t) {
    const d = OBJ[o.kind], x = o.x, y = o.y;
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    circle(x, y, 34 + Math.sin(t * 4) * 3, d.color + '33'); ctx.restore();
    if (o.kind === 'ally') { drawAlly(o.ally, x, y, t, 1.5); }
    else if (o.kind === 'fuse') {
      ctx.fillStyle = '#334155'; roundRect(x - 26, y + 4, 52, 16, 5); ctx.fill();
      ctx.fillStyle = 'rgba(192,132,252,0.3)'; roundRect(x - 20, y - 34, 40, 40, 12); ctx.fill(); ctx.strokeStyle = '#e9d5ff'; ctx.lineWidth = 2; ctx.stroke();
      const a = t * 3; ball(x + Math.cos(a) * 9, y - 14 + Math.sin(a) * 6, 7, '#38bdf8'); ball(x - Math.cos(a) * 9, y - 14 - Math.sin(a) * 6, 7, '#facc15');
    } else {
      ctx.fillStyle = shade(d.color, -0.45); roundRect(x - 21, y - 14, 42, 32, 6); ctx.fill();
      ctx.fillStyle = d.color; roundRect(x - 23, y - 22, 46, 15, 6); ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 2; ctx.stroke();
      labelOn(x, y + 6, 17, o.kind === 'skill' ? '★' : '+');
    }
    labelOn(x, y - 50, 13, o.kind === 'ally' ? D.ALLIES[o.ally].name : d.name);
  }
  function drawAlly(id, x, y, t, s) {
    ctx.save(); ctx.translate(x, y + Math.sin(t * 5 + x * 0.01) * 2); ctx.scale(s, s);
    if (id === 'sigma') {
      ctx.fillStyle = '#e2e8f0'; roundRect(-11, -11, 22, 19, 6); ctx.fill(); ctx.strokeStyle = '#0284c7'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = '#0f172a'; roundRect(-8, -7, 16, 8, 3); ctx.fill(); circle(-3.5, -3, 2, '#38bdf8'); circle(3.5, -3, 2, '#38bdf8');
      ctx.beginPath(); ctx.moveTo(0, -11); ctx.lineTo(0, -16); ctx.stroke(); circle(0, -17, 2.4, '#f97316');
    } else if (id === 'mito') {
      ctx.rotate(-0.25); ctx.fillStyle = '#fb923c'; ctx.beginPath(); ctx.ellipse(0, 0, 15, 10, 0, 0, TAU); ctx.fill(); ctx.strokeStyle = '#9a3412'; ctx.lineWidth = 2; ctx.stroke();
      ctx.strokeStyle = '#fed7aa'; ctx.beginPath(); for (let i = -9; i <= 9; i += 3) ctx.lineTo(i, i % 2 ? 6 : 2); ctx.stroke(); eyes(0, -3, 6, false);
    } else {
      ctx.lineWidth = 8; ctx.strokeStyle = '#ef4444'; ctx.beginPath(); ctx.arc(0, -2, 9, Math.PI, 0); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-9, -2); ctx.lineTo(-9, 5); ctx.moveTo(9, -2); ctx.lineTo(9, 5); ctx.stroke();
      ctx.strokeStyle = '#e2e8f0'; ctx.beginPath(); ctx.moveTo(-9, 5); ctx.lineTo(-9, 11); ctx.moveTo(9, 5); ctx.lineTo(9, 11); ctx.stroke(); eyes(0, -9, 6, false);
    }
    ctx.restore();
  }
  // 화면 밖에 있는 것의 방향 표시
  function edgeArrow(o, color, icon) {
    const X = (o.x - G.p.x) * ZOOM, Y = (o.y - G.p.y) * TILT * ZOOM;
    if (Math.abs(X) < W / 2 - 20 && Math.abs(Y) < H / 2 - 40) return;
    const a = Math.atan2(Y, X), k = Math.min((W / 2 - 34) / Math.abs(Math.cos(a) || 1e-6), (H / 2 - 92) / Math.abs(Math.sin(a) || 1e-6));
    ctx.save(); ctx.translate(W / 2 + Math.cos(a) * k, H / 2 + Math.sin(a) * k); ctx.save(); ctx.rotate(a);
    ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(26, 0); ctx.lineTo(13, -9); ctx.lineTo(13, 9); ctx.closePath(); ctx.fill(); ctx.restore();
    circle(0, 0, 15, 'rgba(11,16,32,0.85)', color, 2); ctx.font = '15px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff'; ctx.fillText(icon, 0, 1);
    ctx.restore();
  }

  /* ---------------- 보스 격파 → 원소 흡수 ----------------
     남은 적, 이온, 결정이 모두 소용돌이치며 가운데로 빨려 들어가고, 큰 원소가 그만큼 커진다.
     흡수된 경험치와 이온은 큰 원소를 먹을 때 한꺼번에 받는다. */
  function startAbsorb(boss) {
    const p = G.p, lim = (v, m) => Math.max(-m, Math.min(m, v));
    // 항상 화면 안에서 보이도록, 보스가 너무 멀면 안쪽으로 당김
    let ox = p.x + lim(boss.x - p.x, W * 0.28 / ZOOM), oy = p.y + lim(boss.y - p.y, H * 0.2 / ZOOM / TILT);
    const at = { x: ox, y: oy }; inArena(at, 60); ox = at.x; oy = at.y;
    const orb = { x: ox, y: oy, sym: boss.def.element, t: 0, mag: false, ready: false, abs: [], eaten: 0, total: 0, grow: 0.35, pulse: 0, xp: 0, syms: [] };
    const add = (kind, o, color) => {
      const dx = o.x - ox, dy = o.y - oy, d = Math.hypot(dx, dy);
      orb.abs.push({ kind, o, color, x: o.x, y: o.y, px: o.x, py: o.y, d, a: Math.atan2(dy, dx), wait: 0.2 + Math.min(1.2, d / 650) + rand(0, 0.2), t: 0, dur: rand(0.75, 1), s: 1, v: 0 });
    };
    for (const o of G.enemies) {
      if (o.dead || o === boss) continue;
      o.dead = true; o.flash = 0; o.stun = 0; G.kills++;
      if (o.elite) orb.xp += o.xp; else if (Math.random() < C.gemRate) orb.xp += o.xp * C.xpScale;
      if (o.sym && Math.random() < D.ION_DROP.normal * 1.5) orb.syms.push(o.sym);
      add('enemy', o, o.color || o.def.color);
    }
    for (const it of G.items) { orb.syms.push(it.sym); add('item', it, elColor(it.sym)); }
    for (const q of G.gems) { orb.xp += q.v; add('gem', q, '#60a5fa'); }
    orb.total = orb.abs.length;
    G.items = []; G.gems = []; G.ebullets = []; G.shots = []; G.zones = []; G.turrets = [];
    G.bossOrb = orb;
  }
  function updateAbsorb(o, dt) {
    o.pulse = Math.max(0, o.pulse - dt * 5);
    for (const q of o.abs) {
      if (q.wait > 0) { q.wait -= dt; continue; }
      q.t += dt / q.dur;
      const k = Math.min(1, q.t), e = Math.pow(k, 2.3), r = q.d * (1 - e), a = q.a + e * 3.2;   // 처음엔 천천히, 끝으로 갈수록 빠르게
      q.px = q.x; q.py = q.y;
      q.x = o.x + Math.cos(a) * r; q.y = o.y + Math.sin(a) * r; q.s = 1 - e * 0.65; q.v = Math.hypot(q.x - q.px, q.y - q.py) / dt;
      if (k >= 1) {
        q.done = true; o.eaten++; o.pulse = 1;
        G.shake = Math.max(G.shake, 3 + 5 * o.eaten / o.total);
        if (o.eaten % Math.max(2, Math.ceil(o.total / 50)) === 0) spark(o.x, o.y, q.color, 2);
      }
    }
    o.abs = o.abs.filter((q) => !q.done);
    const full = 1.05 + Math.min(0.6, o.total / 700);   // 많이 흡수할수록 더 큰 원소
    o.grow = 0.35 + (full - 0.35) * (o.total ? o.eaten / o.total : 1);
    if (!o.abs.length && o.t > 0.8) {
      o.ready = true; o.pulse = 1.6; G.shake = 18; G.flash = 0.7; G.flashColor = elColor(o.sym);
      G.zones.push({ kind: 'emp', tint: '253,224,71', x: o.x, y: o.y, r: 0, maxR: 420, speed: 1000 });
      spark(o.x, o.y, elColor(o.sym), 24);
      toast(`✨ 원소 ${o.total}개 흡수 완료! 큰 ${EL[o.sym].name}를 먹자`.replace(/([가-힣])를 먹자/, (m, c) => c + ((c.charCodeAt(0) - 0xAC00) % 28 ? '을' : '를') + ' 먹자'), 4);
    }
  }
  // 이번 스테이지에서 떨어지는 원소 (이온은 잘 나오고, 원자는 가끔)
  function dropItem(x, y, sym) {
    if (sym && EL[sym]) { if (G.items.length < 120) G.items.push({ x, y, sym, mag: false }); return; }
    const n = G.stage + 1;
    const pool = D.ELEMENTS.filter((e) => e.src === 'd' && e.from <= n && e.to >= n);
    if (!pool.length) return;
    let tot = 0; for (const e of pool) tot += e.ion ? 1 : 0.35;
    let r = Math.random() * tot, el = pool[0];
    for (const e of pool) { r -= e.ion ? 1 : 0.35; if (r <= 0) { el = e; break; } }
    if (G.items.length < 120) G.items.push({ x, y, sym: el.sym, mag: false });
  }
  function dropGem(x, y, v) {
    if (G.gems.length > 450) { const g = pick(G.gems); g.v += v; return; }
    G.gems.push({ x, y, v, mag: false });
  }

  // 동시에 나올 수 있는 적 수: 화면이 끊기면 줄이고, 여유가 생기면 다시 늘림
  const capMax = () => (isTouch() ? C.maxEnemiesTouch : C.maxEnemies);
  let liveCap = capMax(), frameAvg = 16, slowT = 0, fastT = 0, upWait = 4000;
  function tuneCap(ms) {
    if (view.fps === 30) ms /= 2;               // 30프레임으로 정했으면 그 속도가 정상
    if (ms > 200) return;                       // 탭 전환 등으로 멈춘 프레임은 무시
    frameAvg += (ms - frameAvg) * 0.03;
    slowT = frameAvg > 23 ? slowT + ms : Math.max(0, slowT - ms);
    fastT = frameAvg < 19 ? fastT + ms : 0;
    if (!view.sharp && slowT > 2500 && quality > 0.81) { quality = Math.max(0.8, quality - 0.1); slowT = fastT = 0; upWait = Math.min(60000, upWait * 2); frameAvg = 17; resize(); return; }   // 계속 끊기면 화질을 살짝 낮춤
    if (fastT > upWait && quality < 1) { quality = Math.min(1, quality + 0.1); fastT = 0; resize(); return; }   // 괜찮아지면 원래 화질로 되돌림
    if (frameAvg > 27) liveCap = Math.max(110, liveCap - 1.5);                                          // 그래도 끊기면 몹 수를 줄임
    else if (frameAvg < 20) liveCap = Math.min(capMax(), liveCap + 0.5);
  }
  /* ---------------- 경계선 · 보스 분노 ---------------- */
  const inArena = (o, pad) => { const m = G.arena - pad; o.x = Math.max(-m, Math.min(m, o.x)); o.y = Math.max(-m, Math.min(m, o.y)); };
  const rageMul = (k) => 1 + G.rage * k;
  // 몹 강화 단계: 스테이지 안에서 10초마다 1단계 (다음 스테이지에서는 1부터, 대신 기본 능력치가 더 높음)
  const threat = () => Math.min(C.threatMax, 1 + Math.floor(G.stageT / C.threatEvery));
  const threatMul = (k) => 1 + (threat() - 1) * k;
  function rageUpdate(dt) {
    if (G.arena > G.arenaTo) G.arena = Math.max(G.arenaTo, G.arena - 45 * dt);
    if (!G.boss || G.boss.dead) return;
    G.bossT += dt;
    if (G.rage < C.rageMax && G.bossT >= (G.sd.last ? 110 : C.rageAfter) + G.rage * C.rageEvery) {
      G.rage++; G.shake = 10; G.flash = 0.4; G.flashColor = '#ef4444';
      G.arenaTo = Math.max(C.arenaMin, G.arenaTo - 90);
      if (G.rage === 1) showBanner('⚠ 시간 초과', '보스 분노!', '적이 모두 강해지고 경계선이 좁아진다');
      else toast(`🔥 보스 분노 ${G.rage}단계`, 1.5);
    }
  }
  function spawnUpdate(dt) {
    const s = stageDef();
    if (G.bossOrb) return;
    if (G.ox) return;
    G.stageT += dt;
    // 처음엔 한산하다가 보스가 가까워질수록 기하급수적으로 몰려온다
    const k = Math.min(1, G.stageT / s.time);
    const rate = G.bossSpawned ? s.rate[1] * C.bossRate * rageMul(0.35) : s.rate[0] * Math.pow(s.rate[1] / s.rate[0], k);
    G.spawnAcc = Math.min(G.spawnAcc + rate * dt, 12);
    G.hordeT = (G.hordeT || 0) - dt;
    if (G.hordeT <= 0) { G.hordeT = rand(0.8, 1.5); for (let i = 0; i < 8; i++) { G.hordeA = Math.random() * TAU; if (edgeSpot(G.hordeA, 0)) break; } }   // 떼가 몰려오는 방향
    while (G.spawnAcc >= 1 && G.enemies.length < liveCap) {
      G.spawnAcc -= 1;
      const swarm = k > 0.4 && Math.random() < 0.7;
      spawn(pick(s.enemies), swarm ? { a: G.hordeA + rand(-0.4, 0.4), back: rand(0, 140) } : null);
    }
    if (!s.last && !G.hordeWarned && !G.bossSpawned && k >= C.hordeAt) {
      G.hordeWarned = true; G.shake = Math.max(G.shake, 10);
      toast('⚠ 대군이 몰려온다! 보스가 나올 때까지 버텨라');
    }
    if (!s.last && !G.eliteSpawned && G.stageT >= s.time * D.COURSES[G.course].elites[G.elites]) {
      if (++G.elites >= D.COURSES[G.course].elites.length) G.eliteSpawned = true;
      const t = pick(s.enemies);
      spawn(t, { elite: true });
      toast(`정예 ${D.ENEMIES[t].name} 등장! 처치하면 보너스 카드`);
    }
    if (!G.bossSpawned && G.stageT >= s.time) {
      G.bossSpawned = true;
      G.boss = spawn(s.boss, { boss: true });
      showBanner(s.last ? '👑 마지막 보스' : '⚠ 보스 등장', G.boss.def.name, s.last ? '“네가 아는 과학은 모두 틀렸다!” 오개념을 바로잡아 쓰러뜨려라' : G.boss.def.info);
      if (s.last) { G.shake = 22; G.flash = 1; G.flashColor = '#a855f7'; }
    }
  }

  /* ---------------- 보스 패턴 ---------------- */
  function ebullet(e, ang, speed) {
    G.ebullets.push({ x: e.x + Math.cos(ang) * e.r * 0.8, y: e.y + Math.sin(ang) * e.r * 0.8, vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed,
      r: 7, dmg: Math.round(e.dmg * 0.6 * rageMul(0.15)), life: 5, color: e.def.color });
  }
  function bossPattern(e) {
    const def = e.def, p = G.p, n = danger();
    const pat = pick(def.patterns);
    e.pt = Math.max(1.4, 2.8 - n * 0.13);
    const ang = Math.atan2(p.y - e.y, p.x - e.x);
    if (pat === 'radial') {
      const cnt = 10 + n * 2, off = Math.random() * TAU;
      for (let i = 0; i < cnt; i++) ebullet(e, off + i * TAU / cnt, 140 + n * 9);
    } else if (pat === 'aimed') {
      for (let k = -2; k <= 2; k++) ebullet(e, ang + k * 0.17, 220 + n * 10);
    } else if (pat === 'summon') {
      const cnt = 4 + Math.floor(n / 2);
      for (let i = 0; i < cnt; i++) { const a = i * TAU / cnt; spawn(def.minion, { x: e.x + Math.cos(a) * e.r * 1.7, y: e.y + Math.sin(a) * e.r * 1.7 }); }
    } else if (pat === 'charge') {
      e.windup = 0.75; e.cdx = Math.cos(ang); e.cdy = Math.sin(ang);
    }
  }
  // 가까이 붙은 플레이어에 대한 대응: 붙어 있으면 내려찍기, 체력이 절반이 되면 2단계
  const slamR = (e) => e.r + 105 + Math.min(45, danger() * 5);
  function bossClose(e, d, dt) {
    const cap = e.maxHp * (G.sd.last ? (G.open > 0 ? 0.13 : 0.032) : G.step ? C.bossCap : C.bossCap1);
    e.guard = Math.min(cap * 0.8, e.guard + cap * dt);
    e.slamCd -= dt;
    e.near = d < slamR(e) - 15 ? e.near + dt : Math.max(0, e.near - dt * 2);
    if (e.near > 0.7 && e.slamCd <= 0 && e.slam <= 0 && !(e.windup > 0) && !(e.charge > 0) && !(e.stun > 0)) { e.slam = e.slamMax = Math.max(0.55, 0.9 - danger() * 0.03); e.slamCd = Math.max(2, 3.4 - danger() * 0.08); }
    if (G.sd.last) {   // 대마왕 전용: 회오리 탄막
      if (e.spiral > 0 && !(e.stun > 0)) { e.spiral -= dt; e.sp = (e.sp || 0) - dt; if (e.sp <= 0) { e.sp = 0.13; e.sa = (e.sa || 0) + 0.33; for (let i = 0; i < 3; i++) ebullet(e, e.sa + i * TAU / 3, 165); } }
      e.spT = (e.spT || 6) - dt; if (e.spT <= 0) { e.spT = rand(6, 8); e.spiral = 2.4; }
    } else if (e.phase === 1 && e.hp < e.maxHp * 0.5) {
      e.phase = 2; e.pt = 0.5; e.stun = 0; pushPlayer(520); G.shake = 14; G.flash = 0.4; G.flashColor = '#ef4444';
      G.zones.push({ kind: 'emp', tint: '248,113,113', x: e.x, y: e.y, r: 0, maxR: 340, speed: 900 });
      const n = 12 + Math.floor(danger()); for (let i = 0; i < n; i++) ebullet(e, i * TAU / n, 150 + danger() * 7);
      toast(`🔥 ${e.def.name} 2단계! 더 빨라졌다`, 1.8);
    }
  }
  /* 번개: 한곳에 오래 머물면 떨어지고, 폭풍 스테이지에서는 주변에도 떨어짐. 노란 원이 차오르면 피하기 */
  function strike(x, y, r, delay) { const o = { x, y }; inArena(o, 20); G.zones.push({ kind: 'strike', x: o.x, y: o.y, r, tt: 0, dur: delay }); }
  function stormUpdate(dt) {
    const p = G.p; if (G.ox || G.bossOrb || !G.step) return;
    if (!G.anchor || Math.hypot(p.x - G.anchor.x, p.y - G.anchor.y) > 95) { G.anchor = { x: p.x, y: p.y }; G.camp = 0; }
    G.camp += dt;
    if (G.camp > 3.2) {
      G.camp = 1.7; strike(p.x, p.y, 78, 1);
      if (!G.campTold) { G.campTold = true; toast('⚡ 한곳에 가만히 있으면 번개가 떨어져요! 계속 움직이세요', 3); }
    }
    if (G.sd.gim.includes('storm')) { G.stormT -= dt; if (G.stormT <= 0) { G.stormT = rand(1, 1.7); const a = Math.random() * TAU, R = rand(0, 190); strike(p.x + Math.cos(a) * R + (p.moving ? p.face.x * 90 : 0), p.y + Math.sin(a) * R + (p.moving ? p.face.y * 90 : 0), 68, 1.05); } }
  }
  /* ---------------- 마지막 보스: 각성 + O·X 대결 ---------------- */
  function awaken() {   // 마지막 무대: 체력 완전 회복, 모든 무기가 황금 3단계로, 스킬 쿨타임 초기화
    const p = G.p; G.st = calcStats(); p.hp = G.st.maxHp; p.skillCd = [0, 0, 0];
    oxHide(); lastHud.oxb = '';
    for (const w of p.weapons) { w.lv = C.maxWeaponLv; w.evo = true; markSeen('v_' + w.id); }
    G.slotsDirty = true; G.flash = 1; G.flashColor = '#fbbf24'; spark(p.x, p.y, '#fbbf24', 60);
    G.oxPool = shuffle(D.OX.slice());
    showBanner('✨ 최종 각성', '모든 무기 3단계!', '지금까지 모은 과학의 힘이 깨어났다. 체력도 완전 회복!');
  }
  function startOX(e) {
    const p = G.p, m = G.arena - 330, cx = Math.max(-m, Math.min(m, p.x)), cy = Math.max(-m, Math.min(m, p.y));
    for (const q of G.enemies) if (!q.boss) { q.dead = true; spark(q.x, q.y, '#a855f7', 3); }
    G.ebullets = []; G.zones = []; G.shots = []; p.dash = null; p.kx = p.ky = 0; p.x = cx; p.y = cy;
    e.x = cx; e.y = cy - 235; e.slam = e.windup = e.charge = 0; e.kx = e.ky = 0;
    const q = (G.oxPool && G.oxPool.pop()) || pick(D.OX), low = H < 520 ? 150 : 40;
    G.ox = { q, t: D.COURSES[G.course].oxTime, max: D.COURSES[G.course].oxTime, O: { x: cx - 165, y: cy + low }, X: { x: cx + 165, y: cy + low }, r: 88 };
    G.shake = 16; G.flash = 0.7; G.flashColor = '#a855f7'; lastHud.oxb = '';
    oxPanel(`<span>👑 대마왕의 오개념 공격 ${G.oxN}/${oxAt().length} — 맞으면 ⭕, 틀리면 ❌ 로 달려가세요!</span><b>${esc(q.q)}</b><i id="oxbar"></i>`, '');
  }
  function oxPanel(html, cls) { const el = $('ox'); el.innerHTML = html; el.className = 'show ' + cls; }
  const oxHide = () => { $('ox').className = ''; };
  function oxUpdate(dt) {
    const o = G.ox, p = G.p, e = G.boss;
    if (G.oxShow > 0 && !o) { G.oxShow -= dt; if (G.oxShow <= 0 || (e && e.dead)) { G.oxShow = 0; oxHide(); } }
    if (!o) return;
    if (!e || e.dead) { G.ox = null; oxHide(); return; }
    o.t -= dt; e.stun = 0.2; p.iframe = Math.max(p.iframe, 0.2);
    setStyle('oxb', $('oxbar'), 'width', Math.max(0, 100 * o.t / o.max).toFixed(0) + '%');
    const at = (z) => Math.hypot(p.x - z.x, p.y - z.y) < o.r; o.on = at(o.O) ? 'O' : at(o.X) ? 'X' : '';
    if (o.t > 0) return;
    const ok = o.on === (o.q.a ? 'O' : 'X'); G.oxLog.push({ q: o.q.q, a: o.q.a, exp: o.q.exp, ok }); G.quizTotal++; if (ok) G.quizRight++;
    G.ox = null; e.stun = 0; p.iframe = 0.6;
    const tail = `<b>정답은 ${o.q.a ? '⭕' : '❌'}</b><p>${esc(o.q.exp)}</p>`;
    if (ok) {   // 정답: 보스가 쓰러져 장갑이 풀림
      e.stun = 5; G.open = 5; G.shake = 20; G.flash = 0.8; G.flashColor = '#fde047'; p.hp = Math.min(G.st.maxHp, p.hp + G.st.maxHp * 0.25); p.skillCd = [0, 0, 0];
      G.zones.push({ kind: 'emp', tint: '253,224,71', tier: 2, x: e.x, y: e.y, r: 0, maxR: 420, speed: 900 }); spark(e.x, e.y, '#fde047', 60);
      oxPanel(`<span>⭕ 정답! 5초 동안 보스 장갑이 풀렸다 — 총공격!</span>${tail}`, 'ok');
    } else {
      p.iframe = 0; damagePlayer(G.st.maxHp * 0.3); for (let i = 0; i < 26; i++) ebullet(e, i * TAU / 26, 190);
      oxPanel(`<span>❌ 틀렸어요! 대마왕의 반격!</span>${tail}`, 'no');
    }
    G.oxShow = 4;   // 해설을 4초 보여 줌. 그동안 다음 문제는 나오지 않음
    e.phase = G.oxN >= 2 ? 2 : 1; const look = [['#1b0a2e', '168,85,247'], ['#2a0a18', '244,63,94'], ['#241703', '251,191,36']][Math.min(2, G.oxN - 1)]; G.sd.bg = look[0]; G.sd.grid = look[1];   // 문제마다 무대 색이 바뀜
    e.pt = 1; e.spiral = 0;
  }
  function pushPlayer(v) {
    const p = G.p, b = G.boss; if (!b || p.dash) return;
    const dx = p.x - b.x, dy = p.y - b.y, d = Math.hypot(dx, dy) || 1; p.kx = dx / d * v; p.ky = dy / d * v;
  }
  function bossSlam(e, dx, dy, d) {
    const R = slamR(e); G.shake = Math.max(G.shake, 13);
    G.zones.push({ kind: 'emp', tint: '248,113,113', tier: 1, x: e.x, y: e.y, r: e.r, maxR: R + 20, speed: 700 }); spark(e.x, e.y, '#f87171', 24);
    if (d < R + G.p.r) { G.p.iframe = 0; damagePlayer(e.dmg * (G.step ? 1.4 : 1.1) * rageMul(0.15)); pushPlayer(620); }
  }
  function updateEBullets(dt) {
    const p = G.p, st = G.st;
    for (const b of G.ebullets) {
      b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
      if (Math.abs(b.x) > G.arena || Math.abs(b.y) > G.arena) b.life = 0;
      if (b.life > 0 && Math.hypot(b.x - p.x, b.y - p.y) < b.r + p.r - 2) {
        if (p.buffs.shield > 0) { p.charge += b.dmg; b.life = 0; spark(b.x, b.y, '#fde047', 4); }
        else if (p.iframe <= 0) { damagePlayer(b.dmg); b.life = 0; }
      }
    }
    G.ebullets = G.ebullets.filter((b) => b.life > 0);
  }

  // 같은 칸의 적끼리 살짝 밀어내기 (겹침 방지)
  const GN = 64, CS = 40, gridHead = new Int32Array(GN * GN); let gridNext = new Int32Array(1024);
  const gcell = (v) => Math.max(0, Math.min(GN - 1, Math.floor(v / CS) + GN / 2));
  function separate() {
    const E = G.enemies, n = E.length;
    if (gridNext.length < n) gridNext = new Int32Array(n * 2);
    gridHead.fill(-1);
    for (let i = 0; i < n; i++) { const c = gcell(E[i].x) * GN + gcell(E[i].y); gridNext[i] = gridHead[c]; gridHead[c] = i; }
    for (let i = 0; i < n; i++) {
      const e = E[i], cx = gcell(e.x), cy = gcell(e.y), k = e.boss ? 0.05 : 0.3;
      for (let gx = Math.max(0, cx - 1); gx <= cx + 1 && gx < GN; gx++) for (let gy = Math.max(0, cy - 1); gy <= cy + 1 && gy < GN; gy++) {
        for (let j = gridHead[gx * GN + gy]; j >= 0; j = gridNext[j]) {
          if (j === i) continue;
          const o = E[j], dx = e.x - o.x, dy = e.y - o.y, rr = e.r + o.r, d2 = dx * dx + dy * dy;
          if (d2 > 0.01 && d2 < rr * rr) { const d = Math.sqrt(d2), push = (rr - d) * k / d; e.x += dx * push; e.y += dy * push; }
        }
      }
    }
  }

  function updateEnemies(dt) {
    const p = G.p, st = G.st;
    const despawnR = Math.hypot(W, H / TILT) / ZOOM + 200;
    for (const e of G.enemies) {
      if (e.dead) continue;
      const dx = p.x - e.x, dy = p.y - e.y, d = Math.hypot(dx, dy) || 1;
      if (e.boss) bossClose(e, d, dt);
      if (e.stun > 0) e.stun -= dt;
      else if (e.slam > 0) { e.slam -= dt; if (e.slam <= 0) bossSlam(e, dx, dy, d); }
      else if (e.windup > 0) { e.windup -= dt; if (e.windup <= 0) e.charge = e.boss ? 0.7 : 0.45; }
      else if (e.charge > 0) { e.charge -= dt; e.x += e.cdx * 540 * dt; e.y += e.cdy * 540 * dt; }
      else {
        const sp = e.speed * (e.boss ? rageMul(0.18) * (e.phase === 2 ? 1.2 : 1) : rageMul(0.1) * threatMul(0.035));
        if (e.role) {
          e.rt -= dt;
          if (e.role === 'dash' && e.rt <= 0 && d < 300) { e.rt = rand(2.6, 4); e.windup = 0.6; e.cdx = dx / d; e.cdy = dy / d; }
          else if (e.role === 'shoot' && e.rt <= 0 && d < 430) { e.rt = rand(2.2, 3.2); ebullet(e, Math.atan2(dy, dx), 190); }
        }
        if (!(e.role === 'shoot' && d < 260)) { e.x += dx / d * sp * dt; e.y += dy / d * sp * dt; }
        if (e.boss) { e.pt -= dt * rageMul(0.15) * (e.phase === 2 ? 1.35 : 1); if (e.pt <= 0) bossPattern(e); }
      }
      e.x += e.kx * dt; e.y += e.ky * dt;
      const decay = Math.pow(0.001, dt); e.kx *= decay; e.ky *= decay;
      e.flash -= dt; if (e.born > 0) e.born -= dt;
      if (d < e.r + p.r && p.iframe <= 0 && !(e.born > 0)) {
        damagePlayer(e.dmg * rageMul(0.15) * (e.boss ? 1 : threatMul(0.08)));
        if (p.buffs.shield > 0 && !e.boss) { e.kx -= dx / d * 400; e.ky -= dy / d * 400; }
      }
      inArena(e, e.r);   // 밀려나거나 경계선이 좁아져도 항상 안쪽
      // 너무 멀어진 일반 적은 반대편으로 다시 등장
      if (!e.boss && !e.elite && d > despawnR) {
        const s = spawnSpot(Math.atan2(dy, dx) + rand(-0.6, 0.6), 0);
        e.x = s.x; e.y = s.y; e.born = s.born || 0;
      }
    }
  }

  /* ---------------- 무기 ---------------- */
  function nearestEnemies(n, range) {
    const p = G.p, list = [];
    if (n === 1) {   // 가장 가까운 하나만 찾을 때는 정렬하지 않음
      let best = null, bd = range * range;
      for (const e of G.enemies) { if (e.dead) continue; const dx = e.x - p.x, dy = e.y - p.y, d = dx * dx + dy * dy; if (d < bd) { bd = d; best = e; } }
      return best ? [best] : [];
    }
    for (const e of G.enemies) {
      if (e.dead) continue;
      const d = Math.hypot(e.x - p.x, e.y - p.y);
      if (d < range) list.push([d, e]);
    }
    list.sort((a, b) => a[0] - b[0]);
    return list.slice(0, n).map((x) => x[1]);
  }

  function fire(w, s, def, kind) {
    const p = G.p;
    // 보스가 가까이 있으면 보스를 우선 조준
    const boss = G.boss && !G.boss.dead && Math.hypot(G.boss.x - p.x, G.boss.y - p.y) < 520 ? G.boss : null;
    const tg = boss || nearestEnemies(1, 700)[0];
    let base = tg ? Math.atan2(tg.y - p.y, tg.x - p.x) : Math.atan2(p.face.y, p.face.x);
    for (let i = 0; i < s.count; i++) {
      const ang = base + (i - (s.count - 1) / 2) * (kind === 'beam' ? 0.22 : 0.18);
      G.shots.push({
        x: p.x, y: p.y, vx: Math.cos(ang) * s.speed, vy: Math.sin(ang) * s.speed,
        r: s.size, dmg: s.dmg, pierce: s.pierce, knock: s.knock, life: kind === 'beam' ? 0.8 : 1.6,
        kind, color: wColor(w), evo: !!w.evo, tier: wTier(w), hit: new Set(),
      });
    }
  }

  const ICO = { bounce: '●', homing: 'U', burst: 'pH', helix: 'DNA', seed: '❀' };
  function shoot(kind, ang, s, w, more) {
    G.shots.push(Object.assign({ x: G.p.x, y: G.p.y, vx: Math.cos(ang) * s.speed, vy: Math.sin(ang) * s.speed, r: s.size, dmg: s.dmg, pierce: s.pierce, knock: s.knock, life: 2, kind, color: wColor(w), evo: false, tier: wTier(w), ico: ICO[kind], hit: new Set() }, more));
  }
  function updateWeapons(dt) {
    const p = G.p;
    for (const w of p.weapons) {
      const def = D.WEAPONS[w.id];
      const s = weaponStats(w);
      w.s = s;
      w.t -= dt;
      switch (def.type) {
        case 'projectile':
        case 'beam':
          if (w.t <= 0) { w.t = s.cd; fire(w, s, def, def.type === 'beam' ? 'beam' : 'ball'); }
          break;
        case 'aura':
          if (w.t <= 0) {
            w.t = s.cd; w.pulse = 1;
            for (const e of G.enemies) {
              if (e.dead) continue;
              const dx = e.x - p.x, dy = e.y - p.y, d = Math.hypot(dx, dy) || 1;
              if (d < s.radius + e.r) hurt(e, s.dmg, dx / d, dy / d, s.knock);
            }
          }
          w.pulse = Math.max(0, (w.pulse || 0) - dt * 3);
          break;
        case 'orbit': {
          w.ang += s.spin * dt;
          w.orbs = [];
          for (let i = 0; i < s.count; i++) {
            const a = w.ang + i * TAU / s.count;
            w.orbs.push({ x: p.x + Math.cos(a) * s.radius, y: p.y + Math.sin(a) * s.radius });
          }
          for (const e of G.enemies) {
            if (e.dead || (e.hitCd[w.id] || 0) > G.t) continue;
            for (const o of w.orbs) {
              const dx = e.x - o.x, dy = e.y - o.y, d = Math.hypot(dx, dy) || 1;
              if (d < e.r + s.size) { hurt(e, s.dmg, dx / d, dy / d, s.knock); e.hitCd[w.id] = G.t + 0.4; break; }
            }
          }
          break;
        }
        case 'well':
        case 'zone':
          if (w.t <= 0) {
            w.t = s.cd;
            const cands = nearestEnemies(40, 520);
            for (let i = 0; i < s.count; i++) {
              const tg = cands.length ? pick(cands) : null;
              const x = tg ? tg.x : p.x + rand(-200, 200), y = tg ? tg.y : p.y + rand(-200, 200);
              G.zones.push({ kind: def.type, x, y, r: s.radius, life: s.duration, max: s.duration, dmg: s.dmg, tick: s.tick, tt: 0, pull: s.pull || 0, color: wColor(w), tier: wTier(w) });
            }
          }
          break;
        case 'drop':   // 머리 위에서 떨어뜨림
          if (w.t <= 0) {
            const c = nearestEnemies(18, 420); if (!c.length) { w.t = 0.3; break; }
            w.t = s.cd;
            for (let i = 0; i < s.count; i++) { const e = G.boss && !G.boss.dead && i === 0 && c.includes(G.boss) ? G.boss : pick(c); G.zones.push({ kind: 'lob', high: 260, x: e.x, y: e.y, sx: e.x, sy: e.y, tt: 0, dur: 0.45 + i * 0.1, r: s.radius, dmg: s.dmg, knock: s.knock, color: wColor(w), tier: wTier(w) }); }
          }
          break;
        case 'bounce': case 'homing': case 'disc': case 'helix':
          if (w.t <= 0) {
            const c = nearestEnemies(Math.max(3, s.count), 560); if (!c.length) { w.t = 0.25; break; }
            w.t = s.cd;
            let off = 0;
            for (let i = 0; i < s.count; i++) {
              if (def.type !== 'helix' || i % 2 === 0) off = rand(-0.5, 0.5);   // 이중 나선의 두 가닥은 같은 방향
              const j = def.type === 'helix' ? i >> 1 : i, e = c[j % c.length], ang = Math.atan2(e.y - p.y, e.x - p.x) + (j >= c.length ? off : 0);
              shoot(def.type, ang, s, w, def.type === 'helix' ? { ang, cx: p.x, cy: p.y, ph: i % 2 ? Math.PI : 0, tt: 0 } : def.type === 'disc' ? { out: 0.55, life: 5, sp: s.speed } : def.type === 'homing' ? { sp: s.speed, find: 0, life: 3 } : null);
            }
          }
          break;
        case 'burst':
          if (w.t <= 0) { w.t = s.cd; const a0 = Math.random() * TAU; for (let i = 0; i < s.count; i++) shoot('burst', a0 + i * TAU / s.count, s, w, { life: 0.85 }); }
          break;
        case 'mine':
          if (w.t <= 0) {
            w.t = s.cd; const old = G.zones.filter((z) => z.kind === 'mine'); if (old.length > 9) old[0].done = true;
            for (let i = 0; i < s.count; i++) G.zones.push({ kind: 'mine', x: p.x + (i ? rand(-60, 60) : 0), y: p.y + (i ? rand(-60, 60) : 0), arm: 0.4, life: 14, r: s.radius, dmg: s.dmg, knock: s.knock, color: wColor(w), tier: wTier(w) });
          }
          break;
        case 'sweep':
          w.ang += s.spin * dt;
          for (const e of G.enemies) {
            if (e.dead || (e.hitCd[w.id] || 0) > G.t) continue;
            const dx = e.x - p.x, dy = e.y - p.y, d = Math.hypot(dx, dy) || 1; if (d > s.radius + e.r) continue;
            for (let i = 0; i < s.count; i++) {
              const a = w.ang + i * TAU / s.count, f = dx * Math.cos(a) + dy * Math.sin(a);
              if (f > 0 && Math.abs(dy * Math.cos(a) - dx * Math.sin(a)) < e.r + 9) { hurt(e, s.dmg, dx / d, dy / d, s.knock); e.hitCd[w.id] = G.t + 0.5; break; }
            }
          }
          break;
        case 'lob':   // 포물선으로 던져 떨어진 곳에서 폭발
          if (w.t <= 0) {
            w.t = s.cd;
            const c = nearestEnemies(30, 480); if (!c.length) { w.t = 0.3; break; }
            for (let i = 0; i < s.count; i++) { const tg = pick(c); G.zones.push({ kind: 'lob', x: tg.x + rand(-15, 15), y: tg.y + rand(-15, 15), sx: p.x, sy: p.y, tt: 0, dur: 0.55 + i * 0.07, r: s.radius, dmg: s.dmg, knock: s.knock, color: wColor(w), tier: wTier(w) }); }
          }
          break;
        case 'arc':   // 가까운 적을 바로 맞히는 전기 신호
          if (w.t <= 0) {
            const c = nearestEnemies(s.count, s.range); if (!c.length) { w.t = 0.2; break; }
            w.t = s.cd;
            for (const e of c) { G.bolts.push({ pts: [{ x: p.x, y: p.y }, { x: e.x, y: e.y }], life: 0.2, max: 0.2, thin: true, tier: wTier(w), seed: Math.random() * 100 }); hurt(e, s.dmg, 0, 0, 0); }
          }
          break;
        case 'wave':
          if (w.t <= 0) {
            w.t = s.cd;
            G.zones.push({ kind: 'wave', x: p.x, y: p.y, r: 0, maxR: s.radius, speed: s.speed, dmg: s.dmg, knock: s.knock, hit: new Set(), color: wColor(w), tier: wTier(w) });
          }
          break;
      }
    }
  }

  function updateShots(dt) {
    for (const b of G.shots) {
      if (b.kind === 'helix') {   // 두 가닥이 꼬이며 전진
        b.tt += dt; b.cx += b.vx * dt; b.cy += b.vy * dt; const o = Math.sin(b.tt * 9 + b.ph) * 26;
        b.x = b.cx - Math.sin(b.ang) * o; b.y = b.cy + Math.cos(b.ang) * o;
      } else {
        if (b.kind === 'disc') {   // 날아갔다가 되돌아옴
          b.out -= dt;
          if (b.out <= 0) {
            if (!b.back) { b.back = true; b.hit.clear(); }
            const dx = G.p.x - b.x, dy = G.p.y - b.y, d = Math.hypot(dx, dy) || 1; b.vx = dx / d * b.sp * 1.25; b.vy = dy / d * b.sp * 1.25; if (d < 22) { b.life = 0; continue; }
          }
        } else if (b.kind === 'homing') {
          b.find -= dt;
          if (b.find <= 0 || !b.tg || b.tg.dead) { b.find = 0.35; b.tg = null; let bd = 1e9; for (const e of G.enemies) { if (e.dead || b.hit.has(e)) continue; const d = (e.x - b.x) ** 2 + (e.y - b.y) ** 2; if (d < bd) { bd = d; b.tg = e; } } }
          if (b.tg) { const a = Math.atan2(b.tg.y - b.y, b.tg.x - b.x), k = Math.min(1, dt * 7); b.vx += (Math.cos(a) * b.sp - b.vx) * k; b.vy += (Math.sin(a) * b.sp - b.vy) * k; }
        }
        b.x += b.vx * dt; b.y += b.vy * dt;
      }
      b.life -= dt;
      if (b.life <= 0 || b.pierce <= 0) continue;
      const sp = Math.hypot(b.vx, b.vy) || 1;
      for (const e of G.enemies) {
        if (e.dead || b.hit.has(e)) continue;
        const dx = e.x - b.x, dy = e.y - b.y;
        if (dx * dx + dy * dy < (e.r + b.r) * (e.r + b.r)) {
          b.hit.add(e);
          hurt(e, b.dmg, b.vx / sp, b.vy / sp, b.knock);
          if (--b.pierce <= 0) break;
          if (b.kind === 'bounce') {   // 다음 적에게 튕김
            let n = null, bd = 280 * 280; for (const q of G.enemies) { if (q.dead || b.hit.has(q)) continue; const d = (q.x - b.x) ** 2 + (q.y - b.y) ** 2; if (d < bd) { bd = d; n = q; } }
            if (n) { const a = Math.atan2(n.y - b.y, n.x - b.x); b.vx = Math.cos(a) * sp; b.vy = Math.sin(a) * sp; b.life = Math.max(b.life, 1); }
            break;
          }
        }
      }
    }
    G.shots = G.shots.filter((b) => b.life > 0 && b.pierce > 0);
  }

  function updateZones(dt) {
    const boom = [];
    for (const z of G.zones) {
      if (z.kind === 'wave' || z.kind === 'emp') {
        z.r += (z.speed || 900) * dt;
        if (z.kind === 'wave') {
          for (const e of G.enemies) {
            if (e.dead || z.hit.has(e)) continue;
            const dx = e.x - z.x, dy = e.y - z.y, d = Math.hypot(dx, dy) || 1;
            if (d < z.r + e.r) { z.hit.add(e); hurt(e, z.dmg, dx / d, dy / d, z.knock); }
          }
        }
        z.done = z.r >= z.maxR;
        continue;
      }
      if (z.kind === 'lob') {
        z.tt += dt; if (z.tt < z.dur) continue;
        for (const e of G.enemies) { if (e.dead) continue; const dx = e.x - z.x, dy = e.y - z.y, d = Math.hypot(dx, dy) || 1; if (d < z.r + e.r * 0.5) hurt(e, z.dmg, dx / d, dy / d, z.knock); }
        spark(z.x, z.y, z.color, 5); z.done = true; boom.push({ kind: 'emp', tint: rgbOf(z.color), x: z.x, y: z.y, r: z.r * 0.3, maxR: z.r, speed: 330 });
        continue;
      }
      if (z.kind === 'strike') {
        z.tt += dt; if (z.tt < z.dur) continue;
        z.done = true; G.bolts.push({ pts: [{ x: z.x + 30, y: z.y, h: 420 }, { x: z.x, y: z.y, h: 4 }], life: 0.3, max: 0.3, seed: Math.random() * 100 }); spark(z.x, z.y, '#fde047', 12); G.shake = Math.max(G.shake, 6);
        boom.push({ kind: 'emp', tint: '253,224,71', x: z.x, y: z.y, r: 20, maxR: z.r + 15, speed: 420 });
        if (Math.hypot(G.p.x - z.x, G.p.y - z.y) < z.r + 6 && !G.p.dash && !G.bossOrb) { G.p.iframe = 0; damagePlayer(G.st.maxHp * 0.22 + G.st.armor); }
        continue;
      }
      if (z.kind === 'mine') {
        z.arm -= dt; z.life -= dt; let hit = z.life <= 0;
        if (!hit && z.arm <= 0) for (const e of G.enemies) if (!e.dead && Math.abs(e.x - z.x) < e.r + 14 && Math.abs(e.y - z.y) < e.r + 14) { hit = true; break; }
        if (!hit) continue;
        for (const e of G.enemies) { if (e.dead) continue; const dx = e.x - z.x, dy = e.y - z.y, d = Math.hypot(dx, dy) || 1; if (d < z.r + e.r * 0.5) hurt(e, z.dmg, dx / d, dy / d, z.knock); }
        spark(z.x, z.y, z.color, 6); z.done = true; boom.push({ kind: 'emp', tint: rgbOf(z.color), x: z.x, y: z.y, r: z.r * 0.3, maxR: z.r, speed: 330 });
        continue;
      }
      z.life -= dt; z.tt -= dt;
      if (z.kind === 'belt') {   // 벨트 위의 적을 앞으로 밀어냄
        const cx = Math.cos(z.a), sy = Math.sin(z.a), tick = z.tt <= 0; if (tick) z.tt = 0.4;
        for (const e of G.enemies) {
          if (e.dead) continue; const dx = e.x - z.x, dy = e.y - z.y, f = dx * cx + dy * sy, q = Math.abs(dy * cx - dx * sy);
          if (f < -20 || f > z.len || q > z.r) continue;
          if (!e.boss) { e.x += cx * 190 * dt; e.y += sy * 190 * dt; }
          if (tick) hurt(e, z.dmg, 0, 0, 0);
        }
        z.done = z.life <= 0; continue;
      }
      if (z.move) {   // 태풍: 가까운 적을 따라다님
        z.find = (z.find || 0) - dt;
        if (z.find <= 0) { z.find = 0.8; const c = G.enemies.filter((e) => !e.dead && Math.hypot(e.x - z.x, e.y - z.y) < 380); z.tg = c.length ? pick(c) : null; }
        if (z.tg) { const dx = z.tg.x - z.x, dy = z.tg.y - z.y, d = Math.hypot(dx, dy) || 1; if (d > 8) { z.x += dx / d * 120 * dt; z.y += dy / d * 120 * dt; } }
      }
      if (z.kind === 'well') {
        for (const e of G.enemies) {
          if (e.dead || e.boss) continue;
          const dx = z.x - e.x, dy = z.y - e.y, d = Math.hypot(dx, dy);
          if (d < z.r * 1.4 && d > 4) { e.x += dx / d * z.pull * dt; e.y += dy / d * z.pull * dt; }
        }
      }
      if (z.tt <= 0) {
        z.tt = z.tick;
        for (const e of G.enemies) {
          if (e.dead) continue;
          if (Math.hypot(e.x - z.x, e.y - z.y) < z.r + e.r * 0.5) hurt(e, z.dmg, 0, 0, 0);
        }
      }
      z.done = z.life <= 0;
    }
    G.zones = G.zones.filter((z) => !z.done).concat(boom);
  }

  /* ---------------- 스킬 ---------------- */
  // 큰 글씨는 드문 순간(처음 쓰는 스킬, 스킬 합성, 무기 진화, 동료 합류)에만. 나머지는 캐릭터 위 작은 글씨
  const smallCall = (text, color) => { floatText(text, color || '#fde047', 17, 1.1); G.shake = Math.max(G.shake, 5); };
  let callTimer = null;
  function skillCall(big, small, color) {
    $('banner').classList.remove('show');
    const el = $('skillcall');
    el.innerHTML = `<b style="color:${color || '#fde047'}">${esc(big)}</b>${small ? `<span>${esc(small)}</span>` : ''}`;
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
    clearTimeout(callTimer); callTimer = setTimeout(() => el.classList.remove('show'), 1600);
    if (G) { G.shake = Math.max(G.shake, 16); G.flash = 0.6; G.flashColor = color || '#fde047'; }
  }
  function damagePlayer(dmg) {
    const p = G.p;
    if (p.dash) return;
    if (p.buffs.shield > 0) { p.charge += dmg; p.iframe = 0.2; spark(p.x, p.y, '#fde047', 3); return; }
    if (p.barrier > 0) { p.barrier--; p.iframe = 0.7; spark(p.x, p.y, '#a5f3fc', 12); floatText('막았다!', '#a5f3fc', 16, 0.8); return; }
    p.hp -= Math.max(1, dmg * G.st.guard - G.st.armor);
    if (G.st.thorns) { G.zones.push({ kind: 'emp', tint: '253,224,71', x: p.x, y: p.y, r: 0, maxR: 110, speed: 700 }); for (const e of G.enemies) if (!e.dead && Math.hypot(e.x - p.x, e.y - p.y) < 110) hurt(e, G.st.thorns, 0, 0, 0); }
    p.iframe = 0.5; G.shake = 9; p.hurtT = G.t + 0.28;
  }
  function spark(x, y, color, n) {
    for (let i = 0; i < n && G.parts.length < 170; i++) {
      const a = Math.random() * TAU, sp = rand(60, 260);
      G.parts.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, h: rand(4, 20), vh: rand(40, 160), life: rand(0.35, 0.8), max: 0.8, color, size: rand(2, 4.5) });
    }
  }
  const skillDmg = (base) => base * C.heroDmg * (1 + 0.05 * (G.p.lv - 1)) * G.st.might * (G.pow || 1);
  const SK = {}; D.CHARACTERS.forEach((c) => c.skills.forEach((s) => { SK[s.id] = s; })); D.EXTRA_SKILLS.forEach((s) => { SK[s.id] = s; });
  // 칸에 든 스킬의 이름·아이콘·쿨타임 (합성 스킬이면 두 개를 합친 것)
  function slotView(i) {
    const sl = G.slots[i]; if (!sl) return null;
    const T = D.TIER, lv = Math.min(2, sl.lv || 0), color = TC[lv] || G.ch.skillColor || G.ch.color;
    const parts = sl.ids.map((id) => { const s = Object.assign({}, SK[id]), u = D.SKILL_UP[id]; if (lv && u) s[u.key] += u.add[lv - 1]; return s; }), a = parts[0];
    if (parts.length === 1) return Object.assign({}, a, { cd: a.cd * T.cd[lv], parts, lv, tcolor: color });
    const f = D.FUSIONS[sl.ids.slice().sort().join('+')];
    return { fused: true, parts, lv, tcolor: color, unlock: 1, icon: parts.map((s) => s.icon).join(''), name: f ? f.name : parts.map((s) => s.name).join('·'),
      cd: Math.max(...parts.map((s) => s.cd)) * T.cd[lv], desc: `${parts.map((s) => s.name).join(' + ')} 동시 발동, 위력 +15%`,
      concept: f ? f.concept : parts.map((s) => s.concept).join(' '), link: parts.map((s) => s.link).find(Boolean) };
  }
  // 다음 단계로 올리면 무엇이 좋아지는지
  function tierText(i) {
    const sl = G.slots[i], n = sl.lv + 1, T = D.TIER;
    const more = sl.ids.map((id) => { const u = D.SKILL_UP[id], v = u.add[n - 1] - (n > 1 ? u.add[n - 2] : 0); return `${u.text} +${u.unit === '%' ? Math.round(v * 100) : v}${u.unit}`; });
    return `위력 ${T.pow[n - 1]}배 → ${T.pow[n]}배 · ${more.join(' · ')} · 쿨타임 -5%`;
  }
  const canTier = (i) => { const s = slotView(i); return s && s.lv < 2 && G.p.lv >= D.TIER.need[s.lv + 1]; };
  function tierUp(i) {
    const sl = G.slots[i]; sl.lv = Math.min(2, sl.lv + 1); buildSkillButtons();
    const v = slotView(i); setTimeout(() => { if (G) skillCall(`${v.icon} ${v.name}`, `${D.TIER.names[v.lv]} 승급!`, v.tcolor); }, 60);
  }
  function useSkill(i) {
    if (state !== 'play' || !G) return;
    const p = G.p, sk = slotView(i);
    if (!sk) { toast('빈 칸이에요. 맵에서 스킬 상자를 찾아보세요!'); return; }
    if (p.skillCd[i] > 0 || p.dash) return;
    G.pow = D.TIER.pow[sk.lv] * (sk.fused ? 1.15 : 1);
    const z0 = G.zones.length, b0 = G.bolts.length, r0 = G.turrets.length, s0 = G.shots.length;
    const ok = sk.parts.map((s) => cast(s)).some(Boolean);   // 합성 스킬은 둘 다 발동
    if (sk.lv) {   // 2단계는 보라, 3단계는 황금으로
      for (const z of G.zones.slice(z0)) { z.tint = TR[sk.lv]; z.tier = sk.lv; if (z.kind === 'lob') z.color = TC[sk.lv]; }
      for (const o of G.bolts.slice(b0).concat(G.turrets.slice(r0))) o.tier = sk.lv;
      for (const b of G.shots.slice(s0)) { b.tier = sk.lv; b.color = TC[sk.lv]; }
      if (ok) spark(p.x, p.y, TC[sk.lv], 14);
    }
    if (p.dash) p.dash.tier = sk.lv;
    if (p.buffs.bottleneck > 0) p.buffTier = sk.lv;
    if (sk.parts.some((s) => s.id === 'capacitor')) p.shieldTier = sk.lv;
    if (ok && sk.fused) {
      G.zones.push({ kind: 'emp', tint: TR[sk.lv] || rgbOf(sk.tcolor), x: p.x, y: p.y, r: 0, maxR: 380, speed: 800 });
      spark(p.x, p.y, sk.tcolor, 24);
    }
    G.pow = 1;
    if (!ok) { p.skillCd[i] = 1; toast('주변에 적이 없어요'); return; }
    p.skillCd[i] = sk.cd * G.st.skillCd;
    const key = G.slots[i].ids.join('+'); G.called = G.called || {};
    if (!G.called[key]) { G.called[key] = 1; skillCall(`${sk.icon} ${sk.name}!`, sk.link && !sk.fused ? `${sk.desc}\n📗 ${sk.link.sci.split(' — ')[0]}  ➜  🎓 ${sk.link.major.split(' · ')[0]}` : sk.desc, sk.tcolor); }
    else smallCall(`${sk.icon} ${sk.name}`, sk.tcolor);
  }
  // 스킬 하나를 발동. 쓸 수 없으면 false
  function cast(sk) {
    const p = G.p, em = G.ch.emBonus || 1;
    const around = (R, fn) => { for (const e of G.enemies) { if (e.dead) continue; const dx = e.x - p.x, dy = e.y - p.y, d = Math.hypot(dx, dy) || 1; if (d < R) fn(e, dx / d, dy / d); } };
    switch (sk.id) {
      case 'ice':
        G.zones.push({ kind: 'emp', tint: '125,211,252', x: p.x, y: p.y, r: 0, maxR: sk.radius, speed: 1100 });
        around(sk.radius, (e) => { e.stun = e.boss ? 1.2 : sk.stun; hurt(e, skillDmg(sk.dmg), 0, 0, 0); });
        break;
      case 'nova': {
        const R = sk.radius * G.st.area; G.shake = 18;
        G.zones.push({ kind: 'emp', tint: '253,186,116', x: p.x, y: p.y, r: 0, maxR: R, speed: 1000 }, { kind: 'emp', tint: '254,240,138', x: p.x, y: p.y, r: 0, maxR: R * 0.7, speed: 600 });
        around(R, (e, nx, ny) => hurt(e, skillDmg(sk.dmg), nx, ny, 160)); spark(p.x, p.y, '#fdba74', 50);
        break;
      }
      case 'meteor': {
        const near = shuffle(nearestEnemies(60, 600)); if (!near.length) return false;
        for (let k = 0; k < sk.count; k++) {
          const t = near[k % near.length], x = t.x + rand(-30, 30), y = t.y + rand(-30, 30), R = sk.radius * G.st.area;
          G.zones.push({ kind: 'emp', tint: '251,146,60', x, y, r: 0, maxR: R, speed: 260 }); spark(x, y, '#fb923c', 10);
          for (const e of G.enemies) if (!e.dead && Math.hypot(e.x - x, e.y - y) < R) hurt(e, skillDmg(sk.dmg), 0, 0, 0);
        }
        break;
      }
      case 'parcel': case 'crane': {
        const near = nearestEnemies(60, 620); if (!near.length) return false;
        const big = sk.id === 'crane', list = big ? [near.reduce((a, b) => (b.hp > a.hp ? b : a))] : shuffle(near);
        for (let k = 0; k < (big ? 1 : sk.count); k++) { const e = list[k % list.length]; G.zones.push({ kind: 'lob', x: e.x + (big ? 0 : rand(-25, 25)), y: e.y + (big ? 0 : rand(-25, 25)), sx: big ? e.x : p.x, sy: big ? e.y : p.y, high: big ? 340 : 0, scale: big ? 2.6 : 1.1, tt: 0, dur: big ? 0.7 : 0.5 + k * 0.05, r: sk.radius * G.st.area, dmg: skillDmg(sk.dmg), knock: 60, color: sk.color }); }
        break;
      }
      case 'belt': G.zones.push({ kind: 'belt', x: p.x, y: p.y, a: Math.atan2(p.face.y, p.face.x), len: 400, r: 62, life: sk.duration * G.st.duration, tt: 0, dmg: skillDmg(sk.dmg) }); break;
      case 'railgun': {
        const t0 = G.boss && !G.boss.dead ? G.boss : nearestEnemies(1, 600)[0], a = t0 ? Math.atan2(t0.y - p.y, t0.x - p.x) : Math.atan2(p.face.y, p.face.x), cx = Math.cos(a), sy = Math.sin(a);
        for (const e of G.enemies) { if (e.dead) continue; const dx = e.x - p.x, dy = e.y - p.y, f = dx * cx + dy * sy; if (f > 0 && f < sk.range && Math.abs(dy * cx - dx * sy) < e.r + 24) hurt(e, skillDmg(sk.dmg) * em, cx, sy, 60); }
        G.bolts.push({ pts: [{ x: p.x, y: p.y }, { x: p.x + cx * sk.range, y: p.y + sy * sk.range }], life: 0.5, wide: true, seed: 0 }); G.shake = Math.max(G.shake, 12);
        break;
      }
      case 'tower': G.turrets.push({ x: p.x, y: p.y, life: sk.duration, t: 0.2, dmg: skillDmg(sk.dmg) * em, ang: 0, recoil: 0, tower: true }); break;
      case 'magfield': {
        const c = nearestEnemies(25, 420); if (!c.length) return false;
        const e = pick(c); G.zones.push({ kind: 'well', x: e.x, y: e.y, r: sk.radius * G.st.area, life: sk.duration * G.st.duration, dmg: skillDmg(sk.dmg) * em, tick: 0.4, tt: 0, pull: 200 });
        break;
      }
      case 'volcano': for (let k = 0; k < sk.count; k++) { const a = k * TAU / sk.count, R = 110 + (k % 2) * 60; G.zones.push({ kind: 'zone', x: p.x + Math.cos(a) * R, y: p.y + Math.sin(a) * R, r: sk.radius * G.st.area, life: sk.duration * G.st.duration, dmg: skillDmg(sk.dmg), tick: 0.4, tt: 0, pull: 0 }); } break;
      case 'typhoon': G.zones.push({ kind: 'well', move: true, sky: true, x: p.x + p.face.x * 60, y: p.y + p.face.y * 60, r: sk.radius * G.st.area, life: sk.duration * G.st.duration, dmg: skillDmg(sk.dmg), tick: 0.4, tt: 0, pull: 130 }); break;
      case 'barrier': p.barrier = sk.count; break;
      case 'seeds': for (let k = 0; k < sk.count; k++) { const a = k * TAU / sk.count; G.shots.push({ x: p.x, y: p.y, vx: Math.cos(a) * 330, vy: Math.sin(a) * 330, r: 8, dmg: skillDmg(sk.dmg), pierce: 3, knock: 40, life: 1.3, kind: 'seed', ico: ICO.seed, tier: sk.lv || 0, color: sk.color, hit: new Set() }); } break;
      case 'photo':
        p.hp = Math.min(G.st.maxHp, p.hp + G.st.maxHp * sk.heal * (G.pow || 1)); floatText('+ 체력', '#86efac', 18, 1.2);
        G.zones.push({ kind: 'emp', tint: '134,239,172', x: p.x, y: p.y, r: 0, maxR: sk.radius, speed: 700 });
        around(sk.radius, (e, nx, ny) => hurt(e, skillDmg(sk.dmg), nx, ny, 200));
        break;
      case 'bottleneck':
        p.buffs.bottleneck = sk.duration;
        for (const w of p.weapons) w.t = 0;
        G.zones.push({ kind: 'emp', tint: '56,189,248', x: p.x, y: p.y, r: 0, maxR: sk.push * G.st.area, speed: 900 });
        for (const e of G.enemies) {   // 길을 터 줌
          const dx = e.x - p.x, dy = e.y - p.y, d = Math.hypot(dx, dy) || 1;
          if (!e.dead && !e.boss && d < sk.push * G.st.area) { hurt(e, skillDmg(10), dx / d, dy / d, 260); e.stun = Math.max(e.stun, 0.6); }
        }
        break;
      case 'robots':
        for (let k = 0; k < sk.count; k++) {
          const a = k * TAU / sk.count - Math.PI / 2;
          G.turrets.push({ x: p.x + Math.cos(a) * 75, y: p.y + Math.sin(a) * 75, life: sk.duration, t: 0.15 * k, dmg: skillDmg(sk.dmg), ang: 0, recoil: 0 });
        }
        break;
      case 'route': {
        const left = nearestEnemies(sk.targets, 650);
        if (!left.length) return false;
        const path = []; let cx = p.x, cy = p.y;
        while (left.length) {   // 가장 가까운 다음 지점부터 (탐욕 알고리즘)
          let bi = 0, bd = 1e9;
          left.forEach((e, j) => { const d = Math.hypot(e.x - cx, e.y - cy); if (d < bd) { bd = d; bi = j; } });
          const e = left.splice(bi, 1)[0]; path.push({ e, x: e.x, y: e.y }); cx = e.x; cy = e.y;
        }
        p.dash = { path, i: 0, dmg: skillDmg(sk.dmg), trail: [{ x: p.x, y: p.y }] };
        break;
      }
      case 'emp':
        G.zones.push({ kind: 'emp', x: p.x, y: p.y, r: 0, maxR: sk.radius * G.st.area, speed: 1100, tint: '103,232,249' });
        for (const e of G.enemies) {
          if (e.dead) continue;
          if (Math.hypot(e.x - p.x, e.y - p.y) < sk.radius * G.st.area) { e.stun = e.boss ? sk.stun * 0.4 : sk.stun; hurt(e, skillDmg(sk.dmg) * em, 0, 0, 0); }
        }
        break;
      case 'chain': {
        let cur = nearestEnemies(1, 550)[0];
        if (!cur) return false;
        const pts = [{ x: p.x, y: p.y }], hit = new Set();
        let dmg = skillDmg(sk.dmg) * em;
        for (let j = 0; j < sk.jumps && cur; j++) {
          pts.push({ x: cur.x, y: cur.y }); hit.add(cur);
          hurt(cur, dmg, 0, 0, 0); cur.stun = Math.max(cur.stun, 0.5); spark(cur.x, cur.y, '#fde047', 5);
          dmg *= 0.94;
          let nx = null, nd = 240;
          for (const e of G.enemies) { if (e.dead || hit.has(e)) continue; const d = Math.hypot(e.x - cur.x, e.y - cur.y); if (d < nd) { nd = d; nx = e; } }
          cur = nx;
        }
        G.bolts.push({ pts, life: 0.5, seed: Math.random() * 100 });
        break;
      }
      case 'capacitor':
        p.buffs.shield = sk.duration; p.charge = 0; p.shieldPow = G.pow || 1;
        break;
    }
    return true;
  }
  function updateSkills(dt) {
    const p = G.p;
    for (let i = 0; i < 3; i++) p.skillCd[i] = Math.max(0, p.skillCd[i] - dt);
    for (const k in p.buffs) {
      const before = p.buffs[k];
      p.buffs[k] = Math.max(0, before - dt);
      if (k === 'shield' && before > 0 && p.buffs[k] <= 0) {   // 축전기 방전
        const sk = SK.capacitor; G.pow = p.shieldPow;
        const R = sk.radius * G.st.area, dmg = skillDmg(sk.dmg) * (G.ch.emBonus || 1) + Math.min(90, p.charge * 1.2);
        G.zones.push({ kind: 'emp', x: p.x, y: p.y, r: 0, maxR: R, speed: 900, tint: TR[p.shieldTier || 0] || '103,232,249', tier: p.shieldTier });
        for (const e of G.enemies) { if (e.dead) continue; const dx = e.x - p.x, dy = e.y - p.y, d = Math.hypot(dx, dy) || 1; if (d < R) hurt(e, dmg, dx / d, dy / d, 120); }
        spark(p.x, p.y, '#fde047', 40);
        smallCall('⚡ 방전!', '#fde047');
        p.charge = 0; G.pow = 1;
      }
    }
    // 최적 경로 돌진
    if (p.dash) {
      const d = p.dash, tg = d.path[d.i];
      if (tg.e && !tg.e.dead) { tg.x = tg.e.x; tg.y = tg.e.y; }
      inArena(tg, p.r + 5);   // 경계선 밖의 적은 안쪽에서 벰
      const dx = tg.x - p.x, dy = tg.y - p.y, dist = Math.hypot(dx, dy) || 1, step = 1500 * dt;
      p.iframe = Math.max(p.iframe, 0.15);
      if (dist <= step + 10) {
        p.x = tg.x; p.y = tg.y;
        if (tg.e && !tg.e.dead) hurt(tg.e, d.dmg, dx / dist, dy / dist, 160);
        spark(p.x, p.y, G.ch.color, 10); G.shake = Math.max(G.shake, 5);
        d.i++;
        if (d.i >= d.path.length) p.dash = null;
      } else { p.x += dx / dist * step; p.y += dy / dist * step; }
      if (d) { d.trail.push({ x: p.x, y: p.y }); if (d.trail.length > 40) d.trail.shift(); }
      if (!p.dash) G.trail = { pts: d.trail, life: 0.4, tier: d.tier };
    }
    // 자동화 로봇
    for (const tu of G.turrets) {
      tu.life -= dt; tu.t -= dt; tu.recoil = Math.max(0, tu.recoil - dt * 6);
      if (tu.tower) {   // 송전탑: 가까운 적 3마리에게 전기
        if (tu.t <= 0) {
          tu.t = 0.5; const c = G.enemies.filter((e) => !e.dead && Math.hypot(e.x - tu.x, e.y - tu.y) < 280).slice(0, 40).sort((a, b) => Math.hypot(a.x - tu.x, a.y - tu.y) - Math.hypot(b.x - tu.x, b.y - tu.y)).slice(0, 3);
          for (const e of c) { G.bolts.push({ pts: [{ x: tu.x, y: tu.y, h: 62 }, { x: e.x, y: e.y }], life: 0.22, max: 0.22, thin: true, tier: tu.tier || 0, seed: Math.random() * 100 }); hurt(e, tu.dmg, 0, 0, 0); }
        }
        continue;
      }
      if (tu.t <= 0) {
        let best = null, bd = 420;
        for (const e of G.enemies) { if (e.dead) continue; const dd = Math.hypot(e.x - tu.x, e.y - tu.y); if (dd < bd) { bd = dd; best = e; } }
        if (best) {
          tu.t = 0.28; tu.ang = Math.atan2(best.y - tu.y, best.x - tu.x); tu.recoil = 1;
          G.shots.push({ x: tu.x, y: tu.y, vx: Math.cos(tu.ang) * 700, vy: Math.sin(tu.ang) * 700, r: 5, dmg: tu.dmg, pierce: 1, knock: 25, life: 0.9, kind: 'robot', color: TC[tu.tier || 0] || '#38bdf8', hit: new Set() });
        } else tu.t = 0.2;
      }
    }
    G.turrets = G.turrets.filter((tu) => tu.life > 0);
    for (const b of G.bolts) b.life -= dt;
    G.bolts = G.bolts.filter((b) => b.life > 0);
    if (G.trail) { G.trail.life -= dt; if (G.trail.life <= 0) G.trail = null; }
    for (const q of G.parts) { q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= 0.92; q.vy *= 0.92; q.h += q.vh * dt; q.vh -= 500 * dt; if (q.h < 0) { q.h = 0; q.vh *= -0.4; } q.life -= dt; }
    G.parts = G.parts.filter((q) => q.life > 0);
  }

  /* ---------------- 경험치·상자 ---------------- */
  function updatePickups(dt) {
    const p = G.p, mag = G.st.magnet;
    for (const g of G.gems) {
      const dx = p.x - g.x, dy = p.y - g.y, d = Math.hypot(dx, dy) || 1;
      if (d < mag) g.mag = true;
      if (g.mag) { const sp = 420 + (mag - Math.min(d, mag)) * 2; g.x += dx / d * sp * dt; g.y += dy / d * sp * dt; }
      if (d < p.r + 8) { g.taken = true; gainXp(g.v * G.st.xpGain); }
    }
    G.gems = G.gems.filter((g) => !g.taken);
    for (const it of G.items) {
      const dx = p.x - it.x, dy = p.y - it.y, d = Math.hypot(dx, dy) || 1;
      if (d < mag) it.mag = true;
      if (it.mag) { const sp = 380 + (mag - Math.min(d, mag)) * 2; it.x += dx / d * sp * dt; it.y += dy / d * sp * dt; }
      if (d < p.r + 10) { it.taken = true; pickupItem(it); }
    }
    G.items = G.items.filter((it) => !it.taken);
    for (const c of G.chests) {
      c.t += dt;
      if (Math.hypot(p.x - c.x, p.y - c.y) < p.r + 20) { c.taken = true; G.pendingQuiz = (G.pendingQuiz || 0) + 1; }
    }
    G.chests = G.chests.filter((c) => !c.taken);
  }
  function gainXp(v) {
    const p = G.p; v *= D.COURSES[G.course].xp;
    p.xp += v;
    while (p.xp >= p.next) {
      p.xp -= p.next; p.lv++; p.next = xpNeed(p.lv); G.pendingLevels++;
    }
  }

  function floatText(s, color, size, life) {
    if (G.texts.length > 90) G.texts.shift();
    G.texts.push({ x: G.p.x + rand(-10, 10), y: G.p.y - 20, s, t: life || 1, color, size: size || 15 });
  }
  /* ---------------- 원소 수집 · 이온 합성 ---------------- */
  function collectElement(sym, how) {
    if (save.elements[sym]) return false;
    save.elements[sym] = how || 1; persist();
    G.newEls.push(sym);
    const e = EL[sym];
    floatText(`NEW! ${e.sym} ${e.name}`, '#fde047', 17, 1.8);
    const ec = $('elcount'); ec.classList.remove('pop'); void ec.offsetWidth; ec.classList.add('pop');
    if (how !== 'boss') {   // 작은 원소 칸이 도감 쪽으로 날아가는 연출
      const m = document.createElement('div');
      m.className = 'minitile'; m.style.setProperty('--c', elColor(sym));
      m.innerHTML = `<i>${e.z}</i><b>${esc(e.sym)}</b>`;
      $('hud').appendChild(m);
      setTimeout(() => m.classList.add('fly'), 500);
      setTimeout(() => m.remove(), 1500);
    }
    if (foundCount() >= D.ELEMENTS.length && !save.dexDone) { save.dexDone = true; persist(); G.dexComplete = true; }
    return true;
  }
  function achieveNoble(g) {
    if (G.configs[g]) return false;
    G.configs[g] = true;
    const nb = D.NOBLE[g];
    G.bonus[nb.stat] = (G.bonus[nb.stat] || 0) + nb.per;
    collectElement(g, 'noble');
    return true;
  }
  // 보스 원소 획득 연출
  let getTimer = null;
  function collectBossElement(sym) {
    const e = EL[sym], wasNew = !save.elements[sym];
    const before = foundCount();
    let bonus;
    if (NOBLES.includes(sym)) { achieveNoble(sym); collectElement(sym, 'boss'); bonus = `18족 ${D.NOBLE[sym].text}`; }
    else { collectElement(sym, 'boss'); G.bonus.might = (G.bonus.might || 0) + 0.03; bonus = '공격력 +3%'; }
    if (!wasNew) gainXp(30);
    G.texts = G.texts.filter((t) => !String(t.s).startsWith('NEW'));
    const after = foundCount(), total = D.ELEMENTS.length;
    state = 'collect';
    const col = elColor(sym);
    const fx = $('getfx');
    fx.innerHTML = `<div class="burst" style="--c:${col}"></div>
      <div class="rays" style="--c:${col}"></div>
      <div class="gettile" style="--c:${col}"><i>${e.z}</i><b>${esc(e.sym)}</b><span>${esc(e.name)}</span></div>
      <div class="gettext"><div class="gt1">${wasNew ? '📖 원소 도감 등록!' : '이미 등록된 원소 · 경험치 +30'}</div>
        <div class="gt2">${esc(e.name)} (${esc(e.sym)}) — ${esc(e.note)}</div>
        <div class="gt3">${esc(bonus)}${G.orbLoot && G.orbLoot.total ? ` · 원소 ${G.orbLoot.total}개 흡수${G.orbLoot.syms.length ? ` (이온·원자 +${G.orbLoot.syms.length})` : ''}` : ''}</div>
        <div class="dexbar"><div style="width:${100 * before / total}%" data-to="${100 * after / total}"></div><span>${after} / ${total}</span></div>
        <div class="gt4">화면을 누르면 계속</div></div>`;
    fx.className = 'show';
    spark(G.p.x, G.p.y, col, 60);
    setTimeout(() => { const bar = fx.querySelector('.dexbar div'); if (bar) bar.style.width = bar.dataset.to + '%'; }, 900);
    clearTimeout(getTimer);
    getTimer = setTimeout(() => { fx.dataset.ready = '1'; }, 1300);
  }
  function finishCollect() {
    const fx = $('getfx');
    if (state !== 'collect' || fx.dataset.ready !== '1') return;
    fx.dataset.ready = ''; fx.className = ''; fx.innerHTML = '';
    const st = G.st;
    const loot = G.orbLoot; G.orbLoot = null;
    if (loot) { gainXp(loot.xp * st.xpGain); for (const sym of loot.syms) pickupItem({ sym }); }
    for (const g of G.gems) gainXp(g.v * st.xpGain);
    for (const it of G.items) pickupItem(it);
    G.items = []; G.gems = []; G.enemies = []; G.chests = [];
    if (G.dexComplete) { endRun(true, 'dex'); return; }
    stageCleared();
  }
  function pickupItem(it) {
    const e = EL[it.sym];
    if (e.ion) { G.ions[it.sym] = (G.ions[it.sym] || 0) + 1; floatText(`+${e.ion}`, e.ion.includes('⁻') ? '#93c5fd' : '#fca5a5', 15, 0.9); }
    else { gainXp(3); floatText(`+${e.sym}`, '#e2e8f0', 13, 0.8); }
    collectElement(it.sym);
  }
  const canSynth = (c) => Object.keys(c.need).every((k) => (G.ions[k] || 0) >= c.need[k]);
  function compoundConfigs(c) { return [...new Set(Object.keys(c.need).map((k) => D.ION_CONFIG[k]))]; }
  function doSynth(id) {
    const c = D.COMPOUNDS.find((x) => x.id === id);
    if (!c || !canSynth(c)) return null;
    for (const k in c.need) G.ions[k] -= c.need[k];
    const first = !G.synthDone[c.id];
    G.synthDone[c.id] = (G.synthDone[c.id] || 0) + 1;
    if (!save.compounds[c.id]) { save.compounds[c.id] = 1; persist(); }
    const st = calcStats();
    let msg;
    if (first) { G.bonus.might = (G.bonus.might || 0) + D.COMPOUND_BONUS.might; G.p.hp = Math.min(st.maxHp, G.p.hp + D.COMPOUND_BONUS.heal); msg = `첫 합성 보너스: ${D.COMPOUND_BONUS.text}`; }
    else { G.p.hp = Math.min(st.maxHp, G.p.hp + 20); gainXp(10); msg = '체력 20 회복, 경험치 +10'; }
    const news = compoundConfigs(c).filter((g) => achieveNoble(g));
    G.st = calcStats();
    G.synthReady = D.COMPOUNDS.filter(canSynth).length;
    return { c, first, msg, news };
  }

  /* ---------------- 메인 업데이트 ---------------- */
  function update(dt) {
    G.t += dt;
    const p = G.p;
    G.st = calcStats();
    const st = G.st;
    const m = p.dash ? { x: 0, y: 0 } : moveInput();
    p.x += m.x * st.speed * dt; p.y += m.y * st.speed * dt;
    if (p.kx || p.ky) { p.x += p.kx * dt; p.y += p.ky * dt; const k = Math.pow(0.004, dt); p.kx *= k; p.ky *= k; if (Math.hypot(p.kx, p.ky) < 8) p.kx = p.ky = 0; }
    p.moving = !!(m.x || m.y);
    if (p.moving) { const l = Math.hypot(m.x, m.y); p.face = { x: m.x / l, y: m.y / l }; p.walk += dt * 10; }
    p.iframe -= dt;
    updateSkills(dt);
    inArena(p, p.r + 4);
    rageUpdate(dt);
    updateField(dt);
    if (state !== 'play') return;
    p.hp = Math.min(st.maxHp, p.hp + st.regen * dt);

    if (G.oxGo) { G.oxGo = false; if (G.boss && !G.boss.dead) startOX(G.boss); }
    if (G.open > 0) G.open -= dt;
    oxUpdate(dt); stormUpdate(dt);
    spawnUpdate(dt);
    updateWeapons(dt);
    updateShots(dt);
    updateZones(dt);
    updateEnemies(dt);
    updateEBullets(dt);
    if (G.enemies.length < 220 || (G.sepSkip = !G.sepSkip)) separate();   // 많을 땐 두 프레임에 한 번
    for (const e of G.enemies) inArena(e, e.r);   // 서로 밀쳐도 경계선을 넘지 못함
    G.enemies = G.enemies.filter((e) => !e.dead);
    for (const arr of [G.gems, G.items, G.chests]) for (const o of arr) inArena(o, 24);   // 경계선 밖에 떨어진 것은 안쪽으로
    updatePickups(dt);
    for (const t of G.texts) { t.t -= dt; t.y -= 30 * dt; }
    G.texts = G.texts.filter((t) => t.t > 0);
    G.shake = Math.max(0, G.shake - dt * 30);
    G.flash = Math.max(0, G.flash - dt * 2.5);
    if (G.hintT > 0) G.hintT -= dt;
    G.synthCk = (G.synthCk || 0) - dt;
    const ready = G.synthCk <= 0 ? (G.synthCk = 0.3, D.COMPOUNDS.filter(canSynth).length) : G.synthReady;
    if (ready > 0 && G.synthTold !== G.stage) { G.synthTold = G.stage; toast(`⚗ 이온 결합 가능! ${D.COMPOUNDS.find(canSynth).formula} 등 ${ready}개 — ${isTouch() ? '⚗ 버튼' : 'E 키'}로 합성실 열기`); }
    G.synthReady = ready;

    if (G.bossOrb) {
      const o = G.bossOrb; o.t += dt;
      p.iframe = Math.max(p.iframe, 0.3);
      if (!o.ready) updateAbsorb(o, dt);
      const dx = p.x - o.x, dy = p.y - o.y, d = Math.hypot(dx, dy) || 1;
      if (o.ready && d < 140) o.mag = true;
      if (o.mag) { o.x += dx / d * 300 * dt; o.y += dy / d * 300 * dt; }
      if (o.ready && d < p.r + 26) { G.orbLoot = o; G.bossOrb = null; collectBossElement(o.sym); return; }
    }
    if (G.dexComplete && state === 'play') { endRun(true, 'dex'); return; }
    if (p.hp <= 0) { endRun(false); return; }
    if (G.pendingQuiz > 0) { G.pendingQuiz--; openLevelUp(true); return; }
    if (G.pendingLevels > 0) { G.pendingLevels--; openLevelUp(false); }
  }

  /* =========================================================
     그리기
     ========================================================= */
  function circle(x, y, r, fill, stroke, lw) {
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.lineWidth = lw || 2; ctx.strokeStyle = stroke; ctx.stroke(); }
  }

  function drawEnemy(e, t) {
    const x = e.x, y = e.y, r = e.r, f = e.flash > 0;
    if (e.elite) circle(x, y, r + 6, null, 'rgba(250,204,21,0.8)', 3);
    const look = e.boss ? e.def.look : e.type;
    if (!e.boss) {
      drawEnemySprite(e, t);
    } else {
      // 보스 발밑 오라
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      const ag = ctx.createRadialGradient(x, y, r * 0.5, x, y, r * 1.7);
      ag.addColorStop(0, 'rgba(0,0,0,0)'); ag.addColorStop(1, 'rgba(0,0,0,0)'); ag.addColorStop(0.6, e.def.color + '55');
      circle(x, y, r * 1.7 + Math.sin(t * 4) * 3, ag); ctx.restore();
    }
    if (e.boss) switch (look) {
      case 'virus':
        ctx.strokeStyle = f ? '#fff' : '#22c55e'; ctx.lineWidth = 2;
        for (let i = 0; i < 8; i++) {
          const a = i * TAU / 8 + t * 0.8 + e.seed;
          ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r); ctx.lineTo(x + Math.cos(a) * r * 1.45, y + Math.sin(a) * r * 1.45); ctx.stroke();
          circle(x + Math.cos(a) * r * 1.5, y + Math.sin(a) * r * 1.5, 2.5, f ? '#fff' : '#86efac');
        }
        circle(x, y, r, f ? '#fff' : e.def.color, '#4ade80', 4);
        break;
      case 'atom':
        ctx.save(); ctx.translate(x, y);
        atomArt(r, e.def.label, f ? '#f8fafc' : e.def.color, true, t, 3);
        if (e.def.crown) {
          ctx.fillStyle = '#facc15'; ctx.strokeStyle = '#a16207'; ctx.lineWidth = 2; ctx.beginPath();
          ctx.moveTo(-r * 0.6, -r * 0.92); ctx.lineTo(-r * 0.45, -r * 1.45); ctx.lineTo(-r * 0.18, -r * 1.05); ctx.lineTo(0, -r * 1.6);
          ctx.lineTo(r * 0.18, -r * 1.05); ctx.lineTo(r * 0.45, -r * 1.45); ctx.lineTo(r * 0.6, -r * 0.92); ctx.closePath(); ctx.fill(); ctx.stroke();
        }
        ctx.restore();
        break;
      case 'molecule': {
        const m = e.def.mol;
        ctx.save(); ctx.translate(x, y); ctx.rotate(Math.sin(t * 0.8 + e.seed) * 0.18);
        for (const bd of m.bonds) {
          const A = m.atoms[bd[0]], Bt = m.atoms[bd[1]];
          const ax = A[1] * r * 1.45, ay = A[2] * r * 1.45, bx = Bt[1] * r * 1.45, by = Bt[2] * r * 1.45;
          const len = Math.hypot(bx - ax, by - ay) || 1, nx = -(by - ay) / len, ny = (bx - ax) / len;
          ctx.strokeStyle = '#e2e8f0'; ctx.lineCap = 'round'; ctx.lineWidth = r * (bd[2] ? 0.12 : 0.2);
          const offs = bd[2] ? [-r * 0.12, r * 0.12] : [0];
          for (const o of offs) { ctx.beginPath(); ctx.moveTo(ax + nx * o, ay + ny * o); ctx.lineTo(bx + nx * o, by + ny * o); ctx.stroke(); }
        }
        m.atoms.map((a, i) => [a, i]).sort((p1, p2) => p1[0][2] - p2[0][2]).forEach(([a, i]) => {
          const ar = r * a[3], ax = a[1] * r * 1.45, ay = a[2] * r * 1.45;
          ball(ax, ay, ar, f ? '#f8fafc' : elColor(a[0]));
          if (i === 0) { eyes(ax, ay - ar * 0.35, ar * 0.5, true); labelOn(ax, ay + ar * 0.35, ar * 0.62, a[0]); }
          else labelOn(ax, ay + 1, ar * 0.7, a[0]);
        });
        ctx.restore();
        drawLabel(x, y + r * 2.1, r * 0.55, e.def.label, '#fff');
        break;
      }
      case 'star': {
        ctx.save(); ctx.translate(x, y); ctx.rotate(t * 0.6);
        ctx.fillStyle = f ? '#fff' : e.def.color;
        ctx.beginPath();
        for (let i = 0; i < 24; i++) { const a = i * TAU / 24, rr = i % 2 ? r * 0.8 : r * (1.25 + Math.sin(t * 4 + i) * 0.08); ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
        ctx.closePath(); ctx.fill(); ctx.restore();
        const g = ctx.createRadialGradient(x, y, 2, x, y, r * 0.8);
        g.addColorStop(0, '#fff'); g.addColorStop(1, e.def.color);
        circle(x, y, r * 0.78, g);
        drawLabel(x, y + r * 0.36, r * 0.75, e.def.label, '#111827');
        break;
      }
      default:
        circle(x, y, r, f ? '#fff' : e.def.color, 'rgba(255,255,255,0.45)', 1.5);
        if (e.def.label) drawLabel(x, y + 1, r, e.def.label, '#fff');
    }
    if (e.boss) {
      if (look !== 'molecule' && look !== 'atom') { ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.beginPath(); ctx.ellipse(x - r * 0.35, y - r * 0.5, r * 0.32, r * 0.16, -0.5, 0, TAU); ctx.fill(); }
      if (look === 'star') face(x, y - r * 0.25, r * 0.55, true, '#b91c1c');
      if (look === 'virus') face(x, y, r * 0.8, true, '#b91c1c');
    }
    if (e.stun > 0) { ctx.fillStyle = '#fde047'; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('⚡', x, y - r - 6); }
    if (e.elite && e.hp < e.maxHp) {
      ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(x - r, y + r + 6, r * 2, 4);
      ctx.fillStyle = '#facc15'; ctx.fillRect(x - r, y + r + 6, r * 2 * Math.max(0, e.hp / e.maxHp), 4);
    }
  }

  function drawLabel(x, y, r, text, color) {
    if (!text) return;
    ctx.fillStyle = color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `bold ${Math.round(r * (text.length > 3 ? 0.5 : text.length > 1 ? 0.7 : 0.95))}px sans-serif`;
    ctx.fillText(text, x, y);
  }
  function roundRect(x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }

  function drawGear(x, y, r, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let i = 0; i < 16; i++) { const a = i * TAU / 16, rr = i % 2 ? r * 0.72 : r; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
    ctx.closePath(); ctx.fill();
    circle(x, y, r * 0.32, '#0b1020');
  }

  /* ---------------- 그림 (스프라이트) ---------------- */
  function shade(hex, f) {   // f>0 밝게, f<0 어둡게
    const n = parseInt(hex.slice(1), 16); let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    const t = f < 0 ? 0 : 255, k = Math.abs(f);
    r = Math.round(r + (t - r) * k); g = Math.round(g + (t - g) * k); b = Math.round(b + (t - b) * k);
    return `rgb(${r},${g},${b})`;
  }
  // 한 번 그린 그림은 저장해 두고 도장처럼 찍음. ImageBitmap은 메모리에 따로 보관되어 기기가 지우지 않음
  const spriteCache = new Map();
  let spriteRes = 2;
  function getSprite(key, size, fn) {
    let c = spriteCache.get(key);
    if (c && c.g && c.g.isContextLost && c.g.isContextLost()) c = null;
    if (!c) {
      const make = (w, h) => { try { const o = new OffscreenCanvas(w, h); if (o.transferToImageBitmap) return o; } catch (e) { /* 지원 안 함 */ } const o = document.createElement('canvas'); o.width = w; o.height = h; return o; };
      const px = Math.max(1, Math.ceil(size * spriteRes)), k = px / size, cv = make(px, px), g = cv.getContext('2d', { willReadFrequently: true });
      g.scale(k, k); g.translate(size / 2, size / 2);
      const old = ctx; ctx = g; try { fn(); } finally { ctx = old; }
      // 투명한 여백을 빼고 실제로 그려진 부분만 남김
      const d = new Uint32Array(g.getImageData(0, 0, px, px).data.buffer); let x0 = px, y0 = px, x1 = -1, y1 = -1;
      for (let y = 0, i = 0; y < px; y++) for (let x = 0; x < px; x++, i++) if (d[i] >>> 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; y1 = y; }
      if (x1 < 0) { x0 = y0 = 0; x1 = y1 = 0; }
      x0 = Math.max(0, x0 - 1); y0 = Math.max(0, y0 - 1); x1 = Math.min(px - 1, x1 + 1); y1 = Math.min(px - 1, y1 + 1);
      const w = x1 - x0 + 1, h = y1 - y0 + 1, cut = make(w, h), cg = cut.getContext('2d', { willReadFrequently: true });
      cg.drawImage(cv, -x0, -y0);
      const bmp = !!cut.transferToImageBitmap;
      c = { img: bmp ? cut.transferToImageBitmap() : cut, g: bmp ? null : cg, size, x: x0 / k - size / 2, y: y0 / k - size / 2, w: w / k, h: h / k };
      spriteCache.set(key, c);
      if (spriteCache.size > 500) spriteCache.delete(spriteCache.keys().next().value);
    }
    return c;
  }
  // 저장된 그림을 (x, y)를 중심으로, 원래 크기의 k배로 찍기
  const blit = (c, x, y, k) => ctx.drawImage(c.img, x + c.x * k, y + c.y * k, c.w * k, c.h * k);
  // 저장해 둔 그림이 비어 버려도 저절로 고쳐지게: 화면으로 돌아오면 모두 새로 그리고, 평소에도 가끔 하나씩 갱신
  const clearSprites = () => { spriteCache.clear(); tiles = {}; };
  document.addEventListener('visibilitychange', () => { if (!document.hidden) clearSprites(); });
  window.addEventListener('pageshow', clearSprites); window.addEventListener('focus', clearSprites);
  canvas.addEventListener('contextrestored', clearSprites);
  setInterval(() => { if (state === 'play' && spriteCache.size) spriteCache.delete(spriteCache.keys().next().value); }, 2000);
  // 그림을 (x, y)에 찍기
  const stamp = (key, size, x, y, fn, k) => blit(getSprite(key, size, fn), x, y, k || 1);
  // 바닥과 안개는 화면 해상도 그대로 한 번만 만들어 두고, 확대·축소 없이 그대로 복사 (종류마다 마지막 한 장만 보관)
  let tiles = {};
  function sheet(slot, key, w, h, opaque, fn) {
    const o = tiles[slot]; if (o && o.key === key) return o.c;
    const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d', { alpha: !opaque })); tiles[slot] = { key, c }; return c;
  }
  function flashOf(key, spr) {
    return getSprite(key + '|F', spr.size, () => {
      const s = spr.size;
      blit(spr, 0, 0, 1);
      ctx.globalCompositeOperation = 'source-atop'; ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fillRect(-s / 2, -s / 2, s, s);
      ctx.globalCompositeOperation = 'source-over';
    });
  }
  function ball(x, y, r, color) {   // 입체감 있는 구
    const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
    g.addColorStop(0, shade(color, 0.55)); g.addColorStop(0.5, color); g.addColorStop(1, shade(color, -0.35));
    circle(x, y, r, g, shade(color, -0.55), Math.max(1.5, r * 0.08));
  }
  function face(x, y, r, angry, eyeColor) {
    const ex = r * 0.34, ey = -r * 0.08, er = r * 0.2;
    for (const sx of [-1, 1]) {
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(x + sx * ex, y + ey, er * 0.9, er * 1.1, 0, 0, TAU); ctx.fill();
      circle(x + sx * ex + er * 0.15, y + ey + er * 0.2, er * 0.55, eyeColor || '#111827');
      circle(x + sx * ex - er * 0.05, y + ey - er * 0.1, er * 0.22, '#fff');
    }
    ctx.strokeStyle = '#111827'; ctx.lineWidth = Math.max(1.2, r * 0.07); ctx.lineCap = 'round';
    if (angry) {
      for (const sx of [-1, 1]) { ctx.beginPath(); ctx.moveTo(x + sx * ex * 1.6, y + ey - er * 1.5); ctx.lineTo(x + sx * ex * 0.4, y + ey - er * 0.9); ctx.stroke(); }
      ctx.beginPath(); ctx.arc(x, y + r * 0.42, r * 0.16, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke();
    } else {
      ctx.beginPath(); ctx.arc(x, y + r * 0.22, r * 0.14, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
    }
  }
  function labelOn(x, y, size, text) {
    if (!text) return;
    ctx.font = `900 ${size}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = Math.max(2, size * 0.25); ctx.strokeStyle = 'rgba(0,0,0,0.65)'; ctx.strokeText(text, x, y);
    ctx.fillStyle = '#fff'; ctx.fillText(text, x, y);
  }
  // 일반 적 그림 (0,0 기준)
  function eyes(x, y, s, angry) {
    for (const sx of [-1, 1]) {
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(x + sx * s * 0.55, y, s * 0.36, s * 0.44, 0, 0, TAU); ctx.fill();
      circle(x + sx * s * 0.55 + s * 0.06, y + s * 0.08, s * 0.22, '#111827');
      circle(x + sx * s * 0.55 - s * 0.04, y - s * 0.08, s * 0.08, '#fff');
    }
    if (angry) {
      ctx.strokeStyle = '#111827'; ctx.lineWidth = Math.max(1.5, s * 0.12); ctx.lineCap = 'round';
      for (const sx of [-1, 1]) { ctx.beginPath(); ctx.moveTo(x + sx * s * 0.95, y - s * 0.62); ctx.lineTo(x + sx * s * 0.25, y - s * 0.38); ctx.stroke(); }
    }
  }
  function atomArt(r, sym, color, angry, t, shells) {
    const n = shells || 2;
    for (let k = 0; k < n; k++) {   // 전자 궤도
      ctx.save(); ctx.rotate(k * Math.PI / n + 0.3);
      ctx.strokeStyle = shade(color, 0.45); ctx.globalAlpha = 0.75; ctx.lineWidth = Math.max(1.4, r * 0.07);
      ctx.beginPath(); ctx.ellipse(0, 0, r * 1.5, r * 0.5, 0, 0, TAU); ctx.stroke();
      ctx.globalAlpha = 1;
      const a = (t || 0) * (2 + k) + k * 2.1;
      circle(Math.cos(a) * r * 1.5, Math.sin(a) * r * 0.5, Math.max(2, r * 0.13), '#e0f2fe', '#0ea5e9', 1);
      ctx.restore();
    }
    ball(0, 0, r, color);
    ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.beginPath(); ctx.ellipse(-r * 0.35, -r * 0.55, r * 0.32, r * 0.15, -0.5, 0, TAU); ctx.fill();
    eyes(0, -r * 0.38, r * 0.55, angry);
    const L = sym || '';
    labelOn(0, r * 0.32, r * (L.length > 2 ? 0.55 : L.length > 1 ? 0.72 : 0.85), L);
  }
  function enemyArt(type, r, def, elite, sym) {
    const c = def.color;
    switch (type) {
      case 'atom': {
        const e = EL[sym];
        atomArt(r, sym, elColor(sym), elite, 0, e ? Math.min(3, e.period) : 2);
        break;
      }
      case 'ch4':
        for (const [dx, dy] of [[-0.85, -0.7], [0.85, -0.7], [-0.85, 0.75], [0.85, 0.75]]) {
          ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = r * 0.18; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(dx * r, dy * r); ctx.stroke();
          ball(dx * r, dy * r, r * 0.38, '#f1f5f9');
        }
        ball(0, 0, r * 0.72, '#4d7c0f'); eyes(0, -r * 0.12, r * 0.42, elite);
        break;
      case 'co2':
        ball(-r * 0.78, r * 0.05, r * 0.5, '#ef4444'); ball(r * 0.78, r * 0.05, r * 0.5, '#ef4444');
        ball(0, 0, r * 0.66, '#4b5563'); face(0, 0, r * 0.66, elite);
        break;
      case 'plastic': {
        const g = ctx.createLinearGradient(-r, -r, r, r); g.addColorStop(0, '#f0abfc'); g.addColorStop(0.5, '#38bdf8'); g.addColorStop(1, '#a3e635');
        ctx.fillStyle = g; ctx.strokeStyle = '#0c4a6e'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(-r, -r * 0.6); ctx.lineTo(r * 0.8, -r); ctx.lineTo(r, r * 0.5); ctx.lineTo(-r * 0.4, r); ctx.closePath(); ctx.fill(); ctx.stroke();
        face(0, 0, r * 0.8, elite);
        break;
      }
      case 'acid': {
        const g = ctx.createRadialGradient(-r * 0.3, -r * 0.2, 1, 0, 0, r * 1.2);
        g.addColorStop(0, '#bfdbfe'); g.addColorStop(0.5, '#3b82f6'); g.addColorStop(1, '#1e3a8a');
        ctx.fillStyle = g; ctx.strokeStyle = '#1e3a8a'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(0, -r * 1.45); ctx.quadraticCurveTo(r * 1.15, -r * 0.1, r * 0.95, r * 0.35); ctx.arc(0, r * 0.3, r * 0.95, 0, Math.PI); ctx.quadraticCurveTo(-r * 1.15, -r * 0.1, 0, -r * 1.45); ctx.fill(); ctx.stroke();
        face(0, r * 0.15, r * 0.85, elite);
        labelOn(0, r * 0.85, r * 0.5, 'H⁺');
        break;
      }
      case 'virus':
        ctx.strokeStyle = '#15803d'; ctx.lineWidth = 2.5;
        for (let i = 0; i < 9; i++) {
          const a = i * TAU / 9;
          ctx.beginPath(); ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r); ctx.lineTo(Math.cos(a) * r * 1.4, Math.sin(a) * r * 1.4); ctx.stroke();
          ball(Math.cos(a) * r * 1.45, Math.sin(a) * r * 1.45, r * 0.16, '#86efac');
        }
        ball(0, 0, r, '#22c55e'); face(0, 0, r, true);
        break;
      default: {   // 라벨이 있는 동글동글 몬스터
        ball(0, 0, r, c);
        ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.beginPath(); ctx.ellipse(-r * 0.35, -r * 0.5, r * 0.3, r * 0.17, -0.5, 0, TAU); ctx.fill();
        face(0, -r * 0.18, r * 0.85, elite);
        const L = def.label || '';
        labelOn(0, r * 0.55, r * (L.length > 3 ? 0.36 : L.length > 1 ? 0.48 : 0.6), L);
      }
    }
  }
  function drawEnemySprite(e, t) {
    const br = Math.round(e.br || e.r), key = e.type + '|' + (e.sym || '') + '|' + br + (e.elite ? '|E' : '') + (e.angry ? '|A' : '');
    const size = e.r * 3.4 * 1.2;   // 몹이 커져도 그림은 하나만 만들어 늘려 씀
    let spr = getSprite(key, br * 3.4 * 1.2, () => enemyArt(e.type, br, e.def, e.elite || e.angry, e.sym));
    if (e.flash > 0) spr = flashOf(key, spr);
    const sq = 1 + Math.sin(t * 9 + e.seed) * 0.07;
    ctx.save(); ctx.translate(e.x, e.y);
    if (e.type === 'plastic') ctx.rotate(Math.sin(t * 2 + e.seed) * 0.5);
    if (e.x > G.p.x && !e.sym) ctx.scale(-1, 1);
    if (e.born > 0) { const b = Math.max(0.05, 1 - e.born / 0.6); ctx.globalAlpha = b; ctx.scale(b, b); }
    ctx.scale(1 / sq, sq);
    blit(spr, 0, 0, size / spr.size);
    ctx.restore();
  }

  // 주인공 (꼬마 캐릭터)
  function drawHero(x, y, ch, t, moving, walk, faceX) {
    const dir = faceX < -0.1 ? -1 : 1, sw = moving ? Math.sin(walk) : 0, bob = moving ? Math.abs(Math.cos(walk)) * 1.5 : 0;
    const ie = ch.id === 'ie';
    ctx.save(); ctx.translate(x, y - bob); ctx.scale(dir * 1.4, 1.4);
    // 다리·신발
    ctx.fillStyle = ie ? '#1e3a8a' : '#334155';
    roundRect(-7 + sw * 2.5, 6, 6, 11, 3); ctx.fill(); roundRect(1 - sw * 2.5, 6, 6, 11, 3); ctx.fill();
    ctx.fillStyle = '#0f172a'; roundRect(-8 + sw * 2.5, 15, 8, 4, 2); ctx.fill(); roundRect(0 - sw * 2.5, 15, 8, 4, 2); ctx.fill();
    // 몸통
    if (ie) {
      ctx.fillStyle = '#2563eb'; roundRect(-10, -5, 20, 15, 6); ctx.fill();
      ctx.fillStyle = '#f97316'; roundRect(-10, -5, 8, 15, 4); ctx.fill(); roundRect(2, -5, 8, 15, 4); ctx.fill();
      ctx.fillStyle = '#fef08a'; ctx.fillRect(-10, 2, 8, 2.5); ctx.fillRect(2, 2, 8, 2.5);
    } else {
      ctx.fillStyle = '#f8fafc'; roundRect(-11, -5, 22, 16, 6); ctx.fill();
      ctx.fillStyle = '#0f172a'; ctx.fillRect(-1.5, -5, 3, 14);
      ctx.fillStyle = '#facc15'; ctx.beginPath(); ctx.moveTo(5, -2); ctx.lineTo(2.5, 2.5); ctx.lineTo(4.5, 2.5); ctx.lineTo(3.5, 6); ctx.lineTo(7, 1); ctx.lineTo(5, 1); ctx.closePath(); ctx.fill();
    }
    // 팔
    ctx.fillStyle = '#fcd5b5';
    circle(-11, 3 - sw * 2, 3.2, '#fcd5b5', 'rgba(0,0,0,0.25)', 1); circle(11, 3 + sw * 2, 3.2, '#fcd5b5', 'rgba(0,0,0,0.25)', 1);
    if (ie) { ctx.fillStyle = '#e2e8f0'; roundRect(10, -2 + sw * 2, 6, 8, 1.5); ctx.fill(); ctx.fillStyle = '#64748b'; ctx.fillRect(11, 0 + sw * 2, 4, 1); ctx.fillRect(11, 2 + sw * 2, 4, 1); }
    // 머리
    const g = ctx.createRadialGradient(-3, -20, 2, 0, -16, 13);
    g.addColorStop(0, '#fff1e6'); g.addColorStop(1, '#f9c9a3');
    circle(0, -16, 12, g, '#d69e7a', 1.2);
    // 머리카락
    ctx.fillStyle = ie ? '#3f2a1d' : '#111827';
    if (ie) { ctx.beginPath(); ctx.arc(0, -18, 12, Math.PI * 1.02, Math.PI * 1.98); ctx.fill(); }
    else { ctx.beginPath(); ctx.moveTo(-12, -17); for (let i = 0; i <= 6; i++) { const a = Math.PI + i * Math.PI / 6; ctx.lineTo(Math.cos(a) * (i % 2 ? 16 : 12), -18 + Math.sin(a) * (i % 2 ? 15 : 12)); } ctx.closePath(); ctx.fill(); }
    // 눈·볼
    for (const ex of [-1.5, 5]) { ctx.fillStyle = '#111827'; ctx.beginPath(); ctx.ellipse(ex, -14, 2, 2.8, 0, 0, TAU); ctx.fill(); circle(ex - 0.6, -15, 0.8, '#fff'); }
    circle(-5, -10, 2, 'rgba(244,114,182,0.55)'); circle(9, -10, 2, 'rgba(244,114,182,0.55)');
    ctx.strokeStyle = '#7c2d12'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(2, -10, 2.2, 0.1 * Math.PI, 0.9 * Math.PI); ctx.stroke();
    // 모자/고글
    if (ie) {
      const hg = ctx.createLinearGradient(0, -30, 0, -18); hg.addColorStop(0, '#fef08a'); hg.addColorStop(1, '#eab308');
      ctx.fillStyle = hg; ctx.beginPath(); ctx.arc(0, -19, 12.5, Math.PI, 0); ctx.fill();
      ctx.fillStyle = '#ca8a04'; roundRect(-15, -20, 30, 3.5, 1.5); ctx.fill();
      ctx.fillStyle = '#fff7'; ctx.fillRect(-1.5, -31, 3, 11);
    } else {
      ctx.fillStyle = '#0f172a'; ctx.fillRect(-12, -25, 24, 3);
      for (const gx of [-5, 5]) { circle(gx, -24, 4.2, '#0f172a'); const lg = ctx.createRadialGradient(gx - 1, -25, 0.5, gx, -24, 3.4); lg.addColorStop(0, '#cffafe'); lg.addColorStop(1, '#06b6d4'); circle(gx, -24, 3.3, lg); }
    }
    ctx.restore();
  }
  function drawPlayer(t) {
    const p = G.p, ch = G.ch;
    const blink = p.iframe > 0 && !p.dash && !(p.buffs.shield > 0) && !G.bossOrb && Math.floor(t * 20) % 2 === 0;
    if (p.buffs.bottleneck > 0) {
      ctx.save(); ctx.translate(p.x, p.y + 4); ctx.rotate(t * 3);
      ctx.globalAlpha = 0.7; drawGear(0, 0, 30, `rgba(${TR[p.buffTier || 0] || '56,189,248'},0.35)`); ctx.restore();
    }
    if (blink) ctx.globalAlpha = 0.45;
    drawHero(p.x, p.y, ch, t, p.moving || !!p.dash, p.walk, p.dash ? (p.dash.path[p.dash.i] ? p.dash.path[p.dash.i].x - p.x : 1) : p.face.x);
    ctx.globalAlpha = 1;
    if (p.buffs.shield > 0) {
      const R = 30 + Math.sin(t * 12) * 1.5;
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(p.x, p.y - 6, R * 0.5, p.x, p.y - 6, R);
      const c = TR[p.shieldTier || 0] || '103,232,249';
      g.addColorStop(0, `rgba(${c},0)`); g.addColorStop(1, `rgba(${c},${0.35 + Math.min(0.4, p.charge / 200)})`);
      circle(p.x, p.y - 6, R, g, `rgba(${c},0.95)`, 2);
      ctx.restore();
    }
    const st = G.st, w = 36;
    ctx.fillStyle = 'rgba(0,0,0,0.6)'; roundRect(p.x - w / 2, p.y + 30, w, 6, 3); ctx.fill();
    ctx.fillStyle = p.hp / st.maxHp > 0.3 ? '#22c55e' : '#ef4444';
    roundRect(p.x - w / 2, p.y + 30, w * Math.max(0.05, p.hp / st.maxHp), 6, 3); ctx.fill();
  }
  function drawAbsorbed(q, t) {
    ctx.save(); ctx.translate(q.x, q.y); ctx.scale(q.s, q.s);
    if (q.kind === 'gem') {
      ctx.fillStyle = q.color; ctx.beginPath(); ctx.moveTo(0, -7); ctx.lineTo(5, 0); ctx.lineTo(0, 7); ctx.lineTo(-5, 0); ctx.closePath(); ctx.fill();
    } else {
      ctx.translate(-q.x, -q.y); const o = q.o; o.x = q.x; o.y = q.y;
      if (q.kind === 'item') drawItem(o, t); else drawEnemySprite(o, t);
    }
    ctx.restore();
  }
  function drawBossOrb(o, t) {
    const e = EL[o.sym], col = elColor(o.sym), r = 28 * o.grow * (1 + o.pulse * 0.14);
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createLinearGradient(o.x, o.y - 260, o.x, o.y + 40);
    g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(253,224,71,0.35)');
    ctx.fillStyle = g; ctx.fillRect(o.x - 24, o.y - 260, 48, 300);
    circle(o.x, o.y, r + 18 + Math.sin(t * 5) * 4, 'rgba(253,224,71,0.25)');
    ctx.restore();
    ctx.save(); ctx.translate(o.x, o.y);
    for (let k = 0; k < 3; k++) {
      ctx.save(); ctx.rotate(t * (0.8 + k * 0.3) + k * 1.05);
      ctx.strokeStyle = 'rgba(254,240,138,0.85)'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.ellipse(0, 0, r * 1.7, r * 0.55, 0, 0, TAU); ctx.stroke();
      const a = t * 3 + k * 2;
      circle(Math.cos(a) * r * 1.7, Math.sin(a) * r * 0.55, 4.5, '#fff', '#facc15', 1.5);
      ctx.restore();
    }
    ball(0, 0, r, col);
    ctx.fillStyle = 'rgba(255,255,255,0.4)'; ctx.beginPath(); ctx.ellipse(-r * 0.35, -r * 0.5, r * 0.35, r * 0.17, -0.5, 0, TAU); ctx.fill();
    labelOn(0, 1, r * (e.sym.length > 1 ? 0.8 : 1), e.sym);
    ctx.restore();
    if (!o.ready) return;
    ctx.fillStyle = '#fde047'; ctx.font = '900 14px sans-serif'; ctx.textAlign = 'center';
    ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.7)';
    const lbl = save.elements[o.sym] ? `${e.name}` : `NEW! ${e.name}`;
    ctx.strokeText(lbl, o.x, o.y - r - 40); ctx.fillText(lbl, o.x, o.y - r - 40);
  }
  function drawTurret(tu, t) {
    const a = Math.min(1, tu.life / 0.5);
    if (tu.tower) {
      ctx.save(); ctx.globalAlpha = a; ctx.translate(tu.x, tu.y); const c = TC[tu.tier || 0] || '#fde68a';
      ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-14, 10); ctx.lineTo(-3, -46); ctx.lineTo(3, -46); ctx.lineTo(14, 10); ctx.moveTo(-11, -5); ctx.lineTo(9, -18); ctx.moveTo(11, -5); ctx.lineTo(-9, -18); ctx.moveTo(-15, -30); ctx.lineTo(15, -30); ctx.stroke();
      circle(0, -50, 7 + Math.sin(t * 12) * 1.5, c, '#fff', 2); ctx.restore(); return;
    }
    ctx.save(); ctx.globalAlpha = a; ctx.translate(tu.x, tu.y);
    ctx.fillStyle = '#334155'; roundRect(-12, 2, 24, 8, 3); ctx.fill();
    const bg = ctx.createLinearGradient(0, -12, 0, 4); bg.addColorStop(0, '#e2e8f0'); bg.addColorStop(1, '#94a3b8');
    ctx.fillStyle = bg; roundRect(-10, -12, 20, 15, 5); ctx.fill(); ctx.strokeStyle = '#475569'; ctx.lineWidth = 1.2; ctx.stroke();
    ctx.fillStyle = '#0f172a'; roundRect(-7, -9, 14, 7, 3); ctx.fill();
    circle(-3, -5.5, 1.8, '#38bdf8'); circle(3, -5.5, 1.8, '#38bdf8');
    ctx.strokeStyle = '#64748b'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(0, -12); ctx.lineTo(0, -17); ctx.stroke();
    circle(0, -18, 2.2, Math.sin(t * 10) > 0 ? '#ef4444' : '#7f1d1d');
    ctx.rotate(Math.atan2(Math.sin(tu.ang) * TILT, Math.cos(tu.ang)));
    ctx.fillStyle = '#475569'; roundRect(4 - tu.recoil * 3, -3, 14, 6, 2); ctx.fill();
    ctx.restore();
  }

  const TILT = 0.62;   // 바닥 기울기 (작을수록 더 눕혀 보임)
  const ROLE = { dash: '#fb923c', split: '#4ade80', shoot: '#ef4444' };
  function draw(now) {
    const t = now / 1000;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    if (!G) {
      ctx.save(); ctx.translate(W / 2, H / 2); ctx.scale(ZOOM, ZOOM * TILT); ctx.translate(-t * 20, -t * 30);
      drawFloor('120,150,220', '#0b1020');
      ctx.restore();
      drawFog('#0b1020'); redFlush();
      return;
    }
    const p = G.p, sd = stageDef();
    const sx = G.shake ? rand(-G.shake, G.shake) : 0, sy = G.shake ? rand(-G.shake, G.shake) : 0;
    const hw = W / 2 / ZOOM + 60, hh = H / 2 / ZOOM / TILT + 80;
    const onScreen = (x, y, r) => Math.abs(x - p.x) < hw + r && Math.abs(y - p.y) < hh + r;

    /* ---- 1) 바닥 레이어: 눌러서(기울여서) 그림 ---- */
    ctx.save();
    ctx.translate(W / 2 + sx, H / 2 + sy); ctx.scale(ZOOM, ZOOM * TILT); ctx.translate(-p.x, -p.y);
    drawFloor(sd.grid, sd.bg);
    {   // 경계선: 바깥은 어둡게, 선은 전기 울타리처럼
      const A = G.arena, L = p.x - hw - 40, R2 = p.x + hw + 40, T2 = p.y - hh - 40, B2 = p.y + hh + 40;
      ctx.fillStyle = 'rgba(0,0,0,0.62)';
      if (L < -A) ctx.fillRect(L, T2, -A - L, B2 - T2); if (R2 > A) ctx.fillRect(A, T2, R2 - A, B2 - T2);
      if (T2 < -A) ctx.fillRect(Math.max(L, -A), T2, Math.min(R2, A) - Math.max(L, -A), -A - T2); if (B2 > A) ctx.fillRect(Math.max(L, -A), A, Math.min(R2, A) - Math.max(L, -A), B2 - A);
      const c = G.rage ? '248,113,113' : '56,189,248';
      ctx.strokeStyle = `rgba(${c},0.25)`; ctx.lineWidth = 22; ctx.strokeRect(-A, -A, A * 2, A * 2);
      ctx.strokeStyle = `rgba(${c},0.95)`; ctx.lineWidth = 5; ctx.strokeRect(-A, -A, A * 2, A * 2);
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.setLineDash([18, 46]); ctx.lineDashOffset = -t * 160; ctx.strokeRect(-A, -A, A * 2, A * 2); ctx.setLineDash([]);
    }
    for (const z of G.zones) {
      if (z.kind === 'zone' || z.kind === 'well') {
        const T = z.tier || 0, fire = z.kind === 'zone';
        ctx.globalAlpha = Math.min(1, z.life / 0.4);
        stamp(z.kind + T, 128, z.x, z.y, () => {
          const q = ctx.createRadialGradient(0, 0, 2, 0, 0, 62), c = TR[T] || (fire ? '249,115,22' : '244,114,182');
          if (fire) { q.addColorStop(0, `rgba(255,244,200,${0.6 + T * 0.1})`); q.addColorStop(0.35, `rgba(${c},0.6)`); q.addColorStop(1, `rgba(${c},0.15)`); }
          else { q.addColorStop(0, T === 2 ? 'rgba(255,250,220,0.95)' : 'rgba(15,10,50,0.95)'); q.addColorStop(0.55, `rgba(${c},0.45)`); q.addColorStop(1, `rgba(${c},0.12)`); }
          circle(0, 0, 62, q);
        }, z.r / 62 * (fire ? 0.95 + Math.sin(t * 20 + z.x) * 0.05 : 1));
        if (!fire) { ctx.strokeStyle = `rgba(${TR[T] || '251,207,232'},0.75)`; ctx.lineWidth = 3; for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(z.x, z.y, z.r * (0.3 + i * 0.25), t * 3 + i, t * 3 + i + 2); ctx.stroke(); } }
        ctx.globalAlpha = 1;
      } else if (z.kind === 'strike') {
        circle(z.x, z.y, z.r, 'rgba(250,204,21,0.14)', 'rgba(253,224,71,0.95)', 4); circle(z.x, z.y, z.r * Math.min(1, z.tt / z.dur), 'rgba(250,204,21,0.3)');
      } else if (z.kind === 'mine') {
        circle(z.x, z.y, 20 + Math.sin(t * 6 + z.x) * 2, `rgba(${rgbOf(z.color)},0.18)`, `rgba(${rgbOf(z.color)},0.6)`, 1.5);
      } else if (z.kind === 'belt') {
        ctx.save(); ctx.translate(z.x, z.y); ctx.rotate(z.a); ctx.globalAlpha = Math.min(1, z.life / 0.4);
        ctx.fillStyle = 'rgba(30,41,59,0.85)'; ctx.fillRect(-20, -z.r, z.len, z.r * 2); ctx.strokeStyle = `rgb(${TR[z.tier || 0] || '56,189,248'})`; ctx.lineWidth = 4; ctx.strokeRect(-20, -z.r, z.len, z.r * 2);
        ctx.beginPath(); for (let k = 0; k < 7; k++) { const x = (k * 60 + t * 190) % (z.len - 30); ctx.moveTo(x - 18, -z.r * 0.6); ctx.lineTo(x, 0); ctx.lineTo(x - 18, z.r * 0.6); } ctx.stroke(); ctx.restore();
      } else if (z.kind === 'lob') {
        circle(z.x, z.y, z.r * Math.min(1, z.tt / z.dur), null, z.color, 2);
      } else if (z.kind === 'wave' || z.kind === 'emp') {
        const a = 1 - z.r / z.maxR, T = z.tier || 0, c = z.kind === 'emp' ? z.tint || '253,224,71' : TR[T] || '74,222,128';
        circle(z.x, z.y, z.r, null, `rgba(${c},${a})`, 7 + T * 3);
        if (T === 2) circle(z.x, z.y, z.r * 0.86, null, `rgba(255,251,235,${a * 0.8})`, 3);   // 3단계는 흰 테 한 줄 더
      }
    }
    for (const w of p.weapons) {
      const def = D.WEAPONS[w.id];
      if (def.type === 'aura' && w.s) {
        const r = w.s.radius, col = rgbOf(wColor(w));
        circle(p.x, p.y, r, `rgba(${col},${0.08 + (w.pulse || 0) * 0.14})`, `rgba(${col},0.45)`, 2);
        ctx.strokeStyle = `rgba(${col},0.6)`; ctx.lineWidth = 3;
        for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.arc(p.x, p.y, r * 0.8, t * 2 + i * TAU / 4, t * 2 + i * TAU / 4 + 0.6); ctx.stroke(); }
      }
      if (def.type === 'sweep' && w.s) {
        const c = rgbOf(wColor(w)); circle(p.x, p.y, w.s.radius, null, `rgba(${c},0.25)`, 1.5);
        for (let i = 0; i < w.s.count; i++) {
          const a = w.ang + i * TAU / w.s.count; ctx.fillStyle = `rgba(${c},0.16)`; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.arc(p.x, p.y, w.s.radius, a - 0.5, a); ctx.closePath(); ctx.fill();
          ctx.strokeStyle = `rgba(${c},0.95)`; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + Math.cos(a) * w.s.radius, p.y + Math.sin(a) * w.s.radius); ctx.stroke();
        }
      }
      if (def.type === 'orbit' && w.s) circle(p.x, p.y, w.s.radius, null, `rgba(${rgbOf(wColor(w))},0.25)`, 2);
    }
    if (G.bossOrb && !G.bossOrb.ready) {   // 바닥 소용돌이
      const o = G.bossOrb, vg = ctx.createRadialGradient(o.x, o.y, 5, o.x, o.y, 260);
      vg.addColorStop(0, 'rgba(255,255,255,0.35)'); vg.addColorStop(0.4, 'rgba(167,139,250,0.22)'); vg.addColorStop(1, 'rgba(167,139,250,0)');
      circle(o.x, o.y, 260, vg);
      ctx.lineCap = 'round';
      for (let i = 0; i < 6; i++) {
        ctx.strokeStyle = `rgba(233,213,255,${0.5 - i * 0.06})`; ctx.lineWidth = 6 - i * 0.6;
        const a = t * (7 - i * 0.7) + i * 1.3; ctx.beginPath(); ctx.arc(o.x, o.y, 45 + i * 36, a, a + 1.7); ctx.stroke();
      }
    }
    if (G.ox) for (const k of ['O', 'X']) {   // O·X 발판
      const z = G.ox[k], c = k === 'O' ? '59,130,246' : '239,68,68', on = G.ox.on === k;
      circle(z.x, z.y, G.ox.r, `rgba(${c},${on ? 0.5 : 0.22})`, `rgba(${on ? '255,255,255' : c},0.95)`, on ? 9 : 6);
      ctx.lineWidth = 14; ctx.lineCap = 'round'; ctx.strokeStyle = `rgba(255,255,255,${on ? 1 : 0.75})`;
      if (k === 'O') { ctx.beginPath(); ctx.arc(z.x, z.y, 40, 0, TAU); ctx.stroke(); }
      else { ctx.beginPath(); ctx.moveTo(z.x - 34, z.y - 34); ctx.lineTo(z.x + 34, z.y + 34); ctx.moveTo(z.x + 34, z.y - 34); ctx.lineTo(z.x - 34, z.y + 34); ctx.stroke(); }
    }
    if (G.boss && !G.boss.dead && (G.ox || G.open > 0)) circle(G.boss.x, G.boss.y, G.boss.r * 1.5 + Math.sin(t * 8) * 4, G.ox ? 'rgba(168,85,247,0.25)' : 'rgba(253,224,71,0.25)', G.ox ? '#c084fc' : '#fde047', 5);
    // 보스 돌진 경고선
    for (const e of G.enemies) {
      if (e.boss && e.slam > 0) {   // 내려찍기 예고: 빨간 원이 차오르면 터짐
        const R = slamR(e), k = 1 - e.slam / e.slamMax;
        circle(e.x, e.y, R, 'rgba(239,68,68,0.16)', 'rgba(248,113,113,0.95)', 4); circle(e.x, e.y, R * k, 'rgba(239,68,68,0.32)');
      }
      if (!e.boss && e.windup > 0) { ctx.strokeStyle = 'rgba(251,146,60,0.45)'; ctx.lineWidth = e.r; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(e.x, e.y); ctx.lineTo(e.x + e.cdx * 240, e.y + e.cdy * 240); ctx.stroke(); }
      if (e.boss && e.windup > 0) {
        ctx.strokeStyle = `rgba(239,68,68,${0.35 + Math.sin(t * 30) * 0.15})`; ctx.lineWidth = e.r * 1.6; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(e.x, e.y); ctx.lineTo(e.x + e.cdx * 380, e.y + e.cdy * 380); ctx.stroke();
      }
    }
    // 그림자
    const shSpr = getSprite('shadow', 34, () => circle(0, 0, 16, 'rgba(0,0,0,0.35)'));
    const shadow = (x, y, r) => { blit(shSpr, x, y, r / 16); };
    for (const e of G.enemies) if (onScreen(e.x, e.y, e.r * 2)) { shadow(e.x, e.y + e.r * 0.2, e.r * 0.95); if (e.role) { ctx.strokeStyle = ROLE[e.role]; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.arc(e.x, e.y + e.r * 0.2, e.r * 1.35, 0, TAU); ctx.stroke(); } }
    for (const it of G.items) if (onScreen(it.x, it.y, 20)) shadow(it.x, it.y, 7);
    for (const c of G.chests) shadow(c.x, c.y + 4, 15);
    for (const b of G.ebullets) if (onScreen(b.x, b.y, 10)) shadow(b.x, b.y, b.r * 0.8);
    if (G.shots.length < 40) for (const b of G.shots) if (b.kind !== 'beam') shadow(b.x, b.y, b.r * 0.7);
    for (const tu of G.turrets) shadow(tu.x, tu.y + 4, 13);
    if (G.bossOrb) shadow(G.bossOrb.x, G.bossOrb.y, 26 * G.bossOrb.grow);
    shadow(p.x, p.y + 3, p.r * 1.05);
    ctx.restore();

    drawFog(sd.bg, true);   // 안개는 바닥에만: 몹과 아이템을 가리지 않게
    /* ---- 2) 세워진 물체: y순으로 정렬해 앞뒤가 맞게 ---- */
    ctx.save();
    ctx.translate(W / 2 + sx, H / 2 + sy); ctx.scale(ZOOM, ZOOM);
    const VH = H / 2 / ZOOM;
    // 월드 좌표 (x,y)에 lift만큼 떠 있는 물체를 그리기: 아래쪽(가까운 곳)일수록 살짝 크게
    const stand = (x, y, lift, fn) => {
      const X = x - p.x, Y = (y - p.y) * TILT;
      const s = Math.max(0.75, Math.min(1.25, 1 + (Y / VH) * 0.14));
      ctx.save(); ctx.translate(X, Y - lift * s); ctx.scale(s, s); ctx.translate(-x, -y); fn(); ctx.restore();
    };
    // 일반 몹 빠른 그리기 (한 번의 좌표 계산 + 도장)
    const bx = DPR * (W / 2 + sx), by = DPR * (H / 2 + sy), bz = DPR * ZOOM;
    const quick = (e) => {
      const Y = (e.y - p.y) * TILT, s = Math.max(0.75, Math.min(1.25, 1 + (Y / VH) * 0.14));
      const br = Math.round(e.br), key = e.sk || (e.sk = e.type + '|' + (e.sym || '') + '|' + br + (e.angry ? '|A' : ''));
      let spr = getSprite(key, br * 4.08, () => enemyArt(e.type, br, e.def, e.angry, e.sym));
      if (e.flash > 0) spr = flashOf(key, spr);
      const sq = 1 + Math.sin(t * 9 + e.seed) * 0.07, b = e.born > 0 ? Math.max(0.05, 1 - e.born / 0.6) : 1, z = bz * s * b, size = e.r * 4.08;
      const lift = (e.r * 0.85 + Math.abs(Math.sin(t * 8 + e.seed)) * 3) * s;
      ctx.setTransform((e.x > p.x && !e.sym ? -z : z) / sq, 0, 0, z * sq, bx + (e.x - p.x) * bz, by + (Y - lift) * bz);
      const k = size / spr.size; if (b < 1) { ctx.globalAlpha = b; blit(spr, 0, 0, k); ctx.globalAlpha = 1; } else blit(spr, 0, 0, k);
      dirty = true;
    };
    let dirty = false;
    const clean = () => { if (dirty) { ctx.setTransform(bz, 0, 0, bz, bx, by); dirty = false; } };
    for (const g of G.gems) {
      if (!onScreen(g.x, g.y, 10)) continue;
      const c = g.v >= 10 ? '#f87171' : g.v >= 3 ? '#34d399' : '#60a5fa';
      const Y = (g.y - p.y) * TILT - 7 - Math.sin(t * 4 + g.x) * 2;
      stamp('gem' + c, 18, g.x - p.x, Y, () => {
        ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(0, -7); ctx.lineTo(5, 0); ctx.lineTo(0, 7); ctx.lineTo(-5, 0); ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.beginPath(); ctx.moveTo(0, -7); ctx.lineTo(5, 0); ctx.lineTo(0, 0); ctx.closePath(); ctx.fill();
      });
    }
    const list = [];
    const vw = W / 2 / ZOOM + 20;
    for (const e of G.enemies) if (e.boss || e.elite ? onScreen(e.x, e.y, e.r * 3) : Math.abs(e.x - p.x) < vw + e.r * 3 && Math.abs(e.y - p.y) * TILT < VH + 20 + e.r * 4) list.push([e.y, 0, e]);
    for (const it of G.items) if (onScreen(it.x, it.y, 20)) list.push([it.y, 1, it]);
    for (const c of G.chests) list.push([c.y, 2, c]);
    for (const tu of G.turrets) list.push([tu.y, 4, tu]);
    for (const o of G.objs) if (onScreen(o.x, o.y, 60)) list.push([o.y, 7, o]);
    for (const a of G.allies) if (a.x != null) list.push([a.y, 8, a]);
    if (G.bossOrb) {
      list.push([G.bossOrb.y, 5, G.bossOrb]);
      for (const q of G.bossOrb.abs) if (onScreen(q.x, q.y, 40)) list.push([q.y, 6, q]);
    }
    list.push([p.y, 3, p]);
    list.sort((a, b) => a[0] - b[0]);
    for (const [, kind, o] of list) {
      if (kind === 0 && !o.boss && !o.elite && o.type !== 'plastic') quick(o);
      else { clean(); if (kind === 0) stand(o.x, o.y, o.r * 0.85 + (o.boss ? 0 : Math.abs(Math.sin(t * 8 + o.seed)) * 3), () => drawEnemy(o, t));
      else if (kind === 1) stand(o.x, o.y, 14 + Math.sin(t * 5 + o.x) * 3, () => drawItem(o, t));
      else if (kind === 2) stand(o.x, o.y, 12 + Math.sin(o.t * 4) * 3, () => drawChest(o));
      else if (kind === 4) stand(o.x, o.y, 10, () => drawTurret(o, t));
      else if (kind === 7) stand(o.x, o.y, 16, () => drawObj(o, t));
      else if (kind === 8) stand(o.x, o.y, 18, () => drawAlly(o.id, o.x, o.y, t, 1));
      else if (kind === 6) stand(o.x, o.y, 14 + (1 - o.s) * 40, () => drawAbsorbed(o, t));
      else if (kind === 5) stand(o.x, o.y, 40 + Math.sin(t * 3) * 6, () => drawBossOrb(o, t));
      else stand(p.x, p.y, p.r, () => drawPlayer(t));
      }
    }
    clean();
    for (const b of G.ebullets) {
      if (!onScreen(b.x, b.y, 10)) continue;
      stand(b.x, b.y, 14, () => { circle(b.x, b.y, b.r + 4, 'rgba(239,68,68,0.3)'); circle(b.x, b.y, b.r, b.color, '#fecaca', 2); });
    }
    for (const b of G.shots) {
      if (b.kind === 'beam') {
        stand(b.x, b.y, 16, () => {
          ctx.strokeStyle = b.color; ctx.lineWidth = b.r * (1.3 + (b.tier || 0) * 0.35); ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(b.x - b.vx * 0.05, b.y - b.vy * 0.05 * TILT); ctx.lineTo(b.x, b.y); ctx.stroke();
          ctx.strokeStyle = '#fff'; ctx.lineWidth = b.r * 0.45;
          ctx.beginPath(); ctx.moveTo(b.x - b.vx * 0.04, b.y - b.vy * 0.04 * TILT); ctx.lineTo(b.x, b.y); ctx.stroke();
        });
      } else if (b.kind === 'robot') {
        stand(b.x, b.y, 16, () => { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.4; circle(b.x, b.y, 8, b.color); ctx.globalAlpha = 1; circle(b.x, b.y, 3.5, '#fff'); ctx.restore(); });
      } else if (b.kind === 'disc') {
        ctx.save(); ctx.translate(b.x - p.x, (b.y - p.y) * TILT - 14); ctx.scale(1, 0.75); ctx.rotate(t * 14);
        stamp('disc' + b.color, 60, 0, 0, () => { circle(0, 0, 22, `rgba(${rgbOf(b.color)},0.25)`); ctx.strokeStyle = '#fff'; ctx.lineWidth = 9; for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(0, 0, 18, i * TAU / 3, i * TAU / 3 + 1.5); ctx.stroke(); } ctx.strokeStyle = b.color; ctx.lineWidth = 6; for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(0, 0, 18, i * TAU / 3, i * TAU / 3 + 1.5); ctx.stroke(); } }, b.r / 18);
        ctx.restore();
      } else {
        stamp('ball' + b.kind + b.color + b.tier, 44, b.x - p.x, (b.y - p.y) * TILT - 14, () => {
          const q = ctx.createRadialGradient(0, 0, 4, 0, 0, 20); q.addColorStop(0, `rgba(${rgbOf(b.color)},0.6)`); q.addColorStop(1, `rgba(${rgbOf(b.color)},0)`); circle(0, 0, 20, q);
          circle(0, 0, 10, b.color, '#fff', 2.2);
          ctx.fillStyle = '#0b1020'; const tx = b.ico || (b.evo ? 'I' : 'p'); ctx.font = `bold ${tx.length > 2 ? 8 : 12}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; if (tx !== '●') ctx.fillText(tx, 0, 0);
        }, b.r / 10);
      }
    }
    for (const z of G.zones) if (z.kind === 'mine') stamp('mine' + z.color, 30, z.x - p.x, (z.y - p.y) * TILT - 9, () => { ctx.fillStyle = '#e2e8f0'; roundRect(-9, -11, 18, 22, 4); ctx.fill(); ctx.fillStyle = z.color; roundRect(-9, -4, 18, 15, 4); ctx.fill(); ctx.fillStyle = '#475569'; ctx.fillRect(-4, -14, 8, 4); ctx.fillStyle = '#0b1020'; ctx.font = 'bold 9px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('H₂', 0, 4); });
      else if (z.sky) {   // 태풍 기둥
        ctx.strokeStyle = `rgba(${TR[z.tier || 0] || '186,230,253'},0.7)`; ctx.lineCap = 'round';
        for (let k = 0; k < 6; k++) { ctx.lineWidth = 7 - k * 0.5; ctx.beginPath(); ctx.ellipse(z.x - p.x + Math.sin(t * 5 + k) * 4, (z.y - p.y) * TILT - k * 17, 12 + k * 9, 5 + k * 3, 0, t * 9 + k, t * 9 + k + 4.4); ctx.stroke(); }
      }
    if (p.barrier > 0) { ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(165,243,252,0.9)'; ctx.fillStyle = 'rgba(165,243,252,0.12)'; ctx.beginPath(); ctx.arc(0, -p.r, 34, 0, TAU); ctx.fill(); ctx.stroke(); for (let i = 0; i < p.barrier; i++) { const a = t * 2 + i * TAU / p.barrier; circle(Math.cos(a) * 34, -p.r + Math.sin(a) * 34, 5, '#fff'); } }
    for (const z of G.zones) if (z.kind === 'lob' && z.high) {   // 위에서 떨어지는 추
      const k = Math.min(1, z.tt / z.dur), crate = !!z.scale;
      stamp((crate ? 'crate' : 'wt') + z.color, 44, z.x - p.x, (z.y - p.y) * TILT - 14 - z.high * (1 - k * k), () => {
        if (crate) { ctx.fillStyle = shade(z.color, -0.4); roundRect(-16, -16, 32, 32, 3); ctx.fill(); ctx.fillStyle = z.color; for (let i = -1; i <= 1; i++) ctx.fillRect(i * 10 - 3, -14, 6, 28); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; roundRect(-16, -16, 32, 32, 3); ctx.stroke(); }
        else { ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, -10, 6, 0, TAU); ctx.stroke(); ctx.fillStyle = z.color; ctx.beginPath(); ctx.moveTo(-9, -8); ctx.lineTo(9, -8); ctx.lineTo(16, 14); ctx.lineTo(-16, 14); ctx.closePath(); ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke(); ctx.fillStyle = '#0b1020'; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('kg', 0, 4); }
      }, z.scale || 1);
    }
    for (const z of G.zones) if (z.kind === 'lob' && !z.high) {   // 날아가는 화물 상자
      const k = Math.min(1, z.tt / z.dur), x = z.sx + (z.x - z.sx) * k, y = z.sy + (z.y - z.sy) * k;
      stamp('box' + z.color, 30, x - p.x, (y - p.y) * TILT - 12 - Math.sin(k * Math.PI) * 90, () => {
        ctx.fillStyle = shade(z.color, -0.35); roundRect(-11, -11, 22, 22, 3); ctx.fill(); ctx.fillStyle = z.color; roundRect(-11, -11, 22, 9, 3); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.fillRect(-2, -11, 4, 22); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.2; roundRect(-11, -11, 22, 22, 3); ctx.stroke();
      });
    }
    for (const w of p.weapons) {
      if (D.WEAPONS[w.id].type === 'orbit' && w.orbs) {
        const col = wColor(w);
        for (const o of w.orbs) stand(o.x, o.y, 16, () => { circle(o.x, o.y, w.s.size + 5, `rgba(${rgbOf(col)},0.3)`); circle(o.x, o.y, w.s.size, col, '#fff', 1.5); });
      }
    }
    if (G.enemies.length > 60) {   // 떼에 묻혀도 내 위치가 보이게 머리 위 표시
      const y = -p.r - 62 + Math.sin(t * 6) * 4;
      ctx.fillStyle = '#fff'; ctx.strokeStyle = '#0b1020'; ctx.lineWidth = 3; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(-10, y); ctx.lineTo(10, y); ctx.lineTo(0, y + 13); ctx.closePath(); ctx.stroke(); ctx.fill();
      const bw = 38, by = 30 - p.r, f = Math.max(0, p.hp / G.st.maxHp);
      ctx.fillStyle = '#0b1020'; ctx.fillRect(-bw / 2 - 2, by - 2, bw + 4, 10);
      ctx.fillStyle = f > 0.3 ? '#22c55e' : '#ef4444'; ctx.fillRect(-bw / 2, by, bw * f, 6);
    }
    // 빛나는 효과 (돌진 궤적, 번개, 파편)
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const P = (x, y, h) => [x - p.x, (y - p.y) * TILT - (h || 0)];
    if (G.bossOrb && !G.bossOrb.ready) {   // 빨려 들어가는 빛줄기
      ctx.lineCap = 'round';
      const tailA = Math.max(0.14, Math.min(0.5, 60 / G.bossOrb.total));   // 많을수록 옅게
      for (const q of G.bossOrb.abs) {
        if (q.wait > 0 || q.t < 0.35) continue;
        const [x1, y1] = P(q.x, q.y, 14 + (1 - q.s) * 40), [x0, y0] = P(q.px, q.py, 14 + (1 - q.s) * 40);
        const l = Math.hypot(x1 - x0, y1 - y0) || 1, len = Math.min(48, q.v * 0.045);   // 속도에 맞춘 짧은 꼬리
        ctx.strokeStyle = q.color; ctx.globalAlpha = tailA * q.t; ctx.lineWidth = q.kind === 'enemy' ? 6 : 3;
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x1 - (x1 - x0) / l * len, y1 - (y1 - y0) / l * len); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    const trail = p.dash ? p.dash.trail : G.trail && G.trail.pts;
    if (trail && trail.length > 1) {
      const a = p.dash ? 1 : G.trail.life / 0.4;
      ctx.strokeStyle = `rgba(${TR[(p.dash ? p.dash.tier : G.trail.tier) || 0] || '56,189,248'},${0.7 * a})`; ctx.lineWidth = 10; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath(); trail.forEach((q, i) => { const [X, Y] = P(q.x, q.y, 14); i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }); ctx.stroke();
      ctx.strokeStyle = `rgba(255,255,255,${0.8 * a})`; ctx.lineWidth = 3; ctx.stroke();
    }
    if (p.dash) {
      ctx.setLineDash([6, 8]); ctx.strokeStyle = 'rgba(125,211,252,0.6)'; ctx.lineWidth = 2;
      ctx.beginPath(); let [X0, Y0] = P(p.x, p.y, 14); ctx.moveTo(X0, Y0);
      for (let i = p.dash.i; i < p.dash.path.length; i++) { const q = p.dash.path[i]; const [X, Y] = P(q.x, q.y, 14); ctx.lineTo(X, Y); }
      ctx.stroke(); ctx.setLineDash([]);
      p.dash.path.forEach((q, i) => { if (i < p.dash.i) return; const [X, Y] = P(q.x, q.y, 14); ctx.fillStyle = '#7dd3fc'; ctx.font = '900 12px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(String(i + 1), X, Y - 22); });
    }
    for (const bo of G.bolts) {
      const a = bo.life / (bo.max || 0.5), bc = TR[bo.tier || 0] || '34,211,238', amp = bo.thin ? 5 : bo.wide ? 0 : 10;
      for (const [lw, col] of bo.wide ? [[44 * a, `rgba(${bc},${0.5 * a})`], [16 * a, `rgba(255,255,255,${a})`]] : bo.thin ? [[5, `rgba(${bc},${0.7 * a})`], [1.6, `rgba(255,255,255,${a})`]] : [[14, `rgba(${bc},${0.45 * a})`], [5, `rgba(255,255,255,${a})`]]) {
        ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.beginPath();
        for (let i = 0; i < bo.pts.length - 1; i++) {
          const [x1, y1] = P(bo.pts[i].x, bo.pts[i].y, bo.pts[i].h || 16), [x2, y2] = P(bo.pts[i + 1].x, bo.pts[i + 1].y, 16);
          if (i === 0) ctx.moveTo(x1, y1);
          for (let k = 1; k <= 4; k++) { const f = k / 5, j = Math.sin((bo.seed + i * 7 + k * 13 + t * 60)) * amp; ctx.lineTo(x1 + (x2 - x1) * f + j, y1 + (y2 - y1) * f - j); }
          ctx.lineTo(x2, y2);
        }
        ctx.stroke();
      }
    }
    for (const q of G.parts) {
      if (!onScreen(q.x, q.y, 10)) continue;
      const [X, Y] = P(q.x, q.y, q.h);
      ctx.globalAlpha = Math.min(1, q.life / 0.3); ctx.fillStyle = q.color; ctx.fillRect(X - q.size * 0.8, Y - q.size * 0.8, q.size * 1.6, q.size * 1.6);
    }
    ctx.globalAlpha = 1; ctx.restore();
    // 떠오르는 글자 (피해 숫자, 획득 알림)
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const tx of G.texts) {
      const X = tx.x - p.x, Y = (tx.y - p.y) * TILT - 24;
      const a = Math.min(1, tx.t * 2.5);
      ctx.font = `900 ${tx.size || 13}px sans-serif`;
      if (tx.color) { ctx.lineWidth = 4; ctx.strokeStyle = `rgba(0,0,0,${0.7 * a})`; ctx.strokeText(tx.s, X, Y); }
      ctx.globalAlpha = a; ctx.fillStyle = tx.color || '#fff'; ctx.fillText(tx.s, X, Y); ctx.globalAlpha = 1;
    }
    ctx.restore();

    if (!G.bossOrb) for (const o of G.objs) edgeArrow(o, OBJ[o.kind].color, OBJ[o.kind].icon);
    if (G.bossOrb) {   // 화면 밖이면 방향 화살표
      const X = (G.bossOrb.x - p.x) * ZOOM, Y = (G.bossOrb.y - p.y) * TILT * ZOOM;
      if (Math.abs(X) > W / 2 - 40 || Math.abs(Y) > H / 2 - 60) {
        const a = Math.atan2(Y, X), k = Math.min((W / 2 - 50) / Math.abs(Math.cos(a) || 1e-6), (H / 2 - 80) / Math.abs(Math.sin(a) || 1e-6));
        ctx.save(); ctx.translate(W / 2 + Math.cos(a) * k, H / 2 + Math.sin(a) * k); ctx.rotate(a);
        ctx.fillStyle = '#fde047'; ctx.beginPath(); ctx.moveTo(18, 0); ctx.lineTo(-10, -13); ctx.lineTo(-4, 0); ctx.lineTo(-10, 13); ctx.closePath(); ctx.fill();
        ctx.restore();
      }
    }
    if ((G.hordeWarned && !G.bossSpawned) || (G.rage && G.boss)) {   // 대군이 몰려올 때 화면 가장자리가 붉게
      redEdge(0.28 + Math.sin(t * 5) * 0.12);
    }
    { const hp = p.hp / G.st.maxHp, hurtA = Math.max(0, (p.hurtT || 0) - G.t) * 1.6;
      if (state === 'play' && (hp < 0.35 || hurtA > 0)) redEdge(Math.max(hurtA, hp < 0.35 ? 0.4 + Math.max(0, Math.sin(t * 7)) * 0.35 : 0)); }
    redFlush();
    if (G.flash > 0) { ctx.globalAlpha = G.flash * 0.35; ctx.fillStyle = G.flashColor || '#fff'; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; }
    if (joy.active && state === 'play') {
      circle(joy.bx, joy.by, JR, 'rgba(255,255,255,0.06)', 'rgba(255,255,255,0.25)', 2);
      circle(joy.cx, joy.cy, 22, 'rgba(255,255,255,0.3)');
    }
  }
  // 바닥 (체크무늬 + 격자): 800×800 한 장을 화면 해상도로 만들어 이어 붙임
  function drawFloor(rgb, bg) {
    const m = ctx.getTransform(), tw = Math.round(800 * m.a), th = Math.round(800 * m.d);
    const c = sheet('floor', `${rgb}|${bg}|${tw}|${th}`, tw, th, true, (g) => {
      g.fillStyle = bg; g.fillRect(0, 0, tw, th); g.setTransform(tw / 800, 0, 0, th / 800, 0, 0);
      g.fillStyle = `rgba(${rgb},0.05)`;
      for (let x = 0; x < 10; x++) for (let y = 0; y < 10; y++) if ((x + y) % 2 === 0) g.fillRect(x * 80, y * 80, 80, 80);
      for (let i = 0; i <= 20; i++) { g.fillStyle = `rgba(${rgb},${i % 5 ? 0.08 : 0.2})`; g.fillRect(i * 40 - 0.6, 0, 1.2, 800); g.fillRect(0, i * 40 - 0.6, 800, 1.2); }
    });
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
    const mod = (v, n) => ((Math.round(v) % n) + n) % n;
    for (let x = mod(m.e, tw) - tw; x < canvas.width; x += tw) for (let y = mod(m.f, th) - th; y < canvas.height; y += th) if (x + tw > 0 && y + th > 0) ctx.drawImage(c, x, y);
    ctx.restore();
  }
  // 위쪽은 멀리 있는 것처럼 어둡게 (안개)
  function drawFog(bg, light) {
    const w = canvas.width, h = canvas.height;
    const c = sheet('fog', `${bg}|${w}|${h}|${light}`, w, h, false, (c) => {
      if (light) {   // 주인공 주변의 은은한 빛 (주인공은 늘 화면 가운데)
        const k = DPR * ZOOM; c.save(); c.translate(w / 2, h / 2); c.scale(k, k * TILT); const l = c.createRadialGradient(0, 0, 18, 0, 0, 420);
        l.addColorStop(0, 'rgba(255,255,255,0.07)'); l.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = l; c.beginPath(); c.arc(0, 0, 420, 0, TAU); c.fill(); c.restore();
      }
      const g = c.createLinearGradient(0, 0, 0, h * 0.32); g.addColorStop(0, bg); g.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = g; c.fillRect(0, 0, w, h * 0.32);
      const v = c.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.75);
      v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.45)'); c.fillStyle = v; c.fillRect(0, 0, w, h);
    });
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(c, 0, 0); ctx.restore();
  }
  // 붉은 테두리는 게임 화면에 매번 칠하지 않고, 위에 얹은 층의 투명도만 바꿈 (그래픽 칩이 처리)
  const redEl = document.createElement('div'); redEl.id = 'rededge'; canvas.after(redEl);
  let redNow = 0, redWas = -1;
  function redEdge(alpha) { redNow = 1 - (1 - redNow) * (1 - Math.max(0, Math.min(1, alpha))); }
  function redFlush() { const v = Math.round(redNow * 100) / 100; redNow = 0; if (v !== redWas) { redWas = v; redEl.style.opacity = v; redEl.style.visibility = v ? 'visible' : 'hidden'; } }
  onResize = () => {
    redEl.style.background = `radial-gradient(circle at center, rgba(220,38,38,0) ${Math.min(W, H) * 0.4}px, rgb(220,38,38) ${Math.max(W, H) * 0.7}px)`;
    const r = Math.min(2, Math.max(1, DPR * ZOOM * 1.3)); if (Math.abs(r - spriteRes) > 0.05) { spriteRes = r; clearSprites(); }
  };
  onResize();
  function drawItem(it, t) {
    if (!it.baked) { stamp('item' + it.sym, 28, it.x, it.y, () => drawItem({ sym: it.sym, x: 0, y: 0, baked: true }, 0)); return; }
    const e = EL[it.sym], txt = ionText(it.sym), r = 11, col = !e.ion ? '#cbd5e1' : e.ion.includes('⁻') ? '#60a5fa' : '#f87171';
    const g = ctx.createRadialGradient(it.x - r * 0.35, it.y - r * 0.4, 1, it.x, it.y, r);
    g.addColorStop(0, '#fff'); g.addColorStop(0.35, col); g.addColorStop(1, col);
    circle(it.x, it.y, r, g, '#fff', 1.5);
    ctx.fillStyle = '#0b1020'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `900 ${txt.length > 3 ? 8 : 9}px sans-serif`;
    ctx.fillText(txt, it.x, it.y + 0.5);
  }
  function drawChest(c) {
    ctx.fillStyle = '#92400e'; roundRect(c.x - 16, c.y - 12, 32, 24, 5); ctx.fill();
    ctx.fillStyle = '#b45309'; roundRect(c.x - 16, c.y - 12, 32, 10, 5); ctx.fill();
    ctx.fillStyle = '#facc15'; ctx.fillRect(c.x - 16, c.y - 3, 32, 4); ctx.fillRect(c.x - 3, c.y - 6, 6, 9);
    ctx.fillStyle = '#fff'; ctx.font = '900 16px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('?', c.x, c.y - 22);
  }

  /* =========================================================
     HUD
     ========================================================= */
  let lastHud = {};
  function setText(id, v) { if (lastHud[id] !== v) { lastHud[id] = v; $(id).textContent = v; } }
  function setStyle(id, el, k, v) { if (lastHud[id] !== v) { lastHud[id] = v; el.style[k] = v; } }
  function updateHUD() {
    const p = G.p;
    setStyle('xpw', $('xpfill'), 'width', (100 * p.xp / p.next).toFixed(1) + '%');
    setText('lvlabel', `Lv.${p.lv}`);
    setText('elcount', `📖 원소 도감 ${foundCount()}/${D.ELEMENTS.length}`);
    const ionTotal = Object.values(G.ions).reduce((a, b) => a + b, 0);
    setText('synthCount', ionTotal ? `이온 ${ionTotal}` : '이온 0');
    $('synthBtn').classList.toggle('ready', G.synthReady > 0);
    setText('synthBadge', G.synthReady ? String(G.synthReady) : '');
    const hint = $('hint');
    hint.classList.toggle('show', G.hintT > 0);
    const sd = stageDef();
    setText('timer', sd.last ? '👑 마지막 보스' : `${D.COURSES[G.course].dlc ? '🔥 ' : ''}STAGE ${G.step + 1}/${D.COURSES[G.course].stages.length} · ${sd.name}`);
    setText('subrow', G.bossOrb ? (G.bossOrb.ready ? '✨ 큰 원소를 먹자!' : `🌀 원소 흡수 중 ${G.bossOrb.eaten} / ${G.bossOrb.total}`) : G.ox ? `정답 발판으로! ${Math.ceil(G.ox.t)}초` : G.open > 0 ? '💥 장갑 해제! 총공격!' : sd.last ? (G.bossSpawned ? '오개념을 바로잡아라!' : '대마왕이 다가온다…') : G.bossSpawned ? (G.rage ? `🔥 분노 ${G.rage}단계 · 빨리 잡아라!` : `⚠ 보스전 · 분노까지 ${Math.max(0, Math.ceil(C.rageAfter - G.bossT))}초`) : `보스까지 ${fmtTime(sd.time - G.stageT)} · 적 ${G.enemies.length} · 몹 강화 ${threat()}단계`);
    setText('kills', '처치 ' + G.kills);
    G.slots.forEach((sl, i) => {
      const s = slotView(i), el = $('sk' + i); if (!el || !s) return;
      const locked = false, ready = !locked && p.skillCd[i] <= 0;
      el.classList.toggle('locked', locked); el.classList.toggle('ready', ready);
      const pct = locked ? 100 : ready ? 0 : Math.min(100, 100 * p.skillCd[i] / (s.cd * G.st.skillCd));
      setStyle('skb' + i, el.firstElementChild, 'background', pct ? `conic-gradient(rgba(2,6,23,.78) ${pct.toFixed(1)}%, transparent ${pct.toFixed(1)}%)` : 'none');
      setText('skt' + i, ready ? (isTouch() ? '' : String(i + 1)) : Math.ceil(p.skillCd[i]) + '초');
    });

    const bb = $('bossbar');
    if (G.boss && !G.boss.dead) {
      bb.classList.remove('hidden');
      setText('bossname', G.boss.def.name);
      setStyle('bossw', $('bossfill'), 'width', (100 * Math.max(0, G.boss.hp / G.boss.maxHp)).toFixed(1) + '%');
    } else bb.classList.add('hidden');
    if (G.slotsDirty) {
      G.slotsDirty = false;
      const ws = p.weapons.map((w) => { const d = D.WEAPONS[w.id], c = wColor(w); return `<div class="slot ${w.evo ? 'evo' : ''}" style="--c:${c}" title="${esc(w.evo ? d.evo.name : d.name)}"><b>${esc(w.evo ? d.evo.icon.replace('★', '') : d.icon)}</b><i>${w.evo ? '★' : w.lv}</i></div>`; }).join('');
      const ps = Object.keys(p.passives).map((id) => { const d = D.PASSIVES[id]; return `<div class="slot passive" style="--c:${d.color}" title="${esc(d.name)}"><b>${esc(d.icon)}</b><i>${p.passives[id]}</i></div>`; }).join('');
      $('slots').innerHTML = `<div class="slotrow">${ws}</div><div class="slotrow">${ps}</div>`;
    }
  }

  let toastTimer = null;
  function toast(msg, sec) {
    const el = $('toast');
    el.textContent = msg; el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), (sec || 3) * 1000);
  }

  /* =========================================================
     화면(오버레이)
     ========================================================= */
  const screen = $('screen');
  function showScreen(html) { screen.innerHTML = html; screen.classList.remove('hidden'); screen.scrollTop = 0; }
  function hideScreen() { screen.classList.add('hidden'); screen.innerHTML = ''; }

  function charIcon(ch, size) {
    const s = size || 56;
    const sym = ch.symbol === 'gear'
      ? '<path d="M32 14l3 5 6-1 1 6 5 3-3 5 3 5-5 3-1 6-6-1-3 5-3-5-6 1-1-6-5-3 3-5-3-5 5-3 1-6 6 1z" fill="#e0f2fe"/><circle cx="32" cy="32" r="5" fill="' + ch.color + '"/>'
      : '<path d="M35 12L20 35h10l-3 17 17-25H33z" fill="#fef08a"/>';
    return `<svg width="${s}" height="${s}" viewBox="0 0 64 64"><circle cx="32" cy="32" r="30" fill="${ch.color}" stroke="#fff" stroke-width="3"/>${sym}</svg>`;
  }

  function seenCount() {
    const all = [...Object.keys(D.WEAPONS).map((k) => 'w_' + k), ...Object.keys(D.PASSIVES).map((k) => 'p_' + k), ...Object.keys(D.ENEMIES).map((k) => 'e_' + k), ...Object.keys(D.BOSSES).map((k) => 'b_' + k), ...Object.keys(D.WEAPONS).map((k) => 'v_' + k)];
    return { n: all.filter((k) => save.seen[k]).length, total: all.length };
  }

  function showTitle() {
    state = 'title'; G = null; oxHide();
    $('hud').classList.add('hidden');
    const sc = seenCount();
    const cp = save.cp && D.STAGES[save.cp.stage] ? save.cp : null;
    const cpCh = cp && D.CHARACTERS.find((c) => c.id === cp.ch);
    const cards = D.CHARACTERS.map((ch) => {
      const w = D.WEAPONS[ch.startWeapon];
      const co = save.course === 'full' ? 'full' : 'short', best = save.best[bestKey(ch.id, co)];
      return `<button class="charcard" data-act="start" data-id="${ch.id}" style="--c:${ch.color}">
        <div class="charhead">${charIcon(ch)}<div><div class="charname">${esc(ch.name)}</div><div class="chardream">${esc(ch.dream)}</div></div></div>
        <div class="charinfo"><span>스킬</span><b>${ch.skills.map((s) => esc(s.icon + ' ' + s.name)).join(' · ')}</b></div>
        <div class="charinfo"><span>무기</span>${esc([w, D.WEAPONS[ch.startWeapon2]].filter(Boolean).map((x) => x.name).join(' · '))}</div>
        <p class="charintro">${esc(ch.trait)}</p>
        <span class="careerbtn" data-act="career" data-id="${ch.id}">🎓 스킬 · 진로 연결 보기</span>
        <div class="charbest">${best && best.stage ? `최고 기록 STAGE ${best.stage}/${D.COURSES[co].stages.length}${best.clear ? co === 'full' ? ' · 👑 원소 정복자' : ' · 🏆 클리어' : ''}` : '아직 기록 없음'}</div>
        <div class="go">이 캐릭터로 시작 ▶</div>
      </button>`;
    }).join('');
    showScreen(`<div class="titlewrap"><div class="panel title">
      <div class="kicker">2022 개정 통합과학 × 서바이벌 액션</div>
      <h1>통합과학 서바이버</h1>
      <p class="sub">이온 결합 · 무기 진화 · 오개념 대마왕과의 O·X 대결!</p>
      ${cp ? `<button class="continue" data-act="continue">▶ 이어하기 — ${esc(cpCh.name)} · ${esc(D.COURSES[cp.course || 'full'].name)} STAGE ${D.COURSES[cp.course || 'full'].stages.indexOf(cp.stage) + 1}</button>` : ''}
      <div class="courses">${Object.keys(D.COURSES).map((k) => { const c = D.COURSES[k], win = D.CHARACTERS.some((q) => (save.best[bestKey(q.id, 'short')] || {}).clear); return `<button class="course ${c.dlc ? 'dlc' : ''} ${(save.course === 'full' ? 'full' : 'short') === k ? 'on' : ''}" data-act="course" data-c="${k}"><b>${c.dlc ? '<em>DLC</em>' : '⚡'} ${esc(c.name)}</b><span>${esc(c.text)}</span><span>${c.dlc ? win ? '🔥 도전할 준비 완료!' : '스탠다드를 깬 뒤 추천' : '처음이라면 여기부터'}</span></button>`; }).join('')}</div>
      ${save.course === 'full' ? '<p class="dlcinfo">🔥 적과 보스가 모두 강해지고, 정예가 2번 나오고, 대마왕이 6초짜리 O·X 문제를 5번 내요. 보스 18마리의 원소로 <b>원소 도감 39칸 완성</b>에 도전!</p>' : ''}
      <div class="chars">${cards}</div>
      <details class="more"><summary>${D.COURSES[save.course === 'full' ? 'full' : 'short'].stages.length}개 스테이지 보기</summary><div class="stagemap">${D.COURSES[save.course === 'full' ? 'full' : 'short'].stages.map((i, n) => { const s = D.STAGES[i]; return `<div class="${seenStage(i) ? '' : 'locked'}" style="--c:${seenStage(i) ? `rgb(${s.grid})` : '#475569'}"><i>${n + 1}</i>${esc(stageName(i))}</div>`; }).join('')}</div></details>
      <div class="row">
        <button class="btn primary" data-act="help">🎮 게임 방법 · 조작법</button>
        <button class="btn" data-act="ptable">📖 원소 도감 (${foundCount()}/${D.ELEMENTS.length})</button>
        <button class="btn" data-act="codex">📘 과학 도감 (${sc.n}/${sc.total})</button>
        <button class="btn" data-act="settings">⚙ 화면 설정</button>
        <button class="btn danger" data-act="reset">🔄 게임 리셋</button>
      </div>
    </div>${isApp() ? '' : '<button class="dlbtn" data-act="install">📲 앱으로 다운로드</button>'}</div>`);
  }

  function helpHTML() {
    const k = (t) => `<kbd>${t}</kbd>`;
    return `
      <div class="keys">
        <div class="keybox"><div class="kv">${k('W')}<br>${k('A')}${k('S')}${k('D')}</div><div><b>이동</b><p>WASD 또는 방향키<br>폰·태블릿: 화면을 누른 채 끌기</p></div></div>
        <div class="keybox"><div class="kv">${k('1')}${k('2')}${k('3')}</div><div><b>스킬 3개</b><p>1개로 시작하고, 새 스킬은 레벨업 카드와 📘 스킬 상자에서만 얻어요. 맵의 합성 장치에서 2개를 하나로 합칠 수 있어요. 단계도 카드와 상자로 올려요. 왼쪽 아래 버튼 (1번은 Space도 돼요)</p></div></div>
        <div class="keybox"><div class="kv">${k('E')}</div><div><b>이온 합성실</b><p>모은 이온으로 화합물 만들기 (⚗ 버튼)</p></div></div>
        <div class="keybox"><div class="kv">${k('Esc')}</div><div><b>일시정지</b><p>오른쪽 위 Ⅱ 버튼</p></div></div>
        <div class="keybox"><div class="kv">🖱</div><div><b>카드·퀴즈 선택</b><p>클릭이나 터치 (레벨업 화면에서는 숫자키도 돼요)</p></div></div>
      </div>
      <h3>게임 방법</h3>
      <ol class="steps">
        <li><b>공격은 자동!</b> 적을 피해 다니면서 적이 떨어뜨린 파란 결정(◆ 경험치)을 주워요.</li>
        <li><b>레벨업</b>하면 무기·능력 카드 중 하나를 골라요. 카드마다 통합과학 개념이 적혀 있어요. 한결과 이온은 쓰는 무기와 스킬이 달라요.</li>
        <li><b>3단계 성장</b>: 1단계(원래 색) → <b style="color:#c084fc">2단계(보라)</b> → <b style="color:#fbbf24">3단계(황금)</b>. 무기는 Lv.3에 2단계, 진화하면 3단계가 돼요.</li>
        <li>적이 가끔 떨어뜨리는 <b>이온</b>(<span class="cat">Na⁺</span> 양이온, <span class="an">Cl⁻</span> 음이온)을 모아 <b>E 키 → 이온 결합</b>! 화합물을 만들면 각 이온이 <b>18족과 같은 전자 배치</b>가 되어 크게 강해져요.</li>
        <li>처음엔 한산하지만 보스가 가까워질수록 적이 <b>무섭게 불어나요</b>. 버티면 <b>보스</b> 등장. ${C.rageAfter}초 안에 못 잡으면 <b>분노</b>해서 적이 모두 강해지고 경계선도 좁아져요!</li>
        <li>맵을 돌아다니며 🎁 보급 상자, 📘 스킬 상자, ⚛ 스킬 합성 장치, 🤝 동료를 찾아요. 화면 가장자리 아이콘이 방향을 알려 줘요.</li>
        <li>보스는 피해를 한꺼번에 많이 줘도 버텨요. 붙어 있으면 <b>내려찍기</b>(빨간 원)로 밀쳐 내고, 체력이 절반이 되면 더 빨라져요. 빨간 경고선이 보이면 돌진하니 옆으로 피하세요. 보스를 잡으면 다음 스테이지!</li>
        <li>보스를 잡으면 남은 원소가 모두 모여 <b>큰 원소</b>가 돼요. 보스 18마리가 저마다 다른 원소를 주니 꼭 먹으세요! 확장팩(DLC)에서는 원소 도감 <b>39칸을 모두 채워도 클리어</b>예요.</li>
        <li><b>가만히 있으면 번개</b>가 떨어져요. 계속 움직이세요! 스테이지마다 돌진·분열·사격하는 특별한 몹(고리 색)이 나와요.</li>
        <li><b>마지막 보스</b>는 과학 O·X 문제를 내요. 맞는 발판으로 달려가면 보스 장갑이 풀려요!</li>
      </ol>`;
  }
  function linkHTML(sk) {
    const L = sk.link; if (!L) return '';
    const [s1, s2] = L.sci.split(' — ');
    return `<div class="chain"><div class="ch c1"><span>📗 통합과학</span><b>${esc(s1)}</b><p>${esc(s2 || '')}</p></div><div class="arr">➜</div>
      <div class="ch c2"><span>🎓 대학 전공</span><b>${esc(L.major)}</b></div><div class="arr">➜</div>
      <div class="ch c3"><span>💼 이렇게 쓰여요</span><b>${esc(L.job)}</b></div></div>`;
  }
  function skillsHTML(ch) {
    return ch.skills.map((s, i) => `<details class="skilld"><summary><span class="sicon">${esc(s.icon)}</span><b>${esc(s.name)}</b><em ${s.tcolor ? `style="color:${s.tcolor}"` : ''}>${i + 1}번 · ${s.tcolor ? `${s.lv + 1}단계 ${pips(s.lv)}` : i ? '카드·상자에서' : '처음부터'}</em><i>🔬</i></summary>
      <p class="sdesc">${esc(s.desc)}</p><p class="scon">${esc(s.concept)}</p>${linkHTML(s)}</details>`).join('');
  }
  function confirmNew(id) {
    showScreen(`<div class="panel slim center"><h2>새로 시작할까요?</h2>
      <p class="sub">STAGE ${D.COURSES[save.cp.course || 'full'].stages.indexOf(save.cp.stage) + 1} 이어하기와 원소 도감(${foundCount()}/${D.ELEMENTS.length})이 지워지고 처음부터 시작해요.</p>
      <div class="row mid"><button class="btn primary" data-act="start" data-sure="1" data-id="${id}">새로 시작</button><button class="btn" data-act="continue">이어하기</button><button class="btn" data-act="title">취소</button></div></div>`);
  }
  function confirmReset() {
    showScreen(`<div class="panel slim center"><h2>🗑 기록을 모두 지울까요?</h2>
      <p class="sub">이어하기, 최고 기록, 원소 도감, 과학 도감, 본 퀴즈 기록이 모두 지워져요. 되돌릴 수 없어요.</p>
      <div class="row mid"><button class="btn danger" data-act="resetyes">모두 지우기</button><button class="btn primary" data-act="title">취소</button></div></div>`);
  }
  // 화면 설정 (시작 화면과 일시정지에서 열림)
  function showSettings() {
    const row = (name, key, cur, opts, tip) => `<div class="setrow"><b>${name}</b><div class="seg">${opts.map(([v, t]) => `<button class="${cur === v ? 'on' : ''}" data-act="set" data-k="${key}" data-v="${v}">${t}</button>`).join('')}</div><p>${tip}</p></div>`;
    showScreen(`<div class="panel slim"><h2>⚙ 화면 설정</h2>
      ${row('프레임', 'fps', view.fps, [[30, '30'], [60, '60'], [0, '최대']], '30은 배터리를 아끼고 발열을 줄여요. 최대는 더 부드럽지만 기기 화면이 지원하는 만큼만 나와요.')}
      ${row('화질', 'sharp', view.sharp ? 1 : 0, [[0, '자동'], [1, '항상 선명']], '자동은 렉이 걸리면 잠깐 낮췄다가 되돌려요. 항상 선명은 화질을 지키지만 렉이 생길 수 있어요.')}
      ${row('프레임 숫자', 'showFps', view.show ? 1 : 0, [[0, '숨기기'], [1, '보이기']], '지금 1초에 몇 번 그리는지 화면에 보여 줘요.')}
      <div class="row mid"><button class="btn primary" data-act="${G ? 'backpause' : 'title'}">돌아가기</button></div></div>`);
  }
  // 게임 중 리셋: 이 판만 다시 할지, 기록까지 지울지 고름
  function askReset() {
    showScreen(`<div class="panel slim center"><h2>🔄 게임을 리셋할까요?</h2>
      <p class="sub"><b>1스테이지부터 다시</b>: ${esc(G.ch.name)}로 처음부터 시작해요. 레벨·무기·원소 도감이 지워지고 최고 기록은 남아요.</p>
      <p class="sub"><b>모두 지우기</b>: 최고 기록과 과학 도감까지 전부 지워요. 되돌릴 수 없어요.</p>
      <div class="row mid"><button class="btn primary" data-act="start" data-sure="1" data-id="${G.ch.id}">1스테이지부터 다시</button><button class="btn danger" data-act="resetyes">모두 지우기</button><button class="btn" data-act="backpause">취소</button></div></div>`);
  }
  function resetAll() {
    const keep = { fps: save.fps, sharp: save.sharp, showFps: save.showFps };   // 화면 설정은 남김
    for (const k in save) delete save[k];
    Object.assign(save, keep, { seen: {}, best: {}, elements: {}, compounds: {}, cp: null, tutorial: false });
    persist(); showTitle();
  }
  // 앱 설치 안내: 브라우저가 지원하면 바로 설치 창, 아니면 기기에 맞는 방법을 보여 줌
  const isApp = () => ['standalone', 'fullscreen'].some((m) => window.matchMedia(`(display-mode: ${m})`).matches) || navigator.standalone === true;
  function copyURL(b) {
    const done = (ok) => { b.textContent = ok ? '복사했어요 ✓' : '주소를 길게 눌러 복사해 주세요'; };
    try { navigator.clipboard.writeText(C.homeURL).then(() => done(true), () => done(false)); } catch (e) { done(false); }
  }
  function installApp() {
    if (installEvt) { installEvt.prompt(); installEvt = null; return; }
    const ua = navigator.userAgent, ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
    let how;
    if (window.self !== window.top) {
      showScreen(`<div class="panel slim center"><h2>📲 앱으로 다운로드</h2>
        <p class="sub">이 화면은 Claude 안의 미리보기라 여기서는 설치가 안 돼요. 아래 게임 주소를 크롬(아이폰은 Safari)으로 열고 <b>앱으로 다운로드</b>를 누르면 설치돼요.</p>
        <a class="continue install" href="${C.homeURL}" target="_blank" rel="noopener">🌐 설치 페이지 열기</a>
        <p class="sub url">${C.homeURL}</p>
        <div class="row mid"><button class="btn" data-act="copyurl">주소 복사</button><button class="btn primary" data-act="title">돌아가기</button></div></div>`);
      return;
    }
    if (/KAKAOTALK|Instagram|NAVER/i.test(ua)) how = ['앱 안에서 열린 화면에서는 설치할 수 없어요.', '메뉴에서 <b>다른 브라우저로 열기</b>를 누르고 크롬이나 Safari에서 다시 눌러 주세요.'];
    else if (ios) how = ['Safari로 이 페이지를 열어요.', '<b>공유 버튼</b>을 눌러요.', '<b>홈 화면에 추가</b> → <b>추가</b>를 눌러요.'];
    else if (/SamsungBrowser/.test(ua)) how = ['아래쪽이나 오른쪽 위 <b>메뉴</b>를 눌러요.', '<b>현재 페이지 추가</b> → <b>홈 화면</b>을 눌러요.'];
    else if (/Android/.test(ua)) how = ['크롬 오른쪽 위 <b>⋮</b>를 눌러요.', '<b>홈 화면에 추가</b> → <b>설치</b>를 눌러요.'];
    else how = ['크롬이나 엣지로 이 페이지를 열어요.', '주소창 오른쪽의 <b>설치 아이콘</b>을 누르거나, 메뉴에서 <b>앱 설치</b>를 눌러요.'];
    showScreen(`<div class="panel slim"><h2>📲 앱으로 설치하기</h2><ol class="steps">${how.map((x) => `<li>${x}</li>`).join('')}</ol>
      <p class="sub">설치하면 홈 화면 아이콘으로 열리고, 인터넷 없이도 할 수 있어요.</p>
      <div class="row"><button class="btn primary" data-act="title">돌아가기</button></div></div>`);
  }
  function showHelp() {
    showScreen(`<div class="panel">
      <h2>🎮 게임 방법 · 조작법</h2>${helpHTML()}
      <div class="row"><button class="btn primary" data-act="title">돌아가기</button></div>
    </div>`);
  }
  function showCareer(id) {
    const ch = D.CHARACTERS.find((c) => c.id === id);
    showScreen(`<div class="panel">
      <div class="kicker">🎓 통합과학 → ${esc(ch.dream.replace(' 지망', ''))}</div>
      <h2>${esc(ch.name)}의 스킬과 진로 연결</h2>
      <p class="sub">스킬마다 통합과학에서 배운 개념이 대학 전공과 실제 기술로 이어져요. 눌러서 펼쳐 보세요.</p>
      ${skillsHTML(ch)}
      <div class="row"><button class="btn primary" data-act="start" data-id="${ch.id}">${esc(ch.name)}로 시작 ▶</button><button class="btn" data-act="title">돌아가기</button></div>
    </div>`);
  }
  function showTutorial(id) {
    state = 'tutorial';
    showScreen(`<div class="panel">
      <div class="kicker">처음이라면 30초만!</div>
      <h2>🎮 게임 방법 · 조작법</h2>${helpHTML()}
      <div class="row"><button class="btn primary big" data-act="go" data-id="${id}">알겠어요, 시작! ▶</button></div>
    </div>`);
  }

  /* ---------- 이온 합성실 ---------- */
  let subFrom = null, synthMsg = '';
  function toggleSynth() {
    if (state === 'synth') closeSub();
    else if (state === 'play' || state === 'pause' || state === 'stageclear') openSynth();
  }
  function openSynth() {
    if (state !== 'synth' && state !== 'ptable') subFrom = state;
    state = 'synth';
    const ionEls = D.ELEMENTS.filter((e) => e.ion);
    const inv = ionEls.filter((e) => G.ions[e.sym]).map((e) => `<span class="ion ${e.ion.includes('⁻') ? 'an' : 'cat'}">${esc(e.ion)} <b>×${G.ions[e.sym]}</b></span>`).join('') || '<span class="ion zero">가진 이온 없음</span>';
    const nob = NOBLES.map((g) => `<div class="nob ${G.configs[g] ? 'on' : ''}"><b>${g}${G.configs[g] ? ' ✓' : ''}</b><span>${esc(D.NOBLE[g].text)}</span><i>${{ b: '보스', s: '합성', sb: '합성·보스' }[EL[g].src]}</i></div>`).join('');
    const list = D.COMPOUNDS.map((c) => ({ c, ok: canSynth(c), done: G.synthDone[c.id] || 0 }))
      .sort((a, b) => (b.ok - a.ok) || (a.done - b.done));
    const recipeHTML = ({ c, ok, done }) => {
      const need = Object.keys(c.need).map((k) => {
        const have = G.ions[k] || 0, e = EL[k];
        return `<span class="ion ${e.ion.includes('⁻') ? 'an' : 'cat'} ${have >= c.need[k] ? '' : 'lack'}">${esc(e.ion)} ${have}/${c.need[k]}</span>`;
      }).join('<em>+</em>');
      const cfg = compoundConfigs(c).map((g) => `<b class="${G.configs[g] ? '' : 'newcfg'}">${g}</b>`).join(' ');
      return `<div class="recipe ${ok ? 'ok' : ''}">
        <div class="rf"><b>${esc(c.formula)}</b><span>${esc(c.name)}</span>${done ? `<i>✓ ${done}회</i>` : '<i class="new">첫 합성 보너스</i>'}</div>
        <div class="rneed">${need}</div>
        <div class="rcfg">→ 18족 ${cfg} 전자 배치</div>
        <button class="btn ${ok ? 'primary' : ''}" data-act="dosynth" data-id="${c.id}" ${ok ? '' : 'disabled'}>이온 결합</button>
      </div>`;
    };
    const okRows = list.filter((x) => x.ok).map(recipeHTML).join('');
    const rest = list.filter((x) => !x.ok), restCount = rest.length, restRows = rest.map(recipeHTML).join('');
    showScreen(`<div class="panel wide synth">
      <div class="kicker">⚗ 이온 합성실</div>
      <h2>이온 결합으로 18족 완성!</h2>
      <details class="lesson"><summary>🔬 이온 결합이란?</summary><p>금속 원소는 전자를 잃어 <span class="cat">양이온</span>, 비금속 원소는 전자를 얻어 <span class="an">음이온</span>이 된다. 이때 각 이온은 가장 가까운 <b>18족 원소와 같은 안정한 전자 배치</b>를 갖는다. 양이온과 음이온은 전하의 합이 0이 되도록 결합한다.</p></details>
      ${synthMsg}
      <div class="nobles">${nob}</div>
      <div class="inv">${inv}</div>
      ${okRows ? `<div class="recipes">${okRows}</div>` : '<p class="empty">아직 만들 수 있는 화합물이 없어요. 적을 처치해 이온을 더 모으세요!</p>'}
      <details class="more"><summary>다른 화합물 ${restCount}개 보기</summary><div class="recipes">${restRows}</div></details>
      <div class="row"><button class="btn primary" data-act="closesub">돌아가기 (E / Esc)</button></div>
    </div>`);
    synthMsg = '';
  }
  function synthClick(id) {
    const r = doSynth(id);
    if (!r) return;
    const cfgs = Object.keys(r.c.need).map((k) => `${EL[k].ion}은 ${D.ION_CONFIG[k]}`).join(', ');
    synthMsg = `<div class="synthres"><b>${esc(r.c.formula)} (${esc(r.c.name)}) 합성!</b>
      <p>${esc(cfgs)}과(와) 같은 전자 배치가 되었다. ${esc(r.c.fact)}</p>
      <p class="gain">${esc(r.msg)}${r.news.length ? ` · <b>18족 ${r.news.join(', ')} 전자 배치 첫 달성!</b> ${r.news.map((g) => D.NOBLE[g].text).join(', ')}` : ''}</p></div>`;
    openSynth();
  }
  function closeSub() {
    const from = subFrom; subFrom = null;
    if (from === 'stageclear') showStageClear();
    else if (from === 'pause') { state = 'play'; togglePause(); }
    else if (from === 'title') showTitle();
    else if (from === 'over') showEnd();
    else resume();
  }

  /* ---------- 주기율표 (원소 수집) ---------- */
  function srcText(e) {
    if (e.src === 'd') return `STAGE ${e.from}~${e.to}의 적이 떨어뜨림${e.ion ? ` (${e.ion} 이온)` : ' (원자)'}`;
    const boss = e.boss && D.BOSSES[e.boss], si = boss && D.STAGES.findIndex((s) => s.boss === e.boss);
    const bt = boss ? `STAGE ${si + 1} 보스 '${save.seen['b_' + e.boss] ? boss.name : '???'}' 처치` : '';
    if (e.src === 'b') return `보스 전용: ${bt}`;
    const ions = Object.keys(D.ION_CONFIG).filter((k) => D.ION_CONFIG[k] === e.sym).map((k) => EL[k].ion).join(' ');
    const st = `이온 결합으로 ${e.sym}와 같은 전자 배치 달성 (${ions} 중 하나가 들어간 화합물)`;
    return e.src === 'sb' ? `${st} 또는 ${bt}` : st;
  }
  function openPtable(selSym) {
    if (state !== 'synth' && state !== 'ptable') subFrom = state;
    state = 'ptable';
    const cells = D.ELEMENTS.map((e) => {
      const got = save.elements[e.sym];
      const kind = NOBLES.includes(e.sym) ? 'noble' : e.src === 'b' ? 'boss' : e.ion ? (e.ion.includes('⁻') ? 'an' : 'cat') : 'atom';
      return `<button class="pt ${kind} ${got ? 'got' : ''} ${selSym === e.sym ? 'sel' : ''}" style="grid-column:${e.group};grid-row:${e.period + 1}" data-act="ptsel" data-sym="${e.sym}"><i>${e.z}</i><b>${e.sym}</b></button>`;
    }).join('');
    const heads = Array.from({ length: 18 }, (_, i) => `<span class="pth" style="grid-column:${i + 1};grid-row:1">${i + 1}</span>`).join('');
    const sel = selSym && EL[selSym];
    const info = sel ? `<div class="ptinfo"><b>${sel.z}. ${sel.sym} ${sel.name}</b>${sel.ion ? ` <span class="ion ${sel.ion.includes('⁻') ? 'an' : 'cat'}">${sel.ion}</span>` : ''}
        <p>${esc(sel.note)}</p><p class="how">얻는 법: ${esc(srcText(sel))}</p>${D.NOBLE[sel.sym] ? `<p class="buff">효과: ${esc(D.NOBLE[sel.sym].text)}</p>` : ''}${save.elements[sel.sym] ? '<p class="gotit">✓ 수집 완료</p>' : '<p class="notyet">아직 못 찾았어요</p>'}</div>`
      : '<div class="ptinfo"><p>원소를 누르면 얻는 방법이 나와요.</p></div>';
    const comps = D.COMPOUNDS.map((c) => `<span class="comp ${save.compounds[c.id] ? 'got' : ''}">${esc(c.formula)}</span>`).join('');
    const nobleGot = NOBLES.filter((g) => save.elements[g]).length;
    showScreen(`<div class="panel wide">
      <div class="kicker">📖 원소 도감 — 39칸을 모두 채우면 클리어!</div>
      <h2>${foundCount()} / ${D.ELEMENTS.length} 원소 <small>18족 ${nobleGot}/${NOBLES.length}</small></h2>
      <div class="ptgrid">${heads}${cells}</div>
      <div class="legend"><span class="cat">양이온이 되는 원소</span><span class="an">음이온이 되는 원소</span><span class="atom">원자로 떨어지는 원소</span><span class="boss">보스 전용</span><span class="noble">18족 (합성·보스)</span></div>
      ${info}
      <h3>만든 화합물 ${Object.keys(save.compounds).length}/${D.COMPOUNDS.length}</h3><div class="comps">${comps}</div>
      <div class="row"><button class="btn primary" data-act="closesub">돌아가기</button></div>
    </div>`);
  }

  function showCodex() {
    const sec = (title, obj, prefix, body) => `<h3>${title}</h3><div class="codex">` + Object.keys(obj).map((k) => {
      const d = obj[k], seen = save.seen[prefix + k];
      return seen
        ? `<div class="centry" style="--c:${d.color}"><div class="cname"><span class="icon">${esc(d.icon || d.label || '●')}</span>${esc(d.name)}</div><div class="cbody">${esc(body(d))}</div><div class="unit">${esc(D.UNITS[d.unit] || '')}</div></div>`
        : `<div class="centry locked"><div class="cname"><span class="icon">?</span>???</div><div class="cbody">게임에서 만나면 열려요</div></div>`;
    }).join('') + '</div>';
    const sc = seenCount();
    showScreen(`<div class="panel wide">
      <h2>📘 과학 도감 <small>${sc.n}/${sc.total} 발견 · 퀴즈 ${D.QUIZZES.length}문제</small></h2>
      <h3>🎓 스킬과 진로 연결</h3>
      ${D.CHARACTERS.map((c) => `<div class="careerhead" style="--c:${c.color}">${esc(c.name)} · ${esc(c.dream)}</div>${skillsHTML(c)}`).join('')}
      ${sec('무기', D.WEAPONS, 'w_', (d) => d.concept)}
      ${sec('능력', D.PASSIVES, 'p_', (d) => d.concept)}
      ${sec('적', D.ENEMIES, 'e_', (d) => d.info)}
      ${sec('진화 무기', Object.fromEntries(Object.keys(D.WEAPONS).map((k) => [k, Object.assign({ unit: D.WEAPONS[k].unit }, D.WEAPONS[k].evo)])), 'v_', (d) => d.concept)}
      ${sec('보스', D.BOSSES, 'b_', (d) => d.info)}
      <button class="btn primary" data-act="title">돌아가기</button>
    </div>`);
  }

  /* ---------- 레벨업 ---------- */
  const STAT_KO = { dmg: '피해', cd: '재사용 대기', count: '개수', pierce: '관통', radius: '범위', duration: '지속 시간', speed: '속도', spin: '회전 속도', size: '크기', pull: '끌어당김', knock: '밀치기' };
  function upText(up) {
    return Object.keys(up).map((k) => {
      const v = up[k];
      if (k === 'cd') return `${STAT_KO[k]} ${v}초`;
      return `${STAT_KO[k] || k} ${v > 0 ? '+' : ''}${v}`;
    }).join(', ');
  }
  let currentOptions = [];
  function buildOptions(n, bonus) {
    const p = G.p, pool = [], evo = [], add = (w, o) => pool.push([Math.pow(Math.random(), 1 / w), o]);   // w가 클수록 잘 나옴
    const needs = p.weapons.filter((w) => !w.evo).map((w) => D.WEAPONS[w.id].evo.need);
    for (const w of p.weapons) {
      const def = D.WEAPONS[w.id];
      if (w.lv >= C.maxWeaponLv && !w.evo && def.evo && p.passives[def.evo.need]) evo.push({ kind: 'evo', id: w.id });
      if (w.lv < C.maxWeaponLv) add(1.8, { kind: 'w', id: w.id });
    }
    if (p.weapons.length < C.maxWeapons) for (const id in D.WEAPONS) if (mine(D.WEAPONS[id]) && !p.weapons.find((w) => w.id === id)) add(0.8, { kind: 'w', id, isNew: true });
    for (const id in p.passives) if (p.passives[id] < C.maxPassiveLv) add(1, { kind: 'p', id });
    if (Object.keys(p.passives).length < C.maxPassives) for (const id in D.PASSIVES) if (!(id in p.passives)) add(needs.includes(id) ? 1.3 : 0.45, { kind: 'p', id, isNew: true });
    pool.sort((x, y) => y[0] - x[0]);
    const out = evo.slice(0, n);
    // 스킬 카드는 진짜 레벨업에서만 (퀴즈 보너스에는 안 나옴), 한 번에 하나
    if (!bonus && out.length < n) {
      const up = usable().filter(canTier), free = G.slots.some((s) => !s);
      const chance = free ? (p.lv < 4 ? 0 : 0.4) : 0;
      if (Math.random() < chance) out.push({ kind: 'ns', id: newSkills()[0].id }); else if (up.length && Math.random() < 0.3) out.push({ kind: 's', i: pick(up) });
    }
    for (const q of pool) if (out.length < n) out.push(q[1]);
    if (!out.length) out.push({ kind: 'heal' });
    return shuffle(out);
  }
  // 이 능력이 어떤 무기의 진화 재료인지
  function evoFor(passiveId) {
    for (const id in D.WEAPONS) if (mine(D.WEAPONS[id]) && D.WEAPONS[id].evo && D.WEAPONS[id].evo.need === passiveId) return id;
    return null;
  }
  function card(i, o) {
    // o: { color, icon, name, badge, effect, tag, concept, unit, extra, cls }
    return `<div class="card ${o.cls || ''}" data-act="pick" data-i="${i}" role="button" tabindex="0" style="--c:${o.color}">
      <div class="crow">
        <div class="cicon">${esc(o.icon)}</div>
        <div class="cmain"><div class="cname">${esc(o.name)} ${o.badge || ''}</div><div class="ceffect">${esc(o.effect)}</div><div class="ctag">${esc(o.tag)}</div></div>
        <button class="ctoggle" data-act="concept" aria-label="개념 보기">🔬</button>
      </div>
      <div class="cconcept">${esc(o.concept)}${o.extra ? `<div class="cextra">${esc(o.extra)}</div>` : ''}${o.unit ? `<div class="unit">${esc(o.unit)}</div>` : ''}</div>
    </div>`;
  }
  function optionCard(o, i) {
    if (o.kind === 'heal') return card(i, { color: '#22c55e', icon: '+', name: '광합성 회복', effect: '체력 40 회복', tag: '모든 강화 완료!', concept: '식물은 빛에너지로 이산화 탄소와 물에서 포도당을 만든다.' });
    if (o.kind === 'ns') { const s = SK[o.id]; return card(i, { cls: 'tier', color: s.color || G.ch.skillColor || G.ch.color, icon: s.icon, name: s.name, badge: '<span class="badge">새 스킬</span>', effect: s.desc, tag: `스킬 · ${D.EXTRA_SKILLS.includes(s) && !s.owner ? '공용' : G.ch.name + ' 전용'} · 쿨타임 ${s.cd}초`, concept: s.concept }); }
    if (o.kind === 's') {
      const v = slotView(o.i), n = v.lv + 1;
      return card(i, { cls: 'tier', color: TC[n], icon: v.icon, name: v.name, badge: `<span class="badge t${n + 1}">${D.TIER.names[n]} 승급</span>`, effect: tierText(o.i), tag: `스킬 ${o.i + 1}번 · ${pips(n)}`, concept: v.concept });
    }
    if (o.kind === 'evo') {
      const d = D.WEAPONS[o.id], ev = d.evo;
      return card(i, { cls: 'evo', color: ev.color, icon: ev.icon, name: ev.name, badge: '<span class="badge gold">3단계 진화!</span>',
        effect: `${d.name} 최대 레벨 + ${D.PASSIVES[ev.need].name} → 진화`, tag: '★ 무기 진화', concept: ev.concept, unit: D.UNITS[d.unit] });
    }
    const isW = o.kind === 'w';
    const d = isW ? D.WEAPONS[o.id] : D.PASSIVES[o.id];
    const cur = isW ? (G.p.weapons.find((w) => w.id === o.id) || { lv: 0 }).lv : (G.p.passives[o.id] || 0);
    const effect = o.isNew ? (isW ? d.flavor : d.text) : (isW ? upText(d.ups[cur - 1]) : d.text);
    const ev = isW ? d.evo : null, evW = !isW && evoFor(o.id);
    const extra = ev ? `★ 진화 조건: Lv.${C.maxWeaponLv} + ${D.PASSIVES[ev.need].name} → ${ev.name}` : evW ? `★ ${D.WEAPONS[evW].name}의 진화 재료 → ${D.WEAPONS[evW].evo.name}` : '';
    const t2 = isW && cur === 2, col = isW && cur >= 2 ? TC[1] : d.color;
    return card(i, { color: col, icon: d.icon, name: d.name + (isW && d.tags.includes('em') ? ' ⚡' : ''), badge: o.isNew ? '<span class="badge">NEW</span>' : t2 ? '<span class="badge t2">2단계 승급</span>' : '',
      effect, tag: `${isW ? (d.owner ? G.ch.name + ' 전용 무기' : '공용 무기') : '능력'} · Lv.${cur} → ${cur + 1}${evW && G.p.weapons.find((w) => w.id === evW) ? ' · ★진화 재료' : ''}`, concept: d.concept, unit: D.UNITS[d.unit], extra });
  }
  function openLevelUp(bonus) {
    state = 'levelup';
    currentOptions = buildOptions(G.ch.choices || 3, bonus);
    showScreen(`<div class="panel slim">
      <div class="lvtitle">${bonus ? '🎁 보너스!' : `LEVEL UP!`}<span>Lv.${G.p.lv}</span></div>
      <div class="cards">${currentOptions.map(optionCard).join('')}</div>
      <p class="hint">카드를 눌러 선택 · 🔬 누르면 과학 개념</p>
    </div>`);
  }
  function pickOption(i) {
    const o = currentOptions[i]; if (!o) return;
    if (o.kind === 'w') addWeapon(o.id);
    else if (o.kind === 'p') addPassive(o.id);
    else if (o.kind === 's') tierUp(o.i);
    else if (o.kind === 'ns') { learnSkill(o.id); const v = SK[o.id]; setTimeout(() => { if (G) toast(`${v.icon} ${v.name} 획득! ${isTouch() ? '왼쪽 아래 버튼' : '1·2·3 키'}으로 써요`.replace('키으로', '키로')); }, 60); }
    else if (o.kind === 'evo') {
      const w = G.p.weapons.find((x) => x.id === o.id), ev = D.WEAPONS[o.id].evo;
      w.evo = true; markSeen('v_' + o.id); G.slotsDirty = true;
      setTimeout(() => skillCall(`★ ${ev.name}!`, '무기 진화 완료', ev.color), 60);
    }
    else G.p.hp = Math.min(G.st.maxHp, G.p.hp + 40);
    G.st = calcStats();
    currentOptions = [];
    if (G.afterLevel === 'clear') { G.afterLevel = null; showStageClear(); } else resume();
  }

  /* ---------- 퀴즈 ---------- */
  let quiz = null;
  function openQuiz(unit, stageEnd) {
    state = 'quiz';
    // 전체 문제에서 랜덤. 본 문제는 순서대로 저장해 두고, 안 본 문제부터 냄.
    // 모두 본 뒤에는 본 지 오래된 절반에서만 골라 최근 문제가 바로 다시 나오지 않게 함
    const byText = new Map(D.QUIZZES.map((q) => [q.q, q]));
    const seen = (Array.isArray(save.quizSeen) ? save.quizSeen : []).filter((t) => byText.has(t));
    const seenSet = new Set(seen);
    const fresh = D.QUIZZES.filter((q) => !seenSet.has(q.q));
    const q = fresh.length ? pick(fresh) : byText.get(pick(seen.slice(0, Math.ceil(seen.length / 2))));
    save.quizSeen = seen.filter((t) => t !== q.q).concat(q.q); persist();
    const order = shuffle(q.options.map((_, i) => i));
    quiz = { q, order, answered: false };
    showScreen(`<div class="panel quiz">
      <div class="kicker">${stageEnd ? '🏆 보스 격파 퀴즈' : '❓ 퀴즈 상자'} · ${esc(D.UNITS[q.unit])}</div>
      <h2>${esc(q.q)}</h2>
      <div class="qopts">${order.map((oi, k) => `<button class="qopt" data-act="answer" data-k="${k}"><span>${k + 1}</span>${esc(q.options[oi])}</button>`).join('')}</div>
      <div id="qresult"></div>
    </div>`);
  }
  function answerQuiz(k) {
    if (!quiz || quiz.answered) return;
    quiz.answered = true;
    const { q, order } = quiz;
    const right = order[k] === q.a;
    G.quizTotal++; if (right) G.quizRight++;
    screen.querySelectorAll('.qopt').forEach((b, j) => {
      b.disabled = true;
      if (order[j] === q.a) b.classList.add('right'); else if (j === k) b.classList.add('wrong');
    });
    if (right) G.p.hp = G.st.maxHp; else G.p.hp = Math.min(G.st.maxHp, G.p.hp + 20);
    $('qresult').innerHTML = `<div class="qexp ${right ? 'ok' : 'no'}">
      <b>${right ? '정답! 체력 완전 회복 + 보너스 강화' : '아쉬워요! 체력 20 회복'}</b><p>${esc(q.exp)}</p></div>
      <button class="btn primary" data-act="quizdone" data-right="${right ? 1 : 0}">계속하기</button>`;
  }

  /* ---------- 일시정지·종료 ---------- */
  function togglePause() {
    if (state === 'play') {
      state = 'pause';
      const p = G.p;
      const items = [
        ...p.weapons.map((w) => { const d = D.WEAPONS[w.id], ev = w.evo && d.evo; return `<li style="--c:${wColor(w)}"><details><summary><span class="icon">${esc(ev ? ev.icon : d.icon)}</span><b>${esc(ev ? ev.name : d.name)}</b><em>${pips(wTier(w))} ${ev ? '3단계' : `${wTier(w) + 1}단계 · Lv.${w.lv}`}</em><i>🔬</i></summary><p>${esc(ev ? ev.concept : d.concept)}</p>${!ev && d.evo ? `<p class="evohint">★ 진화: Lv.${C.maxWeaponLv} + ${esc(D.PASSIVES[d.evo.need].name)} → ${esc(d.evo.name)}</p>` : ''}</details></li>`; }),
        ...Object.keys(p.passives).map((id) => { const d = D.PASSIVES[id]; return `<li style="--c:${d.color}"><details><summary><span class="icon">${esc(d.icon)}</span><b>${esc(d.name)}</b><em>Lv.${p.passives[id]}</em><i>🔬</i></summary><p>${esc(d.concept)}</p></details></li>`; }),
      ].join('');
      showScreen(`<div class="panel">
        <h2>Ⅱ 일시정지</h2>
        <p class="sub">STAGE ${G.step + 1} · ${esc(stageDef().name)}</p>
        <div class="row"><button class="btn primary" data-act="resume">계속하기</button><button class="btn" data-act="settings">⚙ 화면 설정</button><button class="btn danger" data-act="askreset">🔄 게임 리셋</button></div>
        <h3>내 스킬 <small>통합과학 → 전공 연결</small></h3>
        ${skillsHTML({ skills: G.slots.map((s, i) => slotView(i)).filter(Boolean) })}
        ${G.allies.length ? `<p class="sub">동료: ${G.allies.map((a) => `${esc(D.ALLIES[a.id].name)} Lv.${a.lv}`).join(', ')}</p>` : ''}
        <h3>내 무기·능력 <small>눌러서 개념 보기</small></h3>
        <ul class="owned">${items}</ul>
        <div class="row"><button class="btn primary" data-act="resume">계속하기</button><button class="btn" data-act="synth">⚗ 이온 합성실</button><button class="btn" data-act="ptable">📖 원소 도감</button><button class="btn" data-act="help">🎮 조작법</button><button class="btn" data-act="title">처음으로</button></div>
      </div>`);
    } else if (state === 'pause') resume();
  }
  function resume() { state = 'play'; hideScreen(); lastTime = performance.now(); }

  function endRun(clear, mode) {
    state = 'over';
    oxHide(); G.cleared = clear; G.endMode = mode || '';
    recordBest(clear);
    if (clear) { save.cp = null; persist(); }
    showEnd();
  }
  function showEnd() {
    state = 'over';
    const clear = G.cleared, p = G.p;
    const concepts = p.weapons.length + Object.keys(p.passives).length;
    const sd = stageDef();
    const canRetry = !clear && save.cp && save.cp.ch === G.ch.id;
    const newEls = G.newEls.map((s) => `<span class="ion ${NOBLES.includes(s) ? 'noble' : ''}">${s}</span>`).join('');
    showScreen(`<div class="panel end ${clear ? 'clear' : ''}">
      <div class="kicker">${G.endMode === 'dex' ? '📖 원소 도감 완성' : clear ? (G.course === 'full' ? '👑 DLC CLEAR' : '🏆 CLEAR') : 'GAME OVER'}</div>
      <h1>${G.endMode === 'dex' ? '원소 39개 완성! 클리어!' : clear ? (G.course === 'full' ? '당신은 원소 정복자!' : '오개념 대마왕 격파!') : '실험 종료…'}</h1>
      ${G.endMode === 'dex' ? `<div class="dexdone">${D.ELEMENTS.map((e) => `<span style="--c:${elColor(e.sym)}">${e.sym}</span>`).join('')}</div>` : ''}
      <p class="sub">${clear ? `${esc(G.ch.name)}(${esc(G.ch.dream)})이(가) 오개념 대마왕을 물리치고 통합과학 여행을 마쳤다!` : `${esc(G.ch.name)}의 탐구는 STAGE ${G.step + 1} · ${esc(sd.name)}에서 멈췄다. 다시 도전!`}</p>
      <div class="stats">
        <div><span>도달 스테이지</span><b>${G.step + 1}/${D.COURSES[G.course].stages.length}</b></div>
        <div><span>플레이 시간</span><b>${fmtTime(G.t)}</b></div>
        <div><span>레벨</span><b>${p.lv}</b></div>
        <div><span>처치</span><b>${G.kills}</b></div>
        <div><span>퀴즈</span><b>${G.quizRight}/${G.quizTotal}</b></div>
        <div><span>18족 전자 배치</span><b>${Object.keys(G.configs).length}/${NOBLES.length}</b></div>
        <div><span>원소 도감</span><b>${foundCount()}/${D.ELEMENTS.length}</b></div>
        <div><span>획득 개념</span><b>${concepts}개</b></div>
      </div>
      ${G.oxLog.length ? `<h3>대마왕과의 O·X 대결 ${G.oxLog.filter((q) => q.ok).length}/${G.oxLog.length}</h3><div class="oxlog">${G.oxLog.map((q) => `<div class="${q.ok ? 'ok' : 'no'}"><b>${q.a ? '⭕' : '❌'} ${esc(q.q)}</b><p>${esc(q.exp)}</p></div>`).join('')}</div>` : ''}
      ${newEls ? `<h3>이번 판에 새로 발견한 원소</h3><div class="inv">${newEls}</div>` : ''}
      ${clear && G.course === 'short' ? `<button class="continue dlcgo" data-act="dlc" data-id="${G.ch.id}">🔥 DLC 「${esc(D.COURSES.full.name)}」 도전하기 <small>18스테이지 · 더 강한 적 · O·X 5문제 · 원소 도감 완성</small></button>` : ''}
      <div class="row">${canRetry ? `<button class="btn primary" data-act="continue">STAGE ${D.COURSES[save.cp.course || 'full'].stages.indexOf(save.cp.stage) + 1}부터 다시</button>` : ''}<button class="btn ${canRetry ? '' : 'primary'}" data-act="start" data-id="${G.ch.id}">처음부터 다시</button><button class="btn" data-act="title">캐릭터 선택</button><button class="btn" data-act="ptable">📖 원소 도감</button></div>
    </div>`);
  }

  /* ---------- 버튼 처리 ---------- */
  screen.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const act = b.dataset.act;
    if (act === 'concept') { b.closest('.card').classList.toggle('open'); return; }
    if (act === 'fsel') { const i = +b.dataset.i, s = field.sel, at = s.indexOf(i); if (at >= 0) s.splice(at, 1); else { if (s.length === 2) s.shift(); s.push(i); } drawField(); return; }
    if (act === 'fuse') { doFuse(); return; }
    if (act === 'fclose') { field = null; resume(); return; }
    if (act === 'fpick') { pickField(+b.dataset.i); return; }
    if (act === 'career') { e.stopPropagation(); showCareer(b.dataset.id); return; }
    if (act === 'start' && save.cp && !b.dataset.sure) confirmNew(b.dataset.id);
    else if (act === 'reset') confirmReset();
    else if (act === 'dlc') { save.course = 'full'; persist(); newRun(b.dataset.id); }
    else if (act === 'course') { save.course = b.dataset.c; persist(); const y = screen.scrollTop; showTitle(); screen.scrollTop = y; }
    else if (act === 'resetyes') resetAll();
    else if (act === 'askreset') askReset();
    else if (act === 'settings') showSettings();
    else if (act === 'set') { save[b.dataset.k] = +b.dataset.v; persist(); quality = 1; slowT = fastT = 0; upWait = 4000; applyView(); showSettings(); }
    else if (act === 'backpause') { state = 'play'; togglePause(); }
    else if (act === 'copyurl') copyURL(b);
    else if (act === 'start') { if (!save.tutorial) showTutorial(b.dataset.id); else newRun(b.dataset.id); }
    else if (act === 'go') { save.tutorial = true; persist(); newRun(b.dataset.id); }
    else if (act === 'continue' && save.cp) newRun(save.cp.ch, save.cp);
    else if (act === 'synth') openSynth();
    else if (act === 'dosynth') synthClick(b.dataset.id);
    else if (act === 'ptable') openPtable();
    else if (act === 'ptsel') openPtable(b.dataset.sym);
    else if (act === 'closesub') closeSub();
    else if (act === 'title') showTitle();
    else if (act === 'codex') showCodex();
    else if (act === 'help') { if (state === 'pause') { subFrom = 'pause'; state = 'ptable'; showScreen(`<div class="panel"><h2>🎮 게임 방법 · 조작법</h2>${helpHTML()}<div class="row"><button class="btn primary" data-act="closesub">돌아가기</button></div></div>`); } else showHelp(); }
    else if (act === 'pick') pickOption(+b.dataset.i);
    else if (act === 'answer') answerQuiz(+b.dataset.k);
    else if (act === 'quizdone') {
      quiz = null;
      const after = G.afterQuiz; G.afterQuiz = null;
      if (b.dataset.right === '1') { G.afterLevel = after; openLevelUp(true); }
      else if (after === 'clear') showStageClear();
      else resume();
    }
    else if (act === 'next') nextStage();
    else if (act === 'resume') resume();
    else if (act === 'install') installApp();
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && state === 'stageclear') { nextStage(); return; }
    const n = parseInt(e.key, 10);
    if (!n) return;
    if (state === 'levelup') pickOption(n - 1);
    else if (state === 'quiz' && quiz && !quiz.answered) answerQuiz(n - 1);
  });
  function buildSkillButtons() {
    $('skills').innerHTML = G.slots.map((sl, i) => { const s = slotView(i); return `<button class="skb ${s ? `t${s.lv + 1}${s.fused ? ' fused' : ''}` : 'empty'}" style="--tc:${s ? s.tcolor : '#475569'}" id="sk${i}" data-i="${i}" aria-label="${s ? esc(s.name) : '빈 칸'}"><div class="sks"></div><span class="ski">${s ? esc(s.icon) : '+'}</span><span class="skn">${s ? esc(s.name) : '빈 칸'}</span><span class="skt" id="skt${i}"></span>${s && s.lv ? `<span class="skp">${pips(s.lv)}</span>` : ''}</button>`; }).join('');
    lastHud = {};
  }
  $('skills').addEventListener('click', (e) => { const b = e.target.closest('.skb'); if (b) useSkill(+b.dataset.i); });
  $('skills').addEventListener('touchstart', (e) => { const b = e.target.closest('.skb'); if (b) { e.preventDefault(); useSkill(+b.dataset.i); } }, { passive: false });
  $('pauseBtn').addEventListener('click', togglePause);
  $('getfx').addEventListener('click', finishCollect);
  $('getfx').addEventListener('touchstart', (e) => { e.preventDefault(); finishCollect(); }, { passive: false });
  window.addEventListener('keydown', (e) => { if (state === 'collect' && (e.code === 'Space' || e.code === 'Enter')) finishCollect(); });
  $('synthBtn').addEventListener('click', (e) => { e.stopPropagation(); toggleSynth(); });
  $('synthBtn').addEventListener('touchstart', (e) => { e.preventDefault(); toggleSynth(); }, { passive: false });

  /* ---------- PWA 설치 ---------- */
  let installEvt = null;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); installEvt = e;
  });
  window.addEventListener('appinstalled', () => { installEvt = null; if (state === 'title') showTitle(); });
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  }

  /* ---------- 메인 루프 ---------- */
  let lastTime = performance.now();
  let fpsN = 0, fpsT = 0, lastDraw = 0, lastHUD = 0, drawnState = '';
  function frame(now) {
    requestAnimationFrame(frame);
    if (now - lastTime < (view.fps === 30 ? 27.5 : view.fps === 60 ? 10.5 : 0)) return;   // 화면 설정에서 고른 프레임까지만 그림
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    if (state === 'play') tuneCap(now - lastTime);
    lastTime = now;
    if (state === 'play') { if (dt > 0.024) { update(dt / 2); if (state === 'play') update(dt / 2); } else update(dt); }   // 프레임이 낮아도 게임 속도와 판정은 같게
    if (view.show) { fpsN++; if (now - fpsT >= 500) { $('fps').textContent = Math.round(fpsN * 1000 / (now - fpsT)) + ' FPS'; fpsN = 0; fpsT = now; } }
    if (state === 'play' || state !== drawnState || now - lastDraw > (state === 'title' ? 50 : 250)) { draw(now); lastDraw = now; drawnState = state; }
    if (G && state !== 'title' && (now - lastHUD > 100 || G.slotsDirty)) { lastHUD = now; updateHUD(); }
  }
  applyView();
  showTitle();
  requestAnimationFrame(frame);

  // 테스트·디버그용 (브라우저 콘솔에서 사용 가능)
  window.__game = { frame, tuneCap, get dpr() { return DPR; }, hurt, buildSkillButtons, draw, get G() { return G; }, get state() { return state; }, newRun, update, openLevelUp, pickOption, openQuiz, answerQuiz, nextStage, startStage, doSynth, openSynth, openPtable, closeSub, save, useSkill, slotView, openField, joinAlly, openSupply, finishCollect: () => { document.getElementById('getfx').dataset.ready = '1'; finishCollect(); } };
})();

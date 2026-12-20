(() => {
  const canvas = document.getElementById('map-canvas');
  const ctx = canvas.getContext('2d');

  const selTopic = document.getElementById('sel-topic');
  const hudCoins = document.getElementById('hud-coins');
  const btnSound = document.getElementById('btn-sound');
  const btnTheme = document.getElementById('btn-theme');
  const btnReset = document.getElementById('btn-reset');
  const qTag = document.getElementById('q-tag');
  const qProgress = document.getElementById('q-progress');
  const qPrompt = document.getElementById('q-prompt');
  const qVisual = document.getElementById('q-visual');
  const qFeedback = document.getElementById('q-feedback');
  const choiceBtns = Array.from(document.querySelectorAll('.choice-btn'));
  const overlayChest = document.getElementById('overlay-chest');
  const chestTitle = document.getElementById('chest-title');
  const chestDesc = document.getElementById('chest-desc');
  const btnNextVoyage = document.getElementById('btn-next-voyage');

  function getPalette() {
    const isLight = document.documentElement.getAttribute('data-theme') !== 'dark';
    if (isLight) {
      return {
        isLight: true,
        seaTop: '#8BD3DD',
        seaBot: '#56B3C2',
        wave: 'rgba(255, 255, 255, 0.35)',
        pathDash: 'rgba(255, 250, 235, 0.88)',
        islandSand: '#F3D59B',
        islandRim: '#D4AC6A',
        islandDone: '#61A87C',
        palm: '#3F865B',
        boatHull: '#A85D3B',
        boatSail: '#FFF8EC',
        boatFlag: '#E06443',
        chestBody: '#9C5C2E',
        chestGold: '#F59E0B',
        pillBg: 'rgba(255, 252, 244, 0.92)',
        pillText: '#1F2A2E',
        gold: '#D9880B',
        ok: '#2E8B63',
        err: '#D64550',
      };
    }
    return {
      isLight: false,
      seaTop: '#112D3A',
      seaBot: '#1B4452',
      wave: 'rgba(173, 224, 230, 0.14)',
      pathDash: 'rgba(253, 230, 138, 0.55)',
      islandSand: '#C7A269',
      islandRim: '#8C6B3F',
      islandDone: '#468C72',
      palm: '#3F8A6B',
      boatHull: '#B36640',
      boatSail: '#FDF3E3',
      boatFlag: '#F07148',
      chestBody: '#8C4E22',
      chestGold: '#FBBF24',
      pillBg: 'rgba(15, 34, 44, 0.85)',
      pillText: '#F0F6F7',
      gold: '#FBBF24',
      ok: '#4AD295',
      err: '#F26B72',
    };
  }

  let pal = getPalette();

  // --- Web Audio Synth ---
  let audioCtx = null;
  let soundOn = true;
  const NOTES = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];

  function getAC() {
    if (!soundOn) return null;
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) audioCtx = new AC();
    }
    if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    return audioCtx;
  }

  function tone(f1, f2, dur, type = 'sine', vol = 0.095, delay = 0) {
    const ac = getAC();
    if (!ac) return;
    const t = ac.currentTime + delay;
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f1, t);
    if (f2 !== f1) osc.frequency.exponentialRampToValueAtTime(Math.max(60, f2), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(ac.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  const sfx = {
    correct: (streak) => {
      const f = NOTES[Math.min(streak, NOTES.length - 1)];
      tone(f, f * 1.03, 0.14, 'sine', 0.1);
      tone(f * 1.25, f * 1.28, 0.15, 'triangle', 0.06, 0.05);
    },
    wrong: () => tone(240, 175, 0.18, 'triangle', 0.09),
    chest: () => {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
        tone(f, f * 1.01, 0.22, 'sine', 0.1, i * 0.07);
      });
    },
  };

  // --- Persistent Progress ---
  const STEPS_PER_ISLAND = 8;
  const TREASURES = [
    'Golden Compass',
    'Starlight Pearl',
    'Emerald Spyglass',
    'Coral Crown',
    'Sunlit Astrolabe',
    'Captain’s Ruby',
  ];
  const SAVE_KEY = 'grade4_island_math_v1';

  let state = {
    coins: 0,
    voyage: 1,
    step: 0,
    streak: 0,
    treasures: 0,
    theme: 'light',
  };

  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) state = { ...state, ...JSON.parse(raw) };
  } catch (_) {}

  function applyTheme(themeName) {
    state.theme = themeName === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', state.theme);
    btnTheme.textContent = state.theme === 'dark' ? 'Sunlit' : 'Twilight';
    pal = getPalette();
  }

  function persist() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(state));
    } catch (_) {}
  }

  let topic = 'all';
  let currentQ = null;
  let locked = false;
  let missedCurrent = false;
  let resetConfirmUntil = 0;

  // --- Canvas Sizing ---
  let mapW = 680;
  let mapH = 184;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);
  let boatProgress = state.step;
  let elapsed = 0;
  let particles = [];

  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    mapW = Math.max(300, Math.round(rect.width || 680));
    mapH = Math.max(140, Math.round(rect.height || 184));
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(mapW * dpr);
    canvas.height = Math.round(mapH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // --- 4th-Grade Question Generators ---
  function rand(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  function shuffle(arr) {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function uniqueNumericChoices(answer, deltas, suffix = '') {
    const set = new Set([answer]);
    for (const d of shuffle(deltas)) {
      if (set.size >= 4) break;
      const cand = answer + d;
      if (cand > 0 && cand !== answer) set.add(cand);
    }
    let step = 1;
    while (set.size < 4) {
      if (!set.has(answer + step)) set.add(answer + step);
      step++;
    }
    return shuffle(Array.from(set)).map((v) => ({
      label: `${v.toLocaleString()}${suffix}`,
      isCorrect: v === answer,
    }));
  }

  function makeAreaModelSVG(a, b) {
    const aT = Math.floor(a / 10) * 10;
    const aO = a % 10;
    const bT = Math.floor(b / 10) * 10;
    const bO = b % 10;
    return `<svg width="112" height="62" viewBox="0 0 112 62" aria-label="Area model box for ${a} times ${b}">
      <text x="50" y="13" text-anchor="middle" font-size="12" font-weight="700" fill="var(--text)">${aT}</text>
      <text x="90" y="13" text-anchor="middle" font-size="12" font-weight="700" fill="var(--text)">${aO}</text>
      <text x="15" y="34" text-anchor="middle" font-size="12" font-weight="700" fill="var(--text)">${bT}</text>
      <text x="15" y="54" text-anchor="middle" font-size="12" font-weight="700" fill="var(--text)">${bO}</text>
      <rect x="28" y="18" width="44" height="21" fill="rgba(62, 148, 122, 0.16)" stroke="var(--border)" stroke-width="1.4"/>
      <rect x="72" y="18" width="34" height="21" fill="rgba(217, 122, 56, 0.16)" stroke="var(--border)" stroke-width="1.4"/>
      <rect x="28" y="39" width="44" height="20" fill="rgba(217, 122, 56, 0.16)" stroke="var(--border)" stroke-width="1.4"/>
      <rect x="72" y="39" width="34" height="20" fill="rgba(62, 148, 122, 0.16)" stroke="var(--border)" stroke-width="1.4"/>
    </svg>`;
  }

  function makeTwoByTwo() {
    let a = rand(12, 38);
    if (a % 10 === 0) a += rand(1, 8);
    let b = rand(12, 26);
    if (b % 10 === 0) b += rand(1, 8);
    const ans = a * b;
    const aT = Math.floor(a / 10) * 10;
    const aO = a % 10;
    const bT = Math.floor(b / 10) * 10;
    const bO = b % 10;
    const p1 = aT * bT;
    const p2 = aT * bO;
    const p3 = aO * bT;
    const p4 = aO * bO;

    return {
      tag: '2-Digit × 2-Digit',
      prompt: `Solve: ${a} × ${b} = ?`,
      choices: uniqueNumericChoices(ans, [-10, 10, -20, 20, -100, 100, b, -b, a, -a]),
      hint: `Area model: (${aT}×${bT}) + (${aT}×${bO}) + (${aO}×${bT}) + (${aO}×${bO}) = ${p1} + ${p2} + ${p3} + ${p4} = ${ans}.`,
      visualHtml: makeAreaModelSVG(a, b),
    };
  }

  function makeDivRemainder() {
    const d = rand(3, 9);
    const q = rand(6, 18);
    const r = rand(1, d - 1);
    const dividend = d * q + r;
    const answerStr = `${q}R${r}`;

    const wrongSet = new Set([answerStr]);
    const remChoices = [];
    for (let k = 1; k < d; k++) {
      if (k !== r) remChoices.push(k);
    }
    const altR1 = remChoices.length ? remChoices[rand(0, remChoices.length - 1)] : 1;
    const altR2 = remChoices.length > 1 ? remChoices.find((v) => v !== altR1) : (r % d) + 1;

    const candidates = [
      `${q}R${altR1}`,
      `${q - 1}R${r}`,
      `${q + 1}R${r}`,
      `${q - 1}R${altR1}`,
      `${q + 1}R${altR2}`,
      `${q}`,
    ];
    for (const c of shuffle(candidates)) {
      if (wrongSet.size < 4 && c !== answerStr) wrongSet.add(c);
    }
    let bump = 2;
    while (wrongSet.size < 4) {
      wrongSet.add(`${q + bump}R${r}`);
      bump++;
    }

    return {
      tag: 'Division w/ Remainders',
      prompt: `Divide: ${dividend} ÷ ${d} = ?`,
      choices: shuffle(Array.from(wrongSet)).map((label) => ({
        label,
        isCorrect: label === answerStr,
      })),
      hint: `${d} × ${q} = ${d * q}, and ${dividend} − ${d * q} = ${r} left over → ${answerStr}!`,
      visualHtml: '',
    };
  }

  function makeMulDiv() {
    const kind = rand(0, 4);
    if (kind === 0) return makeTwoByTwo();
    if (kind === 1) return makeDivRemainder();
    if (kind === 2) {
      const a = rand(3, 12);
      const b = rand(3, 12);
      const ans = a * b;
      return {
        tag: 'Multiplication',
        prompt: `What is ${a} × ${b}?`,
        choices: uniqueNumericChoices(ans, [-a, a, -b, b, -2, 2, 10, -10]),
        hint: `Try breaking it apart: ${a} × ${b} = ${ans}.`,
        visualHtml: '',
      };
    }
    if (kind === 3) {
      const tens = rand(1, 4) * 10;
      const ones = rand(2, 8);
      const a = tens + ones;
      const b = rand(2, 4);
      const ans = a * b;
      return {
        tag: 'Multiplication',
        prompt: `Solve: ${a} × ${b} = ?`,
        choices: uniqueNumericChoices(ans, [10, -10, b, -b, 20, -4, 4]),
        hint: `Split ${a} into ${tens} + ${ones}: (${tens} × ${b}) + (${ones} × ${b}) = ${tens * b} + ${ones * b} = ${ans}.`,
        visualHtml: '',
      };
    }
    const d = rand(3, 12);
    const q = rand(3, 12);
    const dividend = d * q;
    return {
      tag: 'Division',
      prompt: `What is ${dividend} ÷ ${d}?`,
      choices: uniqueNumericChoices(q, [-1, 1, -2, 2, 3, -3]),
      hint: `Think backwards: ${d} × ? = ${dividend}. Since ${d} × ${q} = ${dividend}, the answer is ${q}!`,
      visualHtml: '',
    };
  }

  function makeFractionBarSVG(denom, partA, partB, mode) {
    const w = 136;
    const h = 26;
    const cellW = w / denom;
    let rects = '';
    for (let i = 0; i < denom; i++) {
      let fill = 'transparent';
      if (mode === 'add') {
        if (i < partA) fill = '#E07A5F';
        else if (i < partA + partB) fill = '#3E947A';
      } else {
        if (i < partA - partB) fill = '#3E947A';
        else if (i < partA) fill = 'rgba(224, 122, 95, 0.35)';
      }
      rects += `<rect x="${(i * cellW).toFixed(1)}" y="1" width="${cellW.toFixed(1)}" height="${h - 2}" fill="${fill}" stroke="var(--border)" stroke-width="1.3"/>`;
    }
    return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-label="Fraction bar">${rects}</svg>`;
  }

  function makeFractions() {
    const kind = rand(0, 2);
    const denoms = [4, 5, 6, 8, 10, 12];
    if (kind === 0) {
      const d = denoms[rand(0, denoms.length - 1)];
      const a = rand(1, Math.max(1, d - 2));
      const b = rand(1, d - a);
      const sum = a + b;
      const answerStr = `${sum}/${d}`;
      const wrongSet = new Set([answerStr]);
      const cands = [
        `${sum}/${d * 2}`,
        `${Math.max(1, sum - 1)}/${d}`,
        `${Math.min(d + 2, sum + 1)}/${d}`,
        `${Math.abs(a - b) || 1}/${d}`,
        `${sum + 2}/${d}`,
      ];
      for (const c of cands) {
        if (wrongSet.size < 4 && c !== answerStr) wrongSet.add(c);
      }
      return {
        tag: 'Fractions',
        prompt: `Add the fractions: ${a}/${d} + ${b}/${d} = ?`,
        choices: shuffle(Array.from(wrongSet)).map((label) => ({
          label,
          isCorrect: label === answerStr,
        })),
        hint: `Keep the bottom (${d}) the same and add the tops: ${a} + ${b} = ${sum} → ${sum}/${d}.`,
        visualHtml: makeFractionBarSVG(d, a, b, 'add'),
      };
    }
    if (kind === 1) {
      const d = denoms[rand(0, denoms.length - 1)];
      const a = rand(3, d);
      const b = rand(1, a - 1);
      const diff = a - b;
      const answerStr = `${diff}/${d}`;
      const wrongSet = new Set([answerStr]);
      const cands = [
        `${diff + 1}/${d}`,
        `${Math.max(1, diff - 1)}/${d}`,
        `${a + b}/${d}`,
        `${diff}/${d * 2}`,
        `${Math.min(d, diff + 2)}/${d}`,
      ];
      for (const c of cands) {
        if (wrongSet.size < 4 && c !== answerStr) wrongSet.add(c);
      }
      return {
        tag: 'Fractions',
        prompt: `Subtract: ${a}/${d} − ${b}/${d} = ?`,
        choices: shuffle(Array.from(wrongSet)).map((label) => ({
          label,
          isCorrect: label === answerStr,
        })),
        hint: `Keep the bottom (${d}) and subtract the tops: ${a} − ${b} = ${diff} → ${diff}/${d}.`,
        visualHtml: makeFractionBarSVG(d, a, b, 'sub'),
      };
    }
    const d = [2, 3, 4, 5][rand(0, 3)];
    const n = rand(1, d - 1);
    const factor = rand(2, 4);
    const newD = d * factor;
    const ans = n * factor;
    return {
      tag: 'Equivalent Fractions',
      prompt: `Find the missing top number: ${n}/${d} = ?/${newD}`,
      choices: uniqueNumericChoices(ans, [-1, 1, 2, -2, factor, n]),
      hint: `Since ${d} × ${factor} = ${newD}, multiply the top by ${factor} too: ${n} × ${factor} = ${ans}!`,
      visualHtml: makeFractionBarSVG(d, n, 0, 'add'),
    };
  }

  function makePlaceValue() {
    const kind = rand(0, 2);
    if (kind === 0) {
      const digits = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9]).slice(0, 4);
      const pickPos = rand(0, 2);
      const places = [
        { mult: 1000, name: 'thousands' },
        { mult: 100, name: 'hundreds' },
        { mult: 10, name: 'tens' },
      ];
      const chosenDigit = digits[pickPos];
      const ans = chosenDigit * places[pickPos].mult;
      const formatted = digits
        .map((d, i) => {
          const sep = i === 0 ? ',' : '';
          return i === pickPos
            ? `<span style="color:var(--accent); text-decoration:underline; text-underline-offset:3px;">${d}</span>${sep}`
            : `${d}${sep}`;
        })
        .join('');

      const cands = [chosenDigit, chosenDigit * 10, chosenDigit * 100, chosenDigit * 1000];
      return {
        tag: 'Place Value',
        promptHtml: `What is the value of the underlined digit in ${formatted}?`,
        choices: shuffle(cands).map((v) => ({
          label: v.toLocaleString(),
          isCorrect: v === ans,
        })),
        hint: `The ${chosenDigit} is in the ${places[pickPos].name} place, so its value is ${ans.toLocaleString()}.`,
        visualHtml: '',
      };
    }
    if (kind === 1) {
      const num = rand(12, 89) * 10 + rand(1, 9);
      const tensDigit = Math.floor((num % 100) / 10);
      const rounded = Math.round(num / 100) * 100;
      const low = Math.floor(num / 100) * 100;
      const high = low + 100;
      const set = new Set([rounded, rounded === high ? low : high]);
      const extras = [high + 100, Math.max(100, low - 100), Math.round(num / 10) * 10];
      for (const e of extras) {
        if (set.size < 4 && e > 0) set.add(e);
      }
      return {
        tag: 'Rounding',
        prompt: `Round ${num.toLocaleString()} to the nearest hundred.`,
        choices: shuffle(Array.from(set)).map((v) => ({
          label: v.toLocaleString(),
          isCorrect: v === rounded,
        })),
        hint: `Look at the tens digit (${tensDigit}): ${
          tensDigit >= 5 ? '5 or more rounds UP' : '4 or less rounds DOWN'
        } → ${rounded.toLocaleString()}!`,
        visualHtml: '',
      };
    }
    const add = Math.random() < 0.55;
    if (add) {
      const a = rand(14, 58) * 10 + rand(0, 1) * 5;
      const b = rand(12, 39) * 10 + rand(0, 1) * 5;
      const ans = a + b;
      return {
        tag: 'Addition',
        prompt: `Add: ${a} + ${b} = ?`,
        choices: uniqueNumericChoices(ans, [-10, 10, -20, 20, 100, -100, 5]),
        hint: `Add the hundreds first, then the tens and ones → ${ans}.`,
        visualHtml: '',
      };
    }
    const a = rand(40, 90) * 10;
    const b = rand(11, 36) * 10 + rand(0, 1) * 5;
    const ans = a - b;
    return {
      tag: 'Subtraction',
      prompt: `Subtract: ${a} − ${b} = ?`,
      choices: uniqueNumericChoices(ans, [-10, 10, -20, 20, 100, -5, 5]),
      hint: `Subtract the hundreds first, then the tens → ${ans}.`,
      visualHtml: '',
    };
  }

  function makeRectSVG(wLabel, hLabel) {
    return `<svg width="98" height="56" viewBox="0 0 98 56" aria-label="Rectangle diagram">
      <rect x="22" y="18" width="60" height="32" rx="4" fill="rgba(62, 148, 122, 0.2)" stroke="#3E947A" stroke-width="2"/>
      <text x="52" y="13" text-anchor="middle" font-size="13" font-weight="700" fill="var(--text)">${wLabel}</text>
      <text x="12" y="38" text-anchor="middle" font-size="13" font-weight="700" fill="var(--text)">${hLabel}</text>
    </svg>`;
  }

  function makeGeom() {
    const w = rand(4, 12);
    const h = rand(2, 8);
    const isArea = Math.random() < 0.52;
    if (isArea) {
      const ans = w * h;
      return {
        tag: 'Area',
        prompt: `Find the AREA of this ${w} × ${h} rectangle.`,
        choices: uniqueNumericChoices(ans, [2 * (w + h) - ans, w, -w, h, -h, 4, -4], ' sq'),
        hint: `Area = length × width → ${w} × ${h} = ${ans} sq units!`,
        visualHtml: makeRectSVG(w, h),
      };
    }
    const ans = 2 * (w + h);
    return {
      tag: 'Perimeter',
      prompt: `Find the PERIMETER around this ${w} × ${h} rectangle.`,
      choices: uniqueNumericChoices(ans, [w * h - ans, w + h - ans, 2, -2, 4, -4]),
      hint: `Perimeter adds all 4 sides: ${w} + ${h} + ${w} + ${h} = ${ans}!`,
      visualHtml: makeRectSVG(w, h),
    };
  }

  function nextQuestion() {
    locked = false;
    missedCurrent = false;
    qFeedback.classList.add('hidden');
    qFeedback.textContent = '';

    let pick = topic;
    if (pick === 'all') {
      const pool = ['mul2x2', 'divrem', 'muldiv', 'fractions', 'place', 'geom'];
      pick = pool[Math.floor(Math.random() * pool.length)];
    }

    if (pick === 'mul2x2') currentQ = makeTwoByTwo();
    else if (pick === 'divrem') currentQ = makeDivRemainder();
    else if (pick === 'muldiv') currentQ = makeMulDiv();
    else if (pick === 'fractions') currentQ = makeFractions();
    else if (pick === 'place') currentQ = makePlaceValue();
    else currentQ = makeGeom();

    qTag.textContent = currentQ.tag;
    qProgress.textContent = `Map ${state.voyage} · Step ${state.step}/${STEPS_PER_ISLAND}`;
    if (currentQ.promptHtml) qPrompt.innerHTML = currentQ.promptHtml;
    else qPrompt.textContent = currentQ.prompt;
    qVisual.innerHTML = currentQ.visualHtml || '';

    choiceBtns.forEach((btn, idx) => {
      const ch = currentQ.choices[idx];
      btn.textContent = ch.label;
      btn.disabled = false;
      btn.style.borderColor = '';
      btn.style.backgroundColor = '';
      btn.style.color = '';
      btn.style.opacity = '';
    });
  }

  // --- Map & Answer Handling ---
  function spawnMapBurst(x, y, color, count = 14) {
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
      const spd = 42 + Math.random() * 82;
      particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 28,
        r: 2.5 + Math.random() * 2.8,
        life: 0.45 + Math.random() * 0.28,
        maxLife: 0.72,
        color,
      });
    }
  }

  function getStepPos(stepFloat) {
    const padX = 42;
    const usableW = mapW - padX * 2;
    const t = Math.max(0, Math.min(1, stepFloat / STEPS_PER_ISLAND));
    const x = padX + t * usableW;
    const y = mapH * 0.56 + Math.sin(t * Math.PI * 2.4) * (mapH * 0.16);
    return { x, y };
  }

  function pickChoice(idx) {
    if (locked || !currentQ) return;
    const ch = currentQ.choices[idx];
    const btn = choiceBtns[idx];

    if (ch.isCorrect) {
      locked = true;
      btn.style.backgroundColor = pal.ok;
      btn.style.borderColor = pal.ok;
      btn.style.color = '#FFFFFF';

      if (!missedCurrent) state.streak += 1;
      else state.streak = 1;

      const reward = (missedCurrent ? 5 : 10) + Math.min(15, state.streak * 2);
      state.coins += reward;
      state.step += 1;
      hudCoins.textContent = String(state.coins);

      const pos = getStepPos(state.step);
      spawnMapBurst(pos.x, pos.y, pal.gold, 14);

      if (state.step >= STEPS_PER_ISLAND) {
        sfx.chest();
        state.treasures += 1;
        const prize = TREASURES[(state.voyage - 1) % TREASURES.length];
        state.coins += 50;
        hudCoins.textContent = String(state.coins);
        spawnMapBurst(pos.x, pos.y, pal.chestGold, 26);
        chestTitle.textContent = `You found the ${prize}!`;
        chestDesc.textContent = `+50 bonus coins! Ready for Map ${state.voyage + 1}, Mysha?`;
        overlayChest.classList.remove('hidden');
        persist();
      } else {
        sfx.correct(state.streak - 1);
        persist();
        setTimeout(nextQuestion, 480);
      }
    } else {
      missedCurrent = true;
      state.streak = 0;
      sfx.wrong();
      btn.disabled = true;
      btn.style.borderColor = pal.err;
      btn.style.opacity = '0.48';
      qFeedback.textContent = `Hint: ${currentQ.hint}`;
      qFeedback.classList.remove('hidden');
    }
  }

  choiceBtns.forEach((btn) => {
    btn.addEventListener('click', () => pickChoice(parseInt(btn.dataset.idx, 10)));
  });

  window.addEventListener('keydown', (e) => {
    if (e.key >= '1' && e.key <= '4') {
      pickChoice(parseInt(e.key, 10) - 1);
    }
  });

  btnNextVoyage.addEventListener('click', () => {
    state.voyage += 1;
    state.step = 0;
    boatProgress = 0;
    overlayChest.classList.add('hidden');
    persist();
    nextQuestion();
  });

  selTopic.addEventListener('change', () => {
    topic = selTopic.value;
    nextQuestion();
  });

  btnSound.addEventListener('click', () => {
    soundOn = !soundOn;
    btnSound.textContent = soundOn ? 'Sound: On' : 'Sound: Off';
    if (soundOn) sfx.correct(2);
  });

  btnTheme.addEventListener('click', () => {
    applyTheme(state.theme === 'dark' ? 'light' : 'dark');
    persist();
  });

  btnReset.addEventListener('click', () => {
    const now = performance.now();
    if (now > resetConfirmUntil) {
      resetConfirmUntil = now + 3000;
      btnReset.textContent = 'Click again to reset';
      return;
    }
    resetConfirmUntil = 0;
    btnReset.textContent = 'Reset progress';
    state.coins = 0;
    state.voyage = 1;
    state.step = 0;
    state.streak = 0;
    state.treasures = 0;
    boatProgress = 0;
    hudCoins.textContent = '0';
    overlayChest.classList.add('hidden');
    persist();
    nextQuestion();
  });

  // --- Map Rendering ---
  function drawBoat(x, y, bob) {
    ctx.save();
    ctx.translate(x, y - 11 + bob);

    ctx.fillStyle = pal.boatHull;
    ctx.beginPath();
    ctx.moveTo(-15, 2);
    ctx.lineTo(15, 2);
    ctx.lineTo(11, 10);
    ctx.lineTo(-11, 10);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = pal.boatHull;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(0, 2);
    ctx.lineTo(0, -19);
    ctx.stroke();

    ctx.fillStyle = pal.boatSail;
    ctx.beginPath();
    ctx.moveTo(1, -17);
    ctx.lineTo(14, -3);
    ctx.lineTo(1, -1);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = pal.boatFlag;
    ctx.beginPath();
    ctx.moveTo(0, -19);
    ctx.lineTo(-8, -16);
    ctx.lineTo(0, -13);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  function drawChest(x, y) {
    ctx.save();
    ctx.translate(x, y - 5);
    ctx.fillStyle = 'rgba(245, 158, 11, 0.28)';
    ctx.beginPath();
    ctx.arc(0, -4, 20 + Math.sin(elapsed * 4) * 2.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = pal.chestBody;
    ctx.beginPath();
    ctx.roundRect(-12, -12, 24, 15, 3);
    ctx.fill();

    ctx.fillStyle = pal.chestGold;
    ctx.fillRect(-12, -6.5, 24, 3);
    ctx.beginPath();
    ctx.roundRect(-2.5, -7.5, 5, 5, 1);
    ctx.fill();
    ctx.restore();
  }

  function renderMap(dt) {
    elapsed += dt;
    boatProgress += (state.step - boatProgress) * Math.min(1, dt * 6);

    if (resetConfirmUntil > 0 && performance.now() > resetConfirmUntil) {
      resetConfirmUntil = 0;
      btnReset.textContent = 'Reset progress';
    }

    const grad = ctx.createLinearGradient(0, 0, 0, mapH);
    grad.addColorStop(0, pal.seaTop);
    grad.addColorStop(1, pal.seaBot);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, mapW, mapH);

    ctx.strokeStyle = pal.wave;
    ctx.lineWidth = 2;
    for (let row = 0; row < 5; row++) {
      const wy = 24 + row * 34;
      ctx.beginPath();
      for (let wx = -20; wx <= mapW + 20; wx += 26) {
        const offset = Math.sin(elapsed * 2 + wx * 0.045 + row) * 3.2;
        if (wx === -20) ctx.moveTo(wx, wy + offset);
        else ctx.lineTo(wx, wy + offset);
      }
      ctx.stroke();
    }

    ctx.save();
    ctx.strokeStyle = pal.pathDash;
    ctx.lineWidth = 2.6;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    for (let i = 0; i <= STEPS_PER_ISLAND; i++) {
      const p = getStepPos(i);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
    ctx.restore();

    for (let i = 0; i <= STEPS_PER_ISLAND; i++) {
      const p = getStepPos(i);
      const isFinal = i === STEPS_PER_ISLAND;
      const rx = isFinal ? 22 : 13;
      const ry = isFinal ? 11 : 7;

      ctx.fillStyle = pal.islandRim;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y + 2, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = i < state.step ? pal.islandDone : pal.islandSand;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();

      if (isFinal) {
        drawChest(p.x, p.y);
      } else if (i === 0 || i === 4) {
        ctx.strokeStyle = pal.boatHull;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(p.x - 5, p.y);
        ctx.quadraticCurveTo(p.x - 8, p.y - 9, p.x - 4, p.y - 15);
        ctx.stroke();
        ctx.fillStyle = pal.palm;
        ctx.beginPath();
        ctx.arc(p.x - 4, p.y - 16, 5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    const bPos = getStepPos(boatProgress);
    drawBoat(bPos.x, bPos.y, Math.sin(elapsed * 4) * 2.5);

    ctx.font = '600 12px system-ui, -apple-system, sans-serif';
    ctx.textBaseline = 'middle';

    const leftLabel = `Treasures: ${state.treasures}`;
    const lw = ctx.measureText(leftLabel).width;
    ctx.fillStyle = pal.pillBg;
    ctx.beginPath();
    ctx.roundRect(12, 12, lw + 16, 24, 12);
    ctx.fill();
    ctx.fillStyle = pal.pillText;
    ctx.textAlign = 'left';
    ctx.fillText(leftLabel, 20, 24);

    if (state.streak >= 2) {
      const rightLabel = `★ ${state.streak} streak!`;
      const rw = ctx.measureText(rightLabel).width;
      ctx.fillStyle = pal.pillBg;
      ctx.beginPath();
      ctx.roundRect(mapW - rw - 28, 12, rw + 16, 24, 12);
      ctx.fill();
      ctx.fillStyle = pal.gold;
      ctx.fillText(rightLabel, mapW - rw - 20, 24);
    }
    ctx.textBaseline = 'alphabetic';

    for (let i = particles.length - 1; i >= 0; i--) {
      const pt = particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += 190 * dt;
      pt.life -= dt;
      if (pt.life <= 0) {
        particles.splice(i, 1);
        continue;
      }
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  let last = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
    last = now;
    renderMap(dt);
    requestAnimationFrame(loop);
  }

  window.addEventListener('resize', resizeCanvas);

  applyTheme(state.theme);
  hudCoins.textContent = String(state.coins);
  resizeCanvas();
  nextQuestion();
  requestAnimationFrame(loop);
})();

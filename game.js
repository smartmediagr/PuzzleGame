(() => {
  "use strict";

  const COLS = 7, ROWS = 7;
  const MOVES_START = 20;
  const TARGET = 3000;
  const MIN_MATCH = 3;

  // Icon art: Twemoji (CC BY 4.0), plus a gold-ingot icon drawn in the same flat style.
  const GEMS = [
    { name: "Diamond",  a: "#b3e7ff", b: "#2f7fe0", icon: "assets/icons/diamond.svg" },
    { name: "Gold",     a: "#ffedb8", b: "#d18a00", icon: "assets/icons/gold-bars.svg" },
    { name: "Lollipop", a: "#ffb8d5", b: "#d63a78", icon: "assets/icons/lollipop.svg" },
    { name: "Candy",    a: "#ffb3a6", b: "#c9432f", icon: "assets/icons/candy.svg" },
    { name: "Clover",   a: "#a8f9c9", b: "#119c56", icon: "assets/icons/clover.svg" },
    { name: "Crystal",  a: "#dcb8ff", b: "#7638cf", icon: "assets/icons/crystal.svg" }
  ];

  const iconEls = GEMS.map((g) => {
    const img = new Image();
    img.src = g.icon;
    return img;
  });

  const canvas = document.getElementById("board");
  const ctx = canvas.getContext("2d");
  const wrap = document.querySelector(".board-wrap");
  const scoreEl = document.getElementById("score");
  const movesEl = document.getElementById("moves");
  const movesBox = document.getElementById("movesBox");
  const progressEl = document.getElementById("progress");
  const banner = document.getElementById("banner");
  const hintEl = document.querySelector(".hint");
  const overlay = document.getElementById("overlay");
  const ovTitle = document.getElementById("ovTitle");
  const ovText = document.getElementById("ovText");
  const ovStats = document.getElementById("ovStats");
  const ovBtn = document.getElementById("ovBtn");
  const restartBtn = document.getElementById("restart");
  const muteBtn = document.getElementById("mute");

  document.getElementById("target").textContent = TARGET.toLocaleString();

  let board = [];        // board[r][c] = tile | null
  let tiles = [];        // all live tiles (including ones fading out)
  let particles = [];
  let effects = [];
  let score = 0;
  let best = 0;
  try { best = parseInt(localStorage.getItem("gc_best") || "0", 10) || 0; } catch (e) { best = 0; }
  let movesLeft = MOVES_START;
  let selected = null;
  let busy = false;
  let ended = false;
  let started = false;
  let hintPair = null;
  let idleTimer = 0;
  let uid = 1;

  let W = 0, H = 0, cell = 0, offX = 0, offY = 0, boardPx = 0;
  let lastFrame = performance.now();

  /* ---------------- sound ---------------- */

  let audioCtx = null;
  let muted = false;
  try { muted = localStorage.getItem("gc_muted") === "1"; } catch (e) { muted = false; }

  function ensureAudio() {
    if (!audioCtx) {
      try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { audioCtx = null; }
    }
    if (audioCtx && audioCtx.state === "suspended") { try { audioCtx.resume(); } catch (e) {} }
    return audioCtx;
  }

  function setMuted(v) {
    muted = v;
    try { localStorage.setItem("gc_muted", v ? "1" : "0"); } catch (e) {}
    muteBtn.textContent = v ? "🔇" : "🔊";
    muteBtn.setAttribute("aria-pressed", v ? "true" : "false");
  }

  function playTone(freq, t0, dur, type, peak, slideTo) {
    const ac = ensureAudio(); if (!ac || muted) return;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type || "sine";
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(peak, t0 + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(ac.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  function playPop(baseFreq, delay) {
    const ac = ensureAudio(); if (!ac || muted) return;
    const t0 = ac.currentTime + (delay || 0);
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(baseFreq, t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(80, baseFreq * 0.55), t0 + 0.1);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(0.16, t0 + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.12);
    osc.connect(gain).connect(ac.destination);
    osc.start(t0);
    osc.stop(t0 + 0.14);
  }

  function playClearPops(count, combo) {
    if (muted) return;
    const ac = ensureAudio(); if (!ac) return;
    const base = 520 * Math.pow(1.1, (combo || 1) - 1);
    const n = Math.min(count, 12);
    for (let i = 0; i < n; i++) {
      const freq = base * (1 + (i % 6) * 0.07);
      playPop(freq, i * 0.016);
    }
  }

  function playWhoosh() {
    if (muted) return;
    const ac = ensureAudio(); if (!ac) return;
    const t0 = ac.currentTime;
    const dur = 0.2;
    const bufSize = Math.floor(ac.sampleRate * dur);
    const buf = ac.createBuffer(1, bufSize, ac.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) data[i] = Math.random() * 2 - 1;
    const src = ac.createBufferSource();
    src.buffer = buf;
    const bp = ac.createBiquadFilter();
    bp.type = "bandpass";
    bp.Q.value = 1.4;
    bp.frequency.setValueAtTime(1400, t0);
    bp.frequency.exponentialRampToValueAtTime(380, t0 + dur);
    const gain = ac.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(0.11, t0 + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(bp).connect(gain).connect(ac.destination);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }

  function playFanfare() {
    if (muted) return;
    const ac = ensureAudio(); if (!ac) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    const t0 = ac.currentTime;
    notes.forEach((f, i) => {
      const t = t0 + i * 0.11;
      playTone(f, t, 0.32, "triangle", 0.19, null);
    });
  }

  setMuted(muted);

  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const randType = () => Math.floor(Math.random() * GEMS.length);
  const inBounds = (r, c) => r >= 0 && r < ROWS && c >= 0 && c < COLS;

  /* ---------------- layout ---------------- */

  function layout() {
    const rect = wrap.getBoundingClientRect();
    const size = Math.max(240, Math.min(rect.width, rect.height || rect.width));
    W = H = size;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);
    canvas.style.width = size + "px";
    canvas.style.height = size + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    boardPx = size * 0.94;
    cell = boardPx / COLS;
    offX = (size - boardPx) / 2;
    offY = offX;

    for (const t of tiles) {
      if (!t.spawning) placeTile(t);
    }
  }

  function placeTile(t) {
    t.tx = offX + t.c * cell + cell / 2;
    t.ty = offY + t.r * cell + cell / 2;
  }

  /* ---------------- tiles ---------------- */

  function newTile(type, r, c) {
    const t = { id: uid++, type, r, c, x: 0, y: 0, tx: 0, ty: 0, scale: 1, alpha: 1, dying: false, dieT: 0, spawning: false, special: null };
    placeTile(t);
    t.x = t.tx; t.y = t.ty;
    return t;
  }

  function clearAll() {
    board = Array.from({ length: ROWS }, () => Array(COLS).fill(null));
    tiles = [];
    particles = [];
    effects = [];
  }

  function spawnInitial() {
    clearAll();
    // Create the 49 tiles once; only their types get re-rolled.
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const t = newTile(0, r, c);
        board[r][c] = t;
        tiles.push(t);
      }
    }
    // Fill types cell-by-cell, forbidding the type that would complete a
    // 3-in-a-row with the two previous cells (guarantees no initial matches).
    // Retry the whole fill until the board has at least one possible move.
    for (let attempt = 0; attempt < 200; attempt++) {
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          const forbidden = new Set();
          if (c >= 2 && board[r][c - 1].type === board[r][c - 2].type) forbidden.add(board[r][c - 1].type);
          if (r >= 2 && board[r - 1][c].type === board[r - 2][c].type) forbidden.add(board[r - 1][c].type);
          let type;
          do { type = randType(); } while (forbidden.has(type));
          board[r][c].type = type;
        }
      }
      if (hasPossibleMove()) return;
    }
  }

  /* ---------------- match logic ---------------- */

  function findMatches() {
    const out = new Set();
    for (let r = 0; r < ROWS; r++) {
      let start = 0;
      for (let c = 1; c <= COLS; c++) {
        const a = board[r][start];
        const b = c < COLS ? board[r][c] : null;
        const same = a && b && a.type === b.type;
        if (!same) {
          if (c - start >= MIN_MATCH) {
            for (let k = start; k < c; k++) if (board[r][k]) out.add(board[r][k]);
          }
          start = c;
        }
      }
    }
    for (let c = 0; c < COLS; c++) {
      let start = 0;
      for (let r = 1; r <= ROWS; r++) {
        const a = board[start][c];
        const b = r < ROWS ? board[r][c] : null;
        const same = a && b && a.type === b.type;
        if (!same) {
          if (r - start >= MIN_MATCH) {
            for (let k = start; k < r; k++) if (board[k][c]) out.add(board[k][c]);
          }
          start = r;
        }
      }
    }
    return out;
  }

  function findMatchRuns() {
    const runs = [];
    for (let r = 0; r < ROWS; r++) {
      let start = 0;
      for (let c = 1; c <= COLS; c++) {
        const a = c < COLS ? board[r][c] : null;
        const prev = board[r][start];
        const same = prev && a && prev.type === a.type;
        if (!same) {
          const len = c - start;
          if (len >= MIN_MATCH) {
            const tiles = [];
            for (let k = start; k < c; k++) if (board[r][k]) tiles.push(board[r][k]);
            if (tiles.length) runs.push({ tiles, orient: "H", len });
          }
          start = c;
        }
      }
    }
    for (let c = 0; c < COLS; c++) {
      let start = 0;
      for (let r = 1; r <= ROWS; r++) {
        const a = r < ROWS ? board[r][c] : null;
        const prev = board[start][c];
        const same = prev && a && prev.type === a.type;
        if (!same) {
          const len = r - start;
          if (len >= MIN_MATCH) {
            const tiles = [];
            for (let k = start; k < r; k++) if (board[k][c]) tiles.push(board[k][c]);
            if (tiles.length) runs.push({ tiles, orient: "V", len });
          }
          start = r;
        }
      }
    }
    return runs;
  }

  function typeGrid() {
    return board.map((row) => row.map((t) => (t ? t.type : -1)));
  }

  function hasRun(g) {
    for (let r = 0; r < ROWS; r++) {
      let run = 1;
      for (let c = 1; c <= COLS; c++) {
        const same = c < COLS && g[r][c] === g[r][c - 1] && g[r][c] !== -1;
        if (same) run++;
        else { if (run >= MIN_MATCH) return true; run = 1; }
      }
    }
    for (let c = 0; c < COLS; c++) {
      let run = 1;
      for (let r = 1; r <= ROWS; r++) {
        const same = r < ROWS && g[r][c] === g[r - 1][c] && g[r][c] !== -1;
        if (same) run++;
        else { if (run >= MIN_MATCH) return true; run = 1; }
      }
    }
    return false;
  }

  function findHint() {
    const g = typeGrid();
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (c + 1 < COLS) {
          [g[r][c], g[r][c + 1]] = [g[r][c + 1], g[r][c]];
          const ok = hasRun(g);
          [g[r][c], g[r][c + 1]] = [g[r][c + 1], g[r][c]];
          if (ok && board[r][c] && board[r][c + 1]) return { a: board[r][c], b: board[r][c + 1] };
        }
        if (r + 1 < ROWS) {
          [g[r][c], g[r + 1][c]] = [g[r + 1][c], g[r][c]];
          const ok = hasRun(g);
          [g[r][c], g[r + 1][c]] = [g[r + 1][c], g[r][c]];
          if (ok && board[r][c] && board[r + 1][c]) return { a: board[r][c], b: board[r + 1][c] };
        }
      }
    }
    return null;
  }

  function hasPossibleMove() {
    const g = typeGrid();
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (c + 1 < COLS) {
          [g[r][c], g[r][c + 1]] = [g[r][c + 1], g[r][c]];
          if (hasRun(g)) { [g[r][c], g[r][c + 1]] = [g[r][c + 1], g[r][c]]; return true; }
          [g[r][c], g[r][c + 1]] = [g[r][c + 1], g[r][c]];
        }
        if (r + 1 < ROWS) {
          [g[r][c], g[r + 1][c]] = [g[r + 1][c], g[r][c]];
          if (hasRun(g)) { [g[r][c], g[r + 1][c]] = [g[r + 1][c], g[r][c]]; return true; }
          [g[r][c], g[r + 1][c]] = [g[r + 1][c], g[r][c]];
        }
      }
    }
    return false;
  }

  async function reshuffle() {
    flashBanner("No moves — shuffling");
    const types = tiles.map((t) => t.type);
    for (let attempt = 0; attempt < 60; attempt++) {
      for (let i = types.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [types[i], types[j]] = [types[j], types[i]];
      }
      let i = 0;
      for (const t of tiles) t.type = types[i++];
      if (!findMatches().size && hasPossibleMove()) break;
    }
    for (const t of tiles) t.scale = 0.4;
    await wait(240);
  }

  /* ---------------- gameplay ---------------- */

  async function trySwap(a, b) {
    if (busy || ended || !a || !b) return;
    hintPair = null;
    idleTimer = 0;
    ensureAudio();
    playWhoosh();
    busy = true;
    selected = null;

    swapCells(a, b);
    placeTile(a); placeTile(b);
    await wait(165);

    const specialInvolved = !!(a.special || b.special);
    const hasMatch = findMatches().size > 0;

    if (!specialInvolved && !hasMatch) {
      swapCells(a, b);
      placeTile(a); placeTile(b);
      await wait(165);
      busy = false;
      return;
    }

    movesLeft--;
    updateHud();
    const activated = [];
    if (a.special) activated.push(a);
    if (b.special) activated.push(b);
    await resolve(1, { activated });
    if (!hasPossibleMove()) await reshuffle();

    busy = false;
    checkEnd();
  }

  function swapCells(a, b) {
    const ar = a.r, ac = a.c;
    board[a.r][a.c] = b;
    board[b.r][b.c] = a;
    a.r = b.r; a.c = b.c;
    b.r = ar; b.c = ac;
  }

  async function resolve(combo, opts = {}) {
    const matches = findMatches();
    const activatedIn = opts.activated || [];
    if (!matches.size && !activatedIn.length) return;

    // Expand the clear set, chaining any activated specials.
    const cleared = new Set(matches);
    const queue = [];
    for (const t of activatedIn) if (t && t.special) queue.push(t);
    for (const t of matches) if (t.special) queue.push(t);
    const processed = new Set();

    while (queue.length) {
      const sp = queue.shift();
      if (!sp || processed.has(sp)) continue;
      processed.add(sp);
      cleared.add(sp);

      const affected = [];
      if (sp.special === "H") {
        for (let c = 0; c < COLS; c++) if (board[sp.r][c]) affected.push(board[sp.r][c]);
        effects.push({ type: "line", orient: "H", r: sp.r, t0: performance.now(), dur: 420, color: GEMS[sp.type].a });
      } else if (sp.special === "V") {
        for (let r = 0; r < ROWS; r++) if (board[r][sp.c]) affected.push(board[r][sp.c]);
        effects.push({ type: "line", orient: "V", c: sp.c, t0: performance.now(), dur: 420, color: GEMS[sp.type].a });
      } else if (sp.special === "B") {
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            const rr = sp.r + dr, cc = sp.c + dc;
            if (inBounds(rr, cc) && board[rr][cc]) affected.push(board[rr][cc]);
          }
        }
        effects.push({ type: "bomb", x: sp.x, y: sp.y, t0: performance.now(), dur: 520 });
      }
      for (const t of affected) {
        cleared.add(t);
        if (t.special && !processed.has(t)) queue.push(t);
      }
    }

    // Promote 4/5-in-a-line matches into specials (one per run, prefer intersection).
    const runs = findMatchRuns();
    const runCount = new Map();
    for (const run of runs) for (const t of run.tiles) runCount.set(t, (runCount.get(t) || 0) + 1);
    const promoted = new Set();
    for (const run of [...runs].sort((a, b) => b.len - a.len)) {
      if (run.len < 4) continue;
      const candidate =
        run.tiles.find((t) => runCount.get(t) > 1 && !promoted.has(t) && !t.special) ||
        run.tiles.find((t, i) => i === Math.floor(run.tiles.length / 2) && !promoted.has(t) && !t.special) ||
        run.tiles.find((t) => !promoted.has(t) && !t.special);
      if (!candidate) continue;
      const special = runCount.get(candidate) > 1 || run.len >= 5 ? "B" : (run.orient === "H" ? "H" : "V");
      candidate.special = special;
      promoted.add(candidate);
      cleared.delete(candidate);
    }

    const gained = cleared.size * 60 * combo;
    score += gained;
    updateHud();
    playClearPops(cleared.size, combo);
    for (const t of cleared) {
      board[t.r][t.c] = null;
      t.dying = true;
      t.dieT = 0;
      burst(t);
    }
    if (combo > 1) flashBanner("Cascade x" + combo + "  +" + gained);

    await wait(200);
    tiles = tiles.filter((t) => !t.dying);

    // Gravity, then refill from above.
    for (let c = 0; c < COLS; c++) {
      let write = ROWS - 1;
      for (let r = ROWS - 1; r >= 0; r--) {
        const t = board[r][c];
        if (!t) continue;
        board[r][c] = null;
        board[write][c] = t;
        t.r = write;
        placeTile(t);
        write--;
      }
      for (let r = write, above = 0; r >= 0; r--, above++) {
        const t = newTile(randType(), r, c);
        t.x = t.tx;
        t.y = offY - cell * (0.8 + above);
        t.spawning = true;
        setTimeout(() => { t.spawning = false; }, 400);
        board[r][c] = t;
        tiles.push(t);
      }
    }

    await wait(320);
    if (findMatches().size) await resolve(combo + 1);
  }

  function checkEnd() {
    if (score > best) {
      best = score;
      try { localStorage.setItem("gc_best", String(best)); } catch (e) {}
      updateHud();
    }
    if (score >= TARGET) {
      playFanfare();
      ended = true;
      showPanel("Target reached!", "You cleared " + TARGET.toLocaleString() + " points with " + movesLeft + " move" + (movesLeft === 1 ? "" : "s") + " to spare.", [
        { label: "Final score", value: score.toLocaleString() },
        { label: "Moves left", value: movesLeft }
      ], "Play again", true);
    } else if (movesLeft <= 0) {
      ended = true;
      showPanel("Out of moves", "You finished " + (TARGET - score).toLocaleString() + " points short of the target. Try chasing cascades — they multiply your score.", [
        { label: "Score", value: score.toLocaleString() },
        { label: "Target", value: TARGET.toLocaleString() }
      ], "Try again", false);
    }
  }

  function showPanel(title, text, stats, btnText, win) {
    ovTitle.textContent = title;
    ovTitle.style.background = win
      ? "linear-gradient(120deg,#b8ffd6,#9ef0ff 70%)"
      : "linear-gradient(120deg,#ffc7d2,#ff8aa0 70%)";
    ovTitle.style.webkitBackgroundClip = "text";
    ovTitle.style.backgroundClip = "text";
    ovText.textContent = text;
    ovStats.innerHTML = "";
    for (const s of stats) {
      const d = document.createElement("div");
      d.innerHTML = "<b>" + s.value + "</b>" + s.label;
      ovStats.appendChild(d);
    }
    ovBtn.textContent = btnText;
    overlay.classList.remove("hidden");
  }

  function updateHud() {
    scoreEl.textContent = score.toLocaleString();
    movesEl.textContent = movesLeft;
    movesBox.classList.toggle("low", movesLeft <= 5);
    progressEl.style.width = Math.min(100, (score / TARGET) * 100) + "%";
    if (hintEl) hintEl.innerHTML = "Best: <b>" + best.toLocaleString() + "</b> · Drag or tap two neighbouring gems to swap. Line up <b>3+</b> to clear them.";
  }

  let bannerTimer = 0;
  function flashBanner(text) {
    banner.textContent = text;
    banner.classList.add("on");
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => banner.classList.remove("on"), 1100);
  }

  /* ---------------- particles ---------------- */

  function burst(t) {
    const g = GEMS[t.type];
    for (let i = 0; i < 9; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 40 + Math.random() * 150;
      particles.push({
        x: t.x, y: t.y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 30,
        life: 0.45 + Math.random() * 0.35,
        max: 0.8,
        r: 1.6 + Math.random() * 2.6,
        color: Math.random() < 0.5 ? g.a : g.b
      });
    }
  }

  /* ---------------- rendering ---------------- */

  function roundRect(c, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + rr, y);
    c.arcTo(x + w, y, x + w, y + h, rr);
    c.arcTo(x + w, y + h, x, y + h, rr);
    c.arcTo(x, y + h, x, y, rr);
    c.arcTo(x, y, x + w, y, rr);
    c.closePath();
  }


  function draw() {
    ctx.clearRect(0, 0, W, H);

    // board plate
    roundRect(ctx, offX - 7, offY - 7, boardPx + 14, boardPx + 14, 20);
    ctx.fillStyle = "rgba(255,255,255,0.045)";
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.07)";
    ctx.lineWidth = 1;
    ctx.stroke();

    // cells
    const pad = cell * 0.075;
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        roundRect(ctx, offX + c * cell + pad, offY + r * cell + pad, cell - pad * 2, cell - pad * 2, cell * 0.22);
        ctx.fillStyle = (r + c) % 2 ? "rgba(255,255,255,0.028)" : "rgba(255,255,255,0.05)";
        ctx.fill();
      }
    }

    // hint ring (pulses a legal move after idle)
    if (hintPair && !busy && !selected) {
      const pulse = 0.5 + Math.sin(performance.now() / 300) * 0.5;
      for (const t of [hintPair.a, hintPair.b]) {
        if (!t) continue;
        ctx.save();
        ctx.strokeStyle = "rgba(255,220,120," + (0.35 + pulse * 0.5) + ")";
        ctx.lineWidth = 2;
        ctx.shadowColor = "rgba(255,200,80,0.7)";
        ctx.shadowBlur = 12;
        roundRect(ctx, offX + t.c * cell + pad, offY + t.r * cell + pad, cell - pad * 2, cell - pad * 2, cell * 0.22);
        ctx.stroke();
        ctx.restore();
      }
    }

    // selection ring
    if (selected && !busy) {
      const t = selected;
      const pulse = 1 + Math.sin(performance.now() / 220) * 0.03;
      ctx.save();
      ctx.strokeStyle = "rgba(158,240,255,0.95)";
      ctx.lineWidth = 2.5;
      ctx.shadowColor = "rgba(126,224,255,0.9)";
      ctx.shadowBlur = 16;
      roundRect(ctx, offX + t.c * cell + pad, offY + t.r * cell + pad, cell - pad * 2, cell - pad * 2, cell * 0.22 * pulse);
      ctx.stroke();
      ctx.restore();
    }

    // tiles
    for (const t of tiles) {
      const size = cell * 0.94 * t.scale;
      if (size <= 1 || t.alpha <= 0.01) continue;
      const gem = GEMS[t.type];
      const img = iconEls[t.type];
      ctx.save();
      ctx.globalAlpha = t.alpha;

      // soft colour halo so each icon pops against the dark board
      const halo = ctx.createRadialGradient(t.x, t.y, size * 0.12, t.x, t.y, size * 0.6);
      halo.addColorStop(0, gem.b + "4d");
      halo.addColorStop(1, gem.b + "00");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(t.x, t.y, size * 0.6, 0, Math.PI * 2);
      ctx.fill();

      // contact shadow
      ctx.beginPath();
      ctx.ellipse(t.x, t.y + size * 0.40, size * 0.28, size * 0.09, 0, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(0,0,0,0.28)";
      ctx.fill();

      if (img.complete && img.naturalWidth) {
        ctx.drawImage(img, t.x - size / 2, t.y - size / 2, size, size);
      } else {
        // placeholder while the icon loads
        const fg = ctx.createLinearGradient(t.x, t.y - size / 2, t.x, t.y + size / 2);
        fg.addColorStop(0, gem.a);
        fg.addColorStop(1, gem.b);
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.arc(t.x, t.y, size * 0.42, 0, Math.PI * 2);
        ctx.fill();
      }

      // special-gem overlay
      if (t.special === "H" || t.special === "V") {
        ctx.strokeStyle = "rgba(255,255,255,0.9)";
        ctx.lineWidth = 2.2;
        ctx.shadowColor = "#ffffff";
        ctx.shadowBlur = 10;
        if (t.special === "H") {
          for (let i = -1; i <= 1; i++) {
            const yy = t.y + i * size * 0.22;
            ctx.beginPath();
            ctx.moveTo(t.x - size / 2, yy);
            ctx.lineTo(t.x + size / 2, yy);
            ctx.stroke();
          }
        } else {
          for (let i = -1; i <= 1; i++) {
            const xx = t.x + i * size * 0.22;
            ctx.beginPath();
            ctx.moveTo(xx, t.y - size / 2);
            ctx.lineTo(xx, t.y + size / 2);
            ctx.stroke();
          }
        }
        ctx.shadowBlur = 0;
      } else if (t.special === "B") {
        const gg = ctx.createRadialGradient(t.x, t.y, 0, t.x, t.y, size * 0.5);
        gg.addColorStop(0, "rgba(255,210,90,0.95)");
        gg.addColorStop(1, "rgba(255,90,40,0)");
        ctx.fillStyle = gg;
        ctx.beginPath();
        ctx.arc(t.x, t.y, size * 0.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#fff";
        ctx.beginPath();
        ctx.arc(t.x + size * 0.16, t.y - size * 0.34, size * 0.09, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // effects
    for (const e of effects) {
      const t = Math.min(1, (performance.now() - e.t0) / e.dur);
      ctx.save();
      ctx.globalAlpha = 1 - t;
      if (e.type === "line") {
        ctx.strokeStyle = e.color;
        ctx.lineWidth = 6;
        ctx.shadowColor = e.color;
        ctx.shadowBlur = 20;
        if (e.orient === "H") {
          const y = offY + e.r * cell + cell / 2;
          const x0 = offX, x1 = offX + boardPx;
          const sweep = x0 + (x1 - x0) * t;
          ctx.beginPath();
          ctx.moveTo(x0, y);
          ctx.lineTo(sweep, y);
          ctx.stroke();
        } else {
          const x = offX + e.c * cell + cell / 2;
          const y0 = offY, y1 = offY + boardPx;
          const sweep = y0 + (y1 - y0) * t;
          ctx.beginPath();
          ctx.moveTo(x, y0);
          ctx.lineTo(x, sweep);
          ctx.stroke();
        }
      } else if (e.type === "bomb") {
        const r = cell * (0.5 + t * 2.6);
        const gg = ctx.createRadialGradient(e.x, e.y, 0, e.x, e.y, r);
        gg.addColorStop(0, "rgba(255,220,120,0.9)");
        gg.addColorStop(0.5, "rgba(255,120,60,0.5)");
        gg.addColorStop(1, "rgba(255,60,60,0)");
        ctx.fillStyle = gg;
        ctx.beginPath();
        ctx.arc(e.x, e.y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // particles
    for (const p of particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.max);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function frame(now) {
    const dt = Math.min(0.05, (now - lastFrame) / 1000);
    lastFrame = now;
    if (started && !ended && !busy) {
      idleTimer += dt;
      if (idleTimer > 6 && !hintPair) hintPair = findHint();
    }

    const k = 1 - Math.exp(-dt * 17);
    for (const t of tiles) {
      t.x += (t.tx - t.x) * k;
      t.y += (t.ty - t.y) * k;
      if (t.scale < 1 && !t.dying) t.scale += (1 - t.scale) * Math.min(1, dt * 12);
      if (t.dying) {
        t.dieT += dt;
        const p = Math.min(1, t.dieT / 0.18);
        t.scale = 1 + p * 0.35;
        t.alpha = 1 - p;
      }
    }

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 260 * dt;
      p.vx *= 1 - dt * 1.6;
      p.life -= dt;
      if (p.life <= 0) particles.splice(i, 1);
    }
    for (let i = effects.length - 1; i >= 0; i--) {
      if ((performance.now() - effects[i].t0) / effects[i].dur >= 1) effects.splice(i, 1);
    }

    draw();
    requestAnimationFrame(frame);
  }

  /* ---------------- input ---------------- */

  function cellAt(ev) {
    const rect = canvas.getBoundingClientRect();
    const x = ev.clientX - rect.left;
    const y = ev.clientY - rect.top;
    const c = Math.floor((x - offX) / cell);
    const r = Math.floor((y - offY) / cell);
    return inBounds(r, c) ? { r, c } : null;
  }

  let pointer = null;

  canvas.addEventListener("pointerdown", (ev) => {
    ensureAudio();
    hintPair = null;
    idleTimer = 0;
    if (!started || ended || busy) return;
    canvas.setPointerCapture?.(ev.pointerId);
    const cellPos = cellAt(ev);
    if (!cellPos) return;
    pointer = { r: cellPos.r, c: cellPos.c, sx: ev.clientX, sy: ev.clientY, done: false };

    const a = board[cellPos.r][cellPos.c];
    if (selected) {
      const dr = Math.abs(selected.r - cellPos.r);
      const dc = Math.abs(selected.c - cellPos.c);
      if (dr + dc === 1) {
        pointer.done = true;
        trySwap(selected, board[cellPos.r][cellPos.c]);
        return;
      }
      if (dr + dc === 0) {
        pointer.done = true;
        selected = null;
        return;
      }
    }
    selected = a || null;
  });

  canvas.addEventListener("pointermove", (ev) => {
    if (!pointer || pointer.done || busy || ended) return;
    const dx = ev.clientX - pointer.sx;
    const dy = ev.clientY - pointer.sy;
    if (Math.hypot(dx, dy) < Math.min(22, cell * 0.4)) return;
    pointer.done = true;

    let dr = 0, dc = 0;
    if (Math.abs(dx) > Math.abs(dy)) dc = dx > 0 ? 1 : -1;
    else dr = dy > 0 ? 1 : -1;

    const nr = pointer.r + dr, nc = pointer.c + dc;
    if (!inBounds(nr, nc)) return;
    const a = board[pointer.r][pointer.c];
    const b = board[nr][nc];
    selected = null;
    if (a && b) trySwap(a, b);
  });

  const release = () => { pointer = null; };
  canvas.addEventListener("pointerup", release);
  canvas.addEventListener("pointercancel", release);

  /* ---------------- flow ---------------- */

  function start() {
    score = 0;
    movesLeft = MOVES_START;
    selected = null;
    busy = false;
    ended = false;
    started = true;
    particles = [];
    hintPair = null;
    idleTimer = 0;
    ovStats.innerHTML = "";
    overlay.classList.add("hidden");
    updateHud();
    layout();
    spawnInitial();
    updateHud();
    flashBanner("Match 3 or more!");
  }

  ovBtn.addEventListener("click", () => { ensureAudio(); start(); });
  restartBtn.addEventListener("click", () => {
    if (busy) return;
    ensureAudio();
    start();
  });
  muteBtn.addEventListener("click", () => {
    ensureAudio();
    setMuted(!muted);
  });

  window.addEventListener("resize", () => { if (started) layout(); });
  if (window.ResizeObserver) new ResizeObserver(() => { if (started) layout(); }).observe(wrap);

  layout();
  requestAnimationFrame(frame);
})();

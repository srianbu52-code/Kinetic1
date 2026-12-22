(() => {
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  // UI elements
  const scoreVal = document.getElementById("scoreVal");
  const bestVal = document.getElementById("bestVal");
  const comboVal = document.getElementById("comboVal");
  const muteBtn = document.getElementById("muteBtn");
  const controlsBar = document.getElementById("controlsBar");
  const throttleBtn = document.getElementById("throttleBtn");
  const stabilizeBtn = document.getElementById("stabilizeBtn");
  const shiftBtn = document.getElementById("shiftBtn");
  const startOverlay = document.getElementById("startOverlay");
  const howToPlayOverlay = document.getElementById("howToPlayOverlay");
  const levelSelectOverlay = document.getElementById("levelSelectOverlay");
  const levelCompleteOverlay = document.getElementById("levelCompleteOverlay");
  const gameOverOverlay = document.getElementById("gameOverOverlay");
  const startBtn = document.getElementById("startBtn");
  const openHowToPlayBtn = document.getElementById("openHowToPlayBtn");
  const closeHowToPlayBtn = document.getElementById("closeHowToPlayBtn");
  const openLevelSelectBtn = document.getElementById("openLevelSelectBtn");
  const closeLevelSelectBtn = document.getElementById("closeLevelSelectBtn");
  const lcLevelSelectBtn = document.getElementById("lcLevelSelectBtn");
  const goLevelSelectBtn = document.getElementById("goLevelSelectBtn");
  const nextLevelBtn = document.getElementById("nextLevelBtn");
  const retryBtn = document.getElementById("retryBtn");
  const lcScore = document.getElementById("lcScore");
  const lcObjectives = document.getElementById("lcObjectives");
  const lcPerfects = document.getElementById("lcPerfects");
  const finalScore = document.getElementById("finalScore");
  const finalBest = document.getElementById("finalBest");
  const finalSpeed = document.getElementById("finalSpeed");
  const finalPerfects = document.getElementById("finalPerfects");

  // Constants
  const MAX_RPM = 9000;
  const REDLINE_RPM = 7600;
  const START_ANGLE = Math.PI * 0.78;
  const END_ANGLE = Math.PI * 2.22;
  const ANGLE_SPAN = END_ANGLE - START_ANGLE;
  const BEST_KEY = "kinetic_tach_best_v1";
  const UNLOCK_KEY = "kinetic_tach_unlocked_v1";
  let unlockedLevel = Math.max(1, Math.min(5, Number(localStorage.getItem(UNLOCK_KEY) || 1)));

  // State
  let width = 0;
  let height = 0;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);

  let mode = "menu"; // menu | playing | gameover
  let rpm = 800;
  let prevRpm = 800;
  let rpmDelta = 0;
  let needleRpm = 800;
  let needleTrail = [];
  let gear = 1;
  let speedKmh = 0;
  let topSpeed = 0;
  let heat = 0; // 0..100
  let score = 0;
  let best = Number(localStorage.getItem(BEST_KEY) || 0);
  let combo = 1;
  let perfects = 0;
  let throttling = false;
  let stabilizing = false;

  // Target shift zone (in RPM)
  let zoneStart = 5800;
  let zoneEnd = 7000;

  // Effects
  let shake = 0;
  let flashAlpha = 0;
  let flashColor = "#22f59b";
  let feedbackText = "";
  let feedbackColor = "#22f59b";
  let feedbackLife = 0;
  let particles = [];
  let speedLines = [];
  let gears = [];
  let windStreaks = [];
  let windForce = 0;       // current RPM/s push (+ tailwind, - headwind)
  let windTarget = 0;      // target RPM/s
  let windTimer = 4.5;     // seconds until next gust/lull change
  let windLabel = "CALM LULL";
  const GRAVITY_DIRS = [
    { name: "DOWN", symbol: "↓", gx: 0, gy: 1, rpmBias: -140 },
    { name: "LEFT", symbol: "←", gx: -1, gy: 0, rpmBias: -180 },
    { name: "UP", symbol: "↑", gx: 0, gy: -1, rpmBias: 240 },
    { name: "RIGHT", symbol: "→", gx: 1, gy: 0, rpmBias: 160 },
  ];
  let gravityIndex = 0;
  let actionCount = 0;
  const ACTIONS_PER_ROTATION = 5;
  let level = 1;
  let tutorialSteps = { accel: false, shift: false, stabilize: false };
  let level2Steps = { perfects5: false, gravityFlip: false, speed220: false };
  let level2PerfectStart = 0;
  let level2GravityFlipped = false;
  let level3Steps = { perfects6: false, grav2: false, speed260: false };
  let level3PerfectStart = 0;
  let level3GravCount = 0;
  let level4Steps = { perfects8: false, grav3: false, speed300: false };
  let level4PerfectStart = 0;
  let level4GravCount = 0;
  let level5Steps = { perfects10: false, grav4: false, speed360: false };
  let level5PerfectStart = 0;
  let level5GravCount = 0;
  let stabilizeHoldTime = 0;
  let crankAngle = 0;
  let shiftCooldown = 0;

  // Audio
  let audioCtx = null;
  let engineOsc = null;
  let engineGain = null;
  let muted = false;

  bestVal.textContent = best.toLocaleString();

  function resize() {
    width = window.innerWidth;
    height = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener("resize", resize);
  resize();

  function initSpeedLines() {
    speedLines = [];
    for (let i = 0; i < 42; i++) {
      speedLines.push({
        angle: Math.random() * Math.PI * 2,
        dist: 0.35 + Math.random() * 0.9,
        len: 0.08 + Math.random() * 0.16,
        alpha: 0.12 + Math.random() * 0.35,
      });
    }
    windStreaks = [];
    for (let i = 0; i < 24; i++) {
      windStreaks.push({
        x: Math.random(),
        y: Math.random(),
        len: 40 + Math.random() * 90,
        speed: 0.6 + Math.random() * 0.8,
        alpha: 0.08 + Math.random() * 0.2,
      });
    }
  }
  initSpeedLines();

  function initGears() {
    gears = [
      // Normalized x, y (0..1), radius factor, teeth, speed, direction, alpha, spokes
      { nx: 0.12, ny: 0.18, r: 0.17, teeth: 14, speed: 0.18, dir: 1, alpha: 0.24, spokes: 6, angle: 0.2 },
      { nx: 0.26, ny: 0.31, r: 0.095, teeth: 10, speed: 0.32, dir: -1, alpha: 0.2, spokes: 5, angle: 0.8 },
      { nx: 0.88, ny: 0.22, r: 0.19, teeth: 16, speed: 0.15, dir: -1, alpha: 0.22, spokes: 6, angle: 0.4 },
      { nx: 0.77, ny: 0.41, r: 0.11, teeth: 11, speed: 0.28, dir: 1, alpha: 0.18, spokes: 4, angle: 1.1 },
      { nx: 0.14, ny: 0.82, r: 0.21, teeth: 18, speed: 0.13, dir: -1, alpha: 0.25, spokes: 6, angle: 0.0 },
      { nx: 0.31, ny: 0.74, r: 0.09, teeth: 9, speed: 0.36, dir: 1, alpha: 0.19, spokes: 5, angle: 0.5 },
      { nx: 0.86, ny: 0.8, r: 0.18, teeth: 15, speed: 0.17, dir: 1, alpha: 0.24, spokes: 5, angle: 0.7 },
      { nx: 0.7, ny: 0.84, r: 0.085, teeth: 10, speed: 0.31, dir: -1, alpha: 0.17, spokes: 4, angle: 0.3 },
    ];
  }
  initGears();

  function drawGear(g, baseDim) {
    const x = g.nx * width;
    const y = g.ny * height;
    const outerR = g.r * baseDim;
    const innerR = outerR * 0.84;
    const holeR = outerR * 0.26;
    const step = (Math.PI * 2) / g.teeth;

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(g.angle);
    ctx.globalAlpha = g.alpha;

    // Metallic brass/gold gradient
    const grad = ctx.createRadialGradient(
      -outerR * 0.25, -outerR * 0.25, outerR * 0.08,
      0, 0, outerR
    );
    grad.addColorStop(0, "#ffe484");
    grad.addColorStop(0.45, "#c9962f");
    grad.addColorStop(0.8, "#7d5414");
    grad.addColorStop(1, "#3d2608");

    // Gear teeth silhouette
    ctx.beginPath();
    for (let i = 0; i < g.teeth; i++) {
      const a0 = i * step;
      const a1 = a0 + step * 0.18;
      const a2 = a0 + step * 0.34;
      const a3 = a0 + step * 0.66;
      const a4 = a0 + step * 0.82;
      if (i === 0) {
        ctx.moveTo(Math.cos(a0) * innerR, Math.sin(a0) * innerR);
      } else {
        ctx.lineTo(Math.cos(a0) * innerR, Math.sin(a0) * innerR);
      }
      ctx.lineTo(Math.cos(a1) * outerR, Math.sin(a1) * outerR);
      ctx.lineTo(Math.cos(a2) * outerR, Math.sin(a2) * outerR);
      ctx.lineTo(Math.cos(a3) * innerR, Math.sin(a3) * innerR);
      ctx.lineTo(Math.cos(a4) * innerR, Math.sin(a4) * innerR);
    }
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "rgba(255, 224, 130, 0.55)";
    ctx.stroke();

    // Inner recessed ring
    ctx.beginPath();
    ctx.arc(0, 0, innerR * 0.78, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(8, 10, 18, 0.82)";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "rgba(218, 170, 62, 0.6)";
    ctx.stroke();

    // Spokes
    ctx.strokeStyle = grad;
    ctx.lineWidth = Math.max(4, outerR * 0.11);
    for (let s = 0; s < g.spokes; s++) {
      const sa = (s / g.spokes) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(sa) * holeR * 0.9, Math.sin(sa) * holeR * 0.9);
      ctx.lineTo(Math.cos(sa) * innerR * 0.8, Math.sin(sa) * innerR * 0.8);
      ctx.stroke();
    }

    // Center hub + rivets
    ctx.beginPath();
    ctx.arc(0, 0, holeR, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "rgba(255, 228, 132, 0.7)";
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, holeR * 0.42, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(8, 10, 18, 0.9)";
    ctx.fill();

    // Rim rivets
    ctx.fillStyle = "#ffe484";
    for (let r = 0; r < g.spokes; r++) {
      const ra = (r / g.spokes) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(Math.cos(ra) * innerR * 0.89, Math.sin(ra) * innerR * 0.89, Math.max(1.5, outerR * 0.025), 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  // Web Audio setup
  function ensureAudio() {
    if (audioCtx) return;
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    audioCtx = new AudioContextClass();

    engineOsc = audioCtx.createOscillator();
    engineGain = audioCtx.createGain();
    engineOsc.type = "sawtooth";
    engineOsc.frequency.value = 55;
    engineGain.gain.value = 0;

    const filter = audioCtx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 420;

    engineOsc.connect(filter);
    filter.connect(engineGain);
    engineGain.connect(audioCtx.destination);
    engineOsc.start();
  }

  function playTone(freq, duration, type = "sine", vol = 0.08, slideTo = null) {
    if (muted || !audioCtx) return;
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo !== null) {
      osc.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
    }
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(g);
    g.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  function playMechanicalClank() {
    if (muted || !audioCtx) return;
    // Crisp metallic gear engagement thump + high latch click
    playTone(135, 0.09, "square", 0.07, 58);
    playTone(980, 0.045, "triangle", 0.045, 420);
  }

  function playSteamHiss() {
    if (muted || !audioCtx) return;
    const now = audioCtx.currentTime;
    const bufferSize = Math.floor(audioCtx.sampleRate * 0.14);
    const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
    }
    const noise = audioCtx.createBufferSource();
    noise.buffer = buffer;

    const filter = audioCtx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 1800;
    filter.Q.value = 1.2;

    const g = audioCtx.createGain();
    g.gain.setValueAtTime(0.04, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    noise.connect(filter);
    filter.connect(g);
    g.connect(audioCtx.destination);
    noise.start(now);
  }

  function updateEngineAudio(dt) {
    if (!audioCtx || !engineOsc || !engineGain) return;
    if (muted || mode !== "playing") {
      engineGain.gain.setTargetAtTime(0, audioCtx.currentTime, 0.06);
      return;
    }
    const targetFreq = 48 + (rpm / MAX_RPM) * 190 + (gear - 1) * 10;
    const targetGain = throttling ? 0.045 : 0.018;
    engineOsc.frequency.setTargetAtTime(targetFreq, audioCtx.currentTime, 0.04);
    engineGain.gain.setTargetAtTime(targetGain, audioCtx.currentTime, dt > 0 ? 0.05 : 0.05);
  }

  function randomizeZone() {
    // Zone narrows slightly as gear & level rise
    const levelTighten = level >= 2 ? 120 : 0;
    const widthRpm = Math.max(540, 1250 - (gear - 1) * 65 - levelTighten);
    const minStart = 5000;
    const maxStart = (level >= 2 ? 7100 : REDLINE_RPM) - widthRpm - 180;
    zoneStart = minStart + Math.random() * Math.max(200, maxStart - minStart);
    zoneEnd = zoneStart + widthRpm;
  }

  function spawnBurst(cx, cy, radius, angle, color, count = 18) {
    const px = cx + Math.cos(angle) * radius;
    const py = cy + Math.sin(angle) * radius;
    for (let i = 0; i < count; i++) {
      const a = angle + (Math.random() - 0.5) * 1.6;
      const spd = 120 + Math.random() * 280;
      particles.push({
        x: px,
        y: py,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        life: 0.35 + Math.random() * 0.35,
        maxLife: 0.7,
        size: 2 + Math.random() * 3.5,
        color,
      });
    }
  }

  function showFeedback(text, color) {
    feedbackText = text;
    feedbackColor = color;
    feedbackLife = 0.85;
  }

  function startGame(targetLevel = 1) {
    ensureAudio();
    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume();
    }
    mode = "playing";
    rpm = 950;
    needleRpm = 950;
    needleTrail = [];
    gear = 1;
    speedKmh = 18;
    topSpeed = 18;
    heat = 0;
    score = 0;
    combo = 1;
    perfects = 0;
    actionCount = 0;
    gravityIndex = 0;
    level = targetLevel;
    tutorialSteps = { accel: false, shift: false, stabilize: false };
    level2Steps = { perfects5: false, gravityFlip: false, speed220: false };
    level2PerfectStart = 0;
    level2GravityFlipped = false;
    stabilizeHoldTime = 0;
    throttling = false;
    stabilizing = false;
    shiftCooldown = 0;
    particles = [];
    shake = 0;
    flashAlpha = 0;
    feedbackLife = 0;
    randomizeZone();
    syncHud();

    startOverlay.classList.add("hidden");
    levelSelectOverlay.classList.add("hidden");
    levelCompleteOverlay.classList.add("hidden");
    gameOverOverlay.classList.add("hidden");
    controlsBar.classList.remove("hidden");
    playTone(220, 0.18, "triangle", 0.08, 440);
  }

  function refreshLevelCards() {
    document.querySelectorAll(".level-card").forEach((card) => {
      const lv = Number(card.getAttribute("data-level") || 1);
      const isLocked = lv > unlockedLevel;
      card.classList.toggle("locked", isLocked);
      card.disabled = isLocked;
      const statusEl = card.querySelector(".level-status");
      if (statusEl) {
        statusEl.textContent = isLocked ? "🔒 LOCKED" : lv < unlockedLevel ? "CLEARED" : "PLAY";
      }
    });
  }

  function unlockNextLevel(completedLevel) {
    const next = Math.min(5, completedLevel + 1);
    if (next > unlockedLevel) {
      unlockedLevel = next;
      localStorage.setItem(UNLOCK_KEY, String(unlockedLevel));
    }
    refreshLevelCards();
  }

  function openLevelSelect() {
    mode = "menu";
    throttling = false;
    stabilizing = false;
    controlsBar.classList.add("hidden");
    startOverlay.classList.add("hidden");
    levelCompleteOverlay.classList.add("hidden");
    gameOverOverlay.classList.add("hidden");
    refreshLevelCards();
    levelSelectOverlay.classList.remove("hidden");
  }

  function endGame(reason = "OVER-REV") {
    mode = "gameover";
    throttling = false;
    throttleBtn.classList.remove("active");
    controlsBar.classList.add("hidden");

    if (score > best) {
      best = score;
      localStorage.setItem(BEST_KEY, String(best));
    }

    document.getElementById("endTitle").textContent = reason;
    finalScore.textContent = score.toLocaleString();
    finalBest.textContent = best.toLocaleString();
    finalSpeed.textContent = `${Math.round(topSpeed)} KM/H`;
    finalPerfects.textContent = String(perfects);
    syncHud();

    shake = 18;
    flashColor = "#ff385c";
    flashAlpha = 0.45;
    playTone(160, 0.45, "sawtooth", 0.12, 42);

    gameOverOverlay.classList.remove("hidden");
  }

  function checkTutorialComplete() {
    if (level !== 1) return;
    if (tutorialSteps.accel && tutorialSteps.shift && tutorialSteps.stabilize) {
      unlockNextLevel(1);
      level = 2;
      score += 500;
      if (score > best) {
        best = score;
        localStorage.setItem(BEST_KEY, String(best));
      }
      mode = "levelcomplete";
      throttling = false;
      stabilizing = false;
      throttleBtn.classList.remove("active");
      stabilizeBtn.classList.remove("active");
      controlsBar.classList.add("hidden");

      flashColor = "#22f59b";
      flashAlpha = 0.3;
      showFeedback("LEVEL 1 COMPLETE! +500", "#22f59b");
      playTone(587.33, 0.24, "triangle", 0.12, 880);
      syncHud();

      levelCompleteOverlay.querySelector(".badge").textContent = "TUTORIAL CLEARED";
      levelCompleteOverlay.querySelector("h2").innerHTML = "LEVEL 1<br />COMPLETE";
      nextLevelBtn.textContent = "CONTINUE TO LEVEL 2";
      lcScore.textContent = score.toLocaleString();
      lcObjectives.textContent = "3 / 3";
      lcPerfects.textContent = String(perfects);
      levelCompleteOverlay.classList.remove("hidden");
    }
  }

  function continueToNextLevel() {
    levelCompleteOverlay.classList.add("hidden");
    controlsBar.classList.remove("hidden");
    mode = "playing";
    heat = Math.max(0, heat * 0.4);
    if (level === 2) {
      level2PerfectStart = perfects;
      level2GravityFlipped = false;
      level2Steps = { perfects5: false, gravityFlip: false, speed220: false };
      showFeedback("LEVEL 2 · HIGH PRESSURE", "#ffb703");
    } else if (level === 3) {
      level3PerfectStart = perfects;
      level3GravCount = 0;
      level3Steps = { perfects6: false, grav2: false, speed260: false };
      showFeedback("LEVEL 3 · STORM FRONT", "#00e5ff");
    } else if (level === 4) {
      level4PerfectStart = perfects;
      level4GravCount = 0;
      level4Steps = { perfects8: false, grav3: false, speed300: false };
      showFeedback("LEVEL 4 · GRAVITY WELL", "#a855f7");
    } else if (level === 5) {
      level5PerfectStart = perfects;
      level5GravCount = 0;
      level5Steps = { perfects10: false, grav4: false, speed360: false };
      showFeedback("LEVEL 5 · FINAL OVERDRIVE", "#ff385c");
    } else {
      showFeedback(`LEVEL ${level} · OVERDRIVE`, "#a855f7");
    }
    playTone(440, 0.16, "triangle", 0.09, 660);
  }

  function checkLevel5Complete() {
    if (level !== 5) return;
    if (level5Steps.perfects10 && level5Steps.grav4 && level5Steps.speed360) {
      score += 5000;
      if (score > best) {
        best = score;
        localStorage.setItem(BEST_KEY, String(best));
      }
      mode = "levelcomplete";
      throttling = false;
      stabilizing = false;
      throttleBtn.classList.remove("active");
      stabilizeBtn.classList.remove("active");
      controlsBar.classList.add("hidden");

      flashColor = "#22f59b";
      flashAlpha = 0.38;
      showFeedback("OVERDRIVE MASTERED! +5000", "#22f59b");
      playTone(783.99, 0.3, "triangle", 0.14, 1318.5);
      syncHud();

      levelCompleteOverlay.querySelector(".badge").textContent = "GRAND VICTORY";
      levelCompleteOverlay.querySelector("h2").innerHTML = "OVERDRIVE<br />MASTERED";
      nextLevelBtn.textContent = "PLAY AGAIN (LEVEL 5)";
      lcScore.textContent = score.toLocaleString();
      lcObjectives.textContent = "3 / 3";
      lcPerfects.textContent = String(perfects);
      levelCompleteOverlay.classList.remove("hidden");
    }
  }

  function checkLevel4Complete() {
    if (level !== 4) return;
    if (level4Steps.perfects8 && level4Steps.grav3 && level4Steps.speed300) {
      unlockNextLevel(4);
      level = 5;
      score += 2500;
      if (score > best) {
        best = score;
        localStorage.setItem(BEST_KEY, String(best));
      }
      mode = "levelcomplete";
      throttling = false;
      stabilizing = false;
      throttleBtn.classList.remove("active");
      stabilizeBtn.classList.remove("active");
      controlsBar.classList.add("hidden");

      flashColor = "#a855f7";
      flashAlpha = 0.32;
      showFeedback("LEVEL 4 COMPLETE! +2500", "#a855f7");
      playTone(739.99, 0.24, "triangle", 0.12, 1108.73);
      syncHud();

      levelCompleteOverlay.querySelector(".badge").textContent = "WELL CONQUERED";
      levelCompleteOverlay.querySelector("h2").innerHTML = "LEVEL 4<br />COMPLETE";
      nextLevelBtn.textContent = "ENTER LEVEL 5: OVERDRIVE";
      lcScore.textContent = score.toLocaleString();
      lcObjectives.textContent = "3 / 3";
      lcPerfects.textContent = String(perfects);
      levelCompleteOverlay.classList.remove("hidden");
    }
  }

  function checkLevel3Complete() {
    if (level !== 3) return;
    if (level3Steps.perfects6 && level3Steps.grav2 && level3Steps.speed260) {
      unlockNextLevel(3);
      level = 4;
      score += 1800;
      if (score > best) {
        best = score;
        localStorage.setItem(BEST_KEY, String(best));
      }
      mode = "levelcomplete";
      throttling = false;
      stabilizing = false;
      throttleBtn.classList.remove("active");
      stabilizeBtn.classList.remove("active");
      controlsBar.classList.add("hidden");

      flashColor = "#00e5ff";
      flashAlpha = 0.3;
      showFeedback("LEVEL 3 COMPLETE! +1800", "#00e5ff");
      playTone(698.46, 0.24, "triangle", 0.12, 1046.5);
      syncHud();

      levelCompleteOverlay.querySelector(".badge").textContent = "STORM CLEARED";
      levelCompleteOverlay.querySelector("h2").innerHTML = "LEVEL 3<br />COMPLETE";
      nextLevelBtn.textContent = "CONTINUE TO LEVEL 4";
      lcScore.textContent = score.toLocaleString();
      lcObjectives.textContent = "3 / 3";
      lcPerfects.textContent = String(perfects);
      levelCompleteOverlay.classList.remove("hidden");
    }
  }

  function checkLevel2Complete() {
    if (level !== 2) return;
    if (level2Steps.perfects5 && level2Steps.gravityFlip && level2Steps.speed220) {
      unlockNextLevel(2);
      level = 3;
      score += 1200;
      if (score > best) {
        best = score;
        localStorage.setItem(BEST_KEY, String(best));
      }
      mode = "levelcomplete";
      throttling = false;
      stabilizing = false;
      throttleBtn.classList.remove("active");
      stabilizeBtn.classList.remove("active");
      controlsBar.classList.add("hidden");

      flashColor = "#ffb703";
      flashAlpha = 0.3;
      showFeedback("LEVEL 2 COMPLETE! +1200", "#ffb703");
      playTone(659.25, 0.24, "triangle", 0.12, 987.77);
      syncHud();

      levelCompleteOverlay.querySelector(".badge").textContent = "STAGE CLEARED";
      levelCompleteOverlay.querySelector("h2").innerHTML = "LEVEL 2<br />COMPLETE";
      nextLevelBtn.textContent = "ENTER ENDLESS OVERDRIVE";
      lcScore.textContent = score.toLocaleString();
      lcObjectives.textContent = "3 / 3";
      lcPerfects.textContent = String(perfects);
      levelCompleteOverlay.classList.remove("hidden");
    }
  }

  function recordValidAction() {
    if (level === 1 && !tutorialSteps.shift) {
      tutorialSteps.shift = true;
      checkTutorialComplete();
    }
    actionCount++;
    const reqActions = level >= 5 ? 2 : level >= 4 ? 3 : ACTIONS_PER_ROTATION;
    if (actionCount % reqActions === 0) {
      gravityIndex = (gravityIndex + 1) % GRAVITY_DIRS.length;
      const gDir = GRAVITY_DIRS[gravityIndex];
      flashColor = "#ffb703";
      flashAlpha = 0.16;
      showFeedback(`GRAVITY ↻ ${gDir.symbol} ${gDir.name}`, "#ffb703");
      playTone(300, 0.16, "sine", 0.06, 460);
      if (level === 2 && !level2Steps.gravityFlip) {
        level2GravityFlipped = true;
        level2Steps.gravityFlip = true;
        checkLevel2Complete();
      }
      if (level === 3 && !level3Steps.grav2) {
        level3GravCount++;
        if (level3GravCount >= 2) {
          level3Steps.grav2 = true;
          checkLevel3Complete();
        }
      }
      if (level === 4 && !level4Steps.grav3) {
        level4GravCount++;
        if (level4GravCount >= 3) {
          level4Steps.grav3 = true;
          checkLevel4Complete();
        }
      }
      if (level === 5 && !level5Steps.grav4) {
        level5GravCount++;
        if (level5GravCount >= 4) {
          level5Steps.grav4 = true;
          checkLevel5Complete();
        }
      }
    }
    if (level === 2 && !level2Steps.perfects5 && (perfects - level2PerfectStart) >= 5) {
      level2Steps.perfects5 = true;
      checkLevel2Complete();
    }
    if (level === 3 && !level3Steps.perfects6 && (perfects - level3PerfectStart) >= 6) {
      level3Steps.perfects6 = true;
      checkLevel3Complete();
    }
    if (level === 4 && !level4Steps.perfects8 && (perfects - level4PerfectStart) >= 8) {
      level4Steps.perfects8 = true;
      checkLevel4Complete();
    }
    if (level === 5 && !level5Steps.perfects10 && (perfects - level5PerfectStart) >= 10) {
      level5Steps.perfects10 = true;
      checkLevel5Complete();
    }
  }

  function triggerShift() {
    if (mode !== "playing" || shiftCooldown > 0) return;
    shiftCooldown = 0.22;

    const cx = width * 0.5;
    const cy = height * 0.5;
    const radius = Math.min(width, height) * 0.34;
    const needleAngle = rpmToAngle(rpm);

    const inPerfect = rpm >= zoneStart && rpm <= zoneEnd;
    const nearMargin = level >= 2 ? 380 : 420;
    const scoreMult = level >= 2 ? 1.25 : 1;
    const inGood =
      (rpm >= zoneStart - nearMargin && rpm < zoneStart) ||
      (rpm > zoneEnd && rpm <= zoneEnd + nearMargin);

    if (inPerfect) {
      perfects++;
      combo = Math.min(12, combo + 1);
      const pts = Math.round((150 * combo + gear * 40) * scoreMult);
      score += pts;
      heat = Math.max(0, heat - 22);
      gear++;
      speedKmh += 32 + combo * 2.5;
      rpm = Math.max(1400, rpm * 0.44);
      shake = 7;
      flashColor = "#22f59b";
      flashAlpha = 0.22;
      showFeedback(`PERFECT +${pts}`, "#22f59b");
      spawnBurst(cx, cy, radius * 0.88, needleAngle, "#22f59b", 26);
      playTone(523.25, 0.14, "triangle", 0.1, 880);
      playMechanicalClank();
      randomizeZone();
      recordValidAction();
    } else if (inGood) {
      const pts = Math.round(70 * combo);
      score += pts;
      heat = Math.max(0, heat - 8);
      gear++;
      speedKmh += 20;
      rpm = Math.max(1200, rpm * 0.48);
      shake = 4;
      flashColor = "#ffb703";
      flashAlpha = 0.14;
      showFeedback(`GOOD +${pts}`, "#ffb703");
      spawnBurst(cx, cy, radius * 0.88, needleAngle, "#ffb703", 14);
      playTone(392, 0.12, "triangle", 0.08, 520);
      playMechanicalClank();
      randomizeZone();
      recordValidAction();
    } else {
      combo = 1;
      heat = Math.min(100, heat + 16);
      rpm = Math.max(900, rpm * 0.55);
      shake = 10;
      flashColor = "#ff385c";
      flashAlpha = 0.24;
      showFeedback(rpm < zoneStart ? "EARLY SHIFT" : "LATE SHIFT", "#ff385c");
      spawnBurst(cx, cy, radius * 0.88, needleAngle, "#ff385c", 16);
      playTone(170, 0.2, "sawtooth", 0.09, 100);
      if (heat >= 100) {
        endGame("OVER-REV");
      }
    }

    if (speedKmh > topSpeed) topSpeed = speedKmh;
    if (score > best) {
      best = score;
      localStorage.setItem(BEST_KEY, String(best));
    }
    syncHud();
  }

  function syncHud() {
    scoreVal.textContent = score.toLocaleString();
    bestVal.textContent = best.toLocaleString();
    comboVal.textContent = `x${combo}`;
  }

  function rpmToAngle(r) {
    const t = Math.max(0, Math.min(1, r / MAX_RPM));
    return START_ANGLE + t * ANGLE_SPAN;
  }

  // Controls
  function setThrottle(active) {
    throttling = active;
    throttleBtn.classList.toggle("active", active);
  }

  function setStabilize(active) {
    if (active && !stabilizing && mode === "playing") {
      playSteamHiss();
    }
    stabilizing = active;
    stabilizeBtn.classList.toggle("active", active);
  }

  window.addEventListener("keydown", (e) => {
    if (e.code === "Space" || e.code === "ArrowUp" || e.code === "KeyW") {
      e.preventDefault();
      if (mode === "menu" || mode === "gameover") {
        startGame();
      } else {
        setThrottle(true);
      }
    } else if (e.code === "KeyS" || e.code === "ArrowDown" || e.code === "KeyB") {
      e.preventDefault();
      if (mode === "playing") setStabilize(true);
    } else if (
      e.code === "ShiftLeft" ||
      e.code === "ShiftRight" ||
      e.code === "Enter" ||
      e.code === "ArrowRight" ||
      e.code === "KeyE"
    ) {
      e.preventDefault();
      if (mode === "playing") triggerShift();
    }
  });

  window.addEventListener("keyup", (e) => {
    if (e.code === "Space" || e.code === "ArrowUp" || e.code === "KeyW") {
      setThrottle(false);
    } else if (e.code === "KeyS" || e.code === "ArrowDown" || e.code === "KeyB") {
      setStabilize(false);
    }
  });

  // Canvas mouse controls: Left-Click = Accelerate, Right-Click = Stabilize
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  canvas.addEventListener("pointerdown", (e) => {
    if (mode !== "playing") return;
    if (e.button === 2) {
      setStabilize(true);
    } else if (e.button === 0) {
      setThrottle(true);
    }
  });

  throttleBtn.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    setThrottle(true);
  });
  stabilizeBtn.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    setStabilize(true);
  });
  window.addEventListener("pointerup", () => {
    setThrottle(false);
    setStabilize(false);
  });
  throttleBtn.addEventListener("pointercancel", () => setThrottle(false));
  stabilizeBtn.addEventListener("pointercancel", () => setStabilize(false));

  shiftBtn.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    triggerShift();
  });

  muteBtn.addEventListener("click", () => {
    muted = !muted;
    muteBtn.textContent = muted ? "🔇" : "🔊";
  });

  startBtn.addEventListener("click", () => startGame(1));
  nextLevelBtn.addEventListener("click", continueToNextLevel);
  retryBtn.addEventListener("click", () => startGame(level));
  openHowToPlayBtn.addEventListener("click", () => {
    startOverlay.classList.add("hidden");
    howToPlayOverlay.classList.remove("hidden");
  });
  closeHowToPlayBtn.addEventListener("click", () => {
    howToPlayOverlay.classList.add("hidden");
    startOverlay.classList.remove("hidden");
  });
  openLevelSelectBtn.addEventListener("click", openLevelSelect);
  closeLevelSelectBtn.addEventListener("click", () => {
    levelSelectOverlay.classList.add("hidden");
    startOverlay.classList.remove("hidden");
  });
  lcLevelSelectBtn.addEventListener("click", openLevelSelect);
  goLevelSelectBtn.addEventListener("click", openLevelSelect);

  document.querySelectorAll(".level-card").forEach((card) => {
    card.addEventListener("click", () => {
      const selected = Number(card.getAttribute("data-level") || 1);
      if (selected > unlockedLevel) return;
      startGame(selected);
    });
  });
  refreshLevelCards();

  // Update loop
  let lastTime = performance.now();
  function update(dt) {
    if (shiftCooldown > 0) shiftCooldown -= dt;
    if (shake > 0) shake = Math.max(0, shake - dt * 32);
    if (flashAlpha > 0) flashAlpha = Math.max(0, flashAlpha - dt * 1.4);
    if (feedbackLife > 0) feedbackLife = Math.max(0, feedbackLife - dt);

    // Rotate steampunk gears & mechanical crank (faster with RPM)
    const gearBoost = mode === "playing" ? 1 + (rpm / MAX_RPM) * 1.9 : 0.7;
    for (const g of gears) {
      g.angle += g.speed * g.dir * gearBoost * dt;
    }
    const crankSpeed = mode === "playing"
      ? 1.6 + (rpm / MAX_RPM) * 12.5
      : 1.4;
    crankAngle += crankSpeed * dt;

    if (mode === "menu") {
      // Idle rev animation on menu
      const t = performance.now() * 0.0012;
      rpm = 1800 + Math.sin(t) * 900 + Math.sin(t * 2.7) * 350;
      needleRpm += (rpm - needleRpm) * Math.min(1, dt * 10);
      return;
    }

    if (mode === "playing") {
      // Torque scales with gear & level challenge
      const accel = 2400 + Math.min(1800, (gear - 1) * 210) + (level >= 4 ? 460 : level >= 3 ? 280 : 0);
      const engineBrake = 1550;

      // Update changing wind gusts & lull periods (unpredictable in Level 4+)
      windTimer -= dt;
      if (windTimer <= 0) {
        const roll = Math.random();
        const isGrav = level >= 4;
        const isStorm = level >= 3;
        const isHard = level >= 2;
        const baseDur = isGrav ? 1.2 : isStorm ? 1.7 : isHard ? 2.1 : 3.2;
        const randDur = isGrav ? 1.0 : isStorm ? 1.3 : isHard ? 1.5 : 2.6;
        const gustMult = isGrav ? 1.55 : isStorm ? 1.45 : isHard ? 1.22 : 1.0;

        if (roll < 0.28) {
          windTarget = 0;
          windLabel = "CALM LULL";
          windTimer = baseDur + Math.random() * randDur;
        } else if (roll < 0.64) {
          windTarget = (380 + Math.random() * 520) * gustMult;
          windLabel = "TAILWIND GUST";
          windTimer = baseDur + Math.random() * randDur;
        } else {
          windTarget = -(340 + Math.random() * 480) * gustMult;
          windLabel = "HEADWIND GUST";
          windTimer = baseDur + Math.random() * randDur;
        }
      }
      windForce += (windTarget - windForce) * Math.min(1, dt * 1.4);

      const activeGravity = GRAVITY_DIRS[gravityIndex];

      if (throttling) {
        rpm += (accel + windForce + activeGravity.rpmBias * 0.5) * dt;
        speedKmh += (12 + (rpm / MAX_RPM) * 18) * dt;
        if (level === 1 && !tutorialSteps.accel && rpm >= 2200) {
          tutorialSteps.accel = true;
          checkTutorialComplete();
        }
      } else if (stabilizing) {
        // Active flywheel stabilizer smoothly damps RPM and cools heat
        rpm -= (engineBrake * 1.45) * dt;
        rpm += (windForce * 0.25 + activeGravity.rpmBias * 0.2) * dt;
        heat = Math.max(0, heat - 26 * dt);
        shake = Math.max(0, shake - dt * 18);
        speedKmh = Math.max(0, speedKmh - 16 * dt);
        if (level === 1 && !tutorialSteps.stabilize) {
          stabilizeHoldTime += dt;
          if (stabilizeHoldTime >= 0.4) {
            tutorialSteps.stabilize = true;
            checkTutorialComplete();
          }
        }
      } else {
        rpm += (-engineBrake + windForce * 0.75 + activeGravity.rpmBias * 0.4) * dt;
        speedKmh = Math.max(0, speedKmh - 10 * dt);
      }

      // Move wind streaks across screen
      const windSpeed = (windForce / 600) * 0.9;
      for (const s of windStreaks) {
        s.x += (windSpeed === 0 ? 0.03 : windSpeed * s.speed) * dt;
        if (s.x > 1.2) s.x = -0.2;
        if (s.x < -0.2) s.x = 1.2;
      }

      // Compute smoothed live RPM rate of change (RPM/sec)
      const instantDelta = dt > 0 ? (rpm - prevRpm) / dt : 0;
      rpmDelta += (instantDelta - rpmDelta) * Math.min(1, dt * 10);
      prevRpm = rpm;

      // Ambient feedback sparks on acceleration / cooling wisps on stabilization
      if (throttling && Math.random() < dt * 16) {
        const cx = width * 0.5;
        const cy = height * 0.5;
        const r = Math.min(width, height) * 0.34;
        const a = Math.random() * Math.PI * 2;
        particles.push({
          x: cx - Math.min(width * 0.34, r * 1.62) + Math.cos(a) * r * 0.42,
          y: cy - r * 0.04 + Math.sin(a) * r * 0.42,
          vx: Math.cos(a + 1.2) * (60 + Math.random() * 90),
          vy: Math.sin(a + 1.2) * (60 + Math.random() * 90),
          life: 0.25 + Math.random() * 0.18,
          maxLife: 0.43,
          size: 1.8 + Math.random() * 2,
          color: "#00e5ff",
        });
      } else if (stabilizing && Math.random() < dt * 14) {
        const cx = width * 0.5;
        const cy = height * 0.5;
        const r = Math.min(width, height) * 0.34;
        const a = Math.random() * Math.PI * 2;
        particles.push({
          x: cx + Math.min(width * 0.34, r * 1.62) + Math.cos(a) * r * 0.38,
          y: cy - r * 0.04 + Math.sin(a) * r * 0.38,
          vx: -Math.cos(a) * (40 + Math.random() * 60),
          vy: -Math.sin(a) * (40 + Math.random() * 60),
          life: 0.3 + Math.random() * 0.2,
          maxLife: 0.5,
          size: 2 + Math.random() * 2.2,
          color: "#a855f7",
        });
      }

      // Clamp floor & slight rev bounce at limiter
      if (rpm < 750) rpm = 750;
      if (rpm > MAX_RPM) {
        rpm = MAX_RPM - Math.random() * 240;
        shake = Math.max(shake, 3.5);
      }

      // Heat buildup above redline (strictest in Level 5 Overdrive)
      const activeRedline = level >= 5 ? 6650 : level >= 4 ? 6800 : level >= 3 ? 6900 : level >= 2 ? 7100 : REDLINE_RPM;
      const isOverSpeed = rpm >= activeRedline;
      const heatScale = level === 1 ? 0.55 : level === 2 ? 1.3 : level === 3 ? 1.4 : level === 4 ? 1.5 : 1.65;
      if (isOverSpeed) {
        const overRatio = (rpm - activeRedline) / (MAX_RPM - activeRedline);
        heat += (26 + overRatio * 54) * heatScale * dt;
        shake = Math.max(shake, 2.2 + overRatio * 4.5);
        if (Math.random() < dt * 9) {
          playTone(860 + overRatio * 220, 0.045, "square", 0.03);
        }
      } else {
        heat = Math.max(0, heat - 14 * dt);
      }

      if (level === 2 && !level2Steps.speed220 && speedKmh >= 220) {
        level2Steps.speed220 = true;
        checkLevel2Complete();
      }
      if (level === 3 && !level3Steps.speed260 && speedKmh >= 260) {
        level3Steps.speed260 = true;
        checkLevel3Complete();
      }
      if (level === 4 && !level4Steps.speed300 && speedKmh >= 300) {
        level4Steps.speed300 = true;
        checkLevel4Complete();
      }
      if (level === 5 && !level5Steps.speed360 && speedKmh >= 360) {
        level5Steps.speed360 = true;
        checkLevel5Complete();
      }

      if (heat >= 100) {
        document.getElementById("endBadge").textContent = "ENGINE OVER-SPEED";
        endGame("REDLINE FAILURE");
      }

      if (speedKmh > topSpeed) topSpeed = speedKmh;
    } else if (mode === "gameover") {
      rpm = Math.max(0, rpm - 3800 * dt);
    }

    // Smooth needle + trail
    needleRpm += (rpm - needleRpm) * Math.min(1, dt * 22);
    needleTrail.push(needleRpm);
    if (needleTrail.length > 8) needleTrail.shift();

    // Update particles (pulled by active gravity direction)
    const gPull = GRAVITY_DIRS[gravityIndex];
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.vx += gPull.gx * 240 * dt;
      p.vy += gPull.gy * 240 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.94;
      p.vy *= 0.94;
      p.life -= dt;
      if (p.life <= 0) particles.splice(i, 1);
    }

    // Update kinetic speed lines
    const speedFactor = mode === "playing" ? 0.35 + speedKmh / 220 : 0.15;
    for (const line of speedLines) {
      line.dist += speedFactor * dt * 1.1;
      if (line.dist > 1.35) {
        line.dist = 0.32 + Math.random() * 0.12;
        line.angle = Math.random() * Math.PI * 2;
      }
    }

    updateEngineAudio(dt);
  }

  // Render loop
  function render() {
    const cx = width * 0.5;
    const cy = height * 0.5;
    const radius = Math.min(width, height) * 0.34;

    ctx.save();
    if (shake > 0.2) {
      ctx.translate(
        (Math.random() - 0.5) * shake,
        (Math.random() - 0.5) * shake
      );
    }

    // Dark steampunk background gradient with blue-purple neon lighting
    const bgGrad = ctx.createRadialGradient(cx, cy, radius * 0.1, cx, cy, Math.max(width, height) * 0.78);
    bgGrad.addColorStop(0, "#121024");
    bgGrad.addColorStop(0.5, "#090814");
    bgGrad.addColorStop(1, "#04040a");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(-30, -30, width + 60, height + 60);

    // Blue-purple neon ambient pools
    const blueGlow = ctx.createRadialGradient(width * 0.18, height * 0.25, 10, width * 0.18, height * 0.25, Math.max(width, height) * 0.55);
    blueGlow.addColorStop(0, "rgba(0, 140, 255, 0.24)");
    blueGlow.addColorStop(0.5, "rgba(37, 99, 235, 0.08)");
    blueGlow.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = blueGlow;
    ctx.fillRect(-30, -30, width + 60, height + 60);

    const purpleGlow = ctx.createRadialGradient(width * 0.84, height * 0.72, 10, width * 0.84, height * 0.72, Math.max(width, height) * 0.58);
    purpleGlow.addColorStop(0, "rgba(168, 85, 247, 0.26)");
    purpleGlow.addColorStop(0.5, "rgba(109, 40, 217, 0.1)");
    purpleGlow.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = purpleGlow;
    ctx.fillRect(-30, -30, width + 60, height + 60);

    // Rotating golden steampunk gears behind the dial
    const baseDim = Math.min(width, height);
    for (const g of gears) {
      drawGear(g, baseDim);
    }

    // Center neon halo behind the tachometer
    const halo = ctx.createRadialGradient(cx, cy, radius * 0.65, cx, cy, radius * 1.45);
    halo.addColorStop(0, "rgba(0, 212, 255, 0.16)");
    halo.addColorStop(0.55, "rgba(147, 51, 234, 0.1)");
    halo.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 1.45, 0, Math.PI * 2);
    ctx.fill();

    // Kinetic wind streaks reflecting gusts & lulls
    if (Math.abs(windForce) > 35) {
      const intensity = Math.min(1, Math.abs(windForce) / 700);
      ctx.save();
      ctx.strokeStyle = windForce > 0
        ? `rgba(34, 245, 155, ${0.22 * intensity})`
        : `rgba(168, 85, 247, ${0.24 * intensity})`;
      ctx.lineWidth = 1.6;
      ctx.lineCap = "round";
      for (const s of windStreaks) {
        const sx = s.x * width;
        const sy = s.y * height;
        const dir = windForce >= 0 ? 1 : -1;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + dir * s.len * (0.4 + intensity * 0.9), sy);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Two connected rotating flywheels flanking the dial
    drawConnectedFlywheels(cx, cy, radius);

    // Animated mechanical crank and rotating shaft (lower steampunk assembly)
    drawCrankAndShaft(cx, cy, radius);

    // Kinetic speed lines radiating from center
    const maxR = Math.hypot(width, height) * 0.55;
    ctx.lineCap = "round";
    for (const line of speedLines) {
      const r1 = line.dist * maxR;
      const r2 = (line.dist + line.len) * maxR;
      const alpha = line.alpha * Math.min(1, 0.25 + speedKmh / 240);
      ctx.strokeStyle = rpm >= REDLINE_RPM
        ? `rgba(255, 56, 92, ${alpha})`
        : `rgba(0, 229, 255, ${alpha * 0.65})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(line.angle) * r1, cy + Math.sin(line.angle) * r1);
      ctx.lineTo(cx + Math.cos(line.angle) * r2, cy + Math.sin(line.angle) * r2);
      ctx.stroke();
    }

    // Outer bezel ring
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 1.07, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(8, 12, 18, 0.85)";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "rgba(255, 255, 255, 0.1)";
    ctx.stroke();

    // Base track arc
    ctx.beginPath();
    ctx.arc(cx, cy, radius, START_ANGLE, END_ANGLE);
    ctx.lineWidth = Math.max(12, radius * 0.085);
    ctx.lineCap = "butt";
    ctx.strokeStyle = "rgba(255, 255, 255, 0.07)";
    ctx.stroke();

    // Redline arc
    ctx.beginPath();
    ctx.arc(cx, cy, radius, rpmToAngle(REDLINE_RPM), END_ANGLE);
    ctx.lineWidth = Math.max(12, radius * 0.085);
    ctx.strokeStyle = "rgba(255, 56, 92, 0.32)";
    ctx.stroke();

    // Target Shift Zone arc (glowing green)
    if (mode !== "menu") {
      const zs = rpmToAngle(zoneStart);
      const ze = rpmToAngle(zoneEnd);
      ctx.save();
      ctx.shadowBlur = 18;
      ctx.shadowColor = "#22f59b";
      ctx.beginPath();
      ctx.arc(cx, cy, radius, zs, ze);
      ctx.lineWidth = Math.max(14, radius * 0.095);
      ctx.strokeStyle = "#22f59b";
      ctx.stroke();
      ctx.restore();
    }

    // Active RPM progress arc
    const needleAngle = rpmToAngle(needleRpm);
    const activeColor =
      needleRpm >= REDLINE_RPM
        ? "#ff385c"
        : needleRpm >= zoneStart && needleRpm <= zoneEnd
        ? "#22f59b"
        : "#00e5ff";

    ctx.save();
    ctx.shadowBlur = 16;
    ctx.shadowColor = activeColor;
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 0.89, START_ANGLE, needleAngle);
    ctx.lineWidth = Math.max(5, radius * 0.028);
    ctx.lineCap = "round";
    ctx.strokeStyle = activeColor;
    ctx.stroke();
    ctx.restore();

    // Tick marks & numbers (0..9)
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (let i = 0; i <= 36; i++) {
      const r = (i / 36) * MAX_RPM;
      const a = rpmToAngle(r);
      const isMajor = i % 4 === 0;
      const inner = isMajor ? radius * 0.77 : radius * 0.83;
      const outer = radius * 0.94;
      const isRed = r >= REDLINE_RPM;

      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
      ctx.lineTo(cx + Math.cos(a) * outer, cy + Math.sin(a) * outer);
      ctx.lineWidth = isMajor ? 3 : 1.5;
      ctx.strokeStyle = isRed ? "#ff385c" : "rgba(238, 244, 255, 0.75)";
      ctx.stroke();

      if (isMajor) {
        const labelR = radius * 0.65;
        ctx.font = `800 ${Math.max(14, Math.round(radius * 0.11))}px system-ui, sans-serif`;
        ctx.fillStyle = isRed ? "#ff5c7a" : "#d9e6fa";
        ctx.fillText(String(i / 4), cx + Math.cos(a) * labelR, cy + Math.sin(a) * labelR);
      }
    }

    // Center digital readout (Gear + Speed + Heat bar)
    ctx.font = `800 ${Math.max(11, Math.round(radius * 0.065))}px system-ui, sans-serif`;
    ctx.fillStyle = "#8a9bb5";
    ctx.fillText("GEAR", cx, cy - radius * 0.34);

    ctx.font = `900 ${Math.max(36, Math.round(radius * 0.34))}px system-ui, sans-serif`;
    ctx.fillStyle = "#eef4ff";
    ctx.fillText(String(gear), cx, cy - radius * 0.12);

    ctx.font = `800 ${Math.max(16, Math.round(radius * 0.12))}px system-ui, sans-serif`;
    ctx.fillStyle = "#00e5ff";
    ctx.fillText(`${Math.round(speedKmh)} KM/H`, cx, cy + radius * 0.25);

    // Heat bar below speed
    const barW = radius * 0.72;
    const barH = Math.max(7, radius * 0.036);
    const barX = cx - barW / 2;
    const barY = cy + radius * 0.4;
    ctx.fillStyle = "rgba(255,255,255,0.1)";
    ctx.fillRect(barX, barY, barW, barH);
    const heatColor = heat > 75 ? "#ff385c" : heat > 45 ? "#ffb703" : "#00e5ff";
    ctx.fillStyle = heatColor;
    ctx.fillRect(barX, barY, barW * (heat / 100), barH);
    ctx.font = `700 ${Math.max(9, Math.round(radius * 0.048))}px system-ui, sans-serif`;
    ctx.fillStyle = "#8a9bb5";
    ctx.fillText("HEAT", cx, barY + barH + 13);

    // Needle afterglow trail
    for (let i = 0; i < needleTrail.length; i++) {
      const a = rpmToAngle(needleTrail[i]);
      const frac = (i + 1) / needleTrail.length;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(a) * radius * 0.9, cy + Math.sin(a) * radius * 0.9);
      ctx.lineWidth = 3 * frac;
      ctx.strokeStyle =
        needleRpm >= REDLINE_RPM
          ? `rgba(255, 56, 92, ${frac * 0.18})`
          : `rgba(0, 229, 255, ${frac * 0.14})`;
      ctx.stroke();
    }

    // Main needle
    ctx.save();
    ctx.shadowBlur = 14;
    ctx.shadowColor = activeColor;
    ctx.beginPath();
    ctx.moveTo(cx - Math.cos(needleAngle) * radius * 0.14, cy - Math.sin(needleAngle) * radius * 0.14);
    ctx.lineTo(cx + Math.cos(needleAngle) * radius * 0.93, cy + Math.sin(needleAngle) * radius * 0.93);
    ctx.lineWidth = Math.max(4, radius * 0.022);
    ctx.lineCap = "round";
    ctx.strokeStyle = "#ffffff";
    ctx.stroke();
    ctx.restore();

    // Center cap
    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(10, radius * 0.06), 0, Math.PI * 2);
    ctx.fillStyle = "#0e1724";
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = activeColor;
    ctx.stroke();

    // Particles
    for (const p of particles) {
      const a = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Floating shift feedback text
    if (feedbackLife > 0) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, feedbackLife * 1.6);
      ctx.font = `900 ${Math.max(20, Math.round(radius * 0.14))}px system-ui, sans-serif`;
      ctx.fillStyle = feedbackColor;
      ctx.shadowBlur = 16;
      ctx.shadowColor = feedbackColor;
      ctx.fillText(feedbackText, cx, cy - radius * 0.72 - (1 - feedbackLife) * 26);
      ctx.restore();
    }

    // Live Acceleration / Stabilization status & RPM delta readout
    if (mode === "playing") {
      const statusY = cy + radius * 0.64;
      const roundedDelta = Math.round(rpmDelta);
      let statusLabel = "COASTING";
      let statusColor = "#8a9bb5";

      if (rpm >= REDLINE_RPM) {
        statusLabel = `REDLINE ${roundedDelta >= 0 ? "+" : ""}${roundedDelta} RPM/s`;
        statusColor = "#ff385c";
      } else if (throttling) {
        statusLabel = `▲ ACCELERATING  +${Math.max(0, roundedDelta)} RPM/s`;
        statusColor = "#00e5ff";
      } else if (stabilizing) {
        statusLabel = `▼ STABILIZING  ${roundedDelta} RPM/s`;
        statusColor = "#a855f7";
      } else if (Math.abs(roundedDelta) > 40) {
        statusLabel = `${roundedDelta > 0 ? "+" : ""}${roundedDelta} RPM/s`;
      }

      ctx.save();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = `800 ${Math.max(10, Math.round(radius * 0.06))}px system-ui, sans-serif`;
      ctx.fillStyle = statusColor;
      ctx.shadowBlur = throttling || stabilizing || rpm >= REDLINE_RPM ? 10 : 0;
      ctx.shadowColor = statusColor;
      ctx.fillText(statusLabel, cx, statusY);
      ctx.restore();
    }

    // Live Wind Gust / Lull indicator (top center)
    if (mode === "playing") {
      const wf = Math.round(windForce);
      const wColor = wf > 60 ? "#22f59b" : wf < -60 ? "#a855f7" : "#8a9bb5";
      const wText =
        wf > 60
          ? `TAILWIND ▶ +${wf} RPM/s`
          : wf < -60
          ? `◀ HEADWIND ${wf} RPM/s`
          : "CALM LULL";
      ctx.save();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = `800 12px system-ui, sans-serif`;
      ctx.fillStyle = "rgba(10, 14, 24, 0.72)";
      ctx.strokeStyle = wColor;
      ctx.lineWidth = 1.2;
      const pillW = 204;
      const pillH = 28;
      ctx.beginPath();
      ctx.roundRect(cx - pillW / 2, 22, pillW, pillH, 999);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = wColor;
      ctx.fillText(wText, cx, 36);

      // Gravity direction + action counter badge right below wind pill
      const gDir = GRAVITY_DIRS[gravityIndex];
      const modActions = actionCount % ACTIONS_PER_ROTATION;
      ctx.font = `800 11px system-ui, sans-serif`;
      ctx.fillStyle = "rgba(10, 14, 24, 0.72)";
      ctx.strokeStyle = "#ffb703";
      ctx.lineWidth = 1.1;
      const gW = 248;
      const gH = 22;
      ctx.beginPath();
      ctx.roundRect(cx - gW / 2, 56, gW, gH, 999);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#ffb703";
      ctx.fillText(
        `GRAVITY ${gDir.symbol} ${gDir.name}  ·  ACTIONS ${modActions}/${ACTIONS_PER_ROTATION}`,
        cx,
        67
      );
      ctx.restore();

      // Four directional gravity chevron indicators around the dial (clockwise order)
      const chevronDist = radius * 1.18;
      const chevronPositions = [
        { x: cx, y: cy + chevronDist, angle: Math.PI / 2, idx: 0 },      // DOWN
        { x: cx - chevronDist, y: cy, angle: Math.PI, idx: 1 },          // LEFT
        { x: cx, y: cy - chevronDist, angle: -Math.PI / 2, idx: 2 },     // UP
        { x: cx + chevronDist, y: cy, angle: 0, idx: 3 },                // RIGHT
      ];
      for (const ch of chevronPositions) {
        const isActive = ch.idx === gravityIndex;
        ctx.save();
        ctx.translate(ch.x, ch.y);
        ctx.rotate(ch.angle);
        if (isActive) {
          ctx.shadowBlur = 14;
          ctx.shadowColor = "#ffb703";
        }
        ctx.beginPath();
        ctx.moveTo(-8, -10);
        ctx.lineTo(4, 0);
        ctx.lineTo(-8, 10);
        ctx.lineWidth = isActive ? 3.5 : 2;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.strokeStyle = isActive ? "#ffb703" : "rgba(255, 255, 255, 0.16)";
        ctx.stroke();
        ctx.restore();
      }
    }

    // Pulsing redline danger vignette & warning banner
    if (mode === "playing" && (rpm >= REDLINE_RPM || heat >= 75)) {
      const dangerLevel = Math.min(1, Math.max(0, (heat - 25) / 75));
      const pulse = 0.55 + Math.sin(performance.now() * 0.018) * 0.45;
      const edgeGrad = ctx.createRadialGradient(
        cx, cy, Math.min(width, height) * 0.25,
        cx, cy, Math.max(width, height) * 0.65
      );
      edgeGrad.addColorStop(0, "rgba(255, 56, 92, 0)");
      edgeGrad.addColorStop(1, `rgba(255, 32, 72, ${(0.18 + dangerLevel * 0.34) * pulse})`);
      ctx.fillStyle = edgeGrad;
      ctx.fillRect(-30, -30, width + 60, height + 60);

      ctx.save();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = `900 ${Math.max(13, Math.round(radius * 0.085))}px system-ui, sans-serif`;
      ctx.fillStyle = `rgba(255, 76, 108, ${0.7 + pulse * 0.3})`;
      ctx.shadowBlur = 16;
      ctx.shadowColor = "#ff385c";
      ctx.fillText(
        `⚠ OVER-SPEED! SHIFT OR STABILIZE (${Math.round(heat)}%)`,
        cx,
        Math.max(76, cy - radius * 1.18)
      );
      ctx.restore();
    }

    // Level 1 Beginner Tutorial Card (guided objectives + progress bar)
    if (mode === "playing" && level === 1) {
      const cardX = 20;
      const cardY = 88;
      const cardW = 296;
      const cardH = 136;
      const completedCount =
        (tutorialSteps.accel ? 1 : 0) +
        (tutorialSteps.shift ? 1 : 0) +
        (tutorialSteps.stabilize ? 1 : 0);
      const progressFrac = completedCount / 3;

      ctx.save();
      ctx.fillStyle = "rgba(8, 12, 22, 0.84)";
      ctx.strokeStyle = "rgba(0, 229, 255, 0.55)";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(cardX, cardY, cardW, cardH, 12);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.font = `800 11px system-ui, sans-serif`;
      ctx.fillStyle = "#00e5ff";
      ctx.fillText("LEVEL 1 · BEGINNER TUTORIAL", cardX + 14, cardY + 20);
      ctx.textAlign = "right";
      ctx.fillStyle = "#22f59b";
      ctx.fillText(`${completedCount}/3`, cardX + cardW - 14, cardY + 20);

      const items = [
        { done: tutorialSteps.accel, text: "Hold SPACE / LMB to Accelerate" },
        { done: tutorialSteps.shift, text: "Press SHIFT inside GREEN zone" },
        { done: tutorialSteps.stabilize, text: "Hold S / RMB to Stabilize" },
      ];
      ctx.textAlign = "left";
      ctx.font = `700 12px system-ui, sans-serif`;
      items.forEach((item, idx) => {
        const iy = cardY + 48 + idx * 24;
        ctx.fillStyle = item.done ? "#22f59b" : "#eef4ff";
        ctx.fillText(`${item.done ? "✓" : "○"}  ${item.text}`, cardX + 14, iy);
      });

      // Progress bar track
      const pbX = cardX + 14;
      const pbY = cardY + cardH - 18;
      const pbW = cardW - 28;
      const pbH = 7;
      ctx.fillStyle = "rgba(255, 255, 255, 0.1)";
      ctx.beginPath();
      ctx.roundRect(pbX, pbY, pbW, pbH, 999);
      ctx.fill();

      // Progress bar fill
      if (progressFrac > 0) {
        ctx.fillStyle = "#22f59b";
        ctx.beginPath();
        ctx.roundRect(pbX, pbY, pbW * progressFrac, pbH, 999);
        ctx.fill();
      }
      ctx.restore();
    }

    // Level 2 High-Pressure Objectives Card
    if (mode === "playing" && level === 2) {
      const cardX = 20;
      const cardY = 88;
      const cardW = 302;
      const cardH = 136;
      const l2Perfects = Math.min(5, Math.max(0, perfects - level2PerfectStart));
      const completedCount =
        (level2Steps.perfects5 ? 1 : 0) +
        (level2Steps.gravityFlip ? 1 : 0) +
        (level2Steps.speed220 ? 1 : 0);
      const progressFrac = completedCount / 3;

      ctx.save();
      ctx.fillStyle = "rgba(12, 10, 22, 0.84)";
      ctx.strokeStyle = "rgba(255, 183, 3, 0.6)";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(cardX, cardY, cardW, cardH, 12);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.font = `800 11px system-ui, sans-serif`;
      ctx.fillStyle = "#ffb703";
      ctx.fillText("LEVEL 2 · HIGH PRESSURE", cardX + 14, cardY + 20);
      ctx.textAlign = "right";
      ctx.fillStyle = "#22f59b";
      ctx.fillText(`${completedCount}/3`, cardX + cardW - 14, cardY + 20);

      const items = [
        { done: level2Steps.perfects5, text: `Hit 5 Perfect Shifts (${l2Perfects}/5)` },
        { done: level2Steps.gravityFlip, text: "Trigger Gravity Rotation (5 Actions)" },
        { done: level2Steps.speed220, text: `Reach 220 KM/H (${Math.min(220, Math.round(speedKmh))}/220)` },
      ];
      ctx.textAlign = "left";
      ctx.font = `700 12px system-ui, sans-serif`;
      items.forEach((item, idx) => {
        const iy = cardY + 48 + idx * 24;
        ctx.fillStyle = item.done ? "#22f59b" : "#eef4ff";
        ctx.fillText(`${item.done ? "✓" : "○"}  ${item.text}`, cardX + 14, iy);
      });

      const pbX = cardX + 14;
      const pbY = cardY + cardH - 18;
      const pbW = cardW - 28;
      const pbH = 7;
      ctx.fillStyle = "rgba(255, 255, 255, 0.1)";
      ctx.beginPath();
      ctx.roundRect(pbX, pbY, pbW, pbH, 999);
      ctx.fill();

      if (progressFrac > 0) {
        ctx.fillStyle = "#ffb703";
        ctx.beginPath();
        ctx.roundRect(pbX, pbY, pbW * progressFrac, pbH, 999);
        ctx.fill();
      }
      ctx.restore();
    }

    // Level 3 Storm Front Objectives Card
    if (mode === "playing" && level === 3) {
      const cardX = 20;
      const cardY = 88;
      const cardW = 302;
      const cardH = 136;
      const l3Perfects = Math.min(6, Math.max(0, perfects - level3PerfectStart));
      const completedCount =
        (level3Steps.perfects6 ? 1 : 0) +
        (level3Steps.grav2 ? 1 : 0) +
        (level3Steps.speed260 ? 1 : 0);
      const progressFrac = completedCount / 3;

      ctx.save();
      ctx.fillStyle = "rgba(8, 12, 24, 0.84)";
      ctx.strokeStyle = "rgba(0, 229, 255, 0.65)";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(cardX, cardY, cardW, cardH, 12);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.font = `800 11px system-ui, sans-serif`;
      ctx.fillStyle = "#00e5ff";
      ctx.fillText("LEVEL 3 · STORM FRONT", cardX + 14, cardY + 20);
      ctx.textAlign = "right";
      ctx.fillStyle = "#22f59b";
      ctx.fillText(`${completedCount}/3`, cardX + cardW - 14, cardY + 20);

      const items = [
        { done: level3Steps.perfects6, text: `Hit 6 Perfect Shifts (${l3Perfects}/6)` },
        { done: level3Steps.grav2, text: `2 Gravity Rotations (${Math.min(2, level3GravCount)}/2)` },
        { done: level3Steps.speed260, text: `Reach 260 KM/H (${Math.min(260, Math.round(speedKmh))}/260)` },
      ];
      ctx.textAlign = "left";
      ctx.font = `700 12px system-ui, sans-serif`;
      items.forEach((item, idx) => {
        const iy = cardY + 48 + idx * 24;
        ctx.fillStyle = item.done ? "#22f59b" : "#eef4ff";
        ctx.fillText(`${item.done ? "✓" : "○"}  ${item.text}`, cardX + 14, iy);
      });

      const pbX = cardX + 14;
      const pbY = cardY + cardH - 18;
      const pbW = cardW - 28;
      const pbH = 7;
      ctx.fillStyle = "rgba(255, 255, 255, 0.1)";
      ctx.beginPath();
      ctx.roundRect(pbX, pbY, pbW, pbH, 999);
      ctx.fill();

      if (progressFrac > 0) {
        ctx.fillStyle = "#00e5ff";
        ctx.beginPath();
        ctx.roundRect(pbX, pbY, pbW * progressFrac, pbH, 999);
        ctx.fill();
      }
      ctx.restore();
    }

    // Level 4 Gravity Well Objectives Card
    if (mode === "playing" && level === 4) {
      const cardX = 20;
      const cardY = 88;
      const cardW = 306;
      const cardH = 136;
      const l4Perfects = Math.min(8, Math.max(0, perfects - level4PerfectStart));
      const completedCount =
        (level4Steps.perfects8 ? 1 : 0) +
        (level4Steps.grav3 ? 1 : 0) +
        (level4Steps.speed300 ? 1 : 0);
      const progressFrac = completedCount / 3;

      ctx.save();
      ctx.fillStyle = "rgba(12, 8, 24, 0.86)";
      ctx.strokeStyle = "rgba(168, 85, 247, 0.72)";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(cardX, cardY, cardW, cardH, 12);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.font = `800 11px system-ui, sans-serif`;
      ctx.fillStyle = "#a855f7";
      ctx.fillText("LEVEL 4 · GRAVITY WELL", cardX + 14, cardY + 20);
      ctx.textAlign = "right";
      ctx.fillStyle = "#22f59b";
      ctx.fillText(`${completedCount}/3`, cardX + cardW - 14, cardY + 20);

      const items = [
        { done: level4Steps.perfects8, text: `Hit 8 Perfect Shifts (${l4Perfects}/8)` },
        { done: level4Steps.grav3, text: `3 Gravity Rotations (${Math.min(3, level4GravCount)}/3)` },
        { done: level4Steps.speed300, text: `Reach 300 KM/H (${Math.min(300, Math.round(speedKmh))}/300)` },
      ];
      ctx.textAlign = "left";
      ctx.font = `700 12px system-ui, sans-serif`;
      items.forEach((item, idx) => {
        const iy = cardY + 48 + idx * 24;
        ctx.fillStyle = item.done ? "#22f59b" : "#eef4ff";
        ctx.fillText(`${item.done ? "✓" : "○"}  ${item.text}`, cardX + 14, iy);
      });

      const pbX = cardX + 14;
      const pbY = cardY + cardH - 18;
      const pbW = cardW - 28;
      const pbH = 7;
      ctx.fillStyle = "rgba(255, 255, 255, 0.1)";
      ctx.beginPath();
      ctx.roundRect(pbX, pbY, pbW, pbH, 999);
      ctx.fill();

      if (progressFrac > 0) {
        ctx.fillStyle = "#a855f7";
        ctx.beginPath();
        ctx.roundRect(pbX, pbY, pbW * progressFrac, pbH, 999);
        ctx.fill();
      }
      ctx.restore();
    }

    // Level 5 Overdrive Objectives Card
    if (mode === "playing" && level === 5) {
      const cardX = 20;
      const cardY = 88;
      const cardW = 310;
      const cardH = 136;
      const l5Perfects = Math.min(10, Math.max(0, perfects - level5PerfectStart));
      const completedCount =
        (level5Steps.perfects10 ? 1 : 0) +
        (level5Steps.grav4 ? 1 : 0) +
        (level5Steps.speed360 ? 1 : 0);
      const progressFrac = completedCount / 3;

      ctx.save();
      ctx.fillStyle = "rgba(18, 6, 12, 0.86)";
      ctx.strokeStyle = "rgba(255, 56, 92, 0.78)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(cardX, cardY, cardW, cardH, 12);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.font = `800 11px system-ui, sans-serif`;
      ctx.fillStyle = "#ff5c7a";
      ctx.fillText("LEVEL 5 · FINAL OVERDRIVE", cardX + 14, cardY + 20);
      ctx.textAlign = "right";
      ctx.fillStyle = "#22f59b";
      ctx.fillText(`${completedCount}/3`, cardX + cardW - 14, cardY + 20);

      const items = [
        { done: level5Steps.perfects10, text: `Hit 10 Perfect Shifts (${l5Perfects}/10)` },
        { done: level5Steps.grav4, text: `4 Gravity Rotations (${Math.min(4, level5GravCount)}/4)` },
        { done: level5Steps.speed360, text: `Reach 360 KM/H (${Math.min(360, Math.round(speedKmh))}/360)` },
      ];
      ctx.textAlign = "left";
      ctx.font = `700 12px system-ui, sans-serif`;
      items.forEach((item, idx) => {
        const iy = cardY + 48 + idx * 24;
        ctx.fillStyle = item.done ? "#22f59b" : "#eef4ff";
        ctx.fillText(`${item.done ? "✓" : "○"}  ${item.text}`, cardX + 14, iy);
      });

      const pbX = cardX + 14;
      const pbY = cardY + cardH - 18;
      const pbW = cardW - 28;
      const pbH = 7;
      ctx.fillStyle = "rgba(255, 255, 255, 0.1)";
      ctx.beginPath();
      ctx.roundRect(pbX, pbY, pbW, pbH, 999);
      ctx.fill();

      if (progressFrac > 0) {
        ctx.fillStyle = "#ff385c";
        ctx.beginPath();
        ctx.roundRect(pbX, pbY, pbW * progressFrac, pbH, 999);
        ctx.fill();
      }
      ctx.restore();
    }

    // Screen flash
    if (flashAlpha > 0) {
      ctx.fillStyle = flashColor;
      ctx.globalAlpha = flashAlpha;
      ctx.fillRect(-30, -30, width + 60, height + 60);
      ctx.globalAlpha = 1;
    }

    ctx.restore();
  }

  function drawConnectedFlywheels(cx, cy, radius) {
    const offsetX = Math.min(width * 0.34, radius * 1.62);
    const fy = cy - radius * 0.04;
    const rLeft = Math.max(36, radius * 0.42);
    const rRight = Math.max(30, radius * 0.34);
    const lx = cx - offsetX;
    const rx = cx + offsetX;

    // Right wheel spins faster proportionally to preserve belt surface speed
    const angleLeft = crankAngle * 0.72;
    const angleRight = angleLeft * (rLeft / rRight);

    ctx.save();

    // --- Connecting Drive Belt (upper & lower tangents) ---
    const beltOffsetTop = ((crankAngle * rLeft * 0.72) % 20 + 20) % 20;
    ctx.strokeStyle = "rgba(28, 22, 16, 0.92)";
    ctx.lineWidth = Math.max(7, radius * 0.042);
    ctx.beginPath();
    ctx.moveTo(lx, fy - rLeft * 0.94);
    ctx.lineTo(rx, fy - rRight * 0.94);
    ctx.moveTo(lx, fy + rLeft * 0.94);
    ctx.lineTo(rx, fy + rRight * 0.94);
    ctx.stroke();

    // Animated metallic belt links/treads along top & bottom runs
    ctx.save();
    ctx.strokeStyle = "rgba(242, 200, 107, 0.65)";
    ctx.lineWidth = Math.max(3, radius * 0.018);
    ctx.setLineDash([8, 12]);
    ctx.lineDashOffset = -beltOffsetTop;
    ctx.beginPath();
    ctx.moveTo(lx, fy - rLeft * 0.94);
    ctx.lineTo(rx, fy - rRight * 0.94);
    ctx.stroke();

    ctx.lineDashOffset = beltOffsetTop;
    ctx.beginPath();
    ctx.moveTo(lx, fy + rLeft * 0.94);
    ctx.lineTo(rx, fy + rRight * 0.94);
    ctx.stroke();
    ctx.restore();

    // Helper to draw a detailed brass flywheel
    function drawFlywheel(x, y, r, angle, neonColor) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);

      // Outer neon rim glow
      ctx.save();
      ctx.shadowBlur = 14;
      ctx.shadowColor = neonColor;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.03, 0, Math.PI * 2);
      ctx.lineWidth = 2;
      ctx.strokeStyle = neonColor;
      ctx.stroke();
      ctx.restore();

      // Heavy outer brass flywheel rim
      const rimGrad = ctx.createRadialGradient(-r * 0.25, -r * 0.25, r * 0.15, 0, 0, r);
      rimGrad.addColorStop(0, "#ffe896");
      rimGrad.addColorStop(0.55, "#c5922e");
      rimGrad.addColorStop(0.88, "#6e4911");
      rimGrad.addColorStop(1, "#332006");

      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fillStyle = rimGrad;
      ctx.fill();

      // Dark recessed inner web
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.78, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(8, 10, 18, 0.9)";
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "rgba(255, 224, 130, 0.45)";
      ctx.stroke();

      // 6 curved cast-iron/brass spokes
      ctx.strokeStyle = rimGrad;
      ctx.lineWidth = Math.max(5, r * 0.12);
      ctx.lineCap = "round";
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * r * 0.22, Math.sin(a) * r * 0.22);
        ctx.quadraticCurveTo(
          Math.cos(a + 0.28) * r * 0.52,
          Math.sin(a + 0.28) * r * 0.52,
          Math.cos(a + 0.1) * r * 0.76,
          Math.sin(a + 0.1) * r * 0.76
        );
        ctx.stroke();
      }

      // Rim rivets
      ctx.fillStyle = "#ffe484";
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * r * 0.89, Math.sin(a) * r * 0.89, Math.max(1.6, r * 0.028), 0, Math.PI * 2);
        ctx.fill();
      }

      // Center axle hub
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.24, 0, Math.PI * 2);
      ctx.fillStyle = rimGrad;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.1, 0, Math.PI * 2);
      ctx.fillStyle = "#0b0f1a";
      ctx.fill();
      ctx.lineWidth = 1.8;
      ctx.strokeStyle = neonColor;
      ctx.stroke();

      ctx.restore();
    }

    drawFlywheel(lx, fy, rLeft, angleLeft, "rgba(0, 212, 255, 0.7)");
    drawFlywheel(rx, fy, rRight, angleRight, "rgba(168, 85, 247, 0.72)");

    // Third auxiliary flywheel (FW-C) exclusively in Level 5 Overdrive
    if (level >= 5) {
      const rCenter = Math.max(26, radius * 0.28);
      const cyTop = Math.max(rCenter + 100, cy - radius * 1.12);
      const angleCenter = -crankAngle * 1.18;
      drawFlywheel(cx, cyTop, rCenter, angleCenter, "rgba(255, 56, 92, 0.85)");
    }

    // Animated wind gust vortex arcs swirling around both flywheels
    if (Math.abs(windForce) > 35) {
      const gustFrac = Math.min(1, Math.abs(windForce) / 700);
      const gustColor = windForce > 0
        ? `rgba(34, 245, 155, ${0.42 * gustFrac})`
        : `rgba(168, 85, 247, ${0.46 * gustFrac})`;
      const spinDir = windForce > 0 ? 1 : -1;
      const t = performance.now() * 0.004 * spinDir;

      for (const [fx, fyPos, fr] of [[lx, fy, rLeft], [rx, fy, rRight]]) {
        ctx.save();
        ctx.strokeStyle = gustColor;
        ctx.lineWidth = 2.5;
        ctx.lineCap = "round";
        for (let i = 0; i < 3; i++) {
          const a0 = t + (i * Math.PI * 2) / 3;
          ctx.beginPath();
          ctx.arc(fx, fyPos, fr * (1.14 + i * 0.09), a0, a0 + 1.05);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    // Separate animated RPM gauges for both flywheels
    const ratio = rLeft / rRight;
    const fwLeftRpm = Math.min(MAX_RPM, rpm * 0.88);
    const fwRightRpm = Math.min(MAX_RPM, fwLeftRpm * ratio);
    const gaugeR = Math.max(32, radius * 0.25);

    function drawMiniRpmGauge(gx, gy, gr, valueRpm, label, accentColor) {
      const startA = Math.PI * 0.8;
      const endA = Math.PI * 2.2;
      const span = endA - startA;
      const redStartRpm = 7200;
      const valToA = (v) => startA + Math.max(0, Math.min(1, v / MAX_RPM)) * span;
      const inRed = valueRpm >= redStartRpm;
      const jitter = inRed ? (Math.random() - 0.5) * 0.05 : 0;
      const needleA = valToA(valueRpm) + jitter;

      ctx.save();
      ctx.translate(gx, gy);

      // Dial housing
      ctx.beginPath();
      ctx.arc(0, 0, gr * 1.08, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(8, 10, 18, 0.88)";
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "rgba(218, 170, 62, 0.65)";
      ctx.stroke();

      // Base arc
      ctx.beginPath();
      ctx.arc(0, 0, gr * 0.86, startA, endA);
      ctx.lineWidth = Math.max(4, gr * 0.12);
      ctx.strokeStyle = "rgba(255, 255, 255, 0.1)";
      ctx.stroke();

      // Visible redline zone
      ctx.save();
      ctx.shadowBlur = inRed ? 12 : 6;
      ctx.shadowColor = "#ff385c";
      ctx.beginPath();
      ctx.arc(0, 0, gr * 0.86, valToA(redStartRpm), endA);
      ctx.lineWidth = Math.max(5, gr * 0.14);
      ctx.strokeStyle = inRed ? "#ff385c" : "rgba(255, 56, 92, 0.72)";
      ctx.stroke();
      ctx.restore();

      // Active RPM fill arc
      ctx.beginPath();
      ctx.arc(0, 0, gr * 0.86, startA, Math.min(needleA, endA));
      ctx.lineWidth = Math.max(3, gr * 0.085);
      ctx.strokeStyle = inRed ? "#ff385c" : accentColor;
      ctx.stroke();

      // Tick marks
      for (let i = 0; i <= 9; i++) {
        const tv = (i / 9) * MAX_RPM;
        const ta = valToA(tv);
        const inner = gr * 0.67;
        const outer = gr * 0.79;
        ctx.beginPath();
        ctx.moveTo(Math.cos(ta) * inner, Math.sin(ta) * inner);
        ctx.lineTo(Math.cos(ta) * outer, Math.sin(ta) * outer);
        ctx.lineWidth = i % 3 === 0 ? 2 : 1;
        ctx.strokeStyle = tv >= redStartRpm ? "#ff5c7a" : "rgba(238, 244, 255, 0.7)";
        ctx.stroke();
      }

      // Label & numeric RPM
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = `800 ${Math.max(8, Math.round(gr * 0.22))}px system-ui, sans-serif`;
      ctx.fillStyle = accentColor;
      ctx.fillText(label, 0, -gr * 0.28);

      ctx.font = `800 ${Math.max(9, Math.round(gr * 0.25))}px system-ui, sans-serif`;
      ctx.fillStyle = inRed ? "#ff5c7a" : "#eef4ff";
      ctx.fillText(String(Math.round(valueRpm)), 0, gr * 0.42);

      // Sweeping needle
      ctx.save();
      ctx.shadowBlur = 8;
      ctx.shadowColor = inRed ? "#ff385c" : accentColor;
      ctx.beginPath();
      ctx.moveTo(-Math.cos(needleA) * gr * 0.16, -Math.sin(needleA) * gr * 0.16);
      ctx.lineTo(Math.cos(needleA) * gr * 0.78, Math.sin(needleA) * gr * 0.78);
      ctx.lineWidth = Math.max(2, gr * 0.055);
      ctx.lineCap = "round";
      ctx.strokeStyle = "#ffffff";
      ctx.stroke();
      ctx.restore();

      // Center pin
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(3, gr * 0.09), 0, Math.PI * 2);
      ctx.fillStyle = "#0b0f1a";
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = inRed ? "#ff385c" : accentColor;
      ctx.stroke();

      ctx.restore();
    }

    drawMiniRpmGauge(lx, Math.max(gaugeR + 74, fy - rLeft - gaugeR * 1.18), gaugeR, fwLeftRpm, "FW-L", "#00e5ff");
    drawMiniRpmGauge(rx, Math.max(gaugeR + 74, fy - rRight - gaugeR * 1.18), gaugeR, fwRightRpm, "FW-R", "#a855f7");

    ctx.restore();
  }

  function drawCrankAndShaft(cx, cy, radius) {
    // Position the rotating shaft symmetrically across the lower viewport
    const shaftY = Math.min(height - 92, cy + radius * 1.02);
    const shaftHalfW = Math.min(width * 0.42, radius * 1.9);
    const shaftH = Math.max(12, radius * 0.085);

    ctx.save();

    // --- 1. Horizontal Rotating Shaft ---
    const shaftGrad = ctx.createLinearGradient(0, shaftY - shaftH / 2, 0, shaftY + shaftH / 2);
    shaftGrad.addColorStop(0, "#3a2810");
    shaftGrad.addColorStop(0.28, "#f2c86b");
    shaftGrad.addColorStop(0.55, "#b38328");
    shaftGrad.addColorStop(0.85, "#4f3714");
    shaftGrad.addColorStop(1, "#221608");

    ctx.fillStyle = shaftGrad;
    ctx.fillRect(cx - shaftHalfW, shaftY - shaftH / 2, shaftHalfW * 2, shaftH);

    // Subtle moving helical highlight bands to show shaft rotation
    const bandSpacing = 28;
    const bandOffset = (crankAngle * 14) % bandSpacing;
    ctx.save();
    ctx.beginPath();
    ctx.rect(cx - shaftHalfW, shaftY - shaftH / 2, shaftHalfW * 2, shaftH);
    ctx.clip();
    ctx.strokeStyle = "rgba(255, 240, 185, 0.28)";
    ctx.lineWidth = 3;
    for (let x = cx - shaftHalfW - bandSpacing + bandOffset; x < cx + shaftHalfW + bandSpacing; x += bandSpacing) {
      ctx.beginPath();
      ctx.moveTo(x, shaftY - shaftH / 2);
      ctx.lineTo(x + 8, shaftY + shaftH / 2);
      ctx.stroke();
    }
    ctx.restore();

    // Shaft outer bevel outline
    ctx.strokeStyle = "rgba(255, 218, 120, 0.35)";
    ctx.lineWidth = 1;
    ctx.strokeRect(cx - shaftHalfW, shaftY - shaftH / 2, shaftHalfW * 2, shaftH);

    // Bearing collars on both ends
    for (const side of [-1, 1]) {
      const bx = cx + side * shaftHalfW * 0.78;
      const bw = Math.max(16, shaftH * 0.95);
      const bh = shaftH * 2.15;
      ctx.fillStyle = "#181d2b";
      ctx.strokeStyle = side === -1 ? "rgba(0, 212, 255, 0.55)" : "rgba(168, 85, 247, 0.55)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(bx - bw / 2, shaftY - bh / 2, bw, bh, 4);
      ctx.fill();
      ctx.stroke();

      // Collar bolts
      ctx.fillStyle = "#e8c068";
      ctx.beginPath();
      ctx.arc(bx, shaftY - bh * 0.32, 2.2, 0, Math.PI * 2);
      ctx.arc(bx, shaftY + bh * 0.32, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // --- 2. Slider-Crank Assembly (Left Flywheel + Rod + Piston) ---
    const crankX = cx - Math.min(width * 0.24, radius * 1.18);
    const crankY = shaftY;
    const crankR = Math.max(18, radius * 0.14);
    const rodLen = Math.max(56, radius * 0.48);

    // True slider-crank kinematics
    const pinX = crankX + Math.cos(crankAngle) * crankR;
    const pinY = crankY + Math.sin(crankAngle) * crankR;
    const dy = pinY - crankY;
    const pistonX = pinX + Math.sqrt(Math.max(0, rodLen * rodLen - dy * dy));
    const pistonY = crankY;

    // Cylinder sleeve behind piston
    const cylW = crankR * 2.4;
    const cylH = shaftH * 2.1;
    const cylX = crankX + rodLen - crankR * 1.25;
    ctx.fillStyle = "rgba(12, 16, 28, 0.85)";
    ctx.strokeStyle = "rgba(0, 212, 255, 0.4)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(cylX, pistonY - cylH / 2, cylW, cylH, 5);
    ctx.fill();
    ctx.stroke();

    // Sliding brass piston
    const pisW = Math.max(18, crankR * 0.95);
    const pisH = cylH * 0.72;
    const pisGrad = ctx.createLinearGradient(pistonX - pisW / 2, pistonY - pisH / 2, pistonX - pisW / 2, pistonY + pisH / 2);
    pisGrad.addColorStop(0, "#ffe484");
    pisGrad.addColorStop(0.5, "#c9962f");
    pisGrad.addColorStop(1, "#5c3c0e");
    ctx.fillStyle = pisGrad;
    ctx.strokeStyle = "rgba(255, 232, 150, 0.65)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(pistonX - pisW / 2, pistonY - pisH / 2, pisW, pisH, 4);
    ctx.fill();
    ctx.stroke();

    // Rotating crank wheel / flywheel
    const wheelGrad = ctx.createRadialGradient(crankX - 4, crankY - 4, 2, crankX, crankY, crankR * 1.35);
    wheelGrad.addColorStop(0, "#ffe484");
    wheelGrad.addColorStop(0.55, "#b38328");
    wheelGrad.addColorStop(1, "#3b2609");
    ctx.beginPath();
    ctx.arc(crankX, crankY, crankR * 1.28, 0, Math.PI * 2);
    ctx.fillStyle = wheelGrad;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "rgba(168, 85, 247, 0.55)";
    ctx.stroke();

    // Inner recessed ring on crank wheel
    ctx.beginPath();
    ctx.arc(crankX, crankY, crankR * 0.85, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(10, 12, 22, 0.78)";
    ctx.fill();

    // Crank arm from center to crank pin
    ctx.strokeStyle = "#f2c86b";
    ctx.lineWidth = Math.max(6, shaftH * 0.52);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(crankX, crankY);
    ctx.lineTo(pinX, pinY);
    ctx.stroke();

    // Connecting rod (crank pin -> piston)
    ctx.strokeStyle = "#d9b04c";
    ctx.lineWidth = Math.max(5, shaftH * 0.38);
    ctx.beginPath();
    ctx.moveTo(pinX, pinY);
    ctx.lineTo(pistonX, pistonY);
    ctx.stroke();

    // Glowing neon pivot pins
    for (const [px, py, color] of [
      [crankX, crankY, "#a855f7"],
      [pinX, pinY, "#00e5ff"],
      [pistonX, pistonY, "#00e5ff"],
    ]) {
      ctx.beginPath();
      ctx.arc(px, py, Math.max(4, shaftH * 0.28), 0, Math.PI * 2);
      ctx.fillStyle = "#0b0f1a";
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = color;
      ctx.stroke();
    }

    ctx.restore();
  }

  function loop(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    update(dt);
    render();
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
})();

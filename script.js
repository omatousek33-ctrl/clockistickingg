const lifespan = 80;
const childhoodAmnesiaAge = 4;
const ageSlider = document.querySelector("#age");
const life = document.querySelector("#life");
const backgroundAudio = document.querySelector("#background-audio");
const themeColor = document.querySelector('meta[name="theme-color"]');
const agePreview = document.querySelector("#age-preview");
const openingScreen = document.querySelector("#opening-screen");
const liquid = document.querySelector(".liquid");
const liquidFill = document.querySelector("#liquid-fill");
const reading = document.querySelector(".reading");
const clockProgressReadout = document.querySelector("#clock-progress");
const clockFace = document.querySelector(".life-clock");
const clockTrail = document.querySelector("#clock-trail");
const clockHand = document.querySelector("#clock-hand");
const clockMilestones = document.querySelectorAll(".clock-milestone");
const blinkCamera = document.querySelector("#blink-camera");
const prefersReducedMotion =
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
let activePointerId = null;
let lastPointerAngle = null;
let dragProgress = 0;
let wheelAgeRemainder = 0;
let currentAge = Number(ageSlider.value);
let displayedClockProgress = 0;
let targetClockProgress = 0;
let displayedHandProgress = 0;
const clockTrailPoints = [];
let lastClockTrailPoint = null;
let clockHandAnchorVelocity = 0;
let clockHandFrame = null;
let lastClockFrameTime = 0;
let clockHandBend = 0;
let clockHandBendVelocity = 0;
let liquidProgress = 0;
let targetLiquidProgress = 0;
let liquidPhase = 0;
let liquidFrame = null;
let lastLiquidFrameTime = 0;
let handTipWasSubmerged = null;
let previousHandTipY = null;
let liquidSplashPosition = 0.5;
let liquidSplashStrength = 0;
let liquidSplashAge = 0;
let liquidSplashDirection = 1;
let lastHapticAge = Math.round(Number(ageSlider.value));
let audioContext = null;
let audioGain = null;
let audioLevel = 1;
let idleShowcaseTimer = null;
let showcaseFrame = null;
let showcaseStartedAt = null;
let lastShowcaseFrameAt = 0;
let showcaseFrom = 0;
let showcaseTo = lifespan;
let showcaseDuration = 30000;
let blinkDetector = null;
let blinkVideoStream = null;
let blinkAnimationFrame = null;
let lastBlinkVideoTime = -1;
let lastBlinkDetectionAt = -Infinity;
let blinkDetectionActive = false;
let eyesWereOpen = false;
let isReadingAge = true;
let initialBlinkSeen = false;
let ageEstimateReady = false;
const maxClockTrailPoints = 1200;
const clockTrailPointSpacing = 1.5;
const liquidFrameInterval = 1000 / 60;
const blinkDetectionInterval = 1000 / 60;
const showcaseFrameInterval = 1000 / 60;
const ageModelUrl =
  "https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1.7.15/model/";

function livedFraction(age) {
  if (age <= childhoodAmnesiaAge) return 0;
  return Math.min(
    1,
    Math.log(age / childhoodAmnesiaAge) / Math.log(lifespan / childhoodAmnesiaAge),
  );
}

function liquidPath(progress, phase) {
  const squareSize = Math.min(window.innerWidth, window.innerHeight);
  const viewportWidth = (window.innerWidth / squareSize) * 1000;
  const viewportHeight = (window.innerHeight / squareSize) * 1000;
  const left = (1000 - viewportWidth) / 2;
  const top = (1000 - viewportHeight) / 2;
  const right = left + viewportWidth;
  const bottom = top + viewportHeight;
  const surfaceY = top + 1000 * (1 - progress);
  const amplitude = Math.min(24, 400 * progress, 400 * (1 - progress));
  const points = [];
  const segments = Math.ceil((32 * viewportWidth) / 1000);

  for (let index = 0; index <= segments; index++) {
    const x = left + (viewportWidth * index) / segments;
    const position = ((x - left) / 1000) * Math.PI * 2;
    const wave =
      Math.sin(position * 1.6 + phase) * 0.65 +
      Math.sin(position * 3.1 - phase * 0.8) * 0.35;
    const splashDistance = Math.abs(x - (left + liquidSplashPosition * viewportWidth));
    const crestDistance = splashDistance - liquidSplashAge * 50;
    const splashWave =
      liquidSplashStrength *
      Math.exp(-splashDistance / 95) *
      (liquidSplashDirection *
        Math.exp(-(crestDistance * crestDistance) / (18 * 18)) *
        36 +
        Math.sin(splashDistance * 0.15 - liquidSplashAge * 19) * 10);
    points.push({ x, y: surfaceY + wave * amplitude + splashWave });
  }

  let path = `M${points[0].x},${points[0].y}`;
  for (let index = 1; index < points.length; index++) {
    const previous = points[index - 1];
    const current = points[index];
    const middleX = (previous.x + current.x) / 2;
    const middleY = (previous.y + current.y) / 2;
    path += ` Q${previous.x},${previous.y} ${middleX},${middleY}`;
  }
  const lastPoint = points[points.length - 1];
  return `${path} L${right},${lastPoint.y} L${right},${bottom} L${left},${bottom} Z`;
}

function renderLiquid() {
  const squareSize = Math.min(window.innerWidth, window.innerHeight);
  const viewportWidth = (window.innerWidth / squareSize) * 1000;
  const viewportHeight = (window.innerHeight / squareSize) * 1000;
  const left = (1000 - viewportWidth) / 2;
  const top = (1000 - viewportHeight) / 2;
  liquid.setAttribute("viewBox", `${left} ${top} ${viewportWidth} ${viewportHeight}`);
  liquidFill.setAttribute("d", liquidPath(liquidProgress, liquidPhase));
}

function updateHandLiquidContact(endX, endY) {
  const clockRect = clockFace.getBoundingClientRect();
  const squareSize = Math.min(window.innerWidth, window.innerHeight);
  if (clockRect.width === 0 || squareSize === 0) return;

  const tipX = clockRect.left + (endX / 600) * clockRect.width;
  const tipY = clockRect.top + (endY / 600) * clockRect.height;
  const surfaceY = (window.innerHeight - squareSize) / 2 + squareSize * (1 - liquidProgress);
  const isSubmerged = tipY > surfaceY;
  const handDirection =
    previousHandTipY === null ? 0 : Math.sign(tipY - previousHandTipY);
  previousHandTipY = tipY;

  if (handTipWasSubmerged === null) {
    handTipWasSubmerged = isSubmerged;
    return;
  }
  if (isSubmerged === handTipWasSubmerged) return;

  handTipWasSubmerged = isSubmerged;
  if (prefersReducedMotion) return;

  liquidSplashDirection = handDirection || (isSubmerged ? 1 : -1);
  liquidSplashPosition = Math.max(0, Math.min(1, tipX / window.innerWidth));
  liquidSplashStrength = Math.min(1, liquidSplashStrength + 0.85);
  liquidSplashAge = 0;
  animateSplashImpact(liquidSplashDirection);
  if (liquidFrame === null) {
    lastLiquidFrameTime = 0;
    liquidFrame = window.requestAnimationFrame(drawLiquidFrame);
  }
}

function animateSplashImpact(direction) {
  life.style.setProperty("--splash-shift", direction < 0 ? "-7px" : "7px");
  life.style.setProperty("--splash-settle-shift", direction < 0 ? "-2px" : "2px");
  life.style.setProperty("--number-splash-shift", direction < 0 ? "-4px" : "4px");
  life.style.setProperty("--number-settle-shift", direction < 0 ? "-1px" : "1px");
  clockFace.classList.remove("is-splashing");
  reading.classList.remove("is-splashing");
  void clockFace.offsetWidth;
  clockFace.classList.add("is-splashing");
  reading.classList.add("is-splashing");
}

function setLiquidLevel(progress) {
  targetLiquidProgress = progress;

  if (prefersReducedMotion) {
    liquidProgress = progress;
    renderLiquid();
    return;
  }
  if (liquidFrame !== null) return;
  if (Math.abs(targetLiquidProgress - liquidProgress) < 0.00001) {
    renderLiquid();
    return;
  }

  lastLiquidFrameTime = 0;
  liquidFrame = window.requestAnimationFrame(drawLiquidFrame);
}

function drawLiquidFrame(timestamp) {
  if (lastLiquidFrameTime > 0 &&
      timestamp - lastLiquidFrameTime < liquidFrameInterval) {
    liquidFrame = window.requestAnimationFrame(drawLiquidFrame);
    return;
  }
  const elapsed =
    lastLiquidFrameTime === 0 ? liquidFrameInterval / 1000 : (timestamp - lastLiquidFrameTime) / 1000;
  const delta = Math.min(elapsed, liquidFrameInterval / 1000);
  lastLiquidFrameTime = timestamp;
  liquidSplashAge += delta;
  liquidSplashStrength *= Math.exp(-3.2 * delta);
  liquidProgress +=
    (targetLiquidProgress - liquidProgress) * (1 - Math.exp(-4.5 * delta));
  // Both phase-scaled waves repeat after 10π, avoiding a jump at phase wrap.
  liquidPhase = (liquidPhase + delta * 0.7) % (Math.PI * 10);

  const progressSettled = Math.abs(targetLiquidProgress - liquidProgress) < 0.0004;
  if (progressSettled) {
    liquidProgress = targetLiquidProgress;
  }

  renderLiquid();
  if (progressSettled && liquidSplashStrength < 0.015) {
    liquidSplashStrength = 0;
    liquidFrame = null;
    lastLiquidFrameTime = 0;
    return;
  }
  liquidFrame = window.requestAnimationFrame(drawLiquidFrame);
}

function updateClockHand(progress) {
  targetClockProgress = progress;
  if (prefersReducedMotion) {
    displayedClockProgress = progress;
    displayedHandProgress = progress;
    clockHandAnchorVelocity = 0;
    renderClockHand(displayedHandProgress, clockHandBend);
    return;
  }
  if (clockHandFrame !== null) return;
  if (Math.abs(targetClockProgress - displayedClockProgress) < 0.00001) {
    renderClockHand(displayedHandProgress, clockHandBend);
    return;
  }
  lastClockFrameTime = 0;
  clockHandFrame = window.requestAnimationFrame(drawClockHandFrame);
}

function drawClockHandFrame(timestamp) {
  const elapsed = lastClockFrameTime === 0 ? 1 / 60 : (timestamp - lastClockFrameTime) / 1000;
  const delta = Math.min(elapsed, 1 / 30);
  lastClockFrameTime = timestamp;
  displayedClockProgress +=
    (targetClockProgress - displayedClockProgress) * (1 - Math.exp(-18 * delta));

  const progressSettled = Math.abs(targetClockProgress - displayedClockProgress) < 0.0003;
  if (progressSettled) {
    displayedClockProgress = targetClockProgress;
  }

  const handTargetProgress = displayedClockProgress;
  const previousHandProgress = displayedHandProgress;
  const handAcceleration =
    (handTargetProgress - displayedHandProgress) * 46 - clockHandAnchorVelocity * 12.5;
  clockHandAnchorVelocity += handAcceleration * delta;
  displayedHandProgress += clockHandAnchorVelocity * delta;
  const handSettled =
    Math.abs(handTargetProgress - displayedHandProgress) < 0.0003 &&
    Math.abs(clockHandAnchorVelocity) < 0.0003;
  if (handSettled) {
    displayedHandProgress = handTargetProgress;
    clockHandAnchorVelocity = 0;
  }

  const handProgressVelocity = (displayedHandProgress - previousHandProgress) / delta;
  const windTarget = Math.max(-48, Math.min(48, handProgressVelocity * Math.PI * 2 * 5.5));
  const bendAcceleration = (windTarget - clockHandBend) * 46 - clockHandBendVelocity * 12.5;
  clockHandBendVelocity += bendAcceleration * delta;
  clockHandBend += clockHandBendVelocity * delta;
  const bendSettled =
    Math.abs(windTarget - clockHandBend) < 0.08 && Math.abs(clockHandBendVelocity) < 0.08;

  renderClockHand(displayedHandProgress, clockHandBend);
  if (progressSettled && handSettled && bendSettled) {
    clockHandFrame = null;
    lastClockFrameTime = 0;
    return;
  }

  clockHandFrame = window.requestAnimationFrame(drawClockHandFrame);
}

function renderClockHand(progress, bend = clockHandBend) {
  const angle = ((270 + progress * 360) * Math.PI) / 180;
  const startRadius = 80;
  const handLength = 194;
  const directionX = Math.cos(angle);
  const directionY = Math.sin(angle);
  const tangentX = -directionY;
  const tangentY = directionX;
  const controlRadius = startRadius + (handLength - startRadius) * 0.55;
  const startX = 300 + directionX * startRadius;
  const startY = 300 + directionY * startRadius;
  const controlX = 300 + directionX * controlRadius + tangentX * bend;
  const controlY = 300 + directionY * controlRadius + tangentY * bend;
  const endX = 300 + directionX * handLength;
  const endY = 300 + directionY * handLength;
  updateHandLiquidContact(endX, endY);
  const handSide = (t, side) => {
    const inverseT = 1 - t;
    const x = inverseT ** 2 * startX + 2 * inverseT * t * controlX + t ** 2 * endX;
    const y = inverseT ** 2 * startY + 2 * inverseT * t * controlY + t ** 2 * endY;
    const derivativeX = 2 * inverseT * (controlX - startX) + 2 * t * (endX - controlX);
    const derivativeY = 2 * inverseT * (controlY - startY) + 2 * t * (endY - controlY);
    const tangentLength = Math.hypot(derivativeX, derivativeY);
    const halfWidth = 3 + 2 * t;
    return [
      x - (derivativeY / tangentLength) * halfWidth * side,
      y + (derivativeX / tangentLength) * halfWidth * side,
    ];
  };
  const handSteps = 24;
  const handSideA = Array.from({ length: handSteps + 1 }, (_, step) =>
    handSide(step / handSteps, 1),
  );
  const handSideB = Array.from({ length: handSteps + 1 }, (_, step) =>
    handSide(step / handSteps, -1),
  ).reverse();
  const outline = [...handSideA, ...handSideB]
    .map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`)
    .join(" L");
  const handPath = `M${outline} Z`;
  clockHand.setAttribute("d", handPath);
  extendClockTrail(endX, endY, progress);
  clockProgressReadout.textContent = `${Math.round(progress * 100)}%`;
  for (const milestone of clockMilestones) {
    const threshold = Number(milestone.dataset.progress);
    milestone.classList.toggle(
      "is-visible",
      threshold === 0 ? progress > 0 : progress >= threshold,
    );
  }
}

function extendClockTrail(x, y, progress) {
  while (
    clockTrailPoints.length > 0 &&
    clockTrailPoints[clockTrailPoints.length - 1].progress > progress
  ) {
    clockTrailPoints.pop();
  }
  lastClockTrailPoint = clockTrailPoints[clockTrailPoints.length - 1] ?? null;

  const point = { x, y, progress };
  if (
    lastClockTrailPoint !== null &&
    Math.hypot(x - lastClockTrailPoint.x, y - lastClockTrailPoint.y) < clockTrailPointSpacing
  ) {
    renderClockTrail(x, y);
    return;
  }

  clockTrailPoints.push(point);
  lastClockTrailPoint = point;
  if (clockTrailPoints.length > maxClockTrailPoints) {
    clockTrailPoints.shift();
  }

  renderClockTrail(x, y);
}

function renderClockTrail(x, y) {
  if (clockTrailPoints.length === 0) return;

  const firstPoint = clockTrailPoints[0];
  let path = `M${firstPoint.x.toFixed(2)},${firstPoint.y.toFixed(2)}`;
  for (let index = 1; index < clockTrailPoints.length - 1; index++) {
    const point = clockTrailPoints[index];
    const nextPoint = clockTrailPoints[index + 1];
    const middleX = (point.x + nextPoint.x) / 2;
    const middleY = (point.y + nextPoint.y) / 2;
    path += ` Q${point.x.toFixed(2)},${point.y.toFixed(2)} ${middleX.toFixed(2)},${middleY.toFixed(2)}`;
  }
  const lastPoint = clockTrailPoints[clockTrailPoints.length - 1];
  path += ` L${lastPoint.x.toFixed(2)},${lastPoint.y.toFixed(2)} L${x.toFixed(2)},${y.toFixed(2)}`;
  clockTrail.setAttribute("d", path);
}

function updateInterfaceFade(age) {
  const fade = Math.max(0, Math.min(1, (age - lifespan * 0.9) / (lifespan * 0.1)));
  const opacity = 1 - fade;
  const red = Math.round(11 * opacity).toString(16).padStart(2, "0");
  const green = Math.round(12 * opacity).toString(16).padStart(2, "0");
  const blue = Math.round(16 * opacity).toString(16).padStart(2, "0");
  const color = `#${red}${green}${blue}`;

  life.style.setProperty("--ui-opacity", opacity.toFixed(3));
  document.body.style.backgroundColor = color;
  themeColor.setAttribute("content", color);
}

function updateReading(
  pauseWhenSilent = true,
  age = Number(ageSlider.value),
  displayedAge = Math.round(age),
) {
  currentAge = age;
  const lived = livedFraction(age);
  const ageFraction = age / lifespan;
  const ageWeight = 360 + ageFraction * 340;

  life.style.setProperty("--age-weight", ageWeight.toFixed(1));
  updateInterfaceFade(age);
  if (!isReadingAge) {
    agePreview.textContent = String(displayedAge);
  }
  ageSlider.setAttribute("aria-valuetext", `${displayedAge} years`);
  setLiquidLevel(lived);
  updateClockHand(livedFraction(displayedAge));

  setAudioLevel(1 - ageFraction);
  if (audioLevel === 0 && pauseWhenSilent) {
    backgroundAudio.pause();
  }
}

function finishAgeReading() {
  if (!isReadingAge) return;

  isReadingAge = false;
  stopBlinkDetection();
  agePreview.setAttribute("aria-label", "Age in years");
  agePreview.setAttribute("aria-busy", "false");
  updateReading();

  openingScreen.classList.add("is-leaving");
  window.setTimeout(() => {
    openingScreen.setAttribute("aria-hidden", "true");
  }, 800);
}

function updateAudio() {
  if (audioLevel <= 0) return;

  initializeAudioGain();
  if (audioContext && audioContext.state !== "running") {
    audioContext.resume().catch((error) => {
      console.error("Unable to resume the background audio context:", error);
    });
  }

  if (backgroundAudio.paused) {
    backgroundAudio.play().catch((error) => {
      console.error("Unable to play the background audio:", error);
    });
  }
}

function setAudioLevel(level) {
  audioLevel = level;
  backgroundAudio.volume = level;
  if (audioGain) {
    audioGain.gain.value = level;
  }
}

function initializeAudioGain() {
  if (audioGain) return;

  const AudioContext = window.AudioContext || window.webkitAudioContext;
  if (!AudioContext) return;

  try {
    audioContext = new AudioContext();
    const source = audioContext.createMediaElementSource(backgroundAudio);
    audioGain = audioContext.createGain();
    source.connect(audioGain);
    audioGain.connect(audioContext.destination);
    audioGain.gain.value = audioLevel;
  } catch (error) {
    console.error("Unable to initialize background audio volume control:", error);
    audioContext = null;
    audioGain = null;
  }
}

function playBlinkClick() {
  initializeAudioGain();
  if (!audioContext) return;

  const play = () => {
    if (audioContext.state !== "running") return;

    const duration = 0.022;
    const buffer = audioContext.createBuffer(
      1,
      Math.ceil(audioContext.sampleRate * duration),
      audioContext.sampleRate,
    );
    const samples = buffer.getChannelData(0);
    for (let index = 0; index < samples.length; index++) {
      samples[index] = (Math.random() * 2 - 1) * (1 - index / samples.length);
    }

    const source = audioContext.createBufferSource();
    const filter = audioContext.createBiquadFilter();
    const envelope = audioContext.createGain();
    const startTime = audioContext.currentTime;
    source.buffer = buffer;
    filter.type = "highpass";
    filter.frequency.value = 1600;
    envelope.gain.setValueAtTime(0.12, startTime);
    envelope.gain.exponentialRampToValueAtTime(0.001, startTime + duration);
    source.connect(filter);
    filter.connect(envelope);
    envelope.connect(audioContext.destination);
    source.start(startTime);
    source.stop(startTime + duration);
  };

  if (audioContext.state === "running") {
    play();
  } else {
    audioContext.resume().then(play).catch(() => {});
  }
}

function vibrateForAgeChange(age) {
  const roundedAge = Math.round(age);
  if (roundedAge === lastHapticAge) return;

  lastHapticAge = roundedAge;
  if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
    navigator.vibrate(8);
  }
}

function handleAgeChange() {
  resetIdleShowcase();
  updateReading();
  vibrateForAgeChange(Number(ageSlider.value));
  updateAudio();
}

function stopBlinkDetection() {
  blinkDetectionActive = false;
  if (blinkAnimationFrame !== null) {
    window.cancelAnimationFrame(blinkAnimationFrame);
    blinkAnimationFrame = null;
  }
  if (blinkVideoStream !== null) {
    blinkVideoStream.getTracks().forEach((track) => track.stop());
    blinkVideoStream = null;
  }
  blinkCamera.srcObject = null;
  blinkDetector?.close();
  blinkDetector = null;
  lastBlinkVideoTime = -1;
  lastBlinkDetectionAt = -Infinity;
  eyesWereOpen = false;
}

async function startBlinkDetection() {
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
    console.error("Blink detection requires camera access on a secure connection.");
    finishAgeReading();
    return;
  }

  let stream = null;

  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: "user",
        width: { ideal: 320 },
        height: { ideal: 240 },
        frameRate: { ideal: 60, max: 60 },
      },
    });
    blinkVideoStream = stream;
    blinkCamera.srcObject = stream;
    await blinkCamera.play();

    const visionModule = await import(
      "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/+esm"
    );
    const vision = await visionModule.FilesetResolver.forVisionTasks(
      "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm",
    );
    blinkDetector = await visionModule.FaceLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath:
          "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task",
      },
      runningMode: "VIDEO",
      numFaces: 1,
      outputFaceBlendshapes: true,
    });

    blinkDetectionActive = true;
    lastBlinkDetectionAt = -Infinity;
    blinkAnimationFrame = window.requestAnimationFrame(detectBlinkFrame);
    void estimateApparentAge();
  } catch (error) {
    stopBlinkDetection();
    finishAgeReading();
    console.error("Unable to start blink detection:", error);
  }
}

async function estimateApparentAge() {
  try {
    const faceApi = await import(
      "https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1.7.15/dist/face-api.esm.js"
    );
    await faceApi.tf.ready();
    await faceApi.nets.tinyFaceDetector.loadFromUri(ageModelUrl);
    await faceApi.nets.ageGenderNet.loadFromUri(ageModelUrl);

    const estimates = [];
    for (let attempt = 0; attempt < 8 && estimates.length < 3; attempt++) {
      if (!blinkDetectionActive) return;
      if (blinkCamera.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
        await new Promise((resolve) => window.setTimeout(resolve, 300));
        continue;
      }

      const result = await faceApi
        .detectSingleFace(
          blinkCamera,
          new faceApi.TinyFaceDetectorOptions({ inputSize: 160, scoreThreshold: 0.5 }),
        )
        .withAgeAndGender();
      if (result && Number.isFinite(result.age)) estimates.push(result.age);
      if (estimates.length < 3) {
        await new Promise((resolve) => window.setTimeout(resolve, 300));
      }
    }

    if (!blinkDetectionActive) return;
    if (estimates.length === 0) {
      console.warn("No face was detected for the apparent-age estimate.");
      ageEstimateReady = true;
      if (initialBlinkSeen) finishAgeReading();
      return;
    }

    estimates.sort((first, second) => first - second);
    const guessedAge = Math.max(
      0,
      Math.min(lifespan, Math.round(estimates[Math.floor(estimates.length / 2)])),
    );
    ageSlider.value = String(guessedAge);
    ageEstimateReady = true;
    if (initialBlinkSeen) finishAgeReading();
  } catch (error) {
    console.error("Unable to estimate apparent age:", error);
    ageEstimateReady = true;
    if (initialBlinkSeen) finishAgeReading();
  }
}

function detectBlinkFrame(timestamp) {
  if (!blinkDetectionActive) return;

  if (timestamp - lastBlinkDetectionAt >= blinkDetectionInterval) {
    lastBlinkDetectionAt = timestamp;

    try {
      if (blinkCamera.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA &&
          blinkCamera.currentTime !== lastBlinkVideoTime) {
        lastBlinkVideoTime = blinkCamera.currentTime;
        const result = blinkDetector.detectForVideo(blinkCamera, timestamp);
        const categories = result.faceBlendshapes?.[0]?.categories ?? [];
        const scores = new Map(
          categories.map(({ categoryName, score }) => [categoryName, score]),
        );
        if (result.faceLandmarks.length === 0) {
          eyesWereOpen = false;
        } else if (scores.has("eyeBlinkLeft") && scores.has("eyeBlinkRight")) {
          const leftEyeClosed = scores.get("eyeBlinkLeft");
          const rightEyeClosed = scores.get("eyeBlinkRight");

          if (leftEyeClosed < 0.25 && rightEyeClosed < 0.25) {
            eyesWereOpen = true;
          } else if (eyesWereOpen && leftEyeClosed > 0.65 && rightEyeClosed > 0.65) {
            eyesWereOpen = false;
            playBlinkClick();
            if (!initialBlinkSeen) {
              initialBlinkSeen = true;
              if (ageEstimateReady) finishAgeReading();
            }
          }
        }
      }
    } catch (error) {
      stopBlinkDetection();
      finishAgeReading();
      console.error("Blink detection failed:", error);
      return;
    }
  }

  if (!blinkDetectionActive) return;
  blinkAnimationFrame = window.requestAnimationFrame(detectBlinkFrame);
}

function resetIdleShowcase() {
  window.clearTimeout(idleShowcaseTimer);

  if (showcaseFrame !== null) {
    window.cancelAnimationFrame(showcaseFrame);
    showcaseFrame = null;
    reading.setAttribute("aria-live", "polite");
  }
  if (isReadingAge) return;

  idleShowcaseTimer = window.setTimeout(startIdleShowcase, 4000);
}

function startIdleShowcase() {
  if (prefersReducedMotion) return;

  showcaseFrom = Math.round(currentAge);
  showcaseTo = showcaseFrom >= lifespan ? 0 : lifespan;
  showcaseDuration = Math.abs(showcaseTo - showcaseFrom) * 1000;
  showcaseStartedAt = null;
  lastShowcaseFrameAt = 0;

  reading.setAttribute("aria-live", "off");
  showcaseFrame = window.requestAnimationFrame(animateIdleShowcase);
}

function animateIdleShowcase(timestamp) {
  if (showcaseStartedAt === null) showcaseStartedAt = timestamp;
  if (timestamp - lastShowcaseFrameAt < showcaseFrameInterval) {
    showcaseFrame = window.requestAnimationFrame(animateIdleShowcase);
    return;
  }
  lastShowcaseFrameAt = timestamp;

  const progress = Math.min(1, (timestamp - showcaseStartedAt) / showcaseDuration);
  const yearsElapsed = Math.min(
    Math.abs(showcaseTo - showcaseFrom),
    Math.floor((timestamp - showcaseStartedAt) / 1000),
  );
  const displayedAge = showcaseFrom + Math.sign(showcaseTo - showcaseFrom) * yearsElapsed;
  const age = showcaseFrom + (showcaseTo - showcaseFrom) * progress;
  const ageValue = displayedAge.toFixed(1);
  if (ageSlider.value !== ageValue) {
    ageSlider.value = ageValue;
  }
  updateReading(false, age, displayedAge);

  if (progress === 1) {
    showcaseFrom = showcaseTo;
    showcaseTo = showcaseTo === 0 ? lifespan : 0;
    showcaseStartedAt = timestamp;
    showcaseDuration = Math.abs(showcaseTo - showcaseFrom) * 1000;
  }

  showcaseFrame = window.requestAnimationFrame(animateIdleShowcase);
}

ageSlider.addEventListener("input", handleAgeChange);
ageSlider.addEventListener("focus", resetIdleShowcase);
window.addEventListener("resize", renderLiquid);
window.addEventListener("pagehide", stopBlinkDetection);

function pointerAngle(event) {
  const rect = clockFace.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return null;

  const x = event.clientX - rect.left - rect.width / 2;
  const y = event.clientY - rect.top - rect.height / 2;
  return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
}

function ageForLivedFraction(progress) {
  if (progress <= 0) return 0;
  return childhoodAmnesiaAge * Math.exp(progress * Math.log(lifespan / childhoodAmnesiaAge));
}

function startHandDrag(event) {
  if (event.target !== clockHand || (event.button !== undefined && event.button !== 0)) return;
  const angle = pointerAngle(event);
  if (angle === null) return;

  event.preventDefault();
  activePointerId = event.pointerId;
  lastPointerAngle = angle;
  dragProgress = livedFraction(currentAge);
  clockFace.setPointerCapture(activePointerId);
  clockFace.classList.add("is-dragging");
  resetIdleShowcase();
}

function dragHand(event) {
  if (event.pointerId !== activePointerId) return;
  const angle = pointerAngle(event);
  if (angle === null) return;

  event.preventDefault();
  let angleChange = angle - lastPointerAngle;
  if (angleChange > 180) angleChange -= 360;
  if (angleChange < -180) angleChange += 360;
  lastPointerAngle = angle;
  dragProgress = Math.max(0, Math.min(1, dragProgress + angleChange / 360));
  ageSlider.value = ageForLivedFraction(dragProgress).toFixed(1);
  handleAgeChange();
}

function stopHandDrag(event) {
  if (event.pointerId !== activePointerId) return;
  activePointerId = null;
  lastPointerAngle = null;
  clockFace.classList.remove("is-dragging");
  if (clockFace.hasPointerCapture(event.pointerId)) {
    clockFace.releasePointerCapture(event.pointerId);
  }
}

function handleWheel(event) {
  event.preventDefault();
  resetIdleShowcase();
  wheelAgeRemainder += event.deltaY * 0.01;
  const ageChange = Math.trunc(wheelAgeRemainder * 10) / 10;
  if (ageChange === 0) return;

  wheelAgeRemainder -= ageChange;
  const currentSliderAge = Number(ageSlider.value);
  const nextAge = Math.max(0, Math.min(lifespan, currentSliderAge + ageChange));
  if (nextAge === currentSliderAge) {
    wheelAgeRemainder = 0;
    return;
  }

  ageSlider.value = nextAge.toFixed(1);
  handleAgeChange();
}

clockFace.addEventListener("pointerdown", startHandDrag);
clockFace.addEventListener("pointermove", dragHand);
clockFace.addEventListener("pointerup", stopHandDrag);
clockFace.addEventListener("pointercancel", stopHandDrag);
life.addEventListener("wheel", handleWheel, { passive: false });

ageSlider.addEventListener("keydown", resetIdleShowcase);

updateReading();
resetIdleShowcase();
startBlinkDetection();

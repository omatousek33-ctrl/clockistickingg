const lifespan = 80;
const childhoodAmnesiaAge = 4;
const ageSlider = document.querySelector("#age");
const life = document.querySelector("#life");
const backgroundAudio = document.querySelector("#background-audio");
const themeColor = document.querySelector('meta[name="theme-color"]');
const agePreview = document.querySelector("#age-preview");
const liquidFill = document.querySelector("#liquid-fill");
const reading = document.querySelector(".reading");
const clockFace = document.querySelector(".life-clock");
const clockMarks = document.querySelector("#clock-marks");
const clockHand = document.querySelector("#clock-hand");
const prefersReducedMotion =
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
let activePointerId = null;
let lastPointerAngle = null;
let dragProgress = 0;
let wheelAgeRemainder = 0;
let seamLabel = null;
let seamIsAtEnd = false;
let seamLabelTimer = null;
let currentAge = Number(ageSlider.value);
const clockMarksByPercent = new Map();
const clockLabelsByPercent = new Map();
let displayedClockProgress = 0;
let targetClockProgress = 0;
let displayedHandProgress = 0;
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
let lastHapticAge = Math.round(Number(ageSlider.value));
let audioContext = null;
let audioGain = null;
let audioLevel = 1;
let idleShowcaseTimer = null;
let showcaseFrame = null;
let showcaseStartedAt = null;
let showcaseFrom = 0;
let showcaseTo = lifespan;
let showcaseDuration = 30000;

function livedFraction(age) {
  if (age <= childhoodAmnesiaAge) return 0;
  return Math.min(
    1,
    Math.log(age / childhoodAmnesiaAge) / Math.log(lifespan / childhoodAmnesiaAge),
  );
}

function liquidPath(progress, phase) {
  const surfaceY = 1000 * (1 - progress);
  const amplitude = Math.min(24, 400 * progress, 400 * (1 - progress));
  const points = [];
  const segments = 48;

  for (let index = 0; index <= segments; index++) {
    const x = (1000 * index) / segments;
    const position = (x / 1000) * Math.PI * 2;
    const wave =
      Math.sin(position * 1.6 + phase) * 0.65 +
      Math.sin(position * 3.1 - phase * 0.8) * 0.35;
    points.push({ x, y: surfaceY + wave * amplitude });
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
  return `${path} L1000,${lastPoint.y} L1000,1000 L0,1000 Z`;
}

function renderLiquid() {
  liquidFill.setAttribute("d", liquidPath(liquidProgress, liquidPhase));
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
  const elapsed = lastLiquidFrameTime === 0 ? 1 / 60 : (timestamp - lastLiquidFrameTime) / 1000;
  const delta = Math.min(elapsed, 1 / 30);
  lastLiquidFrameTime = timestamp;
  liquidProgress +=
    (targetLiquidProgress - liquidProgress) * (1 - Math.exp(-4.5 * delta));
  // Both phase-scaled waves repeat after 10π, avoiding a jump at phase wrap.
  liquidPhase = (liquidPhase + delta * 0.7) % (Math.PI * 10);

  if (Math.abs(targetLiquidProgress - liquidProgress) < 0.0004) {
    liquidProgress = targetLiquidProgress;
  }
  renderLiquid();

  if (liquidProgress === targetLiquidProgress &&
      (targetLiquidProgress === 0 || targetLiquidProgress === 1)) {
    liquidFrame = null;
    lastLiquidFrameTime = 0;
    return;
  }
  liquidFrame = window.requestAnimationFrame(drawLiquidFrame);
}

function drawClockScale() {
  const namespace = "http://www.w3.org/2000/svg";
  const center = 300;
  const labelRadius = 238;
  const startAngle = 270;
  const angleSweep = 360;

  function pointAt(radius, angle) {
    const radians = (angle * Math.PI) / 180;
    return {
      x: center + Math.cos(radians) * radius,
      y: center + Math.sin(radians) * radius,
    };
  }

  for (let percent = 0; percent < 100; percent += 10) {
    const angle = startAngle + (percent / 100) * angleSweep;
    const labelPoint = pointAt(labelRadius, angle);
    const mark = document.createElementNS(namespace, "g");
    const label = document.createElementNS(namespace, "text");

    mark.setAttribute("class", "clock-mark");
    mark.setAttribute("data-percent", percent);
    label.setAttribute("class", "clock-label");
    label.setAttribute("x", labelPoint.x);
    label.setAttribute("y", labelPoint.y);
    label.setAttribute("text-anchor", "middle");
    label.setAttribute("dominant-baseline", "central");
    label.setAttribute("font-weight", "360");
    if (percent === 0) {
      seamLabel = label;
      label.textContent = "0%";
    } else {
      label.textContent = `${percent}%`;
    }
    mark.append(label);
    clockMarks.append(mark);
    clockMarksByPercent.set(percent, mark);
    clockLabelsByPercent.set(percent, label);
  }

  updateClockLabelSize();
}

function updateClockHand(progress) {
  targetClockProgress = progress;
  if (prefersReducedMotion) {
    displayedClockProgress = progress;
    displayedHandProgress = handAnchorForProgress(progress);
    clockHandAnchorVelocity = 0;
    renderClockHand(displayedHandProgress, clockHandBend, progress);
    return;
  }
  if (clockHandFrame !== null) return;
  if (Math.abs(targetClockProgress - displayedClockProgress) < 0.00001) {
    renderClockHand(displayedHandProgress, clockHandBend, displayedClockProgress);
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

  const handTargetProgress = handAnchorForProgress(displayedClockProgress);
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

  renderClockHand(displayedHandProgress, clockHandBend, displayedClockProgress);
  if (progressSettled && handSettled && bendSettled) {
    clockHandFrame = null;
    lastClockFrameTime = 0;
    return;
  }

  clockHandFrame = window.requestAnimationFrame(drawClockHandFrame);
}

function handAnchorForProgress(progress) {
  return progress >= 1 ? 1 : Math.floor(progress * 10) / 10;
}

function renderClockHand(progress, bend = clockHandBend, labelProgress = progress) {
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
  clockHand.setAttribute("d", `M${outline} Z`);
  updateClockMarks(labelProgress);
}

function updateInterfaceFade(age) {
  const fade = Math.max(0, Math.min(1, (age - lifespan * 0.9) / (lifespan * 0.1)));
  const opacity = 1 - fade;
  const channel = Math.round(opacity * 255).toString(16).padStart(2, "0");
  const color = `#${channel.repeat(3)}`;

  life.style.setProperty("--ui-opacity", opacity.toFixed(3));
  document.body.style.backgroundColor = color;
  themeColor.setAttribute("content", color);
}

function updateClockMarks(progress) {
  const percent = progress * 100;
  const currentMark = percent < 100 ? Math.floor(percent / 10) * 10 : 0;

  for (const [markPercent, mark] of clockMarksByPercent) {
    if (markPercent > 0) {
      const isCurrent = markPercent === currentMark;
      mark.classList.toggle("is-passed", markPercent < percent && !isCurrent);
      const label = clockLabelsByPercent.get(markPercent);
      const text = isCurrent
        ? formatCurrentPercent(percent, markPercent)
        : `${markPercent}%`;
      if (label.textContent !== text) label.textContent = text;
    }

    const weight = markPercent === currentMark ? 800 : 360;
    clockLabelsByPercent.get(markPercent).setAttribute("font-weight", weight.toFixed(1));
  }
  updateSeamLabel(percent);
}

function formatCurrentPercent(percent, markPercent) {
  const displayed = Math.min(markPercent + 9, Math.round(percent));
  return `${displayed}%`;
}

function updateSeamLabel(percent) {
  const isNearEnd = percent > 90;
  if (seamIsAtEnd === isNearEnd) {
    if (!isNearEnd) {
      seamLabel.textContent = percent < 10
        ? formatCurrentPercent(percent, 0)
        : "0%";
    }
    return;
  }

  seamIsAtEnd = isNearEnd;
  if (seamLabelTimer !== null) {
    window.clearTimeout(seamLabelTimer);
    seamLabelTimer = null;
  }
  seamLabel.textContent = "0%";

  if (!isNearEnd) {
    seamLabel.textContent = percent < 10
      ? formatCurrentPercent(percent, 0)
      : "0%";
    return;
  }

  seamLabelTimer = window.setTimeout(() => {
    seamLabelTimer = null;
    if (!seamIsAtEnd) return;

    seamLabel.textContent = "10%";
    seamLabelTimer = window.setTimeout(() => {
      seamLabelTimer = null;
      if (seamIsAtEnd) seamLabel.textContent = "100%";
    }, 90);
  }, 90);
}

function updateClockLabelSize() {
  const renderedWidth = clockFace.getBoundingClientRect().width;
  if (renderedWidth === 0) return;

  const fontSize = (16 * 600) / renderedWidth;
  for (const label of clockMarks.querySelectorAll(".clock-label")) {
    label.setAttribute("font-size", fontSize);
  }
  renderClockHand(displayedHandProgress, clockHandBend, displayedClockProgress);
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
  agePreview.textContent = String(displayedAge);
  ageSlider.setAttribute("aria-valuetext", `${displayedAge} years`);
  setLiquidLevel(lived);
  updateClockHand(livedFraction(displayedAge));

  setAudioLevel(1 - ageFraction);
  if (audioLevel === 0 && pauseWhenSilent) {
    backgroundAudio.pause();
  }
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

function resetIdleShowcase() {
  window.clearTimeout(idleShowcaseTimer);

  if (showcaseFrame !== null) {
    window.cancelAnimationFrame(showcaseFrame);
    showcaseFrame = null;
    reading.setAttribute("aria-live", "polite");
  }

  idleShowcaseTimer = window.setTimeout(startIdleShowcase, 4000);
}

function startIdleShowcase() {
  if (prefersReducedMotion) return;

  showcaseFrom = Math.round(currentAge);
  showcaseTo = showcaseFrom >= lifespan ? 0 : lifespan;
  showcaseDuration = Math.abs(showcaseTo - showcaseFrom) * 1000;
  showcaseStartedAt = null;

  reading.setAttribute("aria-live", "off");
  showcaseFrame = window.requestAnimationFrame(animateIdleShowcase);
}

function animateIdleShowcase(timestamp) {
  if (showcaseStartedAt === null) showcaseStartedAt = timestamp;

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

window.addEventListener("resize", updateClockLabelSize);
drawClockScale();
updateReading();
resetIdleShowcase();

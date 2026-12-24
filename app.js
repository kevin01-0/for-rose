/* ============================================================
   For Rose — After the Rain
   Interactive movie-rain canvas, gentle rain audio & story flow
   ============================================================ */

(() => {
  'use strict';

  const body = document.body;
  const root = document.documentElement;
  const canvas = document.getElementById('rainCanvas');
  const ctx = canvas.getContext('2d');

  // Story content (4 apology notes + final apology message shown inside the same card)
  const APOLOGY_NOTES = [
    "I'm sorry — really, truly sorry. Not just to move on quickly, because you deserve a real apology.",
    "No excuses this time. I hurt you, and I hate that I was the reason behind your silence.",
    "Your feelings matter way more to me than my ego, my stubbornness, or winning an argument.",
    "Words are easy, I know. I don't just want to say sorry — I want to prove it by how I love you.",
    "I'm truly sorry, Rose. Please give me one chance to make things right. ❤️"
  ];

  // Weather targets that smoothly lerp between scenes
  const SCENE_WEATHER = {
    1: { rain: 1.0,  petals: 0.22, sparkles: 0.10, bokeh: 0.90, hearts: 0.0 },
    2: { rain: 0.85, petals: 0.45, sparkles: 0.18, bokeh: 0.85, hearts: 0.0 },
    3: { rain: 0.48, petals: 0.65, sparkles: 0.45, bokeh: 0.80, hearts: 0.0 },
    4: { rain: 0.92, petals: 0.42, sparkles: 0.36, bokeh: 0.88, hearts: 0.0 },
    5: { rain: 0.32, petals: 0.55, sparkles: 0.30, bokeh: 0.72, hearts: 0.0 },
    6: { rain: 0.0,  petals: 0.85, sparkles: 0.95, bokeh: 0.45, hearts: 0.0 },
    7: { rain: 0.36, petals: 0.88, sparkles: 0.85, bokeh: 0.70, hearts: 1.0 }
  };

  let state = {
    scene: 1,
    cardIndex: 0,
    roseProgress: 0,
    roseHolding: false,
    roseBloomed: false,
    hugProgress: 0,
    hugHolding: false,
    hugComplete: false,
    letterOpen: false,
    ending: 'none',
    autoTimer: null
  };

  const weather = { rain: 1.0, petals: 0.22, sparkles: 0.10, bokeh: 0.90, hearts: 0.0 };
  let targetWeather = { ...SCENE_WEATHER[1] };

  // ============================================================
  // DOM References
  // ============================================================
  const scenes = Array.from(document.querySelectorAll('.scene'));
  const dots = Array.from(document.querySelectorAll('.dot'));

  const btnStart = document.getElementById('btnStart');
  const apologyCard = document.getElementById('apologyCard');
  const cardText = document.getElementById('cardText');

  const roseHoldBtn = document.getElementById('roseHoldBtn');
  const roseRingProgress = document.getElementById('roseRingProgress');
  const roseHint = document.getElementById('roseHint');
  const roseSubtitle = document.getElementById('roseSubtitle');

  const hugHoldBtn = document.getElementById('hugHoldBtn');
  const hugBarFill = document.getElementById('hugBarFill');
  const hugHint = document.getElementById('hugHint');
  const hugBtnLabel = document.getElementById('hugBtnLabel');
  const hugSubtitle = document.getElementById('hugSubtitle');

  const openLetterBtn = document.getElementById('openLetterBtn');
  const letterPaper = document.getElementById('letterPaper');
  const btnLetterNext = document.getElementById('btnLetterNext');

  const finaleIcon = document.getElementById('finaleIcon');
  const finaleTitle = document.getElementById('finaleTitle');
  const finaleText = document.getElementById('finaleText');
  const finaleActions = document.getElementById('finaleActions');
  const btnForgive = document.getElementById('btnForgive');
  const btnNeedTime = document.getElementById('btnNeedTime');
  const btnReplay = document.getElementById('btnReplay');

  const rainAudio = document.getElementById('rainAudio');
  const soundToggle = document.getElementById('soundToggle');
  const soundIcon = document.getElementById('soundIcon');

  const RING_CIRCUMFERENCE = 2 * Math.PI * 78; // 490.088

  // ============================================================
  // Persistent Continuous Background Rain Audio Controller
  // Uses user's uploaded file: assets/audio/rain-sound.mp3.mp3
  // Never restarts across page transitions; loops seamlessly at ~35% volume
  // ============================================================
  const RAIN_TARGET_VOLUME = 0.35;
  let soundOn = false;
  let manuallyPaused = false;
  let volumeFadeRaf = null;
  let interactionUnlockBound = false;

  if (rainAudio) {
    rainAudio.loop = true;
    rainAudio.volume = 0;
  }

  function setSoundButtonState(isOn) {
    soundOn = isOn;
    soundToggle.classList.toggle('on', isOn);
    soundToggle.setAttribute('aria-pressed', isOn ? 'true' : 'false');
    soundIcon.textContent = isOn ? '🌧️' : '🔇';
  }

  function fadeRainVolume(targetVol, durationMs = 700, onDone = null) {
    if (!rainAudio) return;
    if (volumeFadeRaf) {
      cancelAnimationFrame(volumeFadeRaf);
      volumeFadeRaf = null;
    }
    const startVol = rainAudio.volume;
    const startTime = performance.now();

    function step(now) {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / durationMs);
      // Smooth ease-in-out
      const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      rainAudio.volume = Math.max(0, Math.min(1, startVol + (targetVol - startVol) * eased));
      if (t < 1) {
        volumeFadeRaf = requestAnimationFrame(step);
      } else {
        volumeFadeRaf = null;
        if (onDone) onDone();
      }
    }

    volumeFadeRaf = requestAnimationFrame(step);
  }

  function startRainAudio(durationMs = 900) {
    if (!rainAudio) return Promise.resolve(false);
    // Do NOT reset currentTime so playback stays seamless
    return rainAudio.play()
      .then(() => {
        setSoundButtonState(true);
        fadeRainVolume(RAIN_TARGET_VOLUME, durationMs);
        removeFirstInteractionUnlock();
        return true;
      })
      .catch(() => {
        // Browser blocked autoplay until first user gesture
        return false;
      });
  }

  function stopRainAudio(durationMs = 500) {
    if (!rainAudio) return;
    setSoundButtonState(false);
    fadeRainVolume(0, durationMs, () => {
      if (!soundOn && rainAudio && !rainAudio.paused) {
        rainAudio.pause();
      }
    });
  }

  function handleFirstInteraction(e) {
    if (manuallyPaused) {
      removeFirstInteractionUnlock();
      return;
    }
    // Let the Rain toggle button control itself directly
    if (e.target && soundToggle.contains(e.target)) return;
    if (rainAudio && rainAudio.paused) {
      startRainAudio(850);
    } else {
      removeFirstInteractionUnlock();
    }
  }

  function bindFirstInteractionUnlock() {
    if (interactionUnlockBound) return;
    interactionUnlockBound = true;
    window.addEventListener('pointerdown', handleFirstInteraction, { passive: true });
    window.addEventListener('touchstart', handleFirstInteraction, { passive: true });
    window.addEventListener('click', handleFirstInteraction, { passive: true });
    window.addEventListener('keydown', handleFirstInteraction, { passive: true });
  }

  function removeFirstInteractionUnlock() {
    if (!interactionUnlockBound) return;
    interactionUnlockBound = false;
    window.removeEventListener('pointerdown', handleFirstInteraction);
    window.removeEventListener('touchstart', handleFirstInteraction);
    window.removeEventListener('click', handleFirstInteraction);
    window.removeEventListener('keydown', handleFirstInteraction);
  }

  // Keep button synced with actual media element state
  if (rainAudio) {
    rainAudio.addEventListener('play', () => {
      if (!soundOn) setSoundButtonState(true);
    });
    rainAudio.addEventListener('pause', () => {
      if (soundOn && manuallyPaused) setSoundButtonState(false);
    });
    rainAudio.addEventListener('error', () => {
      setSoundButtonState(false);
    });

    // Attempt autoplay immediately on load; fallback to first gesture if blocked
    startRainAudio(1200).then((started) => {
      if (!started && !manuallyPaused) {
        bindFirstInteractionUnlock();
      }
    });
  }

  soundToggle.addEventListener('click', () => {
    if (!rainAudio) return;
    if (soundOn && !rainAudio.paused) {
      manuallyPaused = true;
      removeFirstInteractionUnlock();
      stopRainAudio(450);
    } else {
      manuallyPaused = false;
      startRainAudio(650);
    }
  });

  // ============================================================
  // Typewriter Text Animation Helpers (All Story Scenes)
  // ============================================================
  const TW = window.Typewriter;
  const DEFAULT_ROSE_SUBTITLE =
    "I can't rewind what happened, so let me start with this — something small to remind you how precious you are to me.";
  const BLOOMED_ROSE_SUBTITLE =
    "Just like you, Rose — soft, rare, and worth waiting through the rain for.";
  const DEFAULT_HUG_SUBTITLE =
    "I hate when there's distance between us. Even when I'm at fault, you're still the person I want right beside me.";
  const COMPLETE_HUG_SUBTITLE =
    "Thank you for staying under the umbrella with me, Rose.";
  const DEFAULT_FINALE_TITLE = "That's all of it";
  const DEFAULT_FINALE_HTML =
    "No pressure at all, Rose. Take whatever time you need —<br />I'll still be right here.";

  const scene1El = document.querySelector('.scene-1');
  const scene2El = document.querySelector('.scene-2');
  const scene3El = document.querySelector('.scene-3');
  const scene4El = document.querySelector('.scene-4');
  const envelopeWrap = document.getElementById('envelopeWrap');
  const letterInner = letterPaper ? letterPaper.querySelector('.letter-inner') : null;
  const scene7El = document.querySelector('.scene-7');

  let letterTypingActive = false;
  let letterTypingDone = false;
  let hasPlayedInitialScene1 = false;

  function playSceneTypewriter(num) {
    if (!TW) return;
    TW.cancelSequence('scene');

    if (num === 1 && scene1El) {
      hasPlayedInitialScene1 = true;
      TW.sequence(
        'scene',
        [
          { el: scene1El.querySelector('.eyebrow'), speed: 28, afterGap: 90 },
          { el: scene1El.querySelector('.display-title'), speed: 58, afterGap: 110 },
          { el: scene1El.querySelector('.subtitle'), speed: 18, pauseScale: 0.7, keepCursorMs: 520 }
        ],
        { startDelay: 180, prepareAll: true }
      );
    } else if (num === 2 && scene2El) {
      TW.sequence(
        'scene',
        [
          { el: scene2El.querySelector('.eyebrow'), speed: 26, afterGap: 80 },
          { el: scene2El.querySelector('.display-title'), speed: 44, afterGap: 120 },
          { el: cardText, text: APOLOGY_NOTES[state.cardIndex], speed: 20, pauseScale: 0.7, keepCursorMs: 480 }
        ],
        { startDelay: 140, prepareAll: true }
      );
    } else if (num === 3 && scene3El) {
      TW.sequence(
        'scene',
        [
          { el: scene3El.querySelector('.eyebrow'), speed: 26, afterGap: 80 },
          { el: scene3El.querySelector('.display-title'), speed: 44, afterGap: 100 },
          {
            el: roseSubtitle,
            text: state.roseBloomed ? BLOOMED_ROSE_SUBTITLE : DEFAULT_ROSE_SUBTITLE,
            speed: 19,
            pauseScale: 0.65,
            keepCursorMs: 460
          }
        ],
        { startDelay: 140, prepareAll: true }
      );
    } else if (num === 4 && scene4El) {
      TW.sequence(
        'scene',
        [
          { el: scene4El.querySelector('.eyebrow'), speed: 26, afterGap: 80 },
          { el: scene4El.querySelector('.display-title'), speed: 44, afterGap: 100 },
          {
            el: hugSubtitle,
            text: state.hugComplete ? COMPLETE_HUG_SUBTITLE : DEFAULT_HUG_SUBTITLE,
            speed: 19,
            pauseScale: 0.65,
            keepCursorMs: 460
          }
        ],
        { startDelay: 140, prepareAll: true }
      );
    } else if (num === 5 && envelopeWrap && !state.letterOpen) {
      TW.sequence(
        'scene',
        [
          { el: envelopeWrap.querySelector('.eyebrow'), speed: 26, afterGap: 80 },
          { el: envelopeWrap.querySelector('.display-title'), speed: 44, afterGap: 100 },
          { el: envelopeWrap.querySelector('.subtitle'), speed: 22, pauseScale: 0.7, keepCursorMs: 460 }
        ],
        { startDelay: 140, prepareAll: true }
      );
    } else if (num === 6) {
      const titleText = state.ending === 'time' ? 'Take your time, Rose' : DEFAULT_FINALE_TITLE;
      const bodyHtml =
        state.ending === 'time'
          ? "I completely understand — no rush at all.<br />Rain or shine, I'll be right here waiting gently for you."
          : DEFAULT_FINALE_HTML;
      TW.sequence(
        'scene',
        [
          { el: finaleTitle, text: titleText, speed: 40, afterGap: 110 },
          { el: finaleText, html: bodyHtml, speed: 20, pauseScale: 0.75, keepCursorMs: 520 }
        ],
        { startDelay: 180, prepareAll: true }
      );
    } else if (num === 7 && scene7El) {
      TW.sequence(
        'scene',
        [
          { el: scene7El.querySelector('.final-card-heading'), speed: 42, afterGap: 140 },
          { el: scene7El.querySelector('.final-card-message'), speed: 21, pauseScale: 0.75, keepCursorMs: 560 }
        ],
        { startDelay: 320, prepareAll: true }
      );
    }
  }

  function playLetterTypewriter() {
    if (!TW || !letterPaper || letterTypingDone) return;
    letterTypingActive = true;
    if (letterInner) letterInner.classList.remove('tw-finished');

    const greeting = letterPaper.querySelector('.letter-greeting');
    const paragraphs = Array.from(letterPaper.querySelectorAll('.letter-body'));
    const signLabel = letterPaper.querySelector('.sign-label');
    const signName = letterPaper.querySelector('.sign-name');

    const items = [];
    if (greeting) items.push({ el: greeting, speed: 42, afterGap: 180 });
    paragraphs.forEach((p, idx) => {
      items.push({
        el: p,
        speed: 14,
        pauseScale: 0.55,
        keepCursorMs: 80,
        afterGap: idx === paragraphs.length - 1 ? 220 : 140
      });
    });
    if (signLabel) items.push({ el: signLabel, speed: 26, afterGap: 80 });
    if (signName) items.push({ el: signName, speed: 46, keepCursorMs: 520 });

    TW.sequence('letter', items, {
      startDelay: 280,
      prepareAll: true,
      onDone: () => {
        letterTypingActive = false;
        letterTypingDone = true;
        if (letterInner) letterInner.classList.add('tw-finished');
      }
    });
  }

  function finishLetterImmediately() {
    if (!TW || !letterTypingActive) return;
    TW.finishSequence('letter');
    letterTypingActive = false;
    letterTypingDone = true;
    if (letterInner) letterInner.classList.add('tw-finished');
  }

  if (letterInner) {
    letterInner.addEventListener('click', () => {
      if (state.letterOpen && letterTypingActive) {
        finishLetterImmediately();
      }
    });
  }

  // Start Scene 1 typewriter only once the lock screen + 3D heart reveal finishes
  window.addEventListener('app:unlocked', () => {
    if (state.scene === 1 && !hasPlayedInitialScene1) {
      playSceneTypewriter(1);
    }
  });
  if (!body.classList.contains('app-locked') && state.scene === 1) {
    playSceneTypewriter(1);
  }

  // ============================================================
  // Scene Navigation
  // ============================================================
  function clearAutoTimer() {
    if (state.autoTimer) {
      clearTimeout(state.autoTimer);
      state.autoTimer = null;
    }
  }

  function goToScene(num) {
    clearAutoTimer();
    const clamped = Math.max(1, Math.min(7, num));
    const prevScene = state.scene;
    state.scene = clamped;
    body.dataset.scene = String(clamped);

    if (TW && prevScene === 5 && clamped !== 5 && letterTypingActive) {
      finishLetterImmediately();
    }

    scenes.forEach((el) => {
      const id = Number(el.dataset.sceneId);
      el.classList.toggle('active', id === clamped);
    });

    dots.forEach((dot) => {
      const d = Number(dot.dataset.goto);
      if (clamped === 7) {
        dot.classList.toggle('active', d === 6);
        dot.classList.toggle('done', d < 6);
      } else {
        dot.classList.toggle('active', d === clamped);
        dot.classList.toggle('done', d < clamped);
      }
    });

    targetWeather = { ...SCENE_WEATHER[clamped] };

    // Scene-specific reset polish
    if (clamped === 1) {
      root.style.setProperty('--boy-step', '0');
    } else if (clamped === 2) {
      root.style.setProperty('--boy-step', String(Math.min(4, state.cardIndex + 1)));
    } else if (clamped === 5 && !state.letterOpen) {
      body.classList.remove('letter-open');
    } else if (clamped === 6) {
      spawnSparkleBurst(W * 0.5, H * 0.36, 22);
    } else if (clamped === 7) {
      spawnPetalBurst(W * 0.5, H * 0.32, 32);
      spawnSparkleBurst(W * 0.5, H * 0.42, 24);
    }

    if (!body.classList.contains('app-locked') || clamped !== 1) {
      playSceneTypewriter(clamped);
    }
  }

  // Allow gentle jumping with top dots
  dots.forEach((dot) => {
    dot.addEventListener('click', () => {
      const target = Number(dot.dataset.goto);
      goToScene(target);
    });
  });

  // Scene 1 -> 2
  btnStart.addEventListener('click', () => {
    spawnPetalBurst(W * 0.5, H * 0.45, 16);
    goToScene(2);
  });

  // Scene 2: Single clickable apology card (replaces text inside the same card)
  let cardSwitching = false;
  function advanceCard() {
    if (cardSwitching) return;
    if (state.cardIndex < APOLOGY_NOTES.length - 1) {
      cardSwitching = true;
      state.cardIndex += 1;
      if (TW) TW.cancelSequence('scene');
      if (TW) TW.cancel(cardText);
      apologyCard.classList.add('is-switching');
      cardText.classList.add('switching');

      setTimeout(() => {
        const nextNote = APOLOGY_NOTES[state.cardIndex];
        cardText.classList.remove('switching');
        apologyCard.classList.remove('is-switching');
        if (TW) {
          TW.play(cardText, { text: nextNote, speed: 20, pauseScale: 0.7, keepCursorMs: 420 });
        } else {
          cardText.textContent = nextNote;
        }
        cardSwitching = false;
      }, 250);

      // Kanna takes a small step closer to Rose & drops turn into petals!
      root.style.setProperty('--boy-step', String(Math.min(4, state.cardIndex + 1)));
      const rect = apologyCard.getBoundingClientRect();
      spawnPetalBurst(rect.left + rect.width * 0.5, rect.top + rect.height * 0.5, 14);
    } else {
      spawnPetalBurst(W * 0.5, H * 0.46, 18);
      goToScene(3);
    }
  }

  apologyCard.addEventListener('click', advanceCard);

  // ============================================================
  // Scene 3: Interactive Press & Hold Blooming Rose
  // ============================================================
  function setRoseProgress(val) {
    state.roseProgress = Math.max(0, Math.min(1, val));
    root.style.setProperty('--rose-bloom', state.roseProgress.toFixed(3));
    const offset = RING_CIRCUMFERENCE * (1 - state.roseProgress);
    roseRingProgress.style.strokeDashoffset = String(offset);
  }

  function startRoseHold(e) {
    if (state.roseBloomed) {
      goToScene(4);
      return;
    }
    if (e.type === 'keydown' && e.code !== 'Space' && e.code !== 'Enter') return;
    if (e.type === 'keydown') e.preventDefault();
    state.roseHolding = true;
    body.classList.add('hands-holding');
    roseHint.textContent = 'KEEP HOLDING...';
  }

  function stopRoseHold() {
    state.roseHolding = false;
    body.classList.remove('hands-holding');
    if (!state.roseBloomed && state.roseProgress < 1) {
      roseHint.textContent = 'PRESS & HOLD TO LET IT BLOOM';
    }
  }

  roseHoldBtn.addEventListener('pointerdown', startRoseHold);
  window.addEventListener('pointerup', stopRoseHold);
  window.addEventListener('pointercancel', stopRoseHold);
  roseHoldBtn.addEventListener('keydown', startRoseHold);
  roseHoldBtn.addEventListener('keyup', stopRoseHold);

  function completeRoseBloom() {
    if (state.roseBloomed) return;
    state.roseBloomed = true;
    state.roseHolding = false;
    body.classList.remove('hands-holding');
    setRoseProgress(1);
    body.classList.add('rose-bloomed');
    if (TW) {
      TW.cancelSequence('scene');
      TW.play(roseSubtitle, { text: BLOOMED_ROSE_SUBTITLE, speed: 14, pauseScale: 0.45, keepCursorMs: 320 });
    } else {
      roseSubtitle.textContent = BLOOMED_ROSE_SUBTITLE;
    }
    roseHint.textContent = 'FOR YOU 🌹';

    const rect = roseHoldBtn.getBoundingClientRect();
    spawnPetalBurst(rect.left + rect.width / 2, rect.top + rect.height / 2, 34);
    spawnSparkleBurst(rect.left + rect.width / 2, rect.top + rect.height / 2, 28);

    clearAutoTimer();
    state.autoTimer = setTimeout(() => {
      if (state.scene === 3) goToScene(4);
    }, 1850);
  }

  // ============================================================
  // Scene 4: Interactive Press & Hold Quiet Hug Under Umbrella
  // ============================================================
  function setHugProgress(val) {
    state.hugProgress = Math.max(0, Math.min(1, val));
    root.style.setProperty('--hug-progress', state.hugProgress.toFixed(3));
    hugBarFill.style.width = `${(state.hugProgress * 100).toFixed(1)}%`;
  }

  function startHugHold(e) {
    if (state.hugComplete) {
      goToScene(5);
      return;
    }
    if (e.type === 'keydown' && e.code !== 'Space' && e.code !== 'Enter') return;
    if (e.type === 'keydown') e.preventDefault();
    state.hugHolding = true;
    body.classList.add('hug-holding');
    hugHint.textContent = 'HOLDING CLOSE...';
    hugBtnLabel.textContent = 'Right here with you...';
  }

  function stopHugHold() {
    state.hugHolding = false;
    body.classList.remove('hug-holding');
    if (!state.hugComplete && state.hugProgress < 1) {
      hugHint.textContent = "DON'T LET GO";
      hugBtnLabel.textContent = 'Hold for a quiet hug';
    }
  }

  hugHoldBtn.addEventListener('pointerdown', startHugHold);
  window.addEventListener('pointerup', stopHugHold);
  window.addEventListener('pointercancel', stopHugHold);
  hugHoldBtn.addEventListener('keydown', startHugHold);
  hugHoldBtn.addEventListener('keyup', stopHugHold);

  function completeHug() {
    if (state.hugComplete) return;
    state.hugComplete = true;
    state.hugHolding = false;
    setHugProgress(1);
    body.classList.remove('hug-holding');
    body.classList.add('hug-complete');
    if (TW) {
      TW.cancelSequence('scene');
      TW.play(hugSubtitle, { text: COMPLETE_HUG_SUBTITLE, speed: 16, pauseScale: 0.45, keepCursorMs: 320 });
    } else {
      hugSubtitle.textContent = COMPLETE_HUG_SUBTITLE;
    }
    hugBtnLabel.textContent = 'Warm & safe 🤍';
    hugHint.textContent = 'I LOVE YOU';

    spawnSparkleBurst(W * 0.5, H * 0.72, 26);
    spawnPetalBurst(W * 0.5, H * 0.45, 22);

    clearAutoTimer();
    state.autoTimer = setTimeout(() => {
      if (state.scene === 4) goToScene(5);
    }, 1750);
  }

  // ============================================================
  // Scene 5: Wax Seal Letter
  // ============================================================
  openLetterBtn.addEventListener('click', () => {
    state.letterOpen = true;
    body.classList.add('letter-open');
    letterPaper.setAttribute('aria-hidden', 'false');
    if (TW) TW.cancelSequence('scene');
    playLetterTypewriter();
    const rect = openLetterBtn.getBoundingClientRect();
    spawnPetalBurst(rect.left + rect.width / 2, rect.top + rect.height / 2, 22);
    spawnSparkleBurst(rect.left + rect.width / 2, rect.top + rect.height / 2, 16);
  });

  btnLetterNext.addEventListener('click', () => {
    if (letterTypingActive) finishLetterImmediately();
    spawnPetalBurst(W * 0.5, H * 0.42, 16);
    goToScene(6);
  });

  // ============================================================
  // Scene 6: Finale Choices & Replay
  // ============================================================
  btnForgive.addEventListener('click', () => {
    state.ending = 'forgive';
    body.dataset.ending = 'forgive';
    goToScene(7);
  });

  btnNeedTime.addEventListener('click', () => {
    state.ending = 'time';
    body.dataset.ending = 'time';
    targetWeather = { rain: 0.14, petals: 0.65, sparkles: 0.6, bokeh: 0.55, hearts: 0 };

    finaleIcon.textContent = '🌹';
    if (TW) {
      TW.sequence(
        'scene',
        [
          { el: finaleTitle, text: 'Take your time, Rose', speed: 36, afterGap: 100 },
          {
            el: finaleText,
            html: "I completely understand — no rush at all.<br />Rain or shine, I'll be right here waiting gently for you.",
            speed: 20,
            pauseScale: 0.7,
            keepCursorMs: 520
          }
        ],
        { startDelay: 60, prepareAll: true }
      );
    } else {
      finaleTitle.textContent = 'Take your time, Rose';
      finaleText.innerHTML =
        "I completely understand — no rush at all.<br />Rain or shine, I'll be right here waiting gently for you.";
    }
    finaleActions.hidden = true;
    btnReplay.hidden = false;

    spawnPetalBurst(W * 0.5, H * 0.35, 22);
  });

  btnReplay.addEventListener('click', () => {
    if (TW) {
      TW.cancelSequence('scene');
      TW.cancelSequence('letter');
      TW.cancel(cardText);
      TW.cancel(roseSubtitle);
      TW.cancel(hugSubtitle);
    }
    letterTypingActive = false;
    letterTypingDone = false;
    if (letterInner) letterInner.classList.remove('tw-finished');

    state.cardIndex = 0;
    cardSwitching = false;
    cardText.textContent = APOLOGY_NOTES[0];
    cardText.classList.remove('switching');
    apologyCard.classList.remove('is-switching');

    state.roseBloomed = false;
    state.roseHolding = false;
    setRoseProgress(0);
    body.classList.remove('rose-bloomed', 'hands-holding');
    roseSubtitle.textContent = DEFAULT_ROSE_SUBTITLE;
    roseHint.textContent = 'PRESS & HOLD TO LET IT BLOOM';

    state.hugComplete = false;
    state.hugHolding = false;
    setHugProgress(0);
    body.classList.remove('hug-holding', 'hug-complete');
    hugSubtitle.textContent = DEFAULT_HUG_SUBTITLE;
    hugBtnLabel.textContent = 'Hold for a quiet hug';
    hugHint.textContent = "DON'T LET GO";

    state.letterOpen = false;
    body.classList.remove('letter-open');
    letterPaper.setAttribute('aria-hidden', 'true');

    state.ending = 'none';
    body.dataset.ending = 'none';
    finaleIcon.textContent = '🌦️';
    finaleTitle.textContent = DEFAULT_FINALE_TITLE;
    finaleText.innerHTML = DEFAULT_FINALE_HTML;
    finaleActions.hidden = false;
    btnReplay.hidden = true;

    goToScene(1);
  });

  // ============================================================
  // Real-time Movie Rain, Puddle Ripples, Bokeh & Rose Petals Canvas
  // ============================================================
  let W = window.innerWidth;
  let H = window.innerHeight;
  let DPR = Math.min(window.devicePixelRatio || 1, 2);

  function resizeCanvas() {
    W = window.innerWidth;
    H = window.innerHeight;
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(W * DPR);
    canvas.height = Math.floor(H * DPR);
    canvas.style.width = `${W}px`;
    canvas.style.height = `${H}px`;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }
  resizeCanvas();
  window.addEventListener('resize', resizeCanvas);

  // Bokeh orbs
  const bokehOrbs = Array.from({ length: 14 }, () => ({
    x: Math.random() * 1.1 - 0.05,
    y: Math.random() * 0.72,
    r: 18 + Math.random() * 54,
    speed: 0.004 + Math.random() * 0.008,
    phase: Math.random() * Math.PI * 2,
    hue: Math.random() > 0.5 ? '255, 206, 162' : '168, 178, 255'
  }));

  // Slanted cinematic raindrops (3 depth layers)
  const MAX_DROPS = 155;
  const drops = Array.from({ length: MAX_DROPS }, () => createDrop(true));
  function createDrop(randomY = false) {
    const depth = Math.random(); // 0 far, 1 near
    return {
      x: Math.random() * (W + 260) - 100,
      y: randomY ? Math.random() * H : -30 - Math.random() * 140,
      len: 12 + depth * 28,
      speed: 360 + depth * 490,
      alpha: 0.1 + depth * 0.28,
      width: 0.7 + depth * 1.0,
      depth
    };
  }

  // Puddle ripples along wet street
  const ripples = [];

  // Drifting ambient rose petals
  const MAX_PETALS = 48;
  const ambientPetals = Array.from({ length: MAX_PETALS }, () => createPetal(true));
  function createPetal(randomY = false) {
    return {
      x: Math.random() * W,
      y: randomY ? Math.random() * H : -20 - Math.random() * 80,
      size: 4.5 + Math.random() * 6.5,
      vx: 16 + Math.random() * 28,
      vy: 30 + Math.random() * 44,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 2.4,
      wobble: Math.random() * Math.PI * 2,
      alpha: 0.55 + Math.random() * 0.4,
      color: Math.random() > 0.35 ? '#f5426c' : '#ff85a2'
    };
  }

  // Burst particles (petals + golden sparkles)
  const burstPetals = [];
  const sparkles = [];
  const ambientDust = Array.from({ length: 34 }, () => ({
    x: Math.random() * W,
    y: Math.random() * H,
    r: 1.2 + Math.random() * 2.4,
    vy: -10 - Math.random() * 20,
    phase: Math.random() * Math.PI * 2
  }));

  function spawnPetalBurst(cx, cy, count = 16) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 45 + Math.random() * 140;
      burstPetals.push({
        x: cx,
        y: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 65,
        size: 5 + Math.random() * 7,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 5,
        life: 1,
        decay: 0.38 + Math.random() * 0.38,
        color: Math.random() > 0.3 ? '#ff3f6e' : '#ff90ad'
      });
    }
  }

  function spawnSparkleBurst(cx, cy, count = 20) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 30 + Math.random() * 120;
      sparkles.push({
        x: cx,
        y: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 40,
        r: 1.6 + Math.random() * 3,
        life: 1,
        decay: 0.55 + Math.random() * 0.45,
        color: Math.random() > 0.4 ? '#ffe9a8' : '#ffbcd1'
      });
    }
  }

  // Subtle interactive rose petal trail on mouse move / touch drag
  let lastTrailTime = 0;
  function handlePointerTrail(clientX, clientY) {
    const now = performance.now();
    if (now - lastTrailTime < 90) return;
    lastTrailTime = now;
    if (burstPetals.length < 130) {
      burstPetals.push({
        x: clientX,
        y: clientY,
        vx: (Math.random() - 0.5) * 28 + 12,
        vy: 14 + Math.random() * 24,
        size: 4 + Math.random() * 4.5,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 4,
        life: 0.9,
        decay: 0.72,
        color: Math.random() > 0.4 ? '#ff5c84' : '#ff9db6'
      });
    }
  }

  window.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse' || e.buttons > 0) {
      handlePointerTrail(e.clientX, e.clientY);
    }
  }, { passive: true });

  function drawPetalShape(x, y, size, rot, color, alpha) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, -size);
    ctx.bezierCurveTo(size * 0.95, -size * 0.5, size * 0.85, size * 0.75, 0, size);
    ctx.bezierCurveTo(-size * 0.85, size * 0.75, -size * 0.95, -size * 0.5, 0, -size);
    ctx.fill();
    ctx.restore();
  }

  // Soft floating white hearts for Scene 7 ("One Last Thing... 💗")
  const whiteHearts = Array.from({ length: 18 }, () => ({
    x: Math.random() * W,
    y: Math.random() * H,
    size: 5 + Math.random() * 7.5,
    vy: -18 - Math.random() * 24,
    phase: Math.random() * Math.PI * 2,
    alpha: 0.45 + Math.random() * 0.45
  }));

  function drawWhiteHeart(x, y, size, alpha) {
    ctx.save();
    ctx.translate(x, y);
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = 'rgba(255, 210, 236, 0.85)';
    ctx.shadowBlur = 10;
    ctx.beginPath();
    const s = size * 0.55;
    ctx.moveTo(0, s * 0.8);
    ctx.bezierCurveTo(-s * 1.4, -s * 0.2, -s * 1.35, -s * 1.35, 0, -s * 0.45);
    ctx.bezierCurveTo(s * 1.35, -s * 1.35, s * 1.4, -s * 0.2, 0, s * 0.8);
    ctx.fill();
    ctx.restore();
  }

  // Main animation loop
  let prevTime = performance.now();
  function animate(now) {
    const dt = Math.min(0.05, (now - prevTime) / 1000);
    prevTime = now;

    // Smoothly lerp weather parameters
    weather.rain += (targetWeather.rain - weather.rain) * Math.min(1, dt * 1.4);
    weather.petals += (targetWeather.petals - weather.petals) * Math.min(1, dt * 1.6);
    weather.sparkles += (targetWeather.sparkles - weather.sparkles) * Math.min(1, dt * 1.6);
    weather.bokeh += (targetWeather.bokeh - weather.bokeh) * Math.min(1, dt * 1.5);
    weather.hearts += ((targetWeather.hearts || 0) - weather.hearts) * Math.min(1, dt * 1.4);

    // Update press-and-hold interactions
    if (state.scene === 3 && !state.roseBloomed) {
      if (state.roseHolding) {
        setRoseProgress(state.roseProgress + dt * 0.62);
        if (Math.random() < 0.35) {
          const r = roseHoldBtn.getBoundingClientRect();
          sparkles.push({
            x: r.left + r.width / 2 + (Math.random() - 0.5) * 90,
            y: r.top + r.height / 2 + (Math.random() - 0.5) * 90,
            vx: (Math.random() - 0.5) * 20,
            vy: -25 - Math.random() * 30,
            r: 1.5 + Math.random() * 2.2,
            life: 0.9,
            decay: 0.9,
            color: '#ffe3a8'
          });
        }
        // Small floating rose petals gently rising around the holding hands
        if (Math.random() < 0.2 && burstPetals.length < 130) {
          const r = roseHoldBtn.getBoundingClientRect();
          const ang = Math.random() * Math.PI * 2;
          burstPetals.push({
            x: r.left + r.width / 2 + Math.cos(ang) * 58,
            y: r.top + r.height / 2 + Math.sin(ang) * 58,
            vx: Math.cos(ang) * 18,
            vy: -42 - Math.random() * 26,
            size: 4 + Math.random() * 4.5,
            rot: Math.random() * Math.PI * 2,
            vrot: (Math.random() - 0.5) * 3.5,
            life: 0.95,
            decay: 0.65,
            color: Math.random() > 0.35 ? '#ff4d79' : '#ff90ad'
          });
        }
        if (state.roseProgress >= 1) completeRoseBloom();
      } else if (state.roseProgress > 0) {
        setRoseProgress(state.roseProgress - dt * 0.45);
      }
    }

    if (state.scene === 4 && !state.hugComplete) {
      if (state.hugHolding) {
        setHugProgress(state.hugProgress + dt * 0.52);
        if (Math.random() < 0.25) {
          sparkles.push({
            x: W * 0.5 + (Math.random() - 0.5) * 140,
            y: H * 0.78 + (Math.random() - 0.5) * 80,
            vx: (Math.random() - 0.5) * 16,
            vy: -32 - Math.random() * 28,
            r: 1.8 + Math.random() * 2.4,
            life: 0.95,
            decay: 0.85,
            color: Math.random() > 0.45 ? '#ffb0c8' : '#ffe3a6'
          });
        }
        if (state.hugProgress >= 1) completeHug();
      } else if (state.hugProgress > 0) {
        setHugProgress(state.hugProgress - dt * 0.35);
      }
    }

    ctx.clearRect(0, 0, W, H);

    // 1. Cinematic bokeh lights
    if (weather.bokeh > 0.02) {
      for (const orb of bokehOrbs) {
        const pulse = 0.75 + 0.25 * Math.sin(now * 0.001 + orb.phase);
        const bx = ((orb.x + Math.sin(now * 0.00018 * orb.speed * 100 + orb.phase) * 0.02) * W);
        const by = orb.y * H;
        const grad = ctx.createRadialGradient(bx, by, 0, bx, by, orb.r);
        const a = 0.065 * weather.bokeh * pulse;
        grad.addColorStop(0, `rgba(${orb.hue}, ${a * 1.4})`);
        grad.addColorStop(0.7, `rgba(${orb.hue}, ${a * 0.55})`);
        grad.addColorStop(1, `rgba(${orb.hue}, 0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(bx, by, orb.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 2. Rain streaks (slanted anime movie rain)
    const activeDrops = Math.floor(MAX_DROPS * Math.min(1, weather.rain));
    if (activeDrops > 0) {
      ctx.lineCap = 'round';
      for (let i = 0; i < activeDrops; i++) {
        const d = drops[i];
        d.x -= d.speed * 0.16 * dt;
        d.y += d.speed * dt;

        const groundY = H * 0.855 + d.depth * (H * 0.12);
        if (d.y > groundY) {
          // Create puddle ripple on ground
          if (ripples.length < 30 && Math.random() < 0.22 * weather.rain) {
            ripples.push({
              x: Math.max(0, Math.min(W, d.x)),
              y: groundY,
              rx: 2,
              maxRx: 14 + d.depth * 18,
              alpha: 0.34 * weather.rain
            });
          }
          drops[i] = createDrop(false);
          continue;
        }

        ctx.strokeStyle = `rgba(216, 232, 255, ${d.alpha * weather.rain})`;
        ctx.lineWidth = d.width;
        ctx.beginPath();
        ctx.moveTo(d.x, d.y);
        ctx.lineTo(d.x - d.len * 0.16, d.y + d.len);
        ctx.stroke();
      }
    }

    // 3. Puddle ripples
    for (let i = ripples.length - 1; i >= 0; i--) {
      const rp = ripples[i];
      rp.rx += 34 * dt;
      rp.alpha -= 0.42 * dt;
      if (rp.alpha <= 0 || rp.rx >= rp.maxRx) {
        ripples.splice(i, 1);
        continue;
      }
      ctx.strokeStyle = `rgba(220, 234, 255, ${rp.alpha})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(rp.x, rp.y, rp.rx, rp.rx * 0.24, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 4. Ambient drifting rose petals
    const activePetals = Math.min(MAX_PETALS, Math.floor(24 * weather.petals));
    for (let i = 0; i < activePetals; i++) {
      const p = ambientPetals[i];
      p.wobble += dt * 1.9;
      p.x += (p.vx + Math.sin(p.wobble) * 18) * dt;
      p.y += p.vy * dt;
      p.rot += p.vrot * dt;
      if (p.y > H + 24 || p.x > W + 30) {
        ambientPetals[i] = createPetal(false);
        continue;
      }
      drawPetalShape(p.x, p.y, p.size, p.rot, p.color, p.alpha * Math.min(1, weather.petals));
    }

    // 5. Golden floating sparkles / firefly dust
    if (weather.sparkles > 0.05) {
      for (const s of ambientDust) {
        s.y += s.vy * dt;
        s.x += Math.sin(now * 0.001 + s.phase) * 9 * dt;
        if (s.y < -12) {
          s.y = H + 10;
          s.x = Math.random() * W;
        }
        const twinkle = 0.45 + 0.55 * Math.sin(now * 0.003 + s.phase);
        ctx.fillStyle = `rgba(255, 234, 178, ${0.42 * weather.sparkles * twinkle})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 6. Burst petals
    for (let i = burstPetals.length - 1; i >= 0; i--) {
      const b = burstPetals[i];
      b.vy += 95 * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.vx *= 0.985;
      b.rot += b.vrot * dt;
      b.life -= b.decay * dt;
      if (b.life <= 0) {
        burstPetals.splice(i, 1);
        continue;
      }
      drawPetalShape(b.x, b.y, b.size, b.rot, b.color, b.life);
    }

    // 7. Sparkle bursts
    for (let i = sparkles.length - 1; i >= 0; i--) {
      const sp = sparkles[i];
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      sp.vx *= 0.96;
      sp.vy *= 0.96;
      sp.life -= sp.decay * dt;
      if (sp.life <= 0) {
        sparkles.splice(i, 1);
        continue;
      }
      ctx.save();
      ctx.globalAlpha = sp.life;
      ctx.fillStyle = sp.color;
      ctx.shadowColor = sp.color;
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, sp.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 8. Floating white hearts (Scene 7 romantic card atmosphere)
    if (weather.hearts > 0.04) {
      for (const h of whiteHearts) {
        h.y += h.vy * dt;
        h.x += Math.sin(now * 0.0012 + h.phase) * 14 * dt;
        if (h.y < -20) {
          h.y = H + 18;
          h.x = Math.random() * W;
        }
        const twinkle = 0.72 + 0.28 * Math.sin(now * 0.0022 + h.phase);
        drawWhiteHeart(h.x, h.y, h.size, h.alpha * weather.hearts * twinkle);
      }
    }

    requestAnimationFrame(animate);
  }

  requestAnimationFrame(animate);
})();

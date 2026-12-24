/* ============================================================
   Romantic Digital Password Lock Screen (Separate Component)
   Keeps the existing apology website safely locked underneath
   until the secret 4-digit code is entered.
   ============================================================ */

(() => {
  'use strict';

  const SECRET_CODE = '1806';
  const MAX_DIGITS = 4;

  const lockScreen = document.getElementById('lockScreen');
  const lockDotsWrap = document.getElementById('lockDots');
  const lockDots = Array.from(document.querySelectorAll('.lock-dot'));
  const lockStatus = document.getElementById('lockStatus');
  const lockKeypad = document.getElementById('lockKeypad');
  const stage = document.getElementById('stage');

  if (!lockScreen || !lockKeypad || !lockDots.length) return;

  let entered = '';
  let isValidating = false;
  let isUnlocked = false;
  let statusResetTimer = null;

  // Block keyboard/pointer access to underlying website until unlocked
  document.body.classList.add('app-locked');
  if (stage) stage.setAttribute('inert', '');

  // Typewriter entrance on lock screen text (keypad remains immediately interactive)
  if (window.Typewriter) {
    const lockHeading = lockScreen.querySelector('.lock-heading');
    const lockSubtitle = lockScreen.querySelector('.lock-subtitle');
    const lockHint = lockScreen.querySelector('.lock-hint');
    const lockInstruction = lockScreen.querySelector('.lock-instruction');
    window.Typewriter.sequence(
      'lock',
      [
        { el: lockHeading, speed: 34, afterGap: 90 },
        { el: lockSubtitle, speed: 28, afterGap: 80 },
        { el: lockHint, speed: 18, pauseScale: 0.7, afterGap: 80 },
        { el: lockInstruction, speed: 26, keepCursorMs: 550 }
      ],
      { startDelay: 180, prepareAll: true }
    );
  }

  function updateDots(mode = 'normal') {
    lockDots.forEach((dot, idx) => {
      dot.classList.toggle('filled', idx < entered.length && mode === 'normal');
      dot.classList.toggle('error', mode === 'error');
      dot.classList.toggle('success', mode === 'success');
    });
  }

  function showStatus(text, type = '') {
    if (window.Typewriter) window.Typewriter.cancel(lockStatus);
    lockStatus.textContent = text;
    lockStatus.className = 'lock-status';
    if (text) {
      // Force reflow so fade-in restarts smoothly on repeated wrong tries
      void lockStatus.offsetWidth;
      lockStatus.classList.add('visible');
      if (type) lockStatus.classList.add(type);
    }
  }

  function spawnRipple(btn, clientX, clientY) {
    const rect = btn.getBoundingClientRect();
    const size = Math.max(rect.width, rect.height);
    const ripple = document.createElement('span');
    ripple.className = 'key-ripple';
    ripple.style.width = `${size}px`;
    ripple.style.height = `${size}px`;

    const x = typeof clientX === 'number' && clientX > 0 ? clientX - rect.left : rect.width / 2;
    const y = typeof clientY === 'number' && clientY > 0 ? clientY - rect.top : rect.height / 2;
    ripple.style.left = `${x - size / 2}px`;
    ripple.style.top = `${y - size / 2}px`;

    btn.appendChild(ripple);
    ripple.addEventListener('animationend', () => ripple.remove(), { once: true });
  }

  function pulseKeyVisual(btn) {
    btn.classList.add('is-pressed');
    setTimeout(() => btn.classList.remove('is-pressed'), 160);
  }

  function revealWebsite() {
    if (stage) stage.removeAttribute('inert');
    document.body.classList.remove('app-locked');
    window.dispatchEvent(new CustomEvent('app:unlocked'));
  }

  function handleSuccess() {
    isUnlocked = true;
    isValidating = true;
    if (window.Typewriter) window.Typewriter.finishSequence('lock');
    updateDots('success');
    lockScreen.classList.add('is-unlocking');
    showStatus('Unlocked with love ❤️', 'success');
    if (window.Typewriter) {
      window.Typewriter.play(lockStatus, { text: 'Unlocked with love ❤️', speed: 24, keepCursorMs: 260 });
    }

    // Launch the cinematic 3D glossy heart unlock sequence before revealing the website
    if (typeof window.playHeartUnlock === 'function') {
      setTimeout(() => {
        window.playHeartUnlock(
          // Called as the heart light-burst fades out into Scene 1
          () => {
            lockScreen.classList.add('is-unlocked');
            lockScreen.setAttribute('aria-hidden', 'true');
            lockScreen.hidden = true;
            revealWebsite();
          }
        );
      }, 420);
    } else {
      // Safe fallback if heart-unlock.js failed to load
      setTimeout(() => {
        revealWebsite();
        lockScreen.classList.add('is-unlocked');
        lockScreen.setAttribute('aria-hidden', 'true');
      }, 1050);
      setTimeout(() => {
        lockScreen.hidden = true;
      }, 2050);
    }
  }

  function handleFailure() {
    isValidating = true;
    updateDots('error');
    showStatus('Oops! Try again ❤️', 'error');

    // Restart gentle shake cleanly
    lockKeypad.classList.remove('is-shaking');
    lockDotsWrap.classList.remove('is-shaking');
    void lockKeypad.offsetWidth;
    lockKeypad.classList.add('is-shaking');
    lockDotsWrap.classList.add('is-shaking');

    if (statusResetTimer) clearTimeout(statusResetTimer);
    statusResetTimer = setTimeout(() => {
      entered = '';
      updateDots('normal');
      lockKeypad.classList.remove('is-shaking');
      lockDotsWrap.classList.remove('is-shaking');
      isValidating = false;
    }, 820);
  }

  function validateCode() {
    if (entered === SECRET_CODE) {
      handleSuccess();
    } else {
      handleFailure();
    }
  }

  function handleDigit(digit) {
    if (isUnlocked || isValidating) return;
    if (entered.length >= MAX_DIGITS) return;

    // Clear old error notice as soon as she starts typing again
    if (lockStatus.classList.contains('error')) {
      showStatus('');
    }

    entered += digit;
    updateDots('normal');

    if (entered.length === MAX_DIGITS) {
      isValidating = true;
      setTimeout(validateCode, 180);
    }
  }

  function handleDelete() {
    if (isUnlocked || isValidating) return;
    if (!entered.length) return;
    entered = entered.slice(0, -1);
    updateDots('normal');
  }

  // Keypad click / tap handling
  lockKeypad.addEventListener('click', (e) => {
    const btn = e.target.closest('.lock-key');
    if (!btn || isUnlocked || isValidating) return;

    spawnRipple(btn, e.clientX, e.clientY);
    pulseKeyVisual(btn);

    if (btn.dataset.action === 'delete') {
      handleDelete();
    } else if (typeof btn.dataset.digit === 'string') {
      handleDigit(btn.dataset.digit);
    }
  });

  // Physical keyboard support while locked (desktop convenience)
  window.addEventListener('keydown', (e) => {
    if (isUnlocked || isValidating) return;
    if (e.key >= '0' && e.key <= '9') {
      const btn = lockKeypad.querySelector(`.lock-key[data-digit="${e.key}"]`);
      if (btn) {
        spawnRipple(btn);
        pulseKeyVisual(btn);
      }
      handleDigit(e.key);
    } else if (e.key === 'Backspace' || e.key === 'Delete') {
      const delBtn = lockKeypad.querySelector('.lock-key[data-action="delete"]');
      if (delBtn) {
        spawnRipple(delBtn);
        pulseKeyVisual(delBtn);
      }
      handleDelete();
    }
  });
})();

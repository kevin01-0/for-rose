/* ============================================================
   Romantic Typewriter Text Animation Engine
   - Zero layout shift (locks exact final line wraps from frame 0)
   - Grapheme-safe (keeps emojis like ❤️, 💗, 🌹 intact)
   - Preserves <br /> line breaks and original HTML/ARIA text
   - Natural punctuation pauses & cancellable sequences
   - Respects prefers-reduced-motion
   ============================================================ */

(() => {
  'use strict';

  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const segmenter =
    typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function'
      ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
      : null;

  // Store original HTML templates, active timers, and run tokens per element
  const originals = new WeakMap();
  const timers = new WeakMap();
  const runIds = new WeakMap();
  const sequenceIds = new Map();

  let seqCounter = 0;

  function splitGraphemes(text) {
    if (!text) return [];
    if (segmenter) {
      return Array.from(segmenter.segment(text), (seg) => seg.segment);
    }
    return Array.from(text);
  }

  function escapeHtml(str) {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  /**
   * Parse an element's HTML into grapheme tokens and { br: true } markers,
   * collapsing source-code whitespace the same way browsers render HTML.
   */
  function parseHtmlToTokens(html) {
    const temp = document.createElement('div');
    temp.innerHTML = html;

    const rawParts = [];
    temp.childNodes.forEach((node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        const text = node.nodeValue || '';
        rawParts.push({ type: 'text', value: text.replace(/\s+/g, ' ') });
      } else if (node.nodeName === 'BR') {
        rawParts.push({ type: 'br' });
      } else if (node.textContent) {
        rawParts.push({ type: 'text', value: node.textContent.replace(/\s+/g, ' ') });
      }
    });

    // Trim spaces right at start, end, and adjacent to <br>
    const tokens = [];
    for (let i = 0; i < rawParts.length; i++) {
      const part = rawParts[i];
      if (part.type === 'br') {
        // Remove single trailing space before <br>
        if (tokens.length && tokens[tokens.length - 1] === ' ') {
          tokens.pop();
        }
        tokens.push({ br: true });
      } else {
        let value = part.value;
        const atStart = tokens.length === 0 || (typeof tokens[tokens.length - 1] === 'object' && tokens[tokens.length - 1].br);
        const atEnd = i === rawParts.length - 1 || rawParts[i + 1].type === 'br';
        if (atStart) value = value.replace(/^ +/, '');
        if (atEnd) value = value.replace(/ +$/, '');
        if (!value) continue;
        const chars = splitGraphemes(value);
        for (const ch of chars) {
          // Avoid collapsing two consecutive spaces across nodes
          if (ch === ' ' && tokens.length && tokens[tokens.length - 1] === ' ') continue;
          tokens.push(ch);
        }
      }
    }

    return tokens;
  }

  function tokensToHtml(tokens, start = 0, end = tokens.length) {
    let out = '';
    for (let i = start; i < end; i++) {
      const t = tokens[i];
      if (t && typeof t === 'object' && t.br) {
        out += '<br />';
      } else {
        out += escapeHtml(t);
      }
    }
    return out;
  }

  function rememberOriginal(el) {
    if (!originals.has(el)) {
      originals.set(el, el.innerHTML);
    }
    return originals.get(el);
  }

  function clearElTimer(el) {
    const id = timers.get(el);
    if (id !== undefined) {
      clearTimeout(id);
      timers.delete(el);
    }
  }

  function nextRunId(el) {
    const next = (runIds.get(el) || 0) + 1;
    runIds.set(el, next);
    return next;
  }

  function getPunctuationPause(ch, speed, pauseScale) {
    if (!ch || typeof ch !== 'string' || pauseScale <= 0) return 0;
    if (ch === ',' || ch === ';') return Math.round(70 * pauseScale);
    if (ch === '—' || ch === '–' || ch === ':') return Math.round(105 * pauseScale);
    if (ch === '.' || ch === '!' || ch === '?' || ch === '…') return Math.round(135 * pauseScale);
    return 0;
  }

  function clearElementCursor(el) {
    const cleanHtml = el.dataset.twCleanHtml;
    if (cleanHtml !== undefined) {
      el.innerHTML = cleanHtml;
      delete el.dataset.twCleanHtml;
    }
    delete el.dataset.twTyping;
    el.classList.remove('tw-typing');
  }

  /**
   * Immediately finish / restore an element to its full clean HTML.
   */
  function finish(el, htmlOverride) {
    if (!el) return;
    nextRunId(el);
    clearElTimer(el);
    const target = htmlOverride !== undefined ? htmlOverride : (el.dataset.twCleanHtml !== undefined ? el.dataset.twCleanHtml : rememberOriginal(el));
    el.innerHTML = target;
    delete el.dataset.twCleanHtml;
    delete el.dataset.twTyping;
    el.classList.remove('tw-typing');
  }

  /**
   * Cancel any in-progress typing on an element without changing content.
   */
  function cancel(el) {
    if (!el) return;
    nextRunId(el);
    clearElTimer(el);
    clearElementCursor(el);
  }

  /**
   * Prepare an element invisibly (zero layout shift) before its turn in a sequence.
   */
  function prepare(el, htmlOverride) {
    if (!el) return;
    nextRunId(el);
    clearElTimer(el);
    const sourceHtml = htmlOverride !== undefined ? htmlOverride : rememberOriginal(el);
    const tokens = parseHtmlToTokens(sourceHtml);
    const cleanHtml = tokensToHtml(tokens);
    el.dataset.twCleanHtml = cleanHtml;
    el.dataset.twTyping = 'waiting';
    if (prefersReducedMotion) {
      el.innerHTML = cleanHtml;
      delete el.dataset.twTyping;
      return;
    }
    el.innerHTML = `<span class="tw-rest" aria-hidden="true">${cleanHtml}</span>`;
  }

  /**
   * Type out an element's text with a blinking cursor and zero layout shift.
   * Returns a Promise that resolves to true if completed, false if cancelled.
   */
  function play(el, options = {}) {
    if (!el) return Promise.resolve(false);

    const {
      html,
      text,
      speed = 28,
      delay = 0,
      pauseScale = 1,
      keepCursorMs = 260,
      hideCursor = false,
      onComplete = null
    } = options;

    let sourceHtml;
    if (text !== undefined) {
      sourceHtml = escapeHtml(text).replace(/\n/g, '<br />');
      originals.set(el, sourceHtml);
    } else if (html !== undefined) {
      sourceHtml = html;
      originals.set(el, sourceHtml);
    } else {
      sourceHtml = rememberOriginal(el);
    }

    const tokens = parseHtmlToTokens(sourceHtml);
    const cleanHtml = tokensToHtml(tokens);

    // Accessibility: ensure full readable text is announced while animating
    const plainText = tokens.map((t) => (typeof t === 'object' && t.br ? ' ' : t)).join('').replace(/\s+/g, ' ').trim();
    if (plainText && !el.hasAttribute('aria-label')) {
      el.setAttribute('aria-label', plainText);
      el.dataset.twAutoAria = '1';
    } else if (plainText && el.dataset.twAutoAria === '1') {
      el.setAttribute('aria-label', plainText);
    }

    nextRunId(el);
    clearElTimer(el);
    const myRun = runIds.get(el);

    if (prefersReducedMotion || tokens.length === 0) {
      el.innerHTML = cleanHtml;
      delete el.dataset.twCleanHtml;
      delete el.dataset.twTyping;
      el.classList.remove('tw-typing');
      if (onComplete) onComplete();
      return Promise.resolve(true);
    }

    el.dataset.twCleanHtml = cleanHtml;
    el.dataset.twTyping = 'true';
    el.classList.add('tw-typing');

    // Keep full layout locked immediately with hidden untyped tail
    const typedSpan = document.createElement('span');
    typedSpan.className = 'tw-typed';

    const cursorSpan = document.createElement('span');
    cursorSpan.className = 'tw-cursor' + (hideCursor ? ' is-hidden' : '');
    cursorSpan.setAttribute('aria-hidden', 'true');

    const restSpan = document.createElement('span');
    restSpan.className = 'tw-rest';
    restSpan.setAttribute('aria-hidden', 'true');
    restSpan.innerHTML = cleanHtml;

    el.textContent = '';
    el.appendChild(typedSpan);
    el.appendChild(cursorSpan);
    el.appendChild(restSpan);

    return new Promise((resolve) => {
      let idx = 0;

      function finalize() {
        if (runIds.get(el) !== myRun) {
          resolve(false);
          return;
        }
        el.innerHTML = cleanHtml;
        delete el.dataset.twCleanHtml;
        delete el.dataset.twTyping;
        el.classList.remove('tw-typing');
        if (onComplete) onComplete();
        resolve(true);
      }

      function tick() {
        if (runIds.get(el) !== myRun) {
          resolve(false);
          return;
        }

        if (idx >= tokens.length) {
          if (keepCursorMs > 0 && !hideCursor) {
            const tId = setTimeout(finalize, keepCursorMs);
            timers.set(el, tId);
          } else {
            finalize();
          }
          return;
        }

        const current = tokens[idx];
        idx += 1;

        if (current && typeof current === 'object' && current.br) {
          typedSpan.appendChild(document.createElement('br'));
        } else {
          typedSpan.appendChild(document.createTextNode(current));
        }

        // Update remaining hidden tail
        restSpan.innerHTML = tokensToHtml(tokens, idx);

        let wait = speed;
        if (typeof current === 'string') {
          wait += getPunctuationPause(current, speed, pauseScale);
        }
        // Subtle pause on line break for natural reading cadence
        if (current && typeof current === 'object' && current.br) {
          wait += Math.round(120 * pauseScale);
        }

        const tId = setTimeout(tick, Math.max(8, wait));
        timers.set(el, tId);
      }

      if (delay > 0) {
        const startTimer = setTimeout(tick, delay);
        timers.set(el, startTimer);
      } else {
        tick();
      }
    });
  }

  /**
   * Run a named sequential list of typewriter items so a new sequence
   * cleanly cancels any previous run with the same sequence key.
   */
  function cancelSequence(key) {
    const prev = sequenceIds.get(key);
    if (prev && Array.isArray(prev.elements)) {
      prev.elements.forEach((el) => {
        if (el) finish(el);
      });
    }
    sequenceIds.set(key, { id: ++seqCounter, elements: [] });
  }

  async function sequence(key, items, options = {}) {
    const {
      startDelay = 0,
      gapMs = 90,
      hideTrailingCursor = true,
      prepareAll = true,
      onDone = null
    } = options;

    cancelSequence(key);
    const seq = sequenceIds.get(key);
    const mySeqId = seq.id;
    const validItems = items.filter((item) => item && item.el);
    seq.elements = validItems.map((item) => item.el);

    if (prepareAll && !prefersReducedMotion) {
      validItems.forEach((item) => {
        const override =
          item.text !== undefined
            ? escapeHtml(item.text).replace(/\n/g, '<br />')
            : item.html;
        prepare(item.el, override);
      });
    }

    if (startDelay > 0 && !prefersReducedMotion) {
      await new Promise((res) => setTimeout(res, startDelay));
      const cur = sequenceIds.get(key);
      if (!cur || cur.id !== mySeqId) return false;
    }

    for (let i = 0; i < validItems.length; i++) {
      const cur = sequenceIds.get(key);
      if (!cur || cur.id !== mySeqId) return false;

      const item = validItems[i];
      const isLast = i === validItems.length - 1;
      const done = await play(item.el, {
        html: item.html,
        text: item.text,
        speed: item.speed !== undefined ? item.speed : 26,
        delay: item.delay || 0,
        pauseScale: item.pauseScale !== undefined ? item.pauseScale : 1,
        keepCursorMs: item.keepCursorMs !== undefined ? item.keepCursorMs : (isLast && !hideTrailingCursor ? 900 : (isLast ? 380 : 90)),
        hideCursor: item.hideCursor || false
      });

      if (!done) return false;

      const afterGap = item.afterGap !== undefined ? item.afterGap : gapMs;
      if (!isLast && afterGap > 0 && !prefersReducedMotion) {
        await new Promise((res) => setTimeout(res, afterGap));
      }
    }

    const finalCur = sequenceIds.get(key);
    if (!finalCur || finalCur.id !== mySeqId) return false;
    if (onDone) onDone();
    return true;
  }

  /**
   * Immediately finish every element currently registered under a sequence key.
   */
  function finishSequence(key) {
    const seq = sequenceIds.get(key);
    if (!seq) return;
    const els = seq.elements.slice();
    sequenceIds.set(key, { id: ++seqCounter, elements: [] });
    els.forEach((el) => finish(el));
  }

  /**
   * Restore an element back to its original snapshot HTML (useful on replay).
   */
  function restore(el) {
    if (!el) return;
    nextRunId(el);
    clearElTimer(el);
    const orig = originals.get(el);
    if (orig !== undefined) {
      el.innerHTML = orig;
    }
    delete el.dataset.twCleanHtml;
    delete el.dataset.twTyping;
    el.classList.remove('tw-typing');
  }

  window.Typewriter = {
    play,
    prepare,
    sequence,
    cancel,
    cancelSequence,
    finish,
    finishSequence,
    restore,
    prefersReducedMotion
  };
})();

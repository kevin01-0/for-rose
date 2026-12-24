/* ============================================================
   Cinematic 3D Glossy Heart Unlock Animation
   Zero-dependency WebGL 3D raymarched heart with Studio lighting,
   Fresnel magenta/purple rim glow, heartbeat pulses, floating
   heart particles, and light-burst reveal transition.
   Gracefully falls back to a shaded 2D heart if WebGL is unavailable.
   ============================================================ */

(() => {
  'use strict';

  const stageEl = document.getElementById('heartUnlockStage');
  const glCanvas = document.getElementById('heartGLCanvas');
  const fxCanvas = document.getElementById('heartFXCanvas');
  const textPrimary = document.getElementById('heartTextPrimary');
  const textSecondary = document.getElementById('heartTextSecondary');
  const flashEl = document.getElementById('heartFlash');

  if (!stageEl || !glCanvas || !fxCanvas) return;

  const fxCtx = fxCanvas.getContext('2d');
  const prefersReducedMotion =
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ============================================================
  // WebGL 3D Raymarched Glossy Heart Shader
  // ============================================================
  const VERT_SRC = `
    attribute vec2 a_pos;
    varying vec2 v_uv;
    void main() {
      v_uv = a_pos;
      gl_Position = vec4(a_pos, 0.0, 1.0);
    }
  `;

  const FRAG_SRC = `
    precision highp float;
    varying vec2 v_uv;

    uniform vec2 u_resolution;
    uniform float u_time;
    uniform float u_scale;
    uniform float u_pulse;
    uniform float u_glow;
    uniform float u_alpha;
    uniform float u_rotY;
    uniform float u_rotX;

    // Smooth 3D Taubin heart implicit field (plump, glossy, authentic 3D volume)
    float heartField(vec3 p) {
      vec3 q = p;
      q.y -= 0.08;
      // Slightly soften vertical tip and keep lush rounded lobes
      float x2 = q.x * q.x;
      float z = q.z * 1.48;
      float z2 = z * z;
      float y = q.y;
      float a = x2 + 2.25 * z2 + y * y - 1.0;
      return a * a * a - (x2 + 0.1125 * z2) * y * y * y;
    }

    // Analytical gradient for silky-smooth glossy normals
    vec3 heartGrad(vec3 p) {
      vec3 q = p;
      q.y -= 0.08;
      float x = q.x;
      float y = q.y;
      float z = q.z * 1.48;
      float x2 = x * x;
      float y2 = y * y;
      float z2 = z * z;
      float a = x2 + 2.25 * z2 + y2 - 1.0;
      float a2 = a * a;
      float y3 = y * y2;
      float dx = 6.0 * a2 * x - 2.0 * x * y3;
      float dy = 6.0 * a2 * y - 3.0 * (x2 + 0.1125 * z2) * y2;
      float dz = (13.5 * a2 * z - 0.225 * z * y3) * 1.48;
      return vec3(dx, dy, dz);
    }

    mat2 rot2(float a) {
      float c = cos(a), s = sin(a);
      return mat2(c, -s, s, c);
    }

    vec3 applyRot(vec3 p) {
      p.yz = rot2(u_rotX) * p.yz;
      p.xz = rot2(u_rotY) * p.xz;
      return p;
    }

    float mapHeart(vec3 p) {
      vec3 q = applyRot(p);
      float s = max(u_scale, 0.001);
      vec3 qs = q / s;
      float f = heartField(qs);
      float g = length(heartGrad(qs));
      // Safe distance bound scaled back to world space
      return (f / (g + 0.22)) * s * 0.52;
    }

    vec3 calcNormal(vec3 p) {
      vec3 q = applyRot(p);
      float s = max(u_scale, 0.001);
      vec3 n = normalize(heartGrad(q / s));
      // Inverse rotate back to world space
      n.xz = rot2(-u_rotY) * n.xz;
      n.yz = rot2(-u_rotX) * n.yz;
      return normalize(n);
    }

    void main() {
      vec2 uv = v_uv;
      float aspect = u_resolution.x / max(u_resolution.y, 1.0);
      uv.x *= aspect;

      // Ambient glowing aura directly behind the heart (synced to heartbeat!)
      float distCenter = length(uv);
      float auraRad = 0.52 + 0.26 * u_scale + 0.18 * u_glow;
      float innerAura = exp(-distCenter * distCenter / (auraRad * auraRad * 0.18));
      float outerAura = exp(-distCenter * distCenter / (auraRad * auraRad * 0.85));

      vec3 auraCol = mix(
        vec3(0.45, 0.14, 0.72), // luminous violet-purple
        vec3(0.98, 0.22, 0.62), // vivid glowing magenta
        clamp(innerAura * 1.15 + u_pulse * 0.35, 0.0, 1.0)
      );
      vec3 col = auraCol * (innerAura * (0.42 + u_glow * 0.58 + u_pulse * 0.28) + outerAura * (0.22 + u_glow * 0.28));
      float alpha = clamp(innerAura * (0.58 + u_glow * 0.4) + outerAura * 0.36, 0.0, 1.0);

      // Camera setup
      vec3 ro = vec3(0.0, 0.0, 3.8);
      vec3 rd = normalize(vec3(uv, -1.68));

      // Fast bounding-sphere check to keep 60 FPS effortless on mobile
      float boundR = 1.48 * max(u_scale, 0.01);
      float b = dot(ro, rd);
      float c = dot(ro, ro) - boundR * boundR;
      float disc = b * b - c;

      if (disc > 0.0 && u_scale > 0.015) {
        float sqrtD = sqrt(disc);
        float t = max(0.0, -b - sqrtD);
        float tMax = -b + sqrtD;

        bool hit = false;
        float minDist = 10.0;

        for (int i = 0; i < 64; i++) {
          vec3 pos = ro + rd * t;
          float d = mapHeart(pos);
          minDist = min(minDist, d);
          if (abs(d) < 0.0045) {
            hit = true;
            break;
          }
          t += max(d * 0.78, 0.008);
          if (t > tMax) break;
        }

        if (hit) {
          vec3 pos = ro + rd * t;
          vec3 N = calcNormal(pos);
          vec3 V = -rd;

          // Studio 3-point romantic lighting
          vec3 L1 = normalize(vec3(-0.55, 0.72, 0.85));  // warm glossy key light
          vec3 L2 = normalize(vec3(0.82, 0.24, 0.48));   // soft purple fill light
          vec3 L3 = normalize(vec3(0.0, -0.85, 0.45));   // pink bounce light

          float diff1 = max(dot(N, L1), 0.0);
          float wrap1 = clamp((dot(N, L1) + 0.55) / 1.55, 0.0, 1.0);
          float diff2 = max(dot(N, L2), 0.0);
          float diff3 = max(dot(N, L3), 0.0);

          // Fresnel glowing edge outline
          float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.35);
          float fresnelSoft = pow(1.0 - max(dot(N, V), 0.0), 1.25);

          // Crisp glossy Blinn-Phong specular highlights
          vec3 H1 = normalize(L1 + V);
          vec3 H2 = normalize(L2 + V);
          float specKey = pow(max(dot(N, H1), 0.0), 48.0);
          float specBroad = pow(max(dot(N, H1), 0.0), 10.0);
          float specRim = pow(max(dot(N, H2), 0.0), 28.0);

          // Rich ruby-pink -> magenta -> lavender-pink surface gradient
          vec3 deepRuby = vec3(0.56, 0.04, 0.29);
          vec3 hotPink  = vec3(0.98, 0.20, 0.56);
          vec3 magenta  = vec3(1.0, 0.42, 0.74);
          vec3 violet   = vec3(0.76, 0.44, 1.0);

          vec3 base = mix(deepRuby, hotPink, wrap1);
          base += magenta * (0.28 + u_pulse * 0.28 + u_glow * 0.42) * (1.0 - fresnelSoft * 0.4);
          base += violet * diff2 * 0.34;
          base += vec3(1.0, 0.52, 0.72) * diff3 * 0.24;

          // Subsurface inner warmth near front-center
          float sss = pow(max(dot(N, V), 0.0), 1.8);
          base += vec3(1.0, 0.26, 0.60) * sss * (0.22 + u_pulse * 0.24 + u_glow * 0.34);

          // Glossy reflections
          vec3 surfaceCol = base;
          surfaceCol += vec3(1.0, 0.94, 0.98) * specKey * 1.15;
          surfaceCol += vec3(1.0, 0.72, 0.90) * specBroad * 0.34;
          surfaceCol += vec3(0.84, 0.64, 1.0) * specRim * 0.68;

          // Luminous glowing rim outline
          vec3 rimColor = mix(vec3(1.0, 0.45, 0.80), vec3(0.86, 0.64, 1.0), 0.45 + 0.35 * sin(u_time * 1.8));
          surfaceCol += rimColor * fresnel * (1.15 + u_pulse * 0.55 + u_glow * 0.9);

          // Gentle white-pink glow crest near climax
          surfaceCol = mix(surfaceCol, vec3(1.0, 0.88, 0.96), clamp(u_glow * 0.38, 0.0, 0.55));

          col = surfaceCol;
          alpha = 1.0;
        } else {
          // Soft luminous outer halo hugging the silhouette
          float edgeGlow = exp(-max(minDist, 0.0) * 14.0);
          col += mix(vec3(1.0, 0.28, 0.66), vec3(0.76, 0.40, 1.0), 0.4) * edgeGlow * (0.55 + u_glow * 0.55);
          alpha = clamp(alpha + edgeGlow * 0.62, 0.0, 1.0);
        }
      }

      gl_FragColor = vec4(col, alpha * u_alpha);
    }
  `;

  function compileShader(gl, type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  }

  let gl = null;
  let glProg = null;
  let uniforms = {};

  function initWebGL() {
    if (gl) return true;
    try {
      gl = glCanvas.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: false })
        || glCanvas.getContext('experimental-webgl', { alpha: true, antialias: true });
      if (!gl) return false;

      const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
      const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
      if (!vs || !fs) return false;

      glProg = gl.createProgram();
      gl.attachShader(glProg, vs);
      gl.attachShader(glProg, fs);
      gl.linkProgram(glProg);
      if (!gl.getProgramParameter(glProg, gl.LINK_STATUS)) return false;

      gl.useProgram(glProg);
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
        gl.STATIC_DRAW
      );
      const loc = gl.getAttribLocation(glProg, 'a_pos');
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

      uniforms = {
        res: gl.getUniformLocation(glProg, 'u_resolution'),
        time: gl.getUniformLocation(glProg, 'u_time'),
        scale: gl.getUniformLocation(glProg, 'u_scale'),
        pulse: gl.getUniformLocation(glProg, 'u_pulse'),
        glow: gl.getUniformLocation(glProg, 'u_glow'),
        alpha: gl.getUniformLocation(glProg, 'u_alpha'),
        rotY: gl.getUniformLocation(glProg, 'u_rotY'),
        rotX: gl.getUniformLocation(glProg, 'u_rotX')
      };

      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      return true;
    } catch {
      gl = null;
      return false;
    }
  }

  let W = 0;
  let H = 0;
  let fxDPR = 1;
  let glDPR = 1;

  function resize() {
    W = window.innerWidth;
    H = window.innerHeight;
    fxDPR = Math.min(window.devicePixelRatio || 1, 2);
    glDPR = Math.min(window.devicePixelRatio || 1, 1.5);

    fxCanvas.width = Math.floor(W * fxDPR);
    fxCanvas.height = Math.floor(H * fxDPR);
    fxCanvas.style.width = `${W}px`;
    fxCanvas.style.height = `${H}px`;
    fxCtx.setTransform(fxDPR, 0, 0, fxDPR, 0, 0);

    glCanvas.width = Math.floor(W * glDPR);
    glCanvas.height = Math.floor(H * glDPR);
    glCanvas.style.width = `${W}px`;
    glCanvas.style.height = `${H}px`;
    if (gl) gl.viewport(0, 0, glCanvas.width, glCanvas.height);
  }

  // ============================================================
  // Crisp 2D Heart Particle, Sparkle & Ring Effects
  // ============================================================
  let particles = [];
  let rings = [];

  function drawMiniHeart(ctx, x, y, size, rot, color, alpha, blur = 10) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.fillStyle = color;
    if (blur > 0) {
      ctx.shadowColor = color;
      ctx.shadowBlur = blur;
    }
    const s = size * 0.56;
    ctx.beginPath();
    ctx.moveTo(0, s * 0.85);
    ctx.bezierCurveTo(-s * 1.45, -s * 0.15, -s * 1.38, -s * 1.38, 0, -s * 0.44);
    ctx.bezierCurveTo(s * 1.38, -s * 1.38, s * 1.45, -s * 0.15, 0, s * 0.85);
    ctx.fill();
    ctx.restore();
  }

  function spawnAmbientOrbiters(count = 16) {
    const cx = W / 2;
    const cy = H / 2 - Math.min(20, H * 0.025);
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + Math.random() * 0.4;
      const rad = Math.min(W, H) * (0.2 + Math.random() * 0.18);
      particles.push({
        type: 'orbit',
        angle: ang,
        radius: rad,
        angVel: (Math.random() > 0.5 ? 1 : -1) * (0.28 + Math.random() * 0.35),
        cx,
        cy,
        size: 5 + Math.random() * 7,
        life: 1,
        decay: 0,
        color: Math.random() > 0.42 ? '#ff8cc6' : Math.random() > 0.5 ? '#d8b4fe' : '#ffffff',
        phase: Math.random() * Math.PI * 2
      });
    }
  }

  function spawnPulseBurst(count = 14) {
    const cx = W / 2;
    const cy = H / 2 - Math.min(20, H * 0.025);
    rings.push({ x: cx, y: cy, r: Math.min(W, H) * 0.11, maxR: Math.min(W, H) * 0.44, alpha: 0.72, lw: 3 });

    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 65 + Math.random() * 145;
      particles.push({
        type: i % 3 === 0 ? 'heart' : 'spark',
        x: cx + Math.cos(ang) * 24,
        y: cy + Math.sin(ang) * 24,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 12,
        size: i % 3 === 0 ? 6 + Math.random() * 7 : 2 + Math.random() * 2.8,
        rot: (Math.random() - 0.5) * 0.8,
        vrot: (Math.random() - 0.5) * 2.2,
        life: 1,
        decay: 0.65 + Math.random() * 0.45,
        color: i % 3 === 0 ? (Math.random() > 0.4 ? '#ff7ab8' : '#ffe6f2') : '#ffe4f5'
      });
    }
  }

  function spawnFinaleExplosion(count = 68) {
    const cx = W / 2;
    const cy = H / 2 - Math.min(20, H * 0.025);
    rings.push({ x: cx, y: cy, r: 22, maxR: Math.max(W, H) * 0.68, alpha: 0.92, lw: 5 });

    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 110 + Math.random() * 340;
      const isHeart = i % 2 === 0;
      particles.push({
        type: isHeart ? 'heart' : 'spark',
        x: cx,
        y: cy,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 35,
        size: isHeart ? 7 + Math.random() * 12 : 2.2 + Math.random() * 3.6,
        rot: (Math.random() - 0.5) * 1.1,
        vrot: (Math.random() - 0.5) * 3.2,
        life: 1,
        decay: 0.48 + Math.random() * 0.36,
        color:
          i % 4 === 0
            ? '#ffffff'
            : i % 4 === 1
              ? '#ff6eb4'
              : i % 4 === 2
                ? '#c084fc'
                : '#ffd1e8'
      });
    }
  }

  // Fallback shaded 2D glossy heart (used only if WebGL is unavailable)
  function drawFallback3DHeart(scale, pulse, glow, alpha, rotY) {
    const cx = W / 2;
    const cy = H / 2 - Math.min(20, H * 0.025);
    const size = Math.min(W, H) * 0.28 * scale;
    const squashX = 0.88 + 0.12 * Math.cos(rotY);

    fxCtx.save();
    fxCtx.translate(cx, cy);
    fxCtx.globalAlpha = Math.max(0, Math.min(1, alpha));

    // Radial glow aura
    const aura = fxCtx.createRadialGradient(0, 0, size * 0.1, 0, 0, size * (1.8 + glow * 0.7));
    aura.addColorStop(0, `rgba(255, 78, 162, ${0.55 + glow * 0.35})`);
    aura.addColorStop(0.5, `rgba(168, 85, 247, ${0.32 + pulse * 0.22})`);
    aura.addColorStop(1, 'rgba(168, 85, 247, 0)');
    fxCtx.fillStyle = aura;
    fxCtx.beginPath();
    fxCtx.arc(0, 0, size * (1.8 + glow * 0.7), 0, Math.PI * 2);
    fxCtx.fill();

    fxCtx.scale(squashX, 1);
    const grad = fxCtx.createRadialGradient(-size * 0.28, -size * 0.35, size * 0.08, 0, size * 0.1, size * 1.15);
    grad.addColorStop(0, '#ffd4eb');
    grad.addColorStop(0.22, '#ff4d9e');
    grad.addColorStop(0.62, '#c81663');
    grad.addColorStop(1, '#5e0a3c');
    fxCtx.fillStyle = grad;
    fxCtx.shadowColor = '#ff5ca8';
    fxCtx.shadowBlur = 26 + pulse * 24 + glow * 32;

    const s = size * 0.76;
    fxCtx.beginPath();
    fxCtx.moveTo(0, s * 0.85);
    fxCtx.bezierCurveTo(-s * 1.45, -s * 0.15, -s * 1.38, -s * 1.38, 0, -s * 0.44);
    fxCtx.bezierCurveTo(s * 1.38, -s * 1.38, s * 1.45, -s * 0.15, 0, s * 0.85);
    fxCtx.fill();

    // Glossy specular crescent
    fxCtx.shadowBlur = 0;
    fxCtx.fillStyle = 'rgba(255, 242, 250, 0.55)';
    fxCtx.beginPath();
    fxCtx.ellipse(-s * 0.44, -s * 0.34, s * 0.22, s * 0.11, -0.58, 0, Math.PI * 2);
    fxCtx.fill();
    fxCtx.restore();
  }

  // Realistic double-peak lub-dub heartbeat function (0..1)
  function heartbeatValue(localT) {
    const lub = Math.exp(-Math.pow((localT - 0.12) / 0.055, 2));
    const dub = 0.62 * Math.exp(-Math.pow((localT - 0.28) / 0.05, 2));
    return Math.min(1, lub + dub);
  }

  function easeOutCubic(t) {
    return 1 - Math.pow(1 - t, 3);
  }

  function easeInOutQuad(t) {
    return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  }

  let running = false;

  // Public API triggered by lock-screen.js when password 1806 succeeds
  window.playHeartUnlock = function playHeartUnlock(onReveal, onDone) {
    if (running) return;
    running = true;

    resize();
    window.addEventListener('resize', resize);

    particles = [];
    rings = [];

    stageEl.hidden = false;
    stageEl.setAttribute('aria-hidden', 'false');
    void stageEl.offsetWidth;
    stageEl.classList.add('active');

    // Reduced-motion accessibility branch: gentle soft glow reveal
    if (prefersReducedMotion) {
      textPrimary.classList.add('visible');
      setTimeout(() => {
        textPrimary.classList.remove('visible');
        textSecondary.classList.add('visible');
      }, 900);
      setTimeout(() => {
        if (onReveal) onReveal();
        stageEl.classList.add('is-fading');
      }, 1900);
      setTimeout(() => {
        stageEl.hidden = true;
        stageEl.classList.remove('active', 'is-fading');
        window.removeEventListener('resize', resize);
        running = false;
        if (onDone) onDone();
      }, 2700);
      return;
    }

    const hasWebGL = initWebGL();
    if (hasWebGL) gl.viewport(0, 0, glCanvas.width, glCanvas.height);

    spawnAmbientOrbiters(16);

    const startTime = performance.now();
    let prevTime = startTime;
    let beatCount = 0;
    let swappedText = false;
    let exploded = false;
    let revealed = false;

    // Show "Unlocked with love ❤️" immediately with typewriter animation
    textPrimary.classList.add('visible');
    if (window.Typewriter) {
      window.Typewriter.play(textPrimary, { speed: 36, delay: 80, keepCursorMs: 420 });
    }

    function frame(now) {
      const elapsed = (now - startTime) / 1000;
      const dt = Math.min(0.05, (now - prevTime) / 1000);
      prevTime = now;

      let scale = 0.08;
      let pulse = 0;
      let glow = 0;
      let heartAlpha = 1;
      const rotY = Math.sin(elapsed * 1.15) * 0.42 + elapsed * 0.24;
      const rotX = Math.sin(elapsed * 0.85) * 0.1;

      if (elapsed < 1.15) {
        // Phase 1: Tiny glowing heart smoothly grows into a large 3D heart
        const p = easeOutCubic(elapsed / 1.15);
        scale = 0.08 + 0.68 * p;
        glow = 0.22 * p;
        heartAlpha = Math.min(1, elapsed / 0.35);
      } else if (elapsed < 3.45) {
        // Phase 2: 3 realistic heartbeat pulses ("lub-dub") with glowing rings & sparkles
        const beatTime = elapsed - 1.15;
        const period = 0.76;
        const beatIdx = Math.floor(beatTime / period);
        const localT = (beatTime % period) / period;
        pulse = heartbeatValue(localT);
        scale = 0.76 + pulse * 0.15;
        glow = 0.24 + pulse * 0.45 + (beatTime / 2.3) * 0.2;

        if (beatIdx >= beatCount && beatIdx < 3) {
          beatCount = beatIdx + 1;
          spawnPulseBurst(beatIdx === 2 ? 22 : 14);
        }
      } else if (elapsed < 4.35) {
        // Phase 3: Intensified pink-purple aura + text shifts to "A little world, made just for you..."
        if (!swappedText) {
          swappedText = true;
          textPrimary.classList.remove('visible');
          setTimeout(() => {
            textSecondary.classList.add('visible');
            if (window.Typewriter) {
              window.Typewriter.play(textSecondary, { speed: 24, keepCursorMs: 300 });
            }
          }, 160);
          spawnPulseBurst(24);
        }
        const p = easeInOutQuad((elapsed - 3.45) / 0.9);
        pulse = 0.35 + 0.45 * Math.sin(p * Math.PI * 2);
        scale = 0.76 + 0.22 * p;
        glow = 0.46 + 0.82 * p;
      } else if (elapsed < 5.25) {
        // Phase 4: Heart expands slightly & bursts into glowing pink & white heart particles!
        if (!exploded) {
          exploded = true;
          spawnFinaleExplosion(74);
          if (flashEl) flashEl.classList.add('burst');
        }
        const p = (elapsed - 4.35) / 0.9;
        scale = 0.98 + 0.48 * easeOutCubic(p);
        glow = 1.3 + 0.4 * p;
        heartAlpha = Math.max(0, 1 - easeInOutQuad(p * 1.15));
      } else {
        // Phase 5: Smooth fade into the original romantic website!
        heartAlpha = 0;
        if (!revealed) {
          revealed = true;
          if (onReveal) onReveal();
          stageEl.classList.add('is-fading');
        }
      }

      // Render 3D WebGL Heart
      if (hasWebGL) {
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        if (heartAlpha > 0.01) {
          gl.uniform2f(uniforms.res, glCanvas.width, glCanvas.height);
          gl.uniform1f(uniforms.time, elapsed);
          gl.uniform1f(uniforms.scale, scale);
          gl.uniform1f(uniforms.pulse, pulse);
          gl.uniform1f(uniforms.glow, glow);
          gl.uniform1f(uniforms.alpha, heartAlpha);
          gl.uniform1f(uniforms.rotY, rotY);
          gl.uniform1f(uniforms.rotX, rotX);
          gl.drawArrays(gl.TRIANGLES, 0, 6);
        }
      }

      // Render 2D FX Canvas (fallback heart + crisp glowing particles & rings)
      fxCtx.clearRect(0, 0, W, H);
      if (!hasWebGL && heartAlpha > 0.01) {
        drawFallback3DHeart(scale, pulse, glow, heartAlpha, rotY);
      }

      // Expanding pulse rings
      for (let i = rings.length - 1; i >= 0; i--) {
        const rg = rings[i];
        rg.r += (rg.maxR - rg.r) * Math.min(1, dt * 3.8) + 28 * dt;
        rg.alpha -= 1.05 * dt;
        if (rg.alpha <= 0) {
          rings.splice(i, 1);
          continue;
        }
        fxCtx.save();
        fxCtx.globalAlpha = Math.max(0, rg.alpha);
        fxCtx.strokeStyle = 'rgba(255, 168, 218, 0.85)';
        fxCtx.lineWidth = rg.lw;
        fxCtx.shadowColor = '#ec4899';
        fxCtx.shadowBlur = 14;
        fxCtx.beginPath();
        fxCtx.arc(rg.x, rg.y, rg.r, 0, Math.PI * 2);
        fxCtx.stroke();
        fxCtx.restore();
      }

      // Orbiting & bursting particles
      for (let i = particles.length - 1; i >= 0; i--) {
        const pt = particles[i];
        if (pt.type === 'orbit') {
          if (exploded) {
            // Fling orbiters gracefully outward during explosion
            const ox = pt.cx + Math.cos(pt.angle) * pt.radius;
            const oy = pt.cy + Math.sin(pt.angle) * pt.radius * 0.72;
            const ang = Math.atan2(oy - pt.cy, ox - pt.cx);
            pt.type = 'heart';
            pt.x = ox;
            pt.y = oy;
            pt.vx = Math.cos(ang) * (120 + Math.random() * 140);
            pt.vy = Math.sin(ang) * (120 + Math.random() * 140);
            pt.rot = 0;
            pt.vrot = (Math.random() - 0.5) * 2.5;
            pt.decay = 0.72;
            continue;
          }
          pt.angle += pt.angVel * dt;
          const x = pt.cx + Math.cos(pt.angle) * (pt.radius + pulse * 16);
          const y = pt.cy + Math.sin(pt.angle) * (pt.radius * 0.68 + pulse * 12) + Math.sin(elapsed * 2 + pt.phase) * 8;
          const tw = 0.55 + 0.45 * Math.sin(elapsed * 3.4 + pt.phase);
          drawMiniHeart(fxCtx, x, y, pt.size, Math.sin(elapsed + pt.phase) * 0.25, pt.color, tw * Math.min(1, elapsed / 0.6), 12);
          continue;
        }

        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vx *= 0.975;
        pt.vy *= 0.975;
        pt.vy += 26 * dt;
        pt.life -= pt.decay * dt;
        if (pt.life <= 0) {
          particles.splice(i, 1);
          continue;
        }

        if (pt.type === 'heart') {
          pt.rot += pt.vrot * dt;
          drawMiniHeart(fxCtx, pt.x, pt.y, pt.size, pt.rot, pt.color, pt.life, 12);
        } else {
          fxCtx.save();
          fxCtx.globalAlpha = pt.life;
          fxCtx.fillStyle = pt.color;
          fxCtx.shadowColor = pt.color;
          fxCtx.shadowBlur = 10;
          fxCtx.beginPath();
          fxCtx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
          fxCtx.fill();
          fxCtx.restore();
        }
      }

      if (elapsed < 6.25) {
        requestAnimationFrame(frame);
      } else {
        stageEl.hidden = true;
        stageEl.setAttribute('aria-hidden', 'true');
        stageEl.classList.remove('active', 'is-fading');
        textPrimary.classList.remove('visible');
        textSecondary.classList.remove('visible');
        if (flashEl) flashEl.classList.remove('burst');
        window.removeEventListener('resize', resize);
        running = false;
        if (onDone) onDone();
      }
    }

    requestAnimationFrame(frame);
  };
})();

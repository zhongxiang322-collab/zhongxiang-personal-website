/* =========================================================
   钟翔个人主页 · 交互与渲染驱动
   - 统一 rAF 循环，只渲染可见且在播放的画布
   - 导出 PNG / 录制视频（MediaRecorder，优先 MP4，退回 WebM）
   - 十字准星光标、滚动显现、目录高亮
   ========================================================= */
(function () {
  'use strict';

  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = window.matchMedia('(pointer: fine)').matches;
  document.documentElement.classList.add('js');

  /* ---------- 画布实例 ---------- */
  const instances = new Map();
  const newSeed = () => Math.floor(Math.random() * 9000) + 1000;

  function initInstance(inst) {
    inst.time = reduce ? inst.sk.still || 0 : 0;
    inst.s.requestRegen = false;
    inst.sk.init(inst.s, inst.w, inst.h);
    render(inst, 0);
  }

  function render(inst, dt) {
    const { ctx } = inst;
    ctx.setTransform(inst.dpr, 0, 0, inst.dpr, 0, 0);
    inst.sk.draw(ctx, inst.w, inst.h, inst.time, inst.s, dt);
  }

  function resize(inst) {
    const rect = inst.canvas.getBoundingClientRect();
    const w = Math.round(rect.width), h = Math.round(rect.height);
    if (!w || !h || (w === inst.w && h === inst.h)) return;
    inst.dpr = Math.min(window.devicePixelRatio || 1, 2);
    inst.w = w; inst.h = h;
    inst.canvas.width = Math.round(w * inst.dpr);
    inst.canvas.height = Math.round(h * inst.dpr);
    initInstance(inst);
  }

  function setup(canvas) {
    const sk = window.Sketches[canvas.dataset.sketch];
    if (!sk) return;
    const inst = {
      id: canvas.id,
      name: canvas.dataset.sketch,
      canvas,
      ctx: canvas.getContext('2d'),
      sk,
      s: { seed: newSeed(), mouse: { x: -999, y: -999, active: false }, variant: canvas.dataset.variant || '' },
      time: 0, w: 0, h: 0, dpr: 1,
      playing: !reduce,
      visible: false,
      recording: false,
    };
    instances.set(canvas.id, inst);

    canvas.addEventListener('pointermove', (e) => {
      const r = canvas.getBoundingClientRect();
      inst.s.mouse.x = e.clientX - r.left;
      inst.s.mouse.y = e.clientY - r.top;
      inst.s.mouse.active = true;
      if (!inst.playing && !reduce) render(inst, 0);
    });
    canvas.addEventListener('pointerleave', () => { inst.s.mouse.active = false; });

    new ResizeObserver(() => resize(inst)).observe(canvas);
    io.observe(canvas);
    resize(inst);
  }

  const io = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      const inst = instances.get(en.target.id);
      if (inst) inst.visible = en.isIntersecting;
    });
  }, { rootMargin: '120px' });

  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    instances.forEach((inst) => {
      if (!inst.visible || !(inst.playing || inst.recording)) return;
      inst.time += dt;
      render(inst, dt);
      if (inst.s.requestRegen && !inst.recording) {
        inst.s.seed = newSeed();
        initInstance(inst);
      }
    });
    requestAnimationFrame(frame);
  }

  function regen(inst) {
    inst.s.seed = newSeed();
    initInstance(inst);
  }

  /* ---------- 导出 ---------- */
  function download(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  function exportPNG(inst) {
    inst.canvas.toBlob((b) => {
      if (b) download(b, `zhongxiang-${inst.name}-${inst.s.seed}.png`);
      announce(`已导出图片：${inst.name}-${inst.s.seed}.png`);
    }, 'image/png');
  }

  function pickMime() {
    if (!window.MediaRecorder) return null;
    const list = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
    return list.find((m) => MediaRecorder.isTypeSupported(m)) || null;
  }

  function recordVideo(inst, btn, seconds) {
    const mime = pickMime();
    if (!mime || !inst.canvas.captureStream) {
      announce('当前浏览器不支持录制视频，请使用最新版 Chrome / Edge。');
      return;
    }
    if (inst.recording) return;
    const stream = inst.canvas.captureStream(60);
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8_000_000 });
    const chunks = [];
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    const labelEl = btn.querySelector('.btn-label');
    const original = labelEl.textContent;
    rec.onstop = () => {
      inst.recording = false;
      btn.classList.remove('is-recording');
      btn.disabled = false;
      labelEl.textContent = original;
      const ext = mime.includes('mp4') ? 'mp4' : 'webm';
      download(new Blob(chunks, { type: mime }), `zhongxiang-${inst.name}-${inst.s.seed}.${ext}`);
      announce(`视频已生成（${ext.toUpperCase()}，${seconds} 秒）`);
    };
    // 从头开始录，画面更完整
    inst.time = 0;
    inst.s.requestRegen = false;
    inst.sk.init(inst.s, inst.w, inst.h);
    inst.recording = true;
    btn.classList.add('is-recording');
    btn.disabled = true;
    rec.start(250);
    let left = seconds;
    labelEl.textContent = `录制中 ${left}s`;
    const timer = setInterval(() => {
      left -= 1;
      if (left > 0) labelEl.textContent = `录制中 ${left}s`;
      else { clearInterval(timer); rec.stop(); stream.getTracks().forEach((t) => t.stop()); }
    }, 1000);
  }

  const live = document.getElementById('live');
  function announce(msg) {
    if (!live) return;
    live.textContent = msg;
    live.classList.add('show');
    clearTimeout(announce._t);
    announce._t = setTimeout(() => live.classList.remove('show'), 2600);
  }

  /* ---------- 按钮 ---------- */
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const act = btn.dataset.action;
    if (act === 'copy') {
      const targetEl = btn.dataset.copyTarget ? document.getElementById(btn.dataset.copyTarget) : null;
      const text = targetEl ? targetEl.textContent.trim() : (btn.dataset.copy || '');
      const label = btn.dataset.copyLabel || '内容';
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(() => announce(`已复制${label}`)).catch(() => announce(`已准备${label}`));
      } else {
        announce(`已准备${label}`);
      }
      return;
    }
    const inst = instances.get(btn.dataset.target);
    if (!inst) return;
    if (act === 'toggle') {
      inst.playing = !inst.playing;
      btn.setAttribute('aria-pressed', String(!inst.playing));
      btn.querySelector('.btn-label').textContent = inst.playing ? '暂停' : '播放';
      btn.classList.toggle('is-paused', !inst.playing);
    } else if (act === 'regen') {
      regen(inst);
    } else if (act === 'png') {
      exportPNG(inst);
    } else if (act === 'video') {
      recordVideo(inst, btn, Number(btn.dataset.seconds || 6));
    }
  });

  // 首屏画布：点击换一栋
  const hero = document.getElementById('cv-hero');
  if (hero) hero.addEventListener('click', () => { const i = instances.get('cv-hero'); if (i) regen(i); });

  // 暂停按钮初始状态（减少动态时）
  if (reduce) {
    document.querySelectorAll('[data-action="toggle"]').forEach((b) => {
      b.setAttribute('aria-pressed', 'true');
      b.classList.add('is-paused');
      b.querySelector('.btn-label').textContent = '播放';
    });
  }

  /* ---------- 启动（等字体就绪，粒子文字需要它） ---------- */
  function start() {
    document.querySelectorAll('canvas[data-sketch]').forEach(setup);
    requestAnimationFrame(frame);
  }
  const fontsReady = document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve();
  Promise.race([fontsReady, new Promise((r) => setTimeout(r, 1800))]).then(start);

  /* ---------- 十字准星光标 ---------- */
  if (finePointer && !reduce) {
    const root = document.documentElement;
    root.classList.add('has-cursor');
    const cx = document.createElement('div'); cx.className = 'cursor-x';
    const cy = document.createElement('div'); cy.className = 'cursor-y';
    const dot = document.createElement('div'); dot.className = 'cursor-dot';
    const tag = document.createElement('div'); tag.className = 'cursor-tag';
    [cx, cy, dot, tag].forEach((el) => { el.setAttribute('aria-hidden', 'true'); document.body.appendChild(el); });
    let x = -100, y = -100, rx = -100, ry = -100;
    window.addEventListener('pointermove', (e) => {
      x = e.clientX; y = e.clientY;
      root.classList.add('cursor-on');
      const hot = e.target.closest('a, button, canvas, [role="button"]');
      root.classList.toggle('cursor-hot', !!hot);
    }, { passive: true });
    document.addEventListener('pointerleave', () => root.classList.remove('cursor-on'));
    (function tick() {
      rx += (x - rx) * 0.35; ry += (y - ry) * 0.35;
      cx.style.transform = `translate3d(${x}px,0,0)`;
      cy.style.transform = `translate3d(0,${y}px,0)`;
      dot.style.transform = `translate3d(${rx}px,${ry}px,0) translate(-50%,-50%)`;
      tag.style.transform = `translate3d(${x + 14}px,${y + 14}px,0)`;
      tag.textContent = `X ${String(Math.round(x)).padStart(4, '0')}  Y ${String(Math.round(y + window.scrollY)).padStart(5, '0')}`;
      requestAnimationFrame(tick);
    })();
  }

  /* ---------- 滚动显现 ---------- */
  const revealIO = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (en.isIntersecting) { en.target.classList.add('in'); revealIO.unobserve(en.target); }
    });
  }, { rootMargin: '0px 0px -8% 0px' });
  document.querySelectorAll('.reveal').forEach((el) => revealIO.observe(el));

  /* ---------- 目录高亮 ---------- */
  const tocLinks = [...document.querySelectorAll('.toc a')];
  const secIO = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (!en.isIntersecting) return;
      tocLinks.forEach((a) => a.classList.toggle('active', a.getAttribute('href') === `#${en.target.id}`));
    });
  }, { rootMargin: '-40% 0px -55% 0px' });
  document.querySelectorAll('main section[id]').forEach((s) => secIO.observe(s));

  /* ---------- 年份 ---------- */
  const y = document.getElementById('year');
  if (y) y.textContent = new Date().getFullYear();
})();

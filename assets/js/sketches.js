/* =========================================================
   钟翔个人主页 · 代码画画 (Generative sketches)
   每个 sketch：{ still, init(s,w,h), draw(ctx,w,h,t,s,dt) }
   - t：秒；dt：帧间隔秒；s：状态（seed / mouse / variant）
   - 全部为原生 Canvas 2D，无第三方依赖
   ========================================================= */
(function () {
  'use strict';

  const C = {
    paper: '#EDE7DA',
    paper3: '#F5F1E8',
    ink: '#1B1F1D',
    blue: '#2747D6',
    orange: '#E8512A',
    mute: '#8A8373',
  };
  const MONO = '"JetBrains Mono", ui-monospace, Consolas, monospace';
  const SANS = '"Noto Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif';

  /* ---------- 工具 ---------- */
  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function makeNoise(seed) {
    const r = rng(seed);
    const perm = Array.from({ length: 256 }, (_, i) => i);
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [perm[i], perm[j]] = [perm[j], perm[i]];
    }
    const p = new Uint8Array(512);
    for (let i = 0; i < 512; i++) p[i] = perm[i & 255];
    const v = new Float32Array(256);
    for (let i = 0; i < 256; i++) v[i] = r();
    const fade = (t) => t * t * (3 - 2 * t);
    const n = function (x, y) {
      const xi = Math.floor(x), yi = Math.floor(y);
      const xf = x - xi, yf = y - yi;
      const X = xi & 255, Y = yi & 255;
      const a = v[p[p[X] + Y]], b = v[p[p[X + 1] + Y]];
      const c = v[p[p[X] + Y + 1]], d = v[p[p[X + 1] + Y + 1]];
      const u = fade(xf), w = fade(yf);
      const top = a + (b - a) * u, bot = c + (d - c) * u;
      return top + (bot - top) * w;
    };
    return function fbm(x, y) {
      return n(x, y) * 0.6 + n(x * 2.03, y * 2.03) * 0.28 + n(x * 4.1, y * 4.1) * 0.12;
    };
  }

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;

  function draftGrid(ctx, w, h, step) {
    ctx.save();
    ctx.lineWidth = 1;
    for (let i = 0, x = 0; x <= w; i++, x += step) {
      ctx.strokeStyle = i % 5 === 0 ? 'rgba(39,71,214,0.14)' : 'rgba(39,71,214,0.06)';
      ctx.beginPath(); ctx.moveTo(Math.round(x) + 0.5, 0); ctx.lineTo(Math.round(x) + 0.5, h); ctx.stroke();
    }
    for (let i = 0, y = 0; y <= h; i++, y += step) {
      ctx.strokeStyle = i % 5 === 0 ? 'rgba(39,71,214,0.14)' : 'rgba(39,71,214,0.06)';
      ctx.beginPath(); ctx.moveTo(0, Math.round(y) + 0.5); ctx.lineTo(w, Math.round(y) + 0.5); ctx.stroke();
    }
    ctx.restore();
  }

  function label(ctx, text, x, y, opts) {
    const o = Object.assign({ size: 10, color: C.ink, align: 'left', font: MONO, weight: 400, alpha: 1 }, opts || {});
    ctx.save();
    ctx.globalAlpha = o.alpha;
    ctx.fillStyle = o.color;
    ctx.font = `${o.weight} ${o.size}px ${o.font}`;
    ctx.textAlign = o.align;
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y);
    ctx.restore();
  }

  /* =========================================================
     1. 立面 Elevation —— 随机生成高层立面，画完后电流沿结构线流动
     ========================================================= */
  const elevation = {
    still: 9,
    init(s, w, h) {
      const r = rng(s.seed);
      const hero = s.variant === 'hero';
      const segs = [];
      const labels = [];
      let total = 0;
      const push = (x1, y1, x2, y2, kind) => {
        const len = Math.hypot(x2 - x1, y2 - y1);
        if (len < 0.5) return;
        segs.push({ x1, y1, x2, y2, len, kind, at: total });
        total += len;
      };

      const padX = w * 0.08;
      const ground = h - Math.max(34, h * 0.12);
      const floors = (hero ? 12 : 8) + Math.floor(r() * (hero ? 14 : 12));
      const bays = 4 + Math.floor(r() * 5);
      const maxH = ground - h * 0.12;
      const fh = maxH / (floors + 1.2);
      let bw = fh * (1.15 + r() * 0.7);
      if (bw * bays > w * 0.58) bw = (w * 0.58) / bays;
      const W = bw * bays;
      const x0 = Math.round(w * 0.46 - W / 2);
      const top = ground - floors * fh;
      const style = Math.floor(r() * 3);

      // 地坪线
      push(padX * 0.5, ground, w - padX * 0.5, ground, 'ground');

      // 外框竖线（按层拆分，便于电流在节点处转向）
      for (let i = 0; i < floors; i++) {
        const yb = ground - i * fh, yt = ground - (i + 1) * fh;
        push(x0, yb, x0, yt, 'main');
        push(x0 + W, yb, x0 + W, yt, 'main');
      }

      // 每一层：楼板线 + 窗
      for (let i = 0; i < floors; i++) {
        const yb = ground - i * fh;
        const yt = yb - fh;
        push(x0, yt, x0 + W, yt, i === floors - 1 ? 'main' : 'floor');
        for (let b = 0; b < bays; b++) {
          const bx = x0 + b * bw;
          if (i === 0 && b === Math.floor(bays / 2)) {
            // 入口
            const dx = bx + bw * 0.2, dw = bw * 0.6, dy = yb - fh * 0.82;
            push(dx, yb, dx, dy, 'thin'); push(dx, dy, dx + dw, dy, 'thin'); push(dx + dw, dy, dx + dw, yb, 'thin');
            push(dx + dw / 2, dy, dx + dw / 2, yb, 'thin');
            continue;
          }
          if (style === 0) {
            const wx = bx + bw * 0.16, wy = yt + fh * 0.24, ww = bw * 0.68, wh = fh * 0.5;
            push(wx, wy, wx + ww, wy, 'thin'); push(wx + ww, wy, wx + ww, wy + wh, 'thin');
            push(wx + ww, wy + wh, wx, wy + wh, 'thin'); push(wx, wy + wh, wx, wy, 'thin');
            push(wx + ww / 2, wy, wx + ww / 2, wy + wh, 'thin');
          } else if (style === 1) {
            for (let k = 0; k < 2; k++) {
              const wx = bx + bw * (0.14 + k * 0.42), wy = yt + fh * 0.2, ww = bw * 0.3, wh = fh * 0.6;
              push(wx, wy, wx + ww, wy, 'thin'); push(wx + ww, wy, wx + ww, wy + wh, 'thin');
              push(wx + ww, wy + wh, wx, wy + wh, 'thin'); push(wx, wy + wh, wx, wy, 'thin');
            }
          } else {
            const wx = bx + bw * 0.08, wy = yt + fh * 0.12, ww = bw * 0.84, wh = fh * 0.76;
            push(wx, wy, wx + ww, wy, 'thin'); push(wx, wy + wh, wx + ww, wy + wh, 'thin');
            push(wx, wy, wx, wy + wh, 'thin'); push(wx + ww, wy, wx + ww, wy + wh, 'thin');
            push(wx, wy + wh * 0.72, wx + ww, wy + wh * 0.72, 'thin');
          }
        }
      }

      // 屋顶：女儿墙 + 机房
      const ph = fh * 0.35;
      push(x0 - 4, top - ph, x0 + W + 4, top - ph, 'main');
      push(x0 - 4, top - ph, x0 - 4, top, 'main');
      push(x0 + W + 4, top - ph, x0 + W + 4, top, 'main');
      const mw = W * (0.25 + r() * 0.25), mx = x0 + W * (0.15 + r() * 0.4), mh = fh * 1.1;
      push(mx, top - ph, mx, top - ph - mh, 'main');
      push(mx, top - ph - mh, mx + mw, top - ph - mh, 'main');
      push(mx + mw, top - ph - mh, mx + mw, top - ph, 'main');

      // 尺寸标注
      const dx = x0 + W + Math.max(26, w * 0.05);
      push(dx, ground, dx, top, 'dim');
      for (let i = 0; i <= floors; i++) {
        const y = ground - i * fh;
        push(dx - 4, y + 4, dx + 4, y - 4, 'dim');
        push(dx - 8, y, dx, y, 'dim');
        if (i < floors && (i % 3 === 0)) labels.push({ text: '3000', x: dx + 8, y: y - fh / 2, at: total, size: 9, color: C.blue });
      }
      const dx2 = dx + Math.max(34, w * 0.06);
      push(dx2, ground, dx2, top - ph, 'dim');
      push(dx2 - 4, ground + 4, dx2 + 4, ground - 4, 'dim');
      push(dx2 - 4, top - ph + 4, dx2 + 4, top - ph - 4, 'dim');
      labels.push({ text: `H = ${(floors * 3).toFixed(1)} m`, x: dx2 + 8, y: (ground + top) / 2, at: total, size: 10, color: C.blue, rot: true });

      // 轴号
      for (let b = 0; b <= bays; b++) {
        const bx = x0 + b * bw;
        push(bx, ground + 6, bx, ground + 16, 'dim');
        labels.push({ text: String(b + 1), x: bx, y: ground + 24, at: total, size: 9, color: C.blue, align: 'center', circle: true });
      }

      // 图名
      labels.push({ text: `ELEVATION A-A  ·  1:${hero ? 200 : 150}`, x: padX * 0.5, y: h - 12, at: total, size: 10, color: C.ink });
      labels.push({ text: `SEED ${String(s.seed).padStart(4, '0')}  ·  ${floors}F × ${bays} BAYS`, x: w - padX * 0.5, y: h - 12, at: total, size: 10, color: C.mute, align: 'right' });

      // 电流网络（主结构线）
      const graph = segs.filter((g) => g.kind === 'main' || g.kind === 'floor');
      const key = (x, y) => `${Math.round(x)},${Math.round(y)}`;
      const nodes = new Map();
      graph.forEach((g, i) => {
        [key(g.x1, g.y1), key(g.x2, g.y2)].forEach((k) => {
          if (!nodes.has(k)) nodes.set(k, []);
          nodes.get(k).push(i);
        });
      });
      const particles = [];
      const pc = hero ? 34 : 22;
      for (let i = 0; i < pc; i++) {
        particles.push({ seg: Math.floor(r() * graph.length), u: r(), dir: r() < 0.5 ? 1 : -1, speed: 70 + r() * 90, trail: [] });
      }

      Object.assign(s, { segs, labels, total, graph, nodes, key, particles, r, drawDur: hero ? 5.5 : 4.5, life: hero ? 24 : 20 });
    },

    draw(ctx, w, h, t, s, dt) {
      ctx.fillStyle = C.paper3;
      ctx.fillRect(0, 0, w, h);
      draftGrid(ctx, w, h, 20);

      const prog = clamp(t / s.drawDur, 0, 1);
      const eased = 1 - Math.pow(1 - prog, 2.2);
      const reach = eased * s.total;

      ctx.lineCap = 'round';
      for (const g of s.segs) {
        if (g.at > reach) break;
        const f = clamp((reach - g.at) / g.len, 0, 1);
        if (g.kind === 'ground') { ctx.strokeStyle = C.ink; ctx.lineWidth = 2.2; }
        else if (g.kind === 'main') { ctx.strokeStyle = C.ink; ctx.lineWidth = 1.5; }
        else if (g.kind === 'floor') { ctx.strokeStyle = 'rgba(27,31,29,0.75)'; ctx.lineWidth = 1; }
        else if (g.kind === 'dim') { ctx.strokeStyle = C.blue; ctx.lineWidth = 0.9; }
        else { ctx.strokeStyle = 'rgba(27,31,29,0.55)'; ctx.lineWidth = 0.8; }
        ctx.beginPath();
        ctx.moveTo(g.x1, g.y1);
        ctx.lineTo(lerp(g.x1, g.x2, f), lerp(g.y1, g.y2, f));
        ctx.stroke();
      }

      // 标注文字
      for (const L of s.labels) {
        if (L.at > reach + 1) continue;
        if (L.circle) {
          ctx.beginPath(); ctx.strokeStyle = C.blue; ctx.lineWidth = 0.9;
          ctx.arc(L.x, L.y, 7, 0, Math.PI * 2); ctx.stroke();
        }
        if (L.rot) {
          ctx.save(); ctx.translate(L.x, L.y); ctx.rotate(-Math.PI / 2);
          label(ctx, L.text, 0, 0, { size: L.size, color: L.color, align: 'center' });
          ctx.restore();
        } else {
          label(ctx, L.text, L.x, L.y, { size: L.size, color: L.color, align: L.align || 'left' });
        }
      }

      // 电流
      if (prog >= 1) {
        const fadeIn = clamp((t - s.drawDur) / 1.2, 0, 1);
        for (const p of s.particles) {
          let g = s.graph[p.seg];
          p.u += (p.dir * p.speed * dt) / g.len;
          if (p.u > 1 || p.u < 0) {
            const endX = p.u > 1 ? g.x2 : g.x1, endY = p.u > 1 ? g.y2 : g.y1;
            const k = s.key(endX, endY);
            const opts = (s.nodes.get(k) || []).filter((i) => i !== p.seg);
            const next = opts.length ? opts[Math.floor(s.r() * opts.length)] : Math.floor(s.r() * s.graph.length);
            const ng = s.graph[next];
            if (s.key(ng.x1, ng.y1) === k) { p.u = 0; p.dir = 1; }
            else if (s.key(ng.x2, ng.y2) === k) { p.u = 1; p.dir = -1; }
            else { p.u = s.r(); p.trail.length = 0; }
            p.seg = next; g = ng;
          }
          const x = lerp(g.x1, g.x2, p.u), y = lerp(g.y1, g.y2, p.u);
          p.trail.push(x, y);
          if (p.trail.length > 16) p.trail.splice(0, 2);
          ctx.strokeStyle = `rgba(232,81,42,${0.55 * fadeIn})`;
          ctx.lineWidth = 2;
          ctx.beginPath();
          for (let i = 0; i < p.trail.length; i += 2) {
            if (i === 0) ctx.moveTo(p.trail[i], p.trail[i + 1]); else ctx.lineTo(p.trail[i], p.trail[i + 1]);
          }
          ctx.stroke();
          ctx.fillStyle = `rgba(232,81,42,${fadeIn})`;
          ctx.beginPath(); ctx.arc(x, y, 2.4, 0, Math.PI * 2); ctx.fill();
        }
        label(ctx, '● CURRENT FLOWING', w * 0.04, 18, { size: 10, color: C.orange, alpha: fadeIn });
      } else {
        label(ctx, `DRAWING … ${Math.round(prog * 100)}%`, w * 0.04, 18, { size: 10, color: C.blue });
      }

      if (t > s.life && !s.noAutoRegen) s.requestRegen = true;
    },
  };

  /* =========================================================
     2. 76.8V —— 24 颗 3.2V 磷酸铁锂电芯串联
     ========================================================= */
  const cells = {
    still: 3,
    init(s, w, h) {
      const cols = 6, rows = 4;
      const areaW = w * 0.84, areaH = h * 0.6;
      const gap = Math.max(6, w * 0.014);
      const cw = (areaW - gap * (cols - 1)) / cols;
      const ch = (areaH - gap * (rows - 1)) / rows;
      const ox = (w - areaW) / 2, oy = h * 0.18;
      const list = [];
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const cc = r % 2 === 0 ? c : cols - 1 - c; // 蛇形串联
          list.push({ x: ox + cc * (cw + gap), y: oy + r * (ch + gap), w: cw, h: ch, k: list.length });
        }
      }
      Object.assign(s, { list, cw, ch });
    },
    draw(ctx, w, h, t, s) {
      ctx.fillStyle = C.paper3; ctx.fillRect(0, 0, w, h);
      draftGrid(ctx, w, h, 20);
      label(ctx, 'LFP 3.2V × 24S = 76.8V', w * 0.08, h * 0.08, { size: 12, color: C.ink, weight: 500 });
      label(ctx, '两三轮车动力电池包 · 串联示意', w * 0.92, h * 0.08, { size: 11, color: C.mute, align: 'right', font: SANS });

      // 汇流排（蛇形路径）
      ctx.save();
      ctx.strokeStyle = C.orange; ctx.lineWidth = 2; ctx.setLineDash([6, 6]);
      ctx.lineDashOffset = -t * 40;
      ctx.beginPath();
      s.list.forEach((c, i) => {
        const cx = c.x + c.w / 2, cy = c.y + c.h * 0.08;
        if (i === 0) ctx.moveTo(cx, cy); else ctx.lineTo(cx, cy);
      });
      ctx.stroke();
      ctx.restore();

      let sum = 0;
      for (const c of s.list) {
        const lvl = 0.55 + 0.38 * Math.sin(t * 1.3 - c.k * 0.3);
        sum += lvl;
        const r = Math.min(6, c.w * 0.08);
        // 极柱
        ctx.fillStyle = C.ink;
        ctx.fillRect(c.x + c.w * 0.18, c.y - 4, c.w * 0.14, 4);
        ctx.fillRect(c.x + c.w * 0.68, c.y - 4, c.w * 0.14, 4);
        // 电芯外壳
        ctx.beginPath(); ctx.roundRect(c.x, c.y, c.w, c.h, r);
        ctx.fillStyle = C.paper; ctx.fill();
        // 电量
        ctx.save(); ctx.clip();
        const fy = c.y + c.h * (1 - lvl);
        ctx.fillStyle = lvl > 0.88 ? C.orange : C.blue;
        ctx.globalAlpha = 0.9;
        ctx.fillRect(c.x, fy, c.w, c.h);
        ctx.globalAlpha = 0.25; ctx.fillStyle = '#fff';
        ctx.fillRect(c.x, fy, c.w, 2);
        ctx.restore();
        ctx.strokeStyle = C.ink; ctx.lineWidth = 1.3;
        ctx.beginPath(); ctx.roundRect(c.x, c.y, c.w, c.h, r); ctx.stroke();
        label(ctx, String(c.k + 1).padStart(2, '0'), c.x + 6, c.y + 12, { size: 9, color: lvl > 0.92 ? C.paper : C.ink });
        label(ctx, '3.2V', c.x + c.w - 6, c.y + c.h - 10, { size: 9, color: C.paper, align: 'right' });
      }
      const soc = Math.round((sum / s.list.length) * 100);
      const by = h * 0.88;
      label(ctx, `PACK 76.8V · SOC ${soc}%（演示数据）`, w * 0.08, by, { size: 11, color: C.ink });
      const bw = w * 0.3, bx = w * 0.92 - bw;
      ctx.strokeStyle = C.ink; ctx.lineWidth = 1; ctx.strokeRect(bx, by - 6, bw, 12);
      ctx.fillStyle = C.blue; ctx.fillRect(bx + 2, by - 4, (bw - 4) * (soc / 100), 8);
    },
  };

  /* =========================================================
     3. 航线 —— 重庆 → 卡拉奇 / 拉合尔 / 雅加达
     ========================================================= */
  const CITIES = {
    CKG: { name: '重庆', lon: 106.55, lat: 29.56 },
    KHI: { name: '卡拉奇', lon: 67.01, lat: 24.86 },
    LHE: { name: '拉合尔', lon: 74.36, lat: 31.52 },
    CGK: { name: '雅加达', lon: 106.85, lat: -6.21 },
  };
  function haversine(a, b) {
    const R = 6371, rad = Math.PI / 180;
    const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
    const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(x));
  }
  const routes = {
    still: 6,
    init(s, w, h) {
      const L0 = 56, L1 = 124, B0 = -14, B1 = 42;
      const m = 24;
      const proj = (lon, lat) => [m + ((lon - L0) / (L1 - L0)) * (w - 2 * m), m + ((B1 - lat) / (B1 - B0)) * (h - 2 * m)];
      const pts = {};
      for (const k in CITIES) pts[k] = proj(CITIES[k].lon, CITIES[k].lat);
      const pairs = [['CKG', 'KHI'], ['CKG', 'LHE'], ['CKG', 'CGK']];
      const arcs = pairs.map(([a, b], i) => {
        const [x1, y1] = pts[a], [x2, y2] = pts[b];
        const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
        const dx = x2 - x1, dy = y2 - y1, d = Math.hypot(dx, dy);
        let nx = -dy / d, ny = dx / d;
        if (ny > 0) { nx = -nx; ny = -ny; } // 向上拱
        if (b === 'CGK') { nx = Math.abs(nx); ny = 0; } // 南北向时向东拱
        const off = d * 0.22;
        return { a, b, x1, y1, x2, y2, cx: mx + nx * off, cy: my + ny * off, km: haversine(CITIES[a], CITIES[b]), i };
      });
      Object.assign(s, { proj, pts, arcs, L0, L1, B0, B1, m });
    },
    draw(ctx, w, h, t, s) {
      ctx.fillStyle = C.paper3; ctx.fillRect(0, 0, w, h);
      // 点阵
      ctx.fillStyle = 'rgba(27,31,29,0.18)';
      for (let lon = s.L0; lon <= s.L1; lon += 2) {
        for (let lat = s.B0; lat <= s.B1; lat += 2) {
          const [x, y] = s.proj(lon, lat);
          ctx.fillRect(x, y, 1.2, 1.2);
        }
      }
      // 经纬网
      ctx.lineWidth = 0.8;
      for (let lon = 60; lon <= 120; lon += 10) {
        const [x] = s.proj(lon, 0);
        ctx.strokeStyle = 'rgba(39,71,214,0.16)';
        ctx.beginPath(); ctx.moveTo(x, s.m); ctx.lineTo(x, h - s.m); ctx.stroke();
        label(ctx, `${lon}°E`, x + 3, h - s.m - 6, { size: 8, color: C.blue, alpha: 0.7 });
      }
      for (let lat = -10; lat <= 40; lat += 10) {
        const [, y] = s.proj(0, lat);
        ctx.strokeStyle = lat === 0 ? 'rgba(39,71,214,0.45)' : 'rgba(39,71,214,0.16)';
        ctx.setLineDash(lat === 0 ? [4, 4] : []);
        ctx.beginPath(); ctx.moveTo(s.m, y); ctx.lineTo(w - s.m, y); ctx.stroke();
        ctx.setLineDash([]);
        label(ctx, lat === 0 ? 'EQUATOR 0°' : `${Math.abs(lat)}°${lat > 0 ? 'N' : 'S'}`, s.m + 3, y - 7, { size: 8, color: C.blue, alpha: 0.7 });
      }

      // 航线
      for (const A of s.arcs) {
        const p = clamp((t - A.i * 0.6) / 1.8, 0, 1);
        if (p <= 0) continue;
        ctx.strokeStyle = C.ink; ctx.lineWidth = 1.3;
        ctx.beginPath();
        const N = 60;
        for (let k = 0; k <= N * p; k++) {
          const u = k / N;
          const x = (1 - u) * (1 - u) * A.x1 + 2 * (1 - u) * u * A.cx + u * u * A.x2;
          const y = (1 - u) * (1 - u) * A.y1 + 2 * (1 - u) * u * A.cy + u * u * A.y2;
          if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
        if (p >= 1) {
          for (let j = 0; j < 3; j++) {
            const u = ((t * 0.12 + j / 3 + A.i * 0.1) % 1);
            const x = (1 - u) * (1 - u) * A.x1 + 2 * (1 - u) * u * A.cx + u * u * A.x2;
            const y = (1 - u) * (1 - u) * A.y1 + 2 * (1 - u) * u * A.cy + u * u * A.y2;
            ctx.fillStyle = C.orange;
            ctx.fillRect(x - 3.5, y - 2.5, 7, 5); // 集装箱
          }
          const mu = 0.5;
          const lx = (1 - mu) * (1 - mu) * A.x1 + 2 * (1 - mu) * mu * A.cx + mu * mu * A.x2;
          const ly = (1 - mu) * (1 - mu) * A.y1 + 2 * (1 - mu) * mu * A.cy + mu * mu * A.y2;
          label(ctx, `≈ ${Math.round(A.km).toLocaleString('en-US')} km`, lx + 6, ly - 10, { size: 9, color: C.mute });
        }
      }

      // 城市
      for (const k in s.pts) {
        const [x, y] = s.pts[k];
        const isHome = k === 'CKG';
        const pulse = (t * 0.6 + (isHome ? 0 : 0.5)) % 1;
        ctx.strokeStyle = isHome ? C.orange : C.blue;
        ctx.globalAlpha = 1 - pulse;
        ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.arc(x, y, 4 + pulse * 18, 0, Math.PI * 2); ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.fillStyle = isHome ? C.orange : C.ink;
        ctx.beginPath(); ctx.arc(x, y, isHome ? 5 : 3.5, 0, Math.PI * 2); ctx.fill();
        const right = k !== 'CKG';
        label(ctx, CITIES[k].name, x + (right ? 10 : -10), y - 2, { size: 13, color: C.ink, font: SANS, weight: 700, align: right ? 'left' : 'right' });
        label(ctx, k, x + (right ? 10 : -10), y + 13, { size: 9, color: C.mute, align: right ? 'left' : 'right' });
      }
      label(ctx, '直线距离按大圆公式实时计算 · 底图为经纬点阵示意', w - s.m, s.m + 4, { size: 10, color: C.mute, font: SANS, align: 'right' });
    },
  };

  /* =========================================================
     4. 山城 —— 重庆的起伏，噪声生成的山脊线
     ========================================================= */
  const ridges = {
    still: 4,
    init(s, w, h) {
      s.noise = makeNoise(s.seed);
      s.lines = Math.max(22, Math.round(h / 12));
      s.hi = Math.floor(s.lines * (0.55 + rng(s.seed + 7)() * 0.3));
    },
    draw(ctx, w, h, t, s) {
      ctx.fillStyle = C.paper3; ctx.fillRect(0, 0, w, h);
      const top = h * 0.2, bottom = h * 0.9;
      const gap = (bottom - top) / s.lines;
      const step = Math.max(4, w / 160);
      const amp = gap * 6;
      for (let i = 0; i < s.lines; i++) {
        const base = top + i * gap;
        ctx.beginPath();
        ctx.moveTo(0, base);
        const pts = [];
        for (let x = 0; x <= w + step; x += step) {
          const xn = x / w;
          const env = Math.pow(Math.sin(Math.PI * clamp(xn * 1.1 - 0.05, 0, 1)), 2.2);
          const n = s.noise(x * 0.012 + t * 0.12, i * 0.22);
          const y = base - Math.max(0, n - 0.32) * amp * (0.35 + env * 1.4);
          pts.push(x, y);
          ctx.lineTo(x, y);
        }
        ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath();
        ctx.fillStyle = C.paper3; ctx.fill();
        ctx.beginPath();
        for (let k = 0; k < pts.length; k += 2) { if (k === 0) ctx.moveTo(pts[k], pts[k + 1]); else ctx.lineTo(pts[k], pts[k + 1]); }
        ctx.strokeStyle = i === s.hi ? C.orange : C.ink;
        ctx.lineWidth = i === s.hi ? 2 : 1.1;
        ctx.stroke();
      }
      label(ctx, '山城 · CHONGQING', w * 0.06, h * 0.09, { size: 16, color: C.ink, font: SANS, weight: 900 });
      label(ctx, '29°34′N  106°33′E  ·  噪声生成的山脊，不是真实地形', w * 0.06, h * 0.09 + 22, { size: 10, color: C.mute, font: SANS });
    },
  };

  /* =========================================================
     5. 数字员工 —— 我的 AI 同事网络
     ========================================================= */
  const AGENTS = ['资料员', '情报员', '剪辑', '配音', '画面', '周回顾', '翻译', '导演'];
  const agents = {
    still: 5,
    init(s) { s.hover = -1; },
    draw(ctx, w, h, t, s) {
      ctx.fillStyle = C.paper3; ctx.fillRect(0, 0, w, h);
      draftGrid(ctx, w, h, 24);
      const cx = w / 2, cy = h / 2 + 6;
      const rx = w * 0.34, ry = h * 0.33;
      const nr = Math.max(22, Math.min(30, w * 0.045));
      const nodes = AGENTS.map((name, i) => {
        const a = (i / AGENTS.length) * Math.PI * 2 - Math.PI / 2;
        return { name, x: cx + Math.cos(a) * rx + Math.sin(t * 0.7 + i) * 4, y: cy + Math.sin(a) * ry + Math.cos(t * 0.6 + i * 1.3) * 4 };
      });
      // hover
      s.hover = -1;
      if (s.mouse && s.mouse.active) {
        nodes.forEach((n, i) => { if (Math.hypot(n.x - s.mouse.x, n.y - s.mouse.y) < nr + 6) s.hover = i; });
      }
      // 外圈虚线
      ctx.setLineDash([3, 5]); ctx.strokeStyle = 'rgba(27,31,29,0.25)'; ctx.lineWidth = 1;
      ctx.beginPath();
      nodes.forEach((n, i) => { if (i === 0) ctx.moveTo(n.x, n.y); else ctx.lineTo(n.x, n.y); });
      ctx.closePath(); ctx.stroke(); ctx.setLineDash([]);
      // 辐射线 + 数据包
      nodes.forEach((n, i) => {
        ctx.strokeStyle = s.hover === i ? C.orange : 'rgba(27,31,29,0.55)';
        ctx.lineWidth = s.hover === i ? 1.6 : 1;
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(n.x, n.y); ctx.stroke();
        for (let j = 0; j < 2; j++) {
          const u = (t * 0.32 + i * 0.137 + j * 0.5) % 1;
          const out = j === 0; // 0：派任务（蓝，外发）；1：交付（橙，回流）
          const uu = out ? u : 1 - u;
          const x = lerp(cx, n.x, uu), y = lerp(cy, n.y, uu);
          ctx.fillStyle = out ? C.blue : C.orange;
          ctx.beginPath(); ctx.arc(x, y, 3, 0, Math.PI * 2); ctx.fill();
        }
      });
      // 节点
      nodes.forEach((n, i) => {
        const r = s.hover === i ? nr + 4 : nr;
        ctx.beginPath(); ctx.arc(n.x, n.y, r, 0, Math.PI * 2);
        ctx.fillStyle = C.paper; ctx.fill();
        ctx.strokeStyle = s.hover === i ? C.orange : C.ink; ctx.lineWidth = 1.4; ctx.stroke();
        label(ctx, n.name, n.x, n.y + 1, { size: n.name.length > 2 ? 11 : 13, color: C.ink, font: SANS, weight: 700, align: 'center' });
      });
      // 中心
      ctx.beginPath(); ctx.arc(cx, cy, nr * 1.45, 0, Math.PI * 2);
      ctx.fillStyle = C.ink; ctx.fill();
      label(ctx, '钟翔', cx, cy + 1, { size: 16, color: C.paper, font: SANS, weight: 900, align: 'center' });
      // 图例
      ctx.fillStyle = C.blue; ctx.beginPath(); ctx.arc(18, h - 18, 3.5, 0, Math.PI * 2); ctx.fill();
      label(ctx, '派任务', 28, h - 18, { size: 11, font: SANS, color: C.ink });
      ctx.fillStyle = C.orange; ctx.beginPath(); ctx.arc(88, h - 18, 3.5, 0, Math.PI * 2); ctx.fill();
      label(ctx, '交付回来', 98, h - 18, { size: 11, font: SANS, color: C.ink });
      label(ctx, '鼠标移到节点上看看', w - 16, h - 18, { size: 10, font: SANS, color: C.mute, align: 'right' });
    },
  };

  /* =========================================================
     6. 几句话 —— 粒子拼出我的规矩，鼠标划过会散开
     ========================================================= */
  const PHRASES = ['不骗人', '先现金流', '小闭环', '先开始'];
  const words = {
    still: 3.2,
    init(s, w, h) {
      const r = rng(s.seed);
      const off = document.createElement('canvas');
      off.width = Math.max(1, Math.round(w)); off.height = Math.max(1, Math.round(h));
      const o = off.getContext('2d', { willReadFrequently: true });
      const targets = PHRASES.map((ph) => {
        o.clearRect(0, 0, off.width, off.height);
        const fs = Math.min(h * 0.4, (w * 0.84) / ph.length);
        o.fillStyle = '#000';
        o.font = `900 ${fs}px ${SANS}`;
        o.textAlign = 'center'; o.textBaseline = 'middle';
        o.fillText(ph, w / 2, h * 0.48);
        const gap = Math.max(4, Math.round(fs / 26));
        const data = o.getImageData(0, 0, off.width, off.height).data;
        const pts = [];
        for (let y = 0; y < off.height; y += gap) {
          for (let x = 0; x < off.width; x += gap) {
            if (data[(y * off.width + x) * 4 + 3] > 128) pts.push([x, y]);
          }
        }
        for (let i = pts.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [pts[i], pts[j]] = [pts[j], pts[i]]; }
        return pts;
      });
      const N = Math.min(2600, Math.max(...targets.map((p) => p.length)));
      const ps = [];
      for (let i = 0; i < N; i++) ps.push({ x: r() * w, y: r() * h, vx: 0, vy: 0, tx: 0, ty: 0, on: false, dx: r() * w, dy: r() * h });
      Object.assign(s, { targets, ps, phrase: -1, r });
    },
    draw(ctx, w, h, t, s) {
      const idx = Math.floor(t / 4.5) % PHRASES.length;
      if (idx !== s.phrase) {
        s.phrase = idx;
        const tg = s.targets[idx];
        s.ps.forEach((p, i) => {
          if (i < tg.length) { p.tx = tg[i][0]; p.ty = tg[i][1]; p.on = true; }
          else { p.on = false; p.tx = s.r() * w; p.ty = s.r() * h; }
        });
      }
      ctx.fillStyle = C.paper3; ctx.fillRect(0, 0, w, h);
      const m = s.mouse && s.mouse.active ? s.mouse : null;
      for (const p of s.ps) {
        let ax = (p.tx - p.x) * (p.on ? 0.06 : 0.004);
        let ay = (p.ty - p.y) * (p.on ? 0.06 : 0.004);
        let near = false;
        if (m) {
          const dx = p.x - m.x, dy = p.y - m.y, d2 = dx * dx + dy * dy;
          if (d2 < 80 * 80) {
            const d = Math.sqrt(d2) || 1, f = (1 - d / 80) * 6;
            ax += (dx / d) * f; ay += (dy / d) * f; near = true;
          }
        }
        p.vx = (p.vx + ax) * 0.84; p.vy = (p.vy + ay) * 0.84;
        p.x += p.vx; p.y += p.vy;
        if (p.on) {
          ctx.fillStyle = near ? C.orange : C.ink;
          ctx.fillRect(p.x - 1.2, p.y - 1.2, 2.4, 2.4);
        } else {
          ctx.fillStyle = 'rgba(39,71,214,0.25)';
          ctx.fillRect(p.x, p.y, 1.4, 1.4);
        }
      }
      label(ctx, `RULE ${String(idx + 1).padStart(2, '0')} / ${String(PHRASES.length).padStart(2, '0')}`, 16, 18, { size: 10, color: C.mute });
      label(ctx, '鼠标划过去试试', w - 16, h - 16, { size: 10, font: SANS, color: C.mute, align: 'right' });
    },
  };

  window.Sketches = { elevation, cells, routes, ridges, agents, words };
})();

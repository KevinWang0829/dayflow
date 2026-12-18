// 從早到晚 手繪筆觸：逐行移植自 App 的 Swift 原始碼（同演算法、同 seed，畫出來與 iPhone 上一致）。
// 來源：Shared/Design/HandDrawing.swift、ScheduleFriend.swift、HandStrike.swift、HandMarks.swift、
//      HandCategoryIcon.swift、DayFlow/Design/DayFlowTabPill.swift、MorphingTimerView.swift（HandMorphingPillOutline）
(() => {
  const M = (1n << 64n) - 1n;
  // SeededRandom（SplitMix64）
  function rng(seed) {
    let s = BigInt.asUintN(64, BigInt(seed));
    return { next() {
      s = (s + 0x9E3779B97F4A7C15n) & M;
      let z = s;
      z = ((z ^ (z >> 30n)) * 0xBF58476D1CE4E5B9n) & M;
      z = ((z ^ (z >> 27n)) * 0x94D049BB133111EBn) & M;
      z ^= z >> 31n;
      return Number(z >> 11n) / 9007199254740992;
    } };
  }
  // stableSeed（FNV-1a 64）
  function stableSeed(str) {
    let h = 0xcbf29ce484222325n;
    for (const b of new TextEncoder().encode(str)) { h ^= BigInt(b); h = (h * 0x100000001B3n) & M; }
    return h;
  }
  // TabPillGeometry.Wobble（32-bit LCG）
  function lcg(seed) { let s = seed >>> 0; return { next() { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; } }; }

  const f = n => +n.toFixed(2);
  // PenStroke.path()
  function penPath(points, widths) {
    if (points.length === 1) {
      const [x, y] = points[0], r = widths[0] / 2;
      return `M${f(x - r)} ${f(y)}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0Z`;
    }
    const L = [], R = []; let tx = 1, ty = 0;
    for (let i = 0; i < points.length; i++) {
      const a = points[Math.max(0, i - 1)], b = points[Math.min(points.length - 1, i + 1)];
      let dx = b[0] - a[0], dy = b[1] - a[1]; const len = Math.hypot(dx, dy);
      if (len > 1e-6) { dx /= len; dy /= len; tx = dx; ty = dy; } else { dx = tx; dy = ty; }
      const h = Math.max(widths[Math.min(i, widths.length - 1)], 0.05) / 2, p = points[i];
      L.push([p[0] - dy * h, p[1] + dx * h]); R.push([p[0] + dy * h, p[1] - dx * h]);
    }
    return 'M' + L.concat(R.reverse()).map(p => f(p[0]) + ' ' + f(p[1])).join('L') + 'Z';
  }
  // HandPath.smooth（Catmull-Rom 取樣）
  function sample(pts, minSteps) {
    if (pts.length < 2) return pts;
    const out = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[Math.max(i - 1, 0)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(i + 2, pts.length - 1)];
      const steps = Math.max(minSteps, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) * 40 * 1.4));
      for (let s = 0; s < steps; s++) {
        const t = s / steps, t2 = t * t, t3 = t2 * t;
        const at = (a, b, c, d) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (3 * b - a - 3 * c + d) * t3);
        out.push([at(p0[0], p1[0], p2[0], p3[0]), at(p0[1], p1[1], p2[1], p3[1])]);
      }
    }
    out.push(pts[pts.length - 1]);
    return out;
  }
  function handDrawn(points, r, amount) {
    const line = sample(points.map(p => [p[0] / 40, p[1] / 40]), 6);
    const phX = r.next() * 6.28, phY = r.next() * 6.28, slow = 1.2 + r.next() * 1.6, fast = 4 + r.next() * 4;
    const n = Math.max(line.length - 1, 1);
    return line.map((p, i) => { const t = i / n;
      const dx = Math.sin(t * slow * 6.28 + phX) * 0.5 + Math.sin(t * fast * 6.28 + phY) * 0.12;
      const dy = Math.sin(t * slow * 6.28 + phY) * 0.5 + Math.sin(t * fast * 6.28 + phX) * 0.12;
      return [p[0] + dx * amount / 40, p[1] + dy * amount / 40]; });
  }
  function tapered(unit, side, penRatio) {
    const pen = penRatio * side;
    if (unit.length === 1) return penPath([[unit[0][0] * side, unit[0][1] * side]], [pen * 1.6 / 1.9]);
    const line = sample(unit, 2).map(p => [p[0] * side, p[1] * side]);
    const lens = [0]; for (let i = 1; i < line.length; i++) lens.push(lens[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
    const total = lens[lens.length - 1], taper = 3 / 40 * side;
    return penPath(line, lens.map(l => pen * (0.3 + 0.7 * Math.pow(Math.min(1, Math.min(l, total - l) / Math.max(taper, 0.001)), 0.6))));
  }
  // HandMarks.smooth（Catmull-Rom → 三次貝茲）
  function bez(points, closed) {
    const n = points.length, at = i => closed ? points[((i % n) + n) % n] : points[Math.max(0, Math.min(n - 1, i))];
    let d = `M${f(points[0][0])} ${f(points[0][1])}`;
    for (let i = 0; i < (closed ? n : n - 1); i++) { const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2);
      d += `C${f(p1[0] + (p2[0] - p0[0]) / 6)} ${f(p1[1] + (p2[1] - p0[1]) / 6)} ${f(p2[0] - (p3[0] - p1[0]) / 6)} ${f(p2[1] - (p3[1] - p1[1]) / 6)} ${f(p2[0])} ${f(p2[1])}`; }
    return closed ? d + 'Z' : d;
  }

  // App 實際用到的小夥伴：sprout（沒有時程／尚未開始）、snail（空檔）、sleeper（今天走完了）、cat（沒有待辦）
  const P = (points, filled = false) => ({ points, filled });
  const FRIENDS = {
    cat: [P([[32,27],[36,27],[37.5,32],[35.5,36.5],[31.5,37.5],[30.5,35],[33.5,33.5],[33.5,30],[32,27]],1),
      P([[6,30],[4.5,24],[6,17],[7,10],[11,14.5],[15,14],[19,10],[20,17],[26,17.5],[32,20],[35,25],[35,30],[20,30.5],[6,30]],1),
      P([[10,20.5]]),P([[16,20.5]]),P([[11.5,23],[13,24.2],[14.5,23]]),
      P([[8.5,29],[8,32.5],[10.5,34],[13,32.5],[13,29]],1),P([[15.5,29],[15,32.5],[17.5,34],[20,32.5],[20,29]],1)],
    snail: [P([[10,16.5],[8.5,11]]),P([[8.5,10.5]]),P([[13,16.5],[14,11]]),P([[14,10.5]]),
      P([[5,30],[8,26],[9,19],[11.5,16],[14.5,18],[15,25],[20,26],[30,26],[36,30],[20,30.5],[5,30]],1),P([[11.5,20.5]]),
      P([[24,10],[30,13],[32,19],[29,25],[23,27],[17,24.5],[15.5,18],[18.5,12],[24.5,10]],1),P([[24,22],[20,20],[20,16],[24,14],[27.5,17],[26,20.5],[23.5,19.5]])],
    sprout: [P([[20,30],[20.5,22],[20,14]]),P([[20,16],[14,14],[9,8],[16,7],[20,12],[20,16]],1),
      P([[20.5,20],[26,17],[32,10],[25,9],[21,14],[20.5,20]],1),P([[15,30],[20,29],[25,30]])],
    sleeper: [P([[7,30],[5,24],[7,19],[8,13.5],[12,17],[16,17],[20,13.5],[22,17.5],[29,18],[34,23],[35,30],[20,30.5],[7,30]],1),
      P([[9,22.5],[11,23.8],[13,22.5]]),P([[16,22.5],[18,23.8],[20,22.5]]),P([[13,26],[14.3,26.8],[15.6,26]]),P([[35,27],[30,29],[24,28.5]]),
      P([[26,9],[29,9],[26,12.5],[29.5,12.5]]),P([[32,2],[36,2],[32,6.5],[36.5,6.5]])]
  };
  const wobble = pts => Math.min(0.5, pts.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]), 0) / 40);
  const NS = 'http://www.w3.org/2000/svg';
  const el = (tag, attrs) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; };
  const css = (node, name, fallback) => getComputedStyle(node).getPropertyValue(name).trim() || fallback;

  // <svg class="hand-friend" data-friend="sprout" data-seed="..." data-size="56">
  function drawFriend(svg) {
    const name = svg.dataset.friend, side = +svg.dataset.size, raw = svg.dataset.seed || "", seed = /^[0-9]+$/.test(raw) ? BigInt(raw) : stableSeed(raw);
    svg.setAttribute('width', side); svg.setAttribute('height', side); svg.setAttribute('viewBox', `0 0 ${side} ${side}`);
    svg.setAttribute('aria-hidden', 'true'); svg.style.overflow = 'visible';
    const g = el('g', {}); svg.appendChild(g);
    if (name !== 'sleeper' && seed % 2n === 1n) g.setAttribute('transform', `translate(${side} 0) scale(-1 1)`);
    const r = rng(seed), dot = name === 'person' || name === 'sitter' ? 1.3 : 2;
    for (const part of FRIENDS[name]) {
      const pts = handDrawn(part.points, r, wobble(part.points));
      if (pts.length < 2) { g.appendChild(el('circle', { cx: f(pts[0][0] * side), cy: f(pts[0][1] * side), r: f(dot / 80 * side), class: 'ink-fill' })); continue; }
      if (part.filled) g.appendChild(el('path', { d: 'M' + sample(pts, 2).map(p => f(p[0] * side) + ' ' + f(p[1] * side)).join('L') + 'Z', class: 'paper-fill' }));
      g.appendChild(el('path', { d: tapered(pts, side, 1 / 40), class: 'ink-fill' }));
    }
  }
  // HandStrike.stroke
  function strikeD(width, seed) {
    const r = rng(seed), length = Math.max(width, 1) + 6, steps = Math.max(2, Math.round(length / 14)), mid = 4;
    const drift = (r.next() - 0.5) * 1.4, pts = [], pr = [];
    for (let i = 0; i <= steps; i++) { const t = i / steps, w = (r.next() - 0.5) * 1.2;
      pts.push([length * t, mid + drift * (t - 0.5) * 2 + w]); pr.push(0.85 + 0.3 * r.next()); }
    const sm = [pts[0]], sp = [pr[0]];
    for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i];
      for (let k = 1; k <= 4; k++) { const t = k / 4, e = (1 - Math.cos(t * Math.PI)) / 2;
        sm.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * e]); sp.push(pr[i - 1] + (pr[i] - pr[i - 1]) * t); } }
    const last = Math.max(sm.length - 1, 1);
    return penPath(sm, sp.map((p, i) => 1.2 * p * (0.28 + 0.72 * Math.sqrt(Math.max(0, Math.sin(Math.PI * i / last))))));
  }
  // <span class="hand-strike" data-seed="block-id">標題</span>（seed 與 App 一樣用 block / item 的 id）
  function drawStrike(span) {
    span.querySelector(':scope > svg')?.remove();
    const w = span.offsetWidth, h = parseFloat(getComputedStyle(span).lineHeight) || span.offsetHeight;
    const svg = el('svg', { width: f(w + 6), height: 8, 'aria-hidden': 'true' });
    svg.style.cssText = `position:absolute;left:-3px;top:${f(h / 2 - 4)}px;overflow:visible;pointer-events:none`;
    svg.appendChild(el('path', { d: strikeD(w, stableSeed(span.dataset.seed)), class: 'quiet-fill' }));
    span.appendChild(svg);
  }
  function circleD(d, seed) { const r = rng(seed), c = d / 2, rad = d / 2 - d * 0.07, start = -Math.PI / 2 + (r.next() - 0.5) * 0.8, pts = [];
    for (let i = 0; i <= 14; i++) { const t = i / 14, a = start + t * 1.12 * 2 * Math.PI, rr = rad * (1 - 0.07 * t) + (r.next() - 0.5) * d * 0.05;
      pts.push([c + Math.cos(a) * rr, c + Math.sin(a) * rr]); } return bez(pts, false); }
  function checkD(s, seed) { const r = rng(seed), pt = (x, y) => { const jx = x + (r.next() - 0.5) * 0.08, jy = y + (r.next() - 0.5) * 0.08;
      return [Math.min(Math.max(jx, 0.06), 0.94) * s, Math.min(Math.max(jy, 0.06), 0.94) * s]; };
    return bez([pt(.14,.54),pt(.27,.68),pt(.40,.82),pt(.58,.55),pt(.76,.30),pt(.88,.16)], false); }
  function lineD(w, seed) { const r = rng(seed), seg = Math.max(2, Math.round(w / 24)), pts = [];
    for (let i = 0; i <= seg; i++) pts.push([w * i / seg, 3 + (r.next() - 0.5) * 1.8]); return bez(pts, false); }
  // <svg class="hand-todo" data-seed="item-id" data-done="true">（TodoListView 的圈圈與勾）
  function drawTodo(svg) {
    const seed = stableSeed(svg.dataset.seed), done = svg.dataset.done === 'true';
    svg.setAttribute('width', 18); svg.setAttribute('height', 18); svg.setAttribute('aria-hidden', 'true'); svg.style.overflow = 'visible';
    svg.appendChild(el('path', { d: circleD(18, seed), fill: 'none', class: done ? 'faint-stroke' : 'quiet-stroke', 'stroke-width': 1.05, 'stroke-linecap': 'round' }));
    if (done) svg.appendChild(el('path', { d: checkD(18, seed), fill: 'none', class: 'ink-stroke', 'stroke-width': 1.25, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
  }
  // <div class="hand-progress" data-seed="block-id" data-fraction="0.3">（HandProgressLine）
  function drawProgress(box) {
    box.querySelector('svg')?.remove();
    const w = box.offsetWidth, frac = Math.min(Math.max(+box.dataset.fraction || 0, 0), 1);
    const svg = el('svg', { width: f(w), height: 6, viewBox: `0 0 ${f(w)} 6`, 'aria-hidden': 'true' });
    svg.style.cssText = 'display:block;overflow:visible';
    const d = lineD(Math.max(w - 1.2, 0), stableSeed(box.dataset.seed));
    const base = { d, fill: 'none', 'stroke-width': 1.2, 'stroke-linecap': 'round', transform: 'translate(0.6 0)' };
    svg.appendChild(el('path', { ...base, class: 'faint-stroke' }));
    const done = el('path', { ...base, class: 'ink-stroke', pathLength: 1, 'stroke-dasharray': '1 1', 'stroke-dashoffset': f(1 - frac) });
    svg.appendChild(done);
    box.appendChild(svg);
    box._setFraction = v => done.setAttribute('stroke-dashoffset', f(1 - Math.min(Math.max(v, 0), 1)));
  }
  // HandCategoryIconShape（24×24）
  function iconStroke(raw, seed, amount, closed) { const r = rng(seed);
    return bez(raw.map(([x, y]) => [x + (r.next() - 0.5) * amount, y + (r.next() - 0.5) * amount]), closed); }
  function ring(seed, count, base, jitterAmt) { const r = rng(seed), pts = [];
    for (let i = 0; i < count; i++) { const a = i / count * Math.PI * 2, rr = base + (r.next() - 0.5) * jitterAmt; pts.push([12 + Math.cos(a) * rr, 12 + Math.sin(a) * rr]); }
    return bez(pts, true); }
  const ICONS = {
    study: () => [iconStroke([[12,7.2],[8.2,5.8],[3.6,6.4],[3.4,17.6],[8.2,17.2],[12,18.6]],101,.25,false), iconStroke([[12,7.2],[15.8,5.8],[20.4,6.4],[20.6,17.6],[15.8,17.2],[12,18.6]],102,.25,false), iconStroke([[12,7.4],[12,18.4]],103,.2,false)],
    meal: () => [iconStroke([[5.2,10.2],[10.5,10.4],[16.2,10.2]],201,.22,false), iconStroke([[5.4,10.2],[5.8,15.8],[8.2,19.2],[13.2,19.2],[15.6,15.8],[16,10.2]],202,.25,false), iconStroke([[16,11.4],[19.2,11.6],[19.4,14.8],[15.8,15.6]],203,.25,false), iconStroke([[10.7,7.8],[10.1,6.2],[11.1,4.6]],204,.2,false)],
    work: () => [iconStroke([[5.4,6.4],[18.6,6.3],[18.5,15.4],[5.5,15.5]],301,.25,true), iconStroke([[3.2,18.2],[12,18.3],[20.8,18.2]],302,.25,false)],
    exercise: () => [iconStroke([[5.2,12],[18.8,12]],401,.2,false), iconStroke([[6.4,7.2],[6.4,16.8]],403,.22,false), iconStroke([[17.6,7.2],[17.6,16.8]],404,.22,false)],
    entertainment: () => [iconStroke([[5.4,14.6],[5.6,8.8],[8.8,5.2],[12,4.8],[15.2,5.2],[18.4,8.8],[18.6,14.6]],501,.24,false), iconStroke([[4.4,13],[7.6,13],[7.8,18.6],[4.6,18.6]],502,.22,true), iconStroke([[16.4,13],[19.6,13],[19.4,18.6],[16.2,18.6]],503,.22,true)],
    rest: () => [iconStroke([[6,16.8],[3.8,15.2],[4.6,12.2],[7.6,11.4],[9.2,8.2],[13.4,7.6],[16.2,10.2],[19.6,11.2],[20.2,14.8],[18,16.8],[12,17]],601,.26,true)],
    sleep: () => [iconStroke([[14.8,5.2],[10.4,5.8],[6.6,9.2],[6.2,14.2],[9.4,18.2],[14.4,19],[17.8,17.2],[13.6,16.2],[11.6,12.8],[12.4,8.8],[14.8,5.2]],701,.22,true)],
    other: () => [ring(901, 14, 8.6, .55), iconStroke([[12,7.6],[12,12.1],[15.6,13.9]],902,.22,false)]
  };
  // <svg class="hand-icon" data-category="work" data-size="18">
  function drawIcon(svg) {
    const size = +svg.dataset.size || 16;
    svg.setAttribute('width', size); svg.setAttribute('height', size); svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true');
    for (const d of (ICONS[svg.dataset.category] || ICONS.other)()) svg.appendChild(el('path', { d, fill: 'none', class: 'ink-stroke', 'stroke-width': 1.6 * 24 / size, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
  }
  // DayFlowTabPill（140×52，seed 7）
  function tabPill(svg) {
    const w = 140, h = 52, r = lcg(7), radius = h / 2, raw = [];
    const side = Math.max(2, Math.round((w - h) / 26));
    for (let i = 0; i <= side; i++) raw.push([radius + (w - h) * i / side, 0]);
    for (let i = 1; i < 8; i++) { const a = -Math.PI / 2 + Math.PI * i / 8; raw.push([w - radius + Math.cos(a) * radius, radius + Math.sin(a) * radius]); }
    for (let i = 0; i <= side; i++) raw.push([w - radius - (w - h) * i / side, h]);
    for (let i = 1; i < 8; i++) { const a = Math.PI / 2 + Math.PI * i / 8; raw.push([radius + Math.cos(a) * radius, radius + Math.sin(a) * radius]); }
    const pts = raw.map(([x, y]) => [x + (r.next() - 0.5) * 1.5, y + (r.next() - 0.5) * 1.5]);
    const over = [[pts[0][0], pts[0][1] + 0.2], [pts[0][0] + 6, pts[0][1] + 1]];
    svg.setAttribute('width', w); svg.setAttribute('height', h); svg.setAttribute('viewBox', `-1 -1 ${w + 2} ${h + 2}`); svg.style.overflow = 'visible';
    svg.appendChild(el('path', { d: bez(pts, true), class: 'paper-fill' }));
    svg.appendChild(el('path', { d: bez(pts.concat(over), false), fill: 'none', class: 'ink-stroke', 'stroke-width': 1.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
    const loop = (seed, count) => { const q = lcg(seed), turn = q.next() * Math.PI * 2;
      return Array.from({ length: count }, (_, i) => { const a = turn + i / count * Math.PI * 2, k = 1 + (q.next() - 0.5) * 0.1; return [12 + Math.cos(a) * 9.2 * k, 12 + Math.sin(a) * 9 * k]; }); };
    const jit = (points, seed, amt) => { const q = lcg(seed); return points.map(([x, y]) => [x + (q.next() - 0.5) * amt, y + (q.next() - 0.5) * amt]); };
    const selected = svg.dataset.selected || 'schedule';
    const icons = [
      { x: 35 - 12, ring: bez(loop(19, 14), true), mark: bez(jit([[12,7.2],[12,12.1],[15.8,14.1]], 23, .3), false), on: selected === 'schedule' },
      { x: 105 - 12, ring: bez(loop(31, 14), true), mark: bez(jit([[7.6,12.2],[10.6,15.2],[16.4,8.8]], 37, .35), false), on: selected === 'todo' }
    ];
    for (const ic of icons) {
      const g = el('g', { transform: `translate(${ic.x} ${h / 2 - 12})` });
      if (ic.on) { g.appendChild(el('path', { d: ic.ring, class: 'ink-fill' })); g.appendChild(el('path', { d: ic.mark, fill: 'none', class: 'paper-stroke', 'stroke-width': 1.7, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })); }
      else { g.appendChild(el('path', { d: ic.ring, fill: 'none', class: 'ink-stroke', 'stroke-width': 1.6 })); g.appendChild(el('path', { d: ic.mark, fill: 'none', class: 'ink-stroke', 'stroke-width': 1.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })); }
      svg.appendChild(g);
    }
  }
  // HandMorphingPillOutline（mini 計時膠囊的手繪外框，jitter seed 13）
  const PILL_JITTER = (() => { const q = lcg(13); return Array.from({ length: 22 }, () => [(q.next() - 0.5) * 1.4, (q.next() - 0.5) * 1.4]); })();
  function pillOutlineD(w, h, radius) {
    const r = Math.min(radius, w / 2, h / 2), lerp = (a, b, t) => a + (b - a) * t, base = [];
    for (let i = 0; i <= 3; i++) base.push([lerp(r, w - r, i / 3), 0]);
    for (let i = 1; i <= 3; i++) { const a = -Math.PI / 2 + Math.PI / 2 * i / 4; base.push([w - r + Math.cos(a) * r, r + Math.sin(a) * r]); }
    for (let i = 0; i <= 3; i++) { const a = Math.PI / 2 * i / 4; base.push([w - r + Math.cos(a) * r, h - r + Math.sin(a) * r]); }
    for (let i = 0; i <= 3; i++) base.push([lerp(w - r, r, i / 3), h]);
    for (let i = 1; i <= 3; i++) { const a = Math.PI / 2 + Math.PI / 2 * i / 4; base.push([r + Math.cos(a) * r, h - r + Math.sin(a) * r]); }
    for (let i = 0; i <= 3; i++) { const a = Math.PI + Math.PI / 2 * i / 4; base.push([r + Math.cos(a) * r, r + Math.sin(a) * r]); }
    const pts = base.map((p, i) => [p[0] + PILL_JITTER[i][0], p[1] + PILL_JITTER[i][1]]);
    return bez(pts.concat([[pts[0][0], pts[0][1] + 0.2], [pts[0][0] + 6.5, pts[0][1] - 0.9]]), false);
  }

  function render(root = document) {
    root.querySelectorAll('svg.hand-friend:not([data-drawn])').forEach(s => { s.dataset.drawn = 1; drawFriend(s); });
    root.querySelectorAll('svg.hand-todo:not([data-drawn])').forEach(s => { s.dataset.drawn = 1; drawTodo(s); });
    root.querySelectorAll('svg.hand-icon:not([data-drawn])').forEach(s => { s.dataset.drawn = 1; drawIcon(s); });
    root.querySelectorAll('svg.hand-tabpill:not([data-drawn])').forEach(s => { s.dataset.drawn = 1; tabPill(s); });
    root.querySelectorAll('.hand-strike').forEach(drawStrike);
    root.querySelectorAll('.hand-progress').forEach(drawProgress);
  }
  window.Hand = { render, stableSeed, pillOutlineD, strikeD, drawStrike, drawProgress };
  const ready = () => { render(); let t; addEventListener('resize', () => { clearTimeout(t); t = setTimeout(() => { document.querySelectorAll('.hand-strike').forEach(drawStrike); document.querySelectorAll('.hand-progress').forEach(drawProgress); }, 120); }); };
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(ready); else addEventListener('load', ready);
})();

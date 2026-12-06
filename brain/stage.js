/* devox Brain stage: animated isometric scenes drawn as plain SVG.
 *
 * A scene is data (kept in each guide step as `scene`):
 *   nodes: [{ id, type: block|db|device|zone, at: [x, y], color, glyph, label, sub, tags, state, size, height, span }]
 *   links: [{ id, from, to, via, style: solid|dashed|muted, heads: end|both|none, label, tone }]
 *   flows: [{ path: [linkId, ...], kind: req|ping|write, bounce, rate }]
 * World units are floor tiles: +x runs down-right on screen, +y up-right, z is height in pixels.
 * No dependencies: CSS animations for entrances, SMIL for travelling packets.
 */
(function () {
  'use strict';

  var TILE_X = 14, TILE_Y = 7;
  var PILL_HEIGHT = 21, TAG_SIZE = 10.5, LINK_LABEL_SIZE = 9.5, TAG_STEP = 26;
  var FRAME_PADDING = 28, MIN_FRAME = [420, 260];
  var PACKET_SPEED = 155, KIND_SPEED = { req: 1, ping: 0.85, write: 0.7 };
  var TIMING = { move: 0.82, enter: 0.68, stagger: 0.13, draw: 0.56 };
  var COLORS = ['orange', 'green', 'blue', 'yellow', 'purple', 'slab'];
  var PACKET = {
    req: { out: '#f3b47f', back: '#9fd28f', stroke: 'var(--kb-stroke)', width: 1.5, radius: 4.3 },
    ping: { out: '#f4fbef', back: '#9fd28f', stroke: '#2f8a43', width: 2.1, radius: 3.6 },
    write: { out: '#5d5466', back: '#5d5466', stroke: 'var(--kb-stroke)', width: 1.5, radius: 4.2 }
  };
  var RTL = /[֐-ࣿ]/;

  /* ---------- geometry ---------- */
  function r2(v) { return Math.round(v * 100) / 100; }
  function project(x, y, z) { return [r2(TILE_X * (x + y)), r2(TILE_Y * (x - y) - (z || 0))]; }
  function dist(a, b) { return Math.hypot(b[0] - a[0], b[1] - a[1]); }
  function towards(from, to, len) {
    var total = dist(from, to) || 1;
    var ratio = Math.min(len, total / 2) / total;
    return [from[0] + (to[0] - from[0]) * ratio, from[1] + (to[1] - from[1]) * ratio];
  }
  function fmt(p) { return r2(p[0]) + ',' + r2(p[1]); }

  function roundedPolygon(points, radius) {
    var n = points.length, path = '';
    for (var i = 0; i < n; i++) {
      var prev = points[(i - 1 + n) % n], cur = points[i], next = points[(i + 1) % n];
      var rad = Array.isArray(radius) ? radius[i] : radius;
      path += (i === 0 ? 'M' : 'L') + fmt(towards(cur, prev, rad)) + ' Q' + fmt(cur) + ' ' + fmt(towards(cur, next, rad)) + ' ';
    }
    return path + 'Z';
  }
  function roundedPolyline(points, radius) {
    if (!points.length) return '';
    radius = radius == null ? 9 : radius;
    var path = 'M' + fmt(points[0]);
    for (var i = 1; i < points.length - 1; i++) {
      var prev = points[i - 1], cur = points[i], next = points[i + 1];
      if (dist(prev, cur) < 0.01 || dist(cur, next) < 0.01) continue;
      path += ' L' + fmt(towards(cur, prev, radius)) + ' Q' + fmt(cur) + ' ' + fmt(towards(cur, next, radius));
    }
    return path + ' L' + fmt(points[points.length - 1]);
  }
  function inPolygon(pt, poly) {
    var x = pt[0], y = pt[1], inside = false;
    for (var i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      var xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }
  function segX(a, b, c, d) {
    var r = [b[0] - a[0], b[1] - a[1]], s = [d[0] - c[0], d[1] - c[1]];
    var den = r[0] * s[1] - r[1] * s[0];
    if (Math.abs(den) < 1e-9) return null;
    var t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / den;
    var u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den;
    return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? t : null;
  }
  function clipStart(points, poly, gap) {
    if (!poly || poly.length < 3 || !inPolygon(points[0], poly)) return points;
    for (var i = 0; i < points.length - 1; i++) {
      var a = points[i], b = points[i + 1];
      if (inPolygon(b, poly)) continue;
      var exitT = 0;
      for (var e = 0; e < poly.length; e++) {
        var t = segX(a, b, poly[e], poly[(e + 1) % poly.length]);
        if (t !== null && t > exitT) exitT = t;
      }
      var ratio = Math.min(1, exitT + gap / (dist(a, b) || 1));
      return [[r2(a[0] + (b[0] - a[0]) * ratio), r2(a[1] + (b[1] - a[1]) * ratio)]].concat(points.slice(i + 1));
    }
    return points;
  }
  function clipEnd(points, poly, gap) { return clipStart(points.slice().reverse(), poly, gap).reverse(); }
  function polyLen(points) { var t = 0; for (var i = 1; i < points.length; i++) t += dist(points[i - 1], points[i]); return t; }
  function pointAlong(points, length) {
    var rem = length;
    for (var i = 1; i < points.length; i++) {
      var seg = dist(points[i - 1], points[i]);
      if (rem <= seg) {
        var k = seg ? rem / seg : 0, a = points[i - 1], b = points[i];
        return { point: [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k], dir: [b[0] - a[0], b[1] - a[1]] };
      }
      rem -= seg;
    }
    var last = points[points.length - 1], before = points[points.length - 2] || last;
    return { point: last, dir: [last[0] - before[0], last[1] - before[1]] };
  }
  function boundsOf(points) {
    var b = [Infinity, Infinity, -Infinity, -Infinity];
    points.forEach(function (p) { b[0] = Math.min(b[0], p[0]); b[1] = Math.min(b[1], p[1]); b[2] = Math.max(b[2], p[0]); b[3] = Math.max(b[3], p[1]); });
    return b;
  }
  function union(a, b) { if (!a) return b; if (!b) return a; return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]; }
  function textWidth(text, size) { var w = 0; for (var ch of String(text)) w += RTL.test(ch) ? size * 0.52 : size * 0.6; return r2(w); }

  /* ---------- scene normalisation ---------- */
  function loc(v, lang) { if (v == null) return ''; if (typeof v === 'string') return v; return v[lang] || v.en || ''; }
  function lines(v, lang) { var t = loc(v, lang); return t ? t.split('\n') : []; }
  function normNode(n, lang) {
    return {
      id: n.id, type: n.type || 'block', x: n.at[0], y: n.at[1],
      color: n.color || (n.type === 'db' ? 'purple' : 'blue'),
      glyph: n.glyph || (n.type === 'db' ? 'database' : null),
      label: lines(n.label, lang), sub: loc(n.sub, lang),
      tags: (n.tags || []).map(function (t) { return { text: loc(t.text, lang), tone: t.tone || 'paper', icon: t.icon || null }; }),
      state: n.state || 'normal', size: n.size, height: n.height, span: n.span
    };
  }
  function expand(scene, lang) {
    if (!scene) return { nodes: [], links: [], flows: [] };
    return {
      nodes: (scene.nodes || []).map(function (n) { return normNode(n, lang); }),
      links: (scene.links || []).map(function (l) {
        return { id: l.id, from: l.from, to: l.to, via: l.via || [], style: l.style || 'solid', heads: l.heads || 'end', label: loc(l.label, lang), tone: l.tone || 'paper' };
      }),
      flows: (scene.flows || []).map(function (f) {
        return { path: f.path, kind: f.kind || 'req', bounce: f.bounce !== false, rate: f.rate || 0.8 };
      })
    };
  }

  /* ---------- layout ---------- */
  function pillWidth(text, size, icon) { return r2(textWidth(text, size || TAG_SIZE) + 18 + (icon ? 15 : 0)); }
  function pill(text, cx, cy, o) {
    o = o || {};
    var size = o.size || TAG_SIZE, w = pillWidth(text, size, !!o.icon);
    return { text: text, tone: o.tone || 'paper', icon: o.icon || null, size: size, x: r2(cx - w / 2), y: r2(cy - PILL_HEIGHT / 2), w: w, h: PILL_HEIGHT };
  }
  function pillBounds(p) { return [p.x, p.y, p.x + p.w, p.y + p.h + 2]; }
  function pillRect(p) { return [p.x, p.y, p.x + p.w, p.y + p.h]; }
  function stackTags(tags, anchor, side) {
    var step = side === 'below' ? TAG_STEP : -TAG_STEP;
    return tags.map(function (t, i) { return pill(t.text, anchor[0], anchor[1] + i * step, t); });
  }
  function overlap(p, box) {
    var w = Math.min(p.x + p.w, box[2]) - Math.max(p.x, box[0]);
    var h = Math.min(p.y + p.h, box[3]) - Math.max(p.y, box[1]);
    return w > 0 && h > 0 ? w * h : 0;
  }

  function boxGeo(x0, x1, y0, y1, h, rad) {
    var T = project(x0, y1, h), R = project(x1, y1, h), B = project(x1, y0, h), L = project(x0, y0, h);
    var Rd = project(x1, y1, 0), Bd = project(x1, y0, 0), Ld = project(x0, y0, 0);
    var soft = Math.max(1, Math.min(rad, h / 2 - 0.5));
    var outline = [T, R, Rd, Bd, Ld, L];
    return {
      T: T, R: R, B: B, L: L, Rd: Rd, Bd: Bd, Ld: Ld, outline: outline,
      silhouette: roundedPolygon(outline, [rad + 1, soft, soft, rad + 3, soft, soft]),
      top: roundedPolygon([T, R, B, L], [rad + 1, soft, 6, soft]),
      right: roundedPolygon([B, R, Rd, Bd], [6, soft, soft, rad + 3]),
      bevel: roundedPolyline([L, B, R], 8),
      edge: 'M' + B[0] + ',' + (B[1] + 2) + ' L' + Bd[0] + ',' + (Bd[1] - soft)
    };
  }

  function layoutBlock(n) {
    var size = n.size != null ? n.size : 4, h = n.height != null ? n.height : 46, half = size / 2;
    var box = boxGeo(n.x - half, n.x + half, n.y - half, n.y + half, h, 9);
    var top = project(n.x, n.y, h);
    return {
      outline: box.outline,
      shape: {
        kind: 'block', box: box, height: h,
        glyphAt: [top[0], n.label.length > 1 ? top[1] - 7 : n.label.length ? top[1] - 1 : top[1] + 2],
        glyphSize: size >= 6 ? 28 : size < 3.5 ? 19 : 24,
        labelX: top[0], labelY: top[1] + (size * 7 + h) * 0.4 + (n.label.length > 1 ? 3 : 0)
      },
      fixedPills: [], tagAnchors: { above: [top[0], box.T[1] - 17], below: [top[0], box.Bd[1] + 20] }, tagSide: 'above'
    };
  }

  function layoutDb(n) {
    var r = n.size != null ? n.size : 1.7, h = n.height != null ? n.height : 40;
    var rx = r2(Math.SQRT2 * 14 * r), ry = r2(rx / 2);
    var c = project(n.x, n.y, 0), cx = c[0], cy = c[1], top = r2(cy - h);
    var outline = [], s, a;
    for (s = 0; s <= 8; s++) { a = Math.PI * s / 8; outline.push([r2(cx - rx * Math.cos(a)), r2(top - ry * Math.sin(a))]); }
    for (s = 0; s <= 8; s++) { a = Math.PI * s / 8; outline.push([r2(cx + rx * Math.cos(a)), r2(cy + ry * Math.sin(a))]); }
    var fixed = [], label = n.label.join(' ');
    if (label) {
      var w = pillWidth(label, TAG_SIZE, true);
      fixed.push(pill(label, cx + rx + 10 + w / 2, cy - h * 0.35, { icon: n.glyph || 'database' }));
    }
    return {
      fixedPills: fixed, tagAnchors: { above: [cx, top - ry - 15], below: [cx, r2(cy + ry + 18)] }, tagSide: 'below', outline: outline,
      shape: {
        kind: 'db', cx: cx, cy: cy, rx: rx, ry: ry, top: top,
        body: 'M' + r2(cx - rx) + ',' + top + ' V' + cy + ' A' + rx + ',' + ry + ' 0 0 0 ' + r2(cx + rx) + ',' + cy + ' V' + top + ' Z',
        bodyEdge: 'M' + r2(cx - rx) + ',' + top + ' V' + cy + ' A' + rx + ',' + ry + ' 0 0 0 ' + r2(cx + rx) + ',' + cy + ' V' + top,
        rim: 'M' + r2(cx - rx + 3) + ',' + r2(top + 2.5) + ' A' + r2(rx - 3) + ',' + r2(ry - 2) + ' 0 0 0 ' + r2(cx + rx - 3) + ',' + r2(top + 2.5),
        glyphAt: [cx, r2(top + ry + h / 2)]
      }
    };
  }

  function layoutDevice(n) {
    var half = 2.6, x0 = n.x - half, x1 = n.x + half, y0 = n.y - half, y1 = n.y + half, slabH = 14;
    var slab = boxGeo(x0, x1, y0, y1, slabH, 8);
    var lid = { x0: x0 + 0.6, x1: x0 + 0.95, y0: y0 + 0.8, y1: y1 - 0.8, z0: slabH + 2, z1: slabH + 48 };
    var P = project;
    var lidTop = [P(lid.x0, lid.y0, lid.z1), P(lid.x0, lid.y1, lid.z1), P(lid.x1, lid.y1, lid.z1), P(lid.x1, lid.y0, lid.z1)];
    var lidFront = [P(lid.x1, lid.y0, lid.z1), P(lid.x1, lid.y1, lid.z1), P(lid.x1, lid.y1, lid.z0), P(lid.x1, lid.y0, lid.z0)];
    var lidSide = [P(lid.x0, lid.y0, lid.z1), P(lid.x1, lid.y0, lid.z1), P(lid.x1, lid.y0, lid.z0), P(lid.x0, lid.y0, lid.z0)];
    var lidOutline = [P(lid.x0, lid.y0, lid.z1), P(lid.x0, lid.y1, lid.z1), P(lid.x1, lid.y1, lid.z1), P(lid.x1, lid.y1, lid.z0), P(lid.x1, lid.y0, lid.z0), P(lid.x0, lid.y0, lid.z0)];
    var scr = P(lid.x1, lid.y0, lid.z1);
    var keyStart = P(lid.x1 + 0.45, y1 - 0.75, slabH);
    var bottom = project(x1, y0, 0);
    var fixed = [], label = n.label.join(' ');
    if (label) fixed.push(pill(label, bottom[0], bottom[1] + 22, { icon: 'user' }));
    var lc = P(lid.x0, (lid.y0 + lid.y1) / 2, lid.z1);
    return {
      outline: slab.outline, extraBounds: boundsOf(lidOutline), fixedPills: fixed,
      tagAnchors: { above: [lc[0], lc[1] - 22], below: [bottom[0], bottom[1] + 22 + (label ? TAG_STEP : 0)] }, tagSide: 'above',
      shape: {
        kind: 'device', slab: slab,
        lid: { top: roundedPolygon(lidTop, 2.5), front: roundedPolygon(lidFront, 3), side: roundedPolygon(lidSide, 2.5), outline: roundedPolygon(lidOutline, 3) },
        screen: { transform: 'matrix(1 -0.5 0 1 ' + scr[0] + ' ' + scr[1] + ')', width: r2((lid.y1 - lid.y0) * 14), height: lid.z1 - lid.z0 },
        keys: { transform: 'matrix(1 0.5 -1 0.5 ' + keyStart[0] + ' ' + keyStart[1] + ')', width: r2((x1 - 0.5 - (lid.x1 + 0.45)) * 14), depth: r2((y1 - y0 - 1.5) * 14) }
      }
    };
  }

  function layoutZone(n) {
    var w = n.span[0], d = n.span[1], x1 = n.x + w, y1 = n.y + d;
    var outline = [project(n.x, n.y), project(n.x, y1), project(x1, y1), project(x1, n.y)];
    var lp = project(n.x + 0.9, n.y + 0.55);
    return {
      outline: outline, fixedPills: [], tagAnchors: null, tagSide: 'above',
      shape: { kind: 'zone', path: roundedPolygon(outline, 8), labelTransform: 'matrix(1 0.5 -1 0.5 ' + lp[0] + ' ' + lp[1] + ')' }
    };
  }

  var LAYOUTS = { block: layoutBlock, db: layoutDb, device: layoutDevice, zone: layoutZone };

  function footHalf(n) {
    if (n.type === 'block') return (n.size != null ? n.size : 4) / 2;
    if (n.type === 'db') return n.size != null ? n.size : 1.7;
    if (n.type === 'device') return 2.6;
    return 0;
  }
  function spotPath(n) {
    var h = footHalf(n) + 0.6;
    if (h <= 0.6) return null;
    return roundedPolygon([project(n.x - h, n.y - h), project(n.x - h, n.y + h), project(n.x + h, n.y + h), project(n.x + h, n.y - h)], 7);
  }
  function rectPoly(b) { return [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]]; }

  function layoutNode(n) {
    var lay = LAYOUTS[n.type](n);
    var body = boundsOf(lay.outline);
    if (lay.extraBounds) body = union(body, lay.extraBounds);
    var out = Object.assign({}, n, lay);
    out.body = body.map(r2);
    out.hull = n.type === 'device' ? rectPoly(body) : n.type === 'zone' ? null : lay.outline;
    out.spot = spotPath(n);
    out.depth = n.type === 'zone' ? -10000 : n.x - n.y;
    return out;
  }

  var GRID = [];
  [0.1, 0.3, 0.5, 0.7, 0.9].forEach(function (fx) { [0.2, 0.5, 0.8].forEach(function (fy) { GRID.push([fx, fy]); }); });
  function coverage(p, hulls) {
    var c = 0;
    GRID.forEach(function (g) {
      var pt = [p.x + p.w * g[0], p.y + p.h * g[1]];
      if (hulls.some(function (h) { return inPolygon(pt, h); })) c++;
    });
    return c * 400;
  }
  function overlapScore(items, obstacles) {
    return items.reduce(function (t, p) { return t + obstacles.reduce(function (s, b) { return s + overlap(p, b); }, 0); }, 0);
  }
  function placeTags(n, hulls, pills) {
    if (!n.tags.length || !n.tagAnchors) return [];
    var sides = n.tagSide === 'below' ? ['below', 'above'] : ['above', 'below'];
    var best = null;
    sides.forEach(function (side, order) {
      var stack = stackTags(n.tags, n.tagAnchors[side], side);
      var score = stack.reduce(function (s, p) { return s + coverage(p, hulls); }, 0) + overlapScore(stack, pills) + order;
      if (!best || score < best.score) best = { stack: stack, score: score };
    });
    return best.stack;
  }
  function placeLinkLabel(link, hulls, pills) {
    var len = polyLen(link.points), w = pillWidth(link.label, LINK_LABEL_SIZE), best = null;
    function consider(cx, cy, pen) {
      var p = pill(link.label, cx, cy, { tone: link.tone, size: LINK_LABEL_SIZE });
      var score = coverage(p, hulls) + overlapScore([p], pills) + pen;
      if (!best || score < best.score) best = { item: p, score: score };
    }
    [1, 1.9, 2.8].forEach(function (ring, ri) {
      [0.5, 0.35, 0.65, 0.22, 0.78].forEach(function (ratio, rank) {
        var pa = pointAlong(link.points, len * ratio), pt = pa.point, d = pa.dir;
        var slope = Math.abs(d[0]) < 0.01 ? 2 : Math.min(2, Math.abs(d[1] / d[0]));
        var lift = (PILL_HEIGHT / 2 + 6 + (w / 2) * slope) * ring, reach = (w / 2 + 12) * ring, base = ri * 300 + rank * 40;
        consider(pt[0], pt[1] - lift, base);
        consider(pt[0], pt[1] + lift, base + 20);
        consider(pt[0] + reach, pt[1], base + 30);
        consider(pt[0] - reach, pt[1], base + 30);
      });
    });
    return best.item;
  }
  function coord(v, axis, byId) { return typeof v === 'string' ? (byId[v] ? byId[v][axis] : 0) : v; }
  function layoutLink(l, byId) {
    var from = byId[l.from], to = byId[l.to];
    if (!from || !to) return null;
    var world = [[from.x, from.y]].concat(l.via.map(function (v) { return [coord(v[0], 'x', byId), coord(v[1], 'y', byId)]; }), [[to.x, to.y]]);
    var pts = world.map(function (p) { return project(p[0], p[1], 0); });
    pts = clipStart(pts, from.outline, 3);
    pts = clipEnd(pts, to.outline, l.heads === 'none' ? 3 : 4);
    return Object.assign({}, l, { points: pts, path: roundedPolyline(pts, 9), labelPill: null });
  }
  function frame(b) {
    var minX = b[0] - FRAME_PADDING, minY = b[1] - FRAME_PADDING, maxX = b[2] + FRAME_PADDING, maxY = b[3] + FRAME_PADDING;
    var w = Math.max(MIN_FRAME[0], maxX - minX), h = Math.max(MIN_FRAME[1], maxY - minY);
    var cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
    return [r2(cx - w / 2), r2(cy - h / 2), r2(w), r2(h)];
  }

  function layoutScene(scene) {
    var nodes = scene.nodes.map(layoutNode).sort(function (a, b) { return a.depth - b.depth; });
    var byId = {};
    nodes.forEach(function (n) { byId[n.id] = n; });
    var links = scene.links.map(function (l) { return layoutLink(l, byId); }).filter(Boolean);
    var placed = [];
    nodes.forEach(function (n) { n.fixedPills.forEach(function (p) { placed.push(pillRect(p)); }); });
    nodes.forEach(function (n) {
      var others = nodes.filter(function (o) { return o !== n && o.hull; }).map(function (o) { return o.hull; });
      var tags = placeTags(n, others, placed);
      tags.forEach(function (p) { placed.push(pillRect(p)); });
      n.pills = n.fixedPills.concat(tags);
      n.bounds = n.pills.reduce(function (b, p) { return union(b, pillBounds(p)); }, n.body).map(r2);
    });
    var hulls = nodes.filter(function (n) { return n.hull; }).map(function (n) { return n.hull; });
    links.forEach(function (l) {
      if (!l.label) return;
      l.labelPill = placeLinkLabel(l, hulls, placed);
      placed.push(pillRect(l.labelPill));
    });
    var bounds = null;
    nodes.forEach(function (n) { bounds = union(bounds, n.bounds); });
    links.forEach(function (l) {
      bounds = union(bounds, boundsOf(l.points));
      if (l.labelPill) bounds = union(bounds, pillBounds(l.labelPill));
    });
    return { nodes: nodes, links: links, flows: scene.flows, viewBox: frame(bounds || [-100, -60, 100, 60]) };
  }

  function packetRoute(layout, flow) {
    var byId = {};
    layout.links.forEach(function (l) { byId[l.id] = l; });
    var pts = [];
    flow.path.forEach(function (id) {
      var l = byId[id];
      if (!l) return;
      var seg = l.points;
      if (pts.length && dist(pts[pts.length - 1], seg[seg.length - 1]) < dist(pts[pts.length - 1], seg[0])) seg = seg.slice().reverse();
      pts = pts.concat(seg);
    });
    if (pts.length < 2) return null;
    var speed = PACKET_SPEED * (KIND_SPEED[flow.kind] || 1);
    var oneWay = polyLen(pts) / speed;
    var all = flow.bounce ? pts.concat(pts.slice(0, -1).reverse()) : pts;
    var duration = r2(oneWay * (flow.bounce ? 2 : 1));
    return {
      path: 'M' + all.map(fmt).join(' L'),
      duration: duration,
      turnAt: flow.bounce ? 0.5 : 1,
      count: Math.max(1, Math.min(4, Math.round(flow.rate * duration))),
      kind: flow.kind
    };
  }

  /* ---------- drawing ---------- */
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function dirAttr(t) { return RTL.test(t) ? ' direction="rtl" class="st-rtl"' : ''; }

  function glyph(name, x, y, size, sw, color) {
    var g = (window.DEVOX_GLYPHS || {})[name];
    if (!g) return '';
    size = size || 24;
    var s = size / 24;
    return '<g transform="translate(' + r2(x - size / 2) + ' ' + r2(y - size / 2) + ') scale(' + r2(s) + ')" fill="none" stroke="' + (color || 'var(--kb-stroke)') +
      '" stroke-width="' + (sw || 1.9) + '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + g + '</g>';
  }

  function defs() {
    var s = '<defs>';
    COLORS.forEach(function (c) {
      s += '<linearGradient id="kb-' + c + '-top" x1="0" y1="0" x2="0.35" y2="1"><stop offset="0" style="stop-color:var(--kb-' + c + '-top-0)"/><stop offset="1" style="stop-color:var(--kb-' + c + '-top-1)"/></linearGradient>' +
        '<linearGradient id="kb-' + c + '-side" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--kb-' + c + '-side-0)"/><stop offset="1" style="stop-color:var(--kb-' + c + '-side-1)"/></linearGradient>';
    });
    s += '<linearGradient id="kb-screen" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#E3D6F3"/><stop offset="1" stop-color="#C9B5E6"/></linearGradient>' +
      '<linearGradient id="kb-screen-glare" x1="0" y1="0" x2="1" y2="0.6"><stop offset="0" stop-color="#fff" stop-opacity=".35"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/></linearGradient>' +
      '<linearGradient id="kb-cyl-sheen" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".3" stop-color="#fff" stop-opacity=".3"/><stop offset=".55" stop-color="#fff" stop-opacity=".05"/><stop offset="1" stop-color="#4b2f6b" stop-opacity=".08"/></linearGradient>' +
      '<radialGradient id="kb-grid-fade" cx=".5" cy=".5" r=".62"><stop offset="0" stop-color="#fff"/><stop offset=".45" stop-color="#fff" stop-opacity=".9"/><stop offset=".8" stop-color="#fff" stop-opacity=".3"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>' +
      '<mask id="kb-grid-mask" maskContentUnits="objectBoundingBox"><rect width="1" height="1" fill="url(#kb-grid-fade)"/></mask>' +
      '<pattern id="kb-grid" patternUnits="userSpaceOnUse" x="0" y="-7" width="28" height="14"><path d="M0 7 L14 0 L28 7 L14 14 Z" fill="none" style="stroke:var(--kb-grid)" stroke-width=".8"/></pattern>' +
      '<filter id="kb-blur-sm" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="2.2"/></filter>' +
      '<filter id="kb-blur-md" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="4"/></filter>' +
      '<filter id="kb-blur-lg" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="6.5"/></filter>' +
      '<filter id="kb-glow" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="9"/></filter>' +
      '<marker id="kb-arrow" viewBox="0 0 10 10" refX="8.6" refY="5" markerWidth="5.2" markerHeight="5.2" orient="auto-start-reverse" markerUnits="strokeWidth"><path d="M1,1.2 L9,5 L1,8.8 Z" style="fill:var(--kb-stroke);stroke:var(--kb-stroke)" stroke-width="1" stroke-linejoin="round"/></marker>' +
      '<marker id="kb-arrow-muted" viewBox="0 0 10 10" refX="8.6" refY="5" markerWidth="5.2" markerHeight="5.2" orient="auto-start-reverse" markerUnits="strokeWidth"><path d="M1,1.2 L9,5 L1,8.8 Z" style="fill:var(--kb-arrow-muted);stroke:var(--kb-arrow-muted)" stroke-width="1" stroke-linejoin="round"/></marker>';
    return s + '</defs>';
  }

  function txt(x, y, t, size, weight) {
    return '<text x="' + r2(x) + '" y="' + r2(y) + '" text-anchor="middle" font-size="' + size + '" font-weight="' + weight + '" style="fill:var(--kb-stroke)"' + dirAttr(t) + '>' + esc(t) + '</text>';
  }

  function blockLabels(n) {
    var X = n.shape.labelX, Y = n.shape.labelY, a = n.label[0], b = n.label[1];
    if (!a) return '';
    if (!b) return n.sub ? txt(X, Y, a, 13.5, 800) + txt(X, Y + 14, n.sub, 10, 600) : txt(X, Y + 4.5, a, 13.5, 800);
    return n.sub
      ? txt(X, Y - 9, a, 13, 800) + txt(X, Y + 6.5, b, 13, 800) + txt(X, Y + 20.5, n.sub, 10, 600)
      : txt(X, Y - 3.5, a, 13, 800) + txt(X, Y + 12, b, 13, 800);
  }

  function prism(box, color, ow, hot, shadow) {
    var ink = 'style="stroke:var(--kb-stroke)"';
    return '<path d="' + box.silhouette + '" transform="translate(0 ' + shadow + ')" style="fill:var(--kb-shadow)" opacity=".26" filter="url(#kb-blur-lg)"/>' +
      (hot ? '<g class="st-pulse"><path d="' + box.silhouette + '" style="fill:var(--kb-hot)" opacity=".6" filter="url(#kb-glow)"/></g>' : '') +
      '<path d="' + box.silhouette + '" fill="url(#kb-' + color + '-side)"/>' +
      '<path d="' + box.right + '" style="fill:var(--kb-face-shade)" opacity=".06"/>' +
      '<path d="' + box.top + '" fill="url(#kb-' + color + '-top)"/>' +
      '<path d="' + box.top + '" style="fill:var(--kb-sheen)" filter="url(#kb-blur-sm)"/>' +
      '<path d="' + box.bevel + '" transform="translate(0 1.4)" fill="none" style="stroke:var(--kb-bevel)" stroke-width="1.6" stroke-linecap="round"/>' +
      '<path d="' + box.edge + '" fill="none" ' + ink + ' stroke-opacity=".18" stroke-width="1.2"/>' +
      (hot ? '<path d="' + box.silhouette + '" style="fill:var(--kb-hot)" opacity=".2"/>' : '') +
      '<path d="' + box.silhouette + '" fill="none" ' + ink + ' stroke-width="' + ow + '" stroke-linejoin="round"/>';
  }

  function drawBlock(n) {
    var s = n.shape;
    return prism(s.box, n.color, 1.9, n.state === 'hot', Math.min(9, 3 + s.height * 0.15)) +
      (n.glyph ? glyph(n.glyph, s.glyphAt[0], s.glyphAt[1], s.glyphSize) : '') + blockLabels(n);
  }
  function drawDb(n) {
    var s = n.shape, hot = n.state === 'hot', ink = 'style="stroke:var(--kb-stroke)"';
    return '<ellipse cx="' + s.cx + '" cy="' + (s.cy + 5) + '" rx="' + (s.rx + 3) + '" ry="' + (s.ry + 1) + '" style="fill:var(--kb-shadow)" opacity=".22" filter="url(#kb-blur-md)"/>' +
      (hot ? '<g class="st-pulse"><path d="' + s.body + '" style="fill:var(--kb-hot)" opacity=".6" filter="url(#kb-glow)"/></g>' : '') +
      '<path d="' + s.body + '" fill="url(#kb-' + n.color + '-side)"/><path d="' + s.body + '" fill="url(#kb-cyl-sheen)"/>' +
      '<ellipse cx="' + s.cx + '" cy="' + s.top + '" rx="' + s.rx + '" ry="' + s.ry + '" fill="url(#kb-' + n.color + '-top)"/>' +
      '<path d="' + s.rim + '" fill="none" style="stroke:var(--kb-bevel)" stroke-width="1.4"/>' +
      '<path d="' + s.bodyEdge + '" fill="none" ' + ink + ' stroke-width="1.9" stroke-linejoin="round"/>' +
      '<ellipse cx="' + s.cx + '" cy="' + s.top + '" rx="' + s.rx + '" ry="' + s.ry + '" fill="none" ' + ink + ' stroke-width="1.9"/>' +
      glyph(n.glyph || 'database', s.glyphAt[0], s.glyphAt[1], 19, 1.8);
  }
  function screen(w, h) {
    var inner = w - 6.8, content = inner - 7.2;
    return '<rect x="3.4" y="3.4" width="' + inner + '" height="' + (h - 6.8) + '" rx="1.5" fill="#FBF8F4"/>' +
      '<rect x="3.4" y="3.4" width="' + inner + '" height="6.4" rx="1.5" fill="#E4D9CB"/>' +
      '<circle cx="6.6" cy="6.6" r="1" fill="#E5534B"/><circle cx="9.6" cy="6.6" r="1" fill="#EFB041"/><circle cx="12.6" cy="6.6" r="1" fill="#7FC278"/>' +
      '<rect x="7" y="13.5" width="' + r2(content) + '" height="11" rx="1.5" fill="url(#kb-screen)"/>' +
      '<rect x="7" y="28" width="' + r2(content * 0.62) + '" height="2.6" rx="1.3" fill="#D6CCBF"/>' +
      '<rect x="7" y="32.5" width="' + r2(content * 0.8) + '" height="2.6" rx="1.3" fill="#D6CCBF"/>' +
      '<rect x="3.4" y="3.4" width="' + inner + '" height="' + (h - 6.8) + '" rx="1.5" fill="url(#kb-screen-glare)"/>';
  }
  function keys(w, d) {
    var cols = Math.max(1, Math.floor((w - 4) / 4.7)), rows = Math.max(1, Math.min(4, Math.floor((d - 4) / 4.3))), s = '';
    for (var r = 0; r < rows; r++) for (var c = 0; c < cols; c++) s += '<rect x="' + r2(2.5 + c * 4.7) + '" y="' + r2(2.5 + r * 4.3) + '" width="3.8" height="3.3" rx=".7"/>';
    return s;
  }
  function drawDevice(n) {
    var s = n.shape;
    return prism(s.slab, 'slab', 1.5, false, 6) +
      '<g transform="' + s.keys.transform + '" fill="#fbf8f4" stroke="#b9b1a7" stroke-width=".55">' + keys(s.keys.width, s.keys.depth) + '</g>' +
      '<path d="' + s.lid.side + '" fill="#6E6862"/><path d="' + s.lid.front + '" fill="#3D3935"/><path d="' + s.lid.top + '" fill="#8B8580"/>' +
      '<g transform="' + s.screen.transform + '">' + screen(s.screen.width, s.screen.height) + '</g>' +
      '<path d="' + s.lid.outline + '" fill="none" style="stroke:var(--kb-stroke)" stroke-width="1.5" stroke-linejoin="round"/>';
  }
  function drawZone(n) {
    var label = n.label.join(' ');
    return '<path d="' + n.shape.path + '" style="fill:var(--kb-floor);stroke:var(--kb-floor-line)" stroke-width="1.5" stroke-dasharray="6 5"/>' +
      (label ? '<text transform="' + n.shape.labelTransform + '" font-size="10.5" font-weight="800" letter-spacing="1.6" style="fill:var(--kb-muted)"' + dirAttr(label) + '>' + esc(label) + '</text>' : '');
  }
  var BODIES = { block: drawBlock, db: drawDb, device: drawDevice };

  function drawPill(p) {
    var icon = p.icon ? 15 : 0, tw = p.w - 18 - icon, cy = p.y + p.h / 2, tone = p.tone || 'paper';
    return '<rect x="' + p.x + '" y="' + (p.y + 2) + '" width="' + p.w + '" height="' + p.h + '" rx="10.5" style="fill:var(--kb-pill-drop)"/>' +
      '<rect x="' + p.x + '" y="' + p.y + '" width="' + p.w + '" height="' + p.h + '" rx="10.5" style="fill:var(--kb-tone-' + tone + '-bg);stroke:var(--kb-stroke)" stroke-width="1.3"/>' +
      (p.icon ? glyph(p.icon, p.x + 15, cy, 12, 2.2, 'var(--kb-tone-' + tone + '-fg)') : '') +
      '<text x="' + r2(p.x + 9 + icon + tw / 2) + '" y="' + r2(cy + p.size * 0.36) + '" text-anchor="middle" font-size="' + p.size + '" font-weight="700" style="fill:var(--kb-tone-' + tone + '-fg)"' + dirAttr(p.text) + '>' + esc(p.text) + '</text>';
  }

  var LINK_STYLE = {
    solid: 'stroke:var(--kb-stroke);stroke-width:1.9',
    dashed: 'stroke:var(--kb-stroke);stroke-width:1.9;stroke-dasharray:5 4.5',
    muted: 'stroke:var(--kb-arrow-muted);stroke-width:1.6;stroke-dasharray:4 5'
  };

  function nodeKey(n) { return [n.id, n.type, n.x, n.y, n.color, n.size, n.height, n.label.join('|'), n.sub].join(':'); }

  function drawPacket(route, i, base) {
    var pal = PACKET[route.kind] || PACKET.req;
    var begin = r2(base + (route.duration / route.count) * i) + 's';
    var dur = route.duration + 's';
    var turning = route.turnAt < 1;
    var fill = turning
      ? '<animate attributeName="fill" values="' + pal.out + ';' + pal.back + '" keyTimes="0;' + route.turnAt + '" calcMode="discrete" dur="' + dur + '" begin="' + begin + '" repeatCount="indefinite"/>'
      : '';
    var anim = '<animateMotion path="' + route.path + '" dur="' + dur + '" begin="' + begin + '" repeatCount="indefinite" calcMode="paced"/>' +
      '<animate attributeName="opacity" values="0;1;1;0" keyTimes="0;0.03;0.97;1" dur="' + dur + '" begin="' + begin + '" repeatCount="indefinite"/>' + fill;
    if (route.kind === 'write') {
      var o = pal.radius;
      return '<rect x="' + -o + '" y="' + -o + '" width="' + o * 2 + '" height="' + o * 2 + '" rx="2" opacity="0" fill="' + pal.out + '" style="stroke:' + pal.stroke + '" stroke-width="' + pal.width + '">' + anim + '</rect>';
    }
    return '<circle r="' + pal.radius + '" cx="0" cy="0" opacity="0" fill="' + pal.out + '" style="stroke:' + pal.stroke + '" stroke-width="' + pal.width + '">' + anim + '</circle>';
  }

  function sceneSvg(layout, prevKeys, opts) {
    var vb = opts.viewBox || layout.viewBox;
    var solid = layout.nodes.filter(function (n) { return n.type !== 'zone'; });
    var zones = layout.nodes.filter(function (n) { return n.type === 'zone'; });
    var settle = TIMING.enter + TIMING.stagger * Math.min(solid.length, 6);
    var keysNow = {};
    var s = '<svg class="st-svg" viewBox="' + vb.join(' ') + '" preserveAspectRatio="xMidYMid meet" role="img" aria-label="' + esc(opts.label || '') + '" direction="ltr">' + defs();
    s += '<rect class="st-grid" fill="url(#kb-grid)" mask="url(#kb-grid-mask)" x="' + (vb[0] - 400) + '" y="' + (vb[1] - 300) + '" width="' + (vb[2] + 800) + '" height="' + (vb[3] + 600) + '"/>';

    s += '<g>';
    zones.forEach(function (n) {
      var k = 'z:' + nodeKey(n); keysNow[k] = 1;
      s += '<g class="' + (prevKeys[k] ? '' : 'st-fade') + '">' + drawZone(n) + '</g>';
    });
    solid.forEach(function (n) {
      if (n.state !== 'focus' || !n.spot) return;
      var k = 'spot:' + n.id + ':' + n.x + ':' + n.y; keysNow[k] = 1;
      s += '<g class="' + (prevKeys[k] ? '' : 'st-fade') + '" style="--d:' + r2(TIMING.enter * 0.6) + 's"><path d="' + n.spot + '" class="st-pulse" style="fill:#7fc2781f;stroke:var(--kb-spot)" stroke-width="2" stroke-dasharray="5 4"/></g>';
    });
    s += '</g><g>';
    var newLinks = 0;
    layout.links.forEach(function (l) {
      var k = 'l:' + l.id + ':' + l.path + ':' + l.style; keysNow[k] = 1;
      var isNew = !prevKeys[k];
      var delay = r2(TIMING.enter * 0.8 + (newLinks++) * 0.09);
      var marker = l.style === 'muted' ? 'url(#kb-arrow-muted)' : 'url(#kb-arrow)';
      var cls = isNew ? (l.style === 'solid' ? 'st-draw' : 'st-fade') : '';
      s += '<g class="' + cls + '" style="--d:' + delay + 's">' +
        '<path d="' + l.path + '" fill="none" stroke-linecap="round" stroke-linejoin="round" style="' + LINK_STYLE[l.style || 'solid'] + '"' + (isNew && l.style === 'solid' ? ' pathLength="1"' : '') + '/>' +
        (l.heads !== 'none' ? '<path class="st-head" d="' + l.path + '" fill="none" stroke="none" stroke-width="' + (l.style === 'muted' ? 1.6 : 1.9) + '" marker-end="' + marker + '"' + (l.heads === 'both' ? ' marker-start="' + marker + '"' : '') + '/>' : '') +
        '</g>';
    });
    s += '</g><g class="st-packets">';
    if (opts.motion) {
      layout.flows.forEach(function (f) {
        var route = packetRoute(layout, f);
        if (!route) return;
        for (var i = 0; i < route.count; i++) s += drawPacket(route, i, opts.fresh ? settle : 0.2);
      });
    }
    s += '</g><g>';
    var enterIndex = 0;
    solid.forEach(function (n) {
      var k = 'n:' + nodeKey(n); keysNow[k] = 1;
      var isNew = !prevKeys[k];
      var cls = 'st-node' + (isNew ? (n.type === 'device' ? ' st-drop-sm' : ' st-drop') : '');
      var op = n.state === 'dim' ? ' opacity="0.45"' : '';
      s += '<g class="' + cls + '"' + op + ' style="--d:' + r2((isNew ? enterIndex++ : 0) * TIMING.stagger) + 's">' + BODIES[n.type](n) + '</g>';
    });
    s += '</g><g>';
    solid.forEach(function (n) {
      n.pills.forEach(function (p) {
        var k = 'p:' + n.id + ':' + p.text; keysNow[k] = 1;
        var op = n.state === 'dim' ? ' opacity="0.55"' : '';
        s += '<g class="' + (prevKeys[k] ? '' : 'st-rise') + '"' + op + ' style="--d:' + r2(TIMING.enter * 0.7) + 's">' + drawPill(p) + '</g>';
      });
    });
    layout.links.forEach(function (l, i) {
      if (!l.labelPill) return;
      var k = 'll:' + l.id + ':' + l.label; keysNow[k] = 1;
      s += '<g class="' + (prevKeys[k] ? '' : 'st-fade') + '" style="--d:' + r2(TIMING.enter * 0.8 + i * 0.09 + TIMING.draw * 0.7) + 's">' + drawPill(l.labelPill) + '</g>';
    });
    s += '</g></svg>';
    return { svg: s, keys: keysNow };
  }

  /* ---------- controller ---------- */
  function easeInOut(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }

  function create(host) {
    var state = { keys: {}, viewBox: null, scene: null, lang: 'en', paused: false, raf: 0, label: '' };
    var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

    function draw(fresh) {
      if (!state.scene) { host.innerHTML = ''; return; }
      var layout = layoutScene(expand(state.scene, state.lang));
      var target = layout.viewBox;
      var from = !fresh && state.viewBox ? state.viewBox : target;
      var out = sceneSvg(layout, fresh ? {} : state.keys, { viewBox: from, motion: !reduce, fresh: fresh, label: state.label });
      host.innerHTML = out.svg;
      host.classList.toggle('st-still', reduce);
      state.keys = out.keys;
      var svg = host.firstChild;
      if (state.paused) { host.classList.add('st-paused'); if (svg.pauseAnimations) svg.pauseAnimations(); }
      cancelAnimationFrame(state.raf);
      if (reduce || from.join() === target.join()) {
        svg.setAttribute('viewBox', target.join(' '));
        state.viewBox = target;
        return;
      }
      var t0 = performance.now(), dur = TIMING.move * 1000;
      (function tick(now) {
        var k = Math.min(1, (now - t0) / dur), e = easeInOut(k);
        var vb = from.map(function (v, i) { return r2(v + (target[i] - v) * e); });
        svg.setAttribute('viewBox', vb.join(' '));
        state.viewBox = vb;
        if (k < 1) state.raf = requestAnimationFrame(tick);
      })(t0);
    }

    return {
      show: function (scene, lang, label) {
        state.scene = scene;
        state.lang = lang;
        state.label = label || '';
        draw(!state.viewBox);
      },
      reset: function () { state.keys = {}; state.viewBox = null; },
      replay: function () { state.keys = {}; draw(true); },
      setPaused: function (p) {
        state.paused = p;
        host.classList.toggle('st-paused', p);
        var svg = host.firstChild;
        if (svg && svg.pauseAnimations) { if (p) svg.pauseAnimations(); else svg.unpauseAnimations(); }
      },
      isPaused: function () { return state.paused; }
    };
  }

  window.DevoxStage = { create: create, layoutScene: layoutScene, expand: expand };
})();

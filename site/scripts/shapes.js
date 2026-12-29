/*
 * The shape recognizer of the home page's demonstration (#986). It reads no page and stores nothing:
 * scripts/site_shapes.test.mjs runs it with no browser.
 *
 * The smallest rectangle around the line, at any angle, says what the shape is: a rectangle fills it,
 * an oval fills about 79% of it and a triangle half. A square with bent or leaning sides fills no more
 * than an oval, so a line that stays near four straight sides is a rectangle too (#1038).
 * The classification is the approved drawing's (martonpaulo/workbench#3127). The clean shape is then drawn as Smart Pen draws it on the tablet
 * (plugins/smart-pen/src/modules/shapes/recognize.ts): a square or a rectangle level with the page
 * (#824), a circle round, and a triangle equilateral, pointing up or down. Smart Pen makes no oval, so
 * an oval keeps its line.
 */
(function (root) {
  'use strict';

  /** A line shorter than this, corner to corner of its box, is a dot, in page pixels. */
  const MIN_SIZE = 40;
  /** A line whose ends are further apart than this share of its size is open. */
  const OPEN_SHARE = 0.3;
  /** The box is turned in steps of this many degrees, up to a right angle. */
  const TURN_STEP = 3;
  /** The level box wins unless a turned one is smaller by more than this share. */
  const LEVEL_PREFERENCE = 1.1;
  /** How much of its smallest box the line fills: a rectangle, else a round line. */
  const FILL_RECTANGLE = 0.86;
  const FILL_ROUND = 0.66;
  /**
   * A line has four sides when its mean distance to them is under this share of the box's short side:
   * squares drawn by hand measure up to 0.027, rough circles 0.067 or more (#1038).
   */
  const FOUR_SIDED = 0.047;
  /** The share of the points, at each end of the line, where the two ends may cross. */
  const END_SHARE = 0.14;
  /** Two sides that differ by less than this share of the longer one are equal. */
  const EQUAL_SHARE = 0.2;
  /** The corner search keeps a point further than this share of the size from the line it cuts. */
  const CORNER_SHARE = 0.075;
  /** A corner flatter than this angle, in radians, is a point on a side. */
  const FLAT_CORNER = 2.6;
  /** Smart Pen's triangle: the height of an equilateral one, and its centre a third above the base. */
  const EQUILATERAL_HEIGHT = Math.sqrt(3) / 2;
  const CENTRE_ABOVE_BASE = 1 / 3;
  /** A triangle's corners; fewer points than this make no closed line. */
  const TRIANGLE_CORNERS = 3;
  /** The box is turned up to a right angle, in degrees. */
  const RIGHT_ANGLE = 90;
  const DEGREES_TO_RADIANS = Math.PI / 180;
  /** A box turned by more than this is level the other way round, as the tablet turns it. */
  const HALF_RIGHT_ANGLE = Math.PI / 4;
  /** A circle's radius is a quarter of the box's width plus its height. */
  const RADIUS_SHARE = 1 / 4;

  const last = (points) => points[points.length - 1];
  const fixed = (value) => value.toFixed(1);

  /** An SVG path through the points, closed when `closed` is true. */
  function pathOf(points, closed) {
    const path = points.map((p, i) => (i ? 'L' : 'M') + fixed(p[0]) + ' ' + fixed(p[1])).join('');
    return closed ? path + 'Z' : path;
  }

  /** The distance from p to the line through a and b. */
  function distanceToLine(p, a, b) {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const length = Math.hypot(dx, dy) || 1;
    return Math.abs((p[0] - a[0]) * dy - (p[1] - a[1]) * dx) / length;
  }

  /** Ramer-Douglas-Peucker: the points that stay further than `tolerance` from the simpler line. */
  function simplify(points, tolerance) {
    let far = 0;
    let at = 0;
    for (let i = 1; i < points.length - 1; i++) {
      const d = distanceToLine(points[i], points[0], last(points));
      if (d > far) {
        far = d;
        at = i;
      }
    }
    if (far <= tolerance) return [points[0], last(points)];
    return [...simplify(points.slice(0, at + 1), tolerance).slice(0, -1), ...simplify(points.slice(at), tolerance)];
  }

  /** The box around the points, measured along axes turned by `angle` radians. */
  function boxAt(points, angle) {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    let x0 = Infinity;
    let x1 = -Infinity;
    let y0 = Infinity;
    let y1 = -Infinity;
    for (const p of points) {
      const x = p[0] * c + p[1] * s;
      const y = p[1] * c - p[0] * s;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
    return {angle, c, s, x0, y0, w: x1 - x0, h: y1 - y0, area: (x1 - x0) * (y1 - y0)};
  }

  /** The middle of a box, back in page coordinates. */
  function centreOf(box) {
    const x = box.x0 + box.w / 2;
    const y = box.y0 + box.h / 2;
    return [x * box.c - y * box.s, x * box.s + y * box.c];
  }

  /** The area inside a closed line (shoelace formula). */
  function areaOf(points) {
    let twice = 0;
    points.forEach((p, i) => {
      const q = points[(i + 1) % points.length];
      twice += p[0] * q[1] - q[0] * p[1];
    });
    return Math.abs(twice / 2);
  }

  /** The line without the ends that run past the place where it closes. */
  function withoutLooseEnds(points) {
    const reach = Math.floor(points.length * END_SHARE);
    let best = {gap: Infinity, from: 0, to: points.length - 1};
    for (let from = 0; from <= reach; from++) {
      for (let to = points.length - 1; to >= points.length - 1 - reach; to--) {
        const gap = Math.hypot(points[from][0] - points[to][0], points[from][1] - points[to][1]);
        if (gap < best.gap) best = {gap, from, to};
      }
    }
    return points.slice(best.from, best.to + 1);
  }

  /** The point furthest from the line through a and b, on the side that `sign` names. */
  function furthestOnSide(points, a, b, sign) {
    const side = (p) => sign * ((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0]));
    return points.reduce((far, p) => (side(p) > side(far) ? p : far), a);
  }

  /**
   * How far a closed line stays, on average, from four straight sides. Its corners are the two points
   * furthest apart and the furthest point on each side of the line between them.
   */
  function distanceToFourSides(points) {
    let a = points[0];
    let c = points[0];
    let far = 0;
    points.forEach((p, i) => {
      for (const q of points.slice(i + 1)) {
        const d = Math.hypot(p[0] - q[0], p[1] - q[1]);
        if (d > far) {
          far = d;
          a = p;
          c = q;
        }
      }
    });
    const corners = [a, furthestOnSide(points, a, c, 1), c, furthestOnSide(points, a, c, -1)];
    const nearest = (p) => Math.min(...corners.map((q, i) => distanceToLine(p, q, corners[(i + 1) % corners.length])));
    return points.reduce((sum, p) => sum + nearest(p), 0) / points.length;
  }

  /** The three corners of a line, or fewer or more when it is no triangle. */
  function cornersOf(points, size) {
    let far = 0;
    let farthest = 0;
    points.forEach((p, i) => {
      const d = Math.hypot(p[0] - points[0][0], p[1] - points[0][1]);
      if (d > far) {
        far = d;
        farthest = i;
      }
    });
    const tolerance = size * CORNER_SHARE;
    let corners = [
      ...simplify(points.slice(0, farthest + 1), tolerance).slice(0, -1),
      ...simplify(points.slice(farthest), tolerance).slice(0, -1),
    ];
    if (corners.length > TRIANGLE_CORNERS) {
      corners = corners.filter((p, i) => {
        const before = corners[(i - 1 + corners.length) % corners.length];
        const after = corners[(i + 1) % corners.length];
        const a = Math.atan2(before[1] - p[1], before[0] - p[0]);
        const b = Math.atan2(after[1] - p[1], after[0] - p[0]);
        let turn = Math.abs(a - b);
        if (turn > Math.PI) turn = 2 * Math.PI - turn;
        return turn < FLAT_CORNER;
      });
    }
    return corners;
  }

  /**
   * What a drawn line is: `{kind, box}` for a square, rectangle, circle or oval, `{kind, corners}` for
   * a triangle, or null for a dot, an open line or another shape. `drawn` is a list of [x, y].
   */
  function recognize(drawn) {
    if (drawn.length < TRIANGLE_CORNERS) return null;
    const points = withoutLooseEnds(drawn);
    const level = boxAt(points, 0);
    const size = Math.hypot(level.w, level.h);
    const gap = Math.hypot(points[0][0] - last(points)[0], points[0][1] - last(points)[1]);
    if (size < MIN_SIZE || gap > size * OPEN_SHARE) return null;
    let box = level;
    for (let degrees = TURN_STEP; degrees < RIGHT_ANGLE; degrees += TURN_STEP) {
      const turned = boxAt(points, degrees * DEGREES_TO_RADIANS);
      if (turned.area < box.area) box = turned;
    }
    if (level.area <= box.area * LEVEL_PREFERENCE) box = level;
    const fill = areaOf(points) / box.area;
    const equal = Math.abs(box.w - box.h) < Math.max(box.w, box.h) * EQUAL_SHARE;
    const fourSided = () => distanceToFourSides(points) < Math.min(box.w, box.h) * FOUR_SIDED;
    if (fill >= FILL_RECTANGLE || (fill >= FILL_ROUND && fourSided())) return {kind: equal ? 'square' : 'rectangle', box};
    if (fill >= FILL_ROUND) return {kind: equal ? 'circle' : 'oval', box};
    const corners = cornersOf(points, size);
    return corners.length === TRIANGLE_CORNERS ? {kind: 'triangle', corners} : null;
  }

  /** Smart Pen's level triangle: equilateral, of the mean side, pointing the way the drawn one points. */
  function levelTriangle(corners) {
    const mean = (values) => values.reduce((sum, v) => sum + v, 0) / values.length;
    const cx = mean(corners.map((c) => c[0]));
    const cy = mean(corners.map((c) => c[1]));
    const next = (i) => corners[(i + 1) % corners.length];
    const side = mean(corners.map((c, i) => Math.hypot(c[0] - next(i)[0], c[1] - next(i)[1])));
    const height = side * EQUILATERAL_HEIGHT;
    const pointing = (sign) => [
      [cx, cy - sign * height * (1 - CENTRE_ABOVE_BASE)],
      [cx + side / 2, cy + sign * height * CENTRE_ABOVE_BASE],
      [cx - side / 2, cy + sign * height * CENTRE_ABOVE_BASE],
    ];
    const misfit = (candidate) =>
      corners.reduce((sum, q) => sum + Math.min(...candidate.map((c) => Math.hypot(q[0] - c[0], q[1] - c[1]))), 0);
    const up = pointing(1);
    const down = pointing(-1);
    return misfit(up) <= misfit(down) ? up : down;
  }

  /** A box of width w and height h, level with the page, around a centre. */
  function levelBox(centre, w, h) {
    const [x, y] = centre;
    return [[x - w / 2, y - h / 2], [x + w / 2, y - h / 2], [x + w / 2, y + h / 2], [x - w / 2, y + h / 2]];
  }

  /**
   * The clean shape Smart Pen draws for a line: `{kind, path}`, or null when it keeps the line as drawn.
   * A box turned by more than 45 degrees is level the other way round, as the tablet turns it.
   */
  function cleanShape(points) {
    const shape = recognize(points);
    if (!shape || shape.kind === 'oval') return null;
    if (shape.kind === 'triangle') return {kind: 'triangle', path: pathOf(levelTriangle(shape.corners), true)};
    const {box} = shape;
    const centre = centreOf(box);
    const across = box.angle > HALF_RIGHT_ANGLE;
    const [w, h] = across ? [box.h, box.w] : [box.w, box.h];
    if (shape.kind === 'circle') {
      const r = (w + h) * RADIUS_SHARE;
      const [x, y] = centre;
      return {kind: 'circle', path: `M${fixed(x - r)} ${fixed(y)}a${fixed(r)} ${fixed(r)} 0 1 0 ${fixed(2 * r)} 0a${fixed(r)} ${fixed(r)} 0 1 0 ${fixed(-2 * r)} 0`};
    }
    if (shape.kind === 'square') {
      const side = (w + h) / 2;
      return {kind: 'square', path: pathOf(levelBox(centre, side, side), true)};
    }
    return {kind: 'rectangle', path: pathOf(levelBox(centre, w, h), true)};
  }

  root.InkShapes = {recognize, cleanShape, pathOf};
})(globalThis);

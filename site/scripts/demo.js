/*
 * The home page's two demonstrations (#986). The HTML holds their first state, so the page reads the
 * same with scripts off; this script only adds drawing and the two buttons. It reads no storage, sends
 * nothing and loads nothing. The recognizer is shapes.js, loaded before it.
 *
 * Smart Pen: draw on the tablet page and hold still; a square, a rectangle, a circle or a triangle
 * becomes clean. «Draw one for me» draws a square for a visitor who uses only the keyboard, and
 * «Clear the page» empties the page.
 * The Lasso Actions demonstration needs no script: main.css shows the result of the checked choice.
 */
(function () {
  'use strict';

  /** How long the pen holds still before the line is read, in milliseconds. */
  const HOLD_MS = 550;
  /** A pointer move shorter than this, in page pixels, adds no point. */
  const STEP_PX = 4;
  /** The page is a phone's when it is taller than this share of its width. */
  const TALL_SHARE = 0.7;
  /** How far a drawn line wobbles, as a share of the shape's size, and how fast it turns on each axis. */
  const WOBBLE = 0.055;
  const WOBBLE_TURN = [2.3, 1.7];
  /**
   * Where the first state and «Draw one for me» draw, as the approved drawing places them: `unit` is the
   * shape's size, a share of the page's height (wide) or width (tall); each place is [share of width,
   * share of height]. The square of «Draw one for me» wobbles a little less than the first state.
   */
  const LAYOUT = {
    wide: {unit: 0.27, triangle: [0.17, 0.5], circle: [0.45, 0.5], squareUnit: 0.25, square: [0.78, 0.5]},
    tall: {unit: 0.2, triangle: [0.27, 0.27], circle: [0.72, 0.27], squareUnit: 0.16, square: [0.5, 0.72]},
  };
  /** The first state's triangle: half its base and the drop of its base, as shares of the unit. */
  const TRIANGLE_SPREAD = [1.02, 0.8];
  /** The first state's round line: its points, its bulge, its lobes and how flat it is. */
  const ROUND = {points: 44, bulge: 0.05, lobes: 3, flat: 0.98};
  /** Points drawn along each side of a rough triangle and of the square. */
  const TRIANGLE_STEPS = 12;
  const SQUARE_STEPS = 10;
  const SQUARE_WOBBLE = 0.9;
  /** A line of fewer points is a tap, never a shape. */
  const MIN_POINTS = 5;
  const SAY = {
    ready: 'Smart Pen makes the shape clean',
    empty: 'The page is empty. Draw a square, a circle or a triangle',
    kept: 'That line stays as you drew it. Try a square, a circle or a triangle',
    clean: (kind) => `Smart Pen drew a clean ${kind}`,
  };
  const LABEL = {
    drawn: 'A page with the lines that you drew.',
    empty: 'An empty page.',
  };

  const $ = (id) => document.getElementById(id);
  const sheet = $('demo-sheet');
  const svg = $('demo-svg');
  const hint = $('demo-hint');
  const status = $('demo-status');
  if (!sheet || !svg || !window.InkShapes) return;
  const {cleanShape, pathOf} = window.InkShapes;

  const say = (text) => {
    status.textContent = text;
  };
  const addPath = (d, rough) => {
    const path = document.createElementNS(svg.namespaceURI, 'path');
    path.setAttribute('d', d);
    if (rough) path.setAttribute('class', 'rough');
    svg.append(path);
    return path;
  };
  /** A hand's wobble on a point, the same each time for the same k. */
  const wobble = (x, y, k, size) => [x + Math.sin(k * WOBBLE_TURN[0]) * size * WOBBLE, y + Math.cos(k * WOBBLE_TURN[1]) * size * WOBBLE];
  const size = () => {
    const w = sheet.clientWidth;
    const h = sheet.clientHeight;
    return {w, h, tall: h > w * TALL_SHARE};
  };

  /** The first state again, drawn to the page's own size: a rough triangle and a rough circle, each made clean. */
  function seed() {
    const {w, h, tall} = size();
    const layout = tall ? LAYOUT.tall : LAYOUT.wide;
    const u = layout.unit * (tall ? w : h);
    const [tx, ty] = [layout.triangle[0] * w, layout.triangle[1] * h];
    const [cx, cy] = [layout.circle[0] * w, layout.circle[1] * h];
    const [half, drop] = TRIANGLE_SPREAD;
    const triangle = [[tx, ty - u], [tx + u * half, ty + u * drop], [tx - u * half, ty + u * drop]];
    const rough = [];
    triangle.forEach((a, side) => {
      const b = triangle[(side + 1) % triangle.length];
      for (let k = 0; k < TRIANGLE_STEPS; k++) {
        const t = k / TRIANGLE_STEPS;
        rough.push(wobble(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, side * TRIANGLE_STEPS + k, u));
      }
    });
    addPath(pathOf(rough, true), true);
    addPath(pathOf(triangle, true));
    const round = [];
    for (let k = 0; k < ROUND.points; k++) {
      const t = (k / ROUND.points) * 2 * Math.PI;
      round.push(wobble(cx + Math.cos(t) * u * (1 + ROUND.bulge * Math.sin(ROUND.lobes * t)), cy + Math.sin(t) * u * ROUND.flat, k, u));
    }
    addPath(pathOf(round, true), true);
    addPath(`M${cx - u} ${cy}a${u} ${u} 0 1 0 ${2 * u} 0a${u} ${u} 0 1 0 ${-2 * u} 0`);
    hint.classList.toggle('is-tall', tall);
  }

  let points = null;
  let line = null;
  let timer = 0;

  /** Reads the line that is being drawn, puts the clean shape over it, and says what happened. */
  function finish() {
    clearTimeout(timer);
    if (!points) return;
    const shape = points.length > MIN_POINTS ? cleanShape(points) : null;
    if (shape) {
      line.setAttribute('class', 'rough');
      addPath(shape.path);
      say(SAY.clean(shape.kind));
    } else {
      say(SAY.kept);
    }
    svg.setAttribute('aria-label', LABEL.drawn);
    points = null;
  }

  /** A pointer's place on the page, in the page's own pixels. */
  const place = (event) => {
    const box = sheet.getBoundingClientRect();
    return [((event.clientX - box.left) * sheet.clientWidth) / box.width, ((event.clientY - box.top) * sheet.clientHeight) / box.height];
  };

  sheet.addEventListener('pointerdown', (event) => {
    sheet.setPointerCapture(event.pointerId);
    hint.hidden = true;
    points = [place(event)];
    line = addPath(pathOf([points[0], points[0]], false));
  });
  sheet.addEventListener('pointermove', (event) => {
    if (!points) return;
    const p = place(event);
    const q = points[points.length - 1];
    if (Math.hypot(p[0] - q[0], p[1] - q[1]) < STEP_PX) return;
    points.push(p);
    line.setAttribute('d', pathOf(points, false));
    clearTimeout(timer);
    timer = setTimeout(finish, HOLD_MS);
  });
  sheet.addEventListener('pointerup', finish);
  sheet.addEventListener('pointercancel', finish);

  $('demo-draw').addEventListener('click', () => {
    const {w, h, tall} = size();
    const layout = tall ? LAYOUT.tall : LAYOUT.wide;
    const u = layout.squareUnit * (tall ? w : h);
    const [cx, cy] = [layout.square[0] * w, layout.square[1] * h];
    const corners = [[cx - u, cy - u], [cx + u, cy - u], [cx + u, cy + u], [cx - u, cy + u]];
    const square = [];
    corners.forEach((a, side) => {
      const b = corners[(side + 1) % corners.length];
      for (let j = 0; j < SQUARE_STEPS; j++) {
        const t = j / SQUARE_STEPS;
        square.push(wobble(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, side * SQUARE_STEPS + j, u * SQUARE_WOBBLE));
      }
    });
    square.push(square[0]);
    hint.hidden = true;
    points = square;
    line = addPath(pathOf(square, false));
    finish();
  });

  $('demo-clear').addEventListener('click', () => {
    clearTimeout(timer);
    points = null;
    svg.replaceChildren();
    svg.setAttribute('aria-label', LABEL.empty);
    hint.hidden = false;
    say(SAY.empty);
  });

  // The HTML's first state is drawn for a wide page; draw it again at the page's own size, and again when
  // that size changes: the window, or the stylesheet that arrives after this script.
  let drawn = '';
  const redraw = () => {
    const {w, h} = size();
    if (drawn === `${w}x${h}`) return;
    drawn = `${w}x${h}`;
    svg.replaceChildren();
    seed();
  };
  redraw();
  new ResizeObserver(redraw).observe(sheet);
  for (const button of document.querySelectorAll('[data-demo-control]')) button.hidden = false;
})();

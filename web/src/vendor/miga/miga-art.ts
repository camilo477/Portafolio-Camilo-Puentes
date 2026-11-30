import rig from './miga-rig.json';
import { foreleg } from './miga-arm';

export const rest = rig.rest;
export const expressions = rig.expressions;
export type Pose = typeof rest;
type Point = [number, number];
type Project = (x: number, y: number) => Point;
const shapes: Record<string, number[][]> = rig.shapes;
const ns = 'http://www.w3.org/2000/svg';
const rad = Math.PI / 180;
let instance = 0;

function coords([x, y]: Point) {
  return x.toFixed(3) + ' ' + y.toFixed(3);
}
function cubic(points: Point[], close = true) {
  return (
    'M' +
    coords(points[0]) +
    ' C' +
    points.slice(1).map(coords).join(' ') +
    (close ? ' Z' : '')
  );
}
function shape(name: string, project: Project) {
  return cubic(shapes[name].map(([x, y]) => project(x, y)));
}

export function artwork(svg: SVGSVGElement) {
  const part = (name: string) =>
    svg.querySelector<SVGElement>(`[data-part="${name}"]`)!;
  const defs = document.createElementNS(ns, 'defs');
  svg.prepend(defs);
  const prefix = 'miga-' + ++instance + '-';
  function clip(target: SVGElement, outline: SVGElement, name: string) {
    outline.id = prefix + name;
    const mask = document.createElementNS(ns, 'clipPath');
    mask.id = outline.id + '-clip';
    const use = document.createElementNS(ns, 'use');
    use.setAttribute('href', '#' + outline.id);
    mask.append(use);
    defs.append(mask);
    target.setAttribute('clip-path', 'url(#' + mask.id + ')');
  }
  const head = part('head');
  const colors = rig.colors;
  function path(parent: SVGElement, fill: string, stroke?: string) {
    const el = document.createElementNS(ns, 'path');
    el.setAttribute('fill', fill);
    if (stroke) {
      el.setAttribute('stroke', stroke);
      el.setAttribute('stroke-width', '.65');
      el.setAttribute('stroke-linecap', 'round');
    }
    parent.append(el);
    return el;
  }
  function group(parent: SVGElement) {
    const el = document.createElementNS(ns, 'g');
    parent.append(el);
    return el;
  }
  const ears = ['left', 'right'].map((side) => {
    const outer = path(head, colors.head);
    const inner = path(head, colors.ear);
    clip(inner, outer, 'ear-' + side);
    return { side, outer, inner };
  });
  const outline = path(head, colors.head);
  const features = group(head);
  clip(features, outline, 'face');
  const tone = path(features, colors.tone);
  const eyes = [-1, 1].map((side) => {
    const iris = path(features, colors.iris);
    const pupil = path(features, colors.pupil);
    clip(pupil, iris, 'eye-' + side);
    const lid = path(features, 'none', colors.lid);
    return { side, iris, pupil, lid };
  });
  const nose = path(features, colors.nose);
  const mouth = path(features, colors.pupil);
  const tongue = path(features, '#b87e86');
  const whiskers = path(head, 'none', colors.whisker);
  const torso = [
    'body',
    'neck-shade',
    'chest-volume',
    'hip-left',
    'hip-right',
  ].map((name) => ({ name, el: part(name) }));
  clip(part('tones'), torso[0].el, 'body');
  const tail = part('tail');
  const weights = shapes.tail.map(
    (_, i) => Math.sin((Math.PI * i) / (shapes.tail.length - 1)) ** 2,
  );
  const live = part('live'),
    still = part('rest'),
    marks = [...part('sleep-marks').children];
  const arms = [0, 1].map((i) => part('arm-' + i));
  const legs = arms.map((arm) => arm.querySelector('path')!);
  const pads = [0, 1].map((i) => part('pad-' + i).firstElementChild!);

  function draw(
    p: Pose,
    reach: number,
    sleep: number,
    time: number,
    wash: boolean,
    pressure: number[],
  ) {
    const body: Project = (x, y) => {
      const w = Math.max(0, Math.min(1.05, (153 - y) / 62));
      return [
        104 + (x - 104) * (1 + (p.breadth - 1) * w) + p.x * w,
        y + (p.y + p.shoulders * Math.max(-1, Math.min(1, (x - 104) / 18))) * w,
      ];
    };
    for (const { name, el } of torso) el.setAttribute('d', shape(name, body));
    tail.setAttribute(
      'd',
      cubic(
        shapes.tail.map(([x, y], i) => {
          const w = weights[i],
            curled = shapes['tail-curled'][i];
          return body(
            x +
              (curled[0] - x) * p.curl +
              Math.sin(p.phase - w * 2) * p.amplitude * w,
            y +
              (curled[1] - y) * p.curl +
              Math.sin(p.phase - w * 2 + 0.6) * p.amplitude * w * 0.55 +
              p.tip * w * w,
          );
        }),
      ),
    );
    for (let i = 0; i < 2; i++) {
      const side = i * 2 - 1,
        r = i === 0 ? reach : 0;
      const x = i === 0 ? p.lx : p.rx,
        y = i === 0 ? p.ly : p.ry;
      const [sx, sy] = body((i === 0 ? 87 : 119) - 4 * r, 115 + 4 * r);
      legs[i].setAttribute(
        'd',
        foreleg(side, x, y, r, sx, sy, Math.max(0, side * p.rub)),
      );
      const plant = p.knead * Math.min(1, Math.max(0, (y - 153) / 4));
      pads[i].setAttribute(
        'transform',
        `translate(${x} ${y}) rotate(${-14 * r}) scale(${1 + pressure[i] * 0.035 + 0.16 * plant} ${1 - pressure[i] * 0.1 - 0.13 * plant}) translate(${-r} ${-3.5 * (1 - r)})`,
      );
    }
    legs[0].setAttribute('fill', colors.legTones[Math.round(20 * p.groom)]);
    // The washing foreleg passes over the cheek, then returns behind the head.
    if (wash && arms[0].previousElementSibling !== head) head.after(arms[0]);
    if (!wash && arms[0].nextElementSibling !== arms[1])
      arms[1].before(arms[0]);

    const [hx, hy] = body(103, 76.5);
    const cx = hx + 3.8 * sleep,
      cy = hy + p.chin + 4.6 * sleep;
    const cr = Math.cos(p.roll),
      sr = Math.sin(p.roll),
      cp = Math.cos(p.pitch),
      sp = Math.sin(p.pitch);
    const ch = Math.cos(p.yaw),
      sh = Math.sin(p.yaw);
    const screen: Project = (x, y) => [
      cx + 0.92 * (x * cr - y * sr),
      cy + 0.92 * (x * sr + y * cr),
    ];
    function point(
      x: number,
      y: number,
      z = 23 * Math.sqrt(Math.max(0, 1 - (x / 35) ** 2 - (y / 28) ** 2)),
    ): Point {
      const forward = z * ch - x * sh,
        scale = 1 / (1 - forward / 240);
      return screen((x * ch + z * sh) * scale, (y * cp + forward * sp) * scale);
    }
    ears.forEach(({ side, outer, inner }, i) => {
      const anchor = i === 0 ? 82 : 125,
        angle = (i === 0 ? p.earL : p.earR) * rad;
      const c = Math.cos(angle),
        s = Math.sin(angle);
      const fold: Project = (x, y) =>
        point(
          anchor - 101 + (x - anchor) * c - (y - 57) * s,
          -20 + (x - anchor) * s + (y - 57) * c,
          -3,
        );
      outer.setAttribute('d', shape('ear-' + side, fold));
      inner.setAttribute('d', shape('ear-inner-' + side, fold));
    });
    const width = Math.hypot(ch, 0.72 * sh),
      height = Math.hypot(cp, 0.82 * sp);
    outline.setAttribute(
      'd',
      shape('head-shape', (x, y) =>
        screen((x - 101) * width, (y - 77) * height),
      ),
    );
    tone.setAttribute(
      'd',
      shape('face-volume', (x, y) => point(x - 101, y - 77)),
    );
    for (const { side, iris, pupil, lid } of eyes) {
      const ex = side * 13.7,
        ey = -1.15,
        w = 8.45,
        b = p.lids;
      const top = -9.6 * p.opening * (1 - b) + 1.1 * b;
      const bottom = 8.1 * (0.4 + 0.6 * p.opening) * (1 - b) + 1.1 * b,
        slope = side * p.slant * (1 - b);
      const left = point(ex - w, ey + slope * 0.55);
      iris.setAttribute(
        'd',
        cubic([
          left,
          point(ex - w * 0.65, ey + top + slope),
          point(ex + w * 0.65, ey + top - slope),
          point(ex + w, ey - slope * 0.55),
          point(ex + w * 0.65, ey + bottom - slope * 0.3),
          point(ex - w * 0.65, ey + bottom + slope * 0.3),
          left,
        ]),
      );
      const px = ex + p.eyeX,
        py = ey + p.eyeY,
        h = 7 + Math.max(0, p.opening - 1) * 4,
        r = p.pupil;
      pupil.setAttribute(
        'd',
        cubic([
          point(px, py - h),
          point(px - r, py - 3),
          point(px - r, py + 3),
          point(px, py + h),
          point(px + r, py + 3),
          point(px + r, py - 3),
          point(px, py - h),
        ]),
      );
      lid.setAttribute(
        'd',
        b > 0.85
          ? cubic(
              [
                point(ex - w, ey),
                point(ex - w * 0.65, ey + 1.1),
                point(ex + w * 0.65, ey + 1.1),
                point(ex + w, ey),
              ],
              false,
            )
          : '',
      );
    }
    const polygon = (points: Point[]) =>
      'M' + points.map(coords).join(' L') + ' Z';
    nose.setAttribute(
      'd',
      polygon([point(-1.2, 10), point(1.2, 10), point(0, 11.3)]),
    );
    mouth.setAttribute(
      'd',
      p.yawn > 0.03 || p.tongue > 0.03
        ? polygon(
            Array.from({ length: 16 }, (_, i) =>
              point(
                Math.cos((i * Math.PI) / 8) * (2.5 + p.yawn * 0.8),
                15 + Math.sin((i * Math.PI) / 8) * (0.5 + p.yawn * 6),
              ),
            ),
          )
        : '',
    );
    tongue.setAttribute(
      'd',
      p.tongue > 0.03
        ? polygon([
            point(-1, 16),
            point(1.5, 16),
            point(1, 18 + p.tongue),
            point(-0.5, 18 + p.tongue),
          ])
        : '',
    );
    let lines = '';
    for (const side of [-1, 1])
      for (const level of [-1, 1])
        lines += cubic(
          [
            point(side * 22, 10 + level * 1.4),
            point(side * 27, 10 + level * 1.8, 12),
            point(side * 33, 10 + level * 3 + p.whiskers, 8),
            point(side * 37, 10 + level * 3.2 + p.whiskers, 6),
          ],
          false,
        );
    whiskers.setAttribute('d', lines);
    marks.forEach((mark, i) => {
      const phase = (time * 0.31 + i / 3) % 1;
      mark.setAttribute(
        'transform',
        `translate(${cx + 44 + phase * 17} ${cy - 17 - phase * 30}) scale(${0.76 + phase * 0.34})`,
      );
      mark.setAttribute(
        'opacity',
        String(
          Math.max(0, (sleep - 0.78) / 0.22) *
            Math.min(1, phase / 0.13, (1 - phase) / 0.22),
        ),
      );
    });
  }

  function showLive(on: boolean) {
    live.setAttribute('visibility', on ? 'visible' : 'hidden');
    still.setAttribute('visibility', on ? 'hidden' : 'visible');
  }
  function destroy() {
    head.replaceChildren();
    defs.remove();
    part('tones').removeAttribute('clip-path');
    torso[0].el.removeAttribute('id');
  }
  return { draw, showLive, destroy };
}

import { artwork, rest, expressions, type Pose } from './miga-art';
import idles from './miga-idles.json';

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const bound = (v: number, limit = 1) => Math.max(-limit, Math.min(limit, v));
const smooth = (v: number) => {
  const t = Math.max(0, Math.min(1, v));
  return t * t * (3 - 2 * t);
};
const range = (a: number, b: number) => mix(a, b, Math.random());
const follow = (v: number, target: number, speed: number, dt: number) =>
  mix(v, target, 1 - Math.exp(-speed * dt));
const axis = (v: number) => ({ v, velocity: 0 });
function spring(
  a: ReturnType<typeof axis>,
  target: number,
  speed: number,
  dt: number,
) {
  const diff = a.v - target,
    temp = (a.velocity + speed * diff) * dt,
    decay = Math.exp(-speed * dt);
  a.v = target + (diff + temp) * decay;
  a.velocity = (a.velocity - speed * temp) * decay;
  return a.v;
}
type Action = keyof typeof idles.clips;
const actions = Object.keys(idles.clips) as Action[];
const channels = Object.keys(rest) as (keyof Pose)[];

// The exported keyboard uses US physical positions, including shifted punctuation.
const punctuation: Record<string, string> = {
  ' ': 'Space',
  '~': 'Backquote',
  '`': 'Backquote',
  '/': 'Slash',
  '?': 'Slash',
  '.': 'Period',
  '>': 'Period',
  ',': 'Comma',
  '<': 'Comma',
  '-': 'Minus',
  _: 'Minus',
  ':': 'Semicolon',
  ';': 'Semicolon',
  '=': 'Equal',
  '+': 'Equal',
  '@': 'Digit2',
  '!': 'Digit1',
  '#': 'Digit3',
  $: 'Digit4',
  '%': 'Digit5',
  '^': 'Digit6',
  '&': 'Digit7',
  '*': 'Digit8',
  '(': 'Digit9',
  ')': 'Digit0',
  "'": 'Quote',
  '"': 'Quote',
  '[': 'BracketLeft',
  '{': 'BracketLeft',
  ']': 'BracketRight',
  '}': 'BracketRight',
  '|': 'Backslash',
  '\\': 'Backslash',
};
function keyCode(character: string) {
  if (/^[a-z]$/i.test(character)) return 'Key' + character.toUpperCase();
  if (/^[0-9]$/.test(character)) return 'Digit' + character;
  return punctuation[character];
}

export function mountMiga(
  button: HTMLButtonElement,
  svg: SVGSVGElement = button.querySelector('svg')!,
) {
  const art = artwork(svg);
  const part = (name: string) =>
    svg.querySelector<SVGElement>(`[data-part="${name}"]`)!;
  const mouse = part('mouse'),
    wheel = part('mouse-wheel');
  const keys = new Map(
    Array.from(svg.querySelectorAll<SVGPolygonElement>('[data-key]'), (el) => [
      el.dataset.key!,
      el,
    ]),
  );
  const held = new Map<SVGPolygonElement, number>();
  const previewKeys = new Map<SVGPolygonElement, number>();
  const view = svg.viewBox.baseVal;
  const faceX = (103 - view.x) / view.width;
  const faceY = (76.5 - view.y) / view.height;
  const paw = (x: number) => ({
    x: axis(x),
    y: axis(157),
    goal: 'rest',
    since: 0,
    arc: 0,
    pressure: 0,
    readyX: x,
    readyY: 157,
    readyUntil: 0,
  });
  let paws = [paw(rest.lx), paw(rest.rx)];
  let hx = axis(0),
    hy = axis(0),
    tilt = axis(0),
    gx = 0,
    gy = 0,
    balanceX = 0,
    balanceY = 0;
  let deviceX = axis(0),
    deviceY = axis(0),
    mouseTargetX = 0,
    mouseTargetY = 0,
    contact = false,
    reach = 0;
  let gazeX = 0,
    gazeY = 0,
    petSide = 0,
    petStart = -Infinity,
    clickStart = -Infinity,
    clickPending = false;
  let sleep = 0,
    relax = 0,
    focus = 0,
    direction = 0,
    scrollAt = -Infinity;
  let lastInput = 0,
    pointerAt = -Infinity,
    mouseUntil = 0,
    lastFrame = 0,
    clock = 0,
    breathPhase = 0;
  let nextBlink = 0,
    blinkAt = -Infinity,
    tailAt = -Infinity,
    nextTail = 0,
    earAt = -Infinity,
    nextEar = 0,
    earSide = 1;
  let action: Action | undefined,
    previous: Action | undefined,
    nextIdle = 0,
    actionStart = 0;
  let fading: Pose | undefined,
    fadeStart = 0,
    lastPose = { ...rest },
    fadingWash = false;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const lifecycle = new AbortController();
  let input: AbortController | undefined,
    frame = 0,
    visible = false,
    enabled = true;

  function activity(now: number) {
    if (action) {
      fading = lastPose;
      fadeStart = now;
      fadingWash = action === 'wash';
      action = undefined;
    }
    lastInput = now;
    nextIdle = now + range(16, 23);
  }
  function releaseMouse() {
    mouseUntil = 0;
    contact = clickPending = false;
    clickStart = scrollAt = -Infinity;
    // Drop unfinished pointer travel where the paw last placed the mouse.
    mouseTargetX = deviceX.v;
    mouseTargetY = deviceY.v;
    deviceX.velocity = deviceY.velocity = 0;
  }
  function typing() {
    return held.size > 0 || previewKeys.size > 0;
  }
  function releasePreview(key: SVGPolygonElement) {
    previewKeys.delete(key);
    if (!held.has(key)) key.setAttribute('fill', 'none');
  }
  function typeText(text: string) {
    if (!input) return;
    if (!text) {
      for (const key of previewKeys.keys()) releasePreview(key);
      return;
    }
    const now = performance.now() / 1000;
    activity(now);
    releaseMouse();
    // The terminal can reveal several characters in one paint. Keep the
    // latest contact on each side, so neither paw builds up a backlog.
    for (const character of text) {
      const key = keys.get(keyCode(character));
      if (!key) continue;
      for (const previous of previewKeys.keys()) {
        if (previous.dataset.paw === key.dataset.paw) releasePreview(previous);
      }
      previewKeys.set(key, now + 0.085);
      key.setAttribute('fill', '#829294');
    }
  }
  function releaseInputs() {
    for (const key of previewKeys.keys()) releasePreview(key);
    for (const key of held.keys()) key.setAttribute('fill', 'none');
    held.clear();
    releaseMouse();
    pointerAt = petStart = -Infinity;
  }
  function render(now: number, dt: number) {
    clock += dt;
    if (held.size && [...held.values()].includes(Infinity)) activity(now);
    for (const [key, expiry] of held)
      if (expiry <= now) {
        if (!previewKeys.has(key)) key.setAttribute('fill', 'none');
        held.delete(key);
      }
    for (const [key, expiry] of previewKeys)
      if (expiry <= now) releasePreview(key);
    const idle = now - lastInput;
    const sleeping = idle >= 180;
    relax = follow(
      relax,
      Math.max(0, Math.min(1, (idle - 60) / 120)),
      sleeping ? 1 : 2,
      dt,
    );
    sleep = follow(sleep, Number(sleeping), sleeping ? 1.6 : 10, dt);
    if (now >= nextIdle && !action && !sleeping) {
      const quiet: Action[] = ['look', 'shift', 'tail', 'yawn'];
      const pool = (
        idle < 60
          ? actions
          : idle < 115
            ? ([...quiet, 'stretch', 'lick', 'knead'] as Action[])
            : quiet
      ).filter((a) => a !== previous);
      action = previous = pool[Math.floor(Math.random() * pool.length)];
      actionStart = now;
    }
    if (mouseUntil && now >= mouseUntil) releaseMouse();
    const usingMouse = now < mouseUntil,
      scrolling = now - scrollAt < 0.5;
    if (contact) {
      spring(deviceX, mouseTargetX, 21, dt);
      spring(deviceY, mouseTargetY, 21, dt);
    }
    if (clickPending && contact) {
      clickStart = now;
      clickPending = false;
    }
    const clickAge = now - clickStart;
    const click = clickAge < 0.18 ? Math.sin((Math.PI * clickAge) / 0.18) : 0;
    const mouseX = 36.5 + deviceX.v,
      mouseY = 153.5 + deviceY.v + click * 0.4;
    mouse.setAttribute('transform', `translate(${deviceX.v} ${deviceY.v})`);
    if (contact) {
      wheel.setAttribute(
        'transform',
        `translate(0 ${scrolling ? direction * Math.sin(clock * 28) * Math.exp(-9 * (now - scrollAt)) : 0})`,
      );
    }
    const age = now - petStart;
    const pet = smooth(age / 0.14) * (1 - smooth((age - 0.3) / 0.48));
    const lastKey = [...held.keys()].at(-1) ?? [...previewKeys.keys()].at(-1);
    const keyX = lastKey ? Number(lastKey.dataset.x) : 116,
      keyY = lastKey ? Number(lastKey.dataset.y) : 151;
    let lookX = 0,
      lookY = 0.1;
    if (now - pointerAt < 0.6 && !typing()) {
      lookX = gazeX;
      lookY = gazeY;
    } else if (scrolling && !previewKeys.size) {
      lookX = -0.72 + deviceX.v / 120;
      lookY = 0.78;
    } else if (lastKey) {
      lookX = bound((keyX - 116) / 72);
      lookY = 0.95;
    }
    lookX = mix(lookX, petSide * 0.32, pet) * (1 - sleep);
    lookY = mix(lookY, 0.3, pet) * (1 - sleep);
    gx = follow(gx, lookX, 24, dt);
    gy = follow(gy, lookY, 24, dt);
    spring(hx, lookX, lastKey ? 13 : 11, dt);
    spring(hy, lookY, lastKey ? 13 : 11, dt);
    spring(tilt, lookX * 3.5 + petSide * pet * 8, 14, dt);
    focus = follow(focus, Number(!!lastKey), 8, dt);
    function expression(k: keyof typeof expressions.calm) {
      return mix(
        mix(
          mix(expressions.calm[k], expressions.focused[k], focus),
          expressions.content[k],
          pet,
        ),
        expressions.drowsy[k],
        relax,
      );
    }
    let targetX = lastKey
      ? Math.max(-18, Math.min(21, (keyX - 116) * 0.29))
      : lookX * 1.2;
    let targetY = lastKey
      ? Math.max(7, Math.min(20, 8 + (keyY - 151) * 0.36))
      : 0;
    if (usingMouse) {
      targetX = mix(-15 + deviceX.v * 0.55, targetX, lastKey ? 0.18 : 0);
      targetY = Math.max(targetY, 10 + deviceY.v * 0.32);
    }
    const oldX = balanceX;
    balanceX = follow(balanceX, targetX * (1 - sleep), 10, dt);
    balanceY = follow(
      balanceY,
      (targetY + expression('lean') + relax * 1.2) * (1 - sleep),
      10,
      dt,
    );
    reach = follow(reach, Number(usingMouse), 10, dt);
    if (now >= nextBlink) {
      blinkAt = now;
      nextBlink = now + (Math.random() < 0.1 ? 0.38 : range(3, 7));
    }
    if (now >= nextTail) {
      tailAt = now;
      nextTail = now + range(9, 20);
    }
    if (now >= nextEar) {
      earAt = now;
      earSide = Math.random() < 0.5 ? -1 : 1;
      nextEar = now + range(11, 24);
    }
    const blinkAge = now - blinkAt;
    const blink =
      smooth(blinkAge / 0.075) * (1 - smooth((blinkAge - 0.105) / 0.165));
    const tailAge = now - tailAt,
      earPhase = (now - earAt) / 0.65;
    const flick =
      earPhase < 1
        ? Math.sin(Math.PI * earPhase) ** 2 *
          Math.sin(2 * Math.PI * earPhase) *
          12 *
          (1 - relax * 0.85)
        : 0;
    breathPhase +=
      (dt * 2 * Math.PI) / mix(4.2 + 0.27 * Math.sin(clock * 0.24), 6.2, sleep);
    const breath = Math.sin(breathPhase) * mix(1, 0.4, sleep);
    const spread = expression('ears') * (1 - sleep) + pet * 13 + sleep * 20;
    const velocity = (balanceX - oldX) / Math.max(0.001, dt);
    const p: Pose = {
      ...rest,
      x: balanceX,
      y: balanceY + relax * 1.2 - breath * 0.55 + pet * 1.1,
      breadth: 1 + breath * 0.002,
      yaw: hx.v * 0.46 + 0.17 * sleep,
      pitch: hy.v * 0.34 + expression('pitch') + 0.12 * sleep,
      roll: ((tilt.v + 14 * sleep) * Math.PI) / 180,
      chin: pet * 2,
      eyeX: (gx - hx.v * 0.35) * 2.5,
      eyeY: gy * 2,
      opening: expression('opening'),
      pupil: expression('pupil'),
      slant: expression('slant'),
      earL: -spread + (earSide < 0 ? flick : 0) + velocity * 0.013,
      earR: spread - (earSide > 0 ? flick : 0) + velocity * 0.009,
      whiskers:
        expression('whiskers') +
        pet * Math.sin(clock * 7) * 0.6 +
        velocity * 0.006,
      lids: Math.max(
        blink,
        pet * 0.98,
        0.64 * relax,
        smooth((sleep - 0.35) / 0.65),
      ),
      phase: Number.isFinite(tailAge) ? tailAge * 4 : 0,
      amplitude:
        ((tailAge < 2.8 ? 2.4 * Math.sin((Math.PI * tailAge) / 2.8) ** 2 : 0) +
          pet * 0.8 +
          Math.abs(velocity) * 0.012) *
        (1 - sleep),
      tip:
        expression('tail') *
        Math.sin(clock * 3) *
        (0.5 - 0.5 * Math.cos(clock)) *
        (1 - sleep),
    };
    const assigned: (SVGPolygonElement | undefined)[] = [undefined, undefined];
    for (const key of held.keys()) {
      const side = usingMouse ? 1 : Number(key.dataset.paw);
      if (!usingMouse && assigned[side] && !assigned[1 - side]) {
        assigned[1 - side] = assigned[side];
      }
      assigned[side] = key;
    }
    for (const key of previewKeys.keys()) {
      assigned[Number(key.dataset.paw)] ??= key;
    }
    paws.forEach((paw, i) => {
      const key = assigned[i],
        device = i === 0 && usingMouse;
      const restX = i === 0 ? rest.lx : rest.rx;
      let goal = 'rest',
        x = restX,
        y = 157;
      if (device) {
        goal = 'mouse';
        x = mouseX;
        y = mouseY;
      } else if (key) {
        goal = key.dataset.key!;
        x = Number(key.dataset.x);
        y = Number(key.dataset.y) + 0.3;
        paw.readyX = mix(restX, x, 0.4);
        paw.readyY = Math.min(161, y - 5);
        paw.readyUntil = now + 0.6;
      } else if (now < paw.readyUntil) {
        goal = 'ready';
        x = paw.readyX;
        y = paw.readyY;
      }
      if (goal !== paw.goal) {
        paw.goal = goal;
        paw.since = now;
        paw.arc = key
          ? 3.4 * Math.min(1, 0.75 + Math.hypot(x - paw.x.v, y - paw.y.v) / 60)
          : device
            ? 3
            : 0;
      }
      const lift =
        paw.arc *
        Math.sin(
          Math.PI * Math.min(1, (now - paw.since) / (key ? 0.093 : 0.22)),
        );
      const speed = key ? 45 : device ? 25 : 21;
      spring(paw.x, x, speed, dt);
      spring(paw.y, y - lift, speed, dt);
      if (device && (contact || Math.hypot(paw.x.v - x, paw.y.v - y) < 1.5)) {
        contact = true;
        paw.x.v = x;
        paw.y.v = y;
        paw.x.velocity = deviceX.velocity;
        paw.y.velocity = deviceY.velocity;
      }
      paw.pressure = device
        ? click * 0.8
        : key && now - paw.since > 0.06
          ? 0.4 * Math.exp(-20 * (now - paw.since - 0.06))
          : 0;
      if (i === 0) {
        p.lx = paw.x.v;
        p.ly = paw.y.v;
      } else {
        p.rx = paw.x.v;
        p.ry = paw.y.v;
      }
    });
    let wash = false;
    if (action) {
      const clip = idles.clips[action];
      const tracks: Partial<Record<keyof Pose, number[]>> = clip.tracks;
      const sample = (now - actionStart) * idles.fps,
        i = Math.floor(sample);
      if (i + 1 < clip.frames) {
        const weight =
          smooth(sample / 3) * smooth((clip.frames - 1 - sample) / 5);
        for (const k of channels) {
          const values = tracks[k];
          const target = values
            ? mix(values[i], values[i + 1], sample - i)
            : rest[k];
          p[k] = mix(p[k], target, weight);
        }
        wash = action === 'wash' && p.groom > 0.01;
      } else {
        action = undefined;
        nextIdle = now + range(12, 27);
      }
    }
    if (fading) {
      const t = smooth((now - fadeStart) / 0.24);
      for (const k of channels) p[k] = mix(fading[k], p[k], t);
      wash = fadingWash && p.groom > 0.01;
      if (t === 1) fading = undefined;
    }
    lastPose = p;
    art.draw(
      p,
      reach,
      sleep,
      clock,
      wash,
      paws.map((paw) => paw.pressure),
    );
    svg.dataset.pose = sleeping ? 'asleep' : age < 0.78 ? 'petted' : 'awake';
    svg.dataset.action = action ?? '';
  }
  function tick(ms: number) {
    const now = ms / 1000,
      dt = now - lastFrame;
    if (dt >= (sleep > 0.99 ? 0.1 : 1 / 60) - 0.0005) {
      render(now, Math.min(0.1, dt));
      lastFrame = now;
    }
    frame = requestAnimationFrame(tick);
  }
  function point(event: PointerEvent) {
    const now = performance.now() / 1000;
    activity(now);
    pointerAt = now;
    const bounds = svg.getBoundingClientRect();
    gazeX = bound((event.clientX - bounds.left - bounds.width * faceX) / 220);
    gazeY = bound((event.clientY - bounds.top - bounds.height * faceY) / 220);
    if (event.pointerType !== 'touch' && !typing()) {
      mouseUntil = now + 0.5;
      mouseTargetX = bound(mouseTargetX - (event.movementX * 12) / 400, 12);
      mouseTargetY = bound(mouseTargetY - (event.movementY * 10) / 400, 10);
    }
  }
  function sync() {
    const motion = enabled && !reduced.matches;
    button.disabled = !motion;
    if (motion && visible && !document.hidden) {
      if (input) return;
      input = new AbortController();
      const options = { passive: true, signal: input.signal };
      window.addEventListener(
        'keydown',
        (e) => {
          const now = performance.now() / 1000;
          activity(now);
          const key = keys.get(e.code);
          if (!key || e.repeat) return;
          releaseMouse();
          held.delete(key);
          held.set(key, Infinity);
          key.setAttribute('fill', '#829294');
        },
        options,
      );
      window.addEventListener(
        'keyup',
        (e) => {
          const key = keys.get(e.code);
          if (key && held.has(key))
            held.set(key, performance.now() / 1000 + 0.115);
        },
        options,
      );
      window.addEventListener('pointermove', point, options);
      window.addEventListener(
        'pointerdown',
        (e) => {
          point(e);
          if (e.pointerType !== 'touch' && !typing()) clickPending = true;
        },
        options,
      );
      window.addEventListener(
        'wheel',
        (e) => {
          const now = performance.now() / 1000;
          activity(now);
          if (typing()) return;
          mouseUntil = now + 0.5;
          scrollAt = now;
          direction = Math.sign(e.deltaY || e.deltaX);
        },
        options,
      );
      window.addEventListener('blur', releaseInputs, options);
      button.addEventListener(
        'click',
        (e) => {
          const now = performance.now() / 1000;
          activity(now);
          petStart = blinkAt = tailAt = now;
          const bounds = svg.getBoundingClientRect();
          petSide = e.detail
            ? bound(((e.clientX - bounds.left) / bounds.width - faceX) * 5)
            : 0;
        },
        options,
      );
      lastFrame = performance.now() / 1000;
      activity(lastFrame);
      nextBlink = lastFrame + range(2, 5);
      nextTail = lastFrame + range(5, 12);
      nextEar = lastFrame + range(9, 19);
      render(lastFrame, 0);
      art.showLive(true);
      frame = requestAnimationFrame(tick);
    } else if (input) {
      input.abort();
      input = undefined;
      cancelAnimationFrame(frame);
      releaseInputs();
      action = undefined;
      fading = undefined;
      art.showLive(false);
      svg.dataset.pose = 'awake';
      svg.dataset.action = '';
      paws = [paw(rest.lx), paw(rest.rx)];
      hx = axis(0);
      hy = axis(0);
      tilt = axis(0);
      deviceX = axis(0);
      deviceY = axis(0);
      mouseTargetX = mouseTargetY = 0;
      gx = gy = balanceX = balanceY = sleep = relax = focus = reach = 0;
    }
  }
  const observer = new IntersectionObserver((entries) => {
    visible = entries[entries.length - 1].isIntersecting;
    sync();
  });
  observer.observe(button);
  document.addEventListener('visibilitychange', sync, {
    signal: lifecycle.signal,
  });
  reduced.addEventListener('change', sync, { signal: lifecycle.signal });
  sync();
  return {
    typeText,
    setMotion(value: boolean) {
      enabled = value;
      sync();
    },
    destroy() {
      enabled = false;
      sync();
      lifecycle.abort();
      observer.disconnect();
      art.destroy();
    },
  };
}

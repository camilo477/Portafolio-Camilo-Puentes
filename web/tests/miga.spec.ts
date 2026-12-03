import { expect, test } from '@playwright/test';

test('Miga reacts to physical keys, petting, idle time and the motion setting', async ({
  page,
  isMobile,
}) => {
  await page.clock.install();
  await page.goto('/es/');
  const cat = page.getByRole('button', { name: 'Acariciar a Miga' });
  await cat.scrollIntoViewIfNeeded();
  const scene = page.locator('[data-miga]');
  const svg = scene.locator(':scope > svg');
  await expect(svg).toHaveAttribute('data-pose', 'awake');
  const face = scene.locator('[data-part="live"]');
  await expect(face).toHaveAttribute('visibility', 'visible');
  if (isMobile) await cat.tap();
  else {
    await cat.focus();
    await page.keyboard.press('Enter');
  }
  await expect(svg).toHaveAttribute('data-pose', 'petted');
  await page.clock.fastForward(1200);
  const key = scene.locator('[data-key="KeyA"]');
  const paw = scene.locator('[data-part="pad-1"] [data-part="paw"]');
  const rest = await paw.getAttribute('transform');
  await page.keyboard.down('a');
  await expect(key).toHaveAttribute('fill', '#829294');
  await expect(paw).not.toHaveAttribute('transform', rest!);
  await page.keyboard.up('a');
  await expect(key).toHaveAttribute('fill', 'none');
  await page.clock.fastForward(181000);
  await expect(svg).toHaveAttribute('data-pose', 'asleep');
  await page.keyboard.press('b');
  await expect(svg).toHaveAttribute('data-pose', 'awake');
  await page.locator('[data-motion-toggle]').uncheck();
  await expect(cat).toBeDisabled();
  const still = await svg.innerHTML();
  await page.keyboard.press('a');
  await page.clock.fastForward(5000);
  expect(await svg.innerHTML()).toBe(still);
  await page.locator('[data-motion-toggle]').check();
  await expect(cat).toBeEnabled();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(cat).toBeDisabled();
});

test('Miga fits between the professional links and command bar or goes inline', async ({
  page,
  isMobile,
}) => {
  if (!isMobile) await page.setViewportSize({ width: 1920, height: 900 });
  await page.goto('/en/projects/convertix/');
  const cat = page.getByRole('button', { name: 'Pet Miga' });
  const scene = page.locator('[data-miga]');
  await expect(scene).toHaveCSS('position', isMobile ? 'relative' : 'fixed');
  await cat.scrollIntoViewIfNeeded();
  const bounds = (await scene.boundingBox())!;
  if (isMobile) {
    expect(bounds.y).toBeLessThan(
      (await page.locator('.site-footer').boundingBox())!.y,
    );
  } else {
    const rail = (await page.locator('.professional-rail').boundingBox())!;
    expect(bounds.y).toBeGreaterThan(rail.y + rail.height);
    expect(bounds.x + bounds.width).toBeLessThan(
      (await page.locator('#main').boundingBox())!.x,
    );
    expect(bounds.y + bounds.height).toBeLessThan(
      (await page.locator('.command-bar').boundingBox())!.y,
    );
    const pad = scene.locator('[data-part="pad-0"] [data-part="paw"]');
    await page.mouse.move(400, 400);
    await page.mouse.click(400, 400);
    await expect
      .poll(async () =>
        Number(
          (await pad.getAttribute('transform'))?.match(
            /translate\(([\d.]+)/,
          )?.[1],
        ),
      )
      .toBeLessThan(55);
    // Drive the peripheral against each horizontal stop in the live scene.
    await page.mouse.move(1300, 400);
    const mouse = scene.locator('[data-part="mouse"]');
    for (const [pointerX, stop] of [
      [1701, -12],
      [800, 12],
    ]) {
      await page.mouse.move(pointerX, 400);
      let pointerY = 400;
      await expect
        .poll(
          async () => {
            // Keep the paw on the mouse while the spring approaches its stop.
            // A stationary pointer intentionally parks it after half a second.
            pointerY = pointerY === 400 ? 401 : 400;
            await page.mouse.move(pointerX, pointerY);
            const offset = await mouse.evaluate(
              (el) =>
                (el as SVGGraphicsElement).transform.baseVal.getItem(0).matrix
                  .e,
            );
            return Math.abs(offset - stop);
          },
          { intervals: [60] },
        )
        .toBeLessThan(0.1);
      const rect = (await mouse.boundingBox())!;
      expect(rect.x).toBeGreaterThan(bounds.x + 2);
      expect(rect.x + rect.width).toBeLessThan(bounds.x + bounds.width - 2);
    }
    await page.mouse.wheel(0, 80);
    await expect(
      scene.locator('[data-part="mouse-wheel"]'),
    ).not.toHaveAttribute('transform', 'translate(0 0)');
  }
});

test('browser artwork matches the desktop painter at rest and looking toward the pointer', async ({
  page,
}) => {
  // CatArt.draw produces the reference frames independently of the browser renderer.
  await page.clock.install({ time: new Date('2026-01-01T12:00:00Z') });
  await page.clock.pauseAt(new Date('2026-01-01T12:00:01Z'));
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/es/');
  await page.addStyleTag({
    content:
      '[data-miga]{width:372px!important;left:400px!important;background:white} [data-miga]>svg{filter:none!important}',
  });
  const pet = page.locator('[data-miga]');
  expect(
    await pet.locator(':scope > svg').screenshot({ scale: 'css' }),
  ).toMatchSnapshot(['miga', 'miga-native-rest.png'], {
    threshold: 0.15,
    maxDiffPixelRatio: 0.005,
  });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.clock.runFor(40);
  await expect(pet.locator('[data-part="live"]')).toHaveAttribute(
    'visibility',
    'visible',
  );
  // Use touch movement to isolate gaze from simultaneous mouse and shoulder motion.
  await page.evaluate(() =>
    window.dispatchEvent(
      new PointerEvent('pointermove', {
        clientX: 1350,
        clientY: 0,
        pointerType: 'touch',
      }),
    ),
  );
  await page.clock.runFor(560);
  expect(
    await pet.locator(':scope > svg').screenshot({ scale: 'css' }),
  ).toMatchSnapshot(['miga', 'miga-native-look.png'], {
    threshold: 0.15,
    maxDiffPixelRatio: 0.012,
  });
});

test('native face wash plays during idle time and yields to the keyboard', async ({
  page,
}) => {
  // The fourth desktop gesture is a wash. Fix the selection and its start time.
  await page.addInitScript(() => {
    Math.random = () => 0.35;
  });
  await page.clock.install({ time: new Date('2026-01-01T12:00:00Z') });
  await page.clock.pauseAt(new Date('2026-01-01T12:00:01Z'));
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('/es/');
  await page.addStyleTag({
    content:
      '[data-miga]{width:372px!important;left:400px!important;background:white} [data-miga]>svg{filter:none!important}',
  });
  const pet = page.locator('[data-miga]'),
    svg = pet.locator(':scope > svg');
  await pet.scrollIntoViewIfNeeded();
  await page.clock.runFor(64);
  await expect(svg).toHaveAttribute('data-pose', 'awake');
  await page.clock.fastForward(19000);
  await page.clock.runFor(2000);
  await expect(svg).toHaveAttribute('data-action', 'wash');
  expect(
    await pet.locator(':scope > svg').screenshot({ scale: 'css' }),
  ).toMatchSnapshot(['miga', 'miga-native-wash.png'], {
    threshold: 0.15,
    maxDiffPixelRatio: 0.006,
  });
  await page.keyboard.down('s');
  await page.clock.runFor(300);
  await expect(svg).toHaveAttribute('data-action', '');
  await expect(svg.locator('[data-key="KeyS"]')).toHaveAttribute(
    'fill',
    '#829294',
  );
  await page.keyboard.up('s');
});

test('Miga and the bar start typing on activation and finish after the pointer leaves', async ({
  page,
  isMobile,
}) => {
  await page.clock.install({ time: new Date('2026-01-01T12:00:00Z') });
  await page.clock.pauseAt(new Date('2026-01-01T12:00:01Z'));
  await page.goto('/es/');
  const scene = page.locator('[data-miga]');
  const link = scene.getByRole('button', { name: 'Acariciar a Miga' });
  await link.scrollIntoViewIfNeeded();
  await page.clock.runFor(64);
  await expect(scene.locator('[data-part="live"]')).toHaveAttribute(
    'visibility',
    'visible',
  );
  const paws = scene.locator('[data-part="paw"]');
  const positions = () =>
    paws.evaluateAll((els) => els.map((el) => el.getAttribute('transform')));
  const resting = await positions();
  if (isMobile) await link.focus();
  else await link.hover();
  await page.clock.runFor(850);
  await expect(page.locator('[data-command]')).toHaveText('cd ~');
  await expect(scene.locator('[data-key][fill="#829294"]')).toHaveCount(0);
  if (isMobile) await link.tap();
  else await link.click();
  await page.clock.runFor(80);
  const text = await page.locator('[data-command]').innerText();
  expect(text.length).toBeLessThan('cat cat'.length);
  expect('cat cat'.startsWith(text)).toBe(true);
  const down = scene.locator('[data-key][fill="#829294"]');
  expect(await down.count()).toBeGreaterThan(0);
  expect(await positions()).not.toEqual(resting);
  // Moving away must let the command finish and preserve physically held keys.
  await page.keyboard.down('l');
  if (isMobile) await link.blur();
  else await page.mouse.move(0, 0);
  await page.clock.runFor(640);
  await expect(page.locator('[data-command]')).toHaveText('cat cat');
  await expect(down).toHaveCount(1);
  await expect(down).toHaveAttribute('data-key', 'KeyL');
  await page.keyboard.up('l');
  await page.clock.runFor(160);
  await expect(down).toHaveCount(0);
});

test('typing leaves the drawn mouse parked until the next pointer gesture', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1920, height: 900 });
  await page.clock.install({ time: new Date('2026-01-01T12:00:00Z') });
  await page.clock.pauseAt(new Date('2026-01-01T12:00:01Z'));
  await page.goto('/es/');
  const scene = page.locator('[data-miga]');
  const mouse = scene.locator('[data-part="mouse"]');
  const position = () => mouse.getAttribute('transform');
  const move = (dx: number) =>
    page.evaluate(
      (delta) =>
        window.dispatchEvent(
          new PointerEvent('pointermove', {
            pointerType: 'mouse',
            movementX: delta,
            clientX: 500,
            clientY: 400,
          }),
        ),
      dx,
    );
  await page.clock.runFor(64);
  await move(150);
  await page.clock.runFor(320);
  expect(await position()).not.toBe('translate(0 0)');
  await move(-250);
  await page.clock.runFor(48);
  const parked = await position();
  await page.keyboard.down('a');
  await move(180);
  await page.clock.runFor(96);
  expect(await position()).toBe(parked);
  await page.keyboard.up('a');
  await page.clock.runFor(640);
  expect(await position()).toBe(parked);
  await move(120);
  await page.clock.runFor(320);
  expect(await position()).not.toBe(parked);

  // Interrupt an in-flight slide by activating a command.
  await move(-280);
  await scene
    .getByRole('button')
    .evaluate((button: HTMLButtonElement) => button.click());
  await page.clock.runFor(80);
  const duringCommand = await position();
  await page.clock.runFor(240);
  expect(await position()).toBe(duringCommand);
  await page.clock.runFor(800);
  expect(await position()).toBe(duringCommand);
});

test('Enter on Miga types cat cat and pets it', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-01-01T12:00:00Z') });
  await page.clock.pauseAt(new Date('2026-01-01T12:00:01Z'));
  await page.goto('/en/');
  const cat = page.getByRole('button', { name: 'Pet Miga' });
  const output = page.locator('[data-command]');
  await cat.scrollIntoViewIfNeeded();
  await page.clock.runFor(64);
  await cat.focus();
  await page.keyboard.press('Enter');
  await page.clock.runFor(220);
  const partial = await output.innerText();
  expect(partial.length).toBeGreaterThan(0);
  expect(partial.length).toBeLessThan(7);
  expect('cat cat'.startsWith(partial)).toBe(true);
  await page.clock.runFor(200);
  await expect(output).toHaveText('cat cat');
  await cat.focus();
  await page.keyboard.press('Enter');
  await page.clock.runFor(32);
  await expect(page.locator('[data-miga] > svg')).toHaveAttribute(
    'data-pose',
    'petted',
  );
  await cat.blur();
  await page.clock.runFor(2400);
  await expect(output).toHaveText('cd ~');
});

test('Miga opens its localized download in a new tab without JavaScript', async ({
  browser,
  baseURL,
  isMobile,
}) => {
  const page = await browser.newPage({
    baseURL,
    javaScriptEnabled: false,
    viewport: isMobile
      ? { width: 390, height: 844 }
      : { width: 1920, height: 900 },
  });
  const releases = 'https://github.com/camilo477/desktop-pet/releases';
  await page.context().route(releases, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<title>Releases</title>',
    }),
  );
  try {
    for (const [lang, label] of [
      ['es', 'Descargar'],
      ['en', 'Download'],
    ]) {
      await page.goto('/' + lang + '/');
      const scene = page.locator('[data-miga]');
      const name = scene.locator('.miga-name');
      const art = scene.locator(':scope > svg');
      const link = scene.getByRole('link', {
        name: new RegExp('^' + label + ' Miga,'),
      });
      await expect(name).toHaveText('Miga');
      await expect(name).toBeVisible();
      await expect(link).toHaveAttribute('href', releases);
      await expect(link).toHaveAttribute(
        'data-preview-command',
        'xdg-open ' + releases,
      );
      await link.scrollIntoViewIfNeeded();
      const titleBox = (await name.boundingBox())!,
        artBox = (await art.boundingBox())!,
        linkBox = (await link.boundingBox())!;
      expect(titleBox.y + titleBox.height).toBeLessThanOrEqual(artBox.y);
      expect(artBox.y + artBox.height).toBeLessThanOrEqual(linkBox.y);
      const originalURL = page.url();
      const [download] = await Promise.all([
        page.waitForEvent('popup'),
        link.click(),
      ]);
      await expect(download).toHaveURL(releases);
      await expect(page).toHaveURL(originalURL);
      await download.close();
    }
  } finally {
    await page.close();
  }
});

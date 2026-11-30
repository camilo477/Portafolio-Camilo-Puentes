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
  const face = scene.locator('[data-part="face-tiles"]');
  await expect(face).toHaveAttribute('visibility', 'visible');
  await expect(face.locator('image')).toHaveAttribute(
    'href',
    /miga-head.*\.webp/,
  );
  if (isMobile) await cat.tap();
  else {
    await cat.focus();
    await page.keyboard.press('Enter');
  }
  await expect(svg).toHaveAttribute('data-pose', 'petted');
  await page.clock.fastForward(1200);
  const key = scene.locator('[data-key="KeyA"]');
  const paw = scene.locator('[data-part="arm-1"] [data-part="paw"]');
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
  const bounds = (await cat.boundingBox())!;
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
    const pad = scene.locator('[data-part="arm-0"] [data-part="paw"]');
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
    await page.mouse.wheel(0, 80);
    await expect(
      scene.locator('[data-part="mouse-wheel"]'),
    ).not.toHaveAttribute('transform', 'translate(0 0)');
  }
});

test('browser artwork matches the desktop painter at rest and looking toward the pointer', async ({
  page,
}) => {
  // The references are drawn by CatArt.draw, independently of the browser SVG and atlas.
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/es/');
  await page.addStyleTag({
    content:
      '[data-miga]{width:350px!important;left:400px!important;background:white} [data-miga]>svg{filter:none!important}',
  });
  const pet = page.locator('[data-miga]');
  expect(await pet.screenshot({ scale: 'css' })).toMatchSnapshot(
    ['miga', 'miga-native-rest.png'],
    { threshold: 0.15, maxDiffPixelRatio: 0.005 },
  );
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const tiles = pet.locator('[data-part="face-tiles"]');
  await expect(tiles).toHaveAttribute('visibility', 'visible');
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
  await expect(tiles).toHaveAttribute('viewBox', '832 0 104 92');
  expect(await pet.screenshot({ scale: 'css' })).toMatchSnapshot(
    ['miga', 'miga-native-look.png'],
    { threshold: 0.15, maxDiffPixelRatio: 0.012 },
  );
});

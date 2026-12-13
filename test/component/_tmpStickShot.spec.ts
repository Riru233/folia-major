import { expect, test } from './fixtures';
test('shot', async ({ mount, page }) => {
  await mount('liquidStick');
  await page.evaluate(() => {
    const source = document.querySelector<HTMLElement>('[data-testid="stick-source"]');
    if (source) source.style.top = '168px';
    window.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 320, clientY: 188 }));
    window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 320, clientY: 178 }));
  });
  await page.waitForTimeout(500);
  console.log('BACKDROP', await page.locator('[data-liquid-stick-refract]').evaluate(el => getComputedStyle(el).backdropFilter));
  console.log('SOURCE', await page.locator('[data-testid="stick-source"]').evaluate(el => getComputedStyle(el).backdropFilter));
  await page.screenshot({ path: '.workbuddy/stick-current.png' });
  expect(true).toBe(true);
});

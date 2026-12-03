import assert from 'node:assert/strict';
import AxeBuilder from '@axe-core/playwright';
import { chromium } from 'playwright';

const baseUrl = new URL(process.argv[2] ?? 'http://127.0.0.1:3210');
if (!['127.0.0.1', 'localhost', '[::1]'].includes(baseUrl.hostname)) {
  throw new Error('Start a local MacroMesh server to run the launch accessibility audit.');
}
const browser = await chromium.launch({
  executablePath: process.argv[3],
});
let issues = 0;
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  for (const route of ['/', '/logger', '/history', '/profile', '/privacy', '/support']) {
    const response = await page.goto(new URL(route, baseUrl).href, { waitUntil: 'networkidle' });
    assert.equal(response?.status(), 200, route);
    assert.equal(new URL(page.url()).pathname, route, 'Unexpected redirect for ' + route);
    assert.equal(await page.getByText('We hit a loading issue', { exact: true }).count(), 0, route);
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
    const scriptBytes = await page.evaluate(() => performance.getEntriesByType('resource')
      .filter((resource) => /\/static\/chunks\/.*\.js(?:\?|$)/.test(resource.name))
      .reduce((bytes, script) => bytes + script.encodedBodySize, 0));
    const serious = violations.filter(({ impact }) => impact === 'critical' || impact === 'serious');
    const criticalCount = serious.reduce((count, issue) => count + issue.nodes.length, 0);
    issues += criticalCount;
    console.log(route + ' ' + criticalCount + ' serious or critical violations, ' + scriptBytes + ' JS bytes');
    for (const { id, nodes } of serious) {
      for (const { target, failureSummary } of nodes) console.log(id, target.join(' '), failureSummary);
    }
  }
  await page.goto(baseUrl.href, { waitUntil: 'networkidle' });
  const opener = page.getByRole('button', { name: 'Copy yesterday' });
  await opener.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Copy yesterday' });
  await dialog.waitFor();
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Tab');
    assert(await page.evaluate(() => document.activeElement === document.body
      || Boolean(document.activeElement?.closest('dialog[open]'))));
  }
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  assert(await opener.evaluate((button) => button === document.activeElement));
  console.log('Keyboard dialog: Enter opens, Tab stays inside, Escape restores focus.');
} finally {
  await browser.close();
}
if (issues) process.exitCode = 1;

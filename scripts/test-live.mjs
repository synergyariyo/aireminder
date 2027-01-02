// Quick check: does Live mode hear the fake microphone in an automated Chrome?
import { chromium } from 'playwright';

const URL = 'https://aireminder.synergysolutionsagency.workers.dev';
const WAV = 'C:/Users/user/AppData/Local/Temp/aireminder-hero-rec/water.wav';
const EMAIL = `tutorial.hero.t${Date.now()}@example.com`;
const PASSWORD = 'DemoVideo2026!';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const OUT = 'C:/Users/user/AppData/Local/Temp/aireminder-hero-rec';

const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${WAV}`],
});
const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
await context.grantPermissions(['microphone']);
const page = await context.newPage();
page.on('console', (m) => { if (m.type() === 'error') console.log('PAGE_ERR:', m.text().slice(0, 200)); });

await page.goto(URL, { waitUntil: 'load', timeout: 120000 });
await page.getByRole('button', { name: 'Sign up free' }).first().waitFor({ state: 'visible', timeout: 90000 });
await page.getByRole('button', { name: 'Sign up free' }).first().click();
await page.getByText('Create your account').waitFor({ timeout: 15000 });
await wait(1000);
await page.getByPlaceholder('First name').fill('Demo');
await page.getByPlaceholder('you@example.com').fill(EMAIL);
await page.getByPlaceholder('At least 8 characters').fill(PASSWORD);
await page.getByRole('button', { name: 'Create free account' }).click();
await page.locator('.app').waitFor({ timeout: 60000 });
const welcome = page.locator('.modal.welcome');
await welcome.waitFor({ timeout: 15000 }).catch(() => {});
if (await welcome.count()) {
  await wait(1500);
  await page.getByPlaceholder('Your first name').fill('Demo');
  await page.getByRole('button', { name: 'Get started' }).click();
  await welcome.waitFor({ state: 'detached', timeout: 15000 }).catch(() => {});
}
await wait(3000);

// Start Live mode
await page.locator('.live-toggle').click();
await wait(1500);
console.log('LIVE_CARD_COUNT', await page.locator('.lw-card').count());
for (let i = 0; i < 6; i++) {
  await wait(2000);
  const status = await page.locator('.lw-status').innerText().catch(() => '(none)');
  const thread = await page.locator('.lw-thread').innerText().catch(() => '(none)');
  const err = await page.locator('.lw-error').innerText().catch(() => '');
  console.log(`T+${(i + 1) * 2}s STATUS=${JSON.stringify(status)} ERR=${JSON.stringify(err)} THREAD=${JSON.stringify(thread.slice(0, 300))}`);
}
await page.screenshot({ path: `${OUT}/test-live.png` });
console.log('EMAIL', EMAIL);
await browser.close();

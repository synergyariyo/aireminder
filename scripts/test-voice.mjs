// Quick check: does a voice note record the fake microphone and transcribe it?
import { chromium } from 'playwright';

const URL = 'https://aireminder.synergysolutionsagency.workers.dev';
const WAV = 'C:/Users/user/AppData/Local/Temp/aireminder-hero-rec/water.wav';
const EMAIL = process.argv[2] || '';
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
page.on('response', async (r) => {
  if (r.url().includes('/api/') && r.status() >= 400) {
    const body = await r.text().catch(() => '');
    console.log('API_FAIL:', r.status(), r.url().slice(-40), body.slice(0, 200));
  }
});

await page.goto(URL, { waitUntil: 'load', timeout: 120000 });
await page.getByRole('button', { name: 'Sign in' }).first().waitFor({ state: 'visible', timeout: 90000 });
await page.getByRole('button', { name: 'Sign in' }).first().click();
await page.getByText('Welcome back').waitFor({ timeout: 15000 });
await wait(800);
await page.getByPlaceholder('you@example.com').fill(EMAIL);
await page.getByPlaceholder('At least 8 characters').fill(PASSWORD);
await page.getByRole('button', { name: 'Sign in', exact: true }).last().click();
await page.locator('.app').waitFor({ timeout: 60000 });
await wait(3000);
// close any popup
for (let i = 0; i < 3; i++) {
  if (await page.locator('.popup-card').count()) {
    await page.locator('.popup-card .icon-btn').first().click().catch(() => {});
    await wait(500);
  }
}
await page.locator('.side-nav').getByRole('button', { name: 'Chat' }).click();
await wait(1500);
console.log('CHAT_MSGS_BEFORE', (await page.locator('.chat-scroll').innerText()).slice(0, 200).replace(/\n/g, ' | '));
await page.locator('.composer button[title="Record a voice note"]').click();
console.log('RECORDING_STARTED');
await wait(5000);
await page.locator('.composer button[title="Stop voice note"]').click();
console.log('RECORDING_STOPPED');
for (let i = 0; i < 8; i++) {
  await wait(2500);
  const toast = await page.locator('.toast').innerText().catch(() => '');
  const msgs = await page.locator('.chat-scroll').innerText().catch(() => '');
  console.log(`T+${(i + 1) * 2.5}s TOAST=${JSON.stringify(toast)} MSGS_END=${JSON.stringify(msgs.slice(-260).replace(/\n/g, ' | '))}`);
}
await page.screenshot({ path: `${OUT}/test-voice.png` });
await browser.close();

// Records a screen video of the AI Reminder website for a tutorial.
// Uses Chrome's built-in screencast (CDP) to capture frames, then ffmpeg builds the mp4.
// Usage: node scripts/record-tutorial.mjs
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const URL = 'https://aireminder.synergysolutionsagency.workers.dev';
const FRAME_DIR = 'C:/Users/user/AppData/Local/Temp/aireminder-video/frames';
const OUT_MP4 = 'C:/Users/user/AppData/Local/Temp/aireminder-video/aireminder-tutorial.mp4';
mkdirSync(FRAME_DIR, { recursive: true });

const EMAIL = `tutorial.demo.${Date.now()}@example.com`; // unique per run
const PASSWORD = 'DemoVideo2026!';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// The morning briefing popup keeps coming back. Close it with its X button.
// (The "Dismiss" text matches nothing because the X button has an aria-label.)
async function dismissPopups(page) {
 for (let i = 0; i < 3; i++) {
 try {
 await page.getByRole('dialog', { name: 'Briefing' }).waitFor({ timeout: 500 });
 } catch {
 return;
 }
 try {
 await page.locator('.popup-card .icon-btn').first().click({ timeout: 1500 });
 } catch {}
 await wait(400);
 }
}

async function slowScroll(page, totalPx, stepPx = 18, pauseMs = 16) {
  for (let y = 0; y < totalPx; y += stepPx) {
    await page.mouse.wheel(0, stepPx);
    await wait(pauseMs);
  }
}

let pageRef = null;

async function main() {
 const browser = await chromium.launch({ channel: 'chrome' });
 const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
 const page = await context.newPage();
 pageRef = page;
 page.on('console', (m) => { if (m.type() === 'error') console.log('PAGE_ERR:', m.text().slice(0, 200)); });
 page.on('response', async (r) => {
 if (r.url().includes('/api/') && r.status() >= 400) {
 const body = await r.text().catch(() => '');
 console.log('API_FAIL:', r.status(), r.url(), body.slice(0, 200));
 }
 });


  // Capture frames through Chrome's screencast.
  const cdp = await context.newCDPSession(page);
  let frameCount = 0;
  const timings = [];
  cdp.on('Page.screencastFrame', async ({ data, sessionId, metadata }) => {
    try {
      frameCount += 1;
      const name = `f${String(frameCount).padStart(6, '0')}.jpg`;
      writeFileSync(`${FRAME_DIR}/${name}`, Buffer.from(data, 'base64'));
      timings.push(Number(metadata.timestamp) || 0);
      await cdp.send('Page.screencastFrameAck', { sessionId });
    } catch {}
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 85, maxWidth: 1280, maxHeight: 720, everyNthFrame: 1 });

  // 1. Homepage: hero, features, pricing, FAQ.
  await page.goto(URL, { waitUntil: 'load', timeout: 120000 });
  // Wait for the real homepage (the app checks the session first, which can be slow).
  const signupBtn = page.getByRole('button', { name: 'Sign up free' }).first();
  await signupBtn.waitFor({ state: 'visible', timeout: 60000 });
  await wait(3000);
  const height = await page.evaluate(() => document.body.scrollHeight);
  await slowScroll(page, height - 720);
  await wait(2000);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
  await wait(2500);

  // 2. Sign up.
  await signupBtn.click();
  await page.getByText('Create your account').waitFor({ timeout: 15000 });
  await wait(2000);
  await page.getByPlaceholder('First name').fill('Demo');
  await wait(600);
  await page.getByPlaceholder('you@example.com').fill(EMAIL);
  await wait(600);
  await page.getByPlaceholder('At least 8 characters').fill(PASSWORD);
  await wait(1500);
  await page.getByRole('button', { name: 'Create free account' }).click();

  // 3. Welcome modal (asks the user name), then the dashboard.
  await page.locator('.app').waitFor({ timeout: 30000 });
  const welcomeModal = page.locator('.modal.welcome');
  await welcomeModal.waitFor({ timeout: 25000 }).catch(() => {});
  if (await welcomeModal.count()) {
    await wait(2500);
    await page.getByPlaceholder('Your first name').fill('Demo');
    await wait(800);
    await page.getByRole('button', { name: 'Get started' }).click();
    await welcomeModal.waitFor({ state: 'detached', timeout: 15000 }).catch(() => {});
  }
  await wait(4000);

  // 3b. Close the "morning briefing" popup so it does not cover the video.
  await dismissPopups(page);
  await wait(1000);

  // 4. Add a goal from the dashboard.
  await page.getByRole('button', { name: 'New goal' }).first().click();
  await wait(1500);
  await page.getByPlaceholder('For example: Pray every morning').fill('Drink 8 glasses of water every day');
  await wait(1000);
  await page.getByRole('button', { name: 'Add goal' }).click();
  await wait(3000);

  // 4b. The morning briefing can appear again; close it.
  await dismissPopups(page);
  await wait(500);

  // 5. Goals page.
  await page.getByRole('button', { name: 'Goals', exact: true }).click();
  await wait(2000);
  await dismissPopups(page);
  await wait(2000);

   // 6. Chat: ask the AI one question.
 await page.getByRole('button', { name: 'Chat', exact: true }).click();
 await wait(1500);
 await dismissPopups(page);
 await wait(500);
 try {
 await page.getByRole('button', { name: 'What are my goals?' }).click({ timeout: 5000 });
 } catch {}
 // Wait for the AI reply to finish, then keep the answer on screen for a while.
 for (let i = 0; i < 8; i++) {
 await wait(3000);
 await dismissPopups(page);
 }

  // 7. Settings, then back to the dashboard to finish.
  await dismissPopups(page);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await wait(2000);
  await dismissPopups(page);
  await wait(2000);
  await page.getByRole('button', { name: 'Dashboard', exact: true }).click();
  await wait(2000);
  await dismissPopups(page);
  await wait(3000);

  await page.screenshot({ path: 'C:/Users/user/AppData/Local/Temp/aireminder-video/ok-end.png' }).catch(() => {});
  await cdp.send('Page.stopScreencast').catch(() => {});
  await wait(1500);
  await context.close();
  await browser.close();

  // Build the mp4: each frame gets its real display time, then fix at 10 fps.
  const frames = readdirSync(FRAME_DIR).filter((f) => f.endsWith('.jpg')).sort();
  if (frames.length < 5) throw new Error(`Only ${frames.length} frames captured.`);
  const list = [];
  for (let i = 0; i < frames.length; i++) {
    const t = timings[i] || 0;
    const next = timings[i + 1];
    const dur = next != null ? Math.max(0.04, Math.min(5, next - t)) : 0.5;
    list.push(`file '${frames[i]}'`, `duration ${dur.toFixed(3)}`);
  }
  list.push(`file '${frames[frames.length - 1]}'`);
  const listPath = `${FRAME_DIR}/list.txt`;
  writeFileSync(listPath, list.join('\n'));
  execFileSync('ffmpeg', ['-y', '-f', 'concat', '-safe', '0', '-i', listPath, '-vf', 'fps=10', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '23', OUT_MP4], { stdio: 'ignore' });
  console.log('VIDEO_DONE', frames.length, 'frames ->', OUT_MP4);
}

main().catch(async (e) => {
 console.error('FAILED:', e.message);
 try {
 if (pageRef) await pageRef.screenshot({ path: 'C:/Users/user/AppData/Local/Temp/aireminder-video/fail.png' });
 } catch {}
 process.exit(1);
});
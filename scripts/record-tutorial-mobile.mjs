// Records a phone-size (portrait) screen video of the AI Reminder app for a tutorial.
// Captures frames with Chrome's screencast (CDP), then ffmpeg builds a 1080x1920 mp4.
// Usage: node scripts/record-tutorial-mobile.mjs
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const URL = 'https://aireminder.synergysolutionsagency.workers.dev';
const FRAME_DIR = 'C:/Users/user/AppData/Local/Temp/aireminder-video-mobile/frames';
const OUT_MP4 = 'C:/Users/user/AppData/Local/Temp/aireminder-video-mobile/aireminder-tutorial-mobile.mp4';
mkdirSync(FRAME_DIR, { recursive: true });

const EMAIL = `tutorial.mob.${Date.now()}@example.com`; // unique per run
const PASSWORD = 'DemoVideo2026!';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// The morning briefing popup can appear. Close it with its X button.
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

// Open the app's hamburger menu and tap a tab.
async function openMenuAndTap(page, label) {
 await page.getByRole('button', { name: 'Open menu' }).click();
 await wait(1200);
 await page.locator('.menu-nav').getByRole('button', { name: label }).click();
 await wait(2000);
}

let pageRef = null;

async function main() {
 const browser = await chromium.launch({ channel: 'chrome' });
 // Phone portrait. 540x960 is exact 9:16, so it scales cleanly to 1080x1920.
 const context = await browser.newContext({
 viewport: { width: 540, height: 960 },
 deviceScaleFactor: 2,
 isMobile: true,
 hasTouch: true,
 });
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
 await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 85, maxWidth: 540, maxHeight: 960, everyNthFrame: 1 });

 // 1. Homepage on a phone: hero, then a scroll through the page.
 // On phones the header's "Sign up free" button is hidden; it lives in the hamburger menu.
 await page.goto(URL, { waitUntil: 'load', timeout: 120000 });
 const menuBtn = page.getByRole('button', { name: 'Open menu' }).first();
 await menuBtn.waitFor({ state: 'visible', timeout: 120000 });
 await wait(3000);

 // Show the site's phone menu (hamburger), then close it.
 await menuBtn.click();
 await wait(2500);
 await page.getByRole('button', { name: 'Close menu' }).click();
 await wait(1000);

 const height = await page.evaluate(() => document.body.scrollHeight);
 await slowScroll(page, height - 960);
 await wait(1500);
 await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
 await wait(2000);

 // 2. Sign up on the phone: use the hero's "Start your free trial" button (visible on phones).
 await page.getByRole('button', { name: 'Start your free trial' }).first().click({ timeout: 15000 });
 await page.getByText('Create your account').waitFor({ timeout: 15000 });
 await wait(2000);
 await page.getByPlaceholder('First name').fill('Demo');
 await wait(600);
 await page.getByPlaceholder('you@example.com').fill(EMAIL);
 await wait(600);
 await page.getByPlaceholder('At least 8 characters').fill(PASSWORD);
 await wait(1500);
 await page.getByRole('button', { name: 'Create free account' }).click();

 // 3. Welcome modal, then the phone dashboard.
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
 await dismissPopups(page);
 await wait(1000);

 // 4. Add a goal from the phone dashboard.
 await page.getByRole('button', { name: 'New goal' }).first().click();
 await wait(1500);
 await page.getByPlaceholder('For example: Pray every morning').fill('Walk 20 minutes every day');
 await wait(1000);
 await page.getByRole('button', { name: 'Add goal' }).click();
 await wait(3000);
 await dismissPopups(page);
 await wait(500);

 // 5. Hamburger menu: openMenuAndTap opens the menu, shows the tabs, goes to Goals.
 await openMenuAndTap(page, 'Goals');
 await wait(2500);
 await dismissPopups(page);
 await wait(1000);

 // 6. Hamburger menu again: go to Chat and ask one question.
 await openMenuAndTap(page, 'Chat');
 await dismissPopups(page);
 await wait(500);
 try {
 await page.getByRole('button', { name: 'What are my goals?' }).click({ timeout: 5000 });
 } catch {}
 // Wait for the AI reply to finish, then keep the answer on screen.
 for (let i = 0; i < 8; i++) {
 await wait(3000);
 await dismissPopups(page);
 }

 // 7. Hamburger menu: back to the Dashboard to finish.
 await openMenuAndTap(page, 'Dashboard');
 await dismissPopups(page);
 await wait(3000);

 await page.screenshot({ path: 'C:/Users/user/AppData/Local/Temp/aireminder-video-mobile/ok-end.png' }).catch(() => {});
 await cdp.send('Page.stopScreencast').catch(() => {});
 await wait(1500);
 await context.close();
 await browser.close();

 // Build the mp4: each frame gets its real display time, fixed at 10 fps,
 // then scaled to 1080x1920 (phone portrait, like the ad style).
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
 execFileSync('ffmpeg', ['-y', '-f', 'concat', '-safe', '0', '-i', listPath, '-vf', 'fps=10,scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '23', OUT_MP4], { stdio: 'ignore' });
 console.log('VIDEO_DONE', frames.length, 'frames ->', OUT_MP4);
}

main().catch(async (e) => {
 console.error('FAILED:', e.message);
 try {
 if (pageRef) await pageRef.screenshot({ path: 'C:/Users/user/AppData/Local/Temp/aireminder-video-mobile/fail.png' });
 } catch {}
 process.exit(1);
});

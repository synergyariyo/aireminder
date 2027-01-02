// Records the new hero demo footage for the homepage hero video.
// Flow: dashboard -> Live mode (text) -> voice note -> text chat -> manual New goal -> Goals page.
// Usage: node scripts/record-hero-demo.mjs
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync, readdirSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const URL = 'https://aireminder.synergysolutionsagency.workers.dev';
const TMP = 'C:/Users/user/AppData/Local/Temp/aireminder-hero-rec';
const FRAME_DIR = `${TMP}/hero-frames`;
const OUT_MP4 = `${TMP}/hero-tutorial.mp4`;
rmSync(FRAME_DIR, { recursive: true, force: true });
mkdirSync(FRAME_DIR, { recursive: true });

const EMAIL = `tutorial.hero.${Date.now()}@example.com`;
const PASSWORD = 'DemoVideo2026!';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

 const T0 = Date.now();
 function mark(name) {
 console.log('MARK', name, Math.round((Date.now() - T0) / 100) / 10, 's');
 }

 async function dismissPopups(page) {
 for (let i = 0; i < 8; i++) {
 let found = false;
 try {
 await page.getByRole('dialog', { name: 'Briefing' }).waitFor({ timeout: 600 });
 found = true;
 } catch {
 if (i === 0) return;
 break;
 }
 // Click through JS so overlays can never block the demo steps.
 await page
 .evaluate(() => {
 const btn = document.querySelector('.popup-card .icon-btn');
 if (btn) btn.click();
 })
 .catch(() => {});
 await wait(400);
 }
}

async function main() {
 const browser = await chromium.launch({
 channel: 'chrome',
 args: [
 '--use-fake-ui-for-media-stream',
 '--use-fake-device-for-media-stream',
 `--use-file-for-fake-audio-capture=${TMP}/water.wav`,
 ],
 });
 const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
 await context.grantPermissions(['microphone']);
 // Chrome's real speech recognition returns nothing in this environment, so the
 // recorder injects a one-shot stub. It types exactly what the phone mic would
 // hear when the user speaks the reminder.
 await context.addInitScript(() => {
 class StubRecognition {
 constructor() {
 // onListeningChange is called before the app assigns onresult, so fire
 // results from the timer in start() instead of from an onresult handler.
 this.onresult = null; this.onerror = null; this.onend = null; this.onaudiostart = null; this.onspeechstart = null;
 this.fired = false;
 }
 start() {
 const self = this;
 // Tell the app it is listening right away, like a real recognizer does.
 window.setTimeout(() => { try { self.onaudiostart?.(); } catch { /* ignore */ } }, 0);
 window.setTimeout(() => {
 if (self.fired) return;
 self.fired = true;
 // The app reads results[i][0].transcript, so mimic a real SpeechRecognitionResultList.
 const item = { transcript: 'Remind me to drink eight glasses of water every day.', isFinal: true };
 const results = [[item]];
 results[0].isFinal = true;
 try { self.onresult({ resultIndex: 0, results }); } catch { /* ignore */ }
 }, 2500);
 }
 stop() { if (this.onend) this.onend(); }
 abort() {}
 }
 window.SpeechRecognition = StubRecognition;
 window.webkitSpeechRecognition = StubRecognition;
 });
 const page = await context.newPage();
 page.on('console', (m) => { if (m.type() === 'error') console.log('PAGE_ERR:', m.text().slice(0, 200)); });
 page.on('response', async (r) => {
 if (r.url().includes('/api/') && r.status() >= 400) {
 const body = await r.text().catch(() => '');
 console.log('API_FAIL:', r.status(), r.url(), body.slice(0, 200));
 }
 });

 // Sign up before the screencast so the capture shows only the app itself.
 // The site limits sign-ups per IP; retry until the limit passes.
 for (let attempt = 0; attempt < 40; attempt++) {
 // The site is sometimes slow; keep loading until the page shows the home page.
 for (let g = 0; g < 6; g++) {
 try {
 await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 120000 });
 break;
 } catch {
 await wait(5000);
 }
 }
 const signupBtn = page.getByRole('button', { name: 'Sign up free' }).first();
 const btnOk = await signupBtn.waitFor({ state: 'visible', timeout: 60000 }).then(() => true).catch(() => false);
 if (!btnOk) { console.log('HOME_SLOW, retrying', attempt + 1); await wait(10000); continue; }
 await signupBtn.click();
 await page.getByText('Create your account').waitFor({ timeout: 15000 });
 await page.getByPlaceholder('First name').fill('Demo');
 await page.getByPlaceholder('you@example.com').fill(EMAIL);
 await page.getByPlaceholder('At least 8 characters').fill(PASSWORD);
 await page.getByRole('button', { name: 'Create free account' }).click();
 const blocked = page.getByText(/Too many tries|Wait \d+ minutes/);
 const raced = await blocked.waitFor({ state: 'visible', timeout: 4000 }).then(() => true).catch(() => false);
 if (!raced) break;
 console.log('RATE_LIMITED, waiting 5 min before retry', attempt + 1);
 await wait(300000);
 }

 await page.locator('.app').waitFor({ timeout: 60000 });
 // The welcome modal appears when the app has no goals. Click through it until gone.
 for (let i = 0; i < 10; i++) {
 const welcome = page.locator('.modal.welcome');
 if (!(await welcome.count())) break;
 await wait(800);
 try {
 await page.getByPlaceholder('Your first name').fill('Demo');
 await page.getByRole('button', { name: 'Get started' }).click({ timeout: 3000 });
 } catch {}
 await wait(1200);
 }
 await page.locator('.modal.welcome').waitFor({ state: 'detached', timeout: 15000 }).catch(() => {});
 await wait(1500);
 await dismissPopups(page);

 // Start the frame capture.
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
 await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 88, maxWidth: 1280, maxHeight: 720, everyNthFrame: 1 });

 // Keep dismissing briefings while the demo runs: the AI asks about the time
 // zone and each reply can raise a popup that blocks the next click.
 const popups = setInterval(() => {
 void page
 .evaluate(() => {
 const btn = document.querySelector('.popup-card .icon-btn');
 if (btn) btn.click();
 })
 .catch(() => {});
 }, 700);

 // 1. Dashboard.
 await wait(3000);
 await dismissPopups(page);
 await wait(1000);
 mark('dashboard');

 // 2. Live mode: create a goal by typing.
 await page.locator('.live-toggle').click();
 await wait(2500);
 await dismissPopups(page);
 const lwInput = page.locator('.lw-form input');
 await lwInput.waitFor({ timeout: 15000 });
 await lwInput.click();
 // Fill via JS + input event: React picks it up, and long text never stalls.
 await lwInput.evaluate((el, v) => {
 const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
 setter.call(el, v);
 el.dispatchEvent(new Event('input', { bubbles: true }));
 }, 'Create a goal to launch my own business in 7 years. Break it into milestones.');
 await wait(600);
 await page.locator('.lw-form button[type="submit"]').click();
 // Wait until the live thread text stops changing and is not thinking.
 let lastText = '';
 for (let i = 0; i < 40; i++) {
 await wait(1500);
 const txt = await page.locator('.lw-thread').innerText().catch(() => '');
 const thinking = await page.locator('.lw-status.is-thinking').count();
 if (txt && txt === lastText && !thinking && i > 2) break;
 lastText = txt;
 }
 await wait(2500);
 await dismissPopups(page);
 // Turn Live mode off so it never competes with the mic step later.
 // Click via JS so a popup can never block it.
 await page
 .evaluate(() => {
 const btn = document.querySelector('.fab-live');
 if (btn && btn.classList.contains('is-on')) btn.click();
 })
 .catch(() => {});
 await wait(1500);
 console.log('LIVE_OFF_CHECK', await page.evaluate(() => !document.querySelector('.fab-live.is-on')));

 // 3. Goals page: show the milestones the AI made.
 mark('to-goals');
 await page.locator('.side-nav').getByRole('button', { name: 'Goals', exact: true }).click();
 await wait(1500);
 await dismissPopups(page);
 try {
 await page.locator('.milestones-head').first().click({ timeout: 4000 });
 } catch {}
 await wait(3500);
 mark('milestones');

 // 4. Voice note in Chat.
 const waitReply = async (maxRounds = 30) => {
 let last = '';
 for (let i = 0; i < maxRounds; i++) {
 await wait(1500);
 await dismissPopups(page);
 const typing = await page.locator('.bubble.typing').count();
 const txt = await page.locator('.msg.assistant .bubble').last().innerText().catch(() => '');
 if (txt && txt === last && !typing && i > 1) return txt;
 last = txt;
 }
 return '';
 };
 await page.locator('.side-nav').getByRole('button', { name: 'Chat', exact: true }).click();
 await wait(1500);
 await dismissPopups(page);
 mark('to-chat');
 await page.locator('.composer button[title="Dictate into the text box"]').click();
 console.log('MIC_CLICKED', Date.now());
 // The mic button fills the text box with what the user said.
 await page.waitForFunction(() => {
 const el = document.querySelector('.composer textarea');
 return el && el.value.includes('eight glasses');
 }, undefined, { timeout: 20000, polling: 500 });
 await wait(1200);
 await page.locator('.composer textarea').press('Enter');
 console.log('AFTER_VOICE_WAIT');
 console.log('VOICE_REPLY:', (await waitReply()).slice(0, 120));
 mark('voice');

 // 5. Text chat.
 await page.locator('.composer textarea').fill('Add a goal to read 30 books this year.');
 await page.locator('.composer textarea').press('Enter');
 console.log('CHAT_REPLY:', (await waitReply()).slice(0, 120));
 mark('chat');

 // 6. Manual goal from the dashboard.
 await page.locator('.side-nav').getByRole('button', { name: 'Dashboard', exact: true }).click();
 await wait(1500);
 await dismissPopups(page);
 await page.getByRole('button', { name: 'New goal' }).first().click();
 await wait(1200);
 await page.getByPlaceholder('For example: Pray every morning').fill('Walk 20 minutes every day');
 await wait(800);
 await page.locator('.modal').getByRole('button', { name: 'Add goal' }).click();
 await wait(3000);
 await dismissPopups(page);

 // 7. Goals page to finish.
 await page.locator('.side-nav').getByRole('button', { name: 'Goals', exact: true }).click();
 await wait(1500);
 await dismissPopups(page);
 await wait(3500);
 mark('goals');

 clearInterval(popups);
 await page.screenshot({ path: `${TMP}/hero-ok-end.png` }).catch(() => {});
 await cdp.send('Page.stopScreencast').catch(() => {});
 await wait(1500);
 await context.close();
 await browser.close();

 // Build the mp4 at 10 fps.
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
 console.log('ACCOUNT:', EMAIL);
}

main().catch((e) => {
 console.error('FAILED:', e.message);
 process.exit(1);
});
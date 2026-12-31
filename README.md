# AI Reminder

Your personal AI agent for goals, daily planning and reminders. It is a web app, so it works on phones (Android, iPhone) and on laptops.

## Run it locally

```bash
npm install
npm run dev
```

Open http://127.0.0.1:5173

## What is inside

- **Dashboard**: today's focus list, progress ring, streak, weekly check-ins, 14-day activity chart, progress by goal.
- **Goals**: daily, weekly and one-time goals with categories, notes, archive and progress.
- **Chat**: talk to the agent. It can create goals, mark goals done, list goals and read your documents. Choose an AI endpoint in Settings.
- **Live mode**: a small floating widget with the logo. The agent listens, answers aloud, and sends a random check-in every 2 to 5 minutes. On Chrome and Edge (laptop) the button **Float over other apps** opens an always-on-top window that stays over other apps. Drag its edge to make it smaller or bigger. Live mode stays on until you press pause.
- **Documents**: upload notes and files. Text files are included in the agent's answers.
- **Settings**: AI endpoint (base URL, API key, model), voice, daily briefing time, notifications, backup export/import.

The AI connection uses any endpoint with the OpenAI chat format (`POST {base}/chat/completions`), for example brewkeg (`https://brewkeg.dev/v1`, key `bk_live_…`, model from `GET /v1/models`, for example `brewkeg-nano`, the cheapest paid model; `brewkeg-free` costs nothing but is slower; `auto` routes each request to a cheap or strong model), OpenAI, Groq, OpenRouter, Together, Ollama or LM Studio.
Without an API key, the app uses a small offline helper. It can still add goals, mark them done, list goals and show progress.

## Where data is stored

- Goals, check-ins, documents, chats and settings are saved in the browser (`localStorage`).
- When you sign in and save settings, your connection and data are saved in **Cloudflare KV** under your account. The same account works on every device. The browser never stores the API key.
- AI calls go through Cloudflare (`/api/ai`), so the key never goes to the browser and providers that block browser (CORS) requests still work.
- If Cloudflare storage is not set up, the app falls back to keeping the connection in this browser and says so.

## Build

```bash
npm run build
```

The output is in `dist/`.

## Deploy to Cloudflare (from GitHub)

This folder is a Cloudflare Worker with static assets (`wrangler.toml`, `worker/index.js`).

1. Push this folder to the GitHub repository `synergyariyo/aireminder`.
2. In Cloudflare, open **Workers & Pages → Create application → From Git repository** and select the repository.
   - Build command: `npm run build`
   - Deploy command: `npx wrangler deploy`
3. Create a KV namespace named `ai-reminder` (**Storage & databases → Workers KV → Create a KV namespace**) and put its ID in `wrangler.toml` under `[[kv_namespaces]]` with binding `REMINDER_KV`. (Or add the same binding in the Worker under **Settings → Bindings**.)
   - Save and deploy again (or push a commit).
4. The app is live at `https://aireminder.<your-subdomain>.workers.dev`.

The Worker serves the built app from `dist/` and handles `/api/settings` and `/api/ai` with the code in `functions/api/`.

The app has a web manifest and a service worker, so users can install it on the home screen ("Add to Home screen" / "Install app").

### Local test with Cloudflare Functions

```bash
npm run build
npx wrangler pages dev dist --kv REMINDER_KV --port 8788
```

Open http://127.0.0.1:8788. For `npm run dev` (Vite on 5173), the `/api` path is proxied to port 8788, so run this command in a second terminal.

## Password reset by email (Cloudflare Email Routing)

The Worker can send a password reset code with the Cloudflare `send_email` binding. A `workers.dev` address cannot send email, so this needs a custom domain in the Cloudflare account.

1. Add your domain to Cloudflare.
2. Open **Compute → Email Service → Email Routing → Onboard Domain** and choose your domain. Add and verify a destination address (for testing).
3. In the Worker, add a variable `EMAIL_FROM` with a sender on your domain, for example `noreply@yourdomain.com`.
4. Keep the `[[send_email]]` binding named `EMAIL` in `wrangler.toml` (or add it in the Worker under **Settings → Bindings**).
5. Deploy. On the Workers Free plan, Cloudflare sends only to verified destination addresses in your account. To send reset codes to every user, use the Workers Paid plan with a sending domain onboarded under **Email Service → Email Sending**.

When email sending is off or fails, the forgot-password request still goes to the admin in **Admin → Password reset requests**, and the admin can make a code.

## Known limits of this version

- Goals, chats and documents stay per browser. Only the AI connection is saved in Cloudflare. Sync of goals between phone and laptop needs more server storage.
- The always-on-top floating window works in Chrome and Edge on a laptop (Document Picture-in-Picture). Safari and Firefox do not have it yet; Live mode then stays as a small widget inside the AI Reminder page.
- On a phone, a web app cannot float over other apps. Live mode stays as a small widget inside the page, and alerts when you are in another app need notifications (or a native app wrapper). Alerts when the app is fully closed need a push service.
- The agent reads text from `.txt`, `.md`, `.csv`, `.json` and `.log` files. PDF and Word files are saved by name only.
- Voice input works best in Chrome, Edge and Safari (iOS 14.5+). It needs microphone permission and a secure page (localhost or https).

## December 2026 update: layout, testing and delivery

### What changed in this release

- **Rewards**: free premium is limited to 1 day (the "3 free premium days" perk is removed).
- **Promo codes**: on a free account, Settings has a promo code field. One code upgrades the account to Premium once, then the code stops working. Admins make codes in Admin → promo codes.
- **Identity opens Settings**: on both desktop and phone, clicking your picture, name or "Personal workspace" (in the sidebar or the phone menu) opens Settings.
- **30-day streak cash reward**: at a 30-day streak the Rewards page shows a ₦500 card. The **Claim ₦500 on WhatsApp** button opens WhatsApp with a ready message that asks for a screenshot of the account as proof. Number: 2349039464500.
- **Phone menu**: shorter and hugs its links. No white space below the last item (Admin for the admin account, Settings for everyone else). Admin shows only to the admin account.
- **Live mode**: uses the same layout as the Chat page. The logo is clickable: it stops the AI voice, then listens again.
- **AI coaching**: "Coach me now" on the dashboard opens the Chat page.
- **Onboarding tour**: new sign-ups get a pop-up tour of the main screens. It shows once per account; the flag is saved in Cloudflare.
- **Family sharing permissions**: family admins set view / add goals / mark done per member, and can remove a member.
- **Goal repeat options**: stacked vertically on all screens. No horizontal scrolling.
- **News page**: every release gets a short summary on the News page, with a temporary "New" badge.

### Background reliability (how it works now)

- A cron runs **every minute** on the Cloudflare Worker (`worker/wrangler.toml`). It sends reminders and check-ins even when the app is closed.
- Settings → **Notify me when the app is closed** turns on push. The browser subscription is saved, and the Worker sends web push via the service worker (`public/sw.js`).
- Offline mode: the app queues changes and syncs them when the internet returns.

### Layout rules to keep

- Live mode and Chat must keep the same layout (`page chat-page`, `chat-card`, `chat-scroll`, `composer`).
- Recurrence options use `.seg.seg-stack` (vertical). Do not add horizontal scrolling to goal forms.
- Phone menu panel has no `margin-top: auto`; links must stay compact and fill from the top.

### Testing checklist (run before every release)

1. `npx tsc --noEmit` and `npm run build` must pass.
2. Phone (Android Chrome and iPhone Safari) and desktop (Chrome):
   - Sign up → tour appears once; skip works; it does not come back.
   - Identity click opens Settings on both.
   - Promo code field: redeem upgrades to Premium; the same code fails a second time.
   - Streak card at 30 days opens WhatsApp with the ready message.
   - Phone menu: compact, no white space, Admin hidden for non-admins.
   - Live mode looks like Chat; tapping the logo stops the voice.
   - Goal form: all repeat options fit the screen, vertical, no sideways scroll.
   - Family sharing: set permissions as owner; member sees limited rights.
   - Close the app → reminder still arrives (cron + push).

### Delivery

- Push to GitHub `main`. GitHub auto-deploys to Cloudflare Pages (app) and the Worker (cron + push). No manual `wrangler` deploy.
- Live URL: `https://aireminder.synergysolutionsagency.workers.dev`

## Android app (December 2026)

The `android/` folder holds an Android app wrapper for the web app. It uses Capacitor. The app loads the live site (`https://aireminder.synergysolutionsagency.workers.dev`), so login, data and API are the same as the website. Website updates show up in the app at once.

### What the app adds

- **Background Live mode**: a foreground service (`LiveModeService.java`) shows a "Live mode is on" notice, holds a wake lock, and tells Android the app uses the microphone. The mic and the AI voice keep running when the user switches to another app. Pause Live mode with the square button to stop the service.
- **Phone voice**: Android WebView has no browser speech API. The app uses the phone's own speech service for listening and the phone's own text-to-speech engine for the AI voice. The bridge is in `src/lib/speech.ts` and `src/lib/native.ts`.
- **Bridge**: `LiveModePlugin.java` is the bridge the web app calls to start and stop the background service.

### Files

- `capacitor.config.ts`: app ID `com.synergysolutions.aireminder`, app name "AI Reminder", live site URL.
- `android/app/src/main/AndroidManifest.xml`: mic, foreground service and wake lock permissions; the service.
- `android/app/src/main/java/com/synergysolutions/aireminder/`: `MainActivity`, `LiveModePlugin`, `LiveModeService`.
- `assets/`: source images for the app icon and splash screen, made from `public/icon.png` (`icon-only.png`, `icon-foreground.png`, `icon-background.png`, `splash.png`, `splash-dark.png`).

### App icon and splash screen

The launcher icon, round icon, adaptive icon layers and all splash images come from the AI Reminder logo in `public/icon.png`. They were made with `@capacitor/assets`. To make them again after a logo change:

1. Make the `assets/` images again from the logo (1024 x 1024 for icons, 2732 x 2732 for splash, logo centered).
2. Run `npx @capacitor/assets generate --android`. The white background is the logo corner color.
3. Run `npm run android:sync`.

### Direct APK download (no Play Store)

The GitHub workflow `.github/workflows/android-apk.yml` builds a debug APK in the cloud on each push to `main` (when Android files change) and on manual run. Download it from the run page (Artifacts, `ai-reminder-debug-apk`) or from the rolling release link:

`https://github.com/synergyariyo/aireminder/releases/download/apk-latest/app-debug.apk`

On the phone, open the APK and allow "Install unknown apps" when Android asks. Then tap Install. A debug APK is for testing. For public release, use a signed build.

### Build and test

1. Install Android Studio (it includes the Java JDK and Android SDK).
2. Run `npm install`, then `npm run android:sync` (builds the web app and syncs plugins).
3. Run `npm run android:open` to open the project in Android Studio.
4. Connect a phone with USB debugging, or start an emulator, and press **Run**.
5. Open Live mode, then press Home. The notice "Live mode is on" must stay in the notification bar, and the mic must keep listening.

### Publish to Google Play

1. In Android Studio: **Build → Generate Signed App Bundle / APK → Android App Bundle**. Create a keystore file (`.jks`). Keep the keystore and its passwords safe; never commit them (`android/.gitignore` ignores `*.jks` and `*.keystore`).
2. Create a Google Play Console account (one-time fee) and a new app.
3. Fill the store listing: name, short and full description, app icon, phone screenshots, feature graphic.
4. Complete the policy forms: **Data safety** (account details, audio/voice), **Content rating**, **Target audience**, and **Foreground service permissions** (say the microphone service keeps Live mode running while the user is in another app).
5. Add a privacy policy link. It must state that the app uses the microphone and sends voice to the AI service.
6. Upload the `.aab` to **Internal testing** first and test it on a real phone.
7. New personal developer accounts must run a **closed test** before production. Upload to Production when the test passes and Google approves.

To share without Google Play: build a signed APK (**Build → Generate Signed App Bundle / APK → APK**) and send the file to users. They must allow install from unknown sources.

### Live mode update (December 2026, second pass)

- Live mode is now a floating panel. Drag it by its head to move it anywhere on screen.
- Live mode no longer takes over the screen. It stays open while you browse Goals, Chat, Settings and other pages.
- Live mode works like a background audio service: a silent keep-alive tone and a Media Session keep the tab alive when you switch to another app. The AI voice keeps playing. Phones may still pause the microphone in the background; listening restarts when you come back.
- Pause with the square button in the panel head, or with the Live button in the menu.

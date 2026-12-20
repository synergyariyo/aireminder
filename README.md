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
- When you press **Save connection** in Settings, the AI connection (base URL, API key, model, voice) is saved in **Cloudflare KV** through the Pages Functions in `functions/`. The browser then keeps only a short **sync code** and never stores the API key. Paste the same sync code on your phone or laptop ("Load connection") to use the same AI connection there.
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

## Known limits of this version

- Goals, chats and documents stay per browser. Only the AI connection is saved in Cloudflare. Sync of goals between phone and laptop needs more server storage.
- The always-on-top floating window works in Chrome and Edge on a laptop (Document Picture-in-Picture). Safari and Firefox do not have it yet; Live mode then stays as a small widget inside the AI Reminder page.
- On a phone, a web app cannot float over other apps. Live mode stays as a small widget inside the page, and alerts when you are in another app need notifications (or a native app wrapper). Alerts when the app is fully closed need a push service.
- The agent reads text from `.txt`, `.md`, `.csv`, `.json` and `.log` files. PDF and Word files are saved by name only.
- Voice input works best in Chrome, Edge and Safari (iOS 14.5+). It needs microphone permission and a secure page (localhost or https).

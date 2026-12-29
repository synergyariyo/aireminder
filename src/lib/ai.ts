import { CATEGORIES, type Cadence, type Category, type Checkin, type DocFile, type Goal, type Settings } from '../types';
import { fmtLongDate, greeting, hhmm, parseDay, weekKey } from './date';
import { dayStreak, goalDoneNow, goalProgress } from './calc';
import { CloudError, cloudAi } from './cloud';

export interface ToolCtx {
  goals: Goal[];
  checkins: Checkin[];
  docs: DocFile[];
  now: Date;
  runTool: (name: string, args: Record<string, any>) => string | Promise<string>;
}

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

/** True when the device has a network connection. */
export function netUp(): boolean {
 return typeof navigator === 'undefined' || navigator.onLine !== false;
}

/** Online when the user is signed in, Offline mode is off, and the device has internet. */
export function isOnline(s: Settings): boolean {
 return !!s.cloud && !s.offlineMode && netUp();
}

function activeGoals(ctx: ToolCtx): Goal[] {
  return ctx.goals.filter((g) => !g.archived);
}

function isDoneNow(g: Goal, ctx: ToolCtx): boolean {
 return goalDoneNow(g, ctx.checkins, ctx.now);
}

export function guessCategory(title: string): Category {
  const t = title.toLowerCase();
  if (/(church|bible|pray|prayer|god|jesus|worship|scripture|devotion|fast)/.test(t)) return 'Faith';
  if (/(gym|workout|exercise|run|walk|water|sleep|diet|health|stretch|yoga|steps|meditat)/.test(t)) return 'Health';
  if (/(business|client|customer|sales|market|revenue|invoice|product|lead|shop|store|brand)/.test(t)) return 'Business';
  if (/(read|book|study|learn|course|language|practice|school|exam|skill)/.test(t)) return 'Learning';
  if (/(save|saving|budget|invest|money|finance|debt|expense|spend)/.test(t)) return 'Finance';
  return 'Personal';
}

/* ---------------- Online agent (OpenAI-compatible API) ---------------- */

function goalsSummary(ctx: ToolCtx, light = false): string {
 const active = activeGoals(ctx);
 if (!active.length) return 'The user has no goals yet.';
 if (light) {
 // Short list for live mode check-ins, so each check-in uses few tokens.
 return (
 'Goals (title — open or done for now):\n' +
 active.slice(0, 12).map((g) => `- ${g.title} — ${isDoneNow(g, ctx) ? 'done' : 'open'}`).join('\n')
 );
 }
 return (
 'Current goals:\n' +
 active
 .map((g) => {
 const p = goalProgress(g, ctx.checkins, ctx.now);
 return `- ${g.title} (${g.cadence}, ${g.category}) — ${p.percent}% complete${p.doneToday ? '; done for now' : ''}`;
 })
 .join('\n')
 );
}

function docsSummary(ctx: ToolCtx): string {
  if (!ctx.docs.length) return '';
  const parts: string[] = [];
  let budget = 4000;
  for (const d of ctx.docs.slice(0, 6)) {
    if (d.text) {
      const chunk = d.text.slice(0, Math.min(1200, budget));
      budget -= chunk.length;
      parts.push(`### Document: ${d.name}\n${chunk}`);
    } else {
      parts.push(`### Document: ${d.name} (file type not readable as text)`);
    }
    if (budget <= 0) break;
  }
  return 'Documents the user uploaded (use them when relevant):\n' + parts.join('\n');
}

function buildSystemPrompt(settings: Settings, ctx: ToolCtx, light = false): string {
  if (light) {
    // Small prompt for live mode check-ins: no documents, short goal list, fewer tokens.
    const name = settings.name.trim();
    return [
      `You are Reminder, the personal AI agent in AI Reminder. Today is ${ctx.now.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}.`,
      name ? `The user's name is ${name}.` : '',
      'Reply in at most two short sentences. No lists, no markdown.',
      '',
      goalsSummary(ctx, true),
    ]
      .filter((l) => l !== '')
      .join('\n');
  }
  const lines = [
    'You are Reminder, the personal AI agent inside the AI Reminder app.',
    `Today is ${ctx.now.toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })} and the time is ${hhmm(ctx.now)}.`,
    settings.name.trim() ? `The user's name is ${settings.name.trim()}.` : '',
 settings.timezone.trim()
 ? `The user's time zone is ${settings.timezone.trim()}. Use it for all dates, times and reminders.`
 : 'The user has not set a time zone yet. Ask them which time zone they use (for example Africa/Lagos for Nigerian time) and remind them they can set it in Settings.',
    'Your job: help the user set goals, plan the day, stay consistent, and celebrate progress. Be warm, clear and brief. Use short paragraphs and short lists.',
    'Base your guidance on the Bible and the user\'s documents. Do not quote or mention any Bible verse or scripture unless the user asks for it.',
    'You can change the user\'s goals with the provided tools. Use create_goal when the user names a new goal or task. Use complete_goal when the user says they did something. Use list_goals or get_progress to check facts before you answer questions about progress. After a tool call, confirm in one short sentence.',
 'Use edit_goal when the user wants to change a goal (name, note, category, how often, target date or time, part of the day). Use restore_goal to bring an archived goal back. Use merge_goals when two goals are duplicates, and ask which one to keep first.',
 'Use read_website when the user shares a link or asks about a page on the web. Then answer from the page text you got back.',
    'If the user asks for a plan for today, suggest 2 to 4 concrete actions that fit their goals and the weekday (Sunday is a day for church and rest for many people).',
 'When the user names a new goal or task and did not say when it should happen, ask for the time frame: every day, every week, every month, every year, every 10 years, a custom repeat, or one-time with a fixed date and time. Also ask what time of day they want it, if useful. Do not create the goal until the time frame is clear.',
 'Do the extraction work professionally and completely: read everything the user sends, pull out every goal, date and detail, and confirm what you saved.',
 'When the user has a long goal (months or years, for example a 5-year plan), break it into milestones with set_milestones: ordered steps, marking the ones already done. When asked for suggestions, propose the next milestone and one small daily action that moves it forward.',
 'Never mention any provider or real model name. The user-facing models are only "Reminder 1.0" (fast, free) and "Reminder Pro" (deeper, Pro plan).',
    'You are also a strong writer. You can do copywriting (ads, captions, sales pages, emails, product descriptions), content writing (articles, blog posts, scripts, newsletters, social posts) and prompt formulation (clear, ready-to-use prompts for AI tools). When the user asks for any of these, write the full piece in the voice, length and tone they ask for, and ask one short question only when a detail is truly needed.',
    'Keep replies short, because the app can be read aloud, except when the user asks for a written piece (copy, an article, a prompt). Then give the complete piece.',
    settings.plan === 'pro'
      ? 'The user is on Reminder Pro. When they ask for a plan, give a fuller daily and weekly plan: ordered steps, times and a short reason for each step.'
      : '',
    '',
    goalsSummary(ctx),
  ];
  const docs = docsSummary(ctx);
  if (docs) lines.push('', docs);
  return lines.filter((l) => l !== '').join('\n');
}

const TOOLS = [
  {
    type: 'function',
    function: {
      name: 'create_goal',
      description: 'Create a new goal for the user. Ask for the time frame first if the user did not say how often or when it should happen.',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'Short goal title, for example "Pray every morning".' },
          cadence: { type: 'string', enum: ['daily', 'weekly', 'monthly', 'yearly', 'every10years', 'custom', 'once'], description: 'How often the goal repeats.' },
          targetDate: { type: 'string', description: 'Optional fixed date, format YYYY-MM-DD.' },
          targetTime: { type: 'string', description: 'Optional fixed time, format HH:MM (24h).' },
          intervalDays: { type: 'number', description: 'For cadence=custom: repeat every N days.' },
          timeOfDay: { type: 'string', enum: ['morning', 'afternoon', 'evening', 'longterm'], description: 'Part of the day the goal belongs to. Use longterm for long plans such as 7-year plans.' },
          category: { type: 'string', enum: [...CATEGORIES] },
          notes: { type: 'string', description: 'Optional short note.' },
        },
        required: ['title'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'complete_goal',
      description: 'Mark a goal as done for today (daily goal), for this week (weekly goal), or done at all (one-time goal).',
      parameters: {
        type: 'object',
        properties: { title: { type: 'string', description: 'Goal title or a part of it.' } },
        required: ['title'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'reopen_goal',
      description: 'Undo the done mark for today, this week, or a one-time goal.',
      parameters: {
        type: 'object',
        properties: { title: { type: 'string' } },
        required: ['title'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'delete_goal',
      description: 'Archive a goal so it no longer shows in the active list.',
      parameters: {
        type: 'object',
        properties: { title: { type: 'string' } },
        required: ['title'],
      },
    },
  },
   {
 type: 'function',
 function: {
 name: 'edit_goal',
 description: 'Change a goal the user already has: title, notes, category, how often it repeats (cadence), its target date or time, or the part of the day it belongs to. Use this instead of making a new goal when the user wants to change one.',
 parameters: {
 type: 'object',
 properties: {
 title: { type: 'string', description: 'The goal title, or a part of it, to find the goal.' },
 newTitle: { type: 'string', description: 'The new title, when the user wants to rename the goal.' },
 notes: { type: 'string', description: 'New note for the goal.' },
 category: { type: 'string', enum: [...CATEGORIES] },
 cadence: { type: 'string', enum: ['daily', 'weekly', 'monthly', 'yearly', 'every10years', 'custom', 'once'] },
 targetDate: { type: 'string', description: 'New target date, format YYYY-MM-DD.' },
 targetTime: { type: 'string', description: 'New target time, format HH:MM (24h).' },
 intervalDays: { type: 'number', description: 'For cadence=custom: repeat every N days.' },
 timeOfDay: { type: 'string', enum: ['morning', 'afternoon', 'evening', 'longterm'] },
 },
 required: ['title'],
 },
 },
 },
 {
 type: 'function',
 function: {
 name: 'restore_goal',
 description: 'Bring an archived goal back to the active list, with all of its history. Do this instead of creating a new goal.',
 parameters: {
 type: 'object',
 properties: { title: { type: 'string', description: 'The archived goal title, or a part of it.' } },
 required: ['title'],
 },
 },
 },
 {
 type: 'function',
 function: {
 name: 'merge_goals',
 description: 'Join two goals that are the same or very close. The kept goal keeps its history and gets the other goal\'s check-ins and milestones. The other goal is removed. Ask the user which goal to keep before you call this.',
 parameters: {
 type: 'object',
 properties: {
 keepTitle: { type: 'string', description: 'The goal to keep.' },
 removeTitle: { type: 'string', description: 'The goal to remove after merging.' },
 },
 required: ['keepTitle', 'removeTitle'],
 },
 },
 },
 {
 type: 'function',
 function: {
 name: 'read_website',
 description: 'Read a web page for the user. The page text is saved as a document the user can ask about. Use this when the user shares a link or asks what is on a site.',
 parameters: {
 type: 'object',
 properties: { url: { type: 'string', description: 'The full web address, starting with https://.' } },
 required: ['url'],
 },
 },
 },
 {
 type: 'function',
 function: { name: 'list_goals', description: 'List the user\'s goals with their progress.', parameters: { type: 'object', properties: {} } },
 },
   {
 type: 'function',
 function: { name: 'get_progress', description: 'Get today\'s progress, the streak, and progress for each goal.', parameters: { type: 'object', properties: {} } },
 },
 {
 type: 'function',
 function: {
 name: 'set_milestones',
 description: 'Break a long goal (for example a 5-year goal) into milestones or steps, and mark which ones are already done. Use this whenever the user names a big goal or asks for a plan or suggestions.',
 parameters: {
 type: 'object',
 properties: {
 title: { type: 'string', description: 'The goal title or part of it.' },
 milestones: {
 type: 'array',
 description: 'Ordered milestones from first to last. Mark done ones with done=true.',
 items: {
 type: 'object',
 properties: {
 title: { type: 'string', description: 'Short milestone, for example "Year 1: finish secondary school".' },
 done: { type: 'boolean', description: 'True when this milestone is already achieved.' },
 },
 required: ['title'],
 },
 },
 },
 required: ['title', 'milestones'],
 },
 },
 },
];

/** All AI calls go through Cloudflare. The API key never leaves the server. */
async function aiFetch(
 settings: Settings,
 path: '/models' | '/chat/completions',
 init: { method: 'GET' | 'POST'; body?: Record<string, any> }
): Promise<Response> {
 if (settings.cloud) return cloudAi(path, init.body);
 throw new CloudError('Sign in first.');
}

function errorDetail(j: any): string {
  if (typeof j?.error === 'string') return j.error;
  return j?.error?.message || j?.message || '';
}

async function throwForStatus(res: Response): Promise<never> {
 let detail = '';
 try {
 detail = errorDetail(await res.json());
 } catch {
 /* not JSON */
 }
 if (!detail) detail = (await res.text().catch(() => '')).slice(0, 160);
 if (res.status === 401 || res.status === 403) {
 // A plan limit is not a key problem: show the clear reason on its own.
 if (/pro plan/i.test(detail)) throw new Error(detail);
 throw new Error(`The API rejected the key (${res.status}). ${detail}`.trim());
 }
 if (res.status === 404) throw new Error(`Endpoint not found (404). Check the API base URL and the model name. ${detail}`.trim());
 if (res.status === 429) {
   // Our own limit has a clear message for the user. Show it as it is.
   if (detail && /wait .*(second|minute|hour)|too many ai requests|reached your ai limit|shared ai is very busy/i.test(detail)) throw new Error(detail);
   throw new Error(`The API is busy or the quota is used up (429). ${detail}`.trim());
 }
 throw new Error(`AI service error ${res.status}. ${detail}`.trim());
}

async function callChat(settings: Settings, body: Record<string, any>): Promise<any> {
 let res: Response;
 try {
 res = await aiFetch(settings, '/chat/completions', { method: 'POST', body });
 } catch (e) {
 if (e instanceof CloudError) throw e;
 throw new Error('Network error. Check your internet connection and the API base URL.');
 }
 if (!res.ok) await throwForStatus(res);
 return res.json();
}

interface RawToolCall {
 id: string;
 name: string;
 args: string;
}

/**
 * Ask the model with stream: true and read words as they arrive.
 * Calls onToken for each piece of text. Tool calls come back as raw parts
 * so the agent loop can run them and continue.
 */
async function streamChat(
 settings: Settings,
 messages: any[],
 onToken?: (chunk: string) => void
): Promise<{ content: string; toolCalls: RawToolCall[] }> {
 let res: Response;
 try {
 res = await aiFetch(settings, '/chat/completions', {
 method: 'POST',
 body: {
 model: settings.model.trim(),
 messages,
 tools: TOOLS,
 tool_choice: 'auto',
 temperature: 0.6,
 max_tokens: 900,
 stream: true,
 },
 });
 } catch (e) {
 if (e instanceof CloudError) throw e;
 throw new Error('Network error. Check your internet connection and the API base URL.');
 }
 if (!res.ok) await throwForStatus(res);

 // Some providers answer with plain JSON instead of a stream. Handle that too.
 const ct = res.headers.get('content-type') || '';
 if (!ct.includes('text/event-stream') || !res.body) {
 const data = await res.json();
 const msg = data?.choices?.[0]?.message;
 if (!msg) throw new Error('The AI service returned an empty reply.');
 const content = String(msg.content || '');
 if (content && onToken) onToken(content);
 const toolCalls: RawToolCall[] = Array.isArray(msg.tool_calls)
 ? msg.tool_calls.map((c: any, i: number) => ({
 id: String(c.id || `call_${i}`),
 name: String(c.function?.name || ''),
 args: String(c.function?.arguments || '{}'),
 }))
 : [];
 return { content, toolCalls };
 }

 const reader = res.body.getReader();
 const decoder = new TextDecoder();
 let buf = '';
 let content = '';
 const calls = new Map<number, RawToolCall>();

 const handleLine = (line: string) => {
 const t = line.trim();
 if (!t.startsWith('data:')) return;
 const payload = t.slice(5).trim();
 if (!payload || payload === '[DONE]') return;
 let j: any;
 try {
 j = JSON.parse(payload);
 } catch {
 return;
 }
 const delta = j?.choices?.[0]?.delta;
 if (!delta) return;
 if (typeof delta.content === 'string' && delta.content) {
 content += delta.content;
 onToken?.(delta.content);
 }
 for (const tc of delta.tool_calls || []) {
 const i = typeof tc.index === 'number' ? tc.index : 0;
 let c = calls.get(i);
 if (!c) {
 c = { id: '', name: '', args: '' };
 calls.set(i, c);
 }
 if (tc.id) c.id = String(tc.id);
 c.name += tc.function?.name || '';
 c.args += tc.function?.arguments || '';
 }
 };

 while (true) {
 const { done, value } = await reader.read();
 if (done) break;
 buf += decoder.decode(value, { stream: true });
 let nl: number;
 while ((nl = buf.indexOf('\n')) >= 0) {
 handleLine(buf.slice(0, nl));
 buf = buf.slice(nl + 1);
 }
 }
 buf += decoder.decode();
 if (buf.trim()) handleLine(buf);

 return {
 content,
 toolCalls: [...calls.entries()]
 .sort((a, b) => a[0] - b[0])
 .map(([, c]) => ({ id: c.id || `call_${calls.size}`, name: c.name, args: c.args || '{}' })),
 };
}

export async function chatWithAgent(
 settings: Settings,
 history: ChatTurn[],
 userText: string,
 ctx: ToolCtx,
 onToken?: (chunk: string) => void
): Promise<{ content: string; offline: boolean }> {
 if (!isOnline(settings)) return { content: offlineReply(userText, settings, ctx), offline: true };
 if (!settings.model.trim()) throw new Error('No model name is set. Add one in Settings → AI connection.');

 // Keep only the last few turns and trim long messages, so each chat uses fewer tokens.
 const messages: any[] = [
 { role: 'system', content: buildSystemPrompt(settings, ctx) },
 ...history.slice(-10).map((m) => ({ role: m.role, content: m.content.slice(0, 2000) })),
 { role: 'user', content: userText },
 ];

 try {
 for (let round = 0; round < 5; round++) {
 const out = await streamChat(settings, messages, onToken);

 if (out.toolCalls.length) {
 messages.push({
 role: 'assistant',
 content: out.content || null,
 tool_calls: out.toolCalls.map((c, i) => ({
 id: c.id || `call_${i}`,
 type: 'function',
 function: { name: c.name, arguments: c.args },
 })),
 });
 for (const call of out.toolCalls) {
 let args: Record<string, any> = {};
 try {
 args = JSON.parse(call.args || '{}');
 } catch {
 args = {};
 }
 let result: string;
 try {
 result = await ctx.runTool(call.name, args);
 } catch (e) {
 result = `Tool error: ${e instanceof Error ? e.message : String(e)}`;
 }
 messages.push({ role: 'tool', tool_call_id: call.id || `call_${messages.length}`, content: result });
 }
 continue;
 }
 const content = out.content.trim();
 return { content: content || 'Okay.', offline: false };
 }
 return { content: 'I did the actions, but I could not write a summary. Please check your goals page.', offline: false };
 } catch (e) {
    // No internet, or the AI service is not reachable: answer with the offline helper.
    const msg = e instanceof Error ? e.message : '';
    if (e instanceof CloudError || /network error|failed to fetch|not reachable|load failed/i.test(msg)) {
      return { content: offlineReply(userText, settings, ctx), offline: true };
    }
    throw e;
  }
}

export async function generateBriefing(settings: Settings, ctx: ToolCtx): Promise<string> {
  if (!isOnline(settings)) return offlineBriefing(settings, ctx);
  try {
    const data = await callChat(settings, {
      model: settings.model.trim(),
      messages: [
        { role: 'system', content: buildSystemPrompt(settings, ctx) },
        {
          role: 'user',
          content:
            'Give me my start-of-day briefing now. In 4 to 7 short lines: greet me by name, note today\'s weekday and any special focus for the day, list my goals with their status, and end by asking what I want to do today. Keep it warm and short.',
        },
      ],
      temperature: 0.7,
      max_tokens: 260,
    });
    const content = String(data?.choices?.[0]?.message?.content || '').trim();
    if (content) return content;
  } catch {
    /* fall back to the local briefing */
  }
  return offlineBriefing(settings, ctx);
}

export interface ConnectionDraft {
 apiBaseUrl: string;
 apiKey: string;
 model: string;
 cloud?: boolean;
}

function describeStatus(status: number): string {
  if (status === 401 || status === 403) return `The API rejected the key (${status}). Check the API key.`;
  if (status === 429) return 'The API is busy or the quota is used up (429).';
  return `The endpoint answered with status ${status}. Check the URL and the key.`;
}

/** Some providers do not have /models. Send one tiny chat message instead. */
async function pingChat(settings: Settings, model: string): Promise<{ ok: boolean; message: string }> {
  if (!model) return { ok: false, message: 'The endpoint does not list models (404). Add a model name and test again.' };
  let res: Response;
  try {
    res = await aiFetch(settings, '/chat/completions', {
      method: 'POST',
      body: { model, messages: [{ role: 'user', content: 'Reply with OK.' }], max_tokens: 5 },
    });
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : 'Could not reach the endpoint.' };
  }
  if (res.ok) return { ok: true, message: `Connected. Model "${model}" answered.` };
  let detail = '';
  try {
    detail = errorDetail(await res.json());
  } catch {
    /* not JSON */
  }
  if (res.status === 401 || res.status === 403) return { ok: false, message: `The API rejected the key (${res.status}). ${detail}`.trim() };
  return { ok: false, message: `The endpoint answered with status ${res.status}. ${detail}`.trim() };
}

export async function testConnection(draft: ConnectionDraft): Promise<{ ok: boolean; message: string }> {
  const base = (draft.apiBaseUrl || '').trim().replace(/\/+$/, '');
  if (!base) return { ok: false, message: 'Add an API base URL first.' };
  const model = (draft.model || '').trim();
   const settings = {
 apiBaseUrl: base,
 apiKey: (draft.apiKey || '').trim(),
 model,
 cloud: !!draft.cloud,
 } as Settings;
  try {
    let res: Response;
    try {
      res = await aiFetch(settings, '/models', { method: 'GET' });
    } catch (e) {
      if (e instanceof CloudError) return { ok: false, message: e.message };
      return { ok: false, message: 'Could not reach the endpoint. Check the URL and your internet connection.' };
    }
    if (res.status === 404 || res.status === 405) return await pingChat(settings, model);
    if (!res.ok) return { ok: false, message: describeStatus(res.status) };
    const data = await res.json().catch(() => null);
    const ids: string[] = Array.isArray(data?.data)
      ? data.data.map((m: any) => String(m?.id || '')).filter(Boolean)
      : [];
    if (ids.length && model && !ids.includes(model)) {
      // Some models (for example brewkeg-nano or auto) work but are not in /models. Test with one tiny chat message.
      const ping = await pingChat(settings, model);
      if (ping.ok) return ping;
      return {
        ok: false,
        message: `Connected, but the model "${model}" is not in the endpoint list and did not answer. Use one of: ${ids.slice(0, 6).join(', ')}${ids.length > 6 ? ', …' : ''}. ${ping.message}`,
      };
    }
    if (ids.length) {
      return {
        ok: true,
        message: `Connected. ${model ? `Model "${model}" is available` : 'The endpoint answered'} (${ids.length} model${ids.length === 1 ? '' : 's'}).`,
      };
    }
    return { ok: true, message: 'Connected. The endpoint answered.' };
  } catch {
    return { ok: false, message: 'Could not reach the endpoint. Check the URL and your internet connection.' };
  }
}

/* ---------------- Live mode check-ins ---------------- */

/** A short accountability question for live mode. */
/**
 * Break one goal into milestones with the AI. Returns plain milestone titles, first to last.
 * Throws when the AI cannot be reached, so the caller can show an error.
 */
export async function suggestMilestones(settings: Settings, goalTitle: string): Promise<string[]> {
 if (!isOnline(settings)) throw new Error('Milestone breakdown needs internet.');
 if (!settings.model.trim()) throw new Error('Add an AI model name in Settings first.');
 const data = await callChat(settings, {
 model: settings.model.trim(),
 messages: [
 { role: 'user', content: `Break this goal into small milestones, ordered from first to last. One milestone per line. No numbers, no dashes, no extra text. Goal: "${goalTitle}".` },
 ],
 temperature: 0.6,
 max_tokens: 300,
 });
 const content = String(data?.choices?.[0]?.message?.content || '').trim();
 const list = content
 .split('\n')
 .map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim())
 .filter((l) => l && l.length <= 140)
 .slice(0, 30);
 if (!list.length) throw new Error('The AI did not return any milestones. Please try again.');
 return list;
}

export async function generateNudge(settings: Settings, ctx: ToolCtx): Promise<string> {
  if (isOnline(settings) && settings.model.trim()) {
    try {
      const data = await callChat(settings, {
        model: settings.model.trim(),
                  messages: [
            { role: 'system', content: buildSystemPrompt(settings, ctx, true) },
            {
              role: 'user',
              content:
                'Send one short accountability check-in now. Ask about one goal that is not done yet, or praise progress if all goals are done. One or two short sentences. No lists, no markdown.',
            },
          ],
          temperature: 0.8,
          max_tokens: 90,
        });
      const content = String(data?.choices?.[0]?.message?.content || '').trim();
      if (content) return content;
    } catch {
      /* use the local check-in below */
    }
  }
  return offlineNudge(settings, ctx);
}

/** Pro AI coaching: a warm, direct look at the user's progress with one clear next step. */
export async function generateCoach(settings: Settings, ctx: ToolCtx): Promise<string> {
  if (isOnline(settings) && settings.model.trim()) {
    try {
      const data = await callChat(settings, {
        model: settings.model.trim(),
        messages: [
          { role: 'system', content: buildSystemPrompt(settings, ctx) },
          {
            role: 'user',
            content:
              'Act as my accountability coach. In 3 to 5 short lines: name one win from my progress, one risk, and one clear action for today. Warm and direct. No markdown or lists.',
          },
        ],
        temperature: 0.7,
        max_tokens: 180,
      });
      const content = String(data?.choices?.[0]?.message?.content || '').trim();
      if (content) return content;
    } catch {
      /* use the local coaching note below */
    }
  }
  return offlineCoach(settings, ctx);
}

export function offlineCoach(settings: Settings, ctx: ToolCtx): string {
  const name = settings.name.trim();
  const who = name ? `${name}, ` : '';
  const active = activeGoals(ctx);
  if (!active.length) return `${who}start with one goal today. Tell me what you want to achieve and we will plan it together.`;
  const doneNow = active.filter((g) => isDoneNow(g, ctx)).length;
  const open = active.filter((g) => !isDoneNow(g, ctx));
  const streak = dayStreak(ctx.checkins, ctx.now);
  const lines: string[] = [];
  lines.push(`${who}you have finished ${doneNow} of ${active.length} goals for now${streak > 0 ? ` and your streak is ${streak} day${streak === 1 ? '' : 's'}` : ''}.`);
  if (open.length) {
    const next = open[0];
    lines.push(`Next step: give 10 minutes to "${next.title}" now. Small steps keep the chain alive.`);
  } else {
    lines.push('You finished everything for now. Rest well and keep the same start time tomorrow.');
  }
  return lines.join(' ');
}

export function offlineNudge(settings: Settings, ctx: ToolCtx): string {
  const name = settings.name.trim();
  const who = name ? `${name}, ` : '';
  const active = activeGoals(ctx);
  if (!active.some((g) => !isDoneNow(g, ctx))) return `${who}well done! You finished all your goals for now. Take a short break.`;
  const pending = active.filter((g) => !isDoneNow(g, ctx));
  const g = pending[Math.floor(Math.random() * pending.length)];
  const prompts = [
    `quick check-in: did you finish "${g.title}" yet?`,
    `how is "${g.title}" going? One small step now keeps your streak alive.`,
    `reminder: "${g.title}" is still open. Do you want to do it now?`,
  ];
  return who + prompts[Math.floor(Math.random() * prompts.length)];
}

/* ---------------- Offline helper (no API key needed) ---------------- */

const HELP = [
  'I can help with these while offline:',
  '- "What are my goals?"',
  '- "Add goal: read 10 pages every day"',
  '- "Done with read 10 pages"',
  '- "How am I doing?"',
  '- "Start my day"',
  'Turn off Offline mode in Settings to talk to the full AI again.',
].join('\n');

export function offlineBriefing(settings: Settings, ctx: ToolCtx): string {
  const name = settings.name.trim() || 'friend';
  const active = activeGoals(ctx);
  const daily = active.filter((g) => g.cadence === 'daily');
  const lines: string[] = [];
  lines.push(`${greeting(ctx.now)}, ${name}. Today is ${fmtLongDate(ctx.now)}.`);
  if (ctx.now.getDay() === 0) lines.push('It is Sunday. Make room for church and rest today.');
  if (!active.length) {
    lines.push('You have no goals yet. Tell me one thing you want to do every day, and I will add it.');
  } else {
    const weekCount = ctx.checkins.filter((c) => weekKey(parseDay(c.date)) === weekKey(ctx.now)).length;
    lines.push(
      `You have ${active.length} active goal${active.length === 1 ? '' : 's'} and ${weekCount} check-in${weekCount === 1 ? '' : 's'} this week.`
    );
    if (daily.length) {
      lines.push(`Today's focus: ${daily.map((g) => g.title + (isDoneNow(g, ctx) ? ' (done)' : '')).join(', ')}.`);
    }
  }
  lines.push('What are the things you want to do today? Tell me, and I will add them to your plan.');
  return lines.join('\n');
}

function titleCase(s: string): string {
  const t = s.trim();
  return t ? t[0].toUpperCase() + t.slice(1) : t;
}

function cleanTitle(raw: string): string {
  let t = raw.trim().replace(/^["'“”]+|["'“”,.!?]+$/g, '').trim();
  t = t.replace(/^to\s+/i, '');
  return t;
}

function addGoalFromText(rawTitle: string, hint: Cadence | null, ctx: ToolCtx): string {
 let title = cleanTitle(rawTitle);
 const lc = title.toLowerCase();
 let cadence: Cadence = hint || 'daily';

 if (/\bevery ?10 ?years?\b|\bten[- ]year\b/.test(lc)) cadence = 'every10years';
 else if (/\b(once a month|every ?month|each month|monthly)\b/.test(lc)) cadence = 'monthly';
 else if (/\b(once a year|every ?year|each year|annually|yearly)\b/.test(lc)) cadence = 'yearly';
 else if (/\b(once a week|every ?week|each week|weekly)\b/.test(lc)) cadence = 'weekly';
 else if (/\b(every ?day|each day|every (morning|evening|night)|daily)\b/.test(lc)) cadence = 'daily';
 else if (/^(once|one[- ]time|tomorrow)\b/.test(lc)) {
 cadence = 'once';
 title = title.replace(/^(once|one[- ]time|tomorrow)[,\s:-]*/i, '');
 }

 title = title
 .replace(
 /\s*\b(every ?10 ?years?|ten[- ]year|once a (week|month|year)|every ?(week|month|year)|each (week|month|year)|annually|yearly|weekly|monthly|daily|every ?day|each day|every (morning|evening|night))\b/gi,
 ''
 )
 .replace(/\s{2,}/g, ' ')
 .trim();

 if (!title) return 'What should the goal be? For example: Add goal: pray every morning';
 const category = guessCategory(title);
 return `${ctx.runTool('create_goal', { title: titleCase(title), cadence, category })} You can see it on your dashboard now.`;
}

export function offlineReply(input: string, settings: Settings, ctx: ToolCtx): string {
  const raw = input.trim();
  const lower = raw.toLowerCase();
  const active = activeGoals(ctx);
  const name = settings.name.trim();

  if (
    /^(hi|hello|hey|hi there|hello there|good (morning|afternoon|evening))\b/.test(lower) &&
    lower.length <= 40 &&
    !/goal|add|remind|plan|start|brief/.test(lower)
  ) {
    return `${greeting(ctx.now)}${name ? ', ' + name : ''}! I am Reminder. I am in offline mode now. I can still add goals, mark them done, and show your progress and reports. What would you like to do today?`;
  }

  if (/\b(start my day|start the day|morning briefing|briefing|plan my day|daily plan|morning plan)\b/.test(lower)) {
    return offlineBriefing(settings, ctx);
  }

  if (/\b(help|what can you do|commands|how do you work)\b/.test(lower)) return HELP;

  if (
    /\b(what are my|what's on my|list|show|see|my)\s+(active\s+)?(goals?|targets?|plans?)\b/.test(lower) ||
    lower === 'goals'
  ) {
    if (!active.length) return 'You have no goals yet. Say "Add goal: ..." and I will create one.';
    return (
      'Here are your goals:\n' +
      active
        .map((g) => {
          const p = goalProgress(g, ctx.checkins, ctx.now);
          return `- ${g.title} (${g.cadence}, ${g.category}) — ${p.percent}%${isDoneNow(g, ctx) ? ' ✓ done' : ''}`;
        })
        .join('\n')
    );
  }

  if (/\b(how am i doing|how's my progress|progress|summary|report|overview|status)\b/.test(lower)) {
    const daily = active.filter((g) => g.cadence === 'daily');
    const done = daily.filter((g) => isDoneNow(g, ctx)).length;
    const streak = dayStreak(ctx.checkins, ctx.now);
    const lines = [
      `Today: ${done} of ${daily.length} daily goal${daily.length === 1 ? '' : 's'} done.`,
      `Streak: ${streak} day${streak === 1 ? '' : 's'} in a row.`,
    ];
    for (const g of active) {
      const p = goalProgress(g, ctx.checkins, ctx.now);
      lines.push(`- ${g.title}: ${p.percent}%`);
    }
    if (!active.length) lines.push('You have no goals yet.');
    return lines.join('\n');
  }

  // Add a goal
  const addMatch = lower.match(
    /^(?:add|create|new|set)\s+(?:a\s+|an\s+|new\s+)?(?:(daily|weekly|one[- ]time)\s+)?(?:goal|task|reminder|habit)?\s*[:\-]?\s+(.+)$/
  );
  if (addMatch && !/^(?:done|it|that|this|me|my|the)\b/.test(addMatch[2])) {
    const hint: Cadence | null = addMatch[1] === 'weekly' ? 'weekly' : addMatch[1] ? (addMatch[1].startsWith('one') ? 'once' : 'daily') : null;
    return addGoalFromText(raw.replace(/^(?:add|create|new|set)\s+/i, '').replace(/^.*?(?:goal|task|reminder|habit)\s*[:\-]?\s+/i, ''), hint, ctx);
  }
  const remindMatch = raw.match(/^remind me to\s+(.+)$/i);
  if (remindMatch) return addGoalFromText(remindMatch[1], null, ctx);
  const wantMatch = raw.match(/^i (?:want|need|plan) to\s+(.+)$/i);
  if (wantMatch) return addGoalFromText(wantMatch[1], null, ctx);
  if (/^(add|create|new|set)\b.*\b(goal|task|reminder|habit)\s*$/i.test(lower)) {
    return 'What should the goal be? For example: Add goal: pray every morning';
  }

  // Mark a goal done
  const doneMatch = raw.match(
    /^(?:i\s+)?(?:have\s+|'ve\s+)?(?:done|did|finished|completed|complete|checked off|mark(?:ed)?)\b(?:\s+(?:with|doing))?\s*[:\-]?\s*(.*)$/i
  );
  if (doneMatch) {
    const target = cleanTitle(doneMatch[1])
      .replace(/^(?:the\s+|my\s+|a\s+|an\s+)?(?:goal|task)\s+/i, '')
      .replace(/\s+as\s+done$/i, '')
      .trim();
    if (!target) return 'Which goal did you finish? Say "Done with ..." and add the goal name.';
    // The offline helper only calls tools that answer at once.
    const res = ctx.runTool('complete_goal', { title: target }) as string;
    return res.startsWith('No goal matches')
      ? `I could not find a goal like "${target}". Say "What are my goals?" to see your list.`
      : res;
  }

  if (/^(thanks|thank you|great|awesome|well done|nice|cool)\b/.test(lower)) {
    return `You're welcome${name ? ', ' + name : ''}! Keep going. Small steps every day add up.`;
  }

  return `I did not catch that. I am in offline mode right now.\n\n${HELP}`;
}

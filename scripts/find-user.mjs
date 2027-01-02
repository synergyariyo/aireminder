// Find user accounts in BrewKeg KV by name.
// Needs wrangler login first:  npx wrangler login
// Usage:  node scripts/find-user.mjs samuel
const KV_ID = '6009e4bc96804a4e877d6f16dc438bec';

const needle = (process.argv[2] || 'samuel').toLowerCase();
if (!needle) { console.log('Usage: node scripts/find-user.mjs <name>'); process.exit(1); }

const { execFileSync } = await import('node:child_process');

function kv(args) {
  const cmd = process.platform === 'win32' ? 'npx.cmd' : 'npx';
  return execFileSync(cmd, ['wrangler', 'kv', ...args, '--namespace-id', KV_ID], {
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

// Check the archive first (deleted accounts wait there for 3 days).
try {
  const raw = kv(['key', 'get', 'users:archive', '--remote']).replace(/^"|"$/g, '');
  if (raw) {
    const archive = JSON.parse(raw);
    const hits = archive.filter((r) => String(r.email || '').toLowerCase().includes(needle));
    if (hits.length) console.log('In archive (restorable):', JSON.stringify(hits, null, 2));
  }
} catch (e) {
  console.log('Could not read users:archive (' + e.message.split('\n')[0] + ')');
}

// List every user record and read the ones whose name matches.
const listing = kv(['key', 'list', '--prefix', 'user:']);
const keys = JSON.parse(listing).keys.map((k) => k.name);
let found = 0;
for (const key of keys) {
  const email = key.slice('user:'.length);
  let rec;
  try {
    rec = JSON.parse(kv(['key', 'get', key, '--remote']));
  } catch { continue; }
  const name = String(rec.name || '').toLowerCase();
  if (name.includes(needle) || email.includes(needle)) {
    found++;
    console.log('FOUND:', email, '| name:', rec.name, '| plan:', rec.plan, '| archivedAt:', rec.archivedAt || 'none');
  }
}
if (!found) console.log('No user found matching "' + needle + '" in ' + keys.length + ' records or the archive.');
console.log('Scanned ' + keys.length + ' user records.');
import {readFile, writeFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {createHash, randomBytes} from 'node:crypto';
import {fileURLToPath} from 'node:url';

const configFile = new URL('../wrangler.jsonc', import.meta.url);
const cwd = fileURLToPath(new URL('../', import.meta.url));
const cli = fileURLToPath(new URL('../node_modules/wrangler/bin/wrangler.js', import.meta.url));

function wrangler(args, {capture = false, input} = {}) {
  const result = spawnSync(process.execPath, [cli, ...args], {
    cwd, encoding: 'utf8', input,
    stdio: [input == null ? (capture ? 'ignore' : 'inherit') : 'pipe', capture ? 'pipe' : 'inherit', 'inherit'],
  });
  if (result.status !== 0) throw new Error(`Wrangler could not ${args.slice(0, 2).join(' ')}. Correct the error above and run npm run deploy again.`);
  return result.stdout || '';
}

let config;
try { config = JSON.parse(await readFile(configFile, 'utf8')); }
catch (error) { if (error.code !== 'ENOENT') throw error; }

if (!config) {
  wrangler(['whoami']);
  config = JSON.parse(await readFile(new URL('../wrangler.example.jsonc', import.meta.url), 'utf8'));
  const suffix = randomBytes(3).toString('hex');
  config.name = `bookmax-${suffix}`;
  const databaseName = config.name;
  const created = wrangler(['d1', 'create', databaseName, '--location', 'apac'], {capture: true});
  const id = created.match(/\bdatabase_id["']?\s*[:=]\s*["']([0-9a-f-]{36})["']/i)?.[1];
  if (!id) throw new Error(`Could not read database ID. Find ${databaseName} in your Cloudflare dashboard and copy its ID into wrangler.jsonc using wrangler.example.jsonc as the template.`);
  config.d1_databases[0].database_name = databaseName;
  config.d1_databases[0].database_id = id;
  await writeFile(configFile, `${JSON.stringify(config, null, 2)}\n`, {flag: 'wx'});
}

if (!/^bookmax(?:-[a-z0-9-]+)?$/.test(config.name) || config.d1_databases[0]?.binding !== 'DB' ||
    !/^[0-9a-f-]{36}$/i.test(config.d1_databases[0]?.database_id || '')) {
  throw new Error('Check this BookMax project’s Worker name and DB binding in wrangler.jsonc.');
}

wrangler(['d1', 'migrations', 'apply', 'DB', '--remote']);
wrangler(['deploy']);
const secrets = JSON.parse(wrangler(['secret', 'list', '--format', 'json'], {capture: true}));
if (process.argv.includes('--new-operator-key') || !secrets.some(item => item.name === 'BOOKMAX_OPERATOR_KEY_HASH')) {
  const key = randomBytes(24).toString('base64url');
  const hash = createHash('sha256').update(key).digest('hex');
  wrangler(['secret', 'put', 'BOOKMAX_OPERATOR_KEY_HASH'], {input: `${hash}\n`});
  console.log('\nSave this private operator key in your password manager. It is shown once.');
  console.log(key);
}
console.log('\nOpen the deployed URL shown above. Under Driver sign-in, choose Operator access to add the first driver.');

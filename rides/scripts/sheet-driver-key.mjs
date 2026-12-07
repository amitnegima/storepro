import {createHash,createHmac,randomBytes,randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {prepareLocalStorage} from './local-storage.mjs';

const [phone,action] = process.argv.slice(2);
if (!/^[6-9]\d{9}$/.test(phone || '') || (action && action !== '--revoke')) {
  throw new Error('Use npm run rides:sheet-key -- 10_DIGIT_MOBILE [--revoke].');
}
const directory = await prepareLocalStorage();
const setting = async (name,file) => process.env[name] || (await readFile(join(directory,file),'utf8')).trim();
const url = await setting('BOOKMAX_TRACKING_URL','tracking-url.txt');
const secret = await setting('BOOKMAX_TRACKING_KEY','tracking-key.txt');
if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url) || secret.length < 32) throw new Error('Check the private tracking configuration.');
const key = randomBytes(24).toString('base64url');
const ref = randomUUID();
const hash = action ? null : createHash('sha256').update(key).digest('base64url')+'=';
const data = JSON.stringify({op:'sheetDriverKey',ref,phone,hash,time:Date.now()});
const sig = createHmac('sha256',secret).update(data).digest('hex');
const response = await fetch(url,{method:'POST',body:JSON.stringify({data,sig}),signal:AbortSignal.timeout(20000)});
const result = await response.json();
if (result.ref !== ref) throw new Error(result.error || 'Key registration failed.');
console.log(action ? 'Driver confirmation key revoked.' : 'Give this new Sheets driver key privately to the driver: '+key);

import {createHash, randomBytes} from 'node:crypto';
import {prepareLocalStorage} from './local-storage.mjs';
import {replaceLocalOperatorKey} from './local-operator.mjs';

if (process.argv.includes('--local')) {
  if (process.env.BOOKMAX_OPERATOR_KEY_HASH) throw new Error('This terminal is configured with BOOKMAX_OPERATOR_KEY_HASH. Use its operator key.');
  const directory = await prepareLocalStorage();
  const key = await replaceLocalOperatorKey(directory);
  console.log('New local operator key. Save it privately and sign in under Operator access. Previous local operator sessions end on their next request.');
  console.log(key);
  process.exit(0);
}

const key = randomBytes(24).toString('base64url');
console.log('Save this operator key in your password manager. BookMax will only keep its hash.');
console.log(key);
console.log('\nSet BOOKMAX_OPERATOR_KEY_HASH to the following value in your Worker settings.');
console.log(createHash('sha256').update(key).digest('hex'));

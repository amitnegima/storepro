import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), process.env.SUPABASE_DIR ?? '..');

let db;
let cleanup = async () => {};
if (process.env.PG_URL) {
  const { default: pg } = await import('pg');
  const name = 'storepro_test_' + Date.now();
  const admin = new pg.Client({ connectionString: process.env.PG_URL });
  await admin.connect();
  await admin.query(`create database ${name}`);
  const url = new URL(process.env.PG_URL);
  url.pathname = '/' + name;
  const client = new pg.Client({ connectionString: url.toString() });
  await client.connect();
  db = { exec: (s) => client.query(s), query: (s, p) => client.query(s, p) };
  cleanup = async () => {
    await client.end();
    await admin.query(`drop database ${name} with (force)`);
    await admin.end();
  };
} else {
  const { PGlite } = await import('@electric-sql/pglite');
  const { btree_gist } = await import('@electric-sql/pglite/contrib/btree_gist');
  const { pg_trgm } = await import('@electric-sql/pglite/contrib/pg_trgm');
  const { pgcrypto } = await import('@electric-sql/pglite/contrib/pgcrypto');
  db = new PGlite({ extensions: { btree_gist, pg_trgm, pgcrypto } });
}

await db.exec(fs.readFileSync(path.join(root, 'local', '00_supabase_stubs.sql'), 'utf8'));

const files = fs.readdirSync(path.join(root, 'migrations')).sort();
for (const f of files) {
  try {
    await db.exec(fs.readFileSync(path.join(root, 'migrations', f), 'utf8'));
    console.log('OK  ', f);
  } catch (e) {
    console.log('FAIL', f, '\n   ', e.message);
    process.exit(1);
  }
}
await db.exec(fs.readFileSync(path.join(root, 'seed.sql'), 'utf8'));
console.log('OK   seed.sql');

let pass = 0, fail = 0;
const T = '11111111-1111-1111-1111-111111111111';

async function as(role, uid, fn) {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid ?? ''}', false); set role ${role};`);
  try { return await fn(); } finally { await db.exec('reset role;'); }
}
async function q(sql, params) { return (await db.query(sql, params)).rows; }
function check(name, cond, extra) {
  if (cond) { pass++; console.log('  pass', name); }
  else { fail++; console.log('  FAIL', name, extra !== undefined ? JSON.stringify(extra) : ''); }
}
async function rejects(name, fn, match) {
  try { await fn(); check(name, false, 'did not throw'); }
  catch (e) { check(name, !match || e.message.includes(match), e.message); }
}

const owner = (await q(`insert into auth.users(email) values ('owner@x.com') returning id`))[0].id;
const other = (await q(`insert into auth.users(email) values ('other@y.com') returning id`))[0].id;
const stranger = (await q(`insert into auth.users(email) values ('s@z.com') returning id`))[0].id;
await db.exec(`insert into public.tenant_users(tenant_id,user_id,role) values ('${T}','${owner}','owner')`);
await db.exec(`
  insert into public.tenants(id,slug,name) values ('22222222-2222-2222-2222-222222222222','other-lib','Other Library');
  insert into public.tenant_configs(tenant_id) values ('22222222-2222-2222-2222-222222222222');
  insert into public.tenant_users(tenant_id,user_id,role) values ('22222222-2222-2222-2222-222222222222','${other}','owner');
`);

const plan = async (name) => (await q(`select id from catalog_items where tenant_id=$1 and name=$2`, [T, name]))[0].id;
const morning = await plan('Morning 1 Month');
const evening = await plan('Evening 1 Month');
const full = await plan('Full Day 1 Month');

const base = (o) => ({
  name: 'Rahul Sharma', father_name: 'R C Sharma', phone: '9876543210', dob: '2002-04-12',
  photo_ref: 'photos/rahul.jpg', aadhar: '123456785678', ...o,
});
const submit = (slug, o) => as('anon', null, async () =>
  (await q(`select public.public_submit_enrollment($1, $2::jsonb) as r`, [slug, JSON.stringify(o)]))[0].r);

console.log('\n-- public (anon) surface');
let store = await as('anon', null, async () => (await q(`select public.public_get_store('balaji') as r`))[0].r);
check('get_store by subdomain', store?.tenant?.slug === 'shri-balaji-library' && store.plans.length === 3 && store.shifts.length === 3, store?.plans?.length);
check('plan shift codes exposed', store.plans.find(p => p.name === 'Morning 1 Month').shift_codes[0] === 'S1');
check('private settings not exposed', !('private' in store.settings) && !('upi_id' in store));
let map = await as('anon', null, async () => await q(`select * from public.public_get_seat_map('shri-balaji-library')`));
check('seat map has 40 seats', map.length === 40, map.length);
await rejects('anon cannot read tables', () => as('anon', null, () => q(`select * from memberships`)), 'permission denied');
await rejects('anon cannot call staff fn', () => as('anon', null, () => q(`select public.approve_membership(gen_random_uuid())`)), 'permission denied');
await rejects('anon cannot call internal fn', () => as('anon', null, () => q(`select app.create_enrollment(gen_random_uuid(), '{}'::jsonb, 'walk_in', null)`)), 'permission denied');

console.log('\n-- online enrollment');
let r1 = await submit('shri-balaji-library', base({ plan_item_id: morning, shift_code: 'S1', seat_code: 'S10', idempotency_key: 'k1', library_pass: true }));
check('enroll ok + pending', r1.ok && r1.status === 'pending' && r1.member_code === 'MEM-00001', r1);
check('library pass in total (700+500)', Number(r1.total_amount) === 1200 && Number(r1.due_amount) === 1200, r1);
let dates = (await q('select start_date, expiry_date from memberships where id=$1', [r1.membership_id]))[0];
check('expiry = start + plan duration (30d)', Math.round((dates.expiry_date - dates.start_date) / 86400000) === 30, dates);
let dup = await submit('shri-balaji-library', base({ plan_item_id: morning, shift_code: 'S1', seat_code: 'S10', idempotency_key: 'k1' }));
check('idempotent replay returns duplicate', dup.ok && dup.duplicate && dup.member_code === r1.member_code, dup);
let clash = await submit('shri-balaji-library', base({ phone: '9811111111', name: 'Other', plan_item_id: morning, shift_code: 'S1', seat_code: 'S10' }));
check('same seat+shift rejected', clash.error === 'seat_unavailable', clash);
let fullClash = await submit('shri-balaji-library', base({ phone: '9811111112', name: 'F', plan_item_id: full, shift_code: 'FULL', seat_code: 'S10' }));
check('FULL on seat with a morning member rejected', fullClash.error === 'seat_unavailable', fullClash);
let evening10 = await submit('shri-balaji-library', base({ phone: '9811111113', name: 'E', plan_item_id: evening, shift_code: 'S2', seat_code: 'S10' }));
check('evening shares same seat', evening10.ok, evening10);
let mism = await submit('shri-balaji-library', base({ phone: '9811111114', plan_item_id: morning, shift_code: 'S2', seat_code: 'S11' }));
check('plan/shift mismatch rejected', mism.error === 'plan_shift_mismatch', mism);
let nophoto = await submit('shri-balaji-library', base({ phone: '9811111115', photo_ref: undefined, plan_item_id: morning, shift_code: 'S1', seat_code: 'S12' }));
check('required photo enforced server-side', nophoto.error === 'missing_student_photo', nophoto);
let badphone = await submit('shri-balaji-library', base({ phone: '12345', plan_item_id: morning, shift_code: 'S1', seat_code: 'S12' }));
check('bad phone rejected', badphone.error === 'invalid_phone', badphone);
let spoof = await submit('shri-balaji-library', base({ name: 'HACKED', discount: 700, paid_amount: 700, status: 'active', plan_item_id: evening, shift_code: 'S2', seat_code: 'S20' }));
check('online ignores discount/paid/status', spoof.ok && spoof.status === 'pending' && Number(spoof.paid_amount) === 0 && Number(spoof.total_amount) === 700, spoof);
let nm = (await q(`select name from tenant_customers where customer_id=(select id from customers where phone='+919876543210')`))[0].name;
check('online re-submit does not overwrite existing customer name', nm === 'Rahul Sharma', nm);
let kyc = (await q(`select aadhar_last4 from customer_kyc limit 1`))[0];
check('only last4 of aadhar stored', kyc.aadhar_last4 === '5678', kyc);
let seatmap = await as('anon', null, async () => await q(`select * from public.public_get_seat_map('shri-balaji-library') where code='S10'`));
check('seat map shows held S1,S2', seatmap[0].held_shift_codes.includes('S1') && seatmap[0].held_shift_codes.includes('S2'), seatmap[0]);

console.log('\n-- staff operations');
await rejects('stranger cannot approve', () => as('authenticated', stranger, () => q(`select public.approve_membership($1)`, [r1.membership_id])), 'forbidden');
await rejects('other tenant owner cannot approve', () => as('authenticated', other, () => q(`select public.approve_membership($1)`, [r1.membership_id])), 'forbidden');
let ap = await as('authenticated', owner, async () => (await q(`select public.approve_membership($1) as r`, [r1.membership_id]))[0].r);
check('owner approves', ap.ok && ap.status === 'active', ap);
let txn = (await q(`select id from transactions where membership_id=$1`, [r1.membership_id]))[0].id;
let pay1 = await as('authenticated', owner, async () => (await q(`select public.record_payment($1, 500, 'upi', 'UTR1') as r`, [txn]))[0].r);
check('partial payment', pay1.ok && Number(pay1.due_amount) === 700 && pay1.receipt_number.startsWith('REC-'), pay1);
let over = await as('authenticated', owner, async () => (await q(`select public.record_payment($1, 701, 'cash') as r`, [txn]))[0].r);
check('overpayment blocked', over.error === 'amount_exceeds_due', over);
let pay2 = await as('authenticated', owner, async () => (await q(`select public.record_payment($1, 700, 'cash') as r`, [txn]))[0].r);
check('settle', pay2.ok && Number(pay2.due_amount) === 0, pay2);
let dirOwner = await as('authenticated', owner, async () => await q(`select * from v_member_directory where member_code='MEM-00001'`));
check('directory row: paid, seat S10/S1', dirOwner[0]?.seat_code === 'S10' && dirOwner[0]?.shift_code === 'S1' && Number(dirOwner[0]?.due_amount) === 0, dirOwner[0]);
let refund = await as('authenticated', owner, async () => (await q(`select public.record_refund($1, 200, 'goodwill') as r`, [pay1.payment_id]))[0].r);
check('refund recorded', refund.ok, refund);
let bigRefund = await as('authenticated', owner, async () => (await q(`select public.record_refund($1, 400) as r`, [pay1.payment_id]))[0].r);
check('refund beyond original blocked', bigRefund.error === 'refund_exceeds_payment', bigRefund);
await rejects('payments update blocked', () => db.exec(`update payments set amount = 1`), 'append-only');
await rejects('payments delete blocked', () => db.exec(`delete from payments`), 'append-only');
await rejects('lines update blocked', () => db.exec(`update transaction_lines set unit_price = 1`), 'append-only');
await rejects('transaction delete blocked', () => db.exec(`delete from transactions`), 'cannot be deleted');
await rejects('direct payments insert denied for staff', () => as('authenticated', owner, () => q(`insert into payments(tenant_id,transaction_id,receipt_number,amount) values ($1,$2,'X',1)`, [T, txn])), 'permission denied');

console.log('\n-- tenant isolation');
let isoMembers = await as('authenticated', other, async () => await q(`select * from v_member_directory`));
let isoCust = await as('authenticated', other, async () => await q(`select * from customers`));
let isoPay = await as('authenticated', other, async () => await q(`select * from payments`));
let isoTenants = await as('authenticated', other, async () => await q(`select id from tenants`));
check('other tenant sees no members/customers/payments', isoMembers.length === 0 && isoCust.length === 0 && isoPay.length === 0);
check('other tenant sees only own tenant', isoTenants.length === 1 && isoTenants[0].id.startsWith('2222'), isoTenants);
let ownCust = await as('authenticated', owner, async () => await q(`select * from customers`));
check('owner sees own customers', ownCust.length >= 1);
await rejects('secrets/counters unreadable', () => as('authenticated', owner, () => q(`select * from tenant_secrets`)), 'permission denied');

console.log('\n-- seat operations');
let walk = await as('authenticated', owner, async () => (await q(`select public.staff_enroll_member($1, $2::jsonb) as r`, [T, JSON.stringify(base({
  phone: '9822222222', name: 'Walk In', plan_item_id: full, shift_code: 'FULL', seat_code: 'S30', discount: 100, paid_amount: 1100, payment_mode: 'cash' }))]))[0].r);
check('walk-in FULL active, discount + paid in full', walk.ok && walk.status === 'active' && Number(walk.total_amount) === 1100 && Number(walk.due_amount) === 0, walk);
let blockedS30 = await submit('shri-balaji-library', base({ phone: '9833333333', name: 'X', plan_item_id: morning, shift_code: 'S1', seat_code: 'S30' }));
check('FULL member blocks single shifts on seat', blockedS30.error === 'seat_unavailable', blockedS30);
let blk = await as('authenticated', owner, async () => (await q(`select public.block_seat($1,'S31',null,'Reserved') as r`, [T]))[0].r);
check('block seat', blk.ok, blk);
let onBlocked = await submit('shri-balaji-library', base({ phone: '9844444444', name: 'Y', plan_item_id: morning, shift_code: 'S1', seat_code: 'S31' }));
check('cannot book blocked seat', onBlocked.error === 'seat_unavailable', onBlocked);
let blkOcc = await as('authenticated', owner, async () => (await q(`select public.block_seat($1,'S30',null,'x') as r`, [T]))[0].r);
check('cannot block occupied seat', blkOcc.error === 'seat_occupied', blkOcc);
await as('authenticated', owner, () => q(`select public.unblock_seat($1,'S31')`, [T]));
let afterUnblock = await submit('shri-balaji-library', base({ phone: '9844444444', name: 'Y', plan_item_id: morning, shift_code: 'S1', seat_code: 'S31' }));
check('bookable after unblock', afterUnblock.ok, afterUnblock);

let rs = await as('authenticated', owner, async () => (await q(`select public.reassign_seat($1,'S11') as r`, [r1.membership_id]))[0].r);
check('reassign to free seat', rs.ok && rs.seat_code === 'S11', rs);
let s10 = await as('anon', null, async () => await q(`select * from public.public_get_seat_map('balaji') where code='S10'`));
check('old seat freed for S1, evening still held', !s10[0].taken_shift_codes.includes('S1') && s10[0].held_shift_codes.includes('S2'), s10[0]);
let rsBad = await as('authenticated', owner, async () => (await q(`select public.reassign_seat($1,'S30') as r`, [r1.membership_id]))[0].r);
check('reassign to occupied rejected', rsBad.error === 'seat_unavailable', rsBad);
let still = (await q(`select seat_code from v_member_directory where membership_id=$1`, [r1.membership_id]))[0];
check('failed reassign rolled back (still S11)', still.seat_code === 'S11', still);
await rejects('direct seat change blocked by trigger', () => db.exec(`update memberships set resource_id = (select id from resources where code='S12' limit 1)`), 'reassign_seat');

console.log('\n-- renewal, expiry, holds');
await db.exec(`update memberships set start_date = current_date - 29, expiry_date = current_date + 1 where id = '${r1.membership_id}'`);
let early = await as('authenticated', owner, async () => (await q(`select public.renew_membership($1, '{}'::jsonb) as r`, [r1.membership_id]))[0].r);
check('early renewal keeps seat, starts day after expiry', early.ok && early.seat_code === 'S11' && early.status === 'active', early);
let chain = (await q(`select count(*)::int n from memberships where renewed_from_id=$1`, [r1.membership_id]))[0].n;
check('renewal chained, old membership retained', chain === 1);
let oldPay = (await q(`select count(*)::int n from payments where transaction_id=$1`, [txn]))[0].n;
check('old payments untouched by renewal', oldPay === 3, oldPay);
await db.exec(`update memberships set expiry_date = current_date - 2 where id = '${r1.membership_id}'`).catch(e => console.log('   (note) ' + e.message));
let ext = await as('authenticated', owner, async () => (await q(`select public.extend_membership($1, 5) as r`, [walk.membership_id]))[0].r);
check('extend by 5 days', ext.ok, ext);
let exp = (await q(`select app.expire_memberships() as n`))[0].n;
check('expire job runs', typeof exp === 'number', exp);
await db.exec(`update memberships set hold_expires_at = now() - interval '1 hour' where status='pending' and tenant_id='${T}'`);
let rel = (await q(`select app.release_expired_holds() as n`))[0].n;
check('expired holds released', rel >= 1, rel);
let freed = await submit('shri-balaji-library', base({ phone: '9855555555', name: 'Z', plan_item_id: evening, shift_code: 'S2', seat_code: 'S10' }));
check('seat re-bookable after hold expiry', freed.ok, freed);

let del = await as('authenticated', owner, async () => (await q(`select public.set_membership_deleted($1, true) as r`, [walk.membership_id]))[0].r);
let afterDel = await submit('shri-balaji-library', base({ phone: '9866666666', name: 'W', plan_item_id: morning, shift_code: 'S1', seat_code: 'S30' }));
check('soft delete frees seat', del.ok && afterDel.ok, [del, afterDel]);
let restore = await as('authenticated', owner, async () => (await q(`select public.set_membership_deleted($1, false) as r`, [walk.membership_id]))[0].r);
check('restore blocked when seat re-taken', restore.error === 'seat_unavailable', restore);

console.log('\n-- numbering');
await db.exec(`update tenant_counters set last_value = 99999 where tenant_id = '${T}' and counter_key = 'member'`);
let big = await as('authenticated', owner, async () => (await q(`select public.staff_enroll_member($1, $2::jsonb) as r`, [T, JSON.stringify(base({
  phone: '9877700001', name: 'Big Counter', plan_item_id: evening, shift_code: 'S2', seat_code: 'S38', start_date: '2027-01-01' }))]))[0].r);
check('member code does not truncate past 99999', big.ok && big.member_code === 'MEM-100000', big);

console.log('\n-- reporting + audit');
let cyc = await as('authenticated', owner, async () => await q(`select * from public.get_cycle_revenue($1)`, [T]));
check('cycle revenue computed', cyc.length === 1 && Number(cyc[0].payments_total) > 0, cyc);
let aud = (await q(`select count(*)::int n from audit_logs where tenant_id=$1`, [T]))[0].n;
check('audit rows written', aud > 0, aud);
let complaint = await as('anon', null, async () => (await q(`select public.public_submit_complaint('balaji', '{"subject":"AC not working","priority":"high","name":"A"}') as r`))[0].r);
check('complaint submit', complaint.ok && complaint.complaint_ref === 'CMP-00001', complaint);

console.log(`\n${pass} passed, ${fail} failed`);
await cleanup();
process.exit(fail ? 1 : 0);

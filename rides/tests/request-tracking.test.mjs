import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {createHash} from 'node:crypto';

test('sheet requests remain pending until the assigned driver confirms the reviewed seats',async()=>{
  const rows=[];
  const sheet={getLastRow:()=>rows.length,appendRow:r=>rows.push(Array.from(r,v=>typeof v==='string'?v.replace(/^'/,''):v)),
    setFrozenRows(){},getDataRange:()=>({getValues:()=>rows.map(r=>[...r])}),getRange:(row,col)=>({setValue:v=>{rows[row-1][col-1]=v;}})};
  const book={getSheetByName:()=>sheet}, props=new Map();
  const ctx={PropertiesService:{getScriptProperties:()=>({getProperty:k=>props.get(k)})},LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})},
    SpreadsheetApp:{flush(){}},Utilities:{DigestAlgorithm:{SHA_256:'sha256'},Charset:{UTF_8:'utf8'},
      computeDigest:(_,v)=>createHash('sha256').update(v).digest(),base64EncodeWebSafe:b=>b.toString('base64url')}};
  vm.createContext(ctx);vm.runInContext(await readFile(new URL('../sheets/ride-listings.gs',import.meta.url),'utf8'),ctx);
  ctx.bookDb_=()=>book;
  const ride={id:'test',from:'A',to:'B',stops:[],pickup:'Stand',policy:'Contact driver',day:'2099-01-01',
    layout:[1,1,0],fares:[100,80,0],advance:20,driver:{phone:'9000000001'},booked:0,free:2,occupied:[]};
  ctx.currentRide_=()=>{const r=structuredClone(ride);ctx.applyTrackedSeats_([r],book);return r};
  const key='x'.repeat(32); props.set('driver:'+ride.driver.phone,ctx.hash_(key));
  const p={ref:crypto.randomUUID(),ride:'test',seats:['F1'],fare:100,token:20,day:ride.day,policy:ride.policy,name:'Fictional',pickup:'',note:''};
  p.route=[ride.from,ride.to,ride.stops,ride.pickup];
  ctx.trackRequest_(p);ctx.trackRequest_(p);assert.equal(rows.length,2);assert.equal(ctx.currentRide_().free,2);
  const second={...p,ref:crypto.randomUUID()};ctx.trackRequest_(second);
  assert.throws(()=>ctx.driverRequestAction(p.ref,'9000000002',key,true,true));
  assert.throws(()=>ctx.driverRequestAction(p.ref,ride.driver.phone,'y'.repeat(32),true,true));
  assert.match(ctx.driverRequestAction(p.ref,ride.driver.phone,key,false,false).review,/Fictional/);
  assert.throws(()=>ctx.driverRequestAction(p.ref,ride.driver.phone,key,true,false));
  ctx.driverRequestAction(p.ref,ride.driver.phone,key,true,true);ctx.driverRequestAction(p.ref,ride.driver.phone,key,true,true);
  assert.throws(()=>ctx.driverRequestAction(second.ref,ride.driver.phone,key,true,true));
  assert.equal(ctx.currentRide_().booked,1);assert.equal(ctx.currentRide_().free,1);
  assert.equal(rows[1][12],'Confirmed');assert.equal(rows[2][12],'Requested');
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {loadSheetListings} from '../sheets/master-feed.mjs';
const feed = 'https://script.google.com/macros/s/Abc_123/exec';
const registry = rows => new Response('/*O_o*/\ngoogle.visualization.Query.setResponse(' + JSON.stringify({status:'ok',table:{rows}}) + ');');
const row = (key,value) => ({c:[{v:key},{v:value}]});
test('reads the configured feed from master settings and returns sheet data', async () => {
 let calls=[]; const request=async url => {calls.push(url);return calls.length===1 ? registry([row('RideListingsScriptURL',feed)]) : Response.json({rides:[{id:'fictional'}]});};
 const data=await loadSheetListings({request});
 assert.deepEqual(data.rides,[{id:'fictional'}]); assert.equal(data.examples,false); assert.equal(calls[1],feed);
});
test('rejects missing, duplicate, unsafe and inaccessible feeds', async () => {
 for (const rows of [[],[row('RideListingsScriptURL',feed),row('RideListingsScriptURL',feed)],[row('RideListingsScriptURL','http://evil.test/')]]) {
   await assert.rejects(loadSheetListings({request:async()=>registry(rows)}));
 }
 let count=0; await assert.rejects(loadSheetListings({request:async()=>++count===1 ? registry([row('RideListingsScriptURL',feed)]) : new Response('<html>Sign in</html>',{headers:{'content-type':'text/html'}})}));
});

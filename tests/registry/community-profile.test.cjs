'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

function fixture() {
  const rows = [['Slug','ShopName','ShopType','Public','Extra'], ['existing','Example','Service','Yes','preserve']];
  const sheet = {
    getLastColumn: () => rows[0].length,
    getLastRow: () => rows.length,
    getRange(row,col,height=1,width=1) { return {
      getValues: () => Array.from({length:height},(_,r)=>Array.from({length:width},(_,c)=>rows[row-1+r]?.[col-1+c] ?? '')),
      setValues: values => { values.forEach((a,r)=>a.forEach((v,c)=>{rows[row-1+r][col-1+c]=v})); },
      setValue: value => { rows[row-1][col-1]=value; }
    }; },
    appendRow: values => rows.push(values)
  };
  const context=vm.createContext({SpreadsheetApp:{getActiveSpreadsheet:()=>({getSheetByName:()=>sheet}),flush(){}},LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})}});
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../../scripts/registry-apps-script.js'),'utf8'),context);
  return {context,rows};
}
test('community profile creation and edit preserve other registry data and allow clearing fields',()=>{
  const {context,rows}=fixture();
  const create=context.saveCommunityProfile_({Slug:'person-one',ShopName:'Person One',ShopType:'Person',Public:'Yes',PublicConsent:'Yes',CommunityFeatured:'Yes',PublicPhone:'1234567890'});
  assert.equal(create.ok,true);
  const idx=rows[0].indexOf('PublicPhone');assert.equal(rows[2][idx],'1234567890');
  const result=context.saveCommunityProfile_({row:2,originalSlug:'existing',Slug:'existing',ShopName:'Updated',ShopType:'Service',Public:'No',PublicConsent:'No',CommunityFeatured:'No',PublicPhone:''});
  assert.equal(result.ok,true);assert.equal(rows[1][4],'preserve');assert.equal(rows[1][idx],'');
});
test('community save rejects duplicate slugs, stale rows, and featured profiles without consent',()=>{
  const {context}=fixture();
  assert.equal(context.saveCommunityProfile_({Slug:'existing',ShopName:'Duplicate',ShopType:'Person'}).error,'duplicate_slug');
  assert.equal(context.saveCommunityProfile_({row:2,originalSlug:'wrong',Slug:'new',ShopName:'Name',ShopType:'Person'}).error,'stale_profile');
  assert.equal(context.saveCommunityProfile_({Slug:'fresh',ShopName:'Name',ShopType:'Person',Public:'Yes',CommunityFeatured:'Yes'}).error,'consent_required');
});

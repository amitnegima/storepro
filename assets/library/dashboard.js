var MASTER_SHEET_ID='1U1T-OS6xx3xRRn2O7KoTw8NE6C-IwrQs6r88sACpejo';
var EXPECTED_SCRIPT_VERSION=11;  // bump when the Apps Script needs redeploying
var SHEET_ID='',SCRIPT_URL='',SLUG='',DASH_TOKEN='';
var config={},members=[],plans=[];
var currentTab='Seats';
var openMemberId='';
var activeFilter='all';  // all | expiring | expired | s1 | s2 | full
var activeView=localStorage.getItem('dash_active_view')||'cards'; // 'cards' | 'list'
var activeSort=localStorage.getItem('dash_active_sort')||'seat'; // seat | expiry | name | amount
function setActiveSort_(v){activeSort=v;localStorage.setItem('dash_active_sort',v);renderActive();}
function applyActiveSort_(rows){
  if(activeSort==='expiry') return rows.slice().sort(function(a,b){var da=daysToExpiry(a),db=daysToExpiry(b);if(da==null&&db==null)return 0;if(da==null)return 1;if(db==null)return -1;return da-db;});
  if(activeSort==='name')   return rows.slice().sort(function(a,b){return (a.name||'').localeCompare(b.name||'');});
  if(activeSort==='amount') return rows.slice().sort(function(a,b){var sa=(parseFloat(b.totalpaid||0)||0)+(parseFloat(b.discount||0)||0);var sb=(parseFloat(a.totalpaid||0)||0)+(parseFloat(a.discount||0)||0);return sa-sb;});
  return rows.slice().sort(compareBySeatAsc_); // default: seat
}

function $(id){return document.getElementById(id)}
function E(s){return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;')}
function cfg(k,d){var v=config[(k||'').toLowerCase().replace(/\s+/g,'')];return v!=null&&v!==''?String(v):(d!==undefined?d:'')}
function isYes(k,d){return String(cfg(k,d||'no')).toLowerCase().indexOf('yes')===0}
function toast(msg,kind){var t=$('toast');t.className='toast '+(kind||'')+' show';t.innerHTML=(kind==='ok'?'<span class="toast-icon">✓</span>':kind==='err'?'<span class="toast-icon">✕</span>':'')+E(msg);clearTimeout(t._h);t._h=setTimeout(function(){t.className='toast '+(kind||'')},2400)}
function ini(n){return (n||'?').trim().split(/\s+/).map(function(p){return p[0]}).slice(0,2).join('').toUpperCase()}
function shiftIcon_(i,label){var l=(label||'').toLowerCase();if(/morning|subah|pratah/.test(l))return '🔆';if(/evening|sham|sandhya/.test(l))return '🌙';if(/night|raat|ratri/.test(l))return '🌑';if(i===1)return '🔆';if(i===2)return '🌙';if(i===3)return '🌑';return '⏰'}

// Friendly date — "2025-12-25" → "25 Dec 2025". Falls back to the original
// string when parsing fails so we never blank out values that came through
// in an unexpected shape.
function fmtDate(s){
  if(!s)return '';
  var str=String(s).trim();
  // Strip Sheets' "Date(yyyy,mm,dd)" form first
  var m=str.match(/^Date\((\d+),(\d+),(\d+)/);
  var d;
  if(m){d=new Date(parseInt(m[1],10),parseInt(m[2],10),parseInt(m[3],10))}
  else{d=new Date(str)}
  if(isNaN(d.getTime()))return str; // not a date — keep original (e.g. "soon")
  var months=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  return d.getDate()+' '+months[d.getMonth()]+' '+d.getFullYear();
}

function resolveSlug(){
  var qs=new URLSearchParams(location.search);var s=qs.get('store');if(s)return s.toLowerCase();
  var m=location.hostname.toLowerCase().match(/^([a-z0-9-]+)\.(?:storepro\.in|localhost)$/);
  if(m){var sub=m[1];if(!{www:1,admin:1,app:1,api:1}[sub])return sub}
  return '';
}

var _dashboardQueryId=0;
function gviz(sheetId,sheetName,cb,headers){
  var handler='storeProDashboardSheet'+(++_dashboardQueryId);
  var script=document.createElement('script'),done=false;
  function finish(response){
    if(done)return;
    done=true;clearTimeout(timer);delete window[handler];script.remove();cb(response);
  }
  var timer=setTimeout(function(){finish(null)},8000);
  window[handler]=finish;
  script.src='https://docs.google.com/spreadsheets/d/'+sheetId+'/gviz/tq?tqx='+encodeURIComponent('out:json;responseHandler:'+handler)+'&sheet='+encodeURIComponent(sheetName)+'&headers='+(headers===0?0:1)+'&_t='+Date.now();
  script.onerror=function(){finish(null)};
  document.body.appendChild(script);
}

function lookupTenant(slug,cb){
  gviz(MASTER_SHEET_ID,'Stores',function(r){
    if(!r||!r.table||!r.table.rows||r.table.rows.length<2){cb(false);return}
    var hr=r.table.rows[0],cols=[];if(hr&&hr.c)hr.c.forEach(function(c){cols.push(c&&c.v!=null?String(c.v).toLowerCase().trim().replace(/\s+/g,''):'')});
    for(var i=1;i<r.table.rows.length;i++){
      var row=r.table.rows[i],o={};cols.forEach(function(k,j){var c=row.c&&row.c[j];o[k]=c&&c.v!=null?String(c.v).trim():''});
      var rs=(o.slug||'').toLowerCase();
      if(rs===slug.toLowerCase()){SHEET_ID=o.sheetid||o.sheet||o.id||'';SCRIPT_URL=o.scripturl||o.script||'';if(SHEET_ID){cb(true,o);return}}
    }
    cb(false);
  },0);
}

function parseRows(r){
  if(!r||!r.table)return [];
  var cols=r.table.cols||[],rows=r.table.rows||[];
  var headers=[],colIndices=[];

  if(cols.length){
    var looksAuto=true;
    cols.forEach(function(c){
      var l=(c.label||'').trim();
      if(l&&!/^[A-Z]+$/.test(l))looksAuto=false;
    });
    if(looksAuto&&rows[0]){
      // Fallback: first data row is the header
      var hr=rows[0];
      if(hr.c)hr.c.forEach(function(c,i){
        var v=c?(c.f!=null?c.f:c.v||''):'';
        var h=String(v).toLowerCase().replace(/\s+/g,'');
        if(h){headers.push(h);colIndices.push(i);}
      });
      rows=rows.slice(1);
    } else {
      // Normal: use column labels — skip empty-header cols but track their index
      cols.forEach(function(c,i){
        var l=(c.label||'').trim().toLowerCase().replace(/\s+/g,'');
        if(l){headers.push(l);colIndices.push(i);}
      });
    }
  }

  return rows.map(function(row,idx){
    var o={};if(!row.c)return o;
    headers.forEach(function(h,j){
      var i=colIndices[j];
      var c=row.c[i];
      if(!c){o[h]='';return;}
      var v;
      if(c.f!=null){v=String(c.f);}
      else if(c.v!=null){v=String(c.v);}
      else{v='';}
      o[h]=v.trim();
    });
    return o;
  });
}

// ─── PIN gate ───
var pinInputs=Array.from(document.querySelectorAll('.pinDigits input'));
var pinChecking=false,pinAttempted=false,tenantRequest=null,pinConfigRequest=null;
var pinLibraryName='Library';

function pinNext(el,n){
  el.value=el.value.replace(/\D/g,'');
  el.classList.toggle('filled',!!el.value);
  if(!el.value)return;
  $('pinErr').textContent='';
  if(pinInputs.every(function(input){return input.value}))checkPin();
  else if(n<=4)$('p'+n).focus();
}
function pinBackspace(){
  for(var i=pinInputs.length-1;i>=0;i--){
    var el=pinInputs[i];
    if(el.value){el.value='';el.classList.remove('filled');el.focus();return;}
  }
}
function clearPinInputs_(){
  pinInputs.forEach(function(input){input.value='';input.classList.remove('filled');});
}
function getDashboardTenant_(){
  if(!tenantRequest){
    tenantRequest=new Promise(function(resolve){
      lookupTenant(SLUG,function(ok,row){resolve(ok?row:null)});
    }).then(function(row){
      if(row)loadPinBranding_(row);
      else tenantRequest=null;
      return row;
    });
  }
  return tenantRequest;
}
async function verifyDashboardLogin_(action,key,value){
  var controller=new AbortController();
  var timeout=setTimeout(function(){controller.abort()},12000);
  try{
    var response=await fetch(SCRIPT_URL+'?action='+action+'&'+key+'='+encodeURIComponent(value)+'&_t='+Date.now(),{signal:controller.signal});
    if(!response.ok)throw new Error('Login request failed');
    return await response.json();
  }finally{clearTimeout(timeout);}
}
async function checkPin(){
  if(pinChecking||DASH_TOKEN)return;
  var pin=pinInputs.map(function(input){return input.value}).join('');
  if(!/^\d{4}$/.test(pin))return;
  pinAttempted=true;
  pinChecking=true;
  pinInputs.forEach(function(input){input.disabled=true;});
  $('pinBackspaceBtn').disabled=true;
  $('pinErr').classList.add('checking');
  $('pinErr').textContent='Checking PIN…';
  try{
    if(!SLUG){$('pinErr').textContent='Open the dashboard link for your library.';return;}
    var tenant=await getDashboardTenant_();
    if(!tenant){$('pinErr').textContent='Library unavailable. Check the link or try again.';return;}
    if(!SCRIPT_URL){$('pinErr').textContent='Dashboard access has not been set up.';return;}
    var result=await verifyDashboardLogin_('verifyPin','pin',pin);
    if(result&&result.ok===false){$('pinErr').textContent='Incorrect PIN. Try again.';return;}
    if(!result||result.ok!==true||typeof result.token!=='string'||!result.token)throw new Error('Missing dashboard session');
    openDashboard_(result.token);
  }catch(e){
    $('pinErr').textContent='Could not verify your PIN. Try again.';
  }finally{
    clearPinInputs_();
    pinChecking=false;
    pinInputs.forEach(function(input){input.disabled=false;});
    $('pinBackspaceBtn').disabled=false;
    $('pinErr').classList.remove('checking');
    if(!DASH_TOKEN)$('p1').focus();
  }
}
function showDashboardHome_(name){
  $('hdrName').textContent=name;
  if($('main').style.display==='block')return;
  $('hdrGreeting').textContent=getGreeting();
  $('hdr').style.display='block';
  $('main').style.display='block';
  $('pinScreen').style.display='none';
  $('pinErr').textContent='';
  goTab('Seats',true);
  setDashboardLoadStatus_('Loading dashboard…',false);
  $('main').focus({preventScroll:true});
}
function openDashboard_(token,productsRequest,expiresAt){
  DASH_TOKEN=token;
  try{sessionStorage.setItem('dash_tok_'+SHEET_ID,token)}catch(e){}
  startInactivityWatch(expiresAt);
  saveDashboardResume_();
  showDashboardHome_(pinLibraryName);
  loadAll(productsRequest);
}
function showPinGate_(message){
  setDashboardLoadStatus_('',false);
  setMemberActivityOpen_(false);
  ['hdr','main','splash'].forEach(function(id){$(id).style.display='none';});
  clearPinInputs_();
  $('pinErr').textContent=message||'';
  $('pinScreen').style.display='flex';
  $('p1').focus();
}
function clearDashboardSession_(sheetId){
  try{
    sessionStorage.removeItem('dash_resume_'+SLUG);
    if(sheetId)sessionStorage.removeItem('dash_tok_'+sheetId);
  }catch(e){}
}
function logout(message){
  DASH_TOKEN='';
  clearDashboardSession_(SHEET_ID);
  clearTimeout(_inactivityTimer);
  _inactivityTimer=null;
  inactivityDeadline=0;
  $('hdrSession').hidden=true;
  clearInterval(pollTimer);
  dashboardLoadId++;
  closeSheet();
  closeMemberCard_();
  if(typeof closeAttendance_==='function')closeAttendance_();
  if(typeof clearAttendancePage_==='function')clearAttendancePage_();
  closeReceipt_();
  if($('cycleRevenuePrompt').open)$('cycleRevenuePrompt').close();
  if($('revenueExportOptions')?.open)$('revenueExportOptions').close();
  if($('cmpPopup')?.open)closeCmpPopup();
  document.body.classList.remove('dash-ready');
  showPinGate_(message);
}

var _inactivityTimer=null,inactivityDeadline=0;
var INACTIVITY_MS=60*60*1000;
var dashboardExpiryFormat=new Intl.DateTimeFormat('en-IN',{hour:'numeric',minute:'2-digit',hour12:true});
function expireInactiveSession_(){
  if(!DASH_TOKEN||!inactivityDeadline||Date.now()<inactivityDeadline)return false;
  logout('Signed out due to inactivity. Enter your PIN.');
  return true;
}
function scheduleInactivityCheck_(){
  _inactivityTimer=setTimeout(function(){
    _inactivityTimer=null;
    if(!expireInactiveSession_()&&DASH_TOKEN)scheduleInactivityCheck_();
  },Math.max(0,inactivityDeadline-Date.now()));
}
function setInactivityDeadline_(deadline){
  inactivityDeadline=deadline;
  if(_inactivityTimer===null)scheduleInactivityCheck_();
  var badge=$('hdrSession'),time=$('hdrSignOutTime');
  var minute=String(Math.floor(deadline/60000));
  if(time.dataset.minute!==minute){
    var date=new Date(Number(minute)*60000);
    time.dataset.minute=minute;
    time.dateTime=date.toISOString();
    time.textContent=dashboardExpiryFormat.format(date);
  }
  badge.hidden=false;
}
function resetInactivityTimer(){
  if(!DASH_TOKEN||expireInactiveSession_())return;
  setInactivityDeadline_(Date.now()+INACTIVITY_MS);
}
function startInactivityWatch(expiresAt){
  // Count scroll input without extending the session during scroll restoration.
  ['mousemove','mousedown','keydown','touchstart','wheel','click'].forEach(function(evt){
    document.addEventListener(evt,resetInactivityTimer,{passive:true});
  });
  setInactivityDeadline_(expiresAt??Date.now()+INACTIVITY_MS);
}
document.addEventListener('visibilitychange',expireInactiveSession_);
window.addEventListener('pageshow',expireInactiveSession_);
function saveDashboardResume_(){
  if(!DASH_TOKEN)return;
  try{
    sessionStorage.setItem('dash_resume_'+SLUG,JSON.stringify({
      sheetId:SHEET_ID,name:pinLibraryName,expiresAt:inactivityDeadline
    }));
  }catch(e){}
}
window.addEventListener('pagehide',saveDashboardResume_);

function getDashboardResume_(){
  try{
    var resume=JSON.parse(sessionStorage.getItem('dash_resume_'+SLUG));
    if(!resume||typeof resume.sheetId!=='string'||!resume.sheetId)return null;
    if(!Number.isFinite(resume.expiresAt)||resume.expiresAt<=Date.now()){
      clearDashboardSession_(resume.sheetId);
      return null;
    }
    return sessionStorage.getItem('dash_tok_'+resume.sheetId)?resume:null;
  }catch(e){return null;}
}

async function tryAutoUnlock(){
  var resume=getDashboardResume_();
  if(resume){
    if(typeof resume.name==='string'&&resume.name)pinLibraryName=resume.name;
    showDashboardHome_(pinLibraryName);
  }
  var homeVisible=$('main').style.display==='block';
  if(homeVisible)setDashboardLoadStatus_('Loading dashboard…',false);
  else showPinGate_();
  if(!SLUG)return;
  var tenant=await getDashboardTenant_();
  if(pinAttempted)return;
  if(!tenant){
    if(homeVisible)setDashboardLoadStatus_('Could not reconnect to your library.',true);
    return;
  }
  if(resume&&(resume.sheetId!==SHEET_ID||!SCRIPT_URL)){
    clearDashboardSession_(resume.sheetId);
    showPinGate_('Sign in again to open this dashboard.');
    return;
  }
  if(!SCRIPT_URL)return;
  var token='';try{token=sessionStorage.getItem('dash_tok_'+SHEET_ID)||''}catch(e){}
  if(!token){if(homeVisible)showPinGate_('Session expired. Enter your PIN.');return;}
  showDashboardHome_(pinLibraryName);
  var productsRequest=readDashboardSheet_('Products');
  try{
    var result=await verifyDashboardLogin_('verifyToken','token',token);
    if(pinAttempted)return;
    if((resume&&resume.expiresAt<=Date.now())||(result&&(result.ok===false||result.legacy))){
      clearDashboardSession_(SHEET_ID);
      showPinGate_('Session expired. Enter your PIN.');
    }else if(result&&result.ok===true){
      openDashboard_(token,productsRequest,resume?.expiresAt);
      clearPinInputs_();
    }else throw new Error('Missing session status');
  }catch(e){
    setDashboardLoadStatus_('Could not reconnect to the dashboard.',true);
  }
}

function loadPinBranding_(row){
  var ownerName=row.ownername||'';
  var regName=row.shopname||row.name||pinLibraryName;
  var regPhone=row.ownerphone||row.whatsapp||'';
  var regAddress=row.address||'';
  var regLogo=row.logo||row.logourl||'';
  var regTiming=row.businesshours||row.timing||'';

  function applyPin(name,tagline,timing,phone,address,logo){
    var pinAddress=$('pinAddress');
    pinLibraryName=name;
    $('pinShopName').textContent=pinAddress?name:name+' Dashboard';
    if($('main').style.display==='block'&&!document.body.classList.contains('dash-ready'))$('hdrName').textContent=name;
    $('pinShopTag').textContent=ownerName?(pinAddress?ownerName:'👤 '+ownerName):tagline;
    $('pinLogo').style.backgroundImage=logo?'url('+JSON.stringify(logo)+')':'';
    $('pinLogo').textContent=logo?'':(name.match(/[A-Z]/g)||['L']).slice(0,2).join('');
    $('pinStatTimingV').textContent=timing;
    $('pinStatTiming').style.display=timing?'block':'none';
    $('pinStatPhoneV').textContent=phone;
    $('pinStatPhone').style.display=phone?'block':'none';
    var visibleStats=Number(!!timing)+Number(!!phone);
    $('pinStatSeats').style.display='none';
    $('pinStatsRow').style.display=visibleStats?'grid':'none';
    $('pinStatsRow').style.gridTemplateColumns=visibleStats===2?'1fr 1fr':'1fr';
    if(pinAddress){
      pinAddress.textContent=address;
      $('pinInfoChips').hidden=!address;
    }else{
      $('pinInfoChips').innerHTML=address?'<span class="pin-chip">📍 '+E(address)+'</span>':'';
    }
  }

  applyPin(regName,'',regTiming,regPhone,regAddress,regLogo);
  pinConfigRequest=readDashboardSheet_('Config').then(function(response){
    if(!response){pinConfigRequest=null;return null;}
    var settings=dashboardConfig_(response);
    applyPin(
      settings.shopname||regName,
      settings.tagline||'',
      settings.timing||regTiming,
      settings.phone||settings.whatsapp||regPhone,
      settings.address||regAddress,
      settings.logourl||regLogo
    );
    return response;
  });
}

function sendCmd(params,cb,requireResponse,signal){
  var body=Object.assign({token:DASH_TOKEN},params);
  fetch(SCRIPT_URL,{method:'POST',redirect:'follow',signal:signal,body:JSON.stringify(body),headers:{'Content-Type':'text/plain;charset=utf-8'}})
    .then(function(r){
      if(requireResponse&&!r.ok)throw new Error('HTTP '+r.status);
      return r.text().then(function(t){try{return JSON.parse(t)}catch(e){return t}});
    })
    .then(null,function(){
      if(requireResponse)return {error:'The server response could not be confirmed. Please retry.'};
      var qs=Object.keys(body).map(function(k){return encodeURIComponent(k)+'='+encodeURIComponent(body[k]||'')}).join('&');
      new Image().src=SCRIPT_URL+'?'+qs;
      return new Promise(function(resolve){setTimeout(function(){resolve('ok')},1500)});
    })
    .then(function(res){if(cb)cb(res)});
}

function dashboardConfig_(response){
  var settings={};
  parseRows(response).forEach(function(row){
    var keys=Object.keys(row);
    var key=row.key||row.config||row[keys[0]]||'',value=row.value||row[keys[1]]||'';
    key=key.toLowerCase().replace(/\s+/g,'');
    if(key&&key!=='dashboardpin')settings[key]=value;
  });
  return settings;
}
function readDashboardSheet_(name){
  return new Promise(function(resolve){
    gviz(SHEET_ID,name,function(response){
      resolve(response&&response.status!=='error'&&response.table?response:null);
    });
  });
}
function setDashboardLoadStatus_(message,retry){
  var status=$('dashLoadStatus');
  status.hidden=!message;
  status.toggleAttribute('data-load-error',retry);
  $('dashLoadMessage').textContent=message;
  $('dashLoadRetry').hidden=!retry;
  document.body.classList.toggle('dash-preview',!!message);
  var ready=document.body.classList.contains('dash-ready');
  ['navSb','tabs','dsLeft','dsRight'].forEach(function(id){$(id).inert=!ready;});
}
var dashboardLoadId=0;
function retryDashboardLoad_(){
  if(DASH_TOKEN)loadAll();
  else tryAutoUnlock();
}
async function loadAll(productsRequest){
  if(!DASH_TOKEN)return;
  var loadId=++dashboardLoadId;
  var refreshing=document.body.classList.contains('dash-ready');
  if(!refreshing)setDashboardLoadStatus_('Loading dashboard…',false);

  var configRequest=pinConfigRequest;
  pinConfigRequest=null;
  var responses=await Promise.all([
    configRequest||readDashboardSheet_('Config'),
    productsRequest||readDashboardSheet_('Products'),
    readDashboardSheet_('Members')
  ]);
  if(loadId!==dashboardLoadId)return;

  if(responses.includes(null)){
    $('splash').style.display='none';
    if(refreshing)toast('Could not refresh dashboard data. Try again.','err');
    else setDashboardLoadStatus_('Could not load dashboard data.',true);
    return;
  }

  config=dashboardConfig_(responses[0]);
  plans=parseRows(responses[1]);
  plans.forEach(function(plan){
    var raw=String(plan.locked||plan.lock||plan.disabled||plan.unavailable||'').toLowerCase().trim();
    plan.locked=/^(yes|true|1|locked)$/.test(raw);
  });
  members=parseRows(responses[2]);
  _memberSig=JSON.stringify(members);
  render();
  // Check that the deployed Apps Script is recent enough. If not, surface a
  // toast so the shopkeeper knows to redeploy — out-of-date scripts can quietly
  // skip the approval flow and write members as Active.
  fetch(SCRIPT_URL+'?action=version&_t='+Date.now())
    .then(function(r){return r.json()})
    .then(function(d){
      if(loadId!==dashboardLoadId)return;
      var v=d&&d.version||0;
      if(v<EXPECTED_SCRIPT_VERSION){
        toast('Update Apps Script v'+v+' for the current floor settings and seat moves.','err');
        setTimeout(function(){if(loadId===dashboardLoadId)toast('⚠ Apps Script is outdated (v'+v+'). Redeploy required.','err')},5000);
      }else{
        console.log('[dash] script version ok',v);
      }
    })
    .catch(function(){console.warn('[dash] could not check script version')});
}
function reloadAll(){
  if(!DASH_TOKEN)return;
  if(document.body.classList.contains('dash-ready')){
    updateFestivalSplash_(SLUG,cfg('festivaltheme','auto'),cfg('festivalenddate',''));
    $('splashMsg').textContent='Refreshing…';
    $('splash').style.display='flex';
  }
  loadAll();
}
function applyTheme(dark){
  document.documentElement.setAttribute('data-theme',dark?'dark':'');
  var btn=$('hdrThemeBtn'),tb=$('themeToggleBtn'),ic=$('themeIconCard');
  if(btn){
    if(btn.hasAttribute('aria-pressed'))btn.setAttribute('aria-pressed',String(dark));
    else btn.textContent=dark?'☀️':'🌙';
  }
  if(tb){
    tb.textContent=dark?'Dark':'Light';
    if(tb.hasAttribute('aria-pressed'))tb.setAttribute('aria-pressed',String(dark));
  }
  if(ic)ic.textContent=dark?'☀️':'🌙';
}
function toggleTheme(){
  var dark=document.documentElement.getAttribute('data-theme')==='dark';
  var next=!dark;
  localStorage.setItem('dash_theme',next?'dark':'light');
  applyTheme(next);
}
(function(){applyTheme(localStorage.getItem('dash_theme')==='dark');})()
function stylePreferenceKey_(){
  return document.documentElement.dataset.layout==='bookmax'?'dash_bookmax_style':'dash_style';
}
function savedStyle_(){
  try{return localStorage.getItem(stylePreferenceKey_())||''}catch(e){return ''}
}
function applyStyle(v){
  var root=document.documentElement;
  var bookMax=root.dataset.layout==='bookmax';
  if(v!=='blue'&&!(bookMax&&v==='bookmax'))v='';
  if(v||bookMax)root.setAttribute('data-style',v||'teal');else root.removeAttribute('data-style');
  ['--brand','--grad-1','--brand-rgb'].forEach(function(k){root.style.removeProperty(k)});
  if(!v&&!bookMax)applyBrandColor_();
  var tc=document.querySelector('meta[name="theme-color"]');if(tc)tc.setAttribute('content',v==='blue'?'#0866b0':v==='bookmax'?'#204ff5':'#0f766e');
  [[$('styleBtnTeal'),!v],[$('styleBtnBlue'),v==='blue'],[$('styleBtnBookMax'),v==='bookmax']].forEach(function(x){
    if(!x[0])return;
    if(root.dataset.layout!=='standard'){
      x[0].style.background=x[1]?'var(--brand)':'var(--card)';
      x[0].style.color=x[1]?'#fff':'var(--ink-2)';
      x[0].style.borderColor=x[1]?'var(--brand)':'var(--line-dk)';
    }
    x[0].setAttribute('aria-pressed',x[1]?'true':'false');
  });
}
function setStyle_(v){
  try{localStorage.setItem(stylePreferenceKey_(),v)}catch(e){}
  applyStyle(v);
}
function applyBrandColor_(){
  if(document.documentElement.getAttribute('data-style'))return;
  var brand=cfg('brandcolor','');
  if(!/^#[0-9a-f]{6}$/i.test(brand))return;
  var st=document.documentElement.style;
  st.setProperty('--brand',brand);
  st.setProperty('--grad-1',brand);
  st.setProperty('--brand-rgb',parseInt(brand.slice(1,3),16)+','+parseInt(brand.slice(3,5),16)+','+parseInt(brand.slice(5,7),16));
  var tc=document.querySelector('meta[name="theme-color"]');if(tc)tc.setAttribute('content',brand);
}
(function(){
  var v=savedStyle_();
  if(document.documentElement.dataset.layout==='bookmax')applyStyle(v);
  else if(v==='blue')document.documentElement.setAttribute('data-style','blue');
})();
function toggleMaintenanceMode(){
  var isOn=cfg('maintenancemode','no').toLowerCase()==='yes';
  var next=isOn?'no':'yes';
  if(!confirm((isOn?'Turn OFF maintenance mode? Students can enroll again.':'Turn ON maintenance mode? Students will see a maintenance page.'))){return}
  saveCfg('MaintenanceMode',next,true);
  toast(next==='yes'?'🔧 Maintenance mode ON — enrollment paused':'✅ Maintenance mode OFF — enrollment open',next==='yes'?'':'ok');
  updateMaintBtn_();
}
function updateMaintBtn_(){
  var btn=$('hdrMaintBtn');if(!btn)return;
  var isOn=cfg('maintenancemode','no').toLowerCase()==='yes';
  btn.style.background=isOn?'#fef3c7':'';
  btn.style.color=isOn?'#92400e':'';
  btn.style.border=isOn?'1.5px solid #fde68a':'';
  btn.title=isOn?'Maintenance mode ON — click to turn off':'Turn on maintenance mode';
}

// ─── Silent auto-refresh (so the shopkeeper sees new enrollments while
// the student is still at the counter — no manual reload needed). Plays a
// soft chime and flashes the sticky bar when the pending count goes up. ───
var POLL_INTERVAL=60000, lastPendingCount=0, pollTimer=null, audioPrimed=false;

function primeAudio(){
  // Browsers block audio until a user gesture. Wire ANY tap to unlock it.
  if(audioPrimed)return;audioPrimed=true;
  try{var Ctx=window.AudioContext||window.webkitAudioContext;if(!Ctx)return;
    var c=new Ctx();var o=c.createOscillator(),g=c.createGain();o.connect(g);g.connect(c.destination);
    g.gain.setValueAtTime(0,c.currentTime);o.start();o.stop(c.currentTime+0.01);window._dashCtx=c;
  }catch(e){}
}
document.addEventListener('click',primeAudio,{once:false,capture:true});

function chime(){
  try{
    var c=window._dashCtx||new (window.AudioContext||window.webkitAudioContext)();
    [880,1320].forEach(function(freq,i){
      var o=c.createOscillator(),g=c.createGain();
      o.connect(g);g.connect(c.destination);
      o.frequency.value=freq;o.type='sine';
      var start=c.currentTime+i*0.12;
      g.gain.setValueAtTime(0.0001,start);
      g.gain.exponentialRampToValueAtTime(0.18,start+0.02);
      g.gain.exponentialRampToValueAtTime(0.0001,start+0.32);
      o.start(start);o.stop(start+0.35);
    });
  }catch(e){console.log('[dash] chime blocked',e)}
}

var _memberSig='';
function startPolling(){
  if(pollTimer)clearInterval(pollTimer);
  pollTimer=setInterval(silentRefresh,POLL_INTERVAL);
}
function silentRefresh(){
  if(document.hidden||!DASH_TOKEN)return;
  watchCycleRollover_();
  if($('sheet').classList.contains('show'))return; // don't disturb an open sheet
  gviz(SHEET_ID,'Config',function(r){
    var floorSettingsChanged=false;
    if(r&&r.table){
      var freshSettings=dashboardConfig_(r);
      var seatSettings=['floors','floor1locked','floor1lockmessage','floor1name','defaultfloorseats','seatcapacity','seatprefix','blockedseats','halfshiftseats','lockedshifts'];
      if(standardSeatLayout)seatSettings.push('enableshifts','enablefullday','shiftcount','shift1label','shift2label','shift3label','shift4label','shift1time','shift2time','shift3time','shift4time','fulldaylabel');
      seatSettings.forEach(function(key){
        if((config[key]||'')!==(freshSettings[key]||'')){
          config[key]=freshSettings[key]||'';
          floorSettingsChanged=true;
        }
      });
    }
    gviz(SHEET_ID,'Members',function(rm){
      var fresh=rm&&rm.table?parseRows(rm):members;
      var sig=JSON.stringify(fresh);
      if(sig===_memberSig&&!floorSettingsChanged)return;
      var pendBefore=pendingMembers().length;
      _memberSig=sig;members=fresh;
      if(pendingMembers().length>pendBefore){chime();flashSticky()}
      var _sy=window.scrollY;
      if(floorSettingsChanged)refreshFloorViews_();
      else{renderOccupancy();renderSeats();if(currentTab==='Insights')renderInsights();}
      renderPending();renderSticky();renderMemberSummaries_();
      if(currentTab==='Active')renderActive();
      window.scrollTo({top:_sy,behavior:'instant'});
    });
  });
}
function flashSticky(){}
function renderSticky(){}

var ICO_={
  'arrow-right':'<path d="M4 12h15m-6-6 6 6-6 6"/>',
  'chevron-down':'<path d="m6 9 6 6 6-6"/>',
  search:'<circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 4 4"/>',
  download:'<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>',
  id:'<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8.5" cy="10" r="1.5"/><path d="M6 16v-.5a2.5 2.5 0 0 1 5 0v.5m3-6h4m-4 4h4"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  gift:'<rect x="4" y="8" width="16" height="4" rx="1"/><path d="M6 12v8h12v-8M12 8v12m0-12H8a2 2 0 1 1 2-2zm0 0h4a2 2 0 1 0-2-2z"/>',
  floor:'<path d="m3 8 9-5 9 5-9 5-9-5Zm0 4 9 5 9-5M3 16l9 5 9-5"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/>',
  camera:'<path d="M4 7h4l2-3h4l2 3h4a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z"/><circle cx="12" cy="13" r="3"/>',
  columns:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M9 5v14m6-14v14"/>',
  grid:'<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  list:'<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  seat:'<rect x="7" y="3" width="5" height="9" rx="1.6"/><path d="M8 12v2.2h10M10 14.2V21M17 14.2V21"/>',
  free:'<circle cx="12" cy="12" r="9"/><path d="M8 12.5l3 3 5-6"/>',
  expiring:'<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17v.4"/>',
  expired:'<circle cx="12" cy="12" r="9"/><path d="M9 9l6 6M15 9l-6 6"/>',
  cash:'<path d="M7 5h10M7 9h10M7 5c6 0 7 2.2 7 4s-1.200 4-7 4l7 7"/>',
  hourglass:'<path d="M7 3h10M7 21h10M8 3c0 5 8 5 8 9s-8 4-8 9M16 3c0 5-8 5-8 9s8 4 8 9"/>',
  sun:'<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6L7 7M17 17l1.400 1.400M18.400 5.600L17 7M7 17l-1.400 1.400"/>',
  moon:'<path d="M20 14.500A8 8 0 1 1 9.500 4a6.500 6.500 0 0 0 10.500 10.500z"/>',
  night:'<path d="M20 14.500A8 8 0 1 1 9.500 4a6.500 6.500 0 0 0 10.500 10.500z"/><path d="M16 4v3M14.500 5.500h3"/>',
  fullday:'<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2"/><circle cx="12" cy="12" r="9"/>',
  phone:'<path d="M5 4h4l2 5-2.500 1.500a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>',
  calendar:'<rect x="3" y="5" width="18" height="16" rx="2.500"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  users:'<circle cx="9" cy="8" r="3.200"/><path d="M3 20c0-3.500 2.800-6 6-6s6 2.500 6 6M16 5.200a3.200 3.200 0 0 1 0 5.800M18 14.500c1.800.8 3 2.800 3 5.500"/>'
};
function ico_(n,sz){return '<svg viewBox="0 0 24 24" width="'+(sz||20)+'" height="'+(sz||20)+'" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="flex-shrink:0">'+(ICO_[n]||'')+'</svg>';}
function shiftSvg_(i,label){var l=(label||'').toLowerCase();if(/morning|subah|pratah/.test(l))return ico_('sun',16);if(/evening|sham|sandhya/.test(l))return ico_('moon',16);if(/night|raat|ratri/.test(l))return ico_('night',16);if(i===1)return ico_('sun',16);if(i===2)return ico_('moon',16);if(i===3)return ico_('night',16);return ico_('hourglass',16)}
function render(){
  document.title=cfg('shopname','Library')+' · Dash';
  var ownerName=cfg('shopkeepername','')||cfg('ownername','')||(/study\s*point/i.test(cfg('shopname',''))?'Kailash Rawat':'');
  var shopName=cfg('shopname','Library');
  $('hdrName').textContent=shopName;
  updateFestivalGreeting_();
  $('hdrGreeting').innerHTML=E(getGreeting())+(ownerName?'<span class="hdr-owner"><span class="hdr-owner-av">'+E(ini(ownerName).charAt(0))+'</span>'+E(ownerName)+'</span>':'');
  var act=activeMembers(),pend=pendingMembers();
  var timing=cfg('timing','');
  var phone=cfg('shopkeeperphone','')||cfg('phone','');
  var meta=act.length+' active'+(pend.length?' · '+pend.length+' pending':'')+' · '+totalSeats_()+' seats';
  if(timing)meta+=' · '+timing;
  $('hdrMeta').textContent=meta;
  var phoneEl=$('hdrPhone');
  if(phoneEl){if(phone){phoneEl.href='tel:'+phone.replace(/\D/g,'');phoneEl.innerHTML=ico_('phone',12)+E(phone);phoneEl.style.display='inline-flex'}else{phoneEl.style.display='none';}}

  var seatStats='<div class="header-seat-counts" id="headerSeatCounts"></div>';
  if(!standardSeatLayout){
    var cap=totalSeats_();
    var holding=holdingMembers(),occupied=new Set(holding.map(function(m){return m.seat;}).filter(Boolean)).size;
    var free=Math.max(0,cap-occupied);
    var full=holding.filter(function(m){return (m.shift||'').toUpperCase()==='FULL';}).length;
    var parts=[];
    for(var i=1;i<=Math.min(4,Math.max(1,parseInt(cfg('shiftcount','2'),10)||2));i++){
      var taken=holding.filter(function(m){return (m.shift||'').toUpperCase()==='S'+i;}).length;
      parts.push(cfg('shift'+i+'label','Shift '+i)+': '+Math.max(0,cap-taken-full));
    }
    seatStats=pill_('',ico_('seat'),occupied+' / '+cap,'Occupied')+
      pill_('sp-ok',ico_('free'),free+' full','Full seats free',null,'Seats with no member in any shift: '+free+'. Free by shift (seats not booked in that shift, including full-day members): '+parts.join(' · '));
  }
  var expSoon=act.filter(function(m){var d=daysToExpiry(m);return d!=null&&d>=0&&d<=3}).length;
  var expired=act.filter(function(m){var d=daysToExpiry(m);return d!=null&&d<0}).length;
  var cur=cfg('currency','₹');
  var _hdrCycle=billingCycle_();
  var _hdrBk=cycleBooked_(cycleEnrolled_(_hdrCycle));
  var totalRev=_hdrBk.paid;
  function pill_(cls,ic,val,lbl,action,tooltip){
    var tag=action?'button':'div';
    return '<'+tag+' class="hdr-stat-pill '+cls+'" title="'+E(tooltip||lbl)+'"'+(action?' type="button" '+action:'')+'>'+
      '<span class="sp-ic">'+ic+'</span><span class="sp-body"><span class="sp-val">'+E(val)+'</span><span class="sp-lbl">'+E(lbl)+'</span></span></'+tag+'>';
  }
  var statsEl=$('hdrStats');
  if(statsEl) statsEl.innerHTML=
    seatStats+
    (pend.length?pill_('sp-hold',ico_('hourglass'),pend.length+' pending','Approvals','onclick="goTab(\'Active\');scrollToPending()"'):'')+
    (expSoon?pill_('sp-warn sp-link',ico_('expiring'),expSoon+' expiring','Within 3 days','onclick="pillGo_(\'dsExpiringCard\',\'expiring\')"','Members expiring within 3 days — click to view'):'')+
    (expired?pill_('sp-err sp-link',ico_('expired'),expired+' expired','Expired','onclick="pillGo_(\'dsExpiredCard\',\'expired\')"','Expired members — click to view'):'')+
    pill_('sp-hide-md sp-link',ico_('cash'),cur+Math.round(totalRev).toLocaleString('en-IN'),'Cycle received','onclick="goTab(\'Insights\')"','Received this cycle ('+fmtMD_(_hdrCycle.start)+' – '+fmtMD_(_hdrCycle.end)+'): '+cur+Math.round(_hdrBk.paid).toLocaleString('en-IN')+' · Pending: '+cur+Math.round(_hdrBk.pending).toLocaleString('en-IN')+' · Booked: '+cur+Math.round(_hdrBk.booked).toLocaleString('en-IN')+' — click for details');
  applyBrandColor_();
  applyStyle(savedStyle_());
  var logo=cfg('logourl','');
  var defLogo='logo-study-point-mark.svg';
  $('hdrLogo').innerHTML='<img src="'+E(logo||defLogo)+'" alt="" style="width:100%;height:100%;object-fit:cover">';
  if($('navLogo'))$('navLogo').innerHTML='<img src="'+E(logo||defLogo)+'" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:11px">';

  if(pend.length){$('hdrPendingBtn').style.display='flex';$('hdrPendingBtn').classList.add('has-pending');$('hdrPendingBadge').textContent=pend.length;$('tabActiveDot').classList.add('show');$('tabSeatsDot').classList.add('show')}
  else {$('hdrPendingBtn').style.display='none';$('hdrPendingBtn').classList.remove('has-pending');$('tabActiveDot').classList.remove('show');$('tabSeatsDot').classList.remove('show')}

  renderOccupancy();renderSeatsHero();renderSeats();renderActiveHero();renderActive();renderPending();renderSticky();renderInsights();renderSettings();renderHistoryBlock();updateMaintBtn_();
  if(typeof syncAttendanceTab_==='function')syncAttendanceTab_();
  if(!$('memberActivity')&&window.innerWidth>=1120){$('dsLeft').style.display='block';$('dsRight').style.display='block';}
  renderMemberSummaries_();
  lastPendingCount=pendingMembers().length;
  startPolling();
  setTimeout(function(){if(DASH_TOKEN)loadComplaints_();},1800);
  setTimeout(function(){
    if(!DASH_TOKEN)return;
    showCycleRevenuePrompt_(false);
    checkCycleRollover_();
    loadRevHistory_(function(){renderRevTrend_();renderSeatsHero();});
  },2200);

  $('hdr').style.display='block';$('main').style.display='block';
  if(window.innerWidth<1120)$('tabs').style.display='flex';else $('tabs').style.display='none';
  $('fab').style.display='flex';
  if(window.innerWidth>=1120&&$('navSb'))$('navSb').style.display='flex';
  document.body.classList.add('dash-ready');
  setDashboardLoadStatus_('',false);
  syncSeatMapOverflow_();
  $('splash').style.display='none';
  if(typeof openAttendanceFromCard_==='function')openAttendanceFromCard_();
  if(typeof prefetchAttendance_==='function')prefetchAttendance_();
}

function activeMembers(){return members.filter(function(m){return (m.status||'').trim().toLowerCase()==='active'})}
function pendingMembers(){return members.filter(function(m){return (m.status||'').trim().toLowerCase()==='pending'})}
function holdingMembers(){return members.filter(function(m){return /^(active|pending)$/i.test((m.status||'').trim())})}
function floorList_(){
  var list=[{n:1,name:cfg('floor1name','Floor 1'),count:Math.max(0,parseInt(cfg('seatcapacity','40'),10)||40),
    locked:cfg('floor1locked')==='1',message:cfg('floor1lockmessage','Closed')}];
  var def=Math.max(1,parseInt(cfg('defaultfloorseats','60'),10)||60);
  String(cfg('floors','')).split('|').forEach(function(p){
    var a=p.split('~');var n=parseInt(a[0],10);
    if(!n||n<2)return;
    var c=parseInt(a[2],10);
    var locked=a[3]==='1'||(!a[3]&&n===2&&/^study-point(?:-library)?$/i.test(cfg('slug',SLUG)));
    list.push({n:n,name:(a[1]||'').trim()||('Floor '+n),count:c>0?c:def,locked:locked,message:a[4]||'Coming soon'});
  });
  return list;
}
function openFloors_(){return floorList_().filter(function(f){return !f.locked})}
function isLastOpenFloor_(floors,floor){return !floor.locked&&!floors.some(function(other){return other.n!==floor.n&&!other.locked})}
function totalSeats_(){return openFloors_().reduce(function(s,f){return s+f.count},0)}
function floorSeatId_(f,i){return f.n===1?cfg('seatprefix','S')+i:'F'+f.n+'_'+i}
function allSeatIds_(){var a=[];openFloors_().forEach(function(f){for(var i=1;i<=f.count;i++)a.push(floorSeatId_(f,i))});return a}
function floorOfSeat_(id){var m=String(id||'').trim().match(/^F(\d+)_\d+$/i);return m?parseInt(m[1],10):1}
function reportFloorNo_(id){return String(id??'').trim()?floorOfSeat_(id):null;}
function reportSeatLabel_(id){var floor=reportFloorNo_(id);return floor===null?'':id+' · Floor '+floor;}
function floorNameForSeat_(id){
  if(!String(id||'').trim())return '';
  var number=floorOfSeat_(id),floor=floorList_().find(function(f){return f.n===number});
  return floor?floor.name:'Floor '+number;
}
function seatNumOf_(id){var m=String(id||'').match(/(\d+)\D*$/);return m?parseInt(m[1],10):0}
function floorsToCfg_(list){return list.filter(function(f){return f.n>=2}).map(function(f){return f.n+'~'+String(f.name).replace(/[|~]/g,' ')+'~'+f.count+'~'+(f.locked?'1':'0')+'~'+String(f.message||'').replace(/[|~]/g,' ')}).join('|')}
function persistFloors_(list,message){
  var value=floorsToCfg_(list);
  sendCmd({action:'updateConfig',key:'Floors',value:value},function(res){
    if(res==='updated'||res==='inserted'){config.floors=value;if(message)toast(message,'ok');}
    else toast(floorCommandError_(res),'err');
    refreshFloorViews_();
  },true);
}
function refreshFloorViews_(){
  try{renderOccupancy()}catch(e){}
  try{renderSeats()}catch(e){}
  try{renderSeatsHero()}catch(e){}
  if(currentTab==='Insights')renderInsights();
  var el=$('setShifts');if(el)el.innerHTML=buildShiftsCard_();
}
var seatFloor=parseInt(localStorage.getItem('dash_seat_floor')||'1',10)||1;
function currentFloor_(){var l=openFloors_();return l.filter(function(f){return f.n===seatFloor})[0]||l[0]}
function setSeatFloor_(n){
  seatFloor=n;
  try{localStorage.setItem('dash_seat_floor',n)}catch(e){}
  var restore=standardSeatLayout&&$('seatControls').contains(document.activeElement);
  renderSeatsModern();
  if(restore)$('seatControls').querySelector('.fl-tab.act')?.focus({preventScroll:true});
}
function floorOccupied_(f){
  var seen={};holdingMembers().forEach(function(m){if(m.seat&&floorOfSeat_(m.seat)===f.n)seen[m.seat]=true});
  return Object.keys(seen).length;
}
function buildFloorTabs_(occupancy){
  var current=currentFloor_(),cur=current&&current.n;
  var tabs=floorList_().map(function(f){
    if(f.locked)return '<button type="button" class="fl-tab" style="cursor:not-allowed" disabled>'+ico_('lock',15)+E(f.name)+'<span class="fl-cnt">'+E(f.message)+'</span></button>';
    var counts=occupancy?seatCountsHtml_(occupancy.floors.get(f.n),'Free','Reserved'):'<span class="fl-cnt">'+floorOccupied_(f)+'/'+f.count+'</span>';
    return '<button type="button" class="fl-tab'+(f.n===cur?' act':'')+'" onclick="setSeatFloor_('+f.n+')" aria-pressed="'+(f.n===cur)+'">'+ico_('floor',15)+'<span>'+E(f.name)+'</span>'+counts+'</button>';
  }).join('');
  return '<div class="fl-tabs">'+tabs+'<button class="fl-tab fl-add" onclick="addFloor_()" title="Add a new floor">'+ico_('plus',15)+'Add floor</button></div>';
}
function addFloor_(){
  var l=floorList_();
  var nextN=l.reduce(function(m,f){return Math.max(m,f.n)},1)+1;
  var def=Math.max(1,parseInt(cfg('defaultfloorseats','60'),10)||60);
  var name=prompt('Name for the new floor:','Floor '+nextN);
  if(name===null)return;
  name=String(name).replace(/[|~]/g,' ').trim()||('Floor '+nextN);
  var cnt=prompt('How many seats on "'+name+'"?',String(def));
  if(cnt===null)return;
  cnt=parseInt(cnt,10);
  if(!(cnt>0)){toast('Enter a valid seat count','err');return}
  l.push({n:nextN,name:name,count:cnt});
  seatFloor=nextN;try{localStorage.setItem('dash_seat_floor',nextN)}catch(e){}
  persistFloors_(l,name+' added · '+cnt+' seats');
}
function renameFloor_(n,val){
  val=String(val||'').replace(/[|~]/g,' ').trim();if(!val)return;
  if(n===1){saveCfg('Floor1Name',val);refreshFloorViews_();return}
  var l=floorList_();l.forEach(function(f){if(f.n===n)f.name=val});persistFloors_(l,'Saved ✓');
}
function resizeFloor_(n,val){
  var c=parseInt(val,10);
  if(!(c>0)){toast('Enter a valid seat count','err');refreshFloorViews_();return}
  var l=floorList_();var f=l.filter(function(x){return x.n===n})[0];if(!f)return;
  var maxHeld=0;
  holdingMembers().forEach(function(m){if(m.seat&&floorOfSeat_(m.seat)===n){var k=seatNumOf_(m.seat);if(k>maxHeld)maxHeld=k}});
  if(c<maxHeld){toast('Seat '+maxHeld+' on '+f.name+' is in use — free it first','err');refreshFloorViews_();return}
  if(n===1){saveCfg('SeatCapacity',String(c));refreshFloorViews_();return}
  f.count=c;persistFloors_(l,'Saved ✓');
}
function removeFloor_(n){
  var l=floorList_();var f=l.filter(function(x){return x.n===n})[0];if(!f||n===1)return;
  if(isLastOpenFloor_(l,f)){toast('Open another floor before removing '+f.name+'.','err');return;}
  if(floorOccupied_(f)>0){toast(f.name+' still has members seated — move them first','err');return}
  if(!confirm('Remove "'+f.name+'" ('+f.count+' seats)?'))return;
  if(seatFloor===n){seatFloor=1;try{localStorage.setItem('dash_seat_floor','1')}catch(e){}}
  persistFloors_(l.filter(function(x){return x.n!==n}),'Floor removed');
}
function setFloorLock_(n,locked,control){
  var list=floorList_(),f=list.find(function(x){return x.n===n});
  if(!f)return;
  if(locked&&isLastOpenFloor_(list,f)){toast('Open another floor before locking '+f.name+'.','err');refreshFloorViews_();return;}
  if(n===1){
    if(control)control.disabled=true;
    sendCmd({action:'setFloor1Lock',locked:locked?'1':'0'},function(res){
      if(res&&res.ok){config.floor1locked=locked?'1':'0';toast(f.name+(locked?' locked':' opened'),'ok');}
      else toast(floorCommandError_(res),'err');
      refreshFloorViews_();
    },true);
    return;
  }
  if(locked&&floorOccupied_(f)){toast('Move seated members before locking this floor','err');refreshFloorViews_();return}
  f.locked=locked;persistFloors_(list);
}
function setFloorMessage_(n,value){
  if(n===1){saveCfg('Floor1LockMessage',value.trim()||'Closed');refreshFloorViews_();return;}
  var list=floorList_(),f=list.find(function(x){return x.n===n});
  f.message=value.trim()||'Coming soon';persistFloors_(list);
}
function buildFloorsCard_(){
  var floors=floorList_();
  var rows=floors.map(function(f){
    var lastOpen=isLastOpenFloor_(floors,f);
    return '<div class="fl-row"><input type="text" class="ss-inline-input fl-name" value="'+E(f.name)+'" onchange="renameFloor_('+f.n+',this.value)">'+
      '<input type="number" min="1" class="ss-inline-input fl-seats" value="'+f.count+'" onchange="resizeFloor_('+f.n+',this.value)"><span class="fl-unit">seats</span>'+
      (f.n===1?'<span class="fl-rm-sp"></span>':'<button type="button" class="fl-rm"'+(lastOpen?' disabled':'')+' onclick="removeFloor_('+f.n+')" title="Remove '+E(f.name)+'">✕</button>')+'</div>'+
      '<div class="fl-row" style="flex-wrap:wrap"><label><input type="checkbox"'+(f.locked?' checked':'')+(lastOpen?' disabled':'')+' onchange="setFloorLock_('+f.n+',this.checked,this)"> Lock '+E(f.name)+'</label><input type="text" class="ss-inline-input" aria-label="'+E(f.name)+' lock message" value="'+E(f.message)+'" onchange="setFloorMessage_('+f.n+',this.value)"></div>';
  }).join('');
  var second=floors.find(function(f){return f.n===2});
  var transfers=second?[[floors[0],second],[second,floors[0]]].map(function(pair){
    return '<button type="button" class="fl-tab" data-floor-move-from="'+pair[0].n+'" onclick="previewFloorMove_('+pair[0].n+')">'+
      ico_('floor',15)+E(pair[0].name)+' → '+E(pair[1].name)+'</button>';
  }).join(''):'';
  return '<div class="ss-row-setting" style="flex-direction:column;align-items:stretch;gap:10px">'+
    '<div class="ss-row-desc"><div class="ss-row-lab">Floors</div><div class="ss-row-hint">Multiple floors can be open for booking. Keep at least one floor open.</div></div>'+
    rows+
    '<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">'+
      '<button class="fl-tab fl-add" onclick="addFloor_()">'+ico_('plus',15)+'Add floor</button>'+
      '<span class="fl-unit">New floors default to</span>'+
      '<input type="number" min="1" class="ss-inline-input fl-seats" value="'+E(cfg('defaultfloorseats','60'))+'" onchange="saveCfg(\'DefaultFloorSeats\',this.value)"><span class="fl-unit">seats</span>'+
    '</div>'+
    (transfers?'<div class="floor-move-settings" role="group" aria-label="Move floor assignments">'+transfers+
      '<span class="ss-row-hint">Confirming the move opens the destination and locks the source.</span></div>':'')+
  '</div>';
}

function floorCommandError_(res){
  if(res&&res.error==='forbidden')return 'Sign in again with your dashboard PIN.';
  return res&&res.error||(/^Error:/i.test(String(res))?String(res):'Update the library Apps Script to use this floor control.');
}

function previewFloorMove_(sourceFloor){
  $('sheetBody').innerHTML='<section id="floorMoveContent" class="floor-move"><h2>Preview floor move</h2><p role="status">Checking assignments and available seats…</p></section>';
  var panel=$('floorMoveContent');
  openSheet();
  sendCmd({action:'previewFloorMove',sourceFloor:sourceFloor},function(res){
    if(panel!==$('floorMoveContent'))return;
    if(!res||!res.ok||res.sourceFloor!==sourceFloor){
      var error=res&&res.ok?'Update the library Apps Script to version 11 to preview moves in either direction.':floorCommandError_(res);
      panel.innerHTML='<h2>Preview floor move</h2><p role="alert">'+E(error)+'</p><button type="button" class="fl-tab" onclick="closeSheet()">Close</button>';
      return;
    }
    var rows=res.moves.map(function(move){
      var shift=/^S[1-4]$/i.test(move.shift)?cfg('shift'+move.shift.slice(1)+'label',move.shift):move.shift.toUpperCase()==='FULL'?cfg('fulldaylabel','Full Day'):move.shift;
      return '<tr><td>'+E(move.name||move.memberId)+'</td><td>'+E(move.from)+'</td><td>'+E(move.to)+'</td><td>'+E(shift||'—')+'</td><td>'+E(move.status)+'</td></tr>';
    }).join('');
    panel.innerHTML='<h2>'+E(res.source)+' to '+E(res.destination)+'</h2><p>'+res.moves.length+' seat '+(res.moves.length===1?'assignment will':'assignments will')+' move. '+E(res.destination)+' will open and '+E(res.source)+' will lock.</p>'+
      (standardSeatLayout?'<div class="floor-move-occupancy" aria-label="Destination occupancy">'+
        [{label:'Before move',occupied:res.occupiedBefore},{label:'After move',occupied:res.occupiedAfter}].map(function(stage){
          return '<div><strong>'+stage.label+'</strong>'+seatCountsHtml_({occupied:stage.occupied,free:res.destinationCapacity-stage.occupied},'Unassigned')+'</div>';
        }).join('')+'</div>':
        '<p><strong>Destination occupancy</strong> · '+res.occupiedBefore+' of '+res.destinationCapacity+' seats now, '+res.occupiedAfter+' of '+res.destinationCapacity+' after the move.</p>')+
      (rows?'<div class="floor-move-table" tabindex="0" aria-label="Proposed seat assignments"><table><thead><tr><th scope="col">Member</th><th scope="col">From</th><th scope="col">To</th><th scope="col">Shift</th><th scope="col">Status</th></tr></thead><tbody>'+rows+'</tbody></table></div>':'')+
      '<p>Membership dates and payments stay with each member. This move records the old and new seats in the floor migration log.</p><p id="floorMoveStatus" role="status" hidden></p>'+
      '<div class="floor-move-actions"><button type="button" class="fl-tab" onclick="closeSheet()">Cancel</button><button type="button" class="fl-tab" id="floorMoveRefresh" hidden>Refresh preview</button><button type="button" class="fl-tab act" id="floorMoveConfirm">Confirm move and lock</button></div>';
    $('floorMoveRefresh').onclick=function(){previewFloorMove_(sourceFloor);};
    $('floorMoveConfirm').onclick=function(){applyFloorMove_(panel,res);};
  },true);
}

function applyFloorMove_(panel,plan){
  var button=$('floorMoveConfirm'),status=$('floorMoveStatus');
  button.disabled=true;status.hidden=false;status.textContent='Moving seat assignments…';
  sendCmd({action:'applyFloorMove',planId:plan.planId,sourceFloor:plan.sourceFloor},function(res){
    if(res&&res.ok){
      if(panel===$('floorMoveContent')&&$('sheet').classList.contains('show'))closeSheet();
      seatFloor=plan.sourceFloor===1?2:1;
      try{localStorage.setItem('dash_seat_floor',String(seatFloor))}catch(e){}
      toast(res.moved+' '+(res.moved===1?'assignment moved':'assignments moved')+' · '+plan.source+' locked','ok');
      reloadAll();
    }else if(panel===$('floorMoveContent')){
      status.textContent=floorCommandError_(res);
      button.disabled=false;
      $('floorMoveRefresh').hidden=false;
    }
  },true);
}
function deletedMembers(){return members.filter(function(m){return ['deleted','expired','paused','rejected'].indexOf((m.status||'').toLowerCase())>=0})}

// ─── Reusable premium hero card builder ───
// kind: 'occupancy' (seats tab) or 'today' (active tab)
function buildPremiumHero(kind){
  var cap=totalSeats_();
  var act=activeMembers().filter(function(m){var d=daysToExpiry(m);return d==null||d>=0});
  var pend=pendingMembers().filter(function(m){var d=daysToExpiry(m);return d==null||d>=0});
  // Seat is physically occupied until member is deleted — include expired members
  var seatSet={};
  holdingMembers().forEach(function(m){if(m.seat)seatSet[m.seat]=true});
  var occSeats=Object.keys(seatSet).length;
  var occPct=cap?Math.round(occSeats/cap*100):0;
  var free=Math.max(0,cap-occSeats);
  var allAct=activeMembers();
  var expSoon=allAct.filter(function(m){var d=daysToExpiry(m);return d!=null&&d>=0&&d<=3}).length;
  var expired=allAct.filter(function(m){var d=daysToExpiry(m);return d!=null&&d<0}).length;
  var C=251.33; // 2πr where r=40

  if(kind==='occupancy'){
    var dashFill=Math.max(0,Math.min(C,(occPct/100)*C));
    var expiring7=allAct.filter(function(m){var d=daysToExpiry(m);return d!=null&&d>=0&&d<=7}).length;
    var ringColor='var(--brand)';
    var libPhoto=cfg('libraryphoto','');
    var dateTxt=new Date().toLocaleDateString('en-IN',{weekday:'short',day:'numeric',month:'short'});
    var hrow=function(icon,label,valHtml){return '<div class="seat-overview-row"><span><span aria-hidden="true">'+ico_(icon,16)+'</span>'+label+'</span><strong>'+valHtml+'</strong></div>';};
    return '<div class="premium-hero seat-overview">'+
      '<section class="seat-overview-panel"><div class="seat-overview-title"><span>Occupancy</span><time>'+E(dateTxt)+'</time></div>'+
      '<div class="seat-overview-body">'+
        '<div class="premium-hero-ring">'+
          '<svg viewBox="0 0 100 100">'+
            '<circle class="pr-bg" cx="50" cy="50" r="40" fill="none" stroke-width="9"/>'+
            '<circle class="pr-fg" cx="50" cy="50" r="40" fill="none" stroke-width="9" stroke="'+ringColor+'" stroke-dasharray="'+dashFill+' '+(C-dashFill)+'"/>'+
          '</svg>'+
          '<div class="pr-center"><span class="pr-num" style="font-size:16px;color:var(--ink)">'+occPct+'%</span><span class="pr-lbl">full</span></div>'+
        '</div>'+
        '<div class="seat-overview-metrics">'+ 
            hrow('users','Occupied','<span style="color:var(--ink)">'+occSeats+'</span> <span style="color:var(--ink-3);font-weight:500">/ '+cap+'</span>')+
            hrow('free','Full seats free','<span style="color:'+(free>0?'var(--ok-dk)':'var(--ink-3)')+'">'+free+'</span>')+
            (expiring7?hrow('calendar','Expiring in 7 days','<span style="color:var(--warn-dk)">'+expiring7+'</span>'):'')+
            (expired?hrow('expired','Expired','<span style="color:var(--err-dk)">'+expired+'</span>'):'')+
        '</div></div>'+
        (libPhoto?'<img class="seat-overview-photo" src="'+E(libPhoto)+'" alt="" loading="lazy" onerror="this.hidden=true">':'')+
      '</section>'+
      heroRevenueHtml_()+
    '</div>';
  }

  // 'today' — Active tab hero. Joins today + key counts + CTA.
  var todayStr=new Date().toLocaleDateString('en-IN',{weekday:'long',day:'numeric',month:'short'});
  var hasPending=pend.length>0;
  var curS=cfg('currency','₹');
  var fmtS=function(n){return curS+Math.round(n).toLocaleString('en-IN');};
  var t0=new Date();t0.setHours(0,0,0,0);
  var todayKey=t0.toDateString();
  var paidToday=holdingMembers().filter(function(m){var d=cashDate_(m);return d&&d.toDateString()===todayKey&&payInfo(m).paid>0;});
  var todayAmt=paidToday.reduce(function(s,m){return s+payInfo(m).paid;},0);
  var weekFrom=new Date(t0.getTime()-6*864e5);
  var newWeek=holdingMembers().filter(function(m){var d=parseMD_(m.startdate);return d&&d>=weekFrom;}).length;
  var dueMem=allAct.filter(function(m){return payInfo(m).isDue;});
  var dueAmt=dueMem.reduce(function(s,m){return s+payInfo(m).due;},0);
  var tile=function(icon,label,val,sub,tone,filter,num,pre){
    var clr=tone==='err'?'var(--err-dk)':tone==='warn'?'var(--warn-dk)':tone==='ok'?'var(--ok-dk)':'var(--ink)';
    return '<div class="ah-tile"'+(filter?' role="button" tabindex="0" onclick="setFilter(&quot;'+filter+'&quot;)"':'')+'>'+
      '<div class="ah-tile-top"><span class="ah-tile-ic">'+ico_(icon,15)+'</span><span class="ah-tile-lbl">'+label+'</span></div>'+
      '<div class="ah-tile-val" style="color:'+clr+'"'+(num!=null?' data-count="'+Math.round(num)+'" data-pre="'+(pre||'')+'" data-ck="tile-'+label+'"':'')+'>'+val+'</div>'+
      (sub?'<div class="ah-tile-sub">'+sub+'</div>':'')+
    '</div>';
  };
  return '<div class="premium-hero">'+
    '<div class="ah-wrap">'+
      '<div class="ah-main">'+
        '<div class="premium-hero-title">'+E(todayStr)+'</div>'+
        '<div class="premium-hero-num" style="margin-top:8px" data-count="'+act.length+'" data-ck="active-total">'+act.length+'</div>'+
        '<div class="premium-hero-label">enrolled and studying</div>'+
        (hasPending?'<button class="premium-hero-cta" style="margin-top:12px" onclick="scrollToPending()">'+pend.length+' to approve →</button>':'<div class="ah-ok">'+ico_('free',14)+' No approvals waiting</div>')+
      '</div>'+
      '<div class="hero-div" style="width:1px;align-self:stretch;background:var(--line-dk);flex-shrink:0"></div>'+
      '<div class="ah-tiles">'+
        tile('cash','Collected today',fmtS(todayAmt),paidToday.length?paidToday.length+' payment'+(paidToday.length>1?'s':''):'no payments yet','',null,todayAmt,curS)+
        tile('users','New this week',String(newWeek),'last 7 days','',null,newWeek,'')+
        tile('expiring','Expiring ≤3 days',String(expSoon),expSoon?'tap to view':'none',expSoon?'warn':'','expiring',expSoon,'')+
        tile('hourglass','Fee due',dueMem.length?fmtS(dueAmt):fmtS(0),dueMem.length?dueMem.length+' member'+(dueMem.length>1?'s':''):'all settled',dueMem.length?'warn':'ok','due',dueAmt,curS)+
        tile('expired','Expired',String(expired),expired?'tap to view':'none',expired?'err':'','expired',expired,'')+
      '</div>'+
    '</div>'+
  '</div>';
}
function heroRevenueHtml_(){
  var cur=cfg('currency','₹');
  var fmt=function(n){return cur+Math.round(n).toLocaleString('en-IN');};
  var hist=(_revHistory||[]).slice(-2).reverse();
  var bk=cycleBooked_(cycleEnrolled_(billingCycle_()));
  var rows=[];
  rows.push({lbl:'This cycle',amt:bk.paid,sub:bk.pending>0?'+'+fmt(bk.pending)+' pending':'',chg:null});
  var names=['Last cycle','Cycle before'];
  if(!_revHistLoaded&&!hist.length){rows.push({skel:1});rows.push({skel:1});}
  hist.forEach(function(h,i){
    var prev=hist[i+1];
    var chg=prev&&prev.revenue>0?((h.revenue-prev.revenue)/prev.revenue*100):null;
    rows.push({lbl:names[i]||h.label,amt:h.revenue,sub:h.label,chg:chg});
  });
  var body=rows.map(function(r){
    if(r.skel)return '<div class="seat-overview-revenue-row"><span class="skel" style="width:90px;height:12px"></span><span class="skel" style="width:64px;height:13px"></span></div>';
    var chg=r.chg==null?'':'<span style="font-size:10px;font-weight:700;margin-left:6px;color:'+(r.chg>=0?'var(--ok-dk)':'var(--err-dk)')+'">'+(r.chg>=0?'▲':'▼')+Math.abs(Math.round(r.chg))+'%</span>';
    return '<div class="seat-overview-revenue-row">'+
      '<span class="seat-overview-revenue-label">'+E(r.lbl)+(r.sub?'<span style="display:block;font-size:10px;color:var(--ink-3);margin-top:2px">'+E(r.sub)+'</span>':'')+'</span>'+
      '<span class="seat-overview-revenue-value">'+fmt(r.amt)+chg+'</span>'+
    '</div>';
  }).join('');
  return '<section class="seat-overview-panel">'+
    '<div class="seat-overview-title"><span>Revenue</span><button type="button" class="seat-overview-link" onclick="goTab(&quot;Insights&quot;)">View details &#8594;</button></div>'+
    '<div class="seat-overview-revenue">'+body+'</div>'+
  '</section>';
}
function renderSeatsHero(){
  var hero=$('seatsHero');
  if(!hero)return;
  if(!standardSeatLayout){hero.innerHTML=buildPremiumHero('occupancy');return;}
  var revenue=$('seatOverviewRevenue');
  if(revenue){revenue.innerHTML=heroRevenueHtml_();return;}
  hero.innerHTML='<div class="premium-hero seat-overview"><section class="seat-overview-panel" id="seatOverviewOccupancy"></section>'+
    '<div id="seatOverviewRevenue">'+heroRevenueHtml_()+'</div></div>';
}
function renderActiveHero(){var h=$('activeHero');if(!h)return;h.innerHTML=buildPremiumHero('today');animateCounts_(h)}

function renderOccupancy(){
  if(standardSeatLayout)return;
  var n=Math.min(4,Math.max(1,parseInt(cfg('shiftcount','2'),10)||2));
  var cap=totalSeats_();
  var html='';
  var locked=lockedShiftKeys_();
  var activeHolding=holdingMembers().filter(function(m){var d=daysToExpiry(m);return d==null||d>=0});
  if(isYes('enableshifts','yes')){
    for(var i=1;i<=n;i++){
      var key='S'+i,label=cfg('shift'+i+'label','Shift '+i);
      var seats={};
      activeHolding.forEach(function(m){var sh=(m.shift||'').toUpperCase();if(sh===key&&m.seat)seats[m.seat]=true});
      var taken=Object.keys(seats).length;
      var pct=cap?Math.round(taken/cap*100):0;
      var cls=pct>=90?'err':pct>=70?'warn':'';
      var time=cfg('shift'+i+'time','');
      html+='<span class="occ-pill '+cls+'"><span class="pill-label">'+shiftSvg_(i,label)+'<span>'+E(label)+(time?'<small class="shift-time">'+E(time)+'</small>':'')+'</span></span><span class="num">'+(locked.has(key)?'Locked · '+taken:taken+'/'+cap)+'</span></span>';
    }
    if(isYes('enablefullday','yes')){
      var fullSeats={};
      activeHolding.forEach(function(m){if((m.shift||'').toUpperCase()==='FULL'&&m.seat)fullSeats[m.seat]=true});
      var fullTaken=Object.keys(fullSeats).length;
      html+='<span class="occ-pill"><span class="pill-label">'+ico_('fullday',16)+'<span>'+E(cfg('fulldaylabel','Full Day'))+'<small class="shift-time">All shifts</small></span></span><span class="num">'+(locked.has('FULL')?'Locked · ':'')+fullTaken+'</span></span>';
    }
  }else{
    var tot=activeHolding.length;
    html='<span class="occ-pill"><span class="pill-label">Occupied</span><span class="num">'+tot+'/'+cap+'</span></span>';
  }
  $('occ').innerHTML=html;
}

function jumpToSeatMap_(){
  if(currentTab!=='Seats')goTab('Seats',true);
  var title=$('seatsTitle');
  title.focus({preventScroll:true});
  title.scrollIntoView({block:'start',behavior:'instant'});
}

function goTab(t,immediate){
  if(t==='Attendance'&&(typeof attendanceTabEnabled_!=='function'||!attendanceTabEnabled_()))return;
  if(standardSeatLayout&&t==='Insights')immediate=true;
  currentTab=t;
  ['Seats','Active','Insights','Analytics','Complaints','Attendance','More'].forEach(function(name){
    var pg=$('pg'+name);
    if(pg){
      var was=pg.classList.contains('act');
      pg.classList.toggle('act',name===t);
      if(immediate)pg.classList.remove('stagger');
      else if(name===t&&!was){pg.classList.add('stagger');setTimeout(function(){pg.classList.remove('stagger')},800);}
    }
    var tb=$('tab'+name);
    if(tb){
      tb.classList.toggle('act',name===t);
      if(tb.tagName!=='BUTTON')tb.setAttribute('aria-selected',name===t?'true':'false');
      else if(name===t)tb.setAttribute('aria-current','page');
      else tb.removeAttribute('aria-current');
    }
  });
  var activitySlot=$('memberActivitySlot');
  if(activitySlot){
    var activity=$('memberActivity');
    if(t==='Active'&&activity.parentNode!==activitySlot){
      activitySlot.append(activity);
      renderMemberSummaries_();
    }else if(t!=='Active'&&activity.parentNode===activitySlot){
      document.querySelector('.member-activity-placeholder').before(activity);
      renderMemberSummaries_();
    }
  }
  if(t==='Complaints')loadComplaints_();
  if(t==='Analytics')renderAnalytics();
  if(t==='Attendance')openAttendancePage_();
  if(t==='Seats')syncSeatMapOverflow_();
  if(standardSeatLayout&&t==='Insights')keepRevenueCycleInView_();
  window.scrollTo({top:0,behavior:immediate?'instant':'smooth'});
  var navMap={Active:$('navDash')?'Dash':'Active',Seats:'Seats',Insights:'Insights',Analytics:'Reports',Complaints:'Issues',Attendance:'Attendance',More:'More'};
  ['Dash','Seats','Active','Insights','Reports','Issues','Attendance','More'].forEach(function(n){
    var el=$('nav'+n);if(el){el.classList.remove('act');el.removeAttribute('aria-current');}
  });
  var nk=navMap[t];if(nk&&$('nav'+nk)){$('nav'+nk).classList.add('act');$('nav'+nk).setAttribute('aria-current','page');}
}
function navGoTab(t){
  goTab(t);
  ['Dash','Seats','Active','Insights','Issues','More'].forEach(function(n){
    var el=$('nav'+n);if(el)el.classList.remove('act');
  });
  var map={Active:'Dash',Seats:'Seats',Insights:'Insights',Complaints:'Issues',More:'More'};
  var navId=map[t];
  if(navId&&$('nav'+navId))$('nav'+navId).classList.add('act');
}
(function(){
  var on=false,tk=false;
  window.addEventListener('scroll',function(){
    if(tk)return;tk=true;
    requestAnimationFrame(function(){
      tk=false;
      var y=window.scrollY,h=document.getElementById('hdr');
      if(!h)return;
      if(!on&&y>120){on=true;h.classList.add('compact');}
      else if(on&&y<20){on=false;h.classList.remove('compact');}
    });
  },{passive:true});
})();
var _cntPrev={};
function animateCounts_(root){
  var els=(root||document).querySelectorAll('[data-count]');
  var reduce=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  for(var i=0;i<els.length;i++){(function(el){
    var to=parseFloat(el.getAttribute('data-count'))||0;
    var key=el.getAttribute('data-ck')||('k'+i);
    var pre=el.getAttribute('data-pre')||'';
    var from=_cntPrev.hasOwnProperty(key)?_cntPrev[key]:0;
    _cntPrev[key]=to;
    var fmt=function(v){return pre+Math.round(v).toLocaleString('en-IN');};
    if(reduce||from===to){el.textContent=fmt(to);return;}
    var t0=performance.now(),dur=650;
    function step(t){
      var k=Math.min(1,(t-t0)/dur),e=1-Math.pow(1-k,3);
      el.textContent=fmt(from+(to-from)*e);
      if(k<1)requestAnimationFrame(step);else el.textContent=fmt(to);
    }
    requestAnimationFrame(step);
  })(els[i]);}
}
function pillGo_(id,filter){
  if($('memberActivityToggle')){
    if(window.innerWidth<1120){
      if(currentTab!=='Seats')goTab('Seats',true);
      setMemberActivityOpen_(true);
    }
    var card=$(id);
    if(card&&card.getClientRects().length)card.scrollIntoView({block:'nearest',behavior:'instant'});
    return;
  }
  goTab('Active');
  setTimeout(function(){
    var el=$(id);
    if(el&&el.offsetParent!==null){el.scrollIntoView({behavior:'smooth',block:'center'});el.classList.add('pill-flash');setTimeout(function(){el.classList.remove('pill-flash')},1600);}
    else if(filter&&typeof setFilter==='function')setFilter(filter);
  },150);
}
function scrollToPending(){
  if($('memberMetrics'))setFilter('pending');
  setTimeout(function(){var pb=$('pendingBanner');if(pb)pb.scrollIntoView({behavior:'smooth',block:'start'})},120);
}

function daysToExpiry(m){if(!m.expirydate)return null;var s=m.expirydate;var d;var gm=s.match(/^Date\((\d+),(\d+),(\d+)\)$/);if(gm){d=new Date(+gm[1],+gm[2],+gm[3])}else{d=new Date(s)}if(isNaN(d.getTime()))return null;return Math.floor((d.getTime()-Date.now())/(24*60*60*1000))}
function seatSortKey_(seat){
  var s=String(seat||'').trim().toUpperCase();
  if(!s)return {prefix:'ZZZ',num:999999,suffix:''};
  var fm=s.match(/^F(\d+)_(\d+)$/i);
  if(fm)return {prefix:'~F'+('0'+fm[1]).slice(-2),num:parseInt(fm[2],10),suffix:''};
  var m=s.match(/^([^\d]*)(\d+)(.*)$/);
  if(!m)return {prefix:s,num:999999,suffix:''};
  return {prefix:m[1]||'',num:parseInt(m[2],10)||999999,suffix:m[3]||''};
}
function shiftSortRank_(shift){
  var s=String(shift||'').trim().toUpperCase();
  if(!s)return 99;
  if(s==='FULL')return 0;
  var m=s.match(/^S(\d+)$/);
  return m?parseInt(m[1],10):99;
}
function compareBySeatAsc_(a,b){
  var ka=seatSortKey_(a.seat),kb=seatSortKey_(b.seat);
  if(ka.prefix!==kb.prefix)return ka.prefix<kb.prefix?-1:1;
  if(ka.num!==kb.num)return ka.num-kb.num;
  if(ka.suffix!==kb.suffix)return ka.suffix<kb.suffix?-1:1;
  var ra=shiftSortRank_(a.shift),rb=shiftSortRank_(b.shift);
  if(ra!==rb)return ra-rb;
  return String(a.name||'').localeCompare(String(b.name||''),undefined,{sensitivity:'base'});
}
function memberSeatStatus(m){
  if((m.status||'').toLowerCase()==='pending')return 'pending';
  var d=daysToExpiry(m);
  if(d==null)return 'occupied';
  if(d<0)return 'expired';
  if(d<=3)return 'expiring';
  return 'occupied';
}

// ─── Seats ───
// Is every possible shift on this seat occupied? Full-Day occupant locks
// all shifts; otherwise we check whether every Sn (up to ShiftCount) is held.
function isSeatFullyBooked(list){
  if(!list.length)return false;
  if(list.some(function(m){return (m.shift||'').toUpperCase()==='FULL'}))return true;
  var n=Math.min(4,Math.max(1,parseInt(cfg('shiftcount','2'),10)||2));
  var have={};
  list.forEach(function(m){var s=(m.shift||'').toUpperCase();if(s)have[s]=true});
  for(var i=1;i<=n;i++)if(!have['S'+i])return false;
  return true;
}

var standardSeatLayout=document.documentElement.dataset.layout==='standard';
var seatColumnOptions=[3,4,5,6,8];
var savedSeatColumns=Number(localStorage.getItem('dash_seat_cols'));
var seatCardCols=seatColumnOptions.includes(savedSeatColumns)?savedSeatColumns:(standardSeatLayout?'fit':window.innerWidth<600?3:6);
var seatCardObserver=standardSeatLayout&&window.ResizeObserver?new ResizeObserver(function(entries){
  var board=entries[0].target.parentElement;
  var style=getComputedStyle(board);
  var gap=parseFloat(style.getPropertyValue('--seat-grid-gap'));
  var unit=parseFloat(style.getPropertyValue('--seat-row-unit'));
  // Sparse placement keeps seat numbers in reading order as cards take up different heights.
  entries.forEach(function(entry){
    var card=entry.target,height=entry.borderBoxSize?.[0]?.blockSize||card.offsetHeight;
    if(height)card.style.gridRowEnd='span '+Math.ceil((height+gap)/unit);
  });
  board.classList.add('seat-board-packed');
}):null;
function refreshSeatControl_(control){
  var grid=$('seatControls')||$('seatGrid'),restore=grid.contains(document.activeElement);
  renderSeatsModern();
  var next=restore&&grid.querySelector('[data-seat-control="'+control+'"]');
  if(next)next.focus({preventScroll:true});
}
function setSeatCols(n){
  if(n!=='fit'&&!seatColumnOptions.includes(n))return;
  seatCardCols=n;localStorage.setItem('dash_seat_cols',n);refreshSeatControl_('columns-'+n);
}
var seatShowPhotos=localStorage.getItem('dash_seat_photos')==='1';
function setSeatPhotos(val){seatShowPhotos=val;localStorage.setItem('dash_seat_photos',val?'1':'0');refreshSeatControl_('photos');}
var seatView=localStorage.getItem('dash_seat_view')==='list'?'list':'grid';
function setSeatView(v){seatView=v==='list'?'list':'grid';try{localStorage.setItem('dash_seat_view',seatView)}catch(e){}refreshSeatControl_('view-'+seatView);}
function syncSeatMapOverflow_(){
  var wrap=$('seatMapScroll'),hint=$('seatScrollHint');
  if(!wrap||!hint)return;
  var overflow=wrap.clientWidth>0&&wrap.scrollWidth>wrap.clientWidth+1;
  hint.hidden=!overflow;
  if(overflow){wrap.tabIndex=0;wrap.setAttribute('aria-describedby','seatScrollHint');}
  else{wrap.removeAttribute('tabindex');wrap.removeAttribute('aria-describedby');}
}
function seatShiftLabel_(shift){
  if(shift==='FULL')return cfg('fulldaylabel','Full Day');
  if(/^S[1-4]$/.test(shift))return cfg('shift'+shift.slice(1)+'label','Shift '+shift.slice(1));
  return shift||'Shift not set';
}
function lockedShiftKeys_(){
  return new Set(cfg('lockedshifts','').split(',').map(function(key){return key.trim().toUpperCase();}).filter(Boolean));
}
function bookableSeatShifts_(locked){
  var count=Math.min(4,Math.max(1,parseInt(cfg('shiftcount','2'),10)||2));
  var shifts=isYes('enableshifts','yes')?['S1','S2','S3','S4'].slice(0,count):[];
  if(isYes('enablefullday','yes'))shifts.push('FULL');
  return shifts.filter(function(shift){return !locked.has(shift);});
}
function seatAssignments_(){
  var bySeat=new Map();
  holdingMembers().forEach(function(member){
    var id=standardSeatLayout?String(member.seat||'').trim().toUpperCase():member.seat;
    if(!id)return;
    if(!bySeat.has(id))bySeat.set(id,[]);
    bySeat.get(id).push(member);
  });
  return bySeat;
}
function assignedSeatShift_(member){
  var key=String(member.shift||'').trim().toUpperCase();
  // The library backend treats older assignments without a timed shift as all-day.
  return /^S[1-4]$/.test(key)?key:'FULL';
}
function hasSeatHold_(id,blocked){
  return !!blocked[id]||['S1','S2','S3','S4','FULL'].some(function(key){return blocked[id+'-'+key];});
}
function bookingSeatStatus_(id,shift,list,blocked,locked){
  if(locked.has(shift))return 'Locked';
  if((!shift||shift==='FULL')?list.length:list.some(function(member){
    var key=assignedSeatShift_(member);
    return key===shift||key==='FULL';
  }))return 'Occupied';
  if((!shift||shift==='FULL')?hasSeatHold_(id,blocked):blocked[id]||blocked[id+'-'+shift])return 'Reserved';
  return 'Free';
}
var bookingFreeOnly_={ef:false,rs:false};
function bookingSeatFilter_(button,mode){
  var freeOnly=bookingFreeOnly_[mode]=!bookingFreeOnly_[mode];
  button.setAttribute('aria-pressed',String(freeOnly));
  var grid=$(button.getAttribute('aria-controls'));
  grid.dataset.freeOnly=String(freeOnly);
  grid.scrollTop=0;
}
function bookingSeatToolbar_(mode,label,free){
  return '<div class="booking-seat-toolbar"><div>'+label+'<span class="booking-free-count">'+free+' '+(free===1?'seat':'seats')+' free</span></div>'+
    '<button type="button" class="booking-seat-filter" aria-pressed="'+bookingFreeOnly_[mode]+'" aria-controls="'+mode+'BookingSeats" onclick="bookingSeatFilter_(this,\''+mode+'\')">Free seats only</button></div>';
}
function bookingSeatButton_(mode,id,status,selected,current){
  var action=mode==='ef'?'pickEnrollSeat':'pickReassignSeat';
  var taken=status!=='Free',label=current?'Current':selected&&!taken?'Selected':status;
  return '<button type="button" class="'+mode+'-seat booking-seat'+(selected&&!taken&&!current?' sel':'')+'" data-booking-status="'+status+'"'+(current?' data-current-seat':'')+
    (mode==='ef'?' data-enroll-option="seat-'+E(id)+'"':'')+' aria-pressed="'+(selected&&!taken)+'"'+(taken?' disabled':'')+
    ' onclick="'+action+'('+E(JSON.stringify(id))+')"><strong>'+E(id)+'</strong><small>'+label+'</small></button>';
}
function seatOccupancy_(bySeat,blocked,locked){
  var shifts=new Map(bookableSeatShifts_(new Set()).map(function(key){
    return [key,{occupied:0,free:0,unavailable:0,locked:locked.has(key)}];
  }));
  var totals={capacity:0,occupied:0,free:0,unavailable:0,floors:new Map(),shifts:shifts};
  openFloors_().forEach(function(floor){
    var counts={capacity:floor.count,occupied:0,free:0,unavailable:0};
    for(var i=1;i<=floor.count;i++){
      var id=floorSeatId_(floor,i).toUpperCase(),list=bySeat.get(id)||[];
      var assigned=new Set(list.map(assignedSeatShift_));
      var held=hasSeatHold_(id,blocked);
      var state=list.length?'occupied':held?'unavailable':'free';
      counts[state]++;
      shifts.forEach(function(count,key){
        if(key==='FULL'?assigned.has('FULL'):assigned.has(key)||assigned.has('FULL'))count.occupied++;
        else if(count.locked||blocked[id]||blocked[id+'-'+key]||(key==='FULL'&&(list.length||held)))count.unavailable++;
        else count.free++;
      });
    }
    totals.floors.set(floor.n,counts);
    ['capacity','occupied','free','unavailable'].forEach(function(key){totals[key]+=counts[key];});
  });
  return totals;
}
function seatCountsHtml_(counts,freeLabel,unavailableLabel){
  return '<span class="seat-counts">'+
    '<span class="seat-count is-occupied"><b>'+counts.occupied+'</b> Occupied</span>'+
    '<span class="seat-count is-free"><b>'+counts.free+'</b> '+freeLabel+'</span>'+
    (counts.unavailable&&unavailableLabel?'<span class="seat-count is-held"><b>'+counts.unavailable+'</b> '+unavailableLabel+'</span>':'')+
    '</span>';
}
function renderStandardOccupancy_(counts){
  var header=$('headerSeatCounts');
  function tile(tone,icon,value,label){
    return '<div class="hdr-stat-pill '+tone+'"><span class="sp-ic">'+ico_(icon,18)+'</span>'+
      '<span class="sp-body"><span class="sp-val">'+value+'</span><span class="sp-lbl">'+label+'</span></span></div>';
  }
  if(header)header.innerHTML=tile('','seat',counts.occupied+' / '+counts.capacity,'Occupied')+
    tile('sp-ok','free',counts.free,'Fully free seats')+
    (counts.unavailable?tile('sp-reserved','lock',counts.unavailable,'Reserved seats'):'');
  $('occ').innerHTML=Array.from(counts.shifts,function(entry){
    var key=entry[0],shift=entry[1],label=seatShiftLabel_(key),full=key==='FULL';
    var time=full?'All shifts':cfg('shift'+key.slice(1)+'time','');
    var used=counts.capacity?100*shift.occupied/counts.capacity:0;
    return '<div class="seat-shift-summary'+(shift.locked?' is-locked':'')+'">'+
      '<div class="shift-card-heading"><span class="shift-icon">'+(full?ico_('fullday',15):shiftSvg_(Number(key.slice(1)),label))+'</span>'+
      '<div><strong class="shift-name">'+E(label)+'</strong>'+
      (time||shift.locked?'<div class="shift-meta">'+(time?'<span class="shift-time">'+E(time)+'</span>':'')+
      (shift.locked?'<span class="shift-locked">'+ico_('lock',10)+'Locked</span>':'')+'</div>':'')+'</div></div>'+
      '<div class="shift-availability"><div class="shift-free-count'+(shift.free?' is-open':'')+'"><strong>'+shift.free+'</strong> <span>free</span></div>'+
      '<div class="shift-usage"><span class="shift-capacity"><strong>'+shift.occupied+' / '+counts.capacity+'</strong> occupied</span>'+
      '<div class="shift-track" aria-hidden="true"><span style="width:'+used+'%"></span></div>'+
      (shift.unavailable&&!shift.locked?'<small class="shift-restrictions">'+shift.unavailable+(full?' unavailable':' reserved')+'</small>':'')+
      '</div></div></div>';
  }).join('');
  var panel=$('seatOverviewOccupancy');
  if(!panel)return;
  var pct=counts.capacity?Math.round(100*counts.occupied/counts.capacity):0;
  var expiring=0,expired=0;
  activeMembers().forEach(function(member){
    var days=daysToExpiry(member);
    if(days==null)return;
    if(days<0)expired++;
    else if(days<=7)expiring++;
  });
  var photo=cfg('libraryphoto','');
  var date=new Date().toLocaleDateString('en-IN',{weekday:'short',day:'numeric',month:'short'});
  function row(icon,label,value,tone){
    return '<div class="seat-overview-row '+(tone||'')+'"><span>'+ico_(icon,15)+label+'</span><strong>'+value+'</strong></div>';
  }
  panel.innerHTML='<h2 class="seat-overview-title">Occupancy <time>'+E(date)+'</time></h2>'+
    '<div class="seat-overview-body"><div class="premium-hero-ring" role="img" aria-label="'+pct+'% occupied">'+
      '<svg viewBox="0 0 100 100" aria-hidden="true"><circle class="pr-bg" cx="50" cy="50" r="41" fill="none" stroke-width="8"/>'+
      (pct?'<circle class="pr-fg" cx="50" cy="50" r="41" fill="none" stroke-width="8" pathLength="100" stroke-dasharray="'+pct+' 100"/>':'')+'</svg>'+
      '<div class="pr-center" aria-hidden="true"><strong class="pr-num">'+pct+'%</strong><span class="pr-lbl">Occupied</span></div></div>'+
      '<div class="seat-overview-metrics">'+
      row('seat','Occupied',counts.occupied+' / '+counts.capacity)+row('free','Fully free seats',counts.free,'is-free')+
      (counts.unavailable?row('lock','Reserved',counts.unavailable,'is-reserved'):'')+
      (expiring?row('calendar','Expiring in 7 days',expiring,'is-expiring'):'')+
      (expired?row('expired','Expired',expired,'is-expired'):'')+'</div></div>'+
    (photo?'<img class="seat-overview-photo" src="'+E(photo)+'" alt="" loading="lazy" onerror="this.hidden=true">':'');
}
function seatShiftSlots_(seatId,list,blocked,scheduled){
  var assignments=new Map(),id=seatId.toUpperCase();
  list.forEach(function(member){
    var shift=(member.shift||'').trim().toUpperCase();
    if(!assignments.has(shift))assignments.set(shift,[]);
    assignments.get(shift).push(member);
  });
  var shifts=['S1','S2','S3','S4','FULL'];
  var held=shifts.filter(function(shift){return blocked[id+'-'+shift];});
  var allDay=standardSeatLayout?list.some(function(member){return assignedSeatShift_(member)==='FULL';}):assignments.has('FULL');
  var offered=allDay||blocked[id]?[]:scheduled.filter(function(shift){return shift!=='FULL'||!list.length&&!held.length;});
  return Array.from(new Set(shifts.filter(function(shift){return offered.includes(shift)||assignments.has(shift)||held.includes(shift);}).concat(Array.from(assignments.keys())))).map(function(shift){
    return {shift:shift,members:assignments.get(shift)||[],hold:blocked[id+'-'+shift]};
  });
}
function availableSeatShiftsHtml_(seatId,slots){
  if(!slots.length)return '';
  return '<div class="sb-slot-actions"><strong>Available shifts</strong>'+slots.map(function(slot){
    var label=E(seatShiftLabel_(slot.shift));
    return '<button type="button" class="sb-slot-free" aria-label="Open available '+label+' for seat '+E(seatId)+'" onclick="event.stopPropagation();openFreeSeatAction(\''+E(seatId)+'\',\''+slot.shift+'\')">'+ico_('plus',12)+label+'</button>';
  }).join('')+'</div>';
}
function seatHoldHtml_(seatId,shift,reason){
  var blockId=seatId.toUpperCase()+(shift?'-'+shift:'');
  var action=shift?'toggleBlockSeatShift(\''+E(blockId)+'\')':'toggleBlockSeat(\''+E(seatId)+'\')';
  var label=standardSeatLayout?'Reserved':'Held';
  return '<button type="button" class="sb-slot-held" onclick="event.stopPropagation();'+action+'" title="'+(standardSeatLayout?'Remove reservation':'Remove hold')+'">'+ico_('lock',13)+
    '<span><strong>'+label+'</strong>'+(reason===label?'':' · '+E(reason))+'</span></button>';
}
function seatShiftHeading_(shift,locked){
  var label=seatShiftLabel_(shift);
  return '<div class="sb-slot-label">'+(shift==='FULL'?ico_('fullday',13):shiftSvg_(parseInt(shift.slice(1),10)||1,label))+
    '<span>'+E(label)+'</span>'+(locked.has(shift)?'<span class="sb-shift-lock">'+ico_('lock',11)+'Locked</span>':'')+'</div>';
}
function closeSeatMenu_(){var m=document.getElementById('seatMenu');if(m)m.remove();}
function openSeatMenu_(btn,seatId){
  closeSeatMenu_();
  var list=seatAssignments_().get(standardSeatLayout?seatId.toUpperCase():seatId)||[];
  var menu=document.createElement('div');
  menu.className='sb-menu';menu.id='seatMenu';menu.setAttribute('role','menu');
  function add(label,fn){var b=document.createElement('button');b.textContent=label;b.setAttribute('role','menuitem');b.onclick=function(e){e.stopPropagation();closeSeatMenu_();fn();};menu.appendChild(b);}
  add('Open seat details',function(){openSeatSheet(seatId)});
  list.forEach(function(m){
    var name=m.name||'Member';
    var sep=document.createElement('div');sep.className='mi-sep';menu.appendChild(sep);
    add('Renew · '+name,function(){openMemberSheet(m.memberid);setTimeout(function(){openRenewMember(m.memberid)},120)});
    var ph=(m.phone||'').replace(/\D/g,'');
    if(ph){
      add('Call · '+name,function(){location.href='tel:'+ph});
      add('WhatsApp · '+name,function(){waRenewal(m.memberid)});
    }
  });
  document.body.appendChild(menu);
  var r=btn.getBoundingClientRect();
  var w=menu.offsetWidth,h=menu.offsetHeight;
  var left=Math.min(window.innerWidth-w-8,Math.max(8,r.right-w));
  var top=r.bottom+4;if(top+h>window.innerHeight-8)top=Math.max(8,r.top-h-4);
  menu.style.left=left+'px';menu.style.top=top+'px';
}
document.addEventListener('click',function(e){
  var k=e.target.closest&&e.target.closest('.sb-kebab');
  if(k){e.stopPropagation();e.preventDefault();openSeatMenu_(k,k.getAttribute('data-seat'));return;}
  var seat=e.target.closest&&e.target.closest('[data-seat-open]');
  if(seat){
    closeSeatMenu_();
    if(seat.hasAttribute('data-seat-free'))openFreeSeatAction(seat.dataset.seatOpen,'');
    else openSeatSheet(seat.dataset.seatOpen);
    return;
  }
  var lr=e.target.closest&&e.target.closest('.sb-lrow');
  if(lr&&!e.target.closest('.sb-slot-free,.sb-slot-held')){
    var sid=lr.dataset.seat;
    if(standardSeatLayout)openSeatSheet(sid);
    else if(lr.dataset.free==='1')openFreeSeatAction(sid,'');
    else if(lr.dataset.held==='1')toggleBlockSeat(sid);
    else openSeatSheet(sid);
    return;
  }
  if(!(e.target.closest&&e.target.closest('#seatMenu')))closeSeatMenu_();
},true);
document.addEventListener('keydown',function(e){if(e.key==='Escape')closeSeatMenu_()});
window.addEventListener('scroll',closeSeatMenu_,{passive:true});
function renderSeatsModern(refreshOccupancy){
  var grid=$('seatGrid'),controls=$('seatControls'),curFloor=currentFloor_();
  if(seatCardObserver)seatCardObserver.disconnect();
  grid.style.gridTemplateColumns='';
  var bySeat=seatAssignments_(),blocked=blockedSeats(),locked=lockedShiftKeys_();
  var occupancy=standardSeatLayout?seatOccupancy_(bySeat,blocked,locked):null;
  var floorBar=buildFloorTabs_(occupancy);
  if(occupancy){
    if(refreshOccupancy)renderStandardOccupancy_(occupancy);
    $('seatsUtil').innerHTML=curFloor?'<span class="map-floor-name">'+E(curFloor.name)+'</span>'+seatCountsHtml_(occupancy.floors.get(curFloor.n),'Fully free','Reserved'):'';
  }else $('seatsUtil').innerHTML=ico_('seat',15)+'<span>'+bySeat.size+' / '+totalSeats_()+' occupied</span>';
  if(!curFloor){
    if(controls)controls.innerHTML=floorBar;
    grid.innerHTML=(controls?'':floorBar)+'<div class="empty">All floors are locked.</div>';
    return;
  }

  var scheduled=bookableSeatShifts_(locked).filter(function(shift){return shift!=='FULL';});

  function expiryLabel(member){
    var days=daysToExpiry(member);
    return days==null?'Expiry not set':days<0?Math.abs(days)+'d ago':days===0?'Expires today':days+'d left';
  }

  function payStatus(m){
    if((m.status||'').toLowerCase()==='pending')return 'pending';
    var d=daysToExpiry(m);
    if(d!=null&&d<0)return 'over';
    return feeStatus(m);
  }
  function feeStatus(m){
    var payment=payInfo(m);
    if(payment.isDue)return 'due';
    return payment.price>0||payment.settled>0?'paid':'unpriced';
  }
  function ringColors(ps){
    if(ps==='over')return {rc:'#DC2626',rb:'#FEF2F2'};
    if(ps==='due') return {rc:'#D97706',rb:'#FFFBEB'};
    if(ps==='pending')return {rc:'var(--hold)',rb:'var(--hold-bg)'};
    if(ps==='unpriced')return {rc:'var(--ink-4)',rb:'var(--line)'};
    return {rc:'#059669',rb:'#ECFDF5'};
  }
  var payLabels={over:['expired','Expired'],due:['cash','Due'],pending:['hourglass','Pending'],unpriced:['cash','Fee unset'],paid:['free','Paid']};
  function payChip(ps){
    var label=payLabels[ps];
    return '<span class="sb-pay '+ps+'">'+ico_(label[0],10)+label[1]+'</span>';
  }
  function progBar(m,ps){
    var d=daysToExpiry(m);
    var plan=30;try{var po=plans.filter(function(p){return (p.name||p.plan||'')===m.plan})[0];if(po){var dur=po.duration||po.unit||'';var nm=String(dur||'').match(/(\d+)/);if(nm)plan=parseInt(nm[1],10)||30;}}catch(e){}
    var pct=d==null?50:Math.round(Math.min(100,Math.max(0,(plan-Math.max(0,d))/plan*100)));
    var dTxt=expiryLabel(m);
    return '<div class="sb-prog">'+
      '<div class="sb-prog-row"><span class="sb-prog-d">'+dTxt+'</span></div>'+
      '<div class="sb-prog-track"><div class="sb-prog-fill" style="width:'+pct+'%;background:'+ringColors(ps).rc+'"></div></div>'+
    '</div>';
  }
  function occBlock(m){
    var ps=payStatus(m);
    var rc=ringColors(ps);
    var showBigPhoto=seatShowPhotos&&!!m.photourl;
    var avCls='sb-av'+(showBigPhoto?' sb-av-lg':'');
    var avContent=m.photourl&&(!standardSeatLayout||seatShowPhotos)
      ?'<img src="'+E(m.photourl)+'" alt="" loading="lazy">':E(ini(m.name));
    var name=(m.name||'').trim();
    var plan=(m.plan||'').trim();
    var nameMarkup=standardSeatLayout?'<button type="button" class="sb-name seat-member-button" data-summary-member="'+E(m.memberid||'')+'">'+E(name||'Member')+'</button>':'<div class="sb-name">'+E(name||'Member')+'</div>';
    var expiry=fmtDate(m.expirydate);
    var facts=standardSeatLayout?
      '<div class="seat-member-facts"><span class="seat-member-expiry'+(ps==='over'?' is-expired':'')+'">'+
      (expiry?'<span>'+E(expiry)+'</span>':'')+'<strong>'+(ps==='over'?'Expired ':'')+expiryLabel(m)+'</strong></span>'+
      '<span class="seat-member-payment">'+(ps==='pending'?payChip(ps):'')+payChip(feeStatus(m))+'</span></div>':
      progBar(m,ps)+payChip(ps);
    return '<div class="sb-occ">'+
      '<div class="'+avCls+'" style="--rc:'+rc.rc+';--rb:'+rc.rb+'">'+avContent+'</div>'+
      '<div class="sb-person">'+nameMarkup+
      (plan?'<div class="sb-plan">'+E(plan)+'</div>':'')+'</div>'+
      facts+
    '</div>';
  }

  function flagClass(list){
    var pss=list.map(payStatus);
    if(pss.includes('over'))return ' flag-over';
    if(pss.includes('due'))return ' flag-soon';
    if(pss.includes('pending'))return ' flag-pending';
    return '';
  }


  function seatButton(seatId){
    return '<button type="button" class="sb-seat-id" aria-label="Open seat '+E(seatId)+'">'+E(seatId)+'</button>';
  }

  function mapSeatState(list,held){
    if(!list.length)return held?{label:'Reserved',tone:'held',icon:'lock'}:{label:'Fully free',tone:'available',icon:'plus'};
    var flag=flagClass(list);
    if(flag===' flag-over')return {label:'Expired',tone:'expired',icon:'expired'};
    if(flag===' flag-soon')return {label:'Fee due',tone:'due',icon:'cash'};
    if(flag===' flag-pending')return {label:'Pending',tone:'pending',icon:'hourglass'};
    return {label:'Occupied',tone:'assigned',icon:'seat'};
  }
  function stateBadge(state){
    return '<span class="seat-map-state">'+ico_(state.icon,12)+state.label+'</span>';
  }
  function detailSeat(id,list,holdHtml,shownSlots,available,state){
    var seatId=E(id);
    var label='<button type="button" class="sb-seat-id" data-seat-open="'+seatId+'" aria-label="Open seat '+seatId+'">'+seatId+'</button>';
    var actions=list.length?'<button type="button" class="sb-kebab" data-seat="'+seatId+'" aria-label="Actions for seat '+seatId+'" title="Seat actions">⋮</button>':'';
    return '<article class="sb-card seat-detail-card" data-seat="'+seatId+'" data-tone="'+state.tone+'">'+
      '<header class="sb-hd"><h3>'+label+'</h3>'+stateBadge(state)+actions+'</header>'+
      (state.tone==='available'?'<button type="button" class="seat-free-action" data-seat-open="'+seatId+'" data-seat-free aria-label="Enroll or reserve seat '+seatId+'">'+ico_('plus',14)+'Enroll or reserve</button>':
        holdHtml+shownSlots.map(function(slot){
          return '<div class="sb-slot">'+seatShiftHeading_(slot.shift,locked)+(slot.hold?seatHoldHtml_(id,slot.shift,slot.hold):'')+
            slot.members.map(occBlock).join('')+'</div>';
        }).join('')+availableSeatShiftsHtml_(id,available))+
      '</article>';
  }

  var options=standardSeatLayout?['fit'].concat(seatColumnOptions):seatColumnOptions;
  var colsBtns=options.map(function(n){
    var label=n==='fit'?'Fit to screen':n+' columns';
    return '<button type="button" class="sb-col-btn'+(seatCardCols===n?' act':'')+'" data-seat-control="columns-'+n+'" onclick="setSeatCols('+JSON.stringify(n).replace(/"/g,'&quot;')+')" aria-pressed="'+(seatCardCols===n)+'" aria-label="'+label+'">'+(n==='fit'?'Fit':n)+'</button>';
  }).join('');
  var photoToggle='<button type="button" class="sb-col-btn sb-photo-btn'+(seatShowPhotos?' act':'')+'" onclick="setSeatPhotos('+(seatShowPhotos?'false':'true')+')" data-seat-control="photos" aria-pressed="'+seatShowPhotos+'">'+ico_('camera',16)+'Photos</button>';
  var viewToggle='<span class="sb-view">'+['grid','list'].map(function(view){
    var label=view==='grid'?'Grid':'List';
    return '<button type="button" class="sb-col-btn'+(seatView===view?' act':'')+'" onclick="setSeatView(\''+view+'\')" data-seat-control="view-'+view+'" aria-label="'+label+' view" aria-pressed="'+(seatView===view)+'">'+ico_(view,15)+label+'</button>';
  }).join('')+'</span>';
  var columnLabel='<span class="sb-col-lbl seat-control-label">'+ico_('columns',15)+'Columns</span>';
  var gridOptions=standardSeatLayout?'<span class="seat-column-options" role="group" aria-label="Seat grid columns">'+columnLabel+colsBtns+'</span>'+photoToggle:columnLabel+colsBtns+photoToggle;
  var toolbar='<div class="sb-toolbar" style="flex-wrap:wrap">'+viewToggle+(seatView==='grid'?gridOptions:'')+'</div>';
  var columns=standardSeatLayout&&seatCardCols!=='fit'?Math.min(seatCardCols,curFloor.count):seatCardCols;
  var template=columns==='fit'?'repeat(auto-fill,minmax(min(100%,var(--seat-tile-min)),1fr))':
    'repeat('+columns+',minmax(var(--seat-card-min,0px),1fr))';
  var scrollHint=standardSeatLayout&&columns!=='fit'?'Scroll sideways to see all '+columns+' columns, or choose Fit.':
    'Scroll the seat map sideways, or switch to List.';
  var html=seatView==='list'?'<div class="sb-list">':
    '<p id="seatScrollHint" class="seat-scroll-hint" hidden>'+scrollHint+'</p>'+
    '<div class="sb-wrap" id="seatMapScroll" role="region" aria-label="Seat map grid"><div class="sb-grid'+
    (standardSeatLayout?' seat-board':'')+'" style="grid-template-columns:'+template+'">';

  for(var i=1;i<=curFloor.count;i++){
    var id=floorSeatId_(curFloor,i),list=bySeat.get(standardSeatLayout?id.toUpperCase():id)||[];
    var heldReason=blocked[id.toUpperCase()];
    var slots=seatShiftSlots_(id,list,blocked,scheduled);
    var shownSlots=slots.filter(function(slot){return slot.members.length||slot.hold;});
    var available=slots.filter(function(slot){return !slot.members.length&&!slot.hold;});
    var open=!list.length&&!heldReason&&!shownSlots.length;
    var holdHtml=heldReason?seatHoldHtml_(id,'',heldReason):'';
    var state=standardSeatLayout?mapSeatState(list,!!heldReason||(!list.length&&!open)):null;

    if(seatView==='list'){
      var lines=holdHtml+shownSlots.map(function(slot){
        return '<div class="lr-slot">'+seatShiftHeading_(slot.shift,locked)+(slot.hold?seatHoldHtml_(id,slot.shift,slot.hold):'')+
          slot.members.map(function(member){
            return '<div class="lr-line"><div class="lr-info"><span class="lr-name">'+E(member.name||'Member')+'</span>'+
              (member.plan?'<span class="lr-sh">'+E(member.plan)+'</span>':'')+'</div><div class="lr-right">'+
              '<span class="lr-days">'+expiryLabel(member)+'</span>'+(member.expirydate?'<span class="lr-days">'+E(fmtDate(member.expirydate))+'</span>':'')+payChip(payStatus(member))+'</div></div>';
          }).join('')+'</div>';
      }).join('');
      if(!open)lines+=availableSeatShiftsHtml_(id,available);
      html+='<div class="sb-lrow'+(open?' free':'')+'" data-seat="'+E(id)+'"'+(state?' data-tone="'+state.tone+'"':'')+(open?' data-free="1"':'')+(heldReason&&!list.length?' data-held="1"':'')+'>'+
        '<button type="button" class="lr-seat" aria-label="Open seat '+E(id)+'">'+E(id)+'</button>'+
        '<div class="lr-body">'+(state?stateBadge(state)+(open?'':lines):open?'<span class="lr-free">Available</span>':lines)+'</div></div>';
      continue;
    }

    if(standardSeatLayout){
      html+=detailSeat(id,list,holdHtml,shownSlots,available,state);
      continue;
    }

    if(open){
      html+='<div class="sb-card sb-empty" onclick="openFreeSeatAction(\''+E(id)+'\',\'\')">'+
        '<div class="sb-hd">'+seatButton(id)+'</div><div class="sb-avail"><div class="sb-avail-plus">+</div><div class="sb-avail-lbl">Available</div></div></div>';
      continue;
    }

    var fullOnly=!heldReason&&shownSlots.length===1&&shownSlots[0].shift==='FULL'&&!shownSlots[0].hold;
    var kind=heldReason?'Held':fullOnly?seatShiftLabel_('FULL')+(locked.has('FULL')?' · Locked':''):list.length?'Split shift':'Shift holds';
    var onOpen=heldReason&&!list.length?'toggleBlockSeat':'openSeatSheet';
    html+='<div class="sb-card'+(heldReason?' sb-reserved':flagClass(list))+'" onclick="'+onOpen+'(\''+E(id)+'\')">'+
      '<div class="sb-hd">'+seatButton(id)+'<span class="sb-seat-type">'+E(kind)+'</span></div>'+
      (list.length?'<button type="button" class="sb-kebab" data-seat="'+E(id)+'" aria-label="Seat actions" title="Actions">⋮</button>':'')+
      holdHtml+shownSlots.map(function(slot){
        return '<div class="sb-slot">'+(fullOnly?'':seatShiftHeading_(slot.shift,locked))+(slot.hold?seatHoldHtml_(id,slot.shift,slot.hold):'')+
          slot.members.map(occBlock).join('')+'</div>';
      }).join('')+
      availableSeatShiftsHtml_(id,available)+
    '</div>';
  }
  if(controls)controls.innerHTML=floorBar+toolbar;
  grid.innerHTML=(controls?'':floorBar+toolbar)+html+(seatView==='list'?'</div>':'</div></div>');
  if(seatCardObserver&&seatView==='grid'){
    Array.from($('seatMapScroll').firstElementChild.children).forEach(function(card){
      seatCardObserver.observe(card,{box:'border-box'});
    });
  }
  syncSeatMapOverflow_();
}

function blockedSeats(){
  var map={};
  (cfg('blockedseats','')||'').split(',').forEach(function(part){
    var p=part.trim();if(!p)return;
    var col=p.indexOf(':');
    var seat=col>=0?p.slice(0,col).trim().toUpperCase():p.toUpperCase();
    var label=col>=0?p.slice(col+1).trim():'Not available';
    if(seat)map[seat]=label||'Not available';
  });
  return map;
}
function toggleBlockSeatShift(key){
  var blocked=blockedSeats();
  if(!blocked[key]||!confirm((standardSeatLayout?'Remove the reservation ':'Unblock ')+'"'+blocked[key]+'" for this shift?'))return;
  var newVal=Object.keys(blocked).filter(function(k){return k!==key}).map(function(k){return k+':'+blocked[k]}).join(',');
  sendCmd({action:'updateConfig',key:'BlockedSeats',value:newVal},function(){
    config['blockedseats']=newVal;renderSeats();toast(standardSeatLayout?'Reservation removed':'Shift unblocked','ok');
    var view=$('sheetBody').querySelector('.seat-dialog-head');
    if(view&&$('sheet').classList.contains('show'))openSeatSheet(view.dataset.seatId);
  });
}
function toggleBlockSeat(id){
  var blocked=blockedSeats();
  var isBlocked=!!(blocked[id.toUpperCase()]);
  if(isBlocked){
    var newVal=Object.keys(blocked).filter(function(k){return k!==id.toUpperCase()}).map(function(k){return k+':'+blocked[k]}).join(',');
    sendCmd({action:'updateConfig',key:'BlockedSeats',value:newVal},function(){
      config['blockedseats']=newVal;renderSeats();toast(standardSeatLayout?'Reservation removed for seat '+id:'Seat '+id+' unblocked','ok');closeSheet();
    });
  }else{
    var label=prompt('Label for seat '+id+' (e.g. Reserved, Staff, Maintenance):','Reserved');
    if(!label)return;
    var existing=Object.keys(blocked).map(function(k){return k+':'+blocked[k]}).join(',');
    var newVal2=(existing?existing+',':'')+id.toUpperCase()+':'+label.trim();
    sendCmd({action:'updateConfig',key:'BlockedSeats',value:newVal2},function(){
      config['blockedseats']=newVal2;renderSeats();toast('Seat '+id+(standardSeatLayout?' reserved as "':' blocked as "')+label+'"','ok');closeSheet();
    });
  }
}
function renderSeats(){
  if(standardSeatLayout&&!$('seatOverviewOccupancy'))renderSeatsHero();
  renderSeatsModern(true);
}

function openFreeSeatAction(seatId, shift){
  if(lockedShiftKeys_().has(shift)){toast('This shift is locked for new enrollments.','err');return;}
  var shiftLabel=shift?seatShiftLabel_(shift):'';
  var heading=shiftLabel?(seatId+' · '+shiftLabel+' (Free)'):('Seat '+seatId+(standardSeatLayout?' · Fully free':' · Available'));
  var subText=shiftLabel?'This shift slot is free. What would you like to do?':'This seat is fully free. What would you like to do?';

  var enrollLabel=shiftLabel?'Enroll member for '+shiftLabel:'Enroll new member';
  var blockLabel=standardSeatLayout?(shiftLabel?'Reserve for '+shiftLabel:'Reserve this seat'):
    shiftLabel?'Block '+shiftLabel+' shift':'Block this seat';

  $('sheetBody').innerHTML=
    '<div style="padding:20px 16px 8px">'+
      '<div style="font:700 17px var(--F);color:var(--ink);margin-bottom:4px">'+E(heading)+'</div>'+
      '<div style="font-size:13px;color:var(--ink-3);margin-bottom:22px">'+subText+'</div>'+
      '<div style="display:flex;flex-direction:column;gap:12px">'+
        '<button onclick="closeSheet();openEnrollSheet(\''+E(seatId)+'\',\''+E(shift)+'\')" '+
          'style="display:flex;align-items:center;gap:14px;padding:16px;background:var(--brand-bg);border:1.5px solid var(--brand);border-radius:14px;cursor:pointer;text-align:left;width:100%">'+
          '<span style="font-size:24px">📋</span>'+
          '<div><div style="font:700 14px var(--F);color:var(--brand)">'+E(enrollLabel)+'</div>'+
          '<div style="font-size:12px;color:var(--ink-3);margin-top:2px">Open quick-enroll form</div></div>'+
        '</button>'+
        '<button onclick="blockFreeSeatShift(\''+E(seatId)+'\',\''+E(shift)+'\')" '+
          'style="display:flex;align-items:center;gap:14px;padding:16px;background:#fff;border:1.5px solid var(--line-dk);border-radius:14px;cursor:pointer;text-align:left;width:100%">'+
          '<span style="font-size:24px">🚫</span>'+
          '<div><div style="font:700 14px var(--F);color:var(--ink-2)">'+E(blockLabel)+'</div>'+
          '<div style="font-size:12px;color:var(--ink-3);margin-top:2px">'+(standardSeatLayout?'Set it aside for staff, maintenance, or another reason':'Mark as reserved/unavailable')+'</div></div>'+
        '</button>'+
      '</div>'+
    '</div>';
  openSheet();
}

function blockFreeSeatShift(seatId, shift){
  var label=prompt('Label for '+seatId+(shift?' ('+shift+')':'')+' (e.g. Reserved, Staff):','Reserved');
  if(!label)return;
  var blocked=blockedSeats();
  var key=shift?seatId.toUpperCase()+'-'+shift.toUpperCase():seatId.toUpperCase();
  var existing=Object.keys(blocked).map(function(k){return k+':'+blocked[k]}).join(',');
  var newVal=(existing?existing+',':'')+key+':'+label.trim();
  sendCmd({action:'updateConfig',key:'BlockedSeats',value:newVal},function(){
    config['blockedseats']=newVal;renderSeats();toast(seatId+(shift?' '+shift:'')+(standardSeatLayout?' reserved':' blocked'),'ok');closeSheet();
  });
}

// ─── Active list + pending banner ───
function renderPending(){
  var pend=pendingMembers();
  if(!pend.length){$('pendingBanner').classList.remove('show');return}
  $('pendingBanner').classList.add('show');
  $('pendingSub').innerHTML='&nbsp;· '+pend.length+' to review';
  $('pendingList').innerHTML=pend.map(function(m){
    var shiftPill='';
    if(m.shift){
      var isFullShift=(m.shift||'').toUpperCase()==='FULL';
      var shiftTxt=isFullShift?('☀️ '+cfg('fulldaylabel','Full Day')):(shiftIcon_(parseInt((m.shift||'').slice(1),10)||1,cfg('shift'+(m.shift||'').slice(1)+'label',''))+' '+cfg('shift'+(m.shift||'').slice(1)+'label',m.shift));
      shiftPill='<span class="pr-shift-pill">'+E(shiftTxt)+'</span>';
    }
    var ph=(m.phone||'').replace(/\D/g,'');
    var dupMatch=ph?activeMembers().filter(function(a){return (a.phone||'').replace(/\D/g,'')==ph&&a.memberid!==m.memberid})[0]:null;
    var dupBadge=dupMatch?'<span style="font-size:9.5px;font-weight:700;background:#fffbeb;color:#b45309;border:1px solid #fde68a;border-radius:5px;padding:1px 6px;margin-left:4px">⚠ exists · '+E(dupMatch.name)+'</span>':'';
    return '<div class="pending-row">'+
      '<div class="av">'+(m.photourl?'<img src="'+E(m.photourl)+'" style="width:100%;height:100%;object-fit:cover;border-radius:inherit">':E(ini(m.name)))+'</div>'+
      '<div class="body" onclick="openMemberSheet(\''+E(m.memberid)+'\')" style="cursor:pointer">'+
        '<div class="nm">'+E(m.name)+dupBadge+'</div>'+
        '<div class="meta">'+E(m.plan||'—')+shiftPill+'</div>'+
      '</div>'+
      '<div class="actions">'+
        '<button class="btn-approve" onclick="event.stopPropagation();approveMember(\''+E(m.memberid)+'\')" title="Approve">✓</button>'+
        '<button class="btn-reject" onclick="event.stopPropagation();rejectMember(\''+E(m.memberid)+'\')" title="Reject">✕</button>'+
      '</div>'+
    '</div>';
  }).join('');
}

function onSearchInput(){
  var v=($('actSearch').value||'').trim();
  $('clearQ').classList.toggle('show',!!v);
  renderActive();
}
function clearSearch(){
  $('actSearch').value='';
  $('clearQ').classList.remove('show');
  renderActive();
  $('actSearch').focus();
}
function setFilter(key){activeFilter=key;renderActive()}

function renderFilterChips(){
  var act=activeMembers();
  var pend=pendingMembers();
  var expiring=act.filter(function(m){var d=daysToExpiry(m);return d!=null&&d>=0&&d<=3}).length;
  var expired=act.filter(function(m){var d=daysToExpiry(m);return d!=null&&d<0}).length;
  var healthy=act.length-expiring-expired;
  var n=Math.min(4,Math.max(1,parseInt(cfg('shiftcount','2'),10)||2));
  var enableShifts=isYes('enableshifts','yes'),enableFull=isYes('enablefullday','yes');
  var shiftSelect=$('memberShift');
  var chipContainer=$('filterChips');
  var focusedChip=chipContainer.contains(document.activeElement)?document.activeElement.dataset.memberFilter:null;
  var shiftCounts={};
  if(enableShifts){for(var i=1;i<=n;i++){var key='S'+i;shiftCounts[key]=act.filter(function(m){return (m.shift||'').toUpperCase()===key}).length}}
  if(enableFull){shiftCounts.FULL=act.filter(function(m){return (m.shift||'').toUpperCase()==='FULL'}).length}

  var chipTips={due:'Balance still owed on the plan',all:'Active and pending members',active:'More than 3 days left',pending:'Waiting for approval',expiring:'Expiring within 3 days',expired:'Past expiry date'};
  function chip(key,label,count,kind){
    var actCls=activeFilter===key?' act':'';
    var k=kind?' '+kind:'';
    return '<button type="button" class="fc'+k+actCls+'" data-member-filter="'+key+'" aria-pressed="'+(activeFilter===key)+'" onclick="setFilter(\''+key+'\')"'+(chipTips[key]?' title="'+chipTips[key]+'"':'')+'>'+E(label)+'<span class="fc-count">'+count+'</span></button>';
  }
  var html='';
  html+=chip('all','All',act.length+pend.length,'');
  html+=chip('active','Active',healthy,'');
  if(pend.length||activeFilter==='pending')html+=chip('pending','Pending',pend.length,'hold');
  if(expiring||activeFilter==='expiring')html+=chip('expiring','Expiring ≤3d',expiring,'warn');
  var weekCount=act.filter(function(m){return inRenewalWindow_(m,0,7)}).length;
  if(activeFilter==='renewals-week')html+=chip('renewals-week','Renewals within 7 days',weekCount,'warn');
  if(activeFilter==='renewals-later')html+=chip('renewals-later','Renewals in 8–14 days',act.filter(function(m){return inRenewalWindow_(m,8,14)}).length,'warn');
  var dueN=act.filter(function(m){return payInfo(m).isDue}).length;
  if(dueN||activeFilter==='due')html+=chip('due','Fee due',dueN,'warn');
  if(expired||activeFilter==='expired')html+=chip('expired','Expired',expired,'err');
  var options='<option value="all">All shifts</option>';
  function addShift(key,label,count,icon,kind){
    if(shiftSelect)options+='<option value="'+key+'">'+E(label)+' ('+count+')</option>';
    else if(count)html+=chip(key,icon+' '+label,count,kind);
  }
  if(enableShifts){for(var i=1;i<=n;i++){var key='S'+i;var label=cfg('shift'+i+'label','Shift '+i);addShift(key.toLowerCase(),label,shiftCounts[key],shiftIcon_(i,label));}}
  if(enableFull)addShift('full',cfg('fulldaylabel','Full Day'),shiftCounts.FULL,'☀️','fd');
  if(enableShifts||enableFull)html+='<button type="button" class="fc members-shift-info" data-member-filter="shift-info" onclick="toggleShiftLegend_()" title="Show shift timings" aria-label="Show shift timings" aria-controls="shiftLegend" aria-pressed="'+_legendOpen+'">'+(shiftSelect?ico_('info',16):'ⓘ')+'</button>';
  chipContainer.innerHTML=html;
  if(focusedChip)chipContainer.querySelector('[data-member-filter="'+focusedChip+'"]')?.focus({preventScroll:true});
  if(shiftSelect){
    if(shiftSelect.innerHTML!==options)shiftSelect.innerHTML=options;
    shiftSelect.hidden=!enableShifts&&!enableFull;
    shiftSelect.value=/^(s[1-4]|full)$/.test(activeFilter)?activeFilter:'all';
    if(shiftSelect.selectedIndex<0)shiftSelect.value='all';
    renderMemberMetrics_(act.length+pend.length,weekCount,expired,dueN);
  }

  var legend='';
  if(enableShifts||enableFull){
    if(enableFull)legend+='<span class="sl-item"><span class="sl-icon full">☀️</span>'+E(cfg('fulldaylabel','Full Day'))+' (all shifts)</span>';
    if(enableShifts){for(var i=1;i<=n;i++){legend+='<span class="sl-item"><span class="sl-icon half">'+shiftIcon_(i,cfg('shift'+i+'label',''))+'</span>'+E(cfg('shift'+i+'label','Shift '+i))+(cfg('shift'+i+'time','')?'<span style="opacity:.6;margin-left:2px">('+E(cfg('shift'+i+'time',''))+')</span>':'')+'</span>'}}
  }
  $('shiftLegend').innerHTML=legend;
  $('shiftLegend').style.display=_legendOpen?'':'none';
}
function renderMemberMetrics_(total,week,expired,due){
  var metrics=$('memberMetrics');
  var focused=metrics.contains(document.activeElement)?document.activeElement.dataset.memberFilter:null;
  metrics.innerHTML=[
    ['all','All members',total,'users','members-all'],
    ['renewals-week','Renewals in 7 days',week,'calendar','members-soon'],
    ['expired','Expired memberships',expired,'expired','members-expired'],
    ['due','Members with fees due',due,'cash','members-due']
  ].map(function(metric){
    var key=metric[0];
    return '<button type="button" class="members-metric '+metric[4]+'" data-member-filter="'+key+'" aria-pressed="'+(activeFilter===key)+'" onclick="setFilter(\''+key+'\')">'+
      '<span class="members-metric-icon">'+ico_(metric[3],18)+'</span><span class="members-metric-arrow">'+ico_('arrow-right',15)+'</span>'+
      '<strong>'+metric[2].toLocaleString('en-IN')+'</strong><span class="members-metric-label">'+metric[1]+'</span></button>';
  }).join('');
  if(focused)metrics.querySelector('[data-member-filter="'+focused+'"]')?.focus({preventScroll:true});
}
var _legendOpen=false;
try{_legendOpen=localStorage.getItem('dash_legend')==='1'}catch(e){}
function toggleShiftLegend_(){
  _legendOpen=!_legendOpen;
  try{localStorage.setItem('dash_legend',_legendOpen?'1':'0')}catch(e){}
  renderFilterChips();
}

function applyActiveFilter(rows){
  switch(activeFilter){
    case 'active':   return rows.filter(function(m){var d=daysToExpiry(m);return d==null||d>3});
    case 'pending':  return pendingMembers();
    case 'expiring': return rows.filter(function(m){var d=daysToExpiry(m);return d!=null&&d>=0&&d<=3});
    case 'renewals-week': return rows.filter(function(m){return inRenewalWindow_(m,0,7)});
    case 'renewals-later': return rows.filter(function(m){return inRenewalWindow_(m,8,14)});
    case 'expired':  return rows.filter(function(m){var d=daysToExpiry(m);return d!=null&&d<0});
    case 'due':      return rows.filter(function(m){return payInfo(m).isDue});
    case 'full':     return rows.filter(function(m){return (m.shift||'').toUpperCase()==='FULL'});
    case 's1': case 's2': case 's3': case 's4':
      var sk=activeFilter.toUpperCase();
      return rows.filter(function(m){return (m.shift||'').toUpperCase()===sk});
    default: return rows;
  }
}

function seatNum_(m){
  var s=String(m.seat||'').trim();
  if(!s)return 99999;
  var fm=s.match(/^F(\d+)_(\d+)$/i);
  if(fm)return parseInt(fm[1],10)*1000+parseInt(fm[2],10);
  var n=parseInt(s.replace(/\D/g,''),10);
  return isNaN(n)?99998:n;
}
function compareBySeatAsc_(a,b){
  var na=seatNum_(a),nb=seatNum_(b);
  if(na!==nb)return na-nb;
  return String(a.name||'').localeCompare(String(b.name||''));
}

function toggleActiveView(){
  activeView=activeView==='cards'?'list':'cards';
  localStorage.setItem('dash_active_view',activeView);
  renderActive();
}
function updateViewToggleBtn(){
  var btn=$('viewToggle');if(!btn)return;
  btn.innerHTML=$('memberMetrics')?ico_(activeView==='cards'?'list':'grid',18):(activeView==='cards'?'☰':'⊞');
  btn.title=activeView==='cards'?'Switch to list view':'Switch to card view';
  btn.setAttribute('aria-label',btn.title);
}

function renderActiveList(rows){
  var cur=cfg('currency','₹');
  var directory=!!$('memberMetrics');
  var IC_CLOCK='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
  var IC_WARN='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.3 3.6L1.8 18a2 2 0 001.7 3h17a2 2 0 001.7-3L13.7 3.6a2 2 0 00-3.4 0z"/><path d="M12 9v4M12 17h.01"/></svg>';
  var IC_OK='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg>';
  var IC_CALL='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.9v3a2 2 0 01-2.2 2 19.8 19.8 0 01-8.6-3.1 19.5 19.5 0 01-6-6 19.8 19.8 0 01-3.1-8.7A2 2 0 014.1 2h3a2 2 0 012 1.7c.1.9.3 1.8.6 2.7a2 2 0 01-.5 2.1L8.1 9.9a16 16 0 006 6l1.4-1.1a2 2 0 012.1-.5c.9.3 1.8.5 2.7.6a2 2 0 011.7 2z"/></svg>';
  var IC_WA='<svg viewBox="0 0 24 24" fill="currentColor"><path d="M17.5 14.4c-.3-.1-1.7-.9-2-1-.3-.1-.5-.1-.6.1l-.9 1.1c-.2.2-.3.2-.6.1-1.5-.7-2.5-1.3-3.5-3-.3-.5.3-.4.8-1.4.1-.2 0-.3 0-.5l-1-2.3c-.2-.6-.5-.5-.7-.5h-.5c-.2 0-.5.1-.8.4-1.1 1-1.1 2.5-1.1 2.6.1.2 1.1 3.3 4.2 5 2 1 2.5 1 3.4.9.6 0 1.7-.7 2-1.4.2-.6.2-1.2.2-1.3-.1-.1-.3-.2-.6-.3z"/><path d="M12 2a10 10 0 00-8.6 15l-1.4 4 4.1-1.3A10 10 0 1012 2zm0 18a8 8 0 01-4.1-1.1l-.3-.2-2.4.8.8-2.4-.2-.3A8 8 0 1112 20z"/></svg>';
  var IC_BELL='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 01-3.4 0"/></svg>';
  var thead='<thead><tr>'+
    '<th class="th-seat" style="width:58px">Seat</th>'+
    '<th>Member</th>'+
    '<th class="th-expiry" style="width:150px">Enrolled → Expires</th>'+
    '<th class="th-r" style="width:110px">Status</th>'+
    '<th class="th-r th-actions" style="width:110px">Actions</th>'+
  '</tr></thead>';
  var tbody='<tbody>'+rows.map(function(m){
    var isPending=(m.status||'').toLowerCase()==='pending';
    var d=daysToExpiry(m);
    var isExpired=d!=null&&d<0;
    var rowCls=isExpired?'expired':isPending?'pending':d!=null&&d<=7?'expiring':'';
    var pillCls=isExpired?'err':isPending?'hold':d!=null&&d<=7?'warn':'ok';
    var pillIcon=isExpired?IC_WARN:isPending?'':d!=null&&d<=7?IC_CLOCK:IC_OK;
    var pillTxt=isExpired?Math.abs(d)+'d overdue':isPending?'Pending':d==null?'—':d+'d left';
    var avStyle='';
    var avContent=m.photourl?'<img src="'+E(m.photourl)+'" style="width:100%;height:100%;object-fit:cover;border-radius:50%">':E(ini(m.name));
    var shiftKey=(m.shift||'').toUpperCase();
    var shiftTag='';
    if(shiftKey==='FULL'){
      shiftTag='<span class="lt-shift-tag full">☀️ '+E(cfg('fulldaylabel','Full Day'))+'</span>';
    } else if(m.shift){
      var sNum=parseInt((m.shift||'').slice(1),10)||1;
      var sLbl=cfg('shift'+sNum+'label',m.shift);
      var sIco=shiftIcon_(sNum,sLbl);
      var sCls=sNum===2?'e':'m';
      shiftTag='<span class="lt-shift-tag '+sCls+'">'+sIco+' '+E(sLbl)+'</span>';
    }
    var paid=parseFloat(m.totalpaid||'0')||0;
    var payment=directory?payInfo(m):null;
    var feeTag=payment&&payment.isDue
      ?'<span class="lt-fee-tag due">'+IC_WARN+' '+E(cur)+payment.due.toLocaleString('en-IN')+' due</span>'
      :paid
        ?'<span class="lt-fee-tag paid">'+IC_OK+' '+E(cur)+paid.toLocaleString('en-IN')+'</span>'
        :payment&&payment.dis>0
          ?'<span class="lt-fee-tag paid">'+IC_OK+' Covered</span>'
          :'<span class="lt-fee-tag due">'+IC_WARN+' Fee due</span>';
    var planTag=(m.plan?'<span class="lt-plan-tag">'+E(m.plan)+'</span>':'')+(hasLibPass(m)?libPassBadge():'');
    var daysEnrolled=m.enrolledat?Math.floor((Date.now()-new Date(m.enrolledat).getTime())/86400000):null;
    var newBadge=(daysEnrolled!=null&&daysEnrolled<=14)?'<span class="new-badge">New</span>':'';
    var phone=(m.phone||'').replace(/\D/g,'');
    var waPh=phone.length===10?'91'+phone:phone;
    var renewUrgent=!isExpired&&!isPending&&d!=null&&d<=3;
    var actions='';
    if(isPending){
      actions='<button class="lt-approve" onclick="event.stopPropagation();approveMember(\''+E(m.memberid)+'\')" title="Approve">'+IC_OK+' Approve</button>'+
              '<button class="lt-reject" onclick="event.stopPropagation();rejectMember(\''+E(m.memberid)+'\')" title="Reject">✕</button>';
    } else if(renewUrgent&&(!directory||phone)){
      actions='<button class="lt-remind" onclick="event.stopPropagation();waRenewal(\''+E(m.memberid)+'\')'+(directory?'':';waRenew(\''+E(m.memberid)+'\')')+'" title="Send renewal reminder">'+IC_BELL+' Remind</button>'+
              (phone?'<button class="lt-icn" onclick="event.stopPropagation();location.href=\'tel:'+phone+'\'" title="Call">'+IC_CALL+'</button>':'');
    } else {
      if(phone) actions+='<button class="lt-icn" onclick="event.stopPropagation();location.href=\'tel:'+phone+'\'" title="Call">'+IC_CALL+'</button>';
      if(phone) actions+='<button class="lt-icn" onclick="event.stopPropagation();location.href=\'https://wa.me/'+waPh+'\'" title="WhatsApp">'+IC_WA+'</button>';
    }
    var startShort=m.startdate?fmtDate(m.startdate).replace(/\s\d{4}/,''):'—';
    var expiryShort=m.expirydate?fmtDate(m.expirydate).replace(/\s\d{4}/,''):'—';
    var name=directory?'<button type="button" class="member-profile-link" data-summary-member="'+E(m.memberid)+'">'+E(m.name||'Member')+'</button>':E(m.name);
    return '<tr class="'+rowCls+'"'+(directory?'':' onclick="openMemberSheet(\''+E(m.memberid)+'\')" title="'+E(m.name)+'"')+'>'+
      '<td class="td-seat"><span class="lt-seat">'+E(m.seat||'—')+'</span></td>'+
      '<td><div class="lt-name-cell">'+
        '<div class="lt-av" style="'+avStyle+'">'+avContent+'</div>'+
        '<div style="min-width:0">'+
          '<div class="lt-name">'+name+newBadge+'</div>'+
          '<div class="lt-meta">'+(directory&&m.seat?'<span class="lt-mobile-seat">'+E(m.seat)+'</span>':'')+shiftTag+planTag+feeTag+'</div>'+
        '</div>'+
      '</div></td>'+
      '<td class="td-expiry lt-date'+(isExpired?' expired-txt':'')+'">'+E(startShort)+'<span class="arr">→</span>'+E(expiryShort)+'</td>'+
      '<td style="text-align:right"><span class="lt-pill '+pillCls+'">'+pillIcon+pillTxt+'</span></td>'+
      '<td><div class="lt-acts">'+actions+'</div></td>'+
    '</tr>';
  }).join('')+'</tbody>';
  $('actList').innerHTML='<table class="act-list-table">'+thead+tbody+'</table>';
}

function renderActive(){
  var directory=!!$('memberMetrics');
  var q=($('actSearch').value||'').toLowerCase().trim();
  renderFilterChips();
  updateViewToggleBtn();
  var rows=(activeFilter==='all'||activeFilter==='pending')?activeMembers().concat(pendingMembers()):activeMembers();
  rows=applyActiveFilter(rows);
  if(q)rows=rows.filter(function(m){return [m.name,m.phone,m.seat,m.plan,m.examdetails,m.fathername].some(function(v){return (v||'').toLowerCase().indexOf(q)>=0})});
  rows=applyActiveSort_(rows);
  var resultCount=$('memberResultCount');
  if(resultCount){
    $('pgActive').dataset.memberFilter=activeFilter;
    resultCount.closest('.members-directory').dataset.directoryView=rows.length?activeView:'empty';
    var countLabel=rows.length.toLocaleString('en-IN')+(rows.length===1?' member':' members');
    if(resultCount.textContent!==countLabel)resultCount.textContent=countLabel;
  }
  var sortEl=$('actSort');if(sortEl&&sortEl.value!==activeSort)sortEl.value=activeSort;
  if(!rows.length){
    var icon=q?'🔍':activeFilter!=='all'?'🧭':'👥';
    var msg=q
      ? '<b>No matches for "'+E(q)+'"</b><br><span style="font-size:12px;color:var(--ink-3)">Try a different name, phone, or seat.</span>'
      : activeFilter!=='all'
        ? '<b>No one in this filter</b><br><button type="button" class="members-reset" onclick="setFilter(\'all\')">See all members</button>'
        : '<b>No active members yet</b><br><span style="font-size:12px;color:var(--ink-3)">New enrollments will appear here once you approve them.</span>';
    $('actList').innerHTML='<div class="empty"><span class="empty-ic">'+icon+'</span>'+msg+'</div>';return;
  }
  if(activeView==='list'){renderActiveList(rows);return}
  $('actList').innerHTML=rows.map(function(m){
    var isPending=(m.status||'').toLowerCase()==='pending';
    var d=daysToExpiry(m);
    var isExpired=d!=null&&d<0;
    var cardCls=isExpired?'expired':isPending?'pending':d==null?'':d<=7?'expiring':'';
    var pillCls=isExpired?'err':isPending?'hold':d==null?'':d<=3?'err':d<=14?'warn':'';
    var dTxt=isExpired?Math.abs(d)+(directory?'d overdue':'d ago'):isPending?'Pending':d==null?(directory?'No expiry':'—'):d===0&&directory?'Due today':d+'d left';
    var shiftKey=(m.shift||'').toUpperCase();
    var isFullShift=shiftKey==='FULL';
    var shiftLabel=m.shift?(directory||isFullShift?seatShiftLabel_(shiftKey):cfg('shift'+m.shift.slice(1)+'label',m.shift)):'';
    var shiftIcon=shiftLabel?(isFullShift?(directory?ico_('fullday',13):'☀️'):
      directory?shiftSvg_(parseInt(shiftKey.slice(1),10)||1,shiftLabel):shiftIcon_(parseInt(shiftKey.slice(1),10)||1,shiftLabel)):'';
    var startTxt=fmtDate(m.startdate)||'—';
    var expiryTxt=fmtDate(m.expirydate)||'—';
    var phone=(m.phone||'').replace(/\D/g,'');
    var cur=cfg('currency','₹');
    var paid=parseFloat(m.totalpaid||'0')||0;
    var discountAmt_=parseFloat(m.discount||'0')||0;
    var totalSettled_=paid+discountAmt_;
    var daysEnrolled=m.enrolledat?(Math.floor((Date.now()-new Date(m.enrolledat).getTime())/(86400000))):null;
    var renewUrgent=!isExpired&&!isPending&&d!=null&&d<=3;
    var pi_=payInfo(m);
    var planPrice=pi_.price;
    var dateCls=isExpired?'err':d!=null&&d<=7?'warn':'';
    var avPalette=['var(--brand)','#7c3aed','#b45309','#1d4ed8','#be185d','#0369a1','#15803d','#9333ea','#c2410c'];
    var avClr=avPalette[((m.name||'M').charCodeAt(0))%avPalette.length];
    var avStyle='background:color-mix(in srgb,'+avClr+' 13%,var(--card));color:color-mix(in srgb,'+avClr+' 75%,var(--ink))';
    var avInner=m.photourl
      ?'<img src="'+E(m.photourl)+'" alt="" loading="lazy" style="width:100%;height:100%;object-fit:cover;border-radius:inherit">'
      :E(ini(m.name));
    var IC_SEAT='<svg width="11" height="11" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="6" width="11" height="7" rx="1"/><path d="M5 6V4.5A1.5 1.5 0 016.5 3h3A1.5 1.5 0 0111 4.5V6M5.5 13v1.5M10.5 13v1.5"/></svg>';
    var IC_CAL='<svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="1.5" y="3.5" width="13" height="11" rx="1.5"/><path d="M11 1.5v4M5 1.5v4M1.5 7.5h13"/></svg>';
    var IC_PHONE='<svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 11.2v1.9a1.3 1.3 0 01-1.4 1.3A12.9 12.9 0 015.7 12a12.7 12.7 0 01-3.9-3.9A12.9 12.9 0 011.5 2.4 1.3 1.3 0 012.8 1h2A1.3 1.3 0 016 2.1c.1.6.3 1.2.5 1.8a1.3 1.3 0 01-.3 1.4l-.8.9A10.4 10.4 0 009 10l.9-.9a1.3 1.3 0 011.4-.3c.6.2 1.2.4 1.8.5A1.3 1.3 0 0114 10.6v.6z"/></svg>';
    var IC_CALL='<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 11.2v1.9a1.3 1.3 0 01-1.4 1.3A12.9 12.9 0 015.7 12a12.7 12.7 0 01-3.9-3.9A12.9 12.9 0 011.5 2.4 1.3 1.3 0 012.8 1h2A1.3 1.3 0 016 2.1c.1.6.3 1.2.5 1.8a1.3 1.3 0 01-.3 1.4l-.8.9A10.4 10.4 0 009 10l.9-.9a1.3 1.3 0 011.4-.3c.6.2 1.2.4 1.8.5A1.3 1.3 0 0114 10.6v.6z"/></svg>';
    var IC_WA='<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M17.5 14.4c-.3-.1-1.7-.8-1.9-.9-.2-.1-.4-.1-.6.1-.2.2-.6.9-.8 1-.1.2-.3.2-.5.1-.8-.4-1.6-.9-2.2-1.5-.6-.6-1.1-1.4-1.5-2.2-.1-.2 0-.4.1-.5.1-.1.2-.3.4-.5.1-.1.1-.3.2-.4 0-.2 0-.3-.1-.5-.1-.1-.6-1.4-.8-1.9-.2-.5-.4-.4-.5-.4h-.5c-.2 0-.5.1-.7.3-.6.7-.9 1.5-.9 2.4 0 .9.3 1.8.8 2.5 1 1.5 2.3 2.7 3.8 3.5.5.3 1 .4 1.5.5.6.1 1.2 0 1.7-.3.4-.3.7-.8.8-1.3.1-.5 0-.9-.3-1.1m-5.5 4.8C8.4 19.2 5.8 16.6 5.8 13c0-3.6 2.6-6.2 6.2-6.2 3.6 0 6.2 2.6 6.2 6.2 0 3.6-2.6 6.2-6.2 6.2M12 4.8C7.5 4.8 3.8 8.5 3.8 13c0 1.5.4 2.9 1.1 4.1L3 21l4-1.9c1.2.6 2.5 1 3.9 1 4.5 0 8.2-3.7 8.2-8.1S16.5 4.8 12 4.8"/></svg>';
    var IC_RENEW='<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M13.7 7a5.8 5.8 0 11-1.7-4M14 2v4h-4"/></svg>';
    var feeTag=totalSettled_===0?'<span class="tag fee-due">Unpaid</span>':(pi_.isDue?'<span class="tag partial">Partial</span>':'<span class="tag paid">'+(directory&&!paid?'Covered':'✓ Paid')+'</span>');
    var amtClr=totalSettled_===0?'#dc2626':(planPrice&&totalSettled_<planPrice?'#b45309':'var(--brand)');

    // Shift time label
    var shiftTimeStr='';
    if(m.shift){
      var sKey=(m.shift||'').toUpperCase();
      var sNum=sKey==='FULL'?null:parseInt(sKey.slice(1),10)||null;
      var sTime=sKey==='FULL'?cfg('fulldaytime',''):sNum?cfg('shift'+sNum+'time',''):'';
      if(sTime)shiftTimeStr=sTime;
    }
    var planShort=(m.plan||'').replace(/\s*(full\s*day|shift)\s*$/i,'').trim()||(m.plan||'');
    var amtShown=directory?(paid||pi_.due):(totalSettled_?totalSettled_:(pi_.isDue?pi_.price:0));
    var amtSub=directory?(paid?'paid':'due'):(totalSettled_===0&&pi_.isDue?'due':(pi_.isDue?'of '+cur+pi_.price.toLocaleString('en-IN'):'paid'));
    var outstanding=directory&&paid&&pi_.isDue?'<div class="mb-balance">'+revenueReportMoney_(pi_.due,cur)+' due</div>':'';
    var expiry='<span class="days-pill '+pillCls+'">'+dTxt+'</span>';
    var expiryYear=expiryTxt.match(/ \d{4}$/);
    var displayStart=directory&&expiryYear&&startTxt.endsWith(expiryYear[0])?startTxt.slice(0,-5):startTxt;
    var dates=directory&&!m.startdate&&!m.expirydate?'':'<span class="date-range '+(directory?'':dateCls)+'">'+
      (directory?ico_('calendar',13):IC_CAL)+' <span>'+E(displayStart)+'<span class="sep">›</span>'+E(expiryTxt)+'</span></span>';
    var renew=isExpired?'<button type="button" class="renew-cta renew-exp" onclick="event.stopPropagation();openMemberSheet(\''+E(m.memberid)+'\');setTimeout(function(){openRenewMember(\''+E(m.memberid)+'\')},120)" title="Renew membership" aria-label="Renew membership">'+IC_RENEW+' Renew</button>':'';
    var remind=renewUrgent&&(!directory||phone)?'<button type="button" class="renew-cta" onclick="event.stopPropagation();waRenewal(\''+E(m.memberid)+'\')" title="Send WhatsApp renewal reminder" aria-label="Send WhatsApp renewal reminder">'+IC_RENEW+' Remind</button>':'';

    // Expiry progress bar (days elapsed / total plan duration)
    var progBar='';
    if(!directory&&m.startdate&&m.expirydate&&!isPending){
      var sDate=parseMD_(m.startdate),eDate=parseMD_(m.expirydate);
      if(sDate&&eDate){
        var totalDays=Math.max(1,Math.round((eDate-sDate)/864e5));
        var elapsedDays=Math.min(totalDays,Math.max(0,Math.round((Date.now()-sDate.getTime())/864e5)));
        var pct=Math.round(elapsedDays/totalDays*100);
        var urg=isExpired||(d!=null&&d<=3)?2:(d!=null&&d<=14)?1:0;
        var barClr=urg===2?'#dc2626':urg===1?'#f59e0b':'#10b981';
        var bgClr=urg===2?'#fee2e2':urg===1?'#fef3c7':'#d1fae5';
        progBar='<div title="'+elapsedDays+' of '+totalDays+' days used" style="position:absolute;bottom:0;left:0;right:0;height:3px;background:'+bgClr+';border-radius:0 0 14px 14px;overflow:hidden">'+
          '<div style="height:100%;width:'+pct+'%;background:'+barClr+';border-radius:0 0 14px 14px;transition:width .5s ease"></div>'+
        '</div>';
      }
    }

    return '<div class="mb '+cardCls+(!isPending&&!isExpired&&totalSettled_===0?' unpaid':'')+'"'+(directory?' data-renewal-tone="'+(isExpired?'expired':renewUrgent?'urgent':isPending?'pending':'')+'"':' onclick="openMemberSheet(\''+E(m.memberid)+'\')"')+'>'+
      '<div class="avatar '+(isExpired?'expired':isPending?'pending':'')+'" aria-hidden="true" style="'+avStyle+'">'+avInner+'<span class="status-dot"></span></div>'+
      '<div class="body">'+
        '<div class="nm-row">'+
          (directory?'<button type="button" class="nm member-profile-link" data-summary-member="'+E(m.memberid)+'">'+E(m.name||'Member')+'</button>':'<div class="nm">'+E(m.name||'—')+'</div>')+
          (daysEnrolled!=null&&daysEnrolled<=14?'<span class="new-badge">New</span>':'')+
          (m.preparation?'<span class="prep-badge">'+E(m.preparation)+'</span>':'')+
        '</div>'+
        '<div class="meta">'+
          (m.seat?'<span class="tag seat">'+IC_SEAT+' '+E(m.seat)+'</span>':'')+
          (shiftLabel?'<span class="tag shift'+(isFullShift?' full-day':'')+'"'+(shiftTimeStr?' title="'+E(shiftTimeStr)+'"':'')+'>'+(directory?shiftIcon:E(shiftIcon))+' '+E(shiftLabel)+'</span>':'')+
          (m.plan?'<span class="plan-name" title="'+E(m.plan)+'">'+E(planShort)+'</span>':'')+
          (hasLibPass(m)?libPassBadge():'')+
          (directory?'':feeTag+(discountAmt_?'<span class="tag" style="background:#eef2ff;color:#4f46e5;border:1px solid #c7d2fe;font-size:10px">🏷 -'+cur+discountAmt_.toLocaleString('en-IN')+'</span>':''))+
        '</div>'+
        '<div class="submeta">'+
          (directory?'':dates)+
          (phone?'<span class="ph-chip">'+IC_PHONE+' '+E(m.phone)+'</span>':'')+
        '</div>'+
      '</div>'+
      (directory?'<div class="mb-term" role="group" aria-label="Membership">'+expiry+dates+'</div>':'')+
      '<div class="mb-right">'+
        '<div class="mb-info"'+(directory?' role="group" aria-label="Payment"':'')+'>'+
        (directory?feeTag:'')+
        (amtShown?'<div class="mb-payment"><div class="mb-amt" style="color:'+(directory?'var(--ink)':totalSettled_===0?'var(--err-dk)':amtClr)+'">'+E(cur)+amtShown.toLocaleString('en-IN')+'</div><div class="mb-amount-label" style="font-size:9.5px;color:var(--ink-3)">'+E(amtSub)+'</div></div>':'')+
        outstanding+
        (discountAmt_?'<div class="mb-disc">'+(directory?'Discount ':'🏷 -')+E(cur)+discountAmt_.toLocaleString('en-IN')+'</div>':'')+
        (directory?'':expiry+renew+remind)+
        '</div>'+
        '<div class="mb-quick"'+(directory?' role="group" aria-label="Actions for '+E(m.name||'member')+'"':'')+'>'+
          (directory?renew+remind:'')+
          (!isExpired&&(totalSettled_===0||(planPrice&&totalSettled_<planPrice))?'<button class="qa-pay" onclick="event.stopPropagation();quickMarkPaid(\''+E(m.memberid)+'\')" title="Record payment" aria-label="Record payment" style="background:var(--brand);border-color:var(--brand);color:#fff;font-size:12px;font-weight:800">'+cur+'</button>':'')+
          (phone&&!isExpired?'<button class="qa-call" title="Call" aria-label="Call" onclick="event.stopPropagation();location.href=\'tel:'+phone+'\'">'+IC_CALL+'</button>':'')+
          (phone&&!renewUrgent&&!isExpired?'<button class="qa-wa" title="WhatsApp" aria-label="WhatsApp" onclick="event.stopPropagation();waRenewal(\''+E(m.memberid)+'\')">'+IC_WA+'</button>':'')+
          '<button onclick="event.stopPropagation();generateMemberCard_(\''+E(m.memberid)+'\')" title="Download ID card" aria-label="Download ID card" style="font-size:13px">'+(directory?ico_('id',16):'🪪')+'</button>'+
        '</div>'+
      '</div>'+
      (directory?'':'<span class="mb-chev"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg></span>'+progBar)+
    '</div>';
  }).join('');
}

// ─── Member summaries ───
function setMemberActivityOpen_(open){
  var toggle=$('memberActivityToggle');
  if(!toggle||toggle.getAttribute('aria-expanded')===String(open))return;
  toggle.setAttribute('aria-expanded',String(open));
  if(open&&DASH_TOKEN)renderMemberSummaries_();
}
function renderMemberSummaries_(){
  var toggle=$('memberActivityToggle');
  if(window.innerWidth<1120&&(!toggle||toggle.getAttribute('aria-expanded')!=='true'))return;
  renderDsExpiredMembers();renderDsFeeDue();renderDsPending();
  renderDsRenewals_('dsExpiringCard','Renewals within 7 days',0,7,'renewals-week');
  renderDsRenewals_('dsAlertCard','Renewals in 8–14 days',8,14,'renewals-later');
  renderDsBirthdays();renderDsRecent();
}
function memberPanelTitle_(title,icon,tone,count){
  var heading=$('memberActivitySlot')&&currentTab==='Active'?'h4':'h2';
  return '<'+heading+' class="ds-card-title ds-panel-title ds-tone-'+tone+'">'+
    '<span class="ds-panel-label"><span class="ds-panel-icon">'+ico_(icon,15)+'</span>'+E(title)+'</span>'+
    (count>0?'<span class="ds-panel-count">'+count+'</span>':'')+'</'+heading+'>';
}
function memberPanelFooter_(label,filter,count){
  return '<button type="button" class="ds-card-footer" onclick="showMemberQueue_(\''+filter+'\')">'+E(label)+' ('+count+') '+ico_('arrow-right',13)+'</button>';
}
function showMemberQueue_(filter){
  var heading=$('memberDirectoryTitle');
  goTab('Active',!!heading);
  setFilter(filter);
  if(heading){
    if(window.innerWidth<1120)setMemberActivityOpen_(false);
    heading.focus({preventScroll:true});
    heading.scrollIntoView({block:'nearest'});
  }
}
function memberSummaryRow_(member,status,actions,note){
  var name=member.name||'Member';
  return '<div class="ds-member ds-summary-row">'+
    '<button type="button" class="ds-member-trigger" data-summary-member="'+E(member.memberid||'')+'" aria-label="Open '+E(name)+'"></button>'+
    '<span class="ds-av" aria-hidden="true">'+(member.photourl?'<img src="'+E(member.photourl)+'" alt="" loading="lazy">':E(ini(name)))+'</span>'+
    '<span class="ds-info"><span class="ds-name">'+E(name)+'</span>'+
    '<span class="ds-meta">'+(member.seat?'<span class="ds-seat">'+E(member.seat)+'</span>':'')+
    (member.plan?'<span class="ds-plan">'+E(member.plan)+'</span>':'')+'</span>'+
    (note?'<span class="ds-row-note">'+E(note)+'</span>':'')+'</span>'+
    '<div class="ds-row-status">'+(status||'')+(actions||'')+'</div></div>';
}
document.addEventListener('click',function(e){
  var rowButton=e.target.closest('[data-summary-member]');
  if(rowButton)openMemberSheet(rowButton.dataset.summaryMember);
});
function renderDsNewCycle(){
  var el=$('dsNewCycleCard');if(!el)return;
  var now=new Date();
  var cycleStart=now.getDate()>=26
    ?new Date(now.getFullYear(),now.getMonth(),26)
    :new Date(now.getFullYear(),now.getMonth()-1,26);
  var newM=holdingMembers().filter(function(m){
    if(!m.enrolledat)return false;
    var d=new Date(m.enrolledat);
    return !isNaN(d)&&d>=cycleStart;
  }).sort(function(a,b){return new Date(b.enrolledat)-new Date(a.enrolledat);});
  if(!newM.length){
    el.innerHTML='<div class="ds-card-title">New This Cycle</div><div class="ds-empty">No new enrollments yet</div>';
    return;
  }
  el.innerHTML=
    '<div class="ds-card-title">New This Cycle'+
      '<span style="background:var(--ok-bg);color:var(--ok-dk);width:22px;height:22px;border-radius:50%;font-size:11px;font-weight:800;display:flex;align-items:center;justify-content:center">'+newM.length+'</span>'+
    '</div>'+
    newM.slice(0,4).map(function(m){
      var st=(m.status||'').toLowerCase();
      var enrolled=m.enrolledat?new Date(m.enrolledat).toLocaleDateString('en-IN',{day:'numeric',month:'short'}):'';
      return '<div class="ds-member" onclick="openMemberSheet(\''+E(m.memberid)+'\')">'+
        '<div class="ds-av">'+(m.photourl?'<img src="'+E(m.photourl)+'" style="width:100%;height:100%;object-fit:cover;border-radius:50%">':E(ini(m.name)))+'</div>'+
        '<div class="ds-info"><div class="ds-name">'+E(m.name)+'</div><div class="ds-meta">'+E(m.plan||'—')+(m.seat?' · '+E(m.seat):'')+'</div></div>'+
        '<div style="text-align:right;flex-shrink:0">'+
          '<span class="ds-pill '+(st==='pending'?'hold':'ok')+'" style="display:block;margin-bottom:2px">'+(st==='pending'?'Pending':'Active')+'</span>'+
          '<span style="font-size:9.5px;color:var(--ink-3)">'+enrolled+'</span>'+
        '</div>'+
      '</div>';
    }).join('')+
    (newM.length>4?'<div style="font-size:11px;color:var(--brand);text-align:center;padding:6px 0;cursor:pointer;font-weight:600" onclick="goTab(\'Active\')">View all '+newM.length+' →</div>':'');
}
function renderDsFeeDue(){
  var el=$('dsFeeDueCard');if(!el)return;
  var due=activeMembers().map(function(m){return {member:m,payment:payInfo(m)};})
    .filter(function(row){return row.payment.isDue;})
    .sort(function(a,b){return b.payment.due-a.payment.due;});
  if(!due.length){el.innerHTML='';el.style.display='none';return}
  el.style.display='';
  var cur=cfg('currency','₹');
  var inlineActivity=!!$('memberActivity');
  var visibleDue=inlineActivity?due.slice(0,5):due;
  el.innerHTML=
    memberPanelTitle_('Fees due','cash','warn',due.length)+
    (inlineActivity?'<div>':'<div style="max-height:280px;overflow-y:auto;scrollbar-width:thin;scrollbar-color:var(--line) transparent">')+
    visibleDue.map(function(row){
      var m=row.member,pi=row.payment;
      var date=m.paymentdate||m.paymentDate;
      var note=pi.paid>0&&date?'Paid '+fmtDate(date):'';
      var amount='<span class="ds-pill warn">'+E(cur)+Math.round(pi.due).toLocaleString('en-IN')+' due</span>'+
        (pi.settled>0?'<span class="ds-row-note">of '+E(cur)+Math.round(pi.price).toLocaleString('en-IN')+'</span>':'');
      var reminder=/\d/.test(m.phone||'')?'<button type="button" class="ins-remind-btn" onclick="waRenew(\''+E(m.memberid)+'\')" title="Send fee reminder" aria-label="Remind '+E(m.name)+'">Remind</button>':'';
      return memberSummaryRow_(m,amount,reminder,note);
    }).join('')+
    '</div>'+
    (visibleDue.length<due.length?memberPanelFooter_('View all fees due','due',due.length):'');
}
function renderDsOcc(){
  var cap=totalSeats_();
  var hold=holdingMembers();
  var act=activeMembers();

  // Overall: unique seats taken (any shift)
  var seatSet={};
  hold.forEach(function(m){if(m.seat)seatSet[m.seat]=true;});
  var occ=Object.keys(seatSet).length;
  var pct=cap?Math.round(occ/cap*100):0;
  var free=Math.max(0,cap-occ);
  var expSoon=act.filter(function(m){var d=daysToExpiry(m);return d!=null&&d>=0&&d<=7}).length;
  var expired=act.filter(function(m){var d=daysToExpiry(m);return d!=null&&d<0}).length;

  var r=34,C=2*Math.PI*r,fill=Math.max(0,Math.min(C,(pct/100)*C));
  var col=pct>=90?'#dc2626':pct>=70?'#d97706':'#f97316';

  $('dsOccCard').innerHTML=
    '<div class="ds-occ">'+
      '<div class="ds-ring">'+
        '<svg width="84" height="84" viewBox="0 0 84 84">'+
          '<circle cx="42" cy="42" r="'+r+'" fill="none" stroke="#f1f5f9" stroke-width="7"/>'+
          '<circle cx="42" cy="42" r="'+r+'" fill="none" stroke="'+col+'" stroke-width="7" stroke-dasharray="'+fill+' '+(C-fill)+'" stroke-linecap="round" transform="rotate(-90 42 42)"/>'+
        '</svg>'+
        '<div class="ds-ring-num">'+pct+'<span class="ds-ring-pct">%</span></div>'+
      '</div>'+
      '<div class="ds-occ-stats">'+
        '<div class="ds-stat-row"><span class="lbl">Occupied</span><span class="val"><b>'+occ+'</b><span style="color:var(--ink-3);font-weight:400;font-size:11px"> / '+cap+'</span></span></div>'+
        '<div class="ds-stat-row"><span class="lbl">Full seats free</span><span class="val ok">'+free+'</span></div>'+
        '<div class="ds-stat-row"><span class="lbl">Expiring in 7 days</span><span class="val '+(expSoon?'warn':'ok')+'">'+expSoon+'</span></div>'+
        '<div class="ds-stat-row"><span class="lbl">Expired</span><span class="val '+(expired?'err':'ok')+'">'+expired+'</span></div>'+
      '</div>'+
    '</div>'+
    '';
}
function renderDsPending(){
  var pend=pendingMembers();
  var el=$('dsPendingCard');
  if(!pend.length){el.innerHTML='';el.style.display='none';return}
  el.style.display='';
  el.innerHTML=
    memberPanelTitle_('Pending approval','hourglass','hold',pend.length)+
    pend.slice(0,5).map(function(m){
      var actions='<div class="ds-acts">'+
        '<button type="button" class="ds-approve" onclick="approveMember(\''+E(m.memberid)+'\')" title="Approve" aria-label="Approve '+E(m.name)+'">✓</button>'+
        '<button type="button" class="ds-reject" onclick="rejectMember(\''+E(m.memberid)+'\')" title="Reject" aria-label="Reject '+E(m.name)+'">✕</button></div>';
      return memberSummaryRow_(m,'',actions);
    }).join('')+(pend.length>5?memberPanelFooter_('View all pending','pending',pend.length):'');
}
function inRenewalWindow_(member,first,last){
  var days=daysToExpiry(member);
  return days!=null&&days>=first&&days<=last;
}
function renderDsRenewals_(id,title,first,last,filter){
  var el=$(id);if(!el)return;
  var renewals=activeMembers().filter(function(member){return inRenewalWindow_(member,first,last);})
    .sort(function(a,b){return daysToExpiry(a)-daysToExpiry(b);});
  el.style.display=renewals.length||first===0?'':'none';
  var limit=$('memberActivitySlot')&&currentTab==='Active'?3:5;
  el.innerHTML=memberPanelTitle_(title,first===0?'clock':'calendar',first===0?'warn':'ok',renewals.length)+
    (renewals.length?renewals.slice(0,limit).map(function(member){
      var days=daysToExpiry(member);
      var label=days===0?'Today':days===1?'Tomorrow':days+'d left';
      return memberSummaryRow_(member,'<span class="ds-pill '+(days<=1?'err':'warn')+'">'+label+'</span>');
    }).join('')+memberPanelFooter_('View all renewals',filter,renewals.length):'<div class="ds-empty">No renewals due</div>');
}
var _bdayWA={};
function openBdayWA(id){var d=_bdayWA[id];if(d)openWAPreview(d.phone,d.name,d.msg);}
function renderDsExpiredMembers(){
  var el=$('dsExpiredCard');if(!el)return;
  var expired=activeMembers().filter(function(m){var days=daysToExpiry(m);return days!=null&&days<0;})
    .sort(function(a,b){return daysToExpiry(a)-daysToExpiry(b);});
  if(!expired.length){el.innerHTML='';el.style.display='none';return;}
  el.style.display='';
  var limit=$('memberActivitySlot')&&currentTab==='Active'?3:6;
  el.innerHTML=memberPanelTitle_('Expired memberships','expired','err',expired.length)+
    expired.slice(0,limit).map(function(m){
      var status='<span class="ds-pill err">'+Math.abs(daysToExpiry(m))+'d ago</span>'+
        (payInfo(m).isDue?'<span class="ds-fee-note">Fee due</span>':'');
      var reminder=/\d/.test(m.phone||'')?'<button type="button" class="ds-remind" aria-label="Remind '+E(m.name)+' on WhatsApp" onclick="waRenew(\''+E(m.memberid)+'\')" title="Remind on WhatsApp"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M16.5 9.5a6.5 6.5 0 0 1-6.5 6.5H8l-3.5 2 .7-3.7A6.5 6.5 0 1 1 16.5 9.5Z"/><path d="M7 9.5h6m-6 2.5h4"/></svg></button>':'';
      return memberSummaryRow_(m,status,reminder);
    }).join('')+memberPanelFooter_('View expired members','expired',expired.length);
}

function renderDsBirthdays(){
  var el=$('dsBdayCard');if(!el)return;
  var now=new Date();
  var shop=cfg('shopname','Library');
  var upcoming=[];
  activeMembers().forEach(function(m){
    if(!m.dob)return;
    var d=new Date(m.dob);
    if(isNaN(d.getTime()))return;
    var bThis=new Date(now.getFullYear(),d.getMonth(),d.getDate());
    if(bThis<new Date(now.getFullYear(),now.getMonth(),now.getDate()))bThis=new Date(now.getFullYear()+1,d.getMonth(),d.getDate());
    var diff=Math.round((bThis.getTime()-new Date(now.getFullYear(),now.getMonth(),now.getDate()).getTime())/(86400000));
    if(diff<=7)upcoming.push({m:m,diff:diff});
  });
  upcoming.sort(function(a,b){return a.diff-b.diff});
  if(!upcoming.length){el.innerHTML='';el.style.display='none';return}
  el.style.display='';
  _bdayWA={};
  el.innerHTML=
    memberPanelTitle_('Upcoming birthdays','gift','hold',upcoming.length)+
    upcoming.slice(0,5).map(function(item){
      var m=item.m,diff=item.diff;
      var isToday=diff===0;
      var ph=(m.phone||'').replace(/\D/g,'');
      var waPh=ph.length===10?'91'+ph:ph;
      if(waPh){
        _bdayWA[m.memberid]={
          phone:waPh,
          name:m.name,
          msg:isToday
            ?'🎂 *Happy Birthday '+m.name+'!* 🎉\n\nWishing you a wonderful day from all of us at *'+shop+'*. May this year bring you great success in your studies! 🌟'
            :'🎂 Hey *'+m.name+'*, your birthday is coming up in '+diff+' day'+(diff===1?'':'s')+'!\n\nWishing you all the best in advance from *'+shop+'*. Keep up the great work! 📚✨'
        };
      }
      var dayLabel=isToday?'Today':diff===1?'Tomorrow':'In '+diff+'d';
      var pillCls=isToday?'err':diff<=2?'warn':'hold';
      var sendBtn=waPh
        ?'<button onclick="openBdayWA(\''+E(m.memberid)+'\')" style="appearance:none;border:none;background:#25d366;color:#fff;border-radius:8px;width:28px;height:28px;cursor:pointer;font-size:13px;display:flex;align-items:center;justify-content:center;flex-shrink:0" title="Send birthday wish on WhatsApp">📲</button>'
        :'';
      return memberSummaryRow_(m,'<span class="ds-pill '+pillCls+'">'+dayLabel+'</span>',sendBtn);
    }).join('');
}
function renderDsRecent(){
  var all=members.filter(function(m){var s=(m.status||'').toLowerCase();return s==='active'||s==='pending'});
  var recent=all.slice().sort(function(a,b){
    var ta=a.enrolledat?new Date(a.enrolledat).getTime():0;
    var tb=b.enrolledat?new Date(b.enrolledat).getTime():0;
    return tb-ta;
  }).slice(0,5);
  var el=$('dsRecentCard');
  el.innerHTML=memberPanelTitle_('Recent enrollments','users','ok',0)+
    (recent.length?recent.map(function(m){
      var pending=(m.status||'').toLowerCase()==='pending';
      var expired=daysToExpiry(m)<0;
      var status='<span class="ds-pill '+(pending?'hold':expired?'err':'ok')+'">'+(pending?'Pending':expired?'Expired':'Active')+'</span>';
      return memberSummaryRow_(m,status,'',m.enrolledat?fmtDate(m.enrolledat):'');
    }).join(''):'<div class="ds-empty">No members yet</div>');
}
function dsMemberSearch(q,showAll){
  var el=$('dsSearchResults');
  if(!q||q.length<2){el.innerHTML='';return}
  q=q.toLowerCase();
  var res=members.filter(function(m){
    return (m.name+' '+m.phone+' '+m.aadhar+' '+m.seat).toLowerCase().indexOf(q)>=0;
  });
  if(!res.length){el.innerHTML='<div class="ds-empty">No matches</div>';return}
  var shown=showAll?res:res.slice(0,6);
  el.innerHTML=shown.map(function(m){
    var st=(m.status||'').toLowerCase();
    var d=daysToExpiry(m);
    var pill=st==='pending'?'hold':d!=null&&d<0?'err':d!=null&&d<=7?'warn':'ok';
    var pillTxt=st==='pending'?'Pending':d!=null&&d<0?'Expired':d===0?'Today':d!=null?d+'d left':'—';
    return memberSummaryRow_(m,'<span class="ds-pill '+pill+'">'+pillTxt+'</span>');
  }).join('')+(shown.length<res.length?'<button type="button" class="ds-card-footer" onclick="dsMemberSearch(document.getElementById(\'dsSearch\').value,true)">Show all '+res.length+' matches</button>':'');
}

// ─── Insights ───
// Cash-based date: use PaymentDate if set, otherwise fall back to StartDate
function cashDate_(m){
  var pd=parseMD_(m.paymentdate||m.paymentDate||'');
  return pd||parseMD_(m.startdate);
}

function billingCycle_(){
  var t=new Date(),d=t.getDate(),m=t.getMonth(),y=t.getFullYear();
  var s,e;
  if(d>=26){s=new Date(y,m,26);e=new Date(y,m+1,25);}
  else{s=new Date(y,m-1,26);e=new Date(y,m,25);}
  e.setHours(23,59,59,999);
  var total=Math.round((e-s)/864e5)+1;
  var elapsed=Math.min(total,Math.max(0,Math.floor((t-s)/864e5)+1));
  return{start:s,end:e,total:total,elapsed:elapsed,remaining:Math.max(0,total-elapsed)};
}

// ─── Revenue History ───
var _revHistory=[],_revHistLoaded=false,_revHistFailed=false,_revHistoryCallbacks=null;

function checkCycleRollover_(){
  // Run every load — snapshotCycle is idempotent (skips if already saved).
  // No 3-day guard: if the shopkeeper opens the dashboard late, we still capture it.
  sendCmd({action:'snapshotCycle'},function(res){
    if(res&&res.saved){
      toast('Cycle '+res.label+' revenue saved ✓','ok');
      _revHistLoaded=false;
      loadRevHistory_(function(){if(currentTab==='Insights')renderRevTrend_();renderSeatsHero();});
    }
  });
}
var _lastCycleKey_='';
function watchCycleRollover_(){
  var c=billingCycle_();
  var key=c.start.getFullYear()+'-'+c.start.getMonth()+'-'+c.start.getDate();
  if(!_lastCycleKey_){_lastCycleKey_=key;return;}
  if(key!==_lastCycleKey_){_lastCycleKey_=key;checkCycleRollover_();showCycleRevenuePrompt_(false);}
}

function keepRevenueHistoryRow_(row, slug){
  if(!row.label)return false;
  if(!/^study-point(?:-library)?$/i.test(slug))return true;
  // Exclude the Study Point mock cycle from dashboard revenue totals.
  var end=parseMD_(row.cycleend);
  return !(end&&end.getFullYear()===2026&&end.getMonth()===5&&end.getDate()===25);
}
function loadRevHistory_(cb){
  if(_revHistLoaded){if(cb)cb();return;}
  if(_revHistoryCallbacks){if(cb)_revHistoryCallbacks.push(cb);return;}
  _revHistoryCallbacks=cb?[cb]:[];
  updateReportHistoryControls_();
  gviz(SHEET_ID,'Revenue_History',function(r){
    _revHistFailed=!r||!r.table||r.status==='error';
    if(!_revHistFailed){
      var rows=parseRows(r);
      _revHistory=rows.map(function(row){
        return{
          label:row.cyclelabel||row['cycle label']||'',
          cyclestart:row.cyclestart||row['cycle start']||'',
          cycleend:row.cycleend||row['cycle end']||'',
          revenue:parseFloat(row.revenue)||0,
          discount:parseFloat(row.discount)||0,
          totalsettled:parseFloat(row.totalsettled||row['total settled'])||0,
          membercount:parseInt(row.membercount||row['member count'])||0
        };
      }).filter(function(r){return keepRevenueHistoryRow_(r,SLUG);}).sort(function(a,b){
        return (parseMD_(a.cycleend)||0)-(parseMD_(b.cycleend)||0);
      });
    }
    _revHistLoaded=true;
    var callbacks=_revHistoryCallbacks;
    _revHistoryCallbacks=null;
    updateReportHistoryControls_();
    callbacks.forEach(function(callback){callback();});
  });
}

var _selectedRevIdx=-1;
var _selectedRevLabel=''; // Set only when a cycle is selected manually.
var _revBars=[]; // current bar data for detail rendering

var _revChartMode='bar'; // 'bar' | 'line' | 'breakdown'

function _revNiceMax_(v){
  if(v<=0)return 1000;
  var e=Math.pow(10,Math.floor(Math.log10(v)));
  var f=[1,1.5,2,2.5,3,4,5,6,7.5,10];
  for(var i=0;i<f.length;i++){if(f[i]*e>=v)return Math.ceil(v/(f[i]*e/4))*(f[i]*e/4);}
  return v;
}
function _revFmt_(v,cur){
  if(v===0)return cur+'0';
  if(v>=100000)return cur+Math.round(v/1000)+'k';
  if(v>=10000)return cur+Math.round(v/1000)+'k';
  if(v>=1000)return cur+(v/1000).toFixed(1).replace(/\.0$/,'')+'k';
  return cur+v;
}

function revBreakdown_(bars,selIdx,maxNice,cur){
  var series=[['Received','var(--brand)'],['Pending','#d97706'],['Discount','#64748b'],['Expected renewals','#2563eb']];
  return '<div style="display:grid;gap:8px;width:100%;min-width:0">'+bars.map(function(b,i){
    var amounts=[b.revenue,b.pending,b.discount,Math.max(0,(b.projected||0)-b.val)];
    var segments='',values=[];
    series.forEach(function(entry,j){
      var amount=amounts[j]||0;
      if(!amount&&j!==0)return;
      var value=E(cur+amount.toLocaleString('en-IN'));
      values.push('<span><span aria-hidden="true" style="display:inline-block;width:8px;height:8px;border-radius:2px;background:'+entry[1]+'"></span> '+entry[0]+' <strong>'+value+'</strong></span>');
      if(amount>0)segments+='<span style="width:'+(amount/maxNice*100)+'%;background:'+entry[1]+'"></span>';
    });
    return '<button type="button" aria-pressed="'+(i===selIdx)+'" onclick="selectRevCycle_('+i+')" style="display:grid;gap:6px;text-align:left;padding:8px 10px;border:1px solid '+(i===selIdx?'var(--brand)':'var(--ink-3)')+';border-radius:8px;background:transparent;color:var(--ink);font:inherit;cursor:pointer">'+
      '<span style="font-size:12px;font-weight:700">'+E(revCycleMonth_(b))+' <span style="font-weight:400;color:var(--ink-3)">'+E(b.label)+(b.done?'':' · In progress')+'</span></span>'+
      '<span aria-hidden="true" style="display:flex;height:10px;overflow:hidden;border-radius:4px;background:rgba(var(--brand-rgb),.08)">'+segments+'</span>'+
      '<span style="display:flex;flex-wrap:wrap;gap:4px 12px;font-size:11px">'+values.join('')+'</span></button>';
  }).join('')+'</div>';
}
function _revBuildChart_(bars,selIdx,maxNice,chartH,cur,mode){
  if(mode==='breakdown')return revBreakdown_(bars,selIdx,maxNice,cur);
  var n=bars.length;
  if(!n)return '';
  var yLabels=4;
  var yAxisW=38;
  // Y-axis HTML
  var yHtml='<div style="display:flex;flex-direction:column;justify-content:space-between;height:'+chartH+'px;width:'+yAxisW+'px;flex-shrink:0;padding-bottom:0;padding-top:2px">';
  for(var yi=yLabels;yi>=0;yi--){
    yHtml+='<div style="font-size:9px;color:var(--ink-3);font-weight:500;text-align:right;line-height:1">'+_revFmt_(Math.round(maxNice*yi/yLabels),cur)+'</div>';
  }
  yHtml+='</div>';

  if(mode==='line'){
    // SVG line chart
    var svgW=320,svgH=chartH;
    var padL=4,padR=4,padT=4,padB=20;
    var plotW=svgW-padL-padR,plotH=svgH-padT-padB;
    // gridlines
    var gridSvg='';
    for(var gi=1;gi<=yLabels;gi++){
      var gy=padT+plotH*(1-gi/yLabels);
      gridSvg+='<line x1="'+padL+'" y1="'+gy+'" x2="'+(svgW-padR)+'" y2="'+gy+'" stroke="#e2e8f0" stroke-width="1" stroke-dasharray="3 4"/>';
    }
    // points
    var pts=bars.map(function(b,i){
      var x=padL+plotW*(i/(n-1||1));
      var y=padT+plotH*(1-(b.val||0)/maxNice);
      return{x:x,y:Math.max(padT,Math.min(padT+plotH,y)),b:b,i:i};
    });
    function smooth_(arr){
      if(arr.length<2)return 'M '+arr[0].x+' '+arr[0].y;
      var d='M '+arr[0].x+' '+arr[0].y;
      for(var k=0;k<arr.length-1;k++){
        var p0=arr[k-1]||arr[k],p1=arr[k],p2=arr[k+1],p3=arr[k+2]||p2;
        var c1x=p1.x+(p2.x-p0.x)/6,c1y=p1.y+(p2.y-p0.y)/6;
        var c2x=p2.x-(p3.x-p1.x)/6,c2y=p2.y-(p3.y-p1.y)/6;
        var bot=padT+plotH;
        c1y=Math.max(padT,Math.min(bot,c1y));c2y=Math.max(padT,Math.min(bot,c2y));
        d+=' C '+c1x.toFixed(1)+' '+c1y.toFixed(1)+', '+c2x.toFixed(1)+' '+c2y.toFixed(1)+', '+p2.x+' '+p2.y;
      }
      return d;
    }
    var lineD=smooth_(pts);
    var lastP=pts[pts.length-1];
    var areaD=lineD+' L '+lastP.x+' '+(padT+plotH)+' L '+pts[0].x+' '+(padT+plotH)+' Z';
    var dotsHtml='',labelsHtml='',tipHtml='',projHtml='';
    var lb=bars[n-1];
    if(lb&&!lb.done&&lb.projected>lb.val){
      var py=Math.max(padT,padT+plotH*(1-lb.projected/maxNice));
      projHtml='<line x1="'+lastP.x+'" y1="'+lastP.y+'" x2="'+lastP.x+'" y2="'+py+'" stroke="var(--brand)" stroke-width="1.5" stroke-dasharray="3 3"/>'+
        '<circle cx="'+lastP.x+'" cy="'+py+'" r="3.5" fill="none" stroke="var(--brand)" stroke-width="1.5" stroke-dasharray="2 2"/>';
    }
    pts.forEach(function(p){
      var isSel=p.i===selIdx;
      var lbl=revCycleMonth_(p.b);
      dotsHtml+='<circle cx="'+p.x+'" cy="'+p.y+'" r="'+(isSel?5:3)+'" fill="'+(isSel?'#fff':'var(--card,#fff)')+'" stroke="var(--brand)" stroke-width="'+(isSel?2.5:1.8)+'" onclick="selectRevCycle_('+p.i+')" style="cursor:pointer"><title>'+E(p.b.label)+': '+cur+Math.round(p.b.val||0).toLocaleString('en-IN')+'</title></circle>';
      labelsHtml+='<text x="'+p.x+'" y="'+(svgH-2)+'" text-anchor="middle" font-size="9" fill="'+(isSel?'var(--brand)':'#94a3b8')+'" font-weight="'+(isSel?'700':'500')+'">'+lbl+'</text>';
      if(isSel){
        var tt=cur+Math.round(p.b.val||0).toLocaleString('en-IN');
        var tw=tt.length*6.2+14,tx=Math.max(tw/2,Math.min(svgW-tw/2,p.x)),ty=Math.max(2,p.y-30);
        tipHtml='<line x1="'+p.x+'" y1="'+(p.y+6)+'" x2="'+p.x+'" y2="'+(padT+plotH)+'" stroke="var(--brand)" stroke-width="1" stroke-dasharray="3 3" opacity=".5"/>'+
          '<g pointer-events="none"><rect x="'+(tx-tw/2)+'" y="'+ty+'" width="'+tw+'" height="20" rx="6" fill="#0f172a"/>'+
          '<path d="M '+(p.x-4)+' '+(ty+20)+' L '+p.x+' '+(ty+25)+' L '+(p.x+4)+' '+(ty+20)+' Z" fill="#0f172a"/>'+
          '<text x="'+tx+'" y="'+(ty+13.5)+'" text-anchor="middle" font-size="10.5" font-weight="700" fill="#fff">'+tt+'</text></g>';
      }
    });
    var svgHtml='<svg viewBox="0 0 '+svgW+' '+svgH+'" width="100%" height="'+svgH+'" style="overflow:visible">'+
      '<defs><linearGradient id="revAreaGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="var(--brand)" stop-opacity="0.28"/><stop offset="100%" stop-color="var(--brand)" stop-opacity="0.02"/></linearGradient></defs>'+
      gridSvg+
      '<path d="'+areaD+'" fill="url(#revAreaGrad)"/>'+
      '<path d="'+lineD+'" fill="none" stroke="var(--brand)" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>'+
      projHtml+tipHtml+dotsHtml+labelsHtml+
    '</svg>';
    return yHtml+'<div style="flex:1;position:relative;min-width:0">'+svgHtml+'</div>';
  }

  // Bar chart
  var innerH=chartH-20; // leave 20px for x labels
  var barHtml='<div style="display:flex;align-items:flex-end;gap:3px;height:'+innerH+'px;position:relative">';
  // gridlines (absolute)
  for(var gi2=1;gi2<=yLabels;gi2++){
    var gpct=gi2/yLabels*100;
    barHtml+='<div style="position:absolute;left:0;right:0;bottom:'+gpct+'%;border-top:1px dashed #f1f5f9;pointer-events:none"></div>';
  }
  if(_revAvgLine>0&&_revAvgLine<maxNice){
    barHtml+='<div style="position:absolute;left:0;right:0;bottom:'+(_revAvgLine/maxNice*100)+'%;border-top:1.5px dashed #f59e0b;pointer-events:none;z-index:1"><span style="position:absolute;right:0;top:-12px;font-size:8.5px;font-weight:700;color:#d97706;background:rgba(255,255,255,.85);padding:0 3px;border-radius:3px">avg '+_revFmt_(_revAvgLine,cur)+'</span></div>';
  }
  barHtml+=bars.map(function(b,i){
    var hPct=(b.val||0)/maxNice;
    var hPx=Math.max(3,Math.round(hPct*innerH));
    var isSel=i===selIdx;
    var barClr=isSel?'var(--brand)':b.done?'var(--brand)':'rgba(var(--brand-rgb),.4)';
    var lbl=revCycleMonth_(b);
    var momHtml='';
    if(b.mom!==null&&b.mom!==undefined&&b.done){var up=b.mom>=0;momHtml='<div style="font-size:8px;font-weight:700;color:'+(up?'#16a34a':'#dc2626')+';line-height:1">'+(up?'▲':'▼')+Math.abs(Math.round(b.mom))+'%</div>';}
    var ghostPx=(!b.done&&b.projected>b.val)?Math.max(2,Math.round((b.projected-b.val)/maxNice*innerH)):0;
    var ghostHtml=ghostPx?'<div style="width:80%;height:'+ghostPx+'px;border:1.5px dashed var(--brand);border-bottom:none;border-radius:5px 5px 0 0;background:rgba(var(--brand-rgb),.06);box-sizing:border-box"></div>':'';
    var hasDisc=((b.discount||0)>0||(b.pending||0)>0)&&(b.val||0)>0;
    var tip=b.label+' — '+cur+Math.round(b.val||0).toLocaleString('en-IN')+(b.done?'':' so far'+(b.projected>b.val?' · projected '+cur+Math.round(b.projected).toLocaleString('en-IN'):''))+(hasDisc?' (received '+cur+Math.round(b.revenue).toLocaleString('en-IN')+(b.pending?' + pending '+cur+Math.round(b.pending).toLocaleString('en-IN'):'')+(b.discount?' + discount '+cur+Math.round(b.discount).toLocaleString('en-IN'):'')+')':'')+(b.count?' · '+b.count+' members':'');
    return '<div title="'+tip+'" onclick="selectRevCycle_('+i+')" style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;cursor:pointer;gap:'+(ghostPx?'0':'2px')+';min-width:0">'+
      '<div style="font-size:9px;font-weight:'+(isSel?'800':'500')+';color:'+(isSel?'var(--brand)':'var(--ink-3)')+';letter-spacing:-.01em;text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%">'+
        ((b.val||0)>0?_revFmt_(Math.round(b.val),cur):'')+'</div>'+
      momHtml+ghostHtml+
      '<div style="position:relative;overflow:hidden;width:80%;background:'+(hasDisc?'rgba(var(--brand-rgb),.25)':barClr)+';border-radius:5px 5px 0 0;height:'+hPx+'px;box-shadow:'+(isSel?'0 0 0 2px var(--brand),0 2px 8px rgba(var(--brand-rgb),.3)':'none')+';transition:height .35s ease,background .15s;'+(b.done?'':'background-image:repeating-linear-gradient(45deg,transparent,transparent 3px,rgba(255,255,255,.2) 3px,rgba(255,255,255,.2) 6px)')+'">'+(hasDisc?'<div style="position:absolute;left:0;right:0;bottom:'+Math.round(b.revenue/b.val*100)+'%;height:'+Math.max((b.pending||0)>0?6:0,Math.round((b.pending||0)/b.val*100))+'%;background:#f59e0b;opacity:.75"></div><div style="position:absolute;left:0;right:0;bottom:0;height:'+Math.round(b.revenue/b.val*100)+'%;background:'+barClr+'"></div>':'')+'</div>'+
    '</div>';
  }).join('')+'</div>'+
  // x labels row
  '<div style="display:flex;gap:3px;height:18px;margin-top:2px">'+
  bars.map(function(b,i){
    var isSel=i===selIdx;
    var lbl=revCycleMonth_(b);
    return '<div style="flex:1;text-align:center;font-size:9.5px;color:'+(isSel?'var(--brand)':'var(--ink-3)')+';font-weight:'+(isSel?'700':'500')+'">'+lbl+'</div>';
  }).join('')+'</div>';
  return yHtml+'<div style="flex:1;min-width:0">'+barHtml+'</div>';
}

var _revAvgLine=0;
function cycleOutlook_(mems){
  var expTotal=0,collected=0,settledAll=0;
  mems.forEach(function(m){
    var price=planPrice_(m.plan,(m.shift||'').toUpperCase());
    var settled=(parseFloat(m.totalpaid||0)||0)+(parseFloat(m.discount||0)||0);
    settledAll+=settled;
    if(price===0)price=settled;
    expTotal+=price;
    collected+=Math.min(settled,price);
  });
  var extras=Math.max(0,Math.round(settledAll-collected));
  var outstanding=Math.max(0,Math.round(expTotal-collected));
  var cyc=billingCycle_(),today=new Date();today.setHours(0,0,0,0);
  var renewals=activeMembers().filter(function(m){var d=parseMD_(m.expirydate);return d&&d>=today&&d<=cyc.end;});
  var renewalAmt=Math.round(renewals.reduce(function(s,m){return s+planPrice_(m.plan,(m.shift||'').toUpperCase());},0));
  return{expTotal:expTotal,collected:collected,extras:extras,outstanding:outstanding,renewals:renewals,renewalAmt:renewalAmt,booked:Math.round(settledAll)+outstanding,projected:Math.round(settledAll)+outstanding+renewalAmt};
}
function revCycleMonth_(bar){
  var end=bar.label.split('–').pop().trim();
  return end.replace(/\s+25$/, '');
}
function revenueHistoryBar_(h){
    var settled=parseFloat(h.totalsettled)||((parseFloat(h.revenue)||0)+(parseFloat(h.discount)||0));
    return{label:h.label,val:settled,revenue:parseFloat(h.revenue)||0,discount:parseFloat(h.discount)||0,count:parseInt(h.membercount)||0,done:true,cyclestart:h.cyclestart,cycleend:h.cycleend,mom:null};
}

function currentRevenueBar_(){
  var cycle=billingCycle_();
  var mo=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  var curLabel=mo[cycle.start.getMonth()]+' 26–'+mo[cycle.end.getMonth()]+' 25';

  var allActive=activeMembers().concat(pendingMembers());
  var cycleMembers=allActive.filter(function(m){var d=parseMD_(m.startdate);return d&&d>=cycle.start&&d<=cycle.end;});
  var curBk=cycleBooked_(cycleMembers);

  var curOutlook=cycleOutlook_(cycleMembers);
  return {label:curLabel,val:curBk.booked,revenue:curBk.paid,discount:curBk.disc,pending:curBk.pending,count:cycleMembers.length,done:false,members:cycleMembers,projected:Math.max(curBk.booked,curBk.booked+curOutlook.renewalAmt),mom:null};
}

function renderRevTrend_(){
  var el=$('insRevTrend');if(!el)return;
  var cur=cfg('currency','₹');
  var cycle=billingCycle_();
  _revBars=_revHistory.slice(-11).map(revenueHistoryBar_);
  _revBars.push(currentRevenueBar_());

  for(var i=1;i<_revBars.length;i++){
    var prev=_revBars[i-1].val,curr2=_revBars[i].val;
    _revBars[i].mom=(prev>0)?((curr2-prev)/prev*100):null;
  }

  if(!_revBars.length){el.innerHTML='';return;}
  _selectedRevIdx=_revBars.findIndex(function(b){return b.label===_selectedRevLabel;});
  if(_selectedRevIdx<0){_selectedRevLabel='';_selectedRevIdx=_revBars.length-1;}

  var rawMax=Math.max.apply(null,_revBars.map(function(b){return Math.max(b.val||0,b.projected||0);}));
  var maxNice=_revNiceMax_(rawMax||1);

  var totalRev=_revHistory.reduce(function(s,h){return s+(parseFloat(h.totalsettled)||(parseFloat(h.revenue||0)+parseFloat(h.discount||0)));},0);
  var avgRev=_revHistory.length?Math.round(totalRev/_revHistory.length):0;
  _revAvgLine=avgRev;
  if(standardSeatLayout){renderStandardRevenue_(el,avgRev);return;}

  // YTD: sum cycles that started in the current calendar year
  var thisYear=new Date().getFullYear();
  var ytd=_revBars.reduce(function(s,b){
    var startStr=b.done?b.cyclestart:(billingCycle_().start.getFullYear()+'-'+('0'+(billingCycle_().start.getMonth()+1)).slice(-2)+'-26');
    var y=startStr?parseInt(String(startStr).slice(0,4)):0;
    return y===thisYear?s+(b.val||0):s;
  },0);

  var chartHtml=_revBuildChart_(_revBars,_selectedRevIdx,maxNice,160,cur,_revChartMode);

  el.innerHTML=
    '<div style="background:#fff;border-radius:14px;padding:16px 16px 14px;margin:0 0 12px;border:1px solid #e8edf2;box-shadow:0 1px 4px rgba(0,0,0,.06)">'+
      '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px">'+
        '<div>'+
          '<div style="font-size:13px;font-weight:700;color:var(--ink);letter-spacing:-.02em" class="rev-trend-title">Revenue Trend<span class="rev-diwali-mark" aria-hidden="true">&#129684;<span>&#10022;</span></span></div>'+
          '<div style="font-size:11px;color:var(--ink-3);margin-top:1px">Overview of revenue by month</div>'+
        '</div>'+
        '<div style="display:flex;align-items:center;gap:6px">'+
          (ytd?'<div style="text-align:right;padding-right:10px;border-right:1px solid #f1f5f9"><div style="font-size:9.5px;color:var(--ink-3)">YTD '+thisYear+'</div><div style="font-size:12px;font-weight:800;color:var(--ink);letter-spacing:-.03em">'+cur+Math.round(ytd).toLocaleString('en-IN')+'</div></div>':'')+
          (avgRev?'<div style="text-align:right"><div style="font-size:9.5px;color:var(--ink-3)">Avg/cycle</div><div style="font-size:12px;font-weight:800;color:var(--brand);letter-spacing:-.03em">'+cur+avgRev.toLocaleString('en-IN')+'</div></div>':'')+
          '<div style="display:flex;border:1.5px solid #e8edf2;border-radius:8px;overflow:hidden;margin-left:6px">'+
            '<button onclick="setRevMode_(\'bar\')" style="padding:4px 9px;border:none;font-size:11px;font-weight:600;cursor:pointer;background:'+(_revChartMode==='bar'?'var(--brand)':'#fff')+';color:'+(_revChartMode==='bar'?'#fff':'var(--ink-3)')+'">Bar</button>'+
            '<button onclick="setRevMode_(\'line\')" style="padding:4px 9px;border:none;font-size:11px;font-weight:600;cursor:pointer;background:'+(_revChartMode==='line'?'var(--brand)':'#fff')+';color:'+(_revChartMode==='line'?'#fff':'var(--ink-3)')+'">Line</button>'+
            '<button onclick="setRevMode_(\'breakdown\')" style="padding:4px 9px;border:none;font-size:11px;font-weight:600;cursor:pointer;background:'+(_revChartMode==='breakdown'?'var(--brand)':'#fff')+';color:'+(_revChartMode==='breakdown'?'#fff':'var(--ink-3)')+'">Breakdown</button>'+
          '</div>'+
        '</div>'+
      '</div>'+
      '<div style="display:flex;gap:0;align-items:stretch" id="revChartArea">'+chartHtml+'</div>'+
      '<div id="revTrendLegend" style="display:'+(_revChartMode==='breakdown'?'none':'flex')+';gap:12px;flex-wrap:wrap;justify-content:center;margin-top:8px;font-size:9.5px;color:var(--ink-3)">'+
        '<span><span style="display:inline-block;width:9px;height:9px;border-radius:2px;background:var(--brand);margin-right:4px;vertical-align:-1px"></span>Completed</span>'+
        '<span><span style="display:inline-block;width:9px;height:9px;border-radius:2px;background:rgba(var(--brand-rgb),.4);margin-right:4px;vertical-align:-1px"></span>In progress</span>'+
        (_revBars.some(function(b){return (b.pending||0)>0;})?'<span><span style="display:inline-block;width:9px;height:9px;border-radius:2px;background:#f59e0b;opacity:.75;margin-right:4px;vertical-align:-1px"></span>Pending</span>':'')+
        (_revBars.some(function(b){return (b.discount||0)>0;})?'<span><span style="display:inline-block;width:9px;height:9px;border-radius:2px;background:rgba(var(--brand-rgb),.25);margin-right:4px;vertical-align:-1px"></span>Discount</span>':'')+
        '<span><span style="display:inline-block;width:9px;height:9px;border-radius:2px;border:1.5px dashed var(--brand);box-sizing:border-box;margin-right:4px;vertical-align:-1px"></span>Projected</span>'+
        (avgRev?'<span><span style="display:inline-block;width:12px;border-top:1.5px dashed #f59e0b;margin-right:4px;vertical-align:3px"></span>Average</span>':'')+
      '</div>'+
      (!_revHistory.length?'<div style="font-size:11px;color:var(--ink-3);margin-top:10px;text-align:center">No history yet — run <b>Backfill</b> in Settings.</div>':'')+
      '<div id="revDetail" style="margin-top:14px"></div>'+
    '</div>';

  renderRevDetail_();
}

function setRevMode_(mode){
  if(!['bar','line','breakdown'].includes(mode))return;
  _revChartMode=mode;
  var area=$('revChartArea');
  if(!area)return;
  if(standardSeatLayout){
    renderStandardRevenueChart_();
    $('insRevTrend').querySelectorAll('[data-rev-mode]').forEach(function(button){
      button.setAttribute('aria-pressed',String(button.dataset.revMode===mode));
    });
    return;
  }
  var rawMax=Math.max.apply(null,_revBars.map(function(b){return Math.max(b.val||0,b.projected||0);}));
  var maxNice=_revNiceMax_(rawMax||1);
  var cur=cfg('currency','₹');
  area.innerHTML=_revBuildChart_(_revBars,_selectedRevIdx,maxNice,160,cur,mode);
  $('revTrendLegend').style.display=mode==='breakdown'?'none':'flex';
  // update toggle buttons
  area.parentNode.querySelectorAll('button[onclick^="setRevMode_"]').forEach(function(btn){
    var m=btn.textContent.toLowerCase();
    if(m===mode){btn.style.background='var(--brand)';btn.style.color='#fff';}
    else{btn.style.background='#fff';btn.style.color='var(--ink-3)';}
  });
}

function selectRevCycle_(idx){
  if(!_revBars[idx])return;
  _selectedRevLabel=_revBars[idx].label;
  _selectedRevIdx=idx;
  if(standardSeatLayout){
    $('revCyclePicker').value=idx;
    renderStandardRevenueDetail_();
    $('revChartArea').querySelectorAll('[data-rev-cycle]').forEach(function(button){
      button.setAttribute('aria-pressed',String(Number(button.dataset.revCycle)===idx));
    });
    keepRevenueCycleInView_();
    return;
  }
  var rawMax=Math.max.apply(null,_revBars.map(function(b){return Math.max(b.val||0,b.projected||0);}));
  var maxNice=_revNiceMax_(rawMax||1);
  var area=$('revChartArea');
  var cur=cfg('currency','₹');
  if(area)area.innerHTML=_revBuildChart_(_revBars,idx,maxNice,160,cur,_revChartMode);
  renderRevDetail_();
}

function revenueCycleDates_(bar){
  if(!bar.done)return billingCycle_();
  return {start:parseMD_(bar.cyclestart),end:parseMD_(bar.cycleend)};
}
function revenueCycleName_(bar){
  var end=revenueCycleDates_(bar).end;
  return end?end.toLocaleDateString('en-IN',{month:'long',year:'numeric'}):revCycleMonth_(bar);
}
function revenueCycleRange_(bar){
  var dates=revenueCycleDates_(bar);
  return revenueReportRange_({start:dates.start,end:dates.end,label:bar.label});
}
function renderStandardRevenue_(el,average){
  var money=function(value){return revenueReportMoney_(value,cfg('currency','₹'));};
  var year=billingCycle_().end.getFullYear();
  var ytd=_revHistory.reduce(function(total,bar){
    return parseMD_(bar.cycleend)?.getFullYear()===year?total+bar.revenue:total;
  },_revBars[_revBars.length-1].revenue);
  var options=_revBars.map(function(bar,i){
    return '<option value="'+i+'"'+(i===_selectedRevIdx?' selected':'')+'>'+E(revenueCycleName_(bar)+(bar.done?'':' · Current cycle'))+'</option>';
  }).reverse().join('');
  var modes=[['bar','Bar'],['line','Line'],['breakdown','Breakdown']].map(function(mode){
    return '<button type="button" data-rev-mode="'+mode[0]+'" aria-pressed="'+(_revChartMode===mode[0])+'" onclick="setRevMode_(\''+mode[0]+'\')">'+mode[1]+'</button>';
  }).join('');
  var historyMessage=!_revHistLoaded?'Loading previous cycles…':_revHistFailed?'Revenue history could not be loaded.':!_revHistory.length?'No completed cycles are available.':'';
  var wasOpen=$('revDetail')?.open;
  el.innerHTML=
    '<section class="rv-card rv-overview" aria-labelledby="revenueTitle"><div class="rv-heading">'+
      '<h2 id="revenueTitle">Revenue</h2><div class="rv-cycle-picker"><label for="revCyclePicker">Billing cycle</label>'+
      '<select id="revCyclePicker" onchange="selectRevCycle_(Number(this.value))">'+options+'</select></div>'+
    '</div><div id="revSummary" aria-live="polite"></div></section>'+
    '<section class="rv-card" aria-labelledby="revenueReportsTitle"><div class="rv-heading"><h3 id="revenueReportsTitle">Revenue reports</h3>'+
      '<button type="button" class="seat-overview-link rv-related-reports" onclick="goTab(\'Analytics\',true)">Payment &amp; operations reports '+ico_('arrow-right',14)+'</button></div>'+
      '<p class="rv-report-period" id="revReportPeriod"></p>'+revenueExportControls_(true,_revHistLoaded&&!_revHistFailed)+
    '</section>'+
    '<section class="rv-card" aria-labelledby="revenueTrendTitle"><div class="rv-heading">'+
      '<div><h3 id="revenueTrendTitle" class="rev-trend-title">Revenue trend<span class="rev-diwali-mark" aria-hidden="true">&#129684;<span>&#10022;</span></span></h3>'+
      '<p>Completed cycles show settled amounts. The current cycle shows booked amounts.</p></div>'+
      '<div class="rv-modes" role="group" aria-label="Revenue chart view">'+modes+'</div></div>'+
      (_revHistLoaded&&!_revHistFailed?'<p class="rv-trend-note"><span>Received for '+year+' cycles <strong>'+money(ytd)+'</strong></span>'+
        (average?'<span>Average settled per completed cycle <strong>'+money(average)+'</strong></span>':'')+'</p>':'')+
      '<div id="revChartArea"></div>'+
      (historyMessage?'<p class="rv-trend-note" role="status">'+historyMessage+'</p>':'')+
      (_revHistFailed&&_revHistLoaded?'<button type="button" class="rv-related-reports seat-overview-link" onclick="retryRevenueHistory_()">Retry history</button>':'')+
    '</section>'+
    '<details class="rv-card rv-members" id="revDetail"'+(wasOpen?' open':'')+'></details>';
  renderStandardRevenueDetail_();
  renderStandardRevenueChart_();
}
function retryRevenueHistory_(){
  _revHistLoaded=false;
  renderRevTrend_();
  loadRevHistory_(function(){renderRevTrend_();renderSeatsHero();});
}
function renderStandardRevenueDetail_(){
  var bar=_revBars[_selectedRevIdx],range=revenueCycleRange_(bar);
  var money=function(value){return revenueReportMoney_(value,cfg('currency','₹'));};
  var rate=bar.val>0?Math.min(100,Math.round((bar.revenue+bar.discount)/bar.val*100)):null;
  var figures=[
    [bar.done?'Total settled':'Booked',money(bar.val),bar.done?'Received plus discounts':'Received, discounts and pending balance'],
    ['Discounts',money(bar.discount)],
    ['Members',E(bar.count||0)]
  ];
  if(!bar.done){
    figures.splice(1,0,['Pending balance',money(bar.pending)]);
    figures.push(['Projected',money(bar.projected),'Includes '+money(Math.max(0,bar.projected-bar.val))+' in expected renewals'],
      ['Collection rate',rate===null?'—':rate+'%','Includes discounts as settled amounts']);
  }
  $('revSummary').innerHTML='<div class="rv-summary-grid"><div class="rv-cash"><div class="rv-cycle-status'+(bar.done?'':' current')+'">'+
    (bar.done?'Completed':'In progress')+'</div><p>'+E(range)+'</p><span>Payments received</span><strong>'+money(bar.revenue)+'</strong></div>'+
    '<dl class="rv-figures">'+figures.map(function(figure){
      return '<div><dt>'+figure[0]+'</dt><dd>'+figure[1]+'</dd>'+(figure[2]?'<dd class="rv-figure-note">'+figure[2]+'</dd>':'')+'</div>';
    }).join('')+'</dl></div>';
  $('revReportPeriod').textContent='Selected cycle · '+range;

  var membersForCycle=bar.done?getMembersForCycle_(bar.cyclestart,bar.cycleend):(bar.members||[]);
  var roster=membersForCycle.slice().sort(function(a,b){return payInfo(b).due-payInfo(a).due||String(a.name||'').localeCompare(String(b.name||''));});
  $('revDetail').innerHTML='<summary><strong>Member payments</strong><span>'+roster.length+' available '+(roster.length===1?'record':'records')+'</span></summary>'+
    (bar.done?'<p class="rv-member-note">Completed totals come from the saved cycle. The list shows member records that are still available.</p>':'')+
    (roster.length?'<div class="nc-list nc-cycle-list"'+(roster.length>5?' tabindex="0" role="region" aria-label="Member payment records"':'')+'>'+roster.map(function(member,i){return newCycleRow_(member,i,cfg('currency','₹'));}).join('')+'</div>':
      '<p class="rv-member-note">No member payment records are available for this cycle.</p>');
}

function standardRevenueComparison_(currency){
  var rows=_revBars.map(function(bar,i){
    var metrics=[
      ['Received',revenueReportMoney_(bar.revenue,currency)],
      ['Discounts',revenueReportMoney_(bar.discount,currency)],
      ['Pending',bar.done?'—':revenueReportMoney_(bar.pending,currency)],
      [bar.done?'Settled':'Booked',revenueReportMoney_(bar.val,currency)]
    ];
    return '<li class="rv-compare-entry"><button type="button" data-rev-cycle="'+i+'" aria-pressed="'+(i===_selectedRevIdx)+'" onclick="selectRevCycle_('+i+')">'+
      '<strong>'+E(revenueCycleName_(bar))+'</strong><span>'+E(revenueCycleRange_(bar))+'</span><span>'+(bar.done?'Completed':'In progress')+'</span></button>'+
      '<dl>'+metrics.map(function(metric){return '<div><dt>'+metric[0]+'</dt><dd>'+metric[1]+'</dd></div>';}).join('')+'</dl></li>';
  }).reverse();
  return '<ul class="rv-comparison" aria-label="Recent billing cycles">'+rows.join('')+'</ul>';
}
function standardRevenuePlot_(currency,mode){
  var max=_revNiceMax_(Math.max(1,..._revBars.map(function(bar){return Math.max(bar.val||0,bar.projected||0);})));
  function pct(value,whole){return whole>0?Math.max(0,Math.min(100,value/whole*100)):0;}
  var axes=[4,3,2,1,0].map(function(i){return '<span>'+E(_revFmt_(Math.round(max*i/4),currency))+'</span>';}).join('');
  var average=_revAvgLine>0&&_revAvgLine<max?'<span class="rv-average-line" style="bottom:'+pct(_revAvgLine,max)+'%"></span>':'';
  var trend='';
  if(mode==='line'){
    var points=_revBars.map(function(bar,i){return ((i+.5)/_revBars.length*1000)+','+(100-pct(bar.val,max));});
    trend='<svg class="rv-plot-line" viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true"><polyline points="'+points.join(' ')+'"/></svg>';
  }
  var columns=_revBars.map(function(bar,i){
    var projected=bar.projected>bar.val?'<span class="rv-plot-forecast" style="height:'+pct(bar.projected,max)+'%"></span>':'';
    var parts=mode==='line'?'<span class="rv-plot-dot"></span>':
      '<span class="rv-plot-stack"><i class="received" style="height:'+pct(bar.revenue,bar.val)+'%"></i><i class="pending" style="height:'+pct(bar.pending||0,bar.val)+'%"></i><i class="discount" style="height:'+pct(bar.discount,bar.val)+'%"></i></span>';
    var label=revenueCycleName_(bar)+', '+(bar.done?'settled ':'booked ')+currency+Math.round(bar.val).toLocaleString('en-IN');
    var month=revenueCycleDates_(bar).end?.toLocaleDateString('en-IN',{month:'short'})||revCycleMonth_(bar).slice(0,3);
    return '<button type="button" class="rv-plot-cycle" data-rev-cycle="'+i+'" aria-pressed="'+(i===_selectedRevIdx)+'" aria-label="'+E(label)+'" onclick="selectRevCycle_('+i+')">'+
      '<span class="rv-plot-month" style="--rv-value:'+pct(bar.val,max)+'%" aria-hidden="true">'+projected+parts+'</span>'+
      '<span class="rv-plot-label">'+E(month)+'</span><span class="rv-plot-amount">'+E(_revFmt_(Math.round(bar.val),currency))+'</span></button>';
  }).join('');
  var legend=mode==='bar'?'<span class="received">Received</span><span class="pending">Pending</span><span class="discount">Discounts</span>':'<span class="received">Settled / booked</span>';
  return '<div class="rv-plot"><div class="rv-axis" aria-hidden="true">'+axes+'</div>'+
    '<div class="rv-chart-scroll"><div class="rv-plot-grid" style="--rv-months:'+_revBars.length+'"><div class="rv-plot-lines" aria-hidden="true">'+average+trend+'</div>'+columns+'</div></div></div>'+
    '<div class="rv-legend">'+legend+(_revBars.some(function(bar){return bar.projected>bar.val;})?'<span class="forecast">Projected</span>':'')+
    (average?'<span class="average">Average settled</span>':'')+'</div>';
}
function keepRevenueCycleInView_(){
  var scroll=$('revChartArea')?.querySelector('.rv-chart-scroll');
  if(!scroll||scroll.scrollWidth<=scroll.clientWidth)return;
  var active=scroll.querySelector('[aria-pressed="true"]');
  if(!active)return;
  var a=active.getBoundingClientRect(),s=scroll.getBoundingClientRect();
  if(a.left<s.left)scroll.scrollLeft+=a.left-s.left;
  else if(a.right>s.right)scroll.scrollLeft+=a.right-s.right;
}
function renderStandardRevenueChart_(){
  var area=$('revChartArea'),currency=cfg('currency','₹');
  area.innerHTML=_revChartMode==='breakdown'?standardRevenueComparison_(currency):standardRevenuePlot_(currency,_revChartMode);
  keepRevenueCycleInView_();
}

var _ncColors=['#6366f1','#0d9488','#d97706','#3b82f6','#dc2626','#7c3aed','#16a34a'];
function newCycleRow_(m,i,cur){
  var pi=payInfo(m);
  var state=pi.settled===0?'unpaid':pi.isDue?'partial':'paid';
  var stLbl=state==='unpaid'?'Unpaid':state==='partial'?'Partial':'Paid';
  var shiftKey=(m.shift||'').toUpperCase();
  var shiftLbl=shiftKey==='FULL'?cfg('fulldaylabel','Full Day'):shiftKey?cfg('shift'+(shiftKey.slice(1))+'label',shiftKey):'';
  var plan=(m.plan||'').replace(/\s*(full\s*day|shift)\s*$/i,'').trim()||(m.plan||'');
  var meta=[shiftLbl,plan].filter(Boolean).map(E).join(' · ');
  var sd=parseMD_(m.startdate),ed=parseMD_(m.expirydate);
  var period=(sd?fmtMD_(sd):'?')+' → '+(ed?fmtMD_(ed):'?');
  var av=_ncColors[i%_ncColors.length];
  var hasPhone=!!(m.phone||'').replace(/\D/g,'');
  var amtClr=state==='unpaid'?'var(--err-dk)':state==='partial'?'var(--warn-dk)':'var(--ink)';
  var amtSub=state==='paid'?(pi.disc?'incl. '+cur+Math.round(pi.disc).toLocaleString('en-IN')+' discount':'received'):'of '+cur+Math.round(pi.price).toLocaleString('en-IN');
  return '<div class="nc-row nc-cycle-row" onclick="if(!event.target.closest(\'button\'))openMemberSheet(\''+E(m.memberid)+'\')">'+
    '<div class="nc-av" style="background:'+av+'22;color:'+av+'">'+(m.photourl?'<img src="'+E(m.photourl)+'" alt="" style="width:100%;height:100%;object-fit:cover">':E(ini(m.name)))+'</div>'+
    '<div class="nc-body">'+
      '<div class="nc-top"><div class="nc-name">'+E(m.name||'Unknown')+'</div><span class="nc-st '+state+'">'+stLbl+'</span></div>'+
      (m.seat||meta?'<div class="nc-meta">'+(m.seat?'<span class="nc-seat-chip">'+E(m.seat)+'</span>':'')+(meta?'<span>'+meta+'</span>':'')+'</div>':'')+
      '<div class="nc-sub"><span class="nc-detail-bit">'+ico_('calendar',12)+E(period)+'</span>'+ (m.phone?'<span class="nc-detail-bit">'+ico_('phone',12)+E(m.phone)+'</span>':'')+'</div>'+
    '</div>'+
    '<div class="nc-right">'+
      '<div><div class="nc-amt" style="color:'+amtClr+'">'+cur+Math.round(pi.paid||pi.settled).toLocaleString('en-IN')+'</div><div class="nc-amt-sub">'+amtSub+'</div></div>'+
      (state!=='paid'&&hasPhone?'<button class="ins-remind-btn" onclick="event.stopPropagation();waRenew(\''+E(m.memberid)+'\')" title="Send fee reminder" aria-label="Remind '+E(m.name)+'">Remind</button>':'')+
    '</div>'+
  '</div>';
}
var _shownRevenuePromptKey="";
function showCycleRevenuePrompt_(test){
  var dialog=$('cycleRevenuePrompt');
  if(!dialog||dialog.open||!SHEET_ID)return;
  if(!test&&(currentTab==='Attendance'||$('attendanceDialog')?.open||$('mcOverlay')?.open))return;
  var cycle=billingCycle_();
  var key='storepro:revenue-prompt:'+SHEET_ID;
  var cycleKey=cycle.start.getFullYear()+"-"+(cycle.start.getMonth()+1)+"-"+cycle.start.getDate();
  if(!test){
    if(_shownRevenuePromptKey===key+cycleKey)return;
    try{if(localStorage.getItem(key)===cycleKey)return;}catch(e){}
  }
  $('cycleRevenueMode').textContent=test?'Test preview':'New billing cycle';
  $('cycleRevenueRange').textContent=revenueReportRange_(cycle);
  dialog.showModal();
  if(!test){
    _shownRevenuePromptKey=key+cycleKey;
    try{localStorage.setItem(key,cycleKey);}catch(e){}
  }
}
function downloadPromptRevenue_(excel){
  var cycle=currentRevenueBar_();
  $('cycleRevenuePrompt').close();
  if(excel)downloadRevenueExcel_(false,cycle);
  else openRevenuePdf_([revenueReportEntry_(cycle)],false);
}
function downloadRevenuePdf_(){
  var cycle=_revBars[_selectedRevIdx];
  if(!cycle)return;
  openRevenuePdf_([revenueReportEntry_(cycle)],false);
}

function allRevenueCycles_(){
  var current=currentRevenueBar_();
  var cycles=_revHistory.map(revenueHistoryBar_).sort(function(a,b){
    return (parseMD_(a.cyclestart)||0)-(parseMD_(b.cyclestart)||0);
  });
  cycles.push(current);
  cycles.forEach(function(cycle,i){
    var prev=cycles[i-1];
    cycle.mom=prev&&prev.val>0?(cycle.val-prev.val)/prev.val*100:null;
  });
  return cycles;
}
function allRevenueEntries_(){
  return allRevenueCycles_().map(revenueReportEntry_);
}
function downloadRevenueComparisonCsv_(){
  if(!_revHistLoaded||_revHistFailed){toast('Load revenue history before downloading the comparison.','err');return;}
  var currency=cfg('currency','₹');
  var rows=[['Billing cycle','Status','Payments received','Discounts','Total settled','Pending balance','Booked','Projected','Members','Currency']];
  allRevenueCycles_().forEach(function(bar){
    rows.push([revenueCycleRange_(bar),bar.done?'Completed':'In progress',bar.revenue,bar.discount,
      bar.done?bar.val:bar.revenue+bar.discount,bar.done?'':bar.pending,bar.done?'':bar.val,bar.done?'':bar.projected,bar.count,currency]);
  });
  downloadCsv_(rows,'storepro-revenue-comparison-'+todayISO()+'.csv');
}

function downloadAllRevenuePdf_(){
  if(_revHistFailed){toast('Revenue history is unavailable. Retry from Revenue.','err');return;}
  if(!_revHistLoaded){toast('Revenue history is loading. Try again shortly.','err');return;}
  var entries=allRevenueEntries_();
  if(entries.length)openRevenuePdf_(entries,true);
}

var revenueExcelLibrary_;
function loadRevenueExcelLibrary_(){
  if(!revenueExcelLibrary_){
    revenueExcelLibrary_=new Promise(function(resolve,reject){
      var script=document.createElement('script');
      script.src='vendor/sheetjs-0.20.3.mini.js';
      script.onload=function(){resolve(window.XLSX);};
      script.onerror=function(){script.remove();reject(new Error("Excel library failed to load"));};
      document.head.appendChild(script);
    }).catch(function(error){revenueExcelLibrary_=null;throw error;});
  }
  return revenueExcelLibrary_;
}

var revenueExportPreferences_=new Map();
function revenueExportKey_(){return 'storepro:revenue-export:'+SHEET_ID;}
function getRevenueExportOptions_(){
  var key=revenueExportKey_();
  var options=revenueExportPreferences_.get(key);
  if(!options){
    try{options=JSON.parse(localStorage.getItem(key));}catch(e){}
  }
  return revenueReportOptions_(cfg('shopname','Library'),options);
}
function showRevenueExportOptions_(){
  var dialog=$('revenueExportOptions');
  var fields=dialog.querySelector('form').elements;
  var options=getRevenueExportOptions_();
  fields.brand.placeholder=cfg('shopname','Library');
  fields.brand.value=options.brand===fields.brand.placeholder?'':options.brand;
  fields.classification.value=options.classification;
  fields.footerNote.value=options.footerNote;
  fields.includeMembers.checked=options.includeMembers;
  dialog.showModal();
}
function saveRevenueExportOptions_(event){
  event.preventDefault();
  var fields=event.currentTarget.elements;
  var options={brand:fields.brand.value,classification:fields.classification.value,
    footerNote:fields.footerNote.value,includeMembers:fields.includeMembers.checked};
  var key=revenueExportKey_();
  revenueExportPreferences_.set(key,options);
  try{localStorage.setItem(key,JSON.stringify(options));}catch(e){}
  $('revenueExportOptions').close();
  updateReportExportSummary_();
  toast('Revenue export settings saved');
}

async function downloadRevenueExcel_(allMonths,cycle){
  cycle=cycle||_revBars[_selectedRevIdx];
  if(!cycle)return;
  if(allMonths&&!_revHistLoaded){toast('Revenue history is loading. Try again shortly.','err');return;}
  if(allMonths&&_revHistFailed){toast('Revenue history is unavailable. Retry from Revenue.','err');return;}
  var entries=allMonths?allRevenueEntries_():[revenueReportEntry_(cycle)];
  if(!entries.length)return;
  var metadata={library:cfg('shopname','Library'),generated:new Date(),allMonths:allMonths,options:getRevenueExportOptions_()};
  var currency=cfg('currency','₹');
  try{
    var xlsx=await loadRevenueExcelLibrary_();
    var workbook=revenueWorkbook_(xlsx,entries,currency,metadata);
    var label=allMonths?'all-months':cycle.label.replace(/[^a-z0-9]+/gi,'-').toLowerCase();
    downloadReportWorkbook_(xlsx,workbook,'storepro-revenue-'+label+'.xlsx');
  }catch(error){toast('Could not download the Excel file. Please try again.','err');}
}

function revenueReportEntry_(cycle){
  var current=cycle.done?null:billingCycle_();
  var reportCycle=Object.assign({},cycle,{
    start:current?current.start:parseMD_(cycle.cyclestart),
    end:current?current.end:parseMD_(cycle.cycleend)
  });
  var list=cycle.done?getMembersForCycle_(cycle.cyclestart,cycle.cycleend):cycle.members||[];
  var rows=list.map(function(member){
    var payment=payInfo(member);
    return {name:member.name,seat:member.seat,floorNo:reportFloorNo_(member.seat),plan:member.plan,shift:member.shift,
      paid:payment.paid,discount:payment.disc,due:payment.due};
  }).sort(function(a,b){return b.due-a.due||String(a.name||"").localeCompare(String(b.name||""));});
  var outlook=cycle.done?null:cycleOutlook_(list);
  return {cycle:reportCycle,rows:rows,outlook:outlook};
}

function openRevenuePdf_(entries,allMonths){
  var report=window.open('','_blank');
  if(!report){toast('Allow pop-ups to open the PDF report','err');return;}
  report.opener=null;
  report.document.write(revenueReportHtml_(entries,cfg('shopname','Library'),cfg('currency','₹'),new Date(),allMonths,getRevenueExportOptions_()));
  report.document.close();
  var pageRule=report.document.styleSheets[0]?.cssRules[0];
  report.document.body.classList.toggle('has-page-footer',Boolean(pageRule?.cssRules?.length));
  report.document.getElementById('revenuePrint').onclick=function(){report.print();};
  report.focus();
  report.print();
}
function revenueExportControls_(showHistory,historyReady){
  var icon='<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2v8m-3-3 3 3 3-3M3 11v3h10v-3"/></svg>';
  function group(label,pdfAction,excelAction,locked){
    var comparison=standardSeatLayout&&label==='All months'?'<button type="button" class="rev-export-btn" aria-label="Download cycle comparison CSV" onclick="downloadRevenueComparisonCsv_()"'+(locked?' disabled':'')+'>'+icon+'CSV</button>':'';
    return '<div class="rev-export-group" role="group" aria-label="'+label+' exports"><span class="rev-export-label">'+label+'</span><div class="rev-export-actions">'+
      '<button type="button" class="rev-export-btn" aria-label="Download '+label+' PDF" onclick="'+pdfAction+'"'+(locked?' disabled':'')+'>'+icon+'PDF</button>'+
      '<button type="button" class="rev-export-btn" aria-label="Download '+label+' Excel" onclick="'+excelAction+'"'+(locked?' disabled':'')+'>'+icon+'Excel</button>'+comparison+'</div></div>';
  }
  return '<div class="rev-export-panel"><div class="rev-export-groups">'+group('Selected cycle','downloadRevenuePdf_()','downloadRevenueExcel_(false)')+
    (showHistory?group('All months','downloadAllRevenuePdf_()','downloadRevenueExcel_(true)',historyReady===false):'')+'</div>'+
    '<button type="button" class="rev-export-options-link" aria-haspopup="dialog" onclick="showRevenueExportOptions_()">Export settings</button></div>';
}
function renderRevDetail_(){
  var el=$('revDetail');if(!el)return;
  var b=_revBars[_selectedRevIdx];if(!b){el.innerHTML='';return;}
  var cur=cfg('currency','₹');

  var statusBadge=b.done
    ?'<span style="font-size:10px;font-weight:700;background:#f0fdf4;color:#15803d;border-radius:5px;padding:2px 7px">✓ Completed</span>'
    :'<span style="font-size:10px;font-weight:700;background:#eff6ff;color:#1d4ed8;border-radius:5px;padding:2px 7px">↗ In Progress</span>';

  // KPI cards (icon + value + label + mom)
  function kpiCard_(icon,val,lbl,momTxt,momUp){
    var mClr=!b.done?'var(--ink-3)':(momUp?'#16a34a':'#dc2626');
    var mSfx=b.done?' vs last cycle':' vs last cycle (so far)';
    return '<div style="flex:1;min-width:80px;background:#fff;border:1px solid #f1f5f9;border-radius:12px;padding:10px 10px 8px;display:flex;flex-direction:column;gap:2px">'+
      '<div style="width:28px;height:28px;border-radius:8px;background:var(--brand-bg);display:flex;align-items:center;justify-content:center;font-size:14px;margin-bottom:4px">'+icon+'</div>'+
      '<div style="font-size:14px;font-weight:800;color:var(--ink);letter-spacing:-.03em">'+val+'</div>'+
      '<div style="font-size:10px;color:var(--ink-3);font-weight:500">'+lbl+'</div>'+
      (momTxt?'<div style="font-size:10px;font-weight:700;color:'+mClr+';margin-top:2px">'+(momUp?'▲':'▼')+momTxt+mSfx+'</div>':'')+
    '</div>';
  }

  var momStr=b.mom!==null&&b.mom!==undefined?Math.abs(Math.round(b.mom))+'%':'';
  var momUp=b.mom>=0;

  // Outstanding KPI (current cycle only)
  var outstandingKpi='',outlookHtml='';
  if(!b.done){
    var o=cycleOutlook_(b.members||[]);
    var expTotal=o.expTotal,collectedTotal=o.collected,outstanding=o.outstanding,renewals=o.renewals,renewalAmt=o.renewalAmt,projected=o.projected;
    if(outstanding>0)outstandingKpi=kpiCard_('⏳',cur+outstanding.toLocaleString('en-IN'),'Pending','',false);
    var collectedR=Math.round(collectedTotal+o.extras);
    var rate=o.booked>0?Math.min(100,Math.round(collectedR/o.booked*100)):100;
    var rClr=rate>=90?'#16a34a':rate>=60?'#d97706':'#dc2626';
    var fmtC=function(n){return cur+Math.round(n).toLocaleString('en-IN');};
    outlookHtml=
      '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px">'+
        '<div style="flex:1;min-width:200px;background:#fff;border:1px solid #f1f5f9;border-radius:12px;padding:10px 12px">'+
          '<div style="font-size:10px;font-weight:700;color:var(--ink-3);text-transform:uppercase;letter-spacing:.06em">Projected this cycle</div>'+
          '<div style="font-size:20px;font-weight:800;color:var(--ink);letter-spacing:-.03em;margin-top:2px">'+fmtC(projected)+'</div>'+
          '<div style="font-size:10.5px;color:var(--ink-3);margin-top:3px;line-height:1.4">'+fmtC(collectedR)+' collected'+
            (outstanding>0?' + '+fmtC(outstanding)+' pending':'')+
            (renewalAmt>0?' + '+fmtC(renewalAmt)+' if '+renewals.length+' due '+(renewals.length===1?'member renews':'members renew'):'')+
          '</div>'+
        '</div>'+
        '<div style="flex:1;min-width:200px;background:#fff;border:1px solid #f1f5f9;border-radius:12px;padding:10px 12px">'+
          '<div style="display:flex;justify-content:space-between;align-items:baseline">'+
            '<div style="font-size:10px;font-weight:700;color:var(--ink-3);text-transform:uppercase;letter-spacing:.06em">Collection rate</div>'+
            '<div style="font-size:16px;font-weight:800;color:'+rClr+'">'+rate+'%</div>'+
          '</div>'+
          '<div style="height:8px;background:#f1f5f9;border-radius:99px;overflow:hidden;margin-top:8px"><div style="height:100%;width:'+rate+'%;background:'+rClr+';border-radius:99px;transition:width .35s ease"></div></div>'+
          '<div style="font-size:10.5px;color:var(--ink-3);margin-top:6px">'+fmtC(collectedR)+' received'+(outstanding>0?' · '+fmtC(outstanding)+' remaining':' · fully collected')+'</div>'+
        '</div>'+
      '</div>';
  }

  // Member list — current cycle only, unpaid first
  var mList=b.done?getMembersForCycle_(b.cyclestart,b.cycleend):b.members||[];
  mList=mList.slice().sort(function(a,b2){
    var at=(parseFloat(a.totalpaid||0)||0)+(parseFloat(a.discount||0)||0);
    var bt=(parseFloat(b2.totalpaid||0)||0)+(parseFloat(b2.discount||0)||0);
    return at-bt; // 0 (unpaid) first
  });
  var avColors=['#6366f1','#0d9488','#d97706','#3b82f6','#dc2626','#7c3aed','#16a34a'];
  var memberListHtml=mList.length
    ?'<div style="margin-top:14px">'+
        '<div class="nc-section-head"><h3>New This Cycle</h3><span class="nc-seat-chip">'+mList.length+' '+(mList.length===1?'member':'members')+'</span></div>'+
        '<div class="nc-list nc-cycle-list">'+mList.map(function(m,i){return newCycleRow_(m,i,cur);}).join('')+'</div></div>'
    :'';

  el.innerHTML=
    '<div style="border-top:1px solid #f1f5f9;padding-top:12px">'+
      '<div class="rev-cycle-toolbar"><div><span class="rev-cycle-kicker">Revenue details</span>'+
        '<div class="rev-cycle-heading"><strong>'+E(revCycleMonth_(b))+' revenue</strong>'+statusBadge+'</div>'+
        '<div class="rev-cycle-dates">'+E(b.label)+'</div></div>'+revenueExportControls_(!b.done)+'</div>'+
      outlookHtml+
      '<div style="display:flex;gap:8px;flex-wrap:wrap">'+
        (b.done
          ?kpiCard_('💰',cur+(Math.round(b.revenue)||0).toLocaleString('en-IN'),'Cash Paid',momStr,momUp)
          :kpiCard_('📊',cur+(Math.round(b.val)||0).toLocaleString('en-IN'),'Booked',momStr,momUp)+
           kpiCard_('💰',cur+(Math.round(b.revenue)||0).toLocaleString('en-IN'),'Received'))+
        (b.discount?kpiCard_('🏷',cur+(Math.round(b.discount)||0).toLocaleString('en-IN'),'Discount','',true):'')+
        (b.done?kpiCard_('📊',cur+(Math.round(b.val)||0).toLocaleString('en-IN'),'Total Settled'):'')+
        kpiCard_('👥',String(b.count||0),'Total Members')+
        outstandingKpi+
      '</div>'+
      memberListHtml+
    '</div>';
}

function kpi_(val,lbl,clr){
  return '<div style="flex:1;min-width:70px;background:#fff;border:1px solid #f1f5f9;border-radius:9px;padding:8px 10px;text-align:center">'+
    '<div style="font-size:13px;font-weight:800;color:'+clr+';letter-spacing:-.03em">'+val+'</div>'+
    '<div style="font-size:10px;color:var(--ink-3);font-weight:500;margin-top:1px">'+lbl+'</div>'+
  '</div>';
}

function getMembersForCycle_(cycleStartStr,cycleEndStr){
  if(!cycleStartStr||!cycleEndStr)return[];
  var s=new Date(cycleStartStr),e=new Date(cycleEndStr);
  if(isNaN(s)||isNaN(e))return[];
  e.setHours(23,59,59,999);
  return members.filter(function(m){
    var d=parseMD_(m.startdate);
    return d&&d>=s&&d<=e;
  });
}
function parseMD_(str){
  if(!str)return null;
  var g=str.match(/^Date\((\d+),(\d+),(\d+)\)$/);
  var d=g?new Date(+g[1],+g[2],+g[3]):new Date(str.replace(/\//g,'-'));
  return isNaN(d.getTime())?null:d;
}
function fmtMD_(d){var mo=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];return d.getDate()+' '+mo[d.getMonth()];}
function hasLibPass(m){return (m.notes||'').indexOf('[Library Pass opted]')>=0;}
function libPassBadge(){return '<span class="lib-pass-badge">🎫 Pass</span>';}
function cycleBooked_(mems){
  var r={paid:0,disc:0,pending:0,booked:0,count:mems.length};
  mems.forEach(function(m){
    var pi=payInfo(m);
    r.paid+=pi.paid;r.disc+=pi.disc;r.pending+=pi.due;
    r.booked+=pi.settled+pi.due;
  });
  return r;
}
function cycleEnrolled_(cyc){
  return holdingMembers().filter(function(m){var d=parseMD_(m.startdate);return d&&d>=cyc.start&&d<=cyc.end;});
}
function payInfo(m){
  var paid=parseFloat(m.totalpaid||0)||0;
  var disc=parseFloat(m.discount||0)||0;
  var settled=paid+disc;
  var price=planPrice_(m.plan,(m.shift||'').toUpperCase());
  return{paid:paid,disc:disc,settled:settled,price:price,due:price>0?Math.max(0,price-settled):0,isDue:price>0&&settled<price};
}
function planPrice_(name,shiftKey){
  var sk=shiftKey?String(shiftKey).toUpperCase():'';
  var p;
  if(sk){p=plans.filter(function(pl){if((pl.name||pl.plan||'')!==name)return false;var ps=String(pl.shift||'').trim();if(!ps)return false;return ps.toUpperCase().split(/[|,\s]+/).indexOf(sk)>=0;})[0];}
  if(!p)p=plans.filter(function(pl){return (pl.name||pl.plan||'')===name})[0];
  return p?parseFloat(String(p.price||'0').replace(/[^\d.]/g,''))||0:0;
}

function _bStat_(val,lbl,ic,bg){
  return '<div style="background:'+bg+';border-radius:9px;padding:10px 8px;text-align:center">'+
    '<div style="font-size:11px;margin-bottom:3px">'+ic+'</div>'+
    '<div style="font-size:17px;font-weight:900;color:#fff;letter-spacing:-.03em;line-height:1">'+val+'</div>'+
    '<div style="font-size:9.5px;color:rgba(255,255,255,.5);margin-top:3px;font-weight:500">'+lbl+'</div>'+
  '</div>';
}
function renderMorningBrief(){
  var el=$('morningBrief');if(!el)return;
  var h=new Date().getHours();
  var sessKey='brief_'+todayISO();
  try{if(sessionStorage.getItem(sessKey)==='done'){el.innerHTML='';return;}}catch(e){}

  var cur=cfg('currency','₹');
  var act=activeMembers(),pend=pendingMembers();
  var todayStr=todayISO();

  // Pending approvals
  var pendN=pend.length;
  // Today's payments
  var todayPaid=act.filter(function(m){return (m.paymentdate||m.paymentDate||'').slice(0,10)===todayStr;});
  var todayColl=todayPaid.reduce(function(s,m){return s+(parseFloat(m.totalpaid||0)||0)+(parseFloat(m.discount||0)||0);},0);
  // Expiring tomorrow / today
  var expSoon=act.filter(function(m){var d=daysToExpiry(m);return d!=null&&d>=0&&d<=1;});
  // New this week
  var weekAgo_=new Date(new Date().getTime()-7*864e5);
  var newThisWeek=act.filter(function(m){var d=parseMD_(m.startdate);return d&&d>=weekAgo_;}).length;
  // Fee due
  var feeDue=act.filter(function(m){return payInfo(m).isDue;}).length;

  // Build greeting
  var greet=h<12?'Good morning ☀️':h<17?'Good afternoon 🌤':h<21?'Good evening 🌙':'Late night 🌑';
  var shop=cfg('shopname','');

  // ── Always-visible stats row ──
  var totalSeats=totalSeats_();
  var openSeatIds = new Set(allSeatIds_().map(function(seat){return seat.toUpperCase();}));
  var occupied = new Set(holdingMembers().map(function(m){return String(m.seat||'').trim().toUpperCase();}).filter(function(seat){return openSeatIds.has(seat);}));
  var occPct=totalSeats?Math.round(occupied.size/totalSeats*100):0;
  var paidCount=act.filter(function(m){return (parseFloat(m.totalpaid||0)||0)+(parseFloat(m.discount||0)||0)>0;}).length;
  var paidPct=act.length?Math.round(paidCount/act.length*100):0;

  var statsHtml=
    '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:14px">'+
      _bStat_(act.length,'Active','👥','rgba(255,255,255,.12)')+
      _bStat_(occPct+'%','Occupied','🪑','rgba(255,255,255,.12)')+
      _bStat_(todayColl>0?cur+Math.round(todayColl/1000)+'k':'—','Today','💰','rgba(255,255,255,.12)')+
    '</div>';

  // ── Attention flags (only non-zero) ──
  var flags=[];
  if(pendN) flags.push({ic:'⏳',txt:pendN+' pending',clr:'#fbbf24',fn:"goTab('Active');scrollToPending()"});
  if(expSoon.length) flags.push({ic:'⏰',txt:expSoon.length+' expiring '+(expSoon.some(function(m){return daysToExpiry(m)===0})?'today':'tomorrow'),clr:'#f87171',fn:"goTab('Active');setFilter('expiring')"});
  if(feeDue>0) flags.push({ic:'💳',txt:feeDue+' fee due',clr:'#fb923c',fn:"goTab('Active')"});
  if(newThisWeek>0) flags.push({ic:'🆕',txt:newThisWeek+' enrolled this week',clr:'#34d399',fn:''});

  var flagsHtml=flags.length
    ?'<div style="display:flex;flex-wrap:wrap;gap:6px">'+
      flags.map(function(f){
        return '<div onclick="'+(f.fn?'dismissBrief_();'+f.fn:'')+'" style="display:inline-flex;align-items:center;gap:5px;padding:6px 12px;background:rgba(255,255,255,.12);border-radius:8px;cursor:'+(f.fn?'pointer':'default')+'">'  +
          '<span style="font-size:13px">'+f.ic+'</span>'+
          '<span style="font-size:12px;font-weight:700;color:'+f.clr+'">'+f.txt+'</span>'+
          (f.fn?'<span style="font-size:10px;color:rgba(255,255,255,.4)">›</span>':'')+
        '</div>';
      }).join('')+
    '</div>'
    :'<div style="font-size:12px;color:rgba(255,255,255,.5);font-weight:500">✅ No urgent items — all good!</div>';

  el.innerHTML=
    '<div style="background:linear-gradient(135deg,var(--brand-dk) 0%,#134e4a 100%);border-radius:16px;padding:16px 18px;margin-bottom:12px;position:relative;overflow:hidden">'+
      '<div style="position:absolute;right:-20px;top:-20px;width:100px;height:100px;border-radius:50%;background:rgba(255,255,255,.05)"></div>'+
      '<button onclick="dismissBrief_()" style="position:absolute;top:10px;right:10px;z-index:10;appearance:none;border:none;background:rgba(255,255,255,.15);color:rgba(255,255,255,.8);border-radius:6px;width:26px;height:26px;cursor:pointer;font-size:14px;font-weight:700;line-height:26px;text-align:center;padding:0">✕</button>'+
      '<div style="position:relative">'+
        '<div style="font-size:11.5px;color:rgba(255,255,255,.55);font-weight:500;margin-bottom:10px">'+greet+(shop?' · '+shop:'')+' </div>'+
        statsHtml+
        '<div style="height:1px;background:rgba(255,255,255,.1);margin-bottom:12px"></div>'+
        flagsHtml+
      '</div>'+
    '</div>';
}
function dismissBrief_(){
  var el=$('morningBrief');if(el)el.innerHTML='';
  try{sessionStorage.setItem('brief_'+todayISO(),'done');}catch(e){}
}

var _rpPeriod='cycle';
function setReportPeriod_(p){
  var restore=document.activeElement?.hasAttribute('data-report-period');
  _rpPeriod=p;renderAnalytics();
  if(restore)$('pgAnalytics').querySelector('[aria-pressed="true"][data-report-period]')?.focus({preventScroll:true});
}
function reportPayments_(){
  var cyc=billingCycle_();
  var t0=new Date();t0.setHours(0,0,0,0);
  var t1=new Date(t0.getTime()+864e5-1);
  var s,e,lbl;
  if(_rpPeriod==='today'){s=t0;e=t1;lbl='Today';}
  else if(_rpPeriod==='week'){s=new Date(t0.getTime()-6*864e5);e=t1;lbl='Last 7 days';}
  else{s=cyc.start;e=cyc.end;lbl=fmtMD_(cyc.start)+' – '+fmtMD_(cyc.end);}
  var list=holdingMembers().filter(function(m){var d=cashDate_(m);return d&&d>=s&&d<=e&&payInfo(m).settled>0;})
    .sort(function(a,b){return cashDate_(b)-cashDate_(a);});
  return{list:list,label:lbl,start:s,end:e};
}
function downloadPaymentsCsv_(){
  var r=reportPayments_();
  var rows=[['Name','Phone','Seat','Shift','Plan','Payment Date','Cash Paid','Discount','Total Settled','Balance Due','Current floor']];
  r.list.forEach(function(m){
    var pi=payInfo(m),d=cashDate_(m);
    rows.push([m.name,m.phone,m.seat,m.shift,m.plan,d?d.getFullYear()+'-'+('0'+(d.getMonth()+1)).slice(-2)+'-'+('0'+d.getDate()).slice(-2):'',pi.paid,pi.disc,pi.settled,pi.due,floorNameForSeat_(m.seat)]);
  });
  downloadCsv_(rows,'payments-'+_rpPeriod+'-'+todayISO()+'.csv');
}
function downloadCsv_(rows,filename){
  function quote(value){
    var text=String(value==null?'':value);
    if(typeof value==='string'&&/^[\s]*[=+@-]/.test(text))text="'"+text;
    return '"'+text.replace(/"/g,'""')+'"';
  }
  var csv=rows.map(function(row){return row.map(quote).join(',');}).join('\r\n');
  downloadReportFile_(new Blob(['﻿'+csv],{type:'text/csv;charset=utf-8'}),filename);
}

function downloadReportWorkbook_(xlsx,workbook,filename){
  var bytes=reportWorkbookBytes_(xlsx,workbook);
  downloadReportFile_(new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),filename);
}

function downloadReportFile_(blob,filename){
  var a=document.createElement('a');
  a.href=URL.createObjectURL(blob);
  a.download=filename;
  document.body.appendChild(a);a.click();document.body.removeChild(a);
  setTimeout(function(){URL.revokeObjectURL(a.href)},1000);
}

function downloadReportRevenue_(allMonths,excel){
  var cycle=currentRevenueBar_();
  if(excel)downloadRevenueExcel_(allMonths,cycle);
  else if(allMonths)downloadAllRevenuePdf_();
  else openRevenuePdf_([revenueReportEntry_(cycle)],false);
}

function setReportDownloadsExpanded_(expanded){
  var toggle=$('reportDownloadsToggle');
  toggle.setAttribute('aria-expanded',String(expanded));
  $('reportDownloadsContent').hidden=!expanded;
}

function updateReportExportSummary_(){
  var summary=$('reportExportSummary');
  if(!summary)return;
  var options=getRevenueExportOptions_();
  summary.textContent=(options.classification||'No confidentiality label')+' · '+(options.includeMembers?'Includes member payment details':'Summary only');
}

function updateReportHistoryControls_(){
  var status=$('reportHistoryStatus');
  if(!status)return;
  var ready=_revHistLoaded&&!_revHistFailed;
  $('reportDownloadsContent').querySelectorAll('[data-requires-history]').forEach(function(button){button.disabled=!ready;});
  status.textContent=ready?'':_revHistLoaded?'Revenue history is unavailable.':'Loading revenue history…';
  $('reportHistoryRetry').hidden=!_revHistLoaded||!_revHistFailed;
}

function retryReportHistory_(){
  $('reportAllMonthsTitle').focus({preventScroll:true});
  retryRevenueHistory_();
}

function reportDownloadsHtml_(period){
  function card(icon,title,description,actions,history){
    var heading=history&&standardSeatLayout?' id="reportAllMonthsTitle" tabindex="-1"':'';
    return '<article class="report-download-card"><span class="report-download-icon">'+ico_(icon,18)+'</span><div class="report-download-copy"><h3'+heading+'>'+title+'</h3><p>'+description+'</p></div><div class="report-download-actions">'+actions+'</div>'+
      (history&&standardSeatLayout?'<div class="report-history-feedback"><span id="reportHistoryStatus" role="status"></span><button type="button" id="reportHistoryRetry" class="report-text-button" onclick="retryReportHistory_()" hidden>Retry history</button></div>':'')+'</article>';
  }
  function button(label,action,scope,history){
    return '<button type="button" class="rev-export-btn" aria-label="Download '+scope+' '+label+'" onclick="'+action+'"'+(standardSeatLayout&&history?' data-requires-history':'')+'>'+label+'</button>';
  }
  var revenue=card('cash','Current cycle revenue','Amounts received, pending balances, projections and member payments.',
      button('PDF','downloadReportRevenue_(false,false)','current cycle revenue')+button('Excel','downloadReportRevenue_(false,true)','current cycle revenue'))+
    card('calendar','All months revenue','Compare completed cycles with the current cycle.',
      button('PDF','downloadReportRevenue_(true,false)','all months revenue',true)+button('Excel','downloadReportRevenue_(true,true)','all months revenue',true)+
      (standardSeatLayout?button('CSV','downloadRevenueComparisonCsv_()','cycle comparison',true):''),true);
  var operations=card('list','Payment register',E(period)+' &middot; Cash, discounts and balances.',
      button('CSV','downloadPaymentsCsv_()','payment register')+button('Excel','downloadOperationsReport_(false)','payment register'))+
    card('users','Library operations','Dues, renewals, members, occupancy and plan performance.',
      button('Excel','downloadOperationsReport_(true)','library operations'));
  if(!standardSeatLayout)return '<section class="report-downloads" aria-label="Report downloads">'+revenue+operations+'</section>';
  return '<section class="rv-card report-download-panel" aria-labelledby="reportDownloadsToggle"><header class="report-download-header">'+
    '<h3><button type="button" id="reportDownloadsToggle" class="report-download-toggle" aria-expanded="false" aria-controls="reportDownloadsContent" onclick="setReportDownloadsExpanded_(this.getAttribute(\'aria-expanded\')!==\'true\')">'+
    '<span class="rv-operation-icon">'+ico_('download',17)+'</span>Download reports'+ico_('chevron-down',16)+'</button></h3>'+
    '<button type="button" class="report-text-button report-settings-button" aria-haspopup="dialog" onclick="showRevenueExportOptions_()">Export settings</button></header>'+
    '<div id="reportDownloadsContent" hidden><p class="report-export-scope"><strong>Revenue PDF and Excel</strong><span id="reportExportSummary"></span></p>'+
    '<div class="report-downloads">'+revenue+operations+'</div></div></section>';
}

function operationsReportSheets_(includeOperations){
  var period=reportPayments_();
  var currency=cfg('currency','INR');
  function date(value){return value?revenueReportDate_(value):'';}
  function paymentRow(m){
    var p=payInfo(m);
    return [m.name||'',String(m.phone||''),m.seat||'',m.shift||'',m.plan||'',date(cashDate_(m)),p.paid,p.disc,p.settled,p.due,currency,floorNameForSeat_(m.seat),reportFloorNo_(m.seat)];
  }
  var paymentHeaders=['Member','Phone','Seat','Shift','Plan','Payment date','Received','Discount','Settled','Balance due','Currency','Current floor','Floor No.'];
  var payments=[paymentHeaders].concat(period.list.map(paymentRow));
  var sheets=[['Payments',payments]];
  if(!includeOperations)return sheets;
  var active=activeMembers();
  var holding=holdingMembers();
  var dues=[paymentHeaders.slice()].concat(
    active.filter(function(m){return payInfo(m).isDue;}).map(paymentRow).sort(function(a,b){return b[9]-a[9];}));
  var renewals=[['Member','Seat','Plan','Shift','Expires','Days left','Status','Estimated renewal fee','Currency','Current floor','Floor No.']];
  active.map(function(m){return {member:m,days:daysToExpiry(m)};}).filter(function(row){return row.days!=null&&row.days<=7;})
    .sort(function(a,b){return a.days-b.days;}).forEach(function(row){
      var m=row.member,days=row.days;
      renewals.push([m.name||'',m.seat||'',m.plan||'',m.shift||'',date(parseMD_(m.expirydate)),days,days<0?'Expired':'Expiring within 7 days',planPrice_(m.plan,(m.shift||'').toUpperCase()),currency,floorNameForSeat_(m.seat),reportFloorNo_(m.seat)]);
    });
  var roster=[['Member','Seat','Shift','Plan','Membership status','Starts','Expires','Fee status','Current floor','Floor No.']].concat(holding.map(function(m){
    var p=payInfo(m);
    return [m.name||'',m.seat||'',m.shift||'',m.plan||'',m.status||'',date(parseMD_(m.startdate)),date(parseMD_(m.expirydate)),p.settled===0?'Unpaid':p.isDue?'Partial':'Paid',floorNameForSeat_(m.seat),reportFloorNo_(m.seat)];
  }));
  var occupied=new Set(holding.map(function(m){return String(m.seat||'').trim().toUpperCase();}).filter(Boolean));
  var floorList=floorList_();
  var floors=[['Floor','Status','Configured seats','Bookable floor capacity','Occupied','Unoccupied on open floors','Floor No.']].concat(floorList.map(function(f){
    var count=0;
    for(var i=1;i<=f.count;i++)if(occupied.has(floorSeatId_(f,i).toUpperCase()))count++;
    return [f.name,f.locked?'Locked':'Open',f.count,f.locked?0:f.count,count,f.locked?0:f.count-count,f.n];
  }));
  var shifts=[['Shift','Active members','Open floor capacity','Floor','Pending members','Floor No.']];
  var shiftCount=Math.min(4,Math.max(1,parseInt(cfg('shiftcount','2'),10)||2));
  function shiftRow(key,label){
    var assigned=holding.filter(function(m){return String(m.seat||'').trim()&&(m.shift||'').trim().toUpperCase()===key;});
    floorList.forEach(function(f){
      var onFloor=assigned.filter(function(m){return floorOfSeat_(m.seat)===f.n;});
      var activeCount=onFloor.filter(function(m){return (m.status||'').trim().toLowerCase()==='active';}).length;
      shifts.push([label,activeCount,f.locked?0:f.count,f.name,onFloor.length-activeCount,f.n]);
    });
  }
  if(isYes('enableshifts','yes'))for(var i=1;i<=shiftCount;i++)shiftRow('S'+i,cfg('shift'+i+'label','Shift '+i));
  if(isYes('enablefullday'))shiftRow('FULL',cfg('fulldaylabel','Full Day'));
  var plans=new Map();
  period.list.forEach(function(m){
    var name=m.plan||'Unknown',p=payInfo(m);
    var totals=plans.get(name)||[name,0,0,0,0,currency];
    totals[1]++;totals[2]+=p.paid;totals[3]+=p.disc;totals[4]+=p.settled;plans.set(name,totals);
  });
  var planRows=[['Plan','Payments','Received','Discounts','Settled','Currency']].concat(Array.from(plans.values()).sort(function(a,b){return b[4]-a[4];}));
  var summary=[['Library Operations Report'],['Library',cfg('shopname','Library')],['Generated',todayISO()],['Payment and plan period',period.label],
    ['Active members',active.length],['Pending members',pendingMembers().length],['Open floor capacity',totalSeats_()],
    ['Payments in period',period.list.length],['Members with dues',dues.length-1],
    ['Outstanding balance',dues.slice(1).reduce(function(total,row){return total+row[9];},0)],['Currency',currency],
    ['Renewal scope','Expired active members and active members expiring within 7 days'],
    ['Occupancy scope','Active and pending seat assignments. Locked floors contribute zero open capacity.'],
    ['Seat and floor scope','Current assignments at the time of export. The Floor_Migrations tab in the source spreadsheet records floor moves.']];
  return [['Overview',summary],['Payments',payments],['Outstanding dues',dues],['Renewals',renewals],['Member roster',roster],['Floor occupancy',floors],['Shift utilization',shifts],['Plan performance',planRows]];
}

async function downloadOperationsReport_(includeOperations){
  var sheets=operationsReportSheets_(includeOperations);
  var filename='storepro-'+(includeOperations?'operations':'payments')+'-'+_rpPeriod+'-'+todayISO()+'.xlsx';
  try{
    var xlsx=await loadRevenueExcelLibrary_();
    var workbook=xlsx.utils.book_new();
    sheets.forEach(function(entry){
      var rows=entry[1],sheet=xlsx.utils.aoa_to_sheet(rows);
      sheet['!cols']=rows[0].map(function(header,i){
        return {wch:Math.min(48,rows.reduce(function(width,row){return Math.max(width,String(row[i]==null?'':row[i]).length+2);},12))};
      });
      if(entry[0]==='Overview'){
        sheet['!merges']=[xlsx.utils.decode_range('A1:B1')];
        sheet['!cols'][1]={wch:62};
      }else sheet['!autofilter']={ref:sheet['!ref']};
      xlsx.utils.book_append_sheet(workbook,sheet,entry[0]);
    });
    downloadReportWorkbook_(xlsx,workbook,filename);
  }catch(error){toast('Could not download the Excel file. Please try again.','err');}
}
function filterReportMembers_(input){
  var list=$(input.getAttribute('aria-controls'));
  var terms=input.value.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
  var visible=0;
  Array.from(list.children).forEach(function(row){
    row.hidden=!terms.every(function(term){return row.dataset.memberSearch.includes(term);});
    if(!row.hidden)visible++;
  });
  list.scrollTop=0;
  list.hidden=visible===0;
  $(list.id+'Empty').hidden=visible!==0;
  $(list.id+'Count').textContent=visible===list.children.length?visible+' '+(visible===1?'record':'records'):
    visible+' of '+list.children.length+' records';
  if(visible>5)list.tabIndex=0;
  else list.removeAttribute('tabindex');
}

function standardReportsHtml_(report){
  function money(value){return revenueReportMoney_(Math.round(value),report.currency);}
  function card(id,title,icon,body,subtitle){
    return '<section class="rv-card" aria-labelledby="'+id+'"><header class="report-section-heading">'+
      '<span class="rv-operation-icon">'+ico_(icon,17)+'</span><div><h3 id="'+id+'">'+title+'</h3>'+
      (subtitle?'<p>'+E(subtitle)+'</p>':'')+'</div></header>'+body+'</section>';
  }
  function figures(metrics){
    return '<dl class="rv-figures report-figures">'+metrics.map(function(metric){
      return '<div data-tone="'+(metric[2]||'')+'"><dt>'+metric[0]+'</dt><dd>'+metric[1]+'</dd></div>';
    }).join('')+'</dl>';
  }
  function list(rows,label,empty,focusable){
    return rows?'<ul class="report-list report-scroll" aria-label="'+label+'"'+(focusable?' tabindex="0"':'')+'>'+rows+'</ul>':
      '<p class="report-empty">'+empty+'</p>';
  }
  function searchableList(id,rows,label,count,empty){
    if(!rows)return '<p class="report-empty">'+empty+'</p>';
    return '<div class="report-list-toolbar"><label class="report-member-search">'+ico_('search',16)+
      '<input type="search" id="'+id+'Search" aria-label="Search '+label.toLowerCase()+' by member or seat" placeholder="Search member or seat" aria-controls="'+id+'" oninput="filterReportMembers_(this)"></label>'+
      '<span id="'+id+'Count" class="report-list-count" role="status">'+count+' '+(count===1?'record':'records')+'</span></div>'+
      '<ul id="'+id+'" class="report-list report-scroll" aria-label="'+label+'"'+(count>5?' tabindex="0"':'')+'>'+rows+'</ul>'+
      '<p id="'+id+'Empty" class="report-empty" hidden>No matching members.</p>';
  }
  function memberRow(member,details,amount,note,tone){
    return '<li data-member-search="'+E([member.name,member.seat].filter(Boolean).join(' ').toLocaleLowerCase())+'">'+
      '<button type="button" class="report-row report-member" data-summary-member="'+E(member.memberid||'')+'">'+
      '<span class="report-row-copy"><strong>'+E(member.name||'Member')+'</strong><small>'+E(details)+'</small></span>'+
      '<span class="report-row-amount" data-tone="'+tone+'"><strong>'+money(amount)+'</strong>'+(note?'<small>'+note+'</small>':'')+'</span>'+
      '<span class="report-row-arrow">'+ico_('arrow-right',15)+'</span></button></li>';
  }
  var payments=report.period.list.map(function(member){
    var payment=payInfo(member),date=cashDate_(member);
    var details=[reportSeatLabel_(member.seat),member.plan,date?revenueReportDate_(date):''].filter(Boolean).join(' · ');
    return memberRow(member,details,payment.paid,payment.disc?money(payment.disc)+' discount':'','positive');
  }).join('');
  var dues=report.dues.map(function(row){
    var member=row.m,payment=row.pi;
    return memberRow(member,[reportSeatLabel_(member.seat),member.plan].filter(Boolean).join(' · '),payment.due,'of '+money(payment.price),'overdue');
  }).join('');
  var shifts=report.shifts.map(function(shift){
    return '<li class="report-row report-meter-row"><div><strong>'+E(shift.lbl)+'</strong><small>'+shift.cnt+' / '+report.capacity+' seats</small></div>'+
      (report.capacity?'<progress class="rv-meter" value="'+shift.cnt+'" max="'+report.capacity+'" aria-label="'+E(shift.lbl+' utilization')+'"></progress>':'')+'</li>';
  }).join('');
  var plans=report.plans.map(function(plan){
    return '<li class="report-row report-meter-row"><div><strong>'+E(plan.name)+'</strong><small>'+plan.count+' '+(plan.count===1?'payment':'payments')+'</small></div>'+
      '<div class="report-row-amount" data-tone="positive"><strong>'+money(plan.revenue)+'</strong></div></li>';
  }).join('');
  var start=revenueReportDate_(report.period.start),end=revenueReportDate_(report.period.end);
  var sameYear=report.period.start.getFullYear()===report.period.end.getFullYear();
  var range=start===end?start:(sameYear?fmtMD_(report.period.start):start)+' – '+end;
  var asOf='As of today';
  var periodSwitcher='<div class="report-period-control"><div class="rv-modes" role="group" aria-label="Payment and plan report period">'+
    [['today','Today'],['week','Last 7 days'],['cycle','This cycle']].map(function(period){
      return '<button type="button" data-report-period="'+period[0]+'" aria-pressed="'+(_rpPeriod===period[0])+'" onclick="setReportPeriod_(\''+period[0]+'\')">'+period[1]+'</button>';
    }).join('')+'</div></div>';
  var size=report.period.list.length;
  var feeStatus=figures([['Fully paid',report.fullyPaid,'positive'],['Partial',report.partial,'attention'],['Unpaid',report.unpaid,'overdue']]);
  if(report.active){
    feeStatus+='<div class="report-fee-bar" aria-hidden="true">'+[[report.fullyPaid,'positive'],[report.partial,'attention'],[report.unpaid,'overdue']].map(function(part){
      return '<span data-tone="'+part[1]+'" style="flex-grow:'+part[0]+'"></span>';
    }).join('')+'</div>';
  }
  return '<div class="report-page report-workspace">'+
    '<section class="rv-card report-overview" aria-labelledby="reportsTitle"><header class="rv-heading"><div><h2 id="reportsTitle">Reports</h2>'+
      '<div class="report-period-caption">'+ico_('calendar',15)+'<span>Payment and plan period <strong>'+E(range)+'</strong></span></div></div>'+periodSwitcher+'</header>'+
      figures([['Cash received',money(report.cash),'positive'],['Payments',size],['Average per payment',money(report.average)],['Discounts given',money(report.discounts)]])+'</section>'+
    reportDownloadsHtml_(report.period.label)+
    '<div class="report-card-grid">'+
      card('reportPaymentsHeading','Recent payments','list',searchableList('reportPaymentsList',payments,'Recent payments',size,'No payments recorded in this period.'),range)+
      card('reportDuesHeading','Outstanding dues','hourglass',figures([['Total outstanding',money(report.dueTotal),'overdue'],['Members with dues',report.dues.length]])+
        searchableList('reportDuesList',dues,'Members with outstanding dues',report.dues.length,'No outstanding dues.'),asOf)+
      card('reportRenewalsHeading','Renewals and activity','calendar',figures([['Expiring in 7 days',report.soon,'attention'],['Estimated renewal value',money(report.soonAmount)],['New in the last 7 days',report.newThisWeek],['Expired in the last 7 days',report.expiredThisWeek]]),'Rolling 7-day activity')+
      card('reportFeeHeading','Fee status','cash',feeStatus,asOf+' · '+report.active+' active '+(report.active===1?'member':'members'))+
      card('reportShiftHeading','Seat utilization by shift','seat','<ul class="report-list">'+shifts+'</ul>',asOf)+
      card('reportPlanHeading','Plan performance','columns',list(plans,'Plans by settled amount','No payment data in this period.',report.plans.length>5),range+' · Ranked by settled amount')+
    '</div></div>';
}

function renderAnalytics(){
  var el=$('pgAnalytics');if(!el)return;
  var cur=cfg('currency','₹');
  var act=activeMembers();
  var cap=totalSeats_();
  var now=new Date();
  var t0=new Date();t0.setHours(0,0,0,0);
  var fmtC=function(n){return cur+Math.round(n).toLocaleString('en-IN');};

  // ── Collection for selected period ──
  var rp=reportPayments_();
  var payM=rp.list;
  var cash=payM.reduce(function(s,m){return s+payInfo(m).paid;},0);
  var disc=payM.reduce(function(s,m){return s+payInfo(m).disc;},0);
  var avgPay=payM.length?cash/payM.length:0;

  // ── Dues ──
  var dueList=act.map(function(m){return{m:m,pi:payInfo(m)};}).filter(function(x){return x.pi.isDue;})
    .sort(function(a,b){return b.pi.due-a.pi.due;});
  var dueTotal=dueList.reduce(function(s,x){return s+x.pi.due;},0);

  // ── Upcoming renewals (next 7 days) ──
  var in7=new Date(t0.getTime()+7*864e5);
  var soon=act.filter(function(m){var d=parseMD_(m.expirydate);return d&&d>=t0&&d<=in7;});
  var soonAmt=soon.reduce(function(s,m){return s+planPrice_(m.plan,(m.shift||'').toUpperCase());},0);

  // ── This week ──
  var weekAgo=new Date(now.getTime()-7*864e5);
  var newThisWeek=act.filter(function(m){var d=parseMD_(m.startdate);return d&&d>=weekAgo;}).length;
  var expiredThisWeek=act.filter(function(m){var d=daysToExpiry(m);return d!=null&&d<0&&d>=-7;}).length;

  // ── Fee status breakdown ──
  var totalAct=act.length;
  var fullyPaid=act.filter(function(m){var pi=payInfo(m);return pi.price>0?pi.settled>=pi.price:pi.settled>0;}).length;
  var unpaidCount=act.filter(function(m){return payInfo(m).settled===0;}).length;
  var partialCount=Math.max(0,totalAct-fullyPaid-unpaidCount);

  // ── Shift utilization ──
  var sfN=Math.min(4,Math.max(1,parseInt(cfg('shiftcount','2'),10)||2));
  var sfUtil=[];
  for(var si=1;si<=sfN;si++){
    var k='S'+si;
    var cnt=act.filter(function(m){return (m.shift||'').toUpperCase()===k;}).length;
    sfUtil.push({key:k,lbl:cfg('shift'+si+'label','Shift '+si),cnt:cnt,pct:Math.round(cnt/cap*100)});
  }
  if(isYes('enablefullday')){
    var fdCnt=act.filter(function(m){return (m.shift||'').toUpperCase()==='FULL';}).length;
    sfUtil.push({key:'FULL',lbl:cfg('fulldaylabel','Full Day'),cnt:fdCnt,pct:Math.round(fdCnt/cap*100)});
  }
  var sfColors={'S1':'#d97706','S2':'#3b82f6','S3':'#7c3aed','S4':'#ec4899','FULL':'#16a34a'};

  // ── Top plans by revenue (selected period) ──
  var planRev=new Map();
  payM.forEach(function(m){
    var name=m.plan||'Unknown';
    var plan=planRev.get(name)||{name:name,revenue:0,count:0};
    plan.revenue+=payInfo(m).settled;
    plan.count++;
    planRev.set(name,plan);
  });
  var rankedPlans=Array.from(planRev.values()).sort(function(a,b){return b.revenue-a.revenue;});
  if(standardSeatLayout){
    var downloadToggle=$('reportDownloadsToggle');
    var expanded=downloadToggle?downloadToggle.getAttribute('aria-expanded')==='true':window.matchMedia('(min-width: 731px)').matches;
    var searchFields=['reportPaymentsListSearch','reportDuesListSearch'];
    var queries=searchFields.map(function(id){return $(id)?.value||'';});
    el.innerHTML=standardReportsHtml_({currency:cur,period:rp,cash:cash,discounts:disc,average:avgPay,
      dues:dueList,dueTotal:dueTotal,soon:soon.length,soonAmount:soonAmt,newThisWeek:newThisWeek,expiredThisWeek:expiredThisWeek,
      active:totalAct,fullyPaid:fullyPaid,partial:partialCount,unpaid:unpaidCount,shifts:sfUtil,capacity:cap,plans:rankedPlans});
    setReportDownloadsExpanded_(expanded);
    updateReportExportSummary_();
    searchFields.forEach(function(id,index){
      var input=$(id);
      if(input&&queries[index]){input.value=queries[index];filterReportMembers_(input);}
    });
    updateReportHistoryControls_();
    if(!_revHistLoaded)loadRevHistory_();
    return;
  }
  var topPlans=rankedPlans.slice(0,5);
  var maxPlanRev=topPlans.length?topPlans[0].revenue:1;
  var totalPlanRev=topPlans.reduce(function(s,p){return s+p.revenue;},0)||1;

  function aCard_(title,icon,content,right){
    return '<div style="background:var(--card);border-radius:14px;padding:16px;margin-bottom:12px;border:1px solid var(--line-dk);box-shadow:0 1px 4px rgba(0,0,0,.05)">'+
      '<div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.07em;color:var(--ink-3);margin-bottom:12px;display:flex;align-items:center;gap:6px"><span style="font-size:14px">'+icon+'</span><span style="flex:1">'+title+'</span>'+(right||'')+'</div>'+
      content+'</div>';
  }
  function tile_(val,lbl,clr,bg){
    return '<div style="flex:1;min-width:80px;background:'+bg+';border-radius:10px;padding:12px 8px;text-align:center">'+
      '<div style="font-size:20px;font-weight:900;color:'+clr+';letter-spacing:-.04em">'+val+'</div>'+
      '<div style="font-size:10px;color:var(--ink-3);margin-top:2px;font-weight:500">'+lbl+'</div>'+
    '</div>';
  }

  // Period switcher
  var periods=[['today','Today'],['week','7 days'],['cycle','This cycle']];
  var switcher='<div role="group" aria-label="Payment and plan report period" class="report-period-switcher">'+
    periods.map(function(p){
      var on=_rpPeriod===p[0];
      return '<button type="button" data-report-period="'+p[0]+'" aria-pressed="'+on+'" onclick="setReportPeriod_(\''+p[0]+'\')" style="appearance:none;border:1.5px solid '+(on?'var(--brand)':'var(--line-dk)')+';background:'+(on?'var(--brand)':'var(--card)')+';color:'+(on?'#fff':'var(--ink-2)')+';border-radius:99px;padding:6px 14px;font:600 12px var(--F);cursor:pointer">'+p[1]+'</button>';
    }).join('')+
  '</div>';

  // Collection card
  var csvBtn=payM.length?'<button onclick="downloadPaymentsCsv_()" style="appearance:none;border:1px solid var(--line-dk);background:var(--card);color:var(--ink-2);border-radius:8px;padding:3px 9px;font:600 10px var(--f);cursor:pointer;text-transform:none;letter-spacing:0">⬇ CSV</button>':'';
  var collHtml=aCard_('Collection · '+E(rp.label),'💰',
    '<div style="display:flex;gap:8px;flex-wrap:wrap">'+
      tile_(fmtC(cash),'Cash received','#16a34a','#f0fdf4')+
      tile_(String(payM.length),'Payments','var(--ink)','var(--bg)')+
      tile_(fmtC(avgPay),'Avg per payment','var(--ink)','var(--bg)')+
      (disc>0?tile_(fmtC(disc),'Discounts given','#1d4ed8','#eff6ff'):'')+
    '</div>',csvBtn);

  // Recent payments list
  var recentRows=payM.slice(0,6).map(function(m){
    var pi=payInfo(m),d=cashDate_(m);
    return '<div onclick="openMemberSheet(\''+E(m.memberid)+'\')" style="display:flex;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid var(--line);cursor:pointer">'+
      '<div style="flex:1;min-width:0"><div style="font-size:12.5px;font-weight:700;color:var(--ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">'+E(m.name||'—')+'</div>'+
      '<div style="font-size:10.5px;color:var(--ink-3)">'+E(reportSeatLabel_(m.seat)||'—')+' · '+E(m.plan||'—')+(d?' · '+fmtMD_(d):'')+'</div></div>'+
      '<div style="text-align:right;flex-shrink:0"><div style="font-size:12.5px;font-weight:800;color:var(--ok-dk)">'+fmtC(pi.paid)+'</div>'+
      (pi.disc?'<div style="font-size:9.5px;color:#1d4ed8">-'+fmtC(pi.disc)+' disc</div>':'')+'</div>'+
    '</div>';
  }).join('');
  var recentHtml=payM.length?aCard_('Recent Payments','🧾',recentRows+(payM.length>6?'<div style="font-size:11px;color:var(--ink-3);text-align:center;padding-top:8px">+ '+(payM.length-6)+' more · download CSV for the full list</div>':'')):
    aCard_('Recent Payments','🧾','<div style="text-align:center;color:var(--ink-3);font-size:12px;padding:8px 0">No payments recorded in this period</div>');

  // Dues card
  var dueRows=dueList.slice(0,5).map(function(x){
    var m=x.m,pi=x.pi;
    return '<div onclick="openMemberSheet(\''+E(m.memberid)+'\')" style="display:flex;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid var(--line);cursor:pointer">'+
      '<div style="flex:1;min-width:0"><div style="font-size:12.5px;font-weight:700;color:var(--ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">'+E(m.name||'—')+'</div>'+
      '<div style="font-size:10.5px;color:var(--ink-3)">'+E(reportSeatLabel_(m.seat)||'—')+' · '+E(m.plan||'—')+'</div></div>'+
      '<div style="text-align:right;flex-shrink:0"><div style="font-size:12.5px;font-weight:800;color:var(--err-dk)">'+fmtC(pi.due)+'</div>'+
      '<div style="font-size:9.5px;color:var(--ink-3)">'+(pi.settled?'partial · ':'')+'of '+fmtC(pi.price)+'</div></div>'+
    '</div>';
  }).join('');
  var duesHtml=aCard_('Outstanding Dues','⏳',
    dueList.length
      ?'<div style="display:flex;gap:8px;margin-bottom:6px">'+tile_(fmtC(dueTotal),'Total outstanding','var(--err-dk)','var(--err-bg)')+tile_(String(dueList.length),'Members owing','var(--ink)','var(--bg)')+'</div>'+dueRows+(dueList.length>5?'<div style="font-size:11px;color:var(--brand);text-align:center;padding-top:8px;cursor:pointer;font-weight:600" onclick="goTab(\'Active\')">View all '+dueList.length+' →</div>':'')
      :'<div style="text-align:center;color:var(--ok-dk);font-size:12.5px;font-weight:600;padding:8px 0">✓ No outstanding dues</div>');

  // Upcoming renewals + week activity
  var weekHtml=aCard_('Renewals & Activity','📅',
    '<div style="display:flex;gap:8px;flex-wrap:wrap">'+
      tile_(String(soon.length),'Expiring in 7 days',soon.length?'#d97706':'var(--ink-3)',soon.length?'#fffbeb':'var(--bg)')+
      tile_(soonAmt>0?fmtC(soonAmt):'—','Renewal value','var(--ink)','var(--bg)')+
      tile_(String(newThisWeek),'New (7 days)','#1d4ed8','#eff6ff')+
      tile_(String(expiredThisWeek),'Expired (7 days)',expiredThisWeek?'#dc2626':'var(--ink-3)',expiredThisWeek?'#fef2f2':'var(--bg)')+
    '</div>');

  // Fee breakdown card
  var pctOf=function(n){return Math.round(n/Math.max(1,totalAct)*100);};
  var feeHtml=aCard_('Fee Status · Active Members','💳',
    '<div style="display:flex;gap:8px;margin-bottom:12px">'+
      tile_(String(fullyPaid),'Fully paid','#16a34a','#f0fdf4')+
      tile_(String(partialCount),'Partial','#d97706','#fffbeb')+
      tile_(String(unpaidCount),'Unpaid','#dc2626','#fef2f2')+
    '</div>'+
    '<div style="height:8px;border-radius:99px;overflow:hidden;background:var(--line);display:flex">'+
      '<div style="height:100%;background:#16a34a;width:'+pctOf(fullyPaid)+'%"></div>'+
      '<div style="height:100%;background:#fde68a;width:'+pctOf(partialCount)+'%"></div>'+
      '<div style="height:100%;background:#fecaca;width:'+pctOf(unpaidCount)+'%"></div>'+
    '</div>'+
    '<div style="display:flex;gap:12px;margin-top:8px;font-size:10px;color:var(--ink-4)">'+
      '<span>'+pctOf(fullyPaid)+'% paid</span><span>of '+totalAct+' active members</span>'+
    '</div>');

  // Shift utilization card
  var sfRows=sfUtil.map(function(s){
    var clr=sfColors[s.key]||'#6366f1';
    return '<div style="margin-bottom:10px">'+
      '<div style="display:flex;justify-content:space-between;margin-bottom:4px">'+
        '<span style="font-size:12px;font-weight:600;color:var(--ink)">'+E(s.lbl)+'</span>'+
        '<span style="font-size:12px;font-weight:700;color:'+clr+'">'+s.cnt+' / '+cap+' <span style="font-size:10px;font-weight:500;color:var(--ink-4)">('+s.pct+'%)</span></span>'+
      '</div>'+
      '<div style="height:6px;background:var(--line);border-radius:99px;overflow:hidden">'+
        '<div style="height:100%;background:'+clr+';border-radius:99px;width:'+Math.min(100,s.pct)+'%;transition:width .5s ease"></div>'+
      '</div>'+
    '</div>';
  }).join('');
  var sfHtml=aCard_('Seat Utilization by Shift','🪑',sfRows);

  // Top plans card
  var medals=['🥇','🥈','🥉','4️⃣','5️⃣'];
  var planRows=topPlans.map(function(p,i){
    var barPct=maxPlanRev>0?Math.round(p.revenue/maxPlanRev*100):0;
    return '<div style="display:flex;align-items:center;gap:10px;padding:7px 0;border-bottom:1px solid var(--line)">'+
      '<span style="font-size:14px;flex-shrink:0">'+medals[i]+'</span>'+
      '<div style="flex:1;min-width:0">'+
        '<div style="font-size:12.5px;font-weight:700;color:var(--ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">'+E(p.name)+'</div>'+
        '<div style="height:4px;background:var(--line);border-radius:99px;margin-top:4px;overflow:hidden">'+
          '<div style="height:100%;background:var(--brand);border-radius:99px;width:'+barPct+'%"></div>'+
        '</div>'+
      '</div>'+
      '<div style="text-align:right;flex-shrink:0">'+
        '<div style="font-size:12.5px;font-weight:800;color:var(--brand)">'+fmtC(p.revenue)+'</div>'+
        '<div style="font-size:10px;color:var(--ink-4)">'+p.count+' · '+Math.round(p.revenue/totalPlanRev*100)+'%</div>'+
      '</div>'+
    '</div>';
  }).join('');
  var plansHtml=aCard_('Top Plans · '+E(rp.label),'📈',planRows||'<div style="text-align:center;color:var(--ink-4);font-size:12px;padding:8px 0">No payment data in this period</div>');

  el.innerHTML=
    '<div class="report-page" style="padding:12px 0 32px">'+
      '<h2 class="report-page-title">Reports</h2><p class="report-period-label">Payment and plan report period</p>'+
      switcher+reportDownloadsHtml_(rp.label)+collHtml+recentHtml+duesHtml+weekHtml+feeHtml+sfHtml+plansHtml+
    '</div>';
}

function renderStandardCycleOperations_(cycle,metrics,shiftFees,currency){
  $('insCycle').innerHTML='<div class="rv-cycle-timeline">'+
    '<div class="rv-timeline-heading"><div><span>Billing cycle</span><strong>'+E(revenueReportRange_(cycle))+'</strong></div>'+
    '<span class="rv-days-left">'+ico_('clock',14)+cycle.remaining+' '+(cycle.remaining===1?'day':'days')+' left</span></div>'+
    '<progress class="rv-meter" value="'+cycle.elapsed+'" max="'+cycle.total+'" aria-label="Billing cycle progress"></progress>'+
    '<p class="rv-timeline-caption"><span>Day '+cycle.elapsed+' of '+cycle.total+'</span><span>Ends '+
    E(cycle.end.toLocaleDateString('en-IN',{weekday:'short',day:'numeric',month:'short'}))+'</span></p></div>';

  $('insKpis').innerHTML=metrics.map(function(metric){
    return '<div><dt><span class="rv-operation-icon" data-status="'+metric[3]+'">'+ico_(metric[4],16)+'</span>'+E(metric[0])+'</dt>'+
      '<dd>'+E(metric[1])+'</dd><dd class="rv-figure-note">'+E(metric[2])+'</dd></div>';
  }).join('');

  var feeRows=Object.keys(shiftFees).map(function(shift){
    var fees=shiftFees[shift],label=seatShiftLabel_(shift);
    var icon=shift==='FULL'?ico_('fullday',17):shiftSvg_(Number(shift.slice(1)),label);
    return '<li class="rv-settlement-row"><div class="rv-settlement-shift"><span class="rv-operation-icon">'+icon+'</span><div><strong>'+E(label)+'</strong>'+
      '<small>'+(fees.cnt?fees.paidCnt+' of '+fees.cnt+' fully settled':'No enrollments')+'</small></div></div>'+
      '<progress class="rv-meter" value="'+Math.max(0,fees.col)+'" max="'+(fees.exp>0?fees.exp:1)+'" aria-label="'+E(label+' fees settled')+'"></progress>'+
      '<div class="rv-settlement-amount"><strong>'+revenueReportMoney_(fees.col,currency)+'</strong> / '+revenueReportMoney_(fees.exp,currency)+
      (fees.disc?'<small>Includes '+revenueReportMoney_(fees.disc,currency)+' in discounts</small>':'')+'</div></li>';
  }).join('');
  var total=Object.values(shiftFees).reduce(function(sum,fees){return sum+fees.cnt;},0);
  var settled=Object.values(shiftFees).reduce(function(sum,fees){return sum+fees.col;},0);
  $('insCollect').innerHTML='<div class="rv-heading"><div><h3 id="cycleSettlementHeading">Fee settlement by shift</h3>'+
    '<p>For enrollments that started this billing cycle</p></div></div>'+
    '<ul class="rv-settlement-list">'+feeRows+'</ul><dl class="rv-settlement-totals">'+
    '<div><dt>Members this cycle</dt><dd>'+total+'</dd></div><div><dt>Average settled per membership</dt><dd>'+
    revenueReportMoney_(total?Math.round(settled/total):0,currency)+'</dd></div></dl>';
}

function renderInsights(){
  if(_revHistLoaded||standardSeatLayout)renderRevTrend_();
  if(!_revHistLoaded){
    var _rt=$('insRevTrend');if(_rt&&!_rt.innerHTML)_rt.innerHTML='<div class="card" style="margin-bottom:12px"><div class="skel" style="width:130px;height:14px;margin-bottom:14px"></div><div class="skel" style="width:100%;height:150px"></div></div>';
    loadRevHistory_(function(){renderRevTrend_();renderSeatsHero();});
  }
  var cycle=billingCycle_();
  var cur=cfg('currency','₹');
  var mo=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  var act=activeMembers(),pend=pendingMembers();
  var all=act.concat(pend);

  // Members whose plan startdate falls in this cycle (new enrollments + renewals)
  var newM=all.filter(function(m){var d=parseMD_(m.startdate);return d&&d>=cycle.start&&d<=cycle.end;}).sort(function(a,b){return (parseMD_(b.startdate)||0)-(parseMD_(a.startdate)||0);});

  // Members whose expirydate falls in this cycle
  var expM=all.filter(function(m){var d=parseMD_(m.expirydate);return d&&d>=cycle.start&&d<=cycle.end;})
    .sort(function(a,b){return parseMD_(a.expirydate)-parseMD_(b.expirydate);});

  // Fee totals — shift-specific & seat-specific
  var collected=act.reduce(function(s,m){var n=parseFloat(m.totalpaid||0);return s+(isNaN(n)?0:n);},0);
  var sfShiftN=Math.min(4,Math.max(1,parseInt(cfg('shiftcount','2'),10)||2));
  var sfKeys=[];for(var sfi=1;sfi<=sfShiftN;sfi++)sfKeys.push('S'+sfi);
  if(isYes('enablefullday'))sfKeys.push('FULL');
  var sfMap={};sfKeys.forEach(function(sk){sfMap[sk]={col:0,exp:0,cnt:0,paidCnt:0};});
  newM.forEach(function(m){
    var sk=(m.shift||'').toUpperCase();
    if(!sfMap[sk])return;
    var sd=parseMD_(m.startdate);
    if(!sd||sd<cycle.start||sd>cycle.end)return;
    var paid=parseFloat(m.totalpaid||0)||0;
    var disc=parseFloat(m.discount||0)||0;
    var settled=paid+disc;
    var price=planPrice_(m.plan,sk);
    if(price===0)price=settled; // no plan price configured — use what was settled
    var colAmt=Math.min(settled,price); // cap at plan price so extras (Library Pass) don't inflate
    sfMap[sk].col+=colAmt;sfMap[sk].exp+=price;
    sfMap[sk].disc=(sfMap[sk].disc||0)+disc;
    sfMap[sk].cnt++;
    if(settled>=price)sfMap[sk].paidCnt++;
  });

  // Cycle revenue = fees paid by new members this cycle
  // Cash-based cycle revenue: members whose PaymentDate (or StartDate) falls in this cycle
  var cycleBk=cycleBooked_(newM);
  var cycleRev=cycleBk.booked;

  var newUnpaid=newM.filter(function(m){return payInfo(m).isDue;}).length;
  var expSoonN=expM.filter(function(m){var d=daysToExpiry(m);return d!=null&&d>=0&&d<=7;}).length;
  var expGoneN=expM.filter(function(m){var d=daysToExpiry(m);return d!=null&&d<0;}).length;
  var newNote=newM.length?(newUnpaid?newUnpaid+' with fees due':'All paid'):'No enrollments this cycle';
  var activeNote=pend.length?pend.length+' pending approval':'Enrolled members';
  var expiryNote=expM.length?(expGoneN?expGoneN+' expired · ':'')+expSoonN+' within 7 days':'None this cycle';
  if(standardSeatLayout){
    renderStandardCycleOperations_(cycle,[
      ['New members',newM.length,newNote,'','id'],
      ['Active members',act.length,activeNote,'','users'],
      ['Expiries this cycle',expM.length,expiryNote,expGoneN||expSoonN?'attention':'','calendar']
    ],sfMap,cur);
    renderCycleExpiries_(cycle,expM,cur);
    return;
  }

  // ── Cycle banner ──
  var barPct=Math.round(cycle.elapsed/cycle.total*100);
  $('insCycle').innerHTML=
    '<div class="ins-cycle-top">'+
      '<div><div class="ins-cycle-hdr">Billing Cycle</div>'+
      '<div class="ins-cycle-period">'+fmtMD_(cycle.start)+' – '+fmtMD_(cycle.end)+' '+cycle.end.getFullYear()+'</div></div>'+
      '<div class="ins-cycle-left"><div class="ins-cycle-left-n">'+cycle.remaining+'</div><div class="ins-cycle-left-l">days left</div></div>'+
    '</div>'+
    '<div class="ins-cycle-bar-bg"><div class="ins-cycle-bar-fill" style="width:'+barPct+'%"></div></div>'+
    '<div class="ins-cycle-foot"><span>Day '+cycle.elapsed+' of '+cycle.total+'</span><span>Ends '+cycle.end.toLocaleDateString('en-IN',{weekday:'short',day:'numeric',month:'short'})+'</span></div>';

  // ── KPI cards ──
  var recvPct=cycleBk.booked>0?Math.min(100,Math.round(cycleBk.paid/cycleBk.booked*100)):0;
  $('insKpis').innerHTML=
    statCard('Cycle Revenue','💰',cur+Math.round(cycleRev).toLocaleString('en-IN'),'ok',cur+Math.round(cycleBk.paid).toLocaleString('en-IN')+' received · '+cur+Math.round(cycleBk.pending).toLocaleString('en-IN')+' pending','<div class="split"><i style="width:'+recvPct+'%"></i></div>')+
    statCard('New Members','🆕',newM.length,'',newUnpaid?newUnpaid+' unpaid':'all paid')+
    statCard('Active','👥',act.length,'ok',pend.length?pend.length+' pending approval':'enrolled members')+
    statCard('Expiring','⚠️',expM.length,expM.length?'warn':'',expM.length?(expGoneN?expGoneN+' expired · ':'')+expSoonN+' within 7 days':'none this cycle');

  // ── Fee collection (shift-specific + seat-specific) ──
  var sfBarColors={'S1':'#d97706','S2':'#3b82f6','S3':'#7c3aed','S4':'#ec4899','FULL':'#16a34a'};
  var feeRowsHtml=sfKeys.map(function(sk){
    var d=sfMap[sk];
    var lbl=sk==='FULL'?cfg('fulldaylabel','Full Day'):cfg('shift'+(sk.slice(1))+'label','Shift '+sk.slice(1));
    var pct=d.exp>0?Math.min(100,Math.round(d.col/d.exp*100)):100;
    var bc=sfBarColors[sk]||'#6366f1';
    return '<div class="ins-fee-shift-row">'+
      '<div class="ins-fee-shift-lbl">'+E(lbl)+'</div>'+
      '<div style="display:flex;align-items:center;justify-content:center;min-width:52px;padding:3px 8px;background:'+bc+'18;border-radius:6px;flex-shrink:0;text-align:center">'+
        '<div>'+
          '<div style="font-size:13px;font-weight:800;color:'+bc+';line-height:1">'+d.paidCnt+'/'+d.cnt+'</div>'+
          '<div style="font-size:9px;font-weight:600;color:'+bc+';opacity:.8;white-space:nowrap">paid</div>'+
        '</div>'+
      '</div>'+
      '<div class="ins-fee-shift-nums" style="display:flex;flex-direction:column;align-items:flex-end;gap:1px">'+
        '<div style="display:flex;align-items:center;gap:4px">'+
          '<span class="ins-fee-col">'+cur+Math.round(d.col).toLocaleString('en-IN')+'</span>'+
          '<span class="ins-fee-sep">/</span>'+
          '<span class="ins-fee-exp">'+cur+Math.round(d.exp).toLocaleString('en-IN')+'</span>'+
        '</div>'+
        (d.disc?'<div style="font-size:9.5px;color:#6366f1;font-weight:600">🏷 -'+cur+Math.round(d.disc).toLocaleString('en-IN')+' disc</div>':'')+
      '</div>'+
      '<div class="ins-fee-mini-bar"><div style="width:'+pct+'%;background:'+bc+'"></div></div>'+
    '</div>';
  }).join('');
  var totalSeats=sfKeys.reduce(function(s,sk){return s+sfMap[sk].cnt;},0);
  var perSeat=totalSeats>0?Math.round(collected/totalSeats):0;
  $('insCollect').innerHTML=
    '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px">'+
    '<div style="font-size:12px;font-weight:700;color:var(--ink-2);text-transform:uppercase;letter-spacing:.05em">Fee Collection</div>'+
    '<div style="font-size:10.5px;color:var(--ink-3);font-weight:500;background:var(--bg);border:1px solid var(--line-dk);border-radius:5px;padding:2px 8px">New enrollments this cycle only</div>'+
  '</div>'+
    feeRowsHtml+
    '<div class="ins-collect-divider"></div>'+
    '<div style="display:flex;justify-content:space-between;align-items:center">'+
      '<div style="text-align:center;flex:1">'+
        '<div style="font-size:17px;font-weight:800;color:var(--ink);letter-spacing:-.02em">'+totalSeats+'</div>'+
        '<div style="font-size:10.5px;color:var(--ink-3);font-weight:500;margin-top:2px">Members This Cycle</div>'+
      '</div>'+
      '<div style="width:1px;background:var(--line);align-self:stretch"></div>'+
      '<div style="text-align:center;flex:1">'+
        '<div style="font-size:17px;font-weight:800;color:var(--ok-dk);letter-spacing:-.02em">'+cur+perSeat.toLocaleString('en-IN')+'</div>'+
        '<div style="font-size:10.5px;color:var(--ink-3);font-weight:500;margin-top:2px">Avg Collected / Seat</div>'+
      '</div>'+
    '</div>';

  // ── New members list ──
  var avColors=['#6366f1','#0d9488','#d97706','#3b82f6','#dc2626','#7c3aed','#16a34a'];
  if(!newM.length){
    if($('insNew'))$('insNew').innerHTML='<div class="ins-empty-sm">No new enrollments this cycle</div>';
  } else {
    var newCardsHtml=newM.map(function(m,i){return newCycleRow_(m,i,cur);}).join('');
    if($('insNew'))$('insNew').innerHTML='<div class="nc-list nc-cycle-list">'+newCardsHtml+'</div>';
  }


  renderCycleExpiries_(cycle,expM,cur);
}

var cycleExpiryFilter='all';
function setCycleExpiryFilter_(key){
  var panel=$('insExp');
  cycleExpiryFilter=key;
  panel.querySelectorAll('[data-expiry-filter]').forEach(function(button){
    button.setAttribute('aria-pressed',String(button.dataset.expiryFilter===key));
  });
  panel.querySelectorAll('[data-expiry-group]').forEach(function(group){
    group.hidden=key==='all'?group.hasAttribute('data-empty'):group.dataset.expiryGroup!==key;
  });
  $('cycleExpiryEmpty').hidden=key!=='all'||panel.querySelector('.xr-member')!==null;
}
function renderCycleExpiries_(cycle,membersThisCycle,currency){
  var panel=$('insExp'),focusedControl=panel.contains(document.activeElement)?document.activeElement.dataset.expiryFilter:null;
  var groups=[
    {key:'expired',label:'Expired',icon:'expired',empty:'No memberships have expired this cycle.',rows:[]},
    {key:'soon',label:'Expiring within 7 days',icon:'expiring',empty:'No memberships expire within 7 days this cycle.',rows:[]},
    {key:'later',label:'Later this cycle',icon:'calendar',empty:'No memberships expire later this cycle.',rows:[]}
  ];
  membersThisCycle.forEach(function(member){
    var days=daysToExpiry(member);
    var group=days<0?0:days==null||days>7?2:1;
    groups[group].rows.push({member:member,days:days});
  });
  var filters=groups.map(function(group){
    return '<button type="button" class="xr-filter" data-expiry-filter="'+group.key+'" aria-controls="cycleExpiryList" onclick="setCycleExpiryFilter_(\''+group.key+'\')">'+
      '<span class="xr-icon">'+ico_(group.icon,17)+'</span><strong>'+group.rows.length+'</strong><span class="xr-filter-label">'+group.label+'</span></button>';
  }).join('');
  var lists=groups.map(function(group){
    var rows=group.key==='expired'?group.rows.slice().reverse():group.rows;
    return '<section class="xr-group" data-expiry-group="'+group.key+'"'+(rows.length?'':' data-empty')+'>'+
      '<header class="xr-group-head">'+ico_(group.icon,15)+'<h4>'+group.label+'</h4><span>'+rows.length+' '+(rows.length===1?'member':'members')+'</span></header>'+
      (rows.length?'<ul class="xr-list"'+(standardSeatLayout&&rows.length>5?' tabindex="0" aria-label="'+group.label+' memberships"':'')+'>'+rows.map(function(row){
        var member=row.member,days=row.days;
        var name=member.name||'Member';
        var shift=String(member.shift||'').trim().toUpperCase();
        var meta=[shift?seatShiftLabel_(shift):'',member.plan].filter(Boolean).join(' · ');
        var relative=days==null?'Date unavailable':days<0?Math.abs(days)+'d overdue':days===0?'Today':days+'d left';
        var expiry=parseMD_(member.expirydate),payment=payInfo(member);
        return '<li><button type="button" class="xr-member" data-summary-member="'+E(member.memberid||'')+'">'+
          '<span class="xr-seat">'+(member.seat?'<small>Seat</small><strong>'+E(member.seat)+'</strong>':'<strong>No seat</strong>')+'</span>'+
          '<span class="xr-identity"><strong>'+E(name)+'</strong>'+
            (meta?'<span class="xr-meta">'+E(meta)+'</span>':'')+
            (payment.isDue?'<span class="xr-due">'+revenueReportMoney_(payment.due,currency)+' due</span>':'')+
          '</span>'+
          '<span class="xr-date"><span class="xr-pill">'+relative+'</span>'+
            (expiry?'<span class="xr-exact">'+ico_('calendar',12)+E(revenueReportDate_(expiry))+'</span>':'')+
          '</span><span class="xr-arrow">'+ico_('arrow-right',15)+'</span></button></li>';
      }).join('')+'</ul>':'<p class="xr-empty">'+group.empty+'</p>')+
    '</section>';
  }).join('');
  panel.innerHTML='<header class="xr-panel-head"><div><h3 id="cycleExpiryHeading">Membership expiries</h3>'+
    '<p>'+E(revenueReportRange_(cycle))+'</p></div>'+
    '<button type="button" class="xr-show-all" data-expiry-filter="all" aria-controls="cycleExpiryList" onclick="setCycleExpiryFilter_(\'all\')">All ('+membersThisCycle.length+')</button></header>'+
    '<div class="xr-filters" role="group" aria-label="Filter memberships by expiry">'+filters+'</div>'+
    '<div id="cycleExpiryList" class="xr-results">'+lists+'<p class="xr-empty" id="cycleExpiryEmpty">No memberships expire this cycle.</p></div>';
  setCycleExpiryFilter_(cycleExpiryFilter);
  if(focusedControl)panel.querySelector('[data-expiry-filter="'+focusedControl+'"]')?.focus({preventScroll:true});
}
function statCard(label,icon,val,kind,sub,extra){
  return '<div class="stat '+(kind||'')+'"><div><div class="lbl">'+E(label)+'</div><div class="val">'+E(val)+'</div></div>'+(sub?'<div class="sub">'+E(sub)+'</div>':'')+(extra||'')+'<div class="icon">'+icon+'</div></div>';
}

// ─── Complaints ───
var _cmps=[],_cmpFilter='all',_cmpLoaded=false,_cmpLoading=false,_cmpFailed=false;
var _cmpCatIc={'Seat / Furniture':'🪑','Noise / Disturbance':'🔊','Cleanliness':'🧹','WiFi / Electricity':'📶','Staff Behavior':'👤','Fee / Billing':'💰','AC / Ventilation':'❄️','Other':'💬'};
var _cmpCatBg={'Seat / Furniture':'#fef3c7','Noise / Disturbance':'#ede9fe','Cleanliness':'#f0fdf4','WiFi / Electricity':'#dbeafe','Staff Behavior':'#fce7f3','Fee / Billing':'#d1fae5','AC / Ventilation':'#e0f2fe','Other':'#f1f5f9'};

function refreshComplaints_(){
  _cmpLoaded=false;
  var ic=$('cmpRefreshIc');
  if(ic){ic.style.animation='spin .7s linear infinite';setTimeout(function(){ic.style.animation='';},1500);}
  loadComplaints_();
}
function loadComplaints_(){
  var link=$('cmpFormLink');
  if(link)link.href='complaint.html';
  if(_cmpLoaded){renderCmpList_();return;}
  if(_cmpLoading)return;
  _cmpLoading=true;
  _cmpFailed=false;
  if(standardSeatLayout){
    $('cmpList').setAttribute('aria-busy','true');
    $('cmpRefreshBtn').setAttribute('aria-disabled','true');
    renderCmpList_();
  }else $('cmpList').innerHTML='<div class="cmp-empty-s">Loading…</div>';
  gviz(SHEET_ID,'Complaints',function(r){
    _cmpLoading=false;
    _cmpFailed=!r||!r.table||r.status==='error';
    if(standardSeatLayout){
      $('cmpList').removeAttribute('aria-busy');
      $('cmpRefreshBtn').removeAttribute('aria-disabled');
    }
    if(_cmpFailed){
      if(standardSeatLayout){renderCmpList_();return;}
      _cmps=[];
      $('cmpList').innerHTML='<div class="cmp-empty-s">No complaints yet.<br><span style="font-size:12px;color:var(--ink-3)">Share the complaint form link with members.</span></div>';
      updateCmpStats_();return;
    }
    _cmps=parseRows(r).filter(function(c){return c.subject||c.complaintid||c['complaint id'];});
    _cmps.forEach(function(c){if(!c.complaintid)c.complaintid=c['complaint id']||'';if(!c.date)c.date=c['date & time']||'';});
    _cmps.sort(function(a,b){return (b.date||'').localeCompare(a.date||'');});
    _cmpLoaded=true;
    updateCmpStats_();
    renderCmpList_();
  });
}

function updateCmpStats_(){
  $('cmpStTotal').textContent=_cmps.length||'0';
  $('cmpStOpen').textContent=_cmps.filter(function(c){return (c.status||'').toLowerCase()==='open';}).length||'0';
  $('cmpStHigh').textContent=_cmps.filter(function(c){return (c.priority||'').toLowerCase()==='high';}).length||'0';
  $('cmpStResolved').textContent=_cmps.filter(function(c){return (c.status||'').toLowerCase()==='resolved';}).length||'0';
  var openN=_cmps.filter(function(c){return (c.status||'').toLowerCase()==='open';}).length;
  var dot=$('tabComplaintsDot');if(dot)dot.classList.toggle('show',openN>0);
  maybeShowCmpPopup_();
}

var _cmpPopupShownKey='cmpPopupSeen';
function maybeShowCmpPopup_(){
  if(standardSeatLayout&&(currentTab==='Complaints'||document.querySelector('dialog[open]')))return;
  var open=_cmps.filter(function(c){return (c.status||'').toLowerCase()==='open';});
  if(!open.length)return;
  var ids=open.map(function(c){return c.complaintid||c.subject||''}).join('|');
  try{if(sessionStorage.getItem(_cmpPopupShownKey)===ids)return;}catch(e){}
  var count=$('cmpPopupCount'),plural=$('cmpPopupPlural'),list=$('cmpPopupList');
  if(!count||!list)return;
  count.textContent=open.length;
  plural.textContent=open.length>1?'s':'';
  var el=$('cmpPopup');
  if(standardSeatLayout){
    list.innerHTML=open.slice(0,4).map(function(issue){
      return '<div class="issues-dialog-row"><div><strong>'+E(issue.subject||'Untitled issue')+'</strong><small>'+E(issue.category||'General')+'</small></div>'+
        standardIssuePriority_(issue)+'</div>';
    }).join('');
    el.showModal();
    try{sessionStorage.setItem(_cmpPopupShownKey,ids);}catch(e){}
    return;
  }
  var priorityClr={'high':'#dc2626','medium':'#d97706','low':'#16a34a'};
  list.innerHTML=open.slice(0,4).map(function(c){
    var pri=(c.priority||'low').toLowerCase();
    var clr=priorityClr[pri]||'#64748b';
    var cat=c.category||'General';
    var ic=_cmpCatIc[cat]||'💬';
    return '<div style="display:flex;align-items:flex-start;gap:10px;padding:10px 12px;background:#fafafa;border-radius:10px;border:1px solid #f1f5f9">'+
      '<span style="font-size:18px;line-height:1;flex-shrink:0;margin-top:1px">'+ic+'</span>'+
      '<div style="flex:1;min-width:0">'+
        '<div style="font-size:13px;font-weight:700;color:#0f172a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">'+E(c.subject||'No subject')+'</div>'+
        '<div style="font-size:11px;color:#94a3b8;margin-top:2px">'+E(cat+(c.name?' · '+c.name:''))+'</div>'+
      '</div>'+
      '<span style="flex-shrink:0;font-size:10px;font-weight:700;color:'+clr+';background:'+clr+'18;border-radius:5px;padding:2px 7px;align-self:center;text-transform:uppercase">'+E(c.priority||'Low')+'</span>'+
    '</div>';
  }).join('');
  el.style.display='flex';
  try{sessionStorage.setItem(_cmpPopupShownKey,ids);}catch(e){}
}
function closeCmpPopup(){
  var el=$('cmpPopup');
  if(!el)return;
  if(el.tagName==='DIALOG')el.close();
  else el.style.display='none';
}
function viewCmpPopup(){
  closeCmpPopup();
  goTab('Complaints');
}

function setCmpFilter_(btn,f){
  _cmpFilter=f;
  document.querySelectorAll('#pgComplaints .cmp-filter').forEach(function(button){
    button.classList.toggle('on',button===btn);
    if(button.hasAttribute('aria-pressed'))button.setAttribute('aria-pressed',String(button===btn));
  });
  renderCmpList_(true);
}

function standardIssuePriority_(issue){
  var label=issue.priority||'Low';
  var key=String(label).toLowerCase();
  var tone=['high','medium','low'].includes(key)?key:'';
  return '<span class="issues-badge issues-priority" data-tone="'+tone+'">'+E(label)+' priority</span>';
}

function renderStandardIssues_(issues,filtering){
  var list=$('cmpList'),feedback=$('cmpLoadFeedback');
  var awaiting=_cmpLoading&&!_cmps.length;
  $('cmpResultCount').textContent=awaiting||(_cmpFailed&&!_cmps.length)?'':issues.length+' '+(issues.length===1?'issue':'issues');
  feedback.hidden=!_cmpLoading&&!_cmpFailed;
  feedback.textContent=_cmpLoading?(_cmps.length?'Refreshing issues…':'Loading issues…'):
    (_cmpFailed?(_cmps.length?'Couldn’t refresh issues. Showing the last loaded results.':'Couldn’t load issues. Select Refresh to try again.'):'');
  if(issues.length>4)list.tabIndex=0;
  else list.removeAttribute('tabindex');
  if(!issues.length){
    list.innerHTML=awaiting||(_cmpFailed&&!_cmps.length)?'':
      '<p class="issues-empty">'+(filtering?'No issues match the current search or filter.':'No issues reported yet.')+'</p>';
    return;
  }
  list.innerHTML=issues.map(function(issue){
    var idx=_cmps.indexOf(issue),status=issue.status||'Open',key=String(status).toLowerCase();
    var statusTones={open:'open','in progress':'medium',resolved:'resolved',closed:'closed'};
    var details=[issue.name||(!issue.phone?'Anonymous':''),issue.seat?'Seat '+issue.seat:'',issue.phone,issue.date?fmtDate(issue.date):''].filter(Boolean);
    var phone=String(issue.phone||'').replace(/\D/g,'');
    var rating=Math.min(5,parseInt(issue.rating,10)||0);
    return '<article class="issues-item" data-issue-index="'+idx+'"><header class="issues-item-heading"><div class="issues-item-copy">'+
      '<div class="issues-category">'+E(issue.category||'General')+'</div><h4 class="issues-subject" tabindex="-1">'+E(issue.subject||'Untitled issue')+'</h4>'+
      '<ul class="issues-item-meta" aria-label="Issue details">'+details.map(function(detail){return '<li>'+E(detail)+'</li>';}).join('')+'</ul></div>'+
      '<div class="issues-badges"><span class="issues-badge" data-tone="'+(statusTones[key]||'')+'">'+E(status)+'</span>'+standardIssuePriority_(issue)+'</div></header>'+
      (issue.description?'<p class="issues-description">'+E(issue.description)+'</p>':'')+
      '<footer class="issues-item-footer"><div class="issues-item-actions">'+
        (phone?'<a class="issues-button" href="tel:'+phone+'">'+ico_('phone',14)+' Call</a>':'')+
        (key==='open'?'<button type="button" class="issues-button" onclick="setCmpStatus_('+idx+',\'In Progress\')">Start progress</button>':'')+
        (key!=='resolved'?'<button type="button" class="issues-button issues-resolve" onclick="setCmpStatus_('+idx+',\'Resolved\')">'+ico_('free',14)+' Mark resolved</button>':
          '<button type="button" class="issues-button" onclick="setCmpStatus_('+idx+',\'Closed\')">Close issue</button>')+'</div>'+
      '<div class="issues-reference">'+(rating>0?'<span aria-label="Rating '+rating+' out of 5">'+rating+'/5 rating</span>':'')+
      (issue.complaintid?'<span>'+E(issue.complaintid)+'</span>':'')+'</div></footer></article>';
  }).join('');
}

function renderCmpList_(resetScroll){
  var q=($('cmpSearchInp').value||'').toLowerCase().trim();
  var list=_cmps.filter(function(c){
    var status=(c.status||'open').toLowerCase();
    var priority=(c.priority||'').toLowerCase();
    if(_cmpFilter==='high'){if(priority!=='high')return false;}
    else if(_cmpFilter!=='all'){if(status!==_cmpFilter)return false;}
    if(q){var hay=[c.name,c.phone,c.subject,c.category,c.description,c.seat,c.complaintid].filter(Boolean).join(' ').toLowerCase();if(hay.indexOf(q)<0)return false;}
    return true;
  });
  if(standardSeatLayout){
    renderStandardIssues_(list,Boolean(q)||_cmpFilter!=='all');
    if(resetScroll)$('cmpList').scrollTop=0;
    return;
  }
  if(!list.length){
    $('cmpList').innerHTML='<div class="cmp-empty-s">'+(q||_cmpFilter!=='all'?'No matching complaints':'No complaints yet')+'</div>';
    return;
  }
  var statusCls={open:'open','in progress':'progress',resolved:'resolved',closed:'closed'};
  var priCls={high:'high',medium:'med',low:'low'};
  var priIc={high:'🔴',medium:'🟡',low:'🟢'};
  $('cmpList').innerHTML=list.map(function(c){
    var realIdx=_cmps.indexOf(c);
    var status=(c.status||'Open');
    var sCls=statusCls[status.toLowerCase()]||'open';
    var priority=(c.priority||'Low');
    var pCls=priCls[priority.toLowerCase()]||'low';
    var pIc=priIc[priority.toLowerCase()]||'🟢';
    var catIc=_cmpCatIc[c.category]||'💬';
    var catBg=_cmpCatBg[c.category]||'#f1f5f9';
    var isAnon=!c.name&&!c.phone;
    return '<div class="cmp-card">'+
      '<div class="cmp-card-top">'+
        '<div class="cmp-ic" style="background:'+catBg+'">'+catIc+'</div>'+
        '<div class="cmp-body">'+
          '<div class="cmp-subject">'+E(c.subject||'(No subject)')+'</div>'+
          '<div class="cmp-meta">'+
            (isAnon?'<span class="cmp-anon">👤 Anonymous</span>':'')+
            (c.name?'<span>👤 '+E(c.name)+'</span>':'')+
            (c.seat?'<span>🪑 '+E(c.seat)+'</span>':'')+
            (c.phone?'<span>📞 '+E(c.phone)+'</span>':'')+
            (c.category?'<span>'+E(c.category)+'</span>':'')+
            (c.date?'<span>'+E((c.date||'').slice(0,15))+'</span>':'')+
          '</div>'+
        '</div>'+
        '<div class="cmp-right">'+
          '<span class="cmp-status '+sCls+'">'+E(status)+'</span>'+
          '<span class="cmp-pri '+pCls+'">'+pIc+' '+E(priority)+'</span>'+
          (c.rating?'<span style="font-size:10px;color:var(--warn-dk)">'+('★').repeat(parseInt(c.rating)||0)+'</span>':'')+
        '</div>'+
      '</div>'+
      (c.description?'<div class="cmp-desc">'+E(c.description)+'</div>':'')+
      '<div class="cmp-actions">'+
        (c.phone?'<button class="cmp-btn" onclick="location.href=\'tel:'+E(c.phone.replace(/\D/g,''))+'\'">📞 Call</button>':'')+
        (status.toLowerCase()==='open'?'<button class="cmp-btn" onclick="setCmpStatus_('+realIdx+',\'In Progress\')">⏳ In Progress</button>':'')+
        (status.toLowerCase()!=='resolved'?'<button class="cmp-btn resolve" onclick="setCmpStatus_('+realIdx+',\'Resolved\')">✓ Resolved</button>':'')+
        (status.toLowerCase()==='resolved'?'<button class="cmp-btn" onclick="setCmpStatus_('+realIdx+',\'Closed\')">✕ Close</button>':'')+
        (c.complaintid?'<span class="cmp-id">'+E(c.complaintid)+'</span>':'')+
      '</div>'+
    '</div>';
  }).join('');
}

function setCmpStatus_(idx,status){
  var c=_cmps[idx];if(!c)return;
  var restoreFocus=standardSeatLayout&&document.activeElement?.closest('.issues-item');
  c.status=status;
  if(SCRIPT_URL&&c.complaintid){
    var img=new Image();img.src=SCRIPT_URL+'?action=updateComplaintStatus&complaintId='+encodeURIComponent(c.complaintid)+'&status='+encodeURIComponent(status)+'&_t='+Date.now();
  }
  updateCmpStats_();
  renderCmpList_();
  if(restoreFocus){
    var target=$('cmpList').querySelector('[data-issue-index="'+idx+'"] .issues-subject')||$('pgComplaints').querySelector('.cmp-filter.on');
    target?.focus({preventScroll:true});
  }
  toast('Marked as '+status,'ok');
}

// ─── Shifts card builder ───
function settingsSwitch_(key,label,on,afterToggle){
  var action=' onclick="toggleCfg(\''+E(key)+'\',this)'+(afterToggle||'')+'"';
  var classes=' class="switch'+(on?' on':'')+'"';
  if(!standardSeatLayout)return '<div'+classes+action+'></div>';
  return '<button type="button"'+classes+' role="switch" aria-checked="'+on+'" aria-label="'+E(label)+'" data-setting-switch="'+E(key)+'"'+action+'></button>';
}

function buildShiftsCard_(){
  var shiftEnabled=isYes('enableshifts','yes');
  var count=Math.min(4,Math.max(1,parseInt(cfg('shiftcount','2'),10)||2));
  var fullDayEnabled=isYes('enablefullday','yes');
  var defLabels=['','Morning','Evening','Night','Late Night'];
  var defTimes=['','6 AM – 2 PM','2 PM – 10 PM','10 PM – 6 AM','2 AM – 6 AM'];
  var icons=['','🌅','🌙','🌑','⭐'];
  var locked=lockedShiftKeys_();
  function shiftLockBtn(key){
    var isLocked=locked.has(key);
    return '<button type="button" data-shift-lock="'+key+'" onclick="toggleShiftLock_(\''+key+'\')" style="appearance:none;border:none;cursor:pointer;padding:4px 9px;border-radius:7px;font:600 11px var(--f);white-space:nowrap;transition:.15s;background:'+(isLocked?'#1e293b':'#f1f5f9')+';color:'+(isLocked?'#fff':'#64748b')+'">'+(isLocked?'🔒 Locked':'🔓 Open')+'</button>';
  }
  var rows='';
  for(var i=1;i<=4;i++){
    var active=i<=count;
    var lbl=cfg('shift'+i+'label',defLabels[i]);
    var tim=cfg('shift'+i+'time',defTimes[i]);
    rows+='<tr class="ss-row'+(active?'':' ss-dim')+'">'+
      '<td class="ss-sh"><span class="ss-sh-icon">'+icons[i]+'</span><div><div class="ss-sh-name">Shift '+i+'</div><div class="ss-sh-sub">'+(active?defLabels[i].toUpperCase():'INACTIVE')+'</div></div></td>'+
      '<td class="ss-td" data-label="Label"><input type="text" class="ss-input" aria-label="Shift '+i+' label" value="'+E(lbl)+'" placeholder="'+E(defLabels[i])+'" '+(active?'':'disabled')+' onchange="saveCfg(\'Shift'+i+'Label\',this.value)"></td>'+
      '<td class="ss-td" data-label="Time window"><div class="ss-time-wrap"><span class="ss-time-ic">🕐</span><input type="text" class="ss-input" aria-label="Shift '+i+' time window" value="'+E(tim)+'" placeholder="'+E(defTimes[i])+'" '+(active?'':'disabled')+' onchange="saveCfg(\'Shift'+i+'Time\',this.value)"></div></td>'+
      '<td class="ss-td" style="width:90px">'+(active?shiftLockBtn('S'+i):'')+'</td>'+
    '</tr>';
  }
  return '<div class="ss-card">'+
    '<div class="ss-row-setting"><div class="ss-row-desc"><div class="ss-row-lab">Enable shift system</div><div class="ss-row-hint">Splits each seat into N time-of-day shifts</div></div>'+
      settingsSwitch_('EnableShifts','Enable shift system',shiftEnabled,';refreshShiftSettings_(this)')+'</div>'+
    '<div class="ss-row-setting"><div class="ss-row-desc"><div class="ss-row-lab">Number of shifts</div><div class="ss-row-hint">Choose between 1 and 4. Define labels and times below.</div></div>'+
      '<div class="ss-count-pills" role="group" aria-label="Number of shifts">'+[1,2,3,4].map(function(n){return '<button type="button" class="ss-pill'+(n===count?' on':'')+'" data-setting-shift-count="'+n+'" aria-pressed="'+(n===count)+'" onclick="setShiftCount_('+n+',this)">'+n+'</button>'}).join('')+'</div></div>'+
    '<div class="ss-table-wrap"><table class="ss-table"><thead><tr><th>SHIFT</th><th>LABEL</th><th>TIME WINDOW</th><th>LOCK</th></tr></thead><tbody>'+rows+'</tbody></table></div>'+
    (count<4?'<div class="ss-hint-row">ⓘ Shifts '+(count+1)+(count<3?'–4':'')+' are hidden. Raise <b>Number of shifts</b> to use them.</div>':'')+
    '<div class="ss-fullday-section">'+
      '<div class="ss-fullday-label">FULL DAY</div>'+
      '<div class="ss-row-setting"><div class="ss-row-desc"><div class="ss-row-lab">Enable Full Day option</div><div class="ss-row-hint">A Full-Day booking occupies every shift for that seat.</div></div>'+
        settingsSwitch_('EnableFullDay','Enable Full Day option',fullDayEnabled)+'</div>'+
      '<div class="ss-row-setting"><div class="ss-row-desc"><div class="ss-row-lab">Full Day label</div><div class="ss-row-hint">Shown on the board and on member records.</div></div>'+
        '<input type="text" class="ss-inline-input" value="'+E(cfg('fulldaylabel','Full Day'))+'" onchange="saveCfg(\'FullDayLabel\',this.value)"></div>'+
      '<div class="ss-row-setting"><div class="ss-row-desc"><div class="ss-row-lab">Full Day lock</div><div class="ss-row-hint">Prevent new Full Day enrollments.</div></div>'+
        shiftLockBtn('FULL')+'</div>'+
    '</div>'+
    '<div class="ss-row-setting"><div class="ss-row-desc"><div class="ss-row-lab">Recommended shift</div><div class="ss-row-hint">Shift number (1–4) or label shown with a "Recommended" ribbon on the enrollment page. Leave blank to hide.</div></div>'+
      '<input type="text" class="ss-inline-input" value="'+E(cfg('recommendedshift',''))+'" placeholder="e.g. 2 or Evening" style="width:110px;min-width:unset" onchange="saveCfg(\'RecommendedShift\',this.value)"></div>'+
    '<div class="ss-row-setting"><div class="ss-row-desc"><div class="ss-row-lab">Seat ID prefix</div><div class="ss-row-hint">Seats become S1, S2, … — change A for A1, A2, …</div></div>'+
      '<input type="text" class="ss-inline-input" value="'+E(cfg('seatprefix','S'))+'" style="width:70px;min-width:unset;text-align:center" onchange="saveCfg(\'SeatPrefix\',this.value)"></div>'+
    '<div class="ss-row-setting"><div class="ss-row-desc"><div class="ss-row-lab">Grid columns</div><div class="ss-row-hint">Visual layout — e.g. 8 cols × 5 rows = 40 seats</div></div>'+
      '<input type="number" class="ss-inline-input" value="'+E(cfg('seatgridcols','8'))+'" style="width:70px;min-width:unset;text-align:center" onchange="saveCfg(\'SeatGridCols\',this.value)"></div>'+
    '<div class="ss-row-setting"><div class="ss-row-desc"><div class="ss-row-lab">Coming soon message</div><div class="ss-row-hint">Shown on the enrollment page below the seat map. Leave blank to hide. e.g. "10 new seats opening from 1 Aug"</div></div>'+
      '<input type="text" class="ss-inline-input" value="'+E(cfg('comingsoonseats',''))+'" placeholder="e.g. 10 new seats from 1 Aug" style="width:160px;min-width:unset" onchange="saveCfg(\'ComingSoonSeats\',this.value)"></div>'+
    buildFloorsCard_()+
    buildHalfShiftSeatsCard_()+
  '</div>';
}

var _hssPending=null; // null = no unsaved changes; array = pending selection

function _hssActive(){
  var saved=(cfg('halfshiftseats','')||'').split(',').map(function(s){return s.trim().toUpperCase()}).filter(Boolean);
  return _hssPending!==null?_hssPending:saved;
}

function buildHalfShiftSeatsCard_(){
  var cap=totalSeats_();
  var pfx=cfg('seatprefix','S');
  var saved=(cfg('halfshiftseats','')||'').split(',').map(function(s){return s.trim().toUpperCase()}).filter(Boolean);
  var active=_hssActive();
  var isDirty=_hssPending!==null;
  var chips='';
  allSeatIds_().forEach(function(sid){
    chips+='<span class="hss-chip'+(active.indexOf(sid.toUpperCase())>=0?' on':'')+'" onclick="toggleHalfShiftSeat(\''+sid+'\')">'+sid+'</span>';
  });
  var barHtml=isDirty
    ?'<div style="display:flex;align-items:center;gap:8px;padding:10px 14px;background:#f0fdf4;border-radius:10px;border:1px solid #bbf7d0">'+
        '<span style="font-size:12px;color:#15803d;font-weight:600;flex:1">'+
          (active.length?active.length+' seat'+(active.length!==1?'s':'')+' selected: '+active.join(', '):'No seats selected — will clear all')+
        '</span>'+
        '<button onclick="cancelHalfShiftSeats()" style="padding:6px 14px;border:1.5px solid #e5e7eb;border-radius:8px;background:#fff;font-size:12px;font-weight:600;cursor:pointer;color:#555">Cancel</button>'+
        '<button onclick="saveHalfShiftSeats()" style="padding:6px 14px;border:none;border-radius:8px;background:var(--brand-dk);color:#fff;font-size:12px;font-weight:700;cursor:pointer">Save changes</button>'+
      '</div>'
    :(saved.length?'<div style="font-size:11px;color:#4338ca;font-weight:600">'+saved.length+' seat'+(saved.length!==1?'s':'')+' override active: '+saved.join(', ')+'</div>':'');
  return '<div class="ss-row-setting" style="flex-direction:column;align-items:flex-start;gap:10px">'+
    '<div class="ss-row-desc">'+
      '<div class="ss-row-lab">Half-shift seats <span style="font-size:10px;font-weight:600;background:#eef2ff;color:#4338ca;border-radius:4px;padding:1px 6px;margin-left:4px;vertical-align:middle">Override 50% rule</span></div>'+
      '<div class="ss-row-hint">Seats tagged here stay open for Morning / Evening half-shifts even when the library is over 50% full. Tap seats to select, then save.</div>'+
    '</div>'+
    '<div id="halfShiftChips" style="display:flex;flex-wrap:wrap;gap:6px">'+chips+'</div>'+
    '<div id="hssActionBar">'+barHtml+'</div>'+
  '</div>';
}

function _hssRender(){
  var el=$('halfShiftChips'),bar=$('hssActionBar');
  if(!el||!bar)return;
  var cap=totalSeats_();
  var pfx=cfg('seatprefix','S');
  var saved=(cfg('halfshiftseats','')||'').split(',').map(function(s){return s.trim().toUpperCase()}).filter(Boolean);
  var active=_hssActive();
  var isDirty=_hssPending!==null;
  var chips='';
  allSeatIds_().forEach(function(sid){
    chips+='<span class="hss-chip'+(active.indexOf(sid.toUpperCase())>=0?' on':'')+'" onclick="toggleHalfShiftSeat(\''+sid+'\')">'+sid+'</span>';
  });
  el.innerHTML=chips;
  bar.innerHTML=isDirty
    ?'<div style="display:flex;align-items:center;gap:8px;padding:10px 14px;background:#f0fdf4;border-radius:10px;border:1px solid #bbf7d0">'+
        '<span style="font-size:12px;color:#15803d;font-weight:600;flex:1">'+
          (active.length?active.length+' seat'+(active.length!==1?'s':'')+' selected: '+active.join(', '):'No seats selected — will clear all')+
        '</span>'+
        '<button onclick="cancelHalfShiftSeats()" style="padding:6px 14px;border:1.5px solid #e5e7eb;border-radius:8px;background:#fff;font-size:12px;font-weight:600;cursor:pointer;color:#555">Cancel</button>'+
        '<button onclick="saveHalfShiftSeats()" style="padding:6px 14px;border:none;border-radius:8px;background:var(--brand-dk);color:#fff;font-size:12px;font-weight:700;cursor:pointer">Save changes</button>'+
      '</div>'
    :(saved.length?'<div style="font-size:11px;color:#4338ca;font-weight:600">'+saved.length+' seat'+(saved.length!==1?'s':'')+' override active: '+saved.join(', ')+'</div>':'');
}

function toggleHalfShiftSeat(seatId){
  if(_hssPending===null)_hssPending=_hssActive().slice();
  var idx=_hssPending.indexOf(seatId.toUpperCase());
  if(idx>=0){_hssPending.splice(idx,1);}else{_hssPending.push(seatId.toUpperCase());}
  _hssRender();
}

function saveHalfShiftSeats(){
  if(_hssPending===null)return;
  var newVal=_hssPending.join(',');
  saveCfg('HalfShiftSeats',newVal);
  _hssPending=null;
  _hssRender();
}

function cancelHalfShiftSeats(){
  _hssPending=null;
  _hssRender();
}
function toggleShiftLock_(key){
  var locked=lockedShiftKeys_(),wasLocked=locked.has(key);
  if(wasLocked)locked.delete(key);
  else locked.add(key);
  saveCfg('LockedShifts',Array.from(locked).join(','),true);
  if(!standardSeatLayout){renderOccupancy();renderSeats();}
  var settings=$('setShifts'),restore=settings.contains(document.activeElement);
  settings.innerHTML=buildShiftsCard_();
  if(restore)settings.querySelector('[data-shift-lock="'+key+'"]')?.focus({preventScroll:true});
  toast(seatShiftLabel_(key)+(wasLocked?' unlocked':' locked for new enrollments'),'ok');
}
function refreshShiftSettings_(control){
  var selector=control?.hasAttribute('data-setting-switch')?'[data-setting-switch="'+control.dataset.settingSwitch+'"]':
    control?.hasAttribute('data-setting-shift-count')?'[data-setting-shift-count="'+control.dataset.settingShiftCount+'"]':'';
  setTimeout(function(){
    var settings=$('setShifts');
    if(!settings)return;
    var focused=control&&document.activeElement===control;
    settings.innerHTML=buildShiftsCard_();
    if(selector&&focused)settings.querySelector(selector)?.focus({preventScroll:true});
  },350);
}
function setShiftCount_(n,control){
  saveCfg('ShiftCount',String(n));
  refreshShiftSettings_(control);
}

// ─── Settings ───
function updateFestivalGreeting_(){
  renderFestivalGreeting_($('festivalGreeting'),cfg('festivaltheme','auto'),cfg('festivalenddate',''));
}
function saveFestivalSetting_(key,value){
  saveCfg(key,value);
  if(key==='FestivalTheme'&&value==='newyear'){
    var end=nextNewYearEnd_(new Date());
    $('festivalEndDate').value=end;
    saveCfg('FestivalEndDate',end,true);
  }
  updateFestivalSplash_(SLUG,cfg('festivaltheme','auto'),cfg('festivalenddate',''));
  updateFestivalGreeting_();
  renderFestivalPreview_();
}
function renderFestivalPreview_(){
  var mode=$('festivalTheme').value, end=$('festivalEndDate').value;
  var theme=mode==='auto'?'newyear':mode;
  $('festivalEndDate').disabled=mode==='auto'||mode==='off';
  var title=theme==='diwali'?'Happy Diwali':theme==='newyear'?'Happy New Year':'Theme off';
  $('festivalPreview').dataset.themeOption=theme;
  $('festivalPreviewIcon').textContent=theme==='diwali'?'🪔':'✨';
  $('festivalPreviewTitle').textContent=title;
  $('festivalPreviewStatus').textContent=mode==='auto'?'Shown automatically on January 1.':theme==='off'?'Pages use their regular appearance.':
    !festivalDateActive_(end,new Date())?'Ended on '+end:end?'Visible through '+end:'Visible until switched off.';
}
setInterval(function(){updateFestivalGreeting_();renderFestivalPreview_();},60000);

function renderSettings(){
  $('festivalTheme').value=cfg('festivaltheme','auto');
  $('festivalEndDate').value=cfg('festivalenddate','');
  renderFestivalPreview_();
  function row(label,hint,control){return '<div class="setting"><div class="desc"><div class="lab">'+E(label)+'</div>'+(hint?'<div class="hint">'+E(hint)+'</div>':'')+'</div>'+control+'</div>';}
  function tog(key,label,hint,def){return row(label,hint,settingsSwitch_(key,label,isYes(key,def)));}
  function input(type,key,label,hint,def){return row(label,hint,'<input type="'+type+'" aria-label="'+E(label)+'" value="'+E(cfg(key,def||''))+'" onchange="saveCfg(\''+E(key)+'\',this.value)">');}
  function txt(key,label,hint,def){return input('text',key,label,hint,def);}
  function template(key,label,hint,def){
    if(!standardSeatLayout)return txt(key,label,hint,def);
    return row(label,hint,'<textarea rows="4" aria-label="'+E(label)+'" onchange="saveCfg(\''+E(key)+'\',this.value)">\n'+E(cfg(key,def||''))+'</textarea>');
  }
  function num(key,label,hint,def){return input('number',key,label,hint,def);}
  function sel(key,label,opts,def){
    var cur=cfg(key,def||'');
    return row(label,'','<select aria-label="'+E(label)+'" onchange="saveCfg(\''+E(key)+'\',this.value)">'+opts.map(function(o){return '<option value="'+E(o)+'"'+(o===cur?' selected':'')+'>'+E(o)+'</option>';}).join('')+'</select>');
  }

  $('setShifts').innerHTML=buildShiftsCard_();

  $('setEnroll').innerHTML=
    tog('MaintenanceMode','🔧 Maintenance mode','Hides the enrollment form and shows a "Under Maintenance" page to students.','no')+
    txt('MaintenanceMessage','Maintenance message','Custom message shown to students. Leave blank for default.','')+
    txt('LibraryPhoto','Library photo (image URL)','Photo shown on the occupancy card on the dashboard. Paste an image link; leave blank to show the library logo instead.','')+
    txt('FacilitiesImage','Facilities banner (image URL)','Shown at the top of the enrollment page (AC, water, Wi-Fi etc.). Paste an image link, e.g. logo-study-point-facilities.svg. Leave blank for the default strip; type off to hide it.','')+
    tog('RequireApproval','Approval required','New enrollments stay Pending until you approve them.','yes')+
    tog('RequireStudentPhoto','Require student photo','','yes')+
    num('MaxPhotoMB','Max photo size (MB)','Up to 10 MB recommended max — Cloudinary free tier handles it fine.','4')+
    num('PhotoMinWidth','Min photo width (px)','','400')+
    num('PhotoMinHeight','Min photo height (px)','','400')+
    tog('RequireFatherName','Require father\'s name','','yes')+
    tog('RequireDOB','Require date of birth','','yes')+
    tog('RequireEmail','Require email','','yes')+
    tog('RequireAadhar','Require Aadhar','Off = optional. Validation still applies if filled.','no')+
    tog('RequirePreparation','Require preparation type','','yes')+
    tog('RequireExamDetails','Require exam details','','yes');

  var libPassMode=cfg('librarypassmode','no');
  $('setLibraryPass').innerHTML=
    '<div class="setting"><div class="desc"><div class="lab">Visibility on enrollment page</div><div class="hint">Hidden = not shown · Locked = shown but grayed out · Active = selectable by student</div></div>'+
      '<select onchange="saveCfg(\'LibraryPassMode\',this.value,true)" style="margin-left:10px">'+
        ['no','locked','yes'].map(function(v){return '<option value="'+v+'"'+(libPassMode===v?' selected':'')+'>'+{no:'Hidden',locked:'Locked (show grayed)',yes:'Active (student can select)'}[v]+'</option>';}).join('')+
      '</select></div>'+
    '<div class="setting"><div class="desc"><div class="lab">Label</div><div class="hint">Title shown on the enrollment card (e.g. "Library Pass")</div></div>'+
      '<input type="text" value="'+E(cfg('librarypasslabel','Library Pass'))+'" placeholder="Library Pass" onchange="saveCfg(\'LibraryPassLabel\',this.value)" style="margin-left:10px"></div>'+
    '<div class="setting"><div class="desc"><div class="lab">Amount (₹)</div><div class="hint">Add-on fee shown to the student</div></div>'+
      '<input type="number" value="'+E(cfg('librarypassprice','500'))+'" placeholder="500" onchange="saveCfg(\'LibraryPassPrice\',this.value)" style="margin-left:10px;width:90px;text-align:center"></div>'+
    '<div class="setting"><div class="desc"><div class="lab">Description</div><div class="hint">Short text shown below the title (optional)</div></div>'+
      '<input type="text" value="'+E(cfg('librarypassdesc',''))+'" placeholder="e.g. Includes reading room access" onchange="saveCfg(\'LibraryPassDesc\',this.value)" style="margin-left:10px"></div>';

  $('setReminders').innerHTML=
    tog('ReminderEnabled','Send expiry reminders','Daily cron — needs the trigger set up once.','yes')+
    sel('ReminderChannel','Channel',['email','whatsapp','sms','both','all'],'email')+
    num('ReminderHoursBefore','Hours before expiry','24 means: alert one day in advance','24')+
    txt('EmailSubject','Fee reminder subject','Vars: {name} {plan} {expiry} {shop}','Your {plan} at {shop} expires on {expiry}')+
    template('EmailTemplate','Fee reminder body','Vars: {name} {plan} {expiry} {seat} {shop} {renewLink}','Hi {name},\n\nYour {plan} at {shop} expires on {expiry}.\nSeat: {seat}\n\nPlease visit us to renew.\n{renewLink}\n\nThank you,\n{shop}')+
    txt('RenewalEmailSubject','Renewal email subject','Vars: {name} {plan} {expiry} {shop}','Time to renew your seat at {shop} 🎓')+
    txt('SMSApiKey','Fast2SMS API key','Paste from fast2sms.com → Developer (requires ₹100 recharge)','YOUR_FAST2SMS_API_KEY')+
    sel('SMSRoute','Fast2SMS route',['q','dlt','dlt_manual'],'q')+
    txt('SMSSenderId','SMS sender ID','6-character DLT-approved sender ID','FSTSMS')+
    txt('SMSTemplate','SMS template','Vars: {name} {plan} {expiry} {seat} {shop} {renewLink}','Hi {name}, your {plan} at {shop} expires on {expiry}. Please renew.')+
    template('WhatsAppTemplate','WhatsApp template','Vars: {name} {plan} {expiry} {seat} {shop} {amount} {payLink}','Hi {name}, your {plan} at {shop} expires on {expiry} (Seat {seat}).\n\nPlease pay {amount} to renew.\n{payLink}')+
    txt('WhatsAppGroupLink','WhatsApp group invite link','Shown to students after enrollment','https://chat.whatsapp.com/...')+
    txt('RenewLink','Renew link','URL students tap to re-enroll','https://storepro.in/enroll.html?store=')+
    txt('ShopkeeperName','Owner name','Shown as greeting on the dashboard header e.g. "Good morning, Amit"',/study\s*point/i.test(cfg('shopname',''))?'Kailash Rawat':'')+
    txt('ShopkeeperPhone','Owner phone','Used for test SMS/WA and shown in dashboard header','9999999999')+
    txt('ShopkeeperEmail','Owner email','','');

  $('setHistory').innerHTML=
    tog('ShowHistory','Show History section','Lets you see and restore deleted/expired members.','no')+
    num('ArchiveAfterDays','Auto-archive after (days)','Members deleted/expired more than this many days ago move to Members_Archive when you tap Archive.','365')+
    '<div class="setting"><div class="desc"><div class="lab">Revenue history backfill</div><div class="hint">Scans all members (including archive) and populates the Revenue_History sheet for past cycles. Run once to get historical data.</div></div>'+
    '<button class="btn" onclick="backfillRevenue_()">📊 Backfill</button></div>'+
    '<div class="setting"><div class="desc"><div class="lab">Re-snapshot last cycle</div><div class="hint">Deletes and re-computes the previous cycle\'s revenue row using current PaymentDates. Run this after updating payment dates for past members.</div></div>'+
    '<button class="btn" onclick="forceSnapshotCycle_()">🔄 Re-snapshot</button></div>'+
    '<div class="setting"><div class="desc"><div class="lab" style="color:#d97706">Restore wiped payments</div><div class="hint">One-time fix: restores TotalPaid for Active members where it was reset to 0 by a renewal. Reads from Members_Archive.</div></div>'+
    '<button class="btn" style="border-color:#d97706;color:#d97706" onclick="restorePayments_()">🔧 Restore</button></div>';

  $('archDays').textContent=cfg('archiveafterdays','365');

  var qrUrl=cfg('googlereviewqr','');
  $('setGoogleReviews').innerHTML=
    '<div style="padding:4px 0 10px;display:flex;flex-direction:column;gap:0">'+
      '<div class="setting"><div class="desc"><div class="lab">Google Review Link</div><div class="hint">Paste your Google Maps review URL. Sent in WhatsApp and email reminders.</div></div>'+
        '<input type="url" value="'+E(cfg('googlereviewlink',''))+'" placeholder="https://g.page/r/…/review" onchange="saveCfg(\'GoogleReviewLink\',this.value)" style="min-width:0;flex:1;margin-left:10px"></div>'+
      '<div class="setting"><div class="desc"><div class="lab">QR Code Image</div><div class="hint">Upload a QR image — shown on the enrollment success screen.</div></div>'+
        '<div style="display:flex;flex-direction:column;align-items:flex-end;gap:8px">'+
          (qrUrl?'<img src="'+E(qrUrl)+'" style="width:80px;height:80px;object-fit:contain;border-radius:10px;border:1px solid var(--line)" id="grQrPreview">':'<div id="grQrPreview" style="width:80px;height:80px;border:2px dashed var(--line-dk);border-radius:10px;display:flex;align-items:center;justify-content:center;color:var(--ink-4);font-size:22px">⭐</div>')+
          '<label style="cursor:pointer;background:var(--brand-bg);color:var(--brand);border:1.5px solid var(--brand);border-radius:8px;padding:6px 12px;font:600 12px var(--f)">'+
            '📤 Upload QR<input type="file" accept="image/*" style="display:none" onchange="uploadGoogleQR(this)">'+
          '</label>'+
          (qrUrl?'<button onclick="saveCfg(\'GoogleReviewQR\',\'\');renderSettings()" style="appearance:none;border:none;background:none;color:var(--err-dk);font-size:11px;cursor:pointer;font-weight:600">Remove</button>':'')+
        '</div>'+
      '</div>'+
    '</div>';

  $('setPinSection').innerHTML=
    '<div style="padding:14px 0 6px">'+
      '<div style="font-size:12px;color:var(--ink-3);margin-bottom:16px;line-height:1.55">'+
        'Your PIN is stored as a secure hash inside the Apps Script — it is <b>never readable from the sheet</b>. '+
        'Change it here anytime.'+
      '</div>'+
      '<div style="display:flex;flex-direction:column;gap:10px;max-width:320px">'+
        '<div><label for="pinOld" class="pin-setting-label">Current PIN</label>'+
          '<input type="password" id="pinOld" placeholder="Enter current PIN" maxlength="8" inputmode="numeric" style="width:100%;border:1.5px solid var(--line-dk);border-radius:10px;padding:10px 12px;font:inherit;font-size:14px;outline:none;transition:.15s" onfocus="this.style.borderColor=\'var(--brand)\'" onblur="this.style.borderColor=\'var(--line-dk)\'">'+
        '</div>'+
        '<div><label for="pinNew" class="pin-setting-label">New PIN</label>'+
          '<input type="password" id="pinNew" placeholder="4–8 digits" maxlength="8" inputmode="numeric" style="width:100%;border:1.5px solid var(--line-dk);border-radius:10px;padding:10px 12px;font:inherit;font-size:14px;outline:none;transition:.15s" onfocus="this.style.borderColor=\'var(--brand)\'" onblur="this.style.borderColor=\'var(--line-dk)\'">'+
        '</div>'+
        '<div><label for="pinConfirm" class="pin-setting-label">Confirm New PIN</label>'+
          '<input type="password" id="pinConfirm" placeholder="Repeat new PIN" maxlength="8" inputmode="numeric" style="width:100%;border:1.5px solid var(--line-dk);border-radius:10px;padding:10px 12px;font:inherit;font-size:14px;outline:none;transition:.15s" onfocus="this.style.borderColor=\'var(--brand)\'" onblur="this.style.borderColor=\'var(--line-dk)\'">'+
        '</div>'+
        '<button onclick="changePinFn()" style="appearance:none;border:none;background:var(--brand);color:#fff;padding:12px;border-radius:12px;font:700 14px var(--F);cursor:pointer;transition:.15s">🔐 Update PIN</button>'+
        '<div id="pinMsg" role="status" style="font-size:12px;min-height:18px"></div>'+
      '</div>'+
    '</div>';
}

function uploadGoogleQR(input){
  var f=input.files&&input.files[0];if(!f)return;
  var prev=document.getElementById('grQrPreview');
  if(prev)prev.style.opacity='.4';
  var url='https://api.cloudinary.com/v1_1/storepro/image/upload';
  var fd=new FormData();fd.append('file',f);fd.append('upload_preset','storepro_products');
  fetch(url,{method:'POST',body:fd})
    .then(function(r){return r.json()})
    .then(function(d){
      if(!d.secure_url)throw new Error('Upload failed');
      saveCfg('GoogleReviewQR',d.secure_url);
      toast('QR uploaded ✓','ok');
      setTimeout(renderSettings,600);
    })
    .catch(function(){toast('Upload failed','err');if(prev)prev.style.opacity='1'});
}

function changePinFn(){
  var oldPin=($('pinOld').value||'').trim();
  var newPin=($('pinNew').value||'').trim();
  var conf=($('pinConfirm').value||'').trim();
  var msg=$('pinMsg');
  if(!oldPin||!newPin||!conf){msg.style.color='var(--err)';msg.textContent='All three fields are required.';return}
  if(!/^\d{4,8}$/.test(newPin)){msg.style.color='var(--err)';msg.textContent='New PIN must be 4–8 digits.';return}
  if(newPin!==conf){msg.style.color='var(--err)';msg.textContent='New PIN and confirmation do not match.';return}
  msg.style.color='var(--ink-3)';msg.textContent='Updating…';
  sendCmd({action:'changePin',oldPin:oldPin,newPin:newPin},function(res){
    if(res&&res.ok){
      msg.style.color='var(--ok)';msg.textContent='✓ PIN updated. You will need to re-login next time.';
      $('pinOld').value='';$('pinNew').value='';$('pinConfirm').value='';
    } else {
      msg.style.color='var(--err)';msg.textContent=res&&res.error?res.error:'Failed — check your current PIN.';
    }
  });
}

function toggleCfg(key,el){
  var newVal=el.classList.contains('on')?'no':'yes';
  el.classList.toggle('on',newVal==='yes');
  if(el.hasAttribute('aria-checked'))el.setAttribute('aria-checked',String(newVal==='yes'));
  config[key.toLowerCase().replace(/\s+/g,'')]=newVal;
  saveCfg(key,newVal,true);
  if(/EnableShifts|EnableFullDay|ShiftCount|SeatCapacity|SeatPrefix|SeatGridCols|ShowHistory|Floor/i.test(key)){
    if(!standardSeatLayout){renderOccupancy();renderSeats();}
    renderHistoryBlock();
  }
}
function saveCfg(key,value,silent){
  config[key.toLowerCase().replace(/\s+/g,'')]=value;
  if(standardSeatLayout&&/^(enableshifts|enablefullday|shiftcount|shift[1-4](label|time)|fulldaylabel|seatcapacity|seatprefix|seatgridcols|lockedshifts)$/i.test(key))renderSeats();
  sendCmd({action:'updateConfig',key:String(key),value:String(value)},function(){if(!silent)toast('Saved ✓','ok')});
}

function renderHistoryBlock(){
  if(!isYes('showhistory')){$('pgHistoryBlock').style.display='none';return}
  $('pgHistoryBlock').style.display='block';
  var rows=deletedMembers();
  if(!rows.length){$('histList').innerHTML='<div class="empty">No deleted or expired members yet.</div>';return}
  $('histList').innerHTML='<div class="nc-list">'+
    rows.map(function(m,i){
      var st=(m.status||'').toLowerCase();
      var av=_ncColors[i%_ncColors.length];
      var meta=[m.seat,m.plan].filter(Boolean).map(E).join(' · ');
      var ed=parseMD_(m.expirydate);
      return '<div class="nc-row" onclick="openMemberSheet(\''+E(m.memberid)+'\')">'+
        '<div class="nc-av" style="background:'+av+'22;color:'+av+'">'+E(ini(m.name))+'</div>'+
        '<div class="nc-body"><div class="nc-top"><div class="nc-name">'+E(m.name||'Unknown')+'</div><span class="nc-st '+(st==='deleted'?'unpaid':'partial')+'">'+E(m.status)+'</span></div>'+
        (meta?'<div class="nc-meta">'+meta+'</div>':'')+'</div>'+
        '<div class="nc-right"><div class="nc-amt-sub" style="margin:0">'+(ed?fmtMD_(ed)+' '+ed.getFullYear():'')+'</div></div>'+
      '</div>';
    }).join('')+
  '</div>';
}

// ─── Sheet ───
var _sheetOpener=null;
function syncSheetViewport_(){
  var sheet=$('sheet'),viewport=window.visualViewport;
  var shrunk=!!viewport&&sheet.classList.contains('show')&&viewport.scale===1&&viewport.height<window.innerHeight-2;
  sheet.toggleAttribute('data-viewport-shrunk',shrunk);
  if(!shrunk)return;
  sheet.style.setProperty('--sheet-viewport-height',viewport.height+'px');
  sheet.style.setProperty('--sheet-viewport-bottom',Math.max(0,window.innerHeight-viewport.height-viewport.offsetTop)+'px');
}
if(standardSeatLayout&&window.visualViewport){
  window.visualViewport.addEventListener('resize',syncSheetViewport_);
  window.visualViewport.addEventListener('scroll',syncSheetViewport_);
}
function openSheet(view){
  var sheet=$('sheet');
  if(!sheet.classList.contains('show'))_sheetOpener=document.activeElement;
  if(view&&(standardSeatLayout||view==='edit')){
    sheet.dataset.sheetView=view;
    sheet.removeAttribute('aria-label');
    sheet.setAttribute('aria-labelledby',view+'SheetTitle');
  }else if(sheet.hasAttribute('data-sheet-view')){
    delete sheet.dataset.sheetView;
    sheet.removeAttribute('aria-labelledby');
    sheet.setAttribute('aria-label','Details');
  }
  if(document.documentElement.dataset.layout==='bookmax')document.body.classList.add('bookmax-sheet-open');
  sheet.classList.add('show');$('sheetBg').classList.add('show');
  if(standardSeatLayout&&window.visualViewport)syncSheetViewport_();
  sheet.scrollTop=0;
  sheet.querySelector('.sheet-close-btn')?.focus({preventScroll:true});
}
function closeSheet(){
  $('sheet').classList.remove('show');$('sheetBg').classList.remove('show');openMemberId='';
  if(standardSeatLayout&&window.visualViewport)syncSheetViewport_();
  document.body.classList.remove('bookmax-sheet-open');
  if(_sheetOpener&&_sheetOpener.focus&&document.contains(_sheetOpener))try{_sheetOpener.focus()}catch(e){}
  _sheetOpener=null;
}
document.addEventListener('keydown',function(e){
  var sh=$('sheet');
  if(sh&&sh.classList.contains('show')){
    if(e.key==='Escape'){e.preventDefault();closeSheet();return}
    if(e.key==='Tab'){
      var f=[].slice.call(sh.querySelectorAll('button,[href],input,select,textarea,[tabindex]:not([tabindex="-1"])')).filter(function(x){return !x.disabled&&x.offsetParent!==null});
      if(!f.length)return;
      var first=f[0],last=f[f.length-1];
      if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}
      else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}
      else if(!sh.contains(document.activeElement)){e.preventDefault();first.focus()}
    }
    return;
  }
  if((e.key==='Enter'||e.key===' ')&&e.target&&e.target.getAttribute&&e.target.getAttribute('onclick')&&!/^(BUTTON|A|INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)){
    e.preventDefault();e.target.click();
  }
});
function a11yEnhance_(){
  var els=document.querySelectorAll('[onclick]:not([tabindex]):not(button):not(a):not(input):not(select):not(textarea)');
  for(var i=0;i<els.length;i++){
    var el=els[i];
    if(el.id==='sheetBg'||el.classList.contains('sheet-bg'))continue;
    el.setAttribute('tabindex','0');
    if(!el.getAttribute('role'))el.setAttribute('role',el.classList.contains('tab')?'tab':'button');
  }
}
var _a11yT=null;
function a11yQueue_(){clearTimeout(_a11yT);_a11yT=setTimeout(a11yEnhance_,250)}
if(window.MutationObserver)new MutationObserver(a11yQueue_).observe(document.body,{childList:true,subtree:true});
a11yQueue_();

function openSeatSheet(seatId){
  if(standardSeatLayout){renderStandardSeatSheet_(seatId,seatAssignments_().get(seatId.toUpperCase())||[]);return;}
  var occ=holdingMembers().filter(function(m){return m.seat===seatId});
  if(occ.length===1){openMemberSheet(occ[0].memberid);return}
  var n=Math.min(4,Math.max(1,parseInt(cfg('shiftcount','2'),10)||2));
  var enableFull=isYes('enablefullday','yes');
  var totalSlots=n+(enableFull?1:0);
  var occChips='';
  if(occ.length){
    occChips='<div class="seat-occupancy"><span class="seat-occ-chip"><span class="seat-occ-dot"></span>'+occ.length+' / '+totalSlots+' shifts used</span></div>';
  }
  var body='<div class="seat-sheet-head"><h3>'+E(seatId)+'</h3><div class="sub">'+(occ.length?occ.length+' member'+(occ.length>1?'s':'')+' on this seat':'This seat is currently free')+
    '</div>'+occChips+'</div>';
  if(!occ.length){
    body+='<div class="seat-empty-action"><span class="big">🪑</span><div>No one is assigned to this seat yet.<br>Enroll a member or reassign an existing one here.</div></div>'+
      '<div style="margin:16px 0 8px;display:flex;justify-content:center">'+
        '<button onclick="toggleBlockSeat(\''+E(seatId)+'\');closeSheet()" style="background:#fff;border:1.5px solid var(--line);color:var(--ink-2);padding:10px 18px;border-radius:12px;font:600 13px var(--F);cursor:pointer;display:flex;align-items:center;gap:6px">🚫 Block this seat</button>'+
      '</div>';
  } else {
    body+=occ.map(function(m){
      var d=daysToExpiry(m);
      var status=(m.status||'').toLowerCase();
      var cls=status==='pending'?'pending':(d!=null&&d<0?'expired':(d!=null&&d<=7?'expiring':''));
      var shiftLbl=(m.shift||'').toUpperCase()==='FULL'?'☀️ '+cfg('fulldaylabel','Full Day'):(m.shift?shiftIcon_(parseInt(m.shift.slice(1),10)||1,cfg('shift'+m.shift.slice(1)+'label',''))+' '+cfg('shift'+m.shift.slice(1)+'label',m.shift):'—');
      var pill='';
      if(status==='pending'&&(d==null||d>=0)){pill='<span class="sc-pill hold">⏳ Pending</span>'}
      else if(d!=null&&d<0){pill='<span class="sc-pill err">Expired '+Math.abs(d)+'d ago</span>'}
      else if(d!=null&&d<=7){pill='<span class="sc-pill warn">'+d+'d left</span>'}
      else if(d!=null){pill='<span class="sc-pill ok">'+d+'d left</span>'}
      var details=[m.phone?'Phone '+E(m.phone):'',m.expirydate?'Expires '+E(fmtDate(m.expirydate)):''].filter(Boolean);
      var phoneLine=details.length?'<div class="meta" style="margin-top:1px">'+details.join(' · ')+'</div>':'';
      return '<div class="seat-shift-card '+cls+'" onclick="openMemberSheet(\''+E(m.memberid)+'\')">'+
        '<div class="av">'+(m.photourl?'<img src="'+E(m.photourl)+'" style="width:100%;height:100%;object-fit:cover;border-radius:inherit">':E(ini(m.name)))+'</div>'+
        '<div class="body"><div class="nm">'+E(m.name)+'</div>'+
        '<div class="meta"><b>'+E(shiftLbl)+'</b>'+(m.plan?' · '+E(m.plan):'')+'</div>'+
        phoneLine+
        pill+'</div>'+
        '<div class="chev">›</div></div>';
    }).join('');
  }
  $('sheetBody').innerHTML=body;openSheet();
}

function renderStandardSeatSheet_(seatId,roster){
  var locked=lockedShiftKeys_(),blocked=blockedSeats(),hold=blocked[seatId.toUpperCase()];
  var slots=seatShiftSlots_(seatId,roster,blocked,bookableSeatShifts_(locked));
  var available=slots.filter(function(slot){return !slot.members.length&&!slot.hold;});
  var currency=cfg('currency','₹');
  var bookings=slots.filter(function(slot){return slot.members.length||slot.hold;}).map(function(slot){
    var students=slot.members.map(function(member){
      var name=member.name||'Member',days=daysToExpiry(member),payment=payInfo(member);
      var pending=(member.status||'').toLowerCase()==='pending';
      var tone=days!=null&&days<0?'expired':pending?'pending':days!=null&&days<=7?'expiring':'active';
      var expiry=days==null?'Expiry not set':days<0?'Expired '+Math.abs(days)+'d ago':days===0?'Expires today':days+'d left';
      var fee=payment.isDue?revenueReportMoney_(payment.due,currency)+' due':payment.settled>0?'Paid':'Fee not set';
      return '<button type="button" class="seat-dialog-member '+tone+'" data-summary-member="'+E(member.memberid||'')+'">'+
        '<span class="seat-dialog-avatar" aria-hidden="true">'+(member.photourl?'<img src="'+E(member.photourl)+'" alt="">':E(ini(name)))+'</span>'+
        '<span class="seat-dialog-student"><strong>'+E(name)+'</strong><span>'+E(member.plan||'Plan not set')+'</span>'+
        (member.phone?'<span>Phone '+E(member.phone)+'</span>':'')+'</span>'+
        '<span class="seat-dialog-facts"><span class="seat-dialog-status">'+E(expiry)+'</span>'+
        (member.expirydate?'<span>'+E(fmtDate(member.expirydate))+'</span>':'')+
        (pending?'<span>Pending approval</span>':'')+'<span class="'+(payment.isDue?'fee-due':'')+'">'+fee+'</span></span>'+
        '<span class="seat-dialog-arrow" aria-hidden="true">'+ico_('arrow-right',15)+'</span></button>';
    }).join('');
    return '<div class="seat-dialog-shift">'+seatShiftHeading_(slot.shift,locked)+(slot.hold?seatHoldHtml_(seatId,slot.shift,slot.hold):'')+students+'</div>';
  }).join('');
  var isEmpty=!roster.length&&!hold&&!bookings;
  var status=roster.length?'Occupied':isEmpty?'Fully free':'Reserved';
  var openShifts=available.filter(function(slot){return slot.shift!=='FULL';}).length;
  var availability=hold?(roster.length?'Seat reserved':''):openShifts?openShifts+' free '+(openShifts===1?'shift':'shifts'):
    available.length?seatShiftLabel_('FULL')+' available':!isEmpty||isYes('enableshifts','yes')?'No free shifts':'';
  $('sheetBody').innerHTML='<header class="seat-dialog-head" data-seat-id="'+E(seatId)+'"><div><h2 id="seatSheetTitle">Seat '+E(seatId)+'</h2><p>'+
    (roster.length?roster.length+' '+(roster.length===1?'member assigned':'members assigned'):'No members assigned')+'</p></div>'+
    '<div class="seat-dialog-counts"><strong>'+status+'</strong>'+(availability?'<small>'+E(availability)+'</small>':'')+'</div></header>'+
    '<div class="seat-dialog-body">'+(hold?seatHoldHtml_(seatId,'',hold):'')+bookings+
    availableSeatShiftsHtml_(seatId,available)+
    (isEmpty?'<button type="button" class="seat-free-action" data-seat-open="'+E(seatId)+'" data-seat-free>'+ico_('plus',14)+'Enroll or reserve seat</button>':'')+
    '</div>';
  openSheet('seat');
}

function openMemberSheet(memberId){
  openMemberId=memberId;
  var m=members.filter(function(x){return x.memberid===memberId})[0];
  if(!m){toast('Member not found','err');return}
  var d=daysToExpiry(m);
  var status=(m.status||'').toLowerCase();
  var dTxt=d==null?'—':d<0?(Math.abs(d)+' days ago'):(d+' days');
  var badgeCls='active';if(d!=null&&d<0)badgeCls='expired';else if(status==='pending')badgeCls='pending';else if(status==='deleted'||status==='rejected')badgeCls='deleted';
  var badgeLabel=d!=null&&d<0?'Expired':status==='pending'?'Pending':status==='deleted'?'Deleted':status==='rejected'?'Rejected':'Active';
  var shiftLbl=(m.shift||'').toUpperCase()==='FULL'?cfg('fulldaylabel','Full Day'):(m.shift?cfg('shift'+m.shift.slice(1)+'label',m.shift):'');
  var hasPhone=!!(m.phone||'').replace(/\D/g,'');
  var phoneRaw=(m.phone||'').replace(/\D/g,'');
  var cur=cfg('currency','₹');
  var paidAmt=parseFloat(m.totalpaid||'0')||0;
  var discAmt=parseFloat(m.discount||'0')||0;
  var totalSettledAmt=paidAmt+discAmt;
  var planObj=m.plan?plans.filter(function(p){return (p.name||p.plan||'')===m.plan})[0]:null;
  var planPrice=planObj?parseFloat(String(planObj.price||'0').replace(/[^\d.]/g,''))||0:0;
  var planDur=planObj?(planObj.duration||planObj.unit||''):'';

  // ─── SVG icons ───
  var I_EDIT='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4 12.5-12.5z"/></svg>';
  var I_CAL='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M8 2v4M16 2v4"/></svg>';
  var I_SEAT='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="9" width="14" height="9" rx="1"/><path d="M7 9V7a2 2 0 012-2h6a2 2 0 012 2v2M8 18v2M16 18v2"/></svg>';
  var I_CLOCK='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
  var I_WARN='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.3 3.6L1.8 18a2 2 0 001.7 3h17a2 2 0 001.7-3L13.7 3.6a2 2 0 00-3.4 0z"/><path d="M12 9v4M12 17h.01"/></svg>';
  var I_PHONE='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.9v3a2 2 0 01-2.2 2 19.8 19.8 0 01-8.6-3.1 19.5 19.5 0 01-6-6 19.8 19.8 0 01-3.1-8.7A2 2 0 014.1 2h3a2 2 0 012 1.7c.1.9.3 1.8.6 2.7a2 2 0 01-.5 2.1L8.1 9.9a16 16 0 006 6l1.4-1.1a2 2 0 012.1-.5c.9.3 1.8.5 2.7.6a2 2 0 011.7 2z"/></svg>';
  var I_WA='<svg viewBox="0 0 24 24" fill="currentColor"><path d="M17.5 14.4c-.3-.1-1.7-.9-2-1-.3-.1-.5-.1-.6.1l-.9 1.1c-.2.2-.3.2-.6.1-1.5-.7-2.5-1.3-3.5-3-.3-.5.3-.4.8-1.4.1-.2 0-.3 0-.5l-1-2.3c-.2-.6-.5-.5-.7-.5h-.5c-.2 0-.5.1-.8.4-1.1 1-1.1 2.5-1.1 2.6.1.2 1.1 3.3 4.2 5 2 1 2.5 1 3.4.9.6 0 1.7-.7 2-1.4.2-.6.2-1.2.2-1.3-.1-.1-.3-.2-.6-.3z"/><path d="M12 2a10 10 0 00-8.6 15l-1.4 4 4.1-1.3A10 10 0 1012 2zm0 18a8 8 0 01-4.1-1.1l-.3-.2-2.4.8.8-2.4-.2-.3A8 8 0 1112 20z"/></svg>';
  var I_RENEW='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 11-2.6-6.4M21 3v5h-5"/></svg>';
  var I_BELL='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 01-3.4 0"/></svg>';
  var I_DOC='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><path d="M14 2v6h6M9 13l2 2 4-4"/></svg>';
  var I_TRASH='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4a2 2 0 012-2h4a2 2 0 012 2v2M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6"/></svg>';
  var I_CHECK='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg>';
  var I_MAIL='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/></svg>';

  // ─── Header ───
  var avContent=m.photourl?'<img src="'+E(m.photourl)+'" alt="">':E(ini(m.name));
  var header='<div class="msh-hd">'+
    '<div class="msh-av">'+avContent+'</div>'+
    '<div class="msh-info">'+
      '<h2 class="msh-name" id="memberSheetTitle">'+E(m.name||'Member details')+'</h2>'+
      '<div class="msh-meta">'+E(m.memberid||'—')+(m.phone?' · '+E(m.phone):'')+'</div>'+
      '<span class="msh-badge '+badgeCls+'">'+E(badgeLabel)+'</span>'+
    '</div>'+
    '<button type="button" class="msh-edit" onclick="openEditMember(\''+E(memberId)+'\')">'+I_EDIT+' Edit</button>'+
  '</div>';

  // ─── Key facts (compact strip) ───
  var totalDays=0;
  if(m.startdate&&m.expirydate){var s=new Date(m.startdate),e2=new Date(m.expirydate);totalDays=Math.round((e2-s)/(86400000))||1}
  var pct=totalDays>0&&d!=null?Math.max(0,Math.min(100,Math.round((totalDays-Math.max(0,d))/totalDays*100))):0;
  var expColor=d==null?'var(--brand-dk)':d<0?'var(--err-dk)':d<=7?'var(--warn-dk)':'var(--brand-dk)';
  var pinfo=payInfo(m);
  var feeColor=pinfo.settled===0?'var(--err-dk)':pinfo.isDue?'var(--warn-dk)':'var(--ok-dk)';
  var payDateRaw=m.paymentdate||m.paymentDate||'';
  var feeVal=pinfo.settled===0?'Unpaid':cur+Math.round(pinfo.paid||pinfo.settled).toLocaleString('en-IN');
  var feeSub=pinfo.settled===0?(pinfo.price?cur+pinfo.price.toLocaleString('en-IN')+' due':'not paid'):pinfo.isDue?'Partial · '+cur+Math.round(pinfo.due).toLocaleString('en-IN')+' due':'Paid'+(payDateRaw?' · '+fmtDate(payDateRaw):'');
  function mhFact(lbl,val,sub,clr,extra){
    return '<div class="mh-fact"><div class="mh-fl">'+lbl+'</div><div class="mh-fv"'+(clr?' style="color:'+clr+'"':'')+'>'+val+'</div>'+(sub?'<div class="mh-fs">'+sub+'</div>':'')+(extra||'')+'</div>';
  }
  var facts='<div class="mh-facts">'+
    mhFact('Plan',E(m.plan||'—'),E(planDur),'')+
    mhFact('Seat',E(m.seat||'—'),E(shiftLbl||''),'')+
    mhFact('Expires',d==null?'—':d<0?Math.abs(d)+'d ago':d===0?'Today':d+'d left',E(fmtDate(m.expirydate)||''),expColor,totalDays>0?'<div class="mh-bar"><i style="width:'+pct+'%;background:'+expColor+'"></i></div>':'')+
    mhFact('Fee',E(feeVal),E(feeSub),feeColor)+
  '</div>';

  // ─── Status-specific actions (pending / deleted) ───
  var statusActs='';
  if(status==='pending'&&(d==null||d>=0)){
    statusActs='<div class="msh-pend-acts" style="margin-top:10px">'+
      '<button class="approve" onclick="approveMember(\''+E(memberId)+'\')">'+I_CHECK+' Approve enrollment</button>'+
      '<button class="reject" onclick="rejectMember(\''+E(memberId)+'\')">✕ Reject</button>'+
    '</div>';
  } else if(status==='deleted'||status==='rejected'){
    statusActs='<div class="msh-restore" style="margin-top:10px"><button onclick="restoreMember()">'+I_RENEW+' Restore as active</button></div>';
  }

  // ─── Action bar (active members only) ───
  var primaryActs='';
  if(status==='active'||status==='expired'){
    primaryActs='<div class="mh-acts">'+
      (hasPhone?'<button class="mh-act call" onclick="location.href=\'tel:'+phoneRaw+'\'">'+I_PHONE+' Call</button>':'')+
      (hasPhone?'<button class="mh-act wa" onclick="location.href=\'https://wa.me/'+(phoneRaw.length===10?'91':'')+phoneRaw+'\'">'+I_WA+' WhatsApp</button>':'')+
      (status==='active'?'<button class="mh-act primary" onclick="openRenewMember(\''+E(memberId)+'\')">'+I_RENEW+' Renew</button>':'')+
    '</div>';
  }

  // ─── Reminders + manage (all visible) ───
  var remindSec='',manageSec='',testLink='';
  if(status==='active'||status==='expired'){
    var idq='\''+E(memberId)+'\'';
    var feeWa=hasPhone?'<button class="mh-chip" onclick="waRenew('+idq+')">'+I_WA+' WhatsApp</button>':'';
    var feeEm=m.email?'<button class="mh-chip" onclick="sendFeeReminderEmail('+idq+')">'+I_MAIL+' Email</button>':'';
    var renWa=hasPhone?'<button class="mh-chip" onclick="waRenewal('+idq+')">'+I_WA+' WhatsApp</button>':'';
    var renEm=m.email?'<button class="mh-chip" onclick="sendRenewalEmail('+idq+')">'+I_MAIL+' Email</button>':'';
    var grpFee=(feeWa||feeEm)?'<div class="mh-grp"><div class="mh-grp-l">'+I_BELL+' Fee reminder</div><div class="mh-grp-b">'+feeWa+feeEm+'</div></div>':'';
    var grpRen=(renWa||renEm)?'<div class="mh-grp"><div class="mh-grp-l">'+I_RENEW+' Renewal reminder</div><div class="mh-grp-b">'+renWa+renEm+'</div></div>':'';
    remindSec=(grpFee||grpRen)?'<section class="mh-sec"><h3 class="mh-sec-h">Reminders</h3><div class="mh-grps">'+grpFee+grpRen+'</div></section>':'';
    manageSec='<section class="mh-sec"><h3 class="mh-sec-h">Payment &amp; membership</h3><div class="mh-tools">'+
      '<button class="mh-tool" onclick="quickMarkPaid('+idq+')">'+(pinfo.settled?I_DOC+' Update payment':I_CHECK+' Mark paid')+'</button>'+
      (pinfo.settled?'<button class="mh-tool" onclick="openReceipt_('+idq+')">'+I_DOC+' Fee receipt</button>':'')+
      '<button class="mh-tool" onclick="openExtendDate()">'+I_CAL+' Set expiry</button>'+
      '<button class="mh-tool" onclick="reassignPrompt()">'+I_SEAT+' Reassign seat</button>'+
      '<button class="mh-tool danger" onclick="deleteMember()">'+I_TRASH+' Delete</button>'+
    '</div></section>';
    testLink='<button class="mh-link" onclick="testArchiveSnapshot('+idq+')" title="Saves this record to Members_Archive without changing anything">Test archive (admin)</button>';
  }

  // ─── Details (compact two-column grid) ───
  function kv(lbl,valHtml,wide){return '<div class="mh-kv'+(wide?' wide':'')+'"><div class="mh-kl">'+E(lbl)+'</div><div class="mh-kvv">'+valHtml+'</div></div>';}
  var payDetail=pinfo.settled===0?cur+'0 — not paid':(discAmt?cur+paidAmt.toLocaleString('en-IN')+' paid + '+cur+discAmt.toLocaleString('en-IN')+' discount':cur+paidAmt.toLocaleString('en-IN')+' for '+E(m.plan||'plan'))+(payDateRaw?' · '+E(fmtDate(payDateRaw)):'');
  var cells='';
  cells+=kv('Start date',E(fmtDate(m.startdate)||'—'));
  cells+=kv('Payment',payDetail);
  if(m.lastremindersent)cells+=kv('Last reminder',E(m.lastremindersent));
  if(m.phone)cells+=kv('Phone',E(m.phone));
  if(m.email)cells+=kv('Email','<a href="mailto:'+E(m.email)+'">'+E(m.email)+'</a>');
  if(m.fathername)cells+=kv('Father\'s name',E(m.fathername));
  if(m.dob)cells+=kv('Date of birth',E(fmtDate(m.dob)));
  if(m.preparation)cells+=kv('Preparation',E(m.preparation));
  if(m.examdetails)cells+=kv('Exam details',E(m.examdetails));

  var aadharNum=m.aadhar||'';
  var aadharPhoto=m.aadharphotourl||'';
  var notesPhotoMatch=(m.notes||'').match(/AadharPhoto:\s*(https?:\/\/\S+)/);
  if(notesPhotoMatch)aadharPhoto=notesPhotoMatch[1];
  if(aadharNum||aadharPhoto){
    var fmtAadhar=aadharNum.length===12?aadharNum.replace(/(\d{4})(\d{4})(\d{4})/,'$1 $2 $3'):aadharNum;
    cells+=kv('Aadhar',(fmtAadhar?E(fmtAadhar):'')+(aadharPhoto?' <a href="'+E(aadharPhoto)+'" target="_blank" rel="noopener">View photo</a>':''));
  }
  if(hasLibPass(m)){
    var libPassAmt=parseFloat(String(cfg('librarypassprice','500')).replace(/[^\d.]/g,''))||0;
    cells+=kv('Add-on',E(cfg('librarypasslabel','Library Pass'))+' · '+cur+libPassAmt.toLocaleString('en-IN'));
  }
  var notesText=(m.notes||'').replace(/AadharPhoto:\s*https?:\/\/\S+/g,'').replace(/\[Library Pass opted\]/g,'').trim();
  if(notesText)cells+=kv('Notes',E(notesText),true);
  var detailsSec='<section class="mh-sec"><h3 class="mh-sec-h">Member details</h3><div class="mh-grid">'+cells+'</div></section>';

  var enrolledAt='<div class="m-enrolled-at">'+(m.enrolledat?'Enrolled '+E(fmtDate(m.enrolledat)):'')+(testLink?(m.enrolledat?' · ':'')+testLink:'')+'</div>';

  $('sheetBody').innerHTML=header+'<div class="msh-body">'+facts+statusActs+primaryActs+remindSec+manageSec+detailsSec+enrolledAt+'</div>';
  openSheet('member');
}

function openMemberMore_(btn,memberId){
  closeSeatMenu_();
  var m=members.filter(function(x){return x.memberid===memberId})[0];
  if(!m)return;
  openMemberId=memberId;
  var status=(m.status||'').toLowerCase();
  var hasPhone=!!(m.phone||'').replace(/\D/g,'');
  var settled=payInfo(m).settled;
  var menu=document.createElement('div');
  menu.className='sb-menu';menu.id='seatMenu';menu.setAttribute('role','menu');
  function head(t){var h=document.createElement('div');h.className='mi-head';h.textContent=t;menu.appendChild(h);}
  function sep(){var x=document.createElement('div');x.className='mi-sep';menu.appendChild(x);}
  function add(label,fn,cls){var b=document.createElement('button');b.textContent=label;b.setAttribute('role','menuitem');if(cls)b.className=cls;b.onclick=function(e){e.stopPropagation();closeSeatMenu_();fn();};menu.appendChild(b);}
  if(hasPhone||m.email){
    head('Fee reminder');
    if(hasPhone)add('WhatsApp',function(){waRenew(memberId)});
    if(m.email)add('Email',function(){sendFeeReminderEmail(memberId)});
    sep();
    head('Renewal reminder');
    if(hasPhone)add('WhatsApp',function(){waRenewal(memberId)});
    if(m.email)add('Email',function(){sendRenewalEmail(memberId)});
    sep();
  }
  head('Payment');
  add(settled?'Update payment':'Mark paid',function(){quickMarkPaid(memberId)});
  if(settled)add('Fee receipt',function(){openReceipt_(memberId)});
  sep();
  head('Manage');
  if(typeof openMemberCheckIn_==='function')add('Record check-in',function(){openMemberCheckIn_(memberId)});
  add('Set expiry date',function(){openExtendDate()});
  add('Reassign seat',function(){reassignPrompt()});
  add('Delete member',function(){deleteMember()},'danger');
  add('Test archive (admin)',function(){testArchiveSnapshot(memberId)},'muted');
  document.body.appendChild(menu);
  var r=btn.getBoundingClientRect();
  var w=menu.offsetWidth,h=menu.offsetHeight;
  var left=Math.min(window.innerWidth-w-8,Math.max(8,r.right-w));
  var top=r.bottom+4;if(top+h>window.innerHeight-8)top=Math.max(8,r.top-h-4);
  menu.style.left=left+'px';menu.style.top=top+'px';
}

function mshDrow(ic,lbl,val){
  return '<div class="msh-drow"><div class="msh-drow-ic">'+ic+'</div><div class="msh-drow-tx"><div class="msh-drow-l">'+E(lbl)+'</div><div class="msh-drow-v">'+E(val)+'</div></div></div>';
}
function mshDrowAct(ic,lbl,val,actTxt,actJs){
  return '<div class="msh-drow"><div class="msh-drow-ic">'+ic+'</div><div class="msh-drow-tx"><div class="msh-drow-l">'+E(lbl)+'</div><div class="msh-drow-v">'+E(val)+'</div></div><button class="msh-drow-act" onclick="'+actJs+'">'+actTxt+'</button></div>';
}

// Icon-prefixed data row. When href is supplied the row becomes tappable (e.g. tel: links).
function iconRow(icon,lbl,val,href){
  if(!val)return '';
  var cls=href?' tappable':'';
  var open=href?'<a href="'+E(href)+'" style="display:contents;color:inherit;text-decoration:none">':'';
  var close=href?'</a>':'';
  var chev=href?'<span class="m-chev">›</span>':'';
  return '<div class="m-row'+cls+'">'+open+
    '<div class="m-ic">'+icon+'</div>'+
    '<div class="m-text"><div class="m-lbl">'+E(lbl)+'</div><div class="m-val">'+E(val)+'</div></div>'+
    chev+close+
  '</div>';
}

function currentMember(){return members.filter(function(m){return m.memberid===openMemberId})[0]}

var _editPhotoURL='';
function openEditMember(memberId){
  var m=members.filter(function(x){return x.memberid===memberId})[0];
  if(!m)return;
  openMemberId=memberId;
  _editPhotoURL=m.photourl||'';
  var n=Math.min(4,Math.max(1,parseInt(cfg('shiftcount','2'),10)||2));
  var cur=cfg('currency','₹');
  function option(value,label,selected){
    return '<option value="'+E(value)+'"'+(value===selected?' selected':'')+'>'+E(label)+'</option>';
  }
  function options(choices,current,emptyLabel){
    var value=current||'';
    var existing=choices.some(function(choice){return choice[0]===value;});
    return (existing?'':option(value,value?value+' · Current':emptyLabel,value))+
      choices.map(function(choice){return option(choice[0],choice[1],value);}).join('');
  }
  var shifts=Array.from({length:n},function(_,i){var key='S'+(i+1);return [key,seatShiftLabel_(key)];});
  if(isYes('enablefullday'))shifts.push(['FULL',seatShiftLabel_('FULL')]);
  var shiftOpts=options(shifts,m.shift,'Choose a shift');
  var planOpts=options(plans.filter(function(p){return p.name||p.plan;}).map(function(p){
    var nm=p.name||p.plan;
    var price=parseFloat(String(p.price||'0').replace(/[^\d.]/g,''))||0;
    var dur=p.duration||p.unit||'';
    return [nm,nm+(dur?' · '+dur:'')+(price?' · '+cur+price:'')];
  }),m.plan,'Choose a plan');
  var seatOpts=option('','Unassigned',m.seat||'');
  var floors=openFloors_(),matchedSeat=false, floorOpts='';
  floors.forEach(function(f){
    if(floors.length>1)floorOpts+='<optgroup label="'+E(f.name)+'">';
    for(var s=1;s<=f.count;s++){
      var sid=floorSeatId_(f,s);
      if(m.seat===sid)matchedSeat=true;
      floorOpts+=option(sid,sid,m.seat);
    }
    if(floors.length>1)floorOpts+='</optgroup>';
  });
  if(m.seat&&!matchedSeat)seatOpts+=option(m.seat,m.seat+' · Current',m.seat);
  seatOpts+=floorOpts;
  var thumbInner=m.photourl?'<img src="'+E(m.photourl)+'" alt="">':E(ini(m.name));
  function field(id,label,control){
    return '<div class="ef-field"><label class="ef-label" for="'+id+'">'+E(label)+'</label>'+control+'</div>';
  }
  function input(id,label,value,attributes){
    return field(id,label,'<input id="'+id+'" value="'+E(value||'')+'" '+(attributes||'')+'>');
  }
  $('sheetBody').innerHTML=
    '<form class="m-edit-form" id="editMemberForm" novalidate>'+
      '<header class="m-edit-head"><h2 id="editSheetTitle">Edit member</h2><p>'+E(m.name||memberId)+'</p></header>'+
      '<div class="m-edit-grid"><div class="m-edit-column">'+
        '<section class="m-edit-panel"><h3>Profile and contact</h3>'+
          '<div class="ef-photo-row">'+
            '<div class="ef-photo-thumb" id="efThumb" aria-hidden="true">'+thumbInner+'</div>'+
            '<div class="ef-photo-info"><strong>Profile photo</strong><p class="ef-photo-hint" id="efPhotoHint">Image up to 6 MB</p></div>'+
            '<button type="button" class="ef-photo-btn" aria-describedby="efPhotoHint">'+ico_('camera',15)+'Change photo</button>'+
            '<input type="file" id="efPhotoInput" accept="image/*" hidden onchange="onEfProfilePhoto(this)">'+
            '<progress class="ef-upload-bar" id="efPhotoBar" max="100" aria-label="Photo upload" hidden></progress>'+
            '<p class="ef-photo-status" id="efPhotoStatus" role="status"></p>'+
          '</div>'+
          input('ef-name','Full name *',m.name,'aria-required="true"')+
          input('ef-phone','Phone',m.phone,'type="tel"')+
          input('ef-email','Email',m.email,'type="email"')+
        '</section>'+
        '<section class="m-edit-panel"><h3>Personal and study details</h3>'+
          '<div class="ef-row">'+input('ef-father','Father\'s name',m.fathername)+input('ef-dob','Date of birth',m.dob,'type="date"')+'</div>'+
          input('ef-aadhar','Aadhaar number',m.aadhar,'inputmode="numeric"')+
          '<div class="ef-row">'+input('ef-prep','Preparation for',m.preparation)+input('ef-exam','Exam details',m.examdetails)+'</div>'+
        '</section></div><div class="m-edit-column">'+
        '<section class="m-edit-panel"><h3>Membership</h3>'+
          field('ef-plan','Plan','<select id="ef-plan">'+planOpts+'</select>')+
          '<div class="ef-row">'+field('ef-shift','Shift','<select id="ef-shift">'+shiftOpts+'</select>')+
            field('ef-seat','Seat','<select id="ef-seat">'+seatOpts+'</select>')+'</div>'+
        '</section>'+
        '<section class="m-edit-panel"><h3>Payment</h3><div class="ef-row">'+
          input('ef-paid','Amount paid ('+cur+')',m.totalpaid||'0','type="number" min="0" inputmode="decimal" oninput="efUpdateTotal()"')+
          input('ef-discount','Discount ('+cur+')',m.discount||'0','type="number" min="0" inputmode="decimal" oninput="efUpdateTotal()"')+'</div>'+
          input('ef-paydate','Payment date',m.paymentdate||m.paymentDate,'type="date"')+
          '<div class="ef-settled"><label for="ef-total">Total settled</label><output id="ef-total" for="ef-paid ef-discount"></output></div>'+
        '</section><div class="m-edit-panel">'+
          field('ef-notes','Notes','<textarea id="ef-notes" rows="3">'+E(m.notes||'')+'</textarea>')+
        '</div></div></div>'+
      '<footer class="m-edit-actions">'+
        '<p class="ef-edit-status" id="efEditStatus" role="status"></p>'+
        '<button type="button" class="ef-cancel">Cancel</button>'+
        '<button type="submit" class="ef-save">Save changes</button>'+
      '</footer>'+
    '</form>';
  var editor=$('editMemberForm');
  editor.onsubmit=function(event){event.preventDefault();saveEditMember(memberId);};
  editor.querySelector('.ef-cancel').onclick=function(){openMemberSheet(memberId);};
  editor.querySelector('.ef-photo-btn').onclick=function(){$('efPhotoInput').click();};
  efUpdateTotal();
  openSheet('edit');
  if(standardSeatLayout){
    var shiftSelect=$('ef-shift'),seatSelect=$('ef-seat');
    var bySeat=seatAssignments_(),blocked=blockedSeats(),locked=lockedShiftKeys_();
    function updateSeatLabels(){
      Array.from(seatSelect.options).forEach(function(item){
        var seat=item.value;
        if(!seat||(seat===m.seat&&!matchedSeat))return;
        var id=seat.toUpperCase();
        var roster=(bySeat.get(id)||[]).filter(function(member){return member.memberid!==memberId;});
        var status=seat===m.seat&&shiftSelect.value===(m.shift||'')?'Current':
          bookingSeatStatus_(id,shiftSelect.value,roster,blocked,locked);
        item.textContent=seat+' · '+status;
      });
    }
    shiftSelect.addEventListener('change',updateSeatLabels);
    updateSeatLabels();
  }
}

function onEfProfilePhoto(input){
  var f=input.files&&input.files[0];if(!f)return;
  var editor=input.form,status=$('efPhotoStatus'),bar=$('efPhotoBar');
  var photo=editor.querySelector('.ef-photo-btn'),save=editor.querySelector('.ef-save');
  if(save.disabled)return;
  if(!/^image\//.test(f.type||'')||f.size>6*1024*1024){
    status.textContent=!/^image\//.test(f.type||'')?'Choose an image file.':'Choose an image under 6 MB.';
    input.value='';
    return;
  }
  function finish(message){
    bar.hidden=true;
    status.textContent=message;
    photo.disabled=save.disabled=false;
    input.value='';
  }
  status.textContent='Uploading photo…';
  bar.removeAttribute('value');
  bar.hidden=false;
  photo.disabled=save.disabled=true;
  var url='https://api.cloudinary.com/v1_1/storepro/image/upload';
  var fd=new FormData();fd.append('file',f);fd.append('upload_preset','storepro_products');
  fd.append('folder','storepro/'+(SLUG||'unknown')+'/student-photos');
  var x=new XMLHttpRequest();x.open('POST',url);
  x.upload.onprogress=function(e){if(e.lengthComputable)bar.value=Math.round(e.loaded/e.total*100);};
  x.onload=function(){
    if(editor!==$('editMemberForm')||!$('sheet').classList.contains('show'))return;
    try{
      var resp=JSON.parse(x.responseText||'{}');
      if(x.status>=200&&x.status<300&&resp.secure_url){
        _editPhotoURL=resp.secure_url;
        $('efThumb').innerHTML='<img src="'+E(resp.secure_url)+'" alt="">';
        finish('Photo ready. Save changes to update it.');
      }else finish('Photo upload failed. Try again.');
    }catch(e){finish('Photo upload failed. Try again.');}
  };
  x.onerror=function(){finish('Photo upload failed. Check your connection and try again.');};
  x.send(fd);
}

function saveEditMember(memberId){
  var editor=$('editMemberForm'),status=$('efEditStatus');
  var btn=editor.querySelector('.ef-save'),photo=editor.querySelector('.ef-photo-btn');
  if(btn.disabled)return;
  var name=$('ef-name').value.trim();
  if(!name){status.textContent='Enter the member’s full name.';$('ef-name').focus();return;}
  status.textContent='';
  btn.disabled=photo.disabled=true;
  btn.textContent='Saving…';
  var params={
    action:'updateMember',
    memberId:String(memberId),
    name:String(name),
    phone:String(($('ef-phone').value||'').replace(/\D/g,'')),
    email:String(($('ef-email').value||'').trim()),
    fatherName:String(($('ef-father').value||'').trim()),
    dob:String($('ef-dob').value||''),
    aadhar:String(($('ef-aadhar').value||'').replace(/\D/g,'')),
    plan:String($('ef-plan').value||''),
    shift:String($('ef-shift').value||''),
    seat:String($('ef-seat').value||''),
    totalPaid:String(($('ef-paid').value||'0').trim()),
    discount:String(($('ef-discount').value||'0').trim()),
    paymentDate:String(($('ef-paydate').value||'').trim()),
    photoURL:String(_editPhotoURL||''),
    preparation:String(($('ef-prep').value||'').trim()),
    examDetails:String(($('ef-exam').value||'').trim()),
    notes:String(($('ef-notes').value||'').trim())
  };
  var editPayDate=params.paymentDate||'';
  sendCmd(params,function(res){
    if(res!=='updated'){
      status.textContent=res&&res.hint||res&&res.error||'Save could not be confirmed. Please try again.';
      btn.disabled=photo.disabled=false;
      btn.textContent='Save changes';
      return;
    }
    toast('Saved ✓','ok');
    gviz(SHEET_ID,'Members',function(rm){
      if(rm)members=parseRows(rm);
      renderActive();renderPending();renderOccupancy();renderSeats();
      if(editor===$('editMemberForm')&&$('sheet').classList.contains('show'))openMemberSheet(memberId);
    });
    autoUpdateCycleRevenue_(editPayDate);
  },true);
}

function efUpdateTotal(){
  var p=parseFloat(($('ef-paid')||{value:'0'}).value)||0;
  var d=parseFloat(($('ef-discount')||{value:'0'}).value)||0;
  var t=$('ef-total');if(t)t.value=cfg('currency','₹')+(p+d).toLocaleString('en-IN',{maximumFractionDigits:2});
}

function updatePayTotal(){
  var p=parseFloat((document.getElementById('pm-paid')||{value:'0'}).value)||0;
  var d=parseFloat((document.getElementById('pm-discount')||{value:'0'}).value)||0;
  var el=document.getElementById('pm-total');
  if(el)el.textContent=cfg('currency','₹')+(p+d).toLocaleString('en-IN');
}

function savePayModal(memberId){
  var paidEl=document.getElementById('pm-paid');
  var discEl=document.getElementById('pm-discount');
  var dateEl=document.getElementById('pm-paydate');
  var amt=parseFloat((paidEl?paidEl.value:'0').replace(/[^\d.]/g,''));
  var disc=parseFloat((discEl?discEl.value:'0').replace(/[^\d.]/g,''));
  if(isNaN(amt)||amt<0){toast('Invalid amount','err');return}
  if(isNaN(disc)||disc<0){toast('Invalid discount','err');return}
  var payDate=dateEl?dateEl.value:'';
  var modal=document.getElementById('pay-modal');if(modal)modal.remove();
  var params={action:'updateMember',memberId:String(memberId),totalPaid:String(amt),discount:String(disc)};
  if(payDate)params.paymentDate=payDate;
  sendCmd(params,function(res){
    if(res&&res.error){toast(res.hint||'Save failed','err');return}
    toast('Payment updated ✓','ok');
    gviz(SHEET_ID,'Members',function(rm){
      if(rm)members=parseRows(rm);
      renderActive();renderPending();renderOccupancy();renderSeats();
      openMemberSheet(memberId);
    });
    autoUpdateCycleRevenue_(payDate);
  });
}

function autoUpdateCycleRevenue_(payDate){
  if(!payDate)return;
  var cycle=billingCycle_();
  // Only re-snapshot if payDate is in a PAST cycle (not current)
  var pd=new Date(payDate);
  if(isNaN(pd))return;
  if(pd>=cycle.start)return; // current or future cycle — snapshotCycle will handle it
  sendCmd({action:'resnapshotCycleForDate',date:payDate},function(res){
    if(res&&res.updated){
      toast('Revenue updated for '+res.label+' ✓','ok');
      _revHistLoaded=false;
      loadRevHistory_(function(){renderRevTrend_();});
    }
  });
}

function quickMarkPaid(memberId){
  var m=members.filter(function(x){return x.memberid===memberId})[0];if(!m)return;
  var cur=cfg('currency','₹');
  var existingPaid=parseFloat(m.totalpaid||'0')||0;
  var existingDisc=parseFloat(m.discount||'0')||0;
  var existing=document.getElementById('pay-modal');if(existing)existing.remove();
  var existingDate=m.paymentdate||m.paymentDate||todayISO();
  var modal=document.createElement('div');
  modal.id='pay-modal';
  modal.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px';
  modal.innerHTML=
    '<div style="background:#fff;border-radius:16px;padding:24px;width:100%;max-width:360px;box-shadow:0 8px 40px rgba(0,0,0,.18)">'+
      '<div style="font-size:16px;font-weight:700;color:#111;margin-bottom:18px">'+(existingPaid||existingDisc?'Update Payment':'Mark Paid')+'</div>'+
      '<div style="margin-bottom:12px">'+
        '<label style="font-size:12px;font-weight:600;color:#666;display:block;margin-bottom:4px">Amount Paid ('+cur+')</label>'+
        '<input id="pm-paid" type="number" min="0" value="'+existingPaid+'" oninput="updatePayTotal()" style="width:100%;padding:9px 12px;border:1.5px solid #e5e7eb;border-radius:8px;font-size:15px;font-weight:600;box-sizing:border-box">'+
      '</div>'+
      '<div style="margin-bottom:12px">'+
        '<label style="font-size:12px;font-weight:600;color:#666;display:block;margin-bottom:4px">Discount ('+cur+')</label>'+
        '<input id="pm-discount" type="number" min="0" value="'+existingDisc+'" oninput="updatePayTotal()" style="width:100%;padding:9px 12px;border:1.5px solid #e5e7eb;border-radius:8px;font-size:15px;font-weight:600;box-sizing:border-box">'+
      '</div>'+
      '<div style="margin-bottom:14px">'+
        '<label style="font-size:12px;font-weight:600;color:#666;display:block;margin-bottom:4px">Payment Date <span style="font-size:10px;color:#94a3b8;font-weight:400">— when cash was received</span></label>'+
        '<input id="pm-paydate" type="date" value="'+existingDate+'" style="width:100%;padding:9px 12px;border:1.5px solid #e5e7eb;border-radius:8px;font-size:14px;font-weight:600;box-sizing:border-box;color:#334155">'+
      '</div>'+
      '<div style="background:#f0fdf4;border-radius:8px;padding:10px 14px;margin-bottom:18px;display:flex;justify-content:space-between;align-items:center">'+
        '<span style="font-size:12px;color:#166534;font-weight:600">Total Settled</span>'+
        '<span id="pm-total" style="font-size:17px;font-weight:800;color:#16a34a">'+cur+(existingPaid+existingDisc).toLocaleString('en-IN')+'</span>'+
      '</div>'+
      '<div style="display:flex;gap:8px">'+
        '<button onclick="document.getElementById(\'pay-modal\').remove()" style="flex:1;padding:10px;border:1.5px solid #e5e7eb;border-radius:8px;background:#fff;font-size:14px;font-weight:600;cursor:pointer;color:#555">Cancel</button>'+
        '<button onclick="savePayModal(\''+memberId+'\')" style="flex:1;padding:10px;border:none;border-radius:8px;background:var(--brand-dk);color:#fff;font-size:14px;font-weight:700;cursor:pointer">Save</button>'+
      '</div>'+
    '</div>';
  document.body.appendChild(modal);
  modal.addEventListener('click',function(e){if(e.target===modal)modal.remove()});
  var inp=document.getElementById('pm-paid');if(inp){inp.focus();inp.select()}
}

var _welcomeMemberId='';
function approveMember(id){
  var mid=id||openMemberId;
  var snap=members.filter(function(x){return x.memberid===mid})[0]||null;
  toast('Approving…');
  sendCmd({action:'approveMember',memberId:String(mid)},function(res){
    if(res&&res.error){toast(res.hint||'Failed to approve','err');return}
    toast('Approved ✓','ok');closeSheet();
    _welcomeMemberId=String(mid);
    openWelcomeModal(snap);
    reloadAll();
  });
}
function openWelcomeModal(snap){
  var m=snap||(members.filter(function(x){return x.memberid===_welcomeMemberId})[0]||null);
  var shop=cfg('shopname','Library');
  var waGroup=cfg('whatsappgrouplink','')||cfg('whatsappgroup','')||cfg('grouplink','');
  var cur=cfg('currency','₹');
  var name=m?m.name||'Student':'Student';
  var plan=m?m.plan||'':'';
  var expiry=m?fmtDate(m.expirydate)||'':'';
  var paidAmt=m?parseFloat(m.totalpaid||'0')||0:0;
  var planObj=plan?plans.filter(function(p){return (p.name||p.plan||'')===plan})[0]:null;
  var planPrice=planObj?parseFloat(String(planObj.price||'0').replace(/[^\d.]/g,''))||0:0;
  var feeAmt=paidAmt>0?paidAmt:planPrice;
  var msg=
    '🎉 *Welcome to '+shop+'!*\n\n'+
    'Dear *'+name+'*, your enrollment has been *confirmed*.\n\n'+
    '┈┈┈┈┈┈┈┈┈┈┈┈┈┈\n'+
    (plan?'📋 *Plan:* '+plan+'\n':'')+
    (feeAmt>0?'💰 *Fee:* '+cur+feeAmt+'\n':'')+
    (expiry?'📅 *Valid till:* '+expiry+'\n':'')+
    '┈┈┈┈┈┈┈┈┈┈┈┈┈┈\n\n'+
    (waGroup?'💬 *Join our group:* '+waGroup+'\n\n':'')+
    'See you soon! 😊\n*'+shop+'*'+
    (cfg('googlereviewlink','')?'\n\n⭐ *Enjoying '+shop+'? Leave us a Google Review:*\n'+cfg('googlereviewlink',''):'');
  document.getElementById('welcomeMsg').value=msg;
  document.getElementById('welcomeModal').style.display='flex';
}
function closeWelcomeModal(){
  document.getElementById('welcomeModal').style.display='none';
}
function sendWelcomeWA(){
  var m=members.filter(function(x){return x.memberid===_welcomeMemberId})[0];
  var phone=m?String(m.phone||'').replace(/\D/g,''):'';
  if(phone.length===10)phone='91'+phone;
  var msg=document.getElementById('welcomeMsg').value;
  if(phone)open('https://wa.me/'+phone+'?text='+encodeURIComponent(msg),'_blank');
  closeWelcomeModal();
}
function rejectMember(id){
  var mid=id||openMemberId;
  toast('Rejecting…');
  sendCmd({action:'rejectMember',memberId:String(mid)},function(res){
    if(res&&res.error){toast(res.hint||'Failed to reject','err');return}
    toast('Rejected','ok');closeSheet();reloadAll();
  });
}
function callMember(){var m=currentMember();if(m&&m.phone)location.href='tel:'+m.phone}
function waBirthday(e,phone,name,msg){e.stopPropagation();e.preventDefault();openWAPreview(phone,name,msg);}
var _waPendingPhone='';
function openWAPreview(phone,name,msg){
  _waPendingPhone=phone;
  document.getElementById('wapRecipient').textContent=name||'Member';
  document.getElementById('wapPhoneRow').innerHTML='📱 <span>'+phone.replace(/^91/,'+91 ')+'</span>';
  document.getElementById('wapText').value=msg;
  document.getElementById('waPreviewBg').classList.add('show');
  setTimeout(function(){document.getElementById('wapText').style.height='auto';document.getElementById('wapText').style.height=document.getElementById('wapText').scrollHeight+'px';},50);
}
function closeWAPreview(){document.getElementById('waPreviewBg').classList.remove('show')}
function sendWAPreview(){
  var msg=document.getElementById('wapText').value;
  if(_waPendingPhone&&msg)open('https://wa.me/'+_waPendingPhone+'?text='+encodeURIComponent(msg),'_blank');
  closeWAPreview();
}

function waMember(){
  var m=currentMember();if(!m||!m.phone)return;
  var phone=String(m.phone).replace(/\D/g,'');if(phone.length===10)phone='91'+phone;
  var d=daysToExpiry(m);var dTxt=d==null?'soon':d<0?(Math.abs(d)+' days ago'):('in '+d+' days');
  var msg='Hi '+m.name+', this is '+cfg('shopname','our library')+'. Your '+(m.plan||'plan')+' expires '+dTxt+(m.expirydate?' ('+fmtDate(m.expirydate)+')':'')+'.';
  openWAPreview(phone,m.name,msg);
}
function waRenew(memberId){
  var m=members.filter(function(x){return x.memberid===memberId})[0];if(!m||!m.phone)return;
  var phone=String(m.phone).replace(/\D/g,'');if(phone.length===10)phone='91'+phone;
  var shop=cfg('shopname','Library');
  var waGroup=cfg('whatsappgrouplink','');
  var msg=
    '📚 *Fee Reminder — '+shop+'*\n\n'+
    'Dear *'+m.name+'*,\n\n'+
    'We hope you\'re enjoying your time at '+shop+'. 😊\n\n'+
    'We kindly request you to please clear your library fee at your earliest convenience so that your membership continues smoothly without any interruption.\n\n'+
    'प्रिय *'+m.name+'*, हम आशा करते हैं कि आप '+shop+' में अच्छा समय बिता रहे हैं। 😊\n\n'+
    'कृपया जल्द से जल्द अपनी लाइब्रेरी फीस जमा करें ताकि आपकी सदस्यता बिना किसी रुकावट के जारी रह सके।\n\n'+
    'धन्यवाद / Thank you,\n*'+shop+'*';
  if(waGroup)msg+='\n\n💬 Group: '+waGroup;
  var reviewLink=cfg('googlereviewlink','');
  if(reviewLink)msg+='\n\n⭐ *Enjoying '+shop+'? Leave us a review:*\n'+reviewLink;
  openWAPreview(phone,m.name,msg);
}
function waRenewal(memberId){
  var m=members.filter(function(x){return x.memberid===memberId})[0];if(!m||!m.phone)return;
  var phone=String(m.phone).replace(/\D/g,'');if(phone.length===10)phone='91'+phone;
  var shop=cfg('shopname','Library');
  var waGroup=cfg('whatsappgrouplink','');
  var defaultTpl=
    '🎓 *Time to Renew — '+shop+'*\n\n'+
    'Hi *{name}* 👋\n\n'+
    'Your *{plan}* membership is expiring on *{expiry}*.\n'+
    'Don\'t lose your seat — renew now and keep your momentum going! 💪\n\n'+
    '┈┈┈┈┈┈┈┈┈┈┈┈┈┈\n'+
    '📋 *Plan:* {plan}\n'+
    '🪑 *Seat:* {seat}\n'+
    '📅 *Expires:* {expiry}\n'+
    '┈┈┈┈┈┈┈┈┈┈┈┈┈┈\n\n'+
    'See you soon! 😊\n*{shop}*';
  var msg=defaultTpl
    .replace(/\{name\}/g,m.name||'')
    .replace(/\{plan\}/g,m.plan||'')
    .replace(/\{expiry\}/g,fmtDate(m.expirydate)||'')
    .replace(/\{seat\}/g,m.seat||'—')
    .replace(/\{shop\}/g,shop);
  if(waGroup)msg+='\n\n💬 Group: '+waGroup;
  var reviewLink2=cfg('googlereviewlink','');
  if(reviewLink2)msg+='\n\n⭐ *Enjoying '+shop+'? Leave us a review:*\n'+reviewLink2;
  openWAPreview(phone,m.name,msg);
}
var _rnwPlan='';

function openRenewMember(memberId){
  var m=members.filter(function(x){return x.memberid===memberId})[0];if(!m)return;
  _rnwPlan=m.plan||'';
  var todayISO_=todayISO();
  var cur=cfg('currency','₹');
  var planCards=plans.map(function(p,i){
    var nm=p.name||p.plan||'';if(!nm)return '';
    var price=parseFloat(String(p.price||'0').replace(/[^\d.]/g,''))||0;
    var mrp=parseFloat(String(p.mrp||'0').replace(/[^\d.]/g,''))||0;
    var dur=p.duration||p.unit||'';
    var sel=_rnwPlan===nm;
    var isLocked=!!p.locked;
    return '<div class="rnw-plan'+(sel?' sel':'')+(isLocked?' rnw-locked':'')+'" onclick="rnwPickPlan('+i+')" style="'+(isLocked?'opacity:.6':'')+'">'+
      '<div style="flex:1;min-width:0">'+
        '<div style="font-size:13px;font-weight:700;color:var(--ink);display:flex;align-items:center;gap:5px">'+E(nm)+(isLocked?'<span style="font-size:10px;background:#fee2e2;color:#dc2626;border-radius:4px;padding:1px 5px;font-weight:700">🔒 Locked</span>':'')+'</div>'+
        (dur?'<div style="font-size:11px;color:var(--ink-3);margin-top:2px">'+E(dur)+'</div>':'')+
      '</div>'+
      '<div style="display:flex;align-items:center;gap:8px;flex-shrink:0">'+
        '<div style="font-size:13px;font-weight:700;color:var(--brand);white-space:nowrap">'+cur+price+(mrp&&mrp>price?' <s style="font-weight:400;color:var(--ink-3);font-size:11px">'+cur+mrp+'</s>':'')+'</div>'+
        '<button onclick="event.stopPropagation();togglePlanLock('+i+')" title="'+(isLocked?'Unlock plan':'Lock plan — hides from enrollment')+'" style="appearance:none;border:1px solid var(--line-dk);background:'+(isLocked?'#fee2e2':'#f1f5f9')+';border-radius:6px;padding:3px 7px;font-size:12px;cursor:pointer;color:'+(isLocked?'#dc2626':'var(--ink-3)')+';">'+(isLocked?'🔒':'🔓')+'</button>'+
      '</div>'+
    '</div>';
  }).join('');
  var selPlanObj=_rnwPlan?plans.filter(function(p){return (p.name||p.plan||'')===_rnwPlan})[0]:null;
  var defExpiry=selPlanObj?efComputeExpiry_(todayISO_,selPlanObj):'';
  $('sheetBody').innerHTML=
    '<div style="padding:18px 2px 24px">'+
      '<div style="font-size:16px;font-weight:800;color:var(--ink);letter-spacing:-.3px;margin-bottom:4px">🔄 Renew Membership</div>'+
      '<div style="font-size:12px;color:var(--ink-2);margin-bottom:16px">'+E(m.name)+'</div>'+
      '<div style="font-size:11px;font-weight:700;color:var(--ink-3);text-transform:uppercase;letter-spacing:.06em;margin-bottom:8px">Select plan</div>'+
      '<div id="rnwPlanCards" style="display:flex;flex-direction:column;gap:7px;margin-bottom:18px">'+planCards+'</div>'+
      '<div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:8px">'+
        '<div>'+
          '<div style="font-size:11px;font-weight:700;color:var(--ink-3);text-transform:uppercase;letter-spacing:.06em;margin-bottom:6px">New start date</div>'+
          '<input type="date" id="rnwStart" value="'+todayISO_+'" onchange="rnwRecalc()" '+
            'style="width:100%;padding:11px 12px;border:1.5px solid var(--brand);border-radius:12px;font:600 14px var(--F);color:var(--ink);background:#fff;outline:none;box-sizing:border-box;-webkit-appearance:none">'+
        '</div>'+
        '<div>'+
          '<div style="font-size:11px;font-weight:700;color:var(--ink-3);text-transform:uppercase;letter-spacing:.06em;margin-bottom:6px">New expiry date</div>'+
          '<input type="date" id="rnwExpiry" value="'+defExpiry+'" '+
            'style="width:100%;padding:11px 12px;border:1.5px solid var(--line-dk);border-radius:12px;font:600 14px var(--F);color:var(--ink);background:#fff;outline:none;box-sizing:border-box;-webkit-appearance:none">'+
        '</div>'+
      '</div>'+
      '<div style="font-size:11px;color:var(--ink-3);margin-bottom:14px">Expiry auto-fills from plan duration — edit freely if needed.</div>'+
      '<div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:8px">'+
        '<div>'+'<div style="font-size:11px;font-weight:700;color:var(--ink-3);text-transform:uppercase;letter-spacing:.06em;margin-bottom:6px">Amount paid now</div>'+'<input type="number" id="rnwPaid" placeholder="0" inputmode="decimal" style="width:100%;padding:11px 12px;border:1.5px solid var(--line-dk);border-radius:12px;font:600 14px var(--F);color:var(--ink);background:#fff;outline:none;box-sizing:border-box">'+'</div>'+
        '<div>'+'<div style="font-size:11px;font-weight:700;color:var(--ink-3);text-transform:uppercase;letter-spacing:.06em;margin-bottom:6px">Discount</div>'+'<input type="number" id="rnwDisc" placeholder="0" inputmode="decimal" style="width:100%;padding:11px 12px;border:1.5px solid var(--line-dk);border-radius:12px;font:600 14px var(--F);color:var(--ink);background:#fff;outline:none;box-sizing:border-box">'+'</div>'+
      '</div>'+
      '<div style="margin-bottom:6px">'+'<div style="font-size:11px;font-weight:700;color:var(--ink-3);text-transform:uppercase;letter-spacing:.06em;margin-bottom:6px">Payment date</div>'+'<input type="date" id="rnwPayDate" value="'+todayISO_+'" inputmode="text" style="width:100%;padding:11px 12px;border:1.5px solid var(--line-dk);border-radius:12px;font:600 14px var(--F);color:var(--ink);background:#fff;outline:none;box-sizing:border-box">'+'</div>'+
      '<div style="font-size:11px;color:var(--ink-3);margin-bottom:22px">Leave amount empty if not paid yet — record it later with the Pay button.</div>'+
      '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">'+
        '<button onclick="openMemberSheet(\''+E(memberId)+'\')" style="background:#fff;border:1.5px solid var(--line);color:var(--ink-2);padding:14px;border-radius:14px;font:700 14px var(--F);cursor:pointer">Cancel</button>'+
        '<button onclick="saveRenewMember(\''+E(memberId)+'\')" style="background:linear-gradient(135deg,#16a34a,#15803d);color:#fff;border:none;padding:14px;border-radius:14px;font:700 14px var(--F);cursor:pointer">🔄 Renew</button>'+
      '</div>'+
    '</div>';
  openSheet();
}

function rnwPickPlan(i){
  var p=plans[i];if(!p)return;
  var nm=p.name||p.plan||'';
  _rnwPlan=nm;
  document.querySelectorAll('.rnw-plan').forEach(function(el,idx){
    el.classList.toggle('sel',idx===i);
  });
  rnwRecalc();
}

function rnwRecalc(){
  var start=$('rnwStart').value;if(!start)return;
  var planObj=_rnwPlan?plans.filter(function(p){return (p.name||p.plan||'')===_rnwPlan})[0]:null;
  if(planObj){$('rnwExpiry').value=efComputeExpiry_(start,planObj)}
}

function saveRenewMember(memberId){
  var start=$('rnwStart').value;
  var expiry=$('rnwExpiry').value;
  if(!start){toast('Pick a start date','err');return}
  if(!expiry){toast('Pick an expiry date','err');return}
  if(expiry<=start){toast('Expiry must be after start date','err');return}
  var params={action:'renewMember',memberId:String(memberId),startDate:start,expiryDate:expiry+' 23:59:59'};
  if(_rnwPlan)params.plan=_rnwPlan;
  params.totalPaid=($('rnwPaid').value||'0');
  params.discount=($('rnwDisc').value||'0');
  params.paymentDate=($('rnwPayDate').value||'');
  sendCmd(params,function(res){
    if(res!=='updated'){toast(res&&res.hint||res&&res.error||'Renewal could not be confirmed.','err');return}
    toast('Renewed ✓','ok');
    gviz(SHEET_ID,'Members',function(rm){
      if(rm)members=parseRows(rm);
      renderActive();renderPending();renderOccupancy();renderSeats();
      openMemberSheet(memberId);
    });
  },true);
}

function togglePlanLock(i){
  var p=plans[i];if(!p)return;
  var nm=p.name||p.plan||'';if(!nm)return;
  var newLocked=!p.locked;
  sendCmd({action:'lockPlan',planName:nm,locked:newLocked?'yes':'no'},function(res){
    if(res&&res.error){toast(res.hint||'Failed','err');return}
    p.locked=newLocked;
    toast((newLocked?'🔒 '+nm+' locked':'🔓 '+nm+' unlocked'),'ok');
    var mid=openMemberId;
    var m=members.filter(function(x){return x.memberid===mid})[0];
    if(m)openRenewMember(mid);
  });
}

function openExtendDate(){
  var m=currentMember();if(!m)return;
  var today=new Date();
  var todayStr=today.getFullYear()+'-'+String(today.getMonth()+1).padStart(2,'0')+'-'+String(today.getDate()).padStart(2,'0');
  var minDate=todayStr;
  var curExp=m.expirydate?m.expirydate.slice(0,10):'';
  var defaultDate=curExp&&curExp>todayStr?curExp:todayStr;
  var cur=cfg('currency','₹');
  var curExpFmt=curExp?fmtDate(curExp):'—';
  $('sheetBody').innerHTML=
    '<div style="padding:18px 2px 24px">'+
      '<div style="font-size:16px;font-weight:800;color:var(--ink);letter-spacing:-.3px;margin-bottom:18px">Set expiry date</div>'+
      '<div style="background:var(--bg);border:1px solid var(--line);border-radius:12px;padding:14px 16px;margin-bottom:18px;display:flex;align-items:center;justify-content:space-between">'+
        '<div style="font-size:12px;color:var(--ink-3);font-weight:600;text-transform:uppercase;letter-spacing:.06em">Current expiry</div>'+
        '<div style="font-size:14px;font-weight:700;color:var(--ink)">'+E(curExpFmt)+'</div>'+
      '</div>'+
      '<div style="margin-bottom:6px;font-size:11px;font-weight:700;color:var(--ink-3);text-transform:uppercase;letter-spacing:.06em">New expiry date</div>'+
      '<input type="date" id="extDatePicker" min="'+minDate+'" value="'+defaultDate+'" '+
        'style="width:100%;padding:13px 14px;border:1.5px solid var(--brand);border-radius:12px;font:600 15px var(--F);color:var(--ink);background:#fff;outline:none;box-sizing:border-box;-webkit-appearance:none">'+
      '<div style="font-size:11px;color:var(--ink-3);margin-top:8px">Membership will expire at 11:59 PM on the selected date.</div>'+
      '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:22px">'+
        '<button onclick="openMemberSheet(\''+E(m.memberid)+'\')" style="background:#fff;border:1.5px solid var(--line);color:var(--ink-2);padding:14px;border-radius:14px;font:700 14px var(--F);cursor:pointer">Cancel</button>'+
        '<button onclick="saveExtendDate(\''+E(m.memberid)+'\')" style="background:var(--brand);color:#fff;border:none;padding:14px;border-radius:14px;font:700 14px var(--F);cursor:pointer">Save date</button>'+
      '</div>'+
    '</div>';
  openSheet();
}
function saveExtendDate(memberId){
  var inp=$('extDatePicker');if(!inp)return;
  var val=inp.value;
  if(!val){toast('Pick a date first','err');return}
  var today=new Date();today.setHours(0,0,0,0);
  var picked=new Date(val+'T00:00:00');
  if(picked<today){toast('Date must be today or in the future','err');return}
  var expiryDate=val+' 23:59:59';
  sendCmd({action:'updateMember',memberId:String(memberId),expiryDate:expiryDate},function(res){
    if(res&&res.error){toast(res.hint||'Save failed','err');return}
    toast('Expiry updated ✓','ok');
    gviz(SHEET_ID,'Members',function(rm){
      if(rm)members=parseRows(rm);
      renderActive();renderPending();renderOccupancy();renderSeats();
      openMemberSheet(memberId);
    });
  });
}
// ─── Reassign seat (proper visual picker, replaces the old prompt() pair) ──
var _rsMemberId='',_rsSeat='',_rsShift='';

function reassignPrompt(){openReassign(openMemberId)}

function openReassign(memberId){
  var m=members.filter(function(x){return x.memberid===memberId})[0];
  if(!m){toast('Member not found','err');return}
  _rsMemberId=memberId;
  _rsSeat=m.seat||'';
  _rsShift=(m.shift||'').toUpperCase()||'S1';
  bookingFreeOnly_.rs=false;

  $('sheetBody').innerHTML=renderReassign_(m);
  openSheet(standardSeatLayout?'reassign':undefined);
}

function renderReassign_(m){
  var n=Math.min(4,Math.max(1,parseInt(cfg('shiftcount','2'),10)||2));
  var enableShifts=isYes('enableshifts','yes');
  var enableFull=isYes('enablefullday','yes');
  var curShiftLbl=(m.shift||'').toUpperCase()==='FULL'?'☀️ '+cfg('fulldaylabel','Full Day'):(m.shift?shiftIcon_(parseInt(m.shift.slice(1),10)||1,cfg('shift'+m.shift.slice(1)+'label',''))+' '+cfg('shift'+m.shift.slice(1)+'label',m.shift):'—');

  // Shift chips
  var chipCount=(enableShifts?n:0)+(enableFull?1:0);
  var chipsCls='rs-shifts'+(chipCount===3?' three':chipCount===4?' four':'');
  var chips='';
  var locked=lockedShiftKeys_();
  if(enableShifts){
    for(var i=1;i<=n;i++){
      var key='S'+i;
      var sel=_rsShift===key?' sel':'';
      var closed=standardSeatLayout&&locked.has(key);
      chips+='<button type="button" class="rs-shift'+sel+'" onclick="pickReassignShift(\''+key+'\')"'+(closed?' disabled':'')+'>'+ shiftIcon_(i,cfg('shift'+i+'label',''))+' '+E(cfg('shift'+i+'label','Shift '+i))+'<small>'+E(closed?'Locked':cfg('shift'+i+'time',''))+'</small></button>';
    }
  }
  if(enableFull){
    var fsel=_rsShift==='FULL'?' full-sel':'';
    var fullClosed=standardSeatLayout&&locked.has('FULL');
    chips+='<button type="button" class="rs-shift'+fsel+'" onclick="pickReassignShift(\'FULL\')"'+(fullClosed?' disabled':'')+'>☀️ '+E(cfg('fulldaylabel','Full Day'))+'<small>'+E(fullClosed?'Locked':cfg('fulldaytime',''))+'</small></button>';
  }

  // Seat grid (with availability math based on current shift selection)
  var cols=Math.max(2,Math.min(12,parseInt(cfg('seatgridcols','8'),10)||8));
  var grid='<div class="rs-seatgrid"'+(standardSeatLayout?' id="rsBookingSeats" data-free-only="'+bookingFreeOnly_.rs+'"':'')+
    ' style="'+(standardSeatLayout?'--booking-columns:'+cols:'grid-template-columns:repeat('+cols+',1fr)')+'">';
  var _rsFl=openFloors_();
  var blocked=standardSeatLayout?blockedSeats():null,bySeat=standardSeatLayout?seatAssignments_():null,validPick=!standardSeatLayout,free=0;
  for(var _fi=0;_fi<_rsFl.length;_fi++){
  if(standardSeatLayout)grid+='<div class="booking-floor">';
  if(_rsFl.length>1)grid+='<div class="fl-head">'+E(_rsFl[_fi].name)+'</div>';
  for(var s=1;s<=_rsFl[_fi].count;s++){
    var sid=floorSeatId_(_rsFl[_fi],s);
    if(standardSeatLayout){
      var id=sid.toUpperCase();
      var otherAssignments=(bySeat.get(id)||[]).filter(function(member){return member.memberid!==_rsMemberId;});
      var status=bookingSeatStatus_(id,_rsShift,otherAssignments,blocked,locked);
      if(sid===_rsSeat)validPick=status==='Free';
      var current=id===String(m.seat||'').trim().toUpperCase()&&_rsShift===((m.shift||'S1').toUpperCase());
      if(status==='Free'&&!current)free++;
      grid+=bookingSeatButton_('rs',sid,status,sid===_rsSeat,current);
      continue;
    }
    var cls='';
    if(sid===_rsSeat) cls='sel';
    else {
      // Other members holding this seat in the chosen shift?
      var others=holdingMembers().filter(function(x){return x.memberid!==_rsMemberId && x.seat===sid});
      if(_rsShift==='FULL'){
        if(others.length) cls='taken';
      } else {
        var clashes=others.some(function(x){var sh=(x.shift||'').toUpperCase();return sh===_rsShift||sh==='FULL'});
        if(clashes) cls='taken';
        else if(others.length) cls='same'; // taken in other shift, still pickable
      }
    }
    grid+='<div class="rs-seat '+cls+'" onclick="pickReassignSeat(\''+sid+'\')">'+sid+'</div>';
  }
  if(standardSeatLayout)grid+='</div>';
  }
  if(standardSeatLayout&&!free)grid+='<p class="booking-no-seats">No free seats for this shift.</p>';
  grid+='</div>';

  var changed=(validPick&&_rsSeat&&_rsShift&&(_rsSeat!==(m.seat||'')||_rsShift!==((m.shift||'S1').toUpperCase())));

  var seatLabel=standardSeatLayout?
    bookingSeatToolbar_('rs','<span class="ef-field-label">Seat'+(changed?' · <b>'+E(_rsSeat)+'</b>':'')+'</span>',free):
    '<div class="rs-label">Seat — new pick: <b style="color:var(--brand-dk)">'+E(_rsSeat||'none')+'</b></div>';
  return '<div class="rs-head"><h3 id="reassignSheetTitle">Reassign seat</h3></div>'+
    '<div class="rs-current">Current seat <b>'+E(m.seat||'—')+'</b> · '+E(curShiftLbl)+'</div>'+
    (enableShifts||enableFull
      ? '<div class="rs-section"><div class="rs-label">Shift</div><div class="'+chipsCls+'">'+chips+'</div></div>'
      : '')+
    '<div class="rs-section">'+seatLabel+grid+
      (standardSeatLayout?'':'<div class="rs-legend">'+
        '<span><span class="sw sel"></span>Your pick</span>'+
        '<span><span class="sw same"></span>Free this shift</span>'+
        '<span><span class="sw taken"></span>Taken</span>'+
      '</div>')+
    '</div>'+
    '<div class="rs-actions">'+
      '<button onclick="cancelReassign()">Cancel</button>'+
      '<button class="primary" '+(changed?'':'disabled')+' onclick="confirmReassign()">Save changes</button>'+
    '</div>';
}

function pickReassignShift(s){
  _rsShift=s;
  var m=members.filter(function(x){return x.memberid===_rsMemberId})[0];
  if(m)$('sheetBody').innerHTML=renderReassign_(m);
}
function pickReassignSeat(sid){
  var focused=standardSeatLayout&&document.activeElement.matches('.booking-seat');
  if(!standardSeatLayout){
    var others=holdingMembers().filter(function(x){return x.memberid!==_rsMemberId && x.seat===sid});
    if(_rsShift==='FULL' && others.length){toast('Seat used in another shift','err');return}
    if(_rsShift!=='FULL' && others.some(function(x){var sh=(x.shift||'').toUpperCase();return sh===_rsShift||sh==='FULL'})){toast('Already taken this shift','err');return}
  }
  _rsSeat=(sid===_rsSeat)?'':sid;
  var m=members.filter(function(x){return x.memberid===_rsMemberId})[0];
  if(m)$('sheetBody').innerHTML=renderReassign_(m);
  if(focused)Array.from($('sheetBody').querySelectorAll('.booking-seat')).find(function(button){
    return button.firstElementChild.textContent===sid;
  })?.focus({preventScroll:true});
}
function cancelReassign(){
  // Go back to the member detail view they were on.
  if(_rsMemberId){openMemberSheet(_rsMemberId);_rsMemberId=''}
  else closeSheet();
}
function confirmReassign(){
  if(!_rsMemberId)return;
  if(!_rsShift){toast('Pick a shift','err');return}
  if(standardSeatLayout){
    var id=_rsSeat.toUpperCase(),roster=(seatAssignments_().get(id)||[]).filter(function(member){return member.memberid!==_rsMemberId;});
    if(!id||bookingSeatStatus_(id,_rsShift,roster,blockedSeats(),lockedShiftKeys_())!=='Free'){toast('Choose a free seat for this shift','err');return;}
  }
  toast('Saving…');
  sendCmd({action:'reassignSeat',memberId:String(_rsMemberId),seat:String(_rsSeat||''),shift:String(_rsShift)},function(res){
    if(res!=='reassigned'){toast(res&&res.hint||res&&res.error||'Reassignment could not be confirmed.','err');return}
    toast('Reassigned ✓','ok');
    var mid=_rsMemberId;_rsMemberId='';_rsSeat='';_rsShift='';
    closeSheet();
    // Optimistic local update so the seat grid + active list react instantly,
    // then a real refresh catches up.
    var m=members.filter(function(x){return x.memberid===mid})[0];
    if(m){m.seat=arguments[0]&&arguments[0].seat||m.seat;}
    reloadAll();
  },true);
}
// ─── Digital Membership Card ───
var memberCardRequest=0;
function closeMemberCard_(){
  memberCardRequest++;
  var dialog=$('mcOverlay');
  if(dialog){dialog.close();dialog.remove();}
}
function generateMemberCard_(memberId){
  var m=members.filter(function(x){return x.memberid===memberId})[0];if(!m)return;
  closeMemberCard_();
  var request=memberCardRequest;
  var qr=typeof makeAttendanceQr_==='function'?makeAttendanceQr_(memberId):null;
  var shop=cfg('shopname','Library');
  var shiftLbl=(m.shift||'').toUpperCase()==='FULL'?cfg('fulldaylabel','Full Day'):m.shift?cfg('shift'+(m.shift||'').slice(1)+'label',m.shift):'';
  var startTxt=fmtDate(m.startdate)||'—';
  var expiryTxt=fmtDate(m.expirydate)||'—';
  var tagline=cfg('cardtagline','Better Space. Brighter Future.');
  var sub=cfg('cardsubtitle','Learn  |  Focus  |  Grow');
  var W=1012,H=552,S=2;
  var F='"Plus Jakarta Sans",Inter,system-ui,sans-serif';
  var canvas=document.createElement('canvas');
  canvas.width=W*S;canvas.height=H*S;
  var ctx=canvas.getContext('2d');
  ctx.scale(S,S);
  var MINT='#5eead4';

  function rr(x,y,w,h,r){ctx.beginPath();ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath();}
  function spaced(txt,x,y,sp,maxWidth){
    if('letterSpacing' in ctx)ctx.letterSpacing=sp+'px';
    if(maxWidth)ctx.fillText(txt,x,y,maxWidth);
    else ctx.fillText(txt,x,y);
    if('letterSpacing' in ctx)ctx.letterSpacing='0px';
  }
  function fit(txt,maxW,start,weight){var s=start;do{ctx.font=weight+' '+s+'px '+F;s-=2}while(ctx.measureText(txt).width>maxW&&s>26);return s+2}
  function stroke(c,w){ctx.strokeStyle=c;ctx.lineWidth=w;ctx.lineCap='round';ctx.lineJoin='round'}

  function iconSeat(x,y){stroke(MINT,2.6);ctx.beginPath();ctx.moveTo(x-9,y+4);ctx.lineTo(x-9,y-6);ctx.quadraticCurveTo(x-9,y-12,x-3,y-12);ctx.lineTo(x+3,y-12);ctx.quadraticCurveTo(x+9,y-12,x+9,y-6);ctx.lineTo(x+9,y+4);ctx.stroke();rr(x-14,y-2,28,12,5);ctx.stroke();ctx.beginPath();ctx.moveTo(x-9,y+10);ctx.lineTo(x-9,y+15);ctx.moveTo(x+9,y+10);ctx.lineTo(x+9,y+15);ctx.stroke()}
  function iconShift(x,y){stroke(MINT,2.6);ctx.beginPath();ctx.arc(x-4,y-4,5,0,Math.PI*2);ctx.stroke();ctx.beginPath();ctx.arc(x+5,y+5,10,Math.PI*0.55,Math.PI*1.95);ctx.stroke()}
  function iconCal(x,y){stroke(MINT,2.6);rr(x-13,y-11,26,24,5);ctx.stroke();ctx.beginPath();ctx.moveTo(x-13,y-3);ctx.lineTo(x+13,y-3);ctx.moveTo(x-6,y-15);ctx.lineTo(x-6,y-8);ctx.moveTo(x+6,y-15);ctx.lineTo(x+6,y-8);ctx.stroke();ctx.fillStyle=MINT;[[-6,3],[0,3],[6,3],[-6,9],[0,9]].forEach(function(p){ctx.fillRect(x+p[0]-1.5,y+p[1]-1.5,3,3)})}
  function iconBook(x,y){stroke('#fff',2.6);ctx.beginPath();ctx.arc(x,y-14,6,0,Math.PI*2);ctx.stroke();ctx.beginPath();ctx.moveTo(x,y-2);ctx.lineTo(x,y+18);ctx.moveTo(x,y-2);ctx.quadraticCurveTo(x-10,y-8,x-22,y-4);ctx.lineTo(x-22,y+16);ctx.quadraticCurveTo(x-10,y+12,x,y+18);ctx.quadraticCurveTo(x+10,y+12,x+22,y+16);ctx.lineTo(x+22,y-4);ctx.quadraticCurveTo(x+10,y-8,x,y-2);ctx.stroke()}

  function draw(img){
    if(request!==memberCardRequest)return;
    ctx.save();
    rr(0,0,W,H,30);
    ctx.clip();
    var gradient=ctx.createLinearGradient(0,0,690,H);
    gradient.addColorStop(0,'#154f43');
    gradient.addColorStop(1,'#092e28');
    ctx.fillStyle=gradient;
    ctx.fillRect(0,0,W,H);
    var gold='#dbc08c',rule='rgba(219,192,140,.38)';
    stroke('rgba(219,192,140,.15)',1);
    for(var i=0;i<8;i++){
      ctx.beginPath();
      ctx.arc(680,610,150+i*15,Math.PI,Math.PI*1.68);
      ctx.stroke();
    }
    ctx.fillStyle='#f7f2e8';
    ctx.fillRect(690,0,W-690,H);
    ctx.fillStyle=gold;
    ctx.fillRect(690,0,2,H);

    ctx.fillStyle='rgba(255,255,255,.10)';
    rr(44,35,56,56,13);
    ctx.fill();
    ctx.save();
    ctx.translate(72,63);
    ctx.scale(.77,.77);
    iconBook(0,0);
    ctx.restore();
    ctx.fillStyle='#fff';
    ctx.font='800 22px '+F;
    spaced(shop.toUpperCase(),116,59,1.7,524);
    ctx.fillStyle=gold;
    ctx.font='700 13px '+F;
    spaced(sub.toUpperCase(),116,81,2,524);
    ctx.fillStyle=rule;
    ctx.fillRect(44,113,602,1);

    var name=m.name||'—',px=44,py=148,side=75;
    stroke(gold,1.5);
    rr(px-4,py-4,side+8,side+8,17);
    ctx.stroke();
    ctx.save();
    rr(px,py,side,side,13);
    ctx.clip();
    if(img){
      var scale=Math.max(side/img.width,side/img.height),dw=img.width*scale,dh=img.height*scale;
      ctx.drawImage(img,px+(side-dw)/2,py+(side-dh)/2,dw,dh);
    }else{
      ctx.fillStyle='#216258';
      ctx.fillRect(px,py,side,side);
      ctx.fillStyle='#fff';
      ctx.font='800 27px '+F;
      ctx.textAlign='center';
      ctx.textBaseline='middle';
      ctx.fillText(ini(m.name),px+side/2,py+side/2);
    }
    ctx.restore();
    var nameSize=fit(name,505,59,800);
    ctx.fillStyle='#fff';
    ctx.font='800 '+nameSize+'px '+F;
    ctx.fillText(name,141,183,505);
    ctx.fillStyle='#cce2da';
    ctx.font='500 25px '+F;
    ctx.fillText(m.plan||'—',143,216,503);

    ctx.fillStyle='rgba(255,255,255,.08)';
    rr(44,254,602,163,18);
    ctx.fill();
    ctx.fillStyle=rule;
    ctx.fillRect(68,337,554,1);
    ctx.fillRect(272,274,1,46);
    iconSeat(80,295);
    iconShift(305,295);
    iconCal(80,377);
    ctx.fillStyle=gold;
    ctx.font='750 13px '+F;
    spaced('SEAT',109,289,1.6);
    spaced('SHIFT',334,289,1.6);
    spaced('MEMBERSHIP VALIDITY',109,370,1.6);
    ctx.fillStyle='#fff';
    ctx.font='800 22px '+F;
    ctx.fillText(m.seat||'—',109,316,142);
    ctx.fillText(shiftLbl||'—',334,316,288);
    ctx.fillText(startTxt+'   →   '+expiryTxt,109,396,513);

    ctx.fillStyle=gold;
    ctx.font='750 13px '+F;
    spaced('MEMBERSHIP CARD',44,473,2);
    ctx.fillStyle='#deece5';
    ctx.font='italic 500 22px Georgia,"Times New Roman",serif';
    ctx.fillText(tagline,44,508,602);

    var center=851;
    ctx.textAlign='center';
    if(qr){
      ctx.fillStyle='#134638';
      ctx.font='800 17px '+F;
      spaced('ATTENDANCE',center,60,2.1);
      ctx.fillStyle='#fff';
      rr(725,89,252,260,18);
      ctx.fill();
      var modules=qr.getModuleCount(),cell=Math.floor(246/(modules+8));
      var originX=Math.round(center-modules*cell/2),originY=Math.round(219-modules*cell/2);
      ctx.fillStyle='#0a211a';
      for(var row=0;row<modules;row++){
        for(var col=0;col<modules;col++){
          if(qr.isDark(row,col))ctx.fillRect(originX+col*cell,originY+row*cell,cell,cell);
        }
      }
      ctx.fillStyle='#34594c';
      ctx.font='750 16px '+F;
      ctx.fillText('Staff scan to check in',center,384);
    }
    var idY=qr?452:252;
    ctx.fillStyle='#d2c5ac';
    ctx.fillRect(725,idY-34,252,1);
    ctx.fillStyle='#527063';
    ctx.font='750 13px '+F;
    spaced('MEMBER ID',center,idY,2);
    ctx.fillStyle='#113e31';
    ctx.font='800 24px '+F;
    ctx.fillText(memberId,center,idY+34,244);
    ctx.restore();
    showModal();
  }

  function showModal(){
    var fname=(m.name||'member').replace(/\s+/g,'_')+'_MemberCard.png';
    var dialog=document.createElement('dialog');dialog.id='mcOverlay';
    dialog.className='membership-dialog';
    dialog.setAttribute('aria-label','Membership card');
    dialog.innerHTML='<p class="membership-note">'+(qr?'Scan the QR with a phone camera to open staff check-in.':'This card has no check-in QR.')+'</p>'+
      '<div class="attendance-actions"><form method="dialog"><button class="attendance-button" type="submit">Close</button></form>'+
      (typeof openMemberCheckIn_==='function'?'<button type="button" class="attendance-button" data-card-check-in>Check in</button>':'')+
      '<button class="attendance-button primary" type="button" data-download-card>Download card</button></div>';
    canvas.setAttribute('role','img');
    canvas.setAttribute('aria-label','Membership card for '+(m.name||memberId)+(qr?' with a staff check-in QR':''));
    dialog.prepend(canvas);
    var checkIn=dialog.querySelector('[data-card-check-in]');
    if(checkIn)checkIn.onclick=function(){closeMemberCard_();openMemberCheckIn_(memberId);};
    var dl=dialog.querySelector('[data-download-card]');
    dl.onclick=function(){
      canvas.toBlob(function(b){
        if(!b){toast('Could not download the card. Please try again.','err');return;}
        var a=document.createElement('a');a.download=fname;a.href=URL.createObjectURL(b);
        document.body.appendChild(a);a.click();a.remove();
        setTimeout(function(){URL.revokeObjectURL(a.href)},2000);
        toast('Card downloaded ✓','ok');
      },'image/png');
    };
    dialog.addEventListener('close',function(){dialog.remove();},{once:true});
    document.body.appendChild(dialog);
    dialog.showModal();
  }

  var fontsReady=(document.fonts&&document.fonts.ready)?document.fonts.ready:Promise.resolve();
  fontsReady.then(function(){
    if(m.photourl){
      var img=new Image();img.crossOrigin='anonymous';
      img.onload=function(){draw(img)};
      img.onerror=function(){draw(null)};
      img.src=m.photourl;
    }else draw(null);
  });
}

function testArchiveSnapshot(memberId){
  if(!confirm('This will copy '+memberId+'\'s current record to Members_Archive with reason "Manual". No data in Members will change. Continue?'))return;
  toast('Archiving snapshot…');
  sendCmd({action:'archiveSnapshot',memberId:String(memberId),reason:'Manual'},function(res){
    if(res&&res.ok){
      toast('Snapshot saved to Members_Archive ✓','ok');
    } else {
      toast('Archive failed: '+(res&&res.result||'error'),'err');
    }
  });
}

function deleteMember(){
  if(!confirm('Delete this member? They\'ll move to History (if enabled).'))return;
  var mid=String(openMemberId);
  // Capture member data BEFORE deletion — reloadAll() will remove them from the array
  var m=members.filter(function(x){return x.memberid===mid})[0];
  var snapPhone=m&&m.phone?String(m.phone).replace(/\D/g,''):'';
  var snapName=m?m.name:'';
  var shop=cfg('shopname','Library');
  sendCmd({action:'deleteMember',memberId:mid},function(){
    toast('Deleted','ok');
    closeSheet();
    reloadAll();
    if(snapPhone){
      var phone=snapPhone.length===10?'91'+snapPhone:snapPhone;
      var msg=
        '📚 *'+shop+'* — सदस्यता समाप्ति सूचना\n\n'+
        'प्रिय *'+snapName+'*,\n\n'+
        'आपकी लाइब्रेरी सदस्यता समाप्त कर दी गई है।\n\n'+
        'कृपया अपनी सभी किताबें, स्टेशनरी और व्यक्तिगत सामान जल्द से जल्द लाइब्रेरी से ले जाएं।\n\n'+
        '─────────────────\n'+
        'Dear *'+snapName+'*,\n\n'+
        'Your membership at *'+shop+'* has been ended.\n\n'+
        'Please collect all your *books, stationery, and personal belongings* from the library at your earliest convenience.\n\n'+
        'We wish you all the best in your studies! 📖\n\n'+
        'धन्यवाद / Thank you,\n*'+shop+'*';
      setTimeout(function(){openWAPreview(phone,snapName,msg);},400);
    }
  });
}
function restoreMember(){
  sendCmd({action:'restoreMember',memberId:String(openMemberId)},function(res){
    if(res!=='updated'){toast(res&&res.hint||res&&res.error||'Restore could not be confirmed.','err');return}
    toast('Restored ✓','ok');closeSheet();reloadAll();
  },true);
}

// ─── Enroll new member from dashboard ──────────────────────────
var _efShift='',_efSeat='',_efPlan='',_efAadharURL='',_efUploadRun=0;

function openEnrollSheet(presetSeat, presetShift){
  if(lockedShiftKeys_().has(presetShift)){toast('This shift is locked for new enrollments.','err');return;}
  _efUploadRun++;
  _efPlan='';_efAadharURL='';
  _efSeat=presetSeat||'';
  _efShift=presetShift||'';
  bookingFreeOnly_.ef=false;
  $('sheetBody').innerHTML=renderEnrollForm_();
  openSheet('enroll');
}

function renderEnrollForm_(){
  var enableShifts=isYes('enableshifts','yes');
  var enableFull=isYes('enablefullday','yes');
  var n=Math.min(4,Math.max(1,parseInt(cfg('shiftcount','2'),10)||2));
  var cols=Math.max(2,Math.min(12,parseInt(cfg('seatgridcols','8'),10)||8));
  var cur=cfg('currency','₹');
  var locked=lockedShiftKeys_(),bookable=bookableSeatShifts_(locked);

  var chips='';
  if(enableShifts){
    for(var i=1;i<=n;i++){
      var key='S'+i,label=seatShiftLabel_(key),selected=_efShift===key;
      if(!bookable.includes(key))continue;
      chips+='<button type="button" class="ef-shift'+(selected?' sel':'')+'" data-enroll-option="'+key+'" aria-pressed="'+selected+'" onclick="pickEnrollShift(\''+key+'\')">'+shiftSvg_(i,label)+E(label)+'</button>';
    }
  }
  if(enableFull&&bookable.includes('FULL')){
    var fullSelected=_efShift==='FULL';
    chips+='<button type="button" class="ef-shift'+(fullSelected?' sel':'')+'" data-enroll-option="FULL" aria-pressed="'+fullSelected+'" onclick="pickEnrollShift(\'FULL\')">'+ico_('fullday',16)+E(seatShiftLabel_('FULL'))+'</button>';
  }

  var grid='<div class="ef-seats" role="group" aria-labelledby="efSeatLabel"'+(standardSeatLayout?' id="efBookingSeats" data-free-only="'+bookingFreeOnly_.ef+'"':'')+
    ' style="--ef-seat-cols:'+cols+'">';
  var _efFl=openFloors_();
  var blocked=standardSeatLayout?blockedSeats():null,bySeat=standardSeatLayout?seatAssignments_():null,validPick=!standardSeatLayout,free=0;
  for(var _fi=0;_fi<_efFl.length;_fi++){
  if(standardSeatLayout)grid+='<div class="booking-floor">';
  if(_efFl.length>1)grid+='<div class="fl-head">'+E(_efFl[_fi].name)+'</div>';
  for(var s=1;s<=_efFl[_fi].count;s++){
    var sid=floorSeatId_(_efFl[_fi],s);var cls='';
    if(standardSeatLayout){
      var id=sid.toUpperCase(),status=bookingSeatStatus_(id,_efShift,bySeat.get(id)||[],blocked,locked);
      if(sid===_efSeat)validPick=status==='Free';
      if(status==='Free')free++;
      grid+=bookingSeatButton_('ef',sid,status,sid===_efSeat);
      continue;
    }
    if(sid===_efSeat) cls='sel';
    else{
      var others=holdingMembers().filter(function(x){return x.seat===sid});
      if(_efShift==='FULL'){if(others.length)cls='taken'}
      else if(_efShift){
        var clash=others.some(function(x){var sh=(x.shift||'').toUpperCase();return sh===_efShift||sh==='FULL'});
        if(clash)cls='taken';
      } else {
        var allSlots=n+(enableFull?1:0);
        if(others.length>=allSlots)cls='taken';
      }
    }
    grid+='<button type="button" class="ef-seat '+cls+'" data-enroll-option="seat-'+E(sid)+'" aria-pressed="'+(cls==='sel')+'"'+
      (cls==='taken'?' disabled':'')+' onclick="pickEnrollSeat(\''+E(sid)+'\')">'+E(sid)+'</button>';
  }
  if(standardSeatLayout)grid+='</div>';
  }
  if(standardSeatLayout&&!free)grid+='<p class="booking-no-seats">'+(_efShift?'No free seats for this shift.':'No fully free seats.')+'</p>';
  grid+='</div>';

  var planCards='<div class="ef-plans" role="group" aria-labelledby="efPlanLabel">';
  plans.forEach(function(p,i){
    var nm=p.name||p.plan||'';if(!nm)return;
    var price=parseFloat(String(p.price||'0').replace(/[^\d.]/g,''))||0;
    var mrp=parseFloat(String(p.mrp||'0').replace(/[^\d.]/g,''))||0;
    var dur=p.duration||p.unit||'';
    var selected=_efPlan===nm;
    var description=[dur,p.description].filter(Boolean).join(' · ');
    planCards+='<button type="button" class="ef-plan'+(selected?' sel':'')+'" data-enroll-option="plan-'+i+'" aria-pressed="'+selected+'" onclick="pickEnrollPlan('+i+')">'+
      '<span><span class="pn">'+E(nm)+'</span>'+(description?'<span class="pd">'+E(description)+'</span>':'')+'</span>'+
      '<span class="pp">'+E(cur)+price+(mrp&&mrp>price?' <s>'+E(cur)+mrp+'</s>':'')+'</span>'+
    '</button>';
  });
  planCards+='</div>';

  var seatLabel='<span class="ef-field-label" id="efSeatLabel">Seat'+(_efSeat&&validPick?' · <b>'+E(_efSeat)+'</b>':'')+'</span>';
  return '<div class="enroll-form">'+
    '<header class="ef-form-head"><h3 id="enrollSheetTitle">Add new member</h3><div class="ef-sub">Name and phone are required.</div></header>'+
    '<div class="ef-form-columns"><div class="ef-form-person">'+
    '<section class="ef-panel"><h4 class="ef-section-title">Personal details</h4>'+
    '<div class="ef-row"><label for="efName">Name *</label><input id="efName" aria-required="true" placeholder="Full name"></div>'+
    '<div class="ef-row-pair">'+
      '<div class="ef-row"><label for="efPhone">Phone *</label><input id="efPhone" type="tel" aria-required="true" maxlength="10" placeholder="10-digit mobile"></div>'+
      '<div class="ef-row"><label for="efEmail">Email</label><input id="efEmail" type="email" placeholder="email@example.com"></div>'+
    '</div>'+
    '<div class="ef-row-pair">'+
      '<div class="ef-row"><label for="efFather">Father\'s name</label><input id="efFather" placeholder="Father\'s name"></div>'+
      '<div class="ef-row"><label for="efDob">Date of birth</label><input id="efDob" type="date"></div>'+
    '</div></section>'+
    '<section class="ef-panel"><h4 class="ef-section-title">Study and ID details</h4>'+
    '<div class="ef-row-pair">'+
      '<div class="ef-row"><label for="efPrep">Preparation</label><input id="efPrep" placeholder="SSC / UPSC / Bank…"></div>'+
      '<div class="ef-row"><label for="efExam">Exam details</label><input id="efExam" placeholder="Eg. SSC CGL, Bank PO"></div>'+
    '</div>'+
    '<div class="ef-row"><label for="efAadhar">Aadhaar number</label><input id="efAadhar" type="text" inputmode="numeric" maxlength="12" placeholder="12 digits"></div>'+
    '<div class="ef-row"><label for="efAadharFile">Aadhaar card photo <span class="ef-optional">(optional)</span></label>'+
      '<button type="button" class="ef-photo-zone'+(_efAadharURL?' has':'')+'" id="efAadharZone" data-enroll-option="photo" onclick="document.getElementById(\'efAadharFile\').click()">'+
        '<span class="ef-pic" id="efAadharPic" aria-hidden="true">'+(_efAadharURL?'<img src="'+E(_efAadharURL)+'" alt="">':'🪪')+'</span>'+
        '<span class="ef-photo-text">'+(_efAadharURL?'<b>Uploaded</b> · Replace photo':'Upload Aadhaar card photo')+'</span>'+
      '</button>'+
      '<div class="ef-photo-bar" id="efAadharBar"><div class="fill" id="efAadharFill"></div></div>'+
      '<input type="file" id="efAadharFile" accept="image/*" style="display:none" onchange="onEfAadharPhoto(this)">'+
    '</div></section>'+
    '<div class="ef-panel ef-row"><label for="efNotes">Notes</label><textarea id="efNotes" placeholder="Optional notes"></textarea></div>'+
    '</div>'+
    '<section class="ef-panel"><h4 class="ef-section-title">Booking and payment</h4>'+
    '<div class="ef-row"><span class="ef-field-label" id="efPlanLabel">Plan</span>'+planCards+'</div>'+
    (enableShifts||enableFull?'<div class="ef-row"><span class="ef-field-label" id="efShiftLabel">Shift</span>'+
      (chips?'<div class="ef-shifts" role="group" aria-labelledby="efShiftLabel">'+chips+'</div>':'<span class="ef-optional">No shifts are open for new enrollments.</span>')+'</div>':'')+
    '<div class="ef-row">'+(standardSeatLayout?bookingSeatToolbar_('ef',seatLabel,free):seatLabel)+grid+'</div>'+
    '<div class="ef-row-pair">'+
      '<div class="ef-row"><label for="efStart">Start date</label><input id="efStart" type="date" value="'+todayISO()+'"></div>'+
      '<div class="ef-row"><label for="efExpiry">Expiry date</label><input id="efExpiry" type="date"></div>'+
    '</div>'+
    '<div class="ef-row"><label for="efPaid">Amount paid</label><input id="efPaid" type="number" placeholder="'+E(cur)+'"></div>'+
    '</section></div>'+
    '<div class="ef-actions">'+
      '<button class="cancel" onclick="closeSheet()">Cancel</button>'+
      '<button class="submit" onclick="submitEnroll()">Save member</button>'+
    '</div>'+
  '</div>';
}

function todayISO(){var d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')}

function _efSaveFields(){
  return {name:$('efName')?$('efName').value:'',phone:$('efPhone')?$('efPhone').value:'',
    father:$('efFather')?$('efFather').value:'',dob:$('efDob')?$('efDob').value:'',
    email:$('efEmail')?$('efEmail').value:'',aadhar:$('efAadhar')?$('efAadhar').value:'',
    prep:$('efPrep')?$('efPrep').value:'',exam:$('efExam')?$('efExam').value:'',
    start:$('efStart')?$('efStart').value:'',expiry:$('efExpiry')?$('efExpiry').value:'',
    paid:$('efPaid')?$('efPaid').value:'',notes:$('efNotes')?$('efNotes').value:''};
}
function _efRestoreFields(f){
  if(f.name&&$('efName'))$('efName').value=f.name;
  if(f.phone&&$('efPhone'))$('efPhone').value=f.phone;
  if(f.father&&$('efFather'))$('efFather').value=f.father;
  if(f.dob&&$('efDob'))$('efDob').value=f.dob;
  if(f.email&&$('efEmail'))$('efEmail').value=f.email;
  if(f.aadhar&&$('efAadhar'))$('efAadhar').value=f.aadhar;
  if(f.prep&&$('efPrep'))$('efPrep').value=f.prep;
  if(f.exam&&$('efExam'))$('efExam').value=f.exam;
  if($('efStart'))$('efStart').value=f.start;
  if(f.expiry&&$('efExpiry'))$('efExpiry').value=f.expiry;
  if(f.paid&&$('efPaid'))$('efPaid').value=f.paid;
  if(f.notes&&$('efNotes'))$('efNotes').value=f.notes;
}

function refreshEnrollForm_(fields){
  var sheet=$('sheet'),body=$('sheetBody');
  var option=document.activeElement.dataset.enrollOption;
  var scrollTop=sheet.scrollTop,seatsTop=body.querySelector('.ef-seats').scrollTop;
  body.innerHTML=renderEnrollForm_();
  _efRestoreFields(fields);
  body.querySelector('.ef-seats').scrollTop=seatsTop;
  sheet.scrollTop=scrollTop;
  if(option){
    var button=Array.from(body.querySelectorAll('[data-enroll-option]')).find(function(el){
      return el.dataset.enrollOption===option;
    });
    if(button)button.focus({preventScroll:true});
  }
}

function efPlanDays_(dur,name){var m=String(dur||'').match(/(\d+)/);if(m){var n=parseInt(m[1],10);if(/year/i.test(dur))return n*365;if(/month/i.test(dur))return n*30;if(/week/i.test(dur))return n*7;if(/hour/i.test(dur))return 1;return n}var s=String(name||'').toLowerCase();if(/year|annual/.test(s))return 365;if(/6.*month/.test(s))return 180;if(/3.*month|quarter/.test(s))return 90;if(/month/.test(s))return 30;if(/week/.test(s))return 7;if(/24.*hour|hour.*24/.test(s))return 1;if(/day|daily/.test(s))return 1;return 30}

function efComputeExpiry_(startStr,plan){
  var start=startStr?new Date(startStr):new Date();
  if(isNaN(start.getTime()))start=new Date();
  var dur=plan.duration||plan.unit||'';
  var days=efPlanDays_(dur,plan.name||'');
  var d=new Date(start.getTime()+days*24*60*60*1000);
  return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
}

function pickEnrollPlan(i){
  var p=plans[i];if(!p)return;
  var nm=p.name||p.plan||'';
  _efPlan=(_efPlan===nm)?'':nm;
  var f=_efSaveFields();
  if(_efPlan){f.expiry=efComputeExpiry_(f.start||todayISO(),p)}
  else{f.expiry=''}
  refreshEnrollForm_(f);
}

function onEfAadharPhoto(input){
  var f=input.files&&input.files[0];if(!f)return;
  if(!/^image\//.test(f.type||'')){toast('Pick an image file','err');input.value='';return}
  if(f.size>4*1024*1024){toast('Photo too large (max 4 MB)','err');input.value='';return}
  var uploadRun=++_efUploadRun;
  function formIsOpen(){return uploadRun===_efUploadRun&&$('sheet').classList.contains('show')&&$('efAadharZone');}
  var bar=$('efAadharBar'),fill=$('efAadharFill'),zone=$('efAadharZone');
  if(bar)bar.style.display='block';
  if(zone){zone.classList.add('uploading');var txt=zone.querySelector('.ef-photo-text');if(txt)txt.innerHTML='<span class="ef-upload-spinner"></span>Uploading…'}
  var url='https://api.cloudinary.com/v1_1/storepro/image/upload';
  var fd=new FormData();fd.append('file',f);fd.append('upload_preset','storepro_products');
  fd.append('folder','storepro/'+(SLUG||'unknown')+'/aadhar-photos');
  var x=new XMLHttpRequest();x.open('POST',url);
  x.upload.onprogress=function(e){if(e.lengthComputable&&fill)fill.style.width=Math.round(e.loaded/e.total*100)+'%'};
  x.onload=function(){
    if(!formIsOpen())return;
    try{
      var resp=JSON.parse(x.responseText||'{}');
      if(x.status>=200&&x.status<300&&resp.secure_url){
        _efAadharURL=resp.secure_url;
        if(zone)zone.classList.remove('uploading');
        toast('Aadhaar photo uploaded ✓','ok');
        refreshEnrollForm_(_efSaveFields());
      }else throw new Error((resp.error&&resp.error.message)||('HTTP '+x.status));
    }catch(e){if(zone)zone.classList.remove('uploading');toast('Upload failed: '+e.message,'err');if(bar)bar.style.display='none'}
  };
  x.onerror=function(){if(!formIsOpen())return;if(zone)zone.classList.remove('uploading');toast('Network error','err');if(bar)bar.style.display='none'};
  x.send(fd);
}

function pickEnrollShift(s){
  if(lockedShiftKeys_().has(s)){toast('This shift is locked for new enrollments.','err');return;}
  _efShift=(_efShift===s)?'':s;
  refreshEnrollForm_(_efSaveFields());
}

function pickEnrollSeat(sid){
  var others=holdingMembers().filter(function(x){return x.seat===sid});
  if(_efShift==='FULL'&&others.length){toast('Seat taken','err');return}
  if(_efShift&&others.some(function(x){var sh=(x.shift||'').toUpperCase();return sh===_efShift||sh==='FULL'})){toast('Taken this shift','err');return}
  _efSeat=(_efSeat===sid)?'':sid;
  refreshEnrollForm_(_efSaveFields());
}

function submitEnroll(){
  if(lockedShiftKeys_().has(_efShift)){toast('This shift is locked for new enrollments.','err');return;}
  if(standardSeatLayout&&_efSeat){
    var id=_efSeat.toUpperCase();
    if(bookingSeatStatus_(id,_efShift,seatAssignments_().get(id)||[],blockedSeats(),lockedShiftKeys_())!=='Free'){toast('Choose a free seat for this shift','err');return;}
  }
  var name=($('efName').value||'').trim();
  var phone=($('efPhone').value||'').trim();
  if(!name){toast('Name is required','err');$('efName').focus();return}
  if(!phone||phone.length<10){toast('Valid 10-digit phone required','err');$('efPhone').focus();return}

  var memberId='MEM-'+Date.now().toString(36).toUpperCase();
  var notesVal=($('efNotes').value||'').trim();
  if(_efAadharURL)notesVal=(notesVal?notesVal+'\n':'')+'AadharPhoto: '+_efAadharURL;
  var params={
    action:'newMember',
    memberId:String(memberId),
    name:String(name),
    phone:String(phone),
    fatherName:String(($('efFather').value||'').trim()),
    dob:String(($('efDob').value||'').trim()),
    email:String(($('efEmail').value||'').trim()),
    aadhar:String(($('efAadhar').value||'').trim()),
    preparation:String(($('efPrep').value||'').trim()),
    examDetails:String(($('efExam').value||'').trim()),
    plan:String(_efPlan||''),
    startDate:String($('efStart').value||todayISO()),
    expiryDate:String($('efExpiry').value||''),
    seat:String(_efSeat||''),
    shift:String(_efShift||''),
    total:String(($('efPaid').value||'').trim()),
    notes:String(notesVal),
    photoURL:String(_efAadharURL||''),
    status:'Active'
  };

  toast('Saving…');
  sendCmd(params,function(res){
    if(res!==memberId&&res!=='duplicate-id-skipped'){toast(res&&res.hint||res&&res.error||'Enrollment could not be confirmed.','err');return}
    toast('Member added ✓','ok');
    closeSheet();_efShift='';_efSeat='';_efPlan='';_efAadharURL='';
    reloadAll();
  },true);
}

function testSms(){
  var phone=cfg('shopkeeperphone','');if(!phone){toast('Set Owner phone in settings first','err');return}
  toast('Sending test SMS…');
  sendCmd({action:'sendTestSms',phone:String(phone),message:String('StorePro test · '+new Date().toLocaleString('en-IN'))},function(res){
    if(res&&res.ok)toast('Test SMS sent ✓','ok');
    else toast('SMS failed: '+(res&&res.error||'unknown'),'err');
  });
}
function testEmail(){
  var email=cfg('shopkeeperemail','');if(!email){toast('Set Owner email in settings first','err');return}
  toast('Sending test email…');
  sendCmd({action:'sendTestEmail',email:String(email)},function(res){
    if(res&&res.ok)toast('Test email sent to '+res.to+' ✓','ok');
    else toast('Email failed: '+(res&&res.error||'unknown'),'err');
  });
}
function testWA(){
  var phone=cfg('shopkeeperphone','');if(!phone){toast('Set Owner phone in settings first','err');return}
  var ph=phone.replace(/\D/g,'');if(ph.length===10)ph='91'+ph;
  open('https://wa.me/'+ph+'?text='+encodeURIComponent('StorePro test from '+cfg('shopname','your library')+' · '+new Date().toLocaleString('en-IN')),'_blank');
}
function runRemindersNow(){
  toast('Running cron…');
  sendCmd({action:'runRemindersNow'},function(res){
    if(res&&res.error){toast('Error: '+res.error,'err');return}
    var smsSent=res&&res.smsSent||0,emailSent=res&&res.emailSent||0,wa=res&&res.waLinks||[];
    var parts=[];
    if(emailSent)parts.push('Emails: '+emailSent);
    if(smsSent)parts.push('SMS: '+smsSent);
    if(wa.length)parts.push('WhatsApp: '+wa.length);
    toast(parts.length?parts.join(' · '):'No reminders to send','ok');
    if(wa.length){
      $('sheetBody').innerHTML='<div class="seat-sheet-head"><h3>📲</h3><div class="sub">'+wa.length+' WhatsApp reminders ready</div></div>'+
        wa.map(function(w){return '<div class="seat-shift-card" onclick="window.open(\''+w.url.replace(/'/g,"\\'")+'\',\'_blank\')"><div class="av">'+E(ini(w.name))+'</div><div class="body"><div class="nm">'+E(w.name)+'</div><div class="meta">'+E(w.phone)+'</div></div><div class="chev">📲</div></div>'}).join('');
      openSheet();
    }
  });
}
function sendMemberEmail_(action,memberId,label){
  if(!memberId){toast('No member selected','err');return}
  var m=members.filter(function(x){return x.memberid===memberId})[0];
  if(!m){toast('Member not found','err');return}
  if(!m.email||m.email.indexOf('@')<0){toast('This member has no email address on record','err');return}
  toast('Sending '+label+' to '+E(m.email)+'…');
  fetch(SCRIPT_URL+'?action='+action+'&memberId='+encodeURIComponent(memberId)+'&token='+encodeURIComponent(DASH_TOKEN)+'&_t='+Date.now())
    .then(function(r){return r.json()})
    .then(function(res){
      if(res&&res.ok)toast(label+' sent to '+E(res.to||m.email)+' ✓','ok');
      else toast('Email failed: '+E(res&&res.error||'unknown'),'err');
    })
    .catch(function(){toast('Network error — check your internet connection','err')});
}
function sendFeeReminderEmail(memberId){sendMemberEmail_('sendFeeReminderEmail',memberId,'fee reminder')}
function sendRenewalEmail(memberId){sendMemberEmail_('sendRenewalEmail',memberId,'renewal email')}
function archiveOld(){
  if(!confirm('Move deleted/expired members older than '+cfg('archiveafterdays','365')+' days to the Archive sheet?'))return;
  toast('Archiving…');
  sendCmd({action:'archiveOld'},function(res){
    if(!res||typeof res.archived!=='number'){toast(res&&res.error||'Archive could not be confirmed.','err');return}
    toast('Archived: '+res.archived,'ok');reloadAll();
  },true);
}
function backfillRevenue_(){
  toast('Backfilling revenue history…');
  sendCmd({action:'backfillRevenue'},function(res){
    if(!res){toast('Backfill failed','err');return;}
    toast('Done — inserted: '+(res.inserted||0)+', skipped: '+(res.skipped||0),'ok');
    _revHistLoaded=false;
    loadRevHistory_(function(){renderRevTrend_();});
  });
}
function restorePayments_(){
  if(!confirm('This will restore TotalPaid for all Active members where it was wiped to 0 during renewal. Values are restored from Members_Archive. Continue?'))return;
  toast('Restoring payments…');
  sendCmd({action:'restorePayments'},function(res){
    if(!res){toast('Failed','err');return;}
    toast('Done — fixed: '+res.fixed+' members, skipped: '+res.skipped,'ok');
    gviz(SHEET_ID,'Members',function(rm){if(rm)members=parseRows(rm);renderActive();renderPending();});
  });
}
function forceSnapshotCycle_(){
  toast('Re-computing last cycle…');
  sendCmd({action:'forceSnapshotCycle'},function(res){
    if(!res){toast('Failed','err');return;}
    if(res.skipped){toast('Cycle not ended yet — nothing to re-snapshot','err');return;}
    toast('Re-snapshotted: '+res.label+' → '+cfg('currency','₹')+Math.round(res.totalSettled||0).toLocaleString('en-IN')+(res.deletedOld?' (replaced old row)':''),'ok');
    _revHistLoaded=false;
    loadRevHistory_(function(){renderRevTrend_();});
  });
}

// ─── Export Members to CSV ───
function exportMembersCSV_(){
  var q=($('actSearch').value||'').toLowerCase().trim();
  var rows=(activeFilter==='all'||activeFilter==='pending')?activeMembers().concat(pendingMembers()):activeMembers();
  rows=applyActiveFilter(rows);
  if(q)rows=rows.filter(function(m){return [m.name,m.phone,m.seat,m.plan,m.examdetails,m.fathername].some(function(v){return (v||'').toLowerCase().indexOf(q)>=0})});
  if(!rows.length){toast('No members to export','err');return}
  var cur=cfg('currency','₹').replace('₹','Rs');
  var headers=['Name','Phone','Email','Plan','Seat','Shift','Start Date','Expiry Date','Status','Cash Paid','Discount','Total Settled','Preparation','Exam Details','Notes'];
  var csv=headers.join(',')+'\n';
  rows.forEach(function(m){
    var paid=parseFloat(m.totalpaid||0)||0;
    var disc=parseFloat(m.discount||0)||0;
    var cols=[m.name||'',m.phone||'',m.email||'',m.plan||'',m.seat||'',m.shift||'',m.startdate||'',m.expirydate||'',m.status||'',paid,disc,paid+disc,m.preparation||'',m.examdetails||'',((m.notes||'').replace(/AadharPhoto:[^\s]+/g,'').replace(/\[Library Pass opted\]/g,'').trim())];
    csv+=cols.map(function(v){var s=String(v).replace(/"/g,'""');return /[,\n"]/.test(s)?'"'+s+'"':s;}).join(',')+'\n';
  });
  var blob=new Blob([csv],{type:'text/csv;charset=utf-8;'});
  var url=URL.createObjectURL(blob);
  var a=document.createElement('a');
  a.href=url;a.download=(cfg('shopname','Library')+'-members-'+new Date().toISOString().slice(0,10)+'.csv');
  document.body.appendChild(a);a.click();
  setTimeout(function(){URL.revokeObjectURL(url);a.remove();},1000);
  toast('Exported '+rows.length+' members ✓','ok');
}

// ─── Fee Receipt ───
function openReceipt_(memberId){
  var m=members.filter(function(x){return x.memberid===memberId})[0];if(!m)return;
  var cur=cfg('currency','₹');
  var shop=cfg('shopname','Library');
  var paid=parseFloat(m.totalpaid||0)||0;
  var disc=parseFloat(m.discount||0)||0;
  var total=paid+disc;
  var receiptNo='RCP-'+Date.now().toString(36).toUpperCase().slice(-6);
  var planObj=m.plan?plans.filter(function(p){return (p.name||p.plan||'')===m.plan})[0]:null;
  var planPrice=planObj?parseFloat(String(planObj.price||'0').replace(/[^\d.]/g,''))||0:0;
  var balance=Math.max(0,planPrice-total);
  var html=
    '<div style="padding:20px 18px 10px">'+
      '<div style="text-align:center;margin-bottom:16px">'+
        '<div style="font-size:18px;font-weight:900;color:var(--ink);letter-spacing:-.03em">'+E(shop)+'</div>'+
        '<div style="font-size:10px;color:var(--ink-3);margin-top:2px;font-weight:500;text-transform:uppercase;letter-spacing:.08em">Fee Receipt</div>'+
      '</div>'+
      '<div style="border:1.5px dashed #e8edf2;border-radius:10px;padding:12px 14px;margin-bottom:12px">'+
        '<div style="display:flex;justify-content:space-between;margin-bottom:4px"><span style="font-size:10px;color:var(--ink-3);font-weight:600;text-transform:uppercase">Receipt No</span><span style="font-size:11px;font-weight:700;font-family:monospace;color:var(--ink)">'+receiptNo+'</span></div>'+
        '<div style="display:flex;justify-content:space-between"><span style="font-size:10px;color:var(--ink-3);font-weight:600;text-transform:uppercase">Date</span><span style="font-size:11px;font-weight:600;color:var(--ink)">'+new Date().toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'})+'</span></div>'+
      '</div>'+
      '<div style="margin-bottom:12px">'+
        '<div style="display:flex;align-items:center;gap:10px;padding:10px 0;border-bottom:1px solid #f1f5f9">'+
          '<div style="width:36px;height:36px;border-radius:9px;background:var(--brand-bg);color:var(--brand);display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:800;flex-shrink:0">'+E(ini(m.name))+'</div>'+
          '<div><div style="font-size:13.5px;font-weight:700;color:var(--ink)">'+E(m.name)+'</div><div style="font-size:11px;color:var(--ink-3);margin-top:1px">'+(m.seat?'Seat '+E(m.seat)+' · ':'')+E(m.plan||'—')+'</div></div>'+
        '</div>'+
        '<div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid #f8fafc"><span style="font-size:12px;color:var(--ink-3)">Validity</span><span style="font-size:12px;font-weight:600;color:var(--ink)">'+(m.startdate?m.startdate.slice(0,10):'')+' → '+(m.expirydate?m.expirydate.slice(0,10):'')+'</span></div>'+
        '<div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid #f8fafc"><span style="font-size:12px;color:var(--ink-3)">Cash Paid</span><span style="font-size:12px;font-weight:700;color:var(--brand-dk)">'+cur+paid.toLocaleString('en-IN')+'</span></div>'+
        (disc?'<div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid #f8fafc"><span style="font-size:12px;color:var(--ink-3)">Discount</span><span style="font-size:12px;font-weight:700;color:#6366f1">-'+cur+disc.toLocaleString('en-IN')+'</span></div>':'')+
        '<div style="display:flex;justify-content:space-between;padding:10px 0;background:#f0fdf4;margin:0 -14px;padding-left:14px;padding-right:14px;border-radius:0 0 8px 8px"><span style="font-size:13px;font-weight:700;color:#15803d">Total Settled</span><span style="font-size:16px;font-weight:900;color:#15803d">'+cur+total.toLocaleString('en-IN')+'</span></div>'+
        (balance?'<div style="display:flex;justify-content:space-between;padding:8px 0;margin-top:4px"><span style="font-size:12px;color:#dc2626;font-weight:600">Balance Due</span><span style="font-size:12px;font-weight:700;color:#dc2626">'+cur+balance.toLocaleString('en-IN')+'</span></div>':'')+
      '</div>'+
      '<div style="text-align:center;font-size:10px;color:var(--ink-3);padding-top:4px">Thank you for being a member of '+E(shop)+'</div>'+
    '</div>';
  $('receiptContent').innerHTML=html;
  var waText=shop+' - Fee Receipt\n\nDear '+m.name+',\nThank you for your payment!\n\nReceipt: '+receiptNo+'\nPlan: '+(m.plan||'—')+'\nSeat: '+(m.seat||'—')+'\nValidity: '+(m.startdate?m.startdate.slice(0,10):'')+' to '+(m.expirydate?m.expirydate.slice(0,10):'')+'\nAmount Paid: '+cur+paid.toLocaleString('en-IN')+(disc?'\nDiscount: -'+cur+disc.toLocaleString('en-IN'):'')+'\nTotal Settled: '+cur+total.toLocaleString('en-IN')+(balance?'\nBalance Due: '+cur+balance.toLocaleString('en-IN'):'')+'\n\nThank you!';
  var ph=(m.phone||'').replace(/\D/g,'');var waPh=ph.length===10?'91'+ph:ph;
  var waBtn=$('receiptWaBtn');
  if(waBtn)waBtn.onclick=waPh?function(){window.open('https://wa.me/'+waPh+'?text='+encodeURIComponent(waText),'_blank');}:function(){toast('No phone number','err');};
  if(waBtn)waBtn.style.display=waPh?'':'none';
  var el=$('receiptModal');el.style.display='flex';
}
function closeReceipt_(){var el=$('receiptModal');if(el)el.style.display='none';}
function printReceipt_(){
  var content=$('receiptContent');if(!content)return;
  var w=window.open('','_blank','width=400,height=600');
  w.document.write('<!DOCTYPE html><html><head><meta charset="utf-8"><sty'+'le>body{margin:0;font-family:-apple-system,BlinkMacSystemFont,sans-serif;}</sty'+'le></head><bod'+'y>'+content.innerHTML+'</bod'+'y></htm'+'l>');
  w.document.close();w.print();
}


// ─── Time-based greeting ───
function getGreeting(){
  var h=new Date().getHours();
  if(h<12)return 'Good morning ☀';
  if(h<17)return 'Good afternoon';
  return 'Good evening 🌙';
}

// ─── Scroll-aware compact header ───
var lastScrollY=0,ticking=false,isCompact=false;
function onScroll(){
  lastScrollY=window.scrollY;
  if(!ticking){requestAnimationFrame(function(){
    var hdr=$('hdr');
    var shouldBeCompact=isCompact?lastScrollY>50:lastScrollY>80;
    if(hdr&&shouldBeCompact!==isCompact){
      hdr.classList.toggle('compact',shouldBeCompact);
      isCompact=shouldBeCompact;
    }
    ticking=false;
  });ticking=true}
}
window.addEventListener('scroll',onScroll,{passive:true});

// ─── Pull-to-refresh ───
var ptrStartY=0,ptrActive=false;
document.addEventListener('touchstart',function(e){
  if(document.body.classList.contains('dash-ready')&&window.scrollY===0&&!$('sheet').classList.contains('show')){ptrStartY=e.touches[0].clientY;ptrActive=true}else{ptrActive=false}
},{passive:true});
document.addEventListener('touchmove',function(e){
  if(!ptrActive)return;
  var dy=e.touches[0].clientY-ptrStartY;
  if(dy>60)$('ptr').classList.add('show');
  else $('ptr').classList.remove('show');
},{passive:true});
document.addEventListener('touchend',function(){
  if($('ptr').classList.contains('show')){reloadAll()}
  $('ptr').classList.remove('show');ptrActive=false;
},{passive:true});

// ─── PIN keyboard controls ───
pinInputs.forEach(function(inp){
  inp.addEventListener('keydown',function(e){
    if(e.key==='Backspace'&&!this.value){
      var prev=this.previousElementSibling;
      if(prev&&prev.tagName==='INPUT'){prev.value='';prev.classList.remove('filled');prev.focus();}
      e.preventDefault();
    }
  });
});

// ─── Hide tab bar on scroll down, show on scroll up ───
var lastTabScrollY=0;
window.addEventListener('scroll',function(){
  var tabs=$('tabs');if(!tabs)return;
  var y=window.scrollY;
  // vertical rail — always visible, no scroll-hide
  lastTabScrollY=y;
},{passive:true});

if($('memberActivityToggle')){
  var desktopDashboard=window.matchMedia('(min-width:1120px)');
  desktopDashboard.addEventListener('change',function(){if(DASH_TOKEN)renderMemberSummaries_();});
  if(window.ResizeObserver){
    new ResizeObserver(function(){
      document.documentElement.style.setProperty('--dashboard-header-height',$('hdr').offsetHeight+'px');
    }).observe($('hdr'));
    new ResizeObserver(syncSeatMapOverflow_).observe($('seatGrid'));
  }
}
SLUG=resolveSlug();
tryAutoUnlock();

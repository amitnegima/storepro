function attendanceCardUrl_(memberId){
  if(!SLUG||!/^[a-z0-9][a-z0-9._ -]{0,127}$/i.test(memberId))return null;
  var url=new URL('dash.html',location.href);
  url.searchParams.set('store',SLUG);
  url.hash=new URLSearchParams({checkin:memberId}).toString();
  return url.href;
}

function makeAttendanceQr_(memberId){
  var url=attendanceCardUrl_(memberId);
  if(!url||typeof qrcode!=='function')return null;
  var code=qrcode(0,'M');
  code.addData(url);
  try{code.make();}catch(e){return null;}
  return code;
}

function closeAttendance_(){
  var dialog=$('attendanceDialog');
  if(dialog){dialog.close();dialog.remove();}
}

function attendanceDialog_(title,content){
  closeAttendance_();
  var dialog=document.createElement('dialog');
  dialog.id='attendanceDialog';
  dialog.className='attendance-dialog';
  dialog.setAttribute('aria-labelledby','attendanceTitle');
  dialog.innerHTML='<header class="attendance-head"><h2 id="attendanceTitle">'+title+'</h2>'+
    '<form method="dialog"><button type="submit" class="attendance-close" aria-label="Close"><span aria-hidden="true">×</span></button></form></header>'+content;
  dialog.addEventListener('close',function(){dialog.remove();},{once:true});
  document.body.appendChild(dialog);
  dialog.showModal();
  return dialog;
}

function attendanceError_(response){
  if(response?.error==='attendance_not_configured')return 'Attendance needs setup. Ask the library owner to run setupAttendance in Apps Script.';
  if(response?.error==='forbidden')return 'Sign in again to record or view attendance.';
  if(typeof response?.error==='string')return response.error;
  return 'Attendance is unavailable. Check that the library is using Apps Script v12 or later.';
}

function attendanceTime_(time){
  var parts=String(time||'').match(/^(\d{2}):(\d{2}):\d{2}$/);
  if(!parts)return '';
  var hour=Number(parts[1]);
  return (hour%12||12)+':'+parts[2]+(hour<12?' AM':' PM');
}

function openMemberCheckIn_(memberId){
  if(!DASH_TOKEN)return;
  var member=members.find(function(row){return row.memberid===memberId;});
  if(!member){
    attendanceDialog_('Check in','<div class="attendance-body"><p>This member was not found in this library.</p></div>');
    return;
  }
  var details=[member.seat?'Seat '+member.seat:'',member.shift?seatShiftLabel_(member.shift.toUpperCase()):''].filter(Boolean).join(' · ');
  var dialog=attendanceDialog_('Confirm check-in','<div class="attendance-body">'+
    '<div class="attendance-member"><div class="attendance-portrait"><span aria-hidden="true">'+E(ini(member.name))+'</span></div><div><strong>'+E(member.name||'Member')+'</strong>'+
    '<p>'+E(details||memberId)+'</p></div></div>'+
    '<p class="attendance-verification-note">Verify the member’s identity in person.</p>'+
    '<label class="attendance-verification"><input type="checkbox" data-member-verified> I verified this member in person</label>'+
    '<div class="attendance-actions"><button type="button" class="attendance-button primary" data-confirm-check-in disabled>Record check-in</button></div>'+
    '<p class="attendance-status" role="status"></p></div>');
  var button=dialog.querySelector('[data-confirm-check-in]'),status=dialog.querySelector('[role="status"]');
  var verified=dialog.querySelector('[data-member-verified]');
  var note=dialog.querySelector('.attendance-verification-note');
  if(/^https?:\/\//i.test(member.photourl||'')){
    var photo=new Image();
    photo.alt='Saved member photo';
    photo.hidden=true;
    photo.referrerPolicy='no-referrer';
    photo.onload=function(){
      photo.previousElementSibling.hidden=true;
      photo.hidden=false;
      note.textContent='Compare the saved photo with the member in front of you.';
    };
    photo.onerror=function(){photo.remove();};
    dialog.querySelector('.attendance-portrait').appendChild(photo);
    photo.src=member.photourl;
  }
  var completed=false;
  verified.addEventListener('change',function(){button.disabled=!verified.checked;});
  button.addEventListener('click',function(){
    if(completed){dialog.close();return;}
    if(!DASH_TOKEN||button.disabled||!verified.checked)return;
    button.disabled=true;
    verified.disabled=true;
    status.classList.remove('is-error');
    status.textContent='Recording check-in…';
    sendCmd({action:'checkInMember',memberId:memberId},function(response){
      if(response?.ok===true&&DASH_TOKEN){
        updateAttendanceAfterCheckIn_(memberId,response);
        if(currentTab==='Attendance'&&$('attendanceDate')?.value===response.date)loadAttendancePage_(true);
      }
      if(!dialog.open)return;
      if(response?.ok!==true){
        button.disabled=false;
        verified.disabled=false;
        status.classList.add('is-error');
        status.textContent=attendanceError_(response);
        return;
      }
      status.textContent=(response.alreadyRecorded?'Already checked in at ':'Checked in at ')+attendanceTime_(response.time)+'.';
      completed=true;
      button.textContent='Done';
      button.disabled=false;
    },true);
  });
}

function openAttendanceFromCard_(){
  if(!DASH_TOKEN||!document.body.classList.contains('dash-ready'))return;
  var memberId=new URLSearchParams(location.hash.slice(1)).get('checkin');
  if(memberId===null)return;
  history.replaceState(history.state,'',location.pathname+location.search);
  openMemberCheckIn_(memberId);
}

function openAttendanceToday_(){
  if(!DASH_TOKEN)return;
  var dialog=attendanceDialog_('Today’s attendance','<div class="attendance-body">'+
    '<p class="attendance-status" role="status">Loading today’s check-ins…</p><ul class="attendance-list" hidden></ul></div>');
  fetchAttendanceDay_(attendanceToday_()).then(function(response){
    if(!dialog.open)return;
    var status=dialog.querySelector('[role="status"]'),list=dialog.querySelector('.attendance-list');
    if(response?.ok!==true||!Array.isArray(response.entries)){
      status.classList.add('is-error');
      status.textContent=attendanceError_(response);
      return;
    }
    var directory=new Map(members.map(function(member){return [member.memberid,member.name];}));
    var count=response.entries.length;
    status.textContent=count?count+' '+(count===1?'check-in':'check-ins')+' · '+fmtDate(response.date):'No check-ins today.';
    list.innerHTML=response.entries.map(function(entry){
      return '<li><strong>'+E(directory.get(entry.memberId)||entry.memberId)+'</strong><span>'+E(attendanceTime_(entry.time))+'</span></li>';
    }).join('');
    list.hidden=!count;
  });
}

function attendanceTabEnabled_(){return isYes('showattendancetab');}

function syncAttendanceTab_(){
  var setting=$('attendanceSetting');
  if(!setting)return;
  if(!$('attendanceTabToggle')){
    setting.innerHTML='<label class="attendance-setting card" for="attendanceTabToggle"><span><strong>Show Attendance tab</strong>'+
      '<small>Browse and search check-ins by date.</small></span>'+
      '<input type="checkbox" role="switch" id="attendanceTabToggle"></label><p class="attendance-setting-status" id="attendanceSettingStatus" role="status"></p>';
    $('attendanceTabToggle').addEventListener('change',saveAttendanceTab_);
  }
  var enabled=attendanceTabEnabled_();
  $('attendanceTabToggle').checked=enabled;
  $('navAttendance').hidden=!enabled;
  $('tabAttendance').hidden=!enabled;
  $('attendanceQuickView').hidden=enabled;
  if(!enabled&&currentTab==='Attendance')goTab('More',true);
}

function saveAttendanceTab_(event){
  var input=event.currentTarget;
  if(!DASH_TOKEN){syncAttendanceTab_();return;}
  var value=input.checked?'yes':'no',token=DASH_TOKEN;
  var status=$('attendanceSettingStatus');
  input.disabled=true;
  status.textContent='Saving…';
  sendCmd({action:'updateConfig',key:'ShowAttendanceTab',value:value},function(response){
    input.disabled=false;
    if(token!==DASH_TOKEN){status.textContent='';syncAttendanceTab_();return;}
    var saved=response==='updated'||response==='inserted';
    if(saved)config.showattendancetab=value;
    syncAttendanceTab_();
    if(saved&&input.checked)prefetchAttendance_();
    status.textContent=saved?(input.checked?'Attendance tab enabled.':'Attendance tab hidden.'):
      'Could not save the setting. Please try again.';
  },true);
}

var attendancePageEntries=[],attendancePageRequest=0;
var attendanceDateCache=new Map(),attendancePending=new Map();
var attendancePrefetchDay='';

function updateAttendanceAfterCheckIn_(memberId,checkIn){
  var day=checkIn.date;
  var cached=attendanceDateCache.get(day);
  var pending=attendancePending.get(day);
  if(pending){
    attendancePending.delete(day);
    pending.controller.abort();
  }
  if(cached){
    var entries=cached.response.entries.filter(function(entry){return entry.memberId!==memberId;});
    entries.push({memberId:memberId,time:checkIn.time});
    entries.sort(function(a,b){return b.time.localeCompare(a.time);});
    cached.response={ok:true,date:day,entries:entries};
    cached.savedAt=0;
  }
}

function clearAttendancePage_(){
  attendancePageRequest++;
  attendancePageEntries=[];
  attendancePrefetchDay='';
  attendancePending.forEach(function(pending){pending.controller.abort();});
  attendancePending.clear();
  attendanceDateCache.clear();
  if($('pgAttendance'))$('pgAttendance').replaceChildren();
}

function attendanceToday_(){
  var parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'})
    .formatToParts(new Date());
  var values=Object.fromEntries(parts.map(function(part){return [part.type,part.value];}));
  return values.year+'-'+values.month+'-'+values.day;
}

function attendanceCacheFresh_(cached,day){
  return cached&&Date.now()-cached.savedAt<(day===attendanceToday_()?30000:300000);
}

function fetchAttendanceDay_(day,force){
  var cached=attendanceDateCache.get(day);
  if(!force&&attendanceCacheFresh_(cached,day))return Promise.resolve(cached.response);
  var pending=attendancePending.get(day);
  if(pending)return pending.promise;
  var task={controller:new AbortController()};
  attendancePending.set(day,task);
  task.promise=new Promise(function(resolve){
    var timer=setTimeout(function(){task.controller.abort();},15000);
    sendCmd({action:'getAttendance',date:day},function(response){
      clearTimeout(timer);
      if(attendancePending.get(day)===task){
        attendancePending.delete(day);
        if(response?.ok===true&&response.date===day&&Array.isArray(response.entries)){
          attendanceDateCache.delete(day);
          attendanceDateCache.set(day,{response:response,savedAt:Date.now()});
          if(attendanceDateCache.size>14)attendanceDateCache.delete(attendanceDateCache.keys().next().value);
        }
      }
      resolve(response);
    },true,task.controller.signal);
  });
  return task.promise;
}

function prefetchAttendance_(){
  if(!DASH_TOKEN||!attendanceTabEnabled_())return;
  var day=attendanceToday_(),token=DASH_TOKEN;
  if(attendancePrefetchDay===day)return;
  attendancePrefetchDay=day;
  function preload(){
    if(token===DASH_TOKEN&&attendanceTabEnabled_()&&attendancePrefetchDay===day)fetchAttendanceDay_(day);
  }
  if(window.requestIdleCallback)window.requestIdleCallback(preload,{timeout:1200});
  else setTimeout(preload,500);
}

function openAttendancePage_(){
  var page=$('pgAttendance');
  if(!page||!DASH_TOKEN)return;
  if(!$('attendanceDate')){
    page.innerHTML='<header class="attendance-page-head"><h2 id="attendancePageTitle">Attendance</h2>'+
      '<div class="attendance-total"><strong id="attendanceTotal">—</strong><span>Check-ins</span></div></header>'+
      '<div class="attendance-page-controls"><label for="attendanceDate">Date<input id="attendanceDate" type="date" required></label>'+
      '<button type="button" class="attendance-button" id="attendanceTodayButton">Today</button>'+
      '<label class="attendance-search" for="attendanceSearch">Find a member<input id="attendanceSearch" type="search" placeholder="Name, member ID, seat or phone"></label></div>'+
      '<section class="attendance-page-log" aria-labelledby="attendanceLogHeading">'+
      '<header><h3 id="attendanceLogHeading">Check-in log</h3><button type="button" class="attendance-button" id="attendanceRefresh">Refresh</button></header>'+
      '<p id="attendancePageStatus" class="attendance-status" role="status"></p>'+
      '<p id="attendanceSearchStatus" class="attendance-status" role="status"></p>'+
      '<ul id="attendancePageRows" class="attendance-page-rows" hidden></ul></section>';
    $('attendanceDate').value=attendanceToday_();
    $('attendanceDate').addEventListener('change',function(){loadAttendancePage_();});
    $('attendanceTodayButton').addEventListener('click',function(){$('attendanceDate').value=attendanceToday_();loadAttendancePage_();});
    $('attendanceRefresh').addEventListener('click',function(){loadAttendancePage_(true);});
    $('attendanceSearch').addEventListener('input',renderAttendancePageRows_);
  }
  loadAttendancePage_();
}

function loadAttendancePage_(force){
  if(!DASH_TOKEN||!attendanceTabEnabled_())return;
  var input=$('attendanceDate'),status=$('attendancePageStatus');
  if(!input)return;
  input.max=attendanceToday_();
  var day=input.value,request=++attendancePageRequest;
  var cached=attendanceDateCache.get(day);
  status.classList.remove('is-error');
  status.textContent='';
  attendancePageEntries=cached?cached.response.entries:[];
  $('attendanceTotal').textContent=cached?attendancePageEntries.length:'—';
  $('attendanceSearch').disabled=!attendancePageEntries.length;
  renderAttendancePageRows_();
  if(!input.validity.valid){
    $('attendanceSearchStatus').textContent='';
    status.textContent='Choose a date on or before today.';
    return;
  }
  if(!force&&attendanceCacheFresh_(cached,day))return;
  if(!cached)$('attendanceSearchStatus').textContent='';
  status.textContent=cached?'Refreshing check-ins…':'Loading check-ins…';
  fetchAttendanceDay_(day,force).then(function(response){
    if(request!==attendancePageRequest||!DASH_TOKEN||!attendanceTabEnabled_())return;
    if(response?.ok!==true||!Array.isArray(response.entries)||response.date!==day){
      status.classList.add('is-error');
      status.textContent=cached?'Could not refresh. Showing the last loaded check-ins.':
        response?.ok&&response.date!==day?'Past dates need Apps Script v13 or later.':attendanceError_(response);
      return;
    }
    status.textContent='';
    attendancePageEntries=response.entries;
    $('attendanceTotal').textContent=attendancePageEntries.length;
    $('attendanceSearch').disabled=!attendancePageEntries.length;
    renderAttendancePageRows_();
  });
}

function renderAttendancePageRows_(){
  var directory=new Map(members.map(function(member){return [member.memberid,member];}));
  var query=$('attendanceSearch').value.trim().toLowerCase();
  var rows=$('attendancePageRows'),status=$('attendanceSearchStatus');
  var matching=attendancePageEntries.filter(function(entry){
    var member=directory.get(entry.memberId);
    return [entry.memberId,member?.name,member?.seat,member?.phone,member?.email].some(function(value){
      return String(value||'').toLowerCase().includes(query);
    });
  });
  var day=$('attendanceDate').value;
  var expanded=rows.dataset.date===day?new Set(Array.from(rows.querySelectorAll('details[open]'),function(details){
    return details.dataset.memberId;
  })):new Set();
  rows.dataset.date=day;
  rows.innerHTML=matching.map(function(entry){
    return attendanceLogRow_(entry,directory.get(entry.memberId),expanded.has(entry.memberId));
  }).join('');
  rows.hidden=!matching.length;
  status.textContent=!attendancePageEntries.length?'No check-ins on this date.':
    !matching.length?'No members match your search.':query?matching.length+' of '+attendancePageEntries.length+' check-ins':'';
}

function attendanceLogRow_(entry,member,expanded){
  var time=attendanceTime_(entry.time),name=member?.name||entry.memberId;
  var photo=member?.photourl||'';
  var shift=member?.shift?seatShiftLabel_(member.shift.toUpperCase()):'';
  var status=String(member?.status||'').trim().toLowerCase();
  var statusLabel=status?status.charAt(0).toUpperCase()+status.slice(1):'—';
  var portrait='<span class="attendance-log-initials" aria-hidden="true">'+E(member?ini(name):'#')+
    (/^https?:\/\//i.test(photo)?'<img src="'+E(photo)+'" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.remove()">':'')+'</span>';
  var head='<span class="attendance-log-person">'+portrait+'<span class="attendance-log-identity">'+
    '<strong>'+E(name)+'</strong>'+(member?'<small>'+E(entry.memberId)+'</small>':'')+'</span></span>'+
    '<span class="attendance-log-booking">'+(member?
      '<strong>'+E(member.seat?'Seat '+member.seat:'No seat')+'</strong>'+(shift?'<small>'+E(shift)+'</small>':''):
      '<small>Profile unavailable</small>')+'</span>'+
    '<span class="attendance-log-plan">'+(member?'<strong>'+E(member.plan||'—')+'</strong><small>'+E(statusLabel)+'</small>':'')+'</span>'+
    '<time class="attendance-log-time"><span class="attendance-log-time-label">Checked in </span>'+E(time)+'</time>';
  if(!member)return '<li class="attendance-log-card"><div class="attendance-log-head">'+head+'</div></li>';
  var payment=payInfo(member),currency=cfg('currency','₹');
  var fields=[
    ['Seat',member.seat],['Shift',shift],['Plan',member.plan],['Member status',statusLabel],
    ['Starts',member.startdate?fmtDate(member.startdate):''],
    ['Expires',member.expirydate?fmtDate(member.expirydate):''],
    ['Amount paid',revenueReportMoney_(payment.paid,currency)],
    ['Fee balance',payment.price>0?revenueReportMoney_(payment.due,currency):'Fee not set'],
    ['Phone',member.phone],['Email',member.email],['Member ID',entry.memberId]
  ];
  return '<li class="attendance-log-card"><details data-member-id="'+E(entry.memberId)+'"'+(expanded?' open':'')+'>'+
    '<summary class="attendance-log-head">'+head+'<span class="attendance-log-chevron" aria-hidden="true"></span></summary>'+
    '<dl class="attendance-log-facts" aria-label="Current member details">'+fields.map(function(field){
    return '<div><dt>'+field[0]+'</dt><dd>'+E(field[1]||'—')+'</dd></div>';
  }).join('')+'</dl>'+
    '<div class="attendance-log-footer"><button type="button" class="attendance-button" data-summary-member="'+E(entry.memberId)+'" aria-label="View '+E(name)+'’s profile">View profile '+ico_('arrow-right',14)+'</button></div></details></li>';
}

window.addEventListener('hashchange',openAttendanceFromCard_);

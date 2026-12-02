function revenueReportOptions_(library, options){
  options=options||{};
  function clean(value,limit){
    return typeof value==='string'?Array.from(value.replace(/\s+/g,' ').trim()).slice(0,limit).join(''):'';
  }
  return {
    brand:clean(options.brand,80)||clean(library,80)||'Library',
    classification:options.classification===undefined?'Confidential':clean(options.classification,40),
    footerNote:clean(options.footerNote,140),
    includeMembers:options.includeMembers!==false
  };
}

function revenueReportCycleHtml_(cycle, rows, outlook, currency, includeMembers, allMonths){
  function money(value){return revenueReportMoney_(value,currency);}
  var range=revenueReportRange_(cycle);
  var metrics=[
    ['Payments received',money(cycle.revenue)],
    [cycle.done?'Total settled':'Booked',money(cycle.val)],
    ['Discounts',money(cycle.discount)],
    ['Members',E(cycle.count||0)]
  ];
  if(outlook){
    var settled=outlook.collected+outlook.extras;
    var rate=outlook.booked>0?Math.min(100,Math.round(settled/outlook.booked*100)):100;
    metrics.push(['Pending balance',money(outlook.outstanding)],['Collection rate',rate+'%'],
      ['Expected renewals ('+outlook.renewals.length+')',money(outlook.renewalAmt)],['Projected total',money(outlook.projected)]);
  }
  var change=Number.isFinite(cycle.mom)?(cycle.mom>0?'+':'')+Math.round(cycle.mom)+'%'+(cycle.done?'':' so far'):'';
  var memberRows=includeMembers?rows.map(function(row){
    return '<tr><td>'+E(row.name||'Unnamed')+'</td><td>'+E(row.seat||'-')+'</td><td class="floor">'+E(row.floorNo??'-')+'</td><td>'+E(row.plan||'-')+'</td><td>'+E(row.shift||'-')+'</td>'+
      '<td class="num">'+money(row.paid)+'</td><td class="num">'+money(row.discount)+'</td>'+
      (outlook?'<td class="num">'+money(row.due)+'</td>':'')+'</tr>';
  }).join(''):'';
  var note=cycle.done?'The summary uses the saved cycle snapshot.'+(includeMembers?' Member rows reflect available enrollment records and may differ from snapshot totals.':''):
    'Projection includes booked amounts and expected renewals. Payments received show cash recorded. Collection rate includes discounts as settled amounts.';
  if(includeMembers&&rows.length)note+=' Seat and floor show the current assignment.';
  return '<section class="cycle-detail"><h2>'+E(allMonths?range:'Cycle summary')+' <span class="status">'+(cycle.done?'Completed':'In progress')+'</span></h2><div class="metrics" aria-label="Revenue summary">'+
    metrics.map(function(metric){return '<div class="metric"><span>'+metric[0]+'</span><strong>'+metric[1]+'</strong></div>';}).join('')+
    '</div>'+(change?'<div class="cycle-change"><span>Change vs previous cycle</span><strong>'+E(change)+'</strong></div>':'')+
    '<p>'+note+'</p>'+(includeMembers?
    (rows.length?'<div class="table-scroll"><table class="member-table'+(outlook?' has-pending':'')+'" aria-label="Member payment details"><colgroup><col class="member-name"><col class="member-seat"><col class="member-floor"><col class="member-plan"><col class="member-shift"><col><col>'+(outlook?'<col>':'')+'</colgroup>'+
      '<thead><tr><td class="member-table-title" colspan="'+(outlook?8:7)+'"><strong>Member payment details</strong><span>'+E(range)+' | '+rows.length+' '+(rows.length===1?'record':'records')+'</span></td></tr>'+
      '<tr><th scope="col">Member</th><th scope="col">Seat</th><th scope="col" class="floor">Floor No.</th><th scope="col">Plan</th><th scope="col">Shift</th><th scope="col" class="num">Paid</th><th scope="col" class="num">Discount</th>'+
      (outlook?'<th scope="col" class="num">Pending</th>':'')+'</tr></thead><tbody>'+memberRows+'</tbody></table></div>':
      '<h3>Member payment details</h3><p>No member records are available for this cycle.</p>'):'')+
    '</section>';
}

function revenueReportMoney_(value,currency){
  return E(currency+(Number(value)||0).toLocaleString('en-IN',{maximumFractionDigits:2}));
}
function revenueReportDate_(value){
  return value?value.toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'}):'';
}
function revenueReportRange_(cycle){
  return cycle.start&&cycle.end?revenueReportDate_(cycle.start)+' - '+revenueReportDate_(cycle.end):cycle.label.replace(/\u2013/g,' - ');
}

function revenueReportCaption_(entries,allMonths){
  var first=entries[0].cycle,last=entries[entries.length-1].cycle;
  if(!allMonths||entries.length===1)return revenueReportRange_(first);
  var period=first.start&&last.end?revenueReportDate_(first.start)+' - '+revenueReportDate_(last.end):
    revenueReportRange_(first)+' through '+revenueReportRange_(last);
  return entries.length+' billing cycles | '+period;
}

function revenueReportCssText_(value){
  // Escape every code point before embedding custom text in the print stylesheet.
  return '"'+Array.from(value,function(character){return '\\'+character.codePointAt(0).toString(16)+' ';}).join('')+'"';
}

function revenueReportHtml_(entries, library, currency, generated, allMonths, options){
  var settings=revenueReportOptions_(library,options);
  var title=allMonths?'Revenue History Report':'Monthly Revenue Report';
  var caption=revenueReportCaption_(entries,allMonths);
  var summary=allMonths?revenueReportOverview_(entries,currency):'';
  var details=entries.map(function(entry){return revenueReportCycleHtml_(entry.cycle,entry.rows,entry.outlook,currency,settings.includeMembers,allMonths);}).join('');
  var footerBrand=[settings.brand,settings.classification].filter(Boolean).join(' | ');
  // Give long words a break opportunity in print margin boxes.
  var footerText=[footerBrand,settings.footerNote].filter(Boolean).join('\n').replace(/(\S{24})(?=\S)/gu,'$1\u200b');
  var generatedLabel='Generated '+revenueReportDate_(generated);
  var font='"Segoe UI",system-ui,sans-serif';
  var footerStyle='border-top:1px solid #cbd5e1;padding-top:2.5mm;vertical-align:top;color:#475569;font:8.5pt/1.35 '+font+';white-space:pre-wrap;';
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+E(settings.brand+' | '+title)+'</title><style>'+
    '@page{size:A4;margin:12mm 14mm 27mm;'+
    '@bottom-left{'+footerStyle+'width:139mm;padding-right:4mm;overflow-wrap:anywhere;content:'+revenueReportCssText_(footerText)+'}'+
    '@bottom-right{'+footerStyle+'width:43mm;text-align:right;content:'+revenueReportCssText_(generatedLabel+'\nPage ')+' counter(page) " of " counter(pages)}'+
    '}*{box-sizing:border-box}body{margin:0;color:#203247;background:#fff;font:13px/1.45 '+font+';print-color-adjust:exact;-webkit-print-color-adjust:exact}'+
    '@media screen{body{max-width:210mm;margin:24px auto;padding:0 16px}.print-tools{display:flex;justify-content:flex-end;margin-bottom:12px}.print-tools button{padding:8px 14px;border:1px solid #cbd5e1;border-radius:6px;background:#f4f6f8;color:#203247;font:inherit;cursor:pointer}}'+
    '@media screen and (max-width:600px){body .metrics{grid-template-columns:repeat(2,minmax(0,1fr))}.table-scroll{overflow-x:auto}.table-scroll table{min-width:560px}}'+
    '@media print{.print-tools,.has-page-footer footer{display:none}footer{break-inside:avoid}}'+
    'header{background:#203247;color:#fff;padding:21px 23px;margin-bottom:18px;overflow-wrap:anywhere;break-inside:avoid}h1{font-size:34px;line-height:1.15;letter-spacing:-.025em;margin:5px 0 7px}'+
    '.eyebrow{font-size:11px;letter-spacing:.08em;text-transform:uppercase;font-weight:700}.eyebrow,.range,header p{color:#e6edf4}.range,header p{font-size:13px}.status{display:inline-block;margin-left:8px;padding:2px 8px;background:#e6edf4;color:#394f63;border-radius:12px;font-size:11px;font-weight:600;vertical-align:middle}'+
    '.metrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin-bottom:9px;break-inside:avoid}.metric{padding:9px 10px;background:#f4f6f8;border:1px solid #d9e0e7;border-radius:4px}.metric:first-child{background:#e6edf4;border-color:#c0cedc}.metric span{font-size:12px;font-weight:600;color:#394f63}.metric strong{display:block;font-size:21px;line-height:1.25;margin-top:3px;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}'+
    '.cycle-change{display:flex;justify-content:space-between;gap:12px;border-bottom:1px solid #d9e0e7;padding:2px 0 7px;margin-bottom:9px;color:#394f63;font-size:12px;break-inside:avoid}.cycle-change strong{white-space:nowrap;font-variant-numeric:tabular-nums}'+
    'h2{margin:19px 0 9px;font-size:19px;line-height:1.2;break-after:avoid}p{margin:0 0 10px;color:#475569}table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:11.5px}thead{display:table-header-group}th,td{padding:6px 7px;border-bottom:1px solid #d9e0e7;text-align:left;overflow-wrap:anywhere}th{background:#394f63;color:#fff;font-weight:600}tr{break-inside:avoid}tbody tr:nth-child(even){background:#f4f6f8}.num{text-align:right;font-variant-numeric:tabular-nums}footer{margin-top:14px;padding-top:8px;border-top:1px solid #d9e0e7;color:#475569;font-size:11px;overflow-wrap:anywhere}'+
    '.cycle-detail{margin-top:20px}.cycle-detail h2{border-top:1px solid #c0cedc;padding-top:9px}.cycle-detail h3{margin:12px 0 6px;font-size:14px;break-after:avoid}.overview th:first-child{width:29%}.overview tfoot td{font-weight:700;background:#e6edf4}.overview{margin-bottom:18px}'+
    '.member-name{width:24%}.member-seat{width:9%}.member-floor{width:10%}.member-plan{width:19%}.member-shift{width:12%}.has-pending .member-name{width:21%}.has-pending .member-plan{width:16%}.member-table .floor{text-align:center}.member-table th.floor{background:#203247;white-space:nowrap;padding-inline:3px}.member-table td.floor{background:#e6edf4;font-weight:700}.member-table-title{padding:8px;background:#203247;color:white}.member-table-title strong{font-size:14px}.member-table-title span{display:block;color:#e6edf4;margin-top:2px}'+
    '</style></head><body><div class="print-tools"><button id="revenuePrint" type="button">Print / Save as PDF</button></div>'+
    '<header><div class="eyebrow">'+E(settings.brand)+'</div><h1>'+title+'</h1><div class="range">'+E(caption)+'</div>'+
    (settings.includeMembers?'':'<p>Summary only</p>')+'</header>'+summary+details+
    '<footer><strong>'+E(footerBrand)+'</strong>'+(settings.footerNote?'<div>'+E(settings.footerNote)+'</div>':'')+'<div>'+E(generatedLabel)+'</div></footer></body></html>';
}

function revenueReportOverview_(entries,currency){
  var received=0,discount=0,settled=0;
  var rows=entries.map(function(entry){
    var cycle=entry.cycle;
    var cash=Number(cycle.revenue)||0, disc=Number(cycle.discount)||0;
    var total=cycle.done?(Number(cycle.val)||0):cash+disc;
    received+=cash;discount+=disc;settled+=total;
    return '<tr><td>'+E(revenueReportRange_(cycle))+'</td><td>'+(cycle.done?'Completed':'In progress')+'</td>'+
      [cash,disc,total].map(function(value){return '<td class="num">'+revenueReportMoney_(value,currency)+'</td>';}).join('')+'<td class="num">'+E(cycle.count||0)+'</td></tr>';
  }).join('');
  return '<section class="overview"><h2>Cycle comparison</h2><p>Settled amounts include discounts. Pending balances and projected renewals appear in the current cycle details.</p>'+
    '<div class="table-scroll"><table><thead><tr><th>Billing cycle</th><th>Status</th><th class="num">Received</th><th class="num">Discounts</th><th class="num">Settled</th><th class="num">Members</th></tr></thead><tbody>'+rows+
    '</tbody><tfoot><tr><td colspan="2">All cycles</td>'+[received,discount,settled].map(function(value){return '<td class="num">'+revenueReportMoney_(value,currency)+'</td>';}).join('')+'<td></td></tr></tfoot></table></div></section>';
}

function revenueWorkbook_(xlsx, entries, currency, metadata){
  metadata=metadata||{};
  var settings=revenueReportOptions_(metadata.library,metadata.options);
  var workbook=xlsx.utils.book_new();
  var title=metadata.allMonths?'Revenue History Report':'Monthly Revenue Report';
  workbook.Props={Title:title,Company:settings.brand,Subject:settings.classification};
  var summary=[['Billing cycle','Status','Received','Discounts','Settled','Booked','Members','Pending','Collection rate','Expected renewals','Renewal estimate','Projected','Change vs prior','Available member rows','Currency','Cycle start','Cycle end']];
  var members=[['Billing cycle','Member','Seat','Floor No.','Plan','Shift','Paid','Discount','Pending','Currency']];
  var moneyFormat='#,##0.00;(#,##0.00)';
  function excelDate(date){
    return date?{t:'n',v:Date.UTC(date.getFullYear(),date.getMonth(),date.getDate())/86400000+25569,z:'dd mmm yyyy'}:null;
  }
  entries.forEach(function(entry){
    var cycle=entry.cycle,outlook=entry.outlook,range=revenueReportRange_(cycle);
    var received=Number(cycle.revenue)||0,discount=Number(cycle.discount)||0;
    var rate=outlook?(outlook.booked>0?Math.min(1,(outlook.collected+outlook.extras)/outlook.booked):1):null;
    summary.push([range,cycle.done?'Completed':'In progress',received,discount,cycle.done?cycle.val:received+discount,
      cycle.done?null:cycle.val,cycle.count||0,outlook?outlook.outstanding:null,rate,outlook?outlook.renewals.length:null,
      outlook?outlook.renewalAmt:null,outlook?outlook.projected:null,Number.isFinite(cycle.mom)?cycle.mom/100:null,entry.rows.length,currency,
      excelDate(cycle.start),excelDate(cycle.end)]);
    if(settings.includeMembers)entry.rows.forEach(function(row){
      members.push([range,row.name||'',row.seat||'',row.floorNo??null,row.plan||'',row.shift||'',row.paid,row.discount,outlook?row.due:null,currency]);
    });
  });
  function addSheet(name,rows,widths,formats,filter){
    var sheet=xlsx.utils.aoa_to_sheet(rows);
    sheet['!cols']=widths.map(function(width){return {wch:width};});
    if(filter)sheet['!autofilter']={ref:sheet['!ref']};
    Object.keys(formats).forEach(function(column){
      for(var i=2;i<=rows.length;i++){
        var cell=sheet[column+i];if(cell)cell.z=formats[column];
      }
    });
    xlsx.utils.book_append_sheet(workbook,sheet,name);
    return sheet;
  }
  function total(column){
    var index=xlsx.utils.decode_col(column);
    var value=summary.slice(1).reduce(function(sum,row){return sum+(Number(row[index])||0);},0);
    return {t:'n',v:value,f:"SUM('Cycle summary'!"+column+'2:'+column+summary.length+')',z:moneyFormat};
  }
  var overview=[
    [title],['Brand',settings.brand],['Reporting period',revenueReportCaption_(entries,metadata.allMonths)],
    ['Generated',excelDate(metadata.generated)],['Classification',settings.classification||null],
    ['Member detail',settings.includeMembers?'Included when available':'Summary only'],[],
    ['Metric','Amount','Currency'],['Payments received',total('C'),currency],['Discounts',total('D'),currency],
    ['Total settled',total('E'),currency]
  ];
  if(entries.some(function(entry){return entry.outlook;}))overview.push(['Current pending balance',total('H'),currency]);
  var notesStart=overview.length+2;
  overview.push([],['About the figures'],['Settled includes recorded payments and discounts.'],
    ['Completed-cycle totals use saved snapshots.']);
  if(settings.includeMembers)overview.push(['Member payment rows show current seat and floor assignments.']);
  var overviewSheet=addSheet('Overview',overview,[32,47,13],{},false);
  overviewSheet['!merges']=['A1:C1','B2:C2','B3:C3','B4:C4','B5:C5','B6:C6'].map(xlsx.utils.decode_range);
  for(var row=notesStart;row<=overview.length;row++){
    overviewSheet['!merges'].push(xlsx.utils.decode_range('A'+row+':C'+row));
  }
  addSheet('Cycle summary',summary,[32,16,14,14,14,14,12,14,18,20,19,15,19,24,12,16,16],
    {C:moneyFormat,D:moneyFormat,E:moneyFormat,F:moneyFormat,H:moneyFormat,I:'0.0%',K:moneyFormat,L:moneyFormat,M:'0.0%'},true);
  if(settings.includeMembers)addSheet('Member payments',members,[32,30,13,13,25,13,14,14,14,12],
    {G:moneyFormat,H:moneyFormat,I:moneyFormat},true);
  return workbook;
}

function reportWorkbookBytes_(xlsx,workbook){
  // The bundled SheetJS writer handles cell values and number formats. Add the
  // report's native Excel styles to its generated OOXML before downloading.
  var zip=xlsx.CFB.read(new Uint8Array(xlsx.write(workbook,{type:'array',bookType:'xlsx'})),{type:'array'});
  var decoder=new TextDecoder(),encoder=new TextEncoder();
  function update(path,transform){
    var part=xlsx.CFB.find(zip,'/xl/'+path);
    part.content=encoder.encode(transform(decoder.decode(part.content)));
    part.size=part.content.length;
  }
  var themes={
    title:['FFFFFF','203247',21,true], header:['FFFFFF','394F63',11,true],
    floorHeader:['FFFFFF','203247',11,true,'center'], floor:['203247','E6EDF4',11,true,'center'],
    plain:['203247','FFFFFF',11], stripe:['203247','F4F6F8',11],
    primary:['203247','E6EDF4',11,true], primaryValue:['203247','E6EDF4',15,true], metric:['203247','F4F6F8',11,true],
    note:['475569','F4F6F8',10,false,null,true], metadata:['203247','F4F6F8',11,false,null,true]
  };
  var fonts=[],fills=[],baseFormats=[],formats=[],styled=new Map();
  var stylesXml=decoder.decode(xlsx.CFB.find(zip,'/xl/styles.xml').content);
  var baseCounts={};
  ['fonts','fills','cellXfs'].forEach(function(tag){
    baseCounts[tag]=Number(stylesXml.match(new RegExp('<'+tag+' count="(\\d+)"'))[1]);
  });
  var originalXfs=stylesXml.match(/<cellXfs[^>]*>(.*?)<\/cellXfs>/)[1];
  Array.from(originalXfs.matchAll(/<xf\b[^>]*\bnumFmtId="(\d+)"[^>]*>/g)).forEach(function(match){baseFormats.push(match[1]);});
  var themeIds={};
  function style(name,base,alignment){
    var key=name+':'+base+':'+alignment;
    if(styled.has(key))return styled.get(key);
    var theme=themes[name],color=theme[0],fill=theme[1],size=theme[2],bold=theme[3],align=theme[4]||alignment,wrap=theme[5];
    if(!themeIds[name]){
      themeIds[name]=[baseCounts.fonts+fonts.length,baseCounts.fills+fills.length];
      fonts.push('<font>'+(bold?'<b/>':'')+'<sz val="'+size+'"/><color rgb="FF'+color+'"/><name val="Segoe UI"/><family val="2"/></font>');
      fills.push('<fill><patternFill patternType="solid"><fgColor rgb="FF'+fill+'"/><bgColor indexed="64"/></patternFill></fill>');
    }
    var ids=themeIds[name],index=baseCounts.cellXfs+formats.length;
    formats.push('<xf numFmtId="'+baseFormats[base]+'" fontId="'+ids[0]+'" fillId="'+ids[1]+'" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyAlignment="1">'+
      '<alignment vertical="center" horizontal="'+align+'"'+(align==='center'?'':' indent="1"')+(wrap?' wrapText="1"':'')+'/></xf>');
    styled.set(key,index);
    return index;
  }
  workbook.SheetNames.forEach(function(name,index){
    var sheet=workbook.Sheets[name],overview=name==='Overview';
    var revenue=overview&&sheet.A8?.v==='Metric';
    var floorColumns=new Set();
    var currencyColumn;
    Object.keys(sheet).forEach(function(address){
      var col=address.match(/^([A-Z]+)1$/);
      if(col&&/^Floor No\.$|^Current floor$|^Floor$/.test(sheet[address].v))floorColumns.add(col[1]);
      if(col&&sheet[address].v==='Currency')currencyColumn=col[1];
    });
    var tab=overview?'203247':'394F63';
    var noteStart=revenue?(sheet.A12?.v==='Current pending balance'?14:13):12;
    function themeFor(row,col){
      if(overview){
        if(row===1)return 'title';
        if(revenue&&(row===8||row===noteStart))return 'header';
        if(revenue&&row===9)return col==='B'?'primaryValue':'primary';
        if(revenue&&row>=10&&row<=12)return 'metric';
        if(row>=noteStart)return 'note';
        if(row===2||revenue&&row===3)return 'metadata';
      }else{
        if(row===1)return floorColumns.has(col)?'floorHeader':'header';
        if(floorColumns.has(col))return 'floor';
        if(col==='B'&&name==='Cycle summary')return sheet[col+row].v==='Completed'?'metric':'primary';
      }
      return row%2===0?'plain':'stripe';
    }
    function rowHeight(row){
      if(row===1)return overview?42:27;
      if(!overview)return 20;
      if(row===2||revenue&&row===3)return 31;
      if(revenue&&row===9)return 29;
      if(row>=noteStart)return revenue?21:32;
      return 22;
    }
    function alignmentFor(row,col){
      if(revenue&&row>=8&&row<=12)return col==='C'?'center':col==='B'?'right':'left';
      if(revenue)return 'left';
      if(col===currencyColumn)return 'center';
      return sheet[col+row]?.t==='n'?'right':'left';
    }
    update('worksheets/sheet'+(index+1)+'.xml',function(xml){
      return xml.replace('<dimension','<sheetPr><tabColor rgb="FF'+tab+'"/></sheetPr><dimension')
        .replace('<sheetView workbookViewId="0"/>','<sheetView showGridLines="0" workbookViewId="0">'+
          (overview?'':'<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/>')+'</sheetView>')
        .replace(/<row r="(\d+)"[^>]*>/g,function(tag,row){
          return tag.slice(0,-1)+' ht="'+rowHeight(+row)+'" customHeight="1">';
        }).replace(/<c r="([A-Z]+)(\d+)"[^>]*>/g,function(tag,col,row){
          var base=tag.match(/ s="(\d+)"/);
          return tag.slice(0,-1).replace(/ s="\d+"/,'')+' s="'+style(themeFor(+row,col),base?+base[1]:0,alignmentFor(+row,col))+'">';
        });
    });
  });
  update('styles.xml',function(xml){
    [['fonts',fonts],['fills',fills],['cellXfs',formats]].forEach(function(section){
      var tag=section[0],items=section[1];
      xml=xml.replace(new RegExp('<'+tag+' count="\\d+">'),'<'+tag+' count="'+(baseCounts[tag]+items.length)+'">')
        .replace('</'+tag+'>',items.join('')+'</'+tag+'>');
    });
    return xml;
  });
  return xlsx.CFB.write(zip,{type:'array',fileType:'zip',compression:true});
}

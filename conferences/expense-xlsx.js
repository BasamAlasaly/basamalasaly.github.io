(() => {
'use strict';
const schema='http://schemas.openxmlformats.org/';
const main=schema+'spreadsheetml/2006/main', rel=schema+'officeDocument/2006/relationships';
const mime='application/vnd.openxmlformats-officedocument.spreadsheetml.';
const prolog='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const cols='ABCDEFGHIJKLMNOPQRSTUVWXYZ';
function text(value){
  const s=String(value??'');
  if(s.length>32767)throw Error('A report cell is too long for Excel. Shorten the notes or export CSV.');
  return s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g,'')
    .replace(/_(?=x[\da-f]{4}_)/gi,'_x005F_')
    .replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
}
function cell(address,value,style){
  const start='<c r="'+address+'" s="'+style+'"';
  if(typeof value==='number'){
    // Excel keeps 15 significant digits. Never silently drop cents.
    if(!Number.isSafeInteger(value)||Math.abs(value)>=1e15)throw Error('Amount exceeds Excel precision. Export CSV instead.');
    return start+'><v>'+(value/100).toFixed(2)+'</v></c>';
  }
  // Explicit strings keep receipt references and pasted text out of formulas.
  return start+' t="inlineStr"><is><t xml:space="preserve">'+text(value)+'</t></is></c>';
}
function styles(){
  const fonts=[['20343D',11],['FFFFFF',18,true],['345561',10],['FFFFFF',10,true],
    ['075E55',12,true],['9D4210',10,true],['20343D',11,true]];
  const fills=['132F40','E8F0F4','11695F','F2F7F8','DBF0E9','FFF0DF'];
  // font, fill, currency
  const formats=[[0,0],[1,2],[2,3],[3,4],[0,5],[0,0,true],[0,5,true],[4,6],
    [4,6,true],[5,7],[6,0],[6,5]];
  return '<styleSheet xmlns="'+main+'">'+
    '<numFmts count="1"><numFmt numFmtId="164" formatCode="&quot;$&quot;#,##0.00;[Red](&quot;$&quot;#,##0.00);&quot;$0.00&quot;"/></numFmts>'+
    '<fonts count="'+fonts.length+'">'+fonts.map(([color,size,bold])=>'<font>'+(bold?'<b/>':'')+
      '<sz val="'+size+'"/><color rgb="FF'+color+'"/><name val="Calibri"/></font>').join('')+'</fonts>'+
    '<fills count="'+(fills.length+2)+'"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'+
    fills.map(color=>'<fill><patternFill patternType="solid"><fgColor rgb="FF'+color+'"/><bgColor indexed="64"/></patternFill></fill>').join('')+'</fills>'+
    '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'+
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'+
    '<cellXfs count="'+formats.length+'">'+formats.map(([font,fill,currency])=>
      '<xf xfId="0" fontId="'+font+'" fillId="'+fill+'" borderId="0" numFmtId="'+(currency?164:0)+
      '" applyFont="1" applyFill="1" applyNumberFormat="1" applyAlignment="1"><alignment vertical="center" horizontal="'+
      (currency?'right':'left')+'" wrapText="1" indent="1"/></xf>').join('')+'</cellXfs>'+
    '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
}
function sheet(widths,table=false){
  const rows=[],merges=[],last=cols[widths.length-1];
  function row(values,styles=[],height=26,merge=false){
    const n=rows.length+1;
    if(n>1048576)throw Error('Too many rows for an Excel sheet. Export CSV instead.');
    if(merge)merges.push('A'+n+':'+last+n);
    const cells=values.map((value,i)=>{
      const width=(merge?widths.reduce((sum,x)=>sum+x,0):widths[i])-4;
      const lines=String(value??'').split('\n').reduce((sum,line)=>sum+Math.max(1,Math.ceil(line.length/width)),0);
      height=Math.min(408,Math.max(height,6+16*lines));
      const style=styles[i]??(typeof value==='number'?(n%2?6:5):(n%2?4:0));
      return cell(cols[i]+n,value,style);
    });
    rows.push('<row r="'+n+'" ht="'+height+'" customHeight="1">'+cells.join('')+'</row>');
  }
  const band=(title,style=2,height=26)=>row([title],[style],height,true);
  const header=labels=>row(labels,labels.map(()=>3),34);
  function xml(){
    const range='A3:'+last+rows.length;
    return '<worksheet xmlns="'+main+'"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>'+
      '<dimension ref="A1:'+last+rows.length+'"/><sheetViews><sheetView workbookViewId="0" showGridLines="0">'+
      (table?'<pane ySplit="3" topLeftCell="A4" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft"/>':'')+
      '</sheetView></sheetViews><cols>'+widths.map((w,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+w+'" customWidth="1"/>').join('')+
      '</cols><sheetData>'+rows.join('')+'</sheetData>'+(table&&rows.length>3?'<autoFilter ref="'+range+'"/>':'')+
      '<mergeCells count="'+merges.length+'">'+merges.map(ref=>'<mergeCell ref="'+ref+'"/>').join('')+'</mergeCells>'+
      '<pageMargins left="0.35" right="0.35" top="0.5" bottom="0.5" header="0.2" footer="0.2"/>'+
      '<pageSetup paperSize="1" orientation="'+(table?'landscape':'portrait')+'" fitToWidth="1" fitToHeight="0"/></worksheet>';
  }
  return {row,header,band,xml};
}
function sheets({conference,generated,requester,expenses,funding,totals}){
  const {total,personal,allocated,available,remaining}=totals;
  const proposed=funding?.status==='proposed',estimate=proposed&&funding.cents>0;
  const request=estimate?'Estimated request':'To request';
  const label=conference+'   ·   '+generated+'   ·   USD';
  const summary=sheet([28,20,34,21]);
  summary.band('Reimbursement request',1,42);
  summary.band(label);
  if(requester)summary.band('Requested by '+requester);
  summary.header(['Reconciliation','Amount','Basis','Status']);
  summary.row(['Paid',total,'All recorded expenses',expenses.length+(expenses.length===1?' expense':' expenses')]);
  summary.row(['Excluded',-personal,'Personal or excluded costs','']);
  if(funding)summary.row(['Funding applied',-allocated,funding.title,proposed?'Proposed':'Confirmed'],
    [null,null,null,proposed?9:7]);
  summary.row([request,remaining,'',''],[7,8,7,7],36);
  if(funding){
    summary.row([],[],12);
    summary.header(['Funding source','Total award','Applied to expenses','Unallocated']);
    summary.row([funding.title,funding.cents,allocated,available]);
    if(estimate)summary.band('The request assumes the proposed funding allocation is approved.',9);
    if(funding.notes)summary.band(funding.notes);
  }
  const missing=expenses.filter(e=>!e.receiptNames.length).length;
  summary.row([],[],12);
  summary.band('Supporting receipts',3);
  summary.band((expenses.length-missing)+' of '+expenses.length+' expenses have receipts. '+
    (missing?'Filter the Expenses sheet by Missing to review gaps.':'See the Expenses sheet for file references.'),missing?9:2);
  summary.band('The expense numbers match the files in the receipts folder. Itemized amounts are already included in the expense totals.');
  const schedule=sheet([10,16,30,19,16,16,17,19,15,31,36],true);
  schedule.band('Expense schedule',1,40);
  schedule.band(label+(estimate?'   ·   Funding proposed':''));
  schedule.header(['No.','Date','Description','Category','Paid','Excluded','Funding applied',request,'Receipt','Receipt files','Notes']);
  const items=sheet([13,34,19,22,16,16,16],true);
  items.band('Receipt itemization',1,40);
  items.band(label+'   ·   Included amounts are shown before funding.');
  items.header(['Expense','Description','Type','Treatment','Paid','Included','Excluded']);
  let hasItems=false;
  for(const e of expenses){
    const attached=e.receiptNames.length;
    schedule.row([e.number,e.date,e.title,e.category,e.cents,e.personal,e.allocated,e.cents-e.personal-e.allocated,
      attached?'Attached':'Missing',e.receiptNames.join('\n'),e.notes],{0:10,7:8,8:attached?null:9});
    if(!e.split)continue;
    hasItems=true;
    const {shares}=window.TripExpenseReport.split(e.split);
    for(const line of e.split.lines){
      items.row([e.number,line.title,{item:'Item',beverage:'Beverage',alcohol:'Alcohol'}[line.kind],
        line.included?'Included':'Excluded',line.cents,line.included?line.cents:0,line.included?0:line.cents],{3:line.included?null:9});
    }
    for(const key of ['tax','fees','tip']){
      const full=e.split[key];
      items.row([e.number,{tax:'Tax',fees:'Fees',tip:'Tip'}[key],'Charge',e.split.custom?'Exact':'Proportional',
        full,shares[key],full-shares[key]]);
    }
  }
  return {Summary:summary.xml(),Expenses:schedule.xml(),...(hasItems?{Itemization:items.xml()}:{})};
}
async function build(packet){
  const parts=[];
  function add(name,xml){parts.push({name,blob:new Blob([prolog,xml])})}
  const pages=sheets(packet),names=Object.keys(pages);
  const relationships=links=>'<Relationships xmlns="'+schema+'package/2006/relationships">'+
    links.map(([type,target],i)=>'<Relationship Id="rId'+(i+1)+'" Type="'+rel+'/'+type+'" Target="'+target+'"/>').join('')+'</Relationships>';
  const path=i=>'worksheets/sheet'+(i+1)+'.xml';
  const types={'workbook.xml':'sheet.main','styles.xml':'styles'};
  names.forEach((name,i)=>{types[path(i)]='worksheet';add('xl/'+path(i),pages[name])});
  add('[Content_Types].xml','<Types xmlns="'+schema+'package/2006/content-types">'+
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'+
    Object.entries(types).map(([name,type])=>'<Override PartName="/xl/'+name+'" ContentType="'+mime+type+'+xml"/>').join('')+'</Types>');
  add('_rels/.rels',relationships([['officeDocument','xl/workbook.xml']]));
  add('xl/_rels/workbook.xml.rels',relationships([...names.map((_,i)=>['worksheet',path(i)]),['styles','styles.xml']]));
  add('xl/workbook.xml','<workbook xmlns="'+main+'" xmlns:r="'+rel+'"><bookViews><workbookView/></bookViews><sheets>'+
    names.map((name,i)=>'<sheet name="'+name+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join('')+'</sheets></workbook>');
  add('xl/styles.xml',styles());
  return new Blob([await window.TripReceiptZip.pack(parts)],{type:mime+'sheet'});
}
window.TripExpenseXlsx=Object.freeze({build});
})();

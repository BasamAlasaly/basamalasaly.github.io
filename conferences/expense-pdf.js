(() => {
'use strict';
// Letter pages, top-down coordinates in points. The object table contains
// only ASCII commands, except for length-delimited JPEG and text data.
const ink='0.08 0.17 0.20',teal='0.01 0.38 0.34',gray='0.26 0.35 0.38',light='0.83 0.87 0.87';
const n=x=>Number(x.toFixed(2));
const clean=value=>String(value??'').normalize('NFC').replace(/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069\s]+/g,' ').trim();
const specials='€\0‚ƒ„…†‡ˆ‰Š‹Œ\0Ž\0\0‘’“”•–—˜™š›œ\0žŸ';
function byte(c){
  const code=c.codePointAt(0);
  if(code<=255)return code;
  const index=specials.indexOf(c);
  return index<0?-1:index+128;
}
// Hex encoding keeps arbitrary input outside the PDF command language.
const hex=s=>Array.from(s,c=>byte(c).toString(16).padStart(2,'0')).join('');
function writer(){
  const objects=[null,null,null];
  const add=body=>objects.push(body)-1;
  for(const font of ['Helvetica','Helvetica-Bold']){
    add(['<< /Type /Font /Subtype /Type1 /BaseFont /'+font+' /Encoding /WinAnsiEncoding >>']);
  }
  const stream=(dict,data)=>add(['<< '+dict+' /Length '+data.length+' >>\nstream\n',data,'\nendstream']);
  function finish(pages){
    const refs=pages.map(page=>{
      const contents=stream('',page.ops.join('\n'));
      return add(['<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> /XObject << '+
        page.images.join(' ')+' >> >> /Contents '+contents+' 0 R >>'])+' 0 R';
    });
    objects[1]=['<< /Type /Catalog /Pages 2 0 R >>'];
    objects[2]=['<< /Type /Pages /Count '+pages.length+' /Kids ['+refs.join(' ')+'] >>'];
    const parts=['%PDF-1.4\n'],offsets=['0000000000 65535 f \n'];
    let size=parts[0].length;
    for(let i=1;i<objects.length;i++){
      offsets.push(String(size).padStart(10,'0')+' 00000 n \n');
      for(const part of [i+' 0 obj\n',...objects[i],'\nendobj\n']){
        parts.push(part);size+=part.length;
      }
    }
    parts.push('xref\n0 '+objects.length+'\n'+offsets.join('')+'trailer\n<< /Size '+objects.length+' /Root 1 0 R >>\nstartxref\n'+size+'\n%%EOF\n');
    return new Blob(parts,{type:'application/pdf'});
  }
  return {stream,finish};
}

async function build(packet){
  const {expenses,funding,totals:t}=packet;
  const {money,split,calculate}=window.TripExpenseReport;
  const check=calculate(expenses,funding);
  if(Object.keys(check).some(k=>t[k]!==check[k]))throw Error('Refresh the expense totals before exporting.');
  const estimated=funding?.status==='proposed'&&funding.cents>0;
  const labels=['Paid','Excluded',estimated?'Proposed funding':'Funding applied',estimated?'Estimated request':'To request'];
  const pdf=writer(),pages=[];
  const canvas=typeof document!=='undefined'?document.createElement('canvas'):null;
  const ctx=canvas?.getContext('2d');
  const font=(size,bold)=>(bold?'bold ':'')+size+'px Arial, sans-serif';
  let page,y,section='';
  function width(s,size,bold){
    if(ctx){
      ctx.font=font(size,bold);
      return ctx.measureText(s).width*1.025;
    }
    return Array.from(s).length*size;
  }
  function text(s,x,base,size=10,bold=false,color=ink,right=false,max=528){
    s=clean(s);
    if(!s)return;
    const w=width(s,size,bold);
    const scale=Math.min(1,max/(w||1));
    if(right)x-=w*scale;
    if(Array.from(s).some(c=>byte(c)<0)){
      // Preserve scripts outside WinAnsi without sending data to a font service.
      if(!ctx)throw Error('This browser cannot render all characters in the report.');
      const pw=canvas.width=Math.ceil(w*4)+16,ph=canvas.height=Math.ceil(size*7);
      ctx.fillStyle='white';ctx.fillRect(0,0,pw,ph);
      ctx.font=font(size*4,bold);ctx.fillStyle='#142c33';ctx.fillText(s,8,size*5);
      const bytes=Uint8Array.from(atob(canvas.toDataURL('image/jpeg',0.97).split(',')[1]),c=>c.charCodeAt(0));
      const id=pdf.stream('/Type /XObject /Subtype /Image /Width '+pw+' /Height '+ph+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode',bytes);
      page.images.push('/Im'+id+' '+id+' 0 R');
      page.ops.push('q '+n(pw*scale/4)+' 0 0 '+n(ph/4)+' '+n(x-2)+' '+n(792-base+size*1.25-ph/4)+' cm /Im'+id+' Do Q');
    }else{
      page.ops.push('BT /F'+(bold?2:1)+' '+size+' Tf '+color+' rg '+n(scale*100)+' Tz '+n(x)+' '+n(792-base)+' Td <'+hex(s)+'> Tj ET');
    }
  }
  function rule(top,color=light,height=0.65){
    page.ops.push(color+' rg 42 '+n(792-top)+' 528 '+height+' re f');
  }
  function next(){
    page={ops:[],images:[]};pages.push(page);
    text('CONFERENCE PLANNER     /     EXPENSES',42,39,9,true,teal);
    text('Prepared '+packet.generated+'     ·     USD',570,39,9,false,gray,true);
    rule(51,teal,1.5); y=74;
    if(section){text(section+'  /  continued',42,y,10,true,teal);y+=20}
  }
  function need(h){if(y+h>733)next()}
  function wrap(value,size,bold,max){
    const lines=[];
    let row='';
    for(const word of clean(value).split(' ')){
      const trial=row?row+' '+word:word;
      if(width(trial,size,bold)<=max){row=trial;continue}
      if(row)lines.push(row);
      row='';
      // Paths and pasted reference strings can be longer than a line.
      for(const c of word){
        if(row&&width(row+c,size,bold)>max){lines.push(row);row=''}
        row+=c;
      }
    }
    if(row)lines.push(row);
    return lines;
  }
  function para(value,size=10,bold=false,color=ink,x=42,max=570-x){
    for(const line of wrap(value,size,bold,max)){
      need(size+5);text(line,x,y,size,bold,color,false,max);y+=size+5;
    }
  }
  function figures(values,large=false){
    need(41);
    labels.forEach((label,i)=>{
      const x=42+i*134;
      text(label,x,y,9,true,gray);
      text(money(values[i]),x,y+(large?22:16),large?17:11,true,i===3?teal:ink,false,122);
    });
    y+=large?46:36;
  }
  next();
  text('Reimbursement request',42,91,25,true);y=113;
  para(packet.conference,13,false,teal);
  if(clean(packet.requester))para('Requested by  ·  '+packet.requester,11);
  y+=10;
  figures([t.total,t.personal,t.allocated,t.remaining],true);
  if(funding){
    section='Funding adjustment';
    need(55);
    para('Funding adjustment  /  '+(funding.status==='proposed'?'Proposed':'Confirmed')+'  ·  '+funding.title,11,true);
    para('Total funding '+money(funding.cents)+'     ·     '+(estimated?'Proposed allocation ':'Applied to expenses ')+money(-t.allocated)+'     ·     Unallocated '+money(t.available),10);
    if(estimated)para('The request is an estimate based on proposed funding. Only the allocated amount reduces the request.',9,false,teal);
    if(funding.notes)para('Notes  ·  '+funding.notes,10,false,gray);
    y+=7;
  }
  section='';
  function breakdown(detail){
    const shares=split(detail).shares;
    function heading(){
      text('Receipt breakdown',42,y,9,true,teal);
      ['Full','Included','Excluded'].forEach((s,i)=>text(s,380+95*i,y,9,true,gray,true));
      y+=16;
    }
    function row(name,full,included){
      const lines=wrap(name,9,false,244);
      lines.forEach((line,index)=>{
        if(y+15>733){next();heading()}
        text(line,49,y,9,false,ink,false,244);
        if(index===0)[full,included,full-included].forEach((v,i)=>text(money(v),380+95*i,y,9,false,ink,true,85));
        y+=14;
      });
    }
    need(34);heading();
    for(const l of detail.lines){
      row(l.title+(l.kind==='item'?'':l.kind==='alcohol'?'  ·  Alcohol':'  ·  Beverage'),l.cents,l.included?l.cents:0);
    }
    for(const key of ['tax','fees','tip']){
      if(detail[key])row(key[0].toUpperCase()+key.slice(1)+(detail.custom==null?'  ·  Proportional':'  ·  Exact'),detail[key],shares[key]);
    }
    y+=4;
  }
  for(const e of expenses){
    need(e.split?143:107);
    section='Expense '+e.number;
    rule(y-5);y+=12;
    para(section+'     /     '+e.date+'     /     '+e.category,9,true,teal);
    para(e.title,13,true);y+=4;
    figures([e.cents,e.personal,e.allocated,e.cents-e.personal-e.allocated]);
    if(e.split)breakdown(e.split);
    if(e.notes)para('Notes  ·  '+e.notes,10,false,gray);
    para(e.receiptNames.length?'Receipts  ·  '+e.receiptNames.join('    |    '):'Missing receipt',9,false,e.receiptNames.length?gray:'0.53 0.23 0.05');
    y+=13;section='';
  }
  pages.forEach((p,i)=>{
    page=p;rule(750);
    text('Reimbursement request     /     '+expenses.length+(expenses.length===1?' expense':' expenses'),42,767,9,false,gray);
    text('Page '+(i+1)+' of '+pages.length,570,767,9,true,gray,true);
  });
  return pdf.finish(pages);
}
window.TripExpensePdf=Object.freeze({build});
})();

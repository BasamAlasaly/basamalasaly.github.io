(() => {
'use strict';

// Money stays in integer cents from form entry through the final CSV.
function parseCents(value){
  const text=String(value??'').trim();
  if(!text)return 0;
  if(!/^\$?(?:(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{0,2})?|\.\d{1,2})$/.test(text))
    throw Error('Enter a nonnegative dollar amount with up to two decimal places.');
  const [whole,fraction='']=text.replace(/[$,]/g,'').split('.');
  const cents=Number(whole+fraction.padEnd(2,'0'));
  if(!Number.isSafeInteger(cents))throw Error('That amount is too large.');
  return cents;
}
function decimal(cents,formatted=false){
  if(!Number.isSafeInteger(cents))throw Error('Check the amount in cents.');
  const value=Math.abs(cents), whole=Math.floor(value/100);
  return (cents<0?'-':'')+(formatted?'$'+whole.toLocaleString('en-US'):whole)+'.'+String(value%100).padStart(2,'0');
}
const money=cents=>decimal(cents,true);
const valid=cents=>Number.isSafeInteger(cents)&&cents>=0;
const charges={tax:'Tax',fees:'Fees',tip:'Tip'};
const kinds={item:'Item',alcohol:'Alcohol',beverage:'Beverage'};
function split(detail){
  if(!Array.isArray(detail?.lines)||!detail.lines.length)throw Error('Add at least one receipt item.');
  let subtotal=0,includedSubtotal=0;
  for(const line of detail.lines){
    if(typeof line?.title!=='string'||!line.title.trim()||!Object.hasOwn(kinds,line.kind)||
       typeof line.included!=='boolean'||!valid(line.cents)||!line.cents)
      throw Error('Check each item’s name, amount, type and inclusion.');
    subtotal+=line.cents;
    if(line.included)includedSubtotal+=line.cents;
  }
  if(!valid(subtotal))throw Error('The items total is too large.');
  let cents=subtotal,personal=subtotal-includedSubtotal;
  const shares={};
  for(const [key,label] of Object.entries(charges)){
    const amount=detail[key];
    if(!valid(amount))throw Error('Check the amount for '+label.toLowerCase()+'.');
    cents+=amount;
    if(!valid(cents))throw Error('The receipt total is too large.');
    // Compute each rounded share independently without floating-point products.
    const share=detail.custom==null
      ?Number((BigInt(amount)*BigInt(includedSubtotal)+BigInt(subtotal)/2n)/BigInt(subtotal))
      :detail.custom[key];
    if(!valid(share)||share>amount)throw Error('The included share of '+label.toLowerCase()+' must be between zero and the full charge.');
    shares[key]=share;
    personal+=amount-share;
  }
  return {cents,personal,subtotal,includedSubtotal,shares};
}
function calculate(expenses,funding){
  let total=0,personal=0,allocated=0;
  const budget=funding==null?0:funding.cents;
  if(!valid(budget))throw Error('Check the funding amount.');
  for(const row of expenses){
    if(!valid(row.cents)||!row.cents)throw Error('Enter an expense greater than zero.');
    if(!valid(row.personal)||!valid(row.allocated)||row.personal+row.allocated>row.cents)
      throw Error('Personal costs and funding together cannot exceed the expense.');
    total+=row.cents;
    if(!valid(total))throw Error('The total is too large.');
    personal+=row.personal;
    allocated+=row.allocated;
  }
  if(allocated>budget)throw Error('The funding applied exceeds the funding amount. Reduce the allocations first.');
  return {total,personal,allocated,available:budget-allocated,remaining:total-personal-allocated};
}

// Use only generated archive names. Keep original filenames and private file IDs
// out of the report, including any path separators or executable extensions.
function extension(file){
  const ext=String(file.name||'').toLowerCase().match(/\.(pdf|jpg|jpeg|heic|heif|png|webp|avif|gif|tif|tiff|bmp|txt)$/);
  if(ext)return ext[1];
  const mime=String(file.type||'').toLowerCase();
  if(mime==='application/pdf')return 'pdf';
  return mime.match(/^image\/(jpeg|heic|heif|png|webp|avif|gif|tiff|bmp)$/)?.[1]||'bin';
}
function cell(value){
  // Only computed monetary values are emitted as numeric cells.
  if(typeof value==='number')return decimal(value);
  let text=String(value??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'');
  if(/^[\s\u200b-\u200f]*[=+@-]|^[\t\r\n]/.test(text.normalize('NFKC')))text="'"+text;
  return '"'+text.replaceAll('"','""')+'"';
}
function build(conference,expenses,funding,receipts=[],{generated='',requester=''}={}){
  const totals=calculate(expenses,funding);
  const {total,personal,allocated,available,remaining}=totals;
  const proposed=funding?.status==='proposed'&&funding.cents>0;
  if(funding&&!['proposed','confirmed'].includes(funding.status))throw Error('Choose proposed or confirmed funding.');
  const balance=proposed?'Estimated balance':'Balance';
  const rows=[['Conference',conference],[],
    ['Expense #','Date','Description','Category','Paid (USD)','Personal (USD)',
     (proposed?'Proposed funding':'Funding applied')+' (USD)',balance+' (USD)','Receipt status','Receipt files','Notes']];
  // Number each expense and its files just once, for every report format.
  const files=[],byExpense=new Map(),seen=new Set(),breakdown=[],numbered=[];
  for(const receipt of receipts){
    if(!byExpense.has(receipt.itemId))byExpense.set(receipt.itemId,[]);
    byExpense.get(receipt.itemId).push(receipt);
  }
  const order=(a,b)=>a.id.localeCompare(b.id,'en');
  const sorted=[...expenses].sort((a,b)=>a.date.localeCompare(b.date)||order(a,b));
  sorted.forEach((e,i)=>{
    const number=String(i+1).padStart(3,'0');
    const paths=(byExpense.get(e.id)||[]).sort(order).map((file,j)=>{
      if(!file.id||seen.has(file.id))throw Error('Check for missing or duplicate receipt IDs.');
      seen.add(file.id);
      const name='receipts/'+number+'-'+String(j+1).padStart(2,'0')+'.'+extension(file);
      files.push({id:file.id,name});
      return name;
    });
    const {title,date,category,cents,personal,allocated:applied,notes,split:detail}=e;
    numbered.push({number,title,date,category,cents,personal,allocated:applied,notes,split:detail,receiptNames:paths});
    rows.push([number,e.date,e.title,e.category,e.cents,e.personal,e.allocated,e.cents-e.personal-e.allocated,
      paths.length?'Attached':'Missing',paths.join(' | '),e.notes]);
    if(e.split){
      const {cents,personal,shares}=split(e.split);
      if(cents!==e.cents||personal!==e.personal)throw Error('Review the itemized receipt for '+e.title+'. Its amounts have changed.');
      for(const line of e.split.lines){
        breakdown.push([number,line.title,kinds[line.kind],line.included?'Included':'Personal',
          line.cents,line.included?line.cents:0,line.included?0:line.cents]);
      }
      for(const [key,label] of Object.entries(charges)){
        breakdown.push([number,label,'Charge',e.split.custom==null?'Proportional':'Exact',
          e.split[key],shares[key],e.split[key]-shares[key]]);
      }
    }
  });
  // Reconcile gross costs independently. Only the portion assigned to expenses
  // reduces the balance. The full award and unused funding are informational.
  rows.push([],['Calculation','Source','Status','Amount (USD)','Total funding (USD)','Unallocated (USD)','Notes'],
    ['Total paid','','',total],['Personal costs','','',-personal]);
  if(funding)rows.push(['Funding adjustment',funding.title,funding.status==='proposed'?'Proposed':'Confirmed',
    -allocated,funding.cents,available,funding.notes]);
  rows.push([balance,'','',remaining]);
  if(breakdown.length){
    rows.push([],['Receipt breakdown (already included above)'],
      ['Expense #','Description','Type','Treatment','Full (USD)','Included (USD)','Personal (USD)']);
    for(const row of breakdown)rows.push(row);
  }
  const width=rows[2].length;
  if(requester)rows[0].push('Requested by',requester);
  if(generated)rows[0].push('Prepared',generated);
  const csv='\ufeff'+rows.map(row=>row.concat(Array(width-row.length).fill(null)).map(cell).join(',')).join('\r\n')+'\r\n';
  const source=funding?{title:funding.title,cents:funding.cents,status:funding.status,notes:funding.notes}:null;
  return {csv,files,packet:{conference,generated,requester,expenses:numbered,funding:source,totals}};
}
window.TripExpenseReport=Object.freeze({parseCents,money,split,calculate,build});
})();

(() => {
'use strict';
const store=window.TripStore,report=window.TripExpenseReport;
const {esc:h,uid}=window.TripCore;
const {parseCents:parse,money}=report;
const decimal=n=>n==null?'':money(n).replace(/[$,]/g,'');
const categories=['Meals','Airfare','Lodging','Ground transport','Registration','Supplies','Other'];
const charges=['tax','fees','tip'];
const receiptReminder='<p class="small receiptReminder">Keep a separate copy of each receipt in case you need to verify or resubmit an expense.</p>';
const part=(label,value,extra='')=>'<div class="costPair '+extra+'"><span>'+h(label)+'</span><b>'+h(value)+'</b></div>';
const amount=(label,name,n,extra='')=>'<label class="field">'+h(label)+'<input inputmode="decimal" autocomplete="off" name="'+name+'" value="'+decimal(n)+'" placeholder="0.00" '+extra+'></label>';
const action=(key,text,cls='text',id='')=>'<button type="button" class="cpb '+cls+'" data-cost="'+key+'" data-ref="'+h(id)+'">'+h(text)+'</button>';
const dateText=d=>new Date(d+'T12:00Z').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'});
const today=()=>{
  const now=new Date();
  return new Date(now-now.getTimezoneOffset()*60000).toISOString().slice(0,10);
};
function scoped(records,cid){
  return records.filter(r=>r.conferenceId===cid&&(r.recordType==='expense'||r.recordType==='funding'||(r.recordType==='file'&&r.purpose==='receipt')));
}
function mount(root,context){
  const {conf,records,check,refresh,toast,sheet,download}=context,cid=conf.id;
  const snapshot=scoped(records,cid);
  const expenses=snapshot.filter(r=>r.recordType==='expense').sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id,'en'));
  const funding=snapshot.find(r=>r.recordType==='funding');
  const receipts=snapshot.filter(r=>r.recordType==='file');
  const filesFor=e=>receipts.filter(f=>f.itemId===e.id);
  const proposed=funding?.status==='proposed'&&funding.cents>0;
  const balance=proposed?'Estimated request':'To request';
  const missing=expenses.filter(e=>!filesFor(e).length).length;
  let summary,issue='';
  try{summary=report.calculate(expenses,funding)}catch(err){issue=err.message}
  const invalid=!!issue||!expenses.length;
  const totals=summary?part('Paid',money(summary.total))+part('Excluded',money(summary.personal))+
    (funding?part(proposed?'Proposed funding':'Funding applied',money(summary.allocated)):'')+
    part(balance,money(summary.remaining),'net'):'<p role="alert">'+h(issue)+' Review funding before exporting.</p>';
  const lines=expenses.map((e,i)=>{
    const files=filesFor(e);
    const split=e.split;
    const shares=split?report.split(split).shares:null;
    const details=split?'<div class="costDetail">'+split.lines.map(l=>part(l.title+(l.included?'':' · Excluded'),money(l.cents))).join('')+
      charges.filter(k=>split[k]).map(k=>part(k[0].toUpperCase()+k.slice(1),money(shares[k])+' of '+money(split[k])+' included')).join('')+'</div>':'';
    return '<article class="costRow"><div class="costHead"><div><span class="small">'+h(dateText(e.date))+' · '+h(e.category)+'</span><h3>'+h(e.title)+'</h3></div>'+
      '<div class="costDue"><span class="small">'+balance+'</span><strong>'+money(e.cents-e.personal-e.allocated)+'</strong></div></div>'+
      '<p class="small">'+money(e.cents)+' paid'+(e.personal?' · '+money(e.personal)+' excluded':'')+(e.allocated?' · '+money(e.allocated)+(proposed?' proposed':' funded'):'')+'</p>'+
      (details||e.notes?'<details><summary>Breakdown & notes</summary>'+details+'<p>'+h(e.notes)+'</p></details>':'')+
      '<div class="row costActions"><span class="small'+(files.length?'':' missing')+'">#'+String(i+1).padStart(3,'0')+' · '+(files.length?files.length+(files.length===1?' receipt':' receipts'):'No receipt')+'</span>'+
      action('edit',files.length?'Edit & receipts':'Edit or add receipt','text',e.id)+'</div></article>';
  }).join('');
  root.innerHTML='<div class="costTools row">'+action('add','+ Add expense','primary')+action('fund',funding?'Edit funding':'+ Add funding','secondary')+
    (invalid?'':action('export','Export report','secondary'))+'</div>'+
    '<div class="costLayout"><section class="costSummary"><h2>Trip totals</h2><p class="small">USD</p>'+totals+
    (funding?'<div class="costAward"><strong>'+h(funding.title)+'</strong> · '+(funding.status==='proposed'?'Proposed':'Confirmed')+
      '<p>'+money(funding.cents)+' total'+(summary?' · '+money(summary.available)+' unallocated':'')+'</p>'+
      (proposed?'<p>The estimate subtracts only the amounts you assigned. Confirm the arrangement before submitting.</p>':'')+
      (funding.notes?'<p>'+h(funding.notes)+'</p>':'')+'</div>':'')+'</section>'+
    '<section class="costList">'+(lines?'<div class="row costHeading"><h2>Expenses</h2><span class="small">'+
      (missing?missing+(missing===1?' entry without a receipt':' entries without receipts'):'Receipts attached to every entry')+'</span></div>'+lines:
      '<div class="costIntro"><h2>Keep your receipts together</h2><p>Start with a purchase or upload a receipt. You can exclude items, assign optional funding and export a report with the originals.</p></div>')+'</section></div>';
  async function save(writes,removeIds=[],uploads=[],message='Saved'){
    check();
    const activeForm=sheet.querySelector('form');
    await store.saveExpenses(cid,snapshot,writes,removeIds,uploads);
    check();
    if(writes.some(r=>r.recordType==='expense'))context.track?.('expense');
    if(sheet.open&&sheet.contains(activeForm))sheet.close();
    await refresh();check();toast(message);
  }
  function offerCleanup(fileName,files){
    const count=files.length+(files.length===1?' receipt file':' receipt files');
    const local=store.status().mode==='local';
    // A download click does not establish that the browser saved the ZIP.
    // Never initiate removal before the user has opened and checked it.
    context.show('Check your downloaded ZIP',
      '<form id="receiptCleanup"><p>Open <strong>'+h(fileName)+'</strong> and check that the receipts folder contains all '+count+'. If the download failed, choose Keep receipts.</p>'+
      '<p>Deleting removes these originals from '+(local?'this browser':'Firebase and your synced devices')+
      '. Your expense details, notes, funding and downloaded ZIP stay intact. Future reports will show these receipts as missing.</p>'+
      receiptReminder+'<label class="costCheck"><input type="checkbox" name="verified" required> I opened the ZIP and verified all '+count+'.</label>'+
      '<div class="bottom"><button type="button" class="cpb secondary" data-do="close">Keep receipts</button>'+
      '<button type="submit" class="cpb danger" disabled>Delete '+count+'</button></div></form>','','expenseSheet');
    const form=sheet.querySelector('#receiptCleanup'),error=sheet.querySelector('#err');
    const verified=form.elements.namedItem('verified'),remove=form.querySelector('[type=submit]');
    verified.onchange=()=>{remove.disabled=!verified.checked};
    form.onsubmit=async ev=>{
      ev.preventDefault();
      if(!verified.checked||remove.disabled||!sheet.open||!form.isConnected)return;
      remove.disabled=true;verified.disabled=true;
      try{
        check();
        // saveExpenses checks the original conference snapshot and versions
        // inside its write transaction. Only IDs packed into this ZIP qualify.
        await save([],files.map(f=>f.id),[],local?'Receipts deleted from this browser.':'Receipts removed locally. Check sync status for cloud deletion.');
      }catch(err){
        if(!form.isConnected)return;
        error.textContent=err.message;error.hidden=false;
        verified.checked=false;verified.disabled=false;
      }
    };
  }
  function exportDialog(){
    const {show}=context;
    show('Export report','<p>'+h(conf.title)+' · '+expenses.length+(expenses.length===1?' expense':' expenses')+' · '+receipts.length+
      (receipts.length===1?' receipt':' receipts')+'</p>'+totals+
      (missing?'<p class="small missing">The report will mark '+missing+(missing===1?' expense':' expenses')+' without a receipt.</p>':'')+
      (proposed?'<p class="small">Proposed funding is labeled separately. The balance is an estimate.</p>':'')+
      '<label class="field">Requested by (optional)<input id="costRequester" placeholder="Name for this export only" autocomplete="off"></label>'+
      '<div class="exportPacket"><h3>Reimbursement package</h3>'+
      '<p class="small">The ZIP contains a PDF, Excel workbook and CSV, plus each original receipt in its own file. The reports list the filenames beside the matching expense.</p>'+
      (receipts.length?receiptReminder+'<label class="costCheck"><input type="checkbox" id="offerCleanup"> Review receipt deletion after ZIP download</label>':'')+
      action('zip','Download package (.zip)','primary')+'</div>'+
      '<div><h3>Report only</h3><div class="row exportFormats">'+action('pdf','PDF','secondary')+action('xlsx','Excel','secondary')+action('csv','CSV','secondary')+'</div></div>'+
      '<p class="small">Reports include your expense notes and exclusions. Downloads stay on this device.</p>'+
      '<p role="status" class="small" id="packStatus"></p>','','expenseSheet');
    const status=sheet.querySelector('#packStatus'),requester=sheet.querySelector('#costRequester');
    status.parentElement.addEventListener('click',async ev=>{
      const b=ev.target.closest('[data-cost]');if(!b||b.disabled)return;
      const mode=b.dataset.cost;
      const cleanup=mode==='zip'&&receipts.length>0&&sheet.querySelector('#offerCleanup')?.checked;
      const buttons=sheet.querySelectorAll('[data-cost], #costRequester, #offerCleanup');
      buttons.forEach(el=>el.disabled=true);
      try{
        const verify=async()=>{
          check();
          const latest=scoped(await store.list(),cid);
          check();
          if(!status.isConnected||!sheet.open)throw Error('Export canceled.');
          if(latest.length!==snapshot.length||latest.some(x=>!snapshot.some(r=>r.id===x.id&&(r.revision||r.fileVersion)===(x.revision||x.fileVersion))))
            throw Error('Expenses changed. Reopen the report to export the latest version.');
        };
        await verify();
        const {csv,files,packet}=report.build(conf.title,expenses,funding,receipts,{
          generated:today(),requester:requester.value.trim()
        });
        if(files.length!==receipts.length)throw Error('Some receipts are still syncing. Try again once synced.');
        const fileName=(conf.title.replace(/[^a-zA-Z0-9_-]+/g,'-').slice(0,60)||'Conference')+'-expenses';
        const entries=[];
        if(mode==='zip'||mode==='pdf'){
          status.textContent='Preparing the PDF…';
          entries.push({name:'reimbursement.pdf',blob:await window.TripExpensePdf.build(packet)});
        }
        if(mode==='zip'||mode==='xlsx'){
          status.textContent='Preparing the Excel workbook…';
          entries.push({name:'reimbursement.xlsx',blob:await window.TripExpenseXlsx.build(packet)});
        }
        if(mode==='zip'||mode==='csv'){
          entries.push({name:'report.csv',blob:new Blob([csv],{type:'text/csv;charset=utf-8'})});
        }
        let result=entries[0].blob;
        if(mode==='zip'){
          const expected=new Map(receipts.map(f=>[f.id,f.size]));
          for(const [index,file] of files.entries()){
            check();if(!status.isConnected||!sheet.open)return;
            status.textContent='Collecting receipt '+(index+1)+' of '+files.length+'…';
            const blob=await store.blob(file.id);
            if(blob.size!==expected.get(file.id))throw Error('An original is incomplete. Sync and retry.');
            entries.push({name:file.name,blob});
          }
          status.textContent='Preparing ZIP…';
          result=await window.TripReceiptZip.pack(entries);
        }
        await verify();
        download(result,fileName+'.'+mode);context.track?.('expenseExport');
        status.textContent='Download started.';
        if(cleanup)offerCleanup(fileName+'.zip',files);
      }catch(err){status.textContent='No report downloaded. '+err.message}
      finally{buttons.forEach(el=>el.disabled=false)}
    });
  }
  root.addEventListener('click',ev=>{
    const b=ev.target.closest('[data-cost]');if(!b)return;
    try{
      check();
      const ctx={...context,cid,save,expenses,funding,report};
      switch(b.dataset.cost){
        case 'fund':return window.TripFunding.open(ctx);
        case 'export':return exportDialog();
        case 'add':return editor(ctx,null,[]);
        case 'edit':{
          const e=expenses.find(r=>r.id===b.dataset.ref);
          if(e)return editor(ctx,e,filesFor(e));
        }
      }
    }catch(err){toast(err.message)}
  });
}
function lineHTML(line,index){
  const choice=(key,name)=>'<option value="'+key+'"'+(line.kind===key?' selected':'')+'>'+name+'</option>';
  return '<div class="costLine" data-line><label class="costCheck"><input type="checkbox" data-include aria-label="Include item '+index+'"'+(line.included?' checked':'')+'></label>'+
    '<input data-name aria-label="Item '+index+'" placeholder="Item" value="'+h(line.title)+'">'+
    '<select data-kind aria-label="Type for item '+index+'">'+choice('item','Food / item')+choice('alcohol','Alcohol')+choice('beverage','Other drink')+'</select>'+
    '<input data-price inputmode="decimal" aria-label="Price of item '+index+'" value="'+decimal(line.cents)+'" placeholder="0.00">'+
    '<button type="button" class="cpb text danger" data-cost="remove-line" aria-label="Remove item '+index+'">×</button></div>';
}
function encode(file){
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    const types={pdf:'application/pdf',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp'};
    reader.onload=()=>resolve({type:types[file.name.split('.').pop().toLowerCase()]||file.type,data:reader.result.split(',')[1]});
    reader.onerror=reader.onabort=()=>reject(Error('Unable to read the selected receipt.'));
    reader.readAsDataURL(file);
  });
}
function editor(ctx,previous,files){
  const {cid,save,expenses,funding,check,show,sheet,field,op,canAttach,scan,download}=ctx;
  const e=previous||{id:'expense-'+uid(),date:today(),category:'Other'};
  const rest=expenses.filter(x=>x.id!==e.id);
  const available=(funding?.cents||0)-rest.reduce((sum,x)=>sum+x.allocated,0);
  const lines=e.split?.lines||[];
  const groupExcluded=kind=>lines.some(l=>l.kind===kind)&&!lines.some(l=>l.kind===kind&&l.included);
  const checkBox=(key,label,checked)=>'<label class="costCheck"><input type="checkbox" name="'+key+'"'+(checked?' checked':'')+'>'+label+'</label>';
  const fileMarkup=canAttach?'<div class="receiptPicker"><label class="field">Receipts<input type="file" name="receipts" multiple accept="image/*,application/pdf" aria-describedby="receiptPolicy"></label>'+
    receiptReminder+'<div id="receiptList"></div>'+(scan?'<div class="row">'+action('scan','Scan with AI','secondary')+'<span class="small">One receipt, one or more images or PDFs.</span></div>':'')+
    '<details class="uploadWarning"><summary id="receiptPolicy">Upload at your own risk<span aria-hidden="true">i</span></summary><p>'+
    (store.status().mode==='local'?'Saved originals stay in this browser.':'Firebase keeps the original files when you save. Only Scan with AI sends newly selected files to OpenAI.')+'</p></details>'+
    '<p id="scanMessage" class="small" role="status"></p></div>':'';
  const chargeInputs=(prefix,src)=>'<div class="chargeInputs">'+charges.map(k=>amount(k[0].toUpperCase()+k.slice(1),prefix+k,src?.[k])).join('')+'</div>';
  show(previous?'Edit expense':'Add expense','<form id="expenseForm">'+fileMarkup+
    field('Merchant or description','merchant',e.title,'text',true)+
    '<div class="fields">'+field('Purchase date','day',e.date,'date',true)+'<label class="field">Category<select name="category">'+categories.map(c=>op(c,c,e.category)).join('')+'</select></label></div>'+
    '<div class="fields">'+amount('Total paid (USD)','paid',e.cents)+
    '<div id="excludeFlat">'+amount('Personal or excluded','personal',e.personal||null)+'</div></div>'+
    checkBox('itemized','Itemize receipt or exclude drinks',!!e.split)+
    '<div class="splitBox" hidden><p class="small">Check the items to include. Use prices after discounts and before tax, fees and tip.</p>'+
    '<div class="row">'+checkBox('alcohol','Exclude alcohol',groupExcluded('alcohol'))+checkBox('beverage','Exclude other drinks',groupExcluded('beverage'))+'</div>'+
    '<div id="costLines"></div>'+action('line','+ Add item')+
    '<h3>Charges on the full receipt</h3>'+chargeInputs('',e.split)+
    '<p class="small">The included items’ share of the subtotal determines their share of each charge, rounded to the nearest cent.</p>'+
    checkBox('exact','Use exact amounts for included charges',!!e.split?.custom)+
    '<div id="exactBox" hidden><p class="small">Included amounts only</p>'+chargeInputs('share',e.split?.custom)+'</div>'+
    '<p class="small" id="costShares"></p></div>'+
    (funding?.cents?amount('Apply funding · '+money(available)+' available','allocated',e.allocated||null):'')+
    '<div id="costPreview" aria-live="polite"></div>'+
    '<label class="field">Notes for the report<textarea name="notes" rows="2" placeholder="Business purpose or explanation">'+h(e.notes)+'</textarea></label>'+
    '<div class="bottom">'+(previous?action('delete','Delete expense','text danger'):'')+
    '<button type="submit" class="cpb primary">Save expense</button></div></form>','','expenseSheet');
  const f=sheet.querySelector('#expenseForm'),q=sel=>f.querySelector(sel),byName=k=>f.elements.namedItem(k);
  const linesRoot=q('#costLines'),err=sheet.querySelector('#err'),preview=q('#costPreview');
  const selected=[],removed=new Set();
  const photos=new Map();
  const photoButton=(ref,file)=>/^image\/(png|jpe?g|webp|avif|gif)$/i.test(file.type)?action('view',photos.has(ref)?'Hide':'View','text',ref):'';
  const photo=ref=>photos.has(ref)?'<img src="'+h(photos.get(ref))+'" alt="Receipt preview">':'';
  function release(ref){
    if(photos.has(ref))URL.revokeObjectURL(photos.get(ref));
    photos.delete(ref);
  }
  sheet.addEventListener('close',()=>{for(const key of photos.keys())release(key)},{once:true});
  let serial=0,busy=false,verifyPaid=false;
  const fresh=()=>{check();if(!f.isConnected||!sheet.open)throw Error('This form is closed.')};
  const setError=message=>{err.hidden=!message;err.textContent=message};
  const fillLines=values=>{linesRoot.innerHTML=values.map(line=>lineHTML(line,++serial)).join('')};
  const lineNodes=()=>Array.from(linesRoot.querySelectorAll('[data-line]'));
  const value=k=>byName(k).value.trim();
  const checked=k=>byName(k).checked;
  const amounts=prefix=>Object.fromEntries(charges.map(k=>[k,parse(value(prefix+k))]));
  function readSplit(){
    const lines=lineNodes().map(row=>({title:row.querySelector('[data-name]').value.trim(),
      cents:parse(row.querySelector('[data-price]').value),kind:row.querySelector('[data-kind]').value,
      included:row.querySelector('[data-include]').checked}));
    return {lines,...amounts(''),custom:checked('exact')?amounts('share'):null};
  }
  function draft(){
    let cents=parse(value('paid')),personal=0,split=null;
    if(checked('itemized')){
      split=readSplit();
      const calc=report.split(split);
      q('#costShares').textContent='Included charges · '+charges.map(k=>money(calc.shares[k])+' '+k).join(' · ');
      if(value('paid')&&cents!==calc.cents)throw Error('Items and charges total '+money(calc.cents)+'. Check the receipt against the amount paid.');
      cents=calc.cents;personal=calc.personal;
    }else personal=parse(value('personal'));
    const allocated=byName('allocated')?parse(value('allocated')):0;
    const row={id:e.id,conferenceId:cid,recordType:'expense',title:value('merchant'),date:value('day'),
      category:value('category'),notes:value('notes'),cents,personal,allocated,split};
    report.calculate([...rest,row],funding);
    return row;
  }
  function update(){
    const active=checked('itemized');
    q('.splitBox').hidden=!active;
    q('#excludeFlat').hidden=active;
    byName('paid').required=!active;
    byName('paid').placeholder=active?'From item totals':'0.00';
    q('#exactBox').hidden=!checked('exact');
    q('#costShares').textContent='';
    preview.classList.remove('missing');
    try{
      if(!active&&!value('paid')){preview.textContent='';return}
      const row=draft();
      preview.innerHTML=part('Paid',money(row.cents))+part('Excluded',money(row.personal))+
        (row.allocated?part('Funding applied',money(row.allocated)):'')+
        part(row.allocated&&funding?.status==='proposed'?'Estimated request':'To request',money(row.cents-row.personal-row.allocated),'net');
    }catch(ex){preview.textContent=ex.message;preview.classList.add('missing')}
  }
  function displayFiles(){
    if(!canAttach)return;
    q('#receiptList').innerHTML=files.map(file=>'<div class="fileRow"><span>'+h(file.name)+'</span>'+
      (removed.has(file.id)?action('restore','Undo removal','text',file.id):
        photoButton(file.id,file)+action('download','Save original','text',file.id)+action('detach','Remove','text danger',file.id)+photo(file.id))+'</div>').join('')+
      selected.map((file,i)=>'<div class="fileRow"><span>'+h(file.name)+'</span>'+photoButton('new-'+i,file)+action('unselect','Remove','text danger',i)+photo('new-'+i)+'</div>').join('');
    const scanButton=q('[data-cost=scan]');
    if(scanButton)scanButton.disabled=!selected.length||busy;
  }
  const groupKind=row=>row.querySelector('[data-kind]').value;
  function updateChecks(){
    for(const kind of ['alcohol','beverage']){
      const group=lineNodes().filter(row=>groupKind(row)===kind);
      if(group.length)byName(kind).checked=group.every(row=>!row.querySelector('[data-include]').checked);
    }
  }
  function setBusy(state){
    busy=state;
    for(const control of f.elements)control.disabled=state;
    if(!state)displayFiles();
  }
  async function scanNew(){
    if(!scan||!selected.length)return;
    if(!confirm('Send the newly selected receipt files to OpenAI? This will fill the purchase details and replace any item breakdown in this form. Review the result before saving.'))return;
    const msg=q('#scanMessage');
    msg.textContent='Reading the receipt…';
    try{
      const encoded=await Promise.all(selected.map(encode));fresh();
      const data=await scan(encoded);fresh();
      verifyPaid=data.cents===null;
      if(data.title)byName('merchant').value=data.title;
      byName('day').value=data.date||'';
      byName('paid').value=decimal(data.cents);
      byName('personal').value='';
      if(data.lines.some(l=>l.kind!=='item'))byName('category').value='Meals';
      byName('itemized').checked=data.lines.length>0;
      byName('exact').checked=false;
      byName('alcohol').checked=false;
      byName('beverage').checked=false;
      for(const k of charges)byName(k).value=decimal(data[k]);
      fillLines(data.lines.map(l=>({...l,included:true})));
      update();
      msg.textContent=['Check the draft before saving.',data.lines.length?'All items start included. You can exclude individual items or drinks below.':'',...data.warnings].filter(Boolean).join(' ');
    }catch(ex){msg.textContent=ex.message.replace(/ \[400\]$/,'')}
  }
  if(canAttach)byName('receipts').addEventListener('change',()=>{
    for(const file of byName('receipts').files)if(!selected.some(x=>x.name===file.name&&x.size===file.size&&x.lastModified===file.lastModified))selected.push(file);
    byName('receipts').value='';displayFiles();
  });
  f.addEventListener('input',ev=>{
    setError('');
    const t=ev.target;
    if(t.name==='itemized'){
      if(t.checked&&!lineNodes().length)fillLines([{kind:'item',included:true}]);
      if(!t.checked){
        try{
          const calc=report.split(readSplit());
          if(!value('paid'))byName('paid').value=decimal(calc.cents);
          byName('personal').value=decimal(calc.personal);
        }catch{}
      }
    }
    if(t.name==='alcohol'||t.name==='beverage'){
      for(const row of lineNodes())if(groupKind(row)===t.name)row.querySelector('[data-include]').checked=!t.checked;
    }
    if(t.hasAttribute('data-kind')){
      t.closest('[data-line]').querySelector('[data-include]').checked=t.value==='item'||!checked(t.value);
    }
    if(t.hasAttribute('data-include')||t.hasAttribute('data-kind'))updateChecks();
    if(t.name==='exact'&&t.checked){
      try{
        const {shares}=report.split({...readSplit(),custom:null});
        for(const k of charges)byName('share'+k).value=decimal(shares[k]);
      }catch{}
    }
    update();
  });
  async function run(fn){
    if(busy)return;
    setError('');
    try{fresh();setBusy(true);await fn()}
    catch(ex){if(f.isConnected){setError(ex.message);err.scrollIntoView({block:'nearest'})}}
    finally{if(f.isConnected)setBusy(false)}
  }
  f.addEventListener('click',ev=>{
    const b=ev.target.closest('[data-cost]');if(!b||busy)return;
    const id=b.dataset.ref;
    switch(b.dataset.cost){
      case 'line':
        linesRoot.insertAdjacentHTML('beforeend',lineHTML({kind:'item',included:true},++serial));
        linesRoot.lastElementChild.querySelector('[data-name]').focus();update();break;
      case 'remove-line':b.closest('[data-line]').remove();updateChecks();update();break;
      case 'unselect':
        for(const key of photos.keys())if(key.startsWith('new-'))release(key);
        selected.splice(Number(id),1);displayFiles();break;
      case 'view':return run(async()=>{
        if(photos.has(id)){release(id);return}
        const file=id.startsWith('new-')?selected[Number(id.slice(4))]:await store.blob(id);
        fresh();photos.set(id,URL.createObjectURL(file));
      });
      case 'detach':removed.add(id);displayFiles();break;
      case 'restore':removed.delete(id);displayFiles();break;
      case 'download':return run(async()=>{
        const file=files.find(x=>x.id===id),blob=await store.blob(id);fresh();
        download(new Blob([blob],{type:'application/octet-stream'}),file.name);
      });
      case 'scan':return run(scanNew);
      case 'delete':if(previous&&confirm('Delete this expense and all its receipts? Any funding applied to it will become available again.'))return run(()=>save([],[e.id],[],'Expense deleted'));
    }
  });
  f.addEventListener('submit',ev=>{
    ev.preventDefault();
    run(async()=>{
      const row=draft();
      if(verifyPaid&&!value('paid'))throw Error('The scan did not verify a final total. Enter what you paid before saving.');
      if(!row.title||!row.date)throw Error('Enter a description and purchase date.');
      if(removed.size&&!confirm('Permanently remove the selected receipts when saving?'))return;
      const uploads=selected.map(file=>({id:'receipt-'+uid(),itemId:e.id,file}));
      await save([row],[...removed],uploads,'Expense saved');
    });
  });
  fillLines(lines);displayFiles();update();
}
window.TripExpenses=Object.freeze({mount});
})();

(() => {
'use strict';

function open({funding,expenses,cid,show,sheet,field,op,save,report}){
  const {esc:h,dateLabel}=window.TripCore;
  const {parseCents,money,calculate}=report;
  const decimal=cents=>money(cents).replace(/[$,]/g,'');
  const status=funding?.status||'proposed';
  const cap=e=>e.cents-e.personal;
  const rows=expenses.map(e=>
    '<label class="field fundingRow"><span><strong>'+h(e.title)+'</strong>'+
    '<small class="small">'+h(dateLabel(e.date))+' · Up to '+money(cap(e))+'</small></span>'+
    '<input inputmode="decimal" autocomplete="off" placeholder="0.00" name="allocation" value="'+
      (e.allocated?decimal(e.allocated):'')+'"'+(!cap(e)&&!e.allocated?' disabled':'')+'></label>').join('');
  show(funding?'Edit funding':'Add funding',
    '<form id="fundingForm"><div class="fields">'+
      '<label class="field">Amount (USD, optional)<input name="amount" inputmode="decimal" autocomplete="off" placeholder="0.00" value="'+
      (funding?decimal(funding.cents):'')+'"></label>'+
      '<label class="field">Status<select name="status">'+op('proposed','Proposed',status)+op('confirmed','Confirmed',status)+'</select></label></div>'+
    '<p class="small">Proposed funding only reduces your estimate. Check with your lab before marking it confirmed.</p>'+
    field('Funding source (optional)','source',funding?.title)+
    (rows?'<h3>Apply funding to expenses</h3>'+
      '<p class="small">Only the amounts you assign reduce the balance. Personal costs are excluded. Applying in date order replaces the amounts below.</p>'+
      '<div class="row"><button type="button" class="cpb secondary" name="apply">Apply in date order</button>'+
      '<button type="button" class="cpb text" name="clear">Clear allocations</button></div>'+
      '<div class="fundingRows">'+rows+'</div>':
      '<p class="small">You can assign funding once you add expenses.</p>')+
    '<p class="fundingBalance" role="status" aria-live="polite"></p>'+
    field('Notes for the report (optional)','notes',funding?.notes,'area')+
    '<div class="bottom">'+(funding?'<button type="button" name="removeFunding" class="cpb text danger">Remove funding</button>':'')+
    '<button type="submit" class="cpb primary">Save funding</button></div></form>','','expenseSheet');

  const form=sheet.querySelector('#fundingForm'), controls=form.elements;
  const amounts=Array.from(form.querySelectorAll('[name="allocation"]'));
  const feedback=form.querySelector('.fundingBalance'), error=sheet.querySelector('#err');
  const submit=form.querySelector('[type="submit"]');
  let busy=false;
  function read(cents){
    const updated=expenses.map((e,i)=>{
      const allocated=cents?parseCents(amounts[i].value):0;
      if(allocated>cap(e))throw Error('Apply at most '+money(cap(e))+' to “'+e.title+'”.');
      return {...e,allocated};
    });
    const totals=calculate(updated,{cents});
    return {totals,writes:updated.filter((e,i)=>e.allocated!==expenses[i].allocated)};
  }
  function update(){
    error.hidden=true;
    feedback.removeAttribute('data-warning');
    if(controls.apply)controls.apply.disabled=true;
    try{
      const cents=parseCents(controls.amount.value);
      if(controls.apply)controls.apply.disabled=!cents;
      const {totals}=read(cents);
      if(!cents&&(amounts.some(input=>input.value.trim())||(funding&&!controls.amount.value.trim()))){
        feedback.textContent=controls.amount.value.trim()?'Saving zero clears all allocations.':
          'Leaving the amount blank removes funding and clears allocations.';
      }else{
        feedback.textContent=money(totals.allocated)+' applied · '+money(totals.available)+' available';
      }
    }catch(err){
      feedback.setAttribute('data-warning','');
      feedback.textContent=err.message;
    }
  }
  if(rows){
    controls.apply.onclick=()=>{
      let left=parseCents(controls.amount.value);
      amounts.forEach((input,i)=>{
        const amount=Math.min(left,cap(expenses[i]));
        input.value=amount?decimal(amount):'';
        left-=amount;
      });
      update();
    };
    controls.clear.onclick=()=>{
      for(const input of amounts)input.value='';
      update();
    };
  }
  form.oninput=update;
  update();

  async function commit(remove){
    if(busy)return;
    try{
      const cents=remove?0:parseCents(controls.amount.value);
      const {writes}=read(cents);
      if((remove&&funding)||(!cents&&(writes.length||amounts.some(input=>input.value.trim())))){
        if(!confirm((remove?'Remove funding and clear all allocations?':'Set funding to zero and clear all allocations?')+
           ' Your expenses and receipts will stay.'))return;
      }
      if(!remove)writes.push({
        id:'funding-'+cid,recordType:'funding',conferenceId:cid,cents,
        title:controls.source.value.trim()||'Funding',status:controls.status.value,notes:controls.notes.value.trim()
      });
      if(!writes.length&&!funding){sheet.close();return}
      busy=true;
      submit.disabled=true;
      if(controls.removeFunding)controls.removeFunding.disabled=true;
      await save(writes,remove&&funding?[funding.id]:[],[],remove?'Funding removed':'Funding saved');
    }catch(err){
      if(!form.isConnected)return;
      error.textContent=err.message||'Could not save funding.';
      error.hidden=false;
      error.scrollIntoView({block:'nearest'});
    }finally{
      busy=false;
      submit.disabled=false;
      if(controls.removeFunding)controls.removeFunding.disabled=false;
    }
  }
  if(controls.removeFunding)controls.removeFunding.onclick=()=>commit(true);
  form.onsubmit=event=>{event.preventDefault();return commit(!controls.amount.value.trim())};
}

window.TripFunding=Object.freeze({open});
})();

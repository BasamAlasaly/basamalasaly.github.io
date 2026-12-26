// The editor owns only its section of the shared sheet. Source material lives
// here until the user closes it. Only a reviewed profile goes to save().
(() => {
'use strict';
const accepted = '.pdf,.docx,.txt,.md,.csv,.bib';
const button = (action,label,style='text') =>
  '<button type="button" class="cpb '+style+'" data-interest="'+action+'">'+label+'</button>';

function open(opts) {
  const {sheet,show,online,settingsOnly,hasProgram,hasPicks,hidden=[],profile='',focus=''} = opts;
  const esc = window.TripCore.esc;
  const canGenerate = !settingsOnly && hasProgram && online;
  const intake = '<section data-pane="intake">'+
    '<p>Use any combination of files, a public profile and your own words. Review your interests before saving.</p>'+
    '<div><input id="ieFiles" type="file" multiple hidden accept="'+accepted+'">'+
      '<button type="button" class="ieUpload" data-interest="files">'+
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V3m-5 5 5-5 5 5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/></svg>'+
      '<span><b>Add a CV or résumé</b><small>Include publications or attach a separate list.</small></span></button>'+
      '<div class="ieFiles" aria-live="polite"></div>'+
      '<p class="ieHint">PDF, DOCX, TXT, Markdown, CSV or BibTeX · 5 files, 16 MB total</p></div>'+
    '<div><label class="field">Google Scholar profile<input id="ieScholar" type="url" maxlength="2048" autocapitalize="off" spellcheck="false" autocomplete="off" placeholder="https://scholar.google.com/citations?user=…"></label>'+
      '<p class="ieHint">If your profile is unavailable, upload a Scholar CSV export or paste publication titles below.</p></div>'+
    '<label class="field">What would you like to explore?<textarea id="ieText" rows="3" maxlength="12000" autocomplete="off" placeholder="Research interests, career goals or something new you want to learn…"></textarea></label>'+
    (profile?'<label class="ieCheck"><input id="ieInclude" type="checkbox">Include my current interests in the new draft</label>':'')+
    '<p class="iePrivacy">Creating a draft sends the files, link and text you choose to OpenAI. The planner keeps only the profile you approve. Your CV stays out of your account and People.</p>'+
    '<div class="ieActions">'+button('manual',profile?'Back to profile':'Write my own profile')+button('draft','Create draft','primary')+'</div></section>';

  const review = '<section data-pane="review">'+
    '<div><p>Your interests apply across conferences and stay private from other attendees.</p>'+
      '<p class="ieWarning" hidden></p></div>'+
    '<div><label class="field">Your interests and goals<textarea id="ieProfile" rows="5" maxlength="2000" autocomplete="off" placeholder="What should the planner look for in a session?"></textarea></label>'+
      (online?button('sources',profile?'Update from a new CV, link or text':'Use a CV, link or text'):'')+'</div>'+
    (!settingsOnly?'<label class="field"><span>Focus for '+esc(opts.confTitle)+' <span class="ieOptional">(optional)</span></span>'+
      '<textarea id="ieFocus" rows="2" maxlength="2000" autocomplete="off" placeholder="For this conference, prioritize…"></textarea>'+
      '<small class="ieHint">This takes priority over your usual interests here.</small></label>':'')+
    (!settingsOnly && hidden.length?'<details class="ieRestore"><summary>Not interested ('+hidden.length+')</summary>'+
      '<p class="ieHint">Select sessions to consider again next time.</p>'+
      hidden.map(x=>'<label class="ieCheck"><input type="checkbox" value="'+esc(x.id)+'">'+esc(x.title)+'</label>').join('')+'</details>':'')+
    '<p class="iePrivacy">'+(!online?'Reconnect to use AI. You can still edit your interests.':
      settingsOnly?'Choose For you in any program to generate your recommendations.':
      !hasProgram?'Add sessions to this conference to get recommendations.':
      'Generating recommendations sends your interests, focus, feedback and program to OpenAI. You choose what to add to your itinerary.')+'</p>'+
    '<div class="ieActions">'+button('save',canGenerate?'Save only':'Save profile',canGenerate?'secondary':'primary')+
      (canGenerate?button('generate',hasPicks?'Refresh recommendations':'Generate recommendations','primary'):'')+'</div>'+
    (profile?button('ask-clear','Clear profile and recommendations','text danger'):'')+'</section>';

  const clear = '<section data-pane="clear">'+
    '<p>This removes your private profile, conference preferences and recommendations across conferences. Your itinerary, notes and People profile stay intact.</p>'+
    '<div class="ieActions">'+button('manual','Cancel','secondary')+button('clear','Clear profile','ieDelete')+'</div></section>';
  const first = profile || !online ? 'review' : 'intake';
  const titles = {intake:profile?'Update your interests':'Find sessions for you',review:profile?'Your interests':'Review your interests',clear:'Clear your interests?'};
  show(titles[first],'<div class="ieEditor"><fieldset>'+intake+review+clear+'</fieldset>'+
    '<p role="status" hidden></p><p role="alert" hidden></p></div>','','interestSheet');
  const root = sheet.querySelector('.ieEditor');
  const find = s => root.querySelector(s);
  const fileInput=find('#ieFiles'),upload=find('.ieUpload'),summary=find('#ieProfile');
  const progress=find('[role=status]'),error=find('[role=alert]'),warning=find('.ieWarning');
  const controls=find('fieldset');
  const active = () => sheet.open && sheet.contains(root);
  let files=[],currentInterests=profile,drafted=false;
  summary.value=profile;
  if(!settingsOnly)find('#ieFocus').value=focus;
  function pane(name) {
    for(const node of root.querySelectorAll('[data-pane]'))node.hidden=node.dataset.pane!==name;
    error.hidden=true;
    const title=sheet.querySelector('#sheetTitle');
    title.textContent=titles[name];
    title.tabIndex=-1;
    title.focus({preventScroll:true});
    sheet.scrollTop=0;
  }
  pane(first);
  function message(el,text) {
    if(!active())return;
    el.textContent=text;
    el.hidden=false;
    el.scrollIntoView({block:'nearest'});
  }
  function updateFiles(list) {
    if(controls.disabled)return;
    error.hidden=true;
    if(list.length>5 || list.reduce((sum,f)=>sum+f.size,0)>16*1024*1024)
      return message(error,'Choose up to 5 files totaling 16 MB or less.');
    if(list.some(f=>!accepted.split(',').includes(f.name.slice(f.name.lastIndexOf('.')).toLowerCase())))
      return message(error,'Use a PDF, DOCX, TXT, MD, CSV or BibTeX (.bib) file.');
    files=list;
    find('.ieFiles').innerHTML=files.map((f,i)=>'<div><span>'+esc(f.name)+'</span>'+
      '<button type="button" class="cpb text" data-interest="remove" data-index="'+i+'" aria-label="Remove '+esc(f.name)+'">Remove</button></div>').join('');
  }
  function attach(selected) {
    const byName=new Map(files.map(f=>[f.name,f]));
    for(const f of selected)byName.set(f.name,f);
    updateFiles([...byName.values()]);
  }
  fileInput.onchange=()=>{attach(fileInput.files);fileInput.value=''};
  upload.ondragover=e=>{e.preventDefault();upload.classList.add('ieOver')};
  upload.ondragleave=()=>upload.classList.remove('ieOver');
  upload.ondrop=e=>{e.preventDefault();upload.classList.remove('ieOver');attach(e.dataTransfer.files)};
  async function draft() {
    const scholar=find('#ieScholar').value.trim();
    let text=find('#ieText').value.trim();
    if(find('#ieInclude')?.checked)text=[currentInterests,text].filter(Boolean).join('\n\n');
    if(!text&&!scholar&&!files.length)throw Error('Add a file, paste a public Scholar link or tell us about your interests.');
    if(scholar){
      let url;
      try{url=new URL(scholar)}catch{}
      if(url?.origin!=='https://scholar.google.com'||url.username||url.password||url.pathname!=='/citations'||!url.searchParams.get('user'))
        throw Error('Paste the public link to your Google Scholar author profile, or remove the link to use your other inputs.');
    }
    if(text.length>12000)throw Error('Shorten the text or deselect your current interests to stay within 12,000 characters.');
    message(progress,'Reading your materials and drafting your interests…');
    const result=await opts.draft({files:[...files],text,scholar});
    if(!active())return;
    summary.value=result.profile;
    drafted=true;
    warning.textContent=result.warning||'';
    warning.hidden=!result.warning;
    titles.review='Review your interests';
    find('[data-interest=sources]').textContent='Edit inputs';
    pane('review');
  }
  async function commit(action) {
    const generate=action==='generate';
    if(action==='clear'){
      message(progress,'Clearing your profile…');
      await opts.clear();
    }else{
      const next=summary.value.trim();
      if(!next)throw Error('Add interests or goals before saving.');
      if(next.length>2000)throw Error('Shorten your interests to 2,000 characters.');
      const restore=Array.from(root.querySelectorAll('.ieRestore input:checked'),x=>x.value);
      message(progress,generate?'Finding sessions for you…':'Saving your interests…');
      await opts.save({profile:next,focus:find('#ieFocus')?.value.trim()??focus,
        restore,generate,replace:next!==profile},text=>message(progress,text));
    }
    if(!active())return;
    sheet.close();
    opts.done(generate);
  }
  root.addEventListener('click',async ev=>{
    const target=ev.target.closest('[data-interest]');
    if(!target||!active()||controls.disabled)return;
    const action=target.dataset.interest;
    if(action==='files')return fileInput.click();
    if(action==='remove')return updateFiles(files.filter((_,i)=>i!==Number(target.dataset.index)));
    if(action==='sources'){
      if(!drafted)currentInterests=summary.value.trim();
      return pane('intake');
    }
    if(action==='manual'){
      const text=find('#ieText').value.trim();
      if(!summary.value&&text.length<=2000)summary.value=text;
      return pane('review');
    }
    if(action==='ask-clear')return pane('clear');
    controls.disabled=true;
    error.hidden=true;
    try{
      if(action==='draft')await draft();
      else await commit(action);
    }catch(err){
      message(error,err?.message||'Could not complete that request. Try again.');
    }finally{
      controls.disabled=false;
      progress.hidden=true;
    }
  });
}
window.InterestEditor=Object.freeze({open});
})();

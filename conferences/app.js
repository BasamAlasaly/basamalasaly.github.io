(() => {
'use strict';
const S=window.TripStore,C=window.TripCore,config=window.PLANNER_CONFIG;
const explore=(config.firebase&&config.placesEnabled&&window.TripNearby)||window.TripExplore;
const {esc:h,dateLabel,clock,tz,start,end,uid}=C;
const $=s=>document.querySelector(s), app=$('#app'), sheet=$('#sheet');
const bundled=program.conference, samples=program.seed(), labels={program:'Program',schedule:'My itinerary',travel:'Travel',explore:'Explore',notes:'Notes',expenses:'Expenses'};
if(config.firebase&&window.TripCommunity)labels.people='People';
let peopleSession='',peopleRender='';
const roomIds=new Map();
const typeName={session:'Session',flight:'Flight',hotel:'Hotel',activity:'Activity',other:'Other'};
const paths={
  people:'M14 21v-2a6 6 0 0 0-12 0v2M12 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M16 3a4 4 0 0 1 0 8M17 13q5 1 5 6v2',
  forward:'M4 12h16m-7-7 7 7-7 7',back:'M20 12H4m7 7-7-7 7-7',
  theme:'M12 3a9 9 0 1 0 0 18c3 0 3-2 2-3.5s0-3 2-3h1.5C24 14.5 21 3 12 3ZM7 12h.1M10 8h.1M15 8h.1M18 11h.1',
  program:'M8 6h13M8 12h13M8 18h13M3 6h.5M3 12h.5M3 18h.5',
  eye:'M2 12Q12-4 22 12Q12 28 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  eyeOff:'M3 3l18 18M9.8 4.4Q16 3 22 12q-1 2-3.4 4.1M6 6.4Q3.6 8.3 2 12q6 10 15 6.8M10 10a3 3 0 0 0 4 4',
  schedule:'M4 5h16v16H4zM4 10h16M8 3v4m8-4v4M8 14h2m4 0h2M8 17h2',
  explore:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM16 8l-2.5 5.5L8 16l2.5-5.5L16 8Z',
  expenses:'M5 3l3 2 4-2 4 2 3-2v18l-3-2-4 2-4-2-3 2ZM9 9h6m-6 4h6',
  notes:'M15 3H4v18h16V10M8 9h3M8 14h3m2-2 1-4 6-6 2 2-6 6z',
  travel:'M21 3q-2-1-4 1l-5 5-8-2-2 2 7 4-4 5-3-.5L1 19l4 1 1 3 2-1-1-3 5-4 4 7 2-2-2-8 5-5q2-2 0-4z',
  plus:'M12 5v14M5 12h14',close:'M6 6l12 12M6 18 18 6',check:'m4 12 5 5L20 6',
  download:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
  share:'M8 9H4v12h16V9h-4M12 15V2m-4 4 4-4 4 4',
  open:'M10 5H4v15h15v-6M10 14 21 3m-8 0h8v8',
  copy:'M9 8h12v13H9zM15 5V3H3v13h3',
  search:'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0zm-2 5.5 5 5',
  pin:'M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0zM15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  clock:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 2',
  star:'M12 2l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z',
  down:'m6 9 6 6 6-6',up:'m6 15 6-6 6 6',menu:'M4 12h.2m7.7 0h.2m7.7 0h.2',
  account:'M21 21a9 8 0 0 0-18 0M17 7A5 5 0 1 1 7 7a5 5 0 1 1 10 0',
  cloudCheck:'M6 18a5 5 0 0 1-1-9.9A7 7 0 0 1 18.4 9a4.5 4.5 0 0 1-.4 9H6Zm3-6 2.2 2.2 4-4.3',
  cloudOff:'m3 3 18 18M6.2 7A7 7 0 0 0 5 9a5 5 0 0 0 1 10h11M10 4a7 7 0 0 1 8.4 5 5 5 0 0 1 2.6 8',
  sync:'M20 10A8 8 0 0 0 6 6l-2 2m0-5v5h5M4 14a8 8 0 0 0 14 4l2-2m0 5v-5h-5',
  alert:'M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20Zm0 5v6m0 3v.2',
  spark:'m10 3 2.2 7 6.8 2-6.8 2-2.2 7-2.2-7L1 12l6.8-2zM19 1v6m-3-3h6'
};
const icon=n=>'<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="'+(n==='menu'?4:1.8)+'" stroke-linejoin="round" stroke-linecap="round"><path d="'+paths[n]+'"/></svg>';
const btn=(action,label,cls='',id='',ico='',extra='')=>'<button type="button" class="cpb '+cls+'" data-do="'+action+'" data-id="'+h(id)+'" '+extra+'>'+(ico?icon(ico):'')+h(label)+'</button>';
function field(title,name,value='',type='text',req=false){
 const zone=name==='zone'||name==='endZone',label=h(title)+(req?' *':'');
 const caption=zone?'<span class="zoneLabel">'+label+'<small data-utc="'+name+'" aria-live="polite"></small></span>':label;
 const attrs=zone?' list="cityZones" placeholder="City or UTC" autocomplete="off"':'';
 return '<label class="field">'+caption+(type==='area'?'<textarea name="'+name+'" rows="4">'+h(value)+'</textarea>':'<input type="'+type+'" value="'+h(value)+'" name="'+name+'"'+attrs+(req?' required':'')+'>')+'</label>';
}
const op=(value,label,sel)=>'<option value="'+h(value)+'" '+(value===sel?'selected':'')+'>'+h(label)+'</option>';
const fmtDay=s=>dateLabel(s);
const dateRange=c=>fmtDay(c.start)+(c.start.slice(0,4)!==c.end.slice(0,4)?', '+c.start.slice(0,4):'')+(c.end!==c.start?' – '+fmtDay(c.end):'')+', '+c.end.slice(0,4);
const settings=(k,val)=>{try{if(val!==undefined)localStorage.setItem(k,val);return localStorage.getItem(k)}catch{return null}};
let records=[],confs=[],conf=bundled,items=[],plans=[],travel=[],notes=[],chosen=new Set(),map=new Map(),day='',query='',type='',rec=false,more=new Map(),all=false,epoch=0,active='',timer,selKey='',modalURLs=[],undo=null;
const page=()=>Object.hasOwn(labels,location.hash.slice(1))?location.hash.slice(1):'home';
// Keep the original storage keys so existing theme selections survive a rename.
const themeOptions={
 auto:['Automatic','By conference'],
 paper:['Paper','Ivory and ink'],
 hawaii:['Coast','Deep teal'],
 alpine:['Alpine','Slate blue'],
 dunes:['Dunes','Terracotta'],
 blossom:['Blossom','Wild rose'],
 skyline:['Skyline','Twilight plum'],
 aurora:['Aurora','Northern indigo']
};
let themeChoice='auto',observerExpanded=false;
const themeKey=()=> 'planner:theme:'+active;
function resolvedTheme(){
 if(!ready()||page()==='home')return 'neutral';
 if(themeChoice!=='auto')return themeChoice;
 const key=conf.defaultTheme;
 return typeof key==='string'&&key!=='auto'&&Object.hasOwn(themeOptions,key)?key:'paper';
}
function themes(){
 const choices=Object.entries(themeOptions).map(([key,[name,description]])=>
   '<button type="button" class="themeOption" data-do="theme" data-id="'+key+'" aria-pressed="'+(key===themeChoice)+'">'+
   '<span aria-hidden="true" class="sample '+key+'"></span><span class="themeCaption"><strong>'+name+'</strong><small>'+description+'</small></span>'+
   (key===themeChoice?'<span class="themeCheck" aria-hidden="true">'+icon('check')+'</span>':'')+'</button>').join('');
 show('Conference theme','<p class="small">Choose a look for all your conferences in this browser.</p><div class="themeOptions">'+choices+
   '</div><p class="small">Automatic uses each conference’s default theme. Home and sign-in stay neutral.</p>','','themeSheet');
}
const themeButton=()=>btn('themes','Theme','text themeButton','','theme','aria-label="Conference theme" title="Conference theme"');
const syncLabels={
 checking:['clock','Checking…'],synced:['cloudCheck','Synced'],syncing:['sync','Syncing…'],
 offline:['cloudOff','Offline'],error:['alert','Sync issue']
};
function syncLabel(state){
 const [symbol,label]=syncLabels[state];
 return icon(symbol)+'<span>'+label+'</span>';
}
function accountButton(s){
 const state=s.syncState||'checking';
 const indicator=s.mode==='cloud'&&s.user&&Object.hasOwn(syncLabels,state)
   ?'<span id="syncIndicator" role="status" aria-atomic="true" data-state="'+state+'" title="'+h(s.message)+'">'+syncLabel(state)+'</span>':'';
 return indicator+btn('account','','square','','account','aria-label="Account and settings" title="Account and settings"');
}
function updateSyncStatus(){
 const s=S.status(),indicator=$('#syncIndicator');
 if(!indicator||s.user?.uid!==active||!Object.hasOwn(syncLabels,s.syncState))return;
 if(indicator.dataset.state!==s.syncState){
   indicator.dataset.state=s.syncState;
   indicator.innerHTML=syncLabel(s.syncState);
 }
 indicator.title=s.message;
 for(const id of ['#syncFooter','#syncAccount']){
   const el=$(id);if(el)el.textContent=s.message;
 }
}
const wordmark='<span class="wordmark"><img src="mark.svg" width="27" height="30" alt="">Conference Planner</span>';
const support='<a class="source" href="mailto:contact@basamalasaly.com">Contact support</a>';
const syncMessage='Your itinerary, expenses, notes and attachments sync across devices when you sign in with the same Google account.';
const offlineMessage='While you’re signed in, this browser keeps an offline copy even if you close the tab. Signing out clears that copy. If anything hasn’t synced, we’ll warn you first. Sign back in to restore your synced planner.';
function signInPage(s){
 const standard=!s.signedIn&&s.message==='Sign in with Google to access your conferences.';
 const action=s.signedIn?btn('logout','Sign out','secondary'):btn('login','Sign in with Google','primary');
 return '<div class="front"><header class="mast"><div>'+wordmark+'</div></header>'+
   '<main id="main" class="gate"><section><h1>Plan your conference</h1>'+
   '<ul class="features"><li>Import a program from a link, PDF or screenshots.</li>'+
   '<li>Build your itinerary and spot overlapping sessions.</li>'+
   '<li>Keep flights, hotel stays and activities on the same schedule.</li>'+
   '<li>Save notes, photos and handouts with each session.</li>'+
   '<li>Track expenses and export a report with original receipts.</li>'+
   '<li>Check your schedule offline. Changes sync when you reconnect.</li></ul>'+
   (s.closing?'<p role="status" class="gateStatus">Clearing your offline copy… Keep this tab open.</p>':
     (standard?'':'<p role="status" class="gateStatus">'+h(s.message)+'</p>')+
     '<div class="row">'+action+(standard?'':btn('retry','Retry','text'))+'</div>')+
   '<p class="small">Anyone with a verified Google account can use the planner. '+syncMessage+'</p>'+
   '<details class="deviceNotice"><summary>Use a trusted device<span aria-hidden="true">i</span></summary><p>'+offlineMessage+'</p></details></section>'+
   '<img class="pass" src="pass.svg" alt=""></main>'+
   '<footer class="frame">'+support+policies+'</footer></div>';
}
// A small printed date tab. The full date range is also announced to screen readers.
function dateTab(c){
 const month=d=>new Date(d+'T12:00Z').toLocaleDateString('en-US',{month:'short',timeZone:'UTC'});
 const sameMonth=c.start.slice(0,7)===c.end.slice(0,7);
 const top=month(c.start)+(sameMonth?'':' – '+month(c.end));
 const bottom=c.start.slice(0,4)+(c.end.slice(0,4)!==c.start.slice(0,4)?'–'+c.end.slice(2,4):'');
 const days=Number(c.start.slice(8))+(c.start===c.end?'':'–'+Number(c.end.slice(8)));
 return '<span class="dateTab" aria-hidden="true"><small>'+h(top)+'</small><b>'+h(days)+'</b><span>'+h(bottom)+'</span></span>';
}
function conferenceHome(s){
 const list=confs.map(c=>{
   const rows=records.filter(r=>r.conferenceId===c.id);
   const count=rows.filter(r=>r.recordType==='pick'||(r.recordType==='item'&&r.kind!=='session'&&!r.excludedFromItinerary)).length;
   const label=[c.title,c.full,dateRange(c),c.location,count?count+' on your itinerary':''].filter(Boolean).join(', ');
   return '<li><button type="button" data-do="open-conference" data-id="'+h(c.id)+'" aria-label="Open '+h(label)+'">'+dateTab(c)+
     '<span class="conferenceName"><strong>'+h(c.title)+'</strong>'+(c.full?'<span>'+h(c.full)+'</span>':'')+
     '<small>'+icon('pin')+h(c.location)+(count?' · '+count+' on your itinerary':'')+'</small></span>'+icon('forward')+'</button></li>';
 }).join('');
 return '<div class="front"><header class="mast"><div>'+wordmark+'<div class="end">'+accountButton(s)+'</div></div></header>'+
   '<main id="main" class="library"><h1>My conferences</h1><ul class="conferenceList">'+list+'</ul>'+
   '<div class="libraryActions">'+btn('add-conference','Add conference','primary','','plus')+
   '<div id="installSuggestion">'+installControl(false)+'</div></div>'+
   (s.mode==='cloud'?'<section id="ownerInsights" hidden></section>':'')+'</main>'+
   '<footer class="frame"><span id="syncFooter">'+h(s.message)+'</span>'+support+policies+'</footer></div>';
}

// This lives outside the conference model. Only the choice to hide the
// suggestion is stored by the install helper, locally in this browser.
const installer=config.firebase?window.TripInstall:undefined;
let promptAccount='';
const badge='<img class="installBadge" src="apple-touch-icon.png" alt="" width="30" height="30">';
function installControl(inSettings){
 const state=installer?.state();
 if(!state?.available||(!inSettings&&!state.show))return '';
 if(state.installed)return '<span class="installStatus">'+badge+'<span>'+
   (state.standalone?'You’re using the planner as an app.':'Planner installed.')+'</span></span>';
 return '<div class="installControl">'+
   '<button type="button" class="cpb installAction" data-do="install" data-id="'+(inSettings?'settings':'home')+'"'+
   (state.busy?' disabled':'')+'>'+badge+h(state.label)+'</button>'+
   (inSettings?'':btn('hide-install','','hideInstall','','close','aria-label="Hide installation suggestion" title="Hide suggestion"'))+
   '</div>';
}
function updateInstall(){
 for(const [selector,inSettings] of [['#installSuggestion',false],['#installSettings',true]]){
   const node=$(selector);if(!node)continue;
   const content=installControl(inSettings);
   if(node.innerHTML!==content)node.innerHTML=content;
 }
}
function installationEvent(event,state=installer?.state()){
 const account=S.status();
 if(state&&active&&account.signedIn&&account.online&&active===account.user?.uid)
   window.TripInsights?.install?.(event,state.platform);
}
function installGuide(state,fromSettings){
 const steps=state.steps.map((text,i)=>{
   const symbol=state.icons[i];
   return '<li><span class="installCue">'+icon(symbol)+'</span><span>'+h(text)+'</span></li>';
 }).join('');
 const link=state.openInBrowser?
   '<div class="installLink"><input readonly aria-label="Planner link" value="'+h(new URL('./',location.href).href)+'">'+
   btn('copy-planner','Copy link','secondary','','copy')+'<span role="status" id="copyResult"></span></div>':'';
 show(state.title,
   '<div class="installPreview">'+badge+'<div><strong>Conference Planner</strong><p>Open your schedule with one tap.</p></div></div>'+
   '<ol class="installSteps">'+steps+'</ol>'+(state.hint?'<p class="small">'+h(state.hint)+'</p>':'')+link,
   (fromSettings?btn('account','Back to settings','text','','back'):'')+btn('close','Done','primary'),'installSheet');
 installationEvent('guide',state);
}
async function requestInstall(fromSettings){
 const state=installer?.state();
 if(!state?.available||state.busy||state.installed)return;
 const who=active,route=location.hash;
 installationEvent('click',state);
 // Call the native prompt in the click task while user activation is intact.
 if(state.canPrompt)promptAccount=who;
 const result=await installer.request();
 if(result==='guide'||result==='dismissed')promptAccount='';
 if(active!==who||location.hash!==route)return;
 if(result==='guide'&&!installer.state().installed&&
   (fromSettings?sheet.open&&sheet.querySelector('#installSettings'):!sheet.open)){
   installGuide(installer.state(),fromSettings);
 }
}
async function copyPlanner(){
 const link=$('.installLink input'),status=$('#copyResult');
 if(!link||!status)return;
 try{await navigator.clipboard.writeText(link.value);status.textContent='Planner link copied.'}
 catch{link.focus();link.select();status.textContent='Select Copy to copy the planner link.'}
}
installer?.subscribe((event,state)=>{
 if(['prompt','accepted','dismissed','confirmed'].includes(event)&&(!promptAccount||active===promptAccount))
   installationEvent(event,state);
 if(event==='change'&&state.standalone)installationEvent('standalone',state);
 updateInstall();
 if(event==='confirmed'&&ready()){
   if(sheet.open&&sheet.classList.contains('installSheet'))sheet.close();
   if(!sheet.open)toast('Conference Planner installed.');
 }
});

const policies=config.firebase?'<div class="row"><a class="source" href="info.html#terms" target="_blank" rel="noreferrer">Terms of use</a><a class="source" href="info.html#privacy" target="_blank" rel="noreferrer">Privacy policy</a></div>':'';
const track=key=>window.TripInsights?.track(key);
function syncInsights(s,view){
 if(!config.firebase)return;
 window.TripInsights?.sync({
   uid:s.user?.uid||'',online:!!(s.user&&s.online&&s.signedIn&&!s.closing),
   conferenceId:conf.id,view,communityId:roomIds.get(conf.id),
   bundled:conf.id===bundled.id,bundledConference:{id:bundled.id,title:bundled.title},autoTrack:true
 });
 if(s.signedIn&&s.online&&installer?.state().standalone)installationEvent('standalone');
}
async function askPlanner(data){
 const who=active;
 try{
   const answer=await S.ask(data);
   if(active===who)track(data.mode==='receipt'?'scan':'ai');
   return answer;
 }catch(error){
   if(active===who){track('aiError');if(!['receipt','interestProfile','sessionPicks'].includes(data.mode))track('importError')}
   throw error;
 }
}
// Keep private interests out of the records handed to People, imports and exports.
const suggestions=config.firebase&&config.assistantEnabled&&window.InterestEditor&&window.PlannerCV
  ?window.PlannerSuggestions?.create({store:S,ask:askPlanner,uid,editor:window.InterestEditor,encode:window.PlannerCV.encode}):null;
let interests=[];
// Per-event records let offline edits to different rows sync independently.
// Keep this browsing preference out of both AI feedback and shared records.
let hiddenRows=[],hiddenIDs=new Set(),beforeHidden=null;
// Keep the personal, tentative itinerary separate from confirmed plans sent
// to People and used for conflicts. Both statuses use the same pick key.
let maybeRows=[],maybes=new Set(),itinerary=[];
const hiddenKey=(cid,id)=>'hidden-'+cid.length+'-'+cid+'-'+id;
const visibleObserver=e=>isObserver(e)&&!hiddenIDs.has(e.id);
function sessionIDs(e,hidden=false){
 if(!e?.session||e.kind!=='session')return [];
 const date=e.start.slice(0,10);
 return items.filter(x=>x.kind==='session'&&x.session===e.session&&x.start.slice(0,10)===date&&hiddenIDs.has(x.id)===hidden).map(x=>x.id);
}
function leaveHidden(){
 if(!beforeHidden)return;
 ({day,query,type,rec}=beforeHidden);
 beforeHidden=null;
 if(!suggestions?.state?.current)rec=false;
}
function toggleHidden(){
 if(page()!=='program'||!hiddenIDs.size)return;
 if(beforeHidden)leaveHidden();
 else{
   beforeHidden={day,query,type,rec};
   day=query=type='';rec=false;
 }
 render();
}
async function setProgramHidden(ids,hide,allowUndo=true){
 const who=active,cid=conf.id;
 const changes=ids.filter(id=>map.get(id)?.kind==='session'&&hiddenIDs.has(id)!==hide);
 if(!changes.length)return;
 const focused=document.activeElement;
 const keyboard=changes.includes(focused?.dataset?.id)&&focused.matches(':focus-visible');
 const action=keyboard?focused.dataset.do:'';
 const actionButtons=()=>Array.from(app.querySelectorAll('button[data-do="'+action+'"]'));
 const position=keyboard?actionButtons().indexOf(focused):-1;
 const rows=changes.map(itemId=>({id:hiddenKey(cid,itemId),recordType:'programHidden',conferenceId:cid,itemId}));
 if(hide)await S.save(rows);
 else await S.remove(rows.map(r=>r.id));
 await refresh();
 if(active!==who||conf.id!==cid||page()!=='program')return;
 if(position>=0&&document.activeElement===document.body){
   const buttons=actionButtons();
   (buttons[position]||buttons.at(-1)||$('.hiddenToggle')||$('#q'))?.focus();
 }
 undo=allowUndo?()=>{
   assertSame(who,cid);
   return setProgramHidden(changes,!hide,false);
 }:null;
 const kept=changes.some(id=>chosen.has(id)||maybes.has(id));
 const result=changes.length===1?(hide?'Hidden from Program.':'Restored to Program.'):
   changes.length+(hide?' events hidden.':' events restored.');
 toast(!allowUndo?'Undone':result+(kept&&hide?' Itinerary unchanged.':''),allowUndo);
}
function editInterests(settingsOnly=false){
 if(!suggestions?.state)return;
 const who=active,cid=conf.id,view=page(),s=S.status();
 const guard=()=>{
   assertSame(who,cid);
   if(page()!==view||!sheet.open||sheet.className!=='interestSheet')throw Error('Reopen For you to continue.');
 };
 suggestions.open({sheet,show,confTitle:conf.title,settingsOnly,online:!!s.ai,guard,
   async done(generated){
     try{
       assertSame(who,cid);
       await refresh();
       if(active!==who||conf.id!==cid||page()!==view)return;
       if(generated&&suggestions.state?.current){
         reset();rec=true;render();
         $('#forYouHeading')?.focus();
       }else{
         toast(suggestions.state?.profile?'Interests saved':'Profile and suggestions cleared');
       }
     }catch(e){problem(e)}
   }
 });
}
async function dismissSuggestion(id){
 const who=active,cid=conf.id;
 if(!suggestions?.state?.matches.has(id)||!rec)return;
 await suggestions.dismiss(id,()=>assertSame(who,cid));
 await refresh();
 if(who===active&&cid===conf.id)toast('Removed from For you. Restore in Edit interests.');
}
function clearPeople(){
 window.TripCommunity?.reset();peopleSession='';peopleRender='';
}
const toast=(s,withUndo=false)=>{
 const t=$('#snack'); t.hidden=false;t.innerHTML=h(s)+(withUndo?' '+btn('undo','Undo','text'):'');clearTimeout(timer);timer=setTimeout(()=>t.hidden=true,withUndo?7000:3900)
};
function problem(e){const s=e?.message||'Could not complete the action.';if(sheet.open){$('#err').textContent=s;$('#err').hidden=false}else toast(s)}
function show(title,content,actions='',className=''){
 sheet.className=className;sheet.innerHTML='<div class="inside"><div class="modalTitle"><h2 id="sheetTitle">'+h(title)+'</h2>'+btn('close','','square','','close','aria-label="Close"')+'</div>'+content+'<p id="err" role="alert" hidden></p>'+(actions?'<div class="bottom">'+actions+'</div>':'')+'</div>';
 if(!sheet.open)sheet.showModal();sheet.scrollTop=0;
}
sheet.addEventListener('close',()=>{if(sheet.open)return;modalURLs.forEach(x=>URL.revokeObjectURL(x));modalURLs=[];sheet.innerHTML=''});
function download(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.rel='noopener';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000)}
function switchConference(id){
 clearPeople();
 decisionDialog?.close('cancel');
 explore?.reset();
 observerExpanded=false;settings(selKey,id);conf=confs.find(c=>c.id===id)||bundled;
 reset();more.clear();undo=null;
}
function index(){
 confs=[bundled,...records.filter(r=>r.recordType==='conference').sort((a,b)=>a.start.localeCompare(b.start))];
 conf=confs.find(c=>c.id===(settings(selKey)||conf.id))||bundled;
 const group=records.filter(r=>r.conferenceId===conf.id);
 map=new Map((conf.id===bundled.id?samples:[]).map(x=>[x.id,x]));
 for(const r of group.filter(x=>x.recordType==='item'))map.set(r.id,r);
 items=[...map.values()].sort((a,b)=>start(a)-start(b));
 hiddenIDs=new Set(hiddenRows.filter(r=>r.conferenceId===conf.id&&map.get(r.itemId)?.kind==='session'&&
   r.id===hiddenKey(conf.id,r.itemId)).map(r=>r.itemId));
 if(!hiddenIDs.size)leaveHidden();
 chosen=new Set(group.filter(x=>x.recordType==='pick'&&map.has(x.itemId)).map(r=>r.itemId));
 maybes=new Set(maybeRows.filter(r=>r.conferenceId===conf.id&&r.id==='p-'+r.itemId&&
   map.get(r.itemId)?.kind==='session'&&!chosen.has(r.itemId)).map(r=>r.itemId));
 travel=items.filter(x=>x.kind!=='session');
 plans=items.filter(x=>x.kind==='session'?chosen.has(x.id):!x.excludedFromItinerary);
 itinerary=maybes.size?items.filter(x=>x.kind==='session'?chosen.has(x.id)||maybes.has(x.id):!x.excludedFromItinerary)
   .map(x=>maybes.has(x.id)?{...x,tentative:true}:x):plans;
 notes=items.filter(x=>noteFor(x.id)||filesFor(x.id).length);
 suggestions?.set(interests,conf.id,items);
 if(!suggestions?.state?.current)rec=false;
}
const noteFor=id=>records.find(r=>r.recordType==='note'&&r.itemId===id);
const filesFor=id=>records.filter(r=>r.recordType==='file'&&r.purpose!=='receipt'&&r.itemId===id);
function ready(){const s=S.status();return s.mode==='local'||!!s.user}
async function refresh(){
 const n=++epoch, s=S.status(),identity=s.user?.uid||(s.mode==='local'?'local':'');
 if(active!==identity||(!s.signedIn&&s.mode==='cloud'))decisionDialog?.close('cancel');
 if(active!==identity){
   clearPeople();roomIds.clear();window.TripInsights?.reset();
   explore?.reset();
   if(sheet.open)sheet.close();document.querySelector('dialog.assistant')?.close();
   clearTimeout(timer);$('#snack').hidden=true;$('#snack').innerHTML='';
   active=identity;records=[];interests=[];hiddenRows=[];hiddenIDs.clear();beforeHidden=null;suggestions?.reset();conf=bundled;selKey='planner:active:'+identity;
   maybeRows=[];maybes.clear();itinerary=[];
   const preference=settings(themeKey());
   themeChoice=Object.hasOwn(themeOptions,preference)?preference:'auto';observerExpanded=false;
   all=settings('planner:expand:'+identity)==='1';more.clear();day='';query='';type='';rec=false;undo=null;
 }
 if(!ready()){map.clear();items=[];travel=[];notes=[];plans=[];chosen.clear();confs=[];conf=bundled;$('#snack').hidden=true;render();return}
 const rows=await S.list();if(n!==epoch)return;
 const privateRow=window.PlannerSuggestions?.isPrivate;
 interests=privateRow?rows.filter(privateRow):[];
 hiddenRows=rows.filter(r=>r.recordType==='programHidden');
 maybeRows=rows.filter(r=>r.recordType==='tentativePick');
 records=rows.filter(r=>r.recordType!=='programHidden'&&r.recordType!=='tentativePick'&&!privateRow?.(r));
 index();render();
}
function currentEvent(id){const e=map.get(id);if(!e)throw Error('Item unavailable. Refresh your schedule.');return e}
function isOpen(id){return more.has(id)?more.get(id):all}
function detail(title,value){return value?'<div class="info"><strong>'+h(title)+'</strong><div>'+h(value)+'</div></div>':''}
function details(e){
 const l=C.link(e.link);
 return detail('Session',e.session)+detail(e.type==='Workshop'||e.type?.startsWith('Workshop ')?'Workshop organizers':e.type==='Paper'?'Authors':'Authors and speakers',e.authors)+detail('Session organizers',e.organizers)+detail('Description',e.description)+detail('Additional information',e.detail)+(l?'<a class="source" href="'+h(l)+'" target="_blank" rel="noreferrer">View source</a>':'');
}
// Index the shortcuts by stable program IDs. All timing and location
// information comes from the same records used by the itinerary.
const observerStops=program.observerStops||new Map();
const isObserver=e=>conf.id===bundled.id&&e?.legacy&&observerStops.has(e.id);
const matchFor=e=>page()==='program'&&suggestions?.state?.matches.get(e.id);
function observerPanel(){
 if(page()!=='program'||conf.id!==bundled.id||beforeHidden)return '';
 const events=items.filter(visibleObserver);
 if(!events.length)return '';
 const complete=events.every(e=>chosen.has(e.id));
 const date=fmtDay(events[0].start)+' · '+tz(events[0].start,events[0].zone);
 const add=btn('pick-observer',complete?'All added':'Add all','secondary','',complete?'check':'plus',
   complete?'disabled aria-label="All Observer events added"':'aria-label="Add all Observer events to my itinerary"');
 const links=events.map(e=>{
   const [title,who]=observerStops.get(e.id),time=clock(e.start),added=chosen.has(e.id);
   const kind=e.type==='Paper'?'talk':e.type.toLowerCase();
   const label=['View '+kind,title,who,time,e.location].join(' · ')+(added?' · Added':'');
   return '<button type="button" class="observerLink" data-do="spot" data-id="'+h(e.id)+'" aria-label="'+h(label)+'"'+(added?' data-added':'')+'>'+
     '<strong>'+h(title)+'</strong><span>'+h(who)+'</span><small><b>'+h(time)+'</b> '+h(e.location)+'</small>'+icon(added?'check':'down')+'</button>';
 }).join('');
 const toggle=btn('observer-toggle',events.length+(events.length===1?' event':' events'),'text','','down','aria-controls="observerList" aria-expanded="'+observerExpanded+'"');
 return '<section class="observerPanel'+(observerExpanded?' unfold':'')+'" aria-label="'+h(program.observerLabel||'Observer')+'"><div class="observerHead"><div><h3>Observer</h3><small>'+h(date)+'</small></div>'+toggle+add+'</div><div class="observerList" id="observerList">'+links+'</div></section>';
}
function spotlight(id){
 if(page()!=='program'||!isObserver(map.get(id)))return;
 const e=currentEvent(id);
 reset();day=e.start.slice(0,10);more.set(id,true);render();
 const card=$('[data-item="'+id+'"]');
 if(!card)return;
 card.setAttribute('tabindex','-1');
 card.setAttribute('aria-label',e.title);
 card.focus({preventScroll:true});
 // Keep the heading visible even when an expanded abstract fills a phone.
 card.scrollIntoView({block:card.offsetHeight>window.innerHeight*.8?'start':'center',behavior:'instant'});
 card.classList.add('spotlight');
}
// A stay is one booking, even when its two local dates need separate cards.
// Keep the original item for all actions, notes, counts and calendar exports.
function listingRows(view){
 const events=view==='program'?items.filter(e=>e.kind==='session'):view==='schedule'?itinerary:view==='travel'?travel:view==='notes'?notes:[];
 const rows=[];
 for(const item of events){
   const date=item.start.slice(0,10);
   if((view==='schedule'||view==='travel')&&item.kind==='hotel'&&item.end&&item.end.slice(0,10)!==date){
     rows.push({item,date,endpoint:'checkin'},{item,date:item.end.slice(0,10),endpoint:'checkout'});
   }else rows.push({item,date});
 }
 if(rows.length>events.length){
   const when=row=>row.endpoint==='checkout'?end(row.item):start(row.item);
   rows.sort((a,b)=>a.date.localeCompare(b.date)||when(a)-when(b));
 }
 return rows;
}
function journey(e,endpoint){
 const labels=e.kind==='hotel'?['Check-in','Check-out']:e.kind==='flight'?['Departure','Arrival']:['Start','End'];
 const times=[e.start,e.end].map((v,i)=>{
   if(!v||(endpoint==='checkin'&&i===1)||(endpoint==='checkout'&&i===0))return '';
   const zone=i?(e.endZone||e.zone):e.zone;
   return '<div><small>'+labels[i]+' · '+fmtDay(v)+'</small><b>'+clock(v)+' <em>'+h(tz(v,zone))+'</em></b></div>';
 });
 return '<div class="journey">'+times.join('')+'</div>';
}
function sessionHeader(e,hidden){
 const ids=sessionIDs(e,!!hidden);
 const available=ids.filter(id=>!chosen.has(id));
 const selected=available.length>0&&available.every(id=>maybes.has(id));
 const scope=ids.length+(ids.length===1?' event':' events')+' on '+fmtDay(e.start);
 const hint=selected?'Clear tentative talks in this session':available.length?'Mark unconfirmed talks as Maybe':'Move this confirmed session to Maybe';
 const controls=hidden?btn('unhide-group','Unhide session','text',e.id,'eye','title="Restore '+scope+'"'):
   btn('group','Add session','text',e.id,'plus','title="Confirm '+scope+'"')+
   btn('maybe-group','Maybe','text maybeButton',e.id,'','aria-pressed="'+selected+'" title="'+hint+'"')+
   btn('hide-group','Hide session','text hideEvent',e.id,'eyeOff','title="Hide '+scope+' without changing your itinerary"');
 return '<div class="blockhead"><h3>'+h(e.session)+'</h3><div class="sessionActions" role="group" aria-label="'+h(e.session)+'">'+controls+'</div></div>';
}
function eventCard(e,clashes,endpoint){
 const id=e.id,cardKey=endpoint==='checkout'?'checkout:'+id:id;
 const isTrip=e.kind!=='session',picked=chosen.has(id),tentative=maybes.has(id),opened=isOpen(cardKey);
 const d=details(e),fileCount=filesFor(id).length,note=noteFor(id);
 const badge=e.type||typeName[e.kind]||'Event';
 const match=matchFor(e);
 const info=(tentative?'<span class="tag maybeTag">Maybe</span>':'')+(match?'<span class="tag suggest">'+icon('star')+(match.gem?'Hidden gem':match.score>=90?'Top match':'For you')+'</span>':'')+(isObserver(e)?'<span class="tag gold">Observer</span>':'');
 const where=e.location?'<span class="where">'+icon('pin')+h(e.location)+'</span>':'';
 const inProgram=page()==='program'&&!isTrip;
 const restoring=inProgram&&beforeHidden;
 const maybeHint=tentative?'Clear Maybe':picked?'Change from confirmed to Maybe':'Save as Maybe without blocking your time';
 const choose=restoring?btn('unhide-event','Unhide','secondary',id,'eye','aria-label="Unhide '+h(e.title)+'"'):
   isTrip?btn('edit','Update','secondary',id,'spark'):
   btn('pick',picked?'Added':tentative?'Confirm':'Add',picked?'primary':'secondary',id,picked||tentative?'check':'plus','aria-label="'+h((picked?'Remove ':tentative?'Confirm ':'Add ')+e.title)+'" aria-pressed="'+picked+'"')+
   btn('maybe','Maybe','maybeButton',id,'','aria-pressed="'+tentative+'" aria-label="Maybe · '+h(e.title)+'" title="'+maybeHint+'"');
 const times=isTrip?journey(e,endpoint):'';
 const time=e.start&&'<div class="time"><b>'+clock(e.start)+'</b>'+(e.end?'<span>'+clock(e.end)+(e.end.slice(0,10)!==e.start.slice(0,10)?' · '+fmtDay(e.end):'')+'</span>':'')+'<small>'+h(tz(e.start,e.zone))+'</small></div>';
 const flag=isTrip&&e.excludedFromItinerary?'<div class="overlap">Off itinerary · '+btn('restore','Restore to itinerary','text',id)+'</div>':
   clashes.length?'<div class="overlap">Overlaps '+h(clashes.map(v=>v.title).join(', '))+'</div>':'';
 return '<article class="entry'+(picked?' added':tentative?' tentative':'')+(isTrip?' booking':'')+'" data-item="'+h(id)+'"'+(endpoint==='checkout'?' data-checkout':'')+'>'+(isTrip?'':time)+'<div class="body"><div class="tagline"><span class="tag">'+h(badge)+'</span>'+info+where+'</div><h3>'+h(e.title)+'</h3>'+times+
   (rec&&match?'<div class="matchReason"><strong>Why attend?</strong> '+h(match.reason)+'</div>':'')+
   (!opened&&e.authors?'<div class="preview">'+h(e.authors)+'</div>':'')+flag+
   (d?'<div id="info-'+h(cardKey)+'" class="details" '+(opened?'':'hidden')+'>'+d+'</div>':'')+
   (page()==='notes'&&note?'<p class="excerpt">'+h(note.text)+'</p>':'')+
   '<div class="entryActions">'+(d?btn('details',opened?'Fewer details':'More details','text',cardKey,opened?'up':'down','aria-controls="info-'+h(cardKey)+'" aria-expanded="'+opened+'"'):'')+
   btn('note',(note||fileCount?'Notes':'Add note')+(fileCount?' · '+fileCount+' file'+(fileCount>1?'s':''):''),'text',id,'notes')+
   (!isTrip&&labels.people&&e.start.slice(0,10)>=conf.start&&e.start.slice(0,10)<=conf.end?btn('community-notes','Shared notes','text',id,'people'):'')+
   (inProgram&&!restoring?btn('hide-event','Hide','text hideEvent',id,'eyeOff','aria-label="Hide '+h(e.title)+'" title="Hide from Program and For you"'):'')+
   (rec&&match?btn('dismiss-pick','Skip in For you','text',id,'','title="Remove from For you and guide future suggestions"'):'')+
   (restoring&&picked?'<span class="tag">'+icon('check')+'On itinerary</span>':'')+
   (!e.legacy?btn('manual-edit','Edit','text',id)+btn('remove','Remove','text danger',id):'')+'</div></div><div class="choose">'+choose+'</div></article>';
}
function filtered(rows){
 const terms=query.trim().toLowerCase().split(/\s+/).filter(Boolean);
 if(page()==='program')rows=rows.filter(({item})=>hiddenIDs.has(item.id)===!!beforeHidden);
 return rows.filter(({item:e,date})=>(!day||date===day)&&(!type||(e.type||typeName[e.kind])===type)&&(!rec||matchFor(e))&&terms.every(q=>[e.title,e.location,e.authors,e.session,e.description,e.organizers,e.detail,rec&&matchFor(e)?.reason||'',noteFor(e.id)?.text,...filesFor(e.id).map(f=>f.name)].join(' ').toLowerCase().includes(q)));
}
function forYouHeader(count){
 const state=suggestions.state;
 const intro='<div class="forYouHead"><div><h2 id="forYouHeading" tabindex="-1">For you</h2><p class="small">Based on your private interests'+(state.focus?' and conference focus':'')+'.</p></div><div class="row">'+
    btn('interests','Edit interests','text')+(count?btn('pick-recommended','Add these picks','secondary','','plus'):'')+'</div></div>';
 if(count)return intro;
 const filteredOut=[...state.matches.keys()].some(id=>!hiddenIDs.has(id));
 if(!filteredOut&&state.matches.size)return intro+'<div class="empty"><p>All your current picks are hidden.</p>'+btn('show-hidden','Show hidden events','secondary','','eye')+'</div>';
 return intro+'<div class="empty"><p>'+(filteredOut?'No suggestions match these filters.':state.hidden.size?'No more suggestions. Edit your interests to restore sessions or refresh your picks.':'No close matches yet. Try a different focus for this conference.')+'</p>'+
    (filteredOut?btn('reset-picks','Clear filters','secondary'):'')+btn('reset','Browse program','text')+'</div>';
}
function listHTML(entries=listingRows(page())){
 const view=page(),list=filtered(entries);
 const showPicks=view==='program'&&rec&&suggestions?.state?.current;
 const hiddenView=view==='program'&&beforeHidden;
 const header=showPicks?forYouHeader(list.length):hiddenView?'<div class="hiddenHead"><h2>Hidden events</h2><p class="small">Only you can see this list. Hiding an event keeps your itinerary and notes intact.</p></div>':'';
 if(showPicks){
   if(!list.length)return header;
   // Sort the visible copy by displayed local date and time. Only simultaneous picks use score.
   list.sort(({item:a},{item:b})=>a.start.localeCompare(b.start)||matchFor(b).score-matchFor(a).score);
 }
 const groups=new Map(),n=list.length;
 for(const row of list){if(!groups.has(row.date))groups.set(row.date,[]);groups.get(row.date).push(row)}
 const noFilter=!(day||query||type||rec);
 if(!n&&view==='program'){
   if(hiddenView)return header+'<div class="empty"><p>No hidden events match these filters.</p>'+btn('clear-hidden-filters','Clear filters','secondary')+'</div>';
   if(hiddenIDs.size&&noFilter)return '<div class="empty">'+icon('eyeOff')+'<h2>All events are hidden</h2><p>Unhide an event to bring it back to your program.</p>'+btn('show-hidden','Show hidden events','secondary','','eye')+'</div>';
 }
 const empty={'program':['No sessions yet','Add a session to start this program.','manual-session','Add session'],schedule:['Your itinerary is empty','Choose sessions and add travel, dining or activities.','program','Browse program'],notes:['A place for your session notes','Choose Add note on a session to save thoughts, photos and handouts.','program','Browse program'],travel:['No travel added','Import flights, stays or activities, or enter them manually.','travel-add','Add travel']};
 if(!n){const [t,desc,a,b]=noFilter?empty[view]:['No matching events','Change the search or clear the filters.','reset','Clear filters'];return '<div class="empty">'+icon(view)+'<h2>'+t+'</h2><p>'+desc+'</p>'+btn(a,b,'primary')+(view==='travel'&&noFilter?btn('manual-travel','Enter manually','text'):'')+'</div>'}
 const unit=showPicks?'pick':'event';
 return header+[...groups].map(([k,rows])=>{
   const done=new Set();
   return '<section class="dayblock"><div class="daytitle"><h2>'+dateLabel(k,true)+'</h2><span>'+rows.length+' '+unit+(rows.length===1?'':'s')+'</span></div>'+rows.map(({item:e,endpoint})=>{
    const clashes=view==='notes'?[]:plans.filter(x=>C.conflict(e,x));
    let block='';
    if(view==='program'&&!showPicks&&e.session&&!done.has(e.session)){
      done.add(e.session);
      block=sessionHeader(e,hiddenView);
    }
    return block+eventCard(e,clashes,endpoint);
   }).join('')+'</section>';
 }).join('');
}
const scheduleKey=()=>'planner:schedule-view:'+active;
function jumpToTimelineRow(key){
 if(page()!=='schedule'||!/^\d{4}-\d{2}-\d{2}-\d+$/.test(key))return;
 const date=key.slice(0,10);
 // The overview always includes all days. Only change a filter when it
 // excludes the requested segment, e.g. the checkout half of a hotel stay.
 if(day&&day!==date){day=date;render()}
 const row=$('#tlEvent-'+key);
 if(!row)return;
 row.focus({preventScroll:true});
 const reduced=window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
 row.scrollIntoView({block:row.offsetHeight>window.innerHeight*.8?'start':'center',behavior:reduced?'instant':'smooth'});
 row.classList.add('tlJumped');
 setTimeout(()=>row.classList.remove('tlJumped'),2300);
}
function timelineEvent(e){
 const note=noteFor(e.id),saved=note||filesFor(e.id).length;
 const tentative=maybes.has(e.id);
 const actions=e.kind!=='session'?'':tentative?
   btn('timeline-clear-maybe','Clear Maybe','text',e.id)+btn('timeline-confirm','Confirm','primary',e.id,'check'):
   btn('timeline-maybe','Change to Maybe','secondary maybeButton',e.id);
 show('Itinerary details','<h3>'+h(e.title)+'</h3>'+(tentative?'<p class="maybeNote">Maybe · Doesn’t count toward busy time.</p>':'')+journey(e)+detail('Location',e.location)+
   (note?.text?'<div class="tlNotes"><strong>Private notes</strong>\n'+h(note.text)+'</div>':'')+
   btn('note',saved?'Notes & attachments':'Add note','text',e.id,'notes')+
   '<div class="details">'+details(e)+'</div>',actions,'tlDialog');
}
function render(){
 const s=S.status(),view=page(),tab=labels[view];
 syncInsights(s,view);
 if(view!=='people'||!ready())clearPeople();
 app.setAttribute('aria-busy','false');
 app.setAttribute('data-theme',resolvedTheme());
 if(!ready()){app.innerHTML=signInPage(s);return}
 if(view==='home'){
   app.innerHTML=conferenceHome(s);
   if(s.mode==='cloud')window.TripInsights?.renderHome($('#ownerInsights'));
   return;
 }
 // Keep unsaved sharing choices in place when a status-only sync completes.
 if(view==='people'){
   const state=JSON.stringify([active,conf.id,s.online,s.signedIn,records.filter(r=>r.conferenceId===conf.id)]);
   if(!peopleSession&&state===peopleRender&&$('#community')){updateSyncStatus();return}
   peopleRender=state;
 }
 const previous=document.activeElement,focused=previous?.dataset?.do,focusId=previous?.dataset?.id;
 const checkoutFocus=!!previous?.closest?.('[data-checkout]');
 const select=confs.map(c=>op(c.id,c.title,conf.id)).join('');
 const entries=listingRows(view);
 const canShowTimeline=view==='schedule'&&window.PlannerTimelineView&&window.PlannerTimeline;
 const days=canShowTimeline&&settings(scheduleKey())==='timeline'?window.PlannerTimeline.build(itinerary,conf):[];
 const timeline=days.length>0;
 const dates=timeline?days.map(d=>d.date):Array.from(new Set(entries.map(row=>row.date))).sort();
 const switcher=canShowTimeline?'<div class="tlSwitch" role="group" aria-label="Itinerary view">'+
   btn('schedule-view','List','','list','program','aria-pressed="'+!timeline+'"')+
   btn('schedule-view','Timeline','','timeline','schedule','aria-pressed="'+timeline+'"')+'</div>':'';
 if(day&&!dates.includes(day))day='';
 const num=itinerary.length;
 const tabs=Object.entries(labels).map(([v,n])=>'<a href="#'+v+'" '+(v===view?'aria-current="page"':'')+'>'+icon(v)+n+(v==='schedule'?'<small>'+num+'</small>':'')+'</a>').join('');
 const types=[...new Set(items.filter(e=>view!=='program'||e.kind==='session').map(e=>e.type||typeName[e.kind]))].sort();
 const choices=types.map(t=>op(t,t,type)).join('');
 const filters='<div class="tools"><label class="search">'+icon('search')+'<input id="q" aria-label="Search events and notes" type="search" placeholder="Search sessions, speakers or notes" value="'+h(query)+'"></label><select id="type" aria-label="Filter by type">'+op('','All types',type)+choices+'</select>'+
 (view==='program'&&suggestions?.state&&!beforeHidden?btn('rec','For you',rec?'primary':'secondary','','star','aria-pressed="'+rec+'"'):'')+'</div>';
 const hiddenToggle=view==='program'&&hiddenIDs.size?btn('show-hidden',beforeHidden?(beforeHidden.rec?'Back to For you':'Back to program'):'Show hidden ('+hiddenIDs.size+')','text hiddenToggle','',beforeHidden?'back':'eye','aria-controls="listing" aria-pressed="'+!!beforeHidden+'"'):'';
 const timelineHTML=timeline?window.PlannerTimelineView.render({days,day,conf,btn,icon,hasNote:id=>noteFor(id)||filesFor(id).length}):'';
 const talk=view==='expenses'?'':observerPanel();
 const datebar=dates.length&&view!=='explore'?'<div class="dates"><h3>Browse by day</h3><div class="daybtns">'+['',...dates].map(d=>btn('day',d?fmtDay(d):'All days',day===d?'now':'',d,'','aria-pressed="'+(day===d)+'"')).join('')+'</div></div>':'';
 app.innerHTML='<header class="bar"><div class="frame top"><div class="brand"><a class="homeLink" href="#home" aria-label="My conferences" title="My conferences">'+icon('back')+'<span>Conferences</span></a><select aria-label="Current conference" id="conf">'+select+'</select></div><nav>'+tabs+'</nav><div class="end">'+themeButton()+btn('add-conference','','square','','plus','aria-label="Add conference" title="Add conference"')+accountButton(s)+'</div></div></header>'+
 '<section class="hero"><div class="frame"><div class="eyebrow">'+h(conf.full||conf.title)+'</div><h1>'+h(view==='program'?'Conference program':view==='travel'?'Travel & activities':view==='explore'?'Explore nearby':tab)+'</h1><div class="facts"><span>'+icon('schedule')+h(dateRange(conf))+'</span><span>'+icon('pin')+h(conf.location)+'</span><span>'+icon('clock')+h(tz(conf.start+'T12:00',conf.zone))+'</span></div></div></section>'+
 '<main class="frame grid '+view+'Grid" id="main">'+(view==='people'?'<div id="community"></div>':view==='expenses'?'<div id="expenseLedger"></div>':'<aside>'+datebar+talk+'<div class="rail">'+btn('travel-add','Add travel','primary','','plus')+btn('activity-add','Add activity','secondary','','plus')+btn('export','Export .ics','secondary','','download')+btn('print','Print itinerary','text')+'</div></aside><section class="maincol">'+(view==='explore'?'<div id="explore"></div>':switcher+(timeline?timelineHTML:'<div class="row actions">'+btn('expand',all?'Hide full details':'Show full details','text','',all?'up':'down','aria-pressed="'+all+'"')+
 hiddenToggle+(view==='program'?(beforeHidden?'':btn('manual-session','Add event','text','','plus')):view==='travel'?btn('manual-travel','Enter manually','text','','plus'):view==='schedule'?btn('clear','Clear session picks','text'):btn('export-notes','Save notes as text','text','','download'))+'</div>'+filters+
 '<div id="listing">'+listHTML(entries)+'</div>'))+'</section>')+'</main><footer class="frame"><span id="syncFooter">'+h(s.message)+'</span>'+btn('account',s.mode==='local'?'On this device':s.admin?'Organizer settings':'Privacy & account','text')+
 (conf===bundled&&program.materials?'<a class="source" href="'+h(program.materials.url)+'" target="_blank" rel="noreferrer">'+h(program.materials.label)+'</a>':'')+policies+'</footer>';
 if(timeline)window.PlannerTimelineZoom?.mount($('.tlOverview'),active,conf.id);
 if(view==='people'){
   const who=active,cid=conf.id,sessionId=peopleSession;
   peopleSession='';
   window.TripCommunity.mount($('#community'),{
     conf,items,plans,notes,records,uid:s.user?.uid,online:!!(s.online&&s.signedIn&&!s.closing),
     isOwner:!!window.TripInsights?.isOwner(),subview:sessionId?'notes':'',sessionId,toast,track,refresh,
     setCommunityId(id){
       if(active!==who||conf.id!==cid)return;
       if(id)roomIds.set(cid,id);else roomIds.delete(cid);
       syncInsights(S.status(),page());
     },
     addPlan(data){
       assertSame(who,cid);
       if(data.kind==='session'&&data.id&&map.get(data.id)?.kind==='session')return pick([data.id],true);
       if(data.kind==='activity'||data.kind==='session')return manual(data.kind,null,data);
     }
   });
 }
 if(view==='expenses'){
   const who=active,cid=conf.id;
   window.TripExpenses.mount($('#expenseLedger'),{
     conf,records,sheet,show,btn,field,op,toast,download,refresh,track,
     check:()=>assertSame(who,cid),
     canAttach:s.mode==='local'||config.uploadsEnabled,
     scan:s.ai&&config.assistantEnabled?files=>askPlanner({mode:'receipt',files}):null
   });
 }
 if(view==='explore'){
   const who=active,cid=conf.id;
   explore?.mount($('#explore'),{conference:conf,hotels:travel.filter(x=>x.kind==='hotel'),accountId:who,
     loadPlaces:()=>S.loadPlaces(),add:prefill=>{assertSame(who,cid);manual('activity',null,prefill)}});
 }
 if(focused&&focusId!==undefined&&!sheet.open)Array.from(app.querySelectorAll('[data-do]')).find(x=>x.dataset.do===focused&&x.dataset.id===focusId&&!!x.closest('[data-checkout]')===checkoutFocus)?.focus({preventScroll:true});
 if(previous?.id==='q'&&$('#q')){$('#q').focus({preventScroll:true});$('#q').setSelectionRange(previous.selectionStart,previous.selectionEnd)}
}


function reset(){
 day='';query='';type='';rec=false;beforeHidden=null;
}
function visit(p){
 reset();if(page()!==p)location.hash='#'+p;else render();
}
function assertSame(who,cid){
 if(!ready()||who!==active||conf.id!==cid)throw Error('Your account or conference changed. Reopen the item.');
}
// Keep the underlying editor or account sheet intact when a decision is cancelled.
let decisionDialog=null;
function decide(kind,body){
 const d=decisionDialog=document.createElement('dialog');
 d.className='decisionDialog '+kind+'Dialog';
 d.setAttribute('aria-labelledby',kind+'Title');
 if(kind==='signOut'){
   d.setAttribute('role','alertdialog');
   d.setAttribute('aria-describedby','signOutWarning');
 }
 d.innerHTML=body;
 document.body.append(d);
 return new Promise(resolve=>{
   d.addEventListener('close',()=>{
     d.remove();
     if(decisionDialog===d)decisionDialog=null;
     resolve(d.returnValue);
   },{once:true});
   d.showModal();
 });
}
async function conflictPrompt(added,existing,parallel){
 const list=(title,events)=>'<h3>'+title+'</h3><ul>'+events.map(e=>{
   const from=tz(e.start,e.zone),to=e.end?tz(e.end,e.endZone||e.zone):from;
   const when=fmtDay(e.start)+' · '+clock(e.start)+(from===to?'':' '+from)+
     (e.end?' – '+(e.end.slice(0,10)===e.start.slice(0,10)?'':fmtDay(e.end)+' · ')+clock(e.end):'')+' '+to;
   return '<li><strong>'+h(e.title)+'</strong><span>'+h(when)+'</span></li>';
 }).join('')+'</ul>';
 const choice=await decide('conflict','<h2 id="conflictTitle">Schedule overlap</h2><div class="conflictEvents">'+
   list('New selection',added)+
   (existing.length?list('Already on your itinerary',existing):'')+'</div>'+
   (parallel?'<p>Some new events overlap each other. Continuing keeps all of them.</p>':'')+
   (existing.length?'<p>Replace removes only the listed existing events from your itinerary. Notes and files stay saved.'+
     (existing.some(e=>e.kind!=='session')?' You can restore bookings and activities in Travel.':'')+'</p>':'')+
   '<form method="dialog"><button class="cpb text" value="cancel" autofocus>Cancel</button>'+
   (existing.length?'<button class="cpb secondary" value="replace">Replace existing</button>':'')+
   '<button class="cpb primary" value="add">Add anyway</button></form>');
 return choice==='replace'?existing:choice==='add'?[]:null;
}
async function savePlans(rows,incoming,who,cid){
 const pending=new Set(incoming.map(e=>e.id)), affected=new Set(), displaced=[];
 for(const existing of plans){
   if(pending.has(existing.id))continue;
   const hits=incoming.filter(e=>C.conflict(e,existing));
   if(hits.length){displaced.push(existing);hits.forEach(e=>affected.add(e))}
 }
 let parallel=false;
 for(let i=0;i<incoming.length;i++)for(let j=0;j<i;j++){
   if(C.conflict(incoming[i],incoming[j])){
     affected.add(incoming[i]);affected.add(incoming[j]);parallel=true;
   }
 }
 let replaced=[];
 if(affected.size){
   const snapshot=()=>JSON.stringify([itinerary,incoming.map(e=>map.get(e.id))]);
   const before=snapshot();
   replaced=await conflictPrompt(incoming.filter(e=>affected.has(e)),displaced,parallel);
   if(!replaced)return null;
   assertSame(who,cid);
   if(snapshot()!==before)throw Error('Your itinerary changed. Review the schedule and try again.');
 }
 const removed=[],retained=[];
 for(const e of replaced){
   if(e.kind==='session')removed.push(pickData(e.id).id);
   else retained.push({...e,excludedFromItinerary:true});
 }
 await S.save([...rows,...retained],removed);
 return replaced;
}
async function restoreTrip(e){
 if(!e.excludedFromItinerary||e.kind==='session')return;
 const who=active,cid=conf.id,entry={...e};
 delete entry.excludedFromItinerary;
 if(!await savePlans([entry],[entry],who,cid))return;
 assertSame(who,cid);
 await refresh();
 if(active===who){track('edit');toast('Restored to your itinerary')}
}
async function commit(mode,proposal,who,cid,target=null,byAssistant=false){
 assertSame(who,cid);
 if(mode==='edit'&&(proposal.items.length!==1||proposal.items[0].id!==target.id||JSON.stringify(map.get(target.id))!==JSON.stringify(target)))throw Error('The entry changed. Reopen it to review the latest details.');
 const rows=C.createRecords(mode,proposal,conf,items);
 // Adding a conference populates the program, not the attendee's selections.
 const incoming=rows.filter(e=>e.recordType==='item'&&(e.kind==='session'?chosen.has(e.id):!e.excludedFromItinerary)&&
   (!target||e.kind!==target.kind||start(e)!==start(target)||end(e)!==end(target)));
 if(!await savePlans(rows,incoming,who,cid))return false;
 assertSame(who,cid);
 if(mode==='conference')switchConference(rows[0].id);
 await refresh();
 if(active!==who)return;
 track(mode==='edit'?'edit':byAssistant?'import':'edit');
 if(mode==='conference')visit('program');
 else if(mode!=='edit')visit(rows[0].kind==='session'?'program':rows[0].kind==='activity'?'schedule':'travel');
 else {reset();render()}
 const n=rows.filter(r=>r.recordType==='item').length;
 toast(mode==='edit'?'Changes saved':mode==='conference'?'Conference added · '+n+' events':n+' '+(n===1?'entry added':'entries added'));
}
function manual(mode,e=null,prefill={}){
 const who=active,cid=conf.id,conference=mode==='conference',session=mode==='session'||e?.kind==='session';
 const kind=e?.kind||(session?'session':mode==='activity'?'activity':'flight');
 const activity=kind==='activity';
 const z=Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC';
 const begin=day||conf.start;
 const pair=(a,b)=>'<div class="fields">'+a+b+'</div>';
 const html=conference?
   field('Conference name','title','','text',true)+field('Venue or city','location','','text',true)+
   pair(field('First day','start','','date',true),field('Last day','end','','date',true))+field('Conference time zone','zone',z,'text',true):
   (session?'<input name="kind" type="hidden" value="session">':'<label class="field">Travel type<select name="kind">'+['flight','hotel','activity','other'].map(k=>op(k,typeName[k],kind)).join('')+'</select></label>')+
   field(session?'Event title':activity?'Activity or reservation':'Booking title','title',e?.title??prefill.title,'text',true)+field(session?'Room or venue':activity?'Venue or address':'Location or route','location',e?.location??prefill.location,'text',activity)+
   pair(field('Start · local time','start',e?.start||prefill.start||(session?begin+'T09:00':''),'datetime-local',true),field('End · local time','end',e?.end||prefill.end,'datetime-local',!session&&!activity))+
   pair(field('Start time zone','zone',e?.zone||prefill.zone||(kind==='flight'?'':conf.zone),'text',true),field('End time zone','endZone',e?.endZone||prefill.endZone||'','text',kind==='flight'))+
   (activity?'<p class="small">Use local time. Add an end time for full overlap checks. The end zone defaults to the start zone.</p>':'<p class="small">Use city zones such as America/New_York. For hotel stays, use the check-in and checkout times. A blank end zone uses the start zone.</p>')+
   (session?field('Session or track','session',e?.session)+field('Authors, presenters and affiliations','authors',e?.authors,'area')+field('Abstract or description','description',e?.description,'area'):'')+
   field('Additional details','detail',e?.detail??prefill.detail,'area')+field('Source link','link',e?.link??prefill.link,'url');
 show(e?'Edit entry':conference?'New conference':session?'Add event':activity?'Add activity':'Add travel','<form id="editor">'+html+'<datalist id="cityZones"></datalist><div class="bottom"><button class="cpb primary" type="submit">Save '+(e?'changes':conference?'conference':'entry')+'</button></div></form>');
 const f=$('#editor');
 const value=key=>f.elements[key]?.value?.trim()||'';
 const offsets=()=>C.showZoneOffsets(f,{kind:value('kind'),start:value('start'),end:value('end'),zone:value('zone'),endZone:value('endZone')});
 offsets();
 f.addEventListener('input',ev=>{
   if(['start','end','zone','endZone'].includes(ev.target.name))offsets();
 });
 f.addEventListener('focusin',ev=>{
   const key=ev.target.name;
   if(key!=='zone'&&key!=='endZone')return;
   const at=(key==='endZone'&&value('end'))||value('start');
   f.querySelector('#cityZones').innerHTML=C.zoneOptions(at,conference?null:conf.zone,z);
 });
 if(!conference&&!session)f.elements.kind.onchange=()=>{
   f.elements.endZone.required=f.elements.kind.value==='flight';
   f.elements.end.required=f.elements.kind.value!=='activity';f.elements.location.required=f.elements.kind.value==='activity';
   if(['hotel','activity'].includes(f.elements.kind.value)&&!f.elements.zone.value)f.elements.zone.value=conf.zone;
   offsets();
 };
 f.onsubmit=async ev=>{
   ev.preventDefault();const data=Object.fromEntries(new FormData(f));const b=f.querySelector('button');b.disabled=true;
   try{
     const saved=await commit(e?'edit':mode==='activity'&&data.kind!=='activity'?'travel':mode,conference?{conference:data,items:[]}:{items:[{...data,id:e?.id||''}]},who,cid,e);
     if(saved!==false&&f.isConnected)sheet.close();
   }catch(err){problem(err)}finally{b.disabled=false}
 };
}
function assistant(mode,e=null){
 const who=active,cid=conf.id;
 window.TripAssistant.open({mode,conference:mode==='conference'?null:conf,items:e?[e]:[],
   ask:S.status().ai&&config.assistantEnabled?data=>askPlanner(data):null,
   commit:p=>commit(mode,p,who,cid,e,true),manual:()=>manual(mode,e)});
}
function noteDialog(e){
 const who=active,cid=conf.id,note=noteFor(e.id);
 const local=S.status().mode==='local',allowed=local||config.uploadsEnabled;
 const privacy=local?'<p class="small" id="note-storage">This browser keeps your original files on this device. Nothing is sent to OpenAI.</p>':
   '<details class="uploadWarning"><summary id="note-storage">Upload at your own risk<span aria-hidden="true">i</span></summary>'+
   '<p>When you save, Firebase keeps your original files at full quality for access across devices. OpenAI does not receive them.</p></details>';
 show('Notes & attachments','<h3>'+h(e.title)+'</h3><form id="journal">'+field('Private notes','text',note?.text,'area')+
   (allowed?privacy:'')+'<div id="files"></div>'+(allowed?'<label class="field">Add photos or documents<input id="addFiles" type="file" multiple aria-describedby="note-storage"></label>':'<p class="small">Cloud attachments are waiting for storage setup. You can save text notes now.</p>')+
   '<div class="bottom"><button type="submit" class="cpb primary">Save notes</button></div></form>');
 const f=$('#journal');
 const drawFiles=()=>{
  const list=filesFor(e.id);
  $('#files').innerHTML=list.map(x=>'<div class="fileRow"><span>'+h(x.name)+'<small> · '+Math.ceil(x.size/1024).toLocaleString()+' KB</small></span>'+
    (/^image\/(png|jpeg|gif|webp|avif)$/i.test(x.type)?btn('preview','View','text',x.id):'')+btn('download','Save original','text',x.id)+btn('unlink','Delete','text danger',x.id)+'</div>').join('');
 };
 drawFiles();
 f.addEventListener('click',async event=>{
   const b=event.target.closest('button[data-do]');if(!b)return;event.stopPropagation();
   const file=filesFor(e.id).find(x=>x.id===b.dataset.id);if(!file)return;
   b.disabled=true;
   try{
     assertSame(who,cid);
     if(b.dataset.do==='unlink'){
       if(!confirm('Delete the attachment “'+file.name+'”?'))return;
       await S.removeFile(file.id);await refresh();if(f.isConnected)drawFiles();return;
     }
     const data=await S.blob(file.id);assertSame(who,cid);if(!f.isConnected)return;
     if(b.dataset.do==='download')download(new Blob([data],{type:'application/octet-stream'}),file.name);
     else {
       const old=b.parentElement.querySelector('img');
       if(old){old.remove();b.textContent='View';return}
       const im=new Image();im.alt=file.name;im.src=URL.createObjectURL(new Blob([data],{type:file.type}));modalURLs.push(im.src);
       b.parentElement.append(im);b.textContent='Hide';
     }
   }catch(err){problem(err)}finally{b.disabled=false}
 });
 const attachments=new Map();
 f.onsubmit=async ev=>{
   ev.preventDefault();const b=f.querySelector('button[type=submit]');b.disabled=true;
   try{
     assertSame(who,cid);currentEvent(e.id);
     const text=f.elements.text.value,files=Array.from($('#addFiles')?.files||[]);
     const prev=noteFor(e.id);
     if(text.trim())await S.save([{id:'n-'+e.id,itemId:e.id,conferenceId:cid,recordType:'note',text}]);
     else if(prev)await S.remove([prev.id]);
     if(text.trim())track('note');
     for(const file of files){
       if(attachments.has(file))continue;assertSame(who,cid);
       await S.attach({id:'f-'+uid(),itemId:e.id,conferenceId:cid,name:file.name,type:file.type},file);attachments.set(file,true);track('file');
     }
     await refresh();if(f.isConnected){sheet.close();toast('Notes saved')}
   }catch(err){problem(err)}finally{b.disabled=false}
 };
}
function account(){
 const s=S.status(),local=s.mode==='local';
 show(local?'Device storage':s.admin?'Organizer settings':'Account & privacy',
 (local?'':'<h3>'+h(s.user.displayName||s.user.email)+'</h3>')+
 '<div class="row accountActions">'+btn('themes','Conference theme','text','','theme')+
 (suggestions?.state?btn('interest-settings','For you','text','','star'):'')+
 '<div id="installSettings">'+installControl(true)+'</div></div><p id="syncAccount">'+h(s.message)+'</p><p class="small">'+(local?
 'This copy saves your planner and full-quality files in this browser only. Clearing site data or changing browser profiles can remove access. Save a copy of important notes and the calendar before traveling. Usage reporting is off.':
 syncMessage+'</p><p class="small">'+offlineMessage+' The project owner can administer stored data through Firebase.')+'</p>'+
 (!local?'<div id="analyticsSettings" hidden></div><a class="source" href="mailto:contact@basamalasaly.com">contact@basamalasaly.com</a>':''),
 local?btn('close','Done','primary'):btn('retry','Sync again','text')+btn('logout','Sign out','secondary'));
 if(!local)window.TripInsights?.settings($('#analyticsSettings'));
}

let signingOut=false;
async function signOut(button){
 if(signingOut)return;
 signingOut=true;button.disabled=true;
 try{
   let retry=false;
   const done=await S.logout(async ({pending,uploads,offline})=>{
     const title=pending===1?'1 change hasn’t synced':pending+' changes haven’t synced';
     const files=uploads?'This includes '+uploads+(uploads===1?' file upload. ':' file uploads. '):'';
     const choice=await decide('signOut','<h2 id="signOutTitle">'+h(title)+'</h2>'+
       '<p id="signOutWarning">'+h(files)+'Signing out now clears your offline copy. Any changes that haven’t synced could be lost.'+
       (offline?' Stay signed in and reconnect to sync.':'')+'</p>'+
       '<form method="dialog"><button class="cpb primary" value="cancel" autofocus>Stay signed in</button>'+
       (offline?'':'<button class="cpb secondary" value="retry">Retry sync</button>')+
       '<button class="cpb danger text" value="discard">Discard unsynced changes and sign out</button></form>');
     retry=choice==='retry';
     return choice==='discard';
   });
   if(!done&&retry&&S.status().signedIn){
     if(sheet.open)sheet.close();
     await S.retry();toast('Sync requested. You’re still signed in.');
   }
 }catch(error){
   show('Sign-out issue','<p role="alert">'+h(error.message||'Could not finish signing out. Please try again.')+'</p>',btn('close','Close','primary'));
 }finally{signingOut=false;button.disabled=false}
}


const pickData=(itemId,conferenceId=conf.id,recordType='pick')=>({id:'p-'+itemId,itemId,conferenceId,recordType});
const pickStatus=id=>chosen.has(id)?'pick':maybes.has(id)?'tentativePick':null;
const pick=(ids,add)=>changePicks(ids,add?'pick':null);
function maybeSession(e){
 const ids=sessionIDs(e),open=ids.filter(id=>!chosen.has(id));
 if(!open.length){
   if(ids.length&&confirm('All '+ids.length+' events in this session are confirmed. Move them to Maybe and free up that time?'))
     return changePicks(ids,'tentativePick');
   return;
 }
 return changePicks(open,open.every(id=>maybes.has(id))?null:'tentativePick');
}
async function changePicks(ids,target){
 const changes=[...new Set(ids)].filter(id=>map.get(id)?.kind==='session'&&pickStatus(id)!==target);
 if(!changes.length){toast(target?'Already on your itinerary':'No session picks to clear');return}
 const who=active,cid=conf.id;
 const prior=new Map(changes.map(id=>[id,pickStatus(id)]));
 const rows=changes.map(id=>pickData(id,cid,target));
 let replaced=[];
 if(target==='pick'){
   replaced=await savePlans(rows,changes.map(currentEvent),who,cid);
   if(!replaced)return;
 }else if(target==='tentativePick')await S.save(rows);
 else await S.remove(rows.map(r=>r.id));
 assertSame(who,cid);
 undo=async()=>{
   assertSame(who,cid);
   if(changes.some(id=>!map.has(id)||pickStatus(id)!==target)||
     replaced.some(e=>e.kind==='session'?pickStatus(e.id):!map.get(e.id)?.excludedFromItinerary))
     throw Error('Your itinerary changed. Review it before undoing.');
   // Restore each changed item's actual previous status, including Maybes
   // promoted as part of a group or confirmed over a conflicting booking.
   const restore=replaced.map(e=>{
     if(e.kind==='session')return pickData(e.id);
     const entry={...currentEvent(e.id)};
     delete entry.excludedFromItinerary;
     return entry;
   });
   const remove=[];
   for(const [id,status] of prior){
     if(status)restore.push(pickData(id,cid,status));
     else remove.push(pickData(id).id);
   }
   if(restore.length)await S.save(restore,remove);
   else await S.remove(remove);
   assertSame(who,cid);
   undo=null;await refresh();toast('Undone');
 };
 await refresh();
 if(active!==who||conf.id!==cid)return;
 track('pick');
 const count=rows.length+' '+(rows.length===1?'event':'events');
 toast(count+(target==='pick'?' added':target?' marked Maybe':' removed'),true);
}
async function act(b){
 const {do:action,id}=b.dataset;
 if(action==='close'){sheet.close();return}
 if(action==='login')return S.login();
 if(action==='retry'){if(sheet.open)sheet.close();return S.retry()}
 if(action==='logout')return signOut(b);
 if(!ready())return;
 switch(action){
  case 'account':return account();
  case 'install':return requestInstall(id==='settings');
  case 'copy-planner':return copyPlanner();
  case 'hide-install':
    if(!installer?.state().show)return;
    installationEvent('hidden');
    installer.dismiss();
    updateInstall();
    $('.libraryActions [data-do=add-conference]')?.focus();
    return toast('Hidden in this browser. You can still install from account settings.');
  case 'community-notes':
    if(!labels.people||!map.has(id))return;
    peopleSession=id;return visit('people');
  case 'open-conference':
    if(!confs.some(c=>c.id===id))return refresh();
    switchConference(id);index();return visit('program');
  case 'themes':return themes();
  case 'theme':
    if(!Object.hasOwn(themeOptions,id))return;
    themeChoice=id;settings(themeKey(),id);
    sheet.close();app.setAttribute('data-theme',resolvedTheme());return;
  case 'observer-toggle':
    observerExpanded=!observerExpanded;
    b.setAttribute('aria-expanded',String(observerExpanded));
    b.closest('section').classList.toggle('unfold',observerExpanded);return;
  case 'program':return visit('program');
  case 'add-conference':return assistant('conference');
  case 'manual-session':return manual('session');
  case 'manual-travel':return manual('travel');
  case 'manual-edit':return manual('edit',currentEvent(id));
  case 'travel-add':return assistant('travel');
  case 'activity-add':return assistant('activity');
  case 'edit':return assistant('edit',currentEvent(id));
  case 'restore':return restoreTrip(currentEvent(id));
  case 'pick':return pick([id],!chosen.has(id));
  case 'maybe':return changePicks([id],maybes.has(id)?null:'tentativePick');
  case 'maybe-group':if(page()==='program'&&!beforeHidden)return maybeSession(currentEvent(id));return;
  case 'hide-group':if(page()==='program'&&!beforeHidden)return setProgramHidden(sessionIDs(currentEvent(id)),true);return;
  case 'unhide-group':if(page()==='program'&&beforeHidden)return setProgramHidden(sessionIDs(currentEvent(id),true),false);return;
  case 'hide-event':if(page()==='program'&&!beforeHidden)return setProgramHidden([id],true);return;
  case 'unhide-event':if(page()==='program'&&beforeHidden)return setProgramHidden([id],false);return;
  case 'show-hidden':return toggleHidden();
  case 'clear-hidden-filters':day=query=type='';render();return;
  case 'group':if(page()==='program'&&!beforeHidden)return pick(sessionIDs(currentEvent(id)),true);return;
  case 'pick-recommended':if(rec&&page()==='program')return pick(filtered(listingRows('program')).map(row=>row.item.id),true);return;
  case 'interests':return editInterests();
  case 'interest-settings':return editInterests(true);
  case 'dismiss-pick':return dismissSuggestion(id);
  case 'reset-picks':reset();rec=true;render();return;
  case 'undo':if(undo)return undo();return;
  case 'schedule-view':
    if(page()==='schedule'&&(id==='list'||id==='timeline')){
      settings(scheduleKey(),id);query='';type='';rec=false;render();
    }return;
  case 'timeline-day':day=id===day?'':id;render();return;
  case 'timeline-jump':return jumpToTimelineRow(id);
  case 'timeline-event':return timelineEvent(currentEvent(id));
  case 'timeline-confirm':case 'timeline-clear-maybe':case 'timeline-maybe':{
    if(page()!=='schedule'||!sheet.open)return;
    sheet.close();
    if(action==='timeline-maybe'&&chosen.has(id))return changePicks([id],'tentativePick');
    if(action!=='timeline-maybe'&&maybes.has(id))return pick([id],action==='timeline-confirm');
    return toast('This event changed. Check your itinerary.');
  }
  case 'timeline-add':{
    const [start,end]=id.split('/');
    return manual('activity',null,{start,end,zone:conf.zone});
  }
  case 'day':day=id;render();return;
  case 'clear':if(!(chosen.size||maybes.size)||confirm('Remove all confirmed and Maybe sessions from this conference? Travel and notes will stay.'))return pick([...chosen,...maybes],false);return;
  case 'spot':return spotlight(id);
  case 'pick-observer':if(page()==='program'&&conf.id===bundled.id)return pick(items.filter(visibleObserver).map(e=>e.id),true);return;
  case 'details':more.set(id,!isOpen(id));render();return;
  case 'expand':all=!all;more.clear();settings('planner:expand:'+active,all?'1':'0');render();return;
  case 'rec':{
    if(!suggestions?.state?.current)return editInterests();
    const next=!rec;reset();rec=next;render();return;
  }
  case 'reset':reset();render();return;
  case 'note':return noteDialog(currentEvent(id));
  case 'export-notes':{
    if(!notes.length)return toast('Add a note first.');
    const text=notes.map(e=>[e.title,e.start.replace('T',' ')+' · '+e.zone,noteFor(e.id)?.text,...filesFor(e.id).map(x=>'Attachment · '+x.name)].filter(Boolean).join('\n')).join('\n\n');
    download(new Blob([text],{type:'text/plain;charset=utf-8'}),'Conference-notes.txt');track('export');return;
  }
  case 'remove':{
    const e=currentEvent(id);if(e.legacy)return;
    const target=e.kind==='hotel'?'the entire stay at “'+e.title+'” (both check-in and checkout)':'“'+e.title+'”';
    if(confirm('Delete '+target+' and any associated notes and files? This cannot be undone.')){
      await S.remove([id,...records.filter(r=>r.itemId===id&&r.conferenceId===conf.id).map(r=>r.id),...(hiddenIDs.has(id)?[hiddenKey(conf.id,id)]:[]),...(maybes.has(id)?[pickData(id).id]:[])]);
      undo=null;await refresh();toast('Entry deleted');
    }return;
  }
  case 'export':{
    const arr=page()==='travel'?travel:itinerary;
    if(!arr.length)return toast('Add something to your itinerary first.');
    download(new Blob([C.ics(arr,conf)],{type:'text/calendar;charset=utf-8'}),page()==='travel'?'Travel.ics':'My-itinerary.ics');
    track('export');return;
  }
  case 'print':if(!itinerary.length)return toast('Add something to your itinerary first.');
    visit('schedule');render();track('export');requestAnimationFrame(()=>window.print());return;
 }
}
document.addEventListener('click',ev=>{
 if(ev.target.closest('.skip')&&$('#main')){
   ev.preventDefault();
   const main=$('#main');main.setAttribute('tabindex','-1');main.focus();return;
 }
 const b=ev.target.closest('button[data-do]');if(!b||b.disabled)return;
 act(b).catch(problem);
});
app.addEventListener('input',ev=>{
 if(ev.target.id==='q'){query=ev.target.value;$('#listing').innerHTML=listHTML()}
});
app.addEventListener('change',ev=>{
 if(ev.target.id==='conf'){switchConference(ev.target.value);index();visit('program')}
 if(ev.target.id==='type'){type=ev.target.value;render()}
});
window.addEventListener('hashchange',()=>{
 decisionDialog?.close('cancel');
 if(sheet.open)sheet.close();
 if(page()!=='explore')explore?.reset();
 reset();render();window.scrollTo(0,0);
});
async function launch(){
 await S.init({...config,onChange:()=>{updateSyncStatus();refresh().catch(problem)},onStatus:updateSyncStatus});
 if(S.status().mode==='local'&&!settings('planner:migrated:1')){
   let saved;try{saved=JSON.parse(program.previousScheduleKey&&settings(program.previousScheduleKey)||'[]')}catch{}
   const rows=samples.filter(e=>Array.isArray(saved)&&saved.includes(e.legacy)).map(e=>pickData(e.id,bundled.id));
   if(rows.length)await S.save(rows);
   settings('planner:migrated:1','1');
 }
 await refresh();
 if(config.firebase&&location.protocol==='https:'&&'serviceWorker' in navigator)
    navigator.serviceWorker.register('./sw.js',{scope:'./'}).catch(()=>toast('Offline startup is unavailable on this browser.'));
}
launch().catch(err=>{if(!active)render();problem(err)});
})();


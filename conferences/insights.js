// Conference Planner · first-party feature counters. A server permission check
// gates each report. Neither report data nor queued actions persist on disk.
(()=>{
'use strict';
const labels={
  view:'Page views',pick:'Session selections',import:'Imports saved',edit:'Itinerary edits',
  note:'Note saves',file:'Note attachments',export:'Calendar, print & notes exports',
  ai:'AI requests',aiError:'AI errors',expense:'Expense saves',scan:'Receipt scans',expenseExport:'Expense reports',
  people:'People visits',savePerson:'People saved',share:'Plans shared',group:'Groups created',
  contribute:'Session contributions',recap:'Recaps',connect:'Connections',search:'Nearby searches',
  importError:'Import errors',syncError:'Sync issues',syncFast:'Sync under 1s',syncMedium:'Sync 1–3s',syncSlow:'Sync over 3s',
  program:'Program visits',schedule:'Itinerary visits',travel:'Travel visits',explore:'Explore visits',notes:'Notes visits',
  expenses:'Expenses visits',community:'Community visits',sharing:'Sharing visits',home:'Home visits'
};
const legacy=['view','pick','import','edit','note','file','export'];
const platforms={ios:'iPhone / iPad',mac:'Mac',android:'Android',windows:'Windows',other:'Other'};
const installLabels={
  click:'Install button selected',guide:'Instructions opened',prompt:'Prompt requested',
  accepted:'Prompt accepted',dismissed:'Prompt dismissed',confirmed:'Install confirmed by browser',
  standalone:'Opened as installed app',hidden:'Install suggestion hidden'
};
const store=()=>window.TripStore;
const esc=s=>String(s??'').replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'}[c]));
const number=n=>(n||0).toLocaleString();
const pct=(a,b)=>b?Math.round(100*a/b)+'%':'—';
const date=day=>new Date(day+'T00:00Z').toLocaleDateString(undefined,{month:'short',day:'numeric',timeZone:'UTC'});
const op=(v,text,current)=>'<option value="'+esc(v)+'"'+(String(v)===String(current)?' selected':'')+'>'+esc(text)+'</option>';
const fresh=uid=>({uid,online:false,prefs:null,pending:null,seq:0,query:0,screen:'',scope:'home',queue:[],segment:'all',
  filter:'all',days:7,plot:'active',report:null,home:null,panel:null,busy:false,writing:false,error:'',problem:'',paused:false});
let state=fresh('');
const owner=()=>state.online&&state.prefs?.owner===true&&current(state);
const current=s=>s===state&&!!s.uid&&store()?.status()?.user?.uid===s.uid;
const mounted=el=>el&&el.isConnected!==false;
function notify(){if(typeof window.dispatchEvent==='function')window.dispatchEvent(new Event('planner-owner'))}
function reset(){
  const was=state.prefs?.owner===true;
  if(state.timer)clearTimeout(state.timer);
  for(const mount of [state.home,state.panel])if(mount){mount.innerHTML='';mount.hidden=true;mount.onclick=mount.onchange=null}
  state=fresh('');
  if(was)notify();
}
function call(s,event,data={}){
  if(!current(s)||!s.online)return Promise.reject(new Error('Offline'));
  return store().community({action:'analytics.'+event,...data});
}
function assignPrefs(s,p){
  if(typeof p?.owner!=='boolean'||typeof p.enabled!=='boolean'||typeof p.named!=='boolean'||!Number.isSafeInteger(p.revision))
    throw new Error('Unconfirmed usage settings');
  const was=owner();
  s.prefs=p;s.problem='';s.paused=!p.enabled;
  if(!p.enabled)s.queue.length=0;
  if(!owner()){s.report=null;s.query++;s.busy=false}
  if(was!==owner())notify();
}
function preferences(s){
  if(!s.online||s.pending||s.writing||!current(s))return;
  const seq=++s.seq;
  s.problem='';
  s.pending=call(s,'preferences').then(p=>{
    if(!current(s)||seq!==s.seq)return;
    assignPrefs(s,p);
  }).catch(()=>{
    if(!current(s)||seq!==s.seq)return;
    s.problem='Usage settings are unavailable. Reporting is paused.';
    s.queue.length=0;
    const was=owner();s.prefs=null;s.report=null;s.query++;s.busy=false;
    if(was)notify();
  }).finally(()=>{
    if(!current(s)||seq!==s.seq)return;
    s.pending=null;
    renderSettings(s);home(s);
    if(s.prefs?.enabled&&s.queue.length)flush(s);
  });
}
function sync(input={}){
  const uid=input.uid||'';
  if(state.uid!==uid){reset();state=fresh(uid)}
  const s=state;
  if(!current(s))return;
  const last=owner(),wasOnline=s.online;
  s.online=!!input.online;
  if(!s.online){
    s.queue.length=0;s.screen='';s.prefs=null;s.pending=null;s.report=null;s.busy=false;s.seq++;s.query++;s.writing=false;
    if(last)notify();
    home(s);renderSettings(s);return;
  }
  if(input.bundledConference?.id)s.bundled=input.bundledConference;
  const id=input.conferenceId,view=input.view||'home';
  const publicId=input.bundled||s.bundled?.id===id;
  if(input.bundled&&id&&!s.bundled)s.bundled={id,title:input.conferenceTitle};
  s.scope=view==='home'?'home':/^(?:[0-9a-f]{32}){1,2}$/.test(input.communityId||'')?'room:'+input.communityId:
    publicId&&/^[A-Za-z0-9_-]{1,80}$/.test(id||'')?'program:'+id:'personal';
  if(!wasOnline||(!s.prefs&&!s.problem))preferences(s);
  const screen=view+':'+(view==='home'?'':id||'');
  if(s.screen!==screen){
    s.screen=screen;
    if(view==='home'){
      s.query++;s.busy=false;s.report=null;s.error='';
    }
    if(input.autoTrack!==false){
      track('view');
      if(['program','schedule','travel','explore','notes','expenses','people','community','sharing','home'].includes(view))track(view);
    }
  }
}
function enqueue(event,scope){
  const s=state;
  if(!current(s)||!s.online||s.paused||s.writing||s.problem||s.queue.length>=96)return false;
  s.queue.push({scope,event});
  if(!s.timer&&s.prefs?.enabled)s.timer=setTimeout(()=>flush(s),450);
  return true;
}
function track(event){
  if(typeof event==='string'&&Object.hasOwn(labels,event))enqueue(event,state.scope);
}
function install(action,platform){
  if(typeof action!=='string'||!Object.hasOwn(installLabels,action)||
      typeof platform!=='string'||!Object.hasOwn(platforms,platform))return;
  const s=state;
  if(action==='standalone'&&s.openedAsApp)return;
  // Account-wide activity. Do not attach the conference open in Settings.
  if(!enqueue('install_'+action+'_'+platform,'home'))return;
  if(action==='standalone')s.openedAsApp=true;
  // The browser can close this page on installation. Before preferences
  // arrive, use the same in-memory queue and opt-out checks as all actions.
  if(action==='confirmed'&&s.prefs?.enabled)flush(s);
}
function flush(s){
  if(s.timer){clearTimeout(s.timer);s.timer=null}
  if(s.flushing)return s.flushing.then(()=>s.queue.length?flush(s):undefined);
  s.flushing=send(s).finally(()=>{s.flushing=null});
  return s.flushing;
}
async function send(s){
  if(!current(s)||!s.online||!s.prefs?.enabled||s.paused||s.writing)return;
  const queue=s.queue.splice(0),revision=s.prefs.revision;
  while(queue.length&&current(s)&&s.online&&s.prefs?.enabled&&s.prefs.revision===revision&&!s.paused&&!s.writing){
    const scope=queue[0].scope,events=[];
    while(events.length<32&&queue[0]?.scope===scope)events.push(queue.shift().event);
    try{
      const result=await call(s,'record',{scope,events,batch:crypto.randomUUID(),revision});
      if(!current(s)||s.prefs?.revision!==revision)return;
      if(result.refresh){s.paused=true;s.queue.length=0;preferences(s);return}
    }catch{return} // Metrics must never interrupt planning or retry stale edits.
  }
}
const about='<p>Conference Planner is in its early stages. Usage counts help us understand what people find useful and decide whether to release it publicly. Every contribution helps. Legacy users keep free Premium access for life, even if they opt out.</p>';
function renderSettings(s){
  if(!mounted(s.panel)||!current(s))return;
  const panel=s.panel,p=s.prefs;
  panel.hidden=false;panel.classList.add('insightSettings');
  const busy=s.writing?' disabled':'';
  let content=about;
  if(!s.online)content+='<p>Reporting is paused offline. Reconnect to review your settings.</p>';
  else if(s.pending)content+='<p>Checking your settings…</p>';
  else if(!p)content+='<button class="cpb secondary" data-ins="retry">Try again</button>';
  else{
    content+='<label><input type="checkbox" data-ins="enabled"'+(p.enabled?' checked':'')+busy+'> Include my usage in planner analytics</label>'+
     '<p class="fine">'+(p.enabled?'Turn this off to stop future reporting across devices.':'Off for this account. Previous totals remain.')+
     ' Counts include install activity by platform. They exclude trip details, notes, files and messages.</p>';
    if(!p.owner&&p.enabled){
      content+='<details'+(p.named?' open':'')+'><summary>Optional named report · '+(p.named?'On':'Off')+'</summary>'+
        '<p>Share a display name, last report time and counts of views, picks, imports, edits, notes, attachments and exports with the app owner.</p>'+
        (p.named?'<p>Sharing as <strong>'+esc(p.name)+'</strong>.</p><button class="cpb secondary" data-ins="stop"'+busy+'>Stop and delete named report</button>':
        '<label>Display name <input type="text" maxlength="80" data-ins="name" autocomplete="off"'+busy+'></label><button class="cpb secondary" data-ins="nameOn"'+busy+'>Share a named report</button>')+'</details>';
    }
    if(p.named)content+='<p class="fine">Turning analytics off also deletes your named report.</p>';
  }
  panel.innerHTML='<h3>Usage analytics</h3>'+content+'<p role="status" class="fine">'+esc(s.problem||(s.writing?'Saving…':s.notice||''))+'</p>';
}
async function setPreference(s,enabled,named,name){
  if(!current(s)||!s.prefs||s.writing||!s.online||s.pending)return;
  if(named&&!name.trim()){s.panel.querySelector('[role=status]').textContent='Enter a display name to share a named report.';return}
  const seq=++s.seq;
  s.writing=true;s.notice='';s.paused=true;s.queue.length=0;s.problem='';
  renderSettings(s);
  try{
    const p=await call(s,'set',{enabled,named,name:named?name.trim():'',revision:s.prefs.revision});
    if(!current(s)||seq!==s.seq)return;
    if(p?.enabled!==enabled||p.named!==named||p.revision!==s.prefs.revision+1)throw new Error('Check the current settings');
    assignPrefs(s,p);s.writing=false;s.notice='Saved for this account.';
    renderSettings(s);home(s);
  }catch{
    if(!current(s)||seq!==s.seq)return;
    s.writing=false;s.notice='Could not confirm the change. Check the current setting and retry.';
    preferences(s);
  }
}
function settings(panel){
  const s=state;
  if(!panel||!current(s))return;
  s.panel=panel;s.notice='';
  panel.onchange=e=>{
    if(e.target.dataset.ins!=='enabled'||!current(s)||!s.prefs)return;
    const enabled=e.target.checked;
    setPreference(s,enabled,enabled&&s.prefs.named,s.prefs.name);
  };
  panel.onclick=e=>{
    if(!current(s))return;
    const cmd=e.target.closest('button')?.dataset.ins;
    if(cmd==='retry')preferences(s);
    if(cmd==='stop')setPreference(s,true,false,'');
    if(cmd==='nameOn')setPreference(s,true,true,panel.querySelector('[data-ins=name]').value);
  };
  preferences(s);renderSettings(s);
}
function scopeLabel(s,key){
  if(key==='all')return 'All activity';
  if(key==='home')return 'Home';
  if(key==='personal')return 'Private conferences';
  if(key==='program:'+s.bundled?.id)return s.bundled.title;
  return s.report?.roomNames?.[key]||'Conference · '+key.slice(-6);
}
function series(r,metric){
  const maximum=Math.max(1,...r.daily.map(d=>d[metric]||0));
  const detail=r.daily.length<=14;
  const columns=r.daily.map(d=>{
    const value=d[metric]||0,title=date(d.date)+' · '+number(value);
    return '<span class="insBar" title="'+esc(title)+'"><span class="insVal">'+(detail?number(value):'')+'</span><i style="height:'+(value/maximum*76)+'%"></i></span>';
  }).join('');
  return '<div class="insBars'+(detail?'':' insDense')+'" aria-hidden="true">'+columns+'</div><div class="insLine insDates"><span>'+date(r.daily[0].date)+'</span><span>'+date(r.daily.at(-1).date)+'</span></div>';
}
function featureBars(r){
  const items=Object.keys(r.reach).filter(f=>labels[f]&&!['view','home','syncFast','syncMedium','syncSlow'].includes(f))
    .sort((a,b)=>r.reach[b]-r.reach[a]||r.counts[b]-r.counts[a]).slice(0,5);
  return items.map(f=>'<div class="insUse"><span>'+esc(labels[f])+'</span><div><i style="width:'+pct(r.reach[f],r.users)+'"></i></div><b>'+number(r.reach[f])+'</b></div>').join('')||
    '<p class="insFine">No feature activity recorded yet.</p>';
}
function detailTable(title,head,rows,note){
  return '<details><summary>'+esc(title)+'</summary>'+(note?'<p class="insFine">'+esc(note)+'</p>':'')+
   '<div class="insTable"><table><thead><tr>'+head.map(c=>'<th scope="col">'+esc(c)+'</th>').join('')+
   '</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map((c,i)=>i?'<td>'+esc(c)+'</td>':'<th scope="row">'+esc(c)+'</th>').join('')+'</tr>').join('')+'</tbody></table></div></details>';
}
function installStats(r){
  const groups=r.installs||{},all=groups.all||{};
  const opened=all.standalone?.accounts||0;
  const actions=Object.entries(installLabels).map(([k,label])=>[
    label,number(all[k]?.events),number(all[k]?.accounts),pct(all[k]?.accounts||0,r.users)
  ]);
  const platformRows=Object.entries(platforms).map(([k,label])=>[label,
    ...['click','guide','prompt','confirmed','standalone'].map(key=>number(groups[k]?.[key]?.accounts))
  ]);
  return '<section class="insInstall"><h3>App installation</h3>'+
    '<div class="insCounts"><div><span>Install button clicks</span><b>'+number(all.click?.events)+'</b></div>'+
    '<div><span>Instructions opened</span><b>'+number(all.guide?.events)+'</b></div>'+
    '<div><span>Confirmed installs</span><b>'+number(all.confirmed?.events)+'</b></div>'+
    '<div><span>Installed app users</span><b>'+number(opened)+'</b></div></div>'+
    (r.users?'<div class="insUse"><span>Installed app use among active accounts</span><div><i style="width:'+pct(opened,r.users)+'"></i></div><b>'+pct(opened,r.users)+'</b></div>':'')+
    '<p class="insFine">Each account that opens the installed planner counts once, even across devices. Only browser confirmations count as installs. Manual installs, including those in Safari, may go unreported.</p>'+
    detailTable('Installation activity',['Action','Events','Accounts','Reach'],actions)+
    detailTable('Accounts by platform',['Platform','Clicked','Opened guide','Requested prompt','Confirmed','Opened as app'],platformRows,
      'Each account counts once per action on each platform. One person may appear on multiple platforms.')+
    '</section>';
}
function drawStats(s){
  const r=s.report,c=r.counts;
  const appWide=s.filter==='all'||s.filter==='home';
  const plot=appWide||s.plot==='views'?s.plot:'active';
  const dailyHeaders=['Date (UTC)','Active accounts','Page views'];
  if(appWide)dailyHeaders.push('Confirmed installs','Accounts opening as app');
  const top=[['Active accounts',number(r.users)],['Active on 2+ days',number(r.repeat)],['Page views',number(c.view)],['Contributors',number(r.reach.contribute)]];
  const totals=top.map(([label,value])=>'<div><span>'+label+'</span><b>'+value+'</b></div>').join('');
  const events=Object.keys(c).filter(f=>labels[f]).sort((a,b)=>c[b]-c[a]);
  const features=events.map(f=>[labels[f],number(c[f]),number(r.reach[f]),pct(r.reach[f],r.users)]);
  const named=r.named?.length?'<p class="insFine">Named reports are optional and span all dates and conferences.</p>'+
   detailTable('Named reports · '+r.named.length+(r.nextNamed?'+':''),['Name','Last report','Views','Picks','Imports','Edits','Notes','Files','Exports'],
      r.named.map(person=>[person.name,new Date(person.updated).toLocaleString(),...legacy.map(key=>number(person.counts[key]))]))+
    (r.nextNamed?'<button type="button" class="cpb text" data-ins="more-names">Load more named reports</button>':''):'';
  return '<div class="insCounts">'+totals+'</div>'+
    (!r.users?'<p class="insEmpty">No recorded activity for this selection. Try another filter or refresh after using the planner.</p>':
    '<div class="insPanels"><section><div class="insLine"><h3>Daily activity</h3><select aria-label="Trend measure" data-ins="plot">'+
      op('active','Accounts',plot)+op('views','Views',plot)+
      (appWide?op('confirmed','Confirmed installs',plot)+op('standalone','Installed app users',plot):'')+
      '</select></div>'+series(r,plot)+'</section>'+
      '<section><h3>Accounts by feature</h3>'+featureBars(r)+'</section></div>'+
    '<p class="insFine">'+number(r.first)+' first seen · '+pct(r.repeat,r.users)+' active on two or more days · '+number(c.ai)+' AI requests · '+number(c.aiError)+' AI errors · '+number(c.syncError)+' sync issues</p>'+
    detailTable('Feature breakdown',['Feature','Actions','Accounts','Reach'],features)+
    detailTable('Daily counts',dailyHeaders,[...r.daily].reverse().map(d=>[d.date,number(d.active),number(d.views),
      ...(appWide?[number(d.confirmed),number(d.standalone)]:[])])))+
    (appWide?installStats(r):'')+
    '<p class="insFine">UTC days including today. Analytics count online actions from launch of reporting. Private conferences are grouped together. Opt-outs and missed connections can reduce totals.</p>'+named;
}
function dashboard(s){
  const keys=[...new Set(['all','home','personal',...(s.bundled?.id?['program:'+s.bundled.id]:[]),...(s.report?.scopes||[]),s.filter])];
  return '<div class="insLine"><h2>Analytics</h2><span class="insPrivate">Only you</span>'+
   '<button type="button" class="cpb text" data-ins="refresh"'+(s.busy?' disabled':'')+'>Refresh</button></div>'+
   '<div class="insFilters"><select data-ins="segment" aria-label="Whose activity">'+
       op('all','Everyone including me',s.segment)+op('others','Exclude my activity',s.segment)+op('mine','My activity only',s.segment)+'</select>'+
     '<select data-ins="filter" aria-label="Conference filter">'+keys.map(key=>op(key,scopeLabel(s,key),s.filter)).join('')+'</select>'+
     '<select data-ins="days" aria-label="Date range">'+[7,14,30,90].map(d=>op(d,'Last '+d+' days',s.days)).join('')+'</select></div>'+
   (s.error?'<p class="insEmpty" role="alert">'+esc(s.error)+'</p>':s.busy||!s.report?'<p class="insFine" role="status">Updating counts…</p>':drawStats(s));
}
function home(s){
  if(!mounted(s.home)||s!==state)return;
  const panel=s.home;
  panel.hidden=!current(s)||!owner();
  if(panel.hidden){panel.innerHTML='';return}
  panel.classList.add('insightsHome');
  if(!s.report&&!s.busy&&!s.error){requestReport(s);return}
  panel.innerHTML=dashboard(s);
}
async function requestReport(s,restore){
  if(!current(s)||!owner())return;
  const id=++s.query;
  s.busy=true;s.error='';home(s);
  if(restore)s.home.querySelector('[data-ins="'+restore+'"]')?.focus({preventScroll:true});
  try{
    await flush(s);
    if(!current(s)||id!==s.query||!owner())return;
    const data=await call(s,'report',{scope:s.filter,days:s.days,segment:s.segment});
    if(!current(s)||id!==s.query||!owner())return;
    s.report=data;
  }catch(err){
    if(!current(s)||id!==s.query)return;
    s.report=null;
    if((err.code||'').includes('permission-denied')){
      s.prefs=null;notify();
    }
    s.error=(err.code||'').includes('resource-exhausted')?'Choose a shorter date range.':'Could not load analytics. Try refreshing.';
  }
  if(!current(s)||id!==s.query)return;
  const focus=mounted(s.home)&&s.home.contains(document.activeElement)?document.activeElement.dataset.ins:null;
  s.busy=false;home(s);
  if(focus&&mounted(s.home))s.home.querySelector('[data-ins="'+focus+'"]')?.focus({preventScroll:true});
}
function renderHome(panel){
  const s=state;
  if(!panel)return;
  panel.hidden=true;s.home=panel;
  panel.onchange=e=>{
    const k=e.target.dataset.ins;
    if(!current(s)||!owner()||!['plot','days','filter','segment'].includes(k))return;
    s[k]=k==='days'?Number(e.target.value):e.target.value;
    if(k==='plot'){home(s);s.home.querySelector('[data-ins="plot"]')?.focus({preventScroll:true});return}
    requestReport(s,k);
  };
  panel.onclick=async e=>{
    const b=e.target.closest('button');
    if(!b||!current(s)||!owner())return;
    if(b.dataset.ins==='refresh')return requestReport(s);
    if(b.dataset.ins!=='more-names'||b.disabled||!s.report?.nextNamed)return;
    const report=s.report,query=s.query;
    b.disabled=true;b.textContent='Loading…';
    try{
      const next=await call(s,'named',{cursor:report.nextNamed});
      if(!current(s)||!owner()||query!==s.query||report!==s.report)return;
      report.named.push(...next.named);report.nextNamed=next.nextNamed;
      home(s);
      const tables=panel.querySelectorAll?.('details');
      if(tables?.length)tables[tables.length-1].open=true;
    }catch{
      if(current(s)&&query===s.query&&mounted(b)){b.disabled=false;b.textContent='Try loading more reports again'}
    }
  };
  home(s);
}
window.TripInsights=Object.freeze({sync,track,install,renderHome,settings,reset,isOwner:owner});
})();

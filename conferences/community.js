(() => {
'use strict';
const C=window.TripCore, S=window.TripStore, h=C.esc;
const views={people:'People',sharing:'My sharing',groups:'Groups',notes:'Session notes',recaps:'Recaps'};
const map=(xs,f)=>(xs||[]).map(f).join('');
const button=(key,title,id='',style='secondary')=>'<button type="button" class="cpb '+style+'" data-act="'+key+'" data-key="'+h(id)+'">'+h(title)+'</button>';
const option=(value,title,current)=>'<option value="'+h(value)+'"'+(value===current?' selected':'')+'>'+h(title)+'</option>';
const field=(label,html)=>'<label class="field">'+h(label)+html+'</label>';
const check=(key,label,checked=false,value='')=>'<label class="cmCheck"><input type="checkbox" data-check="'+key+'" value="'+h(value)+'"'+(checked?' checked':'')+'><span>'+h(label)+'</span></label>';
const hint=t=>'<p class="small">'+h(t)+'</p>';
const pill=t=>'<span class="cmPill">'+h(t)+'</span>';
const card=(title,body)=>'<section class="cmCard">'+(title?'<h3>'+h(title)+'</h3>':'')+body+'</section>';
const details=(title,body,open=false)=>'<details class="cmCard"'+(open?' open':'')+'><summary>'+h(title)+'</summary>'+body+'</details>';
const row=body=>'<div class="row">'+body+'</div>';
const normal=s=>s.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();
function when(e){
 const stop=e.end?(e.end.slice(0,10)===e.start.slice(0,10)?'':C.dateLabel(e.end)+' ')+C.clock(e.end)+' '+C.tz(e.end,e.endZone||e.zone):'';
 return C.dateLabel(e.start)+' · '+C.clock(e.start)+' '+C.tz(e.start,e.zone)+(stop?' – '+stop:'');
}
function plan(e){
 return '<div class="cmPlan"><b>'+h(e.title)+'</b>'+hint(when(e)+(e.location?' · '+e.location:''))+'</div>';
}
async function sessionKey(e){
 if(e.legacy!=null && /^[a-z0-9_-]{1,128}$/i.test(e.id))return e.id;
 const bytes=new TextEncoder().encode(normal(e.title)+'|'+C.start(e));
 const sum=await crypto.subtle.digest('SHA-256',bytes);
 return 'session-'+Array.from(new Uint8Array(sum),x=>x.toString(16).padStart(2,'0')).join('');
}
function localTime(e,zone){
 if(e.zone===zone)return e.start;
 const fmt=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hourCycle:'h23',hour:'2-digit',minute:'2-digit'});
 const p=Object.fromEntries(fmt.formatToParts(C.start(e)).map(t=>[t.type,t.value]));
 return p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute;
}
// Explicit allowlist. Travel entries never inherit vendor, address, flight number or free text.
function agenda(plans,links){
 return plans.flatMap(e=>{
   if(e.kind==='hotel'||e.kind==='flight'){
     const flight=e.kind==='flight';
     const pair=[{id:e.id+'-start',kind:flight?'flight':'checkin',title:flight?'Flight departure':'Hotel check-in',start:e.start,zone:e.zone}];
     if(e.end)pair.push({id:e.id+'-end',kind:flight?'flight':'checkout',title:flight?'Flight arrival':'Hotel checkout',start:e.end,zone:e.endZone||e.zone});
     return pair;
   }
   const s=links.get(e.id);
   if((e.kind==='session'&&!s)||!['session','activity','other'].includes(e.kind))return [];
   return [{id:e.id,kind:s?'session':'activity',title:s?s.title:e.title.slice(0,180),start:e.start,zone:e.zone,
     ...(e.end?{end:e.end,endZone:e.endZone||e.zone}:{}),location:(e.location||'').slice(0,180),...(s?{sessionId:s.id}:{})}];
 });
}
function compare(shares,local,plans){
 const result={session:0,activity:0,conflicts:0,open:0,overlap:0,items:[]};
 for(const p of shares){
   const common=local.some(x=>x.kind===p.kind && (p.kind==='session'?x.sessionId===p.sessionId:p.kind==='activity'&&normal(x.title)===normal(p.title)&&C.start(x)===C.start(p)));
   const clash=!common && plans.some(x=>C.conflict(x,p));
   if(common)result[p.kind]++;
   if(common||clash)result.overlap++;
   if(clash)result.conflicts++;
   const addable=p.kind==='session'||p.kind==='activity';
   if(!common&&!clash&&addable)result.open++;
   result.items.push({p,common,clash,addable});
 }
 return result;
}
function visibleTo(share,id,groups){
 return share.audience==='all'||!!id&&(share.people.includes(id)||groups.some(g=>share.groups.includes(g.id)&&g.members.includes(id)));
}
function canEmbed(url){return /^data:image\/jpeg;base64,[a-z0-9+/]+=*$/i.test(url||'')}
async function prepareImage(file){
 if(!file||file.size>20000000||!/^image\/(jpeg|png|webp|gif|avif)$/i.test(file.type))throw Error('Select a JPEG, PNG, WebP, GIF or AVIF image under 20 MB.');
 const bitmap=await createImageBitmap(file);
 try{
   const canvas=document.createElement('canvas'),g=canvas.getContext('2d');
   for(let max=1600;max>=480;max-=160){
     const scale=Math.min(1,max/Math.max(bitmap.width,bitmap.height));
     canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
     g.fillStyle='white';g.fillRect(0,0,canvas.width,canvas.height);g.drawImage(bitmap,0,0,canvas.width,canvas.height);
     const encoded=canvas.toDataURL('image/jpeg',.82);
     if(canEmbed(encoded)&&encoded.length<=400000)return encoded;
   }
   throw Error('Try a smaller image.');
 }finally{bitmap.close()}
}
let current;
function reset(){
 current?.close();current=null;
}
function mount(el,ctx){
 const key=ctx.uid+'|'+ctx.conf.id;
 let view=ctx.subview||(current?.key===key?current.view:'people');
 if(!Object.hasOwn(views,view))view='people';
 reset();
 let alive=true,status,me,room,people=[],local=[],links=new Map(),observer,busy=false,request=0,editGroup='',target='',selectedSession='',pendingSession=ctx.sessionId,author='',day='',pageActions={},changes={};
 const $=s=>el.querySelector(s), all=s=>[...el.querySelectorAll(s)];
 const checked=name=>!!$('[data-check="'+name+'"]')?.checked;
 const picks=name=>all('[data-check="'+name+'"]:checked').map(e=>e.value);
 const track=event=>ctx.track?.(event);
 const api=(action,data={})=>{
   if(!alive)throw Error('This conference is closed.');
   return S.community({action,conferenceId:ctx.conf.id,...(me&&action!=='status'?{roomId:room.id,memberId:me.id}:{}),...data});
 };
 const close=()=>{alive=false;observer?.disconnect();el.onclick=null;el.onchange=null;el.oninput=null};
 current={key,close,get view(){return view}};
 function notify(message){
   if(!alive)return;
   const box=$('[data-message]');
   if(box){box.textContent=message;box.hidden=false}
   ctx.toast?.(message);
 }
 async function run(job){
   if(!alive||busy)return;
   busy=true;el.setAttribute('aria-busy','true');
   const box=$('[data-message]');if(box)box.hidden=true;
   try{await job()}
   catch(e){
     if(alive)notify(e.message||'Unable to connect. Try again.');
   }finally{busy=false;if(alive)el.removeAttribute('aria-busy')}
 }
 el.onclick=e=>{
   const b=e.target.closest('button[data-act]');if(!b||!el.contains(b))return;
   e.preventDefault();const act=b.dataset.act,id=b.dataset.key;
   run(async()=>{
     if(act==='view'){target='';author='';editGroup='';return show(id)}
     if(act==='retry'){target='';return load()}
     await pageActions[act]?.(id,b);
   });
 };
 el.onchange=e=>{
   const n=e.target,change=changes[n.dataset.check||n.dataset.input];
   if(change)run(()=>change(n));
 };
 el.oninput=e=>{if(e.target.dataset.input==='search')changes.search?.(e.target);if(e.target.dataset.text!==undefined)changes.note?.()};
 function frame(body){
   if(!alive)return;
   observer?.disconnect();
   el.innerHTML='<div class="cm">'+(me?'<div class="cmNav" aria-label="Conference community">'+map(Object.keys(views),v=>button('view',views[v],v,v===view?'primary':'text').replace('data-key=',(v===view?'aria-current="page" ':'')+'data-key='))+'</div>':'')+
     '<div class="cmMsg" data-message hidden role="alert"></div>'+body+'</div>';
 }
 function setStatus(data){
   status=data;me=data.me;room=data.room;
   if(alive)ctx.setCommunityId?.(room?.id||'');
 }
 async function load(){
   frame(card('Conference community',hint('Checking membership…')+button('retry','Refresh')));
   const data=await api('status');if(!alive)return;
   setStatus(data);
   await show(view);
 }
 async function save(action,data,message,event){
   const res=await api(action,{...data,...(me?{version:me.version}:{})});
   if(!alive)return;
   setStatus(res);
   if(event)track(event);
   ctx.toast?.(message);editGroup='';target='';
   await show(view);
 }
 async function identify(){
   const sessions=ctx.items.filter(e=>e.kind==='session');
   const matches=await Promise.all(sessions.map(async e=>[e,await sessionKey(e)]));
   const db=new Map(room.sessions.map(s=>[s.id,s]));
   links=new Map();
   for(const [e,id] of matches)links.set(e.id,db.get(id)||{id,title:e.title.slice(0,320),start:localTime(e,room.zone)});
   if(pendingSession){selectedSession=links.get(pendingSession)?.id||'';pendingSession=''}
   local=agenda(ctx.plans,links);
 }
 async function show(next){
   if(!alive)return;
   const n=++request;
   pageActions={};changes={};view=next;
   if(!me){target='';editGroup='';author='';return join()}
   frame(hint('Loading '+views[view].toLowerCase()+'…')+button('retry','Refresh'));
   await identify();
   if(['people','groups','sharing'].includes(view)){
     let offset=0;people=[];
     do{
       const data=await api('people',{offset});people.push(...data.people);offset=data.nextOffset;
     }while(offset&&alive);
   }
   if(alive&&n===request)await ({people:directory,sharing,groups,notes,recaps})[view]();
 }
 function onProgram(start){
   const day=start.slice(0,10);
   return day>=ctx.conf.start&&day<=ctx.conf.end;
 }
 function programSessions(){
   return ctx.items.filter(e=>e.kind==='session'&&onProgram(localTime(e,ctx.conf.zone)));
 }
 function programReview(){
   const sessions=programSessions();
   return details('Publish the program for recaps',hint('Only session titles, identifiers and times within the conference dates are included. Review this list before publishing.')+
     details('Review '+sessions.length+' sessions',map(sessions,s=>hint(s.title+' · '+when(s))))+
     check('public','I reviewed this program and have permission to publish these session details.')+
     (me?button('sync','Publish program'):''));
 }
 async function programPayload(){
   if(!checked('public'))return [];
   const list=await Promise.all(programSessions().map(async e=>({id:await sessionKey(e),title:e.title.slice(0,320),start:localTime(e,ctx.conf.zone)})));
   return [...new Map(list.map(s=>[s.id,s])).values()];
 }
 const openWarning='Anyone with a matching conference can join People. Attendance is not checked.';
 function join(){
   frame(card('Meet people at '+ctx.conf.title,hint('Find people, compare plans and read shared session notes. '+openWarning)+
     hint('Joining lists your name in People for this conference. Your itinerary, travel, private notes and photos stay private until you choose what to share. Hide your profile or leave People at any time.')+
     hint('Matches use the conference title, dates and time zone. Check these details before joining.')+
     pill(ctx.conf.start+' – '+ctx.conf.end+' · '+ctx.conf.zone)+
     (status.isOwner?programReview():'')+
     row(button('join','Join People','','primary')+button('retry','Refresh'))));
   pageActions.join=async()=>{
     const {title,start,end,zone}=ctx.conf;
     await save('join',{title,start,end,zone,sessions:await programPayload(),profile:{visible:true,affiliation:'',interests:''}},'You joined People. Your plans are private.','people');
   };
 }
 function requests(){
   const inbox=me.requests||[],blocked=me.blocked||[];
   if(!inbox.length&&!blocked.length)return '';
   return card('Sharing requests',hint('A request only asks to see plans. You decide which entries to share. Nothing is shared until you save.')+
     map(inbox,r=>'<div class="cmLine"><b>'+h(r.name)+'</b>'+row(button('respond','Choose what to share',r.id,'primary')+button('respondGroup','Add to a group',r.id)+button('decline','Decline',r.id,'text')+button('block','Block requests',r.id,'text danger'))+'</div>')+
     (blocked.length?details('Blocked requests',map(blocked,id=>button('unblock','Unblock '+(people.find(p=>p.id===id)?.name||'member '+id.slice(-5)),id))):''));
 }
 function directory(){
   const p=me.profile;
   const users=people.map(person=>({...person,match:compare(person.shares,local,ctx.plans)})).sort((a,b)=>(b.match.session+b.match.activity)-(a.match.session+a.match.activity)||a.name.localeCompare(b.name));
   const filters=[['saved','My people'],['session','Common sessions'],['activity','Common activities'],['overlap','Time overlaps'],['open','Open in my schedule'],['conflicts','Conflicts'],['notes','Shared notes']];
   const profile=details('My profile · '+(p.visible?'Discoverable':'Hidden'),hint('Others in People can find you by name when your profile is visible. If hidden, your name still appears on anything you share.')+
     check('visible','List '+me.name+' in People',p.visible)+
     field('Affiliation','<input data-affiliation maxlength="100" value="'+h(p.affiliation)+'">')+
     field('Research interests','<input data-interests maxlength="180" value="'+h(p.interests)+'">')+button('profile','Save profile','','primary'));
   frame(profile+requests()+card('Find attendees',row(button('retry','Refresh People and requests','','text'))+hint(openWarning+' Compare your itinerary privately with plans other attendees shared with you. All selected filters must match.')+
     field('Search people','<input type="search" data-input="search" placeholder="Name, affiliation or interest">')+
     '<div class="cmFilters">'+map(filters,([id,t])=>check('filter',t,false,id))+'</div><span class="small" data-count aria-live="polite"></span>')+
     '<div data-directory></div>'+(status.isOwner?host():'')+details('Membership',hint('Leaving removes your shared material, groups and profile. Your private itinerary stays on your account.')+button('leave','Leave People','','text danger')));
   function render(){
     const query=normal($('[data-input="search"]').value),filters=picks('filter');
     const matches=users.filter(u=>normal([u.name,u.affiliation,u.interests].join(' ')).includes(query)&&filters.every(k=>k==='saved'?me.people.includes(u.id):k==='notes'?u.postCount:u.match[k]));
     $('[data-count]').textContent=matches.length+' of '+users.length+' visible attendees';
     $('[data-directory]').innerHTML=map(matches,u=>{
       const m=u.match,saved=me.people.includes(u.id);
       const count=(n,s,p)=>n+' '+(n===1?s:p);
       const tags=[count(m.session,'common session','common sessions'),count(m.activity,'common activity','common activities'),count(m.open,'open event','open events'),count(m.conflicts,'conflict','conflicts'),count(u.postCount,'shared note','shared notes')];
       return '<article class="cmCard"><div class="cmHead"><div><h3>'+h(u.name)+'</h3>'+hint([u.affiliation,u.interests].filter(Boolean).join(' · '))+'</div>'+button('person',saved?'Remove from my people':'+ Add to my people',u.id,saved?'text':'secondary')+'</div>'+
         row(map(tags,t=>pill(t)))+
         (!room.agendaExpired?row(button('direct','Share with '+u.name,u.id)+button('toGroup','Add to group',u.id,'text')+
           ((me.sent||[]).includes(u.id)?pill('Request sent'):p.visible&&u.visible!==false?button('ask','Request to share',u.id,'text'):'')):'')+
         (m.items.length?details('View shared plans',map(m.items,({p,common,clash,addable},i)=>'<div class="cmLine">'+plan(p)+row((common?pill('In common'):clash?pill('Schedule conflict'):'')+(addable&&!common?button('add','Add to itinerary',u.id+'|'+i,'text'):''))+'</div>')):hint('No plans shared with you.'))+
         (u.postCount?button('byAuthor','Read session notes',u.id,'text'):'')+'</article>';
     })||card('',hint(users.length?'No one matches these filters.':'No one else is visible yet. Enable your profile to help other attendees find you.'));
   }
   render();changes.search=changes.filter=render;
   pageActions.ask=id=>{
     if(confirm('Ask this person to share plans with you? They will see your name and can decline. Your own plans stay private.'))return save('requestShare',{id},'Request sent.','connect');
   };
   for(const response of ['decline','block'])pageActions[response]=id=>save('respondRequest',{id,response},response==='block'?'Requests blocked.':'Request declined.');
   pageActions.unblock=id=>save('unblock',{id},'Requests unblocked.');
   async function startSharing(id,next,accept){
     if(accept){
       const res=await api('respondRequest',{id,response:'accept',version:me.version});
       if(!alive)return;
       setStatus(res);
     }
     target=id;editGroup='';
     await show(next);
   }
   pageActions.direct=id=>startSharing(id,'sharing',false);
   pageActions.respond=id=>startSharing(id,'sharing',true);
   pageActions.toGroup=id=>startSharing(id,'groups',false);
   pageActions.respondGroup=id=>startSharing(id,'groups',true);
   pageActions.person=id=>{
     const add=!me.people.includes(id);
     return save('savePeople',{people:add?[...me.people,id]:me.people.filter(x=>x!==id)},add?'Added to my people.':'Removed from my people. Sharing permissions are unchanged.',add?'savePerson':'');
   };
   pageActions.profile=()=>save('saveProfile',{profile:{visible:checked('visible'),affiliation:$('[data-affiliation]').value.trim(),interests:$('[data-interests]').value.trim()}},'Profile updated.');
   pageActions.byAuthor=id=>{author=id;selectedSession='';return show('notes')};
   pageActions.leave=()=>{if(confirm('Remove your membership and all your contributions to this community?'))return save('leave',{},'You left this community.')};
   pageActions.add=key=>{
     const [id,index]=key.split('|'),{p}=users.find(u=>u.id===id).match.items[index];
     const localId=[...links].find(([,s])=>s.id===p.sessionId)?.[0];
     return ctx.addPlan({id:localId,kind:p.kind,title:p.title,start:p.start,end:p.end||'',zone:p.zone,endZone:p.endZone||p.zone,location:p.location||''});
   };
 }
 function host(){
   pageActions.sync=async()=>{
     const sessions=await programPayload();
     if(!sessions.length)throw Error('Review the program and confirm permission first.');
     return save('syncProgram',{sessions},'Conference program published.');
   };
   pageActions.members=async()=>{
     const {members}=await api('members');if(!alive)return;
     $('[data-members]').innerHTML=map(members,m=>'<div class="cmHead"><b>'+h(m.name)+'</b>'+(m.id!==me.id?button('remove','Remove',m.id,'text danger'):pill('You'))+'</div>');
   };
   pageActions.remove=id=>{if(confirm('Remove this person’s contributions and prevent them from rejoining People at this conference?'))return save('removeMember',{id},'Membership revoked.')};
   pageActions.review=async()=>{
     const {reports}=await api('reports');if(!alive)return;
     $('[data-reports]').innerHTML=map(reports,r=>card(r.sessionTitle,hint(r.name+' · '+r.reason)+'<p class="cmText">'+h(r.text)+'</p>'+(r.image?button('image','View image',r.id):'')+row(button('restore','Restore',r.id)+button('delete','Delete',r.id,'text danger'))))||hint('No pending reports.');
   };
   pageActions.restore=id=>{if(confirm('Restore this contribution for everyone in People?'))return save('restorePost',{id},'Contribution restored.')};
   postControls();
   return details('Manage People and reports',(!room.sessions.length?programReview():'')+row(button('members','Manage members','','text')+button('review','Review reports','','text'))+'<div data-members></div><div data-reports></div>');
 }
 function recipientList(key,list,selected){
   const unavailable=selected.filter(id=>!list.some(p=>p.id===id));
   return '<div class="cmChoices">'+map(list,p=>check(key,p.name,selected.includes(p.id),p.id))+map(unavailable,id=>check(key,'Hidden attendee · '+id.slice(-5),true,id))+'</div>';
 }
 function groups(){
   const group=me.groups.find(g=>g.id===editGroup)||{name:'',members:[]};
   const person=people.find(p=>p.id===target);
   if(target&&!person)return frame(card('Person unavailable',hint('This person no longer appears in People.')+button('view','Return to People','people')));
   const selected=person?[...new Set([...group.members,target])]:group.members;
   const affected=g=>me.shares.filter(s=>s.groups.includes(g.id));
   frame((person?card('Add '+person.name+' to a group',hint('Edit an existing group or create one below. Review the previously shared entries before saving.')):'')+card('My groups',hint('A private list for this conference. Adding someone gives them immediate access to everything already shared with that group. Removal ends group access, though another group or direct share may still apply.')+
     map(me.groups,g=>'<div class="cmHead cmLine"><div><b>'+h(g.name)+'</b>'+hint(g.members.length+' members · '+affected(g).length+' shared entries')+'</div>'+row(button('edit','Edit',g.id)+button('discard','Delete',g.id,'text danger'))+'</div>'))+
     card(group.id?'Edit '+group.name:'Create a group',field('Group name','<input data-name maxlength="48" placeholder="Lab colleagues" value="'+h(group.name)+'">')+
       (people.length||group.members.length?recipientList('member',people,selected):hint('Add people once another attendee makes their profile or plans visible to you.'))+
       (affected(group).length?details('Previously shared with this group',map(affected(group),plan)):'')+
       row(button('group',group.id?'Save group':'Create group','','primary')+(group.id?button('edit','Cancel') :''))));
   pageActions.edit=id=>{editGroup=id;groups();$('[data-name]').focus()};
   pageActions.discard=id=>{
     if(confirm('Delete this group and revoke access through it?'))return save('saveGroups',{groups:me.groups.filter(g=>g.id!==id)},'Group deleted.');
   };
   pageActions.group=()=>{
     const name=$('[data-name]').value.trim(),members=picks('member');
     if(!name)throw Error('Name this group first.');
     if(me.groups.some(g=>g.id!==group.id&&normal(g.name)===normal(name)))throw Error('Use a different group name.');
     const added=people.filter(p=>members.includes(p.id)&&!group.members.includes(p.id));
     const count=affected(group).length;
     if(added.length&&count&&!room.agendaExpired&&!confirm('Give '+added.map(p=>p.name).join(', ')+' immediate access to '+count+(count===1?' entry':' entries')+' previously shared with '+name+'?'))return;
     const groups=me.groups.filter(g=>g.id!==group.id).concat({id:group.id||C.uid(),name,members});
     return save('saveGroups',{groups},'Group saved.',group.id?'':'group');
   };
 }
 function sharing(){
   const direct=people.find(p=>p.id===target);
   if(target&&!direct)return frame(card('Person unavailable',hint('This person no longer appears in People.')+button('view','Return to People','people')));
   const originals=new Map(me.shares.map(s=>[s.id,s]));
   const entries=new Map(local.map(x=>[x.id,x]));
   const draft=new Map(me.shares.filter(s=>!direct||s.people.includes(target)).map(s=>[s.id,{...s}]));
   const inherited=s=>s.audience==='all'||me.groups.some(g=>s.groups.includes(g.id)&&g.members.includes(target));
   function finalShares(){
     if(!direct)return [...draft.values()];
     const result=new Map(originals);
     for(const [id,s] of result){
       if(draft.has(id)||!s.people.includes(target))continue;
       const people=s.people.filter(p=>p!==target);
       if(!people.length&&!s.groups.length)result.delete(id);
       else result.set(id,{...s,people});
     }
     for(const [id,s] of draft)result.set(id,s);
     return [...result.values()];
   }
   const categories={flight:'Flights',hotel:'Hotel check-in and checkout',activity:'Activities',session:'Conference events',old:'No longer on my itinerary'};
   const categorize=x=>!entries.has(x.id)?'old':['checkin','checkout'].includes(x.kind)?'hotel':x.kind;
   const rows=[...local,...me.shares.filter(s=>!entries.has(s.id))].filter(x=>!direct||originals.get(x.id)?.audience!=='all');
   const members=new Map(people.map(x=>[x.id,x.name]));
   const newGrant=x=>{
     const saved=originals.get(x.id);
     if(direct&&saved)return {...saved,people:[...new Set([...saved.people,target])]};
     return {...x,audience:'selected',people:direct?[target]:[],groups:[]};
   };
   const audience=x=>x.audience==='all'?'Everyone in People':
     [...me.groups.filter(g=>x.groups.includes(g.id)).map(g=>g.name+' (group)'),...x.people.map(id=>members.get(id)||'Hidden attendee')].join(', ')||'Choose an audience';
   const manage=!direct&&me.shares.length?button('clear','Stop all agenda sharing','','text danger'):'';
   pageActions.clear=()=>{if(confirm('Withdraw every shared itinerary entry? Shared notes and your profile are separate.'))return save('unshare',{},'Agenda withdrawn.')};
   if(room.agendaExpired)return frame(card('Agenda sharing has ended',hint('Travel and calendar entries are hidden. Your profile and session notes remain available until you withdraw them.')+manage));
   const open=new Set();
   function render(){
     frame(card(direct?'Share with '+direct.name:'Choose what to share',hint(direct?'Check entries to share directly with '+direct.name+'. Everyone and group shares remain unchanged. Entries already shared with everyone are omitted.':openWarning+' Unchecked entries are private. New plans stay private.')+
       hint('Sharing publishes a copy until the end of the day after the conference, in '+room.zone+'. Review this copy after changing your itinerary.')+
       hint('Flights and hotels show times only. Activities and events include their title and location. Notes and attachments stay separate.')+
       manage)+
       map(Object.entries(categories),([k,label])=>{
         const subset=rows.filter(x=>categorize(x)===k),count=subset.filter(x=>draft.has(x.id)).length;
         if(!subset.length&&k==='old')return '';
         return '<section class="cmCard"><div class="cmHead">'+check('category',label,!!count&&count===subset.length,k)+
           button('expand',count+' / '+subset.length+(open.has(k)?'  ▴':'  ▾'),k,'text').replace('data-key=','aria-label="'+h(label)+' details" aria-expanded="'+open.has(k)+'" data-key=')+'</div>'+
           (open.has(k)?map(subset,e=>{
             const d=draft.get(e.id),x=d||(direct&&originals.get(e.id))||e;
             const changed=d&&entries.has(e.id)&&['title','location','start','end','zone','endZone'].some(key=>(d[key]||'')!==(e[key]||'')&&(key!=='endZone'||e.end));
             return '<div class="cmLine">'+check('entry',x.title,!!d,e.id)+hint(when(x)+(x.location?' · '+x.location:''))+
               (changed&&!direct?button('update','Replace with latest details',e.id,'text'):'')+(d&&!direct?button('audience',audience(d),e.id,'secondary'):'')+(direct&&originals.has(e.id)&&inherited(originals.get(e.id))?pill('Also shared via group'):'')+'</div>';
           })||hint('No matching itinerary entries yet.'):'')+'</section>';
       })+
       card(draft.size+(draft.size===1?' entry selected':' entries selected'),row((direct?'':button('allAudience','Set audience for all selected'))+button('preview','Preview what others see','','primary'))));
     for(const box of all('[data-check="category"]')){
       const part=rows.filter(x=>categorize(x)===box.value);
       box.disabled=!part.length;box.indeterminate=!box.checked&&part.some(x=>draft.has(x.id));
     }
   }
   const toggle=(e,on)=>on?draft.set(e.id,draft.get(e.id)||newGrant(e)):draft.delete(e.id);
   changes.category=n=>{rows.filter(e=>categorize(e)===n.value).forEach(e=>toggle(e,n.checked));open.add(n.value);render()};
   changes.entry=n=>{toggle(rows.find(x=>x.id===n.value),n.checked);render()};
   pageActions.expand=k=>{if(open.has(k))open.delete(k);else open.add(k);render()};
   pageActions.update=id=>{draft.set(id,{...draft.get(id),...entries.get(id),end:entries.get(id).end||'',endZone:entries.get(id).endZone||entries.get(id).zone});render()};
   pageActions.back=render;
   function choose(id){
     if(!draft.size)throw Error('Select one or more entries first.');
     const x=draft.get(id)||{people:[],groups:[],audience:'selected'};
     frame(card(id?x.title:'All '+draft.size+' selected entries',field('Who can see this?','<select data-input="access">'+option('selected','Selected people and groups',x.audience)+option('all','Everyone in People',x.audience)+'</select>')+
       '<div data-selected><h4>My groups</h4>'+recipientList('group',me.groups,x.groups)+(me.groups.length?hint('This includes anyone added to those groups later.'):hint('Create reusable lists under Groups.'))+
       '<h4>People</h4>'+recipientList('recipient',people,x.people)+(!people.length?hint('No discoverable attendees yet.'):'')+'</div>'+row(button('apply','Apply to selection',id,'primary')+button('back','Cancel'))));
     changes.access=n=>{$('[data-selected]').hidden=n.value==='all'};changes.access($('[data-input="access"]'));
   }
   pageActions.audience=choose;pageActions.allAudience=()=>choose('');
   pageActions.apply=id=>{
     const audience=$('[data-input="access"]').value,people=audience==='all'?[]:picks('recipient'),groups=audience==='all'?[]:picks('group');
     if(audience==='selected'&&!people.length&&!groups.length)throw Error('Choose a person or group, or keep this private by unchecking it.');
     for(const [key,x] of draft)if(!id||id===key)draft.set(key,{...x,audience,groups,people});
     render();
   };
   pageActions.preview=()=>{
     const list=finalShares();
     if(direct){
       const shown=list.filter(x=>visibleTo(x,target,me.groups));
       frame(card('What '+direct.name+' will see',hint('This includes any existing access through groups or everyone in People. No other recipients change.')+
         (map(shown,x=>'<div class="cmLine">'+plan(x)+(inherited(x)?pill('Also visible through a group or everyone'):'')+'</div>')||hint('No visible plans.'))+
         (draft.size?check('safe','I reviewed all entries and removed confidential, booking and payment details.'):'')+
         row(button('publish','Save sharing','','primary')+button('back','Back to selection'))));
       return;
     }
     if(list.some(s=>s.audience!=='all'&&!s.groups.length&&!s.people.length))throw Error('Choose an audience for each checked entry or set one for all selected entries.');
     frame(card('Preview what others see',hint('Your name appears as '+me.name+'. Only the entries shown below will be shared. Saving removes any previous entries you unchecked.')+
       field('View as','<select data-input="as">'+option('*','All selected entries','*')+option('','Anyone in People')+map(people,p=>option(p.id,p.name))+'</select>')+
       '<div data-preview></div>'+(list.length?check('safe','I reviewed all entries and removed confidential, booking and payment details.'):'')+
       row(button('publish',list.length?'Save sharing':'Withdraw agenda','','primary')+button('back','Back to selection'))));
     changes.as=n=>{
       const subset=list.filter(x=>n.value==='*'||visibleTo(x,n.value,me.groups));
       $('[data-preview]').innerHTML=map(subset,x=>'<div class="cmLine">'+plan(x)+(n.value==='*'?pill(audience(x)):'')+'</div>')||hint('No visible plans.');
     };
     changes.as($('[data-input="as"]'));
   };
   pageActions.publish=()=>{
     if(draft.size&&!checked('safe'))throw Error('Confirm you reviewed the preview.');
     if(!direct&&[...draft.values()].some(x=>x.audience==='all')&&!confirm(openWarning+' Share the entries marked “Everyone in People” with all current and future members?'))return;
     return save('saveShares',{shares:finalShares(),confirmed:true},'Agenda sharing updated.',draft.size?'share':'');
   };
   render();
 }
 async function insertImage(target,id){
   try{
     const {image}=await api('image',{id});
     if(!alive||!el.contains(target))return;
     if(!canEmbed(image))throw Error('Image unavailable.');
     const im=document.createElement('img');im.src=image;im.alt=target.dataset.caption||'Shared session image';
     im.className='cmImage';await im.decode();
     if(alive)target.replaceWith(im);
   }catch{if(alive)target.textContent='Image unavailable'}
 }
 function postControls(){
   pageActions.image=(id,b)=>insertImage(b,id);
   pageActions.delete=id=>{
     if(confirm('Withdraw this contribution and remove its recap eligibility? Private originals stay in the planner.'))return save('deletePost',{id},'Contribution withdrawn.');
   };
   pageActions.report=id=>{
     const reason=prompt('Why should this contribution be hidden? Avoid personal or patient details. A moderator will review your report.');
     if(reason?.trim())return save('report',{id,reason:reason.trim().slice(0,240)},'Hidden pending review.');
   };
 }
 async function notes(){
   const sessions=[...new Map([...room.sessions,...links.values()].filter(s=>onProgram(s.start)).map(s=>[s.id,s])).values()].sort((a,b)=>a.start.localeCompare(b.start));
   const session=sessions.find(s=>s.id===selectedSession);
   const res=await api('posts',session?{sessionId:session.id}:{});
   if(!alive)return;
   const posts=author===me.id?me.posts.filter(p=>!session||p.sessionId===session.id):res.posts.filter(p=>!author||p.authorId===author);
   const mine=ctx.items.find(e=>links.get(e.id)?.id===session?.id&&session);
   const records=mine?ctx.records.filter(r=>r.conferenceId===ctx.conf.id&&r.itemId===mine.id):[];
   const note=records.find(r=>r.recordType==='note')?.text;
   const images=records.filter(r=>r.recordType==='file'&&r.purpose!=='receipt'&&/^image\/(jpeg|png|gif|webp|avif)$/i.test(r.type));
   const compose=details('Share a note or image',hint(openWarning+' Share one contribution at a time with everyone in People under your name, '+me.name+'. Your original notes stay private. Withdraw shared copies under My contributions.')+
     (note?button('personal','Copy my private note into draft','','text'):'')+
     field('Note','<textarea data-text rows="5" maxlength="6000" placeholder="What did you learn?"></textarea>')+
     check('aiText','Allow OpenAI to summarize this text and include it as a source in the conference recap.')+
     field('One optional image','<input type="file" accept="image/jpeg,image/png,image/webp,image/avif,image/gif" data-input="photo">')+
     (images.length?row(map(images,f=>button('stored','Use '+f.name,f.id,'text'))):'')+
     '<div data-attachment></div>'+hint('We resize images and strip metadata. Check the visible content yourself. Recaps and their sources may be saved by attendees.')+
     check('reviewed','I have permission to share this material. It shows no patient information, restricted slides or unauthorized photos.')+
     button('contribute','Share with conference','','primary'),!!ctx.sessionId&&ctx.sessionId===mine?.id);
   frame(card('Session notes',hint('Select a session to read contributions or share your own. Only material explicitly approved for recaps can appear there.')+
     field('Conference session','<select data-input="session">'+option('','All sessions',selectedSession)+map(sessions,s=>option(s.id,C.dateLabel(s.start)+' · '+C.clock(s.start)+' · '+s.title,selectedSession))+'</select>')+
     row(button('everyone','All contributors','',!author?'primary':'secondary')+button('mine','My contributions','',author===me.id?'primary':'secondary'))+
     (author&&author!==me.id?hint('Showing contributions by '+(posts[0]?.name||'one attendee')+'.'):'')+
     (!sessions.length?hint('Add a session to your conference program first.'):''))
     +(session?compose:'')+
     (map(posts,p=>card(p.sessionTitle,row(pill(p.name)+pill(C.dateLabel(p.date))+(p.hidden?pill('Under review'):'')+
       (p.aiText?pill('Text approved for recap'):'')+(p.aiImage?pill('Image approved for recap'):''))+
       (p.text?'<p class="cmText">'+h(p.text)+'</p>':'')+(p.image?button('image','View shared image',p.id):'')+
       row((!session?button('openSession','Open session',p.sessionId,'text'):'')+
         (p.authorId===me.id||status.isOwner?button('delete',p.authorId===me.id?'Withdraw':'Remove',p.id,'text danger'):button('report','Report',p.id,'text danger')))))||
       hint('No contributions here yet.')));
   let image='';
   changes.note=()=>{$('[data-check="reviewed"]').checked=false};
   function resetImage(){
     image='';$('[data-attachment]').innerHTML='';$('[data-check="reviewed"]').checked=false;
   }
   async function chooseImage(file){
     resetImage();
     image=await prepareImage(file);
     if(!alive)return;
     $('[data-attachment]').innerHTML='<img class="cmImage" src="'+image+'" alt="Image to be shared">'+button('removePhoto','Remove image','','text danger')+check('aiImage','Include this image in the conference recap.');
   }
   pageActions.removePhoto=()=>{resetImage();$('[data-input="photo"]').value=''};
   pageActions.stored=async id=>{
     pageActions.removePhoto();
     const file=await S.blob(id);
     if(alive)await chooseImage(new Blob([file],{type:images.find(i=>i.id===id).type}));
   };
   changes.photo=n=>n.files[0]?chooseImage(n.files[0]):resetImage();
   pageActions.personal=()=>{
     const t=$('[data-text]');
     if(note.length>6000)throw Error('Your private note is longer than 6,000 characters. Copy a shorter excerpt.');
     if(!t.value||confirm('Replace this draft with your private note?')){t.value=note;$('[data-check="reviewed"]').checked=false}
   };
   pageActions.contribute=()=>{
     const text=$('[data-text]').value.trim();
     if(!text&&!image)throw Error('Enter a note or select an image first.');
     if(!checked('reviewed'))throw Error('Confirm permission and check the content before sharing.');
     if(!confirm(openWarning+' Share this contribution under your name with everyone in People, including future members?'))return;
     author='';
     return save('savePost',{sessionId:session.id,sessionTitle:session.title,start:session.start,date:session.start.slice(0,10),text,image,aiText:!!text&&checked('aiText'),aiImage:!!image&&checked('aiImage'),confirmed:true},'Contribution shared.','contribute');
   };
   changes.session=n=>{selectedSession=n.value;return show('notes')};
   pageActions.openSession=id=>{selectedSession=id;author='';return show('notes')};
   pageActions.everyone=()=>{author='';return show('notes')};
   pageActions.mine=()=>{author=me.id;return show('notes')};
   postControls();
 }
 const recapList=date=>api('recap.list',{roomId:room.id,...(date?{date}:{})});
 function recapDay(d,print=false){
   const session=(s)=>{
     const images=(s.sources||[]).flatMap(src=>(src.images||[]).map(im=>({...im,by:src.name})));
     return '<article class="cmCard">'+row(pill(C.clock(s.start))+(s.summary?pill('AI summary'):''))+'<h3>'+h(s.title)+'</h3>'+
       '<p class="cmText">'+h(s.summary||(s.sources?.some(x=>x.text)?'No AI summary available yet. See the source notes below.':'No notes were shared for this recap.'))+'</p>'+
       map(images,img=>'<figure><span data-image="'+h(img.id)+'" data-caption="'+h(img.caption||'Shared by '+img.by)+'">Loading image…</span><figcaption>'+h(img.caption||'Shared by '+img.by)+'</figcaption></figure>')+
       (s.sources?.length?details('Sources · '+s.sources.length,map(s.sources,src=>'<div class="cmLine"><b>'+h(src.name)+'</b><p class="cmText">'+h(src.text)+'</p></div>'),print):'')+
       (print?'':button('openSession','See session notes',s.id,'text'))+'</article>';
   };
   return '<section class="cmDay"><h2>'+h(C.dateLabel(d.date,true))+'</h2>'+map(d.sessions,session)+'</section>';
 }
 async function recaps(){
   const {days,pending}=await recapList(day);
   if(!alive)return;
   const chosen=days.find(d=>d.date===day)||days.find(d=>d.sessions?.length)||days[0];
   day=chosen?.date||'';
   frame(card('Daily recaps',(!room.sessions.length?hint('Recaps become available once the program has been published and a conference day has ended.'):'')+hint('Each day’s recap uses only notes and images approved by contributors. AI can make mistakes. Check the original sources.')+
     row(map(days,d=>button('day',C.dateLabel(d.date),d.date,d.date===day?'primary':'secondary')))+
     (pending?hint('Some summaries are still pending. Refresh later to check for updates.'):'')+
     row(button('retry','Refresh','','text')+(days.length?button('print','Print or save all days as PDF','','text'):'')+
       (status.isOwner&&day?button('generate','Generate closed day',day,'text'):'')))+
     (chosen?recapDay(chosen):hint('No completed conference days yet.')));
   const photos=all('[data-image]');
   if(window.IntersectionObserver){
     observer=new IntersectionObserver(entries=>{
       for(const x of entries)if(x.isIntersecting){observer?.unobserve(x.target);insertImage(x.target,x.target.dataset.image)}
     },{rootMargin:'250px'});
     photos.forEach(x=>observer.observe(x));
   }else for(const target of photos)insertImage(target,target.dataset.image);
   pageActions.openSession=id=>{selectedSession=id;author='';return show('notes')};
   pageActions.day=id=>{day=id;return show('recaps')};
   pageActions.generate=async date=>{
     const {processed}=await api('recap.generate',{date,roomId:room.id});
     if(!alive)return;
     track('recap');ctx.toast?.('Processed '+processed+' sessions.');await show('recaps');
   };
   pageActions.print=async()=>{
     if(!confirm('Prepare a private copy of all available days with approved sources and images? Keep saved copies within this conference.'))return;
     const full=[];
     for(const d of days){
       const data=await recapList(d.date);
       const detail=data.days.find(x=>x.date===d.date);
       if(detail)full.push(detail);
     }
     frame('<div class="cmPrint">'+row(button('view','Back to recaps','recaps')+button('again','Print or save as PDF','','primary'))+'<h2>'+h(room.title)+'</h2>'+
       hint('Conference recaps · For people in this conference. Check AI summaries against the cited contributions.')+map(full,d=>recapDay(d,true))+'</div>');
     if(!alive)return;
     const queue=all('[data-image]');
     const worker=async()=>{while(queue.length&&alive){const target=queue.shift();await insertImage(target,target.dataset.image)}};
     await Promise.all(Array.from({length:3},worker));
     pageActions.again=()=>window.print();
     if(alive)window.print();
   };
 }
 if(!ctx.online||!ctx.uid||typeof S.community!=='function'){
   frame(card('Conference community',hint('Sign in online to join People and see shared plans.')));return;
 }
 return run(load);
}
window.TripCommunity=Object.freeze({mount,reset});
})();

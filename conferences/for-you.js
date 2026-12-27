// Only approved interests and the resulting conference choices enter the
// account's private records. Source files and draft inputs stay out of storage.
(() => {
'use strict';
const PROFILE='interest-profile', key=cid=>'for-you-'+cid;
const isPrivate=r=>r.recordType==='interestProfile'||r.recordType==='sessionSuggestions';
const cut=(s,n)=>typeof s==='string'?s.trim().slice(0,n):'';
const invalid=()=>{throw Error('The suggestions were incomplete. Please try again.')};
const stale=()=>{throw Error('Your profile or program changed. Reopen For you to use the latest version.')};
const session=(e,i)=>({
  // Temporary numbers keep internal IDs and any private account metadata local.
  id:String(i+1),title:cut(e.title,1000),session:cut(e.session,500),type:cut(e.type,100),
  authors:cut(e.authors,1000),description:cut(e.description,2500)
});
// Deterministic change marker for the session catalog, independent of picks,
// notes and trips. Refreshes are user-initiated, never triggered by sync.
function catalogVersion(events){
  let a=0,b=0;
  for(const e of events){
    const s=JSON.stringify([e.id,e.title,e.session,e.type,e.authors,e.description,e.start,e.end,e.zone,e.location]);
    for(let i=0;i<s.length;i++){a=Math.imul(a,31)+s.charCodeAt(i)|0;b=Math.imul(b,131)+s.charCodeAt(i)|0}
  }
  return '1/'+events.length+'/'+a+'/'+b;
}
function snapshot(privateRows,cid,items){
  const account=privateRows.find(r=>r.id===PROFILE),local=privateRows.find(r=>r.id===key(cid));
  const profile=cut(account?.profile,2000),focus=cut(local?.focus,2000);
  const events=items.filter(e=>e.kind==='session'),byId=new Map(events.map(e=>[e.id,e]));
  const hidden=new Set((Array.isArray(local?.hidden)?local.hidden:[]).filter(id=>byId.has(id)));
  const version=catalogVersion(events);
  // Keep existing picks when an update only adds supplemental program entries.
  // The next user-requested refresh ranks and fingerprints the entire catalog.
  const current=!!(profile&&account.revision&&local?.profileRevision===account.revision&&
    (local.catalog===version||(events.some(e=>e.supplemental)&&local.catalog===catalogVersion(events.filter(e=>!e.supplemental)))));
  const matches=new Map();
  if(current&&Array.isArray(local.picks))for(const r of local.picks){
    if(r&&byId.has(r.id)&&!hidden.has(r.id)&&typeof r.reason==='string')matches.set(r.id,r);
  }
  return {account,local,profile,focus,events,byId,hidden,version,current,matches,cid};
}
async function rank({events,hidden,byId},profile,focus,ask,check,progress){
  const negative=Array.from(hidden).reverse().slice(0,30).map(id=>cut(byId.get(id)?.title,500)).filter(Boolean);
  const eligible=events.filter(e=>!hidden.has(e.id)),picked=[];
  const size=40;
  for(let i=0;i<eligible.length;i+=size){
    check();
    const batch=eligible.slice(i,i+size),sessions=batch.map(session);
    progress('Reviewing sessions '+(i+1)+'–'+(i+batch.length)+' of '+eligible.length+'…');
    const response=await ask({mode:'sessionPicks',profile,focus,negative,sessions});
    check();
    if(!Array.isArray(response?.picks))invalid();
    const seen=new Set();
    for(const r of response.picks){
      const ix=Number(r?.id)-1;
      if(!Number.isInteger(ix)||!sessions[ix]||sessions[ix].id!==r.id||seen.has(r.id)||
          !Number.isInteger(r.score)||r.score<1||r.score>100||typeof r.gem!=='boolean'||!cut(r.reason,320))invalid();
      seen.add(r.id);
      picked.push({id:batch[ix].id,reason:cut(r.reason,320),score:r.score,gem:r.gem});
    }
  }
  return picked.sort((a,b)=>b.score-a.score);
}
function create({store,ask,uid,editor,encode}){
  let view=null,run=0,privateRows=[];
  function set(records,conferenceId,items){
    privateRows=records;
    view=snapshot(records,conferenceId,items);
  }
  function reset(){run++;privateRows=[];view=null}
  function capture(guard){
    const src=view,token=++run;
    const check=()=>{
      guard();
      if(token!==run||!view||src.cid!==view.cid||src.version!==view.version||
         src.account?.revision!==view.account?.revision||src.local?.revision!==view.local?.revision)stale();
    };
    const save=async(rows,clear=false)=>{
      check();
      const expected=privateRows.filter(r=>clear||r.id===PROFILE||r.id===key(src.cid));
      await store.saveInterests(expected,rows,clear,src.cid);
    };
    return {src,check,save};
  }
  async function dismiss(id,guard){
    const {src,save}=capture(guard);
    if(!src.matches.has(id))return;
    await save([{...src.local,revision:uid(),hidden:[...src.hidden,id]}]);
  }
  function open(options){
    const {guard,...ui}=options;
    const {src,check,save}=capture(guard);
    editor.open({...ui,profile:src.profile,focus:src.focus,hasProgram:!!src.events.length,
      hasPicks:src.current,hidden:Array.from(src.hidden,id=>({id,title:src.byId.get(id).title})),
      async draft({files,text}){
        check();
        const encoded=await encode(files);
        check();
        const result=await ask({mode:'interestProfile',files:encoded,text});
        check();
        if(!cut(result?.profile,2000))throw Error('No interests found. Add a sentence about what you’d like to learn.');
        return {profile:cut(result.profile,2000),warning:cut(result.warning,500)};
      },
      async save(data,progress=()=>{}){
        check();
        const profile=cut(data.profile,2000),focus=ui.settingsOnly?src.focus:cut(data.focus,2000);
        if(!profile)throw Error('Review your interests before saving.');
        const profileChanged=profile!==src.profile;
        const account=profileChanged?{id:PROFILE,recordType:'interestProfile',profile,revision:uid()}:src.account;
        const hidden=new Set(src.hidden);
        for(const id of data.restore||[])hidden.delete(id);
        const next={id:key(src.cid),recordType:'sessionSuggestions',conferenceId:src.cid,revision:uid(),
          profileRevision:account.revision,focus,hidden:[...hidden]};
        const writes=profileChanged?[account]:[];
        if(data.generate&&!ui.settingsOnly){
          if(!src.events.length)throw Error('Add sessions to your program first.');
          next.picks=await rank({...src,hidden},profile,focus,ask,check,progress);
          next.catalog=src.version;
          writes.push(next);
        }else if(!ui.settingsOnly&&(profileChanged||focus!==src.focus||hidden.size!==src.hidden.size)){
          if(src.current&&!profileChanged&&focus===src.focus){
            next.catalog=src.version;next.picks=src.local.picks;
          }
          writes.push(next);
        }
        if(writes.length)await save(writes);
      },
      async clear(){await save([],true)}
    });
  }
  return {set,reset,dismiss,open,get state(){return view}};
}
window.PlannerSuggestions=Object.freeze({create,isPrivate});
})();

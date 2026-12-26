(() => {
'use strict';
const fmt = new Map(), times = new Map();
function wallClock(zone,ms){
  if (!fmt.has(zone)) fmt.set(zone,new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hourCycle:'h23',hour:'2-digit',minute:'2-digit'}));
  const p=Object.fromEntries(fmt.get(zone).formatToParts(ms).map(t=>[t.type,t.value]));
  return Date.parse(p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute+'Z');
}
function instant(local, zone){
  if (!local || !zone) return NaN;
  const key = zone+'@'+local;
  if (times.has(key)) return times.get(key);
  try {
    if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(local))return NaN;
    const wall = Date.parse(local+'Z');
    if(!Number.isFinite(wall) || new Date(wall).toISOString().slice(0,16)!==local)return NaN;
    let n=wall;
    for(let i=0;i<5;i++){
      const diff=wall-wallClock(zone,n);
      if(!diff){times.set(key,n);return n}
      n+=diff;
    }
  }catch{}
  return NaN;
}
const start=e=>instant(e.start,e.zone),end=e=>e.end?instant(e.end,e.endZone||e.zone):start(e)+60000;
const dateLabel=(s,long=false)=>new Date(s.slice(0,10)+'T12:00Z').toLocaleDateString('en-US',{weekday:long?'long':'short',month:long?'long':'short',day:'numeric',timeZone:'UTC'});
const clock=s=>s?(+s.slice(11,13)%12||12)+s.slice(13,16)+(+s.slice(11,13)<12?' AM':' PM'):'';
const tz=(s,z)=>{try{return new Intl.DateTimeFormat('en-US',{timeZone:z,timeZoneName:'short'}).formatToParts(instant(s,z)).find(x=>x.type==='timeZoneName').value}catch{return z}};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// Keep the named zone in the form and saved record. Its offset can differ
// across flights or even between check-in and checkout in the same city.
function zoneMinutes(zone,local){
  if(!zone)return NaN;
  try{
    if(local?.length===10)local+='T12:00';
    const ms=local?instant(local,zone):Math.floor(Date.now()/60000)*60000;
    if(!Number.isFinite(ms))return NaN;
    return ((local?Date.parse(local+'Z'):wallClock(zone,ms))-ms)/60000;
  }catch{return NaN}
}
function utcLabel(mins){
  if(!Number.isFinite(mins))return '';
  const pair=n=>String(n).padStart(2,'0');
  return 'UTC'+(mins<0?'-':'+')+pair(Math.floor(Math.abs(mins)/60))+':'+pair(Math.abs(mins)%60);
}
const zoneOffset=(zone,local)=>utcLabel(zoneMinutes(zone,local));
function zoneOptions(local,conferenceZone,deviceZone=Intl.DateTimeFormat().resolvedOptions().timeZone){
  const recommended=new Set([conferenceZone,deviceZone].filter(Boolean));
  const zones=new Set([...recommended,'UTC',...(Intl.supportedValuesOf?.('timeZone')||[]),
    'America/New_York','America/Los_Angeles','America/Chicago','America/Denver','Pacific/Honolulu',
    'Pacific/Pago_Pago','Pacific/Kiritimati']);
  const top=[],ordered=[];
  for(const zone of zones){
    const minutes=zoneMinutes(zone,local);
    // A missing spring-forward wall time still belongs in its date's group.
    const sortMinutes=Number.isFinite(minutes)?minutes:zoneMinutes(zone,local?.slice(0,10));
    if(!Number.isFinite(sortMinutes))continue;
    const pinned=recommended.has(zone)&&Number.isFinite(minutes);
    (pinned?top:ordered).push({zone,minutes,sortMinutes,pinned});
  }
  ordered.sort((a,b)=>a.sortMinutes-b.sortMinutes||a.zone.localeCompare(b.zone,'en'));
  return [...top,...ordered].map(({zone,minutes,pinned})=>{
    const label=(utcLabel(minutes)||'Check local time')+(pinned?' · Recommended':'')+' · '+zone.replaceAll('_',' ');
    return '<option value="'+esc(zone)+'" label="'+esc(label)+'"></option>';
  }).join('');
}
function showZoneOffsets(root,row){
  root.querySelector('[data-utc="zone"]').textContent=zoneOffset(row.zone,row.start);
  const end=root.querySelector('[data-utc="endZone"]');
  if(end)end.textContent=zoneOffset(row.endZone||(row.kind!=='flight'?row.zone:''),row.end||row.start);
}
function eventError(e){
  if(!e.title?.trim())return 'Enter a title.';
  if(!['session','flight','hotel','activity','other'].includes(e.kind))return 'Select a type.';
  if(!e.location?.trim()&&e.kind==='activity')return 'Enter the venue or address for this activity.';
  if(!e.location?.trim()&&['flight','hotel'].includes(e.kind))return 'Add the hotel location or flight route.';
  if(!Number.isFinite(start(e)))return 'Check the date, start time and time zone.';
  if(!e.end && !['session','activity'].includes(e.kind))return 'Enter the end date and time.';
  if(e.end && (!Number.isFinite(end(e))||end(e)<=start(e)))return 'The end must follow the start. Check both time zones.';
  if(e.link && !link(e.link))return 'Use an http or https source link.';
  return '';
}
function link(s){try{const u=new URL(s);return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password?u.href:''}catch{return ''}}
function conflict(a,b){
  if(a.id===b.id||a.kind==='hotel'||b.kind==='hotel'||(a.parent||a.id)===(b.parent||b.id))return false;
  return start(a)<end(b)&&start(b)<end(a);
}
const uid=()=>Array.from(crypto.getRandomValues(new Uint32Array(4)),v=>v.toString(16).padStart(8,'0')).join('');
const stamp=ms=>new Date(ms).toISOString().slice(0,19).replace(/[-:]/g,'')+'Z';
function fold(s){
  let out='',n=0;const enc=new TextEncoder();
  for(const c of s){const len=enc.encode(c).length;if(n+len>75){out+='\r\n ';n=1}out+=c;n+=len}
  return out;
}
function ics(events,conf){
  const quote=s=>String(s).replace(/\\/g,'\\\\').replace(/\r\n?|\n/g,'\\n').replace(/[,;]/g,'\\$&');
  const parts=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Conference Planner//Personal itinerary//EN','CALSCALE:GREGORIAN','X-WR-CALNAME:'+quote(conf.title)];
  for(const e of [...new Map(events.map(e=>[e.id,e])).values()].sort((a,b)=>start(a)-start(b))){
    if(eventError(e))throw Error('Review the dates for '+e.title+' before exporting.');
    const desc=[e.session,e.authors,e.organizers,e.description,e.detail,e.link,e.start.replace('T',' ')+' '+e.zone+(e.end?' – '+e.end.replace('T',' ')+' '+(e.endZone||e.zone):'')].filter(Boolean).join('\n\n');
    const stable=e.legacy?'psb2027-'+e.legacy+'@81bc615b3f844419b82c.psb-planner.local':e.id+'@conference-planner.local';
    parts.push('BEGIN:VEVENT','UID:'+quote(stable),'DTSTAMP:'+stamp(Date.now()),'DTSTART:'+stamp(start(e)));
    if(e.end)parts.push('DTEND:'+stamp(end(e)));
    if(e.kind==='hotel')parts.push('TRANSP:TRANSPARENT');
    parts.push('SUMMARY:'+quote(e.title),'LOCATION:'+quote(e.location||''),'DESCRIPTION:'+quote(desc),'END:VEVENT');
  }
  return [...parts,'END:VCALENDAR'].map(fold).join('\r\n')+'\r\n';
}
const psb={recordType:'conference',id:'psb2027',title:'PSB 2027',full:'Pacific Symposium on Biocomputing',location:'Big Island, Hawaiʻi',start:'2027-01-03',end:'2027-01-07',zone:'Pacific/Honolulu'};
function seed(program){
  const local=(d,t)=>t==null?'':'2027-01-'+String(d).padStart(2,'0')+'T'+String(Math.floor(t/60)).padStart(2,'0')+':'+String(t%60).padStart(2,'0');
  return program.events.filter(e=>e.kind!=='Flight').map(e=>{
    const block=program.sessions[e.session],group=block?'Session '+e.session+' · '+block.title:'';
    const title=e.kind==='Introduction'?'Session '+e.session+' introduction':e.kind==='Discussion'?'Discussion · '+e.title:e.title;
    const link=e.kind==='Posters'?'https://psb.stanford.edu/conference-materials/poster/psb27_abstracts.html':e.kind==='Workshop'?'https://psb.stanford.edu/workshop/':e.kind==='Keynote'?'https://psb.stanford.edu/keynote/':'https://psb.stanford.edu/schedule/schedule.pdf';
    return {id:'psb-'+e.id,legacy:e.id,recordType:'item',conferenceId:psb.id,title,kind:'session',
      type:e.workshop?'Workshop '+e.workshop:e.kind,location:e.location,start:local(e.day,e.start),end:local(e.day,e.end),zone:psb.zone,endZone:psb.zone,
      authors:e.people||'',session:group,organizers:block?.organizers||'',group:e.session||0,parent:e.parent?'psb-'+e.parent:'',detail:e.note||'',description:e.description||'',recommend:e.pick||'',link:e.link||link};
  });
}
const copyFields=(obj,names)=>Object.fromEntries(names.map(k=>[k,typeof obj[k]==='string'?obj[k].trim():'']));
function createRecords(mode,proposal,conf,existing){
  const rows=[];
  if(mode==='conference'){
    const c=copyFields(proposal.conference||{},['title','location','start','end','zone']);
    if(!c.title||!c.location||!Number.isFinite(instant(c.start+'T12:00',c.zone))||!Number.isFinite(instant(c.end+'T12:00',c.zone))||c.end<c.start)throw Error('Check the conference name, location, dates and time zone.');
    conf={...c,id:'c-'+uid(),recordType:'conference'};rows.push(conf);
  }
  const seen=new Set();
  for(const raw of proposal.items){
    const prev=raw.id && existing.find(e=>e.id===raw.id&&e.conferenceId===conf.id);
    if(raw.id&&mode!=='edit'||prev?.legacy||mode==='edit'&&!prev)throw Error('That entry is no longer available. Reopen the itinerary.');
    const fields=copyFields({...prev,...raw},['title','kind','start','end','zone','endZone','location','description','authors','session','link','detail']);
    if(mode==='conference')fields.kind='session';
    if(mode==='activity')fields.kind='activity';
    fields.zone=fields.zone||conf.zone;fields.endZone=fields.endZone||fields.zone;
    const entry={...prev,...fields,recordType:'item',conferenceId:conf.id,id:prev?.id||'e-'+uid()};
    const issue=eventError(entry);if(issue)throw Error(issue);
    const sig=e=>JSON.stringify([e.kind,e.title,e.start,e.zone,e.location,...(e.kind==='session'?[e.session,e.authors,e.description,e.detail,e.link,e.end,e.endZone].map(v=>v||''):[])]).toLowerCase();
    if(seen.has(sig(entry))||(!prev&&existing.some(e=>e.conferenceId===conf.id&&sig(e)===sig(entry))))continue;
    seen.add(sig(entry));rows.push(entry);
  }
  if(!rows.length)throw Error('No new entries. Check for duplicates or edit an existing item.');
  return rows;
}
window.TripCore=Object.freeze({instant,start,end,clock,tz,zoneOffset,zoneOptions,showZoneOffsets,dateLabel,esc,eventError,conflict,uid,ics,psb,seed,createRecords,link});
})();

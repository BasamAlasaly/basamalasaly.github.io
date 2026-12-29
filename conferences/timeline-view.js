// The overview and detail rows use the same unfiltered itinerary.
(() => {
'use strict';
const {esc:h,dateLabel,tz,conflict}=window.TripCore;
const {time,duration}=window.PlannerTimeline;
const pct=m=>(m/14.4).toFixed(4)+'%';
const range=row=>time(row.start)+(row.point?'':' – '+time(row.end));
const maybe=r=>r.item.tentative===true;
const kindLabel=r=>r.endpoint==='checkin'?'Check-in':r.endpoint==='checkout'?'Check-out':
  r.item.type||({flight:'Flight',activity:'Activity',session:'Session'})[r.item.kind]||'Event';
const markClass=r=>maybe(r)?'tlMaybe'+(r.point?' tlMaybePoint':''):r.point?'tlPoint':r.item.kind==='session'?'tlSession':'tlTrip';
// Only shrink bars that share time with the other kind of plan. Work in
// displayed minutes, so even a clock change follows the horizontal scale.
function sharedBars(items){
 const shared=new Set();
 if(!items.some(maybe))return shared;
 const bars=items.filter(r=>r.end>r.start).sort((a,b)=>a.start-b.start);
 const tentative=bars.filter(maybe),confirmed=bars.filter(r=>!maybe(r));
 function mark(rows,others){
   let i=0;
   for(const row of rows){
     while(i<others.length&&others[i].end<=row.start)i++;
     if(i===others.length)break;
     if(others[i].start<row.end)shared.add(row);
   }
 }
 mark(confirmed,tentative);
 mark(tentative,confirmed);
 return shared;
}
// The same booking can have several visible rows, even on the same day.
// Both lists iterate the same dated segments, including tentative events.
const occurrence=(date,index)=>date+'-'+index;
// Label the outside edges of a run before the individual changes inside it.
// Use all the drawn segments here, including Maybes, independently of busy time.
function timeStrip(items){
 const edges=new Map();
 function edge(at){
   if(!edges.has(at))edges.set(at,{at});
   return edges.get(at);
 }
 for(const r of items){
   if(r.point){edge(r.start).point=true;continue}
   const a=edge(r.start),b=edge(r.end);
   if(!r.continuesBefore)a.start=true;
   if(!r.continuesAfter)b.end=true;
   a.until=Math.max(a.until||0,r.end);
   if(maybe(r))a.tentative=b.tentative=true;
   else a.confirmed=b.confirmed=true;
 }
 let until=-1;
 const stamps=[...edges.values()].sort((a,b)=>a.at-b.at).map(e=>{
   const outside=until<=e.at;
   until=Math.max(until,e.until||0);
   const kind=e.end?'end':e.start?'start':e.point?'point':'carry';
   const level=kind==='carry'||kind==='point'||(outside&&!(e.start&&e.end))?'outer':
     e.tentative&&e.confirmed?'change':'inner';
   const clock=kind==='carry'?'→':time(e.at%1440).replace(' AM','a').replace(' PM','p');
   return '<span class="tlStamp" data-minute="'+e.at+'" data-edge="'+kind+'" data-level="'+level+
     '" style="left:'+pct(e.at)+'">'+clock+'</span>';
 });
 return '<span class="tlTimes" aria-hidden="true">'+stamps.join('')+'</span>';
}
function marker(r,shared,date,zone,index,isoDay){
 const title=r.item.title||kindLabel(r);
 const location=String(r.item.location||'').trim();
 const when=range(r)+' '+zone;
 const meta=[date,maybe(r)?'Maybe':'',kindLabel(r)!==title?kindLabel(r):'',
   r.continuesBefore?'From previous day':'',r.continuesAfter?'Continues tomorrow':''].filter(Boolean).join(' · ');
 return '<button type="button" class="'+markClass(r)+(shared.has(r)?' tlShared':'')+'" style="left:'+pct(r.start)+';width:'+pct(r.end-r.start)+'"'+
   ' data-tl-mark data-when="'+h(when)+'" data-meta="'+h(meta)+'" data-name="'+h(title)+'"'+
   ' data-occurrence="'+occurrence(isoDay,index)+'" data-location="'+h(location)+'"'+
   ' aria-label="'+h([meta,when,title,location].filter(Boolean).join(' · '))+'" aria-expanded="false" aria-controls="tlPeek" tabindex="'+(index?-1:0)+'"></button>';
}
function overview(days,day,conf,btn,icon){
 const axis=['12a','6a','Noon','6p','12a'].map(t=>'<span>'+t+'</span>').join('');
 const showMaybe=days.some(d=>d.items.some(maybe));
 const rows=days.map(d=>{
   const selected=d.date===day;
   const shared=sharedBars(d.items);
   const date=dateLabel(d.date),zone=tz(d.date+'T12:00',conf.zone);
   const marks=d.items.map((r,i)=>marker(r,shared,date,zone,i,d.date)).join('');
   const text=d.busy?duration(d.busy):d.blocks.length?'—':'Open';
   return '<div class="tlBand"><button type="button" class="tlDay" data-do="timeline-day" data-id="'+d.date+'" aria-pressed="'+selected+'" aria-label="'+date+' '+text+'">'+
     '<span>'+date+'</span></button><span class="tlWindow"><span class="tlTrack'+(shared.size?' tlSplit':'')+'">'+marks+'</span>'+timeStrip(d.items)+'</span><b>'+text+'</b></div>';
 }).join('');
 return '<section class="tlOverview" aria-label="Itinerary overview"><div class="row tlTop"><h2>At a glance</h2>'+
   (day?btn('timeline-day','All days','text','','program'):'<span class="small">'+h(tz(conf.start+'T12:00',conf.zone))+' · '+h(conf.zone.replaceAll('_',' '))+'</span>')+'</div>'+
   '<div class="tlKey"><span>Program</span><span>Travel &amp; activities</span>'+(showMaybe?'<span class="tlMaybeKey">Maybe</span>':'')+'<span>Reminder</span></div>'+
   '<div class="tlChart"><div class="tlScale"><span>Day</span><span class="tlTicks">'+axis+'</span><span class="tlPrintTicks">'+axis+'</span><span>Busy</span></div>'+rows+'</div>'+
   '<div class="tlZoom"></div>'+
   '<p class="small">End times are <strong>bold</strong>. Drag the handles to zoom or the middle to scroll. Hover or tap for details.'+(showMaybe?' Striped events leave your time free.':'')+'</p>'+
   '<div class="tlPeek" id="tlPeek" role="group" aria-label="Event preview" hidden>'+
     '<div class="tlPeekBody" aria-live="polite" aria-atomic="true"><span></span>'+
       '<button type="button" class="tlPeekTitle" data-do="timeline-jump" data-id=""><strong></strong>'+icon('forward')+'</button>'+
       '<div class="tlPeekPlace" hidden>'+icon('pin')+'<span></span></div><small></small></div>'+
     '<div class="tlPeekActions"><button type="button" data-step="-1" aria-label="Previous event">'+icon('back')+'</button>'+
     '<span></span><button type="button" data-step="1" aria-label="Next event">'+icon('forward')+'</button>'+
     '<button type="button" data-dismiss aria-label="Close event preview">'+icon('close')+'</button></div></div></section>';
}
function gapRow(date,gap,icon){
 const iso=m=>date+'T'+String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
 return '<div class="tlGap"><span>'+icon('clock')+'<strong>'+duration(gap.minutes)+' free</strong></span><span>'+range(gap)+'</span>'+
   '<button type="button" class="cpb text" data-do="timeline-add" data-id="'+iso(gap.start)+'/'+iso(gap.end)+'" aria-label="Add activity from '+range(gap)+'">'+icon('plus')+'Add activity</button></div>';
}
function eventRow(r,block,hasNote,icon,key){
 const e=r.item;
 const label=kindLabel(r);
 const overlap=block?.items.some(other=>other!==r&&conflict(e,other.item));
 return '<button type="button" class="tlEvent'+(e.kind==='session'?'':' tlOther')+(maybe(r)?' tlTentative':'')+'" data-do="timeline-event" data-id="'+h(e.id)+'" id="tlEvent-'+key+'">'+
   '<span class="tlTime"><b>'+time(r.start)+'</b>'+(r.point?'':'<span>'+time(r.end)+'</span>')+'</span>'+
   '<span class="tlWhat"><span class="tlMeta">'+(maybe(r)?'<span class="tlMaybeBadge">Maybe</span>':'')+'<b>'+h(label)+'</b>'+
   (e.location?'<span>'+icon('pin')+h(e.location)+'</span>':'')+
   (r.continuesBefore?'<span>From previous day</span>':'')+(r.continuesAfter?'<span>Continues tomorrow</span>':'')+
   (hasNote(e.id)?'<span class="tlHasNote">'+icon('notes')+'Notes</span>':'')+
   (overlap?'<span class="tlWarning">'+icon('alert')+'Overlap</span>':'')+
   '</span><strong>'+h(e.title)+'</strong></span>'+icon('forward')+'</button>';
}
function render({days,day,conf,btn,icon,hasNote}){
 const detail=days.filter(d=>!day||d.date===day).map(d=>{
   // A free interval follows the last confirmed row of its block. Render
   // from items so even tentative rows inside a gap stay in time order.
   const blocks=new Map(),lastAt=new Map();
   for(const b of d.blocks){
     for(const r of b.items)blocks.set(r,b);
     lastAt.set(b.end,b.items[b.items.length-1]);
   }
   const breaks=new Map(d.gaps.map(g=>[lastAt.get(g.start),g]));
   const text=d.busy?duration(d.busy)+' busy':'';
   const zone=h(tz(d.date+'T12:00',conf.zone));
   const body=d.items.map((r,i)=>{
     const b=blocks.get(r),gap=breaks.get(r);
     return '<div class="tlBlock'+(b&&b.items[0]!==r?' tlParallel':'')+'">'+eventRow(r,b,hasNote,icon,occurrence(d.date,i))+'</div>'+(gap?gapRow(d.date,gap,icon):'');
   }).join('');
   return '<section class="tlDate"><div class="daytitle"><h2>'+dateLabel(d.date,true)+'</h2><span>'+(text?text+' · ':'')+zone+'</span></div>'+
     (body||'<div class="tlOpen">Nothing scheduled '+btn('program','Browse program','text','','forward')+'</div>')+'</section>';
 }).join('');
 return '<div class="timeline">'+overview(days,day,conf,btn,icon)+detail+'</div>';
}
// Keep one preview in the overview. All event text comes from this render,
// so a rerender or account switch also removes any visible preview.
function bindPreviews(doc){
 const mark='[data-tl-mark]',shown=()=>doc.querySelector('.tlPeek:not([hidden])');
 const active=()=>doc.querySelector('[data-tl-mark][aria-expanded="true"]');
 let leaveTimer;
 function close(restoreFocus=false){
   clearTimeout(leaveTimer);
   const tip=shown();
   if(!tip)return;
   const current=active();
   if(restoreFocus)current?.focus({preventScroll:true});
   current?.setAttribute('aria-expanded','false');
   tip.hidden=true;
 }
 function place(tip,button){
   const rect=button.getBoundingClientRect(),pad=10;
   const band=button.closest('.tlBand');
   const center=(Math.max(rect.left,band.firstElementChild.getBoundingClientRect().right)+
     Math.min(rect.right,band.lastElementChild.getBoundingClientRect().left))/2;
   const track=button.parentElement.getBoundingClientRect();
   const roomBelow=window.innerHeight-track.bottom;
   const below=track.top<tip.offsetHeight+2*pad&&roomBelow>track.top;
   tip.toggleAttribute('data-below',below);
   tip.style.maxHeight=Math.max(0,(below?roomBelow:track.top)-2*pad)+'px';
   const left=Math.max(pad,Math.min(center-tip.offsetWidth/2,doc.documentElement.clientWidth-tip.offsetWidth-pad));
   tip.style.left=left+'px';
   tip.style.top=below?(track.bottom+pad)+'px':'auto';
   tip.style.bottom=below?'auto':(window.innerHeight-track.top+pad)+'px';
 }
 function show(button,pin,paging=false){
   clearTimeout(leaveTimer);
   const previous=active(),tip=doc.getElementById('tlPeek');
   if(previous===button&&!tip.hidden&&(!pin||tip.hasAttribute('data-pinned')))return;
   const stationary=paging&&!tip.hidden&&tip.hasAttribute('data-pinned');
   previous?.setAttribute('aria-expanded','false');
   const buttons=Array.from(button.parentElement.querySelectorAll(mark));
   // One tab stop per day. Arrows reach even two completely coincident talks.
   for(const b of buttons)b.tabIndex=b===button?0:-1;
   button.setAttribute('aria-expanded','true');
   tip.toggleAttribute('data-pinned',pin);
   const {when,name,meta,location,occurrence}=button.dataset;
   const body=tip.querySelector('.tlPeekBody');
   body.querySelector(':scope > span').textContent=when;
   const title=body.querySelector('.tlPeekTitle'),placeLine=body.querySelector('.tlPeekPlace');
   title.dataset.id=occurrence;
   title.setAttribute('aria-label','Go to '+name+' in the timeline');
   title.querySelector('strong').textContent=name;
   placeLine.hidden=!location;
   placeLine.querySelector('span').textContent=location;
   body.querySelector('small').textContent=meta;
   const actions=tip.querySelector('.tlPeekActions');
   actions.querySelector('span').textContent=buttons.length>1?(buttons.indexOf(button)+1)+' of '+buttons.length:'';
   for(const b of actions.querySelectorAll('[data-step]'))b.hidden=buttons.length<2;
   tip.hidden=false;
   body.scrollTop=0;
   // Anchor the controls to the track, even when paging to a longer title.
   if(!stationary){
     tip.style.maxHeight='';
     place(tip,button);
   }
 }
 function step(button,direction,keyboard){
   const list=Array.from(button.parentElement.querySelectorAll(mark));
   const next=list[(list.indexOf(button)+direction+list.length)%list.length];
   window.PlannerTimelineZoom?.reveal(next);
   show(next,true,true);
   if(keyboard)next.focus({preventScroll:true});
 }
 // For a finger landing just beside a short event, choose the closest
 // marker instead of switching days. Exact hits always take precedence.
 function nearby(event){
   const track=event.target.closest('.tlWindow');
   if(!track||!event.detail||!(event.pointerType==='touch'||window.matchMedia('(pointer: coarse)').matches))return;
   const box=track.getBoundingClientRect();
   const x=event.clientX,y=event.clientY;
   if(x<box.left||x>box.right)return;
   let best,distance=12;
   for(const b of track.querySelectorAll(mark)){
     const r=b.getBoundingClientRect();
     const d=Math.hypot(Math.max(0,r.left-x,x-r.right),Math.max(0,r.top-y,y-r.bottom));
     if(d<distance){best=b;distance=d}
   }
   return best;
 }
 doc.addEventListener('pointerover',event=>{
   if(event.pointerType==='touch')return;
   const button=event.target.closest(mark);
   if(button)show(button,false);
   else if(event.target.closest('.tlPeek'))clearTimeout(leaveTimer);
 });
 doc.addEventListener('pointerout',event=>{
   if(event.pointerType==='touch'||!event.target.closest(mark+',.tlPeek'))return;
   if(!shown()?.hasAttribute('data-pinned')){
     clearTimeout(leaveTimer);
     leaveTimer=setTimeout(close,320);
   }
 });
 doc.addEventListener('focusin',event=>{
   const b=event.target.closest(mark);
   if(event.target.closest('.tlPeek'))clearTimeout(leaveTimer);
   else if(b&&b.matches(':focus-visible')){
     window.PlannerTimelineZoom?.reveal(b);
     show(b,false);
   }
   else if(!b&&!event.target.closest('.tlPeek'))close();
 });
 doc.addEventListener('click',event=>{
   const button=event.target.closest(mark)||nearby(event);
   if(button){
     // An expanded touch hit can originate on the underlying day button.
     event.stopPropagation();
     if(button===active()&&shown()?.hasAttribute('data-pinned'))close();
     else show(button,true);
     return;
   }
   const band=event.target.closest('.tlBand');
   if(band&&!event.target.closest('.tlDay')){
     band.querySelector('.tlDay').click();
     return;
   }
   const control=event.target.closest('.tlPeek button');
   if(control?.dataset.do==='timeline-jump')close();
   else if(control?.hasAttribute('data-step'))step(active(),Number(control.dataset.step),false);
   else if(control||!event.target.closest('.tlPeek'))close(!!control);
 },true);
 doc.addEventListener('keydown',event=>{
   if(event.key==='Escape'&&shown()){close(!!event.target.closest('.tlPeek'));return}
   // The shared popup sits after every day in the DOM. Reach it directly
   // from the focused marker instead of tabbing past the remaining days.
   if(event.key==='Tab'&&shown()){
     if(!event.shiftKey&&event.target===active()){
       event.preventDefault();
       shown().querySelector('.tlPeekTitle').focus({preventScroll:true});
     }else if(event.shiftKey&&event.target.matches('.tlPeekTitle')){
       event.preventDefault();
       active()?.focus({preventScroll:true});
     }
     return;
   }
   const b=event.target.closest(mark)||(event.target.closest('.tlPeek')&&active());
   if(!b||!['ArrowLeft','ArrowRight'].includes(event.key))return;
   event.preventDefault();
   step(b,event.key==='ArrowLeft'?-1:1,true);
 });
 doc.addEventListener('timeline-pan',()=>close());
 window.addEventListener('resize',()=>close());
 window.addEventListener('scroll',()=>close(),{passive:true});
}
if(window.document)bindPreviews(window.document);
window.PlannerTimelineView=Object.freeze({render});
})();

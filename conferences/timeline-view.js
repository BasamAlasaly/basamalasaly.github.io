// Pure presentation. The overview and detail rows use the same unfiltered itinerary.
(() => {
'use strict';
const {esc:h,dateLabel,tz,conflict}=window.TripCore;
const {time,duration}=window.PlannerTimeline;
const pct=m=>(m/14.4).toFixed(4)+'%';
const range=row=>time(row.start)+(row.point?'':' – '+time(row.end));
const maybe=r=>r.item.tentative===true;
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
function overview(days,day,conf,btn){
 const axis=['12a','6a','Noon','6p','12a'].map(t=>'<span>'+t+'</span>').join('');
 const showMaybe=days.some(d=>d.items.some(maybe));
 const rows=days.map(d=>{
   const selected=d.date===day;
   const shared=sharedBars(d.items);
   const marks=d.items.map(r=>'<i class="'+markClass(r)+(shared.has(r)?' tlShared':'')+'" style="left:'+pct(r.start)+';width:'+pct(r.end-r.start)+'"></i>').join('');
   const text=d.busy?duration(d.busy):d.blocks.length?'—':'Open';
   const desc=d.items.map(r=>range(r)+(maybe(r)?' · Maybe · ':' ')+r.item.title).join(', ');
   return '<button type="button" class="tlBand" data-do="timeline-day" data-id="'+d.date+'" aria-pressed="'+selected+'" title="'+h(desc||'No plans')+'">'+
     '<span>'+dateLabel(d.date)+'</span><span class="tlTrack'+(shared.size?' tlSplit':'')+'" aria-hidden="true">'+marks+'</span><b>'+text+'</b></button>';
 }).join('');
 return '<section class="tlOverview" aria-label="Itinerary overview"><div class="row tlTop"><h2>At a glance</h2>'+
   (day?btn('timeline-day','All days','text','','program'):'<span class="small">'+h(tz(conf.start+'T12:00',conf.zone))+' · '+h(conf.zone.replaceAll('_',' '))+'</span>')+'</div>'+
   '<div class="tlKey"><span>Program</span><span>Travel &amp; activities</span>'+(showMaybe?'<span class="tlMaybeKey">Maybe</span>':'')+'<span>Reminder</span></div>'+
   '<div class="tlScale"><span>Day</span><span class="tlTicks">'+axis+'</span><span>Busy</span></div>'+rows+
   '<p class="small">Select a day to focus on it. '+(showMaybe?'Striped events are tentative and leave your time free.':'Free time is shown between plans.')+'</p></section>';
}
function gapRow(date,gap,icon){
 const iso=m=>date+'T'+String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
 return '<div class="tlGap"><span>'+icon('clock')+'<strong>'+duration(gap.minutes)+' free</strong></span><span>'+range(gap)+'</span>'+
   '<button type="button" class="cpb text" data-do="timeline-add" data-id="'+iso(gap.start)+'/'+iso(gap.end)+'" aria-label="Add activity from '+range(gap)+'">'+icon('plus')+'Add activity</button></div>';
}
function eventRow(r,block,hasNote,icon){
 const e=r.item;
 const label=r.endpoint==='checkin'?'Check-in':r.endpoint==='checkout'?'Check-out':e.type||({flight:'Flight',activity:'Activity',session:'Session'})[e.kind]||'Event';
 const overlap=block?.items.some(other=>other!==r&&conflict(e,other.item));
 return '<button type="button" class="tlEvent'+(e.kind==='session'?'':' tlOther')+(maybe(r)?' tlTentative':'')+'" data-do="timeline-event" data-id="'+h(e.id)+'">'+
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
   const body=d.items.map(r=>{
     const b=blocks.get(r),gap=breaks.get(r);
     return '<div class="tlBlock'+(b&&b.items[0]!==r?' tlParallel':'')+'">'+eventRow(r,b,hasNote,icon)+'</div>'+(gap?gapRow(d.date,gap,icon):'');
   }).join('');
   return '<section class="tlDate"><div class="daytitle"><h2>'+dateLabel(d.date,true)+'</h2><span>'+(text?text+' · ':'')+zone+'</span></div>'+
     (body||'<div class="tlOpen">Nothing scheduled '+btn('program','Browse program','text','','forward')+'</div>')+'</section>';
 }).join('');
 return '<div class="timeline">'+overview(days,day,conf,btn)+detail+'</div>';
}
window.PlannerTimelineView=Object.freeze({render});
})();

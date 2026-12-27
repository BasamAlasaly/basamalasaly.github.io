// Timeline coordinates are conference wall-clock minutes. Compute lengths and
// overlaps from instants, since a clock change can skip or repeat an hour.
(() => {
'use strict';
const C=window.TripCore,minute=60000,dayMs=1440*minute;
const dayKey=n=>new Date(n*dayMs).toISOString().slice(0,10);
function dayNumber(date){
 if(typeof date!=='string'||!/^\d{4}-\d\d-\d\d$/.test(date))return NaN;
 const n=Date.parse(date+'T00:00Z')/dayMs;
 return Number.isFinite(n)&&dayKey(n)===date?n:NaN;
}
function time(m){
 if(m===1440)return 'Midnight';
 const hour=Math.floor(m/60);
 return (hour%12||12)+':'+String(m%60).padStart(2,'0')+(hour<12?' AM':' PM');
}
function duration(minutes){
 const h=Math.floor(minutes/60),m=minutes%60;
 return h?h+'h'+(m?' '+m+'m':''):m+'m';
}

function summarize(date,segments){
 // Keep a running frontier so overlapping events, including nested posters,
 // occupy time only once. Point reminders have no duration.
 segments.sort((a,b)=>a.from-b.from||a.to-b.to);
 const blocks=[],gaps=[];
 let busy=0,until=-Infinity;
 for(const {row,from,to} of segments){
   // Keep maybes in chronological order in items. Only confirmed entries
   // define busy blocks, overlap warnings and the edges of free intervals.
   if(row.item.tentative===true)continue;
   const last=blocks[blocks.length-1];
   if(last&&from>until&&row.start>last.end){
     gaps.push({start:last.end,end:row.start,minutes:(from-until)/minute});
   }
   if(from>=until){
     blocks.push({start:row.start,end:row.end,items:[row]});
   }else{
     last.end=Math.max(last.end,row.end);
     last.items.push(row);
   }
   busy+=Math.max(0,to-Math.max(from,until))/minute;
   until=Math.max(until,to);
 }
 return {date,items:segments.map(s=>s.row),blocks,gaps,busy};
}

function build(plans,conf){
 const zone=conf?.zone;
 if(!zone||!Array.isArray(plans))return [];
 let fmt;
 try{
   fmt=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',
     hourCycle:'h23',hour:'2-digit',minute:'2-digit'});
 }catch{return []}
 function local(ms){
   const p=Object.fromEntries(fmt.formatToParts(ms).map(t=>[t.type,t.value]));
   return {day:dayNumber(p.year+'-'+p.month+'-'+p.day),at:+p.hour*60+(+p.minute)};
 }
 const days=new Map();
 function day(n){
   if(!days.has(n))days.set(n,[]);
   return days.get(n);
 }
 // Do not allocate years of empty days for a mistyped date range.
 const first=dayNumber(conf.start),last=dayNumber(conf.end);
 if(last-first<=366)for(let n=first;n<=last;n++)day(n);
 const midnight=n=>C.instant(dayKey(n)+'T00:00',zone);
 for(const item of plans){
   if(!item||item.excludedFromItinerary||typeof item.start!=='string')continue;
   const begin=C.start(item),finish=item.end?C.end(item):begin;
   if(!Number.isFinite(begin)||!Number.isFinite(finish)||finish<begin)continue;
   const a=local(begin),b=local(finish);
   if(!Number.isFinite(a.day)||!Number.isFinite(b.day))continue;
   function marker({day:n,at},ms,endpoint){
     day(n).push({from:ms,to:ms,row:{item,start:at,end:at,point:true,endpoint,continuesBefore:false,continuesAfter:false}});
   }
   if(item.kind==='hotel'){
     marker(a,begin,'checkin');
     if(item.end)marker(b,finish,'checkout');
     continue;
   }
   if(finish===begin){marker(a,begin,'');continue}
   if(b.day-a.day>366)continue;
   // Intervals are half-open. An event ending at midnight belongs to the
   // preceding day only, and checkout is never treated as an overnight block.
   for(let n=a.day;n<=b.day;n++){
     if(n===b.day&&!b.at)break;
     const from=n===a.day?begin:midnight(n),to=n===b.day?finish:midnight(n+1);
     if(!(from<to))continue;
     const start=n===a.day?a.at:0,end=n===b.day?b.at:1440;
     day(n).push({from,to,row:{item,start,end:Math.max(start,end),point:false,endpoint:'',
       continuesBefore:from>begin,continuesAfter:to<finish}});
   }
 }
 return [...days.keys()].sort((a,b)=>a-b).map(n=>summarize(dayKey(n),days.get(n)));
}
window.PlannerTimeline=Object.freeze({build,time,duration});
})();

// A single scroll surface keeps every day on the same conference clock.
// Positions are wall-clock minutes. Zoom never changes the itinerary data.
(()=>{
'use strict';
const DAY=1440,MIN=60,GRIP=76;
const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
const time=m=>window.PlannerTimeline.time(Math.round(m));
function bounds(start,span){
 span=clamp(span,MIN,DAY);
 return {start:clamp(start,0,DAY-span),span};
}
function zoomAt(view,factor,anchor=.5){
 const span=clamp(view.span/factor,MIN,DAY);
 return bounds(view.start+(view.span-span)*anchor,span);
}
function drag(view,part,delta){
 const end=view.start+view.span;
 if(part==='left'){
   const start=clamp(view.start+delta,0,end-MIN);
   return bounds(start,end-start);
 }
 if(part==='right')return bounds(view.start,clamp(view.span+delta,MIN,DAY-view.start));
 return bounds(view.start+delta,view.span);
}
function tickStep(width,span){
 if(span===DAY)return width<145?720:360;
 // Minute labels are wider, especially beside a clamped edge tick.
 const target=span*(span<=360?69:55)/width;
 return [5,10,15,30,60,120,180,240,360,480,720].find(s=>s>=target)||720;
}
function tickLabel(m){
 if(m===720)return 'Noon';
 const mm=m%60;
 return (Math.floor(m/60)%12||12)+(mm?':'+String(mm).padStart(2,'0'):'')+(m>=720&&m<DAY?'p':'a');
}
// Fit a single line of labels under the visible portion of a track. Each
// stamp can slide to either side of its own tick, but never past a neighbor.
function placeTimes(stamps,{start,span},width){
 // A short talk can be narrower than the gap between two labels. Let its
 // ticks fall just inside that gap, keeping both clocks readable.
 const choices=[],gap=9,slack=3;
 for(const stamp of stamps){
   const {minute,level,edge,size}=stamp;
   if(minute<start||minute>start+span||size>width)continue;
   const x=(minute-start)*width/span;
   const rank=level==='inner'?5:level==='change'?4:edge==='end'?1:edge==='start'?2:3;
   choices.push({stamp,x,size,rank});
 }
 // Keep the last finish and first start, then fit other finishes first.
 // Don't fill dense groups with arbitrary internal labels at full scale.
 const finish=choices.findLast(c=>c.stamp.edge==='end'||(c.stamp.edge==='carry'&&c.stamp.minute===DAY));
 const begin=choices.find(c=>c.stamp.edge==='start');
 if(finish)finish.rank=-1;
 if(begin)begin.rank=0;
 const ranked=choices.filter((c,i)=>c.rank!==5||span<=720||
   (i===0||c.x-choices[i-1].x>=c.size)&&(i===choices.length-1||choices[i+1].x-c.x>=c.size));
 ranked.sort((a,b)=>a.rank-b.rank||(a.rank===2?a.x-b.x:b.x-a.x));
 const placed=[];
 function fits(){
   let left=0;
   for(const item of placed){
     left=Math.max(left,item.x-item.size-slack);
     if(left>item.x+slack||left+item.size>width)return false;
     left+=item.size+gap;
   }
   return true;
 }
 for(const item of ranked){
   const index=placed.findIndex(other=>other.x>item.x);
   const i=index<0?placed.length:index;
   placed.splice(i,0,item);
   if(!fits())placed.splice(i,1);
 }
 // Reserve the minimum necessary room for the remaining labels, then
 // center each label on its edge as far as the available space permits.
 let right=width;
 for(let i=placed.length-1;i>=0;i--){
   const item=placed[i];
   item.latest=Math.min(item.x+slack,right-item.size);
   right=item.latest-gap;
 }
 let left=0;
 for(const item of placed){
   item.left=clamp(item.x-item.size/2,left,item.latest);
   left=item.left+item.size+gap;
 }
 return placed;
}
const slider=(part,label)=>'<span class="tlGrip" role="slider" tabindex="0" data-part="'+part+'" aria-label="'+label+'" title="'+label+'"></span>';
const controls='<span class="tlRangeLabel"></span>'+
 '<div class="tlRail" title="Drag either end to zoom or the center to scroll">'+
 '<div class="tlRange">'+slider('left','Adjust start time')+slider('pan','Scroll timeline')+slider('right','Adjust end time')+'</div></div>'+
 '<div class="tlZoomKeys"><button type="button" data-zoom="out" aria-label="Zoom out" title="Zoom out (−)">−</button>'+
 '<button type="button" data-zoom="in" aria-label="Zoom in" title="Zoom in (+)">+</button>'+
 '<button type="button" data-zoom="fit" title="Show all 24 hours">Fit</button></div>';
// Keep the window across filter changes in this tab, scoped to one account
// and conference. No itinerary contents are stored by the zoom controls.
let saved;
const controllers=new WeakMap();
function mount(root,user,conference){
 if(!root)return;
 const chart=root.querySelector('.tlChart'),toolbar=root.querySelector('.tlZoom');
 if(!chart||!toolbar)return;
 toolbar.innerHTML=controls;
 const rail=toolbar.querySelector('.tlRail'),range=toolbar.querySelector('.tlRange');
 const ticks=chart.querySelector('.tlTicks'),label=toolbar.querySelector('.tlRangeLabel');
 const left=range.children[0],pan=range.children[1],right=range.children[2];
 const scale=chart.querySelector('.tlScale');
 const strips=Array.from(chart.querySelectorAll('.tlTimes'),strip=>
   Array.from(strip.children,el=>({el,minute:Number(el.dataset.minute),edge:el.dataset.edge,level:el.dataset.level})));
 let visible=new Set();
 function drawTimes(){
   const next=new Set();
   for(const strip of strips){
     for(const {stamp:{el},x,left} of placeTimes(strip,view,width)){
       next.add(el);
       if(!visible.has(el))el.classList.add('tlShown');
       el.style.setProperty('--tl-offset',(left-x).toFixed(2)+'px');
     }
   }
   for(const el of visible)if(!next.has(el))el.classList.remove('tlShown');
   visible=next;
 }
 let view=saved?.user===user&&saved?.conference===conference?saved.view:bounds(0,DAY);
 let width=0,lastScroll=0,grabbing=null,pinch=null;
 const dismiss=()=>root.dispatchEvent(new Event('timeline-pan',{bubbles:true}));
 function sliderValue(el,min,max,value,text){
   el.setAttribute('aria-valuemin',Math.round(min));
   el.setAttribute('aria-valuemax',Math.round(max));
   el.setAttribute('aria-valuenow',Math.round(value));
   el.setAttribute('aria-valuetext',text);
 }
 function drawBar(){
   const {start,span}=view,end=start+span;
   const step=tickStep(width,span);
   chart.style.setProperty('--tl-grid',(step/DAY*100)+'%');
   const minor=[5,10,15,30,60,120,180,360].find(m=>m<=step&&step%m===0&&m*width/span>=16)||step;
   chart.style.setProperty('--tl-minor',(minor/DAY*100)+'%');
   drawTimes();
   // Keep the first and last visible ticks clear of the two sticky columns.
   // Only render labels inside the window, even at maximum magnification.
   let html='';
   for(let m=Math.ceil(start/step)*step;m<=end;m+=step){
     const x=(m-start)/span*width;
     const shift='clamp('+(-x)+'px,-50%,calc('+(width-x)+'px - 100%))';
     html+='<span style="left:'+(m/DAY*100)+'%;transform:translateX('+shift+')">'+tickLabel(m)+'</span>';
   }
   ticks.innerHTML=html;
   const text=time(start)+' – '+time(end);
   label.textContent=span===DAY?'Full day':text;
   // Reserve space for both grips and the draggable center, even at 24×.
   const travel=rail.clientWidth-GRIP;
   range.style.left=(start/DAY*travel)+'px';
   range.style.width=(GRIP+span/DAY*travel)+'px';
   sliderValue(left,0,end-MIN,start,time(start));
   sliderValue(pan,0,DAY-span,start,text);
   sliderValue(right,start+MIN,DAY,end,time(end));
   saved={user,conference,view};
 }
 function apply(next){
   view=next;
   const extra=Math.round(width*(DAY/view.span-1));
   chart.style.setProperty('--tl-extra',extra+'px');
   chart.scrollLeft=extra?extra*view.start/(DAY-view.span):0;
   lastScroll=chart.scrollLeft;
   drawBar();
 }
 function measure(){
   const available=chart.clientWidth-scale.firstElementChild.offsetWidth-scale.lastElementChild.offsetWidth;
   if(available>0&&width!==available){
     width=available;
     for(const strip of strips)for(const stamp of strip)stamp.size=Math.ceil(stamp.el.getBoundingClientRect().width);
     apply(view);
   }
 }
 measure();
 const observer=new ResizeObserver(()=>{
   if(!root.isConnected){observer.disconnect();return}
   measure();
 });
 observer.observe(chart);
 chart.addEventListener('scroll',()=>{
   if(chart.scrollLeft===lastScroll||view.span===DAY)return;
   lastScroll=chart.scrollLeft;
   dismiss();
   const travel=chart.scrollWidth-chart.clientWidth;
   if(!travel)return;
   view=bounds(chart.scrollLeft/travel*(DAY-view.span),view.span);
   drawBar();
 },{passive:true});
 const anchor=x=>clamp((x-scale.firstElementChild.getBoundingClientRect().right)/width,0,1);
 function zoom(key){
   dismiss();
   apply(key==='fit'?bounds(0,DAY):zoomAt(view,key==='in'?2:.5));
 }
 toolbar.addEventListener('click',e=>{
   const key=e.target.closest('[data-zoom]')?.dataset.zoom;
   if(key)zoom(key);
 });
 root.addEventListener('keydown',e=>{
   if(e.ctrlKey||e.metaKey||e.altKey||e.target.closest('.tlPeek'))return;
   const key=e.key,part=e.target.dataset.part;
   if(key==='+'||key==='='||key==='-'||key==='0'){
     e.preventDefault();
     zoom(key==='0'?'fit':key==='-'?'out':'in');
   }else if(part&&['ArrowLeft','ArrowRight','Home','End'].includes(key)){
     e.preventDefault();
     const increment=e.shiftKey?60:part==='pan'?view.span/10:15;
     apply(drag(view,part,key==='Home'?-DAY:key==='End'?DAY:key==='ArrowLeft'?-increment:increment));
   }
 });
 rail.addEventListener('pointerdown',e=>{
   if(e.button!==0||grabbing)return;
   dismiss();
   const part=e.target.dataset.part||'pan';
   const travel=rail.clientWidth-GRIP;
   if(travel<=0)return;
   if(!range.contains(e.target)){
     const center=(e.clientX-rail.getBoundingClientRect().left-GRIP/2)/travel*DAY;
     apply(bounds(center-view.span/2,view.span));
   }
   grabbing={id:e.pointerId,x:e.clientX,view,part,travel};
   rail.setPointerCapture(e.pointerId);
   rail.classList.add('tlDragging');
 });
 rail.addEventListener('pointermove',e=>{
   if(grabbing?.id!==e.pointerId)return;
   apply(drag(grabbing.view,grabbing.part,(e.clientX-grabbing.x)*DAY/grabbing.travel));
 });
 rail.addEventListener('lostpointercapture',()=>{grabbing=null;rail.classList.remove('tlDragging')});
 rail.addEventListener('dblclick',()=>zoom('fit'));
 function wheel(e){
   const overRail=rail.contains(e.target);
   const vertical=Math.abs(e.deltaY)>Math.abs(e.deltaX);
   if(vertical&&(e.altKey||e.ctrlKey||overRail&&!e.shiftKey)){
     e.preventDefault();
     dismiss();
     const delta=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?width:1);
     const factor=Math.exp(clamp(-delta*(e.ctrlKey ? .01 : .004),-.75,.75));
     apply(zoomAt(view,factor,overRail ? .5 : anchor(e.clientX)));
   }else if(overRail||e.shiftKey){
     const dx=e.deltaX||e.deltaY;
     if(dx&&view.span<DAY){
       e.preventDefault();
       chart.scrollLeft+=dx*(e.deltaMode===1?16:1);
     }
   }
   // Unmodified horizontal trackpad movements and finger swipes are native.
 }
 chart.addEventListener('wheel',wheel,{passive:false});
 rail.addEventListener('wheel',wheel,{passive:false});
 function fingers(e){
   const [a,b]=e.touches;
   return {distance:Math.max(2,Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY)),at:anchor((a.clientX+b.clientX)/2)};
 }
 chart.addEventListener('touchstart',e=>{
   if(e.touches.length!==2)return;
   dismiss();
   pinch={...fingers(e),view};
 },{passive:true});
 chart.addEventListener('touchmove',e=>{
   if(!pinch||e.touches.length!==2)return;
   if(e.cancelable)e.preventDefault();
   const {distance,at}=fingers(e);
   const span=clamp(pinch.view.span*pinch.distance/distance,MIN,DAY);
   apply(bounds(pinch.view.start+pinch.at*pinch.view.span-at*span,span));
 },{passive:false});
 for(const name of ['touchend','touchcancel'])chart.addEventListener(name,()=>{pinch=null});
 // Safari on a Mac reports trackpad magnification as a gesture rather
 // than a wheel event. Two-finger touch is already handled above.
 let gesture=null;
 chart.addEventListener('gesturestart',e=>{
   if(pinch)return;
   e.preventDefault();
   dismiss();
   gesture={view,at:e.clientX?anchor(e.clientX):.5};
 });
 chart.addEventListener('gesturechange',e=>{
   if(!gesture||pinch||!(e.scale>0))return;
   e.preventDefault();
   apply(zoomAt(gesture.view,e.scale,gesture.at));
 });
 chart.addEventListener('gestureend',()=>{gesture=null});
 // Pager and keyboard navigation can move past the visible hours.
 controllers.set(chart,button=>{
   if(view.span===DAY)return;
   const box=button.getBoundingClientRect(),l=scale.firstElementChild.getBoundingClientRect().right;
   if(box.right>l+1&&box.left<l+width-1)return;
   const mid=(box.left+box.right)/2-ticks.getBoundingClientRect().left;
   apply(bounds(mid/ticks.offsetWidth*DAY-view.span/2,view.span));
 });
}
const reveal=button=>controllers.get(button.closest('.tlChart'))?.(button);
window.PlannerTimelineZoom=Object.freeze({mount,reveal,bounds,zoomAt,drag,tickStep,tickLabel,placeTimes});
})();

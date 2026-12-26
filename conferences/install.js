// Loaded before the planner so a browser's one-use install prompt isn't lost
// while the user signs in. No account information or browser details are saved.
(()=>{
'use strict';
const nav=window.navigator||{},ua=nav.userAgent||'';
const os=nav.userAgentData?.platform||nav.platform||'';
const device=os+' '+ua;
const ipad=/iPad/.test(device)||(/Mac/.test(os)&&nav.maxTouchPoints>1);
const platform=ipad||/iPhone|iPod|\biOS\b/.test(device)?'ios':/Android/i.test(device)?'android':
  /Mac/.test(device)?'mac':/Win/.test(device)?'windows':'other';
const webview=/; wv\)|FBAN|FBAV|Instagram|Line\/|GSA\/|TikTok|MicroMessenger|LinkedInApp/i.test(ua)||
  (platform==='ios'&&/AppleWebKit/.test(ua)&&!/Safari|CriOS|FxiOS|EdgiOS/.test(ua));
const edge=/Edg(?:e|A)?\//.test(ua),firefox=/Firefox\//.test(ua),chrome=/Chrome\/|Chromium\//.test(ua);
const available=/^https?:$/.test(window.location?.protocol)&&window.isSecureContext!==false;
const key='planner:install:hidden:'+(window.location?.pathname||'').replace(/index\.html$/,'');
const observers=new Set();
let deferred=null,busy=false,confirmed=false,dismissed=false,accepted=false;
try{dismissed=window.localStorage.getItem(key)==='1'}catch{}

// Display mode shows where the app is running. It doesn't prove a new install.
// Fullscreen alone can also mean a normal browser tab in presentation mode.
const modes=['standalone','window-controls-overlay','minimal-ui']
  .map(mode=>window.matchMedia?.('(display-mode: '+mode+')')).filter(Boolean);
const standalone=()=>nav.standalone===true||modes.some(m=>m.matches);
const addHome='Add to Home Screen',installApp='Install App';
function guide(label,rows,hint='',openInBrowser=false){
  return {label,title:label,steps:rows.map(row=>row[1]),icons:rows.map(row=>row[0]),hint,openInBrowser};
}
// Use device information only to choose manual instructions. The browser
// decides whether an actual installation prompt is available.
function instructions(){
  if(platform==='ios'){
    const safari=/Safari/.test(ua)&&!/CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo/.test(ua)&&!webview;
    return guide(addHome,[
      ...(webview?[['open','Open this page in Safari.']]:[]),
      ['share',!safari&&!webview?'Tap Share in your browser.':'Tap Share in Safari. If it’s hidden, open the page menu first.'],
      ['plus',ipad?'Tap View More if needed, then Add to Home Screen.':'Choose Add to Home Screen.'],
      ['check','Turn on Open as Web App if shown, then tap Add.']
    ],safari?'If the option is missing, scroll down to Edit Actions and add it.':
      'If you can’t find the option, open the planner in Safari and tap Share.',webview);
  }
  if(platform==='android'){
    if(!webview&&firefox)return guide(installApp,[
      ['menu','Open the three-dot menu in Firefox.'],['download','Tap Install.'],
      ['check','Place the icon on your Home Screen or tap Add automatically.']
    ]);
    if(!webview&&/SamsungBrowser\//.test(ua))return guide(addHome,[
      ['menu','Open the Samsung Internet menu.'],['plus','Choose Add page to, then Home screen.'],
      ['check','Tap Add to confirm.']
    ]);
    const external=webview||edge||!chrome||/OPR\//.test(ua);
    return guide(installApp,[
      ...(external?[['open','Open this page in Chrome.']]:[]),
      ['menu','Tap the three-dot menu in Chrome.'],
      ['plus','Choose Install and create shortcut or Add to Home screen.'],
      ['check','Tap Install or Add to confirm.']
    ],'If only a shortcut is available, you can still open the planner from your Home Screen.',external);
  }
  if(platform==='mac'&&(!chrome&&!edge||webview)){
    const external=webview||!/Version\/.*Safari\//.test(ua);
    return guide('Add to Dock',[
      ...(external?[['open','Open this page in Safari.']]:[]),
      ['menu','In Safari, open the File menu.'],['plus','Choose Add to Dock.'],
      ['check','Check the name and click Add.']
    ],'Requires macOS Sonoma 14 or later. On older Macs, use a bookmark instead.',external);
  }
  if(!webview&&edge)return guide(installApp,[
    ['menu','Open the three-dot menu in Edge.'],['plus','Choose More tools, then Apps.'],
    ['download','Choose Install this site as an app and confirm.']
  ],'You can also use the install icon in the address bar if it appears.');
  if(!webview&&chrome&&!/OPR\//.test(ua))return guide(installApp,[
    ['menu','Open the three-dot menu in Chrome.'],['plus','Choose Cast, save, and share.'],
    ['download','Select Install page as app and confirm.']
  ],'You can also use the install icon in the address bar if it appears.');
  if(!webview&&platform==='windows'&&firefox)return guide('Pin to Taskbar',[
    ['plus','Click the web apps button in the Firefox address bar.'],
    ['check','If asked to pin the app to the taskbar, click Yes.']
  ],'If the web apps button is missing, try an updated version of Firefox or use Edge.');
  return guide('Save Shortcut',[
    ...(webview?[['open','Open this page in your browser.']]:[]),
    ['menu','Open your browser’s menu and look for Install app.'],
    ['star','If you don’t see it, bookmark the planner for quick access.']
  ],'',webview);
}
function state(){
  const launched=standalone(),installed=launched||confirmed;
  const canPrompt=available&&!installed&&!busy&&!!(deferred||typeof nav.install==='function');
  const help=instructions();
  return {...help,label:canPrompt?installApp:help.label,platform,available,canPrompt,busy,dismissed,
    standalone:launched,installed,show:available&&!installed&&!accepted&&!dismissed};
}
function emit(event='change'){
  const snapshot=state();
  for(const fn of observers)fn(event,snapshot);
}
function subscribe(fn){
  observers.add(fn);
  return ()=>observers.delete(fn);
}
function dismiss(){
  dismissed=true;
  try{window.localStorage.setItem(key,'1')}catch{}
  emit();
}
function confirm(){
  if(confirmed)return;
  confirmed=true;deferred=null;
  emit('confirmed');emit();
}
// No await before prompt()/install(). Both require a direct user gesture.
async function request(){
  if(busy)return 'busy';
  const current=state();
  if(current.installed)return 'installed';
  if(!current.canPrompt)return 'guide';
  const event=deferred;
  deferred=null;busy=true;
  try{
    const result=event?event.prompt():nav.install();
    if(!event&&typeof result?.then!=='function')return 'guide';
    emit('prompt');emit();
    if(event){
      const outcome=(await result)?.outcome??(await event.userChoice)?.outcome;
      if(outcome==='dismissed'){emit('dismissed');return 'dismissed'}
      if(outcome!=='accepted')return confirmed?'installed':'guide';
    }else{
      await result;
    }
    accepted=true;
    emit('accepted');
    // navigator.install resolves on success. Accepting a legacy prompt alone
    // is not a second confirmation. Wait for the browser's appinstalled event.
    if(!event)confirm();
    return confirmed?'installed':'accepted';
  }catch(error){
    if(confirmed)return 'installed';
    if(error?.name==='AbortError'){emit('dismissed');return 'dismissed'}
    return 'guide';
  }finally{busy=false;emit()}
}
if(available){
  window.addEventListener('beforeinstallprompt',event=>{
    if(typeof event.prompt!=='function')return;
    event.preventDefault();
    if(confirmed||standalone())return;
    deferred=event;accepted=false;
    emit();
  });
  window.addEventListener('appinstalled',confirm);
  window.addEventListener('storage',event=>{
    if(event.key!==key&&event.key!==null)return;
    dismissed=event.newValue==='1';emit();
  });
  for(const mode of modes)mode.addEventListener?.('change',()=>emit());
}
window.TripInstall=Object.freeze({state,dismiss,request,subscribe});
})();

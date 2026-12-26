/* Standalone, review-first conference and itinerary importer. No writes until approval. */
(() => {
  'use strict';
  const str = value => typeof value === 'string' ? value.trim() : '';
  const esc = value => String(value ?? '').replace(/[<>&"']/g, ch => ({
    '<':'&lt;', '>':'&gt;', '&':'&amp;', '"':'&quot;', "'":'&#39;'
  })[ch]);
  const textFields = (obj, keys) => Object.fromEntries(keys.map(k => [k, str(obj?.[k])]));
  const confKeys = ['title','location','start','end','zone'];
  const itemKeys = [...confKeys,'id','kind','endZone','detail','authors','description','session','link'];
  const kinds = ['session','flight','hotel','activity','other'];
  const kindTitle = {session:'Session',flight:'Flight',hotel:'Hotel',activity:'Activity',other:'Other'};
  const zoneList = ['UTC', ...new Set([...(Intl.supportedValuesOf?.('timeZone') || []),
    'America/New_York','America/Los_Angeles','America/Chicago','America/Denver','Pacific/Honolulu'])];
  const formats = new Map();
  const validDate = value => {
    if (!/^\d{4}-\d\d-\d\d$/.test(value)) return false;
    const d = new Date(value + 'T00:00Z');
    return Number.isFinite(d.getTime()) && d.toISOString().slice(0,10) === value;
  };
  const validLocal = val => validDate(val?.slice(0,10)) && /^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d$/.test(val);
  function formatter(zone) {
    if (!zone || (!zone.includes('/') && zone!=='UTC')) return null;
    try {
      if (!formats.has(zone)) formats.set(zone,new Intl.DateTimeFormat('en-US',{
        timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'
      }));
      return formats.get(zone);
    } catch { return null; }
  }
  // Resolve wall clocks independently at both ends of an itinerary leg. Fail closed
  // for nonexistent local times at the spring transition.
  function instant(local, zone) {
    const fmt = formatter(zone);
    if (!fmt || !validLocal(local)) return NaN;
    const wall = Date.parse(local+'Z');
    let t = wall;
    for (let i=0; i<4; i++) {
      const p = Object.fromEntries(fmt.formatToParts(t).map(({type,value})=>[type,value]));
      const delta = wall - Date.parse(p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute+'Z');
      if (delta === 0) return t;
      t += delta;
    }
    return NaN;
  }
  function validLink(link) {
    try {
      const u = new URL(link);
      return /^https?:$/.test(u.protocol) && !u.username && !u.password;
    } catch { return false; }
  }
  // A second pass catches labeled codes and personal ticket links in text
  // from calendars or model output. Unlabeled text still needs user review.
  function privateBookingLink(url) {
    return /[/?&#](?:(?:booking|reservation|ticket|voucher|confirmation|manage)(?:s|[_-]?(?:id|ref|code))?|(?:token|signature|auth|secret|key|code|pin|pass|sig))(?:[=/?&#]|$)/i.test(url);
  }
  function bookingText(value) {
    return value.replace(/\b(?:booking|reservation|confirmation|ticket|voucher)\s*(?:(?:code|number|reference|ref|locator|id|no\.?)\s*[:#=-]?|[:#])\s*[a-z0-9][\w-]{2,}/gi,'[code omitted]')
      .replace(/https?:\/\/[^\s]+/gi,url=>privateBookingLink(url)?'[private link omitted]':url);
  }

  function cleanRow(source, conf, existing = []) {
    const id = str(source?.id), current = id && existing.find(e=>e.id===id);
    const row = textFields({...current, ...source}, itemKeys);
    if (conf) row.kind = 'session';
    else if (!kinds.includes(row.kind)) row.kind = '';
    if (conf) row.zone ||= conf.zone;
    if (row.kind==='activity') {
      if (privateBookingLink(row.link)) row.link='';
      for (const key of ['title','location','description','detail','authors','session']) row[key]=bookingText(row[key]);
    }
    if (row.kind && row.kind !== 'flight') row.endZone ||= row.zone;
    return row;
  }
  function confProblem(c) {
    if (!c.title) return 'What is the conference called?';
    if (!c.location) return 'Where will it take place? Enter a city, venue or “Online”.';
    if (!validDate(c.start) || !validDate(c.end)) return 'Which dates does the conference cover?';
    if (c.end < c.start) return 'Check the order of the conference dates.';
    if (!formatter(c.zone)) return 'Which time zone applies? Choose a city or UTC.';
    return '';
  }
  function rowProblem(r, existing, mode) {
    if (r.id && (mode!=='edit' || !existing.some(x=>x.id===r.id && x.kind===r.kind))) return 'The proposed update does not match an existing entry. Remove this row and retry.';
    if (mode==='edit' && !r.id) return 'Select an existing entry to update.';
    if (mode==='activity' && r.kind!=='activity') return 'Use Add travel for flights or stays. Only activities and reservations belong here.';
    if (!kinds.includes(r.kind) || (mode!=='conference' && r.kind==='session')) return 'What type of entry is this?';
    if (!r.title) return r.kind==='flight' ? 'What is the airline and flight number?' : 'What is the name of this entry?';
    if (!r.location && r.kind==='activity') return 'Where will you go? Add the venue, address or meeting point.';
    if (!r.location && ['flight','hotel'].includes(r.kind)) return r.kind==='flight' ? 'Which airports are you flying between?' : 'Where is the hotel?';
    if (!validLocal(r.start)) return 'When does this start? Include the local date and time.';
    if (!formatter(r.zone)) return 'Which time zone applies at the start? Choose a city or UTC.';
    const start = instant(r.start,r.zone);
    if (!Number.isFinite(start)) return 'Check the start time. It falls in a clock change.';
    if (r.link && !validLink(r.link)) return 'Use a full http or https link, or clear the link field.';
    if (r.kind==='activity' && privateBookingLink(r.link)) return 'This optional field accepts public venue links only.';
    if (['session','activity'].includes(r.kind) && !r.end) return '';
    if (!validLocal(r.end)) return 'When does this end? Include the local date and time.';
    if (!formatter(r.endZone)) return 'Which time zone applies at the end? Choose a city or UTC.';
    const end = instant(r.end,r.endZone);
    if (!Number.isFinite(end)) return 'Check the end time. It falls in a clock change.';
    return end <= start ? 'The end must be after the start. Check the dates and both time zones.' : '';
  }

  // Local iCalendar import. Unknown zones and untimed events remain editable.
  function parseICS(raw, session) {
    const lines=raw.replace(/\r\n?/g,'\n').replace(/\n[ \t]/g,'').split('\n');
    const unescape = s => s.replace(/\\([nN,;\\])/g,(_,ch)=>/[nN]/.test(ch)?'\n':ch);
    let event = null, nested=0, title='', zone='', skipped=0;
    const events=[];
    function clock(value, params) {
      const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(?:\d{2})?(Z?)$/.exec(value);
      const tz = m?.[6] ? 'UTC' : (params.match(/;TZID="?([^";]+)"?/i)?.[1] || zone);
      return {time:m ? m[1]+'-'+m[2]+'-'+m[3]+'T'+m[4]+':'+m[5] : '',tz};
    }
    for (const line of lines) {
      if (/^BEGIN:VEVENT$/i.test(line)) {event={extra:[],attendees:[],kind:session?'session':'other'};nested=0;continue;}
      if (/^END:VEVENT$/i.test(line) && event) {
        const {extra, attendees, ...e}=event;
        if (!e.cancelled) {
          if (!e.authors && attendees.length) e.authors = [...new Set(attendees)].join(', ');
          e.detail = extra.join('\n');
          events.push(e);
        } else skipped++;
        event=null;continue;
      }
      if (event && /^BEGIN:/i.test(line)) {nested++;continue;}
      if (event && /^END:/i.test(line)) {nested--;continue;}
      const first=line.indexOf(':');
      if (first<=0 || nested) continue;
      const params=line.slice(0,first);
      const key=params.split(';')[0].toUpperCase();
      const value=unescape(line.slice(first+1)).trim();
      if (!event) {
        if (key==='X-WR-CALNAME' || key==='NAME') title ||= value;
        if (key==='X-WR-TIMEZONE') zone=value;
        continue;
      }
      if (key==='SUMMARY') event.title=value;
      else if (key==='LOCATION') event.location=value;
      else if (key==='DESCRIPTION') event.description=value;
      else if (key==='CATEGORIES') event.session=value;
      else if (key==='URL' && validLink(value)) event.link=value;
      else if (key==='STATUS' && value==='CANCELLED') event.cancelled=true;
      else if (key==='DTSTART' || key==='DTEND') {
        const {time,tz}=clock(value,params), start=key==='DTSTART';
        event[start?'start':'end']=time;
        event[start?'zone':'endZone']=tz;
        if (!time) event.extra.push(key+' · '+value);
      } else if (key==='ATTENDEE' || key==='ORGANIZER') {
        const name=params.match(/;CN="?([^";]+)"?/i)?.[1];
        if (name) event.extra.push((key==='ORGANIZER'?'Organizer':'Attendee')+' · '+name);
      } else if (/^X-.*(?:SPEAKERS?|AUTHORS?|PRESENTERS?)$/.test(key)) event.attendees.push(value);
      else if (key==='RRULE') { event.extra.push('Recurrence rule · '+value); skipped++; }
      else if (/^(?:COMMENT|CONTACT|RESOURCES|X-TRACK|X-SESSION|X-AFFILIATION|X-ABSTRACT|X-MODERATOR|URL|DURATION)$/.test(key)) event.extra.push(key+' · '+value);
    }
    if (!events.length) throw Error('This calendar has no active events to import.');
    const dates = events.flatMap(e=>[e.start,e.end]).filter(validLocal).map(t=>t.slice(0,10)).sort();
    return {conference:session?{title,zone:zone||events[0].zone,start:dates[0],end:dates.at(-1)}:null,
      items:events,questions:skipped?['Canceled events and repeat occurrences were skipped. Check the listed dates.']:[]};
  }
  function parseData(s, session) {
    s=s.trim();
    if (/^BEGIN:VCALENDAR/i.test(s)) return parseICS(s,session);
    let data;
    try { data=JSON.parse(s); }
    catch { throw Error('Use a valid iCalendar (.ics) or planner JSON file. You can also enter details by hand.'); }
    const items = Array.isArray(data) ? data : data?.items || data?.events;
    if (!Array.isArray(items) || items.some(x=>!x || typeof x!=='object' || Array.isArray(x))) throw Error('Expected a list of entries or a JSON object containing items.');
    const supplied=value=>Array.isArray(value)?value.map(v=>str(v?.name || v)).filter(Boolean).join(', '):str(value);
    const prepared=items.map(e=>{
      if(!session)return e;
      const extra=['organizers','moderators','chairs','affiliations'].map(k=>
        supplied(e[k])?k[0].toUpperCase()+k.slice(1)+' · '+supplied(e[k]):'');
      return {...e,authors:supplied(e.authors)||supplied(e.speakers),session:str(e.session)||str(e.track),
        description:str(e.description)||str(e.abstract),link:str(e.link)||str(e.url),
        detail:[str(e.detail),...extra].filter(Boolean).join('\n')};
    });
    return {conference:session?(data.conference||data):null,items:prepared,questions:[]};
  }
  function localSources(inputs,mode,existing) {
    const isConf=mode==='conference', c={}, items=[], questions=[];
    for(const raw of inputs) {
      const part=parseData(raw,isConf);
      const cf=textFields(part.conference,confKeys);
      for(const k of confKeys) if (cf[k] && (!c[k] || (k==='start' && cf[k]<c[k]) || (k==='end' && cf[k]>c[k]))) c[k]=cf[k];
      for (const e of part.items) {
        const activity=mode==='activity' || e.kind==='activity' || (mode==='edit' && existing[0]?.kind==='activity');
        if (mode==='edit' && e.kind==='activity' && existing[0]?.kind!=='activity') throw Error('Select the saved activity before updating this reservation.');
        if (activity && ['flight','hotel','session'].includes(e.kind)) throw Error('Use Add travel for flights and stays, or add a conference for sessions.');
        if (!activity) items.push({...e,id:''});
        else {
          const row={...e,id:'',kind:'activity'};
          const address=[str(e.venue),str(e.address)].filter(Boolean).join(', ');
          if (!row.location && address) row.location=address;
          if (!row.title && e.restaurant) row.title=str(e.restaurant);
          items.push(row);
        }
      }
      questions.push(...part.questions);
    }
    if (mode==='edit') {
      if (existing.length!==1 || items.length!==1) throw Error('Select a single existing entry and one replacement to update.');
      items[0]={...existing[0],...items[0],id:existing[0].id,kind:existing[0].kind};
    }
    return {items,conference:isConf?c:null,reply:'Imported on this device. Check the details, especially locations and local times.',questions};
  }
  // A local, unambiguous reschedule moves the whole activity. Keep an
  // unknown end blank. More complex requests go to the assistant or editor.
  function moveActivity(message,item) {
    if (!validLocal(item.start) || (item.end && (!validLocal(item.end) ||
        (item.endZone && item.endZone!==item.zone)))) return null;
    const match=message.trim().match(/^(?:please\s+)?(?:move|change|shift|reschedule|set)\s+(?:(?:my|the|our)\s+)?(?:dinner|lunch|breakfast|brunch|reservation|booking|tour|activity|it)\s+(?:to\s+(\d{1,2})(?::(\d\d))?\s*([ap]m)?|(\d+)\s*(minutes?|mins?|hours?|hrs?)\s+(earlier|later))[.!]?$/i);
    if (!match) return null;
    let minutes;
    if (match[1]) {
      let h=Number(match[1]);
      if (match[3]) {
        if (h<1 || h>12) return null;
        h=h%12+(/^p/i.test(match[3])?12:0);
      } else if (!match[2] || h>23) return null;
      if (Number(match[2])>59) return null;
      minutes=(h-Number(item.start.slice(11,13)))*60+Number(match[2]||0)-Number(item.start.slice(14));
    } else {
      minutes=Number(match[4])*(/^h/i.test(match[5])?60:1)*(/^earlier$/i.test(match[6])?-1:1);
    }
    if (!minutes) return null;
    const shift=local=>{
      const date=new Date(Date.parse(local+'Z')+minutes*60000);
      return Number.isFinite(date.getTime())?date.toISOString().slice(0,16):'';
    };
    const start=shift(item.start),end=item.end?shift(item.end):'';
    if (!validLocal(start) || (item.end && !validLocal(end))) return null;
    return {conference:null,items:[{...item,start,end}],questions:[],
      reply:'Move '+item.title+' to '+start.replace('T',' ')+'? This changes your planner only. Confirm the time with the venue.'};
  }
  function adjustTime(message,existing) {
    if (existing.length===1 && existing[0].kind==='activity') return moveActivity(message,existing[0]);
    const candidates=existing.filter(e=>e.kind==='hotel');
    if (candidates.length!==1 || !validLocal(candidates[0].end)) return null;
    const item=candidates[0];
    if (!/check[ -]?out|extend|late[r]?|extra|more/i.test(message)) return null;
    const later=message.match(/(?:by\s+|\+\s*|another\s+|extra\s+|\b)(\d+(?:\.\d+)?)\s*(?:more\s+|extra\s+)?(hours?|hrs?|h|minutes?|mins?)\b/i);
    const exact=message.match(/(?:to|at)\s+(\d{1,2})(?::(\d\d))?\s*([ap]\.?m\.?)?\s*[.!?]?$/i);
    let end='';
    if (later && !/\b(?:earlier|shorter|less|before|reduce|shorten|do not|don.t)\b|[-−]\s*\d/i.test(message)) {
      const date=new Date(Date.parse(item.end+'Z')+Math.round(Number(later[1])*(/^h/i.test(later[2])?60:1))*60000);
      if (Number.isFinite(date.getTime())) end=date.toISOString().slice(0,16);
    } else if (exact && (exact[3] || exact[2])) {
      let h=Number(exact[1]);
      if(exact[3] && h>=1 && h<=12) h=h%12+(/^p/i.test(exact[3])?12:0);
      else if (exact[3]) return null;
      end=item.end.slice(0,11)+String(h).padStart(2,'0')+':'+(exact[2]||'00');
    }
    if (!validLocal(end) || end===item.end) return null;
    return {conference:null,items:[{...item,end}],reply:'Proposed checkout change from '+item.end.replace('T',' ')+' to '+end.replace('T',' ')+'. This updates your planner only. Confirm any reservation change with the hotel.',questions:[]};
  }

  const types={pdf:'application/pdf',png:'image/png',jpeg:'image/jpeg',jpg:'image/jpeg',webp:'image/webp',
    csv:'text/csv',txt:'text/plain',md:'text/markdown',ics:'text/calendar',json:'application/json'};
  const fileType=f=>types[f.name.split('.').at(-1).toLowerCase()]||f.type;
  const localFile=f=>['text/calendar','application/json'].includes(fileType(f));
  function encode(f) {
    return new Promise((resolve,reject)=>{
      const reader = new FileReader();
      reader.onload=()=>resolve({name:f.name,type:fileType(f),data:reader.result.split(',')[1]});
      reader.onerror=reader.onabort=()=>reject(Error('Could not read '+f.name+'. Please choose the file again.'));
      reader.readAsDataURL(f);
    });
  }
  function field(key, label, value, type='text', full=false) {
    if(type==='zone')label='<span class="zoneLabel">'+label+'<small data-utc="'+key+'" aria-live="polite"></small></span>';
    const attrs='data-key="'+key+'"'+(type==='zone'?' list="ta-zones" placeholder="City or UTC" autocomplete="off"':'');
    const control=type==='area'
      ? '<textarea '+attrs+' rows="3">'+esc(value)+'</textarea>'
      : '<input type="'+(type==='zone'?'text':type)+'" '+attrs+' value="'+esc(value)+'">';
    return '<label class="ta-field'+(full?' ta-wide':'')+'">'+label+control+'</label>';
  }
  function brief(row) {
    const fmt=(value,zone)=>value ? value.replace('T',' ')+(zone?' · '+zone:'') : 'Time needed';
    return fmt(row.start,row.zone)+(row.end?'  →  '+fmt(row.end,row.endZone):'');
  }
  const svg=path=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" aria-hidden="true"><path d="'+path+'"/></svg>';
  const clip=svg('M21 11 12 20a6 6 0 0 1-8-9l9-9a4 4 0 0 1 6 6L9 18a2 2 0 0 1-3-3l9-9');
  const arrow=svg('M12 20V4m-7 7 7-7 7 7');
  const cross=svg('M6 6l12 12m-12 0L18 6');
  let current=null;
  function open({mode, conference=null, items=[], ask=null, commit, manual}) {
    if (current?.open && current.isConnected!==false) { current.focus();return; }
    const session=mode==='conference', edit=mode==='edit', online=typeof ask==='function';
    const existing=items.map(x=>textFields(x,itemKeys));
    const hotel=edit && existing.length===1 && existing[0].kind==='hotel';
    const activity=mode==='activity', moving=edit && existing.length===1 && existing[0].kind==='activity';
    const title=session?'Add a conference':moving?'Update activity':edit?'Update itinerary':activity?'Add activities':'Add travel';
    const intro=session?'Import a conference program from a public link or a set of files.':edit?
      'Tell me what changed. You can attach a revised confirmation.':activity?
      'Add restaurant reservations, tours or tickets. Upload several bookings or screenshots together, or type the details.':
      'Add flights, stays and activities together, even if a booking spans several screenshots.';
    const offline=session?'Import an iCalendar or planner JSON file, or enter the program manually.':
      hotel?'Try “Extend checkout by 3 hours” or edit the reservation by hand.':
      moving?'Try “Move dinner to 7:30 pm” or edit the activity by hand.':
      activity?'Import a calendar or planner JSON file, or enter a reservation manually.':
      'Import an iCalendar or planner JSON file, or enter a booking manually.';
    const d=document.createElement('dialog');
    current=d;d.className='assistant'; d.setAttribute('aria-labelledby','ta-heading');
    document.body.append(d);
    const get=s=>d.querySelector(s);
    d.innerHTML=
      '<div class="ta-top"><div><p class="ta-kicker">Trip assistant</p><h2 id="ta-heading">'+title+'</h2></div>'+
      '<button type="button" class="ta-x" aria-label="Close assistant" data-ta="close">'+cross+'</button></div>'+
      '<div class="ta-scroll"><div class="ta-intro"><p>'+ (online ? intro : offline) +'</p>'+
      (edit&&existing.length===1?'<p class="ta-current"><b>'+esc(existing[0].title)+'</b><br>'+esc(brief(existing[0]))+'</p>':'')+
      (!online?'<p class="ta-fine">AI is unavailable here. PDF, screenshot and web imports require the connected assistant.</p>':'')+
      '</div><div class="ta-log" role="log" aria-live="polite"></div>'+
      '<div class="ta-draft" hidden></div>'+
      '<div class="ta-issue" role="alert" hidden></div>'+
      '<form class="ta-compose">'+
      '<div class="ta-slot">'+
      (session && online ? '<input type="url" aria-label="Public conference schedule URL" placeholder="https://…  Public schedule link" id="ta-url" autocomplete="off">':'')+
      '<div class="ta-files"></div>'+
      '<textarea rows="2" id="ta-input" aria-label="Message to trip assistant" placeholder="'+
         (hotel?'Extend checkout by 3 hours…':moving?'Move dinner to 7:30 pm…':online?(activity?'Paste reservations or describe your plans…':session?'Paste a schedule or add instructions…':'Paste itinerary details or describe a change…'):'Paste iCalendar or planner JSON…')+'"></textarea>'+
      '<div class="ta-compose-actions"><input type="file" hidden multiple accept="'+
      (online?'.pdf,.jpg,.jpeg,.png,.webp,.txt,.csv,.md,':'')+'.ics,.json" id="ta-files">'+
      '<button type="button" class="ta-upload" data-ta="file"'+(online?' aria-describedby="ta-privacy"':'')+'>'+clip+'Attach files</button>'+
      '<button type="submit" class="ta-send"'+(online?' aria-describedby="ta-privacy"':'')+'>'+arrow+'<span>'+(online?'Send':'Review')+'</span></button></div></div>'+
      (online?'<details class="uploadWarning"><summary id="ta-privacy">Upload at your own risk<span aria-hidden="true">i</span></summary>'+
        '<p>AI requests send your message, files and relevant trip details to OpenAI. Sharing for model training is off. OpenAI may keep safety logs.</p>'+
        '<p>The planner saves only the details you approve. It does not keep the source files. <a href="info.html#ai-imports" target="_blank" rel="noopener noreferrer">OpenAI data use and retention</a></p></details>':
        '<p class="ta-fine">iCalendar and JSON import runs on this device. No information is sent to AI.</p>')+'</form>'+
      '<datalist id="ta-zones">'+(window.TripCore?'':zoneList.map(z=>'<option value="'+esc(z)+'"></option>').join(''))+'</datalist></div>'+
      '<div class="ta-foot"><button type="button" data-ta="manual" class="ta-link">'+(edit?'Edit manually':'Enter manually')+'</button>'+
      '<span class="ta-count" role="status"></span><button type="button" data-ta="save" class="ta-primary" hidden>Save</button></div>';
    const scroll=get('.ta-scroll'), log=get('.ta-log'), draft=get('.ta-draft'), issue=get('.ta-issue');
    const prompt=get('#ta-input'),url=get('#ta-url'),upload=get('#ta-files'),send=get('.ta-send'),save=get('[data-ta="save"]');
    let files=[], messages=[], proposed=null,busy=false,saving=false,confirmed=false;
    const notice=text=>{
      issue.hidden=!text;issue.textContent=text;
      if(text)issue.scrollIntoView({block:'nearest'});
    };
    function clear() {files=[];messages=[];proposed=null; d.remove();if(current===d)current=null;}
    function close(force=false) {
      if (saving) return false;
      if (!force && !confirmed && (proposed || messages.length || files.length || prompt.value || url?.value || busy) &&
        !window.confirm('Discard this unsaved draft? Your saved itinerary will stay unchanged.')) return false;
      d.close();clear();return true;
    }
    d.addEventListener('cancel',ev=>{ev.preventDefault();close();});
    d.addEventListener('close',clear,{once:true});
    function setBusy(on,write=false) {
      busy=on;saving=on&&write;
      d.querySelectorAll('input,textarea,select,button').forEach(el=>{el.disabled=on && (saving||el.dataset.ta!=='close');});
      get('.ta-compose').setAttribute('aria-busy',String(on));
      get('.ta-send span').textContent=on&&!write?'Reading…':online?'Send':'Review';
      if (on) get('.ta-count').textContent=write?'Saving…':'Reading your request…';
      else markErrors();
    }
    function renderFiles() {
      get('.ta-files').innerHTML=files.map((f,i)=>'<div><span>'+esc(f.name)+'</span><button type="button" data-remove="'+i+'" aria-label="Remove '+esc(f.name)+'">'+cross+'</button></div>').join('');
    }
    function attach(list) {
      for(const f of list) {
        if (!(online?Object.values(types).includes(fileType(f)):localFile(f))) {
          notice('Unsupported attachment “'+f.name+'”. '+(online?'Use PDF, JPEG, PNG, WebP, text, Markdown, CSV, iCalendar or JSON.':'Use iCalendar or JSON on this device.'));
          continue;
        }
        if(!files.some(old=>old.name===f.name && old.size===f.size && old.lastModified===f.lastModified))files.push(f);
      }
      renderFiles();
    }
    upload.addEventListener('change',()=>{notice('');attach(upload.files);upload.value='';});
    const slot=get('.ta-slot');
    slot.addEventListener('dragover',ev=>{ev.preventDefault();slot.classList.add('ta-over');});
    slot.addEventListener('dragleave',()=>slot.classList.remove('ta-over'));
    slot.addEventListener('drop',ev=>{ev.preventDefault();slot.classList.remove('ta-over');if(!busy)attach(ev.dataTransfer.files);});
    prompt.addEventListener('paste',ev=>{if(ev.clipboardData?.files?.length) {ev.preventDefault();attach(ev.clipboardData.files);}});
    prompt.addEventListener('keydown',ev=>{
      if ((ev.metaKey||ev.ctrlKey)&&ev.key==='Enter' && !busy) {ev.preventDefault();get('form').requestSubmit();}
    });
    function renderReview() {
      const c=proposed.conference,rows=proposed.items;
      draft.hidden=false;
      draft.innerHTML='<div class="ta-review-head"><h3>Review changes</h3><button class="ta-link" type="button" data-ta="reply">Ask for changes</button></div>'+
        (c?'<section class="ta-conf"><div class="ta-fields">'+field('title','Conference',c.title,'text',true)+
          field('location','Venue or city',c.location)+field('zone','Local time zone',c.zone,'zone')+
          field('start','First day',c.start,'date')+field('end','Last day',c.end,'date')+
          '</div><p class="ta-reason"></p></section>':'')+
        (session && !rows.length?'<p class="ta-fine">This draft has no sessions. Save it to add sessions later, or send more information.</p>':'')+
        rows.map((row,i)=>{
          const before=existing.find(x=>x.id===row.id);
          const flight=row.kind==='flight', isHotel=row.kind==='hotel', outing=row.kind==='activity';
          const metadata=['authors','description','session','link'].some(key=>row[key]);
          return '<details class="ta-row" data-row="'+i+'"'+(rows.length===1?' open':'')+'>'+
            '<summary><span class="ta-marker">'+ (before?'Update':i+1)+'</span><span class="ta-summary"><b></b><small></small><span class="ta-reason"></span></span></summary>'+
            '<div class="ta-edit">'+
            (before?'<div class="ta-current">Currently saved<br><b>'+esc(before.title)+'</b><br>'+esc(brief(before))+'</div>':'')+
            '<div class="ta-fields">'+
            (!session&&!activity&&!edit?'<label class="ta-field">Type<select data-key="kind"><option value="">Choose type</option>'+kinds.slice(1).map(k=>'<option value="'+k+'"'+(k===row.kind?' selected':'')+'>'+kindTitle[k]+'</option>').join('')+'</select></label>':'')+
            field('title',flight?'Airline &amp; flight number':isHotel?'Hotel':outing?'Restaurant or activity':'Name',row.title,'text',session||activity||edit)+
            field('location',flight?'Departure and arrival airports':session?'Room or venue':outing?'Venue, address or meeting point':'Location',row.location,'text',true)+
            field('start',flight?'Departs':isHotel?'Check-in':'Starts',row.start,'datetime-local')+
            field('end',flight?'Arrives':isHotel?'Checkout':session||outing?'Ends (optional)':'Ends',row.end,'datetime-local')+
            field('zone','Start time zone',row.zone,'zone')+field('endZone','End time zone',row.endZone,'zone')+
            field('detail',outing?'Party size, arrival instructions or other details':'Details',row.detail,'area',true)+
            (outing?field('description','Description',row.description,'area',true)+field('link','Public venue link',row.link,'url',true):'')+'</div>'+
            (!outing && (session || metadata)?'<details class="ta-extra"><summary>Speakers, track and description</summary><div class="ta-fields">'+
            field('authors','Authors / speakers',row.authors,'area',true)+field('session','Session or track',row.session,'text',true)+field('description','Description or abstract',row.description,'area',true)+field('link','Related link',row.link,'url',true)+'</div></details>':'')+
            '<button class="ta-link ta-drop" type="button" data-drop="'+i+'">Remove from draft</button></div></details>';
        }).join('');
      save.hidden=!c&&!rows.length;
      save.textContent=edit?'Save changes':session?'Save conference':activity?'Save activities':'Save travel';
      markErrors();
    }
    function markErrors() {
      get('.ta-count').textContent='';
      if (!proposed || draft.hidden) return true;
      const bad=[];
      if (proposed.conference) {
        const problem=confProblem(proposed.conference), section=get('.ta-conf');
        window.TripCore?.showZoneOffsets(section,proposed.conference);
        section.querySelector('.ta-reason').textContent=problem;
        if(problem)bad.push(section);
      }
      const seen=new Set();
      draft.querySelectorAll('[data-row]').forEach((el,i)=>{
        const row=proposed.items[i];
        window.TripCore?.showZoneOffsets(el,row);
        const key=row.id || JSON.stringify(row);
        const problem=rowProblem(row,existing,mode) || (seen.has(key)?'Duplicate entry. Remove it or correct the details.':'');
        seen.add(key);
        el.querySelector('.ta-summary b').textContent=row.title||'Untitled entry';
        el.querySelector('.ta-summary small').textContent=[brief(row),row.location].filter(Boolean).join(' · ');
        el.querySelector('.ta-reason').textContent=problem;
        el.classList.toggle('ta-bad',!!problem);
        if(problem)bad.push(el);
      });
      const count=proposed.items.length;
      get('.ta-count').textContent=bad.length?bad.length+' to check':count?count+(session?(count===1?' session':' sessions'):(count===1?' entry':' entries')):'';
      return bad[0];
    }
    // One list per dialog, populated for whichever time zone is being edited.
    // This avoids creating hundreds of options for every imported session.
    draft.addEventListener('focusin',ev=>{
      const key=ev.target.dataset.key;
      if(!window.TripCore||!proposed||(key!=='zone'&&key!=='endZone'))return;
      const holder=ev.target.closest('[data-row]');
      const row=holder?proposed.items[Number(holder.dataset.row)]:proposed.conference;
      const at=(key==='endZone'&&row.end)||row.start;
      get('#ta-zones').innerHTML=window.TripCore.zoneOptions(at,proposed.conference?.zone||conference?.zone);
    });
    draft.addEventListener('input',ev=>{
      const key=ev.target.dataset.key;
      if(!key || !proposed) return;
      const holder=ev.target.closest('[data-row]');
      const row=holder?proposed.items[Number(holder.dataset.row)]:proposed.conference;
      const old=row[key], value=ev.target.value.trim();
      row[key]=value;
      if (key==='kind' && holder) {
        const i=Number(holder.dataset.row);
        if (value!=='flight') row.endZone ||= row.zone;
        renderReview();
        const revised=draft.querySelectorAll('[data-row]')[i];
        revised.open=true;revised.querySelector('[data-key=kind]').focus();
      }
      if (key==='zone' && row.kind!=='flight' && formatter(value)) {
        const sync=(r,node)=>{
          if (!r.endZone || r.endZone===old) {r.endZone=value;node.querySelector('[data-key=endZone]').value=value;}
        };
        if(holder) sync(row,holder);
        else draft.querySelectorAll('[data-row]').forEach((node,i)=>{
          const r=proposed.items[i];
          if (!r.zone || r.zone===old) {r.zone=value;node.querySelector('[data-key=zone]').value=value;sync(r,node);}
        });
      }
      notice('');markErrors();
    });
    function append(role,text) {
      const msg=document.createElement('p');
      msg.className='ta-'+role;msg.textContent=text;log.append(msg);
      return msg;
    }
    async function submit(ev) {
      ev.preventDefault();
      if(busy) return;
      notice('');
      let text=prompt.value.trim();
      let source=url?.value.trim()||'';
      if(session && online && /^https:\/\/[^\s]+$/i.test(text) && !source) {source=text;text='';url.value=source;}
      if (source && (!validLink(source) || !/^https:\/\//i.test(source))) {
        notice('Enter a public https schedule link without credentials.');return;
      }
      if (!files.length && !text && !source) {
        notice('Attach a file, paste your source, or type a message first.');return;
      }
      setBusy(true);
      try {
        const local=files.filter(localFile);
        if (local.length && (local.length!==files.length || source)) throw Error('Import iCalendar or JSON separately from documents, images and links.');
        let response, outbound=null;
        const pasteData=!files.length && !source && /^(?:BEGIN:VCALENDAR|\{|\[)/i.test(text);
        if(local.length || pasteData) {
          if(local.length && text) throw Error('For local files, clear the message and make any changes in the review form.');
          const raw=pasteData?[text]:await Promise.all(local.map(f=>f.text()));
          response=localSources(raw,mode,existing);
        } else {
          const relative=!files.length && !source && (hotel||moving) && !messages.length && adjustTime(text,proposed?.items||existing);
          if (relative) response=relative;
          else {
            if (!online) throw Error('AI is unavailable. '+offline);
            const requestText=text|| (session?'Read this conference schedule.':edit?'Update the selected booking from the revised confirmation.':activity?'Read all attached dining and activity reservations.':'Read the attached travel confirmations.');
            // Resubmit the live review form so user corrections survive each turn.
            // Keep original assistant messages separately from the current draft.
            const context=proposed?[{role:'assistant',text:'Current draft\n'+JSON.stringify(proposed)}]:[];
            outbound=[...messages,...context,{role:'user',text:requestText}];
            const encoded=await Promise.all(files.map(encode));
            if(!d.open || d.isConnected===false) return;
            response=await ask({mode,messages:outbound,url:source,files:encoded,
              conference:!session&&conference?textFields(conference,['id',...confKeys]):null,
              items:edit?existing:[]});
          }
        }
        if (!d.open || d.isConnected===false) return;
        const result=response?.data||response;
        if (!result || !Array.isArray(result.items)) throw Error('The import did not return a reviewable result. Try again or enter the details manually.');
        const c=session?textFields(result.conference || {},confKeys):null;
        const rows=result.items.map(row=>cleanRow(row,c,existing));
        const questions=(Array.isArray(result.questions)?result.questions:[]).map(str).filter(Boolean);
        const reply=[str(result.reply), ...questions].filter(Boolean).join('\n')||'Review your draft before saving.';
        const report=[text && !pasteData?text:'',source?'Schedule link':'',files.length?files.length+' file'+(files.length===1?'':'s'):''].filter(Boolean);
        append('user',report.join(' · ')||'Pasted calendar data');
        const bubble=append('answer',reply);
        if (source) {
          const link=document.createElement('a');
          link.href=source;link.rel='noopener noreferrer';link.target='_blank';
          link.textContent='View schedule at '+new URL(source).hostname;
          bubble.append(document.createElement('br'),link);
        }
        if (rows.length || (session && result.conference && Object.values(c).some(Boolean))) {
          proposed={conference:c,items:rows};
          renderReview();
        }
        if (outbound) messages=messages.concat(outbound.at(-1),{role:'assistant',text:reply});
        else messages=[];
        prompt.value='';
        // The callable is stateless. Keep attachments on screen when it could
        // not draft anything, so an answer can be sent with the originals.
        if(!outbound || rows.length || !questions.length) {
          files=[];renderFiles();
          if (url) url.value='';
        }
        if (proposed) {
          get('.ta-intro').hidden=true;
          prompt.placeholder='Ask for changes, or answer any questions…';
        }
        bubble.scrollIntoView({block:'start'});
      } catch(error) {
        if(!d.open)return;
        const generic='Could not complete the import. Your saved itinerary is unchanged. Try again or choose manual entry.';
        const message=str(error?.message);
        notice(/too large|payload|413|size exceeds/i.test(message)?'These files exceed the upload service’s request size. Send a smaller group and add the rest separately.':message && !/^internal$/i.test(message)?message:generic);
      } finally {if(d.open)setBusy(false);}
    }
    get('form').addEventListener('submit',submit);
    async function approve() {
      if(busy || !proposed) return;
      notice('');
      const problem=markErrors();
      if(problem) {
        problem.open=true;problem.scrollIntoView({block:'center'});
        const target=Array.from(problem.querySelectorAll('input,select')).find(x=>!x.value && x.dataset.key!=='link');
        target?.focus({preventScroll:true});
        return;
      }
      if ((prompt.value.trim()||url?.value.trim()||files.length) &&
        !window.confirm('You have unsent changes. Save only the reviewed entries?')) return;
      setBusy(true,true);
      try {
        const saved=await commit({conference:proposed.conference?{...proposed.conference}:null,items:proposed.items.map(row=>({...row}))});
        if(saved===false){if(d.open)setBusy(false);return;}
        confirmed=true;saving=false;close(true);
      } catch (error) {
        setBusy(false);
        notice(str(error?.message)||'Could not save. Your draft is still here.');
      }
    }
    d.addEventListener('click',ev=>{
      const button=ev.target.closest('button');
      if(!button) return;
      const {ta,remove,drop}=button.dataset;
      if(ta==='close'){close();return;}
      if(busy)return;
      if(ta==='file')upload.click();
      if(ta==='save')approve();
      if(ta==='manual' && close())manual?.();
      if(ta==='reply') {scroll.scrollTop=scroll.scrollHeight;prompt.focus();}
      if(remove!==undefined){files.splice(Number(remove),1);renderFiles();}
      if(drop!==undefined && proposed) {
        const row=button.closest('.ta-row');
        proposed.items.splice(Number(drop),1);
        row.remove();
        draft.querySelectorAll('[data-row]').forEach((el,i)=>{
          el.dataset.row=String(i);el.querySelector('[data-drop]').dataset.drop=String(i);
          if(!proposed.items[i].id)el.querySelector('.ta-marker').textContent=i+1;
        });
        if(!proposed.items.length)renderReview();
        else markErrors();
      }
    });
    d.showModal();
    if(innerWidth>640) (url||prompt).focus();
  }
  window.TripAssistant=Object.freeze({open});
})();

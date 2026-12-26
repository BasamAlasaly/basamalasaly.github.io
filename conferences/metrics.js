/* Optional reporting. The private itinerary, notes, files and import prompts
   never enter this module. A participant's own summary is their opt-in record. */
(() => {
  'use strict';
  const labels = Object.freeze({
    view:'Views',pick:'Picks',import:'Imports',edit:'Edits',
    note:'Notes',file:'Files',export:'Exports'
  });
  const features = Object.keys(labels);
  const store = () => window.TripStore;
  const summaryName = u => u?.displayName?.trim() || 'Guest';
  const escaping = {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'};
  const escape = s => String(s).replace(/[&<>"']/g,c => escaping[c]);
  const zeroes = () => Object.fromEntries(features.map(f=>[f,0]));
  const date = t => new Date(t).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'});
  const count = n => n.toLocaleString();
  const stateKey = s => s.mode==='cloud' && s.user ? s.user.uid + (s.admin ? ':admin' : ':attendee') : '';

  let state, panel;
  function getState() {
    const now = store().status(), key = stateKey(now);
    if (!state || state.key !== key) {
      if (panel?.open) panel.close();
      if (panel) panel.querySelector('#tm-body').innerHTML = '';
      state = {key, reports:[], loaded:false, error:'', busy:false, optedOut:false,
        sequence:Promise.resolve(), wasOnline:now.online};
    }
    return state;
  }
  function current(s) { return s===state && !!s.key && stateKey(store().status())===s.key; }

  function enqueue(s,action) {
    s.sequence = s.sequence.then(async () => {
      if (current(s)) await action();
    }).catch(() => {
      if (current(s)) {
        s.error = 'Could not confirm the reporting change. Reconnect and refresh to check your settings.';
        s.busy = false;
        render(s);
      }
    });
  }

  function refresh(s) {
    if (!current(s) || s.busy || !store().status().online) return;
    s.busy = true;
    s.error = '';
    render(s);
    enqueue(s, async () => {
      const reports = await store().usage();
      if (!current(s)) return;
      s.reports = reports;
      s.loaded = true;
      s.busy = false;
      s.optedOut = false;
      render(s);
    });
  }

  function sync() {
    const s = getState();
    const now = store().status();
    if (!s.key) return;
    const onlineAgain = !s.wasOnline && now.online;
    s.wasOnline = now.online;
    if ((!s.loaded || onlineAgain) && (!now.admin || panel?.open)) refresh(s);
    else if (panel?.open) render(s);
  }

  function share(s,enable) {
    const now = store().status();
    if (!current(s) || now.admin || !now.online || s.busy || !s.loaded) return;
    const summary = enable ? {name:summaryName(now.user), counts:zeroes(), updated:Date.now()} : null;
    s.busy = true;
    s.error = '';
    // Stop accruing new counts the instant the person requests deletion.
    s.optedOut = !enable;
    render(s);
    enqueue(s, async () => {
      await store().shareUsage(summary);
      if (!current(s)) return;
      s.reports = summary ? [summary] : [];
      s.busy = false;
      render(s);
    });
  }

  function track(action) {
    if (!Object.hasOwn(labels,action)) return;
    const s = getState(), now = store().status();
    if (!current(s) || now.admin || !now.online) return;
    sendAggregate(s, action);
    if (!s.loaded || s.optedOut || !s.reports.length) return;
    enqueue(s, async () => {
      if (s.optedOut || !store().status().online) return;
      const next = await store().incrementUsage(action);
      if (!current(s) || s.optedOut) return;
      s.reports = next ? [next] : [];
      render(s);
    });
  }

  function table(records) {
    const totals = zeroes();
    for (const r of records) for (const f of features) totals[f] += r.counts[f];
    const headers = features.map(f=>'<th scope="col">'+labels[f]+'</th>').join('');
    const cells = c => features.map(f=>'<td>'+count(c[f])+'</td>').join('');
    const body = [...records].sort((a,b)=>b.updated-a.updated).map(r=>
      '<tr><th scope="row">'+escape(r.name)+'</th>'+cells(r.counts)+'<td>'+escape(date(r.updated))+'</td></tr>'
    ).join('');
    return '<div class="tm-scroll" tabindex="0" aria-label="Activity table"><table><thead><tr><th scope="col">Name</th>'+headers+
      '<th scope="col">Last report</th></tr></thead><tbody>'+body+
      '</tbody><tfoot><tr><th scope="row">Total</th>'+cells(totals)+'<td></td></tr></tfoot></table></div>';
  }

  function render(s) {
    if (!panel?.open || s!==state) return;
    const now = store().status();
    const admin = now.admin, personal = !admin && s.reports[0];
    let html = '';
    if (!s.key) html = '<p>Sign in with Google to manage activity sharing. No activity is collected in device mode.</p>';
    else {
      if (!now.online) html += '<p class="tm-warning">Offline. Reporting is paused. Reconnect to review or change sharing.</p>';
      if (s.error) html += '<p role="alert" class="tm-warning">'+escape(s.error)+'</p>';
      if (admin) {
        html += '<p>Only attendees who opt in appear here. You can see their display name, last report time and online activity counts across all conferences. Your own activity is excluded.</p>'+
          '<p>Counts show how often people use a feature. They don’t reveal which sessions they picked, where they’re staying, or what they wrote or uploaded. A group of sessions added together counts as one pick.</p>';
        if (s.loaded) {
          html += '<h3>'+count(s.reports.length)+' participant'+(s.reports.length===1?'':'s')+' sharing</h3>';
          if (s.reports.length) html += table(s.reports);
          else html += '<p>No attendee has shared a report yet.</p>';
        }
      } else {
        html += '<p>Reporting is optional. Reports exclude trip details, notes, files, search terms and messages.</p>'+
          '<section><h3>Share a named report</h3><p>The organizer can see your name, the counts below and the time of your most recent report. Only actions after you opt in count.</p>';
        if (s.loaded) {
          const display = personal || {name:summaryName(now.user),counts:zeroes()};
          html += '<p><strong>'+escape(display.name)+'</strong> · '+(personal?'Sharing since your opt-in':'Preview · Sharing is off')+'</p>'+
            '<dl>'+features.map(f=>'<div><dt>'+labels[f]+'</dt><dd>'+count(display.counts[f])+'</dd></div>').join('')+'</dl>'+
            (personal?'<p>Updated '+escape(date(personal.updated))+'. Stopping deletes your named summary from the organizer’s report.</p>':'')+
            '<button data-tm="'+(personal?'stop':'share')+'"'+(!now.online||s.busy?' disabled':'')+'>'+
            (personal?'Stop sharing and delete report':'Share my name and counts')+'</button>';
        }
        html += '</section>' + aggregateSettings(s);
      }
      html += '<div class="tm-bottom"><button data-tm="refresh"'+(!now.online||s.busy?' disabled':'')+'>'+
        (s.busy?'Updating…':'Refresh')+'</button></div>';
    }
    panel.querySelector('#tm-title').textContent = admin ? 'Attendee insights' : 'Activity sharing';
    panel.querySelector('#tm-body').innerHTML = html;
  }

  function open() {
    const s = getState();
    if (!panel) {
      panel = document.createElement('dialog');
      panel.id = 'tm-report';
      panel.setAttribute('aria-labelledby','tm-title');
      panel.innerHTML = '<div class="tm-top"><h2 id="tm-title"></h2><button type="button" data-tm="close">Close</button></div><div id="tm-body" aria-live="polite"></div>';
      const style = document.createElement('style');
      style.textContent = [
        '#tm-report{padding:clamp(16px,3vw,28px);border:1px solid #d8e2e0;border-radius:18px;width:min(900px,94vw);max-width:94vw;max-height:88vh;max-height:88dvh;overflow:auto;background:white;color:#17373a;font:1rem/1.52 system-ui,sans-serif;margin:auto;box-sizing:border-box;box-shadow:0 22px 70px #0a333530}',
        '#tm-report::backdrop{background:#112d326b}',
        '#tm-report .tm-top,#tm-report .tm-bottom{display:flex;align-items:center;justify-content:space-between;gap:.75rem}',
        '#tm-report .tm-bottom{justify-content:flex-end;margin-top:1rem}',
        '#tm-report h2{margin:0;font:600 clamp(1.3rem,4vw,1.7rem)/1.2 Georgia,serif}',
        '#tm-report section{border-top:1px solid #d8e2e0;margin-top:1.2rem}',
        '#tm-report h3{font:650 1.1rem/1.35 system-ui;margin:1rem 0 .3rem}',
        '#tm-report p{font-size:.98rem;color:#405b60;overflow-wrap:anywhere;margin:.7rem 0}',
        '#tm-report .tm-warning{color:#834613;background:#fff5e6;padding:.8rem;border-radius:8px}',
        '#tm-report button{font:600 .94rem/1.35 system-ui;color:#075c54;border:1px solid #bad4cd;background:#f4faf8;min-height:42px;padding:.6rem .9rem;border-radius:9px;cursor:pointer}',
        '#tm-report button:disabled{opacity:.55;cursor:default}',
        '#tm-report .tm-scroll{overflow:auto;border:1px solid #d8e2e0;border-radius:10px;margin-top:1rem}',
        '#tm-report table{border-collapse:collapse;min-width:100%;font-size:.9rem;text-align:right}',
        '#tm-report td,#tm-report th{padding:.75rem .65rem;border-bottom:1px solid #e0e8e7;font-variant-numeric:tabular-nums;white-space:nowrap}',
        '#tm-report th:first-child{text-align:left}',
        '#tm-report thead,#tm-report tfoot{background:#edf7f4;color:#075c54;font-weight:600}',
        '#tm-report dl{display:grid;grid-template-columns:repeat(auto-fit,minmax(78px,1fr));gap:.4rem;text-align:center;margin:1rem 0}',
        '#tm-report dl div{border-radius:9px;padding:.6rem;background:#edf7f4}',
        '#tm-report dt{color:#405b60;font-size:.86rem}',
        '#tm-report dd{margin:0;font-weight:650;font-variant-numeric:tabular-nums;color:#075c54}'
      ].join('\n');
      document.head.append(style);
      document.body.append(panel);
      panel.addEventListener('click',e => {
        const command=e.target.closest('button')?.dataset.tm;
        const currentState=getState();
        if (command==='close') panel.close();
        if (command==='refresh') refresh(currentState);
        if (command==='share'||command==='stop') share(currentState,command==='share');
        if (command==='aggregate') toggleAggregate(currentState);
      });
    }
    if (!panel.open) panel.showModal();
    render(s);
    if (s.key) refresh(s);
  }

  // Aggregate reporting is independent of named report consent.
  function gaReady() {
    const config = window.PLANNER_CONFIG;
    return !!(config?.analyticsEnabled && config.appCheckSiteKey && config.firebase?.measurementId);
  }
  function choiceKey(s) { return 'planner:metrics:' + window.PLANNER_CONFIG.firebase.measurementId + ':' + s.key; }
  function hasConsent(s) {
    if (!gaReady() || s.gaPaused) return false;
    try { return localStorage.getItem(choiceKey(s)) === 'yes'; }
    catch { return false; }
  }
  function toggleAggregate(s) {
    if (!gaReady() || !current(s) || store().status().admin) return;
    const enable = !hasConsent(s);
    s.gaPaused = !enable;
    s.gaError = '';
    try {
      if (enable) localStorage.setItem(choiceKey(s),'yes');
      else localStorage.removeItem(choiceKey(s));
    } catch {
      s.gaPaused = true;
      s.gaError = 'Your browser could not save this preference. Reporting is paused for this tab.';
    }
    render(s);
  }
  function sendAggregate(s,action) {
    if (!hasConsent(s)) return;
    store().sendMetric(action,true).catch(() => {
      if (!current(s) || !hasConsent(s)) return;
      s.gaError = 'The analytics service was unavailable. Your planner still works.';
      render(s);
    });
  }
  function aggregateSettings(s) {
    if (!gaReady()) return '';
    const opted = hasConsent(s);
    return '<section><h3>Google Analytics · '+(opted?'On':'Off')+'</h3>'+
      '<p>Allow this browser to send feature names such as “Import” through the planner’s server to Google Analytics. The server checks your account, then reports the action without an account identifier. Turning this off stops future events. Past totals remain.</p>'+
      (s.gaError?'<p class="tm-warning">'+escape(s.gaError)+'</p>':'')+
      '<button data-tm="aggregate">'+(opted?'Turn off Google Analytics':'Allow aggregate analytics')+'</button></section>';
  }

  window.TripMetrics = Object.freeze({open,track,sync});
})();

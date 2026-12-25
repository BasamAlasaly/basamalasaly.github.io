(() => {
  'use strict';
  const h = window.TripCore.esc;
  const price = {PRICE_LEVEL_FREE:'Free', PRICE_LEVEL_INEXPENSIVE:'$', PRICE_LEVEL_MODERATE:'$$',
    PRICE_LEVEL_EXPENSIVE:'$$$', PRICE_LEVEL_VERY_EXPENSIVE:'$$$$'};
  const categories = {restaurants:'Restaurants', activities:'Things to do'};
  const orders = {distance:'Nearest first',rating:'Highest rating',reviews:'Most reviews'};
  function sortResults() {
    const field=state.sort==='rating'?'rating':state.sort==='reviews'?'ratingCount':'';
    state.results.sort((a,b)=>(field ? (b[field]??-1)-(a[field]??-1) : 0) || a.distanceMeters-b.distanceMeters);
  }
  const searches = {
    restaurants:['Restaurants','Coffee shops','Breakfast','Lunch','Dinner','Vegetarian food'],
    activities:['Things to do','Museums','Parks','Walking trails','Live music','Local markets']
  };
  const maps = (query, id='') => 'https://www.google.com/maps/search/?api=1&query=' +
    encodeURIComponent(query) + (id ? '&query_place_id='+encodeURIComponent(id) : '');
  const credit = '<span class="xp-maps" translate="no">Google Maps</span>';
  const online = () => navigator.onLine !== false;
  const live = () => online() && !!context?.ask;
  const image = url => typeof url === 'string' && /^data:image\/(jpeg|jpg|webp|png|gif|avif);base64,[A-Za-z0-9+/=]+$/i.test(url);
  function anchor(url,label) {
    try {
      const u = new URL(url);
      if (u.protocol === 'https:' && !u.username && !u.password)
        return '<a target="_blank" rel="noopener noreferrer nofollow" href="'+h(u.href)+'">'+h(label)+' ↗</a>';
    } catch {}
    return '';
  }
  const source = p => anchor(p.url,'View on Maps') || anchor(maps(p.name,p.id),'View on Maps');
  const option = (value,label,selected) => '<option value="'+h(value)+'"'+(String(value)===String(selected)?' selected':'')+'>'+h(label)+'</option>';
  const action = (cmd,label,index='',cls='secondary',extra='') => '<button type="button" class="cpb '+cls+
    '" data-xp="'+cmd+'" data-index="'+index+'" '+extra+'>'+h(label)+'</button>';
  const attribution = p => '<div class="xp-links">'+credit+(p.attributions||[]).map(a =>
    anchor(a.url,a.name) || '<span>'+h(a.name)+'</span>').join('')+'</div>';
  const alert = p => p.alert ? '<p class="xp-warning">'+h(p.alert)+'</p>' : '';
  const offline = '<p class="xp-hint">You’re offline. You can still add an activity and search when you reconnect.</p>';

  // Only the visible result set is kept in memory. No search, review, photo,
  // or Google business data is written to the itinerary or browser storage.
  let target, context, state;
  function reset() {
    if (target) {
      target.oninput = target.onchange = target.onclick = target.onsubmit = null;
      target.innerHTML = '';
    }
    state = target = context = null;
  }
  function initial(ctx) {
    const first = ctx.hotels.find(hotel => hotel.location);
    return {
      account:ctx.accountId, conf:ctx.conference.id, hotelId:first?.id || '',
      query:first?.location || ctx.conference.location || '', category:'restaurants', radius:3000, sort:'distance',
      request:0, busy:'', message:'', matches:[], base:null, results:null, detail:null, gallery:null
    };
  }
  function clear(keepBase=false) {
    state.request++;
    Object.assign(state,{busy:'', message:'', matches:[], results:null, detail:null, gallery:null});
    if (!keepBase) state.base=null;
  }
  function mount(el,ctx) {
    if (state && (state.account!==ctx.accountId || state.conf!==ctx.conference.id)) reset();
    if (!state) state=initial(ctx);
    if (state.hotelId && !ctx.hotels.some(x=>x.id===state.hotelId && x.location===state.query)) state=initial(ctx);
    if ((!ctx.ask || !online()) && (state.busy || state.base || state.matches.length)) clear();
    if (target && target!==el) target.oninput=target.onchange=target.onclick=target.onsubmit=null;
    target=el;
    context=ctx;
    el.oninput = e => {
      if (e.target.id!=='xp-query') return;
      clear();
      state.query=e.target.value;
      state.hotelId='';
      const select=target.querySelector('#xp-hotel');
      if (select) select.value='';
      const results=target.querySelector('#xp-results');
      if (results) results.innerHTML='';
      const submit=target.querySelector('#xp-submit');
      if (submit && live()) {submit.disabled=false; submit.textContent='Find hotel';}
    };
    el.onchange = e => {
      if (e.target.id==='xp-hotel') {
        clear(); state.hotelId=e.target.value;
        state.query=ctx.hotels.find(x=>x.id===state.hotelId)?.location || '';
        render('#xp-query');
      } else if (e.target.id==='xp-radius') {
        clear(true); state.radius=Number(e.target.value);
        render('#xp-radius');
      } else if (e.target.id==='xp-sort' && state.results && Object.hasOwn(orders,e.target.value)) {
        state.sort=e.target.value;
        sortResults();
        render('#xp-sort');
      }
    };
    el.onsubmit = e => {
      e.preventDefault();
      if (!state.busy) search();
    };
    el.onclick = e => {
      const button=e.target.closest('button[data-xp]');
      if (!button || button.disabled) return;
      const {xp,index}=button.dataset;
      const p=state.results?.[Number(index)];
      if (xp==='category') {
        clear(true); state.category=index; render('[data-index="'+index+'"]');
      } else if (xp==='reset') {
        clear(); state.query=''; state.hotelId=''; render('#xp-query');
      } else if (xp==='manual') ctx.add({});
      else if (xp==='external') openMap(searches[state.category][Number(index)]);
      else if (xp==='base') nearby(state.matches[Number(index)]);
      else if (xp==='use' && p) {
        // Place IDs may be saved. Use a generic editable title and an ID-only
        // Maps link so names, addresses, photos and reviews stay in Explore.
        const title=state.category==='restaurants'?'Restaurant visit':'Local outing';
        ctx.add({title, location:'', detail:'', link:maps(title,p.id)});
      } else if (xp==='detail' && p) {
        if (state.detail?.id===p.id) {state.request++; state.busy=''; state.detail=state.gallery=null; render();}
        else details(p);
      } else if (xp==='photo') photo(Number(index));
      else if (xp==='hide-photo') {state.gallery=null; render();}
    };
    render();
  }

  function openMap(term) {
    if (!online() || !term) return;
    if (!state.query.trim()) return message('Enter an address or neighborhood first.','#xp-query');
    window.open(maps(term+' near '+state.query.trim()),'_blank','noopener,noreferrer');
  }
  function message(text,focus) {state.message=text; render(focus);}
  function search() {
    const query=state.query.trim();
    if (!query) return message('Enter an address or neighborhood first.','#xp-query');
    if (!online()) return render();
    if (!live()) return openMap(searches[state.category][0]);
    if (state.base) return nearby(state.base);
    clear();
    request({action:'hotel',query},'Finding your starting point…',result=>{
      state.matches=result.places || [];
      if (!state.matches.length) state.message='No matching places. Try a street address and city, or open Google Maps below.';
    });
  }
  function nearby(base) {
    if (!base?.id) return;
    clear(true);
    state.base=base;
    request({action:'nearby',hotelId:base.id,confirmed:true,category:state.category,radius:state.radius},
      'Searching nearby…',result=>{
        state.base=result.hotel || base;
        state.results=[...(result.places||[])];
        sortResults();
        if (!state.results.length) state.message='No places found. Try a larger radius or another category.';
      });
  }
  function details(p) {
    state.detail=state.gallery=null;
    request({action:'details',id:p.id},'Loading hours and reviews…',result=>{
      if (result.place?.id!==p.id) throw Error();
      state.detail={...p,...result.place};
      avatars(state.detail.reviews || []);
    },'#xp-details');
  }
  function photo(index) {
    const item=state.detail?.photos?.[index];
    if (!item) return;
    state.gallery=null;
    request({action:'photo',name:item.name},'Loading photo…',result=>{
      if (!image(result.url)) throw Error();
      state.gallery={index,url:result.url};
      avatars(item.authors || []);
    },'#xp-photo');
  }
  function avatars(authors) {
    const current=state;
    for (const a of authors) if (a.photo) {
      context.ask({action:'avatar',url:a.photo}).then(result=>{
        if (state!==current || !image(result.url)) return;
        if (!state.detail?.reviews?.includes(a) &&
            !state.detail?.photos?.[state.gallery?.index]?.authors?.includes(a)) return;
        a.avatar=result.url;
        for (const img of target.querySelectorAll('[data-xp-avatar]')) {
          if (img.dataset.xpAvatar===a.photo) {img.src=a.avatar; img.hidden=false;}
        }
      }).catch(()=>{}); // A missing avatar must not block the author's credit.
    }
  }
  async function request(data,busy,accept,focus='#xp-results') {
    if (!live() || state.busy) return;
    const current=state, ticket=++state.request;
    const fresh=()=>current===state && state.request===ticket;
    state.busy=busy; state.message=''; render();
    try {
      const result=await context.ask(data);
      if (fresh()) accept(result);
    } catch {
      if (fresh()) state.message='Couldn’t load this from Google Maps. Try again or use the direct links below.';
    } finally {
      if (fresh()) {state.busy=''; render(focus);}
    }
  }

  function author(a) {
    const avatar=a.photo?'<img class="xp-avatar" alt="" data-xp-avatar="'+h(a.photo)+'" '+
      (image(a.avatar)?'src="'+a.avatar+'"':'hidden')+'>':'';
    return '<span class="xp-author">'+avatar+(anchor(a.url,a.name || 'Contributor') || h(a.name || 'Contributor'))+'</span>';
  }
  function reviews(items) {
    if (!items.length) return '<p class="small">No reviews available.</p>';
    return '<h3>Reviews</h3><p class="small">Up to five reviews in Google’s relevance order.</p>'+items.map(r=>
      '<div class="xp-review"><div class="xp-links">'+author(r)+
      (r.rating?' <b>'+h(r.rating)+' / 5</b>':'')+h(r.relativeTime)+
      (r.visitDate?'<span>Visited '+h(r.visitDate)+'</span>':'')+'</div>'+
      '<p dir="auto" class="xp-quote">'+h(r.text || r.originalText)+'</p>'+
      (r.originalText && r.text && r.originalText!==r.text?
        '<details><summary>Show original review</summary><p dir="auto" class="xp-quote">'+h(r.originalText)+'</p></details>':'')+
      '<div class="xp-links">'+anchor(r.reviewUrl,'Original review')+anchor(r.reportUrl,'Report review')+credit+'</div></div>'
    ).join('');
  }
  function gallery(photos) {
    if (!photos.length) return '<p class="small">No photos available.</p>';
    const g=state.gallery;
    if (!g) return action('photo','View photos ('+photos.length+')',0,'secondary',disabled());
    const p=photos[g.index], n=photos.length;
    return '<figure id="xp-photo" tabindex="-1"><img class="xp-image" src="'+g.url+'" alt="Photo '+(g.index+1)+' of '+n+
      ' at '+h(state.detail.name)+'"><figcaption><div class="xp-links">'+credit+(p.authors || []).map(author).join('')+
      h(p.relativeTime)+anchor(p.photoUrl,'Original photo')+anchor(p.reportUrl,'Report photo')+'</div></figcaption>'+
      '<div class="row">'+(n>1?action('photo','Previous',(g.index+n-1)%n)+'<span>'+(g.index+1)+' / '+n+
        '</span>'+action('photo','Next',(g.index+1)%n):'')+action('hide-photo','Close photo','','text')+'</div></figure>';
  }
  const disabled=()=>state.busy?'disabled':'';
  function expanded(p) {
    return '<div id="xp-details" tabindex="-1"><div class="xp-links">'+h(p.phone)+anchor(p.website,'Website')+'</div>'+
      (p.weekdayDescriptions?.length?'<details><summary>Opening hours</summary>'+
        p.weekdayDescriptions.map(s=>'<p>'+h(s)+'</p>').join('')+'</details>':'')+
      gallery(p.photos || [])+reviews(p.reviews || [])+'</div>';
  }
  function card(item,i) {
    const open=state.detail?.id===item.id, p=open?state.detail:item;
    const meters=Number(item.distanceMeters);
    const distance=meters<1000?Math.round(meters)+' m':(meters/1000).toFixed(1)+' km';
    const facts=[p.category,p.rating?'★ '+p.rating+' / 5 ('+p.ratingCount+')':'No ratings',price[p.priceLevel],
      p.openNow===true?'Open now':p.openNow===false?'Closed now':''].filter(Boolean);
    return '<article class="xp-card"><div class="xp-line"><h3>'+h(p.name)+'</h3><span class="tag suggest">'+h(distance)+'</span></div>'+
      '<div class="xp-info">'+h(facts.join(' · '))+'</div><p class="small">'+h(p.address)+'</p>'+alert(p)+
      '<div class="xp-line">'+attribution(p)+source(p)+'</div>'+
      '<div class="row">'+action('detail',open?'Hide details':'Details & photos',i,'secondary',
        'aria-expanded="'+open+'" '+disabled())+action('use','Add activity',i,'text')+'</div>'+
      (open?expanded(p):'')+'</article>';
  }
  function results() {
    const s=state;
    let html='';
    if (s.base) html+='<div class="xp-card xp-base"><div class="xp-line"><strong>From '+h(s.base.name)+'</strong>'+
      action('reset','Change','','text')+'</div><p class="small">'+h(s.base.address)+'</p>'+alert(s.base)+attribution(s.base)+'</div>';
    if (s.matches.length) html+='<h3>Confirm your starting point</h3>'+s.matches.map((p,i)=>
      '<div class="xp-card"><h3>'+h(p.name)+'</h3><p class="small">'+h(p.address)+'</p>'+alert(p)+
      '<div class="xp-line">'+attribution(p)+source(p)+'</div>'+action('base','Explore from here',i,'primary')+'</div>').join('');
    if (s.busy || s.message) html+='<p class="xp-hint" role="status">'+h(s.busy || s.message)+'</p>';
    if (s.results?.length) html+='<div class="xp-line"><h3>'+h(categories[s.category])+' nearby</h3>'+
      '<label class="field">Sort by<select id="xp-sort">'+Object.entries(orders).map(([key,label])=>
        option(key,label,s.sort)).join('')+'</select></label></div>'+
      '<p class="small">Distances are straight-line estimates. Adding an activity saves a Maps link. Enter your own label and notes.</p>'+
      s.results.map(card).join('');
    return html;
  }
  function render(focus) {
    const s=state;
    const hotels=context.hotels.filter(x=>x.location);
    const where=hotels.length ? '<label class="field">Saved hotel<select id="xp-hotel">'+
      option('','Use another address',s.hotelId)+hotels.map(x=>option(x.id,x.title,s.hotelId)).join('')+'</select></label>':'';
    target.innerHTML='<div class="xp"><div class="xp-line"><h2>Find a place</h2>'+action('manual','+ Add activity')+'</div>'+
      '<form class="xp-card" autocomplete="off"><div class="xp-controls">'+where+
      '<label class="field xp-grow">'+(live()?'Hotel name and city or address':'Starting point')+'<input id="xp-query" type="search" value="'+h(s.query)+
      '" placeholder="Hotel, address or neighborhood" required autocomplete="off"></label>'+
      (live()?'<label class="field">Within<select id="xp-radius">'+[500,1000,3000,5000,10000,25000,50000].map(n=>
        option(n,n<1000?n+' m':n/1000+' km',s.radius)).join('')+'</select></label>':'')+'</div>'+
      '<div class="xp-line"><div class="xp-switch" role="group" aria-label="Category">'+
      Object.entries(categories).map(([key,name])=>action('category',name,key,'','aria-pressed="'+(s.category===key)+'"')).join('')+'</div>'+
      (online()?'<button class="cpb primary" type="submit" id="xp-submit" '+disabled()+'>'+
        (live()?(s.base?'Search nearby':'Find hotel'):'Open Google Maps ↗')+'</button>':'')+'</div>'+
      (online()?'<p class="small">'+(live()?'Find hotel sends the search text above to Google Maps through the planner. Confirm a hotel to search nearby.':
        'Live listings are unavailable here. Open Google Maps to compare ratings, photos and reviews.')+
      ' Maps links open in a new tab and share your search with Google. Leave out booking numbers and personal details.</p>':offline)+'</form>'+
      '<div id="xp-results" tabindex="-1">'+results()+'</div>'+
      (online()?'<section class="xp-shortcuts"><h3>Search directly in Google Maps</h3><div class="row">'+
      searches[s.category].map((term,i)=>action('external',term+' ↗',i)).join('')+'</div></section>':'')+
      (window.PLANNER_CONFIG?.firebase?'<div class="xp-terms small">Learn how Google Maps searches work in our <a href="info.html#terms" target="_blank" rel="noopener">terms</a> and '+
      '<a href="info.html#privacy" target="_blank" rel="noopener">privacy policy</a>.</div>':'')+'</div>';
    if (focus) target.querySelector(focus)?.focus({preventScroll:focus==='#xp-query'});
  }
  window.TripExplore=Object.freeze({mount,reset});
})();

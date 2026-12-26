// Places UI Kit Essentials. Google renders its own listings, reviews, photos,
// links and attributions. Only a place ID link can leave Explore for the planner.
(() => {
  'use strict';
  const esc = window.TripCore.esc;
  const online = () => navigator.onLine !== false;
  const categories = {
    restaurants: ['Restaurants', ['restaurant'], 'Restaurant visit'],
    coffee: ['Coffee & bakeries', ['cafe','bakery','coffee_shop'], 'Coffee stop'],
    activities: ['Things to do', ['tourist_attraction','museum','art_gallery','park','aquarium','zoo','amusement_park'], 'Local outing'],
    outdoors: ['Outdoors', ['park','national_park','hiking_area','beach','botanical_garden'], 'Outdoor activity']
  };
  const maps = (query,id) => 'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(query)+
    (id ? '&query_place_id='+encodeURIComponent(id) : '');
  const option = ([key,label]) => '<option value="'+esc(key)+'">'+esc(label)+'</option>';
  const credit = '<gmp-place-attribution light-scheme-color="black" dark-scheme-color="white"></gmp-place-attribution>';
  const link = (id,label) => '<a id="'+id+'" target="_blank" rel="noopener noreferrer nofollow">'+label+' ↗</a>';
  const controls = '<div class="xp-line"><h2>Explore nearby</h2>'+
    '<button class="cpb secondary" id="near-manual" type="button">+ Add activity</button></div>'+
    '<form class="xp-card" id="near-form" autocomplete="off">'+
      '<div class="xp-controls"><label class="field" id="near-stay" hidden>Saved hotel<select id="near-hotel"></select></label>'+
      '<label class="field xp-grow">Starting point<input id="near-query" type="search" required placeholder="Hotel and city, address or neighborhood"></label></div>'+
      '<div class="xp-controls"><label class="field">Find<select id="near-category">'+
      Object.entries(categories).map(([key,[label]])=>option([key,label])).join('')+'</select></label>'+
      '<label class="field">Within<select id="near-radius"><option value="500">500 m</option><option value="1000">1 km</option>'+
      '<option value="3000" selected>3 km</option><option value="5000">5 km</option><option value="10000">10 km</option>'+
      '<option value="25000">25 km</option><option value="50000">50 km</option></select></label>'+
      '<label class="field">Sort by<select id="near-order"><option value="DISTANCE">Nearest first</option>'+
      '<option value="POPULARITY">Most popular</option></select></label></div>'+
      '<div class="xp-line"><button type="submit" class="cpb primary" id="near-submit">Find starting point</button>'+
      '<button type="button" class="cpb text" id="near-change" hidden>Change starting point</button></div>'+
      '<p class="small">Searching shares this starting point and your search choices with Google Maps.</p></form>'+
    '<p id="near-status" class="small" role="status" tabindex="-1"></p>'+
    '<div id="near-fallback" class="xp-links" hidden>'+link('near-external','Try this search in Google Maps')+'</div>'+
    '<section id="near-list" aria-label="Search results"></section>'+
    '<section id="near-detail" class="near-detail" hidden aria-label="Place details" tabindex="-1">'+
      '<div class="xp-line"><button type="button" class="cpb text" id="near-back">← Back to results</button>'+
      '<button type="button" class="cpb primary" id="near-add">Add to itinerary</button></div>'+
      '<div id="near-place"></div>'+
      '<div class="xp-line"><p class="small">Add a Maps link, then enter your own activity name and location.</p>'+
      link('near-reviews','More reviews on Google Maps')+'</div></section>'+
    '<div class="xp-terms small">Google Maps provides listings, ratings and reviews where available. '+
      '<a href="info.html#terms" target="_blank" rel="noopener">Terms</a> · '+
      '<a href="info.html#privacy" target="_blank" rel="noopener">Privacy</a></div>';

  let current;
  function reset() {
    if (!current) return;
    current.cancel();
    current.root.remove();
    current = null;
  }

  function create(ctx) {
    const root = document.createElement('div');
    root.className='xp nearby';
    root.innerHTML=controls;
    const get = key => root.querySelector('#near-'+key);
    const query=get('query'), hotel=get('hotel'), submit=get('submit'), status=get('status');
    const list=get('list'), detail=get('detail'), place=get('place');
    let base, selected, timer, sequence=0, busy=false, listTitle='', initialized=false;
    // Each query or filter edit discards the active list. This timestamp only
    // prevents a repeat submit from reloading the list that is still on screen.
    let repeatUntil=0;
    const category = () => categories[get('category').value];
    const controlsReady = () => {
      submit.disabled=busy || !online();
      submit.textContent=base?'Search nearby':'Find starting point';
      get('change').hidden=!base && !repeatUntil;
    };
    function cancel() {
      sequence++;
      repeatUntil=0;
      clearTimeout(timer);
      busy=false;
    }
    function clear(keepBase=false) {
      cancel();
      if (!keepBase) base=null;
      selected=null;
      listTitle='';
      list.replaceChildren();
      place.replaceChildren();
      list.hidden=false;
      detail.hidden=get('fallback').hidden=true;
      status.textContent=online()?'':'You’re offline. Add an activity manually or reconnect to search.';
      controlsReady();
    }
    const api = {root,ctx,cancel,update,account:ctx.accountId,conference:ctx.conference.id};
    function update(next) {
      api.ctx=next;
      const hotels=next.hotels.filter(x=>x.location);
      const previous=hotel.value;
      const selectedHotel=hotels.find(x=>x.id===previous);
      const changed=previous && selectedHotel?.location!==query.value;
      if (!initialized || changed) {
        clear();
        query.value=(selectedHotel || hotels[0])?.location || next.conference.location || '';
      }
      const id=!initialized || changed ? (selectedHotel || hotels[0])?.id : previous;
      get('stay').hidden=!hotels.length;
      hotel.innerHTML=option(['','Use another location'])+hotels.map(x=>option([x.id,x.title])).join('');
      hotel.value=id || '';
      if (!online() || api.connected===false) clear();
      api.connected=online();
      initialized=true;
    }

    function fallback(text) {
      cancel();
      controlsReady();
      status.textContent=text;
      get('fallback').hidden=!online();
      get('external').href=selected ? maps(category()[2],selected.id)
        : maps(category()[0]+' near '+query.value.trim());
    }

    // Only explicit submissions and selections start billable components.
    // Keep the same DOM instances when sync refreshes the planner around them.
    async function search() {
      if (busy || current!==api) return;
      if (online() && Date.now()<repeatUntil) {
        if (selected) backToList();
        else { status.textContent=listTitle; status.focus(); }
        return;
      }
      const text=query.value.trim();
      clear(true);
      if (!online()) return;
      if (!text) { status.textContent='Enter a starting point first.'; query.focus(); return; }
      window.TripInsights?.track('search');
      const id=sequence;
      const fresh=()=>current===api && sequence===id && online();
      const fail=()=>{
        if (!fresh()) return;
        list.replaceChildren();
        fallback('Couldn’t load places. Try searching again or use the Maps link below.');
      };
      busy=true;
      controlsReady();
      status.textContent=base?'Looking nearby…':'Finding your starting point…';
      timer=setTimeout(fail,25000);
      try {
        const kit=await api.ctx.loadPlaces();
        if (!fresh()) return;
        const widget=new kit.PlaceSearchElement({selectable:true});
        const [label,types]=category();
        const request=base ? new kit.PlaceNearbySearchRequestElement({
          locationRestriction:{center:base,radius:Number(get('radius').value)},
          includedTypes:types, rankPreference:get('order').value, maxResultCount:15
        }) : new kit.PlaceTextSearchRequestElement({textQuery:text,maxResultCount:5});
        widget.innerHTML='<template slot="details-item"><gmp-place-name></gmp-place-name>'+
          '<gmp-place-address></gmp-place-address>'+(base?'<gmp-place-media></gmp-place-media>'+
          '<gmp-place-rating></gmp-place-rating><gmp-place-price></gmp-place-price>'+
          '<gmp-place-open-now-status></gmp-place-open-now-status>':'')+'</template>'+credit;
        widget.addEventListener('gmp-error',fail);
        widget.addEventListener('gmp-load',()=>{
          if (!fresh() || !busy) return;
          clearTimeout(timer);
          busy=false;
          if (!widget.places?.length) {
            fallback(base?'No matches nearby. Try a wider radius or a different category.':
              'No matches. Try adding a city or a street address.');
            return;
          }
          repeatUntil=Date.now()+10*60*1000;
          controlsReady();
          listTitle=base?'Select a place for photos, hours and reviews.':
            'Select your starting point to find '+label.toLowerCase()+' nearby.';
          status.textContent=listTitle;
        });
        widget.addEventListener('gmp-select',event=>{
          if (!fresh() || busy || selected || !event.place?.id) return;
          if (base) { showDetails(kit,event.place); return; }
          if (!event.place.location) {
            status.textContent='No exact location for this match. Choose another starting point.';
            return;
          }
          base=event.place.location;
          repeatUntil=0;
          search();
        });
        widget.prepend(request);
        list.replaceChildren(widget);
      } catch { fail(); }
    }

    function showDetails(kit,result) {
      const previous={id:result.id};
      selected=previous;
      const fresh=()=>current===api && selected===previous && online();
      const fail=()=>{
        if (!fresh()) return;
        clearTimeout(timer);
        place.replaceChildren();
        status.textContent='Details unavailable. Use the Google Maps link below for more information.';
      };
      list.hidden=true;
      detail.hidden=false;
      get('reviews').href=maps(category()[2],selected.id);
      status.textContent='Loading place details…';
      detail.focus();
      timer=setTimeout(fail,25000);
      try {
        const widget=new kit.PlaceDetailsElement();
        widget.innerHTML='<gmp-place-name></gmp-place-name><gmp-place-media lightbox-preferred></gmp-place-media>'+
          '<gmp-place-rating></gmp-place-rating><gmp-place-address></gmp-place-address>'+
          '<gmp-place-type></gmp-place-type><gmp-place-price></gmp-place-price>'+
          '<gmp-place-opening-hours></gmp-place-opening-hours><gmp-place-website></gmp-place-website>'+
          '<gmp-place-phone-number></gmp-place-phone-number><gmp-place-reviews></gmp-place-reviews>'+credit;
        widget.addEventListener('gmp-error',fail);
        widget.addEventListener('gmp-load',()=>{
          if (!fresh()) return;
          clearTimeout(timer);
          status.textContent='';
        });
        widget.prepend(new kit.PlaceDetailsPlaceRequestElement({place:result.id}));
        place.replaceChildren(widget);
      } catch { fail(); }
    }

    get('form').onsubmit=e=>{e.preventDefault();search();};
    query.oninput=()=>{hotel.value='';clear();};
    hotel.onchange=()=>{
      query.value=api.ctx.hotels.find(x=>x.id===hotel.value)?.location || '';
      clear();
      query.focus();
    };
    for (const key of ['category','order','radius']) get(key).onchange=()=>clear(!!base);
    get('change').onclick=()=>{clear();query.focus();query.select();};
    get('manual').onclick=()=>{if (current===api) api.ctx.add({});};
    get('add').onclick=()=>{
      if (current!==api || !selected) return;
      const title=category()[2];
      api.ctx.add({title,location:'',detail:'',link:maps(title,selected.id)});
    };
    function backToList() {
      clearTimeout(timer);
      selected=null;
      detail.hidden=true;
      place.replaceChildren();
      list.hidden=false;
      status.textContent=listTitle;
      status.focus();
    }
    get('back').onclick=backToList;
    return api;
  }

  function mount(el,ctx) {
    if (current && (current.account!==ctx.accountId || current.conference!==ctx.conference.id)) reset();
    current ||= create(ctx);
    current.update(ctx);
    if (current.root.parentNode!==el) el.replaceChildren(current.root);
  }

  window.TripNearby=Object.freeze({mount,reset});
})();

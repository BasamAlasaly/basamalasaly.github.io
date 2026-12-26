/* IndexedDB is the local source of truth. Cloud writes are a durable outbox,
   scoped by Firebase project + user. Original file bytes never enter Firestore. */
(() => {
  'use strict';

  const sdk = name => import('https://www.gstatic.com/firebasejs/13.5.1/firebase-' + name + '.js');
  const LOCAL = 'local';
  // This reserved key can't be a planner record. Tabs share a session until
  // sign-out removes the key along with the rest of that account's rows.
  const SESSION = '$session';
  const online = () => navigator.onLine !== false;
  const idOK = id => typeof id === 'string' && /^[A-Za-z0-9_-]+$/.test(id) && !/^__.*__$/.test(id);
  const token = () => Array.from(crypto.getRandomValues(new Uint32Array(4)), n => n.toString(16).padStart(8, '0')).join('');
  const clone = v => JSON.parse(JSON.stringify(v));
  let options, db, cloud, scope = '', user = null, activeUID = '', hint = '', syncError = '';
  let pending = 0, retryTimer, generation = 0, startPromise, loading = false, admin = false;
  let stopRecords, stopMember, stopAuth;
  let serverReady = false, snapshotVersion = 0, restartRecords, queueChannel;
  let session = '', signingOut = false, closing = false;
  let syncRun;
  const transfers = new Set();

  function status() {
    const mode = options?.firebase ? 'cloud' : 'local';
    const signedIn = !!cloud?.auth.currentUser;
    const syncState = mode === 'local' ? 'device' : !user ? 'signed-out'
      : !online() ? 'offline' : syncError ? 'error' : pending ? 'syncing'
      : serverReady ? 'synced' : 'checking';
    const count = pending + (pending === 1 ? ' change' : ' changes');
    const message = hint || ({
      device:'Saved on this device',
      'signed-out':'Sign in with Google to access your conferences.',
      offline:pending ? 'Offline · ' + count + ' will sync when you reconnect.' : 'Offline · Using your saved copy.',
      syncing:'Syncing ' + count + ' to your account…',
      checking:'Checking for changes to your planner…',
      synced:'All changes synced to your account.',
      error:syncError
    })[syncState];
    return {mode, user: user && {...user}, signedIn, admin, pending, online:online(), message, closing, syncState,
      ai:!!(user && online() && options.appCheckSiteKey && cloud?.ask)};
  }

  function changed() {
    if (options?.onChange) queueMicrotask(() => options.onChange());
  }

  // A metadata-only update should not rebuild the program or interrupt input.
  function statusChanged() {
    if (options?.onStatus) queueMicrotask(() => options.onStatus());
  }

  function invalidateSnapshot() {
    snapshotVersion++;
    serverReady = false;
  }

  function requireScope() {
    if (!db) throw new Error('Local storage is unavailable. Allow site storage, then reload.');
    if (!scope) throw new Error(hint || 'Sign in with Google first.');
    return scope;
  }

  function openDB() {
    return new Promise((resolve,reject) => {
      const open = indexedDB.open('conference-planner-v1', 1);
      open.onupgradeneeded = () => {
        open.result.createObjectStore('rows', {keyPath:['scope','id']}).createIndex('scope','scope');
        open.result.createObjectStore('originals');
      };
      open.onsuccess = () => {
        const database = open.result;
        database.onversionchange = () => database.close();
        resolve(database);
      };
      open.onerror = () => reject(open.error);
      open.onblocked = () => reject(new Error('Close other tabs and reload to enable storage.'));
    });
  }

  // The callback runs synchronously inside an IndexedDB success event so Safari
  // keeps this transaction open for the original, metadata, and outbox together.
  function rowsFor(owner, mutate, mode = 'normal') {
    const epoch = generation;
    return new Promise((resolve,reject) => {
      const write = mutate || mode === 'start';
      const tx = db.transaction(write ? ['rows','originals'] : ['rows'], write ? 'readwrite' : 'readonly');
      const rows = tx.objectStore('rows');
      const req = rows.index('scope').getAll(owner);
      let result, edited = false, error;
      req.onsuccess = () => {
        const map = new Map(req.result.map(row => [row.id,row]));
        const stamp = map.get(SESSION)?.stamp;
        map.delete(SESSION);
        if (write) {
          const originals = tx.objectStore('originals');
          try {
            // Check inside the same transaction as the write. A late download,
            // snapshot or edit from an old tab cannot refill a cleared account.
            if (mode !== 'clear' && owner !== LOCAL) {
              if (epoch !== generation || scope !== owner || closing ||
                  (mode !== 'start' && (!session || session !== stamp))) {
                throw new Error('Your account changed. Please try again.');
              }
              if (mode === 'start') {
                session = stamp || token();
                if (!stamp) rows.put({scope:owner,id:SESSION,stamp:session});
              }
            }
            mutate?.(map, {
              set(row) {
                edited = true;
                map.set(row.id,row);
                rows.put(row);
              },
              drop(id) {
                edited = true;
                map.delete(id);
                rows.delete([owner,id]);
              },
              storeFile(id, data) { originals.put(data,[owner,id]); },
              dropFile(id) { originals.delete([owner,id]); },
              clearAccount(expected) {
                if (mode !== 'clear' || owner === LOCAL || (stamp && expected && stamp !== expected)) {
                  throw new Error('Your account changed. Please try again.');
                }
                for (const id of map.keys()) rows.delete([owner,id]);
                rows.delete([owner,SESSION]);
                // Covers orphaned originals as well as files with metadata.
                originals.delete(IDBKeyRange.bound([owner],[owner,[]],false,true));
                map.clear();
              }
            });
          } catch (err) {
            error = err;
            tx.abort();
            return;
          }
        }
        result = [...map.values()];
      };
      tx.oncomplete = () => {
        if (owner === scope && epoch === generation) {
          const count = result.reduce((n,r) => n + (r.job ? 1 : 0), 0);
          if (count !== pending) {
            pending = count;
            if (!pending) syncError = '';
            statusChanged();
            // Only send a wake-up signal. Each tab reads its own scoped queue.
            if (edited) queueChannel?.postMessage(null);
          }
        }
        resolve({rows:result, edited});
      };
      tx.onabort = () => reject(error || tx.error || new Error('Changes could not be saved on this device.'));
    });
  }

  function readOriginal(owner,id) {
    return new Promise((resolve,reject) => {
      const tx = db.transaction('originals','readonly');
      const req = tx.objectStore('originals').get([owner,id]);
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = () => reject(tx.error);
    });
  }

  function validRecord(r) {
    return r && idOK(r.id) && typeof r.recordType === 'string' && !!r.recordType;
  }

  async function list() {
    if (!scope || !db) return [];
    const owner = scope;
    const {rows} = await rowsFor(owner);
    return owner === scope ? rows.filter(r => r.data).map(r => r.data) : [];
  }

  function row(owner,id,data,op) {
    return {scope:owner, id, data, job:owner === LOCAL ? null : {op, nonce:token()}};
  }

  // If an offline edit is revised again, earlier changes to related records
  // must still travel with the final decision. Merge affected outbox groups.
  function mergeBatch(owner,map,tx,ids) {
    if (owner === LOCAL) return;
    const prior = new Set(ids.map(id => map.get(id)?.job?.batch).filter(Boolean));
    const batch = prior.values().next().value || token();
    prior.delete(batch);
    if (prior.size) for (const entry of map.values()) {
      if (prior.has(entry.job?.batch)) tx.set({...entry,job:{...entry.job,batch}});
    }
    return batch;
  }

  // A replacement updates the itinerary and drops conflicting session picks
  // in one local transaction. Never delete the events, notes or file originals.
  async function save(records, removeIds = []) {
    const owner = requireScope(), epoch = generation;
    const copy = clone(records);
    if (!Array.isArray(copy) || !copy.every(validRecord)) throw new Error('Invalid conference record.');
    if (!Array.isArray(removeIds) || !removeIds.every(idOK)) throw new Error('Invalid record ID.');
    const removals = new Set(removeIds);
    if (copy.some(r => removals.has(r.id))) throw new Error('Cannot save and remove the same record.');
    await rowsFor(owner, (map,tx) => {
      if (owner !== scope || epoch !== generation) throw new Error('Your account changed. Please try again.');
      const conference = copy.length ? copy[0].conferenceId : map.get(removals.values().next().value)?.data?.conferenceId;
      if (removals.size && copy.some(r => r.conferenceId !== conference)) throw new Error('Check the selected conference.');
      for (const id of removals) {
        const pick = map.get(id)?.data;
        if (pick?.recordType !== 'pick' || pick.conferenceId !== conference) {
          throw new Error('That session pick changed. Review your itinerary and try again.');
        }
      }
      // Keep mixed writes together in the durable outbox, even after a reload
      // or when other queued work would push them over a normal batch boundary.
      const replace = removals.size || (copy.length > 1 && copy.some(r => map.get(r.id)?.data));
      const batch = replace ? mergeBatch(owner,map,tx,[...removals,...copy.map(r => r.id)]) : null;
      const put = (id,data) => {
        const entry = row(owner,id,data,data ? 'put' : 'delete');
        const group = batch || map.get(id)?.job?.batch;
        if (group && entry.job) entry.job.batch = group;
        tx.set(entry);
      };
      for (const r of copy) {
        const previous = map.get(r.id);
        if (r.recordType === 'file' || previous?.data?.recordType === 'file') {
          throw new Error('Use the attachment controls to edit files.');
        }
        put(r.id,r);
      }
      for (const id of removals) {
        if (owner === LOCAL) tx.drop(id);
        else put(id,null);
      }
    });
    if (owner === scope) requestSync();
  }

  // Profile and suggestion writes use the same account-scoped outbox as
  // itinerary edits. A slow AI response cannot replace a newer local edit.
  async function saveInterests(expected,records,clear,cid) {
    const owner=requireScope(), copy=clone(records);
    const profile='interest-profile', suggestions='for-you-'+cid;
    const check=r=>r?.recordType==='interestProfile' ? r.id===profile :
      r?.recordType==='sessionSuggestions' && idOK(r.conferenceId) && r.id==='for-you-'+r.conferenceId;
    const relevant=r=>check(r)&&(clear||r.id===profile||r.id===suggestions);
    const stamp=rows=>JSON.stringify(rows.map(r=>[r.id,r.revision]).sort());
    if(!idOK(cid)||!copy.every(r=>validRecord(r)&&relevant(r)&&idOK(r.revision))||
        (clear&&copy.length))throw Error('Check the selected profile.');
    await rowsFor(owner,(map,tx)=>{
      const current=Array.from(map.values(),r=>r.data).filter(relevant);
      if(stamp(current)!==stamp(expected)||copy.some(r=>map.get(r.id)?.data&&!relevant(map.get(r.id).data)))
        throw Error('Interests changed on another screen. Reopen For you and try again.');
      const targets=clear?current:copy;
      const batch=!clear&&targets.length>1?mergeBatch(owner,map,tx,targets.map(r=>r.id)):null;
      for(const r of targets){
        if(clear&&owner===LOCAL){tx.drop(r.id);continue}
        const entry=row(owner,r.id,clear?null:r,clear?'delete':'put');
        const group=batch||map.get(r.id)?.job?.batch;
        if(group&&entry.job)entry.job.batch=group;
        tx.set(entry);
      }
    });
    if(scope===owner)requestSync();
  }

  async function remove(ids) {
    const owner = requireScope();
    if (!Array.isArray(ids) || !ids.every(idOK)) throw new Error('Invalid record ID.');
    await rowsFor(owner, (map,tx) => {
      for (const id of ids) {
        const old = map.get(id);
        if (!old?.data) continue;
        const file = old.data.recordType === 'file';
        if (file) tx.dropFile(id);
        if (owner === LOCAL) tx.drop(id);
        else tx.set(row(owner,id,null,file ? 'removeFile' : 'delete'));
      }
    });
    if (owner === scope) requestSync();
  }

  function fileData(meta,file) {
    if (!idOK(meta?.id) || !(file instanceof Blob)) throw new Error('Select a valid file to attach.');
    return clone({...meta, recordType:'file', name:meta.name || file.name || 'Attachment',
      type:file.type || meta.type || 'application/octet-stream', size:file.size, fileVersion:token()});
  }

  async function attach(meta,file) {
    const owner = requireScope();
    const data = fileData(meta,file);
    await rowsFor(owner, (map,tx) => {
      if (map.get(data.id)?.data) throw new Error('This attachment ID is already in use.');
      tx.storeFile(data.id, file);
      tx.set(row(owner,data.id,data,'upload'));
    });
    if (owner === scope) requestSync();
    return data;
  }

  // The expense editor validates allocations against the whole conference.
  // Compare its snapshot in the same transaction as the edits and originals,
  // so another tab or a new server snapshot cannot silently undo that check.
  async function saveExpenses(cid,snapshot,writes = [],removeIds = [],uploads = []) {
    const owner = requireScope();
    const invalid = () => { throw new Error('Invalid expense or receipt. Check the selected conference.'); };
    if (!idOK(cid) || ![snapshot,writes,removeIds,uploads].every(Array.isArray)) invalid();
    const belongs = r => r?.conferenceId === cid && (
      r.recordType === 'expense' || r.recordType === 'funding' ||
      (r.recordType === 'file' && r.purpose === 'receipt'));
    const version = r => r.recordType === 'file' ? r.fileVersion : r.revision;
    const before = new Map(snapshot.map(r => {
      if (!belongs(r) || !idOK(r.id)) invalid();
      return [r.id,version(r)];
    }));
    const edits = clone(writes);
    const deleting = new Set(removeIds);
    const files = uploads.map(({id,itemId,file}) => ({
      file, data:fileData({id,itemId,conferenceId:cid,purpose:'receipt'},file)
    }));
    const ids = [...removeIds,...edits.map(r => r?.id),...files.map(f => f.data.id)];
    if (!ids.every(idOK) || new Set(ids).size !== ids.length || before.size !== snapshot.length) invalid();
    await rowsFor(owner, (map,tx) => {
      const current = [...map.values()].map(row => row.data).filter(belongs);
      if (current.length !== before.size || current.some(r => !before.has(r.id) || before.get(r.id) !== version(r))) {
        throw new Error('Expenses changed. Reopen the form to review the latest amounts and receipts.');
      }
      for (const id of deleting) if (!before.has(id)) invalid();
      for (const r of current) {
        if (r.recordType === 'file' && deleting.has(r.itemId)) deleting.add(r.id);
      }
      const changes = new Map();
      for (const r of edits) {
        const old = map.get(r.id)?.data;
        if (!belongs(r) || (old && (!before.has(r.id) || old.recordType !== r.recordType)) ||
            !(r.recordType === 'expense' && /^expense-.+/.test(r.id) ||
              r.recordType === 'funding' && r.id === 'funding-' + cid)) invalid();
        changes.set(r.id,{...r,revision:token()});
      }
      for (const id of deleting) {
        if (map.get(id).data.recordType === 'file') {
          tx.dropFile(id);
          if (owner === LOCAL) tx.drop(id);
          else tx.set(row(owner,id,null,'removeFile'));
        } else changes.set(id,null);
      }
      const batch = changes.size > 1 ? mergeBatch(owner,map,tx,[...changes.keys()]) : null;
      for (const [id,data] of changes) {
        if (!data && owner === LOCAL) { tx.drop(id); continue; }
        const entry = row(owner,id,data,data ? 'put' : 'delete');
        const group = batch || map.get(id)?.job?.batch;
        if (entry.job && group) entry.job.batch = group;
        tx.set(entry);
      }
      for (const {file,data} of files) {
        const parent = map.get(data.itemId)?.data;
        if (!/^receipt-.+/.test(data.id) || map.has(data.id) || !belongs(parent) || parent.recordType !== 'expense') invalid();
        tx.storeFile(data.id,file);
        tx.set(row(owner,data.id,data,'upload'));
      }
    });
    if (owner === scope) requestSync();
  }

  function originalRef(uid,id) {
    return cloud.st.ref(cloud.storage,'users/' + uid + '/originals/' + id);
  }

  async function blob(id) {
    const owner = requireScope(), epoch = generation;
    const data = (await rowsFor(owner)).rows.find(r => r.id === id)?.data;
    if (!idOK(id) || data?.recordType !== 'file') throw new Error('Attachment not found.');
    let content = await readOriginal(owner,id);
    if (owner !== scope || epoch !== generation) throw new Error('Your account changed. Open the file again.');
    if (!content) {
      if (owner === LOCAL || !online()) throw new Error('The original file is unavailable on this device. Connect to download it.');
      content = await cloud.st.getBlob(originalRef(user.uid,id));
      if (owner !== scope || epoch !== generation) throw new Error('Your account changed. Open the file again.');
      // Cache downloaded originals only when space permits. Never discard a
      // successful download just because the local cache has filled up.
      await rowsFor(owner, (map,tx) => {
        if (map.get(id)?.data?.fileVersion === data.fileVersion) tx.storeFile(id,content);
      }).catch(() => {});
    }
    if (owner !== scope || epoch !== generation) throw new Error('Your account changed. Open the file again.');
    return content;
  }

  function recordsFor(uid) { return cloud.fs.collection(cloud.database,'users',uid,'records'); }

  async function reconcile(snapshot,owner,epoch) {
    if (epoch !== generation || owner !== scope) return;
    const version = ++snapshotVersion;
    if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) {
      serverReady = false;
      statusChanged();
      return;
    }
    const remote = new Map();
    for (const doc of snapshot.docs) {
      const data = doc.data();
      if (doc.id === data.id && validRecord(data)) remote.set(doc.id,data);
    }
    const result = await rowsFor(owner, (rows,tx) => {
      if (epoch !== generation || owner !== scope) return;
      // A missing document in a full server snapshot represents a deletion.
      // Pending local changes win until the server acknowledges that operation.
      for (const [id,local] of rows) {
        if (local.job) continue;
        if (local.data?.recordType === 'file' && local.data.fileVersion !== remote.get(id)?.fileVersion) {
          tx.dropFile(id);
        }
        if (!remote.has(id)) tx.drop(id);
      }
      for (const [id,data] of remote) {
        const local = rows.get(id);
        if (!local?.job && JSON.stringify(local?.data) !== JSON.stringify(data)) tx.set({scope:owner,id,data,job:null});
      }
    });
    if (owner !== scope || epoch !== generation) return;
    if (version === snapshotVersion && online()) {
      serverReady = true;
      statusChanged();
    }
    if (result.edited) changed();
  }

  async function transferFile(entry,uid,epoch) {
    const ref = originalRef(uid,entry.id);
    if (entry.job.op === 'upload') {
      const file = await readOriginal(entry.scope,entry.id);
      if (generation !== epoch || closing) return;
      if (!file) throw new Error('Attachment was not saved on this device.');
      const task = cloud.st.uploadBytesResumable(ref, file, {
        contentType:entry.data.type, contentDisposition:'attachment', cacheControl:'private, no-store'
      });
      transfers.add(task);
      try { await task; } finally { transfers.delete(task); }
    } else {
      try { await cloud.st.deleteObject(ref); }
      catch (err) { if (err.code !== 'storage/object-not-found') throw err; }
    }
  }

  async function flush(owner,uid,epoch) {
    const {fs,database} = cloud;
    while (generation === epoch && scope === owner && online() && !closing) {
      const waiting = (await rowsFor(owner)).rows.filter(r => r.job);
      if (!waiting.length || epoch !== generation || owner !== scope || closing) return;
      const writes = waiting.filter(r => r.job.op !== 'upload' && r.job.op !== 'removeFile');
      const batchId = writes[0]?.job.batch;
      const group = [];
      let bytes = 0;
      // Split long programs into requests below Firestore's transport limits.
      // Upload one original at a time so a photo never delays queued notes.
      for (const r of writes) {
        if (r.job.batch !== batchId) continue;
        if (batchId) { group.push(r); continue; }
        const size = new TextEncoder().encode(JSON.stringify(r.data)).length + 512;
        if (group.length && (group.length >= 400 || bytes + size > 7500000)) break;
        bytes += size;
        group.push(r);
      }
      if (!group.length) {
        const entry = waiting[0];
        await transferFile(entry,uid,epoch);
        group.push(entry);
      }
      if (generation !== epoch || owner !== scope || closing) return;
      const batch = fs.writeBatch(database);
      for (const entry of group) {
        const doc = fs.doc(recordsFor(uid),entry.id);
        if (entry.data) batch.set(doc,entry.data);
        else batch.delete(doc);
      }
      await batch.commit();
      if (generation !== epoch || owner !== scope) return;
      await rowsFor(owner, (rows,tx) => {
        for (const entry of group) {
          const current = rows.get(entry.id);
          if (current?.job?.nonce !== entry.job.nonce) continue;
          if (entry.data) tx.set({...entry,job:null});
          else tx.drop(entry.id);
        }
      });
    }
  }

  function requestSync() {
    if (closing || !user || !scope || !online() || !pending || syncRun) return;
    const epoch = generation, owner = scope, uid = user.uid;
    // A Firestore commit can remain unresolved after termination. Release
    // the cross-tab sync lock so a later sign-in can start a fresh sync.
    const began=Date.now();
    const stopped = new Promise(resolve => { syncRun = resolve; });
    if (syncError) { syncError = ''; statusChanged(); }
    clearTimeout(retryTimer);
    const run = () => Promise.race([flush(owner,uid,epoch),stopped]);
    const task = navigator.locks ? navigator.locks.request('conference-sync:' + owner,run) : run();
    task.then(() => {
      if (epoch === generation) {
        syncError = '';
        const ms=Date.now()-began;
        window.TripInsights?.track(ms<1000?'syncFast':ms<3000?'syncMedium':'syncSlow');
      }
    }).catch(err => {
      if (epoch !== generation) return;
      window.TripInsights?.track('syncError');
      syncError = err.code === 'permission-denied' || err.code === 'storage/unauthorized'
        ? 'Cloud access was denied. Your unsynced changes remain on this device.'
        : 'Sync interrupted. Changes are saved on this device and will retry.';
      retryTimer = setTimeout(() => { if (epoch === generation) requestSync(); }, 30000);
    }).finally(() => {
      if (epoch !== generation) return;
      syncRun = null;
      changed();
      if (pending && !syncError) requestSync();
    });
  }

  function leaveAccount() {
    generation++;
    syncRun?.();
    syncRun = null;
    for (const task of transfers) task.cancel?.();
    transfers.clear();
    clearTimeout(retryTimer);
    stopMember?.();
    stopRecords?.();
    stopMember = stopRecords = restartRecords = null;
    invalidateSnapshot();
    scope = '';
    session = '';
    user = null;
    admin = false;
    activeUID = '';
    pending = 0;
    syncError = '';
    hint = '';
  }

  function observeAccount(account,force = false) {
    if (account && closing) return;
    if (!force && activeUID && activeUID === account?.uid) return;
    leaveAccount();
    if (!account) { changed(); return; }
    const {fs,database} = cloud;
    const uid = activeUID = account.uid;
    const epoch = generation;
    hint = 'Checking your Google account…';
    changed();
    const member = fs.doc(database,'members',uid);
    const blocked = reason => {
      if (epoch !== generation || closing) return;
      stopRecords?.();
      stopRecords = restartRecords = null;
      invalidateSnapshot();
      scope = '';
      user = null;
      admin = false;
      pending = 0;
      hint = reason;
      changed();
    };
    if (account.emailVerified !== true || !account.providerData?.some(p => p.providerId === 'google.com')) {
      blocked('Sign out and use a verified Google account.');
      return;
    }
    // A missing override is the default attendee role. Ignore optimistic
    // writes from the browser. Only server-managed overrides can grant admin.
    stopMember = fs.onSnapshot(member,{includeMetadataChanges:true}, doc => {
      if (epoch !== generation || doc.metadata.hasPendingWrites || (doc.metadata.fromCache && online())) return;
      const role = doc.data();
      if (role !== undefined && role?.active !== true) {
        blocked('Access to this account is disabled. Contact the organizer for help.');
        return;
      }
      const previouslyAdmin = admin;
      admin = role?.active === true && role.admin === true;
      if (stopRecords) {
        if (admin !== previouslyAdmin) changed();
        return;
      }
      const owner = scope = options.firebase.projectId + ':' + uid;
      user = {uid,displayName:account.displayName || '',email:account.email || ''};
      hint = '';
      const unavailable = () => blocked('Could not load this account. Check access and retry.');
      rowsFor(owner,null,'start').then(() => {
        if (epoch !== generation || scope !== owner) return;
        changed();
        requestSync();
      }).catch(unavailable);
      // A brief loss of connectivity may not change the document contents.
      // Reattach on reconnect so an unchanged server result still confirms sync.
      restartRecords = () => {
        stopRecords?.();
        invalidateSnapshot();
        stopRecords = fs.onSnapshot(recordsFor(uid),{includeMetadataChanges:true},
          snap => reconcile(snap,owner,epoch).catch(unavailable), unavailable);
      };
      restartRecords();
    }, () => blocked('Could not check account access. Check your connection and retry.'));
  }

  async function connect() {
    if (loading) return;
    loading = true;
    try {
      const [appSDK,au,fs,st,fn,check] = await Promise.all([
        sdk('app'),sdk('auth'),sdk('firestore'),sdk('storage'),sdk('functions'),
        options.appCheckSiteKey ? sdk('app-check') : null
      ]);
      const app = appSDK.getApps().find(a => a.name === 'conferences') || appSDK.initializeApp(options.firebase,'conferences');
      if (check) check.initializeAppCheck(app,{
        provider:new check.ReCaptchaEnterpriseProvider(options.appCheckSiteKey),isTokenAutoRefreshEnabled:true
      });
      const auth = au.getAuth(app);
      // The planner already keeps its own durable, per-account queue and files.
      // Avoid a second persistent, project-wide copy of private snapshots.
      const database = fs.initializeFirestore(app,{localCache:fs.memoryLocalCache()});
      const ask = fn.httpsCallable(fn.getFunctions(app,'us-central1'),'planTrip',{timeout:540000});
      const storage = options.firebase.storageBucket ? st.getStorage(app) : null;
      cloud = {au,fs,st,auth,database,storage,ask,fn,app};
      hint = '';
      stopAuth?.();
      stopAuth = au.onAuthStateChanged(auth, current => observeAccount(current));
      await auth.authStateReady();
      if (auth.currentUser) observeAccount(auth.currentUser);
    } catch {
      hint = 'Unable to start Firebase. Check your connection and Firebase configuration, then retry.';
      changed();
    } finally { loading = false; }
  }

  async function login() {
    if (closing) throw new Error('Finishing sign-out. Please try again in a moment.');
    if (!cloud) throw new Error(hint || 'Google sign-in needs a configured Firebase project.');
    const provider = new cloud.au.GoogleAuthProvider();
    provider.setCustomParameters({prompt:'select_account'});
    const result = await cloud.au.signInWithPopup(cloud.auth,provider);
    observeAccount(result.user);
  }

  function clearPreferences(uid) {
    for (const key of ['theme','active','expand','welcome']) {
      localStorage.removeItem('planner:' + key + ':' + uid);
    }
    const measurement = options.firebase.measurementId;
    if (measurement) for (const role of ['attendee','admin']) {
      localStorage.removeItem('planner:metrics:' + measurement + ':' + uid + ':' + role);
    }
  }

  async function clearFirestoreCache() {
    const {fs,database,app} = cloud;
    await fs.terminate(database);
    // Versions before v12 used Firestore's persistent cache. The account's
    // pending planner writes are tracked separately until acknowledged.
    let timeout;
    try {
      await Promise.race([
        fs.clearIndexedDbPersistence(database),
        new Promise((_,reject) => { timeout = setTimeout(reject,5000); })
      ]);
    } finally {
      clearTimeout(timeout);
      cloud.database = fs.initializeFirestore(app,{localCache:fs.memoryLocalCache()});
    }
  }

  async function logout(confirmDiscard) {
    const uid = cloud?.auth.currentUser?.uid;
    if (!uid || signingOut) return false;
    signingOut = true;
    const owner = options.firebase.projectId + ':' + uid, epoch = generation;
    const sameAccount = () => generation === epoch && cloud.auth.currentUser?.uid === uid;
    try {
      // A badge in one tab can be stale. Always inspect the durable queue,
      // including tombstones, partial uploads and work started in another tab.
      const queued = async () => {
        try { return (await rowsFor(owner)).rows.filter(r => r.job); }
        catch { throw new Error('Could not check for unsynced changes. Nothing was cleared. Please retry.'); }
      };
      let jobs = await queued();
      if (!sameAccount()) return false;
      const approved = new Map();
      const unapproved = row => row.job && (!row.job.nonce || approved.get(row.id) !== row.job.nonce);
      while (jobs.some(unapproved)) {
        if (jobs.some(r => !r.job.nonce)) throw new Error('Could not verify unsynced changes. Nothing was cleared.');
        const uploads = jobs.filter(r => r.job.op === 'upload').length;
        if (typeof confirmDiscard !== 'function' ||
            await confirmDiscard({pending:jobs.length,uploads,offline:!online()}) !== true ||
            !sameAccount()) return false;
        for (const r of jobs) approved.set(r.id,r.job.nonce);
        jobs = await queued();
        if (!sameAccount()) return false;
      }

      const expected = session;
      closing = true;
      try { await cloud.au.signOut(cloud.auth); }
      catch { throw new Error('Could not sign out. Your offline copy was kept. Try again.'); }
      if (epoch === generation) { leaveAccount(); changed(); }

      let newerWork = false;
      try {
        await rowsFor(owner,(rows,tx) => {
          // An edit could arrive while Firebase is signing out. The final
          // check and deletion must be one atomic read/write transaction.
          if ([...rows.values()].some(unapproved)) {
            newerWork = true;
            throw new Error('New unsynced work');
          }
          tx.clearAccount(expected);
        },'clear');
      } catch {
        hint = newerWork
          ? 'You signed out, but new unsynced changes arrived. Your offline copy was kept. Sign back in to sync them.'
          : 'You signed out, but the offline copy could not be cleared. Close other planner tabs, sign back in and try again.';
        throw new Error(hint);
      }
      const cleanup = await Promise.allSettled([
        clearFirestoreCache(), Promise.resolve().then(() => clearPreferences(uid))
      ]);
      if (cleanup.some(result => result.status === 'rejected')) {
        hint = 'You signed out, but some browser data may remain. Close other planner tabs, sign back in and sign out again.';
        throw new Error(hint);
      }
      return true;
    } finally {
      signingOut = false;
      if (closing) {
        closing = false;
        const current = cloud.auth.currentUser;
        if (current && (activeUID !== current.uid || !user)) observeAccount(current,true);
        else requestSync();
        changed();
      }
    }
  }

  async function retry() {
    if (closing || !options?.firebase) return;
    if (!cloud) return connect();
    if (!user) return observeAccount(cloud.auth.currentUser,true);
    syncError = '';
    requestSync();
    changed();
  }

  async function community(data) {
    if (closing || !user || !cloud || cloud.auth.currentUser?.uid!==user.uid || !online())
      throw new Error('Connect and sign in to use sharing and account settings.');
    if (!options.appCheckSiteKey) throw new Error('The planner needs Firebase App Check.');
    const who=user.uid, epoch=generation, {app,fn}=cloud;
    const call=fn.httpsCallable(fn.getFunctions(app,'us-central1'),'plannerCommunity',
      {timeout:data.action==='recap.generate'?540000:45000});
    const result=await call(data);
    if (closing || epoch!==generation || user?.uid!==who || cloud?.auth.currentUser?.uid!==who)
      throw new Error('Your account changed. Try again.');
    return result.data;
  }

  async function ask(data) {
    if (!user) throw new Error('Sign in with Google to use the assistant.');
    if (!online()) throw new Error('Connect to the internet to use the assistant.');
    if (!options.appCheckSiteKey) throw new Error('The organizer needs to configure Firebase App Check to enable imports.');
    const epoch = generation;
    const result = await cloud.ask(data);
    if (generation !== epoch || !user) throw new Error('Your account changed. Try again.');
    return result.data;
  }

  // This browser identifier is public. Google restricts it to the planner site,
  // Maps JavaScript and Places UI Kit. A server key must never be used here.
  let placesLibrary;
  async function startPlaces() {
    const rc = await sdk('remote-config');
    const config = rc.getRemoteConfig(cloud.app);
    config.settings.minimumFetchIntervalMillis = 3600000;
    config.settings.fetchTimeoutMillis = 9000;
    await rc.fetchAndActivate(config);
    const key = rc.getString(config,'explore_places_browser_key');
    if (!/^AIza[\w-]{35}$/.test(key) || key === options.firebase.apiKey) {
      throw new Error('Explore is not configured.');
    }
    return new Promise((resolve,reject) => {
      const callback = 'plannerMapsReady';
      const src = new URL('https://maps.googleapis.com/maps/api/js');
      src.search = new URLSearchParams({key,loading:'async',v:'weekly',libraries:'places',
        auth_referrer_policy:'origin',callback});
      const script = document.createElement('script');
      const stop = () => {
        clearTimeout(timer);
        delete window[callback];
        delete window.gm_authFailure;
      };
      const fail = () => {
        stop();
        script.remove();
        reject(new Error('Please retry loading Explore.'));
      };
      const timer = setTimeout(fail,12000);
      window.gm_authFailure = fail;
      window[callback] = async () => {
        try {
          const library = await window.google.maps.importLibrary('places');
          if (!library.PlaceSearchElement || !library.PlaceDetailsElement) return fail();
          stop();
          resolve(library);
        } catch { fail(); }
      };
      script.async = true;
      script.referrerPolicy = 'strict-origin';
      script.onerror = fail;
      script.src = src.href;
      document.head.append(script);
    });
  }

  async function loadPlaces() {
    if (!user || !online() || !options.placesEnabled) throw new Error('Connect and sign in to explore nearby places.');
    const epoch = generation;
    placesLibrary ||= startPlaces().catch(error => { placesLibrary = null; throw error; });
    const library = await placesLibrary;
    if (generation !== epoch || !user) throw new Error('Your account changed. Search again.');
    return library;
  }

  // Places requests are made explicitly from Explore. They must never enter
  // the travel outbox or replay automatically after reconnecting.
  async function places(data) {
    if (!user) throw new Error('Sign in with Google to explore nearby places.');
    if (!online()) throw new Error('Connect to the internet to explore nearby places.');
    if (!options.appCheckSiteKey) throw new Error('Explore needs Firebase App Check.');
    const {fn,app} = cloud, epoch = generation;
    const call = fn.httpsCallable(fn.getFunctions(app,'us-central1'),'explorePlaces',{timeout:60000});
    const result = await call(data);
    if (epoch !== generation || !user) throw new Error('Your account changed. Search again.');
    return result.data;
  }

  // This path is intentionally separate from the offline travel outbox.
  // Never derive analytics from private records or publish on sign-in.
  function summaryOK(data) {
    const exact = (obj, keys) => obj && typeof obj === 'object' && !Array.isArray(obj) &&
      Object.keys(obj).length === keys.length && keys.every(k => Object.hasOwn(obj,k));
    const nonnegative = n => Number.isSafeInteger(n) && n >= 0;
    return exact(data,['name','counts','updated']) && typeof data.name === 'string' &&
      nonnegative(data.updated) &&
      exact(data.counts,['view','pick','import','edit','note','file','export']) &&
      Object.values(data.counts).every(nonnegative);
  }

  async function shareUsage(data) {
    if (!user || !online()) throw new Error('Connect and sign in to change usage sharing.');
    if (admin && data !== null) throw new Error('Organizer usage is excluded from reporting.');
    if (data !== null && !summaryOK(data)) throw new Error('Invalid activity summary.');
    const {fs,database} = cloud;
    const ref = fs.doc(database,'usage',user.uid);
    if (data === null) await fs.deleteDoc(ref);
    else await fs.setDoc(ref,clone(data));
  }

  async function usage() {
    if (!user) return [];
    if (!online()) throw new Error('Connect to view current activity summaries.');
    const {fs,database} = cloud;
    const owner = user.uid, epoch = generation, wasAdmin = admin;
    const docs = wasAdmin
      ? (await fs.getDocsFromServer(fs.collection(database,'usage'))).docs.filter(d => d.id !== owner)
      : [await fs.getDocFromServer(fs.doc(database,'usage',owner))];
    if (epoch !== generation || !user || wasAdmin !== admin) return [];
    return docs.map(d => d.data()).filter(summaryOK);
  }

  // Transactional increments cannot recreate a report after an opt-out on
  // another device. They also avoid losing simultaneous changes from two tabs.
  async function incrementUsage(action) {
    if (!user || admin || !online()) return null;
    const {fs,database} = cloud;
    const epoch = generation;
    const ref = fs.doc(database,'usage',user.uid);
    return fs.runTransaction(database,async tx => {
      const report = (await tx.get(ref)).data();
      if (!summaryOK(report) || !Object.hasOwn(report.counts,action) ||
          generation !== epoch || !user || admin) return null;
      const next = {...report,updated:Date.now(),
        counts:{...report.counts,[action]:report.counts[action]+1}};
      tx.update(ref,next);
      return next;
    });
  }

  async function sendMetric(action,consent) {
    if (consent !== true || !user || admin || !online() || !options.appCheckSiteKey) return;
    if (!['view','pick','import','edit','note','file','export'].includes(action)) return;
    const {fn,app}=cloud;
    const callable = fn.httpsCallable(fn.getFunctions(app,'us-central1'),'reportFeature',{timeout:30000});
    await callable({action,consent:true});
  }

  function init(config = {}) {
    if (startPromise) return startPromise;
    options = config;
    startPromise = (async () => {
      try { db = await openDB(); }
      catch {
        hint = 'Local storage is unavailable. Allow site storage, then reload.';
        changed();
        return;
      }
      window.addEventListener('online', () => {
        if (!closing) restartRecords?.();
        retry().catch(() => {});
        changed();
      });
      window.addEventListener('offline', () => {
        invalidateSnapshot();
        if (cloud && !user && cloud.auth.currentUser) observeAccount(cloud.auth.currentUser,true);
        changed();
      });
      if (options.firebase) {
        const checkQueue = () => {
          if (!user || !scope || closing) return;
          const epoch = generation;
          rowsFor(scope).catch(() => {
            if (generation !== epoch) return;
            syncError = 'Could not check local changes. Reload to check sync.';
            statusChanged();
          });
        };
        try {
          if (window.BroadcastChannel) {
            queueChannel = new window.BroadcastChannel('conference-planner:queue');
            queueChannel.onmessage = checkQueue;
          }
        } catch { /* Browser storage policies can disable cross-tab messaging. */ }
        window.addEventListener('focus',checkQueue);
        await connect();
      }
      else scope = LOCAL;
    })();
    return startPromise;
  }

  window.TripStore = Object.freeze({
    init, status, login, logout, retry, list, save, saveInterests, saveExpenses, remove, attach, blob,
    removeFile:id => remove([id]), ask, community, places, loadPlaces, usage, shareUsage, incrementUsage, sendMetric
  });
})();

importScripts('/api.js');

const CACHE = 'xiaoli-mobile-v1';
const SHELL = ['/', '/index.html', '/style.css', '/theme.css', '/mobile.css', '/client.js', '/bootstrap.js', '/api.js', '/merge.js', '/sync-crypto.js', '/github-remote.js', '/sync-ui.js', '/manifest.webmanifest', '/icon.svg', '/icon-192.png', '/icon-512.png'];
const DB = 'xiaoli-mobile';

function database() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      db.createObjectStore('state');
      db.createObjectStore('photos');
      db.createObjectStore('safety');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
async function transaction(names, mode, work) {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(names, mode);
    let result;
    tx.oncomplete = () => {db.close(); resolve(result);};
    tx.onerror = () => {db.close(); reject(tx.error);};
    tx.onabort = () => {db.close(); reject(tx.error || new Error('本地写入中断'));};
    work(tx, value => {result = value;});
  });
}
const read = (name, key) => transaction([name], 'readonly', (tx, done) => {
  const request = tx.objectStore(name).get(key);
  request.onsuccess = () => done(request.result);
});
const store = {
  async getState() {return await read('state', 'current') || XiaoliMobileApi.empty();},
  putState(next) {
    return transaction(['state'], 'readwrite', (tx, done) => {
      const bucket = tx.objectStore('state');
      const request = bucket.get('current');
      request.onsuccess = () => {
        const current = request.result || XiaoliMobileApi.empty();
        if (current.revision !== next.revision) {done(null); return;}
        const saved = {...next, revision: current.revision + 1};
        bucket.put(saved, 'current');
        done(saved);
      };
    });
  },
  getPhoto(path) {return read('photos', path);},
  putPhoto(path, blob) {return transaction(['photos'], 'readwrite', tx => tx.objectStore('photos').put(blob, path));},
  restore(state, photos, safety) {
    return transaction(['state', 'photos', 'safety'], 'readwrite', (tx, done) => {
      tx.objectStore('safety').put(safety, new Date().toISOString());
      const current = tx.objectStore('state').get('current');
      current.onsuccess = () => {
        const revision = (current.result || XiaoliMobileApi.empty()).revision + 1;
        tx.objectStore('state').put({...state, revision}, 'current');
        const bucket = tx.objectStore('photos');
        for (const [path, blob] of photos) bucket.put(blob, path);
        done(revision);
      };
    });
  }
};
const api = XiaoliMobileApi.createApi(store);
self.addEventListener('install', event => event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', event => event.waitUntil(Promise.all([self.clients.claim(), caches.keys().then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key))))])));
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/photos/')) {event.respondWith(api(event.request)); return;}
  if (event.request.method === 'GET') event.respondWith(caches.match(event.request).then(hit => hit || fetch(event.request)));
});

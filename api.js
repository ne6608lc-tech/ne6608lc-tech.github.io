(function (root) {
  const empty = () => ({revision: 0, days: {}, words: [], weights: {}});
  const json = (value, status = 200) => new Response(JSON.stringify(value), {status, headers: {'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store'}});
  const photoName = /^\/photos\/[a-f0-9-]{36}\.(jpg|png|webp)$/;
  const types = {'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp'};
  const bytesToBase64 = bytes => {
    let value = '';
    for (let i = 0; i < bytes.length; i += 8192) value += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return btoa(value);
  };
  const base64ToBytes = value => Uint8Array.from(atob(value), char => char.charCodeAt(0));
  const digest = async bytes => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))).map(x => x.toString(16).padStart(2, '0')).join('');
  const referencedPhotos = state => [...new Set(Object.values(state.days).flatMap(day => [...Object.values(day.meals).map(meal => meal.photo), ...day.workouts.map(workout => workout.photo)]).filter(Boolean))];
  function validState(state) {
    return state && Number.isSafeInteger(state.revision) && state.revision >= 0 && state.days && typeof state.days === 'object' && !Array.isArray(state.days) && Array.isArray(state.words) && state.weights && typeof state.weights === 'object' && !Array.isArray(state.weights) && Object.values(state.days).every(day => day && Array.isArray(day.tasks) && Array.isArray(day.english) && Array.isArray(day.workouts) && day.meals && ['breakfast', 'lunch', 'dinner'].every(key => day.meals[key] && Array.isArray(day.meals[key].foods) && (!day.meals[key].photo || photoName.test(day.meals[key].photo))) && day.workouts.every(item => !item.photo || photoName.test(item.photo)));
  }
  function imageMatches(bytes, type) {
    if (type === 'image/jpeg') return bytes.length > 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
    if (type === 'image/png') return bytes.length >= 8 && [137, 80, 78, 71, 13, 10, 26, 10].every((x, i) => bytes[i] === x);
    if (type === 'image/webp') return bytes.length >= 12 && new TextDecoder().decode(bytes.subarray(0, 4)) === 'RIFF' && new TextDecoder().decode(bytes.subarray(8, 12)) === 'WEBP';
    return false;
  }
  async function packageData(store) {
    const state = await store.getState();
    const photos = [];
    for (const photoPath of referencedPhotos(state)) {
      if (!photoName.test(photoPath)) throw new Error('照片路径无效');
      const photo = await store.getPhoto(photoPath);
      if (!photo) throw new Error('备份缺少照片');
      const bytes = new Uint8Array(await photo.arrayBuffer());
      photos.push({path: photoPath, type: photo.type, sha256: await digest(bytes), data: bytesToBase64(bytes)});
    }
    return {format: 'xiaoli-mobile-backup', version: 1, createdAt: new Date().toISOString(), state, photos};
  }
  async function inspectPackage(bundle) {
    if (bundle?.format !== 'xiaoli-mobile-backup' || bundle.version !== 1 || !validState(bundle.state) || !Array.isArray(bundle.photos)) throw new Error('备份包版本或内容无效');
    const photos = new Map();
    for (const item of bundle.photos) {
      if (!photoName.test(item.path) || photos.has(item.path) || !types[item.type] || !item.path.endsWith('.' + types[item.type]) || typeof item.data !== 'string') throw new Error('照片清单无效');
      const bytes = base64ToBytes(item.data);
      if (bytes.length > 8 * 1024 * 1024 || !imageMatches(bytes, item.type) || await digest(bytes) !== item.sha256) throw new Error('照片校验失败');
      photos.set(item.path, new Blob([bytes], {type: item.type}));
    }
    for (const path of referencedPhotos(bundle.state)) if (!photos.has(path)) throw new Error('备份包缺少照片');
    return {state: bundle.state, photos};
  }
  function createApi(store) {
    return async request => {
      const url = new URL(request.url);
      const path = url.pathname;
      try {
        if (path === '/api/state') {
          if (request.method === 'GET') return json(await store.getState());
          if (request.method === 'PUT') {
            const state = await request.json();
            if (!validState(state)) return json({error: '数据格式错误'}, 400);
            const saved = await store.putState(state);
            return saved ? json(saved) : json({error: '数据已变化，请重新打开页面'}, 409);
          }
        }
        if (path === '/api/info' && request.method === 'GET') return json({dataDir: '当前手机的应用本地数据'});
        if (path === '/api/photos' && request.method === 'POST') {
          const type = request.headers.get('Content-Type')?.split(';')[0];
          if (!types[type]) return json({error: '仅支持 JPG、PNG 或 WebP'}, 400);
          const bytes = new Uint8Array(await request.arrayBuffer());
          if (!bytes.length || bytes.length > 8 * 1024 * 1024) return json({error: '图片超过 8 MB 或为空'}, 413);
          if (!imageMatches(bytes, type)) return json({error: '图片内容与格式不符'}, 400);
          const photoPath = `/photos/${crypto.randomUUID()}.${types[type]}`;
          await store.putPhoto(photoPath, new Blob([bytes], {type}));
          return json({path: photoPath}, 201);
        }
        if (photoName.test(path) && request.method === 'GET') {
          const photo = await store.getPhoto(path);
          return photo ? new Response(photo, {headers: {'Content-Type': photo.type, 'Cache-Control': 'no-store'}}) : json({error: '照片不存在'}, 404);
        }
        if (path === '/api/backup' && request.method === 'GET') return new Response(JSON.stringify(await packageData(store)), {headers: {'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store'}});
        if (path === '/api/sync-snapshot' && request.method === 'GET') return json(await packageData(store));
        if (path === '/api/sync-apply' && request.method === 'POST') {
          const data = await inspectPackage(await request.json());
          const safety = JSON.stringify(await packageData(store));
          await store.restore(data.state, data.photos, safety);
          return json({ok: true});
        }
        if (path === '/api/restore' && request.method === 'POST') {
          const raw = await request.text();
          if (raw.length > 256 * 1024 * 1024) return json({error: '备份包超过 256 MB'}, 413);
          const data = await inspectPackage(JSON.parse(raw));
          const safety = JSON.stringify(await packageData(store));
          await store.restore(data.state, data.photos, safety);
          return json({ok: true, safetyPath: '当前手机应用内的恢复前安全副本'});
        }
        return json({error: '未找到接口'}, 404);
      } catch (error) {return json({error: error instanceof SyntaxError ? '备份包不是有效文件' : error.message || '本地数据操作失败'}, 400);}
    };
  }
  root.XiaoliMobileApi = {createApi, empty, packageData, inspectPackage};
  if (typeof module !== 'undefined') module.exports = root.XiaoliMobileApi;
})(globalThis);

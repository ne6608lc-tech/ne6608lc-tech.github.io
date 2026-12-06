(function (root) {
  const encode = value => new TextEncoder().encode(JSON.stringify(value));
  const decode = value => JSON.parse(new TextDecoder().decode(value));
  const base64 = bytes => {
    let value = '';
    for (let i = 0; i < bytes.length; i += 8192) value += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return btoa(value);
  };
  const unbase64 = value => Uint8Array.from(atob(value.replace(/\s/g, '')), char => char.charCodeAt(0));
  function createRemote({repo, token, passphrase, fetcher = fetch}) {
    if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) throw new Error('私有仓库格式应为 用户名/仓库名');
    if (!token || !passphrase) throw new Error('需要仓库令牌和同步口令');
    const rootUrl = `https://api.github.com/repos/${repo}/contents/`;
    const headers = {'Accept': 'application/vnd.github+json', 'Authorization': `Bearer ${token}`, 'X-GitHub-Api-Version': '2022-11-28'};
    async function verifyPrivate() {
      const response = await fetcher(`https://api.github.com/repos/${repo}`, {headers, cache: 'no-store'});
      if (!response.ok) throw new Error('无法访问同步仓库，请检查仓库名和令牌权限');
      if (!(await response.json()).private) throw new Error('同步仓库必须设置为私有，已停止传输');
    }
    async function read(file) {
      const response = await fetcher(rootUrl + file, {headers, cache: 'no-store'});
      if (response.status === 404) return null;
      if (!response.ok) throw new Error(`无法读取 GitHub 私有仓库（${response.status}）`);
      const result = await response.json();
      if (result.content && result.encoding === 'base64') return {sha: result.sha, value: decode(unbase64(result.content))};
      if (!result.sha) throw new Error('云端文件格式无效');
      const blob = await fetcher(`https://api.github.com/repos/${repo}/git/blobs/${result.sha}`, {headers, cache: 'no-store'});
      if (!blob.ok) throw new Error(`无法读取 GitHub 照片（${blob.status}）`);
      const value = await blob.json();
      if (!value.content || value.encoding !== 'base64') throw new Error('云端照片格式无效');
      return {sha: result.sha, value: decode(unbase64(value.content))};
    }
    async function write(file, value, sha) {
      const bytes = encode(value);
      if (bytes.length > 90 * 1024 * 1024) throw new Error('单个同步文件超过 90 MB');
      const body = {message: `Update Xiaoli sync ${file}`, content: base64(bytes)};
      if (sha) body.sha = sha;
      const response = await fetcher(rootUrl + file, {method: 'PUT', headers: {...headers, 'Content-Type': 'application/json'}, body: JSON.stringify(body)});
      if (response.status === 409 || response.status === 422) throw new Error('云端数据已变化，请重新同步');
      if (!response.ok) throw new Error(`无法写入 GitHub 私有仓库（${response.status}）`);
      return (await response.json()).content.sha;
    }
    async function pull() {
      await verifyPrivate();
      const manifestFile = await read('xiaoli-sync.json');
      if (!manifestFile) return {sha: null, packageValue: {format: 'xiaoli-mobile-backup', version: 1, createdAt: '', state: {revision: 0, days: {}, words: [], weights: {}}, photos: []}, photoNames: new Set()};
      const manifest = await XiaoliSyncCrypto.decrypt(manifestFile.value, passphrase);
      if (manifest?.format !== 'xiaoli-sync' || manifest.version !== 1 || !Array.isArray(manifest.photos)) throw new Error('云端同步格式无效');
      const photos = [];
      for (const name of manifest.photos) {
        if (!/^\/[a-f0-9-]{36}\.(jpg|png|webp)$/.test(name)) throw new Error('云端照片名称无效');
        const entry = await read(`photos${name}.json`);
        if (!entry) throw new Error('云端缺少照片');
        photos.push(await XiaoliSyncCrypto.decrypt(entry.value, passphrase));
      }
      const packageValue = {format: 'xiaoli-mobile-backup', version: 1, createdAt: '', state: manifest.state, photos};
      await XiaoliMobileApi.inspectPackage(packageValue);
      return {sha: manifestFile.sha, packageValue, photoNames: new Set(manifest.photos)};
    }
    async function push(packageValue, previous) {
      await XiaoliMobileApi.inspectPackage(packageValue);
      const names = [];
      for (const photo of packageValue.photos) {
        const name = photo.path.slice('/photos'.length);
        names.push(name);
        if (previous.photoNames.has(name)) continue;
        const file = `photos${name}.json`;
        const existing = await read(file);
        if (existing) throw new Error('云端已有同名照片，请检查冲突');
        await write(file, await XiaoliSyncCrypto.encrypt(photo, passphrase), null);
      }
      const manifest = {format: 'xiaoli-sync', version: 1, state: packageValue.state, photos: names};
      return write('xiaoli-sync.json', await XiaoliSyncCrypto.encrypt(manifest, passphrase), previous.sha);
    }
    return {pull, push};
  }
  root.XiaoliGitHubRemote = {createRemote};
  if (typeof module !== 'undefined') module.exports = root.XiaoliGitHubRemote;
})(globalThis);

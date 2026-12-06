(function () {
  const dialog = document.getElementById('data-dialog');
  dialog.querySelector('.camera-panel').insertAdjacentHTML('beforeend', `<section class="sync-panel"><h3>手动同步</h3><p class="muted-small">联网后点击同步。仓库令牌和同步口令只在当前页面暂存，不写入备份。</p><label class="field"><span>GitHub 私有仓库（用户名/仓库名）</span><input id="sync-repo" autocomplete="off"></label><label class="field"><span>仅限该仓库的访问令牌</span><input id="sync-token" type="password" autocomplete="off"></label><label class="field"><span>同步口令（两台设备填写相同内容）</span><input id="sync-passphrase" type="password" autocomplete="off"></label><button class="button primary" id="sync-button" type="button">立即同步</button><p class="muted-small" id="sync-status" role="status"></p></section>`);
  const repoInput = document.getElementById('sync-repo');
  const status = document.getElementById('sync-status');
  repoInput.value = localStorage.getItem('xiaoli-sync-repo') || '';
  const empty = {revision: 0, days: {}, words: [], weights: {}};
  const referenced = state => [...new Set(Object.values(state.days).flatMap(day => [...Object.values(day.meals).map(meal => meal.photo), ...day.workouts.map(item => item.photo)]).filter(Boolean))];
  const same = (a, b) => JSON.stringify({...a, revision: 0}) === JSON.stringify({...b, revision: 0});
  const readLocal = async () => {
    const response = await fetch('/api/sync-snapshot', {cache: 'no-store'});
    if (!response.ok) throw new Error((await response.json()).error || '本机数据读取失败');
    return response.json();
  };
  async function sync() {
    const button = document.getElementById('sync-button');
    const repo = repoInput.value.trim(), token = document.getElementById('sync-token').value.trim(), passphrase = document.getElementById('sync-passphrase').value;
    if (!repo || !token || !passphrase) {status.textContent = '请填写私有仓库、令牌和同步口令'; return;}
    button.disabled = true; status.textContent = '正在读取两端数据……';
    try {
      const remote = XiaoliGitHubRemote.createRemote({repo, token, passphrase});
      const [local, cloud] = await Promise.all([readLocal(), remote.pull()]);
      const base = JSON.parse(localStorage.getItem(`xiaoli-sync-base:${repo}`) || 'null') || empty;
      const merged = XiaoliMerge.mergeStates(base, local.state, cloud.packageValue.state);
      if (merged.conflicts.length) throw new Error(`有 ${merged.conflicts.length} 处同时修改，未覆盖任一端。请先导出两端备份，再处理冲突。`);
      const photos = new Map();
      for (const item of [...local.photos, ...cloud.packageValue.photos]) {
        const previous = photos.get(item.path);
        if (previous && previous.sha256 !== item.sha256) throw new Error('两端存在同名但内容不同的照片');
        photos.set(item.path, item);
      }
      const wanted = new Set(referenced(merged.state));
      const packageValue = {format: 'xiaoli-mobile-backup', version: 1, createdAt: new Date().toISOString(), state: merged.state, photos: [...photos.values()].filter(item => wanted.has(item.path))};
      await XiaoliMobileApi.inspectPackage(packageValue);
      if (!cloud.sha || !same(merged.state, cloud.packageValue.state) || packageValue.photos.length !== cloud.packageValue.photos.length) {
        status.textContent = '正在上传加密数据……';
        await remote.push(packageValue, cloud);
      }
      if (!same(merged.state, local.state) || packageValue.photos.length !== local.photos.length) {
        status.textContent = '正在更新本机记录……';
        const response = await fetch('/api/sync-apply', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(packageValue)});
        if (!response.ok) throw new Error((await response.json()).error || '本机同步写入失败');
      }
      localStorage.setItem('xiaoli-sync-repo', repo);
      localStorage.setItem(`xiaoli-sync-base:${repo}`, JSON.stringify(merged.state));
      status.textContent = '同步完成';
      if (typeof load === 'function') await load();
    } catch (error) {status.textContent = `同步失败：${error.message}`;}
    finally {button.disabled = false;}
  }
  document.getElementById('sync-button').addEventListener('click', sync);
})();

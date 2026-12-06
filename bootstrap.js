(async () => {
  const target = document.getElementById('app-content');
  try {
    if (!('serviceWorker' in navigator) || !('indexedDB' in window)) throw new Error('当前浏览器不支持本地离线数据');
    await navigator.serviceWorker.register('/sw.js', {scope: '/'});
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), {once: true});
      return;
    }
    navigator.storage?.persist?.().catch(() => {});
    window.XIAOLI_MOBILE = true;
    const script = document.createElement('script');
    script.src = '/client.js';
    document.body.appendChild(script);
  } catch (error) {target.textContent = `无法启动手机本地版：${error.message}`;}
})();

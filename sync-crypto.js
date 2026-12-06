(function (root) {
  const encode = value => new TextEncoder().encode(value);
  const decode = value => new TextDecoder().decode(value);
  const base64 = bytes => {
    let value = '';
    for (let i = 0; i < bytes.length; i += 8192) value += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return btoa(value);
  };
  const unbase64 = value => Uint8Array.from(atob(value), char => char.charCodeAt(0));
  async function keyFor(passphrase, salt) {
    if (typeof passphrase !== 'string' || passphrase.length < 12) throw new Error('同步口令至少需要 12 个字符');
    const material = await crypto.subtle.importKey('raw', encode(passphrase), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({name: 'PBKDF2', salt, iterations: 200000, hash: 'SHA-256'}, material, {name: 'AES-GCM', length: 256}, false, ['encrypt', 'decrypt']);
  }
  async function encrypt(value, passphrase, salt = crypto.getRandomValues(new Uint8Array(16))) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await keyFor(passphrase, salt);
    const bytes = await crypto.subtle.encrypt({name: 'AES-GCM', iv}, key, encode(JSON.stringify(value)));
    return {version: 1, salt: base64(salt), iv: base64(iv), data: base64(new Uint8Array(bytes))};
  }
  async function decrypt(envelope, passphrase) {
    if (envelope?.version !== 1 || typeof envelope.salt !== 'string' || typeof envelope.iv !== 'string' || typeof envelope.data !== 'string') throw new Error('同步数据格式无效');
    try {
      const salt = unbase64(envelope.salt), iv = unbase64(envelope.iv);
      if (salt.length !== 16 || iv.length !== 12) throw new Error('格式错误');
      const key = await keyFor(passphrase, salt);
      return JSON.parse(decode(await crypto.subtle.decrypt({name: 'AES-GCM', iv}, key, unbase64(envelope.data))));
    } catch {throw new Error('同步口令错误或云端数据损坏');}
  }
  root.XiaoliSyncCrypto = {encrypt, decrypt};
  if (typeof module !== 'undefined') module.exports = root.XiaoliSyncCrypto;
})(globalThis);

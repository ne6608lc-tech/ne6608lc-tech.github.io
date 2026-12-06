(function (root) {
  const missing = Symbol('missing');
  const equal = (a, b) => a === b || a !== missing && b !== missing && JSON.stringify(a) === JSON.stringify(b);
  const plain = value => value !== missing && value !== null && typeof value === 'object' && !Array.isArray(value);
  const recordList = value => Array.isArray(value) && value.every(item => plain(item) && Number.isSafeInteger(item.id));
  function mergeValue(base, local, remote, path, conflicts) {
    if (equal(local, remote)) return local;
    if (equal(local, base)) return remote;
    if (equal(remote, base)) return local;
    if (plain(local) && plain(remote) && (plain(base) || base === missing)) {
      const output = {};
      const keys = new Set([...Object.keys(base === missing ? {} : base), ...Object.keys(local), ...Object.keys(remote)]);
      for (const key of keys) {
        const result = mergeValue(plain(base) && key in base ? base[key] : missing, key in local ? local[key] : missing, key in remote ? remote[key] : missing, `${path}.${key}`, conflicts);
        if (result !== missing) output[key] = result;
      }
      return output;
    }
    if (recordList(local) && recordList(remote) && (recordList(base) || base === missing)) {
      const baseMap = new Map((base === missing ? [] : base).map(item => [item.id, item]));
      const localMap = new Map(local.map(item => [item.id, item]));
      const remoteMap = new Map(remote.map(item => [item.id, item]));
      const ids = new Set([...baseMap.keys(), ...localMap.keys(), ...remoteMap.keys()]);
      const output = [];
      for (const id of ids) {
        const item = mergeValue(baseMap.get(id) ?? missing, localMap.get(id) ?? missing, remoteMap.get(id) ?? missing, `${path}[${id}]`, conflicts);
        if (item !== missing) output.push(item);
      }
      return output;
    }
    conflicts.push(path);
    return local;
  }
  function mergeStates(base, local, remote) {
    const conflicts = [];
    const b = {...base, revision: 0}, l = {...local, revision: 0}, r = {...remote, revision: 0};
    const state = mergeValue(b, l, r, 'state', conflicts);
    state.revision = remote.revision;
    return {state, conflicts};
  }
  root.XiaoliMerge = {mergeStates};
  if (typeof module !== 'undefined') module.exports = root.XiaoliMerge;
})(globalThis);

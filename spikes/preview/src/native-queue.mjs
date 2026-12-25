/**
 * Serialize IPC requests and skip queued stale selections.
 * The already-running native call is allowed to finish; the newest request
 * (including close) is always applied afterwards. No unhandled rejection.
 */
export function createPreviewQueue(send) {
  let tail = Promise.resolve();
  let generation = 0;
  return function request(name) {
    const current = ++generation;
    const result = tail.then(async () => {
      if (current !== generation) return false;
      await send(name);
      return current === generation;
    });
    tail = result.catch(() => {});
    return result;
  };
}

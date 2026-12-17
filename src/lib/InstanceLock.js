/**
 * Try to acquire an exclusive lock for this app instance.
 * Uses the Web Locks API so the browser automatically releases the lock
 * when the window/tab is closed, reloaded, or crashes.
 *
 * @param {string} lockName
 * @returns {Promise<boolean>} true if this is the only running instance, false if another window holds the lock
 */
export function acquireInstanceLock(lockName = 'edutiek-assessment-corrector') {
  if (!navigator.locks) {
    // Fallback if Web Locks API is not available (e.g. non-secure context)
    return Promise.resolve(true);
  }

  return new Promise((resolve) => {
    navigator.locks.request(lockName, { ifAvailable: true }, (lock) => {
      if (!lock) {
        resolve(false);
        return;
      }

      // Keep the lock held until the window/tab is closed
      resolve(true);
      return new Promise(() => {});
    });
  });
}

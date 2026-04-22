const WINDOW_MS = 60 * 1000; // window size of 1 min
const MAX_REQUESTS = 5;
const CLEANUP_INTERVAL_MS = 5 * 60 * 1000; // run every 5 minutes

const store = new Map();

function getUserData(userId) {

  // map will look like 
  //  "hemang" => {
  //     timestamps: [t1, t2, t3, t4, t5],                                                                               
  //     totalRequests: 5,                                                                                                                           
  //     blockedRequests: 1
  //   }  


  if (!store.has(userId)) {
    store.set(userId, { timestamps: [], totalRequests: 0, blockedRequests: 0 });
  }
  return store.get(userId);
}


function checkRateLimit(userId) {
  const now = Date.now();
  const windowStart = now - WINDOW_MS;
  const data = getUserData(userId);

  data.timestamps = data.timestamps.filter((t) => t > windowStart);

  if (data.timestamps.length >= MAX_REQUESTS) {
    data.blockedRequests += 1;
    const retryAfterMs = data.timestamps[0] + WINDOW_MS - now;
    return { allowed: false, remaining: 0, retryAfterMs };
  }

  data.timestamps.push(now);
  data.totalRequests += 1;
  return { allowed: true, remaining: MAX_REQUESTS - data.timestamps.length, retryAfterMs: 0 };
}

function getStats() {
  const stats = {};
  const now = Date.now();
  const windowStart = now - WINDOW_MS;

  for (const [userId, data] of store.entries()) {
    const currentWindowCount = data.timestamps.filter((t) => t > windowStart).length;
    stats[userId] = {
      totalRequests: data.totalRequests,
      blockedRequests: data.blockedRequests,
      currentWindowCount,
      remainingInWindow: Math.max(0, MAX_REQUESTS - currentWindowCount),
    };
  }
  return stats;
}

// Clearing users data when last request was more than one window ago
function cleanup() {
  const cutoff = Date.now() - WINDOW_MS;
  let removed = 0;
  for (const [userId, data] of store.entries()) {
    const lastSeen = data.timestamps.at(-1) ?? 0;
    if (lastSeen < cutoff) {
      store.delete(userId);
      removed++;
    }
  }
  if (removed > 0) {
    console.log(`[cleanup] evicted ${removed} inactive user(s). Store size: ${store.size}`);
  }
}

const cleanupTimer = setInterval(cleanup, CLEANUP_INTERVAL_MS);
cleanupTimer.unref();  // run only when there are active request, no need to keep the process alive just for cleanup

function _reset() {
  store.clear();
}

module.exports = { checkRateLimit, getStats, _reset };

# Rate-Limited API Service

A production-considerate in-memory rate-limited API built with Node.js and Express.

---

## Steps to run the project

**Prerequisites:** Node.js v18+

```bash
# 1. Clone the repo
git clone https://github.com/hemang191/api-rate-limiting.git
cd api-rate-limiting

# 2. Install dependencies
npm install

# 3. Start the server
npm start
```

Server runs on `http://localhost:3000` by default. Port can be overridden via the `PORT` env variable.

### Try it out

```bash
# Send a request
curl -X POST http://localhost:3000/request \
  -H "Content-Type: application/json" \
  -d '{"user_id": "alice", "payload": "hello"}'

# View stats
curl http://localhost:3000/stats
```

---

## API

### POST /request

Rate limited to 5 requests per user per minute.

**Request body:**
```json
{
  "user_id": "alice",
  "payload": "any value"
}
```

**Success (200):**
```json
{
  "success": true,
  "userId": "alice",
  "remainingRequests": 3,
  "message": "Request processed successfully."
}
```

**Rate limit exceeded (429):**
```json
{
  "error": "Rate limit exceeded. Max 5 requests per minute.",
  "retryAfterSeconds": 58
}
```

Also sets the standard `Retry-After` HTTP header.

---

### GET /stats

Returns per-user request statistics.

**Response (200):**
```json
{
  "alice": {
    "totalRequests": 5,
    "blockedRequests": 1,
    "currentWindowCount": 5,
    "remainingInWindow": 0
  }
}
```

| Field | Description |
|---|---|
| `totalRequests` | All requests ever allowed for this user |
| `blockedRequests` | All requests rejected due to rate limiting |
| `currentWindowCount` | Requests in the current 60s window |
| `remainingInWindow` | How many more requests are allowed right now |

---

## Design decisions

### Sliding window log (not fixed window)
A fixed window resets the counter every minute on the clock. This allows a burst — a user could send 5 requests at 12:00:59 and another 5 at 12:01:00. The sliding window tracks actual timestamps and always looks at the last 60 seconds from *now*, so a user can never burst more than 5 requests in any 60-second period.

### In-memory Map
Each entry stores `{ timestamps[], totalRequests, blockedRequests }` per user. The timestamps array is the source of truth — everything else is derived from it. Simple, fast, and requires no external dependency.

### Concurrency safety
Node.js is single-threaded. The event loop processes one request at a time, so the read-modify-write on the timestamps array is atomic with no race conditions within a single process. No mutex or locking needed.

### TTL cleanup
A background timer runs every 5 minutes and evicts users whose last request was more than 60 seconds ago. These users hold no useful rate-limiting state, so removing them keeps memory bounded over time. The timer uses `.unref()` so it won't prevent the process from exiting during tests.

### Retry-After header
When returning a `429`, the response includes a `Retry-After` header and `retryAfterSeconds` in the body. This is calculated as: `oldest_timestamp_in_window + 60s - now`, telling the client exactly when their oldest request will fall out of the window.

---

## What I would improve with more time

### 1. Distributed rate limiting with Redis
The current implementation only works correctly on a single process. In a multi-instance deployment, each instance has its own store so the rate limit is effectively multiplied. The fix is to move the sliding window state into Redis and use a Lua script to make the check-and-update atomic.

### 2. Authentication
Right now `user_id` is user-supplied in the request body and can be spoofed. In production, `user_id` should be derived from a verified JWT or session token so users can only consume their own quota.

### 3. Configurable rate limit rules
The limit (5 req/min) is hardcoded. A real system would support per-user or per-tier limits (e.g. free vs paid), loaded from config or a database.

### 4. Persistence across restarts
All state lives in memory and is lost on restart. Storing state in Redis would solve both this and the distributed problem above.
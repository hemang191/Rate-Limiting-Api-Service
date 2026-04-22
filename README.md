# Rate-Limited API Service

A production-considerate in-memory rate-limited API built with Node.js and Express.

## How it works

Each user gets a **sliding window** of 60 seconds. The store tracks the timestamp of every request per user. On each incoming request:

1. Timestamps older than 60s are dropped from the user's list
2. If the remaining count is **≥ 5** → reject with `429`
3. Otherwise → push the current timestamp and allow the request

## Project structure

```
src/
  index.js    — Express app entry point
  store.js    — In-memory store, rate limit logic, TTL cleanup
  routes.js   — Route handlers
.env          — Environment config (PORT)
```

## Setup

```bash
npm install
npm start
```
Server runs on `http://localhost:3000` by default.

## API

### POST /request

Accepts a request on behalf of a user. Rate limited to 5 requests per user per minute.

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



## Memory cleanup

A background timer runs every 5 minutes and evicts users whose last request was more than 60 seconds ago. These users hold no useful rate-limiting state, so removing them keeps memory bounded. The timer uses `.unref()` so it won't prevent the process from exiting (important for clean test teardowns).

## Limitations

| Limitation | Production solution |
|---|---|
| Single-process only — rate limits are not shared across multiple server instances . We. can use Redis with a Lua script for atomic distributed rate limiting |
| State is lost on restart | Persist timestamps to Redis or a database |
| No authentication — `user_id` is user-supplied and can be spoofed | Derive `user_id` from a verified JWT or session token |

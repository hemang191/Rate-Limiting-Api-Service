const { Router } = require('express');
const { checkRateLimit, getStats } = require('./store');

const router = Router();

router.post('/request', (req, res) => {
  const { payload, user_id } = req.body;

  if (payload === undefined) {
    return res.status(400).json({ error: 'payload is required.' });
  }
  if (!user_id || typeof user_id !== 'string' || user_id.trim() === '') {
    return res.status(400).json({ error: 'user_id is required and must be a non-empty string.' });
  }

  const { allowed, remaining, retryAfterMs } = checkRateLimit(user_id.trim());

  if (!allowed) {
    const retryAfterSec = Math.ceil(retryAfterMs / 1000);
    res.set('Retry-After', retryAfterSec);
    return res.status(429).json({
      error: 'Rate limit exceeded. Max 5 requests per minute.',
      retryAfterSeconds: retryAfterSec,
    });
  }

  return res.status(200).json({
    success: true,
    userId: user_id.trim(),
    remainingRequests: remaining,
    message: 'Request processed successfully.',
  });
});

router.get('/stats', (req, res) => {
  const stat = getStats(); 
  return res.status(200).json(stat);
});

module.exports = router;

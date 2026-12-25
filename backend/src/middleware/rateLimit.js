const rateLimit = require('express-rate-limit');

const jsonHandler = (message) => (req, res) => res.status(429).json({ error: message });

// Brute-force protection for credential endpoints: 10 attempts per IP per 15 minutes.
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  handler: jsonHandler('Too many login attempts. Please wait 15 minutes and try again.'),
});

// Generous ceiling for everything else - stops runaway scripts without affecting normal use.
// The dashboard makes many requests per load, so this must stay well above a normal session.
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5000,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: jsonHandler('Too many requests. Please slow down and try again shortly.'),
});

module.exports = { loginLimiter, apiLimiter };

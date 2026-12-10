const rateLimit = require('express-rate-limit');

const isTestEnv = () => process.env.NODE_ENV === 'test';

// General API rate limiter: protects endpoints from burst traffic while allowing normal load
const apiLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: Number(process.env.RATE_LIMIT_MAX) || 300,
  standardHeaders: true,
  legacyHeaders: false,
  skip: isTestEnv,
  message: { success: false, message: 'Too many requests, please slow down briefly.' }
});

// Strict Auth limiter: protects login/register against brute force
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  skip: isTestEnv,
  message: { success: false, message: 'Too many authentication attempts. Please try again later.' }
});

// AI Concierge limiter: protects external LLM quotas under load
const aiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  skip: isTestEnv,
  message: { success: false, message: 'AI Assistant rate limit reached. Please wait a moment.' }
});

module.exports = {
  apiLimiter,
  authLimiter,
  aiLimiter
};

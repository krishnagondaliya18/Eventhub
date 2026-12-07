const express = require('express');
const jwt = require('jsonwebtoken');
const router = express.Router();
const User = require('../models/User');
const { chatWithAI, generateAdminInsights } = require('../services/gemini.service');
const { protect, adminOnly } = require('../middleware/auth');

/**
 * Optional auth helper: attaches req.user if valid Bearer token is provided,
 * allowing guests to still chat seamlessly.
 */
async function attachOptionalUser(req) {
  try {
    if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
      const token = req.headers.authorization.split(' ')[1];
      if (token && token !== 'null' && token !== 'undefined') {
        const secret = process.env.JWT_SECRET || 'eventhub_super_secret_key_2024';
        const decoded = jwt.verify(token, secret);
        const user = await User.findById(decoded.id).select('-password').lean();
        if (user) return user;
      }
    }
  } catch {
    // Ignore expired/invalid tokens for guest chat
  }
  return null;
}

/**
 * POST /api/ai/chat
 * Intelligent EventHub Concierge & Help Desk Agent
 * Supports Gemini Primary + Hugging Face Qwen2.5 Fallback + Live MongoDB RAG + Direct Redirects
 */
router.post('/chat', async (req, res) => {
  try {
    const { message, history, role } = req.body;
    if (!message || !message.trim()) {
      return res.status(400).json({ success: false, message: 'Message is required' });
    }

    const authUser = await attachOptionalUser(req);
    const result = await chatWithAI({
      message: message.trim(),
      history: Array.isArray(history) ? history : [],
      role: authUser?.role || role || 'user',
      user: authUser
    });

    res.json({
      success: true,
      reply: result.reply,
      events: result.events || [],
      redirect: result.redirect || null,
      comparison: result.comparison || null,
      bookings: result.bookings || [],
      supportEscalation: Boolean(result.supportEscalation),
      provider: result.provider || 'concierge'
    });
  } catch (error) {
    console.error('[AI CHAT ERROR]', error);
    res.status(500).json({
      success: false,
      message: 'AI Assistant temporarily unavailable',
      error: error.message
    });
  }
});

/**
 * POST /api/ai/admin-insights
 * Executive AI analytics for revenue, popular events, and recommendations
 * Protected for Admin role only
 */
router.post('/admin-insights', protect, adminOnly, async (req, res) => {
  try {
    const { customPrompt } = req.body;
    const data = await generateAdminInsights({ customPrompt });
    res.json(data);
  } catch (error) {
    console.error('[ADMIN AI INSIGHTS ERROR]', error);
    res.status(500).json({ success: false, message: 'Failed to generate AI insights', error: error.message });
  }
});

module.exports = router;

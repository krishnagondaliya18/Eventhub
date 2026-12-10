const express = require('express');
const router  = express.Router();
const https   = require('https');
const crypto  = require('crypto');
const jwt     = require('jsonwebtoken');
const User    = require('../models/User');
const { protect } = require('../middleware/auth');
const cache   = require('../utils/cache');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function fetchJson(url, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { headers, timeout: 6000 }, (res) => {
      let body = '';
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => {
        try {
          const parsed = JSON.parse(body || '{}');
          resolve({ ok: res.statusCode >= 200 && res.statusCode < 300, status: res.statusCode, data: parsed });
        } catch {
          reject(new Error('Invalid JSON response from Google OAuth'));
        }
      });
    });
    req.on('timeout', () => {
      req.destroy(new Error('Google verification request timed out'));
    });
    req.on('error', reject);
  });
}

function formatNameFromEmail(email) {
  const local = (email || '').split('@')[0] || 'User';
  const cleaned = local
    .replace(/[._-]+/g, ' ')
    .replace(/\d+$/g, '')
    .trim();
  if (!cleaned) return 'EventHub User';
  return cleaned.replace(/\b\w/g, (ch) => ch.toUpperCase());
}

const signToken = (id) => jwt.sign(
  { id },
  process.env.JWT_SECRET || 'eventhub_super_secret_key_2024',
  { expiresIn: process.env.JWT_EXPIRE || '7d' }
);

// POST /api/auth/register
router.post('/register', async (req, res) => {
  try {
    const { name, email, password, phone, role } = req.body;
    const exists = await User.findOne({ email });
    if (exists) return res.status(400).json({ success: false, message: 'Email already registered' });
    
    // Only allow 'user' or 'organizer' on self-registration
    const assignedRole = role === 'organizer' ? 'organizer' : 'user';
    const user  = await User.create({ name, email, password, phone, role: assignedRole });
    const token = signToken(user._id);
    res.status(201).json({ success: true, token, user });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// POST /api/auth/login
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ success: false, message: 'Provide email and password' });
    const user = await User.findOne({ email }).select('+password');
    if (!user || !(await user.comparePassword(password))) {
      return res.status(401).json({ success: false, message: 'Invalid email or password' });
    }
    const token = signToken(user._id);
    res.json({ success: true, token, user: user.toJSON() });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// GET /api/auth/google/config — expose public OAuth Client ID if configured
router.get('/google/config', (req, res) => {
  const clientId = (process.env.GOOGLE_CLIENT_ID || '').trim();
  res.json({
    success: true,
    enabled: Boolean(clientId),
    clientId: clientId || null
  });
});

// POST /api/auth/google — Google Sign-In & Sign-Up (supports verified Google OAuth tokens + clean dev fallback)
router.post('/google', async (req, res) => {
  try {
    const { idToken, credential, accessToken, email, name, avatar, role } = req.body;
    const configuredClientId = (process.env.GOOGLE_CLIENT_ID || '').trim();
    const rawIdToken = idToken || credential;

    let cleanEmail = '';
    let verifiedName = '';
    let verifiedAvatar = '';

    if (rawIdToken) {
      const tokenResp = await fetchJson(
        `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(rawIdToken)}`
      );
      const info = tokenResp.data;
      if (!tokenResp.ok || !info.email) {
        return res.status(401).json({ success: false, message: 'Invalid or expired Google credential.' });
      }
      if (info.email_verified !== true && info.email_verified !== 'true') {
        return res.status(401).json({ success: false, message: 'Google account email is not verified.' });
      }
      if (configuredClientId && info.aud !== configuredClientId) {
        return res.status(401).json({ success: false, message: 'Google token client ID mismatch.' });
      }
      cleanEmail = info.email.trim().toLowerCase();
      verifiedName = (info.name || formatNameFromEmail(cleanEmail)).trim();
      verifiedAvatar = info.picture || '';
    } else if (accessToken) {
      const profileResp = await fetchJson(
        'https://www.googleapis.com/oauth2/v3/userinfo',
        { Authorization: `Bearer ${accessToken}` }
      );
      const info = profileResp.data;
      if (!profileResp.ok || !info.email) {
        return res.status(401).json({ success: false, message: 'Invalid or expired Google access token.' });
      }
      if (info.email_verified === false) {
        return res.status(401).json({ success: false, message: 'Google account email is not verified.' });
      }
      cleanEmail = info.email.trim().toLowerCase();
      verifiedName = (info.name || formatNameFromEmail(cleanEmail)).trim();
      verifiedAvatar = info.picture || '';
    } else {
      if (configuredClientId) {
        return res.status(401).json({
          success: false,
          message: 'Google Sign-In verification token is required.'
        });
      }
      if (!email || !EMAIL_REGEX.test(email.trim())) {
        return res.status(400).json({
          success: false,
          message: 'Please provide a valid Google email address.'
        });
      }
      cleanEmail = email.trim().toLowerCase();
      verifiedName = (name && name.trim()) ? name.trim() : formatNameFromEmail(cleanEmail);
      verifiedAvatar = avatar || '';
    }

    let user = await User.findOne({ email: cleanEmail });

    if (!user) {
      const assignedRole = role === 'organizer' ? 'organizer' : 'user';
      const randomPass = crypto.randomBytes(16).toString('hex') + 'Aa1!';
      user = await User.create({
        name: verifiedName,
        email: cleanEmail,
        password: randomPass,
        role: assignedRole,
        avatar: verifiedAvatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(verifiedName)}&background=random`,
        phone: ''
      });
      await cache.del('admin:stats');
    } else if (verifiedAvatar && (!user.avatar || user.avatar.includes('ui-avatars.com'))) {
      user.avatar = verifiedAvatar;
      await user.save();
    }

    const token = signToken(user._id);
    res.json({ success: true, token, user: user.toJSON() });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// GET /api/auth/me
router.get('/me', protect, async (req, res) => {
  res.json({ success: true, user: req.user });
});

// PUT /api/auth/profile — update profile
router.put('/profile', protect, async (req, res) => {
  try {
    const { name, phone } = req.body;
    const user = await User.findByIdAndUpdate(
      req.user._id,
      { name, phone },
      { new: true, runValidators: true }
    );
    res.json({ success: true, user });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// PUT /api/auth/change-password
router.put('/change-password', protect, async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    const user = await User.findById(req.user._id).select('+password');
    if (!(await user.comparePassword(currentPassword))) {
      return res.status(400).json({ success: false, message: 'Current password is incorrect' });
    }
    user.password = newPassword;
    await user.save();
    res.json({ success: true, message: 'Password updated successfully' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;

const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');
const { rateLimiter, csrfCheck, isAdminUser, JWT_SECRET } = require('../middleware/security');
const { dbHelper } = require('../database/db');

const feedbackLimiter = rateLimiter({
  prefix: 'feedback',
  windowMs: 15 * 60 * 1000, // 15 mins
  max: 15,
  message: 'Too many submissions. Please try again later.'
});

const isOptionalAdminRequest = async (req) => {
  try {
    const token = req.cookies && req.cookies.token;
    if (!token) return false;
    const decoded = jwt.verify(token, JWT_SECRET);
    const user = await dbHelper.users.findById(decoded.userId);
    return isAdminUser(user);
  } catch {
    return false;
  }
};

// Get all feedbacks (strip submitter email for non-admins)
router.get('/', async (req, res) => {
  try {
    const feedbacks = await dbHelper.feedbacks.find();
    const sorted = [...feedbacks].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    const admin = await isOptionalAdminRequest(req);
    const safeFeedbacks = admin
      ? sorted
      : sorted.map(({ email, ...publicFields }) => publicFields);
    return res.json({ success: true, feedbacks: safeFeedbacks });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to load feedback.' });
  }
});

// Post feedback
router.post('/', feedbackLimiter, csrfCheck, async (req, res) => {
  try {
    const { name, email, rating, comment } = req.body;
    if (!name || !rating || !comment) {
      return res.status(400).json({ success: false, message: 'Name, rating, and comment are required' });
    }
    const parsedRating = Math.max(1, Math.min(5, parseInt(rating, 10) || 5));

    const feedbackId = `FB-${Date.now()}`;
    const newFeedback = {
      id: feedbackId,
      name: String(name).trim().slice(0, 100),
      email: email ? String(email).trim().slice(0, 160) : 'Anonymous',
      rating: parsedRating,
      comment: String(comment).trim().slice(0, 2000),
      createdAt: new Date().toISOString()
    };

    await dbHelper.feedbacks.save(feedbackId, newFeedback);
    return res.status(200).json({ success: true, message: 'Thank you for your feedback!' });
  } catch (error) {
    console.error('Error saving feedback:', error);
    return res.status(500).json({ success: false, message: 'Failed to submit feedback. Please try again.' });
  }
});

module.exports = router;

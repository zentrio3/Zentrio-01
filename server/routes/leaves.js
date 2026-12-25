const express = require('express');
const router = express.Router();
const { dbHelper } = require('../database/db');
const { authenticate, requireRole, isAdminUser, matchesWorkerIdentity, csrfCheck } = require('../middleware/security');

// Get leaves (Admin sees all; Worker sees own)
router.get('/', authenticate, requireRole('admin', 'worker'), async (req, res) => {
  try {
    const leaves = await dbHelper.leaves.find();
    if (isAdminUser(req.user)) {
      return res.json({ success: true, leaves });
    }
    const ownLeaves = leaves.filter((l) =>
      matchesWorkerIdentity(l.workerId || l.userId || l.email, req.user)
    );
    return res.json({ success: true, leaves: ownLeaves });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to load leaves.' });
  }
});

// Submit leave (Worker or Admin)
router.post('/', authenticate, requireRole('admin', 'worker'), csrfCheck, async (req, res) => {
  try {
    const isAdmin = isAdminUser(req.user);
    const leave = {
      ...req.body,
      id: req.body.id || `LEV-${Math.floor(1000 + Math.random() * 9000)}`,
      workerId: isAdmin && req.body.workerId ? req.body.workerId : req.user.id,
      userId: isAdmin && req.body.userId ? req.body.userId : req.user.id,
      email: isAdmin && req.body.email ? req.body.email : req.user.email,
      status: isAdmin && req.body.status ? req.body.status : 'pending',
      createdAt: new Date().toISOString()
    };
    await dbHelper.leaves.save(leave.id, leave);
    return res.json({ success: true, leave });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to submit leave.' });
  }
});

// Update leave status (Admin only)
router.put('/:id', authenticate, requireRole('admin'), csrfCheck, async (req, res) => {
  try {
    const { id } = req.params;
    const leaves = await dbHelper.leaves.find();
    const existing = leaves.find((l) => l.id === id) || { id };
    const updated = { ...existing, ...req.body, id, updatedAt: new Date().toISOString() };
    await dbHelper.leaves.save(id, updated);
    return res.json({ success: true, leave: updated });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to update leave.' });
  }
});

module.exports = router;

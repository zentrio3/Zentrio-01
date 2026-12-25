const express = require('express');
const router = express.Router();
const { dbHelper } = require('../database/db');
const { authenticate, requireRole, isAdminUser, matchesWorkerIdentity, csrfCheck } = require('../middleware/security');

// Get payslips (Admin sees all; Worker sees own)
router.get('/', authenticate, requireRole('admin', 'worker'), async (req, res) => {
  try {
    const payslips = await dbHelper.payslips.find();
    if (isAdminUser(req.user)) {
      return res.json({ success: true, payslips });
    }
    const ownPayslips = payslips.filter((p) =>
      matchesWorkerIdentity(p.workerId || p.workerEmail || p.employeeId || p.userId, req.user)
    );
    return res.json({ success: true, payslips: ownPayslips });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to load payslips.' });
  }
});

// Create payslip
router.post('/', authenticate, requireRole('admin'), csrfCheck, async (req, res) => {
  try {
    const payslip = {
      ...req.body,
      id: req.body.id || `PAY-${Math.floor(1000 + Math.random() * 9000)}`,
      createdAt: new Date().toISOString()
    };
    await dbHelper.payslips.save(payslip.id, payslip);
    return res.json({ success: true, payslip });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

module.exports = router;

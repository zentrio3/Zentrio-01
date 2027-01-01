const express = require('express');
const router = express.Router();

router.use(require('./auth/otp'));
router.use(require('./auth/password'));
router.use(require('./auth/session'));
router.use(require('./auth/google'));
router.use(require('./auth/consent'));

module.exports = router;

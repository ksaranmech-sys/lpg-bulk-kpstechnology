const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/verificationArchiveController');
const { requireAuth, requireRole } = require('../middleware/auth');
const { ROLES } = require('../config/constants');

router.use(requireAuth, requireRole(ROLES.SUPER_ADMIN, ROLES.CUSTOMER_ADMIN));
router.get('/', ctrl.listVerificationArchives);
router.post('/', ctrl.createVerificationArchive);
router.get('/:archiveId/file', ctrl.downloadVerificationArchive);

module.exports = router;

const express = require('express');
const multer = require('multer');
const path = require('path');
const router = express.Router();
const ctrl = require('../controllers/tollChargeCalculationController');
const { requireAuth, requireRole } = require('../middleware/auth');
const { ROLES } = require('../config/constants');

const statementUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter(req, file, callback) {
    const extension = path.extname(file.originalname).toLowerCase();
    if (!['.pdf', '.xls', '.xlsx', '.csv'].includes(extension)) {
      return callback(Object.assign(new Error('Only PDF, Excel (.xls/.xlsx), and CSV files are allowed'), { status: 400 }));
    }
    return callback(null, true);
  },
});

router.use(requireAuth, requireRole(ROLES.SUPER_ADMIN, ROLES.CUSTOMER_ADMIN));
router.get('/', ctrl.listTollChargeUploads);
router.post('/', statementUpload.single('file'), ctrl.createTollChargeUpload);
router.get('/:verificationId/file', ctrl.downloadTollChargeUpload);
router.delete('/:verificationId', ctrl.deleteTollChargeUpload);

module.exports = router;

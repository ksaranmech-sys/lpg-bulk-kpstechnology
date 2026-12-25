const express = require('express');
const multer = require('multer');
const path = require('path');
const router = express.Router();
const ctrl = require('../controllers/vehicleDocumentController');
const { requireAuth, requireRole } = require('../middleware/auth');
const { ROLES } = require('../config/constants');

const documentUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter(req, file, callback) {
    const extension = path.extname(file.originalname).toLowerCase();
    if (!['.pdf', '.jpg', '.jpeg', '.png'].includes(extension)) {
      return callback(Object.assign(new Error('Only PDF, JPG, and PNG files are allowed'), { status: 400 }));
    }
    return callback(null, true);
  },
});

router.use(requireAuth, requireRole(ROLES.SUPER_ADMIN, ROLES.CUSTOMER_ADMIN));
router.get('/', ctrl.listVehicleDocuments);
router.post('/', documentUpload.single('file'), ctrl.createVehicleDocument);
router.get('/:documentId/file', ctrl.downloadVehicleDocument);
router.delete('/:documentId', ctrl.deleteVehicleDocument);

module.exports = router;

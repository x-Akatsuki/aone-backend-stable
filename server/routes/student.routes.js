import express from 'express';
import {
  getStudents,
  getStudentById,
  createStudent,
  updateStudent,
  deleteStudent,
  deleteAllStudents,
  bulkCreateStudents,
  updateAllStudents,
  bulkCreateFromExcel,
  getDownloads,
  createDownload,
  deleteDownload
} from '../controllers/student.controller.js';
import * as authController from '../controllers/auth.controller.js';
import { excelUpload } from '../middleware/upload.middleware.js';
import { publicLimiter } from '../middleware/security.js';
import { authMiddleware, adminMiddleware } from '../middleware/auth.js';

const router = express.Router();

// 1. Session / Validation (Specific)
router.post('/session/validate', authController.validateSession);
router.post('/check-phone', publicLimiter, authController.checkPhone);
router.post('/check-email', publicLimiter, authController.checkEmail);

// 2. Bulk Operations
router.post('/bulk-excel', adminMiddleware, excelUpload.single('file'), bulkCreateFromExcel);
router.post('/bulk', adminMiddleware, bulkCreateStudents);
router.put('/update-all', adminMiddleware, updateAllStudents);

// 3. Activity / Assets (Phase 19F)
router.get('/:id/downloads', authMiddleware, getDownloads);
router.post('/:id/downloads', authMiddleware, createDownload);
router.delete('/:id/downloads/:downloadId', deleteDownload);

// 4. Individual Student (Wildcard)
router.get('/:id', getStudentById);
router.put('/:id', updateStudent);
router.delete('/:id', deleteStudent);

// 4. General / Collection
router.get('/', getStudents);
router.post('/', createStudent);
router.delete('/', deleteAllStudents);

export default router;

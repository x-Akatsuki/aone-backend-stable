import express from 'express';
import {
  getSettings,
  updateSettings,
  getDashboardStats,
  ping,
  health,
  heartbeat,
  getSplashScreen,
  updateSplashScreen,
  generateDocx
} from '../controllers/system.controller.js';

const router = express.Router();

// Settings
router.get('/settings', getSettings);
router.put('/settings', updateSettings);

// Dashboard
router.get('/dashboard/stats', getDashboardStats);

// Infrastructure (Standardized for /api mount)
router.get('/ping', ping);
router.get('/health', health);
router.post('/heartbeat', heartbeat);

// Splash Screen (Phase 19E)
router.get('/splash-screen', getSplashScreen);
router.put('/splash-screen', updateSplashScreen);

// DOCX Generation (Phase 19G)
router.post('/generate-docx', generateDocx);

export default router;

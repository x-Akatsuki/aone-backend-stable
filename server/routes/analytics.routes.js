import express from 'express';
import { saveProgress, getProgress, trackActivity, getAdminAnalytics } from '../controllers/analytics.controller.js';
import { authMiddleware, adminMiddleware } from '../middleware/auth.js';

const router = express.Router();

/**
 * @route POST /api/progress/save
 * @desc Save video progress for a student
 */
router.post('/progress/save', saveProgress);

/**
 * @route GET /api/progress/:userId
 * @desc Get video progress for a student
 */
router.get('/progress/:userId', getProgress);

/**
 * @route POST /api/activity/track
 * @desc Track user activity (course open, purchase click)
 */
router.post('/activity/track', trackActivity);

/**
 * @route GET /api/admin/analytics
 * @desc Get high-level admin analytics
 */
router.get('/admin/analytics', adminMiddleware, getAdminAnalytics);

export default router;

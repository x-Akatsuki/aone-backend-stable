import express from 'express';
import * as storeController from '../controllers/store.controller.js';
import { getPurchasesByStudent, getAdminPurchases } from '../controllers/store.controller.js';
import { authMiddleware, adminMiddleware } from '../middleware/auth.js';
import { publicLimiter } from '../middleware/security.js';

const router = express.Router();

/**
 * Store & Ecommerce Routes
 * Mounted at /api via app.js
 */

// Orders
router.post('/orders', storeController.createOrder);
router.get('/orders/:userId', storeController.getOrdersByUser);

// Buyers
router.get('/buyers', adminMiddleware, storeController.getBuyers);
router.post('/buyers', adminMiddleware, storeController.createBuyer);
router.post('/buyers/bulk', adminMiddleware, storeController.bulkCreateBuyers);
router.put('/buyers/update-all', adminMiddleware, storeController.updateAllBuyers);
router.put('/buyers/:id', adminMiddleware, storeController.updateBuyer);
router.delete('/buyers', adminMiddleware, storeController.deleteAllBuyers);
router.delete('/buyers/:id', adminMiddleware, storeController.deleteBuyer);

// Tokens
router.get('/tokens', adminMiddleware, storeController.getTokens);
router.post('/tokens', adminMiddleware, storeController.createToken);
router.post('/tokens/bulk', adminMiddleware, storeController.bulkCreateTokens);
router.put('/tokens/update-all', adminMiddleware, storeController.updateAllTokens);
router.put('/tokens/:id', adminMiddleware, storeController.updateToken);
router.delete('/tokens', adminMiddleware, storeController.deleteAllTokens);
router.delete('/tokens/:id', adminMiddleware, storeController.deleteToken);

// E-books
router.get('/ebooks', storeController.getEbooks);
router.post('/ebooks', storeController.createEbook);
router.put('/ebooks/:id', storeController.updateEbook);
router.delete('/ebooks/:id', storeController.deleteEbook);

// Store Products
router.get('/store', publicLimiter, storeController.getStoreProducts);
router.post('/store', storeController.createStoreProduct);
router.post('/store/bulk', adminMiddleware, storeController.bulkCreateStoreProducts);
router.put('/store/update-all', adminMiddleware, storeController.updateAllStoreProducts);
router.put('/store/:id', storeController.updateStoreProduct);
router.delete('/store', storeController.deleteAllStoreProducts);
router.delete('/store/:id', storeController.deleteStoreProduct);

// Purchases (Phase 19F)
router.get('/purchases/:studentId', authMiddleware, getPurchasesByStudent);
router.get('/admin/purchases', adminMiddleware, getAdminPurchases);

export default router;

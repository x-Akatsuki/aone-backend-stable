import express from 'express';
import { 
  createRazorpayOrder, 
  verifyRazorpayPayment, 
  createPurchase 
} from '../controllers/payment.controller.js';

const router = express.Router();

// Razorpay Payment Routes
router.post('/razorpay/create-order', createRazorpayOrder);
router.post('/razorpay/verify', verifyRazorpayPayment);

// Legacy/Manual Purchase Routes
router.post('/purchases', createPurchase);

export default router;

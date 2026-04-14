/**
 * State Management Service for Authentication & OTPs - Phase 18A
 * This service encapsulates in-memory stores that were previously in server.js.
 */

// OTP Storage (in-memory with expiry)
const otpStore = new Map();
const resetOtpStore = new Map();

/**
 * Registration/Signup OTPs
 */
export const setOtp = (phone, data) => {
  otpStore.set(phone, {
    ...data,
    createdAt: Date.now()
  });
};

export const getOtp = (phone) => otpStore.get(phone);

export const deleteOtp = (phone) => otpStore.delete(phone);

/**
 * Password Reset OTPs
 */
export const setResetOtp = (phone, data) => {
  resetOtpStore.set(phone, {
    ...data,
    createdAt: Date.now()
  });

  // Auto-delete after 5 mins (standard for the app)
  setTimeout(() => {
    const stored = resetOtpStore.get(phone);
    if (stored && stored.otp === data.otp) {
      resetOtpStore.delete(phone);
    }
  }, 5 * 60 * 1000);
};

export const getResetOtp = (phone) => resetOtpStore.get(phone);

export const verifyResetOtp = (phone, otp) => {
  const stored = resetOtpStore.get(phone);
  if (!stored) return false;
  
  const isExpired = Date.now() - stored.createdAt > 5 * 60 * 1000;
  if (isExpired) {
    resetOtpStore.delete(phone);
    return false;
  }

  return String(stored.otp) === String(otp);
};

export const deleteResetOtp = (phone) => resetOtpStore.get(phone) && resetOtpStore.delete(phone);

export const setResetVerified = (phone) => {
  const stored = resetOtpStore.get(phone);
  if (stored) {
    resetOtpStore.set(phone, { ...stored, verified: true });
  }
};

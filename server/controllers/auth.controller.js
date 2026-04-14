import bcrypt from 'bcrypt';
import crypto from 'crypto';
import mongoose from 'mongoose';
const { ObjectId } = mongoose.Types;

import { generateTokens, generateAdminToken, generateDeviceId, verifyRefreshToken } from '../middleware/auth.js';
import { recordAttempt, GENERIC_AUTH_ERROR } from '../middleware/security.js';
import { sendEmail, templates } from '../utils/email.js';
import { findStudent, findAdmin } from '../services/user.service.js';
import { getDb } from '../config/db.js';
import * as authService from '../services/auth.service.js';
import Student from '../models/Student.js';

/**
 * Admin Login Controller
 */
export const adminLogin = async (req, res) => {
  const { adminId, password } = req.body;
  const ip = req.ip || req.connection.remoteAddress;
  const db = mongoose.connection.db;

  try {
    const admin = await db.collection('admins').findOne({ adminId: adminId?.trim() });
    let isMatch = false;

    if (admin) {
      if (admin.password.startsWith('$2')) {
        isMatch = await bcrypt.compare(password, admin.password);
      } else {
        isMatch = admin.password === password;
        if (isMatch) {
          const hashedPassword = await bcrypt.hash(password, 10);
          await db.collection('admins').updateOne({ _id: admin._id }, { $set: { password: hashedPassword } });
          console.log(`[SECURITY] Admin ${adminId} password migrated to bcrypt.`);
        }
      }
    }

    if (!isMatch) {
      await recordAttempt(adminId, ip, false);
      return res.status(401).json({ error: GENERIC_AUTH_ERROR });
    }

    await recordAttempt(adminId, ip, true);
    console.log(`[LOGIN SUCCESS] Admin: ${adminId}, Name: ${admin.name}`);
    
    const adminToken = generateAdminToken(admin);
    res.json({
      success: true,
      message: 'Login successful',
      adminId: admin.adminId,
      name: admin.name,
      token: adminToken
    });
  } catch (error) {
    console.error('[ADMIN LOGIN ERROR]', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

/**
 * Student Login Controller (Standard JWT login)
 */
export const studentLogin = async (req, res) => {
  const { phone, password } = req.body;
  const ip = req.ip || req.connection.remoteAddress;
  const db = getDb();

  try {
    if (!phone || !password) {
      return res.status(400).json({ error: 'Phone and password are required' });
    }

    const cleanPhone = phone.replace(/\D/g, '');
    const student = await db.collection('students').findOne({ 
      $or: [{ phone }, { phone: cleanPhone }] 
    });

    let isMatch = false;
    if (student) {
      if (student.password && student.password.startsWith('$2')) {
        isMatch = await bcrypt.compare(password, student.password);
      } else {
        isMatch = (student.password === password);
        if (isMatch) {
          const hashedPassword = await bcrypt.hash(password, 10);
          await db.collection('students').updateOne({ _id: student._id }, { $set: { password: hashedPassword } });
          console.log(`[SECURITY] Student ${phone} password migrated to bcrypt.`);
        }
      }
    }

    if (!isMatch) {
      await recordAttempt(phone, ip, false);
      return res.status(401).json({ error: GENERIC_AUTH_ERROR });
    }

    await recordAttempt(phone, ip, true);
    console.log(`[LOGIN SUCCESS] Student: ${phone}, Name: ${student.name}`);

    const { accessToken, refreshToken } = await generateTokens(student);
    const deviceId = generateDeviceId();

    const tokenHash = crypto.createHash('sha256').update(refreshToken).digest('hex');
    await db.collection('refresh_tokens').insertOne({
      tokenHash,
      studentId: student.id || student._id.toString(),
      ip,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      createdAt: new Date()
    });

    const { password: _, ...studentNoPwd } = student;
    res.json({
      success: true,
      message: 'Login successful',
      student: studentNoPwd,
      accessToken,
      refreshToken,
      deviceId
    });
  } catch (error) {
    console.error('[STUDENT LOGIN ERROR]', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

/**
 * Student Login with Password & Device Lock (Mirrored from server.js)
 */
export const loginWithPassword = async (req, res) => {
  try {
    const db = getDb();
    const { loginId, password, deviceId: incomingDeviceId } = req.body;
    
    if (!loginId || !password) {
      return res.status(400).json({ error: 'Login ID and Password required' });
    }

    let loginQuery = {};
    if (loginId.includes('@')) {
      loginQuery = { email: loginId.toLowerCase().trim() };
    } else if (/^\d+$/.test(loginId)) {
      loginQuery = { phone: loginId.replace(/\D/g, '') };
    } else {
      loginQuery = { $or: [{ username: loginId }, { userId: loginId }] };
    }

    const student = await db.collection('students').findOne(loginQuery);

    if (!student) {
      return res.status(401).json({ error: 'Student not found with this ID or Mobile Number' });
    }

    if (!student.password) {
      return res.status(401).json({ error: 'Password not set for this account. Please contact admin.' });
    }

    const isMatch = await bcrypt.compare(password, student.password);
    if (!isMatch) {
      return res.status(401).json({ error: 'Incorrect password' });
    }

    if (student.status === 'inactive') {
      return res.status(403).json({ error: 'Your account is currently inactive. Contact support.' });
    }

    if (!incomingDeviceId) {
      return res.status(400).json({ error: 'Device ID is required for secure login' });
    }

    // STRICT DEVICE LOCK LOGIC
    if (!student.deviceId) {
      await db.collection('students').updateOne(
        { _id: student._id },
        { $set: { deviceId: incomingDeviceId, deviceLocked: true, pendingDeviceId: null } }
      );
    } else {
      if (student.deviceLocked && student.deviceId !== incomingDeviceId) {
        await db.collection('students').updateOne(
          { _id: student._id },
          { $set: { pendingDeviceId: incomingDeviceId } }
        );
        return res.status(403).json({ error: 'This account is locked to another device. Please contact admin.' });
      }
    }

    const { accessToken, refreshToken } = await generateTokens(student);

    res.json({
      success: true,
      student: {
        id: student.id,
        _id: student._id,
        name: student.name,
        email: student.email,
        phone: student.phone,
        userId: student.userId,
        status: student.status
      },
      accessToken,
      refreshToken,
      deviceId: incomingDeviceId
    });
  } catch (error) {
    console.error('Password Login error:', error);
    res.status(500).json({ error: 'Internal server error during login' });
  }
};

/**
 * Student Registration (Mirrored from server.js)
 */
export const registerStudent = async (req, res) => {
  try {
    const { name, email, phone, username, class: studentClass, target, address, state, district, whatsAppNumber, alternateNumber, gender, dob, password } = req.body;

    if (!name || !phone) {
      return res.status(400).json({ error: 'Name and phone are required' });
    }

    const cleanPhone = phone.replace(/\D/g, '');
    const stored = authService.getOtp(cleanPhone);
    
    if (!stored || !stored.verified) {
      return res.status(400).json({ error: 'Please verify your phone number with OTP first' });
    }

    const cleanWA = whatsAppNumber ? whatsAppNumber.replace(/\D/g, '') : '';
    const cleanAlt = alternateNumber ? alternateNumber.replace(/\D/g, '') : '';
    const normalizedEmail = email ? email.toLowerCase().trim() : '';

    const existingStudent = await Student.findOne({
      $or: [
        { phone: cleanPhone },
        ...(normalizedEmail ? [{ email: normalizedEmail }] : []),
        ...(username ? [{ userId: username }, { username: username }] : [])
      ]
    });

    if (existingStudent) {
      if (normalizedEmail && existingStudent.email === normalizedEmail) {
        return res.status(400).json({ error: 'This email address is already registered.' });
      }
      if (username && (existingStudent.userId === username || existingStudent.username === username)) {
        return res.status(400).json({ error: 'This username is already taken.' });
      }
      return res.status(400).json({ error: 'Phone number already registered' });
    }

    authService.deleteOtp(cleanPhone);

    const studentId = username || 'STU-' + Date.now();
    const salt = password ? await bcrypt.genSalt(10) : null;
    const hashedPassword = (password && salt) ? await bcrypt.hash(password, salt) : undefined;

    const student = new Student({
      id: studentId,
      userId: studentId,
      username: username || studentId,
      name,
      email: normalizedEmail,
      phone: cleanPhone,
      password: hashedPassword,
      whatsAppNumber: cleanWA,
      alternateNumber: cleanAlt,
      class: studentClass || '11th',
      admission: {
        fullAddress: address || '',
        admissionDate: new Date()
      },
      state: state || '',
      district: district || '',
      gender: gender || '',
      dob: dob || '',
      enrolledCourses: [],
      status: 'active'
    });

    await student.save();

    if (student.email) {
      const { subject, html } = templates.registration(student.name);
      sendEmail({ to: student.email, subject, html }).catch(e => console.error('Registration email error:', e));
    }

    res.status(201).json({ success: true, message: 'Registration successful', student });
  } catch (error) {
    console.error('Error registering student:', error);
    res.status(500).json({ error: 'Registration failed: ' + error.message });
  }
};

/**
 * Generic OTP Send (Mirrored from server.js /api/otp/send and Signup OTP)
 */
export const sendOtp = async (req, res) => {
  try {
    const db = getDb();
    const { phone, isSignup } = req.body;
    if (!phone) return res.status(400).json({ error: 'Phone number is required' });

    const cleanPhone = phone.replace(/\D/g, '');
    if (cleanPhone.length < 10) return res.status(400).json({ error: 'Invalid phone number' });

    const student = await db.collection('students').findOne({ $or: [{ phone: cleanPhone }, { phone }] });
    
    if (isSignup && student) {
      return res.status(400).json({ error: 'Account already exists. Please login.' });
    }
    if (!isSignup && student) {
      return res.status(400).json({ error: 'User already registered, please login' });
    }

    const lastSent = authService.getOtp(cleanPhone);
    if (lastSent && Date.now() - lastSent.createdAt < 30000) {
      return res.status(429).json({ error: 'Please wait 30 seconds before requesting another OTP' });
    }

    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    console.warn(`[OTP] Generated for ${cleanPhone}: ${otp} (mode: ${isSignup ? 'signup' : 'reg'})`);

    authService.setOtp(cleanPhone, { otp, isSignup, verified: false });

    // Note: Integration with Karix/SMS would go here.
    res.json({ success: true, message: 'OTP sent successfully', otp }); 
  } catch (error) {
    console.error('Send OTP error:', error);
    res.status(500).json({ error: 'Failed to send OTP' });
  }
};

/**
 * Generic OTP Verify (Mirrored from server.js /api/otp/verify and Signup Verify)
 */
export const verifyOtp = async (req, res) => {
  try {
    const { phone, otp } = req.body;
    if (!phone || !otp) return res.status(400).json({ error: 'Phone and OTP are required' });

    const cleanPhone = phone.replace(/\D/g, '');
    const stored = authService.getOtp(cleanPhone);

    if (!stored || (Date.now() - stored.createdAt > 5 * 60 * 1000)) {
      return res.status(400).json({ error: 'OTP expired or not found' });
    }

    if (String(stored.otp) !== String(otp)) {
      return res.status(400).json({ error: 'Invalid OTP' });
    }

    authService.setOtp(cleanPhone, { ...stored, verified: true });
    res.json({ success: true, message: 'OTP verified' });
  } catch (error) {
    res.status(500).json({ error: 'Verification failed' });
  }
};

/**
 * Forgot Password - Send OTP via SMS (Mirrored from server.js)
 */
export const forgotPasswordSendOtp = async (req, res) => {
  try {
    const { phone } = req.body;
    if (!phone) return res.status(400).json({ error: 'Phone number is required' });

    const cleanPhone = phone.replace(/\D/g, '');
    const student = await Student.findOne({ $or: [{ phone: cleanPhone }, { phone }] });
    
    if (!student) return res.status(404).json({ error: 'No account found with this phone number' });

    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    console.warn(`[RESET_OTP] Generated for ${cleanPhone}: ${otp}`);

    authService.setResetOtp(cleanPhone, { otp, attempts: 0 });

    res.json({ success: true, message: 'Reset OTP sent successfully' });
  } catch (error) {
    res.status(500).json({ error: 'Failed to send reset OTP' });
  }
};

/**
 * Forgot Password - Verify OTP (Mirrored from server.js)
 */
export const forgotPasswordVerifyOtp = async (req, res) => {
  try {
    const { phone, otp } = req.body;
    const cleanPhone = phone.replace(/\D/g, '');
    
    if (authService.verifyResetOtp(cleanPhone, otp)) {
      authService.setResetVerified(cleanPhone);
      return res.json({ success: true, message: 'OTP verified' });
    }
    
    res.status(400).json({ error: 'Invalid or expired OTP' });
  } catch (error) {
    res.status(500).json({ error: 'Verification failed' });
  }
};

/**
 * Reset Password with OTP (Mirrored from server.js)
 */
export const resetPasswordWithOtp = async (req, res) => {
  try {
    const { phone, newPassword } = req.body;
    const cleanPhone = phone.replace(/\D/g, '');
    const stored = authService.getResetOtp(cleanPhone);

    if (!stored || !stored.verified) {
      return res.status(400).json({ error: 'Session expired or not verified' });
    }

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(newPassword, salt);

    await Student.updateOne(
      { $or: [{ phone: cleanPhone }, { phone }] },
      { $set: { password: hashedPassword } }
    );

    authService.deleteResetOtp(cleanPhone);
    res.json({ success: true, message: 'Password reset successful. Please login.' });
  } catch (error) {
    res.status(500).json({ error: 'Failed to reset password' });
  }
};

/**
 * Change Password (Authenticated) (Mirrored from server.js)
 */
export const changePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    const student = await Student.findOne({ _id: req.user._id || req.user.id });

    if (!student || !student.password) {
      return res.status(404).json({ error: 'User not found or password not set' });
    }

    const isMatch = await bcrypt.compare(currentPassword, student.password);
    if (!isMatch) return res.status(400).json({ error: 'Incorrect current password' });

    const salt = await bcrypt.genSalt(10);
    student.password = await bcrypt.hash(newPassword, salt);
    await student.save();

    res.json({ success: true, message: 'Password changed successfully' });
  } catch (error) {
    res.status(500).json({ error: 'Failed to change password' });
  }
};

/**
 * Session Validation (Mirrored from server.js)
 */
export const validateSession = async (req, res) => {
  try {
    const db = getDb();
    const { studentId, sessionToken } = req.body || {};
    if (!studentId || !sessionToken) return res.status(400).json({ error: 'studentId and sessionToken are required' });

    const student = await db.collection('students').findOne({ id: studentId });
    if (!student || !student.sessionToken || student.sessionToken !== sessionToken) {
      return res.status(401).json({ valid: false, error: 'Session invalid or expired' });
    }
    return res.json({ valid: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to validate session' });
  }
};

/**
 * Identifier Checks
 */
export const checkPhone = async (req, res) => {
  try {
    const db = getDb();
    const { phone } = req.body || {};
    if (!phone) return res.status(400).json({ error: 'Phone number is required' });

    const cleanPhone = phone.replace(/\D/g, '');
    const exists = await db.collection('students').findOne({ $or: [{ phone }, { phone: cleanPhone }] });
    return res.json({ exists: !!exists });
  } catch (error) {
    res.status(500).json({ error: 'Failed' });
  }
};

export const checkEmail = async (req, res) => {
  try {
    const db = getDb();
    const { email } = req.body || {};
    if (!email) return res.status(400).json({ error: 'Email is required' });

    const exists = await db.collection('students').findOne({ email: email.toLowerCase().trim() });
    return res.json({ exists: !!exists });
  } catch (error) {
    res.status(500).json({ error: 'Failed' });
  }
};

/**
 * Access Token Refresh (Mirrored from app.js)
 */
export const refreshAccessToken = async (req, res) => {
  try {
    const refreshToken = req.cookies.refreshToken || req.body.refreshToken;
    if (!refreshToken) return res.status(401).json({ error: 'Refresh token required' });
    
    const decoded = verifyRefreshToken(refreshToken);
    const student = await Student.findOne({
      $or: [
        { id: decoded.studentId },
        ...(decoded.studentId && /^[a-f\d]{24}$/i.test(decoded.studentId) ? [{ _id: new ObjectId(decoded.studentId) }] : [])
      ]
    });
    
    if (!student) return res.status(401).json({ error: 'User not found' });
    
    const tokens = generateTokens(student.toObject());
    res.cookie('refreshToken', tokens.refreshToken, {
      httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax',
      path: '/api/auth/refresh', maxAge: 7 * 24 * 60 * 60 * 1000
    });
    res.json({ accessToken: tokens.accessToken });
  } catch (error) {
    res.status(401).json({ error: 'Invalid refresh token' });
  }
};

/**
 * Forgot Password Controller (Email Based Link)
 */
export const forgotPassword = async (req, res) => {
  const { identifier } = req.body;
  const ip = req.ip || req.connection.remoteAddress;
  const db = getDb();

  try {
    if (!identifier) {
      return res.status(400).json({ error: 'Email or phone is required' });
    }

    const cleanId = identifier.replace(/\D/g, '');
    const user = await db.collection('students').findOne({
      $or: [
        { email: identifier.toLowerCase().trim() },
        { phone: identifier },
        { phone: cleanId }
      ]
    });

    const successMsg = 'If an account exists with that identifier, a reset link has been sent.';

    if (!user || (!user.email && !identifier.includes('@'))) {
      await recordAttempt(identifier, ip, false);
      return res.json({ message: successMsg });
    }

    const recipientEmail = user.email || (identifier.includes('@') ? identifier : null);
    if (!recipientEmail) return res.json({ message: successMsg });

    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');

    await db.collection('password_resets').deleteOne({ userId: user.id || user._id.toString() });
    await db.collection('password_resets').insertOne({
      userId: user.id || user._id.toString(),
      tokenHash,
      expiresAt: new Date(Date.now() + 3600000),
      createdAt: new Date()
    });

    const resetUrl = `${process.env.FRONTEND_URL || 'https://aonetarget.in'}/reset-password?token=${rawToken}`;
    const { subject, html } = templates.passwordReset(user.name || 'Student', resetUrl);
    await sendEmail({ to: recipientEmail, subject, html });

    res.json({ message: successMsg });
  } catch (error) {
    console.error('[FORGOT PWD ERROR]', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

/**
 * Reset Password Controller (Email Based Link)
 */
export const resetPassword = async (req, res) => {
  const { token, newPassword } = req.body;
  const db = getDb();

  try {
    if (!token || !newPassword) {
      return res.status(400).json({ error: 'Token and new password are required' });
    }

    if (newPassword.length < 6) {
       return res.status(400).json({ error: 'Password too short' });
    }

    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const resetDoc = await db.collection('password_resets').findOne({
      tokenHash,
      expiresAt: { $gt: new Date() }
    });

    if (!resetDoc) {
      return res.status(400).json({ error: 'Invalid or expired reset token' });
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);
    const userId = resetDoc.userId;
    const filter = {
      $or: [
        { id: userId },
        { _id: ObjectId.isValid(userId) ? new ObjectId(userId) : null }
      ].filter(v => v.id || v._id)
    };

    const studentRes = await db.collection('students').updateOne(filter, { $set: { password: hashedPassword } });
    if (studentRes.matchedCount === 0) {
      await db.collection('admins').updateOne(filter, { $set: { password: hashedPassword } });
    }

    await db.collection('password_resets').deleteOne({ _id: resetDoc._id });
    await db.collection('refresh_tokens').deleteMany({ studentId: userId }); // Revoke sessions

    res.json({ success: true, message: 'Password has been reset successfully.' });
  } catch (error) {
    console.error('[RESET PWD ERROR]', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

/**
 * Logout Controller
 */
export const logout = async (req, res) => {
  const { refreshToken } = req.body;
  const db = getDb();

  try {
    if (refreshToken) {
      const tokenHash = crypto.createHash('sha256').update(refreshToken).digest('hex');
      await db.collection('refresh_tokens').deleteOne({ tokenHash });
    }
    res.json({ success: true, message: 'Logged out successfully' });
  } catch (error) {
    console.error('[LOGOUT ERROR]', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

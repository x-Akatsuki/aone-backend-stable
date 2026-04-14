import express from 'express';
import {
  getMessages,
  createMessage,
  updateMessage,
  deleteMessage,
  getNotifications,
  createNotification,
  sendBatchNotification,
  updateNotification,
  bulkUpdateNotifications,
  deleteNotification,
  getUnreadAdminCount,
  getChats,
  startChat,
  getChatMessages,
  sendChatMessage,
  markChatAsRead,
  getLiveChatMessages,
  sendLiveChatMessage
} from '../controllers/communication.controller.js';

const router = express.Router();

// Messages
router.get('/messages', getMessages);
router.post('/messages', createMessage);
router.put('/messages/:id', updateMessage);
router.delete('/messages/:id', deleteMessage);

// Notifications
router.get('/notifications', getNotifications);
router.post('/notifications', createNotification);
router.post('/notifications/send', sendBatchNotification);
router.put('/notifications/bulk-update', bulkUpdateNotifications);
router.put('/notifications/:id', updateNotification);
router.delete('/notifications/:id', deleteNotification);

// Chats (Phase 19D)
router.get('/chats/unread/admin', getUnreadAdminCount);
router.post('/chats/start', startChat);
router.get('/chats/:chatId/messages', getChatMessages);
router.post('/chats/:chatId/messages', sendChatMessage);
router.put('/chats/:chatId/read', markChatAsRead);

// Live Chat (Phase 19D)
router.get('/live-chat/:videoId/messages', getLiveChatMessages);
router.post('/live-chat/:videoId/messages', sendLiveChatMessage);

// Dynamic routes after static
router.get('/chats', getChats);

export default router;

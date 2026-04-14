import express from 'express';
import {
  getBanners,
  createBanner,
  updateBanner,
  deleteBanner,
  getNews,
  createNews,
  updateNews,
  deleteNews,
  getQuickLinks,
  createQuickLink,
  updateQuickLink,
  deleteQuickLink,
  getInstructions,
  createInstruction,
  updateInstruction,
  deleteInstruction,
  getBlogPosts,
  createBlogPost,
  updateBlogPost,
  deleteBlogPost,
  getExamDocuments,
  createExamDocument,
  updateExamDocument,
  deleteExamDocument,
  getCourseNotes,
  createCourseNote,
  updateCourseNote,
  deleteCourseNote,
  createStandalonePdf,
  deleteAllPdfs,
  bulkCreatePdfs,
  updateAllPdfs,
  getCoursePosts,
  createCoursePost,
  deleteCoursePost,
  updateStandaloneNote,
  deleteStandaloneNote,
  getGenericPdfs,
  updateGenericPdf,
  deleteGenericPdf,
  getCourseVideos,
  signVideoUrl
} from '../controllers/content.controller.js';
import { authMiddleware } from '../middleware/auth.js';
import { publicLimiter } from '../middleware/security.js';

const router = express.Router();

// Banners
router.get('/banners', getBanners);
router.post('/banners', createBanner);
router.put('/banners/:id', updateBanner);
router.delete('/banners/:id', deleteBanner);

// News
router.get('/news', getNews);
router.post('/news', createNews);
router.put('/news/:id', updateNews);
router.delete('/news/:id', deleteNews);

// Quick Links
router.get('/quick-links', getQuickLinks);
router.post('/quick-links', createQuickLink);
router.put('/quick-links/:id', updateQuickLink);
router.delete('/quick-links/:id', deleteQuickLink);

// Instructions
router.get('/instructions', getInstructions);
router.post('/instructions', createInstruction);
router.put('/instructions/:id', updateInstruction);
router.delete('/instructions/:id', deleteInstruction);

// Blog
router.get('/blog', getBlogPosts);
router.post('/blog', createBlogPost);
router.put('/blog/:id', updateBlogPost);
router.delete('/blog/:id', deleteBlogPost);

// Exam Documents
router.get('/exam-documents', getExamDocuments);
router.post('/exam-documents', createExamDocument);
router.put('/exam-documents/:id', updateExamDocument);
router.delete('/exam-documents/:id', deleteExamDocument);

// Notes (Course-specific)
router.get('/courses/:id/notes', getCourseNotes);
router.post('/courses/:id/notes', createCourseNote);
router.put('/courses/:id/notes/:noteId', updateCourseNote);
router.delete('/courses/:id/notes/:noteId', deleteCourseNote);

// PDFs (Standalone)
router.get('/pdfs', publicLimiter, getGenericPdfs);
router.post('/pdfs', createStandalonePdf);
router.put('/pdfs/:id', updateGenericPdf);
router.delete('/pdfs/:id', deleteGenericPdf);
router.delete('/pdfs', deleteAllPdfs);
router.post('/pdfs/bulk', bulkCreatePdfs);
router.put('/pdfs/update-all', updateAllPdfs);

// Notes (Generic / Standalone)
router.put('/notes/:id', updateStandaloneNote);
router.delete('/notes/:id', deleteStandaloneNote);

router.get('/courses/:id/posts', getCoursePosts);
router.post('/courses/:id/posts', createCoursePost);
router.delete('/courses/:id/posts/:postId', deleteCoursePost);

// Videos (Phase 19H)
router.get('/courses/:id/videos', getCourseVideos);
router.post('/video/sign-url', authMiddleware, signVideoUrl);

export default router;

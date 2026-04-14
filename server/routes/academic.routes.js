import express from 'express';
import {
  getCategories, createCategory, updateCategory, deleteCategory, seedCategories,
  getSubcategories, createSubcategory, updateSubcategory, deleteSubcategory,
  getSubjects, createSubject, updateSubject, deleteSubject,
  getTopics, createTopic, updateTopic, deleteTopic,
  getFoldersByCourse, createFolder, updateFolder, deleteFolder,
  getPackages, createPackage, updatePackage, deletePackage,
  getSubcourses, createSubcourse, updateSubcourse, deleteSubcourse,
  getInstructors, bulkCreateCourses
} from '../controllers/academic.controller.js';
import { publicLimiter } from '../middleware/security.js';

const router = express.Router();

// Categories
router.get('/categories', publicLimiter, getCategories);
router.post('/categories', createCategory);
router.put('/categories/:id', updateCategory);
router.delete('/categories/:id', deleteCategory);
router.post('/categories/seed', seedCategories);

// Subcategories
router.get('/subcategories', getSubcategories);
router.post('/subcategories', createSubcategory);
router.put('/subcategories/:id', updateSubcategory);
router.delete('/subcategories/:id', deleteSubcategory);

// Subjects
router.get('/subjects', getSubjects);
router.post('/subjects', createSubject);
router.put('/subjects/:id', updateSubject);
router.delete('/subjects/:id', deleteSubject);

// Topics
router.get('/topics', getTopics);
router.post('/topics', createTopic);
router.put('/topics/:id', updateTopic);
router.delete('/topics/:id', deleteTopic);

// Folders
router.get('/courses/:courseId/folders', getFoldersByCourse);
router.post('/courses/:courseId/folders', createFolder);
router.put('/courses/:courseId/folders/:folderId', updateFolder);
router.delete('/courses/:courseId/folders/:folderId', deleteFolder);

// Instructors
router.get('/instructors', getInstructors);

// Subcourses
router.get('/subcourses', getSubcourses);
router.post('/subcourses', createSubcourse);
router.put('/subcourses/:id', updateSubcourse);
router.delete('/subcourses/:id', deleteSubcourse);

// Packages (Batches)
router.get('/packages', getPackages);
router.post('/packages', createPackage);
router.put('/packages/:id', updatePackage);
router.delete('/packages/:id', deletePackage);

// Bulk Operations
router.post('/courses/bulk', bulkCreateCourses);

export default router;

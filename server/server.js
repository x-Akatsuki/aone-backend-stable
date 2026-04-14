import 'dotenv/config';
import app from './app.js';
import http from 'http';
import { connectDB, db, getDb } from './config/db.js';
import Student from './models/Student.js';
import mongoose from 'mongoose';
const { ObjectId } = mongoose.Types;

// Local helpers that are still needed by the routes in this file
import { findCourse, getRelatedCourseIds, getCourseIdVariants } from './services/course.service.js';
import { syncLiveStream } from './services/liveStream.service.js';
import { 
  authMiddleware, 
  optionalAuth,
  verifySignedUrl
} from './middleware/auth.js';
import { apkUpload } from './middleware/upload.middleware.js';
// Security limiters moved to app.js or global middleware layer if used
import express from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import multer from 'multer';
// Unused core modules removed

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const isProduction = process.env.NODE_ENV === 'production';
const currentPort = process.env.PORT || 5000;

// --- ENV VALIDATION (H3 Hardening) ---
const requiredEnv = ['JWT_SECRET', 'MONGODB_URI'];
requiredEnv.forEach(key => {
  if (!process.env[key]) {
    console.warn(`[ENV WARNING] Missing ${key}. Platform integrity may be affected.`);
  }
});



// Multer configurations moved to specific upload routes if needed (uploadAPK handles itself)

// Multer configurations moved to upload.middleware.js

// App state that is still being transitioned
// otpStore and resetOtpStore moved to services/auth.service.js


// ==========================================
//   INFRASTRUCTURE & SYSTEM ROUTES
// ==========================================
// Note: Business modules (Auth, Academic, Content, LiveClass, Student, etc.) 
// have been successfully migrated to the /controllers and /routes directories.
// server.js is now primarily an infrastructure and bootstrap layer.

// Secure Video Streaming (Infra)
app.get('/api/secure-video/:filename', authMiddleware, async (req, res) => {
  try {
    const range = req.headers.range;
    const { filename } = req.params;
    const { sig, exp } = req.query;

    const filePath = path.join(__dirname, 'uploads', filename);

    // Hardening: File existence check
    if (!fs.existsSync(filePath)) {
      console.warn(`[STREAM ERROR] File not found: ${filename}`);
      return res.status(404).json({ error: 'Video not found' });
    }

    if (sig && exp) {
      if (!verifySignedUrl(filename, sig, exp)) {
        return res.status(403).json({ error: 'Invalid or expired video URL' });
      }
    }

    let student = null;
    const db = getDb();

    if (req.user) {
      student = await db.collection('students').findOne({
        $or: [
          { id: req.user.studentId },
          ...(req.user.studentId && /^[a-f\d]{24}$/i.test(req.user.studentId) ? [{ _id: new ObjectId(req.user.studentId) }] : [])
        ]
      });
    } else if (req._legacySession && req.cookies.sessionToken) {
      student = await db.collection('students').findOne({ sessionToken: req.cookies.sessionToken });
    }

    if (!student) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    res.setHeader('Content-Type', 'video/mp4');
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', 'inline');

    const stat = fs.statSync(filePath);

    if (range) {
      const parts = range.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : stat.size - 1;

      // Range check for safety
      if (isNaN(start) || start >= stat.size) {
        // Fallback to full file if range is invalid
        res.setHeader('Content-Length', stat.size);
        return fs.createReadStream(filePath).pipe(res);
      }

      const chunkSize = end - start + 1;

      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${stat.size}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': chunkSize
      });

      fs.createReadStream(filePath, { start, end }).pipe(res);
    } else {
      res.setHeader('Content-Length', stat.size);
      fs.createReadStream(filePath).pipe(res);
    }
  } catch (error) {
    console.error('[STREAM ERROR]', error.message);
    res.status(500).json({ error: 'Failed to stream video' });
  }
});



app.use((req, res, next) => {
  if (req.path.startsWith('/api') || req.path === '/health') {
    // [LOG REMOVED] Synchronous file append was blocking the event loop here.
  }

  const isConnected = mongoose.connection.readyState === 1 || mongoose.connection.readyState === 2; // 1 = connected, 2 = connecting
  if (req.path.startsWith('/api') && !isConnected && !req.path.includes('/heartbeat')) {
    console.log(`[DB Pending] Rejecting ${req.path} - Database still connecting...`);
    return res.status(503).json({
      error: 'Database connecting, please retry',
      connecting: true
    });
  }
  next();
});

if (isProduction) {
  app.use(express.static(path.join(__dirname, "dist")));
}


// Database connection and startup logic removed, handled in server.js bootstrap.

// Watch Progress API


// Initialize DB on startup
// Initialize DB on startup handled in startServer()








// APK Download endpoint - serves the latest APK file
app.get('/api/download/apk', (req, res) => {
  try {
    // Directories to search for APK
    const searchDirs = [
      path.join(__dirname, 'uploads'),
      path.join(__dirname, 'attached_assets'),
      path.join(__dirname, 'apk'),
      __dirname
    ];

    let apkPath = null;
    for (const dir of searchDirs) {
      if (fs.existsSync(dir)) {
        const files = fs.readdirSync(dir);
        const apkFiles = files.filter(f => f.endsWith('.apk')).sort().reverse(); // Latest first
        if (apkFiles.length > 0) {
          apkPath = path.join(dir, apkFiles[0]);
          break;
        }
      }
    }

    if (apkPath && fs.existsSync(apkPath)) {
      const filename = path.basename(apkPath);
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('Content-Type', 'application/vnd.android.package-archive');
      res.sendFile(apkPath);
    } else {
      res.status(404).json({ error: 'APK file not found. Please upload via admin panel.' });
    }
  } catch (error) {
    console.error('[APK ERROR] Download failed:', error.message);
    res.status(500).json({ error: 'Failed to serve APK' });
  }
});

// APK upload endpoint (admin only)
app.post('/api/upload/apk', apkUpload.single('file'), (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No APK file uploaded' });
    const apkDir = path.join(__dirname, 'uploads');
    const newName = `AoneTarget_Latest_${Date.now()}.apk`;
    const newPath = path.join(apkDir, newName);
    fs.renameSync(req.file.path, newPath);
    res.json({ success: true, message: 'APK uploaded successfully', filename: newName });
  } catch (error) {
    console.error('[APK ERROR] Upload failed:', error.message);
    res.status(500).json({ error: 'APK upload failed' });
  }
});



// Import Content Route (copy or move items between courses)
app.post('/api/courses/import', async (req, res) => {
  const db = getDb();
  if (!db) return res.status(500).json({ error: 'DB not ready' });
  console.log('[AGENT_ROUTER] POST /api/courses/import', req.body);
  try {
    const { sourceCourseId, targetCourseId, itemIds, action } = req.body;
    if (!sourceCourseId || !targetCourseId || !itemIds || !Array.isArray(itemIds)) {
      return res.status(400).json({ error: 'Missing required parameters' });
    }

    const contentCollections = ['videos', 'notes', 'pdfs', 'tests'];
    let processedCount = 0;

    // Helper: build query list for an id (String + ObjectId)
    const buildIdQuery = (itemId) => {
      const queryList = [{ id: String(itemId) }];
      if (ObjectId.isValid(itemId)) {
        try { queryList.push({ _id: new ObjectId(itemId) }); } catch (e) { }
      }
      return queryList;
    };

    // Recursive helper function to process a folder and all its descendants
    const processFolderRecursively = async (sourceFolder, targetCourseId, action, targetParentId = null) => {
      let targetFolderId;

      if (action === 'copy') {
        // 1. Create new folder in target course
        const newFolder = { ...sourceFolder };
        delete newFolder._id;
        newFolder.id = `folder_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
        newFolder.courseId = String(targetCourseId);
        newFolder.parentId = targetParentId;
        newFolder.createdAt = new Date().toISOString();
        const result = await db.collection('folders').insertOne(newFolder);
        targetFolderId = newFolder.id; // Use custom ID string for consistency with frontend preference
      } else {
        // action === 'move'
        // 1. Update existing folder
        await db.collection('folders').updateOne(
          { _id: sourceFolder._id },
          { $set: { courseId: String(targetCourseId), parentId: targetParentId } }
        );
        targetFolderId = sourceFolder._id.toString();
      }

      // 2. Identify all possible ID variants for this folder to find its children
      const folderIdStr = sourceFolder.id || (sourceFolder._id ? sourceFolder._id.toString() : null);
      const folderOidStr = sourceFolder._id ? sourceFolder._id.toString() : null;
      const folderMatchIds = [...new Set([folderIdStr, folderOidStr].filter(Boolean))];
      // Include actual ObjectIds for the query
      const folderMatchOids = folderMatchIds.filter(id => ObjectId.isValid(id)).map(id => new ObjectId(id));
      const childrenFilter = { folderId: { $in: [...folderMatchIds, ...folderMatchOids] } };

      // 3. Process immediate content children (videos, notes, etc.)
      for (const collName of contentCollections) {
        const items = await db.collection(collName).find(childrenFilter).toArray();
        for (const item of items) {
          if (action === 'copy') {
            const newItem = { ...item };
            delete newItem._id;
            newItem.id = `${collName}_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
            newItem.courseId = String(targetCourseId);
            newItem.folderId = targetFolderId;
            newItem.createdAt = new Date().toISOString();
            await db.collection(collName).insertOne(newItem);
          } else {
            // move
            await db.collection(collName).updateOne(
              { _id: item._id },
              { $set: { courseId: String(targetCourseId) } }
            );
          }
        }
      }

      // 4. Process sub-folders recursively
      const subFolders = await db.collection('folders').find({
        parentId: { $in: [...folderMatchIds, ...folderMatchOids] }
      }).toArray();

      for (const sub of subFolders) {
        await processFolderRecursively(sub, targetCourseId, action, targetFolderId);
      }
    };

    for (const itemId of itemIds) {
      // Find the item in 'folders' first
      const sourceFolder = await db.collection('folders').findOne({ $or: buildIdQuery(itemId) });

      if (sourceFolder) {
        await processFolderRecursively(sourceFolder, targetCourseId, action, null);
        processedCount++;
      } else {
        // Not a folder, search in content collections
        for (const collName of contentCollections) {
          const item = await db.collection(collName).findOne({ $or: buildIdQuery(itemId) });
          if (item) {
            if (action === 'copy') {
              const newItem = { ...item };
              delete newItem._id;
              newItem.id = `${collName}_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
              newItem.courseId = String(targetCourseId);
              newItem.folderId = null; // direct import goes to root
              newItem.createdAt = new Date().toISOString();
              await db.collection(collName).insertOne(newItem);
            } else {
              // move
              await db.collection(collName).updateOne(
                { _id: item._id },
                { $set: { courseId: String(targetCourseId), folderId: null } }
              );
            }
            processedCount++;
            break; // item found and processed
          }
        }
      }
    }

    res.status(200).json({ success: true, processed: processedCount });
  } catch (error) {
    console.error('Import action error:', error);
    res.status(500).json({ error: 'Failed to process import action' });
  }
});

app.post('/api/courses/:id/videos', async (req, res) => {
  const db = getDb();
  if (!db) return res.status(500).json({ error: 'DB not ready' });
  console.log(`[AGENT_ROUTER] POST /api/courses/${req.params.id}/videos`, req.body);
  try {
    const course = await findCourse(req.params.id);
    const courseId = course ? (course._id ? course._id.toString() : course.id) : req.params.id;

    // Sanitize folderId
    let folderId = req.body.folderId;
    if (folderId === 'null' || folderId === 'undefined' || !folderId) {
      folderId = null;
    } else {
      folderId = String(folderId);
    }

    const videoData = { ...req.body };
    const isLiveStream = videoData.contentType === 'live_stream' || videoData.type === 'live';

    const video = {
      ...videoData,
      ...(isLiveStream ? {
        title: videoData.title,
        platform: videoData.platform,
        meetingLink: videoData.meetingLink || videoData.link || videoData.url,
        startTime: videoData.startTime || videoData.publishOn || videoData.startDateTime,
        startDateTime: videoData.startDateTime || videoData.startTime || videoData.publishOn,
        publishOn: videoData.publishOn || videoData.startTime || videoData.startDateTime,
        isFree: videoData.isFree,
        isPaid: videoData.isPaid !== undefined ? videoData.isPaid : !videoData.isFree,
        thumbnail: videoData.thumbnail || videoData.image,
        contentType: 'live_stream', // Legacy compatibility
        type: videoData.type || 'live',
        status: videoData.status || 'upcoming',
        url: videoData.meetingLink || videoData.url || videoData.link
      } : {}),
      courseId: String(courseId),
      folderId: folderId,
      provider: videoData.provider || 'youtube',
      streamUrl: videoData.streamUrl,
      youtubeUrl: videoData.youtubeUrl,
      createdAt: new Date().toISOString()
    };
    if (isLiveStream) {
      // Preserve end times and other streaming control fields
      if (videoData.endTime) video.endTime = videoData.endTime;
      if (videoData.endDateTime) video.endDateTime = videoData.endDateTime;
      if (videoData.joinBeforeMinutes) video.joinBeforeMinutes = videoData.joinBeforeMinutes;
      if (videoData.visibility) video.visibility = videoData.visibility;
    }
    delete video.instructor;

    if (isLiveStream) {
      // Use central sync helper for live streams
      const syncResult = await syncLiveStream(null, video, 'create');
      res.status(201).json({ _id: syncResult._id, ...video });
    } else {
      const result = await db.collection('videos').insertOne(video);
      res.status(201).json({ _id: result.insertedId, ...video });
    }
  } catch (error) {
    console.error('Video save error:', error);
    res.status(500).json({ error: 'Failed to add video' });
  }
});


app.put('/api/courses/:id/videos/:videoId', async (req, res) => {
  try {
    const course = await findCourse(req.params.id);
    const videoId = req.params.videoId;

    const query = {
      $or: [
        { id: videoId },
        { _id: ObjectId.isValid(videoId) ? new ObjectId(videoId) : null }
      ].filter(v => v.id || v._id)
    };

    if (course) {
      query.courseId = { $in: [String(course.id || ''), String(course._id || ''), req.params.id] };
    }

    const { _id, ...updateData } = req.body;
    const isLiveStream = updateData.contentType === 'live_stream' || updateData.type === 'live';

    const finalUpdate = { ...updateData };

    if (isLiveStream) {
      Object.assign(finalUpdate, {
        title: updateData.title || finalUpdate.title,
        platform: updateData.platform || finalUpdate.platform,
        meetingLink: updateData.meetingLink || updateData.link || updateData.url || finalUpdate.meetingLink,
        startTime: updateData.startTime || updateData.publishOn || updateData.startDateTime || finalUpdate.startTime,
        startDateTime: updateData.startDateTime || updateData.startTime || updateData.publishOn || finalUpdate.startDateTime,
        publishOn: updateData.publishOn || updateData.startTime || updateData.startDateTime || finalUpdate.publishOn,
        isFree: updateData.isFree !== undefined ? updateData.isFree : finalUpdate.isFree,
        isPaid: updateData.isPaid !== undefined ? updateData.isPaid : (updateData.isFree !== undefined ? !updateData.isFree : finalUpdate.isPaid),
        thumbnail: updateData.thumbnail || updateData.image || finalUpdate.thumbnail,
        contentType: 'live_stream', // Legacy compatibility
        type: updateData.type || 'live',
        status: updateData.status || finalUpdate.status || 'upcoming',
        url: updateData.meetingLink || updateData.url || updateData.link || finalUpdate.url
      });

      // Preserve end times and other streaming control fields
      if (updateData.endTime) finalUpdate.endTime = updateData.endTime;
      if (updateData.endDateTime) finalUpdate.endDateTime = updateData.endDateTime;
      if (updateData.joinBeforeMinutes) finalUpdate.joinBeforeMinutes = updateData.joinBeforeMinutes;
      if (updateData.visibility) finalUpdate.visibility = updateData.visibility;
    }
    delete finalUpdate.instructor;

    // Sanitize folderId if present in update
    if (finalUpdate.folderId !== undefined) {
      if (finalUpdate.folderId === 'null' || finalUpdate.folderId === 'undefined' || !finalUpdate.folderId) {
        finalUpdate.folderId = null;
      } else {
        finalUpdate.folderId = String(finalUpdate.folderId);
      }
    }

    // Ensure provider fields are preserved in update
    if (updateData.provider) finalUpdate.provider = updateData.provider;
    if (updateData.streamUrl !== undefined) finalUpdate.streamUrl = updateData.streamUrl;
    if (updateData.youtubeUrl !== undefined) finalUpdate.youtubeUrl = updateData.youtubeUrl;

    if (isLiveStream) {
      // Use central sync helper for live streams
      await syncLiveStream(videoId, finalUpdate, 'update');
      res.json({ success: true, message: 'Live stream updated and synced' });
    } else {
      const result = await db.collection('videos').updateOne(
        query,
        { $set: { ...finalUpdate, updatedAt: new Date().toISOString() } }
      );
      if (result.matchedCount === 0) return res.status(404).json({ error: 'Video not found' });
      res.json({ success: true, message: 'Video updated' });
    }
  } catch (error) {
    console.error('Video update error:', error);
    res.status(500).json({ error: 'Failed to update video' });
  }
});
app.delete('/api/courses/:id/videos/:videoId', async (req, res) => {
  const db = getDb();
  if (!db) return res.status(500).json({ error: 'DB not ready' });
  try {
    const course = await findCourse(req.params.id);
    const videoId = req.params.videoId;

    const query = {
      $or: [
        { id: videoId },
        { _id: ObjectId.isValid(videoId) ? new ObjectId(videoId) : null }
      ].filter(v => v.id || v._id)
    };

    if (course) {
      query.courseId = { $in: [course.id, course._id.toString(), req.params.id] };
    }

    // Check if this is a live stream by looking it up first (Zero Breaking: safe delete)
    const video = await db.collection('videos').findOne(query);
    const isLiveStream = video && (video.contentType === 'live_stream' || video.type === 'live' || video.platform);

    if (isLiveStream) {
      await syncLiveStream(videoId, null, 'delete');
      res.json({ success: true, message: 'Live stream deleted across all collections' });
    } else {
      const result = await db.collection('videos').deleteOne(query);
      if (result.deletedCount === 0) return res.status(404).json({ error: 'Video not found' });
      res.json({ success: true, message: 'Video deleted' });
    }
  } catch (error) {
    console.error('Delete video error:', error);
    res.status(500).json({ error: 'Failed to delete video' });
  }
});


// API ROUTES - MIGRATED TO MODULAR CONTROLLERS
// Most business routes (Auth, Student, Academic, Content, LiveClass) 
// have been successfully migrated to routes/ and controllers/.
// Shadow routes for LiveClasses and LiveVideos were purged 
// after runtime verification confirmed zero hits in this file.





app.get('/api/students/:id/live-classes', async (req, res) => {
  const db = getDb();
  if (!db) return res.status(500).json({ error: 'DB not ready' });
  try {
    let studentId = req.params.id;
    let studentQuery = { id: studentId };
    if (mongoose.Types.ObjectId.isValid(studentId)) {
      studentQuery = { $or: [{ id: studentId }, { _id: studentId }] };
    }
    const student = await Student.findOne(studentQuery).lean();
    if (!student) return res.status(404).json({ error: 'Student not found' });

    // Step 4: Fetch strictly from enrollment records
    // This is the source of truth for what a student has "purchased"
    const enrollmentRecords = await db.collection('enrollments').find({
      $or: [
        { studentId: studentId },
        { studentId: student._id?.toString() }
      ]
    }).project({ courseId: 1, batchId: 1 }).toArray();

    if (enrollmentRecords.length === 0 && (!student.enrolledCourses || student.enrolledCourses.length === 0)) {
       return res.json([]); // No purchases -> No live classes
    }

    const enrolledCourseIds = new Set([
      ...(student.enrolledCourses || []),
      ...enrollmentRecords.map(e => e.courseId)
    ].filter(Boolean));

    const studentBatchIds = new Set(enrollmentRecords.map(e => e.batchId).filter(Boolean).map(String));

    // Get all variants (ID, _id, etc) for all enrolled courses to ensure matching
    let allIdVariants = [];
    for (const enrolledId of enrolledCourseIds) {
      const variants = await getCourseIdVariants(enrolledId);
      allIdVariants = [...allIdVariants, ...variants];
    }
    allIdVariants = [...new Set(allIdVariants)];

    const query = { 
      courseId: { $in: allIdVariants }
    };

    // Step 4: Fetch from 3 collections (liveVideos is source of truth)
    const [c1, c2, c3] = await Promise.all([
      db.collection('liveVideos').find(query).toArray(),
      db.collection('liveClasses').find(query).toArray(),
      db.collection('videos').find({ ...query, contentType: { $in: ['youtube_zoom', 'live_stream'] } }).toArray()
    ]);

    // Step 8: Deduplication & Strict Batch Filtering
    const dedupeMap = new Map();

    const processItem = (item) => {
      const streamId = (item.id || item.streamId || item._id)?.toString();
      if (!streamId) return;

      // STRICT BATCH FILTERING:
      // If a stream has a batchId assigned, only students in that batch see it.
      // If it doesn't have a batchId, it's course-wide.
      if (item.batchId && !studentBatchIds.has(String(item.batchId))) {
        return;
      }

      // Step 6: Dynamic Status
      item.status = calculateStreamStatus(item);

      // Step 7: Consolidate Attachments visibility
      if (!item.pdf1 && item.pdf1Url) item.pdf1 = item.pdf1Url;
      if (!item.pdf2 && item.pdf2Url) item.pdf2 = item.pdf2Url;
      if (!item.studyMaterial && item.studyMaterialUrl) item.studyMaterial = item.studyMaterialUrl;

      // Deduplicate: liveVideos (c1) wins because it's processed last
      dedupeMap.set(streamId, item);
    };

    // c3 (videos) -> c2 (liveClasses) -> c1 (liveVideos) 
    [...c3, ...c2, ...c1].forEach(processItem); 

    const finalStreams = Array.from(dedupeMap.values())
      .sort((a, b) => {
        const timeA = new Date(a.scheduledTime || a.startTime || a.publishOn || a.date || 0).getTime();
        const timeB = new Date(b.scheduledTime || b.startTime || b.publishOn || b.date || 0).getTime();
        return timeA - timeB;
      });

    res.json(finalStreams);
  } catch (error) {
    console.error('Error fetching student live classes:', error);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// Legacy referral and dashboard routes remained moved to academic/system routes.















// Referral Routes




// Dashboard Stats API


// Student Authentication Routes (Migrated to auth.controller.js)







app.use((err, req, res, next) => {
  console.error('[SERVER ERROR]', err.message || err);
  if (err.code === 'LIMIT_FILE_SIZE') {
    return res.status(400).json({
      success: false,
      error: `File too large. Check your size limits in .env`,
      code: 'FILE_TOO_LARGE'
    });
  }
  if (err.message && err.message.startsWith('INVALID_TYPE')) {
    return res.status(400).json({
      success: false,
      error: err.message.replace('INVALID_TYPE: ', ''),
      code: 'INVALID_FILE_TYPE'
    });
  }
  next(err);
});



async function startServer() {
  try {
    await connectDB();
  } catch (err) {
    console.error('[FATAL] Cannot start server: MongoDB connection failed.', err.message || err);
    process.exit(1);
  }

  if (isProduction) {
    const distPath = path.join(__dirname, "dist", "index.html");
    if (fs.existsSync(distPath)) {
      app.get('*', (req, res) => {
        res.sendFile(distPath);
      });
    }
  }

  const httpServer = http.createServer(app);

  httpServer.on('error', (e) => {
    if (e.code === 'EADDRINUSE') {
      console.log(`Port ${currentPort} is busy. Killing existing process on port ${currentPort}...`);
      // Use exec to kill whatever is on the port, then retry
      import('child_process').then(({ exec }) => {
        // Windows: use netstat + taskkill
        exec(`for /f "tokens=5" %a in ('netstat -ano ^| findstr :${currentPort} ^| findstr LISTENING') do taskkill /F /PID %a`, { shell: 'cmd' }, (err) => {
          if (err) {
            console.log(`Could not kill process on port ${currentPort}, err: ${err.message}`);
          } else {
            console.log(`Killed process on port ${currentPort}. Retrying...`);
          }
          setTimeout(() => {
            httpServer.listen(currentPort, '0.0.0.0', () => {
              console.log(`Server running on http://0.0.0.0:${currentPort}`);
            });
          }, 1000);
        });
      });
    } else {
      console.error(e);
    }
  });

  httpServer.listen(currentPort, '0.0.0.0', () => {
    console.log(`\n🚀 API Server running on http://localhost:${currentPort}`);
    console.log(`🔗 Proxy configured to handle /api requests from :5173 to :${currentPort}\n`);
    if (process.env.JWT_SECRET) {
      console.log('✅ JWT_SECRET loaded from environment.');
    } else {
      console.error('⚠️ WARNING: JWT_SECRET not found in .env. Using temporary secret (Will log out on restart).');
    }
  });
}

process.on('uncaughtException', (err) => {
  console.error('[FATAL] Uncaught Exception:', err);
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('[FATAL] Unhandled Rejection at:', promise, 'reason:', reason);
});

startServer();

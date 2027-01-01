const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { bucket } = require('../database/db');
const { authenticate, csrfCheck } = require('../middleware/security');
const cloudinary = require('../services/cloudinaryService');

// Ensure uploads directory exists for fallback local storage
const uploadsDir = process.env.VERCEL
  ? path.join('/tmp', 'uploads')
  : path.join(__dirname, '..', 'uploads');
try {
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }
} catch (e) {
  console.warn('Uploads directory creation skipped:', e.message);
}

const ALLOWED_EXTENSIONS = new Set([
  '.pdf', '.doc', '.docx', '.xls', '.xlsx', '.csv', '.ppt', '.pptx',
  '.zip', '.rar', '.7z', '.tar', '.gz',
  '.txt', '.md', '.json', '.xml', '.yaml', '.yml', '.sql',
  '.js', '.jsx', '.ts', '.tsx', '.py', '.java', '.c', '.cpp', '.h', '.cs', '.go', '.rb', '.php', '.css', '.scss',
  '.png', '.jpg', '.jpeg', '.webp', '.gif'
]);

const BLOCKED_EXTENSIONS = new Set([
  '.exe', '.bat', '.cmd', '.sh', '.ps1', '.msi', '.dll', '.vbs', '.scr', '.com', '.pif', '.jar', '.html', '.htm', '.svg'
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 15 * 1024 * 1024, // 15MB per file
    files: 10
  },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (!ext || BLOCKED_EXTENSIONS.has(ext) || !ALLOWED_EXTENSIONS.has(ext)) {
      return cb(new Error(`Unsupported or blocked file type "${ext || 'unknown'}". Allowed: PDF, DOCX, XLSX, ZIP, TXT, source code, and image files.`));
    }
    return cb(null, true);
  }
});

const validateMagicBytes = (ext, buffer) => {
  if (!buffer || buffer.length === 0) return false;
  if (ext === '.png') {
    return buffer.length >= 8 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
  }
  if (ext === '.jpg' || ext === '.jpeg') {
    return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (ext === '.gif') {
    const hdr = buffer.subarray(0, 6).toString('ascii');
    return hdr === 'GIF87a' || hdr === 'GIF89a';
  }
  if (ext === '.webp') {
    return buffer.length >= 12 && buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP';
  }
  if (ext === '.pdf') {
    return buffer.length >= 5 && buffer.subarray(0, 5).toString('ascii') === '%PDF-';
  }
  if (ext === '.zip') {
    return buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b && (buffer[2] === 0x03 || buffer[2] === 0x05 || buffer[2] === 0x07);
  }
  return true;
};

const storeUploadedFile = async (file, reqUser) => {
  const fileBuffer = file.buffer;
  const originalName = path.basename(file.originalname || 'file');
  const extension = path.extname(originalName).toLowerCase();
  if (!validateMagicBytes(extension, fileBuffer)) {
    const err = new Error(`File content does not match declared extension "${extension}".`);
    err.status = 400;
    throw err;
  }
  const safeBase = originalName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 60);
  const fileName = `${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}-${safeBase}`;
  const mimeType = file.mimetype || 'application/octet-stream';

  const localFilePath = path.join(uploadsDir, fileName);
  const localUrl = `/uploads/${fileName}`;

  let finalUrl = localUrl;
  let isFirebaseStored = false;
  let isCloudinaryStored = false;
  let storageProvider = 'local';

  // 1. Primary: Cloudinary (if CLOUDINARY_CLOUD_NAME, API_KEY, API_SECRET are configured)
  if (cloudinary.isConfigured()) {
    try {
      const isImg = ['.png', '.jpg', '.jpeg', '.webp', '.gif'].includes(extension);
      const uploaded = await cloudinary.uploadBuffer(fileBuffer, {
        filename: safeBase,
        mimeType,
        folder: isImg ? 'zentrio/images' : 'zentrio/documents',
        resourceType: isImg ? 'image' : 'auto'
      });
      if (uploaded?.url) {
        finalUrl = uploaded.url;
        isCloudinaryStored = true;
        storageProvider = 'cloudinary';
      }
    } catch (cloudErr) {
      console.error('❌ Cloudinary upload failed, falling back:', cloudErr.message);
    }
  }

  // 2. Secondary fallback: Firebase Storage
  if (!isCloudinaryStored && bucket) {
    try {
      const firebaseFile = bucket.file(`uploads/${fileName}`);
      await firebaseFile.save(fileBuffer, {
        metadata: {
          contentType: mimeType,
          metadata: {
            originalName,
            uploadedBy: reqUser.username || reqUser.email || reqUser.id
          }
        }
      });

      const [signedUrl] = await firebaseFile.getSignedUrl({
        action: 'read',
        expires: Date.now() + 7 * 24 * 60 * 60 * 1000
      });
      finalUrl = signedUrl;
      isFirebaseStored = true;
      storageProvider = 'firebase';
    } catch (firebaseErr) {
      console.error('❌ Failed to upload to Firebase Storage, using local fallback:', firebaseErr.message);
    }
  }

  if (!isCloudinaryStored && !isFirebaseStored) {
    const isServerlessProd = Boolean((process.env.VERCEL || process.env.NETLIFY) && process.env.NODE_ENV === 'production');
    if (isServerlessProd) {
      const err = new Error('Persistent object storage (Cloudinary or Firebase Storage) is required in serverless production.');
      err.status = 503;
      throw err;
    }
    fs.writeFileSync(localFilePath, fileBuffer);
  }

  return {
    id: `FIL-${Date.now().toString(36).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`,
    fileName: originalName,
    originalName,
    storedName: fileName,
    extension,
    mimeType,
    size: file.size || fileBuffer.length,
    url: finalUrl,
    isCloudinaryStored,
    isFirebaseStored,
    storageProvider,
    uploadedAt: new Date().toISOString()
  };
};

// Single file upload
router.post('/', authenticate, csrfCheck, (req, res, next) => {
  upload.single('file')(req, res, (err) => {
    if (err) {
      return res.status(400).json({ success: false, message: err.message });
    }
    next();
  });
}, async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'No file uploaded.' });
    }
    const stored = await storeUploadedFile(req.file, req.user);
    return res.json({
      success: true,
      message: 'File processed successfully.',
      fileName: stored.originalName,
      url: stored.url,
      size: stored.size,
      mimeType: stored.mimeType,
      isFirebaseStored: stored.isFirebaseStored,
      file: stored
    });
  } catch (error) {
    if (error.status === 400) {
      return res.status(400).json({ success: false, message: error.message });
    }
    console.error('File upload handler error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
});

// Multiple file upload (up to 10 files)
router.post('/multiple', authenticate, csrfCheck, (req, res, next) => {
  upload.array('files', 10)(req, res, (err) => {
    if (err) {
      return res.status(400).json({ success: false, message: err.message });
    }
    next();
  });
}, async (req, res) => {
  try {
    const files = Array.isArray(req.files) ? req.files : [];
    if (files.length === 0) {
      return res.status(400).json({ success: false, message: 'No files uploaded.' });
    }
    const storedFiles = [];
    for (const f of files) {
      storedFiles.push(await storeUploadedFile(f, req.user));
    }
    return res.json({
      success: true,
      message: `${storedFiles.length} file(s) uploaded successfully.`,
      files: storedFiles
    });
  } catch (error) {
    if (error.status === 400) {
      return res.status(400).json({ success: false, message: error.message });
    }
    console.error('Multiple file upload handler error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
});

module.exports = router;

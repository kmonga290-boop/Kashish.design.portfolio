import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 5173);
const HOST = process.env.HOST || undefined;
const RANGE_CHUNK_LIMIT = 2 * 1024 * 1024; // 2 MB max chunk on open-ended media ranges

const FALLBACK_FRAMES_DIR = 'd:\\Portfolio Website\\mask_frames_30fps_high_quality_jpg\\mask_frames_30fps_high_quality_jpg';
const MAIN_FRAMES_DIR = 'd:\\Portfolio Website\\frames_30fps';
const HELLO_FRAMES_DIR = 'd:\\Portfolio Website\\character_hello_30fps_compressed';
const UPLOAD_DIR = 'C:\\Users\\Lenovo\\.gemini\\antigravity\\brain\\136f531e-23e0-47dd-8d30-7ce761d6888c\\.user_uploaded';

const ASSET_MAP = {
  '/assets/video/main-frame.mp4': {
    local: path.join(__dirname, 'assets', 'video', 'main-frame.mp4'),
    fallback: path.join(UPLOAD_DIR, 'media_1796450157830_246f0060.mp4')
  },
  '/assets/video/hello-gesture.mp4': {
    local: path.join(__dirname, 'assets', 'video', 'hello-gesture.mp4'),
    fallback: 'd:\\Portfolio Website\\character hlo gesture.mp4'
  },
  '/assets/video/transform.mp4': {
    local: path.join(__dirname, 'assets', 'video', 'transform.mp4'),
    fallback: path.join(UPLOAD_DIR, 'media_1796217009179_b59a11f8.mp4')
  },
  '/assets/images/spidey-hand.png': {
    local: path.join(__dirname, 'assets', 'images', 'spidey-hand.png'),
    fallback: path.join(UPLOAD_DIR, 'media_1796219709213_fca1bf90.png')
  },
  '/assets/images/spider-emblem.png': {
    local: path.join(__dirname, 'assets', 'images', 'spider-emblem.png'),
    fallback: path.join(UPLOAD_DIR, 'media_1796222170821_6beee2c3.png')
  },
  '/assets/images/spidey-mask-card.png': {
    local: path.join(__dirname, 'assets', 'images', 'spidey-mask-card.png'),
    fallback: path.join(UPLOAD_DIR, 'media_1796447246384_6b98a65c.png')
  }
};

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4',
  '.ico': 'image/x-icon'
};

function isInsideDir(targetPath, baseDir) {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(targetPath);
  return resolvedTarget === resolvedBase || resolvedTarget.startsWith(resolvedBase + path.sep);
}

function resolveRequestFile(urlPath) {
  const cleanUrl = decodeURIComponent(urlPath.split('?')[0]);

  if (cleanUrl.startsWith('/assets/mask_frames/')) {
    const fileName = path.basename(cleanUrl);
    if (!/^frame_\d{4}\.(webp|jpg)$/i.test(fileName)) return null;
    const localCandidate = path.join(__dirname, 'assets', 'mask_frames', fileName);
    if (fs.existsSync(localCandidate)) return localCandidate;
    const fallbackCandidate = path.join(FALLBACK_FRAMES_DIR, fileName);
    if (fs.existsSync(fallbackCandidate)) return fallbackCandidate;
    return null;
  }

  if (cleanUrl.startsWith('/assets/mask_frames_mobile/')) {
    const fileName = path.basename(cleanUrl);
    if (!/^frame_\d{4}\.(webp|jpg)$/i.test(fileName)) return null;
    const candidate = path.join(__dirname, 'assets', 'mask_frames_mobile', fileName);
    if (fs.existsSync(candidate)) return candidate;
    return null;
  }

  if (cleanUrl.startsWith('/assets/main_frames/')) {
    const fileName = path.basename(cleanUrl);
    if (!/^frame_\d{4}\.png$/i.test(fileName)) return null;
    const localCandidate = path.join(__dirname, 'assets', 'main_frames', fileName);
    if (fs.existsSync(localCandidate)) return localCandidate;
    const fallbackCandidate = path.join(MAIN_FRAMES_DIR, fileName);
    if (fs.existsSync(fallbackCandidate)) return fallbackCandidate;
    return null;
  }

  if (cleanUrl.startsWith('/assets/video_frames/')) {
    const fileName = path.basename(cleanUrl);
    if (!/^frame_\d{4}\.(webp|jpg)$/i.test(fileName)) return null;
    const candidate = path.join(__dirname, 'assets', 'video_frames', fileName);
    if (fs.existsSync(candidate)) return candidate;
    return null;
  }

  if (cleanUrl.startsWith('/assets/video_frames_mobile/')) {
    const fileName = path.basename(cleanUrl);
    if (!/^frame_\d{4}\.(webp|jpg)$/i.test(fileName)) return null;
    const candidate = path.join(__dirname, 'assets', 'video_frames_mobile', fileName);
    if (fs.existsSync(candidate)) return candidate;
    return null;
  }

  if (cleanUrl.startsWith('/assets/hello_frames/')) {
    const fileName = path.basename(cleanUrl);
    if (!/^frame_\d{4}\.jpg$/i.test(fileName)) return null;
    const localCandidate = path.join(__dirname, 'assets', 'hello_frames', fileName);
    if (fs.existsSync(localCandidate)) return localCandidate;
    const fallbackCandidate = path.join(HELLO_FRAMES_DIR, fileName);
    if (fs.existsSync(fallbackCandidate)) return fallbackCandidate;
    return null;
  }

  if (ASSET_MAP[cleanUrl]) {
    const entry = ASSET_MAP[cleanUrl];
    if (fs.existsSync(entry.local)) return entry.local;
    if (fs.existsSync(entry.fallback)) return entry.fallback;
    return null;
  }

  const relative = cleanUrl === '/' ? 'index.html' : cleanUrl.replace(/^\/+/, '');
  const candidate = path.join(__dirname, relative);
  if (!isInsideDir(candidate, __dirname)) return null;
  if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
    return candidate;
  }
  return null;
}

function pipeSafeStream(req, res, filePath, options) {
  const stream = fs.createReadStream(filePath, options);
  const cleanup = () => {
    if (!stream.destroyed) stream.destroy();
  };

  req.on('aborted', cleanup);
  res.on('close', cleanup);
  stream.on('error', () => {
    if (!res.headersSent) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    }
    if (!res.writableEnded) res.end();
  });

  stream.pipe(res);
}

function serveFile(req, res, filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const stat = fs.statSync(filePath);
  const totalSize = stat.size;
  const isHead = req.method === 'HEAD';

  const range = req.headers.range;
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (!match) {
      res.writeHead(416, { 'Content-Range': `bytes */${totalSize}` });
      res.end();
      return;
    }

    const start = match[1] ? Number(match[1]) : 0;
    const explicitEnd = match[2] ? Math.min(Number(match[2]), totalSize - 1) : null;
    const end =
      explicitEnd !== null
        ? explicitEnd
        : Math.min(start + RANGE_CHUNK_LIMIT - 1, totalSize - 1);

    if (start > end || start >= totalSize) {
      res.writeHead(416, { 'Content-Range': `bytes */${totalSize}` });
      res.end();
      return;
    }

    const chunkSize = end - start + 1;
    res.writeHead(206, {
      'Content-Range': `bytes ${start}-${end}/${totalSize}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': chunkSize,
      'Content-Type': contentType,
      'Cache-Control': 'no-cache'
    });
    if (isHead) {
      res.end();
      return;
    }
    pipeSafeStream(req, res, filePath, { start, end });
    return;
  }

  const cacheableFrame =
    req.url.startsWith('/assets/mask_frames/') ||
    req.url.startsWith('/assets/mask_frames_mobile/') ||
    req.url.startsWith('/assets/main_frames/') ||
    req.url.startsWith('/assets/video_frames/') ||
    req.url.startsWith('/assets/video_frames_mobile/') ||
    req.url.startsWith('/assets/hello_frames/');

  res.writeHead(200, {
    'Content-Length': totalSize,
    'Content-Type': contentType,
    'Accept-Ranges': 'bytes',
    'Cache-Control': cacheableFrame ? 'public, max-age=3600' : 'no-cache'
  });
  if (isHead) {
    res.end();
    return;
  }
  pipeSafeStream(req, res, filePath);
}

const server = http.createServer((req, res) => {
  if (!req.url) {
    res.writeHead(400);
    res.end('Bad Request');
    return;
  }

  const filePath = resolveRequestFile(req.url);
  if (!filePath) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('404 Not Found');
    return;
  }

  try {
    serveFile(req, res, filePath);
  } catch (err) {
    if (!res.headersSent) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    }
    res.end('Internal Server Error');
  }
});

server.keepAliveTimeout = 5000;
server.on('error', (err) => {
  console.error('Server error:', err.message);
});

const onListening = () => {
  console.log(`\n  SPIDER-VERSE PORTFOLIO // KASHISH MONGA`);
  console.log(`  Local URLs: http://localhost:${PORT}  |  http://127.0.0.1:${PORT}\n`);
};

if (HOST) {
  server.listen(PORT, HOST, onListening);
} else {
  // Dual-stack bind accepts both IPv6 (::1 / localhost) and IPv4 (127.0.0.1)
  server.listen(PORT, onListening);
}

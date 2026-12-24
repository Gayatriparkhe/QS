/**
 * QUANTUM SNIPPER — Zero-Dependency Dynamic CMS & Admin Server
 * Run: node server.js
 */
'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const PORT = Number(process.env.PORT) || 4173;
const HOST = process.env.HOST || '127.0.0.1';
const BASE_DIR = __dirname;
const DATA_FILE = path.join(BASE_DIR, 'cms-data.json');
const AUTH_FILE = path.join(BASE_DIR, 'cms-auth.json');
const SUBMISSIONS_FILE = path.join(BASE_DIR, 'submissions.json');
const UPLOADS_DIR = path.join(BASE_DIR, 'uploads');

const COOKIE_NAME = 'qs_admin_session';
const SESSION_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours
const MAX_UPLOAD_BYTES = 8 * 1024 * 1024; // 8 MB
const loginAttempts = new Map(); // ip -> { count, resetAt }
const MAX_LOGIN_ATTEMPTS = 5;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;

const BLOCKED_STATIC_FILES = new Set([
  'server.js',
  'cms-auth.json',
  'submissions.json',
  'package.json',
  'package-lock.json',
]);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
};

const IMAGE_EXT_BY_MIME = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/svg+xml': '.svg',
};

// Ensure uploads directory and auth/submissions files exist
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

function hashPassword(password, saltHex) {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash: derived };
}

function verifyPassword(password, salt, expectedHashHex) {
  const { hash } = hashPassword(password, salt);
  const bufA = Buffer.from(hash, 'hex');
  const bufB = Buffer.from(expectedHashHex, 'hex');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function ensureAuthFile() {
  if (!fs.existsSync(AUTH_FILE)) {
    const initialUser = process.env.ADMIN_USER || 'admin';
    const initialPass = process.env.ADMIN_PASSWORD || 'QuantumAdmin2026!';
    const { salt, hash } = hashPassword(initialPass);
    const authData = {
      username: initialUser,
      salt,
      passwordHash: hash,
      sessionSecret: crypto.randomBytes(32).toString('hex'),
      updatedAt: new Date().toISOString(),
    };
    writeJsonAtomic(AUTH_FILE, authData);
    return authData;
  }
  return JSON.parse(fs.readFileSync(AUTH_FILE, 'utf8'));
}

function ensureSubmissionsFile() {
  if (!fs.existsSync(SUBMISSIONS_FILE)) {
    writeJsonAtomic(SUBMISSIONS_FILE, []);
  }
}

function writeJsonAtomic(filePath, data) {
  const tmpPath = `${filePath}.${process.pid}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

function readJson(filePath, fallback = {}) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

let authConfig = ensureAuthFile();
ensureSubmissionsFile();

// Session token helpers
function createSessionToken(username) {
  const payload = Buffer.from(
    JSON.stringify({
      u: username,
      exp: Date.now() + SESSION_TTL_MS,
    })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', authConfig.sessionSecret)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifySessionToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  const expectedSig = crypto
    .createHmac('sha256', authConfig.sessionSecret)
    .update(payload)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!parsed.exp || Date.now() > parsed.exp) return null;
    if (parsed.u !== authConfig.username) return null;
    return parsed;
  } catch {
    return null;
  }
}

function parseCookies(req) {
  const header = req.headers.cookie || '';
  const result = {};
  header.split(';').forEach((part) => {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const key = part.slice(0, idx).trim();
      const val = part.slice(idx + 1).trim();
      result[key] = decodeURIComponent(val);
    }
  });
  return result;
}

function getAuthenticatedUser(req) {
  const cookies = parseCookies(req);
  return verifySessionToken(cookies[COOKIE_NAME]);
}

function sendJson(res, statusCode, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(body);
}

function readRequestBody(req, maxBytes = 12 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

async function readJsonBody(req, maxBytes) {
  const raw = await readRequestBody(req, maxBytes);
  if (!raw) return {};
  return JSON.parse(raw);
}

function serveStaticFile(res, absPath) {
  const ext = path.extname(absPath).toLowerCase();
  const mime = MIME_TYPES[ext] || 'application/octet-stream';
  fs.readFile(absPath, (err, content) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
    res.writeHead(200, {
      'Content-Type': mime,
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=60',
    });
    res.end(content);
  });
}

function listMediaFiles() {
  const items = [];
  const rootFiles = fs.readdirSync(BASE_DIR);
  rootFiles.forEach((name) => {
    const ext = path.extname(name).toLowerCase();
    if (['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg'].includes(ext)) {
      const stat = fs.statSync(path.join(BASE_DIR, name));
      if (stat.isFile()) {
        items.push({
          name,
          url: name,
          location: 'built-in',
          size: stat.size,
          deletable: false,
        });
      }
    }
  });

  if (fs.existsSync(UPLOADS_DIR)) {
    const uploaded = fs.readdirSync(UPLOADS_DIR);
    uploaded.forEach((name) => {
      const ext = path.extname(name).toLowerCase();
      if (['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg'].includes(ext)) {
        const stat = fs.statSync(path.join(UPLOADS_DIR, name));
        if (stat.isFile()) {
          items.push({
            name,
            url: `uploads/${name}`,
            location: 'uploads',
            size: stat.size,
            deletable: true,
            mtime: stat.mtimeMs,
          });
        }
      }
    });
  }

  return items.sort((a, b) => (b.mtime || 0) - (a.mtime || 0));
}

const server = http.createServer(async (req, res) => {
  try {
    const reqUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathname = decodeURIComponent(reqUrl.pathname);

    // ------------------------------------------------------------------
    // Public API Routes
    // ------------------------------------------------------------------
    if (req.method === 'GET' && pathname === '/api/content') {
      const data = readJson(DATA_FILE, {});
      const publicData = {
        ...data,
        pages: Array.isArray(data.pages)
          ? data.pages.filter((p) => p.published !== false)
          : [],
      };
      return sendJson(res, 200, publicData);
    }

    if (req.method === 'POST' && pathname === '/api/contact') {
      const body = await readJsonBody(req, 64 * 1024);
      const name = String(body.name || '').trim().slice(0, 120);
      const email = String(body.email || '').trim().slice(0, 160);
      const contact = String(body.contact || '').trim().slice(0, 120);
      const service = String(body.service || 'General Inquiry').trim().slice(0, 120);
      const message = String(body.message || '').trim().slice(0, 2000);

      if (!name || !email || !contact) {
        return sendJson(res, 400, { error: 'Name, email, and WhatsApp/Telegram are required.' });
      }

      const list = readJson(SUBMISSIONS_FILE, []);
      const entry = {
        id: crypto.randomUUID(),
        name,
        email,
        contact,
        service,
        message,
        status: 'New',
        createdAt: new Date().toISOString(),
      };
      list.unshift(entry);
      writeJsonAtomic(SUBMISSIONS_FILE, list.slice(0, 500));
      return sendJson(res, 201, { ok: true, id: entry.id });
    }

    // ------------------------------------------------------------------
    // Admin Auth Routes
    // ------------------------------------------------------------------
    if (req.method === 'POST' && pathname === '/api/admin/login') {
      const clientIp = req.socket?.remoteAddress || 'unknown';
      const now = Date.now();
      const rec = loginAttempts.get(clientIp);
      if (rec && now < rec.resetAt && rec.count >= MAX_LOGIN_ATTEMPTS) {
        const minsLeft = Math.ceil((rec.resetAt - now) / 60000);
        return sendJson(res, 429, { error: `Too many failed attempts. Try again in ${minsLeft} minute(s).` });
      }

      const body = await readJsonBody(req, 16 * 1024);
      const username = String(body.username || '').trim();
      const password = String(body.password || '');
      authConfig = readJson(AUTH_FILE, authConfig);

      if (
        username !== authConfig.username ||
        !verifyPassword(password, authConfig.salt, authConfig.passwordHash)
      ) {
        const nextCount = (!rec || now >= rec.resetAt) ? 1 : rec.count + 1;
        loginAttempts.set(clientIp, {
          count: nextCount,
          resetAt: (!rec || now >= rec.resetAt) ? now + LOGIN_WINDOW_MS : rec.resetAt,
        });
        return sendJson(res, 401, { error: 'Invalid Admin ID or password.' });
      }

      loginAttempts.delete(clientIp);
      const token = createSessionToken(username);
      return sendJson(
        res,
        200,
        { ok: true, username },
        {
          'Set-Cookie': `${COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`,
        }
      );
    }

    if (req.method === 'POST' && pathname === '/api/admin/logout') {
      return sendJson(
        res,
        200,
        { ok: true },
        {
          'Set-Cookie': `${COOKIE_NAME}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`,
        }
      );
    }

    if (req.method === 'GET' && pathname === '/api/admin/me') {
      const user = getAuthenticatedUser(req);
      if (!user) return sendJson(res, 401, { authenticated: false });
      return sendJson(res, 200, { authenticated: true, username: user.u });
    }

    // ------------------------------------------------------------------
    // Protected Admin CMS Routes
    // ------------------------------------------------------------------
    if (pathname.startsWith('/api/admin/')) {
      const user = getAuthenticatedUser(req);
      if (!user) {
        return sendJson(res, 401, { error: 'Authentication required.' });
      }

      if (req.method === 'GET' && pathname === '/api/admin/content') {
        return sendJson(res, 200, readJson(DATA_FILE, {}));
      }

      if (req.method === 'PUT' && pathname === '/api/admin/content') {
        const nextData = await readJsonBody(req, 4 * 1024 * 1024);
        if (!nextData || typeof nextData !== 'object' || !nextData.settings || !nextData.hero) {
          return sendJson(res, 400, { error: 'Invalid CMS payload.' });
        }
        writeJsonAtomic(DATA_FILE, nextData);
        return sendJson(res, 200, { ok: true, savedAt: new Date().toISOString() });
      }

      if (req.method === 'POST' && pathname === '/api/admin/password') {
        const body = await readJsonBody(req, 16 * 1024);
        const currentPassword = String(body.currentPassword || '');
        const newUsername = String(body.newUsername || authConfig.username).trim();
        const newPassword = String(body.newPassword || '');

        if (!verifyPassword(currentPassword, authConfig.salt, authConfig.passwordHash)) {
          return sendJson(res, 400, { error: 'Current password is incorrect.' });
        }
        if (newPassword.length < 6) {
          return sendJson(res, 400, { error: 'New password must be at least 6 characters.' });
        }
        if (!newUsername) {
          return sendJson(res, 400, { error: 'Username cannot be empty.' });
        }

        const { salt, hash } = hashPassword(newPassword);
        authConfig = {
          username: newUsername,
          salt,
          passwordHash: hash,
          sessionSecret: crypto.randomBytes(32).toString('hex'),
          updatedAt: new Date().toISOString(),
        };
        writeJsonAtomic(AUTH_FILE, authConfig);
        const token = createSessionToken(newUsername);
        return sendJson(
          res,
          200,
          { ok: true, username: newUsername },
          {
            'Set-Cookie': `${COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`,
          }
        );
      }

      if (req.method === 'GET' && pathname === '/api/admin/media') {
        return sendJson(res, 200, { files: listMediaFiles() });
      }

      if (req.method === 'POST' && pathname === '/api/admin/upload') {
        const body = await readJsonBody(req, MAX_UPLOAD_BYTES * 1.45);
        const dataUrl = String(body.dataUrl || '');
        const rawName = String(body.filename || 'image');
        const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
        if (!match) {
          return sendJson(res, 400, { error: 'Invalid image format. Please upload PNG, JPG, WEBP, GIF, or SVG.' });
        }

        const mime = match[1].toLowerCase();
        const ext = IMAGE_EXT_BY_MIME[mime];
        if (!ext) {
          return sendJson(res, 400, { error: `Unsupported image type: ${mime}` });
        }

        const buffer = Buffer.from(match[2], 'base64');
        if (buffer.length > MAX_UPLOAD_BYTES) {
          return sendJson(res, 400, { error: 'Image exceeds 8 MB limit.' });
        }

        const baseName = path
          .basename(rawName, path.extname(rawName))
          .toLowerCase()
          .replace(/[^a-z0-9-_]+/g, '-')
          .replace(/^-+|-+$/g, '')
          .slice(0, 48) || 'media';
        const finalName = `${baseName}-${Date.now()}${ext}`;
        const destPath = path.join(UPLOADS_DIR, finalName);
        fs.writeFileSync(destPath, buffer);
        return sendJson(res, 201, {
          ok: true,
          url: `uploads/${finalName}`,
          name: finalName,
          size: buffer.length,
        });
      }

      if (req.method === 'DELETE' && pathname === '/api/admin/media') {
        const fileUrl = reqUrl.searchParams.get('url') || '';
        if (!fileUrl.startsWith('uploads/')) {
          return sendJson(res, 400, { error: 'Only uploaded media files can be deleted.' });
        }
        const safeName = path.basename(fileUrl);
        const target = path.join(UPLOADS_DIR, safeName);
        if (fs.existsSync(target)) {
          fs.unlinkSync(target);
        }
        return sendJson(res, 200, { ok: true });
      }

      if (req.method === 'GET' && pathname === '/api/admin/submissions') {
        return sendJson(res, 200, { submissions: readJson(SUBMISSIONS_FILE, []) });
      }

      if (req.method === 'PATCH' && pathname.startsWith('/api/admin/submissions/')) {
        const id = pathname.split('/').pop();
        const body = await readJsonBody(req, 8 * 1024);
        const status = String(body.status || 'New');
        const list = readJson(SUBMISSIONS_FILE, []);
        const found = list.find((s) => s.id === id);
        if (!found) return sendJson(res, 404, { error: 'Submission not found.' });
        found.status = status;
        writeJsonAtomic(SUBMISSIONS_FILE, list);
        return sendJson(res, 200, { ok: true });
      }

      if (req.method === 'DELETE' && pathname.startsWith('/api/admin/submissions/')) {
        const id = pathname.split('/').pop();
        const list = readJson(SUBMISSIONS_FILE, []).filter((s) => s.id !== id);
        writeJsonAtomic(SUBMISSIONS_FILE, list);
        return sendJson(res, 200, { ok: true });
      }

      return sendJson(res, 404, { error: 'Admin API endpoint not found.' });
    }

    // ------------------------------------------------------------------
    // Clean Page Routes & Static Assets
    // ------------------------------------------------------------------
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Method Not Allowed');
      return;
    }

    if (pathname === '/' || pathname === '/index.html') {
      return serveStaticFile(res, path.join(BASE_DIR, 'index.html'));
    }

    if (pathname === '/admin' || pathname === '/admin/') {
      return serveStaticFile(res, path.join(BASE_DIR, 'admin.html'));
    }

    if (pathname.startsWith('/page/') || pathname === '/page.html') {
      return serveStaticFile(res, path.join(BASE_DIR, 'page.html'));
    }

    const relativePath = pathname.replace(/^\/+/, '');
    const resolved = path.resolve(BASE_DIR, relativePath);
    if (!resolved.startsWith(BASE_DIR + path.sep)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return;
    }

    const baseName = path.basename(resolved);
    if (BLOCKED_STATIC_FILES.has(baseName)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return;
    }

    if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
      return serveStaticFile(res, resolved);
    }

    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
  } catch (err) {
    if (err.message === 'PAYLOAD_TOO_LARGE') {
      return sendJson(res, 413, { error: 'Payload too large.' });
    }
    console.error('[Server Error]', err);
    return sendJson(res, 500, { error: 'Internal server error.' });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Quantum Snipper CMS running at http://${HOST}:${PORT}`);
  console.log(`Admin Panel available at http://${HOST}:${PORT}/admin`);
});

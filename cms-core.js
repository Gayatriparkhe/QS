/**
 * QUANTUM SNIPPER — Shared CMS HTTP Handler (Local Node.js & Vercel Serverless)
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const store = require('./cms-store');

const COOKIE_NAME = 'qs_admin_session';
const SESSION_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours
const MAX_UPLOAD_BYTES = process.env.VERCEL ? 3 * 1024 * 1024 : 8 * 1024 * 1024;
const loginAttempts = new Map();
const MAX_LOGIN_ATTEMPTS = 5;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;

const BLOCKED_STATIC_FILES = new Set([
  'server.js',
  'cms-core.js',
  'cms-store.js',
  'cms-auth.json',
  'submissions.json',
  'package.json',
  'package-lock.json',
  'vercel.json',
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

function createSessionToken(username, sessionSecret) {
  const payload = Buffer.from(
    JSON.stringify({
      u: username,
      exp: Date.now() + SESSION_TTL_MS,
    })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', sessionSecret)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifySessionToken(token, authConfig) {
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

function buildCookieHeader(req, token, maxAgeSeconds) {
  const isHttps =
    req.headers['x-forwarded-proto'] === 'https' ||
    Boolean(req.socket && req.socket.encrypted);
  const parts = [
    `${COOKIE_NAME}=${encodeURIComponent(token)}`,
    'HttpOnly',
    'SameSite=Lax',
    'Path=/',
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (isHttps) parts.push('Secure');
  return parts.join('; ');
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

function readRequestBody(req, maxBytes = 10 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
      resolve(JSON.stringify(req.body));
      return;
    }
    if (typeof req.body === 'string') {
      resolve(req.body);
      return;
    }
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
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    return req.body;
  }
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

async function handleRequest(req, res) {
  try {
    const reqUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathname = decodeURIComponent(reqUrl.pathname);

    // ------------------------------------------------------------------
    // Public API Routes
    // ------------------------------------------------------------------
    if (req.method === 'GET' && pathname === '/api/content') {
      const data = await store.getContent();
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

      const list = await store.getSubmissions();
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
      await store.saveSubmissions(list.slice(0, 500));
      return sendJson(res, 201, { ok: true, id: entry.id });
    }

    // ------------------------------------------------------------------
    // Serve Uploaded Media (/uploads/<filename>)
    // ------------------------------------------------------------------
    if (req.method === 'GET' && pathname.startsWith('/uploads/')) {
      const safeName = path.basename(pathname);
      const media = await store.getUploadedMedia(safeName);
      if (!media) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Image Not Found');
        return;
      }
      const ext = path.extname(safeName).toLowerCase();
      const mime = media.mime || MIME_TYPES[ext] || 'application/octet-stream';
      res.writeHead(200, {
        'Content-Type': mime,
        'Cache-Control': 'public, max-age=300',
      });
      res.end(media.buffer);
      return;
    }

    // ------------------------------------------------------------------
    // Admin Auth Routes
    // ------------------------------------------------------------------
    if (req.method === 'POST' && pathname === '/api/admin/login') {
      const clientIp =
        String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() ||
        req.socket?.remoteAddress ||
        'unknown';
      const now = Date.now();
      const rec = loginAttempts.get(clientIp);
      if (rec && now < rec.resetAt && rec.count >= MAX_LOGIN_ATTEMPTS) {
        const minsLeft = Math.ceil((rec.resetAt - now) / 60000);
        return sendJson(res, 429, { error: `Too many failed attempts. Try again in ${minsLeft} minute(s).` });
      }

      const body = await readJsonBody(req, 16 * 1024);
      const username = String(body.username || '').trim();
      const password = String(body.password || '');
      const authConfig = await store.getAuthConfig();

      if (
        username !== authConfig.username ||
        !store.verifyPassword(password, authConfig.salt, authConfig.passwordHash)
      ) {
        const nextCount = !rec || now >= rec.resetAt ? 1 : rec.count + 1;
        loginAttempts.set(clientIp, {
          count: nextCount,
          resetAt: !rec || now >= rec.resetAt ? now + LOGIN_WINDOW_MS : rec.resetAt,
        });
        return sendJson(res, 401, { error: 'Invalid Admin ID or password.' });
      }

      loginAttempts.delete(clientIp);
      const token = createSessionToken(username, authConfig.sessionSecret);
      return sendJson(
        res,
        200,
        { ok: true, username, storageMode: store.getStorageMode() },
        {
          'Set-Cookie': buildCookieHeader(req, token, Math.floor(SESSION_TTL_MS / 1000)),
        }
      );
    }

    if (req.method === 'POST' && pathname === '/api/admin/logout') {
      return sendJson(
        res,
        200,
        { ok: true },
        {
          'Set-Cookie': buildCookieHeader(req, '', 0),
        }
      );
    }

    if (req.method === 'GET' && pathname === '/api/admin/me') {
      const authConfig = await store.getAuthConfig();
      const cookies = parseCookies(req);
      const user = verifySessionToken(cookies[COOKIE_NAME], authConfig);
      if (!user) return sendJson(res, 401, { authenticated: false });
      return sendJson(res, 200, {
        authenticated: true,
        username: user.u,
        storageMode: store.getStorageMode(),
      });
    }

    // ------------------------------------------------------------------
    // Protected Admin CMS Routes
    // ------------------------------------------------------------------
    if (pathname.startsWith('/api/admin/')) {
      const authConfig = await store.getAuthConfig();
      const cookies = parseCookies(req);
      const user = verifySessionToken(cookies[COOKIE_NAME], authConfig);
      if (!user) {
        return sendJson(res, 401, { error: 'Authentication required.' });
      }

      if (req.method === 'GET' && pathname === '/api/admin/content') {
        return sendJson(res, 200, await store.getContent());
      }

      if (req.method === 'PUT' && pathname === '/api/admin/content') {
        const nextData = await readJsonBody(req, 4 * 1024 * 1024);
        if (!nextData || typeof nextData !== 'object' || !nextData.settings || !nextData.hero) {
          return sendJson(res, 400, { error: 'Invalid CMS payload.' });
        }
        await store.saveContent(nextData);
        return sendJson(res, 200, {
          ok: true,
          savedAt: new Date().toISOString(),
          storageMode: store.getStorageMode(),
        });
      }

      if (req.method === 'POST' && pathname === '/api/admin/password') {
        const body = await readJsonBody(req, 16 * 1024);
        const currentPassword = String(body.currentPassword || '');
        const newUsername = String(body.newUsername || authConfig.username).trim();
        const newPassword = String(body.newPassword || '');

        if (!store.verifyPassword(currentPassword, authConfig.salt, authConfig.passwordHash)) {
          return sendJson(res, 400, { error: 'Current password is incorrect.' });
        }
        if (newPassword.length < 6) {
          return sendJson(res, 400, { error: 'New password must be at least 6 characters.' });
        }
        if (!newUsername) {
          return sendJson(res, 400, { error: 'Username cannot be empty.' });
        }

        const { salt, hash } = store.hashPassword(newPassword);
        const updatedAuth = {
          username: newUsername,
          salt,
          passwordHash: hash,
          sessionSecret: process.env.ADMIN_SESSION_SECRET || crypto.randomBytes(32).toString('hex'),
          updatedAt: new Date().toISOString(),
        };
        await store.saveAuthConfig(updatedAuth);
        const token = createSessionToken(newUsername, updatedAuth.sessionSecret);
        return sendJson(
          res,
          200,
          { ok: true, username: newUsername },
          {
            'Set-Cookie': buildCookieHeader(req, token, Math.floor(SESSION_TTL_MS / 1000)),
          }
        );
      }

      if (req.method === 'GET' && pathname === '/api/admin/media') {
        return sendJson(res, 200, { files: await store.listMediaFiles() });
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
          const mb = Math.round(MAX_UPLOAD_BYTES / (1024 * 1024));
          return sendJson(res, 400, { error: `Image exceeds ${mb} MB limit.` });
        }

        const baseName =
          path
            .basename(rawName, path.extname(rawName))
            .toLowerCase()
            .replace(/[^a-z0-9-_]+/g, '-')
            .replace(/^-+|-+$/g, '')
            .slice(0, 48) || 'media';
        const finalName = `${baseName}-${Date.now()}${ext}`;
        await store.saveUploadedMedia(finalName, mime, buffer);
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
        await store.deleteUploadedMedia(path.basename(fileUrl));
        return sendJson(res, 200, { ok: true });
      }

      if (req.method === 'GET' && pathname === '/api/admin/submissions') {
        return sendJson(res, 200, { submissions: await store.getSubmissions() });
      }

      if (req.method === 'PATCH' && pathname.startsWith('/api/admin/submissions/')) {
        const id = pathname.split('/').pop();
        const body = await readJsonBody(req, 8 * 1024);
        const status = String(body.status || 'New');
        const list = await store.getSubmissions();
        const found = list.find((s) => s.id === id);
        if (!found) return sendJson(res, 404, { error: 'Submission not found.' });
        found.status = status;
        await store.saveSubmissions(list);
        return sendJson(res, 200, { ok: true });
      }

      if (req.method === 'DELETE' && pathname.startsWith('/api/admin/submissions/')) {
        const id = pathname.split('/').pop();
        const list = (await store.getSubmissions()).filter((s) => s.id !== id);
        await store.saveSubmissions(list);
        return sendJson(res, 200, { ok: true });
      }

      return sendJson(res, 404, { error: 'Admin API endpoint not found.' });
    }

    // ------------------------------------------------------------------
    // Clean Page Routes & Static Assets (Local Server)
    // ------------------------------------------------------------------
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Method Not Allowed');
      return;
    }

    if (pathname === '/' || pathname === '/index.html') {
      return serveStaticFile(res, path.join(store.ROOT_DIR, 'index.html'));
    }

    if (pathname === '/admin' || pathname === '/admin/') {
      return serveStaticFile(res, path.join(store.ROOT_DIR, 'admin.html'));
    }

    if (pathname.startsWith('/page/') || pathname === '/page.html') {
      return serveStaticFile(res, path.join(store.ROOT_DIR, 'page.html'));
    }

    const relativePath = pathname.replace(/^\/+/, '');
    const resolved = path.resolve(store.ROOT_DIR, relativePath);
    if (!resolved.startsWith(store.ROOT_DIR + path.sep)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return;
    }

    if (BLOCKED_STATIC_FILES.has(path.basename(resolved))) {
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
    return sendJson(res, 500, { error: err.message || 'Internal server error.' });
  }
}

module.exports = { handleRequest };

/**
 * QUANTUM SNIPPER — Unified CMS Storage Layer
 * Supports:
 *   1. Upstash / Vercel KV Redis (when KV_REST_API_URL or UPSTASH_REDIS_REST_URL is set)
 *   2. Local Filesystem (when running locally via `node server.js`)
 *   3. Vercel `/tmp` fallback (ephemeral fallback if deployed on Vercel before adding Redis)
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT_DIR = __dirname;
const SEED_DATA_FILE = path.join(ROOT_DIR, 'cms-data.json');
const IS_VERCEL = Boolean(process.env.VERCEL);

const REDIS_URL = (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '').replace(/\/+$/, '');
const REDIS_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
const HAS_REDIS = Boolean(REDIS_URL && REDIS_TOKEN);

const DATA_DIR = IS_VERCEL ? path.join('/tmp', 'qs-cms') : ROOT_DIR;
const DATA_FILE = path.join(DATA_DIR, 'cms-data.json');
const AUTH_FILE = path.join(DATA_DIR, 'cms-auth.json');
const SUBMISSIONS_FILE = path.join(DATA_DIR, 'submissions.json');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');

const BUILTIN_IMAGES = [
  'hero-forex-gold.jpg',
  'logo.svg',
  'vps-infrastructure.svg',
  'gold-ea-emblem.svg',
];

function getStorageMode() {
  if (HAS_REDIS) return 'redis';
  if (IS_VERCEL) return 'ephemeral';
  return 'local';
}

function ensureLocalDirs(needUploads = false) {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (needUploads && !fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  if (IS_VERCEL && !fs.existsSync(DATA_FILE) && fs.existsSync(SEED_DATA_FILE)) {
    fs.copyFileSync(SEED_DATA_FILE, DATA_FILE);
  }
}

function writeJsonAtomic(filePath, data) {
  ensureLocalDirs();
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

function readJsonLocal(filePath, fallback) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

function readSeedData() {
  return readJsonLocal(SEED_DATA_FILE, {});
}

// --------------------------------------------------------------------------
// Upstash / Vercel KV REST helpers (zero npm dependencies)
// --------------------------------------------------------------------------
async function redisCommand(args) {
  const res = await fetch(REDIS_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${REDIS_TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(args),
  });
  const json = await res.json();
  if (!res.ok || json.error) {
    throw new Error(json.error || `Redis error (${res.status})`);
  }
  return json.result;
}

async function redisGetJson(key, fallback) {
  const raw = await redisCommand(['GET', key]);
  if (!raw) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

async function redisSetJson(key, value) {
  await redisCommand(['SET', key, JSON.stringify(value)]);
}

// --------------------------------------------------------------------------
// Password & Auth Config
// --------------------------------------------------------------------------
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

function buildInitialAuth() {
  const username = process.env.ADMIN_USER || 'admin';
  const password = process.env.ADMIN_PASSWORD || 'QuantumAdmin2026!';
  // On Vercel serverless, multiple containers may cold-start without shared /tmp.
  // Deterministic salt & sessionSecret ensure all containers verify the same cookie
  // even before Upstash Redis is connected.
  const seedKey = process.env.ADMIN_SESSION_SECRET || `${process.env.VERCEL_PROJECT_ID || 'quantum-snipper-cms'}:v1`;
  const deterministicSalt = IS_VERCEL
    ? crypto.createHmac('sha256', seedKey).update(`salt:${username}`).digest('hex').slice(0, 32)
    : undefined;
  const { salt, hash } = hashPassword(password, deterministicSalt);
  const fallbackSecret = IS_VERCEL
    ? crypto.createHmac('sha256', seedKey).update(`session:${username}:${hash}`).digest('hex')
    : crypto.randomBytes(32).toString('hex');

  return {
    username,
    salt,
    passwordHash: hash,
    sessionSecret: process.env.ADMIN_SESSION_SECRET || fallbackSecret,
    updatedAt: new Date().toISOString(),
  };
}

async function getAuthConfig() {
  if (HAS_REDIS) {
    let cfg = await redisGetJson('qs:cms_auth', null);
    if (!cfg) {
      cfg = buildInitialAuth();
      await redisSetJson('qs:cms_auth', cfg);
    }
    if (process.env.ADMIN_SESSION_SECRET) {
      cfg.sessionSecret = process.env.ADMIN_SESSION_SECRET;
    }
    return cfg;
  }

  ensureLocalDirs();
  if (!fs.existsSync(AUTH_FILE)) {
    const cfg = buildInitialAuth();
    writeJsonAtomic(AUTH_FILE, cfg);
    return cfg;
  }
  const cfg = readJsonLocal(AUTH_FILE, null) || buildInitialAuth();
  if (process.env.ADMIN_SESSION_SECRET) {
    cfg.sessionSecret = process.env.ADMIN_SESSION_SECRET;
  }
  return cfg;
}

async function saveAuthConfig(cfg) {
  if (HAS_REDIS) {
    await redisSetJson('qs:cms_auth', cfg);
    return;
  }
  writeJsonAtomic(AUTH_FILE, cfg);
}

// --------------------------------------------------------------------------
// CMS Content
// --------------------------------------------------------------------------
async function getContent() {
  if (HAS_REDIS) {
    const stored = await redisGetJson('qs:cms_data', null);
    if (stored) return stored;
    const seed = readSeedData();
    await redisSetJson('qs:cms_data', seed);
    return seed;
  }
  ensureLocalDirs();
  return readJsonLocal(DATA_FILE, readSeedData());
}

async function saveContent(nextData) {
  if (HAS_REDIS) {
    await redisSetJson('qs:cms_data', nextData);
    return;
  }
  writeJsonAtomic(DATA_FILE, nextData);
}

// --------------------------------------------------------------------------
// Submissions / Inquiries
// --------------------------------------------------------------------------
async function getSubmissions() {
  if (HAS_REDIS) {
    return (await redisGetJson('qs:submissions', [])) || [];
  }
  ensureLocalDirs();
  if (!fs.existsSync(SUBMISSIONS_FILE)) {
    writeJsonAtomic(SUBMISSIONS_FILE, []);
  }
  return readJsonLocal(SUBMISSIONS_FILE, []);
}

async function saveSubmissions(list) {
  if (HAS_REDIS) {
    await redisSetJson('qs:submissions', list);
    return;
  }
  writeJsonAtomic(SUBMISSIONS_FILE, list);
}

// --------------------------------------------------------------------------
// Media Files & Uploads
// --------------------------------------------------------------------------
async function listMediaFiles() {
  const items = [];

  BUILTIN_IMAGES.forEach((name) => {
    const p = path.join(ROOT_DIR, name);
    if (fs.existsSync(p)) {
      const stat = fs.statSync(p);
      items.push({
        name,
        url: name,
        location: 'built-in',
        size: stat.size,
        deletable: false,
      });
    }
  });

  if (HAS_REDIS) {
    const index = (await redisGetJson('qs:media_index', [])) || [];
    index.forEach((entry) => {
      items.unshift({
        name: entry.name,
        url: `uploads/${entry.name}`,
        location: 'uploads',
        size: entry.size || 0,
        deletable: true,
      });
    });
    return items;
  }

  ensureLocalDirs();
  if (fs.existsSync(UPLOADS_DIR)) {
    const uploaded = fs.readdirSync(UPLOADS_DIR);
    const dynamic = [];
    uploaded.forEach((name) => {
      const ext = path.extname(name).toLowerCase();
      if (['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg'].includes(ext)) {
        const stat = fs.statSync(path.join(UPLOADS_DIR, name));
        if (stat.isFile()) {
          dynamic.push({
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
    dynamic.sort((a, b) => (b.mtime || 0) - (a.mtime || 0));
    return [...dynamic, ...items];
  }

  return items;
}

async function saveUploadedMedia(finalName, mime, buffer) {
  if (HAS_REDIS) {
    await redisSetJson(`qs:media:${finalName}`, {
      mime,
      base64: buffer.toString('base64'),
    });
    const index = ((await redisGetJson('qs:media_index', [])) || []).filter(
      (i) => i.name !== finalName
    );
    index.unshift({ name: finalName, mime, size: buffer.length, createdAt: Date.now() });
    await redisSetJson('qs:media_index', index.slice(0, 150));
    return;
  }

  ensureLocalDirs(true);
  fs.writeFileSync(path.join(UPLOADS_DIR, finalName), buffer);
}

async function getUploadedMedia(safeName) {
  if (HAS_REDIS) {
    const item = await redisGetJson(`qs:media:${safeName}`, null);
    if (!item || !item.base64) return null;
    return { mime: item.mime || 'application/octet-stream', buffer: Buffer.from(item.base64, 'base64') };
  }
  const target = path.join(UPLOADS_DIR, safeName);
  if (!fs.existsSync(target) || !fs.statSync(target).isFile()) return null;
  return { mime: null, buffer: fs.readFileSync(target) };
}

async function deleteUploadedMedia(safeName) {
  if (HAS_REDIS) {
    await redisCommand(['DEL', `qs:media:${safeName}`]);
    const index = ((await redisGetJson('qs:media_index', [])) || []).filter(
      (i) => i.name !== safeName
    );
    await redisSetJson('qs:media_index', index);
    return;
  }
  const target = path.join(UPLOADS_DIR, safeName);
  if (fs.existsSync(target)) {
    fs.unlinkSync(target);
  }
}

module.exports = {
  ROOT_DIR,
  getStorageMode,
  hashPassword,
  verifyPassword,
  getAuthConfig,
  saveAuthConfig,
  getContent,
  saveContent,
  getSubmissions,
  saveSubmissions,
  listMediaFiles,
  saveUploadedMedia,
  getUploadedMedia,
  deleteUploadedMedia,
};

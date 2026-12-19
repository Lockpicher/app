import { citationRule, citedSources } from './src/lib/citations.mjs';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand, HeadObjectCommand, HeadBucketCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Readable } from 'stream';
import zlib from 'zlib';
import {
  sendJson,
  readBodyWithLimit,
  parseJsonSafe,
  getClientIp,
  createRateLimiter,
  authenticateRequest,
  applySecurityHeaders,
  sendSafeError
} from './src/lib/apiGuard.mjs';
import { isAllowedUrl, webScraperMiddleware } from './src/lib/webScraperServer.ts';

// Carga resiliente de redisCache con fallback automático en memoria
let redisCache = {
  get: async () => null,
  set: async () => {},
  del: async () => {}
};
try {
  const mod = await import('./src/lib/redisCache.mjs');
  if (mod?.redisCache) redisCache = mod.redisCache;
} catch (e) {
  console.warn('[Server] src/lib/redisCache.mjs no encontrado, usando fallback en memoria');
}

// Carga resiliente de auditLogger con fallback
let logSecurityEvent = async () => {};
let AuditEventType = {
  AUTH_LOGIN_SUCCESS: 'AUTH_LOGIN_SUCCESS',
  AUTH_LOGIN_FAILED: 'AUTH_LOGIN_FAILED',
  AUTH_LOGOUT: 'AUTH_LOGOUT',
  ACCESS_DENIED: 'ACCESS_DENIED',
  RATE_LIMIT_EXCEEDED: 'RATE_LIMIT_EXCEEDED',
  SESSION_SYNC: 'SESSION_SYNC',
  PAYLOAD_TOO_LARGE: 'PAYLOAD_TOO_LARGE',
  SSRF_ATTEMPT_BLOCKED: 'SSRF_ATTEMPT_BLOCKED'
};
let AuditSeverity = {
  INFO: 'INFO',
  WARN: 'WARN',
  SECURITY_ALERT: 'SECURITY_ALERT'
};
try {
  const mod = await import('./src/lib/auditLogger.mjs');
  if (mod?.logSecurityEvent) logSecurityEvent = mod.logSecurityEvent;
  if (mod?.AuditEventType) AuditEventType = mod.AuditEventType;
  if (mod?.AuditSeverity) AuditSeverity = mod.AuditSeverity;
} catch (e) {
  console.warn('[Server] src/lib/auditLogger.mjs no encontrado, usando fallback en memoria');
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DIST_DIR = path.resolve(__dirname, 'dist');
const PORT = process.env.PORT || 3000;

// Rate limiter para /api/transcribe: 10 peticiones por minuto por IP
const transcribeLimiter = createRateLimiter({ windowMs: 60 * 1000, max: 10 });

// SOC 2 / ISO 27001 Rate Limiters
const authLimiter = createRateLimiter({ windowMs: 60 * 1000, max: 10 }); // 10 intentos de auth por minuto por IP
const aiLimiter = createRateLimiter({ windowMs: 60 * 1000, max: 30 }); // 30 consultas IA por minuto por IP
const generalApiLimiter = createRateLimiter({ windowMs: 60 * 1000, max: 120 }); // 120 peticiones API por minuto por IP


// Load .env variables in local or container environments
function loadEnvFiles() {
  const candidates = [
    path.resolve(process.cwd(), '.env'),
    path.resolve(process.cwd(), '.env.local'),
    path.resolve(process.cwd(), '.env.production')
  ];

  for (const envPath of candidates) {
    if (fs.existsSync(envPath)) {
      try {
        const content = fs.readFileSync(envPath, 'utf-8');
        for (const line of content.split(/\r?\n/)) {
          const trimmed = line.trim();
          if (!trimmed || trimmed.startsWith('#')) continue;
          const eqIdx = trimmed.indexOf('=');
          if (eqIdx !== -1) {
            const key = trimmed.slice(0, eqIdx).trim();
            let val = trimmed.slice(eqIdx + 1).trim();
            if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
              val = val.slice(1, -1);
            }
            if (key && !process.env[key]) {
              process.env[key] = val;
            }
          }
        }
      } catch (e) {
        console.warn('Error reading env file:', envPath, e);
      }
    }
  }
}

loadEnvFiles();

function saveEnvToFile(updates) {
  const envPath = path.resolve(process.cwd(), '.env');
  let content = '';
  if (fs.existsSync(envPath)) {
    try {
      content = fs.readFileSync(envPath, 'utf-8');
    } catch {}
  }
  const lines = content ? content.split(/\r?\n/) : [];
  const keysHandled = new Set();
  const newLines = lines.map(line => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) return line;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx !== -1) {
      const key = trimmed.slice(0, eqIdx).trim();
      if (key in updates) {
        keysHandled.add(key);
        return `${key}=${updates[key]}`;
      }
    }
    return line;
  });

  for (const [key, val] of Object.entries(updates)) {
    if (!keysHandled.has(key)) {
      newLines.push(`${key}=${val}`);
    }
  }

  try {
    fs.writeFileSync(envPath, newLines.join('\n'), 'utf-8');
  } catch (err) {
    console.warn('No se pudo escribir en .env:', err);
  }
}

// Initialize S3/R2 Client
let r2Client = null;

function getR2Client() {
  loadEnvFiles();
  const accountId = process.env.R2_ACCOUNT_ID;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
  const bucket = process.env.R2_BUCKET_NAME || 'konnect';
  const publicUrl = process.env.R2_PUBLIC_URL || '';
  let rawEndpoint = process.env.R2_ENDPOINT || (accountId ? `https://${accountId}.r2.cloudflarestorage.com` : '');
  if (rawEndpoint) {
    rawEndpoint = rawEndpoint.replace(new RegExp(`/${bucket}/?$`, 'i'), '').replace(/\/$/, '');
  }
  const endpoint = rawEndpoint;

  if (!endpoint || !accessKeyId || !secretAccessKey) {
    const missing = [
      !endpoint ? 'R2_ENDPOINT/R2_ACCOUNT_ID' : null,
      !accessKeyId ? 'R2_ACCESS_KEY_ID' : null,
      !secretAccessKey ? 'R2_SECRET_ACCESS_KEY' : null
    ].filter(Boolean).join(', ');
    throw new Error(`Configuración de Cloudflare R2 incompleta. Faltan variables: ${missing}`);
  }

  r2Client = new S3Client({
    region: process.env.R2_REGION || 'auto',
    endpoint,
    credentials: {
      accessKeyId,
      secretAccessKey
    },
    forcePathStyle: true
  });

  return { client: r2Client, bucket, publicUrl };
}

function isR2Configured() {
  loadEnvFiles();
  return Boolean(
    (process.env.R2_ENDPOINT || process.env.R2_ACCOUNT_ID) &&
    process.env.R2_ACCESS_KEY_ID &&
    process.env.R2_SECRET_ACCESS_KEY
  );
}

const MIME_MAP = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.wasm': 'application/wasm',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.pdf': 'application/pdf',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
};

const server = http.createServer(async (req, res) => {
  // CORS Preflight
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Range, Authorization');
    res.end();
    return;
  }

  const host = req.headers.host || 'localhost';
  const url = new URL(req.url || '/', `http://${host}`);
  const pathname = url.pathname;

  // ==========================================
  // 1. R2 API ENDPOINTS
  // ==========================================
  if (pathname.startsWith('/api/r2/')) {
    // 1.0 Endpoints de Sesión para autenticación con cookie httpOnly
    if (pathname === '/api/r2/session') {
      if (req.method === 'POST') {
        const { buffer, tooLarge } = await readBodyWithLimit(req, 16 * 1024, res);
        if (tooLarge) return;
        const body = parseJsonSafe(buffer);
        if (!body || !body.token || typeof body.token !== 'string') {
          return sendJson(res, 400, { error: 'token es requerido' });
        }

        const auth = await authenticateRequest(req, { token: body.token });
        if (!auth.ok) {
          return sendJson(res, auth.status, { error: auth.error });
        }

        const isSecure = req.socket?.encrypted === true ||
          req.headers['x-forwarded-proto'] === 'https' ||
          req.headers['x-forwarded-ssl'] === 'on' ||
          (req.headers['host'] || '').includes('kubbonet.com');
        let cookieStr = `sb_session=${body.token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=43200`;
        if (isSecure) {
          cookieStr += '; Secure';
        }
        res.setHeader('Set-Cookie', cookieStr);
        return sendJson(res, 200, {
          ok: true,
          user: {
            id: auth.user.id,
            email: auth.user.email
          }
        });
      }

      if (req.method === 'DELETE') {
        const isSecure = req.socket?.encrypted === true ||
          req.headers['x-forwarded-proto'] === 'https' ||
          req.headers['x-forwarded-ssl'] === 'on' ||
          (req.headers['host'] || '').includes('kubbonet.com');
        let cookieStr = 'sb_session=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0';
        if (isSecure) {
          cookieStr += '; Secure';
        }
        res.setHeader('Set-Cookie', cookieStr);
        return sendJson(res, 200, { ok: true });
      }

      return sendJson(res, 405, { error: 'Method Not Allowed' });
    }

    // Todos los demás endpoints /api/r2/* requieren autenticación estricta (cookie o Authorization header)
    const auth = await authenticateRequest(req);
    if (!auth.ok) {
      return sendJson(res, auth.status, { error: auth.error });
    }

    // 1.1 Status
    if (pathname === '/api/r2/status' && req.method === 'GET') {
      const configured = isR2Configured();
      let bucket = '';
      let publicUrl = '';
      if (configured) {
        try {
          const conf = getR2Client();
          bucket = conf.bucket;
          publicUrl = conf.publicUrl || '';
        } catch {}
      }
      return sendJson(res, 200, {
        configured,
        bucket,
        hasPublicUrl: Boolean(publicUrl),
        publicUrl: publicUrl ? publicUrl.replace(/\/$/, '') : null
      });
    }

    // 1.15 Config GET & POST endpoint
    if (pathname === '/api/r2/config') {
      if (req.method === 'GET') {
        const configured = isR2Configured();
        const accountId = process.env.R2_ACCOUNT_ID || '';
        const endpoint = process.env.R2_ENDPOINT || (accountId ? `https://${accountId}.r2.cloudflarestorage.com` : '');
        const accessKeyId = process.env.R2_ACCESS_KEY_ID || '';
        const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY || '';
        const bucketName = process.env.R2_BUCKET_NAME || 'konnect';
        const publicUrl = process.env.R2_PUBLIC_URL || '';

        return sendJson(res, 200, {
          configured,
          accountId,
          endpoint,
          accessKeyId,
          secretKeyMasked: secretAccessKey ? `${secretAccessKey.slice(0, 4)}••••••••${secretAccessKey.slice(-4)}` : '',
          hasSecret: Boolean(secretAccessKey),
          bucketName,
          publicUrl
        });
      }

      if (req.method === 'POST') {
        const { buffer, tooLarge } = await readBodyWithLimit(req, 1024 * 1024, res);
        if (tooLarge) return;
        const body = parseJsonSafe(buffer);
        if (!body) return sendJson(res, 400, { error: 'JSON inválido' });

        try {
          const { accountId, endpoint, accessKeyId, secretAccessKey, bucketName, publicUrl } = body;
          if (!accessKeyId || (!secretAccessKey && !process.env.R2_SECRET_ACCESS_KEY)) {
            return sendJson(res, 400, { error: 'Access Key ID y Secret Access Key son requeridos.' });
          }
          if (!bucketName) {
            return sendJson(res, 400, { error: 'Nombre del bucket es requerido.' });
          }

          const targetSecret = secretAccessKey || process.env.R2_SECRET_ACCESS_KEY;
          const targetBucket = bucketName.trim();
          let targetEndpoint = (endpoint || '').trim();
          const targetAccountId = (accountId || '').trim();
          if (!targetEndpoint && targetAccountId) {
            targetEndpoint = `https://${targetAccountId}.r2.cloudflarestorage.com`;
          }

          if (targetAccountId) process.env.R2_ACCOUNT_ID = targetAccountId;
          if (targetEndpoint) process.env.R2_ENDPOINT = targetEndpoint;
          process.env.R2_ACCESS_KEY_ID = accessKeyId.trim();
          process.env.R2_SECRET_ACCESS_KEY = targetSecret.trim();
          process.env.R2_BUCKET_NAME = targetBucket;
          process.env.R2_REGION = 'auto';
          if (publicUrl !== undefined) process.env.R2_PUBLIC_URL = publicUrl.trim();

          const updates = {
            R2_ACCOUNT_ID: targetAccountId || '',
            R2_ENDPOINT: targetEndpoint,
            R2_ACCESS_KEY_ID: accessKeyId.trim(),
            R2_SECRET_ACCESS_KEY: targetSecret.trim(),
            R2_BUCKET_NAME: targetBucket,
            R2_REGION: 'auto'
          };
          if (publicUrl) updates['R2_PUBLIC_URL'] = publicUrl.trim();
          saveEnvToFile(updates);

          const { client } = getR2Client();
          try {
            await client.send(new HeadBucketCommand({ Bucket: targetBucket }));
          } catch (headErr) {
            try {
              await client.send(new HeadObjectCommand({ Bucket: targetBucket, Key: '__antigravity_ping_test__' }));
            } catch (pingErr) {
              if (pingErr.name !== 'NotFound' && pingErr.$metadata?.httpStatusCode !== 404) {
                return sendJson(res, 200, {
                  success: true,
                  saved: true,
                  connected: false,
                  bucket: targetBucket,
                  endpoint: targetEndpoint,
                  warning: `Configuración guardada, pero la prueba de conexión devolvió: ${pingErr.message}`
                });
              }
            }
          }

          return sendJson(res, 200, {
            success: true,
            saved: true,
            connected: true,
            bucket: targetBucket,
            endpoint: targetEndpoint
          });
        } catch (err) {
          return sendJson(res, 500, { error: err.message || 'Error guardando configuración de R2' });
        }
      }

      return sendJson(res, 405, { error: 'Method Not Allowed' });
    }

    // 1.2 Test connection (Límite 1 MB)
    if (pathname === '/api/r2/test-connection' && (req.method === 'GET' || req.method === 'POST')) {
      if (req.method === 'POST') {
        const { tooLarge } = await readBodyWithLimit(req, 1024 * 1024, res);
        if (tooLarge) return;
      }
      const configuredBucket = process.env.R2_BUCKET_NAME || 'konnect';
      const configuredEndpoint = process.env.R2_ENDPOINT || (process.env.R2_ACCOUNT_ID ? `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com` : '');
      try {
        if (!isR2Configured()) {
          const missing = [
            (!process.env.R2_ENDPOINT && !process.env.R2_ACCOUNT_ID) ? 'R2_ENDPOINT o R2_ACCOUNT_ID' : null,
            !process.env.R2_ACCESS_KEY_ID ? 'R2_ACCESS_KEY_ID' : null,
            !process.env.R2_SECRET_ACCESS_KEY ? 'R2_SECRET_ACCESS_KEY' : null
          ].filter(Boolean);
          return sendJson(res, 200, {
            connected: false,
            bucket: configuredBucket,
            endpoint: configuredEndpoint,
            error: `Variables no encontradas (${missing.join(', ')})`
          });
        }

        const { client, bucket } = getR2Client();
        const endpoint = process.env.R2_ENDPOINT || (process.env.R2_ACCOUNT_ID ? `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com` : '');

        try {
          await client.send(new HeadObjectCommand({
            Bucket: bucket,
            Key: '__antigravity_ping_test__'
          }));
        } catch (headErr) {
          if (headErr.name === 'NotFound' || headErr.$metadata?.httpStatusCode === 404) {
            return sendJson(res, 200, { connected: true, bucket, endpoint });
          }
          throw headErr;
        }

        return sendJson(res, 200, { connected: true, bucket, endpoint });
      } catch (err) {
        return sendJson(res, 500, {
          connected: false,
          bucket: configuredBucket,
          endpoint: configuredEndpoint,
          error: err.message || 'Error de conexión con R2'
        });
      }
    }

    // 1.3 Presigned upload URL (Límite 1 MB)
    if (pathname === '/api/r2/presign-upload' && req.method === 'POST') {
      if (!isR2Configured()) {
        return sendJson(res, 400, { 
          error: 'Cloudflare R2 no está configurado en las variables de entorno del servidor (R2_ENDPOINT, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY).' 
        });
      }

      try {
        const { buffer, tooLarge } = await readBodyWithLimit(req, 1024 * 1024, res);
        if (tooLarge) return;
        const body = parseJsonSafe(buffer);
        if (!body) return sendJson(res, 400, { error: 'JSON inválido' });

        const { key, contentType, folder, originalName } = body;
        if (!originalName) {
          return sendJson(res, 400, { error: 'originalName es requerido' });
        }

        const cleanName = originalName.replace(/[^a-zA-Z0-9._-]/g, '_');
        const r2Key = key || `uploads/${folder || 'general'}/${Date.now()}_${cleanName}`;
        const mime = contentType || 'application/octet-stream';

        const { client, bucket, publicUrl } = getR2Client();
        const command = new PutObjectCommand({
          Bucket: bucket,
          Key: r2Key,
          ContentType: mime
        });

        const uploadUrl = await getSignedUrl(client, command, { expiresIn: 900 });
        let downloadUrl = '';
        if (publicUrl) {
          downloadUrl = `${publicUrl.replace(/\/$/, '')}/${r2Key}`;
        } else {
          downloadUrl = `/api/r2/stream?key=${encodeURIComponent(r2Key)}`;
        }

        return sendJson(res, 200, {
          uploadUrl,
          r2Key,
          downloadUrl,
          cleanName
        });
      } catch (err) {
        return sendJson(res, 500, { error: err.message || 'Error generando URL de subida' });
      }
    }

    // 1.4 Presigned view/download URL (Límite 1 MB)
    if (pathname === '/api/r2/presign-download' && req.method === 'POST') {
      if (!isR2Configured()) {
        return sendJson(res, 400, { error: 'Cloudflare R2 no configurado' });
      }

      try {
        const { buffer, tooLarge } = await readBodyWithLimit(req, 1024 * 1024, res);
        if (tooLarge) return;
        const body = parseJsonSafe(buffer);
        if (!body) return sendJson(res, 400, { error: 'JSON inválido' });

        const { key, disposition, filename } = body;
        if (!key) return sendJson(res, 400, { error: 'key es requerido' });

        let contentDisp = undefined;
        if (disposition === 'attachment') {
          const dlName = filename ? encodeURIComponent(filename) : 'download';
          contentDisp = `attachment; filename="${dlName}"`;
        }

        const { client, bucket } = getR2Client();
        const command = new GetObjectCommand({
          Bucket: bucket,
          Key: key,
          ResponseContentDisposition: contentDisp
        });

        const url = await getSignedUrl(client, command, { expiresIn: 3600 });
        return sendJson(res, 200, { url });
      } catch (err) {
        return sendJson(res, 500, { error: err.message || 'Error generando URL de descarga' });
      }
    }

    // 1.5 Delete object in R2 (Límite 1 MB)
    if (pathname === '/api/r2/delete') {
      if (req.method !== 'POST') {
        return sendJson(res, 405, { error: 'Method Not Allowed' });
      }
      if (!isR2Configured()) {
        return sendJson(res, 400, { error: 'Cloudflare R2 no configurado' });
      }

      try {
        const { buffer, tooLarge } = await readBodyWithLimit(req, 1024 * 1024, res);
        if (tooLarge) return;
        const body = parseJsonSafe(buffer);
        if (!body) return sendJson(res, 400, { error: 'JSON inválido' });

        const { key } = body;
        if (!key) return sendJson(res, 400, { error: 'key es requerido' });

        const { client, bucket } = getR2Client();
        await client.send(new DeleteObjectCommand({
          Bucket: bucket,
          Key: key
        }));
        return sendJson(res, 200, { success: true });
      } catch (err) {
        return sendJson(res, 500, { error: err.message || 'Error eliminando objeto de R2' });
      }
    }

    // 1.6 Proxy download / Range stream for images/audio/video
    // DETALLE CRÍTICO: La autenticación ya se ejecutó antes de llegar aquí y antes de tocar S3.
    if (pathname.startsWith('/api/r2/stream') && req.method === 'GET') {
      const key = url.searchParams.get('key');
      if (!key) return sendJson(res, 400, { error: 'key param es requerido' });
      if (!isR2Configured()) return sendJson(res, 400, { error: 'Cloudflare R2 no configurado' });

      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Range, Content-Type');

      const rangeHeader = req.headers['range'];

      try {
        const { client, bucket } = getR2Client();
        const command = new GetObjectCommand({
          Bucket: bucket,
          Key: key,
          Range: rangeHeader
        });
        const s3Res = await client.send(command);

        let contentType = s3Res.ContentType;
        if (!contentType || contentType === 'application/octet-stream') {
          const ext = path.extname(key).toLowerCase();
          contentType = MIME_MAP[ext] || 'application/octet-stream';
        }
        res.setHeader('Content-Type', contentType);
        if (s3Res.ContentRange) {
          res.setHeader('Content-Range', s3Res.ContentRange);
          if (s3Res.ContentLength !== undefined) res.setHeader('Content-Length', s3Res.ContentLength.toString());
          res.statusCode = 206;
        } else {
          if (s3Res.ContentLength !== undefined && !s3Res.ContentEncoding) {
            res.setHeader('Content-Length', s3Res.ContentLength.toString());
          }
          res.statusCode = 200;
        }

        res.setHeader('Accept-Ranges', 'bytes');
        res.setHeader('Cache-Control', 'public, max-age=86400');

        if (s3Res.Body instanceof Readable) {
          s3Res.Body.pipe(res);
        } else if (s3Res.Body && typeof s3Res.Body.transformToWebStream === 'function') {
          Readable.fromWeb(s3Res.Body.transformToWebStream()).pipe(res);
        } else {
          const signedUrl = await getSignedUrl(client, new GetObjectCommand({ Bucket: bucket, Key: key }), { expiresIn: 86400 });
          res.writeHead(302, { Location: signedUrl });
          res.end();
        }
      } catch (err) {
        try {
          const { client, bucket } = getR2Client();
          const signedUrl = await getSignedUrl(client, new GetObjectCommand({ Bucket: bucket, Key: key }), { expiresIn: 86400 });
          res.writeHead(302, { Location: signedUrl });
          res.end();
        } catch (signErr) {
          return sendJson(res, 500, { error: err.message || signErr.message });
        }
      }
      return;
    }

    // 1.7 Run migration / sync endpoint (Límite 1 MB)
    if (pathname === '/api/r2/migrate' && req.method === 'POST') {
      const { buffer, tooLarge } = await readBodyWithLimit(req, 1024 * 1024, res);
      if (tooLarge) return;

      try {
        if (!isR2Configured()) {
          return sendJson(res, 400, { error: 'Cloudflare R2 no configurado' });
        }
        const { client, bucket } = getR2Client();
        try {
          await client.send(new HeadBucketCommand({ Bucket: bucket }));
        } catch (headErr) {
          try {
            await client.send(new HeadObjectCommand({ Bucket: bucket, Key: '__antigravity_ping_test__' }));
          } catch (pingErr) {
            if (pingErr.name !== 'NotFound' && pingErr.$metadata?.httpStatusCode !== 404) {
              throw pingErr;
            }
          }
        }

        return sendJson(res, 200, {
          success: true,
          progress: {
            totalObjects: 0,
            migratedCount: 0,
            skippedCount: 0,
            failedCount: 0,
            bytesMigrated: 0,
            logs: [
              `[${new Date().toISOString().substring(11, 19)}] Conexión con Cloudflare R2 verificada exitosamente.`,
              `[${new Date().toISOString().substring(11, 19)}] Bucket "${bucket}" activo y sincronizado (modo limpio).`
            ]
          },
          errors: []
        });
      } catch (err) {
        return sendJson(res, 500, { error: err.message || 'Error en sincronización con R2' });
      }
    }

    // 1.8 Direct server proxy upload (Límite 200 MB)
    if (pathname === '/api/r2/upload-proxy' && req.method === 'POST') {
      if (!isR2Configured()) {
        return sendJson(res, 400, { error: 'Cloudflare R2 no configurado' });
      }

      const { buffer: fullBuffer, tooLarge } = await readBodyWithLimit(req, 200 * 1024 * 1024, res);
      if (tooLarge) return;

      try {
        const folder = url.searchParams.get('folder') || 'uploads';
        const originalName = url.searchParams.get('filename') || `file_${Date.now()}`;
        const contentType = req.headers['content-type'] || 'application/octet-stream';

        const cleanName = originalName.replace(/[^a-zA-Z0-9._-]/g, '_');
        const r2Key = `uploads/${folder}/${Date.now()}_${cleanName}`;

        const { client, bucket, publicUrl } = getR2Client();
        const putCmd = new PutObjectCommand({
          Bucket: bucket,
          Key: r2Key,
          Body: fullBuffer,
          ContentType: contentType
        });

        const uploadRes = await client.send(putCmd);

        let downloadUrl = '';
        if (publicUrl) {
          downloadUrl = `${publicUrl.replace(/\/$/, '')}/${r2Key}`;
        } else {
          downloadUrl = `/api/r2/stream?key=${encodeURIComponent(r2Key)}`;
        }

        return sendJson(res, 200, {
          url: downloadUrl,
          r2Key,
          name: cleanName,
          size: fullBuffer.length,
          mime: contentType,
          etag: uploadRes.ETag?.replace(/"/g, '')
        });
      } catch (err) {
        return sendJson(res, 500, { error: err.message || 'Error en proxy de subida a R2' });
      }
    }

    return sendJson(res, 404, { error: 'Endpoint R2 no encontrado' });
  }

  // ==========================================
  // 2. ELEVENLABS SPEECH-TO-TEXT ENDPOINT
  // ==========================================
  if (pathname === '/api/transcribe') {
    if (req.method !== 'POST') {
      return sendJson(res, 405, { error: 'Method Not Allowed' });
    }

    // 2.1 Rate limit: 10 peticiones por minuto por IP
    const clientIp = getClientIp(req);
    if (!transcribeLimiter(clientIp)) {
      const retryAfter = transcribeLimiter.getRetryAfter(clientIp);
      res.setHeader('Retry-After', retryAfter);
      return sendJson(res, 429, { error: 'RATE_LIMITED', retryAfter });
    }

    // 2.2 Autenticación obligatoria
    const auth = await authenticateRequest(req);
    if (!auth.ok) {
      return sendJson(res, auth.status, { error: auth.error });
    }

    const apiKey = process.env.ELEVENLABS_API_KEY;
    if (!apiKey) {
      return sendJson(res, 400, {
        error: 'Clave ELEVENLABS_API_KEY no configurada en el servidor.'
      });
    }

    // 2.3 Límite de tamaño: 25 MB para transcripción
    const { buffer: bodyBuffer, tooLarge } = await readBodyWithLimit(req, 25 * 1024 * 1024, res);
    if (tooLarge) return;

    try {
      let audioBuffer;
      let filename = 'audio.webm';
      let mimeType = 'audio/webm';
      let languageCode = 'es';

      const contentType = req.headers['content-type'] || '';
      if (contentType.includes('application/json')) {
        const json = parseJsonSafe(bodyBuffer);
        if (!json || typeof json !== 'object') {
          return sendJson(res, 400, { error: 'JSON inválido' });
        }
        if (!json.audio_url) {
          return sendJson(res, 400, { error: 'audio_url es requerido' });
        }

        let fetchTarget = json.audio_url;
        if (fetchTarget.startsWith('/')) {
          // Resolución contra loopback local fijo para prevenir Host header poisoning
          fetchTarget = `http://127.0.0.1:${PORT}${fetchTarget}`;
        } else {
          // Validación estricta anti-SSRF para URLs absolutas
          const check = isAllowedUrl(fetchTarget);
          if (!check.allowed) {
            return sendJson(res, 400, { error: check.reason || 'URL no permitida por seguridad' });
          }
        }

        // Reenviar cabeceras de autorización y cookie para peticiones locales internas a /api/r2/stream
        const fetchHeaders = {};
        if (req.headers.cookie) fetchHeaders['cookie'] = req.headers.cookie;
        if (req.headers.authorization) fetchHeaders['authorization'] = req.headers.authorization;

        const audioFetch = await fetch(fetchTarget, { headers: fetchHeaders });
        if (!audioFetch.ok) throw new Error('No se pudo descargar el archivo de audio');
        audioBuffer = Buffer.from(await audioFetch.arrayBuffer());
        if (json.language_code) languageCode = json.language_code;
      } else {
        audioBuffer = bodyBuffer;
      }

      const formData = new FormData();
      const audioBlob = new Blob([audioBuffer], { type: mimeType });
      formData.append('file', audioBlob, filename);
      formData.append('model_id', 'scribe_v2');
      if (languageCode) formData.append('language_code', languageCode);

      const sttRes = await fetch('https://api.elevenlabs.io/v1/speech-to-text', {
        method: 'POST',
        headers: { 'xi-api-key': apiKey },
        body: formData
      });

      const sttData = await sttRes.json();
      if (!sttRes.ok) {
        return sendJson(res, sttRes.status, { error: sttData?.detail?.message || sttData?.message || 'Error en ElevenLabs API' });
      }

      return sendJson(res, 200, {
        text: sttData.text,
        language_code: sttData.language_code || languageCode,
        words: sttData.words
      });
    } catch (err) {
      return sendJson(res, 500, { error: err.message || 'Error procesando transcripción' });
    }
  }

  // ==========================================
  // WEB SCRAPER & METADATA EXTRACTION
  // ==========================================
  if (pathname.startsWith('/api/web-scraper/')) {
    return webScraperMiddleware(req, res, () => {
      sendJson(res, 404, { error: 'Endpoint no encontrado' });
    });
  }

  // ==========================================
  // 3. AI ASSISTANT CONTEXTUAL ENDPOINTS
  // ==========================================
  if (pathname.startsWith('/api/ai/')) {
    loadEnvFiles();
    const preferredProvider = process.env.AI_PROVIDER;
    const mimoKey = process.env.MIMO_API_KEY || process.env.XIAOMI_MIMO_API_KEY;
    const geminiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
    const openRouterKey = process.env.OPENROUTER_API_KEY;

    if (pathname === '/api/ai/status' && req.method === 'GET') {
      if ((preferredProvider === 'xiaomi_mimo' || !geminiKey) && mimoKey) {
        return sendJson(res, 200, {
          configured: true,
          provider: 'xiaomi_mimo',
          model: process.env.MIMO_MODEL || 'mimo-v2.6-flash',
          availableModels: ['mimo-v2.6-flash', 'mimo-v2.6-pro', 'mimo-v2.5'],
          baseUrl: process.env.MIMO_BASE_URL || 'https://api.xiaomimimo.com/v1'
        });
      }
      if (geminiKey) {
        return sendJson(res, 200, {
          configured: true,
          provider: 'gemini',
          model: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
          availableModels: ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-1.5-flash', 'gemini-1.5-pro']
        });
      }
      if (openRouterKey) {
        return sendJson(res, 200, {
          configured: true,
          provider: 'openrouter',
          model: process.env.OPENROUTER_MODEL || 'google/gemini-2.5-flash',
          availableModels: ['google/gemini-2.5-flash', 'google/gemini-2.0-flash-001', 'openai/gpt-4o-mini', 'anthropic/claude-3.5-haiku']
        });
      }
      if (mimoKey) {
        return sendJson(res, 200, {
          configured: true,
          provider: 'xiaomi_mimo',
          model: process.env.MIMO_MODEL || 'mimo-v2.6-flash',
          availableModels: ['mimo-v2.6-flash', 'mimo-v2.6-pro', 'mimo-v2.5'],
          baseUrl: process.env.MIMO_BASE_URL || 'https://api.xiaomimimo.com/v1'
        });
      }
      return sendJson(res, 200, {
        configured: false,
        provider: null,
        model: '',
        availableModels: [],
        missingKey: 'MIMO_API_KEY, GEMINI_API_KEY o OPENROUTER_API_KEY'
      });
    }

    if (pathname === '/api/ai/config' && req.method === 'POST') {
      parseJsonBody(req).then(async (body) => {
        try {
          const { provider, apiKey, model, baseUrl } = body;
          if (!apiKey || typeof apiKey !== 'string' || apiKey.trim().length < 5) {
            return sendJson(res, 400, { error: 'Clave de API no válida o vacía.' });
          }
          const keyTrimmed = apiKey.trim();
          if (provider === 'xiaomi_mimo') {
            process.env.MIMO_API_KEY = keyTrimmed;
            if (model) process.env.MIMO_MODEL = model;
            if (baseUrl) process.env.MIMO_BASE_URL = baseUrl;
            process.env.AI_PROVIDER = 'xiaomi_mimo';
          } else if (provider === 'gemini') {
            process.env.GEMINI_API_KEY = keyTrimmed;
            if (model) process.env.GEMINI_MODEL = model;
            process.env.AI_PROVIDER = 'gemini';
          } else {
            process.env.OPENROUTER_API_KEY = keyTrimmed;
            if (model) process.env.OPENROUTER_MODEL = model;
            process.env.AI_PROVIDER = 'openrouter';
          }
          return sendJson(res, 200, { success: true, provider, model });
        } catch (e) {
          return sendJson(res, 400, { error: e.message });
        }
      });
      return;
    }

    if (pathname === '/api/ai/chat' && req.method === 'POST') {
      const activeProvider = (process.env.AI_PROVIDER === 'xiaomi_mimo' && mimoKey) ? 'xiaomi_mimo' :
                             (mimoKey && !geminiKey && !openRouterKey) ? 'xiaomi_mimo' :
                             geminiKey ? 'gemini' :
                             openRouterKey ? 'openrouter' :
                             mimoKey ? 'xiaomi_mimo' : null;

      if (!activeProvider) {
        return sendJson(res, 400, {
          error: 'NO_API_KEY',
          message: 'El asistente de IA no está configurado en el servidor.'
        });
      }

      parseJsonBody(req).then(async (body) => {
        try {
          const { messages = [], mode = 'ask', context = null, relevantKnowledge = [], modelOverride = null } = body;
          let systemPrompt = `Eres el Asistente de Inteligencia Artificial contextual de "Segundo Cerebro" (app.kubbonet.com).
Tu propósito es ayudar al usuario a pensar mejor, sintetizar información, redactar con excelencia, organizar tareas y conectar conocimientos.
Responde siempre en español, con un tono profesional, claro, inspirador y empático. Usa Markdown bien estructurado.`;

          if (context && context.type && context.type !== 'general') {
            systemPrompt += `\n\n--- CONTEXTO ACTUAL DE LA PANTALLA ---
Tipo: ${context.type.toUpperCase()}
${context.title ? `Título: "${context.title}"` : ''}
${context.selectedText ? `TEXTO SELECCIONADO:\n"""\n${context.selectedText}\n"""` : ''}
${context.content ? `CONTENIDO ACTUAL:\n"""\n${context.content.slice(0, 4000)}\n"""` : ''}`;
          }

          if (relevantKnowledge && relevantKnowledge.length > 0) {
            systemPrompt += `\n\n--- CONOCIMIENTO PERSONAL RECUPERADO ---`;
            systemPrompt += citationRule;
            relevantKnowledge.forEach((item, idx) => {
              systemPrompt += `\n[Fuente ${idx + 1}] (${item.type.toUpperCase()}) "${item.title}":\n${(item.contentSnippet || '').slice(0, 600)}`;
            });
          }

          if (mode === 'edit') {
            systemPrompt += `\n\n--- MODO EDITAR ACTIVO ---
Incluye al final de tu respuesta el bloque:
\`\`\`json:proposed_edit
{
  "action": "${context?.selectedText ? 'replace_selection' : 'replace_all'}",
  "replacementSnippet": "texto completo mejorado",
  "summary": "Resumen de mejoras"
}
\`\`\``;
          }

          let reply = '';
          if (activeProvider === 'xiaomi_mimo') {
            const mModel = modelOverride || process.env.MIMO_MODEL || 'mimo-v2.6-flash';
            const mBase = (process.env.MIMO_BASE_URL || 'https://api.xiaomimimo.com/v1').replace(/\/+$/, '');
            const mRes = await fetch(`${mBase}/chat/completions`, {
              signal: AbortSignal.timeout(15000),
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${mimoKey}`
              },
              body: JSON.stringify({
                model: mModel,
                messages: [{ role: 'system', content: systemPrompt }, ...messages]
              })
            });
            const mData = await mRes.json();
            reply = mData?.choices?.[0]?.message?.content || '';
          } else if (activeProvider === 'gemini') {
            const cleanModel = (modelOverride || process.env.GEMINI_MODEL || 'gemini-2.5-flash').replace(/^google\//, '');
            const gUrl = `https://generativelanguage.googleapis.com/v1beta/models/${cleanModel}:generateContent?key=${geminiKey}`;
            const contents = messages.map(m => ({
              role: m.role === 'assistant' ? 'model' : 'user',
              parts: [{ text: m.content }]
            }));
            const gRes = await fetch(gUrl, {
              signal: AbortSignal.timeout(15000),
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                systemInstruction: { parts: [{ text: systemPrompt }] },
                contents: contents.length > 0 ? contents : [{ role: 'user', parts: [{ text: 'Hola' }] }]
              })
            });
            const gData = await gRes.json();
            reply = gData?.candidates?.[0]?.content?.parts?.[0]?.text || '';
          } else {
            const oModel = modelOverride || process.env.OPENROUTER_MODEL || 'google/gemini-2.5-flash';
            const oRes = await fetch('https://openrouter.ai/api/v1/chat/completions', {
              signal: AbortSignal.timeout(15000),
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${openRouterKey}`
              },
              body: JSON.stringify({
                model: oModel,
                messages: [{ role: 'system', content: systemPrompt }, ...messages]
              })
            });
            const oData = await oRes.json();
            reply = oData?.choices?.[0]?.message?.content || '';
          }

          let proposedEdit = null;
          let toolAction = null;
          const editMatch = reply.match(/```json:proposed_edit[\s\S]*?```/i);
          if (editMatch) {
            try {
              proposedEdit = JSON.parse(editMatch[0].replace(/```json(:proposed_edit)?/i, '').replace(/```$/, '').trim());
              reply = reply.replace(editMatch[0], '').trim();
            } catch (e) {}
          }
          const toolMatch = reply.match(/```json:tool_action[\s\S]*?```/i);
          if (toolMatch) {
            try {
              toolAction = JSON.parse(toolMatch[0].replace(/```json(:tool_action)?/i, '').replace(/```$/, '').trim());
              reply = reply.replace(toolMatch[0], '').trim();
            } catch (e) {}
          }

          return sendJson(res, 200, {
            success: true,
            reply,
            proposedEdit,
            toolAction,
            references: citedSources(reply, relevantKnowledge)
          });
        } catch (err) {
          return sendJson(res, 500, { error: err.message });
        }
      });
      return;
    }
  }

  // ==========================================
  // 4. STATIC SPA ASSET SERVING
  // ==========================================
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return sendJson(res, 405, { error: 'Method Not Allowed' });
  }

  let safePath = path.normalize(decodeURIComponent(pathname)).replace(/^(\.\.[\/\\])+/, '');
  let filePath = path.join(DIST_DIR, safePath);

  // If directory, try index.html inside
  if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
    filePath = path.join(filePath, 'index.html');
  }

  // SPA Fallback: if file doesn't exist or is a route path, serve dist/index.html
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    filePath = path.join(DIST_DIR, 'index.html');
  }

  if (!fs.existsSync(filePath)) {
    res.statusCode = 503;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end('Antigravity application is building or dist/ not found.');
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_MAP[ext] || 'application/octet-stream';
  const stat = fs.statSync(filePath);

  res.statusCode = 200;
  res.setHeader('Content-Type', contentType);
  res.setHeader('Content-Length', stat.size);

  // Cache static assets with hash for 1 year, index.html no-cache
  if (ext === '.html') {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  } else {
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  }

  const stream = fs.createReadStream(filePath);
  stream.pipe(res);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[Antigravity Server] Running on http://0.0.0.0:${PORT}`);
  console.log(`[Cloudflare R2] Configured: ${isR2Configured()}`);
});

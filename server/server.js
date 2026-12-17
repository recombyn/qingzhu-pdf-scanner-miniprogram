'use strict';

const http = require('node:http');
const path = require('node:path');
const { createDuhuiClient, DuhuiConvertError } = require('./duhui-convert');

try {
    process.loadEnvFile(path.join(__dirname, '.env'));
} catch (error) {
    // 无本地 .env 时使用进程环境变量。
}

const PORT = Number(process.env.PORT || 8791);
const MAX_REQUEST_BYTES = 60 * 1024 * 1024;
const RATE_LIMITS = new Map();

const duhui = createDuhuiClient({
    secretId: process.env.DUHUI_SECRET_ID,
    secretKey: process.env.DUHUI_SECRET_KEY,
    apiUrl: process.env.DUHUI_API_URL,
    queryUrl: process.env.DUHUI_QUERY_URL,
    source: process.env.DUHUI_SOURCE,
    timeoutMs: process.env.DUHUI_TIMEOUT_MS,
});

function corsHeaders() {
    return {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization',
        'Access-Control-Max-Age': '86400',
    };
}

function sendJson(res, status, payload) {
    const body = Buffer.from(JSON.stringify(payload));
    res.writeHead(status, Object.assign(corsHeaders(), {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Length': body.length,
        'Cache-Control': 'no-store',
    }));
    res.end(body);
}

function readJson(req) {
    return new Promise(function (resolve, reject) {
        let size = 0;
        const chunks = [];
        req.on('data', function (chunk) {
            size += chunk.length;
            if (size > MAX_REQUEST_BYTES) {
                reject(new DuhuiConvertError(413, 'REQUEST_TOO_LARGE', '上传内容过大'));
                req.destroy();
                return;
            }
            chunks.push(chunk);
        });
        req.on('end', function () {
            try {
                resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'));
            } catch (error) {
                reject(new DuhuiConvertError(400, 'INVALID_JSON', '请求格式无效'));
            }
        });
        req.on('error', function () {
            reject(new DuhuiConvertError(400, 'REQUEST_FAILED', '请求读取失败'));
        });
    });
}

function allowRequest(req) {
    const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    const ip = forwarded || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const current = RATE_LIMITS.get(ip);
    if (!current || current.resetAt <= now) {
        RATE_LIMITS.set(ip, { count: 1, resetAt: now + 60 * 60 * 1000 });
        return true;
    }
    current.count += 1;
    return current.count <= 40;
}

const CONVERT_ROUTES = new Set(['/api/pdf/convert', '/api/v1/pdf/convert']);

const server = http.createServer(function (req, res) {
    let url;
    try {
        url = new URL(req.url, 'http://localhost');
    } catch (error) {
        sendJson(res, 400, { ok: false, message: '请求地址无效' });
        return;
    }
    if (req.method === 'OPTIONS') {
        res.writeHead(204, corsHeaders());
        res.end();
        return;
    }
    if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/health')) {
        sendJson(res, 200, {
            ok: true,
            provider: 'tencent-market-23731-duhui',
            duhuiConfigured: duhui.isConfigured(),
            time: new Date().toISOString(),
        });
        return;
    }
    if (req.method !== 'POST' || !CONVERT_ROUTES.has(url.pathname)) {
        sendJson(res, 404, { ok: false, message: 'Not found' });
        return;
    }
    if (!allowRequest(req)) {
        sendJson(res, 429, { ok: false, message: '操作过于频繁，请稍后再试' });
        return;
    }
    readJson(req)
        .then(function (body) {
            return duhui.convert(body);
        })
        .then(function (result) {
            sendJson(res, 200, Object.assign({ ok: true }, result));
        })
        .catch(function (error) {
            const status = error instanceof DuhuiConvertError ? error.status : 500;
            if (status >= 500) console.error('[qingzhu-pdf-api]', error);
            sendJson(res, status, {
                ok: false,
                code: error && error.code || 'PDF_SERVICE_ERROR',
                message: error && error.message || '文档转换服务暂时不可用',
            });
        });
});

if (require.main === module) {
    server.listen(PORT, function () {
        console.log('[qingzhu-pdf-api] listening on ' + PORT);
    });
}

module.exports = { server };

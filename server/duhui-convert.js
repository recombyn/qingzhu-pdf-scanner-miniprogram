'use strict';

const crypto = require('node:crypto');

const DEFAULT_API_URL = 'https://ap-shanghai.cloudmarket-apigw.com/service-i0k5hgdj/convert_async';
const DEFAULT_QUERY_URL = 'https://api.duhuitech.com/q';
const MAX_INPUT_BYTES = 25 * 1024 * 1024;
const MAX_MULTI_FILES = 30;
const ALLOWED_FORMATS = new Set([
    'pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx',
    'wps', 'et', 'dps',
    'jpg', 'jpeg', 'png', 'webp', 'img', 'svg', 'txt', 'html', 'md',
    'dxf', 'dwg', 'caj', 'ofd', 'rtf', 'epub',
]);

class DuhuiConvertError extends Error {
    constructor(status, code, message) {
        super(message || code);
        this.name = 'DuhuiConvertError';
        this.status = status;
        this.code = code;
    }
}

function buildTencentMarketHeaders(secretId, secretKey, source, dateValue) {
    const xDate = dateValue || new Date().toUTCString();
    const signStr = 'x-date: ' + xDate;
    const signature = crypto
        .createHmac('sha1', secretKey)
        .update(signStr)
        .digest('base64');
    return {
        'Content-Type': 'application/json',
        'request-id': crypto.randomUUID(),
        Authorization: JSON.stringify({
            id: secretId,
            'x-date': xDate,
            signature: signature,
        }),
    };
}

function normalizeDuhuiOptions(rawOptions, outputFormat) {
    const source = rawOptions && typeof rawOptions === 'object' ? Object.assign({}, rawOptions) : {};
    if (Object.prototype.hasOwnProperty.call(source, 'ocr')) {
        if (source.ocr && !source.ocrMode) source.ocrMode = 'auto';
        delete source.ocr;
    }
    if (Object.prototype.hasOwnProperty.call(source, 'longImage')) {
        if (source.longImage && !source.imageOutputMode) source.imageOutputMode = 'longImage';
        delete source.longImage;
    }
    if (outputFormat === 'pdf' && Object.prototype.hasOwnProperty.call(source, 'imageMaxDimension')) {
        if (!source.compressionLevel) source.compressionLevel = 'medium';
        delete source.imageMaxDimension;
    }
    return source;
}

function normalizeFormat(value) {
    const clean = String(value || '').trim().toLowerCase().replace(/^\./, '');
    if (!clean || !ALLOWED_FORMATS.has(clean)) {
        throw new DuhuiConvertError(422, 'DUHUI_FORMAT_INVALID', '暂不支持的目标或源格式：' + (clean || '未知'));
    }
    return clean;
}

function safeBaseName(value) {
    return String(value || '青竹文档')
        .replace(/\.[a-z0-9]{1,8}$/i, '')
        .replace(/[\\/:*?"<>|]/g, '-')
        .trim()
        .slice(0, 48) || '青竹文档';
}

function inferExtensionFromUrl(url, fallback) {
    try {
        const pathname = new URL(url).pathname;
        const match = pathname.match(/\.([a-z0-9]{1,8})$/i);
        if (match) return match[1].toLowerCase();
    } catch (error) {
        // ignore invalid URL
    }
    return fallback;
}

function delay(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
}

function cleanInputEntry(raw) {
    const text = String(raw || '').trim();
    if (!text) return '';
    if (/^https?:\/\//i.test(text)) return text;
    const base64 = text.replace(/^data:[^,]+,/, '').replace(/\s/g, '');
    if (!base64) return '';
    const estimatedBytes = Math.ceil(base64.length * 3 / 4);
    if (estimatedBytes > MAX_INPUT_BYTES) {
        throw new DuhuiConvertError(413, 'DUHUI_FILE_TOO_LARGE', '单个转换文件不能超过 25MB');
    }
    return base64;
}

function createDuhuiClient(options = {}) {
    const secretId = String(options.secretId || '').trim();
    const secretKey = String(options.secretKey || '').trim();
    const apiUrl = String(options.apiUrl || DEFAULT_API_URL).trim();
    const queryUrl = String(options.queryUrl || DEFAULT_QUERY_URL).trim();
    const source = String(options.source || 'market').trim() || 'market';
    const timeoutMs = Math.max(5000, Number(options.timeoutMs || 120000));
    const pollIntervalMs = Math.max(200, Number(options.pollIntervalMs || 1200));
    const fetchImpl = options.fetchImpl || fetch;

    function isConfigured() {
        return !!(secretId && secretKey && apiUrl);
    }

    async function fetchJson(url, init, remainingMs) {
        const controller = new AbortController();
        const timer = setTimeout(function () { controller.abort(); }, Math.max(3000, remainingMs));
        try {
            const response = await fetchImpl(url, Object.assign({}, init, { signal: controller.signal }));
            const text = await response.text();
            let payload;
            try {
                payload = JSON.parse(text);
            } catch (error) {
                throw new DuhuiConvertError(502, 'DUHUI_UPSTREAM_INVALID', '转换服务返回格式异常，请稍后重试');
            }
            if (!response.ok) {
                throw new DuhuiConvertError(
                    502,
                    'DUHUI_HTTP_ERROR',
                    payload.msg || payload.message || ('转换网关返回错误 (' + response.status + ')')
                );
            }
            return payload;
        } catch (error) {
            if (error instanceof DuhuiConvertError) throw error;
            if (error && error.name === 'AbortError') {
                throw new DuhuiConvertError(504, 'DUHUI_TIMEOUT', '文档转换超时，请稍后重试');
            }
            throw new DuhuiConvertError(502, 'DUHUI_REQUEST_FAILED', '转换服务连接失败，请稍后重试');
        } finally {
            clearTimeout(timer);
        }
    }

    async function downloadFile(url, remainingMs) {
        const controller = new AbortController();
        const timer = setTimeout(function () { controller.abort(); }, Math.max(5000, remainingMs));
        try {
            const response = await fetchImpl(url, { method: 'GET', signal: controller.signal });
            if (!response.ok) {
                throw new DuhuiConvertError(502, 'DUHUI_DOWNLOAD_FAILED', '转换结果文件下载失败');
            }
            const buffer = Buffer.from(await response.arrayBuffer());
            if (!buffer.length) {
                throw new DuhuiConvertError(502, 'DUHUI_EMPTY_OUTPUT', '转换结果为空文件');
            }
            return {
                buffer,
                contentType: String(response.headers && response.headers.get('content-type') || 'application/octet-stream'),
            };
        } catch (error) {
            if (error instanceof DuhuiConvertError) throw error;
            throw new DuhuiConvertError(502, 'DUHUI_DOWNLOAD_FAILED', '转换结果下载失败，请稍后重试');
        } finally {
            clearTimeout(timer);
        }
    }

    function extractOutputUrls(resultObj) {
        if (!resultObj || typeof resultObj !== 'object') return [];
        const urls = [];
        if (Array.isArray(resultObj.fileurls)) {
            resultObj.fileurls.forEach(function (item) {
                if (typeof item === 'string' && /^https?:\/\//i.test(item)) urls.push(item);
            });
        }
        ['fileurl', 'pdfurl', 'url'].forEach(function (field) {
            const value = resultObj[field];
            if (typeof value === 'string' && /^https?:\/\//i.test(value) && !urls.includes(value)) {
                urls.push(value);
            }
        });
        return urls;
    }

    async function convert(input) {
        if (!isConfigured()) {
            throw new DuhuiConvertError(
                503,
                'DUHUI_NOT_CONFIGURED',
                '全能转服务尚未配置腾讯云市场 DUHUI_SECRET_ID / DUHUI_SECRET_KEY'
            );
        }

        let inputValue;
        let defaultName = input && input.name;
        if (Array.isArray(input && input.files) && input.files.length) {
            if (input.files.length > MAX_MULTI_FILES) {
                throw new DuhuiConvertError(413, 'DUHUI_TOO_MANY_FILES', '一次最多合并 ' + MAX_MULTI_FILES + ' 个文件');
            }
            const cleaned = input.files.map(function (item) {
                return cleanInputEntry(item && (item.fileUrl || item.data));
            }).filter(Boolean);
            if (!cleaned.length) {
                throw new DuhuiConvertError(422, 'DUHUI_INPUT_REQUIRED', '请选择需要处理的文件');
            }
            inputValue = cleaned.length === 1 ? cleaned[0] : cleaned;
            if (!defaultName && input.files[0] && input.files[0].name) {
                defaultName = input.files[0].name;
            }
        } else {
            const single = cleanInputEntry(input && (input.fileUrl || input.data));
            if (!single) {
                throw new DuhuiConvertError(422, 'DUHUI_INPUT_REQUIRED', '请选择需要转换的文件');
            }
            inputValue = single;
        }

        const sourceFormat = normalizeFormat(input && input.sourceFormat || 'pdf');
        const outputFormat = normalizeFormat(input && input.outputFormat || 'pdf');
        const customOptions = normalizeDuhuiOptions(input && input.options, outputFormat);

        const body = {
            input: inputValue,
            inputFormat: sourceFormat,
            outputFormat,
        };
        if (Object.keys(customOptions).length) {
            body.options = customOptions;
        }

        const deadline = Date.now() + timeoutMs;
        const headers = buildTencentMarketHeaders(secretId, secretKey, source);
        const submitted = await fetchJson(apiUrl, {
            method: 'POST',
            headers,
            body: JSON.stringify(body),
        }, deadline - Date.now());

        if (submitted.code !== undefined && Number(submitted.code) !== 10000 && Number(submitted.code) !== 0 && Number(submitted.code) !== 200) {
            throw new DuhuiConvertError(
                502,
                'DUHUI_SUBMIT_FAILED',
                submitted.msg || submitted.message || '转换任务提交失败'
            );
        }

        let resultObj = submitted.result && typeof submitted.result === 'object' ? submitted.result : submitted;
        let outputUrls = extractOutputUrls(resultObj);
        const token = String(resultObj.token || submitted.token || '').trim();

        while (!outputUrls.length && token) {
            const remaining = deadline - Date.now();
            if (remaining <= 0) {
                throw new DuhuiConvertError(504, 'DUHUI_POLL_TIMEOUT', '文档转换耗时较长，请稍后重试');
            }
            const separator = queryUrl.includes('?') ? '&' : '?';
            const pollUrl = queryUrl + separator + 'token=' + encodeURIComponent(token);
            const polled = await fetchJson(pollUrl, { method: 'GET' }, remaining);
            if (polled.code !== undefined && Number(polled.code) !== 10000 && Number(polled.code) !== 0 && Number(polled.code) !== 200) {
                throw new DuhuiConvertError(502, 'DUHUI_POLL_FAILED', polled.msg || polled.message || '转换任务查询失败');
            }
            resultObj = polled.result && typeof polled.result === 'object' ? polled.result : polled;
            const status = String(resultObj.status || '').toLowerCase();
            if (status === 'failed' || status === 'error') {
                throw new DuhuiConvertError(
                    502,
                    'DUHUI_TASK_FAILED',
                    resultObj.reason || resultObj.msg || resultObj.error || polled.msg || '文档转换失败，请检查文件是否损坏或加密'
                );
            }
            outputUrls = extractOutputUrls(resultObj);
            if (outputUrls.length || status === 'done' || status === 'success') break;
            await delay(Math.min(pollIntervalMs, Math.max(100, deadline - Date.now())));
        }

        if (!outputUrls.length) {
            throw new DuhuiConvertError(502, 'DUHUI_NO_OUTPUT', '转换服务未返回可下载文件');
        }

        const baseName = safeBaseName(defaultName);
        const files = [];
        for (let index = 0; index < outputUrls.length; index += 1) {
            const downloaded = await downloadFile(outputUrls[index], deadline - Date.now());
            const ext = inferExtensionFromUrl(outputUrls[index], outputFormat);
            const suffix = outputUrls.length > 1 ? ('-' + (index + 1)) : '';
            files.push({
                name: baseName + suffix + '.' + ext,
                extension: ext,
                contentType: downloaded.contentType,
                size: downloaded.buffer.length,
                data: downloaded.buffer.toString('base64'),
            });
        }

        return {
            provider: 'tencent-market-23731-duhui',
            token,
            count: Number(resultObj.count || files.length),
            files,
        };
    }

    return {
        isConfigured,
        convert,
    };
}

module.exports = {
    DuhuiConvertError,
    buildTencentMarketHeaders,
    createDuhuiClient,
    DEFAULT_API_URL,
    DEFAULT_QUERY_URL,
};

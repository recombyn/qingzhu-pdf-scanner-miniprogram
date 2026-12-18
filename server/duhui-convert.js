'use strict';

const crypto = require('node:crypto');

const DEFAULT_API_URL = 'https://ap-shanghai.cloudmarket-apigw.com/service-i0k5hgdj/convert_async';
const DEFAULT_QUERY_URL = 'https://api.duhuitech.com/q';
const MAX_INPUT_BYTES = 25 * 1024 * 1024;
const MAX_MULTI_FILES = 50;
const IMAGE_FORMATS = new Set(['jpg', 'jpeg', 'png', 'webp', 'img', 'bmp', 'gif', 'tif', 'tiff', 'svg']);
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

function normalizeDuhuiOptions(rawOptions, outputFormat, sourceFormat) {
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

    const out = {};
    const str = function (key, maxLen) {
        const value = String(source[key] == null ? '' : source[key]).trim();
        if (!value) return '';
        return maxLen ? value.slice(0, maxLen) : value;
    };
    const enumVal = function (key, allowed) {
        const value = str(key);
        return allowed.includes(value) ? value : '';
    };
    const intVal = function (key, min, max) {
        if (source[key] === '' || source[key] === null || source[key] === undefined) return null;
        const num = Number(source[key]);
        if (!Number.isFinite(num)) return null;
        return Math.max(min, Math.min(max, Math.round(num)));
    };

    const pageRanges = str('pageRanges', 120);
    if (pageRanges) {
        out.pageRanges = pageRanges;
    } else if (outputFormat === 'dxf' || outputFormat === 'dwg') {
        out.pageRanges = '1-';
    }

    const sourcePassword = str('sourcePassword', 64);
    if (sourcePassword) out.sourcePassword = sourcePassword;

    const ocrMode = enumVal('ocrMode', ['off', 'auto', 'force']);
    if (ocrMode && ocrMode !== 'off') {
        out.ocrMode = ocrMode;
        const ocrLanguage = enumVal('ocrLanguage', ['zh-CN', 'en', 'zh-TW', 'ja', 'ko']);
        if (ocrLanguage) out.ocrLanguage = ocrLanguage;
    }

    const compressionLevel = enumVal('compressionLevel', ['none', 'low', 'medium', 'high']);
    if (compressionLevel) out.compressionLevel = compressionLevel;

    if (source.pdfImageOnly === true) out.pdfImageOnly = true;
    if (source.pdfLinearized === true) out.pdfLinearized = true;
    if (source.pdfFlattenAnnotations === true) out.pdfFlattenAnnotations = true;

    const pageSize = enumVal('pageSize', ['source', 'a4', 'a3', 'a5', 'letter', 'legal']);
    if (pageSize) out.pageSize = pageSize;

    const pageOrientation = enumVal('pageOrientation', ['portrait', 'landscape']);
    if (pageOrientation) out.pageOrientation = pageOrientation;

    const pageSplitCount = intVal('pageSplitCount', 2, 4);
    if (pageSplitCount !== null) out.pageSplitCount = pageSplitCount;

    const pdfUserPassword = str('pdfUserPassword', 32);
    if (pdfUserPassword) {
        out.pdfUserPassword = pdfUserPassword;
        const perms = Array.isArray(source.pdfPermissions)
            ? source.pdfPermissions.filter(function (item) { return ['print', 'copy', 'edit'].includes(item); })
            : [];
        out.pdfPermissions = perms;
    }
    const pdfOwnerPassword = str('pdfOwnerPassword', 32);
    if (pdfOwnerPassword) out.pdfOwnerPassword = pdfOwnerPassword;

    const watermarkText = str('watermarkText', 15);
    if (watermarkText) {
        out.watermarkText = watermarkText;
        const layout = enumVal('watermarkLayout', ['tiled', 'center']);
        if (layout) out.watermarkLayout = layout;
        const opacity = intVal('watermarkOpacityPercent', 1, 100);
        if (opacity !== null) out.watermarkOpacityPercent = opacity;
        const color = str('watermarkColor', 7);
        if (/^#[0-9a-f]{6}$/i.test(color)) out.watermarkColor = color.toUpperCase();
        const fontSize = intVal('watermarkFontSizePt', 10, 72);
        if (fontSize !== null) out.watermarkFontSizePt = fontSize;
    }

    const imageOutputMode = enumVal('imageOutputMode', ['pages', 'longImage', 'animatedGif']);
    if (imageOutputMode && imageOutputMode !== 'pages') out.imageOutputMode = imageOutputMode;

    const imageMaxDimension = intVal('imageMaxDimension', 200, 8000);
    if (imageMaxDimension !== null && Number(source.imageMaxDimension) > 0) {
        out.imageMaxDimension = imageMaxDimension;
    }

    const longImageWidth = intVal('longImageWidth', 200, 2000);
    if (longImageWidth !== null && (out.imageOutputMode === 'longImage' || source.longImageWidth)) {
        out.longImageWidth = longImageWidth;
    }

    if (source.grayscale === true) out.grayscale = true;
    if (source.dewarp === true) out.dewarp = true;
    if (source.deskew === true) out.deskew = true;
    if (source.splitSpreadPages === true) out.splitSpreadPages = true;
    if (source.vectorizeText === true) out.vectorizeText = true;
    if (source.autoRotate === false) out.autoRotate = false;
    const backgroundMode = enumVal('backgroundMode', ['auto', 'remove', 'preserve']);
    if (backgroundMode && backgroundMode !== 'auto') out.backgroundMode = backgroundMode;

    const wordLayout = enumVal('wordLayout', ['flow', 'fixed']);
    if (wordLayout) out.wordLayout = wordLayout;
    if (source.wordIncludeImages === false) out.wordIncludeImages = false;
    if (source.wordShowMarkup === true) out.wordShowMarkup = true;

    const excelSheetMode = enumVal('excelSheetMode', ['auto', 'singleSheet', 'sheetPerPage']);
    if (excelSheetMode && excelSheetMode !== 'auto') out.excelSheetMode = excelSheetMode;
    if (source.excelShowGridlines === true) out.excelShowGridlines = true;
    if (source.excelCenterOnPage === true) out.excelCenterOnPage = true;

    const powerPointLayout = enumVal('powerPointLayout', [
        'slides', 'twoSlideHandout', 'fourSlideHandout', 'sixSlideHandout',
    ]);
    if (powerPointLayout && powerPointLayout !== 'slides') out.powerPointLayout = powerPointLayout;

    if (source.textPreserveLayout === true) out.textPreserveLayout = true;
    if (source.textPreserveLayout === false) out.textPreserveLayout = false;
    const textOutputMode = enumVal('textOutputMode', ['singleFile', 'filePerPage']);
    if (textOutputMode && textOutputMode !== 'singleFile') out.textOutputMode = textOutputMode;

    const htmlOutputMode = enumVal('htmlOutputMode', ['fullDocument', 'embedded']);
    if (htmlOutputMode && htmlOutputMode !== 'fullDocument') out.htmlOutputMode = htmlOutputMode;
    if (source.includeOutline === true) out.includeOutline = true;
    if (source.includeOutline === false) out.includeOutline = false;

    const cadQuality = intVal('cadQuality', 1, 5);
    if (cadQuality !== null) out.cadQuality = cadQuality;
    if (source.cadIncludeLayers === false) out.cadIncludeLayers = false;
    if (source.cadRemoveEmptyPages === false) out.cadRemoveEmptyPages = false;

    if (sourceFormat && false) return out;
    return out;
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
        if (Array.isArray(inputValue) && inputValue.length > 1 && !IMAGE_FORMATS.has(sourceFormat)) {
            throw new DuhuiConvertError(422, 'DUHUI_ARRAY_IMAGES_ONLY', '该转换通道多文件数组仅支持图片，请改用单文件或 PDF 合并');
        }
        const customOptions = normalizeDuhuiOptions(input && input.options, outputFormat, sourceFormat);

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
    normalizeDuhuiOptions,
    createDuhuiClient,
    DEFAULT_API_URL,
    DEFAULT_QUERY_URL,
};

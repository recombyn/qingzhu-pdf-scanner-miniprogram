const config = require('../core/config');
const auth = require('../core/auth');

function createUserPath(extension) {
    const safeExt = String(extension || 'pdf').replace(/[^a-z0-9]/gi, '').toLowerCase() || 'pdf';
    return wx.env.USER_DATA_PATH + '/qingzhu-' + Date.now() + '-'
        + Math.random().toString(36).slice(2, 7) + '.' + safeExt;
}

function writeBase64(base64, extension) {
    const filePath = createUserPath(extension || 'pdf');
    return new Promise(function (resolve, reject) {
        const clean = String(base64 || '').replace(/^data:[^,]+,/, '').replace(/\s/g, '');
        if (!clean) {
            reject(new Error('转换结果为空'));
            return;
        }
        wx.getFileSystemManager().writeFile({
            filePath,
            data: clean,
            encoding: 'base64',
            success() { resolve(filePath); },
            fail() { reject(new Error('文件写入失败')); },
        });
    });
}

function readBase64(filePath) {
    return new Promise(function (resolve, reject) {
        wx.getFileSystemManager().readFile({
            filePath,
            encoding: 'base64',
            success(result) { resolve(result.data); },
            fail() { reject(new Error('无法读取所选文件')); },
        });
    });
}

function httpRequestPdf(path, payload, header) {
    return new Promise(function (resolve, reject) {
        wx.request({
            url: config.PDF_API_BASE.replace(/\/$/, '') + path,
            method: 'POST',
            header: Object.assign({ 'content-type': 'application/json' }, header || {}),
            data: payload,
            timeout: 180000,
            success(result) {
                const data = result.data && typeof result.data === 'object' ? result.data : {};
                if (result.statusCode >= 200 && result.statusCode < 300 && data.ok) {
                    resolve(data);
                    return;
                }
                const httpError = new Error(data.message || '文档转换服务暂时不可用');
                httpError.statusCode = result.statusCode;
                httpError.code = data.code || '';
                httpError.requiredCoins = data.requiredCoins;
                httpError.balance = data.balance;
                reject(httpError);
            },
            fail() { reject(new Error('文档转换服务无法连接，请检查网络或服务地址')); },
        });
    });
}

async function requestPdf(path, payload) {
    const token = auth.getAuthToken();
    const header = token ? { Authorization: 'Bearer ' + token } : {};
    const app = typeof getApp === 'function' ? getApp() : null;
    if (app && typeof app.callCloudContainer === 'function' && config.CLOUD_RUN_ENV_ID && config.CLOUD_RUN_SERVICE_NAME) {
        try {
            const result = await app.callCloudContainer({
                path,
                method: 'POST',
                header,
                data: payload,
                timeout: 180000,
            });
            const data = result && result.data && typeof result.data === 'object' ? result.data : {};
            if (Number(result.statusCode) >= 200 && Number(result.statusCode) < 300 && data.ok) {
                return data;
            }
            const httpError = new Error(data.message || '文档转换服务暂时不可用');
            httpError.statusCode = Number(result && result.statusCode) || 500;
            httpError.code = data.code || '';
            httpError.requiredCoins = data.requiredCoins;
            httpError.balance = data.balance;
            throw httpError;
        } catch (cloudError) {
            if (cloudError && cloudError.statusCode) {
                throw cloudError;
            }
        }
    }
    return httpRequestPdf(path, payload, header);
}

async function saveConvertedResult(result, fallbackFormat) {
    const rows = Array.isArray(result && result.files) ? result.files : [];
    const storedFiles = Array.isArray(result && result.storedFiles) ? result.storedFiles : [];
    const saved = [];
    for (let index = 0; index < rows.length; index += 1) {
        const item = rows[index];
        const stored = storedFiles[index] || null;
        const ext = item.extension || fallbackFormat || 'pdf';
        saved.push({
            filePath: await writeBase64(item.data, ext),
            name: item.name || ('转换结果.' + ext),
            extension: ext,
            size: item.size || 0,
            fileId: (stored && stored.id) || '',
        });
    }
    return {
        files: saved,
        storedFiles,
        orderId: (result && result.orderId) || '',
        count: result.count || saved.length,
        provider: result.provider || 'tencent-market-23731-duhui',
    };
}

async function convert(file, configOptions) {
    const opts = configOptions || {};
    const sourceMatch = String(file && file.name || '').match(/\.([a-z0-9]{1,8})$/i);
    const sourceFormat = opts.sourceFormat || (sourceMatch && sourceMatch[1].toLowerCase()) || 'pdf';
    const outputFormat = opts.outputFormat || 'pdf';
    const result = await requestPdf('/api/v1/pdf/convert', {
        name: file.name,
        title: opts.title || file.name,
        category: opts.category || 'PDF工具',
        data: await readBase64(file.path),
        sourceFormat,
        outputFormat,
        options: opts.duhuiOptions || {},
        replaceFileId: opts.replaceFileId || '',
        async: !!opts.async,
        notifySubscribed: !!opts.notifySubscribed,
    });
    if (result && result.accepted) {
        return {
            accepted: true,
            taskId: result.taskId || '',
            notifyConfigured: !!result.notifyConfigured,
            files: [],
        };
    }
    return saveConvertedResult(result, outputFormat);
}

async function readFiles(files) {
    const inputs = [];
    for (const file of files) {
        inputs.push({
            name: file.name || 'file',
            data: await readBase64(file.path),
        });
    }
    return inputs;
}

async function scanImage(operation, payload) {
    const token = auth.getAuthToken();
    const result = await httpRequestPdf('/api/v1/pdf/scan/' + operation, payload,
        token ? { Authorization: 'Bearer ' + token } : {});
    if (!result.data || !(result.width > 0 && result.height > 0)) throw new Error('扫描结果无效');
    return { path: await writeBase64(result.data, 'jpg'), width: result.width, height: result.height };
}

async function correctImage(path, corners) {
    return scanImage('correct', { data: await readBase64(path), corners });
}

async function detectScanCorners(path) {
    try {
        const result = await requestPdf('/api/v1/pdf/scan/detect', {
            data: await readBase64(path),
        });
        return {
            corners: Array.isArray(result && result.corners) && result.corners.length === 4 ? result.corners : null,
            configured: !!(result && result.configured),
            provider: (result && result.provider) || '',
        };
    } catch (error) {
        return { corners: null, configured: false, provider: '' };
    }
}

async function dewarpImage(path, options) {
    const opts = options || {};
    const payload = {
        data: await readBase64(path),
        aiDewarp: !!opts.aiDewarp,
        dewarp: opts.dewarp !== false,
        deskew: opts.deskew !== false,
        cropImage: opts.cropImage !== false,
        correctDirection: opts.correctDirection !== false,
        removeBlackBorder: !!opts.removeBlackBorder,
        roundImage: !!opts.roundImage,
    };
    if (Array.isArray(opts.corners) && opts.corners.length === 4) {
        payload.corners = opts.corners;
    }
    if (opts.enhanceMode !== undefined && opts.enhanceMode !== null && opts.enhanceMode !== '') {
        payload.enhanceMode = Number(opts.enhanceMode);
    }
    const result = await requestPdf('/api/v1/pdf/scan/dewarp', payload);
    if (!result || !result.data || !(result.width > 0 && result.height > 0)) {
        throw new Error('图片矫正结果无效');
    }
    return {
        path: await writeBase64(result.data, 'jpg'),
        width: result.width,
        height: result.height,
        corners: result.corners || null,
        provider: result.provider || 'duhui-23731-dewarp',
    };
}

async function dewarpDocument(file, configOptions) {
    const opts = configOptions || {};
    const duhuiOpts = opts.duhuiOptions || {};
    const outputFormat = opts.outputFormat || 'jpg';
    const result = await requestPdf('/api/v1/pdf/scan/dewarp', {
        name: file.name || '图片矫正',
        title: opts.title || file.name || '图片矫正',
        category: opts.category || '图片矫正',
        data: await readBase64(file.path),
        outputFormat,
        dewarp: duhuiOpts.dewarp !== false,
        deskew: duhuiOpts.deskew !== false,
        grayscale: !!duhuiOpts.grayscale,
        splitSpreadPages: !!duhuiOpts.splitSpreadPages,
        pageSize: duhuiOpts.pageSize || 'source',
        ocrMode: duhuiOpts.ocrMode || 'off',
        ocrLanguage: duhuiOpts.ocrLanguage || 'zh-CN',
        saveOrder: true,
        async: !!opts.async,
        notifySubscribed: !!opts.notifySubscribed,
    });
    if (result && result.accepted) {
        return {
            accepted: true,
            taskId: result.taskId || '',
            notifyConfigured: !!result.notifyConfigured,
            files: [],
        };
    }
    return saveConvertedResult(result, outputFormat);
}

async function longImage(files) {
    return scanImage('long-image', { files: await readFiles(files) });
}

async function convertMany(files, configOptions) {
    const opts = configOptions || {};
    const inputs = await readFiles(files);
    const first = files[0] || {};
    const sourceMatch = String(first.name || '').match(/\.([a-z0-9]{1,8})$/i);
    const sourceFormat = opts.sourceFormat || (sourceMatch && sourceMatch[1].toLowerCase()) || 'pdf';
    const outputFormat = opts.outputFormat || 'pdf';
    const result = await requestPdf('/api/v1/pdf/convert', {
        name: opts.name || first.name || '青竹文档',
        title: opts.title || opts.name || first.name || '青竹文档',
        category: opts.category || 'PDF工具',
        files: inputs,
        sourceFormat,
        outputFormat,
        options: opts.duhuiOptions || {},
        replaceFileId: opts.replaceFileId || '',
        async: !!opts.async,
        notifySubscribed: !!opts.notifySubscribed,
    });
    if (result && result.accepted) {
        return {
            accepted: true,
            taskId: result.taskId || '',
            notifyConfigured: !!result.notifyConfigured,
            files: [],
        };
    }
    return saveConvertedResult(result, outputFormat);
}

module.exports = {
    createUserPath,
    writeBase64,
    requestPdf,
    correctImage,
    detectScanCorners,
    dewarpImage,
    dewarpDocument,
    longImage,
    convert,
    convertMany,
};

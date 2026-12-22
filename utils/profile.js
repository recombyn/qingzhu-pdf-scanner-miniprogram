const config = require('./config');

function httpFallback(method, path, data, header) {
    return new Promise(function (resolve, reject) {
        wx.request({
            url: config.PDF_API_BASE.replace(/\/$/, '') + path,
            method,
            data,
            header: Object.assign({ 'content-type': 'application/json' }, header || {}),
            timeout: 20000,
            success: resolve,
            fail: reject,
        });
    });
}

async function transportRequest(method, path, data, header) {
    const app = typeof getApp === 'function' ? getApp() : null;
    if (app && typeof app.callCloudContainer === 'function' && config.CLOUD_RUN_ENV_ID && config.CLOUD_RUN_SERVICE_NAME) {
        try {
            return await app.callCloudContainer({ path, method, data: data || {}, header });
        } catch (cloudError) {
            return httpFallback(method, path, data || {}, header);
        }
    }
    return httpFallback(method, path, data || {}, header);
}

function request(method, path, data, authToken) {
    const header = authToken ? { Authorization: 'Bearer ' + authToken } : {};
    return transportRequest(method, path, data || {}, header).then(function (result) {
        const payload = result && result.data && typeof result.data === 'object' ? result.data : {};
        if (Number(result.statusCode) >= 200 && Number(result.statusCode) < 300 && payload.ok) {
            return payload;
        }
        const error = new Error(payload.message || '用户资料服务暂时不可用');
        error.statusCode = Number(result && result.statusCode) || 500;
        error.code = payload.code || '';
        error.retryAfterSeconds = Number(payload.retryAfterSeconds || 0);
        throw error;
    }).catch(function (error) {
        if (error && error.statusCode) throw error;
        throw new Error('用户资料服务无法连接，请稍后重试');
    });
}

function openSession(code) {
    return request('POST', '/api/v1/profile/session', {
        appId: config.WECHAT_APPID,
        code: String(code || ''),
    });
}

function getProfile(authToken) {
    return request('GET', '/api/v1/profile', {}, authToken).then(function (payload) {
        return payload.profile;
    });
}

function updateProfile(authToken, patch) {
    return request('PUT', '/api/v1/profile', patch, authToken).then(function (payload) {
        return payload.profile;
    });
}

function requestWechatCode() {
    return new Promise(function (resolve, reject) {
        wx.login({
            success(result) {
                const code = String(result && result.code || '');
                if (code) {
                    resolve(code);
                    return;
                }
                reject(new Error('获取微信登录码失败，请重试'));
            },
            fail() { reject(new Error('获取微信登录码失败，请重试')); },
        });
    });
}

async function checkText(content, scene) {
    const code = await requestWechatCode();
    return request('POST', '/api/v1/security/text-check', {
        appId: config.WECHAT_APPID,
        code,
        content: String(content == null ? '' : content),
        scene: scene === undefined ? 2 : scene,
    });
}

function avatarDataFromPath(filePath) {
    const path = String(filePath || '');
    if (!path || path.indexOf('/assets/') === 0) return Promise.resolve('');
    if (/^data:image\//i.test(path)) return Promise.resolve(path);
    if (/^https?:\/\//i.test(path)) return Promise.resolve('');
    return new Promise(function (resolve, reject) {
        if (typeof wx.getFileSystemManager !== 'function') {
            reject(new Error('当前微信版本不支持头像保存'));
            return;
        }
        wx.getFileSystemManager().readFile({
            filePath: path,
            encoding: 'base64',
            success(result) {
                const encoded = String(result.data || '');
                if (!encoded) {
                    reject(new Error('头像读取失败，请重新选择'));
                    return;
                }
                if (Math.ceil(encoded.length * 3 / 4) > 1024 * 1024) {
                    reject(new Error('头像大小不能超过1MB'));
                    return;
                }
                const suffix = (path.match(/\.([a-z0-9]+)(?:\?|$)/i) || [])[1] || 'png';
                const mime = /jpe?g/i.test(suffix) ? 'image/jpeg' : (/webp/i.test(suffix) ? 'image/webp' : 'image/png');
                resolve('data:' + mime + ';base64,' + encoded);
            },
            fail() { reject(new Error('头像读取失败，请重新选择')); },
        });
    });
}

module.exports = {
    openSession,
    getProfile,
    updateProfile,
    checkText,
    avatarDataFromPath,
};

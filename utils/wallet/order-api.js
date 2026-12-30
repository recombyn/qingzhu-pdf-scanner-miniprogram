const config = require('../core/config');
const apiBase = config.apiBase;
const auth = require('../core/auth');

function absoluteUrl(url) {
    const value = String(url || '');
    return /^https?:\/\//i.test(value) ? value : apiBase() + value;
}

function httpRequest(method, path, data, token, timeout = 30000) {
    return new Promise(function (resolve, reject) {
        wx.request({
            url: apiBase() + path,
            method,
            data: data || {},
            header: Object.assign(
                { 'content-type': 'application/json' },
                token ? { Authorization: 'Bearer ' + token } : {}
            ),
            timeout,
            success: resolve,
            fail: reject,
        });
    });
}

function parseResponse(result) {
    const payload = result && result.data && typeof result.data === 'object' ? result.data : {};
    if (Number(result && result.statusCode) >= 200 && Number(result && result.statusCode) < 300 && payload.ok) {
        return payload;
    }
    const error = new Error(payload.message || '云端文件服务暂时不可用');
    error.statusCode = Number(result && result.statusCode) || 500;
    error.code = payload.code || '';
    throw error;
}

async function requestApi(method, path, data, token, timeout = 30000) {
    const app = typeof getApp === 'function' ? getApp() : null;
    const header = token ? { Authorization: 'Bearer ' + token } : {};
    let result;
    if (app && typeof app.callCloudContainer === 'function' && config.CLOUD_RUN_ENV_ID && config.CLOUD_RUN_SERVICE_NAME) {
        try {
            result = await app.callCloudContainer({
                path,
                method,
                data: data || {},
                header,
                timeout,
            });
        } catch (cloudError) {
            if (method !== 'GET') {
                const error = new Error('连接中断，请刷新文件列表确认结果');
                error.code = 'CLOUD_CONTAINER_REQUEST_FAILED';
                throw error;
            }
            result = await httpRequest(method, path, data, token, timeout);
        }
    } else {
        result = await httpRequest(method, path, data, token, timeout);
    }
    return parseResponse(result);
}

async function withSession(task) {
    const token = auth.getAuthToken();
    if (!token) {
        const loginError = new Error('登录状态已过期，请重新登录');
        loginError.statusCode = 401;
        loginError.code = 'LOGIN_REQUIRED';
        throw loginError;
    }
    try {
        return await task(token);
    } catch (error) {
        if (!error || error.statusCode !== 401) throw error;
        const loginError = new Error('登录状态已过期，请重新登录');
        loginError.statusCode = 401;
        loginError.code = 'LOGIN_REQUIRED';
        throw loginError;
    }
}

async function listOrders() {
    const payload = await withSession(function (token) {
        return requestApi('GET', '/api/v1/pdf/orders', {}, token);
    });
    return {
        retentionDays: Number(payload.retentionDays || 5),
        runningTasks: Array.isArray(payload.runningTasks) ? payload.runningTasks : [],
        orders: (Array.isArray(payload.orders) ? payload.orders : []).map(function (order) {
            return Object.assign({}, order, {
                files: (Array.isArray(order.files) ? order.files : []).map(function (file) {
                    return Object.assign({}, file, { url: absoluteUrl(file.url) });
                }),
            });
        }),
    };
}

function downloadFile(url, filename) {
    const extMatch = String(filename || '').match(/\.([a-z0-9]{1,8})$/i);
    const ext = (extMatch && extMatch[1].toLowerCase()) || 'pdf';
    const filePath = wx.env.USER_DATA_PATH + '/qingzhu-cloud-' + Date.now() + '-'
        + Math.random().toString(36).slice(2, 6) + '.' + ext;
    return new Promise(function (resolve, reject) {
        wx.downloadFile({
            url: absoluteUrl(url),
            filePath,
            timeout: 120000,
            success(result) {
                const target = result.filePath || result.tempFilePath;
                if (result.statusCode >= 200 && result.statusCode < 300 && target) {
                    resolve(target);
                    return;
                }
                reject(new Error('文件下载失败或已过期'));
            },
            fail() { reject(new Error('文件下载失败，请稍后重试')); },
        });
    });
}

module.exports = {
    listOrders,
    renameFile(fileId, name) {
        return withSession(async function (token) {
            try {
                return await requestApi('POST', '/api/v1/pdf/files/rename', { fileId, name }, token);
            } catch (error) {
                if (!error || error.code !== 'CLOUD_CONTAINER_REQUEST_FAILED') throw error;
            }
            try {
                return await requestApi('POST', '/api/v1/pdf/files/rename', { fileId, name }, token);
            } catch (retryError) {
                if (!retryError || retryError.code !== 'CLOUD_CONTAINER_REQUEST_FAILED') throw retryError;
                const result = await httpRequest('POST', '/api/v1/pdf/files/rename', { fileId, name }, token);
                return parseResponse(result);
            }
        });
    },
    deleteFiles(fileIds) {
        return withSession(async function (token) {
            let firstError;
            try {
                return await requestApi('POST', '/api/v1/pdf/files/delete', { fileIds }, token);
            } catch (error) {
                if (!error || error.code !== 'CLOUD_CONTAINER_REQUEST_FAILED') throw error;
                firstError = error;
            }
            try {
                return await requestApi('POST', '/api/v1/pdf/files/delete', { fileIds }, token);
            } catch (retryError) {
                const listing = await requestApi('GET', '/api/v1/pdf/orders', {}, token);
                const existingIds = new Set((listing.orders || []).flatMap(function (order) {
                    return (order.files || []).map(function (file) { return file.id; });
                }));
                if (fileIds.length && fileIds.every(function (id) { return !existingIds.has(id); })) {
                    return { deleted: fileIds.length };
                }
                const transportError = retryError || firstError;
                if (transportError && transportError.code === 'CLOUD_CONTAINER_REQUEST_FAILED') {
                    const fallback = await httpRequest('POST', '/api/v1/pdf/files/delete', { fileIds }, token);
                    return parseResponse(fallback);
                }
                throw transportError;
            }
        });
    },
    getPreviewPages(fileId) {
        if (!fileId) return Promise.resolve([]);
        return withSession(async function (token) {
            const payload = await requestApi('GET', '/api/v1/pdf/files/' + encodeURIComponent(fileId) + '/preview-pages', {}, token, 60000);
            const pages = Array.isArray(payload && payload.pages) ? payload.pages : [];
            return pages.map(absoluteUrl);
        });
    },
    getScanProject(fileId) {
        if (!fileId) return Promise.resolve(null);
        return withSession(async function (token) {
            const payload = await requestApi('GET', '/api/v1/pdf/files/' + encodeURIComponent(fileId) + '/project', {}, token, 30000);
            return payload && payload.project ? payload.project : null;
        });
    },
    saveScanProject(fileId, project, assets) {
        if (!fileId) return Promise.resolve(null);
        return withSession(async function (token) {
            return requestApi('POST', '/api/v1/pdf/files/' + encodeURIComponent(fileId) + '/project', {
                project: project || {},
                assets: Array.isArray(assets) ? assets : [],
            }, token, 60000);
        });
    },
    scanAssetUrl(fileId, assetKey) {
        return absoluteUrl('/api/v1/pdf/files/' + encodeURIComponent(fileId) + '/project-assets/' + encodeURIComponent(assetKey));
    },
    downloadFile,
    absoluteUrl,
};

const orderApi = require('../wallet/order-api');
const fileFilter = require('./file-filter');
const scanProjects = require('./scan-projects');

function appInstance() {
    return typeof getApp === 'function' ? getApp() : null;
}

function openProject(paths, title, project) {
    const app = appInstance();
    if (!app || !app.globalData || !paths.length) return false;
    app.globalData.pendingPages = paths;
    app.globalData.pendingScanProject = project || null;
    wx.navigateTo({
        url: '/pages/editor/editor?mode=project&title=' + encodeURIComponent(title || '扫描文档'),
        fail() { wx.showToast({ title: '无法打开编辑器', icon: 'none' }); },
    });
    return true;
}

function findProjectForFile(file, filename) {
    return scanProjects.findProject(filename)
        || (file && file.id ? scanProjects.findProject(file.id) : null)
        || (file && file.fileId ? scanProjects.findProject(file.fileId) : null)
        || (file && file.cloudFileId ? scanProjects.findProject(file.cloudFileId) : null)
        || (file && file.orderId ? scanProjects.findProject(file.orderId) : null)
        || (file && file.orderTitle ? scanProjects.findProject(file.orderTitle) : null);
}

function previewUrlExtension(url) {
    const match = String(url || '').match(/\.([a-z0-9]{2,6})(?:$|[?#])/i);
    const ext = match ? match[1].toLowerCase() : '';
    return /^(?:jpe?g|png|webp|bmp)$/i.test(ext) ? ext : 'png';
}

function openProjectRecord(project, filename) {
    const paths = (project.pages || [])
        .map(function (page) { return page && (page.sourcePath || page.path); })
        .filter(Boolean);
    if (!paths.length) return false;
    const title = project.docTitle || String(filename || project.name || '扫描文档').replace(/\.[a-z0-9]+$/i, '');
    return openProject(paths, title, project);
}

async function hydrateCloudProject(cloudFileId, rawProject, filename) {
    if (!rawProject || !Array.isArray(rawProject.pages) || !rawProject.pages.length) return null;
    const assetKeys = new Set();
    rawProject.pages.forEach(function (page) {
        if (page && page.cloudAssetKey) assetKeys.add(page.cloudAssetKey);
    });
    const state = rawProject.state && typeof rawProject.state === 'object' ? rawProject.state : {};
    (Array.isArray(state.placedStamps) ? state.placedStamps : []).forEach(function (st) {
        if (st && st.cloudAssetKey) assetKeys.add(st.cloudAssetKey);
    });
    if (state.crossPageStamp && state.crossPageStamp.cloudAssetKey) {
        assetKeys.add(state.crossPageStamp.cloudAssetKey);
    }
    (Array.isArray(state.placedStrokes) ? state.placedStrokes : []).forEach(function (sk) {
        if (sk && sk.cloudAssetKey) assetKeys.add(sk.cloudAssetKey);
    });
    (Array.isArray(state.placedMosaics) ? state.placedMosaics : []).forEach(function (ms) {
        if (ms && ms.cloudAssetKey) assetKeys.add(ms.cloudAssetKey);
    });

    const assetMap = Object.create(null);
    const keys = Array.from(assetKeys);
    await Promise.all(keys.map(async function (key) {
        const url = typeof orderApi.scanAssetUrl === 'function'
            ? orderApi.scanAssetUrl(cloudFileId, key)
            : ('/api/v1/pdf/files/' + encodeURIComponent(cloudFileId) + '/project-assets/' + encodeURIComponent(key));
        const ext = previewUrlExtension(key);
        try {
            const localPath = await orderApi.downloadFile(url, 'asset-' + key.replace(/[^a-zA-Z0-9._-]/g, '_') + '.' + ext);
            if (localPath) assetMap[key] = localPath;
        } catch {
            // skip missing asset
        }
    }));

    const pages = rawProject.pages.map(function (page) {
        if (!page) return null;
        if (page.isBlank) return Object.assign({}, page);
        const localPath = page.cloudAssetKey ? assetMap[page.cloudAssetKey] : '';
        if (!localPath) return null;
        return Object.assign({}, page, {
            sourcePath: localPath,
            processedPath: '',
            path: localPath,
        });
    }).filter(Boolean);
    if (!pages.length) return null;

    const hydratedState = Object.assign({}, state);
    if (Array.isArray(state.placedStamps)) {
        hydratedState.placedStamps = state.placedStamps.map(function (st) {
            if (!st) return null;
            const path = st.cloudAssetKey ? (assetMap[st.cloudAssetKey] || st.path) : st.path;
            return path ? Object.assign({}, st, { path }) : null;
        }).filter(Boolean);
    }
    if (state.crossPageStamp) {
        const cPath = state.crossPageStamp.cloudAssetKey
            ? (assetMap[state.crossPageStamp.cloudAssetKey] || state.crossPageStamp.path)
            : state.crossPageStamp.path;
        hydratedState.crossPageStamp = cPath ? Object.assign({}, state.crossPageStamp, { path: cPath }) : null;
    }
    if (Array.isArray(state.placedStrokes)) {
        hydratedState.placedStrokes = state.placedStrokes.map(function (sk) {
            if (!sk) return null;
            const previewUrl = sk.cloudAssetKey ? (assetMap[sk.cloudAssetKey] || sk.previewUrl || '') : (sk.previewUrl || '');
            return Object.assign({}, sk, { previewUrl });
        }).filter(Boolean);
    }
    if (Array.isArray(state.placedMosaics)) {
        hydratedState.placedMosaics = state.placedMosaics.map(function (ms) {
            if (!ms) return null;
            const previewUrl = ms.cloudAssetKey ? (assetMap[ms.cloudAssetKey] || ms.previewUrl || '') : (ms.previewUrl || '');
            return Object.assign({}, ms, { previewUrl });
        }).filter(Boolean);
    }

    return Object.assign({}, rawProject, {
        name: rawProject.name || filename,
        docTitle: rawProject.docTitle || String(filename || '').replace(/\.[a-z0-9]+$/i, '') || '扫描文档',
        cloudFileId,
        pages,
        state: hydratedState,
    });
}

async function openScannedFile(file) {
    if (!file) return false;
    const filename = String(file.filename || file.name || '');
    const extension = fileFilter.getExtension(filename, file.extension || '');
    const cloudFileId = !file.isLocal ? String(file.fileId || file.id || '') : '';
    const title = filename.replace(/\.[a-z0-9]+$/i, '') || '扫描文档';

    // 云端图片文件：直接从云端下载最新图片打开编辑器，不读本地缓存
    if (fileFilter.IMAGE_EXTENSIONS.includes(extension)) {
        let path = !cloudFileId ? (file.localPath || '') : '';
        if (!path && file.url) {
            if (typeof wx.showLoading === 'function') wx.showLoading({ title: '正在加载', mask: true });
            try {
                path = await orderApi.downloadFile(file.url, filename || ('image.' + extension));
            } catch (error) {
                if (typeof wx.hideLoading === 'function') wx.hideLoading();
                wx.showToast({ title: error.message || '文件下载失败', icon: 'none' });
                return false;
            }
            if (typeof wx.hideLoading === 'function') wx.hideLoading();
        }
        if (!path) return false;
        return openProject([path], title || '扫描图片', cloudFileId ? { cloudFileId } : null);
    }

    // 云端扫描 PDF：优先拉取云端可编辑工程（含原图与全部可编辑标注/拼页），无工程时降级拉取预览页
    if (cloudFileId) {
        if (typeof wx.showLoading === 'function') wx.showLoading({ title: '正在加载', mask: true });
        try {
            if (typeof orderApi.getScanProject === 'function') {
                const cloudProject = await orderApi.getScanProject(cloudFileId).catch(function () { return null; });
                if (cloudProject) {
                    const hydrated = await hydrateCloudProject(cloudFileId, cloudProject, filename);
                    if (hydrated) {
                        if (typeof wx.hideLoading === 'function') wx.hideLoading();
                        return openProjectRecord(hydrated, filename);
                    }
                }
            }
            if (typeof orderApi.getPreviewPages === 'function') {
                const previewUrls = await orderApi.getPreviewPages(cloudFileId);
                if (Array.isArray(previewUrls) && previewUrls.length) {
                    const downloadedPaths = [];
                    for (let i = 0; i < previewUrls.length; i += 1) {
                        const url = previewUrls[i];
                        if (!url) continue;
                        const ext = previewUrlExtension(url);
                        const localPath = await orderApi.downloadFile(url, 'scan-page-' + (i + 1) + '.' + ext);
                        if (localPath) downloadedPaths.push(localPath);
                    }
                    if (typeof wx.hideLoading === 'function') wx.hideLoading();
                    if (downloadedPaths.length) {
                        return openProject(downloadedPaths, title, { cloudFileId });
                    }
                } else if (typeof wx.hideLoading === 'function') {
                    wx.hideLoading();
                }
            } else if (typeof wx.hideLoading === 'function') {
                wx.hideLoading();
            }
        } catch (error) {
            if (typeof wx.hideLoading === 'function') wx.hideLoading();
        }
    }

    // 纯本地文件（无云端 ID）兜底
    if (file.isLocal) {
        const project = findProjectForFile(file, filename);
        if (project && Array.isArray(project.pages) && project.pages.length) {
            return openProjectRecord(project, filename);
        }
    }

    wx.showToast({ title: '该文档暂无可编辑原图，请重新扫描', icon: 'none' });
    return false;
}

module.exports = { openScannedFile };

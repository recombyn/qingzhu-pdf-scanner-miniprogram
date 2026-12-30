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

    // 云端扫描 PDF：直接拉取云端最新页面进入编辑器，不使用本地工程缓存
    if (cloudFileId && typeof orderApi.getPreviewPages === 'function') {
        if (typeof wx.showLoading === 'function') wx.showLoading({ title: '正在加载', mask: true });
        try {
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

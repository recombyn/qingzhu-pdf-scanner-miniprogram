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
        || (file && file.orderId ? scanProjects.findProject(file.orderId) : null);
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
    const project = findProjectForFile(file, filename);
    if (project && Array.isArray(project.pages) && project.pages.length) {
        return openProjectRecord(project, filename);
    }
    const extension = fileFilter.getExtension(filename, file.extension || '');
    if (fileFilter.IMAGE_EXTENSIONS.includes(extension)) {
        let path = file.localPath || '';
        if (!path && file.url) {
            wx.showLoading({ title: '正在准备编辑', mask: true });
            try {
                path = await orderApi.downloadFile(file.url, filename || ('image.' + extension));
            } catch (error) {
                wx.hideLoading();
                wx.showToast({ title: error.message || '文件下载失败', icon: 'none' });
                return false;
            }
            wx.hideLoading();
        }
        if (!path) return false;
        return openProject([path], filename.replace(/\.[a-z0-9]+$/i, '') || '扫描图片', null);
    }
    // 旧扫描件没有留存原图工程时，至少允许在编辑器中打开 PDF 继续查看/导出，而不是把入口点死。
    if (extension === 'pdf' && (scanProjects.isScanCategory(file.category) || file.url || file.localPath)) {
        return openPdfFile(file);
    }
    wx.showToast({ title: '该扫描文档暂无可编辑的原图，请重新扫描', icon: 'none' });
    return false;
}

async function openPdfFile(file) {
    if (!file) return false;
    const filename = String(file.filename || file.name || '');
    const project = findProjectForFile(file, filename);
    if (project && Array.isArray(project.pages) && project.pages.length) {
        return openProjectRecord(project, filename);
    }
    let path = file.localPath || '';
    if (!path && file.url) {
        wx.showLoading({ title: '正在打开 PDF', mask: true });
        try {
            path = await orderApi.downloadFile(file.url, filename || 'document.pdf');
        } catch (error) {
            wx.hideLoading();
            wx.showToast({ title: error.message || '文件下载失败', icon: 'none' });
            return false;
        }
        wx.hideLoading();
    }
    if (!path) return false;
    const app = appInstance();
    if (!app || !app.globalData) return false;
    app.globalData.pendingScanProject = null;
    app.globalData.pendingPdf = {
        name: filename || '文档.pdf',
        path,
        size: Number(file.size || 0),
    };
    const title = (filename || 'PDF 文档').replace(/\.pdf$/i, '');
    wx.navigateTo({
        url: '/pages/editor/editor?mode=pdf&title=' + encodeURIComponent(title),
        fail() { wx.showToast({ title: '无法打开编辑器', icon: 'none' }); },
    });
    return true;
}

module.exports = { openScannedFile, openPdfFile };

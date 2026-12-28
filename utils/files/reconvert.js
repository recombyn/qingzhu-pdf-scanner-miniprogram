const fileFilter = require('./file-filter');
const filesStore = require('./files');
const orderApi = require('../wallet/order-api');
const pdfTools = require('../pdf/pdf-tool-registry');
const convertQueue = require('./convert-queue');

function withoutExtension(name) {
    return String(name || '').replace(/\.[a-z0-9]{1,10}$/i, '').toLowerCase();
}

function matchesToolFile(tool, file) {
    const name = file.name || file.filename || '';
    const extension = fileFilter.getExtension(name, file.extension || '');
    return tool.extensions.includes(extension);
}

function findSourceFile(tool, file) {
    const category = file.category || tool.label;
    const name = file.name || file.filename || '';
    const stem = withoutExtension(name);
    const savedSource = filesStore.readFiles().find(function (record) {
        return record.isSource
            && record.category === category
            && withoutExtension(record.name) === stem
            && matchesToolFile(tool, record);
    });
    if (savedSource) {
        return {
            name: savedSource.name,
            path: savedSource.filePath,
            size: savedSource.size,
            existingFile: true,
            localFileId: savedSource.id,
            isLocal: true,
        };
    }

    const task = convertQueue.getTasks().find(function (item) {
        return item.category === category
            && item.retryState
            && item.files.some(function (output) {
                return withoutExtension(output.name) === stem;
            });
    });
    if (!task) return null;
    const retryState = task.retryState;
    const candidates = Array.isArray(retryState.files) && retryState.files.length
        ? retryState.files
        : [retryState.selectedFile].filter(Boolean);
    const source = candidates.find(function (candidate) { return matchesToolFile(tool, candidate); });
    return source || null;
}

async function openWithFile(toolKey, file) {
    const tool = pdfTools.getTool(toolKey);
    if (!tool || !file) return false;

    const source = matchesToolFile(tool, file) ? file : findSourceFile(tool, file);
    if (!source) {
        wx.showToast({ title: '未找到可重新转换的原始文件', icon: 'none' });
        return false;
    }
    const extension = String(source.extension || '').toLowerCase();
    const name = String(source.name || source.filename || (extension ? '文档.' + extension : '文档'));
    const sourcePath = source.localPath || source.filePath || source.path || '';
    const checked = fileFilter.filterPickedFiles([{
        name,
        path: sourcePath || source.url || '',
        size: Number(source.size || 0),
    }], tool.extensions);
    if (!checked.valid.length) {
        const message = checked.rejectedSize.length
            ? '单个文件不能超过 25MB'
            : '仅支持 ' + checked.allowedLabel + ' 格式文件';
        wx.showToast({ title: message, icon: 'none' });
        return false;
    }

    let path = sourcePath;
    let temporary = false;
    if (!path) {
        if (!source.url) {
            wx.showToast({ title: '文件地址无效', icon: 'none' });
            return false;
        }
        wx.showLoading({ title: '正在准备文件', mask: true });
        try {
            path = await orderApi.downloadFile(source.url, name);
            temporary = true;
        } catch (error) {
            wx.showToast({ title: error && error.message || '文件下载失败', icon: 'none' });
            return false;
        } finally {
            wx.hideLoading();
        }
    }

    const app = typeof getApp === 'function' ? getApp() : null;
    if (!app || !app.globalData) {
        if (temporary) removeTemporaryFile(path);
        wx.showToast({ title: '无法准备转换文件，请重试', icon: 'none' });
        return false;
    }
    const isLocal = Boolean(source.isLocal || file.isLocal || file.isSource);
    app.globalData.pendingPdfFile = {
        name,
        path,
        size: Number(source.size || 0),
        localFileId: source.localFileId || (isLocal ? source.id : ''),
        fileId: source.fileId || (!isLocal ? source.id : ''),
        url: source.url || '',
        isLocal,
        existingFile: Boolean(
            source.existingFile || isLocal || (source === file && file.id)
        ),
    };
    wx.navigateTo({
        url: '/pages/pdf/pdf?mode=' + toolKey + '&prefilled=1',
        fail() {
            app.globalData.pendingPdfFile = null;
            if (temporary) removeTemporaryFile(path);
            wx.showToast({ title: '无法打开转换页面', icon: 'none' });
        },
    });
    return true;
}

function removeTemporaryFile(filePath) {
    if (typeof wx.getFileSystemManager !== 'function') return;
    wx.getFileSystemManager().unlink({ filePath, fail() {} });
}

module.exports = { openWithFile, findSourceFile };

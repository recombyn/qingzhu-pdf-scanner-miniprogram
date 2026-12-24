const previewFile = require('../../utils/files/file-preview');
const orderApi = require('../../utils/wallet/order-api');
const fileEditor = require('../../utils/files/file-editor');
const scanProjects = require('../../utils/files/scan-projects');
const downloadToLocalFile = require('../../utils/files/file-download');
const filesStore = require('../../utils/files/files');

const DETAIL_CACHE_KEY = 'qingzhu_active_pdf_file_detail';
const IMAGE_RE = /\.(?:jpe?g|png|webp|bmp|gif)$/i;

function isImageFile(file) {
    if (!file) return false;
    return IMAGE_RE.test(String(file.filename || '')) || String(file.contentType || '').startsWith('image/');
}

Page({
    data: {
        file: {},
        isImage: false,
        canEdit: false,
        previewImages: [],
        loadingPreview: false,
        currentPage: 0,
        busy: false,
    },

    onLoad() {
        let file = null;
        try {
            file = wx.getStorageSync(DETAIL_CACHE_KEY) || null;
        } catch {
            file = null;
        }
        if (file) this.applyFile(file);
        const channel = typeof this.getOpenerEventChannel === 'function' ? this.getOpenerEventChannel() : null;
        if (channel && typeof channel.on === 'function') {
            channel.on('file', (incoming) => {
                if (incoming) this.applyFile(incoming);
            });
        }
    },

    async applyFile(file) {
        const normalized = Object.assign({}, file, {
            filename: file.filename || file.name || '未命名文件',
        });
        const isImg = isImageFile(normalized);
        const canEdit = scanProjects.isScanFile(normalized.filename, normalized.category || '', normalized.orderTitle || '');
        wx.setNavigationBarTitle({ title: normalized.filename });

        let previewImages = [];
        if (isImg) {
            if (normalized.localPath) {
                previewImages = [normalized.localPath];
            } else if (normalized.url) {
                previewImages = [normalized.url];
            }
        } else {
            try {
                const project = scanProjects.findProject(normalized.filename)
                    || scanProjects.findProject(normalized.id)
                    || scanProjects.findProject(normalized.orderTitle);
                if (project && Array.isArray(project.pages) && project.pages.length) {
                    previewImages = project.pages
                        .map(p => (p && (p.displayPath || p.path || p.processedPath || p.sourcePath)) || '')
                        .filter(Boolean);
                }
            } catch {
                // ignore local project lookup errors
            }
        }

        this.setData({
            file: normalized,
            isImage: isImg,
            canEdit,
            previewImages,
            loadingPreview: !isImg && !previewImages.length && Boolean(normalized.id && !normalized.isLocal),
            currentPage: 0,
        });

        // For cloud image files without localPath, download to temp path so image renders reliably with auth headers
        if (isImg && !normalized.localPath && normalized.url) {
            try {
                const saved = await downloadToLocalFile(normalized, normalized.category || '');
                if (saved && saved.localPath) {
                    this.setData({
                        file: Object.assign({}, normalized, saved),
                        previewImages: [saved.localPath],
                    });
                }
            } catch {
                // keep remote URL fallback
            }
        } else if (!isImg && !previewImages.length && normalized.id && !normalized.isLocal) {
            try {
                const pages = await orderApi.getPreviewPages(normalized.id);
                if (Array.isArray(pages) && pages.length) {
                    this.setData({ previewImages: pages, loadingPreview: false });
                    return;
                }
            } catch {
                // fall back to document card tap-to-open
            }
            this.setData({ loadingPreview: false });
        }
    },

    onPreviewPage(event) {
        const index = Number(event.currentTarget.dataset.index || 0);
        if (!this.data.previewImages.length) return;
        wx.previewImage({
            urls: this.data.previewImages,
            current: this.data.previewImages[index] || this.data.previewImages[0],
        });
    },

    onSwiperChange(event) {
        this.setData({ currentPage: Number(event.detail.current || 0) });
    },

    onPreview() {
        const file = this.data.file;
        if (!file || this.data.busy) return;
        if (this.data.previewImages.length) {
            wx.previewImage({
                urls: this.data.previewImages,
                current: this.data.previewImages[this.data.currentPage] || this.data.previewImages[0],
            });
            return;
        }
        previewFile(this, file);
    },

    onEdit() {
        if (!this.data.canEdit || this.data.busy) return;
        fileEditor.openScannedFile(this.data.file);
    },

    async onDownload() {
        const file = this.data.file;
        if (!file || this.data.busy) return;
        this.setData({ busy: true });
        wx.showLoading({ title: '正在下载', mask: true });
        try {
            const saved = await downloadToLocalFile(file, file.category || '');
            this.setData({ file: saved });
            if (this.data.isImage && saved.localPath) {
                await new Promise((resolve, reject) => {
                    wx.saveImageToPhotosAlbum({
                        filePath: saved.localPath,
                        success: resolve,
                        fail: reject,
                    });
                });
                wx.hideLoading();
                wx.showToast({ title: '已保存到相册', icon: 'success' });
            } else {
                wx.hideLoading();
                wx.showToast({ title: '已保存到本地文件', icon: 'success' });
            }
        } catch (error) {
            wx.hideLoading();
            wx.showToast({ title: (error && error.message) || '下载失败，请稍后重试', icon: 'none' });
        } finally {
            this.setData({ busy: false });
        }
    },

    async onShare() {
        const file = this.data.file;
        if (!file || this.data.busy) return;
        this.setData({ busy: true });
        wx.showLoading({ title: '准备分享', mask: true });
        try {
            const saved = file.localPath ? file : await downloadToLocalFile(file, file.category || '');
            wx.hideLoading();
            if (this.data.isImage && typeof wx.showShareImageMenu === 'function') {
                wx.showShareImageMenu({
                    path: saved.localPath,
                    fail(err) {
                        if (err && /cancel/i.test(String(err.errMsg || ''))) return;
                        wx.previewImage({ urls: [saved.localPath], current: saved.localPath });
                    },
                });
            } else if (typeof wx.shareFileMessage === 'function') {
                wx.shareFileMessage({
                    filePath: saved.localPath,
                    fileName: saved.filename,
                    fail(err) {
                        if (err && /cancel/i.test(String(err.errMsg || ''))) return;
                        wx.showToast({ title: '分享失败，请重试', icon: 'none' });
                    },
                });
            } else {
                wx.showToast({ title: '当前环境不支持直接分享文件', icon: 'none' });
            }
        } catch (error) {
            wx.hideLoading();
            wx.showToast({ title: (error && error.message) || '分享失败，请重试', icon: 'none' });
        } finally {
            this.setData({ busy: false });
        }
    },

    onRename() {
        const file = this.data.file;
        if (!file || !file.id || this.data.busy) return;
        const stem = String(file.filename || '').replace(/\.[a-z0-9]{1,12}$/i, '');
        const extMatch = String(file.filename || '').match(/\.[a-z0-9]{1,12}$/i);
        wx.showModal({
            title: '重命名',
            editable: true,
            content: stem,
            placeholderText: '请输入文件名，无需填写扩展名',
            confirmText: '保存',
            confirmColor: '#20866E',
            success: async ({ confirm, content }) => {
                if (!confirm) return;
                const name = String(content || '').trim();
                if (!name || /[\\/:*?"<>|\x00-\x1f\x7f]|[.]$/.test(name)) {
                    wx.showToast({ title: '请输入有效的文件名', icon: 'none' });
                    return;
                }
                if (name === stem) return;
                const nextName = name + (extMatch ? extMatch[0] : '');
                wx.showLoading({ title: '保存中', mask: true });
                try {
                    await orderApi.renameFile(file.id, nextName);
                    const updated = Object.assign({}, file, { filename: nextName });
                    try { wx.setStorageSync(DETAIL_CACHE_KEY, updated); } catch {}
                    wx.setNavigationBarTitle({ title: nextName });
                    this.setData({ file: updated });
                    wx.hideLoading();
                    wx.showToast({ title: '已重命名', icon: 'success' });
                } catch (err) {
                    wx.hideLoading();
                    wx.showToast({ title: (err && err.message) || '重命名失败', icon: 'none' });
                }
            },
        });
    },

    onDelete() {
        const file = this.data.file;
        if (!file || !file.id || this.data.busy) return;
        wx.showModal({
            title: '删除文件',
            content: '删除后无法恢复，确定删除该文件吗？',
            confirmColor: '#E04B4B',
            success: async ({ confirm }) => {
                if (!confirm) return;
                wx.showLoading({ title: '删除中', mask: true });
                try {
                    await orderApi.deleteFiles([file.id]);
                    if (filesStore && typeof filesStore.removeById === 'function') {
                        filesStore.removeById(file.id);
                    }
                    try { wx.removeStorageSync(DETAIL_CACHE_KEY); } catch {}
                    wx.hideLoading();
                    wx.showToast({ title: '已删除', icon: 'success' });
                    setTimeout(() => wx.navigateBack(), 400);
                } catch (err) {
                    wx.hideLoading();
                    wx.showToast({ title: (err && err.message) || '删除失败', icon: 'none' });
                }
            },
        });
    },
});

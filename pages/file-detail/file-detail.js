const previewFile = require('../../utils/files/file-preview');
const orderApi = require('../../utils/wallet/order-api');
const fileEditor = require('../../utils/files/file-editor');
const scanProjects = require('../../utils/files/scan-projects');
const downloadToLocalFile = require('../../utils/files/file-download');
const filesStore = require('../../utils/files/files');
const fileFilter = require('../../utils/files/file-filter');
const pdfTools = require('../../utils/pdf/pdf-tool-registry');
const reconvert = require('../../utils/files/reconvert');

const DETAIL_CACHE_KEY = 'qingzhu_active_pdf_file_detail';
const IMAGE_RE = /\.(?:jpe?g|png|webp|bmp|gif)$/i;
const PREVIEW_URL_CACHE = new Map();

function isImageFile(file) {
    if (!file) return false;
    return IMAGE_RE.test(String(file.filename || '')) || String(file.contentType || '').startsWith('image/');
}

function convertSheetTitleForExtension(ext) {
    if (ext === 'pdf') return 'PDF 转换';
    if (ext === 'doc' || ext === 'docx') return 'Word 转换';
    if (ext === 'xls' || ext === 'xlsx') return 'Excel 转换';
    if (ext === 'ppt' || ext === 'pptx') return 'PPT 转换';
    if (['jpg', 'jpeg', 'png', 'webp'].includes(ext)) return '图片转换';
    if (ext) return ext.toUpperCase() + ' 转换';
    return '文件转换';
}

function monoIconForTool(item) {
    const iconPath = String((item && item.icon) || '');
    const match = iconPath.match(/\/([^/]+\.svg)$/);
    if (match) return '/assets/icons/mono-' + match[1];
    return '/assets/icons/menu-reconvert.svg';
}

Page({
    data: {
        file: {},
        isImage: false,
        canEdit: false,
        canReconvert: false,
        toolKey: '',
        convertTools: [],
        convertSheetTitle: '文件转换',
        convertVisible: false,
        previewImages: [],
        loadingPreview: false,
        currentPage: 0,
        busy: false,
        moreVisible: false,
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

    onShow() {
        const app = typeof getApp === 'function' ? getApp() : null;
        if (app && app.globalData) {
            app.globalData.onScanPreviewUpdated = (payload) => {
                this.applyPreviewUpdate(payload);
            };
            if (app.globalData.latestScanPreview) {
                this.applyPreviewUpdate(app.globalData.latestScanPreview);
            }
        }
        if (this.data.file && this.data.file.filename && !this.data.isImage) {
            this.refreshLocalProjectPreview();
        }
    },

    onUnload() {
        const app = typeof getApp === 'function' ? getApp() : null;
        if (app && app.globalData && app.globalData.onScanPreviewUpdated) {
            app.globalData.onScanPreviewUpdated = null;
        }
    },

    matchesFile(payload) {
        const file = this.data.file;
        if (!file || !payload || !Array.isArray(payload.pages) || !payload.pages.length) return false;
        if (payload.fileId && file.id && payload.fileId === file.id) return true;
        const norm = v => String(v || '').trim().toLowerCase().replace(/\.[a-z0-9]{1,10}$/i, '').replace(/\s+/g, '');
        const targets = [norm(file.filename), norm(file.orderTitle)].filter(Boolean);
        return (payload.names || []).some(n => targets.includes(norm(n)));
    },

    applyPreviewUpdate(payload) {
        if (!this.matchesFile(payload)) return;
        const cloudFileId = (this.data.file && (this.data.file.fileId || this.data.file.id)) || '';
        if (cloudFileId) PREVIEW_URL_CACHE.delete(cloudFileId);
        this.setData({
            previewImages: payload.pages.slice(),
            loadingPreview: false,
        });
    },

    refreshLocalProjectPreview() {
        const file = this.data.file;
        if (!file || !this.data.canEdit) return;
        try {
            const project = scanProjects.findProject(file.filename)
                || scanProjects.findProject(file.id)
                || scanProjects.findProject(file.orderTitle);
            if (!project) return;
            const nextImages = (Array.isArray(project.previewPaths) && project.previewPaths.length)
                ? project.previewPaths.slice()
                : (Array.isArray(project.pages) ? project.pages
                    .map(p => (p && (p.displayPath || p.path || p.processedPath || p.sourcePath)) || '')
                    .filter(Boolean) : []);
            if (nextImages.length) {
                this.setData({ previewImages: nextImages, loadingPreview: false });
            }
        } catch {
            // ignore
        }
    },

    async applyFile(file) {
        const cloudFileId = file.fileId || file.id || '';
        const normalized = Object.assign({}, file, {
            id: cloudFileId || file.id || '',
            fileId: cloudFileId,
            filename: file.filename || file.name || '未命名文件',
        });
        const applyKey = (normalized.id || '') + '|' + normalized.filename;
        if (this._appliedKey === applyKey && (this.data.previewImages.length || this.data.loadingPreview)) {
            return;
        }
        this._appliedKey = applyKey;
        if (!normalized.filePath && !normalized.localPath) {
            try {
                const localList = filesStore.listFiles ? filesStore.listFiles() : [];
                const matchedLocal = localList.find(item => item && item.filePath && (
                    (normalized.id && (item.id === normalized.id || item.cloudFileId === normalized.id))
                    || (normalized.filename && item.name === normalized.filename)
                ));
                if (matchedLocal && matchedLocal.filePath) {
                    normalized.filePath = matchedLocal.filePath;
                    normalized.localPath = matchedLocal.filePath;
                }
            } catch {
                // ignore
            }
        }
        this.prefetchLocalFile(normalized);
        const isImg = isImageFile(normalized);
        const canEdit = scanProjects.isScanFile(normalized.filename, normalized.category || '', normalized.orderTitle || '');
        const category = normalized.category || '';
        const matchedTool = normalized.toolKey
            ? pdfTools.getTool(normalized.toolKey)
            : pdfTools.getToolByCategory(category);
        const toolKey = !canEdit && matchedTool && category !== '文档扫描' ? matchedTool.key : '';
        const canReconvert = Boolean(toolKey);
        const fileExt = fileFilter.getExtension(normalized.filename, normalized.extension || normalized.url || '');
        const matchedTools = typeof pdfTools.getToolsForExtension === 'function'
            ? pdfTools.getToolsForExtension(fileExt)
            : [];
        const convertTools = [];
        if (canReconvert && !canEdit) {
            convertTools.push({
                key: '__reconvert__',
                label: '重新转换',
                icon: '/assets/icons/menu-reconvert.svg',
            });
        }
        matchedTools.forEach(item => {
            if (canReconvert && item.key === toolKey) return;
            convertTools.push({
                key: item.key,
                label: item.label,
                icon: monoIconForTool(item),
            });
        });
        const convertSheetTitle = convertSheetTitleForExtension(fileExt);
        wx.setNavigationBarTitle({ title: normalized.filename });

        let previewImages = [];
        if (isImg) {
            if (normalized.localPath) {
                previewImages = [normalized.localPath];
            } else if (normalized.url) {
                previewImages = [normalized.url];
            }
        } else if (cloudFileId && PREVIEW_URL_CACHE.has(cloudFileId)) {
            previewImages = PREVIEW_URL_CACHE.get(cloudFileId).slice();
        } else if (canEdit) {
            try {
                const project = scanProjects.findProject(normalized.filename)
                    || scanProjects.findProject(normalized.id)
                    || scanProjects.findProject(normalized.orderTitle);
                if (project && Array.isArray(project.previewPaths) && project.previewPaths.length) {
                    previewImages = project.previewPaths.slice();
                } else if (project && Array.isArray(project.pages) && project.pages.length) {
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
            canReconvert,
            toolKey,
            convertTools,
            convertSheetTitle,
            convertVisible: false,
            previewImages,
            loadingPreview: !isImg && !previewImages.length && Boolean(normalized.id && !normalized.isLocal),
            currentPage: 0,
        });

        // For cloud image files without localPath, download to temp path so image renders reliably with auth headers
        if (isImg && !(normalized.filePath || normalized.localPath) && normalized.url) {
            try {
                const saved = await downloadToLocalFile(normalized, normalized.category || '');
                const localPath = saved && (saved.filePath || saved.localPath);
                if (localPath) {
                    this.setData({
                        file: Object.assign({}, normalized, saved, { filePath: localPath, localPath }),
                        previewImages: [localPath],
                    });
                }
            } catch {
                // keep remote URL fallback
            }
        } else if (!isImg && !previewImages.length && cloudFileId && !normalized.isLocal) {
            try {
                const pages = await orderApi.getPreviewPages(cloudFileId);
                if (Array.isArray(pages) && pages.length) {
                    PREVIEW_URL_CACHE.set(cloudFileId, pages.slice());
                    this.setData({ previewImages: pages, loadingPreview: false });
                    return;
                }
            } catch (err) {
                console.warn('[file-detail] preview-pages failed:', err && err.message || err);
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
        if (this.data.isImage && this.data.previewImages.length) {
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

    async onReconvert() {
        const toolKey = this.data.toolKey;
        const file = this.data.file;
        if (!toolKey || !pdfTools.getTool(toolKey) || !file || this.data.busy) return;
        this.setData({ busy: true });
        try {
            await reconvert.openWithFile(toolKey, file);
        } finally {
            this.setData({ busy: false });
        }
    },

    async onDownload() {
        const file = this.data.file;
        if (!file || this.data.busy) return;
        this.setData({ busy: true });
        wx.showLoading({ title: '正在下载', mask: true });
        try {
            const saved = await downloadToLocalFile(file, file.category || '');
            const localPath = saved && (saved.filePath || saved.localPath);
            const nextFile = Object.assign({}, file, saved, { filePath: localPath, localPath });
            this.setData({ file: nextFile });
            if (this.data.isImage && localPath) {
                await new Promise((resolve, reject) => {
                    wx.saveImageToPhotosAlbum({
                        filePath: localPath,
                        success: resolve,
                        fail: reject,
                    });
                });
                wx.hideLoading();
                wx.showToast({ title: '已保存到相册', icon: 'success' });
            } else {
                wx.hideLoading();
                if (localPath && typeof wx.openDocument === 'function') {
                    wx.openDocument({
                        filePath: localPath,
                        showMenu: true,
                        fail() {
                            wx.showToast({ title: '已保存到本地', icon: 'success' });
                        },
                    });
                } else {
                    wx.showToast({ title: '已保存到本地', icon: 'success' });
                }
            }
        } catch (error) {
            wx.hideLoading();
            wx.showToast({ title: (error && error.message) || '下载失败，请稍后重试', icon: 'none' });
        } finally {
            this.setData({ busy: false });
        }
    },

    prefetchLocalFile(file) {
        if (!file || file.filePath || file.localPath || (!file.url && !file.id && !file.fileId)) return;
        const targetId = file.id || file.fileId || file.filename || '';
        if (this._prefetchKey === targetId) return;
        this._prefetchKey = targetId;
        this._prefetchPromise = downloadToLocalFile(file, file.category || '').then((saved) => {
            const localPath = saved && (saved.filePath || saved.localPath);
            if (!localPath) return '';
            const cur = this.data.file || {};
            if ((cur.id || cur.fileId || cur.filename || '') === targetId) {
                this.setData({ file: Object.assign({}, cur, saved, { filePath: localPath, localPath }) });
            }
            return localPath;
        }).catch(() => '').finally(() => {
            if (this._prefetchKey === targetId) this._prefetchPromise = null;
        });
    },

    invokeShare(localPath, fileName) {
        if (typeof wx.shareFileMessage === 'function') {
            wx.shareFileMessage({
                filePath: localPath,
                fileName,
                fail(err) {
                    const msg = String((err && err.errMsg) || '');
                    if (/cancel/i.test(msg)) return;
                    console.warn('[file-detail] shareFileMessage fail:', msg);
                    if (/tap|gesture/i.test(msg)) {
                        wx.showToast({ title: '文件已准备就绪，请再次点击分享', icon: 'none' });
                        return;
                    }
                    if (/not supported|not implemented|platform/i.test(msg)) {
                        wx.showToast({ title: '开发者工具暂不支持转发，请用真机预览', icon: 'none' });
                        return;
                    }
                    wx.showToast({ title: '分享失败，请重试', icon: 'none' });
                },
            });
            return;
        }
        wx.showToast({ title: '当前环境不支持直接分享文件', icon: 'none' });
    },

    async onShare() {
        const file = this.data.file;
        if (!file || this.data.busy) return;
        const existingPath = file.filePath || file.localPath || '';
        const fileName = file.filename || file.name || '文档';
        if (existingPath) {
            this.invokeShare(existingPath, fileName);
            return;
        }
        this.setData({ busy: true });
        wx.showLoading({ title: '准备分享', mask: true });
        try {
            const prefetched = this._prefetchPromise ? await this._prefetchPromise : '';
            if (prefetched) {
                wx.hideLoading();
                this.invokeShare(prefetched, fileName);
                return;
            }
            const saved = await downloadToLocalFile(file, file.category || '');
            const localPath = saved && (saved.filePath || saved.localPath);
            if (!localPath) throw new Error('文件下载失败，请重试');
            this.setData({ file: Object.assign({}, file, saved, { filePath: localPath, localPath }) });
            wx.hideLoading();
            this.invokeShare(localPath, saved.filename || saved.name || fileName);
        } catch (error) {
            wx.hideLoading();
            wx.showToast({ title: (error && error.message) || '分享失败，请重试', icon: 'none' });
        } finally {
            this.setData({ busy: false });
        }
    },

    onOpenConvert() {
        if (this.data.busy || !this.data.convertTools.length) return;
        this.setData({ convertVisible: true, moreVisible: false });
    },

    onCloseConvert() {
        this.setData({ convertVisible: false });
    },

    async onSelectConvertTool(event) {
        const key = event.currentTarget.dataset.key;
        const file = this.data.file;
        this.setData({ convertVisible: false });
        if (!key || !file || this.data.busy) return;
        if (key === '__reconvert__') {
            return this.onReconvert();
        }
        this.setData({ busy: true });
        try {
            await reconvert.openWithFile(key, file);
        } finally {
            this.setData({ busy: false });
        }
    },

    onOpenMore() {
        if (this.data.busy) return;
        this.setData({ moreVisible: true, convertVisible: false });
    },

    onCloseMore() {
        this.setData({ moreVisible: false });
    },

    onNoop() {},

    onMoreReconvert() {
        this.setData({ moreVisible: false });
        this.onReconvert();
    },

    onMoreDownloadSource() {
        this.setData({ moreVisible: false });
        this.onDownloadSource();
    },

    async onDownloadSource() {
        const file = this.data.file;
        const toolKey = this.data.toolKey;
        if (!file || !this.data.canReconvert || this.data.canEdit || this.data.busy) return;
        const tool = pdfTools.getTool(toolKey);
        const source = tool && typeof reconvert.findSourceFile === 'function'
            ? reconvert.findSourceFile(tool, file)
            : null;
        if (!source) {
            wx.showToast({ title: '未找到本地原文件', icon: 'none' });
            return;
        }
        const sourceName = String(source.name || source.filename || '原文件');
        const sourceIsImg = IMAGE_RE.test(sourceName);
        this.setData({ busy: true });
        wx.showLoading({ title: '正在准备原文件', mask: true });
        try {
            let localPath = source.path || source.filePath || source.localPath || '';
            if (!localPath && source.url) {
                localPath = await orderApi.downloadFile(source.url, sourceName);
            }
            if (!localPath) {
                throw new Error('原文件已失效或已被清理');
            }
            if (sourceIsImg) {
                await new Promise((resolve, reject) => {
                    wx.saveImageToPhotosAlbum({
                        filePath: localPath,
                        success: resolve,
                        fail: reject,
                    });
                });
                wx.hideLoading();
                wx.showToast({ title: '原图已保存到相册', icon: 'success' });
            } else {
                wx.hideLoading();
                if (typeof wx.openDocument === 'function') {
                    wx.openDocument({
                        filePath: localPath,
                        showMenu: true,
                        fail() {
                            wx.showToast({ title: '原文件已保存到本地', icon: 'success' });
                        },
                    });
                } else {
                    wx.showToast({ title: '原文件已保存到本地', icon: 'success' });
                }
            }
        } catch (error) {
            wx.hideLoading();
            wx.showToast({ title: (error && error.message) || '下载原文件失败', icon: 'none' });
        } finally {
            this.setData({ busy: false });
        }
    },

    onMoreRename() {
        this.setData({ moreVisible: false });
        this.onRename();
    },

    onMoreDelete() {
        this.setData({ moreVisible: false });
        this.onDelete();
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
            content: '删除后无法恢复，是否删除？',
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

const previewFile = require('../../utils/files/file-preview');
const pdfTools = require('../../utils/pdf/pdf-tool-registry');
const toolSourceSheet = require('../../utils/pdf/tool-source-sheet');
const auth = require('../../utils/core/auth');
const loginFlow = require('../../utils/core/login-flow');
const orderApi = require('../../utils/wallet/order-api');
const filesStore = require('../../utils/files/files');
const downloadToLocalFile = require('../../utils/files/file-download');
const fileFilter = require('../../utils/files/file-filter');
const convertQueue = require('../../utils/files/convert-queue');
const reconvert = require('../../utils/files/reconvert');
const scanProjects = require('../../utils/files/scan-projects');
const fileEditor = require('../../utils/files/file-editor');
const { pad, formatDate, formatSize } = require('../../utils/core/format');

const RECENT_LIMIT = 10;

function buildHotTools() {
    const keys = [
        'pdf-word', 'word-pdf', 'pdf-excel', 'excel-pdf', 'pdf-ppt',
        'image-pdf', 'image-dewarp', 'ocr', 'merge', 'compress',
    ];
    return keys.map(function (key) {
        return pdfTools.getTool(key);
    }).filter(Boolean);
}

function buildHotToolPages() {
    const items = buildHotTools();
    const pages = [];
    for (let i = 0; i < items.length; i += 5) {
        pages.push(items.slice(i, i + 5));
    }
    return pages;
}

function navigationMetrics() {
    let statusBarHeight = 20;
    let navigationHeight = 64;
    try {
        const windowInfo = typeof wx !== 'undefined' && typeof wx.getWindowInfo === 'function'
            ? wx.getWindowInfo()
            : (typeof wx !== 'undefined' && typeof wx.getSystemInfoSync === 'function' ? wx.getSystemInfoSync() : null);
        if (windowInfo && Number(windowInfo.statusBarHeight) > 0) {
            statusBarHeight = Number(windowInfo.statusBarHeight);
        }
        const menuButton = typeof wx !== 'undefined' && typeof wx.getMenuButtonBoundingClientRect === 'function'
            ? wx.getMenuButtonBoundingClientRect()
            : null;
        if (menuButton && menuButton.height && menuButton.top >= statusBarHeight) {
            navigationHeight = statusBarHeight + menuButton.height + (menuButton.top - statusBarHeight) * 2;
        } else {
            navigationHeight = statusBarHeight + 44;
        }
    } catch (error) {
        navigationHeight = statusBarHeight + 44;
    }
    return { statusBarHeight, navigationHeight };
}

Page({
    ...toolSourceSheet,
    data: {
        statusBarHeight: 20,
        navigationHeight: 64,
        promoCtaText: '立即领取',
        promoModalVisible: false,
        sourceSheetVisible: false,
        refreshing: false,
        pulling: false,
        showRefreshDots: false,
        refreshIndicatorTop: 20,
        files: [],
        hotTools: buildHotTools(),
        hotToolPages: buildHotToolPages(),
        hotPageIndex: 0,
        recentFiles: [],
        hasMoreRecentFiles: false,
        recentLoading: auth.isSignedIn(),
        recentSkeletonRows: [1, 2, 3, 4],
        recentSheetVisible: false,
        activeRecentFile: null,
        openingRecent: false,
    },

    onLoad(options) {
        this.setData(navigationMetrics());
        this._unsubscribeQueue = convertQueue.subscribe((snapshot) => {
            if (snapshot.event && snapshot.event.type === 'done') {
                this.loadRecentFiles();
            }
        });
        if (options && options.promo === 'welcome') {
            this.openPromoModal();
        }
    },

    onUnload() {
        if (typeof this._unsubscribeQueue === 'function') {
            this._unsubscribeQueue();
            this._unsubscribeQueue = null;
        }
    },

    onHide() {
        this.onCloseSourceSheet();
        this.onCloseRecentSheet();
        const app = typeof getApp === 'function' ? getApp() : null;
        if (!(app && app.globalData && app.globalData.pendingShareClaim)) {
            this.onClosePromoModal();
        }
    },

    onShow() {
        this.syncPromoState();
        this.loadRecentFiles();
        const app = typeof getApp === 'function' ? getApp() : null;
        if (app && app.globalData && app.globalData.openWelcomePromo) {
            app.globalData.openWelcomePromo = false;
            this.openPromoModal();
        }
        if (app && app.globalData && app.globalData.pendingShareClaim) {
            app.globalData.pendingShareClaim = null;
            const modal = typeof this.selectComponent === 'function' ? this.selectComponent('#welcomePromoModal') : null;
            if (modal && typeof modal.handleShareReturn === 'function') {
                modal.handleShareReturn();
            }
        }
    },

    onPullDownRefresh() {
        if (this.data.sourceSheetVisible || this.data.refreshing) return;
        this.setData({ refreshing: true });
        return this.loadRecentFiles().finally(() => this.setData({
            refreshing: false,
            pulling: false,
            showRefreshDots: false,
        }));
    },

    onHomeRefreshPulling(event) {
        const pullDistance = Number(event.detail && event.detail.dy);
        if (!Number.isFinite(pullDistance)) return;
        const statusBarHeight = this.data.statusBarHeight;
        const indicatorHeight = 44;
        const visiblePullDistance = Math.max(0, pullDistance);
        const showRefreshDots = visiblePullDistance >= statusBarHeight + indicatorHeight;
        this.setData({
            pulling: true,
            showRefreshDots,
            refreshIndicatorTop: showRefreshDots
                ? Math.max(statusBarHeight, (statusBarHeight + visiblePullDistance - indicatorHeight) / 2)
                : statusBarHeight,
        });
    },

    onHomeRefreshEnd() {
        this.setData({
            pulling: false,
            showRefreshDots: this.data.refreshing && this.data.showRefreshDots,
        });
    },

    syncPromoState() {
        const user = auth.getCachedUser();
        const showClaim = !user || Boolean(user.canClaimWelcomeBonus);
        this.setData({
            promoCtaText: showClaim ? '立即领取' : '查看星币',
        });
    },

    openPromoModal() {
        if (this.data.promoModalVisible) return;
        this.setData({ promoModalVisible: true });
    },

    onClosePromoModal() {
        if (!this.data.promoModalVisible) return;
        this.setData({ promoModalVisible: false });
    },

    onPromoClaimed() {
        this.syncPromoState();
    },

    onPromoBannerTap() {
        this.openPromoModal();
    },

    async loadRecentFiles() {
        const version = this.recentVersion = (this.recentVersion || 0) + 1;
        if (!auth.isSignedIn()) {
            this.setData({ recentFiles: [], hasMoreRecentFiles: false, recentLoading: false });
            return;
        }
        const hasExisting = Array.isArray(this.data.recentFiles) && this.data.recentFiles.length > 0;
        if (!hasExisting) {
            this.setData({ recentLoading: true, hasMoreRecentFiles: false });
        }
        const localRecords = filesStore.readFiles();
        const localRows = localRecords.slice(0, RECENT_LIMIT).map(function (item) {
            const ext = fileFilter.getExtension(item.name, item.type || 'pdf');
            const sizeText = formatSize(item.size);
            const dateText = formatDate(item.createdAt);
            const tool = pdfTools.getToolByCategory(item.category || '');
            const isImg = /^(?:jpe?g|png|webp|bmp|gif)$/i.test(ext || '');
            return {
                id: item.id,
                name: item.name,
                extension: ext || 'pdf',
                icon: fileFilter.getFileIcon(item.name, ext),
                thumbUrl: isImg ? (item.filePath || '') : '',
                size: item.size,
                metaText: [sizeText, dateText].filter(Boolean).join('  '),
                localPath: item.filePath,
                url: '',
                fileId: item.id,
                isLocal: true,
                category: item.category || '',
                toolKey: tool && item.category !== '文档扫描' ? tool.key : '',
                canEdit: scanProjects.isScanFile(item.name, item.category),
            };
        });
        const localHasMore = localRecords.length > localRows.length;
        try {
            const result = await orderApi.listOrders();
            if (this.recentVersion !== version) return;
            const cloudRows = [];
            let totalCloudFiles = 0;
            (result.orders || []).forEach(function (order) {
                const orderFiles = Array.isArray(order.files) ? order.files : [];
                if (!orderFiles.length) return;
                totalCloudFiles += orderFiles.length;
                const first = orderFiles[0];
                if (cloudRows.length >= RECENT_LIMIT) return;
                const ext = fileFilter.getExtension(first.filename, 'pdf');
                const sizeText = formatSize(first.size);
                const dateText = formatDate(order.createdAt);
                const filename = first.filename || order.title;
                const category = first.category || order.category || '';
                const scanTool = pdfTools.getToolByCategory(category);
                const isImg = /^(?:jpe?g|png|webp|bmp|gif)$/i.test(ext || '')
                    || String(first.contentType || '').startsWith('image/');
                cloudRows.push({
                    id: order.id + '-' + first.id,
                    name: filename,
                    extension: ext || 'pdf',
                    icon: fileFilter.getFileIcon(filename, ext),
                    thumbUrl: isImg ? (first.url || '') : '',
                    size: first.size,
                    metaText: [sizeText, dateText].filter(Boolean).join('  '),
                    localPath: '',
                    url: first.url,
                    fileId: first.id,
                    orderId: order.id,
                    isLocal: false,
                    category,
                    toolKey: scanTool && category !== '文档扫描' ? scanTool.key : '',
                    canEdit: scanProjects.isScanFile(filename, category, order.title),
                });
            });
            this.setData({
                recentFiles: cloudRows,
                hasMoreRecentFiles: totalCloudFiles > cloudRows.length,
                recentLoading: false,
            });
        } catch (error) {
            if (this.recentVersion !== version) return;
            this.setData({ recentFiles: localRows, hasMoreRecentFiles: localHasMore, recentLoading: false });
        }
    },

    onViewAllTools() {
        wx.switchTab({ url: '/pages/tools/tools' });
    },

    onHotPageChange(event) {
        this.setData({ hotPageIndex: Number(event && event.detail && event.detail.current || 0) });
    },

    onOpenFiles() {
        wx.switchTab({ url: '/pages/files/files' });
    },

    onRecentMenuAction({ detail: { action } }) {
        if (action === 'preview') return this.onRecentActionPreview();
        if (action === 'edit') return this.onRecentActionEdit();
        if (action === 'download') return this.onRecentActionDownload();
        if (action === 'share') return this.onRecentActionShare();
        if (action === 'reconvert') return this.onRecentActionReconvert();
        if (action === 'rename') return this.onRecentActionRename();
        if (action === 'delete') return this.onRecentActionDelete();
    },

    onOpenRecentFile(event) {
        if (this.data.openingRecent) return;
        const id = event.currentTarget.dataset.id;
        const item = this.data.recentFiles.find(function (row) { return row.id === id; });
        if (!item) return;
        const detailFile = Object.assign({}, item, {
            id: item.fileId || item.id,
            fileId: item.fileId || item.id,
            filename: item.filename || item.name || '未命名文件',
            createdText: item.createdText || item.timeText || '',
            typeIcon: item.icon || '',
        });
        if (
            scanProjects.isScanFile(detailFile.filename, detailFile.category, detailFile.orderTitle)
            && (scanProjects.findProject(detailFile.filename) || scanProjects.findProject(detailFile.id) || scanProjects.findProject(detailFile.orderTitle))
        ) {
            fileEditor.openScannedFile(detailFile);
            return;
        }
        try {
            wx.setStorageSync('qingzhu_active_pdf_file_detail', detailFile);
        } catch {
            // ignore storage errors
        }
        wx.navigateTo({
            url: '/pages/file-detail/file-detail?id=' + encodeURIComponent(detailFile.id || ''),
            success(res) {
                if (res && res.eventChannel && typeof res.eventChannel.emit === 'function') {
                    res.eventChannel.emit('file', detailFile);
                }
            },
        });
    },

    onCloseRecentSheet() {
        if (!this.data.recentSheetVisible && !this.data.activeRecentFile) return;
        this.setData({
            recentSheetVisible: false,
            activeRecentFile: null,
        });
        wx.showTabBar({ animation: false });
    },

    async resolveRecentFilePath(item, loadingTitle) {
        if (item.localPath) {
            this.setData({ openingRecent: true });
            return { filePath: item.localPath, temporary: false };
        }
        if (!item.url) throw new Error('文件地址无效');
        this.setData({ openingRecent: true });
        wx.showLoading({ title: loadingTitle || '正在加载', mask: true });
        try {
            const filePath = await orderApi.downloadFile(item.url, item.name);
            wx.hideLoading();
            return { filePath, temporary: true };
        } catch (error) {
            wx.hideLoading();
            this.setData({ openingRecent: false });
            throw error;
        }
    },

    onRecentActionPreview() {
        const file = this.data.activeRecentFile;
        this.onCloseRecentSheet();
        return previewFile(this, file, 'openingRecent');
    },

    onRecentActionEdit() {
        const file = this.data.activeRecentFile;
        this.onCloseRecentSheet();
        if (!file || this.data.openingRecent) return false;
        return fileEditor.openScannedFile(file);
    },

    // 下载当前最近文件并登记本地副本。
    async onRecentActionDownload() {
        const item = this.data.activeRecentFile;
        this.onCloseRecentSheet();
        if (!item || this.data.openingRecent) return;
        this.setData({ openingRecent: true });
        wx.showLoading({ title: '正在下载', mask: true });
        try {
            const saved = await downloadToLocalFile(item, item.category);
            this.setData({
                recentFiles: this.data.recentFiles.map(file => file.id === item.id
                    ? Object.assign({}, file, {
                        localPath: saved.filePath,
                        localFileId: saved.localFileId,
                    })
                    : file),
            });
            wx.showToast({ title: '已保存到本地文件', icon: 'none' });
        } catch (error) {
            wx.showToast({ title: error && error.message || '文件下载失败，请稍后重试', icon: 'none' });
        } finally {
            wx.hideLoading();
            this.setData({ openingRecent: false });
        }
    },

    async onRecentActionShare() {
        const item = this.data.activeRecentFile;
        this.onCloseRecentSheet();
        if (!item || this.data.openingRecent) return;
        const ext = String(item.extension || '').toLowerCase();
        const isImage = fileFilter.IMAGE_EXTENSIONS.includes(ext);
        try {
            const resolved = await this.resolveRecentFilePath(item, '正在准备分享');
            const cleanup = () => {
                this.setData({ openingRecent: false });
                if (resolved.temporary) {
                    wx.getFileSystemManager().unlink({ filePath: resolved.filePath, fail() {} });
                }
            };
            if (isImage && typeof wx.showShareImageMenu === 'function') {
                wx.showShareImageMenu({
                    path: resolved.filePath,
                    fail(error) {
                        if (error && /cancel/i.test(error.errMsg || '')) return;
                        wx.showToast({ title: '分享失败', icon: 'none' });
                    },
                    complete: cleanup,
                });
                return;
            }
            wx.shareFileMessage({
                filePath: resolved.filePath,
                fileName: item.name,
                fail(error) {
                    if (error && /cancel/i.test(error.errMsg || '')) return;
                    wx.showToast({ title: '文件分享失败', icon: 'none' });
                },
                complete: cleanup,
            });
        } catch (error) {
            wx.showToast({ title: error && error.message || '文件分享失败', icon: 'none' });
        }
    },

    async onRecentActionReconvert() {
        const item = this.data.activeRecentFile;
        const toolKey = item && item.toolKey;
        this.onCloseRecentSheet();
        if (!toolKey || !pdfTools.getTool(toolKey)) return;
        if (this.data.openingRecent) return;
        this.setData({ openingRecent: true });
        try {
            await reconvert.openWithFile(toolKey, item);
        } finally {
            this.setData({ openingRecent: false });
        }
    },

    onRecentActionRename() {
        const item = this.data.activeRecentFile;
        this.onCloseRecentSheet();
        if (!item || this.data.openingRecent) return;
        const extension = (item.name.match(/(\.[a-z0-9]{1,12})$/i) || [''])[0];
        const stem = item.name.slice(0, item.name.length - extension.length);
        wx.showModal({
            title: '重命名',
            editable: true,
            content: stem,
            placeholderText: '请输入文件名，无需填写扩展名',
            confirmText: '保存',
            success: async ({ confirm, content }) => {
                if (!confirm) return;
                const name = String(content || '').trim();
                if (!name || /[\\/:*?"<>|\x00-\x1f\x7f]|[.]$/.test(name)) {
                    wx.showToast({ title: '请输入有效的文件名', icon: 'none' });
                    return;
                }
                if (name === stem) return;
                this.setData({ openingRecent: true });
                wx.showLoading({ title: '处理中', mask: true });
                try {
                    let filename = name + extension;
                    if (item.isLocal) {
                        filesStore.renameFile(item.fileId, filename);
                    } else {
                        const result = await orderApi.renameFile(item.fileId, name);
                        filename = result.filename;
                    }
                    scanProjects.renameProject(item.name, filename);
                    await this.loadRecentFiles();
                    wx.showToast({ title: '已重命名', icon: 'success' });
                } catch (error) {
                    wx.showToast({ title: error && error.message || '重命名失败', icon: 'none' });
                } finally {
                    wx.hideLoading();
                    this.setData({ openingRecent: false });
                }
            },
        });
    },

    onRecentActionDelete() {
        const item = this.data.activeRecentFile;
        this.onCloseRecentSheet();
        if (!item || this.data.openingRecent) return;
        wx.showModal({
            title: '删除文件',
            content: '确定删除“' + item.name + '”？删除后无法恢复。',
            confirmText: '删除',
            confirmColor: '#DC4141',
            success: async ({ confirm }) => {
                if (!confirm) return;
                this.setData({ openingRecent: true });
                wx.showLoading({ title: '处理中', mask: true });
                try {
                    if (item.isLocal) {
                        filesStore.deleteFile(item.fileId);
                    } else {
                        await orderApi.deleteFiles([item.fileId]);
                    }
                    await this.loadRecentFiles();
                    wx.showToast({ title: '已删除', icon: 'success' });
                } catch (error) {
                    wx.showToast({ title: error && error.message || '删除失败', icon: 'none' });
                } finally {
                    wx.hideLoading();
                    this.setData({ openingRecent: false });
                }
            },
        });
    },

    onShareAppMessage(res) {
        if (res && res.from === 'button' && res.target && res.target.dataset && res.target.dataset.share === 'promo') {
            const app = typeof getApp === 'function' ? getApp() : null;
            if (app && app.globalData) {
                app.globalData.pendingShareClaim = { startedAt: Date.now() };
            }
            return {
                title: '送你 10 青竹星币！新用户免费领',
                path: '/pages/home/home?promo=welcome',
                imageUrl: '/assets/images/share-star-coin-promo.jpg',
            };
        }
        return {
            title: '青竹PDF转换助手 · 文档扫描与格式转换',
            path: '/pages/home/home',
            imageUrl: '/assets/images/share-star-coin-promo.jpg',
        };
    },
});

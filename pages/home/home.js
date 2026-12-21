const pdfTools = require('../../utils/pdf-tool-registry');
const toolSourceSheet = require('../../utils/tool-source-sheet');
const auth = require('../../utils/auth');
const loginFlow = require('../../utils/login-flow');
const orderApi = require('../../utils/order-api');
const filesStore = require('../../utils/files');
const fileFilter = require('../../utils/file-filter');
const convertQueue = require('../../utils/convert-queue');
const fileEditor = require('../../utils/file-editor');

const RECENT_LIMIT = 10;

function pad(value) {
    return String(value).padStart(2, '0');
}

function formatDate(value) {
    const date = new Date(typeof value === 'number' ? value : Date.parse(value || ''));
    if (Number.isNaN(date.getTime())) return '';
    return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate())
        + ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes());
}

function formatSize(bytes) {
    const value = Number(bytes || 0);
    if (value >= 1024 * 1024) return (value / 1024 / 1024).toFixed(1) + 'MB';
    if (value >= 1024) return Math.round(value / 1024) + 'KB';
    return Math.max(1, value) + 'B';
}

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
        this.setData({ recentLoading: true, hasMoreRecentFiles: false });
        const localRecords = filesStore.readFiles();
        const localRows = localRecords.slice(0, RECENT_LIMIT).map(function (item) {
            const ext = fileFilter.getExtension(item.name, item.type || 'pdf');
            const sizeText = formatSize(item.size);
            const dateText = formatDate(item.createdAt);
            const tool = pdfTools.getToolByCategory(item.category || '');
            return {
                id: item.id,
                name: item.name,
                extension: ext || 'pdf',
                icon: fileFilter.getFileIcon(item.name, ext),
                metaText: [sizeText, dateText].filter(Boolean).join('  '),
                localPath: item.filePath,
                url: '',
                category: item.category || '',
                isScanned: item.category === '文档扫描',
                toolKey: tool && item.category !== '文档扫描' ? tool.key : '',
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
                const tool = pdfTools.getToolByCategory(order.category || '');
                cloudRows.push({
                    id: order.id + '-' + first.id,
                    name: first.filename || order.title,
                    extension: ext || 'pdf',
                    icon: fileFilter.getFileIcon(first.filename || order.title, ext),
                    metaText: [sizeText, dateText].filter(Boolean).join('  '),
                    localPath: '',
                    url: first.url,
                    category: order.category || '',
                    isScanned: order.category === '文档扫描',
                    toolKey: tool && order.category !== '文档扫描' ? tool.key : '',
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

    onRecentSheetNoop() {},

    onOpenRecentFile(event) {
        if (this.data.openingRecent) return;
        const id = event.currentTarget.dataset.id;
        const item = this.data.recentFiles.find(function (row) { return row.id === id; });
        if (!item) return;
        if (this.data.recentSheetVisible) {
            this.setData({ activeRecentFile: item });
            return;
        }
        wx.hideTabBar({
            animation: false,
            complete: () => {
                this.setData({
                    recentSheetVisible: true,
                    activeRecentFile: item,
                });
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

    async onRecentActionOpen() {
        const item = this.data.activeRecentFile;
        this.onCloseRecentSheet();
        if (!item || this.data.openingRecent) return;
        const ext = String(item.extension || '').toLowerCase();
        const isImage = fileFilter.IMAGE_EXTENSIONS.includes(ext);
        if (isImage && (item.localPath || item.url)) {
            const target = item.localPath || item.url;
            wx.previewImage({ current: target, urls: [target] });
            return;
        }
        try {
            const resolved = await this.resolveRecentFilePath(item, '正在打开');
            const openable = ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx'];
            if (openable.includes(ext)) {
                wx.openDocument({
                    filePath: resolved.filePath,
                    fileType: ext,
                    showMenu: true,
                    fail() { wx.showToast({ title: '暂不支持直接预览，可点击分享发送', icon: 'none' }); },
                    complete: () => {
                        this.setData({ openingRecent: false });
                        if (resolved.temporary) {
                            wx.getFileSystemManager().unlink({ filePath: resolved.filePath, fail() {} });
                        }
                    },
                });
                return;
            }
            this.setData({ openingRecent: false });
            if (resolved.temporary) {
                wx.getFileSystemManager().unlink({ filePath: resolved.filePath, fail() {} });
            }
            wx.showToast({ title: '该格式暂不支持直接打开，请选择分享', icon: 'none' });
        } catch (error) {
            wx.showToast({ title: error && error.message || '文件打开失败', icon: 'none' });
        }
    },

    async onRecentActionShare() {
        const item = this.data.activeRecentFile;
        this.onCloseRecentSheet();
        if (!item || this.data.openingRecent) return;
        const ext = String(item.extension || '').toLowerCase();
        const isImage = fileFilter.IMAGE_EXTENSIONS.includes(ext);
        if (ext === 'pdf') {
            this.setData({ openingRecent: false });
            await fileEditor.openPdfFile(item);
            return;
        }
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

    async onRecentActionEdit() {
        const item = this.data.activeRecentFile;
        this.onCloseRecentSheet();
        if (!item || !item.isScanned) return;
        await fileEditor.openScannedFile(item);
    },

    onRecentActionReconvert() {
        const item = this.data.activeRecentFile;
        const toolKey = item && item.toolKey;
        this.onCloseRecentSheet();
        if (!toolKey || !pdfTools.getTool(toolKey)) return;
        wx.navigateTo({
            url: '/pages/pdf/pdf?mode=' + toolKey + '&reconvert=1',
            fail() { wx.showToast({ title: '无法打开转换页面', icon: 'none' }); },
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

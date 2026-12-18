const pdfTools = require('../../utils/pdf-tool-registry');
const imageSourceSheet = require('../../utils/image-source-sheet');
const auth = require('../../utils/auth');
const orderApi = require('../../utils/order-api');
const filesStore = require('../../utils/files');
const fileFilter = require('../../utils/file-filter');
const convertQueue = require('../../utils/convert-queue');

const RECENT_LIMIT = 6;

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
        'pdf-word', 'word-pdf', 'pdf-excel', 'excel-pdf',
        'pdf-ppt', 'image-pdf', 'ocr', 'compress',
    ];
    return keys.map(function (key) {
        return pdfTools.getTool(key);
    }).filter(Boolean);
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
    ...imageSourceSheet,
    data: {
        statusBarHeight: 20,
        navigationHeight: 64,
        imageSheetVisible: false,
        hotTools: buildHotTools(),
        recentFiles: [],
        openingRecent: false,
    },

    onLoad() {
        this.setData(navigationMetrics());
        this._unsubscribeQueue = convertQueue.subscribe((snapshot) => {
            if (snapshot.event && snapshot.event.type === 'done') {
                this.loadRecentFiles();
            }
        });
    },

    onUnload() {
        if (typeof this._unsubscribeQueue === 'function') {
            this._unsubscribeQueue();
            this._unsubscribeQueue = null;
        }
    },

    onShow() {
        this.loadRecentFiles();
    },

    async loadRecentFiles() {
        const localRows = filesStore.readFiles().slice(0, RECENT_LIMIT).map(function (item) {
            const ext = fileFilter.getExtension(item.name, item.type || 'pdf');
            const sizeText = formatSize(item.size);
            const dateText = formatDate(item.createdAt);
            return {
                id: item.id,
                name: item.name,
                extension: ext || 'pdf',
                icon: fileFilter.getFileIcon(item.name, ext),
                metaText: [sizeText, dateText].filter(Boolean).join('  '),
                localPath: item.filePath,
                url: '',
            };
        });
        if (!auth.isSignedIn()) {
            this.setData({ recentFiles: localRows });
            return;
        }
        try {
            const result = await orderApi.listOrders();
            const cloudRows = [];
            (result.orders || []).forEach(function (order) {
                const first = Array.isArray(order.files) ? order.files[0] : null;
                if (!first || cloudRows.length >= RECENT_LIMIT) return;
                const ext = fileFilter.getExtension(first.filename, 'pdf');
                const sizeText = formatSize(first.size);
                const dateText = formatDate(order.createdAt);
                cloudRows.push({
                    id: order.id + '-' + first.id,
                    name: first.filename || order.title,
                    extension: ext || 'pdf',
                    icon: fileFilter.getFileIcon(first.filename || order.title, ext),
                    metaText: [sizeText, dateText].filter(Boolean).join('  '),
                    localPath: '',
                    url: first.url,
                });
            });
            this.setData({ recentFiles: cloudRows.length ? cloudRows : localRows });
        } catch (error) {
            this.setData({ recentFiles: localRows });
        }
    },

    onViewAllTools() {
        wx.switchTab({ url: '/pages/tools/tools' });
    },

    onOpenFiles() {
        wx.switchTab({ url: '/pages/files/files' });
    },

    onBannerTap(event) {
        const action = event.currentTarget.dataset.action;
        if (action === 'scan') return this.onChooseImages('scan');
        wx.navigateTo({ url: '/pages/pdf/pdf?mode=' + action });
    },

    onToolTap(event) {
        const action = event.currentTarget.dataset.action;
        if (action === 'scan') return this.onChooseImages('scan');
        if (action === 'files') return wx.switchTab({ url: '/pages/files/files' });
        wx.navigateTo({ url: '/pages/pdf/pdf?mode=' + action });
    },

    async onOpenRecentFile(event) {
        if (this.data.openingRecent) return;
        const id = event.currentTarget.dataset.id;
        const item = this.data.recentFiles.find(function (row) { return row.id === id; });
        if (!item) return;
        const ext = String(item.extension || '').toLowerCase();
        const isImage = fileFilter.IMAGE_EXTENSIONS.includes(ext);
        if (item.url && isImage) {
            wx.previewImage({ current: item.url, urls: [item.url] });
            return;
        }
        if (item.localPath) {
            if (isImage) {
                wx.previewImage({ current: item.localPath, urls: [item.localPath] });
                return;
            }
            const openable = ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx'];
            if (openable.includes(ext)) {
                wx.openDocument({
                    filePath: item.localPath,
                    fileType: ext,
                    showMenu: true,
                    fail() { wx.switchTab({ url: '/pages/files/files' }); },
                });
                return;
            }
            wx.switchTab({ url: '/pages/files/files' });
            return;
        }
        if (!item.url) return;
        this.setData({ openingRecent: true });
        wx.showLoading({ title: '正在打开', mask: true });
        try {
            const filePath = await orderApi.downloadFile(item.url, item.name);
            wx.hideLoading();
            const openable = ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx'];
            if (openable.includes(ext)) {
                wx.openDocument({
                    filePath,
                    fileType: ext,
                    showMenu: true,
                    complete: () => {
                        this.setData({ openingRecent: false });
                        wx.getFileSystemManager().unlink({ filePath, fail() {} });
                    },
                });
                return;
            }
            wx.shareFileMessage({
                filePath,
                fileName: item.name,
                complete: () => {
                    this.setData({ openingRecent: false });
                    wx.getFileSystemManager().unlink({ filePath, fail() {} });
                },
            });
        } catch (error) {
            wx.hideLoading();
            this.setData({ openingRecent: false });
            wx.showToast({ title: error && error.message || '文件打开失败', icon: 'none' });
        }
    },

    onShareAppMessage() {
        return {
            title: '青竹PDF转换助手 · 文档扫描与格式转换',
            path: '/pages/home/home',
        };
    },
});

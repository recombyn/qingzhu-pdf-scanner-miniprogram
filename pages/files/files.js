const orderApi = require('../../utils/order-api');
const fileFilter = require('../../utils/file-filter');
const auth = require('../../utils/auth');
const loginFlow = require('../../utils/login-flow');
const convertQueue = require('../../utils/convert-queue');

function pad(value) {
    return String(value).padStart(2, '0');
}

function formatDate(value) {
    const date = new Date(Number(value || 0));
    if (Number.isNaN(date.getTime())) return '';
    return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate())
        + ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes());
}

function formatSize(bytes) {
    const value = Number(bytes || 0);
    if (value >= 1024 * 1024) return (value / 1024 / 1024).toFixed(1) + ' MB';
    if (value >= 1024) return Math.round(value / 1024) + ' KB';
    return Math.max(1, value) + ' B';
}

function decorate(order) {
    const files = (Array.isArray(order.files) ? order.files : []).map(function (file) {
        const ext = fileFilter.getExtension(file.filename, '');
        return Object.assign({}, file, {
            extension: ext || 'pdf',
            icon: fileFilter.getFileIcon(file.filename, ext),
            sizeText: formatSize(file.size),
        });
    });
    return Object.assign({}, order, {
        files,
        createdText: formatDate(order.createdAt),
    });
}

function computeSkeletonRows() {
    let windowHeight = 760;
    let windowWidth = 375;
    try {
        const info = typeof wx !== 'undefined' && typeof wx.getWindowInfo === 'function'
            ? wx.getWindowInfo()
            : (typeof wx !== 'undefined' && typeof wx.getSystemInfoSync === 'function' ? wx.getSystemInfoSync() : null);
        if (info && Number(info.windowHeight) > 0) windowHeight = Number(info.windowHeight);
        if (info && Number(info.windowWidth) > 0) windowWidth = Number(info.windowWidth);
    } catch (error) {
        // use fallback viewport
    }
    const pxPerRpx = windowWidth / 750;
    const noticePx = 96 * pxPerRpx;
    const cardPx = 286 * pxPerRpx;
    const count = Math.max(4, Math.min(12, Math.ceil((windowHeight - noticePx) / cardPx) + 1));
    return Array.from({ length: count }, function (_, index) { return index + 1; });
}

Page({
    data: {
        state: 'loading',
        orders: [],
        runningTasks: [],
        errorText: '',
        retentionDays: 5,
        busy: false,
        skeletonRows: [1, 2, 3, 4, 5],
    },

    onLoad() {
        this.setData({
            skeletonRows: computeSkeletonRows(),
            runningTasks: convertQueue.getRunningTasks(),
        });
        this._unsubscribeQueue = convertQueue.subscribe((snapshot) => {
            this.syncRunningTasks(this._serverRunningTasks || []);
            if (snapshot.event && (snapshot.event.type === 'done' || snapshot.event.type === 'accepted') && auth.isSignedIn()) {
                this.loadFiles({ silent: true });
            }
        });
    },

    onShow() {
        convertQueue.clearUnread();
        this.syncRunningTasks(this._serverRunningTasks || []);
        if (!auth.isSignedIn()) {
            loginFlow.redirectToLogin({ type: 'tab', url: '/pages/files/files' });
            return;
        }
        this.loadFiles();
    },

    onHide() {
        this.stopPolling();
    },

    onPullDownRefresh() {
        this.loadFiles().finally(function () { wx.stopPullDownRefresh(); });
    },

    onUnload() {
        this.stopPolling();
        if (typeof this._unsubscribeQueue === 'function') {
            this._unsubscribeQueue();
            this._unsubscribeQueue = null;
        }
        if (this.data.busy) wx.hideLoading();
    },

    stopPolling() {
        if (this._pollTimer) {
            clearTimeout(this._pollTimer);
            this._pollTimer = null;
        }
    },

    syncRunningTasks(serverTasks) {
        const remote = (Array.isArray(serverTasks) ? serverTasks : []).map(function (task) {
            return Object.assign({}, task, {
                createdText: task.createdText || formatDate(task.createdAt),
            });
        });
        this._serverRunningTasks = remote;
        const local = convertQueue.getRunningTasks();
        this.setData({ runningTasks: remote.concat(local) });
    },

    async loadFiles(options) {
        const silent = !!(options && options.silent);
        if (!silent || !this.data.orders.length) {
            this.setData({ state: 'loading', errorText: '' });
        }
        try {
            const result = await orderApi.listOrders();
            const orders = result.orders.map(decorate);
            this.syncRunningTasks(result.runningTasks || []);
            this.setData({
                state: orders.length ? 'ready' : 'empty',
                orders,
                retentionDays: result.retentionDays,
            });
            this.stopPolling();
            if ((result.runningTasks || []).length) {
                this._pollTimer = setTimeout(() => {
                    this.loadFiles({ silent: true });
                }, 3500);
            }
        } catch (error) {
            if (error && (error.statusCode === 401 || error.code === 'LOGIN_REQUIRED')) {
                await auth.signOut();
                wx.showToast({ title: '登录状态已过期，请重新登录', icon: 'none' });
                loginFlow.redirectToLogin({ type: 'tab', url: '/pages/files/files' });
                return;
            }
            this.setData({
                state: 'error',
                errorText: error && error.message || '文件加载失败，请稍后重试',
            });
        }
    },

    findOrder(id) {
        return this.data.orders.find(function (order) { return order.id === id; });
    },

    async handleFile(file, share = false) {
        if (!file || this.data.busy) return;
        const ext = String(file.extension || '').toLowerCase();
        const image = fileFilter.IMAGE_EXTENSIONS.includes(ext);
        if (!share && image) {
            wx.previewImage({ current: file.url, urls: [file.url] });
            return;
        }
        this.setData({ busy: true });
        wx.showLoading({ title: share ? '正在准备分享' : '正在打开', mask: true });
        let filePath;
        try {
            filePath = await orderApi.downloadFile(file.url, file.filename);
        } catch (error) {
            wx.hideLoading();
            this.setData({ busy: false });
            wx.showToast({ title: error.message || '文件下载失败', icon: 'none' });
            return;
        }
        wx.hideLoading();
        const preview = !share && ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx'].includes(ext);
        const options = {
            fail(error) {
                if (/cancel/i.test(error.errMsg || '')) return;
                wx.showToast({ title: preview ? '文件打开失败' : '分享失败，请稍后重试', icon: 'none' });
            },
            complete: () => {
                this.setData({ busy: false });
                if (!preview) wx.getFileSystemManager().unlink({ filePath, fail() {} });
            },
        };
        if (preview) {
            wx.openDocument({ filePath, fileType: ext, showMenu: true, ...options });
        } else if (image) {
            wx.showShareImageMenu({ path: filePath, ...options });
        } else {
            wx.shareFileMessage({ filePath, fileName: file.filename, ...options });
        }
    },

    onOpenFile(event) {
        const order = this.findOrder(event.currentTarget.dataset.id);
        const fileId = event.currentTarget.dataset.fileId;
        const file = order && order.files.find(function (item) { return item.id === fileId; });
        return this.handleFile(file);
    },

    onPreview(event) {
        const order = this.findOrder(event.currentTarget.dataset.id);
        if (order) return this.handleFile(order.files[0]);
    },

    onShare(event) {
        if (this.data.busy) return;
        const order = this.findOrder(event.currentTarget.dataset.id);
        if (!order || !order.files.length) return;
        if (order.files.length === 1) return this.handleFile(order.files[0], true);
        this.chooseShareFile(order.files, 0);
    },

    chooseShareFile(files, start) {
        // 微信操作菜单最多六项，多文件时为翻页预留一项。
        const batch = files.length > 6 ? files.slice(start, start + 5) : files;
        const itemList = batch.map(file => file.filename);
        const next = start + batch.length;
        if (files.length > 6) itemList.push(next < files.length ? '下一页' : '回到第一页');
        wx.showActionSheet({
            alertText: '选择要分享的文件',
            itemList,
            success: ({ tapIndex }) => {
                if (tapIndex === batch.length) return this.chooseShareFile(files, next < files.length ? next : 0);
                return this.handleFile(batch[tapIndex], true);
            },
        });
    },
});

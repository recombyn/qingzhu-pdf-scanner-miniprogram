const orderApi = require('../../utils/order-api');
const fileFilter = require('../../utils/file-filter');
const auth = require('../../utils/auth');
const loginFlow = require('../../utils/login-flow');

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
        expiresText: formatDate(order.expiresAt),
        fileCount: files.length,
    });
}

Page({
    data: {
        state: 'loading',
        orders: [],
        errorText: '',
        retentionDays: 5,
        busy: false,
        skeletonRows: [1, 2],
    },

    onShow() {
        if (!auth.isSignedIn()) {
            loginFlow.redirectToLogin({ type: 'tab', url: '/pages/files/files' });
            return;
        }
        this.loadFiles();
    },

    onPullDownRefresh() {
        this.loadFiles().finally(function () { wx.stopPullDownRefresh(); });
    },

    onUnload() {
        if (this.data.busy) wx.hideLoading();
    },

    async loadFiles() {
        this.setData({ state: 'loading', errorText: '' });
        try {
            const result = await orderApi.listOrders();
            const orders = result.orders.map(decorate);
            this.setData({
                state: orders.length ? 'ready' : 'empty',
                orders,
                retentionDays: result.retentionDays,
            });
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

    async openSingleFile(file) {
        if (!file || this.data.busy) return;
        const ext = String(file.extension || '').toLowerCase();
        if (fileFilter.IMAGE_EXTENSIONS.includes(ext)) {
            wx.previewImage({ current: file.url, urls: [file.url] });
            return;
        }
        this.setData({ busy: true });
        wx.showLoading({ title: '正在打开', mask: true });
        try {
            const localPath = await orderApi.downloadFile(file.url, file.filename);
            wx.hideLoading();
            const openable = ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx'];
            if (openable.includes(ext)) {
                await new Promise(function (resolve, reject) {
                    wx.openDocument({
                        filePath: localPath,
                        fileType: ext,
                        showMenu: true,
                        success: resolve,
                        fail: reject,
                    });
                });
            } else {
                wx.shareFileMessage({
                    filePath: localPath,
                    fileName: file.filename,
                    fail(error) {
                        if (error && /cancel/i.test(error.errMsg || '')) return;
                        wx.showToast({ title: '请点击「提取文件」转发保存', icon: 'none' });
                    },
                });
            }
        } catch (error) {
            wx.hideLoading();
            wx.showToast({ title: error && error.message || '文件打开失败', icon: 'none' });
        } finally {
            this.setData({ busy: false });
        }
    },

    onOpenFile(event) {
        const order = this.findOrder(event.currentTarget.dataset.id);
        const fileId = event.currentTarget.dataset.fileId;
        const file = order && order.files.find(function (item) { return item.id === fileId; });
        this.openSingleFile(file);
    },

    onPreview(event) {
        const order = this.findOrder(event.currentTarget.dataset.id);
        if (!order || !order.files.length) return;
        this.openSingleFile(order.files[0]);
    },

    async onExtract(event) {
        if (this.data.busy) return;
        const order = this.findOrder(event.currentTarget.dataset.id);
        if (!order || !order.files.length) return;
        const first = order.files[0];
        const allImages = order.files.every(function (file) {
            return fileFilter.IMAGE_EXTENSIONS.includes(String(file.extension || '').toLowerCase());
        });

        this.setData({ busy: true });
        wx.showLoading({ title: '正在提取文件', mask: true });
        try {
            if (allImages) {
                for (const file of order.files) {
                    const localPath = await orderApi.downloadFile(file.url, file.filename);
                    await new Promise(function (resolve, reject) {
                        wx.saveImageToPhotosAlbum({ filePath: localPath, success: resolve, fail: reject });
                    });
                }
                wx.hideLoading();
                wx.showToast({
                    title: order.files.length > 1 ? '图片已全部保存到相册' : '图片已保存到相册',
                    icon: 'success',
                });
            } else {
                const localPath = await orderApi.downloadFile(first.url, first.filename);
                wx.hideLoading();
                wx.shareFileMessage({
                    filePath: localPath,
                    fileName: first.filename,
                    fail(error) {
                        if (error && /cancel/i.test(error.errMsg || '')) return;
                        wx.showToast({ title: '文件提取失败，请稍后重试', icon: 'none' });
                    },
                });
            }
        } catch (error) {
            wx.hideLoading();
            wx.showToast({ title: error && error.message || '文件提取失败', icon: 'none' });
        } finally {
            this.setData({ busy: false });
        }
    },
});

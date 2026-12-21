const orderApi = require('../../utils/order-api');
const fileFilter = require('../../utils/file-filter');
const auth = require('../../utils/auth');
const loginFlow = require('../../utils/login-flow');
const convertQueue = require('../../utils/convert-queue');
const pdfTools = require('../../utils/pdf-tool-registry');
const fileEditor = require('../../utils/file-editor');
const scanProjects = require('../../utils/scan-projects');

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
    const toolbarPx = 96 * pxPerRpx;
    const rowPx = 96 * pxPerRpx;
    const count = Math.max(8, Math.min(24, Math.ceil((windowHeight - toolbarPx) / rowPx) + 1));
    return Array.from({ length: count }, function (_, index) { return index + 1; });
}

Page({
    data: {
        state: 'loading',
        orders: [],
        fileRows: [],
        runningTasks: [],
        errorText: '',
        retentionDays: 5,
        busy: false,
        selecting: false,
        selected: {},
        selectedCount: 0,
        totalFiles: 0,
        skeletonRows: [1, 2, 3, 4, 5],
        fileMenuVisible: false,
        fileMenuFileId: '',
        fileMenuScanned: false,
        fileMenuToolKey: '',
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
        this.hidden = false;
        convertQueue.clearUnread();
        this.syncRunningTasks(this._serverRunningTasks || []);
        if (!auth.isSignedIn()) {
            loginFlow.redirectToLogin({ type: 'tab', url: '/pages/files/files' });
            return;
        }
        this.loadFiles();
    },

    onHide() {
        this.hidden = true;
        this.listVersion = (this.listVersion || 0) + 1;
        this.stopPolling();
        this.cancelSelection();
        this.onCloseFileMenu();
    },

    onPullDownRefresh() {
        this.loadFiles().finally(function () { wx.stopPullDownRefresh(); });
    },

    onUnload() {
        this.unloaded = true;
        this.stopPolling();
        this.onCloseFileMenu();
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
        if (this.mutating || this.hidden) return;
        const version = this.listVersion = (this.listVersion || 0) + 1;
        const silent = !!(options && options.silent);
        if (!silent) {
            this.setData({ state: 'loading', errorText: '' });
        }
        try {
            const result = await orderApi.listOrders();
            if (version !== this.listVersion) return;
            const orders = result.orders.map(decorate).filter(order => order.files.length);
            this.syncRunningTasks(result.runningTasks || []);
            this.setOrders(orders, result.retentionDays);
            this.stopPolling();
            if ((result.runningTasks || []).length) {
                this._pollTimer = setTimeout(() => {
                    this.loadFiles({ silent: true });
                }, 3500);
            }
        } catch (error) {
            if (version !== this.listVersion) return;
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

    setOrders(orders, retentionDays = this.data.retentionDays) {
        const files = orders.flatMap(order => order.files);
        const fileRows = orders.flatMap(order => order.files.map(file => ({
            ...file,
            orderId: order.id,
            category: order.category || '',
            createdText: order.createdText,
        })));
        const selected = {};
        files.forEach(file => {
            if (this.data.selected[file.id]) selected[file.id] = true;
        });
        this.setData({
            orders, fileRows, retentionDays, selected,
            state: files.length ? 'ready' : 'empty',
            totalFiles: files.length,
            selecting: this.data.selecting && !!files.length,
            selectedCount: Object.keys(selected).length,
        });
    },

    cancelSelection() {
        this.setData({ selecting: false, selected: {}, selectedCount: 0 });
    },

    startSelection(event) {
        if (this.data.busy || this.data.selecting) return;
        const id = event.currentTarget.dataset.fileId;
        this.setData({ selecting: true, selected: id ? { [id]: true } : {}, selectedCount: id ? 1 : 0 });
    },

    toggleAll() {
        if (this.data.busy) return;
        const selected = {};
        if (this.data.selectedCount !== this.data.totalFiles) {
            this.data.orders.forEach(order => order.files.forEach(file => { selected[file.id] = true; }));
        }
        this.setData({ selected, selectedCount: Object.keys(selected).length });
    },

    onFileMenu(event) {
        if (this.data.busy || this.data.fileMenuVisible) return;
        const { fileId } = event.currentTarget.dataset;
        const file = this.findFile(fileId);
        const category = file && file.category || '';
        const tool = pdfTools.getToolByCategory(category);
        const open = () => {
            if (this.unloaded) return;
            this.setData({
                fileMenuVisible: true,
                fileMenuFileId: fileId,
                fileMenuScanned: category === '文档扫描',
                fileMenuToolKey: tool && category !== '文档扫描' ? tool.key : '',
            });
        };
        if (typeof wx.hideTabBar === 'function') {
            wx.hideTabBar({ animation: false, complete: open });
        } else {
            open();
        }
    },

    onCloseFileMenu() {
        if (!this.data.fileMenuVisible && !this.data.fileMenuFileId) return;
        this.setData({ fileMenuVisible: false, fileMenuFileId: '', fileMenuScanned: false, fileMenuToolKey: '' });
        if (typeof wx.showTabBar === 'function') wx.showTabBar({ animation: false });
    },

    onFileMenuAction(event) {
        const action = event.currentTarget.dataset.action;
        const fileId = this.data.fileMenuFileId;
        const toolKey = this.data.fileMenuToolKey;
        this.onCloseFileMenu();
        if (!fileId) return;
        if (action === 'edit') {
            const file = this.findFile(fileId);
            if (file) return fileEditor.openScannedFile(file);
            return;
        }
        if (action === 'reconvert') return this.reconvertFile(toolKey);
        if (action === 'rename') return this.renameFile(fileId);
        if (action === 'share') {
            const file = this.findFile(fileId);
            if (file) return this.handleFile(file, true);
            return;
        }
        if (action === 'select') return this.startSelection({ currentTarget: { dataset: { fileId } } });
        if (action === 'delete') return this.confirmDelete([fileId]);
    },

    onNoop() {},

    findFile(id) {
        for (const order of this.data.orders) {
            const file = order.files.find(item => item.id === id);
            if (file) return { ...file, category: order.category || '' };
        }
        return null;
    },

    reconvertFile(toolKey) {
        if (!toolKey || !pdfTools.getTool(toolKey)) return;
        wx.navigateTo({
            url: '/pages/pdf/pdf?mode=' + toolKey + '&reconvert=1',
            fail() { wx.showToast({ title: '无法打开转换页面', icon: 'none' }); },
        });
    },

    renameSelected() {
        if (this.data.selectedCount === 1) this.renameFile(Object.keys(this.data.selected)[0]);
    },

    renameFile(id) {
        const file = this.data.orders.flatMap(order => order.files).find(item => item.id === id);
        if (!file || this.data.busy) return;
        const stem = file.filename.replace(/\.[a-z0-9]{1,12}$/i, '');
        wx.showModal({
            title: '重命名',
            editable: true,
            content: stem,
            placeholderText: '请输入文件名，无需填写扩展名',
            confirmText: '保存',
            confirmColor: '#319765',
            success: ({ confirm, content }) => {
                if (!confirm) return;
                const name = (content || '').trim();
                if (!name || /[\\/:*?"<>|\x00-\x1f\x7f]|[.]$/.test(name)) {
                    return wx.showToast({ title: '请输入有效的文件名', icon: 'none' });
                }
                if (name === stem) return;
                return this.changeFiles('已重命名', async () => {
                    const { filename } = await orderApi.renameFile(id, name);
                    scanProjects.renameProject(file.filename, filename);
                    return this.data.orders.map(order => {
                        if (!order.files.some(item => item.id === id)) return order;
                        return {
                            ...order,
                            title: order.title === file.filename ? filename : order.title,
                            files: order.files.map(item => item.id === id ? { ...item, filename } : item),
                        };
                    });
                });
            },
        });
    },

    deleteSelected() {
        this.confirmDelete(Object.keys(this.data.selected));
    },

    confirmDelete(ids) {
        if (this.data.busy || !ids.length) return;
        wx.showModal({
            title: '删除文件',
            content: '确定从云端删除选中的 ' + ids.length + ' 个文件？删除后无法恢复。',
            confirmText: '删除',
            confirmColor: '#DC4141',
            success: ({ confirm }) => {
                if (!confirm) return;
                const removed = new Set(ids);
                return this.changeFiles('已删除', async () => {
                    await orderApi.deleteFiles(ids);
                    return this.data.orders.map(order => ({
                        ...order, files: order.files.filter(file => !removed.has(file.id)),
                    })).filter(order => order.files.length);
                });
            },
        });
    },

    async changeFiles(message, change) {
        if (this.data.busy) return;
        this.mutating = true;
        this.listVersion = (this.listVersion || 0) + 1;
        this.setData({ busy: true });
        wx.showLoading({ title: '处理中', mask: true });
        try {
            const orders = await change();
            this.cancelSelection();
            this.setOrders(orders);
        } catch (error) {
            message = error.message || '操作失败，请稍后重试';
        } finally {
            this.mutating = false;
            this.setData({ busy: false });
            wx.hideLoading();
        }
        wx.showToast({ title: message, icon: 'none' });
        return this.loadFiles({ silent: true });
    },

    findOrder(id) {
        return this.data.orders.find(function (order) { return order.id === id; });
    },

    async handleFile(file, share = false) {
        if (!file || this.data.busy) return;
        const ext = String(file.extension || '').toLowerCase();
        const image = fileFilter.IMAGE_EXTENSIONS.includes(ext);
        if (!share && ext === 'pdf') {
            this.setData({ busy: true });
            try {
                await fileEditor.openPdfFile(file);
            } finally {
                this.setData({ busy: false });
            }
            return;
        }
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
        if (this.data.busy) return;
        const order = this.findOrder(event.currentTarget.dataset.id);
        const fileId = event.currentTarget.dataset.fileId;
        const file = order && order.files.find(function (item) { return item.id === fileId; });
        if (file && this.data.selecting) {
            const selected = { ...this.data.selected };
            if (selected[fileId]) delete selected[fileId];
            else selected[fileId] = true;
            this.setData({ selected, selectedCount: Object.keys(selected).length });
            return;
        }
        return this.handleFile(file);
    },

    onPreview(event) {
        const order = this.findOrder(event.currentTarget.dataset.id);
        if (order) return this.handleFile(order.files[0]);
    },

});

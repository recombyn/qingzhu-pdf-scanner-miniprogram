const previewFile = require('../../utils/files/file-preview');
const orderApi = require('../../utils/wallet/order-api');
const fileFilter = require('../../utils/files/file-filter');
const auth = require('../../utils/core/auth');
const loginFlow = require('../../utils/core/login-flow');
const convertQueue = require('../../utils/files/convert-queue');
const pdfTools = require('../../utils/pdf/pdf-tool-registry');
const fileEditor = require('../../utils/files/file-editor');
const scanProjects = require('../../utils/files/scan-projects');
const reconvert = require('../../utils/files/reconvert');
const filesStore = require('../../utils/files/files');
const downloadToLocalFile = require('../../utils/files/file-download');

const { formatDate, fileOrders } = require('../../utils/files/file-list');

const FILTER_TABS = [
    { key: 'all', label: '全部' },
    { key: 'scan', label: '扫描文件' },
    { key: 'convert', label: '转换文件' },
];

function isScanRow(row) {
    if (!row) return false;
    return scanProjects.isScanFile(row.filename || row.name, row.category, row.orderTitle);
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
    const toolbarPx = 76 * pxPerRpx;
    const rowPx = 96 * pxPerRpx;
    const count = Math.max(8, Math.min(24, Math.ceil((windowHeight - toolbarPx) / rowPx) + 1));
    return Array.from({ length: count }, function (_, index) { return index + 1; });
}

Page({
    data: {
        state: 'loading',
        filterTabs: FILTER_TABS,
        activeTab: 'all',
        orders: [],
        fileRows: [],
        convertingRows: [],
        errorText: '',
        retentionDays: 5,
        busy: false,
        selecting: false,
        selected: {},
        selectedCount: 0,
        totalFiles: 0,
        displayLimit: 15,
        hasMore: false,
        refreshing: false,
        pulling: false,
        skeletonRows: [1, 2, 3, 4, 5],
        fileMenuVisible: false,
        fileMenuFileId: '',
        fileMenuName: '',
        fileMenuToolKey: '',
        fileMenuCanEdit: false,
    },

    onLoad() {
        this.setData({
            skeletonRows: computeSkeletonRows(),
        });
        this._unsubscribeQueue = convertQueue.subscribe((snapshot) => {
            this.markLocalConverting();
            if (snapshot.event && (snapshot.event.type === 'done' || snapshot.event.type === 'error') && auth.isSignedIn()) {
                this.loadFiles({ silent: true });
            }
        });
    },

    onShow() {
        this.hidden = false;
        convertQueue.clearUnread();
        if (!auth.isSignedIn()) {
            this._allFileRows = [];
            this.setData({
                orders: [],
                fileRows: [],
                convertingRows: [],
                totalFiles: 0,
                hasMore: false,
                selecting: false,
                selected: {},
                selectedCount: 0,
                state: 'guest',
            });
            return;
        }
        this.markLocalConverting();
        const hasLoaded = this.data.state === 'ready' || (Array.isArray(this.data.fileRows) && this.data.fileRows.length > 0);
        this.loadFiles({ silent: hasLoaded });
    },

    onLoginTap() {
        loginFlow.redirectToLogin({ type: 'tab', url: '/pages/files/files' });
    },

    onHide() {
        this.hidden = true;
        this.listVersion = (this.listVersion || 0) + 1;
        this.stopPolling();
        this.cancelSelection();
        this.onCloseFileMenu();
    },

    onPullDownRefresh() {
        if (!auth.isSignedIn()) {
            wx.stopPullDownRefresh();
            return;
        }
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

    markLocalConverting() {
        // 只标记本地正在转换的文件行，不单独渲染任务卡片
        this.setOrders(this.data.orders, this.data.retentionDays);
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
            const orders = fileOrders(result);
            this.setOrders(orders, result.retentionDays);
            this.stopPolling();
            this.markLocalConverting();
        } catch (error) {
            if (version !== this.listVersion) return;
            if (error && (error.statusCode === 401 || error.code === 'LOGIN_REQUIRED')) {
                await auth.signOut();
                wx.showToast({ title: '登录状态已过期，请重新登录', icon: 'none' });
                this._allFileRows = [];
                this.setData({
                    orders: [],
                    fileRows: [],
                    convertingRows: [],
                    totalFiles: 0,
                    hasMore: false,
                    state: 'guest',
                });
                return;
            }
            this.setData({ state: 'error', errorText: error && error.message || '文件加载失败，请稍后重试' });
        }
    },

    setOrders(orders, retentionDays = this.data.retentionDays) {
        // 本地 running task：转换中的文件只显示一行（标记 converting），
        // 原文件行（同名源文件）隐藏，转换完成后结果文件自动出现。
        const localTasks = convertQueue.getRunningTasks();
        const convertingIds = new Set();
        localTasks.forEach(task => {
            const sourceStem = String(task.sourceName || '').replace(/\.[a-z0-9]{1,12}$/i, '');
            const term = sourceStem.length >= 3 ? sourceStem : String(task.sourceName || '');
            orders.forEach(order => {
                order.files.forEach(file => {
                    const name = String(file.filename || '');
                    const stem = name.replace(/\.[a-z0-9]{1,12}$/i, '');
                    if ((order.category === task.category || !task.category) && (name.includes(term) || stem.includes(term) || term.includes(stem))) {
                        convertingIds.add(file.id);
                    }
                });
            });
        });
        // 转换中的文件从文件列表过滤掉（不显示原文件行），只保留对应的单项任务行
        const visibleOrders = orders.map(order => ({
            ...order,
            files: order.files.filter(file => !convertingIds.has(file.id)),
        })).filter(order => order.files.length);
        const files = visibleOrders.flatMap(order => order.files);
        const IMAGE_EXT_RE = /\.(?:jpe?g|png|webp|bmp|gif)$/i;
        const allFileRows = visibleOrders.flatMap(order => order.files.map(file => {
            const isImg = IMAGE_EXT_RE.test(String(file.filename || ''))
                || String(file.contentType || '').startsWith('image/');
            return {
                ...file,
                thumbUrl: isImg ? (file.localPath || file.url || '') : '',
                orderId: order.id,
                orderTitle: order.title || '',
                category: file.category || order.category || '',
                createdText: order.createdText,
            };
        }));
        this._allFileRows = allFileRows;
        const allConvertingRows = localTasks.map(function (task) {
            const sourceName = task.sourceName || task.title || '转换中';
            return {
                id: 'converting-' + task.id,
                filename: sourceName,
                icon: fileFilter.getFileIcon(sourceName, 'pdf'),
                sizeText: '',
                createdText: formatDate(task.createdAt),
                converting: true,
            };
        });
        this._allConvertingRows = allConvertingRows;
        this._visibleOrders = visibleOrders;
        this._retentionDays = retentionDays;
        this.applyTabFilter(this.data.activeTab, { resetLimit: false });
    },

    onSelectTab(event) {
        const tab = event && event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.tab;
        if (!tab || tab === this.data.activeTab) return;
        this.applyTabFilter(tab, { resetLimit: true });
    },

    applyTabFilter(tab, options) {
        const activeTab = tab || 'all';
        const allRows = this._allFileRows || [];
        const allConverting = this._allConvertingRows || [];
        const filteredRows = activeTab === 'scan'
            ? allRows.filter(isScanRow)
            : (activeTab === 'convert' ? allRows.filter(row => !isScanRow(row)) : allRows);
        const convertingRows = activeTab === 'scan' ? [] : allConverting;
        this._filteredFileRows = filteredRows;
        const limit = options && options.resetLimit ? 15 : Math.max(15, Number(this.data.displayLimit || 15));
        const fileRows = filteredRows.slice(0, limit);
        const hasMore = filteredRows.length > fileRows.length;
        const selected = {};
        filteredRows.forEach(file => {
            if (this.data.selected[file.id]) selected[file.id] = true;
        });
        const totalFiles = filteredRows.length + convertingRows.length;
        const nextState = this.data.state === 'guest' || this.data.state === 'error'
            ? this.data.state
            : (totalFiles > 0 ? 'ready' : 'empty');
        this.setData({
            activeTab,
            orders: this._visibleOrders || this.data.orders,
            fileRows,
            convertingRows,
            retentionDays: this._retentionDays !== undefined ? this._retentionDays : this.data.retentionDays,
            selected,
            displayLimit: limit,
            hasMore,
            state: nextState,
            totalFiles,
            selecting: this.data.selecting && !!filteredRows.length,
            selectedCount: Object.keys(selected).length,
        });
    },

    onLoadMore() {
        const all = this._filteredFileRows || this._allFileRows || [];
        if (!this.data.hasMore || !all.length) return;
        const nextLimit = Number(this.data.displayLimit || 15) + 15;
        const fileRows = all.slice(0, nextLimit);
        this.setData({
            displayLimit: nextLimit,
            fileRows,
            hasMore: all.length > fileRows.length,
        });
    },

    onPullStart() {
        if (!this.data.pulling) this.setData({ pulling: true });
    },

    onPullEnd() {
        if (this.data.pulling) this.setData({ pulling: false });
    },

    onRefresherRefresh() {
        if (!auth.isSignedIn()) {
            this.setData({ refreshing: false, pulling: false, state: 'guest' });
            return;
        }
        this.setData({ refreshing: true, displayLimit: 15 });
        this.loadFiles({ silent: true }).finally(() => {
            this.setData({ refreshing: false, pulling: false });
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
        const rows = this._filteredFileRows || this._allFileRows || [];
        const selected = {};
        if (this.data.selectedCount !== rows.length) {
            rows.forEach(file => { selected[file.id] = true; });
        }
        this.setData({ selected, selectedCount: Object.keys(selected).length });
    },

    openFileDetail(file) {
        if (!file || file.converting) return;
        const fileName = file.filename || file.name;
        if (
            scanProjects.isScanFile(fileName, file.category, file.orderTitle)
            && (scanProjects.findProject(fileName) || scanProjects.findProject(file.id) || scanProjects.findProject(file.orderTitle))
        ) {
            fileEditor.openScannedFile(file);
            return;
        }
        try {
            wx.setStorageSync('qingzhu_active_pdf_file_detail', file);
        } catch {
            // ignore storage errors
        }
        wx.navigateTo({
            url: '/pages/file-detail/file-detail?id=' + encodeURIComponent(file.id || ''),
            success(res) {
                if (res && res.eventChannel && typeof res.eventChannel.emit === 'function') {
                    res.eventChannel.emit('file', file);
                }
            },
        });
    },

    onFileMenu(event) {
        if (this.data.busy) return;
        if (this.data.selecting) return this.onOpenFile(event);
        const { fileId } = event.currentTarget.dataset;
        const file = this.findFile(fileId);
        if (!file || file.converting) return;
        this.openFileDetail(file);
    },

    onCloseFileMenu() {
        if (!this.data.fileMenuVisible && !this.data.fileMenuFileId) return;
        this.setData({
            fileMenuVisible: false,
            fileMenuFileId: '',
            fileMenuName: '',
            fileMenuToolKey: '',
            fileMenuCanEdit: false,
        });
        if (typeof wx.showTabBar === 'function') wx.showTabBar({ animation: false });
    },

    onFileMenuAction(event) {
        const action = event.detail.action;
        const fileId = this.data.fileMenuFileId;
        const toolKey = this.data.fileMenuToolKey;
        this.onCloseFileMenu();
        if (!fileId) return;
        if (action === 'preview') return previewFile(this, this.findFile(fileId));
        if (action === 'edit') return fileEditor.openScannedFile(this.findFile(fileId));
        if (action === 'download') return this.downloadFile(fileId);
        if (action === 'reconvert') return this.reconvertFile(toolKey, this.findFile(fileId));
        if (action === 'rename') return this.renameFile(fileId);
        if (action === 'share') {
            const file = this.findFile(fileId);
            if (file) return this.handleFile(file, true);
            return;
        }
        if (action === 'delete') return this.confirmDelete([fileId]);
    },

    findFile(id) {
        for (const order of this.data.orders) {
            const file = order.files.find(item => item.id === id);
            if (file) {
                return {
                    ...file,
                    orderId: order.id,
                    orderTitle: order.title || '',
                    category: file.category || order.category || '',
                };
            }
        }
        return null;
    },

    async reconvertFile(toolKey, file) {
        if (!toolKey || !pdfTools.getTool(toolKey) || !file || this.data.busy) return;
        this.setData({ busy: true });
        try {
            await reconvert.openWithFile(toolKey, file);
        } finally {
            this.setData({ busy: false });
        }
    },

    // 下载文件并更新当前列表中的本地路径。
    async downloadFile(id) {
        const file = this.findFile(id);
        if (!file || this.data.busy) return;
        this.setData({ busy: true });
        wx.showLoading({ title: '正在下载', mask: true });
        try {
            const saved = await downloadToLocalFile(file, file.category);
            const orders = this.data.orders.map(order => ({
                ...order,
                files: order.files.map(item => item.id === id ? saved : item),
            }));
            this.setOrders(orders);
            wx.showToast({ title: '已保存到本地文件', icon: 'none' });
        } catch (error) {
            wx.showToast({ title: error.message || '文件下载失败，请稍后重试', icon: 'none' });
        } finally {
            wx.hideLoading();
            this.setData({ busy: false });
        }
    },

    renameSelected() {
        if (this.data.selectedCount === 1) this.renameFile(Object.keys(this.data.selected)[0]);
    },

    renameFile(id) {
        const file = this.findFile(id);
        if (!file || this.data.busy) return;
        const stem = file.filename.replace(/\.[a-z0-9]{1,12}$/i, '');
        const extension = file.filename.match(/\.[a-z0-9]{1,12}$/i);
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
                    let filename = name + (extension ? extension[0] : '');
                    if (file.isLocal) {
                        filesStore.renameFile(id, filename);
                    } else {
                        const renamed = await orderApi.renameFile(id, name);
                        filename = renamed.filename || filename;
                    }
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
        const files = ids.map(id => this.findFile(id)).filter(Boolean);
        wx.showModal({
            title: '删除文件',
            content: '确定删除这 ' + ids.length + ' 个文件？',
            confirmText: '删除',
            confirmColor: '#DC4141',
            success: ({ confirm }) => {
                if (!confirm) return;
                const removed = new Set(ids);
                return this.changeFiles('已删除', async () => {
                    const localIds = files.filter(file => file.isLocal).map(file => file.id);
                    const cloudIds = files.filter(file => !file.isLocal).map(file => file.id);
                    if (cloudIds.length) await orderApi.deleteFiles(cloudIds);
                    localIds.forEach(id => filesStore.deleteFile(id));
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
                await fileEditor.openScannedFile(Object.assign({}, file, {
                    localPath: file.localPath || file.filePath || '',
                }));
            } finally {
                this.setData({ busy: false });
            }
            return;
        }
        if (!share && image) {
            const imagePath = file.localPath || file.filePath || file.url;
            wx.previewImage({ current: imagePath, urls: [imagePath] });
            return;
        }
        this.setData({ busy: true });
        wx.showLoading({ title: share ? '正在准备分享' : '正在打开', mask: true });
        let filePath = file.localPath || file.filePath || '';
        let temporary = false;
        try {
            if (!filePath && file.url) {
                filePath = await orderApi.downloadFile(file.url, file.filename);
                temporary = true;
            }
            if (!filePath) throw new Error('文件地址无效');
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
                if (temporary && !preview) wx.getFileSystemManager().unlink({ filePath, fail() {} });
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
        if (!file) return;
        if (this.data.selecting) {
            const selected = { ...this.data.selected };
            if (selected[fileId]) delete selected[fileId];
            else selected[fileId] = true;
            this.setData({ selected, selectedCount: Object.keys(selected).length });
            return;
        }
        return this.openFileDetail({
            ...file,
            orderId: order.id,
            orderTitle: order.title || '',
            category: file.category || order.category || '',
        });
    },

    onPreview(event) {
        const order = this.findOrder(event.currentTarget.dataset.id);
        if (order) return this.handleFile(order.files[0]);
    },

});

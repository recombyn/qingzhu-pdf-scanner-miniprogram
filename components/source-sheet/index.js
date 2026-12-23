const filesStore = require('../../utils/files/files');
const { fileOrders, localSourceOrder } = require('../../utils/files/file-list');
const orderApi = require('../../utils/wallet/order-api');

const OPTION_PRESETS = {
    image: [
        { key: 'camera', label: '拍照', icon: '/assets/icons/picker-camera.svg' },
        { key: 'album', label: '本地图片', icon: '/assets/icons/picker-album.svg' },
        { key: 'wechat-image', label: '微信图片', icon: '/assets/icons/picker-wechat.svg' },
    ],
    ocr: [
        { key: 'camera', label: '拍照', icon: '/assets/icons/picker-camera.svg' },
        { key: 'album', label: '本地图片', icon: '/assets/icons/picker-album.svg' },
        { key: 'wechat-file', label: '微信文件', icon: '/assets/icons/picker-wechat.svg' },
        { key: 'local-file', label: '文件列表', icon: '/assets/icons/picker-local.svg' },
    ],
    file: [
        { key: 'wechat-file', label: '微信文件', icon: '/assets/icons/picker-wechat.svg' },
        { key: 'local-file', label: '文件列表', icon: '/assets/icons/picker-local.svg' },
    ],
};

Component({
    properties: {
        visible: {
            type: Boolean,
            value: false,
            observer() {
                this.loadVersion = (this.loadVersion || 0) + 1;
                this.setData({ localListMode: false, localFiles: [], refreshing: false, pulling: false, localLoading: false });
            },
        },
        mode: {
            type: String,
            value: 'file',
            observer() {
                this.syncOptions();
            },
        },
        extensions: {
            type: Array,
            value: ['pdf'],
        },
    },

    data: {
        options: OPTION_PRESETS.file,
        localListMode: false,
        localFiles: [],
        localLoading: false,
        refreshing: false,
        pulling: false,
        listError: '',
        skeletonRows: [1, 2, 3, 4],
    },

    pageLifetimes: {
        show() {
            if (this.data.visible && this.data.localListMode) this.openLocalList();
        },
    },

    lifetimes: {
        attached() {
            this.syncOptions();
        },
    },

    methods: {
        syncOptions() {
            const list = OPTION_PRESETS[this.data.mode] || OPTION_PRESETS.file;
            this.setData({ options: list });
        },

        onOptionTap(event) {
            const key = event.currentTarget.dataset.key;
            if (key === 'local-file') {
                this.openLocalList();
                return;
            }
            this.triggerEvent('select', { source: key });
        },

        onPullStart() {
            if (!this.data.pulling) this.setData({ pulling: true });
        },

        onPullEnd() {
            if (this.data.pulling) this.setData({ pulling: false });
        },

        onLocalRefresh() {
            return this.openLocalList(true);
        },

        async openLocalList(refresh = false) {
            const version = this.loadVersion = (this.loadVersion || 0) + 1;
            const owner = filesStore.currentOwner();
            this.setData({ localListMode: true, localLoading: true, refreshing: refresh, localFiles: [] });
            const allowed = (this.data.extensions || []).map(function (ext) {
                return String(ext).toLowerCase();
            });
            let orders = [];
            let listError = '';
            if (owner) {
                try {
                    const result = await orderApi.listOrders();
                    if (version !== this.loadVersion) return;
                    orders = fileOrders(result);
                    const local = localSourceOrder();
                    if (local) orders.push(local);
                } catch (error) {
                    const expired = error.statusCode === 401 || error.code === 'LOGIN_REQUIRED';
                    const local = !expired && localSourceOrder();
                    if (local) orders = [local];
                    else listError = expired ? '请先登录后查看文件' : '文件加载失败，请下拉重试';
                }
            } else {
                listError = '请先登录后查看文件';
            }
            const saved = orders.flatMap(order => order.files)
                .filter(file => !allowed.length || allowed.includes(file.extension))
                .map(file => ({ ...file, name: file.filename }));
            const checked = await Promise.all(saved.map(file => {
                if (!file.isLocal) return file;
                return new Promise(resolve => {
                    wx.getFileSystemManager().access({
                        path: file.filePath,
                        success: () => resolve(file),
                        fail: () => resolve(null),
                    });
                }).catch(() => null);
            }));
            if (version !== this.loadVersion) return;
            if (owner !== filesStore.currentOwner()) return this.openLocalList();
            this.listOwner = owner;
            this.setData({ listError, localFiles: checked.filter(Boolean), localLoading: false, refreshing: false, pulling: false });
        },

        onBackToOptions() {
            this.loadVersion += 1;
            this.setData({ localListMode: false, localFiles: [], refreshing: false, pulling: false, localLoading: false });
        },

        async onSelectLocalFile(event) {
            if (this.selecting || this.data.localLoading) return;
            const id = event.currentTarget.dataset.id;
            const version = this.loadVersion;
            const file = this.data.localFiles.find(item => item.id === id);
            if (!file || this.listOwner !== filesStore.currentOwner()) return this.openLocalList();
            if (file.isLocal && !filesStore.readFiles().some(item => item.id === id)) return this.openLocalList();
            this.selecting = true;
            let failure;
            try {
                if (!file.isLocal) wx.showLoading({ title: '正在读取文件', mask: true });
                const path = file.isLocal ? file.filePath : await orderApi.downloadFile(file.url, file.name);
                if (version !== this.loadVersion || this.listOwner !== filesStore.currentOwner()) return;
                this.triggerEvent('selectlocal', {
                    file: {
                        name: file.name, path, size: Number(file.size || 0), existingFile: true,
                        fileId: file.isLocal ? '' : id, localFileId: file.isLocal ? id : '',
                        isLocal: !!file.isLocal, url: file.url || '',
                    },
                });
            } catch (error) {
                failure = error.message || '文件读取失败';
            } finally {
                this.selecting = false;
                if (!file.isLocal) wx.hideLoading();
                if (failure && version === this.loadVersion) wx.showToast({ title: failure, icon: 'none' });
            }
        },

        onClose() {
            this.loadVersion += 1;
            this.setData({ localListMode: false, localFiles: [], refreshing: false, pulling: false, localLoading: false });
            this.triggerEvent('close');
        },

        stopBubble() {},
    },
});

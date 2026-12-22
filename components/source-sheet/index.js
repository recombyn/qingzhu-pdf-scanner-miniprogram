const filesStore = require('../../utils/files');
const fileFilter = require('../../utils/file-filter');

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
        { key: 'local-file', label: '本机已存', icon: '/assets/icons/picker-local.svg' },
    ],
    file: [
        { key: 'wechat-file', label: '微信文件', icon: '/assets/icons/picker-wechat.svg' },
        { key: 'local-file', label: '本机已存', icon: '/assets/icons/picker-local.svg' },
    ],
};

Component({
    properties: {
        visible: {
            type: Boolean,
            value: false,
            observer() {
                this.loadVersion = (this.loadVersion || 0) + 1;
                this.setData({ localListMode: false, localFiles: [], refreshing: false, localLoading: false });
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
            const saved = filesStore.readFiles().filter(function (file) {
                if (!allowed.length) return true;
                const ext = inferExt(file.name, file.type);
                return allowed.includes(ext);
            }).map(function (file) {
                const ext = inferExt(file.name, file.type);
                return Object.assign({}, file, {
                    extLabel: ext.toUpperCase().slice(0, 4),
                    icon: fileFilter.getFileIcon(file.name, file.type),
                    sizeText: formatSize(file.size),
                });
            });
            const checked = await Promise.all(saved.map(file => new Promise(resolve => {
                wx.getFileSystemManager().access({
                    path: file.filePath,
                    success: () => resolve(file),
                    fail: () => resolve(null),
                });
            }).catch(() => null)));
            if (version !== this.loadVersion) return;
            if (owner !== filesStore.currentOwner()) return this.openLocalList();
            this.setData({ localFiles: checked.filter(Boolean), localLoading: false, refreshing: false });
        },

        onBackToOptions() {
            this.loadVersion += 1;
            this.setData({ localListMode: false, localFiles: [], refreshing: false, localLoading: false });
        },

        onSelectLocalFile(event) {
            const id = event.currentTarget.dataset.id;
            const file = filesStore.readFiles().find(function (item) { return item.id === id; });
            if (!file) return this.openLocalList();
            this.triggerEvent('selectlocal', {
                file: {
                    name: file.name,
                    path: file.filePath,
                    size: Number(file.size || 0),
                },
            });
        },

        onClose() {
            this.loadVersion += 1;
            this.setData({ localListMode: false, localFiles: [], refreshing: false, localLoading: false });
            this.triggerEvent('close');
        },

        stopBubble() {},
    },
});

function inferExt(name, type) {
    const match = String(name || '').match(/\.([a-z0-9]{1,8})$/i);
    return ((match && match[1]) || String(type || 'pdf')).toLowerCase();
}

function formatSize(bytes) {
    const value = Number(bytes || 0);
    if (value >= 1024 * 1024) return (value / 1024 / 1024).toFixed(1) + ' MB';
    if (value >= 1024) return Math.round(value / 1024) + ' KB';
    return Math.max(1, value) + ' B';
}

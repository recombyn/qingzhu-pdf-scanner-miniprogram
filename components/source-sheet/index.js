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
            observer(val) {
                if (val) this.setData({ localListMode: false });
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

        openLocalList() {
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
            this.setData({
                localListMode: true,
                localFiles: saved,
            });
        },

        onBackToOptions() {
            this.setData({ localListMode: false });
        },

        onSelectLocalFile(event) {
            const id = event.currentTarget.dataset.id;
            const file = this.data.localFiles.find(function (item) { return item.id === id; });
            if (!file) return;
            this.triggerEvent('selectlocal', {
                file: {
                    name: file.name,
                    path: file.filePath,
                    size: Number(file.size || 0),
                },
            });
        },

        onClose() {
            this.setData({ localListMode: false });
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

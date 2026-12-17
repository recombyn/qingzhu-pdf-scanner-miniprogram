const filesStore = require('../../utils/files');
const fileFilter = require('../../utils/file-filter');

Page({
    data: {
        files: [],
    },

    onShow() {
        this.loadFiles();
    },

    loadFiles() {
        const files = filesStore.readFiles().map(function (file) {
            const ext = inferExtension(file.name, file.type);
            const sizeText = formatSize(file.size);
            const metaText = file.pages ? (file.pages + ' 页 · ' + sizeText) : sizeText;
            return Object.assign({}, file, {
                extLabel: ext.toUpperCase().slice(0, 4),
                icon: fileFilter.getFileIcon(file.name, file.type),
                sizeText,
                metaText,
                timeText: formatDate(file.createdAt),
            });
        });
        this.setData({ files });
    },

    onOpen(event) {
        const filePath = event.currentTarget.dataset.path;
        const type = event.currentTarget.dataset.type || 'pdf';
        if (!filePath) return;
        const imageTypes = ['jpg', 'jpeg', 'png', 'webp'];
        if (imageTypes.includes(String(type).toLowerCase())) {
            wx.previewImage({ current: filePath, urls: [filePath] });
            return;
        }
        const openableTypes = ['doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'pdf'];
        const fileType = openableTypes.includes(String(type).toLowerCase()) ? String(type).toLowerCase() : 'pdf';
        wx.openDocument({
            filePath,
            fileType,
            showMenu: true,
            fail() { wx.showToast({ title: '该格式请点击分享后打开', icon: 'none' }); },
        });
    },

    onShare(event) {
        const id = event.currentTarget.dataset.id;
        const file = this.data.files.find(function (item) { return item.id === id; });
        if (!file) return;
        wx.shareFileMessage({
            filePath: file.filePath,
            fileName: file.name,
            fail(error) {
                if (error && /cancel/i.test(error.errMsg || '')) return;
                wx.showToast({ title: '文件分享失败', icon: 'none' });
            },
        });
    },

    onDelete(event) {
        const id = event.currentTarget.dataset.id;
        const file = this.data.files.find(function (item) { return item.id === id; });
        if (!file) return;
        wx.showModal({
            title: '删除文件',
            content: '确定删除“' + file.name + '”吗？',
            confirmColor: '#C65353',
            success: (result) => {
                if (!result.confirm) return;
                filesStore.deleteFile(id);
                this.loadFiles();
            },
        });
    },
});

function inferExtension(name, type) {
    const match = String(name || '').match(/\.([a-z0-9]+)$/i);
    return (match && match[1]) || String(type || 'pdf');
}

function formatSize(bytes) {
    const value = Number(bytes || 0);
    if (value >= 1024 * 1024) return (value / 1024 / 1024).toFixed(1) + ' MB';
    if (value >= 1024) return Math.round(value / 1024) + ' KB';
    return Math.max(1, value) + ' B';
}

function formatDate(timestamp) {
    const date = new Date(Number(timestamp) || Date.now());
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    const hour = String(date.getHours()).padStart(2, '0');
    const minute = String(date.getMinutes()).padStart(2, '0');
    return month + '-' + day + ' ' + hour + ':' + minute;
}

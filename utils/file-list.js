const filesStore = require('./files');
const fileFilter = require('./file-filter');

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

function localSourceOrder() {
    const records = filesStore.readFiles().filter(function (record) { return record.isSource; });
    if (!records.length) return null;
    return decorate({
        id: 'local-source-files',
        title: '本地原文件',
        category: '',
        createdAt: Math.max.apply(null, records.map(function (record) { return record.createdAt; })),
        files: records.map(function (record) {
            return {
                id: record.id,
                filename: record.name,
                size: record.size,
                filePath: record.filePath,
                category: record.category,
                isLocal: true,
                isSource: true,
            };
        }),
    });
}

function fileOrders(result) {
    const orders = result.orders.map(decorate).filter(order => order.files.length);
    const local = localSourceOrder();
    if (local) orders.push(local);
    return orders;
}

module.exports = { formatDate, fileOrders, localSourceOrder };

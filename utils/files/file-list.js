const filesStore = require('./files');
const fileFilter = require('./file-filter');
const { pad, formatDate, formatSize } = require('../core/format');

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
    return result.orders.map(decorate).filter(order => order.files.length);
}

module.exports = { formatDate, fileOrders, localSourceOrder };

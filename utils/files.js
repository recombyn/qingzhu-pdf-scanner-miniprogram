const STORAGE_KEY = 'qingzhu_scan_files_v1';
const MAX_RECORDS = 80;

function readFiles() {
    try {
        const records = wx.getStorageSync(STORAGE_KEY);
        return Array.isArray(records) ? records : [];
    } catch (error) {
        return [];
    }
}

function writeFiles(records) {
    wx.setStorageSync(STORAGE_KEY, records);
}

function createId() {
    return 'qz-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
}

function statFile(filePath) {
    return new Promise(function (resolve) {
        wx.getFileSystemManager().stat({
            path: filePath,
            success(result) { resolve(Number(result.stats && result.stats.size) || 0); },
            fail() { resolve(0); },
        });
    });
}

async function addFile(input) {
    const options = input || {};
    if (!options.filePath) throw new Error('文件路径无效');
    const size = await statFile(options.filePath);
    const record = {
        id: createId(),
        name: String(options.name || '青竹文档.pdf'),
        type: String(options.type || 'pdf'),
        category: String(options.category || ''),
        filePath: options.filePath,
        size,
        pages: Number(options.pages || 1),
        createdAt: Date.now(),
    };
    const records = [record].concat(readFiles());
    records.slice(MAX_RECORDS).forEach(function (item) {
        wx.getFileSystemManager().unlink({ filePath: item.filePath, fail() {} });
    });
    writeFiles(records.slice(0, MAX_RECORDS));
    return record;
}

function deleteFile(id) {
    const records = readFiles();
    const target = records.find(function (item) { return item.id === id; });
    writeFiles(records.filter(function (item) { return item.id !== id; }));
    if (target) wx.getFileSystemManager().unlink({ filePath: target.filePath, fail() {} });
}

function clearFiles() {
    const records = readFiles();
    records.forEach(function (item) {
        wx.getFileSystemManager().unlink({ filePath: item.filePath, fail() {} });
    });
    writeFiles([]);
}

module.exports = {
    readFiles,
    addFile,
    deleteFile,
    clearFiles,
};

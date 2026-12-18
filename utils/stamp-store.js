const STORAGE_KEY = 'qingzhu_pdf_custom_stamps_v1';

function readStamps() {
    try {
        const list = wx.getStorageSync(STORAGE_KEY);
        return Array.isArray(list) ? list : [];
    } catch (error) {
        return [];
    }
}

function writeStamps(list) {
    try {
        wx.setStorageSync(STORAGE_KEY, Array.isArray(list) ? list : []);
    } catch (error) {}
}

function addStamp(record) {
    const list = readStamps();
    const item = Object.assign({
        id: 'st_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        name: '自定义签章',
        kind: 'circle',
        path: '',
        width: 320,
        height: 320,
        createdAt: Date.now(),
    }, record || {});
    list.unshift(item);
    writeStamps(list.slice(0, 24));
    return item;
}

function removeStamp(id) {
    const list = readStamps();
    const target = list.find(function (item) { return item.id === id; });
    const next = list.filter(function (item) { return item.id !== id; });
    writeStamps(next);
    if (target && target.path && typeof wx.getFileSystemManager === 'function') {
        wx.getFileSystemManager().unlink({ filePath: target.path, fail() {} });
    }
    return next;
}

module.exports = {
    readStamps,
    addStamp,
    removeStamp,
};

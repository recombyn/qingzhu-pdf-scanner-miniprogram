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
    } catch (error) {
        // 存储空间不足或写入受限时放弃本次保存，保留已有印章
    }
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

function saveStamp(options) {
    const opts = options || {};
    const tempFilePath = String(opts.tempFilePath || opts.path || '');
    return new Promise(function (resolve, reject) {
        if (!tempFilePath) {
            reject(new Error('签章图片路径无效'));
            return;
        }
        const finalize = function (savedPath) {
            const item = addStamp({
                name: opts.name || '自定义签章',
                kind: opts.kind || 'circle',
                path: savedPath,
                width: opts.width || 360,
                height: opts.height || 360,
            });
            resolve(item);
        };
        if (typeof wx.getFileSystemManager === 'function' && wx.env && wx.env.USER_DATA_PATH) {
            const fs = wx.getFileSystemManager();
            const targetPath = wx.env.USER_DATA_PATH + '/qz_stamp_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6) + '.png';
            fs.copyFile({
                srcPath: tempFilePath,
                destPath: targetPath,
                success() { finalize(targetPath); },
                fail() { finalize(tempFilePath); },
            });
            return;
        }
        finalize(tempFilePath);
    });
}

module.exports = {
    readStamps,
    listStamps: readStamps,
    addStamp,
    saveStamp,
    removeStamp,
};

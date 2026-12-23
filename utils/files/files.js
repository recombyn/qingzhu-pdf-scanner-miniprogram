const auth = require('../core/auth');
const config = require('../core/config');

// Legacy records have no owner. Never assign them to the next account to sign in.
function currentOwner() {
    const user = auth.getCachedUser();
    return user && user.id ? config.WECHAT_APPID + ':' + user.id : '';
}

function storageKey(owner) {
    return 'qingzhu_scan_files_v2:' + owner;
}

function requireOwner(owner) {
    if (!owner || owner !== currentOwner()) throw new Error('请使用原账号登录后保存文件');
}
const MAX_RECORDS = 80;

function readFiles() {
    try {
        const owner = currentOwner();
        if (!owner) return [];
        const records = wx.getStorageSync(storageKey(owner));
        return Array.isArray(records) ? records : [];
    } catch (error) {
        return [];
    }
}

function writeFiles(records) {
    const owner = currentOwner();
    if (owner) wx.setStorageSync(storageKey(owner), records);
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

function copyToUserData(filePath, name) {
    const userDataPath = String(wx.env && wx.env.USER_DATA_PATH || '').replace(/\/+$/, '');
    if (!userDataPath) return Promise.reject(new Error('无法保存原始文件'));
    if (filePath === userDataPath || filePath.indexOf(userDataPath + '/') === 0) {
        return Promise.resolve(filePath);
    }
    const extension = String(name || '').match(/\.([a-z0-9]{1,10})$/i);
    const destination = userDataPath + '/qingzhu-source-' + Date.now() + '-'
        + Math.random().toString(36).slice(2, 8) + (extension ? '.' + extension[1].toLowerCase() : '');
    return new Promise(function (resolve, reject) {
        wx.getFileSystemManager().copyFile({
            srcPath: filePath,
            destPath: destination,
            success() { resolve(destination); },
            fail(error) { reject(new Error(error && error.errMsg || '无法保存原始文件')); },
        });
    });
}

async function addFile(input, owner = currentOwner()) {
    requireOwner(owner);
    const options = input || {};
    if (!options.filePath) throw new Error('文件路径无效');
    const size = await statFile(options.filePath);
    requireOwner(owner);
    const record = {
        id: createId(),
        name: String(options.name || '青竹文档.pdf'),
        type: String(options.type || 'pdf'),
        category: String(options.category || ''),
        filePath: options.filePath,
        size,
        pages: Number(options.pages || 1),
        createdAt: Date.now(),
        isSource: Boolean(options.isSource),
    };
    const records = [record].concat(readFiles());
    records.slice(MAX_RECORDS).forEach(function (item) {
        wx.getFileSystemManager().unlink({ filePath: item.filePath, fail() {} });
    });
    writeFiles(records.slice(0, MAX_RECORDS));
    return record;
}

async function addSourceFile(input, owner = currentOwner()) {
    requireOwner(owner);
    const options = input || {};
    if (!options.filePath) throw new Error('原始文件路径无效');
    const filePath = await copyToUserData(options.filePath, options.name);
    try {
        return await addFile(Object.assign({}, options, { filePath, isSource: true }), owner);
    } catch (error) {
        if (filePath !== options.filePath) {
            wx.getFileSystemManager().unlink({ filePath, fail() {} });
        }
        throw error;
    }
}

function deleteFile(id) {
    const records = readFiles();
    const target = records.find(function (item) { return item.id === id; });
    writeFiles(records.filter(function (item) { return item.id !== id; }));
    if (target) wx.getFileSystemManager().unlink({ filePath: target.filePath, fail() {} });
}

function renameFile(id, name) {
    const records = readFiles();
    const target = records.find(function (item) { return item.id === id; });
    if (!target) throw new Error('本地文件不存在');
    target.name = String(name || '').trim();
    writeFiles(records);
    return target;
}

function clearFiles() {
    const records = readFiles();
    records.forEach(function (item) {
        wx.getFileSystemManager().unlink({ filePath: item.filePath, fail() {} });
    });
    writeFiles([]);
}

module.exports = {
    currentOwner,
    readFiles,
    addFile,
    addSourceFile,
    deleteFile,
    renameFile,
    clearFiles,
};

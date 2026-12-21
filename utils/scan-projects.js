const STORAGE_KEY = 'qingzhu_scan_projects_v1';
const MAX_PROJECTS = 20;

function readAll() {
    try {
        const records = wx.getStorageSync(STORAGE_KEY);
        return Array.isArray(records) ? records : [];
    } catch (error) {
        return [];
    }
}

function writeAll(records) {
    try {
        wx.setStorageSync(STORAGE_KEY, records);
    } catch (error) {
        // ignore storage failure
    }
}

function unlink(path) {
    if (!path) return;
    try {
        wx.getFileSystemManager().unlink({ filePath: path, fail() {} });
    } catch (error) {
        // ignore cleanup failure
    }
}

function copyFile(source, target) {
    return new Promise(function (resolve) {
        try {
            wx.getFileSystemManager().copyFile({
                srcPath: source,
                destPath: target,
                success() { resolve(true); },
                fail() { resolve(false); },
            });
        } catch (error) {
            resolve(false);
        }
    });
}

async function saveProject(name, info) {
    const appRoot = wx.env && wx.env.USER_DATA_PATH;
    if (!appRoot || !name) return null;
    const inputPages = Array.isArray(info && info.pages) ? info.pages : [];
    const records = readAll();
    const existing = records.findIndex(function (record) { return record.name === name; });
    if (existing >= 0) {
        (records[existing].pages || []).forEach(function (page) { unlink(page.path); });
        records.splice(existing, 1);
    }
    const pages = [];
    const stamp = Date.now();
    for (let index = 0; index < inputPages.length; index += 1) {
        const page = inputPages[index] || {};
        if (!page.path) continue;
        let target = page.path;
        if (target.indexOf(appRoot) !== 0) {
            target = appRoot + '/qz-scan-project-' + stamp + '-' + index + '.jpg';
            if (!await copyFile(page.path, target)) continue;
        }
        pages.push({ path: target, width: Number(page.width) || 0, height: Number(page.height) || 0 });
    }
    if (!pages.length) return null;
    const record = {
        name,
        docTitle: String(info && info.docTitle || '').trim(),
        pages,
        updatedAt: stamp,
    };
    records.unshift(record);
    while (records.length > MAX_PROJECTS) {
        const removed = records.pop();
        (removed.pages || []).forEach(function (page) { unlink(page.path); });
    }
    writeAll(records);
    return record;
}

function findProject(name) {
    const target = String(name || '').trim();
    if (!target) return null;
    return readAll().find(function (record) { return record.name === target; }) || null;
}

function renameProject(oldName, newName) {
    const from = String(oldName || '').trim();
    const to = String(newName || '').trim();
    if (!from || !to || from === to) return;
    const records = readAll();
    let changed = false;
    records.forEach(function (record) {
        if (record.name === from) {
            record.name = to;
            changed = true;
        }
    });
    if (changed) writeAll(records);
}

module.exports = {
    saveProject,
    findProject,
    renameProject,
};

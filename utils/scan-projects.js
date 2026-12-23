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

function normalizeName(value) {
    return String(value || '')
        .trim()
        .toLowerCase()
        .replace(/\.[a-z0-9]{1,10}$/i, '')
        .replace(/\s+/g, '');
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

function saveTempFile(source, target) {
    return new Promise(function (resolve) {
        try {
            wx.getFileSystemManager().saveFile({
                tempFilePath: source,
                filePath: target,
                success(result) { resolve(result && result.savedFilePath || target); },
                fail() { resolve(''); },
            });
        } catch (error) {
            resolve('');
        }
    });
}

// 将临时画布文件持久化到用户目录：优先 copyFile，失败时回退官方 saveFile。
async function persistPage(source, target) {
    if (await copyFile(source, target)) return target;
    return saveTempFile(source, target);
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
    const aliases = Array.isArray(info && info.aliases)
        ? info.aliases.map(function (item) { return String(item || '').trim(); }).filter(Boolean)
        : [];
    if (aliases.indexOf(name) < 0) aliases.unshift(name);
    const docTitle = String(info && info.docTitle || '').trim();
    if (docTitle && aliases.indexOf(docTitle) < 0) aliases.push(docTitle);
    for (let index = 0; index < inputPages.length; index += 1) {
        const page = inputPages[index] || {};
        if (!page.path) continue;
        let target = page.path;
        if (target.indexOf(appRoot) !== 0) {
            target = appRoot + '/qz-scan-project-' + stamp + '-' + index + '.jpg';
            target = await persistPage(page.path, target);
            if (!target) continue;
        }
        pages.push({ path: target, width: Number(page.width) || 0, height: Number(page.height) || 0 });
    }
    if (!pages.length) return null;
    const record = {
        name,
        docTitle,
        fileId: String(info && info.fileId || '').trim(),
        aliases,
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
    const records = readAll();
    const exact = records.find(function (record) {
        return record.name === target || record.fileId === target
            || (Array.isArray(record.aliases) && record.aliases.indexOf(target) >= 0);
    });
    if (exact) return exact;
    const normalized = normalizeName(target);
    if (!normalized) return null;
    return records.find(function (record) {
        if (normalizeName(record.name) === normalized) return true;
        if (normalizeName(record.docTitle) === normalized) return true;
        return Array.isArray(record.aliases) && record.aliases.some(function (alias) {
            return normalizeName(alias) === normalized;
        });
    }) || null;
}

function renameProject(oldName, newName) {
    const from = String(oldName || '').trim();
    const to = String(newName || '').trim();
    if (!from || !to || from === to) return;
    const records = readAll();
    const normalizedFrom = normalizeName(from);
    let changed = false;
    records.forEach(function (record) {
        const matched = record.name === from
            || (Array.isArray(record.aliases) && record.aliases.indexOf(from) >= 0)
            || normalizeName(record.name) === normalizedFrom;
        if (matched) {
            record.name = to;
            const aliases = Array.isArray(record.aliases) ? record.aliases : [];
            if (aliases.indexOf(to) < 0) aliases.push(to);
            record.aliases = aliases;
            changed = true;
        }
    });
    if (changed) writeAll(records);
}

function isScanCategory(category, title) {
    const value = String(category || '').trim();
    return value === '文档扫描' || value === '扫描'
        || /文档扫描/.test(String(title || ''));
}

function isScanFile(name, category, title) {
    return isScanCategory(category, title) || Boolean(findProject(name));
}

module.exports = {
    saveProject,
    findProject,
    renameProject,
    normalizeName,
    isScanCategory,
    isScanFile,
};

const STORAGE_KEY = 'qingzhu_scan_projects_v1';
const MAX_PROJECTS = 12;
const PROJECT_FILE_PREFIX = 'qz-scan-project-';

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

function copyAsBase64(source, target) {
    return new Promise(function (resolve) {
        try {
            const fs = wx.getFileSystemManager();
            if (typeof fs.readFile !== 'function' || typeof fs.writeFile !== 'function') {
                resolve('');
                return;
            }
            fs.readFile({
                filePath: source,
                encoding: 'base64',
                success(result) {
                    const data = result && result.data;
                    if (!data) { resolve(''); return; }
                    fs.writeFile({
                        filePath: target,
                        data,
                        encoding: 'base64',
                        success() { resolve(target); },
                        fail() { resolve(''); },
                    });
                },
                fail() { resolve(''); },
            });
        } catch (error) {
            resolve('');
        }
    });
}

// 将临时画布文件持久化到用户目录：优先 copyFile，其次 saveFile，最后 base64 读写兜底。
async function persistPage(source, target) {
    if (await copyFile(source, target)) return target;
    const saved = await saveTempFile(source, target);
    if (saved) return saved;
    return copyAsBase64(source, target);
}

function fileExtension(path, fallback) {
    const match = String(path || '').match(/\.([a-z0-9]{1,6})(?:$|[?#])/i);
    return (match && match[1].toLowerCase()) || fallback || 'jpg';
}

function userRoot() {
    try {
        return (typeof wx !== 'undefined' && wx.env && wx.env.USER_DATA_PATH) || '';
    } catch (error) {
        return '';
    }
}

function isProjectOwnedFile(path) {
    const root = userRoot();
    return Boolean(root && path && String(path).indexOf(root + '/') === 0
        && String(path).indexOf(root + '/' + PROJECT_FILE_PREFIX) === 0);
}

function compressImageFile(source) {
    return new Promise(function (resolve) {
        if (typeof wx.compressImage !== 'function') { resolve(''); return; }
        try {
            wx.compressImage({
                src: source,
                quality: 78,
                success(result) { resolve(result && result.tempFilePath || ''); },
                fail() { resolve(''); },
            });
        } catch (error) {
            resolve('');
        }
    });
}

// 把页面/贴图文件放进用户目录；已经在用户目录或内置资源里的路径保持原样。
async function persistInto(source, baseName, fallbackExt, options) {
    const value = String(source || '');
    const root = userRoot();
    if (!value || !root) return value;
    if (value.indexOf(root) === 0) return value;
    if (/^\/assets\//.test(value)) return value;
    let input = value;
    // 原图仅用于二次裁切/滤镜，本机存储有上限，先适度压缩再落盘；处理后的成图保持原清晰度。
    if (options && options.compress) {
        const compressed = await compressImageFile(value);
        if (compressed) input = compressed;
    }
    const target = root + '/' + baseName + '.' + fileExtension(value, fallbackExt);
    const saved = await persistPage(input, target);
    return saved || '';
}

function collectProjectFiles(record) {
    const files = new Set();
    function add(path) {
        if (isProjectOwnedFile(path)) files.add(path);
    }
    ((record && record.pages) || []).forEach(function (page) {
        add(page && page.path);
        add(page && page.sourcePath);
        add(page && page.processedPath);
    });
    const state = record && record.state;
    if (state) {
        (Array.isArray(state.placedStamps) ? state.placedStamps : []).forEach(function (stamp) {
            add(stamp && stamp.path);
        });
        add(state.crossPageStamp && state.crossPageStamp.path);
    }
    return Array.from(files);
}

function cleanupRemovedFiles(oldFiles, keepFiles) {
    oldFiles.forEach(function (path) {
        if (!keepFiles.has(path)) unlink(path);
    });
}

// 保存贴图（水印、签章、骑缝章）引用，避免临时文件失效后标注丢失。
async function persistStateAssets(state, stamp) {
    if (!state || typeof state !== 'object') return null;
    let copy;
    try {
        copy = JSON.parse(JSON.stringify(state));
    } catch (error) {
        return null;
    }
    let seq = 0;
    async function keepOverlay(item) {
        if (!item || !item.path) return;
        const base = PROJECT_FILE_PREFIX + stamp + '-overlay-' + (seq++);
        const saved = await persistInto(item.path, base, 'png');
        if (saved) item.path = saved;
    }
    const stamps = Array.isArray(copy.placedStamps) ? copy.placedStamps : [];
    for (let i = 0; i < stamps.length; i += 1) {
        await keepOverlay(stamps[i]);
    }
    await keepOverlay(copy.crossPageStamp);
    return copy;
}

function buildMergedAliases(existing, info, name) {
    const aliases = [];
    function push(value) {
        const text = String(value || '').trim();
        if (text && aliases.indexOf(text) < 0) aliases.push(text);
    }
    push(name);
    push(info.docTitle);
    ((existing && existing.aliases) || []).forEach(push);
    (Array.isArray(info.aliases) ? info.aliases : []).forEach(push);
    return aliases;
}

function findExistingIndex(records, name, previousName) {
    let index = records.findIndex(function (record) { return record.name === name; });
    if (index >= 0 || !previousName) return index;
    const normalizedPrevious = normalizeName(previousName);
    index = records.findIndex(function (record) {
        return record.name === previousName
            || record.name === previousName + '.pdf'
            || record.docTitle === previousName
            || (Array.isArray(record.aliases) && record.aliases.indexOf(previousName) >= 0)
            || (normalizedPrevious && normalizeName(record.name) === normalizedPrevious);
    });
    return index;
}

async function saveProject(name, info) {
    const appRoot = userRoot();
    if (!appRoot || !name) return null;
    const input = info || {};
    const inputPages = Array.isArray(input.pages) ? input.pages : [];
    const records = readAll();
    const previousName = String(input.previousName || '').trim();
    const existingIndex = findExistingIndex(records, name, previousName);
    const existing = existingIndex >= 0 ? records[existingIndex] : null;
    const oldFiles = existing ? collectProjectFiles(existing) : [];
    const stamp = Date.now();
    const pages = [];
    const keepFiles = new Set();
    for (let index = 0; index < inputPages.length; index += 1) {
        const page = inputPages[index] || {};
        const geometry = {
            width: Number(page.width) || 0,
            height: Number(page.height) || 0,
            processedWidth: Number(page.processedWidth) || 0,
            processedHeight: Number(page.processedHeight) || 0,
            filter: String(page.filter || ''),
            rotation: Number(page.rotation) || 0,
            corners: page.corners || null,
            detectedCorners: page.detectedCorners || null,
            margins: page.margins || null,
            canvasBox: page.canvasBox || null,
            sheetGroup: String(page.sheetGroup || ''),
            sheetRatio: page.sheetRatio == null ? null : Number(page.sheetRatio),
        };
        if (page.isBlank) {
            pages.push(Object.assign({ path: '', sourcePath: '', processedPath: '', isBlank: true }, geometry));
            continue;
        }
        const hasSourceKey = Object.prototype.hasOwnProperty.call(page, 'sourcePath');
        const legacy = !hasSourceKey && !Object.prototype.hasOwnProperty.call(page, 'processedPath');
        let rawSource = String(page.sourcePath || page.path || '');
        let rawProcessed = legacy ? '' : String(page.processedPath || '');
        if (!rawSource && rawProcessed) rawSource = rawProcessed;
        if (!rawSource) continue;
        const base = PROJECT_FILE_PREFIX + stamp + '-' + index;
        const source = await persistInto(rawSource, base, 'jpg', { compress: true });
        let processed = '';
        if (rawProcessed && rawProcessed !== rawSource) {
            processed = await persistInto(rawProcessed, base + '-out', 'jpg');
        } else if (rawProcessed && rawProcessed === rawSource) {
            processed = source;
        }
        const finalSource = source || processed;
        if (!finalSource) continue;
        const finalProcessed = processed && processed !== finalSource ? processed : '';
        if (finalSource) keepFiles.add(finalSource);
        if (finalProcessed) keepFiles.add(finalProcessed);
        pages.push(Object.assign({
            path: finalProcessed || finalSource,
            sourcePath: finalSource,
            processedPath: finalProcessed,
            isBlank: false,
        }, geometry));
    }
    if (!pages.length) return null;
    const state = await persistStateAssets(input.state, stamp);
    if (state) {
        collectProjectFiles({ pages: [], state }).forEach(function (path) { keepFiles.add(path); });
    } else if (existing && existing.state) {
        collectProjectFiles({ pages: [], state: existing.state }).forEach(function (path) { keepFiles.add(path); });
    }
    const docTitle = String(input.docTitle || (existing && existing.docTitle) || '').trim();
    const record = {
        version: 2,
        name,
        docTitle,
        fileId: String(input.fileId || (existing && existing.fileId) || '').trim(),
        aliases: buildMergedAliases(existing, Object.assign({}, input, { docTitle }), name),
        pages,
        state: state || (existing && existing.state) || null,
        updatedAt: stamp,
    };
    if (existingIndex >= 0) records.splice(existingIndex, 1);
    records.unshift(record);
    while (records.length > MAX_PROJECTS) {
        const removed = records.pop();
        collectProjectFiles(removed).forEach(function (path) { unlink(path); });
    }
    writeAll(records);
    cleanupRemovedFiles(oldFiles, keepFiles);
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

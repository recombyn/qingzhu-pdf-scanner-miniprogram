const { test } = require('node:test');
const assert = require('node:assert/strict');

function setupFiles(t) {
    const storage = new Map();
    const copied = [];
    const removed = [];
    const app = { globalData: { pendingPages: [], pendingPdf: null, pendingScanProject: null } };
    const navigations = [];
    const previous = { wx: global.wx, getApp: global.getApp };
    global.getApp = () => app;
    global.wx = {
        env: { USER_DATA_PATH: 'wxfile://usr' },
        getStorageSync(key) { return storage.has(key) ? storage.get(key) : ''; },
        setStorageSync(key, value) { storage.set(key, value); },
        getFileSystemManager() {
            return {
                copyFile(opts) {
                    copied.push(opts.destPath);
                    if (opts.success) opts.success();
                },
                saveFile(opts) {
                    copied.push(opts.filePath);
                    if (opts.success) opts.success({ savedFilePath: opts.filePath });
                },
                unlink(opts) {
                    removed.push(opts.filePath);
                },
            };
        },
        hideTabBar(opts) { if (opts && opts.complete) opts.complete(); },
        showTabBar() {},
        navigateTo(opts) { navigations.push(opts.url); },
        showToast() {},
    };
    t.after(() => {
        Object.assign(global, previous);
    });
    return { storage, copied, removed, app, navigations };
}

test('scan projects persist editable source pages, page settings and annotations', async (t) => {
    const { copied, removed } = setupFiles(t);
    const scanProjects = require('../utils/files/scan-projects');
    const corners = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];
    const first = await scanProjects.saveProject('新文档2026-12-23 11.18', {
        docTitle: '新文档2026-12-23 11.18',
        pages: [
            {
                sourcePath: 'wxfile://tmp/a.jpg',
                processedPath: 'wxfile://tmp/a-out.jpg',
                width: 860, height: 540, processedWidth: 820, processedHeight: 500,
                filter: 'bw', rotation: 90, corners,
                margins: { top: 0, left: 1, bottom: 0, right: 0 },
                canvasBox: { xPct: 10, yPct: 20, wPct: 30, hPct: 20, angle: 0 },
                sheetGroup: 'g1', sheetRatio: 1.414,
            },
            { isBlank: true },
        ],
        state: {
            docTitle: '新文档2026-12-23 11.18',
            layoutMode: 'id-card',
            layoutModeLabel: '身份证双面',
            layoutSizeLabel: 'A5',
            paperSize: 'a5',
            paperSizeLabel: 'A5',
            isCollageActive: true,
            collageActiveLabel: '身份证',
            combine: false,
            placedStamps: [{ uid: 'placed-1', path: 'wxfile://tmp/watermark.png', sheetIndex: 0, xPct: 10, yPct: 20, wPct: 30, hPct: 10, angle: -25 }],
            crossPageStamp: { path: 'wxfile://usr/qz_stamp_keep.png', yPct: 42, sizePct: 16 },
            placedTexts: [{ uid: 'text-1', text: '已核对', sheetIndex: 0, xPct: 25, yPct: 70, wPct: 50, hPct: 10, angle: 0, fontKey: 'hei', color: '#111815', background: '#FFF3B0', fontSize: 5.5 }],
        },
    });
    assert.ok(first);
    assert.equal(first.version, 2);
    const [image, blank] = first.pages;
    assert.equal(image.sourcePath, 'wxfile://usr/qz-scan-project-' + first.updatedAt + '-0.jpg');
    assert.equal(image.processedPath, 'wxfile://usr/qz-scan-project-' + first.updatedAt + '-0-out.jpg');
    assert.equal(image.path, image.processedPath);
    assert.equal(image.filter, 'bw');
    assert.equal(image.rotation, 90);
    assert.deepEqual(image.corners, corners);
    assert.deepEqual(image.margins, { top: 0, left: 1, bottom: 0, right: 0 });
    assert.deepEqual(image.canvasBox, { xPct: 10, yPct: 20, wPct: 30, hPct: 20, angle: 0 });
    assert.equal(image.sheetGroup, 'g1');
    assert.equal(blank.isBlank, true);
    assert.equal(first.state.placedStamps[0].path, 'wxfile://usr/qz-scan-project-' + first.updatedAt + '-overlay-0.png');
    assert.equal(first.state.crossPageStamp.path, 'wxfile://usr/qz_stamp_keep.png', '印章库里的持久文件不应被再次复制');
    assert.equal(first.state.placedTexts[0].text, '已核对');
    assert.equal(first.state.layoutMode, 'id-card');
    assert.equal(first.state.paperSize, 'a5');
    assert.ok(copied.includes('wxfile://usr/qz-scan-project-' + first.updatedAt + '-0.jpg'));
    assert.ok(copied.includes('wxfile://usr/qz-scan-project-' + first.updatedAt + '-overlay-0.png'));
    assert.ok(scanProjects.findProject('新文档2026-12-23 11.18'));

    // 导出后工程名改为云端文件名：记录仍在，旧别名可查，旧的临时贴图被清理。
    const second = await scanProjects.saveProject('新文档2026-12-23 11.18.pdf', {
        docTitle: '新文档2026-12-23 11.18',
        fileId: 'cloud-file-1',
        previousName: '新文档2026-12-23 11.18',
        aliases: ['新文档2026-12-23 11.18', '云文档.pdf'],
        pages: [{
            sourcePath: image.sourcePath,
            processedPath: image.processedPath,
            width: 860, height: 540, processedWidth: 820, processedHeight: 500,
            filter: 'bw', rotation: 90, corners,
            margins: { top: 0, left: 1, bottom: 0, right: 0 },
        }],
        state: { layoutMode: 'a4', paperSize: '', placedStamps: [], crossPageStamp: null, placedTexts: [] },
    });
    assert.ok(second);
    assert.equal(second.updatedAt, second.updatedAt);
    assert.equal(second.fileId, 'cloud-file-1');
    const stored = global.wx.getStorageSync('qingzhu_scan_projects_v1');
    assert.equal(stored.length, 1, '改名应更新同一条工程而不是新增');
    assert.equal(stored[0].name, '新文档2026-12-23 11.18.pdf');
    assert.ok(stored[0].aliases.includes('云文档.pdf'));
    assert.equal(scanProjects.findProject('云文档.pdf').name, '新文档2026-12-23 11.18.pdf');
    assert.equal(scanProjects.findProject('cloud-file-1').name, '新文档2026-12-23 11.18.pdf');
    assert.ok(removed.includes('wxfile://usr/qz-scan-project-' + first.updatedAt + '-overlay-0.png'));
    assert.ok(!removed.includes(image.sourcePath), '复用的原图不能被清理');
});

test('file list opens stored scan projects with their full editing state', async (t) => {
    const { app, navigations } = setupFiles(t);
    const scanProjects = require('../utils/files/scan-projects');
    const fileEditor = require('../utils/files/file-editor');
    const originalFind = scanProjects.findProject;
    const record = {
        name: '新文档2026-12-23 09.52.pdf',
        docTitle: '新文档2026-12-23 09.52',
        fileId: 'cloud-file-9',
        aliases: ['新文档2026-12-23 09.52.pdf'],
        pages: [
            { sourcePath: 'wxfile://usr/src-1.jpg', processedPath: 'wxfile://usr/out-1.jpg', width: 800, height: 1200 },
        ],
        state: { layoutMode: 'a4', placedTexts: [{ uid: 't1', text: '备注' }] },
    };
    scanProjects.findProject = name => name === 'cloud-file-9' ? record : null;
    t.after(() => { scanProjects.findProject = originalFind; });

    assert.equal(await fileEditor.openScannedFile({
        id: 'cloud-file-9', filename: '云端文件名.pdf', category: '文档扫描',
    }), true);
    assert.deepEqual(navigations, ['/pages/editor/editor?mode=project&title=' + encodeURIComponent('新文档2026-12-23 09.52')]);
    assert.equal(app.globalData.pendingScanProject, record);
    assert.deepEqual(app.globalData.pendingPages, ['wxfile://usr/src-1.jpg']);
});

test('restoring a scan project keeps images, page size, layout and annotations', async (t) => {
    setupFiles(t);
    const scanProjects = require('../utils/files/scan-projects');
    const previousPage = global.Page;
    let editor;
    t.after(() => { global.Page = previousPage; });
    global.Page = definition => { editor = definition; };
    const moduleId = require.resolve('../pages/editor/editor');
    const cached = require.cache[moduleId];
    delete require.cache[moduleId];
    require(moduleId);
    t.after(() => {
        if (cached) require.cache[moduleId] = cached;
        else delete require.cache[moduleId];
    });
    global.wx.createSelectorQuery = () => ({
        select() { return this; }, selectAll() { return this; },
        scrollOffset() { return this; }, boundingClientRect() { return this; },
        exec(done) { if (done) done([{ top: 0, height: 604 }, [], { scrollTop: 0 }]); },
    });
    editor.setData = function (patch, callback) {
        Object.assign(this.data, patch);
        if (callback) callback();
    };
    editor.focusSheet = () => {};
    editor.onNavigateBack = () => { editor.navigatedBack = true; };
    const placed = [];
    scanProjects.saveProject = async (name, info) => { placed.push([name, info]); return { name, aliases: [name], fileId: info.fileId }; };

    const record = {
        name: '新文档2026-12-23 11.18.pdf',
        docTitle: '新文档2026-12-23 11.18',
        fileId: 'cloud-file-2',
        aliases: ['新文档2026-12-23 11.18'],
        pages: [
            {
                sourcePath: 'wxfile://usr/qz-scan-project-1-0.jpg',
                processedPath: 'wxfile://usr/qz-scan-project-1-0-out.jpg',
                width: 860, height: 540, filter: 'bw', rotation: 90,
                margins: { top: 0, left: 2, bottom: 0, right: 0 },
            },
            { isBlank: true },
        ],
        state: {
            docTitle: '新文档2026-12-23 11.18',
            layoutMode: 'a4',
            layoutModeLabel: 'A4 单页',
            paperSize: 'a5',
            paperSizeLabel: 'A5',
            placedStamps: [{ uid: 'placed-1', path: 'wxfile://usr/qz-scan-project-1-overlay-0.png', sheetIndex: 0, xPct: 10, yPct: 20, wPct: 30, hPct: 10, angle: 0 }],
            crossPageStamp: null,
            placedTexts: [{ uid: 'text-1', text: '已核对', sheetIndex: 0, xPct: 25, yPct: 70, wPct: 50, hPct: 10, angle: 0, fontKey: 'hei', color: '#111815', background: '#FFF3B0', fontSize: 5.5 }],
        },
    };
    editor.restoreProject(record);
    assert.equal(editor.navigatedBack, undefined);
    assert.equal(editor.data.docTitle, '新文档2026-12-23 11.18');
    assert.equal(editor.data.editMode, false);
    assert.equal(editor.data.layoutMode, 'a4');
    assert.equal(editor.data.paperSize, 'a5');
    assert.equal(editor.data.pages.length, 2);
    assert.equal(editor.data.pages[0].sourcePath, record.pages[0].sourcePath);
    assert.equal(editor.data.pages[0].processedPath, record.pages[0].processedPath);
    assert.equal(editor.data.pages[0].displayPath, record.pages[0].processedPath);
    assert.equal(editor.data.pages[0].filter, 'bw');
    assert.equal(editor.data.pages[0].rotation, 90);
    assert.equal(editor.data.pages[0].margins.left, 2);
    assert.equal(editor.data.placedStamps.length, 1);
    assert.equal(editor.data.placedStampsBySheet[0].length, 1);
    assert.equal(editor.data.placedTexts.length, 1);
    assert.equal(editor.data.placedTextsBySheet[0].length, 1);
    assert.equal(editor.data.sheets.length, 2);
    assert.equal(editor.projectKey, '新文档2026-12-23 11.18.pdf');
    await new Promise(resolve => setTimeout(resolve, 450));
    assert.equal(placed.length, 1, '恢复后应能继续把工程状态写回本地');
    assert.equal(placed[0][1].state.layoutMode, 'a4');
    assert.equal(placed[0][1].pages[0].sourcePath, record.pages[0].sourcePath);
});

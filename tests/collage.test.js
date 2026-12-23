const { test } = require('node:test');
const assert = require('node:assert/strict');
const scan = require('../utils/files/scan-pages');
const gestures = require('../utils/editor/sheet-gestures');

const photo = id => ({ id, width: 860, height: 540, sourcePath: id + '.jpg', filter: 'original' });
const point = (clientX, clientY) => ({ clientX, clientY });
const event = (dataset, x, y) => ({ currentTarget: { dataset }, touches: [point(x, y)] });

function editorPage(t) {
    const previous = { wx: global.wx, Page: global.Page };
    let editor;
    global.Page = definition => { editor = definition; };
    global.wx = {
        createSelectorQuery() {
            return {
                select() { return this; }, selectAll() { return this; },
                scrollOffset() { return this; }, boundingClientRect() { return this; },
                exec(done) {
                    const cards = editor.data.sheets.map((_, i) => ({ left: 0, top: i * 307, width: 210, height: 297 }));
                    done([{ top: 0, height: 604 }, cards, { scrollTop: 0 }]);
                },
            };
        },
    };
    const file = require.resolve('../pages/editor/editor');
    delete require.cache[file];
    require(file);
    t.after(() => {
        editor.onUnload();
        delete require.cache[file];
        Object.assign(global, previous);
    });
    editor.setData = function (patch, callback) {
        for (const [key, value] of Object.entries(patch)) {
            const path = key.replace(/\[(\d+)\]/g, '.$1').split('.');
            const last = path.pop();
            path.reduce((current, part) => current[part], this.data)[last] = value;
        }
        if (callback) callback();
    };
    editor.setData({ editMode: false, isCollageActive: true, layoutMode: 'id-card' });
    editor.syncPages([photo('a'), photo('b')], 0);
    editor.onAddBlankPage();
    return editor;
}

test('a blank always occupies a separate sheet and never occupies a template slot', () => {
    const pages = [photo('a'), gestures.blankPage('p'), gestures.blankPage('q'), photo('b')];
    for (const mode of [...scan.COLLAGE_PRESETS, ...scan.LAYOUT_MODES]) {
        const sheets = scan.layoutPages(pages, mode.key);
        assert.deepEqual(sheets.map(s => s.items.map(it => it.index)), [[0], [], [], [3]], mode.key);
        assert.deepEqual(sheets.map(s => s.first), [0, 1, 2, 3]);
        assert.equal(sheets[1].height * mode.paper.width, sheets[1].width * mode.paper.height);
    }
    const [a5] = scan.layoutPages(pages, 'id-card', 'a5');
    assert.equal(a5.paperWidthMm, 148);
    assert.ok(a5.items[0].x > 0 && a5.items[0].y > 0);
});

test('rotation and scale keep the same center and cannot modify one another', () => {
    const box = { xPct: 30, yPct: 40, wPct: 40, hPct: 20, angle: 15 };
    const rect = { left: 0, top: 0, width: 200, height: 300 };
    const rotate = gestures.transformBox(box, rect, point(120, 150), point(100, 245), 'rotate');
    assert.deepEqual(rotate, { ...box, angle: 105 });
    const scaled = gestures.transformBox(box, rect, point(120, 150), point(100, 190), 'scale');
    assert.deepEqual(scaled, { xPct: 10, yPct: 30, wPct: 80, hPct: 40, angle: 15 });
});

test('dragging to a blank and back keeps other image slots steady, with no layout rebuild until release', t => {
    const editor = editorPage(t);
    const data = editor.data;
    assert.equal(data.editImages.length, 2);
    assert.equal(data.sheetIndex, 1);
    const original = data.sheets;
    const slot = original[0].items[1].y;
    editor.onSelectCanvasItem(event({ index: 0, sheet: 0 }));
    editor.onObjectStart(event({ index: 0, sheet: 0, action: 'move' }, 105, 89));
    editor.onObjectMove(event({}, 100, 400));
    assert.equal(data.sheets, original);
    assert.equal(data.dragSheet, 0);
    editor.onObjectEnd();
    assert.equal(data.sheetIndex, 1);
    assert.equal(data.selectedCanvasItem, 1);
    assert.equal(data.pages[1].id, 'a');
    assert.equal(data.sheets[0].items[0].y, slot);
    assert.deepEqual(data.sheets.map(s => s.items.length), [1, 1]);
    editor.onObjectStart(event({ index: 1, sheet: 1 }, 100, 400));
    editor.onObjectMove(event({}, 95, 96));
    editor.onObjectEnd();
    assert.deepEqual(data.sheets.map(s => s.items.length), [2, 0]);
    assert.equal(data.pages[2].isBlank, true);
    assert.equal(data.editImages.length, 2);
    editor.onTapBlankSheet(event({ sheet: 1 }));
    editor.onDeleteSheet();
    assert.equal(data.sheets.length, 1);
    assert.equal(data.pages.length, 2);
});

test('taps rotate in quarter turns, cancelled drags restore the original style', t => {
    const editor = editorPage(t);
    editor.onSelectCanvasItem(event({ index: 0, sheet: 0 }));
    editor.onObjectStart(event({ index: 0, sheet: 0, action: 'rotate' }, 60, 116));
    editor.onObjectEnd();
    const original = editor.data.sheets[0].items[0];
    assert.equal(original.angle, 90);
    const style = original.style;
    editor.onObjectStart(event({ index: 0, sheet: 0 }, 105, 89));
    editor.onObjectMove(event({}, 130, 390));
    assert.notEqual(original.style, style);
    editor.onObjectCancel();
    assert.equal(original.style, style);
    assert.equal(editor.data.sheetIndex, 0);
    assert.equal(editor.data.dragSheet, -1);
});

test('blank taps and object background taps clear text, stamp and collage selections', t => {
    const editor = editorPage(t);
    editor.setData({ selectedCanvasItem: 0, selectedStampUid: 'stamp-1', selectedTextUid: 'text-1' });
    editor.onDeselectSelection(event({ sheet: 0 }));
    assert.equal(editor.data.selectedCanvasItem, -1);
    assert.equal(editor.data.selectedStampUid, '');
    assert.equal(editor.data.selectedTextUid, '');

    editor.onSelectCanvasItem(event({ index: 0, sheet: 0 }));
    assert.equal(editor.data.selectedCanvasItem, 0);
    editor.onDeselectSelection(event({ sheet: 0 }));
    assert.equal(editor.data.selectedCanvasItem, -1);

    editor.onSelectCanvasItem(event({ index: 0, sheet: 0 }));
    editor.suppressObjectTapUntil = Date.now() + 500;
    editor.onDeselectSelection(event({ sheet: 0 }));
    assert.equal(editor.data.selectedCanvasItem, 0);
});

test('both watermark and signature move between sheets, preserving rotation and size', t => {
    const editor = editorPage(t);
    for (const kind of ['watermark', 'signature']) {
        editor.placeOverlay({ kind, path: kind + '.png', sheetIndex: 0,
            xPct: 28, yPct: 30, wPct: 30, hPct: 14, angle: -25 });
        const uid = editor.data.selectedStampUid;
        editor.onObjectStart(event({ sheet: 0, uid }, 80, 100));
        editor.onObjectMove(event({}, 80, 407));
        editor.onObjectEnd();
        const dst = editor.data.placedStampsBySheet[1].find(s => s.uid === uid);
        assert.equal(dst.kind, kind);
        assert.equal(dst.angle, -25);
        assert.equal(dst.wPct, 30);
        assert.equal(dst.hPct, 14);
        assert.match(dst.style, /rotate\(-25deg\)/);
    }
    assert.equal(editor.data.placedStampsBySheet[0].length, 0);
    assert.equal(editor.data.placedStampsBySheet[1].length, 2);
});

test('edge scrolling keeps the same grab point and finds sheets outside the initial viewport', () => {
    const sheets = scan.layoutPages([photo('a'), gestures.blankPage('b')], 'a4');
    const rects = [0, 307].map(top => ({ top, left: 0, width: 210, height: 297 }));
    const box = gestures.imageBox(sheets[0].items[0], sheets[0]);
    const drag = { sheetIdx: 0, target: 0, index: 0, start: point(100, 150), rects, box };
    const moved = gestures.moveBox(drag, point(100, 250), 207, sheets);
    assert.equal(moved.target, 1);
    assert.ok(Math.abs(moved.result.yPct - box.yPct) < 0.001);
});

test('export draws only the target sheet overlay, keeps a zero coordinate and crops the correct seal slice', async t => {
    const wxBefore = global.wx;
    t.after(() => { global.wx = wxBefore; });
    const steps = [];
    let count = 0;
    global.wx = {
        createOffscreenCanvas() {
            const sheet = count++;
            const ctx = { fillRect() {}, save() {}, restore() {},
                translate(x, y) { steps.push([sheet, 'move', x, y]); },
                rotate(rad) { steps.push([sheet, 'rotate', rad]); },
                drawImage(img, ...args) { steps.push([sheet, img.path, ...args]); },
            };
            return {
                getContext: () => ctx,
                createImage: () => ({ width: 200, height: 100, set src(path) { this.path = path; this.onload(); } }),
            };
        },
        canvasToTempFilePath({ success }) { success({ tempFilePath: 'output.jpg' }); },
    };
    const pages = [gestures.blankPage('one'), gestures.blankPage('two')];
    const results = await scan.processPages(pages, scan.layoutPages(pages, 'id-card'), null, null, [[], [
        { path: 'sign.png', xPct: 0, yPct: 0, wPct: 20, hPct: 20, angle: 90 },
        { path: 'seal.png', isCrossPage: true, sliceTotal: 2, sliceIndex: 1, wPct: 10, hPct: 10 },
    ]]);
    assert.equal(results.length, 2);
    assert.deepEqual(steps[0], [1, 'move', 147, 207.9]);
    assert.deepEqual(steps[1], [1, 'rotate', Math.PI / 2]);
    assert.deepEqual(steps[2].slice(-2), [294, 147]);
    assert.deepEqual(steps[3].slice(0, 6), [1, 'seal.png', 100, 0, 100, 100]);
});

test('adding a local watermark and deleting the preceding sheet keeps the watermark in the PDF', async t => {
    const editor = editorPage(t);
    const auth = require('../utils/core/auth');
    const client = require('../utils/pdf/pdf-client');
    const files = require('../utils/files/files');
    const profileApi = require('../utils/core/profile');
    t.mock.method(auth, 'requireLogin', async () => {});
    t.mock.method(files, 'addFile', async () => {});
    t.mock.method(profileApi, 'checkText', async text => {
        assert.equal(text, '仅供核验');
    });
    t.mock.method(scan, 'createWatermark', async text => {
        assert.equal(text, '仅供核验');
        return { path: 'mark.png', ratio: 4 };
    });
    let modal;
    global.wx.showModal = opts => { modal = opts; };
    editor.onAddWatermark();
    await modal.success({ confirm: true, content: ' 仅供核验 ' });
    assert.equal(editor.data.placedStampsBySheet[1][0].path, 'mark.png');
    editor.onTapBlankSheet(event({ sheet: 0 }));
    editor.onDeleteSheet();
    modal.success({ confirm: false });
    assert.equal(editor.data.sheets.length, 2);
    modal.success({ confirm: true });
    assert.equal(editor.data.sheets.length, 1);
    assert.equal(editor.data.sheets[0].items.length, 0);
    global.wx.showActionSheet = opts => opts.success({ tapIndex: 1 });
    editor.onChoosePaperSize();
    t.mock.method(scan, 'processPages', async (pages, sheets, progress, cancel, overlays) => {
        assert.equal(overlays[0][0].path, 'mark.png');
        assert.equal(overlays[0][0].angle, -25);
        return [{ path: 'page-with-watermark.jpg' }];
    });
    t.mock.method(client, 'convertMany', async (input, options) => {
        assert.equal(options.duhuiOptions.paperWidthMm, 297);
        assert.equal(input[0].path, 'page-with-watermark.jpg');
        return { files: [{ name: 'export.pdf', filePath: 'export.pdf' }] };
    });
    const output = await editor.buildCurrentPdf();
    assert.equal(output.pages, 1);
});

async function waitFor(condition) {
    for (let i = 0; i < 30 && !condition(); i += 1) await Promise.resolve();
}

test('PDF sharing always calls shareFileMessage in a tap gesture and reuses a valid cached PDF', async t => {
    const editor = editorPage(t);
    const auth = require('../utils/core/auth');
    const client = require('../utils/pdf/pdf-client');
    const files = require('../utils/files/files');
    t.mock.method(auth, 'requireLogin', async () => {});
    t.mock.method(files, 'addFile', async () => {});
    t.mock.method(scan, 'processPages', async () => [{ path: 'rendered.jpg' }]);
    let conversions = 0;
    t.mock.method(client, 'convertMany', async () => {
        conversions += 1;
        return { files: [{ name: 'scan-' + conversions, filePath: 'usr/scan-' + conversions + '.pdf' }] };
    });
    const shared = [];
    const toasts = [];
    let modal;
    global.wx.showModal = opts => { modal = opts; };
    global.wx.shareFileMessage = opts => {
        shared.push([opts.filePath, opts.fileName]);
        opts.fail({ errMsg: 'shareFileMessage:fail can only be invoked by user TAP gesture.' });
    };
    global.wx.showToast = opts => toasts.push(opts.title);

    // 无缓存：先生成 PDF，再用弹窗确认按钮重新获取点击态。
    editor.onShareDocument();
    await waitFor(() => modal);
    assert.equal(conversions, 1);
    assert.equal(shared.length, 0);
    assert.equal(modal.confirmText, '发送给好友');
    modal.success({ confirm: false });
    assert.equal(shared.length, 0);

    // 已有同版本缓存：点击时同步调用分享接口，不再异步生成。
    editor.onShareDocument();
    assert.equal(conversions, 1);
    assert.deepEqual(shared, [['usr/scan-1.pdf', 'scan-1.pdf']]);
    assert.deepEqual(toasts, ['请点击「发送给好友」完成分享']);

    // 文档改动后缓存失效，需重新生成并再次确认。
    editor.setData({ docTitle: '改名后的文档' });
    modal = null;
    editor.onShareDocument();
    await waitFor(() => modal);
    assert.equal(conversions, 2);
    assert.equal(shared.length, 1);
    modal.success({ confirm: true });
    assert.equal(shared.length, 2);
    assert.deepEqual(shared[1], ['usr/scan-2.pdf', 'scan-2.pdf']);
});

test('every generated scan PDF keeps an editable project', async t => {
    const editor = editorPage(t);
    const auth = require('../utils/core/auth');
    const client = require('../utils/pdf/pdf-client');
    const files = require('../utils/files/files');
    const scanProjects = require('../utils/files/scan-projects');
    const saved = [];
    t.mock.method(auth, 'requireLogin', async () => {});
    t.mock.method(files, 'addFile', async () => {});
    t.mock.method(scanProjects, 'saveProject', async (name, info) => {
        saved.push([name, info]);
        return { name };
    });
    t.mock.method(scan, 'processPages', async () => [{ path: 'page.jpg', width: 800, height: 1200 }]);
    t.mock.method(client, 'convertMany', async () => ({
        files: [{ name: '扫描件.pdf', filePath: 'usr/scan.pdf' }],
    }));
    editor.setData({ docTitle: '扫描件' });
    await editor.buildCurrentPdf();
    assert.equal(saved.length, 1);
    assert.equal(saved[0][0], '扫描件.pdf');
    assert.equal(saved[0][1].docTitle, '扫描件');
    // 工程保存的是可继续编辑的原图与版式/标注状态，而不是压平后的导出页。
    const pages = saved[0][1].pages;
    assert.equal(pages.length, editor.data.pages.length);
    assert.equal(pages[0].sourcePath, 'a.jpg');
    assert.equal(pages[1].sourcePath, 'b.jpg');
    assert.equal(pages[2].isBlank, true);
    assert.equal(saved[0][1].state.layoutMode, 'id-card');
    assert.ok(Array.isArray(saved[0][1].state.placedStamps));
    assert.ok(Array.isArray(saved[0][1].state.placedTexts));
});

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');

const root = path.resolve(__dirname, '..');

function read(relativePath) {
    return fs.readFileSync(path.join(root, relativePath), 'utf8');
}

test('all declared mini program pages and Qingzhu tabbar icons exist', () => {
    const app = JSON.parse(read('app.json'));
    assert.equal(app.window.navigationBarBackgroundColor, '#FFFFFF');
    assert.equal(app.window.navigationBarTextStyle, 'black');
    assert.equal(app.tabBar.color, '#AAB3AD');
    assert.equal(app.tabBar.selectedColor, '#49A373');
    assert.equal(app.tabBar.borderStyle, 'black');
    assert.deepEqual(
        app.tabBar.list.map(function (item) { return item.text; }),
        ['首页', '工具箱', '文件', '我的']
    );
    app.pages.forEach(function (page) {
        ['.js', '.json', '.wxml', '.wxss'].forEach(function (extension) {
            assert.ok(fs.existsSync(path.join(root, page + extension)), page + extension);
        });
    });
    app.tabBar.list.forEach(function (item) {
        assert.match(item.iconPath, /^assets\/tabbar\//);
        assert.ok(fs.existsSync(path.join(root, item.iconPath)), item.iconPath);
        assert.ok(fs.existsSync(path.join(root, item.selectedIconPath)), item.selectedIconPath);
    });
});

test('home follows the full-bleed white brand hero + dual primary cards + 4x2 hot grid + recent files layout', () => {
    const markup = read('pages/home/home.wxml');
    const styles = read('pages/home/home.wxss');
    const script = read('pages/home/home.js');
    const homeConfig = JSON.parse(read('pages/home/home.json'));
    const toolRegistry = require('../utils/pdf-tool-registry');

    assert.equal(homeConfig.navigationStyle, 'custom');
    assert.equal(homeConfig.navigationBarTextStyle, 'black');
    assert.doesNotMatch(markup, /class="free-bar"|class="hero-swiper"|class="hot-swiper"|&gt;|class="recent-btn"|brand-mark|更多文件/);
    assert.match(markup, /class="hero-band"/);
    assert.match(markup, /class="hero-brand-name"/);
    assert.match(markup, /查看更多文档/);
    assert.match(markup, /class="primary-cards"/);
    assert.match(markup, /文档扫描/);
    assert.match(markup, /PDF转换/);
    assert.match(markup, /热门推荐/);
    assert.match(markup, /class="hot-grid"/);
    assert.doesNotMatch(markup, /class="hot-icon-wrap"/);
    assert.match(markup, /最近文件/);
    assert.match(markup, /class="recent-sheet-mask"/);
    assert.match(markup, /class="recent-sheet-icon" src="\/assets\/icons\/action-open\.svg"/);
    assert.match(styles, /animation:\s*recent-sheet-mask-fade 0.2s ease-out/);
    assert.match(styles, /animation:\s*recent-sheet-up 0.2s ease-out/);
    assert.match(styles, /\.recent-sheet-grid\s*\{[\s\S]*justify-content:\s*space-around;[\s\S]*padding:\s*40rpx 28rpx 44rpx;/);
    assert.match(styles, /\.recent-sheet-item\s*\{[\s\S]*min-width:\s*140rpx;/);
    assert.match(markup, /\/assets\/images\/empty-files\.png/);
    assert.match(markup, /暂无文件/);
    assert.match(styles, /background:\s*#EFF1F2/);
    assert.match(script, /RECENT_LIMIT = 6/);
    assert.match(script, /\/pages\/tools\/tools/);
    assert.doesNotMatch(script, /\/pages\/capture\/capture/);
    assert.match(script, /\/pages\/pdf\/pdf\?mode=/);

    const featuredKeys = toolRegistry.featuredTools.map(function (item) { return item.key; });
    ['scan', 'pdf-word', 'word-pdf', 'pdf-excel', 'excel-pdf', 'compress', 'merge', 'image-pdf'].forEach(function (key) {
        assert.ok(featuredKeys.includes(key), key);
    });
    toolRegistry.featuredTools.forEach(function (item) {
        assert.ok(fs.existsSync(path.join(root, item.icon.replace(/^\//, ''))), item.icon);
    });
    assert.deepEqual(
        toolRegistry.categories.map(function (category) { return category.label; }),
        ['扫描与OCR', 'PDF转换', 'PDF操作']
    );
    toolRegistry.categories.forEach(function (category) {
        category.items.forEach(function (item) {
            assert.match(item.icon, /^\/assets\/icons\/card-.*\.svg$/, item.key + ': ' + item.icon);
            const iconPath = path.join(root, item.icon.replace(/^\//, ''));
            assert.ok(fs.existsSync(iconPath), item.icon);
            assert.doesNotMatch(fs.readFileSync(iconPath, 'utf8'), /<text\b/i, item.icon + ' should use pure vector paths');
            assert.notEqual(item.engine, 'pdf-lib');
        });
    });
    const toolsMarkup = read('pages/tools/tools.wxml');
    assert.match(toolsMarkup, /class="tool-section"/);
    assert.doesNotMatch(toolsMarkup, /category-tabs/);
});

test('home and tools hide the native tab bar for scan and route image-pdf directly to pdf tool page', (t) => {
    const previousPage = global.Page;
    const previousWx = global.wx;
    const previousApp = global.getApp;
    const globalData = {};
    global.getApp = () => ({ globalData });
    t.after(() => {
        global.Page = previousPage;
        global.wx = previousWx;
        global.getApp = previousApp;
    });
    let page;
    global.Page = definition => {
        page = definition;
        page.setData = data => Object.assign(page.data, data);
    };
    for (const name of ['home', 'tools']) {
        delete require.cache[require.resolve('../pages/' + name + '/' + name)];
        require('../pages/' + name + '/' + name);
        const calls = [];
        let finishHiding;
        let picker;
        global.wx = {
            hideTabBar(options) { calls.push('hide'); finishHiding = options.success; },
            showTabBar() { calls.push('show'); },
            chooseMedia(options) { picker = options; calls.push(options.sourceType[0]); },
            chooseMessageFile(options) { picker = options; calls.push('wechat-image'); },
            navigateTo({ url }) { calls.push(url); },
        };
        const open = (action = 'scan') => page.onToolTap({ currentTarget: { dataset: { action } } });
        for (const source of ['camera', 'album', 'wechat-image']) {
            open('scan');
            finishHiding();
            assert.equal(page.data.imageSheetVisible, true);
            assert.equal(calls.at(-1), 'hide');
            page.onImageSourceSelect({ detail: { source } });
            if (source === 'camera') {
                assert.deepEqual(calls.slice(-2), ['show', '/pages/capture/capture']);
            } else {
                assert.equal(picker.count, 20);
                assert.equal(calls.at(-1), source);
                picker.success({ tempFiles: ['a.jpg', 'b.jpg'].map(path => ({ path, tempFilePath: path })) });
                assert.deepEqual(globalData.pendingPages, ['a.jpg', 'b.jpg']);
                assert.equal(calls.at(-1), '/pages/editor/editor?mode=scan');
            }
        }
        calls.length = 0;
        open('image-pdf');
        assert.deepEqual(calls, ['/pages/pdf/pdf?mode=image-pdf']);
        calls.length = 0;
        open('scan');
        open('scan');
        assert.deepEqual(calls, ['hide']);
        assert.equal(page.data.imageSheetVisible, false);
        finishHiding();
        assert.equal(page.data.imageSheetVisible, true);
        page.onCloseImageSheet();
        assert.deepEqual(calls, ['hide', 'show']);
        open('scan');
        page.onHide();
        finishHiding();
        assert.equal(page.data.imageSheetVisible, false);
        assert.deepEqual(calls.slice(-2), ['hide', 'show']);
        open('scan');
        finishHiding();
        page.onHide();
        assert.equal(page.data.imageSheetVisible, false);
        assert.deepEqual(calls.slice(-2), ['hide', 'show']);
    }
});

test('capture sends one photo directly to the single-page editor', (t) => {
    const markup = read('pages/capture/capture.wxml');
    const script = read('pages/capture/capture.js');
    assert.match(markup, /<camera\b/);
    assert.match(markup, /将纸张四角放入取景框内/);
    assert.match(script, /createCameraContext\(\)/);
    assert.match(script, /takePhoto\(\{/);
    assert.match(script, /sourceType:\s*\['album'\]/);
    assert.doesNotMatch(markup, /可连续拍摄|page-strip|onFinish/);
    const { Page, getApp, wx } = global;
    t.after(() => Object.assign(global, { Page, getApp, wx }));
    const globalData = {};
    const routes = [];
    let page;
    global.Page = definition => { page = definition; };
    global.getApp = () => ({ globalData });
    global.wx = {
        createCameraContext: () => ({ takePhoto: ({ success }) => success({ tempImagePath: 'scan.jpg' }) }),
        redirectTo: ({ url }) => routes.push(url),
    };
    require('../pages/capture/capture');
    page.setData = data => Object.assign(page.data, data);
    page.onReady();
    page.onTakePhoto();
    page.onTakePhoto();
    assert.deepEqual(globalData.pendingPages, ['scan.jpg']);
    assert.deepEqual(routes, ['/pages/editor/editor?mode=scan']);
});

test('editor provides document preview, dark 8-handle crop editor, 5 filters and cloud PDF export', () => {
    const markup = read('pages/editor/editor.wxml');
    const script = read('pages/editor/editor.js');
    const styles = read('pages/editor/editor.wxss');
    ['原图', '增强并锐化', '黑白', '增亮', '灰度'].forEach(function (label) {
        assert.match(script, new RegExp(label));
    });
    assert.match(markup, /普通预览/);
    assert.doesNotMatch(markup, /swiper|onPrintDocument/);
    assert.equal(require('../utils/pdf-tool-registry').getTool('print'), null);
    assert.match(markup, /onOpenLayoutSheet/);
    assert.match(markup, /onOpenPreviewSheet/);
    assert.match(markup, /onOpenEditSheet/);
    assert.match(markup, /页面尺寸/);
    assert.deepEqual(require('../utils/scan-pages').LAYOUT_MODES.map(m => m.key), ['source', 'a4', 'a3', 'a5']);
    assert.match(markup, /切换预览方式/);
    assert.match(markup, /微信默认预览/);
    assert.match(markup, /bindscroll="onPaperScroll"/);
    assert.match(markup, /编辑图片/);
    assert.match(script, /onEnterEditMode/);
    ['edit-crop.svg', 'edit-pages.svg', 'edit-word.svg', 'edit-excel.svg', 'edit-watermark.svg', 'edit-compress.svg'].forEach(function (icon) {
        const iconPath = path.join(root, 'assets/icons', icon);
        assert.ok(fs.existsSync(iconPath), icon);
        assert.doesNotMatch(fs.readFileSync(iconPath, 'utf8'), /<text\b/i, icon);
    });
    assert.match(markup, /onCropTouchStart/);
    assert.match(markup, /onCropTouchMove/);
    assert.match(markup, /onAiAutoDewarp/);
    assert.match(markup, /自动矫正/);
    assert.match(markup, /选择全部/);
    assert.match(markup, /左转90°/);
    assert.match(markup, /右转90°/);
    assert.match(markup, /onSaveEditPage/);
    assert.match(markup, /processing-mask/);
    assert.match(markup, /onCancelProcessing/);
    assert.match(styles, /\.crop-handle/);
    assert.match(styles, /\.crop-pill/);
    assert.doesNotMatch(markup, /class="grid-page-thumb" style=/);
    assert.match(markup, /class="grid-page-sheet" style="\{\{item\.gridStyle\}\}"/);
    assert.match(styles, /\.grid-page-thumb\s*\{[^}]*height:\s*420rpx/);
    assert.match(script, /wallet\.ensureSufficientCoins/);
    assert.match(script, /scanPages\.processPages/);
    assert.match(script, /pdfClient\.convertMany/);
    assert.match(script, /filesStore\.addFile/);
});

test('editor processing uses a single full-screen mask without a dialog or crop handles', () => {
    const markup = read('pages/editor/editor.wxml');
    const styles = read('pages/editor/editor.wxss');
    const mask = styles.match(/\.processing-mask\s*\{([^}]+)\}/)[1];
    assert.match(mask, /position:\s*fixed/);
    for (const edge of ['top', 'right', 'bottom', 'left']) {
        assert.match(mask, new RegExp(edge + ':\\s*0;'));
    }
    assert.match(mask, /justify-content:\s*center/);
    assert.match(mask, /align-items:\s*center/);
    assert.doesNotMatch(markup + styles, /processing-box/);
    assert.match(markup, /wx:if="{{!processing}}" class="crop-overlay"/);
    assert.match(markup, /class="processing-cancel" catchtap="onCancelProcessing"/);
});

test('continuous preview tracks the visible sheet and supports scan additions and margin drafts', async (t) => {
    const originalPage = global.Page;
    const originalWx = global.wx;
    let editor;
    t.after(() => {
        global.Page = originalPage;
        global.wx = originalWx;
    });
    global.Page = (definition) => { editor = definition; };
    global.wx = {
        createSelectorQuery() {
            return {
                select() { return this; },
                selectAll() { return this; },
                scrollOffset() { return this; },
                boundingClientRect(callback) { if (callback) callback({ width: 300, height: 297 }); return this; },
                exec(done) {
                    if (done) done([{ top: 0, height: 297 }, [{ top: 0, height: 300 }, { top: 308, height: 300 }], { scrollTop: 0 }]);
                },
            };
        },
    };
    require('../pages/editor/editor');
    editor.setData = function (data, done) {
        Object.assign(this.data, data);
        if (done) done();
    };
    editor.syncPages([{ sourcePath: 'one', width: 500, height: 500 }, { sourcePath: 'two', width: 500, height: 500 }], 0);
    editor.setData({ editMode: false });
    editor.focusSheet();
    editor.onPaperScroll({ detail: { scrollTop: 300 } });
    assert.equal(editor.data.sheetIndex, 1);
    const event = (dataset, value) => ({ currentTarget: { dataset }, detail: { value } });
    editor.onOpenMargins();
    assert.equal(editor.data.draftSheet.width, editor.data.draftSheet.height);
    editor.onChangeMargin(event({}, 20));
    editor.onCloseMargins();
    assert.equal(editor.data.currentPage.margins.top, 0);
    editor.onOpenMargins();
    editor.onSelectMargin(event({ side: 'left' }));
    editor.onChangeMargin(event({ delta: 1 }));
    editor.onApplyMargins(event({ scope: 'current' }));
    assert.deepEqual(editor.data.pages.map(page => page.margins.left), [0, 1]);
    editor.onOpenMargins();
    editor.onChangeMargin(event({}, 0));
    editor.onApplyMargins(event({ scope: 'all' }));
    for (const page of editor.data.pages) {
        assert.deepEqual(page.margins, { top: 0, left: 1, bottom: 0, right: 0 });
        assert.equal(editor.data.sheets[1].area.style, editor.data.draftSheet.area.style);
    }
    editor.onOpenMargins();
    editor.onResetMargins();
    assert.equal(editor.data.draftMargins.left, 0);
    assert.equal(editor.data.currentPage.margins.left, 1);
    editor.onCloseMargins();
    editor.setData({ singleScan: true });
    editor.onAddPages();
    assert.equal(editor.data.addSheetVisible, true);
    let picker;
    global.wx.chooseMedia = options => { picker = options; };
    global.wx.showLoading = () => {};
    global.wx.hideLoading = () => {};
    global.wx.getImageInfo = ({ success }) => success({ width: 860, height: 540 });
    const scan = require('../utils/scan-pages');
    const detect = scan.detectDocument;
    t.after(() => { scan.detectDocument = detect; });
    scan.detectDocument = async () => require('../utils/document-scan').FULL;
    editor.syncPages([{ sourcePath: 'front', width: 860, height: 540 }], 0);
    editor.onAddSourceSelect({ detail: { source: 'album' } });
    assert.equal(picker.count, 1);
    picker.success({ tempFiles: [{ tempFilePath: 'back' }, { tempFilePath: 'extra' }] });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(editor.data.sheets.length, 2);
    assert.equal(editor.data.sheetIndex, 1);
    assert.equal(editor.data.editMode, true);
    editor.onReady();
    assert.equal(editor.data.photoReady, false);
    assert.equal(editor.data.cropLines.length, 4);
    assert.ok(editor.data.imageStyle.includes('width:300px'));
    editor.onPhotoLoad({ currentTarget: { dataset: { id: editor.data.currentPage.id } } });
    assert.equal(editor.data.photoReady, true);
    editor.newScan = false;
    editor.onExitEditMode();
    editor.onDownloadTap();
    assert.equal(editor.data.exportSheetVisible, true);
    assert.equal(editor.data.sheets.length, 2);
    editor.onCloseSheets();
    assert.equal(editor.data.exportSheetVisible, false);
    editor.onToggleLayout();
    editor.onDownloadTap();
    assert.equal(editor.data.exportSheetVisible, true);
    assert.equal(editor.data.sheets.length, 1);
    assert.equal(editor.data.pages.length, 2);
    assert.equal(editor.data.currentPage.sourcePath, 'back');
    assert.equal(editor.data.sheetIndex, 0);
    editor.onOpenMargins();
    editor.onChangeMargin(event({}, 60));
    assert.equal(editor.data.draftSheet.items.length, 1);
    editor.onApplyMargins(event({ scope: 'current' }));
    assert.equal(editor.data.sheets.length, 2);
    assert.equal(editor.data.sheetIndex, 1);
    assert.deepEqual(editor.data.pages.map(page => page.margins.top), [60, 60]);
    editor.onRemoveGridPage(event({ index: 0 }));
    assert.equal(editor.data.currentPage.sourcePath, 'back');
    assert.equal(editor.data.sheetIndex, 0);
});

test('A4 layout defaults to zero margins, fits exact heights, and respects edits', () => {
    const { layoutPages, DEFAULT_MARGINS } = require('../utils/scan-pages');
    assert.deepEqual(DEFAULT_MARGINS, { top: 0, bottom: 0, left: 0, right: 0 });
    const a = { width: 210, height: 100 };
    const b = { width: 210, height: 197 };
    const individual = layoutPages([a, b, a]);
    assert.deepEqual(individual.map(p => p.height), [700, 1379, 700]);
    assert.equal(individual[0].items[0].y, 0);
    assert.equal(individual[0].height - individual[0].items[0].height, 0);
    const sheets = layoutPages([a, b, a], true);
    assert.deepEqual(sheets.map(sheet => sheet.items.map(item => item.index)), [[0, 1], [2]]);
    assert.equal(sheets[0].items[0].y, 0);
    assert.equal(sheets[0].items[1].y, 700);
    assert.equal(sheets[1].items[0].y, 0);
    assert.equal(layoutPages([a, { ...b, height: 198 }], true).length, 2);
    assert.equal(layoutPages([a, { ...b, height: 220, crop: { bottom: 25 } }], true).length, 1);
    assert.equal(layoutPages([a, { ...a, rotation: 90 }], true).length, 2);
    const tall = layoutPages([{ width: 100, height: 500 }], true)[0];
    assert.equal(tall.items[0].height, tall.area.height);
    assert.equal(tall.items[0].y, tall.area.y);

    // 统一支持 A4 / A3 / A5 单页居中排版
    const a4Sheet = layoutPages([a], 'a4')[0];
    assert.equal(a4Sheet.paperWidthMm, 210);
    assert.equal(a4Sheet.height, 2079);
    assert.ok(a4Sheet.items[0].y > 0, 'square/landscape image centered vertically on A4');
    const a3Sheet = layoutPages([a], 'a3')[0];
    assert.equal(a3Sheet.paperWidthMm, 297);
    const a5Sheet = layoutPages([a], 'a5')[0];
    assert.equal(a5Sheet.paperWidthMm, 148);
});

test('PDF sheets and JPG share the portrait layout without padding the intermediate crop', async (t) => {
    const scan = require('../utils/scan-pages');
    const originalWx = global.wx;
    t.after(() => { global.wx = originalWx; });
    const draws = [];
    let center;
    const context = {
        fillRect() {}, rotate() {}, setTransform() {},
        translate(x, y) { center = [Math.round(x), Math.round(y)]; },
        drawImage(...args) { draws.push({ center, size: args.slice(-2).map(Math.round) }); },
    };
    global.wx = {
        getImageInfo({ success }) { success({ width: 800, height: 400 }); },
        createOffscreenCanvas() {
            return {
                getContext() { return context; },
                createImage() { return { set src(value) { this.onload(); } }; },
            };
        },
        canvasToTempFilePath({ success }) { success({ tempFilePath: 'output.jpg' }); },
    };
    const page = { width: 800, height: 400, sourcePath: 'source.jpg', margins: { top: 17, bottom: 10, left: 20, right: 10 } };
    const crop = await scan.processPage(page);
    assert.deepEqual([crop.width, crop.height], [800, 400]);
    const pages = [page, page, { ...page, rotation: 90 }];
    const sheets = scan.layoutPages(pages, true);
    const [pdf] = await scan.processPages(pages, sheets);
    const [jpg] = await scan.processPages(pages, [sheets[0]]);
    assert.equal(pdf.width * 297, pdf.height * 210);
    assert.deepEqual(jpg, pdf);
    assert.deepEqual(draws[1], { center: [770, 434], size: [1260, 630] });
    assert.deepEqual(draws[2], { center: [770, 1064], size: [1260, 630] });
    assert.deepEqual(draws[3], { center: [770, 1064], size: [1890, 945] });
    assert.deepEqual(draws.slice(4), draws.slice(1, 3));
});

test('automatic document corners follow a slanted edge and reject a flat background', () => {
    const { detectCorners, validQuad, moveHandle } = require('../utils/document-scan');
    const image = { width: 160, height: 100, data: new Uint8Array(160 * 100 * 4) };
    assert.equal(detectCorners(image), null);
    for (let y = 10; y < 90; y++) {
        const left = 10 + Math.floor(y / 5);
        for (let x = left; x < left + 110; x++) {
            const offset = (y * 160 + x) * 4;
            image.data.fill(255, offset, offset + 4);
        }
    }
    const corners = detectCorners(image);
    assert.ok(validQuad(corners));
    assert.ok(corners[3].x > corners[0].x + 0.08);
    assert.equal(moveHandle(corners, 0, false, 1, 1), null);
});

test('scan client sends ordered pages and corners to the shared service and surfaces failures', async t => {
    const original = global.wx;
    t.after(() => { global.wx = original; });
    const calls = [];
    global.wx = {
        env: { USER_DATA_PATH: 'tmp' },
        getFileSystemManager: () => ({
            readFile: ({ filePath, success }) => success({ data: filePath }),
            writeFile: ({ success }) => success(),
        }),
        request(options) {
            calls.push(options);
            if (calls.length === 3) return options.success({ statusCode: 422, data: { message: '图片无效' } });
            options.success({ statusCode: 200, data: { ok: true, width: 20, height: 80, data: 'YQ==' } });
        },
    };
    const client = require('../utils/pdf-client');
    const corners = require('../utils/document-scan').FULL;
    await client.correctImage('source', corners);
    assert.match(calls[0].url, /\/pdf\/scan\/correct$/);
    assert.deepEqual(calls[0].data, { data: 'source', corners });
    const output = await client.longImage([{ path: 'page2' }, { path: 'page1' }]);
    assert.equal(output.height, 80);
    assert.match(calls[1].url, /\/pdf\/scan\/long-image$/);
    assert.deepEqual(calls[1].data.files.map(f => f.data), ['page2', 'page1']);
    await assert.rejects(client.correctImage('bad', corners), /图片无效/);
    assert.equal(calls.length, 3);
});

test('scan filters transform pixels locally for gray, bw, enhance and brighten', () => {
    const { enhancePixels } = require('../utils/scan-pages');
    const grayData = Uint8Array.from([100, 150, 200, 255]);
    enhancePixels({ getImageData() { return { data: grayData }; }, putImageData() {} }, 1, 1, 'gray');
    assert.equal(grayData[0], grayData[1]);
    assert.equal(grayData[1], grayData[2]);

    const brightData = Uint8Array.from([100, 100, 100, 255]);
    enhancePixels({ getImageData() { return { data: brightData }; }, putImageData() {} }, 1, 1, 'brighten');
    assert.ok(brightData[0] > 120);
});

test('rewarded ad access is free until an ad unit is configured', async () => {
    const ad = require('../utils/ad');
    const reward = await ad.requestReward('test');
    assert.equal(reward.completed, true);
    assert.equal(reward.free, true);
    assert.equal(reward.scene, 'test');
});

test('files page matches Qingzhu ID photo 5-day cloud retention orders pattern', () => {
    const markup = read('pages/files/files.wxml');
    const styles = read('pages/files/files.wxss');
    const script = read('pages/files/files.js');
    assert.match(markup, /retention-notice/);
    assert.match(markup, /文件记录仅保留 \{\{retentionDays\}\} 天/);
    assert.match(markup, /\/assets\/images\/empty-files\.png/);
    assert.ok(fs.existsSync(path.join(root, 'assets/images/empty-files.png')));
    assert.match(markup, /暂无文件/);
    assert.doesNotMatch(markup, /保留至|fileCount|可分享|提取|order-footer|skeleton-footer/);
    assert.match(markup, /\{\{item\.title\}\}<\/text>\s*<text[^>]*class="order-category">\{\{item\.category\}\}/);
    assert.match(markup, /\{\{item\.createdText\}\}<\/text>\s*<view class="order-actions">/);
    assert.match(markup, /bindtap="onPreview"/);
    assert.match(markup, /bindtap="onShare">分享/);
    assert.match(styles, /\.state-illustration\s*\{[^}]*width:\s*360rpx;[^}]*height:\s*220rpx;/);
    assert.match(styles, /\.files-page\s*\{[^}]*background:\s*#EFF1F2;/);
    assert.match(script, /orderApi\.listOrders/);
    assert.match(script, /orderApi\.downloadFile/);
    assert.match(script, /computeSkeletonRows/);
    assert.match(script, /auth\.isSignedIn/);
    assert.match(script, /wx\.openDocument/);
    assert.match(script, /wx\.shareFileMessage/);
});

test('file cards open documents and share the selected file or image using WeChat', async t => {
    const orderApi = require('../utils/order-api');
    const original = { wx: global.wx, Page: global.Page, download: orderApi.downloadFile };
    let page, menu;
    const calls = [];
    t.after(() => {
        global.wx = original.wx;
        global.Page = original.Page;
        orderApi.downloadFile = original.download;
    });
    global.Page = definition => { page = definition; };
    require('../pages/files/files');
    page.setData = data => Object.assign(page.data, data);
    orderApi.downloadFile = async url => url;
    global.wx = {
        showLoading() {}, hideLoading() {},
        getFileSystemManager: () => ({ unlink() {} }),
        openDocument(opts) { calls.push(['open', opts.filePath]); opts.complete(); },
        shareFileMessage(opts) { calls.push(['file', opts.fileName]); opts.complete(); },
        showShareImageMenu(opts) { calls.push(['image', opts.path]); opts.complete(); },
        showActionSheet(opts) { menu = opts; },
    };
    const event = { currentTarget: { dataset: { id: 'doc' } } };
    const files = [{ filename: '扫描.pdf', url: 'one.pdf', extension: 'pdf' }];
    page.data.orders = [{ id: 'doc', files }];
    await page.onPreview(event);
    await page.onShare(event);
    for (let i = 1; i < 7; i++) {
        files.push({ filename: i + '.jpg', url: i + '.jpg', extension: 'jpg' });
    }
    page.onShare(event);
    assert.equal(menu.itemList.length, 6);
    menu.success({ tapIndex: 5 });
    await menu.success({ tapIndex: 1 });
    assert.deepEqual(calls, [['open', 'one.pdf'], ['file', '扫描.pdf'], ['image', '6.jpg']]);
    assert.equal(page.data.busy, false);
});

test('local file records persist metadata and clean the saved file', async (t) => {
    const storage = new Map();
    const removed = [];
    const originalWx = global.wx;
    t.after(function () { global.wx = originalWx; });
    global.wx = {
        getStorageSync(key) { return storage.get(key); },
        setStorageSync(key, value) { storage.set(key, value); },
        getFileSystemManager() {
            return {
                stat(options) { options.success({ stats: { size: 2048 } }); },
                unlink(options) {
                    removed.push(options.filePath);
                    if (options.success) options.success();
                },
            };
        },
    };
    const filesStore = require('../utils/files');
    const record = await filesStore.addFile({
        filePath: 'wxfile://generated.pdf',
        name: '扫描结果.pdf',
        pages: 4,
    });
    assert.equal(record.size, 2048);
    assert.equal(filesStore.readFiles()[0].pages, 4);
    filesStore.deleteFile(record.id);
    assert.equal(filesStore.readFiles().length, 0);
    assert.deepEqual(removed, ['wxfile://generated.pdf']);
});

test('Mine and Settings pages match Qingzhu ID photo login, profile setup sheet and shared backend config', () => {
    const mineMarkup = read('pages/mine/mine.wxml');
    const mineStyles = read('pages/mine/mine.wxss');
    const mineScript = read('pages/mine/mine.js');
    const settingsMarkup = read('pages/settings/settings.wxml');
    const appConfig = require('../utils/config');

    assert.match(mineMarkup, /点击登录/);
    assert.match(mineMarkup, /profile-setup-sheet/);
    assert.match(mineMarkup, /open-type="chooseAvatar"/);
    assert.match(mineMarkup, /type="nickname"/);
    assert.match(mineMarkup, /onOpenSettings/);
    assert.match(mineMarkup, /退出登录/);
    assert.match(mineStyles, /\.profile-hero\s*\{[^}]*background:\s*#FFFFFF;/);
    assert.match(mineMarkup, /class="profile-coin-row"/);
    assert.match(mineStyles, /\.menu-card\s*\{[^}]*border-radius:\s*0;/);
    assert.match(mineStyles, /\.logout-bar\s*\{/);
    assert.match(mineScript, /auth\.loginWithWechat/);
    assert.match(mineScript, /auth\.updateProfile/);
    assert.match(mineScript, /onLogout/);
    assert.doesNotMatch(settingsMarkup, /退出登录/);
    assert.equal(appConfig.WECHAT_APPID, 'wx2dfc7670fdf010aa');
    assert.equal(appConfig.CLOUD_RUN_ENV_ID, 'prod-d5gt8fgyk2960411a');
    assert.equal(appConfig.CLOUD_RUN_SERVICE_NAME, 'express-h18w');
    assert.equal(appConfig.PDF_API_BASE, 'https://recombyn.com');
});

test('PDF tools page routes all conversion and PDF operations exclusively through Duhui 23731 without top intro card', () => {
    const markup = read('pages/pdf/pdf.wxml');
    const script = read('pages/pdf/pdf.js');
    const optionSchema = read('utils/pdf-tool-options.js');
    assert.doesNotMatch(markup, /class="tool-intro"/);
    assert.match(markup, /选择多张图片/);
    assert.match(markup, /template is="optionSection"/);
    assert.match(markup, /高级选项/);
    assert.match(script, /pdfTools\.getTool\(options\.mode\)/);
    assert.match(script, /toolOptions\.buildConvertParams/);
    assert.match(script, /pdfClient\.convert/);
    assert.match(script, /pdfClient\.convertMany/);
    assert.match(script, /fileFilter\.filterPickedFiles/);
    assert.match(optionSchema, /pdfUserPassword/);
    assert.match(optionSchema, /watermarkText/);
    assert.match(optionSchema, /pageRanges/);
    assert.match(optionSchema, /ocrMode/);
    assert.match(optionSchema, /扫描版 OCR 识别/);
    assert.match(optionSchema, /文档打开密码/);
    assert.match(optionSchema, /水印文字/);
    assert.doesNotMatch(markup, /<task-banner/);
    assert.match(script, /convertQueue\.enqueue/);
    assert.match(script, /notifySubscribed/);
    assert.match(script, /async:\s*true/);
    assert.doesNotMatch(script, /wx\.showLoading/);
});

test('background conversion queue allows leaving the page, updates tab badge, and notifies on completion', async (t) => {
    const convertQueue = require('../utils/convert-queue');
    const filesStore = require('../utils/files');
    const originalWx = global.wx;
    const originalPages = global.getCurrentPages;
    const originalAddFile = filesStore.addFile;
    t.after(() => {
        global.wx = originalWx;
        global.getCurrentPages = originalPages;
        filesStore.addFile = originalAddFile;
        convertQueue.resetForTest();
    });
    convertQueue.resetForTest();

    const badges = [];
    const modals = [];
    const opened = [];
    const savedFiles = [];
    filesStore.addFile = async (entry) => {
        savedFiles.push(entry);
        return entry;
    };
    global.getCurrentPages = () => [{ route: 'pages/home/home' }];
    global.wx = {
        vibrateShort() {},
        setTabBarBadge(opts) { badges.push(['set', opts.index, opts.text]); },
        removeTabBarBadge(opts) { badges.push(['remove', opts.index]); },
        hideTabBarRedDot() {},
        showModal(opts) { modals.push(opts); },
        openDocument(opts) { opened.push([opts.filePath, opts.fileType]); },
        switchTab() {},
    };

    let finish;
    const deferred = new Promise((resolve) => { finish = resolve; });
    const { task, promise } = convertQueue.enqueue({
        mode: 'pdf-word',
        title: 'PDF转Word · 合同.pdf',
        category: 'PDF转Word',
        sourceName: '合同.pdf',
        outputFormat: 'docx',
        runner: () => deferred,
    });

    assert.equal(task.status, 'running');
    assert.equal(convertQueue.getRunningTasks().length, 1);
    assert.equal(convertQueue.getBannerState().status, 'running');

    finish({
        files: [{ name: '合同.docx', filePath: 'wxfile://contract.docx', extension: 'docx' }],
    });
    await promise;

    assert.equal(convertQueue.getRunningTasks().length, 0);
    assert.equal(savedFiles.length, 1);
    assert.equal(savedFiles[0].name, '合同.docx');
    assert.equal(convertQueue.getBannerState().status, 'done');
    assert.deepEqual(badges[0], ['set', 2, '1']);
    assert.equal(modals.length, 1);
    assert.match(modals[0].content, /合同\.pdf/);

    modals[0].success({ confirm: true });
    assert.deepEqual(opened, [['wxfile://contract.docx', 'docx']]);
    assert.equal(convertQueue.getBannerState().visible, false);

    convertQueue.clearUnread();
    assert.ok(badges.some((entry) => entry[0] === 'remove' && entry[1] === 2));
});

test('file filter strictly rejects mismatched extensions and oversized files', () => {
    const fileFilter = require('../utils/file-filter');
    const checked = fileFilter.filterPickedFiles([
        { name: '合同.PDF', path: '/tmp/1.pdf', size: 1024 },
        { name: 'WPS Office.lnk', path: '/tmp/2.lnk', size: 512 },
        { name: '视频.mp4', path: '/tmp/3.mp4', size: 1024 },
        { name: '超大文档.pdf', path: '/tmp/4.pdf', size: 30 * 1024 * 1024 },
    ], ['pdf']);
    assert.equal(checked.valid.length, 1);
    assert.equal(checked.valid[0].name, '合同.PDF');
    assert.equal(checked.rejectedType.length, 2);
    assert.equal(checked.rejectedSize.length, 1);
    assert.equal(checked.allowedLabel, 'PDF');

    [
        ['报告.pdf', '/assets/icons/doc-pdf.svg'],
        ['简历.docx', '/assets/icons/doc-word.svg'],
        ['报表.xlsx', '/assets/icons/doc-excel.svg'],
        ['方案.pptx', '/assets/icons/doc-ppt.svg'],
        ['发票.ofd', '/assets/icons/doc-ofd.svg'],
        ['公文.wps', '/assets/icons/doc-wps.svg'],
        ['论文.caj', '/assets/icons/doc-caj.svg'],
        ['图纸.dwg', '/assets/icons/doc-cad.svg'],
        ['笔记.txt', '/assets/icons/doc-txt.svg'],
        ['说明.md', '/assets/icons/doc-md.svg'],
        ['页面.html', '/assets/icons/doc-html.svg'],
        ['扫描.jpg', '/assets/icons/doc-image.svg'],
        ['其他.bin', '/assets/icons/doc-default.svg'],
    ].forEach(function (pair) {
        const icon = fileFilter.getFileIcon(pair[0]);
        assert.equal(icon, pair[1], pair[0]);
        const iconPath = path.join(root, icon.replace(/^\//, ''));
        assert.ok(fs.existsSync(iconPath), icon);
        assert.doesNotMatch(fs.readFileSync(iconPath, 'utf8'), /<text\b/i, icon + ' should use pure vector paths');
    });
});

test('pdf tool option schemas build verified Duhui options and validate inputs across all modes', () => {
    const toolOptions = require('../utils/pdf-tool-options');
    const registry = require('../utils/pdf-tool-registry');
    const { normalizeDuhuiOptions } = require('../server/duhui-convert');

    // PDF压缩：支持轻/中/强 + 高级选项
    const compressed = toolOptions.buildConvertParams('compress', registry.getTool('compress'), {
        compressionLevel: 'high',
        pdfImageOnly: true,
        pdfFlattenAnnotations: true,
        sourcePassword: 'secret',
    });
    assert.equal(compressed.outputFormat, 'pdf');
    assert.deepEqual(compressed.duhuiOptions, {
        compressionLevel: 'high',
        pdfImageOnly: true,
        pdfFlattenAnnotations: true,
        sourcePassword: 'secret',
    });

    // 批量水印：15字限制 + 布局/透明度/颜色/字号
    assert.throws(() => toolOptions.buildConvertParams('watermark', registry.getTool('watermark'), { watermarkText: '  ' }), /水印文字/);
    const watermarked = toolOptions.buildConvertParams('watermark', registry.getTool('watermark'), {
        watermarkText: '一二三四五六七八九十十一十二十三',
        watermarkLayout: 'center',
        watermarkOpacityPercent: '45',
        watermarkColor: '#d93829',
        watermarkFontSizePt: '36',
    });
    assert.equal(watermarked.duhuiOptions.watermarkText.length, 15);
    assert.equal(watermarked.duhuiOptions.watermarkLayout, 'center');
    assert.equal(watermarked.duhuiOptions.watermarkOpacityPercent, 45);
    assert.equal(watermarked.duhuiOptions.watermarkColor, '#D93829');
    assert.equal(watermarked.duhuiOptions.watermarkFontSizePt, 36);

    // PDF加密：权限多选
    assert.throws(() => toolOptions.buildConvertParams('pdf-encrypt', registry.getTool('pdf-encrypt'), { pdfUserPassword: '123' }), /至少 4 位/);
    const encrypted = toolOptions.buildConvertParams('pdf-encrypt', registry.getTool('pdf-encrypt'), {
        pdfUserPassword: 'pass1234',
        pdfPermissions: ['print', 'copy'],
    });
    assert.deepEqual(encrypted.duhuiOptions.pdfPermissions, ['print', 'copy']);

    // PDF拆分：按页码范围 vs 单页对开拆分
    const splitRange = toolOptions.buildConvertParams('split', registry.getTool('split'), {
        splitMode: 'range',
        pageRanges: '1，2-4',
    });
    assert.equal(splitRange.duhuiOptions.pageRanges, '1,2-4');
    assert.equal(splitRange.duhuiOptions.pageSplitCount, undefined);

    const splitSpread = toolOptions.buildConvertParams('split', registry.getTool('split'), {
        splitMode: 'spread',
        pageSplitCount: '2',
    });
    assert.equal(splitSpread.duhuiOptions.pageSplitCount, 2);
    assert.equal(splitSpread.duhuiOptions.pageRanges, undefined);

    // PDF转CAD：默认 1- 全部页 + 支持切换 DWG
    const cadDefault = toolOptions.buildConvertParams('pdf-cad', registry.getTool('pdf-cad'), {});
    assert.equal(cadDefault.outputFormat, 'dxf');
    assert.equal(cadDefault.duhuiOptions.pageRanges, '1-');
    const cadDwg = toolOptions.buildConvertParams('pdf-cad', registry.getTool('pdf-cad'), { outputFormat: 'dwg', pageRanges: '' });
    assert.equal(cadDwg.outputFormat, 'dwg');
    assert.equal(cadDwg.duhuiOptions.pageRanges, '1-');

    // PDF转图片 & 转长图：支持 JPG/PNG、清晰度、灰度
    const pdfImg = toolOptions.buildConvertParams('pdf-image', registry.getTool('pdf-image'), {
        outputFormat: 'png',
        imageMaxDimension: '0',
        grayscale: true,
    });
    assert.equal(pdfImg.outputFormat, 'png');
    assert.equal(pdfImg.duhuiOptions.imageMaxDimension, undefined);
    assert.equal(pdfImg.duhuiOptions.grayscale, true);

    const longImg = toolOptions.buildConvertParams('pdf-long-image', registry.getTool('pdf-long-image'), {
        outputFormat: 'png',
        longImageWidth: '2000',
    });
    assert.equal(longImg.outputFormat, 'png');
    assert.equal(longImg.duhuiOptions.imageOutputMode, 'longImage');
    assert.equal(longImg.duhuiOptions.longImageWidth, 2000);

    // Excel转PDF / PPT转PDF / PDF转Word / 图片转PDF
    const excelPdf = toolOptions.buildConvertParams('excel-pdf', registry.getTool('excel-pdf'), {
        pageOrientation: 'landscape',
        pageSize: 'a4',
        excelShowGridlines: true,
        excelCenterOnPage: true,
    });
    assert.deepEqual(excelPdf.duhuiOptions, {
        pageOrientation: 'landscape',
        pageSize: 'a4',
        excelShowGridlines: true,
        excelCenterOnPage: true,
    });

    const pptPdf = toolOptions.buildConvertParams('ppt-pdf', registry.getTool('ppt-pdf'), {
        powerPointLayout: 'fourSlideHandout',
    });
    assert.equal(pptPdf.duhuiOptions.powerPointLayout, 'fourSlideHandout');

    const imgPdf = toolOptions.buildConvertParams('image-pdf', registry.getTool('image-pdf'), {
        pageSize: 'a4',
        compressionLevel: 'low',
        ocrSearchable: true,
        grayscale: true,
    });
    assert.deepEqual(imgPdf.duhuiOptions, {
        pageSize: 'a4',
        compressionLevel: 'low',
        ocrMode: 'auto',
        ocrLanguage: 'zh-CN',
        grayscale: true,
    });

    // 图片矫正：直接复用度慧 23731 官方 dewarp + deskew 能力
    const dewarpDefault = toolOptions.buildConvertParams('image-dewarp', registry.getTool('image-dewarp'), {});
    assert.equal(dewarpDefault.outputFormat, 'jpg');
    assert.deepEqual(dewarpDefault.duhuiOptions, {
        dewarp: true,
        deskew: true,
    });
    const dewarpPdf = toolOptions.buildConvertParams('image-dewarp', registry.getTool('image-dewarp'), {
        outputFormat: 'pdf',
        grayscale: true,
        splitSpreadPages: true,
        pageSize: 'a4',
        ocrSearchable: true,
    });
    assert.equal(dewarpPdf.outputFormat, 'pdf');
    assert.deepEqual(dewarpPdf.duhuiOptions, {
        dewarp: true,
        deskew: true,
        grayscale: true,
        splitSpreadPages: true,
        pageSize: 'a4',
        ocrMode: 'auto',
        ocrLanguage: 'zh-CN',
    });

    const normalizedDewarp = normalizeDuhuiOptions({ dewarp: true, deskew: true, splitSpreadPages: true }, 'png', 'jpg');
    assert.deepEqual(normalizedDewarp, { dewarp: true, deskew: true, splitSpreadPages: true });

    // 星币阶梯定价与充值入口检查
    const wallet = require('../utils/wallet');
    assert.equal(wallet.classifyPdfMode('merge', {}).coins, 0);
    assert.equal(wallet.classifyPdfMode('scan', {}).coins, 0);
    assert.equal(wallet.classifyPdfMode('compress', {}).coins, 2);
    assert.equal(wallet.classifyPdfMode('image-dewarp', {}).coins, 2);
    assert.equal(wallet.classifyPdfMode('pdf-word', { ocrMode: 'off' }).coins, 2);
    assert.equal(wallet.classifyPdfMode('pdf-word', { ocrMode: 'auto' }).coins, 5);
    assert.equal(wallet.classifyPdfMode('ocr', {}).coins, 5);
    assert.equal(wallet.classifyPdfMode('pdf-cad', {}).coins, 5);
    assert.match(read('pages/mine/mine.wxml'), /star-coin\.svg/);
    assert.match(read('pages/mine/mine.wxml'), /\{\{starCoins\}\}/);
    assert.match(read('pages/mine/mine.wxml'), /onOpenRecharge/);
    assert.ok(fs.existsSync(path.join(root, 'pages/recharge/recharge.wxml')));
    assert.ok(fs.existsSync(path.join(root, 'assets/icons/star-coin.svg')));

    // 服务端 normalizeDuhuiOptions 对 CAD 补齐 1- 且过滤未知参数
    const normalizedCad = normalizeDuhuiOptions({ bogusField: 123 }, 'dxf', 'pdf');
    assert.deepEqual(normalizedCad, { pageRanges: '1-' });
});

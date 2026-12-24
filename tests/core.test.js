const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');

const root = path.resolve(__dirname, '..');
const profileApi = require('../utils/core/profile');
const pdfConfig = require('../utils/core/config');

function read(relativePath) {
    return fs.readFileSync(path.join(root, relativePath), 'utf8');
}

test('PDF text checks send a fresh WeChat login code to the shared backend', async t => {
    const previous = { wx: global.wx, getApp: global.getApp };
    t.after(() => Object.assign(global, previous));
    let request;
    global.wx = {
        login({ success }) { success({ code: 'fresh-code' }); },
    };
    global.getApp = () => ({
        async callCloudContainer(input) {
            request = input;
            return { statusCode: 200, data: { ok: true } };
        },
    });

    await profileApi.checkText('待审核文字', 2);

    assert.equal(request.path, '/api/v1/security/text-check');
    assert.deepEqual(request.data, {
        appId: pdfConfig.WECHAT_APPID,
        code: 'fresh-code',
        content: '待审核文字',
        scene: 2,
    });
});

test('PDF editor checks local text and local watermarks before creating them', () => {
    const script = read('pages/editor/editor.js');
    const addTextStart = script.indexOf('onAddText()');
    const addTextEnd = script.indexOf('addTextOverlay(text)', addTextStart);
    const watermarkStart = script.indexOf('onAddWatermark()');
    const watermarkEnd = script.indexOf('onPreviewFullPdf()', watermarkStart);
    assert.match(script.slice(addTextStart, addTextEnd), /await profileApi\.checkText\(text\)/);
    assert.match(script.slice(watermarkStart, watermarkEnd), /await profileApi\.checkText\(text\)/);
});

test('PDF file list hides saved source files while retaining them for reconversion', async t => {
    const previous = { wx: global.wx, getApp: global.getApp };
    t.after(() => Object.assign(global, previous));
    const filesStore = require('../utils/files/files');
    const originalReadFiles = filesStore.readFiles;
    const sourceFile = {
        id: 'source-1',
        name: 'all_to_doc_tx.docx',
        filePath: 'wxfile://source.docx',
        size: 2048,
        category: 'Word转PDF',
        isSource: true,
    };
    filesStore.readFiles = () => [sourceFile];
    try {
        const result = require('../utils/files/file-list').fileOrders({
            orders: [{
                id: 'order-1',
                title: 'Word转PDF',
                category: 'Word转PDF',
                files: [{ id: 'output-1', filename: 'all_to_doc_tx.pdf', url: '/file/output' }],
            }],
        });
        assert.deepEqual(result.flatMap(order => order.files.map(file => file.id)), ['output-1']);
        assert.equal(filesStore.readFiles()[0].id, 'source-1');

        const app = { globalData: {} };
        const navigated = [];
        global.getApp = () => app;
        global.wx = { navigateTo(options) { navigated.push(options.url); } };
        await require('../utils/files/reconvert').openWithFile('word-pdf', {
            name: 'all_to_doc_tx.pdf',
            category: 'Word转PDF',
        });
        assert.equal(app.globalData.pendingPdfFile.name, sourceFile.name);
        assert.equal(app.globalData.pendingPdfFile.path, sourceFile.filePath);
        assert.deepEqual(navigated, ['/pages/pdf/pdf?mode=word-pdf&prefilled=1']);
    } finally {
        filesStore.readFiles = originalReadFiles;
    }
});

test('PDF file deletion retries through CloudRun after a transport failure', async t => {
    const previous = { wx: global.wx, getApp: global.getApp };
    t.after(() => Object.assign(global, previous));
    let attempts = 0;
    global.wx = {
        getStorageSync(key) {
            return key === 'qingzhu_pdf_wechat_login_v3'
                ? { loggedIn: true, authToken: 'auth-token', profile: { userId: '1001' } }
                : undefined;
        },
        request() { assert.fail('delete must not fall back to HTTP'); },
    };
    global.getApp = () => ({
        async callCloudContainer(input) {
            attempts += 1;
            assert.equal(input.path, '/api/v1/pdf/files/delete');
            if (attempts === 1) throw new Error('transient cloud transport failure');
            return { statusCode: 200, data: { ok: true, deleted: 1 } };
        },
    });

    const result = await require('../utils/wallet/order-api').deleteFiles(['file-id']);

    assert.deepEqual(result, { ok: true, deleted: 1 });
    assert.equal(attempts, 2);
});

test('PDF file deletion confirms an ambiguous cloud result from the file listing', async t => {
    const previous = { wx: global.wx, getApp: global.getApp };
    t.after(() => Object.assign(global, previous));
    let deleteAttempts = 0;
    global.wx = {
        getStorageSync(key) {
            return key === 'qingzhu_pdf_wechat_login_v3'
                ? { loggedIn: true, authToken: 'auth-token', profile: { userId: '1001' } }
                : undefined;
        },
        request() { assert.fail('verification must use CloudRun'); },
    };
    global.getApp = () => ({
        async callCloudContainer(input) {
            if (input.method === 'GET') {
                return { statusCode: 200, data: { ok: true, orders: [] } };
            }
            deleteAttempts += 1;
            throw new Error('cloud response lost after delete');
        },
    });

    const result = await require('../utils/wallet/order-api').deleteFiles(['file-id']);

    assert.deepEqual(result, { deleted: 1 });
    assert.equal(deleteAttempts, 2);
});

test('custom back arrows align with the 24rpx content inset', () => {
    for (const relativePath of ['pages/editor/editor.wxss', 'pages/recharge/recharge.wxss']) {
        const styles = read(relativePath);
        assert.match(styles, /\.nav-back\s*\{[^}]*justify-content:\s*flex-start;[^}]*padding-left:\s*12rpx;/);
    }
});

test('recharge balance hero does not show paid or gift balance text', () => {
    const markup = read('pages/recharge/recharge.wxml');
    assert.doesNotMatch(markup, /balance-note|充值余额|赠送余额/);
});

test('PDF conversion buttons truncate long labels with an ellipsis', () => {
    const markup = read('pages/pdf/pdf.wxml');
    const styles = read('pages/pdf/pdf.wxss');
    assert.equal((markup.match(/class="action-label">\{\{actionLabel\}\}<\/text>/g) || []).length, 2);
    assert.match(styles, /\.action-label\s*\{[^}]*overflow:\s*hidden;[^}]*text-overflow:\s*ellipsis;[^}]*white-space:\s*nowrap;/);
});

test('all declared mini program pages and Qingzhu tabbar icons exist', () => {
    const app = JSON.parse(read('app.json'));
    assert.ok(!app.pages.includes('pages/pdf/result'));
    assert.equal(app.window.navigationBarBackgroundColor, '#20866E');
    assert.equal(app.window.navigationBarTextStyle, 'white');
    assert.equal(app.tabBar.color, '#8D9891');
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
    const toolRegistry = require('../utils/pdf/pdf-tool-registry');

    assert.equal(homeConfig.navigationStyle, 'custom');
    assert.equal(homeConfig.enablePullDownRefresh, false);
    assert.equal(homeConfig.disableScroll, true);
    assert.ok(markup.includes('refresher-enabled="{{!sourceSheetVisible}}"'));
    assert.ok(markup.indexOf('</scroll-view>') < markup.indexOf('<source-sheet'));
    assert.ok(read('components/source-sheet/index.wxml').includes('class="refresh-dots"'));
    assert.match(markup, /refresher-default-style="none"/);
    assert.match(markup, /bindrefresherpulling="onHomeRefreshPulling"/);
    assert.match(markup, /wx:if="\{\{!sourceSheetVisible && showRefreshDots && \(pulling \|\| refreshing\)\}\}"/);
    assert.match(markup, /class="refresh-dots home-refresh-dots" style="top: \{\{refreshIndicatorTop\}\}px;"/);
    assert.match(script, /event\.detail && event\.detail\.dy/);
    assert.match(script, /statusBarHeight \+ indicatorHeight/);
    assert.match(read('pages/home/home.wxss'), /@import "\.\.\/\.\.\/components\/refresh-dots\.wxss";/);
    assert.match(read('components/refresh-dots.wxss'), /@keyframes refresh-pulse/);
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
    assert.match(markup, /wx:if="\{\{recentLoading\}\}" class="recent-skeleton"/);
    assert.match(markup, /wx:if="\{\{!recentLoading && hasMoreRecentFiles\}\}"/);
    assert.match(markup, /bind:select="onRecentMenuAction"/);
    assert.match(markup, /bind:close="onCloseRecentSheet"/);
    assert.match(script, /onPullDownRefresh\(\)\s*\{[\s\S]*?loadRecentFiles\(\)\.finally/s);
    assert.match(styles, /\.recent-arrow\s*\{/);
    assert.match(markup, /\/assets\/images\/empty-files\.png/);
    assert.match(markup, /暂无文件/);
    assert.match(styles, /\.home-page\s*\{[^}]*background:\s*#FFFFFF;/);
    assert.match(styles, /\.hot-pager\s*\{[^}]*background:\s*#F4FAF7;/);
    assert.doesNotMatch(styles, /\.hot-pager\s*\{[^}]*background:\s*#F1F5FC;/);
    assert.match(script, /RECENT_LIMIT = 10/);
    assert.match(script, /if \(!auth\.isSignedIn\(\)\) \{\s*this\.setData\(\{ recentFiles: \[\]/s);
    assert.match(script, /this\.setData\(\{ recentLoading: true/);
    assert.match(styles, /@keyframes recent-skeleton-shimmer/);
    assert.match(script, /localRecords\.length > localRows\.length/);
    assert.match(script, /totalCloudFiles > cloudRows\.length/);
    assert.match(script, /\/pages\/tools\/tools/);
    assert.doesNotMatch(script, /\/pages\/capture\/capture/);
    assert.match(script, /\.\.\.toolSourceSheet/);
    assert.match(read('utils/pdf/tool-source-sheet.js'), /\/pages\/pdf\/pdf\?mode=/);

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

test('home recent-file menu previews and shares PDFs without opening the editor', async t => {
    const homePath = require.resolve('../pages/home/home');
    const originalModule = require.cache[homePath];
    const fileEditor = require('../utils/files/file-editor');
    const original = {
        Page: global.Page,
        wx: global.wx,
    };
    const calls = [];
    let page;
    t.after(() => {
        global.Page = original.Page;
        global.wx = original.wx;
        if (originalModule) require.cache[homePath] = originalModule;
        else delete require.cache[homePath];
    });
    global.Page = definition => { page = definition; };
    global.wx = {
        openDocument(options) {
            calls.push([options.filePath, options.fileType]);
            options.complete();
        },
        showTabBar() {},
        shareFileMessage(options) {
            calls.push([options.filePath, options.fileName]);
            options.complete();
        },
        showToast(options) { calls.push(['toast', options.title]); },
    };
    delete require.cache[homePath];
    require(homePath);
    page.data = {
        activeRecentFile: {
            name: '合同.pdf',
            extension: 'pdf',
            localPath: 'wxfile://contract.pdf',
            isLocal: true,
        },
        openingRecent: false,
    };
    page.setData = patch => Object.assign(page.data, patch);
    const file = page.data.activeRecentFile;
    page.setData({ recentSheetVisible: true });
    await page.onRecentMenuAction({ detail: { action: 'preview' } });
    assert.deepEqual(calls.shift(), ['wxfile://contract.pdf', 'pdf']);
    assert.equal(page.data.recentSheetVisible, false);
    assert.equal(page.data.openingRecent, false);

    page.setData({ recentSheetVisible: true, activeRecentFile: file });
    await page.onRecentMenuAction({ detail: { action: 'share' } });

    assert.deepEqual(calls, [['wxfile://contract.pdf', '合同.pdf']]);
    assert.equal(page.data.openingRecent, false);
});

test('scanned files in recent and file lists can be reopened in the editor', async t => {
    const homePath = require.resolve('../pages/home/home');
    const filesPath = require.resolve('../pages/files/files');
    const original = {
        Page: global.Page,
        wx: global.wx,
        getApp: global.getApp,
        homeModule: require.cache[homePath],
        filesModule: require.cache[filesPath],
    };
    const scanProjects = require('../utils/files/scan-projects');
    const originalFind = scanProjects.findProject;
    const app = { globalData: { pendingPages: [] } };
    const navigations = [];
    t.after(() => {
        global.Page = original.Page;
        global.wx = original.wx;
        global.getApp = original.getApp;
        scanProjects.findProject = originalFind;
        if (original.homeModule) require.cache[homePath] = original.homeModule;
        else delete require.cache[homePath];
        if (original.filesModule) require.cache[filesPath] = original.filesModule;
        else delete require.cache[filesPath];
    });
    scanProjects.findProject = name => name === '扫描件.pdf'
        ? { name, docTitle: '扫描件', pages: [{ path: 'p1.jpg' }, { path: 'p2.jpg' }] }
        : null;
    global.getApp = () => app;
    global.wx = {
        hideTabBar(opts) { if (opts && opts.complete) opts.complete(); },
        showTabBar() {},
        navigateTo(opts) { navigations.push(opts.url); },
        showToast() {},
    };

    let home;
    global.Page = definition => { home = definition; };
    delete require.cache[homePath];
    require(homePath);
    home.data = {
        activeRecentFile: {
            name: '扫描件.pdf', extension: 'pdf', localPath: 'wxfile://scan.pdf',
            isLocal: true, canEdit: true,
        },
        openingRecent: false,
        recentSheetVisible: true,
    };
    home.setData = patch => Object.assign(home.data, patch);
    await home.onRecentMenuAction({ detail: { action: 'edit' } });
    assert.deepEqual(navigations, ['/pages/editor/editor?mode=project&title=' + encodeURIComponent('扫描件')]);
    assert.deepEqual(app.globalData.pendingPages, ['p1.jpg', 'p2.jpg']);

    let filesPage;
    global.Page = definition => { filesPage = definition; };
    delete require.cache[filesPath];
    require(filesPath);
    filesPage.data = {
        orders: [{ id: 'order-1', files: [{ id: 'f1', filename: '扫描件.pdf', category: '文档扫描' }] }],
        busy: false,
        fileMenuVisible: false,
        fileMenuFileId: '',
        fileMenuName: '',
        fileMenuToolKey: '',
    };
    filesPage.setData = patch => Object.assign(filesPage.data, patch);
    filesPage.onFileMenu({ currentTarget: { dataset: { fileId: 'f1' } } });
    assert.equal(filesPage.data.fileMenuCanEdit, true);
    filesPage.onFileMenuAction({ detail: { action: 'edit' } });
    assert.equal(navigations.length, 2);
    assert.equal(navigations[1], navigations[0]);
    assert.equal(filesPage.data.fileMenuCanEdit, false);
});

test('scan projects persist originals and match cloud filenames by alias or category', async t => {
    const scanProjects = require('../utils/files/scan-projects');
    const fileEditor = require('../utils/files/file-editor');
    const orderApi = require('../utils/wallet/order-api');
    const previous = {
        wx: global.wx,
        getApp: global.getApp,
        listOrders: orderApi.listOrders,
        homeModule: require.cache[require.resolve('../pages/home/home')],
        filesModule: require.cache[require.resolve('../pages/files/files')],
    };
    const storage = new Map();
    const saved = [];
    const toasts = [];
    let copyFail = false;
    const app = { globalData: { pendingPages: [] } };
    let home, filesPage;
    const navigations = [];
    t.after(() => {
        Object.assign(global, { wx: previous.wx, getApp: previous.getApp });
        orderApi.listOrders = previous.listOrders;
        if (previous.homeModule) require.cache[require.resolve('../pages/home/home')] = previous.homeModule;
        else delete require.cache[require.resolve('../pages/home/home')];
        if (previous.filesModule) require.cache[require.resolve('../pages/files/files')] = previous.filesModule;
        else delete require.cache[require.resolve('../pages/files/files')];
    });
    global.getApp = () => app;
    global.wx = {
        env: { USER_DATA_PATH: 'wxfile://usr' },
        getStorageSync(key) { return storage.has(key) ? storage.get(key) : ''; },
        setStorageSync(key, value) { storage.set(key, value); },
        getFileSystemManager() {
            return {
                copyFile(opts) {
                    if (copyFail) return opts.fail && opts.fail({ errMsg: 'copyFile:fail' });
                    saved.push(['copy', opts.srcPath, opts.destPath]);
                    if (opts.success) opts.success();
                },
                saveFile(opts) {
                    saved.push(['save', opts.tempFilePath, opts.filePath]);
                    if (opts.success) opts.success({ savedFilePath: opts.filePath });
                },
                unlink() {},
            };
        },
        hideTabBar(opts) { if (opts && opts.complete) opts.complete(); },
        showTabBar() {},
        downloadFile(opts) {
            if (opts.success) opts.success({ statusCode: 200, filePath: opts.filePath });
        },
        navigateTo(opts) { navigations.push(opts.url); },
        showLoading() {},
        hideLoading() {},
        showToast(opts) { toasts.push(opts.title); },
    };

    const record = await scanProjects.saveProject('本地扫描.pdf', {
        docTitle: '本地扫描',
        fileId: 'local-file-1',
        aliases: ['云端扫描件.pdf', '本地扫描'],
        pages: [{ sourcePath: 'wxfile://tmp_canvas.jpg', processedPath: '', width: 800, height: 1200 }],
    });
    assert.ok(record);
    assert.equal(saved.length, 1);
    assert.equal(saved[0][0], 'copy');
    assert.equal(record.pages[0].path, 'wxfile://usr/qz-scan-project-' + record.updatedAt + '-0.jpg');
    assert.equal(scanProjects.findProject('本地扫描').name, '本地扫描.pdf');
    assert.equal(scanProjects.findProject('云端扫描件.PDF').name, '本地扫描.pdf');
    assert.equal(scanProjects.findProject('local-file-1').name, '本地扫描.pdf');

    // 云端文件名与本地工程名不一致时，首页与文件页仍应显示「编辑」。
    orderApi.listOrders = async () => ({
        runningTasks: [], retentionDays: 5,
        orders: [{ id: 'order-9', title: '文档扫描 · 新扫描', category: '文档扫描', createdAt: Date.now(), files: [
            { id: 'cloud-file-9', filename: '新扫描_20261223.pdf', url: 'cloud.pdf', size: 100 },
        ] }],
    });
    global.Page = definition => { home = definition; };
    delete require.cache[require.resolve('../pages/home/home')];
    require('../pages/home/home');
    home.data = { openingRecent: false, recentSheetVisible: true, activeRecentFile: null };
    home.setData = patch => Object.assign(home.data, patch);
    storage.set('qingzhu_pdf_wechat_login_v3', {
        loggedIn: true, authToken: 'test-token', profile: { userId: 'test-user' },
    });
    await home.loadRecentFiles();
    assert.equal(home.data.recentFiles.length, 1);
    assert.equal(home.data.recentFiles[0].canEdit, true);
    home.data.activeRecentFile = home.data.recentFiles[0];
    await home.onRecentActionEdit();
    assert.equal(navigations.length, 0);
    assert.deepEqual(toasts, ['该文档暂无可编辑原图，请重新扫描']);

    global.Page = definition => { filesPage = definition; };
    delete require.cache[require.resolve('../pages/files/files')];
    require('../pages/files/files');
    filesPage.data = {
        orders: [{ id: 'order-9', title: '文档扫描 · 新扫描', category: '文档扫描', files: [
            { id: 'cloud-file-9', filename: '新扫描_20261223.pdf', url: 'cloud.pdf', size: 100 },
        ] }],
        busy: false, fileMenuVisible: false, fileMenuFileId: '', fileMenuName: '', fileMenuToolKey: '',
    };
    filesPage.setData = patch => Object.assign(filesPage.data, patch);
    filesPage.onFileMenu({ currentTarget: { dataset: { fileId: 'cloud-file-9' } } });
    assert.equal(filesPage.data.fileMenuCanEdit, true);
    assert.equal(await fileEditor.openScannedFile(filesPage.findFile('cloud-file-9')), false);
    assert.equal(navigations.length, 0);
    assert.equal(toasts.length, 2);
});

test('home refresh dots stay inside the pulled header region', t => {
    const homePath = require.resolve('../pages/home/home');
    const originalModule = require.cache[homePath];
    const originalPage = global.Page;
    let page;
    t.after(() => {
        global.Page = originalPage;
        if (originalModule) require.cache[homePath] = originalModule;
        else delete require.cache[homePath];
    });
    global.Page = definition => { page = definition; };
    delete require.cache[homePath];
    require(homePath);
    page.data = { statusBarHeight: 24, refreshing: false };
    page.setData = patch => Object.assign(page.data, patch);

    page.onHomeRefreshPulling({ detail: { dy: 50 } });
    assert.equal(page.data.showRefreshDots, false);

    page.onHomeRefreshPulling({ detail: { dy: 100 } });
    assert.equal(page.data.showRefreshDots, true);
    assert.equal(page.data.refreshIndicatorTop, 40);
    assert.ok(page.data.refreshIndicatorTop >= page.data.statusBarHeight);
    assert.ok(page.data.refreshIndicatorTop + 44 <= 100);

    page.data.refreshing = true;
    page.onHomeRefreshEnd();
    assert.equal(page.data.pulling, false);
    assert.equal(page.data.showRefreshDots, true);
    page.data.refreshing = false;
    page.onHomeRefreshEnd();
    assert.equal(page.data.showRefreshDots, false);
});

test('reconvert opens the chosen tool with the selected local or downloaded file', async t => {
    const reconvert = require('../utils/files/reconvert');
    const orderApi = require('../utils/wallet/order-api');
    const original = {
        wx: global.wx,
        getApp: global.getApp,
        downloadFile: orderApi.downloadFile,
    };
    const app = { globalData: {} };
    const navigated = [];
    const toasts = [];
    const downloads = [];
    t.after(() => {
        global.wx = original.wx;
        global.getApp = original.getApp;
        orderApi.downloadFile = original.downloadFile;
    });
    global.getApp = () => app;
    global.wx = {
        showLoading() {},
        hideLoading() {},
        showToast(options) { toasts.push(options.title); },
        navigateTo(options) { navigated.push(options.url); },
    };

    await reconvert.openWithFile('pdf-ppt', {
        id: 'local-source-id',
        name: '本地方案.pdf',
        localPath: 'wxfile://local.pdf',
        size: 1024,
        isLocal: true,
    });
    assert.deepEqual(app.globalData.pendingPdfFile, {
        name: '本地方案.pdf',
        path: 'wxfile://local.pdf',
        size: 1024,
        localFileId: 'local-source-id',
        fileId: '',
        url: '',
        isLocal: true,
        existingFile: true,
    });

    orderApi.downloadFile = async (url, name) => {
        downloads.push([url, name]);
        return 'wxfile://downloaded.pdf';
    };
    await reconvert.openWithFile('pdf-ppt', {
        id: 'cloud-source-id',
        filename: '云端方案.pdf',
        url: 'https://files.example/source.pdf',
        size: 2048,
    });
    assert.deepEqual(downloads, [['https://files.example/source.pdf', '云端方案.pdf']]);
    assert.equal(app.globalData.pendingPdfFile.path, 'wxfile://downloaded.pdf');
    assert.equal(app.globalData.pendingPdfFile.fileId, 'cloud-source-id');
    assert.equal(app.globalData.pendingPdfFile.url, 'https://files.example/source.pdf');
    assert.deepEqual(navigated, [
        '/pages/pdf/pdf?mode=pdf-ppt&prefilled=1',
        '/pages/pdf/pdf?mode=pdf-ppt&prefilled=1',
    ]);

    await reconvert.openWithFile('pdf-ppt', {
        name: '结果.pptx',
        localPath: 'wxfile://result.pptx',
        size: 1024,
    });
    assert.equal(navigated.length, 2);
    assert.match(toasts[0], /未找到可重新转换的原始文件/);
});

test('toolbox opens each ID photo feature in its own mini program without a PDF picker', (t) => {
    const previous = { Page: global.Page, wx: global.wx };
    const toolsPath = require.resolve('../pages/tools/tools');
    const original = require.cache[toolsPath];
    t.after(() => {
        Object.assign(global, previous);
        if (original) require.cache[toolsPath] = original;
        else delete require.cache[toolsPath];
    });
    let page;
    const launches = [];
    const notices = [];
    global.Page = definition => { page = definition; };
    global.wx = {
        navigateToMiniProgram: options => launches.push(options),
        showToast: options => notices.push(options),
    };
    delete require.cache[toolsPath];
    require(toolsPath);
    const groups = page.data.toolGroups;
    assert.deepEqual(groups.slice(-2).map(group => group.label), ['PDF操作', '证件照']);
    const items = groups.at(-1).items;
    const app = JSON.parse(read('app.json'));
    for (const item of items) {
        assert.ok(fs.existsSync(path.join(root, item.icon)), item.icon);
        page.onToolTap({ currentTarget: { dataset: { action: item.key } } });
    }
    assert.equal(page.data.sourceSheetVisible, false);
    assert.deepEqual(launches.map(option => option.path), [
        'pages/sizes/sizes',
        'pages/editor/editor?scene=recolor',
        'pages/editor/editor?scene=crop',
        'pages/tool/tool?tool=compress',
        'pages/tool/tool?tool=format',
    ]);
    for (const option of launches) {
        assert.equal(option.appId, 'wx93579c884f88b5e4');
        assert.ok(app.navigateToMiniProgramAppIdList.includes(option.appId));
        assert.equal(option.envVersion, 'release');
    }
    launches[0].fail({ errMsg: 'navigateToMiniProgram:fail cancel' });
    assert.equal(notices.length, 0);
    launches[0].fail({ errMsg: 'navigateToMiniProgram:fail' });
    assert.equal(notices.length, 1);
});

test('toolbox uses four-column sections, recent tools, white pages and the Qingzhu teal navigation', (t) => {
    const previous = { Page: global.Page, wx: global.wx };
    const storage = new Map();
    const toolsPath = require.resolve('../pages/tools/tools');
    const original = require.cache[toolsPath];
    let page;
    t.after(() => {
        Object.assign(global, previous);
        if (original) require.cache[toolsPath] = original;
        else delete require.cache[toolsPath];
    });
    global.wx = {
        getStorageSync: key => storage.get(key),
        setStorageSync: (key, value) => storage.set(key, value),
        hideTabBar: ({ success }) => success(),
        showTabBar() {},
        showToast() {},
        navigateToMiniProgram: options => {
            assert.equal(options.appId, 'wx93579c884f88b5e4');
            if (options.success) options.success();
        },
    };
    global.Page = definition => {
        page = definition;
        page.setData = patch => Object.assign(page.data, patch);
    };
    delete require.cache[toolsPath];
    require(toolsPath);
    assert.equal(page.data.toolGroups[0].label, '最近使用');
    assert.deepEqual(page.data.toolGroups[0].items.map(item => item.key),
        ['image-pdf', 'pdf-word', 'id-photo', 'compress']);
    assert.deepEqual(page.data.toolGroups.map(group => group.label),
        ['最近使用', '文档扫描 & OCR', 'PDF转换', 'PDF操作', '证件照']);
    require('../utils/core/recent-tools').record('ocr');
    require('../utils/core/recent-tools').record('pdf-word');
    require('../utils/core/recent-tools').record('ocr');
    page.onShow();
    assert.deepEqual(page.data.toolGroups[0].items.map(item => item.key),
        ['ocr', 'pdf-word', 'image-pdf', 'id-photo']);
    page.onToolTap({ currentTarget: { dataset: { action: 'id-photo' } } });
    assert.equal(page.data.toolGroups[0].items[0].key, 'id-photo');
    assert.ok(page.data.toolGroups[0].items.length <= 4);
    assert.equal(page.data.toolGroups[0].label, '最近使用');

    const toolsMarkup = read('pages/tools/tools.wxml');
    const toolsStyles = read('pages/tools/tools.wxss');
    assert.doesNotMatch(toolsMarkup, /tool-description|tool-icon-ring/);
    assert.match(toolsStyles, /\.tool-card\s*\{[^}]*width:\s*25%;[^}]*align-items:\s*center;/s);
    assert.match(toolsStyles, /\.recent-grid\s*\{[^}]*background:\s*#F4FAF7;/s);
    assert.match(toolsStyles, /\.tools-page\s*\{[^}]*background:\s*#FFFFFF;/s);

    const app = JSON.parse(read('app.json'));
    assert.equal(app.window.navigationBarBackgroundColor, '#20866E');
    assert.equal(app.window.navigationBarTextStyle, 'white');
    assert.equal(app.window.backgroundColor, '#F3F6F4');
    assert.match(read('app.wxss'), /page\s*\{[^}]*background:\s*#F3F6F4;/s);
    assert.match(read('pages/capture/capture.wxss'), /\.capture-page\s*\{[^}]*background:\s*#111714;/s);
    assert.match(read('pages/editor/editor.wxss'), /\.editor-root\s*\{[^}]*background:\s*#F2F4F3;/s);
    assert.match(read('pages/pdf/pdf.wxss'), /\.pdf-page\s*\{[^}]*background:\s*#EFF1F2;/s);
    assert.match(read('pages/ledger/ledger.wxss'), /\.ledger-page\s*\{[^}]*background:\s*#FFFFFF;/s);
    assert.match(read('pages/signature/signature.wxss'), /\.sig-shell\s*\{[^}]*background:\s*#F4F7F5;/s);
    assert.match(read('pages/mine/mine.wxss'), /\.mine-page\s*\{[^}]*background:\s*#EFF1F2;/s);
    assert.match(read('pages/recharge/recharge.wxss'), /\.recharge-page\s*\{[^}]*background:\s*#EFF1F2;/s);
    const captureConfig = JSON.parse(read('pages/capture/capture.json'));
    assert.equal(captureConfig.navigationBarBackgroundColor, '#20866E');
    assert.equal(captureConfig.navigationBarTextStyle, 'white');
    for (const pagePath of app.pages) {
        if (pagePath.endsWith('/home') || pagePath.endsWith('/mine') || pagePath.endsWith('/capture') || pagePath.endsWith('/editor') || pagePath.endsWith('/recharge')) continue;
        const config = JSON.parse(read(pagePath + '.json'));
        if (config.navigationStyle !== 'custom') {
            const merged = { ...app.window, ...config };
            assert.equal(merged.navigationBarBackgroundColor, '#20866E', pagePath);
            assert.equal(merged.navigationBarTextStyle, 'white', pagePath);
        }
    }
    assert.match(read('pages/editor/editor.wxss'), /\.preview-header\s*\{[^}]*background:\s*#20866E;/s);
    assert.match(read('pages/editor/editor.wxss'), /\.dark-header\s*\{[^}]*background:\s*#0D1114;/s);
    const ledgerStyles = read('pages/ledger/ledger.wxss');
    assert.match(ledgerStyles, /\.ledger-page\s*\{[^}]*padding:\s*0;/s);
    assert.match(ledgerStyles, /\.ledger-toolbar\s*\{[^}]*padding:\s*0 24rpx;/s);
    assert.doesNotMatch(ledgerStyles, /\.ledger-scroll\s*\{[^}]*padding-bottom:/s);
    assert.match(ledgerStyles, /\.ledger-list\s*\{[^}]*padding:\s*0 24rpx;/s);
    assert.match(ledgerStyles, /\.list-card\s*\{[^}]*padding:\s*0;/s);
    assert.match(ledgerStyles, /\.list-card\s*\{[^}]*border-radius:\s*0;/s);
    assert.match(ledgerStyles, /\.export-icon-btn\s*\{[^}]*width:\s*36rpx;/s);
    assert.match(ledgerStyles, /\.ledger-row\s*\{[^}]*padding:\s*24rpx 0;/s);
});

test('home and tools present scan and image-pdf choices above the native tab bar', (t) => {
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
            assert.equal(page.data.sourceSheetVisible, true);
            assert.equal(calls.at(-1), 'hide');
            page.onSourceSelect({ detail: { source } });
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
        assert.deepEqual(calls, ['hide']);
        finishHiding();
        assert.equal(page.data.sourceSheetMode, 'image');
        assert.equal(page.data.multiFile, true);
        page.onCloseSourceSheet();
        calls.length = 0;
        open('scan');
        open('scan');
        assert.deepEqual(calls, ['hide']);
        assert.equal(page.data.sourceSheetVisible, false);
        finishHiding();
        assert.equal(page.data.sourceSheetVisible, true);
        page.onCloseSourceSheet();
        assert.deepEqual(calls, ['hide', 'show']);
        open('scan');
        page.onHide();
        finishHiding();
        assert.equal(page.data.sourceSheetVisible, false);
        assert.deepEqual(calls.slice(-2), ['hide', 'show']);
        open('scan');
        finishHiding();
        page.onHide();
        assert.equal(page.data.sourceSheetVisible, false);
        assert.deepEqual(calls.slice(-2), ['hide', 'show']);
    }
});

test('tools choose documents before navigation and hand files to the requested workspace once', (t) => {
    const previous = { Page: global.Page, wx: global.wx, getCurrentPages: global.getCurrentPages };
    const routes = [];
    const notices = [];
    const load = name => {
        let page;
        const id = require.resolve('../pages/' + name + '/' + name);
        delete require.cache[id];
        global.Page = definition => { page = definition; };
        require(id);
        page.setData = patch => Object.assign(page.data, patch);
        return page;
    };
    t.after(() => {
        Object.assign(global, previous);
        for (const name of ['home', 'tools', 'pdf']) {
            delete require.cache[require.resolve('../pages/' + name + '/' + name)];
        }
    });
    let hidden, picker, workspace;
    global.wx = {
        hideTabBar({ success }) { hidden = true; success(); },
        showTabBar() { hidden = false; },
        showToast({ title }) { notices.push(title); },
        setNavigationBarTitle() {},
        chooseMessageFile(options) { picker = options; },
        navigateTo({ url, success }) {
            const channel = new (require('node:events').EventEmitter)();
            routes.push(url);
            workspace = load('pdf');
            global.getCurrentPages = () => [{}, workspace];
            workspace.getOpenerEventChannel = () => channel;
            workspace.onLoad(Object.fromEntries(new URLSearchParams(url.split('?')[1])));
            assert.equal(workspace.data.awaitingFiles, true);
            success({ eventChannel: channel });
            assert.equal(workspace.data.awaitingFiles, false);
            assert.equal(channel.listenerCount('pickedFiles'), 0);
        },
    };
    const file = { name: '样例.pdf', path: 'tmp/doc.pdf', size: 123 };
    const direct = load('pdf');
    global.getCurrentPages = () => [direct];
    direct.onLoad({ mode: 'split', picked: '1' });
    assert.equal(direct.data.awaitingFiles, false);
    for (const name of ['home', 'tools']) {
        const page = load(name);
        const open = action => page.onToolTap({ currentTarget: { dataset: { action } } });
        const pick = () => page.onSourceSelect({ detail: { source: 'wechat-file' } });
        open('split');
        assert.equal(hidden, true);
        assert.equal(page.data.sourceSheetMode, 'file');
        assert.deepEqual(routes, []);
        page.onCloseSourceSheet();
        assert.equal(hidden, false);
        open('split');
        pick();
        assert.equal(picker.type, 'file');
        assert.equal(picker.count, 1);
        assert.deepEqual(picker.extension, ['pdf']);
        picker.fail({ errMsg: 'chooseMessageFile:fail cancel' });
        assert.equal(hidden, false);
        assert.deepEqual(notices, []);
        open('split');
        pick();
        picker.success({ tempFiles: [{ name: 'wrong.xlsx', path: 'wrong.xlsx' }] });
        assert.match(notices.pop(), /PDF/);
        open('split');
        pick();
        picker.success({ tempFiles: [{ ...file, size: 26 * 1024 * 1024 }] });
        assert.match(notices.pop(), /25MB/);
        assert.deepEqual(routes, []);
        for (const source of ['wechat', 'local']) {
            open('split');
            if (source === 'local') page.onSelectLocalFile({ detail: { file } });
            else {
                pick();
                picker.success({ tempFiles: [file] });
            }
            assert.deepEqual(routes.splice(0), ['/pages/pdf/pdf?mode=split&picked=1']);
            assert.equal(workspace.data.selectedFile.path, file.path);
            assert.equal(workspace.data.mode, 'split');
            assert.equal(hidden, false);
            workspace.onOpenSourceSheet();
            workspace.onSelectLocalFile({ detail: { file: { ...file, path: 'second.pdf' } } });
            assert.equal(workspace.data.selectedFile.path, 'second.pdf');
            assert.deepEqual(routes, []);
        }
        open('merge');
        pick();
        assert.ok(picker.count > 1);
        picker.success({ tempFiles: [file, { ...file, path: 'second.pdf' }] });
        assert.deepEqual(workspace.data.files.map(item => item.path), [file.path, 'second.pdf']);
        assert.deepEqual(routes.splice(0), ['/pages/pdf/pdf?mode=merge&picked=1']);
        open('word-pdf');
        assert.deepEqual(page.data.fileExtensions, ['doc', 'docx']);
        page.onCloseSourceSheet();
        open('ocr');
        assert.equal(page.data.sourceSheetMode, 'ocr');
        page.onCloseSourceSheet();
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
    assert.doesNotMatch(markup, /可连续拍摄|page-strip/);
    assert.match(markup, /bindtap="onChooseImages"/);
    const styles = read('pages/capture/capture.wxss');
    for (const name of ['scan-guide', 'guide-corner', 'corner-tl', 'corner-tr', 'corner-bl', 'corner-br']) {
        const rule = styles.match(new RegExp('\\.' + name + '\\s*\\{[^}]*\\}'));
        assert.ok(rule, name);
        assert.doesNotMatch(rule[0], /border-radius/);
    }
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
    assert.equal(page.data.captureMode, 'single');
    page.onTakePhoto();
    page.onTakePhoto();
    assert.deepEqual(globalData.pendingPages, ['scan.jpg']);
    assert.deepEqual(routes, ['/pages/editor/editor?mode=scan']);
});

test('scanner album allows multi-select in both camera modes and preserves page order', (t) => {
    const { MAX_SCAN_PAGES } = require('../utils/core/config');
    const { Page, getApp, wx } = global;
    const moduleId = require.resolve('../pages/capture/capture');
    t.after(() => {
        Object.assign(global, { Page, getApp, wx });
        delete require.cache[moduleId];
    });
    let page;
    let picker;
    const globalData = {};
    const routes = [];
    global.Page = definition => { page = definition; };
    global.getApp = () => ({ globalData });
    global.wx = {
        chooseMedia(options) { picker = options; },
        redirectTo({ url }) { routes.push(url); },
        showToast({ title }) { assert.match(title, /最多添加/); },
    };
    delete require.cache[moduleId];
    require(moduleId);
    page.setData = patch => Object.assign(page.data, patch);
    page.onCameraError();
    page.onChooseImages();
    assert.equal(picker.count, 20);
    assert.deepEqual(picker.sourceType, ['album']);
    assert.deepEqual(picker.mediaType, ['image']);
    picker.fail({ errMsg: 'chooseMedia:fail cancel' });
    assert.equal(page.data.capturing, false);
    assert.equal(routes.length, 0);

    const tempFiles = ['b.jpg', 'a.png'].map(tempFilePath => ({ tempFilePath }));
    page.onChooseImages();
    picker.success({ tempFiles });
    assert.deepEqual(globalData.pendingPages, ['b.jpg', 'a.png']);
    assert.equal(globalData.scanSource, 'album');
    const capturedPhotos = Array.from({ length: MAX_SCAN_PAGES - 2 }, (_, i) => i + '.jpg');
    page.setData({ capturing: false, captureMode: 'batch', capturedPhotos });
    page.onChooseImages();
    assert.equal(picker.count, 2);
    picker.success({ tempFiles });
    assert.deepEqual(globalData.pendingPages, [...capturedPhotos, 'b.jpg', 'a.png']);
    assert.deepEqual(routes, Array(2).fill('/pages/editor/editor?mode=scan'));
    page.setData({ capturing: false, capturedPhotos: globalData.pendingPages });
    picker = null;
    page.onChooseImages();
    assert.equal(picker, null);
    assert.equal(page.data.capturing, false);
});

test('editor provides document preview, dark 8-handle crop editor, 5 filters and cloud PDF export', () => {
    const markup = read('pages/editor/editor.wxml');
    const script = read('pages/editor/editor.js');
    const styles = read('pages/editor/editor.wxss');
    ['原图', '增强并锐化', '黑白', '增亮', '灰度'].forEach(function (label) {
        assert.match(script, new RegExp(label));
    });
    assert.match(markup, /普通预览/);
    assert.doesNotMatch(markup, /onPrintDocument|blank-page-hint|collage-dock-tip/);
    assert.match(markup, /class="edit-swiper"/);
    assert.match(markup, /wx:for="{{editImages}}"/);
    assert.equal(require('../utils/pdf/pdf-tool-registry').getTool('print'), null);
    for (const handler of ['onOpenCollageSheet', 'onOpenStampSheet', 'onEnterMoreImageEdit',
        'onOpenTextEditMode', 'onAddText', 'onTextFontTap', 'onTextColorTap', 'onTextSizeTap',
        'onDeleteSelectedText', 'onFinishTextEdit', 'onOpenLayoutSheet', 'onOpenConvertSheet', 'onOpenMoreSheet',
        'onObjectStart', 'onObjectMove', 'onObjectEnd', 'onObjectCancel', 'onDeselectSelection',
        'onDeleteObject']) {
        assert.ok(markup.includes('="' + handler + '"'), handler);
    }
    assert.match(markup, /catchtap="onDeleteObject"/);
    assert.doesNotMatch(markup, /catchtap="\{\{deleteHandler/);
    assert.match(markup, /catchtap="onDeselectSelection"/);
    assert.match(markup, /\) \? 'onSelectCanvasItem' : 'onTapBlankSheet'/);
    assert.match(markup, /textEditMode \? 'onSelectText' : 'onTapBlankSheet'/);
    assert.match(markup, /页面尺寸/);
    assert.match(markup, /PDF转换/);
    assert.match(markup, /<text class="dock-tool-label">标注<\/text>/);
    assert.match(markup, /class="preview-dock-row main-dock-row"/);
    assert.doesNotMatch(markup, /<scroll-view class="preview-dock-scroll" scroll-x/);
    assert.match(styles, /\.main-dock-row \.dock-tool-item\s*\{[^}]*flex:\s*1;/s);
    assert.match(markup, /sheet-text/);
    assert.doesNotMatch(markup, /external-pdf-card|externalPdf/);
    assert.doesNotMatch(script, /externalPdf/);
    assert.match(script, /computePlacedTextsBySheet/);
    assert.match(script, /addTextOverlay/);
    assert.doesNotMatch(markup, /collage-dock-bar|collage-dock-done/);
    assert.match(styles, /\.collage-dock\s*\{[^}]*position:\s*absolute;[^}]*background:\s*rgba\(0, 0, 0, 0\.8\);/);
    assert.deepEqual(require('../utils/files/scan-pages').LAYOUT_MODES.map(m => m.key), ['source', 'a4', 'a3', 'a5']);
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
    assert.doesNotMatch(markup, /processing-mask|onCancelProcessing/);
    assert.match(script, /wx\.showLoading/);
    assert.match(styles, /\.crop-handle/);
    assert.match(styles, /\.crop-pill/);
    assert.doesNotMatch(markup, /grid-stage|grid-page-thumb|grid-page-sheet|paper-add-bar/);
    assert.doesNotMatch(markup, /图片边距|添加空白页|页面管理|margin-panel/);
    assert.match(script, /wallet\.ensureSufficientCoins/);
    assert.match(script, /scanPages\.processPages/);
    assert.match(script, /pdfClient\.convertMany/);
    assert.match(script, /filesStore\.addFile/);
});

test('editor processing uses the native WeChat loading box instead of a custom mask', () => {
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
    const script = read('pages/editor/editor.js');
    assert.match(script, /wx\.showLoading/);
    assert.match(script, /wx\.hideLoading/);
    assert.doesNotMatch(markup, /processing-cancel/);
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
                    if (done) done([{ top: 0, width: 300, height: 297 }, [{ top: 0, height: 300 }, { top: 308, height: 300 }], { scrollTop: 0 }]);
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
    const scan = require('../utils/files/scan-pages');
    const detect = scan.detectDocument;
    t.after(() => { scan.detectDocument = detect; });
    scan.detectDocument = async () => require('../utils/files/document-scan').FULL;
    editor.syncPages([{ sourcePath: 'front', width: 860, height: 540 }], 0);
    editor.onAddSourceSelect({ detail: { source: 'album' } });
    assert.equal(picker.count, 20);
    picker.success({ tempFiles: [{ tempFilePath: 'back' }] });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(editor.data.sheets.length, 2);
    assert.equal(editor.data.sheetIndex, 1);
    assert.equal(editor.data.editMode, true);
    assert.equal(editor.data.photoReady, false);
    editor.onReady();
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
    const { layoutPages, DEFAULT_MARGINS } = require('../utils/files/scan-pages');
    assert.deepEqual(DEFAULT_MARGINS, { top: 0, bottom: 0, left: 0, right: 0 });
    const a = { width: 210, height: 100 };
    const b = { width: 210, height: 197 };
    const individual = layoutPages([a, b, a]);
    assert.deepEqual(individual.map(p => p.height), [1000, 1970, 1000]);
    assert.equal(individual[0].items[0].y, 0);
    assert.equal(individual[0].height - individual[0].items[0].height, 0);
    const sheets = layoutPages([a, b, a], true);
    assert.deepEqual(sheets.map(sheet => sheet.items.map(item => item.index)), [[0, 1], [2]]);
    assert.equal(sheets[0].items[0].y, 0);
    assert.equal(sheets[0].items[1].y, 1000);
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
    assert.equal(a4Sheet.height, 2970);
    assert.ok(a4Sheet.items[0].y > 0, 'square/landscape image centered vertically on A4');
    const a3Sheet = layoutPages([a], 'a3')[0];
    assert.equal(a3Sheet.paperWidthMm, 297);
    const a5Sheet = layoutPages([a], 'a5')[0];
    assert.equal(a5Sheet.paperWidthMm, 148);
});

test('PDF sheets and JPG share the portrait layout without padding the intermediate crop', async (t) => {
    const scan = require('../utils/files/scan-pages');
    const originalWx = global.wx;
    t.after(() => { global.wx = originalWx; });
    const draws = [];
    let center;
    const context = {
        fillRect() {}, save() {}, restore() {}, rotate() {}, setTransform() {},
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
    assert.deepEqual(draws[1], { center: [1100, 620], size: [1800, 900] });
    assert.deepEqual(draws[2], { center: [1100, 1520], size: [1800, 900] });
    assert.deepEqual(draws[3], { center: [1100, 1520], size: [2700, 1350] });
    assert.deepEqual(draws.slice(4), draws.slice(1, 3));
});

test('automatic document corners follow a slanted edge and reject a flat background', () => {
    const { detectCorners, validQuad, moveHandle } = require('../utils/files/document-scan');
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
    const client = require('../utils/pdf/pdf-client');
    const corners = require('../utils/files/document-scan').FULL;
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
    const { enhancePixels } = require('../utils/files/scan-pages');
    const grayData = Uint8Array.from([100, 150, 200, 255]);
    enhancePixels({ getImageData() { return { data: grayData }; }, putImageData() {} }, 1, 1, 'gray');
    assert.equal(grayData[0], grayData[1]);
    assert.equal(grayData[1], grayData[2]);

    const brightData = Uint8Array.from([100, 100, 100, 255]);
    enhancePixels({ getImageData() { return { data: brightData }; }, putImageData() {} }, 1, 1, 'brighten');
    assert.ok(brightData[0] > 120);
});

test('rewarded ad access is free until an ad unit is configured', async () => {
    const ad = require('../utils/core/ad');
    const reward = await ad.requestReward('test');
    assert.equal(reward.completed, true);
    assert.equal(reward.free, true);
    assert.equal(reward.scene, 'test');
});

test('files page matches Qingzhu ID photo 5-day cloud retention orders pattern', () => {
    const markup = read('pages/files/files.wxml');
    const styles = read('pages/files/files.wxss');
    const script = read('pages/files/files.js');
    assert.doesNotMatch(markup, /retention-notice|文件记录仅保留/);
    assert.match(markup, /\/assets\/images\/empty-files\.png/);
    assert.ok(fs.existsSync(path.join(root, 'assets/images/empty-files.png')));
    assert.match(markup, /暂无文件/);
    assert.doesNotMatch(markup, /保留至|fileCount|可分享|提取|order-footer|skeleton-footer/);
    assert.match(markup, /class="file-list-panel"/);
    assert.match(markup, /wx:for="\{\{fileRows\}\}"/);
    assert.match(markup, /class="file-row-name">\{\{file\.filename\}\}<\/text>/);
    assert.match(markup, /class="file-row-meta">\{\{file\.sizeText\}\}  \{\{file\.createdText\}\}<\/text>/);
    assert.match(markup, /class="selection-summary"/);
    assert.doesNotMatch(markup, /order-actions|preview-action|doc-item|<text>创建：/);
    assert.doesNotMatch(markup, /class="share-action"|bindtap="onShare"/);
    assert.match(markup, /bind:select="onFileMenuAction"/);
    assert.match(markup, /bind:close="onCloseFileMenu"/);
    assert.match(markup, /class="file-row[\s\S]*bindtap="onFileMenu"/);
    assert.doesNotMatch(markup, /class="file-more"/);
    assert.match(markup, /class="file-row-arrow"/);
    assert.doesNotMatch(styles, /\.file-more/);
    assert.doesNotMatch(markup, /data-action="select"|>多选<\/text>/);
    assert.match(styles, /\.state-illustration\s*\{[^}]*width:\s*360rpx;[^}]*height:\s*220rpx;/);
    assert.match(styles, /\.files-page\s*\{[^}]*background:\s*#FFFFFF;/);
    assert.match(markup, /<scroll-view class="file-scroll" scroll-y="true">\s*<view class="file-scroll-body">/);
    assert.match(styles, /\.file-toolbar\s*\{[^}]*flex:\s*none;[^}]*padding:\s*0 24rpx;/s);
    assert.match(styles, /\.file-scroll\s*\{[^}]*flex:\s*1;[^}]*min-height:\s*0;/s);
    assert.doesNotMatch(styles, /\.file-scroll\s*\{[^}]*padding:\s*0 24rpx/);
    assert.doesNotMatch(styles, /\.file-scroll\s*\{[^}]*padding-bottom:/);
    assert.match(styles, /\.file-scroll-body\s*\{[^}]*padding:\s*0 24rpx 24rpx;/);
    assert.doesNotMatch(styles, /position:\s*sticky/);
    assert.doesNotMatch(markup, /class="file-row file-row-converting"/);
    assert.match(markup, /class="file-row-state">转换中<\/text>/);
    assert.match(styles, /\.selection-summary\s*\{[^}]*flex:\s*1;/s);
    assert.match(styles, /\.selection-count\s*\{[^}]*margin-left:\s*18rpx;[^}]*text-align:\s*left/s);
    assert.match(script, /fileRows/);
    assert.match(script, /orderApi\.listOrders/);
    assert.match(script, /orderApi\.downloadFile/);
    assert.match(script, /computeSkeletonRows/);
    assert.match(script, /auth\.isSignedIn/);
    assert.match(script, /wx\.openDocument/);
    assert.match(script, /wx\.shareFileMessage/);
});

test('file action sheet serves all three pages and emits the selected action or close', t => {
    const original = global.Component;
    let sheet;
    global.Component = definition => { sheet = definition; };
    t.after(() => {
        global.Component = original;
        delete require.cache[require.resolve('../components/file-action-sheet/index')];
    });
    require('../components/file-action-sheet/index');
    const dir = 'components/file-action-sheet/';
    assert.equal(JSON.parse(read('app.json')).usingComponents['file-action-sheet'], '/' + dir + 'index');
    for (const page of ['home', 'files', 'pdf']) {
        assert.match(read('pages/' + page + '/' + page + '.wxml'), /<file-action-sheet/);
    }
    const markup = read(dir + 'index.wxml');
    assert.match(markup, />更多操作</);
    assert.match(markup, /bindtap="onClose"[^>]+aria-label="关闭"/);
    assert.doesNotMatch(markup, /scroll-x|>取消</);
    assert.match(read(dir + 'index.wxss'), /\.item image\s*\{[^}]*width: 36rpx;[^}]*height: 36rpx;/);
    assert.match(read(dir + 'index.wxss'), /\.item\s*\{[^}]*height: 108rpx;[^}]*padding: 0 36rpx;/s);
    assert.match(read('pages/editor/editor.wxss'), /\.editor-menu-row\s*\{[^}]*height: 108rpx;/s);
    assert.match(read(dir + 'index.wxss'), /\.item image\s*\{[^}]*margin-right: 24rpx;/s);
    const events = [];
    const instance = { triggerEvent: (name, detail) => events.push([name, detail]) };
    assert.deepEqual(sheet.data.actions.map(item => item.label), ['预览', '编辑', '下载', '分享', '重试', '重命名', '删除']);
    assert.deepEqual(sheet.data.actions.map(item => item.key), [
        'preview', 'edit', 'download', 'share', 'reconvert', 'rename', 'delete',
    ]);
    for (const { key, icon } of sheet.data.actions) {
        const svg = read('assets/icons/' + icon + '.svg');
        const iconAttributes = svg.match(/viewBox="([^"]+)"[^>]*stroke-width="([\d.]+)"/);
        assert.ok(iconAttributes, key);
        const viewBox = iconAttributes[1].split(' ').map(Number);
        assert.equal(Number(iconAttributes[2]) / viewBox[2], 3 / 48);
        assert.match(svg, /stroke="#[0-9A-Fa-f]{6}"/);
        if (key === 'delete') assert.ok(svg.includes('#D94848'));
        sheet.methods.onSelect.call(instance, { currentTarget: { dataset: { action: key } } });
        assert.deepEqual(events.pop(), ['select', { action: key }]);
    }
    sheet.methods.onClose.call(instance);
    assert.equal(events.pop()[0], 'close');

    // 导航里已有的操作由 excludeActions 去掉，弹窗只保留补充操作。
    const filtered = { data: sheet.data, setData(patch) { Object.assign(this.data, patch); } };
    sheet.observers['canEdit, canReconvert, excludeActions'].call(
        filtered, false, true, ['preview', 'download', 'share', 'reconvert']
    );
    assert.deepEqual(filtered.data.visibleActions.map(item => item.key), ['rename', 'delete']);
    assert.equal(filtered.data.actionsHeight, '216rpx');
    const markupFiltered = read(dir + 'index.wxml');
    assert.match(markupFiltered, /wx:for="\{\{visibleActions\}\}"/);
    assert.match(markupFiltered, /style="height: \{\{actionsHeight\}\}"/);
});

test('file download helper saves cloud files locally and reuses a saved local record', async t => {
    const orderApi = require('../utils/wallet/order-api');
    const filesStore = require('../utils/files/files');
    const original = {
        downloadFile: orderApi.downloadFile,
        readFiles: filesStore.readFiles,
        addFile: filesStore.addFile,
    };
    t.after(() => {
        orderApi.downloadFile = original.downloadFile;
        filesStore.readFiles = original.readFiles;
        filesStore.addFile = original.addFile;
    });
    const records = [];
    let savedInput;
    let addCount = 0;
    let downloadCount = 0;
    orderApi.downloadFile = async (url, name) => {
        downloadCount += 1;
        assert.equal(url, 'https://files.example/result.pdf');
        assert.equal(name, 'result.pdf');
        return 'wxfile://result.pdf';
    };
    filesStore.readFiles = () => records;
    filesStore.addFile = async input => {
        addCount += 1;
        savedInput = input;
        const record = Object.assign({ id: 'local-file-1' }, input);
        records.push(record);
        return record;
    };

    const downloadToLocalFile = require('../utils/files/file-download');
    const downloaded = await downloadToLocalFile({
        name: 'result.pdf',
        extension: 'pdf',
        url: 'https://files.example/result.pdf',
    }, 'PDF转换');

    assert.equal(downloaded.filePath, 'wxfile://result.pdf');
    assert.equal(downloaded.localFileId, 'local-file-1');
    assert.equal(savedInput.category, 'PDF转换');
    const reused = await downloadToLocalFile({
        name: 'result.pdf',
        filePath: downloaded.filePath,
        localFileId: downloaded.localFileId,
    }, 'PDF转换');
    assert.equal(reused.localFileId, 'local-file-1');
    assert.equal(downloadCount, 1);
    assert.equal(addCount, 1);
});

test('file cards open documents and share files from the more sheet using WeChat', async t => {
    const orderApi = require('../utils/wallet/order-api');
    const filesStore = require('../utils/files/files');
    const original = {
        wx: global.wx,
        Page: global.Page,
        download: orderApi.downloadFile,
        readFiles: filesStore.readFiles,
        addFile: filesStore.addFile,
        getApp: global.getApp,
    };
    let page;
    const calls = [];
    t.after(() => {
        global.wx = original.wx;
        global.Page = original.Page;
        global.getApp = original.getApp;
        orderApi.downloadFile = original.download;
        filesStore.readFiles = original.readFiles;
        filesStore.addFile = original.addFile;
    });
    global.Page = definition => { page = definition; };
    require('../pages/files/files');
    page.setData = data => Object.assign(page.data, data);
    orderApi.downloadFile = async url => url;
    filesStore.readFiles = () => [];
    filesStore.addFile = async () => ({ id: 'local-download-1' });
    global.getApp = () => ({ globalData: {} });
    global.wx = {
        showLoading() {}, hideLoading() {},
        navigateTo(options) { calls.push(['editor', options.url]); },
        getFileSystemManager: () => ({ unlink() {} }),
        openDocument(opts) { calls.push(['open', opts.filePath]); opts.complete(); },
        previewImage(opts) { calls.push(['preview', opts.current]); opts.complete(); },
        showToast(opts) { calls.push(['toast', opts.title]); },
        shareFileMessage(opts) { calls.push(['file', opts.fileName]); opts.complete(); },
        showShareImageMenu(opts) { calls.push(['image', opts.path]); opts.complete(); },
    };
    const event = { currentTarget: { dataset: { id: 'doc' } } };
    const files = [{ id: 'file-1', filename: '扫描.pdf', url: 'one.pdf', extension: 'pdf' }];
    page.data.orders = [{ id: 'doc', files }];
    await page.onPreview(event);
    page.onFileMenu({ currentTarget: { dataset: { fileId: 'file-1' } } });
    assert.equal(page.data.fileMenuVisible, true);
    await page.onFileMenuAction({ detail: { action: 'share' } });
    for (let i = 1; i < 7; i++) {
        files.push({ id: 'file-' + (i + 1), filename: i + '.jpg', url: i + '.jpg', extension: 'jpg' });
    }
    await page.handleFile(files[6], true);
    assert.deepEqual(calls.slice(0, 3), [
        ['toast', '该文档暂无可编辑原图，请重新扫描'],
        ['file', '扫描.pdf'], ['image', '6.jpg'],
    ]);

    files.push({ id: 'zip', filename: '压缩包.zip', extension: 'zip', url: 'test.zip' });
    for (const fileId of ['file-1', 'file-7', 'zip']) {
        page.onFileMenu({ currentTarget: { dataset: { fileId } } });
        await page.onFileMenuAction({ detail: { action: 'preview' } });
        assert.equal(page.data.fileMenuVisible, false);
    }
    assert.deepEqual(calls.slice(3), [
        ['open', 'one.pdf'], ['preview', '6.jpg'], ['toast', '该文件格式暂不支持预览'],
    ]);
    page.data.fileMenuFileId = 'file-1';
    await page.onFileMenuAction({ detail: { action: 'download' } });
    assert.equal(page.data.orders[0].files[0].localFileId, 'local-download-1');
    assert.equal(calls[calls.length - 1][1], '已保存到本地文件');
    assert.equal(page.data.busy, false);
});

test('files page selects across orders, renames without changing extensions and deletes only after confirmation', async t => {
    const orderApi = require('../utils/wallet/order-api');
    const fileIds = ['a', 'b', 'c'].map(value => value.repeat(32));
    let backing = [
        { id: 'order-1', title: '报告.pdf', category: 'PDF转换', files: [
            { id: fileIds[0], filename: '报告.pdf', url: 'one.pdf', size: 100 },
            { id: fileIds[1], filename: '附件.jpg', url: 'two.jpg', size: 200 },
        ] },
        { id: 'order-2', title: '扫描.pdf', category: '文档扫描', files: [
            { id: fileIds[2], filename: '扫描.pdf', url: 'three.pdf', size: 300 },
        ] },
    ];
    const clone = value => JSON.parse(JSON.stringify(value));
    const original = {
        wx: global.wx, Page: global.Page, auth: require('../utils/core/auth'), queue: require('../utils/files/convert-queue'),
        list: orderApi.listOrders, rename: orderApi.renameFile, remove: orderApi.deleteFiles,
    };
    let page, sheet, modal, renameCalls = [], deleteCalls = [], notices = [], rejectDelete = false;
    let tabbarHidden = 0, tabbarShown = 0;
    const filesPath = require.resolve('../pages/files/files');
    const originalModule = require.cache[filesPath];
    t.after(() => {
        Object.assign(global, { wx: original.wx, Page: original.Page });
        orderApi.listOrders = original.list;
        orderApi.renameFile = original.rename;
        orderApi.deleteFiles = original.remove;
        if (originalModule) require.cache[filesPath] = originalModule;
        else delete require.cache[filesPath];
    });
    global.wx = {
        showActionSheet(options) { sheet = options; },
        showModal(options) { modal = options; },
        showToast(options) { notices.push(options.title); },
        showLoading() {},
        hideLoading() {},
        hideTabBar(options) { tabbarHidden += 1; if (options.complete) options.complete(); },
        showTabBar() { tabbarShown += 1; },
    };
    global.Page = definition => {
        page = { ...definition, data: clone(definition.data) };
        page.setData = patch => Object.assign(page.data, patch);
    };
    orderApi.listOrders = async () => ({ orders: clone(backing), runningTasks: [], retentionDays: 5 });
    orderApi.renameFile = async (id, name) => {
        renameCalls.push([id, name]);
        const owner = backing.find(order => order.files.some(item => item.id === id));
        const file = owner.files.find(item => item.id === id);
        const oldFilename = file.filename;
        file.filename = name + '.pdf';
        if (owner.title === oldFilename) owner.title = file.filename;
        return { id, filename: file.filename };
    };
    orderApi.deleteFiles = async ids => {
        deleteCalls.push(ids);
        if (rejectDelete) {
            rejectDelete = false;
            const error = new Error('部分文件已过期或不存在，请刷新后重试');
            error.statusCode = 404;
            throw error;
        }
        backing = backing.map(order => ({
            ...order, files: order.files.filter(file => !ids.includes(file.id)),
        })).filter(order => order.files.length);
        return { deleted: ids.length };
    };
    delete require.cache[filesPath];
    require(filesPath);
    page.hidden = false;
    page.setOrders(backing.map(order => ({
        ...order,
        files: order.files.map(file => ({
            ...file, extension: file.filename.split('.').pop(), icon: '/assets/icons/card-pdf-word.svg', sizeText: '1 KB',
        })),
    })));
    assert.equal(page.data.totalFiles, 3);
    page.onFileMenu({ currentTarget: { dataset: { fileId: fileIds[0] } } });
    assert.equal(page.data.fileMenuVisible, true);
    assert.equal(page.data.fileMenuFileId, fileIds[0]);
    assert.equal(tabbarHidden, 1);
    await page.onFileMenuAction({ detail: { action: 'rename' } });
    assert.equal(page.data.fileMenuVisible, false);
    assert.equal(tabbarShown, 1);
    assert.equal(modal.content, '报告');
    await modal.success({ confirm: true, content: '年度报告' });
    assert.deepEqual(renameCalls, [[fileIds[0], '年度报告']]);
    assert.equal(page.data.orders[0].files[0].filename, '年度报告.pdf');
    assert.equal(page.data.orders[0].title, '年度报告.pdf');

    rejectDelete = true;
    page.onFileMenu({ currentTarget: { dataset: { fileId: fileIds[0] } } });
    await page.onFileMenuAction({ detail: { action: 'delete' } });
    assert.match(modal.content, /1 个文件/);
    await modal.success({ confirm: true });
    assert.equal(page.data.totalFiles, 3);
    assert.match(notices.at(-1), /不存在/);

    page.startSelection({ currentTarget: { dataset: { fileId: fileIds[0] } } });
    assert.equal(page.data.selectedCount, 1);
    page.onOpenFile({ currentTarget: { dataset: { id: 'order-2', fileId: fileIds[2] } } });
    assert.deepEqual(Object.keys(page.data.selected).sort(), [fileIds[0], fileIds[2]].sort());
    assert.equal(page.data.selectedCount, 2);
    page.toggleAll();
    assert.equal(page.data.selectedCount, 3);
    page.toggleAll();
    assert.equal(page.data.selectedCount, 0);
    page.onOpenFile({ currentTarget: { dataset: { id: 'order-1', fileId: fileIds[0] } } });
    page.onOpenFile({ currentTarget: { dataset: { id: 'order-2', fileId: fileIds[2] } } });
    page.deleteSelected();
    assert.match(modal.content, /2 个文件/);
    await modal.success({ confirm: true });
    assert.deepEqual(deleteCalls.at(-1).sort(), [fileIds[0], fileIds[2]].sort());
    assert.equal(page.data.totalFiles, 1);
    assert.equal(page.data.selecting, false);
    assert.equal(page.data.orders[0].files[0].id, fileIds[1]);
    page.confirmDelete([fileIds[1]]);
    await modal.success({ confirm: false });
    assert.equal(page.data.totalFiles, 1);
    assert.equal(deleteCalls.length, 2);
    page.onFileMenu({ currentTarget: { dataset: { fileId: fileIds[1] } } });
    await page.onFileMenuAction({ detail: { action: 'delete' } });
    await modal.success({ confirm: true });
    assert.equal(page.data.totalFiles, 0);
    assert.equal(page.data.state, 'empty');
});

test('local file records persist metadata and clean the saved file', async (t) => {
    const storage = new Map();
    storage.set('qingzhu_pdf_wechat_login_v3', { loggedIn: true, profile: { userId: '1001' } });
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
    const filesStore = require('../utils/files/files');
    const record = await filesStore.addFile({
        filePath: 'wxfile://generated.pdf',
        name: '扫描结果.pdf',
        pages: 4,
    });
    assert.equal(record.size, 2048);
    assert.equal(filesStore.readFiles()[0].pages, 4);
    filesStore.renameFile(record.id, '扫描副本.pdf');
    assert.equal(filesStore.readFiles()[0].name, '扫描副本.pdf');
    filesStore.deleteFile(record.id);
    assert.equal(filesStore.readFiles().length, 0);
    assert.deepEqual(removed, ['wxfile://generated.pdf']);
});

test('original conversion inputs are copied into persistent local storage', async t => {
    const storage = new Map();
    storage.set('qingzhu_pdf_wechat_login_v3', { loggedIn: true, profile: { userId: '1001' } });
    const copied = [];
    const originalWx = global.wx;
    t.after(() => { global.wx = originalWx; });
    global.wx = {
        env: { USER_DATA_PATH: 'wxfile://user-data' },
        getStorageSync(key) { return storage.get(key); },
        setStorageSync(key, value) { storage.set(key, value); },
        getFileSystemManager() {
            return {
                copyFile(options) {
                    copied.push([options.srcPath, options.destPath]);
                    options.success();
                },
                stat(options) { options.success({ stats: { size: 4096 } }); },
                unlink() {},
            };
        },
    };
    const filesStore = require('../utils/files/files');

    const record = await filesStore.addSourceFile({
        filePath: 'wxfile://picked-contract.pdf',
        name: '合同.pdf',
        category: 'PDF转Word',
    });

    assert.deepEqual(copied[0], ['wxfile://picked-contract.pdf', record.filePath]);
    assert.match(record.filePath, /^wxfile:\/\/user-data\/qingzhu-source-/);
    assert.equal(record.name, '合同.pdf');
    assert.equal(record.category, 'PDF转Word');
    assert.equal(record.isSource, true);
    assert.equal(record.size, 4096);
});

test('Mine and Settings pages match Qingzhu ID photo login, profile setup sheet and shared backend config', () => {
    const mineMarkup = read('pages/mine/mine.wxml');
    const mineStyles = read('pages/mine/mine.wxss');
    const mineScript = read('pages/mine/mine.js');
    const settingsMarkup = read('pages/settings/settings.wxml');
    const appConfig = require('../utils/core/config');

    assert.match(mineMarkup, /点击登录/);
    assert.doesNotMatch(mineMarkup, /getPhoneNumber|onGetPhoneNumber|短信验证码|onSendSmsCode|onSmsLogin/);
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
    assert.doesNotMatch(mineScript, /青竹用户1000/);
    assert.match(mineScript, /function defaultUserName\(user\)/);
    assert.match(mineScript, /slice\(-4\)/);
    assert.match(read('utils/core/profile.js'), /function openSession\(code\)/);
    assert.doesNotMatch(mineScript, /loginWithPhone|loginWithSmsCode|sendSmsCode|onGetPhoneNumber/);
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
    const optionSchema = read('utils/pdf/pdf-tool-options.js');
    assert.doesNotMatch(markup, /class="tool-intro"/);
    assert.match(markup, /选择多张图片/);
    assert.match(markup, /template is="optionSection"/);
    assert.match(markup, /高级选项/);
    assert.match(script, /pdfTools\.getTool\(options\.mode\)/);
    assert.match(script, /toolOptions\.buildConvertParams/);
    assert.match(script, /pdfClient\.convert/);
    assert.match(script, /pdfClient\.convertMany/);
    assert.match(read('utils/pdf/pdf-input.js'), /fileFilter\.filterPickedFiles/);
    assert.match(optionSchema, /pdfUserPassword/);
    assert.match(optionSchema, /watermarkText/);
    assert.match(optionSchema, /pageRanges/);
    assert.match(optionSchema, /ocrMode/);
    assert.match(optionSchema, /扫描版 OCR 识别/);
    assert.match(optionSchema, /文档打开密码/);
    assert.match(optionSchema, /水印文字/);
    assert.doesNotMatch(markup, /<task-banner/);
    assert.match(script, /sourceSheetVisible: false/);
    assert.match(script, /convertQueue\.enqueue/);
    assert.match(script, /convertQueue\.requestNotifyPermission\(\)/);
    assert.match(script, /notifySubscribed/);
    assert.match(script, /notifySubscribed,/);
    assert.doesNotMatch(script, /notifySubscribed: false/);
    assert.match(script, /async:\s*true/);
    assert.doesNotMatch(script, /PENDING_SUBMIT_DELAY_MS|submitPendingCloudConversion|title: '加载中'/);
    assert.match(markup, /conversion-steps/);
    assert.match(markup, /转换中/);
    assert.doesNotMatch(markup, /系统正在自动更新状态/);
    assert.doesNotMatch(script, /已提交云端转换/);
    const editorScript = read('pages/editor/editor.js');
    assert.match(editorScript, /convertQueue\.requestNotifyPermission\(\)/);
    assert.match(editorScript, /notifySubscribed,/);
    assert.doesNotMatch(editorScript, /notifySubscribed: false/);
});

test('pre-filled PDF tool shows the chosen file and leaves conversion for the user to start', t => {
    const pagePath = require.resolve('../pages/pdf/pdf');
    const originalModule = require.cache[pagePath];
    const original = {
        Page: global.Page,
        wx: global.wx,
        getApp: global.getApp,
    };
    const app = {
        globalData: {
            pendingPdfFile: {
                name: '方案.pdf',
                path: 'wxfile://方案.pdf',
                size: 2048,
            },
        },
    };
    let page;
    t.after(() => {
        global.Page = original.Page;
        global.wx = original.wx;
        global.getApp = original.getApp;
        if (originalModule) require.cache[pagePath] = originalModule;
        else delete require.cache[pagePath];
    });
    global.Page = definition => { page = definition; };
    global.wx = { setNavigationBarTitle() {} };
    global.getApp = () => app;
    delete require.cache[pagePath];
    require(pagePath);
    page.setData = patch => Object.assign(page.data, patch);

    page.onLoad({ mode: 'pdf-ppt', prefilled: '1' });

    assert.equal(page.data.title, 'PDF转PPT');
    assert.equal(page.data.selectedFile.name, '方案.pdf');
    assert.equal(page.data.selectedFile.path, 'wxfile://方案.pdf');
    assert.equal(page.data.awaitingFiles, false);
    assert.ok(app.globalData.pendingPdfFile === null);
});

test('PDF result menu previews converted documents using the WeChat document viewer', async t => {
    const pagePath = require.resolve('../pages/pdf/pdf');
    const originalModule = require.cache[pagePath];
    const orderApi = require('../utils/wallet/order-api');
    const original = {
        Page: global.Page,
        wx: global.wx,
        downloadFile: orderApi.downloadFile,
    };
    const downloads = [];
    const opened = [];
    let page;
    t.after(() => {
        global.Page = original.Page;
        global.wx = original.wx;
        orderApi.downloadFile = original.downloadFile;
        if (originalModule) require.cache[pagePath] = originalModule;
        else delete require.cache[pagePath];
    });
    global.Page = definition => {
        page = { ...definition, data: { busy: false } };
        page.setData = patch => Object.assign(page.data, patch);
    };
    global.wx = {
        showLoading() {},
        hideLoading() {},
        showToast() {},
        openDocument(options) {
            opened.push(options);
            options.complete();
        },
    };
    orderApi.downloadFile = async (url, name) => {
        downloads.push([url, name]);
        return 'wxfile://downloaded.docx';
    };
    delete require.cache[pagePath];
    require(pagePath);

    await page.previewCompletedFile({
        name: '合同.docx',
        extension: 'docx',
        url: 'https://files.example/contract.docx',
    });

    assert.deepEqual(downloads, [['https://files.example/contract.docx', '合同.docx']]);
    assert.equal(opened[0].filePath, 'wxfile://downloaded.docx');
    assert.equal(opened[0].fileType, 'docx');
    assert.equal(opened[0].showMenu, true);
    assert.equal(page.data.busy, false);
});

test('PDF conversion success shows four actions and can continue with the same selection', () => {
    const markup = read('pages/pdf/pdf.wxml');
    const styles = read('pages/pdf/pdf.wxss');
    const icon = read('assets/icons/conversion-complete.svg');
    const actions = ['onPreviewResult', 'onDownloadResult', 'onShareResult', 'onContinueConvert', 'onOpenMoreMenu'];
    for (const action of actions) assert.match(markup, new RegExp('bindtap="' + action + '"'));
    assert.match(markup, /pdf-page-result/);
    assert.match(markup, /转换成功/);
    // 结果页与「转换中」共用一张状态卡，不再拆成两张卡，也不显示「转换结果」标题。
    assert.match(markup, /class="conversion-files"[^>]*>\s*<view class="conversion-file" wx:for="\{\{completedFiles\}\}"/);
    assert.doesNotMatch(markup, /转换结果|result-card|onOpenCompletedMenu/);
    assert.match(markup, /exclude-actions="\{\{resultMenuExcludedActions\}\}"/);
    assert.match(markup, /<text>更多<\/text>/);
    assert.match(markup, /conversion-complete\.svg/);
    assert.match(markup, /class="workspace-card conversion-status-card">\s*<image class="conversion-status-icon" src="\/assets\/icons\/conversion-complete\.svg"/);
    assert.match(markup, /class="workspace-card conversion-status-card">\s*<image class="conversion-status-icon" src="\/assets\/icons\/conversion-progress\.svg"/);
    assert.doesNotMatch(markup, /原始文件|completedSourceFiles/);
    assert.match(icon, /stroke="white" stroke-width="3\.4"/);
    assert.match(icon, /d="m44 43 6 6 11-12"/);
    assert.match(styles, /\.workspace-card\s*\{[^}]*background:\s*#FFFFFF;/s);
    assert.match(styles, /\.conversion-status-card\s*\{[^}]*padding:\s*54rpx 32rpx 36rpx;/s);
    assert.match(styles, /\.conversion-status-icon\s*\{[^}]*width:\s*168rpx;[^}]*height:\s*140rpx;/s);
    assert.match(styles, /\.result-toolbar\s*\{[^}]*position:\s*fixed;/);

    const pagePath = require.resolve('../pages/pdf/pdf');
    const originalModule = require.cache[pagePath];
    const original = { Page: global.Page, wx: global.wx };
    let page;
    global.Page = definition => {
        page = { ...definition, data: {
            busy: false,
            completedFiles: [{ id: 'result-1' }],
            files: [{ id: 'selected-1' }],
        } };
        page.setData = patch => Object.assign(page.data, patch);
    };
    global.wx = { pageScrollTo(options) { assert.equal(options.scrollTop, 0); } };
    delete require.cache[pagePath];
    require(pagePath);
    try {
        page.onContinueConvert();
        assert.deepEqual(page.data.completedFiles, []);
        assert.deepEqual(page.data.files, [{ id: 'selected-1' }]);
    } finally {
        global.Page = original.Page;
        global.wx = original.wx;
        if (originalModule) require.cache[pagePath] = originalModule;
        else delete require.cache[pagePath];
    }
});

test('conversion failure uses the same status card with a matching failure icon', () => {
    const markup = read('pages/pdf/pdf.wxml');
    const styles = read('pages/pdf/pdf.wxss');
    const failed = read('assets/icons/conversion-failed.svg');
    const complete = read('assets/icons/conversion-complete.svg');
    assert.match(markup, /conversion-failed\.svg/);
    assert.match(markup, /wx:elif="\{\{conversionError\}\}"/);
    assert.match(markup, />转换失败</);
    assert.match(markup, /bindtap="onContinueConvert">返回修改/);
    assert.match(markup, /step-failed/);
    assert.match(styles, /\.step-failed \.step-dot\s*\{[^}]*background:\s*#C94F4F;/s);
    assert.match(styles, /\.conversion-failed-description/);
    // 与成功图标同构图：同画布、同纸张/折角/闪光路径、同白色主笔画粗细。
    for (const path of [
        'M33 8h28l17 17v39a8 8 0 0 1-8 8H33a8 8 0 0 1-8-8V16a8 8 0 0 1 8-8Z',
        'M61 9.5V19a6 6 0 0 0 6 6h9.5Z',
        'M85 4q.9 7 8 8-7.1 1-8 8-1-7-8-8 7-1 8-8Z',
        'M8 44q.8 5 6 6-5.2 1-6 6-1-5-6-6 5-1 6-6Z',
    ]) assert.ok(failed.includes(path) && complete.includes(path), path);
    assert.match(failed, /<svg[^>]*viewBox="0 0 96 80"/);
    // 成功/失败主笔画同为收敛后的 3.4，勾与 × 都缩小并落在纸张视觉中心。
    assert.match(failed, /stroke="white" stroke-width="3\.4"/);
    assert.match(complete, /stroke="white" stroke-width="3\.4"/);
    assert.match(complete, /d="m44 43 6 6 11-12"/);
    assert.match(failed, /d="m46\.5 36\.5 11 11m0-11-11 11"/);
    assert.doesNotMatch(complete, /m40 43 8 8 16-17/);
    assert.doesNotMatch(failed, /m42 41 14 14/);
    assert.match(failed, /linearGradient id="paper"/);
    assert.match(failed, /#C94F4F/);
    assert.doesNotMatch(failed, /#45BF8D|#16806B/);
});

test('removing the last picked file keeps the page and warns to keep at least one file', () => {
    const pagePath = require.resolve('../pages/pdf/pdf');
    const originalModule = require.cache[pagePath];
    const original = { wx: global.wx, Page: global.Page };
    let page;
    const backs = [];
    const toasts = [];
    global.wx = {
        navigateBack() { backs.push(true); },
        showToast(options) { toasts.push(options); },
    };
    global.Page = definition => { page = definition; };
    delete require.cache[pagePath];
    require(pagePath);
    try {
        page.data = { files: [{ id: 'a' }, { id: 'b' }], selectedFile: { id: 'a' } };
        page.setData = patch => Object.assign(page.data, patch);
        page.onRemoveFile({ currentTarget: { dataset: { id: 'a' } } });
        assert.equal(backs.length, 0);
        assert.equal(toasts.length, 0);
        assert.deepEqual(page.data.files, [{ id: 'b' }]);
        page.onRemoveFile({ currentTarget: { dataset: { id: 'b' } } });
        assert.equal(backs.length, 0);
        assert.deepEqual(page.data.files, [{ id: 'b' }]);
        page.onClearSelectedFile();
        assert.equal(backs.length, 0);
        assert.deepEqual(page.data.selectedFile, { id: 'a' });
        assert.equal(toasts.length, 2);
        toasts.forEach(toast => {
            assert.equal(toast.title, '至少保留一个文件');
            assert.equal(toast.icon, 'none');
        });
    } finally {
        global.wx = original.wx;
        global.Page = original.Page;
        if (originalModule) require.cache[pagePath] = originalModule;
        else delete require.cache[pagePath];
    }
});

test('ledger filter uses text tabs without any bottom line', () => {
    const styles = read('pages/ledger/ledger.wxss');
    const markup = read('pages/ledger/ledger.wxml');
    // 工具栏固定在滚动区之外，列表内容放在 scroll-view 内滚动。
    assert.match(markup, /<view class="ledger-toolbar">/);
    assert.match(markup, /<scroll-view class="ledger-scroll" scroll-y="\{\{!exporting\}\}" bindscrolltolower="onReachBottom">/);
    assert.match(styles, /\.ledger-page\s*\{[^}]*display:\s*flex;[^}]*flex-direction:\s*column;[^}]*height:\s*100vh;/s);
    assert.match(styles, /\.ledger-scroll\s*\{[^}]*flex:\s*1;[^}]*min-height:\s*0;/s);
    assert.doesNotMatch(markup, /filter-tab-line/);
    assert.doesNotMatch(styles, /\.filter-tab-line\s*\{/);
    assert.doesNotMatch(styles, /\.ledger-toolbar\s*\{[^}]*border-bottom/s);
    assert.match(styles, /\.filter-tab\s*\{[^}]*color:\s*#8A948E;/s);
    assert.match(styles, /\.filter-tab-active\s*\{[^}]*color:\s*#1B2520;/s);
    assert.match(styles, /\.filter-tab-active\s*\{[^}]*font-weight:\s*600;/s);
    assert.match(styles, /\.filter-bar\s*\{[^}]*gap:\s*48rpx;/s);
    assert.match(styles, /\.filter-tab\s*\{[^}]*flex:\s*none;/s);
    assert.doesNotMatch(styles, /\.filter-tab\s*\{[^}]*flex:\s*1;/s);
    assert.doesNotMatch(styles, /\.filter-tab\s*\{[^}]*border-radius:\s*999rpx/s);
    assert.doesNotMatch(styles, /\.filter-tab-active\s*\{[^}]*background:/s);
});

test('home promo banner uses the hand-drawn SVG star coin illustration', () => {
    const markup = read('pages/home/home.wxml');
    const styles = read('pages/home/home.wxss');
    assert.match(markup, /class="hero-illustration" src="\/assets\/images\/hero-star-coin-promo\.svg"/);
    assert.doesNotMatch(markup, /hero-star-coin-promo\.png/);
    assert.ok(fs.existsSync(path.join(root, 'assets/images/hero-star-coin-promo.svg')));
    assert.ok(!fs.existsSync(path.join(root, 'assets/images/hero-star-coin-promo.png')));
    const svg = read('assets/images/hero-star-coin-promo.svg');
    assert.match(svg, /<svg[^>]*viewBox="0 0 240 200"/);
    assert.match(svg, /linearGradient id="cardFrame"/);
    // banner 底部铺波浪背景图，内容在背景之上
    assert.match(markup, /<view class="hero-band">\s*<image class="hero-waves-bg" src="\/assets\/images\/hero-waves-bg\.png"/);
    assert.ok(fs.existsSync(path.join(root, 'assets/images/hero-waves-bg.png')));
    assert.match(styles, /\.hero-band\s*\{[^}]*position:\s*relative;[^}]*overflow:\s*hidden;/s);
    assert.match(styles, /\.hero-waves-bg\s*\{[^}]*position:\s*absolute;[^}]*bottom:\s*0;[^}]*z-index:\s*0;[^}]*width:\s*100%;/s);
    assert.match(styles, /\.custom-nav,\s*\.hero-slide\s*\{[^}]*position:\s*relative;[^}]*z-index:\s*1;/s);
});

test('exported statement prints the official order number under each ledger row', () => {
    const ledger = read('pages/ledger/ledger.js');
    const markup = read('pages/ledger/ledger.wxml');
    const rechargeMarkup = read('pages/recharge/recharge.wxml');
    const rechargeScript = read('pages/recharge/recharge.js');
    assert.match(ledger, /orderNo: wallet\.officialOrderNo\(item, item\.wxOrderId \|\| item\.rechargeOrderId \|\| ''\)/);
    assert.match(ledger, /'单号：' \+ truncateText\(ctx, row\.orderNo, 1000\)/);
    assert.match(ledger, /const rowH = 76;/);
    assert.match(ledger, /const firstCap = 16;/);
    assert.match(ledger, /EXPORT_ROWS_PER_PAGE = 18/);
    assert.match(markup, /data-order-id="\{\{item\.orderNo\}\}"/);
    assert.match(rechargeMarkup, /data-order-id="\{\{item\.orderNo\}\}"/);
    assert.match(rechargeScript, /orderNo: wallet\.officialOrderNo/);
});

test('PDF result download stores a local record and updates the result item', async t => {
    const pagePath = require.resolve('../pages/pdf/pdf');
    const originalModule = require.cache[pagePath];
    const orderApi = require('../utils/wallet/order-api');
    const filesStore = require('../utils/files/files');
    const original = {
        Page: global.Page,
        wx: global.wx,
        downloadFile: orderApi.downloadFile,
        readFiles: filesStore.readFiles,
        addFile: filesStore.addFile,
    };
    let page;
    let saved;
    t.after(() => {
        global.Page = original.Page;
        global.wx = original.wx;
        orderApi.downloadFile = original.downloadFile;
        filesStore.readFiles = original.readFiles;
        filesStore.addFile = original.addFile;
        if (originalModule) require.cache[pagePath] = originalModule;
        else delete require.cache[pagePath];
    });
    global.Page = definition => {
        page = { ...definition, data: {
            busy: false,
            title: 'PDF转Word',
            outputFormat: 'docx',
            completedFiles: [{
                id: 'output-1',
                name: 'result.docx',
                extension: 'docx',
                url: 'https://files.example/result.docx',
            }],
        } };
        page.setData = patch => Object.assign(page.data, patch);
    };
    global.wx = { showLoading() {}, hideLoading() {}, showToast() {} };
    orderApi.downloadFile = async () => 'wxfile://result.docx';
    filesStore.readFiles = () => [];
    filesStore.addFile = async input => {
        saved = input;
        return { id: 'local-result-1' };
    };
    delete require.cache[pagePath];
    require(pagePath);

    await page.onDownloadResult();

    assert.deepEqual(saved, {
        name: 'result.docx',
        type: 'docx',
        category: 'PDF转Word',
        filePath: 'wxfile://result.docx',
    });
    assert.equal(page.data.completedFiles[0].localFileId, 'local-result-1');
    assert.equal(page.data.busy, false);
});

test('insufficient coins keep conversion settings visible before and during the balance prompt', async t => {
    const auth = require('../utils/core/auth');
    const queue = require('../utils/files/convert-queue');
    const pdfClient = require('../utils/pdf/pdf-client');
    const pagePath = require.resolve('../pages/pdf/pdf');
    const originalModule = require.cache[pagePath];
    const original = { Page: global.Page, wx: global.wx, getApp: global.getApp };
    let page;
    let balance = 0;
    const prompts = [];
    const steps = [];
    const scrolls = [];
    queue.resetForTest();
    t.after(() => {
        Object.assign(global, original);
        queue.resetForTest();
        if (originalModule) require.cache[pagePath] = originalModule;
        else delete require.cache[pagePath];
    });
    global.getApp = () => null;
    global.Page = definition => {
        page = definition;
        page.setData = (patch, callback) => {
            Object.assign(page.data, patch);
            steps.push(page.data.conversionStep);
            if (callback) callback();
        };
    };
    global.wx = {
        setNavigationBarTitle() {},
        pageScrollTo(options) { scrolls.push(options); },
        request(options) {
            options.success({ statusCode: 200, data: { ok: true, quote: { coins: 2, balance } } });
        },
        showModal(options) {
            prompts.push([options.title, page.data.conversionStep]);
            options.success({ confirm: false });
        },
    };
    t.mock.method(auth, 'requireLogin', async () => true);
    t.mock.method(auth, 'getAuthToken', () => 'test');
    t.mock.method(pdfClient, 'convert', async () => {
        throw Object.assign(new Error('余额不足'), { code: 'INSUFFICIENT_STAR_COINS', requiredCoins: 2, balance: 0 });
    });
    delete require.cache[pagePath];
    require(pagePath);
    page.onLoad({ mode: 'pdf-word' });
    page.acceptFiles([{ id: 'input', name: '合同.pdf', path: 'contract.pdf' }]);
    await page.onRun();
    assert.deepEqual(prompts, [['星币余额不足', 0]]);
    assert.ok(steps.every(step => step === 0));
    assert.equal(queue.getTasks().length, 0);
    assert.equal(scrolls.length, 0);
    assert.equal(page.data.busy, false);
    balance = 2;
    await page.onRun();
    assert.deepEqual(prompts, [['星币余额不足', 0], ['星币余额不足', 0]]);
    assert.equal(page.data.selectedFile.name, '合同.pdf');
    assert.equal(page.data.busy, false);
});

test('PDF tool submits once immediately and shows cloud progress and results in place', async t => {
    const auth = require('../utils/core/auth');
    const wallet = require('../utils/wallet/wallet');
    const pdfClient = require('../utils/pdf/pdf-client');
    const orderApi = require('../utils/wallet/order-api');
    const queue = require('../utils/files/convert-queue');
    const pagePath = require.resolve('../pages/pdf/pdf');
    const originalModule = require.cache[pagePath];
    const original = { wx: global.wx, Page: global.Page };
    let page;
    let loadingShown = 0;
    let accept;
    let finish;
    const requests = [];
    const failures = [];
    queue.resetForTest();
    t.after(() => {
        global.wx = original.wx;
        global.Page = original.Page;
        queue.resetForTest();
        if (originalModule) require.cache[pagePath] = originalModule;
        else delete require.cache[pagePath];
    });
    global.wx = {
        setNavigationBarTitle() {},
        showLoading() { loadingShown += 1; },
        showToast() {},
        showModal(options) { failures.push(options.content); },
    };
    global.Page = definition => {
        page = definition;
        page.setData = patch => Object.assign(page.data, patch);
    };
    t.mock.method(auth, 'requireLogin', async () => true);
    t.mock.method(wallet, 'ensureSufficientCoins', async () => ({ ok: true }));
    t.mock.method(pdfClient, 'convert', (file, options) => {
        requests.push({ file, options });
        return new Promise(resolve => { accept = resolve; });
    });
    t.mock.method(orderApi, 'listOrders', () => new Promise(resolve => { finish = resolve; }));
    delete require.cache[pagePath];
    require(pagePath);
    page.onLoad({ mode: 'pdf-word' });
    page.acceptFiles([{ id: 'file-1', name: '合同.pdf', path: 'contract.pdf', existingFile: true }]);

    const run = page.onRun();
    await page.onRun();
    await new Promise(setImmediate);
    assert.equal(requests.length, 1);
    assert.equal(requests[0].options.async, true);
    assert.equal(page.data.conversionStep, 1);
    assert.equal(page.data.busy, true);
    accept({ accepted: true, taskId: 'remote-1' });
    await new Promise(setImmediate);
    assert.equal(page.data.conversionStep, 2);
    assert.equal(page.data.completedFiles.length, 0);
    finish({
        orders: [{
            id: 'order-1',
            title: requests[0].options.title,
            category: requests[0].options.category,
            createdAt: Date.now(),
            files: [{ id: 'cloud-output-1', filename: '合同.docx', size: 2048 }],
        }],
        runningTasks: [],
    });
    await run;
    assert.equal(page.data.busy, false);
    assert.equal(page.data.conversionStep, 0);
    assert.equal(page.data.completedFiles[0].name, '合同.docx');
    assert.equal(page.data.completedFiles[0].fileId, 'cloud-output-1');

    page.onContinueConvert();
    pdfClient.convert.mock.mockImplementationOnce(async () => { throw new Error('提交失败'); });
    await page.onRun();
    assert.deepEqual(failures, ['提交失败']);
    assert.equal(page.data.conversionError, '提交失败');
    page.onContinueConvert();
    assert.equal(page.data.conversionError, '');
    assert.equal(page.data.busy, false);
    assert.equal(page.data.conversionStep, 0);
    assert.equal(page.data.selectedFile.name, '合同.pdf');

    const retry = page.onRun();
    await new Promise(setImmediate);
    page.onUnload();
    let updatesAfterUnload = 0;
    page.setData = () => { updatesAfterUnload += 1; };
    accept({ accepted: true, taskId: 'remote-2' });
    await new Promise(setImmediate);
    finish({ orders: [{ ...requests[1].options, createdAt: Date.now(), files: [{ filename: '合同.docx' }] }] });
    await retry;
    assert.equal(updatesAfterUnload, 0);
    assert.equal(requests.length, 2);
    assert.equal(loadingShown, 0);
});

test('background conversion completion shows a message without navigating away', async (t) => {
    const convertQueue = require('../utils/files/convert-queue');
    const filesStore = require('../utils/files/files');
    const originalWx = global.wx;
    const originalAddFile = filesStore.addFile;
    t.after(() => {
        global.wx = originalWx;
        filesStore.addFile = originalAddFile;
        convertQueue.resetForTest();
    });
    convertQueue.resetForTest();

    const switchedTabs = [];
    const toasts = [];
    const savedFiles = [];
    filesStore.addFile = async (entry) => {
        savedFiles.push(entry);
        return entry;
    };
    global.wx = {
        showToast(options) { toasts.push(options); },
        switchTab(options) {
            switchedTabs.push(options.url);
            options.success();
        },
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
    assert.equal(convertQueue.getTask(task.id).status, 'done');
    assert.deepEqual(switchedTabs, []);
    assert.equal(toasts[0].title, '转换成功');
    assert.equal(toasts[0].icon, 'success');
    assert.equal(convertQueue.getBannerState().visible, false);
});

test('accepted cloud conversions wait for the saved order without changing tabs', async t => {
    const convertQueue = require('../utils/files/convert-queue');
    const filesStore = require('../utils/files/files');
    const orderApi = require('../utils/wallet/order-api');
    const original = {
        wx: global.wx,
        getCurrentPages: global.getCurrentPages,
        addFile: filesStore.addFile,
        listOrders: orderApi.listOrders,
    };
    const switchedTabs = [];
    t.after(() => {
        global.wx = original.wx;
        global.getCurrentPages = original.getCurrentPages;
        filesStore.addFile = original.addFile;
        orderApi.listOrders = original.listOrders;
        convertQueue.resetForTest();
    });
    convertQueue.resetForTest();
    filesStore.addFile = async entry => entry;
    global.getCurrentPages = () => [{ route: 'pages/home/home' }];
    global.wx = {
        showToast() {},
        switchTab(options) { switchedTabs.push(options.url); options.success(); },
    };
    orderApi.listOrders = async () => ({
        runningTasks: [],
        orders: [{
            id: 'order-1',
            title: 'PDF转Word · 合同.pdf',
            category: 'PDF转Word',
            createdAt: Date.now(),
            files: [{
                filename: '合同.docx',
                size: 2048,
                url: 'https://files.example/contract.docx',
            }],
        }],
    });

    const { task, promise } = convertQueue.enqueue({
        mode: 'pdf-word',
        title: 'PDF转Word · 合同.pdf',
        category: 'PDF转Word',
        sourceName: '合同.pdf',
        outputFormat: 'docx',
        runner: async () => ({ accepted: true, taskId: 'remote-task-1' }),
    });
    const completed = await promise;

    assert.equal(completed.status, 'done');
    assert.equal(completed.files[0].name, '合同.docx');
    assert.equal(completed.files[0].url, 'https://files.example/contract.docx');
    assert.deepEqual(switchedTabs, []);
});

test('failed background conversions reopen the same tool with the previous source and options', async t => {
    const convertQueue = require('../utils/files/convert-queue');
    const filesStore = require('../utils/files/files');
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
    filesStore.addFile = async entry => entry;
    const modals = [];
    const navigated = [];
    global.getCurrentPages = () => [{ route: 'pages/home/home' }];
    global.wx = {
        showModal(options) { modals.push(options); },
        navigateTo(options) { navigated.push(options.url); },
        showToast() {},
    };

    const retryState = {
        mode: 'pdf-word',
        selectedFile: { name: '合同.pdf', path: 'wxfile://contract.pdf' },
        files: [],
        optionValues: { wordLayout: 'flow' },
    };
    const { task, promise } = convertQueue.enqueue({
        mode: retryState.mode,
        category: 'PDF转Word',
        sourceName: '合同.pdf',
        retryState,
        runner: async () => { throw new Error('转换失败'); },
    });
    await promise;

    assert.equal(task.status, 'running');
    assert.equal(convertQueue.getTask(task.id).status, 'error');
    assert.equal(modals[0].title, '转换失败');
    modals[0].success({ confirm: true });
    assert.deepEqual(navigated, [
        '/pages/pdf/pdf?mode=pdf-word&retryTaskId=' + encodeURIComponent(task.id),
    ]);
});

test('file filter strictly rejects mismatched extensions and oversized files', () => {
    const fileFilter = require('../utils/files/file-filter');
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
    const toolOptions = require('../utils/pdf/pdf-tool-options');
    const registry = require('../utils/pdf/pdf-tool-registry');
    const { normalizeDuhuiOptions } = require('../server/duhui-convert');

    assert.equal(registry.getTool('pdf-long-image').icon, registry.getTool('pdf-image').icon);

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
    const wallet = require('../utils/wallet/wallet');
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

test('editor text colors support custom hex input and page eyedropper sampling', () => {
    const editorJs = read('pages/editor/editor.js');
    const editorWxml = read('pages/editor/editor.wxml');
    const editorWxss = read('pages/editor/editor.wxss');
    const scanPages = read('utils/files/scan-pages.js');

    assert.match(editorJs, /function normalizeHexColor\(value\)/);
    assert.match(editorJs, /editable:\s*true/);
    assert.match(editorJs, /placeholderText:\s*'输入 #RRGGBB 或 #RGB'/);
    assert.match(editorJs, /sampleSheetColor\(/);
    assert.match(editorJs, /eyedropperTarget/);
    assert.match(editorWxml, /bindtap="onOpenCustomTextColor"/);
    assert.match(editorWxml, /bindtap="onStartEyedropper"/);
    assert.match(editorWxml, /catchtap="onEyedropperTap"/);
    assert.match(editorWxml, /点击预览页任意位置吸取颜色/);
    assert.match(editorWxml, /bindtap="onTextColorTap"[\s\S]*?src="\/assets\/icons\/editor-color\.svg"/);
    assert.match(editorWxml, /bindtap="onTextBackgroundTap"[\s\S]*?src="\/assets\/icons\/editor-color-grid\.svg"/);
    assert.match(editorWxml, /class="dock-tool-icon dock-tool-icon-delete"/);
    assert.match(editorWxss, /\.eyedropper-layer\s*\{/);
    assert.match(editorWxss, /\.eyedropper-hint\s*\{/);
    assert.match(editorWxss, /\.dock-tool-icon-background\s*\{\s*width:\s*40rpx;\s*height:\s*40rpx;/);
    assert.match(editorWxss, /\.dock-tool-icon-delete\s*\{\s*width:\s*36rpx;\s*height:\s*36rpx;/);
    assert.match(scanPages, /drawStampOverlay\(canvas, stamp, width, height\)/);
    assert.match(scanPages, /drawTextOverlay\(canvas, textItem, width, height\)/);
    assert.ok(fs.existsSync(path.join(root, 'assets/icons/editor-pipette.svg')));
    assert.ok(fs.existsSync(path.join(root, 'assets/icons/editor-color-grid.svg')));
});

test('editor delete controls remove the selected text object', (t) => {
    const moduleId = require.resolve('../pages/editor/editor');
    const cachedEditor = require.cache[moduleId];
    const originalPage = global.Page;
    let editor;
    t.after(() => {
        global.Page = originalPage;
        if (cachedEditor) require.cache[moduleId] = cachedEditor;
        else delete require.cache[moduleId];
    });
    global.Page = (definition) => { editor = definition; };
    delete require.cache[moduleId];
    require(moduleId);
    editor.data = {
        placedTexts: [{ uid: 'text-1' }, { uid: 'text-2' }],
        placedTextsBySheet: [],
        sheets: [],
        selectedTextUid: 'text-1',
    };
    editor.setData = (patch) => Object.assign(editor.data, patch);
    editor.computePlacedTextsBySheet = (sheets, placedTexts) => placedTexts;
    editor.onDeleteObject({ currentTarget: { dataset: { kind: 'text', uid: 'text-1' } } });
    assert.deepEqual(editor.data.placedTexts, [{ uid: 'text-2' }]);
    assert.deepEqual(editor.data.placedTextsBySheet, [{ uid: 'text-2' }]);
    editor.setData({ selectedTextUid: 'text-2' });
    editor.onDeleteSelectedText();
    assert.deepEqual(editor.data.placedTexts, []);
    assert.deepEqual(editor.data.placedTextsBySheet, []);
    assert.equal(editor.data.selectedTextUid, '');
});

test('editor AI auto dewarp asks for star coin confirmation before running', async (t) => {
    const auth = require('../utils/core/auth');
    const wallet = require('../utils/wallet/wallet');
    const pdfClient = require('../utils/pdf/pdf-client');
    const original = {
        wx: global.wx,
        requireLogin: auth.requireLogin,
        ensureSufficientCoins: wallet.ensureSufficientCoins,
        dewarpImage: pdfClient.dewarpImage,
    };
    const modals = [];
    let confirmResult = false;
    let coinChecks = 0;
    let dewarpCalls = 0;
    t.after(() => {
        global.wx = original.wx;
        auth.requireLogin = original.requireLogin;
        wallet.ensureSufficientCoins = original.ensureSufficientCoins;
        pdfClient.dewarpImage = original.dewarpImage;
    });
    global.wx = {
        showModal(options) {
            modals.push(options);
            options.success({ confirm: confirmResult });
        },
        showToast() {},
    };
    auth.requireLogin = async () => ({});
    wallet.ensureSufficientCoins = async () => { coinChecks += 1; return { ok: true, coins: 2 }; };
    pdfClient.dewarpImage = async () => {
        dewarpCalls += 1;
        return { path: 'dewarped.jpg', width: 100, height: 200 };
    };

    const moduleId = require.resolve('../pages/editor/editor');
    const cachedEditor = require.cache[moduleId];
    const originalPage = global.Page;
    let editor;
    t.after(() => {
        global.Page = originalPage;
        if (cachedEditor) require.cache[moduleId] = cachedEditor;
        else delete require.cache[moduleId];
    });
    global.Page = (definition) => { editor = definition; };
    delete require.cache[moduleId];
    require(moduleId);
    editor.data = {
        processing: false,
        currentPage: { sourcePath: 'a.jpg' },
        photoReady: true,
        currentIndex: 0,
        pages: [{ sourcePath: 'a.jpg' }],
        editImages: [],
        editIndex: 0,
        draftFilter: '原图',
    };
    editor.setData = (patch) => Object.assign(editor.data, patch);
    editor.startProcessing = () => {};
    editor.stopProcessing = () => {};
    editor.syncPages = () => {};
    editor.onExitEditMode = () => {};

    await editor.onAiAutoDewarp();
    assert.equal(modals.length, 1);
    assert.match(modals[0].content, /2 星币/);
    assert.equal(modals[0].confirmText, '确认使用');
    assert.equal(coinChecks, 0);
    assert.equal(dewarpCalls, 0);

    confirmResult = true;
    await editor.onAiAutoDewarp();
    assert.equal(modals.length, 2);
    assert.equal(coinChecks, 1);
    assert.equal(dewarpCalls, 1);
});

test('payment failures preserve login and returning users skip profile setup', async () => {
    let code = 'WECHAT_LOGIN_FAILED';
    let signedOut = 0, redirects = 0, completed = 0;
    const mocks = {
        auth: {
            isSignedIn: () => true, getCachedUser: () => null,
            signOut: () => signedOut++,
            loginWithWechat: async () => ({ data: { user: { id: '1001' } }, isNewUser: false }),
        },
        wallet: { recharge: async () => { throw Object.assign(new Error(code), { statusCode: 401, code }); } },
        'login-flow': {
            redirectToLogin: () => redirects++, shouldOpenLoginSheet: () => true,
            completeLogin: () => completed++,
        },
    };
    function loadPage(name) {
        let page;
        require('node:vm').runInNewContext(require('node:fs').readFileSync(path.join(root, 'pages', name, name + '.js'), 'utf8'), {
            Page(def) { page = def; },
            require(id) { return mocks[path.basename(id)] || {}; },
            wx: { showToast() {}, showLoading() {}, hideLoading() {} },
        });
        page.setData = patch => Object.assign(page.data, patch);
        page.data.loading = false;
        return page;
    }
    const recharge = loadPage('recharge');
    await recharge.onRecharge();
    code = 'WECHAT_IDENTITY_MISMATCH';
    await recharge.onRecharge();
    assert.deepEqual([signedOut, redirects], [0, 0]);
    code = 'PROFILE_LOGIN_EXPIRED';
    await recharge.onRecharge();
    assert.deepEqual([signedOut, redirects], [1, 1]);
    const mine = loadPage('mine');
    await mine.onLogin();
    assert.equal(mine.data.profileSetupVisible, false);
    assert.equal(mine.data.authState, 'signed-in');
    assert.equal(completed, 1);
});

test('local picker isolates accounts, ignores unowned records and refreshes missing files', async t => {
    const originalWx = global.wx;
    t.after(() => { global.wx = originalWx; });
    const storage = new Map([['qingzhu_scan_files_v1', [{ name: 'legacy.pdf' }]]]);
    const login = userId => storage.set('qingzhu_pdf_wechat_login_v3', { loggedIn: !!userId, profile: { userId } });
    let available = true;
    global.wx = {
        getStorageSync: key => storage.get(key),
        setStorageSync: (key, value) => storage.set(key, value),
        getFileSystemManager: () => ({
            stat: opts => opts.success({ stats: { size: 1024 } }),
            access: opts => available ? opts.success() : opts.fail(),
        }),
    };
    const store = require('../utils/files/files');
    const file = { name: 'a.pdf', filePath: 'wxfile://a.pdf' };
    login('1001');
    assert.deepEqual(store.readFiles(), []);
    const api = require('../utils/wallet/order-api');
    let orders = [];
    t.mock.method(api, 'listOrders', async () => ({ orders }));
    await store.addFile(file);
    const a = await store.addFile({ ...file, isSource: true });
    let sheet;
    require('node:vm').runInNewContext(read('components/source-sheet/index.js'), {
        require: id => require({
            files: '../utils/files/files',
            'file-list': '../utils/files/file-list',
            'order-api': '../utils/wallet/order-api',
        }[path.basename(id)]),
        wx: global.wx,
        Component(def) {
            sheet = { ...def.methods, data: { ...def.data, extensions: ['pdf'] },
                setData(patch) { Object.assign(this.data, patch); },
                triggerEvent() { assert.fail('stale selection'); },
            };
        },
    });
    const loading = sheet.openLocalList();
    assert.equal(sheet.data.localLoading, true);
    await loading;
    assert.equal(sheet.data.localFiles[0].id, a.id);
    const pending = store.addFile(file);
    login('1002');
    await assert.rejects(pending);
    await sheet.onSelectLocalFile({ currentTarget: { dataset: { id: a.id } } });
    assert.equal(sheet.data.localFiles.length, 0);
    store.clearFiles();
    login('1001');
    assert.equal(store.readFiles()[0].id, a.id);
    available = false;
    const refresh = sheet.onLocalRefresh();
    assert.equal(sheet.data.refreshing, true);
    await refresh;
    assert.equal(sheet.data.refreshing, false);
    assert.equal(sheet.data.localFiles.length, 0);
    available = true;
    await sheet.onLocalRefresh();
    assert.equal(sheet.data.localFiles.length, 1);
    orders = [{ files: [
        { id: 'cloud', filename: 'report.pdf', url: 'https://example.org/report.pdf' },
        { id: 'other', filename: 'notes.docx' },
    ] }];
    await sheet.onLocalRefresh();
    assert.deepEqual(Array.from(sheet.data.localFiles, f => f.id), ['cloud', a.id]);
    t.mock.method(api, 'downloadFile', async url => {
        assert.equal(url, orders[0].files[0].url);
        return 'wxfile://report.pdf';
    });
    global.wx.showLoading = global.wx.hideLoading = () => {};
    let picked;
    sheet.triggerEvent = (name, data) => { picked = data.file; };
    await sheet.onSelectLocalFile({ currentTarget: { dataset: { id: 'cloud' } } });
    assert.equal(picked.path, 'wxfile://report.pdf');
    assert.equal(picked.fileId, 'cloud');
    assert.equal(picked.existingFile, true);
    login('');
    assert.deepEqual(store.readFiles(), []);
    await assert.rejects(store.addFile(file));
});

test('ledger types distinguish recharge, refund, bonus and spend, and drop the bracketed footer note', () => {
    const ledger = read('pages/ledger/ledger.js');
    const ledgerMarkup = read('pages/ledger/ledger.wxml');
    const ledgerStyles = read('pages/ledger/ledger.wxss');
    const rechargeMarkup = read('pages/recharge/recharge.wxml');
    const rechargeScript = read('pages/recharge/recharge.js');
    assert.match(ledger, /const FILTER_TABS = \[\s*\{ key: 'all', label: '全部' \},\s*\{ key: 'recharge', label: '充值' \},\s*\{ key: 'refund', label: '退款' \},\s*\{ key: 'bonus', label: '赠送' \},\s*\{ key: 'spend', label: '使用' \},/s);
    assert.match(ledger, /recharge: \{ label: '充值'/);
    assert.match(ledger, /refund: \{ label: '退款'/);
    assert.match(ledger, /bonus: \{ label: '赠送'/);
    assert.match(ledger, /spend: \{ label: '使用'/);
    assert.match(ledger, /const isGift = type === 'bonus';/);
    assert.match(ledger, /typeLabel: meta\.label/);
    assert.match(ledger, /ctx\.fillStyle = row\.typeColor \|\| '#5F7167';[\s\S]*ctx\.fillText\(row\.typeLabel \|\| '充值'/);
    assert.match(ledgerMarkup, /class="ledger-type-tag ledger-type-\{\{item\.type\}\}">\{\{item\.typeLabel\}\}<\/text>/);
    assert.match(ledgerStyles, /\.ledger-type-recharge\s*\{/);
    assert.match(ledgerStyles, /\.ledger-type-refund\s*\{/);
    assert.match(ledgerStyles, /\.ledger-type-bonus\s*\{/);
    assert.match(ledgerStyles, /\.ledger-type-spend\s*\{/);
    assert.match(rechargeMarkup, /class="ledger-type-tag ledger-type-\{\{item\.type\}\}">\{\{item\.typeLabel\}\}<\/text>/);
    assert.match(rechargeScript, /const typeLabel = \{ recharge: '充值', refund: '退款', bonus: '赠送', spend: '使用' \}\[type\]/);
    assert.match(ledgerMarkup, /已显示全部 \{\{total\}\} 条记录<\/text>/);
    assert.doesNotMatch(ledgerMarkup, /不含其他小程序赠送/);
    assert.doesNotMatch(ledgerMarkup, /ledger-gift-tag/);
});

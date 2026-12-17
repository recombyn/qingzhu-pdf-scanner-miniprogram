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
    assert.equal(app.window.navigationBarBackgroundColor, '#49A373');
    assert.equal(app.tabBar.selectedColor, '#49A373');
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

test('home follows the 2-column card layout with safety notice, scanning, usage tips and Tools tab link', () => {
    const markup = read('pages/home/home.wxml');
    const styles = read('pages/home/home.wxss');
    const script = read('pages/home/home.js');
    const toolRegistry = require('../utils/pdf-tool-registry');

    assert.match(markup, /禁止提交涉及国家秘密\/违反法律法规内容/);
    assert.match(markup, /常用功能/);
    assert.match(markup, /onViewAllTools/);
    assert.match(markup, /class="feature-grid"/);
    assert.match(markup, /class="feature-card"/);
    assert.match(markup, /使用提示/);
    assert.match(styles, /background:\s*linear-gradient\(180deg, #DFF3E8 0%, #ECF7F1 330rpx, #E7F3EC 100%\);/);
    assert.match(script, /\/pages\/tools\/tools/);
    assert.match(script, /\/pages\/capture\/capture/);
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

test('capture supports continuous camera pages and album imports', () => {
    const markup = read('pages/capture/capture.wxml');
    const script = read('pages/capture/capture.js');
    assert.match(markup, /<camera\b/);
    assert.match(markup, /将纸张四角放入取景框内/);
    assert.match(script, /createCameraContext\(\)/);
    assert.match(script, /takePhoto\(\{/);
    assert.match(script, /sourceType:\s*\['album'\]/);
    assert.match(script, /MAX_SCAN_PAGES/);
    assert.match(script, /pendingPages/);
});

test('editor provides Document Preview, Dark 8-handle Crop Editor, 5 filters and cloud Duhui PDF export', () => {
    const markup = read('pages/editor/editor.wxml');
    const script = read('pages/editor/editor.js');
    const styles = read('pages/editor/editor.wxss');
    ['原图', '增强并锐化', '黑白', '增亮', '灰度'].forEach(function (label) {
        assert.match(script, new RegExp(label));
    });
    assert.match(markup, /普通预览/);
    assert.match(markup, /编辑图片/);
    assert.match(markup, /onEnterEditMode/);
    assert.match(markup, /onCropTouchStart/);
    assert.match(markup, /onCropTouchMove/);
    assert.match(markup, /选择全部/);
    assert.match(markup, /左转90°/);
    assert.match(markup, /右转90°/);
    assert.match(markup, /onSaveEditPage/);
    assert.match(markup, /processing-mask/);
    assert.match(markup, /onCancelProcessing/);
    assert.match(styles, /\.crop-handle/);
    assert.match(styles, /\.crop-pill/);
    assert.match(script, /requestReward\('pdf-export'\)/);
    assert.match(script, /scanPages\.processPages/);
    assert.match(script, /pdfClient\.convertMany/);
    assert.match(script, /filesStore\.addFile/);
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
    assert.match(markup, /保留至 \{\{item\.expiresText\}\}/);
    assert.match(markup, /bindtap="onPreview"/);
    assert.match(markup, /bindtap="onExtract"/);
    assert.match(styles, /\.state-illustration\s*\{[^}]*width:\s*360rpx;[^}]*height:\s*220rpx;/);
    assert.match(styles, /\.files-page\s*\{[^}]*background:\s*linear-gradient\(180deg, #DFF3E8 0%, #ECF7F1 330rpx, #E7F3EC 100%\);/);
    assert.match(script, /orderApi\.listOrders/);
    assert.match(script, /orderApi\.downloadFile/);
    assert.match(script, /auth\.isSignedIn/);
    assert.match(script, /wx\.openDocument/);
    assert.match(script, /wx\.shareFileMessage/);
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
    assert.match(mineStyles, /linear-gradient\(125deg, #3D8C64, #56AF7E\)/);
    assert.match(mineScript, /auth\.loginWithWechat/);
    assert.match(mineScript, /auth\.updateProfile/);
    assert.match(settingsMarkup, /退出登录/);
    assert.equal(appConfig.WECHAT_APPID, 'wx2dfc7670fdf010aa');
    assert.equal(appConfig.CLOUD_RUN_ENV_ID, 'prod-d5gt8fgyk2960411a');
    assert.equal(appConfig.CLOUD_RUN_SERVICE_NAME, 'express-h18w');
    assert.equal(appConfig.PDF_API_BASE, 'https://recombyn.com');
});

test('PDF tools page routes all conversion and PDF operations exclusively through Duhui 23731', () => {
    const markup = read('pages/pdf/pdf.wxml');
    const script = read('pages/pdf/pdf.js');
    assert.match(script, /pdfTools\.getTool\(options\.mode\)/);
    assert.match(script, /pdfClient\.convert/);
    assert.match(script, /pdfClient\.convertMany/);
    assert.match(script, /fileFilter\.filterPickedFiles/);
    assert.match(script, /pdfUserPassword/);
    assert.match(script, /watermarkText/);
    assert.match(script, /pageRanges/);
    assert.match(markup, /扫描版 OCR 识别/);
    assert.match(markup, /文档打开密码/);
    assert.match(markup, /水印文字/);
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

const ad = require('../../utils/ad');
const auth = require('../../utils/auth');
const config = require('../../utils/config');
const filesStore = require('../../utils/files');
const fileFilter = require('../../utils/file-filter');
const scanPages = require('../../utils/scan-pages');
const pdfClient = require('../../utils/pdf-client');

const FILTERS = [
    { key: 'original', label: '原图', style: 'none' },
    { key: 'enhance', label: '增强并锐化', style: 'brightness(1.06) contrast(1.22) saturate(1.08)' },
    { key: 'bw', label: '黑白', style: 'grayscale(1) contrast(1.75) brightness(1.08)' },
    { key: 'brighten', label: '增亮', style: 'brightness(1.18) contrast(1.05)' },
    { key: 'gray', label: '灰度', style: 'grayscale(1) contrast(1.08)' },
];

const DEFAULT_CROP = { top: 0, right: 0, bottom: 0, left: 0 };

Page({
    data: {
        statusBarHeight: 20,
        navBarHeight: 44,
        docTitle: createDefaultTitle(),
        previewMode: 'single',
        editMode: true,
        pages: [],
        currentIndex: 0,
        currentPage: null,
        filters: FILTERS,
        draftFilter: 'enhance',
        draftFilterStyle: FILTERS[1].style,
        draftRotation: 0,
        draftCrop: Object.assign({}, DEFAULT_CROP),
        addSheetVisible: false,
        processing: false,
        processingPercent: 0,
        processingText: '图片正在处理...',
        rewardMode: !config.FREE_ACCESS_MODE,
    },

    onLoad() {
        this.updateNavMetrics();
        const paths = (getApp().globalData.pendingPages || []).slice();
        if (!paths.length) {
            wx.showToast({ title: '没有可整理的页面', icon: 'none' });
            setTimeout(function () { wx.navigateBack(); }, 350);
            return;
        }
        const pages = paths.map(function (path, index) {
            return {
                id: 'page-' + Date.now() + '-' + index,
                sourcePath: path,
                displayPath: path,
                processedPath: '',
                filter: 'enhance',
                rotation: 0,
                crop: Object.assign({}, DEFAULT_CROP),
            };
        });
        this.syncPages(pages, 0);
        this.setData({
            editMode: true,
            draftFilter: 'enhance',
            draftFilterStyle: FILTERS[1].style,
            draftRotation: 0,
            draftCrop: Object.assign({}, DEFAULT_CROP),
        });
        this.syncStatusBarColor(true);
    },

    onReady() {
        if (this.data.editMode) {
            this.measureCropStage();
        }
    },

    syncStatusBarColor(isDark) {
        if (typeof wx.setNavigationBarColor !== 'function') return;
        wx.setNavigationBarColor({
            frontColor: isDark ? '#ffffff' : '#000000',
            backgroundColor: isDark ? '#0D1114' : '#FFFFFF',
            fail() {},
        });
    },

    updateNavMetrics() {
        try {
            const windowInfo = typeof wx.getWindowInfo === 'function'
                ? wx.getWindowInfo()
                : wx.getSystemInfoSync();
            const menu = typeof wx.getMenuButtonBoundingClientRect === 'function'
                ? wx.getMenuButtonBoundingClientRect()
                : null;
            const statusBarHeight = windowInfo.statusBarHeight || 20;
            const navBarHeight = menu && menu.height
                ? (menu.top - statusBarHeight) * 2 + menu.height
                : 44;
            this.setData({ statusBarHeight, navBarHeight });
        } catch (error) {
            this.setData({ statusBarHeight: 20, navBarHeight: 44 });
        }
    },

    syncPages(pages, currentIndex) {
        const decorated = pages.map(function (page, index) {
            const filterItem = FILTERS.find(function (item) { return item.key === page.filter; }) || FILTERS[0];
            const hasProcessed = !!page.processedPath;
            return Object.assign({}, page, {
                number: index + 1,
                displayPath: page.processedPath || page.sourcePath,
                liveFilterStyle: hasProcessed ? 'none' : filterItem.style,
                liveRotation: hasProcessed ? 0 : (Number(page.rotation) || 0),
            });
        });
        const safeIndex = Math.max(0, Math.min(currentIndex, decorated.length - 1));
        this.setData({
            pages: decorated,
            currentIndex: safeIndex,
            currentPage: decorated[safeIndex] || null,
        });
    },

    onNavigateBack() {
        wx.navigateBack({
            fail() { wx.switchTab({ url: '/pages/home/home' }); },
        });
    },

    onRenameDoc() {
        wx.showModal({
            title: '重命名文档',
            editable: true,
            placeholderText: '输入文档名称',
            content: this.data.docTitle,
            success: (result) => {
                if (!result.confirm) return;
                const next = String(result.content || '').trim();
                if (next) this.setData({ docTitle: next.slice(0, 40) });
            },
        });
    },

    onSwiperChange(event) {
        const index = Number(event.detail && event.detail.current || 0);
        this.syncPages(this.data.pages, index);
    },

    onTogglePreviewMode() {
        this.setData({
            previewMode: this.data.previewMode === 'single' ? 'grid' : 'single',
        });
    },

    onSelectGridPage(event) {
        const index = Number(event.currentTarget.dataset.index || 0);
        this.syncPages(this.data.pages, index);
        this.setData({ previewMode: 'single' });
    },

    onMoveGridPage(event) {
        const from = Number(event.currentTarget.dataset.index);
        const direction = Number(event.currentTarget.dataset.direction);
        const to = from + direction;
        if (to < 0 || to >= this.data.pages.length) return;
        const pages = this.data.pages.slice();
        const moved = pages.splice(from, 1)[0];
        pages.splice(to, 0, moved);
        this.syncPages(pages, to);
    },

    onRemoveGridPage(event) {
        if (this.data.pages.length === 1) {
            wx.showToast({ title: '至少保留一页', icon: 'none' });
            return;
        }
        const index = Number(event.currentTarget.dataset.index);
        const pages = this.data.pages.filter(function (item, idx) { return idx !== index; });
        this.syncPages(pages, Math.max(0, index - 1));
    },

    onPreviewImage() {
        if (!this.data.currentPage) return;
        wx.previewImage({
            current: this.data.currentPage.displayPath,
            urls: this.data.pages.map(function (page) { return page.displayPath; }),
        });
    },

    onAddPages() {
        const remaining = config.MAX_SCAN_PAGES - this.data.pages.length;
        if (remaining <= 0) {
            wx.showToast({ title: '最多添加 ' + config.MAX_SCAN_PAGES + ' 页', icon: 'none' });
            return;
        }
        this.setData({ addSheetVisible: true });
    },

    onCloseAddSheet() {
        this.setData({ addSheetVisible: false });
    },

    onAddSourceSelect(event) {
        const source = event.detail && event.detail.source;
        this.setData({ addSheetVisible: false });
        const remaining = config.MAX_SCAN_PAGES - this.data.pages.length;
        if (remaining <= 0) return;

        const appendPaths = (paths) => {
            const additions = paths.map(function (path, index) {
                return {
                    id: 'page-' + Date.now() + '-' + index,
                    sourcePath: path,
                    displayPath: path,
                    processedPath: '',
                    filter: 'enhance',
                    rotation: 0,
                    crop: Object.assign({}, DEFAULT_CROP),
                };
            });
            if (!additions.length) return;
            const nextPages = this.data.pages.concat(additions);
            this.syncPages(nextPages, nextPages.length - 1);
        };

        if (source === 'wechat-image') {
            wx.chooseMessageFile({
                count: Math.min(9, remaining),
                type: 'image',
                success(result) {
                    const checked = fileFilter.filterPickedFiles(result.tempFiles || [], fileFilter.IMAGE_EXTENSIONS);
                    if (!checked.valid.length) {
                        wx.showToast({ title: '仅支持 JPG / PNG / WEBP 图片', icon: 'none' });
                        return;
                    }
                    appendPaths(checked.valid.map(function (file) { return file.path; }));
                },
            });
            return;
        }

        wx.chooseMedia({
            count: Math.min(9, remaining),
            mediaType: ['image'],
            sourceType: [source === 'camera' ? 'camera' : 'album'],
            sizeType: ['original'],
            success(result) {
                const paths = (result.tempFiles || []).map(function (file) {
                    return file.tempFilePath;
                }).filter(Boolean);
                appendPaths(paths);
            },
        });
    },

    /* ====== Dark Image Edit Mode (Screenshot 3) ====== */
    onEnterEditMode() {
        const page = this.data.currentPage;
        if (!page) return;
        const filterObj = FILTERS.find(function (item) { return item.key === page.filter; }) || FILTERS[1];
        this.setData({
            editMode: true,
            draftFilter: filterObj.key,
            draftFilterStyle: filterObj.style,
            draftRotation: Number(page.rotation) || 0,
            draftCrop: Object.assign({}, DEFAULT_CROP, page.crop || {}),
        }, () => {
            this.measureCropStage();
        });
        this.syncStatusBarColor(true);
    },

    onExitEditMode() {
        this.setData({ editMode: false });
        this.syncStatusBarColor(false);
    },

    measureCropStage() {
        const query = wx.createSelectorQuery();
        query.select('#cropStageBox').boundingClientRect((rect) => {
            if (rect && rect.width && rect.height) {
                this.cropStageRect = rect;
            }
        }).exec();
    },

    onCropTouchStart(event) {
        const touch = event.touches && event.touches[0];
        if (!touch) return;
        this.dragState = {
            handle: event.currentTarget.dataset.handle,
            startX: touch.clientX,
            startY: touch.clientY,
            startCrop: Object.assign({}, this.data.draftCrop),
        };
        if (!this.cropStageRect) this.measureCropStage();
    },

    onCropTouchMove(event) {
        const touch = event.touches && event.touches[0];
        const state = this.dragState;
        const rect = this.cropStageRect;
        if (!touch || !state || !rect || !rect.width || !rect.height) return;
        const dx = ((touch.clientX - state.startX) / rect.width) * 100;
        const dy = ((touch.clientY - state.startY) / rect.height) * 100;
        const next = Object.assign({}, state.startCrop);
        const minSpan = 16;
        const h = state.handle;

        if (h === 'tl' || h === 'bl' || h === 'l') {
            next.left = clampPercent(state.startCrop.left + dx, 0, 100 - next.right - minSpan);
        }
        if (h === 'tr' || h === 'br' || h === 'r') {
            next.right = clampPercent(state.startCrop.right - dx, 0, 100 - next.left - minSpan);
        }
        if (h === 'tl' || h === 'tr' || h === 't') {
            next.top = clampPercent(state.startCrop.top + dy, 0, 100 - next.bottom - minSpan);
        }
        if (h === 'bl' || h === 'br' || h === 'b') {
            next.bottom = clampPercent(state.startCrop.bottom - dy, 0, 100 - next.top - minSpan);
        }
        this.setData({ draftCrop: next });
    },

    onCropTouchEnd() {
        this.dragState = null;
    },

    onDraftFilterTap(event) {
        const key = event.currentTarget.dataset.key;
        const filterObj = FILTERS.find(function (item) { return item.key === key; });
        if (!filterObj) return;
        this.setData({
            draftFilter: filterObj.key,
            draftFilterStyle: filterObj.style,
        });
    },

    onSelectAllCrop() {
        this.setData({ draftCrop: Object.assign({}, DEFAULT_CROP) });
    },

    onDraftRotate(event) {
        const delta = Number(event.currentTarget.dataset.delta || 90);
        const next = ((this.data.draftRotation + delta) % 360 + 360) % 360;
        this.setData({ draftRotation: next });
    },

    async onSaveEditPage() {
        if (this.data.processing || !this.data.currentPage) return;
        const page = Object.assign({}, this.data.currentPage, {
            filter: this.data.draftFilter,
            rotation: this.data.draftRotation,
            crop: Object.assign({}, this.data.draftCrop),
        });
        this.cancelRequested = false;
        this.startProcessing('图片正在处理...', 18);
        try {
            const processed = await scanPages.processPage(page);
            if (this.cancelRequested) {
                this.stopProcessing();
                return;
            }
            this.setData({ processingPercent: 100 });
            const pages = this.data.pages.slice();
            pages[this.data.currentIndex] = Object.assign({}, page, {
                processedPath: processed.path,
                displayPath: processed.path,
            });
            this.syncPages(pages, this.data.currentIndex);
            setTimeout(() => {
                this.stopProcessing();
                this.setData({ editMode: false });
                this.syncStatusBarColor(false);
            }, 180);
        } catch (error) {
            this.stopProcessing();
            if (!error || !error.cancelled) {
                wx.showToast({ title: (error && error.message) || '图片处理失败', icon: 'none' });
            }
        }
    },

    /* ====== Processing Overlay (Screenshot 4) ====== */
    startProcessing(text, initialPercent) {
        this.stopProgressTimer();
        this.setData({
            processing: true,
            processingText: text || '图片正在处理...',
            processingPercent: initialPercent || 15,
        });
        this.progressTimer = setInterval(() => {
            const current = this.data.processingPercent;
            if (current < 90) {
                this.setData({ processingPercent: Math.min(90, current + 7) });
            }
        }, 260);
    },

    stopProgressTimer() {
        if (this.progressTimer) {
            clearInterval(this.progressTimer);
            this.progressTimer = null;
        }
    },

    stopProcessing() {
        this.stopProgressTimer();
        this.setData({ processing: false });
    },

    onCancelProcessing() {
        this.cancelRequested = true;
        this.stopProcessing();
        wx.showToast({ title: '已取消处理', icon: 'none' });
    },

    onUnload() {
        this.stopProgressTimer();
    },

    /* ====== Export / Share / Print ====== */
    async requestExportAccess() {
        const reward = await ad.requestReward('pdf-export');
        if (reward.error) throw new Error(reward.error.message || '广告暂时不可用');
        if (!reward.completed) {
            const error = new Error('完整观看广告后才能导出');
            error.cancelled = true;
            throw error;
        }
    },

    async buildCurrentPdf() {
        await auth.requireLogin({ type: 'tab', url: '/pages/files/files' });
        this.cancelRequested = false;
        this.startProcessing('图片正在处理...', 12);
        const total = this.data.pages.length;
        const processed = await scanPages.processPages(
            this.data.pages,
            (current) => {
                const percent = Math.min(82, Math.round((current / total) * 75) + 10);
                this.setData({
                    processingPercent: percent,
                    processingText: '图片正在处理 (' + current + '/' + total + ')...',
                });
            },
            () => this.cancelRequested
        );
        if (this.cancelRequested) {
            const error = new Error('已取消处理');
            error.cancelled = true;
            throw error;
        }
        this.setData({ processingPercent: 84, processingText: '正在云端生成 PDF 文档...' });
        const uploadFiles = processed.map(function (page, index) {
            return {
                name: 'scan-' + (index + 1) + '.jpg',
                path: page.path,
            };
        });
        const converted = await pdfClient.convertMany(uploadFiles, {
            name: safeDocBaseName(this.data.docTitle),
            title: safeDocBaseName(this.data.docTitle),
            category: '文档扫描',
            sourceFormat: 'jpg',
            outputFormat: 'pdf',
        });
        const first = converted.files[0];
        if (!first) throw new Error('云端未返回 PDF 文件');
        await filesStore.addFile({
            name: first.name,
            filePath: first.filePath,
            type: 'pdf',
            pages: processed.length,
        });
        this.setData({ processingPercent: 100 });
        this.stopProcessing();
        return { filePath: first.filePath, name: first.name, pages: processed.length };
    },

    onDownloadTap() {
        wx.showActionSheet({
            itemList: ['保存为 PDF 文档', '导出当前页 JPG 到相册'],
            success: (result) => {
                if (result.tapIndex === 0) this.onExportPdf();
                else if (result.tapIndex === 1) this.onExportImage();
            },
        });
    },

    async onExportPdf() {
        if (this.data.processing || !this.data.pages.length) return;
        try {
            await this.requestExportAccess();
            const output = await this.buildCurrentPdf();
            wx.showModal({
                title: 'PDF 已保存',
                content: '共 ' + output.pages + ' 页，已保存到“文件”。',
                confirmText: '打开',
                success(result) {
                    if (result.confirm) {
                        wx.openDocument({ filePath: output.filePath, fileType: 'pdf', showMenu: true });
                    }
                },
            });
        } catch (error) {
            this.stopProcessing();
            if (error && !error.cancelled) {
                wx.showToast({ title: error.message || 'PDF 生成失败', icon: 'none' });
            }
        }
    },

    async onPrintDocument() {
        if (this.data.processing || !this.data.pages.length) return;
        try {
            const output = await this.buildCurrentPdf();
            wx.openDocument({
                filePath: output.filePath,
                fileType: 'pdf',
                showMenu: true,
                fail() { wx.showToast({ title: '无法打开打印预览', icon: 'none' }); },
            });
        } catch (error) {
            this.stopProcessing();
            if (error && !error.cancelled) {
                wx.showToast({ title: error.message || '准备打印失败', icon: 'none' });
            }
        }
    },

    async onShareDocument() {
        if (this.data.processing || !this.data.pages.length) return;
        try {
            const output = await this.buildCurrentPdf();
            wx.shareFileMessage({
                filePath: output.filePath,
                fileName: output.name,
                fail(error) {
                    if (error && /cancel/i.test(error.errMsg || '')) return;
                    wx.showToast({ title: '文件分享失败', icon: 'none' });
                },
            });
        } catch (error) {
            this.stopProcessing();
            if (error && !error.cancelled) {
                wx.showToast({ title: error.message || '准备分享失败', icon: 'none' });
            }
        }
    },

    async onExportImage() {
        if (this.data.processing || !this.data.currentPage) return;
        try {
            await this.requestExportAccess();
            this.cancelRequested = false;
            this.startProcessing('图片正在处理...', 25);
            const page = await scanPages.processPage(this.data.currentPage);
            if (this.cancelRequested) {
                this.stopProcessing();
                return;
            }
            await new Promise(function (resolve, reject) {
                wx.saveImageToPhotosAlbum({
                    filePath: page.path,
                    success: resolve,
                    fail: reject,
                });
            });
            this.stopProcessing();
            wx.showToast({ title: '已保存到相册', icon: 'success' });
        } catch (error) {
            this.stopProcessing();
            if (error && error.cancelled) return;
            if (error && /auth|permission/i.test(error.errMsg || '')) {
                wx.showModal({
                    title: '需要相册权限',
                    content: '请在设置中允许保存图片到相册。',
                    confirmText: '去设置',
                    success(result) { if (result.confirm) wx.openSetting(); },
                });
                return;
            }
            wx.showToast({ title: error.message || '图片导出失败', icon: 'none' });
        }
    },
});

function clampPercent(value, min, max) {
    return Math.round(Math.max(min, Math.min(max, value)) * 10) / 10;
}

function createDefaultTitle() {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    const hour = String(now.getHours()).padStart(2, '0');
    const minute = String(now.getMinutes()).padStart(2, '0');
    return '新文档' + year + '-' + month + '-' + day + ' ' + hour + '.' + minute;
}

function safeDocBaseName(title) {
    return String(title || '青竹扫描文档')
        .replace(/\.pdf$/i, '')
        .replace(/[\\/:*?"<>|]/g, '-')
        .trim() || '青竹扫描文档';
}

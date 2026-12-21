const auth = require('../../utils/auth');
const config = require('../../utils/config');
const convertQueue = require('../../utils/convert-queue');
const filesStore = require('../../utils/files');
const fileFilter = require('../../utils/file-filter');
const gestures = require('../../utils/sheet-gestures');
const scanPages = require('../../utils/scan-pages');
const documentScan = require('../../utils/document-scan');
const pdfClient = require('../../utils/pdf-client');
const wallet = require('../../utils/wallet');
const stampStore = require('../../utils/stamp-store');
const scanProjects = require('../../utils/scan-projects');

const EDIT_ACTIONS = [
    { key: 'to-word', label: '转 Word', icon: '/assets/icons/edit-word.svg' },
    { key: 'to-excel', label: '转 Excel', icon: '/assets/icons/edit-excel.svg' },
    { key: 'crop', label: '切边与滤镜', icon: '/assets/icons/edit-crop.svg' },
    { key: 'stamp', label: '电子签章 / 骑缝章', icon: '/assets/icons/edit-stamp.svg' },
    { key: 'watermark', label: '添加水印', icon: '/assets/icons/edit-watermark.svg' },
    { key: 'compress', label: 'PDF 压缩', icon: '/assets/icons/edit-compress.svg' },
];

const FILTERS = [
    { key: 'original', label: '原图', style: 'none' },
    { key: 'enhance', label: '增强并锐化', style: 'brightness(1.06) contrast(1.22) saturate(1.08)' },
    { key: 'shadow', label: '去阴影', style: 'brightness(1.12) contrast(1.16)' },
    { key: 'bw', label: '黑白', style: 'grayscale(1) contrast(1.75) brightness(1.08)' },
    { key: 'brighten', label: '增亮', style: 'brightness(1.18) contrast(1.05)' },
    { key: 'gray', label: '灰度', style: 'grayscale(1) contrast(1.08)' },
];


Page({
    data: {
        statusBarHeight: 20,
        navBarHeight: 44,
        docTitle: createDefaultTitle(),
        previewMode: 'single',
        singleScan: false,
        combine: false,
        layoutMode: 'source',
        layoutModeLabel: '跟随原图',
        layoutSizeLabel: '跟随原图',
        isCollageActive: false,
        collageActiveLabel: '',
        layoutModes: scanPages.LAYOUT_MODES,
        collagePresets: scanPages.COLLAGE_PRESETS,
        editActions: EDIT_ACTIONS,
        layoutSheetVisible: false,
        collageSheetVisible: false,
        previewSheetVisible: false,
        editSheetVisible: false,
        exportSheetVisible: false,
        stampSheetVisible: false,
        stampTab: 'library',
        customStamps: [],
        stampDraftKind: 'circle',
        stampDraftColor: '#D93025',
        stampDraftTitle: '青竹资料专用',
        stampDraftSub: '已审核',
        signColor: '#111815',
        signHasStroke: false,
        placedStamps: [],
        crossPageStamp: null,
        placedStampsBySheet: [],
        selectedStampUid: '',
        selectedCanvasItem: -1,
        dragSheet: -1,
        dragScrollTop: 0,
        templatesVisible: true,
        paperSize: '',
        paperSizeLabel: '原图',
        editImages: [],
        editIndex: 0,
        snapGuideSheet: -1,
        snapGuideV: '',
        snapGuideH: '',
        scrollTarget: '',
        photoReady: false,
        marginOpen: false,
        marginSides: [
            { key: 'top', label: '上' }, { key: 'bottom', label: '下' },
            { key: 'left', label: '左' }, { key: 'right', label: '右' },
        ],
        marginSide: 'top',
        maxMargin: scanPages.MAX_MARGIN,
        draftMargins: scanPages.DEFAULT_MARGINS,
        draftSheet: null,
        sheets: [],
        sheetIndex: 0,
        editMode: true,
        pages: [],
        currentIndex: 0,
        currentPage: null,
        filters: FILTERS,
        draftFilter: 'enhance',
        draftFilterStyle: FILTERS[1].style,
        draftRotation: 0,
        draftCorners: documentScan.FULL,
        cropLines: [],
        imageStyle: '',
        maskStyle: '',
        addSheetVisible: false,
        processing: false,
        processingPercent: 0,
        processingText: '图片正在处理...',
        rewardMode: !config.FREE_ACCESS_MODE,
    },

    async onLoad(options = {}) {
        this.updateNavMetrics();
        const singleScan = options.mode === 'scan';
        const projectMode = options.mode === 'project';
        let docTitle = '';
        if (options.title) {
            try { docTitle = decodeURIComponent(options.title); } catch (error) { docTitle = options.title; }
        }
        const paths = (getApp().globalData.pendingPages || []).slice(0, config.MAX_SCAN_PAGES);
        this.setData({
            singleScan,
            customStamps: stampStore.listStamps(),
            editMode: projectMode ? false : this.data.editMode,
            ...(docTitle ? { docTitle } : {}),
        });
        if (!await this.appendImages(paths) && !this.unloaded) this.onNavigateBack();
    },

    async appendImages(paths) {
        if (!paths.length) return false;
        wx.showLoading({ title: '正在读取图片', mask: true });
        try {
            const additions = await Promise.all(paths.map(async (path, index) => {
                const { width, height } = await scanPages.getImageInfo(path);
                if (!(width > 0 && height > 0)) throw new Error('图片尺寸无效');
                return {
                    id: 'page-' + Date.now() + '-' + index,
                    width, height, sourcePath: path, processedPath: '',
                    filter: 'enhance', rotation: 0,
                };
            }));
            if (this.data.singleScan && additions.length) {
                for (let i = 0; i < additions.length; i += 1) {
                    try {
                        additions[i].detectedCorners = await scanPages.detectDocument(additions[i]);
                    } catch (e) {
                        additions[i].detectedCorners = null;
                    }
                }
                this.newScan = true;
            }
            const pages = this.data.pages.concat(additions);
            if (this.unloaded) return false;
            this.syncPages(pages, this.data.pages.length);
            if (this.data.singleScan || this.data.editMode) this.onEnterEditMode();
            else this.focusSheet();
            return true;
        } catch (error) {
            wx.showModal({ title: '无法添加图片', content: error.message || '请重新选择图片', showCancel: false });
            return false;
        } finally {
            wx.hideLoading();
        }
    },

    onReady() {
        this.viewReady = true;
        if (this.waitingForStage) this.measureCropStage();
    },

    onShow() {
        const app = typeof getApp === 'function' ? getApp() : null;
        if (app && app.globalData && app.globalData.justCreatedStamp) {
            const created = app.globalData.justCreatedStamp;
            app.globalData.justCreatedStamp = null;
            this.setData({ customStamps: stampStore.listStamps() });
            if (created && created.id && this.data.sheets.length) {
                this.onPlaceStampCurrent({ currentTarget: { dataset: { id: created.id } } });
            }
        }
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

    syncPages(pages, currentIndex, patch = {}) {
        const decorated = pages.map(function (page, index) {
            const filterItem = FILTERS.find(function (item) { return item.key === page.filter; }) || FILTERS[0];
            const hasProcessed = !!page.processedPath;
            const margins = page.margins || scanPages.DEFAULT_MARGINS;
            return Object.assign({}, page, {
                margins,
                number: index + 1,
                displayPath: page.processedPath || page.sourcePath,
                liveFilterStyle: hasProcessed ? 'none' : filterItem.style,
            });
        });
        const safeIndex = Math.max(0, Math.min(currentIndex, decorated.length - 1));
        const activeLayout = this.data.layoutMode || (this.data.combine ? 'a4-combine' : 'source');
        const sheets = scanPages.layoutPages(decorated, activeLayout, this.data.paperSize);
        const editImages = decorated.filter(page => !page.isBlank);
        const sheetIndex = Math.max(0, sheets.findIndex(sheet => sheet.first === safeIndex || sheet.items.some(item => item.index === safeIndex)));
        const placedStamps = this.data.placedStamps.map(stamp => {
            const previous = this.data.sheets[stamp.sheetIndex];
            if (!previous || this.data.sheets.length === sheets.length) return stamp;
            const anchor = this.data.pages[previous.first];
            const index = anchor && decorated.findIndex(page => page.id === anchor.id);
            const next = sheets.findIndex(sheet => sheet.first === index || sheet.items.some(item => item.index === index));
            return { ...stamp, sheetIndex: next < 0 ? Math.min(stamp.sheetIndex, sheets.length - 1) : next };
        });
        const placedStampsBySheet = this.computePlacedStampsBySheet(sheets, placedStamps, this.data.crossPageStamp);
        this.setData({
            sheets,
            sheetIndex,
            pages: decorated,
            editImages,
            editIndex: Math.max(0, editImages.indexOf(decorated[safeIndex])),
            currentIndex: safeIndex,
            currentPage: decorated[safeIndex] || null,
            placedStamps,
            placedStampsBySheet,
            ...patch,
        });
    },

    onNavigateBack() {
        if (this.data.collageSheetVisible) return this.onCloseSheets();
        if (this.data.marginOpen) return this.onCloseMargins();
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

    onResize() {
        if (this.data.editMode) this.measureCropStage();
        else this.focusSheet();
    },

    focusSheet() {
        if (this.data.editMode || this.data.marginOpen || this.data.previewMode !== 'single') return;
        this.sheetBounds = null;
        this.setData({ scrollTarget: '' }, () => {
            const query = wx.createSelectorQuery();
            query.select('.preview-stage').boundingClientRect();
            query.selectAll('.doc-sheet-card').boundingClientRect();
            query.select('.preview-stage').scrollOffset();
            query.exec(([stage, cards, scroll]) => {
                if (!stage || !cards || !scroll || cards.length !== this.data.sheets.length) return;
                this.viewportHeight = stage.height;
                this.sheetBounds = cards.map(card => ({
                    top: card.top - stage.top + scroll.scrollTop, height: card.height,
                }));
                this.setData({ scrollTarget: 'sheet-' + this.data.sheetIndex });
            });
        });
    },

    onPaperScroll(event) {
        this.scrollTop = event.detail.scrollTop;
        if (this.objectDrag) {
            if (this.objectDrag.rects && this.objectDrag.moved) this.renderObjectDrag();
            return;
        }
        if (!this.sheetBounds || this.data.marginOpen || this.data.editMode) return;
        const top = event.detail.scrollTop;
        const bottom = top + this.viewportHeight;
        let best = 0;
        let sheetIndex = this.data.sheetIndex;
        this.sheetBounds.forEach((box, index) => {
            const visible = Math.min(bottom, box.top + box.height) - Math.max(top, box.top);
            if (visible > best) {
                best = visible;
                sheetIndex = index;
            }
        });
        const sheet = this.data.sheets[sheetIndex];
        if (sheet && sheetIndex !== this.data.sheetIndex) {
            this.setData({ sheetIndex, currentIndex: sheet.first, currentPage: this.data.pages[sheet.first] });
        }
    },

    onOpenMargins() {
        const sheet = this.data.sheets[this.data.sheetIndex];
        if (!sheet || this.data.processing) return;
        this.setData({
            marginOpen: true,
            marginSide: 'top',
            draftMargins: { ...sheet.margins },
            draftSheet: sheet,
        });
    },

    pagesWithMargins(margins, all) {
        const { sheets, sheetIndex, pages } = this.data;
        const sheet = sheets[sheetIndex];
        return pages.map((page, index) => {
            if (!all && (index < sheet.first || index >= sheet.first + Math.max(1, sheet.items.length))) return page;
            return { ...page, margins: { ...margins } };
        });
    },

    previewMargins(margins) {
        const activeLayout = this.data.layoutMode || (this.data.combine ? 'a4-combine' : 'source');
        const sheets = scanPages.layoutPages(this.pagesWithMargins(margins, false), activeLayout, this.data.paperSize);
        this.setData({ draftMargins: margins, draftSheet: sheets[this.data.sheetIndex] });
    },

    onSelectMargin(event) {
        this.setData({ marginSide: event.currentTarget.dataset.side });
    },

    onChangeMargin(event) {
        const side = this.data.marginSide;
        const delta = Number(event.currentTarget.dataset.delta);
        const value = delta ? this.data.draftMargins[side] + delta : Number(event.detail.value);
        if (!Number.isFinite(value)) return;
        const margins = { ...this.data.draftMargins, [side]: Math.max(0, Math.min(this.data.maxMargin, Math.round(value))) };
        this.previewMargins(margins);
    },

    onResetMargins() {
        const margins = { ...scanPages.DEFAULT_MARGINS };
        this.previewMargins(margins);
    },

    onApplyMargins(event) {
        const all = event.currentTarget.dataset.scope === 'all';
        this.syncPages(this.pagesWithMargins(this.data.draftMargins, all), this.data.currentIndex);
        this.onCloseMargins();
    },

    onCloseMargins() {
        this.setData({ marginOpen: false }, () => this.focusSheet());
    },

    onNoop() {},

    onCloseSheets() {
        if (this.data.stampSheetVisible) return this.setData({ stampSheetVisible: false });
        const wasCollage = this.data.collageSheetVisible;
        this.setData({
            selectedCanvasItem: -1, selectedStampUid: '',
            layoutSheetVisible: false,
            collageSheetVisible: false,
            previewSheetVisible: false,
            editSheetVisible: false,
            exportSheetVisible: false,
            stampSheetVisible: false,
        }, () => { if (wasCollage) this.focusSheet(); });
    },

    onOpenLayoutSheet() {
        if (this.data.processing) return;
        this.setData({
            layoutSheetVisible: true,
            collageSheetVisible: false,
            previewSheetVisible: false,
            editSheetVisible: false,
            exportSheetVisible: false,
            stampSheetVisible: false,
        });
    },

    onOpenCollageSheet() {
        if (this.data.processing) return;
        if (this.data.collageSheetVisible) return this.onCloseSheets();
        this.setData({
            collageSheetVisible: true,
            templatesVisible: true,
            previewMode: 'single',
            layoutSheetVisible: false,
            previewSheetVisible: false,
            editSheetVisible: false,
            exportSheetVisible: false,
            stampSheetVisible: false,
        }, () => this.focusSheet());
    },

    onSelectLayoutMode(event) {
        const key = event.currentTarget.dataset.mode;
        const preset = scanPages.resolveLayoutMode(key);
        const clearedPages = this.data.pages.map(p => Object.assign({}, p, { canvasBox: null, sheetGroup: '', sheetRatio: null }));
        this.setData({
            layoutMode: preset.key,
            layoutModeLabel: preset.label,
            layoutSizeLabel: preset.label,
            paperSize: '',
            paperSizeLabel: preset.fixedPaper ? preset.key.toUpperCase() : '原图',
            isCollageActive: false,
            collageActiveLabel: '',
            combine: !!preset.combine,
            layoutSheetVisible: false,
            selectedCanvasItem: -1,
        });
        this.syncPages(clearedPages, this.data.currentIndex);
        this.focusSheet();
    },

    onSelectCollagePreset(event) {
        const key = event.currentTarget.dataset.mode;
        const preset = scanPages.resolveLayoutMode(key);
        const clearedPages = this.data.pages.map(p => Object.assign({}, p, { canvasBox: null, sheetGroup: '', sheetRatio: null }));
        this.setData({
            layoutMode: preset.key,
            layoutModeLabel: preset.label,
            layoutSizeLabel: this.data.paperSize || 'A4',
            paperSizeLabel: (this.data.paperSize || 'a4').toUpperCase(),
            isCollageActive: true,
            collageActiveLabel: preset.shortLabel || preset.label,
            combine: !!preset.combine,
            selectedCanvasItem: -1,
        });
        this.syncPages(clearedPages, this.data.currentIndex);
        this.focusSheet();
    },

    onToggleTemplates() {
        this.setData({ templatesVisible: !this.data.templatesVisible }, () => this.focusSheet());
    },

    onChoosePaperSize() {
        const sizes = ['a4', 'a3', 'a5'];
        wx.showActionSheet({
            itemList: ['A4 · 210 × 297 mm', 'A3 · 297 × 420 mm', 'A5 · 148 × 210 mm'],
            success: ({ tapIndex }) => {
                const paperSize = sizes[tapIndex];
                if (!paperSize) return;
                this.setData({ paperSize, paperSizeLabel: paperSize.toUpperCase(), layoutSizeLabel: paperSize.toUpperCase() });
                this.syncPages(this.data.pages, this.data.currentIndex);
                this.focusSheet();
            },
        });
    },

    onAddBlankPage() {
        if (this.data.processing) return;
        if (this.data.sheets.length >= config.MAX_SCAN_PAGES) {
            wx.showToast({ title: '最多添加 ' + config.MAX_SCAN_PAGES + ' 页', icon: 'none' });
            return;
        }
        const pages = this.data.pages.concat(gestures.blankPage('blank-' + Date.now()));
        this.setData({ selectedCanvasItem: -1, selectedStampUid: '' });
        this.syncPages(pages, pages.length - 1);
        this.focusSheet();
    },

    onDeleteSheet() {
        const { sheets, sheetIndex, pages, placedStamps } = this.data;
        if (sheets.length <= 1) return wx.showToast({ title: '至少保留 1 页', icon: 'none' });
        const sheet = sheets[sheetIndex];
        const remove = () => {
            const remaining = pages.slice();
            remaining.splice(sheet.first, Math.max(1, sheet.items.length));
            const stamps = placedStamps.filter(st => st.sheetIndex !== sheetIndex);
            this.setData({ selectedStampUid: '', selectedCanvasItem: -1, placedStamps: stamps });
            this.syncPages(remaining, Math.min(sheet.first, remaining.length - 1));
            this.focusSheet();
        };
        if (!sheet.items.length && !placedStamps.some(st => st.sheetIndex === sheetIndex)) return remove();
        wx.showModal({ title: '删除第 ' + (sheetIndex + 1) + ' 页？', content: '该页的图片、水印和签章将一起删除。',
            confirmText: '删除', success: res => { if (res.confirm) remove(); } });
    },

    onResetCollagePreset() {
        const preset = scanPages.resolveLayoutMode('source');
        const clearedPages = this.data.pages.map(p => Object.assign({}, p, { canvasBox: null, sheetGroup: '', sheetRatio: null }));
        this.setData({
            layoutMode: preset.key,
            layoutModeLabel: preset.label,
            layoutSizeLabel: preset.label,
            paperSize: '',
            paperSizeLabel: preset.fixedPaper ? preset.key.toUpperCase() : '原图',
            isCollageActive: false,
            collageActiveLabel: '',
            combine: false,
            selectedCanvasItem: -1,
        });
        this.syncPages(clearedPages, this.data.currentIndex);
        this.focusSheet();
    },

    onToggleLayout() {
        const nextKey = this.data.combine ? 'source' : 'a4-combine';
        const preset = scanPages.resolveLayoutMode(nextKey);
        this.setData({
            layoutMode: preset.key,
            layoutModeLabel: preset.label,
            combine: !!preset.combine,
        });
        this.syncPages(this.data.pages, this.data.currentIndex);
        this.focusSheet();
    },

    onOpenPreviewSheet() {
        if (this.data.processing) return;
        this.setData({
            previewSheetVisible: true,
            layoutSheetVisible: false,
            editSheetVisible: false,
            exportSheetVisible: false,
        });
    },

    async onSelectPreviewMode(event) {
        const mode = event.currentTarget.dataset.mode;
        this.setData({ previewSheetVisible: false });
        if (mode === 'wechat') {
            if (this.data.processing || !this.data.pages.length) return;
            try {
                const output = await this.buildCurrentPdf();
                wx.openDocument({
                    filePath: output.filePath,
                    fileType: 'pdf',
                    showMenu: true,
                    fail() {
                        wx.showToast({ title: '无法打开 PDF 预览', icon: 'none' });
                    },
                });
            } catch (error) {
                this.stopProcessing();
                if (error && !error.cancelled) {
                    wx.showToast({ title: error.message || '生成 PDF 预览失败', icon: 'none' });
                }
            }
            return;
        }
        if (mode === 'single' || mode === 'grid') {
            this.setData({ previewMode: mode }, () => this.focusSheet());
        }
    },

    onTogglePreviewMode() {
        this.setData({
            previewMode: this.data.previewMode === 'single' ? 'grid' : 'single',
        }, () => this.focusSheet());
    },

    onOpenEditSheet() {
        if (this.data.processing) return;
        this.setData({
            editSheetVisible: true,
            layoutSheetVisible: false,
            previewSheetVisible: false,
            exportSheetVisible: false,
        });
    },

    onEditSheetAction(event) {
        const action = event.currentTarget.dataset.action;
        this.setData({ editSheetVisible: false });
        if (action === 'crop') {
            this.onEnterEditMode();
            return;
        }
        if (action === 'stamp') {
            this.onOpenStampSheet();
            return;
        }
        if (action === 'pages') {
            this.setData({ previewMode: 'grid' });
            return;
        }
        if (action === 'to-word') {
            this.runCloudDocumentTool({
                mode: 'ocr',
                category: '扫描转Word',
                outputFormat: 'docx',
                duhuiOptions: { ocrMode: 'auto', ocrLanguage: 'zh-CN' },
            });
            return;
        }
        if (action === 'to-excel') {
            this.runCloudDocumentTool({
                mode: 'ocr-excel',
                category: '扫描转Excel',
                outputFormat: 'xlsx',
                duhuiOptions: { ocrMode: 'auto', ocrLanguage: 'zh-CN' },
            });
            return;
        }
        if (action === 'compress') {
            this.runCloudDocumentTool({
                mode: 'compress',
                category: 'PDF压缩',
                outputFormat: 'pdf',
                duhuiOptions: { compressionLevel: 'high' },
            });
            return;
        }
        if (action === 'watermark') {
            wx.showModal({
                title: '添加文字水印',
                editable: true,
                placeholderText: '请输入水印文字（最多 15 字）',
                success: (result) => {
                    if (!result.confirm) return;
                    const text = String(result.content || '').trim().slice(0, 15);
                    if (!text) {
                        wx.showToast({ title: '请输入水印文字', icon: 'none' });
                        return;
                    }
                    this.runCloudDocumentTool({
                        mode: 'watermark',
                        category: '批量水印',
                        outputFormat: 'pdf',
                        duhuiOptions: {
                            watermarkText: text,
                            watermarkLayout: 'tiled',
                            watermarkOpacityPercent: 25,
                        },
                    });
                },
            });
        }
    },

    async runCloudDocumentTool(taskConfig) {
        if (this.data.processing || !this.data.pages.length) return;
        try {
            await auth.requireLogin({ type: 'tab', url: '/pages/files/files' });
        } catch (error) {
            if (error && !error.cancelled) {
                wx.showToast({ title: error.message || '请先完成登录', icon: 'none' });
            }
            return;
        }
        const costInfo = wallet.classifyPdfMode(taskConfig.mode, taskConfig.duhuiOptions);
        if (costInfo.coins > 0) {
            const coinCheck = await wallet.ensureSufficientCoins(costInfo.operation);
            if (!coinCheck.ok) return;
        }

        const notifySubscribed = await convertQueue.requestNotifyPermission();
        this.cancelRequested = false;
        this.startProcessing('正在准备页面...', 15);
        try {
            const total = this.data.pages.length;
            const processed = await scanPages.processPages(
                this.data.pages,
                this.data.sheets,
                (current) => {
                    this.setData({
                        processingPercent: Math.min(88, Math.round((current / total) * 70) + 15),
                        processingText: '正在准备页面 (' + current + '/' + total + ')...',
                    });
                },
                () => this.cancelRequested,
                this.data.placedStampsBySheet
            );
            this.stopProcessing();
            if (this.cancelRequested) return;

            const baseName = safeDocBaseName(this.data.docTitle);
            const uploadFiles = processed.map(function (page, index) {
                return { name: 'scan-' + (index + 1) + '.jpg', path: page.path };
            });
            convertQueue.enqueue({
                mode: taskConfig.mode,
                title: taskConfig.category + ' · ' + baseName,
                category: taskConfig.category,
                sourceName: baseName + '.' + taskConfig.outputFormat,
                outputFormat: taskConfig.outputFormat,
                runner: function () {
                    return pdfClient.convertMany(uploadFiles, {
                        name: baseName,
                        title: taskConfig.category + ' · ' + baseName,
                        category: taskConfig.category,
                        sourceFormat: 'img',
                        outputFormat: taskConfig.outputFormat,
                        duhuiOptions: taskConfig.duhuiOptions || {},
                        async: true,
                        notifySubscribed,
                    });
                },
            });
            wx.showToast({
                title: notifySubscribed ? '已提交云端处理，完成后微信通知您' : '已提交云端处理，稍后在“文件”查看',
                icon: 'none',
                duration: 2400,
            });
        } catch (error) {
            this.stopProcessing();
            if (error && !error.cancelled) {
                wx.showToast({ title: error.message || '文档处理失败', icon: 'none' });
            }
        }
    },

    onSelectGridPage(event) {
        const index = Number(event.currentTarget.dataset.index || 0);
        this.syncPages(this.data.pages, index);
        this.setData({ previewMode: 'single' }, () => this.focusSheet());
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
        const index = Number(event.currentTarget.dataset.index);
        if (this.data.pages.length <= 1) return wx.showToast({ title: '至少保留 1 页', icon: 'none' });
        const sheetIndex = this.data.sheets.findIndex(sheet => sheet.first === index);
        if (sheetIndex >= 0 && this.data.sheets[sheetIndex].items.length <= 1) {
            this.setData({ placedStamps: this.data.placedStamps.filter(st => st.sheetIndex !== sheetIndex) });
        }
        const pages = this.data.pages.filter((_, idx) => idx !== index);
        this.syncPages(pages, Math.max(0, index - 1), { selectedCanvasItem: -1, selectedStampUid: '' });
    },

    onPreviewImage(event) {
        if (this.data.marginOpen) return;
        if (this.data.previewMode === 'grid') return this.onSelectGridPage(event);
        const index = Number(event.currentTarget.dataset.index);
        if (index !== this.data.currentIndex) {
            const sheetIndex = this.data.sheets.findIndex(sheet => sheet.items.some(pic => pic.index === index));
            this.setData({ sheetIndex, currentIndex: index, currentPage: this.data.pages[index] });
            return;
        }
        if (!this.data.currentPage) return;
        wx.previewImage({
            current: this.data.currentPage.displayPath,
            urls: this.data.editImages.map(function (page) { return page.displayPath; }),
        });
    },

    onAddPages() {
        if (this.data.editImages.length >= config.MAX_SCAN_PAGES || this.data.sheets.length >= config.MAX_SCAN_PAGES) {
            wx.showToast({ title: '最多添加 ' + config.MAX_SCAN_PAGES + ' 张图片', icon: 'none' });
            return;
        }
        this.setData({ addSheetVisible: true });
    },

    onCloseAddSheet() {
        this.setData({ addSheetVisible: false });
    },

    onAddSourceSelect(event) {
        const source = event.detail && event.detail.source;
        this.onCloseAddSheet();
        const remaining = Math.min(config.MAX_SCAN_PAGES - this.data.editImages.length, config.MAX_SCAN_PAGES - this.data.sheets.length);
        if (remaining <= 0) return;
        const count = Math.min(20, remaining);
        const appendPaths = paths => this.appendImages(paths.slice(0, count));

        if (source === 'wechat-image') {
            wx.chooseMessageFile({
                count,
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
            count,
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
        if (page.isBlank) return wx.showToast({ title: '空白页没有可编辑的图片', icon: 'none' });
        const filterObj = FILTERS.find(function (item) { return item.key === page.filter; }) || FILTERS[1];
        this.cropStageRect = null;
        this.dragState = null;
        this.setData({
            editMode: true,
            collageSheetVisible: false,
            editIndex: this.data.editImages.findIndex(img => img.id === page.id),
            draftFilter: filterObj.key,
            draftFilterStyle: filterObj.style,
            draftRotation: Number(page.rotation) || 0,
            draftCorners: page.corners || page.detectedCorners || documentScan.FULL,
            imageStyle: '',
            photoReady: false,
            cropLines: [],
        }, () => this.measureCropStage());
    },

    onExitEditMode() {
        if (this.newScan) {
            this.newScan = false;
            if (this.data.pages.length === 1) return this.onNavigateBack();
            this.syncPages(this.data.pages.slice(0, -1), this.data.pages.length - 2);
        }
        this.setData({ editMode: false }, () => this.focusSheet());
    },

    onPhotoLoad(event) {
        if (this.data.currentPage && event.currentTarget.dataset.id === this.data.currentPage.id) {
            this.setData({ photoReady: true });
        }
    },

    onPhotoError() {
        wx.showToast({ title: '图片加载失败，请重新选择', icon: 'none' });
    },

    measureCropStage() {
        if (!this.data.currentPage || !this.data.editMode) return;
        this.waitingForStage = !this.viewReady;
        if (this.waitingForStage) return;
        const ticket = this.layoutTicket = (this.layoutTicket || 0) + 1;
        const query = wx.createSelectorQuery();
        query.select('#cropStageBox').boundingClientRect();
        query.select('#editStageOuter').boundingClientRect();
        query.exec(([innerRect, outerRect]) => {
            if (ticket !== this.layoutTicket || this.unloaded || !this.data.editMode) return;
            const { currentPage, draftRotation } = this.data;
            const rect = (innerRect && innerRect.width > 20 && innerRect.height > 20) ? innerRect : outerRect;
            if (!rect || !rect.width || !rect.height || !currentPage) return;
            const availW = rect === outerRect ? Math.max(40, rect.width - 28) : rect.width;
            const availH = rect === outerRect ? Math.max(40, rect.height - 24) : rect.height;
            const sideways = draftRotation % 180 !== 0;
            const scale = Math.min(
                (sideways ? availH : availW) / Math.max(1, currentPage.width),
                (sideways ? availW : availH) / Math.max(1, currentPage.height)
            );
            const width = currentPage.width * scale, height = currentPage.height * scale;
            this.cropStageRect = { width, height };
            const imageStyle = 'width:' + width + 'px;height:' + height + 'px;transform:rotate(' + draftRotation + 'deg);';
            this.updateCorners(this.data.draftCorners, { imageStyle, photoReady: true });
        });
    },

    updateCorners(points, extra = {}) {
        if (!points || !this.cropStageRect) return;
        const { width, height } = this.cropStageRect;
        const lines = points.map((point, i) => {
            const next = points[(i + 1) % 4];
            const dx = (next.x - point.x) * width;
            const dy = (next.y - point.y) * height;
            const position = 'left:' + point.x * 100 + '%;top:' + point.y * 100 + '%;';
            const angle = Math.atan2(dy, dx);
            return {
                index: i, position,
                line: position + 'width:' + Math.hypot(dx, dy) + 'px;transform:rotate(' + angle + 'rad);',
            };
        });
        const polygon = points.map(p => p.x * 100 + '% ' + p.y * 100 + '%');
        const clip = 'polygon(evenodd,0 0,100% 0,100% 100%,0 100%,0 0,' + polygon.join(',') + ',' + polygon[0] + ')';
        this.setData({ ...extra, draftCorners: points, cropLines: lines, maskStyle: 'clip-path:' + clip + ';' });
    },

    onCropTouchStart(event) {
        const touch = event.touches[0];
        if (!touch || !this.cropStageRect) return;
        const { index, edge } = event.currentTarget.dataset;
        this.dragState = {
            index: Number(index), edge: !!edge, x: touch.clientX, y: touch.clientY, points: this.data.draftCorners,
        };
    },

    onCropTouchMove(event) {
        const touch = event.touches[0];
        const state = this.dragState;
        if (!touch || !state) return;
        const angle = this.data.draftRotation * Math.PI / 180;
        const dx = touch.clientX - state.x, dy = touch.clientY - state.y;
        const { width, height } = this.cropStageRect;
        this.updateCorners(documentScan.moveHandle(
            state.points, state.index, state.edge,
            (dx * Math.cos(angle) + dy * Math.sin(angle)) / width,
            (dy * Math.cos(angle) - dx * Math.sin(angle)) / height
        ));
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
        this.updateCorners(documentScan.FULL);
    },

    onRestoreCorners() {
        this.updateCorners(this.data.currentPage.detectedCorners);
    },

    onDraftRotate(event) {
        const delta = Number(event.currentTarget.dataset.delta || 90);
        const next = ((this.data.draftRotation + delta) % 360 + 360) % 360;
        this.setData({ draftRotation: next }, () => this.measureCropStage());
    },

    async onAiAutoDewarp() {
        if (this.data.processing || !this.data.currentPage || !this.data.photoReady) return;
        try {
            await auth.requireLogin({ type: 'tab', url: '/pages/files/files' });
        } catch (error) {
            return;
        }
        const coinCheck = await wallet.ensureSufficientCoins('pdf-dewarp');
        if (!coinCheck.ok) return;
        this.cancelRequested = false;
        this.startProcessing('自动矫正中...', 18);
        try {
            const dewarped = await pdfClient.dewarpImage(this.data.currentPage.sourcePath, {
                aiDewarp: true,
                dewarp: true,
                deskew: true,
            });
            if (this.cancelRequested) {
                this.stopProcessing();
                return;
            }
            const page = Object.assign({}, this.data.currentPage, {
                sourcePath: dewarped.path,
                width: dewarped.width,
                height: dewarped.height,
                processedPath: dewarped.path,
                processedWidth: dewarped.width,
                processedHeight: dewarped.height,
                displayPath: dewarped.path,
                filter: this.data.draftFilter,
                rotation: 0,
                corners: documentScan.FULL,
            });
            const pages = this.data.pages.slice();
            pages[this.data.currentIndex] = page;
            this.newScan = false;
            this.setData({ processingPercent: 100 });
            this.syncPages(pages, this.data.currentIndex);
            this.stopProcessing();
            this.onExitEditMode();
            wx.showToast({ title: '已完成自动矫正', icon: 'success' });
        } catch (error) {
            this.stopProcessing();
            if (error && error.code === 'INSUFFICIENT_STAR_COINS') {
                wallet.promptInsufficientCoins(error);
                return;
            }
            if (!this.cancelRequested && (!error || !error.cancelled)) {
                wx.showToast({ title: (error && error.message) || '自动矫正失败', icon: 'none' });
            }
        }
    },

    onEditSwiperChange(event) {
        const image = this.data.editImages[Number(event.detail.current)];
        if (image) this.switchEditPageTo(image.number - 1);
    },

    onStepEditPage(event) {
        const delta = Number(event.currentTarget.dataset.delta || 0);
        const image = this.data.editImages[this.data.editIndex + delta];
        if (image) this.switchEditPageTo(image.number - 1);
    },

    switchEditPageTo(nextIndex) {
        if (!Number.isFinite(nextIndex) || nextIndex === this.data.currentIndex) return;
        const pages = this.data.pages.slice();
        if (pages[this.data.currentIndex]) {
            pages[this.data.currentIndex] = Object.assign({}, pages[this.data.currentIndex], {
                filter: this.data.draftFilter,
                rotation: this.data.draftRotation,
                corners: this.data.draftCorners,
            });
        }
        this.syncPages(pages, nextIndex);
        this.onEnterEditMode();
    },

    onSwitchEditPage(event) {
        const nextIndex = Number(event.currentTarget.dataset.index);
        this.switchEditPageTo(nextIndex);
    },

    onApplyFilterToAll() {
        const filterKey = this.data.draftFilter;
        const pages = this.data.pages.map(page => page.isBlank ? page : Object.assign({}, page, { filter: filterKey, processedPath: '' }));
        this.syncPages(pages, this.data.currentIndex);
        wx.showToast({ title: '已应用滤镜到全部 ' + this.data.editImages.length + ' 页', icon: 'none' });
    },

    async onSaveEditPage() {
        if (this.data.processing || !this.data.currentPage || !this.data.photoReady) return;
        const pages = this.data.pages.slice();
        pages[this.data.currentIndex] = Object.assign({}, this.data.currentPage, {
            filter: this.data.draftFilter,
            rotation: this.data.draftRotation,
            corners: this.data.draftCorners,
        });
        const pendingIndices = [];
        pages.forEach((p, idx) => {
            if (!p.isBlank && (idx === this.data.currentIndex || !p.processedPath)) pendingIndices.push(idx);
        });
        this.cancelRequested = false;
        this.startProcessing('图片正在处理...', 15);
        try {
            for (let i = 0; i < pendingIndices.length; i += 1) {
                const idx = pendingIndices[i];
                const target = pages[idx];
                const processed = await scanPages.processPage(target, () => this.cancelRequested);
                if (this.cancelRequested) {
                    this.stopProcessing();
                    return;
                }
                pages[idx] = Object.assign({}, target, {
                    processedPath: processed.path,
                    processedWidth: processed.width,
                    processedHeight: processed.height,
                    displayPath: processed.path,
                });
                const pct = Math.min(98, Math.round(((i + 1) / pendingIndices.length) * 85) + 12);
                this.setData({ processingPercent: pct });
            }
            this.setData({ processingPercent: 100 });
            this.newScan = false;
            this.syncPages(pages, this.data.currentIndex);
            this.stopProcessing();
            this.onExitEditMode();
        } catch (error) {
            this.stopProcessing();
            if (!this.cancelRequested && (!error || !error.cancelled)) {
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

    onHide() {
        if (this.objectDrag) this.onObjectCancel();
    },

    onUnload() {
        clearInterval(this.edgeTimer);
        this.objectDrag = null;
        this.unloaded = true;
        this.cancelRequested = true;
        this.stopProgressTimer();
    },

    /* ====== Export / Share ====== */
    async requestExportAccess() {
        return { completed: true };
    },

    async buildCurrentPdf() {
        await auth.requireLogin({ type: 'tab', url: '/pages/files/files' });
        this.cancelRequested = false;
        this.startProcessing('图片正在处理...', 12);
        const total = this.data.pages.length;
        const processed = await scanPages.processPages(
            this.data.pages,
            this.data.sheets,
            (current) => {
                const percent = Math.min(82, Math.round((current / total) * 75) + 10);
                this.setData({
                    processingPercent: percent,
                    processingText: '图片正在处理 (' + current + '/' + total + ')...',
                });
            },
            () => this.cancelRequested,
            this.data.placedStampsBySheet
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
            duhuiOptions: { scanSheets: true, paperWidthMm: this.data.sheets[0].paperWidthMm },
        });
        const first = converted.files[0];
        if (!first) throw new Error('云端未返回 PDF 文件');
        await filesStore.addFile({
            name: first.name,
            filePath: first.filePath,
            type: 'pdf',
            pages: processed.length,
            category: '文档扫描',
        });
        this.setData({ processingPercent: 100 });
        this.stopProcessing();
        return {
            filePath: first.filePath,
            name: first.name,
            pages: processed.length,
            projectPages: processed.map(function (page) {
                return { path: page.path, width: page.width, height: page.height };
            }),
        };
    },

    onDownloadTap() {
        if (this.data.processing || !this.data.pages.length) return;
        this.setData({
            exportSheetVisible: true,
            collageSheetVisible: false,
            layoutSheetVisible: false,
            previewSheetVisible: false,
            editSheetVisible: false,
        });
    },

    onAddWatermark() {
        const sheetIndex = this.data.sheetIndex;
        wx.showModal({
            title: '添加水印', editable: true, placeholderText: '请输入水印文字（最多 15 字）',
            success: async res => {
                if (!res.confirm) return;
                const text = Array.from(String(res.content || '').trim()).slice(0, 15).join('');
                if (!text) return wx.showToast({ title: '请输入水印文字', icon: 'none' });
                try {
                    const mark = await scanPages.createWatermark(text);
                    if (this.unloaded) return;
                    const sheet = this.data.sheets[sheetIndex];
                    const wPct = Math.min(75, Math.max(24, mark.ratio * 6));
                    const hPct = wPct * sheet.width / sheet.height / mark.ratio;
                    this.placeOverlay({ path: mark.path, sheetIndex, kind: 'watermark', angle: -25,
                        xPct: 50 - wPct / 2, yPct: 50 - hPct / 2, wPct, hPct });
                } catch (error) {
                    wx.showToast({ title: '水印生成失败，请重试', icon: 'none' });
                }
            },
        });
    },

    onPreviewFullPdf() {
        this.onSelectPreviewMode({ currentTarget: { dataset: { mode: 'wechat' } } });
    },

    onExportSheetAction(event) {
        const action = event && event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.action;
        this.setData({ exportSheetVisible: false });
        if (action === 'preview-pdf') this.onPreviewFullPdf();
        else if (action === 'share-pdf') this.onShareDocument();
        else if (action === 'pdf') this.onExportPdf();
        else if (action === 'jpg') this.onExportImage();
        else if (action === 'long-jpg') this.onExportImage(true);
        else if (action === 'to-word' || action === 'to-excel' || action === 'compress') {
            this.onEditSheetAction({ currentTarget: { dataset: { action } } });
        }
    },

    async onExportPdf() {
        if (this.data.processing || !this.data.pages.length) return;
        try {
            await this.requestExportAccess();
            const output = await this.buildCurrentPdf();
            await scanProjects.saveProject(output.name, {
                docTitle: this.data.docTitle,
                pages: output.projectPages || [],
            });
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

    async onExportImage(long = false) {
        if (this.data.processing || !this.data.currentPage) return;
        let temporaryPath;
        try {
            await this.requestExportAccess();
            this.cancelRequested = false;
            this.startProcessing('图片正在处理...', 25);
            const sheets = long ? this.data.sheets : [this.data.sheets[this.data.sheetIndex]];
            const stamps = long ? this.data.placedStampsBySheet : [this.data.placedStampsBySheet[this.data.sheetIndex] || []];
            const rendered = await scanPages.processPages(this.data.pages, sheets, null, () => this.cancelRequested, stamps);
            if (this.cancelRequested) return;
            let page = rendered[0];
            if (long) {
                this.setData({ processingText: '正在合成长图…' });
                page = await pdfClient.longImage(rendered);
                temporaryPath = page.path;
            }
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
        } finally {
            if (temporaryPath) wx.getFileSystemManager().unlink({ filePath: temporaryPath, fail() {} });
        }
    },

    /* ====== Interactive Canvas Item Drag / Scale / Rotate / Snap Guides ====== */
    onTapBlankSheet(event) {
        const sheetIndex = Number(event.currentTarget.dataset.sheet);
        const sheet = this.data.sheets[sheetIndex];
        if (!sheet || this.objectDrag) return;
        this.setData({ selectedCanvasItem: -1, selectedStampUid: '', sheetIndex,
            currentIndex: sheet.first, currentPage: this.data.pages[sheet.first] });
    },

    onSelectCanvasItem(event) {
        if (!this.data.isCollageActive && !this.data.collageSheetVisible) return;
        const index = Number(event.currentTarget.dataset.index);
        if (!this.data.pages[index]) return;
        this.setData({ selectedCanvasItem: index, selectedStampUid: '', sheetIndex: Number(event.currentTarget.dataset.sheet),
            currentIndex: index, currentPage: this.data.pages[index] });
    },

    onObjectStart(event) {
        const touch = event.touches[0];
        if (!touch || this.objectDrag || this.data.processing) return;
        const { uid, action = 'move' } = event.currentTarget.dataset;
        const sheetIdx = Number(event.currentTarget.dataset.sheet);
        const index = Number(event.currentTarget.dataset.index);
        const sheet = this.data.sheets[sheetIdx];
        if (!sheet || (uid ? this.data.selectedStampUid !== uid : this.data.selectedCanvasItem !== index)) return;
        const list = uid ? this.data.placedStampsBySheet[sheetIdx] : sheet.items;
        const slot = list.findIndex(item => uid ? item.uid === uid : item.index === index);
        if (slot < 0) return;
        const item = list[slot];
        const drag = {
            action, uid, index, sheetIdx, target: sheetIdx, cross: !!item.isCrossPage,
            start: { clientX: touch.clientX, clientY: touch.clientY },
            box: uid ? item : gestures.imageBox(item, sheet),
            path: uid ? 'placedStampsBySheet[' + sheetIdx + '][' + slot + '].style'
                : 'sheets[' + sheetIdx + '].items[' + slot + '].style',
            initialStyle: item.style,
        };
        this.objectDrag = drag;
        this.setData({ scrollTarget: '', dragSheet: sheetIdx });
        const query = wx.createSelectorQuery();
        query.select('.preview-stage').boundingClientRect();
        query.selectAll('.doc-sheet-card').boundingClientRect();
        query.select('.preview-stage').scrollOffset();
        query.exec(([stage, rects, offset]) => {
            if (this.objectDrag !== drag) return;
            if (!stage || !offset || !rects || !rects[sheetIdx]) return this.onObjectCancel();
            drag.rects = rects;
            drag.stage = stage;
            drag.scrollStart = this.scrollTop = offset.scrollTop;
            this.setData({ dragScrollTop: offset.scrollTop });
            const last = rects[rects.length - 1];
            drag.maxScroll = Math.max(0, last.top + last.height - stage.top + offset.scrollTop - stage.height);
            if (drag.moved) this.renderObjectDrag();
            if (drag.ended) this.onObjectEnd();
        });
    },

    onObjectMove(event) {
        const drag = this.objectDrag;
        const touch = event.touches[0];
        if (!drag || !touch || drag.ended) return;
        if (!drag.moved && Math.hypot(touch.clientX - drag.start.clientX, touch.clientY - drag.start.clientY) < 3) return;
        drag.moved = true;
        drag.point = { clientX: touch.clientX, clientY: touch.clientY };
        if (drag.rects) this.renderObjectDrag();
    },

    renderObjectDrag() {
        const drag = this.objectDrag;
        const rect = drag.rects[drag.sheetIdx];
        const delta = this.scrollTop - drag.scrollStart;
        let patch = {};
        let preview;
        if (drag.cross) {
            const y = drag.box.yPct + (drag.point.clientY - drag.start.clientY) * 100 / rect.height;
            drag.result = { ...drag.box, yPct: Math.max(0, Math.min(100 - drag.box.hPct, y)) };
            preview = drag.result;
        } else if (drag.action === 'move') {
            const moved = gestures.moveBox(drag, drag.point, delta, this.data.sheets);
            drag.target = moved.target;
            drag.result = moved.result;
            preview = moved.preview;
            patch = moved.guides;
            this.updateDragScroll(drag);
        } else {
            drag.result = gestures.transformBox(drag.box, rect, drag.start, drag.point, drag.action);
            preview = drag.result;
        }
        patch[drag.path] = gestures.boxStyle(preview);
        this.setData(patch);
    },

    updateDragScroll(drag) {
        const y = drag.point.clientY - drag.stage.top;
        drag.direction = y < 44 ? -1 : y > drag.stage.height - 44 ? 1 : 0;
        if (!drag.direction) {
            clearInterval(this.edgeTimer);
            this.edgeTimer = null;
            return;
        }
        if (this.edgeTimer) return;
        this.edgeTimer = setInterval(() => {
            if (this.objectDrag !== drag) return;
            const top = Math.min(drag.maxScroll, Math.max(0, this.scrollTop + 10 * drag.direction));
            if (top !== this.scrollTop) this.setData({ dragScrollTop: top });
        }, 24);
    },

    onObjectCancel() {
        this.onObjectEnd(null, true);
    },

    onObjectEnd(event, cancelled = false) {
        const drag = this.objectDrag;
        if (!drag) return;
        if (!cancelled && event && event.changedTouches && event.changedTouches.length) {
            this.onObjectMove({ touches: event.changedTouches });
        }
        if (!cancelled && drag.moved && !drag.rects) {
            drag.ended = true;
            return;
        }
        clearInterval(this.edgeTimer);
        this.edgeTimer = null;
        this.objectDrag = null;
        const patch = { dragSheet: -1, snapGuideSheet: -1, snapGuideV: '', snapGuideH: '' };
        if (!drag.moved && drag.action === 'rotate') {
            drag.result = { ...drag.box, angle: ((drag.box.angle || 0) + 90) % 360 };
        }
        if (cancelled || !drag.result) {
            this.setData({ ...patch, [drag.path]: drag.initialStyle });
            return;
        }
        const { xPct, yPct, wPct, hPct, angle } = drag.result;
        const box = { xPct, yPct, wPct, hPct, angle: angle || 0 };
        if (drag.uid) {
            const placedStamps = this.data.placedStamps.map(st => st.uid === drag.uid ?
                { ...st, ...box, sheetIndex: drag.target } : st);
            const crossPageStamp = drag.cross ? { ...this.data.crossPageStamp, yPct } : this.data.crossPageStamp;
            const placedStampsBySheet = this.computePlacedStampsBySheet(this.data.sheets, placedStamps, crossPageStamp);
            const first = this.data.sheets[drag.target].first;
            this.setData({ ...patch, placedStamps, crossPageStamp, placedStampsBySheet, sheetIndex: drag.target,
                currentIndex: first, currentPage: this.data.pages[first] });
            return;
        }
        let pages = this.data.pages.slice();
        let index = drag.index;
        if (drag.target !== drag.sheetIdx) {
            const id = pages[index].id;
            pages = gestures.moveImage(pages, this.data.sheets, index, drag.target, box);
            index = pages.findIndex(page => page.id === id);
        } else {
            pages[index] = { ...pages[index], canvasBox: box };
        }
        this.syncPages(pages, index, { ...patch, selectedCanvasItem: index });
    },

    onDeleteCanvasItem(event) {
        const index = Number(event.currentTarget.dataset.index);
        if (!Number.isFinite(index)) return;
        if (this.data.pages.length <= 1) {
            wx.showToast({ title: '至少保留 1 页', icon: 'none' });
            return;
        }
        const pages = gestures.moveImage(this.data.pages, this.data.sheets, index, -1);
        this.syncPages(pages, Math.min(index, pages.length - 1), { selectedCanvasItem: -1 });
    },

    /* ====== Electronic Stamps, Signature Pad & Cross-Page Seal (骑缝章) ====== */
    computePlacedStampsBySheet(sheets, placedStamps, crossPageStamp) {
        const total = sheets.length;
        const result = sheets.map(() => []);
        (placedStamps || []).forEach(st => {
            if (st.sheetIndex >= 0 && st.sheetIndex < total) {
                result[st.sheetIndex].push(Object.assign({}, st, {
                    isCrossPage: false,
                    style: gestures.boxStyle(st),
                }));
            }
        });
        if (crossPageStamp && total > 0) {
            const hPct = crossPageStamp.sizePct || 16;

            const topPct = crossPageStamp.yPct ?? 42;
            for (let i = 0; i < total; i += 1) {
                const sliceWPct = (hPct * sheets[i].height / sheets[i].width) / total;
                result[i].push({
                    uid: 'cross-' + i,
                    path: crossPageStamp.path,
                    sheetIndex: i,
                    isCrossPage: true,
                    sliceIndex: i,
                    sliceTotal: total,
                    xPct: 100 - sliceWPct,
                    yPct: topPct,
                    wPct: sliceWPct,
                    hPct,
                    style: 'left:' + (100 - sliceWPct).toFixed(2) + '%;top:' + topPct.toFixed(2) + '%;width:' + sliceWPct.toFixed(2) + '%;height:' + hPct.toFixed(2) + '%;',
                    sliceImgStyle: 'width:' + (total * 100) + '%;height:100%;left:-' + (i * 100) + '%;',
                });
            }
        }
        return result;
    },

    onOpenStampSheet() {
        if (this.data.processing) return;
        this.setData({
            stampSheetVisible: true,
            collageSheetVisible: false,
            layoutSheetVisible: false,
            previewSheetVisible: false,
            editSheetVisible: false,
            exportSheetVisible: false,
            customStamps: stampStore.listStamps(),
        });
    },

    onOpenSignaturePage() {
        this.setData({ stampSheetVisible: false });
        wx.navigateTo({ url: '/pages/signature/signature' });
    },

    onImportStampImage() {
        wx.chooseMedia({
            count: 1,
            mediaType: ['image'],
            sourceType: ['album'],
            sizeType: ['original'],
            success: async (res) => {
                const file = res && res.tempFiles && res.tempFiles[0];
                if (!file || !file.tempFilePath) return;
                try {
                    const saved = await stampStore.saveStamp({
                        name: '导入印章',
                        kind: 'image',
                        tempFilePath: file.tempFilePath,
                    });
                    this.setData({ customStamps: stampStore.listStamps() });
                    if (saved && saved.id) {
                        this.onPlaceStampCurrent({ currentTarget: { dataset: { id: saved.id } } });
                    }
                    wx.showToast({ title: '已导入并添加', icon: 'success' });
                } catch (error) {
                    wx.showToast({ title: (error && error.message) || '导入失败', icon: 'none' });
                }
            },
        });
    },

    onRemoveCustomStamp(event) {
        const id = event.currentTarget.dataset.id;
        stampStore.removeStamp(id);
        this.setData({ customStamps: stampStore.listStamps() });
    },

    onPlaceStampCurrent(event) {
        const id = event.currentTarget.dataset.id;
        const item = this.data.customStamps.find(s => s.id === id);
        if (!item) return;
        const isSign = item.kind === 'signature';
        this.placeOverlay({
            path: item.path,
            sheetIndex: this.data.sheetIndex,
            xPct: isSign ? 56 : 64,
            yPct: isSign ? 72 : 68,
            wPct: isSign ? 32 : 24,
            hPct: isSign ? 14 : 18,
        });
    },

    placeOverlay(overlay) {
        this.overlaySequence = (this.overlaySequence || 0) + 1;
        const uid = 'placed-' + this.overlaySequence;
        const nextPlaced = this.data.placedStamps.concat({ uid, angle: 0, ...overlay });
        const placedStampsBySheet = this.computePlacedStampsBySheet(this.data.sheets, nextPlaced, this.data.crossPageStamp);
        this.setData({
            placedStamps: nextPlaced,
            placedStampsBySheet,
            selectedStampUid: uid,
            selectedCanvasItem: -1,
            stampSheetVisible: false,
        });
    },

    onPlaceCrossPageStamp(event) {
        const id = event.currentTarget.dataset.id;
        const item = this.data.customStamps.find(s => s.id === id);
        if (!item) return;
        const cross = { path: item.path, yPct: 42, sizePct: 16 };
        const placedStampsBySheet = this.computePlacedStampsBySheet(this.data.sheets, this.data.placedStamps, cross);
        this.setData({
            crossPageStamp: cross,
            placedStampsBySheet,
            stampSheetVisible: false,
        });
        wx.showToast({ title: '已为全部 ' + this.data.sheets.length + ' 页加盖骑缝章', icon: 'none' });
    },

    onClearCrossPageStamp() {
        const placedStampsBySheet = this.computePlacedStampsBySheet(this.data.sheets, this.data.placedStamps, null);
        this.setData({ crossPageStamp: null, placedStampsBySheet });
    },

    onSelectStamp(event) {
        const uid = event.currentTarget.dataset.uid;
        const sheetIndex = Number(event.currentTarget.dataset.sheet);
        const first = this.data.sheets[sheetIndex].first;
        this.setData({ selectedStampUid: uid, selectedCanvasItem: -1, sheetIndex,
            currentIndex: first, currentPage: this.data.pages[first] });
    },

    onDeleteStamp(event) {
        const uid = event.currentTarget.dataset.uid;
        if (String(uid).startsWith('cross-')) {
            this.onClearCrossPageStamp();
            this.setData({ selectedStampUid: '' });
            return;
        }
        const nextPlaced = this.data.placedStamps.filter(s => s.uid !== uid);
        const placedStampsBySheet = this.computePlacedStampsBySheet(this.data.sheets, nextPlaced, this.data.crossPageStamp);
        this.setData({ placedStamps: nextPlaced, placedStampsBySheet, selectedStampUid: '' });
    },


});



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

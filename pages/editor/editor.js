const auth = require('../../utils/auth');
const config = require('../../utils/config');
const convertQueue = require('../../utils/convert-queue');
const filesStore = require('../../utils/files');
const fileFilter = require('../../utils/file-filter');
const scanPages = require('../../utils/scan-pages');
const documentScan = require('../../utils/document-scan');
const pdfClient = require('../../utils/pdf-client');
const wallet = require('../../utils/wallet');

const EDIT_ACTIONS = [
    { key: 'to-word', label: '转 Word', icon: '/assets/icons/edit-word.svg' },
    { key: 'to-excel', label: '转 Excel', icon: '/assets/icons/edit-excel.svg' },
    { key: 'crop', label: '切边与滤镜', icon: '/assets/icons/edit-crop.svg' },
    { key: 'watermark', label: '添加水印', icon: '/assets/icons/edit-watermark.svg' },
    { key: 'compress', label: 'PDF 压缩', icon: '/assets/icons/edit-compress.svg' },
    { key: 'pages', label: '页面调整', icon: '/assets/icons/edit-pages.svg' },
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
        layoutModes: scanPages.LAYOUT_MODES,
        editActions: EDIT_ACTIONS,
        layoutSheetVisible: false,
        previewSheetVisible: false,
        editSheetVisible: false,
        exportSheetVisible: false,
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
        const paths = (getApp().globalData.pendingPages || []).slice(0, singleScan ? 1 : config.MAX_SCAN_PAGES);
        this.setData({ singleScan });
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
            if (this.data.singleScan) {
                additions[0].detectedCorners = await scanPages.detectDocument(additions[0]);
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
        const sheets = scanPages.layoutPages(decorated, activeLayout);
        const sheetIndex = sheets.findIndex(sheet => sheet.items.some(item => item.index === safeIndex));
        this.setData({
            sheets,
            sheetIndex,
            pages: decorated,
            currentIndex: safeIndex,
            currentPage: decorated[safeIndex] || null,
        });
    },

    onNavigateBack() {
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
            if (!all && (index < sheet.first || index >= sheet.first + sheet.items.length)) return page;
            return { ...page, margins: { ...margins } };
        });
    },

    previewMargins(margins) {
        const activeLayout = this.data.layoutMode || (this.data.combine ? 'a4-combine' : 'source');
        const sheets = scanPages.layoutPages(this.pagesWithMargins(margins, false), activeLayout);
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
        this.setData({
            layoutSheetVisible: false,
            previewSheetVisible: false,
            editSheetVisible: false,
            exportSheetVisible: false,
        });
    },

    onOpenLayoutSheet() {
        if (this.data.processing) return;
        this.setData({
            layoutSheetVisible: true,
            previewSheetVisible: false,
            editSheetVisible: false,
            exportSheetVisible: false,
        });
    },

    onSelectLayoutMode(event) {
        const key = event.currentTarget.dataset.mode;
        const preset = scanPages.resolveLayoutMode(key);
        this.setData({
            layoutMode: preset.key,
            layoutModeLabel: preset.label,
            combine: !!preset.combine,
            layoutSheetVisible: false,
        });
        this.syncPages(this.data.pages, this.data.currentIndex);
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

    onSelectPreviewMode(event) {
        const mode = event.currentTarget.dataset.mode;
        this.setData({ previewSheetVisible: false });
        if (mode === 'wechat') {
            if (!this.data.pages.length) return;
            const current = (this.data.currentPage && this.data.currentPage.displayPath)
                || this.data.pages[0].displayPath;
            wx.previewImage({
                current,
                urls: this.data.pages.map(function (page) { return page.displayPath; }),
            });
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
                () => this.cancelRequested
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
        if (this.data.pages.length === 1) {
            wx.showToast({ title: '至少保留一张图片', icon: 'none' });
            return;
        }
        const index = Number(event.currentTarget.dataset.index);
        const pages = this.data.pages.filter(function (item, idx) { return idx !== index; });
        this.syncPages(pages, Math.max(0, index - 1));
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
            urls: this.data.pages.map(function (page) { return page.displayPath; }),
        });
    },

    onAddPages() {
        if (this.data.pages.length >= config.MAX_SCAN_PAGES) {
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
        const remaining = config.MAX_SCAN_PAGES - this.data.pages.length;
        if (remaining <= 0) return;
        const count = this.data.singleScan ? 1 : Math.min(9, remaining);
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
        const filterObj = FILTERS.find(function (item) { return item.key === page.filter; }) || FILTERS[1];
        this.cropStageRect = null;
        this.dragState = null;
        this.setData({
            editMode: true,
            draftFilter: filterObj.key,
            draftFilterStyle: filterObj.style,
            draftRotation: Number(page.rotation) || 0,
            draftCorners: page.corners || page.detectedCorners || documentScan.FULL,
            imageStyle: '',
            photoReady: false,
            cropLines: [],
        }, () => this.measureCropStage());
        this.syncStatusBarColor(true);
    },

    onExitEditMode() {
        if (this.newScan) {
            this.newScan = false;
            if (this.data.pages.length === 1) return this.onNavigateBack();
            this.syncPages(this.data.pages.slice(0, -1), this.data.pages.length - 2);
        }
        this.setData({ editMode: false }, () => this.focusSheet());
        this.syncStatusBarColor(false);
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
        wx.createSelectorQuery().select('#cropStageBox').boundingClientRect(rect => {
            if (ticket !== this.layoutTicket || this.unloaded || !this.data.editMode) return;
            const { currentPage, draftRotation } = this.data;
            if (!rect || !rect.width || !rect.height || !currentPage) return;
            const sideways = draftRotation % 180 !== 0;
            const scale = Math.min(
                (sideways ? rect.height : rect.width) / currentPage.width,
                (sideways ? rect.width : rect.height) / currentPage.height
            );
            const width = currentPage.width * scale, height = currentPage.height * scale;
            this.cropStageRect = { width, height };
            const imageStyle = 'width:' + width + 'px;height:' + height + 'px;transform:rotate(' + draftRotation + 'deg);';
            this.updateCorners(this.data.draftCorners, { imageStyle });
        }).exec();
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

    async onSaveEditPage() {
        if (this.data.processing || !this.data.currentPage || !this.data.photoReady) return;
        const page = Object.assign({}, this.data.currentPage, {
            filter: this.data.draftFilter,
            rotation: this.data.draftRotation,
            corners: this.data.draftCorners,
        });
        this.cancelRequested = false;
        this.startProcessing('图片正在处理...', 18);
        try {
            const processed = await scanPages.processPage(page, () => this.cancelRequested);
            if (this.cancelRequested) {
                this.stopProcessing();
                return;
            }
            this.setData({ processingPercent: 100 });
            const pages = this.data.pages.slice();
            pages[this.data.currentIndex] = Object.assign({}, page, {
                processedPath: processed.path,
                processedWidth: processed.width,
                processedHeight: processed.height,
                displayPath: processed.path,
            });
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

    onUnload() {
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
        const activePreset = scanPages.resolveLayoutMode(this.data.layoutMode || (this.data.combine ? 'a4-combine' : 'source'));
        const converted = await pdfClient.convertMany(uploadFiles, {
            name: safeDocBaseName(this.data.docTitle),
            title: safeDocBaseName(this.data.docTitle),
            category: '文档扫描',
            sourceFormat: 'jpg',
            outputFormat: 'pdf',
            duhuiOptions: { scanSheets: true, paperWidthMm: activePreset.paper.width },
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
        if (this.data.processing || !this.data.pages.length) return;
        this.setData({
            exportSheetVisible: true,
            layoutSheetVisible: false,
            previewSheetVisible: false,
            editSheetVisible: false,
        });
    },

    onExportSheetAction(event) {
        const action = event && event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.action;
        this.setData({ exportSheetVisible: false });
        if (action === 'pdf') this.onExportPdf();
        else if (action === 'jpg') this.onExportImage();
        else if (action === 'long-jpg') this.onExportImage(true);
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
            const rendered = await scanPages.processPages(this.data.pages, sheets, null, () => this.cancelRequested);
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

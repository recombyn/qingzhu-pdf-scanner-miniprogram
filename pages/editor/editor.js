const auth = require('../../utils/core/auth');
const config = require('../../utils/core/config');
const convertQueue = require('../../utils/files/convert-queue');
const filesStore = require('../../utils/files/files');
const fileFilter = require('../../utils/files/file-filter');
const gestures = require('../../utils/editor/sheet-gestures');
const scanPages = require('../../utils/files/scan-pages');
const documentScan = require('../../utils/files/document-scan');
const pdfClient = require('../../utils/pdf/pdf-client');
const profileApi = require('../../utils/core/profile');
const wallet = require('../../utils/wallet/wallet');
const stampStore = require('../../utils/editor/stamp-store');
const scanProjects = require('../../utils/files/scan-projects');
const orderApi = require('../../utils/wallet/order-api');

const EDIT_ACTIONS = [
    { key: 'to-word', label: '转 Word', icon: '/assets/icons/edit-word.svg' },
    { key: 'to-excel', label: '转 Excel', icon: '/assets/icons/edit-excel.svg' },
    { key: 'crop', label: '切边与滤镜', icon: '/assets/icons/edit-crop.svg' },
    { key: 'stamp', label: '电子签章 / 骑缝章', icon: '/assets/icons/edit-stamp.svg' },
    { key: 'watermark', label: '添加水印', icon: '/assets/icons/edit-watermark.svg' },
    { key: 'compress', label: 'PDF 压缩', icon: '/assets/icons/edit-compress.svg' },
];

const CONVERT_ACTIONS = [
    { key: 'to-word', label: 'PDF 转 Word', icon: '/assets/icons/mono-card-pdf-word.svg' },
    { key: 'to-excel', label: 'PDF 转 Excel', icon: '/assets/icons/mono-card-pdf-excel.svg' },
    { key: 'compress', label: 'PDF 压缩', icon: '/assets/icons/mono-card-pdf-compress.svg' },
    { key: 'watermark', label: '添加水印', icon: '/assets/icons/mono-card-watermark.svg' },
];

const TEXT_FONTS = [
    { key: 'sans', label: '默认字体', css: 'sans-serif' },
    { key: 'hei', label: '黑体', css: '"PingFang SC", "Microsoft YaHei", sans-serif' },
    { key: 'song', label: '宋体', css: '"Songti SC", "SimSun", serif' },
    { key: 'kai', label: '楷体', css: '"Kaiti SC", "KaiTi", serif' },
    { key: 'fangsong', label: '仿宋', css: '"STFangsong", "FangSong", serif' },
    { key: 'yuan', label: '圆体', css: '"Yuanti SC", "YouYuan", "Hiragino Maru Gothic ProN", sans-serif' },
    { key: 'lishu', label: '隶书', css: '"Baoli SC", "LiSu", serif' },
    { key: 'mono', label: '等宽体', css: '"SF Mono", "Menlo", "Consolas", monospace' },
];

const TEXT_COLORS = [
    { key: 'black', label: '黑色', value: '#111815' },
    { key: 'white', label: '白色', value: '#FFFFFF' },
    { key: 'red', label: '红色', value: '#D93025' },
    { key: 'blue', label: '蓝色', value: '#2563EB' },
    { key: 'green', label: '绿色', value: '#20866E' },
    { key: 'gray', label: '灰色', value: '#66756D' },
];

const TEXT_BACKGROUNDS = [
    { key: 'transparent', label: '透明', value: 'transparent' },
    { key: 'white', label: '白色', value: '#FFFFFF' },
    { key: 'yellow', label: '浅黄', value: '#FFF3B0' },
    { key: 'blue', label: '浅蓝', value: '#DCEEFF' },
    { key: 'green', label: '浅绿', value: '#DFF5EA' },
    { key: 'dark', label: '深灰', value: '#333333' },
];

const TEXT_SIZES = [
    { key: 'small', label: '小号', value: 4, pt: 16 },
    { key: 'medium', label: '中号', value: 5.5, pt: 22 },
    { key: 'large', label: '大号', value: 7.5, pt: 30 },
];
const SHAPE_TYPES = [
    { key: 'rect', label: '矩形', icon: '/assets/icons/shape-rect.svg' },
    { key: 'circle', label: '圆形', icon: '/assets/icons/shape-circle.svg' },
    { key: 'arrow', label: '箭头', icon: '/assets/icons/shape-arrow.svg' },
    { key: 'line', label: '直线', icon: '/assets/icons/shape-line.svg' },
];
const ANNOTATION_COLORS = ['#E53935', '#111815', '#1E73D8', '#20866E', '#F59E0B', '#FFFFFF'];
const STROKE_WIDTH_OPTIONS = [
    { key: 'thin', label: '细', dotClass: 'sm', shapePct: 0.45, borderRpx: 4, brushPct: 0.6 },
    { key: 'medium', label: '中', dotClass: 'md', shapePct: 0.75, borderRpx: 6, brushPct: 1.1 },
    { key: 'thick', label: '粗', dotClass: 'lg', shapePct: 1.2, borderRpx: 10, brushPct: 1.9 },
];
const MOSAIC_SIZE_OPTIONS = [
    { key: 'small', label: '小', dotClass: 'sm', blockPct: 1.6, brushPct: 3.6 },
    { key: 'medium', label: '中', dotClass: 'md', blockPct: 2.4, brushPct: 5.2 },
    { key: 'large', label: '大', dotClass: 'lg', blockPct: 3.6, brushPct: 7.5 },
];
const TEXT_SIZE_PT_MIN = 10;
const TEXT_SIZE_PT_MAX = 60;
function clampTextSizePt(pt) {
    const n = Math.round(Number(pt));
    if (!Number.isFinite(n)) return 22;
    return Math.max(TEXT_SIZE_PT_MIN, Math.min(TEXT_SIZE_PT_MAX, n));
}
function textSizePtToValue(pt) {
    return Math.round((clampTextSizePt(pt) / 4) * 100) / 100;
}
function textSizeValueToPt(val) {
    const n = Number(val);
    if (!Number.isFinite(n) || n <= 0) return 22;
    return clampTextSizePt(n * 4);
}

function normalizeHexColor(value) {
    let raw = String(value == null ? '' : value).trim();
    if (raw.charAt(0) === '#') raw = raw.slice(1);
    if (!/^(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(raw)) return '';
    let hex = raw.toUpperCase();
    if (hex.length === 3) {
        hex = hex.split('').map(function (char) { return char + char; }).join('');
    }
    return '#' + hex;
}

const FILTERS = [
    { key: 'original', label: '原图', style: 'none' },
    { key: 'enhance', label: '增强并锐化', style: 'brightness(1.06) contrast(1.22) saturate(1.08)' },
    { key: 'shadow', label: '去阴影', style: 'brightness(1.12) contrast(1.16)' },
    { key: 'bw', label: '黑白', style: 'grayscale(1) contrast(1.75) brightness(1.08)' },
    { key: 'brighten', label: '增亮', style: 'brightness(1.18) contrast(1.05)' },
    { key: 'gray', label: '灰度', style: 'grayscale(1) contrast(1.08)' },
];

function buildPdfCacheKey(data) {
    try {
        return JSON.stringify([
            data.docTitle,
            data.pages,
            data.sheets,
            data.placedStampsBySheet,
            data.placedTextsBySheet,
            data.placedShapesBySheet,
            data.placedStrokes,
            data.placedMosaics,
        ]);
    } catch (error) {
        return '';
    }
}

function safeShareFileName(name) {
    const base = String(name || '').trim() || '青竹扫描文档.pdf';
    return /\.pdf$/i.test(base) ? base : base + '.pdf';
}

function shareFailureMessage(error) {
    const msg = String(error && error.errMsg || '');
    if (/cancel/i.test(msg)) return '';
    if (/user TAP gesture/i.test(msg)) return '请点击「发送给好友」完成分享';
    if (/filePath is illegal|invalid path/i.test(msg)) return '文件路径异常，请重新生成后分享';
    return '文件分享失败';
}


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
        convertActions: CONVERT_ACTIONS,
        textFonts: TEXT_FONTS,
        textColors: TEXT_COLORS,
        textBackgrounds: TEXT_BACKGROUNDS,
        textSizes: TEXT_SIZES,
        textFontIndex: 1,
        textColorIndex: 0,
        textBackgroundIndex: 0,
        textCustomColor: '#111815',
        textCustomBackground: '#FFFFFF',
        eyedropperMode: false,
        eyedropperVisible: false,
        eyedropperTarget: '',
        eyedropperSampling: false,
        eyedropperSheetIndex: 0,
        eyedropperXPct: 50,
        eyedropperYPct: 50,
        eyedropperClientX: 0,
        eyedropperClientY: 0,
        eyedropperColor: '#111815',
        eyedropperCells: [],
        textSizeIndex: 1,
        textCustomSizePt: 22,
        textEditMode: false,
        textOptionType: '',
        annotationTool: '',
        shapeTypes: SHAPE_TYPES,
        annotationColors: ANNOTATION_COLORS,
        strokeWidthOptions: STROKE_WIDTH_OPTIONS,
        mosaicSizeOptions: MOSAIC_SIZE_OPTIONS,
        activeShapeType: 'rect',
        shapeColor: '#E53935',
        shapeWidthKey: 'medium',
        brushColor: '#E53935',
        brushWidthKey: 'medium',
        mosaicMode: 'brush',
        mosaicSizeKey: 'medium',
        placedShapes: [],
        placedShapesBySheet: [],
        selectedShapeUid: '',
        placedStrokes: [],
        placedStrokesBySheet: [],
        placedMosaics: [],
        placedMosaicsBySheet: [],
        selectedDrawUid: '',
        selectedDrawKind: '',
        sheetAnnotationImages: [],
        placedTexts: [],
        placedTextsBySheet: [],
        selectedTextUid: '',
        layoutSheetVisible: false,
        collageSheetVisible: false,
        convertSheetVisible: false,
        moreSheetVisible: false,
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
        pendingConvertActive: false,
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
        const app = getApp();
        if (projectMode && app && app.globalData) {
            const pendingProject = app.globalData.pendingScanProject;
            app.globalData.pendingScanProject = null;
            if (pendingProject && pendingProject.cloudFileId) {
                this.projectCloudFileId = pendingProject.cloudFileId;
            }
            if (pendingProject && Array.isArray(pendingProject.pages) && pendingProject.pages.length) {
                this.restoreProject(pendingProject);
                return;
            }
        }
        const paths = ((app && app.globalData && app.globalData.pendingPages) || []).slice(0, config.MAX_SCAN_PAGES);
        const openingCloudDoc = projectMode && Boolean(this.projectCloudFileId);
        if (openingCloudDoc) {
            this.restoringProject = true;
            this.openingExistingCloud = true;
        }
        this.setData({
            singleScan,
            customStamps: stampStore.listStamps(),
            editMode: projectMode ? false : this.data.editMode,
            ...(docTitle ? { docTitle } : {}),
        });
        const loaded = await this.appendImages(paths);
        if (openingCloudDoc) {
            this.restoringProject = false;
            this.openingExistingCloud = false;
            if (loaded) this.lastSyncedCloudKey = buildPdfCacheKey(this.data);
        }
        if (!loaded && !this.unloaded) this.onNavigateBack();
    },

    // 从文件列表/首页重新打开扫描工程时，恢复原图、页面尺寸、拼页与标注。
    restoreProject(record) {
        this.restoringProject = true;
        const stamp = Date.now();
        const sourcePages = Array.isArray(record.pages) ? record.pages : [];
        const pages = sourcePages.map(function (page, index) {
            return {
                id: 'page-' + stamp + '-' + index,
                width: Number(page.width) || 0,
                height: Number(page.height) || 0,
                sourcePath: page.sourcePath || '',
                processedPath: page.processedPath || '',
                processedWidth: Number(page.processedWidth) || 0,
                processedHeight: Number(page.processedHeight) || 0,
                filter: page.filter || 'enhance',
                rotation: Number(page.rotation) || 0,
                crop: page.crop || null,
                corners: page.corners || null,
                detectedCorners: page.detectedCorners || null,
                margins: page.margins || undefined,
                canvasBox: page.canvasBox || null,
                sheetGroup: page.sheetGroup || '',
                sheetRatio: page.sheetRatio == null ? undefined : page.sheetRatio,
                isBlank: !!page.isBlank,
                cloudAssetKey: page.cloudAssetKey || '',
            };
        }).filter(function (page) { return page.isBlank || page.sourcePath; });
        const state = record.state || {};
        const preset = scanPages.resolveLayoutMode(state.layoutMode || 'source');
        const fallbackTitle = String(record.name || '').replace(/\.[a-z0-9]+$/i, '');
        this.projectKey = record.name || '';
        this.projectAliases = Array.isArray(record.aliases) ? record.aliases.slice() : [];
        this.projectFileId = record.fileId || '';
        this.projectCloudFileId = record.cloudFileId
            || (/^[a-f0-9]{32}$/.test(String(record.fileId || '')) ? record.fileId : '');
        this._uploadedCloudAssets = new Set();
        if (this.projectCloudFileId) {
            const cid = this.projectCloudFileId;
            pages.forEach(p => { if (p && p.cloudAssetKey) this._uploadedCloudAssets.add(cid + ':' + p.cloudAssetKey); });
            (Array.isArray(state.placedStamps) ? state.placedStamps : []).forEach(st => {
                if (st && st.cloudAssetKey) this._uploadedCloudAssets.add(cid + ':' + st.cloudAssetKey);
            });
            if (state.crossPageStamp && state.crossPageStamp.cloudAssetKey) {
                this._uploadedCloudAssets.add(cid + ':' + state.crossPageStamp.cloudAssetKey);
            }
            (Array.isArray(state.placedStrokes) ? state.placedStrokes : []).forEach(sk => {
                if (sk && sk.cloudAssetKey) this._uploadedCloudAssets.add(cid + ':' + sk.cloudAssetKey);
            });
            (Array.isArray(state.placedMosaics) ? state.placedMosaics : []).forEach(ms => {
                if (ms && ms.cloudAssetKey) this._uploadedCloudAssets.add(cid + ':' + ms.cloudAssetKey);
            });
        }
        this.newScan = false;
        this.setData({
            docTitle: state.docTitle || record.docTitle || fallbackTitle || this.data.docTitle,
            editMode: false,
            singleScan: false,
            customStamps: stampStore.listStamps(),
            layoutMode: preset.key,
            layoutModeLabel: state.layoutModeLabel || preset.label,
            layoutSizeLabel: state.layoutSizeLabel || state.layoutModeLabel || preset.label,
            paperSize: state.paperSize || '',
            paperSizeLabel: state.paperSizeLabel || (state.paperSize ? String(state.paperSize).toUpperCase() : '原图'),
            isCollageActive: !!state.isCollageActive,
            collageActiveLabel: state.collageActiveLabel || '',
            combine: state.combine == null ? !!preset.combine : !!state.combine,
            placedStamps: Array.isArray(state.placedStamps) ? state.placedStamps : [],
            crossPageStamp: state.crossPageStamp || null,
            placedTexts: Array.isArray(state.placedTexts) ? state.placedTexts : [],
            placedShapes: Array.isArray(state.placedShapes) ? state.placedShapes : [],
            placedStrokes: Array.isArray(state.placedStrokes) ? state.placedStrokes : [],
            placedMosaics: Array.isArray(state.placedMosaics) ? state.placedMosaics : [],
            textFontIndex: Number.isInteger(state.textFontIndex) ? state.textFontIndex : 0,
            textColorIndex: Number.isInteger(state.textColorIndex) ? state.textColorIndex : 0,
            textBackgroundIndex: Number.isInteger(state.textBackgroundIndex) ? state.textBackgroundIndex : 0,
            textSizeIndex: Number.isInteger(state.textSizeIndex) ? state.textSizeIndex : 1,
            textCustomSizePt: clampTextSizePt(state.textCustomSizePt || ((TEXT_SIZES[state.textSizeIndex] || TEXT_SIZES[1]).pt)),
            textCustomColor: state.textCustomColor || '#111815',
            textCustomBackground: state.textCustomBackground || '#FFFFFF',
            textEditMode: false,
            previewMode: state.previewMode === 'grid' ? 'grid' : 'single',
        }, () => {
            this.restoringProject = false;
            if (!pages.length || this.unloaded) {
                this.onNavigateBack();
                return;
            }
            this.syncPages(pages, 0);
            if (this.projectCloudFileId || this.projectFileId) {
                const syncedKey = buildPdfCacheKey(this.data);
                this.lastSyncedCloudKey = syncedKey;
                try {
                    const localList = filesStore.listFiles ? filesStore.listFiles() : [];
                    const matched = localList.find(item => item && item.filePath && (
                        item.id === this.projectFileId
                        || (this.projectCloudFileId && item.cloudFileId === this.projectCloudFileId)
                        || (this.projectKey && item.name === this.projectKey)
                    ));
                    if (matched && matched.filePath) {
                        this.cachedPdf = {
                            key: syncedKey,
                            filePath: matched.filePath,
                            name: matched.name || safeShareFileName(this.data.docTitle),
                            size: Number(matched.size || 0),
                            fileId: this.projectCloudFileId || '',
                            localFileId: matched.id || this.projectFileId || '',
                        };
                    }
                } catch {
                    // ignore
                }
            }
            this.focusSheet();
        });
    },

    projectPagesSnapshot() {
        return (this.data.pages || []).map(function (page) {
            return {
                sourcePath: page.sourcePath || page.processedPath || '',
                processedPath: page.processedPath || '',
                path: page.processedPath || page.sourcePath || '',
                width: page.width,
                height: page.height,
                processedWidth: page.processedWidth,
                processedHeight: page.processedHeight,
                filter: page.filter || 'enhance',
                rotation: page.rotation || 0,
                crop: page.crop || null,
                corners: page.corners || null,
                detectedCorners: page.detectedCorners || null,
                margins: page.margins || null,
                canvasBox: page.canvasBox || null,
                sheetGroup: page.sheetGroup || '',
                sheetRatio: page.sheetRatio == null ? null : page.sheetRatio,
                isBlank: !!page.isBlank,
                cloudAssetKey: page.cloudAssetKey || '',
            };
        }).filter(function (page) { return page.isBlank || page.sourcePath; });
    },

    projectStateSnapshot() {
        const data = this.data;
        return {
            version: 2,
            docTitle: data.docTitle,
            layoutMode: data.layoutMode,
            layoutModeLabel: data.layoutModeLabel,
            layoutSizeLabel: data.layoutSizeLabel,
            paperSize: data.paperSize,
            paperSizeLabel: data.paperSizeLabel,
            isCollageActive: !!data.isCollageActive,
            collageActiveLabel: data.collageActiveLabel,
            combine: !!data.combine,
            previewMode: data.previewMode === 'grid' ? 'grid' : 'single',
            placedStamps: data.placedStamps || [],
            crossPageStamp: data.crossPageStamp || null,
            placedTexts: data.placedTexts || [],
            placedShapes: data.placedShapes || [],
            placedStrokes: data.placedStrokes || [],
            placedMosaics: data.placedMosaics || [],
            textFontIndex: data.textFontIndex,
            textColorIndex: data.textColorIndex,
            textBackgroundIndex: data.textBackgroundIndex,
            textSizeIndex: data.textSizeIndex,
            textCustomSizePt: data.textCustomSizePt,
            textCustomColor: data.textCustomColor,
            textCustomBackground: data.textCustomBackground,
        };
    },

    isEditorInteracting() {
        return Boolean(
            this.objectDrag
            || this._activeDraw
            || this._eyedropperDragging
            || this.data.eyedropperMode
            || this.data.editMode
            || this.data.processing
        );
    },

    scheduleProjectSave(delayMs = 2200) {
        if (this.unloaded || this.restoringProject || this.deletedDocument) return;
        if (!this.data.pages || !this.data.pages.length) return;
        // 单张扫描首次进入编辑态时还没确认裁切，暂不保存。
        if (this.data.singleScan && this.newScan) return;
        if (this.cloudAutoSaveTimer) clearTimeout(this.cloudAutoSaveTimer);
        this.cloudAutoSaveTimer = setTimeout(() => {
            this.cloudAutoSaveTimer = null;
            if (this.unloaded || this.deletedDocument) return;
            // 用户正在拖动、涂鸦、取色或裁切时推迟渲染上传，避免交互掉帧卡顿。
            if (this.isEditorInteracting()) {
                this.scheduleProjectSave(1200);
                return;
            }
            this.saveScanToCloud().catch(function (error) {
                console.warn('[editor] cloud auto save failed:', error && error.message);
            });
        }, delayMs);
    },

    flushProjectSave() {
        if (this.cloudAutoSaveTimer) {
            clearTimeout(this.cloudAutoSaveTimer);
            this.cloudAutoSaveTimer = null;
        }
        if (this.projectSaveTimer) {
            clearTimeout(this.projectSaveTimer);
            this.projectSaveTimer = null;
        }
        return Promise.resolve(null);
    },

    // 把当前可编辑工程（原图资源 + 标注/拼页状态）增量同步到云端，二次打开时所有标注仍可选中编辑。
    async syncCloudScanProject(fileId, docTitle, pagesSnapshot, stateSnapshot) {
        if (!fileId || !/^[a-f0-9]{32}$/.test(String(fileId)) || typeof orderApi.saveScanProject !== 'function') {
            return null;
        }
        if (!this._uploadedCloudAssets) this._uploadedCloudAssets = new Set();
        const uploaded = this._uploadedCloudAssets;
        const fs = typeof wx !== 'undefined' && typeof wx.getFileSystemManager === 'function'
            ? wx.getFileSystemManager()
            : null;
        const readBase64 = (filePath) => new Promise((resolve) => {
            if (!fs || !filePath || /^\/assets\//.test(String(filePath))) return resolve('');
            fs.readFile({
                filePath,
                encoding: 'base64',
                success(res) { resolve(res && res.data || ''); },
                fail() { resolve(''); },
            });
        });
        const guessExtAndType = (filePath, fallbackExt) => {
            const match = String(filePath || '').match(/\.([a-z0-9]{2,6})(?:$|[?#])/i);
            const ext = (match && match[1].toLowerCase()) || fallbackExt || 'jpg';
            const contentType = ext === 'png' ? 'image/png' : (ext === 'webp' ? 'image/webp' : 'image/jpeg');
            return { ext, contentType };
        };
        const assets = [];
        const queueAsset = async (key, filePath, fallbackExt) => {
            if (!key || !filePath || /^\/assets\//.test(String(filePath))) return;
            const cacheKey = fileId + ':' + key;
            if (uploaded.has(cacheKey)) return;
            const dataBase64 = await readBase64(filePath);
            if (!dataBase64) return;
            const { contentType } = guessExtAndType(filePath, fallbackExt);
            assets.push({ key, contentType, dataBase64 });
        };

        const serializedPages = [];
        for (let i = 0; i < (pagesSnapshot || []).length; i += 1) {
            const page = pagesSnapshot[i];
            if (!page) continue;
            if (page.isBlank) {
                serializedPages.push({
                    width: page.width,
                    height: page.height,
                    isBlank: true,
                    sheetGroup: page.sheetGroup || '',
                    sheetRatio: page.sheetRatio == null ? null : page.sheetRatio,
                });
                continue;
            }
            const srcPath = page.sourcePath || page.processedPath || page.path || '';
            const { ext } = guessExtAndType(srcPath, 'jpg');
            const assetKey = page.cloudAssetKey || ('p-' + String(page.id || i).replace(/[^a-zA-Z0-9_-]/g, '') + '.' + ext);
            page.cloudAssetKey = assetKey;
            if (this.data.pages && this.data.pages[i] && this.data.pages[i].id === page.id) {
                this.data.pages[i].cloudAssetKey = assetKey;
            }
            await queueAsset(assetKey, srcPath, ext);
            serializedPages.push({
                width: page.width,
                height: page.height,
                filter: page.filter || 'enhance',
                rotation: page.rotation || 0,
                crop: page.crop || null,
                corners: page.corners || null,
                detectedCorners: page.detectedCorners || null,
                margins: page.margins || null,
                canvasBox: page.canvasBox || null,
                sheetGroup: page.sheetGroup || '',
                sheetRatio: page.sheetRatio == null ? null : page.sheetRatio,
                isBlank: false,
                cloudAssetKey: assetKey,
            });
        }

        const serializedState = Object.assign({}, stateSnapshot || {});
        if (Array.isArray(serializedState.placedStamps)) {
            const nextStamps = [];
            for (let i = 0; i < serializedState.placedStamps.length; i += 1) {
                const st = Object.assign({}, serializedState.placedStamps[i]);
                if (st.path && !/^\/assets\//.test(String(st.path))) {
                    const { ext } = guessExtAndType(st.path, 'png');
                    const key = st.cloudAssetKey || ('st-' + String(st.uid || i).replace(/[^a-zA-Z0-9_-]/g, '') + '.' + ext);
                    st.cloudAssetKey = key;
                    await queueAsset(key, st.path, ext);
                }
                nextStamps.push(st);
            }
            serializedState.placedStamps = nextStamps;
        }
        if (serializedState.crossPageStamp && serializedState.crossPageStamp.path && !/^\/assets\//.test(String(serializedState.crossPageStamp.path))) {
            const cp = Object.assign({}, serializedState.crossPageStamp);
            const { ext } = guessExtAndType(cp.path, 'png');
            const key = cp.cloudAssetKey || ('cp-' + String(cp.uid || 'seal').replace(/[^a-zA-Z0-9_-]/g, '') + '.' + ext);
            cp.cloudAssetKey = key;
            await queueAsset(key, cp.path, ext);
            serializedState.crossPageStamp = cp;
        }
        if (Array.isArray(serializedState.placedStrokes)) {
            const nextStrokes = [];
            for (let i = 0; i < serializedState.placedStrokes.length; i += 1) {
                const sk = Object.assign({}, serializedState.placedStrokes[i]);
                if (sk.previewUrl) {
                    const key = sk.cloudAssetKey || ('sk-' + String(sk.uid || i).replace(/[^a-zA-Z0-9_-]/g, '') + '.png');
                    sk.cloudAssetKey = key;
                    await queueAsset(key, sk.previewUrl, 'png');
                }
                nextStrokes.push(sk);
            }
            serializedState.placedStrokes = nextStrokes;
        }
        if (Array.isArray(serializedState.placedMosaics)) {
            const nextMosaics = [];
            for (let i = 0; i < serializedState.placedMosaics.length; i += 1) {
                const ms = Object.assign({}, serializedState.placedMosaics[i]);
                if (ms.previewUrl) {
                    const key = ms.cloudAssetKey || ('ms-' + String(ms.uid || i).replace(/[^a-zA-Z0-9_-]/g, '') + '.png');
                    ms.cloudAssetKey = key;
                    await queueAsset(key, ms.previewUrl, 'png');
                }
                nextMosaics.push(ms);
            }
            serializedState.placedMosaics = nextMosaics;
        }

        const payload = {
            version: 2,
            docTitle: docTitle || this.data.docTitle,
            pages: serializedPages,
            state: serializedState,
        };
        const saved = await orderApi.saveScanProject(fileId, payload, assets);
        assets.forEach(a => uploaded.add(fileId + ':' + a.key));
        return saved;
    },

    // 页面发生改动时直接调用云端保存接口（带 replaceFileId 原位更新，不写本地工程缓存）。
    saveScanToCloud() {
        if (this.deletedDocument || this.restoringProject) return Promise.resolve(false);
        if (!this.data.pages || !this.data.pages.length) return Promise.resolve(false);
        if (this.data.singleScan && this.newScan) return Promise.resolve(false);
        if (typeof auth.isSignedIn !== 'function' || !auth.isSignedIn()) return Promise.resolve(false);
        if (typeof wx === 'undefined' || typeof wx.createOffscreenCanvas !== 'function') return Promise.resolve(false);

        const currentKey = buildPdfCacheKey(this.data);
        if (this.lastSyncedCloudKey && this.lastSyncedCloudKey === currentKey) return Promise.resolve(false);

        if (this.cloudAutoSaveRunning) {
            this.cloudAutoSavePending = true;
            return this.cloudAutoSavePromise || Promise.resolve(false);
        }

        const pagesSnapshot = (this.data.pages || []).map(p => Object.assign({}, p));
        const sheetsSnapshot = (this.data.sheets || []).map(s => Object.assign({}, s, {
            items: Array.isArray(s.items) ? s.items.map(it => Object.assign({}, it)) : [],
        }));
        const stampsSnapshot = (this.data.placedStampsBySheet || []).map(list =>
            Array.isArray(list) ? list.map(st => Object.assign({}, st)) : []
        );
        const textsSnapshot = (this.data.placedTextsBySheet || []).map(list =>
            Array.isArray(list) ? list.map(tx => Object.assign({}, tx)) : []
        );
        const extraSnapshot = this.buildExtraAnnotationsBySheet(sheetsSnapshot);
        const stateSnapshot = this.projectStateSnapshot();
        const docTitle = this.data.docTitle;
        const baseName = safeDocBaseName(docTitle);
        const paperWidthMm = (sheetsSnapshot[0] && sheetsSnapshot[0].paperWidthMm) || scanPages.PAPER.width;

        this.cloudAutoSaveRunning = true;
        this.cloudAutoSavePending = false;

        const task = (async () => {
            try {
                const processed = await scanPages.processPages(
                    pagesSnapshot,
                    sheetsSnapshot,
                    null,
                    null,
                    stampsSnapshot,
                    textsSnapshot,
                    extraSnapshot
                );
                if (!processed || !processed.length || this.deletedDocument) return false;
                const uploadFiles = processed.map(function (page, index) {
                    return { name: 'scan-' + (index + 1) + '.jpg', path: page.path };
                });
                const previousCloudFileId = this.projectCloudFileId || '';
                const converted = await pdfClient.convertMany(uploadFiles, {
                    name: baseName,
                    title: baseName,
                    category: '文档扫描',
                    sourceFormat: 'jpg',
                    outputFormat: 'pdf',
                    replaceFileId: previousCloudFileId,
                    duhuiOptions: { scanSheets: true, paperWidthMm },
                });
                const first = converted && converted.files && converted.files[0];
                const newCloudFileId = (first && first.fileId)
                    || (converted && Array.isArray(converted.storedFiles) && converted.storedFiles[0] && converted.storedFiles[0].id)
                    || '';
                if (previousCloudFileId && /^[a-f0-9]{32}$/.test(previousCloudFileId) && newCloudFileId && previousCloudFileId !== newCloudFileId) {
                    await orderApi.deleteFiles([previousCloudFileId]).catch(function () {});
                }
                const resolvedCloudFileId = newCloudFileId || previousCloudFileId;
                if (resolvedCloudFileId) {
                    this.projectCloudFileId = resolvedCloudFileId;
                    await this.syncCloudScanProject(resolvedCloudFileId, docTitle, pagesSnapshot, stateSnapshot).catch(function () {});
                }
                this.lastSyncedCloudKey = currentKey;
                return true;
            } catch (error) {
                console.warn('[editor] cloud auto save error:', error && error.message);
                return false;
            } finally {
                this.cloudAutoSaveRunning = false;
                if (this.cloudAutoSavePending && !this.deletedDocument && !this.unloaded) {
                    this.cloudAutoSavePending = false;
                    this.scheduleProjectSave(1200);
                }
            }
        })();

        this.cloudAutoSavePromise = task;
        return task;
    },

    // 把当前原图、页面/拼页设置与标注按顺序写入本地扫描工程；导出 PDF 时把工程名同步成云端文件名。
    saveCurrentProject(nameOverride, extra) {
        if (!this.data.pages || !this.data.pages.length) return Promise.resolve(null);
        const run = async () => {
            const name = String(nameOverride || this.projectKey || this.data.docTitle || '扫描文档').trim();
            if (!name) return null;
            const options = extra || {};
            const aliases = (this.projectAliases || []).concat(Array.isArray(options.aliases) ? options.aliases : []);
            const info = {
                docTitle: this.data.docTitle,
                fileId: options.fileId || this.projectFileId || '',
                cloudFileId: options.cloudFileId || this.projectCloudFileId || '',
                aliases,
                previousName: this.projectKey && this.projectKey !== name ? this.projectKey : '',
                pages: this.projectPagesSnapshot(),
                state: this.projectStateSnapshot(),
            };
            const saved = await scanProjects.saveProject(name, info);
            if (saved) {
                this.projectKey = saved.name;
                this.projectAliases = Array.isArray(saved.aliases) ? saved.aliases.slice() : aliases;
                this.projectFileId = saved.fileId || info.fileId;
                this.projectCloudFileId = saved.cloudFileId || info.cloudFileId || this.projectCloudFileId || '';
            } else {
                if (options.fileId) this.projectFileId = options.fileId;
                if (options.cloudFileId) this.projectCloudFileId = options.cloudFileId;
            }
            return saved;
        };
        const previous = this.projectSaveChain || Promise.resolve();
        const next = previous.catch(function () {}).then(run);
        this.projectSaveChain = next.catch(function () {});
        return next;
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
                    filter: this.openingExistingCloud ? 'original' : 'enhance', rotation: 0,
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
        const placedTexts = this.data.placedTexts.map(text => {
            const previous = this.data.sheets[text.sheetIndex];
            if (!previous || this.data.sheets.length === sheets.length) return text;
            const anchor = this.data.pages[previous.first];
            const index = anchor && decorated.findIndex(page => page.id === anchor.id);
            const next = sheets.findIndex(sheet => sheet.first === index || sheet.items.some(item => item.index === index));
            return { ...text, sheetIndex: next < 0 ? Math.min(text.sheetIndex, sheets.length - 1) : next };
        });
        const placedTextsBySheet = this.computePlacedTextsBySheet(sheets, placedTexts);
        const remapSheetIndex = (entry) => {
            const previous = this.data.sheets[entry.sheetIndex];
            if (!previous || this.data.sheets.length === sheets.length) return entry;
            const anchor = this.data.pages[previous.first];
            const index = anchor && decorated.findIndex(page => page.id === anchor.id);
            const next = sheets.findIndex(sheet => sheet.first === index || sheet.items.some(item => item.index === index));
            return { ...entry, sheetIndex: next < 0 ? Math.min(entry.sheetIndex, sheets.length - 1) : next };
        };
        const placedShapes = (this.data.placedShapes || []).map(remapSheetIndex);
        const placedShapesBySheet = this.computePlacedShapesBySheet(sheets, placedShapes);
        const placedStrokes = (this.data.placedStrokes || []).map(remapSheetIndex);
        const placedMosaics = (this.data.placedMosaics || []).map(remapSheetIndex);
        const placedStrokesBySheet = this.computePlacedDrawObjectsBySheet(sheets, placedStrokes, 'stroke');
        const placedMosaicsBySheet = this.computePlacedDrawObjectsBySheet(sheets, placedMosaics, 'mosaic');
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
            placedTexts,
            placedTextsBySheet,
            placedShapes,
            placedShapesBySheet,
            placedStrokes,
            placedStrokesBySheet,
            placedMosaics,
            placedMosaicsBySheet,
            sheetAnnotationImages: sheets.map(function () { return ''; }),
            ...patch,
        });
        if (!this.restoringProject) this.scheduleProjectSave();
    },

    onNavigateBack() {
        if (this.data.eyedropperMode) return this.onCancelEyedropper();
        if (this.data.textEditMode) return this.onFinishTextEdit();
        if (this.data.collageSheetVisible) return this.onCloseSheets();
        if (this.data.marginOpen) return this.onCloseMargins();
        this.submitPendingCloudConversion();
        this.syncScanToCloudOnExit();
        wx.navigateBack({
            fail() { wx.switchTab({ url: '/pages/home/home' }); },
        });
    },

    // 退出编辑器时，将所有已修改的拼页/标注/属性落盘并后台同步生成最新 PDF 到云端文件列表。
    syncScanToCloudOnExit() {
        if (this.deletedDocument || this.exitCloudSyncSubmitted || this.restoringProject) return false;
        if (!this.data.pages || !this.data.pages.length) return false;
        if (this.data.singleScan && this.newScan) return false;

        // 过滤掉没有任何元素（无图片、无签章/水印、无文字）的纯空白页
        const rawPages = this.data.pages || [];
        const rawSheets = this.data.sheets || [];
        const rawStampsBySheet = this.data.placedStampsBySheet || [];
        const rawTextsBySheet = this.data.placedTextsBySheet || [];
        const droppedBlankPageIndices = new Set();
        const droppedSheetIndices = new Set();
        rawSheets.forEach((sheet, sheetIdx) => {
            const firstPage = rawPages[sheet.first];
            const hasImages = Array.isArray(sheet.items) && sheet.items.length > 0;
            const hasStamps = Array.isArray(rawStampsBySheet[sheetIdx]) && rawStampsBySheet[sheetIdx].length > 0;
            const hasTexts = Array.isArray(rawTextsBySheet[sheetIdx]) && rawTextsBySheet[sheetIdx].length > 0;
            if (firstPage && firstPage.isBlank && !hasImages && !hasStamps && !hasTexts) {
                droppedBlankPageIndices.add(sheet.first);
                droppedSheetIndices.add(sheetIdx);
            }
        });
        if (droppedBlankPageIndices.size) {
            const keptPages = rawPages.filter((_, idx) => !droppedBlankPageIndices.has(idx));
            if (keptPages.length) {
                const keptStamps = (this.data.placedStamps || [])
                    .filter(s => !droppedSheetIndices.has(s.sheetIndex))
                    .map(s => {
                        let shift = 0;
                        droppedSheetIndices.forEach(d => { if (d < s.sheetIndex) shift += 1; });
                        return shift ? Object.assign({}, s, { sheetIndex: s.sheetIndex - shift }) : s;
                    });
                const keptTexts = (this.data.placedTexts || [])
                    .filter(t => !droppedSheetIndices.has(t.sheetIndex))
                    .map(t => {
                        let shift = 0;
                        droppedSheetIndices.forEach(d => { if (d < t.sheetIndex) shift += 1; });
                        return shift ? Object.assign({}, t, { sheetIndex: t.sheetIndex - shift }) : t;
                    });
                this.setData({ placedStamps: keptStamps, placedTexts: keptTexts });
                this.syncPages(keptPages, Math.min(this.data.currentIndex || 0, keptPages.length - 1));
            } else {
                // 全部都是无元素的纯空白页，无需保存与转换
                return false;
            }
        }

        this.flushProjectSave();
        if (this.pendingCloudTask || this.cloudConversionSubmitted) return false;
        if (typeof auth.isSignedIn !== 'function' || !auth.isSignedIn()) return false;
        if (typeof wx === 'undefined' || typeof wx.createOffscreenCanvas !== 'function') return false;
        const currentKey = buildPdfCacheKey(this.data);
        if (this.cachedPdf && this.cachedPdf.key === currentKey) return false;
        if (this.lastSyncedCloudKey && this.lastSyncedCloudKey === currentKey) return false;

        this.exitCloudSyncSubmitted = true;
        const inFlightSave = this.cloudAutoSavePromise;
        const pagesSnapshot = (this.data.pages || []).map(p => Object.assign({}, p));
        const sheetsSnapshot = (this.data.sheets || []).map(s => Object.assign({}, s, {
            items: Array.isArray(s.items) ? s.items.map(it => Object.assign({}, it)) : [],
        }));
        const stampsSnapshot = (this.data.placedStampsBySheet || []).map(list =>
            Array.isArray(list) ? list.map(st => Object.assign({}, st)) : []
        );
        const textsSnapshot = (this.data.placedTextsBySheet || []).map(list =>
            Array.isArray(list) ? list.map(tx => Object.assign({}, tx)) : []
        );
        const extraSnapshot = this.buildExtraAnnotationsBySheet(sheetsSnapshot);
        const stateSnapshot = this.projectStateSnapshot();
        const docTitle = this.data.docTitle;
        const baseName = safeDocBaseName(docTitle);
        const paperWidthMm = (sheetsSnapshot[0] && sheetsSnapshot[0].paperWidthMm) || scanPages.PAPER.width;

        convertQueue.enqueue({
            mode: 'scan-pdf',
            silent: true,
            title: '文档扫描 · ' + baseName,
            category: '文档扫描',
            sourceName: baseName + '.pdf',
            outputFormat: 'pdf',
            runner: async () => {
                if (inFlightSave) {
                    try { await inFlightSave; } catch {}
                }
                if (this.lastSyncedCloudKey && this.lastSyncedCloudKey === currentKey) return null;
                const processed = await scanPages.processPages(
                    pagesSnapshot,
                    sheetsSnapshot,
                    null,
                    null,
                    stampsSnapshot,
                    textsSnapshot,
                    extraSnapshot
                );
                const uploadFiles = processed.map(function (page, index) {
                    return { name: 'scan-' + (index + 1) + '.jpg', path: page.path };
                });
                const previousCloudFileId = this.projectCloudFileId || '';
                const converted = await pdfClient.convertMany(uploadFiles, {
                    name: baseName,
                    title: baseName,
                    category: '文档扫描',
                    sourceFormat: 'jpg',
                    outputFormat: 'pdf',
                    replaceFileId: previousCloudFileId,
                    duhuiOptions: { scanSheets: true, paperWidthMm },
                });
                const first = converted && converted.files && converted.files[0];
                if (!first) throw new Error('云端未返回 PDF 文件');
                const newCloudFileId = (first && first.fileId)
                    || (converted && Array.isArray(converted.storedFiles) && converted.storedFiles[0] && converted.storedFiles[0].id)
                    || '';
                if (previousCloudFileId && /^[a-f0-9]{32}$/.test(previousCloudFileId) && newCloudFileId && previousCloudFileId !== newCloudFileId) {
                    await orderApi.deleteFiles([previousCloudFileId]).catch(function () {});
                }
                const resolvedCloudFileId = newCloudFileId || previousCloudFileId;
                if (resolvedCloudFileId) {
                    this.projectCloudFileId = resolvedCloudFileId;
                    await this.syncCloudScanProject(resolvedCloudFileId, docTitle, pagesSnapshot, stateSnapshot).catch(function () {});
                }
                this.lastSyncedCloudKey = currentKey;
                return converted;
            },
        });
        return true;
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
            if (next) {
                this.setData({ docTitle: next.slice(0, 40) }, () => this.scheduleProjectSave());
            }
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
        if (this.data.eyedropperMode && this._eyedropperDragging && this._eyedropperLastPoint) {
            const pt = this._eyedropperLastPoint;
            this.applyEyedropperAtClientPoint(pt.clientX, pt.clientY, true);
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
            selectedCanvasItem: -1, selectedStampUid: '', selectedTextUid: '',
            layoutSheetVisible: false,
            collageSheetVisible: false,
            convertSheetVisible: false,
            moreSheetVisible: false,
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
            convertSheetVisible: false,
            moreSheetVisible: false,
            previewSheetVisible: false,
            editSheetVisible: false,
            exportSheetVisible: false,
            stampSheetVisible: false,
        });
    },

    onOpenConvertSheet() {
        if (this.data.processing || !this.data.pages.length) return;
        this.setData({
            convertSheetVisible: true,
            layoutSheetVisible: false,
            collageSheetVisible: false,
            moreSheetVisible: false,
            previewSheetVisible: false,
            editSheetVisible: false,
            exportSheetVisible: false,
            stampSheetVisible: false,
        });
    },

    onOpenMoreSheet() {
        if (this.data.processing) return;
        this.setData({
            moreSheetVisible: true,
            layoutSheetVisible: false,
            collageSheetVisible: false,
            convertSheetVisible: false,
            previewSheetVisible: false,
            editSheetVisible: false,
            exportSheetVisible: false,
            stampSheetVisible: false,
        });
    },

    onConvertSheetAction(event) {
        const action = event.currentTarget.dataset.action;
        this.setData({ convertSheetVisible: false });
        if (!action) return;
        if (action === 'to-word' || action === 'to-excel' || action === 'compress' || action === 'watermark') {
            return this.onEditSheetAction({ currentTarget: { dataset: { action } } });
        }
    },

    onOpenMarginsFromSheet() {
        this.setData({ layoutSheetVisible: false });
        this.onOpenMargins();
    },

    onAddBlankPageFromSheet() {
        this.setData({ layoutSheetVisible: false });
        this.onAddBlankPage();
    },

    onAddPagesFromSheet() {
        this.setData({ layoutSheetVisible: false });
        this.onAddPages();
    },

    onOpenPageGridFromSheet() {
        this.setData({ layoutSheetVisible: false, previewMode: 'grid' });
    },

    onAddPagesFromMore() {
        this.setData({ moreSheetVisible: false });
        this.onAddPages();
    },

    onEnterMoreImageEdit() {
        this.setData({ moreSheetVisible: false });
        this.onEnterEditMode();
    },

    onPreviewPdfFromMore() {
        this.setData({ moreSheetVisible: false });
        this.onPreviewFullPdf();
    },

    onDeleteFileFromMore() {
        if (this.data.processing) return;
        this.setData({ moreSheetVisible: false });
        const title = this.data.docTitle || '当前文档';
        wx.showModal({
            title: '删除文件',
            content: '删除后无法恢复，是否删除？',
            confirmText: '删除',
            confirmColor: '#DC4141',
            success: async ({ confirm }) => {
                if (!confirm) return;
                wx.showLoading({ title: '正在删除', mask: true });
                try {
                    const cloudId = this.cloudFileId || (this.cachedPdf && this.cachedPdf.fileId) || '';
                    if (cloudId) {
                        const orderApi = require('../../utils/wallet/order-api');
                        await orderApi.deleteFiles([cloudId]);
                    }
                    const localId = this.projectFileId || (this.cachedPdf && this.cachedPdf.localFileId) || '';
                    if (localId && typeof filesStore.removeFile === 'function') {
                        filesStore.removeFile(localId);
                    }
                    if (typeof scanProjects.removeProject === 'function') {
                        scanProjects.removeProject(this.data.docTitle);
                        if (cloudId) scanProjects.removeProject(cloudId);
                        if (localId) scanProjects.removeProject(localId);
                    }
                    this.deletedDocument = true;
                    this.exitCloudSyncSubmitted = true;
                    wx.hideLoading();
                    wx.showToast({ title: '已删除', icon: 'success' });
                    setTimeout(() => {
                        wx.navigateBack({
                            fail() { wx.switchTab({ url: '/pages/files/files' }); },
                        });
                    }, 350);
                } catch (error) {
                    wx.hideLoading();
                    wx.showToast({ title: (error && error.message) || '删除失败，请稍后重试', icon: 'none' });
                }
            },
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
            convertSheetVisible: false,
            moreSheetVisible: false,
            textEditMode: false,
            selectedTextUid: '',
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

    onDeleteSheet(event) {
        const { sheets, pages, placedStamps, placedTexts } = this.data;
        if (sheets.length <= 1) return wx.showToast({ title: '至少保留 1 页', icon: 'none' });
        const rawSheet = event && event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.sheet;
        const targetSheetIdx = rawSheet !== undefined && rawSheet !== '' ? Number(rawSheet) : this.data.sheetIndex;
        const sheet = sheets[targetSheetIdx];
        if (!sheet) return;
        const remove = () => {
            const remaining = pages.slice();
            remaining.splice(sheet.first, Math.max(1, sheet.items.length));
            const stamps = (placedStamps || [])
                .filter(st => st.sheetIndex !== targetSheetIdx)
                .map(st => st.sheetIndex > targetSheetIdx ? Object.assign({}, st, { sheetIndex: st.sheetIndex - 1 }) : st);
            const texts = (placedTexts || [])
                .filter(tx => tx.sheetIndex !== targetSheetIdx)
                .map(tx => tx.sheetIndex > targetSheetIdx ? Object.assign({}, tx, { sheetIndex: tx.sheetIndex - 1 }) : tx);
            this.setData({ selectedStampUid: '', selectedTextUid: '', selectedCanvasItem: -1, placedStamps: stamps, placedTexts: texts });
            this.syncPages(remaining, Math.min(Math.max(0, sheet.first - 1), remaining.length - 1));
            this.focusSheet();
        };
        const hasStamps = (placedStamps || []).some(st => st.sheetIndex === targetSheetIdx);
        const hasTexts = (placedTexts || []).some(tx => tx.sheetIndex === targetSheetIdx);
        if (!sheet.items.length && !hasStamps && !hasTexts) return remove();
        wx.showModal({
            title: '删除第 ' + (targetSheetIdx + 1) + ' 页？',
            content: '删除后该页内容无法恢复',
            confirmText: '删除',
            confirmColor: '#DC4141',
            success: res => { if (res.confirm) remove(); },
        });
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
            convertSheetVisible: false,
            moreSheetVisible: false,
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
            this.openPdfToolWithCurrentDoc('pdf-word');
            return;
        }
        if (action === 'to-excel') {
            this.openPdfToolWithCurrentDoc('pdf-excel');
            return;
        }
        if (action === 'compress') {
            this.openPdfToolWithCurrentDoc('compress');
            return;
        }
        if (action === 'watermark') {
            this.openPdfToolWithCurrentDoc('watermark');
        }
    },

    async openPdfToolWithCurrentDoc(mode) {
        if (!mode || this.data.processing || !this.data.pages.length) return;
        const app = typeof getApp === 'function' ? getApp() : null;
        if (!app || !app.globalData) {
            wx.showToast({ title: '无法打开转换页面，请重试', icon: 'none' });
            return;
        }
        try {
            const cacheKey = buildPdfCacheKey(this.data);
            let pdf = (this.cachedPdf && this.cachedPdf.key === cacheKey && this.cachedPdf.filePath)
                ? this.cachedPdf
                : null;
            if (!pdf) {
                pdf = await this.buildCurrentPdf();
            }
            let size = Number(pdf.size || 0);
            if (!size && pdf.filePath && typeof wx.getFileSystemManager === 'function') {
                try {
                    const stat = wx.getFileSystemManager().statSync(pdf.filePath);
                    if (stat && stat.size) size = Number(stat.size);
                } catch {
                    // ignore stat failure
                }
            }
            app.globalData.pendingPdfFile = {
                name: pdf.name || (safeDocBaseName(this.data.docTitle) + '.pdf'),
                path: pdf.filePath,
                size,
                localFileId: pdf.localFileId || '',
                fileId: pdf.fileId || '',
                isLocal: true,
                existingFile: true,
            };
            wx.navigateTo({
                url: '/pages/pdf/pdf?mode=' + encodeURIComponent(mode) + '&prefilled=1',
                fail() {
                    app.globalData.pendingPdfFile = null;
                    wx.showToast({ title: '无法打开转换页面', icon: 'none' });
                },
            });
        } catch (error) {
            this.stopProcessing();
            if (error && !error.cancelled) {
                wx.showToast({ title: (error && error.message) || 'PDF 生成失败，请重试', icon: 'none' });
            }
        }
    },

    async runCloudDocumentTool(taskConfig) {
        if (this.data.processing || !this.data.pages.length) return;
        // 仅在已登录时于点击手势内同步发起订阅授权，避免未登录跳转登录页时误弹通知弹窗。
        const notifyPermission = auth.isSignedIn() ? convertQueue.requestNotifyPermission() : Promise.resolve(false);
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
        this.cancelRequested = false;
        this.startProcessing('加载中');
        try {
            const processed = await scanPages.processPages(
                this.data.pages,
                this.data.sheets,
                null,
                null,
                this.data.placedStampsBySheet,
                this.data.placedTextsBySheet,
                this.buildExtraAnnotationsBySheet(this.data.sheets)
            );
            this.stopProcessing();
            const baseName = safeDocBaseName(this.data.docTitle);
            const uploadFiles = processed.map(function (page, index) {
                return { name: 'scan-' + (index + 1) + '.jpg', path: page.path };
            });
            this.pendingCloudTask = { taskConfig, baseName, uploadFiles, notifyPermission };
            this.cloudConversionSubmitted = false;
            this.setData({ pendingConvertActive: true });
        } catch (error) {
            this.stopProcessing();
            if (error && !error.cancelled) {
                wx.showToast({ title: error.message || '文档处理失败', icon: 'none' });
            }
        }
    },

    submitPendingCloudConversion() {
        const pending = this.pendingCloudTask;
        if (!pending || this.cloudConversionSubmitted) return false;
        this.cloudConversionSubmitted = true;
        this.pendingCloudTask = null;
        if (this.data.pendingConvertActive) this.setData({ pendingConvertActive: false });
        const taskConfig = pending.taskConfig;
        const baseName = pending.baseName;
        const uploadFiles = pending.uploadFiles;
        const notifyPermission = pending.notifyPermission;
        convertQueue.enqueue({
            mode: taskConfig.mode,
            title: taskConfig.category + ' · ' + baseName,
            category: taskConfig.category,
            sourceName: baseName + '.' + taskConfig.outputFormat,
            outputFormat: taskConfig.outputFormat,
            runner: async function () {
                const notifySubscribed = await notifyPermission;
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
        return true;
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
            textEditMode: false,
            selectedTextUid: '',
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
        const coins = Number(wallet.PDF_OPERATION_COINS['pdf-dewarp'] || 0);
        const confirmed = await new Promise(function (resolve) {
            wx.showModal({
                title: '自动矫正',
                content: coins > 0
                    ? ('该操作需消耗 ' + coins + ' 星币，是否继续？')
                    : '确认使用自动矫正？',
                confirmText: '确认使用',
                cancelText: '取消',
                success(res) { resolve(!!(res && res.confirm)); },
                fail() { resolve(false); },
            });
        });
        if (!confirmed) return;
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
    startProcessing(text) {
        this.stopProgressTimer();
        this.setData({
            processing: true,
            processingText: text || '加载中',
            processingPercent: 0,
        });
        if (!this.nativeLoadingVisible && typeof wx.showLoading === 'function') {
            this.nativeLoadingVisible = true;
            wx.showLoading({ title: '加载中', mask: true });
        }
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
        if (this.nativeLoadingVisible && typeof wx.hideLoading === 'function') {
            this.nativeLoadingVisible = false;
            wx.hideLoading();
        }
    },

    onHide() {
        if (this.objectDrag) this.onObjectCancel();
        this.onCancelEyedropper();
        this.flushProjectSave();
    },

    onUnload() {
        clearInterval(this.edgeTimer);
        this.objectDrag = null;
        this.submitPendingCloudConversion();
        this.syncScanToCloudOnExit();
        this.unloaded = true;
        this.cancelRequested = true;
        this.stopProgressTimer();
        this.resetEyedropperState();
        if (this.nativeLoadingVisible && typeof wx.hideLoading === 'function') {
            this.nativeLoadingVisible = false;
            wx.hideLoading();
        }
    },

    /* ====== Export / Share ====== */
    async requestExportAccess() {
        return { completed: true };
    },

    async buildCurrentPdf() {
        await auth.requireLogin({ type: 'tab', url: '/pages/files/files' });
        const owner = filesStore.currentOwner();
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
            this.data.placedStampsBySheet,
            this.data.placedTextsBySheet,
            this.buildExtraAnnotationsBySheet(this.data.sheets)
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
        const previousCloudFileId = this.projectCloudFileId || '';
        const previousLocalFileId = this.projectFileId || '';
        const converted = await pdfClient.convertMany(uploadFiles, {
            name: safeDocBaseName(this.data.docTitle),
            title: safeDocBaseName(this.data.docTitle),
            category: '文档扫描',
            sourceFormat: 'jpg',
            outputFormat: 'pdf',
            replaceFileId: previousCloudFileId,
            duhuiOptions: { scanSheets: true, paperWidthMm: this.data.sheets[0].paperWidthMm },
        });
        const first = converted.files[0];
        if (!first) throw new Error('云端未返回 PDF 文件');
        const newCloudFileId = (first && first.fileId)
            || (converted && Array.isArray(converted.storedFiles) && converted.storedFiles[0] && converted.storedFiles[0].id)
            || '';
        if (previousCloudFileId && /^[a-f0-9]{32}$/.test(previousCloudFileId) && newCloudFileId && previousCloudFileId !== newCloudFileId) {
            await orderApi.deleteFiles([previousCloudFileId]).catch(function () {});
        }
        const resolvedCloudFileId = newCloudFileId || previousCloudFileId;
        if (resolvedCloudFileId) this.projectCloudFileId = resolvedCloudFileId;
        const localRecord = await filesStore.addFile({
            name: first.name,
            filePath: first.filePath,
            type: 'pdf',
            pages: processed.length,
            category: '文档扫描',
            cloudFileId: resolvedCloudFileId,
        }, owner);
        if (previousLocalFileId && localRecord && localRecord.id && previousLocalFileId !== localRecord.id && typeof filesStore.deleteFile === 'function') {
            filesStore.deleteFile(previousLocalFileId);
        }
        const projectPages = processed.map(function (page) {
            return { path: page.path, width: page.width, height: page.height };
        });
        const baseName = safeDocBaseName(this.data.docTitle);
        // 云端订单文件名可能与本地生成名不同，保存多个别名以便列表精确识别可编辑工程。
        const aliases = [baseName, baseName + '.pdf', first.name, localRecord && localRecord.name]
            .filter(Boolean);
        // 工程保存原图、拼页/页面尺寸与签章标注，后续从文件列表打开可继续编辑而不是只看到 PDF 预览卡片。
        const savedProject = await this.saveCurrentProject(first.name, {
            fileId: localRecord && localRecord.id || '',
            cloudFileId: resolvedCloudFileId,
            aliases,
        });
        if (!savedProject) {
            console.error('[scan-projects] 扫描原图工程保存失败，文件可能无法再次编辑:', first.name);
        } else {
            this.projectFileId = localRecord && localRecord.id || this.projectFileId || '';
        }
        if (resolvedCloudFileId) {
            this.syncCloudScanProject(
                resolvedCloudFileId,
                this.data.docTitle,
                (this.data.pages || []).map(p => Object.assign({}, p)),
                this.projectStateSnapshot()
            ).catch(function () {});
        }
        this.setData({ processingPercent: 100 });
        this.stopProcessing();
        const output = {
            filePath: first.filePath,
            name: first.name,
            size: Number(first.size || (localRecord && localRecord.size) || 0),
            fileId: resolvedCloudFileId || first.fileId || '',
            localFileId: (localRecord && localRecord.id) || '',
            pages: processed.length,
            projectPages,
        };
        const cacheKey = buildPdfCacheKey(this.data);
        this.lastSyncedCloudKey = cacheKey;
        this.cachedPdf = {
            key: cacheKey,
            filePath: output.filePath,
            name: output.name,
            size: output.size,
            fileId: output.fileId,
            localFileId: output.localFileId,
        };
        return output;
    },

    onDownloadTap() {
        if (this.data.processing || !this.data.pages.length) return;
        this.setData({
            exportSheetVisible: true,
            collageSheetVisible: false,
            layoutSheetVisible: false,
            convertSheetVisible: false,
            moreSheetVisible: false,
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
                    await profileApi.checkText(text);
                    const mark = await scanPages.createWatermark(text);
                    if (this.unloaded) return;
                    const sheet = this.data.sheets[sheetIndex];
                    const wPct = Math.min(75, Math.max(24, mark.ratio * 6));
                    const hPct = wPct * sheet.width / sheet.height / mark.ratio;
                    this.placeOverlay({ path: mark.path, sheetIndex, kind: 'watermark', angle: -25,
                        xPct: 50 - wPct / 2, yPct: 50 - hPct / 2, wPct, hPct });
                } catch (error) {
                    wx.showToast({
                        title: error && error.message || '水印生成失败，请重试',
                        icon: 'none',
                    });
                }
            },
        });
    },

    onPreviewFullPdf() {
        this.onSelectPreviewMode({ currentTarget: { dataset: { mode: 'wechat' } } });
    },

    invokeShareFile(filePath, fileName) {
        wx.shareFileMessage({
            filePath,
            fileName: safeShareFileName(fileName),
            fail(error) {
                const msg = String(error && error.errMsg || '');
                console.warn('[editor] shareFileMessage fail:', msg);
                const title = shareFailureMessage(error);
                if (title) wx.showToast({ title, icon: 'none' });
            },
        });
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



    onShareDocument() {
        if (this.data.processing || !this.data.pages.length) return;
        const cached = this.cachedPdf;
        if (cached && cached.key && cached.key === buildPdfCacheKey(this.data)) {
            this.invokeShareFile(cached.filePath, cached.name);
            return;
        }
        this.prepareShareDocument();
    },

    async prepareShareDocument() {
        try {
            const output = await this.buildCurrentPdf();
            // wx.shareFileMessage 要求点击态，异步生成 PDF 后由弹窗确认重新获取点击态。
            wx.showModal({
                title: 'PDF 已生成',
                content: '点击下方发送给微信好友',
                confirmText: '发送给好友',
                cancelText: '稍后再说',
                success: (result) => {
                    if (result.confirm) this.invokeShareFile(output.filePath, output.name);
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
            const texts = long ? this.data.placedTextsBySheet : [this.data.placedTextsBySheet[this.data.sheetIndex] || []];
            const extraAll = this.buildExtraAnnotationsBySheet(this.data.sheets);
            const extra = long ? extraAll : {
                shapesBySheet: [extraAll.shapesBySheet[this.data.sheetIndex] || []],
                strokesBySheet: [extraAll.strokesBySheet[this.data.sheetIndex] || []],
                mosaicsBySheet: [extraAll.mosaicsBySheet[this.data.sheetIndex] || []],
            };
            const rendered = await scanPages.processPages(this.data.pages, sheets, null, () => this.cancelRequested, stamps, texts, extra);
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
        this.setData({ selectedCanvasItem: -1, selectedStampUid: '', selectedTextUid: '', selectedShapeUid: '', selectedDrawUid: '', selectedDrawKind: '', sheetIndex,
            currentIndex: sheet.first, currentPage: this.data.pages[sheet.first] });
    },

    onDeselectSelection(event) {
        if (this.objectDrag || Date.now() < (this.suppressObjectTapUntil || 0)) return;
        this.onTapBlankSheet(event);
    },

    onSelectCanvasItem(event) {
        if (!this.data.isCollageActive && !this.data.collageSheetVisible) return;
        const index = Number(event.currentTarget.dataset.index);
        if (!this.data.pages[index]) return;
        this.setData({ selectedCanvasItem: index, selectedStampUid: '', selectedTextUid: '', selectedShapeUid: '', sheetIndex: Number(event.currentTarget.dataset.sheet),
            currentIndex: index, currentPage: this.data.pages[index] });
    },

    onObjectStart(event) {
        const touch = event.touches[0];
        if (!touch || this.objectDrag || this.data.processing) return;
        this.suppressObjectTapUntil = 0;
        const { uid, action = 'move', kind } = event.currentTarget.dataset;
        const isText = kind === 'text';
        const isShape = kind === 'shape';
        const isStroke = kind === 'stroke';
        const isMosaic = kind === 'mosaic';
        const sheetIdx = Number(event.currentTarget.dataset.sheet);
        const index = Number(event.currentTarget.dataset.index);
        const sheet = this.data.sheets[sheetIdx];
        if (!sheet || (isText ? this.data.selectedTextUid !== uid
            : isShape ? this.data.selectedShapeUid !== uid
            : (isStroke || isMosaic) ? this.data.selectedDrawUid !== uid
            : uid ? this.data.selectedStampUid !== uid
            : this.data.selectedCanvasItem !== index)) return;
        const list = isText ? this.data.placedTextsBySheet[sheetIdx]
            : isShape ? this.data.placedShapesBySheet[sheetIdx]
            : isStroke ? this.data.placedStrokesBySheet[sheetIdx]
            : isMosaic ? this.data.placedMosaicsBySheet[sheetIdx]
            : uid ? this.data.placedStampsBySheet[sheetIdx]
            : sheet.items;
        const slot = list.findIndex(item => uid ? item.uid === uid : item.index === index);
        if (slot < 0) return;
        const item = list[slot];
        const drag = {
            kind: isText ? 'text' : isShape ? 'shape' : isStroke ? 'stroke' : isMosaic ? 'mosaic' : uid ? 'stamp' : 'image', action, uid, index, sheetIdx, target: sheetIdx,
            cross: (isText || isShape || isStroke || isMosaic) ? false : !!item.isCrossPage,
            start: { clientX: touch.clientX, clientY: touch.clientY },
            box: uid ? item : gestures.imageBox(item, sheet),
            path: isText ? 'placedTextsBySheet[' + sheetIdx + '][' + slot + '].style'
                : isShape ? 'placedShapesBySheet[' + sheetIdx + '][' + slot + '].style'
                : isStroke ? 'placedStrokesBySheet[' + sheetIdx + '][' + slot + '].style'
                : isMosaic ? 'placedMosaicsBySheet[' + sheetIdx + '][' + slot + '].style'
                : uid ? 'placedStampsBySheet[' + sheetIdx + '][' + slot + '].style'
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
        if (drag.moved) this.suppressObjectTapUntil = Date.now() + 250;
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
        if (drag.kind === 'text') {
            const placedTexts = this.data.placedTexts.map(tx => {
                if (tx.uid !== drag.uid) return tx;
                const next = Object.assign({}, tx, box, { sheetIndex: drag.target });
                if (drag.action === 'scale' && Number(tx.hPct) > 0 && Number(hPct) > 0) {
                    const ratio = Number(hPct) / Number(tx.hPct);
                    const baseSize = Number(tx.fontSize) || 5.5;
                    next.fontSize = Math.max(2.5, Math.min(16, Number((baseSize * ratio).toFixed(2))));
                }
                return next;
            });
            const placedTextsBySheet = this.computePlacedTextsBySheet(this.data.sheets, placedTexts);
            const first = this.data.sheets[drag.target].first;
            this.setData({
                ...patch,
                placedTexts,
                placedTextsBySheet,
                selectedTextUid: drag.uid,
                sheetIndex: drag.target,
                currentIndex: first,
                currentPage: this.data.pages[first],
            });
            this.scheduleProjectSave();
            return;
        }
        if (drag.kind === 'shape') {
            const placedShapes = (this.data.placedShapes || []).map(sh => sh.uid === drag.uid
                ? Object.assign({}, sh, box, { sheetIndex: drag.target })
                : sh);
            const placedShapesBySheet = this.computePlacedShapesBySheet(this.data.sheets, placedShapes);
            const first = this.data.sheets[drag.target].first;
            this.setData({
                ...patch,
                placedShapes,
                placedShapesBySheet,
                selectedShapeUid: drag.uid,
                sheetIndex: drag.target,
                currentIndex: first,
                currentPage: this.data.pages[first],
            });
            this.scheduleProjectSave();
            return;
        }
        if (drag.kind === 'stroke' || drag.kind === 'mosaic') {
            const isStroke = drag.kind === 'stroke';
            const listKey = isStroke ? 'placedStrokes' : 'placedMosaics';
            const bySheetKey = isStroke ? 'placedStrokesBySheet' : 'placedMosaicsBySheet';
            const updated = (this.data[listKey] || []).map(entry => entry.uid === drag.uid
                ? Object.assign({}, entry, box, { sheetIndex: drag.target })
                : entry);
            const bySheet = this.computePlacedDrawObjectsBySheet(this.data.sheets, updated, drag.kind);
            const first = this.data.sheets[drag.target].first;
            this.setData({
                ...patch,
                [listKey]: updated,
                [bySheetKey]: bySheet,
                selectedDrawUid: drag.uid,
                selectedDrawKind: drag.kind,
                sheetIndex: drag.target,
                currentIndex: first,
                currentPage: this.data.pages[first],
            });
            this.scheduleProjectSave();
            return;
        }
        if (drag.uid) {
            const placedStamps = this.data.placedStamps.map(st => st.uid === drag.uid ?
                { ...st, ...box, sheetIndex: drag.target } : st);
            const crossPageStamp = drag.cross ? { ...this.data.crossPageStamp, yPct } : this.data.crossPageStamp;
            const placedStampsBySheet = this.computePlacedStampsBySheet(this.data.sheets, placedStamps, crossPageStamp);
            const first = this.data.sheets[drag.target].first;
            this.setData({ ...patch, placedStamps, crossPageStamp, placedStampsBySheet, sheetIndex: drag.target,
                currentIndex: first, currentPage: this.data.pages[first] });
            this.scheduleProjectSave();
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

    onDeleteObject(event) {
        const { kind, uid, index } = (event && event.currentTarget && event.currentTarget.dataset) || {};
        const dedupeKey = (kind || '') + ':' + (uid || index || '');
        const now = Date.now();
        if (this._lastDeleteKey === dedupeKey && this._lastDeleteAt && now - this._lastDeleteAt < 250) {
            return;
        }
        this._lastDeleteKey = dedupeKey;
        this._lastDeleteAt = now;
        if (kind === 'text') {
            this.onDeleteText(event);
            return;
        }
        if (kind === 'shape') {
            this.onDeleteShape(event);
            return;
        }
        if (kind === 'stroke' || kind === 'mosaic') {
            this.onDeleteDrawObj(event);
            return;
        }
        if (uid) {
            this.onDeleteStamp(event);
            return;
        }
        this.onDeleteCanvasItem(event);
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

    computePlacedTextsBySheet(sheets, placedTexts) {
        const list = Array.isArray(placedTexts) ? placedTexts : [];
        return (sheets || []).map(function (sheet, sheetIndex) {
            const displayHeight = 702 * sheet.height / Math.max(1, sheet.width);
            return list.filter(function (item) { return item.sheetIndex === sheetIndex; }).map(function (item) {
                const font = TEXT_FONTS.find(function (entry) { return entry.key === item.fontKey; }) || TEXT_FONTS[0];
                const fontRpx = Math.max(20, Math.round(displayHeight * (Number(item.fontSize) || 5.5) / 100));
                return Object.assign({}, item, {
                    style: gestures.boxStyle(item),
                    textStyle: 'font-family:' + font.css + ';color:' + (item.color || '#111815')
                        + ';font-size:' + fontRpx + 'rpx;background:' + (item.background || 'transparent') + ';',
                });
            });
        });
    },

    computePlacedShapesBySheet(sheets, placedShapes) {
        const list = Array.isArray(placedShapes) ? placedShapes : [];
        return (sheets || []).map(function (_sheet, sheetIndex) {
            return list.filter(function (item) { return item.sheetIndex === sheetIndex; }).map(function (item) {
                const widthOpt = STROKE_WIDTH_OPTIONS.find(function (opt) { return opt.key === item.widthKey; }) || STROKE_WIDTH_OPTIONS[1];
                return Object.assign({}, item, {
                    borderRpx: item.borderRpx || widthOpt.borderRpx,
                    style: gestures.boxStyle(item),
                });
            });
        });
    },

    buildExtraAnnotationsBySheet(sheets) {
        const list = Array.isArray(sheets) ? sheets : [];
        const strokes = Array.isArray(this.data.placedStrokes) ? this.data.placedStrokes : [];
        const mosaics = Array.isArray(this.data.placedMosaics) ? this.data.placedMosaics : [];
        return {
            shapesBySheet: this.computePlacedShapesBySheet(list, this.data.placedShapes),
            strokesBySheet: list.map(function (_s, idx) {
                return strokes.filter(function (st) { return st.sheetIndex === idx; });
            }),
            mosaicsBySheet: list.map(function (_s, idx) {
                return mosaics.filter(function (m) { return m.sheetIndex === idx; });
            }),
        };
    },

    finalizePointsBox(points, padPct) {
        const pts = Array.isArray(points) && points.length ? points : [{ x: 50, y: 50 }];
        let minX = pts[0].x;
        let maxX = pts[0].x;
        let minY = pts[0].y;
        let maxY = pts[0].y;
        for (let i = 1; i < pts.length; i += 1) {
            if (pts[i].x < minX) minX = pts[i].x;
            if (pts[i].x > maxX) maxX = pts[i].x;
            if (pts[i].y < minY) minY = pts[i].y;
            if (pts[i].y > maxY) maxY = pts[i].y;
        }
        const pad = Math.max(1.5, Number(padPct || 2));
        const x0 = Math.max(0, minX - pad);
        const y0 = Math.max(0, minY - pad);
        const x1 = Math.min(100, maxX + pad);
        const y1 = Math.min(100, maxY + pad);
        const wPct = Math.max(4, x1 - x0);
        const hPct = Math.max(4, y1 - y0);
        const localPoints = pts.map(function (pt) {
            return {
                u: Math.max(0, Math.min(1, (pt.x - x0) / wPct)),
                v: Math.max(0, Math.min(1, (pt.y - y0) / hPct)),
            };
        });
        return {
            xPct: Math.round(x0 * 10) / 10,
            yPct: Math.round(y0 * 10) / 10,
            wPct: Math.round(wPct * 10) / 10,
            hPct: Math.round(hPct * 10) / 10,
            angle: 0,
            localPoints,
        };
    },

    computePlacedDrawObjectsBySheet(sheets, items, kind) {
        const list = Array.isArray(items) ? items : [];
        return (sheets || []).map((sheet, sheetIndex) => {
            const sampler = kind === 'mosaic' && this._mosaicSamplers && this._mosaicSamplers[sheetIndex]
                ? this._mosaicSamplers[sheetIndex]
                : null;
            return list.filter(function (entry) { return entry.sheetIndex === sheetIndex; }).map((entry) => {
                let normalized = entry;
                if (!(entry.wPct > 0) || !(entry.hPct > 0)) {
                    const box = this.finalizePointsBox(entry.points, kind === 'mosaic' ? (entry.brushPct || 4) / 2 + 1 : (entry.widthPct || 1) + 1.5);
                    normalized = Object.assign({}, entry, box);
                }
                const previewUrl = typeof scanPages.renderAnnotationObjectPreview === 'function'
                    ? scanPages.renderAnnotationObjectPreview(sheet, normalized, kind, sampler)
                    : '';
                return Object.assign({}, normalized, {
                    kind,
                    previewUrl,
                    style: gestures.boxStyle(normalized),
                });
            });
        });
    },

    onSelectDrawObj(event) {
        const uid = event && event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.uid;
        const kind = event && event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.kind;
        if (!uid || (kind !== 'stroke' && kind !== 'mosaic')) return;
        this.setData({
            textEditMode: true,
            selectedDrawUid: uid,
            selectedDrawKind: kind,
            selectedShapeUid: '',
            selectedTextUid: '',
            selectedStampUid: '',
            selectedCanvasItem: -1,
            sheetIndex: Number(event.currentTarget.dataset.sheet || 0),
        });
    },

    onDeleteDrawObj(event) {
        const uid = event && event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.uid;
        const kind = event && event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.kind;
        if (!uid || (kind !== 'stroke' && kind !== 'mosaic')) return;
        const listKey = kind === 'stroke' ? 'placedStrokes' : 'placedMosaics';
        const bySheetKey = kind === 'stroke' ? 'placedStrokesBySheet' : 'placedMosaicsBySheet';
        const updated = (this.data[listKey] || []).filter(function (entry) { return entry.uid !== uid; });
        this.setData({
            [listKey]: updated,
            [bySheetKey]: this.computePlacedDrawObjectsBySheet(this.data.sheets, updated, kind),
            selectedDrawUid: this.data.selectedDrawUid === uid ? '' : this.data.selectedDrawUid,
            selectedDrawKind: this.data.selectedDrawUid === uid ? '' : this.data.selectedDrawKind,
        });
        this.scheduleProjectSave();
    },

    computeSheetAnnotationImages(sheets, placedStrokes, placedMosaics) {
        const list = Array.isArray(sheets) ? sheets : [];
        const strokes = Array.isArray(placedStrokes) ? placedStrokes : [];
        const mosaics = Array.isArray(placedMosaics) ? placedMosaics : [];
        if (typeof scanPages.renderSheetAnnotationsPreview !== 'function') {
            return list.map(function () { return ''; });
        }
        return list.map((sheet, idx) => {
            const sStrokes = strokes.filter(function (st) { return st.sheetIndex === idx; });
            const sMosaics = mosaics.filter(function (m) { return m.sheetIndex === idx; });
            const sampler = this._mosaicSamplers && this._mosaicSamplers[idx] ? this._mosaicSamplers[idx] : null;
            return scanPages.renderSheetAnnotationsPreview(sheet, sStrokes, sMosaics, sampler);
        });
    },

    refreshSheetAnnotationImage(sheetIndex, placedStrokes, placedMosaics) {
        const sheet = this.data.sheets && this.data.sheets[sheetIndex];
        if (!sheet || typeof scanPages.renderSheetAnnotationsPreview !== 'function') return;
        const strokes = (placedStrokes || this.data.placedStrokes || []).filter(function (st) { return st.sheetIndex === sheetIndex; });
        const mosaics = (placedMosaics || this.data.placedMosaics || []).filter(function (m) { return m.sheetIndex === sheetIndex; });
        const sampler = this._mosaicSamplers && this._mosaicSamplers[sheetIndex] ? this._mosaicSamplers[sheetIndex] : null;
        const dataUrl = scanPages.renderSheetAnnotationsPreview(sheet, strokes, mosaics, sampler);
        const key = 'sheetAnnotationImages[' + sheetIndex + ']';
        this.setData({ [key]: dataUrl });
    },

    ensureMosaicSampler(sheetIndex) {
        if (!this._mosaicSamplers) this._mosaicSamplers = {};
        if (this._mosaicSamplers[sheetIndex]) return Promise.resolve(this._mosaicSamplers[sheetIndex]);
        const sheet = this.data.sheets && this.data.sheets[sheetIndex];
        if (!sheet || typeof scanPages.createSheetSampler !== 'function') return Promise.resolve(null);
        return scanPages.createSheetSampler(
            this.data.pages,
            sheet,
            this.data.placedStampsBySheet[sheetIndex],
            this.data.placedTextsBySheet[sheetIndex]
        ).then((sampler) => {
            if (sampler) this._mosaicSamplers[sheetIndex] = sampler;
            return sampler;
        }).catch(function () { return null; });
    },

    onSelectAnnotationTool(event) {
        const tool = event && event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.tool;
        if (!tool) return;
        this._activeDraw = null;
        this._drawRect = null;
        const nextTool = this.data.annotationTool === tool ? '' : tool;
        const patch = {
            annotationTool: nextTool,
            textOptionType: '',
            selectedCanvasItem: -1,
        };
        if (nextTool && nextTool !== 'text') patch.selectedTextUid = '';
        if (nextTool && nextTool !== 'shape') patch.selectedShapeUid = '';
        if (nextTool && nextTool !== 'stamp') patch.selectedStampUid = '';
        if (nextTool && nextTool !== 'brush' && nextTool !== 'mosaic') {
            patch.selectedDrawUid = '';
            patch.selectedDrawKind = '';
        }
        this.setData(patch);
        if (nextTool === 'mosaic') {
            this.ensureMosaicSampler(Number(this.data.sheetIndex || 0));
        }
    },

    onOpenAnnotationColorSheet(event) {
        const kind = event && event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.kind;
        if (kind !== 'shape' && kind !== 'brush') return;
        this.setData({ textOptionType: kind === 'shape' ? 'shape-color' : 'brush-color' });
    },

    onOpenAnnotationSizeSheet(event) {
        const kind = event && event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.kind;
        if (kind !== 'shape' && kind !== 'brush' && kind !== 'mosaic') return;
        this.setData({ textOptionType: kind + '-size' });
    },

    onPickAnnotationSizeFromSheet(event) {
        const kind = event && event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.kind;
        const key = event && event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.key;
        if (!key) return;
        if (kind === 'shape') {
            this.onSelectShapeWidth({ currentTarget: { dataset: { key } } });
        } else if (kind === 'brush') {
            this.onSelectBrushWidth({ currentTarget: { dataset: { key } } });
        } else if (kind === 'mosaic') {
            this.onSelectMosaicSize({ currentTarget: { dataset: { key } } });
        }
        this.setData({ textOptionType: '' });
    },

    onPickAnnotationColorFromSheet(event) {
        const kind = event && event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.kind;
        const color = event && event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.color;
        if (!color) return;
        if (kind === 'shape') {
            this.onSelectShapeColor({ currentTarget: { dataset: { color } } });
        } else if (kind === 'brush') {
            this.onSelectBrushColor({ currentTarget: { dataset: { color } } });
        }
        this.setData({ textOptionType: '' });
    },

    onSelectShapeType(event) {
        const type = event && event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.type;
        if (!type) return;
        this.setData({ activeShapeType: type, selectedShapeUid: '' });
    },

    onSelectShape(event) {
        const uid = event && event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.uid;
        if (!uid) return;
        const target = (this.data.placedShapes || []).find(function (sh) { return sh.uid === uid; });
        if (!target) return;
        this.setData({
            textEditMode: true,
            selectedShapeUid: uid,
            selectedDrawUid: '',
            selectedDrawKind: '',
            selectedTextUid: '',
            selectedStampUid: '',
            selectedCanvasItem: -1,
            activeShapeType: target.shapeType || 'rect',
            shapeColor: target.color || '#E53935',
            shapeWidthKey: target.widthKey || 'medium',
            sheetIndex: Number(event.currentTarget.dataset.sheet || target.sheetIndex || 0),
        });
    },

    onSelectShapeColor(event) {
        const color = event && event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.color;
        if (!color) return;
        const patch = { shapeColor: color };
        if (this.data.selectedShapeUid) {
            const placedShapes = (this.data.placedShapes || []).map((sh) => sh.uid === this.data.selectedShapeUid
                ? Object.assign({}, sh, { color })
                : sh);
            patch.placedShapes = placedShapes;
            patch.placedShapesBySheet = this.computePlacedShapesBySheet(this.data.sheets, placedShapes);
        }
        this.setData(patch);
        if (this.data.selectedShapeUid) this.scheduleProjectSave();
    },

    onSelectShapeWidth(event) {
        const key = event && event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.key;
        const opt = STROKE_WIDTH_OPTIONS.find(function (item) { return item.key === key; });
        if (!opt) return;
        const patch = { shapeWidthKey: opt.key };
        if (this.data.selectedShapeUid) {
            const placedShapes = (this.data.placedShapes || []).map((sh) => sh.uid === this.data.selectedShapeUid
                ? Object.assign({}, sh, { widthKey: opt.key, strokeWidth: opt.shapePct, borderRpx: opt.borderRpx })
                : sh);
            patch.placedShapes = placedShapes;
            patch.placedShapesBySheet = this.computePlacedShapesBySheet(this.data.sheets, placedShapes);
        }
        this.setData(patch);
        if (this.data.selectedShapeUid) this.scheduleProjectSave();
    },

    onDeleteShape(event) {
        const uid = event && event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.uid;
        if (!uid) return;
        const placedShapes = (this.data.placedShapes || []).filter(function (sh) { return sh.uid !== uid; });
        this.setData({
            placedShapes,
            placedShapesBySheet: this.computePlacedShapesBySheet(this.data.sheets, placedShapes),
            selectedShapeUid: this.data.selectedShapeUid === uid ? '' : this.data.selectedShapeUid,
        });
        this.scheduleProjectSave();
    },

    onDeleteSelectedShape() {
        if (!this.data.selectedShapeUid) return;
        this.onDeleteShape({ currentTarget: { dataset: { uid: this.data.selectedShapeUid } } });
    },

    onSelectBrushColor(event) {
        const color = event && event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.color;
        if (!color) return;
        const patch = { brushColor: color };
        if (this.data.selectedDrawUid && this.data.selectedDrawKind === 'stroke') {
            const placedStrokes = (this.data.placedStrokes || []).map((st) => st.uid === this.data.selectedDrawUid
                ? Object.assign({}, st, { color })
                : st);
            patch.placedStrokes = placedStrokes;
            patch.placedStrokesBySheet = this.computePlacedDrawObjectsBySheet(this.data.sheets, placedStrokes, 'stroke');
        }
        this.setData(patch);
        if (this.data.selectedDrawUid && this.data.selectedDrawKind === 'stroke') this.scheduleProjectSave();
    },

    onSelectBrushWidth(event) {
        const key = event && event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.key;
        if (key) this.setData({ brushWidthKey: key });
    },

    onUndoBrush() {
        const sheetIdx = Number(this.data.sheetIndex || 0);
        const list = (this.data.placedStrokes || []).slice();
        let removeIdx = -1;
        for (let i = list.length - 1; i >= 0; i -= 1) {
            if (list[i].sheetIndex === sheetIdx) { removeIdx = i; break; }
        }
        if (removeIdx < 0) return;
        const removed = list[removeIdx];
        list.splice(removeIdx, 1);
        this.setData({
            placedStrokes: list,
            placedStrokesBySheet: this.computePlacedDrawObjectsBySheet(this.data.sheets, list, 'stroke'),
            selectedDrawUid: removed && this.data.selectedDrawUid === removed.uid ? '' : this.data.selectedDrawUid,
        });
        this.scheduleProjectSave();
    },

    onClearBrush() {
        const sheetIdx = Number(this.data.sheetIndex || 0);
        const list = (this.data.placedStrokes || []).filter(function (st) { return st.sheetIndex !== sheetIdx; });
        if (list.length === (this.data.placedStrokes || []).length) return;
        this.setData({
            placedStrokes: list,
            placedStrokesBySheet: this.computePlacedDrawObjectsBySheet(this.data.sheets, list, 'stroke'),
            selectedDrawUid: this.data.selectedDrawKind === 'stroke' ? '' : this.data.selectedDrawUid,
        });
        this.scheduleProjectSave();
    },

    onSelectMosaicMode(event) {
        const mode = event && event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.mode;
        if (mode === 'brush' || mode === 'rect') this.setData({ mosaicMode: mode });
    },

    onSelectMosaicSize(event) {
        const key = event && event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.key;
        if (key) this.setData({ mosaicSizeKey: key });
    },

    onUndoMosaic() {
        const sheetIdx = Number(this.data.sheetIndex || 0);
        const list = (this.data.placedMosaics || []).slice();
        let removeIdx = -1;
        for (let i = list.length - 1; i >= 0; i -= 1) {
            if (list[i].sheetIndex === sheetIdx) { removeIdx = i; break; }
        }
        if (removeIdx < 0) return;
        const removed = list[removeIdx];
        list.splice(removeIdx, 1);
        this.setData({
            placedMosaics: list,
            placedMosaicsBySheet: this.computePlacedDrawObjectsBySheet(this.data.sheets, list, 'mosaic'),
            selectedDrawUid: removed && this.data.selectedDrawUid === removed.uid ? '' : this.data.selectedDrawUid,
        });
        this.scheduleProjectSave();
    },

    onClearMosaic() {
        const sheetIdx = Number(this.data.sheetIndex || 0);
        const list = (this.data.placedMosaics || []).filter(function (m) { return m.sheetIndex !== sheetIdx; });
        if (list.length === (this.data.placedMosaics || []).length) return;
        this.setData({
            placedMosaics: list,
            placedMosaicsBySheet: this.computePlacedDrawObjectsBySheet(this.data.sheets, list, 'mosaic'),
            selectedDrawUid: this.data.selectedDrawKind === 'mosaic' ? '' : this.data.selectedDrawUid,
        });
        this.scheduleProjectSave();
    },

    onDeleteSelectedStamp() {
        if (!this.data.selectedStampUid) return;
        this.onDeleteStamp({ currentTarget: { dataset: { uid: this.data.selectedStampUid } } });
    },

    measureDrawSheet(sheetIndex) {
        return new Promise((resolve) => {
            wx.createSelectorQuery()
                .select('#draw-sheet-' + sheetIndex)
                .boundingClientRect((rect) => {
                    if (rect && rect.width > 0 && rect.height > 0) {
                        this._drawRect = { sheetIndex, rect };
                    }
                    resolve(rect || null);
                })
                .exec();
        });
    },

    buildDraggedShapeBox(shapeType, rect, x0, y0, x1, y1) {
        if (shapeType === 'line' || shapeType === 'arrow') {
            const dxPx = ((x1 - x0) / 100) * rect.width;
            const dyPx = ((y1 - y0) / 100) * rect.height;
            const lenPx = Math.max(8, Math.hypot(dxPx, dyPx));
            const wPct = Math.max(4, Math.min(96, (lenPx / rect.width) * 100));
            const hPct = Math.max(4.5, Math.min(12, (36 / Math.max(1, rect.height)) * 100));
            const cx = (x0 + x1) / 2;
            const cy = (y0 + y1) / 2;
            const angle = Math.round((Math.atan2(dyPx, dxPx) * 180 / Math.PI) * 10) / 10;
            return {
                xPct: Math.round((cx - wPct / 2) * 10) / 10,
                yPct: Math.round((cy - hPct / 2) * 10) / 10,
                wPct: Math.round(wPct * 10) / 10,
                hPct: Math.round(hPct * 10) / 10,
                angle,
            };
        }
        const left = Math.min(x0, x1);
        const top = Math.min(y0, y1);
        const wPct = Math.max(2, Math.abs(x1 - x0));
        const hPct = Math.max(2, Math.abs(y1 - y0));
        return {
            xPct: Math.round(left * 10) / 10,
            yPct: Math.round(top * 10) / 10,
            wPct: Math.round(wPct * 10) / 10,
            hPct: Math.round(hPct * 10) / 10,
            angle: 0,
        };
    },

    onDrawTouchStart(event) {
        const tool = this.data.annotationTool;
        if (!this.data.textEditMode || (tool !== 'shape' && tool !== 'brush' && tool !== 'mosaic')) return;
        const sheetIndex = Number(event.currentTarget.dataset.sheet);
        const touch = (event.touches && event.touches[0]) || (event.changedTouches && event.changedTouches[0]);
        if (!touch) return;
        const startClientX = Number(touch.clientX);
        const startClientY = Number(touch.clientY);
        const startDraw = (rect) => {
            if (!rect || !(rect.width > 0) || !(rect.height > 0)) return;
            const x = Math.max(0, Math.min(100, ((startClientX - rect.left) / rect.width) * 100));
            const y = Math.max(0, Math.min(100, ((startClientY - rect.top) / rect.height) * 100));
            const uid = tool + '-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6);
            if (tool === 'shape') {
                const widthOpt = STROKE_WIDTH_OPTIONS.find((opt) => opt.key === this.data.shapeWidthKey) || STROKE_WIDTH_OPTIONS[1];
                const shapeType = this.data.activeShapeType || 'rect';
                const draftShape = Object.assign({
                    uid,
                    sheetIndex,
                    shapeType,
                    color: this.data.shapeColor || '#E53935',
                    widthKey: widthOpt.key,
                    strokeWidth: widthOpt.shapePct,
                    borderRpx: widthOpt.borderRpx,
                }, this.buildDraggedShapeBox(shapeType, rect, x, y, x, y));
                this._activeDraw = { tool: 'shape', uid, sheetIndex, rect, startX: x, startY: y, moved: false, draft: draftShape };
                this.setData({ selectedShapeUid: '', sheetIndex });
            } else if (tool === 'brush') {
                const widthOpt = STROKE_WIDTH_OPTIONS.find((opt) => opt.key === this.data.brushWidthKey) || STROKE_WIDTH_OPTIONS[1];
                const draftStroke = {
                    uid,
                    sheetIndex,
                    color: this.data.brushColor || '#E53935',
                    widthPct: widthOpt.brushPct,
                    points: [{ x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 }],
                };
                this._activeDraw = { tool: 'brush', uid, sheetIndex, rect, startX: x, startY: y, moved: false, draft: draftStroke, lastRender: 0 };
                this.setData({ selectedDrawUid: '', selectedDrawKind: '', sheetIndex });
                this.refreshSheetAnnotationImage(sheetIndex, [draftStroke], []);
            } else if (tool === 'mosaic') {
                const sizeOpt = MOSAIC_SIZE_OPTIONS.find((opt) => opt.key === this.data.mosaicSizeKey) || MOSAIC_SIZE_OPTIONS[1];
                const mode = this.data.mosaicMode === 'rect' ? 'rect' : 'brush';
                const draftMosaic = mode === 'rect'
                    ? { uid, sheetIndex, mode: 'rect', blockPct: sizeOpt.blockPct, xPct: x, yPct: y, wPct: 0, hPct: 0, angle: 0 }
                    : { uid, sheetIndex, mode: 'brush', blockPct: sizeOpt.blockPct, brushPct: sizeOpt.brushPct, points: [{ x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 }] };
                this._activeDraw = { tool: 'mosaic', uid, sheetIndex, rect, startX: x, startY: y, moved: false, draft: draftMosaic, lastRender: 0 };
                this.setData({ selectedDrawUid: '', selectedDrawKind: '', sheetIndex });
                this.ensureMosaicSampler(sheetIndex).then(() => {
                    if (this._activeDraw && this._activeDraw.uid === uid) {
                        this.refreshSheetAnnotationImage(sheetIndex, [], [this._activeDraw.draft]);
                    }
                });
            }
        };
        const cachedRect = this._drawRect && this._drawRect.sheetIndex === sheetIndex ? this._drawRect.rect : null;
        if (cachedRect) {
            startDraw(cachedRect);
        } else {
            this.measureDrawSheet(sheetIndex).then(startDraw);
        }
    },

    onDrawTouchMove(event) {
        const draw = this._activeDraw;
        if (!draw || !draw.rect) return;
        const touch = (event.touches && event.touches[0]) || (event.changedTouches && event.changedTouches[0]);
        if (!touch) return;
        const x = Math.max(0, Math.min(100, ((Number(touch.clientX) - draw.rect.left) / draw.rect.width) * 100));
        const y = Math.max(0, Math.min(100, ((Number(touch.clientY) - draw.rect.top) / draw.rect.height) * 100));
        const now = Date.now();
        if (draw.tool === 'shape') {
            if (Math.hypot(x - draw.startX, y - draw.startY) >= 1.5) draw.moved = true;
            if (!draw.moved) return;
            if (draw.lastRender && now - draw.lastRender < 25) return;
            draw.lastRender = now;
            Object.assign(draw.draft, this.buildDraggedShapeBox(draw.draft.shapeType, draw.rect, draw.startX, draw.startY, x, y));
            const previewShapes = (this.data.placedShapes || []).concat(draw.draft);
            this.setData({ placedShapesBySheet: this.computePlacedShapesBySheet(this.data.sheets, previewShapes) });
        } else if (draw.tool === 'brush') {
            const pts = draw.draft.points;
            const last = pts[pts.length - 1];
            if (last && Math.hypot(x - last.x, y - last.y) < 0.6) return;
            draw.moved = true;
            pts.push({ x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 });
            if (draw.lastRender && now - draw.lastRender < 32) return;
            draw.lastRender = now;
            this.refreshSheetAnnotationImage(draw.sheetIndex, [draw.draft], []);
        } else if (draw.tool === 'mosaic') {
            if (draw.draft.mode === 'rect') {
                draw.draft.xPct = Math.round(Math.min(draw.startX, x) * 10) / 10;
                draw.draft.yPct = Math.round(Math.min(draw.startY, y) * 10) / 10;
                draw.draft.wPct = Math.round(Math.abs(x - draw.startX) * 10) / 10;
                draw.draft.hPct = Math.round(Math.abs(y - draw.startY) * 10) / 10;
                if (draw.draft.wPct >= 1.2 && draw.draft.hPct >= 1.2) draw.moved = true;
            } else {
                const pts = draw.draft.points;
                const last = pts[pts.length - 1];
                if (last && Math.hypot(x - last.x, y - last.y) < 0.8) return;
                draw.moved = true;
                pts.push({ x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 });
            }
            if (draw.lastRender && now - draw.lastRender < 36) return;
            draw.lastRender = now;
            this.refreshSheetAnnotationImage(draw.sheetIndex, [], [draw.draft]);
        }
    },

    onDrawTouchEnd() {
        const draw = this._activeDraw;
        this._activeDraw = null;
        if (!draw) return;
        const clearDraftKey = 'sheetAnnotationImages[' + draw.sheetIndex + ']';
        if (draw.tool === 'shape') {
            if (!draw.moved) {
                this.setData({ placedShapesBySheet: this.computePlacedShapesBySheet(this.data.sheets, this.data.placedShapes) });
                return;
            }
            const placedShapes = (this.data.placedShapes || []).concat(draw.draft);
            this.setData({
                placedShapes,
                placedShapesBySheet: this.computePlacedShapesBySheet(this.data.sheets, placedShapes),
                selectedShapeUid: draw.draft.uid,
            });
            this.scheduleProjectSave();
        } else if (draw.tool === 'brush') {
            if (!draw.moved && (!draw.draft.points || draw.draft.points.length <= 1)) {
                this.setData({ [clearDraftKey]: '' });
                return;
            }
            const box = this.finalizePointsBox(draw.draft.points, (draw.draft.widthPct || 1) + 1.5);
            const finalized = Object.assign({}, draw.draft, box);
            const placedStrokes = (this.data.placedStrokes || []).concat(finalized);
            this.setData({
                [clearDraftKey]: '',
                placedStrokes,
                placedStrokesBySheet: this.computePlacedDrawObjectsBySheet(this.data.sheets, placedStrokes, 'stroke'),
                selectedDrawUid: finalized.uid,
                selectedDrawKind: 'stroke',
            });
            this.scheduleProjectSave();
        } else if (draw.tool === 'mosaic') {
            if (draw.draft.mode === 'rect' && (draw.draft.wPct < 1.2 || draw.draft.hPct < 1.2)) {
                this.setData({ [clearDraftKey]: '' });
                return;
            }
            if (draw.draft.mode !== 'rect' && !draw.moved) {
                this.setData({ [clearDraftKey]: '' });
                return;
            }
            const finalized = draw.draft.mode === 'rect'
                ? Object.assign({}, draw.draft, { angle: 0 })
                : Object.assign({}, draw.draft, this.finalizePointsBox(draw.draft.points, (draw.draft.brushPct || 4) / 2 + 1));
            const placedMosaics = (this.data.placedMosaics || []).concat(finalized);
            this.setData({
                [clearDraftKey]: '',
                placedMosaics,
                placedMosaicsBySheet: this.computePlacedDrawObjectsBySheet(this.data.sheets, placedMosaics, 'mosaic'),
                selectedDrawUid: finalized.uid,
                selectedDrawKind: 'mosaic',
            });
            this.scheduleProjectSave();
        }
    },

    onOpenTextEditMode() {
        if (this.data.processing) return;
        this._activeDraw = null;
        this._drawRect = null;
        this.setData({
            textEditMode: true,
            annotationTool: '',
            textOptionType: '',
            selectedTextUid: '',
            selectedShapeUid: '',
            selectedStampUid: '',
            selectedCanvasItem: -1,
            previewMode: 'single',
            layoutSheetVisible: false,
            collageSheetVisible: false,
            convertSheetVisible: false,
            moreSheetVisible: false,
            previewSheetVisible: false,
            editSheetVisible: false,
            exportSheetVisible: false,
            stampSheetVisible: false,
        }, () => this.focusSheet());
    },

    onFinishTextEdit() {
        this._activeDraw = null;
        this._drawRect = null;
        this.setData({
            textEditMode: false,
            textOptionType: '',
            selectedTextUid: '',
            selectedShapeUid: '',
            selectedDrawUid: '',
            selectedDrawKind: '',
            eyedropperMode: false,
            eyedropperVisible: false,
            eyedropperTarget: '',
            eyedropperSampling: false,
        });
        this.scheduleProjectSave();
    },

    onAddText() {
        if (this.data.processing || !this.data.sheets.length) return;
        this.setData({ textOptionType: '' });
        wx.showModal({
            title: '添加文本',
            editable: true,
            placeholderText: '请输入要添加的文字',
            confirmText: '添加',
            confirmColor: '#319765',
            success: async (result) => {
                if (!result.confirm) return;
                const text = String(result.content || '').trim();
                if (!text) {
                    wx.showToast({ title: '请输入文字', icon: 'none' });
                    return;
                }
                try {
                    await profileApi.checkText(text);
                    this.addTextOverlay(text);
                } catch (error) {
                    wx.showToast({
                        title: error && error.message || '内容安全检测暂不可用，请稍后重试',
                        icon: 'none',
                    });
                }
            },
        });
    },

    addTextOverlay(text) {
        const font = TEXT_FONTS[this.data.textFontIndex] || TEXT_FONTS[0];
        const color = this.data.textColorIndex >= 0
            ? (TEXT_COLORS[this.data.textColorIndex] || TEXT_COLORS[0]).value
            : (normalizeHexColor(this.data.textCustomColor) || TEXT_COLORS[0].value);
        const background = this.data.textBackgroundIndex >= 0
            ? (TEXT_BACKGROUNDS[this.data.textBackgroundIndex] || TEXT_BACKGROUNDS[0]).value
            : (normalizeHexColor(this.data.textCustomBackground) || '#FFFFFF');
        const sizeVal = this.data.textSizeIndex >= 0 && TEXT_SIZES[this.data.textSizeIndex]
            ? Number(TEXT_SIZES[this.data.textSizeIndex].value)
            : textSizePtToValue(this.data.textCustomSizePt);
        const size = { value: sizeVal };
        const uid = 'text-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6);
        const cleanText = String(text).slice(0, 120);
        const activeSheet = this.data.sheets[this.data.sheetIndex] || { width: 2100, height: 2970 };
        const aspect = (activeSheet.height || 2970) / Math.max(1, activeSheet.width || 2100);
        const lines = cleanText.split(/\r?\n/);
        const maxUnits = lines.reduce(function (best, line) {
            let units = 0;
            Array.from(line).forEach(function (ch) { units += ch.charCodeAt(0) <= 127 ? 0.62 : 1.05; });
            return Math.max(best, units);
        }, 1);
        const wPct = Math.max(16, Math.min(72, Math.round(maxUnits * Number(size.value) * aspect + 10)));
        const hPct = Math.max(11, Math.min(28, Math.round((lines.length * Number(size.value) * 1.45 + 4.5) * 10) / 10));
        const xPct = Math.max(4, Math.min(96 - wPct, Math.round(((100 - wPct) / 2) * 10) / 10));
        const placedTexts = this.data.placedTexts.concat({
            uid,
            text: cleanText,
            sheetIndex: this.data.sheetIndex,
            xPct,
            yPct: Math.max(4, Math.min(96 - hPct, 74 - hPct / 2)),
            wPct,
            hPct,
            angle: 0,
            fontKey: font.key,
            color,
            background,
            fontSize: size.value,
        });
        const placedTextsBySheet = this.computePlacedTextsBySheet(this.data.sheets, placedTexts);
        this.setData({
            textEditMode: true,
            placedTexts,
            placedTextsBySheet,
            selectedTextUid: uid,
            selectedStampUid: '',
            selectedCanvasItem: -1,
        });
        this.scheduleProjectSave();
    },

    applyTextStyleToSelected(patch) {
        if (!this.data.selectedTextUid) return;
        const placedTexts = this.data.placedTexts.map(item => item.uid === this.data.selectedTextUid
            ? Object.assign({}, item, patch)
            : item);
        this.setData({
            placedTexts,
            placedTextsBySheet: this.computePlacedTextsBySheet(this.data.sheets, placedTexts),
        });
        this.scheduleProjectSave();
    },

    onTextFontTap() {
        this.setData({ textOptionType: this.data.textOptionType === 'font' ? '' : 'font' });
    },

    onTextColorTap() {
        this.setData({ textOptionType: this.data.textOptionType === 'color' ? '' : 'color' });
    },

    onTextSizeTap() {
        this.setData({ textOptionType: this.data.textOptionType === 'size' ? '' : 'size' });
    },

    onTextBackgroundTap() {
        this.setData({ textOptionType: this.data.textOptionType === 'background' ? '' : 'background' });
    },

    onCloseTextOption() {
        this.setData({ textOptionType: '' });
    },

    onSelectTextFont(event) {
        const index = Number(event.currentTarget.dataset.index);
        const font = TEXT_FONTS[index];
        if (!font) return;
        this.setData({ textFontIndex: index, textOptionType: '' });
        this.applyTextStyleToSelected({ fontKey: font.key });
    },

    onSelectTextColor(event) {
        const index = Number(event.currentTarget.dataset.index);
        const color = TEXT_COLORS[index];
        if (!color) return;
        this.setData({ textColorIndex: index, textCustomColor: color.value, textOptionType: '' });
        this.applyTextStyleToSelected({ color: color.value });
    },

    onSelectTextBackground(event) {
        const index = Number(event.currentTarget.dataset.index);
        const background = TEXT_BACKGROUNDS[index];
        if (!background) return;
        const patch = { textBackgroundIndex: index, textOptionType: '' };
        if (background.value !== 'transparent') patch.textCustomBackground = background.value;
        this.setData(patch);
        this.applyTextStyleToSelected({ background: background.value });
    },

    applyCustomTextColor(kind, color) {
        if (kind === 'background') {
            this.setData({ textBackgroundIndex: -1, textCustomBackground: color });
            this.applyTextStyleToSelected({ background: color });
            return;
        }
        this.setData({ textColorIndex: -1, textCustomColor: color });
        this.applyTextStyleToSelected({ color });
    },

    onCustomHexInput(event) {
        const rawKind = event && event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.kind;
        const kind = (rawKind === 'background' || rawKind === 'shape' || rawKind === 'brush') ? rawKind : 'color';
        const raw = String(event && event.detail && event.detail.value || '').trim().toUpperCase();
        const normalized = normalizeHexColor(raw);
        if (kind === 'shape') {
            this.draftCustomShapeHex = raw;
            if (normalized) this.onSelectShapeColor({ currentTarget: { dataset: { color: normalized } } });
        } else if (kind === 'brush') {
            this.draftCustomBrushHex = raw;
            if (normalized) this.onSelectBrushColor({ currentTarget: { dataset: { color: normalized } } });
        } else if (kind === 'background') {
            this.draftCustomBackgroundHex = raw;
            if (normalized) this.applyCustomTextColor('background', normalized);
        } else {
            this.draftCustomColorHex = raw;
            if (normalized) this.applyCustomTextColor('color', normalized);
        }
    },

    onCustomHexApply(event) {
        const rawKind = event && event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.kind;
        const kind = (rawKind === 'background' || rawKind === 'shape' || rawKind === 'brush') ? rawKind : 'color';
        const raw = (event && event.detail && event.detail.value !== undefined)
            ? event.detail.value
            : (kind === 'shape'
                ? (this.draftCustomShapeHex !== undefined ? this.draftCustomShapeHex : this.data.shapeColor)
                : kind === 'brush'
                ? (this.draftCustomBrushHex !== undefined ? this.draftCustomBrushHex : this.data.brushColor)
                : kind === 'background'
                ? (this.draftCustomBackgroundHex !== undefined ? this.draftCustomBackgroundHex : this.data.textCustomBackground)
                : (this.draftCustomColorHex !== undefined ? this.draftCustomColorHex : this.data.textCustomColor));
        const normalized = normalizeHexColor(raw);
        if (!normalized) {
            if (event && event.type === 'tap') {
                wx.showToast({ title: '请输入 #RRGGBB 格式颜色', icon: 'none' });
            }
            return;
        }
        if (kind === 'shape') {
            this.onSelectShapeColor({ currentTarget: { dataset: { color: normalized } } });
        } else if (kind === 'brush') {
            this.onSelectBrushColor({ currentTarget: { dataset: { color: normalized } } });
        } else {
            this.applyCustomTextColor(kind, normalized);
        }
        if (event && (event.type === 'tap' || event.type === 'confirm')) {
            this.setData({ textOptionType: '' });
        }
    },

    onOpenCustomTextColor(event) {
        const kind = event && event.currentTarget && event.currentTarget.dataset &&
            event.currentTarget.dataset.kind === 'background' ? 'background' : 'color';
        const current = kind === 'background'
            ? this.data.textCustomBackground
            : this.data.textCustomColor;
        this.setData({ textOptionType: '', eyedropperMode: false }, () => {
            wx.showModal({
                title: kind === 'background' ? '自定义背景色' : '自定义文字颜色',
                content: current,
                editable: true,
                placeholderText: '输入 #RRGGBB 或 #RGB',
                confirmText: '应用',
                confirmColor: '#319765',
                success: (result) => {
                    if (!result.confirm) return;
                    const color = normalizeHexColor(result.content);
                    if (!color) {
                        wx.showToast({ title: '请输入正确的颜色值', icon: 'none' });
                        return;
                    }
                    this.applyCustomTextColor(kind, color);
                },
            });
        });
    },

    onOpenCustomAnnotationColor(event) {
        const kind = event && event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.kind;
        if (kind !== 'shape' && kind !== 'brush') return;
        const current = kind === 'shape' ? (this.data.shapeColor || '#E53935') : (this.data.brushColor || '#E53935');
        wx.showModal({
            title: kind === 'shape' ? '自定义形状颜色' : '自定义画笔颜色',
            editable: true,
            placeholderText: '输入 #RRGGBB 或 #RGB',
            content: current,
            confirmText: '应用',
            success: (res) => {
                if (!res.confirm) return;
                const color = normalizeHexColor(res.content);
                if (!color) {
                    wx.showToast({ title: '请输入 16 进制色值，如 #FF3B30', icon: 'none' });
                    return;
                }
                if (kind === 'shape') {
                    this.onSelectShapeColor({ currentTarget: { dataset: { color } } });
                } else {
                    this.onSelectBrushColor({ currentTarget: { dataset: { color } } });
                }
            },
        });
    },

    onStartEyedropper(event) {
        const rawKind = event && event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.kind;
        const kind = (rawKind === 'background' || rawKind === 'shape' || rawKind === 'brush') ? rawKind : 'color';
        const sheetIdx = Number(this.data.sheetIndex || 0);
        const initialColor = kind === 'background'
            ? (this.data.textCustomBackground || '#FFFFFF')
            : kind === 'shape'
            ? (this.data.shapeColor || '#E53935')
            : kind === 'brush'
            ? (this.data.brushColor || '#E53935')
            : (this.data.textCustomColor || '#111815');
        this.clearEyedropperEdgeScroll();
        this._eyedropperLayout = null;
        this._eyedropperSamplers = Object.create(null);
        this._eyedropperSamplerPromises = Object.create(null);
        this._eyedropperDragging = false;
        this._eyedropperLastPoint = null;
        this._eyedropperLastMove = 0;
        const placeholderCells = new Array(81).fill(initialColor);
        this.setData({
            textOptionType: '',
            eyedropperMode: true,
            eyedropperVisible: false,
            eyedropperTarget: kind,
            eyedropperSampling: false,
            eyedropperSheetIndex: sheetIdx,
            eyedropperXPct: 50,
            eyedropperYPct: 50,
            eyedropperClientX: 0,
            eyedropperClientY: 0,
            eyedropperColor: initialColor,
            eyedropperCells: placeholderCells,
        }, () => {
            this.measureEyedropperLayout();
            this.ensureEyedropperSampler(sheetIdx);
        });
    },

    clearEyedropperEdgeScroll() {
        if (this._eyedropperEdgeTimer) {
            clearInterval(this._eyedropperEdgeTimer);
            this._eyedropperEdgeTimer = null;
        }
        this._eyedropperEdgeDir = 0;
    },

    resetEyedropperState() {
        this.clearEyedropperEdgeScroll();
        this.eyedropperBusy = false;
        this._eyedropperLayout = null;
        this._eyedropperSamplers = Object.create(null);
        this._eyedropperSamplerPromises = Object.create(null);
        this._eyedropperDragging = false;
        this._eyedropperLastPoint = null;
        this._eyedropperLastMove = 0;
    },

    onCancelEyedropper() {
        if (!this.data.eyedropperMode && !this.data.eyedropperSampling) return;
        this.resetEyedropperState();
        this.setData({
            eyedropperMode: false,
            eyedropperVisible: false,
            eyedropperTarget: '',
            eyedropperSampling: false,
            eyedropperCells: [],
        });
    },

    onConfirmEyedropper() {
        if (!this.data.eyedropperMode) return;
        const kind = this.data.eyedropperTarget || 'color';
        const color = normalizeHexColor(this.data.eyedropperColor);
        if (color) {
            if (kind === 'shape') {
                this.onSelectShapeColor({ currentTarget: { dataset: { color } } });
            } else if (kind === 'brush') {
                this.onSelectBrushColor({ currentTarget: { dataset: { color } } });
            } else {
                this.applyCustomTextColor(kind === 'background' ? 'background' : 'color', color);
            }
        }
        this.resetEyedropperState();
        this.setData({
            eyedropperMode: false,
            eyedropperVisible: false,
            eyedropperTarget: '',
            eyedropperSampling: false,
            eyedropperCells: [],
        });
    },

    measureEyedropperLayout() {
        return new Promise((resolve) => {
            const query = wx.createSelectorQuery();
            query.select('.preview-stage').boundingClientRect();
            query.selectAll('.doc-sheet-card').boundingClientRect();
            query.select('.preview-stage').scrollOffset();
            query.select('.eyedropper-hint').boundingClientRect();
            query.exec(([stage, rects, offset, hint]) => {
                if (!this.data.eyedropperMode || !stage || !Array.isArray(rects) || !rects.length) {
                    resolve(null);
                    return;
                }
                const scrollStart = offset && Number.isFinite(offset.scrollTop) ? offset.scrollTop : (this.scrollTop || 0);
                this.scrollTop = scrollStart;
                const last = rects[rects.length - 1];
                const maxScroll = Math.max(0, last.top + last.height - stage.top + scrollStart - stage.height);
                const hintTop = hint && Number.isFinite(hint.top) ? hint.top : (stage.top + stage.height);
                this._eyedropperLayout = { stage, rects, scrollStart, maxScroll, hintTop };
                if (this.data.dragScrollTop !== scrollStart) {
                    this.setData({ dragScrollTop: scrollStart });
                }
                resolve(this._eyedropperLayout);
            });
        });
    },

    resolveEyedropperHit(touchX, touchY) {
        const layout = this._eyedropperLayout;
        if (!layout || !Array.isArray(layout.rects) || !layout.rects.length) {
            return { sheetIndex: -1, inside: false };
        }
        const delta = (this.scrollTop || 0) - layout.scrollStart;
        for (let i = 0; i < layout.rects.length; i += 1) {
            const rect = layout.rects[i];
            if (!rect || !(rect.width > 0) || !(rect.height > 0)) continue;
            const top = rect.top - delta;
            const bottom = rect.bottom - delta;
            if (touchY >= top && touchY <= bottom && touchX >= rect.left && touchX <= rect.right) {
                const xRatio = Math.max(0.01, Math.min(0.99, (touchX - rect.left) / rect.width));
                const yRatio = Math.max(0.01, Math.min(0.99, (touchY - top) / rect.height));
                return { sheetIndex: i, inside: true, xRatio, yRatio };
            }
        }
        return { sheetIndex: -1, inside: false };
    },

    updateEyedropperEdgeScroll(touchY) {
        const layout = this._eyedropperLayout;
        if (!this.data.eyedropperMode || !this._eyedropperDragging || !layout || layout.maxScroll <= 0) {
            this.clearEyedropperEdgeScroll();
            return;
        }
        const topEdge = layout.stage.top + 52;
        const bottomEdge = Math.min(layout.stage.top + layout.stage.height, layout.hintTop) - 52;
        const dir = touchY < topEdge ? -1 : touchY > bottomEdge ? 1 : 0;
        this._eyedropperEdgeDir = dir;
        if (!dir) {
            this.clearEyedropperEdgeScroll();
            return;
        }
        if (this._eyedropperEdgeTimer) return;
        this._eyedropperEdgeTimer = setInterval(() => {
            if (!this.data.eyedropperMode || !this._eyedropperDragging || !this._eyedropperLayout) {
                this.clearEyedropperEdgeScroll();
                return;
            }
            const curLayout = this._eyedropperLayout;
            const curDir = this._eyedropperEdgeDir || 0;
            if (!curDir) {
                this.clearEyedropperEdgeScroll();
                return;
            }
            const nextTop = Math.min(curLayout.maxScroll, Math.max(0, (this.scrollTop || 0) + 12 * curDir));
            if (nextTop !== this.scrollTop) {
                this.setData({ dragScrollTop: nextTop });
            }
        }, 24);
    },

    async ensureEyedropperSampler(sheetIndex, initialXRatio, initialYRatio) {
        const sheet = this.data.sheets && this.data.sheets[sheetIndex];
        if (!this.data.eyedropperMode || !sheet) return null;
        if (!this._eyedropperSamplers) this._eyedropperSamplers = Object.create(null);
        if (!this._eyedropperSamplerPromises) this._eyedropperSamplerPromises = Object.create(null);
        if (this._eyedropperSamplers[sheetIndex]) {
            return this._eyedropperSamplers[sheetIndex];
        }
        if (this._eyedropperSamplerPromises[sheetIndex]) {
            return this._eyedropperSamplerPromises[sheetIndex];
        }
        this.setData({ eyedropperSampling: true });
        const promise = (async () => {
            try {
                if (typeof scanPages.createSheetSampler === 'function') {
                    const sampler = await scanPages.createSheetSampler(
                        this.data.pages,
                        sheet,
                        this.data.placedStampsBySheet[sheetIndex],
                        this.data.placedTextsBySheet[sheetIndex]
                    );
                    if (!this.data.eyedropperMode) return null;
                    this._eyedropperSamplers[sheetIndex] = sampler;
                    const pt = this._eyedropperLastPoint;
                    const liveHit = pt ? this.resolveEyedropperHit(pt.clientX, pt.clientY) : null;
                    if (liveHit && liveHit.inside && liveHit.sheetIndex === sheetIndex) {
                        const result = sampler.sampleMagnifier(liveHit.xRatio, liveHit.yRatio, 9, 2);
                        this.setData({
                            eyedropperColor: result.color,
                            eyedropperCells: result.cells,
                        });
                    } else if (Number.isFinite(initialXRatio) && Number.isFinite(initialYRatio)
                        && this.data.eyedropperSheetIndex === sheetIndex) {
                        const result = sampler.sampleMagnifier(initialXRatio, initialYRatio, 9, 2);
                        this.setData({
                            eyedropperColor: result.color,
                            eyedropperCells: result.cells,
                        });
                    }
                    return sampler;
                }
                const fallbackColor = await scanPages.sampleSheetColor(
                    this.data.pages,
                    sheet,
                    this.data.placedStampsBySheet[sheetIndex],
                    this.data.placedTextsBySheet[sheetIndex],
                    Number.isFinite(initialXRatio) ? initialXRatio : 0.5,
                    Number.isFinite(initialYRatio) ? initialYRatio : 0.5
                );
                if (this.data.eyedropperMode && fallbackColor) {
                    this.setData({
                        eyedropperColor: fallbackColor,
                        eyedropperCells: new Array(81).fill(fallbackColor),
                    });
                }
                return null;
            } catch {
                return null;
            } finally {
                if (this._eyedropperSamplerPromises && this._eyedropperSamplerPromises[sheetIndex] === promise) {
                    delete this._eyedropperSamplerPromises[sheetIndex];
                }
                const pendingCount = this._eyedropperSamplerPromises
                    ? Object.keys(this._eyedropperSamplerPromises).length
                    : 0;
                if (this.data.eyedropperMode && pendingCount === 0) {
                    this.setData({ eyedropperSampling: false });
                }
            }
        })();
        this._eyedropperSamplerPromises[sheetIndex] = promise;
        return promise;
    },

    applyEyedropperAtClientPoint(touchX, touchY, visible) {
        const layout = this._eyedropperLayout;
        if (!layout) return;
        const minY = layout.stage.top;
        const maxY = Math.min(layout.stage.top + layout.stage.height, layout.hintTop);
        const clampedX = Math.max(layout.stage.left, Math.min(layout.stage.left + layout.stage.width, touchX));
        const clampedY = Math.max(minY, Math.min(maxY, touchY));
        const hit = this.resolveEyedropperHit(clampedX, clampedY);
        const nextData = {
            eyedropperClientX: Math.round(clampedX * 10) / 10,
            eyedropperClientY: Math.round(clampedY * 10) / 10,
        };
        if (typeof visible === 'boolean') nextData.eyedropperVisible = visible;
        if (hit.inside) {
            nextData.eyedropperSheetIndex = hit.sheetIndex;
            nextData.eyedropperXPct = Math.round(hit.xRatio * 1000) / 10;
            nextData.eyedropperYPct = Math.round(hit.yRatio * 1000) / 10;
            const cached = this._eyedropperSamplers && this._eyedropperSamplers[hit.sheetIndex];
            if (cached) {
                const sampled = cached.sampleMagnifier(hit.xRatio, hit.yRatio, 9, 2);
                nextData.eyedropperColor = sampled.color;
                nextData.eyedropperCells = sampled.cells;
                this.setData(nextData);
            } else {
                this.setData(nextData);
                this.ensureEyedropperSampler(hit.sheetIndex, hit.xRatio, hit.yRatio);
            }
        } else {
            const bg = '#EFF2F0';
            nextData.eyedropperColor = bg;
            nextData.eyedropperCells = new Array(81).fill(bg);
            this.setData(nextData);
        }
    },

    updateEyedropperFromEvent(event, forceUpdate, visible) {
        if (!this.data.eyedropperMode) return;
        const touch = (event.touches && event.touches[0])
            || (event.changedTouches && event.changedTouches[0]);
        if (!touch) {
            if (visible === false && this.data.eyedropperVisible) {
                this.setData({ eyedropperVisible: false });
            }
            return;
        }
        const touchX = Number(touch.clientX);
        const touchY = Number(touch.clientY);
        if (!Number.isFinite(touchX) || !Number.isFinite(touchY)) return;
        this._eyedropperLastPoint = { clientX: touchX, clientY: touchY };
        const now = Date.now();
        if (!forceUpdate && this._eyedropperLastMove && now - this._eyedropperLastMove < 25) return;
        this._eyedropperLastMove = now;
        if (this._eyedropperLayout) {
            this.applyEyedropperAtClientPoint(touchX, touchY, visible);
            if (this._eyedropperDragging) this.updateEyedropperEdgeScroll(touchY);
            return;
        }
        this.measureEyedropperLayout().then((layout) => {
            if (!this.data.eyedropperMode || !layout) return;
            this.applyEyedropperAtClientPoint(touchX, touchY, visible);
            if (this._eyedropperDragging) this.updateEyedropperEdgeScroll(touchY);
        });
    },

    onEyedropperTouchStart(event) {
        this._eyedropperLastMove = 0;
        this._eyedropperDragging = true;
        if (!this._eyedropperLayout) {
            this.measureEyedropperLayout();
        }
        this.updateEyedropperFromEvent(event, true, true);
    },

    onEyedropperTouchMove(event) {
        this.updateEyedropperFromEvent(event, false, true);
    },

    onEyedropperTouchEnd(event) {
        this._eyedropperDragging = false;
        this.clearEyedropperEdgeScroll();
        this.updateEyedropperFromEvent(event, true, false);
    },

    onEyedropperTap(event) {
        this._eyedropperDragging = false;
        this.clearEyedropperEdgeScroll();
        this.updateEyedropperFromEvent(event, true, false);
    },

    onSelectTextSize(event) {
        const index = Number(event.currentTarget.dataset.index);
        const size = TEXT_SIZES[index];
        if (!size) return;
        this.setData({ textSizeIndex: index, textCustomSizePt: size.pt, textOptionType: '' });
        this.applyTextStyleToSelected({
            fontSize: size.value,
            hPct: Math.max(11, Math.min(36, Math.round((Number(size.value) * 1.45 + 4.5) * 10) / 10)),
        });
    },

    applyCustomTextSizePt(pt) {
        const clamped = clampTextSizePt(pt);
        const value = textSizePtToValue(clamped);
        const exactIdx = TEXT_SIZES.findIndex(item => item.pt === clamped);
        this.setData({
            textSizeIndex: exactIdx,
            textCustomSizePt: clamped,
        });
        this.applyTextStyleToSelected({
            fontSize: value,
            hPct: Math.max(9, Math.min(44, Math.round((value * 1.45 + 4.5) * 10) / 10)),
        });
    },

    onCustomTextSizeChanging(event) {
        this.applyCustomTextSizePt(event && event.detail && event.detail.value);
    },

    onCustomTextSizeChange(event) {
        this.applyCustomTextSizePt(event && event.detail && event.detail.value);
    },

    onStepCustomTextSize(event) {
        const delta = Number(event && event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.delta || 0);
        this.applyCustomTextSizePt(Number(this.data.textCustomSizePt || 22) + delta);
    },

    onDeleteSelectedText() {
        if (!this.data.selectedTextUid) {
            wx.showToast({ title: '请先选中要删除的文本', icon: 'none' });
            return;
        }
        this.onDeleteText({ currentTarget: { dataset: { uid: this.data.selectedTextUid } } });
    },

    onDeleteText(event) {
        const uid = event && event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.uid;
        if (!uid) return;
        const placedTexts = this.data.placedTexts.filter(function (item) { return item.uid !== uid; });
        this.setData({
            placedTexts,
            placedTextsBySheet: this.computePlacedTextsBySheet(this.data.sheets, placedTexts),
            selectedTextUid: '',
        });
        this.scheduleProjectSave();
    },

    onSelectText(event) {
        const uid = event.currentTarget.dataset.uid;
        const sheetIndex = Number(event.currentTarget.dataset.sheet);
        const sheet = this.data.sheets[sheetIndex];
        if (!sheet) return;
        const textItem = this.data.placedTexts.find(function (item) { return item.uid === uid; });
        if (this.data.textEditMode && this.data.selectedTextUid === uid && textItem) {
            wx.showModal({
                title: '编辑文本',
                editable: true,
                content: textItem.text,
                placeholderText: '请输入文字',
                confirmText: '保存',
                confirmColor: '#319765',
                success: async (result) => {
                    if (!result.confirm) return;
                    const nextText = String(result.content || '').trim();
                    if (!nextText) return;
                    try {
                        await profileApi.checkText(nextText);
                        this.applyTextStyleToSelected({ text: nextText.slice(0, 120) });
                    } catch (error) {
                        wx.showToast({
                            title: error && error.message || '内容安全检测暂不可用，请稍后重试',
                            icon: 'none',
                        });
                    }
                },
            });
            return;
        }
        const stylePatch = {};
        if (textItem) {
            const fontIndex = TEXT_FONTS.findIndex(function (item) { return item.key === textItem.fontKey; });
            if (fontIndex >= 0) stylePatch.textFontIndex = fontIndex;
            const sizeVal = Number(textItem.fontSize) || 5.5;
            const sizePt = textSizeValueToPt(sizeVal);
            const exactSizeIdx = TEXT_SIZES.findIndex(item => item.pt === sizePt);
            stylePatch.textSizeIndex = exactSizeIdx;
            stylePatch.textCustomSizePt = sizePt;
            const color = normalizeHexColor(textItem.color) || TEXT_COLORS[0].value;
            const colorIndex = TEXT_COLORS.findIndex(function (item) { return item.value === color; });
            stylePatch.textColorIndex = colorIndex;
            stylePatch.textCustomColor = color;
            const background = textItem.background || 'transparent';
            const backgroundIndex = TEXT_BACKGROUNDS.findIndex(function (item) { return item.value === background; });
            stylePatch.textBackgroundIndex = backgroundIndex;
            if (backgroundIndex !== 0) {
                stylePatch.textCustomBackground = normalizeHexColor(background) || '#FFFFFF';
            }
        }
        const first = sheet.first;
        this.setData({
            ...stylePatch,
            textEditMode: true,
            collageSheetVisible: false,
            stampSheetVisible: false,
            exportSheetVisible: false,
            moreSheetVisible: false,
            selectedTextUid: uid,
            selectedStampUid: '',
            selectedCanvasItem: -1,
            sheetIndex,
            currentIndex: first,
            currentPage: this.data.pages[first],
        });
    },

    onOpenStampSheet() {
        if (this.data.processing) return;
        this.setData({
            stampSheetVisible: true,
            collageSheetVisible: false,
            layoutSheetVisible: false,
            convertSheetVisible: false,
            moreSheetVisible: false,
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
            selectedTextUid: '',
            selectedCanvasItem: -1,
            stampSheetVisible: false,
        });
        this.scheduleProjectSave();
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
        this.scheduleProjectSave();
        wx.showToast({ title: '已为全部 ' + this.data.sheets.length + ' 页加盖骑缝章', icon: 'none' });
    },

    onClearCrossPageStamp() {
        const placedStampsBySheet = this.computePlacedStampsBySheet(this.data.sheets, this.data.placedStamps, null);
        this.setData({ crossPageStamp: null, placedStampsBySheet });
        this.scheduleProjectSave();
    },

    onSelectStamp(event) {
        const uid = event.currentTarget.dataset.uid;
        const sheetIndex = Number(event.currentTarget.dataset.sheet);
        const first = this.data.sheets[sheetIndex].first;
        this.setData({ selectedStampUid: uid, selectedTextUid: '', selectedCanvasItem: -1, sheetIndex,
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
        this.scheduleProjectSave();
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

const previewFile = require('../../utils/files/file-preview');
const auth = require('../../utils/core/auth');
const convertQueue = require('../../utils/files/convert-queue');
const pdfInput = require('../../utils/pdf/pdf-input');
const pdfClient = require('../../utils/pdf/pdf-client');
const pdfTools = require('../../utils/pdf/pdf-tool-registry');
const toolOptions = require('../../utils/pdf/pdf-tool-options');
const wallet = require('../../utils/wallet/wallet');
const fileFilter = require('../../utils/files/file-filter');
const filesStore = require('../../utils/files/files');
const downloadToLocalFile = require('../../utils/files/file-download');
const orderApi = require('../../utils/wallet/order-api');
const reconvert = require('../../utils/files/reconvert');
const { formatSize } = require('../../utils/core/format');

function convertSheetTitleForExtension(ext) {
    if (ext === 'pdf') return 'PDF 转换';
    if (ext === 'doc' || ext === 'docx') return 'Word 转换';
    if (ext === 'xls' || ext === 'xlsx') return 'Excel 转换';
    if (ext === 'ppt' || ext === 'pptx') return 'PPT 转换';
    if (['jpg', 'jpeg', 'png', 'webp'].includes(ext)) return '图片转换';
    if (ext) return ext.toUpperCase() + ' 转换';
    return '文件转换';
}

function monoIconForTool(item) {
    const iconPath = String((item && item.icon) || '');
    const match = iconPath.match(/\/([^/]+\.svg)$/);
    if (match) return '/assets/icons/mono-' + match[1];
    return '/assets/icons/menu-reconvert.svg';
}

function buildResultConvertMeta(file, currentMode) {
    const name = (file && (file.name || file.filename)) || '';
    const ext = fileFilter.getExtension(name, (file && (file.extension || file.filePath || file.url)) || '');
    const matched = typeof pdfTools.getToolsForExtension === 'function'
        ? pdfTools.getToolsForExtension(ext)
        : [];
    const tools = [{
        key: '__reconvert__',
        label: '重新转换',
        icon: '/assets/icons/menu-reconvert.svg',
    }];
    matched.forEach(item => {
        if (item.key === currentMode) return;
        tools.push({
            key: item.key,
            label: item.label,
            icon: monoIconForTool(item),
        });
    });
    return {
        convertSheetTitle: convertSheetTitleForExtension(ext),
        convertTools: tools,
    };
}

// 将文件大小格式化为列表中的可读文案。
// 整理转换结果和原文件的展示字段。
function mapCompletedFile(file, index) {
    const name = file.name || file.filename || '转换结果';
    const extension = file.extension || fileFilter.getExtension(name, file.filePath || file.url);
    return Object.assign({}, file, {
        id: file.localFileId || file.fileId || 'output-' + index,
        name,
        extension,
        icon: fileFilter.getFileIcon(name, extension),
        sizeText: formatSize(file.size),
    });
}

Page({
    ...pdfInput.picker,
    data: {
        mode: 'merge',
        multiFile: true,
        outputFormat: 'pdf',
        duhuiOptions: {},
        title: 'PDF合并',
        description: '把多个 PDF 按当前顺序合并成一份文档。',
        icon: '/assets/icons/card-pdf-merge.svg',
        fileExtensions: ['pdf'],
        sourceFormat: 'PDF',
        modeTag: '文档处理',
        actionLabel: '免费',
        actionCoins: 0,
        files: [],
        selectedFile: null,
        awaitingFiles: true,
        busy: false,
        sourceSheetVisible: false,
        sourceSheetMode: 'file',
        optionValues: {},
        primaryFields: [],
        advancedFields: [],
        hasPrimary: false,
        hasAdvanced: false,
        advancedExpanded: false,
        statusBarHeight: 20,
        navigationHeight: 64,
        conversionStep: 0,
        conversionSteps: ['提交文件', '文件转换', '生成结果'],
        conversionError: '',
        completedFiles: [],
        completedSheetVisible: false,
        convertSheetVisible: false,
        convertSheetTitle: '文件转换',
        convertTools: [],
        activeCompletedFileId: '',
        activeCompletedFileName: '',
        // 底部导航已有的操作不重复出现在「更多」弹窗里。
        resultMenuExcludedActions: ['preview', 'download', 'share', 'reconvert'],
    },

    onLoad(options) {
        const fallback = {
            key: 'merge',
            label: 'PDF合并',
            description: '从微信聊天选择多个 PDF，按列表顺序合并。',
            icon: '/assets/icons/card-pdf-merge.svg',
            extensions: ['pdf'],
            outputFormat: 'pdf',
        };
        const tool = pdfTools.getTool(options.mode) || fallback;
        const awaitingFiles = options.picked === '1' && getCurrentPages().length > 1;
        const retryTask = options.retryTaskId ? convertQueue.getTask(options.retryTaskId) : null;
        const retryState = retryTask && retryTask.retryState && retryTask.retryState.mode === tool.key
            ? retryTask.retryState
            : null;
        const app = typeof getApp === 'function' ? getApp() : null;
        const pendingRestore = options.restored === '1'
            && app && app.globalData && app.globalData.pendingPdfLoginState
            && app.globalData.pendingPdfLoginState.mode === tool.key
            ? app.globalData.pendingPdfLoginState
            : null;
        if (pendingRestore) app.globalData.pendingPdfLoginState = null;
        const restoreState = retryState || pendingRestore;
        this._tool = tool;
        const mode = tool.key;
        const actionLabels = {
            merge: '合并并保存',
            'image-pdf': '转为 PDF',
            'image-dewarp': '自动切边矫正',
            split: '拆分并保存',
            'extract-pages': '提取并保存',
            compress: '压缩并保存',
            'pdf-encrypt': '加密并保存',
            watermark: '添加水印并保存',
            ocr: '开始 OCR 转 Word',
            'ocr-excel': '开始 OCR 转 Excel',
        };
        const modeTags = {
            split: '智能拆分',
            'extract-pages': '提取页面',
            compress: '体积优化',
            watermark: '文字水印',
            'pdf-encrypt': '密码保护',
        };
        const schema = toolOptions.getToolOptionSchema(mode);
        this._optionFields = schema.fields;
        const initialValues = Object.assign({}, schema.defaults, restoreState && restoreState.optionValues);
        const visible = toolOptions.computeVisibleFields(schema.fields, initialValues);
        const effectiveOutput = (initialValues.outputFormat || tool.outputFormat || 'pdf');

        const baseActionLabel = actionLabels[mode] || '提交转换';
        this._baseActionLabel = baseActionLabel;
        const initialCost = wallet.classifyPdfMode(mode, initialValues);
        const initialCoins = Number(initialCost && initialCost.coins || 0);

        let statusBarHeight = 20;
        let navigationHeight = 64;
        try {
            const windowInfo = typeof wx !== 'undefined' && typeof wx.getWindowInfo === 'function'
                ? wx.getWindowInfo()
                : (typeof wx !== 'undefined' && typeof wx.getSystemInfoSync === 'function' ? wx.getSystemInfoSync() : null);
            const menu = typeof wx !== 'undefined' && typeof wx.getMenuButtonBoundingClientRect === 'function'
                ? wx.getMenuButtonBoundingClientRect()
                : null;
            if (windowInfo && windowInfo.statusBarHeight) statusBarHeight = windowInfo.statusBarHeight;
            const navBarHeight = menu && menu.height
                ? (menu.top - statusBarHeight) * 2 + menu.height
                : 44;
            navigationHeight = statusBarHeight + navBarHeight;
        } catch {
            // use defaults
        }

        this.setData({
            statusBarHeight,
            navigationHeight,
            ...pdfInput.inputSettings(tool),
            awaitingFiles: restoreState ? false : awaitingFiles,
            outputFormat: effectiveOutput,
            duhuiOptions: tool.duhuiOptions || {},
            title: tool.label,
            description: tool.description,
            icon: tool.icon,
            modeTag: modeTags[mode] || ('目标格式 ' + String(effectiveOutput).toUpperCase()),
            actionLabel: initialCoins > 0 ? (initialCoins + '星币') : '免费',
            actionCoins: initialCoins,
            optionValues: initialValues,
            primaryFields: visible.primaryFields,
            advancedFields: visible.advancedFields,
            hasPrimary: visible.hasPrimary,
            hasAdvanced: visible.hasAdvanced,
            advancedExpanded: false,
            sourceSheetVisible: false,
            files: restoreState && Array.isArray(restoreState.files) ? restoreState.files : [],
            selectedFile: restoreState && restoreState.selectedFile || null,
        });
        wx.setNavigationBarTitle({ title: tool.label });
        if (options.prefilled === '1') {
            const app = typeof getApp === 'function' ? getApp() : null;
            const pending = app && app.globalData && app.globalData.pendingPdfFile;
            if (pending && pending.path) {
                app.globalData.pendingPdfFile = null;
                const size = Number(pending.size || 0);
                const pendingName = pending.name || '文档.pdf';
                const pendingExt = fileFilter.getExtension(pendingName, pending.path || '');
                const file = {
                    id: 'pdf-' + Date.now(),
                    name: pendingName,
                    path: pending.path,
                    icon: fileFilter.getFileIcon(pendingName, pendingExt),
                    size,
                    sizeText: size >= 1024 ? Math.max(1, Math.round(size / 1024)) + ' KB' : Math.max(1, size) + ' B',
                    existingFile: Boolean(pending.existingFile),
                    localFileId: pending.localFileId || '',
                    fileId: pending.fileId || '',
                    url: pending.url || '',
                    isLocal: Boolean(pending.isLocal),
                };
                if (this.data.multiFile) {
                    this.setData({ files: [file], awaitingFiles: false });
                } else {
                    this.setData({ selectedFile: file, awaitingFiles: false });
                }
            }
        }
        if (awaitingFiles) {
            this.getOpenerEventChannel().once('pickedFiles', files => this.acceptFiles(files));
        }
    },

    updateOptionValue(key, value) {
        const nextValues = Object.assign({}, this.data.optionValues, { [key]: value });
        const visible = toolOptions.computeVisibleFields(this._optionFields || [], nextValues);
        const patch = {
            optionValues: nextValues,
            primaryFields: visible.primaryFields,
            advancedFields: visible.advancedFields,
            hasPrimary: visible.hasPrimary,
            hasAdvanced: visible.hasAdvanced,
        };
        if (key === 'outputFormat' && value) {
            patch.outputFormat = value;
            patch.modeTag = '目标格式 ' + String(value).toUpperCase();
        }
        const costInfo = wallet.classifyPdfMode(this.data.mode, nextValues);
        const nextCoins = Number(costInfo && costInfo.coins || 0);
        patch.actionLabel = nextCoins > 0 ? (nextCoins + '星币') : '免费';
        patch.actionCoins = nextCoins;
        this.setData(patch);
    },

    onSelectOption(event) {
        const key = event.currentTarget.dataset.key;
        const value = event.currentTarget.dataset.value;
        if (!key) return;
        this.updateOptionValue(key, value);
    },

    onToggleMultiOption(event) {
        const key = event.currentTarget.dataset.key;
        const value = event.currentTarget.dataset.value;
        if (!key) return;
        const current = Array.isArray(this.data.optionValues[key])
            ? this.data.optionValues[key].slice()
            : [];
        const index = current.indexOf(value);
        if (index >= 0) {
            current.splice(index, 1);
        } else {
            current.push(value);
        }
        this.updateOptionValue(key, current);
    },

    onSwitchOption(event) {
        const key = event.currentTarget.dataset.key;
        if (!key) return;
        this.updateOptionValue(key, !!event.detail.value);
    },

    onInputOption(event) {
        const key = event.currentTarget.dataset.key;
        if (!key) return;
        this.updateOptionValue(key, event.detail.value);
    },

    onToggleAdvanced() {
        this.setData({ advancedExpanded: !this.data.advancedExpanded });
    },

    onOpenSourceSheet() {
        if (this.data.busy) return;
        this.setData({ sourceSheetVisible: true });
    },

    onCloseSourceSheet() {
        this.setData({ sourceSheetVisible: false });
    },

    acceptFiles(files) {
        if (!this.data.multiFile) {
            this.setData({ selectedFile: files[0], awaitingFiles: false });
            return;
        }
        const limit = this.data.mode === 'image-pdf' ? 50 : 20;
        const merged = this.data.files.concat(files);
        if (merged.length > limit) {
            wx.showToast({
                title: '最多选择 ' + limit + (this.data.mode === 'image-pdf' ? ' 张图片' : ' 个文件'),
                icon: 'none',
            });
        }
        this.setData({ files: merged.slice(0, limit), awaitingFiles: false });
    },

    onRemoveFile(event) {
        const id = event.currentTarget.dataset.id;
        const files = this.data.files.filter(function (file) { return file.id !== id; });
        if (!files.length) return this.keepAtLeastOneFile();
        this.setData({ files });
    },

    onMoveFile(event) {
        const id = event.currentTarget.dataset.id;
        const direction = Number(event.currentTarget.dataset.direction);
        const files = this.data.files.slice();
        const from = files.findIndex(function (file) { return file.id === id; });
        const to = from + direction;
        if (from < 0 || to < 0 || to >= files.length) return;
        const moved = files.splice(from, 1)[0];
        files.splice(to, 0, moved);
        this.setData({ files });
    },

    // 至少保留一个文件，不退出工具页，也不回到空上传区。
    keepAtLeastOneFile() {
        wx.showToast({ title: '至少保留一个文件', icon: 'none' });
    },

    onClearSelectedFile() {
        this.keepAtLeastOneFile();
    },

    // 底部「文件转换」打开转换弹窗。
    onOpenConvertSheet() {
        const file = this.data.completedFiles[0];
        if (!file || this.data.busy) return;
        const meta = this.data.convertTools && this.data.convertTools.length
            ? {}
            : buildResultConvertMeta(file, this.data.mode);
        this.setData(Object.assign(meta, {
            convertSheetVisible: true,
            completedSheetVisible: false,
        }));
    },

    onCloseConvertSheet() {
        this.setData({ convertSheetVisible: false });
    },

    async onSelectConvertTool(event) {
        const key = event.currentTarget.dataset.key;
        const file = this.data.completedFiles[0];
        this.setData({ convertSheetVisible: false });
        if (!key || !file || this.data.busy) return;
        if (key === '__reconvert__') {
            return this.onContinueConvert();
        }
        this.setData({ busy: true });
        try {
            await reconvert.openWithFile(key, file);
        } finally {
            this.setData({ busy: false });
        }
    },

    onNoop() {},

    // 底部「更多」打开当前结果文件的补充操作面板。
    onOpenMoreMenu() {
        const file = this.data.completedFiles[0];
        if (!file) return;
        this.setData({
            activeCompletedFileId: file.id,
            activeCompletedFileName: file.name,
            completedSheetVisible: true,
            convertSheetVisible: false,
        });
    },

    // 关闭文件操作面板。
    onCloseCompletedMenu() {
        this.setData({
            completedSheetVisible: false,
            activeCompletedFileId: '',
            activeCompletedFileName: '',
        });
    },

    onMoreDownloadSource() {
        this.onCloseCompletedMenu();
        return this.downloadSourceFile();
    },

    onMoreRename() {
        const file = this.findCompletedFile(this.data.activeCompletedFileId) || this.data.completedFiles[0];
        this.onCloseCompletedMenu();
        if (file) return this.renameCompletedFile(file);
    },

    onMoreDelete() {
        const file = this.findCompletedFile(this.data.activeCompletedFileId) || this.data.completedFiles[0];
        this.onCloseCompletedMenu();
        if (file) return this.deleteCompletedFile(file);
    },

    async downloadSourceFile() {
        if (this.data.busy) return;
        const source = this.data.multiFile ? (this.data.files && this.data.files[0]) : this.data.selectedFile;
        if (!source) {
            wx.showToast({ title: '未找到原文件', icon: 'none' });
            return;
        }
        const sourceName = String(source.name || source.filename || '原文件');
        const ext = fileFilter.getExtension(sourceName, source.path || source.url || '');
        const isImg = fileFilter.IMAGE_EXTENSIONS.includes(ext);
        this.setData({ busy: true });
        wx.showLoading({ title: '正在准备原文件', mask: true });
        try {
            let localPath = source.path || source.filePath || source.localPath || '';
            if (!localPath && source.url) {
                localPath = await orderApi.downloadFile(source.url, sourceName);
            }
            if (!localPath) throw new Error('原文件已失效或已被清理');
            if (isImg) {
                await new Promise((resolve, reject) => {
                    wx.saveImageToPhotosAlbum({ filePath: localPath, success: resolve, fail: reject });
                });
                wx.hideLoading();
                wx.showToast({ title: '原图已保存到相册', icon: 'success' });
            } else {
                wx.hideLoading();
                if (typeof wx.openDocument === 'function') {
                    wx.openDocument({
                        filePath: localPath,
                        showMenu: true,
                        fail() { wx.showToast({ title: '原文件已保存到本地', icon: 'success' }); },
                    });
                } else {
                    wx.showToast({ title: '原文件已保存到本地', icon: 'success' });
                }
            }
        } catch (error) {
            wx.hideLoading();
            wx.showToast({ title: (error && error.message) || '下载原文件失败', icon: 'none' });
        } finally {
            this.setData({ busy: false });
        }
    },

    // 从当前页的结果列表中查找选中文件。
    findCompletedFile(id) {
        return this.data.completedFiles.find(file => file.id === id) || null;
    },

    // 执行当前结果文件对应的操作。
    onCompletedMenuAction(event) {
        const action = event.detail.action;
        const file = this.findCompletedFile(this.data.activeCompletedFileId);
        this.onCloseCompletedMenu();
        if (!file) return;
        if (action === 'rename') return this.renameCompletedFile(file);
        if (action === 'delete') return this.deleteCompletedFile(file);
    },

    // 在微信预览器或图片预览器中打开当前文件。
    previewCompletedFile(file) {
        return previewFile(this, file);
    },

    // 预览第一个转换结果。
    onPreviewResult() {
        if (this.data.busy) return;
        return this.previewCompletedFile(this.data.completedFiles[0]);
    },

    // 将第一个转换结果保存到小程序本地文件记录。
    async onDownloadResult() {
        return this.downloadCompletedFile(this.data.completedFiles[0]);
    },

    // 下载并保存转换结果到本地文件记录。
    async downloadCompletedFile(file) {
        if (!file || this.data.busy) return;
        if (file.localFileId) {
            wx.showToast({ title: '文件已保存在本地', icon: 'none' });
            return;
        }
        this.setData({ busy: true });
        wx.showLoading({ title: '正在下载', mask: true });
        try {
            const saved = await downloadToLocalFile(file, this.data.title);
            this.setData({
                completedFiles: this.data.completedFiles.map(item => item.id === file.id
                    ? saved
                    : item),
            });
            wx.showToast({ title: '已保存到本地文件', icon: 'none' });
        } catch (error) {
            wx.showToast({ title: error.message || '文件下载失败，请稍后重试', icon: 'none' });
        } finally {
            wx.hideLoading();
            this.setData({ busy: false });
        }
    },

    // 分享第一个转换结果。
    onShareResult() {
        if (this.data.busy) return;
        return this.shareCompletedFile(this.data.completedFiles[0]);
    },

    // 清除结果或失败状态并返回当前转换工具，保留已选文件和参数。
    async onBack() {
        const isConverting = Boolean(
            this.data.conversionStep
            && !this.data.completedFiles.length
            && !this.data.conversionError
        );
        if (isConverting) {
            if (this._leavingConverting) return;
            this._leavingConverting = true;
            try {
                const accepted = await convertQueue.requestNotifyPermission();
                if (accepted) this._notifySubscribed = true;
            } catch {
                // ignore subscribe failure
            } finally {
                this._leavingConverting = false;
                wx.navigateBack({
                    fail() { wx.switchTab({ url: '/pages/home/home' }); },
                });
            }
            return;
        }
        wx.navigateBack({
            fail() { wx.switchTab({ url: '/pages/home/home' }); },
        });
    },

    onContinueConvert() {
        if (this.data.busy) return;
        this.setData({ completedFiles: [], conversionError: '' });
        if (typeof wx.pageScrollTo === 'function') wx.pageScrollTo({ scrollTop: 0, duration: 0 });
    },

    // 重命名本地原文件或云端转换文件。
    renameCompletedFile(file) {
        if (this.data.busy) return;
        const extension = file.extension ? '.' + file.extension : '';
        const stem = String(file.name || '').replace(/\.[a-z0-9]{1,12}$/i, '');
        wx.showModal({
            title: '重命名',
            editable: true,
            content: stem,
            placeholderText: '请输入文件名，无需填写扩展名',
            confirmText: '保存',
            success: async result => {
                if (!result.confirm) return;
                const name = String(result.content || '').trim();
                if (!name || /[\\/:*?"<>|\x00-\x1f\x7f]|[.]$/.test(name)) {
                    wx.showToast({ title: '请输入有效的文件名', icon: 'none' });
                    return;
                }
                if (name === stem) return;
                this.setData({ busy: true });
                try {
                    let filename = name + extension;
                    if (file.localFileId) {
                        filesStore.renameFile(file.localFileId, filename);
                    } else if (file.fileId) {
                        const renamed = await orderApi.renameFile(file.fileId, name);
                        filename = renamed.filename || filename;
                    } else {
                        throw new Error('文件信息不完整，无法重命名');
                    }
                    const update = files => files.map(item => item.id === file.id
                        ? Object.assign({}, item, { name: filename, filename })
                        : item);
                    this.setData({
                        completedFiles: update(this.data.completedFiles),
                    });
                    wx.showToast({ title: '已重命名', icon: 'none' });
                } catch (error) {
                    wx.showToast({ title: error.message || '重命名失败，请稍后重试', icon: 'none' });
                } finally {
                    this.setData({ busy: false });
                }
            },
        });
    },

    // 分享当前结果文件，云端文件先下载到本地临时目录。
    async shareCompletedFile(file) {
        if (this.data.busy) return;
        this.setData({ busy: true });
        wx.showLoading({ title: '正在准备分享', mask: true });
        let filePath = file.filePath;
        let temporary = false;
        try {
            if (!filePath && file.url) {
                filePath = await orderApi.downloadFile(file.url, file.name);
                temporary = true;
            }
            if (!filePath) throw new Error('文件路径无效，无法分享');
        } catch (error) {
            wx.hideLoading();
            this.setData({ busy: false });
            wx.showToast({ title: error.message || '文件下载失败', icon: 'none' });
            return;
        }
        wx.hideLoading();
        const extension = String(file.extension || '').toLowerCase();
        const options = {
            fail(error) {
                if (!/cancel/i.test(error && error.errMsg || '')) {
                    wx.showToast({ title: '分享失败，请稍后重试', icon: 'none' });
                }
            },
            complete: () => {
                this.setData({ busy: false });
                if (temporary) wx.getFileSystemManager().unlink({ filePath, fail() {} });
            },
        };
        wx.shareFileMessage({ filePath, fileName: file.name, ...options });
    },

    // 删除本地记录或云端文件，并同步当前页的结果列表。
    deleteCompletedFile(file) {
        if (this.data.busy) return;
        wx.showModal({
            title: '删除文件',
            content: '删除后无法恢复，是否删除？',
            confirmText: '删除',
            success: async result => {
                if (!result.confirm) return;
                this.setData({ busy: true });
                try {
                    if (file.localFileId) {
                        filesStore.deleteFile(file.localFileId);
                    } else if (file.fileId) {
                        await orderApi.deleteFiles([file.fileId]);
                    } else {
                        throw new Error('文件信息不完整，无法删除');
                    }
                    this.setData({
                        completedFiles: this.data.completedFiles.filter(item => item.id !== file.id),
                    });
                    wx.showToast({ title: '已删除', icon: 'none' });
                } catch (error) {
                    wx.showToast({ title: error.message || '删除失败，请稍后重试', icon: 'none' });
                } finally {
                    this.setData({ busy: false });
                }
            },
        });
    },

    onUnload() {
        this.unloaded = true;
        if (this.unsubscribeConversion) this.unsubscribeConversion();
        this.unsubscribeConversion = null;
    },

    async onRun() {
        if (this.data.busy) return;
        const mode = this.data.mode;
        if (mode === 'merge' && this.data.files.length < 2) {
            wx.showToast({ title: '至少选择两个 PDF', icon: 'none' });
            return;
        }
        if (mode === 'image-pdf' && !this.data.files.length) {
            wx.showToast({ title: '请至少选择一张图片', icon: 'none' });
            return;
        }
        if (!this.data.multiFile && !this.data.selectedFile) {
            wx.showToast({
                title: '请选择需要处理的 ' + this.data.sourceFormat,
                icon: 'none',
            });
            return;
        }

        let builtParams;
        try {
            builtParams = toolOptions.buildConvertParams(mode, this._tool || {
                outputFormat: this.data.outputFormat,
                duhuiOptions: this.data.duhuiOptions,
            }, this.data.optionValues);
        } catch (error) {
            wx.showToast({ title: error.message || '请检查参数设置', icon: 'none' });
            return;
        }

        const { files, selectedFile, optionValues } = this.data;
        const signedIn = auth.isSignedIn();
        this.setData({ busy: true, conversionError: '' });
        try {
            if (!signedIn) {
                const app = typeof getApp === 'function' ? getApp() : null;
                if (app && app.globalData) {
                    app.globalData.pendingPdfLoginState = {
                        mode,
                        files: Array.isArray(files) ? files.slice() : [],
                        selectedFile: selectedFile || null,
                        optionValues: Object.assign({}, optionValues),
                    };
                }
            }
            await auth.requireLogin({ type: 'page', url: '/pages/pdf/pdf?mode=' + encodeURIComponent(mode) + '&restored=1' });
            const costInfo = wallet.classifyPdfMode(mode, builtParams.duhuiOptions);
            if (costInfo.coins > 0) {
                const coinCheck = await wallet.ensureSufficientCoins(costInfo.operation);
                if (!coinCheck.ok) return;
            }
            if (this.unloaded || files !== this.data.files || selectedFile !== this.data.selectedFile
                || optionValues !== this.data.optionValues) return;

            this.setData({ conversionStep: 1 });
            if (typeof wx.pageScrollTo === 'function') wx.pageScrollTo({ scrollTop: 0, duration: 0 });
            const notifySubscribed = Boolean(this._notifySubscribed);
            const queued = convertQueue.enqueue(this.buildConversionTask(mode, builtParams, notifySubscribed));
            this.unsubscribeConversion = convertQueue.subscribe(({ event }) => {
                if (event && event.taskId === queued.task.id && event.type === 'accepted') {
                    this.setData({ conversionStep: 2 });
                }
            });
            const completed = await queued.promise;
            if (this.unloaded || completed.status !== 'done') {
                if (!this.unloaded && completed.status === 'error') {
                    this.setData({ conversionError: completed.error || '转换失败，请稍后重试' });
                }
                return;
            }
            const mappedFiles = (completed.files || []).map((file, index) =>
                mapCompletedFile(file, index));
            const convertMeta = buildResultConvertMeta(mappedFiles[0], mode);
            this.setData({
                conversionError: '',
                completedFiles: mappedFiles,
                convertSheetTitle: convertMeta.convertSheetTitle,
                convertTools: convertMeta.convertTools,
                convertSheetVisible: false,
            });
        } catch (error) {
            if (!this.unloaded && !error.redirected) {
                const message = error.message || '提交失败，请稍后重试';
                this.setData({ conversionError: message });
                wx.showToast({ title: message, icon: 'none' });
            }
        } finally {
            if (this.unsubscribeConversion) this.unsubscribeConversion();
            this.unsubscribeConversion = null;
            if (!this.unloaded) this.setData({ busy: false, conversionStep: 0 });
        }
    },

    buildConversionTask(mode, builtParams, notifySubscribed) {
        const title = this.data.title;
        const outputFormat = builtParams.outputFormat;
        const duhuiOptions = builtParams.duhuiOptions;
        const filesSnapshot = this.data.files.slice();
        const selectedSnapshot = this.data.selectedFile ? Object.assign({}, this.data.selectedFile) : null;

        let sourceName = selectedSnapshot ? selectedSnapshot.name : title;
        let runner;
        if (mode === 'merge') {
            const firstName = filesSnapshot[0].name.replace(/\.pdf$/i, '') + '-合并';
            sourceName = firstName + '.pdf';
            runner = function () {
                return pdfClient.convertMany(filesSnapshot, {
                    name: firstName,
                    title: title + ' · ' + firstName,
                    category: title,
                    outputFormat: 'pdf',
                    duhuiOptions,
                    async: true,
                    notifySubscribed,
                });
            };
        } else if (mode === 'image-pdf') {
            const firstName = filesSnapshot[0].name.replace(/\.[a-z0-9]+$/i, '') + '-转PDF';
            sourceName = filesSnapshot.length + '张图片转PDF';
            runner = function () {
                return pdfClient.convertMany(filesSnapshot, {
                    name: firstName,
                    title: title + ' · ' + filesSnapshot.length + '张图片',
                    category: title,
                    outputFormat: 'pdf',
                    duhuiOptions,
                    async: true,
                    notifySubscribed,
                });
            };
        } else if (mode === 'image-dewarp') {
            runner = function () {
                return pdfClient.dewarpDocument(selectedSnapshot, {
                    title: title + ' · ' + selectedSnapshot.name,
                    category: title,
                    outputFormat,
                    duhuiOptions,
                    async: true,
                    notifySubscribed,
                });
            };
        } else {
            runner = function () {
                return pdfClient.convert(selectedSnapshot, {
                    title: title + ' · ' + selectedSnapshot.name,
                    category: title,
                    outputFormat,
                    duhuiOptions,
                    async: true,
                    notifySubscribed,
                });
            };
        }

        return {
            mode,
            title: title + ' · ' + sourceName,
            category: title,
            sourceName,
            outputFormat,
            runner,
            onInsufficientCoins: error => {
                if (this.unloaded) return wallet.promptInsufficientCoins(error);
                this.setData({ conversionStep: 0 }, () => wallet.promptInsufficientCoins(error));
            },
            retryState: {
                mode,
                selectedFile: selectedSnapshot,
                files: filesSnapshot,
                optionValues: Object.assign({}, this.data.optionValues),
            },
        };
    },
});

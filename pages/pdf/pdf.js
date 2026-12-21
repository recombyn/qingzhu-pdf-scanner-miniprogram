const auth = require('../../utils/auth');
const convertQueue = require('../../utils/convert-queue');
const pdfInput = require('../../utils/pdf-input');
const pdfClient = require('../../utils/pdf-client');
const pdfTools = require('../../utils/pdf-tool-registry');
const toolOptions = require('../../utils/pdf-tool-options');
const wallet = require('../../utils/wallet');

const PENDING_SUBMIT_DELAY_MS = 5000;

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
        actionLabel: '合并并保存',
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
        const initialValues = Object.assign({}, schema.defaults);
        const visible = toolOptions.computeVisibleFields(schema.fields, initialValues);
        const effectiveOutput = (initialValues.outputFormat || tool.outputFormat || 'pdf');

        const baseActionLabel = actionLabels[mode] || '开始转换';
        this._baseActionLabel = baseActionLabel;
        const initialCost = wallet.classifyPdfMode(mode, initialValues);
        const formattedActionLabel = initialCost.coins > 0
            ? (baseActionLabel + '（' + initialCost.coins + ' 星币）')
            : (baseActionLabel + '（免费）');

        this.setData({
            ...pdfInput.inputSettings(tool),
            awaitingFiles,
            outputFormat: effectiveOutput,
            duhuiOptions: tool.duhuiOptions || {},
            title: tool.label,
            description: tool.description,
            icon: tool.icon,
            modeTag: modeTags[mode] || ('目标格式 ' + String(effectiveOutput).toUpperCase()),
            actionLabel: formattedActionLabel,
            optionValues: initialValues,
            primaryFields: visible.primaryFields,
            advancedFields: visible.advancedFields,
            hasPrimary: visible.hasPrimary,
            hasAdvanced: visible.hasAdvanced,
            advancedExpanded: false,
            sourceSheetVisible: options.reconvert === '1',
        });
        wx.setNavigationBarTitle({ title: tool.label });
        if (options.prefilled === '1') {
            const app = typeof getApp === 'function' ? getApp() : null;
            const pending = app && app.globalData && app.globalData.pendingPdfFile;
            if (pending && pending.path) {
                app.globalData.pendingPdfFile = null;
                const size = Number(pending.size || 0);
                const file = {
                    id: 'pdf-' + Date.now(),
                    name: pending.name || '文档.pdf',
                    path: pending.path,
                    icon: '/assets/icons/doc-pdf.svg',
                    size,
                    sizeText: size >= 1024 ? Math.max(1, Math.round(size / 1024)) + ' KB' : Math.max(1, size) + ' B',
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
        const baseLabel = this._baseActionLabel || '开始转换';
        patch.actionLabel = costInfo.coins > 0
            ? (baseLabel + '（' + costInfo.coins + ' 星币）')
            : (baseLabel + '（免费）');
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
        this.setData({
            files: this.data.files.filter(function (file) { return file.id !== id; }),
        });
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

    onClearSelectedFile() {
        this.setData({ selectedFile: null });
    },

    startConversionLoading() {
        this.setData({ busy: true });
        if (!this.nativeLoadingVisible && typeof wx.showLoading === 'function') {
            this.nativeLoadingVisible = true;
            wx.showLoading({ title: '加载中', mask: false });
        }
        this.clearConversionSubmitTimer();
        this.pendingSubmitTimer = setTimeout(() => {
            this.pendingSubmitTimer = null;
            this.submitPendingCloudConversion();
        }, PENDING_SUBMIT_DELAY_MS);
    },

    clearConversionSubmitTimer() {
        if (!this.pendingSubmitTimer) return;
        clearTimeout(this.pendingSubmitTimer);
        this.pendingSubmitTimer = null;
    },

    hideConversionLoading() {
        if (this.nativeLoadingVisible && typeof wx.hideLoading === 'function') {
            this.nativeLoadingVisible = false;
            wx.hideLoading();
        }
    },

    submitPendingCloudConversion() {
        this.clearConversionSubmitTimer();
        const task = this.pendingCloudTask;
        if (!task || this.cloudConversionSubmitted) return false;
        this.cloudConversionSubmitted = true;
        this.pendingCloudTask = null;
        this.hideConversionLoading();
        if (!this.unloaded) {
            this.setData({ busy: false, files: [], selectedFile: null });
        }
        convertQueue.enqueue(task);
        return true;
    },

    onHide() {
        this.submitPendingCloudConversion();
    },

    onUnload() {
        this.unloaded = true;
        this.submitPendingCloudConversion();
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

        try {
            await auth.requireLogin({ type: 'page', url: '/pages/pdf/pdf?mode=' + mode });
        } catch (error) {
            return;
        }

        const costInfo = wallet.classifyPdfMode(mode, builtParams.duhuiOptions);
        if (costInfo.coins > 0) {
            const coinCheck = await wallet.ensureSufficientCoins(costInfo.operation);
            if (!coinCheck.ok) return;
        }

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
                    notifySubscribed: false,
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
                    notifySubscribed: false,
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
                    notifySubscribed: false,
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
                    notifySubscribed: false,
                });
            };
        }

        this.pendingCloudTask = {
            mode,
            title: title + ' · ' + sourceName,
            category: title,
            sourceName,
            outputFormat,
            runner,
        };
        this.cloudConversionSubmitted = false;
        this.startConversionLoading();
    },
});

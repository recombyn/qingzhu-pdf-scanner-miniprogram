const auth = require('../../utils/auth');
const convertQueue = require('../../utils/convert-queue');
const fileFilter = require('../../utils/file-filter');
const pdfClient = require('../../utils/pdf-client');
const pdfTools = require('../../utils/pdf-tool-registry');
const toolOptions = require('../../utils/pdf-tool-options');
const wallet = require('../../utils/wallet');

Page({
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
        const multiFile = mode === 'merge' || mode === 'image-pdf';
        const acceptsImage = (tool.extensions || []).some(function (ext) {
            return ['jpg', 'jpeg', 'png', 'webp'].includes(String(ext).toLowerCase());
        });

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
            mode,
            multiFile,
            outputFormat: effectiveOutput,
            duhuiOptions: tool.duhuiOptions || {},
            title: tool.label,
            description: tool.description,
            icon: tool.icon,
            fileExtensions: tool.extensions || ['pdf'],
            sourceFormat: formatExtensions(tool.extensions || ['pdf']),
            modeTag: modeTags[mode] || ('目标格式 ' + String(effectiveOutput).toUpperCase()),
            actionLabel: formattedActionLabel,
            sourceSheetMode: (mode === 'image-pdf' || mode === 'image-dewarp') ? 'image' : (acceptsImage ? 'ocr' : 'file'),
            optionValues: initialValues,
            primaryFields: visible.primaryFields,
            advancedFields: visible.advancedFields,
            hasPrimary: visible.hasPrimary,
            hasAdvanced: visible.hasAdvanced,
            advancedExpanded: false,
        });
        wx.setNavigationBarTitle({ title: tool.label });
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

    onSourceSelect(event) {
        const source = event.detail && event.detail.source;
        this.setData({ sourceSheetVisible: false });
        if (source === 'wechat-file') {
            this.onChooseMessageFiles('file');
            return;
        }
        if (source === 'wechat-image') {
            this.onChooseMessageFiles('image');
            return;
        }
        if (source === 'camera' || source === 'album') {
            this.onChooseLocalImage(source);
        }
    },

    onSelectLocalFile(event) {
        const picked = event.detail && event.detail.file;
        this.setData({ sourceSheetVisible: false });
        if (!picked || !picked.path) return;
        this.applyPickedFiles([picked]);
    },

    applyPickedFiles(rawFiles) {
        const checked = fileFilter.filterPickedFiles(rawFiles, this.data.fileExtensions);
        if (!checked.valid.length) {
            if (checked.rejectedSize.length && !checked.rejectedType.length) {
                wx.showToast({ title: '单个文件不能超过 25MB', icon: 'none' });
                return;
            }
            wx.showToast({
                title: '仅支持 ' + checked.allowedLabel + ' 格式文件',
                icon: 'none',
            });
            return;
        }
        if (checked.rejectedType.length || checked.rejectedSize.length) {
            const skipped = checked.rejectedType.length + checked.rejectedSize.length;
            wx.showToast({
                title: '已过滤 ' + skipped + ' 个不符合格式或超限文件',
                icon: 'none',
            });
        }
        const files = checked.valid.map(function (file, index) {
            const name = file.name || ('文档' + (index + 1));
            return {
                id: 'pdf-' + Date.now() + '-' + index,
                name,
                path: file.path,
                icon: fileFilter.getFileIcon(name),
                size: Number(file.size || 0),
                sizeText: formatSize(file.size),
            };
        });
        if (!this.data.multiFile) {
            this.setData({ selectedFile: files[0] });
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
        this.setData({ files: merged.slice(0, limit) });
    },

    onChooseLocalImage(sourceType) {
        const page = this;
        const isMulti = this.data.mode === 'image-pdf';
        const remaining = isMulti ? Math.max(1, 50 - this.data.files.length) : 1;
        wx.chooseMedia({
            count: isMulti ? Math.min(9, remaining) : 1,
            mediaType: ['image'],
            sourceType: [sourceType],
            sizeType: ['original'],
            success(result) {
                const picked = (result.tempFiles || []).filter(function (file) {
                    return file && file.tempFilePath;
                }).map(function (file, index) {
                    const extMatch = file.tempFilePath.match(/\.([a-z0-9]+)$/i);
                    const ext = (extMatch && extMatch[1].toLowerCase()) || 'jpg';
                    const seq = page.data.files.length + index + 1;
                    return {
                        name: (sourceType === 'camera' ? '拍照图片-' : '图片-') + seq + '.' + ext,
                        path: file.tempFilePath,
                        size: Number(file.size || 0),
                    };
                });
                if (!picked.length) return;
                page.applyPickedFiles(picked);
            },
            fail(error) {
                if (error && /cancel/i.test(error.errMsg || '')) return;
                wx.showToast({ title: '无法读取图片', icon: 'none' });
            },
        });
    },

    onChooseMessageFiles(pickerType) {
        const page = this;
        const type = pickerType || 'file';
        const extensions = fileFilter.normalizeExtensions(this.data.fileExtensions);
        const options = {
            count: this.data.multiFile ? 9 : 1,
            type,
            success(result) {
                const list = (result.tempFiles || []).map(function (file, index) {
                    if (file.name) return file;
                    const extMatch = String(file.path || '').match(/\.([a-z0-9]+)$/i);
                    const ext = (extMatch && extMatch[1].toLowerCase()) || 'jpg';
                    return Object.assign({}, file, {
                        name: '微信图片-' + (page.data.files.length + index + 1) + '.' + ext,
                    });
                });
                page.applyPickedFiles(list);
            },
            fail(error) {
                if (error && /cancel/i.test(error.errMsg || '')) return;
                wx.showToast({ title: '无法读取 ' + page.data.sourceFormat + ' 文件', icon: 'none' });
            },
        };
        if (type === 'file') {
            options.extension = extensions;
        }
        wx.chooseMessageFile(options);
    },

    onChooseFiles() {
        this.onOpenSourceSheet();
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

        const notifySubscribed = await convertQueue.requestNotifyPermission();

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
                    sourceFormat: 'pdf',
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
                    sourceFormat: 'img',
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

        convertQueue.enqueue({
            mode,
            title: title + ' · ' + sourceName,
            category: title,
            sourceName,
            outputFormat,
            runner,
        });

        this.setData({
            busy: false,
            files: [],
            selectedFile: null,
        });
        wx.showToast({
            title: notifySubscribed ? '已提交云端转换，完成后微信通知您' : '已提交云端转换，稍后在“文件”查看',
            icon: 'none',
            duration: 2400,
        });
    },
});

function formatExtensions(extensions) {
    const formats = extensions.map(function (item) { return String(item).toLowerCase(); });
    const imageFormats = ['jpg', 'jpeg', 'png', 'webp'];
    if (formats.length === 1 && formats[0] === 'pdf') return 'PDF';
    if (formats.length === imageFormats.length && formats.every(function (item) {
        return imageFormats.includes(item);
    })) return '图片';
    if (formats.includes('doc') || formats.includes('xls') || formats.includes('ppt')) return 'Office 文档';
    if (formats.includes('wps') || formats.includes('et') || formats.includes('dps')) return 'WPS 文档';
    if (formats.includes('pdf') && formats.some(function (item) { return imageFormats.includes(item); })) {
        return '图片 / PDF';
    }
    return formats.map(function (item) { return item.toUpperCase(); }).join(' / ');
}

function formatSize(bytes) {
    const value = Number(bytes || 0);
    if (value >= 1024 * 1024) return (value / 1024 / 1024).toFixed(1) + ' MB';
    if (value >= 1024) return Math.round(value / 1024) + ' KB';
    return Math.max(0, value) + ' B';
}

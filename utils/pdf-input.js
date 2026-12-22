const fileFilter = require('./file-filter');

function inputSettings(tool) {
    const mode = tool.key;
    const fileExtensions = tool.extensions || ['pdf'];
    const imageOnly = ['scan', 'image-pdf', 'image-dewarp'].includes(mode);
    const acceptsImage = fileExtensions.some(ext => fileFilter.IMAGE_EXTENSIONS.includes(ext));
    return {
        mode,
        multiFile: mode === 'merge' || mode === 'image-pdf',
        fileExtensions,
        sourceFormat: formatExtensions(fileExtensions),
        sourceSheetMode: imageOnly ? 'image' : (acceptsImage ? 'ocr' : 'file'),
    };
}

const picker = {
    onSourceSelect(event) {
        if (!this.data.sourceSheetVisible) return;
        const source = event.detail && event.detail.source;
        this.onCloseSourceSheet();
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
        if (!this.data.sourceSheetVisible) return;
        const picked = event.detail && event.detail.file;
        this.onCloseSourceSheet();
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
                ...(file.existingFile ? {
                    existingFile: true, fileId: file.fileId, localFileId: file.localFileId,
                    isLocal: file.isLocal, url: file.url,
                } : {}),
                id: 'pdf-' + Date.now() + '-' + index,
                name,
                path: file.path,
                icon: fileFilter.getFileIcon(name),
                size: Number(file.size || 0),
                sizeText: formatSize(file.size),
            };
        });
        this.acceptFiles(files);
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
};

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

module.exports = { inputSettings, picker };

const pdfTools = require('../../utils/pdf-tool-registry');
const fileFilter = require('../../utils/file-filter');

Page({
    data: {
        featuredTools: pdfTools.featuredTools,
        noticeVisible: true,
        imageSheetVisible: false,
        usageTips: [
            '选择上方功能即可开始扫描或处理PDF文件',
            '支持文档扫描裁边、格式转换、合并、拆分、压缩等操作',
            '处理完成后可预览、保存或分享文件',
        ],
    },

    onLoad() {
        this.setData({ noticeVisible: !getApp().globalData.noticeDismissed });
    },

    onCloseNotice() {
        this.setData({ noticeVisible: false });
        getApp().globalData.noticeDismissed = true;
    },

    onViewAllTools() {
        wx.switchTab({ url: '/pages/tools/tools' });
    },

    onScan() {
        getApp().globalData.pendingPages = [];
        wx.navigateTo({ url: '/pages/capture/capture' });
    },

    onToolTap(event) {
        const action = event.currentTarget.dataset.action;
        if (action === 'scan') return this.onScan();
        if (action === 'image-pdf') return this.onChooseImages();
        if (action === 'files') return wx.switchTab({ url: '/pages/files/files' });
        wx.navigateTo({ url: '/pages/pdf/pdf?mode=' + action });
    },

    onChooseImages() {
        this.setData({ imageSheetVisible: true });
    },

    onCloseImageSheet() {
        this.setData({ imageSheetVisible: false });
    },

    onImageSourceSelect(event) {
        const source = event.detail && event.detail.source;
        this.setData({ imageSheetVisible: false });
        if (source === 'wechat-image') {
            wx.chooseMessageFile({
                count: 9,
                type: 'image',
                success(result) {
                    const checked = fileFilter.filterPickedFiles(result.tempFiles || [], fileFilter.IMAGE_EXTENSIONS);
                    if (!checked.valid.length) {
                        wx.showToast({ title: '仅支持 JPG / PNG / WEBP 图片', icon: 'none' });
                        return;
                    }
                    const pages = checked.valid.map(function (file) { return file.path; });
                    getApp().globalData.pendingPages = pages;
                    getApp().globalData.scanSource = 'wechat';
                    wx.navigateTo({ url: '/pages/editor/editor' });
                },
                fail(error) {
                    if (error && /cancel/i.test(error.errMsg || '')) return;
                    wx.showToast({ title: '无法读取微信图片', icon: 'none' });
                },
            });
            return;
        }
        const sourceType = source === 'camera' ? ['camera'] : ['album'];
        wx.chooseMedia({
            count: 9,
            mediaType: ['image'],
            sourceType,
            sizeType: ['original'],
            success(result) {
                const pages = (result.tempFiles || []).map(function (file) {
                    return file.tempFilePath;
                }).filter(Boolean);
                if (!pages.length) return;
                getApp().globalData.pendingPages = pages;
                getApp().globalData.scanSource = source;
                wx.navigateTo({ url: '/pages/editor/editor' });
            },
            fail(error) {
                if (error && /cancel/i.test(error.errMsg || '')) return;
                wx.showToast({ title: '无法读取图片', icon: 'none' });
            },
        });
    },

    onShareAppMessage() {
        return {
            title: '青竹扫描与PDF工具 · 文档扫描与格式转换',
            path: '/pages/home/home',
        };
    },
});

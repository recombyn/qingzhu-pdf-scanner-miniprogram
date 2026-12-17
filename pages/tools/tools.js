const pdfTools = require('../../utils/pdf-tool-registry');
const fileFilter = require('../../utils/file-filter');

Page({
    data: {
        toolGroups: pdfTools.categories,
        imageSheetVisible: false,
    },

    onToolTap(event) {
        const action = event.currentTarget.dataset.action;
        if (action === 'scan') {
            getApp().globalData.pendingPages = [];
            wx.navigateTo({ url: '/pages/capture/capture' });
            return;
        }
        if (action === 'image-pdf') {
            this.setData({ imageSheetVisible: true });
            return;
        }
        wx.navigateTo({ url: '/pages/pdf/pdf?mode=' + action });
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
            title: '青竹扫描与PDF工具箱 · 全能格式转换与文档扫描',
            path: '/pages/tools/tools',
        };
    },
});

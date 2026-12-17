const config = require('../../utils/config');
const fileFilter = require('../../utils/file-filter');

Page({
    data: {
        pages: [],
        flashMode: 'off',
        cameraError: '',
        capturing: false,
        maxPages: config.MAX_SCAN_PAGES,
    },

    onReady() {
        this.cameraContext = wx.createCameraContext();
    },

    onTakePhoto() {
        if (this.data.capturing) return;
        if (this.data.pages.length >= this.data.maxPages) {
            wx.showToast({ title: '最多添加 ' + this.data.maxPages + ' 页', icon: 'none' });
            return;
        }
        if (!this.cameraContext) this.cameraContext = wx.createCameraContext();
        this.setData({ capturing: true });
        this.cameraContext.takePhoto({
            quality: 'high',
            success: (result) => {
                this.addPaths([result.tempImagePath]);
            },
            fail: () => {
                wx.showToast({ title: '拍摄失败，请重试', icon: 'none' });
            },
            complete: () => this.setData({ capturing: false }),
        });
    },

    onChooseImages() {
        const remaining = this.data.maxPages - this.data.pages.length;
        if (remaining <= 0) return;
        wx.chooseMedia({
            count: Math.min(9, remaining),
            mediaType: ['image'],
            sourceType: ['album'],
            sizeType: ['original'],
            success: (result) => {
                const checked = fileFilter.filterPickedFiles(result.tempFiles || [], fileFilter.IMAGE_EXTENSIONS);
                if (!checked.valid.length) {
                    wx.showToast({ title: '仅支持 JPG / PNG / WEBP 图片', icon: 'none' });
                    return;
                }
                this.addPaths(checked.valid.map(function (file) {
                    return file.tempFilePath;
                }));
            },
            fail(error) {
                if (error && /cancel/i.test(error.errMsg || '')) return;
                wx.showToast({ title: '无法读取图片', icon: 'none' });
            },
        });
    },

    addPaths(paths) {
        const additions = (paths || []).filter(Boolean).map(function (path, index) {
            return {
                id: 'page-' + Date.now() + '-' + index + '-' + Math.random().toString(36).slice(2, 5),
                path,
            };
        });
        if (!additions.length) return;
        const pages = this.data.pages.concat(additions).slice(0, this.data.maxPages);
        this.setData({ pages });
    },

    onRemovePage(event) {
        const id = event.currentTarget.dataset.id;
        this.setData({
            pages: this.data.pages.filter(function (page) { return page.id !== id; }),
        });
    },

    onToggleFlash() {
        const order = ['off', 'auto', 'on'];
        const index = order.indexOf(this.data.flashMode);
        this.setData({ flashMode: order[(index + 1) % order.length] });
    },

    onCameraError() {
        this.setData({ cameraError: '相机暂不可用，可从相册选择图片继续。' });
    },

    onFinish() {
        if (!this.data.pages.length) {
            wx.showToast({ title: '请先拍摄或选择图片', icon: 'none' });
            return;
        }
        getApp().globalData.pendingPages = this.data.pages.map(function (page) {
            return page.path;
        });
        getApp().globalData.scanSource = 'camera';
        wx.navigateTo({ url: '/pages/editor/editor' });
    },
});

const fileFilter = require('../../utils/files/file-filter');
const { MAX_SCAN_PAGES } = require('../../utils/core/config');

Page({
    data: {
        flashMode: 'off',
        cameraError: '',
        capturing: false,
        captureMode: 'single',
        capturedPhotos: [],
    },

    onReady() {
        this.cameraContext = wx.createCameraContext();
    },

    onSwitchMode(event) {
        const mode = event && event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.mode;
        if (this.data.capturing || !mode || mode === this.data.captureMode) return;
        this.setData({ captureMode: mode });
    },

    onTakePhoto() {
        if (this.data.capturing || this.data.cameraError || !this.cameraContext) return;
        if (this.data.captureMode === 'batch' && this.data.capturedPhotos.length >= MAX_SCAN_PAGES) {
            wx.showToast({ title: '最多添加 ' + MAX_SCAN_PAGES + ' 张图片', icon: 'none' });
            return;
        }
        this.setData({ capturing: true });
        this.cameraContext.takePhoto({
            quality: 'high',
            success: (result) => {
                if (this.data.captureMode === 'batch') {
                    const next = this.data.capturedPhotos.concat([result.tempImagePath]);
                    this.setData({ capturing: false, capturedPhotos: next });
                    wx.showToast({ title: '已拍第 ' + next.length + ' 张', icon: 'none', duration: 900 });
                    return;
                }
                this.openEditor([result.tempImagePath], 'camera');
            },
            fail: () => {
                this.setData({ capturing: false });
                wx.showToast({ title: '拍摄失败，请重试', icon: 'none' });
            },
        });
    },

    onChooseImages() {
        if (this.data.capturing) return;
        const captured = this.data.captureMode === 'batch' ? this.data.capturedPhotos : [];
        const count = Math.min(20, MAX_SCAN_PAGES - captured.length);
        if (count <= 0) {
            wx.showToast({ title: '最多添加 ' + MAX_SCAN_PAGES + ' 张图片', icon: 'none' });
            return;
        }
        this.setData({ capturing: true });
        wx.chooseMedia({
            count,
            mediaType: ['image'],
            sourceType: ['album'],
            sizeType: ['original'],
            success: (result) => {
                const checked = fileFilter.filterPickedFiles(result.tempFiles, fileFilter.IMAGE_EXTENSIONS);
                if (!checked.valid.length) {
                    this.setData({ capturing: false });
                    wx.showToast({ title: '请选择有效图片', icon: 'none' });
                    return;
                }
                const paths = checked.valid.map(function (item) { return item.tempFilePath; });
                this.openEditor(captured.concat(paths), 'album');
            },
            fail: (error) => {
                this.setData({ capturing: false });
                if (error && /cancel/i.test(error.errMsg || '')) return;
                wx.showToast({ title: '无法读取图片', icon: 'none' });
            },
        });
    },

    onFinishBatch() {
        if (this.data.capturing || !this.data.capturedPhotos.length) return;
        this.openEditor(this.data.capturedPhotos.slice(), 'camera');
    },

    openEditor(pathsOrPath, source) {
        const list = Array.isArray(pathsOrPath) ? pathsOrPath : [pathsOrPath];
        getApp().globalData.pendingPages = list;
        getApp().globalData.scanSource = source;
        wx.redirectTo({
            url: '/pages/editor/editor?mode=scan',
            fail: () => {
                this.setData({ capturing: false });
                wx.showToast({ title: '无法打开编辑页，请重试', icon: 'none' });
            },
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
});

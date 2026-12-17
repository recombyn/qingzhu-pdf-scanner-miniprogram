const fileFilter = require('../../utils/file-filter');

Page({
    data: {
        flashMode: 'off',
        cameraError: '',
        capturing: false,
    },

    onReady() {
        this.cameraContext = wx.createCameraContext();
    },

    onTakePhoto() {
        if (this.data.capturing || this.data.cameraError || !this.cameraContext) return;
        this.setData({ capturing: true });
        this.cameraContext.takePhoto({
            quality: 'high',
            success: result => this.openEditor(result.tempImagePath, 'camera'),
            fail: () => {
                this.setData({ capturing: false });
                wx.showToast({ title: '拍摄失败，请重试', icon: 'none' });
            },
        });
    },

    onChooseImages() {
        if (this.data.capturing) return;
        this.setData({ capturing: true });
        wx.chooseMedia({
            count: 1,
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
                this.openEditor(checked.valid[0].tempFilePath, 'album');
            },
            fail: (error) => {
                this.setData({ capturing: false });
                if (error && /cancel/i.test(error.errMsg || '')) return;
                wx.showToast({ title: '无法读取图片', icon: 'none' });
            },
        });
    },

    openEditor(path, source) {
        getApp().globalData.pendingPages = [path];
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

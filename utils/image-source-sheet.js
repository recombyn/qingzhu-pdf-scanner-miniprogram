const fileFilter = require('./file-filter');

module.exports = {
    onChooseImages(action) {
        if (this.openingImageSheet || this.data.imageSheetVisible) return;
        this.imageAction = action;
        this.openingImageSheet = true;
        wx.hideTabBar({
            animation: false,
            success: () => {
                if (!this.openingImageSheet) {
                    wx.showTabBar({ animation: false });
                    return;
                }
                this.openingImageSheet = false;
                this.setData({ imageSheetVisible: true });
            },
            fail: () => {
                if (!this.openingImageSheet) return;
                this.openingImageSheet = false;
                wx.showToast({ title: '无法打开图片选择面板，请重试', icon: 'none' });
            },
        });
    },

    onCloseImageSheet() {
        this.openingImageSheet = false;
        if (!this.data.imageSheetVisible) return;
        this.setData({ imageSheetVisible: false });
        wx.showTabBar({ animation: false });
    },

    onHide() {
        this.onCloseImageSheet();
    },

    onImageSourceSelect(event) {
        if (!this.data.imageSheetVisible) return;
        const source = event.detail && event.detail.source;
        const single = this.imageAction === 'scan';
        const count = single ? 1 : 9;
        this.onCloseImageSheet();
        if (single && source === 'camera') {
            wx.navigateTo({ url: '/pages/capture/capture' });
            return;
        }
        function editImages(paths) {
            const pages = paths.filter(Boolean).slice(0, count);
            if (!pages.length) return;
            const data = getApp().globalData;
            data.pendingPages = pages;
            data.scanSource = source === 'wechat-image' ? 'wechat' : source;
            wx.navigateTo({ url: single ? '/pages/editor/editor?mode=scan' : '/pages/editor/editor' });
        }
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
                    editImages(checked.valid.map(file => file.path));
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
            count,
            mediaType: ['image'],
            sourceType,
            sizeType: ['original'],
            success(result) {
                editImages((result.tempFiles || []).map(file => file.tempFilePath));
            },
            fail(error) {
                if (error && /cancel/i.test(error.errMsg || '')) return;
                wx.showToast({ title: '无法读取图片', icon: 'none' });
            },
        });
    },
};

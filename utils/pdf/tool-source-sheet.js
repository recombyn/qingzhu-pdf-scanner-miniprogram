const fileFilter = require('../files/file-filter');
const pdfTools = require('./pdf-tool-registry');
const pdfInput = require('./pdf-input');
const recentTools = require('../core/recent-tools');

module.exports = {
    ...pdfInput.picker,

    onToolTap(event) {
        const action = event.currentTarget.dataset.action;
        if (action === 'files') return wx.switchTab({ url: '/pages/files/files' });
        const tool = pdfTools.getTool(action);
        if (!tool || this.openingSourceSheet || this.data.sourceSheetVisible) return;
        this.openingSourceSheet = true;
        wx.hideTabBar({
            animation: false,
            success: () => {
                if (!this.openingSourceSheet) {
                    wx.showTabBar({ animation: false });
                    return;
                }
                this.openingSourceSheet = false;
                const keys = recentTools.record(action);
                if (this.updateRecentTools) this.updateRecentTools(keys);
                this.setData({ ...pdfInput.inputSettings(tool), sourceSheetVisible: true });
            },
            fail: () => {
                if (!this.openingSourceSheet) return;
                this.openingSourceSheet = false;
                wx.showToast({ title: '无法打开选择面板，请重试', icon: 'none' });
            },
        });
    },

    onCloseSourceSheet() {
        this.openingSourceSheet = false;
        if (!this.data.sourceSheetVisible) return;
        this.setData({ sourceSheetVisible: false });
        wx.showTabBar({ animation: false });
    },

    onHide() {
        this.onCloseSourceSheet();
    },

    acceptFiles(files) {
        wx.navigateTo({
            url: '/pages/pdf/pdf?mode=' + this.data.mode + '&picked=1',
            success: ({ eventChannel }) => eventChannel.emit('pickedFiles', files),
            fail: () => wx.showToast({ title: '无法打开工具，请重试', icon: 'none' }),
        });
    },

    onSourceSelect(event) {
        if (!this.data.sourceSheetVisible) return;
        if (this.data.mode !== 'scan') return pdfInput.picker.onSourceSelect.call(this, event);
        const source = event.detail && event.detail.source;
        this.onCloseSourceSheet();
        const count = 20;
        if (source === 'camera') {
            wx.navigateTo({ url: '/pages/capture/capture' });
            return;
        }
        function editImages(paths) {
            const pages = paths.filter(Boolean).slice(0, count);
            if (!pages.length) return;
            const data = getApp().globalData;
            data.pendingPages = pages;
            data.scanSource = source === 'wechat-image' ? 'wechat' : source;
            wx.navigateTo({ url: '/pages/editor/editor?mode=scan' });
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

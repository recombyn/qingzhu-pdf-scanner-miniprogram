const pdfTools = require('../../utils/pdf-tool-registry');
const imageSourceSheet = require('../../utils/image-source-sheet');

Page({
    ...imageSourceSheet,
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

    onToolTap(event) {
        const action = event.currentTarget.dataset.action;
        if (action === 'scan' || action === 'image-pdf') return this.onChooseImages(action);
        if (action === 'files') return wx.switchTab({ url: '/pages/files/files' });
        wx.navigateTo({ url: '/pages/pdf/pdf?mode=' + action });
    },

    onShareAppMessage() {
        return {
            title: '青竹PDF转换助手 · 文档扫描与格式转换',
            path: '/pages/home/home',
        };
    },
});

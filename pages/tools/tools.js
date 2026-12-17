const pdfTools = require('../../utils/pdf-tool-registry');
const imageSourceSheet = require('../../utils/image-source-sheet');

Page({
    ...imageSourceSheet,
    data: {
        toolGroups: pdfTools.categories,
        imageSheetVisible: false,
    },

    onToolTap(event) {
        const action = event.currentTarget.dataset.action;
        if (action === 'scan' || action === 'image-pdf') return this.onChooseImages(action);
        wx.navigateTo({ url: '/pages/pdf/pdf?mode=' + action });
    },

    onShareAppMessage() {
        return {
            title: '青竹PDF转换助手 · 全能格式转换与文档扫描',
            path: '/pages/tools/tools',
        };
    },
});

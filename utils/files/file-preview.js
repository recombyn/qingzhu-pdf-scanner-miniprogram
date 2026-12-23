const fileFilter = require('./file-filter');
const orderApi = require('../wallet/order-api');

async function previewFile(page, file, busyKey = 'busy') {
    if (!file || page.data[busyKey]) return;
    const name = file.name || file.filename;
    let filePath = file.filePath || file.localPath || file.path || '';
    const extension = String(file.extension || fileFilter.getExtension(name, filePath || file.url)).toLowerCase();
    const image = fileFilter.IMAGE_EXTENSIONS.includes(extension);
    if (!image && !['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx'].includes(extension)) {
        wx.showToast({ title: '该文件格式暂不支持预览', icon: 'none' });
        return;
    }
    if (!filePath && !file.url) {
        wx.showToast({ title: '文件地址无效，无法预览', icon: 'none' });
        return;
    }

    page.setData({ [busyKey]: true });
    const complete = () => page.setData({ [busyKey]: false });
    const fail = error => {
        if (!/cancel/i.test(error && error.errMsg || '')) {
            wx.showToast({ title: '文件打开失败', icon: 'none' });
        }
    };
    if (image) {
        const current = filePath || file.url;
        wx.previewImage({ current, urls: [current], fail, complete });
        return;
    }
    if (!filePath) {
        wx.showLoading({ title: '正在打开', mask: true });
        try {
            filePath = await orderApi.downloadFile(file.url, name);
        } catch (error) {
            wx.hideLoading();
            complete();
            wx.showToast({ title: error.message || '文件下载失败', icon: 'none' });
            return;
        }
        wx.hideLoading();
    }
    wx.openDocument({ filePath, fileType: extension, showMenu: true, fail, complete });
}

module.exports = previewFile;

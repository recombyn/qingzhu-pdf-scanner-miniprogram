const filesStore = require('./files');
const orderApi = require('../wallet/order-api');

// 下载云端文件并将本地路径登记到当前账号的文件记录。
async function downloadToLocalFile(file, category) {
    if (!file) throw new Error('文件信息无效');
    const name = String(file.name || file.filename || '文档');
    const records = filesStore.readFiles();
    const existing = records.find(item => item.id === file.localFileId || item.id === file.fileId);
    let filePath = file.filePath || file.localPath || file.path || (existing && existing.filePath) || '';
    if (!filePath && file.url) filePath = await orderApi.downloadFile(file.url, name);
    if (!filePath) throw new Error('文件地址无效，无法下载');
    const record = existing || records.find(item => item.filePath === filePath) || await filesStore.addFile({
        name,
        type: file.extension || file.type || 'pdf',
        category: file.category || category || '',
        filePath,
    });
    return Object.assign({}, file, { name, filePath, localFileId: record.id });
}

module.exports = downloadToLocalFile;

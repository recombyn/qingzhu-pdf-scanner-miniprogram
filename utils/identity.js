const STORAGE_KEY = 'qingzhu_pdf_identity_v1';

let cachedIdentity = null;

function randomChunk(length) {
    let value = '';
    while (value.length < length) {
        value += Math.random().toString(36).slice(2).toUpperCase();
    }
    return value.slice(0, length);
}

function createId() {
    return 'PDF-' + Date.now().toString(36).toUpperCase() + '-' + randomChunk(6);
}

function readStoredIdentity() {
    try {
        if (typeof wx === 'undefined' || typeof wx.getStorageSync !== 'function') return null;
        const value = wx.getStorageSync(STORAGE_KEY);
        return value && typeof value.id === 'string' && value.id.length >= 8 ? value : null;
    } catch (error) {
        return null;
    }
}

function persistIdentity(identity) {
    try {
        if (typeof wx !== 'undefined' && typeof wx.setStorageSync === 'function') {
            wx.setStorageSync(STORAGE_KEY, identity);
        }
    } catch (error) {
        // 本地存储不可用时仍保留当前会话中的标识。
    }
}

function getUserId() {
    if (cachedIdentity) return cachedIdentity.id;
    const stored = readStoredIdentity();
    if (stored) {
        cachedIdentity = stored;
        return stored.id;
    }
    cachedIdentity = {
        id: createId(),
        createdAt: new Date().toISOString(),
    };
    persistIdentity(cachedIdentity);
    return cachedIdentity.id;
}

module.exports = {
    getUserId,
    createId,
};

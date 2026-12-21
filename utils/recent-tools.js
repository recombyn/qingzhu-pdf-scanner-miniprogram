const KEY = 'qingzhu_pdf_recent_tools';

function read() {
    try {
        const keys = wx.getStorageSync(KEY);
        return Array.isArray(keys) ? keys.slice(0, 4) : [];
    } catch (error) {
        return [];
    }
}

function record(key) {
    const keys = [key, ...read().filter(value => value !== key)].slice(0, 4);
    try { wx.setStorageSync(KEY, keys); } catch (error) {
        // Storage can be unavailable when the device is full.
    }
    return keys;
}

module.exports = { read, record };

const STORAGE_KEY = 'qingzhu_pdf_preferences_v1';

function readPreferences() {
    try {
        const value = wx.getStorageSync(STORAGE_KEY);
        return value && typeof value === 'object' ? value : {};
    } catch (error) {
        return {};
    }
}

function isAddToAlbumEnabled() {
    const preferences = readPreferences();
    return typeof preferences.addToAlbum === 'boolean'
        ? preferences.addToAlbum
        : true;
}

function setAddToAlbumEnabled(enabled) {
    try {
        wx.setStorageSync(STORAGE_KEY, Object.assign({}, readPreferences(), {
            addToAlbum: !!enabled,
        }));
        return {};
    } catch (error) {
        return {
            error: {
                message: '设置保存失败，请重试',
            },
        };
    }
}

module.exports = {
    isAddToAlbumEnabled,
    setAddToAlbumEnabled,
};

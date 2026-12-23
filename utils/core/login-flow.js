function appInstance() {
    return typeof getApp === 'function' ? getApp() : null;
}

function redirectToLogin(target) {
    const app = appInstance();
    if (app && app.globalData) {
        app.globalData.loginSheetRequested = true;
        app.globalData.loginReturnTarget = target || null;
    }
    wx.switchTab({ url: '/pages/mine/mine' });
}

function shouldOpenLoginSheet() {
    const app = appInstance();
    return !!(app && app.globalData && app.globalData.loginSheetRequested);
}

function clearLoginRequest() {
    const app = appInstance();
    if (!app || !app.globalData) return null;
    const target = app.globalData.loginReturnTarget || null;
    app.globalData.loginSheetRequested = false;
    app.globalData.loginReturnTarget = null;
    return target;
}

function completeLogin() {
    const target = clearLoginRequest();
    if (!target || !target.url) return;
    if (target.type === 'tab') {
        wx.switchTab({ url: target.url });
        return;
    }
    wx.navigateTo({ url: target.url });
}

module.exports = {
    redirectToLogin,
    shouldOpenLoginSheet,
    clearLoginRequest,
    completeLogin,
};

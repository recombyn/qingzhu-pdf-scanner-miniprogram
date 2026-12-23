const { WECHAT_APPID } = require('./config');

const MINI_APPS = {
    'id-photo': { appId: 'wx93579c884f88b5e4', name: '青竹证件照生成器' },
    pdf: { appId: WECHAT_APPID, name: '青竹PDF转换助手' },
};

function openMiniApp(key, path, success) {
    const target = MINI_APPS[key];
    if (!target || !target.appId) return;
    if (target.appId === WECHAT_APPID) {
        wx.showToast({ title: '当前已在' + target.name + '中', icon: 'none' });
        return;
    }
    wx.navigateToMiniProgram({
        appId: target.appId,
        path: path || 'pages/home/home',
        envVersion: 'release',
        success,
        fail(error) {
            if (error && /cancel/i.test(error.errMsg || '')) return;
            wx.showToast({ title: '暂无法打开' + target.name, icon: 'none' });
        },
    });
}

module.exports = { openMiniApp };

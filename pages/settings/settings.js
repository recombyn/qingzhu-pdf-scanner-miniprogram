const preferences = require('../../utils/preferences');
const auth = require('../../utils/auth');

Page({
    data: {
        addToAlbum: preferences.isAddToAlbumEnabled(),
        signedIn: false,
        loggingOut: false,
    },

    onShow() {
        this.setData({
            addToAlbum: preferences.isAddToAlbumEnabled(),
        });
        this.restoreSession();
    },

    onAlbumToggle(event) {
        const enabled = !!event.detail.value;
        const result = preferences.setAddToAlbumEnabled(enabled);
        if (result.error) {
            wx.showToast({ title: result.error.message, icon: 'none' });
            this.setData({ addToAlbum: !enabled });
            return;
        }
        this.setData({ addToAlbum: enabled });
        wx.showToast({
            title: enabled ? '已开启保存到相册' : '已关闭保存到相册',
            icon: 'none',
        });
    },

    onShowCollectedInfo() {
        wx.showModal({
            title: '小程序已获取的信息',
            content: '你主动登录或编辑时，头像和昵称会保存到青竹云端用户服务。\n扫描时在手机上识别边缘。保存矫正结果会上传原图和四角位置，导出长图会上传排版后的图片。云端在内存中处理，不保存这些中间图片。\n生成 PDF、转换格式、合并、拆分或压缩时会上传文件。生成的文档可在文件页查看。\n仅在你主动分享时使用分享内容。',
            showCancel: false,
            confirmText: '知道了',
        });
    },

    onOpenPrivacy() {
        if (typeof wx.openPrivacyContract === 'function') {
            wx.openPrivacyContract({
                success() {},
                fail() {
                    wx.showToast({ title: '隐私协议暂时无法打开', icon: 'none' });
                },
            });
            return;
        }
        wx.showModal({
            title: '个人信息与权限',
            content: '头像、昵称和青竹用户编号保存在青竹云端用户服务；本机仅缓存登录状态、偏好设置与本地文件记录。相机与相册权限由微信系统管理。',
            showCancel: false,
        });
    },

    async restoreSession() {
        const response = await auth.getSession();
        this.setData({ signedIn: !!(response && response.data) });
    },

    async onLogout() {
        if (this.data.loggingOut) return;
        const confirmed = await new Promise(function (resolve) {
            wx.showModal({
                title: '退出登录',
                content: '退出后不会删除你本地已保存的 PDF 文件，需要同步资料时可重新登录。',
                success(result) { resolve(!!result.confirm); },
                fail() { resolve(false); },
            });
        });
        if (!confirmed) return;
        this.setData({ loggingOut: true });
        const response = await auth.signOut();
        this.setData({ loggingOut: false });
        if (response.error) {
            wx.showToast({ title: response.error.message || '退出登录失败', icon: 'none' });
            return;
        }
        this.setData({ signedIn: false });
        wx.showToast({ title: '已退出登录', icon: 'success' });
        wx.navigateBack({
            delta: 1,
            fail() {
                wx.switchTab({ url: '/pages/mine/mine' });
            },
        });
    },
});

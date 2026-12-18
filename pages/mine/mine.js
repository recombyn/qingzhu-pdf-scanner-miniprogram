const auth = require('../../utils/auth');
const loginFlow = require('../../utils/login-flow');
const DEFAULT_AVATAR = '/assets/images/default-avatar.png';
const DEFAULT_NAME = '青竹用户1000';

function defaultUserName() {
    return DEFAULT_NAME;
}

const initialUser = auth.getCachedUser();

Page({
    data: {
        statusBarHeight: 20,
        navigationHeight: 64,
        authState: initialUser ? 'signed-in' : 'signed-out',
        loggingIn: false,
        loggingOut: false,
        userId: initialUser && initialUser.id || '',
        displayName: initialUser && initialUser.name || defaultUserName(),
        avatarUrl: initialUser && initialUser.avatarData || DEFAULT_AVATAR,
        starCoins: initialUser ? Number(initialUser.starCoins || 0) : 0,
        draftName: defaultUserName(),
        draftAvatarUrl: DEFAULT_AVATAR,
        profileSetupVisible: false,
        initialProfileSetup: false,
    },

    onLoad() {
        this.updateNavigationMetrics();
    },

    onShow() {
        this.updateNavigationMetrics();
        const cachedUser = auth.getCachedUser();
        this.setData({
            authState: cachedUser ? 'signed-in' : 'signed-out',
            userId: cachedUser && cachedUser.id || '',
            displayName: cachedUser && cachedUser.name || defaultUserName(),
            avatarUrl: cachedUser && cachedUser.avatarData || DEFAULT_AVATAR,
            starCoins: cachedUser ? Number(cachedUser.starCoins || 0) : 0,
        });
        this.restoreAuth();
    },

    async restoreAuth() {
        const response = await auth.getSession();
        const signedIn = !!(response && response.data);
        const profile = signedIn && response.data.user || {};
        this.setData({
            authState: signedIn ? 'signed-in' : 'signed-out',
            userId: profile.id || '',
            displayName: profile.name || defaultUserName(),
            avatarUrl: profile.avatarData || DEFAULT_AVATAR,
            starCoins: signedIn ? Number(profile.starCoins || 0) : 0,
        });
        if (signedIn && loginFlow.shouldOpenLoginSheet()) loginFlow.completeLogin();
        if (!signedIn && loginFlow.shouldOpenLoginSheet()) this.onLogin();
    },

    onProfileTap() {
        if (this.data.authState === 'signed-out') {
            this.onLogin();
            return;
        }
        if (this.data.authState === 'signed-in') {
            this.draftNameValue = this.data.displayName;
            this.setData({
                profileSetupVisible: true,
                initialProfileSetup: false,
                draftName: this.data.displayName,
                draftAvatarUrl: this.data.avatarUrl,
            });
        }
    },

    async onLogin() {
        if (this.data.loggingIn) return;
        this.setData({ loggingIn: true });
        wx.showLoading({ title: '微信登录中', mask: true });
        const response = await auth.loginWithWechat();
        wx.hideLoading();
        if (response.error || !response.data) {
            this.setData({ loggingIn: false });
            wx.showToast({
                title: response.error && response.error.message || '微信登录失败，请重试',
                icon: 'none',
            });
            return;
        }
        const profile = response.data.user || {};
        const draftName = profile.name || defaultUserName();
        this.draftNameValue = draftName;
        this.setData({
            authState: 'profile-pending',
            loggingIn: false,
            userId: profile.id || '',
            displayName: draftName,
            avatarUrl: profile.avatarData || DEFAULT_AVATAR,
            starCoins: Number(profile.starCoins || 0),
            profileSetupVisible: true,
            initialProfileSetup: true,
            draftName,
            draftAvatarUrl: profile.avatarData || DEFAULT_AVATAR,
        });
    },

    onChooseAvatar(event) {
        const path = event.detail && event.detail.avatarUrl;
        if (!path) return;
        this.setData({ draftAvatarUrl: path });
        if (typeof wx.getFileSystemManager !== 'function') return;
        const page = this;
        wx.getFileSystemManager().saveFile({
            tempFilePath: path,
            success(result) {
                if (result.savedFilePath) page.setData({ draftAvatarUrl: result.savedFilePath });
            },
            fail() {},
        });
    },

    onNicknameInput(event) {
        const value = String(event.detail && event.detail.value || '');
        this.draftNameValue = value;
        this.setData({ draftName: value });
    },

    onNicknameBlur(event) {
        const value = String(event.detail && event.detail.value || '').trim();
        this.draftNameValue = value;
        this.setData({ draftName: value });
    },

    onCloseProfileSetup() {
        if (this.data.initialProfileSetup) {
            this.setData({
                authState: 'signed-in',
                profileSetupVisible: false,
                initialProfileSetup: false,
                draftName: this.data.displayName,
                draftAvatarUrl: this.data.avatarUrl,
            });
            this.draftNameValue = undefined;
            if (loginFlow.shouldOpenLoginSheet()) loginFlow.completeLogin();
            return;
        }
        this.setData({
            profileSetupVisible: false,
            initialProfileSetup: false,
            draftName: this.data.displayName,
            draftAvatarUrl: this.data.avatarUrl,
        });
        this.draftNameValue = undefined;
    },

    onProfileSetupStop() {},

    async onSaveProfile() {
        const draftName = this.draftNameValue !== undefined
            ? this.draftNameValue
            : this.data.draftName;
        const name = String(draftName || '').trim() || defaultUserName();
        const avatarUrl = this.data.draftAvatarUrl || DEFAULT_AVATAR;
        wx.showLoading({ title: '保存中', mask: true });
        const response = await auth.updateProfile({ name, avatarUrl });
        wx.hideLoading();
        if (response.error || !response.data) {
            wx.showToast({
                title: response.error && response.error.message || '资料保存失败，请重试',
                icon: 'none',
            });
            return;
        }
        const profile = response.data.user || {};
        this.setData({
            authState: 'signed-in',
            userId: profile.id || this.data.userId,
            displayName: profile.name || name,
            avatarUrl: profile.avatarData || avatarUrl,
            profileSetupVisible: false,
            initialProfileSetup: false,
        });
        this.draftNameValue = undefined;
        wx.showToast({ title: '资料已保存', icon: 'success' });
        if (loginFlow.shouldOpenLoginSheet()) loginFlow.completeLogin();
    },

    updateNavigationMetrics() {
        try {
            const windowInfo = typeof wx.getWindowInfo === 'function'
                ? wx.getWindowInfo()
                : wx.getSystemInfoSync();
            const menu = typeof wx.getMenuButtonBoundingClientRect === 'function'
                ? wx.getMenuButtonBoundingClientRect()
                : null;
            const statusBarHeight = windowInfo.statusBarHeight || 20;
            const navigationBarHeight = menu && menu.height
                ? (menu.top - statusBarHeight) * 2 + menu.height
                : 44;
            this.setData({
                statusBarHeight,
                navigationHeight: statusBarHeight + navigationBarHeight,
            });
        } catch (error) {
            this.setData({ statusBarHeight: 20, navigationHeight: 64 });
        }
    },

    onOpenRecharge() {
        if (this.data.authState !== 'signed-in') {
            this.onLogin();
            return;
        }
        wx.navigateTo({ url: '/pages/recharge/recharge' });
    },

    onOpenFiles() {
        if (!auth.isSignedIn()) {
            loginFlow.redirectToLogin({ type: 'tab', url: '/pages/files/files' });
            return;
        }
        wx.switchTab({ url: '/pages/files/files' });
    },

    onFeedbackTap() {},

    onContactTap() {},

    onShareTap() {},

    onOpenSettings() {
        wx.navigateTo({ url: '/pages/settings/settings' });
    },

    async onLogout() {
        if (this.data.loggingOut || this.data.authState !== 'signed-in') return;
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
        this.setData({
            authState: 'signed-out',
            userId: '',
            displayName: defaultUserName(),
            avatarUrl: DEFAULT_AVATAR,
        });
        wx.showToast({ title: '已退出登录', icon: 'success' });
    },

    onShareAppMessage() {
        return {
            title: '青竹PDF转换助手 · 文档扫描与格式转换',
            path: '/pages/home/home',
        };
    },
});

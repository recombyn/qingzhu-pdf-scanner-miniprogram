const auth = require('../../utils/core/auth');
const loginFlow = require('../../utils/core/login-flow');
const wallet = require('../../utils/wallet/wallet');
const DEFAULT_AVATAR = '/assets/images/default-avatar.png';

function defaultUserName(user) {
    const id = String(user && user.id || '').trim();
    return '青竹用户' + (/^\d+$/.test(id) ? id.padStart(4, '0').slice(-4) : '');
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
        displayName: initialUser && initialUser.name || defaultUserName(initialUser),
        avatarUrl: initialUser && initialUser.avatarData || DEFAULT_AVATAR,
        starCoins: initialUser ? Number(initialUser.starCoins || 0) : 0,
        canClaimWelcomeBonus: initialUser ? Boolean(initialUser.canClaimWelcomeBonus) : false,
        welcomeBonusCoins: initialUser ? Number(initialUser.welcomeBonusCoins || 10) : 10,
        claimingBonus: false,
        promoModalVisible: false,
        draftName: defaultUserName(initialUser),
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
            displayName: cachedUser && cachedUser.name || defaultUserName(cachedUser),
            avatarUrl: cachedUser && cachedUser.avatarData || DEFAULT_AVATAR,
            starCoins: cachedUser ? Number(cachedUser.starCoins || 0) : 0,
            canClaimWelcomeBonus: cachedUser ? Boolean(cachedUser.canClaimWelcomeBonus) : false,
            welcomeBonusCoins: cachedUser ? Number(cachedUser.welcomeBonusCoins || 10) : 10,
        });
        this.restoreAuth();
        const app = typeof getApp === 'function' ? getApp() : null;
        if (app && app.globalData && app.globalData.pendingShareClaim) {
            app.globalData.pendingShareClaim = null;
            const modal = typeof this.selectComponent === 'function' ? this.selectComponent('#welcomePromoModal') : null;
            if (modal && typeof modal.handleShareReturn === 'function') {
                modal.handleShareReturn();
            }
        }
    },

    async restoreAuth() {
        const response = await auth.getSession();
        const signedIn = !!(response && response.data);
        const profile = signedIn && response.data.user || {};
        this.setData({
            authState: signedIn ? 'signed-in' : 'signed-out',
            userId: profile.id || '',
            displayName: profile.name || defaultUserName(profile),
            avatarUrl: profile.avatarData || DEFAULT_AVATAR,
            starCoins: signedIn ? Number(profile.starCoins || 0) : 0,
            canClaimWelcomeBonus: signedIn ? Boolean(profile.canClaimWelcomeBonus) : false,
            welcomeBonusCoins: signedIn ? Number(profile.welcomeBonusCoins || 10) : 10,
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
        const draftName = profile.name || defaultUserName(profile);
        this.draftNameValue = draftName;
        this.setData({
            authState: response.isNewUser ? 'profile-pending' : 'signed-in',
            loggingIn: false,
            userId: profile.id || '',
            displayName: draftName,
            avatarUrl: profile.avatarData || DEFAULT_AVATAR,
            starCoins: Number(profile.starCoins || 0),
            canClaimWelcomeBonus: Boolean(profile.canClaimWelcomeBonus),
            welcomeBonusCoins: Number(profile.welcomeBonusCoins || 10),
            profileSetupVisible: response.isNewUser,
            initialProfileSetup: response.isNewUser,
            draftName,
            draftAvatarUrl: profile.avatarData || DEFAULT_AVATAR,
        });
        if (!response.isNewUser && loginFlow.shouldOpenLoginSheet()) loginFlow.completeLogin();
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
        const name = String(draftName || '').trim() || defaultUserName(this.data);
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

    onHide() {
        const app = typeof getApp === 'function' ? getApp() : null;
        if (!(app && app.globalData && app.globalData.pendingShareClaim)) {
            this.onClosePromoModal();
        }
    },

    onOpenPromoModal() {
        if (this.data.promoModalVisible) return;
        this.setData({ promoModalVisible: true });
    },

    onClosePromoModal() {
        if (!this.data.promoModalVisible) return;
        this.setData({ promoModalVisible: false });
    },

    onPromoClaimed(event) {
        const detail = event && event.detail || {};
        this.setData({
            starCoins: Number(detail.balance !== undefined ? detail.balance : this.data.starCoins),
            canClaimWelcomeBonus: false,
        });
    },

    onOpenRecharge() {
        if (this.data.authState !== 'signed-in') {
            this.onLogin();
            return;
        }
        wx.navigateTo({ url: '/pages/recharge/recharge' });
    },

    async onClaimWelcomeBonus() {
        if (this.data.claimingBonus || this.data.authState !== 'signed-in') return;
        this.setData({ claimingBonus: true });
        try {
            const res = await wallet.claimWelcomeBonus();
            this.setData({
                starCoins: Number(res && res.balance !== undefined ? res.balance : this.data.starCoins),
                canClaimWelcomeBonus: false,
            });
            wx.showToast({
                title: '已领取 ' + Number(res && res.addedCoins || this.data.welcomeBonusCoins || 10) + ' 星币',
                icon: 'success',
            });
        } catch (error) {
            if (error && (error.statusCode === 409 || error.code === 'WELCOME_BONUS_UNAVAILABLE')) {
                this.setData({ canClaimWelcomeBonus: false });
            }
            wx.showToast({
                title: error && error.message || '领取失败，请重试',
                icon: 'none',
            });
        } finally {
            this.setData({ claimingBonus: false });
        }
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
            starCoins: 0,
            canClaimWelcomeBonus: false,
        });
        wx.showToast({ title: '已退出登录', icon: 'success' });
    },

    onShareAppMessage(res) {
        if (res && res.from === 'button' && res.target && res.target.dataset && res.target.dataset.share === 'promo') {
            const app = typeof getApp === 'function' ? getApp() : null;
            if (app && app.globalData) {
                app.globalData.pendingShareClaim = { startedAt: Date.now() };
            }
            return {
                title: '送你 10 青竹星币！新用户免费领',
                path: '/pages/home/home?promo=welcome',
                imageUrl: '/assets/images/share-star-coin-promo.jpg',
            };
        }
        return {
            title: '青竹PDF转换助手 · 文档扫描与格式转换',
            path: '/pages/home/home',
            imageUrl: '/assets/images/share-star-coin-promo.jpg',
        };
    },
});

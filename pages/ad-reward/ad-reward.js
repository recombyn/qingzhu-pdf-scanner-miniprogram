const auth = require('../../utils/core/auth');
const wallet = require('../../utils/wallet/wallet');
const ad = require('../../utils/core/ad');
const loginFlow = require('../../utils/core/login-flow');

const SCHEDULE = [1, 1, 2];

function calcEarnedToday(usedCount) {
    let sum = 0;
    for (let i = 0; i < Math.min(usedCount, SCHEDULE.length); i += 1) {
        sum += SCHEDULE[i];
    }
    return sum;
}

function calcProgress(usedCount) {
    if (usedCount <= 0) return 0;
    if (usedCount === 1) return 35;
    if (usedCount === 2) return 75;
    return 100;
}

Page({
    data: {
        statusBarHeight: 20,
        navigationHeight: 64,
        loading: true,
        watching: false,
        showRules: false,
        balance: 0,
        usedCount: 0,
        dailyLimit: 3,
        remainingCount: 3,
        nextCoins: 1,
        earnedToday: 0,
        progressPercent: 0,
    },

    onLoad() {
        this.updateNavigationMetrics();
        ad.preloadRewardedAd();
    },

    onShow() {
        this.updateNavigationMetrics();
        this.loadStatus();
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
            const navBarHeight = menu && menu.height
                ? (menu.top - statusBarHeight) * 2 + menu.height
                : 44;
            this.setData({
                statusBarHeight,
                navigationHeight: statusBarHeight + navBarHeight,
            });
        } catch {
            this.setData({ statusBarHeight: 20, navigationHeight: 64 });
        }
    },

    onBack() {
        wx.navigateBack({
            fail() {
                wx.switchTab({ url: '/pages/home/home' });
            },
        });
    },

    async loadStatus() {
        if (!auth.isSignedIn()) {
            this.setData({ loading: false });
            loginFlow.redirectToLogin({ type: 'page', url: '/pages/ad-reward/ad-reward' });
            return;
        }
        try {
            const info = await wallet.getWallet();
            const adReward = (info && info.adReward) || {};
            const dailyLimit = Number(adReward.dailyLimit || 3);
            const usedCount = Number(adReward.usedCount || 0);
            const remainingCount = adReward.remainingCount !== undefined
                ? Number(adReward.remainingCount)
                : Math.max(0, dailyLimit - usedCount);
            const nextCoins = adReward.nextCoins !== undefined
                ? Number(adReward.nextCoins)
                : (remainingCount > 0 ? (SCHEDULE[usedCount] || 1) : 0);
            this.setData({
                loading: false,
                balance: Number(info && info.balance || 0),
                usedCount,
                dailyLimit,
                remainingCount,
                nextCoins,
                earnedToday: calcEarnedToday(usedCount),
                progressPercent: calcProgress(usedCount),
            });
        } catch (error) {
            this.setData({ loading: false });
            wx.showToast({
                title: (error && error.message) || '加载失败，请重试',
                icon: 'none',
            });
        }
    },

    async onWatchAd() {
        if (this.data.watching || this.data.loading || this.data.remainingCount <= 0) return;
        if (!auth.isSignedIn()) {
            loginFlow.redirectToLogin({ type: 'page', url: '/pages/ad-reward/ad-reward' });
            return;
        }
        this.setData({ watching: true });
        try {
            const adResult = await ad.watchRewardedAd();
            if (!adResult || !adResult.completed) {
                const msg = adResult && adResult.cancelled
                    ? '观看完整广告才能领取星币'
                    : ((adResult && adResult.error && adResult.error.message) || '暂时没有可用广告，请稍后再试');
                wx.showToast({ title: msg, icon: 'none' });
                return;
            }
            const res = await wallet.claimAdReward();
            wx.showToast({
                title: '领取成功，+' + Number(res && res.addedCoins || 1) + ' 星币',
                icon: 'success',
            });
            await this.loadStatus();
        } catch (error) {
            wx.showToast({
                title: (error && error.message) || '领取失败，请稍后重试',
                icon: 'none',
            });
            if (error && error.code === 'AD_REWARD_LIMIT_REACHED') {
                await this.loadStatus();
            }
        } finally {
            this.setData({ watching: false });
        }
    },

    onShowRules() {
        this.setData({ showRules: true });
    },

    onCloseRules() {
        this.setData({ showRules: false });
    },

    noop() {},

    onOpenRecharge() {
        wx.navigateTo({ url: '/pages/recharge/recharge' });
    },
});

const auth = require('../../utils/core/auth');
const config = require('../../utils/core/config');
const wallet = require('../../utils/wallet/wallet');
const ad = require('../../utils/core/ad');
const loginFlow = require('../../utils/core/login-flow');

const { openMiniApp } = require('../../utils/core/mini-apps');
const { pad, formatTime } = require('../../utils/core/format');

const FALLBACK_PACKS = [
    { id: 'pack_1', buyQuantity: 1, baseCoins: 10, bonusCoins: 0, totalCoins: 10, priceCents: 100, priceText: '¥1', tag: '' },
    { id: 'pack_5', buyQuantity: 5, baseCoins: 50, bonusCoins: 0, totalCoins: 50, priceCents: 500, priceText: '¥5', tag: '' },
    { id: 'pack_10', buyQuantity: 10, baseCoins: 100, bonusCoins: 10, totalCoins: 110, priceCents: 1000, priceText: '¥10', tag: '热门' },
    { id: 'pack_30', buyQuantity: 30, baseCoins: 300, bonusCoins: 50, totalCoins: 350, priceCents: 3000, priceText: '¥30', tag: '超值' },
    { id: 'pack_50', buyQuantity: 50, baseCoins: 500, bonusCoins: 100, totalCoins: 600, priceCents: 5000, priceText: '¥50', tag: '推荐' },
    { id: 'pack_100', buyQuantity: 100, baseCoins: 1000, bonusCoins: 250, totalCoins: 1250, priceCents: 10000, priceText: '¥100', tag: '最划算' },
];

function needsLogin(error) {
    // A payment code failure does not invalidate the profile session.
    return error && error.statusCode === 401 && [
        'LOGIN_REQUIRED', 'PROFILE_LOGIN_REQUIRED', 'PROFILE_LOGIN_INVALID',
        'PROFILE_LOGIN_EXPIRED', 'PROFILE_IDENTITY_INVALID', 'PROFILE_NOT_FOUND',
    ].includes(error.code);
}

Page({
    onCopyRechargeOrder: wallet.copyRechargeOrder,
    data: {
        statusBarHeight: 20,
        navigationHeight: 64,
        loading: true,
        recharging: false,
        watchingAd: false,
        claimingBonus: false,
        adRewardEnabled: Boolean(config.REWARDED_AD_UNIT_ID),
        adRewardUsed: 0,
        adRewardLimit: 3,
        adRewardRemaining: 3,
        adRewardNextCoins: 1,
        balance: 0,
        displayBalance: 0,
        paidBalance: 0,
        giftBalance: 0,
        canClaimWelcomeBonus: false,
        welcomeBonusCoins: 10,
        rechargeAvailable: true,
        packs: FALLBACK_PACKS,
        selectedPackId: 'pack_10',
        ledger: [],
    },

    onLoad() {
        this.updateNavigationMetrics();
    },

    async onShow() {
        this.updateNavigationMetrics();
        const app = typeof getApp === 'function' ? getApp() : null;
        if (app && app.globalData && app.globalData.pendingShareClaim) {
            app.globalData.pendingShareClaim = null;
            await this.loadWallet({ animateFromZero: false });
            if (this.data.canClaimWelcomeBonus) {
                await this.onClaimWelcomeBonus(true);
            }
            return;
        }
        this.loadWallet({ animateFromZero: true });
    },

    onHide() {
        this.stopBalanceAnimation();
    },

    onUnload() {
        this.stopBalanceAnimation();
    },

    stopBalanceAnimation() {
        if (this._balanceTimer) {
            clearInterval(this._balanceTimer);
            this._balanceTimer = null;
        }
    },

    animateBalance(target, fromValue) {
        this.stopBalanceAnimation();
        const end = Math.max(0, Math.round(Number(target || 0)));
        const start = Math.max(0, Math.round(Number(fromValue !== undefined ? fromValue : 0)));
        if (end === start) {
            this.setData({ displayBalance: end });
            return;
        }
        const duration = 520;
        const startedAt = Date.now();
        this.setData({ displayBalance: start });
        this._balanceTimer = setInterval(() => {
            const elapsed = Date.now() - startedAt;
            const progress = Math.min(1, elapsed / duration);
            const eased = 1 - Math.pow(1 - progress, 3);
            const current = progress >= 1 ? end : Math.round(start + (end - start) * eased);
            if (current !== this.data.displayBalance) {
                this.setData({ displayBalance: current });
            }
            if (progress >= 1) {
                this.stopBalanceAnimation();
            }
        }, 20);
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

    onBack() {
        wx.navigateBack({
            fail() {
                wx.switchTab({ url: '/pages/mine/mine' });
            },
        });
    },

    onOpenMiniApp(event) {
        const { app, path } = event.currentTarget.dataset;
        openMiniApp(app, path);
    },

    async loadWallet(options) {
        const fromZero = Boolean(options && options.animateFromZero);
        if (!auth.isSignedIn()) {
            this.stopBalanceAnimation();
            this.setData({ loading: false, balance: 0, displayBalance: 0, canClaimWelcomeBonus: false, ledger: [] });
            wx.showModal({
                title: '请先登录',
                content: '登录后查看余额与充值星币',
                confirmText: '去登录',
                cancelText: '返回',
                success(res) {
                    if (res && res.confirm) wx.switchTab({ url: '/pages/mine/mine' });
                    else wx.navigateBack({ fail() { wx.switchTab({ url: '/pages/mine/mine' }); } });
                },
            });
            return;
        }
        this.setData({ loading: true });
        try {
            const info = await wallet.getWallet();
            const packs = Array.isArray(info.packs) && info.packs.length ? info.packs : FALLBACK_PACKS;
            const current = packs.find((p) => p.id === this.data.selectedPackId) || packs[2] || packs[0];
            const ledger = (info.ledger || []).slice(0, 6).map(function (item) {
                const delta = Number(item.delta || 0);
                const giftDelta = Number(item.giftDelta || 0);
                const paidDelta = Number(item.paidDelta || 0);
                const type = item.type || '';
                const typeLabel = { recharge: '充值', refund: '退款', bonus: '赠送', spend: '使用' }[type] || '';
                const isGift = type === 'bonus';
                let splitText = '';
                if (giftDelta !== 0 && paidDelta !== 0) {
                    const gSign = giftDelta > 0 ? '+' : '';
                    const pSign = paidDelta > 0 ? '+' : '';
                    splitText = '赠 ' + gSign + giftDelta + ' / 充值 ' + pSign + paidDelta;
                }
                return {
                    id: item.id,
                    rechargeOrderId: item.rechargeOrderId || '',
                    orderNo: wallet.officialOrderNo(item, item.wxOrderId || item.rechargeOrderId || ''),
                    type,
                    typeLabel,
                    title: item.title || '星币变动',
                    timeText: formatTime(item.createdAt),
                    delta,
                    deltaText: (delta > 0 ? '+' : '') + delta + ' 星币',
                    isGift,
                    splitText,
                };
            });
            const nextBalance = Number(info.balance || 0);
            const startVal = fromZero ? 0 : Number(this.data.displayBalance || 0);
            const adReward = info.adReward || {};
            const adLimit = Number(adReward.dailyLimit || 3);
            const adUsed = Number(adReward.usedCount || 0);
            const adRemaining = adReward.remainingCount !== undefined
                ? Number(adReward.remainingCount)
                : Math.max(0, adLimit - adUsed);
            const adNextCoins = adReward.nextCoins !== undefined
                ? Number(adReward.nextCoins)
                : (adRemaining > 0 ? (adUsed === 2 ? 2 : 1) : 0);
            this.setData({
                loading: false,
                balance: nextBalance,
                paidBalance: Number(info.paidBalance !== undefined ? info.paidBalance : nextBalance),
                giftBalance: Number(info.giftBalance || 0),
                canClaimWelcomeBonus: Boolean(info.canClaimWelcomeBonus),
                welcomeBonusCoins: Number(info.welcomeBonusCoins || 10),
                adRewardUsed: adUsed,
                adRewardLimit: adLimit,
                adRewardRemaining: adRemaining,
                adRewardNextCoins: adNextCoins,
                rechargeAvailable: !!info.rechargeAvailable,
                packs,
                selectedPackId: current.id,
                ledger,
            });
            this.animateBalance(nextBalance, startVal);
        } catch (error) {
            if (needsLogin(error)) {
                this.setData({ loading: false });
                await auth.signOut();
                loginFlow.redirectToLogin({ type: 'page', url: '/pages/recharge/recharge' });
                return;
            }
            const cached = auth.getCachedUser();
            const fallbackBalance = Number(cached && cached.starCoins || 0);
            this.setData({
                loading: false,
                balance: fallbackBalance,
                canClaimWelcomeBonus: Boolean(cached && cached.canClaimWelcomeBonus),
                welcomeBonusCoins: Number(cached && cached.welcomeBonusCoins || 10),
            });
            this.animateBalance(fallbackBalance, fromZero ? 0 : Number(this.data.displayBalance || 0));
            const isNotDeployed = error && (error.statusCode === 404 || /^not found$/i.test(String(error.message || '').trim()));
            wx.showToast({
                title: isNotDeployed ? '星币服务尚未更新，请先部署后端' : (error && error.message || '星币加载失败'),
                icon: 'none',
            });
        }
    },

    async onClaimWelcomeBonus(fromShare) {
        if (this.data.claimingBonus || !this.data.canClaimWelcomeBonus) return;
        this.setData({ claimingBonus: true });
        try {
            const res = await wallet.claimWelcomeBonus();
            wx.showToast({
                title: (fromShare ? '分享成功，已领 ' : '已领取 ') + Number(res && res.addedCoins || this.data.welcomeBonusCoins || 10) + ' 星币',
                icon: 'success',
            });
            await this.loadWallet({ animateFromZero: false });
        } catch (error) {
            if (error && (error.statusCode === 409 || error.code === 'WELCOME_BONUS_UNAVAILABLE')) {
                this.setData({ canClaimWelcomeBonus: false });
            }
            if (!fromShare) {
                wx.showToast({
                    title: error && error.message || '领取失败，请重试',
                    icon: 'none',
                });
            }
        } finally {
            this.setData({ claimingBonus: false });
        }
    },

    onOpenLedger() {
        wx.navigateTo({ url: '/pages/ledger/ledger' });
    },

    onSelectPack(event) {
        const id = event.currentTarget.dataset.id;
        const pack = this.data.packs.find(function (item) { return item.id === id; });
        if (!pack) return;
        this.setData({
            selectedPackId: pack.id,
        });
    },

    onOpenAdReward() {
        wx.navigateTo({ url: '/pages/ad-reward/ad-reward' });
    },

    async onWatchAdReward() {
        if (this.data.watchingAd || this.data.loading || this.data.adRewardRemaining <= 0) return;
        if (!auth.isSignedIn()) {
            wx.switchTab({ url: '/pages/mine/mine' });
            return;
        }
        this.setData({ watchingAd: true });
        try {
            const adResult = await ad.watchRewardedAd();
            if (!adResult || !adResult.completed) {
                const msg = adResult && adResult.cancelled
                    ? '观看完整视频才能领取星币'
                    : ((adResult && adResult.error && adResult.error.message) || '暂时没有可用广告，请稍后再试');
                wx.showToast({ title: msg, icon: 'none' });
                return;
            }
            const res = await wallet.claimAdReward();
            wx.showToast({
                title: '领取成功，+' + Number(res && res.addedCoins || 1) + ' 星币',
                icon: 'success',
            });
            await this.loadWallet({ animateFromZero: false });
        } catch (error) {
            if (needsLogin(error)) {
                await auth.signOut();
                loginFlow.redirectToLogin({ type: 'page', url: '/pages/recharge/recharge' });
                return;
            }
            wx.showToast({
                title: (error && error.message) || '领取失败，请稍后重试',
                icon: 'none',
            });
            if (error && error.code === 'AD_REWARD_LIMIT_REACHED') {
                await this.loadWallet({ animateFromZero: false });
            }
        } finally {
            this.setData({ watchingAd: false });
        }
    },

    async onRecharge() {
        if (this.data.recharging || this.data.loading) return;
        if (!auth.isSignedIn()) {
            wx.switchTab({ url: '/pages/mine/mine' });
            return;
        }
        this.setData({ recharging: true });
        try {
            const res = await wallet.recharge(this.data.selectedPackId);
            wx.showToast({
                title: '充值成功，+' + (res.addedCoins || 0) + ' 星币',
                icon: 'success',
            });
            await this.loadWallet();
        } catch (error) {
            if (needsLogin(error)) {
                await auth.signOut();
                loginFlow.redirectToLogin({ type: 'page', url: '/pages/recharge/recharge' });
                return;
            }
            await this.handleRechargeFailure(error);
        } finally {
            this.setData({ recharging: false });
        }
    },

    async handleRechargeFailure(error) {
        if (error && error.paymentFailed) {
            const displayNo = typeof wallet.officialOrderNo === 'function'
                ? wallet.officialOrderNo(error, error.orderId)
                : error.orderId;
            const content = error.refundInitiated
                ? error.message
                : '充值失败，星币未到账，可点击「一键退款」申请退款，或联系客服处理。订单号：' + displayNo;
            wx.showModal({
                title: '充值失败',
                content,
                confirmText: error.refundInitiated ? '重新充值' : '一键退款',
                cancelText: error.refundInitiated ? '知道了' : '重新充值',
                success: async (res) => {
                    if (!res.confirm) {
                        if (!error.refundInitiated) this.onRecharge();
                        return;
                    }
                    if (error.refundInitiated) {
                        this.onRecharge();
                        return;
                    }
                    wx.showLoading({ title: '正在申请退款', mask: true });
                    try {
                        const refund = await wallet.requestRefund(error.orderId);
                        wx.hideLoading();
                        const refundNo = typeof wallet.officialOrderNo === 'function'
                            ? wallet.officialOrderNo(refund, displayNo)
                            : displayNo;
                        if (refund && refund.credited) {
                            await this.loadWallet();
                            wx.showModal({
                                title: '充值已到账',
                                content: '星币已补发到账，无需退款。',
                                showCancel: false,
                            });
                            return;
                        }
                        const refunded = Boolean(refund && (refund.refunded || refund.refunding));
                        wx.showModal({
                            title: refunded ? '退款已发起' : '退款申请失败',
                            content: refunded
                                ? '已发起退款，款项将原路退回。订单号：' + refundNo
                                : '请联系客服处理退款。订单号：' + refundNo,
                            showCancel: false,
                        });
                    } catch (e) {
                        wx.hideLoading();
                        const failNo = typeof wallet.officialOrderNo === 'function'
                            ? wallet.officialOrderNo(e, displayNo)
                            : displayNo;
                        wx.showModal({
                            title: '退款申请失败',
                            content: (e && e.message ? e.message + '。' : '')
                                + '请联系客服处理退款。订单号：' + failNo,
                            showCancel: false,
                        });
                    }
                },
            });
            await this.loadWallet();
        } else if (error && error.paymentDetails) {
            wx.showModal({ title: '充值失败', content: error.paymentDetails, showCancel: false });
        } else if (!error || !error.cancelled) {
            wx.showToast({ title: error && error.message || '充值失败，请重试', icon: 'none' });
        }
    },

    onShareAppMessage(res) {
        if (res && res.from === 'button' && res.target && res.target.dataset && res.target.dataset.share === 'promo') {
            const app = typeof getApp === 'function' ? getApp() : null;
            if (app && app.globalData) {
                app.globalData.pendingShareClaim = { startedAt: Date.now() };
            }
        }
        return {
            title: '送你 10 青竹星币！新用户免费领',
            path: '/pages/home/home?promo=welcome',
            imageUrl: '/assets/images/share-star-coin-promo.jpg',
        };
    },
});

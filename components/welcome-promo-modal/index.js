const auth = require('../../utils/core/auth');
const config = require('../../utils/core/config');
const wallet = require('../../utils/wallet/wallet');
const loginFlow = require('../../utils/core/login-flow');

Component({
    properties: {
        visible: {
            type: Boolean,
            value: false,
            observer(val) {
                if (val) this.refreshStatus();
            },
        },
    },

    data: {
        signedIn: false,
        canClaimWelcomeBonus: false,
        welcomeBonusCoins: 10,
        adRewardEnabled: Boolean(config.REWARDED_AD_UNIT_ID),
        adRewardRemaining: 3,
        balance: 0,
        claiming: false,
        isClaimedView: false,
    },

    methods: {
        syncState(patch) {
            const signedIn = patch.signedIn !== undefined ? patch.signedIn : this.data.signedIn;
            const canClaim = patch.canClaimWelcomeBonus !== undefined
                ? patch.canClaimWelcomeBonus
                : this.data.canClaimWelcomeBonus;
            const isClaimedView = Boolean(signedIn && !canClaim);
            this.setData(Object.assign({}, patch, { isClaimedView }));
        },

        async refreshStatus() {
            const signedIn = auth.isSignedIn();
            const cached = auth.getCachedUser();
            if (!signedIn) {
                this.syncState({
                    signedIn: false,
                    canClaimWelcomeBonus: false,
                    welcomeBonusCoins: 10,
                    balance: 0,
                });
                return;
            }
            this.syncState({
                signedIn: true,
                canClaimWelcomeBonus: Boolean(cached && cached.canClaimWelcomeBonus),
                welcomeBonusCoins: Number(cached && cached.welcomeBonusCoins || 10),
                balance: Number(cached && cached.starCoins || 0),
            });
            try {
                const info = await wallet.getWallet();
                const adReward = (info && info.adReward) || {};
                const adRemaining = adReward.remainingCount !== undefined
                    ? Number(adReward.remainingCount)
                    : Math.max(0, Number(adReward.dailyLimit || 3) - Number(adReward.usedCount || 0));
                this.syncState({
                    signedIn: true,
                    canClaimWelcomeBonus: Boolean(info && info.canClaimWelcomeBonus),
                    welcomeBonusCoins: Number(info && info.welcomeBonusCoins || 10),
                    adRewardRemaining: adRemaining,
                    balance: Number(info && info.balance || 0),
                });
            } catch (error) {
                // Keep cached state when network is unavailable
            }
        },

        onDirectClaim() {
            return this.onClaim(false);
        },

        async onClaim(fromShare) {
            const isShare = fromShare === true;
            if (this.data.claiming || !this.data.canClaimWelcomeBonus) return false;
            this.setData({ claiming: true });
            try {
                const res = await wallet.claimWelcomeBonus();
                const balance = Number(res && res.balance !== undefined ? res.balance : this.data.balance);
                const added = Number(res && res.addedCoins || this.data.welcomeBonusCoins || 10);
                this.syncState({
                    canClaimWelcomeBonus: false,
                    balance,
                });
                this.triggerEvent('claimed', { balance, addedCoins: added });
                this.onClose();
                wx.showToast({
                    title: (isShare ? '分享成功，已领 ' : '已领取 ') + added + ' 星币',
                    icon: 'success',
                });
                return true;
            } catch (error) {
                if (error && (error.statusCode === 409 || error.code === 'WELCOME_BONUS_UNAVAILABLE')) {
                    this.syncState({ canClaimWelcomeBonus: false });
                }
                if (!isShare) {
                    wx.showToast({
                        title: error && error.message || '领取失败，请重试',
                        icon: 'none',
                    });
                }
                return false;
            } finally {
                this.setData({ claiming: false });
            }
        },

        async handleShareReturn() {
            if (!auth.isSignedIn()) return false;
            await this.refreshStatus();
            if (!this.data.canClaimWelcomeBonus) return false;
            return this.onClaim(true);
        },

        onLoginAndClaim() {
            this.triggerEvent('close');
            const app = typeof getApp === 'function' ? getApp() : null;
            if (app && app.globalData) app.globalData.openWelcomePromo = true;
            loginFlow.redirectToLogin({ type: 'tab', url: '/pages/home/home' });
        },

        onOpenAdReward() {
            this.triggerEvent('close');
            if (!auth.isSignedIn()) {
                loginFlow.redirectToLogin({ type: 'page', url: '/pages/ad-reward/ad-reward' });
                return;
            }
            wx.navigateTo({ url: '/pages/ad-reward/ad-reward' });
        },

        onOpenRecharge() {
            this.triggerEvent('close');
            if (!auth.isSignedIn()) {
                loginFlow.redirectToLogin({ type: 'page', url: '/pages/recharge/recharge' });
                return;
            }
            wx.navigateTo({ url: '/pages/recharge/recharge' });
        },

        onClose() {
            this.triggerEvent('close');
        },

        stopBubble() {},
    },
});

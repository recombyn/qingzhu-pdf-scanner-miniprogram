const config = require('./config');

let rewardedAd = null;
let pendingRequest = null;

function finishPending(result) {
    if (!pendingRequest) return;
    const resolve = pendingRequest.resolve;
    pendingRequest = null;
    resolve(result);
}

function ensureAd() {
    if (rewardedAd) return rewardedAd;
    if (!config.REWARDED_AD_UNIT_ID || typeof wx.createRewardedVideoAd !== 'function') {
        return null;
    }
    rewardedAd = wx.createRewardedVideoAd({ adUnitId: config.REWARDED_AD_UNIT_ID });
    if (typeof rewardedAd.onLoad === 'function') {
        rewardedAd.onLoad(function () {});
    }
    rewardedAd.onError(function (error) {
        console.error('激励视频广告加载失败', error);
    });
    rewardedAd.onClose(function (result) {
        const completed = result === undefined || !!(result && result.isEnded);
        finishPending({ completed, cancelled: !completed, error: null });
    });
    return rewardedAd;
}

function preloadRewardedAd() {
    return ensureAd();
}

function requestReward(scene) {
    if (config.FREE_ACCESS_MODE) {
        return Promise.resolve({ completed: true, free: true, scene });
    }
    return watchRewardedAd();
}

function watchRewardedAd() {
    if (!config.REWARDED_AD_UNIT_ID) {
        return Promise.resolve({
            completed: false,
            error: { message: '激励广告位尚未配置' },
        });
    }
    if (typeof wx.createRewardedVideoAd !== 'function') {
        return Promise.resolve({
            completed: false,
            error: { message: '当前微信版本不支持激励广告' },
        });
    }
    if (pendingRequest) {
        return Promise.resolve({
            completed: false,
            error: { message: '广告正在播放，请稍候' },
        });
    }
    return new Promise(function (resolve) {
        pendingRequest = { resolve };
        const ad = ensureAd();
        ad.show().catch(function () {
            return ad.load().then(function () { return ad.show(); });
        }).catch(function (error) {
            console.error('激励视频广告显示失败', error);
            finishPending({
                completed: false,
                error: { message: '暂时没有可用广告，请稍后重试' },
            });
        });
    });
}

module.exports = { preloadRewardedAd, requestReward, watchRewardedAd };

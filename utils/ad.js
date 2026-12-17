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
    rewardedAd = wx.createRewardedVideoAd({ adUnitId: config.REWARDED_AD_UNIT_ID });
    rewardedAd.onClose(function (result) {
        const completed = !!(result && result.isEnded);
        finishPending({ completed, cancelled: !completed, error: null });
    });
    rewardedAd.onError(function (error) {
        finishPending({
            completed: false,
            cancelled: false,
            error: { message: (error && error.errMsg) || '广告暂时无法播放，请稍后重试' },
        });
    });
    return rewardedAd;
}

function requestReward(scene) {
    if (config.FREE_ACCESS_MODE) {
        return Promise.resolve({ completed: true, free: true, scene });
    }
    if (typeof wx.createRewardedVideoAd !== 'function') {
        return Promise.resolve({
            completed: false,
            error: { message: '当前微信版本不支持激励视频' },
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
            finishPending({
                completed: false,
                error: { message: (error && error.errMsg) || '暂时没有可用广告，请稍后重试' },
            });
        });
    });
}

module.exports = { requestReward };

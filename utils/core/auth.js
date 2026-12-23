const profileApi = require('./profile');

const SESSION_KEY = 'qingzhu_pdf_wechat_login_v3';

function readSession() {
    try {
        const value = wx.getStorageSync(SESSION_KEY);
        return value && typeof value === 'object' && value.loggedIn ? value : null;
    } catch (error) {
        return null;
    }
}

function sessionPayload(session) {
    const profile = session && session.profile || {};
    return {
        user: {
            id: String(profile.userId || ''),
            name: String(profile.name || ''),
            avatarData: String(profile.avatarData || ''),
            starCoins: Number(profile.starCoins || 0),
            canClaimWelcomeBonus: Boolean(profile.canClaimWelcomeBonus),
            welcomeBonusCoins: Number(profile.welcomeBonusCoins || 10),
        },
        local: false,
    };
}

function updateWalletCache(patch) {
    const session = readSession();
    if (!session || !patch || typeof patch !== 'object') return;
    session.profile = Object.assign({}, session.profile || {});
    if (patch.starCoins !== undefined) session.profile.starCoins = Number(patch.starCoins || 0);
    if (patch.canClaimWelcomeBonus !== undefined) session.profile.canClaimWelcomeBonus = Boolean(patch.canClaimWelcomeBonus);
    if (patch.welcomeBonusCoins !== undefined) session.profile.welcomeBonusCoins = Number(patch.welcomeBonusCoins || 10);
    try {
        wx.setStorageSync(SESSION_KEY, session);
    } catch (error) {
        // 本地缓存写入失败不影响主流程，下次启动会重新拉取资料
    }
}

async function getSession() {
    const session = readSession();
    if (!session) return { data: null, error: null };
    try {
        const current = await profileApi.getProfile(session.authToken);
        session.profile = current;
        wx.setStorageSync(SESSION_KEY, session);
        return { data: sessionPayload(session), error: null };
    } catch (error) {
        if (Number(error && error.statusCode) === 401) {
            wx.removeStorageSync(SESSION_KEY);
            return { data: null, error: null };
        }
        return { data: sessionPayload(session), error: null };
    }
}

function isSignedIn() {
    return !!readSession();
}

function getCachedUser() {
    const session = readSession();
    return session ? sessionPayload(session).user : null;
}

function getAuthToken() {
    const session = readSession();
    return session ? String(session.authToken || '') : '';
}

function requestWechatCode() {
    return new Promise(function (resolve) {
        if (typeof wx === 'undefined' || typeof wx.login !== 'function') {
            resolve('');
            return;
        }
        wx.login({
            success(result) { resolve(String(result && result.code || '')); },
            fail() { resolve(''); },
        });
    });
}

async function loginWithWechat() {
    try {
        const code = await requestWechatCode();
        const payload = await profileApi.openSession(code);
        return { data: saveSessionPayload(payload), isNewUser: payload.isNewUser === true, error: null };
    } catch (error) {
        return {
            data: null,
            error: { message: error && error.message || '微信登录失败，请重试' },
        };
    }
}

function saveSessionPayload(payload) {
    const session = {
        loggedIn: true,
        authToken: payload.authToken,
        expiresAtMs: Date.parse(payload.expiresAt) || Date.now() + 30 * 24 * 60 * 60 * 1000,
        profile: payload.profile,
        createdAt: new Date().toISOString(),
    };
    wx.setStorageSync(SESSION_KEY, session);
    return sessionPayload(session);
}

async function updateProfile(input) {
    const session = readSession();
    if (!session) return { data: null, error: { message: '请先完成微信登录' } };
    try {
        const patch = { name: String(input && input.name || '').trim() };
        const avatarData = await profileApi.avatarDataFromPath(input && input.avatarUrl);
        if (avatarData) patch.avatarData = avatarData;
        const updated = await profileApi.updateProfile(session.authToken, patch);
        session.profile = updated;
        wx.setStorageSync(SESSION_KEY, session);
        return { data: sessionPayload(session), error: null };
    } catch (error) {
        return { data: null, error: { message: error && error.message || '资料保存失败，请重试' } };
    }
}

function signOut() {
    try {
        wx.removeStorageSync(SESSION_KEY);
        return Promise.resolve({ error: null });
    } catch (error) {
        return Promise.resolve({ error: { message: '退出登录失败' } });
    }
}

function requireLogin(target) {
    if (isSignedIn()) return Promise.resolve(true);
    const loginFlow = require('./login-flow');
    loginFlow.redirectToLogin(target);
    const error = new Error('请先完成微信登录');
    error.code = 'LOGIN_REDIRECTED';
    error.redirected = true;
    return Promise.reject(error);
}

module.exports = {
    getSession,
    isSignedIn,
    getCachedUser,
    getAuthToken,
    loginWithWechat,
    updateProfile,
    updateWalletCache,
    signOut,
    requireLogin,
};

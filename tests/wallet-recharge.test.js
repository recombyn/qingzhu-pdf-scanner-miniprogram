const assert = require('node:assert/strict');
const { test } = require('node:test');

const SESSION_KEY = 'qingzhu_pdf_wechat_login_v3';
const PENDING_ORDER_KEY = 'qingzhu_pdf_pending_recharge_order_v1:test-user';
const ORDER_ID = '202612221234567890';

function mockWallet(t, confirmResponse, systemInfo, paymentBehavior, refundResponse) {
    const previousWx = global.wx;
    const previousGetApp = global.getApp;
    const storage = new Map([[SESSION_KEY, {
        loggedIn: true,
        authToken: 'auth-token',
        profile: { userId: 'test-user' },
    }]]);
    let createCalls = 0;
    let confirmCalls = 0;
    let refundCalls = 0;
    const modalCalls = [];
    const modulePath = require.resolve('../utils/wallet/wallet');

    global.getApp = undefined;
    global.wx = {
        getSystemInfoSync() {
            return systemInfo || { platform: 'devtools', version: '8.0.68' };
        },
        showModal(options) {
            modalCalls.push(options);
        },
        getStorageSync(key) {
            return storage.get(key);
        },
        setStorageSync(key, value) {
            storage.set(key, value);
        },
        removeStorageSync(key) {
            storage.delete(key);
        },
        login(options) {
            options.success({ code: 'login-code' });
        },
        requestVirtualPayment(options) {
            if (paymentBehavior && paymentBehavior !== 'success') {
                options.fail(paymentBehavior === 'ambiguous'
                    ? { errCode: -15003, errMsg: 'requestVirtualPayment:fail system error' }
                    : paymentBehavior === 'product'
                        ? { errCode: -15010, errMsg: 'requestVirtualPayment:fail PRODUCT_ID_NOT_PUBLISH' }
                        : paymentBehavior === 'cancel'
                            ? { errCode: -2, errMsg: 'requestVirtualPayment:fail cancel' }
                            : { errCode: -15006, errMsg: 'requestVirtualPayment:fail pay_sig check failed' });
                return;
            }
            options.success({});
        },
        request(options) {
            const requestUrl = new URL(options.url);
            if (requestUrl.pathname === '/api/v1/wallet') {
                options.success({
                    statusCode: 200,
                    data: {
                        ok: true,
                        wallet: {
                            balance: 10,
                            canClaimWelcomeBonus: false,
                            welcomeBonusCoins: 10,
                        },
                    },
                });
                return;
            }
            if (requestUrl.pathname === '/api/v1/wallet/recharges') {
                createCalls += 1;
                options.success({
                    statusCode: 200,
                    data: {
                        ok: true,
                        orderId: ORDER_ID,
                        signData: '{}',
                        paySig: 'test-pay-sig',
                        signature: 'test-signature',
                        mode: 'short_series_goods',
                    },
                });
                return;
            }
            if (requestUrl.pathname.endsWith('/confirm')) {
                confirmCalls += 1;
                options.success({
                    statusCode: 200,
                    data: Object.assign({ ok: true }, confirmResponse(confirmCalls)),
                });
                return;
            }
            if (requestUrl.pathname.endsWith('/refund')) {
                refundCalls += 1;
                const response = refundResponse || { ok: true, refunded: true, refundOrderId: 'refund-1' };
                options.success({
                    statusCode: response.statusCode || 200,
                    data: response,
                });
                return;
            }
            throw new Error('Unexpected wallet request: ' + requestUrl.pathname);
        },
    };
    delete require.cache[modulePath];
    const wallet = require('../utils/wallet/wallet');
    t.after(function () {
        delete require.cache[modulePath];
        if (previousWx === undefined) delete global.wx;
        else global.wx = previousWx;
        if (previousGetApp === undefined) delete global.getApp;
        else global.getApp = previousGetApp;
    });
    return {
        wallet,
        storage,
        get createCalls() { return createCalls; },
        get confirmCalls() { return confirmCalls; },
        get refundCalls() { return refundCalls; },
        modalCalls,
    };
}

test('blocks iOS virtual payment before creating an order on unsupported WeChat versions', async function (t) {
    const mock = mockWallet(t, function () {
        return { paid: true, credited: true, orderId: ORDER_ID, addedCoins: 10, balance: 10 };
    }, { platform: 'ios', version: '8.0.67' });

    await assert.rejects(mock.wallet.recharge('pack_10'), function (error) {
        assert.equal(error.cancelled, true);
        return true;
    });

    assert.equal(mock.createCalls, 0);
    assert.equal(mock.modalCalls.length, 1);
    assert.match(mock.modalCalls[0].content, /更新至最新版/);
});

test('allows iOS virtual payment at WeChat version 8.0.68', async function (t) {
    const mock = mockWallet(t, function () {
        return { paid: true, credited: true, orderId: ORDER_ID, addedCoins: 10, balance: 10 };
    }, { platform: 'ios', version: '8.0.68' });

    const result = await mock.wallet.recharge('pack_10');

    assert.equal(result.credited, true);
    assert.equal(mock.createCalls, 1);
    assert.equal(mock.modalCalls.length, 0);
});

test('reconciles the created order after an ambiguous payment SDK failure', async function (t) {
    const mock = mockWallet(t, function () {
        return { paid: true, credited: true, orderId: ORDER_ID, addedCoins: 10, balance: 10 };
    }, undefined, 'ambiguous');

    const result = await mock.wallet.recharge('pack_10');

    assert.equal(result.credited, true);
    assert.equal(mock.createCalls, 1);
    assert.equal(mock.confirmCalls, 1);
    assert.equal(mock.storage.has(PENDING_ORDER_KEY), false);
});

test('loads the wallet without pending-order reconciliation', async function (t) {
    const mock = mockWallet(t, function () {
        return { paid: true, credited: true, orderId: ORDER_ID, addedCoins: 10, balance: 10 };
    });

    const wallet = await mock.wallet.getWallet();

    assert.equal(wallet.balance, 10);
    assert.equal(mock.createCalls, 0);
    assert.equal(mock.confirmCalls, 0);
    assert.equal(mock.refundCalls, 0);
});

test('fails the recharge and requests an automatic refund when coins are not credited', async function (t) {
    const originalSetTimeout = global.setTimeout;
    global.setTimeout = function (callback) {
        queueMicrotask(callback);
        return 0;
    };
    t.after(function () {
        global.setTimeout = originalSetTimeout;
    });
    const mock = mockWallet(t, function () {
        return { paid: true, credited: false, orderId: ORDER_ID, status: 1 };
    });

    await assert.rejects(mock.wallet.recharge('pack_10'), function (error) {
        assert.equal(error.paymentFailed, true);
        assert.equal(error.paymentPending, undefined);
        assert.equal(error.refundInitiated, true);
        assert.equal(error.orderId, ORDER_ID);
        assert.match(error.message, /充值失败/);
        assert.match(error.message, /自动发起退款/);
        return true;
    });
    assert.equal(mock.createCalls, 1);
    assert.equal(mock.confirmCalls, 6);
    assert.equal(mock.refundCalls, 1);
    assert.equal(mock.storage.has(PENDING_ORDER_KEY), false);

    // 失败后不应残留待确认订单，用户可立即重新发起充值。
    const retry = mockWallet(t, function () {
        return { paid: true, credited: true, orderId: ORDER_ID, addedCoins: 10, balance: 10 };
    });
    const result = await retry.wallet.recharge('pack_10');
    assert.equal(result.credited, true);
    assert.equal(retry.refundCalls, 0);
});

test('asks user to contact support when the refund endpoint is unavailable', async function (t) {
    const originalSetTimeout = global.setTimeout;
    global.setTimeout = function (callback) {
        queueMicrotask(callback);
        return 0;
    };
    t.after(function () {
        global.setTimeout = originalSetTimeout;
    });
    const mock = mockWallet(t, function () {
        return { paid: true, credited: false, orderId: ORDER_ID, status: 1 };
    }, undefined, 'success', { ok: false, statusCode: 404, message: 'not found' });

    await assert.rejects(mock.wallet.recharge('pack_10'), function (error) {
        assert.equal(error.paymentFailed, true);
        assert.equal(error.refundInitiated, false);
        assert.match(error.message, /联系客服处理退款/);
        return true;
    });
    assert.equal(mock.refundCalls, 1);
    assert.equal(mock.storage.has(PENDING_ORDER_KEY), false);
});

test('does not request a refund when the user cancels payment', async function (t) {
    const mock = mockWallet(t, function () {
        return { paid: false, credited: false, orderId: ORDER_ID, status: 1 };
    }, undefined, 'cancel');

    await assert.rejects(mock.wallet.recharge('pack_10'), function (error) {
        assert.equal(error.cancelled, true);
        return true;
    });
    assert.equal(mock.refundCalls, 0);
    assert.equal(mock.confirmCalls, 0);
});

test('treats pay_sig failure as a config error instead of an unresolved payment', async function (t) {
    const mock = mockWallet(t, function () {
        return { paid: true, credited: true, orderId: ORDER_ID, addedCoins: 10, balance: 10 };
    }, undefined, 'sig');

    await assert.rejects(mock.wallet.recharge('pack_10'), function (error) {
        assert.equal(error.paymentPending, undefined);
        assert.equal(error.paymentConfigError, true);
        assert.match(error.message, /支付签名校验失败/);
        return true;
    });
    assert.equal(mock.confirmCalls, 0);
    assert.equal(mock.storage.has(PENDING_ORDER_KEY), false);
});

test('does not expose product publish diagnostics or leave a pending order', async function (t) {
    const mock = mockWallet(t, function () {
        return { paid: true, credited: true, orderId: ORDER_ID, addedCoins: 10, balance: 10 };
    }, undefined, 'product');

    await assert.rejects(mock.wallet.recharge('pack_10'), function (error) {
        assert.equal(error.paymentPending, undefined);
        assert.equal(error.paymentDetails, undefined);
        assert.equal(error.cancelled, false);
        assert.match(error.message, /充值暂不可用/);
        assert.doesNotMatch(error.message, /OfferID|AppID|PRODUCT_ID_NOT_PUBLISH/);
        return true;
    });
    assert.equal(mock.confirmCalls, 0);
    assert.equal(mock.storage.has(PENDING_ORDER_KEY), false);
});

test('requests a refund even when backend confirm fails with pay_sig after payment', async function (t) {
    const originalSetTimeout = global.setTimeout;
    global.setTimeout = function (callback) {
        queueMicrotask(callback);
        return 0;
    };
    t.after(function () {
        global.setTimeout = originalSetTimeout;
    });
    const mock = mockWallet(t, function () {
        throw new Error('支付签名(pay_sig)校验失败 rid: 6b2b2895');
    });

    await assert.rejects(mock.wallet.recharge('pack_10'), function (error) {
        assert.equal(error.paymentFailed, true);
        assert.equal(error.refundInitiated, true);
        assert.match(error.message, /充值失败/);
        return true;
    });
    assert.equal(mock.refundCalls, 1);
    assert.equal(mock.storage.has(PENDING_ORDER_KEY), false);
});

test('recharge failure modal offers one-click refund and immediate retry', async function (t) {
    const fs = require('node:fs');
    const path = require('node:path');
    const vm = require('node:vm');
    const modals = [];
    const refundCalls = [];
    let rechargeAttempts = 0;
    const mocks = {
        auth: { isSignedIn: () => true, getAuthToken: () => 'token', signOut() {} },
        wallet: {
            recharge: async () => {
                rechargeAttempts += 1;
                throw Object.assign(new Error('充值失败，星币未到账，请联系客服处理退款。订单号：rc3'), {
                    paymentFailed: true, refundInitiated: false, orderId: 'rc3',
                });
            },
            requestRefund: async orderId => { refundCalls.push(orderId); return { ok: true, refunded: true }; },
        },
        'login-flow': { redirectToLogin() {} },
    };
    let page;
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'pages', 'recharge', 'recharge.js'), 'utf8'), {
        Page(def) { page = def; },
        require(id) { return mocks[path.basename(id)] || {}; },
        wx: {
            showModal(options) { modals.push(options); },
            showLoading() {}, hideLoading() {}, showToast() {},
        },
    });
    page.setData = patch => Object.assign(page.data, patch);
    page.data.loading = false;
    page.loadWallet = async () => {};

    await page.onRecharge();
    assert.equal(modals[0].title, '充值失败');
    assert.equal(modals[0].confirmText, '一键退款');
    assert.equal(modals[0].cancelText, '重新充值');
    await modals[0].success({ confirm: true });
    assert.deepEqual(refundCalls, ['rc3']);
    assert.equal(modals[1].title, '退款已发起');
    await modals[0].success({ confirm: false });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(rechargeAttempts, 2, 'cancel should retry recharge immediately');
});

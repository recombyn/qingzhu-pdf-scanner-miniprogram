const assert = require('node:assert/strict');
const { test } = require('node:test');

const SESSION_KEY = 'qingzhu_pdf_wechat_login_v3';
const PENDING_ORDER_KEY = 'qingzhu_pdf_pending_recharge_order_v1:test-user';
const ORDER_ID = '202612221234567890';

function mockWallet(t, confirmResponse, systemInfo) {
    const previousWx = global.wx;
    const previousGetApp = global.getApp;
    const storage = new Map([[SESSION_KEY, {
        loggedIn: true,
        authToken: 'auth-token',
        profile: { userId: 'test-user' },
    }]]);
    let createCalls = 0;
    let confirmCalls = 0;
    const modalCalls = [];
    const modulePath = require.resolve('../utils/wallet');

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
            options.fail({
                errCode: -15006,
                errMsg: 'requestVirtualPayment:fail pay_sig check failed',
            });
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
            throw new Error('Unexpected wallet request: ' + requestUrl.pathname);
        },
    };
    delete require.cache[modulePath];
    const wallet = require('../utils/wallet');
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

test('reconciles the created order after the payment SDK reports failure', async function (t) {
    const mock = mockWallet(t, function () {
        return { paid: true, credited: true, orderId: ORDER_ID, addedCoins: 10, balance: 10 };
    });

    const result = await mock.wallet.recharge('pack_10');

    assert.equal(result.credited, true);
    assert.equal(mock.createCalls, 1);
    assert.equal(mock.confirmCalls, 1);
    assert.equal(mock.storage.has(PENDING_ORDER_KEY), false);
});

test('reconciles a stored payment order before loading the wallet', async function (t) {
    const mock = mockWallet(t, function () {
        return { paid: true, credited: true, orderId: ORDER_ID, addedCoins: 10, balance: 10 };
    });
    mock.storage.set(PENDING_ORDER_KEY, ORDER_ID);

    const wallet = await mock.wallet.getWallet();

    assert.equal(wallet.balance, 10);
    assert.equal(mock.createCalls, 0);
    assert.equal(mock.confirmCalls, 1);
    assert.equal(mock.storage.has(PENDING_ORDER_KEY), false);
});

test('blocks duplicate orders until an unconfirmed recharge is reconciled', async function (t) {
    const originalSetTimeout = global.setTimeout;
    global.setTimeout = function (callback) {
        queueMicrotask(callback);
        return 0;
    };
    t.after(function () {
        global.setTimeout = originalSetTimeout;
    });
    const mock = mockWallet(t, function (confirmCalls) {
        return confirmCalls <= 6
            ? { paid: false, credited: false, orderId: ORDER_ID, status: 1 }
            : { paid: true, credited: true, orderId: ORDER_ID, addedCoins: 10, balance: 10 };
    });

    await assert.rejects(mock.wallet.recharge('pack_10'), function (error) {
        assert.equal(error.paymentPending, true);
        assert.equal(error.orderId, ORDER_ID);
        assert.match(error.message, /勿重复充值/);
        return true;
    });
    assert.equal(mock.createCalls, 1);
    assert.equal(mock.confirmCalls, 6);
    assert.equal(mock.storage.get(PENDING_ORDER_KEY), ORDER_ID);

    const result = await mock.wallet.recharge('pack_10');

    assert.equal(result.credited, true);
    assert.equal(mock.createCalls, 1);
    assert.equal(mock.confirmCalls, 7);
    assert.equal(mock.storage.has(PENDING_ORDER_KEY), false);
});

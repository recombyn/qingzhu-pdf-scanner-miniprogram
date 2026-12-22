const auth = require('./auth');
const config = require('./config');

const PENDING_RECHARGE_ORDER_KEY = 'qingzhu_pdf_pending_recharge_order_v1';

const PDF_OPERATION_COINS = {
    'pdf-scan': 0,
    'pdf-merge': 0,
    'pdf-convert': 2,
    'pdf-dewarp': 2,
    'pdf-ocr': 5,
    'pdf-cad': 5,
};

function apiBase() {
    return String(config.PDF_API_BASE || '').trim().replace(/\/+$/, '');
}

function classifyPdfMode(mode, duhuiOptions) {
    const key = String(mode || '');
    if (key === 'merge') return { operation: 'pdf-merge', coins: PDF_OPERATION_COINS['pdf-merge'] };
    if (key === 'scan') return { operation: 'pdf-scan', coins: PDF_OPERATION_COINS['pdf-scan'] };
    if (key === 'pdf-cad' || key === 'cad-pdf') return { operation: 'pdf-cad', coins: PDF_OPERATION_COINS['pdf-cad'] };
    if (key === 'ocr' || key === 'ocr-excel') return { operation: 'pdf-ocr', coins: PDF_OPERATION_COINS['pdf-ocr'] };
    const ocrMode = String(duhuiOptions && duhuiOptions.ocrMode || '').toLowerCase();
    if (ocrMode && ocrMode !== 'off') return { operation: 'pdf-ocr', coins: PDF_OPERATION_COINS['pdf-ocr'] };
    if (key === 'image-dewarp') return { operation: 'pdf-dewarp', coins: PDF_OPERATION_COINS['pdf-dewarp'] };
    return { operation: 'pdf-convert', coins: PDF_OPERATION_COINS['pdf-convert'] };
}

function httpRequest(method, path, data, header) {
    return new Promise(function (resolve, reject) {
        const base = apiBase();
        if (!base) {
            reject(new Error('星币服务地址尚未配置'));
            return;
        }
        wx.request({
            url: base + path,
            method,
            header,
            data: data || {},
            timeout: 20000,
            success(result) {
                const payload = result.data && typeof result.data === 'object' ? result.data : {};
                if (result.statusCode >= 200 && result.statusCode < 300 && payload.ok) {
                    resolve(payload);
                    return;
                }
                const err = new Error(payload.message || '星币服务暂时不可用');
                err.statusCode = result.statusCode;
                err.code = payload.code || '';
                err.requiredCoins = payload.requiredCoins;
                err.balance = payload.balance;
                err.shortfall = payload.shortfall;
                reject(err);
            },
            fail() {
                reject(new Error('星币服务暂时无法连接，请检查网络'));
            },
        });
    });
}

function request(method, path, data, requireAuth) {
    const token = auth.getAuthToken();
    if (requireAuth && !token) {
        const err = new Error('请先登录后使用星币服务');
        err.statusCode = 401;
        err.code = 'LOGIN_REQUIRED';
        return Promise.reject(err);
    }
    const header = { 'content-type': 'application/json' };
    if (token) header.Authorization = 'Bearer ' + token;

    const app = typeof getApp === 'function' ? getApp() : null;
    if (app && typeof app.callCloudContainer === 'function'
        && config.CLOUD_RUN_ENV_ID && config.CLOUD_RUN_SERVICE_NAME) {
        return app.callCloudContainer({
            path,
            method,
            header,
            data: data || {},
            timeout: 20000,
        }).then(function (result) {
            const payload = result && result.data && typeof result.data === 'object' ? result.data : {};
            if (Number(result && result.statusCode) >= 200 && Number(result && result.statusCode) < 300 && payload.ok) {
                return payload;
            }
            const err = new Error(payload.message || '星币服务暂时不可用');
            err.statusCode = Number(result && result.statusCode) || 500;
            err.code = payload.code || '';
            err.requiredCoins = payload.requiredCoins;
            err.balance = payload.balance;
            err.shortfall = payload.shortfall;
            throw err;
        }).catch(function (cloudError) {
            if (cloudError && cloudError.statusCode) throw cloudError;
            return httpRequest(method, path, data, header);
        });
    }
    return httpRequest(method, path, data, header);
}

function getWallet() {
    return reconcilePendingRecharge().then(function () {
        return request('GET', '/api/v1/wallet', {}, true);
    }).then(function (payload) {
        const w = payload.wallet || {};
        if (typeof auth.updateWalletCache === 'function') {
            auth.updateWalletCache({
                starCoins: w.balance,
                canClaimWelcomeBonus: w.canClaimWelcomeBonus,
                welcomeBonusCoins: w.welcomeBonusCoins,
            });
        }
        return w;
    });
}

function claimWelcomeBonus() {
    return request('POST', '/api/v1/wallet/claim-welcome', {}, true).then(function (payload) {
        if (typeof auth.updateWalletCache === 'function') {
            auth.updateWalletCache({
                starCoins: payload.balance,
                canClaimWelcomeBonus: false,
                welcomeBonusCoins: payload.welcomeBonusCoins,
            });
        }
        return payload;
    });
}

function getLedgerPage(options) {
    const opts = options || {};
    const page = Math.max(1, Number(opts.page || 1));
    const pageSize = Math.max(1, Math.min(200, Number(opts.pageSize || 30)));
    const type = String(opts.type || 'all');
    const query = '?page=' + encodeURIComponent(String(page))
        + '&pageSize=' + encodeURIComponent(String(pageSize))
        + '&type=' + encodeURIComponent(type);
    return request('GET', '/api/v1/wallet/ledger' + query, {}, true);
}

function composeLedgerPdf(pages, fileName) {
    return request('POST', '/api/v1/wallet/ledger/pdf', {
        pages,
        fileName: fileName || '青竹工具集-星币明细.pdf',
    }, true);
}

function getQuote(operation, quantity) {
    const query = '?operation=' + encodeURIComponent(String(operation || 'pdf-convert'))
        + '&quantity=' + encodeURIComponent(String(Math.max(1, Number(quantity || 1))));
    return request('GET', '/api/v1/wallet/quote' + query, {}, false).then(function (payload) {
        return payload.quote;
    });
}

function getWechatLoginCode() {
    return new Promise(function (resolve, reject) {
        wx.login({
            success(res) {
                if (res && res.code) resolve(res.code);
                else reject(new Error('获取微信登录凭证失败'));
            },
            fail() { reject(new Error('微信登录失败，请重试')); },
        });
    });
}

function wait(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
}

function confirmRechargeWithRetry(orderId, attempts) {
    const maxAttempts = Math.max(1, Number(attempts || 6));
    let count = 0;
    function step() {
        return request('POST', '/api/v1/wallet/recharges/' + encodeURIComponent(orderId) + '/confirm', {}, true)
            .then(function (res) {
                if (res && res.credited) return res;
                count += 1;
                if (count >= maxAttempts) return res;
                return wait(1000).then(step);
            })
            .catch(function (err) {
                count += 1;
                if (count >= maxAttempts || (err && err.statusCode && err.statusCode < 500)) throw err;
                return wait(1000).then(step);
            });
    }
    return step();
}

function getPendingRechargeStorageKey() {
    const user = auth.getCachedUser();
    const userId = String(user && user.id || '').trim();
    return PENDING_RECHARGE_ORDER_KEY + (userId ? ':' + userId : '');
}

function getPendingRechargeOrderId() {
    return String(wx.getStorageSync(getPendingRechargeStorageKey()) || '').trim();
}

function clearPendingRechargeOrder(orderId) {
    const key = getPendingRechargeStorageKey();
    if (String(wx.getStorageSync(key) || '').trim() === String(orderId || '').trim()) {
        wx.removeStorageSync(key);
    }
}

function createPendingRechargeError(orderId, cause) {
    const details = [];
    if (cause && cause.message) details.push('支付提示：' + cause.message);
    if (cause && cause.status !== undefined) details.push('微信订单状态：' + cause.status);
    const message = '支付结果待核实，请勿重复充值。订单号：' + orderId
        + (details.length ? '\n' + details.join('\n') : '');
    const error = new Error(message);
    error.paymentPending = true;
    error.orderId = orderId;
    if (cause && cause.paymentDetails) {
        error.paymentDetails = message + '\n\n' + cause.paymentDetails;
    }
    return error;
}

function confirmRechargeOrder(orderId, attempts) {
    return confirmRechargeWithRetry(orderId, attempts).then(function (result) {
        const status = Number(result && result.status);
        if (result && result.credited) {
            clearPendingRechargeOrder(orderId);
        } else if (status === 6 || status === 8) {
            clearPendingRechargeOrder(orderId);
        }
        return result;
    }).catch(function (error) {
        if (error && error.paymentPending) throw error;
        throw createPendingRechargeError(orderId, error);
    });
}

function reconcilePendingRecharge() {
    const orderId = getPendingRechargeOrderId();
    if (!orderId) return Promise.resolve(null);
    return confirmRechargeOrder(orderId, 1).then(function (result) {
        const status = Number(result && result.status);
        if (result && result.credited) return result;
        if (status === 6 || status === 8) return result;
        throw createPendingRechargeError(orderId, result);
    });
}

function createRechargeOrder(packId) {
    let createdOrder = null;
    let paymentError = null;
    return getWechatLoginCode()
        .then(function (code) {
            return request('POST', '/api/v1/wallet/recharges', { packId, code }, true);
        })
        .then(function (order) {
            if (!order || !order.orderId) {
                throw new Error('充值服务未返回订单号，未能安全发起支付');
            }
            createdOrder = order;
            wx.setStorageSync(getPendingRechargeStorageKey(), String(order.orderId));
            return new Promise(function (resolve) {
                wx.requestVirtualPayment({
                    signData: order.signData,
                    paySig: order.paySig,
                    signature: order.signature,
                    mode: order.mode,
                    success() { resolve(); },
                    fail(error) {
                        const msg = String(error && error.errMsg || '');
                        const cancelled = Number(error && error.errCode) === -2 || /cancel/i.test(msg);
                        const payError = new Error(cancelled ? '已取消充值' : (msg || '充值失败，请稍后重试'));
                        if (!cancelled && /PRODUCT_ID_NOT_PUBLISH/i.test(msg)) {
                            payError.message = '微信未找到已发布的充值道具';
                            let account = {};
                            let params = {};
                            try { account = wx.getAccountInfoSync().miniProgram || {}; } catch (_) {}
                            try { params = JSON.parse(order.signData) || {}; } catch (_) {}
                            // 仅取公开配置，禁止输出完整订单、登录码和签名。
                            const details = [
                                'PRODUCT_ID_NOT_PUBLISH',
                                '错误码 ' + (error.errCode == null ? '未知' : error.errCode),
                                'AppID ' + (account.appId || config.WECHAT_APPID),
                                'OfferID ' + (params.offerId || '缺失'),
                                '道具 ' + (params.productId || '缺失'),
                                '环境 ' + (params.env === 0 ? '正式 (0)' : params.env === 1 ? '沙箱 (1)' : '未知'),
                                '单价 ' + (params.goodsPrice == null ? '缺失' : params.goodsPrice + ' 分'),
                            ].join('\n');
                            console.error('[wallet] ' + details);
                            if (account.envVersion === 'develop' || account.envVersion === 'trial') {
                                payError.paymentDetails = details;
                            }
                        }
                        payError.cancelled = cancelled;
                        paymentError = payError;
                        resolve();
                    },
                });
            });
        })
        .then(function () {
            return confirmRechargeOrder(createdOrder.orderId, 6).then(function (result) {
                if (result && result.credited) return result;
                if (paymentError && paymentError.cancelled) {
                    clearPendingRechargeOrder(createdOrder.orderId);
                    throw paymentError;
                }
                if (result && (Number(result.status) === 6 || Number(result.status) === 8)) {
                    const terminalError = new Error('充值订单已关闭或退款，请先核对微信账单。订单号：' + createdOrder.orderId);
                    terminalError.paymentTerminal = true;
                    throw terminalError;
                }
                throw createPendingRechargeError(createdOrder.orderId, paymentError || result);
            });
        })
        .catch(function (error) {
            if (!createdOrder || (error && (error.paymentPending || error.paymentTerminal || error.cancelled))) {
                throw error;
            }
            throw createPendingRechargeError(createdOrder.orderId, error);
        });
}

function supportsIosVirtualPayment() {
    const systemInfo = wx.getSystemInfoSync();
    if (systemInfo.platform !== 'ios') return true;

    const version = String(systemInfo.version || '').split('.').map(Number);
    const minimumVersion = [8, 0, 68];
    let supported = true;
    for (let index = 0; index < minimumVersion.length; index += 1) {
        const currentPart = version[index] || 0;
        if (currentPart > minimumVersion[index]) return true;
        if (currentPart < minimumVersion[index]) {
            supported = false;
            break;
        }
    }
    if (supported) return true;
    wx.showModal({
        title: '提示',
        content: '请将微信更新至最新版后再进行支付',
        showCancel: false,
    });
    return false;
}

function recharge(packId) {
    const pendingOrderId = getPendingRechargeOrderId();
    if (pendingOrderId) {
        return confirmRechargeOrder(pendingOrderId, 6).then(function (result) {
            if (result && result.credited) return result;
            if (result && (Number(result.status) === 6 || Number(result.status) === 8)) {
                return createRechargeOrder(packId);
            }
            throw createPendingRechargeError(pendingOrderId, result);
        });
    }
    if (typeof wx.requestVirtualPayment !== 'function') {
        return Promise.reject(new Error('当前微信版本不支持星币充值，请升级微信'));
    }
    if (!supportsIosVirtualPayment()) {
        const error = new Error('请将微信更新至最新版后再进行支付');
        error.cancelled = true;
        return Promise.reject(error);
    }
    return createRechargeOrder(packId);
}

function promptInsufficientCoins(info) {
    const required = Number(info && info.requiredCoins || 0);
    const balance = Number(info && info.balance || 0);
    return new Promise(function (resolve) {
        wx.showModal({
            title: '星币余额不足',
            content: '本次操作需要 ' + required + ' 星币，当前余额 ' + balance + ' 星币。',
            confirmText: '去充值',
            cancelText: '取消',
            success(res) {
                if (res && res.confirm) {
                    wx.navigateTo({ url: '/pages/recharge/recharge' });
                }
                resolve(!!(res && res.confirm));
            },
            fail() { resolve(false); },
        });
    });
}

async function ensureSufficientCoins(operation) {
    const op = String(operation || 'pdf-convert');
    const localCost = Object.prototype.hasOwnProperty.call(PDF_OPERATION_COINS, op)
        ? PDF_OPERATION_COINS[op]
        : 2;
    if (localCost <= 0) {
        return { ok: true, coins: 0, balance: 0 };
    }
    try {
        const quote = await getQuote(op, 1);
        const required = Number(quote && quote.coins !== undefined ? quote.coins : localCost);
        const balance = Number(quote && quote.balance || 0);
        if (required > 0 && balance < required) {
            await promptInsufficientCoins({ requiredCoins: required, balance });
            return { ok: false, insufficient: true, coins: required, balance };
        }
        return { ok: true, coins: required, balance };
    } catch (error) {
        if (error && error.code === 'INSUFFICIENT_STAR_COINS') {
            await promptInsufficientCoins(error);
            return { ok: false, insufficient: true };
        }
        // 报价接口暂时波动时交给服务端原子扣费接口做最终校验
        return { ok: true, coins: localCost, balance: 0 };
    }
}

function copyRechargeOrder(event) {
    const orderId = event.currentTarget.dataset.orderId;
    if (!orderId) return;
    wx.setClipboardData({
        data: orderId,
        fail() { wx.showToast({ title: '订单号复制失败，请重试', icon: 'none' }); },
    });
}

module.exports = {
    copyRechargeOrder,
    PDF_OPERATION_COINS,
    classifyPdfMode,
    getWallet,
    getLedgerPage,
    composeLedgerPdf,
    claimWelcomeBonus,
    getQuote,
    recharge,
    promptInsufficientCoins,
    ensureSufficientCoins,
};

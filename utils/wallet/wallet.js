const auth = require('../core/auth');
const config = require('../core/config');
const apiBase = config.apiBase;

// 微信虚拟支付在拉起支付/查单前就会拒绝的明确错误，不会产生扣款，直接按配置失败处理。
const PRE_PAYMENT_ERROR_CODES = new Set([
    -2, -4, -15001, -15004, -15005, -15006, -15007,
    -15009, -15010, -15011, -15013, -15014, -15016,
    -15018, -15019, -15020, -15021,
]);

function paymentErrorText(error) {
    return String(error && (error.errMsg || error.message) || '');
}

function isPrePaymentFailure(error) {
    const code = Number(error && error.errCode);
    const text = paymentErrorText(error);
    if (Number.isFinite(code) && PRE_PAYMENT_ERROR_CODES.has(code)) return true;
    return /cancel|PAY_SIG_INVALID|pay_sig|PRODUCT_ID_NOT_PUBLISH|COIN_OR_PRODUCT_ID_CREATED_IN_RECENTLY|signature|签名/i.test(text);
}

function describePaymentFailure(error) {
    const code = Number(error && error.errCode);
    const text = paymentErrorText(error);
    if (code === -2 || /cancel/i.test(text)) return '已取消充值';
    if (code === -15006 || /pay_sig|PAY_SIG_INVALID|支付签名/i.test(text)) return '支付签名校验失败，请稍后重试';
    if (code === -15005 || /signature/i.test(text)) return '支付验证失败，请稍后重试';
    if (code === -15007) return '登录状态已过期，请重新登录后再试';
    if (code === -15010 || /PRODUCT_ID_NOT_PUBLISH/i.test(text)) return '充值暂不可用，请稍后再试';
    if (code === -15014 || /COIN_OR_PRODUCT_ID_CREATED_IN_RECENTLY/i.test(text)) return '充值道具正在生效中，请稍后再试';
    if (code === -15013) return '充值金额配置异常，请联系客服';
    if (code === -15020 || code === -15021) return '操作过于频繁，请稍后再试';
    return '充值失败，请稍后重试';
}

const PDF_OPERATION_COINS = {
    'pdf-scan': 0,
    'pdf-merge': 0,
    'pdf-convert': 2,
    'pdf-dewarp': 2,
    'pdf-ocr': 3,
    'pdf-cad': 5,
};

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
                err.orderId = payload.orderId || '';
                err.wxOrderId = payload.wxOrderId || '';
                err.wxpayOrderId = payload.wxpayOrderId || '';
                err.channelOrderId = payload.channelOrderId || '';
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
            err.orderId = payload.orderId || '';
            err.wxOrderId = payload.wxOrderId || '';
            err.wxpayOrderId = payload.wxpayOrderId || '';
            err.channelOrderId = payload.channelOrderId || '';
            throw err;
        }).catch(function (cloudError) {
            if (cloudError && cloudError.statusCode) throw cloudError;
            return httpRequest(method, path, data, header);
        });
    }
    return httpRequest(method, path, data, header);
}

function getWallet() {
    return request('GET', '/api/v1/wallet', {}, true).then(function (payload) {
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

function claimAdReward() {
    return request('POST', '/api/v1/wallet/claim-ad-reward', {}, true).then(function (payload) {
        if (typeof auth.updateWalletCache === 'function') {
            auth.updateWalletCache({
                starCoins: payload.balance,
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

// 虚拟支付退款必须走服务端 /xpay/refund_order（需 access_token 与 pay_sig），
// 客户端仅调用自有后端的退款接口；失败时把服务端原因与官方单号带回页面展示。
function requestRefund(orderId) {
    return request('POST', '/api/v1/wallet/recharges/' + encodeURIComponent(orderId) + '/refund', {}, true);
}

// 客服核对优先使用微信支付交易单号（wxpayOrderId），其次商户单号，最后退回内部订单号。
function officialOrderNo(source, fallback) {
    const value = source && (source.wxpayOrderId || source.channelOrderId || source.officialOrderId);
    return value ? String(value) : String(fallback || (source && source.orderId) || '');
}

function createRechargeFailureError(orderId, cause, refundResult) {
    const refundStarted = Boolean(refundResult && (
        refundResult.refunded || refundResult.refunding || refundResult.refundOrderId
    ));
    const displayNo = officialOrderNo(refundResult || cause, orderId);
    const message = refundStarted
        ? '充值失败，星币未到账，已自动发起退款，款项将原路退回。订单号：' + displayNo
        : '充值失败，星币未到账，请联系客服处理退款。订单号：' + displayNo;
    const error = new Error(message);
    error.paymentFailed = true;
    error.refundInitiated = refundStarted;
    error.orderId = orderId;
    error.officialOrderId = displayNo;
    ['wxOrderId', 'wxpayOrderId', 'channelOrderId'].forEach(function (field) {
        const value = (refundResult && refundResult[field]) || (cause && cause[field]);
        if (value) error[field] = value;
    });
    if (cause && cause.message) error.causeMessage = cause.message;
    return error;
}

function confirmRechargeOrder(orderId, attempts) {
    // 已走过 wx.requestVirtualPayment，即使后端查单报 pay_sig 等配置错误，
    // 用户也可能已实际扣款，因此一律按「未到账」交由上层发起退款。
    return confirmRechargeWithRetry(orderId, attempts).then(function (result) {
        if (result && result.credited) return result;
        const error = new Error('星币未到账');
        error.status = result && result.status;
        error.paid = Boolean(result && result.paid);
        error.wxOrderId = result && result.wxOrderId;
        error.wxpayOrderId = result && result.wxpayOrderId;
        error.channelOrderId = result && result.channelOrderId;
        throw error;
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
                        const prePayment = isPrePaymentFailure(error);
                        // 拉起支付前就被微信拒绝的错误不会产生扣款，直接按失败处理。
                        const payError = new Error(prePayment || cancelled
                            ? describePaymentFailure(error)
                            : (msg || '充值失败，请稍后重试'));
                        if (!cancelled && /PRODUCT_ID_NOT_PUBLISH/i.test(msg)) {
                            let account = {};
                            let params = {};
                            try {
                                account = wx.getAccountInfoSync().miniProgram || {};
                            } catch (accountError) {
                                // 取不到账号信息时使用默认 AppID，仅影响诊断日志
                            }
                            try {
                                params = JSON.parse(order.signData) || {};
                            } catch (parseError) {
                                // 支付签名不是 JSON 时留空，仅影响诊断日志
                            }
                            // 仅取公开配置，写入控制台供排查，正式版不把技术细节展示给普通用户。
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
                        payError.prePaymentFailure = prePayment || cancelled;
                        if (prePayment) payError.paymentConfigError = true;
                        paymentError = payError;
                        resolve();
                    },
                });
            });
        })
        .then(function () {
            if (paymentError && paymentError.prePaymentFailure) throw paymentError;
            // 支付成功但后端未确认到账：不再挂起「待核实」订单，直接按失败并发起退款。
            return confirmRechargeOrder(createdOrder.orderId, 6);
        })
        .catch(function (error) {
            if (!createdOrder) throw error;
            if (error && error.paymentConfigError) throw error;
            if (paymentError && paymentError.cancelled) throw paymentError;
            return requestRefund(createdOrder.orderId)
                .catch(function (refundError) {
                    console.error('[wallet] auto refund request failed:', createdOrder.orderId, refundError);
                    return null;
                })
                .then(function (refundResult) {
                    // 通知补发等场景下订单可能已实际到账，此时直接按充值成功处理。
                    if (refundResult && refundResult.credited) return refundResult;
                    throw createRechargeFailureError(createdOrder.orderId, error, refundResult);
                });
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
    claimAdReward,
    getQuote,
    recharge,
    requestRefund,
    officialOrderNo,
    promptInsufficientCoins,
    ensureSufficientCoins,
};

const config = require('./utils/core/config');

App({
    globalData: {
        pendingPages: [],
        scanSource: '',
        noticeDismissed: false,
        cloudContainer: null,
        loginSheetRequested: false,
        loginReturnTarget: null,
    },

    onLaunch() {
        this.checkForUpdate();
        this.ensureCloudContainer().catch(function (error) {
            console.error('[CloudRun] initialization failed', JSON.stringify({
                message: String((error && error.message) || error),
            }));
        });
    },

    checkForUpdate() {
        if (typeof wx === 'undefined' || typeof wx.getUpdateManager !== 'function') return;
        const updateManager = wx.getUpdateManager();
        if (!updateManager) return;
        updateManager.onUpdateReady(function () {
            wx.showModal({
                title: '更新提示',
                content: '新版本已准备好，是否重启应用？',
                success(res) {
                    if (res && res.confirm) {
                        updateManager.applyUpdate();
                    }
                },
            });
        });
        updateManager.onUpdateFailed(function () {
            console.warn('[Update] new version download failed');
        });
    },

    ensureCloudContainer() {
        if (this.globalData.cloudContainer) return this.globalData.cloudContainer;
        const app = this;
        const ready = new Promise(function (resolve, reject) {
            if (!config.CLOUD_RUN_ENV_ID || !config.CLOUD_RUN_SERVICE_NAME) {
                reject(new Error('云托管环境未配置'));
                return;
            }
            if (typeof wx === 'undefined' || !wx.cloud) {
                reject(new Error('当前基础库不支持微信云托管，请升级微信'));
                return;
            }
            let container = wx.cloud;
            let initialized;
            if (typeof wx.cloud.Cloud === 'function') {
                container = new wx.cloud.Cloud({
                    resourceAppid: config.CLOUD_RUN_RESOURCE_APPID || config.WECHAT_APPID,
                    resourceEnv: config.CLOUD_RUN_ENV_ID,
                });
                initialized = container.init();
            } else if (typeof wx.cloud.init === 'function') {
                initialized = wx.cloud.init({ env: config.CLOUD_RUN_ENV_ID });
            } else {
                reject(new Error('当前基础库不支持微信云托管调用'));
                return;
            }
            Promise.resolve(initialized).then(function () {
                resolve(container);
            }).catch(reject);
        });
        this.globalData.cloudContainer = ready;
        ready.catch(function () {
            if (app.globalData.cloudContainer === ready) app.globalData.cloudContainer = null;
        });
        return ready;
    },

    async callCloudContainer(options) {
        const container = await this.ensureCloudContainer();
        return container.callContainer({
            config: { env: config.CLOUD_RUN_ENV_ID },
            path: options.path,
            method: options.method || 'POST',
            header: Object.assign({
                'X-WX-SERVICE': config.CLOUD_RUN_SERVICE_NAME,
                'content-type': 'application/json',
            }, options.header || {}),
            data: options.data || {},
            dataType: 'json',
            timeout: options.timeout || 20000,
        });
    },
});

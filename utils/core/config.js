// 青竹PDF转换助手 · 业务配置
// 第三方 API 密钥（如腾讯云市场度慧全能转 SecretId/SecretKey）只能放在服务端环境变量中，绝不写入小程序端。

const WECHAT_APPID = 'wx2dfc7670fdf010aa';

// 与青竹证件照生成器共用同一个云托管后端服务与自定义域名。
const PDF_API_BASE = 'https://recombyn.com';
const CLOUD_RUN_RESOURCE_APPID = 'wx93579c884f88b5e4';
const CLOUD_RUN_ENV_ID = 'prod-d5gt8fgyk2960411a';
const CLOUD_RUN_SERVICE_NAME = 'express-h18w';

// 在微信公众平台创建广告位后填写。为空时开发阶段直接放行。
const REWARDED_AD_UNIT_ID = '';
const BANNER_AD_UNIT_ID = '';
// 可选：在微信公众平台申请「文件转换完成通知」订阅消息模板后填写模板 ID。
const CONVERT_NOTIFY_TEMPLATE_ID = 'cXrkboGQw3ex3x4Jpzt2nbt1u-q5j0P7j-aS-SHu_fg';

module.exports = {
    apiBase,
    WECHAT_APPID,
    PDF_API_BASE,
    CLOUD_RUN_RESOURCE_APPID,
    CLOUD_RUN_ENV_ID,
    CLOUD_RUN_SERVICE_NAME,
    REWARDED_AD_UNIT_ID,
    BANNER_AD_UNIT_ID,
    CONVERT_NOTIFY_TEMPLATE_ID,
    FREE_ACCESS_MODE: !REWARDED_AD_UNIT_ID,
    MAX_SCAN_PAGES: 30,
};

// 统一解析服务地址：去掉首尾空白与末尾斜杠，供各 API 模块共用。
function apiBase() {
    // 读取 module.exports 上的字段，便于测试或运行时覆盖配置。
    return String(module.exports.PDF_API_BASE || '').trim().replace(/\/+$/, '');
}


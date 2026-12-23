# 青竹PDF转换助手

原生微信小程序，参考青竹视频提取器和青竹证件照生成器的视觉体系。

品牌图标位于 `assets/images/qingzhu-pdf-logo.png`，可用于微信公众平台的小程序头像。

## 已实现

- 文档扫描每次选一张，预览页可继续添加。图片转 PDF 支持多选。默认一图一页，页面随图片比例和四边边距调整高度。切到 A4 拼页后按剩余空间自动分页。
- 原图、增强、灰度、黑白滤镜。
- 自动识别文档四角，支持微调、透视矫正、旋转、前后调序、删除和补拍。
- 生成多页 PDF，导出当前页 JPG，或将多页合成一张长图。
- PDF 上传后页面编辑，支持页面旋转、删除和重新排序。
- PDF 合并、按页码范围拆分、无损结构压缩。
- 本地文件记录、打开、分享和删除。
- 激励广告解锁导出和云 PDF 处理。未配置广告位时开发阶段直接放行。
- 原生 banner 广告组件，只有配置广告位后才渲染。

## 运行

1. 用微信开发者工具导入当前目录。
2. 在 `project.config.json` 中把 `touristappid` 换成自己的小程序 AppID。
3. 在 `utils/core/config.js` 配置广告位和服务地址。
4. 扫描功能使用青竹证件照项目的共享云托管服务。部署该项目的新版 Docker 镜像后，确保小程序的 request 合法域名包含 `PDF_API_BASE`。共享服务提供 `/api/v1/pdf/scan/correct`、`/api/v1/pdf/scan/long-image` 及支持 `options.scanSheets` 的 `/api/v1/pdf/convert`。

仅调试度慧转换时可运行本项目内的独立服务。

```powershell
cd server
npm install
npm start
```

服务默认监听 `127.0.0.1:8791`。正式发布时，把 `PDF_API_BASE` 改成已备案的公网 HTTPS 地址。

发布前还需在微信公众平台完成：

- 配置相机、相册、保存图片和文件选择相关隐私说明。
- 将正式 PDF 服务域名加入 `request` 合法域名。
- 在“流量主 → 广告位管理”填写激励广告和 banner 广告 ID。
- 用正式 AppID 替换 `project.config.json` 中的 `touristappid`。

## 目录结构

```
app.js / app.json / app.wxss      小程序入口与全局配置
pages/                            页面（home、tools、files、mine、settings、capture、editor、pdf、recharge、ledger、signature）
components/                       公共组件（文件操作面板、来源选择面板、广告、欢迎弹窗等）
utils/
  core/                           配置、登录、会话、个人资料、偏好、格式化等基础能力
  files/                          本地文件库、文件列表/预览/下载、扫描工程与转换队列
  pdf/                            PDF 服务客户端、工具注册表、转换参数与选项
  editor/                         编辑器手势换算与自定义印章存储
  wallet/                         星币钱包与订单接口
server/                           本地独立调试用的 PDF 转换服务（正式环境走共享云托管）
tests/                            Node 原生测试（node --test tests/*.test.js）
```

## 隐私与限制

- 边缘检测、滤镜与排版在手机上完成。矫正时原图与四角坐标发到共享云托管，长图与 PDF 使用排版后的图片。矫正和长图在内存中处理，生成的 PDF 沿用云端文档保存流程。
- 长图最多 30 页，图片合计不超过 40 MB。服务按比例缩小超长图片，输出最长 30000 像素。
- 合并、拆分和压缩 PDF 会临时上传到自部署服务，文件只在内存中处理，不写入磁盘。
- 单个 PDF 最大 25MB，合并后最多 300 页，一次最多拆分 50 份。
- 加密或损坏的 PDF 不支持。

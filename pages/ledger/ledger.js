const auth = require('../../utils/core/auth');
const wallet = require('../../utils/wallet/wallet');
const { pad, formatTime } = require('../../utils/core/format');

const FILTER_TABS = [
    { key: 'all', label: '全部' },
    { key: 'recharge', label: '充值' },
    { key: 'refund', label: '退款' },
    { key: 'bonus', label: '赠送' },
    { key: 'spend', label: '使用' },
];

// 明细类型：充值 / 退款 / 赠送 / 使用，一一对应服务端记录的 type 字段。
const TYPE_META = {
    recharge: { label: '充值', color: '#2F9E66' },
    refund: { label: '退款', color: '#3E6FB0' },
    bonus: { label: '赠送', color: '#D17A0E' },
    spend: { label: '使用', color: '#5F7167' },
};

const PAGE_SIZE = 30;
const EXPORT_ROWS_PER_PAGE = 18;

function skeletonRows(size) {
    const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
    const { windowWidth, windowHeight } = size || info;
    const bottom = info.safeArea ? Math.max(0, info.screenHeight - info.safeArea.bottom) : 0;
    // 页面上下留白 56、卡片内边距 30、筛选栏 68，明细行约 105rpx。
    const available = (windowHeight - bottom) * 750 / windowWidth - 154;
    const count = Math.max(1, Math.round(available / 105));
    return Array.from({ length: count }, (_, index) => index);
}

function formatRow(item) {
    const delta = Number(item.delta || 0);
    const giftDelta = Number(item.giftDelta || 0);
    const paidDelta = Number(item.paidDelta || 0);
    const type = item.type || '';
    const meta = TYPE_META[type] || { label: '充值', color: '#5F7167' };
    const isGift = type === 'bonus';
    let splitText = '';
    if (giftDelta !== 0 && paidDelta !== 0) {
        const gSign = giftDelta > 0 ? '+' : '';
        const pSign = paidDelta > 0 ? '+' : '';
        splitText = '赠 ' + gSign + giftDelta + ' / 充值 ' + pSign + paidDelta;
    }
    return {
        id: item.id,
        rechargeOrderId: item.rechargeOrderId || '',
        orderNo: wallet.officialOrderNo(item, item.wxOrderId || item.rechargeOrderId || ''),
        type,
        typeLabel: meta.label,
        typeColor: meta.color,
        title: item.title || '星币变动',
        appName: item.appName || '青竹工具集',
        timeText: formatTime(item.createdAt),
        delta,
        deltaText: (delta > 0 ? '+' : '') + delta + ' 星币',
        balanceAfter: Number(item.balanceAfter || 0),
        isGift,
        splitText,
    };
}

function truncateText(ctx, text, maxWidth) {
    const str = String(text || '');
    if (ctx.measureText(str).width <= maxWidth) return str;
    let lo = 0;
    let hi = str.length;
    while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        if (ctx.measureText(str.slice(0, mid) + '…').width <= maxWidth) lo = mid;
        else hi = mid - 1;
    }
    return str.slice(0, Math.max(1, lo)) + '…';
}

function drawWatermark(ctx, width, height, text) {
    ctx.save();
    ctx.fillStyle = 'rgba(73, 163, 115, 0.08)';
    ctx.font = '600 42px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const stepX = 340;
    const stepY = 260;
    for (let y = -height * 0.2; y < height * 1.2; y += stepY) {
        for (let x = -width * 0.2; x < width * 1.2; x += stepX) {
            ctx.save();
            ctx.translate(x + ((Math.round(y / stepY) % 2) * 140), y);
            ctx.rotate(-Math.PI / 6);
            ctx.fillText(text, 0, 0);
            ctx.restore();
        }
    }
    ctx.restore();
}

Page({
    onCopyRechargeOrder: wallet.copyRechargeOrder,
    data: {
        filterTabs: FILTER_TABS,
        activeType: 'all',
        skeletonRows: [],
        loading: true,
        loadingMore: false,
        refreshing: false,
        exporting: false,
        userId: '',
        balance: 0,
        paidBalance: 0,
        giftBalance: 0,
        totalRecharged: 0,
        totalSpent: 0,
        page: 1,
        total: 0,
        hasMore: false,
        pulling: false,
        items: [],
    },

    onLoad() {
        this.setData({ skeletonRows: skeletonRows() });
        this.fetchPage(1, true);
    },

    onResize(event) {
        this.setData({ skeletonRows: skeletonRows(event.size) });
    },

    onPullDownRefresh() {
        this.fetchPage(1, true).finally(function () {
            wx.stopPullDownRefresh();
        });
    },

    onPullStart() {
        if (!this.data.pulling) this.setData({ pulling: true });
    },

    onPullEnd() {
        if (this.data.pulling) this.setData({ pulling: false });
    },

    onRefresherRefresh() {
        this.setData({ refreshing: true });
        this.fetchPage(1, true).finally(() => {
            this.setData({ refreshing: false, pulling: false });
        });
    },

    onReachBottom() {
        if (this.data.loading || this.data.loadingMore || !this.data.hasMore) return;
        this.fetchPage(this.data.page + 1, false);
    },

    onSelectType(event) {
        const type = event && event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.type;
        if (!type || type === this.data.activeType) return;
        this.setData({ activeType: type, items: [], page: 1, hasMore: false, loading: true, loadingMore: false });
        this.fetchPage(1, true);
    },

    async fetchPage(pageNum, reset) {
        const requestId = this.requestId = (this.requestId || 0) + 1;
        if (!auth.isSignedIn()) {
            this.setData({ loading: false, loadingMore: false, items: [] });
            return;
        }
        this.setData(reset ? { loading: true, loadingMore: false } : { loadingMore: true });
        try {
            const res = await wallet.getLedgerPage({
                page: pageNum,
                pageSize: PAGE_SIZE,
                type: this.data.activeType,
            });
            if (requestId !== this.requestId) return;
            const mapped = (res.items || []).map(formatRow);
            const items = reset ? mapped : this.data.items.concat(mapped);
            this.setData({
                loading: false,
                loadingMore: false,
                userId: res.userId || this.data.userId,
                balance: Number(res.balance || 0),
                paidBalance: Number(res.paidBalance || 0),
                giftBalance: Number(res.giftBalance || 0),
                totalRecharged: Number(res.totalRecharged || 0),
                totalSpent: Number(res.totalSpent || 0),
                page: Number(res.page || pageNum),
                total: Number(res.total || items.length),
                hasMore: Boolean(res.hasMore),
                items,
            });
        } catch (error) {
            if (requestId !== this.requestId) return;
            this.setData({ loading: false, loadingMore: false });
            wx.showToast({
                title: error && error.message || '明细加载失败',
                icon: 'none',
            });
        }
    },

    getExportCanvas() {
        return new Promise((resolve, reject) => {
            wx.createSelectorQuery()
                .in(this)
                .select('#ledgerExportCanvas')
                .fields({ node: true, size: true })
                .exec((res) => {
                    const node = res && res[0] && res[0].node;
                    if (!node) reject(new Error('画布初始化失败'));
                    else resolve(node);
                });
        });
    },

    async renderStatementPage(canvas, rows, meta) {
        const width = 1190;
        const height = 1684;
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);

        // Top Qingzhu banner
        ctx.fillStyle = '#49A373';
        ctx.fillRect(0, 0, width, 16);

        ctx.fillStyle = '#14291E';
        ctx.font = 'bold 42px sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText('青竹工具集 · 星币账单明细', 64, 52);

        ctx.fillStyle = '#6D7E74';
        ctx.font = '24px sans-serif';
        ctx.fillText('导出时间：' + meta.exportedAt + '   账号：青竹用户 ' + (meta.userId || '-'), 64, 110);

        // Summary box on page 1
        let tableTop = 172;
        if (meta.pageIndex === 0) {
            ctx.fillStyle = '#F3F9F6';
            ctx.fillRect(64, 162, width - 128, 108);
            ctx.strokeStyle = '#DCECE3';
            ctx.lineWidth = 2;
            ctx.strokeRect(64, 162, width - 128, 108);

            const stats = [
                { label: '当前总余额', val: meta.balance + ' 星币' },
                { label: '充值余额 / 赠送余额', val: meta.paidBalance + ' / ' + meta.giftBalance },
                { label: '累计充值', val: '+' + meta.totalRecharged + ' 星币' },
                { label: '累计消费', val: '-' + meta.totalSpent + ' 星币' },
            ];
            const colW = (width - 128) / stats.length;
            stats.forEach(function (item, idx) {
                const cx = 64 + idx * colW + 24;
                ctx.fillStyle = '#73857B';
                ctx.font = '21px sans-serif';
                ctx.fillText(item.label, cx, 184);
                ctx.fillStyle = '#173224';
                ctx.font = 'bold 28px sans-serif';
                ctx.fillText(item.val, cx, 218);
            });
            tableTop = 304;
        }

        // Table header
        const cols = [
            { title: '时间', x: 64, w: 205, align: 'left' },
            { title: '来源小程序', x: 269, w: 215, align: 'left' },
            { title: '事项说明', x: 484, w: 360, align: 'left' },
            { title: '类型', x: 844, w: 96, align: 'center' },
            { title: '变动', x: 940, w: 112, align: 'right' },
            { title: '余额', x: 1052, w: 74, align: 'right' },
        ];
        const headerH = 54;
        ctx.fillStyle = '#EAF5EF';
        ctx.fillRect(64, tableTop, width - 128, headerH);
        ctx.fillStyle = '#255B3E';
        ctx.font = 'bold 23px sans-serif';
        ctx.textBaseline = 'middle';
        cols.forEach(function (col) {
            ctx.textAlign = col.align;
            const tx = col.align === 'right' ? (col.x + col.w - 10)
                : (col.align === 'center' ? (col.x + col.w / 2) : (col.x + 10));
            ctx.fillText(col.title, tx, tableTop + headerH / 2);
        });

        const rowH = 76;
        rows.forEach(function (row, idx) {
            const ry = tableTop + headerH + idx * rowH;
            if (idx % 2 === 1) {
                ctx.fillStyle = '#FAFDFB';
                ctx.fillRect(64, ry, width - 128, rowH);
            }
            ctx.strokeStyle = '#EDF3EF';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(64, ry + rowH);
            ctx.lineTo(width - 64, ry + rowH);
            ctx.stroke();

            ctx.font = '21px sans-serif';
            ctx.textBaseline = 'middle';
            const cy = ry + 26;

            ctx.fillStyle = '#6C7C73';
            ctx.textAlign = 'left';
            ctx.fillText(row.timeText, cols[0].x + 10, cy);

            ctx.fillStyle = '#337552';
            ctx.fillText(truncateText(ctx, row.appName, cols[1].w - 16), cols[1].x + 10, cy);

            ctx.fillStyle = '#22332A';
            ctx.fillText(truncateText(ctx, row.title, cols[2].w - 16), cols[2].x + 10, cy);

            ctx.fillStyle = row.typeColor || '#5F7167';
            ctx.textAlign = 'center';
            ctx.fillText(row.typeLabel || '充值', cols[3].x + cols[3].w / 2, cy);

            ctx.fillStyle = row.delta > 0 ? '#2F9E66' : '#2C3D34';
            ctx.font = 'bold 22px sans-serif';
            ctx.textAlign = 'right';
            ctx.fillText((row.delta > 0 ? '+' : '') + row.delta, cols[4].x + cols[4].w - 10, cy);

            ctx.fillStyle = '#6C7C73';
            ctx.font = '21px sans-serif';
            ctx.fillText(String(row.balanceAfter), cols[5].x + cols[5].w - 10, cy);

            if (row.orderNo) {
                ctx.fillStyle = '#8C9A92';
                ctx.font = '17px sans-serif';
                ctx.textAlign = 'left';
                ctx.fillText('单号：' + truncateText(ctx, row.orderNo, 1000), cols[0].x + 10, ry + 56);
            }
        });

        // Diagonal watermark across entire page
        drawWatermark(ctx, width, height, '青竹工具集');

        // Footer
        ctx.fillStyle = '#8C9A92';
        ctx.font = '21px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText(
            '第 ' + (meta.pageIndex + 1) + ' / ' + meta.totalPages + ' 页  ·  青竹工具集星币明细凭证',
            width / 2,
            height - 36
        );

        const tempPath = await new Promise(function (resolve, reject) {
            wx.canvasToTempFilePath({
                canvas,
                x: 0,
                y: 0,
                width,
                height,
                destWidth: width,
                destHeight: height,
                fileType: 'jpg',
                quality: 0.86,
                success(res) { resolve(res.tempFilePath); },
                fail() { reject(new Error('账单页面渲染失败')); },
            });
        });
        const base64 = await new Promise(function (resolve, reject) {
            wx.getFileSystemManager().readFile({
                filePath: tempPath,
                encoding: 'base64',
                success(res) { resolve(res.data); },
                fail() { reject(new Error('读取渲染图片失败')); },
            });
        });
        return base64;
    },

    async onExportPdf() {
        if (this.data.exporting || this.data.loading) return;
        this.setData({ exporting: true });
        wx.showLoading({ title: '正在生成账单 PDF', mask: true });
        try {
            const fullRes = await wallet.getLedgerPage({
                page: 1,
                pageSize: 200,
                type: this.data.activeType,
            });
            const allRows = (fullRes.items || []).map(formatRow);
            if (!allRows.length) {
                wx.hideLoading();
                wx.showToast({ title: '暂无明细可导出', icon: 'none' });
                return;
            }
            const canvas = await this.getExportCanvas();
            const chunks = [];
            const firstCap = 16;
            chunks.push(allRows.slice(0, firstCap));
            for (let offset = firstCap; offset < allRows.length; offset += EXPORT_ROWS_PER_PAGE) {
                chunks.push(allRows.slice(offset, offset + EXPORT_ROWS_PER_PAGE));
            }
            const exportedAt = formatTime(Date.now());
            const pageImages = [];
            for (let i = 0; i < chunks.length; i += 1) {
                const b64 = await this.renderStatementPage(canvas, chunks[i], {
                    pageIndex: i,
                    totalPages: chunks.length,
                    exportedAt,
                    userId: fullRes.userId || this.data.userId,
                    balance: Number(fullRes.balance || 0),
                    paidBalance: Number(fullRes.paidBalance || 0),
                    giftBalance: Number(fullRes.giftBalance || 0),
                    totalRecharged: Number(fullRes.totalRecharged || 0),
                    totalSpent: Number(fullRes.totalSpent || 0),
                });
                pageImages.push(b64);
            }
            const stamp = exportedAt.replace(/[\s:]/g, '-');
            const fileName = '青竹工具集-星币明细-' + stamp + '.pdf';
            const composed = await wallet.composeLedgerPdf(pageImages, fileName);
            const targetPath = wx.env.USER_DATA_PATH + '/' + fileName;
            await new Promise(function (resolve, reject) {
                wx.getFileSystemManager().writeFile({
                    filePath: targetPath,
                    data: composed.pdfBase64,
                    encoding: 'base64',
                    success: resolve,
                    fail() { reject(new Error('保存 PDF 文件失败')); },
                });
            });
            wx.hideLoading();
            wx.openDocument({
                filePath: targetPath,
                fileType: 'pdf',
                showMenu: true,
                fail() {
                    wx.showToast({ title: 'PDF 已生成，但暂无法直接打开', icon: 'none' });
                },
            });
        } catch (error) {
            wx.hideLoading();
            wx.showToast({
                title: error && error.message || '导出 PDF 失败，请重试',
                icon: 'none',
            });
        } finally {
            this.setData({ exporting: false });
        }
    },
});

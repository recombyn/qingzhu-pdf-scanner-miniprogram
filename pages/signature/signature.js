const stampStore = require('../../utils/editor/stamp-store');

Page({
    data: {
        colors: [
            { label: '黑', value: '#111815' },
            { label: '蓝', value: '#1E56B0' },
            { label: '红', value: '#D93025' },
        ],
        widths: [
            { label: '细', value: 3 },
            { label: '中', value: 5 },
            { label: '粗', value: 8 },
        ],
        color: '#111815',
        strokeWidth: 5,
        brushPanelOpen: false,
        strokes: [],
        redoStrokes: [],
        hasStroke: false,
        saving: false,
    },

    onReady() {
        this.initCanvas();
    },

    onNoop() {},

    onCancel() {
        wx.navigateBack({ fail() {} });
    },

    onToggleBrushPanel() {
        this.setData({ brushPanelOpen: !this.data.brushPanelOpen });
    },

    initCanvas() {
        wx.createSelectorQuery().select('#fullSignatureCanvas').fields({ node: true, size: true, rect: true }).exec(res => {
            const info = res && res[0];
            if (!info || !info.node) return;
            const dpr = (typeof wx.getWindowInfo === 'function' ? wx.getWindowInfo().pixelRatio : 2) || 2;
            const canvas = info.node;
            canvas.width = Math.round(info.width * dpr);
            canvas.height = Math.round(info.height * dpr);
            const ctx = canvas.getContext('2d');
            ctx.scale(dpr, dpr);
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            this.canvas = canvas;
            this.ctx = ctx;
            this.dpr = dpr;
            this.boardRect = { left: info.left, top: info.top, width: info.width, height: info.height };
        });
    },

    onSelectColor(event) {
        this.setData({ color: event.currentTarget.dataset.color, brushPanelOpen: false });
    },

    onSelectWidth(event) {
        this.setData({ strokeWidth: Number(event.currentTarget.dataset.width || 5), brushPanelOpen: false });
    },

    onTouchStart(event) {
        if (this.data.brushPanelOpen) this.setData({ brushPanelOpen: false });
        const touch = event.touches && event.touches[0];
        if (!touch || !this.ctx || !this.boardRect) return;
        const x = touch.clientX - this.boardRect.left;
        const y = touch.clientY - this.boardRect.top;
        this.activeStroke = {
            color: this.data.color,
            width: this.data.strokeWidth,
            points: [{ x, y }],
        };
        this.ctx.strokeStyle = this.activeStroke.color;
        this.ctx.lineWidth = this.activeStroke.width;
        this.ctx.beginPath();
        this.ctx.moveTo(x, y);
        this.ctx.lineTo(x + 0.1, y + 0.1);
        this.ctx.stroke();
        if (!this.data.hasStroke) this.setData({ hasStroke: true });
    },

    onTouchMove(event) {
        const touch = event.touches && event.touches[0];
        if (!touch || !this.ctx || !this.boardRect || !this.activeStroke) return;
        const x = touch.clientX - this.boardRect.left;
        const y = touch.clientY - this.boardRect.top;
        const pts = this.activeStroke.points;
        const prev = pts[pts.length - 1];
        const midX = (prev.x + x) / 2;
        const midY = (prev.y + y) / 2;
        this.ctx.quadraticCurveTo(prev.x, prev.y, midX, midY);
        this.ctx.stroke();
        pts.push({ x, y });
    },

    onTouchEnd() {
        if (!this.activeStroke) return;
        const nextStrokes = this.data.strokes.concat([this.activeStroke]);
        this.activeStroke = null;
        this.setData({ strokes: nextStrokes, redoStrokes: [], hasStroke: nextStrokes.length > 0 });
    },

    redrawAll(strokes) {
        if (!this.ctx || !this.boardRect) return;
        this.ctx.clearRect(0, 0, this.boardRect.width, this.boardRect.height);
        drawStrokesOnCtx(this.ctx, strokes);
    },

    onUndo() {
        if (!this.data.strokes.length) return;
        const removed = this.data.strokes[this.data.strokes.length - 1];
        const next = this.data.strokes.slice(0, -1);
        const nextRedo = this.data.redoStrokes.concat([removed]);
        this.redrawAll(next);
        this.setData({ strokes: next, redoStrokes: nextRedo, hasStroke: next.length > 0 });
    },

    onRedo() {
        if (!this.data.redoStrokes.length) return;
        const restored = this.data.redoStrokes[this.data.redoStrokes.length - 1];
        const nextRedo = this.data.redoStrokes.slice(0, -1);
        const next = this.data.strokes.concat([restored]);
        this.redrawAll(next);
        this.setData({ strokes: next, redoStrokes: nextRedo, hasStroke: next.length > 0 });
    },

    onClear() {
        if (this.ctx && this.boardRect) {
            this.ctx.clearRect(0, 0, this.boardRect.width, this.boardRect.height);
        }
        this.activeStroke = null;
        this.setData({ strokes: [], redoStrokes: [], hasStroke: false });
    },

    // 将横握手机书写的竖向笔画逆时针旋转 90° 扶正为水平签名并裁剪空白边缘
    exportUprightSignature() {
        return new Promise((resolve, reject) => {
            const rotatedStrokes = this.data.strokes.map(st => ({
                color: st.color,
                width: st.width,
                points: (st.points || []).map(pt => ({ x: pt.y, y: -pt.x })),
            }));
            let minX = Infinity;
            let minY = Infinity;
            let maxX = -Infinity;
            let maxY = -Infinity;
            let pad = 18;
            rotatedStrokes.forEach(st => {
                pad = Math.max(pad, (st.width || 5) * 2 + 12);
                st.points.forEach(pt => {
                    if (pt.x < minX) minX = pt.x;
                    if (pt.y < minY) minY = pt.y;
                    if (pt.x > maxX) maxX = pt.x;
                    if (pt.y > maxY) maxY = pt.y;
                });
            });
            if (!Number.isFinite(minX)) return reject(new Error('请先手写签名'));

            const logicalW = Math.max(80, Math.ceil(maxX - minX + pad * 2));
            const logicalH = Math.max(48, Math.ceil(maxY - minY + pad * 2));
            const scale = 2;
            const outW = Math.round(logicalW * scale);
            const outH = Math.round(logicalH * scale);

            const shifted = rotatedStrokes.map(st => ({
                color: st.color,
                width: st.width,
                points: st.points.map(pt => ({ x: pt.x - minX + pad, y: pt.y - minY + pad })),
            }));

            wx.createSelectorQuery().select('#exportSignatureCanvas').fields({ node: true }).exec(res => {
                const canvas = res && res[0] && res[0].node;
                if (!canvas) return reject(new Error('导出画布未就绪'));
                canvas.width = outW;
                canvas.height = outH;
                const ctx = canvas.getContext('2d');
                ctx.clearRect(0, 0, outW, outH);
                ctx.scale(scale, scale);
                ctx.lineCap = 'round';
                ctx.lineJoin = 'round';
                drawStrokesOnCtx(ctx, shifted);
                wx.canvasToTempFilePath({
                    canvas,
                    x: 0,
                    y: 0,
                    width: outW,
                    height: outH,
                    destWidth: outW,
                    destHeight: outH,
                    fileType: 'png',
                    success: r => resolve({ tempFilePath: r.tempFilePath, width: outW, height: outH }),
                    fail: reject,
                });
            });
        });
    },

    async onSave() {
        if (!this.data.hasStroke || this.data.saving) return;
        this.setData({ saving: true });
        try {
            const exported = await this.exportUprightSignature();
            const saved = await stampStore.saveStamp({
                name: '手写签名',
                kind: 'signature',
                tempFilePath: exported.tempFilePath,
                width: exported.width,
                height: exported.height,
            });
            const app = typeof getApp === 'function' ? getApp() : null;
            if (app && app.globalData) {
                app.globalData.justCreatedStamp = saved;
            }
            wx.showToast({ title: '签名已保存', icon: 'success' });
            setTimeout(() => {
                wx.navigateBack({ fail() {} });
            }, 300);
        } catch (error) {
            wx.showToast({ title: (error && error.message) || '保存失败，请重试', icon: 'none' });
        } finally {
            this.setData({ saving: false });
        }
    },
});

function drawStrokesOnCtx(ctx, strokes) {
    (strokes || []).forEach(st => {
        if (!st.points || !st.points.length) return;
        ctx.strokeStyle = st.color;
        ctx.lineWidth = st.width;
        ctx.beginPath();
        ctx.moveTo(st.points[0].x, st.points[0].y);
        for (let i = 1; i < st.points.length; i += 1) {
            const prev = st.points[i - 1];
            const cur = st.points[i];
            ctx.quadraticCurveTo(prev.x, prev.y, (prev.x + cur.x) / 2, (prev.y + cur.y) / 2);
        }
        const last = st.points[st.points.length - 1];
        ctx.lineTo(last.x + 0.1, last.y + 0.1);
        ctx.stroke();
    });
}

const stampStore = require('../../utils/stamp-store');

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
        strokes: [],
        hasStroke: false,
        saving: false,
    },

    onReady() {
        this.initCanvas();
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
        this.setData({ color: event.currentTarget.dataset.color });
    },

    onSelectWidth(event) {
        this.setData({ strokeWidth: Number(event.currentTarget.dataset.width || 5) });
    },

    onTouchStart(event) {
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
        this.setData({ strokes: nextStrokes, hasStroke: nextStrokes.length > 0 });
    },

    redrawAll(strokes) {
        if (!this.ctx || !this.boardRect) return;
        this.ctx.clearRect(0, 0, this.boardRect.width, this.boardRect.height);
        (strokes || []).forEach(st => {
            if (!st.points || !st.points.length) return;
            this.ctx.strokeStyle = st.color;
            this.ctx.lineWidth = st.width;
            this.ctx.beginPath();
            this.ctx.moveTo(st.points[0].x, st.points[0].y);
            for (let i = 1; i < st.points.length; i += 1) {
                const prev = st.points[i - 1];
                const cur = st.points[i];
                this.ctx.quadraticCurveTo(prev.x, prev.y, (prev.x + cur.x) / 2, (prev.y + cur.y) / 2);
            }
            const last = st.points[st.points.length - 1];
            this.ctx.lineTo(last.x + 0.1, last.y + 0.1);
            this.ctx.stroke();
        });
    },

    onUndo() {
        if (!this.data.strokes.length) return;
        const next = this.data.strokes.slice(0, -1);
        this.redrawAll(next);
        this.setData({ strokes: next, hasStroke: next.length > 0 });
    },

    onClear() {
        if (this.ctx && this.boardRect) {
            this.ctx.clearRect(0, 0, this.boardRect.width, this.boardRect.height);
        }
        this.activeStroke = null;
        this.setData({ strokes: [], hasStroke: false });
    },

    computeTrimBounds() {
        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;
        let pad = 16;
        this.data.strokes.forEach(st => {
            pad = Math.max(pad, (st.width || 5) * 2 + 10);
            (st.points || []).forEach(pt => {
                if (pt.x < minX) minX = pt.x;
                if (pt.y < minY) minY = pt.y;
                if (pt.x > maxX) maxX = pt.x;
                if (pt.y > maxY) maxY = pt.y;
            });
        });
        if (!Number.isFinite(minX) || !this.boardRect) {
            return { x: 0, y: 0, width: this.boardRect.width, height: this.boardRect.height };
        }
        const x = Math.max(0, Math.floor(minX - pad));
        const y = Math.max(0, Math.floor(minY - pad));
        const right = Math.min(this.boardRect.width, Math.ceil(maxX + pad));
        const bottom = Math.min(this.boardRect.height, Math.ceil(maxY + pad));
        return {
            x,
            y,
            width: Math.max(60, right - x),
            height: Math.max(40, bottom - y),
        };
    },

    async onSave() {
        if (!this.data.hasStroke || this.data.saving || !this.canvas) return;
        this.setData({ saving: true });
        try {
            const bounds = this.computeTrimBounds();
            const dpr = this.dpr || 2;
            const tempFilePath = await new Promise((resolve, reject) => {
                wx.canvasToTempFilePath({
                    canvas: this.canvas,
                    x: bounds.x,
                    y: bounds.y,
                    width: bounds.width,
                    height: bounds.height,
                    destWidth: Math.round(bounds.width * dpr),
                    destHeight: Math.round(bounds.height * dpr),
                    fileType: 'png',
                    success: r => resolve(r.tempFilePath),
                    fail: reject,
                });
            });
            const saved = await stampStore.saveStamp({
                name: '手写签名',
                kind: 'signature',
                tempFilePath,
                width: Math.round(bounds.width * dpr),
                height: Math.round(bounds.height * dpr),
            });
            const app = typeof getApp === 'function' ? getApp() : null;
            if (app && app.globalData) {
                app.globalData.justCreatedStamp = saved;
            }
            wx.showToast({ title: '签名已保存', icon: 'success' });
            setTimeout(() => {
                wx.navigateBack({ fail() {} });
            }, 320);
        } catch (error) {
            wx.showToast({ title: (error && error.message) || '保存失败，请重试', icon: 'none' });
        } finally {
            this.setData({ saving: false });
        }
    },
});

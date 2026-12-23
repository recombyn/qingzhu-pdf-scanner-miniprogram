const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

function imageBox(item, sheet) {
    return {
        xPct: item.x / sheet.width * 100, yPct: item.y / sheet.height * 100,
        wPct: item.width / sheet.width * 100, hPct: item.height / sheet.height * 100,
        angle: item.angle || 0,
    };
}

function boxStyle(box) {
    return 'left:' + box.xPct + '%;top:' + box.yPct + '%;width:' + box.wPct
        + '%;height:' + box.hPct + '%;transform:rotate(' + (box.angle || 0) + 'deg);--handle-angle:' + -(box.angle || 0) + 'deg;';
}

function transformBox(box, rect, start, point, action) {
    const x = box.xPct + box.wPct / 2;
    const y = box.yPct + box.hPct / 2;
    const cx = rect.left + x * rect.width / 100;
    const cy = rect.top + y * rect.height / 100;
    const dx = point.clientX - cx;
    const dy = point.clientY - cy;
    const sx = start.clientX - cx;
    const sy = start.clientY - cy;
    if (action === 'rotate') {
        const delta = Math.atan2(dy, dx) - Math.atan2(sy, sx);
        let angle = (box.angle || 0) + delta * 180 / Math.PI;
        const rightAngle = Math.round(angle / 90) * 90;
        if (Math.abs(angle - rightAngle) < 3) angle = rightAngle;
        return { ...box, angle: (angle + 720) % 360 };
    }
    const minScale = Math.min(1, 12 / Math.max(box.wPct, box.hPct));
    const maxScale = Math.max(1, 100 / Math.max(box.wPct, box.hPct));
    const scale = clamp(Math.hypot(dx, dy) / Math.max(1, Math.hypot(sx, sy)), minScale, maxScale);
    const wPct = box.wPct * scale;
    const hPct = box.hPct * scale;
    return { ...box, xPct: x - wPct / 2, yPct: y - hPct / 2, wPct, hPct };
}

function snapAxis(start, size, targets, threshold) {
    let best = threshold;
    let value = start;
    let guide = null;
    for (const [other, length] of targets) {
        for (const [edge, target] of [[0, other], [size / 2, other + length / 2],
            [size, other + length], [0, other + length], [size, other]]) {
            const delta = target - start - edge;
            if (Math.abs(delta) >= best) continue;
            best = Math.abs(delta);
            value = target - edge;
            guide = target;
        }
    }
    return { value, guide };
}

// Use the finger, not the moving box, to pick the destination. Gaps keep the last sheet.
function moveBox(drag, point, scrollDelta, sheets) {
    const { rects, sheetIdx, box, start } = drag;
    const original = rects[sheetIdx];
    const fingerY = point.clientY + scrollDelta;
    const hit = rects.findIndex(rect => fingerY >= rect.top && fingerY <= rect.top + rect.height);
    const target = hit === -1 ? drag.target : hit;
    const dest = rects[target];
    const cx = original.left + (box.xPct + box.wPct / 2) * original.width / 100 + point.clientX - start.clientX;
    const cy = original.top + (box.yPct + box.hPct / 2) * original.height / 100 + fingerY - start.clientY;
    const wPct = box.wPct * original.width / dest.width;
    const hPct = box.hPct * original.height / dest.height;
    let xPct = (cx - dest.left) / dest.width * 100 - wPct / 2;
    let yPct = (cy - dest.top) / dest.height * 100 - hPct / 2;
    const guides = { snapGuideV: '', snapGuideH: '', snapGuideSheet: target };
    if (!drag.uid && !box.angle && hit !== -1) {
        const sheet = sheets[target];
        const others = sheet.items.filter(item => item.index !== drag.index && !item.angle).map(item => imageBox(item, sheet));
        const x = snapAxis(xPct, wPct, others.map(b => [b.xPct, b.wPct]), 300 / dest.width);
        const y = snapAxis(yPct, hPct, others.map(b => [b.yPct, b.hPct]), 300 / dest.height);
        xPct = x.value;
        yPct = y.value;
        if (x.guide !== null) guides.snapGuideV = 'left:' + x.guide + '%;top:0;height:100%;';
        if (y.guide !== null) guides.snapGuideH = 'top:' + y.guide + '%;left:0;width:100%;';
    }
    // Keep the original touch node mounted until release, even when it crosses a page edge.
    const preview = {
        ...box,
        xPct: (dest.left - original.left + xPct * dest.width / 100) * 100 / original.width,
        yPct: (dest.top - original.top + yPct * dest.height / 100) * 100 / original.height,
    };
    const result = { ...box, wPct, hPct,
        xPct: clamp(xPct, -wPct / 2, 100 - wPct / 2),
        yPct: clamp(yPct, -hPct / 2, 100 - hPct / 2),
    };
    return { target, result, preview, guides };
}

function blankPage(id, ratio = 297 / 210) {
    return { id, isBlank: true, width: 1240, height: Math.round(1240 * ratio), sheetRatio: ratio,
        sourcePath: '', processedPath: '', filter: 'original', rotation: 0 };
}

// After a manual move, freeze the visible slots, including any vacated sheet.
function moveImage(pages, sheets, index, target, box) {
    const arranged = [];
    sheets.forEach((sheet, sheetIndex) => {
        const sheetGroup = 'sheet-' + sheetIndex;
        const sheetRatio = sheet.height / sheet.width;
        const members = sheet.items.filter(item => item.index !== index);
        if (sheetIndex === target) members.push({ index });
        if (!members.length) {
            const page = pages[sheet.first];
            arranged.push(page.isBlank ? page : blankPage('empty-' + Date.now() + '-' + sheetIndex, sheetRatio));
        }
        members.forEach(item => {
            arranged.push({ ...pages[item.index], sheetGroup, sheetRatio,
                canvasBox: item.index === index ? box : imageBox(item, sheet) });
        });
    });
    return arranged;
}

module.exports = { imageBox, boxStyle, transformBox, moveBox, blankPage, moveImage };

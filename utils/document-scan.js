// 四角顺序固定为左上、右上、右下、左下。坐标相对于原图，范围为 0 到 1。
const FULL = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];

function cross(a, b, c) {
    return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function validQuad(points) {
    return points.length === 4 && points.every((p, i) => {
        const next = points[(i + 1) % 4];
        return p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1
            && Math.hypot(next.x - p.x, next.y - p.y) >= 0.04
            && cross(p, next, points[(i + 2) % 4]) > 0.005;
    });
}

function moveHandle(points, index, edge, dx, dy) {
    const ids = edge ? [index, (index + 1) % 4] : [index];
    for (const id of ids) {
        const p = points[id];
        dx = Math.max(-p.x, Math.min(1 - p.x, dx));
        dy = Math.max(-p.y, Math.min(1 - p.y, dy));
    }
    const next = points.map((p, i) => ids.includes(i) ? { x: p.x + dx, y: p.y + dy } : p);
    return validQuad(next) ? next : null;
}

// 从连通区域的边界提取凸包，再按最小面积损失简化为四边形。
function fitQuad(points) {
    points.sort((a, b) => a.x - b.x || a.y - b.y);
    function outline(list) {
        const hull = [];
        for (const p of list) {
            while (hull.length >= 2 && cross(hull[hull.length - 2], hull[hull.length - 1], p) <= 0) hull.pop();
            hull.push(p);
        }
        hull.pop();
        return hull;
    }
    const hull = outline(points).concat(outline(points.reverse()));
    while (hull.length > 4) {
        const n = hull.length;
        let min = Infinity;
        let at = 0;
        for (let i = 0; i < n; i++) {
            const loss = cross(hull[(i + n - 1) % n], hull[i], hull[(i + 1) % n]);
            if (loss < min) { min = loss; at = i; }
        }
        hull.splice(at, 1);
    }
    if (!validQuad(hull)) return null;
    let first = 0;
    for (let i = 1; i < 4; i++) {
        if (hull[i].x + hull[i].y < hull[first].x + hull[first].y) first = i;
    }
    return hull.slice(first).concat(hull.slice(0, first));
}

function detectCorners({ data, width, height }) {
    const count = width * height;
    if (width < 12 || height < 12) return null;
    const gray = new Uint8Array(count);
    const hist = new Uint32Array(256);
    let sum = 0;
    for (let i = 0; i < count; i++) {
        const v = (77 * data[i * 4] + 150 * data[i * 4 + 1] + 29 * data[i * 4 + 2]) >> 8;
        hist[v]++;
        gray[i] = v;
        sum += v;
    }
    // 大津法分离纸面和背景，亮纸和暗色证件都参与候选。
    let threshold = 0, variance = 0, lowCount = 0, lowSum = 0;
    for (let i = 0; i < 255; i++) {
        lowCount += hist[i];
        lowSum += i * hist[i];
        if (!lowCount || lowCount === count) continue;
        const difference = lowSum / lowCount - (sum - lowSum) / (count - lowCount);
        const score = lowCount * (count - lowCount) * difference * difference;
        if (score > variance) { variance = score; threshold = i; }
    }
    if (variance < 36 * count * count) return null;
    const seen = new Uint8Array(count);
    const queue = new Int32Array(count);
    let best = null, bestScore = 0;
    for (let start = 0; start < count; start++) {
        if (seen[start]) continue;
        const bright = gray[start] > threshold;
        queue[0] = start;
        seen[start] = 1;
        let size = 1;
        let border = 0;
        for (let k = 0; k < size; k++) {
            const i = queue[k];
            const x = i % width;
            if (!x || x === width - 1 || i < width || i >= count - width) border++;
            for (const j of [x ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i - width, i + width]) {
                if (j < 0 || j >= count || seen[j] || (gray[j] > threshold) !== bright) continue;
                seen[j] = 1;
                queue[size++] = j;
            }
        }
        if (size < count * 0.075 || border > (width + height) * 0.45) continue;
        const left = new Int32Array(height).fill(width);
        const right = new Int32Array(height).fill(-1);
        for (let k = 0; k < size; k++) {
            const x = queue[k] % width;
            const y = Math.floor(queue[k] / width);
            left[y] = Math.min(left[y], x);
            right[y] = Math.max(right[y], x);
        }
        const points = [];
        for (let y = 0; y < height; y++) {
            if (right[y] < 0) continue;
            points.push({ x: left[y] / width, y: y / height }, { x: (right[y] + 1) / width, y: y / height });
            points.push({ x: left[y] / width, y: (y + 1) / height }, { x: (right[y] + 1) / width, y: (y + 1) / height });
        }
        const quad = fitQuad(points);
        if (!quad) continue;
        const [a, b, c, d] = quad;
        const area = (cross(a, b, c) + cross(a, c, d)) / 2;
        const fill = size / (count * area);
        if (area < 0.10 || fill < 0.55 || fill > 1.14) continue;
        if (size > bestScore) { best = quad; bestScore = size; }
    }
    return best;
}

module.exports = { FULL, validQuad, moveHandle, detectCorners };

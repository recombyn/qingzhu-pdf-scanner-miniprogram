const documentScan = require('./document-scan');
const pdfClient = require('../pdf/pdf-client');
const MAX_SIDE = 3000;
const PAPER = { width: 210, height: 297 };
const DEFAULT_MARGINS = { top: 0, bottom: 0, left: 0, right: 0 };
const MAX_MARGIN = 60;

const PIXELS_PER_MM = Math.floor(MAX_SIDE / PAPER.height);
const SHEET_WIDTH = PAPER.width * PIXELS_PER_MM;
const SHEET_HEIGHT = PAPER.height * PIXELS_PER_MM;
const GRID_BOX_RATIO = 388 / 303;

const COMBINE_PRESET = {
    key: 'a4-combine',
    label: 'A4 拼页',
    desc: '标准 A4 纸（210×297mm），多张图自动拼接同页',
    paper: { width: 210, height: 297 },
    fixedPaper: true,
    combine: true,
};

const LAYOUT_MODES = [
    {
        key: 'source',
        label: '跟随原图',
        icon: '/assets/icons/size-source.svg',
        desc: '一图一页，纸张高度按图片原比例',
        paper: { width: 210, height: 297 },
        fixedPaper: false,
        combine: false,
    },
    {
        key: 'a4',
        label: 'A4 单页',
        icon: '/assets/icons/size-a4.svg',
        desc: '标准 A4 纸（210×297mm），每页一张居中适配',
        paper: { width: 210, height: 297 },
        fixedPaper: true,
        combine: false,
    },
    {
        key: 'a3',
        label: 'A3',
        icon: '/assets/icons/size-a3.svg',
        desc: '标准 A3 纸（297×420mm），适合大图与工程图纸',
        paper: { width: 297, height: 420 },
        fixedPaper: true,
        combine: false,
    },
    {
        key: 'a5',
        label: 'A5',
        icon: '/assets/icons/size-a5.svg',
        desc: '标准 A5 纸（148×210mm），适合便签与小册子',
        paper: { width: 148, height: 210 },
        fixedPaper: true,
        combine: false,
    },
];

const COLLAGE_PRESETS = [
    {
        key: 'id-card',
        label: '身份证双面',
        shortLabel: '身份证',
        desc: 'A4 1:1 实寸上下排版',
        demoType: 'id-card',
        paper: { width: 210, height: 297 },
        fixedPaper: true,
        combine: false,
        presetSlots: [
            { xMm: 62.2, yMm: 62, wMm: 85.6, hMm: 54 },
            { xMm: 62.2, yMm: 162, wMm: 85.6, hMm: 54 },
        ],
    },
    {
        key: 'bank-card',
        label: '银行卡 / 社保卡',
        shortLabel: '卡证双面',
        desc: 'A4 1:1 卡面居中排版',
        demoType: 'bank-card',
        paper: { width: 210, height: 297 },
        fixedPaper: true,
        combine: false,
        presetSlots: [
            { xMm: 62.2, yMm: 62, wMm: 85.6, hMm: 54 },
            { xMm: 62.2, yMm: 162, wMm: 85.6, hMm: 54 },
        ],
    },
    {
        key: 'grid-2',
        label: '2 宫格',
        shortLabel: '2 宫格',
        desc: 'A4 上下 2 图等分',
        demoType: 'grid-2',
        paper: { width: 210, height: 297 },
        fixedPaper: true,
        combine: false,
        grid: { cols: 1, rows: 2, gapMm: 10, padMm: 14 },
    },
    {
        key: 'grid-4',
        label: '4 宫格',
        shortLabel: '4 宫格',
        desc: 'A4 2×2 四图同页',
        demoType: 'grid-4',
        paper: { width: 210, height: 297 },
        fixedPaper: true,
        combine: false,
        grid: { cols: 2, rows: 2, gapMm: 10, padMm: 12 },
    },
    {
        key: 'grid-6',
        label: '6 宫格',
        shortLabel: '6 宫格',
        desc: 'A4 2×3 六图同页',
        demoType: 'grid-6',
        paper: { width: 210, height: 297 },
        fixedPaper: true,
        combine: false,
        grid: { cols: 2, rows: 3, gapMm: 8, padMm: 12 },
    },
    {
        key: 'grid-9',
        label: '9 宫格',
        shortLabel: '9 宫格',
        desc: 'A4 3×3 九图同页',
        demoType: 'grid-9',
        paper: { width: 210, height: 297 },
        fixedPaper: true,
        combine: false,
        grid: { cols: 3, rows: 3, gapMm: 6, padMm: 10 },
    },
    {
        key: 'grid-12',
        label: '12 宫格',
        shortLabel: '12 宫格',
        desc: 'A4 3×4 十二图同页',
        demoType: 'grid-12',
        paper: { width: 210, height: 297 },
        fixedPaper: true,
        combine: false,
        grid: { cols: 3, rows: 4, gapMm: 5, padMm: 10 },
    },
    {
        key: 'a4-combine',
        label: 'A4 自动拼页',
        shortLabel: '自动拼页',
        desc: '多图自动紧凑拼接',
        demoType: 'combine',
        paper: { width: 210, height: 297 },
        fixedPaper: true,
        combine: true,
    },
];

function resolveLayoutMode(modeOrCombine) {
    if (modeOrCombine === true || modeOrCombine === 'a4-combine') return COMBINE_PRESET;
    if (!modeOrCombine || modeOrCombine === false) return LAYOUT_MODES[0];
    return LAYOUT_MODES.find(item => item.key === modeOrCombine)
        || COLLAGE_PRESETS.find(item => item.key === modeOrCombine)
        || LAYOUT_MODES[0];
}

function gridSheetStyle(width, height) {
    const ratio = Math.max(0.1, height / Math.max(1, width));
    if (ratio > GRID_BOX_RATIO) {
        return 'width:' + (GRID_BOX_RATIO / ratio * 100).toFixed(2) + '%;height:100%;';
    }
    return 'width:100%;height:' + (ratio / GRID_BOX_RATIO * 100).toFixed(2) + '%;';
}

function boxStyle(box, sheet) {
    const angle = Number(box.angle || 0);
    return 'left:' + (box.x / sheet.width * 100).toFixed(3) + '%;top:' + (box.y / sheet.height * 100).toFixed(3)
        + '%;width:' + (box.width / sheet.width * 100).toFixed(3) + '%;height:' + (box.height / sheet.height * 100).toFixed(3) + '%;'
        + (angle ? ('transform:rotate(' + angle.toFixed(1) + 'deg);--handle-angle:' + (-angle).toFixed(1) + 'deg;') : '');
}

function applyCustomCanvasBox(item, page, sheet) {
    const custom = page && page.canvasBox;
    if (!custom) return item;
    const x = (Number(custom.xPct || 0) / 100) * sheet.width;
    const y = (Number(custom.yPct || 0) / 100) * sheet.height;
    const width = Math.max(1, (Number(custom.wPct || 30) / 100) * sheet.width);
    const height = Math.max(1, (Number(custom.hPct || 20) / 100) * sheet.height);
    const angle = Number(custom.angle || 0);
    return {
        index: item.index,
        x,
        y,
        width,
        height,
        angle,
        style: boxStyle({ x, y, width, height, angle }, sheet),
    };
}

function fitInSlot(slot, ratio) {
    const w = Math.min(slot.width, slot.height / ratio);
    const h = w * ratio;
    return {
        x: slot.x + (slot.width - w) / 2,
        y: slot.y + (slot.height - h) / 2,
        width: w,
        height: h,
    };
}

// 支持跟随原图、A4、身份证/银行卡实寸、2/4/6 宫格、A4 拼页、A3、A5；支持每张图自由拖拽缩放旋转。
function layoutPages(pages, modeOrCombine = false, paperSize = '') {
    const preset = { ...resolveLayoutMode(modeOrCombine) };
    if (paperSize) {
        preset.paper = resolveLayoutMode(paperSize).paper;
        preset.fixedPaper = true;
    }
    const sheets = [];
    // A blank is a whole sheet. Manually arranged sheets also end automatic pagination.
    for (let start = 0; start < pages.length;) {
        const page = pages[start];
        const group = page.sheetGroup || '';
        let end = start + 1;
        while (!page.isBlank && end < pages.length && !pages[end].isBlank && (pages[end].sheetGroup || '') === group) end++;
        if (page.isBlank || group) {
            const ratio = !preset.fixedPaper && page.sheetRatio || preset.paper.height / preset.paper.width;
            const base = { ...preset, combine: false, presetSlots: null, grid: null };
            const [sheet] = layoutRun([{ width: 1, height: ratio }], base);
            sheet.first = start;
            sheet.margins = page.margins || DEFAULT_MARGINS;
            sheet.items = [];
            if (!page.isBlank) {
                for (let index = start; index < end; index++) {
                    sheet.items.push(applyCustomCanvasBox({ index }, pages[index], sheet));
                }
            }
            sheets.push(sheet);
        } else {
            for (const sheet of layoutRun(pages.slice(start, end), preset)) {
                sheet.first += start;
                sheet.items.forEach(item => { item.index += start; });
                sheets.push(sheet);
            }
        }
        start = end;
    }
    return sheets;
}

function layoutRun(pages, preset) {
    const { paper, fixedPaper, combine, presetSlots, grid } = preset;
    const ppm = Math.floor(MAX_SIDE / paper.height);
    const sheetWidth = paper.width * ppm;
    const sheetHeight = paper.height * ppm;

    if (presetSlots || grid) {
        const slots = presetSlots
            ? presetSlots.map(s => ({
                x: (paper.width - s.wMm) * ppm / 2,
                y: ((s.yMm + s.hMm / 2) * paper.height / PAPER.height - s.hMm / 2) * ppm,
                width: s.wMm * ppm, height: s.hMm * ppm,
            }))
            : (function () {
                const list = [];
                const pad = grid.padMm * ppm;
                const gap = grid.gapMm * ppm;
                const cellW = (sheetWidth - pad * 2 - gap * (grid.cols - 1)) / grid.cols;
                const cellH = (sheetHeight - pad * 2 - gap * (grid.rows - 1)) / grid.rows;
                for (let r = 0; r < grid.rows; r += 1) {
                    for (let c = 0; c < grid.cols; c += 1) {
                        list.push({
                            x: pad + c * (cellW + gap),
                            y: pad + r * (cellH + gap),
                            width: cellW,
                            height: cellH,
                        });
                    }
                }
                return list;
            })();
        const perSheet = Math.max(1, slots.length);
        const sheets = [];
        for (let start = 0; start < pages.length; start += perSheet) {
            const margins = (pages[start] && pages[start].margins) || DEFAULT_MARGINS;
            const area = { x: 0, y: 0, width: sheetWidth, height: sheetHeight };
            const sheet = {
                first: start,
                margins,
                area,
                items: [],
                width: sheetWidth,
                height: sheetHeight,
                paperWidthMm: paper.width,
                layoutMode: preset.key,
                style: 'padding-top:' + sheetHeight / sheetWidth * 100 + '%;',
                gridStyle: gridSheetStyle(sheetWidth, sheetHeight),
            };
            area.style = boxStyle(area, sheet);
            for (let k = 0; k < perSheet && start + k < pages.length; k += 1) {
                const idx = start + k;
                const page = pages[idx];
                const source = imageGeometry(page);
                const ratio = source.height / source.width;
                const fitted = fitInSlot(slots[k], ratio);
                let item = {
                    index: idx,
                    x: fitted.x,
                    y: fitted.y,
                    width: fitted.width,
                    height: fitted.height,
                    angle: 0,
                };
                item.style = boxStyle(item, sheet);
                item = applyCustomCanvasBox(item, page, sheet);
                sheet.items.push(item);
            }
            sheets.push(sheet);
        }
        return sheets;
    }

    const sheets = [];
    let sheet;
    let cursor;
    pages.forEach((page, index) => {
        const source = imageGeometry(page);
        const ratio = source.height / source.width;
        if (!combine || !sheet || cursor + sheet.area.width * ratio > sheet.area.y + sheet.area.height + 1e-7) {
            const margins = page.margins || DEFAULT_MARGINS;
            const x = Math.min(Math.floor(sheetWidth * 0.4), margins.left * ppm);
            const rightPx = Math.min(Math.floor(sheetWidth * 0.4), margins.right * ppm);
            const y = margins.top * ppm;
            const bottom = margins.bottom * ppm;
            const width = Math.max(1, sheetWidth - x - rightPx);
            const height = fixedPaper ? sheetHeight : Math.max(1, Math.round(width * ratio)) + y + bottom;
            const areaHeight = Math.max(1, height - y - bottom);
            const area = { x, y, width, height: areaHeight };
            sheet = {
                first: index,
                margins,
                area,
                items: [],
                width: sheetWidth,
                height,
                paperWidthMm: paper.width,
                layoutMode: preset.key,
                style: 'padding-top:' + height / sheetWidth * 100 + '%;',
                gridStyle: gridSheetStyle(sheetWidth, height),
            };
            area.style = boxStyle(area, sheet);
            sheets.push(sheet);
            cursor = y;
        }
        const area = sheet.area;
        const width = fixedPaper ? Math.min(area.width, area.height / ratio) : area.width;
        const height = fixedPaper ? width * ratio : area.height;
        const itemY = combine
            ? cursor
            : (fixedPaper ? area.y + (area.height - height) / 2 : cursor);
        let item = { index, x: area.x + (area.width - width) / 2, y: itemY, width, height, angle: 0 };
        item.style = boxStyle(item, sheet);
        item = applyCustomCanvasBox(item, page, sheet);
        sheet.items.push(item);
        cursor += height;
    });
    return sheets;
}

function getImageInfo(src) {
    return new Promise(function (resolve, reject) {
        wx.getImageInfo({
            src,
            success: resolve,
            fail() { reject(new Error('无法读取图片')); },
        });
    });
}

function loadImage(canvas, src) {
    return new Promise(function (resolve, reject) {
        const image = canvas.createImage();
        image.onload = function () { resolve(image); };
        image.onerror = function () { reject(new Error('图片解码失败')); };
        image.src = src;
    });
}

function normalizeRotation(value) {
    return ((Number(value) || 0) % 360 + 360) % 360;
}

function clampByte(value) {
    return Math.max(0, Math.min(255, Math.round(value)));
}

function enhancePixels(context, width, height, filter, x = 0, y = 0) {
    if (!filter || filter === 'original') return;
    let imageData;
    try {
        imageData = context.getImageData(x, y, width, height);
    } catch (error) {
        return;
    }
    const pixels = imageData.data;
    if (filter === 'enhance') {
        const source = new Uint8ClampedArray(pixels);
        const contrast = 1.2;
        const brighten = 8;
        for (let y = 0; y < height; y += 1) {
            for (let x = 0; x < width; x += 1) {
                const offset = (y * width + x) * 4;
                const applySharpen = x > 0 && y > 0 && x < width - 1 && y < height - 1;
                for (let channel = 0; channel < 3; channel += 1) {
                    let value = source[offset + channel];
                    if (applySharpen) {
                        const up = source[((y - 1) * width + x) * 4 + channel];
                        const down = source[((y + 1) * width + x) * 4 + channel];
                        const left = source[(y * width + (x - 1)) * 4 + channel];
                        const right = source[(y * width + (x + 1)) * 4 + channel];
                        value = value * 1.48 - (up + down + left + right) * 0.12;
                    }
                    pixels[offset + channel] = clampByte((value - 128) * contrast + 128 + brighten);
                }
            }
        }
    } else {
        for (let offset = 0; offset < pixels.length; offset += 4) {
            const red = pixels[offset];
            const green = pixels[offset + 1];
            const blue = pixels[offset + 2];
            if (filter === 'gray' || filter === 'bw') {
                let gray = red * 0.299 + green * 0.587 + blue * 0.114;
                if (filter === 'bw') gray = gray >= 172 ? 255 : 0;
                else gray = clampByte((gray - 128) * 1.08 + 130);
                pixels[offset] = gray;
                pixels[offset + 1] = gray;
                pixels[offset + 2] = gray;
            } else if (filter === 'brighten') {
                pixels[offset] = clampByte(red * 1.14 + 18);
                pixels[offset + 1] = clampByte(green * 1.14 + 18);
                pixels[offset + 2] = clampByte(blue * 1.14 + 18);
            }
        }
    }
    context.putImageData(imageData, x, y);
}

function imageGeometry(page) {
    if (page.processedPath) {
        return { width: page.processedWidth, height: page.processedHeight };
    }
    const info = page;
    const rotation = normalizeRotation(page.rotation);
    const crop = page.crop || {};
    const left = Math.max(0, Math.min(80, Number(crop.left) || 0)) / 100;
    const right = Math.max(0, Math.min(80, Number(crop.right) || 0)) / 100;
    const top = Math.max(0, Math.min(80, Number(crop.top) || 0)) / 100;
    const bottom = Math.max(0, Math.min(80, Number(crop.bottom) || 0)) / 100;
    const validWidthRatio = Math.max(0.12, 1 - left - right);
    const validHeightRatio = Math.max(0.12, 1 - top - bottom);
    const sourceWidth = info.width * validWidthRatio;
    const sourceHeight = info.height * validHeightRatio;
    const rotatedWidth = rotation === 90 || rotation === 270 ? sourceHeight : sourceWidth;
    const rotatedHeight = rotation === 90 || rotation === 270 ? sourceWidth : sourceHeight;
    return {
        rotation, width: rotatedWidth, height: rotatedHeight,
        crop: [info.width * left, info.height * top, sourceWidth, sourceHeight],
    };
}

function whiteCanvas(width, height) {
    if (typeof wx.createOffscreenCanvas !== 'function') {
        throw new Error('当前微信版本不支持本地扫描增强');
    }
    const canvas = wx.createOffscreenCanvas({ type: '2d', width, height });
    const context = canvas.getContext('2d');
    if (context) {
        context.imageSmoothingEnabled = true;
        context.imageSmoothingQuality = 'high';
    }
    context.fillStyle = '#FFFFFF';
    context.fillRect(0, 0, width, height);
    return canvas;
}

async function drawImage(canvas, page, box) {
    if (!page || page.isBlank || (!page.processedPath && !page.sourcePath)) {
        return;
    }
    const context = canvas.getContext('2d');
    const extraAngle = Number(box.angle || 0);
    if (page.processedPath) {
        const ready = await loadImage(canvas, page.processedPath);
        if (extraAngle && typeof context.save === 'function') {
            context.save();
            context.translate(box.x + box.width / 2, box.y + box.height / 2);
            context.rotate(extraAngle * Math.PI / 180);
            context.drawImage(ready, -box.width / 2, -box.height / 2, box.width, box.height);
            context.restore();
        } else {
            context.drawImage(ready, box.x, box.y, box.width, box.height);
        }
        return;
    }
    const source = imageGeometry(page);
    const image = await loadImage(canvas, page.sourcePath);
    const { x, y, width, height } = box;
    const totalAngle = source.rotation + extraAngle;
    const sideways = source.rotation === 90 || source.rotation === 270;
    const w = sideways ? height : width;
    const h = sideways ? width : height;
    if (totalAngle === 0 && typeof context.save !== 'function') {
        context.drawImage(image, ...source.crop, x, y, width, height);
    } else if (typeof context.save === 'function') {
        context.save();
        context.translate(x + width / 2, y + height / 2);
        context.rotate(totalAngle * Math.PI / 180);
        context.drawImage(image, ...source.crop, -w / 2, -h / 2, w, h);
        context.restore();
    } else {
        context.translate(x + width / 2, y + height / 2);
        context.rotate(totalAngle * Math.PI / 180);
        context.drawImage(image, ...source.crop, -w / 2, -h / 2, w, h);
        context.setTransform(1, 0, 0, 1, 0, 0);
    }
    // 同一页各张图的滤镜互不影响。
    if (!extraAngle) {
        const left = Math.round(x);
        const top = Math.round(y);
        const pixelWidth = Math.round(x + width) - left;
        const pixelHeight = Math.round(y + height) - top;
        if (pixelWidth && pixelHeight) enhancePixels(context, pixelWidth, pixelHeight, page.filter, left, top);
    }
}

async function saveCanvas(canvas, width, height) {
    const path = await new Promise(function (resolve, reject) {
        wx.canvasToTempFilePath({
            canvas,
            x: 0,
            y: 0,
            width,
            height,
            destWidth: width,
            destHeight: height,
            fileType: 'jpg',
            quality: 0.96,
            success(result) { resolve(result.tempFilePath); },
            fail() { reject(new Error('扫描页面生成失败')); },
        });
    });
    return { path, width, height };
}

async function sourcePixels(page, maxSide) {
    const scale = Math.min(1, maxSide / Math.max(page.width, page.height));
    const width = Math.max(1, Math.round(page.width * scale));
    const height = Math.max(1, Math.round(page.height * scale));
    const canvas = whiteCanvas(width, height);
    const context = canvas.getContext('2d');
    const image = await loadImage(canvas, page.sourcePath);
    context.drawImage(image, 0, 0, width, height);
    return context.getImageData(0, 0, width, height);
}

const FILTER_TO_DEWARP_MODE = {
    original: -1,
    brighten: 1,
    enhance: 2,
    bw: 3,
    gray: 4,
    shadow: 5,
};

async function detectDocument(page) {
    if (typeof pdfClient.detectScanCorners === 'function') {
        const remote = await pdfClient.detectScanCorners(page.sourcePath);
        if (remote && remote.corners && documentScan.validQuad(remote.corners)) {
            return remote.corners;
        }
    }
    return documentScan.detectCorners(await sourcePixels(page, 384));
}

async function processPage(page, cancelled) {
    // 重新编辑始终从原始图采样，避免重复裁切和增强。
    page = { ...page, processedPath: '' };
    const hasCustomCorners = page.corners && page.corners.some((p, i) =>
        p.x !== documentScan.FULL[i].x || p.y !== documentScan.FULL[i].y);
    const needsDewarp = hasCustomCorners || page.filter === 'shadow';
    if (needsDewarp) {
        const enhanceMode = Object.prototype.hasOwnProperty.call(FILTER_TO_DEWARP_MODE, page.filter)
            ? FILTER_TO_DEWARP_MODE[page.filter]
            : -1;
        const corrected = await pdfClient.dewarpImage(page.sourcePath, {
            corners: hasCustomCorners ? page.corners : null,
            enhanceMode,
            removeBlackBorder: true,
            cropImage: true,
        });
        try {
            if (cancelled && cancelled()) throw Object.assign(new Error('已取消处理'), { cancelled: true });
            const isDuhuiResult = corrected.provider === 'duhui-dewarp';
            if (isDuhuiResult && !normalizeRotation(page.rotation)) {
                return { path: corrected.path, width: corrected.width, height: corrected.height };
            }
            const nextPage = {
                ...page,
                sourcePath: corrected.path,
                width: corrected.width,
                height: corrected.height,
                filter: isDuhuiResult ? 'original' : page.filter,
            };
            const rendered = await renderImage(nextPage);
            wx.getFileSystemManager().unlink({ filePath: corrected.path, fail() {} });
            return rendered;
        } catch (error) {
            wx.getFileSystemManager().unlink({ filePath: corrected.path, fail() {} });
            throw error;
        }
    }
    return renderImage(page);
}

async function renderImage(page) {
    const source = imageGeometry(page);
    const scale = Math.min(1, MAX_SIDE / Math.max(source.width, source.height));
    const width = Math.max(1, Math.round(source.width * scale));
    const height = Math.max(1, Math.round(source.height * scale));
    const canvas = whiteCanvas(width, height);
    await drawImage(canvas, page, { x: 0, y: 0, width, height });
    return saveCanvas(canvas, width, height);
}

async function createWatermark(text) {
    const canvas = wx.createOffscreenCanvas({ type: '2d', width: 1600, height: 120 });
    const context = canvas.getContext('2d');
    context.font = 'bold 90px sans-serif';
    context.fillStyle = 'rgba(55, 67, 75, 0.32)';
    context.textBaseline = 'middle';
    const width = Math.min(canvas.width, Math.ceil(context.measureText(text).width) + 24);
    context.fillText(text, 12, 60, width - 24);
    const path = await new Promise((resolve, reject) => wx.canvasToTempFilePath({
        canvas, x: 0, y: 0, width, height: 120, destWidth: width, destHeight: 120,
        fileType: 'png', success: result => resolve(result.tempFilePath), fail: reject,
    }));
    return { path, ratio: width / 120 };
}

async function drawStampOverlay(canvas, stamp, sheetW, sheetH) {
    if (!stamp || !stamp.path) return;
    const context = canvas.getContext('2d');
    const image = await loadImage(canvas, stamp.path);
    const w = (Number(stamp.wPct || 22) / 100) * sheetW;
    const h = (Number(stamp.hPct || 15) / 100) * sheetH;
    const x = (Number(stamp.xPct ?? 65) / 100) * sheetW;
    const y = (Number(stamp.yPct ?? 70) / 100) * sheetH;
    const angle = Number(stamp.angle || 0);
    context.save();
    if (stamp.isCrossPage) {
        const idx = Math.max(0, Math.min(stamp.sliceTotal - 1, Number(stamp.sliceIndex || 0)));
        const sliceSrcW = image.width / stamp.sliceTotal;
        const sliceDstW = w;
        const rightX = sheetW - sliceDstW;
        context.drawImage(
            image,
            idx * sliceSrcW, 0, sliceSrcW, image.height,
            rightX, y, sliceDstW, h
        );
    } else {
        context.translate(x + w / 2, y + h / 2);
        context.rotate(angle * Math.PI / 180);
        const fit = Math.min(w / image.width, h / image.height);
        const width = image.width * fit;
        const height = image.height * fit;
        context.drawImage(image, -width / 2, -height / 2, width, height);
    }
    context.restore();
}

function textFontFamily(fontKey) {
    if (fontKey === 'song') return '"Songti SC", "SimSun", serif';
    if (fontKey === 'kai') return '"Kaiti SC", "KaiTi", serif';
    if (fontKey === 'hei') return '"PingFang SC", "Microsoft YaHei", sans-serif';
    return 'sans-serif';
}

function wrapTextLines(context, text, maxWidth) {
    const lines = [];
    String(text || '').split(/\r?\n/).forEach(function (paragraph) {
        if (!paragraph) {
            lines.push('');
            return;
        }
        let line = '';
        Array.from(paragraph).forEach(function (char) {
            const candidate = line + char;
            if (line && context.measureText(candidate).width > maxWidth) {
                lines.push(line);
                line = char;
            } else {
                line = candidate;
            }
        });
        if (line) lines.push(line);
    });
    return lines.length ? lines : [''];
}

function drawTextOverlay(canvas, item, sheetW, sheetH) {
    if (!item || !item.text) return;
    const context = canvas.getContext('2d');
    const fontSize = Math.max(12, Math.round(sheetH * (Number(item.fontSize) || 5.5) / 100));
    const boxW = Math.max(1, (Number(item.wPct || 50) / 100) * sheetW);
    const boxH = Math.max(1, (Number(item.hPct || 8) / 100) * sheetH);
    const x = (Number(item.xPct || 25) / 100) * sheetW;
    const y = (Number(item.yPct || 70) / 100) * sheetH;
    context.save();
    context.translate(x + boxW / 2, y + boxH / 2);
    context.rotate(Number(item.angle || 0) * Math.PI / 180);
    if (item.background && item.background !== 'transparent') {
        context.fillStyle = item.background;
        context.fillRect(-boxW / 2, -boxH / 2, boxW, boxH);
    }
    context.font = '500 ' + fontSize + 'px ' + textFontFamily(item.fontKey);
    context.fillStyle = item.color || '#111815';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    const lines = wrapTextLines(context, item.text, boxW * 0.96);
    const lineHeight = fontSize * 1.25;
    const startY = -((lines.length - 1) * lineHeight) / 2;
    lines.forEach(function (line, index) {
        context.fillText(line, 0, startY + index * lineHeight);
    });
    context.restore();
}

function colorChannelHex(value) {
    return ('0' + Math.max(0, Math.min(255, Math.round(value))).toString(16)).slice(-2).toUpperCase();
}

function pixelHexAt(data, width, height, x, y) {
    const cx = Math.max(0, Math.min(width - 1, Math.floor(x)));
    const cy = Math.max(0, Math.min(height - 1, Math.floor(y)));
    const offset = (cy * width + cx) * 4;
    const alpha = data[offset + 3] / 255;
    const r = data[offset] * alpha + 255 * (1 - alpha);
    const g = data[offset + 1] * alpha + 255 * (1 - alpha);
    const b = data[offset + 2] * alpha + 255 * (1 - alpha);
    return '#' + colorChannelHex(r) + colorChannelHex(g) + colorChannelHex(b);
}

async function createSheetSampler(pages, sheet, stampsBySheet, textsBySheet) {
    if (!sheet || !Array.isArray(sheet.items) || !(sheet.width > 0) || !(sheet.height > 0)) {
        throw new Error('当前页面无法取色');
    }
    const scale = Math.min(1, 768 / Math.max(sheet.width, sheet.height));
    const width = Math.max(1, Math.round(sheet.width * scale));
    const height = Math.max(1, Math.round(sheet.height * scale));
    const canvas = whiteCanvas(width, height);
    for (const item of sheet.items) {
        await drawImage(canvas, pages[item.index], {
            x: item.x * scale,
            y: item.y * scale,
            width: item.width * scale,
            height: item.height * scale,
            angle: item.angle || 0,
        });
    }
    const stamps = Array.isArray(stampsBySheet) ? stampsBySheet : [];
    for (const stamp of stamps) await drawStampOverlay(canvas, stamp, width, height);
    const texts = Array.isArray(textsBySheet) ? textsBySheet : [];
    for (const textItem of texts) drawTextOverlay(canvas, textItem, width, height);

    const context = canvas.getContext('2d');
    const data = context.getImageData(0, 0, width, height).data;
    return {
        width,
        height,
        data,
        sampleColor(xRatio, yRatio) {
            const rx = Math.max(0, Math.min(1, Number(xRatio)));
            const ry = Math.max(0, Math.min(1, Number(yRatio)));
            if (!Number.isFinite(rx) || !Number.isFinite(ry)) return '#FFFFFF';
            return pixelHexAt(data, width, height, rx * (width - 1), ry * (height - 1));
        },
        sampleMagnifier(xRatio, yRatio, gridSize, step) {
            const size = gridSize || 9;
            const stride = step || 2;
            const half = Math.floor(size / 2);
            const rx = Math.max(0, Math.min(1, Number(xRatio)));
            const ry = Math.max(0, Math.min(1, Number(yRatio)));
            const centerX = Math.max(0, Math.min(width - 1, Math.round(rx * (width - 1))));
            const centerY = Math.max(0, Math.min(height - 1, Math.round(ry * (height - 1))));
            const cells = [];
            for (let row = -half; row <= half; row += 1) {
                for (let col = -half; col <= half; col += 1) {
                    const px = centerX + col * stride;
                    const py = centerY + row * stride;
                    if (px < 0 || py < 0 || px >= width || py >= height) {
                        cells.push('#FFFFFF');
                    } else {
                        cells.push(pixelHexAt(data, width, height, px, py));
                    }
                }
            }
            const centerIndex = half * size + half;
            return {
                color: cells[centerIndex] || '#FFFFFF',
                cells,
            };
        },
    };
}

async function sampleSheetColor(pages, sheet, stampsBySheet, textsBySheet, xRatio, yRatio) {
    if (!sheet || !Array.isArray(sheet.items) || !(sheet.width > 0) || !(sheet.height > 0)) {
        throw new Error('当前页面无法取色');
    }
    const ratioX = Math.max(0, Math.min(1, Number(xRatio)));
    const ratioY = Math.max(0, Math.min(1, Number(yRatio)));
    if (!Number.isFinite(ratioX) || !Number.isFinite(ratioY)) throw new Error('取色位置无效');
    // 与导出一致地合成页面、签章和文字，同时限制取样画布尺寸以控制内存占用。
    const scale = Math.min(1, 1024 / Math.max(sheet.width, sheet.height));
    const width = Math.max(1, Math.round(sheet.width * scale));
    const height = Math.max(1, Math.round(sheet.height * scale));
    const canvas = whiteCanvas(width, height);
    for (const item of sheet.items) {
        await drawImage(canvas, pages[item.index], {
            x: item.x * scale,
            y: item.y * scale,
            width: item.width * scale,
            height: item.height * scale,
            angle: item.angle || 0,
        });
    }
    const stamps = Array.isArray(stampsBySheet) ? stampsBySheet : [];
    for (const stamp of stamps) await drawStampOverlay(canvas, stamp, width, height);
    const texts = Array.isArray(textsBySheet) ? textsBySheet : [];
    for (const textItem of texts) drawTextOverlay(canvas, textItem, width, height);

    const context = canvas.getContext('2d');
    const centerX = Math.max(0, Math.min(width - 1, Math.floor(ratioX * width)));
    const centerY = Math.max(0, Math.min(height - 1, Math.floor(ratioY * height)));
    const left = Math.max(0, centerX - 1);
    const top = Math.max(0, centerY - 1);
    const sampleWidth = Math.min(width - left, 3);
    const sampleHeight = Math.min(height - top, 3);
    const pixels = context.getImageData(left, top, sampleWidth, sampleHeight).data;
    let red = 0;
    let green = 0;
    let blue = 0;
    let count = 0;
    for (let offset = 0; offset < pixels.length; offset += 4) {
        const alpha = pixels[offset + 3] / 255;
        red += pixels[offset] * alpha + 255 * (1 - alpha);
        green += pixels[offset + 1] * alpha + 255 * (1 - alpha);
        blue += pixels[offset + 2] * alpha + 255 * (1 - alpha);
        count += 1;
    }
    return '#' + colorChannelHex(red / count) + colorChannelHex(green / count) + colorChannelHex(blue / count);
}

function drawShapeOverlay(canvas, shape, sheetW, sheetH) {
    if (!shape || !shape.shapeType) return;
    const context = canvas.getContext('2d');
    const boxW = Math.max(2, (Number(shape.wPct || 28) / 100) * sheetW);
    const boxH = Math.max(2, (Number(shape.hPct || 16) / 100) * sheetH);
    const x = (Number(shape.xPct || 36) / 100) * sheetW;
    const y = (Number(shape.yPct || 42) / 100) * sheetH;
    const strokePx = Math.max(2, Math.round((Number(shape.strokeWidth || 0.6) / 100) * Math.min(sheetW, sheetH)));
    context.save();
    context.translate(x + boxW / 2, y + boxH / 2);
    context.rotate(Number(shape.angle || 0) * Math.PI / 180);
    context.strokeStyle = shape.color || '#E53935';
    context.fillStyle = shape.color || '#E53935';
    context.lineWidth = strokePx;
    context.lineCap = 'round';
    context.lineJoin = 'round';
    if (shape.shapeType === 'rect') {
        const pad = strokePx / 2;
        context.strokeRect(-boxW / 2 + pad, -boxH / 2 + pad, Math.max(1, boxW - strokePx), Math.max(1, boxH - strokePx));
    } else if (shape.shapeType === 'circle') {
        context.beginPath();
        context.ellipse(0, 0, Math.max(1, (boxW - strokePx) / 2), Math.max(1, (boxH - strokePx) / 2), 0, 0, Math.PI * 2);
        context.stroke();
    } else if (shape.shapeType === 'line') {
        context.beginPath();
        context.moveTo(-boxW / 2 + strokePx, 0);
        context.lineTo(boxW / 2 - strokePx, 0);
        context.stroke();
    } else if (shape.shapeType === 'arrow') {
        const startX = -boxW / 2 + strokePx;
        const endX = boxW / 2 - strokePx;
        const headLen = Math.max(strokePx * 3.2, Math.min(boxW * 0.28, boxH * 0.45));
        context.beginPath();
        context.moveTo(startX, 0);
        context.lineTo(endX - headLen * 0.6, 0);
        context.stroke();
        context.beginPath();
        context.moveTo(endX, 0);
        context.lineTo(endX - headLen, -headLen * 0.55);
        context.lineTo(endX - headLen, headLen * 0.55);
        context.closePath();
        context.fill();
    }
    context.restore();
}

function drawBrushPath(context, pts, mapX, mapY, lineW, color) {
    if (!Array.isArray(pts) || !pts.length) return;
    context.strokeStyle = color || '#E53935';
    context.fillStyle = color || '#E53935';
    context.lineWidth = lineW;
    context.lineCap = 'round';
    context.lineJoin = 'round';
    if (pts.length === 1) {
        context.beginPath();
        context.arc(mapX(pts[0]), mapY(pts[0]), lineW / 2, 0, Math.PI * 2);
        context.fill();
        return;
    }
    context.beginPath();
    context.moveTo(mapX(pts[0]), mapY(pts[0]));
    for (let i = 1; i < pts.length - 1; i += 1) {
        const curr = pts[i];
        const next = pts[i + 1];
        const cx = mapX(curr);
        const cy = mapY(curr);
        const midX = (cx + mapX(next)) / 2;
        const midY = (cy + mapY(next)) / 2;
        context.quadraticCurveTo(cx, cy, midX, midY);
    }
    const last = pts[pts.length - 1];
    context.lineTo(mapX(last), mapY(last));
    context.stroke();
}

function drawBrushOverlay(canvas, stroke, sheetW, sheetH) {
    if (!stroke) return;
    const context = canvas.getContext('2d');
    const lineW = Math.max(2, (Number(stroke.widthPct || 0.9) / 100) * Math.min(sheetW, sheetH));
    context.save();
    if (Array.isArray(stroke.localPoints) && stroke.localPoints.length && stroke.wPct > 0 && stroke.hPct > 0) {
        const boxW = (Number(stroke.wPct) / 100) * sheetW;
        const boxH = (Number(stroke.hPct) / 100) * sheetH;
        const x = (Number(stroke.xPct) / 100) * sheetW;
        const y = (Number(stroke.yPct) / 100) * sheetH;
        context.translate(x + boxW / 2, y + boxH / 2);
        context.rotate(Number(stroke.angle || 0) * Math.PI / 180);
        drawBrushPath(
            context,
            stroke.localPoints,
            function (pt) { return (pt.u - 0.5) * boxW; },
            function (pt) { return (pt.v - 0.5) * boxH; },
            lineW,
            stroke.color
        );
    } else if (Array.isArray(stroke.points) && stroke.points.length) {
        drawBrushPath(
            context,
            stroke.points,
            function (pt) { return (pt.x / 100) * sheetW; },
            function (pt) { return (pt.y / 100) * sheetH; },
            lineW,
            stroke.color
        );
    }
    context.restore();
}

function fillMosaicBlock(context, bx, by, blockSize, sheetW, sheetH, sourceSampler, fallbackImageData) {
    const cx = Math.min(sheetW - 1, Math.max(0, Math.floor(bx + blockSize / 2)));
    const cy = Math.min(sheetH - 1, Math.max(0, Math.floor(by + blockSize / 2)));
    let fill = '';
    if (sourceSampler && typeof sourceSampler.sampleColor === 'function') {
        fill = sourceSampler.sampleColor(cx / Math.max(1, sheetW - 1), cy / Math.max(1, sheetH - 1));
    } else if (fallbackImageData && fallbackImageData.data) {
        fill = pixelHexAt(fallbackImageData.data, fallbackImageData.width, fallbackImageData.height, cx, cy);
    } else {
        const checker = (Math.floor(bx / blockSize) + Math.floor(by / blockSize)) % 2 === 0;
        fill = checker ? '#D5DDD8' : '#EEF2F0';
    }
    context.fillStyle = fill;
    context.fillRect(bx, by, blockSize, blockSize);
}

function drawMosaicOverlay(canvas, mosaic, sheetW, sheetH, sourceSampler) {
    if (!mosaic) return;
    const context = canvas.getContext('2d');
    const blockSize = Math.max(6, Math.round((Number(mosaic.blockPct || 2.2) / 100) * Math.min(sheetW, sheetH)));
    let fallbackImageData = null;
    if (!sourceSampler && typeof context.getImageData === 'function') {
        try {
            fallbackImageData = context.getImageData(0, 0, sheetW, sheetH);
        } catch {
            fallbackImageData = null;
        }
    }
    context.save();
    if (mosaic.mode === 'rect') {
        const boxW = Math.max(2, (Number(mosaic.wPct || 0) / 100) * sheetW);
        const boxH = Math.max(2, (Number(mosaic.hPct || 0) / 100) * sheetH);
        const x = (Number(mosaic.xPct || 0) / 100) * sheetW;
        const y = (Number(mosaic.yPct || 0) / 100) * sheetH;
        const angle = Number(mosaic.angle || 0);
        if (angle) {
            context.translate(x + boxW / 2, y + boxH / 2);
            context.rotate(angle * Math.PI / 180);
            for (let by = -boxH / 2; by < boxH / 2; by += blockSize) {
                for (let bx = -boxW / 2; bx < boxW / 2; bx += blockSize) {
                    const worldX = x + boxW / 2 + bx;
                    const worldY = y + boxH / 2 + by;
                    fillMosaicBlock(context, bx, by, blockSize, sheetW, sheetH, sourceSampler, fallbackImageData);
                    if (sourceSampler && typeof sourceSampler.sampleColor === 'function') {
                        context.fillStyle = sourceSampler.sampleColor(
                            Math.max(0, Math.min(1, worldX / Math.max(1, sheetW))),
                            Math.max(0, Math.min(1, worldY / Math.max(1, sheetH)))
                        );
                        context.fillRect(bx, by, blockSize, blockSize);
                    }
                }
            }
        } else {
            const x0 = Math.max(0, Math.floor(x));
            const y0 = Math.max(0, Math.floor(y));
            const x1 = Math.min(sheetW, Math.ceil(x + boxW));
            const y1 = Math.min(sheetH, Math.ceil(y + boxH));
            const startBx = Math.floor(x0 / blockSize) * blockSize;
            const startBy = Math.floor(y0 / blockSize) * blockSize;
            for (let by = startBy; by < y1; by += blockSize) {
                for (let bx = startBx; bx < x1; bx += blockSize) {
                    fillMosaicBlock(context, bx, by, blockSize, sheetW, sheetH, sourceSampler, fallbackImageData);
                }
            }
        }
    } else {
        let pts = Array.isArray(mosaic.points) ? mosaic.points : [];
        if (Array.isArray(mosaic.localPoints) && mosaic.localPoints.length && mosaic.wPct > 0 && mosaic.hPct > 0) {
            const boxW = (Number(mosaic.wPct) / 100) * sheetW;
            const boxH = (Number(mosaic.hPct) / 100) * sheetH;
            const cx = ((Number(mosaic.xPct) + Number(mosaic.wPct) / 2) / 100) * sheetW;
            const cy = ((Number(mosaic.yPct) + Number(mosaic.hPct) / 2) / 100) * sheetH;
            const rad = Number(mosaic.angle || 0) * Math.PI / 180;
            const cos = Math.cos(rad);
            const sin = Math.sin(rad);
            pts = mosaic.localPoints.map(function (pt) {
                const lx = (pt.u - 0.5) * boxW;
                const ly = (pt.v - 0.5) * boxH;
                const wx = cx + lx * cos - ly * sin;
                const wy = cy + lx * sin + ly * cos;
                return { x: (wx / Math.max(1, sheetW)) * 100, y: (wy / Math.max(1, sheetH)) * 100 };
            });
        }
        if (pts.length) {
            const radius = Math.max(blockSize * 0.9, (Number(mosaic.brushPct || 4.2) / 100) * Math.min(sheetW, sheetH) / 2);
            const visited = Object.create(null);
            const stampAt = (px, py) => {
                const minBx = Math.max(0, Math.floor((px - radius) / blockSize) * blockSize);
                const maxBx = Math.min(sheetW - 1, Math.floor((px + radius) / blockSize) * blockSize);
                const minBy = Math.max(0, Math.floor((py - radius) / blockSize) * blockSize);
                const maxBy = Math.min(sheetH - 1, Math.floor((py + radius) / blockSize) * blockSize);
                for (let by = minBy; by <= maxBy; by += blockSize) {
                    for (let bx = minBx; bx <= maxBx; bx += blockSize) {
                        const dx = (bx + blockSize / 2) - px;
                        const dy = (by + blockSize / 2) - py;
                        if (dx * dx + dy * dy <= radius * radius) {
                            const key = bx + ':' + by;
                            if (!visited[key]) {
                                visited[key] = true;
                                fillMosaicBlock(context, bx, by, blockSize, sheetW, sheetH, sourceSampler, fallbackImageData);
                            }
                        }
                    }
                }
            };
            for (let i = 0; i < pts.length; i += 1) {
                const curr = pts[i];
                const px = (curr.x / 100) * sheetW;
                const py = (curr.y / 100) * sheetH;
                stampAt(px, py);
                if (i > 0) {
                    const prev = pts[i - 1];
                    const ox = (prev.x / 100) * sheetW;
                    const oy = (prev.y / 100) * sheetH;
                    const dist = Math.hypot(px - ox, py - oy);
                    const steps = Math.max(1, Math.ceil(dist / (blockSize * 0.6)));
                    for (let s = 1; s < steps; s += 1) {
                        const t = s / steps;
                        stampAt(ox + (px - ox) * t, oy + (py - oy) * t);
                    }
                }
            }
        }
    }
    context.restore();
}

function renderAnnotationObjectPreview(sheet, item, kind, sourceSampler) {
    if (!sheet || !item || !(item.wPct > 0) || !(item.hPct > 0)) return '';
    if (typeof wx === 'undefined' || typeof wx.createOffscreenCanvas !== 'function') return '';
    const scale = Math.min(1, 560 / Math.max(sheet.width || 1, sheet.height || 1));
    const sheetW = Math.max(1, Math.round((sheet.width || 560) * scale));
    const sheetH = Math.max(1, Math.round((sheet.height || 792) * scale));
    const boxW = Math.max(8, Math.round((Number(item.wPct) / 100) * sheetW));
    const boxH = Math.max(8, Math.round((Number(item.hPct) / 100) * sheetH));
    const canvas = wx.createOffscreenCanvas({ type: '2d', width: boxW, height: boxH });
    const context = canvas.getContext('2d');
    context.clearRect(0, 0, boxW, boxH);
    if (kind === 'stroke') {
        const lineW = Math.max(2, (Number(item.widthPct || 0.9) / 100) * Math.min(sheetW, sheetH));
        drawBrushPath(
            context,
            item.localPoints || [],
            function (pt) { return pt.u * boxW; },
            function (pt) { return pt.v * boxH; },
            lineW,
            item.color
        );
    } else if (kind === 'mosaic') {
        const blockSize = Math.max(5, Math.round((Number(item.blockPct || 2.2) / 100) * Math.min(sheetW, sheetH)));
        const xOff = (Number(item.xPct || 0) / 100) * sheetW;
        const yOff = (Number(item.yPct || 0) / 100) * sheetH;
        const sampleLocal = (lx, ly) => {
            const rx = Math.max(0, Math.min(1, (xOff + lx) / Math.max(1, sheetW)));
            const ry = Math.max(0, Math.min(1, (yOff + ly) / Math.max(1, sheetH)));
            if (sourceSampler && typeof sourceSampler.sampleColor === 'function') {
                return sourceSampler.sampleColor(rx, ry);
            }
            const checker = (Math.floor(lx / blockSize) + Math.floor(ly / blockSize)) % 2 === 0;
            return checker ? '#D5DDD8' : '#EEF2F0';
        };
        if (item.mode === 'rect') {
            for (let by = 0; by < boxH; by += blockSize) {
                for (let bx = 0; bx < boxW; bx += blockSize) {
                    context.fillStyle = sampleLocal(bx + blockSize / 2, by + blockSize / 2);
                    context.fillRect(bx, by, blockSize, blockSize);
                }
            }
        } else if (Array.isArray(item.localPoints) && item.localPoints.length) {
            const radius = Math.max(blockSize * 0.9, (Number(item.brushPct || 4.2) / 100) * Math.min(sheetW, sheetH) / 2);
            const visited = Object.create(null);
            const stampAt = (px, py) => {
                const minBx = Math.max(0, Math.floor((px - radius) / blockSize) * blockSize);
                const maxBx = Math.min(boxW - 1, Math.floor((px + radius) / blockSize) * blockSize);
                const minBy = Math.max(0, Math.floor((py - radius) / blockSize) * blockSize);
                const maxBy = Math.min(boxH - 1, Math.floor((py + radius) / blockSize) * blockSize);
                for (let by = minBy; by <= maxBy; by += blockSize) {
                    for (let bx = minBx; bx <= maxBx; bx += blockSize) {
                        const dx = (bx + blockSize / 2) - px;
                        const dy = (by + blockSize / 2) - py;
                        if (dx * dx + dy * dy <= radius * radius) {
                            const key = bx + ':' + by;
                            if (!visited[key]) {
                                visited[key] = true;
                                context.fillStyle = sampleLocal(bx + blockSize / 2, by + blockSize / 2);
                                context.fillRect(bx, by, blockSize, blockSize);
                            }
                        }
                    }
                }
            };
            for (let i = 0; i < item.localPoints.length; i += 1) {
                const curr = item.localPoints[i];
                const px = curr.u * boxW;
                const py = curr.v * boxH;
                stampAt(px, py);
                if (i > 0) {
                    const prev = item.localPoints[i - 1];
                    const ox = prev.u * boxW;
                    const oy = prev.v * boxH;
                    const dist = Math.hypot(px - ox, py - oy);
                    const steps = Math.max(1, Math.ceil(dist / (blockSize * 0.6)));
                    for (let s = 1; s < steps; s += 1) {
                        const t = s / steps;
                        stampAt(ox + (px - ox) * t, oy + (py - oy) * t);
                    }
                }
            }
        }
    }
    if (typeof canvas.toDataURL === 'function') {
        try {
            return canvas.toDataURL('image/png');
        } catch {
            return '';
        }
    }
    return '';
}

function renderSheetAnnotationsPreview(sheet, strokes, mosaics, sourceSampler) {
    const hasStrokes = Array.isArray(strokes) && strokes.length > 0;
    const hasMosaics = Array.isArray(mosaics) && mosaics.length > 0;
    if (!sheet || (!hasStrokes && !hasMosaics)) return '';
    if (typeof wx === 'undefined' || typeof wx.createOffscreenCanvas !== 'function') return '';
    const scale = Math.min(1, 560 / Math.max(sheet.width || 1, sheet.height || 1));
    const width = Math.max(1, Math.round((sheet.width || 560) * scale));
    const height = Math.max(1, Math.round((sheet.height || 792) * scale));
    const canvas = wx.createOffscreenCanvas({ type: '2d', width, height });
    const context = canvas.getContext('2d');
    context.clearRect(0, 0, width, height);
    if (hasMosaics) {
        for (const mosaic of mosaics) drawMosaicOverlay(canvas, mosaic, width, height, sourceSampler);
    }
    if (hasStrokes) {
        for (const stroke of strokes) drawBrushOverlay(canvas, stroke, width, height);
    }
    if (typeof canvas.toDataURL === 'function') {
        try {
            return canvas.toDataURL('image/png');
        } catch {
            return '';
        }
    }
    return '';
}

async function processPages(pages, sheets, onProgress, shouldCancel, stampsBySheet, textsBySheet, extraBySheet) {
    const output = [];
    let current = 0;
    const shapesBySheet = extraBySheet && extraBySheet.shapesBySheet;
    const strokesBySheet = extraBySheet && extraBySheet.strokesBySheet;
    const mosaicsBySheet = extraBySheet && extraBySheet.mosaicsBySheet;
    for (let sIdx = 0; sIdx < sheets.length; sIdx += 1) {
        const sheet = sheets[sIdx];
        // 限制长图画布尺寸，预览与导出保持相同宽高比。
        const scale = Math.min(1, 4096 / sheet.height);
        const width = Math.max(1, Math.round(sheet.width * scale));
        const height = Math.round(sheet.height * scale);
        const canvas = whiteCanvas(width, height);
        for (const item of sheet.items) {
            if (shouldCancel && shouldCancel()) {
                const error = new Error('已取消处理');
                error.cancelled = true;
                throw error;
            }
            if (onProgress) onProgress(++current);
            const box = {
                x: item.x * scale, y: item.y * scale,
                width: item.width * scale, height: item.height * scale,
                angle: item.angle || 0,
            };
            await drawImage(canvas, pages[item.index], box);
        }
        const sheetMosaics = Array.isArray(mosaicsBySheet && mosaicsBySheet[sIdx]) ? mosaicsBySheet[sIdx] : [];
        for (const mosaic of sheetMosaics) {
            drawMosaicOverlay(canvas, mosaic, width, height);
        }
        const sheetStrokes = Array.isArray(strokesBySheet && strokesBySheet[sIdx]) ? strokesBySheet[sIdx] : [];
        for (const stroke of sheetStrokes) {
            drawBrushOverlay(canvas, stroke, width, height);
        }
        const sheetShapes = Array.isArray(shapesBySheet && shapesBySheet[sIdx]) ? shapesBySheet[sIdx] : [];
        for (const shape of sheetShapes) {
            drawShapeOverlay(canvas, shape, width, height);
        }
        const sheetStamps = Array.isArray(stampsBySheet && stampsBySheet[sIdx]) ? stampsBySheet[sIdx] : [];
        for (const stamp of sheetStamps) {
            await drawStampOverlay(canvas, stamp, width, height);
        }
        const sheetTexts = Array.isArray(textsBySheet && textsBySheet[sIdx]) ? textsBySheet[sIdx] : [];
        for (const textItem of sheetTexts) {
            drawTextOverlay(canvas, textItem, width, height);
        }
        output.push(await saveCanvas(canvas, width, height));
    }
    return output;
}

module.exports = {
    PAPER,
    LAYOUT_MODES,
    COLLAGE_PRESETS,
    resolveLayoutMode,
    DEFAULT_MARGINS,
    MAX_MARGIN,
    getImageInfo,
    detectDocument,
    layoutPages,
    processPage,
    processPages,
    createSheetSampler,
    sampleSheetColor,
    drawShapeOverlay,
    drawBrushOverlay,
    drawMosaicOverlay,
    renderAnnotationObjectPreview,
    renderSheetAnnotationsPreview,
    createWatermark,
    enhancePixels,
};

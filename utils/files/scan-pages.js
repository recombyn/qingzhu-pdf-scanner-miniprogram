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

async function processPages(pages, sheets, onProgress, shouldCancel, stampsBySheet, textsBySheet) {
    const output = [];
    let current = 0;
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
    createWatermark,
    enhancePixels,
};

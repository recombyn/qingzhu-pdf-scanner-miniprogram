const documentScan = require('./document-scan');
const pdfClient = require('./pdf-client');
const MAX_SIDE = 2200;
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
        desc: '一图一页，纸张高度按图片原比例',
        paper: { width: 210, height: 297 },
        fixedPaper: false,
        combine: false,
    },
    {
        key: 'a4',
        label: 'A4',
        desc: '标准 A4 纸（210×297mm），每页一张居中适配',
        paper: { width: 210, height: 297 },
        fixedPaper: true,
        combine: false,
    },
    {
        key: 'a3',
        label: 'A3',
        desc: '标准 A3 纸（297×420mm），适合大图与工程图纸',
        paper: { width: 297, height: 420 },
        fixedPaper: true,
        combine: false,
    },
    {
        key: 'a5',
        label: 'A5',
        desc: '标准 A5 纸（148×210mm），适合便签与小册子',
        paper: { width: 148, height: 210 },
        fixedPaper: true,
        combine: false,
    },
];

function resolveLayoutMode(modeOrCombine) {
    if (modeOrCombine === true || modeOrCombine === 'a4-combine') return COMBINE_PRESET;
    if (!modeOrCombine || modeOrCombine === false) return LAYOUT_MODES[0];
    return LAYOUT_MODES.find(item => item.key === modeOrCombine) || LAYOUT_MODES[0];
}

function gridSheetStyle(width, height) {
    const ratio = Math.max(0.1, height / Math.max(1, width));
    if (ratio > GRID_BOX_RATIO) {
        return 'width:' + (GRID_BOX_RATIO / ratio * 100).toFixed(2) + '%;height:100%;';
    }
    return 'width:100%;height:' + (ratio / GRID_BOX_RATIO * 100).toFixed(2) + '%;';
}

function boxStyle(box, sheet) {
    return 'left:' + box.x / sheet.width * 100 + '%;top:' + box.y / sheet.height * 100
        + '%;width:' + box.width / sheet.width * 100 + '%;height:' + box.height / sheet.height * 100 + '%;';
}

// 支持跟随原图、A4、A4 拼页、A3、A5；同时兼容旧布尔参数 combine。
function layoutPages(pages, modeOrCombine = false) {
    const preset = resolveLayoutMode(modeOrCombine);
    const { paper, fixedPaper, combine } = preset;
    const ppm = Math.floor(MAX_SIDE / paper.height);
    const sheetWidth = paper.width * ppm;
    const sheetHeight = paper.height * ppm;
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
        const item = { index, x: area.x + (area.width - width) / 2, y: itemY, width, height };
        item.style = boxStyle(item, sheet);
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
    context.fillStyle = '#FFFFFF';
    context.fillRect(0, 0, width, height);
    return canvas;
}

async function drawImage(canvas, page, box) {
    const context = canvas.getContext('2d');
    if (page.processedPath) {
        const ready = await loadImage(canvas, page.processedPath);
        context.drawImage(ready, box.x, box.y, box.width, box.height);
        return;
    }
    const source = imageGeometry(page);
    const image = await loadImage(canvas, page.sourcePath);
    const { x, y, width, height } = box;
    const sideways = source.rotation === 90 || source.rotation === 270;
    const w = sideways ? height : width;
    const h = sideways ? width : height;
    context.translate(x + width / 2, y + height / 2);
    context.rotate(source.rotation * Math.PI / 180);
    context.drawImage(image, ...source.crop, -w / 2, -h / 2, w, h);
    context.setTransform(1, 0, 0, 1, 0, 0);
    // 同一页各张图的滤镜互不影响。
    const left = Math.round(x);
    const top = Math.round(y);
    const pixelWidth = Math.round(x + width) - left;
    const pixelHeight = Math.round(y + height) - top;
    if (pixelWidth && pixelHeight) enhancePixels(context, pixelWidth, pixelHeight, page.filter, left, top);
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
            quality: 0.9,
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

async function processPages(pages, sheets, onProgress, shouldCancel) {
    const output = [];
    let current = 0;
    for (const sheet of sheets) {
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
            };
            await drawImage(canvas, pages[item.index], box);
        }
        output.push(await saveCanvas(canvas, width, height));
    }
    return output;
}

module.exports = {
    PAPER,
    LAYOUT_MODES,
    resolveLayoutMode,
    DEFAULT_MARGINS,
    MAX_MARGIN,
    getImageInfo,
    detectDocument,
    layoutPages,
    processPage,
    processPages,
    enhancePixels,
};

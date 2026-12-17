const MAX_SIDE = 2200;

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

function enhancePixels(context, width, height, filter) {
    if (!filter || filter === 'original') return;
    let imageData;
    try {
        imageData = context.getImageData(0, 0, width, height);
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
    context.putImageData(imageData, 0, 0);
}

async function processPage(page) {
    if (typeof wx.createOffscreenCanvas !== 'function') {
        throw new Error('当前微信版本不支持本地扫描增强');
    }
    const sourcePath = page.sourcePath || page.path;
    const info = await getImageInfo(sourcePath);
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
    const scale = Math.min(1, MAX_SIDE / Math.max(rotatedWidth, rotatedHeight));
    const width = Math.max(1, Math.round(rotatedWidth * scale));
    const height = Math.max(1, Math.round(rotatedHeight * scale));
    const canvas = wx.createOffscreenCanvas({ type: '2d', width, height });
    const context = canvas.getContext('2d');
    const image = await loadImage(canvas, sourcePath);

    context.fillStyle = '#FFFFFF';
    context.fillRect(0, 0, width, height);
    context.translate(width / 2, height / 2);
    context.rotate(rotation * Math.PI / 180);
    context.drawImage(
        image,
        info.width * left,
        info.height * top,
        sourceWidth,
        sourceHeight,
        -sourceWidth * scale / 2,
        -sourceHeight * scale / 2,
        sourceWidth * scale,
        sourceHeight * scale
    );
    context.setTransform(1, 0, 0, 1, 0, 0);
    enhancePixels(context, width, height, page.filter);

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
    return { path, width, height, filter: page.filter || 'original' };
}

async function processPages(pages, onProgress, shouldCancel) {
    const output = [];
    for (let index = 0; index < pages.length; index += 1) {
        if (typeof shouldCancel === 'function' && shouldCancel()) {
            const error = new Error('已取消处理');
            error.cancelled = true;
            throw error;
        }
        if (typeof onProgress === 'function') onProgress(index + 1, pages.length);
        output.push(await processPage(pages[index]));
    }
    return output;
}

module.exports = {
    processPage,
    processPages,
    enhancePixels,
};

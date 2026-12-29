const FEATURED_TOOLS = [
    {
        key: 'scan',
        label: '文档扫描',
        description: '拍照或选图扫描成PDF',
        icon: '/assets/icons/card-scan.svg',
    },
    {
        key: 'pdf-word',
        label: 'PDF转Word',
        description: '将PDF文件转换为Word文件',
        icon: '/assets/icons/card-pdf-word.svg',
    },
    {
        key: 'word-pdf',
        label: 'Word转PDF',
        description: '将Word文件转换为PDF文件',
        icon: '/assets/icons/card-word-pdf.svg',
    },
    {
        key: 'pdf-excel',
        label: 'PDF转Excel',
        description: '将PDF文件转换为Excel文件',
        icon: '/assets/icons/card-pdf-excel.svg',
    },
    {
        key: 'excel-pdf',
        label: 'Excel转PDF',
        description: '将Excel文件转换为PDF文件',
        icon: '/assets/icons/card-excel-pdf.svg',
    },
    {
        key: 'compress',
        label: 'PDF压缩',
        description: '减少PDF的文件大小',
        icon: '/assets/icons/card-pdf-compress.svg',
    },
    {
        key: 'merge',
        label: 'PDF合并',
        description: '将多个PDF文件合并为一个',
        icon: '/assets/icons/card-pdf-merge.svg',
    },
    {
        key: 'image-pdf',
        label: '图片转PDF',
        description: '将多张图片合成为PDF文件',
        icon: '/assets/icons/card-image-pdf.svg',
    },
];

const CATEGORIES = [
    {
        key: 'scan-ocr',
        label: '扫描与OCR',
        items: [
            {
                key: 'scan',
                label: '文档扫描',
                description: '拍照或选图扫描成PDF',
                icon: '/assets/icons/card-scan.svg',
                extensions: ['jpg', 'jpeg', 'png'],
                engine: 'camera',
                ready: true,
            },
            {
                key: 'image-dewarp',
                label: '图片矫正',
                description: '拍照文档自动裁切、扶正与去阴影',
                icon: '/assets/icons/card-image-dewarp.svg',
                extensions: ['jpg', 'jpeg', 'png', 'webp'],
                engine: 'duhui',
                outputFormat: 'jpg',
                ready: true,
            },
            {
                key: 'image-pdf',
                label: '图片转PDF',
                description: '选择多张图片直接合成为PDF',
                icon: '/assets/icons/card-image-pdf.svg',
                extensions: ['jpg', 'jpeg', 'png', 'webp'],
                engine: 'duhui',
                outputFormat: 'pdf',
                ready: true,
            },
            {
                key: 'ocr',
                label: 'OCR转Word',
                description: '扫描件/拍照件识别转Word',
                icon: '/assets/icons/card-ocr.svg',
                extensions: ['jpg', 'jpeg', 'png', 'webp', 'pdf'],
                engine: 'duhui',
                outputFormat: 'docx',
                duhuiOptions: { ocrMode: 'auto', ocrLanguage: 'zh-CN' },
                ready: true,
            },
            {
                key: 'ocr-excel',
                label: 'OCR转Excel',
                description: '拍照或扫描表格识别转Excel',
                icon: '/assets/icons/card-ocr-excel.svg',
                extensions: ['jpg', 'jpeg', 'png', 'webp', 'pdf'],
                engine: 'duhui',
                outputFormat: 'xlsx',
                duhuiOptions: { ocrMode: 'auto', ocrLanguage: 'zh-CN' },
                ready: true,
            },
        ],
    },
    {
        key: 'convert',
        label: 'PDF转换',
        items: [
            {
                key: 'pdf-word',
                label: 'PDF转Word',
                description: '将PDF转换为可编辑Word',
                icon: '/assets/icons/card-pdf-word.svg',
                extensions: ['pdf'],
                engine: 'duhui',
                outputFormat: 'docx',
                ready: true,
            },
            {
                key: 'word-pdf',
                label: 'Word转PDF',
                description: '将Word文档转换为PDF',
                icon: '/assets/icons/card-word-pdf.svg',
                extensions: ['doc', 'docx'],
                engine: 'duhui',
                outputFormat: 'pdf',
                ready: true,
            },
            {
                key: 'pdf-excel',
                label: 'PDF转Excel',
                description: '将PDF表格转换为Excel',
                icon: '/assets/icons/card-pdf-excel.svg',
                extensions: ['pdf'],
                engine: 'duhui',
                outputFormat: 'xlsx',
                ready: true,
            },
            {
                key: 'excel-pdf',
                label: 'Excel转PDF',
                description: '将Excel表格转换为PDF',
                icon: '/assets/icons/card-excel-pdf.svg',
                extensions: ['xls', 'xlsx'],
                engine: 'duhui',
                outputFormat: 'pdf',
                ready: true,
            },
            {
                key: 'pdf-ppt',
                label: 'PDF转PPT',
                description: '将PDF页面转换为PPT',
                icon: '/assets/icons/card-pdf-ppt.svg',
                extensions: ['pdf'],
                engine: 'duhui',
                outputFormat: 'pptx',
                ready: true,
            },
            {
                key: 'ppt-pdf',
                label: 'PPT转PDF',
                description: '将PPT演示文稿转为PDF',
                icon: '/assets/icons/card-ppt-pdf.svg',
                extensions: ['ppt', 'pptx'],
                engine: 'duhui',
                outputFormat: 'pdf',
                ready: true,
            },
            {
                key: 'ofd-pdf',
                label: 'OFD转PDF',
                description: '电子发票与OFD版式转PDF',
                icon: '/assets/icons/card-ofd-pdf.svg',
                extensions: ['ofd'],
                engine: 'duhui',
                outputFormat: 'pdf',
                ready: true,
            },
            {
                key: 'pdf-ofd',
                label: 'PDF转OFD',
                description: '将PDF转为国标OFD版式',
                icon: '/assets/icons/card-pdf-ofd.svg',
                extensions: ['pdf'],
                engine: 'duhui',
                outputFormat: 'ofd',
                ready: true,
            },
            {
                key: 'pdf-image',
                label: 'PDF转图片',
                description: '把PDF逐页导出高清JPG/PNG',
                icon: '/assets/icons/card-pdf-image.svg',
                extensions: ['pdf'],
                engine: 'duhui',
                outputFormat: 'jpg',
                ready: true,
            },
            {
                key: 'pdf-long-image',
                label: 'PDF转长图',
                description: '多页PDF拼成一张高清长图',
                icon: '/assets/icons/card-pdf-image.svg',
                extensions: ['pdf'],
                engine: 'duhui',
                outputFormat: 'jpg',
                duhuiOptions: { imageOutputMode: 'longImage', longImageWidth: 1200 },
                ready: true,
            },
            {
                key: 'wps-pdf',
                label: 'WPS转PDF',
                description: 'WPS文字/表格/演示转PDF',
                icon: '/assets/icons/card-wps-pdf.svg',
                extensions: ['wps', 'et', 'dps'],
                engine: 'duhui',
                outputFormat: 'pdf',
                ready: true,
            },
            {
                key: 'caj-pdf',
                label: 'CAJ转PDF',
                description: '将知网CAJ文献转换为PDF',
                icon: '/assets/icons/card-caj-pdf.svg',
                extensions: ['caj'],
                engine: 'duhui',
                outputFormat: 'pdf',
                ready: true,
            },
            {
                key: 'pdf-cad',
                label: 'PDF转CAD',
                description: '将工程PDF转换为DXF/DWG图纸',
                icon: '/assets/icons/card-pdf-cad.svg',
                extensions: ['pdf'],
                engine: 'duhui',
                outputFormat: 'dxf',
                ready: true,
            },
            {
                key: 'cad-pdf',
                label: 'CAD转PDF',
                description: '将DWG/DXF图纸转为PDF',
                icon: '/assets/icons/card-cad-pdf.svg',
                extensions: ['dwg', 'dxf'],
                engine: 'duhui',
                outputFormat: 'pdf',
                ready: true,
            },
            {
                key: 'pdf-txt',
                label: 'PDF转TXT',
                description: '提取PDF文字保存为TXT',
                icon: '/assets/icons/card-pdf-txt.svg',
                extensions: ['pdf'],
                engine: 'duhui',
                outputFormat: 'txt',
                ready: true,
            },
            {
                key: 'txt-pdf',
                label: 'TXT转PDF',
                description: '将TXT纯文本转换为PDF',
                icon: '/assets/icons/card-txt-pdf.svg',
                extensions: ['txt'],
                engine: 'duhui',
                outputFormat: 'pdf',
                ready: true,
            },
            {
                key: 'pdf-md',
                label: 'PDF转Markdown',
                description: '将PDF提取为Markdown文档',
                icon: '/assets/icons/card-pdf-md.svg',
                extensions: ['pdf'],
                engine: 'duhui',
                outputFormat: 'md',
                ready: true,
            },
            {
                key: 'pdf-html',
                label: 'PDF转HTML',
                description: '将PDF文档转换为HTML网页',
                icon: '/assets/icons/card-pdf-html.svg',
                extensions: ['pdf'],
                engine: 'duhui',
                outputFormat: 'html',
                ready: true,
            },
            {
                key: 'office-image',
                label: 'Office转图片',
                description: 'Word/Excel/PPT转高清图片',
                icon: '/assets/icons/card-office-image.svg',
                extensions: ['doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx'],
                engine: 'duhui',
                outputFormat: 'jpg',
                ready: true,
            },
        ],
    },
    {
        key: 'operate',
        label: 'PDF操作',
        items: [
            {
                key: 'merge',
                label: 'PDF合并',
                description: '多个PDF按顺序合并为一个',
                icon: '/assets/icons/card-pdf-merge.svg',
                extensions: ['pdf'],
                engine: 'duhui',
                outputFormat: 'pdf',
                ready: true,
            },
            {
                key: 'split',
                label: 'PDF拆分',
                description: '按页码范围或单页对开拆分',
                icon: '/assets/icons/card-pdf-split.svg',
                extensions: ['pdf'],
                engine: 'duhui',
                outputFormat: 'pdf',
                needsRange: true,
                ready: true,
            },
            {
                key: 'compress',
                label: 'PDF压缩',
                description: '减小PDF体积并保留清晰度',
                icon: '/assets/icons/card-pdf-compress.svg',
                extensions: ['pdf'],
                engine: 'duhui',
                outputFormat: 'pdf',
                duhuiOptions: { compressionLevel: 'medium' },
                ready: true,
            },
            {
                key: 'extract-pages',
                label: '提取页面',
                description: '按页码范围提取生成新PDF',
                icon: '/assets/icons/card-extract-pages.svg',
                extensions: ['pdf'],
                engine: 'duhui',
                outputFormat: 'pdf',
                needsRange: true,
                ready: true,
            },
            {
                key: 'pdf-encrypt',
                label: 'PDF加密',
                description: '为PDF设置打开密码保护',
                icon: '/assets/icons/card-pdf-lock.svg',
                extensions: ['pdf'],
                engine: 'duhui',
                outputFormat: 'pdf',
                needsPassword: true,
                ready: true,
            },
            {
                key: 'watermark',
                label: '批量水印',
                description: '为PDF添加自定义文字水印',
                icon: '/assets/icons/card-watermark.svg',
                extensions: ['pdf'],
                engine: 'duhui',
                outputFormat: 'pdf',
                needsWatermark: true,
                ready: true,
            },
        ],
    },
];

function getTool(key) {
    for (const category of CATEGORIES) {
        for (const item of category.items) {
            if (item.key === key) {
                return Object.assign({
                    categoryKey: category.key,
                    categoryLabel: category.label,
                }, item);
            }
        }
    }
    return null;
}

const CATEGORY_TOOL_KEYS = {
    '扫描转Word': 'ocr',
    '扫描转Excel': 'ocr-excel',
    '批量水印': 'watermark',
    'PDF压缩': 'compress',
};

function getToolByCategory(category) {
    const label = String(category || '').trim();
    if (!label) return null;
    for (const group of CATEGORIES) {
        for (const item of group.items) {
            if (item.label === label) return getTool(item.key);
        }
    }
    const key = CATEGORY_TOOL_KEYS[label];
    return key ? getTool(key) : null;
}

function getToolsForExtension(extension) {
    const ext = String(extension || '').trim().toLowerCase().replace(/^\./, '');
    if (!ext) return [];
    const order = ext === 'pdf'
        ? ['convert', 'operate', 'scan-ocr']
        : ['convert', 'scan-ocr', 'operate'];
    const orderedGroups = order
        .map(key => CATEGORIES.find(group => group.key === key))
        .filter(Boolean);
    const matched = [];
    const seen = new Set();
    for (const group of orderedGroups) {
        for (const item of group.items) {
            if (!item || item.engine !== 'duhui' || !item.ready) continue;
            if (!Array.isArray(item.extensions) || !item.extensions.includes(ext)) continue;
            if (seen.has(item.key)) continue;
            seen.add(item.key);
            matched.push({
                key: item.key,
                label: item.label,
                icon: item.icon,
                categoryKey: group.key,
            });
        }
    }
    return matched;
}

module.exports = {
    featuredTools: FEATURED_TOOLS,
    categories: CATEGORIES,
    getTool,
    getToolByCategory,
    getToolsForExtension,
};

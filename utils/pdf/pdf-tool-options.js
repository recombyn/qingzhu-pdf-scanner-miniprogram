const OCR_MODE_OPTIONS = [
    { value: 'off', label: '关闭' },
    { value: 'auto', label: '自动识别' },
    { value: 'force', label: '强力防乱码' },
];

const OCR_LANGUAGE_OPTIONS = [
    { value: 'zh-CN', label: '简中' },
    { value: 'en', label: '英文' },
    { value: 'zh-TW', label: '繁中' },
    { value: 'ja', label: '日文' },
    { value: 'ko', label: '韩文' },
];

const COMPRESSION_OPTIONS = [
    { value: 'low', label: '轻度 · 高清' },
    { value: 'medium', label: '标准 · 推荐' },
    { value: 'high', label: '强力 · 最小' },
];

const COMPRESSION_WITH_NONE_OPTIONS = [
    { value: 'none', label: '原质' },
    { value: 'low', label: '轻度' },
    { value: 'medium', label: '标准' },
    { value: 'high', label: '强力' },
];

const IMAGE_FORMAT_OPTIONS = [
    { value: 'jpg', label: 'JPG 通用' },
    { value: 'png', label: 'PNG 无损' },
];

const IMAGE_RESOLUTION_OPTIONS = [
    { value: '1200', label: '标清 1200px' },
    { value: '2000', label: '高清 2000px' },
    { value: '0', label: '原图尺寸' },
];

const LONG_IMAGE_WIDTH_OPTIONS = [
    { value: '800', label: '标清 800px' },
    { value: '1200', label: '高清 1200px' },
    { value: '2000', label: '超清 2000px' },
];

const WATERMARK_COLOR_OPTIONS = [
    { value: '#666666', label: '灰', color: '#666666' },
    { value: '#111111', label: '黑', color: '#111111' },
    { value: '#D93829', label: '红', color: '#D93829' },
    { value: '#2B6CE6', label: '蓝', color: '#2B6CE6' },
    { value: '#2F855A', label: '绿', color: '#2F855A' },
];

function pageRangeField(section, options) {
    const opts = options || {};
    return {
        key: 'pageRanges',
        label: opts.label || '转换页码（选填）',
        help: opts.help || '支持单页、区间或开放页尾，如 1,3-5 或 1-；留空默认全部页',
        type: 'text',
        section: section || 'advanced',
        placeholder: opts.placeholder || '留空默认全部，如 1-3,5',
        maxlength: 80,
        defaultValue: opts.defaultValue !== undefined ? opts.defaultValue : '',
        required: !!opts.required,
        showWhen: opts.showWhen || null,
    };
}

function sourcePasswordField(label) {
    return {
        key: 'sourcePassword',
        label: label || '源文件密码（选填）',
        help: '若原文件已设打开密码，可填写以便正常转换',
        type: 'password',
        section: 'advanced',
        placeholder: '无密码请留空',
        maxlength: 40,
        defaultValue: '',
    };
}

function ocrFields(defaultMode) {
    return [
        {
            key: 'ocrMode',
            label: '扫描版 OCR 识别',
            help: '扫描件或文字乱码时建议开启自动或强力识别',
            type: 'segmented',
            section: 'primary',
            options: OCR_MODE_OPTIONS,
            defaultValue: defaultMode || 'off',
        },
        {
            key: 'ocrLanguage',
            label: '识别语言',
            type: 'segmented',
            section: 'advanced',
            options: OCR_LANGUAGE_OPTIONS,
            defaultValue: 'zh-CN',
            showWhen: { key: 'ocrMode', notEquals: 'off' },
        },
    ];
}

function getToolOptionSchema(mode) {
    let fields = [];
    switch (mode) {
    case 'compress':
        fields = [
            {
                key: 'compressionLevel',
                label: '压缩强度',
                help: '轻度画质最清晰，强力压缩体积最小',
                type: 'segmented',
                section: 'primary',
                options: COMPRESSION_OPTIONS,
                defaultValue: 'medium',
            },
            {
                key: 'pdfImageOnly',
                label: '转为纯图片 PDF',
                help: '页面转为图片，防止文字被复制或二次编辑',
                type: 'switch',
                section: 'advanced',
                defaultValue: false,
            },
            {
                key: 'pdfFlattenAnnotations',
                label: '合并批注与表单',
                help: '将批注、签名固化到正文，防止打印丢失',
                type: 'switch',
                section: 'advanced',
                defaultValue: false,
            },
            sourcePasswordField(),
        ];
        break;

    case 'watermark':
        fields = [
            {
                key: 'watermarkText',
                label: '水印文字',
                help: '最多 15 个字符，支持中英文与数字',
                type: 'text',
                section: 'primary',
                placeholder: '例如：仅供内部审阅',
                maxlength: 15,
                showCount: true,
                required: true,
                defaultValue: '',
            },
            {
                key: 'watermarkLayout',
                label: '水印排布',
                type: 'segmented',
                section: 'primary',
                options: [
                    { value: 'tiled', label: '满屏平铺' },
                    { value: 'center', label: '居中单行' },
                ],
                defaultValue: 'tiled',
            },
            {
                key: 'watermarkOpacityPercent',
                label: '透明度',
                type: 'segmented',
                section: 'primary',
                options: [
                    { value: '15', label: '淡 15%' },
                    { value: '25', label: '适中 25%' },
                    { value: '45', label: '深 45%' },
                ],
                defaultValue: '25',
            },
            {
                key: 'watermarkColor',
                label: '水印颜色',
                type: 'color',
                section: 'primary',
                options: WATERMARK_COLOR_OPTIONS,
                defaultValue: '#666666',
            },
            {
                key: 'watermarkFontSizePt',
                label: '水印字号',
                type: 'segmented',
                section: 'advanced',
                options: [
                    { value: '18', label: '小 (18pt)' },
                    { value: '24', label: '中 (24pt)' },
                    { value: '36', label: '大 (36pt)' },
                ],
                defaultValue: '24',
            },
            sourcePasswordField(),
        ];
        break;

    case 'pdf-encrypt':
        fields = [
            {
                key: 'pdfUserPassword',
                label: '文档打开密码',
                help: '请输入 4-20 位密码，打开文档时必须验证',
                type: 'password',
                section: 'primary',
                placeholder: '请输入 4-20 位打开密码',
                maxlength: 20,
                required: true,
                defaultValue: '',
            },
            {
                key: 'pdfPermissions',
                label: '允许的文档权限',
                help: '可多选；取消全部勾选则禁止打印、复制与编辑',
                type: 'multiselect',
                section: 'primary',
                options: [
                    { value: 'print', label: '允许打印' },
                    { value: 'copy', label: '允许复制' },
                    { value: 'edit', label: '允许编辑' },
                ],
                defaultValue: ['print'],
            },
            sourcePasswordField('原文档密码（若已加密）'),
        ];
        break;

    case 'split':
        fields = [
            {
                key: 'splitMode',
                label: '拆分方式',
                help: '按页码拆分保留指定页；对开拆分适合双页试卷/扫描对开页',
                type: 'segmented',
                section: 'primary',
                options: [
                    { value: 'range', label: '按页码范围' },
                    { value: 'spread', label: '单页对开拆分' },
                ],
                defaultValue: 'range',
            },
            pageRangeField('primary', {
                label: '拆分页码范围',
                help: '支持单页或区间，例如 1,2-3,5',
                placeholder: '例如 1-3 或 1,3-5',
                defaultValue: '1-3',
                required: true,
                showWhen: { key: 'splitMode', equals: 'range' },
            }),
            {
                key: 'pageSplitCount',
                label: '每页均分为几页',
                help: '将宽幅单页按横向均等拆分为多页',
                type: 'segmented',
                section: 'primary',
                options: [
                    { value: '2', label: '1 拆 2 页' },
                    { value: '3', label: '1 拆 3 页' },
                    { value: '4', label: '1 拆 4 页' },
                ],
                defaultValue: '2',
                showWhen: { key: 'splitMode', equals: 'spread' },
            },
            sourcePasswordField(),
        ];
        break;

    case 'extract-pages':
        fields = [
            pageRangeField('primary', {
                label: '提取页码',
                help: '支持单页或区间，例如 1,2-3,5',
                placeholder: '例如 1,2-3,5',
                defaultValue: '1-3',
                required: true,
            }),
            sourcePasswordField(),
        ];
        break;

    case 'image-dewarp':
        fields = [
            {
                key: 'outputFormat',
                label: '导出格式',
                type: 'segmented',
                section: 'primary',
                options: [
                    { value: 'jpg', label: '高清 JPG' },
                    { value: 'png', label: '无损 PNG' },
                    { value: 'pdf', label: 'PDF 文档' },
                ],
                defaultValue: 'jpg',
            },
            {
                key: 'dewarp',
                label: '自动切边矫正',
                help: '智能识别身份证/文档四角，裁掉框外桌面并拉平透视弯曲',
                type: 'switch',
                section: 'primary',
                defaultValue: true,
            },
            {
                key: 'deskew',
                label: '自动倾斜扶正',
                help: '自动纠正拍歪、倾斜角度',
                type: 'switch',
                section: 'primary',
                defaultValue: true,
            },
            {
                key: 'grayscale',
                label: '黑白灰度输出',
                type: 'switch',
                section: 'advanced',
                defaultValue: false,
            },
            {
                key: 'splitSpreadPages',
                label: '双页自动拆分',
                help: '横拍双页试卷/书页自动拆分为 2 页',
                type: 'switch',
                section: 'advanced',
                defaultValue: false,
            },
            {
                key: 'pageSize',
                label: 'PDF 页面尺寸',
                type: 'segmented',
                section: 'advanced',
                options: [
                    { value: 'source', label: '跟随原图' },
                    { value: 'a4', label: 'A4' },
                    { value: 'a3', label: 'A3' },
                    { value: 'a5', label: 'A5' },
                ],
                defaultValue: 'source',
                showWhen: { key: 'outputFormat', equals: 'pdf' },
            },
            {
                key: 'ocrSearchable',
                label: 'OCR 可搜索文字 PDF',
                help: '识别文档文字，使生成的 PDF 支持选中与搜索',
                type: 'switch',
                section: 'advanced',
                defaultValue: false,
                showWhen: { key: 'outputFormat', equals: 'pdf' },
            },
        ];
        break;

    case 'image-pdf':
        fields = [
            {
                key: 'pageSize',
                label: 'PDF 页面尺寸',
                type: 'segmented',
                section: 'primary',
                options: [
                    { value: 'source', label: '跟随原图' },
                    { value: 'a4', label: 'A4' },
                    { value: 'a3', label: 'A3' },
                    { value: 'a5', label: 'A5' },
                ],
                defaultValue: 'source',
            },
            {
                key: 'compressionLevel',
                label: '压缩质量',
                type: 'segmented',
                section: 'primary',
                options: COMPRESSION_WITH_NONE_OPTIONS,
                defaultValue: 'medium',
            },
            {
                key: 'ocrSearchable',
                label: '生成可搜索文字 PDF',
                help: '开启 OCR，使图片生成的 PDF 支持选中和搜索文字',
                type: 'switch',
                section: 'advanced',
                defaultValue: false,
            },
            {
                key: 'grayscale',
                label: '转为黑白灰度',
                help: '适合纸质资料归档与黑白打印',
                type: 'switch',
                section: 'advanced',
                defaultValue: false,
            },
        ];
        break;

    case 'pdf-image':
        fields = [
            {
                key: 'outputFormat',
                label: '输出图片格式',
                type: 'segmented',
                section: 'primary',
                options: IMAGE_FORMAT_OPTIONS,
                defaultValue: 'jpg',
            },
            {
                key: 'imageMaxDimension',
                label: '输出清晰度',
                type: 'segmented',
                section: 'primary',
                options: IMAGE_RESOLUTION_OPTIONS,
                defaultValue: '2000',
            },
            {
                key: 'grayscale',
                label: '黑白灰度输出',
                type: 'switch',
                section: 'advanced',
                defaultValue: false,
            },
            pageRangeField('advanced'),
            sourcePasswordField(),
        ];
        break;

    case 'pdf-long-image':
        fields = [
            {
                key: 'outputFormat',
                label: '输出图片格式',
                type: 'segmented',
                section: 'primary',
                options: IMAGE_FORMAT_OPTIONS,
                defaultValue: 'jpg',
            },
            {
                key: 'longImageWidth',
                label: '长图清晰度（宽度）',
                type: 'segmented',
                section: 'primary',
                options: LONG_IMAGE_WIDTH_OPTIONS,
                defaultValue: '1200',
            },
            {
                key: 'grayscale',
                label: '黑白灰度输出',
                type: 'switch',
                section: 'advanced',
                defaultValue: false,
            },
            pageRangeField('advanced'),
            sourcePasswordField(),
        ];
        break;

    case 'office-image':
        fields = [
            {
                key: 'outputFormat',
                label: '输出图片格式',
                type: 'segmented',
                section: 'primary',
                options: IMAGE_FORMAT_OPTIONS,
                defaultValue: 'jpg',
            },
            {
                key: 'imageMaxDimension',
                label: '输出清晰度',
                type: 'segmented',
                section: 'primary',
                options: IMAGE_RESOLUTION_OPTIONS,
                defaultValue: '2000',
            },
            {
                key: 'grayscale',
                label: '黑白灰度输出',
                type: 'switch',
                section: 'advanced',
                defaultValue: false,
            },
            sourcePasswordField(),
        ];
        break;

    case 'pdf-word':
    case 'ocr':
        fields = ocrFields(mode === 'ocr' ? 'auto' : 'off').concat([
            {
                key: 'wordLayout',
                label: 'Word 排版模式',
                help: '流式模式更易二次编辑，固定模式最大程度还原原版式',
                type: 'segmented',
                section: 'primary',
                options: [
                    { value: 'flow', label: '流式易编辑' },
                    { value: 'fixed', label: '还原原排版' },
                ],
                defaultValue: 'flow',
            },
            {
                key: 'wordIncludeImages',
                label: '保留文档内图片',
                type: 'switch',
                section: 'advanced',
                defaultValue: true,
            },
            pageRangeField('advanced'),
            sourcePasswordField(),
        ]);
        break;

    case 'pdf-excel':
    case 'ocr-excel':
        fields = ocrFields(mode === 'ocr-excel' ? 'auto' : 'off').concat([
            {
                key: 'excelSheetMode',
                label: '工作表拆分方式',
                type: 'segmented',
                section: 'primary',
                options: [
                    { value: 'auto', label: '智能识别' },
                    { value: 'singleSheet', label: '合并为一表' },
                    { value: 'sheetPerPage', label: '每页一表' },
                ],
                defaultValue: 'auto',
            },
            pageRangeField('advanced'),
            sourcePasswordField(),
        ]);
        break;

    case 'pdf-ppt':
        fields = ocrFields('off').concat([
            pageRangeField('advanced'),
            sourcePasswordField(),
        ]);
        break;

    case 'excel-pdf':
        fields = [
            {
                key: 'pageOrientation',
                label: '页面方向',
                help: '宽表格推荐选择「横向排版」，避免列被截断',
                type: 'segmented',
                section: 'primary',
                options: [
                    { value: 'auto', label: '跟随原表' },
                    { value: 'landscape', label: '横向排版' },
                    { value: 'portrait', label: '竖向排版' },
                ],
                defaultValue: 'auto',
            },
            {
                key: 'pageSize',
                label: '纸张尺寸',
                type: 'segmented',
                section: 'primary',
                options: [
                    { value: 'auto', label: '跟随原表' },
                    { value: 'a4', label: 'A4' },
                    { value: 'a3', label: 'A3' },
                ],
                defaultValue: 'auto',
            },
            {
                key: 'excelShowGridlines',
                label: '显示单元格网格线',
                type: 'switch',
                section: 'advanced',
                defaultValue: false,
            },
            {
                key: 'excelCenterOnPage',
                label: '表格内容居中对齐',
                type: 'switch',
                section: 'advanced',
                defaultValue: false,
            },
            sourcePasswordField(),
        ];
        break;

    case 'ppt-pdf':
        fields = [
            {
                key: 'powerPointLayout',
                label: '幻灯片讲义排版',
                type: 'segmented',
                section: 'primary',
                options: [
                    { value: 'slides', label: '每页 1 张' },
                    { value: 'twoSlideHandout', label: '每页 2 张' },
                    { value: 'fourSlideHandout', label: '每页 4 张' },
                    { value: 'sixSlideHandout', label: '每页 6 张' },
                ],
                defaultValue: 'slides',
            },
            {
                key: 'compressionLevel',
                label: 'PDF 压缩质量',
                type: 'segmented',
                section: 'advanced',
                options: COMPRESSION_WITH_NONE_OPTIONS,
                defaultValue: 'none',
            },
            sourcePasswordField(),
        ];
        break;

    case 'word-pdf':
        fields = [
            {
                key: 'compressionLevel',
                label: 'PDF 输出质量',
                type: 'segmented',
                section: 'primary',
                options: COMPRESSION_WITH_NONE_OPTIONS,
                defaultValue: 'none',
            },
            {
                key: 'wordShowMarkup',
                label: '保留修订与批注标记',
                type: 'switch',
                section: 'advanced',
                defaultValue: false,
            },
            {
                key: 'pageOrientation',
                label: '页面方向',
                type: 'segmented',
                section: 'advanced',
                options: [
                    { value: 'auto', label: '跟随文档' },
                    { value: 'portrait', label: '竖向' },
                    { value: 'landscape', label: '横向' },
                ],
                defaultValue: 'auto',
            },
            sourcePasswordField(),
        ];
        break;

    case 'txt-pdf':
        fields = [
            {
                key: 'pageSize',
                label: '纸张尺寸',
                type: 'segmented',
                section: 'primary',
                options: [
                    { value: 'a4', label: 'A4' },
                    { value: 'a3', label: 'A3' },
                    { value: 'a5', label: 'A5' },
                ],
                defaultValue: 'a4',
            },
            {
                key: 'pageOrientation',
                label: '页面方向',
                type: 'segmented',
                section: 'primary',
                options: [
                    { value: 'portrait', label: '竖向' },
                    { value: 'landscape', label: '横向' },
                ],
                defaultValue: 'portrait',
            },
        ];
        break;

    case 'pdf-txt':
        fields = ocrFields('off').concat([
            {
                key: 'textOutputMode',
                label: '输出文件方式',
                type: 'segmented',
                section: 'primary',
                options: [
                    { value: 'singleFile', label: '合并单文件' },
                    { value: 'filePerPage', label: '按页打包' },
                ],
                defaultValue: 'singleFile',
            },
            {
                key: 'textPreserveLayout',
                label: '尽量保留原始排版',
                type: 'switch',
                section: 'advanced',
                defaultValue: true,
            },
            pageRangeField('advanced'),
            sourcePasswordField(),
        ]);
        break;

    case 'pdf-md':
        fields = ocrFields('off').concat([
            pageRangeField('advanced'),
            sourcePasswordField(),
        ]);
        break;

    case 'pdf-html':
        fields = [
            {
                key: 'htmlOutputMode',
                label: 'HTML 输出结构',
                type: 'segmented',
                section: 'primary',
                options: [
                    { value: 'fullDocument', label: '完整网页' },
                    { value: 'embedded', label: '嵌入式片段' },
                ],
                defaultValue: 'fullDocument',
            },
            {
                key: 'includeOutline',
                label: '生成目录大纲',
                type: 'switch',
                section: 'advanced',
                defaultValue: true,
            },
            pageRangeField('advanced'),
            sourcePasswordField(),
        ];
        break;

    case 'pdf-cad':
        fields = [
            {
                key: 'outputFormat',
                label: '目标图纸格式',
                type: 'segmented',
                section: 'primary',
                options: [
                    { value: 'dxf', label: 'DXF 通用' },
                    { value: 'dwg', label: 'DWG 图纸' },
                ],
                defaultValue: 'dxf',
            },
            pageRangeField('primary', {
                label: '转换页码',
                help: '默认 1- 转换全部页；可指定单页如 1 或区间 1-3',
                placeholder: '默认 1-（全部页）',
                defaultValue: '1-',
                required: false,
            }),
            sourcePasswordField(),
        ];
        break;

    case 'cad-pdf':
        fields = [
            {
                key: 'cadQuality',
                label: '图纸渲染精度',
                type: 'segmented',
                section: 'primary',
                options: [
                    { value: '2', label: '快速' },
                    { value: '3', label: '标准' },
                    { value: '5', label: '高清' },
                ],
                defaultValue: '3',
            },
            {
                key: 'cadIncludeLayers',
                label: '保留 CAD 图层信息',
                type: 'switch',
                section: 'advanced',
                defaultValue: true,
            },
            {
                key: 'cadRemoveEmptyPages',
                label: '自动去除空白页',
                type: 'switch',
                section: 'advanced',
                defaultValue: true,
            },
        ];
        break;

    case 'wps-pdf':
        fields = [
            {
                key: 'compressionLevel',
                label: 'PDF 输出质量',
                type: 'segmented',
                section: 'advanced',
                options: COMPRESSION_WITH_NONE_OPTIONS,
                defaultValue: 'none',
            },
            sourcePasswordField(),
        ];
        break;

    case 'pdf-ofd':
        fields = [
            pageRangeField('advanced'),
            sourcePasswordField(),
        ];
        break;

    case 'ofd-pdf':
    case 'caj-pdf':
        fields = [
            {
                key: 'compressionLevel',
                label: 'PDF 输出质量',
                type: 'segmented',
                section: 'advanced',
                options: COMPRESSION_WITH_NONE_OPTIONS,
                defaultValue: 'none',
            },
        ];
        break;

    default:
        fields = [];
        break;
    }

    const defaults = {};
    fields.forEach(function (field) {
        defaults[field.key] = Array.isArray(field.defaultValue)
            ? field.defaultValue.slice()
            : field.defaultValue;
    });
    return { fields, defaults };
}

function isFieldVisible(field, values) {
    if (!field.showWhen) return true;
    const current = values[field.showWhen.key];
    if (field.showWhen.equals !== undefined) return current === field.showWhen.equals;
    if (field.showWhen.notEquals !== undefined) return current !== field.showWhen.notEquals;
    return true;
}

function decorateField(field, values) {
    const val = values[field.key];
    const decorated = Object.assign({}, field, {
        value: val,
        textLength: typeof val === 'string' ? val.length : 0,
    });
    if (Array.isArray(field.options)) {
        decorated.options = field.options.map(function (opt) {
            const active = field.type === 'multiselect'
                ? (Array.isArray(val) && val.includes(opt.value))
                : (String(val) === String(opt.value));
            return Object.assign({}, opt, { active });
        });
    }
    return decorated;
}

function computeVisibleFields(fields, values) {
    const primaryFields = [];
    const advancedFields = [];
    (fields || []).forEach(function (field) {
        if (!isFieldVisible(field, values)) return;
        const decorated = decorateField(field, values);
        if (field.section === 'advanced') {
            advancedFields.push(decorated);
        } else {
            primaryFields.push(decorated);
        }
    });
    return {
        primaryFields,
        advancedFields,
        hasPrimary: primaryFields.length > 0,
        hasAdvanced: advancedFields.length > 0,
    };
}

function normalizePageRangeText(raw, required) {
    const cleaned = String(raw || '').replace(/，/g, ',').replace(/\s+/g, '');
    if (!cleaned) {
        if (required) throw new Error('请输入页码范围，例如 1,2-3,5');
        return '';
    }
    const parts = cleaned.split(',').filter(Boolean);
    if (!parts.length) {
        if (required) throw new Error('请输入页码范围，例如 1,2-3,5');
        return '';
    }
    const normalized = parts.map(function (part) {
        const single = part.match(/^(\d+)$/);
        if (single) {
            const n = Number(single[1]);
            if (n < 1) throw new Error('页码必须大于 0');
            return String(n);
        }
        const openEnd = part.match(/^(\d+)-$/);
        if (openEnd) {
            const start = Number(openEnd[1]);
            if (start < 1) throw new Error('页码必须大于 0');
            return start + '-';
        }
        const span = part.match(/^(\d+)-(\d+)$/);
        if (span) {
            const start = Number(span[1]);
            const end = Number(span[2]);
            if (start < 1 || end < start) throw new Error('页码范围格式不正确：' + part);
            return start + '-' + end;
        }
        throw new Error('页码范围格式不正确，例如 1,2-3,5');
    });
    return normalized.join(',');
}

function buildConvertParams(mode, tool, values) {
    const schema = getToolOptionSchema(mode);
    const val = Object.assign({}, schema.defaults, values || {});
    let outputFormat = (tool && tool.outputFormat) || 'pdf';
    const options = Object.assign({}, (tool && tool.duhuiOptions) || {});

    if (val.outputFormat && ['jpg', 'png', 'pdf', 'dxf', 'dwg'].includes(String(val.outputFormat))) {
        outputFormat = String(val.outputFormat);
    }

    if (mode === 'image-dewarp') {
        options.dewarp = val.dewarp !== false;
        options.deskew = val.deskew !== false;
        if (val.grayscale) options.grayscale = true;
        if (val.splitSpreadPages) options.splitSpreadPages = true;
        if (outputFormat === 'pdf') {
            options.pageSize = val.pageSize || 'source';
            if (val.ocrSearchable) {
                options.ocrMode = 'auto';
                options.ocrLanguage = 'zh-CN';
            }
        }
        return {
            outputFormat,
            duhuiOptions: options,
        };
    }

    if (mode === 'pdf-encrypt') {
        const pwd = String(val.pdfUserPassword || '').trim();
        if (pwd.length < 4) {
            throw new Error('请输入至少 4 位打开密码');
        }
        options.pdfUserPassword = pwd;
        options.pdfPermissions = Array.isArray(val.pdfPermissions) ? val.pdfPermissions.slice() : ['print'];
    }

    if (mode === 'watermark') {
        const text = String(val.watermarkText || '').trim();
        if (!text) {
            throw new Error('请输入水印文字');
        }
        options.watermarkText = text.slice(0, 15);
        options.watermarkLayout = val.watermarkLayout === 'center' ? 'center' : 'tiled';
        options.watermarkOpacityPercent = Number(val.watermarkOpacityPercent || 25);
        if (/^#[0-9a-f]{6}$/i.test(String(val.watermarkColor || ''))) {
            options.watermarkColor = String(val.watermarkColor).toUpperCase();
        }
        options.watermarkFontSizePt = Number(val.watermarkFontSizePt || 24);
    }

    if (mode === 'split') {
        if (val.splitMode === 'spread') {
            delete options.pageRanges;
            options.pageSplitCount = Number(val.pageSplitCount || 2);
        } else {
            options.pageRanges = normalizePageRangeText(val.pageRanges, true);
        }
    } else if (mode === 'extract-pages') {
        options.pageRanges = normalizePageRangeText(val.pageRanges, true);
    } else if (Object.prototype.hasOwnProperty.call(schema.defaults, 'pageRanges')) {
        const parsedRange = normalizePageRangeText(val.pageRanges, false);
        if (parsedRange) {
            options.pageRanges = parsedRange;
        } else if (mode === 'pdf-cad') {
            options.pageRanges = '1-';
        }
    }

    if (Object.prototype.hasOwnProperty.call(schema.defaults, 'compressionLevel')) {
        const level = String(val.compressionLevel || '');
        if (level && level !== 'none') {
            options.compressionLevel = level;
        } else {
            delete options.compressionLevel;
        }
    }

    if (mode === 'compress') {
        if (val.pdfImageOnly) options.pdfImageOnly = true;
        if (val.pdfFlattenAnnotations) options.pdfFlattenAnnotations = true;
    }

    if (Object.prototype.hasOwnProperty.call(schema.defaults, 'ocrMode')) {
        if (val.ocrMode && val.ocrMode !== 'off') {
            options.ocrMode = val.ocrMode;
            options.ocrLanguage = val.ocrLanguage || 'zh-CN';
        } else {
            delete options.ocrMode;
            delete options.ocrLanguage;
        }
    }

    if (mode === 'image-pdf') {
        if (val.pageSize && val.pageSize !== 'source') {
            options.pageSize = val.pageSize;
        } else {
            options.pageSize = 'source';
        }
        if (val.ocrSearchable) {
            options.ocrMode = 'auto';
            options.ocrLanguage = 'zh-CN';
        }
        if (val.grayscale) options.grayscale = true;
    }

    if (mode === 'pdf-image' || mode === 'office-image') {
        const dim = Number(val.imageMaxDimension || 0);
        if (dim > 0) {
            options.imageMaxDimension = dim;
        } else {
            delete options.imageMaxDimension;
        }
        if (val.grayscale) options.grayscale = true;
    }

    if (mode === 'pdf-long-image') {
        options.imageOutputMode = 'longImage';
        options.longImageWidth = Number(val.longImageWidth || 1200);
        if (val.grayscale) options.grayscale = true;
    }

    if (mode === 'pdf-word' || mode === 'ocr') {
        if (val.wordLayout) options.wordLayout = val.wordLayout;
        if (val.wordIncludeImages === false) options.wordIncludeImages = false;
    }

    if (mode === 'pdf-excel' || mode === 'ocr-excel') {
        if (val.excelSheetMode && val.excelSheetMode !== 'auto') {
            options.excelSheetMode = val.excelSheetMode;
        }
    }

    if (mode === 'excel-pdf' || mode === 'word-pdf' || mode === 'txt-pdf') {
        if (val.pageOrientation && val.pageOrientation !== 'auto') {
            options.pageOrientation = val.pageOrientation;
        }
        if (val.pageSize && val.pageSize !== 'auto') {
            options.pageSize = val.pageSize;
        }
    }

    if (mode === 'excel-pdf') {
        if (val.excelShowGridlines) options.excelShowGridlines = true;
        if (val.excelCenterOnPage) options.excelCenterOnPage = true;
    }

    if (mode === 'word-pdf' && val.wordShowMarkup) {
        options.wordShowMarkup = true;
    }

    if (mode === 'ppt-pdf' && val.powerPointLayout && val.powerPointLayout !== 'slides') {
        options.powerPointLayout = val.powerPointLayout;
    }

    if (mode === 'pdf-txt') {
        if (val.textOutputMode && val.textOutputMode !== 'singleFile') {
            options.textOutputMode = val.textOutputMode;
        }
        if (val.textPreserveLayout === false) options.textPreserveLayout = false;
    }

    if (mode === 'pdf-html') {
        if (val.htmlOutputMode && val.htmlOutputMode !== 'fullDocument') {
            options.htmlOutputMode = val.htmlOutputMode;
        }
        if (val.includeOutline === false) options.includeOutline = false;
    }

    if (mode === 'cad-pdf') {
        options.cadQuality = Number(val.cadQuality || 3);
        if (val.cadIncludeLayers === false) options.cadIncludeLayers = false;
        if (val.cadRemoveEmptyPages === false) options.cadRemoveEmptyPages = false;
    }

    const srcPwd = String(val.sourcePassword || '').trim();
    if (srcPwd) {
        options.sourcePassword = srcPwd;
    }

    return {
        outputFormat,
        duhuiOptions: options,
    };
}

module.exports = {
    getToolOptionSchema,
    computeVisibleFields,
    normalizePageRangeText,
    buildConvertParams,
};

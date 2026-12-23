const pdfTools = require('../../utils/pdf/pdf-tool-registry');
const toolSourceSheet = require('../../utils/pdf/tool-source-sheet');
const { openMiniApp } = require('../../utils/core/mini-apps');
const recentTools = require('../../utils/core/recent-tools');

const photoGroup = {
    key: 'id-photo',
    label: '证件照',
    items: [
        {
            key: 'id-photo',
            label: '制作证件照',
            description: '一寸、二寸及考试照',
            icon: '/assets/icons/card-id-photo.svg',
            path: 'pages/sizes/sizes',
        },
        {
            key: 'id-background',
            label: '证件照换底',
            description: '一键更换照片底色',
            icon: '/assets/icons/card-id-background.svg',
            path: 'pages/editor/editor?scene=recolor',
        },
        {
            key: 'id-crop',
            label: '证件照裁剪',
            description: '按指定尺寸裁剪',
            icon: '/assets/icons/card-id-crop.svg',
            path: 'pages/editor/editor?scene=crop',
        },
        {
            key: 'id-compress',
            label: '修改大小',
            description: '调整尺寸和文件大小',
            icon: '/assets/icons/card-compress.svg',
            path: 'pages/tool/tool?tool=compress',
        },
        {
            key: 'id-format',
            label: '格式转换',
            description: '导出 JPG 或 PNG',
            icon: '/assets/icons/card-format.svg',
            path: 'pages/tool/tool?tool=format',
        },
    ],
};

const groups = [
    ...pdfTools.categories.map(group => group.key === 'scan-ocr' ? { ...group, label: '文档扫描 & OCR' } : group),
    photoGroup,
];
const byKey = new Map(groups.flatMap(group => group.items.map(item => [item.key, item])));
const defaults = ['image-pdf', 'pdf-word', 'id-photo', 'compress'];

function recentGroup(keys) {
    const items = keys.map(key => byKey.get(key)).filter(Boolean);
    defaults.forEach(key => {
        if (items.length < 4 && !items.some(item => item.key === key)) items.push(byKey.get(key));
    });
    return {
        key: 'recent',
        label: '最近使用',
        items,
    };
}

Page({
    ...toolSourceSheet,
    data: {
        toolGroups: [recentGroup([]), ...groups],
        sourceSheetVisible: false,
        files: [],
    },

    onShow() {
        this.updateRecentTools(recentTools.read());
    },

    updateRecentTools(keys) {
        const toolGroups = this.data.toolGroups.slice();
        toolGroups[0] = recentGroup(keys);
        this.setData({ toolGroups });
    },

    onToolTap(event) {
        if (this.openingSourceSheet || this.data.sourceSheetVisible) return;
        const action = event.currentTarget.dataset.action;
        const photoTool = photoGroup.items.find(item => item.key === action);
        if (photoTool) {
            return openMiniApp('id-photo', photoTool.path, () => this.updateRecentTools(recentTools.record(action)));
        }
        return toolSourceSheet.onToolTap.call(this, event);
    },

    onShareAppMessage() {
        return {
            title: '青竹PDF转换助手 · 全能格式转换与文档扫描',
            path: '/pages/tools/tools',
        };
    },
});

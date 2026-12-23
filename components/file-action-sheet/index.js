Component({
    properties: {
        filename: String,
        canReconvert: Boolean,
        canEdit: Boolean,
    },
    data: {
        actionCount: 5,
        actions: [
            { key: 'preview', label: '预览', icon: 'menu-preview' },
            { key: 'edit', label: '编辑', icon: 'menu-annotate' },
            { key: 'download', label: '下载', icon: 'editor-download' },
            { key: 'share', label: '分享', icon: 'file-action-share' },
            { key: 'reconvert', label: '重试', icon: 'menu-reconvert' },
            { key: 'rename', label: '重命名', icon: 'menu-rename' },
            { key: 'delete', label: '删除', icon: 'menu-delete' },
        ],
    },
    observers: {
        'canEdit, canReconvert': function (canEdit, canReconvert) {
            this.setData({ actionCount: 5 + (canEdit ? 1 : 0) + (canReconvert ? 1 : 0) });
        },
    },
    methods: {
        onSelect(event) {
            this.triggerEvent('select', { action: event.currentTarget.dataset.action });
        },
        onClose() {
            this.triggerEvent('close');
        },
        stopBubble() {},
    },
});

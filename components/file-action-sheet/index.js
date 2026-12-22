Component({
    properties: {
        filename: String,
        canReconvert: Boolean,
    },
    data: {
        actions: [
            { key: 'preview', label: '预览', icon: 'menu-preview' },
            { key: 'download', label: '下载', icon: 'editor-download' },
            { key: 'share', label: '分享', icon: 'menu-share' },
            { key: 'reconvert', label: '重试', icon: 'menu-reconvert' },
            { key: 'rename', label: '重命名', icon: 'menu-rename' },
            { key: 'delete', label: '删除', icon: 'menu-delete' },
        ],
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

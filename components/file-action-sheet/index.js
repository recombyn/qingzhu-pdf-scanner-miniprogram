Component({
    properties: {
        filename: String,
        scanned: Boolean,
        canReconvert: Boolean,
    },
    data: {
        actions: [
            { key: 'preview', label: '预览', icon: 'menu-preview' },
            { key: 'share', label: '分享', icon: 'share' },
            { key: 'edit', label: '标注', icon: 'menu-annotate' },
            { key: 'reconvert', label: '重新转换', icon: 'menu-reconvert' },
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

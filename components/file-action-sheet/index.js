const ACTIONS = [
    { key: 'preview', label: '预览', icon: 'menu-preview' },
    { key: 'edit', label: '编辑', icon: 'menu-annotate' },
    { key: 'download', label: '下载', icon: 'editor-download' },
    { key: 'share', label: '分享', icon: 'file-action-share' },
    { key: 'reconvert', label: '重试', icon: 'menu-reconvert' },
    { key: 'rename', label: '重命名', icon: 'menu-rename' },
    { key: 'delete', label: '删除', icon: 'menu-delete' },
];

const DEFAULT_ACTIONS = ACTIONS.filter(action => action.key !== 'edit' && action.key !== 'reconvert');

Component({
    properties: {
        filename: String,
        canReconvert: Boolean,
        canEdit: Boolean,
        // 页面导航里已有的操作不需要在弹窗中重复展示。
        excludeActions: { type: Array, value: [] },
    },
    data: {
        actions: ACTIONS,
        visibleActions: DEFAULT_ACTIONS,
        actionCount: DEFAULT_ACTIONS.length,
        actionsHeight: DEFAULT_ACTIONS.length * 108 + 'rpx',
    },
    observers: {
        'canEdit, canReconvert, excludeActions': function (canEdit, canReconvert, excludeActions) {
            const excluded = excludeActions || [];
            const visibleActions = this.data.actions.filter(action => (
                !excluded.includes(action.key)
                && (action.key !== 'reconvert' || canReconvert)
                && (action.key !== 'edit' || canEdit)
            ));
            this.setData({
                visibleActions,
                actionCount: visibleActions.length,
                actionsHeight: visibleActions.length * 108 + 'rpx',
            });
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

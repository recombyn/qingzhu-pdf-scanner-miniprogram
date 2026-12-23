const MAX_FILE_BYTES = 25 * 1024 * 1024;
const IMAGE_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp', 'bmp', 'heic'];

function getExtension(name, filePath) {
    const fromName = String(name || '').trim().match(/\.([a-z0-9]{1,10})$/i);
    if (fromName) return fromName[1].toLowerCase();
    const fromPath = String(filePath || '').trim().match(/\.([a-z0-9]{1,10})(?:\?.*)?$/i);
    return fromPath ? fromPath[1].toLowerCase() : '';
}

function normalizeExtensions(extensions) {
    return (Array.isArray(extensions) ? extensions : [])
        .map(function (item) {
            return String(item || '').trim().toLowerCase().replace(/^\./, '');
        })
        .filter(Boolean);
}

function formatAllowedLabel(extensions) {
    const list = normalizeExtensions(extensions);
    if (!list.length) return '指定格式';
    return list.map(function (item) { return item.toUpperCase(); }).join(' / ');
}

function filterPickedFiles(rawFiles, allowedExtensions, maxBytes) {
    const allowed = normalizeExtensions(allowedExtensions);
    const limit = Number(maxBytes || MAX_FILE_BYTES);
    const valid = [];
    const rejectedType = [];
    const rejectedSize = [];

    (Array.isArray(rawFiles) ? rawFiles : []).forEach(function (file) {
        if (!file) return;
        const path = file.path || file.tempFilePath || file.filePath || '';
        if (!path) return;
        const ext = getExtension(file.name, path);
        if (allowed.length && (!ext || !allowed.includes(ext))) {
            rejectedType.push(file);
            return;
        }
        const size = Number(file.size || 0);
        if (limit > 0 && size > limit) {
            rejectedSize.push(file);
            return;
        }
        valid.push(file);
    });

    return {
        valid,
        rejectedType,
        rejectedSize,
        allowedLabel: formatAllowedLabel(allowed),
    };
}

function getFileIcon(name, fallbackType) {
    const ext = getExtension(name, '') || String(fallbackType || '').trim().toLowerCase().replace(/^\./, '');
    if (ext === 'pdf') return '/assets/icons/doc-pdf.svg';
    if (ext === 'doc' || ext === 'docx') return '/assets/icons/doc-word.svg';
    if (ext === 'xls' || ext === 'xlsx' || ext === 'csv') return '/assets/icons/doc-excel.svg';
    if (ext === 'ppt' || ext === 'pptx') return '/assets/icons/doc-ppt.svg';
    if (ext === 'ofd') return '/assets/icons/doc-ofd.svg';
    if (ext === 'wps' || ext === 'et' || ext === 'dps') return '/assets/icons/doc-wps.svg';
    if (ext === 'caj') return '/assets/icons/doc-caj.svg';
    if (ext === 'dwg' || ext === 'dxf') return '/assets/icons/doc-cad.svg';
    if (ext === 'txt') return '/assets/icons/doc-txt.svg';
    if (ext === 'md' || ext === 'markdown') return '/assets/icons/doc-md.svg';
    if (ext === 'html' || ext === 'htm') return '/assets/icons/doc-html.svg';
    if (IMAGE_EXTENSIONS.includes(ext)) return '/assets/icons/doc-image.svg';
    return '/assets/icons/doc-default.svg';
}

module.exports = {
    MAX_FILE_BYTES,
    IMAGE_EXTENSIONS,
    getExtension,
    getFileIcon,
    normalizeExtensions,
    formatAllowedLabel,
    filterPickedFiles,
};

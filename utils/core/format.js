// 公共格式化工具：时间与文件大小。页面与工具模块统一从这里引用，避免重复实现。

function pad(value) {
    return String(value).padStart(2, '0');
}

// 支持时间戳（数字/数字字符串）、Date 对象、可解析的日期字符串；无法解析时返回 null。
function toDate(value) {
    if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
    if (typeof value === 'number') {
        const date = new Date(value);
        return Number.isNaN(date.getTime()) ? null : date;
    }
    const text = value == null ? '' : String(value).trim();
    if (!text) return null;
    const date = new Date(/^\d+$/.test(text) ? Number(text) : text);
    return Number.isNaN(date.getTime()) ? null : date;
}

// 格式化为 YYYY-MM-DD HH:mm；无效时间返回空字符串。
function formatTime(value) {
    const date = toDate(value);
    if (!date) return '';
    return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate())
        + ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes());
}

// 与 formatTime 相同，保留旧命名便于页面调用。
const formatDate = formatTime;

// 字节数格式化为 B / KB / MB，保留一位小数；非正数按 1 B 处理。
function formatSize(bytes) {
    const value = Number(bytes || 0);
    if (value >= 1024 * 1024) return (value / 1024 / 1024).toFixed(1) + ' MB';
    if (value >= 1024) return Math.round(value / 1024) + ' KB';
    return Math.max(1, value) + ' B';
}

module.exports = { pad, formatTime, formatDate, formatSize };

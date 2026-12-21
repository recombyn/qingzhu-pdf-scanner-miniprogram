const config = require('./config');
const filesStore = require('./files');

const FILES_TAB_INDEX = 2;
const OPENABLE_DOCS = ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx'];
const MAX_HISTORY = 20;

let tasks = [];
let unreadCount = 0;
let listeners = [];

function pad(value) {
    return String(value).padStart(2, '0');
}

function formatTime(timestamp) {
    const date = new Date(Number(timestamp || Date.now()));
    return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate())
        + ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes());
}

function currentRoute() {
    if (typeof getCurrentPages !== 'function') return '';
    const pages = getCurrentPages() || [];
    const top = pages[pages.length - 1];
    return String((top && top.route) || '');
}

function isOnFilesTab() {
    return currentRoute() === 'pages/files/files';
}

function syncTabBarBadge() {
    if (typeof wx === 'undefined') return;
    if (unreadCount > 0) {
        if (typeof wx.setTabBarBadge === 'function') {
            wx.setTabBarBadge({
                index: FILES_TAB_INDEX,
                text: unreadCount > 99 ? '99+' : String(unreadCount),
                fail() {},
            });
        } else if (typeof wx.showTabBarRedDot === 'function') {
            wx.showTabBarRedDot({ index: FILES_TAB_INDEX, fail() {} });
        }
        return;
    }
    if (typeof wx.removeTabBarBadge === 'function') {
        wx.removeTabBarBadge({ index: FILES_TAB_INDEX, fail() {} });
    }
    if (typeof wx.hideTabBarRedDot === 'function') {
        wx.hideTabBarRedDot({ index: FILES_TAB_INDEX, fail() {} });
    }
}

function emit(event) {
    const snapshot = {
        tasks: getTasks(),
        runningTasks: getRunningTasks(),
        banner: getBannerState(),
        unreadCount,
        event: event || null,
    };
    listeners.slice().forEach(function (listener) {
        try {
            listener(snapshot);
        } catch (error) {
            // keep other subscribers isolated
        }
    });
}

function subscribe(listener) {
    if (typeof listener !== 'function') return function () {};
    listeners.push(listener);
    return function unsubscribe() {
        listeners = listeners.filter(function (item) { return item !== listener; });
    };
}

function getTasks() {
    return tasks.map(function (task) { return Object.assign({}, task); });
}

function getRunningTasks() {
    return tasks
        .filter(function (task) { return task.status === 'running'; })
        .map(function (task) { return Object.assign({}, task); });
}

function getBannerState() {
    const running = tasks.filter(function (task) { return task.status === 'running' && !task.dismissed; });
    if (running.length) {
        const latest = running[0];
        const text = running.length > 1
            ? '正在后台转换 ' + running.length + ' 个文档，完成后将自动通知'
            : '正在后台处理「' + latest.sourceName + '」，可切换其他页面';
        return {
            visible: true,
            status: 'running',
            taskId: latest.id,
            text,
            actionText: '查看进度',
        };
    }
    const latestNotice = tasks.find(function (task) {
        return (task.status === 'done' || task.status === 'error') && !task.dismissed;
    });
    if (!latestNotice) {
        return { visible: false, status: '', taskId: '', text: '', actionText: '' };
    }
    if (latestNotice.status === 'done') {
        return {
            visible: true,
            status: 'done',
            taskId: latestNotice.id,
            text: '「' + latestNotice.sourceName + '」处理完成，已保存至文件',
            actionText: '立即查看',
        };
    }
    return {
        visible: true,
        status: 'error',
        taskId: latestNotice.id,
        text: '「' + latestNotice.sourceName + '」处理失败：' + (latestNotice.error || '请稍后重试'),
        actionText: '',
    };
}

function dismissBanner(taskId) {
    tasks.forEach(function (task) {
        if (!taskId || task.id === taskId || task.status !== 'running') {
            if (task.status !== 'running' || task.id === taskId) {
                task.dismissed = true;
            }
        }
    });
    emit({ type: 'dismiss', taskId: taskId || '' });
}

function clearUnread() {
    unreadCount = 0;
    tasks.forEach(function (task) {
        if (task.status === 'done') task.dismissed = true;
    });
    syncTabBarBadge();
    emit({ type: 'clear-unread' });
}

function openTaskResult(taskId) {
    const task = tasks.find(function (item) { return item.id === taskId; });
    if (task && task.status === 'done') {
        task.dismissed = true;
        if (unreadCount > 0) {
            unreadCount = Math.max(0, unreadCount - 1);
            syncTabBarBadge();
        }
        emit({ type: 'opened', taskId: task.id });
        const files = Array.isArray(task.files) ? task.files : [];
        const first = files[0];
        if (files.length === 1 && first && first.filePath && OPENABLE_DOCS.includes(String(first.extension || '').toLowerCase())) {
            wx.openDocument({
                filePath: first.filePath,
                fileType: String(first.extension).toLowerCase(),
                showMenu: true,
                fail() {
                    wx.switchTab({ url: '/pages/files/files' });
                },
            });
            return;
        }
    }
    if (typeof wx !== 'undefined' && typeof wx.switchTab === 'function') {
        wx.switchTab({ url: '/pages/files/files' });
    }
}

function requestNotifyPermission() {
    const templateId = String(config.CONVERT_NOTIFY_TEMPLATE_ID || '').trim();
    if (!templateId || typeof wx === 'undefined' || typeof wx.requestSubscribeMessage !== 'function') {
        return Promise.resolve(false);
    }
    return new Promise(function (resolve) {
        wx.requestSubscribeMessage({
            tmplIds: [templateId],
            success(result) {
                resolve(result && result[templateId] === 'accept');
            },
            fail() {
                resolve(false);
            },
        });
    });
}

function notifyTaskComplete(task) {
    if (typeof wx === 'undefined') return;
    if (typeof wx.vibrateShort === 'function') {
        wx.vibrateShort({ type: 'light', fail() {} });
    }
    if (isOnFilesTab()) {
        if (typeof wx.showToast === 'function') {
            wx.showToast({ title: task.category + '完成', icon: 'success' });
        }
        return;
    }
    unreadCount += 1;
    syncTabBarBadge();
    if (typeof wx.showModal === 'function') {
        const count = (task.files && task.files.length) || 1;
        wx.showModal({
            title: '处理完成',
            content: '「' + task.sourceName + '」已生成 ' + count + ' 个文件并保存至“文件”。',
            cancelText: '稍后再看',
            confirmText: '立即查看',
            success(result) {
                if (result && result.confirm) {
                    openTaskResult(task.id);
                }
            },
        });
    }
}

function notifyTaskFailed(task, error) {
    if (typeof wx === 'undefined') return;
    if (typeof wx.showToast === 'function') {
        wx.showToast({
            title: task.category + '失败：' + ((error && error.message) || '请稍后重试'),
            icon: 'none',
            duration: 3000,
        });
    }
}

function enqueue(spec) {
    const now = Date.now();
    const task = {
        id: 'task-' + now + '-' + Math.random().toString(36).slice(2, 6),
        mode: spec.mode || 'convert',
        title: spec.title || spec.category || '文档转换',
        category: spec.category || '文档转换',
        sourceName: spec.sourceName || spec.title || '文档',
        outputFormat: spec.outputFormat || 'pdf',
        status: 'running',
        statusText: '正在云端处理，可切换其他页面',
        createdAt: now,
        createdText: formatTime(now),
        files: [],
        error: '',
        dismissed: false,
    };
    tasks.unshift(task);
    if (tasks.length > MAX_HISTORY) tasks = tasks.slice(0, MAX_HISTORY);
    emit({ type: 'started', taskId: task.id });

    const promise = Promise.resolve()
        .then(function () {
            return spec.runner();
        })
        .then(async function (converted) {
            if (converted && converted.accepted) {
                task.status = 'accepted';
                task.remoteTaskId = converted.taskId || '';
                task.statusText = '已提交云端处理，完成后将通过微信服务通知提醒';
                task.dismissed = true;
                emit({ type: 'accepted', taskId: task.id, remoteTaskId: task.remoteTaskId });
                return task;
            }
            const generated = Array.isArray(converted && converted.files) ? converted.files : [];
            for (const item of generated) {
                await filesStore.addFile({
                    name: item.name,
                    filePath: item.filePath,
                    type: item.extension || task.outputFormat,
                    pages: 0,
                    category: task.category,
                });
            }
            task.status = 'done';
            task.statusText = '处理完成，已保存至「文件」';
            task.files = generated;
            task.dismissed = false;
            emit({ type: 'done', taskId: task.id });
            notifyTaskComplete(task);
            return task;
        })
        .catch(function (error) {
            task.status = 'error';
            task.error = (error && error.message) || '文件处理失败';
            task.statusText = task.error;
            task.dismissed = false;
            emit({ type: 'error', taskId: task.id });
            if (error && error.code === 'INSUFFICIENT_STAR_COINS') {
                require('./wallet').promptInsufficientCoins(error);
            } else {
                notifyTaskFailed(task, error);
            }
            return task;
        });

    return { task: Object.assign({}, task), promise };
}

function resetForTest() {
    tasks = [];
    unreadCount = 0;
    listeners = [];
}

module.exports = {
    FILES_TAB_INDEX,
    enqueue,
    subscribe,
    getTasks,
    getRunningTasks,
    getBannerState,
    dismissBanner,
    clearUnread,
    openTaskResult,
    requestNotifyPermission,
    resetForTest,
};

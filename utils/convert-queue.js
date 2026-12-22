const config = require('./config');
const filesStore = require('./files');
const fileFilter = require('./file-filter');

const MAX_HISTORY = 20;
const REMOTE_TASK_TIMEOUT_MS = 240000;
const REMOTE_TASK_POLL_INTERVAL_MS = 2500;

let tasks = [];
let listeners = [];

function pad(value) {
    return String(value).padStart(2, '0');
}

function formatTime(timestamp) {
    const date = new Date(Number(timestamp || Date.now()));
    return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate())
        + ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes());
}

function emit(event) {
    const snapshot = {
        tasks: getTasks(),
        runningTasks: getRunningTasks(),
        banner: getBannerState(),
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

function currentTasks() {
    const owner = filesStore.currentOwner();
    return tasks.filter(task => task.owner === owner);
}

function getTasks() {
    return currentTasks().map(function (task) { return Object.assign({}, task); });
}

function getTask(taskId) {
    const task = currentTasks().find(function (item) { return item.id === taskId; });
    return task ? Object.assign({}, task) : null;
}

function getRunningTasks() {
    return currentTasks()
        .filter(function (task) { return task.status === 'running'; })
        .map(function (task) { return Object.assign({}, task); });
}

function getBannerState() {
    const running = currentTasks().filter(function (task) { return task.status === 'running' && !task.dismissed; });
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
    const latestNotice = currentTasks().find(function (task) {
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
    currentTasks().forEach(function (task) {
        if (!taskId || task.id === taskId || task.status !== 'running') {
            if (task.status !== 'running' || task.id === taskId) {
                task.dismissed = true;
            }
        }
    });
    emit({ type: 'dismiss', taskId: taskId || '' });
}

function clearUnread() {
    currentTasks().forEach(function (task) {
        if (task.status === 'done') task.dismissed = true;
    });
    emit({ type: 'clear-unread' });
}

function sleep(duration) {
    return new Promise(function (resolve) {
        setTimeout(resolve, duration);
    });
}

function remoteOrderMatches(task, order) {
    if (order.category !== task.category || Number(order.createdAt || 0) < task.createdAt - 10000) {
        return false;
    }
    const sourceStem = task.sourceName.replace(/\.[a-z0-9]{1,12}$/i, '');
    const sourceTerm = sourceStem.replace(/转PDF$/i, '');
    return (sourceStem && String(order.title || '').includes(sourceStem))
        || (sourceTerm.length >= 3 && String(order.title || '').includes(sourceTerm));
}

async function waitForRemoteResult(task, remoteTaskId) {
    const orderApi = require('./order-api');
    const deadline = Date.now() + REMOTE_TASK_TIMEOUT_MS;
    let missingTaskChecks = 0;
    while (Date.now() < deadline) {
        if (task.owner !== filesStore.currentOwner()) throw new Error('账号已切换');
        const result = await orderApi.listOrders();
        const order = result.orders.find(function (item) { return remoteOrderMatches(task, item); });
        if (order && order.files && order.files.length) {
            return {
                files: order.files.map(function (file) {
                    const extension = String(file.filename || '').match(/\.([a-z0-9]{1,12})$/i);
                    return {
                        fileId: file.id,
                        orderId: order.id,
                        name: file.filename,
                        extension: extension ? extension[1].toLowerCase() : task.outputFormat,
                        size: Number(file.size || 0),
                        url: file.url,
                    };
                }),
            };
        }
        const stillRunning = result.runningTasks.some(function (item) { return item.id === remoteTaskId; });
        missingTaskChecks = stillRunning ? 0 : missingTaskChecks + 1;
        if (missingTaskChecks >= 3) {
            throw new Error('云端处理未生成结果，请返回调整设置后重试');
        }
        task.statusText = '云端转换中，完成后将自动打开结果';
        emit({ type: 'progress', taskId: task.id, remoteTaskId });
        await sleep(REMOTE_TASK_POLL_INTERVAL_MS);
    }
    throw new Error('云端转换超时，请返回调整设置后重试');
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

function notifyTaskComplete(task, sourceSaveFailed) {
    if (typeof wx === 'undefined') return;
    task.dismissed = true;
    emit({ type: 'done-notice', taskId: task.id });
    wx.showToast({
        title: sourceSaveFailed ? '转换成功，原文件未能保存' : '转换成功',
        icon: sourceSaveFailed ? 'none' : 'success',
    });
}

function notifyTaskFailed(task, error) {
    if (typeof wx === 'undefined') return;
    const message = (error && error.message) || '请稍后重试';
    if (typeof wx.showModal === 'function') {
        wx.showModal({
            title: '转换失败',
            content: message,
            cancelText: '稍后',
            confirmText: '返回修改',
            success(result) {
                if (!result || !result.confirm) return;
                const retryState = task.retryState;
                if (!retryState || !retryState.mode) return;
                wx.navigateTo({
                    url: '/pages/pdf/pdf?mode=' + encodeURIComponent(retryState.mode)
                        + '&retryTaskId=' + encodeURIComponent(task.id),
                    fail() { wx.showToast({ title: '无法返回转换页面', icon: 'none' }); },
                });
            },
        });
        return;
    }
    if (typeof wx.showToast === 'function') {
        wx.showToast({ title: task.category + '失败：' + message, icon: 'none', duration: 3000 });
    }
}

function enqueue(spec) {
    const now = Date.now();
    const task = {
        owner: filesStore.currentOwner(),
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
        retryState: spec.retryState || null,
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
                task.remoteTaskId = converted.taskId || '';
                task.statusText = '已提交云端处理，正在等待结果';
                emit({ type: 'accepted', taskId: task.id, remoteTaskId: task.remoteTaskId });
                converted = await waitForRemoteResult(task, task.remoteTaskId);
            }
            const generated = Array.isArray(converted && converted.files) ? converted.files : [];
            if (!generated.length) throw new Error('转换服务未返回文件，请返回调整设置后重试');
            for (const item of generated) {
                if (!item.filePath) continue;
                const record = await filesStore.addFile({
                    name: item.name,
                    filePath: item.filePath,
                    type: item.extension || task.outputFormat,
                    pages: 0,
                    category: task.category,
                }, task.owner);
                item.localFileId = record.id;
            }
            const retryState = task.retryState || {};
            const sourceFiles = Array.isArray(retryState.files) && retryState.files.length
                ? retryState.files
                : [retryState.selectedFile].filter(Boolean);
            let sourceSaveFailed = false;
            task.sourceFiles = [];
            for (const source of sourceFiles) {
                let record = null;
                const sourcePath = source.path || source.filePath || source.localPath || '';
                if (!sourcePath) continue;
                if (!source.existingFile) {
                    try {
                        record = await filesStore.addSourceFile({
                            name: source.name || source.filename,
                            type: fileFilter.getExtension(source.name || source.filename, sourcePath)
                                || task.outputFormat,
                            category: task.category,
                            filePath: sourcePath,
                            pages: 0,
                        }, task.owner);
                    } catch (error) {
                        sourceSaveFailed = true;
                    }
                }
                const localFileId = record ? record.id : (source.localFileId || '');
                task.sourceFiles.push({
                    id: localFileId || source.fileId || source.id || source.name || source.filename,
                    name: source.name || source.filename || '原始文件',
                    extension: fileFilter.getExtension(
                        source.name || source.filename,
                        sourcePath || source.url
                    ) || task.outputFormat,
                    size: Number(source.size || (record && record.size) || 0),
                    filePath: record ? record.filePath : sourcePath,
                    sourcePath,
                    url: source.url || '',
                    fileId: source.fileId || '',
                    localFileId,
                    isLocal: Boolean(record || source.isLocal),
                    isSource: true,
                    category: task.category,
                });
            }
            task.status = 'done';
            task.statusText = '处理完成，已保存至「文件」';
            task.files = generated;
            task.dismissed = false;
            emit({ type: 'done', taskId: task.id });
            if (task.owner === filesStore.currentOwner()) notifyTaskComplete(task, sourceSaveFailed);
            return task;
        })
        .catch(function (error) {
            task.status = 'error';
            task.error = (error && error.message) || '文件处理失败';
            task.statusText = task.error;
            task.dismissed = false;
            emit({ type: 'error', taskId: task.id });
            if (task.owner !== filesStore.currentOwner()) return task;
            if (error && error.code === 'INSUFFICIENT_STAR_COINS') {
                const prompt = spec.onInsufficientCoins || require('./wallet').promptInsufficientCoins;
                prompt(error);
            } else {
                notifyTaskFailed(task, error);
            }
            return task;
        });

    return { task: Object.assign({}, task), promise };
}

function resetForTest() {
    tasks = [];
    listeners = [];
}

module.exports = {
    enqueue,
    subscribe,
    getTasks,
    getTask,
    getRunningTasks,
    getBannerState,
    dismissBanner,
    clearUnread,
    requestNotifyPermission,
    resetForTest,
};

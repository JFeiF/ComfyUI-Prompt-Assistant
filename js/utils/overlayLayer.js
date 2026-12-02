/**
 * 统一浮层挂载层
 *
 * ComfyUI 新版前端（>=1.52，移除 PrimeVue 后使用 Reka UI）的模态弹窗会在打开时：
 *   1. 给 <body> 设置 pointer-events: none（关闭时恢复）
 *   2. 给 body 下其他节点加 aria-hidden
 *   3. 在 document 上监听 focusin / pointerdown，判定“点击外部”后关闭弹窗
 * 如果插件弹层仍然直接 append 到 <body>，就会被上面第 1 条变成不可点击，
 * 并在操作时触发第 3 条把用户的设置弹窗关掉。
 *
 * 解决方式：所有插件弹层统一挂到一个专用层 .pa-overlay-layer 上：
 *   - 存在 Reka 弹窗时，把该层挂进弹窗内容节点内部（既在焦点陷阱范围内，又能接收指针事件）
 *   - 该层位于带 transform 的弹窗内部，因此用 translate(-rect.left, -rect.top)
 *     把坐标原点校正回视口左上角，插件内部仍可继续使用视口坐标 + position: fixed
 *   - 不存在 Reka 弹窗（旧前端 / 纯画布页面）时，该层退回挂到 <body>，行为与旧版一致
 */

import { logger } from './logger.js';

export const OVERLAY_LAYER_CLASS = 'pa-overlay-layer';
const OVERLAY_LAYER_HOSTED_CLASS = 'pa-overlay-layer--hosted';
const REKA_DIALOG_SELECTOR = '[data-reka-dialog-content]';

/** 新前端相对层级基准（配合 compat.css 中的 --settings-*-z-index） */
export const HOSTED_Z_INDEX_BASE = 30;
/** 旧前端相对层级基准（PrimeVue 设置弹窗默认 z-index） */
export const LEGACY_Z_INDEX_BASE = 10200;

/** 记录挂载层宿主的监听器，宿主被销毁时把挂载层移回 body，避免弹窗被连带移除 */
let overlayLayerHostObserver = null;
/** 窗口尺寸变化时重新校正挂载层坐标（宿主弹窗会被重新居中） */
let overlayLayerResizeBound = false;

/**
 * 查找当前处于打开状态的 Reka 弹窗内容节点（取 DOM 顺序最靠上者）
 * @returns {HTMLElement|null}
 */
export function getOpenComfyDialogHost() {
    let host = null;
    try {
        const dialogs = document.querySelectorAll(REKA_DIALOG_SELECTOR);
        for (let i = 0; i < dialogs.length; i++) {
            const el = dialogs[i];
            if (!el || !el.isConnected) continue;
            if (el.getAttribute('data-state') === 'closed') continue;
            host = el;
        }
    } catch (e) {
        logger?.warn?.('查找 ComfyUI 弹窗宿主失败', e);
    }
    return host;
}

/**
 * 按层级基准同步 CSS 变量，保证插件内部所有浮层的相对顺序一致
 * @param {HTMLElement} layer 挂载层
 * @param {number} baseIndex 基准层级
 */
function applyLayerZIndexScale(layer, baseIndex) {
    if (!layer || !layer.style) return;
    layer.style.setProperty('--settings-modal-z-index', String(baseIndex + 10));
    layer.style.setProperty('--settings-overlay-z-index', String(baseIndex + 9));
    layer.style.setProperty('--settings-dropdown-z-index', String(baseIndex + 15));
    layer.style.setProperty('--settings-context-menu-z-index', String(baseIndex + 25));
    layer.style.setProperty('--settings-multi-listbox-z-index', String(baseIndex + 30));
    layer.style.setProperty('--settings-confirm-popup-z-index', String(baseIndex + 35));
    layer.style.setProperty('--settings-tooltip-z-index', String(baseIndex + 50));
    layer.style.setProperty('--pa-overlay-layer-z-index', String(baseIndex + 100));
}

/**
 * 宿主弹窗关闭后把挂载层移回 body，保证插件弹窗不随设置弹窗一起被卸载
 * @param {HTMLElement} host 宿主节点
 * @param {HTMLElement} layer 挂载层
 */
function watchOverlayLayerHost(host, layer) {
    if (overlayLayerHostObserver) {
        overlayLayerHostObserver.disconnect();
        overlayLayerHostObserver = null;
    }
    if (!host || typeof MutationObserver === 'undefined') return;
    if (overlayLayerHostObserver) return;
    try {
        overlayLayerHostObserver = new MutationObserver(() => {
            if (host.isConnected) return;
            overlayLayerHostObserver?.disconnect();
            overlayLayerHostObserver = null;
            if (layer && layer.isConnected) {
                layer.classList.remove(OVERLAY_LAYER_HOSTED_CLASS);
                layer.style.transform = '';
                layer.style.left = '';
                layer.style.top = '';
                if (layer.parentNode !== document.body) {
                    document.body.appendChild(layer);
                }
                applyLayerZIndexScale(layer, LEGACY_Z_INDEX_BASE);
            }
        });
        overlayLayerHostObserver.observe(document.body, { childList: true });
    } catch (e) {
        logger?.warn?.('监听弹窗宿主失败', e);
    }
}

/**
 * 把挂载层摆放到宿主内部，并把坐标原点校正回视口左上角
 * @param {HTMLElement} layer 挂载层
 */
function positionHostedOverlayLayer(layer) {
    if (!layer || !layer.isConnected) return;
    // 宿主带 transform 时，fixed 子元素会被包含块“拉回”宿主坐标系，
    // 这里把层整体平移，使层的视觉原点与视口原点重合
    layer.style.transform = 'none';
    const rect = layer.getBoundingClientRect();
    if (!rect || (rect.left === 0 && rect.top === 0)) return;
    layer.style.transform = `translate(${-rect.left}px, ${-rect.top}px)`;
}

/**
 * 绑定一次窗口尺寸变化监听，宿主弹窗重新居中后同步校正挂载层
 */
function bindOverlayLayerResizeSync() {
    if (overlayLayerResizeBound) return;
    overlayLayerResizeBound = true;
    try {
        window.addEventListener('resize', () => {
            const layer = document.querySelector('.' + OVERLAY_LAYER_CLASS);
            if (!layer || !layer.classList.contains(OVERLAY_LAYER_HOSTED_CLASS)) return;
            positionHostedOverlayLayer(layer);
        }, { passive: true });
    } catch (e) {
        logger?.warn?.('绑定浮层尺寸同步失败', e);
    }
}

/**
 * 确保挂载层存在且挂在正确的父节点上
 * @returns {HTMLElement}
 */
export function ensureOverlayLayer() {
    let layer = document.querySelector('.' + OVERLAY_LAYER_CLASS);
    if (!layer) {
        layer = document.createElement('div');
        layer.className = OVERLAY_LAYER_CLASS;
    }

    const host = getOpenComfyDialogHost();
    const targetParent = host || document.body;

    if (layer.parentNode !== targetParent) {
        targetParent.appendChild(layer);
    }

    if (host) {
        layer.classList.add(OVERLAY_LAYER_HOSTED_CLASS);
        applyLayerZIndexScale(layer, HOSTED_Z_INDEX_BASE);
        positionHostedOverlayLayer(layer);
        watchOverlayLayerHost(host, layer);
        bindOverlayLayerResizeSync();
    } else {
        layer.classList.remove(OVERLAY_LAYER_HOSTED_CLASS);
        layer.style.transform = '';
        layer.style.left = '';
        layer.style.top = '';
        applyLayerZIndexScale(layer, LEGACY_Z_INDEX_BASE);
    }

    return layer;
}

/**
 * 把插件浮层挂到统一挂载层
 * @param {HTMLElement} element 浮层根节点
 * @returns {HTMLElement|null} 实际父节点
 */
export function appendToOverlayLayer(element) {
    if (!element) return null;
    try {
        const layer = ensureOverlayLayer();
        layer.appendChild(element);
        return layer;
    } catch (e) {
        logger?.error?.('挂载浮层失败，退回 body', e);
        try {
            document.body.appendChild(element);
        } catch (_) {
            // 忽略
        }
        return element.parentNode || null;
    }
}

/**
 * 判断节点是否挂在统一挂载层内
 * @param {HTMLElement} element 节点
 * @returns {boolean}
 */
export function isInOverlayLayer(element) {
    const parent = element?.parentNode;
    return !!(parent && parent.classList && parent.classList.contains(OVERLAY_LAYER_CLASS));
}

/**
 * 从统一挂载层移除节点（兼容历史代码中判断 body 的场景）
 * @param {HTMLElement} element 节点
 */
export function removeFromOverlayLayer(element) {
    if (!element || !element.parentNode) return;
    try {
        element.parentNode.removeChild(element);
    } catch (e) {
        logger?.warn?.('移除浮层失败', e);
    }
}

/**
 * 关闭全部浮层时清理挂载层（仅在层内已无内容时移除）
 */
export function teardownOverlayLayerIfEmpty() {
    const layer = document.querySelector('.' + OVERLAY_LAYER_CLASS);
    if (!layer) return;
    if (layer.childElementCount > 0) return;
    if (overlayLayerHostObserver) {
        overlayLayerHostObserver.disconnect();
        overlayLayerHostObserver = null;
    }
    layer.parentNode?.removeChild(layer);
}

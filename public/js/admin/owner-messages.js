import { db, auth } from '../core/firebase.js';
import { state } from '../core/state.js';
import { escapeHtml, isAuthorizedOwnerDevice, showToast } from '../core/utils.js';
import { persistAlertsToCloud } from './link-alerts.js';
import { editKeywordEntry } from './keyword-manager.js';

// owner-messages feature module.

// ================= OWNER MESSAGES / ALERTS TAB (PER-MESSAGE TICK) =================
export function saveAlertsCache() {
    try {
        localStorage.setItem(state.PORTAL_ALERTS_KEY, JSON.stringify(state.ownerAlertsList));
    }
    catch (e) { }
}


export function loadCachedAlerts() {
    try {
        const raw = localStorage.getItem(state.PORTAL_ALERTS_KEY);
        if (raw) {
            state.ownerAlertsList = JSON.parse(raw) || [];
        }
    }
    catch (e) {
        state.ownerAlertsList = [];
    }
    renderOwnerMessagesUI();
}


export function openOwnerMessagesTab() {
    if (!isAuthorizedOwnerDevice())
        return;
    state.isMessagesTabOpen = true;
    const tabEl = document.getElementById('ownerMessagesTab');
    const mainSections = document.getElementById('studioMainSections');
    if (tabEl)
        tabEl.style.display = 'flex';
    if (mainSections)
        mainSections.style.display = 'none';
    renderOwnerMessagesUI();
    window.scrollTo({ top: 0, behavior: 'smooth' });
}


export function closeOwnerMessagesTab() {
    state.isMessagesTabOpen = false;
    const tabEl = document.getElementById('ownerMessagesTab');
    const mainSections = document.getElementById('studioMainSections');
    if (tabEl)
        tabEl.style.display = 'none';
    if (mainSections)
        mainSections.style.display = 'flex';
    window.scrollTo({ top: 0, behavior: 'smooth' });
}


export async function markSingleMessageRead(msgId) {
    if (!isAuthorizedOwnerDevice())
        return;
    let updated = false;
    state.ownerAlertsList = state.ownerAlertsList.map(m => {
        if (m.id === msgId && !m.read) {
            updated = true;
            return { ...m, read: true };
        }
        return m;
    });
    if (updated) {
        await persistAlertsToCloud();
        renderOwnerMessagesUI();
        showToast("Message marked as read");
    }
}


export async function deleteSingleMessage(msgId) {
    if (!isAuthorizedOwnerDevice())
        return;
    state.ownerAlertsList = state.ownerAlertsList.filter(m => m.id !== msgId);
    await persistAlertsToCloud();
    renderOwnerMessagesUI();
    showToast("Message removed");
}


export function jumpToKeywordFromAlert(keywordKey) {
    closeOwnerMessagesTab();
    if (keywordKey && state.botKeywordsMap[keywordKey]) {
        editKeywordEntry(keywordKey);
    }
    else {
        const card = document.getElementById('keywordsManagerCard');
        if (card)
            card.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
}


export function renderOwnerMessagesUI() {
    const badgeEl = document.getElementById('studioUnreadBadge');
    const listEl = document.getElementById('ownerMessagesList');
    const statusEl = document.getElementById('messagesTabStatus');
    const unreadCount = state.ownerAlertsList.filter(m => !m.read).length;
    if (badgeEl) {
        if (unreadCount > 0) {
            badgeEl.style.display = 'inline-flex';
            badgeEl.innerText = unreadCount > 99 ? '99+' : String(unreadCount);
        }
        else {
            badgeEl.style.display = 'none';
            badgeEl.innerText = '0';
        }
    }
    if (statusEl) {
        statusEl.innerText = unreadCount > 0 ? `${unreadCount} unread` : 'All messages read';
    }
    if (!listEl)
        return;
    listEl.innerHTML = '';
    if (state.ownerAlertsList.length === 0) {
        listEl.innerHTML = '<p style="font-size:0.78rem; color:var(--text-muted); text-align:center; padding:16px;">No link expiry or broken link messages yet.</p>';
        return;
    }
    state.ownerAlertsList.forEach(msg => {
        const isUnread = !msg.read;
        const card = document.createElement('div');
        card.className = `owner-msg-card ${isUnread ? 'unread' : ''}`;
        const timeStr = msg.createdAt ? new Date(msg.createdAt).toLocaleDateString() : '';
        const statusBadge = isUnread
            ? '<span class="owner-msg-badge-unread">UNREAD</span>'
            : '<span class="owner-msg-badge-read">READ</span>';
        const safeTitle = escapeHtml(msg.title || 'Link Alert');
        const safeTime = timeStr ? `<small style="color:var(--text-muted); font-weight:500;">鈥� ${escapeHtml(timeStr)}</small>` : '';
        const safeDetail = escapeHtml(msg.detail || '');
        card.innerHTML = `
      <div class="owner-msg-top">
        <span class="owner-msg-title">${safeTitle} ${safeTime}</span>
        ${statusBadge}
      </div>
      <div class="owner-msg-body">${safeDetail}</div>
    `;
        const actions = document.createElement('div');
        actions.className = 'owner-msg-actions';
        if (msg.keywordKey) {
            const editBtn = document.createElement('button');
            editBtn.type = 'button';
            editBtn.className = 'btn-kw-edit';
            editBtn.innerText = 'Edit Link';
            editBtn.onclick = () => jumpToKeywordFromAlert(msg.keywordKey);
            actions.appendChild(editBtn);
        }
        const tickBtn = document.createElement('button');
        tickBtn.type = 'button';
        tickBtn.className = `btn-msg-tick ${!isUnread ? 'is-read' : ''}`;
        tickBtn.innerText = !isUnread ? '鉁� Read' : '鉁� Tick Read';
        tickBtn.onclick = () => markSingleMessageRead(msg.id);
        actions.appendChild(tickBtn);
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'btn-delete';
        delBtn.innerText = '鉁�';
        delBtn.onclick = () => deleteSingleMessage(msg.id);
        actions.appendChild(delBtn);
        card.appendChild(actions);
        listEl.appendChild(card);
    });
}

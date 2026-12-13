import { db, auth } from '../core/firebase.js';
import { state } from '../core/state.js';
import { renderOwnerMessagesUI, saveAlertsCache } from './owner-messages.js';
import { normalizeAnimeKey, showToast } from '../core/utils.js';

// link-alerts feature module.

// Helper: Check if a Keyword Link entry is old / needs expiry check
export function isKeywordLinkStale(entry) {
    if (!entry)
        return false;
    if (entry.reportedBroken)
        return true;
    if (entry.updatedAt && (Date.now() - entry.updatedAt > state.LINK_EXPIRY_WARN_MS))
        return true;
    return false;
}


export function syncStaleLinkAlerts() {
    let changed = false;
    Object.entries(state.botKeywordsMap).forEach(([key, entry]) => {
        if (!entry || !entry.updatedAt)
            return;
        if (Date.now() - entry.updatedAt > state.LINK_EXPIRY_WARN_MS) {
            const alertId = `stale_${key}`;
            if (!state.ownerAlertsList.some(m => m.id === alertId)) {
                state.ownerAlertsList.unshift({
                    id: alertId,
                    type: 'EXPIRY_WARNING',
                    title: `${entry.animeTitle || key} • S${entry.season || 1}`, 
                    detail: `Link saved over ${state.LINK_EXPIRY_WARN_DAYS} days ago — check if link is still active.`,
                    keywordKey: key,
                    read: false,
                    createdAt: Date.now()
                });
                changed = true;
            }
        }
    });
    if (changed) {
        saveAlertsCache();
        renderOwnerMessagesUI();
    }
}


export function initAlertsRealtimeSync(user) {
    if (state.ownerAlertsUnsubscribe) {
        state.ownerAlertsUnsubscribe();
        state.ownerAlertsUnsubscribe = null;
    }
    if (!user) {
        state.ownerAlertsList = [];
        renderOwnerMessagesUI();
        return;
    }
    state.ownerAlertsUnsubscribe = db
        .collection("settings")
        .doc("owner_alerts")
        .onSnapshot((doc) => {
        if (!auth.currentUser)
            return;
        if (doc.exists) {
            const data = doc.data() || {};
            const cloudList = Array.isArray(data.messages)
                ? data.messages
                : [];
            const mergedMap = new Map();
            cloudList.forEach(m => {
                if (m && m.id) {
                    mergedMap.set(m.id, m);
                }
            });
            state.ownerAlertsList.forEach(m => {
                if (m && m.id && !mergedMap.has(m.id)) {
                    mergedMap.set(m.id, m);
                }
            });
            state.ownerAlertsList = Array.from(mergedMap.values()).sort((a, b) => (b.createdAt || 0) -
                (a.createdAt || 0));
            saveAlertsCache();
            renderOwnerMessagesUI();
        }
    }, (err) => {
        console.error("Alerts sync error:", err);
    });
}


export async function persistAlertsToCloud() {
    try {
        await db.collection("settings").doc("owner_alerts").set({ messages: state.ownerAlertsList, updatedAt: Date.now() }, { merge: true });
        saveAlertsCache();
        return true;
    }
    catch (e) {
        console.error("Failed to save owner alert:", e);
        return false;
    }
}


export async function reportBrokenBotLink() {
    const item = state.animeDatabase.find(a => a.id === state.currentAnimeId);
    const animeTitle = item ? item.title : 'Unknown Anime';
    const slug = normalizeAnimeKey(animeTitle);
    const keywordKey = `${slug}_s${state.currentSeason || 1}`;
    const entry = state.botKeywordsMap[keywordKey];
    const sampleLink = (entry && (entry.batch || entry.newEp)) || 'Bot Link';
    const newMsg = {
        id: `report_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        type: 'USER_REPORT',
        title: `${animeTitle} • S${state.currentSeason || 1}`,
        detail: `Reported link issue on "${sampleLink}".`,
        keywordKey,
        read: false,
        createdAt: Date.now()
    };
    try {
        const snap = await db.collection("settings").doc("owner_alerts").get();
        const existing = snap.exists && Array.isArray(snap.data()?.messages) ? snap.data().messages : [];
        await db.collection("settings").doc("owner_alerts").set({ messages: [newMsg, ...existing], updatedAt: Date.now() }, { merge: true });
        showToast("Link issue reported to Owner Studio");
    }
    catch (e) {
        console.error("Report send failed:", e);
        showToast("Failed to send report. Try again later.", true);
    }
}

import { db, auth } from '../core/firebase.js';
import { state } from '../core/state.js';
import { isKeywordLinkStale, syncStaleLinkAlerts } from './link-alerts.js';
import { updateBotDownloadButtons } from '../user/downloads.js';
import { escapeHtml, isAuthorizedOwnerDevice, normalizeAnimeKey, showToast } from '../core/utils.js';

// keyword-manager feature module.

export function loadCachedKeywords() {
    try {
        const cached = localStorage.getItem(state.PORTAL_KEYWORDS_KEY);
        if (cached) {
            state.botKeywordsMap = JSON.parse(cached) || {};
        }
    }
    catch (e) {
        state.botKeywordsMap = {};
    }
    renderKeywordsList();
    populateAnimeTitleDatalist();
    syncStaleLinkAlerts();
}


export function initKeywordsRealtimeSync() {
    db.collection("settings").doc("bot_keywords").onSnapshot((doc) => {
        if (doc.exists) {
            const data = doc.data() || {};
            state.botKeywordsMap = data.items || data || {};
            try {
                localStorage.setItem(state.PORTAL_KEYWORDS_KEY, JSON.stringify(state.botKeywordsMap));
            }
            catch (e) { }
            renderKeywordsList();
            populateAnimeTitleDatalist();
            syncStaleLinkAlerts();
            if (state.currentAnimeId) {
                updateBotDownloadButtons(state.currentAnimeId, state.currentSeason);
            }
        }
    }, (err) => console.error("Keywords sync error:", err));
}


export function populateAnimeTitleDatalist() {
    const dl = document.getElementById('animeTitleDatalist');
    if (!dl)
        return;
    const names = new Set(state.animeDatabase.map(a => a.title).filter(Boolean));
    Object.values(state.botKeywordsMap).forEach(entry => {
        if (entry && entry.animeTitle)
            names.add(entry.animeTitle);
    });
    dl.innerHTML = '';
    names.forEach(name => {
        const opt = document.createElement('option');
        opt.value = name;
        dl.appendChild(opt);
    });
}


export async function saveAnimeKeywordEntry() {
    if (!isAuthorizedOwnerDevice()) {
        showToast("Owner login required", true);
        return;
    }
    const titleInput = document.getElementById('kwAnimeName');
    const seasonInput = document.getElementById('kwSeasonNum');
    const batchInput = document.getElementById('kwBatchValue');
    const newInput = document.getElementById('kwNewValue');
    const animeTitle = (titleInput?.value || '').trim();
    const season = parseInt(seasonInput?.value, 10) || 1;
    const batchVal = (batchInput?.value || '').trim();
    const newVal = (newInput?.value || '').trim();
    if (!animeTitle) {
        showToast("Enter Anime Name first", true);
        return;
    }
    if (!batchVal && !newVal) {
        showToast("Enter Batch or New Episode keyword/link", true);
        return;
    }
    const slug = normalizeAnimeKey(animeTitle);
    const entryKey = `${slug}_s${season}`;
    state.botKeywordsMap[entryKey] = {
        animeTitle,
        season,
        batch: batchVal || `${slug}_s${season}_batch`,
        newEp: newVal || `${slug}_s${season}_new`,
        updatedAt: Date.now()
    };
    try {
        localStorage.setItem(state.PORTAL_KEYWORDS_KEY, JSON.stringify(state.botKeywordsMap));
    }
    catch (e) { }
    renderKeywordsList();
    populateAnimeTitleDatalist();
    if (state.currentAnimeId) {
        updateBotDownloadButtons(state.currentAnimeId, state.currentSeason);
    }
    try {
        await db.collection("settings").doc("bot_keywords").set({ items: state.botKeywordsMap, updatedAt: Date.now() }, { merge: true });
        showToast(`Saved keywords for ${animeTitle} (S${season})`);
    }
    catch (err) {
        showToast("Saved locally (Cloud sync check: " + err.message + ")");
    }
}


export function editKeywordEntry(entryKey) {
    const entry = state.botKeywordsMap[entryKey];
    if (!entry)
        return;
    const titleInput = document.getElementById('kwAnimeName');
    const seasonInput = document.getElementById('kwSeasonNum');
    const batchInput = document.getElementById('kwBatchValue');
    const newInput = document.getElementById('kwNewValue');
    const editorBox = document.querySelector('.keyword-editor-box');
    if (titleInput)
        titleInput.value = entry.animeTitle || '';
    if (seasonInput)
        seasonInput.value = entry.season || 1;
    if (batchInput)
        batchInput.value = entry.batch || '';
    if (newInput)
        newInput.value = entry.newEp || '';
    if (editorBox) {
        editorBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    if (titleInput) {
        setTimeout(() => titleInput.focus(), 120);
    }
    showToast(`Editing ${entry.animeTitle || entryKey} (S${entry.season || 1})`);
}


export async function deleteKeywordEntry(entryKey) {
    if (!isAuthorizedOwnerDevice())
        return;
    if (!state.botKeywordsMap[entryKey])
        return;
    if (!confirm("Delete this keyword entry?"))
        return;
    delete state.botKeywordsMap[entryKey];
    try {
        localStorage.setItem(state.PORTAL_KEYWORDS_KEY, JSON.stringify(state.botKeywordsMap));
    }
    catch (e) { }
    renderKeywordsList();
    populateAnimeTitleDatalist();
    if (state.currentAnimeId) {
        updateBotDownloadButtons(state.currentAnimeId, state.currentSeason);
    }
    try {
        await db.collection("settings").doc("bot_keywords").set({ items: state.botKeywordsMap, updatedAt: Date.now() }, { merge: true });
        showToast("Keyword entry deleted", true);
    }
    catch (err) {
        showToast("Deleted locally", true);
    }
}


export function clearKeywordEditor() {
    const titleInput = document.getElementById('kwAnimeName');
    const seasonInput = document.getElementById('kwSeasonNum');
    const batchInput = document.getElementById('kwBatchValue');
    const newInput = document.getElementById('kwNewValue');
    if (titleInput)
        titleInput.value = '';
    if (seasonInput)
        seasonInput.value = '1';
    if (batchInput)
        batchInput.value = '';
    if (newInput)
        newInput.value = '';
}


export function renderKeywordsList() {
    const container = document.getElementById('keywordsList');
    if (!container)
        return;
    const query = (document.getElementById('keywordSearchInput')?.value || '').trim().toLowerCase();
    const entries = Object.entries(state.botKeywordsMap).filter(([k, v]) => {
        if (!v)
            return false;
        if (!query)
            return true;
        const label = `${v.animeTitle || ''} ${k} ${v.batch || ''} ${v.newEp || ''}`.toLowerCase();
        return label.includes(query);
    });
    container.innerHTML = '';
    if (entries.length === 0) {
        container.innerHTML = '<p style="font-size:0.75rem; color:var(--text-muted); text-align:center; padding:10px;">No matching keywords yet. Add one above.</p>';
        return;
    }
    entries.forEach(([key, entry]) => {
        const card = document.createElement('div');
        card.className = 'keyword-row-card';
        const showYellowTag = isKeywordLinkStale(entry);
        const yellowTagHtml = showYellowTag ? '<span class="keyword-expiry-tag">EXPIRY CHECK</span>' : '';
        const metaDiv = document.createElement('div');
        metaDiv.className = 'keyword-row-meta';
        metaDiv.innerHTML = `
      <div class="keyword-row-title">${escapeHtml(entry.animeTitle || key)} 鈥� S${escapeHtml(entry.season || 1)}${yellowTagHtml}</div>
      <div class="keyword-row-keys">Batch: ${escapeHtml(entry.batch || '-')} | New: ${escapeHtml(entry.newEp || '-')}</div>
    `;
        const actionsDiv = document.createElement('div');
        actionsDiv.className = 'keyword-row-actions';
        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'btn-kw-edit';
        editBtn.innerText = 'Edit';
        editBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            editKeywordEntry(key);
        });
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'btn-delete';
        delBtn.innerText = '鉁�';
        delBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            deleteKeywordEntry(key);
        });
        actionsDiv.appendChild(editBtn);
        actionsDiv.appendChild(delBtn);
        card.appendChild(metaDiv);
        card.appendChild(actionsDiv);
        container.appendChild(card);
    });
}

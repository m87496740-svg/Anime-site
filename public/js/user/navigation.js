import { db, auth } from '../core/firebase.js';
import { state } from '../core/state.js';
import { closePlayerMenu, closePlayerViewUI, toggleScreenLock } from './player.js';
import { closeAllModalsUI, closeFullStudioUI } from '../admin/authentication.js';

// navigation feature module.

export function pushViewState(viewName) {
    if (!history.state || history.state.view !== viewName) {
        history.pushState({ view: viewName }, '', `#${viewName}`);
    }
}


export function handleUiBack() {
    closePlayerMenu();
    if (state.isScreenLocked)
        toggleScreenLock();
    if (history.state && ['player', 'modal', 'studio'].includes(history.state.view)) {
        history.back();
    }
    else {
        closePlayerViewUI();
        closeAllModalsUI();
        closeFullStudioUI();
    }
}

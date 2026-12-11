// Firebase is initialized once using the existing Compat SDK loaded by index.html.
import { firebaseConfig } from './config.js';
if (!firebase.apps.length) { firebase.initializeApp(firebaseConfig); }
export const db = firebase.firestore();
export const auth = firebase.auth();
db.enablePersistence({ synchronizeTabs: true }).catch((err) => {
  if (err && err.code === "failed-precondition") console.warn("Firestore persistence skipped: multiple tabs open.");
  else if (err && err.code === "unimplemented") console.warn("Firestore persistence not supported in this browser.");
  else console.error("Firestore persistence error:", err);
});

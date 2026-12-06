const fs = require("fs");
const path = require("path");
const admin = require("firebase-admin");

async function run() {
  const rawCreds = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!rawCreds) {
    throw new Error("Missing FIREBASE_SERVICE_ACCOUNT secret.");
  }

  const serviceAccount = JSON.parse(rawCreds);
  if (serviceAccount.private_key) {
    serviceAccount.private_key = serviceAccount.private_key.replace(/\\n/g, "\n");
  }

  if (!admin.apps.length) {
    admin.initializeApp({
      credential: admin.credential.cert(serviceAccount),
    });
  }

  const db = admin.firestore();
  const docSnap = await db.collection("settings").doc("bot_keywords").get();
  const data = docSnap.exists ? (docSnap.data() || {}) : {};
  const rawItems = data.items || {};

  const formattedItems = {};
  for (const [key, entry] of Object.entries(rawItems)) {
    if (!entry || typeof entry !== "object") continue;
    const slug = (entry.animeTitle || key)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "") || "anime";
    const season = Number(entry.season || 1);
    const outKey = key || `${slug}_s${season}`;

    formattedItems[outKey] = {
      animeTitle: entry.animeTitle || key,
      season,
      batch: entry.batch || `${slug}_s${season}_batch`,
      newEp: entry.newEp || `${slug}_s${season}_new`,
    };
  }

  const output = {
    bot_username: "pro_file01_bot",
    items: formattedItems,
  };

  const outPath = path.resolve(process.cwd(), process.env.KEYWORDS_FILE_PATH || "public/keywords.json");
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(output, null, 2) + "\n", "utf8");
  console.log(`Updated ${outPath} with ${Object.keys(formattedItems).length} entries.`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});

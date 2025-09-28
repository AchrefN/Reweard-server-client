require('dotenv').config();
const mongoose = require('mongoose');
const Item = require('./models/item');

const LOCAL_URL = "http://localhost:10000";
const PUBLIC_URL = process.env.PUBLIC_URL;

if (!PUBLIC_URL) {
  console.error("❌ Missing PUBLIC_URL in .env");
  process.exit(1);
}

// Connect to DB
require("./config/mongoose.config");

async function updateUrls() {
  try {
    const items = await Item.find({ "itemPics.url": { $regex: LOCAL_URL } });

 for (const item of items) {
  let changed = false;

  item.itemPics = item.itemPics.map(pic => {
    if (pic.url && pic.url.includes(LOCAL_URL)) {
      changed = true;
      return { ...pic, url: pic.url.replace(LOCAL_URL, PUBLIC_URL) };
    }
    return pic;
  });

  if (changed) {
    try {
      await item.save();
      console.log(`✅ Item ${item._id} mis à jour`);
    } catch (saveErr) {
      console.warn(`⚠️ Skipped Item ${item._id} due to validation error:`, saveErr.message);
    }
  }
}

  } catch (err) {
    console.error("❌ Erreur lors de la migration :", err);
  } finally {
    await mongoose.disconnect();
    console.log("✅ Migration terminée !");
    process.exit();
  }
}

updateUrls();

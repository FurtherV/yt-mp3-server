import fs from "fs";
import path from "path";

export function getArg(args, flag, defaultValue = null) {
  const index = args.indexOf(flag);
  if (index !== -1 && index + 1 < args.length) {
    return args[index + 1];
  }
  return defaultValue;
}

/**
 * Read all .mp3 files in the cache directory and return them
 * sorted from oldest → newest by modification time.
 */
export function getCacheEntries(cacheDir) {
  if (!fs.existsSync(cacheDir)) return [];

  const files = fs.readdirSync(cacheDir);

  const entries = files
    .filter(f => f.endsWith(".mp3"))
    .map(f => {
      const fullPath = path.join(cacheDir, f);
      const stats = fs.statSync(fullPath);
      return {
        name: f,
        path: fullPath,
        mtime: stats.mtimeMs
      };
    })
    .sort((a, b) => a.mtime - b.mtime);

  return entries;
}

/**
 * Ensures the cache never exceeds `maxEntries`.
 * If it does, delete the oldest until only maxEntries - 1 remain.
 * This allows one new file to be added safely.
 */
export function enforceCacheLimit(cacheDir, maxEntries = 10) {
  const entries = getCacheEntries(cacheDir);

  if (entries.length < maxEntries) return;

  // Number to delete so we end up with maxEntries - 1 before adding a new file
  const nToDelete = entries.length - (maxEntries - 1);

  for (let i = 0; i < nToDelete; i++) {
    const entry = entries[i];
    try {
      fs.unlinkSync(entry.path);
    } catch (err) {
      console.error("Failed to remove cache file:", entry.path, err);
    }
  }
}

/**
 * Refresh the modification time on a cached file so it becomes the
 * "most recently used" entry in the LRU system.
 */
export function touchCacheEntry(filePath) {
  const now = new Date();
  try {
    fs.utimesSync(filePath, now, now);
  } catch (err) {
    console.error("Failed to update mtime on cached file:", filePath, err);
  }
}
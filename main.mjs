import express from "express";
import fs from "fs";
import path from "path";
import {fileURLToPath} from "url";
import { spawn } from "child_process";
import {getArg, getCacheEntries, enforceCacheLimit, touchCacheEntry} from "./utils.mjs"

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const args = process.argv.slice(2); // remove node + script
const PORT = getArg(args, "--port", 30000);
const CACHE_DIR = getArg(args, "--cache", path.join(__dirname, "cache"));

// Ensure cache directory exists
if (!fs.existsSync(CACHE_DIR)) {
  fs.mkdirSync(CACHE_DIR, {recursive: true});
}

const app = express();

app.get("/music", async (req, res) => {
  console.log(`GET Request to ${req.url}`);

  const id = req.query.id;
  if (!id) {
    return res.status(400).json({ error: "Missing 'id' parameter" });
  }

  const url = `https://www.youtube.com/watch?v=${id}`;
  const cachedPath = path.join(CACHE_DIR, `${id}.mp3`);

  // Serve from cache if present (LRU: update mtime)
  if (fs.existsSync(cachedPath)) {
    console.log(`Serving cached file '${cachedPath}'`)

    // Mark as recently used
    touchCacheEntry(cachedPath);

    res.setHeader("Content-Type", "audio/mpeg");
    res.setHeader("Content-Disposition", `inline; filename="${id}.mp3"`);
    return fs.createReadStream(cachedPath).pipe(res);
  }

  // Enforce cache limit BEFORE creating a new cached file
  enforceCacheLimit(CACHE_DIR, 10);

  // Download + convert with yt-dlp and save to cache
  const args = [
    url,
    "-f", "bestaudio/best",
    "--extract-audio",
    "--audio-format", "mp3",
    "-o", "-" // send MP3 to stdout
  ];

  console.log(`Downloading ${url}`);
  const child = spawn("yt-dlp", args, {
    stdio: ["ignore", "pipe", "pipe"]
  });

  // Prepare headers before streaming
  res.setHeader("Content-Type", "audio/mpeg");
  res.setHeader("Content-Disposition", `inline; filename="${id}.mp3"`);

  // Write output both to response **and** cache file
  const cacheWriteStream = fs.createWriteStream(cachedPath);

  child.stdout.on("data", chunk => {
    res.write(chunk);
    cacheWriteStream.write(chunk);
  });

  let stderrBuffer = "";
  child.stderr.on("data", chunk => stderrBuffer += chunk.toString());

  child.on("close", code => {
    cacheWriteStream.end();

    if (code !== 0) {
      console.warn("Download failed");

      // Delete incomplete file if failure
      if (fs.existsSync(cachedPath)) fs.unlinkSync(cachedPath);

      if (!res.headersSent) {
        return res.status(500).json({
          error: "yt-dlp failed",
          details: stderrBuffer
        });
      }
      return res.end();
    }

    console.log("Download complete");

    res.end(); // streaming finished
  });
});

app.use((req, res) => {
  res.status(404).json({error: "Invalid endpoint"});
});

app.listen(PORT, () => {
  console.log("Server running on port " + PORT);
  console.log("Cache directory: " + CACHE_DIR);
});
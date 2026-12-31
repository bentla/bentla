import path from "path";

// DATA_DIR points at persistent storage when the app is hosted
const dataDir = process.env.DATA_DIR || process.cwd();

export const dbPath = path.resolve(dataDir, "dev.db");
export const uploadDir = path.resolve(dataDir, "uploads");

export const videoTypes: Record<string, string> = {
  "video/mp4": "mp4",
  "video/quicktime": "mov",
  "video/webm": "webm",
  "video/avi": "avi",
  "video/x-msvideo": "avi",
};

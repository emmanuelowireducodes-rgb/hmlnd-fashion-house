import { DatabaseSync } from "node:sqlite";
import { readdir, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dataDir = path.resolve(process.argv[2] || path.join(root, ".data"));
const databasePath = path.join(dataDir, "studio.sqlite");
const db = new DatabaseSync(databasePath, { readOnly: true });
try {
  const integrity = db.prepare("PRAGMA integrity_check").all().map((row) => row.integrity_check);
  const foreignKeyViolations = db.prepare("PRAGMA foreign_key_check").all().length;
  const migrations = db
    .prepare("SELECT version FROM schema_migrations ORDER BY version")
    .all()
    .map((row) => row.version);
  const tables = db
    .prepare(
      "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
    )
    .all()
    .map((row) => row.name);
  const tableCounts = Object.fromEntries(
    tables.map((table) => [table, db.prepare(`SELECT COUNT(*) AS count FROM "${table}"`).get().count]),
  );
  const mediaDirectory = path.join(dataDir, "media");
  const mediaFiles = await readdir(mediaDirectory).catch((error) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  let mediaBytes = 0;
  for (const name of mediaFiles) mediaBytes += (await stat(path.join(mediaDirectory, name))).size;
  const mediaIds = new Set(db.prepare("SELECT id FROM media").all().map((row) => row.id));
  const storedMediaFiles = new Set(mediaFiles);
  const missingMediaFiles = [...mediaIds].filter((id) => !storedMediaFiles.has(id)).length;
  const orphanMediaFiles = [...storedMediaFiles].filter((name) => !mediaIds.has(name)).length;
  const databaseBytes = (await stat(databasePath)).size;
  const report = {
    database: path.relative(root, databasePath),
    databaseBytes,
    integrity,
    foreignKeyViolations,
    migrationVersions: migrations,
    tableCounts,
    mediaFileCount: mediaFiles.length,
    mediaBytes,
    missingMediaFiles,
    orphanMediaFiles,
  };
  console.log(JSON.stringify(report, null, 2));
  if (
    integrity.length !== 1 ||
    integrity[0] !== "ok" ||
    foreignKeyViolations !== 0 ||
    missingMediaFiles !== 0 ||
    orphanMediaFiles !== 0
  ) {
    process.exitCode = 1;
  }
} finally {
  db.close();
}

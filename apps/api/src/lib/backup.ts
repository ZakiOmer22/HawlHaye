import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import readline from "node:readline";
import zlib from "node:zlib";
import { createRequire } from "node:module";
import { pipeline as pipelineCb, Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

/**
 * Built-in backups: a logical export of the database plus the uploads folder, gzip-compressed and
 * (when BACKUP_ENCRYPTION_KEY is set) encrypted with AES-256-GCM. Files are written to BACKUP_DIR
 * (default ./backups). Server-made `.gpg` files from infra/backup/backup.sh in the same folder are
 * listed too. Restores are never done from here: use scripts/restore-backup.mjs.
 */

export type BackupInfo = {
  name: string;
  day: string;
  kind: "database" | "uploads";
  sizeBytes: number;
  modifiedAt: string;
  encrypted: boolean;
  source: "app" | "server";
};

export class BackupError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
    this.name = "BackupError";
  }
}

/* ───────────── minimal pg typing (pg is a transitive dependency of @prisma/adapter-pg) ───────────── */

type PgClient = {
  connect(): Promise<void>;
  query(sql: string, params?: unknown[]): Promise<{ rows: Record<string, string | null>[] }>;
  end(): Promise<void>;
};
type PgModule = { Client: new (cfg: { connectionString: string; types: unknown }) => PgClient };

function loadPg(): PgModule {
  const req = createRequire(path.join(process.cwd(), "package.json"));
  return req("pg") as PgModule;
}

/** Return every value as raw text, so rows round-trip exactly (dates, bytea, bigint, json, arrays). */
const RAW_TYPES = { getTypeParser: () => (v: string) => v };

const quoteIdent = (n: string) => `"${n.replace(/"/g, '""')}"`;

/* ───────────── paths and settings ───────────── */

export function backupDir(): string {
  const dir = process.env.BACKUP_DIR
    ? path.resolve(process.env.BACKUP_DIR)
    : path.resolve("backups");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

const DAY_RE = /^\d{8}$/;
const NAME_RE = /^[\w.-]+$/;
const APP_FILE_RE = /\.(json\.gz|tar\.gz)(\.enc)?$/;
const MAGIC = Buffer.from("HWLB1");
const CHECK_EVERY_MS = 30 * 60_000;
const STALE_AFTER_H = 26;

function encryptionKey(): Buffer | null {
  const raw = process.env.BACKUP_ENCRYPTION_KEY?.trim();
  if (!raw) return null;
  const key = /^[0-9a-fA-F]{64}$/.test(raw) ? Buffer.from(raw, "hex") : Buffer.from(raw, "base64");
  if (key.length !== 32) {
    throw new BackupError(
      "BACKUP_ENCRYPTION_KEY must be 32 bytes (64 hex characters or base64).",
      500,
    );
  }
  return key;
}

function keyConfigured(): boolean {
  try {
    return encryptionKey() !== null;
  } catch {
    return false;
  }
}

/* ───────────── encryption streams (file = MAGIC + iv(12) + ciphertext + tag(16)) ───────────── */

async function* encryptStream(src: AsyncIterable<Buffer>, key: Buffer): AsyncGenerator<Buffer> {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  yield Buffer.concat([MAGIC, iv]);
  for await (const chunk of src) {
    const out = cipher.update(chunk);
    if (out.length) yield out;
  }
  yield cipher.final();
  yield cipher.getAuthTag();
}

async function* decryptStream(src: AsyncIterable<Buffer>, key: Buffer): AsyncGenerator<Buffer> {
  let head: Buffer = Buffer.alloc(0);
  let tail: Buffer = Buffer.alloc(0);
  let decipher: crypto.DecipherGCM | null = null;
  for await (const chunk of src) {
    let data: Buffer = chunk;
    if (!decipher) {
      head = Buffer.concat([head, chunk]);
      if (head.length < MAGIC.length + 12) continue;
      if (!head.subarray(0, MAGIC.length).equals(MAGIC))
        throw new BackupError("Not a HAWL encrypted backup.", 400);
      decipher = crypto.createDecipheriv(
        "aes-256-gcm",
        key,
        head.subarray(MAGIC.length, MAGIC.length + 12),
      );
      data = head.subarray(MAGIC.length + 12);
    }
    tail = Buffer.concat([tail, data]);
    if (tail.length > 16) {
      const n = tail.length - 16;
      yield decipher.update(tail.subarray(0, n));
      tail = tail.subarray(n);
    }
  }
  if (!decipher || tail.length !== 16) throw new BackupError("The backup file is truncated.", 400);
  decipher.setAuthTag(tail);
  yield decipher.final();
}

/* ───────────── producers ───────────── */

async function* databaseLines(): AsyncGenerator<Buffer> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new BackupError("DATABASE_URL is not set.", 500);
  const client = new (loadPg().Client)({ connectionString: url, types: RAW_TYPES });
  await client.connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const tables = (
      await client.query(
        "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name",
      )
    ).rows.map((r) => String(r.table_name));
    let migrations: string[] = [];
    if (tables.includes("_prisma_migrations")) {
      migrations = (
        await client.query("SELECT migration_name FROM _prisma_migrations ORDER BY migration_name")
      ).rows.map((r) => String(r.migration_name));
    }
    const data = tables.filter((t) => t !== "_prisma_migrations");
    yield Buffer.from(
      JSON.stringify({
        format: "hawl-backup-v1",
        createdAt: new Date().toISOString(),
        tables: data,
        migrations,
      }) + "\n",
    );
    for (const table of data) {
      await client.query(`DECLARE bk NO SCROLL CURSOR FOR SELECT * FROM ${quoteIdent(table)}`);
      for (;;) {
        const { rows } = await client.query("FETCH 500 FROM bk");
        if (rows.length === 0) break;
        yield Buffer.from(rows.map((r) => JSON.stringify({ t: table, r })).join("\n") + "\n");
      }
      await client.query("CLOSE bk");
    }
    await client.query("COMMIT");
  } finally {
    await client.end().catch(() => undefined);
  }
}

/** Minimal ustar writer (node built-ins only). Symlinks and over-long names are skipped. */
function tarHeader(name: string, size: number, mtime: number, mode: number): Buffer | null {
  let prefix = "";
  let base = name;
  if (Buffer.byteLength(base) > 100) {
    const i = base.lastIndexOf("/", base.length - 1);
    const probe = (p: string, b: string) =>
      Buffer.byteLength(p) <= 155 && Buffer.byteLength(b) <= 100;
    let cut = i;
    while (cut > 0 && !probe(base.slice(0, cut), base.slice(cut + 1)))
      cut = base.lastIndexOf("/", cut - 1);
    if (cut <= 0) return null;
    prefix = base.slice(0, cut);
    base = base.slice(cut + 1);
  }
  const h = Buffer.alloc(512);
  h.write(base, 0, 100, "utf8");
  h.write(mode.toString(8).padStart(7, "0") + "\0", 100);
  h.write("0000000\0", 108);
  h.write("0000000\0", 116);
  h.write(size.toString(8).padStart(11, "0") + "\0", 124);
  h.write(
    Math.floor(mtime / 1000)
      .toString(8)
      .padStart(11, "0") + "\0",
    136,
  );
  h.write("        ", 148);
  h.write("0", 156);
  h.write("ustar\0" + "00", 257);
  h.write(prefix, 345, 155, "utf8");
  let sum = 0;
  for (const b of h) sum += b;
  h.write(sum.toString(8).padStart(6, "0") + "\0 ", 148);
  return h;
}

async function* walk(root: string, rel: string): AsyncGenerator<{ file: string; rel: string }> {
  for (const e of await fsp.readdir(root, { withFileTypes: true })) {
    const full = path.join(root, e.name);
    if (e.isDirectory()) yield* walk(full, `${rel}/${e.name}`);
    else if (e.isFile()) yield { file: full, rel: `${rel}/${e.name}` };
  }
}

function uploadRoots(): { root: string; rel: string }[] {
  return [
    { root: path.resolve("uploads"), rel: "uploads" },
    { root: path.resolve("public", "uploads"), rel: "public-uploads" },
  ].filter((r) => fs.existsSync(r.root));
}

async function* tarStream(roots: { root: string; rel: string }[]): AsyncGenerator<Buffer> {
  for (const { root, rel } of roots) {
    for await (const f of walk(root, rel)) {
      const st = await fsp.stat(f.file);
      if (st.size >= 8 ** 11) continue;
      const header = tarHeader(f.rel, st.size, st.mtimeMs, 0o644);
      if (!header) continue;
      yield header;
      let written = 0;
      for await (const chunk of fs.createReadStream(f.file)) {
        const buf = chunk as Buffer;
        written += buf.length;
        yield buf;
      }
      if (written !== st.size) throw new BackupError(`File changed while archiving: ${f.rel}`, 500);
      const pad = (512 - (st.size % 512)) % 512;
      if (pad) yield Buffer.alloc(pad);
    }
  }
  yield Buffer.alloc(1024);
}

/* ───────────── create / retention / log ───────────── */

const pad2 = (n: number) => String(n).padStart(2, "0");
const dayOf = (d: Date) =>
  `${d.getUTCFullYear()}${pad2(d.getUTCMonth() + 1)}${pad2(d.getUTCDate())}`;

function appendLog(line: string): void {
  try {
    const url = process.env.DATABASE_URL;
    const safe = url ? line.split(url).join("***") : line;
    fs.appendFileSync(
      path.join(backupDir(), "backup.log"),
      `${new Date().toISOString()} ${safe}\n`,
    );
  } catch {
    /* logging must never break a backup */
  }
}

const fmtSize = (b: number) =>
  b > 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`;

async function writeFile(
  dest: string,
  source: AsyncIterable<Buffer>,
  key: Buffer | null,
): Promise<void> {
  const tmp = `${dest}.tmp-${crypto.randomBytes(4).toString("hex")}`;
  try {
    const sink = fs.createWriteStream(tmp, { mode: 0o600 });
    if (key) {
      await pipeline(
        Readable.from(source),
        zlib.createGzip({ level: 6 }),
        (s: AsyncIterable<Buffer>) => encryptStream(s, key),
        sink,
      );
    } else {
      await pipeline(Readable.from(source), zlib.createGzip({ level: 6 }), sink);
    }
    await fsp.rename(tmp, dest);
  } catch (err) {
    await fsp.rm(tmp, { force: true });
    throw err;
  }
}

function applyRetention(dir: string): void {
  const days = Number(process.env.BACKUP_RETENTION_DAYS ?? 30);
  if (!Number.isFinite(days) || days < 1) return;
  const cutoff = dayOf(new Date(Date.now() - days * 86_400_000));
  for (const d of fs.readdirSync(dir)) {
    if (!DAY_RE.test(d) || d >= cutoff) continue;
    const folder = path.join(dir, d);
    for (const f of fs.readdirSync(folder)) {
      if (f.startsWith("hawl-") && APP_FILE_RE.test(f))
        fs.rmSync(path.join(folder, f), { force: true });
    }
    if (fs.readdirSync(folder).length === 0) fs.rmdirSync(folder);
  }
}

let running = false;

export async function createBackup(trigger: "manual" | "scheduled"): Promise<BackupInfo[]> {
  if (running) throw new BackupError("A backup is already running.", 409);
  running = true;
  try {
    const key = encryptionKey();
    const now = new Date();
    const dir = path.join(backupDir(), dayOf(now));
    await fsp.mkdir(dir, { recursive: true, mode: 0o700 });
    const stamp = `${dayOf(now)}T${pad2(now.getUTCHours())}${pad2(now.getUTCMinutes())}${pad2(now.getUTCSeconds())}Z`;
    const ext = key ? ".enc" : "";
    const made: string[] = [];

    const dbName = `hawl-${stamp}.db.json.gz${ext}`;
    await writeFile(path.join(dir, dbName), databaseLines(), key);
    made.push(dbName);

    const roots = uploadRoots();
    if (roots.length > 0) {
      const upName = `hawl-${stamp}.uploads.tar.gz${ext}`;
      await writeFile(path.join(dir, upName), tarStream(roots), key);
      made.push(upName);
    }

    const infos = made.map((n) => describe(dayOf(now), n, "app"));
    for (const i of infos)
      appendLog(
        `OK ${trigger} ${i.kind} ${fmtSize(i.sizeBytes)}${i.encrypted ? " encrypted" : ""}`,
      );
    applyRetention(backupDir());
    return infos;
  } catch (err) {
    appendLog(`ERROR ${trigger} ${(err as Error).message}`);
    throw err;
  } finally {
    running = false;
  }
}

/* ───────────── list / resolve / verify ───────────── */

function describe(day: string, name: string, source: "app" | "server"): BackupInfo {
  const st = fs.statSync(path.join(backupDir(), day, name));
  return {
    name,
    day,
    kind:
      name.includes(".uploads.") || name.endsWith(".tar.gz") || name.endsWith(".tar.gz.enc")
        ? "uploads"
        : "database",
    sizeBytes: st.size,
    modifiedAt: st.mtime.toISOString(),
    encrypted: source === "server" || name.endsWith(".enc"),
    source,
  };
}

let nextRun: string | null = null;

export function listBackups(): {
  dir: string;
  files: BackupInfo[];
  newestDatabase: BackupInfo | null;
  newestUploads: BackupInfo | null;
  ageHours: number | null;
  status: "ok" | "stale" | "none";
  encryptionConfigured: boolean;
  nextRun: string | null;
  logTail: string[];
} {
  const dir = backupDir();
  const days = fs
    .readdirSync(dir)
    .filter((d) => DAY_RE.test(d))
    .sort()
    .reverse()
    .slice(0, 14);
  const files: BackupInfo[] = [];
  for (const day of days) {
    for (const name of fs.readdirSync(path.join(dir, day))) {
      if (/\.tmp-[0-9a-f]+$/.test(name)) continue;
      if (/^[\w.-]+\.gpg$/.test(name)) files.push(describe(day, name, "server"));
      else if (name.startsWith("hawl-") && APP_FILE_RE.test(name))
        files.push(describe(day, name, "app"));
    }
  }
  files.sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));
  const newestDatabase = files.find((f) => f.kind === "database") ?? null;
  const newestUploads = files.find((f) => f.kind === "uploads") ?? null;
  const ageHours = newestDatabase
    ? Math.round(((Date.now() - new Date(newestDatabase.modifiedAt).getTime()) / 3_600_000) * 10) /
      10
    : null;
  let logTail: string[] = [];
  try {
    logTail = fs.readFileSync(path.join(dir, "backup.log"), "utf8").trim().split("\n").slice(-15);
  } catch {
    /* no log yet */
  }
  return {
    dir,
    files: files.slice(0, 40),
    newestDatabase,
    newestUploads,
    ageHours,
    status: ageHours === null ? "none" : ageHours <= STALE_AFTER_H ? "ok" : "stale",
    encryptionConfigured: keyConfigured(),
    nextRun,
    logTail,
  };
}

export function resolveBackupFile(day: string, name: string): string {
  if (!DAY_RE.test(day) || !NAME_RE.test(name) || name.includes(".."))
    throw new BackupError("Backup not found", 404);
  const root = backupDir();
  const full = path.resolve(root, day, name);
  if (!full.startsWith(root + path.sep) || !fs.existsSync(full) || !fs.statSync(full).isFile()) {
    throw new BackupError("Backup not found", 404);
  }
  return full;
}

export async function verifyBackup(
  day: string,
  name: string,
): Promise<{ ok: boolean; detail: string; tables?: number; rows?: number }> {
  const file = resolveBackupFile(day, name);
  if (name.endsWith(".gpg")) {
    const size = fs.statSync(file).size;
    return size > 0
      ? {
          ok: true,
          detail:
            "File exists and is not empty. It can only be fully verified with the private key, using restore.sh.",
        }
      : { ok: false, detail: "The file is empty." };
  }
  if (!APP_FILE_RE.test(name)) return { ok: false, detail: "Unknown backup type." };
  try {
    let src: AsyncIterable<Buffer> = fs.createReadStream(file);
    if (name.endsWith(".enc")) {
      const key = encryptionKey();
      if (!key)
        return {
          ok: false,
          detail: "This backup is encrypted and BACKUP_ENCRYPTION_KEY is not set.",
        };
      src = decryptStream(src, key);
    }
    // pipeline() forwards a source/decryption error to the consumer (plain .pipe() would not).
    const plain = zlib.createGunzip();
    pipelineCb(Readable.from(src), plain, () => undefined);
    if (/\.tar\.gz(\.enc)?$/.test(name)) {
      let bytes = 0;
      for await (const c of plain) bytes += (c as Buffer).length;
      return bytes >= 1024 && bytes % 512 === 0
        ? { ok: true, detail: `Archive is readable (${fmtSize(bytes)} uncompressed).` }
        : { ok: false, detail: "The archive is damaged." };
    }
    let header: { format?: string; tables?: string[] } | null = null;
    let rows = 0;
    for await (const line of readline.createInterface({ input: plain, crlfDelay: Infinity })) {
      if (!line) continue;
      const obj = JSON.parse(line) as { format?: string; tables?: string[]; t?: string };
      if (!header) {
        if (obj.format !== "hawl-backup-v1" || !Array.isArray(obj.tables)) {
          return { ok: false, detail: "Missing or unknown backup header." };
        }
        header = obj;
      } else if (!obj.t || !header.tables?.includes(obj.t)) {
        return { ok: false, detail: "A row refers to an unknown table." };
      } else rows++;
    }
    if (!header) return { ok: false, detail: "The backup is empty." };
    const tables = header.tables?.length ?? 0;
    return { ok: true, detail: `Readable: ${tables} tables, ${rows} rows.`, tables, rows };
  } catch (err) {
    const msg = (err as Error).message;
    return {
      ok: false,
      detail:
        name.endsWith(".enc") && /auth|Unsupported state|header check|data check/i.test(msg)
          ? "Wrong key or the file is corrupted."
          : `Damaged backup: ${msg}`,
    };
  }
}

/* ───────────── scheduler ───────────── */

let schedulerStarted = false;

export function startBackupScheduler(log: (m: string) => void): void {
  if (schedulerStarted || process.env.NODE_ENV === "test" || process.env.BACKUP_AUTO === "false")
    return;
  schedulerStarted = true;
  const tick = async () => {
    nextRun = new Date(Date.now() + CHECK_EVERY_MS).toISOString();
    try {
      const { ageHours } = listBackups();
      if (ageHours === null || ageHours > 24) {
        log("backup: no recent backup, creating one");
        await createBackup("scheduled");
        log("backup: scheduled backup finished");
      }
    } catch (err) {
      log(`backup: scheduled backup failed: ${(err as Error).message}`);
    }
  };
  nextRun = new Date(Date.now() + 60_000).toISOString();
  setTimeout(() => void tick(), 60_000).unref();
  setInterval(() => void tick(), CHECK_EVERY_MS).unref();
}

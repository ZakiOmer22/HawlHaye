#!/usr/bin/env node
// Restore a HAWL backup (made by the app: *.db.json.gz or *.db.json.gz.enc) into an EMPTY database.
//   node scripts/restore-backup.mjs <file> --to <postgres-url> [--key <hex|base64>]
// Run `npx prisma migrate deploy` against the target first, so the tables exist.
// It refuses to touch a database that already contains data. Encrypted files need the key
// (--key or BACKUP_ENCRYPTION_KEY). Server .gpg backups are restored with infra/backup/restore.sh.
import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import zlib from "node:zlib";
import { createRequire } from "node:module";
import { pipeline, Readable } from "node:stream";

const MAGIC = Buffer.from("HWLB1");
const BATCH_ROWS = 500;
const MAX_PARAMS = 60000;

function fail(msg, code = 1) {
  console.error(`\nERROR: ${msg}`);
  process.exit(code);
}

function parseArgs(argv) {
  const out = { file: null, to: null, key: process.env.BACKUP_ENCRYPTION_KEY || null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--to") out.to = argv[++i];
    else if (a === "--key") out.key = argv[++i];
    else if (!a.startsWith("--") && !out.file) out.file = a;
    else fail(`Unknown argument: ${a}`);
  }
  if (!out.file || !out.to) {
    fail("Usage: node scripts/restore-backup.mjs <file> --to <postgres-url> [--key <hex|base64>]");
  }
  return out;
}

function loadPg() {
  for (const base of [path.resolve("package.json"), path.resolve("apps/api/package.json")]) {
    try {
      return createRequire(base)("pg");
    } catch {
      /* try next */
    }
  }
  fail("The `pg` package was not found. Run npm install first.");
}

function parseKey(raw) {
  const key = /^[0-9a-fA-F]{64}$/.test(raw) ? Buffer.from(raw, "hex") : Buffer.from(raw, "base64");
  if (key.length !== 32) fail("The key must be 32 bytes (64 hex characters or base64).");
  return key;
}

async function* decryptStream(src, key) {
  let head = Buffer.alloc(0);
  let tail = Buffer.alloc(0);
  let decipher = null;
  for await (const chunk of src) {
    let data = chunk;
    if (!decipher) {
      head = Buffer.concat([head, chunk]);
      if (head.length < MAGIC.length + 12) continue;
      if (!head.subarray(0, MAGIC.length).equals(MAGIC))
        throw new Error("Not a HAWL encrypted backup.");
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
  if (!decipher || tail.length !== 16) throw new Error("The backup file is truncated.");
  decipher.setAuthTag(tail);
  yield decipher.final();
}

function openLines(file, keyRaw) {
  let src = fs.createReadStream(file);
  if (file.endsWith(".enc")) {
    if (!keyRaw) fail("This backup is encrypted. Pass --key or set BACKUP_ENCRYPTION_KEY.");
    src = Readable.from(decryptStream(src, parseKey(keyRaw)));
  }
  const gunzip = zlib.createGunzip();
  pipeline(src, gunzip, () => undefined); // forwards read/decrypt errors to the consumer
  return readline.createInterface({ input: gunzip, crlfDelay: Infinity });
}

const q = (n) => `"${n.replace(/"/g, '""')}"`;

async function insertRows(client, table, rows) {
  if (rows.length === 0) return;
  const cols = Object.keys(rows[0]);
  const per = Math.max(1, Math.min(BATCH_ROWS, Math.floor(MAX_PARAMS / Math.max(1, cols.length))));
  for (let i = 0; i < rows.length; i += per) {
    const part = rows.slice(i, i + per);
    const params = [];
    const tuples = part.map((r) => `(${cols.map((c) => `$${params.push(r[c])}`).join(",")})`);
    await client.query(
      `INSERT INTO ${q(table)} (${cols.map(q).join(",")}) VALUES ${tuples.join(",")}`,
      params,
    );
  }
}

/** Foreign keys between public tables: { child, parent, cols, refCols }. */
async function foreignKeys(client) {
  const { rows } = await client.query(`
    SELECT cl.relname AS child, pl.relname AS parent,
      (SELECT array_agg(a.attname::text ORDER BY k.ord) FROM unnest(c.conkey) WITH ORDINALITY k(attnum, ord)
         JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.attnum) AS cols,
      (SELECT array_agg(a.attname::text ORDER BY k.ord) FROM unnest(c.confkey) WITH ORDINALITY k(attnum, ord)
         JOIN pg_attribute a ON a.attrelid = c.confrelid AND a.attnum = k.attnum) AS ref_cols
    FROM pg_constraint c
    JOIN pg_class cl ON cl.oid = c.conrelid
    JOIN pg_class pl ON pl.oid = c.confrelid
    JOIN pg_namespace n ON n.oid = cl.relnamespace
    WHERE c.contype = 'f' AND n.nspname = 'public'`);
  return rows.map((r) => ({ child: r.child, parent: r.parent, cols: r.cols, refCols: r.ref_cols }));
}

/** Parents first. Returns null if the tables form a cycle (self-references are handled separately). */
function orderTables(tables, fks) {
  const deps = new Map(tables.map((t) => [t, new Set()]));
  for (const f of fks)
    if (f.child !== f.parent && deps.has(f.child) && deps.has(f.parent))
      deps.get(f.child).add(f.parent);
  const out = [];
  const left = new Set(tables);
  while (left.size) {
    const ready = [...left].filter((t) => [...deps.get(t)].every((p) => !left.has(p))).sort();
    if (ready.length === 0) return null;
    for (const t of ready) {
      out.push(t);
      left.delete(t);
    }
  }
  return out;
}

/** Order the rows of one table so a row comes after the row its own foreign key points to. */
function orderSelfReferencing(rows, selfFks) {
  if (selfFks.length === 0 || rows.length < 2) return rows;
  const single = selfFks.filter((f) => f.cols.length === 1);
  if (single.length !== selfFks.length) return rows;
  const done = [];
  let pending = rows;
  const have = single.map(() => new Set());
  while (pending.length) {
    const next = [];
    for (const r of pending) {
      const ok = single.every((f, i) => r[f.cols[0]] == null || have[i].has(r[f.cols[0]]));
      if (ok) {
        done.push(r);
        single.forEach((f, i) => have[i].add(r[f.refCols[0]]));
      } else next.push(r);
    }
    if (next.length === pending.length)
      throw new Error("Circular references inside a table; use a superuser to restore.");
    pending = next;
  }
  return done;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!fs.existsSync(args.file)) fail(`File not found: ${args.file}`);
  if (/\.gpg$/.test(args.file))
    fail("This is a server backup (.gpg). Restore it with infra/backup/restore.sh.");

  const pg = loadPg();
  const client = new pg.Client({ connectionString: args.to });
  await client
    .connect()
    .catch(() => fail("Could not connect to the target database (check the URL)."));

  const lines = openLines(args.file, args.key);
  const it = lines[Symbol.asyncIterator]();
  const first = await it.next();
  if (first.done) fail("The backup is empty.");
  let header;
  try {
    header = JSON.parse(first.value);
  } catch {
    fail("Could not read the backup header (wrong key or damaged file).");
  }
  if (header.format !== "hawl-backup-v1") fail("Unknown backup format.");

  const target = (
    await client.query(
      "SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE' AND table_name <> '_prisma_migrations'",
    )
  ).rows.map((r) => r.table_name);

  const missing = header.tables.filter((t) => !target.includes(t));
  if (missing.length)
    fail(
      `The target database lacks tables: ${missing.join(", ")}. Run "npx prisma migrate deploy" on it first.`,
    );

  const filled = [];
  for (const t of target) {
    const { rows } = await client.query(`SELECT 1 FROM ${q(t)} LIMIT 1`);
    if (rows.length) filled.push(t);
  }
  if (filled.length) {
    fail(
      `Refusing to restore: the target database is not empty (${filled.join(", ")}). Use a new, empty database.`,
      2,
    );
  }

  let replica = false;
  try {
    await client.query("SET session_replication_role = replica");
    replica = true;
  } catch {
    /* not a superuser: restore in foreign-key order instead */
  }

  const counts = new Map(header.tables.map((t) => [t, 0]));
  const spool = replica ? null : await fsp.mkdtemp(path.join(os.tmpdir(), "hawl-restore-"));
  try {
    await client.query("BEGIN");
    let batch = [];
    let batchTable = null;
    const flush = async () => {
      await insertRows(client, batchTable, batch);
      batch = [];
    };
    const spoolFiles = new Map();
    for (;;) {
      const n = await it.next();
      if (n.done) break;
      if (!n.value) continue;
      const { t, r } = JSON.parse(n.value);
      if (!counts.has(t)) throw new Error(`Unknown table in backup: ${t}`);
      counts.set(t, counts.get(t) + 1);
      if (replica) {
        if (batchTable !== t || batch.length >= BATCH_ROWS) {
          if (batch.length) await flush();
          batchTable = t;
        }
        batch.push(r);
      } else {
        if (!spoolFiles.has(t)) spoolFiles.set(t, path.join(spool, `${spoolFiles.size}.ndjson`));
        fs.appendFileSync(spoolFiles.get(t), n.value + "\n");
      }
    }
    if (replica && batch.length) await flush();

    if (!replica) {
      const fks = await foreignKeys(client);
      const order = orderTables(header.tables, fks);
      if (!order)
        throw new Error(
          "The tables reference each other in a cycle. Restore with a superuser account.",
        );
      for (const t of order) {
        if (!spoolFiles.has(t)) continue;
        const rows = fs
          .readFileSync(spoolFiles.get(t), "utf8")
          .split("\n")
          .filter(Boolean)
          .map((l) => JSON.parse(l).r);
        const self = fks.filter((f) => f.child === t && f.parent === t);
        await insertRows(client, t, orderSelfReferencing(rows, self));
      }
    }

    const seqs = await client.query(
      "SELECT table_name, column_name FROM information_schema.columns WHERE table_schema='public' AND column_default LIKE 'nextval(%'",
    );
    for (const s of seqs.rows) {
      if (!counts.has(s.table_name)) continue;
      await client.query(
        `SELECT setval(pg_get_serial_sequence($1, $2), COALESCE(MAX(${q(s.column_name)}), 1), MAX(${q(s.column_name)}) IS NOT NULL) FROM ${q(s.table_name)}`,
        [q(s.table_name), s.column_name],
      );
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    if (spool) await fsp.rm(spool, { recursive: true, force: true });
    fail(`Restore failed and was rolled back. ${err.message}`);
  } finally {
    if (spool) await fsp.rm(spool, { recursive: true, force: true });
  }
  await client.end();

  console.log(
    `Restored ${[...counts.values()].reduce((a, b) => a + b, 0)} rows into ${counts.size} tables:`,
  );
  for (const [t, n] of counts) console.log(`  ${t.padEnd(32)} ${n}`);
  if (replica)
    console.log("\n(Foreign keys were not re-checked during the load: ran as a superuser.)");
}

main().catch((e) =>
  fail(
    /header check|data check|authenticate/i.test(e.message)
      ? "Wrong key or the backup file is damaged."
      : e.message,
  ),
);

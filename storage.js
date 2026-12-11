/*
 * Storage for the AngloMoz database.
 *
 *  - No MONGODB_URI set  -> a JSON file (data/db.json). Good for running on your own computer.
 *  - MONGODB_URI is set  -> MongoDB (e.g. a free MongoDB Atlas cluster). Needed on hosts like Render,
 *                           whose disk is wiped on every restart/redeploy.
 *
 * The whole database is kept in memory (it is small) and written back after every change.
 * With MongoDB each admin / occupant / quiz / attempt is its own document and only the
 * records that actually changed are written, so saving stays fast as the data grows.
 */
const fs = require('fs');
const path = require('path');

const COLLECTIONS = {
  admins: x => x.id,
  occupants: x => x.id,
  quizzes: x => x.id,
  attempts: x => x.id,
  removed: x => x.matricNo,
  bank: x => x.id,
  certTemplates: x => x.id,   // v2.0 certificate designs (one document per design)
  judges: x => x.id,          // v2.3 Final judges
};
const META_FIELDS = ['finalLegacyV22', 'secret', 'dismissed', 'dictionary', 'certs', 'final', 'finalTest']; // certs = v2.0 certificate approvals, final = v2.2 Grand Final

class FileStore {
  constructor(file) { this.file = file; this.kind = 'file'; }
  async load() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    if (!fs.existsSync(this.file)) return null;
    return JSON.parse(fs.readFileSync(this.file, 'utf8'));
  }
  save(db) {
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
    fs.renameSync(tmp, this.file);
  }
  async flush() {}
}

class MongoStore {
  constructor(uri, dbName) {
    this.kind = 'mongodb';
    const { MongoClient } = require('mongodb');
    this.client = new MongoClient(uri, { maxPoolSize: 5, serverSelectionTimeoutMS: 15000 });
    this.dbName = dbName;
    this.hashes = {};      // collection -> Map(key -> JSON) of what is stored in MongoDB
    this.metaHash = '';
    this.timer = null;
    this.running = null;
    this.pending = false;
    this.data = null;
  }
  async load() {
    await this.client.connect();
    this.db = this.client.db(this.dbName);
    const meta = await this.db.collection('meta').findOne({ _id: 'meta' });
    if (!meta) return null;
    const data = {};
    for (const f of META_FIELDS) data[f] = meta[f];
    for (const [name, key] of Object.entries(COLLECTIONS)) {
      const docs = await this.db.collection(name).find({}, { projection: { _id: 0 } }).toArray();
      data[name] = docs;
      this.hashes[name] = new Map(docs.map(d => [key(d), JSON.stringify(d)]));
    }
    this.metaHash = JSON.stringify(META_FIELDS.map(f => data[f]));
    return data;
  }
  // Called after every change. Changes made within 300 ms are written together.
  save(db) {
    this.data = db;
    if (this.timer) return;
    this.timer = setTimeout(() => { this.timer = null; this.flush().catch(() => {}); }, 300);
  }
  async flush() {
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    if (!this.data) return;
    if (this.running) { this.pending = true; return this.running; }
    this.running = this._write(this.data)
      .catch(err => {
        console.error('[storage] Could not save to MongoDB, retrying in 5 seconds:', err.message);
        setTimeout(() => this.save(this.data), 5000);
      })
      .finally(() => {
        this.running = null;
        if (this.pending) { this.pending = false; this.save(this.data); }
      });
    return this.running;
  }
  async _write(db) {
    for (const [name, key] of Object.entries(COLLECTIONS)) {
      const before = this.hashes[name] || new Map();
      const after = new Map();
      const ops = [];
      for (const item of db[name] || []) {
        const k = key(item), json = JSON.stringify(item);
        after.set(k, json);
        if (before.get(k) !== json) ops.push({ replaceOne: { filter: { _id: k }, replacement: { _id: k, ...item }, upsert: true } });
      }
      for (const k of before.keys()) if (!after.has(k)) ops.push({ deleteOne: { filter: { _id: k } } });
      if (ops.length) await this.db.collection(name).bulkWrite(ops, { ordered: false });
      this.hashes[name] = after;
    }
    const metaJson = JSON.stringify(META_FIELDS.map(f => db[f]));
    if (metaJson !== this.metaHash) {
      const doc = { _id: 'meta', updatedAt: new Date() };
      for (const f of META_FIELDS) doc[f] = db[f];
      await this.db.collection('meta').replaceOne({ _id: 'meta' }, doc, { upsert: true });
      this.metaHash = metaJson;
    }
  }
}

function createStore({ dataFile }) {
  const uri = process.env.MONGODB_URI;
  if (uri) return new MongoStore(uri, process.env.MONGODB_DB || 'anglomoz');
  return new FileStore(dataFile);
}

module.exports = { createStore };

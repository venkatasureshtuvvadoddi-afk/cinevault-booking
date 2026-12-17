const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { MongoWireClient } = require("./mongoWire");

const SERVER_DIR = path.resolve(__dirname, "..");
const ROOT_DIR = path.resolve(SERVER_DIR, "..");
const CLIENT_DIR = path.join(ROOT_DIR, "client");
const DATA_DIR = path.join(SERVER_DIR, "data");
const DB_PATH = path.join(DATA_DIR, "db.json");
const SECRET_PATH = path.join(DATA_DIR, ".secret");

const MONGO_URI = process.env.MONGO_URI || "mongodb://127.0.0.1:27017/imovies";

function ensureTokenSecret() {
  if (fs.existsSync(SECRET_PATH)) {
    return fs.readFileSync(SECRET_PATH, "utf8").trim();
  }
  const secret = crypto.randomBytes(32).toString("hex");
  fs.writeFileSync(SECRET_PATH, secret, "utf8");
  return secret;
}

function readSeedJson() {
  if (!fs.existsSync(DB_PATH)) {
    return { movies: [], theaters: [], snacks: [], users: [], bookings: [], movieRequests: [], otpChallenges: [] };
  }
  return JSON.parse(fs.readFileSync(DB_PATH, "utf8"));
}

function writeSeedJson(db) {
  const tmpPath = `${DB_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), "utf8");
  fs.renameSync(tmpPath, DB_PATH);
}

// Adapter used only when explicitly requested via USE_JSON_FALLBACK=1 in sandboxed tests
function createJsonFallbackAdapter() {
  const mapKey = {
    movies: "movies",
    theaters: "theaters",
    snacks: "snacks",
    users: "users",
    bookings: "bookings",
    movierequests: "movieRequests",
    otpchallenges: "otpChallenges",
    rereleases: "reReleases",
  };

  function matches(doc, filter = {}) {
    for (const [k, v] of Object.entries(filter)) {
      if (doc[k] !== v) return false;
    }
    return true;
  }

  return {
    mode: "json-fallback",
    uri: "local-json-fallback",
    collection(name) {
      const key = mapKey[name] || name;
      return {
        async find(filter = {}, options = {}) {
          const db = readSeedJson();
          let list = (db[key] || []).filter((d) => matches(d, filter));
          if (options.sort) {
            const [[sk, dir]] = Object.entries(options.sort);
            list = list.slice().sort((a, b) => (a[sk] > b[sk] ? dir : a[sk] < b[sk] ? -dir : 0));
          }
          if (options.limit) list = list.slice(0, options.limit);
          return list;
        },
        async findOne(filter = {}) {
          const db = readSeedJson();
          return (db[key] || []).find((d) => matches(d, filter)) || null;
        },
        async insertOne(doc) {
          const db = readSeedJson();
          if (!Array.isArray(db[key])) db[key] = [];
          db[key].push({ ...doc });
          writeSeedJson(db);
          return { insertedId: doc.id || doc._id };
        },
        async insertMany(docs) {
          const db = readSeedJson();
          if (!Array.isArray(db[key])) db[key] = [];
          db[key].push(...docs);
          writeSeedJson(db);
          return { insertedCount: docs.length };
        },
        async updateOne(filter, update) {
          const db = readSeedJson();
          const list = db[key] || [];
          const target = list.find((d) => matches(d, filter));
          if (target && update.$set) {
            Object.assign(target, update.$set);
            writeSeedJson(db);
          }
          return { acknowledged: true };
        },
        async deleteOne(filter) {
          const db = readSeedJson();
          const list = db[key] || [];
          const idx = list.findIndex((d) => matches(d, filter));
          if (idx === -1) return { deletedCount: 0 };
          list.splice(idx, 1);
          writeSeedJson(db);
          return { deletedCount: 1 };
        },
        async deleteMany(filter = {}) {
          const db = readSeedJson();
          const before = (db[key] || []).length;
          db[key] = (db[key] || []).filter((d) => !matches(d, filter));
          writeSeedJson(db);
          return { deletedCount: before - db[key].length };
        },
        async countDocuments(filter = {}) {
          const db = readSeedJson();
          return (db[key] || []).filter((d) => matches(d, filter)).length;
        },
        async createIndex() {},
      };
    },
    close() {},
  };
}

let activeAdapter = null;

function wrapOfficialMongoDb(mongoDb, uri, client) {
  return {
    mode: "mongodb-official",
    uri,
    dbName: mongoDb.databaseName,
    collection(name) {
      const col = mongoDb.collection(name);
      return {
        find: (filter = {}, options = {}) => {
          let cursor = col.find(filter);
          if (options.sort) cursor = cursor.sort(options.sort);
          if (options.limit) cursor = cursor.limit(options.limit);
          return cursor.toArray();
        },
        findOne: (filter = {}) => col.findOne(filter),
        insertOne: (doc) => col.insertOne(doc),
        insertMany: (docs) => (docs.length ? col.insertMany(docs) : Promise.resolve({ insertedCount: 0 })),
        updateOne: (filter, update, options = {}) => col.updateOne(filter, update, options),
        deleteOne: (filter) => col.deleteOne(filter),
        deleteMany: (filter = {}) => col.deleteMany(filter),
        countDocuments: (filter = {}) => col.countDocuments(filter),
        createIndex: (keys, options = {}) => col.createIndex(keys, options),
      };
    },
    close: () => client.close(),
  };
}

async function seedInitialCollections(adapter) {
  const seed = readSeedJson();
  const seedMap = [
    ["movies", seed.movies || []],
    ["theaters", seed.theaters || []],
    ["snacks", seed.snacks || []],
    ["users", seed.users || []],
    ["bookings", seed.bookings || []],
    ["movierequests", seed.movieRequests || []],
    ["rereleases", seed.reReleases || []],
  ];

  for (const [colName, docs] of seedMap) {
    if (!docs.length) continue;
    const col = adapter.collection(colName);
    const existingCount = await col.countDocuments();
    if (existingCount === 0) {
      await col.insertMany(docs);
    }
  }

  await adapter.collection("users").createIndex({ email: 1 }, { unique: true }).catch(() => {});
  await adapter.collection("movies").createIndex({ id: 1 }, { unique: true }).catch(() => {});
  await adapter.collection("bookings").createIndex({ id: 1 }, { unique: true }).catch(() => {});
  await adapter.collection("rereleases").createIndex({ id: 1 }, { unique: true }).catch(() => {});
}

async function connectDatabase() {
  if (activeAdapter) return activeAdapter;

  if (process.env.USE_JSON_FALLBACK === "1") {
    activeAdapter = createJsonFallbackAdapter();
    return activeAdapter;
  }

  let officialMongo = null;
  try {
    officialMongo = require("mongodb");
  } catch {
    officialMongo = null;
  }

  if (officialMongo && officialMongo.MongoClient) {
    const client = new officialMongo.MongoClient(MONGO_URI);
    await client.connect();
    const parsedDbName = new URL(MONGO_URI.replace(/^mongodb:\/\//, "http://")).pathname.replace(/^\//, "") || "imovies";
    const db = client.db(parsedDbName);
    await db.command({ ping: 1 });
    activeAdapter = wrapOfficialMongoDb(db, MONGO_URI, client);
  } else {
    const wire = new MongoWireClient(MONGO_URI);
    await wire.connect();
    await wire.command({ ping: 1 });
    activeAdapter = {
      mode: "mongodb-wire",
      uri: MONGO_URI,
      dbName: wire.dbName,
      collection: (name) => wire.collection(name),
      close: () => wire.close(),
    };
  }

  await seedInitialCollections(activeAdapter);
  return activeAdapter;
}

function getCollection(name) {
  if (!activeAdapter) {
    throw new Error("Database not connected yet. Call connectDatabase() first.");
  }
  return activeAdapter.collection(name);
}

function getDatabaseInfo() {
  if (!activeAdapter) {
    return { connected: false, uri: MONGO_URI, mode: "disconnected" };
  }
  return {
    connected: true,
    uri: activeAdapter.uri,
    dbName: activeAdapter.dbName || "imovies",
    mode: activeAdapter.mode,
  };
}

module.exports = {
  ROOT_DIR,
  SERVER_DIR,
  CLIENT_DIR,
  DATA_DIR,
  DB_PATH,
  MONGO_URI,
  TOKEN_SECRET: ensureTokenSecret(),
  connectDatabase,
  getCollection,
  getDatabaseInfo,
};

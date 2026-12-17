const net = require("net");
const crypto = require("crypto");

function encodeCString(str) {
  return Buffer.concat([Buffer.from(String(str), "utf8"), Buffer.from([0x00])]);
}

function encodeBsonValue(key, val) {
  const keyBuf = encodeCString(key);
  if (val === null || val === undefined) {
    return Buffer.concat([Buffer.from([0x0a]), keyBuf]);
  }
  if (typeof val === "boolean") {
    return Buffer.concat([Buffer.from([0x08]), keyBuf, Buffer.from([val ? 0x01 : 0x00])]);
  }
  if (typeof val === "bigint") {
    const b = Buffer.allocUnsafe(8);
    b.writeBigInt64LE(val, 0);
    return Buffer.concat([Buffer.from([0x12]), keyBuf, b]);
  }
  if (typeof val === "number") {
    if (Number.isInteger(val)) {
      if (val >= -2147483648 && val <= 2147483647) {
        const b = Buffer.allocUnsafe(4);
        b.writeInt32LE(val, 0);
        return Buffer.concat([Buffer.from([0x10]), keyBuf, b]);
      }
      const b = Buffer.allocUnsafe(8);
      b.writeBigInt64LE(BigInt(val), 0);
      return Buffer.concat([Buffer.from([0x12]), keyBuf, b]);
    }
    const b = Buffer.allocUnsafe(8);
    b.writeDoubleLE(val, 0);
    return Buffer.concat([Buffer.from([0x01]), keyBuf, b]);
  }
  if (typeof val === "string") {
    const strBuf = Buffer.from(val, "utf8");
    const lenBuf = Buffer.allocUnsafe(4);
    lenBuf.writeInt32LE(strBuf.length + 1, 0);
    return Buffer.concat([Buffer.from([0x02]), keyBuf, lenBuf, strBuf, Buffer.from([0x00])]);
  }
  if (val instanceof Date) {
    const b = Buffer.allocUnsafe(8);
    b.writeBigInt64LE(BigInt(val.getTime()), 0);
    return Buffer.concat([Buffer.from([0x09]), keyBuf, b]);
  }
  if (Array.isArray(val)) {
    const arrDoc = {};
    for (let i = 0; i < val.length; i++) {
      arrDoc[String(i)] = val[i];
    }
    return Buffer.concat([Buffer.from([0x04]), keyBuf, encodeBson(arrDoc)]);
  }
  if (typeof val === "object") {
    return Buffer.concat([Buffer.from([0x03]), keyBuf, encodeBson(val)]);
  }
  return encodeBsonValue(key, String(val));
}

function encodeBson(doc) {
  const parts = [];
  for (const [k, v] of Object.entries(doc || {})) {
    if (v === undefined) continue;
    parts.push(encodeBsonValue(k, v));
  }
  const body = Buffer.concat(parts);
  const lenBuf = Buffer.allocUnsafe(4);
  lenBuf.writeInt32LE(body.length + 5, 0);
  return Buffer.concat([lenBuf, body, Buffer.from([0x00])]);
}

function readCString(buf, offset) {
  const end = buf.indexOf(0x00, offset);
  if (end === -1) throw new Error("Invalid BSON cstring");
  return { value: buf.toString("utf8", offset, end), next: end + 1 };
}

function decodeBson(buf, start = 0, isArray = false) {
  const totalLen = buf.readInt32LE(start);
  const endPos = start + totalLen - 1;
  let pos = start + 4;
  const out = isArray ? [] : {};

  while (pos < endPos) {
    const type = buf[pos++];
    if (type === 0x00) break;
    const keyInfo = readCString(buf, pos);
    const key = keyInfo.value;
    pos = keyInfo.next;

    let val;
    switch (type) {
      case 0x01: // double
        val = buf.readDoubleLE(pos);
        pos += 8;
        break;
      case 0x02: { // string
        const sLen = buf.readInt32LE(pos);
        val = buf.toString("utf8", pos + 4, pos + 4 + sLen - 1);
        pos += 4 + sLen;
        break;
      }
      case 0x03: { // document
        const dLen = buf.readInt32LE(pos);
        val = decodeBson(buf, pos, false);
        pos += dLen;
        break;
      }
      case 0x04: { // array
        const aLen = buf.readInt32LE(pos);
        val = decodeBson(buf, pos, true);
        pos += aLen;
        break;
      }
      case 0x05: { // binary
        const bLen = buf.readInt32LE(pos);
        val = buf.subarray(pos + 5, pos + 5 + bLen).toString("base64");
        pos += 5 + bLen;
        break;
      }
      case 0x07: // ObjectId
        val = buf.subarray(pos, pos + 12).toString("hex");
        pos += 12;
        break;
      case 0x08: // boolean
        val = buf[pos++] === 0x01;
        break;
      case 0x09: // UTC datetime
        val = new Date(Number(buf.readBigInt64LE(pos)));
        pos += 8;
        break;
      case 0x0a: // null
        val = null;
        break;
      case 0x0b: { // regex
        const pat = readCString(buf, pos);
        const opts = readCString(buf, pat.next);
        val = new RegExp(pat.value, opts.value);
        pos = opts.next;
        break;
      }
      case 0x10: // int32
        val = buf.readInt32LE(pos);
        pos += 4;
        break;
      case 0x11: // timestamp
        val = Number(buf.readBigUInt64LE(pos));
        pos += 8;
        break;
      case 0x12: { // int64
        const big = buf.readBigInt64LE(pos);
        val =
          big >= BigInt(Number.MIN_SAFE_INTEGER) && big <= BigInt(Number.MAX_SAFE_INTEGER)
            ? Number(big)
            : big;
        pos += 8;
        break;
      }
      case 0xff:
      case 0x7f:
        val = null;
        break;
      default:
        throw new Error(`Unsupported BSON type: 0x${type.toString(16)}`);
    }

    if (isArray) {
      out.push(val);
    } else {
      out[key] = val;
    }
  }

  return out;
}

class MongoWireClient {
  constructor(uri = "mongodb://127.0.0.1:27017/imovies") {
    const parsed = new URL(uri.replace(/^mongodb:\/\//, "http://"));
    this.host = parsed.hostname === "localhost" ? "127.0.0.1" : parsed.hostname || "127.0.0.1";
    this.port = Number(parsed.port) || 27017;
    this.dbName = parsed.pathname.replace(/^\//, "") || "imovies";
    this.socket = null;
    this.requestId = 1;
    this.pending = new Map();
    this.recvBuffer = Buffer.alloc(0);
  }

  connect() {
    if (this.socket && !this.socket.destroyed) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const sock = net.connect({ host: this.host, port: this.port });
      this.socket = sock;

      const onInitialError = (err) => {
        sock.destroy();
        reject(err);
      };
      sock.once("error", onInitialError);

      sock.once("connect", () => {
        sock.removeListener("error", onInitialError);
        sock.on("data", (chunk) => this._onData(chunk));
        sock.on("error", (err) => this._rejectAll(err));
        sock.on("close", () => this._rejectAll(new Error("MongoDB socket closed")));
        resolve();
      });
    });
  }

  _rejectAll(err) {
    for (const { reject } of this.pending.values()) {
      reject(err);
    }
    this.pending.clear();
  }

  _onData(chunk) {
    this.recvBuffer = Buffer.concat([this.recvBuffer, chunk]);
    while (this.recvBuffer.length >= 4) {
      const msgLen = this.recvBuffer.readInt32LE(0);
      if (this.recvBuffer.length < msgLen) break;
      const packet = this.recvBuffer.subarray(0, msgLen);
      this.recvBuffer = this.recvBuffer.subarray(msgLen);

      const responseTo = packet.readInt32LE(8);
      const opCode = packet.readInt32LE(12);
      const waiter = this.pending.get(responseTo);
      if (!waiter) continue;
      this.pending.delete(responseTo);

      try {
        if (opCode !== 2013) {
          throw new Error(`Unexpected MongoDB opCode ${opCode}`);
        }
        // Header (16) + flagBits (4) + sectionKind (1) = 21 bytes
        const doc = decodeBson(packet, 21, false);
        if (doc.ok !== 1) {
          throw new Error(doc.errmsg || "MongoDB command error");
        }
        waiter.resolve(doc);
      } catch (err) {
        waiter.reject(err);
      }
    }
  }

  async command(cmdDoc) {
    await this.connect();
    const reqId = this.requestId++;
    const payload = { ...cmdDoc, $db: this.dbName };
    const bson = encodeBson(payload);
    const totalLen = 16 + 4 + 1 + bson.length;
    const frame = Buffer.allocUnsafe(totalLen);
    frame.writeInt32LE(totalLen, 0);
    frame.writeInt32LE(reqId, 4);
    frame.writeInt32LE(0, 8);
    frame.writeInt32LE(2013, 12); // OP_MSG
    frame.writeUInt32LE(0, 16); // flagBits
    frame[20] = 0x00; // sectionKind = body
    bson.copy(frame, 21);

    return new Promise((resolve, reject) => {
      this.pending.set(reqId, { resolve, reject });
      this.socket.write(frame);
    });
  }

  collection(name) {
    const client = this;
    return {
      async find(filter = {}, options = {}) {
        const cmd = { find: name, filter };
        if (options.sort) cmd.sort = options.sort;
        if (options.limit) cmd.limit = options.limit;
        const reply = await client.command(cmd);
        let docs = (reply.cursor && reply.cursor.firstBatch) || [];
        let cursorId = reply.cursor && reply.cursor.id;
        while (cursorId && cursorId !== 0 && cursorId !== 0n) {
          const more = await client.command({ getMore: cursorId, collection: name });
          const nextBatch = (more.cursor && more.cursor.nextBatch) || [];
          docs = docs.concat(nextBatch);
          cursorId = more.cursor && more.cursor.id;
        }
        return docs;
      },
      async findOne(filter = {}) {
        const reply = await client.command({ find: name, filter, limit: 1 });
        const batch = (reply.cursor && reply.cursor.firstBatch) || [];
        return batch[0] || null;
      },
      async insertOne(doc) {
        const copy = { ...doc };
        if (!copy._id) copy._id = crypto.randomBytes(12).toString("hex");
        await client.command({ insert: name, documents: [copy] });
        return { insertedId: copy._id };
      },
      async insertMany(docs) {
        if (!docs.length) return { insertedCount: 0 };
        const prepared = docs.map((d) => ({ _id: d._id || crypto.randomBytes(12).toString("hex"), ...d }));
        await client.command({ insert: name, documents: prepared });
        return { insertedCount: prepared.length };
      },
      async updateOne(filter, update, options = {}) {
        await client.command({
          update: name,
          updates: [{ q: filter, u: update, multi: false, upsert: Boolean(options.upsert) }],
        });
        return { acknowledged: true };
      },
      async deleteOne(filter) {
        const res = await client.command({
          delete: name,
          deletes: [{ q: filter, limit: 1 }],
        });
        return { deletedCount: res.n || 0 };
      },
      async deleteMany(filter = {}) {
        const res = await client.command({
          delete: name,
          deletes: [{ q: filter, limit: 0 }],
        });
        return { deletedCount: res.n || 0 };
      },
      async countDocuments(filter = {}) {
        const res = await client.command({ count: name, query: filter });
        return res.n || 0;
      },
      async createIndex(keys, options = {}) {
        const idxName = Object.entries(keys)
          .map(([k, v]) => `${k}_${v}`)
          .join("_");
        await client.command({
          createIndexes: name,
          indexes: [{ key: keys, name: idxName, unique: Boolean(options.unique) }],
        });
      },
    };
  }

  close() {
    if (this.socket && !this.socket.destroyed) {
      this.socket.end();
      this.socket.destroy();
    }
    this.socket = null;
  }
}

module.exports = {
  MongoWireClient,
  encodeBson,
  decodeBson,
};

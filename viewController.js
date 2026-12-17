const fs = require("fs");
const path = require("path");
const { CLIENT_DIR } = require("../config/database");

const VIEWS_DIR = path.join(CLIENT_DIR, "views");
const PUBLIC_DIR = path.join(CLIENT_DIR, "public");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".ico": "image/x-icon",
};

const VIEW_ROUTES = {
  "/": "index.html",
  "/index.html": "index.html",
  "/login": "login.html",
  "/login.html": "login.html",
  "/register": "register.html",
  "/register.html": "register.html",
};

function sendFile(res, filePath) {
  fs.readFile(filePath, (err, content) => {
    if (err) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      return res.end("Not found");
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
    });
    res.end(content);
  });
}

function serveViewOrAsset(req, res, pathname) {
  if (VIEW_ROUTES[pathname]) {
    return sendFile(res, path.join(VIEWS_DIR, VIEW_ROUTES[pathname]));
  }

  let relPath = pathname;
  if (relPath.startsWith("/client/")) {
    relPath = relPath.slice("/client".length);
  }

  const clientCandidate = path.normalize(path.join(CLIENT_DIR, relPath));
  if (!clientCandidate.startsWith(CLIENT_DIR)) {
    res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
    return res.end("Forbidden");
  }

  if (fs.existsSync(clientCandidate) && fs.statSync(clientCandidate).isFile()) {
    return sendFile(res, clientCandidate);
  }

  const publicCandidate = path.normalize(path.join(PUBLIC_DIR, relPath));
  if (!publicCandidate.startsWith(PUBLIC_DIR)) {
    res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
    return res.end("Forbidden");
  }

  return sendFile(res, publicCandidate);
}

module.exports = {
  serveViewOrAsset,
};

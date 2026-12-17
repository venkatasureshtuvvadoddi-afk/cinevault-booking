const http = require("http");
const { connectDatabase, MONGO_URI } = require("./config/database");
const { handleRequest } = require("./routes/router");

const PORT = Number(process.env.PORT) || 3003;
const server = http.createServer(handleRequest);

async function startServer() {
  try {
    const db = await connectDatabase();
    console.log(`Connected to MongoDB (${db.mode}) at ${db.uri}`);
    server.listen(PORT, () => {
      console.log(`IMOVIES MVC server running at http://localhost:${PORT}`);
    });
  } catch (err) {
    console.error(`Failed to connect to MongoDB at ${MONGO_URI}:`, err.message);
    console.error("Make sure MongoDB Community Server is running on localhost:27017.");
    process.exit(1);
  }
}

if (require.main === module) {
  startServer();
}

module.exports = {
  server,
  handleRequest,
  startServer,
};

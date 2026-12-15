const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });

const connectDB = require("./config/db.js");
const { createApp } = require("./app");

const PORT = process.env.PORT !== undefined ? Number(process.env.PORT) : 5001;

async function startServer() {
  await connectDB();
  const { server } = createApp();
  server.listen(PORT, () => {
    console.log(`Forge server running on port ${PORT}`);
  });
  return server;
}

if (require.main === module) {
  startServer().catch((err) => {
    console.error("Failed to start server:", err.message);
    process.exit(1);
  });
}

module.exports = { startServer };

const mongoose = require("mongoose");

function resolveDatabaseConfig(env = process.env.NODE_ENV) {
  const mode = env === "production" ? "production" : env === "test" ? "test" : "development";

  if (mode === "production") {
    const uri = process.env.MONGO_URI_PROD || process.env.conn || "";
    const dbName = process.env.MONGO_DB_PROD || "forge_prod";
    return { mode, uri, dbName };
  }

  if (mode === "test") {
    const uri = process.env.MONGO_URI_TEST || process.env.conn || "";
    const dbName = process.env.MONGO_DB_TEST || "forge_test";
    return { mode, uri, dbName };
  }

  const uri = process.env.MONGO_URI_DEV || process.env.conn || "";
  const dbName = process.env.MONGO_DB_DEV || "forge_dev";
  return { mode, uri, dbName };
}

const connectDB = async () => {
  const { mode, uri, dbName } = resolveDatabaseConfig(process.env.NODE_ENV);
  if (!uri) {
    throw new Error(`MongoDB connection URI is missing for NODE_ENV=${mode}.`);
  }
  if (mode === "production" && !process.env.JWT_SECRET) {
    throw new Error("JWT_SECRET must be set in production.");
  }

  try {
    await mongoose.connect(uri, { dbName });
    console.log(`MongoDB connection successful (${mode}:${dbName})`);
  } catch (error) {
    console.log(error.message);
    throw error;
  }
};

connectDB.resolveDatabaseConfig = resolveDatabaseConfig;
module.exports = connectDB;

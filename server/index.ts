import dotenv from "dotenv";
import app from "./app.js";
import { db } from "./db.js";

dotenv.config();

const PORT = Number(process.env.PORT || 5000);

async function startServer() {
  try {
    await db.connect();

    app.listen(PORT, () => {
      console.log(`RECALLDOSE API running on http://localhost:${PORT}`);
    });
  } catch (error) {
    console.error("DATABASE CONNECTION ERROR:", error);
    process.exit(1);
  }
}

void startServer();

// src/lib/db.js
// Client PostgreSQL partagé pour toute l'application

import { Pool } from "pg";

// SSL obligatoire en production, sauf si la base est sur la machine elle-même (le trafic ne quitte pas l'hôte)
function hoteLocal(url) {
  try {
    return ["localhost", "127.0.0.1", "::1", "[::1]"].includes(new URL(url).hostname);
  } catch {
    return false;
  }
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl:
    process.env.NODE_ENV === "production" && !hoteLocal(process.env.DATABASE_URL)
      ? { rejectUnauthorized: true, ca: process.env.PG_CA_CERT }
      : false,
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
});

export async function query(text, params) {
  const client = await pool.connect();
  try {
    const result = await client.query(text, params);
    return result;
  } finally {
    client.release();
  }
}

export default pool;

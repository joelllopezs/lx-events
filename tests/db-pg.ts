import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "../src/db/schema";
export const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 40 });
export const db = drizzle(pool, { schema });
export { schema };

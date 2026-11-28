import { drizzle } from "drizzle-orm/bun-sqlite";

import env from "~env";

import { relations } from "./relations";

const db = drizzle({
	connection: { source: env.DB_FILE },
	relations,
});

export default db;

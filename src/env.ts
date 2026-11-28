import { z } from "zod";

const envSchema = z.object({
	NODE_ENV: z.enum(["development", "production"]).default("development"),
	DB_FILE: z.string(),
	TOKEN: z.string(),
});

const env = envSchema.parse(process.env);

export default env;

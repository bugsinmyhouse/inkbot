import db from "~database";
import { guildSettings } from "~database/schema";

export const DEFAULT_PREFIX = "!";

export const getGuildSettings = (guildId: string) => {
	return db.query.guildSettings.findFirst({
		where: { guildId },
	});
};

type GuildSettingsUpdate = Partial<
	Omit<typeof guildSettings.$inferInsert, "guildId">
>;
export const updateGuildSettings = (
	guildId: string,
	values: GuildSettingsUpdate,
) => {
	return db
		.insert(guildSettings)
		.values({
			guildId,
			...values,
		})
		.onConflictDoUpdate({
			target: guildSettings.guildId,
			set: values,
		});
};

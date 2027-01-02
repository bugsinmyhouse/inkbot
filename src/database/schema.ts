import {
	integer,
	primaryKey,
	sqliteTable,
	text,
} from "drizzle-orm/sqlite-core";

export const guildSettings = sqliteTable("guild_settings", {
	guildId: text().primaryKey(),
	prefix: text(),
	starboardChannelId: text(),
	starboardEnabled: integer({ mode: "boolean" }).notNull().default(false),
});

export const starboardEmojis = sqliteTable(
	"starboard_emojis",
	{
		guildId: text().notNull(),
		emoji: text().notNull(),
		threshold: integer().notNull(),
	},
	(t) => [primaryKey({ columns: [t.guildId, t.emoji] })],
);

export const starboardMessages = sqliteTable(
	"starboard_messages",
	{
		messageId: text().notNull(),
		emoji: text().notNull(),
		starboardMessageId: text().notNull(),
	},
	(t) => [primaryKey({ columns: [t.messageId, t.emoji] })],
);

export const starboardBlacklist = sqliteTable(
	"starboard_blacklist",
	{
		guildId: text().notNull(),
		channelId: text().notNull(),
	},
	(t) => [primaryKey({ columns: [t.guildId, t.channelId] })],
);

export const reactionRoles = sqliteTable(
	"reaction_roles",
	{
		guildId: text().notNull(),
		channelId: text().notNull(),
		messageId: text().notNull(),
		emoji: text().notNull(),
		roleId: text().notNull(),
	},
	(t) => [primaryKey({ columns: [t.messageId, t.emoji] })],
);

export const autoReactions = sqliteTable(
	"auto_reactions",
	{
		guildId: text().notNull(),
		keyword: text().notNull(),
		emoji: text().notNull(),
		cooldown: integer().default(0).notNull(),
		chance: integer().default(100).notNull(),
		latest: integer({ mode: "timestamp_ms" }),
	},
	(t) => [primaryKey({ columns: [t.guildId, t.keyword, t.emoji] })],
);

export const autoReplies = sqliteTable(
	"auto_replies",
	{
		guildId: text().notNull(),
		keyword: text().notNull(),
		reply: text().notNull(),
		cooldown: integer().default(0).notNull(),
		chance: integer().default(100).notNull(),
		latest: integer({ mode: "timestamp_ms" }),
	},
	(t) => [primaryKey({ columns: [t.guildId, t.keyword] })],
);

// shared by a keyword's reply and reactions
export const autoReplyRoleLimits = sqliteTable(
	"auto_reply_role_limits",
	{
		guildId: text().notNull(),
		keyword: text().notNull(),
		whitelistRoleIds: text({ mode: "json" }).$type<string[]>().notNull(),
		blacklistRoleIds: text({ mode: "json" }).$type<string[]>().notNull(),
	},
	(t) => [primaryKey({ columns: [t.guildId, t.keyword] })],
);

export const autoReplyBlacklist = sqliteTable(
	"auto_reply_blacklist",
	{
		guildId: text().notNull(),
		channelId: text().notNull(),
	},
	(t) => [primaryKey({ columns: [t.guildId, t.channelId] })],
);

export const coinWallets = sqliteTable("coin_wallets", {
	userId: text().primaryKey(),
	balance: integer().notNull().default(0),
	lastDaily: integer({ mode: "timestamp" }),
});

export const farmPlots = sqliteTable(
	"farm_plots",
	{
		userId: text().notNull(),
		plotNum: integer().notNull(),
		berry: text(),
		plantedAt: integer({ mode: "timestamp_ms" }),
		wateredAt: integer({ mode: "timestamp_ms" }),
		wateredUntil: integer({ mode: "timestamp_ms" }),
		growthTime: integer(),
	},
	(t) => [primaryKey({ columns: [t.userId, t.plotNum] })],
);

export const farmBerries = sqliteTable(
	"farm_berries",
	{
		userId: text().notNull(),
		berryId: text().notNull(),
		berries: integer().notNull().default(0),
		seeds: integer().notNull().default(0),
	},
	(t) => [primaryKey({ columns: [t.userId, t.berryId] })],
);

export const farmUpgrades = sqliteTable(
	"farm_upgrades",
	{
		userId: text().notNull(),
		upgradeId: text().notNull(),
		level: integer().notNull().default(0),
	},
	(t) => [primaryKey({ columns: [t.userId, t.upgradeId] })],
);

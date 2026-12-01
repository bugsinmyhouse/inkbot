CREATE TABLE `coin_wallets` (
	`userId` text PRIMARY KEY,
	`balance` integer DEFAULT 0 NOT NULL,
	`lastDaily` integer
);
--> statement-breakpoint
CREATE TABLE `guild_settings` (
	`guildId` text PRIMARY KEY,
	`starboardChannelId` text,
	`starboardEnabled` integer DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE `reaction_roles` (
	`guildId` text NOT NULL,
	`channelId` text NOT NULL,
	`messageId` text NOT NULL,
	`emoji` text NOT NULL,
	`roleId` text NOT NULL,
	CONSTRAINT `reaction_roles_pk` PRIMARY KEY(`messageId`, `emoji`)
);
--> statement-breakpoint
CREATE TABLE `starboard_blacklist` (
	`guildId` text NOT NULL,
	`channelId` text NOT NULL,
	CONSTRAINT `starboard_blacklist_pk` PRIMARY KEY(`guildId`, `channelId`)
);
--> statement-breakpoint
CREATE TABLE `starboard_emojis` (
	`guildId` text NOT NULL,
	`emoji` text NOT NULL,
	`threshold` integer NOT NULL,
	CONSTRAINT `starboard_emojis_pk` PRIMARY KEY(`guildId`, `emoji`)
);
--> statement-breakpoint
CREATE TABLE `starboard_messages` (
	`messageId` text NOT NULL,
	`emoji` text NOT NULL,
	`starboardMessageId` text NOT NULL,
	CONSTRAINT `starboard_messages_pk` PRIMARY KEY(`messageId`, `emoji`)
);

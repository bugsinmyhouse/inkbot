CREATE TABLE `auto_reactions` (
	`guildId` text NOT NULL,
	`keyword` text NOT NULL,
	`emoji` text NOT NULL,
	CONSTRAINT `auto_reactions_pk` PRIMARY KEY(`guildId`, `keyword`, `emoji`)
);
--> statement-breakpoint
CREATE TABLE `auto_replies` (
	`guildId` text NOT NULL,
	`keyword` text NOT NULL,
	`reply` text NOT NULL,
	CONSTRAINT `auto_replies_pk` PRIMARY KEY(`guildId`, `keyword`)
);
--> statement-breakpoint
CREATE TABLE `auto_reply_blacklist` (
	`guildId` text NOT NULL,
	`channelId` text NOT NULL,
	CONSTRAINT `auto_reply_blacklist_pk` PRIMARY KEY(`guildId`, `channelId`)
);

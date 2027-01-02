CREATE TABLE `auto_reply_role_limits` (
	`guildId` text NOT NULL,
	`keyword` text NOT NULL,
	`whitelistRoleIds` text NOT NULL,
	`blacklistRoleIds` text NOT NULL,
	CONSTRAINT `auto_reply_role_limits_pk` PRIMARY KEY(`guildId`, `keyword`)
);

CREATE TABLE `farm_berries` (
	`userId` text NOT NULL,
	`berryId` text NOT NULL,
	`berries` integer DEFAULT 0 NOT NULL,
	`seeds` integer DEFAULT 0 NOT NULL,
	CONSTRAINT `farm_berries_pk` PRIMARY KEY(`userId`, `berryId`)
);
--> statement-breakpoint
CREATE TABLE `farm_plots` (
	`userId` text NOT NULL,
	`plotNum` integer NOT NULL,
	`berry` text,
	`plantedAt` integer,
	`wateredAt` integer,
	`wateredUntil` integer,
	`growthTime` integer,
	CONSTRAINT `farm_plots_pk` PRIMARY KEY(`userId`, `plotNum`)
);
--> statement-breakpoint
CREATE TABLE `farm_upgrades` (
	`userId` text NOT NULL,
	`upgradeId` text NOT NULL,
	`level` integer DEFAULT 0 NOT NULL,
	CONSTRAINT `farm_upgrades_pk` PRIMARY KEY(`userId`, `upgradeId`)
);

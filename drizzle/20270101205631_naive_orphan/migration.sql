ALTER TABLE `auto_reactions` ADD `cooldown` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `auto_reactions` ADD `chance` integer DEFAULT 100 NOT NULL;--> statement-breakpoint
ALTER TABLE `auto_reactions` ADD `latest` integer;--> statement-breakpoint
ALTER TABLE `auto_replies` ADD `cooldown` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `auto_replies` ADD `chance` integer DEFAULT 100 NOT NULL;--> statement-breakpoint
ALTER TABLE `auto_replies` ADD `latest` integer;
CREATE TABLE `custom_currencies` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	`owner_id` text,
	`code` text NOT NULL,
	`name` text NOT NULL,
	`decimals` integer DEFAULT 0 NOT NULL,
	CONSTRAINT "custom_currencies_decimals_check" CHECK("custom_currencies"."decimals" in (0, 2))
);
--> statement-breakpoint
CREATE INDEX `custom_currencies_deleted_at_code_idx` ON `custom_currencies` (`deleted_at`,`code`);
CREATE TABLE `expense_bill_items` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	`owner_id` text,
	`expense_id` text NOT NULL,
	`name` text DEFAULT '' NOT NULL,
	`amount` integer NOT NULL,
	`member_ids` text NOT NULL,
	`position` integer NOT NULL,
	FOREIGN KEY (`expense_id`) REFERENCES `transactions`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "expense_bill_items_amount_check" CHECK("expense_bill_items"."amount" >= 0)
);
--> statement-breakpoint
CREATE INDEX `expense_bill_items_expense_id_deleted_at_idx` ON `expense_bill_items` (`expense_id`,`deleted_at`);--> statement-breakpoint
ALTER TABLE `transactions` ADD `service_fee` integer;--> statement-breakpoint
ALTER TABLE `transactions` ADD `tax` integer;--> statement-breakpoint
ALTER TABLE `transactions` ADD `discount` integer;
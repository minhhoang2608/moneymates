DROP INDEX `expense_shares_member_id_deleted_at_idx`;--> statement-breakpoint
CREATE INDEX `expense_shares_member_id_deleted_at_idx` ON `expense_shares` (`member_id`,`deleted_at`,`amount`);--> statement-breakpoint
DROP INDEX `transactions_group_id_deleted_at_idx`;--> statement-breakpoint
CREATE INDEX `transactions_paid_by_member_id_deleted_at_idx` ON `transactions` (`paid_by_member_id`,`deleted_at`);--> statement-breakpoint
CREATE INDEX `transactions_group_id_deleted_at_idx` ON `transactions` (`group_id`,`deleted_at`,`created_at`);
CREATE TABLE `employee_audit` (
	`id` text PRIMARY KEY NOT NULL,
	`employee_id` text NOT NULL,
	`changed_by` text,
	`changed_by_name` text,
	`field` text NOT NULL,
	`old_value` text,
	`new_value` text,
	`changed_at` integer NOT NULL,
	FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`changed_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
ALTER TABLE `employees` ADD `personal_grade` text;--> statement-breakpoint
ALTER TABLE `monthly_tasks` ADD `evaluation_techniques` text;--> statement-breakpoint
ALTER TABLE `monthly_tasks` ADD `training_techniques` text;--> statement-breakpoint
ALTER TABLE `monthly_tasks` ADD `resource_person_id` text;--> statement-breakpoint
ALTER TABLE `monthly_tasks` ADD `marked_by` text REFERENCES users(id);
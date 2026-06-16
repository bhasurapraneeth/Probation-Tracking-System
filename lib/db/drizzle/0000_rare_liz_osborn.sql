CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`email` text NOT NULL,
	`password_hash` text NOT NULL,
	`role` text NOT NULL,
	`is_director` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_email_unique` ON `users` (`email`);--> statement-breakpoint
CREATE TABLE `employees` (
	`id` text PRIMARY KEY NOT NULL,
	`emp_number` text NOT NULL,
	`emp_name` text NOT NULL,
	`position` text NOT NULL,
	`department` text NOT NULL,
	`supervisor_id` text,
	`probation_start_date` text NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`supervisor_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `employees_emp_number_unique` ON `employees` (`emp_number`);--> statement-breakpoint
CREATE TABLE `monthly_tasks` (
	`id` text PRIMARY KEY NOT NULL,
	`employee_id` text NOT NULL,
	`month_number` integer NOT NULL,
	`task_name` text NOT NULL,
	`description` text,
	`due_date` text NOT NULL,
	`marks` integer,
	`status` text DEFAULT 'pending' NOT NULL,
	`assignee_role` text DEFAULT 'supervisor' NOT NULL,
	`assignee_user_id` text,
	`is_scored` integer DEFAULT true NOT NULL,
	`completed` integer,
	`submitted_at` integer,
	`updated_by` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`assignee_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`updated_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "month_number_range" CHECK("monthly_tasks"."month_number" BETWEEN 1 AND 6),
	CONSTRAINT "marks_range" CHECK("monthly_tasks"."marks" IS NULL OR ("monthly_tasks"."marks" BETWEEN 0 AND 100))
);
--> statement-breakpoint
CREATE TABLE `email_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`employee_id` text,
	`task_id` text,
	`reminder_type` text NOT NULL,
	`sent_at` integer NOT NULL,
	`recipients` text,
	FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`task_id`) REFERENCES `monthly_tasks`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `settings` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`key` text NOT NULL,
	`value` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `settings_key_unique` ON `settings` (`key`);
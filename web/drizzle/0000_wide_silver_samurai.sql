CREATE TABLE `events` (
	`id` text PRIMARY KEY NOT NULL,
	`time` text NOT NULL,
	`kind` text NOT NULL,
	`message` text NOT NULL,
	`source` text NOT NULL,
	`delivery` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `readings` (
	`id` text PRIMARY KEY NOT NULL,
	`time` text NOT NULL,
	`temperature` real NOT NULL,
	`humidity` real NOT NULL,
	`box` text NOT NULL,
	`movement` text NOT NULL,
	`source` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `settings` (
	`id` integer PRIMARY KEY NOT NULL,
	`json` text NOT NULL
);

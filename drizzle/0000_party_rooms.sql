CREATE TABLE `party_rooms` (
  `code` text PRIMARY KEY NOT NULL,
  `version` integer NOT NULL,
  `created_at` integer NOT NULL,
  `updated_at` integer NOT NULL,
  `expires_at` integer NOT NULL,
  `created_by` text NOT NULL,
  `state` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `party_rooms_expires_idx` ON `party_rooms` (`expires_at`);
--> statement-breakpoint
CREATE INDEX `party_rooms_creator_idx` ON `party_rooms` (`created_by`, `created_at`);

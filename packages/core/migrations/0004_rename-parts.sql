-- The parts are now called Design, Implementation and Instructions.
UPDATE "sections" SET "part" = 'design' WHERE "part" = 'product';
--> statement-breakpoint
UPDATE "sections" SET "part" = 'instructions' WHERE "part" = 'handoff';

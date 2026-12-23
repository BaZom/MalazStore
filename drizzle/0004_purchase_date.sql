ALTER TABLE "purchases" ALTER COLUMN "supplier_id" DROP NOT NULL;--> statement-breakpoint
-- Hand-edited: existing purchases get the Cairo day they were entered, then the column becomes NOT NULL.
ALTER TABLE "purchases" ADD COLUMN "purchased_on" date;--> statement-breakpoint
UPDATE "purchases" SET "purchased_on" = ("created_at" AT TIME ZONE 'Africa/Cairo')::date;--> statement-breakpoint
ALTER TABLE "purchases" ALTER COLUMN "purchased_on" SET NOT NULL;

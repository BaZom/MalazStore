-- Owner adjustments (2026-12-23). Hand-edited after drizzle-kit (like 0004): back-fills, and the sale_lines
-- columns are renamed (drizzle-kit generated drop + add).

-- A. Shop barcodes: one EAN-13 per product, "20" + the next number + check digit. Old barcodes are removed.
CREATE SEQUENCE "public"."shop_barcode_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1;--> statement-breakpoint
DELETE FROM "product_barcodes";--> statement-breakpoint
ALTER TABLE "product_barcodes" ADD CONSTRAINT "product_barcodes_product_unique" UNIQUE("product_id");--> statement-breakpoint
INSERT INTO "product_barcodes" ("barcode", "product_id", "created_by")
SELECT n.code || ((10 - (SELECT sum(substr(n.code, i, 1)::int * (CASE WHEN i % 2 = 0 THEN 3 ELSE 1 END)) FROM generate_series(1, 12) AS i) % 10) % 10)::text,
       n.id,
       n.created_by
FROM (
  SELECT p.id,
         '20' || lpad(nextval('shop_barcode_seq')::text, 10, '0') AS code,
         (SELECT u.id FROM "users" u WHERE u.role = 'owner' ORDER BY u.created_at LIMIT 1) AS created_by
  FROM (SELECT "id" FROM "products" ORDER BY "created_at", "id") AS p
) AS n;--> statement-breakpoint

-- B. Supplier credit: what was paid when buying (existing purchases: all of it), an optional due day, payments.
ALTER TABLE "purchases" ADD COLUMN "paid_now" integer;--> statement-breakpoint
UPDATE "purchases" SET "paid_now" = "total";--> statement-breakpoint
ALTER TABLE "purchases" ALTER COLUMN "paid_now" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "purchases" ADD COLUMN "due_on" date;--> statement-breakpoint
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_paid_now_check" CHECK ("purchases"."paid_now" >= 0 and "purchases"."paid_now" <= "purchases"."total");--> statement-breakpoint
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_due_on_check" CHECK ("purchases"."due_on" is null or "purchases"."paid_now" < "purchases"."total");--> statement-breakpoint
CREATE TABLE "supplier_payments" (
	"id" uuid PRIMARY KEY NOT NULL,
	"supplier_id" uuid NOT NULL,
	"amount" integer NOT NULL,
	"paid_on" date NOT NULL,
	"paid_from" "paid_from" NOT NULL,
	"note" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "supplier_payments_amount_check" CHECK ("supplier_payments"."amount" > 0)
);
--> statement-breakpoint
ALTER TABLE "supplier_payments" ADD CONSTRAINT "supplier_payments_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_payments" ADD CONSTRAINT "supplier_payments_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "supplier_payments_supplier_idx" ON "supplier_payments" USING btree ("supplier_id","paid_on");--> statement-breakpoint

-- C. A new selling price set on a purchase line: the price before (null = unchanged), so a cancel restores it.
ALTER TABLE "purchase_lines" ADD COLUMN "sell_price_before" integer;--> statement-breakpoint

-- D. No minimum price. price_history.min_price stays as old history. Sale lines now keep the selling price in
-- force at the sale time; existing lines get it from the price history (else the product's price).
ALTER TABLE "products" DROP CONSTRAINT "products_min_price_check";--> statement-breakpoint
ALTER TABLE "products" DROP COLUMN "min_price";--> statement-breakpoint
ALTER TABLE "sale_lines" RENAME COLUMN "min_price" TO "list_price";--> statement-breakpoint
ALTER TABLE "sale_lines" RENAME COLUMN "below_min_price" TO "below_list_price";--> statement-breakpoint
ALTER TABLE "sale_lines" RENAME CONSTRAINT "sale_lines_min_price_not_null" TO "sale_lines_list_price_not_null";--> statement-breakpoint
ALTER TABLE "sale_lines" RENAME CONSTRAINT "sale_lines_below_min_price_not_null" TO "sale_lines_below_list_price_not_null";--> statement-breakpoint
UPDATE "sale_lines" AS sl
SET "list_price" = coalesce(
  (SELECT ph."price" FROM "price_history" ph
   WHERE ph."product_id" = sl."product_id" AND ph."kind" = 'sell' AND ph."created_at" <= s."created_at"
   ORDER BY ph."created_at" DESC LIMIT 1),
  p."default_price")
FROM "sales" s, "products" p
WHERE s."id" = sl."sale_id" AND p."id" = sl."product_id";--> statement-breakpoint
UPDATE "sale_lines" SET "below_list_price" = "unit_price" < "list_price";

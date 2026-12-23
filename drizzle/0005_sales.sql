CREATE TABLE "daily_closes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"day" date NOT NULL,
	"opening_float" integer NOT NULL,
	"cash_sales" integer NOT NULL,
	"cash_refunds" integer NOT NULL,
	"cash_out" integer NOT NULL,
	"expected" integer NOT NULL,
	"counted" integer NOT NULL,
	"reason" text,
	"float_left" integer NOT NULL,
	"closed_by" uuid NOT NULL,
	"closed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "daily_closes_day_unique" UNIQUE("day"),
	CONSTRAINT "daily_closes_counted_check" CHECK ("daily_closes"."counted" >= 0),
	CONSTRAINT "daily_closes_float_left_check" CHECK ("daily_closes"."float_left" >= 0 and "daily_closes"."float_left" <= "daily_closes"."counted")
);
--> statement-breakpoint
CREATE TABLE "sale_lines" (
	"id" uuid PRIMARY KEY NOT NULL,
	"sale_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"qty" integer NOT NULL,
	"unit_price" integer NOT NULL,
	"unit_cost" integer NOT NULL,
	"min_price" integer NOT NULL,
	"on_hand_before" integer NOT NULL,
	"below_min_price" boolean DEFAULT false NOT NULL,
	"stock_went_negative" boolean DEFAULT false NOT NULL,
	CONSTRAINT "sale_lines_sale_product_unique" UNIQUE("sale_id","product_id"),
	CONSTRAINT "sale_lines_qty_check" CHECK ("sale_lines"."qty" > 0),
	CONSTRAINT "sale_lines_unit_price_check" CHECK ("sale_lines"."unit_price" >= 0)
);
--> statement-breakpoint
CREATE TABLE "sales" (
	"id" uuid PRIMARY KEY NOT NULL,
	"number" serial NOT NULL,
	"total" integer NOT NULL,
	"cash_received" integer NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sales_number_unique" UNIQUE("number"),
	CONSTRAINT "sales_total_check" CHECK ("sales"."total" >= 0),
	CONSTRAINT "sales_cash_received_check" CHECK ("sales"."cash_received" >= 0)
);
--> statement-breakpoint
ALTER TABLE "daily_closes" ADD CONSTRAINT "daily_closes_closed_by_users_id_fk" FOREIGN KEY ("closed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sale_lines" ADD CONSTRAINT "sale_lines_sale_id_sales_id_fk" FOREIGN KEY ("sale_id") REFERENCES "public"."sales"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sale_lines" ADD CONSTRAINT "sale_lines_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales" ADD CONSTRAINT "sales_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sale_lines_product_idx" ON "sale_lines" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX "sales_created_at_idx" ON "sales" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "sales_created_by_idx" ON "sales" USING btree ("created_by","created_at");
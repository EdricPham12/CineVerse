-- Additive migration: preserve accounts, snapshots, tickets and paid transactions.
ALTER TABLE orders DROP CONSTRAINT orders_status_check;
ALTER TABLE orders ADD CONSTRAINT orders_status_check CHECK(status IN ('PENDING','AWAITING_PAYMENT','CONFIRMED','CANCELLED','EXPIRED','PAYMENT_REVIEW','REFUNDED'));
ALTER TABLE concessions ADD COLUMN stock integer GENERATED ALWAYS AS ((body->>'stock')::integer) STORED CHECK(stock>=0);
ALTER TABLE concessions ADD COLUMN active boolean GENERATED ALWAYS AS (coalesce((body->>'active')::boolean,true)) STORED;
UPDATE concessions SET body=body||'{"active":true,"stock":null}'::jsonb WHERE NOT(body?'active');
UPDATE vouchers SET body=body||jsonb_build_object('active',true,'rules',CASE id
 WHEN 'CINE10' THEN '{"type":"PERCENT","value":10,"cap":30000}'::jsonb
 WHEN 'COMBO20' THEN '{"type":"FIXED","value":20000,"minSnack":75000}'::jsonb
 WHEN 'SAVE15' THEN '{"type":"FIXED","value":15000,"minOrder":200000}'::jsonb
 WHEN 'SNACK10' THEN '{"type":"FIXED","value":10000,"minSnack":50000}'::jsonb
 ELSE '{}'::jsonb END) WHERE NOT(body?'rules');
CREATE TABLE refunds (
 id text PRIMARY KEY,body jsonb NOT NULL,order_id text NOT NULL REFERENCES orders(id),user_id text NOT NULL REFERENCES users(id),
 amount integer NOT NULL CHECK(amount>0),status text NOT NULL CHECK(status IN ('CREATED','SUBMITTING','SUCCESS','FAILED','UNKNOWN','CANCELLED'))
);
CREATE INDEX refunds_order ON refunds(order_id,status);
CREATE UNIQUE INDEX payments_success_transaction_no ON payments((body->>'transactionNo')) WHERE status='SUCCESS' AND (body->>'transactionNo') IS NOT NULL;
CREATE TABLE mail_outbox (
 id text PRIMARY KEY,body jsonb NOT NULL,order_id text NOT NULL REFERENCES orders(id),
 status text NOT NULL CHECK(status IN ('PENDING','SENDING','SENT','FAILED'))
);
CREATE UNIQUE INDEX mail_outbox_request ON mail_outbox(order_id,(body->>'kind'),(body->>'requestKey'));
CREATE INDEX mail_outbox_pending ON mail_outbox(status);
ALTER TABLE ticket_checks ADD COLUMN staff_id text GENERATED ALWAYS AS (body->>'staffId') STORED REFERENCES users(id);
ALTER TABLE orders ADD COLUMN refunded_amount integer GENERATED ALWAYS AS (coalesce((body->>'refundedAmount')::integer,0)) STORED CHECK(refunded_amount BETWEEN 0 AND total);

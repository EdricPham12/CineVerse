CREATE TABLE IF NOT EXISTS schema_migrations (version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE users (
 id text PRIMARY KEY, body jsonb NOT NULL, email text NOT NULL UNIQUE,
 role text NOT NULL CHECK (role IN ('CUSTOMER','STAFF','ADMIN')),
 CHECK (email = lower(email)), CHECK (jsonb_typeof(body) = 'object')
);
CREATE TABLE movies (id text PRIMARY KEY, body jsonb NOT NULL);
CREATE TABLE cinemas (id text PRIMARY KEY, body jsonb NOT NULL);
CREATE TABLE rooms (id text PRIMARY KEY, body jsonb NOT NULL, cinema_id text NOT NULL REFERENCES cinemas(id));
CREATE TABLE seats (
 id text PRIMARY KEY, body jsonb NOT NULL, room_id text NOT NULL REFERENCES rooms(id),
 label text NOT NULL, type text NOT NULL CHECK (type IN ('STANDARD','VIP','COUPLE','AISLE')),
 UNIQUE(room_id,label)
);
CREATE TABLE showtimes (
 id text PRIMARY KEY, body jsonb NOT NULL, movie_id text NOT NULL REFERENCES movies(id),
 room_id text NOT NULL REFERENCES rooms(id), start_at timestamptz NOT NULL,
 base_price integer NOT NULL CHECK (base_price > 0)
);
CREATE INDEX showtimes_movie_date ON showtimes(movie_id,start_at);
CREATE INDEX showtimes_room_date ON showtimes(room_id,start_at);
CREATE TABLE vouchers (id text PRIMARY KEY, body jsonb NOT NULL);
CREATE TABLE concessions (id text PRIMARY KEY, body jsonb NOT NULL, price integer NOT NULL CHECK(price >= 0));
CREATE TABLE orders (
 id text PRIMARY KEY, body jsonb NOT NULL, user_id text NOT NULL REFERENCES users(id),
 movie_id text NOT NULL REFERENCES movies(id), showtime_id text NOT NULL REFERENCES showtimes(id),
 status text NOT NULL CHECK (status IN ('PENDING','AWAITING_PAYMENT','CONFIRMED','CANCELLED','EXPIRED','PAYMENT_REVIEW')),
 total integer NOT NULL CHECK (total >= 0), expires_at timestamptz NOT NULL
);
CREATE INDEX orders_user_status ON orders(user_id,status);
CREATE INDEX orders_expiry ON orders(expires_at) WHERE status IN ('PENDING','AWAITING_PAYMENT');
CREATE TABLE order_seats (
 order_id text NOT NULL REFERENCES orders(id), seat_id text NOT NULL REFERENCES seats(id),
 unit_price integer NOT NULL CHECK (unit_price >= 0), PRIMARY KEY(order_id,seat_id)
);
CREATE TABLE order_snacks (
 order_id text NOT NULL REFERENCES orders(id), concession_id text NOT NULL REFERENCES concessions(id),
 quantity integer NOT NULL CHECK(quantity > 0), unit_price integer NOT NULL CHECK(unit_price >= 0),
 PRIMARY KEY(order_id,concession_id)
);
CREATE TABLE seat_allocations (
 showtime_id text NOT NULL REFERENCES showtimes(id), seat_id text NOT NULL REFERENCES seats(id),
 order_id text NOT NULL REFERENCES orders(id), expires_at timestamptz,
 PRIMARY KEY(showtime_id,seat_id)
);
CREATE INDEX seat_allocations_expiry ON seat_allocations(expires_at);
CREATE TABLE payments (
 id text PRIMARY KEY, body jsonb NOT NULL, order_id text NOT NULL REFERENCES orders(id),
 amount integer NOT NULL CHECK(amount >= 0), status text NOT NULL CHECK(status IN ('PENDING','SUCCESS','FAILED','REVIEW_REQUIRED'))
);
CREATE INDEX payments_order ON payments(order_id);
CREATE TABLE tickets (
 code text PRIMARY KEY, order_id text NOT NULL REFERENCES orders(id), seat_id text NOT NULL REFERENCES seats(id),
 UNIQUE(order_id,seat_id)
);
CREATE TABLE ticket_checks (id text PRIMARY KEY REFERENCES tickets(code), body jsonb NOT NULL);
CREATE TABLE otps (
 id text PRIMARY KEY, body jsonb NOT NULL, user_id text NOT NULL REFERENCES users(id),
 purpose text NOT NULL CHECK(purpose IN ('verify','reset')), expires_at timestamptz NOT NULL,
 UNIQUE(user_id,purpose)
);
CREATE INDEX otps_expiry ON otps(expires_at);
CREATE TABLE sessions (id text PRIMARY KEY, body jsonb NOT NULL, user_id text NOT NULL REFERENCES users(id), expires_at timestamptz NOT NULL);
CREATE INDEX sessions_expiry ON sessions(expires_at);
CREATE TABLE notifications (
 id text PRIMARY KEY, body jsonb NOT NULL, user_id text NOT NULL REFERENCES users(id), movie_id text REFERENCES movies(id),
 UNIQUE(user_id,movie_id)
);
CREATE TABLE audit_logs (id text PRIMARY KEY, body jsonb NOT NULL, user_id text REFERENCES users(id), created_at timestamptz NOT NULL);
CREATE INDEX audit_logs_date ON audit_logs(created_at);
CREATE TABLE idempotency (id text PRIMARY KEY, body jsonb NOT NULL, user_id text NOT NULL REFERENCES users(id), order_id text NOT NULL REFERENCES orders(id));

-- Generated attributes keep legacy record bodies lossless while exposing typed relational fields.
ALTER TABLE users
 ADD COLUMN name text GENERATED ALWAYS AS (body->>'name') STORED,
 ADD COLUMN phone text GENERATED ALWAYS AS (body->>'phone') STORED,
 ADD COLUMN password_hash text GENERATED ALWAYS AS (body->>'hash') STORED,
 ADD COLUMN password_salt text GENERATED ALWAYS AS (body->>'salt') STORED,
 ADD COLUMN verified boolean GENERATED ALWAYS AS (coalesce((body->>'verified')::boolean,false)) STORED,
 ADD COLUMN avatar text GENERATED ALWAYS AS (body->>'avatar') STORED,
 ADD COLUMN birthday text GENERATED ALWAYS AS (body->>'birthday') STORED,
 ADD COLUMN address text GENERATED ALWAYS AS (body->>'address') STORED;
ALTER TABLE movies
 ADD COLUMN title text GENERATED ALWAYS AS (body->>'title') STORED,
 ADD COLUMN genre text GENERATED ALWAYS AS (body->>'genre') STORED,
 ADD COLUMN duration integer GENERATED ALWAYS AS ((body->>'duration')::integer) STORED CHECK(duration>0),
 ADD COLUMN age_rating text GENERATED ALWAYS AS (body->>'rating') STORED,
 ADD COLUMN description text GENERATED ALWAYS AS (body->>'description') STORED,
 ADD COLUMN director text GENERATED ALWAYS AS (body->>'director') STORED,
 ADD COLUMN cast_members jsonb GENERATED ALWAYS AS (coalesce(body->'cast','[]'::jsonb)) STORED,
 ADD COLUMN country text GENERATED ALWAYS AS (body->>'country') STORED,
 ADD COLUMN release_date text GENERATED ALWAYS AS (body->>'releaseDate') STORED,
 ADD COLUMN poster text GENERATED ALWAYS AS (body->>'poster') STORED,
 ADD COLUMN backdrop text GENERATED ALWAYS AS (body->>'backdrop') STORED,
 ADD COLUMN trailer text GENERATED ALWAYS AS (body->>'trailer') STORED,
 ADD COLUMN published boolean GENERATED ALWAYS AS (coalesce((body->>'published')::boolean,false)) STORED,
 ADD COLUMN coming_soon boolean GENERATED ALWAYS AS (coalesce((body->>'comingSoon')::boolean,false)) STORED;
ALTER TABLE cinemas ADD COLUMN name text GENERATED ALWAYS AS (body->>'name') STORED;
ALTER TABLE rooms ADD COLUMN name text GENERATED ALWAYS AS (body->>'name') STORED;
ALTER TABLE seats
 ADD COLUMN row_position integer GENERATED ALWAYS AS ((body->>'row')::integer) STORED CHECK(row_position>=0),
 ADD COLUMN column_position integer GENERATED ALWAYS AS ((body->>'column')::integer) STORED CHECK(column_position>=0),
 ADD COLUMN maintenance boolean GENERATED ALWAYS AS (coalesce((body->>'maintenance')::boolean,false)) STORED;
ALTER TABLE orders
 ADD COLUMN seat_total integer GENERATED ALWAYS AS ((body->>'seatTotal')::integer) STORED CHECK(seat_total>=0),
 ADD COLUMN snack_total integer GENERATED ALWAYS AS ((body->>'snackTotal')::integer) STORED CHECK(snack_total>=0),
 ADD COLUMN discount integer GENERATED ALWAYS AS ((body->>'discount')::integer) STORED CHECK(discount>=0),
 ADD COLUMN voucher_code text GENERATED ALWAYS AS (nullif(body->>'voucher','')) STORED REFERENCES vouchers(id),
 ADD COLUMN customer_snapshot jsonb GENERATED ALWAYS AS (body->'customer') STORED;
ALTER TABLE concessions ADD COLUMN name text GENERATED ALWAYS AS (body->>'name') STORED;
ALTER TABLE vouchers
 ADD COLUMN label text GENERATED ALWAYS AS (body->>'label') STORED,
 ADD COLUMN rules jsonb GENERATED ALWAYS AS (body->'rules') STORED;
ALTER TABLE otps
 ADD COLUMN attempts integer GENERATED ALWAYS AS ((body->>'attempts')::integer) STORED CHECK(attempts BETWEEN 0 AND 5),
 ADD COLUMN code_hash text GENERATED ALWAYS AS (body->>'hash') STORED;
CREATE INDEX movies_published ON movies(published,coming_soon);

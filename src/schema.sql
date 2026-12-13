PRAGMA foreign_keys=ON;
PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS accounts(id INTEGER PRIMARY KEY,email TEXT NOT NULL UNIQUE,salt TEXT NOT NULL,hash TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,account INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,expires INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS session_expiry ON sessions(expires);

CREATE TABLE IF NOT EXISTS salons (
  id INTEGER PRIMARY KEY,
  owner INTEGER NOT NULL REFERENCES accounts(id),
  name TEXT NOT NULL,
  address TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS salons_owner ON salons(owner);
CREATE TABLE IF NOT EXISTS business_profiles (
  account INTEGER PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS openings(
 id INTEGER PRIMARY KEY, salon INTEGER NOT NULL REFERENCES salons(id),
 service TEXT NOT NULL, master TEXT NOT NULL, starts INTEGER NOT NULL, ends INTEGER NOT NULL, price INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS opening_staff ON openings(salon,master,starts);
CREATE TABLE IF NOT EXISTS visits(
 id INTEGER PRIMARY KEY, opening INTEGER NOT NULL REFERENCES openings(id), client INTEGER NOT NULL REFERENCES accounts(id),
 status TEXT NOT NULL CHECK(status IN ('pending','confirmed','declined','cancelled')), expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS visits_opening ON visits(opening,status);
CREATE TABLE IF NOT EXISTS resets(token TEXT PRIMARY KEY, account INTEGER NOT NULL REFERENCES accounts(id), expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS closed_openings(
 opening INTEGER PRIMARY KEY REFERENCES openings(id)
);

CREATE TABLE IF NOT EXISTS employees (
 id INTEGER PRIMARY KEY, salon INTEGER NOT NULL REFERENCES salons(id),
 staff_key TEXT NOT NULL, name TEXT NOT NULL, specialty TEXT NOT NULL DEFAULT '',
 UNIQUE(salon,staff_key)
);
CREATE TABLE IF NOT EXISTS services (
 id INTEGER PRIMARY KEY, employee INTEGER NOT NULL REFERENCES employees(id),
 title TEXT NOT NULL, price INTEGER NOT NULL, minutes INTEGER NOT NULL,
 archived INTEGER NOT NULL DEFAULT 0, UNIQUE(employee,title)
);
CREATE TABLE IF NOT EXISTS outcomes (
 visit INTEGER PRIMARY KEY REFERENCES visits(id),
 result TEXT NOT NULL CHECK(result IN ('completed','absent')), recorded INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS client_notes (
 salon INTEGER NOT NULL REFERENCES salons(id), client INTEGER NOT NULL REFERENCES accounts(id),
 note TEXT NOT NULL, PRIMARY KEY(salon,client)
);
INSERT OR IGNORE INTO employees(salon,staff_key,name)
 SELECT DISTINCT salon,master,master FROM openings;
INSERT OR IGNORE INTO services(employee,title,price,minutes)
 SELECT e.id,o.service,o.price,(o.ends-o.starts)/60000
 FROM openings o JOIN employees e ON e.salon=o.salon AND e.staff_key=o.master
 WHERE o.id IN (SELECT MAX(id) FROM openings GROUP BY salon,master,service);

CREATE TABLE IF NOT EXISTS favorites (
 account INTEGER NOT NULL REFERENCES accounts(id),
 salon INTEGER NOT NULL REFERENCES salons(id),
 PRIMARY KEY(account,salon)
);
CREATE TABLE IF NOT EXISTS reviews (
 visit INTEGER PRIMARY KEY REFERENCES visits(id),
 stars INTEGER NOT NULL CHECK(stars BETWEEN 1 AND 5),
 comment TEXT NOT NULL CHECK(length(comment)<=600),
 created INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS notices (
 id INTEGER PRIMARY KEY, recipient INTEGER NOT NULL REFERENCES accounts(id),
 visit INTEGER NOT NULL REFERENCES visits(id), event TEXT NOT NULL,
 seen INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS notices_inbox ON notices(recipient,id);
CREATE TRIGGER IF NOT EXISTS request_notice AFTER INSERT ON visits
BEGIN
 INSERT INTO notices(recipient,visit,event)
 SELECT s.owner,NEW.id,'requested' FROM salons s JOIN openings o ON o.salon=s.id WHERE o.id=NEW.opening;
END;
CREATE TRIGGER IF NOT EXISTS decision_notice AFTER UPDATE OF status ON visits
WHEN OLD.status<>NEW.status
BEGIN
 INSERT INTO notices(recipient,visit,event)
 SELECT CASE WHEN NEW.status='cancelled' THEN s.owner ELSE NEW.client END,NEW.id,NEW.status
 FROM salons s JOIN openings o ON o.salon=s.id WHERE o.id=NEW.opening;
END;
CREATE TRIGGER IF NOT EXISTS outcome_notice AFTER INSERT ON outcomes
BEGIN
 INSERT INTO notices(recipient,visit,event) SELECT client,id,NEW.result FROM visits WHERE id=NEW.visit;
END;
CREATE TRIGGER IF NOT EXISTS review_notice AFTER INSERT ON reviews
BEGIN
 INSERT INTO notices(recipient,visit,event)
 SELECT s.owner,v.id,'review' FROM visits v JOIN openings o ON o.id=v.opening
 JOIN salons s ON s.id=o.salon WHERE v.id=NEW.visit;
END;

CREATE TABLE IF NOT EXISTS transfers (
 proposal INTEGER PRIMARY KEY REFERENCES visits(id),
 original INTEGER NOT NULL REFERENCES visits(id)
);
CREATE INDEX IF NOT EXISTS transfers_original ON transfers(original);
CREATE TRIGGER IF NOT EXISTS transfer_confirm AFTER UPDATE OF status ON visits
WHEN NEW.status='confirmed' AND OLD.status='pending'
BEGIN
 UPDATE visits SET status='cancelled'
 WHERE id=(SELECT original FROM transfers WHERE proposal=NEW.id) AND status='confirmed';
END;
CREATE TRIGGER IF NOT EXISTS transfer_cancel AFTER UPDATE OF status ON visits
WHEN NEW.status='cancelled' AND OLD.status='confirmed'
BEGIN
 UPDATE visits SET status='cancelled'
 WHERE id IN (SELECT proposal FROM transfers WHERE original=NEW.id)
 AND status='pending' AND expires>unixepoch('subsec')*1000;
END;
CREATE TABLE IF NOT EXISTS waiting (
 account INTEGER NOT NULL REFERENCES accounts(id),
 opening INTEGER NOT NULL REFERENCES openings(id),
 PRIMARY KEY(account,opening)
);

CREATE TABLE IF NOT EXISTS showcases(
 salon INTEGER PRIMARY KEY REFERENCES salons(id), description TEXT NOT NULL,
 published INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS portfolio(
 id INTEGER PRIMARY KEY AUTOINCREMENT, employee INTEGER NOT NULL REFERENCES employees(id),
 caption TEXT NOT NULL, image BLOB NOT NULL
);
CREATE TABLE IF NOT EXISTS shifts(
 id INTEGER PRIMARY KEY, service INTEGER NOT NULL REFERENCES services(id),
 first_day TEXT NOT NULL, last_day TEXT NOT NULL, weekdays TEXT NOT NULL,
 start_time TEXT NOT NULL, finish_time TEXT NOT NULL, pause INTEGER NOT NULL,
 exceptions TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS shift_openings(
 opening INTEGER PRIMARY KEY REFERENCES openings(id), shift INTEGER NOT NULL REFERENCES shifts(id)
);

CREATE TABLE IF NOT EXISTS staff_access (
 employee INTEGER PRIMARY KEY REFERENCES employees(id),
 account INTEGER REFERENCES accounts(id),
 email TEXT NOT NULL,
 digest TEXT UNIQUE,
 expires INTEGER NOT NULL,
 issued INTEGER NOT NULL,
 CHECK ((account IS NULL) <> (digest IS NULL))
);
CREATE INDEX IF NOT EXISTS staff_by_account ON staff_access(account);

CREATE TABLE IF NOT EXISTS ledger (
 id INTEGER PRIMARY KEY, salon INTEGER NOT NULL REFERENCES salons(id),
 author INTEGER NOT NULL REFERENCES accounts(id), recorded INTEGER NOT NULL,
 request TEXT NOT NULL, day TEXT NOT NULL, kind TEXT NOT NULL,
 amount INTEGER NOT NULL CHECK(amount>0), visit INTEGER REFERENCES visits(id),
 employee INTEGER REFERENCES employees(id), note TEXT NOT NULL, source TEXT NOT NULL DEFAULT 'manual',
 reversal INTEGER UNIQUE REFERENCES ledger(id), UNIQUE(salon,request)
);
CREATE INDEX IF NOT EXISTS ledger_month ON ledger(salon,day);
CREATE INDEX IF NOT EXISTS ledger_visit ON ledger(visit);
CREATE TABLE IF NOT EXISTS period_events (
 id INTEGER PRIMARY KEY, salon INTEGER NOT NULL REFERENCES salons(id),
 author INTEGER NOT NULL REFERENCES accounts(id), recorded INTEGER NOT NULL,
 month TEXT NOT NULL, closed INTEGER NOT NULL, reason TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS period_history ON period_events(salon,month,id);
CREATE TABLE IF NOT EXISTS plan_events (
 external_id TEXT PRIMARY KEY, salon INTEGER NOT NULL REFERENCES salons(id),
 plan TEXT NOT NULL, amount INTEGER NOT NULL, valid_from TEXT NOT NULL, valid_until TEXT NOT NULL,
 terms TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS pay_rules (
 id INTEGER PRIMARY KEY, employee INTEGER NOT NULL REFERENCES employees(id),
 month TEXT NOT NULL, base INTEGER NOT NULL, percent INTEGER NOT NULL,
 author INTEGER NOT NULL REFERENCES accounts(id), recorded INTEGER NOT NULL, reason TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS monthly_rates ON pay_rules(employee,month,id);

CREATE TABLE IF NOT EXISTS visit_reminders(
 visit INTEGER NOT NULL REFERENCES visits(id), hours INTEGER NOT NULL CHECK(hours IN (2,24)),
 enabled INTEGER NOT NULL DEFAULT 1, next_try INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,
 sent INTEGER, PRIMARY KEY(visit,hours)
);
CREATE INDEX IF NOT EXISTS reminders_due ON visit_reminders(next_try) WHERE enabled=1 AND sent IS NULL;
CREATE TRIGGER IF NOT EXISTS transfer_reminders AFTER UPDATE OF status ON visits
WHEN NEW.status='confirmed' AND OLD.status='pending'
BEGIN
 INSERT OR IGNORE INTO visit_reminders(visit,hours,next_try)
 SELECT NEW.id,r.hours,o.starts-r.hours*3600000 FROM transfers t
 JOIN visit_reminders r ON r.visit=t.original JOIN openings o ON o.id=NEW.opening
 WHERE t.proposal=NEW.id AND r.enabled=1 AND o.starts-r.hours*3600000>unixepoch()*1000;
END;

CREATE TABLE IF NOT EXISTS admins(account INTEGER PRIMARY KEY REFERENCES accounts(id));
CREATE TABLE IF NOT EXISTS moderation(
 id INTEGER PRIMARY KEY, actor INTEGER NOT NULL REFERENCES accounts(id),
 kind TEXT NOT NULL CHECK(kind IN ('users','salons','reviews')), target INTEGER NOT NULL,
 restricted INTEGER NOT NULL CHECK(restricted IN (0,1)), reason TEXT NOT NULL, recorded INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS moderation_history ON moderation(kind,target,id);
CREATE VIEW IF NOT EXISTS restricted_items AS
 SELECT m.kind,m.target FROM moderation m WHERE m.restricted=1 AND NOT EXISTS
 (SELECT 1 FROM moderation newer WHERE newer.kind=m.kind AND newer.target=m.target AND newer.id>m.id);
CREATE VIEW IF NOT EXISTS visible_salons AS SELECT * FROM salons
 WHERE id NOT IN (SELECT target FROM restricted_items WHERE kind='salons')
 AND owner NOT IN (SELECT target FROM restricted_items WHERE kind='users');
CREATE VIEW IF NOT EXISTS visible_reviews AS SELECT * FROM reviews
 WHERE visit NOT IN (SELECT target FROM restricted_items WHERE kind='reviews');

CREATE TABLE IF NOT EXISTS profiles(
 account INTEGER PRIMARY KEY REFERENCES accounts(id), name TEXT NOT NULL DEFAULT '',
 phone TEXT NOT NULL DEFAULT '',city TEXT NOT NULL DEFAULT '',verified INTEGER
);
CREATE TABLE IF NOT EXISTS verification_codes(
 account INTEGER PRIMARY KEY REFERENCES accounts(id), digest TEXT NOT NULL,
 created INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS tickets(
 id INTEGER PRIMARY KEY, owner INTEGER NOT NULL REFERENCES accounts(id),
 category TEXT NOT NULL, subject TEXT NOT NULL, closed INTEGER NOT NULL DEFAULT 0, updated INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS ticket_owner ON tickets(owner,updated);
CREATE TABLE IF NOT EXISTS ticket_messages(
 id INTEGER PRIMARY KEY, ticket INTEGER NOT NULL REFERENCES tickets(id), author INTEGER NOT NULL REFERENCES accounts(id),
 message TEXT NOT NULL, recorded INTEGER NOT NULL, staff INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS ticket_thread ON ticket_messages(ticket,id);

CREATE TABLE IF NOT EXISTS discounts(
 id INTEGER PRIMARY KEY, salon INTEGER NOT NULL REFERENCES salons(id), code TEXT NOT NULL,
 threshold INTEGER NOT NULL, percent INTEGER NOT NULL CHECK(percent BETWEEN 1 AND 100),
 active INTEGER NOT NULL DEFAULT 1, created INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS live_codes ON discounts(salon,code) WHERE active=1;
CREATE TABLE IF NOT EXISTS visit_prices(
 visit INTEGER PRIMARY KEY REFERENCES visits(id), discount INTEGER REFERENCES discounts(id),
 price INTEGER NOT NULL CHECK(price>=0)
);
CREATE INDEX IF NOT EXISTS loyalty_visits ON visits(client,status);

CREATE TABLE IF NOT EXISTS push_identity(id INTEGER PRIMARY KEY CHECK(id=1), private_key TEXT NOT NULL, public_key TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS push_devices(
 session TEXT PRIMARY KEY REFERENCES sessions(token) ON DELETE CASCADE,
 endpoint TEXT NOT NULL UNIQUE, cursor INTEGER NOT NULL, retry INTEGER NOT NULL DEFAULT 0, failures INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS tariffs(
 id INTEGER PRIMARY KEY,title TEXT NOT NULL,amount INTEGER NOT NULL,days INTEGER NOT NULL,
 terms TEXT NOT NULL,author INTEGER NOT NULL REFERENCES accounts(id),active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS plan_requests(
 id INTEGER PRIMARY KEY,salon INTEGER NOT NULL REFERENCES salons(id),tariff INTEGER NOT NULL REFERENCES tariffs(id),
 created INTEGER NOT NULL,state TEXT NOT NULL DEFAULT 'pending',actor INTEGER REFERENCES accounts(id),
 decided INTEGER,external_id TEXT UNIQUE REFERENCES plan_events(external_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS one_pending_plan ON plan_requests(salon) WHERE state='pending';

CREATE TABLE IF NOT EXISTS checkout_links(
 request INTEGER PRIMARY KEY REFERENCES plan_requests(id),
 url TEXT NOT NULL UNIQUE, issuer INTEGER NOT NULL REFERENCES accounts(id),
 created INTEGER NOT NULL, revoked INTEGER
);

CREATE TABLE IF NOT EXISTS module_settings(
 module TEXT PRIMARY KEY, enabled INTEGER NOT NULL, actor INTEGER NOT NULL REFERENCES accounts(id), updated INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS contacts(
 account INTEGER PRIMARY KEY REFERENCES accounts(id) CHECK(account<0), salon INTEGER NOT NULL REFERENCES salons(id),
 name TEXT NOT NULL,phone TEXT NOT NULL, UNIQUE(salon,phone)
);
CREATE TABLE IF NOT EXISTS map_points(
 salon INTEGER PRIMARY KEY REFERENCES salons(id), lat REAL NOT NULL, lon REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS messages(
 id INTEGER PRIMARY KEY, visit INTEGER NOT NULL REFERENCES visits(id), author INTEGER NOT NULL REFERENCES accounts(id),
 body TEXT NOT NULL, created INTEGER NOT NULL, seen INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS chat_by_visit ON messages(visit,id);
CREATE INDEX IF NOT EXISTS chat_by_author ON messages(author,created);

CREATE TABLE IF NOT EXISTS permissions(
 employee INTEGER PRIMARY KEY REFERENCES employees(id),decision INTEGER NOT NULL,finish INTEGER NOT NULL,
 identity INTEGER NOT NULL,stock INTEGER NOT NULL,stats INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS absences(
 id INTEGER PRIMARY KEY, employee INTEGER NOT NULL REFERENCES employees(id),starts INTEGER NOT NULL,
 ends INTEGER NOT NULL,kind TEXT NOT NULL, CHECK(ends>starts)
);
CREATE INDEX IF NOT EXISTS absence_range ON absences(employee,starts,ends);
CREATE VIEW IF NOT EXISTS unavailable AS
 SELECT opening FROM closed_openings UNION
 SELECT o.id FROM absences a JOIN employees e ON e.id=a.employee JOIN openings o
 ON o.salon=e.salon AND o.master=e.staff_key AND o.starts<a.ends AND o.ends>a.starts;
CREATE TABLE IF NOT EXISTS materials(
 id INTEGER PRIMARY KEY,salon INTEGER NOT NULL REFERENCES salons(id),name TEXT NOT NULL,unit TEXT NOT NULL,
 minimum INTEGER NOT NULL, UNIQUE(salon,name)
);
CREATE TABLE IF NOT EXISTS recipes(
 service INTEGER NOT NULL REFERENCES services(id), material INTEGER NOT NULL REFERENCES materials(id),
 quantity INTEGER NOT NULL, PRIMARY KEY(service,material)
);
CREATE TABLE IF NOT EXISTS movements(
 id INTEGER PRIMARY KEY, material INTEGER NOT NULL REFERENCES materials(id),delta INTEGER NOT NULL,
 visit INTEGER REFERENCES visits(id),actor INTEGER REFERENCES accounts(id),reason TEXT NOT NULL,
 recorded INTEGER NOT NULL,UNIQUE(material,visit)
);
CREATE INDEX IF NOT EXISTS material_history ON movements(material,id);
CREATE TRIGGER IF NOT EXISTS consume_material AFTER INSERT ON outcomes WHEN NEW.result='completed'
BEGIN
 INSERT INTO movements(material,delta,visit,reason,recorded)
 SELECT r.material,-r.quantity,NEW.visit,'visit',NEW.recorded FROM visits v JOIN openings o ON o.id=v.opening
 JOIN employees e ON e.staff_key=o.master AND e.salon=o.salon JOIN services s ON s.employee=e.id AND s.title=o.service
 JOIN recipes r ON r.service=s.id JOIN materials m ON m.id=r.material AND m.salon=o.salon
 WHERE v.id=NEW.visit AND r.quantity>0;
END;
CREATE TABLE IF NOT EXISTS relatives(
 id INTEGER PRIMARY KEY,owner INTEGER NOT NULL REFERENCES accounts(id),name TEXT NOT NULL,archived INTEGER DEFAULT 0
);
CREATE TABLE IF NOT EXISTS passengers(
 visit INTEGER PRIMARY KEY REFERENCES visits(id),relative INTEGER NOT NULL REFERENCES relatives(id)
);
CREATE TABLE IF NOT EXISTS referrals(
 invitee INTEGER PRIMARY KEY REFERENCES accounts(id),referrer INTEGER NOT NULL REFERENCES accounts(id),CHECK(invitee<>referrer)
);
CREATE TABLE IF NOT EXISTS referral_codes(
 owner INTEGER PRIMARY KEY REFERENCES accounts(id),code TEXT NOT NULL UNIQUE
);
CREATE TRIGGER IF NOT EXISTS reset_permissions AFTER DELETE ON staff_access
BEGIN
 DELETE FROM permissions WHERE employee=OLD.employee;
END;
CREATE TRIGGER IF NOT EXISTS skip_absence BEFORE INSERT ON openings WHEN EXISTS(
 SELECT 1 FROM absences a JOIN employees e ON e.id=a.employee WHERE e.salon=NEW.salon
 AND e.staff_key=NEW.master AND a.starts<NEW.ends AND a.ends>NEW.starts)
BEGIN
 SELECT RAISE(IGNORE);
END;

CREATE TABLE IF NOT EXISTS salon_brand(
 salon INTEGER PRIMARY KEY REFERENCES salons(id) ON DELETE CASCADE,
 slug TEXT NOT NULL UNIQUE, logo BLOB, cover BLOB
);
CREATE VIEW IF NOT EXISTS bookable_salons AS
 SELECT s.* FROM visible_salons s WHERE NOT EXISTS (
  SELECT 1 FROM salon_brand b WHERE b.salon=s.id
  AND NOT EXISTS (SELECT 1 FROM showcases c WHERE c.salon=b.salon AND c.published=1)
 );

CREATE TABLE IF NOT EXISTS channel_views(
 salon INTEGER NOT NULL REFERENCES salons(id) ON DELETE CASCADE,
 day_start INTEGER NOT NULL, source TEXT NOT NULL, views INTEGER NOT NULL,
 PRIMARY KEY(salon,day_start,source)
);

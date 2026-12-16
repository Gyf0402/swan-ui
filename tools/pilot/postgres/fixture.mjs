export const fixture = String.raw`
-- SQLite test data only. maker() is the account just registered through /api/register.
-- Times are integer milliseconds. Some counters deliberately exceed 2^53.
BEGIN IMMEDIATE;
-- Remove built-in catalogue examples from this freshly initialized throwaway fixture.
DELETE FROM ops.candidates;
DELETE FROM ops.channels;
DELETE FROM ops.spotlight;
DELETE FROM ops.preferences;
INSERT INTO main.accounts VALUES
  ('staff','staff','Staff',randomblob(16),randomblob(64),'{"saved":[],"recent":[]}'),
  ('chief','chief','Chief',randomblob(16),randomblob(64),'{"saved":[],"recent":[]}'),
  ('retiring','__closing__:retiring','Retiring',randomblob(16),randomblob(64),'{"saved":[],"recent":[]}');
INSERT INTO ops.people (id,role,disabled) VALUES ('chief','owner',0),('staff','editor',0),('retiring','user',1);
INSERT INTO ops.staff_access VALUES ('staff','["reviewer"]',1,'chief',1700000000123);
INSERT INTO ops.deletion_requests VALUES ('retiring','job',1700000000123,4102444800000,randomblob(32),'retiring','Retiring','user',1,0);
INSERT INTO ops.deletion_secrets VALUES ('retiring',randomblob(64));
INSERT INTO ops.invitation_gate VALUES (1);
INSERT INTO ops.invitation_batches VALUES ('batch','unusable',1700000000123,4102444800000,5,1,NULL);
INSERT INTO ops.member_recovery VALUES (maker(),randomblob(32),1700000000123,4102444800000,'rev');
INSERT INTO ops.audit VALUES (40,'chief','Chief','review','work','',1700000000123);
INSERT INTO ops.preferences VALUES ('pilot','{ "labels": ["雪", "🦢", null], "long": 9007199254740993 }');
INSERT INTO ops.emails VALUES (maker(),'maker@example.invalid',1700000000123);
INSERT INTO ops.profiles VALUES (maker(),'aaaaaaaaaaaaaaaaaaaa','Maker','','','blue',NULL,1700000000123);
INSERT INTO ops.profile_growth(owner,updated) VALUES (maker(),1700000000123);
INSERT INTO ops.albums VALUES ('album',maker(),'标题','','["sw-11111111111111111111"]',1700000000123);
INSERT INTO ops.album_meta VALUES ('album',maker(),'public',1700000000123);
INSERT INTO ops.follows VALUES ('staff',maker(),1700000000123);
INSERT INTO ops.inbox VALUES (11,maker(),'account','标题','text','',1700000000123,NULL);
INSERT INTO ops.badges VALUES (maker(),'approved','','','',1700000000123,'staff');
INSERT INTO ops.cases VALUES ('case','copyright',maker(),'sw-11111111111111111111','case','','',1700000000123,'ok','ok',1700000000124,'staff');
INSERT INTO ops.case_events VALUES (1,'case','closed','staff','',1700000000124);
INSERT INTO ops.feedback VALUES ('thread',maker(),'bug','title','','',NULL,NULL,'open',1700000000123,1700000000123,NULL,1);
INSERT INTO ops.feedback_notes VALUES (2,'thread',0,'First message',1700000000123);

INSERT INTO ops.works VALUES
  ('sw-11111111111111111111',maker(),'aaaaaaaaaaaaaaaaaaaa','draft',3,1700000000124,'',
    '{"title":"未公开","category":"cards","format":"html","credit":"Maker"}','<p>draft</p>',NULL),
  ('sw-22222222222222222222',maker(),'aaaaaaaaaaaaaaaaaaaa','draft',1,1700000000123,'',
    '{"title":"另一个","category":"cards","format":"html","credit":"Maker"}','',NULL);
INSERT INTO ops.editions VALUES ('sw-11111111111111111111',1700000000123,
  '{"title":"已公开","category":"cards","format":"html","credit":"Maker"}','<p>public</p>',webp());
INSERT INTO ops.studio_history VALUES ('sw-11111111111111111111',1,1700000000122,'html','<p>first</p>');
INSERT INTO ops.studio_art VALUES ('sw-11111111111111111111','stale');
INSERT INTO ops.creator_activity VALUES ('sw-11111111111111111111','2023-11-14',3,NULL);
INSERT INTO ops.hidden VALUES ('sw-22222222222222222222');
INSERT INTO ops.reports VALUES ('ticket','sw-11111111111111111111','staff','broken','',1700000000124,NULL,1700000000123);
INSERT INTO ops.validations VALUES ('sw-11111111111111111111','staff',1700000000123,'signed');
INSERT INTO ops.channels VALUES ('channel','channel','https://example.invalid/','',0,0,NULL,'');
INSERT INTO ops.candidates VALUES ('candidate','channel','title','https://example.invalid/','https://example.invalid/','','cards',1700000000123,'new','',NULL);
INSERT INTO ops.spotlight VALUES ('sw-11111111111111111111','','staff',1700000000123);
INSERT INTO ops.features VALUES ('feature','title','summary','blue','["sw-11111111111111111111"]',1700000000123,1700000000200,0,1700000000123,1);
INSERT INTO ops.related_rules VALUES ('sw-11111111111111111111','[]','[]');
INSERT INTO ops.work_likes VALUES ('sw-11111111111111111111','staff',1700000000123);
INSERT INTO ops.work_comments (id,work,owner,body,created,updated) VALUES ('comment','sw-11111111111111111111','staff','note',1700000000123,1700000000123);
INSERT INTO ops.comment_reports (id,comment,reporter,reason,note,sent) VALUES ('report','comment',maker(),'other','',1700000000123);
INSERT INTO ops.social_rate VALUES ('staff','comment',1700000000123),('staff','comment',1700000000123);
INSERT INTO ops.social_notices VALUES (maker(),'staff','like',1700000000123);
INSERT INTO ops.public_collections (id,owner,title,kind,created,updated) VALUES ('collection',maker(),'title','work',1700000000123,1700000000123);
INSERT INTO ops.collection_items VALUES ('collection','sw-11111111111111111111','',1,1700000000123);
INSERT INTO ops.challenges (id,owner,title,starts,ends,created,updated) VALUES ('challenge','staff','title',1700000000123,1700000010000,1700000000123,1700000000123);
INSERT INTO ops.challenge_entries (id,challenge,work,owner,created) VALUES ('entry','challenge','sw-11111111111111111111',maker(),1700000000123);
INSERT INTO ops.project_boards VALUES
  ('Board',maker(),'board','','private',NULL,'blue','',1,1700000000123,1700000000123),
  ('board',maker(),'board','','private',NULL,'blue','',1,1700000000123,1700000000123);
INSERT INTO ops.project_board_sections VALUES ('section','Board','title','',1,1700000000123,1700000000123);
INSERT INTO ops.project_board_items VALUES ('Board','sw-11111111111111111111','section','',1,1700000000123,1700000000123);

INSERT INTO ops.orders VALUES ('order','staff',maker(),'sw-11111111111111111111','paid order','component',100,80,0,1700000000123,1700000000124,NULL,NULL,NULL,'paid',1700000000123,'');
INSERT INTO ops.market_orders_extra ("orderId","listPrice",updated) VALUES ('order',100,1700000000123);
INSERT INTO ops.market_coupons VALUES ('coupon','SAVE','fixed',10,'all',0,2,1,NULL,NULL,1,'',1700000000123,1700000000123);
INSERT INTO ops.market_redemptions VALUES (1,'SAVE','order','staff','used',10,1700000000124,1700000000123);
INSERT INTO ops.market_ledger ("eventKey",kind,owner,"orderId",amount,created) VALUES ('payment','paid',maker(),'order',100,1700000000124);
INSERT INTO ops.market_idempotency VALUES ('pay','staff','once','order',1700000000124);
INSERT INTO ops.settlements VALUES ('settlement',maker(),80,1700000000124,NULL,'pending','');
INSERT INTO ops.quality_cases (id,kind,subtype,severity,status,targets,title,summary,evidence,fingerprint,version,created,updated,last_seen)
  VALUES ('quality','metadata','title','low','open','[]','title','summary','{}','hash',1,1700000000123,1700000000123,1700000000123);
INSERT INTO ops.quality_notes VALUES (1,'quality','staff','Staff','note','note',1700000000123);
INSERT INTO ops.quality_runs VALUES ('scan','staff','Staff',1700000000123,1,1,0,0,'{}');
INSERT INTO ops.engagement VALUES ('2023-11-14','test','counter',9007199254740993);
INSERT INTO ops.pageviews VALUES ('2023-11-14','/','desktop',9,2);
COMMIT;
`

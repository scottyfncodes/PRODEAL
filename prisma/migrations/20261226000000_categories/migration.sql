-- The shop's fixed starting categories. More can be added from the dashboard.
INSERT INTO "Category" ("id", "slug", "name", "kind", "sort") VALUES
  ('cat_skiing', 'skiing', 'Skiing', 'ACTIVITY', 10),
  ('cat_snowboarding', 'snowboarding', 'Snowboarding', 'ACTIVITY', 20),
  ('cat_camping', 'camping', 'Camping', 'ACTIVITY', 30),
  ('cat_hiking', 'hiking', 'Hiking', 'ACTIVITY', 40),
  ('cat_fishing', 'fishing', 'Fishing', 'ACTIVITY', 50),
  ('cat_climbing', 'climbing', 'Climbing', 'ACTIVITY', 60),
  ('cat_cycling', 'cycling', 'Cycling', 'ACTIVITY', 70),
  ('cat_travel', 'travel', 'Travel', 'ACTIVITY', 80),
  ('cat_apparel', 'apparel', 'Apparel', 'TYPE', 10),
  ('cat_footwear', 'footwear', 'Footwear', 'TYPE', 20),
  ('cat_equipment', 'equipment', 'Equipment', 'TYPE', 30),
  ('cat_accessories', 'accessories', 'Accessories', 'TYPE', 40)
ON CONFLICT ("slug") DO NOTHING;

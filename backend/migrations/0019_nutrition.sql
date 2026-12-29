-- Preserve each legacy position as its own numbered meal. No inferred recipe, time zone or provenance.
CREATE TABLE meals_new (
 user_id TEXT NOT NULL REFERENCES users(id), id TEXT NOT NULL,
 title TEXT NOT NULL CHECK(length(trim(title))>0), date TEXT NOT NULL, time TEXT,
 meal TEXT CHECK(meal IN ('breakfast','lunch','dinner','snack')),
 grams REAL CHECK(grams>=0), kcal REAL CHECK(kcal>=0), protein REAL CHECK(protein>=0), fat REAL CHECK(fat>=0), carbs REAL CHECK(carbs>=0),
 source TEXT NOT NULL CHECK(source IN ('photo','text','manual')), notes TEXT NOT NULL DEFAULT '',
 created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER,
 meal_no INTEGER CHECK(meal_no>=1), timezone TEXT, details TEXT CHECK(details IS NULL OR json_valid(details)),
 PRIMARY KEY(user_id,id)
);
INSERT INTO meals_new(user_id,id,title,date,time,meal,grams,kcal,protein,fat,carbs,source,notes,created_at,updated_at,deleted_at,meal_no)
 SELECT user_id,id,title,date,time,meal,grams,kcal,protein,fat,carbs,source,notes,created_at,updated_at,deleted_at,
 ROW_NUMBER() OVER(PARTITION BY user_id,date ORDER BY time IS NULL,time,created_at,id) FROM meals;
DROP TABLE meals;
ALTER TABLE meals_new RENAME TO meals;
CREATE INDEX meals_date_idx ON meals(user_id,date);
CREATE INDEX meals_live_date_idx ON meals(user_id,date,deleted_at);
CREATE INDEX meals_group_idx ON meals(user_id,date,meal_no,deleted_at);
CREATE TABLE nutrition_meta(
 user_id TEXT NOT NULL REFERENCES users(id),kind TEXT NOT NULL CHECK(kind IN ('products','goal','days')),
 id TEXT NOT NULL,data TEXT NOT NULL CHECK(json_valid(data)),identity TEXT,updated_at INTEGER NOT NULL,deleted_at INTEGER,
 PRIMARY KEY(user_id,kind,id),CHECK((kind='products' AND identity IS NOT NULL) OR (kind!='products' AND identity IS NULL))
);
CREATE UNIQUE INDEX nutrition_product_unique ON nutrition_meta(user_id,identity) WHERE kind='products' AND deleted_at IS NULL;
CREATE INDEX nutrition_meta_list ON nutrition_meta(user_id,kind,deleted_at,id);

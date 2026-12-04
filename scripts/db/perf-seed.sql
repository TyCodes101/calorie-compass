-- Synthetic load for local query benchmarks: 2,000 users x 300 meals x 3 items (1.8M food items).
-- Run only against a throwaway local database, never production or a preview.
INSERT INTO "User"(id,name,email,demo,"createdAt","updatedAt")
SELECT 'u'||g,'User '||g,'u'||g||'@example.test',true,now(),now() FROM generate_series(1,2000) g;
INSERT INTO "Meal"(id,"userId","mealType",date,"rawText","totalCalories","createdAt","updatedAt")
SELECT 'm'||u||'_'||k,'u'||u,'LUNCH',date_trunc('day',now()) - ((k/3)||' days')::interval,'meal',500,
       now() - (k||' hours')::interval, now()
FROM generate_series(1,2000) u, generate_series(1,300) k;
INSERT INTO "FoodItem"(id,"mealId","foodName",quantity,unit,"mealType",date,"createdAt","updatedAt")
SELECT 'f'||u||'_'||k||'_'||i,'m'||u||'_'||k,'food',1,'serving','LUNCH',now(),now(),now()
FROM generate_series(1,2000) u, generate_series(1,300) k, generate_series(1,3) i;
ANALYZE;

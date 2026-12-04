-- Daily installs by the device's local calendar date.
WITH installs AS (
  SELECT DISTINCT ON ("installId") "installId", COALESCE(("props"->>'localDay')::date, "occurredAt"::date) AS local_day
  FROM "AppEvent" WHERE name = 'app_first_open' ORDER BY "installId", "occurredAt"
)
SELECT local_day, count(*) AS installs FROM installs GROUP BY local_day ORDER BY local_day DESC;

-- Setup completion among installs that started setup at least once.
WITH setup AS (
  SELECT "installId", bool_or(name = 'onboarding_started') AS started, bool_or(name = 'onboarding_completed') AS completed
  FROM "AppEvent" WHERE name IN ('onboarding_started', 'onboarding_completed') GROUP BY "installId"
)
SELECT count(*) FILTER (WHERE started) AS started,
       count(*) FILTER (WHERE started AND completed) AS completed,
       round(100.0 * count(*) FILTER (WHERE started AND completed) / NULLIF(count(*) FILTER (WHERE started), 0), 1) AS completion_pct
FROM setup;

-- First meal within 24 hours of first open. Exclude installs still in that window.
WITH installs AS (
  SELECT "installId", min("occurredAt") AS first_open
  FROM "AppEvent" WHERE name = 'app_first_open' GROUP BY "installId"
), activation AS (
  SELECT i.*, EXISTS (
    SELECT 1 FROM "AppEvent" e
    WHERE e."installId" = i."installId" AND e.name = 'meal_saved' AND e."props"->>'isFirstMeal' = 'true'
      AND e."occurredAt" >= i.first_open AND e."occurredAt" < i.first_open + interval '24 hours'
  ) AS activated
  FROM installs i WHERE first_open < (now() AT TIME ZONE 'UTC') - interval '24 hours'
)
SELECT count(*) AS installs, count(*) FILTER (WHERE activated) AS activated,
       round(100.0 * count(*) FILTER (WHERE activated) / NULLIF(count(*), 0), 1) AS activation_pct
FROM activation;

-- D1, D7 and D30 by local install-day cohort. Only report fully elapsed cohort days.
WITH installs AS (
  SELECT DISTINCT ON ("installId") "installId", COALESCE(("props"->>'localDay')::date, "occurredAt"::date) AS install_day
  FROM "AppEvent" WHERE name = 'app_first_open' ORDER BY "installId", "occurredAt"
), activity AS (
  SELECT DISTINCT "installId", COALESCE(("props"->>'localDay')::date, "occurredAt"::date) AS active_day
  FROM "AppEvent" WHERE name IN ('app_open', 'meal_saved')
)
SELECT i.install_day, day_number, count(*) AS cohort_size, count(a."installId") AS retained,
       round(100.0 * count(a."installId") / count(*), 1) AS retention_pct
FROM installs i CROSS JOIN (VALUES (1), (7), (30)) AS offsets(day_number)
LEFT JOIN activity a ON a."installId" = i."installId" AND a.active_day = i.install_day + day_number
WHERE i.install_day + day_number < (now() AT TIME ZONE 'Etc/GMT+12')::date
GROUP BY i.install_day, day_number ORDER BY i.install_day DESC, day_number;

-- Median meals per active install in each Monday-based local week, including installs with zero saves.
WITH weekly AS (
  SELECT "installId", date_trunc('week', COALESCE(("props"->>'localDay')::date, "occurredAt"::date)::timestamp)::date AS week,
         count(*) FILTER (WHERE name = 'meal_saved') AS meals
  FROM "AppEvent" WHERE name IN ('app_open', 'meal_saved') GROUP BY 1, 2
)
SELECT week, count(*) AS active_installs, percentile_cont(0.5) WITHIN GROUP (ORDER BY meals) AS median_meals
FROM weekly GROUP BY week ORDER BY week DESC;

-- Share of recorded AI consent answers that granted consent.
SELECT count(*) AS answers, count(*) FILTER (WHERE "props"->>'granted' = 'true') AS granted,
       round(100.0 * count(*) FILTER (WHERE "props"->>'granted' = 'true') / NULLIF(count(*), 0), 1) AS grant_pct
FROM "AppEvent" WHERE name = 'ai_consent_answered' AND "props" ? 'granted';

-- Share of save attempts that failed in each category, including retries as separate attempts.
WITH attempts AS (SELECT count(*) AS total FROM "AppEvent" WHERE name IN ('meal_saved', 'meal_save_failed'))
SELECT "props"->>'category' AS category, count(*) AS failures,
       round(100.0 * count(*) / NULLIF((SELECT total FROM attempts), 0), 1) AS attempt_pct
FROM "AppEvent" WHERE name = 'meal_save_failed' GROUP BY 1 ORDER BY failures DESC;

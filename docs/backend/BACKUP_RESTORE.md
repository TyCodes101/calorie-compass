# Database backup and restore

MacroMesh's data lives in one Neon Postgres database (attached through the Vercel integration). Preview deployments use the same database as production, so a bad preview can damage real data: recovery matters before launch, not after.

## What protects the data today

Neon keeps a **history window** that allows instant point-in-time restore of a branch to any moment inside it. Per Neon's docs (checked 2026-12-04):

| Plan | Default window | Maximum |
| --- | --- | --- |
| Free | 6 hours | 6 hours (1 GB of history) |
| Launch | 1 day | 7 days |
| Scale | 1 day | 30 days |

**Action before launch (needs Tyler, two minutes):** in the Neon console open the project, Settings → Postgres, and confirm the history window. On Free, a mistake noticed the next morning is already outside the window. On Launch, raise it from the 1-day default to 7 days. Source: <https://neon.com/docs/introduction/history-window>.

The history window does not survive deleting the Neon project, and it lives with the same provider. For an off-platform copy, take a logical backup.

## Logical backup with proof that it restores

`scripts/db/backup-and-verify.sh` runs `pg_dump` (custom format) against the source, restores the dump into an empty scratch database, and compares the exact row count of every table. It exits non-zero on any failure or mismatch.

```bash
SOURCE_DATABASE_URL='<unpooled connection string>' \
VERIFY_DATABASE_URL='postgresql://postgres@localhost:5432/restore_check' \
BACKUP_DIR=./backups \
scripts/db/backup-and-verify.sh
```

- Use the **unpooled** string (Neon console → Connect → untick "Connection pooling"). The script refuses `-pooler` hosts, as Neon recommends.
- The verify database is wiped first. Use a local Postgres or a throwaway Neon branch, never production. The script refuses identical source and target URLs.
- Client tools should be at least the server's Postgres major version.
- Dumps contain user data. `backups/` is git-ignored and the script writes it with owner-only permissions. Don't upload dumps anywhere shared.

Measured on a local copy seeded to launch-plus scale (2,000 users, 600,000 meals, 1.8 million food items): 13 MB dump, dump + restore + verification in 10 seconds, all 16 tables matched.

## Restoring for real

1. **Accidental delete or bad write inside the history window:** use Neon's instant restore on the production branch (console → Branches → Restore), choosing a time just before the mistake. Neon keeps a backup branch of the pre-restore state, so the restore itself can be undone. Fastest path; no dump needed.
2. **Outside the window, or the project is gone:** create a new Neon project with a database of the same name, then `pg_restore --no-owner --no-privileges -d '<new unpooled url>' backups/macromesh-<stamp>.dump`, point `DATABASE_URL` / `DATABASE_URL_UNPOOLED` in Vercel at it, and redeploy. Prisma's `_prisma_migrations` table is in the dump, so `prisma migrate deploy` sees the schema as current.

## Suggested cadence

Run the script before every production migration and weekly after launch. Automating it (nightly GitHub Action to private storage) needs a storage bucket and a read-only database role, both of which need Tyler's accounts, so it is deferred.

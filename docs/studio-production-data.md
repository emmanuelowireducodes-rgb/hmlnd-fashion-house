# HMLND Studio production data protection

## Data location and contents

The Studio API stores its SQLite database at `$STUDIO_DATA_DIR/studio.sqlite` and uploaded media at `$STUDIO_DATA_DIR/media/<media-id>`. These two locations must be retained together. The local working copy is `.data/studio.sqlite` plus `.data/media/`; it is source data and must never be overwritten by a production migration.

The read-only audit command is `node scripts/studio-data-audit.mjs [data-directory]`. It reports the migration versions, row counts by table, database integrity, foreign-key violations, and media file/byte counts. It intentionally does not emit account records, email addresses, credentials, tokens, PIN data, or media names.

## Backup procedure

1. Choose a new, empty backup directory on encrypted storage with access limited to the owner and the migration operator. Do not use the existing source directory as the destination.
2. Stop Studio API writes (for production, enter a maintenance window and stop the Render service). This makes a file-level SQLite copy consistent and includes any journal/WAL state settled by the shutdown.
3. Copy the complete `studio.sqlite` file and the complete `media/` directory from the same `$STUDIO_DATA_DIR` into that new backup directory. Retain file permissions and timestamps. Do not copy only selected media files.
4. Run `node scripts/studio-data-audit.mjs <backup-directory>` against the copied database and confirm `integrity` is `ok`, foreign-key violations are zero, migrations and counts match the source audit, and media count/bytes match.
5. Record the timestamp, source instance, migration versions, table counts, media count/bytes, and encrypted backup location. Never include secret environment values or account records in the record.
6. Restart the source service and verify `/healthz` and the Studio login before closing the maintenance window.

For a live backup without stopping writes, use SQLite's online backup API/tooling; do not copy a database file while it is being written. The Studio application currently uses Node's built-in synchronous SQLite API and has no application-managed online backup workflow.

## Restore procedure

1. Stop the target Studio API and verify its `STUDIO_DATA_DIR` points to the intended Render disk mount.
2. Preserve the target's current contents as a separate, timestamped rollback copy before restoring anything. Never overwrite the only copy of either the source or target data.
3. Restore the paired `studio.sqlite` and `media/` from the selected backup into a new staging directory on the persistent disk. Ensure the Render service user can read/write both.
4. Run the read-only audit on the staged directory. Confirm integrity, foreign keys, migrations, counts, and media totals against the backup record.
5. Point `STUDIO_DATA_DIR` to the staged directory, start the API, and verify `/healthz`, owner login, dashboard data, published storefront content, and referenced media. Do not run bootstrap-owner credentials against a database that already contains an owner.
6. Keep the previous target copy and selected backup until the owner confirms the Studio and storefront. Any rollback is a deliberate switch back to that untouched directory, never an in-place destructive restore.

## Production migration procedure

1. Before creating or changing production resources, run and retain an audit of the existing local data and make a verified encrypted backup using the procedure above.
2. Create a Render Web Service and persistent disk. Mount the disk at `/var/data`; set `STUDIO_DATA_DIR=/var/data`. Set the service health check path to `/healthz`.
3. Stop local Studio writes for the final copy. Create a new staging directory on the mounted Render disk, then transfer the database and entire media directory from the local machine with Render's SFTP-backed SCP (`scp -s`). After configuring a protected SSH key and verifying Render's host fingerprint, use the service endpoint shown in Render's Connect > SSH panel, for example:

   ```sh
   scp -s .data/studio.sqlite <service>@ssh.<region>.render.com:/var/data/staging/studio.sqlite
   scp -r -s .data/media <service>@ssh.<region>.render.com:/var/data/staging/media
   ```

   Substitute the actual service ID and region supplied by Render. Preserve the local originals and backup unchanged. Persistent disks are available only at runtime, so do not try to stage this data during the build.
4. Run the audit on the Render staging copy. Compare the migration version list, every table count, foreign-key result, integrity result, and media totals with the source record.
5. Configure Render secrets and start the API against the staged copy. Smoke-test authentication, sessions, trusted-device PIN flows, role-protected dashboard endpoints, published `/api/site/*` reads, and media references before changing the Netlify proxy target.
6. Prepare the Netlify external `/api/*` rewrite and matching signed-proxy secret, then schedule the cutover with a short write freeze. Verify both admin and public storefront API paths through the Netlify origin.
7. Retain the original local data and verified backup until production acceptance. If cutover fails, point traffic back to the prior service/configuration; do not copy production state over the local original.

Render persistent disks are single-instance storage. If the service is later scaled or moved, take and verify a new backup before changing the disk or runtime.

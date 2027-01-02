#!/usr/bin/env node
'use strict';

/**
 * Photos received for a field visit whose report never arrived (docs/52-VISITES-TERRAIN.md): nobody can see them.
 *
 * Off by default: without the settings below it only counts. How long to keep them is DEC-004, not an engineering choice.
 * Deleting takes all of: --apply, RETENTION_PURGE_ENABLED=true, RETENTION_ORPHAN_PHOTO_DAYS and RETENTION_DECISION_REF
 * (the reference of the signed decision, copied into the audit log). Photos of a received report can never be deleted:
 * the database refuses it. Nothing schedules this script.
 *
 * Usage: node scripts/purge-orphan-photos.js [--apply]
 */

const ORPHAN = `NOT EXISTS (SELECT 1 FROM visite_rapports rapport WHERE rapport.cle = photo.cle)
  AND photo.created_at < NOW() - MAKE_INTERVAL(days => $1)`;

function readPolicy(env, apply) {
  const days = Number(env.RETENTION_ORPHAN_PHOTO_DAYS);
  const reference = (env.RETENTION_DECISION_REF ?? '').trim();
  const validDays = /^\d+$/.test(env.RETENTION_ORPHAN_PHOTO_DAYS ?? '') && days >= 1 && days <= 3650;
  if (!apply) return { apply: false, days: validDays ? days : 0, reference };
  if (env.RETENTION_PURGE_ENABLED !== 'true') throw new Error('Purge désactivée : RETENTION_PURGE_ENABLED doit valoir "true"');
  if (!validDays) throw new Error('RETENTION_ORPHAN_PHOTO_DAYS doit être un nombre de jours entre 1 et 3650');
  if (reference.length < 3) throw new Error('RETENTION_DECISION_REF doit citer la décision signée (DEC-004)');
  return { apply: true, days, reference };
}

/** One transaction per photo: if the file cannot be deleted, its row stays and the next run tries again. */
async function purgeOrphanPhotos(client, deleteObject, policy) {
  const found = (await client.query(
    `SELECT photo.id, photo.visite_id AS "visiteId" FROM visite_photos photo WHERE ${ORPHAN} ORDER BY photo.created_at, photo.id`, [policy.days])).rows;
  let deleted = 0;
  if (!policy.apply) return { found: found.length, deleted };
  for (const { id, visiteId } of found) {
    await client.query('BEGIN');
    try {
      // Same lock as an arriving report: it either arrives before (the photo is then kept) or after.
      await client.query('SELECT 1 FROM visites_terrain WHERE id = $1 FOR UPDATE', [visiteId]);
      const row = (await client.query(
        `DELETE FROM visite_photos photo WHERE photo.id = $2 AND ${ORPHAN} RETURNING storage_key AS key`, [policy.days, id])).rows[0];
      if (row) {
        await client.query(
          `INSERT INTO audit_logs (action, entity_type, entity_id, new_values) VALUES ('ORPHAN_PHOTO_PURGED', 'VISITE_TERRAIN', $1, $2)`,
          [visiteId, JSON.stringify({ photoId: id, jours: policy.days, decision: policy.reference })]);
        await deleteObject(row.key);
        deleted += 1;
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
  }
  return { found: found.length, deleted };
}

async function main() {
  const policy = readPolicy(process.env, process.argv.includes('--apply'));
  const { Client } = require('pg');
  const { S3Client, DeleteObjectCommand } = require('@aws-sdk/client-s3');
  const { shouldUseSsl } = require('./run-migrations.js');
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error('DATABASE_URL est obligatoire');
  const client = new Client({ connectionString, ssl: shouldUseSsl(connectionString, process.env.DATABASE_SSL) ? { rejectUnauthorized: true } : undefined });
  const storage = new S3Client({
    endpoint: process.env.STORAGE_ENDPOINT,
    region: process.env.STORAGE_REGION ?? 'us-east-1',
    forcePathStyle: true,
    credentials: { accessKeyId: process.env.STORAGE_ACCESS_KEY ?? '', secretAccessKey: process.env.STORAGE_SECRET_KEY ?? '' },
  });
  await client.connect();
  try {
    const result = await purgeOrphanPhotos(client, (key) =>
      storage.send(new DeleteObjectCommand({ Bucket: process.env.STORAGE_BUCKET ?? 'fodip-documents', Key: key })), policy);
    console.log(JSON.stringify({ mode: policy.apply ? 'SUPPRESSION' : 'SIMULATION', jours: policy.days, photosSansRapport: result.found, supprimees: result.deleted }));
  } finally {
    await client.end();
    storage.destroy();
  }
}

if (require.main === module) {
  main().catch((error) => { console.error(error.message); process.exit(1); });
}

module.exports = { purgeOrphanPhotos, readPolicy };

#!/usr/bin/env node
'use strict';

/**
 * Backs up, restores and checks the files of the object storage (documents, field photos), with the S3
 * client the API already uses. Reads the STORAGE_* and DATABASE_URL variables of the API.
 *
 *   node scripts/object-storage.js inventory              key, size and SHA-256 of every object (JSON lines)
 *   node scripts/object-storage.js backup <directory>     copies every object, with a manifest
 *   node scripts/object-storage.js restore <directory>    into an empty bucket only, then reads everything back
 *   node scripts/object-storage.js check                  database references against the bucket
 *   node scripts/object-storage.js drop-scratch           deletes a bucket whose name ends with -restore-test
 *
 * Output holds counts and storage keys (identifiers only), never a file name or content.
 */

const { createHash } = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const {
  CreateBucketCommand, DeleteBucketCommand, DeleteObjectCommand, GetObjectCommand, ListObjectsV2Command,
  PutObjectCommand, S3Client,
} = require('@aws-sdk/client-s3');

const sha256 = (data) => createHash('sha256').update(data).digest('hex');
const isMissingBucket = (error) => error?.$metadata?.httpStatusCode === 404;

async function listKeys(client, bucket) {
  const keys = [];
  let token;
  do {
    const page = await client.send(new ListObjectsV2Command({ Bucket: bucket, ContinuationToken: token }));
    keys.push(...(page.Contents ?? []).map((item) => item.Key));
    token = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (token);
  return keys.sort();
}

async function readObject(client, bucket, key) {
  const response = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  const body = Buffer.from(await response.Body.transformToByteArray());
  const metadata = Object.fromEntries(Object.entries(response.Metadata ?? {}).sort());
  return { body, entry: { key, size: body.length, sha256: sha256(body), contentType: response.ContentType, metadata } };
}

async function inventory(client, bucket) {
  const entries = [];
  for (const key of await listKeys(client, bucket)) entries.push((await readObject(client, bucket, key)).entry);
  return entries;
}

async function backup(client, bucket, directory) {
  await fs.mkdir(directory, { recursive: true });
  const entries = [];
  // A platform that never received a file has no bucket: that is an empty backup, not a failure.
  const keys = await listKeys(client, bucket).catch((error) => { if (isMissingBucket(error)) return []; throw error; });
  for (const key of keys) {
    const { body, entry } = await readObject(client, bucket, key);
    // Named after the key's hash: a key can never choose where its copy is written.
    await fs.writeFile(path.join(directory, sha256(key)), body);
    entries.push(entry);
  }
  // Last, so that an interrupted backup has no manifest and cannot be restored.
  const manifest = JSON.stringify(entries);
  await fs.writeFile(path.join(directory, 'manifest.json'), JSON.stringify({ sha256: sha256(manifest), manifest }));
  return entries;
}

async function readBackup(directory) {
  const { sha256: expected, manifest } = JSON.parse(await fs.readFile(path.join(directory, 'manifest.json'), 'utf8'));
  if (sha256(manifest) !== expected) throw new Error('The manifest of the backup is damaged.');
  const entries = JSON.parse(manifest);
  for (const entry of entries) {
    const body = await fs.readFile(path.join(directory, sha256(entry.key)));
    if (body.length !== entry.size || sha256(body) !== entry.sha256) throw new Error(`Damaged file in the backup: ${entry.key}`);
  }
  return entries;
}

async function restore(client, bucket, directory) {
  const entries = await readBackup(directory); // everything is verified before the first write
  await client.send(new CreateBucketCommand({ Bucket: bucket })).catch((error) => {
    if (error.name !== 'BucketAlreadyOwnedByYou') throw error;
  });
  if ((await listKeys(client, bucket)).length > 0) throw new Error(`Bucket ${bucket} is not empty: refusing to restore over it.`);
  for (const entry of entries) {
    await client.send(new PutObjectCommand({
      Bucket: bucket, Key: entry.key, Body: await fs.readFile(path.join(directory, sha256(entry.key))),
      ContentType: entry.contentType, Metadata: entry.metadata,
    }));
  }
  if (JSON.stringify(await inventory(client, bucket)) !== JSON.stringify(entries)) {
    throw new Error('The restored objects differ from the backup.');
  }
  return entries;
}

/** Every table with a storage key, so that a future one is covered without editing this file. */
async function readReferences(connectionString) {
  const { Client } = require('pg');
  const { shouldUseSsl } = require('./run-migrations.js');
  const db = new Client({
    connectionString,
    ssl: shouldUseSsl(connectionString, process.env.DATABASE_SSL) ? { rejectUnauthorized: true } : undefined,
  });
  await db.connect();
  try {
    const { rows: tables } = await db.query(
      `SELECT format('%I.%I', c.table_schema, c.table_name) AS name FROM information_schema.columns c
       JOIN information_schema.tables t USING (table_schema, table_name)
       WHERE c.column_name = 'storage_key' AND t.table_type = 'BASE TABLE' ORDER BY 1`);
    if (tables.length === 0) throw new Error('No table with a storage_key column: wrong database?');
    const references = [];
    for (const { name } of tables) {
      const { rows } = await db.query(`SELECT storage_key AS key, trim(checksum_sha256) AS sha256 FROM ${name}`);
      references.push(...rows.map((row) => ({ ...row, table: name })));
    }
    return references;
  } finally {
    await db.end();
  }
}

function compareReferences(references, entries) {
  const stored = new Map(entries.map((entry) => [entry.key, entry.sha256]));
  const referenced = new Set(references.map((reference) => reference.key));
  return {
    missing: references.filter(({ key }) => !stored.has(key)),
    altered: references.filter(({ key, sha256: expected }) => stored.has(key) && expected && stored.get(key) !== expected),
    orphans: entries.filter(({ key }) => !referenced.has(key)),
  };
}

async function main([command, directory]) {
  const bucket = process.env.STORAGE_BUCKET ?? 'fodip-documents';
  const client = new S3Client({
    endpoint: process.env.STORAGE_ENDPOINT,
    region: process.env.STORAGE_REGION ?? 'us-east-1',
    forcePathStyle: true,
    credentials: { accessKeyId: process.env.STORAGE_ACCESS_KEY, secretAccessKey: process.env.STORAGE_SECRET_KEY },
  });
  const describe = (entries) => `${entries.length} objet(s), ${entries.reduce((total, entry) => total + entry.size, 0)} octet(s)`;

  if (command === 'inventory') {
    for (const entry of await inventory(client, bucket)) console.log(JSON.stringify(entry));
  } else if (command === 'backup' && directory) {
    console.log(`Fichiers sauvegardés : ${describe(await backup(client, bucket, directory))}`);
  } else if (command === 'restore' && directory) {
    console.log(`Fichiers restaurés et relus : ${describe(await restore(client, bucket, directory))}`);
  } else if (command === 'check') {
    const references = await readReferences(process.env.DATABASE_URL);
    const { missing, altered, orphans } = compareReferences(references, await inventory(client, bucket));
    for (const { table, key } of missing) console.log(`MANQUANT ${table} ${key}`);
    for (const { table, key } of altered) console.log(`ALTÉRÉ ${table} ${key}`);
    for (const { key } of orphans) console.log(`ORPHELIN ${key}`);
    console.log(`Références : ${references.length}, manquants : ${missing.length}, altérés : ${altered.length}, orphelins : ${orphans.length}`);
    // An orphan loses nothing (upload interrupted before its row was written): reported, not fatal.
    if (missing.length || altered.length) process.exitCode = 1;
  } else if (command === 'drop-scratch') {
    if (!bucket.endsWith('-restore-test')) throw new Error(`Refusing to delete bucket ${bucket}: not a scratch bucket.`);
    try {
      for (const key of await listKeys(client, bucket)) await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
      await client.send(new DeleteBucketCommand({ Bucket: bucket }));
    } catch (error) {
      if (!isMissingBucket(error)) throw error;
    }
  } else {
    throw new Error('Usage: object-storage.js inventory | backup <directory> | restore <directory> | check | drop-scratch');
  }
}

if (require.main === module) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = { compareReferences };

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import multer from 'multer';
import sharp from 'sharp';
import { config } from './config.ts';
import { HttpError } from './util.ts';

export const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024, files: 1 } });

/** Stores a product photo as a small WebP, judging the type by its content rather than its name. */
export async function saveImage(file: Express.Multer.File): Promise<string> {
  const b = file.buffer;
  const known = b.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) || b.subarray(0, 4).toString('hex') === '89504e47'
    || (b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP');
  const bad = () => new HttpError(400, 'Choose a JPG, PNG or WEBP picture.');
  if (!known) throw bad();
  // Re-encoding also drops camera metadata such as the location.
  const small = await sharp(b, { limitInputPixels: 50_000_000 }).rotate()
    .resize(1200, 1200, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 76 }).toBuffer().catch(() => { throw bad(); });
  fs.mkdirSync(config.uploadDir, { recursive: true });
  const name = crypto.randomUUID() + '.webp';
  fs.writeFileSync(path.join(config.uploadDir, name), small);
  return name;
}
export const removeImage = (name: string) => { if (name) fs.rmSync(path.join(config.uploadDir, path.basename(name)), { force: true }); };

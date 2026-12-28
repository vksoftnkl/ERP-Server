import type { FileHandle } from 'node:fs/promises';

const EOCD_SIZE = 22;
const MAX_COMMENT = 0xffff;
const ZIP64_LOCATOR_SIZE = 20;
const ZIP64_EOCD_SIZE = 56;
const EOCD = 0x06054b50;
const ZIP64_LOCATOR = 0x07064b50;
const ZIP64_EOCD = 0x06064b50;

/**
 * Is this a whole zip? A zip ends with its "end of central directory" record,
 * which says where the directory before it starts and how long it is. A copy
 * that is not finished has no such record at its end, also when the copying
 * program gave the file its full size at the start (the tail is still zeros).
 * Reads the last 64 KB at most. It does not check the files inside.
 */
export async function isCompleteZip(file: FileHandle, size: number): Promise<boolean> {
  const tailSize = Math.min(size, EOCD_SIZE + MAX_COMMENT);
  const tail = await readAt(file, size - tailSize, tailSize);
  if (!tail) {
    return false;
  }
  for (let at = tail.length - EOCD_SIZE; at >= 0; at -= 1) {
    if (
      tail.readUInt32LE(at) === EOCD &&
      at + EOCD_SIZE + tail.readUInt16LE(at + 20) === tail.length
    ) {
      const end = size - tailSize + at;
      const directorySize = tail.readUInt32LE(at + 12);
      const directoryStart = tail.readUInt32LE(at + 16);
      return directorySize === 0xffffffff || directoryStart === 0xffffffff
        ? endsAsZip64(file, end)
        : directoryStart + directorySize === end;
    }
  }
  return false;
}

/** A zip over 4 GB: a locator right before the record points to the 64-bit one. */
async function endsAsZip64(file: FileHandle, end: number): Promise<boolean> {
  const locator = await readAt(file, end - ZIP64_LOCATOR_SIZE, ZIP64_LOCATOR_SIZE);
  if (locator?.readUInt32LE(0) !== ZIP64_LOCATOR) {
    return false;
  }
  const at = Number(locator.readBigUInt64LE(8));
  if (at > end - ZIP64_LOCATOR_SIZE - ZIP64_EOCD_SIZE) {
    return false;
  }
  const record = await readAt(file, at, ZIP64_EOCD_SIZE);
  return (
    record?.readUInt32LE(0) === ZIP64_EOCD &&
    Number(record.readBigUInt64LE(40) + record.readBigUInt64LE(48)) === at
  );
}

async function readAt(file: FileHandle, position: number, length: number): Promise<Buffer | null> {
  if (position < 0 || length === 0) {
    return null;
  }
  const buffer = Buffer.alloc(length);
  let filled = 0;
  while (filled < length) {
    const { bytesRead } = await file.read(buffer, filled, length - filled, position + filled);
    if (bytesRead === 0) {
      return null;
    }
    filled += bytesRead;
  }
  return buffer;
}

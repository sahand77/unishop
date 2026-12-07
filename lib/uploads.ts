import { randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as NodeReadableStream } from "node:stream/web";
import { publishIndexedMedia } from "./media-index";
import type { ProductMedia } from "./product-media";

export const dataDir = () => process.env.UNISHOP_DATA_DIR
  ? resolve(/* turbopackIgnore: true */ process.env.UNISHOP_DATA_DIR)
  : join(process.cwd(),"data");

export const uploadsDir = () => join(dataDir(),"uploads");
export const unsupportedFormat = new Error("Unsupported media format");

function detectFormat(bytes: Buffer) {
  if (bytes.subarray(0,3).equals(Buffer.from([255,216,255]))) return "jpg";
  if (bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) return "png";
  if (bytes.toString("ascii",0,4) === "RIFF" && bytes.toString("ascii",8,12) === "WEBP") return "webp";
  if (bytes.toString("ascii",4,8) === "ftyp" && /^(isom|iso[2-9]|mp4[12]|avc1|dash|M4V )$/.test(bytes.toString("ascii",8,12))) return "mp4";
  if (bytes.subarray(0,4).equals(Buffer.from([0x1a,0x45,0xdf,0xa3])) && bytes.subarray(4,64).includes(Buffer.from("webm"))) return "webm";
}

type ImportedMedia = { id: string; kind: ProductMedia["kind"]; maxBytes: number };

export async function storeUpload(body: ReadableStream<Uint8Array>, signal: AbortSignal, imported?: ImportedMedia): Promise<ProductMedia | null> {
  const header = Buffer.alloc(64);
  let headerLength = 0;
  let bytes = 0;
  const inspect = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      bytes += chunk.length;
      if (imported && bytes > imported.maxBytes) return callback(new Error("Imported media exceeds its size limit"));
      if (headerLength < header.length) {
        headerLength += chunk.copy(header,headerLength,0,header.length - headerLength);
        if (headerLength === header.length && !detectFormat(header)) return callback(unsupportedFormat);
      }
      callback(null,chunk);
    },
  });

  const id = randomUUID();
  const directory = uploadsDir();
  const temporary = join(directory,`${id}.tmp`);
  await mkdir(directory,{ recursive:true });
  try {
    await pipeline(Readable.fromWeb(body as NodeReadableStream<Uint8Array>),inspect,
      createWriteStream(temporary,{ flags:"wx" }),{ signal });
    if (headerLength < 12) return null;
    const format = detectFormat(header.subarray(0,headerLength));
    if (!format) throw unsupportedFormat;
    const kind = format === "mp4" || format === "webm" ? "video" : "image";
    if (imported && kind !== imported.kind) throw unsupportedFormat;

    const name = `${imported?.id ?? id}.${format}`;
    publishIndexedMedia(directory, temporary, name, kind, Boolean(imported));
    return { url:`/uploads/${name}`,kind };
  } finally {
    await rm(temporary,{ force:true });
  }
}

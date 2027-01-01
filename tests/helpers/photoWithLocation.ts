// Adds to a plain JPEG what a phone would: a location, and a note that the
// picture was taken sideways.

const MARKER = "Exif\0\0";

export function addLocation(jpeg: Buffer): Buffer {
  const tiff = Buffer.alloc(200);
  tiff.write("MM", 0, "latin1"); // Biggest byte first
  tiff.writeUInt16BE(42, 2);
  tiff.writeUInt32BE(8, 4);

  const field = (at: number, tag: number, type: number, count: number, value: number | string) => {
    tiff.writeUInt16BE(tag, at);
    tiff.writeUInt16BE(type, at + 2);
    tiff.writeUInt32BE(count, at + 4);
    if (typeof value === "string") tiff.write(value, at + 8, "latin1");
    else if (type === 3) tiff.writeUInt16BE(value, at + 8);
    else tiff.writeUInt32BE(value, at + 8);
  };
  const degrees = (at: number, ...parts: number[]) =>
    parts.forEach((part, index) => {
      tiff.writeUInt32BE(part, at + index * 8);
      tiff.writeUInt32BE(1, at + index * 8 + 4);
    });

  tiff.writeUInt16BE(2, 8);
  field(10, 0x0112, 3, 1, 6); // Orientation: turned a quarter
  field(22, 0x8825, 4, 1, 40); // The location part starts at byte 40
  tiff.writeUInt16BE(4, 40);
  field(42, 1, 2, 2, "N");
  field(54, 2, 5, 3, 100);
  field(66, 3, 2, 2, "E");
  field(78, 4, 5, 3, 130);
  degrees(100, 28, 36, 50);
  degrees(130, 77, 12, 32);

  const body = Buffer.concat([Buffer.from(MARKER, "latin1"), tiff]);
  const header = Buffer.from([0xff, 0xe1, 0, 0]);
  header.writeUInt16BE(body.length + 2, 2);
  return Buffer.concat([jpeg.subarray(0, 2), header, body, jpeg.subarray(2)]);
}

/** Lists the parts of a JPEG that come before the picture itself. */
export function metadataParts(jpeg: Buffer): string[] {
  const parts: string[] = [];
  for (let at = 2; at < jpeg.length && jpeg[at] === 0xff && jpeg[at + 1] !== 0xda; at += 2 + jpeg.readUInt16BE(at + 2)) {
    const marker = jpeg[at + 1];
    // E0 to EF hold extra information, and FE holds comments.
    if ((marker >= 0xe0 && marker <= 0xef) || marker === 0xfe) {
      parts.push(jpeg.toString("latin1", at + 4, at + 8));
    }
  }
  return parts;
}

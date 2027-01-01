import { AppError } from "./errors";

const LONGEST_SIDE = 2048;
const QUALITY = 0.85;

export interface ResizedPhoto {
  blob: Blob;
  width: number;
  height: number;
}

/**
 * Draws the photo onto a blank canvas and saves that as a new JPEG. Only the
 * picture is copied, so the location, camera and date inside the original file
 * never leave the device.
 */
export async function resizePhoto(file: Blob): Promise<ResizedPhoto> {
  let picture: ImageBitmap;
  try {
    picture = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new AppError("photo_unreadable");
  }
  const scale = Math.min(1, LONGEST_SIDE / Math.max(picture.width, picture.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(picture.width * scale));
  canvas.height = Math.max(1, Math.round(picture.height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new AppError("photo_unreadable");
  context.fillStyle = "white"; // JPEG has no see-through parts.
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();

  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", QUALITY));
  if (!blob) throw new AppError("photo_unreadable");
  return { blob, width: canvas.width, height: canvas.height };
}

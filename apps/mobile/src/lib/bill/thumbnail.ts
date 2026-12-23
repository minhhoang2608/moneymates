import { File } from "expo-file-system";

import { BILL_THUMB_JPEG_QUALITY, BILL_THUMB_LONG_SIDE } from "./constants";
import { resizeTarget } from "./resizeTarget";

/** The thumbnail lives next to its photo, so the database only stores the photo: `a.jpg` → `a-thumb.jpg`. */
export function thumbUriOf(photoUri: string): string {
  return photoUri.replace(/(\.[A-Za-z0-9]{1,5})?$/, "-thumb.jpg");
}

/** Writes the thumbnail of a photo that was already shrunk. A failure only means that the photo itself is shown. */
export async function createThumbnail(photo: { uri: string; width: number; height: number }): Promise<void> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const M = require("expo-image-manipulator");
    const target = resizeTarget(photo.width, photo.height, BILL_THUMB_LONG_SIDE);
    const res = await M.manipulateAsync(photo.uri, target ? [{ resize: target }] : [], {
      compress: BILL_THUMB_JPEG_QUALITY,
      format: M.SaveFormat.JPEG,
    });
    const made = new File(res.uri);
    made.copy(new File(thumbUriOf(photo.uri)));
    made.delete();
  } catch {
    // The photo stays usable without a thumbnail.
  }
}

/** Copies the thumbnail along with its photo, when there is one. */
export function copyThumbnail(fromPhotoUri: string, toPhotoUri: string): void {
  try {
    new File(thumbUriOf(fromPhotoUri)).copy(new File(thumbUriOf(toPhotoUri)));
  } catch {
    // No thumbnail (an older photo, or one that failed).
  }
}

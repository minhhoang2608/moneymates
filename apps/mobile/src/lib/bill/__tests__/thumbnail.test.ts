import * as FileSystem from "expo-file-system";
import * as Manipulator from "expo-image-manipulator";

import { BILL_JPEG_QUALITY, BILL_MAX_LONG_SIDE, BILL_THUMB_JPEG_QUALITY, BILL_THUMB_LONG_SIDE } from "../constants";
import { compressBill } from "../imageSource";
import { copyThumbnail, thumbUriOf } from "../thumbnail";

const manipulate = Manipulator.manipulateAsync as jest.Mock;

beforeEach(() => manipulate.mockReset());
afterEach(() => jest.restoreAllMocks());

/** Records the source and target of every copy. */
function spyCopy() {
  const copies: [string, string][] = [];
  jest.spyOn(FileSystem.File.prototype, "copy").mockImplementation(function (this: { uri: string }, to: unknown) {
    copies.push([this.uri, (to as { uri: string }).uri]);
    return undefined as never;
  });
  return copies;
}

describe("bill photo sizes (#582 AC2)", () => {
  it("shrinks a 12 MP photo before upload and stores a thumbnail next to it", async () => {
    const copies = spyCopy();
    manipulate
      .mockResolvedValueOnce({ uri: "file:///cache/big.jpg", width: 1200, height: 1600 })
      .mockResolvedValueOnce({ uri: "file:///cache/small.jpg", width: 180, height: 240 });

    expect(await compressBill({ uri: "file:///camera.jpg", width: 3024, height: 4032 })).toBe("file:///cache/big.jpg");

    expect([BILL_MAX_LONG_SIDE, BILL_JPEG_QUALITY]).toEqual([1600, 0.7]);
    expect([BILL_THUMB_LONG_SIDE, BILL_THUMB_JPEG_QUALITY]).toEqual([240, 0.6]);
    expect(manipulate.mock.calls).toEqual([
      ["file:///camera.jpg", [{ resize: { height: 1600 } }], { compress: 0.7, format: "jpeg" }],
      // Made from the shrunk photo, not from the 12 MP one.
      ["file:///cache/big.jpg", [{ resize: { height: 240 } }], { compress: 0.6, format: "jpeg" }],
    ]);
    expect(copies).toEqual([["file:///cache/small.jpg", "file:///cache/big-thumb.jpg"]]);
  });

  it("keeps the photo when the thumbnail fails", async () => {
    manipulate
      .mockResolvedValueOnce({ uri: "file:///cache/big.jpg", width: 1600, height: 1200 })
      .mockRejectedValueOnce(new Error("no memory"));
    expect(await compressBill({ uri: "file:///a.jpg", width: 4000, height: 3000 })).toBe("file:///cache/big.jpg");
  });

  it("names and copies the thumbnail after its photo", () => {
    expect(thumbUriOf("file:///doc/attachments/1.PNG")).toBe("file:///doc/attachments/1-thumb.jpg");
    expect(thumbUriOf("file:///v1.2/photo")).toBe("file:///v1.2/photo-thumb.jpg");
    const copies = spyCopy();
    copyThumbnail("file:///cache/a.jpg", "file:///doc/b.jpg");
    expect(copies).toEqual([["file:///cache/a-thumb.jpg", "file:///doc/b-thumb.jpg"]]);
  });

  it("does not fail when a photo has no thumbnail", () => {
    jest.spyOn(FileSystem.File.prototype, "copy").mockImplementation(() => {
      throw new Error("missing");
    });
    expect(() => copyThumbnail("file:///a.jpg", "file:///b.jpg")).not.toThrow();
  });
});

import { describe, expect, it } from "vitest";
import { parseStoryboardMhtml, tileTimes } from "../index.js";
// A synthetic MHTML in the shape yt-dlp writes (checked on a real storyboard, 2026-12-27): an HTML part, then image parts with a length and a duration.
function mhtml(images: { bytes: Buffer; dur: number }[]): Buffer {
  const b = "1ef11b290f5a4f95be0ac6335ec20637";
  const parts: Buffer[] = [Buffer.from(`MIME-Version: 1.0\r\nContent-type: multipart/related; boundary="${b}"; type="text/html"\r\n\r\n--${b}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: 13\r\n\r\n<html></html>\r\n`, "latin1")];
  images.forEach((im, i) => parts.push(Buffer.from(`--${b}\r\nContent-ID: <${i + 1}.${b}@x>\r\nContent-type: image/webp\r\nContent-length: ${im.bytes.length}\r\nX.yt-dlp.Duration: ${im.dur.toFixed(6)}\r\n\r\n`, "latin1"), im.bytes, Buffer.from("\r\n", "latin1")));
  parts.push(Buffer.from(`--${b}--\r\n`, "latin1"));
  return Buffer.concat(parts);
}
describe("storyboard", () => {
  it("splits the image parts out by their declared length, keeping binary bytes intact", () => {
    const a = Buffer.from([0x52, 0x49, 0x46, 0x46, 0x0d, 0x0a, 0x2d, 0x2d, 0x00, 0xff]), c = Buffer.from([1, 2, 3]);
    const parts = parseStoryboardMhtml(mhtml([{ bytes: a, dur: 17.64 }, { bytes: c, dur: 5.88 }]));
    expect(parts).toHaveLength(2);
    expect([...parts[0]!.bytes]).toEqual([...a]);
    expect(parts[0]).toMatchObject({ contentType: "image/webp", durationS: 17.64 });
    expect([...parts[1]!.bytes]).toEqual([1, 2, 3]);
  });
  it("times thumbnails from the first full sheet and drops those past the end", () => {
    // the real case: 9 tiles per sheet, 17.64 s per sheet, a 147 s video, last sheet partial
    const t = tileTimes([...Array(8).fill({ durationS: 17.64 }), { durationS: 5.88 }], 9, 147);
    expect(t[0]).toEqual([0, 1960, 3920, 5880, 7840, 9800, 11760, 13720, 15680]);
    expect(t[8]).toEqual([141120, 143080, 145040]);
    expect(t.flat()).toHaveLength(75);
  });
});

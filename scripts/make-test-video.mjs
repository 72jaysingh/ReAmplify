// Generates a 20-second test video with known content, for checking the video engine end to end. It is synthetic test material,
// labelled as such: three screens of text, a small error banner for 2 seconds, and matching captions. The right answers are known.
//   node scripts/make-test-video.mjs data/probes/fixture
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const dir = process.argv[2] ?? "data/probes/fixture";
mkdirSync(dir, { recursive: true });
const font = process.platform === "win32" ? "C\\:/Windows/Fonts/arial.ttf" : "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf";
const text = (t, from, to, size, y, color = "white") => `drawtext=fontfile='${font}':text='${t}':fontsize=${size}:fontcolor=${color}:x=(w-text_w)/2:y=${y}:enable='between(t,${from},${to})'`;
const vf = [
  text("Invoice Helper", 0, 6, 64, "h/2-40"),
  text("Upload invoice", 6, 20, 48, "120"),
  "drawbox=x=0:y=0:w=iw:h=60:color=red@1:t=fill:enable='between(t,12,14)'",
  text("Error\\: file too large", 12, 14, 36, "12"),
  text("Invoice total 12,450", 14, 20, 56, "h/2"),
].join(",");
const r = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "color=c=0x202030:s=1280x720:d=20:r=30", "-f", "lavfi", "-i", "anullsrc=r=44100:cl=mono", "-t", "20", "-vf", vf, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", join(dir, "test.mp4")], { stdio: "inherit" });
if (r.status !== 0) process.exit(r.status ?? 1);
writeFileSync(join(dir, "test.vtt"), "WEBVTT\n\n00:00:01.000 --> 00:00:04.000\nThis is Invoice Helper\n\n00:00:06.500 --> 00:00:10.000\nNow I upload an invoice\n\n00:00:14.500 --> 00:00:18.000\nand it shows the invoice total\n\n00:00:18.000 --> 00:00:19.500\nIt also exports everything to PDF\n");
writeFileSync(join(dir, "claims.json"), JSON.stringify([
  { id: "c1", text: "Users can upload an invoice and see its total" },
  { id: "c2", text: "The app exports reports to PDF" },
  { id: "c3", text: "Large files show an error message" },
], null, 2));
console.log("wrote", join(dir, "test.mp4"), "test.vtt", "claims.json");

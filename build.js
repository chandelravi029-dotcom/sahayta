// Copies only the website files into public/ for Vercel. Server code and private files are never copied.
import fs from "fs";
fs.mkdirSync("public", { recursive: true });
for (const f of fs.readdirSync(".")) {
  if (f.endsWith(".html") || /^(sahayta-.*|sw-sahayta)\.js$/.test(f) || f === "tailwind.css") fs.copyFileSync(f, `public/${f}`);
}
if (fs.existsSync("css")) fs.cpSync("css", "public/css", { recursive: true });

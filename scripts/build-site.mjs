// Copy only browser assets. The sole deployment input is a public HTTPS origin.
import { mkdir, readFile, copyFile, writeFile } from "node:fs/promises";
const url = new URL(process.env.PUBLIC_API_ORIGIN);
if (url.protocol !== "https:" || url.origin !== process.env.PUBLIC_API_ORIGIN)
  throw new Error("Provide the HTTPS API origin without a trailing slash");
await mkdir("dist/fonts", { recursive: true });
for (const file of [
  "app.js",
  "dock.js",
  ...["inter", "inter-tight", "tasa-orbiter"].flatMap((name) => [
    `fonts/${name}.woff2`,
    `fonts/${name}-LICENSE.txt`,
  ]),
  "mark.svg",
  "styles.css",
  "merchant.css",
  "merchant.js",
  "voice.js",
])
  await copyFile("src/public/" + file, "dist/" + file);
for (const file of ["index.html", "merchant.html"]) {
  const html = await readFile("src/public/" + file, "utf8");
  await writeFile(
    "dist/" + file,
    html.replace(
      "<head>",
      `<head>
    <meta name="api-origin" content="${url.origin}">
    <meta name="referrer" content="no-referrer">
    <meta http-equiv="Content-Security-Policy" content="default-src 'self'; connect-src 'self' ${url.origin}; base-uri 'none'; object-src 'none'">`,
    ),
  );
}

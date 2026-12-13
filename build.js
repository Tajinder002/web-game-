import { build, transform } from "esbuild";
import { readFileSync, writeFileSync } from "node:fs";
const read = (f) => readFileSync(f, "utf8");
const font = (name, w) =>
  readFileSync(
    "node_modules/@fontsource/" +
      name +
      "/files/" +
      name +
      "-latin-" +
      w +
      "-normal.woff2",
  ).toString("base64");
const js = (
  await build({
    entryPoints: ["src/main.js"],
    bundle: true,
    minify: true,
    write: false,
    legalComments: "inline",
    target: "chrome105",
  })
).outputFiles[0].text;
const css = (
  await transform(read("src/style.css"), {
    loader: "css",
    minify: true,
    target: "chrome105",
  })
).code
  .replace("DISPLAYFONT", font("lilita-one", 400))
  .replace("BODYFONT", font("nunito", 800));
const html = read("src/template.html")
  .replace("/*STYLE*/", () => css)
  .replace("/*SCRIPT*/", () => js.replace(/<\/script/gi, "<\\/script"));
const licenses = [
  "three",
  "peerjs",
  "peerjs-js-binarypack",
  "@msgpack/msgpack",
  "eventemitter3",
  "webrtc-adapter",
  "sdp",
  "@fontsource/lilita-one",
  "@fontsource/nunito",
]
  .map(
    (name) =>
      name +
      "\n" +
      read(
        "node_modules/" +
          name +
          "/LICENSE" +
          (name === "webrtc-adapter" ? ".md" : ""),
      ),
  )
  .join("\n\n");
writeFileSync(
  "index.html",
  html +
    "\n<!-- Third-party licenses\n" +
    licenses.replaceAll("-->", "-- >") +
    "\n-->\n",
);

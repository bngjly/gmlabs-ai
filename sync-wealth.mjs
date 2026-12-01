import { copyFile, mkdir, readFile, writeFile, readdir } from "node:fs/promises";
const source = new URL("../grid-studio/", import.meta.url);
const target = new URL("./", import.meta.url);
await Promise.all(["wealth-assets/", "lib/wealth/public/"].map(dir => mkdir(new URL(dir,target), {recursive:true})));
for (const name of await readdir(new URL("public/",source))) {
  if (!/\.(mjs|css)$/.test(name) && name !== "metamask.png") continue;
  await copyFile(new URL("public/" + name,source),new URL("wealth-assets/" + name,target));
}
for (const name of ["stock-research.mjs","v3.mjs","lp-wallet.mjs","single-usdc.mjs","ranking.mjs","crypto-pools.mjs","public/finance.mjs"]) {
  await copyFile(new URL(name,source),new URL("lib/wealth/" + name,target));
}
let html = await readFile(new URL("public/index.html",source),"utf8");
html = html.replaceAll("/gmlabs/","/").replace('href="/style.css"','href="/wealth-assets/style.css"').replace('src="/app.mjs"','src="/wealth-assets/app.mjs"');
await writeFile(new URL("wealth.html",target),html);
let app = await readFile(new URL("wealth-assets/app.mjs",target),"utf8");
app = app.replace('const r = await fetch(url);',`const request = new URL(url, location.origin);
  request.searchParams.set("operation", request.pathname.slice(5));
  const r = await fetch("/api/wealth?" + request.searchParams);`);
await writeFile(new URL("wealth-assets/app.mjs",target),app);

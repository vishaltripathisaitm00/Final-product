import { safeFetch } from "./src/securityPolicy.js";
import fs from "fs";

async function test() {
  const url = `https://lite.duckduckgo.com/lite/`;
  const resp = await safeFetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    },
    body: `q=${encodeURIComponent("Kubernetes version 1.32")}`,
  });
  console.log("Status:", resp.status);
  console.log("Error:", resp.error);
  if (resp.body) {
    fs.writeFileSync("ddg_out.html", resp.body);
    console.log("Wrote ddg_out.html (length:", resp.body.length, ")");
  }
}

test().catch(console.error);

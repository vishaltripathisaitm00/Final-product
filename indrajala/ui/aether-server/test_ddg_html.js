import { safeFetch } from "./src/securityPolicy.js";
import fs from "fs";

async function test() {
  const query = "Kubernetes version 1.32";
  const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
  const resp = await safeFetch(url, {
    method: "GET",
    headers: {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8",
      "Accept-Language": "en-US,en;q=0.5",
    },
  });
  console.log("Status:", resp.status);
  console.log("Body length:", resp.body?.length);
  if (resp.body) {
    fs.writeFileSync("ddg_html_out.html", resp.body);
    const hasCaptcha = resp.body.includes("Unfortunately, bots use DuckDuckGo too");
    console.log("Has captcha block:", hasCaptcha);
  }
}

test().catch(console.error);

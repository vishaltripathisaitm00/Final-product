import { webSearchTool } from "./src/webTools.js";
import dotenv from "dotenv";
dotenv.config();

async function test() {
  console.log("Testing web search...");
  const res = await webSearchTool({ query: "Kubernetes latest version 2026", limit: 3 });
  console.log("Result:", JSON.stringify(res, null, 2));
}

test().catch(console.error);

// Run with Claude Desktop fully closed. Does not install software or store credentials.
import { readFileSync, writeFileSync, mkdirSync, existsSync, renameSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
const test = process.argv[2] === "--test-dir" && process.argv[3];
const dir = test || (process.platform === "win32" && process.env.APPDATA
  ? join(process.env.APPDATA,"Claude")
  : process.platform === "darwin" ? join(homedir(),"Library","Application Support","Claude") : null);
if (!dir) throw Error("Run this installer on Windows or macOS with Claude Desktop installed.");
import.meta.resolve("@modelcontextprotocol/sdk/server/index.js");
const file = join(dir,"claude_desktop_config.json");
const entry = {command:process.execPath,args:[fileURLToPath(new URL("./claude-twiggy.mjs",import.meta.url))]};
const original = existsSync(file) ? readFileSync(file,"utf8") : "";
const config = original ? JSON.parse(original.replace(/^\uFEFF/,"")) : {};
const record = x => !!x && typeof x === "object" && !Array.isArray(x);
if (!record(config) || ("mcpServers" in config && !record(config.mcpServers))) throw Error("Unexpected config format. No changes made.");
config.mcpServers ??= {};
if (Object.hasOwn(config.mcpServers,"twiggy")) {
  if (!isDeepStrictEqual(config.mcpServers.twiggy,entry)) throw Error("A different twiggy entry exists. No changes made.");
  console.log("Twiggy is already configured.");
} else {
  config.mcpServers.twiggy = entry;
  mkdirSync(dir,{recursive:true});
  const temp = file + "." + process.pid + ".tmp";
  const options = {mode:0o600,flag:"wx"};
  if (original) writeFileSync(file+"."+Date.now()+".bak",original,options);
  writeFileSync(temp,JSON.stringify(config,null,2)+"\n",options);
  renameSync(temp,file);
  console.log("Configured Twiggy. Restart Claude Desktop and enable twiggy in Tools.");
}

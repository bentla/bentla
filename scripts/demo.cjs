// Sets up a local test copy with demo accounts, then starts the app
const fs = require("fs");
const { execSync } = require("child_process");
const run = (cmd) => execSync(cmd, { stdio: "inherit" });

if (!fs.existsSync(".env")) {
  const secret = require("crypto").randomBytes(32).toString("base64");
  fs.writeFileSync(".env", `DATABASE_URL="file:./dev.db"\nNEXTAUTH_SECRET="${secret}"\nNEXTAUTH_URL="http://localhost:3000"\n`);
}
run("npx prisma migrate deploy");
run("npx prisma generate");
run("npx tsx prisma/seed.ts");
console.log("\nOuvre http://localhost:3000 dans ton navigateur (Ctrl+C pour arrêter)\n");
run("npx next dev --port 3000");

import "dotenv/config";
import bcrypt from "bcryptjs";
import { db, usersTable } from "@workspace/db";

const email = "admin@aipl.com";
const password = "Admin@1234";
const hash = await bcrypt.hash(password, 12);

await db.insert(usersTable).values({
  name: "HR Admin",
  email,
  passwordHash: hash,
  role: "hr_admin",
  isDirector: true,
}).onConflictDoNothing();

console.log("✓ Seed complete");
console.log("  Email   :", email);
console.log("  Password:", password);
console.log("  Role    : hr_admin (director)");
process.exit(0);

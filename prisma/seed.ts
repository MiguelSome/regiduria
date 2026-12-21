import { loadEnvConfig } from "@next/env";
import bcrypt from "bcryptjs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";

loadEnvConfig(process.cwd(), process.env.NODE_ENV !== "production");

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL no está definida.");
}

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });

function describeDatabase() {
  try {
    const url = new URL(connectionString!);
    return `${url.hostname}:${url.port || "5432"}${url.pathname}`;
  } catch {
    return "(URL no parseable)";
  }
}

async function main() {
  console.log(`Base de datos del seed: ${describeDatabase()}`);
  const email = (process.env.SEED_USER_EMAIL ?? "admin@regiduria.local").trim().toLowerCase();
  const username = (process.env.SEED_USER_NAME ?? "admin").trim().toLowerCase();
  const password = process.env.SEED_USER_PASSWORD ?? "cambia-esta-contrasena";

  const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (existing) {
    console.log(`El usuario seed ya existe y no se modifica: ${email}`);
    return;
  }

  const passwordHash = await bcrypt.hash(password, 12);
  await prisma.user.create({ data: { email, username, passwordHash } });
  console.log(`Usuario seed creado: ${username} (${email})`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

import { loadEnvConfig } from "@next/env";
import bcrypt from "bcryptjs";
import { createInterface } from "node:readline/promises";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";

loadEnvConfig(process.cwd(), process.env.NODE_ENV !== "production");

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL no está definida.");
}

function describeDatabase() {
  try {
    const url = new URL(connectionString!);
    return `${url.hostname}:${url.port || "5432"}${url.pathname}`;
  } catch {
    return "(URL no parseable)";
  }
}

async function confirmDestructive(message: string, expected: string) {
  console.log(`Base de datos: ${describeDatabase()}`);
  console.log(message);
  if (!process.stdin.isTTY) {
    throw new Error("Este comando necesita una terminal interactiva para confirmar.");
  }
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question(`Escribe "${expected}" para confirmar: `);
  rl.close();
  if (answer.trim() !== expected) {
    throw new Error("Operación cancelada.");
  }
}

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });

const [, , command, ...args] = process.argv;

function usage() {
  console.log(`Uso:
  npm run user:list
  npm run user:create -- <usuario> <contraseña> [email]
  npm run user:password -- <usuario> <nueva-contraseña>
  npm run user:delete -- <usuario>`);
}

function defaultEmail(username: string) {
  return `${username}@regiduria.local`;
}

async function listUsers() {
  const users = await prisma.user.findMany({
    orderBy: { createdAt: "asc" },
    select: { username: true, email: true, createdAt: true, _count: { select: { productions: true } } },
  });

  if (users.length === 0) {
    console.log("No hay usuarios.");
    return;
  }

  for (const user of users) {
    console.log(
      `${user.username.padEnd(16)} ${user.email.padEnd(32)} proyectos: ${user._count.productions}  creado: ${user.createdAt.toISOString()}`,
    );
  }
}

async function createUser(username: string, password: string, email = defaultEmail(username)) {
  const normalizedUsername = username.trim().toLowerCase();
  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedUsername || !password) throw new Error("Usuario y contraseña son obligatorios.");

  const existing = await prisma.user.findFirst({
    where: { OR: [{ username: normalizedUsername }, { email: normalizedEmail }] },
  });
  if (existing) {
    throw new Error(`Ya existe un usuario con ese nombre o email: ${existing.username} (${existing.email}).`);
  }

  const passwordHash = await bcrypt.hash(password, 12);
  const user = await prisma.user.create({
    data: { username: normalizedUsername, email: normalizedEmail, passwordHash },
  });
  console.log(`Usuario creado: ${user.username} (${user.email})`);
}

async function resetPassword(username: string, password: string) {
  if (!password) throw new Error("La nueva contraseña es obligatoria.");
  const normalized = username.trim().toLowerCase();
  const user = await prisma.user.findUnique({ where: { username: normalized } });
  if (!user) throw new Error(`No existe el usuario ${normalized}.`);

  const passwordHash = await bcrypt.hash(password, 12);
  await prisma.user.update({ where: { id: user.id }, data: { passwordHash } });
  await prisma.session.deleteMany({ where: { userId: user.id } });
  console.log(`Contraseña actualizada para ${user.username}. Sesiones cerradas.`);
}

async function deleteUser(username: string) {
  const normalized = username.trim().toLowerCase();
  const user = await prisma.user.findUnique({ where: { username: normalized } });
  if (!user) throw new Error(`No existe el usuario ${normalized}.`);

  await confirmDestructive(
    `Se eliminará el usuario "${user.username}" (${user.email}) y todas sus producciones.`,
    `ELIMINAR ${user.username}`,
  );

  await prisma.user.delete({ where: { id: user.id } });
  console.log(`Usuario eliminado: ${user.username} (${user.email})`);
}

async function main() {
  switch (command) {
    case "list":
      await listUsers();
      break;
    case "create": {
      const [username, password, email] = args;
      if (!username || !password) return usage();
      await createUser(username, password, email);
      break;
    }
    case "password": {
      const [username, password] = args;
      if (!username || !password) return usage();
      await resetPassword(username, password);
      break;
    }
    case "delete": {
      const [username] = args;
      if (!username) return usage();
      await deleteUser(username);
      break;
    }
    default:
      usage();
  }
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

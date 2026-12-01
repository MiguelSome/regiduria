import "dotenv/config";
import bcrypt from "bcryptjs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL no está definida.");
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

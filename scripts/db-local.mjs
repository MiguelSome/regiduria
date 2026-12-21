import { spawnSync } from "node:child_process";

/**
 * Ejecuta comandos de base de datos contra el Postgres local de Docker sin
 * depender de cómo esté configurado `.env` (que puede apuntar a producción).
 */
const LOCAL_URL =
  process.env.LOCAL_DATABASE_URL
  ?? "postgresql://regiduria:regiduria@localhost:5433/regiduria?schema=public";

const env = {
  ...process.env,
  DATABASE_URL: LOCAL_URL,
  DIRECT_URL: LOCAL_URL,
};

function run(command, args) {
  console.log(`\n$ ${command} ${args.join(" ")}`);
  const result = spawnSync(command, args, { stdio: "inherit", env });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

const action = process.argv[2] ?? "setup";

switch (action) {
  case "generate":
    run("npx", ["prisma", "generate"]);
    break;
  case "migrate":
    run("npx", ["prisma", "migrate", "deploy"]);
    run("npx", ["prisma", "generate"]);
    break;
  case "seed":
    run("npx", ["tsx", "prisma/seed.ts"]);
    break;
  case "setup":
    run("npx", ["prisma", "migrate", "deploy"]);
    run("npx", ["prisma", "generate"]);
    run("npx", ["tsx", "prisma/seed.ts"]);
    break;
  default:
    console.error(`Acción desconocida: ${action}. Usa generate, migrate, seed o setup.`);
    process.exit(1);
}

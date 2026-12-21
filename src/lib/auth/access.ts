import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { AccessError, isDepartmentName } from "@/lib/auth/permissions";
import type { ProductionRole } from "@/lib/auth/permissions";
import { prisma } from "@/lib/prisma";

export {
  AccessError,
  canCreateCue,
  canEditCue,
  canEditProductionData,
  canLaunchCues,
  canManageProduction,
  canReadProduction,
  describeProductionAccess,
  isDepartmentName,
  roleFromProductionAccess,
} from "@/lib/auth/permissions";
export type { ProductionRole } from "@/lib/auth/permissions";

/**
 * Filtro Prisma para "producciones que el usuario puede ver": las suyas y
 * aquellas en las que participa como miembro.
 */
export function accessibleProductionsWhere(userId: string): Prisma.ProductionWhereInput {
  return {
    OR: [{ ownerId: userId }, { members: { some: { userId } } }],
  };
}

/** Devuelve el rol del usuario en la producción, o null si no tiene acceso. */
export async function getProductionRole(
  userId: string,
  productionId: string,
): Promise<ProductionRole | null> {
  const production = await prisma.production.findFirst({
    where: { id: productionId, ...accessibleProductionsWhere(userId) },
    select: {
      ownerId: true,
      members: {
        where: { userId },
        select: { department: true, canEdit: true },
        take: 1,
      },
    },
  });

  if (!production) return null;
  if (production.ownerId === userId) return { kind: "owner" };

  const member = production.members[0];
  if (!member || !isDepartmentName(member.department)) return null;

  return { kind: "department", department: member.department, canEdit: member.canEdit };
}

/** Igual que `getProductionRole`, pero lanza 403 si no hay acceso. */
export async function requireProductionRole(
  userId: string,
  productionId: string,
): Promise<ProductionRole> {
  const role = await getProductionRole(userId, productionId);
  if (!role) {
    throw new AccessError("Proyecto no encontrado o sin acceso.");
  }
  return role;
}

/** Comprueba que el usuario es el regidor (propietario) de la producción. */
export async function requireOwner(userId: string, productionId: string): Promise<void> {
  const role = await getProductionRole(userId, productionId);
  if (role?.kind !== "owner") {
    throw new AccessError("Solo el regidor puede realizar esta acción.");
  }
}

/** Indica si el usuario puede ver la producción (proyecto inexistente incluido). */
export async function canAccessProduction(userId: string, productionId: string): Promise<boolean> {
  return (await getProductionRole(userId, productionId)) !== null;
}

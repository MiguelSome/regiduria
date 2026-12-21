import { cueDepartmentByType } from "@/lib/cue-presentation";
import { DEPARTMENT_NAMES } from "@/lib/types";
import type { DepartmentName, ProductionAccess } from "@/lib/types";

/**
 * Rol de un usuario dentro de una producción.
 * - `owner`: el regidor que creó el proyecto. Puede con todo.
 * - `department`: miembro invitado. Lee todo, pero solo edita los cues de su
 *   departamento (y los simultáneos en los que participa su señal).
 */
export type ProductionRole =
  | { kind: "owner" }
  | { kind: "department"; department: DepartmentName; canEdit: boolean };

export class AccessError extends Error {
  readonly status = 403;

  constructor(message = "No tienes permisos sobre este proyecto.") {
    super(message);
    this.name = "AccessError";
  }
}

const departmentSet = new Set<string>(DEPARTMENT_NAMES);

export function isDepartmentName(value: string): value is DepartmentName {
  return departmentSet.has(value);
}

export function canReadProduction(role: ProductionRole | null): boolean {
  return role !== null;
}

/** Solo el regidor puede tocar los datos del proyecto, el equipo y el libreto. */
export function canEditProductionData(role: ProductionRole | null): boolean {
  return role?.kind === "owner";
}

/** Solo el regidor puede invitar, quitar miembros o eliminar la obra. */
export function canManageProduction(role: ProductionRole | null): boolean {
  return role?.kind === "owner";
}

/** Cualquier miembro puede lanzar cues durante la función. */
export function canLaunchCues(role: ProductionRole | null): boolean {
  return role !== null;
}

interface CuePermissionShape {
  department: string;
  includedTypes?: readonly string[] | null;
}

/**
 * Un miembro de departamento puede editar un cue si es de su departamento o si
 * es un cue simultáneo en el que participa su señal (por `includedTypes`).
 */
export function canEditCue(role: ProductionRole | null, cue: CuePermissionShape): boolean {
  if (!role) return false;
  if (role.kind === "owner") return true;
  if (!role.canEdit) return false;
  if (cue.department === role.department) return true;

  return (cue.includedTypes ?? []).some((type) => {
    const mapped = cueDepartmentByType[type as keyof typeof cueDepartmentByType];
    return mapped === role.department;
  });
}

/** Para crear un cue nuevo: el regidor cualquiera; el miembro, los de su depto. */
export function canCreateCue(role: ProductionRole | null, department: string): boolean {
  if (!role) return false;
  if (role.kind === "owner") return true;
  return role.canEdit && role.department === department;
}

/** Convierte el rol interno en el objeto de permisos que viaja al cliente. */
export function describeProductionAccess(role: ProductionRole | null): ProductionAccess | undefined {
  if (!role) return undefined;
  if (role.kind === "owner") {
    return {
      role: "owner",
      canEditProduction: true,
      canEditCues: true,
      canManage: true,
      canLaunch: true,
    };
  }
  return {
    role: "department",
    department: role.department,
    canEditProduction: false,
    canEditCues: role.canEdit,
    canManage: false,
    canLaunch: true,
  };
}

/** Reconstruye el rol a partir de los permisos serializados (uso en cliente). */
export function roleFromProductionAccess(access?: ProductionAccess | null): ProductionRole | null {
  if (!access) return null;
  if (access.role === "owner") return { kind: "owner" };
  if (!access.department) return null;
  return { kind: "department", department: access.department, canEdit: access.canEditCues };
}

import { describe, expect, it } from "vitest";

import {
  canCreateCue,
  canEditCue,
  canEditProductionData,
  canLaunchCues,
  canManageProduction,
  canReadProduction,
  describeProductionAccess,
  isDepartmentName,
  roleFromProductionAccess,
  type ProductionRole,
} from "@/lib/auth/permissions";

const owner: ProductionRole = { kind: "owner" };
const lighting: ProductionRole = {
  kind: "department",
  department: "Iluminación",
  canEdit: true,
};
const soundReadOnly: ProductionRole = {
  kind: "department",
  department: "Sonido",
  canEdit: false,
};

const lightingCue = { department: "Iluminación" };
const soundCue = { department: "Sonido" };
const simultaneousCue = {
  department: "Regiduría",
  includedTypes: ["LX", "SON"] as const,
};

describe("lectura y datos de la producción", () => {
  it("cualquier rol puede leer y lanzar; sin rol no", () => {
    for (const role of [owner, lighting, soundReadOnly]) {
      expect(canReadProduction(role)).toBe(true);
      expect(canLaunchCues(role)).toBe(true);
    }
    expect(canReadProduction(null)).toBe(false);
    expect(canLaunchCues(null)).toBe(false);
  });

  it("solo el regidor edita los datos y gestiona accesos", () => {
    expect(canEditProductionData(owner)).toBe(true);
    expect(canManageProduction(owner)).toBe(true);
    for (const role of [lighting, soundReadOnly, null]) {
      expect(canEditProductionData(role)).toBe(false);
      expect(canManageProduction(role)).toBe(false);
    }
  });
});

describe("permisos de cue", () => {
  it("el regidor edita cualquier cue", () => {
    expect(canEditCue(owner, lightingCue)).toBe(true);
    expect(canEditCue(owner, soundCue)).toBe(true);
    expect(canEditCue(owner, simultaneousCue)).toBe(true);
  });

  it("un miembro edita los cues de su departamento", () => {
    expect(canEditCue(lighting, lightingCue)).toBe(true);
    expect(canEditCue(lighting, soundCue)).toBe(false);
  });

  it("un miembro edita un simultáneo en el que participa su señal", () => {
    expect(canEditCue(lighting, simultaneousCue)).toBe(true);
    expect(canEditCue(soundReadOnly, simultaneousCue)).toBe(false);
  });

  it("canEdit=false bloquea la edición aunque sea su departamento", () => {
    expect(canEditCue(soundReadOnly, soundCue)).toBe(false);
  });

  it("sin rol no se edita nada", () => {
    expect(canEditCue(null, lightingCue)).toBe(false);
  });

  it("crear cues: el regidor cualquiera y el miembro solo su departamento", () => {
    expect(canCreateCue(owner, "Sonido")).toBe(true);
    expect(canCreateCue(lighting, "Iluminación")).toBe(true);
    expect(canCreateCue(lighting, "Sonido")).toBe(false);
    expect(canCreateCue(soundReadOnly, "Sonido")).toBe(false);
    expect(canCreateCue(null, "Iluminación")).toBe(false);
  });
});

describe("serialización de permisos", () => {
  it("describe el acceso del regidor", () => {
    expect(describeProductionAccess(owner)).toEqual({
      role: "owner",
      canEditProduction: true,
      canEditCues: true,
      canManage: true,
      canLaunch: true,
    });
  });

  it("describe el acceso de un miembro y lo reconstruye", () => {
    const access = describeProductionAccess(lighting);
    expect(access).toMatchObject({
      role: "department",
      department: "Iluminación",
      canEditProduction: false,
      canEditCues: true,
      canManage: false,
      canLaunch: true,
    });
    expect(roleFromProductionAccess(access)).toEqual(lighting);
  });

  it("sin acceso devuelve undefined y null", () => {
    expect(describeProductionAccess(null)).toBeUndefined();
    expect(roleFromProductionAccess(undefined)).toBeNull();
    expect(roleFromProductionAccess(null)).toBeNull();
  });

  it("valida los nombres de departamento", () => {
    expect(isDepartmentName("Iluminación")).toBe(true);
    expect(isDepartmentName("Reparto")).toBe(true);
    expect(isDepartmentName("Sonido")).toBe(true);
    expect(isDepartmentName("Dirección")).toBe(false);
    expect(isDepartmentName("")).toBe(false);
  });
});

import type { Cue, Production, ScriptLabel } from "@/lib/types";

function getCueNumber(identifier: string): number {
  const suffix = identifier.match(/(\d+(?:\.\d+)?)$/)?.[1];
  return suffix ? Number(suffix) : Number.MAX_SAFE_INTEGER;
}

/**
 * Orden real de cues para operar y para exportar la biblia:
 * 1) posición en el libreto (etiqueta de cue), 2) orden de escena,
 * 3) número del identificador, 4) identificador.
 */
export function orderCues(
  cues: Cue[],
  labels: ScriptLabel[],
  production?: Pick<Production, "scenes"> | null,
): Cue[] {
  const scriptPositionByCueId = new Map<string, number>();
  labels.forEach((label, index) => {
    if (label.category === "cue" && label.cueId) {
      scriptPositionByCueId.set(label.cueId, index);
    }
  });

  const scenePosition = new Map(
    production?.scenes.map((scene, index) => [`${scene.act}\u0000${scene.number}`, index]) ?? [],
  );
  const getScenePosition = (cue: Cue) =>
    scenePosition.get(`${cue.act}\u0000${cue.scene}`) ?? Number.MAX_SAFE_INTEGER;

  return [...cues].sort((first, second) => {
    const firstScriptPosition = scriptPositionByCueId.get(first.id);
    const secondScriptPosition = scriptPositionByCueId.get(second.id);
    if (firstScriptPosition !== undefined && secondScriptPosition !== undefined) {
      return firstScriptPosition - secondScriptPosition;
    }

    const sceneDifference = getScenePosition(first) - getScenePosition(second);
    if (sceneDifference !== 0) return sceneDifference;
    if (firstScriptPosition !== undefined) return -1;
    if (secondScriptPosition !== undefined) return 1;

    return (
      getCueNumber(first.identifier) - getCueNumber(second.identifier) ||
      first.identifier.localeCompare(second.identifier)
    );
  });
}

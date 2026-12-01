"use client";

import { useEffect, useState } from "react";

import { InicioPanels } from "@/components/dashboard/inicio-panels";
import { getAllCues, getPerformances, getProductions, subscribeDataChanges } from "@/lib/data-service";
import type { Cue, Performance, Production } from "@/lib/types";

export default function HomePage() {
  const [productions, setProductions] = useState<Production[]>([]);
  const [cues, setCues] = useState<Cue[]>([]);
  const [performances, setPerformances] = useState<Performance[]>([]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const [nextProductions, nextCues, nextPerformances] = await Promise.all([
          getProductions(), getAllCues(), getPerformances(),
        ]);
        if (!active) return;
        setProductions(nextProductions);
        setCues(nextCues);
        setPerformances(nextPerformances);
      } catch (error) {
        console.error(error);
      }
    };
    void load();
    const unsubscribe = subscribeDataChanges(() => { void load(); });
    return () => { active = false; unsubscribe(); };
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs uppercase tracking-[0.2em] text-slate-400">General</p>
        <h1 className="mt-2 text-2xl font-semibold text-white">Inicio</h1>
        <p className="mt-1 text-sm text-slate-400">
          Proyectos, cues, funciones y documentación del teatro.
        </p>
      </div>

      <InicioPanels productions={productions} cues={cues} performances={performances} />
    </div>
  );
}

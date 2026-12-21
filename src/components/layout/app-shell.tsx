"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogOut, Moon, SunMedium, Theater } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { logoutAction } from "@/lib/auth/actions";
import { DEFAULT_DANCE_PREFERENCES } from "@/lib/dance/preferences";
import { getDancePreferences, getProductions, subscribeDataChanges } from "@/lib/data-service";
import { loadPreparedPerformance } from "@/lib/offline-sync";
import { navigationGroups } from "@/lib/navigation";
import { cn } from "@/lib/utils";
import type { Production } from "@/lib/types";
import { useUiStore } from "@/store/ui-store";

const FONT_SCALE_FACTORS = {
  normal: "1",
  grande: "1.25",
  "muy-grande": "1.5",
} as const;

const THEME_STORAGE_KEY = "regiduria:theme";

function applyThemeToDocument(isDark: boolean) {
  const theme = isDark ? "dark" : "light";
  document.documentElement.setAttribute("data-theme", theme);
  document.documentElement.classList.toggle("dark", isDark);
}

function storeThemePreference(isDark: boolean) {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, isDark ? "dark" : "light");
  } catch {
    // Storage unavailable: the theme still applies for this visit.
  }
}

type AuthUser = { id: string; email: string; username: string };

export function AppShell({ children, user }: { children: React.ReactNode; user: AuthUser }) {
  const pathname = usePathname();
  const {
    isDark,
    toggleTheme,
    selectedProjectId,
    setSelectedProjectId,
    isProductionSelectionLocked,
    dancePreferences,
    setDancePreferences,
  } = useUiStore();
  const [productions, setProductions] = useState<Production[]>([]);
  const [isProductionsLoading, setIsProductionsLoading] = useState(true);
  const [productionLoadError, setProductionLoadError] = useState<string | null>(null);
  const skipNextThemeSyncRef = useRef(true);
  const preferencesRequestRef = useRef<Promise<void> | null>(null);

  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    } catch {
      // Storage unavailable: fall back to the system preference.
    }
    const prefersLight = window.matchMedia?.("(prefers-color-scheme: light)").matches ?? false;
    const nextIsDark = saved === "light" ? false : saved === "dark" ? true : !prefersLight;
    if (nextIsDark !== useUiStore.getState().isDark) {
      useUiStore.getState().setTheme(nextIsDark);
    }
    applyThemeToDocument(nextIsDark);
  }, []);

  useEffect(() => {
    // The mount effect above already applied the stored preference.
    if (skipNextThemeSyncRef.current) {
      skipNextThemeSyncRef.current = false;
      return;
    }
    applyThemeToDocument(isDark);
  }, [isDark]);

  useEffect(() => {
    if (useUiStore.getState().dancePreferences !== null || preferencesRequestRef.current) return;
    preferencesRequestRef.current = getDancePreferences()
      .then((stored) => {
        if (stored && useUiStore.getState().dancePreferences === null) {
          setDancePreferences(stored);
        }
      })
      .catch(async (error: unknown) => {
        console.error(error);
        // Sin red, las preferencias salen del paquete preparado del modo función.
        const productionId = useUiStore.getState().selectedProjectId;
        if (!productionId || useUiStore.getState().dancePreferences !== null) return;
        const bundle = await loadPreparedPerformance(productionId);
        if (bundle?.dancePreferences) setDancePreferences(bundle.dancePreferences);
      })
      .finally(() => {
        preferencesRequestRef.current = null;
      });
  }, [setDancePreferences]);

  useEffect(() => {
    const preferences = dancePreferences ?? DEFAULT_DANCE_PREFERENCES;
    const root = document.documentElement;
    root.style.setProperty("--dance-font-scale", FONT_SCALE_FACTORS[preferences.fontScale]);
    root.setAttribute("data-dance-contrast", preferences.highContrast ? "high" : "normal");
    return () => {
      root.style.removeProperty("--dance-font-scale");
      root.removeAttribute("data-dance-contrast");
    };
  }, [dancePreferences]);

  useEffect(() => {
    const savedProjectId = window.localStorage.getItem("regiduria:active-project") ?? "";
    useUiStore.getState().setSelectedProjectId(savedProjectId);

    let active = true;
    const load = async () => {
      try {
        const nextProductions = await getProductions();
        if (!active) return;
        setProductions(nextProductions);
        setIsProductionsLoading(false);
        setProductionLoadError(null);

        const currentProjectId = useUiStore.getState().selectedProjectId;
        const selectedProject =
          nextProductions.find((production) => production.id === currentProjectId) ??
          nextProductions[0];
        const nextProjectId = selectedProject?.id ?? "";
        if (nextProjectId !== currentProjectId) {
          useUiStore.getState().setSelectedProjectId(nextProjectId);
        }
      } catch (error) {
        console.error(error);
        if (!active) return;
        setIsProductionsLoading(false);
        setProductionLoadError("No se pudieron cargar las producciones.");
      }
    };

    void load();
    const unsubscribe = subscribeDataChanges(() => { void load(); });
    return () => { active = false; unsubscribe(); };
  }, []);

  const selectedProduction = productions.find((production) => production.id === selectedProjectId);
  const isDanceProject = selectedProduction?.mode === "dance";
  const visibleNavigationGroups = navigationGroups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => !item.danceOnly || isDanceProject),
    }))
    .filter((group) => group.items.length > 0);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="sticky top-0 z-20 border-b border-slate-800 bg-slate-950/85 backdrop-blur-xl">
        <div className="mx-auto max-w-7xl px-4 py-4 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <div className="rounded-xl bg-cyan-500/15 p-2 text-cyan-300">
                <Theater className="h-5 w-5" />
              </div>
              <div>
                <p className="text-xs uppercase tracking-[0.2em] text-slate-400">Producción</p>
                <h1 className="text-lg font-semibold text-white">Regiduría</h1>
              </div>
            </div>

            <div className="flex w-full items-center justify-end gap-3 sm:w-auto">
              <label className="min-w-0 flex-1 space-y-1 sm:w-56 sm:flex-none">
                <span className="block text-xs text-slate-400">Producción</span>
                <select
                  aria-label="Producción"
                  value={selectedProjectId}
                  disabled={
                    isProductionsLoading ||
                    productions.length === 0 ||
                    Boolean(productionLoadError) ||
                    isProductionSelectionLocked
                  }
                  title={
                    isProductionSelectionLocked
                      ? "No se puede cambiar de producción durante una función en curso o en pausa."
                      : productionLoadError ?? undefined
                  }
                  onChange={(event) => setSelectedProjectId(event.target.value)}
                  className="min-h-10 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {productionLoadError ? (
                    <option value="">Error al cargar producciones</option>
                  ) : isProductionsLoading && productions.length === 0 ? (
                    <option value="">Cargando producciones…</option>
                  ) : productions.length === 0 ? (
                    <option value="">No hay proyectos</option>
                  ) : (
                    productions.map((production) => (
                      <option key={production.id} value={production.id}>
                        {production.title}
                        {production.access?.role === "department"
                          ? ` · ${production.access.department}`
                          : ""}
                      </option>
                    ))
                  )}
                </select>
              </label>
              <Button
                type="button"
                aria-label={isDark ? "Cambiar a modo día" : "Cambiar a modo noche"}
                title={isDark ? "Cambiar a modo día" : "Cambiar a modo noche"}
                onClick={() => {
                  storeThemePreference(!isDark);
                  toggleTheme();
                }}
                className={cn(
                  "h-10 w-10 shrink-0 rounded-full border-slate-700 bg-slate-900 p-0 text-slate-200",
                  isDark ? "text-amber-300" : "text-slate-200",
                )}
              >
                {isDark ? <SunMedium className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </Button>
              <form action={logoutAction}>
                <Button
                  type="submit"
                  aria-label={`Cerrar sesión de ${user.username}`}
                  title={`Cerrar sesión (${user.username})`}
                  className="h-10 shrink-0 rounded-full border-slate-700 bg-slate-900 px-3 text-slate-200"
                >
                  <LogOut className="h-4 w-4" />
                  <span className="hidden sm:inline">Salir</span>
                </Button>
              </form>
            </div>
          </div>
        </div>

        <div className="border-t border-slate-800">
          <div className="mx-auto hidden max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6 md:flex lg:px-8">
            <nav aria-label="Navegación principal" className="flex flex-wrap items-center gap-x-5 gap-y-3">
              {visibleNavigationGroups.map((group) => (
                <div key={group.label} className="flex items-center gap-3">
                  <span className="text-[10px] font-semibold text-slate-500">{group.label}</span>
                  <div className="flex flex-wrap items-center gap-2">
                    {group.items.map((item) => (
                      <Link
                        key={item.href}
                        href={item.href}
                        aria-current={pathname === item.href ? "page" : undefined}
                        className={cn(
                          "shrink-0 rounded-full border px-3 py-2 text-sm transition hover:border-slate-600 hover:bg-slate-800 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300",
                          pathname === item.href
                            ? "border-cyan-400/40 bg-cyan-500/10 text-cyan-100"
                            : "border-slate-800 bg-slate-900 text-slate-300",
                        )}
                      >
                        {item.label}
                      </Link>
                    ))}
                  </div>
                </div>
              ))}
            </nav>
            <div className="hidden shrink-0 items-center gap-2 rounded-full border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs text-slate-300 lg:flex">
              <span className="text-cyan-300">{user.username}</span>
              <span className="text-slate-400">·</span>
              <span>Sesión activa</span>
            </div>
          </div>
          <nav aria-label="Navegación principal" className="mx-auto flex max-w-7xl gap-5 overflow-x-auto px-4 py-3 sm:px-6 md:hidden">
            {visibleNavigationGroups.map((group) => (
              <div key={group.label} className="shrink-0">
                <p className="mb-1 text-[10px] font-semibold text-slate-500">{group.label}</p>
                <div className="flex gap-2">
                  {group.items.map((item) => (
                    <Link
                      key={item.href}
                      href={item.href}
                      aria-current={pathname === item.href ? "page" : undefined}
                      className={cn(
                        "shrink-0 rounded-full border px-3 py-2 text-xs hover:border-slate-500 hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300",
                        pathname === item.href
                          ? "border-cyan-400/40 bg-cyan-500/10 text-cyan-100"
                          : "border-slate-700 bg-slate-900 text-slate-300",
                      )}
                    >
                      {item.label}
                    </Link>
                  ))}
                </div>
              </div>
            ))}
          </nav>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        <main>{children}</main>
      </div>
    </div>
  );
}

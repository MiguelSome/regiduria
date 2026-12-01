"use client";

import mammoth from "mammoth";
import { FilePlus2, LoaderCircle, Printer, Save } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { savePerformance } from "@/lib/data-service";
import {
  buildAutomaticReportFields,
  fillReportTemplate,
  REPORT_FIELDS,
  REPORT_SECTIONS,
} from "@/lib/reports/report-fields";
import type { Incident, Performance, Production } from "@/lib/types";

const TEMPLATE_URL = "/plantillas/reportes/REPORTE_FUNCION_PLANTILLA.docx";
let templateHtmlPromise: Promise<string> | null = null;

function loadTemplateHtml(): Promise<string> {
  if (!templateHtmlPromise) {
    templateHtmlPromise = fetch(TEMPLATE_URL)
      .then((response) => {
        if (!response.ok) throw new Error("No se pudo cargar la plantilla de reporte.");
        return response.arrayBuffer();
      })
      .then(async (arrayBuffer) => {
        const result = await mammoth.convertToHtml({ arrayBuffer });
        return result.value;
      })
      .catch((error: unknown) => {
        templateHtmlPromise = null;
        throw error;
      });
  }
  return templateHtmlPromise;
}

const inputClass =
  "w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none placeholder:text-slate-500 focus-visible:ring-2 focus-visible:ring-cyan-400";

export interface ReportCreatorProps {
  performance: Performance;
  production?: Production;
  performances: Performance[];
  incidents: Incident[];
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
}

export function ReportCreator({
  performance,
  production,
  performances,
  incidents,
  isOpen,
  onOpenChange,
}: ReportCreatorProps) {
  const automaticValues = useMemo(
    () => buildAutomaticReportFields({ performance, production, performances, incidents }),
    [performance, production, performances, incidents],
  );
  const [values, setValues] = useState<Record<string, string>>(() => ({
    ...automaticValues,
    ...(performance.reportFields ?? {}),
  }));
  const [generatedHtml, setGeneratedHtml] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [shouldPrint, setShouldPrint] = useState(false);

  useEffect(() => {
    if (!shouldPrint || !generatedHtml) return;
    const timer = window.setTimeout(() => {
      window.print();
      setShouldPrint(false);
    }, 80);
    return () => window.clearTimeout(timer);
  }, [shouldPrint, generatedHtml]);

  const updateValue = (key: string, value: string) => {
    setValues((current) => ({ ...current, [key]: value }));
    setGeneratedHtml(null);
    setStatus(null);
  };

  const handleSave = async () => {
    setIsSaving(true);
    setError(null);
    try {
      await savePerformance({ ...performance, reportFields: values });
      setStatus("Borrador guardado. Podrás retomarlo desde esta misma función.");
    } catch {
      setError("No se pudo guardar el borrador del reporte.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleGenerate = async () => {
    setIsGenerating(true);
    setError(null);
    try {
      const template = await loadTemplateHtml();
      setGeneratedHtml(fillReportTemplate(template, values));
      setShouldPrint(true);
    } catch {
      setError("No se pudo generar el PDF. Comprueba que la plantilla esté disponible.");
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <>
      <Button
        type="button"
        aria-expanded={isOpen}
        aria-controls={`reporte-formulario-${performance.id}`}
        onClick={() => onOpenChange(!isOpen)}
        className="border-cyan-700 bg-cyan-950/40 text-cyan-200"
      >
        <FilePlus2 className="mr-2 h-4 w-4" />
        {performance.reportFields ? "Editar reporte" : "Crear reporte"}
      </Button>

      <div
        id={`reporte-formulario-${performance.id}`}
        hidden={!isOpen}
        className="mt-4 space-y-5 rounded-xl border border-slate-800 bg-slate-950/60 p-4"
      >
        <div>
          <h3 className="text-base font-semibold text-white">Reporte de función</h3>
          <p className="mt-1 text-sm text-slate-400">
            Los campos marcados como automáticos se rellenan con los datos registrados. Puedes cambiarlos
            antes de generar el PDF.
          </p>
        </div>

        {error && (
          <p role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-200">
            {error}
          </p>
        )}
        {status && (
          <p role="status" className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-200">
            {status}
          </p>
        )}

        {REPORT_SECTIONS.map((section) => (
          <fieldset key={section.id} className="space-y-3 rounded-lg border border-slate-800 p-3">
            <legend className="px-1 text-xs font-semibold uppercase tracking-[0.15em] text-cyan-300">
              {section.label}
            </legend>
            <div className="grid gap-3 md:grid-cols-2">
              {REPORT_FIELDS.filter((field) => field.section === section.id).map((field) => (
                <div key={field.key} className={field.multiline ? "md:col-span-2" : undefined}>
                  <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                    <label htmlFor={`${performance.id}-${field.key}`} className="text-sm text-slate-300">
                      {field.label}
                    </label>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] uppercase tracking-[0.1em] ${
                        field.source === "manual"
                          ? "border-slate-700 bg-slate-900 text-slate-400"
                          : "border-cyan-500/30 bg-cyan-500/10 text-cyan-300"
                      }`}
                    >
                      {field.source === "manual"
                        ? "Manual"
                        : field.source === "mixed"
                          ? "Auto + editable"
                          : "Automático"}
                    </span>
                  </div>
                  {field.multiline ? (
                    <textarea
                      id={`${performance.id}-${field.key}`}
                      rows={3}
                      value={values[field.key] ?? ""}
                      onChange={(event) => updateValue(field.key, event.target.value)}
                      className={inputClass}
                    />
                  ) : (
                    <input
                      id={`${performance.id}-${field.key}`}
                      value={values[field.key] ?? ""}
                      onChange={(event) => updateValue(field.key, event.target.value)}
                      className={inputClass}
                    />
                  )}
                </div>
              ))}
            </div>
          </fieldset>
        ))}

        <div className="flex flex-wrap items-center gap-3 border-t border-slate-800 pt-4">
          <Button type="button" onClick={() => void handleSave()} disabled={isSaving}>
            <Save className="mr-2 h-4 w-4" />
            {isSaving ? "Guardando…" : "Guardar borrador"}
          </Button>
          <Button
            type="button"
            onClick={() => void handleGenerate()}
            disabled={isGenerating}
            className="border-cyan-700 bg-cyan-950/40 text-cyan-200"
          >
            {isGenerating ? (
              <LoaderCircle className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Printer className="mr-2 h-4 w-4" />
            )}
            {isGenerating ? "Preparando…" : "Generar PDF"}
          </Button>
          <p className="text-xs text-slate-500">
            Se abrirá la impresión del navegador; elige «Guardar como PDF».
          </p>
        </div>
      </div>

      {generatedHtml && (
        <div
          id="print-sheet"
          className="reporte-word"
          dangerouslySetInnerHTML={{ __html: generatedHtml }}
        />
      )}
    </>
  );
}

export default ReportCreator;

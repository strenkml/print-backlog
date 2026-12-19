"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Link2, Paperclip, Table2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Controller, useForm, useWatch } from "react-hook-form";
import { MarkdownEditor } from "@/components/markdown-editor";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { emptyPrintInput } from "@/lib/print-form-values";
import { uploadFiles } from "@/lib/upload";
import { type PrintInput, PRIORITIES, printInputSchema } from "@/lib/schemas/print";
import type { ActionResult } from "@/server/action-result";
import { MaterialPicker } from "./material-picker";
import { TableEditor } from "./table-editor";

export type PrintFormOptions = {
  labels: { id: string; name: string; color: string }[];
  printers: { id: string; name: string }[];
  /** People an admin can file the print under (not including themselves). Create form only. */
  owners?: { id: string; name: string }[];
  /** Columns an admin can start a print in (create form only). `starts` marks the default. */
  columns?: { id: string; name: string; starts: boolean }[];
};

const selectClass = "h-9 w-full rounded-md border border-zinc-300 bg-card px-2 text-sm";

function Field({ label, htmlFor, error, hint, children }: { label: string; htmlFor: string; error?: string; hint?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <label htmlFor={htmlFor} className="text-sm font-medium">
        {label}
      </label>
      {children}
      {hint && <p className="text-xs text-zinc-500">{hint}</p>}
      {error && (
        <p role="alert" className="text-xs text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}

const isOnshape = (url: string) => {
  try {
    const host = new URL(url).hostname;
    return host === "onshape.com" || host.endsWith(".onshape.com");
  } catch {
    return false;
  }
};

export function PrintForm({
  mode,
  isAdmin,
  initial,
  options,
  isDraft = false,
  onSubmit,
}: {
  mode: "create" | "edit";
  isAdmin: boolean;
  initial?: PrintInput;
  options: PrintFormOptions;
  /** Editing a draft that has not been filed yet. */
  isDraft?: boolean;
  /** `draft: true` keeps it off the board. When editing a draft, `draft: false` files it. Must be a server action. */
  onSubmit: (values: PrintInput, draft: boolean) => Promise<ActionResult<{ id: string }>>;
}) {
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);
  const [staged, setStaged] = useState<File[]>([]);
  const defaults = initial ?? emptyPrintInput();
  const [showTable, setShowTable] = useState(defaults.tableColumns.length > 0 || defaults.tableRows.length > 0);
  const [confirmRemoveTable, setConfirmRemoveTable] = useState(false);

  const {
    register,
    handleSubmit,
    control,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<PrintInput>({ resolver: zodResolver(printInputSchema), defaultValues: defaults });

  const sourceUrl = useWatch({ control, name: "sourceUrl" }) ?? "";
  const material = useWatch({ control, name: "material" });
  const tableColumns = useWatch({ control, name: "tableColumns" });
  const tableRows = useWatch({ control, name: "tableRows" });
  const tableTotal = tableRows.reduce((n, r) => n + r.qty, 0);
  const optionalNumber = { setValueAs: (v: unknown) => (v === "" || v == null ? null : Number(v)) };

  function removeTable() {
    setValue("tableColumns", [], { shouldDirty: true });
    setValue("tableRows", [], { shouldDirty: true });
    setConfirmRemoveTable(false);
    setShowTable(false);
  }

  async function submit(values: PrintInput, draft: boolean) {
    setServerError(null);
    const res = await onSubmit(values, draft);
    if (!res.ok) return setServerError(res.error);
    if (staged.length > 0) {
      const failures = await uploadFiles(res.data.id, staged);
      if (failures.length > 0) toast.error(`Print saved, but some files failed: ${failures.join("; ")}`);
    }
    if (draft) {
      toast.success("Draft saved");
      router.push("/drafts");
    } else {
      router.push(`/prints/${res.data.id}`);
    }
    router.refresh();
  }

  return (
    <form onSubmit={handleSubmit((v) => submit(v, false))} className="mx-auto max-w-3xl space-y-6" noValidate>
      <Field label="Title" htmlFor="title" error={errors.title?.message}>
        <Input id="title" autoFocus {...register("title")} />
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Link" htmlFor="sourceUrl" error={errors.sourceUrl?.message} hint="Onshape, Printables, or anywhere the model lives">
          <div className="relative">
            <Input id="sourceUrl" inputMode="url" className={isOnshape(sourceUrl) ? "pl-8" : undefined} {...register("sourceUrl")} />
            {isOnshape(sourceUrl) && (
              <span title="Onshape" className="absolute left-2 top-2 text-zinc-500">
                <Link2 className="size-4" />
              </span>
            )}
          </div>
        </Field>
        <Field label="Onshape location (document › part studio › part)" htmlFor="onshapeLocation" error={errors.onshapeLocation?.message} hint="If there is no link, say where to find it">
          <Input id="onshapeLocation" {...register("onshapeLocation")} />
        </Field>
      </div>

      <Field label="Description" htmlFor="description" error={errors.description?.message}>
        <Controller
          control={control}
          name="description"
          render={({ field }) => <MarkdownEditor id="description" value={field.value ?? ""} onChange={field.onChange} />}
        />
      </Field>

      <Controller
        control={control}
        name="material"
        render={({ field }) => <MaterialPicker value={field.value} onChange={field.onChange} />}
      />
      {material === "other" && (
        <Field label="Describe the material" htmlFor="materialOther" error={errors.materialOther?.message}>
          <Input id="materialOther" {...register("materialOther")} />
        </Field>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Color" htmlFor="color" error={errors.color?.message}>
          <Input id="color" {...register("color")} />
          <label className="mt-1 flex items-center gap-2 text-sm">
            <input type="checkbox" {...register("colorAnyOk")} /> Any color is fine
          </label>
        </Field>
        <Field label="Quantity" htmlFor="quantity" error={errors.quantity?.message} hint={tableRows.length > 0 ? "Total comes from the table below" : undefined}>
          {tableRows.length > 0 ? (
            <Input key="quantity-total" id="quantity" type="number" disabled value={tableTotal} readOnly />
          ) : (
            <Input key="quantity-input" id="quantity" type="number" min={1} max={999} {...register("quantity", { valueAsNumber: true })} />
          )}
        </Field>
      </div>

      <section className="space-y-2">
        {!showTable ? (
          <Button type="button" variant="outline" size="sm" onClick={() => setShowTable(true)}>
            <Table2 className="size-4" /> Need multiple sizes? Use a table
          </Button>
        ) : (
          <>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-medium">Sizes</h3>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => (tableRows.length > 0 || tableColumns.length > 0 ? setConfirmRemoveTable(true) : removeTable())}
              >
                <X className="size-4" /> Remove table
              </Button>
            </div>
            {confirmRemoveTable && (
              <div role="alert" className="flex flex-wrap items-center gap-2 rounded border border-amber-300 bg-amber-50 p-2 text-sm">
                <span>Remove the table and its {tableRows.length} {tableRows.length === 1 ? "row" : "rows"}? Quantity goes back to a single number.</span>
                <Button type="button" size="sm" variant="destructive" onClick={removeTable}>
                  Remove table
                </Button>
                <Button type="button" size="sm" variant="outline" onClick={() => setConfirmRemoveTable(false)}>
                  Keep it
                </Button>
              </div>
            )}
            <TableEditor
              value={{ columns: tableColumns, rows: tableRows }}
              canEditPrinted={isAdmin && mode === "edit" && !isDraft}
              onChange={({ columns, rows }) => {
                setValue("tableColumns", columns, { shouldDirty: true });
                setValue("tableRows", rows, { shouldDirty: true });
              }}
            />
            {(errors.tableColumns || errors.tableRows) && (
              <p role="alert" className="text-xs text-red-600">
                {errors.tableColumns?.message ?? "Check the table: quantities must be whole numbers from 1 to 999."}
              </p>
            )}
          </>
        )}
      </section>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Priority" htmlFor="priority">
          <select id="priority" className={selectClass} {...register("priority")}>
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {p[0].toUpperCase() + p.slice(1)}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Need by" htmlFor="needBy" error={errors.needBy?.message}>
          <Input id="needBy" type="date" {...register("needBy")} />
        </Field>
      </div>

      {options.labels.length > 0 && (
        <Controller
          control={control}
          name="labelIds"
          render={({ field }) => (
            <fieldset>
              <legend className="mb-1 text-sm font-medium">Labels</legend>
              <div className="flex flex-wrap gap-3">
                {options.labels.map((l) => (
                  <label key={l.id} className="flex items-center gap-1.5 text-sm">
                    <input
                      type="checkbox"
                      checked={field.value.includes(l.id)}
                      onChange={(e) =>
                        field.onChange(e.target.checked ? [...field.value, l.id] : field.value.filter((x) => x !== l.id))
                      }
                    />
                    {l.name}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
        />
      )}

      {isAdmin && (mode === "create" || isDraft) && ((options.owners?.length ?? 0) > 0 || (options.columns?.length ?? 0) > 0) && (
        <section className="grid gap-4 sm:grid-cols-2">
          {options.owners && options.owners.length > 0 && (
            <Field label="Owner" htmlFor="requesterId" hint="Who this print is for. They see it on their board and hear about comments and questions.">
              <select id="requesterId" className={selectClass} {...register("requesterId", { setValueAs: (v) => v || null })}>
                {mode === "create" && <option value="">Me</option>}
                {options.owners.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </Field>
          )}
          {options.columns && options.columns.length > 0 && (
            <Field label="Column" htmlFor="columnId" hint="Where it lands on the board.">
              <select id="columnId" className={selectClass} {...register("columnId", { setValueAs: (v) => v || null })}>
                {mode === "create" && <option value="">Default ({options.columns.find((c) => c.starts)?.name ?? options.columns[0].name})</option>}
                {options.columns.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </Field>
          )}
        </section>
      )}

      {isAdmin && (
        <section className="grid gap-4 rounded-md border border-dashed border-zinc-300 p-3 sm:grid-cols-3">
          <Field label="Printer" htmlFor="printerId">
            <select id="printerId" className={selectClass} {...register("printerId", { setValueAs: (v) => v || null })}>
              <option value="">Not assigned</option>
              {options.printers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Estimated time (minutes)" htmlFor="estMinutes" error={errors.estMinutes?.message}>
            <Input id="estMinutes" type="number" min={0} {...register("estMinutes", optionalNumber)} />
          </Field>
          <Field label="Estimated filament (grams)" htmlFor="estGrams" error={errors.estGrams?.message}>
            <Input id="estGrams" type="number" min={0} {...register("estGrams", optionalNumber)} />
          </Field>
        </section>
      )}

      {mode === "create" && (
        <section className="space-y-2">
          <label htmlFor="attachments" className="flex items-center gap-1.5 text-sm font-medium">
            <Paperclip className="size-4" /> Photos and model files
          </label>
          <input
            id="attachments"
            aria-label="Add files"
            type="file"
            multiple
            accept=".png,.jpg,.jpeg,.webp,.gif,.stl,.3mf,.step,.stp,.obj,.f3d"
            className="block text-sm"
            onChange={(e) => {
              const picked = Array.from(e.target.files ?? []);
              setStaged((prev) => [...prev, ...picked]);
              e.target.value = "";
            }}
          />
          {staged.length > 0 && (
            <ul className="space-y-1 text-sm">
              {staged.map((f, i) => (
                <li key={`${f.name}-${i}`} className="flex items-center gap-2">
                  <span className="truncate">{f.name}</span>
                  <button
                    type="button"
                    aria-label={`Remove ${f.name}`}
                    className="text-zinc-500 hover:text-red-600"
                    onClick={() => setStaged((prev) => prev.filter((_, j) => j !== i))}
                  >
                    <X className="size-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="text-xs text-zinc-500">PNG, JPG, WebP, GIF, STL, 3MF, STEP, OBJ or F3D, up to 50 MB each.</p>
        </section>
      )}

      {serverError && (
        <p role="alert" className="text-sm text-red-600">
          {serverError}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={isSubmitting}>
          {mode === "create" ? "Create print" : isDraft ? "Publish" : "Save changes"}
        </Button>
        {(mode === "create" || isDraft) && (
          <Button type="button" variant="outline" disabled={isSubmitting} onClick={handleSubmit((v) => submit(v, true))}>
            Save draft
          </Button>
        )}
        <Button type="button" variant="ghost" onClick={() => router.back()}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

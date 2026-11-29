import { db } from "./db.js";
import type { ToolDef } from "./llm/index.js";

export const toolDefs: ToolDef[] = [
  {
    name: "buscar_proveedor",
    description: "Find a supplier by id. Returns whether it exists and is active.",
    parameters: {
      type: "object",
      properties: { proveedor_id: { type: "string" } },
      required: ["proveedor_id"],
    },
  },
  {
    name: "buscar_orden_compra",
    description: "Find a purchase order by id. Returns supplier, amount, currency and status.",
    parameters: {
      type: "object",
      properties: { orden_compra_id: { type: "string" } },
      required: ["orden_compra_id"],
    },
  },
  {
    name: "verificar_duplicado",
    description: "Check if an invoice number was already processed for a supplier.",
    parameters: {
      type: "object",
      properties: { numero: { type: "string" }, proveedor_id: { type: "string" } },
      required: ["numero", "proveedor_id"],
    },
  },
  {
    name: "comparar_montos",
    description: "Deterministically compare invoice amount/currency against the PO (1% tolerance).",
    parameters: {
      type: "object",
      properties: {
        monto_factura: { type: "number" },
        moneda_factura: { type: "string" },
        monto_oc: { type: "number" },
        moneda_oc: { type: "string" },
      },
      required: ["monto_factura", "moneda_factura", "monto_oc", "moneda_oc"],
    },
  },
];

type Args = Record<string, unknown>;

const handlers: Record<string, (a: Args) => unknown> = {
  buscar_proveedor: (a) => {
    const row = db.prepare("SELECT id, nombre, activo FROM proveedores WHERE id = ?")
      .get(String(a.proveedor_id));
    return row ? { encontrado: true, id: row.id, nombre: row.nombre, activo: row.activo === 1 }
               : { encontrado: false };
  },
  buscar_orden_compra: (a) => {
    const row = db.prepare("SELECT * FROM ordenes_compra WHERE id = ?")
      .get(String(a.orden_compra_id));
    return row ? { encontrado: true, ...row } : { encontrado: false };
  },
  verificar_duplicado: (a) => {
    const row = db.prepare("SELECT 1 FROM facturas_procesadas WHERE numero = ? AND proveedor_id = ?")
      .get(String(a.numero), String(a.proveedor_id));
    return { duplicado: !!row };
  },
  comparar_montos: (a) => {
    const mf = Number(a.monto_factura);
    const mo = Number(a.monto_oc);
    const mismaMoneda = String(a.moneda_factura) === String(a.moneda_oc);
    const diferenciaPct = Math.round((Math.abs(mf - mo) / mo) * 10000) / 100;
    return { misma_moneda: mismaMoneda, diferencia_pct: diferenciaPct,
             dentro_tolerancia: mismaMoneda && diferenciaPct <= 1 };
  },
};

export function executeTool(name: string, args: Args): unknown {
  const handler = handlers[name];
  if (!handler) return { error: `Unknown tool: ${name}` };
  try {
    return handler(args);
  } catch (err) {
    return { error: err instanceof Error ? err.message : String(err) };
  }
}
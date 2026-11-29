import "dotenv/config";
import cors from "cors";
import express, { type ErrorRequestHandler } from "express";
import { z } from "zod";
import { reviewInvoice, type Factura } from "./agent.js";
import { db } from "./db.js";

const facturaSchema = z.object({
  numero: z.string(),
  proveedor_id: z.string(),
  orden_compra: z.string().nullable(),
  monto: z.number(),
  moneda: z.string(),
}) satisfies z.ZodType<Factura>;

const decisionSchema = z.object({
  decision: z.enum(["aprobar", "rechazar"]),
});

const insertReview = db.prepare(`
  INSERT INTO revisiones (
    numero, proveedor_id, orden_compra, monto, moneda,
    decision, decision_modelo, motivo, confianza, guardrail, metrics, estado
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  RETURNING *
`);
const listReviews = db.prepare(
  "SELECT * FROM revisiones ORDER BY created_at DESC, id DESC",
);
const listPendingReviews = db.prepare(
  "SELECT * FROM revisiones WHERE estado = 'pendiente' ORDER BY created_at DESC, id DESC",
);
const findPendingReview = db.prepare(`
  SELECT 1 FROM revisiones
  WHERE numero = ? AND proveedor_id = ? AND estado = 'pendiente'
  LIMIT 1
`);
const markProcessed = db.prepare(`
  INSERT INTO facturas_procesadas (numero, proveedor_id)
  SELECT numero, proveedor_id FROM revisiones WHERE id = ?
  ON CONFLICT (numero, proveedor_id) DO NOTHING
`);
const setHumanDecision = db.prepare(`
  UPDATE revisiones SET decision_humana = ?, estado = 'final'
  WHERE id = ?
  RETURNING *
`);

function inTransaction<T>(write: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = write();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

const pendingReviewError = {
  error: "An invoice with this number and supplier ID is already pending human review.",
};

const app = express();
app.use(cors());
app.use(express.json());

app.post("/api/invoices", async (req, res) => {
  const parsed = facturaSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid invoice", issues: parsed.error.issues });
    return;
  }

  const factura = parsed.data;
  if (findPendingReview.get(factura.numero, factura.proveedor_id)) {
    res.status(409).json(pendingReviewError);
    return;
  }

  const review = await reviewInvoice(factura);
  const estado = review.decision === "revision_humana" ? "pendiente" : "final";
  const row = inTransaction(() => {
    // A concurrent submission may have created a pending review while the agent ran.
    if (findPendingReview.get(factura.numero, factura.proveedor_id)) return null;

    const saved = insertReview.get(
      factura.numero, factura.proveedor_id, factura.orden_compra, factura.monto,
      factura.moneda, review.decision, review.decision_modelo, review.motivo,
      review.confianza, review.guardrail, JSON.stringify(review.metrics), estado,
    )!;
    if (review.decision === "aprobar") markProcessed.run(saved.id!);
    return saved;
  });
  if (row === null) {
    res.status(409).json(pendingReviewError);
    return;
  }
  res.status(201).json(row);
});

app.get("/api/invoices", (_req, res) => {
  res.json(listReviews.all());
});

app.get("/api/review-queue", (_req, res) => {
  res.json(listPendingReviews.all());
});

app.post("/api/invoices/:id/decision", (req, res) => {
  const id = Number(req.params.id);
  const parsed = decisionSchema.safeParse(req.body);
  if (!/^\d+$/.test(req.params.id) || !Number.isSafeInteger(id) || id < 1) {
    res.status(400).json({ error: "Invalid invoice ID" });
    return;
  }
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid decision", issues: parsed.error.issues });
    return;
  }

  const decision = parsed.data.decision;
  const row = inTransaction(() => {
    const updated = setHumanDecision.get(decision, id);
    if (updated && decision === "aprobar") markProcessed.run(id);
    return updated;
  });
  if (!row) {
    res.status(404).json({ error: "Invoice review not found" });
    return;
  }
  res.json(row);
});

const handleError: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }
  const status = error.status;
  if (Number.isInteger(status) && status >= 400 && status < 500 && error.expose) {
    res.status(status).json({ error: "Invalid request" });
    return;
  }
  console.error(error);
  res.status(500).json({ error: "Internal server error" });
};
app.use(handleError);

app.listen(3001, () => console.log("Invoice API listening on port 3001."));

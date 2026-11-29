export interface Invoice {
  numero: string;
  proveedor_id: string;
  orden_compra: string | null;
  monto: number;
  moneda: string;
}

export type HumanDecision = "aprobar" | "rechazar";
export type Decision = HumanDecision | "revision_humana";

export interface Metrics {
  input_tokens: number;
  output_tokens: number;
  cost_usd: number;
  latency_ms: number;
  tools_used: string[];
}

interface ReviewRow extends Invoice {
  id: number;
  decision: Decision;
  decision_humana: HumanDecision | null;
  motivo: string;
  confianza: number | null;
  guardrail: string | null;
  metrics: string;
  created_at: string;
}

export type Review = Omit<ReviewRow, "metrics"> & { metrics: Metrics | null };

function parseReview(row: ReviewRow): Review {
  try {
    return { ...row, metrics: JSON.parse(row.metrics) as Metrics | null };
  } catch {
    return { ...row, metrics: null };
  }
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`http://localhost:3001/api/${path}`, options);
  } catch (error) {
    if (options?.signal?.aborted) throw error;
    throw new Error("Cannot connect to the invoice API on localhost:3001.");
  }

  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const message = typeof body?.error === "string" ? body.error : "Request failed";
    throw new Error(`${message} (HTTP ${response.status}).`);
  }

  return response.json() as Promise<T>;
}

function post(body: Invoice | { decision: HumanDecision }): RequestInit {
  return {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  };
}

export async function submitInvoice(invoice: Invoice) {
  return parseReview(await request<ReviewRow>("invoices", post(invoice)));
}

export async function fetchReviews(path: "invoices" | "review-queue", signal: AbortSignal) {
  return (await request<ReviewRow[]>(path, { signal })).map(parseReview);
}

export async function decideInvoice(id: number, decision: HumanDecision) {
  await request<ReviewRow>(`invoices/${id}/decision`, post({ decision }));
}

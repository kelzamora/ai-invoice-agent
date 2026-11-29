import { useEffect, useRef, useState, type FormEvent } from "react";
import cases from "../../evals/cases.json";
import {
  decideInvoice, fetchReviews, submitInvoice,
  type Decision, type HumanDecision, type Metrics, type Review,
} from "./api";

const tabs = ["Submit invoice", "History", "Review queue"] as const;
const labels: Record<Decision, string> = {
  aprobar: "Approved",
  rechazar: "Rejected",
  revision_humana: "Human review",
};
const emptyForm = { numero: "", proveedor_id: "", orden_compra: "", monto: "", moneda: "USD" };
const fields = [
  { key: "numero", label: "Invoice number", placeholder: "F-101" },
  { key: "proveedor_id", label: "Supplier ID", placeholder: "P001" },
  { key: "orden_compra", label: "Purchase order", placeholder: "OC-1001" },
  { key: "monto", label: "Amount", placeholder: "0.00" },
  { key: "moneda", label: "Currency", placeholder: "USD" },
] as const;

const number = new Intl.NumberFormat("en");
const cost = new Intl.NumberFormat("en", {
  style: "currency", currency: "USD", maximumSignificantDigits: 6,
});
const date = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });

function formatDate(value: string) {
  const timestamp = new Date(value.includes("T") ? value : value.replace(" ", "T") + "Z");
  return Number.isNaN(timestamp.getTime()) ? value : date.format(timestamp);
}

function message(error: unknown) {
  return error instanceof Error ? error.message : "Something went wrong.";
}

function Badge({ decision }: { decision: Decision }) {
  return <span className={`badge ${decision}`}>{labels[decision]}</span>;
}

function Tools({ metrics }: { metrics: Metrics | null }) {
  if (!metrics) return <span className="muted">Metrics unavailable</span>;
  if (!metrics.tools_used.length) return <span className="muted">None</span>;
  return <ul className="tools">{metrics.tools_used.map((tool, index) => (
    <li key={`${tool}-${index}`}>{tool}</li>
  ))}</ul>;
}

function Result({ review }: { review: Review }) {
  const { metrics } = review;
  return <>
    <Badge decision={review.decision} />
    <p className="reason">{review.motivo}</p>
    <dl className="details">
      <div><dt>Confidence</dt><dd>{review.confianza == null ? "—" : `${number.format(review.confianza * 100)}%`}</dd></div>
      <div><dt>Guardrail</dt><dd>{review.guardrail ?? "None"}</dd></div>
    </dl>
    <h3>Metrics</h3>
    {metrics ? <dl className="details">
      <div><dt>Input tokens</dt><dd>{number.format(metrics.input_tokens)}</dd></div>
      <div><dt>Output tokens</dt><dd>{number.format(metrics.output_tokens)}</dd></div>
      <div><dt>Cost</dt><dd>{cost.format(metrics.cost_usd)}</dd></div>
      <div><dt>Latency</dt><dd>{number.format(metrics.latency_ms)} ms</dd></div>
    </dl> : null}
    <h3>Tools used</h3>
    <Tools metrics={metrics} />
  </>;
}

function Submit({ onSaved }: { onSaved: () => void }) {
  const [form, setForm] = useState(emptyForm);
  const [review, setReview] = useState<Review | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setReview(null);
    setSaving(true);
    try {
      setReview(await submitInvoice({
        numero: form.numero.trim(),
        proveedor_id: form.proveedor_id.trim(),
        orden_compra: form.orden_compra.trim() || null,
        monto: Number(form.monto),
        moneda: form.moneda.trim(),
      }));
      onSaved();
    } catch (error) {
      setError(message(error));
    } finally {
      setSaving(false);
    }
  }

  return <div className="submission">
    <section className="panel">
      <h2>Invoice details</h2>
      <form onSubmit={submit}>
        <fieldset disabled={saving}>
          <div className="case-picker">
            <label htmlFor="test-case">Load test case</label>
            <select id="test-case" value="" onChange={(event) => {
              const selected = cases.find(({ id }) => id === Number(event.target.value));
              if (selected) {
                const invoice = selected.factura;
                setForm({ ...invoice, orden_compra: invoice.orden_compra ?? "", monto: String(invoice.monto) });
              }
            }}>
              <option value="" disabled>Choose a test case</option>
              {cases.map(({ id, factura, regla }) => <option key={id} value={id}>{factura.numero} · {regla}</option>)}
            </select>
          </div>
          <div className="fields">
            {fields.map(({ key, label, placeholder }) => <label key={key}>
              <span>{label} {key === "orden_compra" && <span className="muted">(optional)</span>}</span>
              <input
                name={key}
                type={key === "monto" ? "number" : "text"}
                step={key === "monto" ? "any" : undefined}
                required={key !== "orden_compra"}
                placeholder={placeholder}
                value={form[key]}
                onChange={(event) => setForm({ ...form, [key]: event.target.value })}
              />
            </label>)}
          </div>
          <button className="primary" type="submit">{saving ? "Reviewing…" : "Submit invoice"}</button>
        </fieldset>
      </form>
      {error && <p className="error" role="alert">{error}</p>}
    </section>
    <section className="panel result" aria-busy={saving}>
      <h2>Review result</h2>
      {review ? <Result review={review} /> : <p className="empty" role="status">
        {saving ? "The agent is reviewing your invoice…" : "Submit an invoice to see its decision and metrics."}
      </p>}
    </section>
  </div>;
}

function History({ rows }: { rows: Review[] }) {
  return <div className="panel table-wrap">
    <table>
      <thead><tr>
        <th scope="col">Invoice</th><th scope="col">Agent decision</th><th scope="col">Human decision</th>
        <th scope="col">Cost</th><th scope="col">Date</th>
      </tr></thead>
      <tbody>{rows.map((row) => <tr key={row.id}>
        <th scope="row">{row.numero}<span className="supplier">{row.proveedor_id}</span></th>
        <td><Badge decision={row.decision} /></td>
        <td>{row.decision_humana ? <Badge decision={row.decision_humana} /> : "—"}</td>
        <td>{row.metrics ? cost.format(row.metrics.cost_usd) : "—"}</td>
        <td>{formatDate(row.created_at)}</td>
      </tr>)}</tbody>
    </table>
  </div>;
}

function QueueCard({ review, onResolved }: { review: Review; onResolved: (id: number) => void }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function decide(decision: HumanDecision) {
    setSaving(true);
    setError("");
    try {
      await decideInvoice(review.id, decision);
      onResolved(review.id);
    } catch (error) {
      setError(message(error));
    } finally {
      setSaving(false);
    }
  }

  return <article className="panel queue-card">
    <header className="card-header">
      <div><h3>{review.numero}</h3><span className="muted">{review.proveedor_id} · {number.format(review.monto)} {review.moneda}</span></div>
      <Badge decision={review.decision} />
    </header>
    <p className="reason">{review.motivo}</p>
    <h3>Tools used</h3>
    <Tools metrics={review.metrics} />
    <div className="actions">
      <button className="primary" disabled={saving} onClick={() => void decide("aprobar")}>Approve</button>
      <button className="danger" disabled={saving} onClick={() => void decide("rechazar")}>Reject</button>
      {saving && <span className="muted" role="status">Saving decision…</span>}
    </div>
    {error && <p className="error" role="alert">{error}</p>}
  </article>;
}

function ReviewList({ active, queue, revision, onResolved }: {
  active: boolean;
  queue?: boolean;
  revision: number;
  onResolved?: () => void;
}) {
  const [rows, setRows] = useState<Review[] | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const resolvedIds = useRef(new Set<number>());

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    setRows(null);
    setError("");
    fetchReviews(queue ? "review-queue" : "invoices", controller.signal).then(
      (reviews) => {
        if (!controller.signal.aborted) {
          setRows(reviews.filter(({ id }) => !resolvedIds.current.has(id)));
        }
      },
      (error: unknown) => { if (!controller.signal.aborted) setError(message(error)); },
    );
    return () => controller.abort();
  }, [active, queue, revision, attempt]);

  if (error) return <div className="panel"><p className="error" role="alert">{error}</p>
    <button className="secondary" onClick={() => setAttempt(attempt + 1)}>Retry</button>
  </div>;
  if (!rows) return <p className="panel empty" role="status">Loading {queue ? "review queue" : "invoice history"}…</p>;
  if (!rows.length) return <p className="panel empty" role="status">{queue ? "No invoices are waiting for review." : "No invoices have been reviewed yet."}</p>;
  if (!queue) return <History rows={rows} />;
  return <div className="queue">{rows.map((review) => <QueueCard key={review.id} review={review} onResolved={(id) => {
    resolvedIds.current.add(id);
    setRows((current) => current?.filter((row) => row.id !== id) ?? null);
    onResolved?.();
  }} />)}</div>;
}

export function App() {
  const [tab, setTab] = useState<(typeof tabs)[number]>("Submit invoice");
  const [submitted, setSubmitted] = useState(0);
  const [resolved, setResolved] = useState(0);

  return <>
    <header className="masthead"><div className="shell brand">
      <span className="brand-icon" aria-hidden="true">▤</span>
      <h1>Invoice Review</h1>
    </div></header>
    <main className="shell">
      <nav aria-label="Invoice workspace">
        {tabs.map((item) => <button key={item} type="button" aria-current={tab === item ? "page" : undefined} onClick={() => setTab(item)}>{item}</button>)}
      </nav>
      <div className="view" hidden={tab !== "Submit invoice"}>
        <Submit onSaved={() => setSubmitted((count) => count + 1)} />
      </div>
      <div className="view" hidden={tab !== "History"}>
        <ReviewList active={tab === "History"} revision={submitted + resolved} />
      </div>
      <div className="view" hidden={tab !== "Review queue"}>
        <ReviewList active={tab === "Review queue"} queue revision={submitted} onResolved={() => setResolved((count) => count + 1)} />
      </div>
    </main>
  </>;
}

import "dotenv/config";
import { readFileSync } from "node:fs";
import { reviewInvoice } from "./agent.js";

const cases = JSON.parse(readFileSync("evals/cases.json", "utf8"));
const id = Number(process.argv[2] ?? 1);
const c = cases.find((x: { id: number }) => x.id === id);
if (!c) throw new Error(`Case ${id} not found`);

const result = await reviewInvoice(c.factura);
console.log(JSON.stringify(result, null, 2));
console.log(`Expected: ${c.esperado} | Got: ${result.decision} | ${c.esperado === result.decision ? "OK" : "FAIL"}`);
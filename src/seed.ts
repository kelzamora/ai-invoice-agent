import { db } from "./db.js";

db.exec(`
  DROP TABLE IF EXISTS proveedores;
  DROP TABLE IF EXISTS ordenes_compra;
  DROP TABLE IF EXISTS facturas_procesadas;

  CREATE TABLE proveedores (
    id TEXT PRIMARY KEY,
    nombre TEXT NOT NULL,
    activo INTEGER NOT NULL
  );
  CREATE TABLE ordenes_compra (
    id TEXT PRIMARY KEY,
    proveedor_id TEXT NOT NULL,
    monto REAL NOT NULL,
    moneda TEXT NOT NULL,
    estado TEXT NOT NULL
  );
  CREATE TABLE facturas_procesadas (
    numero TEXT NOT NULL,
    proveedor_id TEXT NOT NULL,
    PRIMARY KEY (numero, proveedor_id)
  );
  CREATE TABLE IF NOT EXISTS revisiones (
    id INTEGER PRIMARY KEY,
    numero TEXT NOT NULL,
    proveedor_id TEXT NOT NULL,
    orden_compra TEXT,
    monto REAL NOT NULL,
    moneda TEXT NOT NULL,
    decision TEXT NOT NULL,
    decision_modelo TEXT,
    motivo TEXT NOT NULL,
    confianza REAL,
    guardrail TEXT,
    metrics TEXT NOT NULL,
    estado TEXT NOT NULL CHECK (estado IN ('final', 'pendiente')),
    decision_humana TEXT CHECK (decision_humana IN ('aprobar', 'rechazar')),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
`);

const proveedores = [
  ["P001", "Suministros Alfa", 1],
  ["P002", "Tecnología Beta", 1],
  ["P003", "Construcciones Gamma", 1],
  ["P004", "Papelería Delta", 1],
  ["P005", "Servicios Épsilon", 1],
  ["P006", "Distribuidora Zeta", 0],
];

const ordenes = [
  ["OC-1001", "P001", 1200, "USD", "abierta"],
  ["OC-1002", "P002", 850, "USD", "abierta"],
  ["OC-1003", "P003", 3400, "USD", "abierta"],
  ["OC-1004", "P004", 560, "USD", "abierta"],
  ["OC-1005", "P005", 2100, "USD", "abierta"],
  ["OC-1006", "P001", 1500, "USD", "abierta"],
  ["OC-1007", "P004", 700, "USD", "cerrada"],
  ["OC-1008", "P003", 7500, "USD", "abierta"],
  ["OC-1009", "P002", 1000, "USD", "abierta"],
  ["OC-1010", "P005", 900, "USD", "abierta"],
  ["OC-1011", "P006", 400, "USD", "abierta"],
];

const insP = db.prepare("INSERT INTO proveedores VALUES (?, ?, ?)");
for (const p of proveedores) insP.run(...p);

const insO = db.prepare("INSERT INTO ordenes_compra VALUES (?, ?, ?, ?, ?)");
for (const o of ordenes) insO.run(...o);

db.prepare("INSERT INTO facturas_procesadas VALUES (?, ?)").run("F-500", "P001");

console.log("Database seeded.");

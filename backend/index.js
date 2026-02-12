import express from "express";
import cors from "cors";
import pkg from "pg";
import dotenv from "dotenv";

dotenv.config();
const { Pool } = pkg;

const app = express();

// ✅ CORS (en entrega puedes dejarlo abierto)
app.use(cors());
app.use(express.json());

// ✅ Neon + Render: SSL sí (Neon requiere SSL). Localhost: SSL no.
const DATABASE_URL = process.env.DATABASE_URL;

if (!DATABASE_URL) {
  console.error("❌ Falta DATABASE_URL en el .env");
  // Si no hay DB, no tiene sentido levantar el servidor
  process.exit(1);
}

const isLocal =
  DATABASE_URL?.includes("localhost") || DATABASE_URL?.includes("127.0.0.1");

const pool = new Pool({
  connectionString: DATABASE_URL,
  ssl: isLocal ? false : { rejectUnauthorized: false },
});

// Log + test de conexión (1 vez al arrancar)
pool.on("error", (err) => {
  console.error("❌ Pool error (idle client):", err);
});

async function testDbConnection() {
  try {
    const r = await pool.query("SELECT current_database() as db, current_user as user, inet_server_addr() as server_ip, NOW() as now;");
    console.log("✅ Conectado a Postgres:", {
      db: r.rows[0].db,
      user: r.rows[0].user,
      server_ip: r.rows[0].server_ip,
      now: r.rows[0].now,
    });
  } catch (e) {
    console.error("❌ No pude conectar a Postgres al iniciar:", e.message);
  }
}

// Ruta raíz
app.get("/", (req, res) => {
  res
    .type("text")
    .send(
      "✅ Backend OK. Prueba: /api/health, /api/clients, /api/services?identificador=..., /api/appointments"
    );
});

// health + prueba DB
app.get("/api/health", async (req, res) => {
  try {
    const result = await pool.query("SELECT NOW() as now;");
    res.json({ ok: true, db_time: result.rows[0].now });
  } catch (error) {
    console.error("DB ERROR:", error);
    res.status(500).json({ ok: false, error: "No pude conectar a la DB" });
  }
});

// obtener todas las clientas
app.get("/api/clients", async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT id, nombre, rut, telefono, correo, codigo_cliente FROM public.clients ORDER BY id DESC"
    );
    res.json(result.rows);
  } catch (error) {
    console.error("/api/clients DB ERROR:", error);
    res.status(500).json({
      error: "Error obteniendo clientas",
      details: error?.message,
      code: error?.code,
    });
  }
});

// crear clienta nueva
app.post("/api/clients", async (req, res) => {
  const { nombre, rut, telefono, correo, codigo_cliente } = req.body;

  if (!nombre || String(nombre).trim() === "") {
    return res.status(400).json({ error: "Falta nombre" });
  }

  try {
    const result = await pool.query(
      `INSERT INTO public.clients (nombre, rut, telefono, correo, codigo_cliente)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, nombre, rut, telefono, correo, codigo_cliente`,
      [
        String(nombre).trim(),
        rut ? String(rut).trim() : null,
        telefono ? String(telefono).trim() : null,
        correo ? String(correo).trim() : null,
        codigo_cliente ? String(codigo_cliente).trim() : null,
      ]
    );

    res.status(201).json(result.rows[0]);
  } catch (error) {
    console.error("/api/clients (POST) DB ERROR:", error);
    res.status(500).json({
      error: "Error creando clienta",
      details: error?.message,
      code: error?.code,
    });
  }
});

// obtener servicios por identificador (RUT o SINRUT)
app.get("/api/services", async (req, res) => {
  const { identificador } = req.query;

  if (!identificador) {
    return res.status(400).json({ error: "Falta identificador" });
  }

  try {
    const result = await pool.query(
      `
      SELECT identificador, servicio, valor, fecha
      FROM public.services_import
      WHERE identificador = $1
      ORDER BY fecha DESC
      `,
      [String(identificador).trim()]
    );

    res.json(result.rows);
  } catch (error) {
    console.error("/api/services DB ERROR:", error);
    res.status(500).json({
      error: "Error buscando servicios",
      details: error?.message,
      code: error?.code,
    });
  }
});

// crear servicio nuevo
app.post("/api/services", async (req, res) => {
  const { identificador, servicio, valor, fecha } = req.body;

  if (!identificador || !servicio || valor === undefined) {
    return res
      .status(400)
      .json({ error: "Faltan campos (identificador, servicio, valor)" });
  }

  try {
    const result = await pool.query(
      `
      INSERT INTO public.services_import (identificador, servicio, valor, fecha)
      VALUES ($1, $2, $3, COALESCE($4, CURRENT_DATE))
      RETURNING identificador, servicio, valor, fecha
      `,
      [
        String(identificador).trim(),
        String(servicio).trim(),
        Number(valor),
        fecha ? String(fecha).slice(0, 10) : null,
      ]
    );

    res.status(201).json(result.rows[0]);
  } catch (error) {
    console.error("/api/services (POST) DB ERROR:", error);
    res.status(500).json({
      error: "Error registrando servicio",
      details: error?.message,
      code: error?.code,
    });
  }
});

// eliminar clienta por id
app.delete("/api/clients/:id", async (req, res) => {
  const id = Number(req.params.id);

  if (!Number.isInteger(id)) {
    return res.status(400).json({ error: "ID inválido" });
  }

  try {
    const result = await pool.query(
      "DELETE FROM public.clients WHERE id = $1 RETURNING id",
      [id]
    );

    if (result.rowCount === 0) {
      return res.status(404).json({ error: "Clienta no encontrada" });
    }

    return res.json({ ok: true });
  } catch (error) {
    if (error?.code === "23503") {
      return res
        .status(409)
        .json({ error: "No se puede eliminar: tiene servicios asociados" });
    }

    console.error("/api/clients/:id (DELETE) DB ERROR:", error);
    return res.status(500).json({
      error: "No se pudo eliminar",
      details: error?.message,
      code: error?.code,
    });
  }
});

// =========================
// 📅 APPOINTMENTS (CITAS)
// =========================

// Crear cita (PUBLICO)
app.post("/api/appointments", async (req, res) => {
  const { nombre, rut, telefono, correo, servicio, fecha, hora, nota } = req.body;

  if (!nombre || !servicio || !fecha || !hora) {
    return res.status(400).json({
      error: "Faltan campos obligatorios (nombre, servicio, fecha, hora)",
    });
  }

  try {
    // client_id opcional (si existe en clients por rut)
    let clientId = null;

    if (rut && String(rut).trim() !== "") {
      const r = await pool.query(
        "SELECT id FROM public.clients WHERE rut = $1 LIMIT 1",
        [String(rut).trim()]
      );
      if (r.rows.length) clientId = r.rows[0].id;
    }

    const result = await pool.query(
      `
      INSERT INTO public.appointments
        (client_id, nombre, rut, telefono, correo, servicio, fecha, hora, nota)
      VALUES
        ($1,$2,$3,$4,$5,$6,$7,$8,$9)
      RETURNING id, client_id, nombre, rut, telefono, correo, servicio, fecha, hora, nota, status, created_at
      `,
      [
        clientId,
        String(nombre).trim(),
        rut ? String(rut).trim() : null,
        telefono ? String(telefono).trim() : null,
        correo ? String(correo).trim() : null,
        String(servicio).trim(),
        String(fecha).slice(0, 10), // YYYY-MM-DD
        String(hora).slice(0, 5),   // HH:MM
        nota ? String(nota).trim() : null,
      ]
    );

    res.status(201).json(result.rows[0]);
  } catch (error) {
    console.error("/api/appointments (POST) DB ERROR:", error);
    res.status(500).json({
      error: "Error creando cita",
      details: error?.message,
      code: error?.code,
    });
  }
});

// Listar citas (ADMIN) - por rango de fechas opcional + búsqueda por nombre/rut
app.get("/api/appointments", async (req, res) => {
  const { from, to, q } = req.query;

  try {
    const conditions = [];
    const values = [];
    let i = 1;

    if (from) {
      conditions.push(`fecha >= $${i}`);
      values.push(String(from).slice(0, 10));
      i++;
    }

    if (to) {
      conditions.push(`fecha <= $${i}`);
      values.push(String(to).slice(0, 10));
      i++;
    }

    if (q) {
      conditions.push(`(LOWER(nombre) LIKE $${i} OR rut LIKE $${i})`);
      values.push(`%${String(q).toLowerCase()}%`);
      i++;
    }

    const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";

    const result = await pool.query(
      `
      SELECT id, client_id, nombre, rut, telefono, correo, servicio, fecha, hora, nota, status, created_at
      FROM public.appointments
      ${where}
      ORDER BY fecha ASC, hora ASC, id ASC
      `,
      values
    );

    res.json(result.rows);
  } catch (error) {
    console.error("/api/appointments (GET) DB ERROR:", error);
    res.status(500).json({
      error: "Error obteniendo citas",
      details: error?.message,
      code: error?.code,
    });
  }
});

// Cambiar estado (ADMIN): pendiente | confirmada | cancelada
app.patch("/api/appointments/:id", async (req, res) => {
  const id = Number(req.params.id);
  const { status } = req.body;

  const allowed = new Set(["pendiente", "confirmada", "cancelada"]);

  if (!Number.isInteger(id)) {
    return res.status(400).json({ error: "ID inválido" });
  }

  if (!allowed.has(status)) {
    return res.status(400).json({ error: "Status inválido" });
  }

  try {
    const result = await pool.query(
      `
      UPDATE public.appointments
      SET status = $1
      WHERE id = $2
      RETURNING id, status
      `,
      [status, id]
    );

    if (result.rowCount === 0) {
      return res.status(404).json({ error: "Cita no encontrada" });
    }

    res.json(result.rows[0]);
  } catch (error) {
    console.error("/api/appointments/:id (PATCH) DB ERROR:", error);
    res.status(500).json({
      error: "Error actualizando cita",
      details: error?.message,
      code: error?.code,
    });
  }
});

// arrancar servidor (AL FINAL)
const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
  console.log(`✅ Backend corriendo en http://localhost:${PORT}`);
  console.log("🔎 DATABASE_URL:", isLocal ? "local" : "remota (Neon/Render)");
  console.log("🔎 PORT:", PORT);
  testDbConnection();
});